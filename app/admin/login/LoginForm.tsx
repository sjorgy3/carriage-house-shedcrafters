"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";

type Mode = "signin" | "signup" | "reset" | "newpass";

export default function LoginForm() {
  const [mode, setMode] = useState<Mode>("signin");
  useEffect(() => {
    if (new URLSearchParams(location.search).get("mode") === "newpass") setMode("newpass");
  }, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim();
    const password = String(f.get("password") || "");
    const supabase = createClient();
    const callback = `${location.origin}/admin/auth/callback`;
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        location.href = "/admin";
        return;
      }
      if (mode === "signup") {
        if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: callback, data: { full_name: String(f.get("name") || "").trim() } },
        });
        if (error) throw error;
        if (data.session) { location.href = "/admin"; return; }
        setMsg({ ok: true, text: "Check your email for a link to confirm your account, then sign in." });
      }
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${callback}?next=${encodeURIComponent("/admin/login?mode=newpass")}` });
        if (error) throw error;
        setMsg({ ok: true, text: "If that email has an account, a reset link is on its way." });
      }
      if (mode === "newpass") {
        if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        location.href = "/admin";
        return;
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Something went wrong." });
    }
    setBusy(false);
  }

  const titles: Record<Mode, string> = { signin: "Sign in", signup: "Create your account", reset: "Reset your password", newpass: "Choose a new password" };

  return (
    <form onSubmit={submit} className="stack">
      <h1>{titles[mode]}</h1>
      {mode === "signup" && <label>Your name<input name="name" autoComplete="name" required /></label>}
      {mode !== "newpass" && <label>Email<input name="email" type="email" autoComplete="email" required /></label>}
      {mode !== "reset" && (
        <label>Password
          <input name="password" type="password" required minLength={mode === "signin" ? 1 : 8}
            autoComplete={mode === "signin" ? "current-password" : "new-password"} />
        </label>
      )}
      {msg && <p className={msg.ok ? "notice" : "error"}>{msg.text}</p>}
      <button className="btn btn-copper" disabled={busy}>{busy ? "Please wait…" : titles[mode]}</button>
      <div className="auth-links">
        {mode !== "signin" && <button type="button" className="link" onClick={() => { setMode("signin"); setMsg(null); }}>Have an account? Sign in</button>}
        {mode === "signin" && <button type="button" className="link" onClick={() => { setMode("signup"); setMsg(null); }}>New here? Create an account</button>}
        {mode === "signin" && <button type="button" className="link" onClick={() => { setMode("reset"); setMsg(null); }}>Forgot password?</button>}
      </div>
      {mode === "signup" && <p className="muted small">New accounts can see the dashboard once an admin approves them.</p>}
    </form>
  );
}
