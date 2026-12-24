import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { requestOrigin } from "@/lib/cognito";
import { googleAuthUrl, googleReady } from "@/lib/ads/sync";

// "Connect Google" on the Marketing page: sends the admin to Google to allow read access to
// Google Ads and Google Analytics. Google sends them back to ./callback.
export async function GET(req: Request) {
  const viewer = await getViewer();
  const base = requestOrigin(req);
  if (viewer?.profile.role !== "admin") return NextResponse.redirect(`${base}/admin/login`);
  if (!googleReady()) return NextResponse.redirect(`${base}/admin/marketing?error=google-setup#connections`);
  const state = randomBytes(18).toString("base64url");
  const res = NextResponse.redirect(googleAuthUrl(`${base}/admin/connect/google/callback`, state));
  res.cookies.set("ads_oauth", state, { httpOnly: true, secure: base.startsWith("https"), sameSite: "lax", path: "/admin/connect", maxAge: 600 });
  return res;
}
