// The admin search box: every page, section, number and filter in the portal, plus fast ranking.
// Runs in the browser on every keystroke, so it stays plain and allocation-light.
import { CONTACT_STATUSES, JOB_STATUSES, label } from "./constants";

export type Entry = {
  title: string;
  /** Where it lives, shown under the title ("Marketing › Ad campaigns") */
  where: string;
  href: string;
  /** Other words people might type for it */
  words?: string;
  kind: "page" | "section" | "number" | "filter" | "action" | "contact" | "job";
};

const page = (title: string, href: string, words: string): Entry => ({ title, where: "Page", href, words, kind: "page" });
const at = (where: string, href: string) => ({
  section: (title: string, id: string, words = ""): Entry => ({ title, where, href: `${href}#${id}`, words, kind: "section" }),
  number: (title: string, id: string, words = ""): Entry => ({ title, where, href: `${href}#${id}`, words, kind: "number" }),
});

const mk = at("Marketing", "/admin/marketing");
const dash = at("Dashboard", "/admin");
const cal = at("Calendar", "/admin/calendar");
const users = at("Users", "/admin/users");
const jobs = at("Job tracker", "/admin/jobs");

const STATUS_WORDS: Record<string, string> = {
  estimate: "estimates quotes bids", scheduled: "upcoming booked", in_progress: "building underway current active",
  completed: "done finished built", cancelled: "canceled dropped",
  new: "fresh incoming", contacted: "called reached", quoted: "bid estimate sent", won: "sold customers closed", lost: "dead no",
};

export const ENTRIES: Entry[] = [
  page("Dashboard", "/admin", "home overview start summary today"),
  page("Leads", "/admin/leads", "quote requests inquiries prospects call back"),
  page("Contacts", "/admin/contacts", "customers people clients phone numbers emails address book"),
  page("Job tracker", "/admin/jobs", "jobs projects builds work orders"),
  page("Calendar", "/admin/calendar", "schedule dates month"),
  page("Marketing", "/admin/marketing", "ads advertising analytics website traffic stats"),
  page("Users", "/admin/users", "team staff accounts logins admins permissions"),

  { title: "Add a lead", where: "Contacts", href: "/admin/contacts?new=1", words: "new contact create customer add person", kind: "action" },
  { title: "New job", where: "Job tracker", href: "/admin/jobs/new", words: "create job add job schedule build", kind: "action" },
  { title: "Export contacts to a spreadsheet", where: "Contacts", href: "/admin/contacts-export", words: "csv download excel export", kind: "action" },
  { title: "Connect Google Ads & Analytics", where: "Marketing › Ad accounts", href: "/admin/marketing#connections", words: "link google ads ga4 sign in", kind: "action" },
  { title: "Connect Facebook & Instagram ads", where: "Marketing › Ad accounts", href: "/admin/marketing#connections", words: "meta link token", kind: "action" },
  { title: "Sync ad accounts now", where: "Marketing › Ad accounts", href: "/admin/marketing#connections", words: "refresh update pull spend", kind: "action" },

  { title: "Leads: need to reach out", where: "Leads", href: "/admin/leads", words: "todo waiting uncalled new call back", kind: "filter" },
  { title: "Leads: reached out", where: "Leads", href: "/admin/leads?view=reached", words: "called contacted follow up", kind: "filter" },
  { title: "Leads: crossed off", where: "Leads", href: "/admin/leads?view=crossed", words: "removed dismissed spam junk", kind: "filter" },
  { title: "All leads", where: "Leads", href: "/admin/leads?view=all", words: "every lead", kind: "filter" },
  { title: "All jobs", where: "Job tracker", href: "/admin/jobs?status=all", words: "every job including cancelled", kind: "filter" },
  ...JOB_STATUSES.map((s): Entry => ({ title: `Jobs: ${label(s).toLowerCase()}`, where: "Job tracker", href: `/admin/jobs?status=${s}`, words: STATUS_WORDS[s], kind: "filter" })),
  ...CONTACT_STATUSES.map((s): Entry => ({ title: `Contacts: ${label(s).toLowerCase()}`, where: "Contacts", href: `/admin/contacts?status=${s}`, words: STATUS_WORDS[s], kind: "filter" })),
  { title: "Contacts who opted in", where: "Contacts", href: "/admin/contacts?optin=yes", words: "opt in consent mailing list marketing permission", kind: "filter" },

  dash.section("Reach out to these", "reach-out", "leads waiting call back to do"),
  dash.number("Typical time to reach out", "reach-out-time", "response time speed how fast"),
  dash.section("Upcoming jobs", "upcoming", "next scheduled builds"),
  dash.section("Follow up", "follow-up", "follow ups reached out pending"),
  dash.section("Marketing, last 30 days", "dash-marketing", "website summary"),
  dash.number("Collected this month", "collected-month", "money paid income revenue payments"),
  dash.number("Collected this year", "collected-year", "money paid income revenue payments annual"),
  dash.number("Expenses this year", "expenses-year", "costs spent spending money out"),
  dash.number("Profit this year", "profit-year", "earnings net margin made money"),
  dash.number("Still owed to you", "owed", "outstanding unpaid balance due receivables invoices"),

  mk.number("People who visited", "visitors", "visitors traffic visits unique users how many people website"),
  mk.number("Quote requests", "quote-requests", "form submissions web leads"),
  mk.number("Tapped call or text", "call-taps", "phone calls texts sms"),
  mk.number("Visits that reached out", "reached-out", "conversion rate converted percent"),
  mk.number("Left right away", "bounce", "bounce rate bounced left immediately"),
  mk.number("Typical visit", "visit-length", "time on site duration how long pages per visit"),
  mk.number("Ad spend", "spend", "cost per quote request budget money spent ads"),
  mk.section("What stands out", "stands-out", "tips insights highlights"),
  mk.section("Visitors and leads over time", "trend", "chart graph trend daily weekly"),
  mk.section("Where leads come from", "sources", "channels cost per lead jobs won revenue by channel roi"),
  mk.section("Ad campaigns", "campaigns", "google ads meta facebook campaign results"),
  { ...mk.number("Click rate", "campaigns", "ctr click through rate clickthrough clicks"), where: "Marketing › Ad campaigns" },
  { ...mk.number("Cost per click", "campaigns", "cpc price per click"), where: "Marketing › Ad campaigns" },
  { ...mk.number("Times ads were shown", "campaigns", "impressions views reach"), where: "Marketing › Ad campaigns" },
  { ...mk.number("Ad conversions", "campaigns", "platform conversions results"), where: "Marketing › Ad campaigns" },
  mk.section("Google Analytics", "google-analytics", "ga4 sessions engaged key events"),
  mk.section("What people tap", "taps", "clicks buttons heatmap where they clicked tapped"),
  mk.section("Why people leave", "leaving", "exits exit pages drop off abandon left leave"),
  mk.section("Pages", "pages", "landing pages top pages page views most visited"),
  mk.section("Top taps", "top-taps", "most clicked buttons links"),
  mk.section("Ads, campaigns and sources", "ad-sources", "utm referrers referral sources"),
  mk.section("Latest leads", "latest-leads", "recent quote requests"),
  mk.section("Ad spend by month", "ad-spend", "enter spend add spend budget typed"),
  mk.section("Ad accounts", "connections", "connect google meta facebook sync connections"),

  cal.section("This month", "month", "calendar grid month view"),
  cal.section("Jobs without a date", "unscheduled", "unscheduled no date"),
  cal.section("See jobs in your Google Calendar", "google-calendar", "subscribe ics feed iphone phone calendar"),

  users.section("Face ID and fingerprint sign-in", "passkeys", "passkey touch id faceid login password lost phone"),
  users.section("Waiting for approval", "waiting", "pending approve new users requests"),
  users.section("Admins", "admins", "team staff people with access"),

  jobs.number("Job totals", "job-totals", "quoted collected expenses profit summary"),
];

// ---- matching ----

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9@.]+/g, " ").trim();
const stem = (w: string) => (w.length > 4 && w.endsWith("es") && !w.endsWith("ses") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const words = (s: string) => norm(s).split(" ").filter(Boolean);

/** At most one typo (swap, extra, missing or wrong letter) between a and the start of b */
function nearPrefix(a: string, b: string) {
  if (a.length < 4) return false;
  for (const len of [a.length - 1, a.length, a.length + 1]) {
    const t = b.slice(0, len);
    if (t.length < len) continue;
    if (editsAtMostOne(a, t)) return true;
  }
  return false;
}
function editsAtMostOne(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i === a.length && i === b.length) return true;
  const ra = a.slice(i + 1), rb = b.slice(i + 1);
  return ra === rb || a.slice(i) === rb || ra === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

/** How well one typed word matches a list of words: 3 exact start, 1 typo, 0 none */
function wordScore(q: string, list: string[]) {
  const qs = stem(q);
  let best = 0;
  for (const w of list) {
    if (w.startsWith(q) || w.startsWith(qs) || stem(w) === qs) return 3;
    if (best < 1 && nearPrefix(qs, w)) best = 1;
  }
  return best;
}

type Prepared = { entry: Entry; title: string[]; extra: string[]; titleText: string };
const prepare = (e: Entry): Prepared => ({ entry: e, title: words(e.title), extra: words(`${e.words ?? ""} ${e.where}`), titleText: norm(e.title) });
const KIND_BONUS: Record<Entry["kind"], number> = { page: 3, number: 2, section: 2, action: 1, filter: 0, contact: 1, job: 1 };

/** Score an entry for the typed query; 0 = not a match */
function score(p: Prepared, q: string, qWords: string[]) {
  let total = 0;
  for (const qw of qWords) {
    const t = wordScore(qw, p.title);
    let x = 4; // starts a word of the title
    if (t !== 3) {
      const e = wordScore(qw, p.extra);
      x = e === 3 ? 2 : t ? 1 : e ? 0.5 : 0;
    }
    if (!x) return 0;
    total += x;
  }
  if (p.titleText.startsWith(q)) total += 6;
  else if (p.titleText.includes(q)) total += 3;
  if (p.title[0]?.startsWith(qWords[0])) total += 2;
  return total * 10 + KIND_BONUS[p.entry.kind] - p.title.length * 0.3;
}

export function makeSearcher(entries: Entry[]) {
  const prepared = entries.map(prepare);
  return (query: string, limit = 8) => {
    const q = norm(query);
    if (!q) return [];
    const qWords = q.split(" ");
    const hits: { entry: Entry; score: number }[] = [];
    for (const p of prepared) {
      const s = score(p, q, qWords);
      if (s > 0) hits.push({ entry: p.entry, score: s });
    }
    hits.sort((a, b) => b.score - a.score);
    // the same spot can be reached by several names: show it once
    const seen = new Set<string>();
    const out: { entry: Entry; score: number }[] = [];
    for (const h of hits) {
      const key = `${h.entry.href}|${h.entry.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(h);
      if (out.length >= limit) break;
    }
    return out;
  };
}

export const searchPortal = makeSearcher(ENTRIES);

// ---- contacts and jobs ----

export type RecordRow = { t: "c" | "j"; id: string; name: string; sub: string; find: string; phone: string };

/** Match people and jobs by any word of their name/email/city/address/project, or by phone digits */
export function searchRecords(rows: RecordRow[], query: string, limit = 6) {
  const q = norm(query);
  if (!q) return [];
  const qWords = q.split(" ");
  const digits = query.replace(/\D/g, "");
  const out: { entry: Entry; score: number }[] = [];
  for (const r of rows) {
    let s = 0;
    if (digits.length >= 3 && digits.length === query.replace(/[\s()+.-]/g, "").length) {
      if (r.phone.includes(digits)) s = 40 + (r.phone.endsWith(digits) ? 2 : 0);
    } else {
      const name = words(r.name);
      const all = r.find.split(" ");
      let total = 0;
      for (const qw of qWords) {
        const n = wordScore(qw, name);
        const x = n ? n + 1 : wordScore(qw, all);
        if (!x) { total = 0; break; }
        total += x;
      }
      if (total) s = total * 10 + (norm(r.name).startsWith(q) ? 8 : 0);
    }
    if (s) out.push({
      score: s,
      entry: { title: r.name, where: r.sub, href: r.t === "c" ? `/admin/contacts/${r.id}` : `/admin/jobs/${r.id}`, kind: r.t === "c" ? "contact" : "job" },
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/** Pieces of the title to show in bold because they match what was typed */
export function highlight(title: string, query: string): { text: string; on: boolean }[] {
  const qWords = norm(query).split(" ").filter(Boolean);
  if (!qWords.length) return [{ text: title, on: false }];
  const marks = new Array(title.length).fill(false);
  const lower = title.toLowerCase();
  const re = /[a-z0-9@.]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lower))) {
    for (const qw of qWords) {
      const len = m[0].startsWith(qw) ? qw.length : m[0].startsWith(stem(qw)) ? stem(qw).length : 0;
      for (let i = 0; i < len; i++) marks[m.index + i] = true;
    }
  }
  const out: { text: string; on: boolean }[] = [];
  for (let i = 0; i < title.length; i++) {
    const last = out[out.length - 1];
    if (last && last.on === marks[i]) last.text += title[i];
    else out.push({ text: title[i], on: marks[i] });
  }
  return out;
}
