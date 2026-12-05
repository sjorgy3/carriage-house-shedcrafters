import { JOB_STATUSES, PROJECT_TYPES, label, type Job } from "@/lib/constants";

export default function JobFields({ j, contacts }: { j?: Partial<Job>; contacts: { id: string; name: string }[] }) {
  return (
    <div className="grid">
      <label className="wide">Job name<input name="title" required defaultValue={j?.title ?? ""} placeholder="Smith backyard barrel sauna" /></label>
      <label>Customer
        <select name="contact_id" defaultValue={j?.contact_id ?? ""}>
          <option value="">— None —</option>
          {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Project
        <select name="project_type" defaultValue={j?.project_type ?? ""}>
          <option value="">—</option>
          {[...new Set([...PROJECT_TYPES, ...(j?.project_type ? [j.project_type] : [])])].map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      <label className="wide">Job address<input name="address" defaultValue={j?.address ?? ""} /></label>
      <label>Status
        <select name="status" defaultValue={j?.status ?? "estimate"}>
          {JOB_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
      </label>
      <label>Price quoted ($)<input name="quoted_amount" inputMode="decimal" defaultValue={j?.quoted_amount ? String(j.quoted_amount) : ""} placeholder="0.00" /></label>
      <label>Start date<input name="start_date" type="date" defaultValue={j?.start_date ?? ""} /></label>
      <label>End date<input name="end_date" type="date" defaultValue={j?.end_date ?? ""} /></label>
      <label className="wide">Notes<textarea name="notes" rows={3} defaultValue={j?.notes ?? ""} /></label>
    </div>
  );
}
