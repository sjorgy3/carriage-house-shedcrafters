import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CONTACT_STATUSES } from "@/lib/constants";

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
  const supabase = await createClient();
  let q = supabase.from("contacts").select(COLS.join(",")).order("created_at", { ascending: false });
  const status = sp.get("status");
  if (status && (CONTACT_STATUSES as readonly string[]).includes(status)) q = q.eq("status", status);
  if (sp.get("optin") === "yes") q = q.eq("opted_in", true);
  if (sp.get("optin") === "no") q = q.eq("opted_in", false);
  const { data, error } = await q;
  if (error) return new NextResponse(error.message, { status: 500 });
  const rows = (data || []) as unknown as Record<string, unknown>[];
  const csv = [COLS.join(","), ...rows.map((r) => COLS.map((k) => cell(r[k])).join(","))].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contacts-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
