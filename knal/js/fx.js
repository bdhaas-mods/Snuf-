// fx.js — deeltjes, sporen en schermeffecten van SNUF KNALT!  (ART)
// ---------------------------------------------------------------------------------------------------------------------
// const fx = createFx(scene, { canvas, dom })        canvas = renderer.domElement (voor 'rek'), dom = ouder van de schermlaag (standaard document.body)
// fx.update(dt, { x, y, vx, vy })                    x, y = zwaartepunt van de vlieger (sporen en duikkegel volgen dit)
// fx.burst(naam, x, y, { color, n, power, vx })      namen: stof, klets, munten, sterren, ring, knal, vuurwerk, confetti, voltreffer, duikklap, poort, plop, hartjes, bladeren, vonken, zweet
//      color = hex of soort Blub ('drup', 'bolle', …) — power 0.5–2
//      duikklap = DASH-klap (power 0.6–2.4 schaalt alles: schokgolf, puin, stof, barst met gloed) · schok = zelfde zonder barst · dash = begin van de dash · lading = energieblokje erbij
// fx.ko(x, y)                                        K.O.-kaart: witte flits + 1,2 s effen kleurenscherm met reuzenwoord (KNAL-OUT!); fx.koBezig = true zolang
// fx.impact(x, power)                                hetzelfde als duikklap
// fx.trail(naam, aan)                                regenboog, vuur, snelheid, duik (kegel), glinster, rook
// fx.screen(naam, aan)                               regenboog, vaart (0..1), donker (slowmo/caleido/rek doen niets meer); eenmalig: fx.screen('flits', 'wit'|'goud'|'rood')
// fx.aim(x, y, vx, vy, g) / fx.aim(null)             stippellijn van de verwachte baan
// 1 draw call voor alle deeltjes, 1 per actief spoor. Geen allocaties per frame.
// ---------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { ST, reg, setStyle, setZone } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, IMPACT, KO } from './artkit.js';
import { BLUB_COLORS } from './blubs.js';
import { VEL, effectVel } from './fx_blad.js';

const N = 900;
// Vormen: plek op het tekenvel (fx_blad.js) + hoe erdoor gebladerd wordt.
// wijze 0 = van eerste naar laatste tekening (tempo: macht op de levensduur) · 1 = vaste, willekeurige tekening · 2 = rondlopend (tempo = tekeningen per seconde)
// kleur 0 = gelei (inktkaart van de mannetjes, inktrand) · 1 = stof (zachte rand in eigen kleur) · 2 = licht (geen rand) · 3 = vuur en rook · 4 = biljet
const VORM = { kroon: [0, 0.92, 0], boem: [0, 0.72, 3], ring: [0, 1, 2], muur: [0, 0.42, 0], inslag: [0, 1, 2], wolk: [0, 0.85, 1], plas: [0, 0.62, 0], biljet: [2, 13, 4], druppel: [1, 1, 0], gelei: [1, 1, 0], rots: [1, 1, 5], splinter: [1, 1, 5], blad: [1, 1, 5], hart: [1, 1, 5], glim: [1, 1, 2], snipper: [1, 1, 6], oog: [1, 1, 7], streep: [1, 1, 2], homp: [1, 1, 5] };
const S = {}, CEL = [], CFG = []; Object.keys(VEL).forEach((k, i) => { const [x, y, m, n] = VEL[k], [w, t, c] = VORM[k]; S[k] = i; CEL.push(new THREE.Vector4(x / 2048, y / 1024, m / 2048, n)); CFG.push(new THREE.Vector4(w, t, c, m / 1024)); });
const rnd = Math.random, R = (a, b) => a + (b - a) * rnd();
const _c = new THREE.Color(), _w = new THREE.Color(0xffffff);
const FEEST = [0xff5fae, 0xffd84a, 0x35e6d2, 0x8f7bff, 0xff8a3a, 0xa6f23a];

const hsv = () => 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
export function createFx(scene, opts = {}) {
  const root = new THREE.Group(); root.name = 'fx'; scene.add(root); let T = 0, head = 0, lo = N, hi = -1; const hero = { x: 0, y: 0, vx: 0, vy: 0 };
  // ---- deeltjes ----
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
  const at = {}; for (const k of ['aP', 'aV', 'aS', 'aC', 'aK']) { at[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); at[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at[k]); } for (let i = 0; i < N; i++) at.aP.array[i * 4 + 3] = -99;
  const uT = { value: 0 };
  // Alle keuzewerk zit in de hoekpunten: per deeltje zes kleuren en een plek op het vel. Per beeldpunt blijft het één opzoeking.
  const mat = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT, uVel: { value: effectVel() }, uCel: { value: CEL }, uCfg: { value: CFG } }, vertexShader: `
attribute vec4 aP, aV, aS, aC, aK; uniform float uT, uZn; uniform vec4 uCel[${CEL.length}], uCfg[${CEL.length}]; uniform sampler2D uLut; uniform vec3 uInk; varying vec2 vU; varying vec3 k0, k1, k2, k3, k4, kI;
vec3 inkt(vec3 s, float row) {
#if STIJL > 0
  vec3 q = floor(clamp(s, 0.0, 1.0) * 15.0 + 0.5); return texture2D(uLut, vec2((q.r * 16.0 + q.g + 0.5) / 256.0, (uZn * 48.0 + row * 16.0 + q.b + 0.5) / 144.0)).rgb;
#else
  return s * mix(1.0, 0.6, row);
#endif
}
void main() {
  float t = uT - aP.w, k = t / aV.w; if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int id = int(aK.x + 0.5); vec4 cel = uCel[id], cfg = uCfg[id]; float dr = aK.z, sd = fract(aP.w * 7.13 + aS.z * 3.7 + aV.x * 0.31);
  float e = dr > 0.001 ? (1.0 - exp(-dr * t)) / dr : t; vec3 p = aP.xyz + aV.xyz * e; p.y -= aK.y * t * t * 0.5; vec2 v = aV.xy * exp(-dr * t) - vec2(0.0, aK.y * t);
  bool plat = aK.y > 0.01 && p.y < 0.08; if (plat) { p.y = 0.08; v = vec2(1.0, 0.0); }
  float s = mix(aS.x, aS.y, 1.0 - (1.0 - k) * (1.0 - k)); vec2 o = position.xy, z = vec2(s), u = o;
  if (cfg.x == 1.0) z *= min(1.0, (1.0 - k) * 6.0);                       // los spul krimpt weg, het vervaagt niet
  float a = aS.z + aS.w * t; if (aK.w > 0.0) { a = atan(v.y, v.x); z.x *= 1.0 + aK.w * (dr > 0.001 ? exp(-dr * t * 0.6) : 1.0); }
  if (aK.w < 0.0) { a = 0.0; o.x += aS.w * (o.y + 0.8); }                 // staande tekening: helt mee met de vaart
  if (plat && cfg.z < 0.5) { z *= vec2(1.35, 0.5); a = 0.0; }             // gelei slaat plat op de grond
  if (cfg.z == 6.0) z.x *= 0.25 + 0.75 * abs(sin(t * 8.0 + aS.z * 3.0));   // confetti tolt
  if (cfg.x == 0.0 && cfg.z != 2.0 && sd > 0.5 && cfg.y != 0.62) u.x = -u.x;   // om en om gespiegeld
  o *= z; o = vec2(cos(a) * o.x - sin(a) * o.y, sin(a) * o.x + cos(a) * o.y); gl_Position = projectionMatrix * viewMatrix * vec4(p.xy + o, p.z, 1.0);
  float f = cfg.x < 0.5 ? min(cel.w - 1.0, floor(pow(k, cfg.y) * cel.w)) : cfg.x < 1.5 ? floor(sd * cel.w) : floor(mod(t * cfg.y + sd * cel.w, cel.w));
  vU = vec2(cel.x + (f + 0.5 + u.x * 0.496) * cel.z, cel.y + (0.5 - u.y * 0.496) * cfg.w);
  vec3 c = pow(clamp(aC.rgb, 0.0, 1.0), vec3(0.4545)); kI = uInk; float w = cfg.z;
  if (w < 0.5) { k0 = k1 = inkt(c, 1.0); k2 = k3 = inkt(c, 0.0); k4 = mix(k3, vec3(1.0), 0.88); }
  else if (w < 1.5) { k0 = k1 = c * vec3(0.70, 0.66, 0.84); k2 = k3 = c; k4 = mix(c, vec3(1.0), 0.5); kI = mix(uInk, c, 0.30); }
  else if (w < 2.5) { k0 = k1 = k2 = k3 = kI = c; k4 = mix(c, vec3(1.0, 0.99, 0.94), 0.85); }
  else if (w < 3.5) { k0 = vec3(0.20, 0.14, 0.34); k1 = vec3(0.33, 0.24, 0.47); k2 = vec3(1.0, 0.36, 0.14); k3 = vec3(1.0, 0.72, 0.20); k4 = vec3(1.0, 0.97, 0.80); }
  else if (w < 4.5) { k0 = vec3(0.10, 0.46, 0.33); k1 = vec3(0.25, 0.75, 0.38); k2 = vec3(0.74, 0.94, 0.66); k3 = vec3(1.0, 0.945, 0.81); k4 = vec3(1.0, 0.29, 0.24); }
  else if (w < 6.5) { k0 = k1 = c * vec3(0.60, 0.50, 0.70); k2 = k3 = c; k4 = min(vec3(1.0), c * 1.16 + 0.05); }
  else { k0 = k1 = k2 = vec3(0.78, 0.75, 0.93); k3 = k4 = vec3(1.0); }
  if (plat && w == 0.0) k4 = k3;
#if STIJL == 2
  k0 = inkt(k0, 0.0); k1 = inkt(k1, 0.0); k2 = inkt(k2, 0.0); k3 = inkt(k3, 0.0); k4 = inkt(k4, 0.0);
#endif
}`, fragmentShader: `
uniform sampler2D uVel; varying vec2 vU; varying vec3 k0, k1, k2, k3, k4, kI;
float rand(float v) { float w = clamp(fwidth(v) * 0.7, 0.02, 0.5); return smoothstep(0.5 - w, 0.5 + w, v); }
void main() {
  vec3 m = texture2D(uVel, vU).rgb; float a = rand(m.r), b = rand(m.g), t = m.b * 4.0, w = clamp(fwidth(t) * 0.7, 0.02, 0.5); if (a < 0.02) discard;
  vec3 x = mix(k0, k1, smoothstep(0.5 - w, 0.5 + w, t)); x = mix(x, k2, smoothstep(1.5 - w, 1.5 + w, t)); x = mix(x, k3, smoothstep(2.5 - w, 2.5 + w, t)); x = mix(x, k4, smoothstep(3.5 - w, 3.5 + w, t));
  gl_FragColor = vec4(mix(kI, x, b) * a, a);
}` }));
  const pts = new THREE.Mesh(g, mat); pts.frustumCulled = false; pts.renderOrder = 8; root.add(pts);
  // ---- grondvlakken: schokgolfring, barst met gloed, krater (plat op de grond) ----
  const DN = 14, dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.instanceCount = DN; const dA = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4).fill(-99), 4), dB = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4), 4); dA.setUsage(THREE.DynamicDrawUsage); dB.setUsage(THREE.DynamicDrawUsage); dg.setAttribute('dA', dA); dg.setAttribute('dB', dB); let dh = 0;
  const dm = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT }, vertexShader: `attribute vec4 dA, dB; uniform float uT; varying vec2 q; varying float k, m, sd; void main(){ k = (uT - dA.z) / dB.x; m = dB.y; sd = dA.w; if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } q = position.xz; float s = dA.y * (m < 0.5 ? 0.18 + 0.82 * (1.0 - pow(1.0 - k, 2.6)) : min(1.0, 0.55 + k * dB.x * 9.0)); gl_Position = projectionMatrix * viewMatrix * vec4(dA.x + position.x * s, 0.05 + m * 0.01, position.z * s * 0.80 + 0.2, 1.0); }`, fragmentShader: `varying vec2 q; varying float k, m, sd; uniform vec3 uInk; void main(){ float r = length(q), an = atan(q.y, q.x); if (r > 1.0) discard;
#if STIJL > 0
if (m < 0.5) { float g = 0.62 + 0.38 * sin(an + 0.6 + sd) , w = mix(0.36, 0.05, sqrt(k)) * g, gat = 0.55 + 0.30 * sin(an * 3.0 + sd * 5.0) + 0.15 * sin(an * 7.0 - sd * 3.0); w *= smoothstep(k * 1.35 - 0.45, k * 1.35 - 0.10, gat); float e = r - (1.0 - w), aa = fwidth(r); float a = smoothstep(0.0, aa, e) * smoothstep(1.0, 1.0 - aa, r) * step(0.012, w); gl_FragColor = vec4(mix(vec3(0.86, 0.78, 0.98), vec3(1.0, 0.97, 0.88), step(w * 0.42, e)) * a, a); return; }   // penseelring: dik en dun, breekt in stukken
#endif
  if (m < 0.5) { float w = mix(0.34, 0.07, k), e = smoothstep(1.0, 0.97, r) * smoothstep(1.0 - w, 1.0, r); float a = e * (1.0 - k) * (1.0 - k * 0.3); gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.35), vec3(1.0, 0.97, 0.88), e) * a * 1.25, a * 0.35); return; }
  float s = floor((an / 6.2831 + 0.5) * 9.0 + sd), f = fract((an / 6.2831 + 0.5) * 9.0 + sd) - 0.5; float h = fract(sin(s * 41.3 + sd * 7.0) * 917.3); f += 0.20 * sin(r * 11.0 + h * 9.0) * r; float len = 0.55 + 0.45 * h, wd = 0.26 * (1.0 - r / len) / (0.35 + r * 2.2); float cr = r < len ? smoothstep(wd, wd * 0.35, abs(f)) : 0.0; float ri = smoothstep(0.035, 0.0, abs(r - 0.42 - 0.05 * sin(an * 7.0 + sd))) * step(0.35, fract(an * 1.4 + sd)); cr = max(cr, ri * 0.8);
  float pit = smoothstep(0.46, 0.10, r), al = max(cr * 0.92, pit * 0.55) * smoothstep(1.0, 0.7, k); float hot = cr * exp(-k * 7.0) * smoothstep(0.95, 0.2, r); 
#if STIJL > 0
{ float L = len * smoothstep(1.0, 0.72, k), wz = 0.30 * (1.0 - r / max(L, 0.01)) / (0.30 + r * 2.6), aa = fwidth(f) * 0.8 + 1e-4, tw = 0.0; float b = r < L ? smoothstep(wz + aa, wz - aa, abs(f)) : 0.0; float g = abs(f - (r - 0.34) * 0.75) ; if (h > 0.45 && r > 0.34 && r < 0.62 * L / len) b = max(b, smoothstep(0.06 + aa, 0.06 - aa, g)); float h2 = step(abs(f), wz * 0.5) * step(r, 0.85 * exp(-k * 6.0)); b = max(b, step(r, 0.13 * smoothstep(1.0, 0.72, k))); gl_FragColor = vec4(mix(mix(uInk, vec3(0.30, 0.18, 0.46), 0.35), vec3(1.0, 0.76, 0.28), h2) * b, b); return; }   // taps toelopende barsten met een zijtak
#endif
  gl_FragColor = vec4(vec3(0.05, 0.025, 0.09) * al + vec3(1.0, 0.45, 0.10) * hot * 1.2 + vec3(1.0, 0.8, 0.4) * hot * hot * 0.6, al); }` }));
  const decal = new THREE.Mesh(dg, dm); decal.frustumCulled = false; decal.renderOrder = 2; root.add(decal);
  function plak(x, r, life, mode) { const j = dh++ % DN * 4; dA.array[j] = x; dA.array[j + 1] = r; dA.array[j + 2] = T; dA.array[j + 3] = rnd() * 9; dB.array[j] = life; dB.array[j + 1] = mode; dA.needsUpdate = dB.needsUpdate = true; }
  // o: z, vx, vy, vz, life, s0, s1, rot, rv, add, g, drag, st (strekken langs snelheid), delay
  const D = { z: 0.6, vx: 0, vy: 0, vz: 0, life: 0.6, s0: 0.2, s1: 0.2, rot: 0, rv: 0, add: 0, g: 0, drag: 0, st: 0, delay: 0 }, P = { ...D };
  let DZ = 0;      // extra diepte voor deze burst: voor deeltjes die vóór het aardevlak moeten vliegen
  function put(shape, x, y, col) {
    const i = head; head = (head + 1) % N; if (i < lo) lo = i; if (i > hi) hi = i; const j = i * 4; _c.set(typeof col === 'string' ? BLUB_COLORS[col] ?? 0xffffff : col); let a = at.aP.array; a[j] = x; a[j + 1] = y + 0.24 * DZ; a[j + 2] = P.z + DZ; a[j + 3] = T + P.delay; a = at.aV.array; a[j] = P.vx; a[j + 1] = P.vy; a[j + 2] = P.vz; a[j + 3] = P.life; a = at.aS.array; a[j] = P.s0; a[j + 1] = P.s1; a[j + 2] = P.rot; a[j + 3] = P.rv; a = at.aC.array; a[j] = _c.r; a[j + 1] = _c.g; a[j + 2] = _c.b; a[j + 3] = P.add; a = at.aK.array; a[j] = shape; a[j + 1] = P.g; a[j + 2] = P.drag; a[j + 3] = P.st;
  }
  const rs = () => Object.assign(P, D);
  const cloud = (x, y, n, p, col, up = 1) => { for (let i = 0; i < n; i++) { rs(); const s = i % 2 ? 1 : -1, q = 0.35 + 0.65 * ((i >> 1) + rnd() * 0.6) / Math.max(1, n >> 1); P.vx = s * q * 15 * p; P.vy = R(0.8, 3.4) * p * up; P.drag = 6.5; P.life = R(0.30, 0.46); P.s0 = 0.55 * p; P.s1 = R(1.05, 1.35) * p * (1.15 - 0.45 * q); P.rot = R(-0.35, 0.35); P.rv = -s * R(0.3, 1.2); P.z = R(-1.2, 1.6); put(S.wolk, x + s * 0.35, y + 0.25 * p, col); } };
  const puin = (x, y, n, p, vx = 0, wacht = 0) => { for (let i = 0; i < n; i++) { rs(); P.delay = wacht; const a = R(0.3, PI - 0.3), q = R(9, 21) * p; P.vx = Math.cos(a) * q + vx; P.vy = Math.sin(a) * q; P.g = 58; P.life = R(0.45, 0.8); P.s0 = P.s1 = (i % 3 ? R(0.12, 0.18) : R(0.24, 0.32)) * Math.min(1.3, p); P.rot = R(0, 6); P.rv = R(-16, 16); P.z = R(-0.8, 2.2); put(S.rots, x + R(-0.4, 0.4), y, [0xa593e0, 0xbcaaf0, 0x8a78c4][i % 3]); } };
  // getrokken streken: om en om lang en kort, nooit een regelmatige zonnestraal
  const straal = (x, y, n, p, col) => { for (let i = 0; i < n; i++) { rs(); const a = lerp(0.08, PI - 0.08, (i + R(0.15, 0.85)) / n), l = i % 2 ? 1 : 0.62, q = R(24, 40) * p * l; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.drag = 8; P.life = R(0.13, 0.22); P.s0 = 0.17 * l; P.s1 = 0.05; P.st = 7; P.z = 1.2; put(S.streep, x + Math.cos(a) * 0.9 * p, y + Math.sin(a) * 0.9 * p, col); } };
  const flits1 = (x, y, r, col, life = 0.05) => { rs(); P.s0 = r; P.s1 = r * 1.12; P.life = life; P.z = 1.3; P.rot = R(-0.5, 0.5); put(S.inslag, x, y, col); };
  const coins = (x, y, n, p) => { for (let i = 0; i < n; i++) { rs(); const a = R(0.25, PI - 0.25); P.vx = Math.cos(a) * R(5, 13) * p; P.vy = Math.sin(a) * R(12, 21) * p; P.g = 34; P.drag = 1.1; P.life = R(0.6, 1.0); P.s0 = R(0.50, 0.62); P.s1 = 0.54; P.rot = R(-0.5, 0.5); P.rv = R(-2.6, 2.6); P.z = R(0.4, 1.8); put(S.biljet, x, y, 0x3fbf62); } };      // geld = wapperende biljetten
  const ring = (x, y, r, life, col, add = 1, z = 0.8) => { rs(); P.s0 = r * 0.3; P.s1 = r * 1.03; P.life = life; P.z = z; P.rot = R(-0.4, 0.4); put(S.ring, x, y, col); };
  const kleur = (c, d) => (typeof c === 'string' ? BLUB_COLORS[c] ?? d : c ?? d);
  // staande spetterkroon: voet op y; helt over 'hel', glijdt mee met vx
  const kroon = (x, y, m, col, hel, life, z, vx = 0) => { rs(); P.vx = vx; P.drag = vx ? 4 : 0; P.s0 = m; P.s1 = m; P.life = life; P.z = z; P.st = -1; P.rv = hel; put(S.kroon, x, y + m * 0.77, col); };
  const plasje = (x, m, col, life) => { rs(); P.s0 = m * 0.8; P.s1 = m; P.life = life; P.z = -0.3; put(S.plas, x, 0.10 + m * 0.16, col); };
  // losse druppels op hun eigen boog: één dikke, de rest klein
  const druppels = (x, y, n, p, col, vx) => { for (let i = 0; i < n; i++) { rs(); const a = lerp(0.45, PI - 0.45, (i + rnd()) / n), q = R(13, 23) * Math.sqrt(p); P.delay = 0.035; P.vx = Math.cos(a) * q + vx; P.vy = Math.sin(a) * q; P.g = 56; P.life = R(0.42, 0.7); P.s0 = (i % 3 ? R(0.20, 0.30) : R(0.42, 0.54)) * p; P.s1 = P.s0 * 0.85; P.st = 0.5; P.z = R(-0.3, 1.7); put(S.druppel, x + Math.cos(a) * 0.5, y, col); } };
  // drukte-rem: volgen er veel effecten vlak op elkaar, dan krijgt elk er minder deeltjes
  let druk = 0, kalm = 1;
  const SCHOK = {}, B = {
    stof(x, y, o, p) { cloud(x, y, Math.round((o.n || 7) * Math.min(1.6, p + 0.3)), 0.75 * p, typeof o.color === 'number' ? o.color : 0xb9acdc, 0.6); puin(x, y + 0.1, Math.round(2 + 3 * p), 0.6 * p); if (p > 0.9) plak(x, 2.2 * p, 0.24, 0); },
    brok(x, y, o, p) {   // ronde brokken vlees die naar achteren van de rollende bal af tuimelen
      const n = o.n || 6, C = o.kleuren || [0xffe3c2, 0xffcf9e, 0xf7b98a]; for (let i = 0; i < n; i++) { rs(); const a = R(0.55, PI + 0.5), q = R(5, 17) * p; P.vx = Math.cos(a) * q + (o.vx || 0) * 0.45; P.vy = Math.sin(a) * q + 3; P.g = 40; P.life = R(0.5, 0.95); P.s0 = (i % 3 ? R(0.26, 0.40) : R(0.62, 0.80)) * Math.min(1.3, 0.6 + 0.5 * p); P.s1 = P.s0 * 0.9; P.rot = R(0, 6); P.rv = R(-14, 14); P.z = R(-0.6, 2.2); put(S.homp, x + R(-0.5, 0.9), y + R(-0.9, 1.1), C[i % C.length]); }
    },
    klets(x, y, o, p) {   // spetterkroon in de kleur van het geraakte poppetje, met een paar losse druppels
      const c = kleur(o.color, 0x25e6d2), laag = y < 1.6, gy = laag ? 0.2 : y - 0.5; kroon(x, gy, 1.75 * p, c, 0, 0.40, 0.2); if (laag) plasje(x, 1.7 * p, c, 0.9);
      druppels(x, gy + 0.6, Math.max(2, Math.round((o.n || 9) * 0.55 * Math.min(1.2, 0.5 + p * 0.6) * kalm)), p, c, 0);
      if (kalm > 0.8 && laag) cloud(x, 0.05, 2, 0.5 * p, 0xb9acdc, 0.5);
    },
    // uit elkaar gespat: inslag, kroon die meehelt met de vaart, druppels en een plas die blijft liggen. o.muur = tegen de wand
    spetter(x, y, o, p) {
      const c = kleur(o.color, 0x25e6d2), m = o.muur, vx = o.vx || 0;
      if (m) { rs(); P.s0 = 1.9 * p; P.s1 = 2.05 * p; P.life = 1.3; P.z = 1.5; P.rot = R(-0.25, 0.25); put(S.muur, x + 0.9, Math.max(0.25, y) + 0.4, c); const n = Math.max(2, Math.round(4 * p * kalm)); for (let i = 0; i < n; i++) { rs(); const a = R(PI * 0.55, PI * 1.02), q = R(9, 18); P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q + 3; P.g = 52; P.life = R(0.4, 0.65); P.s0 = R(0.24, 0.46) * p; P.s1 = P.s0 * 0.8; P.st = 0.45; P.z = 1.7; put(S.druppel, x, Math.max(0.25, y), c); } }
      else {
        const laag = y < 2.2, gy = laag ? 0.18 : y - 0.9 * p; if (laag) plasje(x + vx * 0.012, 1.95 * p, c, 1.5); kroon(x, gy, 2.05 * p, c, clamp(vx * 0.011, -0.4, 0.5), 0.38, 0.9, vx * 0.12);
        druppels(x, gy + 0.9 * p, Math.max(2, Math.round(5 * p * kalm)), p, c, vx * 0.5);
      }
      if (kalm > 0.6 && rnd() < 0.05) for (const s of [-1, 1]) { rs(); P.vx = s * R(3, 6) + (m ? -6 : vx * 0.6); P.vy = R(15, 20); P.g = 50; P.life = 0.8; P.s0 = 0.34 * p; P.s1 = 0.30 * p; P.rv = R(-9, 9); P.z = 2; put(S.oog, x + s * 0.2, Math.max(0.25, y) + 0.4, 0xffffff); }   // heel af en toe twee verbaasde ogen
    },
    munten(x, y, o, p) { coins(x, y, Math.max(1, Math.round((o.n || 6) * kalm)), p); },
    sterren(x, y, o, p) { for (let i = 0; i < (o.n || 8); i++) { rs(); const a = i / (o.n || 8) * TAU + R(0, 0.4); P.vx = Math.cos(a) * 14 * p; P.vy = Math.sin(a) * 14 * p; P.drag = 6; P.life = R(0.25, 0.45); P.s0 = (i % 2 ? 0.34 : 0.6) * p; P.s1 = P.s0 * 0.7; P.z = 1.4; put(S.glim, x, y, o.color ?? 0xfff0a0); } },
    wolkje(x, y, o, p) { for (let i = 0; i < 6; i++) { rs(); const u = (i + 0.5) / 6 * 2 - 1 + R(-0.12, 0.12); P.vx = u * 11 * p; P.vy = -R(0.5, 2.5) * (1 - Math.abs(u)) * p; P.drag = 5; P.life = R(0.32, 0.5); P.s0 = 0.75 * p; P.s1 = (1.45 - 0.5 * Math.abs(u)) * p; P.rot = R(-0.4, 0.4); P.rv = -u; P.z = R(-1, 1); put(S.wolk, x + u * 1.5, y + 0.2, 0xf0eaff); } ring(x, y, 3 * p, 0.2, 0xffffff); },
    ring(x, y, o, p) { ring(x, y, 3 * p, 0.22, o.color ?? 0xffffff); },
    vonken(x, y, o, p) { const n = o.n || 10; for (let i = 0; i < n; i++) { rs(); const a = (i + rnd() * 0.8) / n * TAU, g = i % 3 === 0, q = (g ? R(20, 28) : R(10, 18)) * p; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.g = 40; P.drag = 1.8; P.life = g ? R(0.32, 0.48) : R(0.2, 0.34); P.s0 = g ? 0.17 : 0.11; P.s1 = 0.05; P.st = g ? 3.6 : 2.4; P.z = 0.9; put(S.streep, x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, o.color ?? 0xffb04a); } },
    knal(x, y, o, p) {   // flits → vuurbal → rook met gaten, allemaal in één getekende reeks; kleine rookpluimen eromheen
      ring(x, y, 5.2 * p, 0.2, 0xffd9a0, 1, -0.9); rs(); P.s0 = 2.5 * p; P.s1 = 3.3 * p; P.life = 0.5; P.z = 0.7; P.vy = 1.6 * p; P.rot = R(-0.25, 0.25); put(S.boem, x, y + 0.25 * p, 0xffffff); straal(x, y, 9, 1.35 * p, 0xffc860);
      for (let i = 0; i < 4; i++) { rs(); const s = i % 2 ? 1 : -1; P.vx = s * R(13, 24) * p; P.vy = R(2, 11) * p; P.drag = 6; P.life = R(0.42, 0.6); P.delay = 0.05; P.s0 = 0.5 * p; P.s1 = R(0.9, 1.25) * p; P.rot = R(-0.5, 0.5); P.rv = -s; P.z = -0.6; put(S.wolk, x + s * p, y, 0x5a4478); }
      puin(x, y + 0.8 * p, 5, 1.15 * p, 0, 0.07); B.vonken(x, y, { n: 7, color: 0xffb850 }, 1.7 * p); if (y < 3) { plak(x, 5.6 * p, 0.26, 0); plak(x, 3.4 * p, 1.4, 1); IMPACT.x = x; IMPACT.p = p; IMPACT.n++; }
    },
    vuurwerk(x, y, o, p) { for (let b = 0; b < (o.n || 4); b++) { const bx = x + R(-7, 7), by = y + R(1, 6), c = o.color ?? FEEST[(rnd() * 6) | 0], d = b * 0.17; rs(); P.delay = d; P.s0 = 1.6; P.s1 = 2; P.life = 0.07; P.z = -2; put(S.inslag, bx, by, c); for (let i = 0; i < 18; i++) { rs(); const a = (i + R(-0.25, 0.25)) / 18 * TAU, q = (i % 2 ? 11 : 6.5) * p; P.delay = d; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.drag = 2.6; P.g = 3.5; P.life = R(0.6, 0.95); P.s0 = i % 2 ? 0.24 : 0.17; P.s1 = 0.08; P.st = i % 2 ? 3.4 : 2.2; P.z = -2; put(S.streep, bx, by, i % 2 ? c : 0xfff4d0); } } },
    confetti(x, y, o, p) { for (let i = 0; i < (o.n || 26); i++) { rs(); const a = R(0.3, PI - 0.3), q = R(6, 15) * p; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.g = 9; P.drag = 1.7; P.life = R(1.0, 1.8); P.s0 = P.s1 = R(0.18, 0.28); P.rot = R(0, 6); P.rv = R(-5, 5); P.z = R(-1, 2); put(S.snipper, x, y, FEEST[i % 6]); } },
    voltreffer(x, y, o, p) { flits1(x, y, 3.8 * p, 0xff3d62, 0.11); ring(x, y, 6.4 * p, 0.22, 0xffe0a0); straal(x, y, 13, 1.6 * p, 0xffe080); coins(x, y, 8, 1.35 * p); puin(x, 0.2, 6, p); if (y < 4) plak(x, 6.4 * p, 0.26, 0); },
    duikklap(x, y, o, p) {   // DASH-klap
      const q = Math.min(p, 2.4); flits1(x, 0.5, 2.7 * q, 0xffc46a, 0.07); plak(x, 3.4 * q, 0.22, 0); if (o !== SCHOK) plak(x, 2.1 + 1.4 * q, 1.9, 1); cloud(x, 0.05, Math.round(4 + 3 * q), 0.85 * Math.sqrt(q), 0xb9acdc, 0.6); if (o.color !== undefined) B.klets(x, 0.4, o, 1.1 * q); puin(x, 0.5, Math.round(3 + 3 * q), 0.9 * q, 0, 0.05); straal(x, 0.3, Math.round(4 + 2 * q), 1.0 * q, 0xffd890);
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { rs(); P.vx = s * R(26, 46) * q; P.vy = R(0.2, 2); P.drag = 7; P.life = 0.2; P.s0 = i ? 0.13 : 0.22; P.s1 = 0.05; P.st = 7; P.z = 1; put(S.streep, x + s, R(0.15, 0.6), 0xffe8c0); } IMPACT.x = x; IMPACT.p = q; IMPACT.n++;
    },
    schok(x, y, o, p) { B.duikklap(x, y, SCHOK, p); },
    dash(x, y, o, p) { ring(x, y, 2.6 * p, 0.14, 0xbfe8ff); for (let i = 0; i < 6; i++) { rs(); P.vy = -R(20, 50); P.life = 0.14; P.s0 = i % 2 ? 0.10 : 0.16; P.s1 = 0.04; P.st = 8; P.z = i % 2 ? 1 : -1; put(S.streep, x + R(-0.8, 0.8), y + R(0.5, 2.5), 0xbfe8ff); } },
    lading(x, y, o, p) { for (let i = 0; i < 7; i++) { rs(); const a = i / 7 * TAU; P.vx = Math.cos(a) * 9; P.vy = Math.sin(a) * 9; P.drag = 6; P.life = 0.24; P.s0 = 0.13; P.s1 = 0.04; P.st = 3.6; P.z = 1.5; put(S.streep, x, y, 0x5fe0ff); } ring(x, y, 1.6 * p, 0.2, 0x5fe0ff); },
    poort(x, y, o, p) {   // Knoestwal: splinters, blad en stof
      for (let i = 0; i < (o.n || 28); i++) { rs(); const a = R(-1.2, 1.2), q = R(12, 34) * p; P.vx = Math.cos(a) * q * (i % 4 ? 1 : -0.7); P.vy = Math.sin(a) * q + 3; P.g = 46; P.drag = 0.8; P.life = R(0.5, 1.0); P.s0 = P.s1 = i % 4 ? R(0.24, 0.42) : R(0.7, 0.95); P.rot = R(0, 6); P.rv = R(-12, 12); P.z = R(0, 4); if (i % 3 === 2) P.s0 = P.s1 = Math.min(0.46, P.s0); put(i % 3 === 2 ? S.blad : S.splinter, x + R(-1, 1), y + R(-1.6, 1.6), i % 3 === 2 ? 0x5fd890 : [0xffb872, 0xc8764a][i % 2]); } cloud(x, y, 7, 1.6 * p, 0xb0928c); ring(x, y, 6 * p, 0.22, 0xffd090); straal(x, y, 9, 1.4 * p, 0xffc070); flits1(x, y, 3.6 * p, 0xffc060, 0.07);
    },
    brokken(x, y, o, p) {   // grote stukken hout tollen de kamer in
      for (let i = 0; i < 14; i++) { rs(); const a = R(-0.9, 1.1), q = R(16, 46); P.vx = Math.cos(a) * q + 12; P.vy = Math.sin(a) * q + 6; P.g = 52; P.drag = 0.5; P.life = R(0.7, 1.25); P.s0 = P.s1 = R(0.55, 1.35); P.rot = R(0, 6); P.rv = R(-14, 14); P.z = i % 3 ? R(-2.4, -0.8) : R(1.5, 3); if (i % 3 === 0) P.vy -= 16; put(i % 4 ? S.splinter : S.rots, x + R(-1, 1.5), y + R(-2.5, 3), [0xffb872, 0xc8764a, 0x8a4a30][i % 3]); } ring(x, y, 11, 0.3, 0xfff0c0);
    },
    plop(x, y, o, p) { ring(x, y, 2.6 * p, 0.3, 0xbff4ff); for (let i = 0; i < 12; i++) { rs(); const a = i / 12 * TAU; P.vx = Math.cos(a) * 8 * p; P.vy = Math.sin(a) * 8 * p; P.g = 16; P.drag = 2; P.life = R(0.36, 0.5); P.s0 = i % 3 ? 0.18 : 0.3; P.s1 = P.s0 * 0.7; P.st = 0.6; put(S.druppel, x + Math.cos(a) * 1.4 * p, y + Math.sin(a) * 1.4 * p, i % 2 ? 0x9af0ff : 0xffb0ec); } },
    hartjes(x, y, o, p) { for (let i = 0; i < (o.n || 7); i++) { rs(); P.vx = R(-2, 2); P.vy = R(2, 5); P.drag = 1; P.life = R(0.8, 1.3); P.s0 = 0.12; P.s1 = R(0.25, 0.42) * p; P.rot = R(-0.4, 0.4); P.z = 1.8; P.delay = i * 0.06; put(S.hart, x + R(-0.7, 0.7), y, 0xff5f9a); } },
    bladeren(x, y, o, p) { for (let i = 0; i < (o.n || 9); i++) { rs(); P.vx = R(-6, 6) * p; P.vy = R(2, 8) * p; P.g = 7; P.drag = 1.6; P.life = R(0.9, 1.5); P.s0 = P.s1 = R(0.24, 0.4); P.rot = R(0, 6); P.rv = R(-4, 4); P.z = R(0, 2); put(S.blad, x, y, i % 2 ? 0x5fd890 : 0x3fd0c0); } },
    zweet(x, y) { for (let i = 0; i < 3; i++) { rs(); P.vx = R(-3, 3); P.vy = R(3, 5); P.g = 14; P.life = 0.45; P.s0 = P.s1 = 0.2; P.st = 0.4; P.z = 1.5; put(S.druppel, x, y, 0x9adfff); } },
  };
  // ---- linten (regenboog, vuur) ----
  class Ribbon {
    constructor(mode, w, M) {
      this.M = M; this.w = w; this.n = 0; this.on = false; this.fade = 0; this.px = new Float32Array(M); this.py = new Float32Array(M); this.g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(M * 6), 3); this.uv = new THREE.BufferAttribute(new Float32Array(M * 4), 2); this.pos.setUsage(THREE.DynamicDrawUsage); this.uv.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute('position', this.pos); this.g.setAttribute('uv', this.uv); const I = []; for (let i = 0; i < M - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); this.g.setIndex(I);
      this.u = { uT, uA: { value: 0 } }; this.m = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.u, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: mode === 'regenboog' ? `varying vec2 u; uniform float uT, uA; uniform vec3 uInk;
void main(){
#if STIJL > 0
  { float y = u.y + 0.035 * sin(u.x * 14.0 - uT * 16.0) * u.x, b = floor(clamp((y - 0.06) / 0.88, 0.0, 0.999) * 5.0), e = 0.86 + 0.10 * sin(b * 2.4 + floor(uT * 12.0) * 1.7); vec3 c = b < 0.5 ? vec3(0.54, 0.30, 0.98) : b < 1.5 ? vec3(0.16, 0.80, 0.90) : b < 2.5 ? vec3(0.62, 0.92, 0.24) : b < 3.5 ? vec3(1.0, 0.80, 0.18) : vec3(1.0, 0.30, 0.42); float bl = (y - 0.06) / 0.88 * 5.0 - b - 0.5, pu = sqrt(clamp((e - u.x) / 0.16, 0.0, 1.0)); float l = step(y, 0.06) + step(0.94, y); float a = step(abs(bl), (l > 0.5 ? 1.0 : 0.5) * pu + step(1.0, pu)) * step(u.x, e) * step(0.3, uA) * step(0.0, y) * step(y, 1.0); gl_FragColor = vec4(mix(c, uInk, min(1.0, l)) * a, a); return; }
#endif
 float v = u.y + 0.05 * sin(u.x * 16.0 - uT * 13.0) * u.x; float b = floor(clamp(v, 0.0, 0.999) * 6.0) / 6.0; vec3 c = 0.56 + 0.44 * cos(6.2831 * (b * 0.86 + vec3(0.0, 0.33, 0.67))); c = pow(c, vec3(0.75)) * 1.05; float e = smoothstep(0.0, 0.03, u.y) * smoothstep(1.0, 0.97, u.y); float sp = pow(max(0.0, sin(u.x * 40.0 + b * 37.0 - uT * 22.0)), 24.0); c += sp * 0.7; float a = e * smoothstep(1.0, 0.45, u.x) * uA * 0.92; gl_FragColor = vec4(c * a, a); }` : `varying vec2 u; uniform float uT, uA; uniform vec3 uInk; float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main(){ float y = abs(u.y * 2.0 - 1.0), n = vn(vec2(u.x * 9.0 + uT * 11.0, u.y * 5.0)) * 0.6 + vn(vec2(u.x * 20.0 + uT * 18.0, u.y * 9.0)) * 0.4; float f = (1.0 - u.x) * 1.15 - y * (0.55 + u.x) - n * 0.75 * (0.35 + u.x) + 0.12; 
#if STIJL > 0
  { float a = step(0.0, f) * step(0.3, uA); vec3 c = f < 0.055 ? uInk : f < 0.24 ? vec3(1.0, 0.33, 0.16) : f < 0.46 ? vec3(1.0, 0.74, 0.16) : vec3(1.0, 0.97, 0.80); gl_FragColor = vec4(c * a, a); return; }
#endif
  float a = smoothstep(0.0, 0.10, f) * uA; vec3 c = mix(vec3(1.0, 0.30, 0.10), vec3(1.0, 0.72, 0.18), smoothstep(0.08, 0.30, f)); c = mix(c, vec3(1.0, 0.97, 0.75), smoothstep(0.35, 0.62, f)); gl_FragColor = vec4(c * a, a * 0.75); }` }));
      this.mesh = new THREE.Mesh(this.g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; root.add(this.mesh);
    }
    update(dt, x, y) {
      this.fade = damp(this.fade, this.on ? 1 : 0, this.on ? 12 : 5, dt); this.mesh.visible = this.fade > 0.02 && this.n > 2; if (!this.on && this.fade < 0.02) { this.n = 0; return; } const { px, py, M } = this;
      if (!this.n) { for (let i = 0; i < 3; i++) { px[i] = x - i * 0.01; py[i] = y; } this.n = 3; } const dx = x - px[1], dy = y - py[1]; if (dx * dx + dy * dy > 60 * 60) { this.n = 0; return; } if (this.on && dx * dx + dy * dy > 0.36) { for (let i = Math.min(this.n, M - 1); i > 0; i--) { px[i] = px[i - 1]; py[i] = py[i - 1]; } this.n = Math.min(M, this.n + 1); } if (this.on) { px[0] = x; py[0] = y; } else if (this.n > 3) this.n -= 1;
      const P2 = this.pos.array, V = this.uv.array, n = this.n; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let tx = px[a] - px[b], ty = py[a] - py[b]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L; const k = i / (n - 1), w = this.w * (0.55 + 0.45 * Math.min(1, i / 3)) * (1 - 0.25 * k); P2[i * 6] = px[i] - ty * w; P2[i * 6 + 1] = py[i] + tx * w; P2[i * 6 + 2] = -0.35; P2[i * 6 + 3] = px[i] + ty * w; P2[i * 6 + 4] = py[i] - tx * w; P2[i * 6 + 5] = -0.35; V[i * 4] = k; V[i * 4 + 1] = 1; V[i * 4 + 2] = k; V[i * 4 + 3] = 0; }
      this.g.setDrawRange(0, Math.max(0, n - 1) * 6); this.pos.needsUpdate = this.uv.needsUpdate = true; this.u.uA.value = this.fade;
    }
  }
  const rib = { regenboog: new Ribbon('regenboog', 0.95, 44), vuur: new Ribbon('vuur', 1.05, 30) };
  // ---- duikkegel / boeggolf ----
  const cu = { uT, uA: { value: 0 }, uC: { value: new THREE.Color(0xffc890) } }; const cone = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: cu, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 q; uniform float uT, uA; uniform vec3 uC;
void main(){ float x = 0.92 - q.x, y = q.y; float a = 0.0; for (int i = 0; i < 3; i++) { float f = float(i), s = x - f * 0.10 - 0.03 * sin(uT * 30.0 + f * 2.0), p = s - y * y * (1.25 + f * 0.55); a += smoothstep(0.085, 0.0, abs(p)) * (1.0 - f * 0.28); } a += 0.32 * smoothstep(0.0, 0.5, x - y * y * 1.25) * smoothstep(1.5, 0.2, x) * (0.6 + 0.4 * sin(y * 34.0 + uT * 9.0)); a *= smoothstep(1.85, 0.5, x) * smoothstep(1.0, 0.72, abs(y)); 
#if STIJL > 0
  a = step(0.42, a) * step(0.4, uA);
#endif
  gl_FragColor = vec4(uC * a * uA, 1.0); }` }))); cone.renderOrder = 7; cone.frustumCulled = false; cone.visible = false; root.add(cone);
  // ---- schaduw op de grond ----
  const shm = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: 0 } }, vertexShader: hsv(), fragmentShader: 'varying vec2 q; uniform float uA; uniform vec3 uInk; void main(){\n#if STIJL > 0\n gl_FragColor = vec4(uInk, step(dot(q, q), 0.8) * uA * 0.9);\n#else\n gl_FragColor = vec4(0.035, 0.012, 0.10, uA * smoothstep(1.0, 0.2, dot(q, q)));\n#endif\n }' })), shad = new THREE.Mesh(cone.geometry, shm); shad.rotation.x = -PI / 2; shad.renderOrder = 1; shad.frustumCulled = false; root.add(shad);
  // ---- snelheidslijnen over het beeld (22 dunne streepjes, vaste plekken in beeld, langs de vliegrichting) ----
  const VN = 10, vg = new THREE.InstancedBufferGeometry(); vg.setAttribute('position', g.attributes.position); vg.setIndex(g.index); const va = new Float32Array(VN * 3); for (let i = 0; i < VN; i++) { va[i * 3] = rnd(); va[i * 3 + 1] = (i % 2 ? 1 : -1) * (0.48 + 0.54 * ((i + 0.5) / VN)); va[i * 3 + 2] = rnd(); } vg.setAttribute('aL', new THREE.InstancedBufferAttribute(va, 3)); vg.instanceCount = VN; const vu = { uT, uA: { value: 0 }, uD: { value: new THREE.Vector2(1, 0) } };
  const vl = new THREE.Mesh(vg, reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: vu, vertexShader: `attribute vec3 aL; uniform float uT, uA; uniform vec2 uD; varying vec2 q; varying float a; void main(){ float t = fract(aL.x - uT * (3.2 + 2.6 * aL.z)); float asp = projectionMatrix[1][1] / projectionMatrix[0][0]; vec2 d = normalize(uD), n = vec2(-d.y, d.x), c = d * (t * 2.0 - 1.0) * (asp + 0.7) + n * aL.y * (1.0 + 0.4 * abs(d.y)); vec2 p = c + d * position.x * (0.20 + 0.50 * uA) * (0.6 + aL.z) + n * position.y * 0.0065; q = position.xy; a = uA * (0.35 + 0.55 * aL.z); gl_Position = vec4(p.x / asp, p.y, 0.0, 1.0); }`, fragmentShader: 'varying vec2 q; varying float a; void main(){ \n#if STIJL > 0\n gl_FragColor = vec4(vec3(0.95, 0.93, 0.85) * step(abs(q.y), min(0.5 + 0.5 * q.x, (1.0 - q.x) * 5.0)) * step(0.25, a) * 0.8, 1.0);\n#else\n gl_FragColor = vec4(vec3(0.75, 0.90, 1.0) * a * (1.0 - abs(q.y)) * smoothstep(-1.0, 0.6, q.x) * smoothstep(1.0, 0.9, q.x), 1.0);\n#endif\n }' }))); vl.frustumCulled = false; vl.renderOrder = 10; vl.visible = false; root.add(vl);
  // ---- mikpunt-stippen ----
  const AN = 16, ag = new THREE.InstancedBufferGeometry(); ag.setAttribute('position', g.attributes.position); ag.setIndex(g.index); const ap = new THREE.InstancedBufferAttribute(new Float32Array(AN * 3), 3); ap.setUsage(THREE.DynamicDrawUsage); ag.setAttribute('aP', ap); ag.instanceCount = AN; const aim = new THREE.Mesh(ag, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, vertexShader: 'attribute vec3 aP; varying vec2 q; varying float a; void main(){ q = position.xy; a = aP.z; gl_Position = projectionMatrix * viewMatrix * vec4(aP.xy + position.xy * mix(0.10, 0.24, a), 0.8, 1.0); }', fragmentShader: 'varying vec2 q; varying float a; void main(){ float r = length(q); float o = smoothstep(1.0, 0.9, r); if (o < 0.02) discard; gl_FragColor = vec4(mix(vec3(0.114, 0.071, 0.251), vec3(1.0, 0.86, 0.35), smoothstep(0.72, 0.62, r)), o * (0.25 + 0.75 * a)); }' })); aim.frustumCulled = false; aim.renderOrder = 9; aim.visible = false; root.add(aim);
  // ---- schermlaag (goedkope CSS) ----
  let layer = null; const el = {}, scr = {}, dom = opts.dom || (typeof document !== 'undefined' ? document.body : null);
  function ensure() {
    if (layer || !dom) return; const css = document.createElement('style'); css.textContent = `
.kfx{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2}.kfx>i{position:absolute;inset:0;opacity:0;visibility:hidden}.kfx>i.aan{visibility:visible}
.kfx .regenboog{background:linear-gradient(90deg,rgba(255,60,140,.36),rgba(255,60,140,0) 13%,rgba(80,120,255,0) 87%,rgba(80,120,255,.36)),linear-gradient(180deg,rgba(255,190,50,.26),rgba(255,190,50,0) 14%,rgba(40,230,190,0) 86%,rgba(40,230,190,.3))}
.kfx .donker{background:rgba(10,4,32,.6)}`; document.head.appendChild(css);
    layer = document.createElement('div'); layer.className = 'kfx'; for (const k of ['donker', 'regenboog', 'flits']) { const i = document.createElement('i'); i.className = k; layer.appendChild(i); el[k] = i; } if (opts.canvas && opts.canvas.parentNode === dom) dom.insertBefore(layer, opts.canvas.nextSibling); else dom.appendChild(layer);
  }
  let flits = 0, vaart = 0, vaN = 0, acc = 0; const tr = { snelheid: false, duik: false, glinster: false, rook: false }, CNA = Object.keys(B);
  const self = {
    root, setStyle, names: CNA, shadow: true,
    burst(name, x, y, o) { const f = B[name]; if (!f) { console.warn('fx.burst: onbekend', name); return; } o = o || D; kalm = 1 / (1 + druk * 0.35); druk += name === 'spetter' || name === 'munten' ? 1 : 0.5; DZ = o.diep || 0; f(x, y, o, o.power || 1); DZ = 0; },
    trail(name, on = true) { if (rib[name]) rib[name].on = !!on; else if (name in tr) tr[name] = !!on; }, clearTrails() { for (const k in rib) rib[k].on = false; for (const k in tr) tr[k] = false; },
    screen(name, on = true) { ensure(); if (name === 'flits') { flits = 1; if (el.flits) el.flits.classList.add('aan'); if (el.flits) el.flits.style.background = { goud: 'rgba(255,224,120,.85)', rood: 'rgba(255,90,70,.7)' }[on] || 'rgba(255,255,255,.85)'; return; } if (name === 'vaart') { vaart = on === true ? 1 : on ? clamp(+on, 0, 1) : 0; return; } const e = el[name]; if (!e) return; const v = on === true ? 1 : on ? clamp(+on, 0, 1) : 0; if (scr[name] === v) return; scr[name] = v; e.style.opacity = v; e.classList.toggle('aan', v > 0); },
    ko(x, y) { KO.t = KO.dur; KO.x = x; KO.y = y; self.screen('flits', 'wit'); straal(x, y, 26, 1.8, 0xffffff); coins(x, y, 18, 1.5); }, get koBezig() { return KO.t > 0; },
    impact(x, p = 1) { B.duikklap(x, 0.1, D, p); },
    warm(on) { for (const m of [cone, vl, aim, shad, rib.regenboog.mesh, rib.vuur.mesh]) m.visible = on; if (on) { for (const k in rib) rib[k].g.setDrawRange(0, 6); } },
    clearScreen() { for (const k in el) if (k !== 'flits') self.screen(k, false); vaart = 0; },
    aim(x, y, vx, vy, gr = 20) { if (x === null || x === undefined) { aim.visible = false; return; } aim.visible = true; const a = ap.array; for (let i = 0; i < AN; i++) { const t = (i + 1) * 0.085 + ((T * 0.5) % 1) * 0.085; a[i * 3] = x + vx * t; a[i * 3 + 1] = y + vy * t - gr * t * t * 0.5; a[i * 3 + 2] = 1 - i / AN; } ap.needsUpdate = true; },
    update(dt, h) {
      T += dt; uT.value = T; druk = Math.max(0, druk - dt * (4 + druk * 5)); if (h) { hero.x = h.x; hero.y = h.y; hero.vx = h.vx ?? 0; hero.vy = h.vy ?? 0; } const { x, y, vx, vy } = hero, sp = Math.hypot(vx, vy);
      const sk = clamp(1 - y / 16, 0.15, 1); shad.visible = !!h && self.shadow && y < 60; shad.position.set(x, 0.045, 0); shad.scale.set(1.15 * (1.35 - 0.6 * sk), 0.7 * (1.35 - 0.6 * sk), 1); shm.uniforms.uA.value = 0.62 * sk;
      rib.regenboog.update(dt, x, y); rib.vuur.update(dt, x, y); acc += dt; let k = 0; while (acc > 0.028 && k++ < 12) {
        acc -= 0.028; if (tr.snelheid && sp > 8 && (k & 1)) { rs(); P.vx = vx * 0.12; P.vy = vy * 0.12; P.life = 0.2; P.st = 7 + sp * 0.12; P.z = -0.9; const o = R(-1.0, 1.0), b = 1.5 + R(0, 1.2); P.s0 = R(0.08, 0.17); P.s1 = 0.03; put(S.streep, x - vy / sp * o - vx / sp * b, y + vx / sp * o - vy / sp * b, 0xbfe4ff); }
        if (tr.glinster || rib.regenboog.on) { rs(); P.vx = R(-1, 1); P.vy = R(-1, 1); P.life = R(0.35, 0.7); P.s0 = R(0.3, 0.55); P.s1 = 0.2; P.rot = R(-0.2, 0.2); P.z = 0.8; put(S.glim, x + R(-0.8, 0.4), y + R(-0.9, 0.9), rib.regenboog.on ? FEEST[(rnd() * 6) | 0] : 0xffe9a0); }
        if (rib.vuur.on) { rs(); P.vx = vx * 0.25 + R(-1.5, 1.5); P.vy = R(0.5, 3); P.life = R(0.3, 0.6); P.s0 = R(0.12, 0.2); P.s1 = 0.05; P.st = 1.6; P.z = R(-1, 1); put(S.streep, x + R(-0.7, 0.2), y + R(-0.7, 0.7), rnd() < 0.5 ? 0xff7a2e : 0xffd060); }
        if (tr.rook) { rs(); P.vx = vx * 0.1 + R(-0.6, 0.6); P.vy = R(0.2, 1.2); P.drag = 1; P.life = R(0.5, 0.9); P.s0 = 0.4; P.s1 = R(0.8, 1.15); P.rot = R(-0.6, 0.6); P.rv = R(-1, 1); P.z = -0.6; put(S.wolk, x - 0.3, y + R(-0.2, 0.2), 0xcdbcf4); }
      }
      cu.uA.value = damp(cu.uA.value, tr.duik ? 1 : 0, tr.duik ? 90 : 30, dt); cone.visible = cu.uA.value > 0.02; if (cone.visible) { const a = sp > 1 ? Math.atan2(vy, vx) : -PI / 2; cone.rotation.z = a; cone.position.set(x + Math.cos(a) * 0.35, y + Math.sin(a) * 0.35, 1.1); cone.scale.set(2.5, 1.35, 1); }
      if (hi >= 0) { for (const k2 in at) { const A = at[k2]; if (A.clearUpdateRanges) A.clearUpdateRanges(); if (A.addUpdateRange) A.addUpdateRange(lo * 4, (hi - lo + 1) * 4); A.needsUpdate = true; } lo = N; hi = -1; }
      if (flits > 0) { flits = Math.max(0, flits - dt * 11); if (el.flits) { el.flits.style.opacity = flits * flits * 0.7; if (!flits) el.flits.classList.remove('aan'); } }
      vaN = damp(vaN, vaart, 12, dt); vl.visible = vaN > 0.03; if (vl.visible) { vu.uA.value = vaN; vu.uD.value.set(vx, vy).multiplyScalar(1 / Math.max(1, sp)); }
    },
    dispose() { scene.remove(root); g.dispose(); mat.dispose(); layer?.remove(); },
  };
  ensure(); return self;
}
