// Creature AI (§7): perception with real limitations + FSM with dedicated
// OBSERVE state. The creature obeys its perception/memory — it NEVER has
// perfect knowledge of the player. Mirrors unity-horror/Scripts/Core/CreatureAI.cs
// (archetype here: THE STALKER — watches long, repositions when unseen,
// retreats when discovered).
import * as THREE from '../vendor/three.module.js';

export const State = Object.freeze({
  Patrol: 'Patrol',
  Observe: 'Observe',
  Investigate: 'Investigate',
  Hunt: 'Hunt',
  Retreat: 'Retreat',
  Search: 'Search',
});

const _ray = new THREE.Raycaster();
const V = new THREE.Vector3();

export class CreatureAI {
  constructor(parts, opts) {
    this.p = parts;               // buildCreature() result
    this.gaze = opts.gaze;
    this.animator = opts.animator;
    this.player = opts.player;    // { pos: Vector3, camera, noise: 0..1 }
    this.flashlight = opts.flashlight;
    this.occluders = opts.occluders;
    this.patrol = opts.patrol;
    this.observation = opts.observation;
    this.cover = opts.cover;
    this.onCaught = opts.onCaught || (() => {});
    this.onState = opts.onState || (() => {});
    this.onClue = opts.onClue || (() => {});

    // stalker personality (CreaturePersonality: Stalker preset)
    this.visionRange = 26;
    this.visionAngle = 110;
    this.hearingRange = 15;
    this.memoryDuration = 12;
    this.observeDuration = 26;
    this.commitTime = 2.6;
    this.observeDistance = 12;
    this.repositionWhenUnseen = true;
    this.retreatWhenDiscovered = true;
    this.patrolSpeed = 1.5;
    this.huntSpeed = 3.4;
    this.repositionCooldown = 0;
    this.discoveredHold = 0;

    this.state = State.Patrol;
    this._patrolIdx = 0;
    this._stateT = 0;
    this._observeT = 0;
    this._commit = 0;
    this._repathCooldown = 0;
    this.lastKnown = new THREE.Vector3();
    this.timeSinceSeen = 9999;
    this.canSeePlayer = false;
    this.canHearPlayer = false;
    this.hasLOS = false;
    this._eye = new THREE.Vector3();
    this._targetPos = null;   // current nav target
    this._moveSpeed = 0;
    this._searchIdx = 0;
    this._retreatPoint = null;
    this._headYawClamp = THREE.MathUtils.degToRad(55);
    this._forceLookAwayUntil = 0;
    this._clueCooldown = 0;
  }

  // ---------- perception ----------
  losTo(point, fromPoint) {
    const dir = V.copy(point).sub(fromPoint);
    const dist = dir.length();
    dir.normalize();
    _ray.set(fromPoint, dir);
    _ray.far = dist - 0.15;
    const hits = _ray.intersectObjects(this.occluders, false);
    return hits.length === 0;
  }

  eyePos(out) { return out.set(this.p.root.position.x, this.p.root.position.y + 2.35, this.p.root.position.z); }

  updatePerception(dt) {
    const pp = this.player.pos;
    this.eyePos(this._eye);
    const dist = this._eye.distanceTo(pp);
    // vision cone
    let sees = false;
    if (dist < this.visionRange) {
      V.copy(pp).sub(this._eye).normalize();
      // creature forward (body) — vision is body-based; gaze is independent
      const fwd = V0.set(0, 0, -1).applyQuaternion(this.p.root.quaternion);
      const angle = THREE.MathUtils.radToDeg(fwd.angleTo(V));
      if (angle < this.visionAngle / 2) {
        sees = this.losTo(pp, this._eye);
      }
    }
    this.hasLOS = sees;
    this.canSeePlayer = sees;
    if (sees) {
      this.lastKnown.copy(pp);
      this.timeSinceSeen = 0;
      this._commit += dt;
    } else {
      this.timeSinceSeen += dt;
      this._commit = 0;
    }
    // hearing — player noise value (0 silent, 1 walking, 1.6 running)
    const noise = this.player.noise || 0;
    const pdist = this.p.root.position.distanceTo(pp);
    this.canHearPlayer = noise > 0.2 && pdist < this.hearingRange * Math.min(1.25, noise);
    if (this.canHearPlayer && !sees) {
      // hearing is imprecise: remember approximate area (§7)
      this.lastKnown.copy(pp).add(randOffset(1.6));
      this.timeSinceSeen = Math.min(this.timeSinceSeen, 3);
    }
    if (this.timeSinceSeen > this.memoryDuration) {
      this.lastKnown.copy(this.p.root.position); // memory expired (§7)
    }
  }

  isPlayerLookingAtMe() {
    const cam = this.player.camera;
    V.copy(this.p.root.position).setY(this.p.root.position.y + 1.9).sub(cam.position);
    const dist = V.length();
    if (dist > 40) return false;
    V.normalize();
    const dot = cam.getWorldDirection(V0).dot(V);
    const threshold = THREE.MathUtils.lerp(0.72, 0.93, THREE.MathUtils.clamp(dist / 18, 0, 1));
    if (dot < threshold) return false;
    // must also be visible to count as "discovered"
    return this.losTo(this.p.root.position.clone().setY(this.p.root.position.y + 1.9), cam.position);
  }

  isLitByFlashlight() {
    const fl = this.flashlight;
    if (!fl || !fl.on) return false;
    const sp = fl.spot;
    V.copy(this.p.root.position).setY(this.p.root.position.y + 1.8).sub(sp.getWorldPosition(V0));
    const dist = V.length();
    if (dist > sp.distance) return false;
    V.normalize();
    if (sp.getWorldDirection(V0).dot(V) < 0.82) return false;
    return this.losTo(this.p.root.position.clone().setY(this.p.root.position.y + 1.8), sp.getWorldPosition(V0));
  }

  // ---------- FSM ----------
  update(dt) {
    this._stateT += dt;
    this._repathCooldown -= dt;
    this._clueCooldown -= dt;
    const looking = this.isPlayerLookingAtMe();
    const lit = this.isLitByFlashlight();
    switch (this.state) {
      case State.Patrol: this.patrolStep(dt); break;
      case State.Observe: this.observeStep(dt, looking, lit); break;
      case State.Investigate: this.investigateStep(dt); break;
      case State.Hunt: this.huntStep(dt); break;
      case State.Retreat: this.retreatStep(dt); break;
      case State.Search: this.searchStep(dt); break;
    }
    this.moveStep(dt);
    this.gazeStep(dt);
  }

  setState(s) {
    if (this.state === s) return;
    this.state = s;
    this._stateT = 0;
    this._observeT = 0;
    this.onState(s);
  }

  navTo(v) {
    this._targetPos = v ? (v.clone ? v.clone() : new THREE.Vector3(v.x, 0, v.z)) : null;
    this._repathCooldown = 1.2;
  }

  patrolStep(dt) {
    this._moveSpeed = this.patrolSpeed;
    if (!this._targetPos || this.p.root.position.distanceTo(this._targetPos) < 0.7 || this._repathCooldown <= 0) {
      this._patrolIdx = (this._patrolIdx + 1) % this.patrol.length;
      this.navTo(this.patrol[this._patrolIdx]);
    }
    if (this.canSeePlayer) { this.setState(State.Observe); this.navTo(null); this._moveSpeed = 0; }
    else if (this.canHearPlayer) { this.setState(State.Investigate); this.navTo(this.lastKnown); }
  }

  observeStep(dt, looking, lit) {
    this._moveSpeed = 0; // stand still and watch (§7)
    this._observeT += dt;
    const dist = this.p.root.position.distanceTo(this.player.pos);
    // discovered: stared at + lit, or stared at while close, long enough
    if (looking) this.discoveredHold += dt; else this.discoveredHold = Math.max(0, this.discoveredHold - dt * 2);
    const discovered = (looking && lit) || (looking && this.discoveredHold > 2.0 && dist < 14);
    if (discovered && this.retreatWhenDiscovered) {
      this.setState(State.Retreat);
      this._retreatPoint = this.pickRetreat();
      this.navTo(this._retreatPoint);
      if (this._clueCooldown <= 0) {
        this.onClue('You saw it. It is leaving.');
        this._clueCooldown = 14;
      }
      return;
    }
    // commit to hunt after sustained sight (§7)
    if (this.canSeePlayer && this._commit >= this.commitTime && dist < 16) {
      this.setState(State.Hunt);
      return;
    }
    // reposition only when unseen (§7)
    if (this.repositionWhenUnseen && !looking && this._repathCooldown <= 0
        && this._observeT > 3 && this.timeSinceSeen > 0.6) {
      const p = this.pickObservation();
      if (p && p.distanceTo(this.p.root.position) > 2.5) {
        this._moveSpeed = this.patrolSpeed * 1.5;
        this.navTo(p);
        this._repathCooldown = 7;
      }
    }
    // abandon (§7): investigate last-known, search cover, or resume patrol
    const lostTooLong = this.timeSinceSeen > 5;
    if (this._observeT > this.observeDuration || lostTooLong) {
      if (this.timeSinceSeen < this.memoryDuration) { this.setState(State.Investigate); this.navTo(this.lastKnown); }
      else { this.setState(State.Patrol); this.navTo(null); }
    }
  }

  investigateStep(dt) {
    this._moveSpeed = this.patrolSpeed * 1.7;
    if (!this._targetPos) this.navTo(this.lastKnown);
    const atPoint = this.p.root.position.distanceTo(this._targetPos || this.lastKnown) < 0.8;
    if (atPoint) {
      this._moveSpeed = 0;
      // scan the area, then search or give up (§7)
      if (this._stateT > 4.5) {
        if (Math.random() < 0.6) { this.setState(State.Search); this.navTo(null); }
        else { this.setState(State.Patrol); this.navTo(null); }
      }
    }
    if (this.canSeePlayer && this._commit >= this.commitTime * 0.5) { this.setState(State.Hunt); }
    else if (this.canSeePlayer) { this.setState(State.Observe); }
  }

  huntStep(dt) {
    this._moveSpeed = this.huntSpeed;
    if (this.canSeePlayer || this.timeSinceSeen < this.memoryDuration) {
      this.navTo(this.lastKnown);
    } else {
      this.setState(State.Search); this.navTo(null); return;
    }
    const dist = this.p.root.position.distanceTo(this.player.pos);
    if (dist < 1.35) {
      this.onCaught();
      this._retreatPoint = this.cover[0] ? this.pickObservation() : null;
      this.setState(State.Retreat);
      this.navTo(this._retreatPoint);
    }
  }

  retreatStep(dt) {
    this._moveSpeed = this.patrolSpeed * 2.0;
    if (!this._targetPos || this.p.root.position.distanceTo(this._targetPos) < 0.9 || this._repathCooldown <= 0 && this._stateT > 2.5) {
      // resume watching from a different location (§7)
      this.setState(State.Observe);
      this.navTo(null);
      this._repathCooldown = 5;
    }
  }

  searchStep(dt) {
    this._moveSpeed = this.patrolSpeed * 1.4;
    if (!this._targetPos || this.p.root.position.distanceTo(this._targetPos) < 0.8) {
      // search cover near last-known (§7)
      const p = this.cover[this._searchIdx++ % this.cover.length];
      if (p.distanceTo(this.lastKnown) < 18) this.navTo(p); else { this.setState(State.Patrol); this.navTo(null); }
      if (this._stateT > 10) { this.setState(State.Patrol); this.navTo(null); }
    }
    if (this.canSeePlayer) this.setState(State.Observe);
  }

  pickObservation() {
    // prefer points with LOS to the player's rough area but away from them
    let best = null, bestScore = -1e9;
    for (const p of this.observation) {
      const d = p.distanceTo(this.player.pos);
      if (d < 4) continue; // too close to hide
      const visible = this.losTo(this.player.pos, eyeAt(p));
      const score = (visible ? 10 : -4) - Math.abs(d - this.observeDistance) * 0.8;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  pickRetreat() {
    let best = null, bestD = -1;
    for (const p of this.cover) {
      const d = p.distanceTo(this.player.pos);
      if (d > bestD) { bestD = d; best = p; }
    }
    return best;
  }

  // ---------- movement & gaze ----------
  moveStep(dt) {
    const speed = this._moveSpeed;
    this.animator && (this.animator._targetSpeed = speed);
    if (speed > 0.01 && this._targetPos) {
      V.copy(this._targetPos).sub(this.p.root.position); V.y = 0;
      const d = V.length();
      if (d > 0.05) {
        V.normalize();
        const step = Math.min(speed * dt, d);
        const nx = this.p.root.position.x + V.x * step;
        const nz = this.p.root.position.z + V.z * step;
        // slide against colliders (creature radius 0.42)
        const resolved = resolveCircle(nx, nz, 0.42, this.colliders);
        this.p.root.position.x = resolved.x;
        this.p.root.position.z = resolved.z;
        // face movement direction smoothly (§8 slow body rotation)
        const targetYaw = Math.atan2(V.x, V.z) + Math.PI;
        this.p.root.rotation.y = lerpAngle(this.p.root.rotation.y, targetYaw, Math.min(1, dt * 3.5));
      }
    } else if (this.state === State.Observe && this.canSeePlayer) {
      // slowly rotate body toward the player while watching (§8)
      V.copy(this.player.pos).sub(this.p.root.position);
      const targetYaw = Math.atan2(V.x, V.z) + Math.PI;
      this.p.root.rotation.y = lerpAngle(this.p.root.rotation.y, targetYaw, Math.min(1, dt * 1.2));
    }
  }

  gazeStep(dt) {
    // forced look-away window (player made eye contact — §7 the creature breaks the stare)
    if (this._forceLookAwayUntil > 0) {
      if (performance.now() / 1000 < this._forceLookAwayUntil) { this.gaze.lookAway(); return; }
      this._forceLookAwayUntil = 0;
    }
    if (this.state === State.Observe || this.state === State.Search) {
      if (this.canSeePlayer || this.timeSinceSeen < 2.5) {
        this.gaze.track(this.player.pos.clone().add(V0.set(0, 1.55, 0)));
        return;
      }
      // watch where it last knew you — unless memory expired at own feet (§7)
      if (this.lastKnown.distanceTo(this.p.root.position) > 1.2) this.gaze.track(this.lastKnown);
      else this.gaze.lookAway();
    } else if (this.state === State.Investigate || this.state === State.Hunt) {
      this.gaze.track(this.canSeePlayer || this.timeSinceSeen < this.memoryDuration ? this.lastKnown.clone().add(V0.set(0, 1.55, 0)) : this._targetPos || this.lastKnown);
    } else if (this.state === State.Patrol || this.state === State.Retreat) {
      this.gaze.lookAway();
    }
  }

  forceLookAway(seconds) { this._forceLookAwayUntil = performance.now() / 1000 + seconds; }

  // external collision data (set by main after world build)
  set colliders(c) { this._colliders = c; }
  get colliders() { return this._colliders; }
}

function eyeAt(p) { return new THREE.Vector3(p.x, 2.3, p.z); }
function randOffset(m) {
  return new THREE.Vector3((Math.random() - 0.5) * 2 * m, 0, (Math.random() - 0.5) * 2 * m);
}
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
// resolveCircle: push a circle out of axis-aligned box colliders (2D XZ)
export function resolveCircle(x, z, r, boxes) {
  for (const b of boxes) {
    const min = b.min, max = b.max;
    if (max.y < 0.25 || min.y > 2.2) continue; // ignore ceiling/floor-level props
    const cx = THREE.MathUtils.clamp(x, min.x, max.x);
    const cz = THREE.MathUtils.clamp(z, min.z, max.z);
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * r;
        z = cz + (dz / d) * r;
      } else {
        // center inside box: push out along smallest axis
        const pushL = x - min.x + r, pushR = max.x - x + r;
        const pushT = z - min.z + r, pushB = max.z - z + r;
        const m = Math.min(pushL, pushR, pushT, pushB);
        if (m === pushL) x = min.x - r; else if (m === pushR) x = max.x + r;
        else if (m === pushT) z = min.z - r; else z = max.z + r;
      }
    }
  }
  return { x, z };
}

const V0 = new THREE.Vector3();
