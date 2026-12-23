const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (n: number | string | null | undefined) => usd.format(Number(n || 0));

export function day(d: string | null | undefined) {
  if (!d) return "";
  const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function stamp(d: string | null | undefined) {
  if (!d) return "";
  return new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Denver" });
}

export const sum = (rows: { amount: number | string }[] | null | undefined) =>
  (rows || []).reduce((t, r) => t + Number(r.amount || 0), 0);

export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });

/** "just now", "5 min ago", "3 hr ago", "2 days ago", then a date. */
export function ago(d: string | null | undefined) {
  if (!d) return "";
  const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  if (days < 14) return `${days} day${days === 1 ? "" : "s"} ago`;
  return day(d);
}

export const hoursSince = (d: string | null | undefined) => (d ? (Date.now() - new Date(d).getTime()) / 3.6e6 : 0);

/** Opens a text to this person already started with "Hey Larry! ". The "?&" form works on both iPhone and Android. */
export function textLink(digits: string, name: string | null | undefined) {
  const first = (name || "").trim().split(/\s+/)[0];
  const hey = first ? `Hey ${first[0].toUpperCase()}${first.slice(1)}! ` : "Hey! ";
  return `sms:${digits}?&body=${encodeURIComponent(hey)}`;
}
