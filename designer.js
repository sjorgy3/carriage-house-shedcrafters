// 3D shed model. Units are feet. x runs along the front (length), z along the depth (width).
import * as THREE from "./vendor/three.module.min.js";
import { OrbitControls } from "./vendor/OrbitControls.js";

function canvasTexture(w, h, draw, repeatX, repeatY) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// Panel siding: a groove every 8 inches
const siding = () => canvasTexture(128, 16, (g, w, h) => {
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(0,0,0,.34)"; g.fillRect(0, 0, 5, h);
  g.fillStyle = "rgba(0,0,0,.12)"; g.fillRect(5, 0, 4, h);
}, 1.5, 1);
const shingles = (rx, ry) => canvasTexture(256, 128, (g, w, h) => {
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
    const s = 205 + ((i * 37 + r * 53) % 50);
    g.fillStyle = `rgb(${s},${s},${s})`;
    g.fillRect(i * 32 - (r % 2 ? 16 : 0), r * 32, 31, 29);
    g.fillStyle = "rgba(0,0,0,.45)";
    g.fillRect(i * 32 - (r % 2 ? 16 : 0), r * 32 + 29, 32, 3);
  }
}, rx, ry);

export function createDesigner(el) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 300);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = 0.7;
  controls.maxPolarAngle = 1.53;
  renderer.domElement.style.touchAction = "pan-y";
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c3a6, 1.9));
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.4);
  sun.position.set(14, 26, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshLambertMaterial({ color: 0x93a878 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  let shed = null, queued = false, angle = 0.62, dist = 34;
  const render = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; renderer.render(scene, camera); }); } };
  controls.addEventListener("change", render);

  function build(o) {
    if (shed) {
      scene.remove(shed);
      shed.traverse(m => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } });
    }
    shed = new THREE.Group();
    const L = o.length, W = o.width, slant = o.style === "slant", base = 0.7;
    const wallH = 7, front = slant ? 9 : wallH, rise = slant ? -2 : W / 2 * 0.5, over = 0.45;
    const mat = (color, map) => new THREE.MeshLambertMaterial({ color, map, side: THREE.DoubleSide });
    const trimC = o.trim, wood = "#b98a56";
    const add = (geo, m, x, y, z, parent = shed) => {
      const k = new THREE.Mesh(geo, m);
      k.position.set(x, y, z); k.castShadow = k.receiveShadow = true;
      parent.add(k); return k;
    };
    const box = (w, h, d, c, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), mat(c), x, y, z, parent);

    // Blocks and floor
    for (const bx of [-L / 2 + 0.8, 0, L / 2 - 0.8]) for (const bz of [-W / 2 + 0.6, W / 2 - 0.6]) box(1.3, 0.35, 0.7, "#a9a9a4", bx, 0.17, bz);
    box(L, 0.4, W, wood, 0, 0.5, 0);

    // Walls
    const wall = (pts, x, z, ry) => {
      const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
      const m = add(new THREE.ShapeGeometry(s), mat(o.wall, siding()), x, base, z);
      m.rotation.y = ry;
    };
    const back = slant ? 7 : wallH;
    wall([[-L / 2, 0], [L / 2, 0], [L / 2, front], [-L / 2, front]], 0, W / 2, 0);
    wall([[-L / 2, 0], [L / 2, 0], [L / 2, back], [-L / 2, back]], 0, -W / 2, Math.PI);
    const end = slant ? [[-W / 2, 0], [W / 2, 0], [W / 2, back], [-W / 2, front]] : [[-W / 2, 0], [W / 2, 0], [W / 2, wallH], [0, wallH + rise], [-W / 2, wallH]];
    const endL = slant ? end.map(([a, b]) => [-a, b]).reverse() : end;
    wall(end, L / 2, 0, Math.PI / 2);
    wall(endL, -L / 2, 0, -Math.PI / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const h = sz > 0 ? front : back;
      box(0.4, h, 0.4, trimC, sx * (L / 2 - 0.15), base + h / 2, sz * (W / 2 - 0.15));
    }

    // Roof
    const slab = (z1, y1, z2, y2, len, x = 0) => {
      const dz = z2 - z1, dy = y2 - y1, run = Math.hypot(dz, dy);
      const g = new THREE.Group();
      g.position.set(x, (y1 + y2) / 2, (z1 + z2) / 2);
      g.rotation.x = -Math.atan2(dy, dz);
      shed.add(g);
      add(new THREE.BoxGeometry(len, 0.14, run), mat(o.roof, shingles(len / 4, run / 2)), 0, 0.2, 0, g);
      box(len, 0.22, run, trimC, 0, 0.03, 0, g);
    };
    if (slant) {
      const k = 2 / W;
      slab(-W / 2 - over, base + back - k * over, W / 2 + over, base + front + k * over, L + over * 2);
    } else {
      const k = rise / (W / 2);
      slab(0, base + wallH + rise, W / 2 + over, base + wallH - k * over, L + over * 2);
      slab(-W / 2 - over, base + wallH - k * over, 0, base + wallH + rise, L + over * 2);
      box(L + over * 2, 0.1, 0.5, o.roof, 0, base + wallH + rise + 0.28, 0);
    }

    // Openings are built facing +z, then placed on a wall
    const place = (side, u, fn) => {
      const g = new THREE.Group();
      if (side === "front") g.position.set(u, base, W / 2);
      if (side === "right") { g.position.set(L / 2, base, -u); g.rotation.y = Math.PI / 2; }
      if (side === "left") { g.position.set(-L / 2, base, u); g.rotation.y = -Math.PI / 2; }
      shed.add(g); fn(g);
    };
    const pane = (g, w, h, x, y) => {
      box(w + 0.5, h + 0.5, 0.12, trimC, x, y, 0.06, g);
      box(w, h, 0.06, "#35485a", x, y, 0.12, g);
      box(0.09, h, 0.05, trimC, x, y, 0.16, g);
      box(w, 0.09, 0.05, trimC, x, y, 0.16, g);
    };
    const win = g => {
      pane(g, 1.7, 2.5, 0, 4.4);
      if (o.shutters) for (const s of [-1, 1]) box(0.75, 3, 0.12, o.door, s * 1.55, 4.4, 0.07, g);
      if (o.boxes) {
        box(2.2, 0.5, 0.55, o.door, 0, 2.75, 0.3, g);
        for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.17, 8, 6), mat(["#d94f5c", "#f2c14e", "#5f9150"][i % 3]), -0.85 + i * 0.34, 3.07, 0.34, g);
      }
    };
    const leaf = (g, w, h, x) => {
      box(w, h, 0.14, o.door, x, h / 2 + 0.1, 0.1, g);
      if (o.doors === "french") {
        box(w - 0.6, h - 1, 0.06, "#4a6275", x, h / 2 + 0.2, 0.16, g);
        box(0.08, h - 1, 0.06, o.door, x, h / 2 + 0.2, 0.19, g);
        for (let i = 1; i < 4; i++) box(w - 0.6, 0.08, 0.06, o.door, x, 0.7 + i * (h - 1) / 4, 0.19, g);
        return;
      }
      for (const s of [-1, 1]) box(0.22, h, 0.06, trimC, x + s * (w / 2 - 0.11), h / 2 + 0.1, 0.19, g);
      for (const y of [0.22, h * 0.48, h - 0.02]) box(w, 0.24, 0.06, trimC, x, y, 0.19, g);
      if (o.transom) for (let i = 0; i < 3; i++) box(w / 3 - 0.28, 0.75, 0.07, "#35485a", x + (i - 1) * (w / 3 - 0.14), h - 0.65, 0.18, g);
    };
    const doorW = o.doors === "single" ? 3 : 5, doorH = 6.3;
    const door = g => {
      box(doorW + 0.8, doorH + 0.5, 0.1, trimC, 0, doorH / 2 + 0.2, 0.05, g);
      if (o.doors === "single") leaf(g, 3, doorH, 0);
      else { leaf(g, 2.48, doorH, -1.25); leaf(g, 2.48, doorH, 1.25); }
      if (o.doors !== "french") for (const s of o.doors === "single" ? [-1] : [-1, 1]) for (const y of [1.1, 5.4]) box(0.9, 0.12, 0.05, "#161616", s * (doorW / 2 - 0.35), y, 0.24, g);
      box(0.12, 0.4, 0.14, "#161616", o.doors === "single" ? 1.1 : 0.2, 3.2, 0.26, g);
      if (o.ramp) {
        const r = box(doorW + 0.2, 0.14, 4, wood, 0, -base / 2 + 0.05, 2.05, g);
        r.rotation.x = Math.atan2(base, 4);
      }
    };
    const onEnd = o.doorSide === "end";
    place(onEnd ? "right" : "front", 0, door);
    if (o.windows >= 2) {
      if (onEnd) for (const s of [-1, 1]) place("front", s * L / 4, win);
      else {
        const room = (L - doorW - 0.8) / 2;
        if (room >= 2.8) for (const s of [-1, 1]) place("front", s * (doorW / 2 + 0.4 + room / 2), win);
        else { place("right", 0, win); place("left", 0, win); }
      }
    }
    if (o.windows >= 4) {
      place("left", 0, win);
      if (onEnd) { if ((W - doorW) / 2 >= 3) for (const s of [-1, 1]) place("right", s * (doorW / 2 + (W - doorW) / 4 + 0.2), win); }
      else place("right", 0, win);
    }

    // Dormer
    if (o.dormer && !slant) {
      const dw = Math.min(L * 0.6, 9), zf = W * 0.3, k = rise / (W / 2), yRoof = base + wallH + (W / 2 - zf) * k;
      const h = Math.max(1.6, rise * 0.55), top = yRoof + h;
      box(dw, h + 0.4, zf, o.wall, 0, top - h / 2 - 0.2, zf / 2);
      const g = new THREE.Group(); g.position.set(0, 0, zf); shed.add(g);
      const n = Math.max(2, Math.round(dw / 2.6));
      for (let i = 0; i < n; i++) pane(g, dw / n - 0.75, 0.8, (i - (n - 1) / 2) * dw / n, top - h / 2 + 0.1);
      slab(-0.2, top + 0.35, zf + 0.6, top - 0.02, dw + 0.8);
    }
    // Covered porch
    if (o.porch) {
      const d = 5, y = base + front + 0.15, zf = W / 2;
      slab(zf - 0.1, y, zf + d + 0.4, y - 0.9, L + 0.6);
      const posts = Math.max(2, Math.round(L / 7) + 1);
      for (let i = 0; i < posts; i++) box(0.42, y - 0.85, 0.42, wood, -L / 2 + 0.4 + i * (L - 0.8) / (posts - 1), (y - 0.85) / 2, zf + d - 0.2);
      box(L, 0.25, d, "#c9c5bb", 0, 0.1, zf + d / 2);
    }
    scene.add(shed);
    const target = new THREE.Vector3(0, base + (slant ? 4 : 3.8 + rise / 3), o.porch ? 1.5 : 0);
    const want = Math.max(24, Math.hypot(L, W) * 1.55 + 11) * Math.max(1, 1.35 / camera.aspect);
    const dir = camera.position.clone().sub(controls.target);
    if (dir.length() < 1 || !build.done) dir.set(Math.sin(angle), 0.27, Math.cos(angle));
    build.done = true;
    dist = want;
    controls.target.copy(target);
    camera.position.copy(target).add(dir.normalize().multiplyScalar(dist));
    controls.update();
    render();
  }

  let last = null;
  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (last) build(last);
  };
  new ResizeObserver(resize).observe(el);
  resize();
  return {
    update(o) { last = { ...o }; build(last); },
    view(name) {
      const a = { front: 0, corner: 0.62, side: 1.45 }[name];
      const d = new THREE.Vector3(Math.sin(a), name === "corner" ? 0.27 : 0.12, Math.cos(a)).normalize().multiplyScalar(dist);
      camera.position.copy(controls.target).add(d);
      controls.update(); render();
    },
    snapshot() { renderer.render(scene, camera); return renderer.domElement.toDataURL("image/jpeg", 0.8); }
  };
}
