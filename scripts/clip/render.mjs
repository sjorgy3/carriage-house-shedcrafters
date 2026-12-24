// Draws the build clip's frames.  node scripts/clip/render.mjs <wide|square> <out folder> [passes] [only these seconds, comma separated]
import { chromium } from "@playwright/test";
import http from "node:http"; import { mkdir, readFile, writeFile } from "node:fs/promises"; import { extname, join } from "node:path";
const [, , shape = "wide", dir = "clip-frames", passes = "20", only] = process.argv;
const root = join(import.meta.dirname, "../.."), [w, h] = shape === "square" ? [900, 900] : [1200, 900];
const types = { ".js": "text/javascript", ".html": "text/html" };
const server = http.createServer(async (q, r) => {
  const p = q.url.split("?")[0];
  if (p === "/") { r.setHeader("content-type", "text/html"); return r.end('<!doctype html><body style="margin:0"><div id="stage"></div>'); }
  try { const b = await readFile(p === "/clip.js" ? join(import.meta.dirname, "clip.js") : join(root, "public", p)); r.setHeader("content-type", types[extname(p)] || "application/octet-stream"); r.end(b); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r)); await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on("pageerror", e => { console.error(e.message); process.exitCode = 1; });
page.on("console", m => m.type() === "error" && !/404/.test(m.text()) && console.error(m.text()));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const { LENGTH, FPS } = await page.evaluate(async ([w, h]) => { window.clip = await import("/clip.js"); clip.init(w, h); return { LENGTH: clip.LENGTH, FPS: clip.FPS }; }, [w, h]);
const times = only ? only.split(",").map(Number) : Array.from({ length: Math.round(LENGTH * FPS) }, (_, i) => i / FPS);
const start = Date.now();
for (const [i, t] of times.entries()) {
  const url = await page.evaluate(([t, p]) => clip.draw(t, p), [t, +passes]);
  await writeFile(join(dir, `${String(i).padStart(4, "0")}.jpg`), Buffer.from(url.split(",")[1], "base64"));
}
console.log(`${shape}: ${times.length} frames of ${LENGTH.toFixed(1)} s in ${((Date.now() - start) / 1000).toFixed(0)} s`);
await browser.close(); server.close();
