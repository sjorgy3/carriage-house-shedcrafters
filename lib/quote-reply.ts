import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { rows } from "./db";

// The "we got your request" email to a customer who left an address on the quote form. Sent with Amazon SES
// (infra/email.yml). Off unless QUOTE_EMAIL_FROM is set.
const REPLY_TO = "carriagehousesheds@gmail.com";
let client: SESv2Client | undefined;

export function quoteReply(name: string) {
  // Anyone can type anything into the form, so only a plain first name is ever copied into the email
  const first = name.split(/\s+/)[0], hi = /^[\p{L}'-]{2,20}$/u.test(first) ? `Hi ${first},` : "Hi,";
  const lines = [
    "Thanks for reaching out to Carriage House Sheds. We got your request, and Bryce or Scott will call or text you within one business day.",
    "Need us sooner, or want to add something? Reply to this email, or call or text 801-580-7925.",
  ];
  const site = "https://www.carriagehousesheds.com", note = "If you didn't ask for a quote, you can ignore this email.";
  const p = (s: string, style = "") => `<p style="margin:0 0 16px;${style}">${s.replace("'", "&#39;")}</p>`;
  return {
    subject: "We got your shed quote request",
    text: [hi, ...lines, `Carriage House Sheds\n${site}`, note].join("\n\n"),
    html: `<div style="max-width:520px;margin:0 auto;padding:24px;font:16px/1.5 Arial,sans-serif;color:#1f2a1f">
<img src="${site}/images/logo-140.png" width="100" height="93" alt="Carriage House Sheds" style="display:block;margin:0 0 20px">
${p(hi)}${lines.map((l) => p(l.replace("801-580-7925", '<a href="tel:+18015807925" style="color:#a52a2a">801-580-7925</a>'))).join("")}
${p(`Carriage House Sheds<br><a href="${site}" style="color:#a52a2a">carriagehousesheds.com</a>`)}${p(note, "font-size:13px;color:#667066")}</div>`,
  };
}

/** Sends the reply for a contact that was just saved. Never throws: the request itself is already safe. */
export async function sendQuoteReply(contact: { id: string; name: string; email: string }) {
  const from = process.env.QUOTE_EMAIL_FROM;
  if (!from) return;
  try {
    // One reply per address every 6 hours, and a cap per hour so the form can't be used to flood people
    const [{ again, busy }] = await rows<{ again: boolean; busy: number }>(
      `select coalesce(bool_or(lower(email) = lower($2) and id <> $1), false) as again,
              count(*) filter (where created_at > now() - interval '1 hour') as busy
         from contacts where source = 'website' and email is not null and created_at > now() - interval '6 hours'`, [contact.id, contact.email]);
    if (again || busy > Number(process.env.QUOTE_EMAIL_HOURLY_CAP || 20)) return;
    const { subject, text, html } = quoteReply(contact.name);
    client ??= new SESv2Client({ region: process.env.AWS_REGION || "us-west-2", maxAttempts: 2 });
    const part = (Data: string) => ({ Data, Charset: "UTF-8" });
    await client.send(new SendEmailCommand({
      FromEmailAddress: from,
      ReplyToAddresses: [REPLY_TO],
      Destination: { ToAddresses: [contact.email] },
      Content: { Simple: { Subject: part(subject), Body: { Text: part(text), Html: part(html) } } },
    }), { abortSignal: AbortSignal.timeout(5000) });
  } catch (error) {
    console.error("quote reply failed", error);
  }
}
