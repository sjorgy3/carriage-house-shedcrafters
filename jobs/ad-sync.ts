// Nightly job (sst.config.ts → AdSync): asks the site to pull the latest numbers from Google Ads,
// Meta and Google Analytics. The work happens in app/api/cron/ad-sync/route.ts.
export async function handler() {
  const res = await fetch(`${process.env.SITE_URL}/api/cron/ad-sync?days=30`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    signal: AbortSignal.timeout(70_000),
  });
  const body = await res.text();
  console.log(res.status, body.slice(0, 2000));
  if (!res.ok) throw new Error(`Ad sync failed: ${res.status}`);
  return body;
}
