// stijl.js — 2D-tekenstijlen over de bestaande modellen (ART).  Standaard 0 = het huidige uiterlijk.
//   setStyle(n) of ?stijl=n :  1 "Inktstrip" · 2 "Zeefdruk" · 3 "Tekenfilm"   (ook als world.setStyle / fx.setStyle / actors.setStyle)
// Hoe: (1) vlakke projectie: figuren zonder perspectief, decor als uitgeknipte lagen; (2) elke kleur wordt opgezocht in een met de hand
// gekozen inktkaart (licht / schaduw / lijn); (3) een omgekeerde schil tekent de inktlijn; (4) uitgerekte 'smear'-vormen voor snelheid.
import { keuze } from './keuze.js';
import * as THREE from 'three';
export const STIJLEN = ['Standaard', 'Inktstrip', 'Zeefdruk', 'Tekenfilm', 'Potlood', 'Plat'];
const q0 = typeof location !== 'undefined' ? +(new URLSearchParams(location.search).get('stijl') ?? keuze.stijl) : 0;
export const ST = { n: q0 >= 1 && q0 <= 5 ? q0 | 0 : 0 };
const mats = new Set(), hulls = new Set(), subs = new Set();
export const D0 = 17.8, SCH = 0.24;   // vaste tekenafstand (lagen-parallax) en schuinte van het grondvlak

// ---- inktkaarten: [basis, 1 licht, 1 schaduw, 3 licht, 3 schaduw, 3 lijn] ----
const RAMP = `25e6d2 2ff0dc 0f8fae 56e6d6 2fa9c4 0f5f78|4a90ff 4aa0ff 2b4fc8 5fa6f5 3f6cd0 1f3180|4452ff 5a5cff 3324b0 6a70f0 4a45bd 251f6e|7a3cf0 8a48ff 4a1fa8 8f5de8 6238b4 34186e|b088f0 b894ff 7350c0 c0a0f4 8d6fcc 4a3288
4a2a6e 4e2c7c 2a1450 5c3f8e 3c2666 1f1040|d036b8 e83cc0 86209a d957bb 9a3794 571a5c|ff5cae ff62b2 b82a90 ff86ba d9559c 8a2560|ff4b4b ff4a48 a81c4c f2645c bd3c56 6e1834|c22a3a e03044 7c1440 d24a50 98304c 58142c|8a2f52 9c3058 561a44 96455f 662a4c 381430
ff8a6a ff8a62 c23c58 ffa07e dd6a68 8a3040|ff9226 ff9a24 d04a26 ffae4c e67a3a 8e3c1c|ffcf2e ffd92e f08a1e ffdc62 eda83c 94561c|fff0d8 fff2d4 d8a8b8 fff1dc e2bfc4 8a5a70|ffd0a8 ffcfa0 e08270 ffd6b2 e8a490 8c4a48|ffffff ffffff b4a8e8 ffffff c8c0ee 6a5aa0
c89060 d4965a 8a4a52 d8a878 a87260 5a3234|8a4a28 94502c 522440 9a6446 6c3e40 3a1c24|a6f23a b4f63a 4aa83c bdec66 76bc4c 2c6a2c|3fb060 46c060 157058 62be74 368e6c 144a40|1f8a80 1f9488 0d4a62 3a9c92 24687a 0f3844|b4c0d8 c4d0ea 6a74a8 c8d0e4 8a94bc 424a78|5a6480 5c6690 30305c 6a7498 464c74 24264a|1a0b38 160826 160826 2a1650 2a1650 1a0c36`.split(/[|\n]/).map((r) => r.trim().split(' '));
// Zeefdruk: per zone een handvol inkten; de schaduw is een tweede drukgang (paars eroverheen)
const DRUK = [['1b0f3b', '8a4ad0', 'ff5a3c', 'ffb627', '1fa598', 'fbe9cf', 'ff8fa8', 'b8323f'], ['0b1538', '3f80e0', '35c9c3', 'eef3dc', 'ff6a4d', 'f7c33c', '137a80', 'a83a5c'], ['1d0a2e', '8c40bc', 'c3e42a', '3f8a34', 'ff5fa0', 'f6f0cf', 'ff8a2a', 'a82e4c']];
const OVER = [[0.55, 0.36, 0.66], [0.42, 0.44, 0.78], [0.56, 0.36, 0.66]];
export const INK = { 1: ['160826', '08102c', '160724'], 2: ['1b0f3b', '0b1538', '1d0a2e'], 3: ['2a1650', '14225a', '2c1450'], 4: ['2b2430', '2b2430', '2b2430', '2b2430', '2b2430'], 5: ['1a0b38', '1a0b38', '1a0b38', '1a0b38', '1a0b38'] };
// Lucht- en landkleuren per stijl en zone: top, midden, horizon, heuvels, weide, voorgrond, pad, pad-donker, gloed
export const LAND = {
  1: [['170a42', '4a1c9c', 'ff5c38', '2c1670', '125c60', '0c3c48', '9274ea', '4e34a4', 'ffc23a'], ['050e38', '1048ac', '2ee4da', '103884', '0c6468', '08404e', '7098ea', '3450a8', '6af4ff'], ['160432', '4a167c', 'b8f02c', '36145e', '3c701c', '244a18', '9c76c8', '5a3a8c', 'd0ff3a']],
  2: [['1b0f3b', '472080', 'ff5a3c', '341a62', '1fa598', '1b0f3b', 'fbe9cf', 'ff8fa8', 'ffb627'], ['0b1538', '1c4690', '35c9c3', '122e66', '137a80', '0b1538', 'eef3dc', '35c9c3', 'f7c33c'], ['1d0a2e', '4c1c6c', 'c3e42a', '34104e', '3f8a34', '1d0a2e', 'f6f0cf', 'ff5fa0', 'ff8a2a']],
  3: [['1a1250', '4630a4', 'ff8a68', '35248a', '20706c', '164a54', 'a892e2', '7660bc', 'ffd27a'], ['0c1a50', '1f56b0', '62e4da', '1b4594', '186e78', '10485c', '92aee6', '6480c4', 'a4f6f4'], ['1e0c48', '54288e', 'cdf060', '401f74', '4a7e34', '2a5428', 'b698d4', '8464ae', 'e2f884']],
  // potlood: overdag op wit papier
  4: [['7fbdf0', 'b9dff7', 'fff0c8', '9cc8a0', '8fd268', '6fb84e', 'f2d9a2', 'cfa268', 'ffe27a'], ['6aa6ea', 'a6d4f8', 'e4f8f2', '8dbbd6', '6ecab2', '4ca896', 'dbe6f4', '9db4d8', 'c9f6ff'], ['b496e0', 'd6c0f0', 'f0f8c0', 'a8bc88', '9ed258', '78b040', 'e4d0f0', 'b294ce', 'e6ff8a'], ['94bcf0', 'c8def9', 'ffe4ee', 'b2c8e8', 'd8e6f8', 'b2cbea', 'e2e8f8', 'a6b4da', 'ffffff'], ['f29c86', 'fac49c', 'ffedbc', 'c88f88', 'd6a274', 'b47a54', 'eed0b4', 'c69a80', 'ffd27a']],
  // plat: rustige, volle verfkleuren; de figuren springen eruit
  5: [['1b1156', '45309c', 'ff9a6a', '37288a', '2c7a6a', '1c5a56', 'b09ae6', '7a62c0', 'ffd27a'], ['0c1a56', '1f58b4', '5fdcd8', '1b4696', '1f7c84', '125c68', '9cb6ea', '6684c8', 'a4f6f4'], ['22104e', '5a3094', 'c4ec5c', '432278', '4f8a3a', '2f5f2e', 'bca0da', '8a6ab4', 'e2f884'], ['1a2460', '4a5cb4', 'ffa8c8', '3a4a96', '7f9cd8', '5a78b8', 'aeb8ea', '7884c8', 'eaf6ff'], ['3a1240', '8c2e50', 'ff9c4c', '56244e', '7a4658', '54304c', 'b894b0', '7c5a80', 'ffc25a']],
};
export const LIJN = { 1: 0.086, 2: 0.070, 3: 0.056, 4: 0.078, 5: 0.07 };
const col = (h) => [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
const lab = ([r, g, b]) => { const f = (v) => Math.pow(v, 2.2); r = f(r); g = f(g); b = f(b); const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.6300 * b); return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]; };
const nearest = (L, A) => { let b = 0, d = 9; for (let i = 0; i < A.length; i++) { const a = A[i], x = (L[0] - a[0]) * 0.55, y = L[1] - a[1], z = L[2] - a[2], q = x * x + (y * y + z * z) * 1.5; if (q < d) { d = q; b = i; } } return b; };
const LW = 256, LH = 144, lutD = new Uint8Array(LW * LH * 4).fill(255), lut = new THREE.DataTexture(lutD, LW, LH); lut.magFilter = lut.minFilter = THREE.NearestFilter; lut.generateMipmaps = false;
let lutN = -1;
function buildLut(n) {   // 16×16×16 basiskleuren → licht / schaduw / lijn, per zone
  if (!n || lutN === n) return; lutN = n; const A = RAMP.map((r) => lab(col(r[0])));
  for (let z = 0; z < 3; z++) {
    const P = n === 2 ? DRUK[z].map(col) : null, B = P && P.map(lab), ink = col(INK[n][z]);
    for (let r = 0; r < 16; r++) for (let g = 0; g < 16; g++) for (let b = 0; b < 16; b++) {
      const L = lab([r / 15, g / 15, b / 15]); let c;
      if (n === 2) { const k = P[nearest(L, B)]; c = [k, k.map((v, i) => v * OVER[z][i]), ink]; } else { const k = RAMP[nearest(L, A)], o = n === 1 ? 1 : 3; c = [col(k[o]), col(k[n === 4 ? 5 : o + 1]), n !== 3 ? ink : col(k[5])]; if (n === 4) c[1] = c[1].map((v, i) => v * 0.55 + c[0][i] * 0.45); }
      for (let w = 0; w < 3; w++) { const i = ((z * 48 + w * 16 + b) * LW + r * 16 + g) * 4; for (let q = 0; q < 3; q++) lutD[i + q] = Math.round(c[w][q] * 255); }
    }
  }
  lut.needsUpdate = true;
}
// papier (2) en penseel (3)
const TX = {}; function drawTx(n) {
  if (TX[n]) return TX[n]; const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); let s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; x.fillStyle = '#808080'; x.fillRect(0, 0, N, N);
  if (n === 3) for (let i = 0; i < 520; i++) { const a = R() * N, b = R() * N, l = 18 + R() * 46, v = R() < 0.5 ? 255 : 0; x.strokeStyle = `rgba(${v},${v},${v},${0.05 + R() * 0.10})`; x.lineWidth = 2 + R() * 7; x.lineCap = 'round'; for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { x.beginPath(); x.moveTo(a + ox, b + oy); x.quadraticCurveTo(a + ox + l * 0.5, b + oy - l * 0.18, a + ox + l, b + oy - l * 0.5); x.stroke(); } }
  else { for (let i = 0; i < 5200; i++) { const v = R() < 0.5 ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${0.10 + R() * 0.25})`; x.fillRect(R() * N, R() * N, 1 + R() * 1.6, 1 + R() * 1.6); } for (let i = 0; i < 90; i++) { x.fillStyle = 'rgba(255,255,255,.95)'; x.fillRect(R() * N, R() * N, 1 + R() * 2, 1 + R() * 1.4); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return (TX[n] = t);
}
export const SU = { uLut: { value: lut }, uTx: { value: null }, uZn: { value: 0 }, uLn: { value: new THREE.Vector4(0.08, 0, 0, 0) }, uInk: { value: new THREE.Color() } };

// ---- GLSL ----
// knalPos: wereldpunt → beeld. Lagen verder dan z −5 schuiven als uitgeknipt karton (één schaal per ding), de rest zonder perspectief.
export const V2D = /* glsl */`
#if STIJL > 0
varying vec2 vO; uniform vec4 uLn;
#ifdef HULL
attribute vec3 aO;
#define NRM aO
#else
#define NRM normal
#endif
vec4 knalPos(vec3 w, vec3 n, vec2 org, float z0, float lw) {
  vO = w.xy - org; vec4 q = viewMatrix * vec4(w, 1.0); float s = 1.0;
  if (z0 < -5.0) { s = ${D0.toFixed(1)} / (${D0.toFixed(1)} - z0); q.xy *= s; q.y += ${SCH.toFixed(2)} * w.z; vO *= s; }
#ifdef HULL
#ifdef RAND
  { vec2 e = normalize(n.xy + vec2(1e-5)); q.xy += e * uLn.x * (lw * length(aO) + RAND); q.z -= 1.1; q.y -= ${(1.1 * SCH).toFixed(3)}; return projectionMatrix * q; }
#endif
  vec2 d = normalize(n.xy + vec2(1e-5)); float dk = length(aO); q.xy += d * uLn.x * lw * dk * (0.45 + 0.55 * s) * (0.74 + 0.46 * max(0.0, dot(d, vec2(0.55, -0.83))) + 0.17 * sin(vO.x * 4.3 + vO.y * 6.1 + uLn.w)) + uLn.yz * min(1.0, dk * 1.5); q.z += 0.03 * dk;
#endif
  return projectionMatrix * q;
}
vec3 smeer(vec3 w, vec3 n, vec2 org, vec2 s) {   // getekende uitrek-vorm: de kant tegen de beweging in wordt in punten uitgetrokken
  float L = length(s); if (L < 0.02) return w; vec2 d = s / L, r = w.xy - org; float k = max(0.0, dot(normalize(n).xy, d)), h = 0.5 + 0.5 * sin(dot(r, vec2(-d.y, d.x)) * 15.0 + 1.0); k *= smoothstep(-0.15, 0.75, dot(r, d)); w.xy += s * k * (0.25 + 0.75 * h * h); return w;
}
#define NAAR_INKT(c) pow(max(c, 0.0), vec3(0.4545))
#else
#define NRM normal
#endif
`;
export const F2D = /* glsl */`
#if STIJL > 0
varying vec2 vO; uniform sampler2D uLut, uTx; uniform float uZn; uniform vec3 uInk;
vec3 ramp(vec3 s, float row) { vec3 q = floor(clamp(s, 0.0, 1.0) * 15.0 + 0.5); return texture2D(uLut, vec2((q.r * 16.0 + q.g + 0.5) / 256.0, (uZn * 48.0 + row * 16.0 + q.b + 0.5) / 144.0)).rgb; }
float raster(vec2 p, float k) { vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p * 6.4; float r = length(fract(g) - 0.5), a = fwidth(g.x) * 0.9; return smoothstep(-a, a, k * 0.76 - r); }
vec3 papier(vec3 c) {
#if STIJL == 2
  c += (texture2D(uTx, gl_FragCoord.xy / 420.0).r - 0.5) * 0.13;
#endif
  return c;
}
vec3 toon(vec3 b, vec3 n, vec3 m) {   // b = sRGB-basiskleur, m = (glans, gloed, gelei)
  if (n.z < 0.0) n = -n; float w = dot(n, vec3(-0.50, 0.70, 0.51)), sh;
#if STIJL == 1
#ifdef STRAK
  // getekende slagschaduw: één strakke rand die licht golft alsof hij met een penseel is gezet, geen stippelfilter
  float golf = 0.055 * sin(vO.x * 3.1 + vO.y * 2.3) + 0.035 * sin(vO.y * 6.7 - vO.x * 4.9), e1 = w - 0.10 - golf, aa = fwidth(e1) * 0.8 + 1e-4; sh = 1.0 - smoothstep(-aa, aa, e1);
#else
  sh = max(raster(vO, clamp((0.27 - w) * 2.1, 0.0, 1.0)), step(w, -0.20));
#endif
#elif STIJL == 2
  sh = step(w, 0.16);
#elif STIJL == 4
  // arceren: potloodstreepjes in de schaduw, en waar het echt donker is kruislings eroverheen
  { float wo = 0.10 * sin(vO.y * 5.3 + vO.x * 1.7), h1 = abs(fract((vO.x * 0.80 + vO.y * 0.62 + wo) * 4.6) - 0.5) * 2.0, h2 = abs(fract((vO.x * 0.72 - vO.y * 0.70 - wo) * 4.6) - 0.5) * 2.0, a1 = fwidth(vO.x) * 5.0 + 0.06;
    sh = max(smoothstep(0.52 - a1, 0.52 + a1, h1) * smoothstep(0.30, 0.20, w), smoothstep(0.58 - a1, 0.58 + a1, h2) * smoothstep(-0.06, -0.16, w)) * 0.85; }
#else
  float t = texture2D(uTx, vO * 0.21).r; w += (t - 0.5) * 0.30; sh = 1.0 - smoothstep(0.13, 0.155, w);
#endif
  sh *= 1.0 - min(1.0, m.y * 1.8); vec3 c = mix(ramp(b, 0.0), ramp(b, 1.0), sh);
#if STIJL == 1
#ifdef STRAK
  { float li = w - 0.80 - golf * 0.6, a2 = fwidth(li) * 0.8 + 1e-4; c = mix(c, min(vec3(1.0), c * 1.10 + 0.045), smoothstep(-a2, a2, li) * (1.0 - sh));      // vlak vol licht
    float ka = dot(n, vec3(0.80, -0.42, 0.43)) - 0.90 - golf * 0.4, a3 = fwidth(ka) * 0.8 + 1e-4; c = mix(c, mix(c, ramp(b, 0.0), 0.42), smoothstep(-a3, a3, ka) * sh); }      // teruggekaatst licht onderlangs
#endif
  if (m.x > 0.6) c = mix(c, vec3(1.0), step(0.968, dot(n, vec3(-0.45, 0.62, 0.643))));
#elif STIJL == 2
  c = mix(c, ramp(vec3(1.0, 0.95, 0.84), 0.0), step(0.90, dot(n.xy, vec2(-0.72, 0.69))) * step(0.5, m.x));
#else
  
#if STIJL == 3 || STIJL == 5
  c *= 1.0 + (t - 0.5) * 0.20;
#else
  float t = 0.5;
#endif
  if (m.x > 0.6) c = mix(c, vec3(1.0), 0.62 * step(0.964, dot(n, vec3(-0.45, 0.62, 0.643)) + (t - 0.5) * 0.02));
#endif
  return papier(c);
}
#endif
`;
export const HULL_FS = `precision highp float; varying vec3 vC;\n${F2D}\nvoid main() {
#if STIJL == 3 || STIJL == 5
  gl_FragColor = vec4(ramp(vC, 2.0), 1.0);
#else
  gl_FragColor = vec4(uInk, 1.0);
#endif
}`;
// materiaal aanmelden: krijgt de stijl als define; wisselt pas van shader als de stijl wisselt
export function reg(m) { m.defines = { ...(m.defines || {}), STIJL: ST.n }; if (m.uniforms) Object.assign(m.uniforms, SU); mats.add(m); const d = m.dispose.bind(m); m.dispose = () => { mats.delete(m); d(); }; return m; }
// papieren knipselrand om de held: altijd leesbaar tegen een druk decor
export function randMat(m, k = 'vec4(1.0, 0.955, 0.84, 1.0)', dik = '0.55') { const h = new THREE.ShaderMaterial({ uniforms: m.uniforms, vertexShader: m.vertexShader, fragmentShader: 'void main() { gl_FragColor = ' + k + '; }', side: THREE.DoubleSide }); h.defines = { HULL: 1, RAND: dik }; return reg(h); }
export function hullMat(m, fs, side = THREE.BackSide) { const h = new THREE.ShaderMaterial({ uniforms: m.uniforms, vertexShader: m.vertexShader, fragmentShader: fs || HULL_FS, side }); h.defines = { HULL: 1 }; return reg(h); }
// schil-mesh aanmelden: alleen zichtbaar in een tekenstijl
export function regHull(o) { o.visible = ST.n > 0; o.frustumCulled = false; o.userData.schil = 1; o.raycast = () => {}; hulls.add(o); return o; }
export function dropHull(o) { hulls.delete(o); o.parent?.remove(o); }
export function onStyle(f) { subs.add(f); f(ST.n); return () => subs.delete(f); }
function apply() {
  const n = ST.n; if (n) { buildLut(n); SU.uTx.value = drawTx(n >= 3 ? 3 : 2); SU.uLn.value.set(LIJN[n], n === 2 ? 0.034 : 0, n === 2 ? -0.032 : 0, 0); setZone(SU.uZn.value); }
  for (const m of mats) if (m.defines.STIJL !== n) { m.defines.STIJL = n; m.needsUpdate = true; } for (const h of hulls) h.visible = n > 0; for (const f of subs) f(n);
}
export function setZone(z) { SU.uZn.value = z; if (ST.n) { const c = col(INK[ST.n][z]); SU.uInk.value.setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace); } }
export function setStyle(n) { n = Math.max(0, Math.min(5, n | 0)); if (n === ST.n) return; ST.n = n; apply(); }
export const rawCol = (h, out = new THREE.Color()) => { const c = col(h); return out.setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace); };   // sRGB-getallen zonder omrekening
// inktlijn een beetje laten leven (8 tekeningen per seconde), alleen de lijn, nooit de beweging
export function tikStijl(t) { if (ST.n) SU.uLn.value.w = ST.n === 2 ? 0 : Math.floor(t * 8) % 4 * 1.7; }

// ---- gladde schil-normalen (en controle op de draairichting van driehoeken) ----
export function schilNormalen(g, key) {
  if (g.attributes.aO) return g; const P = g.attributes.position, N = g.attributes.normal, n = P.count, K = key && g.attributes[key], map = new Map(), id = new Int32Array(n), sum = [];
  for (let i = 0; i < n; i++) { const k = Math.round(P.getX(i) * 2e3) + ',' + Math.round(P.getY(i) * 2e3) + ',' + Math.round(P.getZ(i) * 2e3) + (K ? ',' + K.getX(i) : ''); let q = map.get(k); if (q === undefined) { q = sum.length / 3; map.set(k, q); sum.push(0, 0, 0); } id[i] = q; }
  for (let i = 0; i < n; i++) { const q = id[i] * 3, x = N.getX(i), y = N.getY(i), z = N.getZ(i); const d = sum[q] * x + sum[q + 1] * y + sum[q + 2] * z, L = Math.hypot(sum[q], sum[q + 1], sum[q + 2]) || 1; if (d / L > 0.995) continue; sum[q] += x; sum[q + 1] += y; sum[q + 2] += z; }
  // samenhangende delen: kleine onderdelen (ogen, tanden, knoopjes) krijgen een dunnere lijn; de factor zit in de lengte van aO
  const m = sum.length / 3, up = new Int32Array(m).map((_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, I = g.index && g.index.array; if (I) for (let i = 0; i < I.length; i += 3) { const a = find(id[I[i]]), b = find(id[I[i + 1]]); if (a !== b) up[a] = b; const c = find(id[I[i + 2]]), d = find(id[I[i]]); if (c !== d) up[c] = d; }
  const box = new Float32Array(m * 6); for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { box[i * 6 + k] = 1e9; box[i * 6 + 3 + k] = -1e9; } for (let i = 0; i < n; i++) { const r = find(id[i]) * 6, v = [P.getX(i), P.getY(i), P.getZ(i)]; for (let k = 0; k < 3; k++) { if (v[k] < box[r + k]) box[r + k] = v[k]; if (v[k] > box[r + 3 + k]) box[r + 3 + k] = v[k]; } }
  const dik = (r) => { const d = [box[r + 3] - box[r], box[r + 4] - box[r + 1], box[r + 5] - box[r + 2]].sort((x, y) => y - x)[1]; return d < 0.075 ? 0.02 : Math.min(1, Math.max(0.16, (d - 0.03) * 1.05)); };   // op één na grootste maat
  const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const q = id[i] * 3, L = (Math.hypot(sum[q], sum[q + 1], sum[q + 2]) || 1) / dik(find(id[i]) * 6); a[i * 3] = sum[q] / L; a[i * 3 + 1] = sum[q + 1] / L; a[i * 3 + 2] = sum[q + 2] / L; }
  g.setAttribute('aO', new THREE.BufferAttribute(a, 3)); return g;
}
// zuinige schil: driehoeken van piepkleine onderdelen (zonder zichtbare lijn) doen niet mee
export function schilGeo(g, min = 0.17) {
  const A = g.attributes.aO.array, I = g.index.array, out = []; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3; if (Math.hypot(A[a], A[a + 1], A[a + 2]) >= min) out.push(I[i], I[i + 1], I[i + 2]); }
  const h = g.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); for (const k in g.attributes) if (k !== 'normal') h.setAttribute(k, g.attributes[k]); h.setIndex(out); if (h.isInstancedBufferGeometry) h.instanceCount = g.instanceCount; return h;
}
export function rechtDraaien(g) {   // binnenstebuiten gewikkelde driehoeken omklappen (alleen van belang voor de schil)
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index && g.index.array; if (!I) return g;
  for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; const d = (uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]); if (d < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
  return g;
}
// ---- vlakke projectie: vervangt tijdens het tekenen de perspectief-matrix van de spelcamera (zelfde beeld op z = 0) ----
const _P = new THREE.Matrix4();
export function platteCamera(scene) {
  let old = null; const b0 = scene.onBeforeRender, a0 = scene.onAfterRender;
  scene.onBeforeRender = (r, s, cam, rt) => { b0.call(scene, r, s, cam, rt); if (!ST.n || !cam.isPerspectiveCamera || old) return; old = cam; _P.copy(cam.projectionMatrix); const d = cam.position.z, sy = _P.elements[5] / d, sx = _P.elements[0] / d, n = d - 40, f = d + 420, e = cam.projectionMatrix.elements; e.fill(0); e[0] = sx; e[5] = sy; e[9] = -sy * SCH; e[13] = -sy * SCH * d; e[10] = -2 / (f - n); e[14] = -(f + n) / (f - n); e[15] = 1; };
  scene.onAfterRender = (r, s, cam) => { if (old) { old.projectionMatrix.copy(_P); old = null; } a0.call(scene, r, s, cam); };
}
// ---- potloodstijl: over het hele beeld nog een keer tekenen ----
// Het gewone beeld wordt overgenomen en op papier gezet: lijnen beven een beetje en staan er half dubbel, het inkleuren laat streepjes papier open.
function potloodTx() {      // rood = krijtstrepen, groen = zachte ruis (beven), blauw = papierkorrel
  const N = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c.getContext('2d'); }; let s = 17; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, W = (f) => { for (const a of [-N, 0, N]) for (const b of [-N, 0, N]) f(a, b); };
  const k = mk(); k.fillStyle = '#7f7f7f'; k.fillRect(0, 0, N, N); k.lineCap = 'round'; for (let i = 0; i < 2100; i++) { const x = R() * N, y = R() * N, l = 22 + R() * 48, v = R() < 0.55 ? 255 : 0, d = 0.55 + R() * 0.22; k.strokeStyle = `rgba(${v},${v},${v},${0.14 + R() * 0.30})`; k.lineWidth = 1.5 + R() * 4.5; W((a, b) => { k.beginPath(); k.moveTo(x + a, y + b); k.quadraticCurveTo(x + a + l * 0.5, y + b - l * d * 0.5 - 4, x + a + l, y + b - l * d); k.stroke(); }); }
  const z = mk(); z.fillStyle = '#7f7f7f'; z.fillRect(0, 0, N, N); for (let i = 0; i < 420; i++) { const x = R() * N, y = R() * N, r = 16 + R() * 44, v = R() < 0.5 ? 255 : 0; W((a, b) => { const g = z.createRadialGradient(x + a, y + b, 0, x + a, y + b, r); g.addColorStop(0, `rgba(${v},${v},${v},.55)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); z.fillStyle = g; z.fillRect(x + a - r, y + b - r, r * 2, r * 2); }); }
  const A = k.getImageData(0, 0, N, N), B = z.getImageData(0, 0, N, N).data; for (let i = 0; i < A.data.length; i += 4) { A.data[i + 1] = B[i]; A.data[i + 2] = 70 + R() * 185; A.data[i + 3] = 255; } k.putImageData(A, 0, 0);
  const t = new THREE.CanvasTexture(k.canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
}
export function tekenPas(renderer, scene) {
  let q = null, beeld = null; const r0 = renderer.render.bind(renderer), V = new THREE.Vector2(), NUL = new THREE.Vector2(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const maak = () => { const u = { b: { value: null }, tx: { value: potloodTx() }, mt: { value: new THREE.Vector2() }, cm: { value: new THREE.Vector2() }, sd: { value: 0 } }; const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 v; uniform sampler2D b, tx; uniform vec2 mt, cm; uniform float sd;
void main(){
  vec2 p = v * vec2(390.0 * mt.x / mt.y, 390.0), e = vec2(mt.y / mt.x, 1.0) / 390.0;
  vec2 w1 = vec2(texture2D(tx, p / 210.0 + sd).g, texture2D(tx, p / 210.0 + sd + 0.37).g) - 0.5, w2 = vec2(texture2D(tx, p / 260.0 - sd + 0.21).g, texture2D(tx, p / 260.0 - sd + 0.71).g) - 0.5;
  vec3 c = texture2D(b, clamp(v + w1 * 3.4 * e, 0.001, 0.999)).rgb, c2 = texture2D(b, clamp(v + (w2 * 6.0 + vec2(0.8, -0.6)) * e, 0.001, 0.999)).rgb, papier = vec3(0.995, 0.975, 0.925);
  float l = dot(c, vec3(0.3, 0.55, 0.15)), l2 = dot(c2, vec3(0.3, 0.55, 0.15)), d = 1.0 - smoothstep(0.20, 0.34, l), d2 = 1.0 - smoothstep(0.17, 0.27, l2);
  vec3 k = texture2D(tx, (p + cm) / 300.0).rgb; float s = k.r, kor = texture2D(tx, p / 256.0).b;
  float open = smoothstep(0.54, 0.80, s) * (0.55 + 0.45 * kor);
  c = mix(c, papier, (1.0 - d) * open * 0.34); c *= 1.0 - (1.0 - d) * smoothstep(0.46, 0.20, s) * 0.13;
  c = mix(c, vec3(0.20, 0.17, 0.22), d2 * (1.0 - d) * 0.42);                     // tweede, losse potloodlijn
  c = mix(c, papier * 0.72, d * smoothstep(0.66, 0.98, kor) * 0.42);              // potlood pakt niet overal op de korrel
  c *= papier * (0.965 + 0.055 * kor); gl_FragColor = vec4(c, 1.0);
}` })); m.frustumCulled = false; s.add(m); return { s, u }; };
  renderer.render = (s, c) => {
    r0(s, c); if (ST.n !== 4 || s !== scene || renderer.getRenderTarget()) return; q = q || maak(); renderer.getDrawingBufferSize(V);
    if (!beeld || beeld.image.width !== V.x || beeld.image.height !== V.y) { beeld?.dispose(); beeld = new THREE.FramebufferTexture(V.x, V.y); beeld.minFilter = beeld.magFilter = THREE.LinearFilter; beeld.generateMipmaps = false; }
    renderer.copyFramebufferToTexture(NUL, beeld); q.u.b.value = beeld; q.u.mt.value.copy(V); const H = 2 * Math.tan((c.fov || 30) * Math.PI / 360) * c.position.z || 14; q.u.cm.value.set(c.position.x * 390 / H % 300, c.position.y * 390 / H % 300); q.u.sd.value = Math.floor(performance.now() / 190) % 5 * 0.173; r0(q.s, cam);
  };
}
if (ST.n) apply(); else setZone(0);
if (typeof window !== 'undefined') window.__stijl = setStyle;
