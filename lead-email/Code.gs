// Emails website quote requests to the owner, and a "we got it" reply to the customer if they left
// an email. Runs as a Google Apps Script web app.
const TO = "carriagehousesheds@gmail.com";
const REPLY_TO = "you+leads@example.com"; // set in the deployed script
const MAX_PER_HOUR = 20;
const SPAM = /\b(seo|backlinks?|guest post|web design services|crypto|casino)\b|https?:\/\//i;

function doPost(e) {
  const done = ok => ContentService.createTextOutput(JSON.stringify({ success: ok })).setMimeType(ContentService.MimeType.JSON);
  try {
    const raw = e.postData.contents;
    if (raw.length > 5000) return done(false);
    const lead = JSON.parse(raw);
    if (lead.website) return done(true); // hidden field, only bots fill it in

    const clean = (v, max) => String(v == null ? "" : v).replace(/[\x00-\x1f\x7f]+/g, " ").trim().slice(0, max);
    const name = clean(lead.name, 80), phone = clean(lead.phone, 30), message = clean(lead.message, 1000);
    const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (!name || digits.length !== 10) return done(false);
    if (SPAM.test(name + " " + message)) return done(false);

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const cache = CacheService.getScriptCache();
      const key = "count-" + Math.floor(Date.now() / 3600000);
      const count = Number(cache.get(key) || 0);
      if (count >= MAX_PER_HOUR) return done(false);
      cache.put(key, String(count + 1), 3700);
    } finally {
      lock.releaseLock();
    }

    const project = clean(lead.project, 40);
    const rows = [["Name", name], ["Phone", phone], ["City", clean(lead.city, 60)], ["Shed type", project],
      ["Details", clean(lead.details, 60)], ["Timeline", clean(lead.timeline, 40)], ["Message", message]];
    MailApp.sendEmail({
      to: TO,
      name: "Carriage House Website",
      replyTo: REPLY_TO,
      subject: "New quote request: " + name + (project ? " (" + project + ")" : ""),
      body: rows.filter(r => r[1]).map(r => r[0] + ": " + r[1]).join("\n"),
    });
    // The request is already in, so a problem with the reply must not look like a failed request
    try { replyToCustomer(clean(lead.email, 100), name); } catch (err) { console.error("customer reply failed", err); }
    return done(true);
  } catch (err) {
    console.error(err);
    return done(false);
  }
}

// Anyone can type any address into the form, so the wording is fixed (only a plain first name is
// filled in), each address gets one reply every 6 hours, and some of the day's email allowance is
// always kept for the owner's own notifications.
function replyToCustomer(email, name) {
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return;
  const cache = CacheService.getScriptCache(), key = "reply-" + Utilities.base64EncodeWebSafe(email.toLowerCase());
  if (cache.get(key) || MailApp.getRemainingDailyQuota() <= 30) return;
  cache.put(key, "1", 21600);
  const first = name.split(" ")[0], hi = /^[\p{L}'-]{2,20}$/u.test(first) ? "Hi " + first + "," : "Hi,";
  MailApp.sendEmail({
    to: email,
    name: "Carriage House Sheds",
    replyTo: TO,
    subject: "We got your shed quote request",
    body: [hi, "", "Thanks for reaching out to Carriage House Sheds. We got your request, and Bryce or Scott will call or text you within one business day.",
      "", "Need us sooner, or want to add something? Reply to this email, or call or text 801-580-7925.",
      "", "Carriage House Sheds", "https://www.carriagehousesheds.com",
      "", "If you didn't ask for a quote, you can ignore this email."].join("\n"),
  });
}
