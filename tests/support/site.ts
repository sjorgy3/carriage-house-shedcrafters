import { expect, type BrowserContext, type Page } from "@playwright/test";

// Keeps browser tests away from real outside services: the quote email script (which emails the
// business), Google Analytics and Google Ads. The email script is answered with a fake "sent".
export async function isolate(context: BrowserContext) {
  const emails: Record<string, unknown>[] = [];
  await context.route(/script\.google\.com/, async (route) => {
    emails.push(JSON.parse(route.request().postData() || "{}"));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: "true" }) });
  });
  await context.route(/googletagmanager\.com|google-analytics\.com|googleadservices\.com|doubleclick\.net/, (route) => route.abort());
  // The 3D view is very slow on machines without a graphics card (GitHub Actions) and made every test that
  // scrolls past it slow too. The page works without it; the live check after a deploy makes sure it loads.
  await context.route(/\/designer\.js/, (route) => route.abort());
  return { emails };
}

/** Collects page errors so a test can fail on broken JavaScript. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

/** The page fits the screen: nothing sticks out sideways (a common phone layout bug). */
export async function expectNoSideScroll(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll, "page is wider than the screen").toBeLessThanOrEqual(width + 1);
}

/** The id analytics.js gave this browser. */
export const visitorId = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ch_v") || "null") as string);

/** Click a call/text link without the browser trying to open the phone app. */
export async function tapWithoutLeaving(page: Page, selector: string) {
  await page.evaluate((sel) => {
    window.addEventListener("click", (e) => e.preventDefault(), { once: true });
    (document.querySelector(sel) as HTMLElement).click();
  }, selector);
}
