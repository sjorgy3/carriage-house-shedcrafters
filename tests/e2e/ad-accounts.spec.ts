import { expect, test } from "@playwright/test";
import { authCookie } from "../support/auth";
import { q } from "../support/db";

// Connecting Google Ads, Google Analytics and Meta, then syncing, against fake versions of their
// APIs (tests/support/fake-ads.mjs). The connection is shared, so these run one at a time, once.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "runs once, at computer size");

const fake = (path: string) => fetch(`${process.env.FAKE_ADS_URL}${path}`, { method: "POST" });

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([authCookie(baseURL!)]);
  await fake("/control/reset");
});

test.afterAll(async () => {
  await q("delete from settings where key like 'google_%' or key like 'ga4_%' or key like 'meta_%'");
});

test("connect Google: picks the accounts, pulls campaigns and Analytics", async ({ page }) => {
  await page.goto("/admin/marketing#connections");
  await page.locator("#connections").getByRole("link", { name: "Connect Google" }).click();
  await expect(page).toHaveURL(/connected=google/);
  await expect(page.getByText("Connected to Google")).toBeVisible();
  // Only one ad account and one property: picked automatically, client account found under the manager
  await expect(page.locator("#connections")).toContainText("123-456-7890");
  await expect(page.locator("#connections")).toContainText("424242");

  const ads = await q("select campaign_id, campaign, impressions, clicks, cost, conversions, calls from ad_daily where channel = 'google_ads' order by day desc");
  expect(ads).toEqual([
    { campaign_id: "111", campaign: "Storage sheds - Utah", impressions: 1000, clicks: 50, cost: 75.5, conversions: 3, calls: 2 },
    { campaign_id: "111", campaign: "Storage sheds - Utah", impressions: 800, clicks: 30, cost: 44.5, conversions: 1, calls: 1 },
  ]); // the empty campaign isn't stored
  expect(await q("select channel_group, sessions from ga_daily order by sessions desc")).toEqual([
    { channel_group: "Paid Search", sessions: 40 }, { channel_group: "Organic Search", sessions: 25 },
  ]);

  // The token is stored encrypted, never as plain text
  const [tok] = await q<{ value: string }>("select value from settings where key = 'google_refresh_token'");
  expect(tok.value).toMatch(/^v1\./);
  expect(tok.value).not.toContain("refresh-token-123");

  const campaigns = page.locator("#campaigns");
  await expect(campaigns).toContainText("Storage sheds - Utah");
  await expect(campaigns).toContainText("4.4%"); // 80 clicks / 1,800 shown
  await expect(campaigns).toContainText("$120.00");
  await expect(campaigns).toContainText("$1.50"); // per click
  await expect(campaigns.locator('[data-l="Calls from ad"]').first()).toHaveText("3"); // 2 + 1 calls straight from the ad
  await expect(page.locator("#google-analytics")).toContainText("Paid Search");
});

test("connect Meta: a bad token is explained, a good one pulls every page of results", async ({ page }) => {
  await page.goto("/admin/marketing#connections");
  await page.getByLabel("Ad account ID").fill("act_555000");
  await page.getByLabel("Access token").fill("EAAB-wrong-token-that-is-long-enough");
  await page.getByRole("button", { name: "Connect Meta" }).click();
  await expect(page.locator("#connections .error")).toContainText("Invalid OAuth access token");

  await page.getByLabel("Access token").fill("EAAB-test-token-that-is-long-enough");
  await page.getByRole("button", { name: "Connect Meta" }).click();
  await expect(page.locator("#connections")).toContainText("Connected to Carriage House Sheds");
  expect(await q("select campaign_id, cost, conversions from ad_daily where channel = 'meta_ads' order by campaign_id")).toEqual([
    { campaign_id: "m1", cost: 25.5, conversions: 2 },
    { campaign_id: "m2", cost: 10, conversions: 0 },
  ]);
  await expect(page.locator("#campaigns")).toContainText("Sheds - lead form");
});

test("synced spend replaces typed-in spend for that account", async ({ page }) => {
  await page.goto("/admin/marketing?d=7");
  // Google $120 + Meta $35.50, from the sync
  await expect(page.locator(".stat", { hasText: "Ad spend" })).toContainText("$155.50");
});

test("one platform failing doesn't stop the others, and the error is shown", async ({ page, request }) => {
  await fake("/control/fail?what=ads");
  const res = await request.post("/api/cron/ad-sync", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  const { results } = await res.json();
  expect(results).toEqual(expect.arrayContaining([
    // The Ads API said no, so the same numbers come from Google Analytics instead
    { source: "google_ads", ok: true, rows: 1, message: expect.stringContaining("no access level for the Google Ads API") },
    { source: "ga4", ok: true, rows: 2 },
    { source: "meta_ads", ok: true, rows: 2 },
  ]));
  expect(await q("select campaign_id, campaign, impressions, clicks, cost, conversions from ad_daily where channel = 'google_ads'")).toEqual([
    { campaign_id: "111", campaign: "Storage sheds - Utah", impressions: 900, clicks: 45, cost: 70.25, conversions: 2 },
  ]); // "(not set)" (visits that weren't from an ad) isn't a campaign
  await page.goto("/admin/marketing#connections");
  await expect(page.locator("#connections .mini li", { hasText: "Google Ads" })).toContainText("(via Analytics)");

  // Both down: the error is shown, and old Google Ads numbers are kept
  await fake("/control/fail?what=ga");
  const res2 = await request.post("/api/cron/ad-sync", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect((await res2.json()).results).toEqual(expect.arrayContaining([
    { source: "google_ads", ok: false, message: expect.stringContaining("backend error") },
  ]));
  expect((await q("select 1 from ad_daily where channel = 'google_ads'")).length).toBe(1);
  await page.reload();
  await expect(page.locator("#connections")).toContainText("backend error");

  await fake("/control/reset");
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.locator("#connections .mini li", { hasText: "Google Ads" })).toContainText("2 rows");
});

test("disconnect removes the saved access", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/admin/marketing#connections");
  await page.locator(".conn", { hasText: "Meta" }).getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect Meta" })).toBeVisible();
  await page.locator(".conn", { hasText: "Google Ads" }).getByRole("button", { name: "Disconnect" }).click();
  await expect(page.locator("#connections").getByRole("link", { name: "Connect Google" })).toBeVisible();
  expect(await q("select key from settings where key like 'google_%' or key like 'meta_%'")).toEqual([]);
});
