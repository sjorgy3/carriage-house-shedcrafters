import { NextResponse, type NextRequest } from "next/server";
import { appUrl, cookieBase, ID_COOKIE, OAUTH_COOKIE, REFRESH_COOKIE, tokenRequest } from "@/lib/cognito";

// Cognito sends people back here after they sign in. Trade the one-time code for tokens.
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const base = appUrl(request.url);
  const fail = (why: string) => {
    const res = NextResponse.redirect(`${base}/admin/login?error=${why}`);
    res.cookies.delete({ name: OAUTH_COOKIE, path: "/admin" });
    return res;
  };

  const [state, verifier] = (request.cookies.get(OAUTH_COOKIE)?.value || "").split(".");
  const code = url.searchParams.get("code");
  if (!code || !state || !verifier || url.searchParams.get("state") !== state) return fail("expired");

  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: `${base}/admin/auth/callback`,
    code_verifier: verifier,
  }).catch(() => null);
  if (!tokens?.id_token) return fail("signin");

  const res = NextResponse.redirect(`${base}/admin`);
  const opts = cookieBase(request.url);
  res.cookies.set(ID_COOKIE, tokens.id_token, { ...opts, maxAge: tokens.expires_in });
  if (tokens.refresh_token) res.cookies.set(REFRESH_COOKIE, tokens.refresh_token, { ...opts, maxAge: 30 * 24 * 3600 });
  res.cookies.delete({ name: OAUTH_COOKIE, path: "/admin" });
  return res;
}
