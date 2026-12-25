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
import { ST, SU, F2D, reg, setStyle, setZone } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, IMPACT, KO } from './artkit.js';
import { BLUB_COLORS } from './blubs.js';

const N = 900, S = { gloed: 0, ster4: 1, ring: 2, gelei: 3, wolk: 4, ster: 5, snipper: 6, blad: 7, streep: 8, splinter: 9, klodder: 10, hart: 11, punt: 12, druppel: 13, rots: 14, splat: 15, oog: 16, biljet: 17, goud: 18 };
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
  const mat = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT }, vertexShader: `
attribute vec4 aP, aV, aS, aC, aK; uniform float uT; varying vec2 q; varying vec4 c; varying float k, sh, sd;
#if STIJL > 0
varying vec2 vO;
#endif
void main() {
  float t = uT - aP.w; k = t / aV.w; if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float dr = aK.z, e = dr > 0.001 ? (1.0 - exp(-dr * t)) / dr : t; vec3 p = aP.xyz + aV.xyz * e; p.y -= aK.y * t * t * 0.5; vec2 v = aV.xy * exp(-dr * t) - vec2(0.0, aK.y * t);
  if (aK.y > 0.01 && p.y < 0.08) { p.y = 0.08; v = vec2(1.0, 0.0); }
  sh = aK.x; sd = fract(aP.w * 7.13 + aS.z); float s = mix(aS.x, aS.y, 1.0 - (1.0 - k) * (1.0 - k)); vec2 o = position.xy; q = o;
  float a = aS.z + aS.w * t; vec2 z = vec2(s); if (aK.w > 0.0) { a = atan(v.y, v.x); z.x *= 1.0 + aK.w; }
  if (sh == 6.0 || sh == 7.0 || sh == 17.0) z.y *= 0.35 + 0.65 * abs(sin(t * 9.0 + aS.z)); if (sh == 10.0) z.y *= 0.42;
  o *= z; o = vec2(cos(a) * o.x - sin(a) * o.y, sin(a) * o.x + cos(a) * o.y); c = aC; gl_Position = projectionMatrix * viewMatrix * vec4(p.xy + o, p.z, 1.0);
#if STIJL > 0
  vO = p.xy + o;
#endif
}`, fragmentShader: `
varying vec2 q; varying vec4 c; varying float k, sh, sd;
${F2D}
#if STIJL == 1 || STIJL == 2
#define INKC(v) pow(uInk, vec3(2.2))
#else
#define INKC(v) (c.rgb * v)
#endif
float ang(vec2 p) { return atan(p.y, p.x); }
float ster(vec2 p, float n, float r) { float a = ang(p) + 1.5708, s = 3.14159 / n; a = abs(mod(a + s, 2.0 * s) - s); vec2 u = length(p) * vec2(cos(a), sin(a)), A = vec2(1.0, 0.0), B = r * vec2(cos(s), sin(s)), d = B - A; return (d.x * (u.y - A.y) - d.y * (u.x - A.x)) / length(d); }   // < 0 = binnen (na omkering)
void main() {
  float r = length(q), a = 0.0, f = 1.0 - k; vec3 x = c.rgb; float add = c.a;
#if STIJL > 0
  if (sh < 0.5) { a = step(0.0, ster(q * 1.25, 11.0, 0.62)); x = mix(x, vec3(1.0), step(0.10, ster(q * 1.25, 11.0, 0.62))); }
  else if (sh < 1.5) { vec2 u = abs(q) / max(0.05, sin(min(1.0, k * 1.02) * 3.1416)); a = step(sqrt(u.x) + sqrt(u.y), 1.0); }
  else if (sh < 2.5) { float w = mix(0.13, 0.02, k), d = abs(r - 0.95 + w); a = step(d, w); x = d > w * 0.62 ? INKC(0.2) : x; }
  else if (sh > 7.5 && sh < 8.5) { a = step(abs(q.y), min(1.0, 1.5 * f) * smoothstep(-1.0, 0.75, q.x) * smoothstep(1.0, 0.8, q.x)); }
  else
#endif
  if (sh < 0.5) { a = pow(max(0.0, 1.0 - r), 2.0) * f; }
  else if (sh < 1.5) { vec2 u = abs(q); a = (smoothstep(0.10, 0.0, u.x * u.y * 3.0) * smoothstep(1.0, 0.1, r) + pow(max(0.0, 1.0 - r * 1.6), 2.0)) * sin(min(1.0, k * 1.02) * 3.1416); x = mix(x, vec3(1.0), smoothstep(0.45, 0.0, r)); }
  else if (sh < 2.5) { float w = mix(0.17, 0.02, k); a = smoothstep(w, w * 0.4, abs(r - 0.96 + w)) * f * 0.95; }
  else if (sh > 17.5) { vec2 u = q * 1.05; float w = 0.86 - 0.28 * (u.y + 0.5), d = max(abs(u.x) - w, abs(u.y) - 0.52); a = step(d, 0.0) * step(0.05, f); x = d > -0.15 ? INKC(0.1) : u.y > 0.16 ? vec3(1.0, 0.93, 0.60) : u.y < -0.24 ? vec3(0.90, 0.55, 0.10) : abs(u.x + 0.34 + u.y * 0.3) < 0.09 ? vec3(1.0, 0.97, 0.82) : vec3(1.0, 0.76, 0.18); }   // goudstaafje
  else if (sh > 16.5) { vec2 u = vec2(q.x, q.y + 0.10 * sin(q.x * 3.2 + k * 26.0 + sd * 6.0)), b = abs(u) / vec2(0.98, 0.60); float d = max(b.x, b.y * (b.y > b.x ? 1.0 : 0.96)); a = step(max(abs(u.x) - 0.98, abs(u.y) - 0.60), 0.0) * step(0.05, f); x = max(abs(u.x) - 0.84, abs(u.y) - 0.46) > 0.0 ? INKC(0.1) : max(abs(u.x) - 0.74, abs(u.y) - 0.36) > 0.0 ? vec3(0.50, 0.87, 0.39) : c.rgb; if (length(u * vec2(1.0, 1.05)) < 0.38) x = u.y > 0.0 && length(u * vec2(1.0, 1.2)) < 0.27 ? vec3(1.0, 0.07, 0.05) : vec3(1.0, 0.88, 0.62); }   // wapperend biljet met paddenstoel
  else if (sh > 15.5) { a = step(r, 0.98) * step(0.02, f); x = r > 0.80 ? INKC(0.1) : length(q - vec2(0.28, -0.05)) < 0.36 ? INKC(0.1) : vec3(1.0); }
  else if (sh > 14.5) {   // grote klodder: grillig, inktrand, glansvlek; brokkelt af in plaats van te vervagen
    float an = ang(q), L = 0.62 + 0.17 * sin(an * 5.0 + sd * 40.0) + 0.11 * sin(an * 9.0 + sd * 23.0) + 0.09 * sin(an * 14.0 - sd * 31.0); float er = smoothstep(0.35, 1.0, k); L -= er * (0.35 + 0.35 * sin(q.x * 13.0 + sd * 9.0) * sin(q.y * 11.0 + sd * 5.0)) ; float hole = sin(q.x * 9.0 + sd * 20.0) * sin(q.y * 9.0 - sd * 14.0); a = smoothstep(L, L - 0.02, r) * step(hole, 1.05 - er * 1.3); x = r > L - 0.045 ? INKC(0.24) : mix(c.rgb * 0.74, c.rgb * 1.12, step(-0.10, q.y + q.x * 0.2 + 0.1 * sin(q.x * 9.0))); x = mix(x, vec3(1.0), step(length((q - vec2(-0.20, 0.26)) * vec2(1.0, 1.9)), 0.11)); }
  else if (sh > 13.5) { float an = ang(q) + sd * 6.0, L = 0.72 + 0.13 * cos(floor(an * 0.955 + 0.5) * 2.4 + sd * 9.0); float seg = abs(fract(an * 0.955 + 0.5) - 0.5); a = smoothstep(L, L - 0.06, r * (1.0 - 0.25 * seg)) * smoothstep(0.0, 0.12, f); x = c.rgb * (0.45 + 0.75 * step(0.05, q.y + q.x * 0.4) + 0.30 * step(0.42, q.y)); }
  else if (sh < 3.5 || sh > 12.5) { float d = r; if (sh > 12.5) { d = length(vec2(q.x < 0.0 ? q.x : q.x * 1.0, q.y * (1.0 + 1.6 * smoothstep(0.3, -1.0, q.x)))); } a = smoothstep(1.0, 0.93, d) * step(0.04, f); x = d > 0.87 && add < 0.05 ? INKC(0.30) : c.rgb * (q.y > -0.35 ? 1.08 : 0.80); x = mix(x, vec3(1.0), step(length(q - vec2(-0.30, 0.36)), 0.12)); add = 0.0; }
  else if (sh < 4.5) { float an = ang(q), L = (0.84 + 0.10 * sin(an * 5.0 + sd * 40.0) + 0.04 * sin(an * 8.0 - sd * 17.0)) * (1.0 - smoothstep(0.45, 1.0, k) * 0.9); a = smoothstep(L, L - 0.03, r); x = r > L - 0.09 ? INKC(0.22) : (q.y - q.x * 0.3 > 0.02 ? c.rgb * 1.12 : c.rgb * 0.72); }
  else if (sh < 5.5) { float d = ster(q * 1.05, 5.0, 0.48); a = smoothstep(-0.0, 0.05, d) * smoothstep(0.0, 0.15, f); x = mix(INKC(0.20), c.rgb * (0.85 + 0.35 * smoothstep(-0.6, 0.6, q.y)), smoothstep(0.08, 0.13, d)); x = mix(x, vec3(1.0, 1.0, 0.92), smoothstep(0.24, 0.12, length(q - vec2(-0.12, 0.18)))); }
  else if (sh < 6.5) { a = step(abs(q.x), 0.55) * step(abs(q.y), 0.9) * smoothstep(0.0, 0.25, f); }
  else if (sh < 7.5) { float w = 0.55 * (1.0 - q.x * q.x); a = smoothstep(w, w - 0.08, abs(q.y)) * smoothstep(0.0, 0.25, f); x *= 0.75 + 0.45 * step(0.0, q.y); }
  else if (sh < 8.5) { a = smoothstep(1.0, 0.0, abs(q.y)) * smoothstep(-1.0, 0.7, q.x) * smoothstep(1.0, 0.85, q.x) * f; }
  else if (sh < 9.5) { a = step(abs(q.y), 0.34 * (1.0 - q.x * q.x * 0.8)) * smoothstep(0.0, 0.2, f); x *= 0.72 + 0.5 * step(0.0, q.y); }
  else if (sh < 10.5) { float an = ang(q), L = 0.74 + 0.16 * sin(an * 6.0 + sd * 30.0) + 0.10 * sin(an * 4.0 + sd * 11.0); a = smoothstep(L, L - 0.08, r) * smoothstep(0.0, 0.4, f) * 0.9; x = c.rgb * 0.72 + 0.5 * c.rgb * smoothstep(L - 0.35, L, r) + 0.5 * smoothstep(0.22, 0.1, length(q - vec2(-0.25, 0.28))); }
  else if (sh < 11.5) { vec2 p = q * 1.15; p.y -= 0.12; float h = p.y - sqrt(abs(p.x)) * 0.62; a = smoothstep(0.92, 0.80, length(vec2(p.x, h * 1.15))) * smoothstep(0.0, 0.3, f); x = mix(c.rgb, vec3(1.0), smoothstep(0.25, 0.1, length(q - vec2(-0.35, 0.35)))); }
  else { float d = ster(q, 9.0, 0.58), e = smoothstep(0.0, 0.03, d); a = e * smoothstep(0.0, 0.18, f); x = mix(c.rgb, mix(vec3(1.0, 0.93, 0.45), vec3(1.0), smoothstep(0.55, 0.15, r)), smoothstep(0.10, 0.16, d)); }
#if STIJL > 0
  a = smoothstep(0.35, 0.65, a); if (a < 0.02) discard; vec3 v = pow(clamp(x, 0.0, 1.0), vec3(0.4545));
#if STIJL == 1
  if ((sh > 2.5 && sh < 4.5) || (sh > 9.5 && sh < 15.5)) if (dot(v, vec3(1.0)) > 0.75) v = mix(v, v * vec3(0.62, 0.42, 0.70), raster(vO, clamp(0.15 - q.y * 0.75, 0.0, 0.66)));
#elif STIJL == 2
  v = ramp(v, 0.0);
#endif
  gl_FragColor = vec4(v * a, a); return;
#endif
  if (a < 0.004) discard; gl_FragColor = vec4(pow(clamp(x, 0.0, 1.0), vec3(0.4545)) * a * (1.0 - 0.12 * add), a * (1.0 - add));   // zelf naar sRGB, voorvermenigvuldigd
}` }));
  const pts = new THREE.Mesh(g, mat); pts.frustumCulled = false; pts.renderOrder = 8; root.add(pts);
  // ---- grondvlakken: schokgolfring, barst met gloed, krater (plat op de grond) ----
  const DN = 14, dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.instanceCount = DN; const dA = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4).fill(-99), 4), dB = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4), 4); dA.setUsage(THREE.DynamicDrawUsage); dB.setUsage(THREE.DynamicDrawUsage); dg.setAttribute('dA', dA); dg.setAttribute('dB', dB); let dh = 0;
  const dm = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT }, vertexShader: `attribute vec4 dA, dB; uniform float uT; varying vec2 q; varying float k, m, sd; void main(){ k = (uT - dA.z) / dB.x; m = dB.y; sd = dA.w; if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } q = position.xz; float s = dA.y * (m < 0.5 ? 0.18 + 0.82 * (1.0 - pow(1.0 - k, 2.6)) : min(1.0, 0.55 + k * dB.x * 9.0)); gl_Position = projectionMatrix * viewMatrix * vec4(dA.x + position.x * s, 0.05 + m * 0.01, position.z * s * 0.80 + 0.2, 1.0); }`, fragmentShader: `varying vec2 q; varying float k, m, sd; uniform vec3 uInk; void main(){ float r = length(q), an = atan(q.y, q.x); if (r > 1.0) discard;
#if STIJL > 0
  if (m < 0.5) { float w = mix(0.40, 0.03, k), t = 0.012 + 0.03 * (1.0 - k), a = step(1.0 - w, r), e = max(step(1.0 - t * 1.6, r), step(r, 1.0 - w + t)); gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.80), uInk, e) * a, a); return; }
#endif
  if (m < 0.5) { float w = mix(0.34, 0.07, k), e = smoothstep(1.0, 0.97, r) * smoothstep(1.0 - w, 1.0, r); float a = e * (1.0 - k) * (1.0 - k * 0.3); gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.35), vec3(1.0, 0.97, 0.88), e) * a * 1.25, a * 0.35); return; }
  float s = floor((an / 6.2831 + 0.5) * 9.0 + sd), f = fract((an / 6.2831 + 0.5) * 9.0 + sd) - 0.5; float h = fract(sin(s * 41.3 + sd * 7.0) * 917.3); f += 0.20 * sin(r * 11.0 + h * 9.0) * r; float len = 0.55 + 0.45 * h, wd = 0.26 * (1.0 - r / len) / (0.35 + r * 2.2); float cr = r < len ? smoothstep(wd, wd * 0.35, abs(f)) : 0.0; float ri = smoothstep(0.035, 0.0, abs(r - 0.42 - 0.05 * sin(an * 7.0 + sd))) * step(0.35, fract(an * 1.4 + sd)); cr = max(cr, ri * 0.8);
  float pit = smoothstep(0.46, 0.10, r), al = max(cr * 0.92, pit * 0.55) * smoothstep(1.0, 0.7, k); float hot = cr * exp(-k * 7.0) * smoothstep(0.95, 0.2, r); 
#if STIJL > 0
  { float b = step(0.5, cr), v = step(k, 0.85), h2 = b * step(r, 0.8 * exp(-k * 5.0)), z = max(b, step(r, 0.24)) * v; gl_FragColor = vec4(mix(uInk, vec3(1.0, 0.72, 0.22), h2) * z, z); return; }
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
  const cloud = (x, y, n, p, col, up = 1) => { for (let i = 0; i < n; i++) { rs(); const s = i % 2 ? 1 : -1, q = R(0.3, 1); P.vx = s * q * 17 * p; P.vy = R(0.6, 5) * p * up; P.drag = 6.5; P.life = R(0.26, 0.52); P.s0 = 0.22 * p; P.s1 = R(0.55, 1.1) * p; P.rot = R(0, 6); P.rv = R(-3, 3); P.z = R(-1.2, 1.6); put(S.wolk, x + s * 0.3, y + 0.15, col); } };
  const puin = (x, y, n, p, vx = 0) => { for (let i = 0; i < n; i++) { rs(); const a = R(0.25, PI - 0.25), q = R(9, 22) * p; P.vx = Math.cos(a) * q + vx; P.vy = Math.sin(a) * q; P.g = 58; P.life = R(0.45, 0.85); P.s0 = P.s1 = R(0.10, 0.34) * Math.min(1.5, p); P.rot = R(0, 6); P.rv = R(-22, 22); P.z = R(-0.8, 2.2); put(S.rots, x + R(-0.4, 0.4), y, [0x8a76c8, 0xa892e6, 0x6a56a4][i % 3]); } };
  const straal = (x, y, n, p, col) => { for (let i = 0; i < n; i++) { rs(); const a = R(0.05, PI - 0.05), q = R(22, 44) * p; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.drag = 9; P.life = R(0.12, 0.24); P.s0 = 0.085; P.s1 = 0.02; P.st = 11; P.add = 1; P.z = 1.2; put(S.streep, x + Math.cos(a) * 0.6, y + Math.sin(a) * 0.6, col); } };
  const flits1 = (x, y, r, col, life = 0.09) => { rs(); P.s0 = r; P.s1 = r * 0.5; P.life = life; P.add = 1; P.z = 1.3; put(S.gloed, x, y, col); };
  let rang = 0; const GOUD = [0, 0, 0, 0.25, 0.45, 0.65];
  const coins = (x, y, n, p) => { n = Math.round(n * (1 + 0.16 * rang)); for (let i = 0; i < n; i++) { rs(); const a = R(0.25, PI - 0.25); P.vx = Math.cos(a) * R(5, 13) * p; P.vy = Math.sin(a) * R(12, 21) * p; P.g = 34; P.drag = 1.1; P.life = R(0.6, 1.0); P.s0 = R(0.36, 0.46); P.s1 = 0.33; P.rot = R(-0.6, 0.6); P.rv = R(-5, 5); P.z = R(0.4, 1.8); put(rnd() < GOUD[rang] ? S.goud : S.biljet, x, y, 0x3fbf62); } };      // geld = wapperende biljetten
  const ring = (x, y, r, life, col, add = 1, z = 0.8) => { rs(); P.s0 = r * 0.2; P.s1 = r; P.life = life; P.add = add; P.z = z; put(S.ring, x, y, col); };
  const kleur = (c, d) => (typeof c === 'string' ? BLUB_COLORS[c] ?? d : c ?? d);
  // drukte-rem: volgen er veel effecten vlak op elkaar, dan krijgt elk er minder deeltjes
  let druk = 0, kalm = 1;
  const SCHOK = {}, B = {
    stof(x, y, o, p) { cloud(x, y, Math.round((o.n || 7) * Math.min(1.6, p + 0.3)), 0.75 * p, typeof o.color === 'number' ? o.color : 0x8a84a4, 0.6); puin(x, y + 0.1, Math.round(3 + 4 * p), 0.55 * p); if (p > 0.9) plak(x, 2.2 * p, 0.24, 0); },
    brok(x, y, o, p) {   // ronde brokken vlees die naar achteren van de rollende bal af tuimelen
      const n = o.n || 6, C = o.kleuren || [0xffe3c2, 0xffcf9e, 0xf7b98a]; for (let i = 0; i < n; i++) { rs(); const a = R(0.55, PI + 0.5), q = R(5, 17) * p; P.vx = Math.cos(a) * q + (o.vx || 0) * 0.45; P.vy = Math.sin(a) * q + 3; P.g = 40; P.life = R(0.5, 0.95); P.s0 = R(0.26, 0.72) * Math.min(1.3, 0.6 + 0.5 * p); P.s1 = P.s0 * 0.9; P.rot = R(0, 6); P.rv = R(-14, 14); P.z = R(-0.6, 2.2); put(S.rots, x + R(-0.5, 0.9), y + R(-0.9, 1.1), C[i % C.length]); }
    },
    klets(x, y, o, p) {   // klodder in de kleur van het geraakte poppetje, straal omhoog achter de vlieger aan, lage stofpluimen
      const c = kleur(o.color, 0x25e6d2), gy = Math.max(0.3, y - 0.3); rs(); P.s0 = 1.1 * p; P.s1 = 2.1 * p; P.life = 0.32; P.z = -1.6; P.rot = R(0, 6); put(S.splat, x, gy + 0.6 * p, c);
      const n = Math.max(3, Math.round((o.n || 9) * Math.min(1.2, 0.5 + p * 0.6) * kalm)); for (let i = 0; i < n; i++) { rs(); const a = R(0.3, PI - 0.3), q = R(9, 24) * Math.sqrt(p); P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.g = 58; P.life = R(0.4, 0.75); P.s0 = R(0.14, 0.46) * p; P.s1 = P.s0 * 0.75; P.st = 0.7; P.z = R(-0.5, 1.8); put(i % 3 ? S.druppel : S.gelei, x, gy, c); }
      if (kalm > 0.55) for (let i = 0; i < 5; i++) { rs(); const h = i / 4; P.vx = R(-0.8, 0.8); P.vy = lerp(12, 40, h) * Math.sqrt(p); P.g = 62; P.life = R(0.42, 0.62); P.s0 = lerp(0.62, 0.26, h) * p; P.s1 = P.s0 * 0.45; P.st = 1.5; P.z = 0.2; P.add = 0.1; put(S.druppel, x + R(-0.12, 0.12), gy, c); }
      if (kalm > 0.8) cloud(x, 0.05, 2, 0.5 * p, 0x7d7796, 0.5);
    },
    // uit elkaar gespat: klodders, sliertjes, twee losse ogen en een plas die blijft liggen. o.muur = tegen de wand
    spetter(x, y, o, p) {
      const c = kleur(o.color, 0x25e6d2), m = o.muur, gy = Math.max(0.25, y); rs(); P.s0 = 1.0 * p; P.s1 = (m ? 2.3 : 1.9) * p; P.life = m ? 1.3 : 0.24; P.z = m ? 1.5 : 0.9; P.rot = R(0, 6); put(S.splat, m ? x + 0.9 : x, m ? gy + 0.5 : gy, c);
      if (!m) { rs(); P.s0 = 1.0 * p; P.s1 = 1.7 * p; P.life = 1.5; P.z = -0.3; P.rot = 0; put(S.klodder, x, 0.12, c); }
      const n = Math.max(m ? 3 : 5, Math.round((m ? 7 : 11) * p * kalm)); for (let i = 0; i < n; i++) { rs(); const a = m ? R(PI * 0.55, PI * 1.05) : lerp(0.25, PI - 0.25, (i + rnd()) / n), q = R(10, 23); P.vx = Math.cos(a) * q + (m ? 0 : (o.vx || 0) * 0.55); P.vy = Math.sin(a) * q + 3; P.g = 52; P.life = R(0.45, 0.8); P.s0 = R(0.22, 0.50) * p; P.s1 = P.s0 * 0.7; P.st = i % 3 ? 0.55 : 0; P.z = R(0.2, 1.8); put(i % 3 ? S.druppel : S.gelei, x + R(-0.3, 0.3), gy, c); }
      // de straal die achter de vlieger aan omhoog schiet: hoog en smal, zo lees je de stuiter in één blik
      if (!m && kalm > 0.35) for (let i = 0; i < 4; i++) { rs(); const h = i / 3; P.vx = (o.vx || 0) * (0.18 + 0.2 * h); P.vy = lerp(9, 30, h) * Math.sqrt(p); P.g = 58; P.life = R(0.28, 0.42); P.s0 = lerp(0.62, 0.26, h) * p; P.s1 = P.s0 * 0.4; P.st = 1.7; P.z = 0.3; put(S.druppel, x, gy, c); }
      if (kalm > (m ? 0.6 : 0.3) && rnd() < 0.3) for (const s of [-1, 1]) { rs(); P.vx = s * R(3, 7) + (m ? -6 : (o.vx || 0) * 0.6); P.vy = R(15, 22); P.g = 50; P.life = 0.8; P.s0 = 0.36 * p; P.s1 = 0.28 * p; P.rv = R(-14, 14); P.z = 2; put(S.oog, x + s * 0.2, gy + 0.4, 0xffffff); }
    },
    munten(x, y, o, p) { coins(x, y, Math.max(1, Math.round((o.n || 6) * kalm)), p); },
    sterren(x, y, o, p) { for (let i = 0; i < (o.n || 8); i++) { rs(); const a = i / (o.n || 8) * TAU + R(0, 0.4); P.vx = Math.cos(a) * 14 * p; P.vy = Math.sin(a) * 14 * p; P.drag = 6; P.life = R(0.25, 0.45); P.s0 = 0.5 * p; P.s1 = 0.15; P.add = 1; P.z = 1.4; put(S.ster4, x, y, o.color ?? 0xfff0a0); } },
    wolkje(x, y, o, p) { for (let i = 0; i < 7; i++) { rs(); const a = R(PI + 0.2, TAU - 0.2); P.vx = Math.cos(a) * 11 * p; P.vy = Math.sin(a) * 5 * p; P.drag = 5; P.life = R(0.3, 0.55); P.s0 = 0.5 * p; P.s1 = 0.95 * p; P.rot = R(0, 6); P.z = R(-1, 1); put(S.wolk, x + R(-1.6, 1.6), y, 0xf0eaff); } ring(x, y, 3 * p, 0.2, 0xffffff); },
    ring(x, y, o, p) { ring(x, y, 3 * p, 0.22, o.color ?? 0xffffff); },
    vonken(x, y, o, p) { for (let i = 0; i < (o.n || 10); i++) { rs(); const a = R(0, TAU), q = R(10, 26) * p; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.g = 40; P.drag = 1.5; P.life = R(0.25, 0.55); P.s0 = 0.10; P.s1 = 0.04; P.st = 3; P.add = 1; put(S.streep, x, y, o.color ?? 0xffb04a); } },
    knal(x, y, o, p) {
      flits1(x, y, 4.6 * p, 0xffe2b0, 0.10); rs(); P.s0 = 1.6 * p; P.s1 = 3.2 * p; P.life = 0.13; P.z = 1.2; P.rot = R(0, 1); put(S.punt, x, y, 0xff5a1e); ring(x, y, 5.5 * p, 0.22, 0xffd090); straal(x, y, 14, 1.2 * p, 0xffc060);
      for (let i = 0; i < 9; i++) { rs(); const a = i / 9 * TAU + R(0, 0.4), q = R(8, 22) * p; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q + 2; P.drag = 7; P.life = R(0.32, 0.7); P.s0 = 0.5 * p; P.s1 = R(0.9, 1.6) * p; P.rot = R(0, 6); P.rv = R(-3, 3); P.z = R(-1, 0.8); put(S.wolk, x, y, [0x2c2048, 0xff6a22, 0x4a3560, 0xffae3a][i % 4]); } puin(x, y, 7, 1.1 * p); B.vonken(x, y, { n: 9, color: 0xffb850 }, 1.7 * p); if (y < 3) { plak(x, 6 * p, 0.30, 0); plak(x, 3.4 * p, 1.6, 1); IMPACT.x = x; IMPACT.p = p; IMPACT.n++; }
    },
    vuurwerk(x, y, o, p) { for (let b = 0; b < (o.n || 4); b++) { const bx = x + R(-7, 7), by = y + R(1, 6), c = o.color ?? FEEST[(rnd() * 6) | 0], d = b * 0.17; rs(); P.delay = d; P.s0 = 1; P.s1 = 3.5; P.life = 0.35; P.add = 1; P.z = -2; put(S.gloed, bx, by, c); for (let i = 0; i < 20; i++) { rs(); const a = i / 20 * TAU, q = (i % 2 ? 9 : 5.5) * p; P.delay = d; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.drag = 2.6; P.g = 3.5; P.life = R(0.8, 1.2); P.s0 = 0.34; P.s1 = 0.10; P.st = 0.6; P.add = 1; P.z = -2; put(i % 2 ? S.gloed : S.ster4, bx, by, i % 2 ? c : 0xffffff); } } },
    confetti(x, y, o, p) { for (let i = 0; i < (o.n || 26); i++) { rs(); const a = R(0.3, PI - 0.3), q = R(6, 15) * p; P.vx = Math.cos(a) * q; P.vy = Math.sin(a) * q; P.g = 9; P.drag = 1.7; P.life = R(1.0, 1.8); P.s0 = P.s1 = R(0.12, 0.2); P.rot = R(0, 6); P.rv = R(-8, 8); P.z = R(-1, 2); put(S.snipper, x, y, FEEST[i % 6]); } },
    voltreffer(x, y, o, p) { flits1(x, y, 5 * p, 0xfff0c0, 0.11); rs(); P.s0 = 2.0; P.s1 = 3.8 * p; P.life = 0.16; P.z = 1.6; put(S.punt, x, y, 0xff2f5f); ring(x, y, 7 * p, 0.24, 0xffe0a0); straal(x, y, 20, 1.5 * p, 0xffe080); coins(x, y, 14, 1.35 * p); puin(x, 0.2, 8, p); plak(x, 7 * p, 0.32, 0); },
    duikklap(x, y, o, p) {   // DASH-klap
      const q = Math.min(p, 2.4); flits1(x, 0.4, 3.2 * q, 0xffdca0, 0.09); plak(x, 3.4 * q, 0.22, 0); if (o !== SCHOK) plak(x, 2.1 + 1.4 * q, 1.9, 1); cloud(x, 0.05, Math.round(4 + 3 * q), 0.85 * Math.sqrt(q), 0x8a84a4, 0.6); if (o.color !== undefined) B.klets(x, 0.4, o, 1.1 * q); puin(x, 0.15, Math.round(4 + 5 * q), 0.9 * q); straal(x, 0.3, Math.round(4 + 3 * q), 1.0 * q, 0xffd890);
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { rs(); P.vx = s * R(26, 46) * q; P.vy = R(0.2, 2); P.drag = 7; P.life = 0.2; P.s0 = 0.14; P.s1 = 0.03; P.st = 9; P.add = 1; P.z = 1; put(S.streep, x + s, R(0.15, 0.6), 0xffe8c0); } IMPACT.x = x; IMPACT.p = q; IMPACT.n++;
    },
    schok(x, y, o, p) { B.duikklap(x, y, SCHOK, p); },
    dash(x, y, o, p) { ring(x, y, 2.6 * p, 0.14, 0xbfe8ff); for (let i = 0; i < 6; i++) { rs(); P.vy = -R(20, 50); P.life = 0.14; P.s0 = 0.07; P.s1 = 0.02; P.st = 12; P.add = 1; P.z = i % 2 ? 1 : -1; put(S.streep, x + R(-0.8, 0.8), y + R(0.5, 2.5), 0xbfe8ff); } },
    lading(x, y, o, p) { for (let i = 0; i < 7; i++) { rs(); const a = i / 7 * TAU; P.vx = Math.cos(a) * 9; P.vy = Math.sin(a) * 9; P.drag = 6; P.life = 0.26; P.s0 = 0.08; P.s1 = 0.02; P.st = 5; P.add = 1; P.z = 1.5; put(S.streep, x, y, 0x5fe0ff); } ring(x, y, 1.6 * p, 0.2, 0x5fe0ff); },
    poort(x, y, o, p) {   // Knoestwal: splinters, blad en stof
      for (let i = 0; i < (o.n || 34); i++) { rs(); const a = R(-1.2, 1.2), q = R(12, 34) * p; P.vx = Math.cos(a) * q * (i % 4 ? 1 : -0.7); P.vy = Math.sin(a) * q + 3; P.g = 46; P.drag = 0.8; P.life = R(0.5, 1.0); P.s0 = P.s1 = R(0.18, 0.6); P.rot = R(0, 6); P.rv = R(-12, 12); P.z = R(0, 4); put(i % 3 === 2 ? S.blad : S.splinter, x + R(-1, 1), y + R(-1.6, 1.6), i % 3 === 2 ? 0x5fd890 : [0xffb872, 0xc8764a][i % 2]); } cloud(x, y, 9, 1.6 * p, 0x9a7a70); ring(x, y, 6 * p, 0.24, 0xffc070); straal(x, y, 12, 1.3 * p, 0xffc070); flits1(x, y, 4 * p, 0xffd090);
    },
    brokken(x, y, o, p) {   // grote stukken hout tollen de kamer in
      for (let i = 0; i < 14; i++) { rs(); const a = R(-0.9, 1.1), q = R(16, 46); P.vx = Math.cos(a) * q + 12; P.vy = Math.sin(a) * q + 6; P.g = 52; P.drag = 0.5; P.life = R(0.7, 1.25); P.s0 = P.s1 = R(0.55, 1.35); P.rot = R(0, 6); P.rv = R(-14, 14); P.z = i % 3 ? R(-2.4, -0.8) : R(1.5, 3); if (i % 3 === 0) P.vy -= 16; put(i % 4 ? S.splinter : S.rots, x + R(-1, 1.5), y + R(-2.5, 3), [0xffb872, 0xc8764a, 0x8a4a30][i % 3]); } ring(x, y, 11, 0.3, 0xfff0c0);
    },
    plop(x, y, o, p) { ring(x, y, 2.6 * p, 0.3, 0xbff4ff); for (let i = 0; i < 12; i++) { rs(); const a = i / 12 * TAU; P.vx = Math.cos(a) * 8 * p; P.vy = Math.sin(a) * 8 * p; P.g = 16; P.drag = 2; P.life = 0.5; P.s0 = 0.18; P.s1 = 0.08; P.st = 0.6; put(S.druppel, x + Math.cos(a) * 1.4 * p, y + Math.sin(a) * 1.4 * p, i % 2 ? 0x9af0ff : 0xffb0ec); } },
    hartjes(x, y, o, p) { for (let i = 0; i < (o.n || 7); i++) { rs(); P.vx = R(-2, 2); P.vy = R(2, 5); P.drag = 1; P.life = R(0.8, 1.3); P.s0 = 0.12; P.s1 = R(0.25, 0.42) * p; P.rot = R(-0.4, 0.4); P.z = 1.8; P.delay = i * 0.06; put(S.hart, x + R(-0.7, 0.7), y, 0xff5f9a); } },
    bladeren(x, y, o, p) { for (let i = 0; i < (o.n || 9); i++) { rs(); P.vx = R(-6, 6) * p; P.vy = R(2, 8) * p; P.g = 7; P.drag = 1.6; P.life = R(0.9, 1.5); P.s0 = P.s1 = R(0.18, 0.3); P.rot = R(0, 6); P.rv = R(-6, 6); P.z = R(0, 2); put(S.blad, x, y, i % 2 ? 0x5fd890 : 0x3fd0c0); } },
    zweet(x, y) { for (let i = 0; i < 3; i++) { rs(); P.vx = R(-3, 3); P.vy = R(3, 5); P.g = 14; P.life = 0.5; P.s0 = P.s1 = 0.12; P.st = 0.4; P.z = 1.5; put(S.druppel, x, y, 0x9adfff); } },
  };
  // ---- linten (regenboog, vuur) ----
  class Ribbon {
    constructor(mode, w, M) {
      this.M = M; this.w = w; this.n = 0; this.on = false; this.fade = 0; this.px = new Float32Array(M); this.py = new Float32Array(M); this.g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(M * 6), 3); this.uv = new THREE.BufferAttribute(new Float32Array(M * 4), 2); this.pos.setUsage(THREE.DynamicDrawUsage); this.uv.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute('position', this.pos); this.g.setAttribute('uv', this.uv); const I = []; for (let i = 0; i < M - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); this.g.setIndex(I);
      this.u = { uT, uA: { value: 0 } }; this.m = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.u, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: mode === 'regenboog' ? `varying vec2 u; uniform float uT, uA; uniform vec3 uInk;
void main(){
#if STIJL > 0
  { float y = u.y + 0.035 * sin(u.x * 14.0 - uT * 16.0) * u.x, b = floor(clamp((y - 0.06) / 0.88, 0.0, 0.999) * 5.0), e = 0.86 + 0.10 * sin(b * 2.4 + floor(uT * 12.0) * 1.7); vec3 c = b < 0.5 ? vec3(0.54, 0.30, 0.98) : b < 1.5 ? vec3(0.16, 0.80, 0.90) : b < 2.5 ? vec3(0.62, 0.92, 0.24) : b < 3.5 ? vec3(1.0, 0.80, 0.18) : vec3(1.0, 0.30, 0.42); float l = max(step(y, 0.06) + step(0.94, y), step(e - 0.025, u.x)); float a = step(u.x, e) * step(0.3, uA) * step(0.0, y) * step(y, 1.0); gl_FragColor = vec4(mix(c, uInk, min(1.0, l)) * a, a); return; }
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
  const vl = new THREE.Mesh(vg, reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: vu, vertexShader: `attribute vec3 aL; uniform float uT, uA; uniform vec2 uD; varying vec2 q; varying float a; void main(){ float t = fract(aL.x - uT * (3.2 + 2.6 * aL.z)); float asp = projectionMatrix[1][1] / projectionMatrix[0][0]; vec2 d = normalize(uD), n = vec2(-d.y, d.x), c = d * (t * 2.0 - 1.0) * (asp + 0.7) + n * aL.y * (1.0 + 0.4 * abs(d.y)); vec2 p = c + d * position.x * (0.20 + 0.50 * uA) * (0.6 + aL.z) + n * position.y * 0.0065; q = position.xy; a = uA * (0.35 + 0.55 * aL.z); gl_Position = vec4(p.x / asp, p.y, 0.0, 1.0); }`, fragmentShader: 'varying vec2 q; varying float a; void main(){ \n#if STIJL > 0\n gl_FragColor = vec4(vec3(0.95, 0.93, 0.85) * step(abs(q.y), 0.5 + 0.5 * q.x) * step(0.25, a) * 0.8, 1.0);\n#else\n gl_FragColor = vec4(vec3(0.75, 0.90, 1.0) * a * (1.0 - abs(q.y)) * smoothstep(-1.0, 0.6, q.x) * smoothstep(1.0, 0.9, q.x), 1.0);\n#endif\n }' }))); vl.frustumCulled = false; vl.renderOrder = 10; vl.visible = false; root.add(vl);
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
    set geld(n) { rang = n; },
    burst(name, x, y, o) { const f = B[name]; if (!f) { console.warn('fx.burst: onbekend', name); return; } o = o || D; kalm = 1 / (1 + druk * 0.35); druk += name === 'spetter' || name === 'munten' ? 1 : 0.5; DZ = o.diep || 0; f(x, y, o, o.power || 1); DZ = 0; },
    /** dichte rookpluim van (x0, y0) naar (x, y): blijft in de lucht hangen en waaiert uit. p = dikte, heet = gloeit bij de pijp */
    pluim(x0, y0, x, y, p = 1, heet = 0, mee = 0) { const d = Math.hypot(x - x0, y - y0), n = Math.min(4, Math.max(1, Math.ceil(d / 1.6))); for (let i = 0; i < n; i++) { const u = (i + rnd()) / n, gl = heet && rnd() < 0.35 * heet; rs(); P.vx = mee + R(-3, 1.5); P.vy = R(0.1, 1.8); P.life = gl ? R(0.16, 0.28) : R(0.75, 1.25); P.s0 = 0.34 * p; P.s1 = gl ? 0.2 : R(0.85, 1.35) * p; P.rot = R(0, 6); P.rv = R(-1.4, 1.4); P.z = -0.6; put(S.wolk, lerp(x0, x, u) + R(-0.15, 0.15), lerp(y0, y, u) + R(-0.2, 0.2) * p, gl ? 0xffa13a : [0xd9d2ea, 0xb9b0d2, 0x9a90ba][(rnd() * 3) | 0]); } },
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
        acc -= 0.028; if (tr.snelheid && sp > 8 && (k & 1)) { rs(); P.vx = vx * 0.12; P.vy = vy * 0.12; P.life = 0.22; P.s0 = 0.07; P.s1 = 0.02; P.st = 10 + sp * 0.5; P.add = 1; P.z = -0.9; const o = R(-1.0, 1.0), b = 1.5 + R(0, 1.2); P.s0 = R(0.03, 0.07); put(S.streep, x - vy / sp * o - vx / sp * b, y + vx / sp * o - vy / sp * b, 0xbfe4ff); }
        if (tr.glinster || rib.regenboog.on) { rs(); P.vx = R(-1, 1); P.vy = R(-1, 1); P.life = R(0.4, 0.9); P.s0 = R(0.25, 0.5); P.s1 = 0.1; P.add = 1; P.z = 0.8; put(S.ster4, x + R(-0.8, 0.4), y + R(-0.9, 0.9), rib.regenboog.on ? FEEST[(rnd() * 6) | 0] : 0xffe9a0); }
        if (rib.vuur.on) { rs(); P.vx = vx * 0.25 + R(-1.5, 1.5); P.vy = R(0.5, 3); P.life = R(0.35, 0.8); P.s0 = R(0.12, 0.26); P.s1 = 0.04; P.add = 1; P.z = R(-1, 1); put(S.gloed, x + R(-0.7, 0.2), y + R(-0.7, 0.7), rnd() < 0.5 ? 0xff7a2e : 0xffd060); }
        if (tr.rook) { rs(); P.vx = vx * 0.1 + R(-0.6, 0.6); P.vy = R(0.2, 1.2); P.drag = 1; P.life = R(0.5, 0.9); P.s0 = 0.22; P.s1 = R(0.55, 0.9); P.rot = R(0, 6); P.z = -0.6; put(S.wolk, x - 0.3, y + R(-0.2, 0.2), 0xcdbcf4); }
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
