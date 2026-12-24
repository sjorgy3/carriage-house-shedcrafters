"use client";
import { useEffect, useState } from "react";
import { passkeyUsed, signInWithPasskey, usePasskeyName } from "./passkey-client";

/** The sign-in buttons. The passkey comes first once this device has used one. */
export default function PasskeyLogin({ children }: { children: React.ReactNode }) {
  const name = usePasskeyName();
  const [first, setFirst] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => setFirst(passkeyUsed()), []);

  async function go() {
    setBusy(true); setNote("");
    const error = await signInWithPasskey();
    if (error === null) return location.assign("/admin");
    setBusy(false);
    setNote(error || `Nothing happened? If you haven't turned on ${name} yet, sign in another way first and we'll offer it.`);
  }
  const button = name && (
    <button type="button" className={`btn btn-big ${first ? "btn-copper" : "btn-line"}`} onClick={go} disabled={busy}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5v3.2h-1M9 15.2c1.7 1.4 4.3 1.4 6 0" /></svg>
      {busy ? "One moment…" : `Sign in with ${name}`}
    </button>
  );
  return (
    <div className={`stack ${first ? "passkey-first" : ""}`}>
      {first && button}
      {children}
      {!first && button}
      {note && <p className="notice" role="status">{note}</p>}
    </div>
  );
}
