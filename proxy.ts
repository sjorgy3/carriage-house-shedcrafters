import { NextResponse, type NextRequest } from "next/server";
import { cookieBase, ID_COOKIE, REFRESH_COOKIE, secondsLeft, SESSION_COOKIE, tokenRequest } from "./lib/cognito";

// Keeps the admin login fresh (Cognito ID tokens last an hour; the refresh token 30 days)
// and sends signed-out visitors to the login page. Pages still verify the token themselves.
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/admin/login") || path.startsWith("/admin/auth")) return NextResponse.next();

  const idToken = request.cookies.get(ID_COOKIE)?.value;
  if (secondsLeft(idToken) > 120) return NextResponse.next();

  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refresh) {
    const tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh }).catch(() => null);
    if (tokens?.id_token) {
      request.cookies.set(ID_COOKIE, tokens.id_token); // so this request's page sees the new token
      const res = NextResponse.next({ request });
      res.cookies.set(ID_COOKIE, tokens.id_token, { ...cookieBase(request.url), maxAge: tokens.expires_in });
      return res;
    }
  }

  // Signed in with a passkey or Google: the page checks the login against the database
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const to = request.nextUrl.clone();
  to.pathname = "/admin/login";
  to.search = "";
  const res = NextResponse.redirect(to);
  res.cookies.delete({ name: ID_COOKIE, path: "/admin" });
  if (refresh) res.cookies.delete({ name: REFRESH_COOKIE, path: "/admin" });
  return res;
}

export const config = { matcher: ["/admin/:path*"] };
