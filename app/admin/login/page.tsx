import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  expired: "That sign-in link expired. Please try again.",
  signin: "We couldn't finish signing you in. Please try again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth">
      <div className="auth-card stack">
        <a href="/" className="brand"><span className="serif">Carriage House</span><small>ShedCrafters · Admin</small></a>
        <h1>Sign in</h1>
        <p className="muted">Customer, job and money records for Carriage House ShedCrafters.</p>
        {error && <p className="error">{ERRORS[error] || ERRORS.signin}</p>}
        <a className="btn btn-copper" href="/admin/auth/login">Sign in</a>
        <a className="btn btn-line" href="/admin/auth/login?signup=1">Create an account</a>
        <p className="muted small">New accounts can see the dashboard once an admin approves them. Forgot your password? Use &ldquo;Forgot your password?&rdquo; on the sign-in page.</p>
      </div>
    </main>
  );
}
