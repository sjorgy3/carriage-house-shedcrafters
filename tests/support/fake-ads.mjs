// Stand-ins for Google sign-in, Google Ads, Google Analytics and Meta, used by the tests so no
// real account is touched. Started by scripts/test.mjs; answers like the real APIs do.
import http from "node:http";

const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const state = { fail: new Set(), emails: [] }; // POST /control/fail?what=ads|ga|meta, /control/reset

export const FAKE = {
  googleClient: "test-google-client", googleSecret: "test-google-secret",
  refresh: "refresh-token-123", access: "access-token-123", customer: "1234567890", manager: "9990001111",
  property: "424242", metaAccount: "555000", metaToken: "EAAB-test-token-that-is-long-enough",
};

const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });

export function startFakeAds(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const body = await readBody(req);
    const p = url.pathname;
    const bearer = req.headers.authorization === `Bearer ${FAKE.access}`;

    if (p === "/control/fail") { state.fail.add(url.searchParams.get("what")); return json(res, 200, {}); }
    if (p === "/control/reset") { state.fail.clear(); return json(res, 200, {}); }

    // Amazon SES: remembers what was sent; addresses starting with "bounce-" are refused
    if (p === "/control/emails") return json(res, 200, state.emails);
    if (p === "/v2/email/outbound-emails") {
      const mail = JSON.parse(body);
      if (mail.Destination.ToAddresses[0].startsWith("bounce-")) return json(res, 400, { __type: "MessageRejected", message: "refused" });
      state.emails.push(mail);
      return json(res, 200, { MessageId: "test" });
    }

    // Google sign-in: the consent screen sends the browser straight back, as if "Allow" was clicked
    if (p === "/google/auth") {
      const back = new URL(url.searchParams.get("redirect_uri"));
      if (url.searchParams.get("scope") === "openid email profile" && url.searchParams.get("client_id") === FAKE.googleClient) {
        // Admin sign-in: the code carries who "signed in" (tests can make their own codes)
        const who = { email: "admin@test.local", email_verified: true, name: "Test Admin", sub: "g-admin", nonce: url.searchParams.get("nonce") };
        back.searchParams.set("code", `login.${Buffer.from(JSON.stringify(who)).toString("base64url")}`);
        back.searchParams.set("state", url.searchParams.get("state"));
        res.writeHead(302, { location: back.toString() });
        return res.end();
      }
      if (url.searchParams.get("client_id") !== FAKE.googleClient || !url.searchParams.get("scope")?.includes("adwords")) return json(res, 400, { error: "invalid_request" });
      back.searchParams.set("code", "good-code");
      back.searchParams.set("state", url.searchParams.get("state"));
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }
    if (p === "/google/token") {
      const f = new URLSearchParams(body);
      if (f.get("client_id") !== FAKE.googleClient || f.get("client_secret") !== FAKE.googleSecret) return json(res, 401, { error: "invalid_client" });
      if (f.get("code")?.startsWith("login.")) {
        const claims = { iss: "https://accounts.google.com", aud: FAKE.googleClient, exp: Date.now() / 1000 + 3600, ...JSON.parse(Buffer.from(f.get("code").slice(6), "base64url").toString()) };
        return json(res, 200, { id_token: `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x` });
      }
      if (f.get("grant_type") === "authorization_code" && f.get("code") === "good-code") return json(res, 200, { access_token: FAKE.access, refresh_token: FAKE.refresh, scope: "adwords analytics.readonly" });
      if (f.get("grant_type") === "refresh_token" && f.get("refresh_token") === FAKE.refresh) return json(res, 200, { access_token: FAKE.access, expires_in: 3599 });
      return json(res, 400, { error: "invalid_grant", error_description: "Bad code" });
    }

    // Google Ads
    if (p.startsWith("/ads/")) {
      // Developer tokens were retired (Sep 2026): access comes from the OAuth client's Cloud project
      if (!bearer) return json(res, 401, { error: { message: "Request is missing required authentication credential." } });
      if (state.fail.has("ads")) return json(res, 403, { error: { message: "fake", details: [{ errors: [{ message: "The Google Cloud project has no access level for the Google Ads API." }] }] } });
      if (p === "/ads/customers:listAccessibleCustomers") return json(res, 200, { resourceNames: [`customers/${FAKE.manager}`] });
      const m = p.match(/^\/ads\/customers\/(\d+)\/googleAds:searchStream$/);
      if (m && req.method === "POST") {
        const { query } = JSON.parse(body || "{}");
        if (/FROM customer_client/.test(query)) {
          return json(res, 200, [{ results: [
            { customerClient: { id: FAKE.manager, descriptiveName: "Agency manager", manager: true, level: "0" } },
            { customerClient: { id: FAKE.customer, descriptiveName: "Carriage House Sheds", manager: false, level: "1" } },
          ] }]);
        }
        if (m[1] !== FAKE.customer || req.headers["login-customer-id"] !== FAKE.manager) return json(res, 403, { error: { message: "USER_PERMISSION_DENIED" } });
        if (!/FROM campaign/.test(query) || !/metrics\.phone_calls/.test(query)) return json(res, 400, { error: { message: "bad query" } });
        return json(res, 200, [{ results: [
          { campaign: { id: "111", name: "Storage sheds - Utah" }, metrics: { impressions: "1000", clicks: "50", costMicros: "75500000", conversions: 3, phoneCalls: "2" }, segments: { date: day(1) } },
          { campaign: { id: "111", name: "Storage sheds - Utah" }, metrics: { impressions: "800", clicks: "30", costMicros: "44500000", conversions: 1, phoneCalls: "1" }, segments: { date: day(2) } },
          { campaign: { id: "222", name: "Backyard offices" }, metrics: { impressions: "0", clicks: "0", costMicros: "0", conversions: 0 }, segments: { date: day(1) } },
        ] }]);
      }
    }

    // Google Analytics
    if (p === "/gaadmin/accountSummaries") {
      if (!bearer) return json(res, 401, { error: { message: "unauthenticated" } });
      return json(res, 200, { accountSummaries: [{ displayName: "Carriage House", propertySummaries: [{ property: `properties/${FAKE.property}`, displayName: "carriagehousesheds.com" }] }] });
    }
    if (p === `/gadata/properties/${FAKE.property}:runReport`) {
      if (!bearer) return json(res, 401, { error: { message: "unauthenticated" } });
      if (state.fail.has("ga")) return json(res, 500, { error: { message: "backend error" } });
      const d = day(1).replace(/-/g, "");
      const ask = JSON.parse(body || "{}");
      const dims = (ask.dimensions ?? []).map((x) => x.name).join(",");
      const mets = (ask.metrics ?? []).map((x) => x.name).join(",");
      // Google Ads campaigns, as Analytics reports them (the property is linked to the Ads account)
      if (dims === "date,sessionGoogleAdsCampaignId,sessionGoogleAdsCampaignName") {
        const camp = (id, name) => [{ value: d }, { value: id }, { value: name }];
        if (mets === "advertiserAdImpressions,advertiserAdClicks,advertiserAdCost") return json(res, 200, { rows: [
          { dimensionValues: camp("111", "Storage sheds - Utah"), metricValues: [{ value: "900" }, { value: "45" }, { value: "70.25" }] },
          { dimensionValues: camp("(not set)", "(not set)"), metricValues: [{ value: "0" }, { value: "0" }, { value: "0" }] },
        ] });
        if (mets === "keyEvents") return json(res, 200, { rows: [
          { dimensionValues: camp("111", "Storage sheds - Utah"), metricValues: [{ value: "2" }] },
          { dimensionValues: camp("(not set)", "(not set)"), metricValues: [{ value: "5" }] },
        ] });
        return json(res, 400, { error: { message: `fake: metrics ${mets} not offered` } });
      }
      return json(res, 200, { rows: [
        { dimensionValues: [{ value: d }, { value: "Paid Search" }], metricValues: [{ value: "40" }, { value: "35" }, { value: "22" }, { value: "4" }] },
        { dimensionValues: [{ value: d }, { value: "Organic Search" }], metricValues: [{ value: "25" }, { value: "20" }, { value: "15" }, { value: "1" }] },
      ] });
    }

    // Meta
    if (p.startsWith("/meta/")) {
      if (url.searchParams.get("access_token") !== FAKE.metaToken) return json(res, 400, { error: { message: "Invalid OAuth access token - Cannot parse access token", type: "OAuthException", code: 190 } });
      if (state.fail.has("meta")) return json(res, 500, { error: { message: "Service temporarily unavailable" } });
      if (p === `/meta/act_${FAKE.metaAccount}`) return json(res, 200, { name: "Carriage House Sheds", currency: "USD", account_status: 1, id: `act_${FAKE.metaAccount}` });
      if (p === `/meta/act_${FAKE.metaAccount}/insights`) {
        const range = JSON.parse(url.searchParams.get("time_range") || "{}");
        if (!range.since || !range.until) return json(res, 400, { error: { message: "time_range required" } });
        if (url.searchParams.get("after") === "page2") {
          return json(res, 200, { data: [{ date_start: day(2), campaign_id: "m2", campaign_name: "Spring offices", spend: "10.00", impressions: "400", clicks: "8", actions: [{ action_type: "link_click", value: "8" }] }], paging: {} });
        }
        const next = new URL(url); next.searchParams.set("after", "page2");
        return json(res, 200, {
          data: [{ date_start: day(1), date_stop: day(1), campaign_id: "m1", campaign_name: "Sheds - lead form", spend: "25.50", impressions: "1200", clicks: "40", actions: [{ action_type: "lead", value: "2" }, { action_type: "link_click", value: "40" }] }],
          paging: { next: next.toString() },
        });
      }
    }
    json(res, 404, { error: { message: `fake: no route for ${req.method} ${p}` } });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
