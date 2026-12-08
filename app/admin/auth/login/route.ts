import { NextResponse } from "next/server";
import { appUrl, cognito, cookieBase, OAUTH_COOKIE } from "@/lib/cognito";

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// Sends the visitor to Cognito's sign-in page (or sign-up with ?signup=1), using PKCE and a state check.
export async function GET(request: Request) {
  const { domain, clientId } = cognito();
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const page = new URL(request.url).searchParams.get("signup") ? "signup" : "oauth2/authorize";
  const to = new URL(`${domain}/${page}`);
  to.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: `${appUrl(request.url)}/admin/auth/callback`,
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const res = NextResponse.redirect(to);
  res.cookies.set(OAUTH_COOKIE, `${state}.${verifier}`, { ...cookieBase(request.url), maxAge: 600 });
  return res;
}
