import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { db, isUuid, row } from "@/lib/db";
import { loadReceiptFile, readError, readReceipt, readerConfigured } from "@/lib/receipts";
import type { Receipt } from "@/lib/constants";
import { today } from "@/lib/format";

export const maxDuration = 60;

const round = (n: number | null) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const validDate = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null);

// Has Claude read the receipt and replaces its line items with what it found.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  if (viewer?.profile.role !== "admin") return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const receipt = await row<Receipt>("select * from receipts where id = $1", [id]);
  if (!receipt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!readerConfigured()) {
    await db().query("update receipts set status = 'failed', error = $2 where id = $1", [id, "Receipt reading isn't set up yet. Enter the items by hand."]);
    return NextResponse.json({ error: "Receipt reading isn't set up yet. Enter the items by hand." }, { status: 503 });
  }

  await db().query("update receipts set status = 'reading', error = null where id = $1", [id]);
  try {
    const file = await loadReceiptFile(receipt.file_key);
    const r = await readReceipt(file.bytes, receipt.file_type);
    if (!r.is_receipt) throw new Error("That doesn't look like a receipt. Enter the items by hand if it is one.");

    const spentOn = validDate(r.purchased_on) ?? today();
    const who = `Claude (uploaded by ${receipt.uploaded_by ?? "someone"})`;
    const client = await db().connect();
    try {
      await client.query("begin");
      await client.query("delete from job_expenses where receipt_id = $1", [id]);
      for (const it of r.items) {
        const amount = round(it.amount);
        if (amount == null || amount === 0) continue;
        await client.query(
          `insert into job_expenses (job_id, receipt_id, spent_on, category, description, quantity, unit_price, amount, added_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [receipt.job_id, id, spentOn, it.category, it.description.slice(0, 300), it.quantity, round(it.unit_price), amount, who],
        );
      }
      await client.query(
        `update receipts set status = 'read', vendor = $2, purchased_on = $3, subtotal = $4, tax = $5, total = $6,
           ai_note = $7, error = null, read_at = now() where id = $1`,
        [id, r.vendor?.slice(0, 120) ?? null, validDate(r.purchased_on), round(r.subtotal), round(r.tax), round(r.total), r.note?.slice(0, 500) ?? null],
      );
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
    revalidatePath(`/admin/jobs/${receipt.job_id}`, "layout");
    return NextResponse.json({ ok: true, vendor: r.vendor, total: round(r.total), items: r.items.length });
  } catch (e) {
    console.error("receipt read failed", e);
    const message = readError(e);
    await db().query("update receipts set status = 'failed', error = $2 where id = $1", [id, message]);
    revalidatePath(`/admin/jobs/${receipt.job_id}`, "layout");
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
