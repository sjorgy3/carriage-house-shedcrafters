import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import Nav from "./Nav";
import StaffMark from "../components/StaffMark";
import SearchBar from "../components/SearchBar";
import PasskeyPrompt from "../components/PasskeyPrompt";

export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/admin/login");
  const { profile } = viewer;

  const signOutForm = (
    <form action="/admin/auth/logout" method="post"><button className="link">Sign out</button></form>
  );

  if (profile.role !== "admin") {
    return (
      <main className="auth">
        <div className="auth-card stack">
          <Link href="/" className="brand"><span className="serif">Carriage House</span><small>ShedCrafters · Admin</small></Link>
          <h1>Waiting for approval</h1>
          <p>You&apos;re signed in as <b>{profile.email}</b>. An admin needs to approve your account before you can see customer and job info.</p>
          <p className="muted small">Already approved? Refresh this page.</p>
          {signOutForm}
        </div>
      </main>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/admin" className="brand"><span className="serif">Carriage House</span><small>Admin</small></Link>
        <Nav />
        <SearchBar />
        <div className="who">
          <span className="muted small">{profile.full_name || profile.email}</span>
          {signOutForm}
        </div>
      </header>
      <StaffMark />
      <main className="page"><PasskeyPrompt />{children}</main>
    </div>
  );
}
