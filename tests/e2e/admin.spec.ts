import { expect, test, type Page } from "@playwright/test";
import { authCookie } from "../support/auth";
import { q, tag, waitForRows } from "../support/db";
import { expectNoSideScroll, watchErrors } from "../support/site";

// The admin portal as the family uses it, signed in as an admin.

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([authCookie(baseURL!)]);
});

const PAGES: [string, string][] = [
  ["/admin", "Hi Test"], ["/admin/leads", "Leads"], ["/admin/contacts", "Contacts"], ["/admin/jobs", "Job tracker"],
  ["/admin/calendar", "Calendar"], ["/admin/marketing", "Marketing"], ["/admin/users", "Users"],
];
for (const [path, heading] of PAGES) {
  test(`${path} opens, fits the screen and has no errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    await expectNoSideScroll(page);
    expect(errors).toEqual([]);
  });
}

async function newLead(name: string) {
  const [c] = await q<{ id: string }>("insert into contacts (name, phone, project, source, channel) values ($1, '8015550123', 'Workshop', 'website', 'google_ads') returning id", [name]);
  return c.id;
}
const leadRow = (page: Page, name: string) => page.locator("li.lead", { hasText: name });

test("leads: tick reached out, then cross off and put back", async ({ page }) => {
  const name = tag("Lead Flow");
  const id = await newLead(name);
  await page.goto("/admin/leads");
  const row = leadRow(page, name);
  await expect(row).toBeVisible();
  await expect(row.getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:8015550123");
  await expect(row.getByRole("link", { name: "Text" })).toHaveAttribute("href", "sms:8015550123?&body=Hey%20Lead!%20");

  await row.getByRole("checkbox").check();
  const [r1] = await waitForRows("select reached_out_by from contacts where id = $1 and reached_out_at is not null", [id]);
  expect(r1.reached_out_by).toBe("Test Admin");

  await page.goto("/admin/leads?view=reached");
  await leadRow(page, name).getByRole("button", { name: "Cross off" }).click();
  await waitForRows("select 1 from contacts where id = $1 and crossed_off_at is not null", [id]);
  await page.goto("/admin/leads?view=crossed");
  await leadRow(page, name).getByRole("button", { name: "Put back" }).click();
  await waitForRows("select 1 from contacts where id = $1 and crossed_off_at is null", [id]);
});

test("dashboard lists new leads waiting the longest", async ({ page }) => {
  const name = tag("Waiting");
  await q("insert into contacts (name, phone, created_at) values ($1, '8015550124', now() - interval '20 days')", [name]);
  await page.goto("/admin");
  await expect(page.locator("li.lead", { hasText: name })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Marketing/ })).toBeVisible();
});

test("job tracker: create a job, add expenses and a payment, totals add up", async ({ page }) => {
  const title = tag("Job");
  await page.goto("/admin/jobs/new");
  await page.getByLabel("Job name").fill(title);
  await page.getByLabel("Price quoted ($)").fill("8,500");
  await page.getByLabel("Start date").fill("2027-03-01");
  await page.getByRole("button", { name: "Create job" }).click();
  await expect(page).toHaveURL(/\/admin\/jobs\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(title);

  await page.getByRole("link", { name: /Expenses/ }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  const form = page.locator("section", { hasText: "Expenses without a receipt" }).locator("form.add-line");
  await form.getByLabel("Description").fill("Lumber");
  await form.getByLabel("Amount").fill("1,234.56");
  await form.getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".line", { hasText: "Lumber" })).toBeVisible();
  await form.getByLabel("Category").selectOption("permits");
  await form.getByLabel("Description").fill("Building permit");
  await form.getByLabel("Amount").fill("85");
  await form.getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".big-total")).toHaveText("$1,319.56");

  const [job] = await q<{ id: string }>("select id from jobs where title = $1", [title]);
  const exp = await q("select category, amount, added_by from job_expenses where job_id = $1 order by amount desc", [job.id]);
  expect(exp).toEqual([
    { category: "materials", amount: 1234.56, added_by: "Test Admin" },
    { category: "permits", amount: 85, added_by: "Test Admin" },
  ]);

  await page.goto("/admin/jobs?status=all");
  const row = page.locator(".tr", { hasText: title });
  await expect(row).toContainText("$8,500.00");
  await expect(row).toContainText("$1,319.56");
  await expect(row).toContainText("$7,180.44");
});

test("job tracker: the All tab includes cancelled jobs, Active & done hides them", async ({ page }) => {
  const title = tag("Cancelled");
  await q("insert into jobs (title, status) values ($1, 'cancelled')", [title]);
  await page.goto("/admin/jobs");
  await expect(page.getByText(title)).toHaveCount(0);
  await page.getByRole("link", { name: "All", exact: true }).click();
  await expect(page.getByText(title)).toBeVisible();
});

test("marketing: shows tracked taps and saves ad spend", async ({ page, request }) => {
  const label = tag("E2E Button");
  const v = tag("v");
  await request.post("/api/t", {
    headers: { "content-type": "text/plain", "user-agent": "Mozilla/5.0 (iPhone) Mobile" },
    data: JSON.stringify({ v, s: v, a: { click_type: "gclid" }, e: [{ k: "view", p: "/" }, { k: "click", p: "/", l: label, t: "call" }] }),
  });
  await page.goto("/admin/marketing?d=7");
  await expect(page.locator(".table.clicks")).toContainText(label);
  await expect(page.locator(".table.mk").first()).toContainText("Google Ads");

  const form = page.locator("form.spend-form");
  await form.getByLabel("Month").fill("2026-01");
  await form.getByLabel("Ad account").selectOption("meta_ads");
  await form.getByLabel("Amount spent").fill("123.45");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".mini li", { hasText: "Jan 2026" })).toContainText("$123.45");
  expect(await q("select channel, amount from ad_spend where month = '2026-01-01'")).toEqual([{ channel: "meta_ads", amount: 123.45 }]);
});

test("calendar shows scheduled jobs and the Google Calendar link", async ({ page }) => {
  const title = tag("Cal Job");
  await q("insert into jobs (title, status, start_date) values ($1, 'scheduled', current_date)", [title]);
  await page.goto("/admin/calendar");
  // month grid on computers, day list on phones
  await expect(page.getByText(title).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Google Calendar/ }).first()).toHaveAttribute("href", /calendar\.google\.com.*webcal/);
});
