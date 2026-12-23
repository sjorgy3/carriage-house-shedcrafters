import { expect, test, type Page } from "@playwright/test";
import { authCookie } from "../support/auth";
import { q, tag } from "../support/db";
import { expectNoSideScroll, watchErrors } from "../support/site";

// Face ID / fingerprint sign-in, with Chrome's simulated fingerprint reader.
async function fingerprintReader(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return { wrongFinger: () => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false }) };
}
async function admin(page: Page, baseURL: string) {
  const user = { sub: tag("pk"), email: `${tag("pk")}@test.local`, name: "Pat Admin" };
  await q("insert into profiles (id, email, full_name, role) values ($1, $2, $3, 'admin')", [user.sub, user.email, user.name]);
  await page.context().addCookies([authCookie(baseURL, user)]);
  return user;
}
const turnOn = (page: Page) => page.getByRole("region", { name: "Faster sign-in" }).getByRole("button", { name: /^Turn on/ });
const passkeyButton = (page: Page) => page.getByRole("button", { name: /^Sign in with/ });

test("turn on fingerprint sign-in, sign out, then get back in with one tap", async ({ page, baseURL }) => {
  const errors = watchErrors(page);
  await fingerprintReader(page);
  const user = await admin(page, baseURL!);
  await page.goto("/admin");
  await expectNoSideScroll(page);
  await turnOn(page).click();
  await expect(page.getByText(/^Done\. Next time/)).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.locator(".passkey-first > :first-child")).toHaveText(/Sign in with/); // now the main button
  await passkeyButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hi Pat");
  await expect(turnOn(page)).toHaveCount(0); // no more asking

  // Removing it signs out the logins made with it
  await page.goto("/admin/users");
  page.on("dialog", (d) => d.accept());
  await page.locator("#passkeys").getByRole("button", { name: "Remove" }).click();
  await expect.poll(async () => (await q("select 1 from passkeys where profile_id = $1", [user.sub])).length).toBe(0);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await passkeyButton(page).click();
  await expect(page.getByText("isn't set up here")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the wrong finger doesn't get in", async ({ page, baseURL }) => {
  const reader = await fingerprintReader(page);
  await admin(page, baseURL!);
  await page.goto("/admin");
  await turnOn(page).click();
  await expect(page.getByText(/^Done\. Next time/)).toBeVisible();
  await page.context().clearCookies();
  await reader.wrongFinger();
  await page.goto("/admin/login");
  await passkeyButton(page).click();
  await expect(page.getByText(/^Nothing happened/)).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("a copied sign-in can't be used twice", async ({ page, baseURL }) => {
  await fingerprintReader(page);
  await admin(page, baseURL!);
  await page.goto("/admin");
  await turnOn(page).click();
  await expect(page.getByText(/^Done\. Next time/)).toBeVisible();
  await page.context().clearCookies();
  await page.goto("/admin/login");
  const sent = page.waitForRequest(/passkey\/verify/);
  await passkeyButton(page).click();
  const body = (await sent).postDataJSON();
  await expect(page).toHaveURL(/\/admin$/);
  await page.context().clearCookies();
  const again = await page.request.post("/admin/auth/passkey/verify", { data: body });
  expect(again.status()).toBe(401);
  expect(again.headers()["set-cookie"]).toBeUndefined();
});

test("only admins can add a passkey", async ({ request }) => {
  for (const path of ["/admin/api/passkeys/options", "/admin/api/passkeys"]) {
    const res = await request.post(path, { data: {}, maxRedirects: 0 });
    expect([307, 401], path).toContain(res.status());
  }
});

test("\"Not now\" hides the offer", async ({ page, baseURL }) => {
  await fingerprintReader(page);
  await admin(page, baseURL!);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Not now" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hi Pat");
  await expect(turnOn(page)).toHaveCount(0);
});

test("Continue with Google signs an admin in", async ({ page }) => {
  await page.goto("/admin/login");
  await expectNoSideScroll(page);
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hi Test");
});
