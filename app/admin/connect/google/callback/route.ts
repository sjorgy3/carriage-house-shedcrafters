import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { requestOrigin } from "@/lib/cognito";
import { finishGoogleConnect, syncAll } from "@/lib/ads/sync";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const base = requestOrigin(req);
  const back = (q: string) => {
    const res = NextResponse.redirect(`${base}/admin/marketing?${q}#connections`);
    res.cookies.delete({ name: "ads_oauth", path: "/admin/connect" });
    return res;
  };
  const viewer = await getViewer();
  if (viewer?.profile.role !== "admin") return NextResponse.redirect(`${base}/admin/login`);
  const p = req.nextUrl.searchParams;
  const state = req.cookies.get("ads_oauth")?.value;
  if (p.get("error")) return back("error=google-denied");
  if (!state || state !== p.get("state") || !p.get("code")) return back("error=google-expired");
  try {
    await finishGoogleConnect(p.get("code")!, `${base}/admin/connect/google/callback`, viewer.profile.full_name || viewer.profile.email);
    await syncAll(90).catch(() => null); // first pull: the last 90 days
    return back("connected=google");
  } catch (e) {
    console.error("google connect failed", e);
    return back(`error=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 200) : "google")}`);
  }
}
