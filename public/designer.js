// Photo-style 3D shed. Units are feet. x runs along the front (length), z along the depth (width).
// Backyard panorama: "Suburban Garden" from Poly Haven (CC0).
import * as THREE from "./vendor/three.module.min.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { RoundedBoxGeometry } from "./vendor/RoundedBoxGeometry.js";

const V3 = THREE.Vector3;
// Small repeatable random numbers so the shed looks the same every time
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- Textures drawn in code: color, plus a normal map made from a height field ----------
function makeMaps(w, h, height, shade, strength) {
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = height(x, y);
  const mk = fill => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), d = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fill(d.data, (y * w + x) * 4, x, y);
    g.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    return t;
  };
  const map = mk((d, i, x, y) => { const s = Math.max(0, Math.min(255, shade(x, y, H[y * w + x]) * 255)); d[i] = d[i + 1] = d[i + 2] = s; d[i + 3] = 255; });
  map.colorSpace = THREE.SRGBColorSpace;
  const at = (x, y) => H[((y + h) % h) * w + (x + w) % w];
  const normalMap = mk((d, i, x, y) => {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(nx, ny, 1);
    d[i] = (nx / l * .5 + .5) * 255; d[i + 1] = (ny / l * .5 + .5) * 255; d[i + 2] = (1 / l * .5 + .5) * 255; d[i + 3] = 255;
  });
  return { map, normalMap };
}
// Value noise that tiles
function noise(w, h, cx, cy, seed) {
  const r = rng(seed), G = Array.from({ length: cx * cy }, r), s = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / w * cx, fy = y / h * cy, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const g = (a, b) => G[((b % cy + cy) % cy) * cx + (a % cx + cx) % cx];
    return (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty;
  };
}
function textures() {
  const N = 512;
  // Siding: 4 ft square, a groove every 8 inches, embossed wood grain
  const grain = noise(N, N, 150, 9, 1), grain2 = noise(N, N, 60, 5, 2), blot = noise(N, N, 5, 4, 3);
  const groove = x => { const p = (x % (N / 6)) / (N / 6); return p < .05 ? 1 : p < .075 ? (.075 - p) / .025 : 0; };
  const siding = makeMaps(N, N, (x, y) => grain(x, y) * .5 + grain2(x, y) * .5 - groove(x) * 3,
    (x, y) => (.97 + (grain(x, y) - .5) * .02 + (blot(x, y) - .5) * .035) * (1 - groove(x) * .42), .42);
  // Trim and door boards: fine paint texture
  const fine = noise(256, 256, 70, 6, 5), fine2 = noise(256, 256, 6, 5, 6);
  const trim = makeMaps(256, 256, (x, y) => fine(x, y) * .35, (x, y) => .98 + (fine2(x, y) - .5) * .025, .35);
  // Shingles: one course, 8 ft wide. Random tab widths and tones, granules
  const W = 1024, Hh = 96, r = rng(9), tabs = []; let px = 0;
  while (px < W) { const w = 26 + r() * 52; tabs.push([px, Math.min(W, px + w), .5 + r() * .5, r() > .5]); px += w; }
  const tabOf = x => tabs.find(t => x >= t[0] && x < t[1]), gr = noise(W, Hh, 512, 48, 10), gr2 = noise(W, Hh, 128, 12, 11);
  const shingle = makeMaps(W, Hh, (x, y) => { const t = tabOf(x); return gr(x, y) * .7 + (t[3] ? .9 : 0) - (x - t[0] < 2 ? .8 : 0); },
    (x, y) => { const t = tabOf(x); return (t[2] + (gr(x, y) - .5) * .42 + (gr2(x, y) - .5) * .16) * (x - t[0] < 2 && t[3] ? .6 : 1) * (y < 12 ? .72 : 1); }, 1);
  // Lumber
  const w1 = noise(256, 256, 8, 90, 13), w2 = noise(256, 256, 3, 14, 14);
  const wood = makeMaps(256, 256, (x, y) => w1(x, y) * .6, (x, y) => .78 + (w1(x, y) - .5) * .28 + (w2(x, y) - .5) * .25, 1);
  const c1 = noise(256, 256, 120, 120, 15), c2 = noise(256, 256, 9, 9, 16);
  const concrete = makeMaps(256, 256, (x, y) => c1(x, y) * .6, (x, y) => .82 + (c1(x, y) - .5) * .18 + (c2(x, y) - .5) * .16, 1);
  siding.map.repeat.set(.25, .25); siding.normalMap.repeat.set(.25, .25);
  return { siding, trim, shingle, wood, concrete };
}

// ---------- Backyard panorama projected onto the lawn and a dome ----------
const PROJ = `
  uniform sampler2D pano; uniform float eye; uniform float turn; uniform float gain; uniform float soft; varying vec3 vP;
  void main() {
    vec3 d = normalize(vP - vec3(0.0, eye, 0.0));
    vec2 uv = vec2(fract(atan(d.z, d.x) / 6.2831853 + turn), asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5);
    vec2 w = vec2(fract(uv.x + 0.5), uv.y);
    vec3 c = textureGrad(pano, uv, dFdx(w) * soft, dFdy(w) * soft).rgb;
    gl_FragColor = vec4(c * gain, 1.0);
  }`;

export function createDesigner(el, opts = {}) {
  const phone = matchMedia("(max-width: 800px), (pointer: coarse)").matches;
  const FRAMES = opts.frames || (phone ? 28 : 64);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: !!opts.keep });
  renderer.setPixelRatio(opts.ratio || Math.min(devicePixelRatio, phone ? 1.75 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enablePan: false, enableZoom: false, minPolarAngle: 1.0, maxPolarAngle: 1.5, rotateSpeed: .7 });
  renderer.domElement.style.touchAction = "pan-y";

  const EYE = 9.5, R = 62, TURN = .69;
  const skyU = { pano: { value: null }, eye: { value: EYE }, turn: { value: TURN }, gain: { value: 1 } };
  const VERT = "varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";
  const projMat = (side, soft) => new THREE.ShaderMaterial({ uniforms: { ...skyU, soft: { value: soft } }, vertexShader: VERT, fragmentShader: PROJ, side, depthWrite: true });
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2), projMat(THREE.DoubleSide, 1));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), projMat(THREE.BackSide, opts.soft || 4));
  const shadowPlane = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .62, color: 0x0a1204 }));
  shadowPlane.position.y = .02; shadowPlane.receiveShadow = true;
  lawn.visible = dome.visible = shadowPlane.visible = false;
  scene.add(lawn, dome, shadowPlane);

  const mkLight = (color, intensity) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.castShadow = true;
    const m = phone ? 1024 : 2048;
    l.shadow.mapSize.set(m, m);
    Object.assign(l.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 5, far: 110 });
    l.shadow.normalBias = .035; l.shadow.bias = -.0004; l.shadow.radius = 2;
    scene.add(l, l.target);
    l.target.position.set(0, 3, 0);
    return l;
  };
  const SUN = new V3(.24, .74, .63).normalize();
  const sun = mkLight(0xfff1dc, 4.1), sky = mkLight(0xeaf0f8, 2.3);

  const tex = textures();
  const std = (color, maps, o = {}) => new THREE.MeshStandardMaterial({ color, ...(maps && { map: maps.map, normalMap: maps.normalMap }), roughness: .78, metalness: 0, envMapIntensity: .42, ...o });

  let shed = null;
  function build(o) {
    if (shed) { scene.remove(shed); shed.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); }); }
    shed = new THREE.Group();
    const r = rng(77);
    const L = o.length, W = o.width, slant = o.style === "slant", base = .85, wallH = 7, back = 7, front = slant ? 9 : wallH, rise = slant ? -2 : W / 2 * .5, over = .42;
    const M = {
      wall: std(o.wall, tex.siding, { side: THREE.DoubleSide }), trim: std(o.trim, tex.trim, { roughness: .55 }), door: std(o.door, tex.siding),
      doorFlat: std(o.door, tex.trim, { roughness: .6 }), roof: std(o.roof, tex.shingle, { roughness: .95, envMapIntensity: .6, side: THREE.DoubleSide }),
      wood: std("#c39a66", tex.wood), post: std("#a0683c", tex.wood), block: std("#b5b3ad", tex.concrete, { roughness: .95 }), slab: std("#c8c4ba", tex.concrete, { roughness: .9 }),
      metal: std("#141414", null, { roughness: .42, metalness: .55, envMapIntensity: 1 }), dark: std("#0d1114", null, { roughness: 1, envMapIntensity: 0 }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#1a242c", roughness: .04, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, reflectivity: .9, envMapIntensity: 1.5 }),
      pvc: std("#f3f2ee", null, { roughness: .5 })
    };
    M.door.normalScale.set(1, 1);
    const add = (geo, mat, x, y, z, parent = shed) => { const k = new THREE.Mesh(geo, mat); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; parent.add(k); return k; };
    const box = (w, h, d, mat, x, y, z, parent) => add(new RoundedBoxGeometry(w, h, d, 1, Math.min(.022, w / 4, h / 4, d / 4)), mat, x, y, z, parent);
    const flat = (pts, mat, x, y, z, parent) => add(new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p)))), mat, x, y, z, parent);
    const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

    // Footings and floor frame
    for (const bx of [-L / 2 + .8, 0, L / 2 - .8]) for (const bz of [-W / 2 + .6, 0, W / 2 - .6]) box(1.33, .5, .67, M.block, bx, .2, bz);
    box(L - .06, .4, W - .06, M.wood, 0, .64, 0);

    // Walls
    const wall = (pts, x, z, ry) => { flat(pts, M.wall, x, base, z).rotation.y = ry; };
    wall([[-L / 2, 0], [L / 2, 0], [L / 2, front], [-L / 2, front]], 0, W / 2, 0);
    wall([[-L / 2, 0], [L / 2, 0], [L / 2, back], [-L / 2, back]], 0, -W / 2, Math.PI);
    const end = slant ? [[-W / 2, 0], [W / 2, 0], [W / 2, back], [-W / 2, front]] : [[-W / 2, 0], [W / 2, 0], [W / 2, wallH], [0, wallH + rise], [-W / 2, wallH]];
    wall(end, L / 2, 0, Math.PI / 2);
    wall(slant ? end.map(([a, b]) => [-a, b]).reverse() : end, -L / 2, 0, -Math.PI / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const h = sz > 0 ? front : back;
      box(.36, h, .07, M.trim, sx * (L / 2 - .15), base + h / 2, sz * (W / 2 + .035));
      box(.07, h, .4, M.trim, sx * (L / 2 + .035), base + h / 2, sz * (W / 2 - .13));
    }
    for (const sz of [-1, 1]) box(L, .3, .06, M.trim, 0, base + (sz > 0 ? front : back) - .15, sz * (W / 2 + .03));

    // Roof: deck, fascia, then real overlapping rows of shingles
    const slab = (z1, y1, z2, y2, len, x = 0) => { // 1 is the high edge, 2 the low edge
      const dz = z2 - z1, dy = y2 - y1, run = Math.hypot(dz, dy);
      const g = new THREE.Group();
      g.position.set(x, (y1 + y2) / 2, (z1 + z2) / 2);
      g.rotation.x = -Math.atan2(dy, dz);
      shed.add(g);
      const low = dz > 0 ? 1 : -1; // local +z points from edge 1 to 2 when dz > 0
      const flip = dz < 0;
      if (flip) g.rotation.x = -Math.atan2(-dy, -dz);
      box(len - .06, .07, run - .06, M.trim, 0, .06, 0, g);
      box(len, .34, .07, M.trim, 0, -.02, low * (run / 2 - .02), g);
      for (const s of [-1, 1]) box(.07, .34, run, M.trim, s * (len / 2 - .02), -.02, 0, g);
      const pos = [], uv = [], idx = [], rows = Math.max(3, Math.round(run / .46)), e = run / rows, t = .045, hl = len / 2 + .06;
      for (let i = 0; i < rows; i++) {
        const zl = low * (run / 2 + .06 - i * e), zh = low * (run / 2 + .06 - (i + 1) * e - (i === rows - 1 ? 0 : .04)), off = r(), k = pos.length / 3;
        const yl = .1 + t, yh = .1;
        pos.push(-hl, yl, zl, hl, yl, zl, hl, yh + .012, zh, -hl, yh + .012, zh, -hl, yl, zl, hl, yl, zl, hl, yl - t - .02, zl, -hl, yl - t - .02, zl);
        uv.push(off, 0.0, off + len / 8, 0.0, off + len / 8, 1, off, 1, off, 0, off + len / 8, 0, off + len / 8, .06, off, .06);
        if (low > 0) idx.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 4, k + 7, k + 6, k + 4, k + 6, k + 5);
        else idx.push(k, k + 2, k + 1, k, k + 3, k + 2, k + 4, k + 6, k + 7, k + 4, k + 5, k + 6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      add(geo, M.roof, 0, 0, 0, g);
    };
    if (slant) {
      const k = 2 / W;
      slab(W / 2 + over, base + front + k * over, -W / 2 - over, base + back - k * over, L + over * 2);
    } else {
      const k = rise / (W / 2), yr = base + wallH + rise, ye = base + wallH - k * over;
      slab(0, yr, W / 2 + over, ye, L + over * 2);
      slab(0, yr, -W / 2 - over, ye, L + over * 2);
      const n = Math.round((L + over * 2) / .75), step = (L + over * 2) / n, a = Math.atan(k);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const q = add(new THREE.BoxGeometry(step + .1, .035, .48), M.roof, -(L + over * 2) / 2 + step * (i + .5), yr + .13 - .06 + (i % 2) * .008, s * .21);
        q.rotation.x = s * a;
      }
      // Gable vents
      for (const s of [-1, 1]) if (rise > 1.4) {
        const y = base + wallH + rise * .3;
        box(.06, .7, 1.25, M.pvc, s * (L / 2 + .03), y, 0);
        for (let i = 0; i < 4; i++) { const b = box(.07, .035, 1.0, M.trim, s * (L / 2 + .07), y - .24 + i * .16, 0); b.rotation.z = s * .6; }
        for (let i = 0; i < 4; i++) box(.02, .07, 1.0, M.dark, s * (L / 2 + .062), y - .2 + i * .16, 0);
      }
    }

    // Openings are built facing +z, then placed on a wall
    const place = (side, u, fn) => {
      const g = new THREE.Group();
      if (side === "front") g.position.set(u, base, W / 2);
      if (side === "right") { g.position.set(L / 2, base, -u); g.rotation.y = Math.PI / 2; }
      if (side === "left") { g.position.set(-L / 2, base, u); g.rotation.y = -Math.PI / 2; }
      shed.add(g); fn(g);
    };
    const casing = (g, w, h, x, y, t = .3, d = .09) => {
      box(w + t * 2, t, d, M.trim, x, y + h / 2 + t / 2, d / 2, g); box(w + t * 2, t, d + .04, M.trim, x, y - h / 2 - t / 2, d / 2 + .02, g);
      for (const s of [-1, 1]) box(t, h, d, M.trim, x + s * (w / 2 + t / 2), y, d / 2, g);
    };
    const pane = (g, w, h, x, y, cols = 2, rows = 2, t = .28) => {
      casing(g, w, h, x, y, t);
      flat(rect(w, h), M.glass, x, y, .03, g).castShadow = false;
      for (const s of [-1, 1]) { box(.07, h, .06, M.pvc, x + s * (w / 2 - .035), y, .05, g); box(w, .07, .06, M.pvc, x, y + s * (h / 2 - .035), .05, g); }
      for (let i = 1; i < cols; i++) box(.045, h, .04, M.pvc, x - w / 2 + i * w / cols, y, .045, g);
      for (let i = 1; i < rows; i++) box(w, i * 2 === rows ? .09 : .045, .045, M.pvc, x, y - h / 2 + i * h / rows, .046, g);
    };
    const flowers = (g, w) => {
      box(w, .5, .5, M.doorFlat, 0, 2.62, .28, g); box(w + .1, .09, .58, M.trim, 0, 2.86, .29, g);
      const leaf = new THREE.IcosahedronGeometry(.085, 1), cols = ["#3f6b2c", "#54863a", "#35592a", "#cf3d4c", "#e8b63d", "#f0e6e8", "#d85a86"].map(c => std(c, null, { roughness: .9 }));
      for (let i = 0; i < 90; i++) {
        const c = i < 55 ? i % 3 : 3 + i % 4, m = add(leaf, cols[c], (r() - .5) * (w - .15), 2.92 + r() * (c < 3 ? .2 : .34), .28 + (r() - .5) * .48, g);
        m.rotation.set(r() * 3, r() * 3, r() * 3); m.scale.setScalar(.6 + r() * .7);
      }
    };
    const win = g => {
      pane(g, 1.75, 2.7, 0, 4.5, 2, 4);
      if (o.shutters) for (const s of [-1, 1]) {
        box(.8, 3.25, .08, M.doorFlat, s * 1.72, 4.5, .05, g);
        for (const y of [3.75, 5.25]) box(.5, 1.15, .05, M.doorFlat, s * 1.72, y, .1, g);
      }
      if (o.boxes) flowers(g, 2.1);
    };
    const leaf = (g, w, h, x) => {
      const y0 = .12;
      if (o.doors === "french") {
        for (const s of [-1, 1]) box(.38, h, .12, M.doorFlat, x + s * (w / 2 - .19), h / 2 + y0, .08, g);
        for (const [y, hh] of [[.45, .8], [h - .22, .45]]) box(w - .7, hh, .12, M.doorFlat, x, y + y0, .08, g);
        const gw = w - .76, gh = h - 1.28, gy = .86 + gh / 2 + y0;
        flat(rect(gw, gh), M.glass, x, gy, .07, g).castShadow = false;
        box(.06, gh, .05, M.doorFlat, x, gy, .1, g);
        for (let i = 1; i < 5; i++) box(gw, .06, .05, M.doorFlat, x, gy - gh / 2 + i * gh / 5, .1, g);
        return;
      }
      flat(rect(w, h), M.door, x, h / 2 + y0, .09, g);
      box(w, h, .07, M.doorFlat, x, h / 2 + y0, .05, g);
      for (const s of [-1, 1]) box(.34, h, .07, M.trim, x + s * (w / 2 - .17), h / 2 + y0, .125, g);
      for (const y of [.18, h * .46, h - .18]) box(w - .66, .34, .07, M.trim, x, y + y0, .125, g);
      if (o.transom) {
        const gw = w - .68, y = h - .78 + y0;
        box(gw, .86, .05, M.trim, x, y, .12, g);
        for (let i = 0; i < 3; i++) { const pw = gw / 3 - .1; flat(rect(pw, .66), M.glass, x + (i - 1) * gw / 3, y, .152, g).castShadow = false; }
      }
    };
    const doorW = o.doors === "single" ? 3 : 5, doorH = 6.35;
    const door = g => {
      casing(g, doorW + .06, doorH, 0, doorH / 2 + .1, .33, .1);
      flat(rect(doorW + .1, doorH + .1), M.dark, 0, doorH / 2 + .1, .012, g);
      if (o.doors === "single") leaf(g, 2.96, doorH - .04, 0);
      else { leaf(g, 2.47, doorH - .04, -1.255); leaf(g, 2.47, doorH - .04, 1.255); }
      if (o.doors !== "french") for (const s of o.doors === "single" ? [-1] : [-1, 1]) for (const y of [.42, 3.1, 6.15]) {
        box(.95, .11, .03, M.metal, s * (doorW / 2 - .32), y, .178, g); box(.16, .36, .035, M.metal, s * (doorW / 2 + .06), y, .12, g);
        for (let i = 0; i < 3; i++) { const b = add(new THREE.SphereGeometry(.026, 8, 6), M.metal, s * (doorW / 2 - .05 - i * .3), y, .195, g); b.scale.z = .5; }
      }
      const hx = o.doors === "single" ? 1.2 : .17;
      box(.16, .42, .03, M.metal, hx, 3.3, .18, g);
      const bar = add(new THREE.CapsuleGeometry(.03, .26, 4, 8), M.metal, hx, 3.32, .28, g); bar.rotation.z = Math.PI / 2;
      const stem = add(new THREE.CylinderGeometry(.025, .025, .12, 8), M.metal, hx, 3.32, .23, g); stem.rotation.x = Math.PI / 2;
      if (o.ramp) {
        const n = 8, len = 3.9, g2 = new THREE.Group();
        g2.position.set(0, 0, .06); g2.rotation.x = Math.atan2(base - .1, len); g.add(g2);
        for (let i = 0; i < n; i++) box(doorW + .2, .11, len / n - .025, M.wood, 0, -.06, (i + .5) * len / n, g2);
        for (const s of [-1, 1]) box(.14, .4, len - .3, M.wood, s * doorW / 2, -.28, len / 2 - .15, g2);
      }
    };
    const onEnd = o.doorSide === "end";
    place(onEnd ? "right" : "front", 0, door);
    if (o.windows >= 2) {
      if (onEnd) for (const s of [-1, 1]) place("front", s * L / 4, win);
      else {
        const room = (L - doorW - .8) / 2;
        if (room >= 2.9) for (const s of [-1, 1]) place("front", s * (doorW / 2 + .4 + room / 2), win);
        else { place("right", 0, win); place("left", 0, win); }
      }
    }
    if (o.windows >= 4) {
      place("left", 0, win);
      if (onEnd) { if ((W - doorW) / 2 >= 3.2) for (const s of [-1, 1]) place("right", s * (doorW / 2 + (W - doorW) / 4 + .2), win); }
      else place("right", 0, win);
    }

    if (o.dormer && !slant) {
      const dw = Math.min(L * .62, 9.5), zf = W * .3, k = rise / (W / 2), yRoof = base + wallH + (W / 2 - zf) * k;
      const h = Math.max(1.6, rise * .55), top = yRoof + h;
      for (const s of [-1, 1]) { const side = flat([[0, yRoof - .6], [zf, yRoof - .6], [zf, top], [0, top + .3]], M.wall, s * dw / 2, 0, 0); side.rotation.y = -Math.PI / 2; }
      flat(rect(dw, h + .6), M.wall, 0, top - h / 2 - .3, zf);
      for (const s of [-1, 1]) box(.3, h + .5, .07, M.trim, s * (dw / 2 - .13), top - h / 2 - .25, zf + .035);
      const g = new THREE.Group(); g.position.set(0, 0, zf); shed.add(g);
      const n = Math.max(2, Math.round(dw / 2.5)), pw = (dw - .9) / n;
      for (let i = 0; i < n; i++) pane(g, pw - .42, .78, (i - (n - 1) / 2) * pw, top - h / 2 + .02, 3, 1, .2);
      slab(-.1, top + .38, zf + .55, top - .02, dw + .8);
    }
    if (o.porch) {
      const d = 5, y = base + front + .12, zf = W / 2;
      slab(zf - .05, y, zf + d + .4, y - .95, L + .6);
      const n = Math.max(2, Math.round(L / 7) + 1), ph = y - .95 - .32;
      for (let i = 0; i < n; i++) box(.46, ph, .46, M.post, -L / 2 + .4 + i * (L - .8) / (n - 1), ph / 2 + .2, zf + d - .25);
      box(L + .1, .4, .2, M.post, 0, ph + .12, zf + d - .25);
      box(L + .4, .24, d + .1, M.slab, 0, .1, zf + d / 2 + .05);
    }

    // Grass blades tucked against the base so it sits in the lawn
    const blade = new THREE.BufferGeometry();
    blade.setAttribute("position", new THREE.Float32BufferAttribute([-.014, 0, 0, .014, 0, 0, .006, 1, .12], 3));
    blade.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const count = phone ? 3500 : 8000, grass = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide, envMapIntensity: .6 }), count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), zMax = W / 2 + (o.porch ? 5.15 : 0);
    let made = 0;
    for (let i = 0; i < count * 3 && made < count; i++) {
      const spread = Math.pow(r(), 2.2) * 2.6, side = Math.floor(r() * 4);
      let x, z;
      if (side < 2) { x = (r() - .5) * (L + 4); z = side ? zMax - .35 + spread : -W / 2 + .35 - spread; }
      else { z = -W / 2 + r() * (zMax + W / 2 + 2) - 1; x = side === 2 ? L / 2 - .35 + spread : -L / 2 + .35 - spread; }
      if (o.ramp && !onEnd && Math.abs(x) < doorW / 2 + .15 && z > W / 2 && z < W / 2 + 3.9) continue;
      if (o.ramp && onEnd && Math.abs(z) < doorW / 2 + .15 && x > L / 2 && x < L / 2 + 3.9) continue;
      const h = (.1 + r() * .2) * (1.25 - spread * .28);
      q.setFromEuler(new THREE.Euler((r() - .5) * .7, r() * 6.3, (r() - .5) * .7));
      m4.compose(new V3(x, 0, z), q, new V3(1, h, 1));
      grass.setMatrixAt(made, m4);
      grass.setColorAt(made, col.setHSL(.235 + r() * .05, .5 + r() * .16, .17 + r() * .12));
      made++;
    }
    grass.count = made; grass.receiveShadow = true;
    shed.add(grass);

    scene.add(shed);
    const target = new V3(0, base + (slant ? 3.6 : 3.3 + rise / 4), o.porch ? 1.2 : 0);
    const size = Math.hypot(L, W + (o.porch ? 5 : 0));
    const dist = Math.min(R - 12, Math.max(21, size * 1.5 + 9) * Math.max(1, 1.3 / camera.aspect));
    const dir = camera.position.clone().sub(controls.target);
    if (!build.done) dir.set(Math.sin(.6), .13, Math.cos(.6));
    build.done = true; build.dist = dist;
    controls.target.copy(target);
    camera.position.copy(target).add(dir.normalize().multiplyScalar(dist));
    controls.update();
    restart();
  }

  // ---------- Rendering: instant while moving, then many soft-light passes averaged when still ----------
  const rt = (samples) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  const frame = rt(4); let accA = rt(0), accB = rt(0);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
  const qv = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }";
  const mixMat = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } }, vertexShader: qv, depthTest: false, depthWrite: false,
    fragmentShader: "uniform sampler2D a,b; uniform float k; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(a,vUv), min(texture2D(b,vUv), vec4(8.0)), k); }" });
  const outMat = new THREE.ShaderMaterial({ uniforms: { a: { value: null } }, vertexShader: qv, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D a; varying vec2 vUv;
      void main(){ vec3 c = texture2D(a, vUv).rgb;
        c = mix(c, 0.7 + 0.3 * (1.0 - exp(-(c - 0.7) / 0.3)), step(0.7, c)); // soft highlights
        vec2 p = vUv - 0.5; c *= 1.06 - 0.2 * dot(p, p);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
  const quad = new THREE.Mesh(quadGeo, mixMat), qs = new THREE.Scene(); qs.add(quad); quad.frustumCulled = false;
  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qs, quadCam); };
  const halton = (i, b) => { let f = 1, s = 0; while (i > 0) { f /= b; s += f * (i % b); i = Math.floor(i / b); } return s; };
  const aim = (l, d) => l.position.copy(d).multiplyScalar(55).add(l.target.position);
  const t1 = new V3().crossVectors(SUN, new V3(0, 1, 0)).normalize(), t2 = new V3().crossVectors(SUN, t1);
  let n = 0, raf = 0, w = 0, h = 0, running = true, onDone = null;
  function step() {
    raf = 0;
    if (!w || !shed) return;
    if (n === 0) { aim(sun, SUN); aim(sky, SUN); camera.clearViewOffset(); }
    else {
      const a = halton(n, 2) * 6.2832, s = Math.sqrt(halton(n, 3)) * .03;
      aim(sun, SUN.clone().addScaledVector(t1, Math.cos(a) * s).addScaledVector(t2, Math.sin(a) * s).normalize());
      const u = halton(n, 5), ph = halton(n, 7) * 6.2832, up = .12 + .88 * Math.sqrt(1 - u), ring = Math.sqrt(1 - up * up);
      aim(sky, new V3(Math.cos(ph) * ring, up, Math.sin(ph) * ring));
      camera.setViewOffset(w, h, halton(n, 2) - .5, halton(n, 3) - .5, w, h);
    }
    renderer.setRenderTarget(frame); renderer.render(scene, camera);
    if (n <= 1) { mixMat.uniforms.k.value = 1; } else mixMat.uniforms.k.value = 1 / n;
    mixMat.uniforms.a.value = accA.texture; mixMat.uniforms.b.value = frame.texture;
    pass(mixMat, accB); [accA, accB] = [accB, accA];
    outMat.uniforms.a.value = accA.texture;
    // Keep the instant view up until a few soft passes are in, so it never flashes noisy
    if (n === 0 || n > 10 || n >= FRAMES) pass(outMat, null);
    camera.clearViewOffset();
    n++;
    if (n <= FRAMES && running) raf = requestAnimationFrame(step); else if (n > FRAMES) onDone?.();
  }
  function restart() { n = 0; if (!raf && running) raf = requestAnimationFrame(step); }
  controls.addEventListener("change", restart);
  // Stop drawing when scrolled away
  new IntersectionObserver(es => { running = es[0].isIntersecting; if (running && n <= FRAMES && !raf) raf = requestAnimationFrame(step); }).observe(el);

  let last = null;
  const resize = () => {
    w = el.clientWidth; h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    for (const t of [frame, accA, accB]) t.setSize(s.x, s.y);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (last) build(last);
  };
  new ResizeObserver(resize).observe(el);
  resize();

  // Plain sky until the backyard photo arrives
  scene.background = new THREE.Color(0xbfd6e6);
  const ready = new Promise(done => {
    const big = !phone && renderer.capabilities.maxTextureSize >= 8192;
    new THREE.TextureLoader().load(`images/scene/backyard-${big ? 6144 : 4096}.jpg`, t => {
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
      skyU.pano.value = t;
      lawn.visible = dome.visible = shadowPlane.visible = true;
      const eq = t.clone(); eq.mapping = THREE.EquirectangularReflectionMapping; eq.needsUpdate = true;
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = pm.fromEquirectangular(eq).texture;
      pm.dispose(); eq.dispose();
      scene.background = null;
      restart(); done(true);
    }, undefined, () => { scene.environment = null; scene.add(new THREE.HemisphereLight(0xffffff, 0x9fae86, 1.2)); shadowPlane.visible = true; restart(); done(false); });
  });
  return {
    ready,
    update(o) { last = { ...o }; build(last); },
    view(name) {
      const a = { front: 0, corner: .6, side: 1.4 }[name];
      camera.position.copy(controls.target).add(new V3(Math.sin(a), name === "corner" ? .13 : .06, Math.cos(a)).normalize().multiplyScalar(build.dist));
      controls.update(); restart();
    },
    snapshot() { pass(outMat, null); return renderer.domElement.toDataURL("image/jpeg", .85); },
    finished() { return n > FRAMES; },
    set done(f) { onDone = f; },
    camera, controls, restart, skyU
  };
}
