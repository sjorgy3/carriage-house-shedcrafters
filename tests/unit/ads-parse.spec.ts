import { expect, test } from "@playwright/test";
import { googleCustomerId, metaAccountId, parseGa4, parseGoogleAds, parseMetaInsights } from "../../lib/ads/parse";

// Reading each ad platform's report format. A mistake here shows the wrong spend.

test("Google Ads: cost comes in millionths of a dollar, counts as strings", () => {
  const rows = parseGoogleAds([{ results: [
    { campaign: { id: "111", name: "Sheds" }, metrics: { impressions: "1000", clicks: "50", costMicros: "75500000", conversions: 2.5 }, segments: { date: "2026-12-01" } },
    { campaign: { id: "222" }, metrics: {}, segments: { date: "2026-12-01" } },
    { campaign: { name: "no id" }, metrics: { clicks: "1" }, segments: { date: "2026-12-01" } },
    { campaign: { id: "333" }, metrics: { clicks: "1" }, segments: { date: "12/01/2026" } },
  ] }, { results: [] }]);
  expect(rows).toEqual([
    { day: "2026-12-01", channel: "google_ads", campaign_id: "111", campaign: "Sheds", impressions: 1000, clicks: 50, cost: 75.5, conversions: 2.5 },
    { day: "2026-12-01", channel: "google_ads", campaign_id: "222", campaign: null, impressions: 0, clicks: 0, cost: 0, conversions: 0 },
  ]);
  expect(parseGoogleAds(null)).toEqual([]);
  expect(parseGoogleAds({ results: [] })).toEqual([]);
});

test("Meta: spend in dollars, and only lead-type actions count as conversions", () => {
  const rows = parseMetaInsights([
    { date_start: "2026-12-02", campaign_id: "m1", campaign_name: "Lead form", spend: "25.505", impressions: "1200", clicks: "40",
      actions: [{ action_type: "lead", value: "2" }, { action_type: "onsite_conversion.lead_grouped", value: "1" }, { action_type: "link_click", value: "40" }, { action_type: "page_engagement", value: "90" }] },
    { date_start: "2026-12-02", campaign_id: "m2", spend: "abc" },
    { campaign_id: "m3", spend: "5" },
  ]);
  expect(rows).toEqual([
    { day: "2026-12-02", channel: "meta_ads", campaign_id: "m1", campaign: "Lead form", impressions: 1200, clicks: 40, cost: 25.51, conversions: 3 },
    { day: "2026-12-02", channel: "meta_ads", campaign_id: "m2", campaign: null, impressions: 0, clicks: 0, cost: 0, conversions: 0 },
  ]);
  expect(parseMetaInsights(undefined)).toEqual([]);
});

test("Google Analytics: dates come as YYYYMMDD", () => {
  expect(parseGa4({ rows: [
    { dimensionValues: [{ value: "20261203" }, { value: "Paid Search" }], metricValues: [{ value: "40" }, { value: "35" }, { value: "22" }, { value: "4.5" }] },
    { dimensionValues: [{ value: "20261203" }, { value: "" }], metricValues: [{ value: "1" }] },
    { dimensionValues: [{ value: "(other)" }, { value: "Direct" }], metricValues: [] },
  ] })).toEqual([
    { day: "2026-12-03", channel_group: "Paid Search", sessions: 40, users: 35, engaged_sessions: 22, key_events: 4.5 },
    { day: "2026-12-03", channel_group: "Unassigned", sessions: 1, users: 0, engaged_sessions: 0, key_events: 0 },
  ]);
  expect(parseGa4({})).toEqual([]);
});

test("account IDs are cleaned up however they're pasted", () => {
  expect(googleCustomerId("123-456-7890")).toBe("1234567890");
  expect(googleCustomerId(null)).toBe("");
  expect(metaAccountId("act_555000")).toBe("555000");
  expect(metaAccountId(" 555000 ")).toBe("555000");
});
