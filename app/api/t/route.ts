import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { channelFor, cleanTouch, hostOf } from "@/lib/marketing";

// Collects what visitors do on the public website (see public/analytics.js).
// Sent with navigator.sendBeacon, so the body is plain text holding JSON: { v, s, m, a, e: [events] }.

const KINDS = new Set(["view", "click", "leave", "form_start", "quote"]);
const TARGETS = new Set(["call", "text", "quote", "designer", "gallery", "link", "outbound", "button", "nav"]);
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|monitor|curl|python|wget/i;
const ok = () => new NextResponse(null, { status: 204 });

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;
const int = (v: unknown, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") || "";
  if (!ua || BOT.test(ua)) return ok();
  if (/(^|;\s*)ch_staff=1/.test(req.headers.get("cookie") || "")) return ok(); // the team's own visits

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 16000) return ok();
    body = JSON.parse(raw);
  } catch {
    return ok();
  }
  const visitor = str(body.v, 40);
  const session = str(body.s, 40);
  const events = Array.isArray(body.e) ? body.e.slice(0, 40) : [];
  if (!visitor || !session || !events.length) return ok();

  const touch = cleanTouch(body.a);
  const channel = channelFor(touch);
  const mobile = /Mobi|iPhone|iPad|Android/i.test(ua);

  const rows: unknown[][] = [];
  for (const e of events as Record<string, unknown>[]) {
    const kind = str(e?.k, 12);
    const path = str(e?.p, 300);
    if (!kind || !KINDS.has(kind) || !path || !path.startsWith("/")) continue;
    const target = str(e.t, 12);
    rows.push([
      visitor, session, kind, path.split("?")[0], str(e.l, 80), str(e.r, 40), target && TARGETS.has(target) ? target : null,
      kind === "leave" ? int(e.sec, 0, 86400) : null, kind === "leave" ? int(e.sc, 0, 100) : null,
      channel, touch.source || hostOf(touch.referrer),
      touch.campaign, touch.landing, mobile,
    ]);
  }
  if (!rows.length) return ok();

  const cols = 14;
  const values = rows.map((_, i) => `(${Array.from({ length: cols }, (_, j) => `$${i * cols + j + 1}`).join(", ")})`).join(", ");
  try {
    await db().query(
      `insert into site_events (visitor, session, kind, path, label, area, target, seconds, scroll, channel, source, campaign, landing_page, mobile)
       values ${values}`,
      rows.flat(),
    );
  } catch (error) {
    console.error("site event insert failed", error);
  }
  return ok();
}
