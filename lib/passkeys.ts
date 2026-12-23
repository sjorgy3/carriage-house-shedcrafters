import "server-only";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Profile } from "./auth";
import { requestOrigin } from "./cognito";
import { db, row, rows } from "./db";

// Passkeys: sign in with Face ID, a fingerprint or the device's PIN. The phone or computer keeps the
// private key; we keep the public half and check its signature.

export type Passkey = { id: string; device: string; created_at: string; last_used_at: string | null };

const DOMAIN = "carriagehousesheds.com";
/** Passkeys belong to a web address. Using the bare domain makes one work on both www. and admin. */
function site(req: Request) {
  const origin = requestOrigin(req), host = new URL(origin).hostname;
  return { origin, rpID: host === DOMAIN || host.endsWith(`.${DOMAIN}`) ? DOMAIN : host };
}

async function saveChallenge(challenge: string, profileId: string | null) {
  await db().query("delete from passkey_challenges where expires_at < now()");
  await db().query("insert into passkey_challenges (challenge, profile_id, expires_at) values ($1, $2, now() + interval '5 minutes')", [challenge, profileId]);
}
/** True once per challenge, and only for the person (or sign-in) it was made for. */
const useChallenge = (profileId: string | null) => async (challenge: string) =>
  !!(await row("delete from passkey_challenges where challenge = $1 and profile_id is not distinct from $2 and expires_at > now() returning 1 as ok", [challenge, profileId]));

export const listPasskeys = (profileId: string) =>
  rows<Passkey>("select id, device, created_at, last_used_at from passkeys where profile_id = $1 order by created_at", [profileId]);

export async function addOptions(req: Request, profile: Profile) {
  const existing = await rows<{ id: string; transports: string[] }>("select id, transports from passkeys where profile_id = $1", [profile.id]);
  const options = await generateRegistrationOptions({
    rpName: "Carriage House Admin", rpID: site(req).rpID,
    userName: profile.email, userDisplayName: profile.full_name || profile.email, userID: new TextEncoder().encode(profile.id),
    excludeCredentials: existing,
    // This device's own Face ID / fingerprint, saved so sign-in needs no email typed
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
  });
  await saveChallenge(options.challenge, profile.id);
  return options;
}

export function deviceName(ua: string) {
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android phone";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows computer";
  return "Computer";
}

export async function addPasskey(req: Request, profile: Profile, response: RegistrationResponseJSON) {
  const { origin, rpID } = site(req);
  const { verified, registrationInfo } = await verifyRegistrationResponse({
    response, expectedChallenge: useChallenge(profile.id), expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
  });
  if (!verified) return false;
  const { id, publicKey, counter } = registrationInfo.credential;
  await db().query("insert into passkeys (id, profile_id, public_key, counter, transports, device) values ($1, $2, $3, $4, $5, $6)",
    [id, profile.id, Buffer.from(publicKey), counter, registrationInfo.credential.transports || [], deviceName(req.headers.get("user-agent") || "")]);
  return true;
}

export async function signInOptions(req: Request) {
  const options = await generateAuthenticationOptions({ rpID: site(req).rpID, userVerification: "required" });
  await saveChallenge(options.challenge, null);
  return options;
}

/** Whose passkey this is, or null if it isn't one of ours. Throws if the signature doesn't check out. */
export async function checkSignIn(req: Request, response: AuthenticationResponseJSON) {
  const { origin, rpID } = site(req);
  const key = await row<{ id: string; profile_id: string; public_key: Buffer; counter: number }>("select id, profile_id, public_key, counter from passkeys where id = $1", [String(response?.id || "")]);
  if (!key) return null;
  const { verified, authenticationInfo } = await verifyAuthenticationResponse({
    response, expectedChallenge: useChallenge(null), expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter },
  });
  if (!verified) return null;
  await db().query("update passkeys set counter = $1, last_used_at = now() where id = $2", [authenticationInfo.newCounter, key.id]);
  return { passkeyId: key.id, profileId: key.profile_id };
}
