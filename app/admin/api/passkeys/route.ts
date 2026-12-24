import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { addPasskey } from "@/lib/passkeys";

// Turns on Face ID / fingerprint sign-in for the signed-in admin on this device.
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.profile.role !== "admin") return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const body = await req.json().catch(() => null);
  const ok = await addPasskey(req, viewer.profile, body).catch((e) => { console.warn("passkey not added", e instanceof Error ? e.message : e); return false; });
  return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: "That didn't work. Please try again." }, { status: 400 });
}
