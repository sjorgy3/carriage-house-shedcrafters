"use client";
import { useActionState } from "react";
import { saveMetaConnection } from "../actions";

/** Paste a Meta access token and ad account ID. The server checks them with Meta before saving. */
export default function MetaConnect() {
  const [state, action, pending] = useActionState(saveMetaConnection, null);
  return (
    <form action={action} className="stack connect-form">
      <label>Ad account ID<input name="account" defaultValue={state?.account} key={state?.account} placeholder="act_1234567890" required autoComplete="off" /></label>
      <label>Access token<input name="token" type="password" placeholder="EAAB…" required autoComplete="off" /></label>
      {state && <p className="error small">{state.error}</p>}
      <button className="btn btn-copper" disabled={pending}>{pending ? "Checking with Meta…" : "Connect Meta"}</button>
    </form>
  );
}
