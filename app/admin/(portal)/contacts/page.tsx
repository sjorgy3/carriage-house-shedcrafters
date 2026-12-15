import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { rows } from "@/lib/db";
import { contactFilter } from "@/lib/contacts";
import { stamp } from "@/lib/format";
import { CONTACT_STATUSES, label, type Contact } from "@/lib/constants";
import { createContact } from "../../actions";
import ContactFields from "../../components/ContactFields";

export const metadata = { title: "Contacts" };

type Search = { q?: string; status?: string; optin?: string; new?: string };

export default async function Contacts({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await requireAdmin();

  const f = contactFilter(sp);
  const contacts = await rows<Contact>(`select * from contacts ${f.sql} order by created_at desc limit 500`, f.params);
  const exportHref = `/admin/contacts-export?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.optin ? { optin: sp.optin } : {}), ...(sp.q ? { q: sp.q } : {}) })}`;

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
