// =====================================================================
//  world.js — Level 1: "Het Fluisterwoud"
//  Een magisch violet nachtbos: gloeiend lila pad, turquoise beekjes met
//  watervallen, reuzenpaddenstoelen, een kloof met drijvende bladeren,
//  springbloemen, een kristalgrot en tot slot de reuzenboom met het
//  vogelnest en de grote spiraalpoort (het doel).
//
//  export function buildLevel1(scene, env) -> Level   (zie CONTRACT.md)
//
//  Route (pad loopt vanuit het Zwammendorp bij de oorsprong richting -Z):
//    (0) Zwammendorp      z  >  -6        y 0      (village.js; hier staat van de wereld NIETS behalve vlakke grond)
//    (1) dorpsuitgang     z  -6 … -18     y 0      (bosterrein vloeit tussen -14 en -6 glad over in het dorp)
//    (2) beek A + stenen   z  -18 … -58    y 0      (waterval, vijver, kikkers)
//    (3) stammen/wortels   z  -58 … -100   y 0→2    (beek B ernaast, cascades)
//    (4) paddenstoeltrap   z -100 … -126.5 y 2→8    (hoeden 3,4,5,6,7 → richel 8)
//    (4b) richel           z -126.5 … -142 y 8      (beek C valt in de kloof)
//    (5) kloof             z -142 … -168   null     (5 drijvende bladeren)
//    (6) springbloemen     z -168 … -189   y 8→11.5→15→18.5
//    (7) kristalgrot       z -196 … -235   y 18.5
//    (8) reuzenboom        z -235 … -286   y 18.5   (spiraalpoort = doel)
//  Portaaltjes (level.portals): 5 kleine spiraalpoortjes naast het pad met een gloeiend stapvlak,
//  vonkenring en zwevend bordje "→ naam" (dorp → stammen, 3 geheime kortere wegen, eindplek → dorp).
//  Alles wat stevig oogt heeft een botsvorm (rotsen > 25 cm, paddenstoelen, struiken, kristallen, stammen…);
//  gras/varens/bladeren/riet/kleine paddenstoeltjes zijn doorloopbaar. Controle: tests/clip_audit.html.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------
//  Kleine wiskunde-helpers (puur, deterministisch)
// ---------------------------------------------------------------------
function sstep(e0, e1, x) { // smoothstep, werkt ook met e0 > e1
  let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t);
}
function mulberry32(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------------
//  Lay-out van het terrein (analytisch; mesh en groundHeight gebruiken dit)
// ---------------------------------------------------------------------
const Z_TOP = 34, Z_BOT = -294;            // terreinbereik
// Zwammendorp (village.js) bezet x∈[-60,60], z∈[-6,95]: daar is de wereld vlak (y 0) en leeg.
// Tussen z -14 en -6 vloeit het bosterrein glad over in de vlakke dorpsgrond.
const VZ = -6, VB = -14;
const CH0 = -142, CH1 = -168;              // kloof: z tussen CH1 en CH0
const CLIFFS = [                          // scherpe treden (hoog aan de -Z kant)
  { z: -126.5, h: 6 }, { z: -175, h: 3.5 }, { z: -182, h: 3.5 }, { z: -189, h: 3.5 },
];
const HW = [ // halve breedte van de route (z aflopend)
  [40, 18], [14, 16], [-16, 15], [-58, 15], [-66, 10], [-100, 10], [-104, 9],
  [-196, 9], [-202, 5.5], [-232, 5.5], [-240, 15], [-300, 15],
];

function pathX(z) { // padlijn; buigt vlak voor het dorp naar x = 0 (sluit aan op de dorpsstraat)
  return (6 * Math.sin(z * 0.02) + 2.5 * Math.sin(z * 0.05)) * sstep(-2, -16, z);
}
function villageF(z) { return sstep(VZ, VB, z); }   // 0 in het dorp … 1 vanaf z -14
function hash01(x, z) { const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return h - Math.floor(h); }
/** begroeiing wordt vanaf de dorpspoort (dun) over ~12 m het bos in (vol) dichter — vaste, positie-gebonden keuze */
// Bospoort: boog van twee reuzenpaddenstoelen waar het echte bos begint (ver genoeg van het intro-punt dat
// de reuzenvogel uit het filmpje er ruim overheen vliegt). Stelen ±5.9 m naast de padlijn.
const FGATE = (() => {
  const z = -15.2, x = pathX(z), yaw = Math.atan2(pathX(z + 0.5) - pathX(z - 0.5), 1);
  const ax = Math.cos(yaw), az = -Math.sin(yaw);
  return { x, z, yaw, ax, az, stems: [-1, 1].map((sd) => ({ sd, x: x + ax * 5.9 * sd, z: z + az * 5.9 * sd })) };
})();
function nearForestGate(x, z, r = 0) { for (const q of FGATE.stems) if (Math.hypot(x - q.x, z - q.z) < 1.75 + r) return true; return false; }
function keepNearVillage(x, z, minKeep) { return hash01(x, z) < minKeep + (1 - minKeep) * sstep(-6.5, -18, z) && !nearForestGate(x, z); }
function halfW(z) {
  if (z >= HW[0][0]) return HW[0][1];
  for (let i = 0; i < HW.length - 1; i++) {
    const a = HW[i], b = HW[i + 1];
    if (z <= a[0] && z >= b[0]) return a[1] + (b[1] - a[1]) * sstep(a[0], b[0], z);
  }
  return HW[HW.length - 1][1];
}
function baseY(z) {
  let y = 2 * sstep(-56, -98, z);
  for (const c of CLIFFS) y += c.h * sstep(c.z + 0.3, c.z - 0.3, z);
  return y;
}
function nz(x, z) {
  return Math.sin(x * 0.11 + z * 0.07) * 0.5 + Math.sin(x * 0.27 - z * 0.17 + 1.3) * 0.3 + Math.sin(z * 0.37 + x * 0.05 + 2.1) * 0.2;
}
function grottoF(z) { return sstep(-195, -201, z) * sstep(-238, -232, z); }
function hillH(d, x, z) { // hoogte van de bosheuvels buiten de route (d > 0)
  if (d <= 0) return 0;
  const g = grottoF(z), n = nz(x, z);
  return sstep(0, 10 / (1 + 1.8 * g), d) * (10 + 3 * n + 6 * g) + Math.max(0, d - 4) * 0.35 + n * 1.2 * sstep(0, 6, d);
}
function featureDist(z) {
  let m = Math.min(Math.abs(z - CH0), Math.abs(z - CH1));
  for (const c of CLIFFS) m = Math.min(m, Math.abs(z - c.z));
  return m;
}
function microH(x, z) {
  // vlak bij de dorpspoort helemaal vlak (kasseien/grind van het dorpslaantje liggen erop)
  const amp = 0.15 * sstep(0.6, 4, featureDist(z)) * sstep(5, 12, Math.hypot(x, z)) * sstep(-8, -12, z);
  return amp * Math.sin(x * 0.5 + z * 0.13) * Math.cos(z * 0.41 - x * 0.2);
}
function h0(x, z) {
  const d = Math.abs(x - pathX(z)) - halfW(z);
  if (z > VZ) return 0;
  return baseY(z) + (microH(x, z) + hillH(d, x, z)) * villageF(z);
}

// ---- beekjes (polylijn met wateroppervlak per punt) -----------------
function mkStream(name, offs, width, surf) {
  const pts = offs.map(([o, z], i) => {
    const x = pathX(z) + o;
    const s = typeof surf === 'number' ? surf : surf(x, z, i);
    return { x, z, s };
  });
  let zMin = Infinity, zMax = -Infinity, xMin = Infinity, xMax = -Infinity;
  for (const p of pts) { zMin = Math.min(zMin, p.z); zMax = Math.max(zMax, p.z); xMin = Math.min(xMin, p.x); xMax = Math.max(xMax, p.x); }
  return { name, pts, width, zMin, zMax, xMin, xMax };
}
const STREAMS = [
  // A: waterval links (bij z -27), kruist het pad, eindigt in de vijver rechts
  mkStream('A', [[-15.2, -28.2], [-12, -31.5], [-8, -35], [-4, -38.5], [0, -41.5], [4, -44.6], [7.5, -48], [9.6, -51.5]], 3.4, -0.12),
  // B: ontspringt aan de paddenstoelrichel (waterval), stroomt langs het pad omlaag naar de vijver
  mkStream('B', [[6.6, -125.2], [7.0, -118], [5.6, -110], [6.4, -102], [7.4, -94], [6.0, -86], [6.8, -78], [8.0, -70], [8.8, -62.5], [9.8, -56.5]], 2.8,
    (x, z) => Math.max(-0.12, baseY(z) - 0.12)),
  // C: over de richel, valt in de kloof
  mkStream('C', [[-9.6, -128.4], [-6.5, -132], [-3.6, -135.8], [-1.8, -139.4], [-1.2, -142.9]], 3.0, 7.88),
  // D: bij de reuzenboom, van de linker heuvel (waterval) naar een vijvertje rechts
  mkStream('D', [[-14.6, -270], [-10.5, -265], [-6, -259.5], [-2.5, -252.5], [2.5, -247], [7.5, -246.5], [10.2, -249.5]], 3.0, 18.38),
];
const PONDS = [
  { x: pathX(-54.5) + 10.8, z: -54.5, r: 4.3, s: -0.12 },
  { x: pathX(-251.5) + 11.2, z: -251.5, r: 3.6, s: 18.38 },
];

// afstand van (x,z) tot een beek-polylijn; geeft ook het wateroppervlak terug
const _sd = { d: 0, s: 0, i: 0, t: 0 };
function streamDist(S, x, z) {
  let best = Infinity, bs = 0, bi = 0, bt = 0;
  const P = S.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bs = a.s + (b.s - a.s) * t; bi = i; bt = t; }
  }
  _sd.d = best; _sd.s = bs; _sd.i = bi; _sd.t = bt; return _sd;
}
function carve(x, z, y) {
  for (const S of STREAMS) {
    const w = S.width * 0.5, m = w + 1.0;
    if (z < S.zMin - m || z > S.zMax + m || x < S.xMin - m || x > S.xMax + m) continue;
    const r = streamDist(S, x, z);
    if (r.d < w + 0.8) {
      const bed = r.s - 0.5;
      const target = bed + Math.max(0, y - bed) * sstep(w - 1.1, w + 0.8, r.d);
      y = Math.min(y, target);
    }
  }
  for (const p of PONDS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 0.9) {
      const bed = p.s - 0.5 - 0.3 * sstep(p.r - 0.5, 0, d);
      y = Math.min(y, bed + Math.max(0, y - bed) * sstep(p.r - 1.0, p.r + 0.9, d));
    }
  }
  return y;
}
function inChasm(x, z) {
  return z < CH0 && z > CH1 && (Math.abs(x - pathX(z)) - halfW(z)) < 3;
}
function groundH(x, z) { // null = geen grond (kloof)
  if (z > VZ) return 0;                    // dorpsgebied: vlak (village.js heeft daar het laatste woord)
  if (inChasm(x, z)) return null;
  return carve(x, z, h0(x, z));
}
function meshH(x, z) {
  if (inChasm(x, z)) return -32 + 2 * nz(x * 2, z * 2);
  // diep in het dorp ligt onze grond een paar cm onder de dorpsgrond (geen z-fighting met village.js);
  // in de overgangsstrook (z -6 … +2) vervaagt de dorpsgrond doorzichtig naar deze grond → daar op y 0 houden
  return carve(x, z, h0(x, z)) - 0.06 * sstep(2, 4.5, z);
}
function waterAt(x, z, margin = 0) { // binnen een beek of vijver?
  for (const S of STREAMS) {
    if (z < S.zMin - 4 || z > S.zMax + 4) continue;
    if (streamDist(S, x, z).d < S.width * 0.5 + margin) return true;
  }
  for (const p of PONDS) if (Math.hypot(x - p.x, z - p.z) < p.r + margin) return true;
  return false;
}

// =====================================================================
//  Materialen met vertex-kleur + per-vertex gloed (aEmis)
// =====================================================================
function makeVCMat({ side = THREE.FrontSide, flat = false, selfGlow = 0 } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side, flatShading: flat });
  const k = selfGlow.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aEmis;\nvarying vec3 vEmis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = aEmis;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEmis;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmis + diffuseColor.rgb * ${k};`);
  };
  m.customProgramCacheKey = () => 'fw-vc-' + k;
  return m;
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _s3 = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color();
const toV = (p) => (p && p.isVector3 ? p.clone() : new THREE.Vector3(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0));

/** Geometrie normaliseren: niet-geïndexeerd, position/normal/uv/color/aEmis, getransformeerd. */
function prep(geo, o = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  g.morphAttributes = {}; g.clearGroups();
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const col = new Float32Array(n * 3), em = new Float32Array(n * 3), P = g.attributes.position;
  const C = new THREE.Color(o.c ?? 0xffffff), E = new THREE.Color(o.e ?? 0x000000).multiplyScalar(o.ei ?? 1);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (o.cf) o.cf(x, y, z, _c); else _c.copy(C);
    if (o.ef) o.ef(x, y, z, _c2); else _c2.copy(E);
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    em[i * 3] = _c2.r; em[i * 3 + 1] = _c2.g; em[i * 3 + 2] = _c2.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aEmis', new THREE.BufferAttribute(em, 3));
  if (o.m) g.applyMatrix4(o.m);
  else {
    const r = o.r || [0, 0, 0]; _e.set(r[0], r[1], r[2], o.order || 'XYZ'); _q.setFromEuler(_e);
    const s = o.s ?? 1; if (typeof s === 'number') _s3.setScalar(s); else _s3.set(s[0], s[1], s[2]);
    _m4.compose(toV(o.p), _q, _s3); g.applyMatrix4(_m4);
  }
  return g;
}
function mergeAll(list) {
  if (!list.length) return null;
  const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
  if (g) { g.computeBoundingSphere(); g.computeBoundingBox(); }
  return g;
}
/** Canvas-textuur hulpje */
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function glowDotTex() {
  return canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
}

// =====================================================================
//  buildLevel1
// =====================================================================
export function buildLevel1(scene, env, lvOpts = {}) {   // lvOpts.debugStatic: herkomst van statische geometrie bijhouden (tests)
  env = env || {};
  const rng = mulberry32(20261218);
  const R = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const has = (fn) => typeof env[fn] === 'function';
  const safe = (label, fn) => { try { return fn(); } catch (e) { console.warn('[world] ' + label, e); return null; } };

  const root = new THREE.Group(); root.name = 'Fluisterwoud'; scene.add(root);
  const lod = [];               // afstand-culling langs de route: { o, zMin, zMax, dist }
  const colliders = [];
  const updaters = [];          // (dt, t, playerPos) => void
  const time = { value: 0 };    // gedeelde shader-tijd
  const stats = { envProps: 0, baked: 0, extras: 0, halos: 0 };

  const groundHeight = (x, z) => groundH(x, z);
  const G = (x, z) => { const h = groundH(x, z); return h == null ? baseY(z) : h; };
  /** punt t.o.v. het pad: ox = zijwaartse offset vanaf de padlijn */
  const P = (ox, z, dy = 0) => { const x = pathX(z) + ox; return new THREE.Vector3(x, G(x, z) + dy, z); };

  // tag = soort botsvorm (alleen voor tests/debug; main.js negeert het)
  let curTag = 'misc';
  const box = (x0, y0, z0, x1, y1, z1, extra) => {
    const c = { type: 'box', min: new THREE.Vector3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
      max: new THREE.Vector3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tag: curTag };
    if (extra) Object.assign(c, extra);
    colliders.push(c); return c;
  };
  const cyl = (x, z, r, y0, y1, tag) => { const c = { type: 'cyl', x, z, r, y0, y1, tag: tag || curTag }; colliders.push(c); return c; };

  // =====================================================================
  //  NPC's en monsters (vroeg gedefinieerd: decoratie houdt hun plekjes vrij)
  // =====================================================================
  const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
  const mkNpc = (ox, z, name, hoodie, scarf, hair, lines) => {
    const position = P(ox, z);
    return { position, yaw: yawTo(position, P(0, z + 3)), name, hoodie, scarf, hair, lines };
  };
  const npcs = [
    mkNpc(5, -9, 'Opa Mos', 0x8a5a3a, 0x7a4cff, 0xdddddd, [
      'Ach jongen toch! Die reuzenvogel vloog met Pip richting de Reuzenboom, helemaal aan het eind van het Fluisterwoud.',
      'Tik twee keer op springen, dan maak je een salto. Monstertjes worden daar heel duizelig van!',
      'Volg gewoon het gloeiende paadje. Het liegt nooit. Nou ja... bijna nooit.',
    ]),
    mkNpc(-4.5, -30, 'Lies Lantaarn', 0xff6ad5, 0x5fd8ff, 0x3a2a1a, [
      'Door het water lopen mag hoor! Je wordt alleen een beetje nat. En een beetje traag.',
      'Hoor je die kikkers? Ze kwaken altijd vals als er monsters in de buurt zijn.',
      'Op de stapstenen ligt iets dat glimt. Pak het, dan krijg je een extra leventje!',
    ]),
    mkNpc(-5, -61.5, 'Bram Boomstam', 0xd6452b, 0x3a5fd6, 0x111111, [
      'Hier liggen omgevallen boomstammen en dikke wortels. Gewoon overheen springen, niet overheen klimmen!',
      'Die rollende stekelbal kun je NIET plattrappen. Echt niet. Ik heb het geprobeerd... au.',
      'Onder de grote wortelbogen kun je gewoon doorlopen. Ze bijten niet. Denk ik.',
    ]),
    mkNpc(-5.5, -103.5, 'Fien Zwam', 0x3a5fd6, 0xff6ad5, 0xff9a3a, [
      'Hé Snuf! Met die rode stippenhoed lijk je wel familie van deze reuzenpaddenstoelen. Zeg maar dag tegen je neefjes!',
      'Daarboven is een richel. Spring van hoed naar hoed. Is er een net te hoog? Tik in de lucht nóg een keer voor een salto!',
      'Die vogel had veren in álle kleuren van de regenboog. Er liggen er nog een paar op het pad!',
    ]),
    mkNpc(5.5, -133.5, 'Kobus Krul', 0x9a2a8a, 0x5fd8ff, 0xc8ff7a, [
      'Over de kloof drijven reuzenbladeren. Wacht tot er een dichtbij is en spring dan!',
      'Niet naar beneden kijken. Daar woont alleen mist. Hele chagrijnige mist.',
      'Val je toch? Geen paniek, je begint weer bij het laatste lichtpuntje.',
    ]),
    mkNpc(-5.5, -170.5, 'Noor Nachtvlinder', 0xe0dcff, 0xff4a6a, 0x2a1a5a, [
      'Zie je die roze bloemen? Spring erop en je schiet omhoog als een kurk uit een fles!',
      'Boing! Boing! Boing! Zo kom je de rotsen op. Drie keer, dan ben je boven.',
      'Kom je net niet hoog genoeg? Doe bovenin snel een salto!',
    ]),
    mkNpc(3.5, -198.5, 'Gijs Glim', 0xff8a1a, 0x7a4cff, 0xff6a2a, [
      'In de Kristalgrot wonen spuugplanten. Ze spugen gloeizaadjes. Blijf bewegen!',
      'Vleermuizen duiken op je af. Een salto en weg zijn ze!',
      'Ik zou met je meegaan, maar ik ben bang in het donker. En daar is het héél donker.',
    ]),
    mkNpc(-6.5, -241, 'Tante Toet', 0x5a2fd6, 0xffb03a, 0xb0b0c8, [
      'De reuzenvogel vloog dwars door de grote spiraalpoort, met Pip in zijn klauwen!',
      'Kijk, daarboven in de Reuzenboom zit zijn nest. Loop door de poort, paddenstoeltje. Wees dapper!',
      'En onthoud: monsters houden niet van springers. Bovenop springen werkt het best!',
    ]),
  ];

  const M = (type, ox, z, dy = 0, patrol) => {
    const m = { type, position: P(ox, z, dy) };
    if (patrol) m.patrol = patrol.map(([px, pz, pdy = dy]) => P(px, pz, pdy));
    return m;
  };
  const monsterSpawns = [
    // beek
    M('blob', 4, -51, 0, [[4, -51], [-3, -55]]),
    M('blob', -6, -22),
    // stammen en wortels
    M('blob', 2, -69.5),
    M('spikeroll', -6, -79.5, 0, [[-6.5, -79.5], [5, -79.5]]),
    M('shroomy', 0, -86),
    M('bat', 3, -91, 2.6, [[-4, -91, 2.6], [5, -91, 2.6]]),
    // paddenstoeltrap
    M('blob', -4, -106),
    M('spitter', -5.2, -110.2),        // open plek links van de trap, goed zichtbaar
    // richel en kloof
    M('shroomy', 3, -138),
    M('bat', 0, -152, 3.0, [[-5, -152, 3.0], [5, -152, 3.0]]),
    // na de kloof / treden
    M('blob', 4, -171),
    M('spikeroll', -4, -193.5, 0, [[-6, -193.5], [6, -193.5]]),
    M('shroomy', 2, -191.5),
    // kristalgrot
    M('blob', 1, -205),
    M('spitter', -4.0, -213.2),
    M('bat', 0, -219, 2.4, [[0, -214, 2.4], [0, -226, 2.4]]),
    M('spitter', 4.0, -226.8),
    M('spikeroll', -3.5, -231, 0, [[-3.5, -231], [3.5, -231]]),
    // eindplek
    M('shroomy', -5, -247),
    M('shroomy', 6, -250),
    M('bat', 0, -253, 3.2, [[-6, -253, 3.2], [6, -253, 3.2]]),
    M('blob', 7, -240),
    M('spitter', 5.5, -243.0),         // open oever rechts, vóór de beek
  ];

  // =====================================================================
  //  PORTAALTJES (bruikbaar): kleine rechtopstaande spiraalpoortjes naast het pad met een
  //  gloeiend stapvlak ervoor. Stap op het vlak → main.js teleporteert naar target.
  //  (De platte spiraal-motiefjes op stenen/grond zijn puur decoratie: géén stapvlak, géén bordje.)
  //   ox = zijwaartse plek van het poortje t.o.v. de padlijn (teken = kant); het stapvlak ligt 1.7 m
  //   dichter bij het pad, het poortje kijkt naar het pad.
  // =====================================================================
  const PORTAL_R = 1.3, PAD_OFF = 1.7;
  const routeYaw = (z) => yawTo(P(0, z), P(0, z - 3));        // kijkrichting verder de route op (−Z)
  const mkPortalDef = (name, ox, z, target, targetYaw, color, hint) => {
    const side = Math.sign(ox), fx = pathX(z) + ox, px = fx - side * PAD_OFF;
    return { name, ox, side, fx, fz: z, px, pz: z, yaw: -side * Math.PI / 2, target, targetYaw, color, hint };
  };
  const PORTAL_DEFS = [
    // (a) aan de rand van het dorp, links van het pad → begin van de stammen (checkpoint 1)
    mkPortalDef('Stammenpad', -7.8, -8.6, P(0.3, -59.6), routeYaw(-59.6), 0x5fd8ff, 'bij het dorp'),
    // (b) geheim: achter beek A (door het water waden), rechts → voet van de paddenstoeltrap
    mkPortalDef('Paddenstoeltrap', 12.6, -44.5, P(0, -101.2), routeYaw(-101.2), 0x3ff0d0, 'achter de beek'),
    // (c) geheim: op de richel boven de trap, links achter beek C → over de kloof (checkpoint 3)
    mkPortalDef('Over de kloof', -7.9, -139.2, P(0, -169.8), routeYaw(-169.8), 0x3ff0d0, 'richel, achter beek C'),
    // (d) geheim: op de tweede rotstrede (via de springbloem), rechts → voorbij de kristalgrot
    mkPortalDef('Reuzenboom', 7.4, -184.8, P(0, -237.4), routeYaw(-237.4), 0xff6ad5, 'tweede trede'),
    // (e) bij de reuzenboom → terug naar het dorp (spawn, kijkend het dorp in)
    mkPortalDef('Zwammendorp', -12, -248.5, new THREE.Vector3(0, 0, -3.5), 0, 0xffb03a, 'eindplek'),
  ];


  // ---- vrije zones: de padstrook + plekjes rond monsters/NPC's/bolletjes ----
  //  CLEAR = halve breedte van de strook midden op het pad waar GEEN decoratie mag staan
  //  (de gloeiende lila padstrook is ±2.3 m breed met rafelige randen tot ±2.9 m).
  const CLEAR = 3.3;
  const ORB_GROUND = [[pathX(-18) + 5.5, -18], [pathX(-76.5), -76.5], [pathX(-178) - 5.2, -178], [pathX(-193) + 6.5, -193],
    [pathX(-219) - 4.3, -219], [pathX(-264) - 9, -264], [pathX(-244) + 9.5, -241]];
  const clearSpots = [];
  for (const m of monsterSpawns) if (m.type !== 'bat') clearSpots.push({ x: m.position.x, z: m.position.z, r: m.type === 'spitter' ? 3.5 : 1.2 });   // spuugplant: open plekje → valt op
  for (const n of npcs) clearSpots.push({ x: n.position.x, z: n.position.z, r: 1.3 });
  for (const [x, z] of ORB_GROUND) clearSpots.push({ x, z, r: 1.0 });
  for (const d of PORTAL_DEFS) { clearSpots.push({ x: d.fx, z: d.fz, r: 2.2 }); clearSpots.push({ x: d.px, z: d.pz, r: 2.0 }); }
  const decorLog = [];     // voor de looptest: { kind, x, z, r, big }
  const visualChecks = []; // voor de looptest: { n, visualTop, colTop, tol }
  /** mag hier decoratie (met straal rad) staan? strip = vrije halve breedte rond de padlijn */
  function decorOK(x, z, rad = 0, strip = CLEAR, ignoreRocks = false) {
    if (z + rad > VZ - 0.3) return false;                   // dorpsgebied blijft leeg
    if (Math.abs(x - pathX(z)) < strip + rad) return false;
    for (const c of clearSpots) { const dx = x - c.x, dz = z - c.z, rr = c.r + rad; if (dx * dx + dz * dz < rr * rr) return false; }
    if (!ignoreRocks && rockGrid.size) {      // niet in een (geplande) steen groeien
      const k0 = Math.floor((z - rad - 2.4) / 2), k1 = Math.floor((z + rad + 2.4) / 2);
      for (let k = k0; k <= k1; k++) { const L = rockGrid.get(k); if (L) for (const q of L) { const dx = x - q.x, dz = z - q.z, rr = q.r * 0.9 + rad; if (dx * dx + dz * dz < rr * rr) return false; } }
    }
    return true;
  }

  // =====================================================================
  //  STENEN EN ROTSEN — plan (vroeg, zodat gras/varens hun plekje vrijlaten)
  //   * kiezels en kleine stenen langs de randen van de padstrook (geen botsing, < stepUp)
  //   * middelgrote stenen en grote keien die de route omlijsten (wel botsing, nooit in de padstrook)
  //   * oeverstenen + platte stenen langs de beekjes en de vijver, losse rotsgroepjes
  //  Gebouwd (env.createRock, gebakken in de statische pool) verderop, na de kikkers.
  // =====================================================================
  const rockPlan = [];
  const rockGrid = new Map();             // z-emmers van 2 m → [{x,z,r}] voor decorOK
  {
    const rr = mulberry32(4242);
    const RR = (a, b) => a + (b - a) * rr();
    const pk = (arr) => arr[Math.floor(rr() * arr.length)];
    // lichte lavendel/blauwgrijze tinten: steken mooi af tegen de donkere bodem en het lila pad
    const ROCK_COLS = [0xb4aef0, 0x9ea8ec, 0xc4b4f4, 0x94b0e8, 0xb0a0e0, 0x9cc0f0];
    const GROT_COLS = [0xb08af0, 0x9a7ae8, 0x9a9aec];
    const avoidZ = [-66, -72, -76.5, -82, -89, -93, -97, -209.5, -223.5, CH0, CH1, ...CLIFFS.map((c) => c.z)];
    const BIG_SHROOMS = [[-11, -11.5], [9, -14], [-11, -244], [11.5, -262], [-12, -268]];
    const PILE = [pathX(-85.5) - 6.0, -85.5], PORTAL = [pathX(-259), -259], TREE = [pathX(-274), -274];
    function rockOK(x, z, r, strip) {
      if (groundH(x, z) == null) return false;
      if (!decorOK(x, z, r, strip, true)) return false;
      for (const az of avoidZ) if (Math.abs(z - az) < 1.4 + r) return false;
      const off = Math.abs(x - pathX(z));
      if (z < -103 && z > -128.5 && off < 5.2 + r) return false;                 // paddenstoeltrap
      if (Math.hypot(x - PILE[0], z - PILE[1]) < 3 + r) return false;              // rotsstapel
      if (Math.hypot(x - pathX(-131) + 5.2, z + 131) < 2.0 + r) return false;     // hoge bonushoed op de richel
      if (Math.abs(z - PORTAL[1]) < 2.5 + r && Math.abs(x - PORTAL[0]) < 7.1) return false;
      if (Math.hypot(x - TREE[0], z - TREE[1]) < 4.5 + r) return false;
      for (const [ox, mz] of BIG_SHROOMS) if (Math.hypot(x - pathX(mz) - ox, z - mz) < 1.6 + r) return false;  // reuzenpaddenstoel-stelen
      for (const q of rockPlan) { const d = Math.hypot(x - q.x, z - q.z); if (d < (q.size + r) * 0.55) return false; }
      return true;
    }
    function rock(x, z, size, { squash = 1, strip = CLEAR, water = false, color, moss } = {}) {
      if (!rockOK(x, z, size, strip)) return null;
      if (!water && waterAt(x, z, size * 0.6)) return null;
      const q = { x, z, size, squash, color: color ?? pk(grottoF(z) > 0.5 ? GROT_COLS : ROCK_COLS), moss: moss ?? size > 0.3 };
      rockPlan.push(q);
      const k = Math.floor(z / 2); if (!rockGrid.has(k)) rockGrid.set(k, []); rockGrid.get(k).push({ x, z, r: size });
      return q;
    }
    const sideOf = () => (rr() < 0.5 ? -1 : 1);
    // 1) kiezels en kleine stenen pal langs de padstrook
    for (let z = Z_TOP - 8; z > Z_BOT + 8; z -= RR(1.6, 3.2)) {
      for (const sd of [-1, 1]) {
        if (rr() < 0.25) continue;
        const s = RR(0.18, 0.45), off = sd * Math.max(RR(2.9, 4.3), CLEAR + 0.05 + s * 1.15), x = pathX(z) + off;   // botsvorm (0.78·s) blijft buiten de padstrook
        if (!rock(x, z, s, { squash: RR(0.55, 1), strip: 2.7 })) continue;
        if (rr() < 0.45) for (let k = 0; k < 1 + (rr() * 2 | 0); k++) {
          const a = RR(0, TAU), d = RR(0.35, 0.8);
          rock(x + Math.cos(a) * d, z + Math.sin(a) * d, RR(0.08, 0.17), { squash: RR(0.5, 0.9), strip: 2.7, moss: false });
        }
      }
    }
    // 2) middelgrote stenen in de bredere stukken (naast het pad, met botsing)
    for (let z = Z_TOP - 10; z > Z_BOT + 10; z -= RR(3.5, 7)) {
      const sd = sideOf(), hw = halfW(z), s = RR(0.5, 0.95);
      const off = RR(CLEAR + 0.4 + s, Math.max(CLEAR + 0.5 + s, Math.min(hw - 0.2, 7.5)));
      rock(pathX(z) + sd * off, z, s, { squash: RR(0.7, 1) });
    }
    // 3) grote keien die de route omlijsten (op de rand van het begaanbare deel)
    for (let z = Z_TOP - 12; z > Z_BOT + 12; z -= RR(8, 13)) {
      for (const sd of [-1, 1]) {
        if (rr() < 0.3) continue;
        const hw = halfW(z), s = RR(1.2, 2.3), off = Math.max(hw + RR(-0.6, 1.6), CLEAR + 0.5 + s * 1.1), x = pathX(z) + sd * off;
        if (!rock(x, z, s, { squash: RR(0.75, 1) })) continue;
        for (let k = 0; k < 2; k++) { const a = RR(0, TAU), d = s * RR(1.1, 1.5); rock(x + Math.cos(a) * d, z + Math.sin(a) * d, RR(0.15, 0.4), { squash: RR(0.6, 1) }); }
      }
    }
    // 4) oevers van de beekjes: stenen + platte stenen aan het water
    for (const S of [STREAMS[0], STREAMS[1], STREAMS[3]]) {
      for (let i = 0; i < S.pts.length - 1; i++) {
        const a = S.pts[i], b = S.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, Ls = Math.hypot(dx, dz), nx = -dz / Ls, nz2 = dx / Ls;
        for (let t = 0.1; t < 1; t += 2.0 / Ls) {
          const sd = sideOf(), x0 = a.x + dx * t, z0 = a.z + dz * t;
          if (rr() < 0.6) { const s = RR(0.2, 0.55), o = S.width * 0.5 + s * 0.6 + RR(0.0, 0.5); rock(x0 + nx * sd * o, z0 + nz2 * sd * o, s, { squash: RR(0.6, 1), water: true }); }
          if (rr() < 0.4) { const s = RR(0.35, 0.6), o = S.width * 0.5 + RR(0.15, 0.5); rock(x0 - nx * sd * o, z0 - nz2 * sd * o, s, { squash: 0.3, water: true, moss: false }); }
        }
      }
    }
    // 5) rond de vijvers
    for (const pd of PONDS) for (let k = 0; k < 9; k++) {
      const a = k * TAU / 9 + RR(-0.2, 0.2), s = RR(0.25, 0.7), o = pd.r + s * 0.5 + RR(0.1, 0.6);
      rock(pd.x + Math.cos(a) * o, pd.z + Math.sin(a) * o, s, { squash: k % 3 === 0 ? 0.35 : RR(0.6, 1), water: true });
    }
    // 6) losse rotsgroepjes (één grote + een paar kleintjes)
    for (let n = 0, guard = 0; n < 26 && guard < 300; guard++) {
      const z = RR(Z_BOT + 14, Z_TOP - 10), hw = halfW(z), sd = sideOf(), s = RR(0.7, 1.2);
      const off = RR(CLEAR + 0.6 + s, Math.max(CLEAR + 0.7 + s, hw + 1.5)), x = pathX(z) + sd * off;
      if (!rock(x, z, s, { squash: RR(0.7, 1) })) continue;
      n++;
      for (let k = 0; k < 3 + (rr() * 2 | 0); k++) { const a = RR(0, TAU), d = s * RR(1.0, 1.7); rock(x + Math.cos(a) * d, z + Math.sin(a) * d, RR(0.15, 0.45), { squash: RR(0.55, 1) }); }
    }
  }

  // ------------------------------------------------------------------
  //  Statische pool: alles wat stilstaat wordt per materiaal+chunk samengevoegd
  // ------------------------------------------------------------------
  const MAT = {
    vc: makeVCMat(), vcds: makeVCMat({ side: THREE.DoubleSide }), vcflat: makeVCMat({ flat: true }),
  };
  const pool = new Map();
  const chunkOf = (z) => Math.max(0, Math.min(8, Math.floor((Z_TOP - z) / 40)));
  function poolPush(key, matFactory, g) {
    g.computeBoundingBox();
    const cz = (g.boundingBox.min.z + g.boundingBox.max.z) * 0.5;
    const k = key + '#' + chunkOf(cz);
    let e = pool.get(k);
    if (!e) { e = { mat: matFactory(), geos: [] }; pool.set(k, e); }
    e.geos.push(g);
  }
  const staticLog = [];
  const addStatic = (geo, o, kind = 'vc') => {
    const g = prep(geo, o);
    if (lvOpts.debugStatic) { g.computeBoundingBox(); staticLog.push({ where: (new Error().stack.split('\n')[2] || '').replace(/.*world\.js[^:]*:/, 'world.js:').trim(), bb: g.boundingBox.clone() }); }
    poolPush(kind, () => MAT[kind], g);
  };

  // ---- env-props bakken -------------------------------------------------
  //  * meshes met een gedeeld eigen materiaal (env PropBuilder: onBeforeCompile + 'glow'-attribuut)
  //    → samenvoegen per materiaal-uuid (exact dezelfde look, 1 draw call per chunk)
  //  * gewone materialen → kleur/emissive naar vertex-attributen (VC-materiaal)
  //  * Sprites (gloedjes) → één billboard-mesh
  const halos = [];
  const animatedProps = [];
  function prepKeep(g0, matrix) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g.morphAttributes = {}; g.clearGroups();
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(matrix); return g;
  }
  function bakeObject(obj) {
    obj.updateMatrixWorld(true);
    const extras = [];
    obj.traverse((o) => {
      if (!o.visible) return;
      if (o.isSprite) {
        const wp = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), ws = new THREE.Vector3().setFromMatrixScale(o.matrixWorld);
        const c = (o.material?.color || new THREE.Color(1, 1, 1)).clone().multiplyScalar(o.material?.opacity ?? 1);
        halos.push({ p: wp, s: ws.x, c }); stats.halos++; return;
      }
      if (o.isInstancedMesh || o.isSkinnedMesh || o.isPoints || o.isLine) { extras.push(o); return; }
      if (!o.isMesh) return;
      const m = o.material, g0 = o.geometry;
      if (Array.isArray(m) || !g0?.attributes?.position || g0.morphAttributes?.position) { extras.push(o); return; }
      const custom = m.isShaderMaterial || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
      if (custom) {
        const sig = Object.keys(g0.attributes).sort().map((k) => k + g0.attributes[k].itemSize).join(',');
        poolPush('mat|' + m.uuid + '|' + sig, () => m, prepKeep(g0, o.matrixWorld));
        stats.baked++; return;
      }
      if (m.emissiveMap || !m.color) { extras.push(o); return; }
      const hadVC = m.vertexColors && g0.attributes.color;
      const isBasic = m.isMeshBasicMaterial;
      const g = prep(g0, { m: o.matrixWorld });
      const col = g.attributes.color.array, em = g.attributes.aEmis.array;
      const src = hadVC ? (g0.index ? g0.toNonIndexed() : g0).attributes.color : null;
      const mc = m.color, me = m.emissive ? _c2.copy(m.emissive).multiplyScalar(m.emissiveIntensity ?? 1) : _c2.setRGB(0, 0, 0);
      const special = m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.blending !== THREE.NormalBlending || m.map;
      for (let i = 0, n = col.length / 3; i < n; i++) {
        let r = mc.r, gg = mc.g, b = mc.b;
        if (src) { r *= src.getX(i); gg *= src.getY(i); b *= src.getZ(i); }
        if (isBasic && !special) { col[i * 3] = 0; col[i * 3 + 1] = 0; col[i * 3 + 2] = 0; em[i * 3] = r; em[i * 3 + 1] = gg; em[i * 3 + 2] = b; }
        else { col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b; em[i * 3] = me.r; em[i * 3 + 1] = me.g; em[i * 3 + 2] = me.b; }
      }
      if (special) {
        const key = 'sp|' + [m.type, m.transparent, m.opacity.toFixed(2), m.blending, m.side, m.depthWrite, m.alphaTest, m.map?.uuid,
          m.emissive?.getHexString?.()].join('|');
        poolPush(key, () => { const c = m.clone(); c.color = new THREE.Color(1, 1, 1); c.vertexColors = true; return c; }, g);
      } else {
        const kind = m.side === THREE.DoubleSide ? 'vcds' : (m.flatShading ? 'vcflat' : 'vc');
        poolPush(kind, () => MAT[kind], g);
      }
      stats.baked++;
    });
    for (const o of extras) { root.attach(o); stats.extras++; }
  }
  function hasUpdate(obj) {
    let u = false; obj.traverse((o) => { if (typeof o.userData?.update === 'function') u = true; }); return u;
  }
  /** mediane hoogte van het oppervlak van obj langs een lijntje (stralen recht omlaag) */
  const _rc = new THREE.Raycaster(), _down = new THREE.Vector3(0, -1, 0);
  function surfaceTop(obj, x, z, ex, ez, n) {
    const ys = [];
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 0 : (k / (n - 1)) * 2 - 1;
      _rc.set(_v.set(x + ex * t, 200, z + ez * t), _down);
      const h = _rc.intersectObject(obj, true); if (h.length) ys.push(h[0].point.y);
    }
    if (!ys.length) return null;
    ys.sort((a, b) => a - b); return ys[ys.length >> 1];
  }
  // ------------------------------------------------------------------
  //  Botsvormen voor decoratie: alles wat stevig oogt en waar je bij kunt krijgt een cilinder.
  //  solidLog (→ debug.solids) = elk stevig ogend prop met zijn GEMETEN voetafdruk op lijfhoogte,
  //  voor de clip-audit (tests/clip_audit.html).
  // ------------------------------------------------------------------
  const solidLog = [];
  let wallCache = null;
  /** kan de speler op (x,z) (op hoogte ~y0) komen? niet achter een muur, niet in de kloof, niet in het dorp */
  function walkable(x, z, y0) {
    if (z > VZ || Math.abs(x - pathX(z)) > halfW(z) + 0.6) return false;      // achter de randmuren
    const g = groundH(x, z); if (g == null || (y0 != null && Math.abs(g - y0) > 2.5)) return false;
    if (!wallCache) wallCache = colliders.filter((c) => c.tag === 'wall');
    for (const c of wallCache) if (x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z) return false;
    return true;
  }
  /** raakt een cirkel (x,z,r) het beloopbare gebied? (middelpunt + 8 randpunten) */
  function reachable(x, z, r, y0) {
    if (walkable(x, z, y0)) return true;
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8; if (walkable(x + Math.cos(a) * r, z + Math.sin(a) * r, y0)) return true; }
    return false;
  }
  /** voetafdruk van obj op lijfhoogte (y0+0.15 … y0+1.0): middelpunt + gemiddelde halve breedte, of null */
  const _fv = new THREE.Vector3();
  function slabFootprint(obj, y0, lo = 0.15, hi = 1.0) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity, rmax = 0;
    const ox = obj.position.x, oz = obj.position.z;
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
      const mt = o.material; if (mt && (mt.transparent && mt.blending === THREE.AdditiveBlending)) return;
      const P = o.geometry.attributes.position, step = P.count > 6000 ? 3 : 1;
      for (let i = 0; i < P.count; i += step) {
        _fv.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        if (_fv.y > top) top = _fv.y;
        if (_fv.y < y0 + lo || _fv.y > y0 + hi) continue;
        if (_fv.x < x0) x0 = _fv.x; if (_fv.x > x1) x1 = _fv.x; if (_fv.z < z0) z0 = _fv.z; if (_fv.z > z1) z1 = _fv.z;
        const rd = Math.hypot(_fv.x - ox, _fv.z - oz); if (rd > rmax) rmax = rd;
      }
    });
    if (!(x1 > x0)) return { r: 0, top, rmax: 0 };
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.max(x1 - x0, z1 - z0) / 2, top, rmax };
  }
  /** stevige 'klonten' van obj op lijfhoogte: vertices (y0+0.15 … y0+1.0) op een 2D-rooster van 0.3 m,
   *  8-verbonden gegroepeerd → per klont { x, z, ax, az, top }. top = hoogste punt boven die cellen (≤ y0+3.2). */
  const BC = 0.3;
  function slabBlobs(obj, y0, filter) {
    const cells = new Map(), tops = new Map();
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
      const mt = o.material; if (mt && mt.transparent && mt.blending === THREE.AdditiveBlending) return;
      const P = o.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) {
        _fv.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        const dy = _fv.y - y0; if (dy > 3.2 || dy < 0) continue;
        if (filter && !filter(_fv)) continue;
        const key = Math.floor(_fv.x / BC) + ',' + Math.floor(_fv.z / BC);
        if (!(tops.get(key) >= _fv.y)) tops.set(key, _fv.y);
        if (dy >= 0.15 && dy <= 1.0) cells.set(key, true);
      }
    });
    const seen = new Set(), blobs = [];
    for (const key of cells.keys()) {
      if (seen.has(key)) continue;
      const stack = [key]; seen.add(key);
      let i0 = Infinity, i1 = -Infinity, k0 = Infinity, k1 = -Infinity, top = -Infinity;
      while (stack.length) {
        const k = stack.pop(), [ci, ck] = k.split(',').map(Number);
        i0 = Math.min(i0, ci); i1 = Math.max(i1, ci); k0 = Math.min(k0, ck); k1 = Math.max(k1, ck);
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {   // 5×5: dunne ringen (hoedranden) worden één klont
          const n = (ci + a) + ',' + (ck + b);
          if (a * a <= 1 && b * b <= 1 && tops.has(n)) top = Math.max(top, tops.get(n));
          if (cells.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); }
        }
      }
      blobs.push({ x: (i0 + i1 + 1) * BC / 2, z: (k0 + k1 + 1) * BC / 2, ax: (i1 - i0 + 1) * BC / 2, az: (k1 - k0 + 1) * BC / 2, top });
    }
    return blobs;
  }
  /** automatische botsvorm(en) voor een geplaatst env-prop */
  function autoCollider(kind, obj, ud, sc, x, z, y0, colTag) {
    if (kind === 'Log' || kind === 'Rock') return;                              // stam/rots: eigen vorm
    const g = groundH(x, z);
    if (g == null || y0 > g + 1.2 || y0 < g - 2.5) return;                       // zwevend (grotboog) of diep in de kloof
    if (kind === 'Fern') {                                                       // varens: zacht, doorloopbaar (per ontwerp)
      const fp = slabFootprint(obj, y0); if (fp.r) solidLog.push({ kind, x: fp.x, z: fp.z, y: y0, r: fp.r * 1.4, h: fp.top - y0, soft: true });
      return;
    }
    if (kind === 'Flower') {                                                     // alleen de steel is stevig; bladeren zacht
      const fp = slabFootprint(obj, y0); if (!fp.r) return;
      const r = Math.max(0.16, (ud.height ?? 3) * sc * 0.04), top = Math.min(fp.top, y0 + 3.2);
      solidLog.push({ kind: 'Flower-blad', x: fp.x, z: fp.z, y: y0, r: fp.r, h: fp.top - y0, soft: true });
      solidLog.push({ kind, x, z, y: y0, r, h: fp.top - y0 });
      if (reachable(x, z, r + 0.35, y0)) cyl(x, z, r, y0 - 1, top, 'flowerstem');
      return;
    }
    const tag = colTag || { Mushroom: 'mushstem', Tree: 'trunk', Crystal: 'crystal', Bush: 'bush' }[kind] || 'prop';
    for (const b of slabBlobs(obj, y0)) {
      const a = Math.max(b.ax, b.az), r0 = (b.ax + b.az) / 2;
      if (a < 0.12) continue;                                                     // sprietje
      solidLog.push({ kind: kind + '-klont', x: b.x, z: b.z, y: y0, r: a, h: b.top - y0 });
      if (!reachable(b.x, b.z, a + 0.35, y0)) continue;                           // helemaal achter de muren
      const top = kind === 'Bush' ? y0 + (b.top - y0) * 0.85 : b.top;
      const n0 = colliders.length;
      if (a / Math.max(0.05, Math.min(b.ax, b.az)) > 1.5) ellipseCyls(b.x, b.z, b.ax * 0.95, b.az * 0.95, 0, y0 - 1, top, tag);
      else cyl(b.x, b.z, a * 0.92, y0 - 1, top, tag);
      for (let i = n0; i < colliders.length; i++) colliders[i].auto = true;      // (tests: automatisch gemeten decoratie)
    }
  }
  /** env-prop maken en plaatsen. Geeft { obj, box } terug of null. collide=false → aanroeper maakt zelf een botsvorm */
  function envProp(kind, opts, x, z, { y, rotY, height, scale = 1, sink = 0, bake = true, tilt = 0, squash = 1, collide = true, colTag } = {}) {
    const fnName = 'create' + kind;
    if (!has(fnName)) return null;
    const obj = safe(fnName, () => env[fnName]({ seed: (rng() * 1e6) | 0, ...opts }));
    if (!obj || !obj.isObject3D) return null;
    stats.envProps++;
    obj.rotation.set(tilt * (rng() - 0.5), rotY ?? rng() * TAU, tilt * (rng() - 0.5));
    if (height) {
      obj.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(obj), hgt = b.max.y - b.min.y;
      if (hgt > 0.01 && isFinite(hgt)) scale *= height / hgt;
    }
    obj.scale.multiplyScalar(scale); obj.scale.y *= squash;
    obj.position.set(x, (y ?? G(x, z)) - sink, z);
    obj.updateMatrixWorld(true);
    const bx = new THREE.Box3().setFromObject(obj);
    const ud = obj.userData || {};
    if (collide && z <= VZ) autoCollider(kind, obj, ud, obj.scale.x, x, z, (y ?? G(x, z)) - sink, colTag);
    if (lvOpts.debugStatic) staticLog.push({ where: 'env:' + kind + '@' + x.toFixed(1) + ',' + z.toFixed(1) + (collide ? '' : '(eigen)'), bb: bx.clone() });
    if (!bake || hasUpdate(obj)) { root.add(obj); if (hasUpdate(obj)) animatedProps.push(obj); }
    else bakeObject(obj);
    return { obj, box: bx, ud, scale };
  }

  // =====================================================================
  //  TERREIN
  // =====================================================================
  {
    const W = 100, L = Z_TOP - Z_BOT, SW = 50, SL = 328;
    const geo = new THREE.PlaneGeometry(W, L, SW, SL);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, (Z_TOP + Z_BOT) / 2);
    const pos = geo.attributes.position, n = pos.count;
    const col = new Float32Array(n * 3), glow = new Float32Array(n);
    const cA = new THREE.Color('#2a2258'), cB = new THREE.Color('#33215f'), cMoss = new THREE.Color('#2b4f86');
    const cHill = new THREE.Color('#2a1c5a'), cHigh = new THREE.Color('#1c1446'), cPath = new THREE.Color('#b9a2ff');
    const cPath2 = new THREE.Color('#e2d4ff'), cBank = new THREE.Color('#2f9fb0'), cChasm = new THREE.Color('#5a2aa0');
    const cGrot = new THREE.Color('#3b2a86'), cSpeck = new THREE.Color('#ff7ae0'), tmp = new THREE.Color();
    // dorpsrand: dorpsgrond-blauw, grind (warm grijs-lila) dat over ~12 m overgaat in het gloeiende bospad
    const cVill = new THREE.Color('#29316e'), cGravel = new THREE.Color('#7a7298'), cGravel2 = new THREE.Color('#9d94bc'), pcol = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = meshH(x, z); pos.setY(i, y);
      const pc = pathX(z), dC = Math.abs(x - pc), hw = halfW(z), d = dC - hw;
      const nn = nz(x * 1.7, z * 1.3);
      tmp.copy(cA).lerp(cB, 0.5 + 0.5 * nn);
      tmp.lerp(cMoss, 0.6 * sstep(0.15, 0.6, nz(x * 0.8 + 10, z * 0.9)));
      const vn = sstep(-16, -4, z), gF = sstep(-21, -9, z);    // 1 = bij het dorp
      if (vn > 0) tmp.lerp(cVill, vn * (0.55 + 0.25 * sstep(-0.3, 0.6, nz(x * 0.6 - 4, z * 0.6 + 2))));
      let gl = 0;
      if (d > 0) { tmp.lerp(cHill, sstep(0, 6, d)); tmp.lerp(cHigh, sstep(6, 22, d) * 0.8); }
      if (inChasm(x, z)) {
        tmp.copy(cChasm); gl = 0.55;
      } else {
        // gloeiend lila pad met rafelige randen; bij het dorp grind met strakkere rand (randstenen)
        const edge = 2.3 + 0.6 * nz(x * 3.1, z * 2.7) * (1 - 0.7 * gF);
        const pf = sstep(edge, edge - 1.2 + 0.5 * gF, dC) * (1 - grottoF(z) * 0.3) * sstep(8, 0, z);   // pad loopt het dorp in
        if (pf > 0) {
          pcol.copy(cPath).lerp(cGravel, gF);
          tmp.lerp(pcol, pf * (0.9 - 0.1 * gF));
          if (nz(x * 5.3 + 3, z * 4.1) > 0.6) tmp.lerp(gF > 0.5 ? cGravel2 : cPath2, 0.6 * pf);
          gl = Math.max(gl, 0.42 * pf * (1 - 0.88 * gF));
        }
        // oevers van beekjes glanzen turquoise
        if (waterAt(x, z, 1.4)) { tmp.lerp(cBank, 0.55); gl = Math.max(gl, 0.22); }
        // grot: paarser, iets lichtgevend
        const g = grottoF(z); if (g > 0 && d < 2) { tmp.lerp(cGrot, g * 0.6); gl = Math.max(gl, 0.12 * g); }
        // roze/lila mosvlekjes
        if (nz(x * 2.3 + 5, z * 2.1 - 3) > 0.78 && d < 4) { tmp.lerp(cSpeck, 0.35 * (1 - 0.7 * vn)); gl = Math.max(gl, 0.3 * (1 - 0.8 * vn)); }
      }
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b; glow[i] = gl;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    geo.computeVertexNormals();
    const grain = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#d8d8e8'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 900; k++) { const v = 170 + Math.random() * 85 | 0; g.fillStyle = `rgb(${v},${v},${Math.min(255, v + 20)})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    });
    grain.repeat.set(36, 120);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vGlow;\nvarying vec3 vWP;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float pulse = 0.72 + 0.28 * sin(uTime * 1.6 - vWP.z * 0.33 + sin(vWP.x * 0.6));
          totalEmissiveRadiance += diffuseColor.rgb * vGlow * pulse;`);
    };
    mat.customProgramCacheKey = () => 'fw-terrain';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true; mesh.name = 'terrein';
    root.add(mesh);
  }

  // =====================================================================
  //  GRENZEN: onzichtbare muren langs de route + begin/eind
  // =====================================================================
  curTag = 'wall';
  //  (bij het dorp: muren stoppen op z = VZ; de opening gaat het dorp in, village.js sluit zijn eigen rand)
  let openL = 0, openR = 0;
  for (let z = VZ; z > Z_BOT + 4; z -= 4) {
    let lMin = Infinity, rMax = -Infinity;
    for (let k = 0; k <= 4; k++) { const zz = z - k; const pc = pathX(zz), hw = halfW(zz); lMin = Math.min(lMin, pc - hw); rMax = Math.max(rMax, pc + hw); }
    box(lMin - 6, -60, z - 4.2, lMin, 90, Math.min(z + 0.2, VZ));
    box(rMax, -60, z - 4.2, rMax + 6, 90, Math.min(z + 0.2, VZ));
    if (z === VZ) { openL = lMin; openR = rMax; }
  }
  // dwarsmuurtjes langs de zuidrand van het dorp (naast de route-opening), zodat je niet de heuvels in loopt
  box(-64, -60, VZ - 2.2, openL, 90, VZ);
  box(openR, -60, VZ - 2.2, 64, 90, VZ);
  box(-60, -60, -290, 60, 90, -286);          // achter de reuzenboom

  // treden: muur-dozen over de overgang, bovenkant = hoge grond
  curTag = 'cliff';
  for (const c of CLIFFS) {
    const lo = baseY(c.z + 1), hi = baseY(c.z - 1);
    box(-60, lo - 2, c.z - 0.7, 60, hi, c.z + 0.7);
  }

  // =====================================================================
  //  Gedeelde geometrieën
  // =====================================================================
  const GEO = {
    rock: new THREE.DodecahedronGeometry(1, 1),
    sphere: new THREE.SphereGeometry(1, 12, 8),
    sphereLo: new THREE.SphereGeometry(1, 7, 5),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
    cylLo: new THREE.CylinderGeometry(1, 1, 1, 6, 1),
    cone: new THREE.ConeGeometry(1, 1, 7, 1),
  };
  // rotsen met wat ruis in de vorm
  function jitterGeo(base, amt, seed) {
    const g = base.clone(); const p = g.attributes.position; const r2 = mulberry32(seed);
    const map = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
      let f = map.get(key); if (f === undefined) { f = 1 + (r2() - 0.5) * amt; map.set(key, f); }
      p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
    }
    g.computeVertexNormals(); return g;
  }
  const ROCKS = [0, 1, 2, 3].map((k) => jitterGeo(GEO.rock, 0.35, 77 + k));
  const rockColor = (base, mossTop = '#3f6fb0', glowSpots = '#ff7ae0') => {
    const B = new THREE.Color(base), M = new THREE.Color(mossTop), S = new THREE.Color(glowSpots);
    return { cf: (x, y, z, out) => { out.copy(B).lerp(M, sstep(0.2, 0.8, y) * 0.8); },
      ef: (x, y, z, out) => { const s = Math.sin(x * 9 + z * 7) * Math.sin(y * 8 - x * 3); if (s > 0.82 && y > 0) out.copy(S).multiplyScalar(0.5); else out.setRGB(0, 0, 0); } };
  };
  /** rots (statisch) — geeft top-hoogte terug */
  const ROCK_TOP = ROCKS.map((g) => { g.computeBoundingBox(); return g.boundingBox.max.y; });
  /** ovale rotsvoet (halve assen ax langs lokale x, az langs lokale z, gedraaid met rot om Y) → 1–4 cilinders */
  function ellipseCyls(x, z, ax, az, rot, y0, y1, tag) {
    const lx = ax >= az, a = Math.max(ax, az), b = Math.min(ax, az), r = b * 1.02;
    const dx = lx ? Math.cos(rot) : Math.sin(rot), dz = lx ? -Math.sin(rot) : Math.cos(rot);
    if (a / b < 1.2) { cyl(x, z, a * 0.95, y0, y1, tag); return; }
    const reach = a - r * 0.85, n = Math.min(6, Math.max(3, Math.ceil((2 * reach) / (r * 0.9)) + 1));
    for (let i = 0; i < n; i++) { const t = -reach + (2 * reach * i) / (n - 1); cyl(x + dx * t, z + dz * t, r, y0, y1, tag); }
  }
  /** rots (statisch) — geeft top-hoogte terug. collide: 'cyl' (standaard) | true (doos) | false (aanroeper regelt het) */
  function addRock(x, z, sx, sy, sz, { y, color = '#2e2a5e', collide = 'cyl', rot } = {}) {
    const gy = y ?? G(x, z), k = Math.floor(rng() * ROCKS.length), ry = rot ?? R(0, TAU);
    addStatic(ROCKS[k], { p: [x, gy + sy * 0.35, z], s: [sx, sy, sz], r: [0, ry, 0], ...rockColor(color) }, 'vcflat');
    const top = gy + sy * 0.35 + sy * 0.85;
    if (collide === true) box(x - sx * 0.7, gy - 1, z - sz * 0.7, x + sx * 0.7, top, z + sz * 0.7);
    else if (collide === 'cyl') {
      const vTop = gy + sy * 0.35 + sy * ROCK_TOP[k] * 0.92, rr = Math.min(sx, sz) * 0.82, g = groundH(x, z) ?? gy;
      solidLog.push({ kind: 'addRock', x, z, y: Math.max(gy, g), r: Math.min(sx, sz) * 0.9, h: vTop - Math.max(gy, g) });
      if (vTop > g + 0.25 && reachable(x, z, Math.max(sx, sz) + 0.35, g)) ellipseCyls(x, z, sx * 1.08, sz * 1.08, ry, gy - 1, vTop, 'rock2');   // jitter van de rotsvorm: ~±17 %
    }
    return top;
  }

  // ---- eigen spiraal-shader (kleine spiraalmotieven + reserve-poort) ----
  function spiralMaterial(colA = 0xf2e6ff, colB = 0x9a6aff, opacity = 1, arms = 2) {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: time, uA: { value: new THREE.Color(colA) }, uB: { value: new THREE.Color(colB) }, uO: { value: opacity } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uO;
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
          float s = sin(a * ${arms.toFixed(1)} + log(r + 0.02) * 7.0 - uTime * 2.2);
          float band = smoothstep(0.2, 1.0, s);
          float fall = smoothstep(1.0, 0.7, r);
          float core = exp(-r * r * 22.0) * 1.6;
          float ring = exp(-pow((r - 0.9) * 12.0, 2.0)) * (0.7 + 0.3 * sin(a * 9.0 + uTime * 3.0));
          float sp = pow(max(0.0, sin(a * 23.0 + r * 40.0 - uTime * 4.0)), 24.0) * fall;
          vec3 c = mix(uB, uA, band * (1.0 - r * 0.5)) * band * fall * (0.35 + 0.9 * (1.0 - r)) + uA * core + uB * ring + uA * sp;
          gl_FragColor = vec4(c * uO, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
  }

  // =====================================================================
  //  WATER: beekjes, vijvers, watervallen
  // =====================================================================
  const streams = [];
  const frogs = [];
  for (const S of STREAMS) {
    const pts = S.pts.map((p) => new THREE.Vector3(p.x, p.s, p.z));
    const s = has('createStream') ? safe('createStream ' + S.name, () => env.createStream(scene, { points: pts, width: S.width + 0.4, depth: 0.3, speed: S.name === 'B' ? 2.2 : 1.6 })) : null;
    if (s) streams.push(s);
  }
  // vijvers: eigen mesh + mini-"stream"-object voor main (geluid/spetters)
  const waterTex = canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1f7fc8'); gr.addColorStop(0.5, '#3ad8ff'); gr.addColorStop(1, '#6a5cff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(220,250,255,0.55)'; g.lineWidth = 2;
    for (let k = 0; k < 40; k++) { g.beginPath(); const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 22; g.ellipse(x, y, r, r * 0.5, 0, 0, TAU); g.stroke(); }
    for (let k = 0; k < 120; k++) { g.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.9 + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  {
    const pondMat = new THREE.MeshBasicMaterial({ map: waterTex, transparent: true, opacity: 0.85, color: 0x9fdfff, depthWrite: false });
    const geos = [];
    for (const p of PONDS) {
      const g = new THREE.CircleGeometry(p.r + 0.5, 28); g.rotateX(-Math.PI / 2); g.translate(p.x, p.s + 0.03, p.z);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
      geos.push(g);
      const zero = new THREE.Vector3();
      streams.push({
        mesh: null, isPond: true, update() {},
        isInside: (q) => Math.hypot(q.x - p.x, q.z - p.z) < p.r && q.y < p.s + 0.35,
        flowDir: () => zero, distanceTo: (q) => Math.max(0, Math.hypot(q.x - p.x, q.z - p.z) - p.r),
      });
    }
    const m = new THREE.Mesh(mergeGeometries(geos), pondMat); m.name = 'vijvers'; m.renderOrder = 2; root.add(m);
  }

  // watervallen: alle vallende sluiers in één mesh met geanimeerde textuur
  const fallTex = canvasTex(64, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(60,190,255,0.22)'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 80; k++) {
      const x = Math.random() * w, len = 20 + Math.random() * 90, y = Math.random() * h, a = 0.3 + Math.random() * 0.6;
      for (const oy of [0, -h]) {
        const gr = g.createLinearGradient(0, y + oy, 0, y + oy + len); gr.addColorStop(0, 'rgba(200,250,255,0)'); gr.addColorStop(0.5, `rgba(220,252,255,${a})`); gr.addColorStop(1, 'rgba(200,250,255,0)');
        g.fillStyle = gr; g.fillRect(x, y + oy, 1.5 + Math.random() * 3, len);
      }
    }
  });
  const fallMat = new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xa8ecff, side: THREE.DoubleSide });
  const fallGeos = [];
  const fallBases = [];   // voor spetters
  /** waterval-sluier: bovenrand (x,yTop,z), valt naar yBot; yaw = richting waarin het water valt */
  function addFall(x, z, yTop, yBot, width, yaw, lean = 0.6) {
    const hgt = yTop - yBot, out = lean * Math.min(3, hgt * 0.25);
    const g = new THREE.PlaneGeometry(width, hgt, 4, Math.max(2, Math.ceil(hgt / 1.5)));
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const v = (p.getY(i) + hgt / 2) / hgt;                 // 0 onder … 1 boven
      p.setZ(i, (1 - v) * (1 - v) * out + Math.sin(p.getX(i) * 3 + v * 5) * 0.05);
      p.setX(i, p.getX(i) * (1 + (1 - v) * 0.25));
      uv.setXY(i, uv.getX(i) * width / 3, v * hgt / 4);
    }
    g.translate(0, hgt / 2, 0); g.rotateY(yaw); g.translate(x, yBot, z);
    fallGeos.push(g);
    fallBases.push({ pos: new THREE.Vector3(x + Math.sin(yaw) * out, yBot + 0.1, z + Math.cos(yaw) * out), w: width, t: 0 });
  }

  // ---- motieven van gloeiende spiraaltjes (één mesh) ----
  const spiralGeos = [];
  function addSpiralDecal(pos, size, normalYaw, tiltX = 0) {
    const g = new THREE.PlaneGeometry(size, size); g.rotateX(tiltX); g.rotateY(normalYaw); g.translate(pos.x, pos.y, pos.z); spiralGeos.push(g);
  }

  // =====================================================================
  //  Detail-instancing (gras, kiezels, paddenstoeltjes, varens, bladeren, bessen)
  // =====================================================================
  function scatter(n, { zA = VZ - 0.5, zB = Z_BOT + 10, dA = -20, dB = 3, avoidWater = 0.3, strip = CLEAR, rad = 0, zFilter } = {}) {
    const out = []; let guard = 0;
    while (out.length < n && guard++ < n * 20) {
      const z = R(zB, zA), side = rng() < 0.5 ? -1 : 1, hw = halfW(z);
      const d = R(Math.max(dA, -hw), dB);
      const x = pathX(z) + side * (hw + d);
      if (zFilter && !zFilter(z)) continue;
      if (!decorOK(x, z, rad, strip)) continue;               // padstrook + vrije plekjes
      const y = groundH(x, z); if (y == null) continue;
      if (avoidWater >= 0 && waterAt(x, z, avoidWater)) continue;
      if (Math.abs(z - CH0) < 1.2 || Math.abs(z - CH1) < 1.2) continue;
      let onCliff = false; for (const c of CLIFFS) if (Math.abs(z - c.z) < 1) onCliff = true; if (onCliff) continue;
      out.push(new THREE.Vector3(x, y, z));
    }
    return out;
  }
  function instanced(geo, mat, items, name) {
    // per chunk splitsen zodat frustum culling werkt
    const by = new Map();
    for (const it of items) { const k = Math.floor((Z_TOP - it.p.z) / 24); if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
    for (const [k, list] of by) instancedOne(geo, mat, list, name + '#' + k);
  }
  function instancedOne(geo, mat, items, name) {
    if (!items.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
    items.forEach((t, i) => {
      e.set(t.rx || 0, t.ry ?? 0, t.rz || 0); q.setFromEuler(e);
      if (typeof t.s === 'number') s.setScalar(t.s); else s.copy(t.s);
      m.compose(t.p, q, s); im.setMatrixAt(i, m);
      if (t.c) im.setColorAt(i, t.c);
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); im.name = name; root.add(im);
    let zMin = Infinity, zMax = -Infinity; for (const t of items) { zMin = Math.min(zMin, t.p.z); zMax = Math.max(zMax, t.p.z); }
    lod.push({ o: im, zMin, zMax, dist: 60 });
    return im;
  }
  const C = (h) => new THREE.Color(h);

  // ---------- gras (violetblauw met gloeiende punten) ----------
  {
    const blades = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + 0.3, h = 0.35 + (k % 3) * 0.12, lean = 0.12;
      const g = new THREE.BufferGeometry();
      const bx = Math.cos(a) * 0.05, bz = Math.sin(a) * 0.05, px = -Math.sin(a) * 0.035, pz = Math.cos(a) * 0.035;
      g.setAttribute('position', new THREE.Float32BufferAttribute([bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean], 3));
      g.computeVertexNormals(); blades.push(g);
    }
    const geo = mergeAll(blades.map((b) => prep(b, {
      cf: (x, y, z, o) => o.set('#2a2f7a').lerp(_c2.set('#8a7aff'), sstep(0, 0.45, y)),
      ef: (x, y, z, o) => o.set('#b89cff').multiplyScalar(sstep(0.25, 0.5, y) * 0.35),
    })));
    const items = scatter(4200, { dA: -18, dB: 2.5, strip: 2.6, rad: 0.2 }).map((p) => ({
      p, ry: R(0, TAU), s: R(0.8, 2.0), c: C(pick(['#ffffff', '#c8b8ff', '#9ad8ff', '#ffb8f0'])) }))
      .filter((it) => keepNearVillage(it.p.x, it.p.z, 0.6));
    instanced(geo, MAT.vcds, items, 'gras');
  }
  // ---------- gloeiende kiezeltjes op en langs het pad ----------
  {
    const geo = new THREE.OctahedronGeometry(0.07, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const items = [];
    for (let k = 0; k < 2000; k++) {
      // alleen langs de randen van de padstrook (het pad zelf blijft schoon)
      const z = R(Z_BOT + 10, VZ - 0.5), hw = halfW(z), off = (rng() < 0.5 ? -1 : 1) * (rng() < 0.6 ? R(2.5, 3.6) : R(2.5, Math.max(2.6, hw)));
      const x = pathX(z) + off, y = groundH(x, z); if (y == null || waterAt(x, z, 0.1) || !decorOK(x, z, 0, 2.5)) continue;
      items.push({ p: new THREE.Vector3(x, y + 0.01, z), ry: R(0, TAU), rx: R(0, 3), s: R(0.3, 0.85),
        c: C(pick(['#e8dcff', '#c6a8ff', '#ffffff', '#9fe8ff', '#ff9ae8', '#b48aff'])) });
    }
    instanced(geo, mat, items.filter((it) => keepNearVillage(it.p.x, it.p.z, 0.12)), 'kiezels');   // gloeikiezels: pas echt in het bos
  }
  // ---------- gespikkelde paddenstoeltjes (paars/roze/oranje/rood) ----------
  const bankPts = [];
  for (const S of STREAMS) {
    for (let i = 0; i < S.pts.length - 1; i++) {
      const a = S.pts[i], b = S.pts[i + 1];
      for (let t = 0; t < 1; t += 0.2) {
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
        for (const sd of [-1, 1]) { const o = S.width * 0.5 + R(0.7, 1.9); bankPts.push(new THREE.Vector3(x + (-dz / L) * sd * o, 0, z + (dx / L) * sd * o)); }
      }
    }
  }
  for (const p of PONDS) for (let k = 0; k < 10; k++) { const a = R(0, TAU), o = p.r + R(0.7, 1.7); bankPts.push(new THREE.Vector3(p.x + Math.cos(a) * o, 0, p.z + Math.sin(a) * o)); }
  {
    const stemG = prep(GEO.cylLo, { p: [0, 0.5, 0], s: [0.08, 1, 0.08], c: '#e8ddff', e: '#6a4aa0', ei: 0.4 });
    const capPts = [new THREE.Vector2(0.1, 0), new THREE.Vector2(0.48, 0.04), new THREE.Vector2(0.3, 0.34), new THREE.Vector2(0, 0.42)];
    const capG = prep(new THREE.LatheGeometry(capPts, 8), {
      p: [0, 0.92, 0],
      cf: (x, y, z, o) => { const sp = Math.sin(x * 26) * Math.sin(z * 26) * Math.sin(y * 30 + 1); o.setRGB(1, 1, 1); if (sp > 0.45 && y > 0.12) o.setRGB(2.5, 2.5, 2.5); },
    });
    const items = [];
    const cols = ['#b04aff', '#ff4ad0', '#ff8a2a', '#ff3a4a', '#7a5cff', '#ff6ad5', '#ffb03a'];
    const place = (x, z, s) => {
      const y = groundH(x, z); if (y == null || waterAt(x, z, 0.6) || !decorOK(x, z, 0.5 * s)) return;
      const it = { p: new THREE.Vector3(x, y - 0.03, z), ry: R(0, TAU), rx: R(-0.15, 0.15), rz: R(-0.15, 0.15), s: new THREE.Vector3(s, s * R(0.8, 1.4), s), c: C(pick(cols)) };
      if (!keepNearVillage(x, z, 0.3) || nearForestGate(x, z, 0.5 * s)) return;          // (rng al verbruikt: de rest van het bos blijft gelijk)
      items.push(it);
      if (s > 0.8) decorLog.push({ kind: 'paddenstoeltje', x, z, r: 0.45 * s, big: true });
      if (s > 0.45) {   // paddenstoeltjes vanaf ~0.5 m: stevig: stevig (hoed reikt tot lijfhoogte), je kunt er ook op springen
        const sy = items[items.length - 1].s.y, top = y - 0.03 + 1.3 * sy;
        solidLog.push({ kind: 'paddenstoeltje', x, z, y, r: 0.48 * s, h: top - y });
        if (reachable(x, z, 0.5 * s + 0.35, y)) cyl(x, z, 0.5 * s, y - 1, top, 'minishroom');   // hoedrand (iets scheef) incl.
      }
    };
    for (const b of bankPts) { if (rng() < 0.45) continue; const n = 1 + (rng() * 4 | 0); for (let k = 0; k < n; k++) place(b.x + R(-0.8, 0.8), b.z + R(-0.8, 0.8), R(0.3, 1.1)); }
    for (const p of scatter(170, { dA: -6, dB: 3, zFilter: (z) => grottoF(z) < 0.3 })) { const n = 3 + (rng() * 5 | 0); for (let k = 0; k < n; k++) place(p.x + R(-1.2, 1.2), p.z + R(-1.2, 1.2), R(0.3, 1.5)); }
    instanced(stemG, MAT.vc, items, 'paddenstoeltjes-steel');
    instanced(capG, makeVCMat({ selfGlow: 0.85 }), items, 'paddenstoeltjes-hoed');
  }
  // ---------- violette varens (onderbegroeiing) ----------
  {
    const fr = [];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU, L = 1.0 + (k % 2) * 0.25;
      const g = new THREE.PlaneGeometry(0.28, L, 1, 4); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const v = (p.getY(i) + L / 2) / L; p.setX(i, p.getX(i) * Math.sin(v * Math.PI) * 1.4); p.setZ(i, v * v * 0.55); p.setY(i, v * L * 0.55); }
      g.rotateX(-0.2); g.rotateY(a); fr.push(g);
    }
    const geo = mergeAll(fr.map((g) => prep(g, {
      cf: (x, y, z, o) => o.set('#2a2470').lerp(_c2.set('#7a5aff'), sstep(0, 0.6, Math.hypot(x, z))),
      ef: (x, y, z, o) => o.set('#5a3aff').multiplyScalar(0.12 * sstep(0.4, 0.8, Math.hypot(x, z))),
    })));
    const items = scatter(1100, { dA: -5, dB: 5, avoidWater: 0.6, rad: 0.8 }).map((p) => ({ p, ry: R(0, TAU), s: R(0.9, 2.6), c: C(pick(['#ffffff', '#b8a8ff', '#8ab8ff', '#e0a8ff'])) }))
      .filter((it) => decorOK(it.p.x, it.p.z, 0.5 * it.s) && keepNearVillage(it.p.x, it.p.z, 0.45) && !nearForestGate(it.p.x, it.p.z, 0.5 * it.s));
    for (const it of items) decorLog.push({ kind: 'varen', x: it.p.x, z: it.p.z, r: 0.5 * it.s, big: it.s > 1.4 });
    instanced(geo, MAT.vcds, items, 'varens');
  }
  // ---------- neon bladeren (groen/oranje/rood/geel) ----------
  {
    const lv = [];
    for (let k = 0; k < 5; k++) {
      const g = new THREE.CircleGeometry(0.5, 6); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) * 0.45); p.setY(i, p.getY(i) + 0.5); p.setZ(i, Math.pow(p.getY(i), 2) * 0.25); }
      g.rotateX(-0.6 - (k % 2) * 0.3); g.rotateY((k / 5) * TAU + 0.4); lv.push(g);
    }
    const geo = mergeAll(lv.map((g) => prep(g, { cf: (x, y, z, o) => o.setRGB(0.6, 0.6, 0.6).lerp(_c2.setRGB(1, 1, 1), sstep(0, 0.6, y)) })));
    const items = scatter(650, { dA: -1, dB: 6, avoidWater: 0.5, rad: 0.5, zFilter: (z) => grottoF(z) < 0.5 }).map((p) => {
      p.y -= 0.05;   // op de grond (niet meer los in de lucht)
      return { p, ry: R(0, TAU), rx: R(-0.3, 0.3), s: R(0.6, 1.8), c: C(pick(['#3dff6a', '#7dff3a', '#ff8a1a', '#ff3a3a', '#ffe14a', '#ff5ab0', '#3ad8ff'])) };
    });
    instanced(geo, makeVCMat({ side: THREE.DoubleSide, selfGlow: 0.6 }), items.filter((it) => keepNearVillage(it.p.x, it.p.z, 0.25)), 'neonbladeren');
  }
  // ---------- gloeiende bessen/knopjes in trosjes ----------
  {
    const geo = new THREE.IcosahedronGeometry(0.09, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const items = [];
    for (const p of scatter(260, { dA: 0, dB: 7, avoidWater: 0 })) {
      const hy = R(0.3, 1.2), c = C(pick(['#c86aff', '#ff6ad5', '#9a5cff', '#ffffff', '#ff9ae8']));
      for (let k = 0; k < 6; k++) items.push({ p: new THREE.Vector3(p.x + R(-0.4, 0.4), p.y + hy + R(-0.3, 0.3), p.z + R(-0.4, 0.4)), s: R(0.6, 1.4), c });
    }
    instanced(geo, mat, items.filter((it) => keepNearVillage(Math.round(it.p.x), Math.round(it.p.z), 0.2)), 'bessen');
  }

  // =====================================================================
  //  GROTE PLANTEN EN BOMEN LANGS DE RANDEN (env-props, gebakken)
  // =====================================================================
  const treeCols = [0x4a2fa0, 0x6a3fd0, 0x3a2a8a, 0x5a2a9a, 0x2f4fa0];
  const mushCols = [0xb04aff, 0xff4ad0, 0xff8a2a, 0xff3a4a, 0x7a5cff, 0x5fd8ff];
  const flowerCols = [0xff6ad5, 0x7a4cff, 0x5fd8ff, 0xffb03a, 0xff4a8a];
  function sideX(z, side, d) { return pathX(z) + side * (halfW(z) + d); }
  // laag 1: struiken, varens, bloemen pal langs de rand
  for (let z = Z_TOP - 8; z > Z_BOT + 8; z -= R(3.2, 4.4)) {
    for (const side of [-1, 1]) {
      const d = R(0.2, 3), x = sideX(z, side, d);
      if (z > VZ - 2.5) continue;
      if (groundH(x, z) == null || waterAt(x, z, 0.8) || !decorOK(x, z, 1.0)) continue;
      decorLog.push({ kind: 'rand-plant', x, z, r: 1.0, big: true });
      const g = grottoF(z), roll = rng();
      if (g > 0.5) { envProp('Crystal', { size: R(1.2, 3.2), color: pick([0xb04aff, 0x5fd8ff, 0xff6ad5, 0x8a7aff]) }, x, z, { tilt: 0.5 }); continue; }
      if (roll < 0.35 && has('createBush')) envProp('Bush', { size: R(1.2, 2.6), color: pick([0x3aff7a, 0xff8a1a, 0xff3a4a, 0xffe14a, 0x4a3ab0, 0x5a2a9a]) }, x, z);
      else if (roll < 0.6) envProp('Fern', { size: R(1.5, 3.5), color: pick([0x3a2a9a, 0x2f3f9a, 0x5a3ab0]) }, x, z);
      else if (roll < 0.8) envProp('Flower', { size: R(1.4, 3.5), color: pick(flowerCols) }, x, z);
      else envProp('Mushroom', { height: R(1.5, 3.5), capRadius: R(0.8, 1.6), color: pick(mushCols), glow: 0.9 }, x, z);
    }
  }
  // laag 2: reuzenpaddenstoelen en reuzenbloemen
  for (let z = Z_TOP - 6; z > Z_BOT + 8; z -= R(5, 7.5)) {
    for (const side of [-1, 1]) {
      const d = R(1.5, 7), x = sideX(z, side, d);
      if (z > VZ - 5) continue;
      if (groundH(x, z) == null || !decorOK(x, z, 1.5)) continue;
      decorLog.push({ kind: 'reuzenplant', x, z, r: 1.5, big: true });
      const g = grottoF(z);
      if (g > 0.5) { envProp('Crystal', { size: R(3, 6), color: pick([0xb04aff, 0x5fd8ff, 0xff6ad5]) }, x, z, { tilt: 0.6, sink: 0.3 }); continue; }
      if (rng() < 0.55) envProp('Mushroom', { height: R(4, 11), capRadius: R(2, 4.5), color: pick(mushCols), glow: 0.9 }, x, z);
      else envProp('Flower', { size: R(3, 6.5), color: pick(flowerCols) }, x, z);
    }
  }
  // laag 3: hoge donkere bomen die het pad omlijsten
  for (let z = Z_TOP - 4; z > Z_BOT + 14; z -= R(11, 15)) {
    for (const side of [-1, 1]) {
      const d = R(4, 13), x = sideX(z, side, d);
      if (z > VZ - 8) continue;
      if (groundH(x, z) == null) continue;
      if (grottoF(z) > 0.3) continue;
      envProp('Tree', { height: R(20, 32), trunkRadius: R(1.0, 2.0), canopyColor: pick(treeCols) }, x, z, { sink: 0.4 });
    }
  }
  // extra: zeer hoge silhouet-stammen (eigen geometrie) verder weg
  {
    const B = new THREE.Color('#130d30'), T = new THREE.Color('#2a1f5a'), V = new THREE.Color('#7a4cff');
    for (let z = Z_TOP - 2; z > Z_BOT + 4; z -= R(5, 8)) {
      for (const side of [-1, 1]) {
        if (z > VZ - 3) { rng(); rng(); rng(); continue; }
        const x = sideX(z, side, R(12, 30)), y = G(x, z), h = R(30, 48), r = R(0.8, 1.8);
        addStatic(GEO.cylLo, { p: [x, y + h / 2 - 1, z], s: [r, h, r], r: [R(-0.05, 0.05), R(0, 3), R(-0.05, 0.05)],
          cf: (px, py, pz, o) => o.copy(B).lerp(T, py + 0.5), ef: (px, py, pz, o) => { if (Math.sin(py * 40 + px * 3) > 0.96) o.copy(V).multiplyScalar(0.6); else o.setRGB(0, 0, 0); } });
        if (rng() < 0.5) for (let k = 0; k < 3; k++) addStatic(GEO.sphereLo, { p: [x + R(-2, 2), y + R(6, h * 0.8), z + R(-2, 2)], s: R(0.15, 0.3), c: '#000000', e: pick(['#c86aff', '#ff6ad5', '#8a7aff']), ei: 1.3 });
      }
    }
  }

  // =====================================================================
  //  (1) OPEN PLEK — kristal-kampvuur, intro
  // =====================================================================
  const introSpot = { position: new THREE.Vector3(0, G(0, 0), 0), yaw: Math.PI };
  const spawn = new THREE.Vector3(0, G(0, -3.5), -3.5);
  const lights = [];
  {
    // (het kristal-kampvuur, de bankjes en de staande stenen stonden in het huidige dorpsgebied → weg;
    //  het dorp heeft een eigen vuur op het plein). Twee reuzenpaddenstoelen omlijsten de dorpsuitgang.
    for (const [ox, z, h, cr, col] of [[-11, -11.5, 9, 4.2, 0xb04aff], [9, -14, 7, 3.2, 0xff8a2a]]) {
      const x = pathX(z) + ox;
      const r = envProp('Mushroom', { height: h, capRadius: cr, color: col, glow: 0.9 }, x, z);   // auto: steel + baby-paddenstoeltjes
      if (r) cyl(x, z, Math.max(0.5, cr * 0.18), G(x, z) - 1, G(x, z) + h * 0.8, 'mushstem');      // hoge steel (ook voor de camera)
    }
  }

  // =====================================================================
  //  (1b) DORPSPOORT → BOS: grindpad met randstenen, zijpaadje naar het portaaltje,
  //  lantaarns die van warm (dorp) naar koel violet/turquoise (bos) verkleuren.
  //  (eigen rng: de rest van het bos blijft precies zoals het was)
  // =====================================================================
  {
    const tr = mulberry32(6060), TR = (a, b) => a + (b - a) * tr();
    const pd0 = PORTAL_DEFS[0];
    // --- randstenen langs het pad (laag, geen botsing) ---
    const stoneGeo = prep(ROCKS[1], {
      cf: (x, y, z, o) => o.set('#d6cfe6').lerp(_c2.set('#7f9ad8'), sstep(0.1, 0.9, y) * 0.55),
      ef: (x, y, z, o) => { const q = Math.sin(x * 9 + z * 7) * Math.sin(y * 8 - x * 3); if (q > 0.86 && y > 0.2) o.set('#8a6aff').multiplyScalar(0.35); else o.setRGB(0, 0, 0); },
    });
    const edge = [], pebbles = [], cWarm = C('#c9bfdc'), cCool = C('#95a2e2');
    for (const sd of [-1, 1]) {
      for (let z = -6.45; z > -27.5; ) {
        const gF = sstep(-24, -9, z);                       // 1 = dicht bij het dorp
        const sx = TR(0.24, 0.32), skip = tr() < 0.06 + 0.6 * (1 - gF) * (1 - gF);
        const o = sd * (2.5 + 0.06 * Math.sin(z * 2.3) + (1 - gF) * TR(-0.1, 0.35));
        const x = pathX(z) + o, ry = Math.atan2(pathX(z - 1) - pathX(z), -1) + TR(-0.35, 0.35);
        const toPortal = sd === Math.sign(pd0.ox) && Math.abs(z - pd0.pz) < 1.05;   // opening naar het portaaltje
        if (!skip && !toPortal && !waterAt(x, z, 0.3)) {
          const g = groundH(x, z); if (g != null) {
            const s = new THREE.Vector3(sx, TR(0.11, 0.15) * (0.8 + 0.4 * gF), TR(0.17, 0.22));
            edge.push({ p: new THREE.Vector3(x, g - 0.035, z), ry, s, c: cCool.clone().lerp(cWarm, gF).multiplyScalar(TR(0.85, 1.05)) });
          }
        }
        z -= sx * 2 + TR(0.08, 0.16) + (1 - gF) * TR(0, 0.5);
      }
    }
    // zijpaadje: twee platte stapstenen van de padrand naar het gloeiende portaal-stapvlak
    for (const t of [0.34, 0.66]) {
      const x = pathX(pd0.pz) + Math.sign(pd0.ox) * 2.45 + (pd0.px - pathX(pd0.pz) - Math.sign(pd0.ox) * 2.45) * t * 0.8, z = pd0.pz + TR(-0.15, 0.15);
      edge.push({ p: new THREE.Vector3(x, (groundH(x, z) ?? 0) - 0.07, z), ry: TR(0, TAU), s: new THREE.Vector3(0.42, 0.12, 0.36), c: C('#d8d0ee') });
    }
    instanced(stoneGeo, MAT.vcflat, edge, 'randstenen');
    // --- BOSPOORT: twee scheve reuzenpaddenstoelen die samen een boog over het pad vormen, dwarsbalk met
    //     hangend bord ("Fluisterwoud ▸" naar het dorp, "Zwammendorp" naar het bos), lantaarntjes (warm aan de
    //     dorpskant, koel aan de boskant) en vlaggetjes-slingers met lampjes. Alles blijft onder ~7 m: de reuzenvogel
    //     uit het intro-filmpje vliegt er ruim overheen. Bord en balk hangen boven 4.1 m (Snuf komt met een salto
    //     tot ~4.0 m). Botsvormen: alleen de stelen; doorgang tussen de stelen ≈ 10.5 m.
    {
      const GM = new THREE.Matrix4().compose(new THREE.Vector3(FGATE.x, 0, FGATE.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, FGATE.yaw, 0)), new THREE.Vector3(1, 1, 1));
      const at = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(GM);
      const LM = (lx, ly, lz, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => GM.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, lz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)));
      const cStem = C('#f4ecff'), cStem2 = C('#cdbfe8'), cMossS = C('#3a9aa0'), cPinkS = C('#ffc8e8');
      const stemCol = { cf: (x, y, z, o) => { const a = Math.atan2(x, z), fib = 0.5 + 0.5 * Math.sin(a * 11 + y * 1.3); o.copy(cStem).lerp(cStem2, 0.3 * fib); o.lerp(cMossS, 0.55 * sstep(0.55, 0, y)); o.lerp(cPinkS, 0.25 * sstep(3.4, 5.2, y)); },
        ef: (x, y, z, o) => o.copy(cStem).multiplyScalar(0.05 + 0.08 * sstep(2.8, 5, y)) };
      const SX = 5.9, capR = [2.5, 2.3], capY = [5.55, 5.3], capCol = ['#8a4cff', '#e0323f'];
      [-1, 1].forEach((sd, i) => {
        const gy = G(FGATE.stems[i].x, FGATE.stems[i].z);
        const top = new THREE.Vector3(sd * 3.45, capY[i] - 0.22, 0);
        const pts = [new THREE.Vector3(sd * SX, gy - 0.25, 0), new THREE.Vector3(sd * (SX - 0.08), gy + 1.5, 0.05), new THREE.Vector3(sd * (SX - 0.5), 3.1, 0), new THREE.Vector3(sd * 4.3, 4.5, -0.05), top];
        const curve = new THREE.CatmullRomCurve3(pts), seg = 20, radial = 12;
        const tg = new THREE.TubeGeometry(curve, seg, 1, radial, false), TP = tg.attributes.position, cp = new THREE.Vector3();
        for (let k = 0; k <= seg; k++) {
          curve.getPointAt(k / seg, cp); const t = k / seg, r = 0.38 + 0.24 * (1 - t) + 0.13 * sstep(0.1, 0, t);
          for (let j = 0; j <= radial; j++) { const q = k * (radial + 1) + j; TP.setXYZ(q, cp.x + (TP.getX(q) - cp.x) * r, cp.y + (TP.getY(q) - cp.y) * r, cp.z + (TP.getZ(q) - cp.z) * r); }
        }
        tg.computeVertexNormals();
        addStatic(tg, { m: GM, ...stemCol });
        for (let k = 0; k < 5; k++) {                       // wortels die de grond in duiken
          const a = k / 5 * TAU + i;
          addStatic(GEO.cone, { m: LM(sd * SX + Math.sin(a) * 0.62, gy + 0.08, Math.cos(a) * 0.62, a + Math.PI / 2, 0, Math.PI / 2 + 0.35, 0.22, 1.1, 0.22), ...stemCol });
        }
        // ring (rokje) om de steel
        const rp = curve.getPointAt(0.56), rt = curve.getTangentAt(0.56), rq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), rt);
        addStatic(new THREE.CylinderGeometry(0.6, 0.76, 0.3, 14, 1, true), { m: GM.clone().multiply(new THREE.Matrix4().compose(rp.clone().add(new THREE.Vector3(0, -0.1, 0)), rq, new THREE.Vector3(1, 1, 1))), c: '#fff3fa', e: '#fff3fa', ei: 0.1 }, 'vcds');
        // hoed: kantelt naar binnen (samen een boog)
        const R0 = capR[i], col = C(capCol[i]), colHi = col.clone().lerp(C('#ffffff'), 0.25), colLo = col.clone().multiplyScalar(0.55);
        const CM = LM(top.x, capY[i], 0, i * 0.7, 0, sd * 0.22);
        addStatic(new THREE.SphereGeometry(R0, 24, 9, 0, TAU, 0, Math.PI / 2).scale(1, 0.56, 1), { m: CM,
          cf: (x, y, z, o) => { o.copy(colLo).lerp(col, sstep(0, R0 * 0.25, y)).lerp(colHi, sstep(R0 * 0.35, R0 * 0.55, y) * 0.6); }, ef: (x, y, z, o) => o.copy(col).multiplyScalar(0.16) });
        addStatic(new THREE.CircleGeometry(R0 * 0.985, 24).rotateX(Math.PI / 2), { m: CM,     // lamellen (zacht gloeiend)
          cf: (x, y, z, o) => { const a = Math.atan2(x, z), r = Math.hypot(x, z) / R0; o.set('#ffd6ec').lerp(_c2.set('#c07ab0'), (Math.sin(a * 36) * 0.5 + 0.5) * 0.5 + 0.3 * sstep(0.45, 0, r)); },
          ef: (x, y, z, o) => { const r = Math.hypot(x, z) / R0; o.set('#ff9ad8').multiplyScalar(0.18 + 0.2 * sstep(0.3, 0.9, r)); } });
        const sr = mulberry32(77 + i);
        for (let k = 0; k < 12; k++) {                      // witte stippen
          const th = sr() * TAU, ph = 0.15 + sr() * 1.15, sz = 0.18 + sr() * 0.2;
          const n = new THREE.Vector3(Math.sin(ph) * Math.cos(th) / R0, Math.cos(ph) / (0.56 * R0), Math.sin(ph) * Math.sin(th) / R0).normalize();
          const m = CM.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(R0 * Math.sin(ph) * Math.cos(th), 0.56 * R0 * Math.cos(ph), R0 * Math.sin(ph) * Math.sin(th)),
            new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Vector3(sz, sz * 0.28, sz)));
          addStatic(GEO.sphereLo, { m, c: '#fff6fb', e: '#fff6fb', ei: 0.3 });
        }
        halos.push({ p: at(top.x - sd * 0.5, capY[i] - 0.5, 0), s: 6.5, c: C(i ? '#ff6a8a' : '#b07aff').multiplyScalar(0.14) }); stats.halos++;
        // gloeiende baby-paddenstoeltjes aan de voet (laag: onder lijfhoogte)
        for (let k = 0; k < 4; k++) {
          const a = sd * Math.PI / 2 + (k - 1.5) * 0.8, rr = 1.15 + (k % 2) * 0.3, lx = sd * SX + Math.sin(a) * rr, lz = Math.cos(a) * rr;
          const h = 0.1 + (k % 3) * 0.05, cc = ['#ffb060', '#7fe8ff', '#ff8ad0', '#c8a0ff'][k], p0 = at(lx, 0, lz), y0 = G(p0.x, p0.z);
          addStatic(GEO.cylLo, { p: [p0.x, y0 + h / 2, p0.z], s: [0.04, h, 0.04], c: '#f2e8ff', e: '#f2e8ff', ei: 0.2 });
          addStatic(new THREE.SphereGeometry(0.11 + k * 0.015, 8, 3, 0, TAU, 0, Math.PI / 2).scale(1, 0.65, 1), { p: [p0.x, y0 + h, p0.z], c: cc, e: cc, ei: 1.3 });
          halos.push({ p: new THREE.Vector3(p0.x, y0 + h + 0.08, p0.z), s: 0.9, c: C(cc).multiplyScalar(0.5) }); stats.halos++;
        }
        const st = FGATE.stems[i];
        solidLog.push({ kind: 'bospoort-steel', x: st.x, z: st.z, y: gy, r: 0.7, h: 4 });
        cyl(st.x, st.z, 0.64, gy - 1, gy + 4.0, 'gatestem');
      });
      // dwarsbalk met touwknopen, hangend bord (2 kanten), lantaarntjes
      const BY = 4.98;
      addStatic(GEO.cyl, { m: LM(0, BY, 0, 0, 0, Math.PI / 2, 0.12, 8.6, 0.12), cf: (x, y, z, o) => o.set(Math.floor((y + 1) * 14) % 2 ? '#8a5a36' : '#6e4428'), e: '#000000' });
      for (const lx of [-3.7, 3.7, -1.2, 1.2]) addStatic(new THREE.TorusGeometry(0.14, 0.035, 4, 10).rotateY(Math.PI / 2), { m: LM(lx, BY, 0), c: '#d8c098' });
      const SBY = 4.5, BW = 3.2, BH = 0.72;
      for (const lx of [-1.2, 1.2]) addStatic(GEO.cylLo, { m: LM(lx, (BY + SBY + BH / 2) / 2, 0, 0, 0, 0, 0.018, BY - SBY - BH / 2 + 0.05, 0.018), c: '#d8c098' });
      addStatic(new THREE.BoxGeometry(BW + 0.06, BH + 0.06, 0.08), { m: LM(0, SBY, 0), c: '#6e4428' });
      addStatic(new THREE.BoxGeometry(BW + 0.22, 0.09, 0.14), { m: LM(0, SBY + BH / 2 + 0.06, 0), c: '#6e4428' });
      addStatic(new THREE.SphereGeometry(0.16, 8, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.6, 1), { m: LM(-BW / 2 + 0.12, SBY + BH / 2 + 0.1, 0), c: '#ff4fb8', e: '#ff4fb8', ei: 0.6 });
      addStatic(new THREE.SphereGeometry(0.12, 8, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.6, 1), { m: LM(BW / 2 - 0.15, SBY + BH / 2 + 0.1, 0), c: '#7fe8ff', e: '#7fe8ff', ei: 0.6 });
      {
        const tex = canvasTex(512, 256, (g, w, h) => {
          const board = (y, text, arrow) => {
            const gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, '#9a6a44'); gr.addColorStop(1, '#6a4428');
            g.fillStyle = gr; g.fillRect(0, y, 512, 128);
            g.strokeStyle = 'rgba(40,20,10,0.55)'; g.lineWidth = 1;
            for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, y + 32 * i); g.lineTo(512, y + 32 * i + 1); g.stroke(); }
            g.strokeStyle = '#3a2214'; g.lineWidth = 5; g.strokeRect(2.5, y + 2.5, 507, 123);
            g.fillStyle = '#fff3d6'; g.font = '800 66px "Baloo 2", "Trebuchet MS", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.shadowColor = 'rgba(255,190,90,0.9)'; g.shadowBlur = 6; g.fillText(text, 256 + (arrow ? -14 : 0), y + 66); g.shadowBlur = 0;
            if (arrow) { const ax = 512 - 30, ay = y + 64; g.beginPath(); g.moveTo(ax + 14, ay); g.lineTo(ax - 6, ay - 14); g.lineTo(ax - 6, ay + 14); g.fill(); }
            g.fillStyle = '#ff6ad5'; g.beginPath(); g.arc(16, y + 14, 6, Math.PI, TAU); g.fill();
          };
          board(0, 'Fluisterwoud', true); board(128, 'Zwammendorp', false);
        }, false);
        tex.anisotropy = 4;
        const planes = [];
        for (const back of [false, true]) {
          const g = new THREE.PlaneGeometry(BW, BH), uv = g.attributes.uv;
          for (let k = 0; k < uv.count; k++) uv.setY(k, back ? uv.getY(k) * 0.5 : 0.5 + uv.getY(k) * 0.5);
          g.translate(0, 0, 0.045); if (back) g.rotateY(Math.PI);
          g.applyMatrix4(LM(0, SBY, 0)); planes.push(g);
        }
        const sg = mergeGeometries(planes, false);
        const sm = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0x6a5a7a }));
        sm.name = 'bospoort-bord'; sm.matrixAutoUpdate = false; root.add(sm);
      }
      // lantaarntjes aan de balk: warm (dorpskant, links) en koel (boskant, rechts)
      for (const [lx, warm] of [[-2.95, true], [2.95, false]]) {
        const ly = 4.3, gc = warm ? '#ffd06a' : '#9ff6ff';
        addStatic(GEO.cylLo, { m: LM(lx, (BY + ly + 0.2) / 2, 0, 0, 0, 0, 0.012, BY - ly - 0.2, 0.012), c: '#2a2036' });
        addStatic(GEO.cyl, { m: LM(lx, ly, 0, 0, 0, 0, 0.12, 0.28, 0.12), c: gc, e: gc, ei: 1.6 });
        addStatic(GEO.cone, { m: LM(lx, ly + 0.2, 0, 0, 0, 0, 0.18, 0.13, 0.18), c: '#2a2036' });
        addStatic(GEO.cone, { m: LM(lx, ly - 0.18, 0, 0, Math.PI, 0, 0.1, 0.07, 0.1), c: '#2a2036' });
        halos.push({ p: at(lx, ly, 0), s: 2.2, c: C(warm ? '#ffc060' : '#7fe8ff').multiplyScalar(0.7) }); stats.halos++;
      }
      // vlaggetjes-slingers met lampjes (voor en achter de balk)
      const FLAG = ['#ff4fb8', '#3ff0d0', '#ffc23a', '#8a5cff', '#ff7a3a', '#5fd8ff'];
      const flagGeo = new THREE.BufferGeometry(); flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.15, 0, 0, 0.15, 0, 0, 0, -0.34, 0], 3)); flagGeo.computeVertexNormals();
      for (const [lz, sag, ph] of [[0.4, 0.42, 0], [-0.4, 0.34, 3]]) {
        const a = new THREE.Vector3(-3.95, BY + 0.32, lz), b = new THREE.Vector3(3.95, BY + 0.32, lz), pts = [];
        for (let k = 0; k <= 24; k++) { const t = k / 24; pts.push(a.clone().lerp(b, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0))); }
        const cv = new THREE.CatmullRomCurve3(pts);
        addStatic(new THREE.TubeGeometry(cv, 28, 0.014, 3, false), { m: GM, c: '#e8dcc8' });
        for (let k = 0; k < 15; k++) {
          const t = (k + 0.5) / 15, p = cv.getPointAt(t);
          addStatic(flagGeo, { m: LM(p.x, p.y - 0.01, p.z, 0, 0, 0.06 * Math.sin(k * 1.7)), c: FLAG[(k + ph) % 6], e: FLAG[(k + ph) % 6], ei: 0.28 }, 'vcds');
          if (k % 2 === 1) {
            const bc = ['#fff0b0', '#ffc8f0', '#b8f4ff'][(k >> 1) % 3];
            addStatic(GEO.sphereLo, { m: LM(p.x, p.y - 0.05, p.z, 0, 0, 0, 0.05, 0.05, 0.05), c: bc, e: bc, ei: 2.2 });
            halos.push({ p: at(p.x, p.y - 0.05, p.z), s: 0.8, c: C(bc).multiplyScalar(0.6) }); stats.halos++;
          }
        }
      }
    }
    // --- grind op het pad: dicht bij de poort, dunt uit waar het gloeiende bospad begint ---
    for (let k = 0; k < 900; k++) {
      const z = TR(-17, -3.6), x = pathX(z) + TR(-2.25, 2.25), dens = sstep(-17, -6, z);
      const keep = tr() < dens * dens;
      const c = C(tr() < 0.5 ? '#bdb4d6' : '#8e86ac').multiplyScalar(TR(0.8, 1.15)), sc = TR(0.35, 0.9), ry = TR(0, TAU), rx = TR(0, 3);
      if (!keep || waterAt(x, z, 0.2)) continue;
      const g = groundH(x, z); if (g == null) continue;
      pebbles.push({ p: new THREE.Vector3(x, g + 0.005, z), ry, rx, s: sc, c });
    }
    instanced(prep(new THREE.DodecahedronGeometry(0.06, 0), { s: [1, 0.55, 1], c: '#ffffff' }), MAT.vcflat, pebbles, 'grind');
    // --- lantaarns langs de dorpsuitgang: warm → roze → violet → turquoise ---
    const LANT = [[-1, -10.6, 0xffc060, 0xff9a3a], [1, -12.4, 0xffb8c8, 0xff7ab0], [-1, -19.6, 0xc8a0ff, 0x9a6aff], [1, -24.0, 0x8ff0ff, 0x3fd0ff]];
    const post = C('#3a2a4a');
    for (const [sd, z0, glass, halo] of LANT) {
      let z = z0, x = pathX(z) + sd * 3.95;
      for (let k = 0; k < 8 && !decorOK(x, z, 0.5, 3.4); k++) { z -= 0.6; x = pathX(z) + sd * 3.95; }
      const y = G(x, z), yaw = Math.atan2(-sd, 0);         // arm wijst naar het pad
      const arm = (lx, ly) => new THREE.Vector3(x + Math.sin(yaw) * lx, y + ly, z + Math.cos(yaw) * lx);
      addStatic(GEO.cylLo, { p: [x, y + 1.05, z], s: [0.075, 2.2, 0.075], r: [TR(-0.04, 0.04), 0, TR(-0.04, 0.04)], c: post });
      addStatic(GEO.cylLo, { p: [x, y + 0.08, z], s: [0.2, 0.16, 0.2], c: '#5a5280' });
      const a0 = arm(0.25, 2.12);
      addStatic(GEO.cylLo, { p: [a0.x, a0.y, a0.z], s: [0.03, 0.55, 0.03], r: [0, yaw - Math.PI / 2, Math.PI / 2], order: 'YXZ', c: post });
      const lp = arm(0.48, 1.84);
      addStatic(GEO.cylLo, { p: [lp.x, lp.y + 0.2, lp.z], s: [0.01, 0.16, 0.01], c: post });
      addStatic(GEO.cyl, { p: [lp.x, lp.y, lp.z], s: [0.12, 0.27, 0.12], c: glass, e: glass, ei: 1.5 });
      addStatic(GEO.cone, { p: [lp.x, lp.y + 0.19, lp.z], s: [0.17, 0.13, 0.17], c: '#2a2036' });
      addStatic(GEO.cone, { p: [lp.x, lp.y - 0.17, lp.z], s: [0.1, 0.07, 0.1], r: [Math.PI, 0, 0], c: '#2a2036' });
      halos.push({ p: lp.clone(), s: 1.6, c: C(halo).multiplyScalar(0.75) }); stats.halos++;
      halos.push({ p: new THREE.Vector3(lp.x, y + 0.05, lp.z), s: 2.6, c: C(halo).multiplyScalar(0.18) }); stats.halos++;
      solidLog.push({ kind: 'lantaarn', x, z, y, r: 0.12, h: 2.3 });
      cyl(x, z, 0.16, y - 1, y + 2.25, 'lantern');
    }
  }

  // =====================================================================
  //  (2) BEEK A met waterval, stapstenen en vijver
  // =====================================================================
  const SA = STREAMS[0];
  {
    const p0 = SA.pts[0], p1 = SA.pts[1];
    const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    const wx = p0.x - Math.sin(yaw) * 1.4, wz = p0.z - Math.cos(yaw) * 1.4, wy = G(p0.x, p0.z);
    // rotswand achter de waterval
    for (let k = 0; k < 7; k++) addRock(wx - Math.sin(yaw) * 2 + Math.cos(yaw) * (k - 3) * 1.3, wz - Math.cos(yaw) * 2 - Math.sin(yaw) * (k - 3) * 1.3, R(1.6, 2.6), R(3, 5), R(1.4, 2.2), { y: wy + (k % 2) * 2.2 - 0.5, color: '#2a2860' });
    addRock(wx + Math.cos(yaw) * 2.4, wz - Math.sin(yaw) * 2.4, 1.8, 5.5, 1.8, { y: wy - 0.5 });
    addRock(wx - Math.cos(yaw) * 2.4, wz + Math.sin(yaw) * 2.4, 1.8, 5, 1.8, { y: wy - 0.5 });
    addFall(wx, wz, wy + 7.2, p0.s - 0.05, 2.6, yaw, 0.5);
    // stapstenen waar het pad de beek kruist
    const stones = [];
    for (let z = -35; z > -49; z -= 0.25) {
      const x = pathX(z) + 0.3 * Math.sin(z * 1.3);
      const r = streamDist(SA, x, z);
      if (r.d < SA.width * 0.5 + 0.4 && (!stones.length || stones[stones.length - 1].z - z > 1.55)) stones.push({ x, z, s: r.s });
    }
    for (const st of stones) {
      const top = st.s + 0.4;
      addStatic(GEO.cyl, { p: [st.x, top - 0.4, st.z], s: [0.72, 0.8, 0.66], r: [0, R(0, 3), 0], ...rockColor('#4a4690', '#5a8ad0', '#5fd8ff') }, 'vcflat');
      cyl(st.x, st.z, 0.66, top - 1.2, top, 'stone');     // rond, past op de ovale steen (0.72 × 0.66)
      st.top = top;
    }
    SA.stones = stones;
    // vijver met lelieblaadjes en lotus
    const pd = PONDS[0];
    for (let k = 0; k < 9; k++) {
      const a = R(0, TAU), rr = R(0.6, pd.r - 0.6), x = pd.x + Math.cos(a) * rr, z = pd.z + Math.sin(a) * rr;
      addStatic(GEO.cyl, { p: [x, pd.s + 0.06, z], s: [R(0.5, 0.9), 0.04, R(0.5, 0.9)], c: '#2fa06a', e: '#0f4a3a', ei: 0.4 });
      if (rng() < 0.5) addStatic(GEO.cone, { p: [x + 0.15, pd.s + 0.25, z], s: [0.22, 0.35, 0.22], c: '#ffb8f0', e: '#ff6ad5', ei: 0.8 }, 'vcflat');
    }
    // riet met gloeiende pluimen
    for (let k = 0; k < 70; k++) {
      const b = pick(bankPts); const y = groundH(b.x, b.z); if (y == null || !decorOK(b.x, b.z, 0.3)) continue;
      const h = R(0.8, 2.2);
      solidLog.push({ kind: 'riet', x: b.x, z: b.z, y, r: 0.25, h, soft: true });   // dun riet: doorloopbaar
      addStatic(GEO.cylLo, { p: [b.x, y + h / 2, b.z], s: [0.03, h, 0.03], r: [R(-0.2, 0.2), 0, R(-0.2, 0.2)], c: '#3a6a8a' });
      addStatic(GEO.cylLo, { p: [b.x, y + h + 0.12, b.z], s: [0.07, 0.3, 0.07], c: '#2a1a2a', e: pick(['#ff8a2a', '#ff6ad5', '#fff3a0']), ei: 0.5 });
    }
  }

  // =====================================================================
  //  (3) STAMMEN EN WORTELBOGEN (y 0 → 2), beek B ernaast met cascades
  // =====================================================================
  const BARK = new THREE.Color('#3a2850'), MOSS = new THREE.Color('#2f5a9a'), BGLOW = new THREE.Color('#7a5aff');
  const barkCol = { cf: (x, y, z, o) => o.copy(BARK).lerp(MOSS, sstep(0.1, 0.9, y)),
    ef: (x, y, z, o) => { if (Math.sin(x * 5 + z * 3) * Math.sin(z * 4.7) > 0.7) o.copy(BGLOW).multiplyScalar(0.55); else o.setRGB(0, 0, 0); } };
  function addLog(z, radius = 0.55) {
    const len = (halfW(z) + 3) * 2, cx = pathX(z), y = G(cx, z);
    let topY;
    const r = envProp('Log', { length: len, radius }, cx, z, { rotY: 0, y: y - 0.06, collide: false });
    if (r) {
      // bovenkant van de stam meten (stralen van boven, mediaan → negeert paddenstoeltjes/mos)
      const vt = surfaceTop(r.obj, cx, z, len * 0.4, 0, 9);
      topY = vt != null ? vt - 0.03 : y - 0.06 + (r.ud.height ?? radius * 1.9) * r.scale - 0.06;
      visualChecks.push({ n: 'stam@' + z, visualTop: vt ?? -99, colTop: topY, tol: 0.1 });
      // takstompjes en zwammen die opzij uit de stam steken: eigen kleine botsvormen
      for (const b of slabBlobs(r.obj, y, (v) => Math.abs(v.z - z) > radius * 1.12)) {
        const rr = Math.max(0.15, (b.ax + b.az) / 2 * 0.9);
        solidLog.push({ kind: 'takstomp', x: b.x, z: b.z, y, r: rr, h: b.top - y });
        cyl(b.x, b.z, rr, y - 1, Math.min(b.top, topY), 'log');
      }
    }
    else { addStatic(GEO.cyl, { p: [cx, y + radius - 0.05, z], s: [radius, len, radius], r: [0, 0, Math.PI / 2], ...barkCol }); topY = y + radius * 2 - 0.05; }
    box(cx - len / 2, y - 1, z - radius * 1.0, cx + len / 2, topY, z + radius * 1.0, { tag: 'log' });
    return topY;
  }
  function addRootHurdle(z) {
    const hw = halfW(z) + 2.5, cx = pathX(z), pts = [];
    for (let i = 0; i <= 12; i++) {
      const x = cx - hw + (i / 12) * hw * 2, zz = z + Math.sin(i * 1.3) * 0.35;
      pts.push(new THREE.Vector3(x, Math.max(G(x, zz), baseY(zz)) + 0.42 + 0.06 * Math.sin(i * 2.1), zz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    addStatic(new THREE.TubeGeometry(curve, 40, 0.42, 7, false), { ...barkCol });
    for (let i = 0; i < 12; i++) {
      const a = pts[i], b = pts[i + 1];
      box(Math.min(a.x, b.x), Math.min(a.y, b.y) - 1.4, Math.min(a.z, b.z) - 0.38, Math.max(a.x, b.x), Math.max(a.y, b.y) + 0.36, Math.max(a.z, b.z) + 0.38, { tag: 'root' });
    }
    // gloeiende zwammetjes op de wortel
    for (let k = 0; k < 6; k++) { const p = curve.getPoint(R(0.1, 0.9)); addStatic(GEO.sphereLo, { p: [p.x, p.y + 0.36, p.z], s: [0.22, 0.07, 0.18], c: '#000000', e: pick(['#5fd8ff', '#ff6ad5', '#c86aff']), ei: 0.9 }); }
  }
  function addRootArch(z, span = 6.5, height = 5.8) {
    const cx = pathX(z), y0 = G(cx, z);
    const mk = (o, hgt, wob) => new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx - span - 0.8, y0 - 0.6, z + wob), new THREE.Vector3(cx - span, y0 + hgt * 0.45, z - wob),
      new THREE.Vector3(cx - span * 0.5, y0 + hgt * 0.92, z + wob * 0.5), new THREE.Vector3(cx + o, y0 + hgt, z),
      new THREE.Vector3(cx + span * 0.5, y0 + hgt * 0.9, z - wob), new THREE.Vector3(cx + span, y0 + hgt * 0.4, z + wob),
      new THREE.Vector3(cx + span + 0.8, y0 - 0.6, z - wob)]);
    addStatic(new THREE.TubeGeometry(mk(0, height, 0.4), 48, 0.62, 8, false), barkCol);
    addStatic(new THREE.TubeGeometry(mk(0.6, height * 0.88, -0.5), 48, 0.3, 6, false), barkCol);
    cyl(cx - span - 0.3, z, 0.9, y0 - 2, y0 + height * 0.5, 'arch');
    cyl(cx + span + 0.3, z, 0.9, y0 - 2, y0 + height * 0.5, 'arch');
    // hangende ranken met gloeiende knopjes
    for (let k = 0; k < 10; k++) {
      const t = R(0.2, 0.8), px = cx - span + t * span * 2, py = y0 + height * (1 - Math.pow(2 * t - 1, 2)) * 0.95;
      const len = R(0.8, 2.4);
      addStatic(GEO.cylLo, { p: [px, py - len / 2, z + R(-0.3, 0.3)], s: [0.025, len, 0.025], c: '#4a6a9a' });
      addStatic(GEO.sphereLo, { p: [px, py - len, z], s: 0.12, c: '#000000', e: pick(['#c86aff', '#ff6ad5', '#5fd8ff']), ei: 1.4 });
    }
  }
  const logTops = {};
  logTops[-66] = addLog(-66, 0.55);
  addRootHurdle(-72);
  addRootArch(-76.5);
  logTops[-82] = addLog(-82, 0.6);
  addRootHurdle(-89);
  addRootArch(-93);
  logTops[-97] = addLog(-97, 0.5);
  // rotsstapel met beloning (links van het pad): twee treden van ~1.2 m
  const pileZ = -85.5, pileX = pathX(pileZ) - 6.0, pileG = G(pileX, pileZ);
  addRock(pileX + 1.3, pileZ + 0.4, 1.1, 1.0, 1.1, { y: pileG - 0.1, collide: false, color: '#352f70' });
  box(pileX + 0.15, pileG - 1, pileZ - 0.75, pileX + 2.45, pileG + 1.15, pileZ + 1.55, { tag: 'pile' });
  addRock(pileX - 0.5, pileZ - 0.6, 1.0, 2.0, 1.0, { y: pileG - 0.1, collide: false, color: '#2f2a68' });
  const pileTop = pileG + 2.3;
  box(pileX - 1.55, pileG - 1, pileZ - 1.65, pileX + 0.55, pileTop, pileZ + 0.45, { tag: 'pile' });
  // cascades in beek B (kleine valletjes over mossige rotsen)
  {
    const S = STREAMS[1];
    for (const i of [2, 4, 6]) {
      const a = S.pts[i], b = S.pts[i + 1];
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const s = streamDist(S, x, z).s;
      addFall(x, z, s + 0.5, s - 0.02, S.width * 0.9, yaw, 0.4);
      for (const sd of [-1, 1]) addRock(x + Math.cos(yaw) * sd * (S.width * 0.65), z - Math.sin(yaw) * sd * (S.width * 0.65), 0.8, 0.8, 0.8, { y: s - 0.3, color: '#2f3f80' });
      addStatic(GEO.cyl, { p: [x - Math.sin(yaw) * 0.25, s + 0.2, z - Math.cos(yaw) * 0.25], s: [S.width * 0.5, 0.6, 0.35], r: [0, yaw + Math.PI / 2, 0], order: 'YXZ', ...rockColor('#2a4a8a', '#3a8aa0', '#5fd8ff') }, 'vcflat');
    }
  }

  // =====================================================================
  //  (4) PADDENSTOELTRAP: hoeden 3,4,5,6,7 → richel 8
  // =====================================================================
  const capProfile = (r) => [new THREE.Vector2(0, 0.46), new THREE.Vector2(r * 0.55, 0.44), new THREE.Vector2(r * 0.82, 0.36),
    new THREE.Vector2(r * 0.98, 0.18), new THREE.Vector2(r, 0.04), new THREE.Vector2(r * 0.7, -0.02), new THREE.Vector2(0.2, 0)].reverse();
  const capTops = [];
  function addCap(x, z, top, r, col) {
    const gy = G(x, z), stemH = top - 0.42 - gy;
    const C1 = new THREE.Color(col), Cw = new THREE.Color('#ffffff'), ST = new THREE.Color('#d8ccff'), ST2 = new THREE.Color('#8a7ad0'), SE = new THREE.Color('#5a4aa0');
    addStatic(GEO.cyl, { p: [x, gy + stemH / 2, z], s: [0.42, stemH + 0.2, 0.42], r: [0, 0, R(-0.04, 0.04)],
      cf: (px, py, pz, o) => o.copy(ST).lerp(ST2, py + 0.5), ef: (px, py, pz, o) => o.copy(SE).multiplyScalar(0.25 + 0.3 * Math.max(0, Math.sin(py * 12))) });
    const spot = (px, py, pz) => Math.sin(px * 3.1 + 1) * Math.sin(pz * 3.3) > 0.55 && py > 0.25;
    addStatic(new THREE.LatheGeometry(capProfile(r), 18), { p: [x, top - 0.46, z],
      cf: (px, py, pz, o) => o.copy(spot(px, py, pz) ? Cw : C1),
      ef: (px, py, pz, o) => { const s = spot(px, py, pz); o.copy(s ? Cw : C1).multiplyScalar(s ? 0.5 : (py < 0.05 ? 0.9 : 0.32)); } });
    for (let k = 0; k < 7; k++) { // witte stippen
      const a = k * 2.4 + R(0, 0.5), rr = k === 0 ? 0 : r * R(0.3, 0.72), py = top - 0.46 + 0.46 - 0.12 * (rr / r) ** 2 * 3;
      addStatic(GEO.sphereLo, { p: [x + Math.cos(a) * rr, Math.min(top + 0.01, py), z + Math.sin(a) * rr], s: [r * 0.13, 0.05, r * 0.13], c: '#ffffff', e: '#ffffff', ei: 0.45 });
    }
    // rond hoed-oppervlak (cilinder r 0.88·r → je staat waar je de hoed ziet, ook diagonaal),
    // plus een kleinere doos eronder zodat je van onderen je hoofd stoot i.p.v. opzij te floepen
    box(x - r * 0.55, top - 0.55, z - r * 0.55, x + r * 0.55, top, z + r * 0.55, { tag: 'cap' });
    cyl(x, z, r * 0.88, top - 0.3, top, 'cap');
    cyl(x, z, 0.45, gy - 1, top - 0.55, 'capstem');
    visualChecks.push({ n: 'hoed ' + top, visualTop: top, colTop: top, tol: 0.05 });
    capTops.push({ x, z, top, r });
    for (let k = 0; k < 4; k++) { const a = R(0, TAU); addStatic(GEO.sphereLo, { p: [x + Math.cos(a) * 0.65, gy + 0.08, z + Math.sin(a) * 0.65], s: [0.3, 0.17, 0.3], c: col, e: col, ei: 0.5 }); }
  }
  const STAIR = [[2.6, -109, 3.0, 1.55, '#ff4ad0'], [-1.6, -112.6, 4.0, 1.5, '#b04aff'], [2.2, -116.2, 5.0, 1.5, '#ff8a2a'],
    [-2.0, -119.8, 6.0, 1.5, '#5fd8ff'], [0.9, -123.4, 7.0, 1.5, '#ff3a4a']];
  for (const [ox, z, top, r, col] of STAIR) addCap(pathX(z) + ox, z, top, r, col);
  // extra hoge hoed op de richel (verstopt bolletje)
  const bonusCap = [pathX(-131) - 5.2, -131, 9.25];
  addCap(bonusCap[0], bonusCap[1], bonusCap[2], 1.35, '#ffe14a');
  // rotswand van de trede
  function cliffFace(zc, y0, y1, colTop = '#4a5ab0') {
    for (let x = -24; x <= 24; x += R(2.2, 3.2)) {
      const zz = zc + R(-0.2, 0.3), cx = pathX(zc) + x, hh = y1 - y0;
      const k = Math.floor(rng() * ROCKS.length), sx = R(1.4, 2.2), sz = R(0.9, 1.3), ry = R(0, TAU);
      if (capTops.some((c) => Math.abs(c.top - y1) < 1.6 && Math.hypot(c.x - cx, c.z - (zz + 0.3)) < c.r + sx * 1.1 + 0.2)) continue;   // ruimte voor de bovenste hoed
      addStatic(ROCKS[k], { p: [cx, y0 + hh * 0.35, zz + 0.3], s: [sx, hh * 0.6, sz], r: [0, ry, 0], ...rockColor('#2c2662', colTop) }, 'vcflat');
      // rotsbult vóór de wand: botsing tot net onder de bovenrand (je loopt er niet meer in)
      const vTop = Math.min(y1 + 0.35, y0 + hh * 0.35 + hh * 0.6 * ROCK_TOP[k] * 0.95);
      solidLog.push({ kind: 'cliffRock', x: cx, z: zz + 0.3, y: y0, r: sz, h: vTop - y0 });
      if (reachable(cx, zz + 0.3, Math.max(sx, sz) + 0.35, y0)) ellipseCyls(cx, zz + 0.3, sx * 1.08, sz * 1.08, ry, y0 - 1, vTop, 'cliffrock');
    }
  }
  cliffFace(-126.5, 2, 8);
  // waterval van beek B uit de rotswand
  addFall(STREAMS[1].pts[0].x, -126.2, 8.4, STREAMS[1].pts[0].s - 0.03, 2.4, 0, 0.35);

  // =====================================================================
  //  (4b) RICHEL y=8 met beek C → waterval de kloof in
  // =====================================================================
  {
    const S = STREAMS[2], pl = S.pts[S.pts.length - 2], p0 = S.pts[0];
    addFall(pl.x + 0.1, CH0 - 0.2, 7.9, -16, 3.2, Math.PI, 0.9);
    addFall(p0.x - 1.4, p0.z + 0.6, 13.0, 7.85, 2.2, 0.9, 0.5);  // bron uit de heuvel
    for (let k = 0; k < 5; k++) addRock(p0.x - 2.8 + R(-1, 1), p0.z + R(-2, 2), R(1.4, 2.2), R(2.5, 4), 1.6, { y: 7.5, color: '#2a2860' });
  }

  // =====================================================================
  //  (5) DE KLOOF — drijvende bladplatforms, mist en licht van beneden
  // =====================================================================
  const platforms = [];
  {
    const VEIN = new THREE.Color('#c8ffef'), LEAF = new THREE.Color('#2fb07a'), UNDER = new THREE.Color('#1f6a8a'), VG = new THREE.Color('#3ff0d0');
    const parts = [];
    parts.push(prep(new THREE.CylinderGeometry(1.75, 1.45, 0.26, 16, 1), {
      p: [0, -0.13, 0],
      cf: (x, y, z, o) => { const a = Math.atan2(z, x), r = Math.hypot(x, z); const vein = Math.abs(Math.sin(a * 4)) < 0.12 || r < 0.15; o.copy(vein ? VEIN : LEAF); if (y < -0.05) o.lerp(UNDER, 0.7); },
      ef: (x, y, z, o) => { const a = Math.atan2(z, x), r = Math.hypot(x, z); o.setRGB(0, 0, 0); if (Math.abs(Math.sin(a * 4)) < 0.12) o.copy(VG).multiplyScalar(0.9); if (r > 1.62 && y > -0.02) o.copy(VG).multiplyScalar(0.6); },
    }));
    parts.push(prep(GEO.cone, { p: [0, -0.12, 2.0], s: [0.6, 0.9, 0.18], r: [Math.PI / 2, 0, 0], c: '#2fb07a', e: '#1fa07a', ei: 0.2 }));
    parts.push(prep(GEO.cylLo, { p: [0, -0.9, 0], s: [0.07, 1.6, 0.07], r: [0.3, 0, 0.2], c: '#2f7a5a' }));
    for (let k = 0; k < 4; k++) parts.push(prep(GEO.sphereLo, { p: [Math.cos(k * 1.7) * 1.1, 0.06, Math.sin(k * 1.7) * 1.1], s: 0.1, c: '#000000', e: '#bffcff', ei: 1.4 }));
    const leafGeo = mergeAll(parts);
    const defs = [
      { z: -145.6, ox: 0, ax: 3.0, ay: 0, per: 5.2, ph: 0 },
      { z: -150.4, ox: -0.5, ax: 0, ay: 1.0, per: 4.2, ph: 1.2 },
      { z: -155.2, ox: 0.5, ax: 3.4, ay: 0, per: 6.0, ph: Math.PI },
      { z: -160.0, ox: 0, ax: 0, ay: 0, per: 1, ph: 0, rot: true },
      { z: -164.8, ox: -0.4, ax: 0, ay: 1.0, per: 4.6, ph: 2.4 },
    ];
    for (const d of defs) {
      const mesh = new THREE.Mesh(leafGeo, MAT.vc);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const base = new THREE.Vector3(pathX(d.z) + d.ox, 8.0, d.z);
      mesh.position.copy(base); root.add(mesh);
      const col = box(base.x - 1.6, 7.6, base.z - 1.6, base.x + 1.6, 8.0, base.z + 1.6, { tag: 'leaf' });
      col.vel = new THREE.Vector3();
      platforms.push({ mesh, base, col, d, prev: base.clone() });
    }
    // mistlagen in de diepte
    const mistTex = canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let k = 0; k < 60; k++) { const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 60;
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) g.fillRect(x - r + dx, y - r + dy, r * 2, r * 2); }
    });
    const mg = [];
    for (const y of [-6, -10, -16]) {
      const g = new THREE.PlaneGeometry(60, 30); g.rotateX(-Math.PI / 2); g.translate(pathX(-155), y, -155);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 + y, uv.getY(i) + y * 0.3);
      mg.push(g);
    }
    const chasmMist = new THREE.Mesh(mergeGeometries(mg), new THREE.MeshBasicMaterial({ map: mistTex, color: 0xb08aff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    chasmMist.name = 'kloofmist'; root.add(chasmMist);
    updaters.push((dt) => { mistTex.offset.x += dt * 0.01; mistTex.offset.y += dt * 0.006; });
    const L = new THREE.PointLight(0x9a6aff, 60, 45, 1.3); L.position.set(pathX(-155), -4, -155); root.add(L);
    lights.push({ l: L, base: 60, f: 0.7 });
    // reuzenbloemen en kristallen uit de diepte, ranken langs de wanden
    for (let k = 0; k < 7; k++) {
      const z = R(-146, -164), x = pathX(z) + R(-8, 8);
      envProp('Flower', { size: R(6, 10), color: pick(flowerCols) }, x, z, { y: -26 });
    }
    for (const zc of [CH0, CH1]) {
      const toward = zc === CH0 ? -1 : 1;
      for (let x = -12; x <= 12; x += R(2, 3.5)) {
        const cx = pathX(zc) + x;
        if (rng() < 0.6) envProp('Crystal', { size: R(1, 2.5), color: pick([0x5fd8ff, 0xb04aff, 0xff6ad5]) }, cx, zc + toward * 0.6, { y: R(-12, 5), tilt: 1.2 });
        const len = R(3, 12), py = 8 - len / 2;
        addStatic(GEO.cylLo, { p: [cx, py, zc + toward * 0.35], s: [0.05, len, 0.05], c: '#3a7a8a', e: '#1a4a5a', ei: 0.5 });
        addStatic(GEO.sphereLo, { p: [cx, 8 - len, zc + toward * 0.35], s: 0.16, c: '#000000', e: pick(['#3ff0d0', '#ff6ad5', '#c86aff']), ei: 1.5 });
      }
      for (let x = -11; x <= 11; x += 2.6) addStatic(pick(ROCKS), { p: [pathX(zc) + x, R(-14, 3), zc + toward * 0.9], s: [2, R(4, 8), 1.2], r: [0, R(0, 3), 0], ...rockColor('#22184a', '#3a2a7a', '#5fd8ff') }, 'vcflat');
    }
  }

  // =====================================================================
  //  (6) SPRINGBLOEMEN tegen de rotstreden op
  // =====================================================================
  const pads = [];
  {
    const PK = new THREE.Color('#ff6ad5'), PL = new THREE.Color('#ffd0f4');
    const parts = [];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU;
      parts.push(prep(GEO.sphere, { p: [Math.cos(a) * 0.95, 0.32, Math.sin(a) * 0.95], s: [0.55, 0.16, 1.0], r: [0, -a + Math.PI / 2, 0], order: 'YXZ',
        cf: (x, y, z, o) => o.copy(PK).lerp(PL, sstep(0.2, 1, Math.abs(z))), e: '#ff4ad0', ei: 0.35 }));
    }
    parts.push(prep(GEO.cyl, { p: [0, 0.42, 0], s: [0.8, 0.26, 0.8], c: '#ffe14a', e: '#ffb03a', ei: 0.9 }));
    for (let k = 0; k < 10; k++) { const a = k * 2.4, r = 0.25 + (k % 3) * 0.17; parts.push(prep(GEO.sphereLo, { p: [Math.cos(a) * r, 0.58, Math.sin(a) * r], s: 0.08, c: '#000000', e: '#fff3a0', ei: 1.6 })); }
    parts.push(prep(GEO.cylLo, { p: [0, -0.4, 0], s: [0.35, 1.0, 0.35], c: '#2f8a6a' }));
    for (let k = 0; k < 3; k++) parts.push(prep(GEO.sphere, { p: [Math.cos(k * 2.1) * 1.2, -0.1, Math.sin(k * 2.1) * 1.2], s: [0.7, 0.08, 0.35], r: [0, -k * 2.1, 0], c: '#2fa06a', e: '#1f7a5a', ei: 0.25 }));
    const padGeo = mergeAll(parts);
    const PADS = [[-2.0, -172.4], [2.5, -179.3], [-1.6, -186.3]];
    for (const [ox, z] of PADS) {
      const x = pathX(z) + ox, gy = G(x, z), top = gy + 0.62;
      const mesh = new THREE.Mesh(padGeo, MAT.vc); mesh.position.set(x, gy, z); mesh.castShadow = true; mesh.name = 'springbloem'; root.add(mesh);
      const col = box(x - 1.15, gy - 0.5, z - 1.15, x + 1.15, top, z + 1.15, { bounce: 14, tag: 'pad' });
      pads.push({ mesh, x, z, top, col, squash: 0 });
      addSpiralDecal(new THREE.Vector3(x, gy + 0.05, z), 3.6, 0, -Math.PI / 2);
    }
    cliffFace(-175, 8, 11.5, '#3a8a7a'); cliffFace(-182, 11.5, 15, '#3a8a7a'); cliffFace(-189, 15, 18.5, '#3a8a7a');
    // cascade over de treden (rechts)
    for (const [zc, y0, y1] of [[-175, 8, 11.5], [-182, 11.5, 15], [-189, 15, 18.5]]) {
      const x = pathX(zc) + 6.8; addFall(x, zc + 1.0, y1 + 0.1, y0 - 0.02, 2.0, 0, 0.5);
      addRock(x - 1.6, zc + 1.5, 0.8, 0.8, 0.8, { y: y0 - 0.2, color: '#2a4a8a' }); addRock(x + 1.6, zc + 1.5, 0.9, 0.7, 0.8, { y: y0 - 0.2, color: '#2a4a8a' });
    }
    // klimranken met bloemetjes op de wanden
    for (const zc of [-175, -182, -189, -126.5]) {
      for (let k = 0; k < 10; k++) {
        const x = pathX(zc) + R(-9, 9), top = baseY(zc - 1), len = R(1.5, 4);
        solidLog.push({ kind: 'rank', x, z: zc + 1.1, y: baseY(zc + 1), r: 0.3, h: 0.5, soft: true });   // hangende rank: doorloopbaar
        addStatic(GEO.cylLo, { p: [x, top - len / 2, zc + 1.1], s: [0.04, len, 0.04], c: '#2f8a6a', e: '#1f5a4a', ei: 0.3 });
        addStatic(GEO.sphereLo, { p: [x, top - len, zc + 1.15], s: 0.14, c: '#000000', e: pick(['#ff6ad5', '#fff3a0', '#c86aff']), ei: 1.5 });
      }
    }
  }

  // =====================================================================
  //  (7) KRISTALGROT  (z -196 … -235)
  // =====================================================================
  let barrierTop2 = 19.6;
  {
    for (let z = -200; z >= -232; z -= 6.4) {
      const cx = pathX(z), y = 18.5, span = 7.2, hgt = 7.5;
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(cx - span - 1, y - 1, z), new THREE.Vector3(cx - span, y + hgt * 0.6, z + 0.3),
        new THREE.Vector3(cx - 3, y + hgt, z - 0.2), new THREE.Vector3(cx + 3, y + hgt * 1.02, z + 0.2), new THREE.Vector3(cx + span, y + hgt * 0.6, z - 0.3), new THREE.Vector3(cx + span + 1, y - 1, z)]);
      addStatic(new THREE.TubeGeometry(curve, 30, 1.3, 7, false), { ...rockColor('#241a52', '#3a2a7a', '#b04aff') }, 'vcflat');
      // poten van de grotboog: stevig (de buis is 1.3 m dik)
      for (const sd of [-1, 1]) { const lx = cx + sd * (span + 0.15); if (reachable(lx, z, 1.75, y)) { cyl(lx, z, 1.35, y - 2, Math.max(y + 3.4, G(lx, z) + 3), 'archleg'); solidLog.push({ kind: 'grotboog', x: lx, z, y, r: 1.3, h: 3.4 }); } }
      for (let k = 0; k < 4; k++) {
        const p = curve.getPoint(R(0.25, 0.75));
        envProp('Crystal', { size: R(0.8, 1.6), color: pick([0xb04aff, 0x5fd8ff, 0xff6ad5]) }, p.x, p.z, { y: p.y - 1.4, tilt: 0.5 });
      }
      for (let k = 0; k < 6; k++) {
        const p = curve.getPoint(R(0.3, 0.7)), len = R(0.5, 1.6);
        addStatic(GEO.cone, { p: [p.x, p.y - 1.2 - len / 2, p.z + R(-0.5, 0.5)], s: [0.18, len, 0.18], r: [Math.PI, 0, 0], c: '#c8a8ff', e: pick(['#b04aff', '#5fd8ff', '#ff6ad5']), ei: 0.9 }, 'vcflat');
      }
    }
    // kristalbarrières (overspringen)
    const barrier = (z, h) => {
      const cx = pathX(z), hw = halfW(z) + 1.5, y = 18.5;
      for (let x = -hw; x <= hw; x += 0.55) {
        const hh = h * R(0.75, 1);
        addStatic(GEO.cone, { p: [cx + x, y + hh / 2 - 0.05, z + R(-0.25, 0.25)], s: [0.32, hh, 0.32], r: [R(-0.25, 0.25), R(0, 3), R(-0.25, 0.25)], c: '#d8c0ff', e: pick(['#b04aff', '#5fd8ff', '#ff6ad5']), ei: 0.8 }, 'vcflat');
      }
      box(cx - hw, y - 1, z - 0.45, cx + hw, y + h - 0.1, z + 0.45, { tag: 'barrier' });
      return y + h - 0.1;
    };
    barrier(-209.5, 1.15);
    barrierTop2 = barrier(-223.5, 1.25);
    // kristalpilaren (slalom)
    for (const [ox, z, c] of [[-2.2, -215.5, 0x5fd8ff], [2.4, -218.5, 0xff6ad5], [-1.0, -229, 0xb04aff]]) {
      const x = pathX(z) + ox;
      const r = envProp('Crystal', { size: 3.2, color: c }, x, z, { y: 18.5, colTag: 'pillar' });   // auto: zijkristallen (horen bij de slalompilaar)
      if (!r) addStatic(GEO.cone, { p: [x, 20, z], s: [0.9, 3.5, 0.9], c: '#c8a8ff', e: '#b04aff' }, 'vcflat');
      cyl(x, z, 0.9, 17, 22.5, 'pillar');
    }
    const L = new THREE.PointLight(0xb05aff, 40, 34, 1.4); L.position.set(pathX(-217), 23, -217); root.add(L);
    lights.push({ l: L, base: 40, f: 1.3 });
    for (const [ox, z] of [[-5.6, -206], [5.6, -213], [-5.6, -221], [5.6, -228]]) {
      const x = pathX(z) + ox; addSpiralDecal(new THREE.Vector3(x, 20.6, z), 2.2, ox < 0 ? Math.PI / 2 : -Math.PI / 2);
    }
  }

  // =====================================================================
  //  (8) REUZENBOOM met nest + SPIRAALPOORT (doel)
  // =====================================================================
  const treePos = new THREE.Vector3(pathX(-274), 18.5, -274);
  const portalPos = new THREE.Vector3(pathX(-259), G(pathX(-259), -259), -259);
  const portalR = 4.6;
  let portal = null;
  {
    const t = envProp('Tree', { height: 36, trunkRadius: 3.4, canopyColor: 0x6a3fd0 }, treePos.x, treePos.z, { y: treePos.y - 0.3, rotY: 0.4 });   // auto: wortels
    if (!t) {
      addStatic(GEO.cyl, { p: [treePos.x, treePos.y + 15, treePos.z], s: [3, 30, 3], ...barkCol });
      addStatic(GEO.sphere, { p: [treePos.x, treePos.y + 32, treePos.z], s: [14, 7, 14], c: '#4a2fa0', e: '#2a1a6a', ei: 0.4 }, 'vcflat');
    }
    cyl(treePos.x, treePos.z, 3.6, 0, 80, 'trunk');
    // tak met nest
    const nestP = new THREE.Vector3(treePos.x + 2.5, treePos.y + 19, treePos.z + 6.2);
    {
      const a = new THREE.Vector3(treePos.x, nestP.y - 2.5, treePos.z), b = nestP.clone().add(new THREE.Vector3(0, -0.8, 0));
      const mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a), len = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(0.7, len, 0.7));
      addStatic(GEO.cyl, { m, ...barkCol });
    }
    const nestG = new THREE.TorusGeometry(3.0, 1.15, 8, 26); nestG.rotateX(Math.PI / 2);
    const TW1 = new THREE.Color('#6a4a3a'), TW2 = new THREE.Color('#8a6a4a'), TWG = new THREE.Color('#ffb03a');
    addStatic(nestG, { p: nestP, s: [1, 0.75, 1], cf: (x, y, z, o) => o.copy(Math.sin(Math.atan2(z, x) * 30 + y * 9) > 0 ? TW1 : TW2),
      ef: (x, y, z, o) => { if (Math.sin(x * 7 + z * 5) > 0.9) o.copy(TWG).multiplyScalar(0.3); else o.setRGB(0, 0, 0); } });
    addStatic(GEO.cyl, { p: [nestP.x, nestP.y - 0.5, nestP.z], s: [2.6, 0.5, 2.6], c: '#4a3428' });
    for (const [dx, dz, c] of [[-0.8, 0.3, '#bfe8ff'], [0.7, -0.4, '#ffd0f4'], [0.1, 0.9, '#fff3a0']]) addStatic(GEO.sphere, { p: [nestP.x + dx, nestP.y + 0.3, nestP.z + dz], s: [0.7, 0.9, 0.7], c, e: c, ei: 0.45 });
    // grote kleurige veren (van de reuzenvogel) in het nest en langs de route
    const featherG = new THREE.PlaneGeometry(0.9, 4.5, 1, 6);
    { const p = featherG.attributes.position; for (let i = 0; i < p.count; i++) { const v = (p.getY(i) + 2.25) / 4.5; p.setX(i, p.getX(i) * Math.sin(Math.min(1, v * 1.2) * Math.PI * 0.95 + 0.1)); p.setZ(i, v * v * 0.8); } featherG.translate(0, 2.25, 0); }
    const FC = [['#ff4a8a', '#ffe14a'], ['#3ad8ff', '#7a4cff'], ['#ff8a2a', '#ff3a4a'], ['#3dff6a', '#3ad8ff'], ['#c86aff', '#ff6ad5'], ['#ffe14a', '#ff8a2a']];
    const featherCol = (c1, c2) => { const A = new THREE.Color(c1), B2 = new THREE.Color(c2);
      return { cf: (x, y, z, o) => o.copy(A).lerp(B2, y / 4.5), ef: (x, y, z, o) => o.copy(B2).multiplyScalar(0.35 * Math.max(0, y) / 4.5) }; };
    for (let k = 0; k < 6; k++) {
      const a = -0.9 + k * 0.4;
      addStatic(featherG, { p: [nestP.x + Math.sin(a) * 2.6, nestP.y + 0.2, nestP.z + Math.cos(a) * 2.6], r: [0.5, a, 0], order: 'YXZ', ...featherCol(FC[k][0], FC[k][1]) }, 'vcds');
    }
    for (const [ox, z, ci] of [[3, -20, 0], [-4, -61, 1], [5, -101, 2], [-3, -137, 3], [3, -192, 4], [-2.5, -238, 5], [4, -246, 0]]) {
      const x = pathX(z) + ox;
      solidLog.push({ kind: 'veer', x, z, y: G(x, z), r: 2.7, h: 0.5, soft: true });   // platte veer op de grond: zacht
      addStatic(featherG, { p: [x, G(x, z) + 0.06, z], r: [-Math.PI / 2 + 0.06, R(0, TAU), 0], order: 'YXZ', s: 0.55, ...featherCol(FC[ci][0], FC[ci][1]) }, 'vcds');
    }

    // --- spiraalpoort ---
    if (has('createSpiralPortal')) {
      portal = safe('createSpiralPortal', () => env.createSpiralPortal({ radius: portalR, color: 0xc9a8ff }));
      if (portal?.group) { portal.group.position.copy(portalPos).add(new THREE.Vector3(0, 0.6, 0)); root.add(portal.group); }
      else portal = null;
    }
    if (!portal) {
      const grp = new THREE.Group(); grp.position.copy(portalPos).add(new THREE.Vector3(0, portalR + 0.6, 0));
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(portalR * 2.3, portalR * 2.3), spiralMaterial(0xf6eeff, 0x9a6aff, 1.0, 2));
      grp.add(disc);
      const disc2 = new THREE.Mesh(new THREE.PlaneGeometry(portalR * 3.2, portalR * 3.2), spiralMaterial(0xff9ae8, 0x5a3aff, 0.35, 3));
      disc2.position.z = -0.3; grp.add(disc2);
      root.add(grp);
      portal = { group: grp, update(dt, t) { disc.rotation.z = -t * 0.25; disc2.rotation.z = t * 0.12; } };
    }
    // stenen ring-boog om de poort met gloeiende runen
    {
      const RG = new THREE.Color('#c8a8ff'), RD = new THREE.Color('#1a0f40');
      const ring = new THREE.TorusGeometry(portalR * 1.1, 0.45, 8, 44, Math.PI * 1.25); ring.rotateZ(-Math.PI * 0.125);
      addStatic(ring, { p: [portalPos.x, portalPos.y + portalR + 0.6, portalPos.z - 0.2], ...rockColor('#3a2a7a', '#5a4ab0'),
        ef: (x, y, z, o) => { if (Math.sin(Math.atan2(y, x) * 14) > 0.7 && z > 0.2) o.copy(RG).multiplyScalar(0.9); else o.copy(RD); } }, 'vcflat');
    }
    // draaiende vonkjes rond de poort (GPU)
    {
      const N = 320, pos = new Float32Array(N * 3), ph = new Float32Array(N), col = new Float32Array(N * 3);
      const cs = ['#ffffff', '#e0c8ff', '#ff9ae8', '#9fe8ff', '#c86aff'].map((h) => new THREE.Color(h));
      for (let i = 0; i < N; i++) { pos[i * 3] = R(0.2, 1.45) * portalR; pos[i * 3 + 1] = R(0, TAU); pos[i * 3 + 2] = R(-0.8, 0.8); ph[i] = R(0.3, 1.4); const c = pick(cs); col.set([c.r, c.g, c.b], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSp', new THREE.BufferAttribute(ph, 1)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: time, uC: { value: new THREE.Vector3(portalPos.x, portalPos.y + portalR + 0.6, portalPos.z) } },
        vertexShader: `attribute float aSp; attribute vec3 aCol; uniform float uTime; uniform vec3 uC; varying vec3 vCol; varying float vA;
          void main(){ float r = position.x * (0.92 + 0.08 * sin(uTime * 2.0 + aSp * 9.0)); float a = position.y + uTime * aSp * (1.6 - r * 0.12);
            vec3 p = uC + vec3(cos(a) * r, sin(a) * r, position.z + sin(uTime * 1.3 + aSp * 7.0) * 0.3);
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(110.0 / -mv.z, 1.5, 22.0);
            vCol = aCol; vA = 0.5 + 0.5 * sin(uTime * 4.0 + aSp * 20.0); }`,
        fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vCol * a * a * (0.4 + vA), 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.name = 'poortvonken'; root.add(pts);
    }
    for (const sd of [-1, 1]) {
      const x = portalPos.x + sd * (portalR + 0.9);
      addStatic(pick(ROCKS), { p: [x, portalPos.y + 0.6, portalPos.z], s: [1.1, 1.6, 1.1], ...rockColor('#3a2a7a', '#5a4ab0') }, 'vcflat');
      cyl(x, portalPos.z, 1.2, portalPos.y - 1, portalPos.y + 1.8, 'portalrock');
    }
    addSpiralDecal(new THREE.Vector3(portalPos.x, portalPos.y + 0.07, portalPos.z + 3.2), 7, 0, -Math.PI / 2);
    // enorme paddenstoelen rond de eindplek
    for (const [ox, z, h, cr, col] of [[-11, -244, 10, 4.5, 0xff4ad0], [11.5, -262, 12, 5, 0xb04aff], [-12, -268, 8, 3.6, 0xff8a2a]]) {
      const x = pathX(z) + ox; const r = envProp('Mushroom', { height: h, capRadius: cr, color: col, glow: 0.9 }, x, z);
      if (r) cyl(x, z, Math.max(0.5, cr * 0.18), G(x, z) - 1, G(x, z) + h * 0.8, 'mushstem');
    }
    // waterval van beek D uit de linker heuvel + stapstenen
    const S = STREAMS[3], p0 = S.pts[0], p1 = S.pts[1], yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    const wx = p0.x - Math.sin(yaw) * 1.3, wz = p0.z - Math.cos(yaw) * 1.3;
    addFall(wx, wz, p0.s + 6.5, p0.s - 0.04, 2.4, yaw, 0.6);
    for (let k = 0; k < 6; k++) addRock(wx - Math.sin(yaw) * 2 + Math.cos(yaw) * (k - 2.5) * 1.3, wz - Math.cos(yaw) * 2 - Math.sin(yaw) * (k - 2.5) * 1.3, R(1.4, 2.4), R(2.5, 4.5), 1.8, { y: p0.s - 0.4 + (k % 2) * 1.5, color: '#2a2860' });
    const stonesD = [];
    for (let z = -243; z > -258; z -= 0.25) {
      const x = pathX(z) + 0.4, r = streamDist(S, x, z);
      if (r.d < S.width * 0.5 + 0.3 && (!stonesD.length || stonesD[stonesD.length - 1].z - z > 1.55)) stonesD.push({ x, z, s: r.s });
    }
    for (const st of stonesD) {
      const top = st.s + 0.4;
      addStatic(GEO.cyl, { p: [st.x, top - 0.4, st.z], s: [0.7, 0.8, 0.65], ...rockColor('#4a4690', '#5a8ad0', '#5fd8ff') }, 'vcflat');
      cyl(st.x, st.z, 0.64, top - 1.2, top, 'stone');
      st.top = top;
    }
    S.stones = stonesD;
  }
  const goal = { position: portalPos.clone(), radius: 2.6 };

  // =====================================================================
  //  PORTAALTJES bouwen (zie PORTAL_DEFS): spiraal + stenen ring + stapvlak + vonkenring + bordje
  // =====================================================================
  const portals = [];
  const portalFx = [];          // { handle, sign, pos, baseY }
  {
    const padGeos = [], sparkN = 70;
    const spPos = [], spPar = [], spCol = [];
    for (const d of PORTAL_DEFS) {
      if (d.name !== 'Zwammendorp') continue;   // tussendoor-portalen eruit (geen sluiproutes meer): alleen terug naar het dorp
      const gy = G(d.fx, d.fz), py = G(d.px, d.pz), col = new THREE.Color(d.color);
      const nX = Math.sin(d.yaw), nZ = Math.cos(d.yaw);       // normaal van het poortje (naar het pad)
      const tX = Math.cos(d.yaw), tZ = -Math.sin(d.yaw);      // langs het vlak van het poortje
      const lift = 0.25, cY = gy + lift + PORTAL_R;           // middelpunt van de spiraal
      // 1) draaiende spiraal (env), anders eigen shader-schijf
      let h = has('createSpiralPortal') ? safe('createSpiralPortal', () => env.createSpiralPortal({ radius: PORTAL_R, color: d.color })) : null;
      if (h?.group) { h.group.position.set(d.fx, gy + lift, d.fz); h.group.rotation.y = d.yaw; root.add(h.group); }
      else {
        const grp = new THREE.Group(); grp.position.set(d.fx, cY, d.fz); grp.rotation.y = d.yaw;
        const disc = new THREE.Mesh(new THREE.PlaneGeometry(PORTAL_R * 2.2, PORTAL_R * 2.2), spiralMaterial(0xffffff, d.color, 1, 2)); grp.add(disc); root.add(grp);
        h = { group: grp, update(dt, t) { disc.rotation.z = -t * 0.8; } };
      }
      lod.push({ o: h.group, zMin: d.fz - 2, zMax: d.fz + 2, dist: 75 });
      // 2) stenen ring met gloeiende runen in de portaalkleur + twee voetstenen (met botsing)
      const RG = col.clone(), RD = new THREE.Color('#140c36');
      const ring = new THREE.TorusGeometry(PORTAL_R * 1.13, 0.17, 7, 36);
      addStatic(ring, { p: [d.fx, cY, d.fz], r: [0, d.yaw, 0], ...rockColor('#3a2a7a', '#5a4ab0'),
        ef: (x, y, z, o) => { if (Math.sin(Math.atan2(y, x) * 10) > 0.55) o.copy(RG).multiplyScalar(0.95); else o.copy(RD); } }, 'vcflat');
      // dun plaatje langs de ring: je loopt niet van achteren door de stenen ring (van voren teleporteer je al op het stapvlak)
      box(d.fx - Math.abs(tX) * PORTAL_R * 1.3 - Math.abs(nX) * 0.2, gy - 1, d.fz - Math.abs(tZ) * PORTAL_R * 1.3 - Math.abs(nZ) * 0.2,
        d.fx + Math.abs(tX) * PORTAL_R * 1.3 + Math.abs(nX) * 0.2, cY + PORTAL_R * 1.3, d.fz + Math.abs(tZ) * PORTAL_R * 1.3 + Math.abs(nZ) * 0.2, { tag: 'portalframe' });
      for (const sd of [-1, 1]) {
        const fx = d.fx + tX * sd * PORTAL_R * 1.05, fz = d.fz + tZ * sd * PORTAL_R * 1.05;
        addStatic(pick(ROCKS), { p: [fx, gy + 0.2, fz], s: [0.42, 0.55, 0.42], ...rockColor('#3a2a7a', '#5a4ab0') }, 'vcflat');
        cyl(fx, fz, 0.4, gy - 1, gy + 0.62, 'portalfoot');
      }
      // 3) stapvlak (rond, gloeiend, ringen trekken naar binnen) + stenen rand
      const pad = new THREE.CircleGeometry(1.15, 32); pad.rotateX(-Math.PI / 2); pad.translate(d.px, py + 0.07, d.pz);
      const n = pad.attributes.position.count, ca = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) ca.set([col.r, col.g, col.b], i * 3);
      pad.setAttribute('aCol', new THREE.BufferAttribute(ca, 3)); padGeos.push(pad);
      const rim = new THREE.TorusGeometry(1.2, 0.09, 5, 32); rim.rotateX(Math.PI / 2);
      addStatic(rim, { p: [d.px, py + 0.03, d.pz], c: '#4a3a90', e: d.color, ei: 0.35 }, 'vcflat');
      // 4) vonkenring rond het stapvlak (GPU)
      for (let k = 0; k < sparkN; k++) {
        spPos.push(d.px, py, d.pz);
        spPar.push(rng() * TAU, 0.95 + rng() * 0.35, rng(), 0.5 + rng() * 1.2);
        const c = rng() < 0.35 ? new THREE.Color(0xffffff) : col; spCol.push(c.r, c.g, c.b);
      }
      // 5) zwevend bordje "→ naam"
      const tex = canvasTex(512, 128, (g, w, hh) => {
        g.clearRect(0, 0, w, hh);
        const r = 34; g.beginPath(); g.moveTo(r, 6); g.arcTo(w - 6, 6, w - 6, hh - 6, r); g.arcTo(w - 6, hh - 6, 6, hh - 6, r); g.arcTo(6, hh - 6, 6, 6, r); g.arcTo(6, 6, w - 6, 6, r); g.closePath();
        g.fillStyle = 'rgba(28,14,70,0.82)'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#' + col.getHexString(); g.stroke();
        g.font = 'bold 62px "Baloo 2", "Trebuchet MS", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = '#' + col.getHexString(); g.shadowBlur = 18; g.fillStyle = '#ffffff';
        g.fillText('\u2192 ' + d.name, w / 2, hh / 2 + 4, w - 40);
      }, false);
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sign.scale.set(2.9, 0.725, 1); sign.position.set(d.fx + nX * 0.3, cY + PORTAL_R + 0.95, d.fz + nZ * 0.3); sign.renderOrder = 6;
      root.add(sign); lod.push({ o: sign, zMin: d.fz - 1, zMax: d.fz + 1, dist: 45 });
      portalFx.push({ handle: h, sign, baseY: sign.position.y, pos: new THREE.Vector3(d.px, py, d.pz) });
      portals.push({
        position: new THREE.Vector3(d.px, py, d.pz), radius: 1.0,
        target: d.target.clone(), targetYaw: d.targetYaw, name: d.name, oneWay: true,
        color: d.color, frame: new THREE.Vector3(d.fx, gy, d.fz), hint: d.hint,
      });
    }
    // alle stapvlakken: één mesh
    const padMat = new THREE.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: 'attribute vec3 aCol; varying vec3 vCol; varying vec2 vUv; void main(){ vCol = aCol; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; varying vec3 vCol; varying vec2 vUv;
        void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
          float rings = pow(0.5 + 0.5 * sin(r * 17.0 + uTime * 5.0), 5.0) * (1.0 - r * 0.6);
          float rim = exp(-pow((r - 0.93) * 13.0, 2.0));
          float core = exp(-r * r * 5.0) * (0.55 + 0.25 * sin(uTime * 3.0));
          float sw = pow(max(0.0, sin(a * 5.0 - uTime * 2.4 + r * 7.0)), 10.0) * (1.0 - r) * 0.8;
          vec3 c = vCol * (rings * 0.75 + rim * 1.3 + core + sw) + vec3(1.0) * core * 0.35;
          gl_FragColor = vec4(c * smoothstep(1.0, 0.96, r), 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    if (padGeos.length) { const m = new THREE.Mesh(mergeGeometries(padGeos), padMat); m.name = 'portaal-stapvlakken'; m.renderOrder = 3; root.add(m); }
    // vonken: draaien in een spiraal omhoog rond het stapvlak
    if (spPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(spPos, 3)); g.setAttribute('aPar', new THREE.Float32BufferAttribute(spPar, 4)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(spCol, 3));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: time },
        vertexShader: `attribute vec4 aPar; attribute vec3 aCol; uniform float uTime; varying vec3 vCol; varying float vA;
          void main(){ float k = fract(aPar.z + uTime * 0.28 * aPar.w); float a = aPar.x + uTime * 1.3 * aPar.w + k * 3.0;
            float r = aPar.y * (1.0 - k * 0.35);
            vec3 p = position + vec3(cos(a) * r, 0.1 + k * 2.1, sin(a) * r);
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(55.0 / -mv.z, 1.0, 14.0); vCol = aCol; vA = sin(k * 3.14159); }`,
        fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vCol * a * a * vA * 1.6, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.name = 'portaal-vonken'; root.add(pts);
    }
    updaters.push((dt, t, pp) => {
      for (const f of portalFx) {
        const near = !pp || f.pos.distanceToSquared(pp) < 75 * 75;
        if (near) try { f.handle.update?.(dt, t); } catch { /* decoratief */ }
        f.sign.position.y = f.baseY + Math.sin(t * 1.6 + f.pos.z) * 0.08;
      }
    });
  }

  // =====================================================================
  //  Spiraalmotieven-mesh, watervallen-mesh, lichtschachten, mist, zwevende deeltjes
  // =====================================================================
  if (spiralGeos.length) {
    const m = new THREE.Mesh(mergeGeometries(spiralGeos), spiralMaterial(0xf0e0ff, 0x8a5aff, 0.8, 3));
    m.name = 'spiraaltjes'; root.add(m);
  }
  if (fallGeos.length) {
    const m = new THREE.Mesh(mergeGeometries(fallGeos), fallMat); m.name = 'watervallen'; m.renderOrder = 3; root.add(m);
    updaters.push((dt) => { fallTex.offset.y += dt * 1.1; });
  }
  updaters.push((dt) => { waterTex.offset.x += dt * 0.02; waterTex.offset.y -= dt * 0.012; });

  // lichtschachten (blauw-violette godsstralen)
  const shaftSpots = [[0, -19], [-2, -32], [3, -72], [-1, -112], [2, -135], [0, -180], [-2, -246], [2, -265]];
  const shaftHandles = [];
  if (has('createLightShafts')) {
    for (const [ox, z] of shaftSpots) {
      const h = safe('createLightShafts', () => env.createLightShafts({ count: 4, area: 14, height: 34, color: pick([0x8a9aff, 0x9a7aff, 0x7ab8ff]) }));
      if (h?.group) { const x = pathX(z) + ox; h.group.position.set(x, G(x, z) - 1, z); root.add(h.group); shaftHandles.push(h); }
    }
  }
  if (!shaftHandles.length) {
    const tex = canvasTex(64, 256, (g, w, h) => {
      const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gx; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const gy = g.createLinearGradient(0, 0, 0, h); gy.addColorStop(0, 'rgba(0,0,0,0.0)'); gy.addColorStop(0.25, 'rgba(0,0,0,0.9)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gy; g.fillRect(0, 0, w, h);
    }, false);
    const geos = [];
    for (const [ox, z] of shaftSpots) {
      for (let k = 0; k < 4; k++) {
        const x = pathX(z) + ox + R(-6, 6), zz = z + R(-6, 6), y = G(x, zz), w = R(1.5, 3.5), h = R(22, 34);
        for (const yaw of [0, Math.PI / 2]) {
          const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2 - 1, 0); g.rotateZ(R(-0.18, 0.18)); g.rotateY(yaw + R(-0.3, 0.3)); g.translate(x, y, zz); geos.push(g);
        }
      }
    }
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x7a7aff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.name = 'lichtschachten'; root.add(m);
    updaters.push((dt, t) => { mat.opacity = 0.13 + 0.04 * Math.sin(t * 0.7); });
  }

  // lage mist
  const mistHandles = [];
  const mistSpots = [[0, -21, 20, 10], [0, -40, 30, 30], [0, -82, 24, 34], [0, -134, 20, 14], [0, -214, 12, 34], [0, -258, 30, 40]];
  if (has('createMist')) {
    for (const [ox, z, w, d] of mistSpots) {
      const h = safe('createMist', () => env.createMist({ width: w, depth: d, color: 0x9a8aff }));
      if (h?.group) { const x = pathX(z) + ox; h.group.position.set(x, G(x, z) + 0.1, z); root.add(h.group); mistHandles.push(h); }
    }
  }
  if (!mistHandles.length) {
    const tex = canvasTex(256, 256, (g, w, h) => {
      for (let k = 0; k < 50; k++) { const x = Math.random() * w, y = Math.random() * h, r = 25 + Math.random() * 55;
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) g.fillRect(x - r + dx, y - r + dy, r * 2, r * 2); }
    });
    const geos = [];
    for (const [ox, z, w, d] of mistSpots) {
      for (const dy of [0.35, 1.1]) {
        const x = pathX(z) + ox, g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, G(x, z) + dy, z);
        const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 18 + dy, uv.getY(i) * d / 18);
        geos.push(g);
      }
    }
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x8a7aff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.name = 'grondmist'; root.add(m);
    updaters.push((dt) => { tex.offset.x += dt * 0.012; tex.offset.y += dt * 0.004; });
  }

  // zwevende lichtdeeltjes (paars/roze/wit/goud) — volledig op de GPU geanimeerd
  {
    const N = 2600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), ph = new Float32Array(N), sz = new Float32Array(N);
    const cols = ['#c86aff', '#ff6ad5', '#ffffff', '#b8a8ff', '#fff3a0', '#ffb8f0', '#7a9aff', '#ffd84a'].map((h) => new THREE.Color(h));
    for (let i = 0; i < N; i++) {
      const z = R(Z_BOT + 8, VZ - 1), x = pathX(z) + R(-1, 1) * (halfW(z) + 4);
      const g = inChasm(x, z) ? R(-14, 8) : G(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = g + Math.pow(rng(), 1.6) * 9 + 0.2; pos[i * 3 + 2] = z;
      const c = pick(cols); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; ph[i] = R(0, 100); sz[i] = R(0.05, 0.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1)); g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: `attribute vec3 aCol; attribute float aPh; attribute float aSize; uniform float uTime; varying vec3 vCol; varying float vA;
        void main(){ vec3 p = position; p.x += sin(uTime*0.35 + aPh)*0.8; p.y += sin(uTime*0.5 + aPh*1.7)*0.6; p.z += cos(uTime*0.3 + aPh*1.3)*0.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * 420.0 / -mv.z, 1.0, 28.0); vCol = aCol; vA = 0.45 + 0.55 * pow(0.5 + 0.5*sin(uTime*1.8 + aPh*3.0), 2.0); }`,
      fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a; gl_FragColor = vec4(vCol * a * vA * 1.4, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.name = 'zweefdeeltjes'; root.add(pts);
  }

  // vuurvliegjes (env) langs de hele route — goud en roze
  const fireflies = [];
  if (has('createFireflies')) {
    for (const [ox, z, r, n, dy, h] of [[0, -17, 10, 110, 0, 6], [0, -38, 16, 150, 0, 5], [2, -80, 13, 140, 0, 6], [0, -116, 11, 110, 0, 9],
      [0, -155, 13, 140, -8, 16], [0, -182, 10, 110, 8, 12], [0, -216, 8, 100, 0, 6], [0, -258, 16, 200, 0, 9]]) {
      const x = pathX(z) + ox, y = (z < CH0 && z > CH1 ? 8 : G(x, z)) + dy;
      const f = safe('createFireflies', () => env.createFireflies(scene, { count: n, center: new THREE.Vector3(x, y, z), radius: r, height: h, size: 0.2,
        colors: z > -20 ? [0xfff3a0, 0xffd84a, 0xffc070, 0xc9a8ff, 0xb07aff, 0x9fe8ff] : [0xfff3a0, 0xffd84a, 0xff6ad5, 0xffb8f0, 0xc8ff7a] }));   // dorpsrand: warm goud → violet
      if (f) fireflies.push(f);
    }
  }
  // waterdruppels bij watervallen
  const drops = has('createWaterDrops') ? safe('createWaterDrops', () => env.createWaterDrops(scene, { max: 360 })) : null;

  // kikkers bij het water
  if (has('createFrog')) {
    const SB = STREAMS[1], SD = STREAMS[3];
    const bank = (S, i, t, sd, off = 0.9) => { const a = S.pts[i], b = S.pts[i + 1]; const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      const nx = (-dz / L) * sd, nzz = (dx / L) * sd;
      return [a.x + dx * t + nx * (S.width * 0.5 + off), a.z + dz * t + nzz * (S.width * 0.5 + off), Math.atan2(-nx, -nzz)]; };
    const spots = [bank(SA, 1, 0.5, 1), bank(SA, 2, 0.3, -1), bank(SA, 5, 0.6, -1), bank(SB, 3, 0.5, -1), bank(SB, 6, 0.4, 1), bank(SD, 2, 0.5, 1), bank(SD, 4, 0.4, -1)];
    const pd = PONDS[0];
    spots.push([pd.x + 1.2, pd.z - 0.8, 0.6, pd.s + 0.1], [pd.x - 1.5, pd.z + 1.4, 2.5, pd.s + 0.1]);
    for (const [x, z] of [[pd.x + 1.2, pd.z - 0.8], [pd.x - 1.5, pd.z + 1.4]]) addStatic(GEO.cyl, { p: [x, pd.s + 0.06, z], s: [0.75, 0.04, 0.75], c: '#2fa06a', e: '#1f6a4a', ei: 0.3 });
    const fcols = [0x3fbf5a, 0x3fd8c8, 0x7a6aff, 0xff6ad5, 0x5fbf3a, 0x3fbf5a, 0xffb03a, 0x3fd8c8, 0xb04aff];
    spots.forEach(([x, z, yaw, y], i) => {
      const gy = y ?? G(x, z);
      const f = safe('createFrog', () => env.createFrog(scene, { position: new THREE.Vector3(x, gy, z), rotationY: yaw, color: fcols[i % fcols.length], size: 1.3 }));
      if (f) frogs.push(f);
    });
  }

  // =====================================================================
  //  STENEN EN ROTSEN — bouwen (zie plan hierboven)
  // =====================================================================
  {
    const stoneSpots = [...(SA.stones || []), ...(STREAMS[3].stones || [])];
    const frogSpots = frogs.map((f) => f.group?.position).filter(Boolean);
    let nRocks = 0;
    for (const q of rockPlan) {
      const { x, z, size, squash } = q;
      if (stoneSpots.some((st) => Math.hypot(x - st.x, z - st.z) < 1.2 + size)) continue;
      if (frogSpots.some((f) => Math.hypot(x - f.x, z - f.z) < 0.9 + size)) continue;
      if (nearForestGate(x, z, size * 0.8)) { rng(); rng(); rng(); rng(); continue; }   // bospoort-steel (rng gelijk houden)
      // laagste grond onder de voet → niet zweven op een helling
      let gy = G(x, z);
      for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + 0.4, h = groundH(x + Math.cos(a) * size * 0.7, z + Math.sin(a) * size * 0.7); if (h != null) gy = Math.min(gy, h); }
      const sink = size * 0.12 * squash;
      const r = envProp('Rock', { size, color: q.color, moss: q.moss }, x, z, { y: gy, sink, squash, collide: false });
      if (!r) continue;
      nRocks++;
      const top = r.box.max.y, h = top - gy;
      const fp = slabFootprint(r.obj, gy, 0.1, 2.0);                       // gemeten voet op lijfhoogte
      const fpr = Math.max(size, (fp.rmax || 0) * 0.95);   // straal van de wijdste gemeten vertex rond het midden
      const rr = Math.max(0.12, Math.min(fpr, Math.abs(x - pathX(z)) - CLEAR));   // padstrook (±3.3 m) blijft vrij
      solidLog.push({ kind: 'Rock', x, z, y: gy, r: Math.max(size * 0.85, fp.r || 0), h });
      if (h > 0.25 && reachable(x, z, rr + 0.35, gy)) {   // elke steen hoger dan ~25 cm is stevig (≤ 0.45 m: opstapbaar)
        // botsing: cilinder; bovenkant = gemiddelde oppervlaktehoogte binnen de stavoet-zone
        let st = 0, n = 0;
        for (const [ox, oz] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]) {
          const v = surfaceTop(r.obj, x + ox * size, z + oz * size, 0, 0, 1); if (v != null) { st += v; n++; }
        }
        const colTop = n ? st / n : top - 0.15 * size * squash;
        cyl(x, z, rr, gy - 1, colTop, 'rock');
        visualChecks.push({ n: 'rots@' + z.toFixed(1), visualTop: surfaceTop(r.obj, x, z, 0, 0, 1) ?? top, colTop, tol: 0.25 * size });
      }
      decorLog.push({ kind: 'rots', x, z, r: size, big: size > 0.45 });
    }
    // gloeiende kiezelringetjes rond elke spuugplant zodat je ze van ver ziet staan
    for (const m of monsterSpawns) {
      if (m.type !== 'spitter') continue;
      const { x, z } = m.position;
      for (let k = 0; k < 9; k++) {
        const a = k * TAU / 9 + 0.2, rad = 1.05 + 0.12 * Math.sin(k * 2.3), px2 = x + Math.cos(a) * rad, pz2 = z + Math.sin(a) * rad;
        addStatic(GEO.rock, { p: [px2, G(px2, pz2) + 0.03, pz2], s: [0.11, 0.07, 0.11], r: [0, k, 0], c: '#1a2a1a', e: k % 2 ? '#b8ff5a' : '#5affb0', ei: 1.2 }, 'vcflat');
      }
      decorLog.push({ kind: 'spuugplant-ring', x, z, r: 0, big: false });
    }
    stats.rocks = nRocks;
  }

  // =====================================================================
  //  Gloedjes (sprites uit env-props) → één billboard-mesh
  // =====================================================================
  if (halos.length) {
    const n = halos.length, pos = new Float32Array(n * 12), cor = new Float32Array(n * 8), col = new Float32Array(n * 12), idx = [];
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    halos.forEach((h, i) => {
      for (let k = 0; k < 4; k++) {
        pos.set([h.p.x, h.p.y, h.p.z], (i * 4 + k) * 3);
        cor.set([corners[k][0] * h.s, corners[k][1] * h.s], (i * 4 + k) * 2);
        col.set([h.c.r, h.c.g, h.c.b], (i * 4 + k) * 3);
      }
      const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCorner', new THREE.BufferAttribute(cor, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const tex = (has('makeGlowTexture') && safe('glowtex', () => env.makeGlowTexture('#ffffff', 'rgba(255,255,255,0)'))) || glowDotTex();
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uTime: time },
      vertexShader: `attribute vec2 aCorner; attribute vec3 aCol; varying vec2 vUv; varying vec3 vCol; uniform float uTime;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float pul = 1.0 + 0.08 * sin(uTime * 1.5 + position.x * 0.7 + position.z * 0.3);
          mv.xy += aCorner * pul; gl_Position = projectionMatrix * mv; vUv = aCorner / max(0.001, length(aCorner) * 1.41421) + 0.5; vCol = aCol; }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vCol; void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(vCol * t.rgb * t.a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(g, mat); m.name = 'gloedjes'; m.frustumCulled = false; m.renderOrder = 4; root.add(m);
  }

  // =====================================================================
  //  Statische pool → meshes
  // =====================================================================
  let staticMeshes = 0;
  for (const [key, e] of pool) {
    let g = null;
    try { g = mergeAll(e.geos); } catch (err) { console.warn('[world] merge', key, err); }
    if (!g) { // reserve: los toevoegen
      for (const gg of e.geos) { const m = new THREE.Mesh(gg, e.mat); m.matrixAutoUpdate = false; root.add(m); staticMeshes++; }
      continue;
    }
    const m = new THREE.Mesh(g, e.mat); m.matrixAutoUpdate = false; m.receiveShadow = !key.startsWith('sp|');
    m.name = 'static:' + key.slice(0, 40); root.add(m); staticMeshes++;
    lod.push({ o: m, zMin: g.boundingBox.min.z, zMax: g.boundingBox.max.z, dist: 125 });
    if (e.geos.length > 1) for (const gg of e.geos) gg.dispose();
  }
  root.updateMatrixWorld(true);

  // =====================================================================
  //  NPC's, monsters, bolletjes, checkpoints
  // =====================================================================
  const O = (x, z, y) => ({ position: new THREE.Vector3(x, y ?? G(x, z), z) });
  const stA = SA.stones?.[Math.floor((SA.stones.length - 1) / 2)];
  const plD = platforms[3]?.base;
  const orbs = [
    O(ORB_GROUND[0][0], ORB_GROUND[0][1]),
    stA ? O(stA.x, stA.z, stA.top) : O(pathX(-42), -42),        // op een stapsteen
    O(PONDS[0].x - 1.5, PONDS[0].z + 1.4, PONDS[0].s + 0.1),   // op een lelieblad
    O(ORB_GROUND[1][0], ORB_GROUND[1][1]),                      // onder de wortelboog
    O(pathX(-82) - 3, -82, logTops[-82]),                       // op een stam
    O(pileX - 0.5, pileZ - 0.6, pileTop),                       // op de rotsstapel
    O(pathX(-116.2) + 2.2, -116.2, 5.0),                        // op hoed 3
    O(bonusCap[0], bonusCap[1], bonusCap[2]),                   // verstopte hoge hoed
    plD ? O(plD.x, plD.z, 8.0) : O(pathX(-160), -160, 8),       // midden boven de kloof
    O(ORB_GROUND[2][0], ORB_GROUND[2][1]),                      // hoek van trede 1
    O(ORB_GROUND[3][0], ORB_GROUND[3][1]),                      // bovenaan de treden
    O(pathX(-223.5), -223.5, barrierTop2),                      // op de kristalbarrière
    O(ORB_GROUND[4][0], ORB_GROUND[4][1]),                      // grotnis
    O(ORB_GROUND[5][0], ORB_GROUND[5][1]),                      // bij de wortels van de reuzenboom
    O(ORB_GROUND[6][0], ORB_GROUND[6][1]),
  ];
  const checkpoints = [
    { position: P(0, -58), radius: 3 },
    { position: P(1, -130.5), radius: 3 },
    { position: P(0, -170.5), radius: 3 },
    { position: P(0, -197), radius: 3 },
  ];

  // route-punten voor de begaanbaarheidstest (de testpagina leest level.debug)
  const route = [];
  route.push({ n: 'spawn', p: spawn.clone() });
  route.push({ n: 'voor beek', p: P(0, -33) });
  for (const st of SA.stones || []) route.push({ n: 'stapsteen', p: new THREE.Vector3(st.x, st.top, st.z) });
  route.push({ n: 'na beek', p: P(0, -50) });
  for (const z of [-66, -72, -82, -89, -97]) { route.push({ n: 'voor hindernis ' + z, p: P(0, z + 1.6) }); route.push({ n: 'na hindernis ' + z, p: P(0, z - 1.6) }); }
  route.push({ n: 'voet trap', p: P(2.6, -106) });
  for (const c of capTops.slice(0, 5)) route.push({ n: 'hoed ' + c.top, p: new THREE.Vector3(c.x, c.top, c.z) });
  route.push({ n: 'richel', p: P(0.9, -127.6) });
  route.push({ n: 'kloofrand', p: P(0, -141.7) });
  for (const pl of platforms) route.push({ n: 'blad', p: pl.base.clone(), moving: pl.d.ax > 0 || pl.d.ay > 0 });
  route.push({ n: 'overkant', p: P(-0.4, -168.4) });
  pads.forEach((pd, i) => { route.push({ n: 'bloem ' + (i + 1), p: new THREE.Vector3(pd.x, pd.top, pd.z), bounce: true }); route.push({ n: 'trede ' + (i + 1), p: P(pd.x - pathX(pd.z), pd.z - 3.6) }); });
  route.push({ n: 'grot in', p: P(0, -205) });
  route.push({ n: 'voor barrière 1', p: P(0, -208) }); route.push({ n: 'na barrière 1', p: P(0, -211) });
  route.push({ n: 'voor barrière 2', p: P(0, -222) }); route.push({ n: 'na barrière 2', p: P(0, -225) });
  route.push({ n: 'eindplek', p: P(0, -238) });
  route.push({ n: 'doel', p: goal.position.clone() });

  // =====================================================================
  //  update()
  // =====================================================================
  const tmp = new THREE.Vector3();
  let tAcc = 0;
  function update(dt, t, playerPos) {
    if (!(dt > 0)) dt = 0; if (dt > 0.1) dt = 0.1;
    if (playerPos) for (const L of lod) { const d = Math.max(0, L.zMin - playerPos.z, playerPos.z - L.zMax); L.o.visible = d < L.dist; }
    tAcc = t ?? (tAcc + dt); time.value = tAcc;
    // bewegende bladeren (collider min/max + vel)
    for (const pl of platforms) {
      const d = pl.d, w = TAU / d.per;
      pl.prev.copy(pl.mesh.position);
      pl.mesh.position.set(pl.base.x + Math.sin(tAcc * w + d.ph) * d.ax, pl.base.y + Math.sin(tAcc * w + d.ph) * d.ay, pl.base.z);
      if (d.rot) pl.mesh.rotation.y = tAcc * 0.25;
      else pl.mesh.rotation.z = Math.sin(tAcc * 1.3 + d.ph) * 0.03;
      const p = pl.mesh.position;
      pl.col.min.set(p.x - 1.6, p.y - 0.4, p.z - 1.6); pl.col.max.set(p.x + 1.6, p.y, p.z + 1.6);
      if (dt > 0) pl.col.vel.copy(p).sub(pl.prev).divideScalar(dt); else pl.col.vel.set(0, 0, 0);
    }
    // springbloemen: indeuken als Snuf erop landt
    for (const pd of pads) {
      if (playerPos && Math.hypot(playerPos.x - pd.x, playerPos.z - pd.z) < 1.4 && Math.abs(playerPos.y - pd.top) < 0.35) pd.squash = 1;
      pd.squash = Math.max(0, pd.squash - dt * 3);
      const s = pd.squash, wob = Math.sin(tAcc * 18) * s;
      pd.mesh.scale.set(1 + 0.15 * s, 1 - 0.3 * s + 0.08 * wob, 1 + 0.15 * s);
      pd.mesh.rotation.y = tAcc * 0.3;
    }
    for (const L of lights) L.l.intensity = L.base * (0.85 + 0.1 * Math.sin(tAcc * L.f) + 0.05 * Math.sin(tAcc * L.f * 2.7 + 1));
    // waterval-druppels
    if (drops) {
      for (const fb of fallBases) {
        fb.t -= dt;
        if (fb.t <= 0) {
          fb.t = 0.12 + Math.random() * 0.1;
          if (playerPos && fb.pos.distanceToSquared(playerPos) > 55 * 55) continue;
          tmp.set(fb.pos.x + (Math.random() - 0.5) * fb.w, fb.pos.y, fb.pos.z + (Math.random() - 0.5) * 0.6);
          try { drops.splash(tmp, 3, 0.6); } catch { /* decoratief */ }
        }
      }
      try { drops.update(dt); } catch { /* decoratief */ }
    }
    for (const s of streams) if (s.update) try { s.update(dt, tAcc); } catch { /* decoratief */ }
    for (const f of frogs) try { f.update(dt, tAcc, playerPos); } catch { /* decoratief */ }
    for (const f of fireflies) try { f.update(dt, tAcc); } catch { /* decoratief */ }
    for (const h of shaftHandles) try { h.update?.(dt, tAcc); } catch { /* decoratief */ }
    for (const h of mistHandles) try { h.update?.(dt, tAcc); } catch { /* decoratief */ }
    if (portal) try { portal.update?.(dt, tAcc); } catch { /* decoratief */ }
    for (const o of animatedProps) o.traverse((c) => { if (typeof c.userData?.update === 'function') try { c.userData.update(dt, tAcc); } catch { /* */ } });
    for (const u of updaters) u(dt, tAcc, playerPos);
  }
  update(0.016, 0, spawn);

  console.info('[world] Fluisterwoud gebouwd:', { rocks: stats.rocks, envProps: stats.envProps, bakedMeshes: stats.baked, halos: stats.halos, extras: stats.extras, staticMeshes, colliders: colliders.length });

  return {
    name: 'Het Fluisterwoud',
    introSpot, spawn, spawnYaw: Math.PI,
    groundHeight,
    colliders, npcs, monsterSpawns, orbs, checkpoints, goal,
    portals,
    streams, frogs, fireflies,
    portal,
    update,
    killY: -15,
    lightTarget: spawn.clone(),
    debug: { route, portals, portalDefs: PORTAL_DEFS, villageZ: VZ, solids: solidLog, staticLog, pathX, halfW, capTops, platforms, pads, STREAMS, root, decor: decorLog, visualChecks, clearW: CLEAR },
  };
}
