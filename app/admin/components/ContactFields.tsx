import { CONTACT_STATUSES, PROJECT_TYPES, SOURCES, label, type Contact } from "@/lib/constants";

export default function ContactFields({ c }: { c?: Partial<Contact> }) {
  return (
    <div className="grid">
      <label>Name<input name="name" required defaultValue={c?.name ?? ""} /></label>
      <label>Phone<input name="phone" type="tel" defaultValue={c?.phone ?? ""} /></label>
      <label>Email<input name="email" type="email" defaultValue={c?.email ?? ""} /></label>
      <label>City<input name="city" defaultValue={c?.city ?? ""} /></label>
      <label className="wide">Address<input name="address" defaultValue={c?.address ?? ""} /></label>
      <label>Project
        <select name="project" defaultValue={c?.project ?? ""}>
          <option value="">—</option>
          {[...new Set([...PROJECT_TYPES, ...(c?.project ? [c.project] : [])])].map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      <label>Details<input name="details" defaultValue={c?.details ?? ""} placeholder="Outdoor, basement…" /></label>
      <label>Timeline<input name="timeline" defaultValue={c?.timeline ?? ""} /></label>
      <label>Status
        <select name="status" defaultValue={c?.status ?? "new"}>
          {CONTACT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
      </label>
      <label>Source
        <select name="source" defaultValue={c?.source ?? "manual"}>
          {SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
      </label>
      <label className="wide">Their message<textarea name="message" rows={2} defaultValue={c?.message ?? ""} /></label>
      <label className="wide">Notes (private)<textarea name="notes" rows={3} defaultValue={c?.notes ?? ""} /></label>
    </div>
  );
}
