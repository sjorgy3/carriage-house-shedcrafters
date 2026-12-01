// Receives the website quote form and texts the lead to the owner through Telnyx.
// Secrets (never commit these): TELNYX_API_KEY, TELNYX_FROM. Settings: see wrangler.toml.

const ALLOWED = ["https://www.carriagehousesheds.com", "https://carriagehousesheds.com"];
const LIMITS = { project: 40, details: 60, timeline: 40, name: 80, city: 60, message: 600 };

// One line, plain characters, limited length.
const clean = (v, max) => String(v ?? "")
  .replace(/[×]/g, "x").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

const reply = (status, body, origin) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json",
    Vary: "Origin",
    ...(ALLOWED.includes(origin) && {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "Content-Type, Accept",
    }),
  },
});

export function leadText(lead) {
  const f = Object.fromEntries(Object.entries(LIMITS).map(([k, max]) => [k, clean(lead[k], max)]));
  const p = lead.phone;
  return [
    "New shed quote request",
    `Name: ${f.name}`,
    `Phone: ${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`,
    f.city && `City: ${f.city}`,
    f.project && `Type: ${f.project}`,
    f.details && `Details: ${f.details}`,
    f.timeline && `Start: ${f.timeline}`,
    f.message && `Note: ${f.message}`,
  ].filter(Boolean).join("\n");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") return reply(200, {}, origin);
    if (request.method !== "POST") return reply(405, { error: "POST only" }, origin);
    if (!ALLOWED.includes(origin)) return reply(403, { error: "Not allowed" }, origin);

    const raw = await request.text();
    if (raw.length > 5000) return reply(413, { error: "Too long" }, origin);
    let lead;
    try { lead = JSON.parse(raw); } catch { return reply(400, { error: "Bad request" }, origin); }
    if (!lead || typeof lead !== "object") return reply(400, { error: "Bad request" }, origin);

    // Hidden field people never see. Bots fill it in; pretend it worked.
    if (lead.website) return reply(200, { ok: true }, origin);

    const phone = String(lead.phone ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (!clean(lead.name, 80) || phone.length !== 10) return reply(400, { error: "Name and phone are required" }, origin);

    if (env.LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      if (!(await env.LIMITER.limit({ key: ip })).success) return reply(429, { error: "Too many requests" }, origin);
    }

    try {
      const res = await fetch("https://api.telnyx.com/v2/messages", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.TELNYX_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.TELNYX_FROM, to: env.LEAD_TO, text: leadText({ ...lead, phone }) }),
      });
      if (res.ok) return reply(200, { ok: true }, origin);
      console.error("Telnyx error", res.status, await res.text());
    } catch (err) {
      console.error("Telnyx unreachable", err);
    }
    // The site shows its text, email and call options on any error.
    return reply(502, { error: "Text could not be sent" }, origin);
  },
};
