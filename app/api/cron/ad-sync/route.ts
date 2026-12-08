import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncAll } from "@/lib/ads/sync";

// Called every night by the AdSync job (sst.config.ts, jobs/ad-sync.ts) with the CRON_SECRET.
export const maxDuration = 60;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET || "";
  const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (secret.length < 24 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const days = Math.min(400, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
  return NextResponse.json({ results: await syncAll(days) });
}
