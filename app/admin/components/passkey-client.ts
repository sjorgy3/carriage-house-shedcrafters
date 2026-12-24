import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { useEffect, useState } from "react";

const USED = "ch_passkey"; // this browser has signed in with, or set up, a passkey
export const passkeyUsed = () => localStorage.getItem(USED) === "1";
const markUsed = () => localStorage.setItem(USED, "1");

/** What people call it on this device. Null until we know the browser can do it. */
export function usePasskeyName() {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!browserSupportsWebAuthn()) return;
    const ua = navigator.userAgent;
    setName(/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "Face ID" : /Macintosh/.test(ua) ? "Touch ID" : /Windows/.test(ua) ? "Windows Hello" : "your fingerprint");
  }, []);
  return name;
}

async function post(url: string, body?: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "Please refresh the page and try again.");
  return data;
}
const cancelled = (e: unknown) => e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError");

/** Returns an error to show, "" if the person cancelled, or null if it worked. */
export async function signInWithPasskey(): Promise<string | null> {
  try {
    const optionsJSON = await post("/admin/auth/passkey/options");
    await post("/admin/auth/passkey/verify", await startAuthentication({ optionsJSON }));
    markUsed();
    return null;
  } catch (e) {
    return cancelled(e) ? "" : e instanceof Error ? e.message : "That didn't work.";
  }
}

export async function turnOnPasskey(): Promise<string | null> {
  try {
    const optionsJSON = await post("/admin/api/passkeys/options");
    await post("/admin/api/passkeys", await startRegistration({ optionsJSON }));
  } catch (e) {
    const already = e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED";
    if (!already) return cancelled(e) ? "" : e instanceof Error ? e.message : "That didn't work.";
  }
  markUsed();
  return null;
}
