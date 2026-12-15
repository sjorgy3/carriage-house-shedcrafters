// Photo-style 3D shed. Units are feet. x runs along the front (length), z along the depth (width).
// The yard (sky, lawn, distant trees) is drawn in code; framing.js builds the structure.
import * as THREE from "./vendor/three.module.min.js";
import { spec, frameShed, DECK, D6 } from "./framing.js";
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
  // Framing lumber: long grain, 2 ft per tile (framing pieces are mapped in feet)
  const g1 = noise(512, 512, 4, 170, 21), g2 = noise(512, 512, 3, 26, 22), g3 = noise(512, 512, 12, 4, 23);
  const lumber = makeMaps(512, 512, (x, y) => g1(x, y) * .4, (x, y) => .88 + (g1(x, y) - .5) * .1 + (g2(x, y) - .5) * .14 + (g3(x, y) - .5) * .06, .3);
  for (const t of [lumber.map, lumber.normalMap]) t.repeat.set(.5, .5);
  const lumberV = { map: lumber.map.clone(), normalMap: lumber.normalMap.clone() };
  for (const t of [lumberV.map, lumberV.normalMap]) { t.rotation = Math.PI / 2; t.needsUpdate = true; }
  for (const t of [concrete.map, concrete.normalMap]) t.repeat.set(.6, .6);
  return { siding, trim, shingle, wood, concrete, lumber, lumberV, osb: osbTexture() };
}
// Oriented strand board: overlapping wood flakes, 4 ft per tile
function osbTexture() {
  const N = 512, c = document.createElement("canvas"); c.width = c.height = N;
  const g = c.getContext("2d"), r = rng(31);
  g.fillStyle = "#c9a46c"; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 2600; i++) {
    const x = r() * N, y = r() * N, w = 14 + r() * 40, h = 4 + r() * 9, a = r() * Math.PI;
    g.fillStyle = `hsla(${32 + r() * 8}, ${38 + r() * 20}%, ${52 + r() * 22}%, .85)`;
    // stamp it again across the edges so the texture tiles
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      if (x + dx < -40 || x + dx > N + 40 || y + dy < -40 || y + dy > N + 40) continue;
      g.setTransform(1, 0, 0, 1, x + dx, y + dy); g.rotate(a); g.fillRect(-w / 2, -h / 2, w, h);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(.25, .25);
  return { map: t };
}

// ---------- The yard: sky, lawn and a distant tree line, all drawn in code ----------
const NOISE = `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }`;
const SKY = `${NOISE}
  uniform vec3 sunDir, haze, zenith, horizon; varying vec3 vP;
  void main() {
    vec3 d = normalize(vP - cameraPosition);
    float y = max(d.y, 0.0), sd = max(dot(d, sunDir), 0.0);
    vec3 c = mix(horizon, zenith, pow(y, 0.5));
    c += vec3(1.0, 0.86, 0.62) * (pow(sd, 5.0) * 0.16 + pow(sd, 400.0) * 3.0);
    vec2 uv = d.xz / (y + 0.14) * 1.1;
    float cl = smoothstep(0.5, 0.82, fbm(uv + vec2(4.0, 1.5))) * smoothstep(0.02, 0.3, y);
    c = mix(c, vec3(0.92, 0.93, 0.95) * (0.82 + 0.3 * sd), cl * 0.7);
    c = mix(c, haze, exp(-y * 9.0) * 0.85);
    // far mountains on the horizon (high on one side, foothills elsewhere)
    vec2 ring = vec2(cos(atan(d.z, d.x)), sin(atan(d.z, d.x)));
    float big = smoothstep(-0.2, 0.9, dot(ring, normalize(vec2(-0.55, -0.85))));
    float ridge = 0.02 + (0.02 + 0.15 * big) * pow(fbm(ring * 2.2 + 9.0), 1.3) * 1.5 + 0.012 * (vnoise(ring * 45.0) - 0.5) * big;
    if (d.y < ridge) {
      float hgt = clamp(d.y / max(ridge, 0.001), 0.0, 1.0);
      float shade = 0.85 + 0.3 * vnoise(ring * 60.0 + d.y * 80.0); // gullies and ridges
      vec3 m = mix(haze, vec3(0.36, 0.44, 0.54) * shade, 0.35 + 0.35 * big);
      m = mix(m, vec3(0.82, 0.86, 0.92), smoothstep(0.86, 1.0, hgt) * smoothstep(0.1, 0.14, ridge) * 0.45); // snow on the peaks
      c = mix(haze, m, 0.5 + 0.5 * hgt);
    }
    gl_FragColor = vec4(c, 1.0);
  }`;
const LAWN = `${NOISE}
  uniform vec3 haze, light; varying vec3 vP;
  void main() {
    vec2 p = vP.xz;
    float macro = fbm(p * 0.025), mid = fbm(p * 0.3 + 7.0);
    vec3 c = mix(vec3(0.07, 0.12, 0.028), vec3(0.15, 0.22, 0.055), clamp(macro * 1.1 + mid * 0.6 - 0.4, 0.0, 1.0));
    c = mix(c, vec3(0.2, 0.22, 0.08), smoothstep(0.62, 0.8, fbm(p * 0.09 + 3.0)) * 0.35); // a few drier patches
    // freshly mowed stripes, 5 ft wide
    float st = smoothstep(0.42, 0.58, abs(fract(p.x / 10.0 + 0.25) - 0.5) * 2.0);
    c *= 0.94 + 0.12 * st;
    // blades up close, faded out where they'd shimmer
    float fw = length(fwidth(p)), blades = vnoise(p * vec2(9.0, 26.0)) * 0.5 + vnoise(p * vec2(23.0, 7.0)) * 0.5;
    c *= mix(1.0, 0.72 + 0.56 * blades, 1.0 - smoothstep(0.02, 0.09, fw));
    c *= light;
    float dist = length(vP - cameraPosition);
    c = mix(c, haze, 1.0 - exp(-pow(dist / 260.0, 1.4)));
    gl_FragColor = vec4(c, 1.0);
  }`;
const VERT = "varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";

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
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enablePan: false, enableZoom: false, minPolarAngle: 1.0, maxPolarAngle: 1.5, rotateSpeed: .7 });
  renderer.domElement.style.touchAction = "pan-y";

  const SUN = new V3(.24, .74, .63).normalize();
  const haze = new THREE.Color(0xbfcdd8), U = {
    sunDir: { value: SUN }, haze: { value: haze }, zenith: { value: new THREE.Color(0x5d8fc9) }, horizon: { value: new THREE.Color(0xc3d3e0) },
    light: { value: new THREE.Color(1.2, 1.18, 1.08) },
  };
  scene.fog = new THREE.FogExp2(haze, .0024);
  const skyMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: SKY, side: THREE.BackSide, depthWrite: false });
  const lawnMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: LAWN });
  const skyGeo = new THREE.SphereGeometry(600, 64, 32), lawnGeo = new THREE.CircleGeometry(600, 160).rotateX(-Math.PI / 2);
  const sky = new THREE.Mesh(skyGeo, skyMat), lawn = new THREE.Mesh(lawnGeo, lawnMat);
  sky.renderOrder = -1;
  const shadowPlane = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .55, color: 0x0a1204 }));
  shadowPlane.position.y = .02; shadowPlane.receiveShadow = true;
  scene.add(sky, lawn, shadowPlane, treeLine());

  // A tree line far off across the yards, softened by the haze
  function treeLine() {
    const r = rng(5), geo = new THREE.IcosahedronGeometry(1, 3), v = new V3(), P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) { // lumpy canopy instead of a smooth ball
      v.fromBufferAttribute(P, i);
      const k = 1 + Math.sin(v.x * 3.1 + 1.7) * Math.sin(v.y * 2.7 + .3) * Math.sin(v.z * 3.3 + 2.1) * .22 + Math.sin(v.x * 5.3) * Math.sin(v.y * 4.9 + 1) * Math.sin(v.z * 5.7) * .07;
      v.multiplyScalar(k); if (v.y < -.35) v.y = -.35 - (v.y + .35) * .3;
      P.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const n = phone ? 1100 : 2000, mat = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .6 });
    const trees = new THREE.InstancedMesh(geo, mat, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    let i = 0;
    while (i < n) {
      const a = r() * Math.PI * 2, d = 330 + r() * 220, cx = Math.cos(a) * d, cz = Math.sin(a) * d, tall = 16 + r() * 22, wide = 7 + r() * 9;
      const parts = 6 + Math.floor(r() * 8);
      for (let k = 0; k < parts && i < n; k++, i++) {
        const s = wide * (.45 + r() * .45), y = Math.max(s * .7, tall * (.3 + r() * .6));
        q.setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
        m4.compose(new V3(cx + (r() - .5) * wide * 2.2, y, cz + (r() - .5) * wide * 2.2), q, new V3(s, s * (.85 + r() * .35), s));
        trees.setMatrixAt(i, m4);
        trees.setColorAt(i, col.setHSL(.24 + r() * .08, .3 + r() * .2, .07 + r() * .07));
      }
    }
    return trees;
  }

  const mkLight = (color, intensity) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.castShadow = true;
    const m = phone ? 1024 : 2048;
    l.shadow.mapSize.set(m, m);
    Object.assign(l.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 5, far: 110 });
    l.shadow.normalBias = .035; l.shadow.bias = -.0004; l.shadow.radius = 2;
    scene.add(l, l.target);
    l.target.position.set(0, 3, 0);
    return l;
  };
  const sun = mkLight(0xfff1dc, 4.1), skyLight = mkLight(0xeaf0f8, 2.3);

  // Reflections and soft fill light come from the same sky and lawn
  {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(skyGeo, skyMat), new THREE.Mesh(lawnGeo, lawnMat));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, .02).texture;
    pm.dispose();
  }

  const tex = textures();
  const std = (color, maps, o = {}) => new THREE.MeshStandardMaterial({ color, ...(maps && { map: maps.map, normalMap: maps.normalMap }), roughness: .78, metalness: 0, envMapIntensity: .42, ...o });

  let shed = null, framing = false, groups = null;
  function build(o) {
    if (shed) { scene.remove(shed); shed.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); }); }
    shed = new THREE.Group();
    // fin: what you see finished; frm: the framing inside; sh: parts that show either way
    const fin = new THREE.Group(), frm = new THREE.Group(), sh = new THREE.Group();
    shed.add(fin, frm, sh);
    groups = { fin, frm };
    const r = rng(77), S = spec(o);
    const { L, W, slant, base, wallH, back, front, rise, over, heel } = S;
    const eave = wallH + heel, frontTop = front + heel, backTop = back + heel, sb = -(DECK + D6 + .08);
    const M = {
      wall: std(o.wall, tex.siding, { side: THREE.DoubleSide }), trim: std(o.trim, tex.trim, { roughness: .55 }), door: std(o.door, tex.siding),
      doorFlat: std(o.door, tex.trim, { roughness: .6 }), roof: std(o.roof, tex.shingle, { roughness: .95, envMapIntensity: .6, side: THREE.DoubleSide }),
      wood: std("#c39a66", tex.wood), post: std("#a0683c", tex.wood), block: std("#b5b3ad", tex.concrete, { roughness: .95 }), slab: std("#c8c4ba", tex.concrete, { roughness: .9 }),
      metal: std("#141414", null, { roughness: .42, metalness: .55, envMapIntensity: 1 }), dark: std("#0d1114", null, { roughness: 1, envMapIntensity: 0 }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#1a242c", roughness: .04, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, reflectivity: .9, envMapIntensity: 1.5 }),
      pvc: std("#f3f2ee", null, { roughness: .5 }),
      // framing lumber: kiln-dried spruce-pine-fir, and greenish pressure-treated for the floor
      spfH: std("#e6cc9c", tex.lumber, { roughness: .82 }), spfV: std("#e6cc9c", tex.lumberV, { roughness: .82 }),
      ptH: std("#b0a676", tex.lumber, { roughness: .85 }), osb: std("#d8b47c", tex.osb, { roughness: .9 }),
    };
    M.door.normalScale.set(1, 1);
    const add = (geo, mat, x, y, z, parent = fin) => { const k = new THREE.Mesh(geo, mat); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; parent.add(k); return k; };
    const box = (w, h, d, mat, x, y, z, parent) => add(new RoundedBoxGeometry(w, h, d, 1, Math.min(.022, w / 4, h / 4, d / 4)), mat, x, y, z, parent);
    const flat = (pts, mat, x, y, z, parent) => add(new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p)))), mat, x, y, z, parent);
    const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

    // Walls: siding runs from below the floor framing up to the roof
    const wall = (pts, x, z, ry) => { flat(pts, M.wall, x, base, z).rotation.y = ry; };
    wall([[-L / 2, sb], [L / 2, sb], [L / 2, frontTop], [-L / 2, frontTop]], 0, W / 2, 0);
    wall([[-L / 2, sb], [L / 2, sb], [L / 2, backTop], [-L / 2, backTop]], 0, -W / 2, Math.PI);
    const end = slant ? [[-W / 2, sb], [W / 2, sb], [W / 2, backTop], [-W / 2, frontTop]] : [[-W / 2, sb], [W / 2, sb], [W / 2, eave], [0, eave + rise], [-W / 2, eave]];
    wall(end, L / 2, 0, Math.PI / 2);
    wall(slant ? end.map(([a, b]) => [-a, b]).reverse() : end, -L / 2, 0, -Math.PI / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const h = sz > 0 ? frontTop : backTop;
      box(.36, h - sb, .07, M.trim, sx * (L / 2 - .15), base + (h + sb) / 2, sz * (W / 2 + .035));
      box(.07, h - sb, .4, M.trim, sx * (L / 2 + .035), base + (h + sb) / 2, sz * (W / 2 - .13));
    }
    for (const sz of [-1, 1]) box(L, .3, .06, M.trim, 0, base + (sz > 0 ? frontTop : backTop) - .15, sz * (W / 2 + .03));
    // Roof: deck, fascia, then real overlapping rows of shingles
    const slab = (z1, y1, z2, y2, len, x = 0) => { // 1 is the high edge, 2 the low edge
      const dz = z2 - z1, dy = y2 - y1, run = Math.hypot(dz, dy);
      const g = new THREE.Group();
      g.position.set(x, (y1 + y2) / 2, (z1 + z2) / 2);
      g.rotation.x = -Math.atan2(dy, dz);
      fin.add(g);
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
      const k = S.s;
      slab(W / 2 + over, base + frontTop + k * over, -W / 2 - over, base + backTop - k * over, L + over * 2);
    } else {
      const k = S.s, yr = base + eave + rise, ye = base + eave - k * over;
      slab(0, yr, W / 2 + over, ye, L + over * 2);
      slab(0, yr, -W / 2 - over, ye, L + over * 2);
      const n = Math.round((L + over * 2) / .75), step = (L + over * 2) / n, a = Math.atan(k);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const q = add(new THREE.BoxGeometry(step + .1, .035, .48), M.roof, -(L + over * 2) / 2 + step * (i + .5), yr + .13 - .06 + (i % 2) * .008, s * .21);
        q.rotation.x = s * a;
      }
      // Gable vents
      for (const s of [-1, 1]) if (rise > 1.4) {
        const y = base + eave + rise * .3;
        box(.06, .7, 1.25, M.pvc, s * (L / 2 + .03), y, 0);
        for (let i = 0; i < 4; i++) { const b = box(.07, .035, 1.0, M.trim, s * (L / 2 + .07), y - .24 + i * .16, 0); b.rotation.z = s * .6; }
        for (let i = 0; i < 4; i++) box(.02, .07, 1.0, M.dark, s * (L / 2 + .062), y - .2 + i * .16, 0);
      }
    }

    // Openings are built facing +z, then placed on a wall
    const place = (side, u, fn, parent = fin) => {
      const g = new THREE.Group();
      if (side === "front") g.position.set(u, base, W / 2);
      if (side === "right") { g.position.set(L / 2, base, -u); g.rotation.y = Math.PI / 2; }
      if (side === "left") { g.position.set(-L / 2, base, u); g.rotation.y = -Math.PI / 2; }
      parent.add(g); fn(g);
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
    };
    // Every door and window is also recorded so the framing leaves a rough opening for it
    const openings = [], winSize = { w: 1.75 + .17, b: 4.5 - 1.35 - .085, t: 4.5 + 1.35 + .085 };
    const onEnd = o.doorSide === "end", doorWall = onEnd ? "right" : "front";
    place(doorWall, 0, door);
    openings.push({ side: doorWall, u: 0, w: doorW + .17, b: 0, t: .1 + doorH + .04, door: true });
    const ramp = g => {
      const n = 8, len = 3.9, g2 = new THREE.Group();
      g2.position.set(0, 0, .06); g2.rotation.x = Math.atan2(base - .1, len); g.add(g2);
      for (let i = 0; i < n; i++) box(doorW + .2, .11, len / n - .025, M.wood, 0, -.06, (i + .5) * len / n, g2);
      for (const s of [-1, 1]) box(.14, .4, len - .3, M.wood, s * doorW / 2, -.28, len / 2 - .15, g2);
    };
    if (o.ramp) place(doorWall, 0, ramp, sh);
    const winAt = (side, u) => { place(side, u, win); openings.push({ side, u, ...winSize }); };
    if (o.windows >= 2) {
      if (onEnd) for (const s of [-1, 1]) winAt("front", s * L / 4);
      else {
        const room = (L - doorW - .8) / 2;
        if (room >= 2.9) for (const s of [-1, 1]) winAt("front", s * (doorW / 2 + .4 + room / 2));
        else { winAt("right", 0); winAt("left", 0); }
      }
    }
    if (o.windows >= 4) {
      winAt("left", 0);
      if (onEnd) { if ((W - doorW) / 2 >= 3.2) for (const s of [-1, 1]) winAt("right", s * (doorW / 2 + (W - doorW) / 4 + .2)); }
      else winAt("right", 0);
    }

    if (o.dormer && !slant) {
      const { dw, zf, yRoof, h, top } = S.dormer;
      for (const s of [-1, 1]) { const side = flat([[0, yRoof - .6], [zf, yRoof - .6], [zf, top], [0, top + .3]], M.wall, s * dw / 2, 0, 0); side.rotation.y = -Math.PI / 2; }
      flat(rect(dw, h + .6), M.wall, 0, top - h / 2 - .3, zf);
      for (const s of [-1, 1]) box(.3, h + .5, .07, M.trim, s * (dw / 2 - .13), top - h / 2 - .25, zf + .035);
      const g = new THREE.Group(); g.position.set(0, 0, zf); fin.add(g);
      const n = Math.max(2, Math.round(dw / 2.5)), pw = (dw - .9) / n;
      for (let i = 0; i < n; i++) pane(g, pw - .42, .78, (i - (n - 1) / 2) * pw, top - h / 2 + .02, 3, 1, .2);
      slab(-.1, top + .38, zf + .55, top - .02, dw + .8);
    }
    if (o.porch) {
      // roof here; ledger, rafters, beam and posts come from the framing (left exposed)
      const { d, y } = S.porch, zf = W / 2;
      slab(zf - .05, y, zf + d + .4, y - .95, L + .6);
      box(L + .4, .24, d + .1, M.slab, 0, .1, zf + d / 2 + .05, sh);
    }

    // Grass blades tucked against the base so it sits in the lawn
    const blade = new THREE.BufferGeometry();
    blade.setAttribute("position", new THREE.Float32BufferAttribute([-.014, 0, 0, .014, 0, 0, .006, 1, .12], 3));
    blade.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const count = phone ? 3500 : 8000, grass = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide, envMapIntensity: .6 }), count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), zMax = W / 2 + (o.porch ? 5.15 : 0);
    let made = 0;
    for (let i = 0; i < count * 3 && made < count; i++) {
      const spread = Math.pow(r(), 2.6) * 3.4, side = Math.floor(r() * 4);
      let x, z;
      if (side < 2) { x = (r() - .5) * (L + 4); z = side ? zMax - .35 + spread : -W / 2 + .35 - spread; }
      else { z = -W / 2 + r() * (zMax + W / 2 + 2) - 1; x = side === 2 ? L / 2 - .35 + spread : -L / 2 + .35 - spread; }
      if (o.ramp && !onEnd && Math.abs(x) < doorW / 2 + .15 && z > W / 2 && z < W / 2 + 3.9) continue;
      if (o.ramp && onEnd && Math.abs(z) < doorW / 2 + .15 && x > L / 2 && x < L / 2 + 3.9) continue;
      const h = (.1 + r() * .2) * (1.25 - spread * .28);
      q.setFromEuler(new THREE.Euler((r() - .5) * .7, r() * 6.3, (r() - .5) * .7));
      m4.compose(new V3(x, 0, z), q, new V3(1, h, 1));
      grass.setMatrixAt(made, m4);
      grass.setColorAt(made, col.setHSL(.22 + r() * .06, .42 + r() * .16, .1 + r() * .09));
      made++;
    }
    grass.count = made; grass.receiveShadow = true;
    sh.add(grass);

    frameShed({ S, M, sh, frm, openings });
    fin.visible = !framing; frm.visible = framing;

    scene.add(shed);
    const target = new V3(0, base + (slant ? 3.6 : 3.3 + rise / 4), o.porch ? 1.2 : 0);
    const size = Math.hypot(L, W + (o.porch ? 5 : 0));
    const dist = Math.min(50, Math.max(21, size * 1.5 + 9) * Math.max(1, 1.3 / camera.aspect));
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
        // filmic curve (ACES fit): rich mid-tones, highlights roll off like a photo
        c *= 0.92;
        c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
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
    if (n === 0) { aim(sun, SUN); aim(skyLight, SUN); camera.clearViewOffset(); }
    else {
      const a = halton(n, 2) * 6.2832, s = Math.sqrt(halton(n, 3)) * .03;
      aim(sun, SUN.clone().addScaledVector(t1, Math.cos(a) * s).addScaledVector(t2, Math.sin(a) * s).normalize());
      const u = halton(n, 5), ph = halton(n, 7) * 6.2832, up = .12 + .88 * Math.sqrt(1 - u), ring = Math.sqrt(1 - up * up);
      aim(skyLight, new V3(Math.cos(ph) * ring, up, Math.sin(ph) * ring));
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

  const ready = Promise.resolve(true);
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
    /** Show the framing (studs, rafters, joists) instead of the finished shed */
    frame(on) { framing = !!on; if (groups) { groups.fin.visible = !framing; groups.frm.visible = framing; } restart(); },
    get framing() { return framing; },
    set done(f) { onDone = f; },
    camera, controls, restart
  };
}
