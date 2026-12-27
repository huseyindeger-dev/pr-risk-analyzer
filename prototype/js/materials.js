// Texture & material factory (§3). Canvas-authored albedo/roughness/bump maps
// with per-surface variation: painted metal, rusted steel, bare steel,
// concrete, rubber, biological. Consistent texel density per asset class.
import * as THREE from '../vendor/three.module.js';

function canvas(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function noise(g, s, n, alpha, lo, hi) {
  for (let i = 0; i < n; i++) {
    const v = lo + Math.random() * (hi - lo);
    g.fillStyle = `rgba(${v|0},${v|0},${v|0},${alpha})`;
    const r = 0.5 + Math.random() * 2.2;
    g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
}

function streaks(g, s, n, color) {
  for (let i = 0; i < n; i++) {
    g.strokeStyle = color;
    g.globalAlpha = 0.04 + Math.random() * 0.10;
    g.lineWidth = 1 + Math.random() * 5;
    const x = Math.random() * s, len = s * (0.1 + Math.random() * 0.5);
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 30, len); g.stroke();
  }
  g.globalAlpha = 1;
}

export const Tex = {
  concreteFloor: (s = 1024) => canvas(s, (g, s) => {
    g.fillStyle = '#4a4a46'; g.fillRect(0, 0, s, s);
    noise(g, s, 9000, 0.22, 30, 105);
    streaks(g, s, 40, '#26241f');
    // stains / moisture pools
    for (let i = 0; i < 10; i++) {
      const grd = g.createRadialGradient(x2(s), x2(s), 8, x2(s), x2(s), 40 + Math.random() * 120);
      grd.addColorStop(0, 'rgba(28,26,22,0.30)'); grd.addColorStop(1, 'rgba(28,26,22,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
    // expansion joints
    g.strokeStyle = 'rgba(20,20,20,0.55)'; g.lineWidth = 3;
    for (let i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(s * i / 4, 0); g.lineTo(s * i / 4, s); g.stroke();
      g.beginPath(); g.moveTo(0, s * i / 4); g.lineTo(s, s * i / 4); g.stroke();
    }
    // painted hazard edge
    g.fillStyle = 'rgba(150,140,60,0.10)'; g.fillRect(0, 0, s, 26);
  }),

  panelWall: (s = 512) => canvas(s, (g, s) => {
    g.fillStyle = '#5c6066'; g.fillRect(0, 0, s, s);
    noise(g, s, 5000, 0.16, 40, 120);
    streaks(g, s, 26, '#33363a');
    // panel separation
    g.strokeStyle = 'rgba(30,32,35,0.9)'; g.lineWidth = 4;
    g.strokeRect(6, 6, s - 12, s - 12);
    g.beginPath(); g.moveTo(s / 2, 6); g.lineTo(s / 2, s - 6); g.stroke();
    // rivets
    g.fillStyle = 'rgba(150,152,158,0.85)';
    for (const [x, y] of [[22, 22], [s - 22, 22], [22, s - 22], [s - 22, s - 22], [s / 2 - 7, 22], [s / 2 + 7, 22], [s / 2 - 7, s - 22], [s / 2 + 7, s - 22]]) {
      g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    }
    // rust bleeding from rivets
    g.fillStyle = 'rgba(122,74,38,0.20)';
    for (const [x, y] of [[22, 22], [s - 22, 22], [s / 2 - 7, 22]]) { g.beginPath(); g.ellipse(x, y + 26, 8, 22, 0, 0, 7); g.fill(); }
  }),

  rust: (s = 512) => canvas(s, (g, s) => {
    g.fillStyle = '#6e4527'; g.fillRect(0, 0, s, s);
    noise(g, s, 8000, 0.30, 40, 130);
    streaks(g, s, 60, '#3a2313');
    for (let i = 0; i < 14; i++) {
      const grd = g.createRadialGradient(Math.random() * s, Math.random() * s, 2, Math.random() * s, Math.random() * s, 30 + Math.random() * 70);
      grd.addColorStop(0, 'rgba(160,90,40,0.35)'); grd.addColorStop(1, 'rgba(160,90,40,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
  }),

  paintedMetal: (s = 512) => canvas(s, (g, s) => {
    g.fillStyle = '#31465a'; g.fillRect(0, 0, s, s);
    noise(g, s, 3600, 0.10, 60, 150);
    streaks(g, s, 20, '#1c2833');
    // paint deterioration: chipped corners revealing steel
    for (let i = 0; i < 22; i++) {
      g.fillStyle = 'rgba(118,122,128,0.75)';
      const w = 3 + Math.random() * 14;
      g.fillRect(Math.random() * s, Math.random() * s, w, w * (0.4 + Math.random()));
    }
  }),

  skin: (s = 512) => canvas(s, (g, s) => {
    g.fillStyle = '#3d3a38'; g.fillRect(0, 0, s, s);
    noise(g, s, 7000, 0.20, 22, 90);
    // mottled biological variation + grime in crevices
    for (let i = 0; i < 26; i++) {
      const grd = g.createRadialGradient(Math.random() * s, Math.random() * s, 3, Math.random() * s, Math.random() * s, 24 + Math.random() * 60);
      grd.addColorStop(0, 'rgba(84,58,52,0.30)'); grd.addColorStop(1, 'rgba(84,58,52,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
    streaks(g, s, 30, '#171412');
  }),

  bumpNoise: (s = 256) => canvas(s, (g, s) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    noise(g, s, 6000, 0.35, 40, 200);
  }),

  sign: (text, sub, tint = '#c8b23a', s = 256) => canvas(s, (g, s) => {
    g.fillStyle = '#20242a'; g.fillRect(0, 0, s, s);
    noise(g, s, 900, 0.18, 40, 110);
    g.strokeStyle = tint; g.lineWidth = 8; g.strokeRect(14, 14, s - 28, s - 28);
    g.fillStyle = tint;
    g.font = 'bold 44px monospace'; g.textAlign = 'center';
    g.fillText(text, s / 2, s / 2 - 8, s - 60);
    if (sub) { g.font = '20px monospace'; g.fillStyle = '#9aa2ab'; g.fillText(sub, s / 2, s / 2 + 34, s - 70); }
    // grime
    streaks(g, s, 14, '#0c0e10');
  }),
};

function x2(s) { return Math.random() * s; }

// ---- Materials (consistent response per surface type, §3) ----
export const Mat = (() => {
  const bump = Tex.bumpNoise(256);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    floor: std({ map: Tex.concreteFloor(1024), roughness: 0.94, metalness: 0.02, bumpMap: bump, bumpScale: 0.35 }),
    wallPanel: std({ map: Tex.panelWall(512), roughness: 0.72, metalness: 0.45, bumpMap: bump, bumpScale: 0.18 }),
    painted: std({ map: Tex.paintedMetal(512), roughness: 0.5, metalness: 0.35, bumpMap: bump, bumpScale: 0.2 }),
    rusted: std({ map: Tex.rust(512), roughness: 0.9, metalness: 0.25, bumpMap: bump, bumpScale: 0.3 }),
    steel: std({ color: 0x8b9095, roughness: 0.34, metalness: 0.92 }),
    darkSteel: std({ color: 0x3a3f44, roughness: 0.5, metalness: 0.85 }),
    rubber: std({ color: 0x121212, roughness: 0.96, metalness: 0.0 }),
    concretePlain: std({ color: 0x4c4c48, roughness: 0.95, metalness: 0.02 }),
    glass: std({ color: 0xaebfc8, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.28 }),
    skin: std({ map: Tex.skin(512), roughness: 0.56, metalness: 0.04, bumpMap: bump, bumpScale: 0.5 }),
    tooth: std({ color: 0xc9c1ae, roughness: 0.35, metalness: 0.05 }),
    eyeball: std({ color: 0xd8cfa8, roughness: 0.15, metalness: 0.0 }),
    pupil: std({ color: 0x050505, roughness: 0.1, metalness: 0.0 }),
    eyelid: std({ color: 0x35302c, roughness: 0.6, metalness: 0.0 }),
  };
})();
