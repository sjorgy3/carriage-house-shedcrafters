import Link from "next/link";
import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { rows } from "@/lib/db";
import { today } from "@/lib/format";
import { label } from "@/lib/constants";
import { feedKey } from "@/lib/calendar-feed";
import { resetCalendarFeed } from "../../actions";
import CopyButton from "../../components/CopyButton";
import ConfirmButton from "../../components/ConfirmButton";

export const metadata = { title: "Calendar" };

type CalJob = { id: string; title: string; status: string; start_date: string; end_date: string | null; contact_name: string | null };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utcDate = (s: string) => new Date(s + "T00:00:00Z");
const addDays = (s: string, n: number) => { const d = utcDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

export default async function Calendar({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const now = today();
  const month = /^\d{4}-\d{2}$/.test(sp.m || "") ? sp.m! : now.slice(0, 7);
  const first = `${month}-01`;
  const firstDate = utcDate(first);
  const gridStart = addDays(first, -firstDate.getUTCDay()); // back to Sunday
  const next = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 1));
  const prev = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() - 1, 1));
  const weeks = Math.ceil((firstDate.getUTCDay() + new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), 0)).getUTCDate()) / 7);
  const gridEnd = addDays(gridStart, weeks * 7 - 1);

  const [jobs, key] = await Promise.all([
    rows<CalJob>(
      `select j.id, j.title, j.status, j.start_date, j.end_date, c.name as contact_name
         from jobs j left join contacts c on c.id = j.contact_id
        where j.start_date is not null and j.start_date <= $2 and coalesce(j.end_date, j.start_date) >= $1
        order by j.start_date, j.title`, [gridStart, gridEnd]),
    feedKey(),
  ]);
  const unscheduled = await rows<{ id: string; title: string; status: string }>(
    "select id, title, status from jobs where start_date is null and status not in ('completed', 'cancelled') order by created_at desc limit 10");

  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "www.carriagehousesheds.com";
  const feedUrl = `https://${host}/api/calendar/${key}.ics`;
  const googleAdd = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feedUrl.replace(/^https:/, "webcal:"))}`;

  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));
  const monthName = firstDate.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Calendar</h1>
        <div className="actions">
          <Link href={`/admin/calendar?m=${iso(prev).slice(0, 7)}`} className="btn btn-line">←</Link>
          <Link href="/admin/calendar" className="btn btn-line">Today</Link>
          <Link href={`/admin/calendar?m=${iso(next).slice(0, 7)}`} className="btn btn-line">→</Link>
          <Link href="/admin/jobs/new" className="btn btn-copper">New job</Link>
        </div>
      </div>

      <section id="month" className="card cal-wrap">
        <h2>{monthName}</h2>
        <div className="cal">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="cal-dow">{d}</div>)}
          {days.map((d) => {
            const todays = jobs.filter((j) => j.start_date <= d && (j.end_date && j.end_date >= j.start_date ? j.end_date : j.start_date) >= d);
            return (
              <div key={d} className={`cal-day ${d.slice(0, 7) !== month ? "other" : ""} ${d === now ? "today" : ""}`}>
                <span className="cal-num">{Number(d.slice(8))}</span>
                {todays.map((j) => (
                  <Link key={j.id} href={`/admin/jobs/${j.id}`} className={`cal-job ${j.status}`} title={`${j.title}${j.contact_name ? ` · ${j.contact_name}` : ""} · ${label(j.status)}`}>
                    {j.title}
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
        <ul className="agenda">
          {days.filter((d) => d.slice(0, 7) === month).map((d) => {
            const todays = jobs.filter((j) => j.start_date <= d && (j.end_date && j.end_date >= j.start_date ? j.end_date : j.start_date) >= d);
            if (!todays.length && d !== now) return null;
            const nice = utcDate(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
            return (
              <li key={d} className={d === now ? "today" : ""}>
                <span className="agenda-day">{d === now ? "Today" : nice}</span>
                <div className="agenda-jobs">
                  {todays.length ? todays.map((j) => (
                    <Link key={j.id} href={`/admin/jobs/${j.id}`} className={`cal-job ${j.status}`}>
                      {j.title}{j.contact_name ? ` · ${j.contact_name}` : ""}
                    </Link>
                  )) : <span className="muted small">Nothing scheduled</span>}
                </div>
              </li>
            );
          })}
          {!jobs.some((j) => j.start_date.slice(0, 7) <= month && (j.end_date || j.start_date).slice(0, 7) >= month) && (
            <li><span className="muted">No jobs this month.</span></li>
          )}
        </ul>
        <p className="muted small cal-key">
          <span className="cal-job estimate">Estimate</span> <span className="cal-job scheduled">Scheduled</span>{" "}
          <span className="cal-job in_progress">In progress</span> <span className="cal-job completed">Completed</span>
        </p>
      </section>

      {unscheduled.length > 0 && (
        <section id="unscheduled" className="card">
          <h2>Jobs without a date</h2>
          <ul className="list">
            {unscheduled.map((j) => (
              <li key={j.id}><Link href={`/admin/jobs/${j.id}`}><b>{j.title}</b></Link><span className={`pill ${j.status}`}>{label(j.status)}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section id="google-calendar" className="card stack">
        <div>
          <h2>See jobs in your Google Calendar</h2>
          <p className="muted">
            Each person adds this once, on their own Google account. Jobs then show up as a &ldquo;Carriage House jobs&rdquo;
            calendar next to your own, on your phone too. Google checks for changes every few hours, so a brand-new job can take a
            little while to appear there. It always shows right away on this page.
          </p>
        </div>
        <div className="actions">
          <a href={googleAdd} target="_blank" rel="noopener" className="btn btn-copper">Add to Google Calendar</a>
          <CopyButton text={feedUrl}>Copy calendar link</CopyButton>
        </div>
        <details>
          <summary className="muted small">If the button doesn&apos;t work, or for iPhone / Outlook</summary>
          <ol className="small steps">
            <li>Copy the calendar link above.</li>
            <li><b>Google:</b> open <a className="link" href="https://calendar.google.com/calendar/r/settings/addbyurl" target="_blank" rel="noopener">calendar.google.com → Settings → Add calendar → From URL</a>, paste it and click <b>Add calendar</b>.</li>
            <li><b>iPhone:</b> Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar, then paste it.</li>
          </ol>
        </details>
        <form action={resetCalendarFeed} className="muted small">
          Keep this link private: anyone who has it can see job names and addresses.{" "}
          <ConfirmButton className="link" message="Make a new calendar link? The old one stops working, and everyone will need to add the calendar again.">Make a new link</ConfirmButton>
        </form>
      </section>
    </div>
  );
}
