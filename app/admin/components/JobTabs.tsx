"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function JobTabs({ jobId, counts }: { jobId: string; counts: { expenses: number; payments: number } }) {
  const path = usePathname();
  const base = `/admin/jobs/${jobId}`;
  const tabs = [
    [base, "Overview", null],
    [`${base}/expenses`, "Expenses", counts.expenses],
    [`${base}/payments`, "Payments", counts.payments],
  ] as const;
  return (
    <nav className="subtabs">
      {tabs.map(([href, text, n]) => (
        <Link key={href} href={href} className={path === href ? "on" : ""} scroll={false}>
          {text}{n ? <span className="n">{n}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
