"use client";
import { platformAuthenticatorIsAvailable } from "@simplewebauthn/browser";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { passkeyUsed, turnOnPasskey, usePasskeyName } from "./passkey-client";

const LATER = "ch_passkey_later";

/** Offers Face ID / fingerprint sign-in after someone signs in another way. `always` is the button on the Users page. */
export default function PasskeyPrompt({ always = false }: { always?: boolean }) {
  const name = usePasskeyName();
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!always && (passkeyUsed() || Date.now() < Number(localStorage.getItem(LATER) || 0))) return;
    platformAuthenticatorIsAvailable().then(setShow, () => undefined);
  }, [always]);
  if (!show || !name) return null;

  async function go() {
    setBusy(true); setError("");
    const problem = await turnOnPasskey();
    setBusy(false);
    if (problem === null) { setDone(true); router.refresh(); } else setError(problem);
  }
  const later = () => { localStorage.setItem(LATER, String(Date.now() + 14 * 864e5)); setShow(false); };
  const turnOn = <button type="button" className="btn btn-copper" onClick={go} disabled={busy}>{busy ? "One moment…" : `Turn on ${name}`}</button>;

  if (done) return <p className="notice passkey-bar" role="status">Done. Next time, just use {name} to sign in.</p>;
  if (always) return <div className="stack">{error && <p className="error">{error}</p>}<div>{turnOn}</div></div>;
  return (
    <section className="card passkey-bar row-between" aria-label="Faster sign-in">
      <span><b>Sign in with {name} next time?</b> <span className="muted">No password, just one tap.</span>{error && <span className="neg"> {error}</span>}</span>
      <span className="passkey-actions">{turnOn}<button type="button" className="btn btn-line" onClick={later}>Not now</button></span>
    </section>
  );
}
