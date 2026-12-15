import { expect, test } from "@playwright/test";
import { idToken, ADMIN } from "../support/auth";
import { q, tag } from "../support/db";

// The private calendar feed the team adds to Google Calendar.

test("only the secret address works, and jobs come through correctly", async ({ request }) => {
  // The calendar page makes the key the first time it's opened
  await request.get("/admin/calendar", { headers: { cookie: `crm_id=${idToken(ADMIN)}` } });
  const [{ value: key }] = await q<{ value: string }>("select value from settings where key = 'calendar_feed_key'");
  const title = `${tag("Smith")}; 10x12, shed`;
  const [job] = await q<{ id: string }>(
    "insert into jobs (title, status, start_date, end_date, address) values ($1, 'scheduled', current_date + 3, current_date + 4, '12 Main St, Bountiful') returning id", [title]);

  expect((await request.get("/api/calendar/wrong-key.ics")).status()).toBe(404);
  const res = await request.get(`/api/calendar/${key}.ics`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/calendar");
  const raw = await res.text();
  // calendar files wrap lines at 75 bytes
  expect(raw.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  const ics = raw.replace(/\r\n /g, ""); // unwrap to check contents
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
  expect(ics).toContain(`UID:job-${job.id}@carriagehousesheds.com`);
  // semicolons and commas must be escaped or calendar apps cut the title off
  expect(ics).toContain(`SUMMARY:${title.replace(/;/g, "\\;").replace(/,/g, "\\,")}`);
  expect(ics).toContain("LOCATION:12 Main St\\, Bountiful");
});
