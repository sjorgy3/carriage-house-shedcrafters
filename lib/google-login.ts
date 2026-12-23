import "server-only";
import { adminEmails } from "./auth";
import { row } from "./db";

// "Continue with Google" on the admin login page. Uses the same Google OAuth client as the ad numbers,
// but asks only for the person's name and email.
const val = (k: string) => { const v = process.env[k]; return v && v !== "not-set" ? v : ""; };
export const googleLoginReady = () => !!val("GOOGLE_OAUTH_CLIENT_ID") && !!val("GOOGLE_OAUTH_CLIENT_SECRET");

export function googleLoginUrl(redirectUri: string, state: string, nonce: string) {
  const u = new URL(val("GOOGLE_OAUTH_AUTH_URL") || "https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: val("GOOGLE_OAUTH_CLIENT_ID"), redirect_uri: redirectUri, response_type: "code", scope: "openid email profile", prompt: "select_account", state, nonce,
  }).toString();
  return u.toString();
}

type Claims = { iss?: string; aud?: string; exp?: number; nonce?: string; sub?: string; email?: string; email_verified?: boolean; name?: string };

/** Trades Google's one-time code for the person's profile id, or null if anything doesn't match. */
export async function finishGoogleLogin(code: string, redirectUri: string, nonce: string): Promise<string | null> {
  const res = await fetch(val("GOOGLE_OAUTH_TOKEN_URL") || "https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ code, client_id: val("GOOGLE_OAUTH_CLIENT_ID"), client_secret: val("GOOGLE_OAUTH_CLIENT_SECRET"), redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  if (!res.ok) return null;
  const { id_token } = (await res.json()) as { id_token?: string };
  // The token comes straight from Google over HTTPS, so its contents are checked but not its signature (OpenID Connect 3.1.3.7)
  const c = JSON.parse(Buffer.from(id_token?.split(".")[1] || "", "base64url").toString() || "{}") as Claims;
  const fromGoogle = c.iss === "https://accounts.google.com" || c.iss === "accounts.google.com";
  if (!fromGoogle || c.aud !== val("GOOGLE_OAUTH_CLIENT_ID") || !(Number(c.exp) > Date.now() / 1000) || c.nonce !== nonce) return null;
  if (!c.sub || !c.email || c.email_verified !== true) return null;

  // Someone who already has a login with this email keeps the same account and access
  const email = c.email.toLowerCase(), admin = adminEmails().includes(email);
  const known = await row<{ id: string }>(
    `update profiles set role = case when $2 then 'admin' else role end, full_name = coalesce(nullif(full_name, ''), $3)
      where id = (select id from profiles where lower(email) = $1 order by role = 'admin' desc, created_at limit 1) returning id`, [email, admin, c.name || null]);
  if (known) return known.id;
  const added = await row<{ id: string }>(
    `insert into profiles (id, email, full_name, role) values ($1, $2, $3, $4)
     on conflict (id) do update set email = excluded.email, role = case when $4 = 'admin' then 'admin' else profiles.role end returning id`,
    [`google:${c.sub}`, email, c.name || null, admin ? "admin" : "pending"]);
  return added!.id;
}
