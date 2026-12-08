import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { rows } from "@/lib/db";
import { contactFilter } from "@/lib/contacts";

const COLS = ["name", "phone", "email", "city", "address", "project", "details", "timeline", "status", "source", "opted_in", "opted_in_at", "created_at", "notes"] as const;

function cell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role !== "admin") return new NextResponse("Not allowed", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const f = contactFilter({ q: sp.get("q"), status: sp.get("status"), optin: sp.get("optin") });
  const data = await rows<Record<string, unknown>>(`select ${COLS.join(", ")} from contacts ${f.sql} order by created_at desc`, f.params);
  const csv = [COLS.join(","), ...data.map((r) => COLS.map((k) => cell(r[k])).join(","))].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contacts-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
