// The home page's build clip: three sheds going up in the order a crew builds them.
// Uses the 3D designer's own models, so the clip always matches it. Run by render.mjs.
import * as THREE from "/vendor/three.module.min.js";
import { createDesigner } from "/designer.js";

const BASE = { style: "gable", width: 10, length: 16, trim: "#f7f5f0", roof: "#2b2c2e", doors: "double", doorSide: "front", windows: 4, ramp: false, boxes: false, shutters: false, transom: false, dormer: false, porch: false };
const SHEDS = {
  red: { ...BASE, length: 14, wall: "#8f1f26", door: "#f1eee6", roof: "#55585b", ramp: true },
  navy: { ...BASE, style: "slant", length: 14, wall: "#2f4159", door: "#f1eee6", roof: "#55585b" },
  white: { ...BASE, wall: "#f1eee6", door: "#1d1d1d", doors: "french", dormer: true },
};
export const FPS = 30, BUILD = 7.1, HOLD = 1.1, FADE = .35, OPEN = .8;
const ORDER = ["red", "navy", "white"];
export const LENGTH = OPEN + ORDER.length * (BUILD + HOLD); // starts and ends on the finished white shed, so it loops

const clamp = v => Math.max(0, Math.min(1, v));
const out = v => 1 - Math.pow(1 - clamp(v), 3);
const inOut = v => { v = clamp(v); return v * v * (3 - 2 * v); };

let designer, tracks = [], after = [], built = "";

/** Turn a freshly built shed into timed moves. Times are seconds from the start of its build. */
function choreograph() {
  const { fin, frm, sh, S, M, openings, holes } = designer.parts, { L, W, base } = S;
  tracks = []; after = [];
  fin.visible = frm.visible = true;
  const move = (obj, t0, dur, off) => { const rest = obj.position.clone(); tracks.push(t => { obj.visible = t >= t0; obj.position.copy(rest).addScaledVector(off, 1 - out((t - t0) / dur)); }); };
  const v = (x, y, z) => new THREE.Vector3(x, y, z), up = h => v(0, h, 0);
  const spread = (list, t0, t1, key, fn) => { const s = [...list].sort((a, b) => key(a) - key(b)); s.forEach((m, i) => fn(m, t0 + (t1 - t0) * (s.length > 1 ? i / (s.length - 1) : 0))); };

  // Floor: blocks, skids, joists, then plywood
  const zyF = sh.userData.zy, xzF = sh.userData.xz, direct = sh.children.filter(m => m.isMesh);
  spread(direct.filter(m => m.material === M.block), 0, .2, m => m.position.z * 10, (m, t) => move(m, t, .25, up(.8)));
  const long = direct.filter(m => m.material === M.ptH), size = m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox; };
  const rims = long.filter(m => size(m).min.y > S.blockTop + .1), skids = long.filter(m => !rims.includes(m));
  spread(skids, .2, .35, m => m.position.z, (m, t) => move(m, t, .28, up(1.4)));
  spread(rims, .42, .5, m => m.position.z, (m, t) => move(m, t, .28, up(1.4)));
  spread(zyF.children, .5, .95, m => -m.position.z, (m, t) => move(m, t, .28, up(1.6)));
  spread(xzF.children, 1.0, 1.3, m => m.id, (m, t) => move(m, t, .28, v(0, 0, -1.6)));
  // The lawn grows until the floor covers it
  const cut = [holes[0].clone(), holes[1].clone()];
  after.push(t => { holes[0].copy(t >= 1.3 ? cut[0] : v4far); holes[1].copy(t >= 6.45 ? cut[1] : v4far); });

  // Walls: nailed together flat on the floor, then tilted up
  const walls = frm.children.filter(c => c.isGroup && c !== frm.userData.zy && c !== frm.userData.xz);
  const [front, back, right, left, dormerWall] = walls;
  [[back, 1.45], [left, 1.9], [right, 2.2], [front, 2.55]].forEach(([g, t0]) => {
    const inner = new THREE.Group(); inner.add(...g.children); g.add(inner);
    spread(inner.children, 0, .24, m => { const b = size(m); return b.min.x + b.max.x; }, (m, dt) => tracks.push(t => { m.visible = t >= t0 + dt; }));
    tracks.push(t => { inner.rotation.x = -Math.PI / 2 * (1 - inOut((t - t0 - .28) / .5)); });
  });

  // Roof framing: ridge, rafters in order along the length, then gable studs and dormer
  const zy = frm.userData.zy, main = [], studs = [], dorm = [];
  let past = false;
  for (const m of zy.children) { // a dormer's pieces come after the gable-end studs
    if (past && S.dormer && (m.material !== M.spfV || dorm.length)) dorm.push(m);
    else if (m.material === M.spfV) { past = true; studs.push(m); } else main.push(m);
  }
  const boards = frm.children.filter(m => m.isMesh), flat = [...boards];
  if (!S.slant) move(flat.shift(), 3.35, .3, up(2));
  spread(main, 3.45, 4.15, m => -m.position.z, (m, t) => move(m, t, .28, up(2)));
  spread(studs, 4.1, 4.25, m => -m.position.z, (m, t) => tracks.push(s => { m.visible = s >= t; }));
  spread(flat.splice(0, 2), 4.15, 4.25, m => m.position.z, (m, t) => move(m, t, .25, v(0, 0, Math.sign(m.position.z) * 1.5)));
  if (S.dormer) {
    for (const m of flat) move(m, 4.2, .25, up(1.4));
    move(dormerWall, 4.28, .28, up(1.4));
    spread(dorm, 4.2, 4.5, m => -m.position.z, (m, t) => move(m, t, .25, up(1.4)));
  }

  // Siding goes on in 4 ft sheets with the door and window openings already cut
  const kids = [...fin.children], siding = kids.filter(m => m.isMesh && m.material === M.wall), sheets = [];
  siding.slice(0, 4).forEach((m, wi) => {
    const side = ["front", "back", "right", "left"][wi], ops = openings.filter(p => p.side === side);
    const poly = m.geometry.parameters.shapes.getPoints().map(p => [p.x, p.y]);
    const xs = poly.map(p => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    m.visible = false; m.scale.setScalar(0);
    const n = Math.ceil((x1 - x0) / 4 - .01);
    for (let i = 0; i < n; i++) {
      const a = x0 + i * 4, b = Math.min(x1, a + 4), g = new THREE.Group();
      g.position.copy(m.position); g.rotation.copy(m.rotation); fin.add(g);
      const cuts = [a, b, ...ops.flatMap(p => [p.u - p.w / 2, p.u + p.w / 2]).filter(u => u > a && u < b)].sort((p, q) => p - q);
      for (let k = 0; k < cuts.length - 1; k++) {
        const c0 = cuts[k], c1 = cuts[k + 1], op = ops.find(p => p.u - p.w / 2 < (c0 + c1) / 2 && p.u + p.w / 2 > (c0 + c1) / 2);
        const col = clip(clip(poly, 0, c0, 1), 0, c1, -1);
        for (const part of op ? [clip(col, 1, op.b, -1), clip(col, 1, op.t, 1)] : [col]) {
          if (part.length < 3) continue;
          const q = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(part.map(p => new THREE.Vector2(...p)))), M.wall);
          q.castShadow = q.receiveShadow = true; g.add(q);
        }
      }
      sheets.push({ g, order: [2, 0, 3, 1][wi] * 10 + i, n: v(0, 0, 1).applyEuler(g.rotation) });
    }
  });
  spread(sheets, 4.75, 5.35, s => s.order, (s, t) => move(s.g, t, .28, s.n.multiplyScalar(1.8)));

  // Roof: plywood, edge boards, then shingles from the bottom row up
  const isShingle = m => m.isMesh && m.material === M.roof && !m.geometry.parameters;
  const slabs = kids.filter(c => c.isGroup && c.children.some(isShingle)), dormerSlab = S.dormer ? slabs.pop() : null;
  const roof = (g, t0, quick) => {
    const [deck, ...rest] = g.children, sh1 = rest.find(isShingle), edges = rest.filter(m => m !== sh1);
    deck.geometry.computeBoundingBox();
    const bb = deck.geometry.boundingBox, len = bb.max.x - bb.min.x, run = bb.max.z - bb.min.z, ply = [];
    const rows = Math.ceil(run / 4 - .05), low = Math.sign(edges[0].position.z), rh = run / rows;
    for (let r = 0; r < rows; r++) for (let x = -len / 2 - (r % 2 ? 4 : 0); x < len / 2 - .05; x += 8) {
      const a = Math.max(-len / 2, x), b = Math.min(len / 2, x + 8);
      if (b - a < .1) continue;
      const geo = new THREE.BoxGeometry(b - a - .015, .05, rh - .015), pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + a, pos.getZ(i) + r * 4);
      const p = new THREE.Mesh(geo, M.osb);
      p.position.set((a + b) / 2, .074, low * (run / 2 - (r + .5) * rh)); p.castShadow = p.receiveShadow = true;
      g.add(p); ply.push(p); p.userData.k = r * 100 + a;
    }
    const d = quick ? .1 : .4, te = t0 + d + (quick ? .12 : .2);
    spread(ply, t0, t0 + d, p => p.userData.k, (p, t) => move(p, t, .24, up(1)));
    tracks.push(t => { deck.visible = t >= te; });
    edges.forEach(m => move(m, te, .22, v(Math.sign(Math.round(m.position.x)) * 1, 0, Math.abs(m.position.x) < 1 ? low : 0)));
    const total = sh1.geometry.index.count / 12, ts = te + .12, td = quick ? .2 : .6;
    tracks.push(t => { const k = Math.ceil(total * clamp((t - ts) / td)); sh1.visible = k > 0; sh1.geometry.setDrawRange(0, k * 12); });
  };
  for (const g of slabs) roof(g, 5.0);
  spread(kids.filter(m => m.isMesh && m.material === M.roof), 6.25, 6.5, m => m.position.x, (m, t) => tracks.push(s => { m.visible = s >= t; }));

  // Dormer skin, corner trim, vents, then windows and doors
  const upper = m => S.dormer && m.position.y > S.dormer.yRoof - 1 && Math.abs(m.position.x) < S.dormer.dw / 2 + .1 && Math.abs(m.position.z) < W / 2 - .1;
  for (const m of siding.slice(4)) move(m, 5.55, .25, Math.abs(m.position.x) > .5 ? v(Math.sign(m.position.x) * 1.2, 0, 0) : v(0, 0, 1.2));
  if (dormerSlab) roof(dormerSlab, 5.75, true);
  const outward = m => Math.abs(m.position.x) > L / 2 ? v(Math.sign(m.position.x) * 1.5, 0, 0) : v(0, 0, Math.sign(m.position.z) * 1.5);
  const bits = kids.filter(m => m.isMesh && m.material !== M.wall && m.material !== M.roof);
  spread(bits, 5.85, 6.15, m => m.position.x, (m, t) => move(m, t, .25, upper(m) ? v(0, 0, 1.2) : outward(m)));
  const fitted = kids.filter(c => c.isGroup && !slabs.includes(c) && c !== dormerSlab), isDoor = g => g.position.x === 0 && g.position.z === W / 2;
  spread(fitted, 6.15, 6.5, g => isDoor(g) ? 99 : g.position.x, (g, t) => move(g, t, .3, v(0, 0, 2).applyEuler(g.rotation)));
  for (const g of sh.children.filter(c => c.isGroup && c !== zyF && c !== xzF)) move(g, 6.55, .3, v(0, 0, 2));
  after.push(t => { frm.visible = t < BUILD - .1; });
}
const v4far = new THREE.Vector4(1e4, 1e4, 1e4, 1e4);
/** Keep the part of a polygon where point[axis] is on one side of `at` */
function clip(poly, axis, at, sign) {
  const res = [], inside = p => (p[axis] - at) * sign >= -1e-6;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], a = inside(p), b = inside(q);
    if (a) res.push(p);
    if (a !== b) { const k = (at - p[axis]) / (q[axis] - p[axis]); res.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  });
  return res;
}

function show(name, t) {
  if (built !== name) { designer.update(SHEDS[name]); choreograph(); built = name; }
  const cam = designer.camera, wide = cam.aspect > 1.15, target = new THREE.Vector3(0, 5.6, 0), a = .56, e = .19, dist = wide ? 34 : 41;
  cam.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(dist).add(target);
  cam.lookAt(target); cam.updateMatrixWorld();
  for (const f of tracks) f(t); for (const f of after) f(t);
}

let canvas, ctx, prev, lastKey = "";
export function init(w, h) {
  const el = document.getElementById("stage"); el.style.cssText = `width:${w}px;height:${h}px`;
  designer = createDesigner(el, { film: true, ratio: 1, keep: true });
  canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }); ctx = canvas.getContext("2d");
  prev = Object.assign(document.createElement("canvas"), { width: w, height: h });
}
/** Draw the frame at `time` and return it as a JPEG */
export function draw(time, passes, quality = .97) {
  let k = Math.floor((time - OPEN) / (BUILD + HOLD)), t = (time - OPEN) - k * (BUILD + HOLD), name = ORDER[Math.min(k, 2)];
  if (time < OPEN) { name = "white"; t = BUILD + time; k = -1; }
  const fading = k >= 0 && t < FADE, key = `${name}|${t >= BUILD ? "done" : t}`;
  if (fading && draw.shed !== name + k) { // remember the finished shed before this one, to fade out from it
    show(k === 0 ? "white" : ORDER[k - 1], BUILD); prev.getContext("2d").drawImage(designer.still(passes), 0, 0); draw.shed = name + k; lastKey = "";
  }
  if (key !== lastKey) { show(name, Math.max(0, t < BUILD ? t - FADE * .6 : t)); ctx.globalAlpha = 1; ctx.drawImage(designer.still(passes), 0, 0); lastKey = key; }
  if (fading) { ctx.globalAlpha = 1 - inOut(t / FADE); ctx.drawImage(prev, 0, 0); ctx.globalAlpha = 1; }
  return canvas.toDataURL("image/jpeg", quality);
}
