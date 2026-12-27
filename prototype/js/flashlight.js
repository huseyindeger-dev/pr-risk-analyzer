// Realistic flashlight (§5): battery, smooth toggle, low-power flicker,
// shadow-casting spotlight + volumetric cone, movement-following smoothing.
import * as THREE from '../vendor/three.module.js';
import { coneMaterial } from './lighting.js';

export class Flashlight {
  constructor(camera) {
    this.camera = camera;
    this.battery = 100;
    this.capacity = 100;
    this.drainPerSecond = 1.0;
    this.flickerThreshold = 18;
    this.on = false;
    this._blend = 0;
    this._flickerSeed = Math.random() * 100;

    this.spot = new THREE.SpotLight(0xfff2dc, 0, 26, THREE.MathUtils.degToRad(30), 0.55, 1.4);
    this.spot.castShadow = true;
    this.spot.shadow.mapSize.set(1024, 1024);
    this.spot.shadow.camera.near = 0.2;
    this.spot.shadow.camera.far = 26;
    this.spot.shadow.bias = -0.0004;
    // light sits slightly below/right of the eye (hand-held feel); camera forward = -Z
    this.spot.position.set(0.12, -0.14, 0.05);
    this.spot.target.position.set(0.12, -0.14, -1);
    camera.add(this.spot, this.spot.target);

    // Volumetric-looking cone, apex at the bulb, opening toward -Z.
    const len = 26, rad = Math.tan(THREE.MathUtils.degToRad(15)) * len;
    const geo = new THREE.ConeGeometry(rad, len, 26, 6, true);
    geo.translate(0, -len / 2, 0);
    geo.rotateX(Math.PI / 2); // apex at origin, base toward -Z
    this.coneMesh = new THREE.Mesh(geo, coneMaterial());
    this.coneMesh.frustumCulled = false;
    this.coneMesh.position.copy(this.spot.position);
    camera.add(this.coneMesh);
  }

  toggle() {
    if (!this.on && this.battery <= 0) return;
    this.on = !this.on;
    return this.on;
  }

  recharge(v = 100) { this.battery = Math.min(this.capacity, this.battery + v); }

  update(dt, t) {
    this._blend = THREE.MathUtils.moveTowards(this._blend, this.on ? 1 : 0, dt * 5.5);
    let flicker = 1;
    if (this.on && this.battery < this.flickerThreshold) {
      flicker = 0.5 + 0.5 * Math.abs(Math.sin(t * 31 + this._flickerSeed) * Math.sin(t * 13.7));
      // occasional deep dropout
      if (Math.sin(t * 9.1 + this._flickerSeed) > 0.96) flicker *= 0.3;
    }
    const intensity = 90 * this._blend * flicker; // candela-ish
    this.spot.intensity = intensity;
    this.coneMesh.material.uniforms.uIntensity.value = this._blend * flicker;
    this.coneMesh.visible = this._blend > 0.02;
    if (this.on) {
      this.battery = Math.max(0, this.battery - this.drainPerSecond * dt);
      if (this.battery <= 0) this.on = false;
    }
  }
}
