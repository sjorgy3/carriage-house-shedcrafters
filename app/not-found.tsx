import Link from "next/link";
export default function NotFound() {
  return (
    <main className="auth"><div className="auth-card stack"><h1>Not found</h1><p className="muted">That page doesn&apos;t exist.</p><Link href="/admin" className="link">Back to the dashboard</Link></div></main>
  );
}
