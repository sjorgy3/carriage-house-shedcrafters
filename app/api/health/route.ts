import { NextResponse } from "next/server";
import { row } from "@/lib/db";

// Says whether the site can reach its database. Checked after every deploy (tests/smoke).
export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await row("select 1");
    return NextResponse.json({ ok: true }, { headers });
  } catch (error) {
    console.error("health check: database unreachable", error);
    return NextResponse.json({ ok: false }, { status: 503, headers });
  }
}
