import { NextResponse } from "next/server";
import { insert } from "@/lib/db";
import { channelFor, cleanTouch } from "@/lib/marketing";
import { sendQuoteReply } from "@/lib/quote-reply";

// Receives quote requests from the website form and saves them as contacts.

const clip = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 8000) return NextResponse.json({ error: "Too large" }, { status: 413 });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  // Honeypot: real visitors never fill this hidden field.
  if (body.website || body.hp_extra) return NextResponse.json({ ok: true });

  const name = clip(body.name, 120);
  const phone = clip(body.phone, 40);
  if (!name || !phone || !/^1?\d{10}$/.test(phone.replace(/\D/g, ""))) {
    return NextResponse.json({ error: "Name and a valid phone number are required" }, { status: 400 });
  }
  const email = clip(body.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  }

  const optedIn = body.opted_in === true;
  // Where they came from (an ad click, Google search, Facebook...), saved by public/analytics.js
  const touch = cleanTouch(body.attribution);
  const visitor = body.attribution && typeof body.attribution === "object" ? clip((body.attribution as Record<string, unknown>).visitor, 40) : null;
  try {
    const saved = await insert("contacts", {
    name,
    phone,
    email,
    city: clip(body.city, 120),
    project: clip(body.project, 60),
    details: clip(body.details, 200), // shed size from the 3D designer
    timeline: clip(body.timeline, 60),
    design: clip(body.design, 600),
    message: clip(body.message, 3000),
    source: "website",
    opted_in: optedIn,
    opted_in_at: optedIn ? new Date().toISOString() : null,
    channel: body.attribution ? channelFor(touch) : null,
    utm_source: touch.source ?? null,
    utm_medium: touch.medium ?? null,
    utm_campaign: touch.campaign ?? null,
    utm_term: touch.term ?? null,
    ad_click_id: touch.click_id ? `${touch.click_type || "id"}:${touch.click_id}`.slice(0, 300) : null,
    landing_page: touch.landing ?? null,
    referrer: touch.referrer ?? null,
    visitor_id: visitor,
    });
    if (email) await sendQuoteReply({ id: saved.id, name, email });
  } catch (error) {
    console.error("lead insert failed", error);
    return NextResponse.json({ error: "Could not save request" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
