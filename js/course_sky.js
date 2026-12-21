// =====================================================================
//  course_sky.js — Parcours 2: "De Hemeltoren"  (race-baan hoog in de lucht)
//
//  export function buildHemeltoren(scene, env) -> Level   (zelfde Level-API als world.js, zie CONTRACT.md)
//  Extra velden voor de race (main.js gebruikt ze als ze er zijn):
//    level.race       = { id, start:{pos, dir}, penalty:3 }   → aftellen 3-2-1-GO, val = terug naar checkpoint + 3 s
//    level.playerHook(p, dt, api)                               → windzuilen, turbo (p.speedMul), sporenballen
//    level.progressAt(pos) -> 0..1                              → voortgangsbalk langs de route
//    checkpoints[i].yaw                                         → kijkrichting na terugzetten
//
//  Route (start y 10 → finish y 118, ±108 m klimmen), alles zweeft boven een wolkenzee:
//    S0 Startplateau        (0,10,70)            START-boog, scheidsrechter
//    S1 Hoedjeshop          z 54 → 18            zes paddenstoelhoeden, steeds iets hoger
//    S2 Kristalbalken       z 14 → -33           smalle kristalbalken + pilaren; kortere weg via 2 zwevende kristallen
//    S3 Wenteltrap          toren (0,-45)        2,75 slagen om een reuzensteel, 16.6 → 55 m, rollende sporenballen
//    S4 Zweefeilanden       x 0 → -64            stuiterzwam op de hoed, bewegend blad óf smalle balk, lift-blad
//    S5 Glijbaan            x -64, z -40 → 41    steile glijbaan 78 → 50 m, turbopijlen, schans
//    S6 Windtoren           (-52..-64, 50..93)   drie windzuilen, stuiterzwam; kortere weg = dubbele sprong
//    S7 Hemelkam            y 105 → 118          kristalbalk, hoedjes, laatste stuiterzwam → FINISH op de Hemeltop
//  Botsvormen: alleen 'box' en 'cyl'. Hellingen (wenteltrap, glijbaan, schans) zitten analytisch in groundHeight;
//  overlappende lagen van de wenteltrap worden gekozen met de hoogte van Snuf (hintY), zie surfaceY().
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function mulberry32(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const COURSE_ID = 'hemeltoren';

// ---------------------------------------------------------------------
//  Vaste maten van de baan (ook gebruikt door de tests via level.debug)
// ---------------------------------------------------------------------
const H1 = { cx: 0, cz: -45, r0: 6, r1: 9.6, th0: Math.PI / 2, turns: 2.75, y0: 16.6, pitch: 14 };
H1.th1 = H1.th0 + H1.turns * TAU; H1.yEnd = H1.y0 + H1.turns * H1.pitch;
const helixY = th => H1.y0 + (th - H1.th0) * H1.pitch / TAU;
// glijbaan: recht langs +Z, knikpunten (z, y)
const CH = { x0: -66, x1: -62, knots: [[-40.5, 78], [-36, 78], [-20, 70], [-10, 66.8], [15, 56.2], [33, 50.6], [38, 50], [41, 51.2]] };
function chuteY(z) {
  const k = CH.knots; if (z < k[0][0] || z > k[k.length - 1][0]) return null;
  for (let i = 0; i < k.length - 1; i++) if (z <= k[i + 1][0]) { const t = (z - k[i][0]) / (k[i + 1][0] - k[i][0]); return k[i][1] + (k[i + 1][1] - k[i][1]) * t; }
  return null;
}

export function buildHemeltoren(scene, env = {}) {
  const rand = mulberry32(20261221);
  const R = (a, b) => a + (b - a) * rand();
  const root = new THREE.Group(); root.name = 'hemeltoren'; scene.add(root);

  // nachtlucht met meer diepte: iets lichtere, paarsere mist die verder kijkt
  if (scene.fog) { scene.fog.color.set(0x2a1d66); if ('density' in scene.fog) scene.fog.density = 0.0068; }
  scene.background = new THREE.Color(0x120c3a);

  // ===================================================================
  //  Geometrie-bakken: alles wat stilstaat wordt per sectie samengevoegd
  // ===================================================================
  const batches = new Map();     // 'sec|kind' -> geo[]
  const _tmpC = new THREE.Color();
  const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  function paint(geo, fn) {
    const p = geo.attributes.position, arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), _c); arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return geo;
  }
  const flat = hex => { const c = new THREE.Color(hex); return (x, y, z, o) => o.copy(c); };
  const gradY = (a, b, y0, y1) => { const A = new THREE.Color(a), B = new THREE.Color(b); return (x, y, z, o) => o.copy(A).lerp(B, clamp((y - y0) / (y1 - y0), 0, 1)); };
  function xf(geo, x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _s.set(sx, sy, sz); _p.set(x, y, z);
    geo.applyMatrix4(_m.compose(_p, _q, _s)); return geo;
  }
  function put(sec, kind, geo) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (geo.index) geo = geo.toNonIndexed();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') geo.deleteAttribute(k);
    if (!geo.attributes.color) paint(geo, flat(0xffffff));
    const key = sec + '|' + kind; let l = batches.get(key); if (!l) batches.set(key, l = []); l.push(geo);
  }

  const colliders = [];
  const addCyl = (x, z, r, y0, y1, extra) => { const c = { type: 'cyl', x, z, r, y0, y1, ...extra }; colliders.push(c); return c; };
  const addBox = (x0, y0, z0, x1, y1, z1, extra) => { const c = { type: 'box', min: V(x0, y0, z0), max: V(x1, y1, z1), ...extra }; colliders.push(c); return c; };

  const lanternPts = [];   // halo-sprites (één Points)
  const updaters = [];
  const plats = [];        // {kind, x,y,z,r | box} voor debug/progress

  // ---------------- bouwstenen ----------------
  const PAL = {
    capPink: 0xff5ab8, capViolet: 0x9a5cff, capOrange: 0xff8a3c, capTeal: 0x2fd0b0, capBlue: 0x5a8cff,
    stem: 0xf0e2ff, stemDark: 0x2a1a5a, gill: 0x7af0ff, spot: 0xfff0fa, moss: 0x2f9a7a, mossTop: 0x46d6a0,
    rock: 0x4a3a8a, rockDark: 0x1c1440, crystal: 0x8fe8ff, crystalDeep: 0x6a4cff, gold: 0xffd84a,
  };

  // paddenstoelhoed-platform: hoed (solid) + gloeiende lamellen eronder + stippen + steel naar beneden
  function cap(sec, x, y, z, r, color, { stem = 14, stemR = Math.max(0.5, r * 0.28), spots = true, collide = true, tilt = 0 } = {}) {
    const h = Math.min(1.4, 0.35 + r * 0.1), segs = Math.round(clamp(r * 5, 16, 44));
    const top = [[1.0, -0.42 * h], [1.04, -0.2 * h], [1.0, -0.06], [0.85, 0.03], [0.5, 0.09], [0.001, 0.11]].map(([a, b]) => new THREE.Vector2(a * r, b));
    const bot = [[0.02, -h], [0.4, -0.92 * h], [0.8, -0.72 * h], [1.0, -0.42 * h]].map(([a, b]) => new THREE.Vector2(a * r, b));
    const C = new THREE.Color(color), CD = C.clone().multiplyScalar(0.55), CL = C.clone().lerp(new THREE.Color(0xffffff), 0.25);
    put(sec, 'solid', xf(paint(new THREE.LatheGeometry(top, segs), (px, py, pz, o) => o.copy(CD).lerp(CL, clamp((py + 0.42 * h) / (0.42 * h + 0.1), 0, 1))), x, y, z, 0, 1, 1, 1, tilt));
    put(sec, 'glow', xf(paint(new THREE.LatheGeometry(bot, segs), gradY(0x2a6ad0, PAL.gill, -h, -0.42 * h)), x, y, z, 0, 1, 1, 1, tilt));
    if (spots) {
      const n = Math.round(clamp(r * 1.6, 3, 14));
      for (let i = 0; i < n; i++) {
        const a = rand() * TAU, rr = Math.sqrt(rand()) * r * 0.78, s = R(0.12, 0.22) * Math.min(2.2, 0.6 + r * 0.25);
        const yy = 0.11 - 0.08 * (rr / (0.85 * r)) ** 2 + 0.012;
        put(sec, 'glow', xf(paint(new THREE.CircleGeometry(s, 7), flat(PAL.spot)), x + Math.cos(a) * rr, y + yy, z + Math.sin(a) * rr, 0, 1, 1, 1, -Math.PI / 2));
      }
    }
    if (stem > 0) {
      const sg = new THREE.CylinderGeometry(stemR * 0.8, stemR, stem, 10, 3, true);
      paint(sg, gradY(PAL.stemDark, PAL.stem, -stem / 2, stem / 2));
      put(sec, 'solid', xf(sg, x, y - h - stem / 2 + 0.05, z));
    }
    if (collide) { addCyl(x, z, r, y - Math.max(0.7, h), y); plats.push({ kind: 'cap', x, y, z, r, sec }); }
    return { x, y, z, r };
  }
  // zwevend eiland: mossige bovenkant + puntige rots eronder + gloeiende wortels
  function island(sec, x, y, z, r, { depth = r * 1.4, collide = true } = {}) {
    const segs = Math.round(clamp(r * 5, 14, 36));
    const topG = new THREE.CylinderGeometry(r, r * 0.96, 0.5, segs, 1);
    const wx = x * 0.37, wz = z * 0.29;
    paint(topG, (px, py, pz, o) => { if (py <= 0.2) { o.set(PAL.moss); return; } const n = Math.sin((px + wx) * 1.3) * Math.sin((pz + wz) * 1.1) + 0.5 * Math.sin((px - pz) * 2.7); o.set(PAL.mossTop).lerp(_tmpC.set(n > 0.6 ? 0x7af0c0 : 0x2a8a8a), Math.min(1, Math.abs(n) * 0.35)); });
    put(sec, 'solid', xf(topG, x, y - 0.25, z));
    const cone = new THREE.ConeGeometry(r * 0.96, depth, segs, 4, true);
    const pa = cone.attributes.position;
    for (let i = 0; i < pa.count; i++) {   // ruwe rots (zelfde positie → zelfde verschuiving, dus geen naden)
      const px = pa.getX(i), py = pa.getY(i), pz = pa.getZ(i);
      if (py < -depth / 2 + 0.01) continue;   // brede rand (sluit aan op de mosbovenkant) niet verschuiven
      const k = Math.sin(px * 3.1 + pz * 1.7 + py * 2.3) * 0.5 + Math.sin(px * 7.3 - pz * 5.1) * 0.25;
      const f = 1 + k * 0.18; pa.setXYZ(i, px * f, py, pz * f);
    }
    cone.rotateX(Math.PI); cone.computeVertexNormals();
    paint(cone, gradY(PAL.rockDark, PAL.rock, -depth / 2, depth / 2));
    put(sec, 'solid', xf(cone, x, y - 0.5 - depth / 2, z));
    // gloeiende hangwortels
    const nv = Math.round(clamp(r * 1.5, 3, 10));
    for (let i = 0; i < nv; i++) {
      const a = rand() * TAU, rr = r * R(0.55, 0.9), len = R(2, 4 + r);
      put(sec, 'glow', xf(paint(new THREE.CylinderGeometry(0.035, 0.06, len, 3, 1, true), gradY(0x2a8aff, 0x7affe0, -len / 2, len / 2)), x + Math.cos(a) * rr, y - 0.6 - len / 2, z + Math.sin(a) * rr));
    }
    if (collide) { addCyl(x, z, r, y - 1.5, y); plats.push({ kind: 'island', x, y, z, r, sec }); }
    return { x, y, z, r };
  }
  // kristalpilaar (zeshoekig, gloeiend)
  function pillar(sec, x, y, z, r, { len = 10, col = PAL.crystal } = {}) {
    const g = new THREE.CylinderGeometry(r * 1.08, r * 0.7, len, 6, 2);
    paint(g, (px, py, pz, o) => { o.set(PAL.crystalDeep).lerp(_tmpC.set(col), clamp((py + len / 2) / len, 0, 1) ** 1.6); if (py > len / 2 - 0.01) o.set(0xdaf8ff); });
    put(sec, 'glow', xf(g, x, y - len / 2, z, rand()));
    addCyl(x, z, r, y - 1, y);
    plats.push({ kind: 'pillar', x, y, z, r, sec });
  }
  // kristalbalk: as-gericht (x of z), bovenkant ytop
  function beam(sec, x0, x1, z0, z1, ytop, { thick = 0.5, col = PAL.crystal } = {}) {
    const w = x1 - x0, d = z1 - z0;
    const g = new THREE.BoxGeometry(w, thick, d, Math.max(1, Math.round(w / 2)), 1, Math.max(1, Math.round(d / 2)));
    paint(g, (px, py, pz, o) => o.set(py > 0 ? col : PAL.crystalDeep));
    put(sec, 'glow', xf(g, (x0 + x1) / 2, ytop - thick / 2, (z0 + z1) / 2));
    // heldere randjes
    const along = w > d;
    for (const s of [-1, 1]) {
      const e = along ? new THREE.BoxGeometry(w, 0.06, 0.08) : new THREE.BoxGeometry(0.08, 0.06, d);
      paint(e, flat(0xffffff));
      put(sec, 'glow', xf(e, along ? (x0 + x1) / 2 : (s < 0 ? x0 : x1), ytop + 0.01, along ? (s < 0 ? z0 : z1) : (z0 + z1) / 2));
    }
    addBox(x0, ytop - thick, z0, x1, ytop, z1);
    plats.push({ kind: 'beam', min: V(x0, ytop - thick, z0), max: V(x1, ytop, z1), y: ytop, sec });
  }
  // lantaarn: paaltje + gloeibol + halo
  function lantern(sec, x, y, z, col = PAL.gold, hgt = 1.6) {
    put(sec, 'solid', xf(paint(new THREE.CylinderGeometry(0.05, 0.08, hgt, 5, 1, true), flat(0x3a2a6a)), x, y + hgt / 2, z));
    put(sec, 'glow', xf(paint(new THREE.IcosahedronGeometry(0.17, 0), flat(col)), x, y + hgt + 0.1, z));
    lanternPts.push(x, y + hgt + 0.1, z, ...new THREE.Color(col).toArray());
  }
  // gloeiende pijl (chevron) plat op de grond, wijst in richting (dx,dz)
  const chevGeo = (() => {
    const s = new THREE.Shape(); s.moveTo(-0.5, -0.25); s.lineTo(0, 0.25); s.lineTo(0.5, -0.25); s.lineTo(0.5, 0.05); s.lineTo(0, 0.55); s.lineTo(-0.5, 0.05); s.closePath();
    const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI); return g;   // punt wijst naar +Z
  })();
  function arrow(sec, x, y, z, dx, dz, scale = 1, col = 0xffe066) {
    const g = paint(chevGeo.clone(), flat(col));
    put(sec, 'pulse', xf(g, x, y + 0.035, z, Math.atan2(dx, dz), scale, 1, scale));
  }
  function arrowsLine(sec, a, b, step = 4, scale = 0.9, yFn = null) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), n = Math.max(1, Math.floor(L / step));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = a.x + dx * t, z = a.z + dz * t; arrow(sec, x, yFn ? yFn(x, z) : a.y + (b.y - a.y) * t, z, dx, dz, scale); }
  }
  // klein decor (alleen dichtbij zichtbaar)
  function minis(sec, x, y, z, r, n = 5) {
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU, rr = r * R(0.55, 0.92), px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr, s = R(0.25, 0.6);
      const col = [PAL.capPink, PAL.capTeal, PAL.capOrange, PAL.capBlue, PAL.capViolet][(rand() * 5) | 0];
      put(sec, 'deco', xf(paint(new THREE.CylinderGeometry(0.06 * s * 2, 0.09 * s * 2, s, 5, 1, true), flat(PAL.stem)), px, y + s / 2, pz));
      put(sec, 'decoGlow', xf(paint(new THREE.SphereGeometry(s * 0.55, 8, 4, 0, TAU, 0, Math.PI / 2), flat(col)), px, y + s * 0.95, pz, 0, 1, 0.6, 1));
    }
  }
  function crystals(sec, x, y, z, n = 3, size = 1) {
    for (let i = 0; i < n; i++) {
      const g = new THREE.OctahedronGeometry(0.4 * size, 0); g.scale(0.6, 2.2, 0.6);
      paint(g, gradY(PAL.crystalDeep, i % 2 ? PAL.crystal : 0xff9ae6, -0.8 * size, 0.8 * size));
      put(sec, 'decoGlow', xf(g, x + R(-0.5, 0.5) * size, y + 0.5 * size, z + R(-0.5, 0.5) * size, rand() * TAU, 1, 1, 1, R(-0.4, 0.4), R(-0.4, 0.4)));
    }
  }

  // ===================================================================
  //  S0 — Startplateau
  // ===================================================================
  const spawn = V(0, 10, 75.5), spawnYaw = Math.PI;
  island(0, 0, 10, 70, 11, { depth: 16 });
  minis(0, 0, 10, 70, 10.5, 12); crystals(0, -8, 10, 64, 4, 1.4); crystals(0, 8.5, 10, 63, 3, 1.2); crystals(0, -7, 10, 78, 3, 1.1);
  for (const [x, z] of [[-4.5, 66], [4.5, 66], [-9, 72], [9, 72], [-3, 60], [3, 60]]) lantern(0, x, 10, z);
  arrowsLine(0, V(0, 10, 72), V(0, 10, 59.5), 3.5, 1.1);
  // START-boog: twee kristalpilaren + spandoek (het spandoek zelf staat bij de race-visuals onderaan)
  const START_Z = 66;
  for (const sx of [-4.6, 4.6]) {
    const g = new THREE.CylinderGeometry(0.45, 0.6, 5.2, 6); paint(g, gradY(PAL.crystalDeep, PAL.crystal, -2.6, 2.6));
    put(0, 'glow', xf(g, sx, 12.6, START_Z)); addCyl(sx, START_Z, 0.55, 9, 15.2);
  }

  // ===================================================================
  //  S1 — Hoedjeshop (paddenstoelhoeden, steeds iets hoger)
  // ===================================================================
  const S1 = [
    [0, 10.6, 53.6, 2.6, PAL.capPink], [3, 11.4, 47.6, 2.3, PAL.capOrange], [-1, 12.4, 41.6, 2.3, PAL.capViolet],
    [2.5, 13.2, 35.1, 2.5, PAL.capTeal], [0, 14, 28.1, 2.2, PAL.capPink],
  ].map(([x, y, z, r, c]) => cap(1, x, y, z, r, c, { stem: 18 + y }));
  const c6 = cap(1, 0, 15, 18.6, 5, PAL.capBlue, { stem: 30 });
  minis(1, 0, 15, 18.6, 4.6, 5); lantern(1, -3.5, 15, 16.2); lantern(1, 3.5, 15, 16.2);
  for (let i = 0; i < S1.length; i++) { const a = i ? S1[i - 1] : { x: 0, y: 10, z: 60 }, b = S1[i]; arrow(1, b.x, b.y, b.z, b.x - a.x, b.z - a.z, 1.1); }
  arrow(1, 0, 15, 15.5, 0, -1, 1.3);

  // ===================================================================
  //  S2 — Kristalbalken (+ kortere weg over twee zwevende kristallen)
  // ===================================================================
  beam(2, -0.6, 0.6, 3.8, 14.0, 15);
  pillar(2, 0, 15, 2.2, 1.8, { len: 14 });
  pillar(2, -4.5, 15.8, -1.5, 1.6, { len: 12 });
  beam(2, -5.1, -3.9, -12.0, -2.9, 15.8);
  pillar(2, -4.5, 15.8, -13.4, 1.8, { len: 14 });
  beam(2, -3.0, 5.5, -14.0, -12.8, 15.8);
  pillar(2, 7, 15.8, -13.4, 1.6, { len: 12 });
  pillar(2, 5, 16.6, -19, 1.6, { len: 12, col: 0xff9ae6 });
  pillar(2, 2, 16.6, -24.4, 1.6, { len: 12, col: 0xff9ae6 });
  // kortere weg: twee kleine zwevende kristallen (alleen met dubbele sprong)
  pillar(2, 1.5, 15.4, -4.5, 1.1, { len: 4, col: 0xffe066 });
  pillar(2, 4.5, 15.8, -9.8, 1.0, { len: 4, col: 0xffe066 });
  arrowsLine(2, V(0, 15, 12.5), V(0, 15, 4.5), 3, 0.8);
  arrowsLine(2, V(-4.5, 15.8, -3.2), V(-4.5, 15.8, -11.8), 3, 0.8);
  arrowsLine(2, V(-2.5, 15.8, -13.4), V(5.2, 15.8, -13.4), 3, 0.8);
  arrow(2, 7, 15.8, -14.6, -2, -5.6, 1); arrow(2, 5, 16.6, -20.2, -3, -5.4, 1); arrow(2, 2, 16.6, -25.6, -2, -8, 1);
  lantern(2, 1.2, 15, 1.2, 0xffe066); lantern(2, -5.6, 15.8, -14.4); lantern(2, 8, 15.8, -12.4);

  // ===================================================================
  //  S3 — Wenteltrap rond de reuzensteel
  // ===================================================================
  const E1 = island(3, 0, H1.y0, -32.5, 3.4, { depth: 7 });
  lantern(3, -2.2, H1.y0, -30.5); lantern(3, 2.2, H1.y0, -30.5);
  {
    // steel
    const top = 59.2, bot = -40, sh = top - bot;
    const sg = new THREE.CylinderGeometry(H1.r0, H1.r0 * 1.12, sh, 32, 24, true);
    const pa = sg.attributes.position;
    for (let i = 0; i < pa.count; i++) { const px = pa.getX(i), py = pa.getY(i), pz = pa.getZ(i), a = Math.atan2(pz, px); const f = 1 + 0.025 * Math.sin(a * 7 + py * 0.3) + 0.015 * Math.sin(py * 1.3); pa.setXYZ(i, px * f, py, pz * f); }
    sg.computeVertexNormals();
    paint(sg, (px, py, pz, o) => { const k = clamp((py + sh / 2) / sh, 0, 1); o.set(PAL.stemDark).lerp(_tmpC.set(0xd8c8ff), k ** 0.8); const band = Math.sin(py * 0.9) > 0.92 ? 0.25 : 0; o.r += band * 0.3; o.b += band * 0.5; });
    put(3, 'solid', xf(sg, H1.cx, bot + sh / 2, H1.cz));
    // gloeiende ringen om de steel
    for (let y = 8; y < 58; y += 7) put(3, 'glow', xf(paint(new THREE.TorusGeometry(H1.r0 + 0.05, 0.07, 4, 40), flat(0x7af0ff)), H1.cx, y, H1.cz, 0, 1, 1, 1, Math.PI / 2));
    addCyl(H1.cx, H1.cz, H1.r0, bot, top);
    // hoed bovenop (platform)
    cap(4, H1.cx, 60, H1.cz, 10.5, PAL.capPink, { stem: 0 });
    // plafond onder de hoed (dozen): wie op het laatste stuk trap hoog springt, stoot zijn hoofd i.p.v. dat de ronde
    // botsvorm hem naar buiten duwt
    for (const [hx, hz] of [[10.1, 4.2], [4.2, 10.1], [7.3, 7.3]]) addBox(H1.cx - hx, 58.55, H1.cz - hz, H1.cx + hx, 58.9, H1.cz + hz, { tag: 'ceiling' });
    minis(4, H1.cx, 60, H1.cz, 9.5, 10); lantern(4, -7.5, 60, -48.5); lantern(4, -7.5, 60, -41.5); lantern(4, 7.8, 60, -45);
  }
  // de helling zelf: lint met dikte, zachte strepen, gloeirand
  {
    const step = 0.035, n = Math.ceil((H1.th1 - H1.th0) / step), pos = [], col = [], idx = [];
    const cA = new THREE.Color(0xb05cff), cB = new THREE.Color(0xff7ac8), cU = new THREE.Color(0x24164f), t = new THREE.Color();
    for (let i = 0; i <= n; i++) {
      const th = H1.th0 + (H1.th1 - H1.th0) * i / n, y = helixY(th), c = Math.cos(th), s = Math.sin(th);
      t.copy(cA).lerp(cB, 0.5 + 0.5 * Math.sin(th * 8));
      for (const [r, yy, cc] of [[H1.r0, y, t], [H1.r1, y, t], [H1.r1, y - 0.55, cU], [H1.r0, y - 0.55, cU]]) { pos.push(H1.cx + c * r, yy, H1.cz + s * r); col.push(cc.r, cc.g, cc.b); }
      if (i < n) { const a = i * 4, b = a + 4; idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2, a + 2, b + 2, a + 3, a + 3, b + 2, b + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    put(3, 'solid', g);
    // gloeirand + leuning (rank) aan de buitenkant
    const railPts = [], edge = [], ei = [];
    for (let i = 0; i <= n; i++) {
      const th = H1.th0 + (H1.th1 - H1.th0) * i / n, y = helixY(th), c = Math.cos(th), s = Math.sin(th);
      edge.push(H1.cx + c * (H1.r1 - 0.25), y + 0.02, H1.cz + s * (H1.r1 - 0.25), H1.cx + c * (H1.r1 + 0.02), y + 0.02, H1.cz + s * (H1.r1 + 0.02));
      if (i < n) { const a = i * 2; ei.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      if (i % 4 === 0 && th > H1.th0 + 0.45 && th < H1.th1 - 0.55) railPts.push(V(H1.cx + c * 9.45, y + 0.95, H1.cz + s * 9.45));
    }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3)); eg.setIndex(ei); eg.computeVertexNormals();
    put(3, 'glow', paint(eg, flat(0x7affe0)));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), railPts.length * 2, 0.07, 4, false);
    put(3, 'glow', paint(tube, flat(0x9affc8)));
    // paaltjes (zichtbaar elke 3 m) en onzichtbare botspaaltjes elke 0,75 m
    const rArc = 9.5, dth = 0.75 / rArc;
    for (let th = H1.th0 + 0.45; th < H1.th1 - 0.55; th += dth) {
      const y = helixY(th), x = H1.cx + Math.cos(th) * rArc, z = H1.cz + Math.sin(th) * rArc;
      addCyl(x, z, 0.2, y - 0.6, y + 2.0, { tag: 'rail' });   // onzichtbaar hoger dan de rank: een gewone sprong gaat er niet overheen
    }
    for (let th = H1.th0 + 0.5; th < H1.th1 - 0.55; th += 3 / rArc) {
      const y = helixY(th), x = H1.cx + Math.cos(th) * 9.45, z = H1.cz + Math.sin(th) * 9.45;
      put(3, 'solid', xf(paint(new THREE.CylinderGeometry(0.07, 0.1, 0.95, 5, 1, true), flat(0x4a2f8a)), x, y + 0.47, z));
      put(3, 'glow', xf(paint(new THREE.SphereGeometry(0.13, 6, 4), flat(0xfff3a0)), x, y + 1.0, z));
    }
    // stopmuurtjes (paaltjes dwars) aan het begin en eind van de helling
    for (const th of [H1.th0 - 0.05, H1.th1 + 0.05]) for (let r = H1.r0 + 0.3; r < H1.r1; r += 0.55) addCyl(H1.cx + Math.cos(th) * r, H1.cz + Math.sin(th) * r, 0.2, helixY(clamp(th, H1.th0, H1.th1)) - 0.6, helixY(clamp(th, H1.th0, H1.th1)) + 1.05, { tag: 'rail' });
    // pijlen op de middenbaan
    for (let th = H1.th0 + 0.35; th < H1.th1 - 0.2; th += 0.55) {
      const r = 7.8; arrow(3, H1.cx + Math.cos(th) * r, helixY(th), H1.cz + Math.sin(th) * r, -Math.sin(th), Math.cos(th), 0.9);
    }
  }
  // uitgang: platform radiaal naar buiten + stuiterzwam naar de hoed
  const exA = H1.th1 - 0.2, X1 = island(3, H1.cx + Math.cos(exA) * 12.6, H1.yEnd - 0.2, H1.cz + Math.sin(exA) * 12.6, 3.2, { depth: 6 });
  lantern(3, X1.x + 1.5, X1.y, X1.z + 2.2, 0xff9ae6);

  // ===================================================================
  //  S4 — Zweefeilanden
  // ===================================================================
  const I1 = island(4, -31, 60, -45, 4);
  beam(4, -28.6, -9.6, -42.3, -41.7, 60, { thick: 0.35, col: 0xffe066 });   // smalle, snelle balk (kortere weg)
  const I2 = island(4, -40, 68, -52.5, 4);
  const k1 = cap(4, -47, 69.2, -56.5, 2, PAL.capOrange, { stem: 20 });
  const k2 = cap(4, -52.5, 70.4, -53, 2, PAL.capTeal, { stem: 20 });
  const I3 = island(5, -64, 78, -42, 4.5);
  minis(4, I1.x, I1.y, I1.z, 3.6, 4); minis(4, I2.x, I2.y, I2.z, 3.6, 4); minis(5, I3.x, I3.y, I3.z, 4, 4); crystals(5, -67, 78, -44, 3, 1);
  lantern(4, -29, 60, -48.3); lantern(4, -38, 68, -49); lantern(5, -61.5, 78, -45); lantern(5, -66.5, 78, -45);
  arrowsLine(4, V(-2, 60, -45), V(-9.5, 60, -45), 3, 1.1);
  arrow(4, -29, 60, -45, -1, 0, 1); arrow(4, -38.5, 68, -51.5, -7, -4, 1); arrow(4, -47, 69.2, -56.5, -5.5, 3.5, 1); arrow(4, -52.5, 70.4, -53, -6, 4.3, 1);
  arrowsLine(5, V(-64, 78, -44), V(-64, 78, -39), 2.5, 1.1);

  // ===================================================================
  //  S5 — Glijbaan (analytisch in groundHeight) + schans
  // ===================================================================
  {
    const zs = CH.knots[0][0], ze = CH.knots[CH.knots.length - 1][0], w = CH.x1 - CH.x0, pos = [], col = [], idx = [];
    const nz = Math.ceil((ze - zs) / 0.75), nx = 4, cA = new THREE.Color(0x3a8aff), cB = new THREE.Color(0x7a4cff), t = new THREE.Color();
    for (let i = 0; i <= nz; i++) {
      const z = zs + (ze - zs) * i / nz, y = chuteY(z);
      t.copy(cA).lerp(cB, 0.5 + 0.5 * Math.sin(z * 0.8));
      for (let j = 0; j <= nx; j++) { pos.push(CH.x0 + w * j / nx, y, z); const e = j === 0 || j === nx ? 0.6 : 1; col.push(t.r * e, t.g * e, t.b * e); }
      if (i < nz) for (let j = 0; j < nx; j++) { const a = i * (nx + 1) + j, b = a + nx + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    put(6, 'solid', g);
    // zijwanden die de helling volgen (binnen/buiten/onder) + gloeirand bovenop
    const wall = (x, sgn) => {
      const p = [], ii = [], c = [], gl = [], gi = [];
      for (let i = 0; i <= nz; i++) {
        const z = zs + (ze - zs) * i / nz, y = chuteY(z), xo = x + sgn * 0.45;
        p.push(x, y - 0.6, z, x, y + 1.0, z, xo, y + 1.0, z, xo, y - 0.9, z);
        for (let k = 0; k < 4; k++) c.push(...(k === 1 || k === 2 ? [0.32, 0.2, 0.7] : [0.08, 0.05, 0.2]));
        gl.push(x, y + 1.02, z, xo, y + 1.02, z);
        if (i < nz) {
          const a = i * 4, b = a + 4;
          for (let k = 0; k < 3; k++) ii.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
          const ga = i * 2; gi.push(ga, ga + 2, ga + 1, ga + 1, ga + 2, ga + 3);
        }
      }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); wg.setIndex(ii); wg.computeVertexNormals();
      put(6, 'solid', wg);
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gl, 3)); gg.setIndex(gi); gg.computeVertexNormals();
      put(6, 'glow', paint(gg, flat(0x7affe0)));
    };
    wall(CH.x0, -1); wall(CH.x1, 1);
    // dubbelzijdig maken voor de binnenkant: tweede wand met omgekeerde volgorde is niet nodig — materiaal is DoubleSide
    // onderkant (buik) van de baan
    {
      const p = [], ii = [];
      for (let i = 0; i <= nz; i++) { const z = zs + (ze - zs) * i / nz, y = chuteY(z) - 0.6; p.push(CH.x0, y, z, CH.x1, y, z); if (i < nz) { const a = i * 2; ii.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); bg.setIndex(ii); bg.computeVertexNormals();
      put(6, 'solid', paint(bg, flat(0x140c33)));
    }
    // steunpilaren (reuzenstelen) onder de glijbaan
    for (const z of [-28, -2, 24]) { const y = chuteY(z) - 0.6; const sg = new THREE.CylinderGeometry(0.9, 1.4, 70, 10, 2, true); paint(sg, gradY(PAL.stemDark, 0xb8a8f0, -35, 35)); put(6, 'solid', xf(sg, -64, y - 35, z)); }
    // botswanden in stukken: bovenkant = hoogste punt van dat stuk + 1,3 m
    const zsW = -36, cuts = [-36, -24, -12, 0, 12, 24, 36, 41];
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = Math.max(zsW, cuts[i]), b = cuts[i + 1], ya = chuteY(a), yb = chuteY(b), top = Math.max(ya, yb) + 1.3, bot = Math.min(ya, yb) - 1.5;
      addBox(CH.x0 - 0.5, bot, a, CH.x0, top, b, { tag: 'chuteWall' }); addBox(CH.x1, bot, a, CH.x1 + 0.5, top, b, { tag: 'chuteWall' });
    }
    // pijlen
    for (let z = -33; z < 37; z += 5) arrow(6, -64, chuteY(z), z, 0, 1, 1.4, 0x7affe0);
  }
  const BOOSTS = [{ x: -64, z: -14, r: 1.6 }, { x: -64, z: 18, r: 1.6 }];
  for (const b of BOOSTS) {
    b.y = chuteY(b.z);
    for (let k = 0; k < 3; k++) put(6, 'pulse', xf(paint(chevGeo.clone(), flat(0xff8a2a)), b.x, chuteY(b.z - 0.7 + k * 0.7) + 0.05, b.z - 0.7 + k * 0.7, 0, 2.4, 1, 1.6));
  }
  const L1 = island(6, -64, 48, 49.5, 5, { depth: 9 });
  minis(6, L1.x, L1.y, L1.z, 4.6, 5); lantern(6, -60, 48, 46.5); lantern(6, -68, 48, 46.5);

  // ===================================================================
  //  S6 — Windtoren: windzuilen, stuiterzwam, kortere weg
  // ===================================================================
  const WIND = [
    // y1 ≈ 3 m boven het plateau ernaast: je zweeft erboven en stuurt er rustig op
    { x: -64, z: 59.5, r: 2.2, y0: 46, y1: 67 },
    { x: -58, z: 71, r: 2.2, y0: 62, y1: 85 },
    { x: -52.5, z: 85.8, r: 2.4, y0: 80, y1: 108.5 },
  ];
  const s1 = island(7, -64, 64, 65.5, 3);
  const s2 = island(7, -53.3, 82, 75, 3);        // 1 m naast windzuil 2: vanuit stilstand goed te halen
  const s3 = island(7, -59.5, 89, 84.8, 3.5);
  const s4 = island(8, -52.5, 105.5, 92.8, 4, { depth: 7 });
  // de toren zelf (decor-steel achter de zuilen)
  { const sg = new THREE.CylinderGeometry(3.2, 4.5, 150, 16, 6, true); paint(sg, gradY(PAL.stemDark, 0xc8b8ff, -75, 75)); put(7, 'solid', xf(sg, -72, 30, 80)); cap(7, -72, 104, 80, 9, PAL.capViolet, { stem: 0, collide: false }); }
  for (const w of WIND) {
    for (const s of [w.y0 + 0.2, (w.y0 + w.y1) / 2, w.y1]) put(7, 'glow', xf(paint(new THREE.TorusGeometry(w.r, 0.06, 4, 28), flat(0x9affff)), w.x, s, w.z, 0, 1, 1, 1, Math.PI / 2));
  }
  minis(7, s1.x, s1.y, s1.z, 2.6, 3); minis(7, s3.x, s3.y, s3.z, 3, 3); minis(8, s4.x, s4.y, s4.z, 3.6, 4);
  lantern(6, -61.8, 48, 53.5, 0x9affff); lantern(7, -61.5, 64, 67, 0x9affff); lantern(7, s2.x + 2.2, 82, s2.z + 1.6); lantern(7, -57.4, 89, 87.2, 0x9affff); lantern(8, s4.x + 2.2, 105.5, s4.z + 2.6);
  arrowsLine(6, V(-64, 48, 47), V(-64, 48, 54), 2.5, 1.1);
  arrow(7, -63, 64, 67.5, 6, 5.5, 1); arrow(7, s2.x + 0.5, 82, s2.z + 0.6, -4.5, 7.8, 1); arrow(7, -58.2, 89, 85.1, 7.5, 1.6, 1);

  // ===================================================================
  //  S7 — Hemelkam en de Hemeltop (finish)
  // ===================================================================
  beam(8, -48.9, -31.4, 92.6, 94.2, 105.5, { col: 0xffe066 });
  const f1 = cap(8, -27.4, 107, 93.4, 2.6, PAL.capPink, { stem: 24 });
  const f2 = cap(8, -21.4, 108.2, 96.5, 2.4, PAL.capOrange, { stem: 24 });
  const f3 = cap(8, -15.4, 109.4, 93, 2.4, PAL.capTeal, { stem: 24 });
  const HT = island(9, -2, 118, 93, 7, { depth: 14 });
  minis(9, HT.x, HT.y, HT.z, 6.6, 10); crystals(9, 2, 118, 98.5, 4, 1.5); crystals(9, 2, 118, 87.5, 4, 1.5);
  arrowsLine(8, V(-47.8, 105.5, 93.4), V(-32, 105.5, 93.4), 3.5, 0.9);
  arrow(8, f1.x, f1.y, f1.z, 6, 3.1, 1); arrow(8, f2.x, f2.y, f2.z, 6, -3.5, 1); arrow(8, f3.x + 0.6, f3.y, f3.z, 1, 0, 1); arrowsLine(9, V(-7.5, 118, 93), V(-3.5, 118, 93), 2, 1.2);
  for (const [x, z] of [[-6.5, 89], [-6.5, 97], [3.5, 88.5], [3.5, 97.5]]) lantern(9, x, 118, z, 0xffe066, 2);
  const FIN_X = -2.6;
  for (const sz of [89.2, 96.8]) { const g = new THREE.CylinderGeometry(0.5, 0.65, 6, 6); paint(g, gradY(PAL.crystalDeep, 0xffe066, -3, 3)); put(9, 'glow', xf(g, FIN_X, 121, sz)); addCyl(FIN_X, sz, 0.6, 117, 124); }

  // ===================================================================
  //  Stuiterzwammen (eigen mesh: veren in als je erop landt)
  // ===================================================================
  const bouncers = [];
  const matBounce = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a0f3a });
  function bouncer(x, y, z, r, v, color) {
    const parts = [];
    const top = [[1.0, -0.3], [1.05, -0.15], [0.95, 0.05], [0.6, 0.22], [0.001, 0.3]].map(([a, b]) => new THREE.Vector2(a * r, b * r));
    const bot = [[0.2, -0.5 * r], [0.7, -0.45 * r], [1.0, -0.3 * r]].map(([a, b]) => new THREE.Vector2(a * r, b));
    const C = new THREE.Color(color);
    parts.push(paint(new THREE.LatheGeometry(top, 24), (px, py, pz, o) => o.copy(C).multiplyScalar(0.7 + 0.5 * clamp(py / (0.3 * r), 0, 1))));
    parts.push(paint(new THREE.LatheGeometry(bot, 24), flat(0xfff3a0)));
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3, rr = r * 0.55; parts.push(xf(paint(new THREE.SphereGeometry(r * 0.12, 6, 4), flat(0xffffff)), Math.cos(a) * rr, r * 0.2, Math.sin(a) * rr, 0, 1, 0.5, 1)); }
    parts.push(xf(paint(new THREE.CylinderGeometry(r * 0.25, r * 0.35, 0.6, 8, 1, true), flat(0xf8f0ff)), 0, -0.55, 0));
    const geo = mergeGeometries(parts.map(g => { if (!g.attributes.normal) g.computeVertexNormals(); const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k); return n; }));
    const mesh = new THREE.Mesh(geo, matBounce); mesh.position.set(x, y - 0.3 * r, z); mesh.castShadow = true; root.add(mesh);
    const col = addCyl(x, z, r, y - 0.6, y, { bounce: v });
    lanternPts.push(x, y + 0.5, z, ...new THREE.Color(color).toArray());
    const b = { x, y, z, r, v, mesh, col, squash: 0 }; bouncers.push(b); return b;
  }
  // stuiterzwammen staan max. 0,2 m boven hun platform (hoger = muurtje voor pushOut, drempel 0,27 m)
  const B1 = bouncer(H1.cx + Math.cos(exA) * 12.1, X1.y + 0.2, H1.cz + Math.sin(exA) * 12.1, 1.15, 20, 0xff4ad0);   // vlak bij de hoedrand: je hoeft in de lucht niet ver terug te sturen
  const B2 = bouncer(-33, 60.2, -47.2, 1.1, 21, 0xffa02a);
  const B3 = bouncer(-55, 82.2, 77, 1.0, 21.5, 0xff4ad0);
  // laatste stuiterzwam staat los (eigen steel), na hoedje f3: erop springen → lancering naar de Hemeltop
  const B4 = bouncer(-10.8, 110.1, 93, 1.2, 22, 0xffe04a);
  { const sg = new THREE.CylinderGeometry(0.28, 0.45, 26, 8, 1, true); paint(sg, gradY(PAL.stemDark, 0xfff3a0, -13, 13)); put(8, 'solid', xf(sg, -10.8, 110.1 - 0.8 - 13, 93)); }

  // ===================================================================
  //  Bewegende platforms (blad-wolkjes)
  // ===================================================================
  const movers = [];
  const matMover = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x102040 });
  function mover(base, { ax = 0, ay = 0, per = 6, ph = 0, half = 1.6 } = {}) {
    const g = new THREE.CylinderGeometry(half * 1.12, half * 0.9, 0.45, 8, 1);
    g.rotateY(Math.PI / 8);
    paint(g, (px, py, pz, o) => o.set(py > 0.2 ? 0x7affe0 : 0x2a5aa0));
    const rim = xf(paint(new THREE.TorusGeometry(half * 1.12, 0.07, 4, 8), flat(0xffffff)), 0, 0.22, 0, Math.PI / 8, 1, 1, 1, Math.PI / 2);
    const geo = mergeGeometries([g.toNonIndexed(), rim.toNonIndexed()].map(q => { for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(k)) q.deleteAttribute(k); return q; }));
    const mesh = new THREE.Mesh(geo, matMover); mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh);
    const col = addBox(0, 0, 0, 0, 0, 0, { vel: new THREE.Vector3() });
    const m = { base: base.clone(), ax, ay, per, ph, half, mesh, col, prev: new THREE.Vector3(), pos: new THREE.Vector3() };
    movers.push(m); placeMover(m, 0, 0); return m;
  }
  function placeMover(m, t, dt) {
    const s = Math.sin(t * TAU / m.per + m.ph);
    m.prev.copy(m.pos);
    m.pos.set(m.base.x + s * m.ax, m.base.y + s * m.ay, m.base.z);
    m.mesh.position.set(m.pos.x, m.pos.y - 0.22, m.pos.z);
    m.col.min.set(m.pos.x - m.half, m.pos.y - 0.45, m.pos.z - m.half); m.col.max.set(m.pos.x + m.half, m.pos.y, m.pos.z + m.half);
    if (dt > 0) m.col.vel.copy(m.pos).sub(m.prev).divideScalar(dt); else m.col.vel.set(0, 0, 0);
  }
  const M1 = mover(V(-19, 60, -45), { ax: 5, per: 7 });
  const M2 = mover(V(-58.5, 73.7, -48.7), { ay: 3.3, per: 6, ph: -Math.PI / 2, half: 1.5 });

  // ===================================================================
  //  Windzuilen: doorschijnende koker met omhoog stromende strepen + deeltjes
  // ===================================================================
  const windTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 26; i++) { const px = rand() * 64, py = rand() * 128, l = 18 + rand() * 40; const gr = x.createLinearGradient(0, py, 0, py + l); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(200,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(px, py, 2 + rand() * 2, l); x.fillRect(px, py - 128, 2, l); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  const windMat = new THREE.MeshBasicMaterial({ map: windTex, color: 0x6afff0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const w of WIND) {
    const h = w.y1 - w.y0 + 2, g = new THREE.CylinderGeometry(w.r, w.r * 1.05, h, 20, 1, true);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * h / 8);
    const m = new THREE.Mesh(g, windMat); m.position.set(w.x, w.y0 + h / 2 - 1, w.z); m.renderOrder = 2; root.add(m);
  }
  const WP = 50 * WIND.length, windPos = new Float32Array(WP * 3), windSeed = [];
  for (let i = 0; i < WP; i++) { const w = WIND[(i / 50) | 0], a = rand() * TAU, rr = Math.sqrt(rand()) * w.r; windSeed.push({ w, a, rr, y: rand(), sp: R(0.08, 0.16) }); }
  const windPts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(windPos, 3)),
    new THREE.PointsMaterial({ size: 0.35, map: glowTex(env), color: 0xbafff8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  windPts.frustumCulled = false; root.add(windPts);

  // ===================================================================
  //  Sporenballen die de wenteltrap af rollen (licht obstakel)
  // ===================================================================
  const BALLS = 7, ballR = 0.55;
  const ballMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(ballR, 1), new THREE.MeshLambertMaterial({ color: 0xff7ad9, emissive: 0x7a1a6a, flatShading: true }), BALLS);
  ballMesh.castShadow = true; ballMesh.frustumCulled = false; root.add(ballMesh);
  const balls = []; for (let i = 0; i < BALLS; i++) balls.push({ th: H1.th1 - 0.3 - i * (H1.th1 - H1.th0 - 0.6) / BALLS, lane: H1.r0 + 1.0 + ((i * 0.37) % 1) * 1.9, alive: true, pop: 0, pos: new THREE.Vector3(), spin: 0 });
  const BALL_W = 4.2 / 7.8;   // rad/s (≈ 4,2 m/s)

  // ===================================================================
  //  START/FINISH-spandoeken en geblokte strepen
  // ===================================================================
  function checkerTex(cols, rows, glow) {
    const cv = document.createElement('canvas'); cv.width = cols * 16; cv.height = rows * 16; const x = cv.getContext('2d');
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { x.fillStyle = (i + j) % 2 ? '#111122' : glow; x.fillRect(i * 16, j * 16, 16, 16); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
  }
  function bannerTex(text, bg) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#fff'; x.lineWidth = 10; x.strokeRect(5, 5, 502, 118);
    for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#fff' : '#111'; x.fillRect(i * 32, 0, 32, 14); x.fillRect(i * 32 + 16, 114, 16, 14); }
    x.font = 'bold 76px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.strokeStyle = '#1d1240'; x.lineWidth = 10;
    x.strokeText(text, 256, 68); x.fillText(text, 256, 68);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.1), new THREE.MeshBasicMaterial({ map: checkerTex(20, 2, '#f4f0ff'), transparent: true, opacity: 0.92, depthWrite: false }));
    st.rotation.x = -Math.PI / 2; st.position.set(0, 10.04, START_Z); st.renderOrder = 1; root.add(st);
    const bn = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 2.1), new THREE.MeshBasicMaterial({ map: bannerTex('START', '#2e9a4a'), side: THREE.DoubleSide }));
    bn.position.set(0, 14.4, START_Z); root.add(bn);
    const ft = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 1.1), new THREE.MeshBasicMaterial({ map: checkerTex(18, 2, '#ffd84a'), transparent: true, opacity: 0.92, depthWrite: false }));
    ft.rotation.x = -Math.PI / 2; ft.rotation.z = Math.PI / 2; ft.position.set(FIN_X, 118.04, 93); ft.renderOrder = 1; root.add(ft);
    const fb = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 1.8), new THREE.MeshBasicMaterial({ map: bannerTex('FINISH', '#d2382a'), side: THREE.DoubleSide }));
    fb.position.set(FIN_X, 123.2, 93); fb.rotation.y = Math.PI / 2; root.add(fb);
  }

  // ===================================================================
  //  Achtergrond: reuzenpaddenstoelen in de verte, zwevende eilanden, wolkenzee
  // ===================================================================
  const FAR_C = V(-30, 0, 20);
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * TAU + R(-0.12, 0.12), d = R(118, 172), x = FAR_C.x + Math.cos(a) * d, z = FAR_C.z + Math.sin(a) * d;
    const H = R(60, 170), base = -40, capR = R(12, 28), sr = capR * R(0.16, 0.24);
    const sg = new THREE.CylinderGeometry(sr * 0.8, sr * 1.2, H, 8, 1, true); paint(sg, gradY(0x120a30, 0x4a3a90, -H / 2, H / 2));
    put('far', 'solid', xf(sg, x, base + H / 2, z));
    const col = new THREE.Color([PAL.capPink, PAL.capViolet, PAL.capBlue, PAL.capTeal, PAL.capOrange][i % 5]), top = base + H;
    const dome = new THREE.SphereGeometry(capR, 16, 6, 0, TAU, 0, Math.PI / 2); dome.scale(1, 0.5, 1);
    const cd = col.clone().multiplyScalar(0.45);
    paint(dome, (px, py, pz, o) => { o.copy(cd).lerp(col, clamp(py / (capR * 0.5), 0, 1) ** 0.7); if (Math.sin(px * 0.35) * Math.sin(pz * 0.35) > 0.82) o.set(PAL.spot); });
    put('far', 'solid', xf(dome, x, top, z));
    put('far', 'glow', xf(paint(new THREE.CircleGeometry(capR * 0.98, 16), gradY(0x7af0ff, 0x2a4ab0, -capR, capR)), x, top - 0.05, z, 0, 1, 1, 1, Math.PI / 2));
  }
  for (let i = 0; i < 12; i++) {
    const a = R(0, TAU), d = R(70, 130), x = FAR_C.x + Math.cos(a) * d, z = FAR_C.z + Math.sin(a) * d, y = R(-5, 120), r = R(4, 11);
    island('far', x, y, z, r, { collide: false, depth: r * 1.6 });
    if (rand() < 0.6) { const h = R(20, 50), g = new THREE.PlaneGeometry(r * 0.35, h); paint(g, gradY(0x2a6aff, 0xbafff8, -h / 2, h / 2)); put('far', 'glow', xf(g, x + r * 0.6, y - 0.5 - h / 2, z, a + Math.PI / 2)); }
  }
  // wolkenzee
  const cloudTex = (() => {
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
    x.fillStyle = '#5a4aa8'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { const px = rand() * S, py = rand() * S, r = 14 + rand() * 46; for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r); gr.addColorStop(0, 'rgba(220,200,255,.35)'); gr.addColorStop(1, 'rgba(220,200,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, S, S); } }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const sea = new THREE.Mesh(new THREE.CircleGeometry(380, 40), new THREE.MeshBasicMaterial({ map: cloudTex, color: 0x9a86e0 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(FAR_C.x, -22, FAR_C.z); sea.userData.noCam = true; root.add(sea);
  // losse wolkenbanken op verschillende hoogtes (één instanced draw call)
  const bankTex = (() => {
    const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
    for (let i = 0; i < 14; i++) { const px = S * (0.2 + rand() * 0.6), py = S * (0.35 + rand() * 0.3), r = S * (0.12 + rand() * 0.2); const gr = x.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, S, S); }
    x.globalCompositeOperation = 'destination-in'; const gr = x.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S / 2); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(cv);
  })();
  const NB = 26, banks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bankTex, color: 0xb8a8ff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), NB);
  for (let i = 0; i < NB; i++) {
    const a = R(0, TAU), d = R(40, 150), s = R(30, 70);
    _e.set(-Math.PI / 2, 0, R(0, TAU)); _q.setFromEuler(_e); _s.set(s, s * R(0.4, 0.7), 1);
    banks.setMatrixAt(i, _m.compose(_p.set(FAR_C.x + Math.cos(a) * d, R(-10, 40), FAR_C.z + Math.sin(a) * d), _q, _s));
  }
  banks.renderOrder = 1; banks.userData.noCam = true; root.add(banks);

  // ===================================================================
  //  Samenvoegen
  // ===================================================================
  const matSolid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const matPulse = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
  const lod = [];   // { o, c:Vector3 (middelpunt), dist }
  let drawMeshes = 0;
  for (const [key, list] of batches) {
    const [sec, kind] = key.split('|');
    const geo = mergeGeometries(list); for (const g of list) g.dispose();
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mat = kind === 'solid' || kind === 'deco' ? matSolid : kind === 'pulse' ? matPulse : matGlow;
    const m = new THREE.Mesh(geo, mat); m.name = 'hemel_' + key; m.matrixAutoUpdate = false;
    if (sec === 'far' || kind !== 'solid') m.userData.noCam = true;   // camera botst alleen tegen de stevige baan
    if (sec !== 'far' && kind === 'solid') { m.castShadow = true; m.receiveShadow = true; }
    if (kind === 'pulse') m.renderOrder = 1;
    if (kind === 'deco' || kind === 'decoGlow') { m.userData.noCam = true; lod.push({ o: m, c: geo.boundingSphere.center.clone(), rad: geo.boundingSphere.radius, dist: 75 }); }
    root.add(m); drawMeshes++;
  }
  // lantaarn-halo's
  const halo = (() => {
    const n = lanternPts.length / 6, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set(lanternPts.slice(i * 6, i * 6 + 3), i * 3); col.set(lanternPts.slice(i * 6 + 3, i * 6 + 6), i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, map: glowTex(env), vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    root.add(p); return p;
  })();
  // lucht + vuurvliegjes (env.js)
  let sky = null; try { sky = env.createSky?.(scene) || null; if (sky) scene.userData.hasSky = true; } catch (e) { console.warn('[hemeltoren] lucht', e); }
  const fireflies = [];
  for (const [c, r, h] of [[V(0, 10, 66), 14, 5], [V(0, 30, -45), 16, 40], [V(-58, 75, 75), 16, 40], [V(-10, 112, 93), 14, 10]]) {
    try { const f = env.createFireflies?.(scene, { count: 70, center: c, radius: r, height: h, size: 0.2 }); if (f) fireflies.push(f); } catch { /* decoratief */ }
  }

  // ===================================================================
  //  Hoogte-functie (hellingen) — met hintY voor de overlappende lagen
  // ===================================================================
  let hintY = spawn.y;
  function helixAt(x, z, maxY) {
    const dx = x - H1.cx, dz = z - H1.cz, r = Math.hypot(dx, dz);
    if (r < H1.r0 - 0.05 || r > H1.r1 + 0.05) return null;
    const th = Math.atan2(dz, dx); let best = null;
    for (let k = Math.ceil((H1.th0 - th) / TAU); th + k * TAU <= H1.th1; k++) {
      const y = helixY(th + k * TAU); if (y <= maxY && (best === null || y > best)) best = y;
    }
    return best;
  }
  function chuteAt(x, z) { if (x < CH.x0 || x > CH.x1) return null; return chuteY(z); }
  function surfaceY(x, z, maxY) {
    let best = helixAt(x, z, maxY);
    const c = chuteAt(x, z); if (c !== null && c <= maxY && (best === null || c > best)) best = c;
    return best;
  }
  const groundHeight = (x, z) => surfaceY(x, z, hintY + 1.2);

  // ===================================================================
  //  Route (voor de voortgangsbalk, de tests en de pijlen)
  // ===================================================================
  const route = [];
  const node = (n, p, kind = 'run', extra = {}) => route.push({ n, p: p.clone ? p.clone() : V(...p), kind, ...extra });
  node('start', spawn); node('startlijn', V(0, 10, START_Z)); node('rand eiland', V(0, 10, 59.4));
  S1.forEach((c, i) => node('hoed ' + (i + 1), V(c.x, c.y, c.z), 'jump'));
  node('grote hoed', V(c6.x, c6.y, c6.z), 'jump');
  node('balk A', V(0, 15, 4.5)); node('pilaar 1', V(0, 15, 2.2));
  node('pilaar 2', V(-4.5, 15.8, -1.5), 'jump'); node('balk B', V(-4.5, 15.8, -12)); node('pilaar 3', V(-4.5, 15.8, -13.4));
  node('balk C', V(5.2, 15.8, -13.4)); node('pilaar 4', V(7, 15.8, -13.4));
  node('pilaar 5', V(5, 16.6, -19), 'jump'); node('pilaar 6', V(2, 16.6, -24.4), 'jump'); node('trap-eiland', V(E1.x, E1.y, E1.z), 'jump');
  for (let th = H1.th0 + 0.15; th < H1.th1 - 0.1; th += 0.5) node('trap', V(H1.cx + Math.cos(th) * 7.8, helixY(th), H1.cz + Math.sin(th) * 7.8), 'helix');
  node('trap eind', V(H1.cx + Math.cos(H1.th1 - 0.15) * 8.2, helixY(H1.th1 - 0.15), H1.cz + Math.sin(H1.th1 - 0.15) * 8.2), 'helix');
  node('uitgang', V(X1.x, X1.y, X1.z)); node('stuiterzwam 1', V(B1.x, B1.y, B1.z));
  node('hoed toren', V(H1.cx, 60, H1.cz), 'bounce'); node('hoed rand', V(-9.5, 60, -45));
  node('blad 1', V(-19, 60, -45), 'ride', { mover: 0 }); node('eiland 1', V(I1.x, I1.y, I1.z), 'jump');
  node('stuiterzwam 2', V(B2.x, B2.y, B2.z)); node('eiland 2', V(I2.x, I2.y, I2.z), 'bounce');
  node('hoedje k1', V(k1.x, k1.y, k1.z), 'jump'); node('hoedje k2', V(k2.x, k2.y, k2.z), 'jump');
  node('lift', V(-58.5, 70.4, -48.7), 'ride', { mover: 1 }); node('eiland 3', V(I3.x, I3.y, I3.z), 'jump');
  for (const [z] of CH.knots) node('glijbaan', V(-64, chuteY(z), z), 'slide');
  node('landing', V(L1.x, L1.y, L1.z), 'jump');
  node('windzuil 1', V(WIND[0].x, WIND[0].y1, WIND[0].z), 'wind'); node('plateau 1', V(s1.x, s1.y, s1.z), 'wind');
  node('windzuil 2', V(WIND[1].x, WIND[1].y1, WIND[1].z), 'wind'); node('plateau 2', V(s2.x, s2.y, s2.z), 'wind');
  node('stuiterzwam 3', V(B3.x, B3.y, B3.z)); node('plateau 3', V(s3.x, s3.y, s3.z), 'bounce');
  node('windzuil 3', V(WIND[2].x, WIND[2].y1, WIND[2].z), 'wind'); node('torentop', V(s4.x, s4.y, s4.z), 'wind');
  node('balk D', V(-32, 105.5, 93.4)); node('hoedje f1', V(f1.x, f1.y, f1.z), 'jump'); node('hoedje f2', V(f2.x, f2.y, f2.z), 'jump');
  node('hoedje f3', V(f3.x, f3.y, f3.z), 'jump'); node('stuiterzwam 4', V(B4.x, B4.y, B4.z), 'jump');
  node('hemeltop', V(-5, 118, 93), 'bounce'); node('finish', V(1, 118, 93));
  // cumulatieve lengte voor progressAt
  const cum = [0]; for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + route[i].p.distanceTo(route[i - 1].p));
  const total = cum[cum.length - 1];
  let progIdx = 0;
  const _pa = new THREE.Vector3(), _pb = new THREE.Vector3();
  function progressAt(pos) {
    // dichtstbijzijnde segment (hoogte telt dubbel), alleen rond het vorige antwoord zoeken → geen sprongen naar lagere lagen
    let best = 1e9, bs = 0;
    const lo = Math.max(0, progIdx - 12), hi = Math.min(route.length - 2, progIdx + 12);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = pass ? 0 : lo; i <= (pass ? route.length - 2 : hi); i++) {
        const a = route[i].p, b = route[i + 1].p; _pa.subVectors(b, a); const L2 = _pa.lengthSq() || 1;
        const t = clamp(((pos.x - a.x) * _pa.x + (pos.y - a.y) * _pa.y + (pos.z - a.z) * _pa.z) / L2, 0, 1);
        _pb.copy(a).addScaledVector(_pa, t);
        const d = Math.hypot(pos.x - _pb.x, (pos.y - _pb.y) * 2, pos.z - _pb.z);
        if (d < best) { best = d; bs = i + t; }
      }
      if (best < 8) break;
    }
    progIdx = Math.floor(bs);
    const i = Math.min(route.length - 2, Math.floor(bs)), f = bs - i;
    return clamp((cum[i] + (cum[i + 1] - cum[i]) * f) / total, 0, 1);
  }

  // checkpoints (main tekent de steen 2,4 m naast het punt)
  const checkpoints = [
    { position: V(c6.x, c6.y, c6.z), radius: 3.2, yaw: Math.PI },
    { position: V(E1.x, E1.y, E1.z), radius: 3, yaw: -Math.PI / 2 },
    { position: V(H1.cx, 60, H1.cz), radius: 4, yaw: -Math.PI / 2 },
    { position: V(I3.x, I3.y, I3.z), radius: 3.5, yaw: 0 },
    { position: V(L1.x, L1.y, L1.z), radius: 4, yaw: 0 },
    { position: V(s2.x, s2.y, s2.z), radius: 3, yaw: Math.atan2(-6.5, 10) },
    { position: V(s4.x, s4.y, s4.z), radius: 3.5, yaw: Math.PI / 2 },
  ];
  const goal = { position: V(1, 118, 93), radius: 3.6 };
  const orbs = [V(1.5, 15.4, -4.5), V(-1, 12.4, 41.6), V(H1.cx + Math.cos(H1.th0 + 3 * Math.PI) * 7.8, helixY(H1.th0 + 3 * Math.PI), H1.cz + Math.sin(H1.th0 + 3 * Math.PI) * 7.8),
    V(-19, 60, -42), V(k1.x, k1.y, k1.z), V(-64, chuteY(5), 5), V(s3.x, s3.y, s3.z), V(f2.x, f2.y, f2.z)].map(p => ({ position: p }));
  const npcs = [{
    position: V(-5.5, 10, 74.5), yaw: Math.PI * 0.75, name: 'Juf Zoef', hoodie: 0xff6ad5, scarf: 0xffe066, hair: 0x7a4cff,
    lines: ['Welkom bij de Hemeltoren-race! Na 3… 2… 1… GO! loopt de klok.',
      'Val je eraf? Dan zet de toren je terug bij het laatste checkpoint — met 3 tellen straf.',
      'Op de wenteltrap rollen sporenballen naar beneden: spring eroverheen, of maak een salto erdoorheen!',
      'De oranje pijlen op de glijbaan geven turbo. En windzuilen blazen je omhoog — stuur op tijd naar het plateau.',
      'Durf je? Er zijn kortere wegen: zwevende kristallen, een smalle gele balk… Wie is het snelst?'],
  }];

  // ===================================================================
  //  Speler-hook: windzuilen, turbo, sporenballen, valgrens
  // ===================================================================
  const level = {};
  let lastGroundY = spawn.y, hookPrev = new THREE.Vector3().copy(spawn), boostT = 0, ballCd = 0;
  const _hd = new THREE.Vector3();
  function playerHook(p, dt, api = {}) {
    if (!p || !(dt > 0)) return;
    // teleport (terugzetten) → valgrens opnieuw meten
    if (p.pos.distanceToSquared(hookPrev) > 25) lastGroundY = p.pos.y;
    hookPrev.copy(p.pos);
    if (p.grounded) lastGroundY = p.pos.y;
    // windzuilen
    let inWind = false;
    for (const w of WIND) {
      const dx = p.pos.x - w.x, dz = p.pos.z - w.z;
      if (dx * dx + dz * dz > w.r * w.r || p.pos.y < w.y0 - 0.5 || p.pos.y > w.y1 + 2) continue;
      inWind = true;
      const fade = p.pos.y > w.y1 ? 1 - (p.pos.y - w.y1) / 2 : 1;
      const grav = 24 * (p.vel.y < 0 ? 1.25 : 1);
      p.vel.y = Math.min(9, p.vel.y + (grav + 20) * fade * dt + (p.vel.y < -2 ? 30 * dt : 0));
      if (p.grounded) p.grounded = false;
      p.jumps = Math.min(p.jumps || 0, 1); lastGroundY = Math.max(lastGroundY, p.pos.y - 3);
      if (api.sparkles && Math.random() < dt * 6) api.sparkles.trail?.(_hd.set(p.pos.x, p.pos.y + 0.3, p.pos.z));
    }
    level.inWind = inWind;
    // turbo: op de glijbaan sneller, turbopijlen geven een extra duw
    let mul = 1;
    if (p.grounded && !p.groundRef) {
      const c = chuteAt(p.pos.x, p.pos.z);
      if (c !== null && Math.abs(p.pos.y - c) < 0.15) {
        mul = 1.55;
        for (const b of BOOSTS) if (Math.abs(p.pos.z - b.z) < b.r && Math.abs(p.pos.x - b.x) < 2) { if (boostT < 1.2) api.sfx?.('whoosh'); boostT = 1.6; }
      }
    }
    boostT = Math.max(0, boostT - dt);
    if (boostT > 0) mul = Math.max(mul, 1.55 + 0.45 * Math.min(1, boostT / 0.8));
    const cur = p.speedMul || 1;
    p.speedMul = mul > cur ? mul : cur + (mul - cur) * Math.min(1, dt * (p.grounded ? 2.5 : 0.6));
    // sporenballen
    ballCd = Math.max(0, ballCd - dt);
    for (const b of balls) {
      if (!b.alive) continue;
      const dx = p.pos.x - b.pos.x, dy = p.pos.y + 0.5 - b.pos.y, dz = p.pos.z - b.pos.z;
      if (dx * dx + dy * dy + dz * dz > (ballR + 0.55) ** 2) continue;
      if (p.flip >= 0 || (p.vel.y < -1 && p.pos.y > b.pos.y + 0.1)) {   // salto of erop springen: plop!
        b.alive = false; b.pop = 0.6; api.sfx?.('stomp'); api.sparkles?.burst?.(b.pos, 30, [0xff7ad9, 0xffffff, 0xffd84a]);
        if (p.flip < 0) { p.vel.y = 9; p.jumps = 1; }
      } else if (ballCd <= 0) {
        // duw de trap áf (in de rolrichting van de bal), niet zijwaarts over de leuning
        ballCd = 0.9; const tx = Math.sin(b.th), tz = -Math.cos(b.th);
        p.vel.x = tx * 6.5; p.vel.z = tz * 6.5; p.vel.y = 4.5; p.knock = 0.3; p.grounded = false; p.hurt = Math.max(p.hurt || 0, 0.6);
        api.sfx?.('bounce'); api.sparkles?.burst?.(b.pos, 16, [0xff7ad9, 0xffffff]);
      }
    }
    level.killY = lastGroundY - 11;
  }

  // ===================================================================
  //  update()
  // ===================================================================
  const time = { t: 0 };
  const _o = new THREE.Object3D();
  function update(dt, t, playerPos) {
    if (!(dt > 0)) dt = 0; if (dt > 0.1) dt = 0.1;
    time.t = t ?? (time.t + dt);
    if (playerPos) {
      hintY = playerPos.y;
      for (const L of lod) { const d = L.c.distanceTo(playerPos) - L.rad; L.o.visible = d < L.dist; }
    }
    for (const m of movers) placeMover(m, time.t, dt);
    for (const b of bouncers) {
      if (playerPos && Math.hypot(playerPos.x - b.x, playerPos.z - b.z) < b.r + 0.3 && Math.abs(playerPos.y - b.y) < 0.4) b.squash = 1;
      b.squash = Math.max(0, b.squash - dt * 3);
      const s = b.squash, wob = Math.sin(time.t * 22) * s;
      b.mesh.scale.set(1 + 0.2 * s, 1 - 0.35 * s + 0.1 * wob, 1 + 0.2 * s);
    }
    // windzuilen
    windTex.offset.y -= dt * 1.4;
    for (let i = 0; i < WP; i++) {
      const s = windSeed[i]; s.y += s.sp * dt * 1.2; if (s.y > 1) s.y -= 1;
      const w = s.w, a = s.a + time.t * 0.8;
      windPos[i * 3] = w.x + Math.cos(a) * s.rr; windPos[i * 3 + 1] = w.y0 + (w.y1 - w.y0 + 2) * s.y; windPos[i * 3 + 2] = w.z + Math.sin(a) * s.rr;
    }
    windPts.geometry.attributes.position.needsUpdate = true;
    // sporenballen rollen de trap af
    for (let i = 0; i < BALLS; i++) {
      const b = balls[i];
      if (!b.alive) {
        b.pop -= dt;
        if (b.pop <= -3) { b.alive = true; b.th = H1.th1 - 0.3; b.lane = H1.r0 + 1.0 + rand() * 1.9; }
        _o.position.set(0, -999, 0); _o.scale.setScalar(0.001);
      } else {
        b.th -= BALL_W * dt * (7.8 / b.lane);
        if (b.th < H1.th0 + 0.3) { b.alive = false; b.pop = 0; }
        b.pos.set(H1.cx + Math.cos(b.th) * b.lane, helixY(b.th) + ballR, H1.cz + Math.sin(b.th) * b.lane);
        b.spin += dt * 7;
        _o.position.copy(b.pos); _o.rotation.set(b.spin, b.th, 0); _o.scale.setScalar(1);
      }
      _o.updateMatrix(); ballMesh.setMatrixAt(i, _o.matrix);
    }
    ballMesh.instanceMatrix.needsUpdate = true;
    matPulse.opacity = 0.65 + 0.35 * Math.sin(time.t * 4);
    halo.material.opacity = 0.7 + 0.15 * Math.sin(time.t * 2.3);
    for (const f of fireflies) try { f.update(dt, time.t); } catch { /* decoratief */ }
    try { sky?.update?.(dt, time.t); } catch { /* decoratief */ }
  }
  update(0, 0, spawn);

  console.info('[hemeltoren] gebouwd:', { meshes: drawMeshes, colliders: colliders.length, route: route.length, lengte: Math.round(total) });

  Object.assign(level, {
    id: COURSE_ID,
    name: 'De Hemeltoren',
    introSpot: { position: spawn.clone(), yaw: spawnYaw },
    spawn, spawnYaw,
    groundHeight,
    colliders, npcs, monsterSpawns: [], orbs, checkpoints, goal,
    portals: [], streams: [], frogs: [], fireflies,
    sky,
    update,
    killY: spawn.y - 11,
    lightTarget: spawn.clone(),
    playerHook, progressAt,
    race: { id: COURSE_ID, start: { pos: V(0, 10, START_Z), dir: V(0, 0, -1) }, penalty: 3 },
    winText: 'Je stond op de Hemeltop, hoger dan de wolken! Kun je het nóg sneller?',
    dispose() { try { windTex.dispose(); cloudTex.dispose(); bankTex.dispose(); } catch { /* */ } },
    debug: { route, H1, CH, WIND, BOOSTS, bouncers, movers, balls, plats, helixY, chuteY, surfaceY, setHint: y => { hintY = y; }, total },
  });
  return level;
}

// zachte gloei-stip (uit env.js als die er is)
let _glow = null;
function glowTex(env) {
  if (_glow) return _glow;
  try { if (env?.makeGlowTexture) return (_glow = env.makeGlowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)')); } catch { /* */ }
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (_glow = new THREE.CanvasTexture(c));
}
