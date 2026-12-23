import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "@playwright/test";

// Runs lead-email/Code.gs (a Google Apps Script) with stand-ins for Google's services.
type Mail = { to: string; subject: string; body: string; replyTo: string };
function script({ quota = 90, failTo = "" } = {}) {
  const sent: Mail[] = [], cache = new Map<string, string>();
  const ctx: Record<string, unknown> = {
    console: { error() {} },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t: string) => ({ setMimeType: () => t }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => cache.set(k, v) }) },
    Utilities: { base64EncodeWebSafe: (s: string) => Buffer.from(s).toString("base64url") },
    MailApp: { getRemainingDailyQuota: () => quota, sendEmail: (m: Mail) => { if (m.to === failTo) throw new Error("bounced"); sent.push(m); } },
  };
  runInNewContext(readFileSync("lead-email/Code.gs", "utf8"), ctx);
  const post = (lead: object) => JSON.parse((ctx.doPost as (e: object) => string)({ postData: { contents: JSON.stringify({ name: "Pat Smith", phone: "801-555-0142", ...lead }) } })).success;
  return { sent, post };
}
const OWNER = "carriagehousesheds@gmail.com";

test("a customer who leaves an email gets one reply, after the owner is told", () => {
  const s = script();
  expect(s.post({ email: "pat@example.com" })).toBe(true);
  expect(s.sent.map((m) => m.to)).toEqual([OWNER, "pat@example.com"]);
  expect(s.sent[1]).toMatchObject({ subject: "We got your shed quote request", replyTo: OWNER });
  expect(s.sent[1].body).toMatch(/^Hi Pat,\n[^]*within one business day/);
  s.post({ email: "PAT@example.com" }); // a second request still reaches the owner, without another reply
  expect(s.sent.map((m) => m.to)).toEqual([OWNER, "pat@example.com", OWNER]);
});

test("no reply without a usable email, or when the day's email allowance is nearly gone", () => {
  for (const email of [undefined, "", "nope", "a@example.com,b@example.com"]) {
    const s = script();
    expect(s.post({ email })).toBe(true);
    expect(s.sent.map((m) => m.to)).toEqual([OWNER]);
  }
  const low = script({ quota: 30 });
  low.post({ email: "pat@example.com" });
  expect(low.sent).toHaveLength(1);
});

test("the form can't be used to send someone else's wording, and a failed reply doesn't lose the request", () => {
  const s = script();
  s.post({ name: "evil.example/win now", email: "pat@example.com", message: "Buy this" });
  expect(s.sent[1].body).toMatch(/^Hi,\n/);
  expect(s.sent[1].body).not.toMatch(/evil|Buy this/);
  const f = script({ failTo: "pat@example.com" });
  expect(f.post({ email: "pat@example.com" })).toBe(true);
  expect(f.sent.map((m) => m.to)).toEqual([OWNER]);
});
