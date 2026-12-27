// World construction (§4, §9): detailed facility — hub, corridors, machine
// room, dark zone, storage. Walls with panel detail, pipes, control boxes,
// signage, cable runs, debris, fixtures. Axis-aligned colliders for movement,
// occluders for creature line-of-sight.
import * as THREE from '../vendor/three.module.js';
import { Mat } from './materials.js';
import { panel, pipe, controlBox, cableRun, sign, debris, aoStrip, ventGrill, bolt } from './detail.js';
import { FlickeringLight, Pattern, glowSprite, dustField } from './lighting.js';

export const CEIL = 3.6;

function mkWall(x1, z1, x2, z2, h = CEIL, mat = Mat.wallPanel) {
  // axis-aligned box from (x1,z1) to (x2,z2)
  const w = Math.abs(x2 - x1), d = Math.abs(z2 - z1);
  const geo = new THREE.BoxGeometry(Math.max(w, 0.3), h, Math.max(d, 0.3));
  const m = new THREE.Mesh(geo, mat);
  m.position.set((x1 + x2) / 2, h / 2, (z1 + z2) / 2);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// wall run with doorway gaps; gaps = [[from, to]] along the run axis
function wallRun(a, b, axis, fixed, gaps = [], mat = Mat.wallPanel) {
  const out = [];
  const segs = [];
  let cur = a;
  const sorted = [...gaps].sort((g1, g2) => g1[0] - g2[0]);
  for (const [gs, ge] of sorted) {
    if (gs > cur) segs.push([cur, gs]);
    cur = Math.max(cur, ge);
  }
  if (cur < b) segs.push([cur, b]);
  for (const [s, e] of segs) {
    const m = axis === 'x' ? mkWall(s, fixed, e, fixed) : mkWall(fixed, s, fixed, e);
    out.push(m);
  }
  return out;
}

export function buildWorld(scene) {
  const colliders = [];  // Box3 — player collision
  const occluders = [];  // meshes — creature LOS raycast
  const lights = [];     // FlickeringLight instances
  const flares = [];     // glow sprites synced to lights

  const addSolid = (m) => { scene.add(m); colliders.push(new THREE.Box3().setFromObject(m)); occluders.push(m); return m; };
  const addDecor = (m) => { scene.add(m); return m; };

  // ---------- floors ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), Mat.floor);
  floor.material.map.repeat.set(10, 10);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------- ceiling ----------
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x2e3236, roughness: 0.9, metalness: 0.3 });
  for (const [x1, z1, x2, z2] of [
    [-6, -8, 6, 8], [6, -2, 20, 2], [-20, -2, -6, 2], [-6, 8, 6, 20], [-6, -20, 6, -8],
  ]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.2, z2 - z1), ceilMat);
    c.position.set((x1 + x2) / 2, CEIL + 0.1, (z1 + z2) / 2);
    c.receiveShadow = true;
    scene.add(c);
    colliders.push(new THREE.Box3().setFromObject(c).expandByScalar(0)); // not walkable anyway
  }

  // ---------- walls ----------
  // hub perimeter with doorways
  wallRun(-8, 8, 'z', -6, [[-2, 2]]).forEach(addSolid);          // west  → corridor W
  wallRun(-8, 8, 'z', 6, [[-2, 2]]).forEach(addSolid);           // east  → corridor E
  wallRun(-6, 6, 'x', 8, [[-2, 2]]).forEach(addSolid);           // north → machine room
  wallRun(-6, 6, 'x', -8, [[-2, 2]]).forEach(addSolid);          // south → storage
  // corridor E
  wallRun(6, 20, 'x', 2).forEach(addSolid);
  wallRun(6, 20, 'x', -2).forEach(addSolid);
  addSolid(mkWall(20, -2, 20, 2));
  // corridor W (dark zone)
  wallRun(-20, -6, 'x', 2).forEach(addSolid);
  wallRun(-20, -6, 'x', -2).forEach(addSolid);
  addSolid(mkWall(-20, -2, -20, 2));
  // machine room
  wallRun(8, 20, 'z', -6).forEach(addSolid);
  wallRun(8, 20, 'z', 6).forEach(addSolid);
  wallRun(-6, 6, 'x', 20).forEach(addSolid);
  // storage
  wallRun(-20, -8, 'z', -6).forEach(addSolid);
  wallRun(-20, -8, 'z', 6).forEach(addSolid);
  wallRun(-6, 6, 'x', -20).forEach(addSolid);

  // wall detail panels + AO strips
  const putPanel = (x, z, ry, w, h, opts) => {
    const p = panel(w, h, opts);
    p.position.set(x, h / 2 + 0.15, z);
    p.rotation.y = ry;
    scene.add(p);
  };
  const putAO = (x, z, len, facing) => { const a = aoStrip(len, facing); a.position.set(x, 0.006, z); scene.add(a); };
  // hub inner faces
  putPanel(-5.8, 4, Math.PI / 2, 5, 2.6, { vent: false });
  putPanel(5.8, -4, -Math.PI / 2, 5, 2.6, { vent: true });
  putPanel(4, 7.8, Math.PI, 5, 2.6, { vent: false });
  putAO(0, 7.78, 11, 0); putAO(0, -7.78, 11, 0);
  putAO(-5.78, 0, 15, Math.PI / 2); putAO(5.78, 0, 15, Math.PI / 2);
  // corridors
  putPanel(13, 1.8, Math.PI, 6, 2.6, { vent: false });
  putPanel(-13, 1.8, Math.PI, 6, 2.6, { vent: false });
  putPanel(-13, -1.8, 0, 6, 2.6, { vent: true });
  putAO(13, 1.78, 13, 0); putAO(13, -1.78, 13, 0);
  putAO(-13, 1.78, 13, 0); putAO(-13, -1.78, 13, 0);
  // machine room + storage
  putPanel(-5.8, 13, Math.PI / 2, 8, 2.8, { vent: false });
  putPanel(3, 19.8, Math.PI, 5, 2.8, { vent: true });
  putPanel(0, -19.8, 0, 8, 2.8, { vent: false });
  putAO(0, 19.78, 11, 0); putAO(0, -19.78, 11, 0);

  // ---------- lighting fixtures (§4: purpose-driven) ----------
  const tube = (x, z, color, intensity, pattern, opts = {}) => {
    // fixture housing + emissive tube + glow
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.22), Mat.darkSteel);
    housing.position.set(x, CEIL - 0.05, z);
    const tubeM = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: 1.6 }));
    tubeM.rotation.z = Math.PI / 2;
    tubeM.position.set(x, CEIL - 0.11, z);
    const glow = glowSprite(new THREE.Color(color).getStyle(), 1.5, 0.5);
    glow.position.set(x, CEIL - 0.12, z);
    scene.add(housing, tubeM, glow);
    const L = new THREE.PointLight(color, intensity, 13, 1.8);
    L.position.set(x, CEIL - 0.35, z);
    scene.add(L);
    const fl = new FlickeringLight(L, pattern, opts);
    fl.glow = glow;
    lights.push(fl);
    return { L, glow, tubeM, fl };
  };

  // Hub — dying fluorescents (familiar unease)
  tube(-3, -4, 0xcfe3ff, 20, Pattern.FluorescentDying);
  tube(3, 0, 0xcfe3ff, 24, Pattern.FluorescentDying, { amount: 0.5 });
  tube(-3, 4, 0xcfe3ff, 20, Pattern.FluorescentDying);
  // Corridor E — one dying tube + one steady
  tube(10, 0, 0xcfe3ff, 16, Pattern.FluorescentDying);
  tube(17, 0, 0xcfe3ff, 16, Pattern.Steady, { amount: 0.15 });
  // Machine room — cold blue, steady (machines still running)
  tube(-3, 12, 0x9ecbff, 26, Pattern.Steady, { amount: 0 });
  tube(3, 17, 0x9ecbff, 22, Pattern.SlowPulse);
  // Corridor W — dark zone: one electrical-failure fixture + red emergency at end
  tube(-13, 0, 0xcfe3ff, 18, Pattern.ElectricalFailure, { burstInterval: 9 });
  tube(-18.5, 0, 0xff2a18, 14, Pattern.EmergencyStrobe);
  // Storage — warm maintenance lamp (human traces, safe pocket)
  {
    const L = new THREE.PointLight(0xffc07a, 18, 11, 1.8);
    L.position.set(0, 2.4, -14);
    scene.add(L);
    const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.3, 12, 1, true), Mat.darkSteel);
    lamp.position.set(0, 2.55, -14);
    lamp.material = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6, metalness: 0.7, side: THREE.DoubleSide });
    const bulbGlow = glowSprite('#ffc07a', 0.9, 0.55);
    bulbGlow.position.set(0, 2.35, -14);
    scene.add(lamp, bulbGlow);
    const fl = new FlickeringLight(L, Pattern.SlowPulse, { amount: 0.18 });
    fl.glow = bulbGlow;
    lights.push(fl);
  }
  // tiny emissive exit signs
  for (const [x, z, ry, t] of [[5.7, 2.6, -Math.PI / 2, 'EXIT'], [-5.7, -2.6, Math.PI / 2, 'EXIT']]) {
    const s = sign(t, null, 0.5, 0.22);
    s.position.set(x, 2.9, z); s.rotation.y = ry;
    scene.add(s);
    const g = glowSprite('#3fae5a', 0.6, 0.5);
    g.position.set(x, 2.9, z);
    scene.add(g);
  }

  // ---------- props ----------
  // pipes along machine-room east wall (with valves §1)
  for (const [z, r, valve] of [[10, 0.09, false], [11, 0.07, true], [18.5, 0.1, false]]) {
    const p = pipe(10, r, { valve });
    p.position.set(5.55, 2.6, z);
    p.rotation.y = Math.PI / 2;
    scene.add(p);
  }
  // vertical riser pipes in hub corners
  for (const [x, z] of [[-5.5, 7.4], [5.5, -7.4]]) {
    const p = pipe(3.4, 0.06);
    p.rotation.x = Math.PI / 2;
    p.position.set(x, 1.8, z);
    scene.add(p);
  }
  // control boxes with switch/LED detail
  for (const [x, z, ry] of [[-5.6, -3, Math.PI / 2], [12.5, 1.75, Math.PI], [-3, 19.6, Math.PI], [0, -19.6, 0], [-5.6, 12, Math.PI / 2]]) {
    const b = controlBox();
    b.position.set(x, 1.35, z);
    b.rotation.y = ry;
    scene.add(b);
  }
  // signage (§9 old labels / warnings)
  for (const [x, z, ry, t, sub, tint] of [
    [5.7, 0, -Math.PI / 2, 'SECTOR 7G', 'AUTHORIZED ONLY'],
    [-5.7, 3.5, Math.PI / 2, 'HIGH VOLTAGE', 'DANGER 415V'],
    [19.7, 0, -Math.PI / 2, 'PUMP HALL', 'NO ENTRY — QUARANTINE', '#c23b2a'],
    [-19.7, 0, Math.PI / 2, 'WEST WING', 'LIGHTS FAULTY — USE TORCH', '#c23b2a'],
    [2.5, 19.7, Math.PI, 'COOLANT B-2', 'PRESSURIZED'],
    [0, -8.2, 0, 'STORAGE S-3', 'CHECK FLOOR FIRST'],
  ]) {
    const s = sign(t, sub, 0.85, 0.6);
    s.position.set(x, 1.9, z);
    s.rotation.y = ry;
    scene.add(s);
  }
  // cable runs (§9)
  scene.add(cableRun(new THREE.Vector3(6.2, 3.1, 1.6), new THREE.Vector3(19.6, 3.1, 1.4), 0.28));
  scene.add(cableRun(new THREE.Vector3(-6.2, 3.1, -1.6), new THREE.Vector3(-19.6, 3.1, -1.2), 0.34, 0x1c1c22));
  scene.add(cableRun(new THREE.Vector3(-5.4, 3.2, 7.6), new THREE.Vector3(5.4, 3.2, 7.6), 0.2));
  // vents on ceilings/walls
  for (const [x, z, ry] of [[-5.79, 0, Math.PI / 2], [5.79, 10, -Math.PI / 2], [13, -1.79, 0]]) {
    const v = ventGrill(0.9, 0.5);
    v.position.set(x, 2.9, z); v.rotation.y = ry;
    scene.add(v);
  }
  // crates (storage + hub corners) — painted, rusted, stenciled
  function crate(x, z, ry, big = false) {
    const s = big ? 1.0 : 0.62;
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.9, s), Mat.painted);
    m.position.set(x, s * 0.45, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    colliders.push(new THREE.Box3().setFromObject(m).expandByScalar(-0.02));
    occluders.push(m);
    // stencil label
    const l = sign('C-114', null, s * 0.5, s * 0.22);
    l.position.set(0, s * 0.2, s / 2 + 0.012);
    m.add(l);
    return m;
  }
  crate(4.6, -14.5, 0.3); crate(3.4, -13.3, -0.5); crate(4.8, -16, 0.1, true);
  crate(-4.9, -15.5, 0.9); crate(-3.8, -17, -0.2);
  crate(-5, 6.5, 0.4); crate(5, -6.4, 0.8);
  // pump machine in machine room (hero prop: pipes + gauges + bolts)
  const machine = new THREE.Group();
  {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.2), Mat.painted);
    base.position.y = 0.55;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), Mat.rusted);
    dome.position.y = 1.1;
    const stack = pipe(1.4, 0.12, { valve: true });
    stack.rotation.x = Math.PI / 2;
    stack.position.set(0, 1.6, 0);
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 14), Mat.steel);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0.45, 1.0, -0.61);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), new THREE.MeshStandardMaterial({ color: 0xd8d2b8, emissive: 0x223018, emissiveIntensity: 0.25, roughness: 0.3 }));
    face.position.set(0.45, 1.0, -0.585);
    machine.add(base, dome, stack, gauge, face);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const b = bolt(0.03);
      b.position.set(sx * 0.72, 0.12, sy * 0.52);
      machine.add(b);
    }
    machine.position.set(-2.6, 0, 15.5);
    machine.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    scene.add(machine);
    colliders.push(new THREE.Box3().setFromObject(machine).expandByScalar(-0.05));
    occluders.push(base, dome);
  }
  // workbench in storage (warm light target)
  {
    const bench = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.7), Mat.rusted);
    top.position.y = 0.85;
    bench.add(top);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.6), Mat.darkSteel);
      leg.position.set(sx * 1.0, 0.42, 0);
      bench.add(leg);
    }
    const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x14241a, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
    lamp.position.set(0.7, 1.15, -0.2);
    bench.add(lamp);
    const spanner = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.05), Mat.steel);
    spanner.position.set(-0.5, 0.9, 0.1);
    spanner.rotation.y = 0.6;
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), new THREE.MeshStandardMaterial({ color: 0x7a6a52, roughness: 0.8 }));
    mug.position.set(0.1, 0.94, 0.15);
    bench.add(spanner, mug);
    bench.position.set(-1.5, 0, -13.5);
    bench.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    scene.add(bench);
    colliders.push(new THREE.Box3().setFromObject(bench).expandByScalar(-0.02));
    occluders.push(top);
  }
  // debris clusters near doorways & dark zone (§9 sensible placement)
  const rng = (() => { let s = 42; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (const [x, z] of [[6.8, 1.2], [5.2, -1.5], [-6.8, -1.1], [1.5, 7.4], [-2.2, -7.5], [-12, -1.2], [-16, 1.0], [12, 1.3], [-3.5, 9.3], [3.2, -9.0], [4.4, -12.2]]) {
    const d = debris(rng);
    d.position.set(x, 0, z);
    d.rotation.y = rng() * Math.PI * 2;
    scene.add(d);
  }

  // dust motes (§10) — budgeted
  const dust = dustField(240, { min: new THREE.Vector3(-20, 0, -20), max: new THREE.Vector3(20, 0, 20) });
  scene.add(dust);

  // ---------- creature navigation graph ----------
  const patrol = [
    new THREE.Vector3(15, 0, 0), new THREE.Vector3(8, 0, 0.3),
    new THREE.Vector3(4.5, 0, 0.8), new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-4, 0, 0), new THREE.Vector3(0, 0, 4),
    new THREE.Vector3(4.5, 0, 0.8), new THREE.Vector3(8, 0, 0.3),
  ];
  const observation = [
    new THREE.Vector3(14.5, 0, 1.3),   // east corridor, tucked north side
    new THREE.Vector3(7.8, 0, -1.35),  // east corridor doorway shadow
    new THREE.Vector3(-1.3, 0, 7.2),   // hub NW corner near machine door
    new THREE.Vector3(1.2, 0, -7.1),   // hub SE corner
    new THREE.Vector3(-7.8, 0, 1.3),   // west corridor mouth (dark zone edge)
    new THREE.Vector3(4.9, 0, 1.35),   // hub by east doorway
  ];
  const cover = [
    new THREE.Vector3(8.2, 0, -1.4), new THREE.Vector3(-8.2, 0, 1.4),
    new THREE.Vector3(-4.9, 0, 6.8), new THREE.Vector3(5.0, 0, -6.7),
    new THREE.Vector3(19.2, 0, 1.4),
  ];

  return { colliders, occluders, lights, dust, patrol, observation, cover };
}

export { Mat, panel, pipe };
