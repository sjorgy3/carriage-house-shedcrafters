import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { stamp } from "@/lib/format";
import { CONTACT_STATUSES, label, type Contact } from "@/lib/constants";
import { createContact } from "../../actions";
import ContactFields from "../../components/ContactFields";

export const metadata = { title: "Contacts" };

type Search = { q?: string; status?: string; optin?: string; new?: string };

export default async function Contacts({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();

  let query = supabase.from("contacts").select("*").order("created_at", { ascending: false }).limit(500);
  if (sp.status && (CONTACT_STATUSES as readonly string[]).includes(sp.status)) query = query.eq("status", sp.status);
  if (sp.optin === "yes") query = query.eq("opted_in", true);
  if (sp.optin === "no") query = query.eq("opted_in", false);
  const q = (sp.q || "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (q) query = query.or(`name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%,city.ilike.%${q}%`);
  const { data, error } = await query;
  const contacts = (data || []) as Contact[];

  const exportHref = `/admin/contacts-export?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.optin ? { optin: sp.optin } : {}) })}`;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Contacts</h1>
        <div className="actions">
          <a href={exportHref} className="btn btn-line">Export CSV</a>
        </div>
      </div>

      <details className="card" open={sp.new === "1"}>
        <summary><b>+ Add a contact</b> <span className="muted small">for calls, texts and referrals</span></summary>
        <form action={createContact} className="stack" style={{ marginTop: 16 }}>
          <ContactFields />
          <label className="check"><input type="checkbox" name="opted_in" /> They agreed to be contacted about their project and future offers</label>
          <div><button className="btn btn-copper">Save contact</button></div>
        </form>
      </details>

      <form className="filters" method="get">
        <input name="q" placeholder="Search name, phone, email, city" defaultValue={sp.q ?? ""} />
        <select name="status" defaultValue={sp.status ?? ""}>
          <option value="">All statuses</option>
          {CONTACT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
        <select name="optin" defaultValue={sp.optin ?? ""}>
          <option value="">Opted in or not</option>
          <option value="yes">Opted in</option>
          <option value="no">Not opted in</option>
        </select>
        <button className="btn btn-line">Filter</button>
        {(sp.q || sp.status || sp.optin) && <Link href="/admin/contacts" className="link">Clear</Link>}
      </form>

      {error && <p className="error">{error.message}</p>}
      <p className="muted small">{contacts.length} contact{contacts.length === 1 ? "" : "s"}</p>

      <div className="table">
        <div className="tr th"><span>Name</span><span>Phone</span><span>Project</span><span>Status</span><span>Opt-in</span><span>Added</span></div>
        {contacts.map((c) => (
          <Link key={c.id} href={`/admin/contacts/${c.id}`} className="tr">
            <span data-l="Name"><b>{c.name}</b>{c.city && <span className="muted"> · {c.city}</span>}</span>
            <span data-l="Phone">{c.phone}</span>
            <span data-l="Project">{c.project}</span>
            <span data-l="Status"><span className={`pill ${c.status}`}>{label(c.status)}</span></span>
            <span data-l="Opt-in">{c.opted_in ? <span className="pill won">Yes</span> : <span className="muted">No</span>}</span>
            <span data-l="Added" className="muted">{stamp(c.created_at)}</span>
          </Link>
        ))}
        {!contacts.length && <p className="muted pad">No contacts match.</p>}
      </div>
    </div>
  );
}
