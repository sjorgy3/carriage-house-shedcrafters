import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isUuid, row, rows } from "@/lib/db";
import { type Job } from "@/lib/constants";
import { calendarConfigured } from "@/lib/calendar";
import { deleteJob, resyncJob, updateJob } from "../../../actions";
import JobFields from "../../../components/JobFields";
import ConfirmButton from "../../../components/ConfirmButton";

export const metadata = { title: "Job" };

export default async function JobOverview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ calendar?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  await requireAdmin();
  if (!isUuid(id)) notFound();
  const [job, contacts] = await Promise.all([
    row<Job>("select * from jobs where id = $1", [id]),
    rows<{ id: string; name: string }>("select id, name from contacts order by name"),
  ]);
  if (!job) notFound();

  return (
    <>
      {sp.calendar === "failed" && <p className="error">Saved, but Google Calendar couldn&apos;t be updated. Check the calendar settings, then use “Sync to calendar”.</p>}
      {sp.calendar === "synced" && <p className="notice">Calendar is up to date.</p>}

      <section className="card">
        <h2>Job details</h2>
        <form action={updateJob.bind(null, job.id)} className="stack">
          <JobFields j={job} contacts={contacts} />
          <div><button className="btn btn-copper">Save changes</button></div>
        </form>
      </section>

      {calendarConfigured() && (
        <section className="card row-between">
          <div>
            <b>Google Calendar</b>
            <p className="muted small">{job.calendar_event_id ? "This job is on the calendar." : job.start_date ? "Not on the calendar yet." : "Add a start date to put this job on the calendar."}</p>
          </div>
          <form action={resyncJob.bind(null, job.id)}><button className="btn btn-line">Sync to calendar</button></form>
        </section>
      )}

      <form action={deleteJob.bind(null, job.id)}>
        <ConfirmButton message="Delete this job with its receipts, expenses and payments? This can't be undone.">Delete job</ConfirmButton>
      </form>
    </>
  );
}
