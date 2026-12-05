import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { day, money, stamp, sum, today } from "@/lib/format";
import { label, type Contact, type Job } from "@/lib/constants";
import { calendarConfigured } from "@/lib/calendar";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const { supabase } = await requireAdmin();
  const now = today();
  const yearStart = `${now.slice(0, 4)}-01-01`;

  const [newLeads, optedIn, upcoming, recent, payments, expenses, openJobs] = await Promise.all([
    supabase.from("contacts").select("id", { count: "exact", head: true }).eq("status", "new"),
    supabase.from("contacts").select("id", { count: "exact", head: true }).eq("opted_in", true),
    supabase.from("jobs").select("*").gte("end_date", now).in("status", ["scheduled", "in_progress", "estimate"]).order("start_date").limit(6),
    supabase.from("contacts").select("*").order("created_at", { ascending: false }).limit(6),
    supabase.from("job_payments").select("amount").gte("paid_on", yearStart),
    supabase.from("job_expenses").select("amount").gte("spent_on", yearStart),
    supabase.from("jobs").select("id,quoted_amount,job_payments(amount)").in("status", ["scheduled", "in_progress", "completed"]),
  ]);

  const collected = sum(payments.data);
  const spent = sum(expenses.data);
  const outstanding = (openJobs.data || []).reduce(
    (t, j: { quoted_amount: number; job_payments: { amount: number }[] }) => t + Math.max(0, Number(j.quoted_amount) - sum(j.job_payments)),
    0,
  );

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
        <Link href="/admin/contacts?status=new" className="stat"><small>New leads</small><b>{newLeads.count ?? 0}</b></Link>
        <Link href="/admin/contacts?optin=yes" className="stat"><small>Opted-in contacts</small><b>{optedIn.count ?? 0}</b></Link>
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
          {(upcoming.data as Job[] | null)?.length ? (
            <ul className="list">
              {(upcoming.data as Job[]).map((j) => (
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
          {(recent.data as Contact[] | null)?.length ? (
            <ul className="list">
              {(recent.data as Contact[]).map((c) => (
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
