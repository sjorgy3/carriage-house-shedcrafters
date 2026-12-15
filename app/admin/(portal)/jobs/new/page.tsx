import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { rows } from "@/lib/db";
import { createJob } from "../../../actions";
import JobFields from "../../../components/JobFields";
import { calendarConfigured } from "@/lib/calendar";
import type { Contact } from "@/lib/constants";

export const metadata = { title: "New job" };

export default async function NewJob({ searchParams }: { searchParams: Promise<{ contact?: string }> }) {
  const { contact } = await searchParams;
  await requireAdmin();
  const contacts = await rows<Pick<Contact, "id" | "name" | "address" | "city" | "project">>(
    "select id, name, address, city, project from contacts order by name");
  const c = contacts.find((x) => x.id === contact);

  return (
    <div className="stack-lg">
      <Link href="/admin/jobs" className="link">← Jobs</Link>
      <h1>New job</h1>
      <form action={createJob} className="card stack">
        <JobFields
          contacts={contacts}
          j={c ? { contact_id: c.id, title: `${c.name} ${c.project || ""}`.trim(), project_type: c.project, address: c.address || c.city } : undefined}
        />
        <p className="muted small">{calendarConfigured() ? "Jobs with a start date are added to Google Calendar automatically." : "Google Calendar isn't connected yet, so this job won't appear on the calendar."}</p>
        <div><button className="btn btn-copper">Create job</button></div>
      </form>
    </div>
  );
}
