"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Upload = { key: string; name: string; state: "shrinking" | "uploading" | "reading" | "done" | "failed"; message?: string };

const MAX_EDGE = 2576; // the most detail Claude can use from an image
const MAX_BYTES = 4.5 * 1024 * 1024;

/** Turns any photo the phone can show (HEIC included) into a JPEG no larger than Claude needs. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === "application/pdf") return file;
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    source = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("This photo couldn't be opened"));
      img.src = url;
    }).finally(() => URL.revokeObjectURL(url));
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("This photo is too big");
}

export default function ReceiptUploader({ jobId, ready }: { jobId: string; ready: boolean }) {
  const router = useRouter();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const busy = uploads.some((u) => !["done", "failed"].includes(u.state));
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);

  const set = (key: string, patch: Partial<Upload>) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    const batch = Array.from(files).map((f, i) => ({ file: f, key: `${Date.now()}-${i}` }));
    setUploads((list) => [...batch.map(({ file, key }) => ({ key, name: file.name || "Photo", state: "shrinking" as const })), ...list]);

    for (const { file, key } of batch) {
      try {
        const blob = await shrink(file);
        if (blob.size > MAX_BYTES) throw new Error("That file is too big (4.5 MB max)");
        set(key, { state: "uploading" });
        const form = new FormData();
        form.set("job_id", jobId);
        form.set("file", blob, blob === file ? file.name : `${(file.name || "receipt").replace(/\.\w+$/, "")}.jpg`);
        const up = await fetch("/admin/api/receipts", { method: "POST", body: form });
        const upBody = await up.json().catch(() => ({}));
        if (!up.ok) throw new Error(upBody.error || "Upload failed");

        if (!ready) {
          set(key, { state: "done", message: "Saved. Add the items by hand below." });
          continue;
        }
        set(key, { state: "reading" });
        router.refresh();
        const rd = await fetch(`/admin/api/receipts/${upBody.id}/read`, { method: "POST" });
        const rdBody = await rd.json().catch(() => ({}));
        if (!rd.ok) throw new Error(rdBody.error || "Couldn't read it. The photo is saved, so you can add the items by hand.");
        const total = typeof rdBody.total === "number" ? ` · $${rdBody.total.toFixed(2)}` : "";
        set(key, { state: "done", message: `${rdBody.vendor || "Receipt"}${total} · ${rdBody.items} item${rdBody.items === 1 ? "" : "s"}` });
      } catch (e) {
        set(key, { state: "failed", message: e instanceof Error ? e.message : "Something went wrong" });
      }
      router.refresh();
    }
    if (camera.current) camera.current.value = "";
    if (library.current) library.current.value = "";
  }

  const label: Record<Upload["state"], string> = {
    shrinking: "Getting the photo ready…",
    uploading: "Uploading…",
    reading: "Claude is reading the receipt…",
    done: "Done",
    failed: "Didn't work",
  };

  return (
    <div className="uploader">
      <div className="upload-buttons">
        <label className={`btn btn-copper btn-big ${busy ? "is-busy" : ""}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          Take a photo
          <input ref={camera} type="file" accept="image/*" capture="environment" onChange={(e) => handle(e.target.files)} hidden />
        </label>
        <label className={`btn btn-line btn-big ${busy ? "is-busy" : ""}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
          Choose from Photos
          <input ref={library} type="file" accept="image/*,application/pdf" multiple onChange={(e) => handle(e.target.files)} hidden />
        </label>
      </div>
      <p className="muted small">
        {ready
          ? "Snap the whole receipt, flat and in good light. Claude lists every item and adds it to this job. You can pick several photos at once, or a PDF receipt from email."
          : "Receipt reading isn't switched on yet, so photos are saved and you add the items by hand."}
      </p>
      {uploads.length > 0 && (
        <ul className="upload-list" aria-live="polite">
          {uploads.map((u) => (
            <li key={u.key} className={u.state}>
              {!["done", "failed"].includes(u.state) && <span className="spinner" aria-hidden="true" />}
              {u.state === "done" && <span className="ok" aria-hidden="true">✓</span>}
              {u.state === "failed" && <span className="bad" aria-hidden="true">!</span>}
              <span><b>{label[u.state]}</b>{u.message ? ` ${u.message}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
