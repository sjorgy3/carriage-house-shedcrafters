import { expect, test } from "@playwright/test";

// After every deploy: is the live site up and wired together? Nothing here creates data.

const site = () => test.info().project.use.baseURL!;
const staff = { cookie: "ch_staff=1" }; // the tracker drops anything sent with this

test.beforeEach(async ({ context, baseURL }) => {
  // Count nothing: mark the browser as the team's and keep Google's tags out of it
  await context.addCookies([{ name: "ch_staff", value: "1", url: baseURL! }]);
  await context.route(/googletagmanager\.com|google-analytics\.com|googleadservices\.com|doubleclick\.net/, (r) => r.abort());
  await context.route(/script\.google\.com/, (r) => r.abort()); // never email the business
});

for (const path of ["/", "/storage-sheds", "/backyard-office"]) {
  test(`${path} is up with a quote form and call button`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("#qf")).toBeAttached();
    await expect(page.locator('a[href="tel:+18015807925"]').first()).toBeVisible();
    expect(await page.evaluate(() => typeof (window as unknown as { chTrack?: unknown }).chTrack)).toBe("function");
    expect(errors).toEqual([]);
  });
}

test("the 3D designer loads", async ({ page }) => {
  // Files added by a deploy can take a minute or so to show up everywhere on CloudFront, so keep trying
  test.setTimeout(150_000);
  await expect(async () => {
    await page.goto("/");
    await page.locator("#design").scrollIntoViewIfNeeded();
    await expect(page.locator("#view canvas")).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 120_000, intervals: [5_000] });
});

test("the team's browser sends no tracking", async ({ page }) => {
  const beacons: string[] = [];
  page.on("request", (r) => r.url().includes("/api/t") && beacons.push(r.url()));
  await page.goto("/");
  await page.getByRole("link", { name: "Design your shed" }).first().click();
  await page.waitForTimeout(2000);
  expect(beacons).toEqual([]);
});

test("Google Analytics and Ads tags are still on the site", async ({ request }) => {
  const js = await (await request.get("/analytics.js")).text();
  expect(js).toContain("G-67GKJMR40G");
  expect(js).toContain("AW-403034957");
  expect(js).toContain("/api/t");
});

test("the site can reach its database", async ({ request }) => {
  expect((await request.get("/api/health")).status()).toBe(200);
});

test("the APIs answer without saving anything", async ({ request }) => {
  // tracker: staff cookie means nothing is stored
  expect((await request.post("/api/t", { headers: { ...staff, "content-type": "text/plain" }, data: "{}" })).status()).toBe(204);
  // quote API: a bad phone is rejected; the bot trap answers OK and saves nothing
  expect((await request.post("/api/leads", { data: { name: "Smoke Test", phone: "1" } })).status()).toBe(400);
  const trap = await request.post("/api/leads", { data: { name: "Smoke Test", phone: "8015550100", hp_extra: "smoke-test" } });
  expect(trap.status()).toBe(200);
  expect((await request.get("/api/calendar/not-the-key.ics")).status()).toBe(404);
});

test("the admin portal is locked and sign-in works", async ({ request }) => {
  for (const path of ["/admin", "/admin/leads", "/admin/marketing"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(307);
    expect(res.headers().location, path).toContain("/admin/login");
  }
  expect((await request.get("/admin/login")).status()).toBe(200);
  const signIn = await request.get("/admin/auth/login", { maxRedirects: 0 });
  expect(signIn.status()).toBeGreaterThanOrEqual(300);
  expect(signIn.headers().location).toMatch(/^https:\/\/carriage-house-sheds-admin\.auth\.us-west-2\.amazoncognito\.com\/oauth2\/authorize/);
});

test("the bare domain and admin subdomain work", async ({ request }) => {
  test.skip(!site().includes("carriagehousesheds.com"), "only for the real domain");
  const apex = await request.get("https://carriagehousesheds.com/", { maxRedirects: 0 });
  expect([301, 302, 307, 308]).toContain(apex.status());
  expect(apex.headers().location).toMatch(/^https:\/\/www\.carriagehousesheds\.com/);
  expect((await request.get("https://admin.carriagehousesheds.com/admin/login")).status()).toBe(200);
});
