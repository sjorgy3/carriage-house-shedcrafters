import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { rows } from "@/lib/db";
import { ago, money, today } from "@/lib/format";
import { AD_CHANNELS, CHANNELS } from "@/lib/marketing";
import { LEAD_CHANNEL, RANGES, channelName, duration, pct, sinceFor, spendByChannel, summary, type Range } from "@/lib/marketing-data";
import { chooseGoogleAccounts, deleteAdSpend, disconnectAds, saveAdSpend } from "../../actions";
import ConfirmButton from "../../components/ConfirmButton";
import MetaConnect from "../../components/MetaConnect";
import SyncButton from "../../components/SyncButton";
import { connections, listGa4Properties, listGoogleAdsAccounts, type AdsAccount } from "@/lib/ads/sync";

export const metadata = { title: "Marketing" };

type ChannelRow = { channel: string; visitors: number; visits: number; calls: number; texts: number; quotes: number };
type PageRow = { path: string; views: number; visitors: number; exits: number; secs: number | null; scroll: number | null };
type ClickRow = { label: string; target: string | null; clicks: number; people: number; page: string };
type SourceRow = { channel: string; source: string | null; campaign: string | null; landing_page: string | null; visitors: number; quotes: number; calls: number };
type DayRow = { bucket: string; visitors: number };
type LeadDay = { bucket: string; leads: number };
type LeadRow = { id: string; name: string; created_at: string; ch: string; utm_campaign: string | null; landing_page: string | null; project: string | null };
type ScrollRow = { band: number; n: number };
type LastTap = { label: string; n: number };
type CampaignRow = { channel: string; campaign_id: string; campaign: string | null; impressions: number; clicks: number; cost: number; conversions: number; calls: number; leads: number };
type GaGroup = { channel_group: string; sessions: number; users: number; engaged: number; key_events: number };
const SOURCE_NAMES: Record<string, string> = { google_ads: "Google Ads", ga4: "Google Analytics", meta_ads: "Meta ads" };
const ERRORS: Record<string, string> = {
  "google-setup": "Google sign-in isn't set up on the server yet. See the steps below.",
  "google-denied": "Google access wasn't allowed. Try again and choose Allow.",
  "google-expired": "That Google sign-in took too long. Try again.",
};

const TARGETS: Record<string, string> = {
  call: "Call", text: "Text", quote: "Quote form", designer: "3D designer", gallery: "Photos",
  outbound: "Leaves the site", nav: "Menu", link: "Link", button: "Button",
};
const PAGE_NAMES: Record<string, string> = {
  "/": "Home", "/storage-sheds/": "Storage sheds (ad page)", "/backyard-office/": "Backyard office (ad page)",
};
const pageName = (p: string | null) => (p ? PAGE_NAMES[p] ?? PAGE_NAMES[`${p}/`] ?? p : "—");

export default async function Marketing({ searchParams }: { searchParams: Promise<{ d?: string; connected?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const range: Range = sp.d && sp.d in RANGES ? (sp.d as Range) : "30";
  const since = sinceFor(range);
  const weekly = range === "365" || range === "90";
  const unit = weekly ? "week" : "day";

  const conn = await connections();
  const needsChoice = conn.googleConnected && (!conn.gaProperty || (conn.googleAdsReady && !conn.adsCustomer));
  const [adsAccounts, gaProps] = needsChoice
    ? await Promise.all([listGoogleAdsAccounts().catch(() => [] as AdsAccount[]), listGa4Properties().catch(() => [])])
    : [[] as AdsAccount[], [] as { id: string; name: string }[]];
  const [campaigns, gaGroups] = await Promise.all([
    rows<CampaignRow>(
      `with a as (select channel, campaign_id, max(campaign) as campaign, sum(impressions) as impressions, sum(clicks) as clicks,
                         sum(cost) as cost, sum(conversions) as conversions, sum(calls) as calls
                    from ad_daily where day >= $1::date group by channel, campaign_id)
       select a.*, (select count(*) from contacts c where c.created_at >= $1 and c.channel = a.channel
                     and (c.utm_campaign = a.campaign_id or c.utm_campaign = a.campaign)) as leads
         from a order by cost desc, clicks desc limit 30`, [since]),
    rows<GaGroup>(
      `select channel_group, sum(sessions) as sessions, sum(users) as users, sum(engaged_sessions) as engaged, sum(key_events) as key_events
         from ga_daily where day >= $1::date group by 1 order by 2 desc`, [since]),
  ]);
  const [s, byChannel, leadsByChannel, wonByChannel, spend, pages, clicks, targets, sources, days, leadDays, recent, scrolls, lastTaps, devices, spendRows] = await Promise.all([
    summary(since),
    rows<ChannelRow>(
      `select channel, count(distinct visitor) as visitors, count(distinct session) as visits,
              count(*) filter (where kind = 'click' and target = 'call') as calls,
              count(*) filter (where kind = 'click' and target = 'text') as texts,
              count(distinct session) filter (where kind = 'quote') as quotes
         from site_events where created_at >= $1 group by channel`, [since]),
    rows<{ ch: string; leads: number }>(`select ${LEAD_CHANNEL} as ch, count(*) as leads from contacts c where c.created_at >= $1 group by 1`, [since]),
    rows<{ ch: string; jobs: number; revenue: number }>(
      `select ${LEAD_CHANNEL} as ch, count(distinct j.id) as jobs, coalesce(sum(j.quoted_amount), 0) as revenue
         from contacts c join jobs j on j.contact_id = c.id
        where c.created_at >= $1 and j.status in ('scheduled', 'in_progress', 'completed') group by 1`, [since]),
    spendByChannel(since),
    rows<PageRow>(
      `with v as (select session, visitor, path, created_at from site_events where created_at >= $1 and kind = 'view'),
            last as (select distinct on (session) session, path from v order by session, created_at desc),
            lv as (select session, path, max(seconds) as secs, max(scroll) as scroll from site_events
                    where created_at >= $1 and kind = 'leave' group by session, path)
       select p.path, p.views, p.visitors, coalesce(e.exits, 0) as exits, l.secs, l.scroll
         from (select path, count(*) as views, count(distinct visitor) as visitors from v group by path) p
         left join (select path, count(*) as exits from last group by path) e on e.path = p.path
         left join (select path, percentile_cont(0.5) within group (order by secs) as secs, avg(scroll) as scroll from lv group by path) l on l.path = p.path
        order by p.views desc limit 15`, [since]),
    rows<ClickRow>(
      `select label, target, count(*) as clicks, count(distinct visitor) as people, mode() within group (order by path) as page
         from site_events where created_at >= $1 and kind = 'click' and label is not null
        group by label, target order by clicks desc limit 25`, [since]),
    rows<{ target: string; clicks: number; people: number }>(
      `select coalesce(target, 'button') as target, count(*) as clicks, count(distinct visitor) as people
         from site_events where created_at >= $1 and kind = 'click' group by 1 order by clicks desc`, [since]),
    rows<SourceRow>(
      `select channel, source, campaign, landing_page, count(distinct visitor) as visitors,
              count(distinct session) filter (where kind = 'quote') as quotes,
              count(*) filter (where kind = 'click' and target in ('call', 'text')) as calls
         from site_events where created_at >= $1
        group by channel, source, campaign, landing_page order by visitors desc limit 20`, [since]),
    rows<DayRow>(
      `select to_char(date_trunc('${unit}', created_at at time zone 'America/Denver'), 'YYYY-MM-DD') as bucket, count(distinct visitor) as visitors
         from site_events where created_at >= $1 group by 1`, [since]),
    rows<LeadDay>(
      `select to_char(date_trunc('${unit}', created_at at time zone 'America/Denver'), 'YYYY-MM-DD') as bucket, count(*) as leads
         from contacts where created_at >= $1 group by 1`, [since]),
    rows<LeadRow>(
      `select c.id, c.name, c.created_at, ${LEAD_CHANNEL} as ch, c.utm_campaign, c.landing_page, c.project
         from contacts c where c.created_at >= $1 order by c.created_at desc limit 12`, [since]),
    // How far down the first page people got, for visits that left without tapping anything
    rows<ScrollRow>(
      `with s as (select session from site_events where created_at >= $1 group by session
                   having count(*) filter (where kind = 'view') <= 1 and count(*) filter (where kind in ('click', 'form_start', 'quote')) = 0)
       select least(3, coalesce(max(e.scroll), 0) / 25) as band, count(*) as n
         from s join site_events e on e.session = s.session and e.kind = 'leave'
        group by s.session`, [since]).then((r) => {
      const bands = [0, 0, 0, 0];
      for (const x of r) bands[x.band] += 1;
      return bands;
    }),
    // The last thing people tapped on visits that ended without a call, text or quote
    rows<LastTap>(
      `with s as (select session from site_events where created_at >= $1 group by session
                   having count(*) filter (where kind = 'quote' or (kind = 'click' and target in ('call', 'text'))) = 0),
            last as (select distinct on (e.session) e.label from s join site_events e on e.session = s.session and e.kind = 'click'
                      order by e.session, e.created_at desc)
       select label, count(*) as n from last where label is not null group by label order by n desc limit 8`, [since]),
    rows<{ mobile: boolean; visitors: number; quotes: number; calls: number }>(
      `select mobile, count(distinct visitor) as visitors, count(distinct session) filter (where kind = 'quote') as quotes,
              count(*) filter (where kind = 'click' and target in ('call', 'text')) as calls
         from site_events where created_at >= $1 group by mobile`, [since]),
    rows<{ id: string; month: string; channel: string; amount: number; added_by: string | null }>(
      `select id, month, channel, amount, added_by from ad_spend order by month desc, channel limit 24`),
  ]);

  // ---------- channel table: visits, leads, jobs won, revenue, spend ----------
  const keys = new Set<string>([...byChannel.map((c) => c.channel), ...leadsByChannel.map((c) => c.ch), ...spend.map((c) => c.channel)]);
  const channels = [...keys].map((k) => {
    const v = byChannel.find((c) => c.channel === k);
    const l = leadsByChannel.find((c) => c.ch === k)?.leads ?? 0;
    const w = wonByChannel.find((c) => c.ch === k);
    const cost = spend.find((c) => c.channel === k)?.spend ?? 0;
    return { key: k, visitors: v?.visitors ?? 0, calls: (v?.calls ?? 0) + (v?.texts ?? 0), leads: l, jobs: w?.jobs ?? 0, revenue: w?.revenue ?? 0, spend: cost };
  }).sort((a, b) => b.leads - a.leads || b.visitors - a.visitors);
  const maxVisitors = Math.max(1, ...channels.map((c) => c.visitors));

  // ---------- trend ----------
  const buckets: string[] = [];
  const step = weekly ? 7 : 1;
  const start = new Date(since);
  if (weekly) start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7)); // weeks start Monday
  for (let d = new Date(start); d <= new Date(); d.setUTCDate(d.getUTCDate() + step)) buckets.push(d.toISOString().slice(0, 10));
  const trend = buckets.map((b) => ({
    b,
    visitors: days.find((x) => x.bucket === b)?.visitors ?? 0,
    leads: leadDays.find((x) => x.bucket === b)?.leads ?? 0,
  }));
  const maxDay = Math.max(1, ...trend.map((t) => t.visitors));

  // ---------- plain-language takeaways ----------
  const tips: string[] = [];
  const bounceRate = s.visits ? s.bounced / s.visits : 0;
  const scrolled = scrolls.reduce((a, b) => a + b, 0);
  if (s.visits >= 10 && bounceRate >= 0.5) {
    const top = scrolled ? Math.round((scrolls[0] / scrolled) * 100) : 0;
    tips.push(`${Math.round(bounceRate * 100)}% of visits look at one page and leave without tapping anything.${top >= 40 ? ` ${top}% of those never scroll past the first quarter of the page, so the top of the page (photo, headline, price, buttons) is what has to sell.` : ""}`);
  }
  if (s.form_starts >= 3) {
    const lost = s.form_starts - s.quotes;
    if (lost > 0) tips.push(`${s.form_starts} visits started the quote form and ${lost} (${pct(lost, s.form_starts)}) never sent it. Fewer fields or a "text us instead" option can win some back.`);
  }
  const mob = devices.find((d) => d.mobile), desk = devices.find((d) => !d.mobile);
  if (mob && desk && mob.visitors >= 10 && desk.visitors >= 10) {
    const mr = (mob.quotes + mob.calls) / mob.visitors, dr = (desk.quotes + desk.calls) / desk.visitors;
    if (mr < dr * 0.6) tips.push(`Phone visitors reach out far less than computer visitors (${pct(mob.quotes + mob.calls, mob.visitors)} vs ${pct(desk.quotes + desk.calls, desk.visitors)}). Check the site on an iPhone.`);
  }
  const exitTop = [...pages].filter((p) => p.views >= 10).sort((a, b) => b.exits / b.views - a.exits / a.views)[0];
  if (exitTop && (s.pages_per_visit ?? 1) >= 1.3 && exitTop.exits / exitTop.views > 0.6) tips.push(`${pageName(exitTop.path)} is where most visits end (${pct(exitTop.exits, exitTop.views)} of its views).`);
  const paid = channels.filter((c) => (AD_CHANNELS as readonly string[]).includes(c.key) && c.spend > 0);
  for (const c of paid) if (c.leads === 0 && c.spend >= 50) tips.push(`${channelName(c.key)}: ${money(c.spend)} spent in this period with no quote requests yet.`);

  const month = today().slice(0, 7);

  return (
    <div className="stack-lg marketing">
      <div className="page-head">
        <div>
          <h1>Marketing</h1>
          <p className="muted">Who visits the website, where they came from, what they tap and where they leave.</p>
        </div>
      </div>

      <nav className="chips">
        {(Object.keys(RANGES) as Range[]).map((r) => <Link key={r} href={`/admin/marketing?d=${r}`} className={r === range ? "on" : ""}>{RANGES[r]}</Link>)}
      </nav>

      {sp.connected && <p className="notice">Connected to {sp.connected === "google" ? "Google" : "Meta"}. The numbers below now include what the ad platforms report.</p>}
      {sp.error && <p className="error">{ERRORS[sp.error] ?? sp.error}</p>}

      <section className="stats">
        <div id="visitors" className="stat"><small>People who visited</small><b>{s.visitors}</b><span className="muted small">{s.visits} visits · {pct(s.mobile_visitors, s.visitors)} on phones</span></div>
        <div id="quote-requests" className="stat"><small>Quote requests</small><b>{s.web_leads}</b><span className="muted small">{s.leads} leads in all</span></div>
        <div id="call-taps" className="stat"><small>Tapped call or text</small><b>{s.calls + s.texts}</b><span className="muted small">{s.calls} call · {s.texts} text</span></div>
        <div id="reached-out" className="stat"><small>Visits that reached out</small><b>{pct(s.reached, s.visits)}</b><span className="muted small">quote, call or text</span></div>
        <div id="bounce" className="stat"><small>Left right away</small><b>{pct(s.bounced, s.visits)}</b><span className="muted small">one page, no taps</span></div>
        <div id="visit-length" className="stat"><small>Typical visit</small><b>{duration(s.median_secs)}</b><span className="muted small">{s.pages_per_visit ? `${s.pages_per_visit.toFixed(1)} pages` : "—"}</span></div>
        <div id="spend" className="stat"><small>Ad spend</small><b>{money(s.spend)}</b><span className="muted small">{!s.spend ? "Add it below" : s.web_leads ? `${money(s.spend / s.web_leads)} per quote request` : "No quote requests yet"}</span></div>
      </section>

      {s.visits === 0 && (
        <p className="notice">Visit tracking started on the website today, so numbers fill in as people visit. Leads from before today show as &ldquo;Website (before tracking)&rdquo;.</p>
      )}

      {tips.length > 0 && (
        <section id="stands-out" className="card stack">
          <h2>What stands out</h2>
          <ul className="tips">{tips.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      )}

      <section id="trend" className="card stack">
        <div className="card-head"><h2>Visitors and leads by {unit}</h2><span className="legend small"><i className="k-v" /> Visitors <i className="k-l" /> Leads</span></div>
        <div className="trend" role="img" aria-label={`Visitors and leads per ${unit}`}>
          {trend.map((t) => (
            <div key={t.b} className="col" title={`${t.b}: ${t.visitors} visitors, ${t.leads} leads`}>
              <span className="v" style={{ height: `${(t.visitors / maxDay) * 100}%` }} />
              {t.leads > 0 && <span className="l">{t.leads}</span>}
            </div>
          ))}
        </div>
        <div className="trend-axis muted small"><span>{trend[0]?.b.slice(5)}</span><span>{trend.at(-1)?.b.slice(5)}</span></div>
      </section>

      <section id="sources" className="card stack">
        <h2>Where leads come from</h2>
        <div className="table mk">
          <div className="tr th"><span>Channel</span><span>Visitors</span><span>Call / text taps</span><span>Leads</span><span>Jobs won</span><span>Job value</span><span>Ad spend</span><span>Cost per lead</span></div>
          {channels.map((c) => (
            <div key={c.key} className="tr">
              <span data-l="Channel"><b>{channelName(c.key)}</b><span className="bar"><i style={{ width: `${(c.visitors / maxVisitors) * 100}%` }} /></span></span>
              <span data-l="Visitors">{c.visitors || "—"}</span>
              <span data-l="Call / text taps">{c.calls || "—"}</span>
              <span data-l="Leads"><b>{c.leads}</b></span>
              <span data-l="Jobs won">{c.jobs || "—"}</span>
              <span data-l="Job value">{c.revenue ? money(c.revenue) : "—"}</span>
              <span data-l="Ad spend">{c.spend ? money(c.spend) : "—"}</span>
              <span data-l="Cost per lead">{c.spend && c.leads ? money(c.spend / c.leads) : "—"}</span>
            </div>
          ))}
          {!channels.length && <p className="muted pad">Nothing in this period yet.</p>}
        </div>
      </section>

      <section className="card stack" id="campaigns">
          <h2>Ad campaigns</h2>
          <p className="muted small">From Google Ads and Meta. Click rate is clicks ÷ times the ad was shown. Calls from ad are calls made by tapping the phone number on the ad itself (they never visit the website). Leads are quote requests we could tie to the campaign.</p>
          {campaigns.length ? (
<div className="table mk campaigns">
            <div className="tr th"><span>Campaign</span><span>Shown</span><span>Clicks</span><span>Calls from ad</span><span>Click rate</span><span>Spent</span><span>Cost per click</span><span>Platform conversions</span><span>Our leads</span></div>
            {campaigns.map((c) => (
              <div key={`${c.channel}-${c.campaign_id}`} className="tr">
                <span data-l="Campaign"><b>{c.campaign || c.campaign_id}</b><span className="muted small">{channelName(c.channel)}</span></span>
                <span data-l="Shown">{c.impressions.toLocaleString()}</span>
                <span data-l="Clicks">{c.clicks.toLocaleString()}</span>
                <span data-l="Calls from ad">{c.calls ? c.calls.toLocaleString() : "—"}</span>
                <span data-l="Click rate">{c.impressions ? `${((c.clicks / c.impressions) * 100).toFixed(1)}%` : "—"}</span>
                <span data-l="Spent">{money(c.cost)}</span>
                <span data-l="Cost per click">{c.clicks ? money(c.cost / c.clicks) : "—"}</span>
                <span data-l="Platform conversions">{c.conversions ? Number(c.conversions.toFixed(1)) : "—"}</span>
                <span data-l="Our leads">{c.leads ? <>{c.leads} <span className="muted small">({money(c.cost / c.leads)} each)</span></> : "—"}</span>
              </div>
            ))}
          </div>
          ) : <p className="muted">No ad campaigns yet. <a href="#connections" className="link">Connect Google Ads or Meta</a> to see each campaign&apos;s clicks, click rate and cost.</p>}
        </section>

      <section className="card stack" id="google-analytics">
          <h2>Google Analytics</h2>
          <p className="muted small">Google&apos;s own count of visits, by its channel groups. It counts a little differently from ours, so the totals won&apos;t match exactly.</p>
          {gaGroups.length ? (
<div className="table mk ga">
            <div className="tr th"><span>Channel</span><span>Visits</span><span>People</span><span>Engaged</span><span>Key events</span></div>
            {gaGroups.map((g) => (
              <div key={g.channel_group} className="tr">
                <span data-l="Channel"><b>{g.channel_group}</b></span>
                <span data-l="Visits">{g.sessions.toLocaleString()}</span>
                <span data-l="People">{g.users.toLocaleString()}</span>
                <span data-l="Engaged">{pct(g.engaged, g.sessions)}</span>
                <span data-l="Key events">{g.key_events ? Number(g.key_events.toFixed(1)) : "—"}</span>
              </div>
            ))}
          </div>
          ) : <p className="muted">Nothing from Google Analytics yet. <a href="#connections" className="link">Connect Google</a> to see its numbers here.</p>}
        </section>

      <div className="two-col">
        <section id="taps" className="card stack">
          <h2>What people tap</h2>
          {targets.length ? (
            <div className="cat-bars">
              {targets.map((t) => (
                <div key={t.target} className="cat-bar">
                  <span>{TARGETS[t.target] ?? t.target}</span>
                  <span className="bar"><i style={{ width: `${(t.clicks / Math.max(1, targets[0].clicks)) * 100}%` }} /></span>
                  <b>{t.clicks}</b>
                </div>
              ))}
            </div>
          ) : <p className="muted">No taps yet.</p>}
        </section>

        <section id="leaving" className="card stack">
          <h2>Why people leave</h2>
          <div className="cat-bars">
            {["Left at the top", "Got a quarter down", "Got halfway", "Reached the bottom"].map((name, i) => (
              <div key={name} className="cat-bar">
                <span>{name}</span>
                <span className="bar"><i style={{ width: `${scrolled ? (scrolls[i] / scrolled) * 100 : 0}%` }} /></span>
                <b>{scrolls[i]}</b>
              </div>
            ))}
          </div>
          <p className="muted small">Visits that saw one page and left without tapping anything, by how far down they scrolled.</p>
          <div className="funnel small">
            <span>Started the quote form <b>{s.form_starts}</b></span>
            <span>Sent it <b>{s.quotes}</b></span>
            <span>Gave up <b className={s.form_starts - s.quotes > 0 ? "neg" : ""}>{Math.max(0, s.form_starts - s.quotes)}</b></span>
          </div>
          {lastTaps.length > 0 && (
            <>
              <h3 className="small">Last thing tapped before leaving (without reaching out)</h3>
              <ul className="mini">{lastTaps.map((t) => <li key={t.label}><span>{t.label}</span><b>{t.n}</b></li>)}</ul>
            </>
          )}
        </section>
      </div>

      <section id="pages" className="card stack">
        <h2>Pages</h2>
        <div className="table mk pages">
          <div className="tr th"><span>Page</span><span>Views</span><span>People</span><span>Time on page</span><span>Scrolled</span><span>Left from here</span></div>
          {pages.map((p) => (
            <div key={p.path} className="tr">
              <span data-l="Page"><b>{pageName(p.path)}</b></span>
              <span data-l="Views">{p.views}</span>
              <span data-l="People">{p.visitors}</span>
              <span data-l="Time on page">{duration(p.secs)}</span>
              <span data-l="Scrolled">{p.scroll == null ? "—" : `${Math.round(p.scroll)}%`}</span>
              <span data-l="Left from here">{pct(p.exits, p.views)}</span>
            </div>
          ))}
          {!pages.length && <p className="muted pad">No visits yet.</p>}
        </div>
      </section>

      <section id="top-taps" className="card stack">
        <h2>Top taps</h2>
        <div className="table mk clicks">
          <div className="tr th"><span>Button or link</span><span>Type</span><span>Taps</span><span>People</span><span>Page</span></div>
          {clicks.map((c) => (
            <div key={`${c.label}-${c.target}`} className="tr">
              <span data-l="Button or link"><b>{c.label}</b></span>
              <span data-l="Type"><span className={`pill t-${c.target}`}>{TARGETS[c.target || "button"] ?? c.target}</span></span>
              <span data-l="Taps">{c.clicks}</span>
              <span data-l="People">{c.people}</span>
              <span data-l="Page" className="muted">{pageName(c.page)}</span>
            </div>
          ))}
          {!clicks.length && <p className="muted pad">No taps yet.</p>}
        </div>
      </section>

      <section id="ad-sources" className="card stack">
        <h2>Ads, campaigns and sources</h2>
        <div className="table mk sources">
          <div className="tr th"><span>Channel</span><span>Source</span><span>Campaign</span><span>Landed on</span><span>Visitors</span><span>Quotes</span><span>Call / text taps</span></div>
          {sources.map((r, i) => (
            <div key={i} className="tr">
              <span data-l="Channel"><b>{channelName(r.channel)}</b></span>
              <span data-l="Source">{r.source || "—"}</span>
              <span data-l="Campaign">{r.campaign || "—"}</span>
              <span data-l="Landed on">{pageName(r.landing_page)}</span>
              <span data-l="Visitors">{r.visitors}</span>
              <span data-l="Quotes">{r.quotes || "—"}</span>
              <span data-l="Call / text taps">{r.calls || "—"}</span>
            </div>
          ))}
          {!sources.length && <p className="muted pad">No visits yet.</p>}
        </div>
        <p className="muted small">
          Google Ads clicks are recognized automatically. To see campaign names here, add a tracking template in Google Ads
          (Settings → Tracking): <code>{"{lpurl}?utm_source=google&utm_medium=cpc&utm_campaign={campaignid}"}</code>. Tag other links the same way,
          e.g. <code>?utm_source=facebook&amp;utm_medium=paid&amp;utm_campaign=spring</code>.
        </p>
      </section>

      <div className="two-col">
        <section id="latest-leads" className="card stack">
          <div className="card-head"><h2>Latest leads</h2><Link href="/admin/leads?view=all" className="link">All leads</Link></div>
          {recent.length ? (
            <ul className="list">
              {recent.map((l) => (
                <li key={l.id}>
                  <Link href={`/admin/contacts/${l.id}`}>
                    <b>{l.name}</b>
                    <span className="muted">{[l.project, ago(l.created_at), l.utm_campaign && `campaign ${l.utm_campaign}`, l.landing_page && `landed on ${pageName(l.landing_page)}`].filter(Boolean).join(" · ")}</span>
                  </Link>
                  <span className={`pill ch-${l.ch}`}>{channelName(l.ch)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No leads in this period.</p>}
        </section>

        <section id="ad-spend" className="card stack">
          <h2>Ad spend</h2>
          <p className="muted small">Connected ad accounts fill this in by themselves. For anything not connected, enter what it spent per month (from the bill).</p>
          <form action={saveAdSpend} className="spend-form">
            <input name="month" type="month" defaultValue={month} aria-label="Month" required />
            <select name="channel" aria-label="Ad account">{AD_CHANNELS.map((c) => <option key={c} value={c}>{CHANNELS[c]}</option>)}</select>
            <input name="amount" inputMode="decimal" placeholder="$ Spent" aria-label="Amount spent" required />
            <button className="btn btn-copper">Save</button>
          </form>
          {spendRows.length > 0 && (
            <ul className="mini">
              {spendRows.map((r) => (
                <li key={r.id}>
                  <span>{new Date(`${r.month}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" })} · {channelName(r.channel)}</span>
                  <b>{money(r.amount)}</b>
                  <form action={deleteAdSpend.bind(null, r.id)}><ConfirmButton className="x" message="Remove this month's spend?">×</ConfirmButton></form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card stack" id="connections">
        <div className="card-head"><h2>Ad accounts</h2>{(conn.googleConnected || conn.metaConnected) && <SyncButton />}</div>
        <p className="muted small">Connected accounts sync every night at 4 am (the last 30 days). Access is read-only: nothing here can change your ads or spend money.</p>
        <div className="connections">
          <div className="conn">
            <b>Google Ads &amp; Google Analytics</b>
            {!conn.googleReady ? (
              <p className="muted small">Not set up on the server yet. Spencer needs to add the Google sign-in settings (see the README, &ldquo;Connecting ad accounts&rdquo;).</p>
            ) : conn.googleConnected ? (
              <>
                <p className="small">Connected{conn.googleBy ? ` by ${conn.googleBy}` : ""}. Ads account {conn.adsCustomer ? <b>{conn.adsCustomer.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")}</b> : "not picked"} · Analytics property {conn.gaProperty ? <b>{conn.gaProperty}</b> : "not picked"}</p>
                {!conn.adsCustomer && <p className="muted small">Google Ads spend, clicks and quote forms come in through Google Analytics (it&apos;s linked to the Ads account). Calls made straight from an ad (not through the website) show up once the Google Cloud project has Google Ads API access and the Ads account is picked here.</p>}
                {needsChoice && (adsAccounts.length > 0 || gaProps.length > 0) && (
                  <form action={chooseGoogleAccounts} className="stack connect-form">
                    {adsAccounts.length > 0 && !conn.adsCustomer && (
                      <label>Google Ads account<select name="ads">{adsAccounts.map((a) => <option key={a.id} value={`${a.id}:${a.loginId ?? ""}`}>{a.name} ({a.id})</option>)}</select></label>
                    )}
                    {gaProps.length > 0 && !conn.gaProperty && (
                      <label>Analytics property<select name="ga4">{gaProps.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
                    )}
                    <button className="btn btn-copper">Use these</button>
                  </form>
                )}
                <form action={disconnectAds.bind(null, "google")}><ConfirmButton className="link small" message="Disconnect Google? Numbers already synced stay.">Disconnect</ConfirmButton></form>
              </>
            ) : (
              <>
                <p className="muted small">Sign in with the Google account that runs the ads (Clayton&apos;s) and choose Allow.</p>
                <a className="btn btn-copper" href="/admin/connect/google">Connect Google</a>
              </>
            )}
          </div>
          <div className="conn">
            <b>Facebook &amp; Instagram ads (Meta)</b>
            {conn.metaConnected ? (
              <>
                <p className="small">Connected to <b>{conn.metaAccount}</b>{conn.metaBy ? ` by ${conn.metaBy}` : ""}.</p>
                <form action={disconnectAds.bind(null, "meta")}><ConfirmButton className="link small" message="Disconnect Meta? Numbers already synced stay.">Disconnect</ConfirmButton></form>
              </>
            ) : (
              <>
                <p className="muted small">In Meta Business Settings → System users, make a token with <code>ads_read</code> for the ad account, then paste it here.</p>
                <MetaConnect />
              </>
            )}
          </div>
        </div>
        {conn.lastRuns.length > 0 && (
          <ul className="mini">
            {conn.lastRuns.map((r) => (
              <li key={r.source}>
                <span>{SOURCE_NAMES[r.source] ?? r.source} · last sync {ago(r.started_at)}</span>
                {r.ok ? <b className="ok-text" title={r.message ?? undefined}>{r.rows} rows{r.message?.startsWith("Read through Google Analytics") ? " (via Analytics)" : ""}</b> : r.ok === false ? <b className="neg small">{r.message}</b> : <b className="muted">running…</b>}
              </li>
            ))}
          </ul>
        )}
        <div className="actions wrap">
          <a className="btn btn-line btn-sm" href="https://ads.google.com/" target="_blank" rel="noopener">Open Google Ads</a>
          <a className="btn btn-line btn-sm" href="https://analytics.google.com/" target="_blank" rel="noopener">Open Google Analytics</a>
          <a className="btn btn-line btn-sm" href="https://adsmanager.facebook.com/" target="_blank" rel="noopener">Open Meta Ads Manager</a>
        </div>
      </section>
    </div>
  );
}
