import { requireAdmin, type Profile } from "@/lib/auth";
import { rows } from "@/lib/db";
import { stamp } from "@/lib/format";
import { removePasskey, setRole } from "../../actions";
import { listPasskeys } from "@/lib/passkeys";
import PasskeyPrompt from "../../components/PasskeyPrompt";
import ConfirmButton from "../../components/ConfirmButton";

export const metadata = { title: "Users" };

export default async function Users() {
  const { profile: me } = await requireAdmin();
  const users = await rows<Profile & { created_at: string }>("select id, email, full_name, role, created_at from profiles order by created_at");
  const passkeys = await listPasskeys(me.id);
  const pending = users.filter((u) => u.role !== "admin");
  const admins = users.filter((u) => u.role === "admin");

  return (
    <div className="stack-lg">
      <h1>Users</h1>
      <p className="muted">Anyone can create an account at <b>/admin/login</b>. They can&apos;t see anything until an admin approves them here.</p>

      <section id="passkeys" className="card stack">
        <h2>Your Face ID and fingerprint sign-in</h2>
        <ul className="list">
          {passkeys.map((k) => (
            <li key={k.id}>
              <span><b>{k.device}</b> <span className="muted">turned on {stamp(k.created_at)}{k.last_used_at ? ` · last used ${stamp(k.last_used_at)}` : ""}</span></span>
              <form action={removePasskey.bind(null, k.id)}>
                <ConfirmButton className="btn btn-line" message={`Remove this ${k.device}? Anyone signed in with it will be signed out.`}>Remove</ConfirmButton>
              </form>
            </li>
          ))}
          {!passkeys.length && <li className="muted">Not turned on yet.</li>}
        </ul>
        <PasskeyPrompt always />
        <p className="muted small">Lost a phone? Remove it here. Your face and fingerprint never leave your device.</p>
      </section>

      <section id="waiting" className="card">
        <h2>Waiting for approval ({pending.length})</h2>
        <ul className="list">
          {pending.map((u) => (
            <li key={u.id}>
              <span><b>{u.full_name || u.email}</b> <span className="muted">{u.email} · signed up {stamp(u.created_at)}</span></span>
              <form action={setRole.bind(null, u.id, "admin")}><button className="btn btn-copper">Make admin</button></form>
            </li>
          ))}
          {!pending.length && <li className="muted">Nobody is waiting.</li>}
        </ul>
      </section>

      <section id="admins" className="card">
        <h2>Admins ({admins.length})</h2>
        <ul className="list">
          {admins.map((u) => (
            <li key={u.id}>
              <span><b>{u.full_name || u.email}</b> <span className="muted">{u.email}{u.id === me.id ? " · you" : ""}</span></span>
              {u.id !== me.id && (
                <form action={setRole.bind(null, u.id, "pending")}>
                  <ConfirmButton className="btn btn-line" message={`Remove admin access for ${u.email}?`}>Remove access</ConfirmButton>
                </form>
              )}
            </li>
          ))}
        </ul>
        <p className="muted small">People listed in the ADMIN_EMAILS setting are made admins automatically when they sign in with a verified email.</p>
      </section>
    </div>
  );
}
