import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { day, money, stamp } from "@/lib/format";
import { label, type Contact, type Job } from "@/lib/constants";
import { deleteContact, setOptIn, updateContact } from "../../../actions";
import ContactFields from "../../../components/ContactFields";
import ConfirmButton from "../../../components/ConfirmButton";

export const metadata = { title: "Contact" };

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireAdmin();
  const [{ data: c }, { data: jobs }] = await Promise.all([
    supabase.from("contacts").select("*").eq("id", id).maybeSingle<Contact>(),
    supabase.from("jobs").select("*").eq("contact_id", id).order("start_date", { ascending: false }),
  ]);
  if (!c) notFound();
  const digits = (c.phone || "").replace(/\D/g, "");

  return (
    <div className="stack-lg">
      <Link href="/admin/contacts" className="link">← Contacts</Link>
      <div className="page-head">
        <div>
          <h1>{c.name}</h1>
          <p className="muted">Added {stamp(c.created_at)} · {label(c.source)}</p>
        </div>
        <div className="actions">
          {digits && <a className="btn btn-line" href={`tel:${digits}`}>Call</a>}
          {digits && <a className="btn btn-line" href={`sms:${digits}`}>Text</a>}
          {c.email && <a className="btn btn-line" href={`mailto:${c.email}`}>Email</a>}
          <Link className="btn btn-copper" href={`/admin/jobs/new?contact=${c.id}`}>Create job</Link>
        </div>
      </div>

      <section className={`card optin ${c.opted_in ? "yes" : ""}`}>
        <div>
          <b>{c.opted_in ? "Opted in to being contacted" : "Not opted in"}</b>
          <p className="muted small">
            {c.opted_in && c.opted_in_at && `Agreed ${stamp(c.opted_in_at)}. `}
            {!c.opted_in && c.opted_out_at && `Opted out ${stamp(c.opted_out_at)}. `}
            {c.opted_in ? "OK to send updates and offers." : "Only contact them about the request they sent."}
          </p>
        </div>
        <form action={setOptIn.bind(null, c.id, !c.opted_in)}>
          <button className="btn btn-line">{c.opted_in ? "Mark opted out" : "Mark opted in"}</button>
        </form>
      </section>

      {c.design && (
        <section className="card"><b>3D design they sent</b><p>{c.design}</p></section>
      )}

      <section className="card">
        <h2>Details</h2>
        <form action={updateContact.bind(null, c.id)} className="stack">
          <ContactFields c={c} />
          <div><button className="btn btn-copper">Save changes</button></div>
        </form>
      </section>

      <section className="card">
        <h2>Jobs</h2>
        {(jobs as Job[] | null)?.length ? (
          <ul className="list">
            {(jobs as Job[]).map((j) => (
              <li key={j.id}>
                <Link href={`/admin/jobs/${j.id}`}><b>{j.title}</b><span className="muted">{day(j.start_date)} · {money(j.quoted_amount)}</span></Link>
                <span className={`pill ${j.status}`}>{label(j.status)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No jobs yet.</p>}
      </section>

      <form action={deleteContact.bind(null, c.id)}>
        <ConfirmButton message={`Delete ${c.name}? This can't be undone.`}>Delete contact</ConfirmButton>
      </form>
    </div>
  );
}
