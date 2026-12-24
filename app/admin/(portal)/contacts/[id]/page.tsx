import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isUuid, row, rows } from "@/lib/db";
import { day, money, stamp, textLink } from "@/lib/format";
import { label, type Contact, type Job } from "@/lib/constants";
import { deleteContact, setCrossedOff, setOptIn, setReachedOut, updateContact } from "../../../actions";
import ContactFields from "../../../components/ContactFields";
import ConfirmButton from "../../../components/ConfirmButton";

export const metadata = { title: "Contact" };

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  if (!isUuid(id)) notFound();
  const [c, jobs] = await Promise.all([
    row<Contact>("select * from contacts where id = $1", [id]),
    rows<Job>("select * from jobs where contact_id = $1 order by start_date desc nulls last", [id]),
  ]);
  if (!c) notFound();
  const digits = (c.phone || "").replace(/\D/g, "");

  return (
    <div className="stack-lg">
      <Link href="/admin/leads" className="link">← Leads</Link>
      <div className="page-head">
        <div>
          <h1>{c.name}</h1>
          <p className="muted">Added {stamp(c.created_at)} · {label(c.source)}</p>
        </div>
        <div className="actions">
          {digits && <a className="btn btn-line" href={`tel:${digits}`}>Call</a>}
          {digits && <a className="btn btn-line" href={textLink(digits, c.name)}>Text</a>}
          {c.email && <a className="btn btn-line" href={`mailto:${c.email}`}>Email</a>}
          <Link className="btn btn-copper" href={`/admin/jobs/new?contact=${c.id}`}>Create job</Link>
        </div>
      </div>

      <section className={`card optin ${c.reached_out_at ? "yes" : ""}`}>
        <div>
          <b>{c.crossed_off_at ? "Crossed off the lead list" : c.reached_out_at ? "Reached out" : "Nobody has reached out yet"}</b>
          <p className="muted small">
            {c.reached_out_at && `Reached out ${stamp(c.reached_out_at)}${c.reached_out_by ? ` by ${c.reached_out_by}` : ""}. `}
            {c.crossed_off_at && `Crossed off ${stamp(c.crossed_off_at)}${c.crossed_off_by ? ` by ${c.crossed_off_by}` : ""}.`}
            {!c.reached_out_at && !c.crossed_off_at && "Call, text or email them, then mark it here."}
          </p>
        </div>
        <div className="actions">
          <form action={setReachedOut.bind(null, c.id, !c.reached_out_at)}>
            <button className={c.reached_out_at ? "btn btn-line" : "btn btn-copper"}>{c.reached_out_at ? "Undo reached out" : "Mark reached out"}</button>
          </form>
          <form action={setCrossedOff.bind(null, c.id, !c.crossed_off_at)}>
            <button className="btn btn-line">{c.crossed_off_at ? "Put back on list" : "Cross off"}</button>
          </form>
        </div>
      </section>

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
        {jobs.length ? (
          <ul className="list">
            {jobs.map((j) => (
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
