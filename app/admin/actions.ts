"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { db, insert, isUuid, row, update } from "@/lib/db";
import { syncJobToCalendar, deleteCalendarEvent } from "@/lib/calendar";
import { resetFeedKey } from "@/lib/calendar-feed";
import { CONTACT_STATUSES, EXPENSE_CATEGORIES, JOB_STATUSES, PAYMENT_METHODS, SOURCES, type Job } from "@/lib/constants";

// ---------- helpers ----------
const str = (f: FormData, k: string, max = 2000) => {
  const v = String(f.get(k) ?? "").trim().slice(0, max);
  return v || null;
};
const pick = <T extends readonly string[]>(f: FormData, k: string, allowed: T, fallback: T[number]) => {
  const v = String(f.get(k) ?? "");
  return (allowed as readonly string[]).includes(v) ? v : fallback;
};
const amount = (f: FormData, k: string) => {
  const n = Number(String(f.get(k) ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n * 100) / 100 : 0;
};
const date = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};
const fail = (msg: string): never => {
  throw new Error(msg);
};
const id = (v: string) => (isUuid(v) ? v : fail("Not found"));
const now = () => new Date().toISOString();

async function appUrl() {
  const h = await headers();
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = h.get("x-forwarded-host") || h.get("host");
  return host ? `${h.get("x-forwarded-proto") || "https"}://${host}` : undefined;
}

// ---------- contacts ----------
function contactFields(f: FormData) {
  return {
    name: str(f, "name", 120) ?? fail("Name is required"),
    phone: str(f, "phone", 40),
    email: str(f, "email", 200),
    city: str(f, "city", 120),
    address: str(f, "address", 300),
    project: str(f, "project", 60),
    details: str(f, "details", 200),
    timeline: str(f, "timeline", 60),
    message: str(f, "message", 3000),
    notes: str(f, "notes", 5000),
    source: pick(f, "source", SOURCES, "manual"),
    status: pick(f, "status", CONTACT_STATUSES, "new"),
  };
}

export async function createContact(f: FormData) {
  await requireAdmin();
  const optedIn = f.get("opted_in") === "on";
  const created = await insert("contacts", { ...contactFields(f), opted_in: optedIn, opted_in_at: optedIn ? now() : null });
  revalidatePath("/admin/contacts");
  redirect(`/admin/contacts/${created.id}`);
}

export async function updateContact(contactId: string, f: FormData) {
  await requireAdmin();
  await update("contacts", id(contactId), { ...contactFields(f), updated_at: now() });
  revalidatePath("/admin/contacts");
  revalidatePath(`/admin/contacts/${contactId}`);
}

/** Records when someone agreed to (or withdrew from) being contacted. */
export async function setOptIn(contactId: string, optedIn: boolean) {
  await requireAdmin();
  const t = now();
  await update("contacts", id(contactId), optedIn
    ? { opted_in: true, opted_in_at: t, opted_out_at: null, updated_at: t }
    : { opted_in: false, opted_out_at: t, updated_at: t });
  revalidatePath("/admin/contacts");
  revalidatePath(`/admin/contacts/${contactId}`);
}

// ---------- leads ----------
function refreshLeads(contactId: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/leads");
  revalidatePath("/admin/contacts");
  revalidatePath(`/admin/contacts/${contactId}`);
}

/** Ticks (or unticks) "we reached out". Moves a new lead to Contacted and back. */
export async function setReachedOut(contactId: string, done: boolean) {
  const { profile } = await requireAdmin();
  const who = profile.full_name || profile.email;
  await db().query(
    done
      ? `update contacts set reached_out_at = now(), reached_out_by = $2, updated_at = now(),
           status = case when status = 'new' then 'contacted' else status end where id = $1`
      : `update contacts set reached_out_at = null, reached_out_by = null, updated_at = now(),
           status = case when status = 'contacted' then 'new' else status end where id = $1`,
    done ? [id(contactId), who] : [id(contactId)],
  );
  refreshLeads(contactId);
}

/** Crosses a lead off the list (handled, not a fit, or spam), or puts it back. */
export async function setCrossedOff(contactId: string, done: boolean) {
  const { profile } = await requireAdmin();
  const who = profile.full_name || profile.email;
  await db().query(
    done
      ? "update contacts set crossed_off_at = now(), crossed_off_by = $2, updated_at = now() where id = $1"
      : "update contacts set crossed_off_at = null, crossed_off_by = null, updated_at = now() where id = $1",
    done ? [id(contactId), who] : [id(contactId)],
  );
  refreshLeads(contactId);
}

export async function deleteContact(contactId: string) {
  await requireAdmin();
  await db().query("delete from contacts where id = $1", [id(contactId)]);
  revalidatePath("/admin/contacts");
  redirect("/admin/contacts");
}

// ---------- jobs ----------
function jobFields(f: FormData) {
  const start = date(f, "start_date");
  const end = date(f, "end_date");
  const contact = str(f, "contact_id", 40);
  return {
    title: str(f, "title", 200) ?? fail("Job name is required"),
    contact_id: isUuid(contact) ? contact : null,
    project_type: str(f, "project_type", 60),
    address: str(f, "address", 300),
    status: pick(f, "status", JOB_STATUSES, "estimate"),
    start_date: start,
    end_date: start && end && end >= start ? end : start,
    quoted_amount: amount(f, "quoted_amount"),
    notes: str(f, "notes", 5000),
  };
}

/** Pushes the job to Google Calendar. Returns an error message instead of failing the save. */
async function syncCalendar(job: Job): Promise<string | null> {
  try {
    const contact = job.contact_id
      ? await row<{ name: string; phone: string | null }>("select name, phone from contacts where id = $1", [job.contact_id])
      : null;
    const eventId = await syncJobToCalendar(job, { contactName: contact?.name, contactPhone: contact?.phone ?? undefined, appUrl: await appUrl() });
    if (eventId !== job.calendar_event_id) await update("jobs", job.id, { calendar_event_id: eventId });
    return null;
  } catch (e) {
    console.error(e);
    return e instanceof Error ? e.message : "Calendar sync failed";
  }
}

export async function createJob(f: FormData) {
  await requireAdmin();
  const job = await insert<Job>("jobs", jobFields(f), "*");
  const calErr = await syncCalendar(job);
  if (job.contact_id) {
    await db().query("update contacts set status = 'won', updated_at = now() where id = $1 and status in ('new', 'contacted', 'quoted')", [job.contact_id]);
  }
  revalidatePath("/admin/jobs");
  redirect(`/admin/jobs/${job.id}${calErr ? "?calendar=failed" : ""}`);
}

export async function updateJob(jobId: string, f: FormData) {
  await requireAdmin();
  const job = (await update<Job>("jobs", id(jobId), { ...jobFields(f), updated_at: now() }, "*")) ?? fail("Job not found");
  const calErr = await syncCalendar(job);
  revalidatePath("/admin/jobs");
  revalidatePath(`/admin/jobs/${jobId}`);
  if (calErr) redirect(`/admin/jobs/${jobId}?calendar=failed`);
}

export async function resyncJob(jobId: string) {
  await requireAdmin();
  const job = (await row<Job>("select * from jobs where id = $1", [id(jobId)])) ?? fail("Job not found");
  const calErr = await syncCalendar(job);
  revalidatePath(`/admin/jobs/${jobId}`);
  redirect(`/admin/jobs/${jobId}?calendar=${calErr ? "failed" : "synced"}`);
}

export async function deleteJob(jobId: string) {
  await requireAdmin();
  const job = await row<{ calendar_event_id: string | null }>("select calendar_event_id from jobs where id = $1", [id(jobId)]);
  try {
    await deleteCalendarEvent(job?.calendar_event_id ?? null);
  } catch (e) {
    console.error(e);
  }
  await db().query("delete from jobs where id = $1", [jobId]);
  revalidatePath("/admin/jobs");
  redirect("/admin/jobs");
}

// ---------- finances ----------
export async function addExpense(jobId: string, f: FormData) {
  await requireAdmin();
  const value = amount(f, "amount");
  if (!value) fail("Enter an amount");
  await insert("job_expenses", {
    job_id: id(jobId),
    spent_on: date(f, "spent_on") ?? undefined,
    category: pick(f, "category", EXPENSE_CATEGORIES, "materials"),
    description: str(f, "description", 300),
    amount: value,
  });
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function deleteExpense(jobId: string, expenseId: string) {
  await requireAdmin();
  await db().query("delete from job_expenses where id = $1 and job_id = $2", [id(expenseId), id(jobId)]);
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function addPayment(jobId: string, f: FormData) {
  await requireAdmin();
  const value = amount(f, "amount");
  if (!value) fail("Enter an amount");
  await insert("job_payments", {
    job_id: id(jobId),
    paid_on: date(f, "paid_on") ?? undefined,
    method: pick(f, "method", PAYMENT_METHODS, "check"),
    note: str(f, "note", 300),
    amount: value,
  });
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function deletePayment(jobId: string, paymentId: string) {
  await requireAdmin();
  await db().query("delete from job_payments where id = $1 and job_id = $2", [id(paymentId), id(jobId)]);
  revalidatePath(`/admin/jobs/${jobId}`);
}

// ---------- users ----------
export async function setRole(userId: string, role: "admin" | "pending") {
  const { profile } = await requireAdmin();
  if (role !== "admin" && role !== "pending") fail("Unknown role");
  if (userId === profile.id && role !== "admin") fail("You can't remove your own admin access.");
  await db().query("update profiles set role = $1 where id = $2", [role, userId]);
  revalidatePath("/admin/users");
}

// ---------- calendar ----------
/** Replaces the calendar feed address, so the old one stops working. */
export async function resetCalendarFeed() {
  await requireAdmin();
  await resetFeedKey();
  revalidatePath("/admin/calendar");
}
