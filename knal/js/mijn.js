// mijn.js — de mijn van de Geldkar: heuvel met poort, gang naar beneden, twee sporen, zakken geld en ingestorte stukken.
// Alles in mijnmaat: u = meters in de mijn (0 = poort), y = hoogte. De mijn schuift in zijn eigen tempo voorbij (zie physics.js), los van de weg erboven.
import * as THREE from 'three';
import { MIJN } from './physics.js';
import { AARDE_Z } from './world.js';
const INK = '#1c0f33', PP = 72;
const doek = (w, h, f, k = PP) => { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.scale(k, k); x.lineJoin = x.lineCap = 'round'; f(x, w, h); return c; };
const pad = (x, P) => { x.beginPath(); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); };
/** vlak met inktrand; licht = streep langs de bovenkant */
const vlak = (x, P, k, w = 0.13, licht) => { pad(x, P); x.fillStyle = k; x.fill(); if (licht) { x.save(); x.clip(); licht(); x.restore(); pad(x, P); } if (w) { x.strokeStyle = INK; x.lineWidth = w; x.stroke(); } };
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function balk(x, x0, y0, x1, y1, d, k = '#a8683a') {      // ruwe houten balk
  const L = Math.hypot(x1 - x0, y1 - y0); x.save(); x.translate(x0, y0); x.rotate(Math.atan2(y1 - y0, x1 - x0)); const h = d / 2;
  vlak(x, [[0, -h], [L * 0.5, -h * 1.08], [L, -h * 0.94], [L, h], [L * 0.4, h * 1.06], [0, h * 0.96]], k, 0.11, () => { x.fillStyle = 'rgba(255,214,150,.32)'; x.fillRect(0, -h, L, d * 0.26); x.fillStyle = 'rgba(40,12,40,.30)'; x.fillRect(0, h * 0.45, L, d); x.strokeStyle = 'rgba(60,24,30,.55)'; x.lineWidth = 0.04; for (let i = 0.5; i < L; i += 1.3) { x.beginPath(); x.moveTo(i, 0.02 * d); x.lineTo(i + 0.7, 0.10 * d); x.stroke(); } });
  x.fillStyle = INK; for (const a of [0.24, L - 0.24]) { x.beginPath(); x.arc(a, 0, 0.06, 0, 7); x.fill(); } x.restore();
}
function steen(x, cx, cy, r, R, k = ['#8d8aa8', '#625d80', '#b9b7cf']) {
  const n = 7, a0 = R() * 6, P = Array.from({ length: n }, (_, i) => { const a = a0 + i / n * 6.283, q = r * (0.84 + R() * 0.26); return [cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.9]; });
  vlak(x, P, k[0], 0.13, () => { x.fillStyle = k[1]; pad(x, P.map(([a, b]) => [a + r * 0.28, b + r * 0.62])); x.fill(); x.fillStyle = k[2]; pad(x, P.map(([a, b]) => [cx - r * 0.30 + (a - cx) * 0.42, cy - r * 0.40 + (b - cy) * 0.34])); x.fill(); });
}
const gloed = (x, a, b, r, k) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, k); g.addColorStop(1, 'rgba(255,190,90,0)'); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); };
function wand(x, w, h) {      // achterwand van de grote gang; 16 m breed, herhaalt
  const R = rng(71); x.fillStyle = '#33204a'; x.fillRect(0, 0, w, h);
  const keer = (f) => { for (const d of [-w, 0, w]) { x.save(); x.translate(d, 0); f(); x.restore(); } };
  for (let i = 0; i < 46; i++) { const a = R() * w, b = R() * h, r = 0.7 + R() * 1.5, k = R() < 0.5 ? '#3b2655' : '#2b1a40', s = R() * 1e6 + 1; keer(() => { const Q = rng(s | 0); pad(x, Array.from({ length: 6 }, (_, j) => { const q = r * (0.7 + Q() * 0.5); return [a + Math.cos(j * 1.047) * q, b + Math.sin(j * 1.047) * q * 0.75]; })); x.fillStyle = k; x.fill(); }); }
  for (const [a, b, s, k, l] of [[1.4, 10.6, 1, '#3fc6c0', '#a8fff0'], [9.6, 4.4, 0.8, '#a45be0', '#e2b6ff'], [14.2, 11.0, 0.8, '#3fc6c0', '#a8fff0']]) keer(() => { gloed(x, a, b, 2.4 * s, k === '#3fc6c0' ? 'rgba(80,230,220,.30)' : 'rgba(190,110,255,.30)'); for (const [d, q, z] of [[-0.45, 1.0, -0.4], [0.42, 0.9, 0.45], [0, 1.5, 0]]) { x.save(); x.translate(a + d * s, b + 0.5 * s); x.rotate(z); x.scale(s, s); vlak(x, [[-0.28, 0], [-0.3, -q * 0.7], [0, -q], [0.3, -q * 0.7], [0.28, 0]], k, 0.09, () => { x.fillStyle = l; x.fillRect(-0.2, -q, 0.16, q); }); x.restore(); } });
  for (const a of [4, 12]) { balk(x, a, h + 0.3, a, 0.5, 0.62, '#7d4a35'); balk(x, a, 2.7, a + 1.7, 0.7, 0.38, '#6d3f31'); balk(x, a, 2.7, a - 1.7, 0.7, 0.38, '#6d3f31'); }
  balk(x, -1, 0.42, w + 1, 0.42, 0.62, '#855039');
  for (const [a, b] of [[8, 2.2], [0, 8.0], [16, 8.0]]) { gloed(x, a, b + 0.4, 3.0, 'rgba(255,196,90,.42)'); x.strokeStyle = INK; x.lineWidth = 0.07; x.beginPath(); x.moveTo(a, b < 4 ? 0.6 : b - 1.0); x.lineTo(a, b); x.stroke(); vlak(x, [[a - 0.34, b], [a + 0.34, b], [a + 0.27, b + 0.8], [a - 0.27, b + 0.8]], '#ffd968', 0.1, () => { x.fillStyle = '#fff6c8'; x.fillRect(a - 0.14, b, 0.2, 0.9); }); vlak(x, [[a - 0.44, b + 0.02], [a, b - 0.34], [a + 0.44, b + 0.02]], '#7a4634', 0.09); }
}
function poort(x) {      // houten poort, voorkant van de heuvel; 8 x 8, grond op y = 6.6
  const g = 7.2; balk(x, 1.5, g, 1.7, 1.7, 0.85); balk(x, 6.4, g, 6.2, 1.7, 0.85); balk(x, 0.7, 1.7, 7.2, 1.55, 1.0, '#bb7742'); balk(x, 1.8, 3.4, 3.1, 1.9, 0.5, '#8f5733'); balk(x, 6.1, 3.4, 4.8, 1.9, 0.5, '#8f5733');
  vlak(x, [[2.0, 0.35], [5.9, 0.2], [6.0, 1.5], [2.1, 1.65]], '#d99a55', 0.13, () => { x.fillStyle = 'rgba(255,230,170,.4)'; x.fillRect(1.9, 0.2, 5, 0.35); }); x.font = '900 1.0px knal, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(4, 0.98); x.rotate(-0.035); x.lineWidth = 0.26; x.strokeStyle = INK; x.strokeText('MINE', 0, 0); x.fillStyle = '#fff3cc'; x.fillText('MINE', 0, 0); x.restore();
}
function puin(x) {      // ingestort stuk: stenen, geknakte balken en een kromme rail; 8 x 6.2, spoor op y = 5.6
  const R = rng(19), G = ['#a7683d', '#6d3d32', '#d29a5e'];
  balk(x, 0.7, 5.3, 2.9, 1.2, 0.5, '#8a5236'); balk(x, 7.2, 5.4, 5.0, 0.9, 0.55, '#a8683a');
  for (const [a, b, r, w] of [[4.2, 1.5, 0.95], [3.0, 2.6, 0.95, 1], [5.3, 2.5, 1.1], [2.0, 3.9, 1.05], [3.9, 3.5, 1.25], [5.9, 3.9, 1.15, 1], [1.0, 5.0, 0.72, 1], [2.7, 5.0, 0.95], [4.6, 5.0, 1.0], [6.4, 5.1, 0.85], [7.35, 5.35, 0.5]]) steen(x, a, b, r, R, w ? G : undefined);
  balk(x, 1.2, 2.4, 5.4, 4.4, 0.5, '#bb7742'); for (const [k, w] of [[INK, 0.36], ['#c9d3ea', 0.16]]) { x.strokeStyle = k; x.lineWidth = w; x.beginPath(); x.moveTo(-0.2, 5.62); x.quadraticCurveTo(1.0, 5.6, 0.9, 4.1); x.stroke(); }
}
function zak(x) {      // dikke geldzak; 4.4 x 4.8, onderkant op y = 4.6
  gloed(x, 2.2, 2.6, 2.2, 'rgba(255,220,110,.55)');
  for (const [a, b, z] of [[1.55, 0.85, -0.45], [2.75, 0.75, 0.4], [2.15, 0.55, 0]]) { x.save(); x.translate(a, b); x.rotate(z); vlak(x, [[-0.34, -0.5], [0.34, -0.5], [0.34, 0.6], [-0.34, 0.6]], '#4fbf6a', 0.1, () => { x.fillStyle = '#c8f5b8'; x.beginPath(); x.arc(0, 0, 0.17, 0, 7); x.fill(); }); x.restore(); }
  x.beginPath(); x.moveTo(1.6, 1.5); x.bezierCurveTo(0.2, 2.4, 0.1, 4.55, 1.0, 4.6); x.lineTo(3.4, 4.6); x.bezierCurveTo(4.3, 4.55, 4.2, 2.4, 2.8, 1.5); x.closePath(); x.fillStyle = '#e0a53c'; x.fill(); x.save(); x.clip(); x.fillStyle = '#b97427'; x.beginPath(); x.ellipse(3.9, 4.2, 1.5, 2.2, 0.3, 0, 7); x.fill(); x.fillStyle = '#f8d27a'; x.beginPath(); x.ellipse(1.15, 2.9, 0.34, 0.85, 0.35, 0, 7); x.fill(); x.restore(); x.strokeStyle = INK; x.lineWidth = 0.15; x.stroke();
  vlak(x, [[1.4, 1.62], [1.25, 0.95], [1.8, 1.2], [2.2, 0.9], [2.6, 1.2], [3.15, 0.95], [3.0, 1.62]], '#f0bd58', 0.13); vlak(x, [[1.35, 1.5], [3.05, 1.5], [3.0, 1.85], [1.4, 1.85]], '#c8413f', 0.11);
  x.font = '900 2.0px knal, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 0.34; x.strokeStyle = INK; x.strokeText('$', 2.2, 3.2); x.fillStyle = '#7ef08c'; x.fillText('$', 2.2, 3.2);
}
const bord = (goed) => (x) => {      // houten bordje aan de rand van het beeld: dit komt eraan
  balk(x, 0.1, 1.5, 2.9, 1.5, 0.3, '#7d4a35'); vlak(x, [[0.25, 0.3], [2.75, 0.2], [2.85, 2.75], [0.2, 2.8]], goed ? '#dca04f' : '#8a5236', 0.13, () => { x.fillStyle = 'rgba(255,230,170,.35)'; x.fillRect(0, 0.2, 3, 0.3); });
  if (goed) { x.save(); x.translate(0.62, 0.42); x.scale(0.42, 0.46); zak(x); x.restore(); } else { x.save(); x.translate(0.42, 0.55); x.scale(0.275, 0.33); puin(x); x.restore(); }
};
const FS = `precision highp float; varying vec2 p; uniform sampler2D map; uniform vec4 uM; uniform vec3 uInk; uniform float uVol;
float h2(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float gol(float x, float f){ return sin(x * f) + 0.5 * sin(x * f * 2.3 + 1.7) + 0.3 * sin(x * f * 4.1 + 0.6); }
float baan(float u){ return uM.x * smoothstep(0.0, uM.z, u) * (1.0 - smoothstep(uM.w, uM.w + uM.z, u)); }
float heuvel(float u){ float q = (u - 6.0) / 9.5; return -0.95 + 8.6 * max(0.0, 1.0 - q * q) + (abs(q) < 1.0 ? 0.34 * gol(u, 1.25) * (1.0 - q * q) : 0.0); }
// rails: d = hoogte boven de bovenkant van de rail
vec4 rail(float d, float s, float a){ if (d > 0.07 || d < -0.80) return vec4(0.0); if (d > -0.30) return vec4(d > 0.0 || d < -0.23 ? uInk : d > -0.09 ? vec3(0.93, 0.96, 1.0) : vec3(0.58, 0.64, 0.82), 1.0);
  float m = abs(fract(s / 1.5) - 0.5) * 1.5; if (m > 0.50) return vec4(0.0); return vec4(m > 0.42 || d < -0.72 ? uInk : d > -0.42 ? vec3(0.74, 0.47, 0.27) : vec3(0.52, 0.30, 0.22), 1.0); }
void main(){
  float L = uM.w + uM.z, u = p.x, y = p.y, top = max(heuvel(u), heuvel(L - u)); if (y > top || (uVol < 0.5 && y > -2.7 && (u < -3.4 || u > L + 3.4))) discard;
  // aarde en rots
  float l1 = -3.6 + 0.28 * gol(u, 0.21), l2 = -15.6 + 0.34 * gol(u + 40.0, 0.17); bool rots = top > -0.9 && y > -0.7 + 0.2 * gol(u, 0.7);
  vec3 c = rots ? vec3(0.44, 0.40, 0.56) : y > l1 ? vec3(0.47, 0.26, 0.33) : y > l2 ? vec3(0.36, 0.19, 0.33) : vec3(0.26, 0.14, 0.31);
  vec2 g = p / vec2(2.6, 1.9), k = floor(g); float q = h2(k); if (q > 0.45) { vec2 m = (fract(g) - 0.5 - 0.42 * (vec2(h2(k + 3.1), h2(k + 7.7)) - 0.5)) * vec2(2.6, 1.9); float r = 0.14 + 0.30 * fract(q * 17.0), d = max(abs(m.x) * 0.9 + abs(m.y) * 0.5, abs(m.y) * 1.2) - r; if (d < 0.0) c = m.y > r * 0.1 ? c * 1.45 : c * 1.2; else if (d < 0.05) c *= 0.6; }
  if (y > top - 0.13) c = uInk; else if (y > top - 0.42) c = rots ? vec3(0.66, 0.63, 0.78) : vec3(0.60, 0.36, 0.38);
  // de holte: grote gang plus de twee hellingen
  float b = baan(u), n = 0.16 * gol(u, 0.8), dg = max(y - (b + 5.1 + n), (b - 0.85) - y); if (u < -0.4 || u > L + 0.4) dg = 9.0;
  float dm = max(max(uM.z - 7.0 - u + 0.3 * gol(y, 0.9), u - uM.w - 7.0 + 0.3 * gol(y, 0.8)), max((uM.y - 0.80) - y, y + 1.55 + 0.8 * n)), d = min(dg, dm);
  if (d < 0.0) { c = dm < 0.0 ? texture2D(map, vec2(u / 16.0, (y + 14.0) / 12.6)).rgb : vec3(0.17, 0.10, 0.27) * (1.0 + 0.25 * step(0.5, fract((u + y * 0.4) / 3.0))); if (d > -0.55) c *= 0.62; if (d > -0.13) c = uInk; } else if (d < 0.26 && y < top - 0.4) c *= 1.35;
  if (dm < 0.0 || dg < 0.0 || y < b) { vec4 r = rail(y - b, u, 0.0); if (dm < 0.0 && r.a < 0.5 && y < b - 0.7 && y > b - 1.35 && u > uM.z - 5.0 && u < uM.w + 5.0) r = vec4(y > b - 0.80 || y < b - 1.25 ? uInk : y > b - 0.93 ? vec3(0.66, 0.42, 0.27) : vec3(0.48, 0.28, 0.23), 1.0); if (r.a > 0.5 && u > -0.2 && u < L + 0.2) c = r.rgb; r = rail(y - uM.y, u + 0.7, 0.0); if (r.a > 0.5 && u > uM.z - 6.5 && u < uM.w + 6.5 && dm < 0.0) c = r.rgb; }
  gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}`;
export function maakMijn(scene) {
  const root = new THREE.Group(); root.visible = false; root.name = 'mijn'; scene.add(root); let klaar = false, mat, vl, P = [], S = [], B = [];
  const dy = 0.24 * AARDE_Z, tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  function bouw() {
    klaar = true; const wt = tex(doek(16, 12.6, wand, 64), false); wt.wrapS = THREE.RepeatWrapping;
    mat = new THREE.ShaderMaterial({ toneMapped: false, uniforms: { map: { value: wt }, uM: { value: new THREE.Vector4(MIJN.hoog, MIJN.laag, MIJN.helling, 200) }, uInk: { value: new THREE.Color(0.11, 0.06, 0.20) }, uC: { value: new THREE.Vector2() }, uVol: { value: 0 } }, vertexShader: 'varying vec2 p; uniform vec2 uC; void main(){ p = position.xy + uC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FS });
    mat.uniforms.uInk.value.setRGB(0.11, 0.06, 0.20, THREE.LinearSRGBColorSpace);
    vl = new THREE.Mesh(new THREE.PlaneGeometry(96, 44), mat); vl.frustumCulled = false; root.add(vl);
    const mk = (w, h, f, voet, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2 - voet, 0), new THREE.MeshBasicMaterial({ map: tex(doek(w, h, f)), transparent: true, depthWrite: false, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 2.5; m.position.z = z; root.add(m); return m; };
    P = [mk(8, 8, poort, 0.9, 4.35)]; P.push(P[0].clone()); root.add(P[1]);
    const a = mk(8, 6.2, puin, 0.62, 4.4), z = mk(4.4, 4.8, zak, 0.2, 4.45); S = [0, 1, 2].map((i) => { const q = [i ? z.clone() : z, i ? a.clone() : a]; if (i) root.add(...q); return q; });
    B = [mk(3, 3, bord(true), 0.2, 6.6), mk(3, 3, bord(false), 0.2, 6.6)]; for (const m of B) { m.renderOrder = 4; }
  }
  return { root, bouw() { if (!klaar) bouw(); },
    /** m = s.mijn (of niets), hx = plek van de kar in de wereld, cx/w = midden en breedte van het beeld */
    sync(m, hx, cx, w, t) {
      root.visible = !!m; if (!m) return; if (!klaar) bouw(); const X = (u) => hx + u - m.u, zet = (o, u, y) => { o.position.x = X(u); o.position.y = y + 0.24 * o.position.z; };
      vl.position.set(cx, -12 + dy, AARDE_Z); mat.uniforms.uM.value.w = m.eind; mat.uniforms.uVol.value = m.u > 10 ? 1 : 0; mat.uniforms.uC.value.set(cx - hx + m.u, -12);
      zet(P[0], 0.4, 0); zet(P[1], m.eind + MIJN.helling - 0.4, 0); const rand = cx + w / 2, B2 = [false, false];
      m.st.forEach((q, i) => { const [z, a] = S[i], hoogG = q.kant > 0 ? MIJN.hoog : MIJN.laag, hoogF = q.kant > 0 ? MIJN.laag : MIJN.hoog; z.visible = q.pak !== 1; a.visible = q.pak !== -1; zet(z, q.u, hoogG + 0.1 + 0.16 * Math.sin(t * 7 + i)); z.rotation.z = 0.06 * Math.sin(t * 5 + i); zet(a, q.u, hoogF);
        const d = X(q.u) - rand; if (!q.pak && m.fase && d > -1.5 && d < MIJN.v * 0.85 && !B2[0]) { B2[0] = true; const wip = 1 + 0.09 * Math.sin(t * 16); B[0].position.x = B[1].position.x = rand - 5.6; B[0].position.y = hoogG + 1.0 + 0.24 * 6.6; B[1].position.y = hoogF + 1.0 + 0.24 * 6.6; B[0].scale.setScalar(1.12 * wip); B[1].scale.setScalar(0.95); } });
      B[0].visible = B[1].visible = B2[0];
    } };
}
