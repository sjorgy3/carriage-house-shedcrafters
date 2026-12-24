// Turns each platform's report into rows for ad_daily / ga_daily. No network or database here,
// so it's easy to test (tests/unit/ads-parse.spec.ts).

export type AdRow = { day: string; channel: "google_ads" | "meta_ads"; campaign_id: string; campaign: string | null; impressions: number; clicks: number; cost: number; conversions: number; calls: number };
export type GaRow = { day: string; channel_group: string; sessions: number; users: number; engaged_sessions: number; key_events: number };

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const int = (v: unknown) => Math.round(num(v));
const cents = (n: number) => Math.round(n * 100) / 100;
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Google Ads googleAds:searchStream response (a list of batches). Cost comes in millionths of the currency. */
export function parseGoogleAds(batches: unknown): AdRow[] {
  const out: AdRow[] = [];
  for (const batch of Array.isArray(batches) ? batches : [batches]) {
    for (const r of (batch as { results?: unknown[] })?.results ?? []) {
      const x = r as { campaign?: { id?: string; name?: string }; metrics?: Record<string, unknown>; segments?: { date?: string } };
      if (!isDay(x.segments?.date) || !x.campaign?.id) continue;
      out.push({
        day: x.segments.date, channel: "google_ads", campaign_id: String(x.campaign.id), campaign: x.campaign.name ?? null,
        impressions: int(x.metrics?.impressions), clicks: int(x.metrics?.clicks),
        cost: cents(num(x.metrics?.costMicros) / 1e6), conversions: cents(num(x.metrics?.conversions)),
        calls: int(x.metrics?.phoneCalls),
      });
    }
  }
  return out;
}

// Meta reports many action types; these are the ones that mean "someone became a lead".
const META_LEAD_ACTIONS = new Set(["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_web_lead", "contact", "offsite_conversion.fb_pixel_contact"]);

/** Meta Marketing API /act_<id>/insights rows (level=campaign, time_increment=1). */
export function parseMetaInsights(data: unknown): AdRow[] {
  const out: AdRow[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const x = r as { date_start?: string; campaign_id?: string; campaign_name?: string; spend?: string; impressions?: string; clicks?: string; actions?: { action_type: string; value: string }[] };
    if (!isDay(x.date_start) || !x.campaign_id) continue;
    const leads = (x.actions ?? []).filter((a) => META_LEAD_ACTIONS.has(a.action_type)).reduce((t, a) => t + num(a.value), 0);
    out.push({
      day: x.date_start, channel: "meta_ads", campaign_id: String(x.campaign_id), campaign: x.campaign_name ?? null,
      impressions: int(x.impressions), clicks: int(x.clicks), cost: cents(num(x.spend)), conversions: cents(leads), calls: 0,
    });
  }
  return out;
}

/** Google Analytics Data API runReport with dimensions [date, sessionDefaultChannelGroup]
 *  and metrics [sessions, totalUsers, engagedSessions, keyEvents]. */
export function parseGa4(report: unknown): GaRow[] {
  const rows = (report as { rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[] })?.rows ?? [];
  const out: GaRow[] = [];
  for (const r of rows) {
    const d = r.dimensionValues?.[0]?.value ?? "";
    if (!/^\d{8}$/.test(d)) continue;
    const m = r.metricValues ?? [];
    out.push({
      day: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, channel_group: r.dimensionValues?.[1]?.value || "Unassigned",
      sessions: int(m[0]?.value), users: int(m[1]?.value), engaged_sessions: int(m[2]?.value), key_events: cents(num(m[3]?.value)),
    });
  }
  return out;
}

type Ga4Report = { rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[] };
const NO_CAMPAIGN = new Set(["", "(not set)", "(none)", "0"]);

/** Google Ads numbers as Google Analytics reports them (the GA4 property is linked to the Ads account),
 *  for when the Google Ads API can't be used yet (the Cloud project has no Ads API access level yet).
 *  Both reports use dimensions [date, sessionGoogleAdsCampaignId, sessionGoogleAdsCampaignName].
 *  `costs` has metrics [advertiserAdImpressions, advertiserAdClicks, advertiserAdCost];
 *  `keyEvents` has [keyEvents] (quote forms and calls marked as key events in Analytics). */
export function parseGa4GoogleAds(costs: unknown, keyEvents: unknown): AdRow[] {
  const byKey = new Map<string, AdRow>();
  const get = (r: NonNullable<Ga4Report["rows"]>[number]) => {
    const d = r.dimensionValues?.[0]?.value ?? "";
    const id = (r.dimensionValues?.[1]?.value ?? "").trim();
    if (!/^\d{8}$/.test(d) || NO_CAMPAIGN.has(id)) return null;
    const day = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const k = `${day}|${id}`;
    let row = byKey.get(k);
    if (!row) {
      const name = r.dimensionValues?.[2]?.value;
      row = { day, channel: "google_ads", campaign_id: id, campaign: name && !NO_CAMPAIGN.has(name) ? name : null, impressions: 0, clicks: 0, cost: 0, conversions: 0, calls: 0 };
      byKey.set(k, row);
    }
    return row;
  };
  for (const r of (costs as Ga4Report)?.rows ?? []) {
    const row = get(r);
    if (!row) continue;
    const m = r.metricValues ?? [];
    row.impressions += int(m[0]?.value);
    row.clicks += int(m[1]?.value);
    row.cost = cents(row.cost + num(m[2]?.value));
  }
  for (const r of (keyEvents as Ga4Report)?.rows ?? []) {
    const row = get(r);
    if (row) row.conversions = cents(row.conversions + num(r.metricValues?.[0]?.value));
  }
  return [...byKey.values()];
}

/** "123-456-7890" or "act_123" → the bare id each API wants. */
export const googleCustomerId = (v: string | null | undefined) => (v || "").replace(/\D/g, "");
export const metaAccountId = (v: string | null | undefined) => (v || "").replace(/^act_/, "").replace(/\D/g, "");
