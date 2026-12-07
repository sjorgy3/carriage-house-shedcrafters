import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";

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
  const { error } = await createServiceClient().from("contacts").insert({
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
  });
  if (error) {
    console.error("lead insert failed", error);
    return NextResponse.json({ error: "Could not save request" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
