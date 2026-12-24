import { expect, test } from "@playwright/test";
import { q, tag } from "../support/db";

// The email a customer gets after asking for a quote. Amazon's email service is faked (tests/support/fake-ads.mjs).
type Sent = { FromEmailAddress: string; ReplyToAddresses: string[]; Destination: { ToAddresses: string[] }; Content: { Simple: { Subject: { Data: string }; Body: { Text: { Data: string }; Html: { Data: string } } } } };
const mailTo = async (to: string) => ((await (await fetch(`${process.env.FAKE_ADS_URL}/control/emails`)).json()) as Sent[]).filter((m) => m.Destination.ToAddresses[0].toLowerCase() === to.toLowerCase());
const address = () => `${tag("reply")}@example.com`.toLowerCase();

test("a customer who leaves an email gets one reply, even if they ask twice", async ({ request }) => {
  const email = address();
  for (const e of [email, email.toUpperCase()]) {
    expect((await request.post("/api/leads", { data: { name: "Pat Smith", phone: "8015550100", email: e } })).status()).toBe(200);
  }
  const sent = await mailTo(email);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ FromEmailAddress: "Carriage House Sheds <quotes@test.local>", ReplyToAddresses: ["carriagehousesheds@gmail.com"] });
  const { Subject, Body } = sent[0].Content.Simple;
  expect(Subject.Data).toBe("We got your shed quote request");
  for (const b of [Body.Text.Data, Body.Html.Data]) expect(b).toMatch(/Hi Pat,[^]*within one business day/);
});

test("the form can't be used to send someone else's wording", async ({ request }) => {
  const email = address();
  await request.post("/api/leads", { data: { name: "<b>evil.example</b> win", phone: "8015550100", email, message: "Buy this" } });
  const [m] = await mailTo(email);
  expect(JSON.stringify(m)).not.toMatch(/evil|Buy this/);
  expect(m.Content.Simple.Body.Text.Data).toMatch(/^Hi,\n/);
});

test("the request is still saved when the reply can't be sent", async ({ request }) => {
  const email = `bounce-${address()}`;
  expect((await request.post("/api/leads", { data: { name: "Pat", phone: "8015550100", email } })).status()).toBe(200);
  expect(await mailTo(email)).toHaveLength(0);
  expect(await q("select 1 from contacts where email = $1", [email])).toHaveLength(1);
});
