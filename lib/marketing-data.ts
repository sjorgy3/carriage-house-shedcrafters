import "server-only";
import { row, rows } from "./db";
import { CHANNELS, type Channel } from "./marketing";

// Numbers for the Marketing page and the dashboard. Visits and clicks come from site_events
// (public/analytics.js); leads come from contacts; spend is entered by hand in ad_spend.

/** A lead's channel: where a website lead came from, or how a hand-entered one reached us. */
export const LEAD_CHANNEL = `coalesce(c.channel, case c.source when 'phone' then 'phone' when 'referral' then 'referral_lead'
  when 'manual' then 'manual' else 'before_tracking' end)`;

export const RANGES = { "7": "7 days", "30": "30 days", "90": "90 days", "365": "12 months" } as const;
export type Range = keyof typeof RANGES;
export const sinceFor = (r: Range) => new Date(Date.now() - Number(r) * 864e5).toISOString();

export type Summary = {
  visitors: number; visits: number; views: number; clicks: number; calls: number; texts: number;
  form_starts: number; quotes: number; reached: number; mobile_visitors: number;
  bounced: number; median_secs: number | null; pages_per_visit: number | null;
  leads: number; web_leads: number; spend: number;
};

export async function summary(since: string): Promise<Summary> {
  const [e, s, l, sp] = await Promise.all([
    row<Omit<Summary, "bounced" | "median_secs" | "pages_per_visit" | "leads" | "web_leads" | "spend">>(
      `select count(distinct visitor) as visitors, count(distinct session) as visits,
              count(*) filter (where kind = 'view') as views,
              count(*) filter (where kind = 'click') as clicks,
              count(*) filter (where kind = 'click' and target = 'call') as calls,
              count(*) filter (where kind = 'click' and target = 'text') as texts,
              count(distinct session) filter (where kind = 'form_start') as form_starts,
              count(distinct session) filter (where kind = 'quote') as quotes,
              count(distinct session) filter (where kind = 'quote' or (kind = 'click' and target in ('call', 'text'))) as reached,
              count(distinct visitor) filter (where mobile) as mobile_visitors
         from site_events where created_at >= $1`, [since]),
    row<{ bounced: number; median_secs: number | null; pages_per_visit: number | null }>(
      `with s as (
         select session,
                count(*) filter (where kind = 'view') as views,
                count(*) filter (where kind in ('click', 'form_start', 'quote')) as actions,
                greatest(extract(epoch from max(created_at) - min(created_at)), coalesce(max(seconds), 0)) as secs
           from site_events where created_at >= $1 group by session)
       select count(*) filter (where views <= 1 and actions = 0) as bounced,
              percentile_cont(0.5) within group (order by secs) as median_secs,
              avg(greatest(views, 1)) as pages_per_visit
         from s`, [since]),
    row<{ leads: number; web_leads: number }>(
      `select count(*) as leads, count(*) filter (where source = 'website') as web_leads from contacts where created_at >= $1`, [since]),
    spendByChannel(since),
  ]);
  return {
    visitors: 0, visits: 0, views: 0, clicks: 0, calls: 0, texts: 0, form_starts: 0, quotes: 0, reached: 0, mobile_visitors: 0,
    ...e, bounced: s?.bounced ?? 0, median_secs: s?.median_secs ?? null, pages_per_visit: s?.pages_per_visit ?? null,
    leads: l?.leads ?? 0, web_leads: l?.web_leads ?? 0,
    spend: sp.reduce((a, x) => a + x.spend, 0),
  };
}

/** Ad spend in the range: synced from the ad platforms where connected, otherwise what was typed in
 *  on the Marketing page (each month's amount spread evenly over its days). */
export function spendByChannel(since: string) {
  return rows<{ channel: Channel; spend: number; synced: boolean }>(
    `with synced as (select channel, sum(cost) as spend from ad_daily where day >= $1::date group by channel),
          typed as (select channel,
            round(sum(amount * greatest(0, least(month_end, current_date + 1) - greatest(month, $1::date))::numeric / (month_end - month)), 2) as spend
       from (select channel, amount, month, (month + interval '1 month')::date as month_end from ad_spend) a
      where month_end > $1::date
      group by channel)
     select coalesce(s.channel, t.channel) as channel, coalesce(s.spend, t.spend) as spend, s.channel is not null as synced
       from synced s full join typed t on t.channel = s.channel`, [since]);
}

export const channelName = (c: string) => CHANNELS[c as Channel] ?? c;

export function duration(secs: number | null | undefined) {
  if (secs == null) return "—";
  const s = Math.round(secs);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}
export const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "—");
