import { NextResponse } from "next/server";
import { requestOrigin } from "@/lib/cognito";
import { checkSignIn } from "@/lib/passkeys";
import { startSession } from "@/lib/session";

// Step 2: check what the device signed, then sign the person in.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const who = await checkSignIn(req, body).catch((e) => { console.warn("passkey sign-in refused", e instanceof Error ? e.message : e); return null; });
  if (!who) return NextResponse.json({ error: "That sign-in isn't set up here. Use another way to sign in, then turn it on again." }, { status: 401 });
  return startSession(NextResponse.json({ ok: true }), requestOrigin(req), who.profileId, who.passkeyId);
}
