import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { row, rows } from "@/lib/db";
import { day, money, stamp, today } from "@/lib/format";
import { label, type Contact, type Job } from "@/lib/constants";
import { calendarConfigured } from "@/lib/calendar";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  await requireAdmin();
  const now = today();
  const yearStart = `${now.slice(0, 4)}-01-01`;

  const [counts, upcoming, recent, totals] = await Promise.all([
    row<{ new_leads: number; opted_in: number }>(
      "select count(*) filter (where status = 'new') as new_leads, count(*) filter (where opted_in) as opted_in from contacts"),
    rows<Job>(
      "select * from jobs where end_date >= $1 and status in ('scheduled', 'in_progress', 'estimate') order by start_date limit 6", [now]),
    rows<Contact>("select * from contacts order by created_at desc limit 6"),
    row<{ collected: number; spent: number; outstanding: number }>(
      `select
         (select coalesce(sum(amount), 0) from job_payments where paid_on >= $1) as collected,
         (select coalesce(sum(amount), 0) from job_expenses where spent_on >= $1) as spent,
         (select coalesce(sum(greatest(0, j.quoted_amount - coalesce((select sum(p.amount) from job_payments p where p.job_id = j.id), 0))), 0)
            from jobs j where j.status in ('scheduled', 'in_progress', 'completed')) as outstanding`, [yearStart]),
  ]);
  const collected = totals?.collected ?? 0;
  const spent = totals?.spent ?? 0;
  const outstanding = totals?.outstanding ?? 0;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Dashboard</h1>
        <div className="actions">
          <Link href="/admin/contacts?new=1" className="btn btn-line">Add contact</Link>
          <Link href="/admin/jobs/new" className="btn btn-copper">New job</Link>
        </div>
      </div>

      <section className="stats">
        <Link href="/admin/contacts?status=new" className="stat"><small>New leads</small><b>{counts?.new_leads ?? 0}</b></Link>
        <Link href="/admin/contacts?optin=yes" className="stat"><small>Opted-in contacts</small><b>{counts?.opted_in ?? 0}</b></Link>
        <div className="stat"><small>Collected {now.slice(0, 4)}</small><b>{money(collected)}</b></div>
        <div className="stat"><small>Expenses {now.slice(0, 4)}</small><b>{money(spent)}</b></div>
        <div className="stat"><small>Profit {now.slice(0, 4)}</small><b className={collected - spent < 0 ? "neg" : ""}>{money(collected - spent)}</b></div>
        <Link href="/admin/jobs" className="stat"><small>Still owed to you</small><b>{money(outstanding)}</b></Link>
      </section>

      {!calendarConfigured() && (
        <p className="notice">Google Calendar isn&apos;t connected yet, so jobs aren&apos;t being added to the calendar. See the setup guide in the README.</p>
      )}

      <div className="two-col">
        <section className="card">
          <div className="card-head"><h2>Upcoming jobs</h2><Link href="/admin/jobs" className="link">All jobs</Link></div>
          {upcoming.length ? (
            <ul className="list">
              {upcoming.map((j) => (
                <li key={j.id}>
                  <Link href={`/admin/jobs/${j.id}`}>
                    <b>{j.title}</b>
                    <span className="muted">{day(j.start_date)}{j.end_date && j.end_date !== j.start_date ? ` – ${day(j.end_date)}` : ""}</span>
                  </Link>
                  <span className={`pill ${j.status}`}>{label(j.status)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No upcoming jobs.</p>}
        </section>

        <section className="card">
          <div className="card-head"><h2>Latest contacts</h2><Link href="/admin/contacts" className="link">All contacts</Link></div>
          {recent.length ? (
            <ul className="list">
              {recent.map((c) => (
                <li key={c.id}>
                  <Link href={`/admin/contacts/${c.id}`}>
                    <b>{c.name}</b>
                    <span className="muted">{[c.project, stamp(c.created_at)].filter(Boolean).join(" · ")}</span>
                  </Link>
                  <span className={`pill ${c.status}`}>{label(c.status)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No contacts yet. Quote requests from the website show up here.</p>}
        </section>
      </div>
    </div>
  );
}
