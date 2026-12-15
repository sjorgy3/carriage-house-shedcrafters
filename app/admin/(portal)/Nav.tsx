"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/admin", "Dashboard"],
  ["/admin/leads", "Leads"],
  ["/admin/contacts", "Contacts"],
  ["/admin/jobs", "Job tracker"],
  ["/admin/calendar", "Calendar"],
  ["/admin/marketing", "Marketing"],
  ["/admin/users", "Users"],
] as const;

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="tabs">
      {LINKS.map(([href, text]) => {
        const on = href === "/admin" ? path === "/admin" : path.startsWith(href);
        return <Link key={href} href={href} className={on ? "on" : ""}>{text}</Link>;
      })}
    </nav>
  );
}
