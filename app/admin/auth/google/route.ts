import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requestOrigin } from "@/lib/cognito";
import { googleLoginReady, googleLoginUrl } from "@/lib/google-login";

export async function GET(req: Request) {
  const base = requestOrigin(req);
  if (!googleLoginReady()) return NextResponse.redirect(`${base}/admin/login?error=google`);
  const state = randomBytes(18).toString("base64url"), nonce = randomBytes(18).toString("base64url");
  const res = NextResponse.redirect(googleLoginUrl(`${base}/admin/auth/google/callback`, state, nonce));
  res.cookies.set("google_login", `${state}.${nonce}`, { httpOnly: true, secure: base.startsWith("https"), sameSite: "lax", path: "/admin/auth/google", maxAge: 600 });
  return res;
}
