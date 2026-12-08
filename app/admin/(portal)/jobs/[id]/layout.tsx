import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isUuid, row } from "@/lib/db";
import { day, money } from "@/lib/format";
import { label, type Job } from "@/lib/constants";
import JobTabs from "../../../components/JobTabs";

type Totals = { spent: number; paid: number; expense_count: number; payment_count: number; contact_name: string | null };

export default async function JobLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  if (!isUuid(id)) notFound();
  const [job, t] = await Promise.all([
    row<Job>("select * from jobs where id = $1", [id]),
    row<Totals>(
      `select (select coalesce(sum(amount), 0) from job_expenses where job_id = $1) as spent,
              (select coalesce(sum(amount), 0) from job_payments where job_id = $1) as paid,
              (select count(*) from job_expenses where job_id = $1) + (select count(*) from receipts r where r.job_id = $1
                 and not exists (select 1 from job_expenses e where e.receipt_id = r.id)) as expense_count,
              (select count(*) from job_payments where job_id = $1) as payment_count,
              (select c.name from contacts c join jobs j on j.contact_id = c.id where j.id = $1) as contact_name`, [id]),
  ]);
  if (!job) notFound();
  const quoted = job.quoted_amount;
  const spent = t?.spent ?? 0;
  const paid = t?.paid ?? 0;
  const profit = quoted - spent;
  const margin = quoted > 0 ? Math.round((profit / quoted) * 100) : null;

  return (
    <div className="stack-lg">
      <Link href="/admin/jobs" className="link">← Job tracker</Link>
      <div className="page-head">
        <div>
          <h1>{job.title}</h1>
          <p className="muted">
            <span className={`pill ${job.status}`}>{label(job.status)}</span>{" "}
            {job.start_date ? `${day(job.start_date)}${job.end_date && job.end_date !== job.start_date ? ` – ${day(job.end_date)}` : ""}` : "Not scheduled"}
            {t?.contact_name && <> · <Link href={`/admin/contacts/${job.contact_id}`} className="link">{t.contact_name}</Link></>}
          </p>
        </div>
      </div>

      <section className="stats job-stats">
        <div className="stat"><small>Quoted</small><b>{money(quoted)}</b></div>
        <Link href={`/admin/jobs/${id}/expenses`} className="stat"><small>Spent</small><b>{money(spent)}</b></Link>
        <div className="stat"><small>Profit{margin !== null ? ` (${margin}%)` : ""}</small><b className={profit < 0 ? "neg" : ""}>{money(profit)}</b></div>
        <Link href={`/admin/jobs/${id}/payments`} className="stat"><small>Paid so far</small><b>{money(paid)}</b></Link>
        <Link href={`/admin/jobs/${id}/payments`} className="stat"><small>Balance due</small><b className={quoted - paid > 0 ? "warn" : ""}>{money(Math.max(0, quoted - paid))}</b></Link>
      </section>

      <JobTabs jobId={id} counts={{ expenses: Number(t?.expense_count ?? 0), payments: Number(t?.payment_count ?? 0) }} />
      {children}
    </div>
  );
}
