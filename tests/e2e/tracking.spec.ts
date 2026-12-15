import { expect, test } from "@playwright/test";
import { q, waitForRows } from "../support/db";
import { isolate, tapWithoutLeaving, visitorId } from "../support/site";

// Click tracking end to end: a real browser on the real pages, checked in the database.

test("records the visit, the ad it came from, taps and how the visitor left", async ({ page, context }) => {
  await isolate(context);
  await page.goto("/?utm_source=google&utm_medium=cpc&utm_campaign=e2e-spring&gclid=TEST123");
  const v = await visitorId(page);
  expect(v).toBeTruthy();

  const [view] = await waitForRows("select * from site_events where visitor = $1 and kind = 'view'", [v]);
  expect(view).toMatchObject({ path: "/", channel: "google_ads", source: "google", campaign: "e2e-spring", landing_page: "/" });

  await page.getByRole("link", { name: "Design your shed" }).first().click();
  await tapWithoutLeaving(page, '.hero a[href^="tel:"]');
  await tapWithoutLeaving(page, '.hero a[href^="sms:"]');
  await page.locator(".ph .open").first().click();

  const taps = await waitForRows<{ label: string; target: string }>(
    "select label, target from site_events where visitor = $1 and kind = 'click' order by id", [v], 4);
  expect(taps).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: "Design your shed", target: "designer" }),
    expect.objectContaining({ label: "Call us", target: "call" }),
    expect.objectContaining({ label: "Text us", target: "text" }),
    expect.objectContaining({ label: "View photo", target: "gallery" }),
  ]));

  await page.mouse.wheel(0, 3000);
  await page.waitForTimeout(400);
  await page.close({ runBeforeUnload: true });
  const [left] = await waitForRows<{ seconds: number; scroll: number }>("select seconds, scroll from site_events where visitor = $1 and kind = 'leave'", [v]);
  expect(left.seconds).toBeGreaterThanOrEqual(0);
  expect(left.scroll).toBeGreaterThan(0);
});

test("remembers the ad on the next page of the visit", async ({ page, context }) => {
  await isolate(context);
  await page.goto("/storage-sheds/?utm_source=facebook&utm_medium=paid&utm_campaign=e2e-fb");
  const v = await visitorId(page);
  await page.goto("/backyard-office/"); // same visit, typed in: still the Facebook ad
  const rows = await waitForRows<{ path: string; channel: string; campaign: string }>(
    "select path, channel, campaign from site_events where visitor = $1 and kind = 'view' order by id", [v], 2);
  expect(rows).toEqual([
    { path: "/storage-sheds", channel: "meta_ads", campaign: "e2e-fb" },
    { path: "/backyard-office", channel: "meta_ads", campaign: "e2e-fb" },
  ]);
});

test("the team's own browsers send nothing", async ({ page, context, baseURL }) => {
  await isolate(context);
  await context.addCookies([{ name: "ch_staff", value: "1", url: baseURL! }]);
  const beacons: string[] = [];
  page.on("request", (r) => r.url().includes("/api/t") && beacons.push(r.url()));
  await page.goto("/");
  const v = await visitorId(page);
  await page.getByRole("link", { name: "Design your shed" }).first().click();
  await page.waitForTimeout(2000);
  expect(beacons).toEqual([]);
  expect(await q("select 1 from site_events where visitor = $1", [v])).toHaveLength(0);
});
