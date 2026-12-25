// p2.js — stijl 5 "Real 2D": alles plat en met de hand getekend, zoals een papieren trekpop in een tekenfilm.
// Een figuur = een rijtje platte tekeningen (delen), elk vast aan een botje van het bestaande skelet. De beweging komt dus gewoon uit actors.js / blubs.js / character.js.
// Tekenen gebeurt één keer, op een canvas, met de Pen hieronder (zie P2_TEKENEN.md). Eenheid = meter, y omhoog, x = rijrichting, zelfde plek als in het 3D-model van voren gezien.
//   TEK.<soort> = { delen: [[botje, (P) => { P.vorm(…) … }, opties?], …], ppu?: 96, orde?: 3 }     delen van achter naar voren
import * as THREE from 'three';
import { ST, onStyle } from './stijl.js';
export const TEK = {}; export const teken = (o) => Object.assign(TEK, o);
export const INK = '#1a0b38';
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// ---- kleur ----
const rgb = (c) => { if (typeof c === 'number') return [c >> 16 & 255, c >> 8 & 255, c & 255]; const h = c.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.length === 3 ? h[i / 2] + h[i / 2] : h.slice(i, i + 2), 16)); };
const css = (a) => 'rgb(' + a.map((v) => Math.round(clamp(v, 0, 255))).join(',') + ')';
export const kleur = (c) => typeof c === 'string' && (c[0] !== '#' ) ? c : css(rgb(c));
export const mengsel = (a, b, k) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
export const donker = (c, k = 0.34) => { const A = rgb(c), v = [58, 22, 110]; return '#' + A.map((x, i) => Math.round(x * (1 - k) + v[i] * k * 0.62).toString(16).padStart(2, '0')).join(''); };      // schaduw: donkerder en iets paarser
export const lichter = (c, k = 0.45) => mengsel(c, '#fffbe8', k);
// ---- vormen ----
/** punten [[x, y, 1?], …] → vloeiende lijn; 1 als derde getal = scherpe hoek op dat punt */
export function vloei(p, dicht = true, n = 9) {
  const N = p.length, out = [], g = (i) => dicht ? p[((i % N) + N) % N] : p[clamp(i, 0, N - 1)], T = (i) => { const a = g(i - 1), b = g(i + 1), q = g(i); if (q[2]) return [0, 0]; return [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2]; };
  for (let i = 0; i < (dicht ? N : N - 1); i++) { const a = g(i), b = g(i + 1), A = T(i), B = T(i + 1); for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2; out.push([h1 * a[0] + h2 * A[0] + h3 * b[0] + h4 * B[0], h1 * a[1] + h2 * A[1] + h3 * b[1] + h4 * B[1]]); } }
  if (!dicht) out.push([p[N - 1][0], p[N - 1][1]]); return out;
}
const ovaal = (x, y, rx, ry, rot = 0, n = 60) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, c = Math.cos(a) * rx, s = Math.sin(a) * ry; return [x + c * Math.cos(rot) - s * Math.sin(rot), y + c * Math.sin(rot) + s * Math.cos(rot)]; });
const doos = (v) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of v) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
const pad = (v, dicht = true) => { const p = new Path2D(); v.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); if (dicht) p.closePath(); return p; };
/** SVG-pad (alleen absolute M L H V Q C Z, in meters, y omhoog) → punten */
function lees(d) { const o = [], t = d.match(/[MLHVQCZ]|-?\d*\.?\d+/gi); let i = 0, c = '', x = 0, y = 0; const f = () => +t[i++]; while (i < t.length) { if (/[A-Z]/i.test(t[i])) c = t[i++]; if (c === 'Z' || c === 'z') continue; if (c === 'M' || c === 'L') { x = f(); y = f(); o.push([x, y]); if (c === 'M') c = 'L'; } else if (c === 'H') { x = f(); o.push([x, y]); } else if (c === 'V') { y = f(); o.push([x, y]); } else if (c === 'Q') { const a = f(), b = f(), e = f(), g = f(); for (let k = 1; k <= 10; k++) { const s = k / 10, r = 1 - s; o.push([r * r * x + 2 * r * s * a + s * s * e, r * r * y + 2 * r * s * b + s * s * g]); } x = e; y = g; } else if (c === 'C') { const a = f(), b = f(), e = f(), g = f(), h = f(), j = f(); for (let k = 1; k <= 12; k++) { const s = k / 12, r = 1 - s; o.push([r ** 3 * x + 3 * r * r * s * a + 3 * r * s * s * e + s ** 3 * h, r ** 3 * y + 3 * r * r * s * b + 3 * r * s * s * g + s ** 3 * j]); } x = h; y = j; } else throw new Error('p2: onbekend pad ' + c); } return o; }
const punten = (v) => typeof v === 'string' ? lees(v) : v.klaar ? v : vloei(v);
/** hoekige vorm: rechte lijnen tussen de punten */
export const hoekig = (v) => { const p = v.map((q) => [q[0], q[1]]); p.klaar = 1; return p; };
export const eiv = (x, y, rx, ry, rot = 0) => { const p = ovaal(x, y, rx, ry, rot); p.klaar = 1; return p; };

// ---- de Pen ----
export class Pen {
  constructor(c, meet) { this.c = c; this.m = meet; this.b = [1e9, 1e9, -1e9, -1e9]; this.dicht = 0; }      // meet: alleen de maat opnemen
  _box(v, r) { if (this.dicht) return; const d = doos(v), b = this.b; b[0] = Math.min(b[0], d[0] - r); b[1] = Math.min(b[1], d[1] - r); b[2] = Math.max(b[2], d[2] + r); b[3] = Math.max(b[3], d[3] + r); }
  /** gevulde vorm met schaduwrand en inktlijn. o: ink (lijndikte, 0 = geen), lijn (kleur), schaduw (false | kleur), licht (false | kleur), diep (hoe breed de schaduw, 0..1), kant ([dx, dy] waar het licht vandaan komt), bibber */
  vorm(v, k, o = {}) {
    let p = punten(v); const lw = o.ink ?? 0.055, bb = o.bibber ?? 0.006; if (bb && lw) p = p.map(([x, y]) => [x + bb * Math.sin(y * 9.1 + x * 3.7), y + bb * Math.sin(x * 8.3 - y * 4.1 + 1.3)]); this._box(p, lw * 1.1 + 0.02); if (this.m) return this; const c = this.c, P = pad(p), d = doos(p), S = Math.min(d[2] - d[0], d[3] - d[1]);
    c.save(); c.fillStyle = kleur(k); c.fill(P); const sch = o.schaduw === undefined ? S > 0.22 : o.schaduw, kt = o.kant || [-0.62, 0.78];
    if (sch || o.licht) { c.clip(P); const buiten = (f, kl) => { const q = new Path2D(); q.rect(d[0] - 9, d[1] - 9, d[2] - d[0] + 18, d[3] - d[1] + 18); p.forEach(([x, y], i) => i ? q.lineTo(x + kt[0] * f, y + kt[1] * f) : q.moveTo(x + kt[0] * f, y + kt[1] * f)); q.closePath(); c.fillStyle = kl; c.fill(q, 'evenodd'); }; if (sch) buiten(S * (o.diep ?? 0.17), kleur(typeof sch === 'boolean' ? donker(k) : sch)); if (o.licht) buiten(-S * 0.07, kleur(o.licht === true ? lichter(k) : o.licht)); }
    c.restore(); if (lw) this._inkt(p, lw, o.lijn || INK, true); return this;
  }
  _inkt(p, w, k, dicht) { const c = this.c; c.save(); c.strokeStyle = kleur(k); c.lineJoin = c.lineCap = 'round'; c.lineWidth = w; c.stroke(pad(p, dicht)); c.translate(w * 0.30, -w * 0.34); c.lineWidth = w * 0.86; c.stroke(pad(p, dicht)); c.restore(); }      // drukverschil: rechtsonder dikker
  rond(x, y, rx, ry, k, o = {}) { return this.vorm(eiv(x, y, rx, ry ?? rx, o.rot || 0), k, o); }
  /** penseelstreek langs punten. w = dikte (getal of [begin, midden, eind]); o.ink: ook een inktrand eromheen (ledematen, touw); o.punt: loopt spits toe */
  lijn(v, w, k = INK, o = {}) {
    const p = typeof v === 'string' ? lees(v) : v.klaar ? v : vloei(v, false, 10), W = (t) => Array.isArray(w) ? (t < 0.5 ? w[0] + (w[1] - w[0]) * t * 2 : w[1] + (w[2] - w[1]) * (t - 0.5) * 2) : o.punt ? w * Math.sin(Math.PI * clamp(0.08 + t * 0.9, 0, 1)) ** 0.7 : w, mx = Math.max(...[].concat(w)); this._box(p, mx / 2 + (o.ink || 0) * 1.2 + 0.02); if (this.m) return this;
    const c = this.c, band = (e) => { const L = [], R = []; p.forEach(([x, y], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, r = W(i / (p.length - 1)) / 2 + e; L.push([x + nx * r, y + ny * r]); R.unshift([x - nx * r, y - ny * r]); }); return [...L, ...R]; };
    const vul = (e, kl) => { c.fillStyle = kleur(kl); const q = pad(band(e)); c.fill(q); for (const i of [0, p.length - 1]) { const r = Math.max(0, W(i ? 1 : 0) / 2 + e); c.beginPath(); c.arc(p[i][0], p[i][1], r, 0, 7); c.fill(); } }; if (o.ink) { vul(o.ink, o.lijn || INK); c.save(); c.translate(o.ink * 0.3, -o.ink * 0.35); vul(o.ink * 0.9, o.lijn || INK); c.restore(); } vul(0, k);
    if (o.ink && o.schaduw !== false && mx > 0.12) { c.save(); c.clip(pad(band(0))); c.translate(mx * 0.24, -mx * 0.26); c.globalCompositeOperation = 'source-atop'; c.fillStyle = donker(k); const B = band(0).map(([x, y]) => [x - mx * 0.42, y + mx * 0.46]), q = new Path2D(), d = doos(B); q.rect(d[0] - 9, d[1] - 9, d[2] - d[0] + 18, d[3] - d[1] + 18); B.forEach(([x, y], i) => i ? q.lineTo(x, y) : q.moveTo(x, y)); q.closePath(); c.fill(q, 'evenodd'); c.restore(); }
    return this;
  }
  /** teken f(P) alleen binnen vorm v (patroon, stippen, strepen) — zet hem ná P.vorm(v, …, {ink:0}) en trek daarna P.rand(v) */
  binnen(v, f) { const p = punten(v); this._box(p, 0); if (this.m) return this; this.c.save(); this.c.clip(pad(p)); this.dicht++; f(this); this.dicht--; this.c.restore(); return this; }
  /** alleen de inktlijn */
  rand(v, w = 0.055, k = INK) { const p = punten(v); this._box(p, w * 1.1 + 0.02); if (!this.m) this._inkt(p, w, k, true); return this; }
  /** vlek zonder lijn en zonder schaduw */
  vlek(v, k, a = 1) { const p = punten(v); this._box(p, 0.01); if (this.m) return this; const c = this.c; c.save(); c.globalAlpha *= a; c.fillStyle = kleur(k); c.fill(pad(p)); c.restore(); return this; }
  stip(x, y, rx, ry, k, rot = 0, a = 1) { return this.vlek(eiv(x, y, rx, ry ?? rx, rot), k, a); }
  /** witte glansstreep */
  glans(x, y, l, rot = 0.7, w = 0.09, a = 0.9) { const c = Math.cos(rot) * l / 2, s = Math.sin(rot) * l / 2, nx = -Math.sin(rot) * l * 0.12, ny = Math.cos(rot) * l * 0.12; if (!this.m) this.c.globalAlpha = a; this.lijn([[x - c, y - s], [x + nx, y + ny], [x + c, y + s]], [w * 0.5, w, w * 0.35], '#ffffff'); if (!this.m) this.c.globalAlpha = 1; return this; }
  /** een paar losse arceerstreepjes in inkt: n streepjes van lengte l onder hoek rot, begin bij (x, y), stap [dx, dy] */
  arceer(x, y, l, rot, n = 3, stap = [0.09, -0.03], w = 0.028, k = INK) { for (let i = 0; i < n; i++) { const a = x + stap[0] * i, b = y + stap[1] * i, L = l * (1 - 0.18 * Math.abs(i - (n - 1) / 2)); this.lijn([[a, b], [a + Math.cos(rot) * L * 0.5 + 0.012, b + Math.sin(rot) * L * 0.5], [a + Math.cos(rot) * L, b + Math.sin(rot) * L]], w, k, { punt: 1 }); } return this; }
  /** oogwit (op botje eL/eR) en pupil (op pL/pR) */
  oog(x, y, r, o = {}) { return this.vorm(eiv(x, y, r, r * (o.hoog ?? 1.08), o.rot || 0), '#ffffff', { ink: o.ink ?? 0.05, schaduw: '#cfc4f2', diep: 0.10 }); }
  pupil(x, y, r, k = INK) { this.stip(x, y, r, r * 1.12, k); return this.stip(x + r * 0.34, y + r * 0.42, r * 0.34, r * 0.34, '#ffffff'); }
}

// ---- vel: alle delen van een figuur op één textuur, plus de platte mesh ----
const _vel = new Map(), RUIM = typeof navigator === 'undefined' || (navigator.deviceMemory || 8) > 3;
/** hoe fijn een vel getekend wordt: grote stukken krijgen genoeg pixels voor een scherp telefoonscherm */
const scherp = (s, p) => !RUIM ? p : p < 12 ? 14 : s.startsWith('d_') ? (p <= 60 ? Math.round(p * 1.45) : p) : p <= 110 ? Math.round(p * 1.22) : p;
export function vel(soort, B, N) {
  if (_vel.has(soort)) return _vel.get(soort); const T = TEK[soort]; if (!T) return null; const ppu = scherp(soort, T.ppu || 96), delen = T.delen.map(([bot, f, o = {}]) => { const P = new Pen(null, true); f(P); const b = P.b; if (b[0] > b[2]) throw new Error('p2: leeg deel in ' + soort + ' (' + bot + ')'); const w = Math.ceil((b[2] - b[0]) * ppu) + 4, h = Math.ceil((b[3] - b[1]) * ppu) + 4; return { bot, f, o, b, w, h }; });
  const opp = delen.reduce((s, d) => s + d.w * d.h, 0), W = Math.min(2048, Math.max(64, ...delen.map((d) => d.w), Math.ceil(Math.sqrt(opp) * 1.12))), rij = [...delen].sort((a, b) => b.h - a.h); let x = 0, y = 0, rh = 0; for (const d of rij) { if (x + d.w > W) { x = 0; y += rh; rh = 0; } d.x = x; d.y = y; x += d.w; rh = Math.max(rh, d.h); } const H = y + rh;
  if (H > 4096) throw new Error('p2: vel te groot ' + soort); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); const pos = [], uv = [], ab = [], pz = [], I = [];
  const verf = () => { for (const d of delen) { c.save(); c.beginPath(); c.rect(d.x, d.y, d.w, d.h); c.clip(); c.setTransform(ppu, 0, 0, -ppu, d.x + 2 - d.b[0] * ppu, d.y + 2 + d.b[3] * ppu); d.f(new Pen(c, false)); c.restore(); c.setTransform(1, 0, 0, 1, 0, 0); } }; verf();
  for (const d of delen) {
    if (B && B[d.bot] === undefined) throw new Error('p2: botje "' + d.bot + '" bestaat niet in ' + soort + ' (wel: ' + Object.keys(B).join(' ') + ')'); const [nx, ny] = d.o.net || [1, 1], o = pos.length / 3, x0 = d.b[0] - 2 / ppu, y1 = d.b[3] + 2 / ppu, x1 = x0 + d.w / ppu, y0 = y1 - d.h / ppu, bi = B ? B[d.bot] : 0, z = N ? N[d.bot].at(-1) : 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; pos.push(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z); uv.push((d.x + d.w * u) / W, 1 - (d.y + d.h * (1 - v)) / H); ab.push(bi); if (i && j) { const k = o + j * (nx + 1) + i; I.push(k - nx - 2, k - nx - 1, k, k - nx - 2, k, k - 1); } }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.anisotropy = 4; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aB', new THREE.Float32BufferAttribute(ab, 1)); g.setIndex(I);
  const r = { tex: t, geo: g, W, H, orde: T.orde ?? 3 }, leeg = () => { cv.width = cv.height = 0; t.onUpdate = null; }; t.onUpdate = leeg; if (typeof window !== 'undefined' && window.__p2houd) t.onUpdate = null;
  r.opnieuw = () => { cv.width = W; cv.height = H; verf(); t.onUpdate = leeg; t.needsUpdate = true; }; _vel.set(soort, r); return r;
}
/** de telefoon heeft het beeldgeheugen gewist (app lang op de achtergrond): alle vellen opnieuw tekenen, anders worden het zwarte vlakken */
export const velHerstel = () => { for (const v of _vel.values()) v.opnieuw(); };
/** een vel dat niet meer nodig is (andere kleren aan) */
export const velWeg = (soort) => { const v = _vel.get(soort); if (v) { v.tex.dispose(); v.geo.dispose(); _vel.delete(soort); } delete TEK[soort]; };
export const FSP = 'varying vec2 vU; uniform sampler2D map; uniform vec3 uFlash; uniform float uAlpha; void main(){ vec4 c = texture2D(map, vU, -0.8); if (c.a < 0.004) discard; c.rgb = mix(c.rgb, (uFlash.b < 0.001 ? vec3(1.0, 0.16, 0.10) : vec3(1.0, 0.97, 0.90)) * c.a, step(0.001, uFlash.r) * (uFlash.b < 0.001 ? 0.55 : 0.88)); gl_FragColor = c * uAlpha; }';
const NULF = { value: new THREE.Color(0, 0, 0) }, EEN = { value: 1 };
export const platMat = (vs, tex, uni = {}, fs = FSP) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { map: { value: tex }, uFlash: NULF, uAlpha: EEN, ...uni }, vertexShader: vs, fragmentShader: fs });
const FSR = FSP.replace('varying vec2 vU;', 'varying vec2 vU; varying float vF;').replace('step(0.001, uFlash.r) * (uFlash.b < 0.001 ? 0.55 : 0.88)', 'vF * step(0.001, uFlash.r) * (uFlash.b < 0.001 ? (uFlash.g > 0.001 ? 0.80 : 0.55) : 0.88)');
const VSR = (n, bend) => `uniform vec3 uFlash; varying float vF; attribute float aB; uniform mat4 uB[${n}]; varying vec2 vU; ${bend ? 'uniform vec2 uP1, uP2; uniform float uH, uFat;' : ''}
void main(){ vU = uv; vF = uFlash.b > 0.001 || uFlash.g < 0.001 || abs(aB - uFlash.g * 100.0) < 0.4 ? 1.0 : 0.0; vec4 p = vec4(position, 1.0);
  ${bend ? 'if (aB < 0.5) { float s = clamp(p.y / uH, 0.0, 1.0), q = 1.0 - s, over = p.y - s * uH; vec2 c = 2.0 * q * s * uP1 + s * s * uP2, t = normalize(2.0 * q * uP1 + 2.0 * s * (uP2 - uP1) + vec2(0.0, 1e-4)), k = vec2(t.y, -t.x); p.xy = c + k * p.x * (1.0 + uFat * sin(s * 3.1416)) + t * over; } else' : ''} p = uB[int(aB + 0.5)] * p;
  vec4 w = modelMatrix * vec4(p.xy, 0.0, 1.0); w.z = modelMatrix[3].z; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const plat = () => ST.n === 5;
/** hang de platte tekening aan een skelet (Rig): zodra stijl 5 aan staat verdwijnt het 3D-model */
export function platRig(rig, soort, nodes, o = {}) {
  if (!TEK[soort]) return; const B = {}; Object.keys(nodes).forEach((k, i) => { B[k] = i; }); let m = null, m2 = null;
  const uit = onStyle((n) => { if (n === 5 && !m) { const v = vel(soort, B, nodes); m = new THREE.Mesh(v.geo, platMat(VSR(rig.mats.length, !!o.bend), v.tex, { uB: rig.uni.uB, uFlash: rig.uni.uFlash, uAlpha: rig.uni.uAlpha, ...(o.uniforms || {}) }, FSR)); m.frustumCulled = false; m.renderOrder = v.orde; rig.root.add(m); rig.plat = m;
    // delen op deze botjes (achteraan in de tekening) komen als aparte laag vóór de berijder
    const V = TEK[soort].voor; if (V) { const set = new Set(V.map((k) => B[k])), ix = v.geo.index, ab = v.geo.attributes.aB; let i = ix.count; while (i > 0 && set.has(Math.round(ab.getX(ix.getX(i - 1))))) i--; const deel = (a, n) => { const g = new THREE.BufferGeometry(); for (const k in v.geo.attributes) g.setAttribute(k, v.geo.attributes[k]); g.setIndex(ix); g.setDrawRange(a, n); return g; }; m.geometry = deel(0, i); m2 = new THREE.Mesh(deel(i, ix.count - i), m.material); m2.frustumCulled = false; m2.renderOrder = 3.9; rig.root.add(m2); } } if (m) m.visible = n === 5; if (m2) m2.visible = n === 5; rig.mesh.visible = n !== 5; });
  const d = rig.dispose.bind(rig); rig.dispose = () => { uit(); m?.material.dispose(); d(); };
}
/** eigen skelet zonder Rig (held): mats = lijst Matrix4 die de aanroeper zelf vult */
export function platLos(soort, B, mats, uFlash) { const v = vel(soort, B, null), m = new THREE.Mesh(v.geo, platMat(VSR(mats.length, false), v.tex, { uB: { value: mats }, ...(uFlash ? { uFlash } : {}) })); m.frustumCulled = false; m.renderOrder = v.orde; return m; }
/** ritme van een tekenfilm: 12 à 15 standen per seconde in plaats van vloeiend */
export const FPS = 14; export const slag = (s, dt) => { if (ST.n !== 5) return true; s.p2t = (s.p2t || 0) + dt; if (s.p2t < 1 / FPS) return false; s.p2t %= 1 / FPS; return true; };
/** slappe armen en benen: linten met inktrand die elke stand opnieuw getrokken worden. zet(i, x0, y0, x1, y1, bocht) */
export function slangen(L) {
  const n = 14, N = L.length, g = new THREE.BufferGeometry(), P = new Float32Array(N * 2 * n * 2 * 3), C = new Float32Array(P.length), K = new Float32Array(P.length / 3), I = []; let q = 0;
  for (let i = 0; i < N; i++) for (let l = 0; l < 2; l++) { const a = rgb(l ? L[i].kleur : INK).map((v) => v / 255); for (let k = 0; k < n; k++) { for (let s = 0; s < 2; s++) { C.set(a, q * 3); K[q] = l ? s : 0; q++; } if (k) I.push(q - 4, q - 3, q - 1, q - 4, q - 1, q - 2); } }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aK', new THREE.BufferAttribute(K, 1)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute vec3 color; attribute float aK; varying vec3 v; varying float vK; void main(){ v = color; vK = aK; vec4 w = modelMatrix * vec4(position, 1.0); w.z = modelMatrix[3].z; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec3 v; varying float vK; void main(){ gl_FragColor = vec4(vK > 0.70 ? v * vec3(0.66, 0.62, 0.78) : v, 1.0); }' })); m.frustumCulled = false;
  return { mesh: m, zet(i, x0, y0, x1, y1, b) { const r = L[i].dik / 2, mx = (x0 + x1) / 2 + b * (y1 - y0), my = (y0 + y1) / 2 - b * (x1 - x0); let o = i * 2 * n * 2 * 3; for (let l = 0; l < 2; l++) for (let k = 0; k < n; k++) { const t = Math.max(0, (k - 5) / (n - 6)), u = 1 - t, kp = k < 5 ? 1 - k / 5 : 0, kr = Math.sqrt(1 - kp * kp), x = u * u * x0 + 2 * u * t * mx + t * t * x1, y = u * u * y0 + 2 * u * t * my + t * t * y1, dx = u * (mx - x0) + t * (x1 - mx), dy = u * (my - y0) + t * (y1 - my), d = Math.hypot(dx, dy) || 1, R0 = l ? r : r + 0.035, R = R0 * kr, ux = dx / d * R0 * kp, uy = dy / d * R0 * kp; for (const s of [1, -1]) { P[o++] = x - ux - dy / d * R * s; P[o++] = y - uy + dx / d * R * s; P[o++] = 0; } } g.attributes.position.needsUpdate = true; } };
}
