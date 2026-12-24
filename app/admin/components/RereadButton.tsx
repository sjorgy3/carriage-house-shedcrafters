"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Has Claude read a receipt again (replaces its items). */
export default function RereadButton({ receiptId, label = "Read again" }: { receiptId: string; label?: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [msg, setMsg] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn btn-line btn-sm"
        disabled={state === "busy"}
        onClick={async () => {
          if (label === "Read again" && !confirm("Read this receipt again? Its items will be replaced, including any edits.")) return;
          setState("busy");
          const res = await fetch(`/admin/api/receipts/${receiptId}/read`, { method: "POST" });
          const body = await res.json().catch(() => ({}));
          if (res.ok) setState("idle");
          else { setState("error"); setMsg(body.error || "Didn't work"); }
          router.refresh();
        }}
      >
        {state === "busy" ? "Reading…" : label}
      </button>
      {state === "error" && <span className="small neg">{msg}</span>}
    </>
  );
}
