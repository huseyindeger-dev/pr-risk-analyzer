// Detail geometry builders (§1, §9). Bevels, bolts, panel lines, weld seams,
// vents, flanges, cable runs, signage — geometry for silhouette & structure,
// canvas textures for fine surface wear.
import * as THREE from '../vendor/three.module.js';
import { Mat, Tex } from './materials.js';

const UP = new THREE.Vector3(0, 1, 0);

// Hex-head bolt: head + washer + shank. Used by the dozen on panels.
export function bolt(r = 0.022) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, r * 0.9, 6), Mat.steel);
  const washer = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, r * 0.22, 12), Mat.darkSteel);
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, r * 2.2, 8), Mat.steel);
  head.position.y = r * 0.45; washer.position.y = r * 0.02; shank.position.y = -r * 1.0;
  g.add(head, washer, shank);
  return g;
}

// Ring of bolts around a flange (§1 connection points).
export function boltRing(radius, count, boltR = 0.016) {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    const b = bolt(boltR);
    b.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    b.rotation.z = Math.PI / 2;
    g.add(b);
  }
  return g;
}

// Beveled wall panel with recessed seam, corner bolts and a vent option.
export function panel(w, h, { vent = false, window: win = false, grime = true } = {}) {
  const g = new THREE.Group();
  const t = 0.06;
  const face = new THREE.Mesh(new THREE.BoxGeometry(w, h, t * 0.4), Mat.wallPanel);
  face.position.z = 0;
  g.add(face);
  // Beveled frame border (slightly proud of face)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), Mat.painted);
  frame.scale.set(1, 1, 1);
  frame.position.z = -t * 0.18;
  g.add(frame);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, h - 0.14, t * 1.1), Mat.wallPanel);
  inner.position.z = 0.012;
  g.add(inner);
  // Corner bolts (§1 individual screws/bolts)
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const b = bolt(0.02);
    b.rotation.x = Math.PI / 2;
    b.position.set(sx * (w / 2 - 0.1), sy * (h / 2 - 0.1), t * 0.5);
    g.add(b);
  }
  // Weld seam ridges along top/bottom (§1 weld marks)
  for (const sy of [-1, 1]) {
    const weld = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.02, 0.018), Mat.rusted);
    weld.position.set(0, sy * (h / 2 + 0.008), t * 0.42);
    weld.geometry = new THREE.BoxGeometry(w - 0.3, 0.018, 0.018);
    // per-segment weld beads
    const n = Math.floor(w / 0.22);
    for (let i = 0; i < n; i++) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.012, 5, 4), Mat.rusted);
      bead.scale.set(1.6, 0.5, 0.5);
      bead.position.set(-w / 2 + 0.15 + i * (w - 0.3) / Math.max(1, n - 1), sy * (h / 2 + 0.006), t * 0.42);
      g.add(bead);
    }
    g.add(weld);
  }
  if (vent) g.add(ventGrill(Math.min(1.0, w * 0.5), 0.5));
  if (win) {
    const wg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.05), Mat.glass);
    wg.position.set(0, 0.35, 0.03);
    g.add(wg);
    const wf = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.64, 0.07), Mat.darkSteel);
    wf.position.set(0, 0.35, 0.015);
    g.add(wf);
  }
  return g;
}

// Louvered vent grill in recessed frame (§1 vents/grills).
export function ventGrill(w = 0.9, h = 0.5) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.05), Mat.darkSteel);
  frame.position.z = -0.02;
  g.add(frame);
  const recess = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 1 }));
  recess.position.z = -0.025;
  g.add(recess);
  const slats = Math.floor(h / 0.055);
  for (let i = 0; i < slats; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.038, 0.02), Mat.steel);
    s.position.set(0, -h / 2 + 0.03 + i * (h - 0.06) / Math.max(1, slats - 1), 0.006);
    s.rotation.x = 0.5;
    g.add(s);
  }
  // mounting bolts
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const b = bolt(0.014);
    b.rotation.x = Math.PI / 2;
    b.position.set(sx * (w / 2 + 0.04), sy * (h / 2 + 0.04), 0.01);
    g.add(b);
  }
  return g;
}

// Industrial pipe with flanges, bolt rings and a valve wheel option.
export function pipe(length, r = 0.07, { valve = false } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, length, 14), Mat.rusted);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  for (const p of [-0.5, 0, 0.5]) {
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.7, r * 1.7, 0.045, 14), Mat.darkSteel);
    fl.rotation.x = Math.PI / 2;
    fl.position.z = length * p;
    g.add(fl);
    const ring = boltRing(r * 1.35, 6);
    ring.position.z = length * p + 0.03;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  if (valve) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(r * 1.8, 0.022, 8, 18), Mat.painted);
    wheel.position.set(r * 2.6, 0, length * 0.5);
    wheel.rotation.y = Math.PI / 2;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, r * 2.4, 8), Mat.steel);
    stem.rotation.z = Math.PI / 2;
    stem.position.set(r * 1.5, 0, length * 0.5);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), Mat.darkSteel);
    hub.position.set(r * 2.6, 0, length * 0.5);
    g.add(wheel, stem, hub);
  }
  return g;
}

// Wall-mounted electrical box: switches, buttons, indicator LEDs, conduit.
export function controlBox(h = 0.55) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.12), Mat.painted);
  g.add(box);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.30, h - 0.06, 0.02), Mat.wallPanel);
  door.position.z = 0.07;
  g.add(door);
  // switches
  for (let i = 0; i < 3; i++) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.03), i === 1 ? Mat.rusted : Mat.rubber);
    sw.position.set(-0.09 + i * 0.09, h * 0.22, 0.095);
    g.add(sw);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), new THREE.MeshStandardMaterial({
      color: i === 1 ? 0x3a0d08 : 0x1a3a12, emissive: i === 1 ? 0xff2a18 : 0x35e06a, emissiveIntensity: i === 1 ? 1.4 : 0.7 }));
    led.position.set(-0.09 + i * 0.09, h * 0.22 + 0.085, 0.095);
    led.name = 'led';
    g.add(led);
  }
  // conduit to floor
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.2, 8), Mat.darkSteel);
  conduit.position.y = -h / 2 - 0.6;
  g.add(conduit);
  const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 10), Mat.steel);
  clamp.position.y = -h / 2 - 0.3;
  g.add(clamp);
  return g;
}

// Sagging cable run along wall with clips (§9 cable arrangements).
export function cableRun(from, to, sag = 0.35, color = 0x141414) {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const p = new THREE.Vector3().lerpVectors(from, to, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.018, 6), new THREE.MeshStandardMaterial({ color, roughness: 0.95 })));
  for (let i = 1; i < 10; i += 3) {
    const p = curve.getPoint(i / 10);
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.05), Mat.darkSteel);
    clip.position.set(p.x, p.y + 0.035, p.z);
    g.add(clip);
  }
  return g;
}

// Old signage / warning label with rivets (§9 old labels, warning signs).
export function sign(text, sub, w = 0.6, h = 0.45) {
  const g = new THREE.Group();
  const tex = Tex.sign(text, sub);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.3 }));
  g.add(plate);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const b = bolt(0.011);
    b.rotation.x = Math.PI / 2;
    b.position.set(sx * (w / 2 - 0.03), sy * (h / 2 - 0.03), 0.012);
    g.add(b);
  }
  return g;
}

// Scattered debris: scrap plates, bent rods, rubble chunks (§9 small debris).
export function debris(rng) {
  const g = new THREE.Group();
  const n = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const kind = rng();
    if (kind < 0.4) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1 + rng() * 0.2, 0.012, 0.08 + rng() * 0.15), rng() < 0.5 ? Mat.rusted : Mat.painted);
      m.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      m.position.set((rng() - 0.5) * 0.7, 0.01, (rng() - 0.5) * 0.7);
      g.add(m);
    } else if (kind < 0.75) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2 + rng() * 0.3, 6), Mat.rusted);
      rod.rotation.set(Math.PI / 2 + rng() * 0.6, rng() * Math.PI * 2, 0);
      rod.position.set((rng() - 0.5) * 0.6, 0.012, (rng() - 0.5) * 0.6);
      g.add(rod);
    } else {
      const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.03 + rng() * 0.05, 0), Mat.concretePlain);
      chunk.position.set((rng() - 0.5) * 0.6, 0.02, (rng() - 0.5) * 0.6);
      chunk.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      g.add(chunk);
    }
  }
  return g;
}

// Contact-shadow strip: fake AO at floor/wall junction (§4 AO, cheap).
export function aoStrip(len, facing) {
  const g = new THREE.PlaneGeometry(len, 0.5);
  const c = document.createElement('canvas'); c.width = 8; c.height = 64;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 8, 64);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8 }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -facing;
  m.position.y = 0.006;
  return m;
}

export { UP, Mat };
