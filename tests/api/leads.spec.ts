import { expect, test } from "@playwright/test";
import { q, tag } from "../support/db";

// /api/leads: the website's quote form saves people here. Losing one is losing a customer.

test("saves a quote request with where the person came from", async ({ request }) => {
  const name = tag("Lead");
  const res = await request.post("/api/leads", {
    data: {
      name, phone: "(801) 555-0100", email: "pat@example.com", city: "Bountiful", project: "Storage shed",
      details: "10 × 12 ft", message: "Need it by spring", opted_in: true,
      attribution: { click_type: "gclid", click_id: "abc123", landing: "/storage-sheds/", visitor: "v-1", campaign: "spring" },
    },
  });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  const [c] = await q("select * from contacts where name = $1", [name]);
  expect(c).toMatchObject({
    phone: "(801) 555-0100", email: "pat@example.com", city: "Bountiful", project: "Storage shed", source: "website",
    status: "new", opted_in: true, channel: "google_ads", landing_page: "/storage-sheds/", utm_campaign: "spring",
    ad_click_id: "gclid:abc123", visitor_id: "v-1", reached_out_at: null, crossed_off_at: null,
  });
  expect(c.opted_in_at).not.toBeNull();
});

test("still saves a lead when the browser sent no tracking info", async ({ request }) => {
  const name = tag("Plain");
  expect((await request.post("/api/leads", { data: { name, phone: "8015550101" } })).status()).toBe(200);
  const [c] = await q("select channel, opted_in from contacts where name = $1", [name]);
  expect(c).toEqual({ channel: null, opted_in: false });
});

test("rejects bad input without saving", async ({ request }) => {
  const name = tag("Bad");
  for (const data of [{ name, phone: "123" }, { name: "", phone: "8015550100" }, { name, phone: "8015550100", email: "nope" }]) {
    const res = await request.post("/api/leads", { data });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBeTruthy();
  }
  expect((await request.post("/api/leads", { headers: { "content-type": "application/json" }, data: "{not json" })).status()).toBe(400);
  expect((await request.post("/api/leads", { data: { name, phone: "8015550100", message: "x".repeat(9000) } })).status()).toBe(413);
  expect(await q("select 1 from contacts where name = $1", [name])).toHaveLength(0);
});

test("bots that fill the hidden field get a fake OK and nothing is saved", async ({ request }) => {
  const name = tag("Bot");
  const res = await request.post("/api/leads", { data: { name, phone: "8015550100", hp_extra: "http://spam" } });
  expect(res.status()).toBe(200);
  expect(await q("select 1 from contacts where name = $1", [name])).toHaveLength(0);
});
