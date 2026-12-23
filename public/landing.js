// Quote form for the landing pages. Sends to the same Google script as the home page (lead-email/Code.gs).
const ENDPOINT = "https://script.google.com/macros/s/AKfycbw-4zlg6ZHwHA8eZeeU_cqrNVsl4cqQ7w8GZdo4YJmuK3OAlLvn5GoLt0zzKTw6jkLP/exec";
const form = document.getElementById("qf");
const project = form.dataset.project;
form.addEventListener("submit", async e => {
  e.preventDefault();
  const el = form.elements, val = k => el[k].value.trim();
  const name = val("name"), phone = val("phone"), email = val("email");
  const errors = {
    name: name ? "" : "Please enter your name.",
    phone: /^1?\d{10}$/.test(phone.replace(/\D/g, "")) ? "" : "Please enter a 10-digit phone number.",
    email: !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "Please check your email address."
  };
  for (const k in errors) { el[k].classList.toggle("err", !!errors[k]); el[k].setAttribute("aria-invalid", !!errors[k]); document.getElementById("e-" + k).textContent = errors[k]; }
  const bad = Object.keys(errors).find(k => errors[k]);
  if (bad) { el[bad].focus(); return; }
  const lead = { project, details: "", timeline: "", name, phone, email, city: val("city"),
    message: [email && `Email: ${email}`, val("message") && `Notes: ${val("message")}`, `Page: ${location.pathname}`].filter(Boolean).join(" | ") };
  const btn = form.querySelector(".submit"), label = btn.textContent, fail = document.getElementById("fail");
  btn.disabled = true; btn.textContent = "Sending…"; fail.classList.remove("on");
  let sent = !!el.hp_extra.value; // only bots fill this in; send nothing
  // Also save it to the admin portal's contact list. Where the site has no /api (GitHub Pages) this just fails quietly.
  const stored = sent ? Promise.resolve(false) : fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, phone, email, city: val("city"), project,
      message: [val("message"), `Page: ${location.pathname}`].filter(Boolean).join("\n"), opted_in: !!(el.opt_in && el.opt_in.checked), attribution: window.chSource ? window.chSource() : null }) })
    .then(r => r.ok).catch(() => false);
  if (!sent) try {
    // text/plain so the browser skips a preflight request, which Apps Script cannot answer
    const res = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(lead) });
    sent = res.ok && String((await res.json()).success) === "true";
  } catch (err) { /* shown below */ }
  if (await stored) sent = true; // saved even if the email didn't go out
  btn.disabled = false; btn.textContent = label;
  if (!sent) return fail.classList.add("on");
  form.hidden = true; const t = document.getElementById("thanks"); t.hidden = false; t.focus();
  if (window.trackLead && !el.hp_extra.value) window.trackLead(project); // bots fill hp_extra: show thanks, count nothing
});
document.getElementById("yr").textContent = new Date().getFullYear();
