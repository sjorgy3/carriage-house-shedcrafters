// Where website visitors and leads come from. Shared by the tracker (/api/t), /api/leads and the Marketing page.

export const CHANNELS = {
  google_ads: "Google Ads",
  meta_ads: "Facebook / Instagram ads",
  other_ads: "Other ads",
  search: "Google & other search",
  social: "Social media",
  email: "Email",
  referral: "Other websites",
  direct: "Typed in / bookmarks",
  // Leads that didn't come through the website form
  phone: "Phone call",
  referral_lead: "Word of mouth",
  manual: "Added by hand",
  before_tracking: "Website (before tracking)",
} as const;
export type Channel = keyof typeof CHANNELS;
export const AD_CHANNELS = ["google_ads", "meta_ads", "other_ads"] as const satisfies readonly Channel[];
export const channelLabel = (c: string | null | undefined) => CHANNELS[(c || "direct") as Channel] ?? c ?? "Unknown";

export type Touch = {
  source?: string | null; medium?: string | null; campaign?: string | null; term?: string | null;
  click_id?: string | null; click_type?: string | null; referrer?: string | null; landing?: string | null;
};

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|search\.aol|yandex)\./i;
const SOCIAL = /(^|\.)(facebook|fb|instagram|t\.co|twitter|x\.com|pinterest|nextdoor|tiktok|youtube|reddit|linkedin|threads)\./i;
const PAID = /^(cpc|ppc|paid|paidsocial|paid_social|paid-social|display|ads?)$/i;

export function hostOf(url: string | null | undefined) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Sorts a visit into a channel from its ad tags and the site it came from. */
export function channelFor(t: Touch): Channel {
  const src = (t.source || "").toLowerCase();
  const med = (t.medium || "").toLowerCase();
  const ref = hostOf(t.referrer) || "";
  const clickType = (t.click_type || "").toLowerCase();
  if (["gclid", "gbraid", "wbraid"].includes(clickType) || (/google/.test(src) && PAID.test(med))) return "google_ads";
  if (/(facebook|instagram|meta|fb|ig)/.test(src) && PAID.test(med)) return "meta_ads";
  if (PAID.test(med)) return "other_ads";
  if (med === "email" || src === "email" || src === "newsletter") return "email";
  if (clickType === "fbclid" || /(facebook|instagram|nextdoor|pinterest|tiktok|youtube|social)/.test(src) || med === "social" || SOCIAL.test(ref + ".")) return "social";
  if (med === "organic" || SEARCH.test(ref + ".")) return "search";
  if (src) return "referral";
  if (ref && !/carriagehousesheds\.com$/.test(ref)) return "referral";
  return "direct";
}

/** Cleans up attribution sent from the browser. */
export function cleanTouch(raw: unknown): Touch {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const s = (k: string, max = 200) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, max) : "") || null;
  const clickType = s("click_type", 10);
  return {
    source: s("source", 100), medium: s("medium", 100), campaign: s("campaign", 200), term: s("term", 200),
    click_id: s("click_id", 300),
    click_type: clickType && ["gclid", "gbraid", "wbraid", "fbclid", "msclkid"].includes(clickType) ? clickType : null,
    referrer: s("referrer", 500), landing: s("landing", 300),
  };
}
