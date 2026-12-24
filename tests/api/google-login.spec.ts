import { expect, test, type APIRequestContext } from "@playwright/test";
import { q, tag } from "../support/db";

// "Continue with Google" on the admin login page, with Google faked (tests/support/fake-ads.mjs).
type Who = { email: string; sub?: string; email_verified?: boolean; name?: string; nonce?: string; aud?: string; iss?: string; exp?: number };

async function signIn(request: APIRequestContext, who: Who, state?: string) {
  const start = await request.get("/admin/auth/google", { maxRedirects: 0 });
  const to = new URL(start.headers().location);
  expect(to.searchParams.get("scope")).toBe("openid email profile"); // never asks for ad access here
  const claims = { sub: tag("g"), email_verified: true, name: "Pat Smith", nonce: to.searchParams.get("nonce"), ...who };
  const code = `login.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
  const res = await request.get(`/admin/auth/google/callback?code=${code}&state=${state ?? to.searchParams.get("state")}`, { maxRedirects: 0 });
  return new URL(res.headers().location, "http://x").pathname + new URL(res.headers().location, "http://x").search;
}
const email = () => `${tag("g")}@example.com`.toLowerCase();

test("someone new gets an account that waits for approval", async ({ request }) => {
  const e = email();
  expect(await signIn(request, { email: e })).toBe("/admin");
  expect(await q("select role, full_name from profiles where email = $1", [e])).toEqual([{ role: "pending", full_name: "Pat Smith" }]);
  expect(await (await request.get("/admin")).text()).toContain("Waiting for approval");
  expect((await request.get("/admin/contacts-export", { maxRedirects: 0 })).status()).not.toBe(200);
});

test("someone who already has a login keeps the same account and access", async ({ request }) => {
  const e = email(), id = tag("old");
  await q("insert into profiles (id, email, role) values ($1, $2, 'admin')", [id, e]);
  expect(await signIn(request, { email: e.toUpperCase() })).toBe("/admin");
  expect(await q("select id, role from profiles where lower(email) = $1", [e])).toEqual([{ id, role: "admin" }]);
  expect((await request.get("/admin/leads", { maxRedirects: 0 })).status()).toBe(200);
});

test("removing someone's access takes effect at once, and signing out ends the login", async ({ request }) => {
  const e = email(), id = tag("gone");
  await q("insert into profiles (id, email, role) values ($1, $2, 'admin')", [id, e]);
  await signIn(request, { email: e });
  await q("update profiles set role = 'pending' where id = $1", [id]);
  expect(await (await request.get("/admin")).text()).toContain("Waiting for approval");
  await request.post("/admin/auth/logout", { maxRedirects: 0 });
  expect(await q("select 1 from sessions where profile_id = $1", [id])).toHaveLength(0);
  expect((await request.get("/admin", { maxRedirects: 0 })).headers().location).toContain("/admin/login");
});

for (const [what, bad] of Object.entries<Partial<Who>>({
  "an email Google hasn't verified": { email_verified: false },
  "a token made for another app": { aud: "someone-else" },
  "a token from somewhere else": { iss: "https://evil.example" },
  "an old token": { exp: 1 },
  "a token from another sign-in": { nonce: "reused" },
})) {
  test(`refuses ${what}`, async ({ request }) => {
    expect(await signIn(request, { email: "admin@test.local", ...bad })).toBe("/admin/login?error=signin");
    expect((await request.get("/admin", { maxRedirects: 0 })).headers().location).toContain("/admin/login");
  });
}

test("refuses a sign-in this browser didn't start", async ({ request }) => {
  expect(await signIn(request, { email: "admin@test.local" }, "wrong-state")).toBe("/admin/login?error=expired");
});

test("a made-up login cookie doesn't work", async ({ request, baseURL }) => {
  const res = await request.get(`${baseURL}/admin/leads`, { headers: { cookie: "crm_session=made-up" }, maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers().location).toContain("/admin/login");
});
