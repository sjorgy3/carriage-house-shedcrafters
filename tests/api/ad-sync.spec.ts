import { expect, test } from "@playwright/test";

// The nightly sync endpoint must only run for the scheduled job.

test("refuses calls without the right secret", async ({ request }) => {
  expect((await request.post("/api/cron/ad-sync")).status()).toBe(401);
  expect((await request.post("/api/cron/ad-sync", { headers: { authorization: "Bearer nope" } })).status()).toBe(401);
  const almost = process.env.CRON_SECRET!.slice(0, -1) + "x";
  expect((await request.post("/api/cron/ad-sync", { headers: { authorization: `Bearer ${almost}` } })).status()).toBe(401);
  expect((await request.get("/api/cron/ad-sync")).status()).toBe(405);
});

test("runs with the secret", async ({ request }) => {
  const res = await request.post("/api/cron/ad-sync?days=5", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(res.status()).toBe(200);
  expect(Array.isArray((await res.json()).results)).toBe(true);
});
