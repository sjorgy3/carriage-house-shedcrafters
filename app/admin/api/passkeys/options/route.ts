import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { addOptions } from "@/lib/passkeys";

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.profile.role !== "admin") return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  return NextResponse.json(await addOptions(req, viewer.profile));
}
