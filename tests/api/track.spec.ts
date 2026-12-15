import { expect, test } from "@playwright/test";
import { q, tag } from "../support/db";

// /api/t: what public/analytics.js sends. These numbers drive the Marketing page.

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
const send = (request: import("@playwright/test").APIRequestContext, body: unknown, headers: Record<string, string> = {}) =>
  request.post("/api/t", { headers: { "content-type": "text/plain", "user-agent": MAC, ...headers }, data: typeof body === "string" ? body : JSON.stringify(body) });

test("records views, taps and how people leave, with their channel", async ({ request }) => {
  const v = tag("v");
  const res = await send(request, {
    v, s: `${v}-s`, a: { source: "google", medium: "cpc", campaign: "office", landing: "/backyard-office/" },
    e: [
      { k: "view", p: "/backyard-office/?utm_source=google" },
      { k: "click", p: "/backyard-office/", l: "Call us", r: "hero", t: "call" },
      { k: "click", p: "/backyard-office/", l: "Some button", t: "rocket" },
      { k: "form_start", p: "/backyard-office/", l: "Started the quote form", t: "quote" },
      { k: "leave", p: "/backyard-office/", sec: 95.4, sc: 180 },
    ],
  }, { "user-agent": IPHONE });
  expect(res.status()).toBe(204);
  const rows = await q("select kind, path, label, area, target, seconds, scroll, channel, source, campaign, landing_page, mobile from site_events where visitor = $1 order by id", [v]);
  expect(rows).toEqual([
    { kind: "view", path: "/backyard-office/", label: null, area: null, target: null, seconds: null, scroll: null, channel: "google_ads", source: "google", campaign: "office", landing_page: "/backyard-office/", mobile: true },
    { kind: "click", path: "/backyard-office/", label: "Call us", area: "hero", target: "call", seconds: null, scroll: null, channel: "google_ads", source: "google", campaign: "office", landing_page: "/backyard-office/", mobile: true },
    // unknown tap types are kept, without the type
    { kind: "click", path: "/backyard-office/", label: "Some button", area: null, target: null, seconds: null, scroll: null, channel: "google_ads", source: "google", campaign: "office", landing_page: "/backyard-office/", mobile: true },
    { kind: "form_start", path: "/backyard-office/", label: "Started the quote form", area: null, target: "quote", seconds: null, scroll: null, channel: "google_ads", source: "google", campaign: "office", landing_page: "/backyard-office/", mobile: true },
    // time rounded, scroll capped at 100%
    { kind: "leave", path: "/backyard-office/", label: null, area: null, target: null, seconds: 95, scroll: 100, channel: "google_ads", source: "google", campaign: "office", landing_page: "/backyard-office/", mobile: true },
  ]);
});

test("uses the referring site as the source when there are no ad tags", async ({ request }) => {
  const v = tag("v");
  await send(request, { v, s: v, a: { referrer: "https://www.google.com/" }, e: [{ k: "view", p: "/" }] });
  expect(await q("select channel, source, mobile from site_events where visitor = $1", [v])).toEqual([{ channel: "search", source: "google.com", mobile: false }]);
});

test("ignores bots, the team's own browsers and junk", async ({ request }) => {
  const v = tag("v");
  const ev = { v, s: v, a: {}, e: [{ k: "view", p: "/" }] };
  expect((await send(request, ev, { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" })).status()).toBe(204);
  expect((await send(request, ev, { "user-agent": "" })).status()).toBe(204);
  expect((await send(request, ev, { cookie: "ch_staff=1" })).status()).toBe(204);
  expect((await send(request, "{garbage")).status()).toBe(204);
  expect((await send(request, { v, s: v, e: [{ k: "drop table", p: "/" }, { k: "view", p: "https://evil.example/" }] })).status()).toBe(204);
  expect((await send(request, { v, e: [{ k: "view", p: "/" }] })).status()).toBe(204); // no visit id
  expect((await send(request, "x".repeat(17000))).status()).toBe(204);
  expect(await q("select 1 from site_events where visitor = $1", [v])).toHaveLength(0);
});

test("caps a batch at 40 events", async ({ request }) => {
  const v = tag("v");
  await send(request, { v, s: v, e: Array.from({ length: 60 }, () => ({ k: "click", p: "/", l: "x" })) });
  expect(await q("select 1 from site_events where visitor = $1", [v])).toHaveLength(40);
});
