"use client";
import { useTransition } from "react";
import { syncAdsNow } from "../actions";

export default function SyncButton() {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-line btn-sm" disabled={pending} onClick={() => start(() => syncAdsNow())}>
      {pending ? "Syncing…" : "Sync now"}
    </button>
  );
}
