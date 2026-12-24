// Cognito hosted sign-in (OAuth authorization code flow). Runs in middleware and on the server.

export const ID_COOKIE = "crm_id";
export const REFRESH_COOKIE = "crm_refresh";
export const OAUTH_COOKIE = "crm_oauth";
export const SESSION_COOKIE = "crm_session"; // passkey and Google logins (lib/session.ts)

export function cognito() {
  const domain = process.env.COGNITO_DOMAIN; // https://<prefix>.auth.us-west-2.amazoncognito.com
  const clientId = process.env.COGNITO_CLIENT_ID;
  const clientSecret = process.env.COGNITO_CLIENT_SECRET;
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  if (!domain || !clientId || !clientSecret || !userPoolId) {
    throw new Error("Cognito isn't configured. Set COGNITO_DOMAIN, COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID and COGNITO_CLIENT_SECRET.");
  }
  return { domain: domain.replace(/\/$/, ""), clientId, clientSecret, userPoolId };
}

/** The site's public address. Login redirects must match the URLs registered in Cognito exactly. */
export function appUrl(requestUrl: string) {
  return (process.env.APP_URL || new URL(requestUrl).origin).replace(/\/$/, "");
}

/** The address the visitor used (CloudFront passes it in x-forwarded-host). For links back to us. */
export function requestOrigin(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!host) return new URL(req.url).origin;
  const proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto.split(",")[0]}://${host.split(",")[0]}`;
}

export type Tokens = { id_token: string; access_token: string; refresh_token?: string; expires_in: number };

/** Calls Cognito's token endpoint (code exchange or refresh). Returns null if Cognito says no. */
export async function tokenRequest(params: Record<string, string>): Promise<Tokens | null> {
  const { domain, clientId, clientSecret } = cognito();
  const res = await fetch(`${domain}/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + btoa(`${clientId}:${clientSecret}`),
    },
    body: new URLSearchParams({ client_id: clientId, ...params }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  return (await res.json()) as Tokens;
}

/** Seconds until a JWT expires (0 if it can't be read). Only for deciding when to refresh; never for trust. */
export function secondsLeft(jwt: string | undefined): number {
  try {
    const part = jwt!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(part + "=".repeat((4 - (part.length % 4)) % 4)));
    return Math.max(0, exp - Math.floor(Date.now() / 1000));
  } catch {
    return 0;
  }
}

export const cookieBase = (requestUrl: string) => ({
  httpOnly: true,
  secure: new URL(requestUrl).protocol === "https:",
  sameSite: "lax" as const,
  path: "/admin",
});
