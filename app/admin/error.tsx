"use client";
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="page stack">
      <h1>Something went wrong</h1>
      <p className="error">{error.message || "Please try again."}</p>
      <div><button className="btn btn-line" onClick={reset}>Try again</button></div>
    </main>
  );
}
