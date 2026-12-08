// Google Analytics 4 + Google Ads tracking for every page.
// Fill in the Google Ads values when the conversion actions exist in Google Ads.
// Leave a value "" to switch that part off. GA4 works without any Ads values.
const GA4_ID = "G-67GKJMR40G";
const ADS_ID = "AW-403034957";
const ADS_LEAD_LABEL = "kdYWCNDIgMQdEM2ml8AB"; // "Website quote form"
const ADS_CALL_CLICK_LABEL = ""; // conversion label for "Clicked call button" (optional)
const ADS_SITE_CALL_LABEL = "Is0aCNPIgMQdEM2ml8AB"; // "Website calls 60s" (number swap)
const PHONE_SHOWN = "801-580-7925"; // must match how the number is written on the pages

window.dataLayer = window.dataLayer || [];
function gtag() { dataLayer.push(arguments); }
window.gtag = gtag;

(() => {
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA4_ID;
  document.head.appendChild(s);
  gtag("js", new Date());
  gtag("config", GA4_ID);
  if (ADS_ID) {
    gtag("config", ADS_ID);
    // Google swaps in a forwarding number so calls from the website can be counted.
    if (ADS_SITE_CALL_LABEL) gtag("config", ADS_ID + "/" + ADS_SITE_CALL_LABEL, { phone_conversion_number: PHONE_SHOWN });
  }
})();

// Call by the quote form after the lead was sent with success.
window.trackLead = (project) => {
  if (window.chTrack) window.chTrack({ k: "quote", l: project || "Quote", t: "quote", r: "quote" }, true);
  gtag("event", "generate_lead", { form: "quote", project: project || "", page: location.pathname });
  if (ADS_ID && ADS_LEAD_LABEL) gtag("event", "conversion", { send_to: ADS_ID + "/" + ADS_LEAD_LABEL });
};

// Every call and text link on every page, including ones added later.
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="sms:"]');
  if (!a) return;
  const call = a.getAttribute("href").startsWith("tel:");
  gtag("event", call ? "click_to_call" : "click_to_text", { page: location.pathname, link_text: a.textContent.trim().slice(0, 40) });
  if (call && ADS_ID && ADS_CALL_CLICK_LABEL) gtag("event", "conversion", { send_to: ADS_ID + "/" + ADS_CALL_CLICK_LABEL });
}, true);

// ---------- Our own visit and click tracking (shows on the admin portal's Marketing page) ----------
// Saves to /api/t: page views, every button and link tap, when someone starts the quote form, and how they
// leave each page (time on page, how far they scrolled). No names, no IP addresses, no cookies sent to others.
(() => {
  const ls = (() => { try { return window.localStorage; } catch { return null; } })();
  const get = k => { try { return JSON.parse(ls.getItem(k)); } catch { return null; } };
  const put = (k, v) => { try { ls.setItem(k, JSON.stringify(v)); } catch {} };
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const staff = /(^|;\s*)ch_staff=1/.test(document.cookie); // the team's own visits aren't counted

  // Visitor (kept), and visit (a new one after 30 minutes without activity)
  let visitor = get("ch_v"); if (!visitor) { visitor = rid(); put("ch_v", visitor); }
  let sess = get("ch_s");
  const now = Date.now();
  if (!sess || now - sess.t > 30 * 60 * 1000) sess = { id: rid(), t: now };

  // Where they came from: ad tags in the link, or the site that sent them. A new ad click or outside link
  // replaces the old one; typing the address in keeps it. Forgotten after 90 days.
  const q = new URLSearchParams(location.search);
  const clickType = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid"].find(k => q.get(k));
  const ref = document.referrer && !/(^|\.)carriagehousesheds\.com$/.test(new URL(document.referrer).hostname) ? document.referrer : "";
  let touch = get("ch_a");
  if (touch && now - touch.at > 90 * 864e5) touch = null;
  if (q.get("utm_source") || clickType || ref || !touch) {
    touch = {
      source: q.get("utm_source") || "", medium: q.get("utm_medium") || "", campaign: q.get("utm_campaign") || "",
      term: q.get("utm_term") || "", click_type: clickType || "", click_id: clickType ? q.get(clickType) : "",
      referrer: ref, landing: location.pathname, at: now
    };
    put("ch_a", touch);
  }
  window.chSource = () => Object.assign({ visitor }, touch);

  const queue = [];
  const send = () => {
    if (staff || !queue.length) return;
    const body = JSON.stringify({ v: visitor, s: sess.id, a: touch, e: queue.splice(0, 40) });
    if (!(navigator.sendBeacon && navigator.sendBeacon("/api/t", body))) fetch("/api/t", { method: "POST", body, keepalive: true }).catch(() => {});
  };
  window.chTrack = (e, now) => {
    sess.t = Date.now(); put("ch_s", sess);
    queue.push(Object.assign({ p: location.pathname }, e));
    if (now) send(); else { clearTimeout(window.chT); window.chT = setTimeout(send, 1500); }
  };
  window.chTrack({ k: "view" }, true); // right away, so quick visits still count

  // Clicks: name what was tapped and where on the page it was
  const clean = t => (t || "").replace(/\s+/g, " ").trim().slice(0, 60);
  document.addEventListener("click", e => {
    const el = e.target.closest && e.target.closest("a, button, summary, [role=button], [role=tab]");
    if (!el) return;
    const href = el.getAttribute("href") || "";
    const area = el.closest("section, header, footer, nav, .hero, .talk, [id]:not(#top):not(body)") || {};
    const areaName = area.id || (area.tagName ? (area.classList[0] || area.tagName.toLowerCase()) : "");
    const group = el.closest("[data-o]");
    let label = el.dataset.use || el.getAttribute("aria-label") || clean(el.textContent) || href;
    if (group) label = group.dataset.o + ": " + label;
    if (el.classList.contains("open")) label = "View photo";
    if (el.classList.contains("heart")) label = "Save photo (heart)";
    const t = href.startsWith("tel:") ? "call" : href.startsWith("sms:") ? "text"
      : el.closest("#qf") || /#quote/.test(href) ? "quote"
      : el.closest(".studio, .uses, .design") || /#design/.test(href) ? "designer"
      : el.closest(".ph, #cats, .gallery, #work") ? "gallery"
      : /^https?:/.test(href) && !href.includes(location.hostname) ? "outbound"
      : el.closest("nav, header") ? "nav"
      : href ? "link" : "button";
    window.chTrack({ k: "click", l: clean(label), r: clean(areaName).slice(0, 40), t }, t === "call" || t === "text" || t === "outbound");
  }, true);

  // First time someone types into the quote form
  let started = false;
  document.addEventListener("focusin", e => {
    if (started || !e.target.closest || !e.target.closest("#qf")) return;
    started = true;
    window.chTrack({ k: "form_start", l: "Started the quote form", t: "quote", r: "quote" });
  });

  // How they leave: time on the page and how far down they scrolled
  let maxScroll = 0, shown = Date.now(), visible = 0, left = false;
  const depth = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    maxScroll = Math.max(maxScroll, h > 0 ? Math.round((scrollY / h) * 100) : 100);
  };
  addEventListener("scroll", depth, { passive: true }); depth();
  const leave = () => {
    if (left) return; left = true;
    visible += Date.now() - shown;
    window.chTrack({ k: "leave", sec: Math.round(visible / 1000), sc: maxScroll }, true);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leave();
    else if (left) { left = false; shown = Date.now(); } // came back to the tab: keep counting (the latest leave wins)
  });
  addEventListener("pagehide", leave);
})();
