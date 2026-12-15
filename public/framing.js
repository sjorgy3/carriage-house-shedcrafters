// The shed's structure, built the way a framer would build it. Units are feet.
// x runs along the front (length), z along the depth (width), y up. Lumber uses real (dressed) sizes.
import * as THREE from "./vendor/three.module.min.js";

const IN = 1 / 12;
export const T = 1.5 * IN;            // thickness of 2x lumber
export const D4 = 3.5 * IN, D6 = 5.5 * IN, D8 = 7.25 * IN, D10 = 9.25 * IN;
export const OC = 16 * IN;            // stud, joist and rafter spacing
export const PW = D4;                 // wall depth (2x4 walls)
export const SID = .05;               // siding: frame sits this far inside the outer wall surface
export const DECK = .75 * IN;         // floor sheathing

/** All the sizes both the finished shed and its framing are built from */
export function spec(o) {
  const L = o.length, W = o.width, slant = o.style === "slant";
  const skidH = W >= 12 ? D6 : D4, blockH = .302, blockTop = .25;
  const base = blockTop + skidH + D6 + DECK; // top of the floor
  const wallH = 7.25, back = 7.25, front = slant ? 9.25 : wallH, over = .42;
  let s, rafterD, rise = 0;
  if (slant) { s = (front - back) / W; rafterD = W <= 10 ? D6 : W <= 14 ? D8 : D10; }
  else { rise = W / 2 * .5; s = rise / (W / 2); rafterD = W <= 8 ? D4 : D6; }
  const plumb = rafterD / Math.cos(Math.atan(s));
  // Rafters sit on the wall plates with a birdsmouth cut. The roof surface at the
  // wall is this far above the plate.
  const heel = plumb - (PW + SID) * s;
  const plane = slant ? z => base + back + heel + (z + W / 2) * s : z => base + wallH + heel + (W / 2 - Math.abs(z)) * s;
  const S = { L, W, slant, skidH, blockH, blockTop, base, wallH, back, front, over, s, rafterD, plumb, heel, rise, plane, Lf: L - 2 * SID, Wf: W - 2 * SID };
  if (o.dormer && !slant) {
    const dw = Math.min(L * .62, 9.5), zf = W * .3, yRoof = plane(zf), h = Math.max(1.6, rise * .55), top = yRoof + h, sd = .4 / (zf + .65);
    S.dormer = { dw, zf, yRoof, h, top, sd, plane: z => top + .38 - (z + .1) * sd };
  }
  if (o.porch) {
    const d = 5, y = base + front + .12, sp = .95 / (d + .45);
    S.porch = { d, y, sp, plane: z => y - (z - (W / 2 - .05)) * sp };
  }
  return S;
}

/** Centers of members on a 16" layout across a run, flush at both ends */
export function layout(len) {
  const out = [-len / 2 + T / 2];
  for (let k = 1; -len / 2 + k * OC + T / 2 < len / 2 - T - .03; k++) out.push(-len / 2 + k * OC);
  out.push(len / 2 - T / 2);
  return out;
}

// One piece of lumber: a flat outline pushed out to its thickness, with eased edges
function piece(pts, thick, mat) {
  const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const b = Math.min(.008, thick / 5);
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(thick - 2 * b) / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const sub = (parent, key, rot) => {
  if (!parent.userData[key]) { const g = new THREE.Group(); g.rotation.set(...rot); parent.add(g); parent.userData[key] = g; }
  return parent.userData[key];
};
/** Outline in the parent's x/y plane, centered at depth z */
const xy = (parent, pts, z, thick, mat) => { const m = piece(pts, thick, mat); m.position.z = z; parent.add(m); return m; };
/** Outline in the world z/y plane (along the depth), centered at x */
const zy = (parent, pts, x, thick, mat) => { const m = piece(pts, thick, mat); m.position.z = -x; sub(parent, "zy", [0, -Math.PI / 2, 0]).add(m); return m; };
/** Outline in the world x/z plane (flat), centered at height y */
const xz = (parent, pts, y, thick, mat) => { const m = piece(pts, thick, mat); m.position.z = -y; sub(parent, "xz", [Math.PI / 2, 0, 0]).add(m); return m; };

/**
 * Build the floor (into `sh`, always shown) and the walls and roof framing (into `frm`).
 * openings: [{ side: "front"|"back"|"left"|"right", u, w, b, t, door }] measured like the
 * designer's place(): rough opening width, bottom and top above the floor.
 */
export function frameShed({ S, M, sh, frm, openings }) {
  const { L, W, Lf, Wf, base, blockTop, blockH, skidH, plane, plumb } = S;

  // ---------- Floor: blocks, skids, joists, deck ----------
  const yJ = blockTop + skidH;
  const nSk = W <= 10 ? 3 : 4, zSk = Wf / 2 - .5;
  for (let i = 0; i < nSk; i++) {
    const z = -zSk + i * 2 * zSk / (nSk - 1);
    xy(sh, rect(-Lf / 2, blockTop, Lf / 2, yJ), z, D4, M.ptH);
    const nb = Math.max(2, Math.ceil(L / 6) + 1);
    for (let j = 0; j < nb; j++) {
      const x = -(Lf / 2 - .8) + j * (Lf - 1.6) / (nb - 1);
      xy(sh, rect(x - .651, blockTop - blockH, x + .651, blockTop), z, .635, M.block);
    }
  }
  for (const s of [-1, 1]) xy(sh, rect(-Lf / 2, yJ, Lf / 2, yJ + D6), s * (Wf / 2 - T / 2), T, M.ptH);
  for (const x of layout(Lf)) zy(sh, rect(-Wf / 2 + T, yJ, Wf / 2 - T, yJ + D6), x, T, M.ptH);
  // 4x8 sheets, long way along the length, joints staggered
  for (let row = 0, z0 = -Wf / 2; z0 < Wf / 2 - .01; row++, z0 += 4) {
    const z1 = Math.min(Wf / 2, z0 + 4);
    for (let x0 = -Lf / 2 - (row % 2 ? 4 : 0); x0 < Lf / 2 - .01; x0 += 8) {
      const a = Math.max(-Lf / 2, x0), b = Math.min(Lf / 2, x0 + 8);
      if (b - a < .05) continue;
      xz(sh, rect(a + (a > -Lf / 2 ? .006 : 0), z0 + (z0 > -Wf / 2 ? .006 : 0), b - (b < Lf / 2 ? .006 : 0), z1 - (z1 < Wf / 2 ? .006 : 0)), base - DECK / 2, DECK, M.osb);
    }
  }

  // ---------- Walls ----------
  function wall(len, top, ops, x, z, ry, { backers = false, upper = [-len / 2, len / 2] } = {}) {
    const g = new THREE.Group();
    g.position.set(x, base, z); g.rotation.y = ry; frm.add(g);
    const slope = (top(len / 2) - top(-len / 2)) / len, sec = Math.hypot(1, slope);
    const pb = u => top(u) - 2 * T * sec; // underside of the double top plate
    const stud = (u0, u1, y0, y1) => xy(g, [[u0, y0], [u1, y0], [u1, y1(u1)], [u0, y1(u0)]], 0, PW, M.spfV);
    const flatAt = y => () => y;
    // plates: the bottom plate is cut out at doors
    let cuts = ops.filter(p => p.door).map(p => [p.c - p.w / 2, p.c + p.w / 2]).sort((a, b) => a[0] - b[0]), u0 = -len / 2;
    for (const [a, b] of [...cuts, [len / 2, len / 2]]) { if (a - u0 > .02) xy(g, rect(u0, 0, a, T), 0, PW, M.spfH); u0 = b; }
    const plate = (a, b, lo, hi) => xy(g, [[a, top(a) - lo * sec], [b, top(b) - lo * sec], [b, top(b) - hi * sec], [a, top(a) - hi * sec]], 0, PW, M.spfH);
    plate(-len / 2, len / 2, 2 * T, T);
    plate(upper[0], upper[1], T, 0);
    // studs on layout, except where openings are
    const studs = layout(len);
    if (backers) for (const s of [-1, 1]) studs.push(s * (len / 2 - PW - T / 2));
    const busy = (u, pad) => ops.some(p => u + T / 2 > p.c - p.w / 2 - 2 * T - pad && u - T / 2 < p.c + p.w / 2 + 2 * T + pad);
    const placed = [];
    for (const u of studs.sort((a, b) => a - b)) {
      if (busy(u, .02) || placed.some(v => Math.abs(v - u) < T)) continue;
      placed.push(u); stud(u - T / 2, u + T / 2, T, pb);
    }
    for (const p of ops) {
      const a = p.c - p.w / 2, b = p.c + p.w / 2, lim = Math.min(pb(a - T), pb(b + T));
      let t = Math.min(p.t, lim), bot = p.door ? 0 : Math.max(p.b, 2 * T);
      const room = lim - t;
      // header: two 2x6 plies with a spacer, made solid up to the plate when there's no room for cripples
      const solid = room < D6 + .3, hTop = solid ? pb : flatAt(t + D6);
      if (room > .03) {
        const pts = [[a - T, t], [b + T, t], [b + T, hTop(b + T)], [a - T, hTop(a - T)]];
        for (const s of [-1, 1]) xy(g, pts, s * (PW / 2 - T / 2), T, M.spfH);
        xy(g, pts, 0, PW - 2 * T - .004, M.osb);
      }
      for (const s of [-1, 1]) {
        const e = s < 0 ? a : b;
        stud(Math.min(e, e + s * T), Math.max(e, e + s * T), T, flatAt(t));                 // jack
        stud(Math.min(e + s * T, e + s * 2 * T), Math.max(e + s * T, e + s * 2 * T), T, pb); // king
      }
      const inside = layout(len).filter(u => u - T / 2 > a - T + .02 && u + T / 2 < b + T - .02);
      if (!solid) for (const u of inside) stud(u - T / 2, u + T / 2, t + D6, pb);
      if (!p.door && bot - T > T + .05) {
        xy(g, rect(a, bot - T, b, bot), 0, PW, M.spfH); // rough sill
        for (const u of inside.filter(u => u - T / 2 > a && u + T / 2 < b)) stud(u - T / 2, u + T / 2, T, flatAt(bot - T));
      }
    }
    return g;
  }
  const opsFor = side => openings.filter(p => p.side === side).map(p => ({ ...p, c: p.u }));
  const bot = z => plane(z) - plumb; // underside of the rafters
  const endLen = Wf - 2 * PW, gable = !S.slant;
  const Pf = S.slant ? bot(Wf / 2) - base : S.wallH, Pb = S.slant ? S.back : S.wallH;
  // long walls run the full length; end walls fit between them, their top plate lapping over
  wall(Lf, () => Pf, opsFor("front"), 0, Wf / 2 - PW / 2, 0, { backers: true, upper: gable ? [-Lf / 2 + PW, Lf / 2 - PW] : undefined });
  wall(Lf, () => Pb, opsFor("back"), 0, -(Wf / 2 - PW / 2), Math.PI, { backers: true, upper: gable ? [-Lf / 2 + PW, Lf / 2 - PW] : undefined });
  const endTop = side => gable ? () => S.wallH : u => bot(side === "right" ? -u : u) - base;
  const endUpper = gable ? [-endLen / 2 - PW, endLen / 2 + PW] : undefined;
  wall(endLen, endTop("right"), opsFor("right"), Lf / 2 - PW / 2, 0, Math.PI / 2, { upper: endUpper });
  wall(endLen, endTop("left"), opsFor("left"), -(Lf / 2 - PW / 2), 0, -Math.PI / 2, { upper: endUpper });

  // ---------- Roof ----------
  const over = S.over, xEdge = L / 2 + over - .055, zT = W / 2 + over - .07 - T, xs = layout(Lf);
  const zi = Wf / 2 - PW, zo = Wf / 2;
  const fly = s => s * (xEdge - T / 2);
  const subfascia = (z, y0, y1) => xy(frm, rect(-xEdge, y0, xEdge, y1), z, T, M.spfH);

  if (gable) {
    const P = base + S.wallH, zr = T / 2;
    // common rafter, ridge to tail, with a birdsmouth on the wall plate
    const rafter = (z0, sgn) => {
      const pts = [[z0, plane(z0)], [zT, plane(zT)], [zT, bot(zT)], [zo, bot(zo)], [zo, P], [zi, P], [z0, bot(z0)]];
      return sgn > 0 ? pts : pts.map(([z, y]) => [-z, y]);
    };
    const D = S.dormer, inDormer = x => D && Math.abs(x) + T / 2 <= D.dw / 2 - SID - 2 * T;
    const clashTrimmer = x => D && Math.abs(x) + T / 2 > D.dw / 2 - SID - 2 * T && Math.abs(x) - T / 2 < D.dw / 2 - SID + .01;
    for (const x of xs) {
      zy(frm, rafter(zr, -1), x, T, M.spfH);
      if (!inDormer(x) && !clashTrimmer(x)) zy(frm, rafter(zr, 1), x, T, M.spfH);
    }
    for (const s of [-1, 1]) for (const z0 of [-1, 1]) zy(frm, [[z0 * zr, plane(zr)], [z0 * zT, plane(zT)], [z0 * zT, bot(zT)], [z0 * zr, bot(zr)]], fly(s), T, M.spfH);
    const ridgeD = S.rafterD <= D4 ? D6 : D8;
    xy(frm, rect(-xEdge, plane(zr) - ridgeD, xEdge, plane(zr)), 0, T, M.spfH);
    for (const s of [-1, 1]) subfascia(s * (zT + T / 2), bot(zT), plane(zT));
    // rafter ties on the plates, every other rafter, trimmed under the roof line
    const zc = Math.min(Wf / 2, (S.wallH + S.heel + (W / 2) * S.s - D4 - .03 - S.wallH) / S.s);
    xs.slice(1, -1).forEach((x, i) => {
      if (i % 2) return;
      const yE = Math.min(P + D4, plane(Wf / 2) - .03);
      const pts = zc < Wf / 2 - .01 ? [[-Wf / 2, P], [Wf / 2, P], [Wf / 2, yE], [zc, P + D4], [-zc, P + D4], [-Wf / 2, yE]] : rect(-Wf / 2, P, Wf / 2, P + D4);
      zy(frm, pts, x + T, T, M.spfH);
    });
    // gable-end studs, up to the end rafter
    for (const side of ["right", "left"]) {
      const sx = side === "right" ? 1 : -1;
      for (const u of layout(endLen).slice(1, -1)) {
        const zc0 = side === "right" ? -u : u, a = zc0 - T / 2, b = zc0 + T / 2;
        if (bot(Math.max(Math.abs(a), Math.abs(b))) - P < .15) continue;
        const pts = [[a, P], [b, P], [b, bot(b)]];
        if (a < 0 && b > 0) pts.push([0, bot(0)]);
        pts.push([a, bot(a)]);
        zy(frm, pts, sx * (Lf / 2 - PW / 2), PW, M.spfV);
      }
    }
    if (D) dormer(D, rafter);
  } else {
    const zbo = -Wf / 2, zbi = -Wf / 2 + PW, Pby = base + S.back, Pfy = bot(Wf / 2);
    const pts = [[-zT, plane(-zT)], [zT, plane(zT)], [zT, bot(zT)], [zo, Pfy], [zi, Pfy], [zi, bot(zi)], [zbi, Pby], [zbo, Pby], [zbo, bot(zbo)], [-zT, bot(-zT)]];
    for (const x of xs) zy(frm, pts, x, T, M.spfH);
    for (const s of [-1, 1]) zy(frm, [[-zT, plane(-zT)], [zT, plane(zT)], [zT, bot(zT)], [-zT, bot(-zT)]], fly(s), T, M.spfH);
    for (const s of [-1, 1]) subfascia(s * (zT + T / 2), bot(s * zT), plane(s * zT));
  }

  // ---------- Dormer: trimmed opening, its own front wall, cheek walls and rafters ----------
  function dormer(D, rafter) {
    const half = D.dw / 2 - SID;
    for (const s of [-1, 1]) for (const k of [.5, 1.5]) zy(frm, rafter(T / 2, 1), s * (half - k * T), T, M.spfH);
    const zH0 = D.zf - SID - PW, zH1 = zH0 + 2 * T, y0 = plane(zH0);
    const hp = rect(-(half - 2 * T), y0 - plumb, half - 2 * T, y0);
    for (const k of [.5, 1.5]) xy(frm, hp, zH0 + k * T, T, M.spfH);
    for (const x of xs) if (Math.abs(x) + T / 2 <= half - 2 * T) zy(frm, rafter(zH1, 1), x, T, M.spfH);
    const dr = D4, dPlumb = dr / Math.cos(Math.atan(D.sd)), dBot = z => D.plane(z) - dPlumb;
    const dzi = zH0, dzo = zH0 + PW, yT = dBot(dzi);
    const n = Math.max(2, Math.round(D.dw / 2.5)), pw = (D.dw - .9) / n, yc = D.top - D.h / 2 + .02;
    const ops = Array.from({ length: n }, (_, i) => ({ c: (i - (n - 1) / 2) * pw, w: pw - .42 + .17, b: yc - .475 - y0, t: yc + .475 - y0 }));
    const g = wall(D.dw - 2 * SID, () => yT - y0, ops, 0, zH0 + PW / 2, 0);
    g.position.y = y0;
    const zDt = D.zf + .55 - .07 - T, zr = T / 2;
    for (const x of layout(D.dw - 2 * SID)) {
      zy(frm, [[zr, D.plane(zr)], [zDt, D.plane(zDt)], [zDt, dBot(zDt)], [dzo, dBot(dzo)], [dzo, yT], [dzi, yT], [zr, dBot(zr)]], x, T, M.spfH);
    }
    xy(frm, rect(-(half + .3), dBot(zDt), half + .3, D.plane(zDt)), zDt + T / 2, T, M.spfH);
    // cheek walls stand on the doubled trimmers and run up to the dormer rafters
    for (const s of [-1, 1]) for (let z1 = zH0; z1 > 0; z1 -= OC) {
      const z0 = z1 - T;
      if (dBot(z1) - plane(z0) < .12) continue;
      zy(frm, [[z0, plane(z0)], [z1, plane(z1)], [z1, dBot(z1)], [z0, dBot(z0)]], s * (half - PW / 2), PW, M.spfV);
    }
  }

  // ---------- Covered patio: ledger, rafters, beam, posts (all left exposed) ----------
  if (S.porch) {
    const { d, plane: pp, sp } = S.porch, dP = D6 / Math.cos(Math.atan(sp)), pbot = z => pp(z) - dP;
    const zr = W / 2 + T, zb = W / 2 + d - .25, zbi = zb - .145, zbo = zb + .145, yb = pbot(zbi), zt = W / 2 + d + .4 - .07 - T;
    xy(sh, rect(-L / 2, pp(zr) - .03 - D6, L / 2, pp(zr) - .03), W / 2 + T / 2, T, M.post);
    for (const x of layout(L + .4)) zy(sh, [[zr, pp(zr)], [zt, pp(zt)], [zt, pbot(zt)], [zbo, pbot(zbo)], [zbo, yb], [zbi, yb], [zr, pbot(zr)]], x, T, M.post);
    xy(sh, rect(-L / 2 - .05, yb - D8, L / 2 + .05, yb), zb, .29, M.post);
    const n = Math.max(2, Math.round(L / 7) + 1);
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + .4 + i * (L - .8) / (n - 1);
      xy(sh, rect(x - .23, .22, x + .23, yb - D8), zb, .46, M.post);
    }
  }
}
