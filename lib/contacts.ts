import { CONTACT_STATUSES } from "./constants";

/** SQL "where" clause for the contact list and CSV export. Values always go in as parameters. */
export function contactFilter(sp: { q?: string | null; status?: string | null; optin?: string | null }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (sp.status && (CONTACT_STATUSES as readonly string[]).includes(sp.status)) {
    params.push(sp.status);
    where.push(`status = $${params.length}`);
  }
  if (sp.optin === "yes") where.push("opted_in");
  if (sp.optin === "no") where.push("not opted_in");
  const q = (sp.q || "").trim().slice(0, 80);
  if (q) {
    params.push("%" + q.replace(/[\\%_]/g, (m) => "\\" + m) + "%");
    const n = `$${params.length}`;
    where.push(`(name ilike ${n} or phone ilike ${n} or email ilike ${n} or city ilike ${n})`);
  }
  return { sql: where.length ? "where " + where.join(" and ") : "", params };
}
