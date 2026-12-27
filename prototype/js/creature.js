// THE STALKER — creature build + procedural animation + gaze system (§6–§8).
// Distinct anatomy: elongated two-segment neck, forward-canted skull,
// digitigrade legs, overlong arms, segmented tail. Recognizable in silhouette.
// Gaze: eyes lead the head (micro-delay), clamped procedural rotation layered
// OVER body animation so it never breaks the pose (§8).
import * as THREE from '../vendor/three.module.js';
import { Mat } from './materials.js';

function seg(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function buildCreature() {
  const skin = Mat.skin;
  const root = new THREE.Group();

  // --- pelvis & spine ---
  const pelvis = seg(root, 0, 1.55, 0);
  const pelvisMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), skin);
  pelvisMesh.scale.set(1, 0.8, 1.15);
  pelvis.add(pelvisMesh);
  const spine = seg(pelvis, 0, 0.22, -0.06);           // lean forward
  spine.rotation.x = 0.35;
  const spineMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skin);
  spineMesh.scale.set(0.85, 1.4, 0.9);
  spine.add(spineMesh);
  const chest = seg(spine, 0, 0.32, 0);
  const chestMesh = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), skin);
  chestMesh.scale.set(1.1, 1.0, 0.85);
  chest.add(chestMesh);

  // --- neck: 2 segments + head (telescope anatomy, §6) ---
  const neck1 = seg(chest, 0, 0.12, -0.14);
  const neck1Mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.34, 10), skin);
  neck1Mesh.position.y = 0.17;
  neck1.add(neck1Mesh);
  const neck2 = seg(neck1, 0, 0.34, 0);
  const neck2Mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.3, 10), skin);
  neck2Mesh.position.y = 0.15;
  neck2.add(neck2Mesh);

  const head = seg(neck2, 0, 0.3, 0);
  // skull: forward-canted wedge
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skin);
  skull.scale.set(0.8, 0.9, 1.45);
  skull.position.z = -0.06;
  head.add(skull);
  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 8), skin);
  crest.position.set(0, 0.09, -0.16);
  crest.rotation.x = -1.9;
  head.add(crest);
  // brow ridge
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.05), skin);
  brow.position.set(0, 0.05, -0.13);
  head.add(brow);

  // jaw + teeth (§6 mouth structures)
  const jaw = seg(head, 0, -0.05, -0.10);
  const jawMesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), skin);
  jawMesh.scale.set(0.62, 0.5, 1.6);
  jaw.add(jawMesh);
  const teeth = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      // lower teeth on the jaw, pointing up
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.05, 5), Mat.tooth);
      t.position.set(side * 0.038, 0.02, -0.02 - i * 0.03);
      jaw.add(t); teeth.push(t);
      // upper teeth under the skull, pointing down
      const tu = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.045, 5), Mat.tooth);
      tu.rotation.x = Math.PI;
      tu.position.set(side * 0.042, -0.038, -0.13 - i * 0.028);
      head.add(tu);
      teeth.push(tu);
    }
  }

  // --- eyes: independent tracking + eyelids for blinking (§7) ---
  function makeEye(side) {
    const eye = seg(head, side * 0.062, 0.02, -0.115);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), Mat.eyeball);
    eye.add(ball);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), Mat.pupil);
    pupil.position.z = -0.030;
    pupil.scale.set(1, 1.15, 0.55);
    eye.add(pupil);
    // iris ring — slight emissive so gaze reads in darkness (finish, not base)
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.033, 12, 8, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.16),
      new THREE.MeshStandardMaterial({ color: 0xb09a44, roughness: 0.25, emissive: 0x4a3c10, emissiveIntensity: 0.35 }));
    iris.rotation.x = Math.PI;
    eye.add(iris);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), Mat.eyelid);
    lid.position.y = 0.004;
    eye.add(lid);
    return { eye, lid };
  }
  const eyeL = makeEye(1), eyeR = makeEye(-1);

  // --- arms: overlong, 2-bone + claw hands (§6) ---
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = seg(chest, side * 0.26, 0.14, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.42, 4, 8), skin);
    upper.position.y = -0.24;
    shoulder.add(upper);
    const elbow = seg(shoulder, 0, -0.46, 0);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.44, 4, 8), skin);
    fore.position.y = -0.25;
    elbow.add(fore);
    const hand = seg(elbow, 0, -0.5, 0);
    for (let f = 0; f < 3; f++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.17, 6), skin);
      claw.position.set((f - 1) * 0.03, -0.07, 0.02);
      claw.rotation.x = Math.PI - 0.35;
      hand.add(claw);
    }
    shoulder.rotation.x = 0.25; shoulder.rotation.z = side * -0.15;
    elbow.rotation.x = -0.4;
    arms.push({ shoulder, elbow });
  }

  // --- digitigrade legs: thigh / shin / mid-tarsal / foot ---
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = seg(pelvis, side * 0.17, -0.08, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), skin);
    thigh.position.y = -0.3;
    hip.add(thigh);
    const knee = seg(hip, 0, -0.58, 0);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.46, 4, 8), skin);
    shin.position.y = -0.26;
    knee.add(shin);
    const ankle = seg(knee, 0, -0.55, 0);
    const tarsal = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.34, 4, 8), skin);
    tarsal.position.set(0, -0.12, 0.12);
    tarsal.rotation.x = 1.15;
    ankle.add(tarsal);
    const foot = seg(ankle, 0, -0.32, 0.22);
    const footMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.3), skin);
    footMesh.position.z = 0.05;
    foot.add(footMesh);
    hip.rotation.x = 0.5; knee.rotation.x = -1.15; ankle.rotation.x = 0.55;
    legs.push({ hip, knee, ankle, foot });
  }

  // --- tail: 5 segments ---
  let tailSegs = [];
  let cur = seg(pelvis, 0, 0.05, 0.24);
  for (let i = 0; i < 5; i++) {
    const l = 0.34 - i * 0.04;
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.05 - i * 0.007, l, 4, 8), skin);
    m.position.z = l / 2;
    m.rotation.x = Math.PI / 2 - 0.25;
    cur.add(m);
    const next = seg(cur, 0, 0, l + 0.05);
    tailSegs.push(next);
    cur = next;
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  return {
    root, pelvis, spine, chest, neck1, neck2, head, jaw,
    eyeL: eyeL.eye, eyeR: eyeR.eye, lidL: eyeL.lid, lidR: eyeR.lid,
    arms, legs, tailSegs,
  };
}

// GazeController (§7–§8): eyes lead, head follows, clamped, eased.
export class GazeController {
  constructor(c) {
    this.c = c;
    this.target = new THREE.Vector3();
    this.hasTarget = false;
    this.headTrackingSpeed = 80;  // deg/s — per-creature tuning
    this.eyeTrackingSpeed = 220;
    this.eyeLead = 0.35;          // share of the angle done by eyes
    this.maxHeadYaw = 55;
    this.maxHeadPitch = 30;
    this.maxEyeAngle = 30;
    this.blink = { next: 2 + Math.random() * 3, t: -1, dur: 0.13 };
    this.saccade = { timer: 0, x: 0, y: 0, amount: 4 };
    // rest poses
    this.rest = {
      neck1: c.neck1.rotation.clone(), neck2: c.neck2.rotation.clone(), head: c.head.rotation.clone(),
    };
  }
  track(v) { this.target.copy(v); this.hasTarget = true; }
  lookAway() { this.hasTarget = false; }

  update(dt) {
    this._dt = Math.min(dt || 0.016, 0.05);
    const { c } = this;
    if (this.hasTarget) {
      // Desired look direction from the head, in world space (§7).
      const headWorld = new THREE.Vector3();
      c.head.getWorldPosition(headWorld);
      const dirW = this.target.clone().sub(headWorld).normalize();
      const distW = this.target.distanceTo(headWorld);
      const qInv = new THREE.Quaternion();
      const local = new THREE.Vector3();

      // --- head chain: distribute yaw/pitch across neck1 (30%) / neck2 (30%) / head (40%) ---
      // neck1: parent = chest
      c.neck1.parent.getWorldQuaternion(qInv); qInv.invert();
      local.copy(dirW).applyQuaternion(qInv);
      const yaw = -Math.atan2(local.x, -local.z);
      const pitch = Math.atan2(local.y, Math.max(0.001, Math.hypot(local.x, local.z)));
      const headYaw = THREE.MathUtils.clamp(yaw * (1 - this.eyeLead), -this.maxHeadYaw * Math.PI / 180, this.maxHeadYaw * Math.PI / 180);
      const headPitch = THREE.MathUtils.clamp(pitch * (1 - this.eyeLead), -this.maxHeadPitch * Math.PI / 180, this.maxHeadPitch * Math.PI / 180);
      const k = this.headTrackingSpeed * Math.PI / 180 * this._dt;
      rotateTowardsEuler(c.neck1.rotation, new THREE.Euler(headPitch * 0.3, headYaw * 0.3, 0), k);
      rotateTowardsEuler(c.neck2.rotation, new THREE.Euler(headPitch * 0.3, headYaw * 0.3, 0), k);
      rotateTowardsEuler(c.head.rotation, new THREE.Euler(headPitch * 0.4, headYaw * 0.4, 0), k);

      // --- eyes: cover the RESIDUAL angle in head space (§7 independent eyes) ---
      c.head.getWorldQuaternion(qInv); qInv.invert();
      local.copy(dirW).applyQuaternion(qInv);
      const eyeYaw = THREE.MathUtils.clamp(-Math.atan2(local.x, -local.z), -this.maxEyeAngle * Math.PI / 180, this.maxEyeAngle * Math.PI / 180);
      const eyePitch = THREE.MathUtils.clamp(Math.atan2(local.y, Math.max(0.001, Math.hypot(local.x, local.z))), -this.maxEyeAngle * Math.PI / 180, this.maxEyeAngle * Math.PI / 180);
      // saccades: tiny involuntary eye movements while watching (§7)
      this.saccade.timer -= this._dt;
      if (this.saccade.timer <= 0) {
        this.saccade.timer = 0.15 + Math.random() * 0.45;
        this.saccade.x = (Math.random() - 0.5) * 2 * this.saccade.amount * Math.PI / 180;
        this.saccade.y = (Math.random() - 0.5) * 2 * this.saccade.amount * Math.PI / 180;
      }
      const ey = new THREE.Euler(eyePitch + this.saccade.y * 0.3, eyeYaw + this.saccade.x, 0);
      const ek = this.eyeTrackingSpeed * Math.PI / 180 * this._dt;
      rotateTowardsEuler(c.eyeL.rotation, ey, ek);
      rotateTowardsEuler(c.eyeR.rotation, ey, ek);
      void distW;
    } else {
      // ease back to rest — "looking away" (§8)
      const k = this.headTrackingSpeed * Math.PI / 180 * this._dt * 0.6;
      rotateTowardsEuler(c.neck1.rotation, this.rest.neck1, k);
      rotateTowardsEuler(c.neck2.rotation, this.rest.neck2, k);
      rotateTowardsEuler(c.head.rotation, this.rest.head, k);
      const ek = this.eyeTrackingSpeed * Math.PI / 180 * this._dt;
      rotateTowardsEuler(c.eyeL.rotation, new THREE.Euler(0, 0, 0), ek);
      rotateTowardsEuler(c.eyeR.rotation, new THREE.Euler(0, 0, 0), ek);
    }
    this.updateBlink(this._dt);
  }

  updateBlink(dt) {
    const b = this.blink;
    b.next -= dt;
    if (b.next <= 0 && b.t < 0) { b.t = 0; b.next = 2.2 + Math.random() * 3.3; }
    if (b.t >= 0) {
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      const lid = Math.sin(k * Math.PI);
      // rotate the upper lid down over the eye for a natural blink (§7)
      this.c.lidL.rotation.x = lid * 1.15;
      this.c.lidR.rotation.x = lid * 1.15;
      if (b.t >= b.dur) {
        b.t = -1;
        this.c.lidL.rotation.x = 0;
        this.c.lidR.rotation.x = 0;
      }
    }
  }
}

function rotateTowardsEuler(current, target, maxDelta) {
  current.x += THREE.MathUtils.clamp(target.x - current.x, -maxDelta, maxDelta);
  current.y += THREE.MathUtils.clamp(target.y - current.y, -maxDelta, maxDelta);
  current.z += THREE.MathUtils.clamp(target.z - current.z, -maxDelta, maxDelta);
}

// Procedural locomotion + idle life (§8 watching behaviour animations).
export class CreatureAnimator {
  constructor(parts) {
    this.p = parts;
    this.phase = 0;
    this.speed = 0;           // 0 idle, 1 patrol walk
    this.breath = Math.random() * 10;
    this.jawOpen = 0;
  }

  update(dt, moveSpeed) {
    const p = this.p;
    // gait
    const target = moveSpeed > 0.05 ? 1 : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 4);
    this.phase += dt * (4.2 * this.speed + 0.6 * (1 - this.speed));
    const ph = this.phase;
    const walk = this.speed;
    p.legs.forEach((leg, i) => {
      const off = i === 0 ? 0 : Math.PI;
      const swing = Math.sin(ph + off) * 0.55 * walk;
      const lift = Math.max(0, Math.sin(ph + off)) * 0.35 * walk;
      const restHip = 0.5, restKnee = -1.15, restAnkle = 0.55;
      leg.hip.rotation.x = restHip - swing * 0.6;
      leg.knee.rotation.x = restKnee + Math.abs(Math.sin(ph + off)) * 0.35 * walk;
      leg.ankle.rotation.x = restAnkle - lift;
      leg.foot.position.y = -0.32 - lift * 0.12;
    });
    p.arms.forEach((arm, i) => {
      const off = i === 0 ? Math.PI : 0;
      arm.shoulder.rotation.x = 0.25 + Math.sin(ph + off) * 0.25 * walk;
      arm.elbow.rotation.x = -0.4 - Math.max(0, Math.sin(ph + off)) * 0.3 * walk;
    });
    // body bob & sway
    p.pelvis.position.y = 1.55 + Math.abs(Math.sin(ph)) * 0.05 * walk + Math.sin(this.breath) * 0.012 * (1 - walk);
    p.pelvis.rotation.z = Math.sin(ph * 0.5) * 0.03 * walk;
    p.chest.rotation.z = Math.sin(ph * 0.5 + 1) * 0.02 * walk;
    // breathing chest scale
    const b = 1 + Math.sin(this.breath) * 0.025;
    p.chest.scale.set(b, b, b);
    this.breath += dt * 1.9;
    // tail sway; faster when hunting
    p.tailSegs.forEach((t, i) => {
      t.rotation.y = Math.sin(ph * 1.4 + i * 0.7) * (0.08 + 0.14 * this.speed);
    });
    // head idle micro-motion (makes the watcher feel alive)
    p.head.rotation.z += (Math.sin(this.breath * 0.7) * 0.02 - p.head.rotation.z) * dt * 2;
    // jaw hangs slightly open when moving, slack when idle (§8)
    p.jaw.rotation.x += ((-0.04 - this.speed * 0.2) - p.jaw.rotation.x) * dt * 3;
  }
}
