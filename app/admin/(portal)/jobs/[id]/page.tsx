import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { day, money, sum, today } from "@/lib/format";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, label, type Expense, type Job, type Payment } from "@/lib/constants";
import { calendarConfigured } from "@/lib/calendar";
import { addExpense, addPayment, deleteExpense, deleteJob, deletePayment, resyncJob, updateJob } from "../../../actions";
import JobFields from "../../../components/JobFields";
import ConfirmButton from "../../../components/ConfirmButton";

export const metadata = { title: "Job" };

export default async function JobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ calendar?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireAdmin();
  const [{ data: job }, { data: expenses }, { data: payments }, { data: contacts }] = await Promise.all([
    supabase.from("jobs").select("*").eq("id", id).maybeSingle<Job>(),
    supabase.from("job_expenses").select("*").eq("job_id", id).order("spent_on", { ascending: false }),
    supabase.from("job_payments").select("*").eq("job_id", id).order("paid_on", { ascending: false }),
    supabase.from("contacts").select("id,name").order("name"),
  ]);
  if (!job) notFound();

  const exp = (expenses || []) as Expense[];
  const pay = (payments || []) as Payment[];
  const quoted = Number(job.quoted_amount);
  const spent = sum(exp);
  const paid = sum(pay);
  const profit = quoted - spent;
  const margin = quoted > 0 ? Math.round((profit / quoted) * 100) : null;
  const byCategory = EXPENSE_CATEGORIES.map((c) => [c, sum(exp.filter((e) => e.category === c))] as const).filter(([, v]) => v > 0);
  const contactName = contacts?.find((c) => c.id === job.contact_id)?.name;

  return (
    <div className="stack-lg">
      <Link href="/admin/jobs" className="link">← Jobs</Link>
      <div className="page-head">
        <div>
          <h1>{job.title}</h1>
          <p className="muted">
            <span className={`pill ${job.status}`}>{label(job.status)}</span>{" "}
            {job.start_date ? `${day(job.start_date)}${job.end_date && job.end_date !== job.start_date ? ` – ${day(job.end_date)}` : ""}` : "Not scheduled"}
            {contactName && <> · <Link href={`/admin/contacts/${job.contact_id}`} className="link">{contactName}</Link></>}
          </p>
        </div>
      </div>

      {sp.calendar === "failed" && <p className="error">Saved, but Google Calendar couldn&apos;t be updated. Check the calendar settings, then use “Sync to calendar”.</p>}
      {sp.calendar === "synced" && <p className="notice">Calendar is up to date.</p>}

      <section className="stats">
        <div className="stat"><small>Quoted</small><b>{money(quoted)}</b></div>
        <div className="stat"><small>Paid so far</small><b>{money(paid)}</b></div>
        <div className="stat"><small>Balance due</small><b className={quoted - paid > 0 ? "warn" : ""}>{money(Math.max(0, quoted - paid))}</b></div>
        <div className="stat"><small>Expenses</small><b>{money(spent)}</b></div>
        <div className="stat"><small>Profit{margin !== null ? ` (${margin}%)` : ""}</small><b className={profit < 0 ? "neg" : ""}>{money(profit)}</b></div>
      </section>

      <div className="two-col">
        <section className="card stack">
          <div className="card-head"><h2>Expenses</h2><b>{money(spent)}</b></div>
          {byCategory.length > 0 && (
            <p className="muted small">{byCategory.map(([c, v]) => `${label(c)} ${money(v)}`).join(" · ")}</p>
          )}
          <form action={addExpense.bind(null, job.id)} className="inline-form">
            <input name="spent_on" type="date" defaultValue={today()} aria-label="Date" />
            <select name="category" aria-label="Category">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select>
            <input name="description" placeholder="What for" aria-label="Description" />
            <input name="amount" inputMode="decimal" placeholder="$ Amount" required aria-label="Amount" />
            <button className="btn btn-copper">Add</button>
          </form>
          <ul className="list money-list">
            {exp.map((e) => (
              <li key={e.id}>
                <span><b>{money(e.amount)}</b> <span className="muted">{label(e.category)}{e.description ? ` · ${e.description}` : ""} · {day(e.spent_on)}</span></span>
                <form action={deleteExpense.bind(null, job.id, e.id)}><ConfirmButton className="x" message="Delete this expense?">×</ConfirmButton></form>
              </li>
            ))}
            {!exp.length && <li className="muted">No expenses yet.</li>}
          </ul>
        </section>

        <section className="card stack">
          <div className="card-head"><h2>Payments received</h2><b>{money(paid)}</b></div>
          <form action={addPayment.bind(null, job.id)} className="inline-form">
            <input name="paid_on" type="date" defaultValue={today()} aria-label="Date" />
            <select name="method" aria-label="Method">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select>
            <input name="note" placeholder="Deposit, final…" aria-label="Note" />
            <input name="amount" inputMode="decimal" placeholder="$ Amount" required aria-label="Amount" />
            <button className="btn btn-copper">Add</button>
          </form>
          <ul className="list money-list">
            {pay.map((p) => (
              <li key={p.id}>
                <span><b>{money(p.amount)}</b> <span className="muted">{label(p.method)}{p.note ? ` · ${p.note}` : ""} · {day(p.paid_on)}</span></span>
                <form action={deletePayment.bind(null, job.id, p.id)}><ConfirmButton className="x" message="Delete this payment?">×</ConfirmButton></form>
              </li>
            ))}
            {!pay.length && <li className="muted">No payments yet.</li>}
          </ul>
        </section>
      </div>

      <section className="card">
        <h2>Job details</h2>
        <form action={updateJob.bind(null, job.id)} className="stack">
          <JobFields j={job} contacts={contacts || []} />
          <div><button className="btn btn-copper">Save changes</button></div>
        </form>
      </section>

      <section className="card row-between">
        <div>
          <b>Google Calendar</b>
          <p className="muted small">
            {!calendarConfigured() ? "Not connected yet." : job.calendar_event_id ? "This job is on the calendar." : job.start_date ? "Not on the calendar yet." : "Add a start date to put this job on the calendar."}
          </p>
        </div>
        {calendarConfigured() && <form action={resyncJob.bind(null, job.id)}><button className="btn btn-line">Sync to calendar</button></form>}
      </section>

      <form action={deleteJob.bind(null, job.id)}>
        <ConfirmButton message="Delete this job, its expenses and payments? This can't be undone.">Delete job</ConfirmButton>
      </form>
    </div>
  );
}
