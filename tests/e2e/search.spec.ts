import { expect, test } from "@playwright/test";
import { authCookie, idToken, STRANGER } from "../support/auth";
import { q, tag } from "../support/db";
import { expectNoSideScroll, watchErrors } from "../support/site";

// The search box at the top of every admin page.

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([authCookie(baseURL!)]);
});

const box = (page: import("@playwright/test").Page) => page.getByRole("combobox", { name: "Search the admin portal" });

test("typing a few letters shows a link straight to that part of a page", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/admin");
  await box(page).fill("click r");
  const hit = page.locator("#search-results").getByRole("option").first();
  await expect(hit).toContainText("Click rate");
  await expect(hit).toContainText("Marketing");
  await hit.click();
  await expect(page).toHaveURL(/\/admin\/marketing#campaigns$/);
  const section = page.locator("#campaigns");
  await expect(section).toHaveClass(/search-hit/);
  await expect(section).toBeInViewport();
  await expectNoSideScroll(page);
  expect(errors).toEqual([]);
});

test("keyboard: / to search, arrows to choose, Enter to go, and the date range is kept on the same page", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones have no keyboard shortcuts");
  await page.goto("/admin/marketing?d=7");
  await page.locator("body").click();
  await page.keyboard.press("/");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("why peop");
  await expect(page.locator("#search-results").getByRole("option", { selected: true })).toContainText("Why people leave");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/marketing\?d=7#leaving$/);
  await expect(page.locator("#leaving")).toBeInViewport();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("lea");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#search-results").getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveValue("");
});

test("finds customers and jobs by name or phone number", async ({ page }) => {
  const name = tag("Searchable Person");
  const [c] = await q<{ id: string }>("insert into contacts (name, phone, city) values ($1, '(801) 555-7788', 'Kaysville') returning id", [name]);
  const [j] = await q<{ id: string }>("insert into jobs (title, contact_id) values ($1, $2) returning id", [`Garden shed for ${name}`, c.id]);

  await page.goto("/admin/jobs");
  await box(page).fill(name.split(" ").slice(0, 2).join(" "));
  await expect(page.locator("#search-results").getByRole("option", { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(page.locator("#search-results").getByRole("option", { name: /Garden shed for/ }).first()).toBeVisible();

  await box(page).fill("555-7788");
  const person = page.locator("#search-results").getByRole("option").filter({ hasText: name }).first();
  await expect(person).toContainText("Kaysville");
  await person.click();
  await expect(page).toHaveURL(new RegExp(`/admin/contacts/${c.id}$`));

  await box(page).fill(`garden shed ${name.split(" ")[0]}`);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/admin/jobs/${j.id}$`));
});

test("nothing found offers a contact search instead", async ({ page }) => {
  await page.goto("/admin");
  await box(page).fill("qqzzxx");
  await page.getByRole("button", { name: /Nothing matches/ }).click();
  await expect(page).toHaveURL(/\/admin\/contacts\?q=qqzzxx$/);
});

test("people who aren't admins get nothing from the search list", async ({ request }) => {
  const signedOut = await request.get("/admin/search-data", { maxRedirects: 0 });
  expect(signedOut.status()).toBe(307);
  const notApproved = await request.get("/admin/search-data", { headers: { cookie: `crm_id=${idToken(STRANGER)}` } });
  expect(notApproved.status()).toBe(403);
});
