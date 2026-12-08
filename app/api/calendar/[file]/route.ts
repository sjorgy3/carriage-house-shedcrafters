import { rows } from "@/lib/db";
import { feedKeyMatches } from "@/lib/calendar-feed";
import { label } from "@/lib/constants";

// Job calendar as an iCalendar feed, for subscribing from Google Calendar (or Apple/Outlook).
// Address: /api/calendar/<secret key>.ics

type FeedJob = {
  id: string; title: string; status: string; start_date: string; end_date: string | null; address: string | null;
  project_type: string | null; notes: string | null; updated_at: string; contact_name: string | null; contact_phone: string | null;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (d: string) => d.slice(0, 10).replace(/-/g, "");
const nextDay = (d: string) => {
  const t = new Date(d.slice(0, 10) + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
const utc = (d: string) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
// Lines longer than 75 bytes must be folded.
const fold = (line: string) => {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 74) { out.push(cur); cur = " " + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
};

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const key = file.replace(/\.ics$/, "");
  if (!(await feedKeyMatches(key))) return new Response("Not found", { status: 404 });

  const jobs = await rows<FeedJob>(
    `select j.id, j.title, j.status, j.start_date, j.end_date, j.address, j.project_type, j.notes, j.updated_at,
            c.name as contact_name, c.phone as contact_phone
       from jobs j left join contacts c on c.id = j.contact_id
      where j.start_date is not null and j.status <> 'cancelled'
        and coalesce(j.end_date, j.start_date) >= current_date - interval '1 year'
      order by j.start_date`);

  const origin = new URL(req.url).origin;
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Carriage House ShedCrafters//Admin//EN", "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH", "X-WR-CALNAME:Carriage House jobs", "X-WR-TIMEZONE:America/Denver",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  for (const j of jobs) {
    const end = j.end_date && j.end_date >= j.start_date ? j.end_date : j.start_date;
    const summary = `${j.status === "estimate" ? "Estimate: " : ""}${j.title}${j.contact_name && !j.title.includes(j.contact_name) ? ` (${j.contact_name})` : ""}`;
    const desc = [
      `Status: ${label(j.status)}`,
      j.project_type && `Project: ${j.project_type}`,
      j.contact_name && `Customer: ${j.contact_name}${j.contact_phone ? `, ${j.contact_phone}` : ""}`,
      j.notes && `\n${j.notes}`,
      `\nOpen in admin: ${origin}/admin/jobs/${j.id}`,
    ].filter(Boolean).join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:job-${j.id}@carriagehousesheds.com`,
      `DTSTAMP:${utc(j.updated_at)}`,
      `LAST-MODIFIED:${utc(j.updated_at)}`,
      `DTSTART;VALUE=DATE:${ymd(j.start_date)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(end))}`,
      `SUMMARY:${esc(summary)}`,
      ...(j.address ? [`LOCATION:${esc(j.address)}`] : []),
      `DESCRIPTION:${esc(desc)}`,
      `URL:${origin}/admin/jobs/${j.id}`,
      `STATUS:${j.status === "estimate" ? "TENTATIVE" : "CONFIRMED"}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");

  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="carriage-house-jobs.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
