import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { day, money, sum } from "@/lib/format";
import { JOB_STATUSES, label } from "@/lib/constants";

export const metadata = { title: "Jobs" };

type Row = {
  id: string; title: string; status: string; start_date: string | null; end_date: string | null; quoted_amount: number;
  contacts: { name: string } | null; job_payments: { amount: number }[]; job_expenses: { amount: number }[];
};

export default async function Jobs({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  let q = supabase
    .from("jobs")
    .select("id,title,status,start_date,end_date,quoted_amount,contacts(name),job_payments(amount),job_expenses(amount)")
    .order("start_date", { ascending: false, nullsFirst: true })
    .limit(500);
  if (sp.status && (JOB_STATUSES as readonly string[]).includes(sp.status)) q = q.eq("status", sp.status);
  else q = q.neq("status", "cancelled");
  const { data, error } = await q;
  const jobs = (data || []) as unknown as Row[];

  const t = jobs.reduce(
    (a, j) => {
      a.quoted += Number(j.quoted_amount); a.paid += sum(j.job_payments); a.spent += sum(j.job_expenses);
      return a;
    },
    { quoted: 0, paid: 0, spent: 0 },
  );

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Jobs</h1>
        <div className="actions"><Link href="/admin/jobs/new" className="btn btn-copper">New job</Link></div>
      </div>

      <nav className="chips">
        <Link href="/admin/jobs" className={!sp.status ? "on" : ""}>Active & done</Link>
        {JOB_STATUSES.map((s) => <Link key={s} href={`/admin/jobs?status=${s}`} className={sp.status === s ? "on" : ""}>{label(s)}</Link>)}
      </nav>

      <section className="stats">
        <div className="stat"><small>Quoted</small><b>{money(t.quoted)}</b></div>
        <div className="stat"><small>Collected</small><b>{money(t.paid)}</b></div>
        <div className="stat"><small>Expenses</small><b>{money(t.spent)}</b></div>
        <div className="stat"><small>Profit (quoted − expenses)</small><b className={t.quoted - t.spent < 0 ? "neg" : ""}>{money(t.quoted - t.spent)}</b></div>
      </section>

      {error && <p className="error">{error.message}</p>}
      <div className="table jobs">
        <div className="tr th"><span>Job</span><span>Dates</span><span>Status</span><span>Quoted</span><span>Paid</span><span>Profit</span></div>
        {jobs.map((j) => {
          const profit = Number(j.quoted_amount) - sum(j.job_expenses);
          return (
            <Link key={j.id} href={`/admin/jobs/${j.id}`} className="tr">
              <span data-l="Job"><b>{j.title}</b>{j.contacts?.name && <span className="muted"> · {j.contacts.name}</span>}</span>
              <span data-l="Dates" className="muted">{j.start_date ? day(j.start_date) : "Not scheduled"}</span>
              <span data-l="Status"><span className={`pill ${j.status}`}>{label(j.status)}</span></span>
              <span data-l="Quoted">{money(j.quoted_amount)}</span>
              <span data-l="Paid">{money(sum(j.job_payments))}</span>
              <span data-l="Profit" className={profit < 0 ? "neg" : ""}>{money(profit)}</span>
            </Link>
          );
        })}
        {!jobs.length && <p className="muted pad">No jobs here yet.</p>}
      </div>
    </div>
  );
}
