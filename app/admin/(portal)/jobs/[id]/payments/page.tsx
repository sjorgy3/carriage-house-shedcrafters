import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isUuid, rows } from "@/lib/db";
import { day, money, sum, today } from "@/lib/format";
import { PAYMENT_METHODS, label, type Payment } from "@/lib/constants";
import { addPayment, deletePayment } from "../../../../actions";
import ConfirmButton from "../../../../components/ConfirmButton";

export const metadata = { title: "Payments" };

export default async function JobPayments({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  if (!isUuid(id)) notFound();
  const pay = await rows<Payment>("select * from job_payments where job_id = $1 order by paid_on desc, created_at desc", [id]);

  return (
    <section className="card stack">
      <div className="card-head"><h2>Payments received</h2><b>{money(sum(pay))}</b></div>
      <form action={addPayment.bind(null, id)} className="inline-form">
        <input name="paid_on" type="date" defaultValue={today()} aria-label="Date" />
        <select name="method" aria-label="Method">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select>
        <input name="note" placeholder="Deposit, final…" aria-label="Note" />
        <input name="amount" inputMode="decimal" placeholder="$ Amount" required aria-label="Amount" />
        <button className="btn btn-copper">Add</button>
      </form>
      <ul className="list money-list">
        {pay.map((p) => (
          <li key={p.id}>
            <span><b>{money(p.amount)}</b> <span className="muted">{label(p.method)}{p.note ? ` · ${p.note}` : ""} · {day(p.paid_on)}</span></span>
            <form action={deletePayment.bind(null, id, p.id)}><ConfirmButton className="x" message="Delete this payment?">×</ConfirmButton></form>
          </li>
        ))}
        {!pay.length && <li className="muted">No payments yet.</li>}
      </ul>
    </section>
  );
}
