import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { rows } from "@/lib/db";
import { norm, type RecordRow } from "@/lib/admin-search";
import { label } from "@/lib/constants";

// Every contact and job in one small list, so the search box can match them as you type
// without asking the server on each key.
export async function GET() {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role !== "admin") return new NextResponse("Not allowed", { status: 403 });
  const [contacts, jobs] = await Promise.all([
    rows<{ id: string; name: string; phone: string | null; email: string | null; city: string | null; address: string | null; project: string | null; status: string }>(
      "select id, name, phone, email, city, address, project, status from contacts order by created_at desc limit 5000"),
    rows<{ id: string; title: string; address: string | null; status: string; project_type: string | null; contact: string | null; phone: string | null }>(
      `select j.id, j.title, j.address, j.status, j.project_type, c.name as contact, c.phone
         from jobs j left join contacts c on c.id = j.contact_id order by j.created_at desc limit 5000`),
  ]);
  const data: RecordRow[] = [
    ...contacts.map((c) => ({
      t: "c" as const, id: c.id, name: c.name,
      sub: ["Contact", c.phone, c.city || c.project, label(c.status)].filter(Boolean).join(" · "),
      find: norm([c.name, c.email, c.city, c.address, c.project].filter(Boolean).join(" ")),
      phone: (c.phone ?? "").replace(/\D/g, ""),
    })),
    ...jobs.map((j) => ({
      t: "j" as const, id: j.id, name: j.title,
      sub: ["Job", j.contact, j.address, label(j.status)].filter(Boolean).join(" · "),
      find: norm([j.title, j.contact, j.address, j.project_type].filter(Boolean).join(" ")),
      phone: (j.phone ?? "").replace(/\D/g, ""),
    })),
  ];
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
