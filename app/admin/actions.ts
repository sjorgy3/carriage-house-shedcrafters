"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { syncJobToCalendar, deleteCalendarEvent } from "@/lib/calendar";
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
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
};
const date = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};
const fail = (msg: string): never => {
  throw new Error(msg);
};

async function appUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  return host ? `${h.get("x-forwarded-proto") || "https"}://${host}` : undefined;
}

// ---------- session ----------
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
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
  const { supabase } = await requireAdmin();
  const optedIn = f.get("opted_in") === "on";
  const { data, error } = await supabase
    .from("contacts")
    .insert({ ...contactFields(f), opted_in: optedIn, opted_in_at: optedIn ? new Date().toISOString() : null })
    .select("id")
    .single();
  if (error) fail(error.message);
  revalidatePath("/admin/contacts");
  redirect(`/admin/contacts/${data!.id}`);
}

export async function updateContact(id: string, f: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("contacts").update({ ...contactFields(f), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/admin/contacts");
  revalidatePath(`/admin/contacts/${id}`);
}

/** Records when someone agreed to (or withdrew from) being contacted. */
export async function setOptIn(id: string, optedIn: boolean) {
  const { supabase } = await requireAdmin();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("contacts")
    .update(optedIn ? { opted_in: true, opted_in_at: now, opted_out_at: null, updated_at: now } : { opted_in: false, opted_out_at: now, updated_at: now })
    .eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/admin/contacts");
  revalidatePath(`/admin/contacts/${id}`);
}

export async function setContactStatus(id: string, status: string) {
  const { supabase } = await requireAdmin();
  if (!(CONTACT_STATUSES as readonly string[]).includes(status)) fail("Unknown status");
  const { error } = await supabase.from("contacts").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/admin/contacts");
  revalidatePath(`/admin/contacts/${id}`);
}

export async function deleteContact(id: string) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("contacts").delete().eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/admin/contacts");
  redirect("/admin/contacts");
}

// ---------- jobs ----------
function jobFields(f: FormData) {
  const start = date(f, "start_date");
  const end = date(f, "end_date");
  return {
    title: str(f, "title", 200) ?? fail("Job name is required"),
    contact_id: str(f, "contact_id", 40),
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
async function syncCalendar(supabase: Awaited<ReturnType<typeof createClient>>, job: Job): Promise<string | null> {
  try {
    let contact: { name: string; phone: string | null } | null = null;
    if (job.contact_id) {
      const { data } = await supabase.from("contacts").select("name,phone").eq("id", job.contact_id).maybeSingle();
      contact = data;
    }
    const eventId = await syncJobToCalendar(job, { contactName: contact?.name, contactPhone: contact?.phone ?? undefined, appUrl: await appUrl() });
    if (eventId !== job.calendar_event_id) await supabase.from("jobs").update({ calendar_event_id: eventId }).eq("id", job.id);
    return null;
  } catch (e) {
    console.error(e);
    return e instanceof Error ? e.message : "Calendar sync failed";
  }
}

export async function createJob(f: FormData) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("jobs").insert(jobFields(f)).select("*").single<Job>();
  if (error) fail(error.message);
  const calErr = await syncCalendar(supabase, data!);
  if (data!.contact_id) {
    await supabase.from("contacts").update({ status: "won" }).eq("id", data!.contact_id).in("status", ["new", "contacted", "quoted"]);
  }
  revalidatePath("/admin/jobs");
  redirect(`/admin/jobs/${data!.id}${calErr ? "?calendar=failed" : ""}`);
}

export async function updateJob(id: string, f: FormData) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("jobs")
    .update({ ...jobFields(f), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single<Job>();
  if (error) fail(error.message);
  const calErr = await syncCalendar(supabase, data!);
  revalidatePath("/admin/jobs");
  revalidatePath(`/admin/jobs/${id}`);
  if (calErr) redirect(`/admin/jobs/${id}?calendar=failed`);
}

export async function resyncJob(id: string) {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("jobs").select("*").eq("id", id).single<Job>();
  if (!data) fail("Job not found");
  const calErr = await syncCalendar(supabase, data!);
  revalidatePath(`/admin/jobs/${id}`);
  redirect(`/admin/jobs/${id}?calendar=${calErr ? "failed" : "synced"}`);
}

export async function deleteJob(id: string) {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("jobs").select("calendar_event_id").eq("id", id).maybeSingle();
  try {
    await deleteCalendarEvent(data?.calendar_event_id ?? null);
  } catch (e) {
    console.error(e);
  }
  const { error } = await supabase.from("jobs").delete().eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/admin/jobs");
  redirect("/admin/jobs");
}

// ---------- finances ----------
export async function addExpense(jobId: string, f: FormData) {
  const { supabase } = await requireAdmin();
  const value = amount(f, "amount");
  if (!value) fail("Enter an amount");
  const { error } = await supabase.from("job_expenses").insert({
    job_id: jobId,
    spent_on: date(f, "spent_on") ?? undefined,
    category: pick(f, "category", EXPENSE_CATEGORIES, "materials"),
    description: str(f, "description", 300),
    amount: value,
  });
  if (error) fail(error.message);
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function deleteExpense(jobId: string, id: string) {
  const { supabase } = await requireAdmin();
  await supabase.from("job_expenses").delete().eq("id", id).eq("job_id", jobId);
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function addPayment(jobId: string, f: FormData) {
  const { supabase } = await requireAdmin();
  const value = amount(f, "amount");
  if (!value) fail("Enter an amount");
  const { error } = await supabase.from("job_payments").insert({
    job_id: jobId,
    paid_on: date(f, "paid_on") ?? undefined,
    method: pick(f, "method", PAYMENT_METHODS, "check"),
    note: str(f, "note", 300),
    amount: value,
  });
  if (error) fail(error.message);
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function deletePayment(jobId: string, id: string) {
  const { supabase } = await requireAdmin();
  await supabase.from("job_payments").delete().eq("id", id).eq("job_id", jobId);
  revalidatePath(`/admin/jobs/${jobId}`);
}

// ---------- users ----------
export async function setRole(userId: string, role: "admin" | "pending") {
  const { supabase, profile } = await requireAdmin();
  if (userId === profile.id && role !== "admin") fail("You can't remove your own admin access.");
  const { error } = await supabase.from("profiles").update({ role }).eq("id", userId);
  if (error) fail(error.message);
  revalidatePath("/admin/users");
}
