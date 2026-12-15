import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { insert, isUuid, row } from "@/lib/db";
import { MAX_RECEIPT_BYTES, RECEIPT_TYPES, saveReceiptFile, storageConfigured } from "@/lib/receipts";

// Uploads one receipt file for a job. The phone shrinks photos to JPEG before sending.
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.profile.role !== "admin") return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  if (!storageConfigured()) return NextResponse.json({ error: "Receipt storage isn't set up" }, { status: 503 });

  const form = await req.formData().catch(() => null);
  const jobId = String(form?.get("job_id") ?? "");
  const file = form?.get("file");
  if (!isUuid(jobId) || !(file instanceof File)) return NextResponse.json({ error: "Missing file" }, { status: 400 });
  if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) {
    return NextResponse.json({ error: "Use a photo (JPEG, PNG) or a PDF" }, { status: 415 });
  }
  if (file.size > MAX_RECEIPT_BYTES) return NextResponse.json({ error: "That file is too big (4.5 MB max)" }, { status: 413 });
  if (!(await row("select id from jobs where id = $1", [jobId]))) return NextResponse.json({ error: "Job not found" }, { status: 404 });

  const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
  const key = `jobs/${jobId}/${randomUUID()}.${ext}`;
  await saveReceiptFile(key, new Uint8Array(await file.arrayBuffer()), file.type);
  const created = await insert("receipts", {
    job_id: jobId,
    uploaded_by: viewer.profile.full_name || viewer.profile.email,
    file_key: key,
    file_type: file.type,
    file_name: file.name.slice(0, 200) || null,
  });
  return NextResponse.json({ id: created.id });
}
