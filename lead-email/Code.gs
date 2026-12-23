// Emails website quote requests to the owner. Runs as a Google Apps Script web app.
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
    return done(true);
  } catch (err) {
    console.error(err);
    return done(false);
  }
}
