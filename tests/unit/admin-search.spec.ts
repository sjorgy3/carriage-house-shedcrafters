import { expect, test } from "@playwright/test";
import { ENTRIES, highlight, searchPortal, searchRecords, type RecordRow } from "../../lib/admin-search";

const top = (q: string) => searchPortal(q)[0]?.entry;
const titles = (q: string, n = 3) => searchPortal(q).slice(0, n).map((h) => h.entry.title);

test("a few letters already find the right spot", () => {
  expect(titles("cli")).toContain("Click rate");
  expect(titles("click r", 1)).toEqual(["Click rate"]);
  expect(top("click rates")?.href).toBe("/admin/marketing#campaigns");
  expect(top("mark")?.href).toBe("/admin/marketing");
  expect(top("cal")?.href).toBe("/admin/calendar");
});

test("everyday words find the numbers they mean", () => {
  expect(top("bounce rate")?.title).toBe("Left right away");
  expect(top("owed")?.title).toBe("Still owed to you");
  expect(top("profit")?.href).toBe("/admin#profit-year");
  expect(top("ctr")?.title).toBe("Click rate");
  expect(top("where they clicked")?.href).toBe("/admin/marketing#taps");
  expect(top("why people leave")?.href).toBe("/admin/marketing#leaving");
  expect(top("approve")?.href).toBe("/admin/users#waiting");
  expect(top("new job")?.href).toBe("/admin/jobs/new");
  expect(top("scheduled jobs")?.href).toBe("/admin/jobs?status=scheduled");
});

test("one typo is forgiven", () => {
  expect(top("facebok")?.href).toBe("/admin/marketing#connections");
  expect(titles("calender", 1)).toEqual(["Calendar"]);
  expect(top("profti")?.title).toMatch(/Profit/);
});

test("nonsense finds nothing, and every result is a real admin link", () => {
  expect(searchPortal("zzqx")).toEqual([]);
  expect(searchPortal("")).toEqual([]);
  for (const e of ENTRIES) expect(e.href).toMatch(/^\/admin(\/|$|\?|#)/);
});

test("people and jobs match by name, any word, or phone digits", () => {
  const rows: RecordRow[] = [
    { t: "c", id: "1", name: "Dana Whitaker", sub: "Contact", find: "dana whitaker dana@x.com bountiful", phone: "8015551234" },
    { t: "c", id: "2", name: "Sam Dana", sub: "Contact", find: "sam dana layton", phone: "3855550000" },
    { t: "j", id: "3", name: "10x12 shed for Whitaker", sub: "Job", find: "10x12 shed for whitaker dana whitaker", phone: "8015551234" },
  ];
  expect(searchRecords(rows, "dana")[0].entry.title).toBe("Dana Whitaker");
  expect(searchRecords(rows, "whit").map((r) => r.entry.href)).toEqual(expect.arrayContaining(["/admin/contacts/1", "/admin/jobs/3"]));
  expect(searchRecords(rows, "bountiful")[0].entry.href).toBe("/admin/contacts/1");
  expect(searchRecords(rows, "555-0000")[0].entry.href).toBe("/admin/contacts/2");
  expect(searchRecords(rows, "(801) 555")).toHaveLength(2);
  expect(searchRecords(rows, "nobody")).toEqual([]);
});

test("highlights the typed part of the title", () => {
  expect(highlight("Click rate", "click r")).toEqual([{ text: "Click", on: true }, { text: " ", on: false }, { text: "r", on: true }, { text: "ate", on: false }]);
});
