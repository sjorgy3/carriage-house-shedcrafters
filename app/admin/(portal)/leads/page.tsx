import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { row, rows } from "@/lib/db";
import LeadRow, { type Lead } from "../../components/LeadRow";

export const metadata = { title: "Leads" };

const VIEWS = {
  todo: { label: "Need to reach out", where: "crossed_off_at is null and reached_out_at is null", order: "created_at desc" },
  reached: { label: "Reached out", where: "crossed_off_at is null and reached_out_at is not null", order: "reached_out_at desc" },
  crossed: { label: "Crossed off", where: "crossed_off_at is not null", order: "crossed_off_at desc" },
  all: { label: "All", where: "true", order: "created_at desc" },
} as const;
type View = keyof typeof VIEWS;

const COLS = `id, name, phone, email, city, project, details, timeline, message, source, created_at,
  reached_out_at, reached_out_by, crossed_off_at, crossed_off_by`;

export default async function Leads({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const view: View = sp.view && sp.view in VIEWS ? (sp.view as View) : "todo";
  const q = (sp.q || "").trim().slice(0, 100);

  const params: unknown[] = [];
  let search = "";
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    search = " and (name ilike $1 or phone ilike $1 or email ilike $1 or city ilike $1 or project ilike $1)";
  }

  const [leads, counts] = await Promise.all([
    rows<Lead>(`select ${COLS} from contacts where ${VIEWS[view].where}${search} order by ${VIEWS[view].order} limit 300`, params),
    row<Record<View, number>>(
      `select count(*) filter (where ${VIEWS.todo.where}) as todo,
              count(*) filter (where ${VIEWS.reached.where}) as reached,
              count(*) filter (where ${VIEWS.crossed.where}) as crossed,
              count(*) as "all"
         from contacts where true${search}`, params),
  ]);

  const href = (v: View) => `/admin/leads?${new URLSearchParams({ ...(v !== "todo" ? { view: v } : {}), ...(q ? { q } : {}) })}`;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>Leads</h1>
          <p className="muted">Tick the box once someone has called, texted or emailed them. Cross a lead off when it&apos;s dealt with.</p>
        </div>
        <div className="actions">
          <Link href="/admin/contacts?new=1" className="btn btn-line">Add a lead</Link>
        </div>
      </div>

      <div className="filters">
        <nav className="chips">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={href(v)} className={v === view ? "on" : ""}>
              {VIEWS[v].label}<span className="n">{counts?.[v] ?? 0}</span>
            </Link>
          ))}
        </nav>
        <form method="get" style={{ display: "flex", gap: 8, flex: "1 1 260px" }}>
          {view !== "todo" && <input type="hidden" name="view" value={view} />}
          <input name="q" placeholder="Search name, phone, city, project" defaultValue={q} />
          {q && <Link href={href(view).replace(/[?&]q=[^&]*/, "")} className="link" style={{ alignSelf: "center" }}>Clear</Link>}
        </form>
      </div>

      <section className="card">
        {leads.length ? (
          <ul className="leads">{leads.map((l) => <LeadRow key={l.id} lead={l} />)}</ul>
        ) : (
          <p className="muted">
            {view === "todo" && !q ? "You're all caught up. New quote requests from the website show up here." : "No leads here."}
          </p>
        )}
      </section>
    </div>
  );
}
