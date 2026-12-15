import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { JOB_STATUSES, label } from "@/lib/constants";

export const metadata = { title: "Job tracker" };

type Row = {
  id: string; title: string; status: string; start_date: string | null; end_date: string | null; quoted_amount: number;
  contact_name: string | null; paid: number; spent: number;
};

export default async function Jobs({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const all = sp.status === "all";
  const status = sp.status && (JOB_STATUSES as readonly string[]).includes(sp.status) ? sp.status : null;
  const jobs = await rows<Row>(
    `select j.id, j.title, j.status, j.start_date, j.end_date, j.quoted_amount, c.name as contact_name,
            coalesce((select sum(amount) from job_payments p where p.job_id = j.id), 0) as paid,
            coalesce((select sum(amount) from job_expenses e where e.job_id = j.id), 0) as spent
       from jobs j left join contacts c on c.id = j.contact_id
      where ${status ? "j.status = $1" : all ? "true" : "j.status <> 'cancelled'"}
      order by j.start_date desc nulls first
      limit 500`,
    status ? [status] : [],
  );

  const t = jobs.reduce((a, j) => ({ quoted: a.quoted + j.quoted_amount, paid: a.paid + j.paid, spent: a.spent + j.spent }), { quoted: 0, paid: 0, spent: 0 });

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Job tracker</h1>
        <div className="actions"><Link href="/admin/jobs/new" className="btn btn-copper">New job</Link></div>
      </div>

      <nav className="chips">
        <Link href="/admin/jobs?status=all" className={all ? "on" : ""}>All</Link>
        <Link href="/admin/jobs" className={!status && !all ? "on" : ""}>Active & done</Link>
        {JOB_STATUSES.map((s) => <Link key={s} href={`/admin/jobs?status=${s}`} className={status === s ? "on" : ""}>{label(s)}</Link>)}
      </nav>

      <section id="job-totals" className="stats">
        <div className="stat"><small>Quoted</small><b>{money(t.quoted)}</b></div>
        <div className="stat"><small>Collected</small><b>{money(t.paid)}</b></div>
        <div className="stat"><small>Expenses</small><b>{money(t.spent)}</b></div>
        <div className="stat"><small>Profit (quoted − expenses)</small><b className={t.quoted - t.spent < 0 ? "neg" : ""}>{money(t.quoted - t.spent)}</b></div>
      </section>

      <div className="table jobs">
        <div className="tr th"><span>Job</span><span>Dates</span><span>Status</span><span>Quoted</span><span>Spent</span><span>Profit</span></div>
        {jobs.map((j) => {
          const profit = j.quoted_amount - j.spent;
          return (
            <Link key={j.id} href={`/admin/jobs/${j.id}`} className="tr">
              <span data-l="Job"><b>{j.title}</b>{j.contact_name && <span className="muted"> · {j.contact_name}</span>}</span>
              <span data-l="Dates" className="muted">{j.start_date ? day(j.start_date) : "Not scheduled"}</span>
              <span data-l="Status"><span className={`pill ${j.status}`}>{label(j.status)}</span></span>
              <span data-l="Quoted">{money(j.quoted_amount)}</span>
              <span data-l="Spent">{money(j.spent)}</span>
              <span data-l="Profit" className={profit < 0 ? "neg" : ""}>{money(profit)}</span>
            </Link>
          );
        })}
        {!jobs.length && <p className="muted pad">No jobs here yet.</p>}
      </div>
    </div>
  );
}
