import "server-only";
import { JWT } from "google-auth-library";
import type { Job } from "./constants";

// Keeps each job as an all-day event on the business Google Calendar.
// Uses a Google service account that the calendar has been shared with (see README).

const API = "https://www.googleapis.com/calendar/v3/calendars";

export function calendarConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_CALENDAR_ID);
}

let client: JWT | null = null;
function auth() {
  if (!client) {
    client = new JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: (process.env.GOOGLE_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/calendar.events"],
    });
  }
  return client;
}

async function call(method: string, path: string, body?: unknown) {
  const { token } = await auth().getAccessToken();
  const res = await fetch(`${API}/${encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!)}/events${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const COLORS: Record<string, string> = { estimate: "5", scheduled: "9", in_progress: "6", completed: "10", cancelled: "8" };

/**
 * Creates, updates or removes the job's calendar event. Returns the event id to store
 * (null when the job has no dates or was cancelled). Throws on Google errors.
 */
export async function syncJobToCalendar(job: Job, opts: { contactName?: string; contactPhone?: string; appUrl?: string } = {}) {
  if (!calendarConfigured()) return job.calendar_event_id;

  if (!job.start_date || job.status === "cancelled") {
    if (job.calendar_event_id) await call("DELETE", `/${job.calendar_event_id}`);
    return null;
  }

  const end = job.end_date && job.end_date >= job.start_date ? job.end_date : job.start_date;
  const description = [
    opts.contactName && `Customer: ${opts.contactName}`,
    opts.contactPhone && `Phone: ${opts.contactPhone}`,
    job.project_type && `Project: ${job.project_type}`,
    `Status: ${job.status.replace("_", " ")}`,
    job.notes,
    opts.appUrl && `Open in CRM: ${opts.appUrl}/admin/jobs/${job.id}`,
  ].filter(Boolean).join("\n");

  const event = {
    summary: job.title,
    location: job.address || undefined,
    description,
    start: { date: job.start_date },
    end: { date: addDays(end, 1) }, // Google treats the end date of all-day events as exclusive
    colorId: COLORS[job.status],
  };

  if (job.calendar_event_id) {
    const updated = await call("PATCH", `/${job.calendar_event_id}`, event);
    if (updated) return updated.id as string;
  }
  const created = await call("POST", "", event);
  return created.id as string;
}

export async function deleteCalendarEvent(eventId: string | null) {
  if (eventId && calendarConfigured()) await call("DELETE", `/${eventId}`);
}
