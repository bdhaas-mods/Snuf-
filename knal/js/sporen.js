// sporen.js — de sporenmuur van de Grote Nies: vier lagen stofwolk die achter iedereen aan rollen, en wat ze met je hoofd doen.
//   maakMuur(scene).sync(front | null, camera, held, t)     één vlak over het beeld; tekent alleen het stuk links van het front
//   maakKolder(renderer, scene)  .zet(laag, slaap) .stap(dt)     laag 1 kleuren verschuiven, 3 = alles golft en dubbelt, slaap = oogleden dicht. Vloeiend, nooit flitsend.
import * as THREE from 'three';
import { MUUR } from './balance.js';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
const VOOR = 24;      // zoveel meter vóór het front zweven al losse sporen
export function maakMuur(scene) {
  const u = { uC: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2(10, 5) }, uW: { value: 0 }, uX: { value: -1 }, uT: { value: 0 }, uH: { value: new THREE.Vector2() } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: u,
    vertexShader: 'uniform float uX; varying vec2 q; void main(){ q = vec2(mix(-1.0, uX, position.x), position.y * 2.0); gl_Position = vec4(q, 0.0, 1.0); }',
    fragmentShader: `precision highp float; varying vec2 q; uniform vec2 uC, uS, uH; uniform float uW, uT;
float h1(float n){ return fract(sin(n * 91.345) * 4375.85); } float h2(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.85); }
// afstand tot een laag: een vlak met bolle wolkkoppen langs de voorkant en de bovenkant
vec2 laag(vec2 p, float i){
  float fx = uW - (i < 0.5 ? 0.0 : ${MUUR.EERST.toFixed(1)} + (i - 1.0) * ${MUUR.LAAG.toFixed(1)}), top = ${MUUR.TOP.toFixed(1)} - i * 2.6, R = 2.5 + 0.35 * i, d = max(p.x - fx + R, p.y - top + R), l = 0.0;
  float dy = 2.7 + 0.3 * i, dr = uT * (0.55 - 0.12 * i), r0 = floor((p.y - dr) / dy);
  for (float j = -1.0; j < 1.5; j++) { float k = r0 + j, y = (k + 0.5) * dy + dr, R1 = R * (0.72 + 0.5 * h1(k + i * 17.0)); if (y > top) continue; vec2 v = p - vec2(fx - R + 0.55 * sin(uT * 1.1 + k * 2.1 + i), y); float e = length(v) - R1; if (e < d) { d = e; l = (v.y - v.x * 0.6) / R1; } }
  float dx = 3.2, c0 = floor((p.x - uW) / dx);
  for (float j = -1.0; j < 1.5; j++) { float k = c0 + j, x = (k + 0.5) * dx + uW, R1 = R * (0.75 + 0.45 * h1(k * 3.0 + i * 11.0)); if (x > fx - R) continue; vec2 v = p - vec2(x, top - R + 0.4 * sin(uT * 0.9 + k * 1.7)); float e = length(v) - R1; if (e < d) { d = e; l = (v.y - v.x * 0.6) / R1; } }
  return vec2(d, l);
}
void main(){
  vec2 p = uC + q * uS; float lw = uS.y * 0.0125, ver = smoothstep(1.7, 4.4, length(p - uH - vec2(0.0, 0.9))); vec3 c = vec3(0.0); float a = 0.0;
  for (float i = 0.0; i < 3.5; i++) {
    vec2 s = laag(p, i); if (s.x > lw) continue;
    vec3 k = i < 0.5 ? vec3(0.93, 0.96, 0.58) : i < 1.5 ? vec3(0.56, 0.86, 0.42) : i < 2.5 ? vec3(0.72, 0.36, 0.88) : vec3(0.23, 0.08, 0.40);
    k = mix(k, k * vec3(0.72, 0.66, 0.92), step(0.05, -s.y) * step(-1.6, s.x)); k = mix(k, min(k * 1.22 + 0.07, 1.0), step(0.62, s.y) * step(-1.3, s.x));
    float al = i < 0.5 ? 0.62 : i < 1.5 ? 0.62 : i < 2.5 ? 0.70 : 0.95; al *= mix(i < 2.5 ? 0.16 : 0.70, 1.0, ver);
    if (s.x > -lw) { k = vec3(0.10, 0.04, 0.22); al = mix(0.35, 0.95, ver); }
    c = mix(c, k, al); a = a + (1.0 - a) * al;
  }
  // voorbode: losse kleine wolkjes drijven voor laag 1 en laag 2 uit; hoe dichter bij de wolk, hoe meer en hoe groter
  for (float n = 0.0; n < 1.5; n++) { float fx = uW - n * ${MUUR.EERST.toFixed(1)}, L = n < 0.5 ? 22.0 : 34.0, u = (p.x - fx) / L; if (u < -0.05 || u > 1.0 || p.y > ${MUUR.TOP.toFixed(1)}) continue;
    vec2 g = vec2((p.x - fx) / 4.6, p.y / 4.0 - uT * 0.05), ce = floor(g), f = (fract(g) - 0.5) * vec2(4.6, 4.0); float r = h2(ce + n * 13.0 + 2.0), w = ((ce.x + 0.5) * 4.6) / L; if (r > 0.80 - 0.62 * w) continue;
    vec2 o = vec2(h2(ce + 4.1), h2(ce + 9.3)) * 1.1 - 0.55; o.y += 0.25 * sin(uT * 1.3 + r * 20.0); float R = (0.55 + 0.5 * h2(ce + 6.6)) * (1.15 - 0.6 * w); vec2 v = f - o; float e = min(length(v) - R * 0.78, min(length(v - vec2(R * 0.72, -R * 0.12)) - R * 0.52, length(v + vec2(R * 0.72, R * 0.16)) - R * 0.55)); if (e > 0.13) continue;
    vec3 k = n < 0.5 ? vec3(0.93, 0.96, 0.58) : vec3(0.56, 0.86, 0.42); k = v.y - v.x * 0.5 > R * 0.25 ? min(k * 1.15 + 0.05, 1.0) : k; float al = e > 0.0 ? 0.92 : 0.86; if (e > 0.0) k = vec3(0.10, 0.04, 0.22); al *= mix(0.35, 1.0, ver); c = mix(c, k, al); a = a + (1.0 - a) * al; }
  // losse sporen: zweven traag omhoog, ook een stukje vóór de wolk uit
  for (float n = 0.0; n < 1.5; n++) { vec2 g = p * (n < 0.5 ? 0.62 : 0.40) + vec2(uT * 0.25, -uT * (0.32 + 0.2 * n)); vec2 ce = floor(g), f = fract(g) - 0.5; float r = h2(ce + n * 7.0), dicht = p.x < uW ? 0.45 : 0.45 * (1.0 - (p.x - uW) / ${VOOR.toFixed(1)}); if (r < dicht && p.y < ${MUUR.TOP.toFixed(1)} + 3.0) { vec2 o = vec2(h2(ce + 3.1), h2(ce + 8.7)) * 0.6 - 0.3; float e = length(f - o), R = 0.05 + 0.09 * h2(ce + 5.5); if (e < R + 0.035) { vec3 k = e < R ? (r < 0.2 ? vec3(1.0, 0.98, 0.75) : vec3(0.80, 1.0, 0.45)) : vec3(0.10, 0.04, 0.22); c = mix(c, k, 0.9); a = a + (1.0 - a) * 0.9; } } }
  if (a < 0.01) discard; gl_FragColor = vec4(c / a, a);
}` }));
  m.frustumCulled = false; m.renderOrder = 5.6; m.visible = false; m.name = 'sporenmuur'; scene.add(m);
  return { mesh: m, warm(aan) { m.visible = aan; u.uX.value = 1; },
    sync(front, cam, held, t) {
      const hy = Math.tan(cam.fov * Math.PI / 360) * cam.position.z, hx = hy * cam.aspect; if (front === null || front + VOOR < cam.position.x - hx) { m.visible = false; return; }
      m.visible = true; u.uC.value.set(cam.position.x, cam.position.y); u.uS.value.set(hx, hy); u.uW.value = front; u.uT.value = t % 600; u.uH.value.set(held.x, held.y); u.uX.value = clamp((front + VOOR - cam.position.x) / hx, -1, 1);
    } };
}
export const NA = 2;      // zoveel tellen duurt het na de wolk voor je weer helemaal bij bent
export function maakKolder(renderer, scene) {
  const u = { b: { value: null }, uK: { value: new THREE.Vector3() }, uT: { value: 0 }, uA: { value: 0 }, uN: { value: 0 }, uD: { value: 0 }, uP: { value: new THREE.Vector2(0.4, 0.47) } }, S = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), V = new THREE.Vector2(), NUL = new THREE.Vector2(); let beeld = null, t = 0, fase = 0, weg = 0; const van = new THREE.Vector4();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: u, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `precision highp float; varying vec2 v; uniform sampler2D b; uniform vec3 uK; uniform float uT, uA, uN, uD; uniform vec2 uP;
vec3 draai(vec3 c, float a){ const vec3 k = vec3(0.57735); float s = sin(a), o = cos(a); return c * o + cross(k, c) * s + k * dot(k, c) * (1.0 - o); }
void main(){
  float g = uK.y; vec2 p = v + g * vec2(0.013 * sin(v.y * 9.0 + uT * 1.7) + 0.006 * sin(v.y * 21.0 - uT * 2.3), 0.018 * sin(v.x * 7.0 - uT * 1.4)); vec2 m = p - 0.5; p = 0.5 + m * (1.0 - g * (0.035 + 0.02 * sin(uT * 1.1)));
  vec3 c = texture2D(b, clamp(p, 0.002, 0.998)).rgb;
  if (g > 0.02) { vec2 e = 0.5 + m * (0.93 + 0.02 * sin(uT * 0.9)) + vec2(0.016 * sin(uT * 0.8), 0.012 * cos(uT * 0.7)); c = mix(c, texture2D(b, clamp(e, 0.002, 0.998)).rgb, 0.36 * g); }
  c = draai(c, uA + g * 1.5 * sin(v.x * 4.0 + v.y * 3.0 + uT * 0.8)); float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, 1.0 + 0.25 * uK.x + 0.25 * g);
  // het beeld wordt nauwer: een zachte tunnel die ademt en langzaam dichtkruipt
  if (uN > 0.002) { vec2 q = (v - uP) * vec2(1.05, 1.25); float w = 0.025 * sin(atan(q.y, q.x) * 5.0 + uT * 1.2) + 0.02 * sin(uT * 1.6), r = mix(0.95, 0.34, uN) + w, e = smoothstep(r, r + 0.30, length(q)); c = mix(c, vec3(0.13, 0.04, 0.24) * (1.0 - uD), e * min(1.0, uN * 1.6) * 0.94); }
  // en alles wordt zwarter: eerst de randen, dan het hele beeld, tot je out gaat
  if (uD > 0.002) { vec2 q = (v - uP) * vec2(1.05, 1.25); c *= 1.0 - uD * mix(0.62, 1.0, smoothstep(0.05, 0.55, length(q))); c *= 1.0 - smoothstep(0.86, 1.0, uD); }
  float z = uK.z; if (z > 0.001) { float o = 1.06 - z * 1.25 - 0.25 * (v.x - 0.5) * (v.x - 0.5), y = abs(v.y - 0.47) * 2.0, e = smoothstep(o - 0.012, o + 0.012, y); c = mix(c * (1.0 - 0.35 * z), vec3(0.09, 0.03, 0.17) * (1.0 - uD), e); }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}` })); m.frustumCulled = false; S.add(m);
  const r0 = renderer.render.bind(renderer); let uit = false;
  renderer.render = (s, c) => {
    r0(s, c); const K = u.uK.value; if (uit || s !== scene || renderer.getRenderTarget() || (K.x < 0.01 && K.z < 0.01)) return; renderer.getDrawingBufferSize(V);
    if (!beeld || beeld.image.width !== V.x || beeld.image.height !== V.y) { beeld?.dispose(); beeld = new THREE.FramebufferTexture(V.x, V.y); beeld.minFilter = beeld.magFilter = THREE.LinearFilter; beeld.generateMipmaps = false; }
    renderer.copyFramebufferToTexture(NUL, beeld); u.b.value = beeld; r0(S, cam);
  };
  return { u,
    /** l = laag 0..4, slaap = K.O. door de sporen */
    stap(dt, l, slaap, lang = 0, px = 0.2, py = 0.45) {
      u.uP.value.set(clamp(px + 0.17, 0.2, 0.6), clamp(py + 0.06, 0.3, 0.7)); const K = u.uK.value, h = clamp(lang / MUUR.MAX); t += dt;
      if (l > 0) { u.uN.value = damp(u.uN.value, clamp((lang - 1) / MUUR.MAX) * 0.95, 2, dt); u.uD.value = damp(u.uD.value, slaap ? 1 : 0.9 * Math.pow(h, 1.3), slaap ? 5 : 8, dt); K.x = damp(K.x, 1, 2.6, dt); K.y = damp(K.y, l >= 3 ? 1 + 0.25 * h : Math.max(l === 2 ? 0.45 : 0, h * 0.95), 2.4, dt); weg = NA; van.set(K.x, K.y, u.uN.value, u.uD.value); }
      else if (weg > 0) { weg = Math.max(0, weg - dt); const q = weg / NA, f = q * q * (3 - 2 * q); K.x = van.x * f; K.y = van.y * f; u.uN.value = van.z * f; u.uD.value = van.w * f; }      // uit de wolk: in twee tellen kom je weer helemaal bij
      K.z = damp(K.z, slaap ? 1 : l === 4 ? 0.4 : 0, slaap ? 3.2 : 5, dt); fase += dt * (0.9 + 0.5 * K.y) * (K.x > 0.02 ? 1 : 0); if (K.x < 0.01 && l === 0) fase = 0; u.uT.value = t % 600; u.uA.value = K.x * 2.1 * Math.sin(fase);
    },
    /** 1 = nog midden in het effect, 0 = weer helemaal bij */
    get na() { return weg / NA; },
    wis() { weg = 0; u.uN.value = u.uD.value = 0; u.uK.value.set(0, 0, 0); fase = 0; },
    warm() { const K = u.uK.value; K.set(1, 1, 0.01); renderer.render(scene, warmCam); K.set(0, 0, 0); } };
}
const warmCam = new THREE.PerspectiveCamera(36, 2, 1, 2);
