import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isUuid, rows } from "@/lib/db";
import { ago, day, money, sum, today } from "@/lib/format";
import { EXPENSE_CATEGORIES, label, type Expense, type Receipt } from "@/lib/constants";
import { readerConfigured, storageConfigured } from "@/lib/receipts";
import { addExpense, deleteExpense, deleteReceipt, updateExpense } from "../../../../actions";
import ConfirmButton from "../../../../components/ConfirmButton";
import ReceiptUploader from "../../../../components/ReceiptUploader";
import RereadButton from "../../../../components/RereadButton";
import { AutoSubmitSelect } from "../../../../components/AutoSubmit";

export const metadata = { title: "Expenses" };

function Line({ jobId, e }: { jobId: string; e: Expense }) {
  const qty = e.quantity && e.quantity !== 1 ? `${Number(e.quantity)} × ${e.unit_price != null ? money(e.unit_price) : ""}` : "";
  return (
    <li className="line">
      <div className="line-main">
        <span className="line-desc">
          {e.description || label(e.category)}
          {qty && <span className="muted small qty">{qty}</span>}
        </span>
        <b className={`line-amt ${e.amount < 0 ? "neg" : ""}`}>{money(e.amount)}</b>
      </div>
      <div className="line-sub">
        <form action={updateExpense.bind(null, jobId, e.id)}>
          <AutoSubmitSelect name="category" defaultValue={e.category} aria-label="Category" className="cat-select">
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}
          </AutoSubmitSelect>
        </form>
        {!e.receipt_id && <span className="muted small">{day(e.spent_on)}</span>}
        <details className="line-edit">
          <summary className="link small">Edit</summary>
          <form action={updateExpense.bind(null, jobId, e.id)} className="edit-form">
            <input name="description" defaultValue={e.description ?? ""} aria-label="Description" />
            <input name="amount" inputMode="decimal" defaultValue={e.amount} aria-label="Amount" />
            <button className="btn btn-copper btn-sm">Save</button>
          </form>
        </details>
        <form action={deleteExpense.bind(null, jobId, e.id)} className="line-del">
          <ConfirmButton className="x" message="Remove this line?">×</ConfirmButton>
        </form>
      </div>
    </li>
  );
}

function AddLine({ jobId, receiptId, date }: { jobId: string; receiptId?: string; date: string }) {
  return (
    <form action={addExpense.bind(null, jobId)} className="inline-form add-line">
      {receiptId && <input type="hidden" name="receipt_id" value={receiptId} />}
      <input name="spent_on" type="date" defaultValue={date} aria-label="Date" />
      <select name="category" aria-label="Category">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select>
      <input name="description" placeholder="What for" aria-label="Description" />
      <input name="amount" inputMode="decimal" placeholder="$ Amount" required aria-label="Amount" />
      <button className="btn btn-copper">Add</button>
    </form>
  );
}

export default async function JobExpenses({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  if (!isUuid(id)) notFound();
  const [receipts, lines] = await Promise.all([
    rows<Receipt>("select * from receipts where job_id = $1 order by coalesce(purchased_on, created_at::date) desc, created_at desc", [id]),
    rows<Expense>("select * from job_expenses where job_id = $1 order by created_at", [id]),
  ]);

  const total = sum(lines);
  const byCategory = EXPENSE_CATEGORIES.map((c) => [c, sum(lines.filter((e) => e.category === c))] as const).filter(([, v]) => v !== 0);
  const loose = lines.filter((e) => !e.receipt_id).sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  const canUpload = storageConfigured();

  return (
    <>
      <section className="card stack">
        <h2>Add a receipt</h2>
        {canUpload ? <ReceiptUploader jobId={id} ready={readerConfigured()} /> : <p className="muted">Receipt uploads aren&apos;t set up on this server. Add expenses by hand below.</p>}
      </section>

      <section className="card stack">
        <div className="card-head"><h2>Spent on this job</h2><b className="big-total">{money(total)}</b></div>
        {byCategory.length > 0 ? (
          <div className="cat-bars">
            {byCategory.sort((a, b) => b[1] - a[1]).map(([c, v]) => (
              <div key={c} className="cat-bar">
                <span>{label(c)}</span>
                <span className="bar"><i style={{ width: `${total > 0 ? Math.max(2, Math.round((Math.max(0, v) / total) * 100)) : 0}%` }} /></span>
                <b>{money(v)}</b>
              </div>
            ))}
          </div>
        ) : <p className="muted">Nothing yet. Add a receipt above or an expense below.</p>}
      </section>

      {receipts.map((r) => {
        const items = lines.filter((e) => e.receipt_id === r.id);
        const itemsTotal = sum(items);
        const off = r.status === "read" && r.total != null && Math.abs(itemsTotal - r.total) >= 0.01;
        const isImage = r.file_type.startsWith("image/");
        const fileUrl = `/admin/api/receipts/${r.id}/file`;
        return (
          <section key={r.id} className="card receipt">
            <div className="receipt-head">
              <a href={fileUrl} target="_blank" rel="noopener" className="thumb" aria-label="Open the receipt">
                {isImage ? <img src={fileUrl} alt="" loading="lazy" /> : <span>PDF</span>}
              </a>
              <div className="receipt-info">
                <b>{r.vendor || (r.status === "read" ? "Receipt" : r.file_name || "Receipt")}</b>
                <span className="muted small">
                  {[r.purchased_on && day(r.purchased_on), `added ${ago(r.created_at)}${r.uploaded_by ? ` by ${r.uploaded_by.split(/\s+/)[0]}` : ""}`].filter(Boolean).join(" · ")}
                </span>
                {r.status === "read" && (
                  <span className="small">
                    {r.total != null ? <>Total <b>{money(r.total)}</b></> : null}
                    {r.tax != null ? <span className="muted"> · tax {money(r.tax)}</span> : null}
                    <span className="muted"> · {items.length} item{items.length === 1 ? "" : "s"}</span>
                  </span>
                )}
                {(r.status === "uploaded" || r.status === "reading") && <span className="small warn">Reading… refresh in a moment.</span>}
                {r.status === "failed" && <span className="small neg">{r.error || "Couldn't read it."}</span>}
              </div>
              <b className="receipt-sum">{money(itemsTotal)}</b>
            </div>

            {off && <p className="warn-box small">The items add up to {money(itemsTotal)}, but the receipt says {money(r.total)}. Check the photo and fix or add a line.</p>}
            {r.ai_note && <p className="notice small">{r.ai_note}</p>}

            {items.length > 0 && <ul className="lines">{items.map((e) => <Line key={e.id} jobId={id} e={e} />)}</ul>}

            <div className="receipt-actions">
              <details>
                <summary className="link small">+ Add a missed item</summary>
                <AddLine jobId={id} receiptId={r.id} date={r.purchased_on || today()} />
              </details>
              <span className="spacer" />
              {readerConfigured() && <RereadButton receiptId={r.id} label={r.status === "read" ? "Read again" : "Read it"} />}
              <form action={deleteReceipt.bind(null, id, r.id)}>
                <ConfirmButton className="btn btn-sm cross" message="Delete this receipt and its items?">Delete</ConfirmButton>
              </form>
            </div>
          </section>
        );
      })}

      <section className="card stack">
        <div className="card-head"><h2>Expenses without a receipt</h2><b>{money(sum(loose))}</b></div>
        <p className="muted small">Labor, subcontractors, permits, cash buys. Anything you want on the job without a photo.</p>
        <AddLine jobId={id} date={today()} />
        {loose.length > 0 && <ul className="lines">{loose.map((e) => <Line key={e.id} jobId={id} e={e} />)}</ul>}
      </section>
    </>
  );
}
