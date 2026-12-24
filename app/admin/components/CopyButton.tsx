"use client";
import { useState } from "react";

export default function CopyButton({ text, children = "Copy" }: { text: string; children?: React.ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-line" onClick={async () => {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    }}>{done ? "Copied" : children}</button>
  );
}
