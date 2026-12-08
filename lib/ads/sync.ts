import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db, row, rows } from "../db";
import { googleCustomerId, metaAccountId, parseGa4, parseGa4GoogleAds, parseGoogleAds, parseMetaInsights, type AdRow, type GaRow } from "./parse";

// Pulls spend and results from Google Ads, Meta and Google Analytics into ad_daily / ga_daily.
// Runs every night (sst.config.ts → /api/cron/ad-sync) and from "Sync now" on the Marketing page.
// Connections (tokens, chosen accounts) live in the settings table; tokens are encrypted.

// API versions: Google Ads v26 (supported to Nov 2027), Meta v27.0, GA4 Data/Admin v1beta.
const env = (k: string, d = "") => process.env[k] || d;
const API = {
  googleAuth: () => env("GOOGLE_OAUTH_AUTH_URL", "https://accounts.google.com/o/oauth2/v2/auth"),
  googleToken: () => env("GOOGLE_OAUTH_TOKEN_URL", "https://oauth2.googleapis.com/token"),
  googleAds: () => env("GOOGLE_ADS_API_BASE", "https://googleads.googleapis.com/v26"),
  gaData: () => env("GA4_DATA_API_BASE", "https://analyticsdata.googleapis.com/v1beta"),
  gaAdmin: () => env("GA4_ADMIN_API_BASE", "https://analyticsadmin.googleapis.com/v1beta"),
  meta: () => env("META_GRAPH_BASE", "https://graph.facebook.com/v27.0"),
};
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/adwords", "https://www.googleapis.com/auth/analytics.readonly"];
const usable = (v: string) => Boolean(v) && v !== "not-set";
const clientId = () => env("GOOGLE_OAUTH_CLIENT_ID");
const clientSecret = () => env("GOOGLE_OAUTH_CLIENT_SECRET");
// Google retired developer tokens on Sep 9, 2026: Google Ads API access now belongs to the Google Cloud
// project that owns the OAuth client (request Explorer access on the project's Google Ads API page).
// The header is optional and ignored, so it's only sent if one is still configured.
const devToken = () => env("GOOGLE_ADS_DEVELOPER_TOKEN");

/** Google sign-in is set up on the server (OAuth client made in Google Cloud). */
export const googleReady = () => usable(clientId()) && usable(clientSecret());
/** Same as googleReady now that the Ads API needs no developer token; whether the Cloud project has
 *  Ads API access only shows when a call is made (the sync then falls back to Google Analytics). */
export const googleAdsReady = () => googleReady();

// ---------- settings, with tokens encrypted ----------
const key = () => createHash("sha256").update(`ad-tokens:${env("CRON_SECRET", "local-dev-only")}`).digest();
function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}
function open(sealed: string | null) {
  if (!sealed?.startsWith("v1.")) return null;
  try {
    const raw = Buffer.from(sealed.slice(3), "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null; // the key changed: reconnect
  }
}
export async function getSetting(k: string) {
  return (await row<{ value: string }>("select value from settings where key = $1", [k]))?.value ?? null;
}
export async function setSetting(k: string, v: string | null) {
  if (v == null) await db().query("delete from settings where key = $1", [k]);
  else await db().query("insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value", [k, v]);
}
const getSecret = async (k: string) => open(await getSetting(k));
const setSecret = (k: string, v: string | null) => setSetting(k, v == null ? null : seal(v));

// ---------- HTTP ----------
class ApiError extends Error {}
async function call<T>(url: string, init: RequestInit & { what: string }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new ApiError(`Couldn't reach ${init.what}. Try again later.`);
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) {
    const b = body as { error?: { message?: string; details?: { errors?: { message?: string }[] }[] } | string; error_description?: string } | null;
    const detail = typeof b?.error === "object" ? b.error.details?.[0]?.errors?.[0]?.message || b.error.message : b?.error_description || (typeof b?.error === "string" ? b.error : "");
    throw new ApiError(`${init.what} said no (${res.status})${detail ? `: ${String(detail).slice(0, 300)}` : ""}`);
  }
  return body as T;
}

// ---------- Google sign-in (one connection covers Google Ads and Google Analytics) ----------
export function googleAuthUrl(redirectUri: string, state: string) {
  const u = new URL(API.googleAuth());
  u.search = new URLSearchParams({
    client_id: clientId(), redirect_uri: redirectUri, response_type: "code", scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  }).toString();
  return u.toString();
}

export async function finishGoogleConnect(code: string, redirectUri: string, who: string) {
  const t = await call<{ refresh_token?: string; scope?: string }>(API.googleToken(), {
    what: "Google", method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId(), client_secret: clientSecret(), redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  if (!t.refresh_token) throw new ApiError("Google didn't give permanent access. Remove the app at myaccount.google.com/permissions and connect again.");
  await setSecret("google_refresh_token", t.refresh_token);
  await setSetting("google_connected_by", who);
  await setSetting("google_scopes", t.scope || GOOGLE_SCOPES.join(" "));
  // Pick the accounts automatically when there's only one of each
  const [ads, props] = await Promise.all([listGoogleAdsAccounts().catch(() => []), listGa4Properties().catch(() => [])]);
  if (ads.length === 1 && !(await getSetting("google_ads_customer_id"))) await chooseGoogleAds(ads[0].id, ads[0].loginId);
  if (props.length === 1 && !(await getSetting("ga4_property_id"))) await setSetting("ga4_property_id", props[0].id);
}

async function googleAccessToken() {
  const refresh = await getSecret("google_refresh_token");
  if (!refresh) throw new ApiError("Google isn't connected.");
  const t = await call<{ access_token: string }>(API.googleToken(), {
    what: "Google sign-in", method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), refresh_token: refresh, grant_type: "refresh_token" }),
  });
  return t.access_token;
}

const adsHeaders = (token: string, loginId?: string | null) => ({
  authorization: `Bearer ${token}`, "content-type": "application/json",
  ...(usable(devToken()) ? { "developer-token": devToken() } : {}),
  ...(loginId ? { "login-customer-id": loginId } : {}),
});

export type AdsAccount = { id: string; name: string; loginId: string | null; manager: boolean };

/** Google Ads accounts this login can read, including client accounts under a manager account. */
export async function listGoogleAdsAccounts(): Promise<AdsAccount[]> {
  if (!googleAdsReady()) return [];
  const token = await googleAccessToken();
  const { resourceNames = [] } = await call<{ resourceNames?: string[] }>(`${API.googleAds()}/customers:listAccessibleCustomers`, { what: "Google Ads", headers: adsHeaders(token) });
  const found = new Map<string, AdsAccount>();
  for (const rn of resourceNames.slice(0, 20)) {
    const top = rn.split("/")[1];
    try {
      const res = await call<unknown[]>(`${API.googleAds()}/customers/${top}/googleAds:searchStream`, {
        what: "Google Ads", method: "POST", headers: adsHeaders(token, top),
        body: JSON.stringify({ query: "SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.level FROM customer_client WHERE customer_client.level <= 1" }),
      });
      for (const b of res ?? []) for (const r of (b as { results?: { customerClient?: { id?: string; descriptiveName?: string; manager?: boolean } }[] }).results ?? []) {
        const c = r.customerClient;
        if (!c?.id || found.has(String(c.id))) continue;
        found.set(String(c.id), { id: String(c.id), name: c.descriptiveName || String(c.id), loginId: String(c.id) === top ? null : top, manager: !!c.manager });
      }
    } catch {
      if (!found.has(top)) found.set(top, { id: top, name: top, loginId: null, manager: false });
    }
  }
  return [...found.values()].filter((a) => !a.manager);
}

export async function chooseGoogleAds(id: string, loginId: string | null) {
  await setSetting("google_ads_customer_id", googleCustomerId(id) || null);
  await setSetting("google_ads_login_customer_id", googleCustomerId(loginId) || null);
}

/** Google Analytics properties this login can read. */
export async function listGa4Properties(): Promise<{ id: string; name: string }[]> {
  if (!googleReady()) return [];
  const token = await googleAccessToken();
  const res = await call<{ accountSummaries?: { displayName?: string; propertySummaries?: { property: string; displayName?: string }[] }[] }>(
    `${API.gaAdmin()}/accountSummaries?pageSize=200`, { what: "Google Analytics", headers: { authorization: `Bearer ${token}` } });
  return (res.accountSummaries ?? []).flatMap((a) => (a.propertySummaries ?? []).map((p) => ({
    id: p.property.replace(/^properties\//, ""), name: `${p.displayName || p.property}${a.displayName ? ` (${a.displayName})` : ""}`,
  })));
}

// ---------- Meta ----------
/** Checks a Meta token can read the ad account, then saves both. */
export async function connectMeta(token: string, account: string, who: string) {
  const id = metaAccountId(account);
  if (!id) throw new ApiError("Enter the ad account ID (the number after act_ in Ads Manager).");
  if (token.length < 20) throw new ApiError("That doesn't look like a Meta access token.");
  const u = new URL(`${API.meta()}/act_${id}`);
  u.search = new URLSearchParams({ fields: "name,currency,account_status", access_token: token }).toString();
  const acct = await call<{ name?: string; currency?: string }>(u.toString(), { what: "Meta" });
  await setSecret("meta_access_token", token);
  await setSetting("meta_ad_account_id", id);
  await setSetting("meta_account_name", `${acct.name || `act_${id}`}${acct.currency && acct.currency !== "USD" ? ` (${acct.currency})` : ""}`);
  await setSetting("meta_connected_by", who);
}

export async function disconnect(which: "google" | "meta") {
  const keys = which === "google"
    ? ["google_refresh_token", "google_connected_by", "google_scopes", "google_ads_customer_id", "google_ads_login_customer_id", "ga4_property_id"]
    : ["meta_access_token", "meta_ad_account_id", "meta_account_name", "meta_connected_by"];
  await db().query("delete from settings where key = any($1)", [keys]);
}

// ---------- pulling the numbers ----------
const ymd = (d: Date) => d.toISOString().slice(0, 10);

async function saveAds(channel: AdRow["channel"], from: string, to: string, list: AdRow[]) {
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("delete from ad_daily where channel = $1 and day between $2 and $3", [channel, from, to]);
    for (let i = 0; i < list.length; i += 500) {
      const chunk = list.slice(i, i + 500);
      const values = chunk.map((_, j) => `(${Array.from({ length: 9 }, (_, k) => `$${j * 9 + k + 1}`).join(", ")})`).join(", ");
      await c.query(
        `insert into ad_daily (day, channel, campaign_id, campaign, impressions, clicks, cost, conversions, calls) values ${values}
         on conflict (day, channel, campaign_id) do update set campaign = excluded.campaign, impressions = excluded.impressions,
           clicks = excluded.clicks, cost = excluded.cost, conversions = excluded.conversions, calls = excluded.calls, synced_at = now()`,
        chunk.flatMap((r) => [r.day, r.channel, r.campaign_id, r.campaign, r.impressions, r.clicks, r.cost, r.conversions, r.calls]));
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

async function saveGa(from: string, to: string, list: GaRow[]) {
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("delete from ga_daily where day between $1 and $2", [from, to]);
    for (const r of list) {
      await c.query(
        `insert into ga_daily (day, channel_group, sessions, users, engaged_sessions, key_events) values ($1, $2, $3, $4, $5, $6)
         on conflict (day, channel_group) do update set sessions = excluded.sessions, users = excluded.users,
           engaged_sessions = excluded.engaged_sessions, key_events = excluded.key_events, synced_at = now()`,
        [r.day, r.channel_group, r.sessions, r.users, r.engaged_sessions, r.key_events]);
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

async function syncGoogleAds(from: string, to: string) {
  const cid = await getSetting("google_ads_customer_id");
  if (!cid) throw new ApiError("Pick which Google Ads account to use.");
  const token = await googleAccessToken();
  const query = `SELECT segments.date, campaign.id, campaign.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.phone_calls
    FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}'`;
  const res = await call<unknown[]>(`${API.googleAds()}/customers/${cid}/googleAds:searchStream`, {
    what: "Google Ads", method: "POST", headers: adsHeaders(token, await getSetting("google_ads_login_customer_id")), body: JSON.stringify({ query }),
  });
  const list = parseGoogleAds(res).filter((r) => r.impressions || r.clicks || r.cost || r.conversions || r.calls);
  await saveAds("google_ads", from, to, list);
  return list.length;
}

/** Google Ads spend, clicks and key events per campaign, read from Google Analytics (the property is
 *  linked to the Ads account). Used until the Google Ads API works for this Cloud project (Explorer
 *  access requested and granted), or when it fails. Calls made straight from an ad (not through the
 *  website) aren't in Analytics, so they only come in through the Ads API. */
async function syncGoogleAdsViaGa4(from: string, to: string) {
  const pid = await getSetting("ga4_property_id");
  if (!pid) throw new ApiError("Pick which Google Analytics property to use.");
  const token = await googleAccessToken();
  const report = (metrics: string[]) => call<unknown>(`${API.gaData()}/properties/${encodeURIComponent(pid)}:runReport`, {
    what: "Google Analytics", method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      dateRanges: [{ startDate: from, endDate: to }],
      dimensions: [{ name: "date" }, { name: "sessionGoogleAdsCampaignId" }, { name: "sessionGoogleAdsCampaignName" }],
      metrics: metrics.map((name) => ({ name })),
      limit: 10000,
    }),
  });
  const [costs, keys] = await Promise.all([report(["advertiserAdImpressions", "advertiserAdClicks", "advertiserAdCost"]), report(["keyEvents"])]);
  const list = parseGa4GoogleAds(costs, keys).filter((r) => r.impressions || r.clicks || r.cost || r.conversions);
  await saveAds("google_ads", from, to, list);
  return list.length;
}

/** The Google Ads API when it's set up and works; otherwise Google Analytics' copy of the same numbers. */
async function syncGoogleAdsAny(from: string, to: string): Promise<{ rows: number; message?: string }> {
  const viaGa = async (why: string) => ({ rows: await syncGoogleAdsViaGa4(from, to), message: `Read through Google Analytics (${why})` });
  if (!googleAdsReady() || !(await getSetting("google_ads_customer_id"))) return viaGa("no Google Ads API access yet");
  try {
    return { rows: await syncGoogleAds(from, to) };
  } catch (e) {
    if (!(e instanceof ApiError) || !(await getSetting("ga4_property_id"))) throw e;
    return viaGa(e.message);
  }
}

async function syncGa4(from: string, to: string) {
  const pid = await getSetting("ga4_property_id");
  if (!pid) throw new ApiError("Pick which Google Analytics property to use.");
  const token = await googleAccessToken();
  const res = await call<unknown>(`${API.gaData()}/properties/${encodeURIComponent(pid)}:runReport`, {
    what: "Google Analytics", method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      dateRanges: [{ startDate: from, endDate: to }],
      dimensions: [{ name: "date" }, { name: "sessionDefaultChannelGroup" }],
      metrics: [{ name: "sessions" }, { name: "totalUsers" }, { name: "engagedSessions" }, { name: "keyEvents" }],
      limit: 10000,
    }),
  });
  const list = parseGa4(res);
  await saveGa(from, to, list);
  return list.length;
}

async function syncMeta(from: string, to: string) {
  const id = await getSetting("meta_ad_account_id");
  const token = await getSecret("meta_access_token");
  if (!id || !token) throw new ApiError("Meta isn't connected.");
  const base = new URL(API.meta());
  let next: string | null = (() => {
    const u = new URL(`${API.meta()}/act_${id}/insights`);
    u.search = new URLSearchParams({
      level: "campaign", time_increment: "1", limit: "500", access_token: token,
      time_range: JSON.stringify({ since: from, until: to }),
      fields: "campaign_id,campaign_name,spend,impressions,clicks,actions",
    }).toString();
    return u.toString();
  })();
  const list: AdRow[] = [];
  for (let page = 0; next && page < 50; page++) {
    const res: { data?: unknown[]; paging?: { next?: string } } = await call(next, { what: "Meta" });
    list.push(...parseMetaInsights(res.data));
    const n = res.paging?.next;
    next = n && new URL(n).origin === base.origin ? n : null; // only follow Meta's own links
  }
  await saveAds("meta_ads", from, to, list);
  return list.length;
}

export type SyncResult = { source: string; ok: boolean; rows?: number; message?: string };

/** Pulls the last `days` days from every connected platform. One failing doesn't stop the others. */
export async function syncAll(days = 30): Promise<SyncResult[]> {
  const to = new Date();
  const from = new Date(Date.now() - days * 864e5);
  const span = [ymd(from), ymd(to)] as const;
  const jobs: [string, () => Promise<number | { rows: number; message?: string }>][] = [];
  const google = await getSetting("google_refresh_token");
  const adsApi = googleAdsReady() && !!(await getSetting("google_ads_customer_id"));
  const ga = googleReady() && !!(await getSetting("ga4_property_id"));
  if (google && (adsApi || ga)) jobs.push(["google_ads", () => syncGoogleAdsAny(...span)]);
  if (google && ga) jobs.push(["ga4", () => syncGa4(...span)]);
  if (await getSetting("meta_access_token")) jobs.push(["meta_ads", () => syncMeta(...span)]);

  return Promise.all(jobs.map(async ([source, run]) => {
    const [r] = await rows<{ id: number }>("insert into sync_runs (source) values ($1) returning id", [source]);
    try {
      const out = await run();
      const { rows: n, message } = typeof out === "number" ? { rows: out, message: undefined } : out;
      await db().query("update sync_runs set finished_at = now(), ok = true, rows = $2, message = $3 where id = $1", [r.id, n, message ?? null]);
      return message ? { source, ok: true, rows: n, message } : { source, ok: true, rows: n };
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Something went wrong while syncing.";
      if (!(e instanceof ApiError)) console.error(`ad sync ${source} failed`, e);
      await db().query("update sync_runs set finished_at = now(), ok = false, message = $2 where id = $1", [r.id, message]);
      return { source, ok: false, message };
    }
  }));
}

export type Connections = {
  googleReady: boolean; googleAdsReady: boolean; googleConnected: boolean; googleBy: string | null;
  adsCustomer: string | null; gaProperty: string | null;
  metaConnected: boolean; metaAccount: string | null; metaBy: string | null;
  lastRuns: { source: string; started_at: string; ok: boolean | null; rows: number | null; message: string | null }[];
};

export async function connections(): Promise<Connections> {
  const s = Object.fromEntries((await rows<{ key: string; value: string }>(
    "select key, value from settings where key like 'google_%' or key like 'ga4_%' or key like 'meta_%'")).map((r) => [r.key, r.value]));
  const lastRuns = await rows<Connections["lastRuns"][number]>(
    "select distinct on (source) source, started_at, ok, rows, message from sync_runs order by source, started_at desc");
  return {
    googleReady: googleReady(), googleAdsReady: googleAdsReady(), googleConnected: !!s.google_refresh_token, googleBy: s.google_connected_by ?? null,
    adsCustomer: s.google_ads_customer_id ?? null, gaProperty: s.ga4_property_id ?? null,
    metaConnected: !!s.meta_access_token, metaAccount: s.meta_account_name ?? null, metaBy: s.meta_connected_by ?? null,
    lastRuns,
  };
}
