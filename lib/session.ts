import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";
import type { Profile } from "./auth";
import { SESSION_COOKIE } from "./cognito";
import { db, row } from "./db";

// Logins made with a passkey (Face ID, fingerprint) or Google. Password logins use Cognito's own tokens.
const DAYS = 30;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Signs this browser in as the profile for 30 days. */
export async function startSession(res: NextResponse, origin: string, profileId: string, passkeyId: string | null = null) {
  const token = randomBytes(32).toString("base64url");
  await db().query("delete from sessions where expires_at < now()");
  await db().query("insert into sessions (token_hash, profile_id, passkey_id, expires_at) values ($1, $2, $3, now() + make_interval(days => $4))", [hash(token), profileId, passkeyId, DAYS]);
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", path: "/admin", maxAge: DAYS * 86400 });
  return res;
}

export async function sessionProfile(token: string | undefined): Promise<Profile | null> {
  if (!token) return null;
  return row<Profile>("select p.id, p.email, p.full_name, p.role from sessions s join profiles p on p.id = s.profile_id where s.token_hash = $1 and s.expires_at > now()", [hash(token)]);
}

export async function endSession(token: string | undefined) {
  if (token) await db().query("delete from sessions where token_hash = $1", [hash(token)]);
}
