import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { cognito, ID_COOKIE, SESSION_COOKIE } from "./cognito";
import { row } from "./db";
import { sessionProfile } from "./session";

export type Profile = { id: string; email: string; full_name: string | null; role: "pending" | "admin" };

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

let verifier: ReturnType<typeof CognitoJwtVerifier.create<{ userPoolId: string; tokenUse: "id"; clientId: string }>> | null = null;
function idVerifier() {
  if (!verifier) {
    const { userPoolId, clientId } = cognito();
    verifier = CognitoJwtVerifier.create({ userPoolId, tokenUse: "id", clientId });
    // Automated tests sign their own tokens with a test key (tests/support/auth.ts). Never on AWS.
    if (process.env.TEST_JWKS && !process.env.AWS_LAMBDA_FUNCTION_NAME) verifier.cacheJwks(JSON.parse(process.env.TEST_JWKS), userPoolId);
  }
  return verifier;
}

/**
 * The signed-in user's profile, or null. Uses the passkey/Google login if there is one. Otherwise checks the Cognito ID token's signature, then creates
 * or updates their profile. Verified emails listed in ADMIN_EMAILS become admins automatically.
 */
export async function getViewer(): Promise<{ profile: Profile } | null> {
  const jar = await cookies();
  const quick = await sessionProfile(jar.get(SESSION_COOKIE)?.value);
  if (quick) return { profile: quick };
  const token = jar.get(ID_COOKIE)?.value;
  if (!token) return null;
  let claims;
  try {
    claims = await idVerifier().verify(token);
  } catch {
    return null;
  }
  const email = String(claims.email || "").toLowerCase();
  if (!email) return null;
  const makeAdmin = claims.email_verified === true && adminEmails().includes(email);
  const profile = await row<Profile>(
    `insert into profiles (id, email, full_name, role) values ($1, $2, $3, $4)
     on conflict (id) do update set email = excluded.email,
       full_name = coalesce(nullif(excluded.full_name, ''), profiles.full_name),
       role = case when $4 = 'admin' then 'admin' else profiles.role end
     returning id, email, full_name, role`,
    [claims.sub, email, String(claims.name || ""), makeAdmin ? "admin" : "pending"],
  );
  return profile ? { profile } : null;
}

/** For pages and server actions: only admins get past this. */
export async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer) redirect("/admin/login");
  if (viewer.profile.role !== "admin") redirect("/admin");
  return viewer;
}
