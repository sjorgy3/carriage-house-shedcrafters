// Posters are the clip's first frame, so nothing jumps when it starts.  node scripts/clip/poster.mjs <wide|square> <frames folder>
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises"; import { join } from "node:path";
const [, , shape, dir] = process.argv, out = join(import.meta.dirname, "../../public/video", `build-${shape}`);
const src = "data:image/jpeg;base64," + (await readFile(join(dir, "0000.jpg"))).toString("base64");
const b = await chromium.launch({ channel: "chrome" }), p = await b.newPage();
for (const [ext, type, q] of [["webp", "image/webp", .8], ["jpg", "image/jpeg", .85]]) {
  const url = await p.evaluate(async ([src, type, q]) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL(type, q); }, [src, type, q]);
  await writeFile(`${out}.${ext}`, Buffer.from(url.split(",")[1], "base64"));
}
await b.close();
