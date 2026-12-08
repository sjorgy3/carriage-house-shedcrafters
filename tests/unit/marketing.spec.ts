import { expect, test } from "@playwright/test";
import { channelFor, channelLabel, cleanTouch, hostOf } from "../../lib/marketing";

// How visits and leads get sorted into channels. Wrong answers here mean wrong numbers on the Marketing page.

test.describe("channelFor", () => {
  const cases: [string, Parameters<typeof channelFor>[0], string][] = [
    ["Google Ads auto-tagging (gclid)", { click_type: "gclid", click_id: "x" }, "google_ads"],
    ["Google Ads on iPhone (gbraid)", { click_type: "gbraid" }, "google_ads"],
    ["Google Ads tagged by hand", { source: "google", medium: "cpc", campaign: "spring" }, "google_ads"],
    ["Facebook paid", { source: "facebook", medium: "paid" }, "meta_ads"],
    ["Instagram paid social", { source: "ig", medium: "paid_social" }, "meta_ads"],
    ["Other paid ads", { source: "nextdoor", medium: "cpc" }, "other_ads"],
    ["Email newsletter", { source: "newsletter", medium: "email" }, "email"],
    ["Facebook post (fbclid, not paid)", { click_type: "fbclid" }, "social"],
    ["Facebook app referrer", { referrer: "https://m.facebook.com/" }, "social"],
    ["Instagram referrer", { referrer: "https://l.instagram.com/?u=x" }, "social"],
    ["Google search", { referrer: "https://www.google.com/" }, "search"],
    ["Bing search", { referrer: "https://www.bing.com/search?q=sheds" }, "search"],
    ["DuckDuckGo", { referrer: "https://duckduckgo.com/" }, "search"],
    ["Some other website", { referrer: "https://utahhomeshow.com/vendors" }, "referral"],
    ["Tagged link from a partner", { source: "homeshow" }, "referral"],
    ["Typed in", {}, "direct"],
    ["Our own site isn't a referral", { referrer: "https://www.carriagehousesheds.com/storage-sheds/" }, "direct"],
    ["Bad referrer text", { referrer: "not a url" }, "direct"],
  ];
  for (const [name, touch, want] of cases) {
    test(name, () => expect(channelFor(touch)).toBe(want));
  }
});

test("cleanTouch trims, caps lengths and drops unknown click types", () => {
  const t = cleanTouch({ source: "  google ", campaign: "x".repeat(500), click_type: "evil", click_id: "abc", referrer: 5, extra: "nope" });
  expect(t.source).toBe("google");
  expect(t.campaign).toHaveLength(200);
  expect(t.click_type).toBeNull();
  expect(t.referrer).toBeNull();
  expect(t).not.toHaveProperty("extra");
  expect(cleanTouch(null)).toEqual({ source: null, medium: null, campaign: null, term: null, click_id: null, click_type: null, referrer: null, landing: null });
  expect(cleanTouch("garbage").source).toBeNull();
});

test("hostOf and channel labels", () => {
  expect(hostOf("https://www.google.com/search")).toBe("google.com");
  expect(hostOf("nope")).toBeNull();
  expect(hostOf(null)).toBeNull();
  expect(channelLabel("google_ads")).toBe("Google Ads");
  expect(channelLabel(null)).toBe("Typed in / bookmarks");
  expect(channelLabel("something_new")).toBe("something_new");
});
