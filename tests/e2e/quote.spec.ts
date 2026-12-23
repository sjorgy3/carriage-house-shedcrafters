import { expect, test } from "@playwright/test";
import { q, tag, waitForRows } from "../support/db";
import { isolate, visitorId } from "../support/site";

// The quote form: the most important thing on the website.

test("home page: a quote request reaches the admin portal and the email, tagged with its ad", async ({ page, context }) => {
  const { emails } = await isolate(context);
  await page.goto("/?utm_source=google&utm_medium=cpc&utm_campaign=e2e-quote");
  const v = await visitorId(page);
  const name = tag("Quote Home");
  await page.locator("#quote").scrollIntoViewIfNeeded();
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Phone number").fill("801-555-0142");
  await page.getByLabel("Email").fill("e2e@example.com");
  await page.getByRole("button", { name: "Get my free quote" }).click();
  await expect(page.locator("#thanks")).toBeVisible();

  const [c] = await waitForRows("select * from contacts where name = $1", [name]);
  expect(c).toMatchObject({ phone: "801-555-0142", email: "e2e@example.com", source: "website", channel: "google_ads", utm_campaign: "e2e-quote", visitor_id: v, landing_page: "/" });
  // the email script needs the address to send the customer their reply
  expect(emails.find((e) => e.name === name)).toMatchObject({ email: "e2e@example.com" });
  const kinds = (await waitForRows<{ kind: string }>("select kind from site_events where visitor = $1 and kind in ('form_start', 'quote')", [v], 2)).map((r) => r.kind);
  expect(kinds.sort()).toEqual(["form_start", "quote"]);
});

for (const path of ["/", "/storage-sheds/", "/backyard-office/"]) {
  test(`${path} asks for an email, catches typos in it, and passes it on`, async ({ page, context }) => {
    const { emails } = await isolate(context);
    await page.goto(path);
    const name = tag("Quote Email");
    await page.getByLabel("Your name").fill(name);
    await page.getByLabel("Phone number").fill("801-555-0177");
    await page.getByLabel(/^Email/).fill("pat@example");
    await page.locator("#qf .submit").click();
    await expect(page.locator("#e-email")).toHaveText("Please check your email address.");
    expect(emails).toHaveLength(0);
    await page.getByLabel(/^Email/).fill("pat@example.com");
    await page.locator("#qf .submit").click();
    await expect(page.locator("#thanks")).toBeVisible();
    const [c] = await waitForRows("select email from contacts where name = $1", [name]);
    expect(c).toEqual({ email: "pat@example.com" });
    expect(String(emails[0].message)).toContain("Email: pat@example.com"); // what the business sees
  });
}

test("landing page: quote request saved with its project", async ({ page, context }) => {
  await isolate(context);
  await page.goto("/storage-sheds/");
  const name = tag("Quote Landing");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Phone number").fill("(801) 555-0199");
  await page.getByLabel(/City/).fill("Kaysville");
  await page.locator("#qf .submit").click();
  await expect(page.locator("#thanks")).toBeVisible();
  const [c] = await waitForRows("select project, city, channel, landing_page from contacts where name = $1", [name]);
  expect(c).toEqual({ project: "Storage shed", city: "Kaysville", channel: "direct", landing_page: "/storage-sheds" });
});

test("missing name or a bad phone number shows an error and sends nothing", async ({ page, context }) => {
  const { emails } = await isolate(context);
  const sent: string[] = [];
  page.on("request", (r) => r.url().includes("/api/leads") && sent.push(r.url()));
  await page.goto("/storage-sheds/");
  await page.locator("#qf .submit").click();
  await expect(page.locator("#e-name")).toHaveText(/name/i);
  await page.getByLabel("Your name").fill("Pat");
  await page.getByLabel("Phone number").fill("555");
  await page.locator("#qf .submit").click();
  await expect(page.locator("#e-phone")).toHaveText(/10-digit/);
  await expect(page.locator("#thanks")).toBeHidden();
  expect(sent).toEqual([]);
  expect(emails).toEqual([]);
});

test("if the email service is down, the request is still saved and the visitor sees thanks", async ({ page, context }) => {
  await isolate(context);
  await context.route(/script\.google\.com/, (route) => route.fulfill({ status: 500, body: "down" }));
  await page.goto("/backyard-office/");
  const name = tag("Email Down");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Phone number").fill("8015550177");
  await page.locator("#qf .submit").click();
  await expect(page.locator("#thanks")).toBeVisible();
  expect(await waitForRows("select 1 from contacts where name = $1", [name])).toHaveLength(1);
});

test("if everything is down, the visitor is told to call instead", async ({ page, context }) => {
  await isolate(context);
  await context.route(/script\.google\.com/, (route) => route.fulfill({ status: 500, body: "down" }));
  await context.route(/\/api\/leads/, (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/storage-sheds/");
  await page.getByLabel("Your name").fill("Pat");
  await page.getByLabel("Phone number").fill("8015550177");
  await page.locator("#qf .submit").click();
  await expect(page.locator("#fail")).toBeVisible();
  await expect(page.locator("#fail")).toContainText("801-580-7925");
  expect(await q("select 1 from contacts where name = 'Pat' and phone = '8015550177'")).toHaveLength(0);
});
