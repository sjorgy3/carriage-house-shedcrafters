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

test("the 3D designer loads and changes the design", async ({ page, context }) => {
  await isolate(context);
  const errors = watchErrors(page);
  await page.goto("/#design");
  await expect(page.locator("#view canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#load")).toBeHidden();
  const before = await page.locator("#sum").textContent();
  await page.locator('[data-o="length"] button[data-v="16"]').click();
  await expect(page.locator("#sum")).not.toHaveText(before || "");
  expect(errors).toEqual([]);
});

test("the 3D designer shows the framing for every style", async ({ page, context }) => {
  await isolate(context);
  const errors = watchErrors(page);
  await page.goto("/#design");
  await expect(page.locator("#view canvas")).toBeVisible({ timeout: 15_000 });
  const framing = page.getByRole("button", { name: "Framing" });
  await framing.click();
  await expect(framing).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate("three.framing")).toBe(true);
  // every roof style and extra builds its framing without errors
  for (const design of ["style=slant,width=16,length=24,doorSide=end,windows=4", "width=12,length=16,dormer,porch,ramp,transom,windows=4", "width=6,length=8,doors=single", "width=14,length=20,doors=french,shutters,boxes"]) {
    await page.evaluate((d) => (window as any).apply(d, ""), design);
  }
  expect(await page.evaluate("three.framing")).toBe(true);
  await framing.click();
  await expect(framing).toHaveAttribute("aria-pressed", "false");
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
