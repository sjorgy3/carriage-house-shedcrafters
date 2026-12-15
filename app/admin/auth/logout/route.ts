import { NextResponse, type NextRequest } from "next/server";
import { appUrl, cognito, ID_COOKIE, REFRESH_COOKIE } from "@/lib/cognito";

// Signs out here and at Cognito, and revokes the refresh token.
export async function POST(request: NextRequest) {
  const { domain, clientId, clientSecret } = cognito();
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refresh) {
    await fetch(`${domain}/oauth2/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + btoa(`${clientId}:${clientSecret}`) },
      body: new URLSearchParams({ token: refresh, client_id: clientId }),
    }).catch(() => undefined);
  }
  const to = new URL(`${domain}/logout`);
  to.search = new URLSearchParams({ client_id: clientId, logout_uri: `${appUrl(request.url)}/admin/login` }).toString();
  const res = NextResponse.redirect(to, 303);
  res.cookies.delete({ name: ID_COOKIE, path: "/admin" });
  res.cookies.delete({ name: REFRESH_COOKIE, path: "/admin" });
  return res;
}
