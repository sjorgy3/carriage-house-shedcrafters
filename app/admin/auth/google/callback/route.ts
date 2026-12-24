import { NextResponse, type NextRequest } from "next/server";
import { requestOrigin } from "@/lib/cognito";
import { finishGoogleLogin } from "@/lib/google-login";
import { startSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  const base = requestOrigin(req), p = req.nextUrl.searchParams;
  const [state, nonce] = (req.cookies.get("google_login")?.value || "").split(".");
  const code = p.get("code");
  let res = NextResponse.redirect(`${base}/admin/login?error=${p.get("error") ? "cancelled" : "expired"}`);
  if (code && state && nonce && p.get("state") === state) {
    const id = await finishGoogleLogin(code, `${base}/admin/auth/google/callback`, nonce).catch((e) => { console.error("google sign-in failed", e); return null; });
    res = id ? await startSession(NextResponse.redirect(`${base}/admin`), base, id) : NextResponse.redirect(`${base}/admin/login?error=signin`);
  }
  res.cookies.delete({ name: "google_login", path: "/admin/auth/google" });
  return res;
}
