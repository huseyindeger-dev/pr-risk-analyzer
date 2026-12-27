// Lighting system (§4): purpose-driven flicker patterns, glow sprites,
// atmospheric fog helpers. Every pattern has an artistic purpose — no random
// flicker spam. Mirrors unity-horror/Scripts/Lighting/FlickeringLight.cs.
import * as THREE from '../vendor/three.module.js';

export const Pattern = Object.freeze({
  Steady: 'steady',
  FluorescentDying: 'fluorescent',
  EmergencyStrobe: 'strobe',
  ElectricalFailure: 'failure',
  SlowPulse: 'pulse',
});

// Additive glow sprite = cheap controlled "bloom" around emissive fixtures.
export function glowSprite(color, scale = 1, intensity = 1) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, `rgba(255,255,255,${0.9 * intensity})`);
  grd.addColorStop(0.25, color + '');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  spr.scale.set(scale, scale, 1);
  return spr;
}

// FlickeringLight — drives a THREE.Light's intensity with a pattern + seed.
export class FlickeringLight {
  constructor(light, pattern = Pattern.FluorescentDying, opts = {}) {
    this.light = light;
    this.pattern = pattern;
    this.baseIntensity = opts.baseIntensity ?? light.intensity;
    this.amount = opts.amount ?? 0.7;
    this.burstInterval = opts.burstInterval ?? 7;
    this.seed = Math.random() * 100;
    this._burstTimer = this.burstInterval * Math.random();
    this.enabled = true;
    this.glow = null; // optional synced glow sprite
  }

  update(dt, t) {
    if (!this.enabled || !this.light) return;
    t = t + this.seed;
    let k = 1;
    switch (this.pattern) {
      case Pattern.Steady: k = 1; break;
      case Pattern.FluorescentDying: {
        // Fast buzz + occasional dropouts (dying tube, §4)
        k = 1 - this.amount * (0.5 + 0.5 * Math.sin(t * 47) * Math.sin(t * 31));
        if (Math.sin(t * 0.7) > 0.92) k *= 0.25;
        break;
      }
      case Pattern.EmergencyStrobe: {
        // Slow deliberate strobe — reads as emergency, not noise (§4)
        k = Math.sin(t * 2.2) > 0 ? 1 : 0.06;
        break;
      }
      case Pattern.ElectricalFailure: {
        this._burstTimer -= dt;
        if (this._burstTimer <= 0) this._burstTimer = this.burstInterval * (0.6 + Math.random() * 0.8);
        const inBurst = this._burstTimer < 1.1;
        k = inBurst ? 0.1 + Math.random() * 0.9 : 1;
        break;
      }
      case Pattern.SlowPulse: k = 0.75 + 0.25 * Math.sin(t * 1.1); break;
    }
    this.light.intensity = this.baseIntensity * k;
    if (this.glow) this.glow.material.opacity = Math.min(1, k);
  }
}

// Atmospheric dust motes (§10) — budgeted, drifts through light beams.
export function dustField(count, bounds) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = bounds.min.x + Math.random() * (bounds.max.x - bounds.min.x);
    pos[i * 3 + 1] = 0.1 + Math.random() * 3.2;
    pos[i * 3 + 2] = bounds.min.z + Math.random() * (bounds.max.z - bounds.min.z);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0x9a9a8c, size: 0.014, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.update = (dt) => {
    const p = geo.attributes.position;
    for (let i = 0; i < count; i++) {
      let y = p.getY(i) + dt * 0.018 * (0.6 + (i % 5) / 8);
      let x = p.getX(i) + Math.sin(i + performance.now() * 0.0002) * dt * 0.02;
      if (y > 3.4) y = 0.1;
      p.setY(i, y); p.setX(i, x);
    }
    p.needsUpdate = true;
  };
  return pts;
}

// Volumetric-like flashlight cone shader (§5) — mirrors
// unity-horror/Shaders/FlashlightCone.shader: fresnel edge fade + length falloff.
export function coneMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uIntensity: { value: 0.0 }, uTint: { value: new THREE.Color(1.0, 0.97, 0.88) } },
    vertexShader: `
      varying float vDist; varying vec3 vNormal; varying vec3 vView;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = abs(position.z);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uIntensity; uniform vec3 uTint;
      varying float vDist; varying vec3 vNormal; varying vec3 vView;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vView), normalize(vNormal))), 2.2);
        float edge = mix(0.25, 1.0, fres);
        float len = pow(max(0.0, 1.0 - vDist / 26.0), 1.5);
        float a = 0.16 * uIntensity * edge * len;
        gl_FragColor = vec4(uTint, a);
      }`,
  });
}
