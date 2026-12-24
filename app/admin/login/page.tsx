import type { Metadata } from "next";
import { googleLoginReady } from "@/lib/google-login";
import PasskeyLogin from "../components/PasskeyLogin";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic"; // whether Google is set up is a server setting

const ERRORS: Record<string, string> = {
  expired: "That sign-in link expired. Please try again.",
  signin: "We couldn't finish signing you in. Please try again.",
  google: "Google sign-in isn't set up yet. Use your email instead.",
  cancelled: "Google sign-in was cancelled.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const google = googleLoginReady();
  return (
    <main className="auth">
      <div className="auth-card stack">
        <a href="/" className="brand"><span className="serif">Carriage House</span><small>ShedCrafters · Admin</small></a>
        <h1>Sign in</h1>
        {error && <p className="error">{ERRORS[error] || ERRORS.signin}</p>}
        <PasskeyLogin>
          {google && (
            <a className="btn btn-line btn-big" href="/admin/auth/google">
              <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" /><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" /></svg>
              Continue with Google
            </a>
          )}
          <a className={`btn btn-big ${google ? "btn-line" : "btn-copper"}`} href="/admin/auth/login">Sign in with email</a>
        </PasskeyLogin>
        <p className="muted small">New here? {google ? "Continue with Google" : <a className="link" href="/admin/auth/login?signup=1">Create an account</a>}{google && <> or <a className="link" href="/admin/auth/login?signup=1">create an account</a></>}. An admin approves you before you can see anything.</p>
      </div>
    </main>
  );
}
