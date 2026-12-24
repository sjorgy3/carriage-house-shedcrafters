"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ENTRIES, highlight, searchPortal, searchRecords, type Entry, type RecordRow } from "@/lib/admin-search";

// Search everything in the admin portal: pages, sections, numbers, filters, contacts and jobs.
// Matches as you type (no waiting on the server) and jumps straight to the spot on the page.

const FRESH_MS = 60_000;
const KIND_TEXT: Record<Entry["kind"], string> = { page: "Page", section: "Section", number: "Number", filter: "List", action: "Do", contact: "Contact", job: "Job" };
const STARTERS = ENTRIES.filter((e) => e.kind === "page");

/** Scroll to an element once it's on the page, then make it glow briefly */
function reveal(id: string, path: string) {
  const until = Date.now() + 6000;
  const tick = () => {
    const el = location.pathname === path ? document.getElementById(id) : null;
    if (!el) {
      if (Date.now() < until) requestAnimationFrame(tick);
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.remove("search-hit");
    void el.offsetWidth; // restart the glow if it was already showing
    el.classList.add("search-hit");
    setTimeout(() => el.classList.remove("search-hit"), 2600);
  };
  requestAnimationFrame(tick);
}

export default function SearchBar() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const loadedAt = useRef(0);
  const loading = useRef(false);

  const load = useCallback(() => {
    if (loading.current || Date.now() - loadedAt.current < FRESH_MS) return;
    loading.current = true;
    fetch("/admin/search-data", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: RecordRow[] | null) => { if (d) { setRecords(d); loadedAt.current = Date.now(); } })
      .catch(() => {})
      .finally(() => { loading.current = false; });
  }, []);

  // "/" or ⌘K / Ctrl+K jumps into the search box from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, []);

  const groups = useMemo(() => {
    if (!q.trim()) return [{ name: "Go to", items: STARTERS }];
    const portal = searchPortal(q, 7);
    const recs = searchRecords(records, q, 6);
    const people = recs.filter((r) => r.entry.kind === "contact");
    const jobs = recs.filter((r) => r.entry.kind === "job");
    const list = [
      { name: "Go to", top: portal[0]?.score ?? 0, items: portal.map((h) => h.entry) },
      { name: "Contacts", top: people[0]?.score ?? 0, items: people.map((h) => h.entry) },
      { name: "Jobs", top: jobs[0]?.score ?? 0, items: jobs.map((h) => h.entry) },
    ].filter((g) => g.items.length);
    // a strong name match (like a customer's name) goes above weaker page matches
    return list.sort((a, b) => b.top - a.top);
  }, [q, records]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => setActive(0), [q]);
  // have the page ready before Enter is pressed
  useEffect(() => {
    const first = flat[active];
    if (open && first) router.prefetch(first.href.split("#")[0]);
  }, [flat, active, open, router]);

  function go(href: string) {
    const url = new URL(href, location.origin);
    // jumping within the page you're on keeps its filters (like the date range)
    if (url.pathname === location.pathname && !url.search) url.search = location.search;
    const target = url.pathname + url.search + url.hash;
    setOpen(false);
    setQ("");
    input.current?.blur();
    if (url.pathname + url.search === location.pathname + location.search) {
      if (url.hash) {
        history.replaceState(history.state, "", target);
        reveal(url.hash.slice(1), url.pathname);
      }
      return;
    }
    router.push(target, { scroll: !url.hash });
    if (url.hash) reveal(url.hash.slice(1), url.pathname);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, flat.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const pick = flat[active];
      if (pick) go(pick.href);
      else if (q.trim()) go(`/admin/contacts?q=${encodeURIComponent(q.trim())}`);
    } else if (e.key === "Escape") {
      if (q) setQ(""); else { setOpen(false); input.current?.blur(); }
    }
  }

  let i = -1;
  return (
    <div className={`search ${open ? "open" : ""}`} ref={box}>
      <svg className="search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label="Search the admin portal"
        aria-expanded={open}
        aria-controls="search-results"
        aria-activedescendant={open && flat[active] ? `sr-${active}` : undefined}
        aria-autocomplete="list"
        placeholder="Search anything…"
        autoComplete="off"
        spellCheck={false}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => { setOpen(true); load(); }}
        onPointerEnter={load}
        onKeyDown={onKeyDown}
      />
      <kbd className="search-kbd" aria-hidden="true">/</kbd>
      {open && (
        <div className="search-results" id="search-results" role="listbox" aria-label="Search results">
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <div className="search-group">{g.name}</div>
              {g.items.map((e) => {
                i++;
                const n = i;
                return (
                  <a
                    key={`${e.kind}-${e.href}-${e.title}`}
                    id={`sr-${n}`}
                    role="option"
                    aria-selected={n === active}
                    href={e.href}
                    className={n === active ? "on" : ""}
                    onPointerMove={() => setActive(n)}
                    onClick={(ev) => {
                      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; // let new-tab clicks through
                      ev.preventDefault();
                      go(e.href);
                    }}
                  >
                    <span className="search-title">{highlight(e.title, q).map((p, k) => (p.on ? <mark key={k}>{p.text}</mark> : <span key={k}>{p.text}</span>))}</span>
                    <span className="search-where">{e.where}</span>
                    <span className={`search-kind k-${e.kind}`}>{KIND_TEXT[e.kind]}</span>
                  </a>
                );
              })}
            </div>
          ))}
          {q.trim() && !flat.length && (
            <button type="button" className="search-none" onClick={() => go(`/admin/contacts?q=${encodeURIComponent(q.trim())}`)}>
              Nothing matches &ldquo;{q.trim()}&rdquo;. <u>Search contacts for it</u>
            </button>
          )}
          <div className="search-help" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
        </div>
      )}
    </div>
  );
}
