// Main — player, HUD, clue system, game loop. Proves §4 (lighting), §5
// (flashlight), §7 (observation & gaze), §9 (micro-details), §10 (dust)
// in the browser. Keys: WASD move · Shift run · Ctrl/C crouch (silent) ·
// F flashlight · R fresh battery · B behaviour debug · Esc release mouse.
import * as THREE from '../vendor/three.module.js';
import { buildWorld } from './world.js';
import { Flashlight } from './flashlight.js';
import { buildCreature, GazeController, CreatureAnimator } from './creature.js';
import { CreatureAI, State, resolveCircle } from './ai.js';

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1016);
scene.fog = new THREE.FogExp2(0x0d1016, 0.024);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 90);
// very low ambient so darkness has shape, but is never flat black (§4)
scene.add(new THREE.HemisphereLight(0x2a3441, 0x0a0c10, 0.16));
scene.add(camera);

// ---------- world ----------
const world = buildWorld(scene);

// ---------- player ----------
const player = {
  pos: new THREE.Vector3(0, 0, 4.5),
  yaw: Math.PI, pitch: 0, // looking down the east corridor (+x → yaw... set below)
  crouch: false, run: false, noise: 0,
  eye: 1.62, radius: 0.34,
  velocity: new THREE.Vector3(),
};
player.yaw = -Math.PI / 2; // face +X (east corridor)

const keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyF') flashlight.toggle();
  if (e.code === 'KeyR') { flashlight.recharge(); subtitle('Fresh battery inserted.'); }
  if (e.code === 'KeyB') { debugOn = !debugOn; debugEl.style.display = debugOn ? 'block' : 'none'; }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'KeyC'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

const canvasEl = renderer.domElement;
const overlay = document.getElementById('overlay');
overlay.addEventListener('click', () => canvasEl.requestPointerLock());
document.addEventListener('pointerlockchange', () => {
  overlay.style.display = document.pointerLockElement === canvasEl ? 'none' : 'flex';
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvasEl) return;
  player.yaw -= e.movementX * 0.0023;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0023, -1.35, 1.35);
});

// ---------- flashlight (§5) ----------
const flashlight = new Flashlight(camera);

// ---------- creature (§6–§8) ----------
const creatureParts = buildCreature();
const creatureRoot = creatureParts.root;
creatureRoot.position.set(15, -0.2, 0); // feet planted (anatomy built above y=0 baseline)
creatureRoot.rotation.y = Math.PI / 2;
scene.add(creatureRoot);
const gaze = new GazeController(creatureParts);
const animator = new CreatureAnimator(creatureParts);
const ai = new CreatureAI(creatureParts, {
  gaze, animator,
  player: { pos: player.pos, camera, get noise() { return player.noise; } },
  flashlight,
  occluders: world.occluders,
  patrol: world.patrol,
  observation: world.observation,
  cover: world.cover,
  onCaught: () => {
    caughtFlash();
    subtitle('Cold breath on your neck. It let go.');
    ai._retreatPoint = null;
  },
  onState: (s) => { stateBadge(s); if (s === State.Observe && !seenObserveNote) { seenObserveNote = true; subtitle('You are being watched.'); } },
  onClue: (t) => subtitle(t),
});
ai.colliders = world.colliders;
let seenObserveNote = false;

// ---------- HUD ----------
const batteryFill = document.getElementById('battery-fill');
const batteryWrap = document.getElementById('battery');
const subtitleEl = document.getElementById('subtitle');
const stateEl = document.getElementById('state-badge');
const debugEl = document.getElementById('debug');
const caughtEl = document.getElementById('caught');
let debugOn = true;
let subtitleTimer = 0;
function subtitle(text) {
  subtitleEl.textContent = text;
  subtitleEl.style.opacity = '1';
  subtitleTimer = 4.2;
}
function stateBadge(s) {
  stateEl.textContent = s === State.Observe ? 'OBSERVING YOU' : s.toUpperCase();
  stateEl.style.borderColor = s === State.Observe ? '#c23b2a' : (s === State.Hunt ? '#ff2a18' : '#5a6470');
  stateEl.style.color = s === State.Observe ? '#e06050' : (s === State.Hunt ? '#ff5540' : '#8a94a0');
}
function caughtFlash() {
  caughtEl.style.transition = 'none';
  caughtEl.style.opacity = '0.85';
  requestAnimationFrame(() => {
    caughtEl.style.transition = 'opacity 1.4s ease';
    caughtEl.style.opacity = '0';
  });
}

// observation-awareness clue timers (§7 — rare, cooldown-gated)
let eyeContact = 0, silhouetteCooldown = 24;

// ---------- loop ----------
const clock = new THREE.Clock();
function update(dt, t) {
  // --- player movement ---
  const fwd = keys.KeyW ? 1 : keys.KeyS ? -1 : 0;
  const strafe = keys.KeyD ? 1 : keys.KeyA ? -1 : 0;
  player.run = (keys.ShiftLeft || keys.ShiftRight) && !player.crouch;
  player.crouch = keys.ControlLeft || keys.KeyC;
  const speed = player.crouch ? 1.5 : player.run ? 5.1 : 2.7;
  const dir = new THREE.Vector3(Math.sin(player.yaw) * -fwd + Math.cos(player.yaw) * strafe, 0,
                                Math.cos(player.yaw) * -fwd - Math.sin(player.yaw) * strafe);
  if (dir.lengthSq() > 0) dir.normalize();
  const nx = player.pos.x + dir.x * speed * dt;
  const nz = player.pos.z + dir.z * speed * dt;
  const res = resolveCircle(nx, nz, player.radius, world.colliders);
  player.pos.x = res.x; player.pos.z = res.z;
  // noise for creature hearing (§7): silent crouch, walking, running
  player.noise = dir.lengthSq() > 0 ? (player.crouch ? 0.15 : player.run ? 1.6 : 0.9) : 0;
  // head-bob + eye height
  const bob = dir.lengthSq() > 0 ? Math.sin(t * (player.run ? 11 : 7.4)) * (player.run ? 0.045 : 0.028) : 0;
  const eyeH = player.crouch ? 1.05 : player.eye;
  camera.position.set(player.pos.x, eyeH + bob, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

  // --- systems ---
  flashlight.update(dt, t);
  for (const fl of world.lights) fl.update(dt, t);
  world.dust.userData.update(dt);
  ai.updatePerception(dt);
  ai.update(dt);
  animator.update(dt, ai._moveSpeed);
  gaze.update(dt);

  // --- observation awareness clues (§7) ---
  silhouetteCooldown -= dt;
  const dist = creatureRoot.position.distanceTo(player.pos);
  const playerLooking = ai.isPlayerLookingAtMe();
  if (ai.state === State.Observe && performance.now() / 1000 > forcedLookAwayUntil) {
    if (playerLooking && ai.canSeePlayer) {
      eyeContact += dt;
      if (eyeContact > 1.7) {
        ai.forceLookAway(2.6); // it breaks the stare (§7)
        eyeContact = 0;
        if (silhouetteCooldown < 20) subtitle('Eye contact. It looked away first.');
        silhouetteCooldown = Math.max(silhouetteCooldown, 14);
      }
    } else eyeContact = Math.max(0, eyeContact - dt * 2);
    if (silhouetteCooldown <= 0 && dist > 10 && ai.canSeePlayer) {
      subtitle('A silhouette. Motionless. Watching.');
      silhouetteCooldown = 30;
    }
  }

  // --- HUD ---
  const pct = flashlight.battery / flashlight.capacity;
  batteryFill.style.width = `${Math.max(0, pct) * 100}%`;
  batteryFill.style.background = pct < 0.2 ? '#c23b2a' : '#c8b23a';
  batteryWrap.style.opacity = flashlight.on || pct < 1 ? '1' : '0.35';
  if (subtitleTimer > 0) { subtitleTimer -= dt; if (subtitleTimer <= 0) subtitleEl.style.opacity = '0'; }
  if (debugOn) {
    const seeTxt = ai.canSeePlayer ? 'SEES' : (ai.canHearPlayer ? 'HEARS' : 'blind');
    debugEl.textContent = `${ai.state} · ${seeTxt} · seen ${(ai.timeSinceSeen).toFixed(1)}s ago · mem(${ai.lastKnown.x.toFixed(1)}, ${ai.lastKnown.z.toFixed(1)})`;
  }
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt, clock.elapsedTime);
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
