import { expect, test } from "@playwright/test";
import { expectNoSideScroll, isolate, watchErrors } from "../support/site";

// The public pages people land on from ads and Google.

const PAGES = [
  { path: "/", heading: "You design it. We build it." },
  { path: "/storage-sheds/", heading: /storage shed/i },
  { path: "/backyard-office/", heading: /office/i },
];

for (const { path, heading } of PAGES) {
  test(`${path} loads with working call, text and quote buttons`, async ({ page, context }) => {
    await isolate(context);
    const errors = watchErrors(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    await expect(page.locator('a[href="tel:+18015807925"]').first()).toBeVisible();
    expect(await page.locator('a[href^="sms:+18015807925"]').count()).toBeGreaterThan(0);
    await expect(page.locator("#qf")).toBeAttached();
    await expectNoSideScroll(page);
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });
}

test("the privacy policy opens from the footer of every page", async ({ page, context }) => {
  await isolate(context);
  for (const { path } of PAGES) {
    await page.goto(path);
    await expect(page.locator("footer").getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/privacy/");
  }
  const errors = watchErrors(page);
  expect((await page.goto("/privacy/"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
  await expectNoSideScroll(page);
  expect(errors).toEqual([]);
});

test("the gallery opens photos", async ({ page, context }) => {
  await isolate(context);
  await page.goto("/#work");
  await page.locator(".ph .open").first().click();
  await expect(page.locator("dialog[open], .lightbox.on, [role=dialog]").first()).toBeVisible();
});

test("search engines can read the site", async ({ request }) => {
  expect((await request.get("/robots.txt")).status()).toBe(200);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<urlset");
  expect((await request.get("/tool-sheds/")).status()).toBeLessThan(400);
});
