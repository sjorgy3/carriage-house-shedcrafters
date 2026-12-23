import { NextResponse } from "next/server";
import { signInOptions } from "@/lib/passkeys";

// Step 1 of signing in with Face ID or a fingerprint: a one-time challenge for the device to sign.
export async function POST(req: Request) {
  return NextResponse.json(await signInOptions(req));
}
