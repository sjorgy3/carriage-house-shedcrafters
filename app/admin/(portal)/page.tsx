import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { row, rows } from "@/lib/db";
import { ago, day, money, today } from "@/lib/format";
import { label, type Job } from "@/lib/constants";
import LeadRow, { type Lead } from "../components/LeadRow";
import { LEAD_CHANNEL, channelName, pct, sinceFor, summary } from "@/lib/marketing-data";

export const metadata = { title: "Dashboard" };

const LEAD_COLS = `id, name, phone, email, city, project, details, timeline, message, source, created_at,
  reached_out_at, reached_out_by, crossed_off_at, crossed_off_by`;

type LeadStats = { todo: number; late: number; this_week: number; reached_30: number; median_hours: number | null };
type Money = { collected: number; spent: number; outstanding: number; month_collected: number };
type FollowUp = { id: string; name: string; project: string | null; status: string; reached_out_at: string; reached_out_by: string | null };

export default async function Dashboard() {
  const { profile } = await requireAdmin();
  const now = today();
  const year = now.slice(0, 4);

  const since30 = sinceFor("30");
  const [stats, toCall, followUps, upcoming, cash, mk, topChannel] = await Promise.all([
    row<LeadStats>(
      `select
         count(*) filter (where crossed_off_at is null and reached_out_at is null) as todo,
         count(*) filter (where crossed_off_at is null and reached_out_at is null and created_at < now() - interval '24 hours') as late,
         count(*) filter (where created_at >= now() - interval '7 days') as this_week,
         count(*) filter (where reached_out_at >= now() - interval '30 days') as reached_30,
         percentile_cont(0.5) within group (order by extract(epoch from reached_out_at - created_at) / 3600)
           filter (where reached_out_at >= now() - interval '30 days') as median_hours
       from contacts`),
    rows<Lead>(
      `select ${LEAD_COLS} from contacts where crossed_off_at is null and reached_out_at is null
       order by created_at asc limit 8`),
    rows<FollowUp>(
      `select id, name, project, status, reached_out_at, reached_out_by from contacts
       where crossed_off_at is null and reached_out_at is not null and status in ('contacted', 'quoted')
       order by reached_out_at desc limit 6`),
    rows<Job>(
      `select * from jobs where coalesce(end_date, start_date) >= $1 and status in ('scheduled', 'in_progress', 'estimate')
       order by start_date nulls last limit 6`, [now]),
    row<Money>(
      `select
         (select coalesce(sum(amount), 0) from job_payments where paid_on >= $1) as collected,
         (select coalesce(sum(amount), 0) from job_expenses where spent_on >= $1) as spent,
         (select coalesce(sum(amount), 0) from job_payments where paid_on >= $2) as month_collected,
         (select coalesce(sum(greatest(0, j.quoted_amount - coalesce((select sum(p.amount) from job_payments p where p.job_id = j.id), 0))), 0)
            from jobs j where j.status in ('scheduled', 'in_progress', 'completed')) as outstanding`,
      [`${year}-01-01`, `${now.slice(0, 7)}-01`]),
    summary(since30),
    row<{ ch: string; leads: number }>(
      `select ${LEAD_CHANNEL} as ch, count(*) as leads from contacts c where c.created_at >= $1
        group by 1 order by 2 desc limit 1`, [since30]),
  ]);

  const todo = stats?.todo ?? 0;
  const late = stats?.late ?? 0;
  const median = stats?.median_hours;
  const collected = cash?.collected ?? 0;
  const spent = cash?.spent ?? 0;
  const firstName = (profile.full_name || "").split(/\s+/)[0];

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>{firstName ? `Hi ${firstName}` : "Dashboard"}</h1>
          <p className="muted">
            {todo === 0 ? "No one is waiting to hear back. Nice." : `${todo} lead${todo === 1 ? "" : "s"} waiting to hear from you${late ? `, ${late} for over a day` : ""}.`}
          </p>
        </div>
        <div className="actions">
          <Link href="/admin/contacts?new=1" className="btn btn-line">Add a lead</Link>
          <Link href="/admin/jobs/new" className="btn btn-copper">New job</Link>
        </div>
      </div>

      <section className="stats">
        <Link href="/admin/leads" className={`stat ${late ? "alert" : ""}`}><small>Need to reach out</small><b>{todo}</b></Link>
        <Link href="/admin/leads?view=all" className="stat"><small>New leads this week</small><b>{stats?.this_week ?? 0}</b></Link>
        <Link href="/admin/leads?view=reached" className="stat"><small>Reached out (30 days)</small><b>{stats?.reached_30 ?? 0}</b></Link>
        <div id="reach-out-time" className="stat"><small>Typical time to reach out</small><b>{median == null ? "—" : median < 1 ? `${Math.max(1, Math.round(median * 60))} min` : median < 48 ? `${Math.round(median)} hr` : `${Math.round(median / 24)} days`}</b></div>
      </section>

      <section id="reach-out" className="card">
        <div className="card-head">
          <h2>Reach out to these</h2>
          <Link href="/admin/leads" className="link">All leads</Link>
        </div>
        {toCall.length ? (
          <>
            <p className="muted small" style={{ marginBottom: 4 }}>Longest waiting first. Tick the box after you call, text or email.</p>
            <ul className="leads">{toCall.map((l) => <LeadRow key={l.id} lead={l} compact />)}</ul>
            {todo > toCall.length && <p className="small"><Link href="/admin/leads" className="link">See all {todo} →</Link></p>}
          </>
        ) : (
          <p className="muted">You&apos;re all caught up. New quote requests from the website show up here.</p>
        )}
      </section>

      <div className="two-col">
        <section id="upcoming" className="card">
          <div className="card-head"><h2>Upcoming jobs</h2><Link href="/admin/calendar" className="link">Calendar</Link></div>
          {upcoming.length ? (
            <ul className="list">
              {upcoming.map((j) => (
                <li key={j.id}>
                  <Link href={`/admin/jobs/${j.id}`}>
                    <b>{j.title}</b>
                    <span className="muted">{j.start_date ? `${day(j.start_date)}${j.end_date && j.end_date !== j.start_date ? ` – ${day(j.end_date)}` : ""}` : "No date yet"}</span>
                  </Link>
                  <span className={`pill ${j.status}`}>{label(j.status)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No upcoming jobs. <Link href="/admin/jobs/new" className="link">Schedule one</Link></p>}
        </section>

        <section id="follow-up" className="card">
          <div className="card-head"><h2>Follow up</h2><Link href="/admin/leads?view=reached" className="link">Reached out</Link></div>
          {followUps.length ? (
            <ul className="list">
              {followUps.map((c) => (
                <li key={c.id}>
                  <Link href={`/admin/contacts/${c.id}`}>
                    <b>{c.name}</b>
                    <span className="muted">{[c.project, `reached out ${ago(c.reached_out_at)}${c.reached_out_by ? ` by ${c.reached_out_by.split(/\s+/)[0]}` : ""}`].filter(Boolean).join(" · ")}</span>
                  </Link>
                  <span className={`pill ${c.status}`}>{label(c.status)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Leads you&apos;ve reached out to (but not won or crossed off yet) show up here so nobody slips through.</p>}
        </section>
      </div>

      <section id="dash-marketing" className="card stack">
        <div className="card-head"><h2>Marketing <span className="muted small">last 30 days</span></h2><Link href="/admin/marketing" className="link">Marketing</Link></div>
        <div className="stats">
          <Link href="/admin/marketing" className="stat"><small>Website visitors</small><b>{mk.visitors}</b></Link>
          <Link href="/admin/marketing" className="stat"><small>Quote requests</small><b>{mk.web_leads}</b></Link>
          <Link href="/admin/marketing" className="stat"><small>Call / text taps</small><b>{mk.calls + mk.texts}</b></Link>
          <Link href="/admin/marketing" className="stat"><small>Visits that reached out</small><b>{pct(mk.reached, mk.visits)}</b></Link>
          <Link href="/admin/marketing" className="stat"><small>Most leads from</small><b className="stat-text">{topChannel ? channelName(topChannel.ch) : "—"}</b></Link>
          <Link href="/admin/marketing" className="stat"><small>Cost per quote request</small><b>{mk.spend && mk.web_leads ? money(mk.spend / mk.web_leads) : "—"}</b></Link>
        </div>
      </section>

      <section className="stats">
        <div id="collected-month" className="stat"><small>Collected this month</small><b>{money(cash?.month_collected)}</b></div>
        <div id="collected-year" className="stat"><small>Collected {year}</small><b>{money(collected)}</b></div>
        <div id="expenses-year" className="stat"><small>Expenses {year}</small><b>{money(spent)}</b></div>
        <div id="profit-year" className="stat"><small>Profit {year}</small><b className={collected - spent < 0 ? "neg" : ""}>{money(collected - spent)}</b></div>
        <Link id="owed" href="/admin/jobs" className="stat"><small>Still owed to you</small><b>{money(cash?.outstanding)}</b></Link>
      </section>
    </div>
  );
}
