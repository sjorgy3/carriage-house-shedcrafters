"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { setCrossedOff, setReachedOut } from "../actions";
import { textLink } from "@/lib/format";

export type Lead = {
  id: string; name: string; phone: string | null; email: string | null; city: string | null;
  project: string | null; details: string | null; timeline: string | null; message: string | null;
  source: string; created_at: string; reached_out_at: string | null; reached_out_by: string | null;
  crossed_off_at: string | null; crossed_off_by: string | null;
};

const ago = (d: string) => {
  const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  if (days < 14) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const first = (s: string | null) => (s || "").split(/\s+/)[0];

export default function LeadRow({ lead, compact = false }: { lead: Lead; compact?: boolean }) {
  const [pending, start] = useTransition();
  const [state, setState] = useOptimistic(
    { reached: !!lead.reached_out_at, crossed: !!lead.crossed_off_at },
    (s, patch: Partial<{ reached: boolean; crossed: boolean }>) => ({ ...s, ...patch }),
  );
  const digits = (lead.phone || "").replace(/\D/g, "");
  const waitingHrs = (Date.now() - new Date(lead.created_at).getTime()) / 3.6e6;
  const overdue = !state.reached && !state.crossed && waitingHrs > 24;
  const facts = [lead.project, lead.details, lead.timeline, lead.city].filter(Boolean).join(" · ");

  const toggleReached = () => start(async () => {
    setState({ reached: !state.reached });
    await setReachedOut(lead.id, !state.reached);
  });
  const toggleCrossed = () => start(async () => {
    setState({ crossed: !state.crossed });
    await setCrossedOff(lead.id, !state.crossed);
  });

  return (
    <li className={`lead ${state.crossed ? "crossed" : ""} ${state.reached ? "reached" : ""} ${pending ? "busy" : ""}`}>
      <label className="tick" title={state.reached ? "Mark as not reached out yet" : "Mark as reached out"}>
        <input type="checkbox" checked={state.reached} onChange={toggleReached} disabled={state.crossed} />
        <span className="tick-text">{state.reached ? "Reached out" : "Reach out"}</span>
      </label>

      <div className="lead-body">
        <div className="lead-top">
          <Link href={`/admin/contacts/${lead.id}`} className="lead-name">{lead.name}</Link>
          <span className={`age ${overdue ? "late" : ""}`}>{ago(lead.created_at)}</span>
          {lead.source !== "website" && <span className="pill">{lead.source}</span>}
        </div>
        {facts && <div className="muted small">{facts}</div>}
        {!compact && lead.message && <p className="lead-msg">{lead.message}</p>}
        <div className="lead-contact">
          {digits && <a href={`tel:${digits}`}>Call {lead.phone}</a>}
          {digits && <a href={textLink(digits, lead.name)}>Text</a>}
          {lead.email && <a href={`mailto:${lead.email}`}>Email</a>}
        </div>
        {(state.reached && lead.reached_out_at) || (state.crossed && lead.crossed_off_at) ? (
          <div className="muted small">
            {state.reached && lead.reached_out_at && `Reached out ${ago(lead.reached_out_at)}${lead.reached_out_by ? ` by ${first(lead.reached_out_by)}` : ""}. `}
            {state.crossed && lead.crossed_off_at && `Crossed off ${ago(lead.crossed_off_at)}${lead.crossed_off_by ? ` by ${first(lead.crossed_off_by)}` : ""}.`}
          </div>
        ) : null}
      </div>

      <button type="button" className={state.crossed ? "btn btn-line btn-sm" : "btn btn-sm cross"} onClick={toggleCrossed}>
        {state.crossed ? "Put back" : "Cross off"}
      </button>
    </li>
  );
}
