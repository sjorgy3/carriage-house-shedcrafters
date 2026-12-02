// Google Analytics 4 + Google Ads tracking for every page.
// Fill in the Google Ads values when the conversion actions exist in Google Ads.
// Leave a value "" to switch that part off. GA4 works without any Ads values.
const GA4_ID = "G-67GKJMR40G";
const ADS_ID = "";               // e.g. "AW-123456789"
const ADS_LEAD_LABEL = "";       // conversion label for "Quote form submitted"
const ADS_CALL_CLICK_LABEL = ""; // conversion label for "Clicked call button" (optional)
const ADS_SITE_CALL_LABEL = "";  // conversion label for "Calls from website" (number swap)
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
