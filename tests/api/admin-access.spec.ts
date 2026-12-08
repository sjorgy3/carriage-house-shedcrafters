import { expect, test } from "@playwright/test";
import { ADMIN, idToken, STRANGER } from "../support/auth";
import { q } from "../support/db";

// The admin portal holds customer names, phone numbers and money. Only approved admins get in.

const PAGES = ["/admin", "/admin/leads", "/admin/contacts", "/admin/jobs", "/admin/calendar", "/admin/marketing", "/admin/users"];

test("signed-out visitors are sent to the sign-in page", async ({ request }) => {
  for (const path of PAGES) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(307);
    expect(res.headers().location, path).toMatch(/\/admin\/login$/);
  }
});

test("a forged or expired token doesn't get in", async ({ request }) => {
  const real = idToken(ADMIN);
  const [h, p] = real.split(".");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  const forged = `${h}.${Buffer.from(JSON.stringify({ ...claims, email: "admin@test.local", sub: "attacker" })).toString("base64url")}.${real.split(".")[2]}`;
  for (const token of [forged, "not.a.token", real.slice(0, -4) + "AAAA"]) {
    const res = await request.get("/admin/marketing", { headers: { cookie: `crm_id=${token}` }, maxRedirects: 0 });
    expect([307, 302]).toContain(res.status());
  }
});

test("new accounts wait for approval and see no customer data", async ({ request }) => {
  const res = await request.get("/admin/leads", { headers: { cookie: `crm_id=${idToken(STRANGER)}` } });
  const html = await res.text();
  expect(html).toContain("An admin needs to approve your account");
  expect(html).not.toContain("Need to reach out");
  const [p] = await q("select role from profiles where id = $1", [STRANGER.sub]);
  expect(p.role).toBe("pending");
});

test("admins listed in ADMIN_EMAILS get every page", async ({ request }) => {
  for (const path of PAGES) {
    const res = await request.get(path, { headers: { cookie: `crm_id=${idToken(ADMIN)}` } });
    expect(res.status(), path).toBe(200);
    expect(await res.text(), path).not.toContain("An admin needs to approve your account");
  }
});

test("receipt files and uploads need an admin", async ({ request }) => {
  expect((await request.get("/admin/api/receipts/00000000-0000-0000-0000-000000000000/file", { maxRedirects: 0 })).status()).toBeGreaterThanOrEqual(300);
  expect((await request.post("/admin/api/receipts", { maxRedirects: 0, multipart: { job_id: "x" } })).status()).toBeGreaterThanOrEqual(300);
  const asStranger = await request.post("/admin/api/receipts", { headers: { cookie: `crm_id=${idToken(STRANGER)}` }, multipart: { job_id: "x" } });
  expect(asStranger.status()).toBeGreaterThanOrEqual(400);
});
