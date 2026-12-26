// ramp.js — vuurballen, brokstukken en de brand als de maan breekt. Alles in-game getekend: een paar soorten plaatjes, elk in één teken-opdracht.
import * as THREE from 'three';
import { steen, vuur } from './maan.js';
import { ST } from './stijl.js';
const INK = '#1a0b38', TAU = Math.PI * 2, tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const hash = (n) => { const q = Math.sin(n * 127.1 + 11.7) * 43758.5453; return q - Math.floor(q); };
/** een vlam met inktrand, drie standen */
function vlamTex(f) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320; const x = c.getContext('2d');
  const lap = (b, h, k, e) => { x.fillStyle = k; x.beginPath(); x.moveTo(128 - b, 262); x.quadraticCurveTo(128, 262 + b * 0.55 + e, 128 + b, 262); const N = 4; for (let i = 0; i <= N * 2; i++) { const u = i / (N * 2), px = 128 + b * (1 - 2 * u), top = i % 2 ? 262 - h * (0.50 + 0.50 * Math.sin(u * Math.PI)) * (0.80 + 0.20 * Math.sin(i * 2.3 + f * 2.1)) : 262 - h * 0.36 * Math.sin(u * Math.PI); if (i) x.quadraticCurveTo(px + b * 0.16 * Math.sin(f * 2.1 + i), (top + 262 - h * 0.3) / 2, px + (i % 2 ? 9 * Math.sin(f * 2.1 + i * 1.3) : 0), top); } x.closePath(); x.fill(); };
  lap(112, 246, INK, 8); lap(100, 228, '#e8301c', 0); lap(76, 176, '#ff8420', 0); lap(50, 120, '#ffd23a', 0); lap(25, 66, '#fff6c0', 0); return tex(c);
}
export function maakRamp(scene) {
  const g = new THREE.Group(); g.name = 'ramp'; g.visible = false; scene.add(g); let K = null, uit = 0; const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  const inst = (map, n, orde, anker = 0) => { const geo = new THREE.PlaneGeometry(1, 1).translate(0, anker, 0), m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }), n); m.renderOrder = orde; m.frustumCulled = false; m.count = 0; m.max = n; g.add(m); return m; };
  const zet = (m, x, y, z, sx, sy, rz = 0) => { if (m.count >= m.max) return; _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(Z, rz), _s.set(sx, sy, 1)); m.setMatrixAt(m.count++, _m); };
  function bouw() {
    const vl = [0, 1, 2].map(vlamTex), koud = steen(0), heet = steen(1); K = { achter: vl.map((t) => inst(t, 20, 0.35, 0.34)), voor: vl.map((t) => inst(t, 20, 2.62, 0.34)), brok: inst(koud, 10, 0.4), staart: inst(vuur(), 26, 2.64), bal: inst(heet, 26, 2.66) };
    // grote stukken maan, ver weg aan de hemel: ze vliegen uit elkaar vanaf de plek waar hij hing
    K.lucht = [koud, heet].map((map, k) => { const n = 7, geo = new THREE.PlaneGeometry(2, 2), a = new Float32Array(n * 4); const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: map } }, vertexShader: 'attribute vec4 plek; varying vec2 u; void main(){ float asp = projectionMatrix[1][1] / projectionMatrix[0][0], c = cos(plek.w), s = sin(plek.w); u = uv; vec2 q = mat2(c, s, -s, c) * position.xy * plek.z; gl_Position = vec4((plek.x * asp + q.x) / asp, plek.y + q.y, 0.9998, 1.0); }', fragmentShader: 'varying vec2 u; uniform sampler2D map; void main(){ gl_FragColor = texture2D(map, u); if (gl_FragColor.a < 0.02) discard; }' }), n); m.instanceMatrix.array.fill(0); geo.setAttribute('plek', new THREE.InstancedBufferAttribute(a, 4)); m.renderOrder = -58; m.frustumCulled = false; m.count = n; m.k = k; g.add(m); return m; });
  }
  const R = { vlam: 0,
    warm(aan) { if (!K) bouw(); g.visible = aan; for (const m of g.children) if (m.isInstancedMesh && m.max) m.count = aan ? 1 : 0; },
    /** S = simulatie; h, b = beeldhoogte en -breedte; vlammen op renners komen via opHoofd */
    begin(s, t) { this.s = s; this.t = t; this.aan = !!s && (s.brand > 0 || s.meteoren.length > 0); if (!this.aan) { if (g.visible) g.visible = false; return; } if (!K) bouw(); g.visible = true; for (const m of [...K.achter, ...K.voor, K.brok, K.staart, K.bal]) m.count = 0; },
    /** een brandend poppetje: vlammen op zijn hoed */
    opHoofd(x, y, z, id) { if (this.aan && this.s.brand > 0) zet(K.voor[(this.t * 11 + id) % 3 | 0], x - 0.15, y + 2.25, z + 0.12, 1.9 + 0.2 * Math.sin(this.t * 17 + id), 2.5 + 0.5 * Math.sin(this.t * 21 + id * 2), 0.18); },
    klaar(cam, asp, fx, dt, xk) {
      if (!this.aan) return; const s = this.s, t = this.t, b = cam.h * asp * 0.5 + 5;
      for (const m of s.meteoren) { if (Math.abs(m.x - cam.x) > b + 12 || Math.abs(m.y - cam.y) > cam.h * 0.5 + 16) continue; const vx = m.mee ? m.vx : m.vx, h = Math.atan2(m.vy, vx), L = m.m * 6.4 * (1 + 0.07 * Math.sin(t * 50 + m.id)); zet(K.staart, m.x - Math.cos(h) * L * 0.27, m.y - Math.sin(h) * L * 0.27, 0.5, m.m * 2.9, L, h + Math.PI / 2); zet(K.bal, m.x, m.y, 0.55, m.m * 1.75, m.m * 1.75, t * 3 + m.id); }
      if (s.brand > 0) {
        const op = Math.min(1, s.brand * 1.6);
        if (cam.y - cam.h * 0.5 < 14) { for (let i = Math.floor((cam.x - b) / 5.2); i <= (cam.x + b) / 5.2; i++) { const q = hash(i); if (q < 0.30) continue; const gr = (2.6 + 5.2 * hash(i + 0.5) ** 2) * op, f = (t * 9 + i * 1.7) % 3 | 0, X = i * 5.2 + 3 * hash(i + 0.2); zet(K.achter[(f + 3) % 3], X, -0.4, -3.4 + 1.6 * q, gr * (0.92 + 0.08 * Math.sin(t * 13 + i)), gr * 1.35 * (0.92 + 0.10 * Math.sin(t * 15 + i * 2))); }
          for (let i = Math.floor((cam.x - b) / 31); i <= (cam.x + b) / 31; i++) { const q = hash(i + 0.77); if (q < 0.25) continue; const m = 2.6 + 3.4 * q, X = i * 31 + 12 * hash(i + 0.31); zet(K.brok, X, m * 0.22, -2.9, m * 1.5, m * 1.5, q * 6); zet(K.achter[((t * 9 + i) % 3 + 3) % 3 | 0], X + 0.4, m * 0.62, -2.8, m * 0.7 * op, m * 1.1 * op); } }
        // de maan vliegt uit elkaar
        const T = s.brand; for (const L of K.lucht) { L.renderOrder = ST.n === 5 ? -204.5 : -58; const A = L.geometry.attributes.plek, n = L.count; L.visible = T < 34 && cam.y < 260; for (let i = 0; i < n; i++) { const j = i * 2 + L.k, h = j * 2.39996, v = 0.030 + 0.07 * hash(j + 3), u = 1 - Math.exp(-T * 1.3), r = 0.10 + 0.55 * hash(j + 8) * u + v * T; A.setXYZW(i, 0.30 + Math.cos(h) * r * 0.75, 0.52 + Math.sin(h) * r * 0.62 - 0.0011 * T * T, 0.08 + 0.13 * hash(j + 5), j + T * (hash(j + 9) - 0.5) * 0.9); } A.needsUpdate = true; }
      } else for (const L of K.lucht) L.visible = false;
      for (const m of [...K.achter, ...K.voor, K.brok, K.staart, K.bal]) if (m.count) m.instanceMatrix.needsUpdate = true;
    },
  };
  return R;
}
