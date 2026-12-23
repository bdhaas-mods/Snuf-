// actors.js — alle figuren van SNUF KNALT!  (ART)
// ---------------------------------------------------------------------------------------------------------------------
// await loadActors()                       één keer, vóór createSnuf/createPip/createHelper('vuurvogel')  (rest werkt meteen)
// Elk figuur: { root, update(dt, t, opts), setAction(naam, extra), action, dispose() } — 1 eenheid = 1 m, voeten op y=0, kijkt naar +x.
// createSnuf() / createPip()               ± 2,2 m / 1,8 m hoog. Draaipunt in de lucht = CENTER (0,9 m boven de voeten): zet root.position = zwaartepunt − CENTER.
//    opts: { vx, vy, pull }  acties: klaar, gespannen, vlieg, stuiter, duik, inslag, vuurvogelhang, slak, bubbel, moe, juich
//    'stuiter' gaat na 0,31 s vanzelf over in 'vlieg'.  .bump(v) = extra veer (− plat, + lang).  .anchor('nose'|'handL'|'handR'|'head', out)
// createBlub(kind) kinds: drup, bolle, sliert, knob, gulle (alleen munten), plak, rover, helm (alleen te dashen), juicher (sfeer)   acties: stil, loop, paniek, kijk, plat, juich, vrij
// createBlubField(scene) → zie blubs.js: spawn/kill/update/list/clear
// createPortier(0|1|2)  Dommel, Miss Mirror, Colonel Chestnut (3–3,6 m, kijkt naar −x, naar de Knalpaddo). acties: idle, geraakt, ko, juich.
//    .weak (true op het zwakke moment), .weakIn (sec tot volgende zwakke moment), .hitY (hoogte buik), .naam; opts: { hp: 0..1 } → pleister en bult
// createKnalpaddo()  .setPull(0..1, hoekRad)  .release()  .seat(out) = wereldpunt waar Snufs voeten staan, .axis = hoek van de kelk (rad)
// createHelper(kind) boembes, raketslak, vuurvogel, pluis, bubbel, doornstruik, gulle, plak   .r = straal voor botsing, .cy = midden-hoogte
//    boembes: loop, tik, boem · raketslak: idle, vlieg · vuurvogel: vlieg, grijp, slag · pluis: zweef, toverij · bubbel: rol (opts.n = gevangen Blubs 0-3, opts.rider = true als Snuf erin zit: gezicht weg), plop
//    HANG = afstand voeten Snuf → voeten vuurvogel bij hangen; RIDE = zadel op de raketslak
// createEi()  acties: zweef, tik (elke keer een barst erbij), open   .crack 0..3
// ---------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { ST, V2D, F2D, reg, hullMat, regHull, setStyle, STIJLEN } from './stijl.js';
export { setStyle, STIJLEN };
import { TAU, PI, clamp, lerp, damp, sst, fr, hash, back, U, SHADE, FS_HEAD, builder, blobGeo, lathe, sph, tubeGeo, eye, Rig } from './artkit.js';
import { loadCharacterBase, createCharacter, lodReady } from './character.js';
import { createBlub, createBlubField, BLUB_KINDS, BLUB_COLORS, opp } from './blubs.js';
import { VEREN } from './physics.js';
import { METER_GROEN, METER_ORANJE } from './balance.js';
export { createBlub, createBlubField, BLUB_KINDS, BLUB_COLORS };
export const CENTER = 0.9;
export const HANG = { x: -0.15, y: 1.75 };   // vuurvogel.root = snuf.root + HANG
export const RIDE = { x: -0.05, y: 0.62 };   // snuf.root = slak.root + RIDE (in de draaiing van de slak)

let _load = null;
export function loadActors() { return _load || (_load = Promise.all([loadCharacterBase(), lodReady]).catch((e) => { _load = null; throw e; })); }

// =====================================================================================================================
// SNUF en PIP
// =====================================================================================================================
const NP = 41;   // houding: gL 0-5, gR 6-11, sL 12-17, sR 18-23, lx lz tw udy hrx hry hrz mo eye eyeS brow nose noseRed tilt yaw sq
const I = { lx: 24, lz: 25, tw: 26, udy: 27, hrx: 28, hry: 29, hrz: 30, mo: 31, eye: 32, eyeS: 33, brow: 34, nose: 35, red: 36, tilt: 37, yaw: 38, sq: 39, boot: 40 };
const setG = (o, b, x, y, z, rx = 0, ry = 0, rz = 0) => { o[b] = x; o[b + 1] = y; o[b + 2] = z; o[b + 3] = rx; o[b + 4] = ry; o[b + 5] = rz; };
const gL = (o, x, y, z, a, b, c) => setG(o, 0, x, y, z, a, b, c), gR = (o, x, y, z, a, b, c) => setG(o, 6, x, y, z, a, b, c), sL = (o, x, y, z, a, b, c) => setG(o, 12, x, y, z, a, b, c), sR = (o, x, y, z, a, b, c) => setG(o, 18, x, y, z, a, b, c);
const POSES = {
  klaar(o, k, t) { const b = Math.sin(t * 9); gL(o, -0.36, 0.80 + 0.03 * b, 0.42, -1.3, 0, 0.5); gR(o, 0.34, 0.86 - 0.03 * b, 0.36, -1.3, 0, -0.5); sL(o, -0.08, 0, 0.10); sR(o, 0.08, 0, -0.10); o[I.udy] = 0.02 * b; o[I.sq] = 1 + 0.018 * b; o[I.lx] = 0.12; o[I.hrx] = -0.10; o[I.mo] = 0.1; o[I.brow] = -0.022; o[I.eye] = 0.86; o[I.yaw] = 0.92; },   // vuisten omhoog, klaar voor actie
  gespannen(o, k, t, c) {   // diep in de kelk, vuisten naar achteren, blik op de poort
    const p = c.pull, tr = Math.sin(t * 95) * 0.014 * p; gL(o, -0.44, 0.42, -0.28, 0.9, 0, 0.5); gR(o, 0.44, 0.42, -0.28, 0.9, 0, -0.5); o[I.lx] = 0.34 * p; o[I.hrx] = -0.42 * p; o[I.lz] = tr; o[I.sq] = 1 - 0.24 * p + tr; o[I.eye] = 1 - 0.32 * p; o[I.brow] = -0.03 * p; o[I.mo] = -0.35; o[I.yaw] = 0.92; sL(o, -0.04, 0, -0.08); sR(o, 0.04, 0, 0.1);
  },
  vlieg(o, k, t, c) {   // strak als een pijl: vuist vooruit, andere arm langs het lijf, benen gestrekt bij elkaar
    const a = Math.atan2(c.vy, Math.max(6, c.vx)), f = Math.sin(t * 34) * 0.012; gL(o, -0.20, 1.26, 0.80 + f, -1.2, 0, 0.1); gR(o, 0.36, 0.46, -0.34 + f, 0.9, 0, -0.2); sL(o, 0.03, 0.10 + f, -0.30, 1.15); sR(o, -0.03, 0.17 - f, -0.24, 1.0);
    o[I.tilt] = clamp(a * 0.85, -0.85, 0.95) - 0.88; o[I.hrx] = -0.62; o[I.lx] = 0.05; o[I.mo] = 0.0; o[I.eye] = 0.8; o[I.brow] = -0.03; o[I.yaw] = 1.0; o[I.sq] = 1 + clamp(c.speed / 75, 0, 1) * 0.16;
  },
  stuiter(o, k, t) {   // korte, strakke salto; daarna meteen weer de vlieghouding
    const e = 1 - (1 - clamp(k / 0.30, 0, 1)) ** 2; gL(o, -0.32, 0.72, 0.36, -0.9, 0, 0.3); gR(o, 0.32, 0.72, 0.36, -0.9, 0, -0.3); sL(o, -0.02, 0.26, 0.14, -0.3); sR(o, 0.02, 0.26, 0.10, -0.3); o[I.mo] = 0.2; o[I.eye] = 0.85; o[I.brow] = -0.02; o[I.hrx] = 0.15; o[I.yaw] = 0.95; o[I.tilt] = -(TAU + 0.88) * e; o[I.sq] = 1 + 0.26 * Math.exp(-k * 16);
  },
  duik(o, k, t) {   // DASH: laarzen eerst, benen gestrekt samen, vuist gebald omhoog, strak als een heipaal
    const f = Math.sin(t * 70) * 0.012; gL(o, -0.34, 1.18, -0.20 + f, 0.4, 0, 0.4); gR(o, 0.26, 0.60, 0.40, -1.2, 0, -0.3); sL(o, 0.05, 0.00, 0.12 + f, -0.18); sR(o, -0.05, -0.08, 0.02 - f, -0.12);
    o[I.tilt] = 0.42; o[I.lx] = 0.16; o[I.hrx] = 0.10; o[I.eye] = 0.62; o[I.brow] = -0.045; o[I.mo] = -0.35; o[I.yaw] = 0.95; o[I.boot] = 0.45;
  },
  inslag(o, k, t) {   // heldenlanding: 0,04 s plat, veert binnen 0,12 s terug tot een lage hurk met vuist op de grond
    const s = k < 0.04 ? 0.50 : 0.80 + 0.28 * Math.exp(-(k - 0.04) * 26) * Math.sin((k - 0.04) * 42); gL(o, -0.24, 0.12, 0.50, -0.2, 0, 0); gR(o, 0.72, 0.92, -0.30, 0.8, 0, -1.0); sL(o, -0.16, 0, 0.26, -0.1); sR(o, 0.14, 0, -0.30, 0.6); o[I.udy] = -0.14; o[I.lx] = 0.42; o[I.hrx] = -0.50; o[I.sq] = s; o[I.eye] = 0.78; o[I.brow] = -0.04; o[I.mo] = -0.2; o[I.yaw] = 0.9; o[I.tilt] = 0; o[I.boot] = 0.2;
  },
  vuurvogelhang(o, k, t) { const f = Math.sin(t * 11), s = Math.sin(t * 4); gL(o, -0.40, 1.92, 0.34, 0, 0, 0.1); gR(o, 0.36, 1.98, 0.30, 0, 0, -0.1); sL(o, -0.02, 0.02, -0.18 + 0.08 * f, 0.7); sR(o, 0.02, 0.10, -0.10 - 0.08 * f, 0.5); o[I.tilt] = -0.40 - 0.07 * s; o[I.hrx] = -0.38; o[I.mo] = 0.2; o[I.eye] = 0.88; o[I.brow] = -0.02; o[I.yaw] = 0.95; o[I.sq] = 1.05; o[I.udy] = 0.05; },
  slak(o, k, t) { const f = Math.sin(t * 16); gL(o, -0.30, 0.62, 0.46, -1.2, 0, 0.1); gR(o, 0.86, 1.46 + 0.06 * f, 0.10, 0, 0, -0.9); sL(o, -0.10, 0.05, 0.26, -0.4); sR(o, 0.10, 0.05, -0.10, 0.3); o[I.lx] = 0.26; o[I.udy] = -0.06 + 0.015 * f; o[I.hrx] = -0.32; o[I.mo] = 0.5; o[I.eye] = 0.85; o[I.brow] = -0.025; o[I.yaw] = 0.95; o[I.tilt] = -0.16; },
  bubbel(o, k, t) { const f = Math.sin(t * 24), g = Math.cos(t * 24); gL(o, -0.40, 0.72 + 0.06 * g, 0.12 - 0.34 * f, -1.0, 0, 0.2); gR(o, 0.40, 0.72 - 0.06 * g, 0.12 + 0.34 * f, -1.0, 0, -0.2); sL(o, 0, 0.20 * Math.max(0, g), 0.30 * f, -0.7 * f); sR(o, 0, 0.20 * Math.max(0, -g), -0.30 * f, 0.7 * f); o[I.lx] = 0.2; o[I.hrx] = -0.2; o[I.mo] = 0.1; o[I.eye] = 0.85; o[I.brow] = -0.025; o[I.yaw] = 0.98; o[I.udy] = 0.05 * Math.abs(f); },   // sprint op de plaats
  moe(o, k, t) {   // op één knie, vuist op de grond, zwaar ademen
    const b = Math.sin(t * 8), w = sst(0, 0.12, k); gL(o, -0.26, 0.14, 0.42, -0.2, 0, 0); gR(o, 0.30, 0.46, 0.30, -0.9, 0, -0.2); o[I.udy] = -0.17 * w; sL(o, -0.10, 0, 0.20); sR(o, 0.10, 0.0, -0.30, 0.8); o[I.lx] = 0.34 + 0.03 * b; o[I.hrx] = 0.06 + 0.05 * b; o[I.mo] = 0.5 + 0.4 * b; o[I.eye] = 0.55; o[I.brow] = -0.01; o[I.sq] = 1 + 0.022 * b; o[I.yaw] = 0.75;
  },
  geprikt(o, k, t) {   // zit vast op de stekels: benen wijd vooruit, armen maaien, ogen als schoteltjes
    const f = Math.sin(t * 31), g = Math.cos(t * 27); gL(o, -0.80, 1.34 + 0.20 * f, 0.10 + 0.12 * g, 0, 0, 0.9); gR(o, 0.80, 1.34 - 0.20 * g, 0.10 + 0.12 * f, 0, 0, -0.9); sL(o, -0.24, 0.42 + 0.08 * g, 0.52, -1.0); sR(o, 0.24, 0.42 - 0.08 * g, 0.52, -1.0); o[I.lx] = -0.10; o[I.hrx] = -0.12 + 0.06 * f; o[I.hrz] = 0.10 * g; o[I.mo] = 1; o[I.eye] = 1.22; o[I.brow] = 0.03; o[I.yaw] = 0.9; o[I.sq] = 1 + 0.03 * f;
  },
  bal(o, k, t, c) {   // opgerold: knieën tegen de borst, armen eromheen, kin op de borst; de hele bal rolt om zijn midden
    gL(o, -0.40, 0.62, 0.52, -1.1, 0, 0.7); gR(o, 0.40, 0.62, 0.52, -1.1, 0, -0.7); sL(o, -0.02, 0.46, 0.34, -0.5); sR(o, 0.02, 0.46, 0.30, -0.5); o[I.lx] = 0.42; o[I.udy] = -0.16; o[I.hrx] = 0.42; o[I.sq] = 0.86; o[I.eye] = 0.7; o[I.brow] = -0.02; o[I.mo] = -0.2; o[I.yaw] = 0.95; o[I.tilt] = c.rol || 0;
  },
  juich(o, k, t) { const h = Math.max(0, Math.sin(t * 10)); gL(o, -0.72, 1.62 + 0.20 * h, 0.22, 0, 0, 0.2); gR(o, 0.40, 0.70, 0.30, -1.1, 0, -0.3); o[I.udy] = 0.14 * h; sL(o, -0.12, 0.1 * h, 0.04); sR(o, 0.12, 0.1 * h, 0.04); o[I.sq] = 0.95 + 0.08 * h; o[I.mo] = 0.9; o[I.hrx] = -0.22; o[I.eye] = 0.95; o[I.brow] = -0.012; o[I.yaw] = 0.55; },   // vuist in de lucht
};
export const SNUF_ACTIONS = Object.keys(POSES);
const FAST = { duik: 75, inslag: 90, stuiter: 60, vlieg: 34, gespannen: 40 };
function makeHero(opt, scale) {
  const ch = createCharacter({ lod: true, scale, ...opt }); ch.setLodForce(true);
  const root = new THREE.Group(), dirG = new THREE.Group(), strG = new THREE.Group(), tilt = new THREE.Group(), inner = new THREE.Group(), C = 0.9 * scale;
  root.name = opt.name; root.add(dirG); dirG.add(strG); strG.add(tilt); tilt.add(inner); inner.add(ch.root); dirG.position.y = C; inner.position.y = -C;
  const cur = new Float32Array(NP), tgt = new Float32Array(NP), ctx = { vx: 0, vy: 0, pull: 0, speed: 0 };
  const pose = { w: 1, gL: new Float32Array(6), gR: new Float32Array(6), sL: new Float32Array(6), sR: new Float32Array(6), lx: 0, lz: 0, tw: 0, udy: 0, hrx: 0, hry: 0, hrz: 0, mo: 0, eye: 1, eyeS: 1, brow: 0, sy: 0 }, arg = { grounded: true, speed: 0, pose };
  let action = 'klaar', k = 0, spr = 0, sprV = 0, first = true;
  
  const self = {
    root, ch, scale, center: CENTER, get action() { return action; }, get time() { return k; },
    setAction(n, extra) { if (!POSES[n]) n = 'vlieg'; if (n === action && n !== 'stuiter' && n !== 'inslag') return; if (action === 'stuiter' || n === 'stuiter' || action === 'bal') cur[I.tilt] = cur[I.tilt] % TAU; if (cur[I.tilt] < -PI * 1.2) cur[I.tilt] += TAU; action = n; k = 0; if (n === 'moe') sprV -= 6; if (n === 'duik') sprV += 9; if (n === 'vlieg' && extra?.launch) sprV += 16; },
    bump(v) { sprV += v; }, flash: (v) => ch.setFlash(v),
    anchor(n, out) { return ch.getAnchor(n, out); },
    update(dt, t, o) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; self.step(h, t - q, o); } while (q > 1e-4); },
    step(dt, t, o) {
      k += dt; if (o) { if (o.vx !== undefined) ctx.vx = o.vx; if (o.vy !== undefined) ctx.vy = o.vy; if (o.pull !== undefined) ctx.pull = o.pull; ctx.rol = o.rol || 0; } ctx.speed = Math.hypot(ctx.vx, ctx.vy);
      if (action === 'stuiter' && k > 0.31) { cur[I.tilt] += TAU; action = 'vlieg'; }
      tgt.fill(0); tgt[I.eye] = tgt[I.eyeS] = tgt[I.nose] = tgt[I.sq] = 1; POSES[action](tgt, k, t, ctx);
      const r = first ? 1 : 1 - Math.exp(-(FAST[action] || 28) * dt); first = false; for (let i = 0; i < NP; i++) cur[i] += (tgt[i] - cur[i]) * r;
      if (action === 'inslag' || action === 'stuiter') cur[I.sq] = tgt[I.sq]; if (action === 'stuiter' || action === 'bal') cur[I.tilt] = tgt[I.tilt];
      for (let i = 0; i < 6; i++) { pose.gL[i] = cur[i]; pose.gR[i] = cur[6 + i]; pose.sL[i] = cur[12 + i]; pose.sR[i] = cur[18 + i]; }
      pose.lx = cur[I.lx]; pose.lz = cur[I.lz]; pose.udy = cur[I.udy]; pose.hrx = cur[I.hrx]; pose.hry = cur[I.hry]; pose.hrz = cur[I.hrz]; pose.mo = cur[I.mo]; pose.eye = cur[I.eye]; pose.eyeS = cur[I.eyeS]; pose.brow = cur[I.brow];
      pose.boot = cur[I.boot];
      sprV += (-spr * 900 - sprV * 38) * dt; spr = clamp(spr + sprV * dt, -0.45, 0.6);
      // rek langs de vliegrichting (in de lucht) of recht omhoog (op de grond)
      const air = action === 'vlieg' || action === 'duik', a = action === 'duik' ? -PI / 2 + 0.2 : air && ctx.speed > 3 ? Math.atan2(ctx.vy, ctx.vx) : PI / 2, s = clamp((air ? (action === 'duik' ? 1.20 : 1) + (cur[I.sq] - 1) : cur[I.sq]) + spr, 0.3, 1.8), q = 1 / Math.sqrt(s);
      dirG.rotation.z = a; strG.scale.set(s, Math.min(q, 1.7), Math.min(q, 1.7)); tilt.rotation.z = -a + cur[I.tilt];
      dirG.position.y = C * (air || action === 'stuiter' || action === 'bal' || action === 'vuurvogelhang' || action === 'bubbel' ? CENTER / C : s);   // op de grond: voeten blijven staan
      if (ST.n) { const sm = ch.smeer, sp2 = ctx.speed; let x = 0, y = 0; if (action === 'duik') y = k < 0.03 ? 0.8 : 1.7; else if (action === 'inslag' && k < 0.05) y = 0.6; else if ((action === 'vlieg' || action === 'stuiter') && sp2 > 26) { const q = clamp((sp2 - 40) / 60, 0, 1) * 0.35 + (k < 0.08 ? 1.3 : 0); x = -ctx.vx / sp2 * q; y = -ctx.vy / sp2 * q; } sm.set(x, y); }   // smear: één kant van de tekening wordt uitgetrokken
      inner.children[0].rotation.y = cur[I.yaw]; ch.update(dt, arg);
    },
    dispose() { root.parent?.remove(root); ch.dispose(); },
  };
  self.update(0.016, 0, null); return self;
}
export function createSnuf() { return makeHero({ name: 'Snuf', nose: 1.12 }, 1.22); }
export function createPip() { return makeHero({ name: 'Pip', hoodie: 0xffb52e, scarf: 0x37d8ff, hair: 0x7a5cff, nose: 0.75 }, 0.98); }

// =====================================================================================================================
// gezicht en ledematen voor de grote figuren (kijkrichting 3/4 naar de camera)
// =====================================================================================================================
const FA = 1.06, FD = [Math.cos(FA), 0, Math.sin(FA)], FR = [Math.sin(FA), 0, -Math.cos(FA)], RY = PI / 2 - FA;
const face = (u, y, d) => [FD[0] * d + FR[0] * u, y, FD[2] * d + FR[2] * u];
const xGeo = () => { const b = new THREE.BoxGeometry(1, 0.24, 0.2); return b; };
function xEye(b, bone, p, r) { for (const s of [-1, 1]) b.add(xGeo(), 0x2a1550, { b: bone, p, r: [0, RY, s * 0.78], s: r * 1.7, g: 0.3 }); }
const wrap = (rig, flip) => { const root = new THREE.Group(); if (flip) rig.root.scale.x = -1; root.add(rig.root); return root; };

// =====================================================================================================================
// PORTIERS
// =====================================================================================================================
const PN = (ey, my, ed, sh) => ({
  lijf: [null, 0, 0, 0], hoed: ['lijf', 0, sh.hat, 0], eL: ['lijf', ...face(-sh.eu, ey, ed)], eR: ['lijf', ...face(sh.eu, ey, ed)], pL: ['eL', ...face(-sh.eu, ey, ed)], pR: ['eR', ...face(sh.eu, ey, ed)],
  mond: ['lijf', ...face(0, my, sh.md)], aL: ['lijf', ...face(-sh.ax, sh.ay, 0.1)], aR: ['lijf', ...face(sh.ax, sh.ay, 0.1)], fL: [null, 0.05, 0.2, 0.55 * sh.st], fR: [null, 0.05, 0.2, -0.5 * sh.st],
  xL: ['lijf', ...face(-sh.eu, ey, ed + sh.er)], xR: ['lijf', ...face(sh.eu, ey, ed + sh.er)], pleister: ['lijf', ...sh.pl], bult: ['lijf', ...sh.bu], e1: ['lijf', ...sh.e1], e2: ['lijf', ...sh.e2], brow: ['lijf', ...face(0, ey + sh.er * 1.2, ed + sh.er * 0.6)],
});
function base(b, B, N, o) {
  for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR', p = N[e].slice(1); eye(b, { p, r: o.er * (s < 0 ? 1 : 0.92), dir: [FD[0] + FR[0] * s * 0.1, 0, FD[2] + FR[2] * s * 0.1], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], pr: o.pr || 0.46 }); xEye(b, B[s < 0 ? 'xL' : 'xR'], N[s < 0 ? 'xL' : 'xR'].slice(1), o.er);
    const f = N[s < 0 ? 'fL' : 'fR']; b.ell(o.foot, [f[1] + 0.12, 0.2, f[3]], [0.46, 0.22, 0.3], { b: B[s < 0 ? 'fL' : 'fR'], j: o.fj ?? 0.7, g: 0.9 });
    const a = N[s < 0 ? 'aL' : 'aR'], dx = s < 0 ? -0.32 : 0.36; b.tube(o.arm, [[a[1], a[2], a[3], 0.2], [a[1] + dx * 0.8, a[2] - 0.38, a[3] + 0.12, 0.16], [a[1] + dx * 1.1, a[2] - 0.78, a[3] + 0.22, 0.17]], { b: B[s < 0 ? 'aL' : 'aR'], j: 0.8, g: 1, seg: 9 }); b.ell(o.hand || o.arm, [a[1] + dx * 1.15, a[2] - 0.9, a[3] + 0.24], [0.25, 0.24, 0.23], { b: B[s < 0 ? 'aL' : 'aR'], j: o.hand ? 0 : 0.8, g: 0.8 });
    if (o.brow) b.tube(o.brow, [[...face(s * o.eu * 0.35, N.eL[2] + o.er * (o.bIn ?? 0.85), N.brow ? o.ed + o.er * 0.8 : 0), 0.05], [...face(s * o.eu * 1.0, N.eL[2] + o.er * 1.25, o.ed + o.er * 0.75), 0.075], [...face(s * o.eu * 1.7, N.eL[2] + o.er * 1.1, o.ed + o.er * 0.35), 0.04]], { b: B.brow, seg: 6, g: 0.5 }); }
  const m = N.mond.slice(1); b.ell(0x4a0f3c, m, [o.mw, 0.26, 0.16], { b: B.mond, r: [0, RY, 0], g: 0.4, seg: [18, 12] }); b.ell(0xff6f8f, [m[0] + FD[0] * 0.07, m[1] - 0.12, m[2] + FD[2] * 0.07], [o.mw * 0.6, 0.12, 0.12], { b: B.mond, r: [0, RY, 0], gl: 0.15 });
  if (o.teeth) for (const u of [-0.4, 0.4]) { const q = face(u * o.mw, m[1] + 0.2, o.md + 0.1); b.add(new THREE.BoxGeometry(0.15, 0.14, 0.07), 0xfff4e0, { b: B.mond, p: q, r: [0, RY, 0], g: 0.8 }); }
  { const p = N.pleister.slice(1); for (const s of [-1, 1]) b.add(new THREE.CapsuleGeometry(0.075, 0.36, 3, 8), 0xffd9b0, { b: B.pleister, p, r: [0, o.plR ?? RY, s * 0.78], s: [1, 1, 0.5], gl: 0.1 }); }
  { const p = N.bult.slice(1); b.ell(0xff7a8a, [p[0], p[1] + 0.12, p[2]], [0.24, 0.3, 0.24], { b: B.bult, j: 0.8, g: 1 }); }
}
const TP = 1.25;   // tempo van de portier-cyclus
const PORTIERS = [
  { // ---- DOMMEL: slaperige piccolo. Zwak: als hij enorm gaapt ----
    naam: 'Dozer', hitY: 1.5, cyc: 3.6, w0: 2.0, w1: 2.95,
    sh: { eu: 0.4, er: 0.34, md: 1.1, ax: 1.05, ay: 1.75, st: 1, hat: 2.85, pl: face(0.62, 1.05, 0.98), bu: [-0.45, 2.75, 0.25], e1: face(-1.18, 0.95, 0.4), e2: face(0, 0.95, 1.05) }, ey: 2.2, my: 1.55, ed: 0.72,
    build(b, B, N) {
      const c = 0x5a7dff; b.add(lathe([[0, 0.08], [0.9, 0.12], [1.28, 0.7], [1.2, 1.35], [0.9, 2.0], [0.74, 2.5], [0.45, 2.85], [0, 2.95]], 34), c, { j: 1, g: 1, c2: 0x7a3cf0, gy: [0.1, 1.7] });
      // pakje: rode band met gouden knopen
      b.add(new THREE.TorusGeometry(1.2, 0.09, 8, 36), 0xff4668, { p: [0, 1.12, 0], r: [PI / 2, 0, 0], s: [1.05, 1.05, 1.6], g: 0.5 }); { const p = face(0, 1.12, 1.33); b.ell(0xffd84a, p, [0.2, 0.2, 0.09], { r: [0, RY, 0], gl: 0.35, g: 1 }); }
      // piccolo-hoedje
      b.add(new THREE.CylinderGeometry(0.52, 0.47, 0.42, 22), 0xff4668, { b: B.hoed, p: [0.02, 3.02, 0], r: [0, 0, -0.12], g: 0.5 }); b.add(new THREE.CylinderGeometry(0.535, 0.515, 0.13, 22), 0xffd84a, { b: B.hoed, p: [0.0, 2.86, 0], r: [0, 0, -0.12], g: 1, gl: 0.25 }); b.add(new THREE.CylinderGeometry(0.53, 0.53, 0.05, 22), 0xffd84a, { b: B.hoed, p: [0.045, 3.23, 0], r: [0, 0, -0.12], g: 1, gl: 0.25 }); b.ell(0xffd84a, [0.05, 3.32, 0], 0.11, { b: B.hoed, gl: 0.4 });
      // lantaarntje (e1)
      { const x = N.e1[1], z = N.e1[3] + 0.05; b.add(new THREE.TorusGeometry(0.14, 0.03, 6, 14), 0xffd84a, { b: B.e1, p: [x, 0.86, z], gl: 0.3, g: 1 }); b.add(new THREE.CylinderGeometry(0.1, 0.25, 0.16, 8), 0xff4668, { b: B.e1, p: [x, 0.70, z], g: 0.8 }); b.ell(0xfff0a0, [x, 0.46, z], [0.19, 0.22, 0.19], { b: B.e1, gl: 1.1, g: 0.5 }); b.add(new THREE.CylinderGeometry(0.24, 0.2, 0.09, 8), 0xffd84a, { b: B.e1, p: [x, 0.24, z], gl: 0.2, g: 1 }); }
      // hangsnor
      for (const s of [-1, 1]) b.tube(0x3b2bc0, [[...face(s * 0.05, 1.82, 1.02), 0.1], [...face(s * 0.34, 1.76, 1.04), 0.1], [...face(s * 0.58, 1.5, 0.98), 0.03]], { g: 0.7, j: 0.4, seg: 8 });
      base(b, B, N, { ...PORTIERS[0].sh, ed: 0.72, foot: 0x3b2bc0, arm: c, hand: 0xfff4e6, mw: 0.44, brow: 0x3b2bc0 });
    },
    idle(n, u, t, weak) {   // 0–2,0 streng kijken en met de voet tikken · 2,0–2,95 REUZENGAAP · daarna smakken
      const inh = sst(1.55, 2.0, u) * (1 - sst(2.0, 2.15, u)), g = sst(1.95, 2.15, u) * (1 - sst(2.85, 3.05, u)), sm = sst(3.0, 3.1, u) * (1 - sst(3.45, 3.6, u)), z = sst(0.9, 1.6, u) * (1 - g) * (1 - sst(3.0, 3.2, u));
      n.lijf.sy = 1 + 0.02 * Math.sin(t * 3) + 0.10 * inh + 0.12 * g - 0.03 * z; n.lijf.sx = n.lijf.sz = 1 - 0.05 * inh + 0.05 * g; n.lijf.rz = 0.05 * z * Math.sin(t * 2) + 0.24 * g; n.hoed.rz = 0.25 * g + 0.06 * Math.sin(t * 3); n.hoed.y = 0.14 * g;
      const lid = lerp(1 - 0.55 * z, 0.09, g); n.eL.sy = n.eR.sy = lid; n.pL.x = n.pR.x = 0.05; n.mond.sy = lerp(0.22 + 0.25 * sm * Math.abs(Math.sin(t * 16)), 2.5, g); n.mond.sx = n.mond.sz = lerp(0.8, 1.22, g); n.mond.y = -0.18 * g;
      n.aL.rz = lerp(0.35 + 0.05 * Math.sin(t * 3), -2.5 + 0.12 * Math.sin(t * 22), g); n.aR.rz = lerp(-0.35, 2.4 + 0.12 * Math.sin(t * 20), g); n.fL.rz = 0.35 * Math.max(0, Math.sin(t * 9)) * (1 - g) * (1 - z); n.e1.rz = 0.2 * Math.sin(t * 4); n.brow.y = 0.10 * g - 0.06 * (1 - g) * (1 - z);
    },
  },
  { // ---- JUFFROUW SPIEGEL: ijdel, groot bladschild. Zwak: als ze het schild laat zakken om in haar spiegeltje te kijken ----
    naam: 'Miss Mirror', hitY: 1.6, cyc: 3.9, w0: 2.15, w1: 3.05,
    sh: { eu: 0.33, er: 0.31, md: 0.72, ax: 0.74, ay: 1.75, st: 0.75, hat: 2.95, pl: face(-0.5, 1.0, 0.86), bu: [0.35, 3.1, 0.35], e1: face(0.95, 1.5, 0.75), e2: face(-0.95, 1.6, 0.6) }, ey: 2.45, my: 1.95, ed: 0.5,
    build(b, B, N) {
      const c = 0xff62b8; b.add(lathe([[0, 0.08], [0.82, 0.1], [1.02, 0.5], [0.8, 1.05], [0.56, 1.45], [0.66, 1.95], [0.78, 2.4], [0.6, 2.85], [0, 3.05]], 32), c, { j: 1, g: 1, c2: 0xa430e8, gy: [0.1, 1.6] });
      // rokje van bloemblaadjes, parels
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, x = Math.cos(a), z = Math.sin(a); b.ell(i % 2 ? 0xffe06a : 0xffa63a, [x * 0.92, 0.62, z * 0.92], [0.15, 0.48, 0.3], { r: [0, -a, 0.42], ro: 'YXZ', g: 0.6, gl: 0.08 }); }
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.ell(0xfff4ff, [Math.cos(a) * 0.62, 1.52, Math.sin(a) * 0.62], 0.09, { gl: 0.3, g: 1, seg: [8, 6] }); }
      // kapsel: soft-ijs-krul met bloem
      for (const [y, r, x] of [[2.95, 0.6, 0], [3.25, 0.46, -0.04], [3.5, 0.32, -0.02], [3.72, 0.19, 0.05]]) b.add(new THREE.TorusGeometry(r * 0.62, r * 0.46, 10, 22), 0x6a3cff, { b: B.hoed, p: [x, y, 0], r: [PI / 2 + 0.1, 0.08, 0], g: 0.9, j: 0.4, gl: 0.06 });
      b.ell(0x6a3cff, [0.12, 3.88, 0], [0.1, 0.16, 0.1], { b: B.hoed, g: 0.9, j: 0.4 }); { const p = face(-0.42, 3.05, 0.42); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.ell(0xfff0a0, [p[0] + FR[0] * Math.cos(a) * 0.14, p[1] + Math.sin(a) * 0.14, p[2] + FR[2] * Math.cos(a) * 0.14], [0.1, 0.1, 0.06], { b: B.hoed, gl: 0.25, seg: [8, 6] }); } b.ell(0xff4f8a, [p[0] + 0.05, p[1], p[2] + 0.05], 0.08, { b: B.hoed, gl: 0.4 }); }
      // wimpers, blosjes, lippen
      for (const s of [-1, 1]) { for (const k of [0, 1, 2]) b.tube(0x2a1550, [[...face(s * (0.4 + k * 0.1), 2.66 - k * 0.06, 0.72 - k * 0.05), 0.03], [...face(s * (0.5 + k * 0.17), 2.86 - k * 0.09, 0.74 - k * 0.07), 0.012]], { b: s < 0 ? B.eL : B.eR, seg: 5, div: 1 }); b.ell(0xff3a86, face(s * 0.52, 2.1, 0.55), [0.14, 0.08, 0.06], { r: [0, RY - s * 0.5, 0], gl: 0.25 }); }
      // bladschild (e1): groot, met nerf en gouden rand; spiegeltje (e2)
      const leaf = new THREE.Shape(); leaf.moveTo(0, -1.45); leaf.bezierCurveTo(0.95, -1.05, 1.15, 0.35, 0, 1.5); leaf.bezierCurveTo(-1.15, 0.35, -0.95, -1.05, 0, -1.45); const pr = N.e1.slice(1);
      const lg = new THREE.ExtrudeGeometry(leaf, { depth: 0.1, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 10 }); b.add(lg, 0xffd84a, { b: B.e1, p: [pr[0] + 0.12, pr[1], pr[2] + 0.02], r: [0, PI / 2 - 0.52, 0], s: 1.06, g: 1, gl: 0.12 }); b.add(lg, 0x2fd07a, { b: B.e1, p: [pr[0] + 0.19, pr[1], pr[2] + 0.06], r: [0, PI / 2 - 0.52, 0], s: 0.95, g: 0.8, c2: 0x0f8a78, gy: [0.2, 2.6] });
      { const a = PI / 2 - 0.52, f = (u, y, d) => [pr[0] + 0.19 + Math.sin(a) * d + Math.cos(a) * u, pr[1] + y, pr[2] + 0.06 + Math.cos(a) * d - Math.sin(a) * u]; b.tube(0xb6ff8a, [[...f(0, -1.2, 0.17), 0.05], [...f(0, 0, 0.18), 0.05], [...f(0, 1.2, 0.17), 0.02]], { b: B.e1, seg: 5, gl: 0.2 }); for (const y of [-0.6, -0.1, 0.4]) for (const s of [-1, 1]) b.tube(0xb6ff8a, [[...f(0, y, 0.18), 0.035], [...f(s * 0.52, y + 0.34, 0.17), 0.012]], { b: B.e1, seg: 5, gl: 0.2, div: 1 }); }
      { const p = N.e2.slice(1); b.add(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 8), 0xffd84a, { b: B.e2, p: [p[0], p[1] + 0.1, p[2]], g: 1, gl: 0.2 }); b.add(new THREE.TorusGeometry(0.3, 0.06, 8, 22), 0xffd84a, { b: B.e2, p: [p[0], p[1] + 0.62, p[2]], r: [0, 0.35, 0], g: 1, gl: 0.25 }); b.ell(0xbff4ff, [p[0], p[1] + 0.62, p[2]], [0.29, 0.29, 0.04], { b: B.e2, r: [0, 0.35, 0], gl: 0.7, g: 1 }); }
      base(b, B, N, { ...PORTIERS[1].sh, ed: 0.5, foot: 0x9a2ce0, arm: c, mw: 0.2, brow: 0x6a3cff, bIn: 1.15, pr: 0.52, plR: RY });
    },
    idle(n, u, t) {   // schild hoog en loeren · spiegeltje omhoog, schild zakt, zoentjes = zwak · schrikt, schild op
      const w = sst(1.85, 2.15, u) * (1 - sst(3.05, 3.2, u)), peek = Math.sin(t * 2.2), pre = sst(1.2, 1.7, u) * (1 - w), kus = w * Math.max(0, Math.sin(t * 9));
      n.lijf.sy = 1 + 0.02 * Math.sin(t * 3) + 0.05 * w; n.lijf.rz = lerp(-0.07 + 0.02 * peek, 0.20, w); n.hoed.rz = 0.07 * Math.sin(t * 3 - 0.6) - 0.1 * w; n.hoed.sy = 1 + 0.03 * Math.sin(t * 6);
      n.e1.y = lerp(0.12 + 0.05 * peek, -0.95, w); n.e1.x = lerp(0.12, 0.65, w); n.e1.rz = lerp(0.04 * peek, -1.15, w); n.e2.y = lerp(-0.75 + 0.75 * pre, 0.48, w); n.e2.x = lerp(-0.35, 1.95, Math.max(w, pre * 0.55)); n.e2.z = lerp(0, 0.35, w); n.e2.rz = lerp(0.9, 0.12 * Math.sin(t * 4), Math.max(w, pre * 0.6)); 
      n.aL.rz = lerp(0.15, 2.05, Math.max(w, pre * 0.55)); n.aR.rz = lerp(1.0, 0.5, w); const lk = Math.max(w, pre); n.pL.x = n.pR.x = lerp(0.08, 0.13, lk); n.pL.y = n.pR.y = lerp(-0.02, 0.06, lk); n.eL.sy = n.eR.sy = lerp(0.72, 1.12, w) * (1 - 0.85 * kus * 0.6); n.pL.sx = n.pL.sy = n.pR.sx = n.pR.sy = 1 + 0.25 * w;
      n.mond.sx = n.mond.sz = lerp(0.85, 0.75 + 0.5 * kus, w); n.mond.sy = lerp(0.28, 0.75 + 0.5 * kus, w); n.brow.y = 0.09 * w; n.fL.rz = 0.2 * Math.max(0, Math.sin(t * 5)) * (1 - w);
    },
  },
  { // ---- KOLONEL KASTANJE: stekelige bolster als harnas. Zwak: na een reuzen-HATSJOE staat de bolster wijd open ----
    naam: 'Colonel Chestnut', hitY: 1.55, cyc: 4.2, w0: 2.6, w1: 3.45,
    sh: { eu: 0.4, er: 0.3, md: 1.0, ax: 1.2, ay: 1.5, st: 1.15, hat: 2.7, pl: face(-0.55, 1.05, 1.02), bu: [-0.4, 2.65, 0.35], e1: [-0.25, 0.35, 0.7], e2: [-0.25, 0.35, -0.7] }, ey: 2.1, my: 1.32, ed: 0.76,
    build(b, B, N) {
      const c = 0xffb070; b.add(blobGeo((x, y, z) => [x * 1.08, 1.45 + y * 1.35, z * 1.05], 30, 22), c, { j: 0.9, g: 1, c2: 0xe8486a, gy: [0.2, 2.2] });
      b.ell(0xffe9c8, face(0, 1.05, 0.42), [0.7, 0.68, 0.7], { j: 0.8, g: 1, gl: 0.08 }); { const p = face(0, 0.95, 1.11); b.ell(0xc24a4a, p, [0.07, 0.07, 0.04], { r: [0, RY, 0] }); }
      // twee bolster-helften met stekels (e1 = camerakant/voor, e2 = achterkant) scharnieren onderaan
      const spikes = (bone, a0, a1) => {
        const g = new THREE.SphereGeometry(1, 14, 14, 0, a1 - a0, 0.12, PI * 0.80); const mid = (a0 + a1) / 2;   // sphere-hoek: x=-cos(phi), z=sin(phi)
        b.add(g, 0x4fae3a, { b: bone, p: [0, 1.42, 0], r: [0, PI - a0, 0], ro: 'XYZ', s: [1.34, 1.52, 1.34], g: 0.35, c2: 0x1f7a4a, gy: [0.1, 2.4] });
        b.add(g, 0xfff0c0, { b: bone, p: [0, 1.42, 0], r: [0, PI - a0, 0], s: [1.27, 1.45, 1.27], g: 0.3, gl: 0.1 });
        for (let i = 0; i < 46; i++) { const a = lerp(a0 + 0.1, a1 - 0.1, hash(i * 3.1 + mid)), ph = Math.acos(lerp(0.9, -0.6, fr(i * 0.618))), d = new THREE.Vector3(Math.sin(ph) * Math.cos(a), Math.cos(ph), -Math.sin(a) * Math.sin(ph)); const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); b.add(new THREE.ConeGeometry(0.1, 0.46, 5), 0xc8f06a, { b: bone, p: [d.x * 1.5, 1.42 + d.y * 1.7, d.z * 1.5], r: [e.x, e.y, e.z], c2: 0x5cc040, gy: [0, 3.4], gl: 0.1, g: 0.5 }); }
      };
      spikes(B.e1, PI * 1.02, PI * 1.62); spikes(B.e2, PI * 0.12, PI * 0.98);
      // helmpje: gladde kastanje met lintje, snor
      b.add(new THREE.SphereGeometry(1, 22, 10, 0, TAU, 0, PI * 0.5), 0x9a3a1a, { b: B.hoed, p: [-0.04, 2.5, 0], s: [0.84, 0.62, 0.84], r: [0, 0, 0.08], g: 1, c2: 0x5a1a10, gy: [2.45, 3.0] }); b.add(new THREE.TorusGeometry(0.84, 0.08, 8, 28), 0xffd84a, { b: B.hoed, p: [-0.04, 2.51, 0], r: [PI / 2 - 0.0, 0.08, 0], g: 1, gl: 0.25 }); b.tube(0xff4668, [[-0.08, 3.08, 0, 0.09], [-0.25, 3.45, 0, 0.17], [-0.6, 3.5, 0, 0.1], [-0.82, 3.25, 0, 0.03]], { b: B.hoed, g: 0.6 });
      for (const s of [-1, 1]) b.tube(0xffffff, [[...face(s * 0.04, 1.70, 1.13), 0.10], [...face(s * 0.36, 1.66, 1.1), 0.12], [...face(s * 0.66, 1.86, 0.92), 0.035]], { g: 0.4, seg: 8, gl: 0.12 });
      base(b, B, N, { ...PORTIERS[2].sh, ed: 0.76, foot: 0x7a2a1a, fj: 0, arm: c, hand: 0xffffff, mw: 0.36, brow: 0xffffff, bIn: 0.95 });
    },
    idle(n, u, t) {   // marcheert dicht als een vesting · ha… ha… (zwelt op) · HATSJOE: bolster klapt open, roze buik bloot
      const ha1 = sst(1.3, 1.5, u) * (1 - sst(1.6, 1.75, u)), ha2 = sst(1.8, 2.2, u) * (1 - sst(2.42, 2.5, u)), sn = sst(2.42, 2.52, u) * (1 - sst(2.62, 2.85, u)), op = sst(2.48, 2.6, u) * (1 - sst(3.45, 3.7, u)), m = 1 - sst(1.1, 1.3, u) + sst(3.75, 3.95, u), ha = ha1 * 0.6 + ha2;
      const st = Math.sin(t * 9); n.lijf.y = 0.10 * Math.abs(st) * m; n.lijf.rz = 0.05 * st * m + 0.16 * ha - 0.30 * sn + 0.05 * op * Math.sin(t * 14); n.lijf.sy = 1 + 0.12 * ha - 0.18 * sn; n.lijf.sx = n.lijf.sz = 1 + 0.05 * ha + 0.09 * sn;
      n.fL.y = 0.24 * Math.max(0, st) * m; n.fR.y = 0.24 * Math.max(0, -st) * m;
      n.e1.rx = lerp(0.02 * Math.sin(t * 9), 1.55 + 0.08 * Math.sin(t * 13), op); n.e2.rx = -lerp(0, 1.25, op); n.e1.rz = 0.55 * op; n.e1.y = -0.05 * op; n.e2.rz = 0.45 * op;
      n.eL.sy = n.eR.sy = clamp(1 - 0.65 * ha - 0.92 * sn, 0.08, 1) * lerp(1, 1.15, op * (1 - sn)); n.pL.sx = n.pL.sy = n.pR.sx = n.pR.sy = lerp(1, 0.6, op); n.mond.sy = 0.2 + 1.2 * ha + 1.7 * sn + 0.7 * op; n.mond.sx = n.mond.sz = 0.8 + 0.25 * sn; n.brow.y = 0.12 * ha + 0.10 * op - 0.05 * m; n.hoed.y = 0.25 * sn + 0.05 * Math.abs(st) * m; n.hoed.rz = -0.2 * sn;
      n.aL.rz = lerp(0.3 + 0.35 * st * m, -1.7 + 0.25 * Math.sin(t * 18), op); n.aR.rz = lerp(-0.3 + 0.35 * st * m, 1.6 - 0.25 * Math.sin(t * 18), op);
    },
  },
];
export const PORTIER_NAMEN = PORTIERS.map((p) => p.naam);
const _pg = [];
export function createPortier(i = 0) {
  i = clamp(i | 0, 0, 2); const D = PORTIERS[i], N = PN(D.ey, D.my, D.ed, D.sh), B = Rig.bones(N);
  if (!_pg[i]) { const b = builder(); D.build(b, B, N); _pg[i] = b.build(); }
  const rig = new Rig(_pg[i], N), root = wrap(rig, true), n = rig.n; let action = 'idle', k = 0, u = 0, hp = 1, fl = 0, spr = 0, sprV = 0;
  return {
    root, rig, naam: D.naam, hitY: D.hitY, get action() { return action; }, get done() { return action === 'ko' && k > 1.0; },
    get weak() { return action === 'idle' && u > D.w0 && u < D.w1; },
    /** wat er gebeurt als Snuf over dt seconden inslaat: 'schild' (omhoog), 'open' (zakt of gaat weer op) of 'crit' (hij let niet op) */
    straks(dt) { if (action !== 'idle' && action !== 'juich') return 'open'; const q = (u + dt * TP) % D.cyc; return q > D.w0 && q < D.w1 ? 'crit' : q > D.w0 - 0.55 && q < D.w1 + 0.3 ? 'open' : 'schild'; },
    /** hoe hoog het schild staat, 0..1 (Miss Mirror en Colonel Chestnut hebben hun eigen schild) */
    get dekking() { return action === 'idle' || action === 'juich' ? 1 - sst(D.w0 - 0.62, D.w0 - 0.38, u) * (1 - sst(D.w1 + 0.2, D.w1 + 0.42, u)) : 0; }, los: i > 0, get weakIn() { return (u < D.w0 ? D.w0 - u : u < D.w1 ? 0 : D.cyc - u + D.w0) / TP; }, cycle: D.cyc / TP,
    setAction(a) { action = a; k = 0; if (a === 'geraakt') { fl = 1; sprV = -16; } if (a === 'ko') { fl = 1; sprV = -20; } if (a === 'idle') u = 0; },
    update(dt, t, o) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; this.step(h, t - q, o); } while (q > 1e-4); },
    step(dt, t, o) {
      k += dt; if (o?.hp !== undefined) hp = o.hp; rig.rest();
      if (action === 'idle' || action === 'juich') u = (u + dt * TP) % D.cyc;
      D.idle(n, action === 'geraakt' ? D.w0 + 0.3 : u, t); n.xL.sx = n.xL.sy = n.xL.sz = n.xR.sx = n.xR.sy = n.xR.sz = 0.001;
      const pl = damp(n.pleister.w0 || 0, hp < 0.7 ? 1 : 0.001, 9, dt), bu = damp(n.bult.w0 || 0, hp < 0.36 ? 1 : 0.001, 9, dt); n.pleister.w0 = pl; n.bult.w0 = bu; n.pleister.sx = n.pleister.sy = n.pleister.sz = pl; n.bult.sx = n.bult.sy = n.bult.sz = bu;
      sprV += (-spr * 620 - sprV * 22) * dt; spr = clamp(spr + sprV * dt, -0.55, 0.5); const s = 1 + spr; rig.root.position.set(0, 0, 0); rig.root.rotation.z = 0;
      const dizzy = action === 'geraakt' || action === 'ko';
      if (dizzy) { for (const q of [n.eL, n.eR]) { q.sx = q.sz = 0.92; q.sy = 0.92; } n.pL.sx = n.pL.sy = n.pL.sz = n.pR.sx = n.pR.sy = n.pR.sz = 0.001; for (const q of [n.xL, n.xR]) q.sx = q.sy = q.sz = 1; n.mond.sy = 1.7; n.aL.rz = -1.9 + 0.3 * Math.sin(t * 25); n.aR.rz = 1.9 - 0.3 * Math.sin(t * 23); }
      if (action === 'geraakt') { const e = Math.exp(-k * 7); rig.root.position.x = 1.5 * e * Math.min(1, k * 30); rig.root.rotation.z = -0.42 * e * Math.cos(k * 20); if (k > 0.5) { action = 'idle'; u = 0; } }
      if (action === 'ko') {   // vliegt op, tolt om en ligt voor pampus
        const T1 = 0.62, y0 = D.sh.ax * 0.72, f = Math.min(1, k / T1), v0 = 14.5, h = Math.max(y0 * f, y0 * f + v0 * k - (v0 / T1) * k * k); rig.root.position.set(13 * f + (k > T1 ? 2.2 * (1 - Math.exp(-(k - T1) * 7)) : 0), k < T1 ? h : y0 + Math.max(0, 6 * (k - T1) - 24 * (k - T1) ** 2), 0); rig.root.rotation.z = -(TAU + PI * 0.5) * f; if (f >= 1) { const q = Math.exp(-(k - T1) * 12) * Math.sin((k - T1) * 40) * 0.24; n.lijf.sx *= 1 - q; n.lijf.sy *= 1 + q; n.fL.rz = 0.25 * Math.sin(t * 11); n.fR.rz = -0.25 * Math.sin(t * 11); }
      }
      if (action === 'juich') { const h = Math.abs(Math.sin(t * 7)); rig.root.position.y = 0.35 * h; n.aL.rz = -2.3; n.aR.rz = 2.3; n.mond.sy = 1.4; }
      rig.root.scale.set(-1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); fl = Math.max(0, fl - dt * 14); rig.flash(fl); rig.apply();
    },
    dispose() { root.parent?.remove(root); rig.dispose(); },
  };
}

// =====================================================================================================================
// KNALPADDO: levende kelk-paddenstoel als katapult
// =====================================================================================================================
let _kp = null;
export function createKnalpaddo() {
  const H = 2.45, N = { steel: [null, 0, 0, 0], kelk: [null, 0, H, 0], gez: [null, 0, 0, 0], eL: ['gez', ...face(-0.23, 0.12, 0.42)], eR: ['gez', ...face(0.23, 0.12, 0.42)], pL: ['eL', ...face(-0.23, 0.12, 0.42)], pR: ['eR', ...face(0.23, 0.12, 0.42)], mond: ['gez', ...face(0, -0.27, 0.55)], brow: ['gez', ...face(0, 0.4, 0.5)], wang: ['gez', ...face(0, -0.22, 0.4)], voet: [null, 0, 0, 0] }, B = Rig.bones(N);
  if (!_kp) {
    const b = builder(), cr = 0xffe9d6;
    b.add(lathe([[0.74, 0], [0.66, 0.25], [0.55, 0.7], [0.53, 1.2], [0.48, 1.75], [0.42, 2.2], [0.44, 2.5]], 26), cr, { b: 0, g: 0.6, j: 0.35, c2: 0xc79ae8, gy: [0, 1.4] });
    b.add(new THREE.TorusGeometry(0.5, 0.12, 8, 26), 0xffc9e4, { b: 0, p: [0, 1.95, 0], r: [PI / 2, 0, 0], g: 0.5, j: 0.4 });
    // kelk: buitenkant met lamellen, omgekrulde rand, zachte kom
    const lam = new THREE.Color(0xff9ad0), g1 = lathe([[0.40, -0.05], [0.62, 0.18], [0.98, 0.38], [1.24, 0.60], [1.34, 0.80], [1.26, 0.92], [1.12, 0.88]], 44); b.add(g1, 0xff3f8f, { b: B.kelk, p: [0, H, 0], g: 0.9, j: 0.3, c2: 0xb01fb8, gy: [H, H + 1.0], paint: (x, y, z) => [lam, y < H + 0.92 ? sst(0.35, 0.9, Math.cos(Math.atan2(z, x) * 22)) * 0.75 : 0] });
    b.add(lathe([[1.16, 0.90], [1.02, 0.76], [0.8, 0.6], [0.5, 0.5], [0, 0.46]], 36), 0xffd9a0, { b: B.kelk, p: [0, H, 0], g: 0.4, gl: 0.25, j: 0.3 });
    for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + 0.2; b.ell(0xfff6e0, [Math.cos(a) * 1.30, H + 0.84, Math.sin(a) * 1.30], [0.13, 0.11, 0.13], { b: B.kelk, gl: 0.3, seg: [9, 7] }); }
    // gezicht
    for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.215, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], pr: 0.5 }); b.ell(0xff8fb8, face(s * 0.4, -0.2, 0.42), [0.17, 0.15, 0.12], { b: B.wang, r: [0, RY - s * 0.5, 0], j: 0.4, g: 0.7 }); b.tube(0x9a4fd0, [[...face(s * 0.08, 0.36, 0.6), 0.045], [...face(s * 0.24, 0.42, 0.6), 0.06], [...face(s * 0.42, 0.37, 0.5), 0.03]], { b: B.brow, seg: 6 }); }
    { const m = N.mond.slice(1); b.ell(0x4a0f3c, m, [0.19, 0.12, 0.08], { b: B.mond, r: [0, RY, 0] }); b.add(new THREE.BoxGeometry(0.28, 0.07, 0.05), 0xfff8ec, { b: B.mond, p: [m[0] + FD[0] * 0.05, m[1] + 0.03, m[2] + FD[2] * 0.05], r: [0, RY, 0], g: 0.8 }); }
    // voet: wortels, mos, minipaddo's
    b.add(blobGeo((x, y, z) => [x * 1.5, Math.max(0, y) * 0.34 + 0.02, z * 1.15], 24, 12), 0x3fae6a, { b: B.voet, g: 0.2, c2: 0x1d6a6a, gy: [0, 0.3] });
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.4, x = Math.cos(a), z = Math.sin(a), L = 1.35 + 0.4 * hash(i); b.tube(0xd9b4ee, [[x * 0.5, 0.42, z * 0.5, 0.2], [x * 0.95, 0.22, z * 0.9, 0.15], [x * L, 0.03, z * L * 0.9, 0.05]], { b: B.voet, g: 0.4, seg: 7 }); }
    for (const [x, z, h, c] of [[1.15, 0.75, 0.5, 0xffb52e], [-1.2, 0.65, 0.62, 0x2fe0d0], [-0.85, 1.0, 0.34, 0xff6ad5], [1.45, 0.3, 0.32, 0x2fe0d0]]) { b.tube(0xfff0dc, [[x, 0, z, 0.08], [x, h, z, 0.06]], { b: B.voet, seg: 6 }); b.add(new THREE.SphereGeometry(1, 14, 7, 0, TAU, 0, PI * 0.55), c, { b: B.voet, p: [x, h - 0.02, z], s: [0.25, 0.2, 0.25], g: 0.8, gl: 0.45 }); }
    _kp = b.build();
  }
  const P1 = new THREE.Vector2(0, H * 0.6), P2 = new THREE.Vector2(0, H), rig = new Rig(_kp, N, { bend: true, uniforms: { uP1: { value: P1 }, uP2: { value: P2 }, uH: { value: H }, uFat: { value: 0 } } }), root = wrap(rig, false), n = rig.n;
  let pull = 0, ang = 0.8, ox = 0, oy = 0, vx = 0, vy = 0, free = true, rel = 9, axis = PI / 2, blink = 2, tx = 0, ty = 0, cur = 0;
  const pt = { x: 0, y: 0, a: 0 }; const at = (s) => { const q = 1 - s; pt.x = 2 * q * s * P1.x + s * s * P2.x; pt.y = 2 * q * s * P1.y + s * s * P2.y; pt.a = Math.atan2(2 * q * P1.y + 2 * s * (P2.y - P1.y), 2 * q * P1.x + 2 * s * (P2.x - P1.x)); return pt; };
  const self = {
    root, rig, H, get axis() { return axis; }, get pull() { return pull; }, action: 'klaar', setAction() {},
    setPull(p, a = ang) { pull = clamp(p, 0, 1); ang = a; free = pull <= 0.001 && free; if (pull > 0.001) free = false; tx = -(0.35 + 0.65 * Math.cos(a)) * 1.55 * pull; ty = -(0.18 + 0.35 * Math.max(0, Math.sin(a))) * 1.5 * pull * pull; },
    release() { if (!free) { free = true; rel = 0; vx = -ox * 24; vy = 16 * pull; } pull = 0; tx = ty = 0; },
    seat(out) { const c = Math.cos(axis), s = Math.sin(axis), sc = root.scale.x; return out.set(root.position.x + (P2.x + c * 0.62) * sc, root.position.y + (P2.y + s * 0.62) * sc, root.position.z); },
    update(dt, t) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.03); q -= h; self.step(h, t - q); } while (q > 1e-4); },
    step(dt, t) {
      rel += dt; rig.rest();
      if (free) { for (let i = 0; i < 2; i++) { const h = dt / 2; vx += (-ox * 800 - vx * 11) * h; vy += (-oy * 900 - vy * 18) * h; ox += vx * h; oy = clamp(oy + vy * h, -1.4, 0.7); } } else { ox = damp(ox, tx, 45, dt); oy = damp(oy, ty, 45, dt); vx = vy = 0; }
      cur = damp(cur, pull, 38, dt); const id = (1 - cur) * Math.sin(t * 1.6) * 0.045, tr = Math.sin(t * 62) * 0.016 * cur * cur;
      P2.set(ox + id + tr, H + oy + 0.03 * Math.sin(t * 3.2) - 0.05 * ox * ox); P1.set(-ox * 0.10 + 0.12 * cur, H * 0.60 + oy * 0.22); rig.uni.uFat.value = 0.30 * cur + clamp(-oy * 0.12, -0.1, 0.2);
      const e = at(1), want = free ? e.a : lerp(e.a, PI / 2 + 0.12, cur * 0.62); axis = want; n.kelk.x = P2.x; n.kelk.y = P2.y - H; n.kelk.rz = axis - PI / 2; const sq = 1 + clamp(vy * 0.03, -0.2, 0.25) - 0.16 * cur + 0.02 * Math.sin(t * 3.2); n.kelk.sy = sq; n.kelk.sx = n.kelk.sz = 1 / Math.sqrt(sq);
      const f = at(0.45); n.gez.x = f.x; n.gez.y = f.y; n.gez.rz = f.a - PI / 2; const fat = 1 + rig.uni.uFat.value * 0.98; n.gez.sx = n.gez.sz = fat;
      blink -= dt; if (blink < -0.13) blink = 2 + 2.5 * hash(t); const wow = rel < 0.7 ? 1 - rel / 0.7 : 0, bl = blink < 0 ? 0.1 : 1; n.eL.sy = n.eR.sy = Math.max(0.12, bl * (1 - 0.72 * cur + 0.25 * wow)); n.eL.sx = n.eR.sx = 1 + 0.12 * cur; n.pL.x = n.pR.x = 0.05 * Math.sin(t * 0.8) * (1 - cur) + 0.03; n.pL.y = n.pR.y = 0.05 * (1 - cur) + 0.05 * wow;
      n.wang.sx = n.wang.sy = n.wang.sz = 1 + 0.75 * cur; n.mond.sx = 1 - 0.35 * cur + 0.5 * wow; n.mond.sy = 0.75 + 0.45 * cur + 1.9 * wow; n.brow.y = -0.13 * cur + 0.13 * wow; rig.apply();
    },
    dispose() { root.parent?.remove(root); rig.dispose(); },
  };
  self.update(0.016, 0); return self;
}

// =====================================================================================================================
// HULPJES
// =====================================================================================================================
const _hg = new Map(); const geoOf = (k, f) => { if (!_hg.has(k)) { const b = builder(); f(b); _hg.set(k, b.build()); } return _hg.get(k); };
function rigActor(rig, o) {
  const root = wrap(rig, false); let k = 0; const self = { root, rig, action: o.start, r: o.r, cy: o.cy, setAction(a) { if (a === self.action && a !== 'tik') return; self.action = a; k = 0; o.on?.(a, self); }, update(dt, t, q) { dt = Math.min(dt, 0.5); k += dt; rig.rest(); o.anim(rig.n, dt, t, k, self, q || NONE); rig.apply(); }, dispose() { root.parent?.remove(root); rig.dispose(); } };
  self.update(0.016, 0); return self;
}
const NONE = {};
// wielweb: spaken, doorhangende vangdraden, lange ankerdraden naar buiten beeld en een paar dauwdruppels (platte linten, zonder inktrand)
let _wg = null, _wk = null, _wm = null; const webMat = () => _wm || (_wm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false }));
function webGeo(stuk) {      // stuk: met een groot gat in het midden
  if (stuk ? _wk : _wg) return stuk ? _wk : _wg; const P = [], C = [], D = new THREE.Color(0xf4f0ff), Z = new THREE.Color(0xb9a8ec), W = new THREE.Color(0xffffff);
  const tri = (a, b, c, k) => { P.push(...a, 0, ...b, 0, ...c, 0); for (let i = 0; i < 3; i++) C.push(k.r, k.g, k.b); };
  const lint = (x0, y0, x1, y1, w, k) => { if (stuk) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(mx, my), L = Math.hypot(x1 - x0, y1 - y0); if (L > 1) { const R1 = Math.hypot(x1, y1), t = 1.35 / R1; x0 = x1 * t; y0 = y1 * t; if (t >= 1) return; } else if (r < 1.30 + 0.35 * hash(Math.round(Math.atan2(my, mx) * 5) + 9)) return; } const L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L * w / 2, ny = (x1 - x0) / L * w / 2, a = [x0 + nx, y0 + ny], b = [x0 - nx, y0 - ny], c = [x1 + nx, y1 + ny], d = [x1 - nx, y1 - ny]; tri(a, b, c, k); tri(c, b, d, k); };
  const lint2 = (...a) => { const s = stuk; stuk = false; lint(...a); stuk = s; };
  const n = 15, A = [], R = []; for (let i = 0; i < n; i++) { A.push(-PI / 2 + i / n * TAU + (i ? 0.16 * (hash(i * 3 + 1) - 0.5) : 0)); R.push(2.35 + 0.5 * hash(i * 7 + 2)); }
  const pt = (i, r) => { const k = ((i % n) + n) % n; return [Math.cos(A[k]) * r, Math.sin(A[k]) * r]; };
  if (stuk) for (let i = 0; i < n; i++) if (i % 2) { const a = pt(i, 1.36), o = 0.35 + 0.5 * hash(i + 3); lint2(a[0], a[1], a[0] * 0.9, a[1] - o, 0.045, D); }      // losse eindjes hangen naar beneden
  for (let i = 0; i < n; i++) { const up = Math.sin(A[i]), ver = i === 0 ? 1.2 : i === 5 || i === 7 || i === 8 || i === 10 ? 24 : R[i] + 0.12; lint(0, 0, ...pt(i, ver), 0.05, D); }
  for (let q = 0; q < 10; q++) for (let i = 0; i < n; i++) { const f = q < 2 ? 0.07 + q * 0.05 : 0.22 + (q - 2) * 0.108, r0 = f * R[i], r1 = f * R[(i + 1) % n]; if (q > 2 && hash(q * 31 + i * 5) < 0.05) continue;
    const a = pt(i, r0), c = pt(i + 1, r1), m = [(a[0] + c[0]) / 2 * 0.90, (a[1] + c[1]) / 2 * 0.90]; let v = a; for (let u = 1; u <= 4; u++) { const t = u / 4, z = [(1 - t) * (1 - t) * a[0] + 2 * t * (1 - t) * m[0] + t * t * c[0], (1 - t) * (1 - t) * a[1] + 2 * t * (1 - t) * m[1] + t * t * c[1]]; lint(...v, ...z, 0.036, q % 2 ? Z : D); v = z; }
    if (q > 2 && hash(q * 17 + i * 11) < 0.20) { const o = 0.05 + 0.035 * hash(q + i), x = (a[0] + c[0]) / 2 * 0.95, y = (a[1] + c[1]) / 2 * 0.95 - o * 0.4; for (let u = 0; u < 7; u++) tri([x, y], [x + Math.cos(u / 7 * TAU) * o, y + Math.sin(u / 7 * TAU) * o], [x + Math.cos((u + 1) / 7 * TAU) * o, y + Math.sin((u + 1) / 7 * TAU) * o], W); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return stuk ? (_wk = g) : (_wg = g);
}
const HELP = {
  boembes() {   // bosbes-bom: lont als steeltje, kroonblaadjes, rode laarsjes
    const Y = 0.88, N = { lijf: [null, 0, 0, 0], eL: ['lijf', ...face(-0.22, Y + 0.12, 0.5)], eR: ['lijf', ...face(0.22, Y + 0.12, 0.5)], pL: ['eL', ...face(-0.22, Y + 0.12, 0.5)], pR: ['eR', ...face(0.22, Y + 0.12, 0.5)], mond: ['lijf', ...face(0, Y - 0.17, 0.62)], lont: ['lijf', 0, Y + 0.62, 0], vonk: ['lont', -0.22, Y + 1.13, 0], aL: ['lijf', ...face(-0.62, Y - 0.05, 0.05)], aR: ['lijf', ...face(0.62, Y - 0.05, 0.05)], fL: [null, 0, 0.42, 0.22], fR: [null, 0, 0.42, -0.22] }, B = Rig.bones(N);
    const g = geoOf('boembes', (b) => {
      const c = 0x4452ff; b.add(blobGeo((x, y, z) => [x * 0.7, Y + y * 0.66, z * 0.7], 28, 20), c, { g: 1, j: 0.55, c2: 0x5a1fd0, gy: [0.3, 1.3], gl: 0.1 });
      for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, x = Math.cos(a), z = Math.sin(a); b.add(new THREE.ConeGeometry(0.13, 0.36, 5), 0x8d7bff, { p: [x * 0.3, Y + 0.64, z * 0.3], r: [0, -a, -1.0], ro: 'YXZ', s: [1, 1, 0.5], g: 0.6, gl: 0.15 }); }
      b.tube(0xffe2a8, [[0, Y + 0.6, 0, 0.075], [-0.05, Y + 0.85, 0, 0.06], [-0.22, Y + 1.05, 0, 0.055]], { b: B.lont }); for (const [r, c2, gl] of [[0.2, 0xff7a1e, 0.9], [0.12, 0xfff3a0, 1.6]]) b.add(new THREE.OctahedronGeometry(r, 0), c2, { b: B.vonk, p: [-0.22, Y + 1.13, 0], gl }); b.add(new THREE.OctahedronGeometry(0.19, 0), 0xffd84a, { b: B.vonk, p: [-0.22, Y + 1.13, 0], r: [0.7, 0.5, 0.8], gl: 1.1 });
      for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.2, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], pr: 0.52 }); const f = N[s < 0 ? 'fR' : 'fL']; b.tube(0x5a1fd0, [[0, 0.5, f[3], 0.09], [0, 0.22, f[3], 0.08]], { b: B[s < 0 ? 'fR' : 'fL'], g: 0.5 }); b.ell(0xff4668, [0.09, 0.13, f[3]], [0.26, 0.14, 0.16], { b: B[s < 0 ? 'fR' : 'fL'], g: 1 }); b.add(new THREE.TorusGeometry(0.11, 0.045, 6, 14), 0xffffff, { b: B[s < 0 ? 'fR' : 'fL'], p: [0, 0.25, f[3]], r: [PI / 2, 0, 0], g: 0.4 });
        const a = N[s < 0 ? 'aL' : 'aR'], d = s < 0 ? -1 : 1; b.tube(0x5a1fd0, [[a[1], a[2], a[3], 0.07], [a[1] + 0.2 * d, a[2] - 0.05, a[3] + 0.1, 0.06]], { b: B[s < 0 ? 'aL' : 'aR'] }); b.ell(0xffffff, [a[1] + 0.28 * d, a[2] - 0.05, a[3] + 0.12], 0.115, { b: B[s < 0 ? 'aL' : 'aR'], g: 0.6 }); b.tube(0x1d1240, [[...face(s * 0.09, Y + 0.33, 0.68), 0.035], [...face(s * 0.32, Y + 0.42, 0.62), 0.045]], { div: 1 }); }
      const m = N.mond.slice(1); b.ell(0x3a0a3c, m, [0.19, 0.11, 0.08], { b: B.mond, r: [0, RY, 0] }); b.add(new THREE.BoxGeometry(0.26, 0.06, 0.05), 0xffffff, { b: B.mond, p: [m[0] + 0.04, m[1] + 0.05, m[2] + 0.05], r: [0, RY, 0], g: 0.8 });
    });
    const rig = new Rig(g, N);
    return rigActor(rig, { start: 'loop', r: 0.75, cy: 0.9, anim(n, dt, t, k, s) {
      const a = s.action, w = t * (a === 'tik' ? 34 : 23), q = Math.sin(w); n.lijf.y = 0.10 * Math.abs(q); n.lijf.rz = -0.14 + 0.06 * q; n.fL.rz = q * 1.05; n.fR.rz = -q * 1.05; n.fL.y = 0.1 * Math.max(0, Math.cos(w)); n.fR.y = 0.1 * Math.max(0, -Math.cos(w)); n.lont.rz = 0.16 * Math.sin(w - 0.7); const v = 0.85 + 0.35 * Math.sin(t * 31) * Math.sin(t * 17); n.vonk.sx = n.vonk.sy = n.vonk.sz = v * (a === 'tik' ? 1.7 : 1); n.vonk.rz = t * 9;
      n.aL.rz = -0.9 + 0.4 * q; n.aR.rz = 0.9 + 0.4 * q; n.mond.sy = 1; n.pL.x = n.pR.x = 0.02; rig.root.visible = true; let fl = 0, z = 1;
      if (a === 'tik') { const p = Math.pow(fr(k * (2.5 + k * 3)), 2); z = 1 + 0.16 * p + 0.06 * k; fl = p > 0.55 ? 0.55 : 0; n.eL.sy = n.eR.sy = n.eL.sx = n.eR.sx = 1.25; n.mond.sy = 2; }
      if (a === 'boem') { z = 1 + sst(0, 0.09, k) * 0.9; fl = 1; if (k > 0.09) rig.root.visible = false; }
      n.lijf.sx = n.lijf.sy = n.lijf.sz = z; rig.flash(fl);
    } });
  },
  raketslak() {   // slak met raketschelp, pilotenbril en sjaaltje
    const N = { lijf: [null, 0, 0, 0], kop: ['lijf', 0.85, 0.35, 0], oL: ['kop', 1.12, 1.25, 0.2], oR: ['kop', 1.12, 1.25, -0.2], pL: ['oL', 1.32, 1.86, 0.3], pR: ['oR', 1.28, 1.86, -0.24], schelp: ['lijf', -0.2, 0.4, 0], vlam: ['schelp', -1.5, 0.98, 0], sjaal: ['kop', 0.98, 0.75, 0], mond: ['kop', 1.40, 0.98, 0.2], staart: ['lijf', -0.7, 0.15, 0] }, B = Rig.bones(N);
    const g = geoOf('raketslak', (b) => {
      const c = 0x5ff0c0, d = 0x1fa8c0; b.add(blobGeo((x, y, z) => [x * 1.35 - 0.12, Math.max(0.02, 0.24 + y * 0.24 - 0.05 * Math.abs(x)), z * 0.42 * (1 - 0.45 * sst(0.1, -1, x))], 28, 12), c, { j: 0.7, g: 1, c2: d, gy: [0, 0.4] });
      b.tube(c, [[0.7, 0.28, 0, 0.36], [1.0, 0.6, 0, 0.32], [1.12, 0.95, 0, 0.36], [1.13, 1.12, 0, 0.3]], { b: B.kop, j: 0.7, g: 1, seg: 14 }); 
      for (const [o, z, x] of [['oL', 0.2, 0.05], ['oR', -0.2, 0]]) { b.tube(c, [[1.14, 1.2, z * 0.8, 0.1], [1.22 + x, 1.55, z * 1.2, 0.07], [1.26 + x, 1.8, z * 1.35, 0.08]], { b: B[o], j: 0.7, g: 1 }); eye(b, { p: [1.28 + x, 1.92, z * 1.4], r: 0.2, dir: [0.75, 0.05, 0.66], bw: B[o], bp: B[o === 'oL' ? 'pL' : 'pR'], pr: 0.52 }); b.add(new THREE.TorusGeometry(0.21, 0.05, 8, 20), 0xff8a2e, { b: B[o], p: [1.32 + x, 1.92, z * 1.4 + 0.03], r: [0, 0.85, 0], g: 1, gl: 0.15 }); }
      { const m = N.mond.slice(1); b.ell(0x4a0f3c, m, [0.15, 0.1, 0.07], { b: B.mond, r: [0, 0.75, 0] }); b.ell(0xff8fb0, [1.2, 0.95, 0.33], [0.1, 0.07, 0.04], { b: B.kop, r: [0, 0.3, 0], gl: 0.2 }); }
      // schelp: gestreepte draaikegel (punt naar voren) op een zadel, vinnen, straalpijp
      const r = 0.2; for (let i = 0; i < 6; i++) { const u = i / 5, x = lerp(-1.0, 0.72, u), R = [0.40, 0.56, 0.60, 0.52, 0.37, 0.17][i]; b.add(new THREE.TorusGeometry(R * 0.62, R * 0.46, 10, 26), i % 2 ? 0xffd84a : 0xff4f5e, { b: B.schelp, p: [x, 1.0 + u * 0.28, 0], r: [0.1, PI / 2, 0.12], g: 1, j: 0.2, gl: 0.06 }); }
      b.add(new THREE.ConeGeometry(0.15, 0.4, 14), 0xffffff, { b: B.schelp, p: [0.98, 1.32, 0], r: [0, 0, -PI / 2 + 0.16], g: 1, gl: 0.2 });
      for (const a of [0.2, 0.2 + TAU / 3, 0.2 + 2 * TAU / 3]) { const f = new THREE.Shape(); f.moveTo(0.35, 0); f.quadraticCurveTo(0, 0.55, -0.5, 0.62); f.lineTo(-0.25, 0); const fg = new THREE.ExtrudeGeometry(f, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }); fg.translate(0, 0.38, -0.035); fg.rotateX(a); b.add(fg, 0x36c8ff, { b: B.schelp, p: [-1.0, 0.99, 0], g: 0.9, gl: 0.1 }); }
      b.add(new THREE.CylinderGeometry(0.26, 0.36, 0.34, 18, 1, true), 0xb8c4e8, { b: B.schelp, p: [-1.36, 0.98, 0], r: [0, 0, -PI / 2], g: 1 }); b.add(new THREE.CircleGeometry(0.28, 16), 0xffa030, { b: B.schelp, p: [-1.4, 0.98, 0], r: [0, -PI / 2, 0], gl: 0.9 });
      for (const [R, L, c2, gl] of [[0.34, 1.5, 0xff6a1e, 0.8], [0.24, 1.1, 0xffc22e, 1.1], [0.13, 0.7, 0xffffff, 1.4]]) b.add(blobGeo((x, y, z) => [x > 0 ? x * R * 0.6 : x * L, y * R * (x < 0 ? 1 - x * x * 0.6 : 1), z * R], 14, 10), c2, { b: B.vlam, p: [-1.52, 0.98, 0], gl, g: 0 });
      // zadel en sjaal
      b.ell(0x8a3cff, [-0.06, 1.62, 0], [0.42, 0.09, 0.34], { b: B.schelp, g: 0.5 }); b.add(new THREE.TorusGeometry(0.31, 0.1, 8, 20), 0xff4668, { b: B.kop, p: [1.02, 0.68, 0], r: [PI / 2, 0.35, 0], g: 0.3 }); b.tube(0xff4668, [[0.85, 0.72, 0.2, 0.1], [0.5, 0.82, 0.36, 0.11], [0.15, 0.72, 0.42, 0.06]], { b: B.sjaal, g: 0.3 });
    });
    const rig = new Rig(g, N);
    return rigActor(rig, { start: 'idle', r: 1.0, cy: 0.95, anim(n, dt, t, k, s, q) {
      // span: q.q 0..1 = hoe ver hij is opgespannen. Hij trekt zijn lijf in, de schelp zwelt en trilt, de vlam groeit. los: alles schiet uit.
      const span = s.action === 'span', c = span ? clamp(q.q ?? 0.5, 0, 1) : 0, los = s.action === 'los' ? Math.exp(-k * 3) : 0, fly = s.action === 'vlieg' || los > 0, w = Math.sin(t * (fly ? 20 : 5)), tr = c * c * (c >= 1 ? 1.5 : 1), sh = Math.sin(t * 91) * tr, sv = Math.sin(t * 113 + 1) * tr;
      n.lijf.sx = 1 + 0.05 * w * (fly ? 0.4 : 1) - 0.20 * c + 0.45 * los; n.lijf.sy = 1 - 0.04 * w + 0.10 * c - 0.18 * los; n.lijf.x = 0.03 * sh; n.kop.rz = (fly ? -0.32 + 0.04 * w : 0.06 * Math.sin(t * 2.5)) + 0.10 * c; n.kop.x = 0.10 * c; n.kop.y = 0.12 * c; n.kop.sx = n.kop.sy = 1 + 0.12 * c; n.oL.rz = (fly ? 0.7 : 0) + 0.14 * Math.sin(t * 3.4) - 0.15 * c + 0.1 * sh; n.oR.rz = (fly ? 0.62 : 0) + 0.14 * Math.sin(t * 3.4 + 1) - 0.15 * c + 0.1 * sv;
      n.schelp.x = -0.10 * c; n.schelp.sx = (1 - 0.10 * c + 0.06 * sh) / (1 - 0.20 * c); n.schelp.sy = (1 + 0.50 * c + 0.06 * sv) / (1 + 0.10 * c); n.schelp.sz = 1 + 0.50 * c; n.schelp.y = 0.04 * sv; n.schelp.rz = 0.03 * w + 0.05 * sh; n.schelp.rx = (fly ? 0.05 * Math.sin(t * 27) : 0) + 0.06 * sv;
      const f = fly ? (0.95 + 0.25 * Math.sin(t * 43) + 0.15 * Math.sin(t * 71) + 1.4 * los) * back(clamp(k / 0.10, 0, 1)) : 0.16 + 0.05 * Math.sin(t * 30) + c * (0.75 + 0.22 * Math.sin(t * 47)); n.vlam.sx = f; n.vlam.sy = n.vlam.sz = fly ? 0.95 + 0.5 * los + 0.12 * Math.sin(t * 57) : 0.4 + 0.6 * c; n.sjaal.rz = 0.12 * Math.sin(t * 16) - (fly ? 0.1 : -0.6) - 0.5 * c; n.mond.sy = fly ? 1.7 : 0.6 + 0.2 * c; n.mond.sx = 1 + 0.5 * c; n.oL.sx = n.oL.sy = n.oR.sx = n.oR.sy = 1 + 0.15 * c; n.pL.x = n.pR.x = 0.02;
    } });
  },
  worm() {   // reuzenregenworm met een leren zadel: elk lid is een eigen botje, het spel legt ze op het gegraven spoor
    const n = 14, R = [0.66, 0.74, 0.76, 0.76, 0.75, 0.74, 0.72, 0.69, 0.65, 0.60, 0.53, 0.45, 0.35, 0.24], N = {}; for (let i = 0; i < n; i++) N['s' + i] = [null, 0, 0, 0]; N.kaakB = ['s0', 0.30, 0.10, 0]; N.kaakO = ['s0', 0.30, -0.10, 0]; N.hoop = [null, -0.75, 0, 0]; const B = Rig.bones(N), A = 0xf08aa0, D = 0xb84a72, L = 0xffc2c0;
    const g = geoOf('worm', (b) => {
      for (let i = 0; i < n; i++) { const r = R[i], k = B['s' + i], za = i > 3 && i < 7; b.ell(za ? L : A, [0, 0, 0], [0.50, r, r], { b: k, g: 0.7, c2: za ? 0xe88a90 : D, gy: [-r, -r * 0.1], seg: [18, 14] }); b.add(new THREE.TorusGeometry(r * 0.90, 0.055, 6, 26), za ? 0xe88a90 : D, { b: k, p: [-0.36, 0, 0], r: [0, PI / 2, 0], g: 0.3 }); }
      // kop: spitse snuit, ronde bek met tandjes, kraaloogjes
      b.ell(A, [0.34, 0.0, 0], [0.52, 0.60, 0.58], { b: B.s0, g: 0.8, c2: D, gy: [-0.6, -0.1] }); b.ell(0x3a0f2c, [0.66, -0.04, 0.10], [0.24, 0.34, 0.36], { b: B.s0 });
      b.tube(L, [[0.50, 0.30, 0.34, 0.13], [0.82, 0.30, 0.10, 0.15], [0.66, 0.34, -0.3, 0.12]], { b: B.kaakB, seg: 9 }); b.tube(L, [[0.48, -0.34, 0.34, 0.12], [0.78, -0.36, 0.10, 0.14], [0.62, -0.36, -0.3, 0.11]], { b: B.kaakO, seg: 9 });
      for (const [x, z] of [[0.66, 0.34], [0.82, 0.14]]) { b.add(new THREE.ConeGeometry(0.065, 0.17, 6), 0xfff4dc, { b: B.kaakB, p: [x, 0.14, z], r: [PI, 0, 0] }); b.add(new THREE.ConeGeometry(0.06, 0.15, 6), 0xfff4dc, { b: B.kaakO, p: [x - 0.03, -0.21, z] }); }
      b.ell(0x1a0c1e, [0.34, 0.36, 0.47], 0.135, { b: B.s0, g: 1 }); b.ell(0xffffff, [0.39, 0.42, 0.585], 0.045, { b: B.s0, gl: 1, seg: [7, 5] });
      // zadel met singel op het derde lid
      b.add(new THREE.TorusGeometry(R[2] + 0.02, 0.075, 7, 30), 0x5a3016, { b: B.s2, r: [0, PI / 2, 0], g: 0.5 }); b.add(new THREE.BoxGeometry(0.17, 0.17, 0.06), 0xffd05a, { b: B.s2, p: [0, -0.22, R[2] + 0.08], r: [0.3, 0, 0], g: 1 }); b.tube(0x9a5426, [[-0.52, R[2] + 0.16, 0, 0.17], [-0.2, R[2] + 0.05, 0, 0.21], [0.2, R[2] + 0.05, 0, 0.21], [0.46, R[2] + 0.18, 0, 0.13]], { b: B.s2, seg: 12, g: 0.7 });
      // molshoop om het gat waar hij uit steekt
      for (const [x, y, z, r, c] of [[-1.5, 0.12, 0.2, 0.5, 0x7a4a3a], [0.0, 0.10, 0.3, 0.52, 0x7a4a3a], [-0.75, 0.10, 0.85, 0.6, 0x8a5644], [-1.15, 0.05, 0.75, 0.42, 0x7a4a3a], [-0.3, 0.05, 0.8, 0.44, 0x6a3e34], [-1.9, 0.0, 0.3, 0.28, 0x8a5644], [0.45, 0.0, 0.4, 0.27, 0x8a5644]]) b.ell(c, [x, y, z], [r, r * 0.72, r * 0.8], { b: B.hoop, g: 0.2, seg: [9, 7] });
    });
    const K = new THREE.CatmullRomCurve3([[1.25, 2.02], [0.62, 2.46], [-0.10, 2.42], [-0.62, 1.86], [-0.78, 1.05], [-0.78, 0.2], [-0.78, -0.9]].map(([x, y]) => new THREE.Vector3(x, y, 0))), p = new THREE.Vector3(), q0 = new THREE.Vector3(), KL = K.getLength();
    return rigActor(new Rig(g, N), { start: 'gat', r: 1.4, cy: 1.8, anim(m, dt, t, k, s, q) {
      const graaf = s.action === 'graaf', hap = Math.max(0, 1 - (t - (s.hapT ?? -9)) * 6), open = graaf ? 0.12 + 0.10 * Math.sin(t * 22) + 0.35 * hap : 0.10 + 0.10 * Math.sin(t * 2.4); m.kaakB.rz = open; m.kaakO.rz = -open; const hz = graaf ? 0.001 : 1; m.hoop.sx = m.hoop.sy = m.hoop.sz = hz;
      for (let i = 0; i < n; i++) { const o = m['s' + i]; if (graaf) { const w = q.leden && q.leden[i]; if (w) { o.x = w[0]; o.y = w[1]; o.rz = w[2]; } const f = 1 + 0.07 * Math.sin(t * 20 - i * 1.1); o.sx = 1 / f; o.sy = o.sz = f; continue; }
        const u = Math.min(1, i * 0.46 / KL); K.getPointAt(u, p); K.getTangentAt(u, q0); const f = (1 - u), z = 0.16 * Math.sin(t * 2.1 - i * 0.25) * f; o.x = p.x + z; o.y = p.y + 0.10 * Math.sin(t * 2.6 - i * 0.3) * f; o.rz = Math.atan2(-q0.y, -q0.x); const v = i * 0.46 > KL ? 0.001 : 1; o.sx = o.sy = o.sz = v; }
    } });
  },
  kikker() {   // Bullfrog: blauwe pijlgifkikker, laag op zijn poten; hurkt bij de landing en strekt zich helemaal uit in de sprong
    const HE = [-0.62, 0.72], KN = [0.12, 1.02], EN = [-0.86, 0.30], SC = [0.62, 0.66], N = { lijf: [null, 0, 0.7, 0], keel: ['lijf', 0.82, 0.62, 0], kaak: ['lijf', 0.50, 0.82, 0], armN: ['lijf', ...SC, 0.42], armV: ['lijf', ...SC, -0.42] }; for (const q of ['N', 'V']) { const z = q === 'N' ? 0.52 : -0.52; N['d' + q] = ['lijf', ...HE, z]; N['s' + q] = ['d' + q, ...KN, z * 1.25]; N['v' + q] = ['s' + q, ...EN, z * 1.2]; } const B = Rig.bones(N), BL = 0x2f86f0, DB = 0x2a4fc0, ZW = 0x1c1440, GE = 0xffd84a;
    const g = geoOf('kikker', (b) => {
      b.add(blobGeo((x, y, z) => { const u = (x + 1) / 2, r = 0.50 + 0.17 * Math.sin(u * PI) + 0.06 * u; return [-0.98 + u * 2.16, 0.62 + 0.36 * u + y * r * (y > 0 ? 1 : 0.86), z * (r + 0.10)]; }, 30, 20), BL, { b: B.lijf, g: 0.9, c2: GE, gy: [0.24, 0.50] });
      b.ell(GE, [0.86, 0.60, 0], [0.42, 0.34, 0.48], { b: B.keel, g: 0.5 });
      // vlekken: elke pijlgifkikker heeft zijn eigen patroon
      for (const [x, y, rx, ry, a] of [[-0.55, 1.10, 0.20, 0.13, 0.3], [-0.12, 1.26, 0.24, 0.14, 0.1], [0.34, 1.30, 0.15, 0.10, 0.2], [-0.28, 0.92, 0.13, 0.16, 0], [0.16, 0.98, 0.16, 0.11, 0.4], [0.56, 1.02, 0.10, 0.08, 0], [-0.76, 0.84, 0.10, 0.12, 0]]) { const u = (x + 0.98) / 2.16, r = 0.50 + 0.17 * Math.sin(u * PI) + 0.06 * u, w = clamp((y - 0.62 - 0.36 * u) / r, -0.96, 0.96), sx = Math.sin(Math.acos(clamp(2 * u - 1, -1, 1))); b.ell(ZW, [x, y, (r + 0.10) * Math.sqrt(Math.max(0.02, sx * sx - w * w)) + 0.01], [rx, ry, 0.05], { b: B.lijf, r: [-0.9 * w, 0, a] }); }
      // bek en gouden ogen met liggende pupil
      b.tube(ZW, [[0.50, 0.82, 0.62, 0.022], [0.92, 0.86, 0.48, 0.035], [1.24, 0.95, 0.12, 0.03]], { b: B.lijf, seg: 6 }); b.ell(ZW, [1.17, 1.13, 0.16], [0.03, 0.03, 0.03], { b: B.lijf });
      for (const z of [0.36, -0.36]) { b.ell(BL, [0.72, 1.36, z], [0.27, 0.25, 0.23], { b: B.lijf, g: 0.8 }); b.ell(0xffc22e, [0.76, 1.40, z + (z > 0 ? 0.13 : 0)], [0.205, 0.205, 0.16], { b: B.lijf, g: 0.8 }); b.ell(0x140a1c, [0.80, 1.40, z + (z > 0 ? 0.26 : 0.1)], [0.145, 0.065, 0.05], { b: B.lijf }); b.ell(0xffffff, [0.73, 1.48, z + (z > 0 ? 0.27 : 0.1)], 0.045, { b: B.lijf, gl: 1, seg: [7, 5] }); }
      for (const q of ['N', 'V']) { const z = q === 'N' ? 0.52 : -0.52, z2 = z * 1.25, z3 = z * 1.2, a = B['arm' + q], za = q === 'N' ? 0.42 : -0.42;
        b.tube(BL, [[HE[0], HE[1], z, 0.26], [-0.25, 0.92, z * 1.2, 0.27], [KN[0], KN[1], z2, 0.17]], { b: B['d' + q], seg: 11, g: 0.8 }); b.ell(ZW, [-0.24, 1.0, z * 1.2 + (z > 0 ? 0.24 : 0)], [0.17, 0.09, 0.05], { b: B['d' + q], r: [0, 0, 0.35] });
        b.tube(BL, [[KN[0], KN[1], z2, 0.165], [-0.35, 0.68, z2, 0.155], [EN[0], EN[1], z3, 0.10]], { b: B['s' + q], seg: 10, g: 0.8, c2: DB, gy: [0.2, 0.7] });
        b.tube(DB, [[EN[0], EN[1], z3, 0.105], [-0.45, 0.14, z3, 0.10], [-0.15, 0.09, z3, 0.08]], { b: B['v' + q], seg: 8 }); for (const [x, y] of [[0.24, 0.10], [0.16, 0.02], [0.02, -0.02]]) { b.tube(DB, [[-0.2, 0.09, z3, 0.06], [x, y + 0.04, z3, 0.045]], { b: B['v' + q], seg: 6, div: 1 }); b.ell(0x7ab8ff, [x + 0.03, y + 0.04, z3], 0.08, { b: B['v' + q], seg: [8, 6] }); }
        b.tube(BL, [[SC[0], SC[1], za, 0.17], [0.52, 0.36, za * 1.4, 0.125], [0.72, 0.12, za * 1.4, 0.09]], { b: a, seg: 9, c2: DB, gy: [0.1, 0.5] }); for (const x of [0.94, 0.86, 0.66]) { b.tube(DB, [[0.72, 0.12, za * 1.4, 0.06], [x, 0.05, za * 1.4, 0.045]], { b: a, seg: 6, div: 1 }); b.ell(0x7ab8ff, [x + 0.03, 0.05, za * 1.4], 0.07, { b: a, seg: [8, 6] }); } }
      // klein zadeltje
      b.tube(0x8a4a22, [[-0.46, 1.32, 0, 0.11], [-0.2, 1.33, 0, 0.17], [0.14, 1.41, 0, 0.17], [0.36, 1.53, 0, 0.09]], { b: B.lijf, seg: 10, g: 0.6 });
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.3, cy: 1.0, anim(m, dt, t, k, s, q) {
      const rit = s.action === 'spring'; let u, hop = 0; if (rit) u = q.strek || 0; else { const f = (t * 1.55) % 1; hop = Math.sin(Math.min(1, f / 0.62) * PI); u = f < 0.62 ? 0.85 * Math.sin(Math.min(1, f / 0.36) * PI / 2) * (1 - sst(0.40, 0.62, f)) : 0; m.lijf.y = 0.75 * hop; }
      s.u = damp(s.u || 0, u, 26, dt); const v = s.u; if (rit) m.lijf.y = -0.16 * (q.hurk || 0); const pers = rit ? q.hurk || 0 : 0; m.lijf.sx = 1 + 0.12 * v + 0.10 * pers; m.lijf.sy = 1 - 0.08 * v - 0.20 * pers; m.lijf.rz = rit ? 0 : 0.30 * hop * (((t * 1.55) % 1) < 0.31 ? 1 : -0.5);
      for (const z of ['N', 'V']) { const e = z === 'N' ? 1 : 0.93; m['d' + z].rz = -2.75 * v * e; m['s' + z].rz = 2.62 * v * e; m['v' + z].rz = -1.95 * v * e; m['arm' + z].rz = -1.35 * v * e; }
      const f = 1 + (rit ? 0.35 * pers : 0.16 * Math.max(0, Math.sin(t * 6))); m.keel.sx = m.keel.sy = m.keel.sz = f;
    } });
  },
  wolk() {   // slaapwolk met slaapmutsje: trampoline in de lucht
    const N = { lijf: [null, 0, 0.5, 0], muts: ['lijf', 0.75, 1.35, 0], kwast: ['muts', 1.35, 1.65, 0], ogen: ['lijf', ...face(0.1, 0.72, 0.9)], mond: ['lijf', ...face(0.1, 0.42, 1.0)] }, B = Rig.bones(N);
    const g = geoOf('wolk', (b) => {
      for (const [x, y, z, r] of [[-1.75, 0.38, 0, 0.62], [-0.95, 0.72, 0, 0.86], [0.15, 0.86, 0, 0.98], [1.2, 0.66, 0, 0.82], [1.95, 0.36, 0, 0.58], [-0.4, 0.34, 0.45, 0.74], [0.85, 0.32, 0.4, 0.72]]) b.ell(0xf4f0ff, [x, y, z], [r, r * 0.82, r * 0.8], { b: B.lijf, g: 0.3, gl: 0.12 });
      for (const s of [-1, 1]) { const p = (u, y) => [0.25 + s * 0.46 + u, y, 1.12]; b.tube(0x2a1550, [[...p(-0.2, 0.82), 0.04], [...p(0, 0.70), 0.055], [...p(0.2, 0.82), 0.04]], { b: B.ogen, div: 4 }); b.ell(0xff9ac0, [0.25 + s * 0.82, 0.52, 1.02], [0.17, 0.1, 0.06], { b: B.lijf, gl: 0.3 }); }
      b.ell(0x6a2a6a, [0.25, 0.46, 1.14], [0.12, 0.1, 0.05], { b: B.mond });
      b.add(new THREE.ConeGeometry(0.62, 1.0, 16), 0x5a7dff, { b: B.muts, p: [0.85, 1.72, 0], r: [0, 0, -0.62], g: 0.5 }); b.add(new THREE.TorusGeometry(0.52, 0.15, 8, 20), 0xffffff, { b: B.muts, p: [0.58, 1.38, 0], r: [PI / 2, -0.62, 0], g: 0.3 }); b.ell(0xffd84a, [1.2, 2.05, 0], 0.2, { b: B.muts, g: 0.5, gl: 0.2 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.6, cy: 0.7, anim(n, dt, t, k, s) {
      const b = s.action === 'boing' ? Math.exp(-k * 6) * Math.cos(k * 26) : 0, a = 0.03 * Math.sin(t * 2.2 + (s.ph || 0)); n.lijf.sy = 1 - 0.55 * b + a; n.lijf.sx = n.lijf.sz = 1 + 0.26 * b - a * 0.5; n.lijf.y = -0.3 * b + 0.08 * Math.sin(t * 1.7 + (s.ph || 0)); n.muts.rz = 0.1 * Math.sin(t * 2.2) - 0.5 * b; const w = 1 + 0.5 * Math.sin(t * 2.2); n.mond.sx = n.mond.sy = s.action === 'boing' ? 2.4 : 0.6 + 0.4 * w;
    } });
  },
  hemelpijl() {   // paddenstoelmannetje dat een vuurpijl boven zijn hoofd sjouwt; een oud roestig ding vol klinknagels, met een manometer erop geschroefd
    const RY0 = 3.0, MZ = 0.52, N = { man: [null, 0, 0, 0], fL: ['man', 0, 0.42, 0.16], fR: ['man', 0, 0.42, -0.16], raket: [null, 0, RY0, 0], vlam: ['raket', 0, RY0 - 1.42, 0], meter: ['raket', 0, RY0 - 0.12, 0], naald: ['meter', 0, RY0 - 0.12, 0], l0: ['raket', -0.2, RY0 + 0.60, 0.43], l1: ['raket', 0, RY0 + 0.60, 0.47], l2: ['raket', 0.2, RY0 + 0.60, 0.43] }, B = Rig.bones(N);
    const g = geoOf('hemelpijl', (b) => {
      // mannetje: rood hoedje met stippen, blauw truitje, armen omhoog
      b.add(lathe([[0, 0.34], [0.30, 0.38], [0.34, 0.6], [0.30, 0.95], [0.32, 1.2], [0.24, 1.42], [0, 1.46]], 20), 0xffd9b8, { b: B.man, g: 0.4 }); b.add(lathe([[0.31, 0.40], [0.365, 0.6], [0.335, 0.86], [0.30, 0.88]], 20), 0x2f6fd8, { b: B.man, g: 0.4 }); b.add(new THREE.SphereGeometry(1, 20, 8, 0, TAU, 0, PI * 0.54), 0xffb02e, { b: B.man, p: [0, 1.36, 0], s: [0.66, 0.42, 0.64], g: 0.8 }); for (const [u, y] of [[-0.32, 1.52], [0.05, 1.62], [0.36, 1.48]]) b.ell(0xffffff, face(u, y, 0.42), [0.1, 0.09, 0.06], { b: B.man, r: [0, RY, 0] });
      for (const s of [-1, 1]) { eye(b, { p: face(s * 0.17, 1.14, 0.3), r: 0.16, dir: [FD[0], 0.25, FD[2]], bw: B.man, bp: B.man, pr: 0.45 }); const k = B[s < 0 ? 'fR' : 'fL'], z = s < 0 ? -0.16 : 0.16; b.tube(0x3a2f6a, [[0, 0.46, z, 0.12], [0, 0.18, z, 0.09]], { b: k }); b.ell(0x6a3a1e, [0.08, 0.1, z], [0.23, 0.12, 0.14], { b: k, g: 0.8 }); b.tube(0x2f6fd8, [[...face(s * 0.3, 0.78, 0.05), 0.10], [...face(s * 0.60, 1.10, 0.1), 0.09]], { b: B.man, seg: 8 }); b.tube(0xffd9b8, [[...face(s * 0.60, 1.10, 0.1), 0.085], [...face(s * 0.50, 1.85, 0.12), 0.10]], { b: B.man, seg: 8, div: 1 }); }
      b.ell(0x4a0f3c, face(0, 0.94, 0.33), [0.10, 0.045, 0.05], { b: B.man, r: [0, RY, 0] });
      // oude vuurpijl: verweerde plaatstalen romp met naden, klinknagels, roest en een lapje
      const Y = RY0, ST = 0x9aa3bd, RO = 0xa8552a, RD = 0x6e3018, KO = 0xc98a3a, VR = 0xd03a3c, RB = (y) => y < -0.9 ? 0.44 + (y + 0.9) * 0.4 : y < -0.2 ? 0.44 + (y + 0.9) * 0.043 : y < 0.7 ? 0.47 - (y + 0.2) * 0.033 : 0.44 - (y - 0.7) * 0.267, O = (x, y, d = 0) => [x, Y + y, Math.sqrt(Math.max(0.001, RB(y) ** 2 - x * x)) + d];
      b.add(lathe([[0, -1.25], [0.30, -1.25], [0.44, -0.9], [0.47, -0.2], [0.44, 0.7], [0.36, 1.0], [0, 1.0]].map(([r, y]) => [r, y + Y]), 28), ST, { b: B.raket, g: 0.5, c2: 0x59607c, gy: [Y - 1.2, Y - 0.3] });
      // roestplekken met druipers
      for (const [x, y, rx, ry, c] of [[-0.27, 0.34, 0.13, 0.17, RO], [-0.22, 0.38, 0.06, 0.09, RD], [0.26, -0.62, 0.15, 0.13, RO], [0.30, -0.60, 0.07, 0.07, RD], [-0.16, -0.86, 0.18, 0.09, RO], [0.30, 0.44, 0.08, 0.10, RO], [-0.36, -0.40, 0.07, 0.16, RO]]) b.ell(c, O(x, y, c === RD ? 0.012 : 0), [rx, ry, 0.03], { b: B.raket, r: [0, Math.asin(clamp(x / 0.47, -0.95, 0.95)), 0.3 * x] });
      for (const [x, y, l] of [[-0.32, 0.20, 0.30], [-0.20, 0.20, 0.17], [0.24, -0.72, 0.18], [0.33, 0.36, 0.22]]) b.tube(RO, [[...O(x, y), 0.028], [...O(x, y - l * 0.6), 0.018], [...O(x, y - l), 0.006]], { b: B.raket, seg: 5 });
      // plaatnaden en klinknagels
      for (const y of [0.42, -0.70]) b.add(new THREE.TorusGeometry(RB(y) + 0.004, 0.016, 5, 36), 0x3a3d58, { b: B.raket, p: [0, Y + y, 0], r: [PI / 2, 0, 0] });
      for (const y of [0.34, -0.62]) for (let i = 0; i < 7; i++) { const a = -1.2 + i * 0.4; b.ell(0xdfe4f4, [Math.sin(a) * RB(y), Y + y, Math.cos(a) * RB(y)], 0.030, { b: B.raket, seg: [7, 5], g: 0.8 }); }
      // koperen banden, opgelapt plaatje
      for (const [y, h] of [[-0.96, 0.17], [0.84, 0.13]]) { b.add(new THREE.CylinderGeometry(RB(y) + 0.035, RB(y) + 0.045, h, 28), KO, { b: B.raket, p: [0, Y + y, 0], g: 0.9, c2: 0x7a4424, gy: [Y + y - h / 2, Y + y] }); for (let i = 0; i < 5; i++) { const a = -1 + i * 0.5; b.ell(0xf0c27a, [Math.sin(a) * (RB(y) + 0.045), Y + y, Math.cos(a) * (RB(y) + 0.045)], 0.026, { b: B.raket, seg: [7, 5], g: 0.8 }); } }
      // neus: afgebladderde rode verf met een deuk en kaal metaal
      b.add(lathe([[0.42, 0.90], [0.43, 0.94], [0.385, 1.07], [0.29, 1.32], [0.13, 1.55], [0, 1.62]].map(([r, y]) => [r, y + Y]), 28), VR, { b: B.raket, g: 0.5, c2: 0xa82c34, gy: [Y + 0.9, Y + 1.3] }); for (const [x, y, rx, ry, h] of [[-0.13, 1.22, 0.10, 0.12, ST], [0.16, 1.04, 0.09, 0.055, ST], [0.02, 1.44, 0.06, 0.07, RO], [0.20, 1.00, 0.05, 0.03, RO]]) { const R = 0.42 - (y - 0.95) * 0.42; b.ell(h, [x, Y + y, Math.sqrt(Math.max(0.002, R * R - x * x)) + 0.004], [rx, ry, 0.03], { b: B.raket, r: [-0.4, x * 2, 0.4] }); } b.ell(KO, [0, Y + 1.64, 0], 0.075, { b: B.raket, g: 0.8 });
      // vinnen: verkleurd rood, roestige rand, klinknagels
      for (let i = 0; i < 3; i++) { const vin = (P, d, h, dz) => { const f = new THREE.Shape(); f.moveTo(...P[0]); f.quadraticCurveTo(...P[1], ...P[2]); f.lineTo(...P[3]); f.lineTo(...P[4]); const q = new THREE.ExtrudeGeometry(f, { depth: d, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }); q.translate(0, Y, -d / 2 + dz); q.rotateY([0, PI, PI / 2][i]); b.add(q, h, { b: B.raket, g: 0.4 }); };
        vin([[0.36, -0.40], [0.90, -0.78], [0.94, -1.52], [0.64, -1.34], [0.34, -1.12]], 0.08, VR, 0); vin([[0.78, -0.98], [0.90, -1.12], [0.95, -1.54], [0.66, -1.36], [0.70, -1.22]], 0.12, RO, 0); if (i < 2) for (const [x, y] of [[0.52, -0.74], [0.54, -0.98]]) b.ell(0xdfe4f4, [(i ? -1 : 1) * x, Y + y, 0.075], 0.028, { b: B.raket, seg: [7, 5] }); }
      b.add(new THREE.CylinderGeometry(0.25, 0.36, 0.26, 20), 0x4a3f3a, { b: B.raket, p: [0, Y - 1.36, 0], g: 0.6, c2: 0x1e1716, gy: [Y - 1.5, Y - 1.3] }); b.add(new THREE.TorusGeometry(0.35, 0.03, 6, 24), RO, { b: B.raket, p: [0, Y - 1.48, 0], r: [PI / 2, 0, 0] });
      for (const [R, L, c, gl] of [[0.36, 1.7, 0xff6a1e, 0.8], [0.25, 1.25, 0xffc22e, 1.1], [0.14, 0.8, 0xffffff, 1.4]]) b.add(blobGeo((x, y, z) => [x * R, y > 0 ? y * R * 0.5 : y * L, z * R], 14, 10), c, { b: B.vlam, p: [0, Y - 1.46, (0.36 - R) * 2.2], gl, g: 0 });
      // manometer: messing huis, roomwitte wijzerplaat met streepjes, smalle gekleurde boog, dunne wijzer, aansluiting met moer onderaan
      const D = [0, Y - 0.12, MZ], op = (g, h, z, o = {}) => b.add(g, h, { b: B.meter, p: [0, D[1], D[2] + z], g: 0, gl: 0.25, ...o }), boog = (h, van, tot) => op(new THREE.RingGeometry(0.205, 0.335, Math.max(5, Math.round((tot - van) * 60)), 1, PI / 2 + van * TAU, (tot - van) * TAU), h, 0.014);
      b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 12), 0xb07a30, { b: B.meter, p: [0, D[1] - 0.48, D[2] - 0.10], g: 0.8 }); b.add(new THREE.CylinderGeometry(0.125, 0.125, 0.11, 6), 0xe0a848, { b: B.meter, p: [0, D[1] - 0.50, D[2] - 0.08], g: 0.8 });
      op(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 32), 0xb8792a, -0.10, { r: [PI / 2, 0, 0], g: 0.8, gl: 0 }); op(new THREE.TorusGeometry(0.385, 0.05, 8, 36), 0xffd05a, 0, { g: 1, gl: 0 }); op(new THREE.CircleGeometry(0.37, 32), 0xfff3d2, 0.008);
      boog(0xe0301f, METER_ORANJE, 1 - METER_ORANJE); boog(0xffa31a, METER_GROEN, METER_ORANJE); boog(0xffa31a, -METER_ORANJE, -METER_GROEN); boog(0x1fc83a, -METER_GROEN, METER_GROEN);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, g2 = new THREE.PlaneGeometry(0.018, i % 3 ? 0.05 : 0.085); g2.translate(0, i % 3 ? 0.325 : 0.31, 0); g2.rotateZ(a); op(g2, 0x2a1a14, 0.020); }
      { const w = new THREE.Shape(); w.moveTo(-0.045, -0.12); w.lineTo(0.045, -0.12); w.lineTo(0.026, 0); w.lineTo(0.010, 0.325); w.lineTo(-0.010, 0.325); w.lineTo(-0.026, 0); w.closePath(); b.add(new THREE.ExtrudeGeometry(w, { depth: 0.02, bevelEnabled: false }), 0x1d1240, { b: B.naald, p: [0, D[1], D[2] + 0.035] }); b.ell(0xe6b04c, [0, D[1], D[2] + 0.06], [0.055, 0.055, 0.03], { b: B.naald, g: 0.6 }); }
      for (let i = 0; i < 3; i++) { const [, x, y, z] = N['l' + i]; b.ell(0x3a241c, [x, y, z - 0.02], [0.082, 0.082, 0.03], { b: B.raket }); b.ell(0xffd84a, [x, y, z], [0.060, 0.060, 0.05], { b: B['l' + i], gl: 0.8 }); }      // drie lampjes op de romp: zoveel knallen heb je nog
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.0, cy: 1.6, anim(n, dt, t, k, s, q) {
      const vl = s.action === 'vlieg', w = t * 21, z = Math.sin(w); s.f = vl ? q.wijzer ?? 0 : (s.f || 0) + dt * 0.8; n.naald.rz = -TAU * s.f;
      if (vl) {      // het mannetje laat los en blijft achter; de raket is nu het draaipunt
        n.raket.y = -RY0; n.raket.sx = n.raket.sz = 1 + 0.06 * Math.sin(t * 60) * (q.gas || 0); n.raket.sy = 1 + 0.12 * (q.gas || 0); n.meter.rz = -(q.kant || 0); n.meter.sx = n.meter.sy = 1.25; const v = 0.45 + 0.9 * (q.gas || 0); n.vlam.sx = n.vlam.sz = (0.8 + 0.12 * Math.sin(t * 57)) * Math.min(1, 0.6 + v * 0.4); n.vlam.sy = v * (1 + 0.25 * Math.sin(t * 43)) * Math.min(1, k * 9);
        const m = Math.max(0.001, 1 - k * 2.6); n.man.sx = n.man.sy = n.man.sz = m; n.man.y = -RY0 + 0.4 - 30 * k; n.man.x = -14 * k; n.man.rz = 9 * k; for (let i = 0; i < 3; i++) { const u = i < 3 - (q.knal || 0) ? 1 : 0.001; n['l' + i].sx = n['l' + i].sy = n['l' + i].sz = u; }
      } else { n.vlam.sx = n.vlam.sy = n.vlam.sz = 0.001; n.man.y = 0.08 * Math.abs(z); n.man.rz = -0.08 + 0.05 * z; n.fL.rz = z * 1.05; n.fR.rz = -z * 1.05; n.raket.y = 0.08 * Math.abs(z) + 0.05; n.raket.rz = -0.12 + 0.07 * Math.sin(w * 0.5); n.meter.rz = -n.raket.rz; }
    } });
  },
  feestkever() {   // papieren feestkever vol geld, hangt aan drie ballonnen; elke tik slaat er repen af
    const Y = 1.35, C = [0xff4f9a, 0xffd84a, 0x35e0d0, 0xff8a3a, 0x8f6bff, 0xa6f23a], N = { lijf: [null, 0, Y, 0], kop: ['lijf', 1.2, Y + 0.12, 0], eL: ['kop', 1.62, Y + 0.42, 0.42], eR: ['kop', 1.80, Y + 0.42, 0.02], pL: ['eL', 1.62, Y + 0.42, 0.42], pR: ['eR', 1.80, Y + 0.42, 0.02], mond: ['kop', 1.78, Y - 0.06, 0.38], bal: ['lijf', 0, Y + 0.85, 0], pt: ['lijf', 0, Y - 0.5, 0], barst1: ['lijf', -0.2, Y + 0.2, 0.9], barst2: ['lijf', 0.5, Y - 0.1, 0.9], deksel: ['lijf', -1.0, Y + 0.5, 0] }, B = Rig.bones(N);
    const g = geoOf('feestkever', (b) => {
      // ronde rug van papieren franje, zes kleurbanen
      for (let i = 0; i < 6; i++) { const u = (i - 2.5) / 3.1, R = Math.sqrt(1 - u * u * 0.86); b.ell(C[i], [u * 1.35, Y, 0], [0.34, 0.98 * R, 0.9 * R], { b: B.lijf, g: 0.4, gl: 0.06, seg: [16, 12] }); const n = 9; for (let j = 0; j < n; j++) { const a = -0.35 + j / (n - 1) * (PI + 0.7), y = Math.sin(a), z = Math.cos(a); if (z < -0.55) continue; b.ell(C[(i + 1) % 6], [u * 1.35 - 0.17, Y + y * 0.99 * R, z * 0.92 * R], [0.08, 0.15, 0.15], { b: B.lijf, g: 0.3, seg: [6, 5] }); } }
      b.ell(0x5a2fa0, [1.35, Y + 0.12, 0], [0.62, 0.62, 0.6], { b: B.kop, g: 0.8 }); for (const s of [-1, 1]) { b.tube(0x5a2fa0, [[1.5, Y + 0.62, s * 0.2, 0.06], [1.72, Y + 1.05, s * 0.3, 0.05], [2.05, Y + 1.15, s * 0.36, 0.04]], { b: B.kop }); b.ell(0xffd84a, [2.1, Y + 1.16, s * 0.37], 0.14, { b: B.kop, gl: 0.3 }); }
      eye(b, { p: N.eL.slice(1), r: 0.27, dir: [0.62, 0, 0.78], bw: B.eL, bp: B.pL, pr: 0.5 }); eye(b, { p: N.eR.slice(1), r: 0.24, dir: [0.9, 0, 0.43], bw: B.eR, bp: B.pR, pr: 0.5 }); { const m = N.mond.slice(1); b.ell(0x2a0a3c, m, [0.18, 0.12, 0.08], { b: B.mond, r: [0, 0.8, 0] }); }
      for (const x of [-0.75, 0, 0.75]) for (const s of [-1, 1]) { b.tube(0x5a2fa0, [[x, Y - 0.72, s * 0.45, 0.1], [x + 0.06, Y - 1.05, s * 0.62, 0.08], [x + 0.2, Y - 1.2, s * 0.64, 0.09]], { b: B.pt }); }
      // ballonnen aan touwtjes
      for (const [x, y, z, c] of [[-0.75, 3.55, -0.1, 0x35d0ff], [0.05, 4.05, 0.05, 0xff4f6a], [0.85, 3.5, -0.15, 0xffd84a]]) { b.add(blobGeo((X, Yy, Z) => [X * 0.52, Yy * (Yy < 0 ? 0.74 : 0.62), Z * 0.52], 18, 14), c, { b: B.bal, p: [x, y, z], g: 1, j: 0.5, gl: 0.1 }); b.tube(0xfff0d0, [[x, y - 0.72, z, 0.03], [x * 0.5, 2.9, 0, 0.026], [0, Y + 0.9, 0, 0.03]], { b: B.bal, seg: 4 }); }
      for (const [k, x, y] of [['barst1', -0.2, Y + 0.2], ['barst2', 0.5, Y - 0.1]]) { b.tube(0x2a0a3c, [[x - 0.32, y + 0.34, 0.90, 0.045], [x - 0.05, y + 0.1, 0.97, 0.07], [x + 0.08, y - 0.12, 0.97, 0.06], [x + 0.34, y - 0.3, 0.88, 0.035]], { b: B[k], div: 1 }); b.ell(0xffe86a, [x, y, 0.93], [0.15, 0.1, 0.05], { b: B[k], gl: 0.9 }); }
    });
    const self = rigActor(new Rig(g, N), { start: 'zweef', r: 1.4, cy: 1.4, on(a, s) { if (a === 'zweef') s.n = 0; if (a === 'tik') { s.n = (s.n || 0) + 1; s.sh = 1; } }, anim(n, dt, t, k, s, q) {
      s.sh = Math.max(0, (s.sh || 0) - dt * 6); const h = s.sh, c = s.n || 0; n.lijf.rz = 0.06 * Math.sin(t * 2.4) + h * 0.32 * Math.sin(t * 70); n.lijf.y = 0.1 * Math.sin(t * 3); n.lijf.sy = 1 - 0.28 * h; n.lijf.sx = 1 + 0.2 * h + 0.012 * c; n.bal.rz = 0.12 * Math.sin(t * 2.1) - h * 0.2; n.pt.rz = 0.25 * Math.sin(t * 15); n.kop.rz = 0.06 * Math.sin(t * 4) + 0.3 * h; n.eL.sy = n.eR.sy = c ? 1.2 : fr(t / 3) > 0.95 ? 0.1 : 0.95; n.eL.sx = n.eR.sx = c ? 1.2 : 1; n.mond.sy = c ? 2.2 : 1; n.pL.x = n.pR.x = c ? -0.04 : 0.02;
      const b1 = c >= 4 ? 1 : 0.001, b2 = c >= 9 ? 1.2 : 0.001; n.barst1.sx = n.barst1.sy = n.barst1.sz = b1; n.barst2.sx = n.barst2.sy = n.barst2.sz = b2;
    } }); return self;
  },
  bommer() {   // paddenstoeltje dat een reuzenbom boven zijn hoofd sjouwt; lont vonkt, bom knippert rood
    const N = { lijf: [null, 0, 0, 0], bom: ['lijf', 0, 1.75, 0], vonk: ['bom', 0.42, 3.55, 0], eL: ['lijf', ...face(-0.17, 1.12, 0.3)], eR: ['lijf', ...face(0.17, 1.12, 0.3)], pL: ['eL', ...face(-0.17, 1.12, 0.3)], pR: ['eR', ...face(0.17, 1.12, 0.3)], mond: ['lijf', ...face(0, 0.86, 0.36)], fL: [null, 0, 0.42, 0.16], fR: [null, 0, 0.42, -0.16], doods: ['bom', ...face(0, 2.55, 0.86)] }, B = Rig.bones(N);
    const g = geoOf('bommer', (b) => {
      b.add(lathe([[0, 0.34], [0.30, 0.38], [0.34, 0.6], [0.30, 0.95], [0.32, 1.2], [0.24, 1.42], [0, 1.46]], 20), 0xffd9b8, { b: B.lijf, g: 0.4, c2: 0xc88a78, gy: [0.3, 0.8] }); b.add(new THREE.SphereGeometry(1, 20, 8, 0, TAU, 0, PI * 0.54), 0xff3a4a, { b: B.lijf, p: [0, 1.36, 0], s: [0.66, 0.42, 0.64], g: 0.8 }); for (const [u, y] of [[-0.32, 1.52], [0.05, 1.62], [0.36, 1.48]]) b.ell(0xffffff, face(u, y, 0.42), [0.1, 0.09, 0.06], { b: B.lijf, r: [0, RY, 0] });
      for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.17, dir: [FD[0], 0.2, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], pr: 0.42 }); const k = B[s < 0 ? 'fR' : 'fL'], z = N[s < 0 ? 'fR' : 'fL'][3]; b.tube(0x3a2f6a, [[0, 0.46, z, 0.12], [0, 0.18, z, 0.09]], { b: k }); b.ell(0x6a3a1e, [0.08, 0.1, z], [0.23, 0.12, 0.14], { b: k, g: 0.8 }); b.tube(0xffd9b8, [[...face(s * 0.3, 0.8, 0.05), 0.09], [...face(s * 0.62, 1.2, 0.1), 0.08], [...face(s * 0.56, 1.85, 0.12), 0.1]], { b: B.lijf, seg: 8 }); }
      { const m = N.mond.slice(1); b.ell(0x4a0f3c, m, [0.15, 0.1, 0.06], { b: B.mond, r: [0, RY, 0] }); }
      b.add(new THREE.SphereGeometry(0.92, 28, 20), 0x2a2148, { b: B.bom, p: [0, 2.6, 0], g: 1, j: 0.2, c2: 0x120a28, gy: [1.9, 2.7] }); b.ell(0x8a7ad0, [-0.34, 3.0, 0.62], [0.2, 0.13, 0.08], { b: B.bom, r: [-0.4, -0.4, 0.5], gl: 0.4 }); b.add(new THREE.CylinderGeometry(0.24, 0.28, 0.26, 16), 0xb8c4e8, { b: B.bom, p: [0.16, 3.5, 0], r: [0, 0, -0.2], g: 1 }); b.tube(0xffe2a8, [[0.2, 3.6, 0, 0.07], [0.3, 3.85, 0, 0.06], [0.52, 3.95, 0, 0.055]], { b: B.bom });
      b.ell(0xff3a3a, N.doods.slice(1), [0.42, 0.42, 0.1], { b: B.doods, r: [0, RY, 0], gl: 0.7 }); { const q = face(0, 2.55, 0.97); b.add(new THREE.BoxGeometry(0.13, 0.36, 0.06), 0xffffff, { b: B.doods, p: [q[0], 2.63, q[2]], r: [0, RY, 0], gl: 0.6 }); b.ell(0xffffff, [q[0], 2.35, q[2]], [0.08, 0.08, 0.05], { b: B.doods, r: [0, RY, 0], gl: 0.6 }); }
      for (const [r, c, gl] of [[0.34, 0xff7a1e, 0.9], [0.2, 0xfff3a0, 1.6]]) for (const a of [0, 0.8]) b.add(new THREE.OctahedronGeometry(r, 0), c, { b: B.vonk, p: [0.56, 4.0, 0], r: [a, a * 0.6, a], gl });
    });
    const rig = new Rig(g, N);
    return rigActor(rig, { start: 'loop', r: 1.0, cy: 1.6, anim(n, dt, t) { const w = t * 21, q = Math.sin(w), k = Math.pow(0.5 + 0.5 * Math.sin(t * 11), 3); n.lijf.y = 0.08 * Math.abs(q); n.lijf.rz = -0.08 + 0.05 * q; n.fL.rz = q * 1.05; n.fR.rz = -q * 1.05; n.bom.rz = 0.10 * Math.sin(w * 0.5); n.bom.sx = n.bom.sy = n.bom.sz = 1 + 0.07 * k; n.doods.sx = n.doods.sy = n.doods.sz = 0.8 + 0.4 * k; const v = 0.9 + 0.4 * Math.sin(t * 31) * Math.sin(t * 17); n.vonk.sx = n.vonk.sy = n.vonk.sz = v; n.vonk.rz = t * 9; n.pL.y = n.pR.y = 0.04; n.mond.sy = 1.3; } });
  },
  cocon() {   // spinrag om Snuf heen: windingen om zijn lijf, een paar schuin over zijn hoed, en wapperende draden
    const N = { lijf: [null, 0, 0.9, 0], d1: ['lijf', -0.5, 1.0, 0], d2: ['lijf', -0.5, 0.6, 0] }, B = Rig.bones(N);
    const g = geoOf('cocon', (b) => {
      const lus = (y, rx, rz, tilt, r, c, k = 0) => b.tube(c, Array.from({ length: 19 }, (_, i) => { const a = i / 18 * TAU; return [Math.cos(a) * rx * Math.cos(tilt), y + Math.cos(a) * rx * Math.sin(tilt) + 0.03 * Math.sin(a * 3 + k), Math.sin(a) * rz, r]; }), { b: B.lijf, seg: 7, div: 1, gl: 0.15 });
      for (let i = 0; i < 7; i++) { const y = 0.10 + i * 0.135, w = 0.40 + 0.20 * Math.sin((i + 0.8) / 7.4 * PI); lus(y, w, w * 0.95, (i % 2 ? -1 : 1) * (0.10 + 0.08 * hash(i)), 0.085, i % 3 === 1 ? 0xd9cdf6 : 0xf6f2ff, i); }
      lus(1.30, 0.78, 0.74, 0.55, 0.055, 0xf6f2ff, 1); lus(1.36, 0.80, 0.74, -0.42, 0.055, 0xd9cdf6, 2); lus(1.62, 0.70, 0.66, 0.12, 0.05, 0xf6f2ff, 3);
      b.tube(0xf6f2ff, [[-0.5, 1.0, 0, 0.05], [-1.0, 1.15, 0, 0.04], [-1.6, 1.05, 0, 0.012]], { b: B.d1, seg: 6 }); b.tube(0xd9cdf6, [[-0.5, 0.6, 0.1, 0.05], [-0.95, 0.5, 0.1, 0.04], [-1.35, 0.62, 0.1, 0.012]], { b: B.d2, seg: 6 });
    });
    return rigActor(new Rig(g, N), { start: 'om', r: 1, cy: 1, anim(n, dt, t, k) { const q = 1 + 0.5 * Math.exp(-k * 14); n.lijf.sx = n.lijf.sz = q + 0.035 * Math.sin(t * 24); n.lijf.sy = 1 + 0.02 * Math.sin(t * 19); n.d1.rz = 0.35 * Math.sin(t * 13); n.d2.rz = 0.4 * Math.sin(t * 15 + 1); } });
  },
  spin() {   // kruisspin: achterlijf boven, kop met kaken naar beneden, acht gelede poten; haalt met zijn voorpoten de draad in
    const N = { lijf: [null, 0, 1.5, 0], abd: ['lijf', 0, 1.7, 0], kL: ['lijf', -0.16, 0.86, 0.2], kR: ['lijf', 0.16, 0.86, 0.2] };
    const P = [[[0.30, 0.86], [1.02, 0.52], [0.72, -0.12], [0.16, -0.42]], [[0.40, 1.02], [1.42, 1.02], [1.86, 0.30], [1.92, -0.40]], [[0.42, 1.22], [1.42, 1.78], [2.10, 1.52], [2.46, 0.92]], [[0.34, 1.42], [1.02, 2.42], [1.62, 2.98], [1.76, 3.62]]];
    for (let i = 0; i < 4; i++) for (const q of [-1, 1]) N['p' + i + (q < 0 ? 'L' : 'R')] = ['lijf', q * P[i][0][0], P[i][0][1], 0.1]; const B = Rig.bones(N), BR = 0xa4582c, LI = 0xf2c98a, DO = 0x4a2018;
    const g = geoOf('spin', (b) => {
      // achterlijf: druppelvorm met een roestbruin blad, lichte rand en het kruis van de kruisspin
      const C = (h) => new THREE.Color(h), KL = { roest: C(0x7a2412), diep: C(0xb4551c), licht: C(0xffb44e) }, blad = (w) => 0.60 * Math.pow(Math.max(0, 1 - w * w), 0.62) * (0.84 + 0.16 * Math.cos(w * 15 + 0.6));
      b.add(blobGeo((x, y, z) => [x * 0.86 * (1 - 0.22 * y), 2.42 + y * 0.98, z * 0.8 * (1 - 0.2 * y)], 72, 48), 0xef8f2c, { b: B.abd, g: 0.8, paint: (x, y, z) => { const w = (y - 2.42) / 0.98, d = Math.abs(x) - blad(w); if (z < 0) return [KL.diep, 0.6]; return d < 0 ? [KL.roest, 1] : [KL.licht, 0.35 * sst(1.9, 3.0, y)]; } });
      const V = (x, y) => { const w = (y - 2.42) / 0.98, k = 1 - 0.21 * w, r = Math.max(0, 1 - w * w - (x / (0.86 * k)) ** 2); return [x, y, 0.8 * k * Math.sqrt(r) + 0.01]; };
      // strakke lichte rand om het blad en vlammetjes op de flank
      for (const q of [-1, 1]) { b.tube(0xffe2a4, Array.from({ length: 22 }, (_, i) => { const w = -0.90 + i / 21 * 1.80, p = V(q * Math.min(blad(w), 0.80 * (1 - 0.21 * w) * Math.sqrt(1 - w * w)), 2.42 + 0.98 * w); return [...p, 0.036]; }), { b: B.abd, seg: 6, div: 2, gl: 0.1 }); for (const [y, a, c] of [[2.78, 0.60, 0.72], [2.50, 0.66, 0.80], [2.22, 0.64, 0.80], [1.96, 0.56, 0.72]]) b.tube(0xa8400f, [[...V(q * a, y - 0.03), 0.012], [...V(q * (a + c) / 2, y + 0.03), 0.045], [...V(q * c, y + 0.03), 0.02]], { b: B.abd, seg: 6, div: 2 }); }
      // het kruis: druppels die naar buiten kleiner worden
      for (const [x, y, rx, ry] of [[0, 3.04, 0.075, 0.10], [0, 2.83, 0.095, 0.12], [0, 2.60, 0.115, 0.13], [0, 2.36, 0.085, 0.13], [0, 2.12, 0.065, 0.11], [0, 1.92, 0.05, 0.07], [-0.20, 2.63, 0.105, 0.075], [0.20, 2.63, 0.105, 0.075], [-0.36, 2.68, 0.06, 0.05], [0.36, 2.68, 0.06, 0.05]]) b.ell(0xfff4d6, V(x, y), [rx, ry, 0.04], { b: B.abd, gl: 0.2 });
      b.ell(0xffffff, V(-0.38, 3.04), [0.10, 0.05, 0.03], { b: B.abd, r: [0, -0.4, 0.75], gl: 0.6 }); b.ell(0xffffff, V(-0.56, 2.80), [0.035, 0.05, 0.03], { b: B.abd, gl: 0.6 });
      b.ell(DO, [0, 3.38, 0.02], [0.15, 0.14, 0.15], { b: B.abd, g: 0.5 }); for (const q of [-1, 1]) b.ell(BR, [q * 0.09, 3.47, 0.06], [0.05, 0.10, 0.05], { b: B.abd, r: [0, 0, -q * 0.3] });
      // kopborststuk
      b.ell(BR, [0, 1.14, 0.02], [0.47, 0.52, 0.42], { b: B.lijf, g: 0.5, c2: DO, gy: [0.7, 1.3], seg: [20, 14] }); b.ell(LI, [0, 1.36, 0.385], [0.07, 0.15, 0.05], { b: B.lijf }); for (const q of [-1, 1]) for (const [a, c] of [[0.10, 1.50], [0.20, 1.36]]) b.tube(LI, [[q * a, c - 0.06, 0.40 - a * 0.25, 0.022], [q * (a + 0.16), c + 0.01, 0.32 - a * 0.35, 0.03]], { b: B.lijf, seg: 6, div: 1 });
      // acht glimmende oogjes: twee grote, zes kleine
      for (const [x, y, r] of [[-0.14, 0.95, 0.125], [0.14, 0.95, 0.125], [-0.33, 1.0, 0.07], [0.33, 1.0, 0.07], [-0.10, 1.14, 0.06], [0.10, 1.14, 0.06], [-0.26, 1.15, 0.05], [0.26, 1.15, 0.05]]) { const z = 0.42 * Math.sqrt(Math.max(0.1, 1 - (x / 0.47) ** 2 - ((y - 1.14) / 0.52) ** 2)) + 0.03; if (r > 0.1) b.ell(0xffa62e, [x, y, z - 0.035], r * 1.22, { b: B.lijf, g: 0.8 }); b.ell(0x140a1c, [x, y, z], r, { b: B.lijf, g: 1 }); b.ell(0xffffff, [x + r * 0.3, y + r * 0.35, z + r * 0.85], r * 0.3, { b: B.lijf, gl: 1, seg: [7, 5] }); }
      // kaken met gifhaken
      for (const q of [-1, 1]) { const k = B[q < 0 ? 'kL' : 'kR']; b.ell(DO, [q * 0.16, 0.66, 0.26], [0.15, 0.25, 0.16], { b: k, g: 0.7 }); b.tube(0x1c0c18, [[q * 0.17, 0.50, 0.30, 0.085], [q * 0.20, 0.32, 0.32, 0.06], [q * 0.08, 0.17, 0.32, 0.012]], { b: k, seg: 8, g: 1 }); }
      for (const q of [-1, 1]) b.tube(LI, [[q * 0.30, 0.80, 0.28, 0.07], [q * 0.46, 0.58, 0.36, 0.075], [q * 0.36, 0.32, 0.38, 0.055]], { b: B[q < 0 ? 'kL' : 'kR'], seg: 8 });      // tasters
      // poten: dij, knie, geringd scheenbeen, dunne voet
      for (let i = 0; i < 4; i++) for (const q of [-1, 1]) { const k = B['p' + i + (q < 0 ? 'L' : 'R')], z = 0.1 + 0.05 * (1.5 - i), p = P[i].map(([x, y]) => [q * x, y, z]), m = (a, c, t) => a.map((v, j) => lerp(v, c[j], t));
        b.tube(BR, [[...p[0], 0.12], [...m(p[0], p[1], 0.5), 0.145], [...p[1], 0.10]], { b: k, seg: 9 }); b.ell(DO, p[1], 0.125, { b: k });
        b.tube(LI, [[...p[1], 0.10], [...p[2], 0.08]], { b: k, seg: 8, div: 1 }); for (const t of [0.30, 0.72]) b.tube(BR, [[...m(p[1], p[2], t - 0.10), 0.112], [...m(p[1], p[2], t + 0.10), 0.106]], { b: k, seg: 8, div: 1 });
        for (const [a, c, u, w] of [[p[0], p[1], 0.45, 0.13], [p[0], p[1], 0.78, 0.115], [p[1], p[2], 0.18, 0.10], [p[1], p[2], 0.52, 0.09], [p[1], p[2], 0.88, 0.08]]) { const o = m(a, c, u), L = Math.hypot(c[0] - a[0], c[1] - a[1]), dx = (c[0] - a[0]) / L, dy = (c[1] - a[1]) / L; for (const v of [-1, 1]) b.tube(DO, [[o[0] - dy * v * w * 0.7, o[1] + dx * v * w * 0.7, z, 0.022], [o[0] - dy * v * (w + 0.10) + dx * 0.07, o[1] + dx * v * (w + 0.10) + dy * 0.07, z, 0.004]], { b: k, seg: 4, div: 1 }); }      // haartjes
        b.ell(DO, p[2], 0.095, { b: k }); b.tube(BR, [[...p[2], 0.075], [...p[3], 0.03]], { b: k, seg: 7, div: 1 }); }
    });
    const S = rigActor(new Rig(g, N), { start: 'zweef', r: 1.2, cy: 1.3, anim(n, dt, t, k, s, q) {
      const haal = s.action === 'zwaai', eet = s.action === 'hap', los = s.action === 'los', hap = haal ? q.hap || 0 : 0;
      s.ph = (s.ph || 0) + dt * (haal ? 9 + 9 * hap : 2.4); n.lijf.y = haal ? 0.05 * Math.sin(s.ph * 2) : eet ? -0.22 * Math.exp(-k * 5) + 0.06 * Math.sin(t * 26) : los ? 0.4 * Math.exp(-k * 4) * Math.sin(k * 20) : 0.14 * Math.sin(t * 2.2);
      const w = s.web; if (w) { const v = haal ? 0.018 + 0.02 * hap : 0.008; w.rotation.z = v * Math.sin(s.ph * 1.0); w.scale.set(1 - v * Math.sin(s.ph * 2), 1 + v * 1.4 * Math.sin(s.ph * 2), 1); w.position.y = 4.55 + n.lijf.y * 0.5; } n.abd.sx = n.abd.sz = 1 + 0.03 * Math.sin(t * 3) + (eet ? 0.10 * Math.sin(Math.min(1, k * 2.5) * PI) : 0); n.abd.rz = 0.04 * Math.sin(t * 1.7);
      const open = haal ? 0.10 + 0.55 * hap : eet ? 0.30 + 0.30 * Math.sin(t * 26) : los ? 0.5 * Math.exp(-k * 3) : 0.06 + 0.05 * Math.sin(t * 2.6); n.kL.rz = -open; n.kR.rz = open;
      for (let i = 0; i < 4; i++) for (const z of [-1, 1]) { const p = n['p' + i + (z < 0 ? 'L' : 'R')]; if (!i && haal) { const w = Math.sin(s.ph + (z > 0 ? PI : 0)); p.y = 0.16 * w; p.rz = z * (0.10 - 0.16 * w); } else p.rz = z * ((haal ? 0.05 : 0.07) * Math.sin(t * (haal ? 5 : 1.9) + i * 1.7 + z) + (eet ? -0.16 + 0.06 * Math.sin(t * 20 + i) : 0) + (los ? 0.35 * Math.exp(-k * 3) : 0)); }
    } }); S.web = new THREE.Mesh(webGeo(), webMat()); S.web.position.set(0, 4.55, -1.2); S.web.renderOrder = -1; S.web.frustumCulled = false; S.root.add(S.web); S.webStuk = (v) => { S.web.geometry = webGeo(v); }; return S;
  },
  vuurvogel() {   // onze vuurvogel, in de stijl van de rest: glad lijf en een paar grote veren
    const N = { lijf: [null, 0, 1.25, 0], kop: ['lijf', 0.72, 1.72, 0], bek: ['kop', 1.32, 2.0, 0.05], vN: ['lijf', 0.12, 1.62, 0.34], tN: ['vN', -0.18, 2.62, 0.34], vV: ['lijf', 0.12, 1.62, -0.34], tV: ['vV', -0.18, 2.62, -0.34], s1: ['lijf', -0.85, 1.0, 0], s2: ['lijf', -0.85, 1.0, 0], s3: ['lijf', -0.85, 1.0, 0], poot: ['lijf', 0.05, 0.8, 0] }, B = Rig.bones(N), RO = 0xe8402c, OR = 0xff8a22, GO = 0xffcc3a, BL = 0x2f86f0, PA = 0x3a46c0;
    const g = geoOf('vuurvogel', (b) => {
      // veer: platte druppel vanaf (x,y) onder hoek a, lengte l, breedte w; kleurt naar de punt toe
      const veer = (k, x, y, z, a, l, w, c, c2) => { const C = new THREE.Color(c2); b.add(blobGeo((p, q, r) => { const u = (p + 1) / 2, br = w * (0.35 + 0.95 * u) * (u > 0.8 ? 1 - 1.1 * (u - 0.8) : 1); return [x + Math.cos(a) * u * l - Math.sin(a) * q * br, y + Math.sin(a) * u * l + Math.cos(a) * q * br, z + r * 0.06]; }, 18, 10), c, { b: k, paint: (px, py) => [C, sst(0.5, 0.86, Math.hypot(px - x, py - y) / l)] }); };
      veer(B.s1, -0.75, 1.06, -0.10, PI - 0.16, 2.5, 0.20, RO, GO); veer(B.s3, -0.75, 0.96, 0.02, PI + 0.34, 2.1, 0.19, RO, OR); veer(B.s2, -0.75, 1.02, 0.10, PI + 0.09, 2.9, 0.22, OR, GO); veer(B.s1, -0.80, 1.08, 0.14, PI - 0.05, 1.25, 0.15, BL, PA); veer(B.s3, -0.80, 0.98, 0.16, PI + 0.24, 1.15, 0.15, BL, PA);
      for (const [v, t, z, q] of [['vV', 'tV', -0.34, -1], ['vN', 'tN', 0.34, 1]]) {
        for (const [a, l] of [[2.72, 1.45], [2.42, 1.75], [2.14, 1.95], [2.98, 1.1]]) veer(B[v], 0.0, 1.75, z - q * 0.05, a, l, 0.21, RO, OR);
        for (const [a, l] of [[2.36, 1.55], [2.02, 1.72], [1.70, 1.66]]) veer(B[t], -0.10, 2.42, z - q * 0.02, a, l, 0.19, OR, GO);
        b.tube(BL, [[0.12, 1.55, z, 0.24], [0.10, 2.1, z, 0.21], [-0.12, 2.62, z, 0.13]], { b: B[v], seg: 10 }); for (const [x, y, r] of [[-0.24, 1.92, 0.2], [-0.30, 2.24, 0.17]]) b.ell(PA, [x, y, z + q * 0.03], [r * 1.3, r * 0.8, 0.09], { b: B[v], r: [0, 0, -0.9] });
      }
      for (const z of [-0.2, 0.22]) { b.tube(GO, [[0.0, 0.85, z, 0.10], [0.06, 0.45, z, 0.075], [0.12, 0.22, z, 0.07]], { b: B.poot, seg: 8 }); for (const [dx, dy] of [[0.24, -0.10], [0.02, -0.18], [-0.18, -0.10]]) b.tube(GO, [[0.12, 0.22, z, 0.065], [0.12 + dx, 0.22 + dy, z, 0.045]], { b: B.poot, seg: 6, div: 1 }); }
      b.tube(BL, [[-1.0, 1.02, 0, 0.16], [-0.6, 1.05, 0, 0.42], [0, 1.16, 0, 0.60], [0.45, 1.42, 0, 0.52], [0.74, 1.78, 0, 0.36], [0.86, 1.98, 0, 0.32]], { b: B.lijf, seg: 18, div: 4, g: 0.6, c2: PA, gy: [0.62, 1.15] });
      b.add(blobGeo((x, y, z) => [0.42 + x * 0.34 + y * 0.12, 1.34 + y * 0.42, 0.10 + z * 0.50], 18, 12), OR, { b: B.lijf, g: 0.4 });
      // een paar veertjes op borst en rug, meer niet
      for (const [x, y, z] of [[-0.42, 1.24, 0.47], [-0.12, 1.02, 0.56], [-0.08, 1.38, 0.55], [0.18, 1.70, 0.44], [-0.62, 1.02, 0.39]]) b.tube(PA, [[x - 0.10, y + 0.07, z, 0.018], [x - 0.02, y - 0.05, z + 0.03, 0.036], [x + 0.11, y - 0.05, z, 0.018]], { b: B.lijf, seg: 6, div: 2 });
      // kuif, kop, snavel
      for (const [a, l, c] of [[2.62, 0.95, RO], [2.30, 1.05, OR], [1.98, 0.95, GO]]) veer(B.kop, 0.86, 2.18, -0.04, a, l, 0.15, c, GO);
      b.ell(BL, [0.98, 2.04, 0], [0.42, 0.38, 0.36], { b: B.kop, g: 0.6, seg: [20, 14] }); b.ell(0xffffff, [1.12, 2.02, 0.24], [0.2, 0.18, 0.14], { b: B.kop });
      eye(b, { p: [1.12, 2.08, 0.30], r: 0.15, dir: [0.45, 0, 0.9], bw: B.kop, bp: B.kop, pr: 0.6 });
      b.tube(GO, [[1.28, 2.06, 0.02, 0.19], [1.55, 2.04, 0.03, 0.14], [1.76, 1.92, 0.03, 0.075], [1.80, 1.78, 0.03, 0.012]], { b: B.kop, seg: 12 }); b.tube(OR, [[1.28, 1.92, 0.02, 0.11], [1.56, 1.86, 0.03, 0.03]], { b: B.bek, seg: 9, div: 2 });
    });
    return rigActor(new Rig(g, N), { start: 'vlieg', r: 1.5, cy: 1.2, anim(n, dt, t, k, s, q) {
      const slag = s.action === 'slag' && k < 0.32; if (s.action === 'slag' && k <= dt) s.ph = 0; s.ph = (s.ph || 0) + dt * (slag ? 20 : s.action === 'vlieg' ? 9 : 10.5);
      const c = Math.cos(s.ph), a = 0.72 - (slag ? 0.95 : 0.72) * c, naijl = 0.42 * Math.sin(s.ph), hang = s.action !== 'vlieg';
      n.vN.rx = a; n.vV.rx = -a; n.tN.rx = -naijl; n.tV.rx = naijl; n.vN.rz = n.vV.rz = 0.10 * c; n.lijf.y = 0.10 * c; s.rz = damp(s.rz || 0, clamp((q.vy || 0) * 0.022, -0.35, 0.4), 12, dt); n.lijf.rz = hang ? s.rz : 0.05 * Math.sin(t * 2);
      n.kop.rz = -0.6 * n.lijf.rz + 0.04 * Math.sin(t * 3); n.bek.rz = slag ? -0.5 : 0; ['s1', 's2', 's3'].forEach((v, i) => { n[v].rz = 0.09 * Math.sin(t * 5 - i * 1.1) - 0.5 * n.lijf.rz; }); n.poot.rz = hang ? -n.lijf.rz : -0.9;
    } });
  },
  kanonkrab() {   // krab met een kanon op zijn rug; de loop zwaait op en neer
    const N = { lijf: [null, 0, 0.7, 0], loop: ['lijf', 0, 1.35, 0], eL: ['lijf', 0.78, 1.62, 0.52], eR: ['lijf', 0.98, 1.60, 0.1], pL: ['eL', 0.78, 1.62, 0.52], pR: ['eR', 0.98, 1.60, 0.1], s1: ['lijf', 0.8, 0.75, 0.6], s2: ['lijf', 0.8, 0.75, -0.6], p1: [null, 0.4, 0.5, 0.6], p2: [null, 0, 0.5, 0.65], p3: [null, -0.4, 0.5, 0.6], mond: ['lijf', 0.92, 0.72, 0.52] }, B = Rig.bones(N);
    const g = geoOf('kanonkrab', (b) => {
      const c = 0xff5a3a; b.ell(c, [0, 0.78, 0], [1.12, 0.52, 0.88], { b: B.lijf, g: 0.8, c2: 0xffb87a, gy: [0.7, 0.3], seg: [22, 14] }); for (const [x, y] of [[-0.55, 1.12], [-0.1, 1.24], [0.4, 1.18]]) b.ell(0xffd84a, [x, y, 0.42], [0.12, 0.08, 0.1], { b: B.lijf, gl: 0.15 });
      for (const [e, p, z] of [['eL', 'pL', 0.52], ['eR', 'pR', 0.1]]) { const [, x, y] = N[e]; b.tube(c, [[x - 0.1, 1.05, z * 0.9, 0.09], [x, y, z, 0.07]], { b: B[e] }); eye(b, { p: [x, y + 0.08, z], r: 0.23, dir: [0.6, 0, 0.8], bw: B[e], bp: B[p], pr: 0.5 }); }
      b.ell(0x5a1020, N.mond.slice(1), [0.18, 0.09, 0.06], { b: B.mond, r: [0, 0.8, 0] });
      for (const [k, z] of [['s1', 1], ['s2', -1]]) { b.tube(c, [[0.8, 0.75, 0.6 * z, 0.13], [1.2, 0.95, 0.85 * z, 0.12]], { b: B[k] }); b.ell(c, [1.42, 1.12, 0.92 * z], [0.38, 0.27, 0.2], { b: B[k], r: [0, 0, 0.5], g: 0.8 }); b.ell(0xffb87a, [1.60, 0.92, 0.92 * z], [0.24, 0.12, 0.14], { b: B[k], r: [0, 0, 0.1], g: 0.8 }); }
      for (const [k, x] of [['p1', 0.4], ['p2', 0], ['p3', -0.4]]) for (const z of [1, -1]) b.tube(0xd8402a, [[x, 0.55, 0.6 * z, 0.1], [x * 1.4, 0.42, 1.0 * z, 0.08], [x * 1.6, 0.04, 1.12 * z, 0.05]], { b: B[k], seg: 6 });
      // kanon wijst in ruststand naar +x
      b.add(new THREE.CylinderGeometry(0.62, 0.52, 1.9, 24, 1, true), 0x3a3f6a, { b: B.loop, p: [0.55, 1.45, 0], r: [0, 0, -PI / 2], g: 1 }); b.ell(0x3a3f6a, [-0.42, 1.45, 0], [0.42, 0.53, 0.53], { b: B.loop, g: 1 }); for (const x of [-0.25, 0.5, 1.42]) b.add(new THREE.TorusGeometry(x > 1 ? 0.62 : 0.57, 0.09, 8, 24), 0xffc22e, { b: B.loop, p: [x, 1.45, 0], r: [0, PI / 2, 0], g: 1, gl: 0.1 }); b.ell(0xffc22e, [-0.86, 1.45, 0], 0.13, { b: B.loop, g: 1 });
    });
    const S = rigActor(new Rig(g, N), { start: 'loop', r: 1.3, cy: 1.0, anim(n, dt, t, k, s, q) { const w = t * 24, z = Math.sin(w), mik = s.action === 'mik', a = mik ? (s.h = q.hoek ?? 0.5) : s.action === 'vuur' ? s.h ?? 0.7 : 0.5 + 0.2 * Math.sin(t * 3), k2 = s.action === 'vuur' ? Math.exp(-k * 7) * Math.cos(k * 14) : 0; n.loop.rz = a; n.loop.x = -0.42 * k2 * Math.cos(a); n.loop.y = -0.42 * k2 * Math.sin(a); n.loop.sx = 1 - 0.38 * k2; n.loop.sy = n.loop.sz = 1 + 0.26 * k2;
      // hij leunt tegen de loop in en zijn ogen gaan mee
      n.lijf.y = 0.05 * Math.abs(z) - 0.24 * k2; n.lijf.rz = mik ? 0.20 * (a - 0.78) : 0.12 * k2; n.loop.rz -= n.lijf.rz; n.eL.rz = n.eR.rz = mik ? 0.45 * (a - 0.78) : 0; n.pL.y = n.pR.y = mik ? 0.07 * (a - 0.78) / 0.66 : 0; n.p1.rz = 0.5 * z; n.p2.rz = 0.5 * Math.sin(w + 2); n.p3.rz = 0.5 * Math.sin(w + 4); n.s1.rz = 0.25 * Math.sin(t * 6) + (mik ? 0.5 * (a - 0.78) : 0); n.s2.rz = 0.25 * Math.sin(t * 6 + 1); n.mond.sy = 1 + 0.9 * Math.max(0, k2); } }); return S;
  },
  geldkar() {   // houten mijnkar vol biljetten; een stoere mol met mijnlamp duwt, en rijdt tijdens de rit mee op de treeplank
    const MX = -2.12, gkG = (u, y, d) => { const q = face(u, y, d); return [MX + q[0], q[1], q[2]]; };
    const N = { kar: [null, 0.78, 0.4, 0], w1: ['kar', 0.78, 0.4, 0], w2: ['kar', -0.78, 0.4, 0], berg: ['kar', 0, 1.42, 0], laag2: ['berg', 0, 1.8, 0], laag3: ['laag2', 0, 2.2, 0], mol: [null, MX, 0.3, 0], kop: ['mol', MX, 1.28, 0], eL: ['kop', ...gkG(-0.19, 1.60, 0.42)], eR: ['kop', ...gkG(0.21, 1.60, 0.42)], pL: ['eL', ...gkG(-0.19, 1.60, 0.42)], pR: ['eR', ...gkG(0.21, 1.60, 0.42)], aL: ['mol', MX + 0.12, 1.12, 0.46], aR: ['mol', MX + 0.12, 1.12, -0.46], fL: [null, MX, 0.42, 0.2], fR: [null, MX, 0.42, -0.2] }, B = Rig.bones(N);
    const g = geoOf('geldkar', (b) => {
      const HO = 0xa8693a, HD = 0x7d4826, IJ = 0x59607c, IL = 0x9aa4c0, VA = 0x675c7c, HU = 0xffb09a;
      // bak: schuine wanden van losse planken, ijzeren band boven en onder, hoekbeslag met klinknagels
      const wand = (x0, x1, y0, y1, z, d, c, o = {}) => { const k = (x, y) => x * lerp(0.86, 1.08, (y - 0.5) / 1.0), h = new THREE.Shape(); h.moveTo(k(x0, y0), y0); h.lineTo(k(x1, y0), y0); h.lineTo(k(x1, y1), y1); h.lineTo(k(x0, y1), y1); h.closePath(); const e = new THREE.ExtrudeGeometry(h, { depth: d, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 1 }); e.deleteAttribute('uv'); b.add(e, c, { b: B.kar, p: [0, 0, z - d / 2], g: 0.3, ...o }); };
      wand(-1.2, 1.2, 0.52, 1.44, 0, 1.24, HD);
      for (let i = 0; i < 5; i++) wand(-1.2 + i * 0.48 + 0.015, -1.2 + (i + 1) * 0.48 - 0.015, 0.54, 1.48, 0.68, 0.08, i % 2 ? HO : 0xb97b46);
      for (const z of [0.73, -0.73]) wand(-1.27, 1.27, 1.34, 1.52, z, 0.10, IJ, { g: 0.9 }); for (const x of [-1.27, 1.17]) wand(x, x + 0.10, 1.34, 1.52, 0, 1.4, IJ, { g: 0.9 }); wand(-1.1, 1.1, 1.42, 1.46, 0, 1.2, 0x2c1a2c, { g: 0 }); wand(-1.24, 1.24, 0.46, 0.60, 0, 1.52, IJ, { g: 0.9 });
      for (const s of [-1, 1]) wand(s * 1.1 - 0.12, s * 1.1 + 0.12, 0.56, 1.4, 0.74, 0.06, IJ, { g: 0.9 });
      for (const s of [-1, 1]) for (const y of [0.72, 1.0, 1.26]) b.ell(0xffc64a, [s * 1.1 * lerp(0.86, 1.08, y - 0.5), y, 0.80], [0.055, 0.055, 0.04], { b: B.kar, g: 1, seg: [6, 4] });
      // schild met paddenstoel
      b.add(new THREE.CylinderGeometry(0.30, 0.30, 0.05, 24), 0xfff1cf, { b: B.kar, p: [0, 0.97, 0.76], r: [PI / 2, 0, 0], g: 0.2 }); b.ell(0xffdcae, [0, 0.87, 0.80], [0.075, 0.12, 0.03], { b: B.kar, seg: [10, 8] }); b.add(new THREE.SphereGeometry(1, 18, 6, 0, TAU, 0, PI * 0.5), 0xff4a3d, { b: B.kar, p: [0, 0.95, 0.79], s: [0.21, 0.19, 0.05], g: 0.3 }); for (const [x, y] of [[-0.09, 1.02], [0.07, 1.06]]) b.ell(0xffffff, [x, y, 0.83], [0.04, 0.035, 0.015], { b: B.kar, seg: [8, 6] });
      // wielen met spaken, zodat je ze ziet draaien
      for (const [k, x] of [['w1', 0.78], ['w2', -0.78]]) { b.tube(IJ, [[x, 0.4, -0.7, 0.07], [x, 0.4, 0.86, 0.07]], { b: B[k], div: 1 }); for (const z of [0.86, -0.72]) { b.add(new THREE.TorusGeometry(0.33, 0.085, z > 0 ? 6 : 5, z > 0 ? 22 : 14), IL, { b: B[k], p: [x, 0.4, z], g: 1 }); if (z > 0) for (let i = 0; i < 4; i++) { const a = i / 4 * PI, c = Math.cos(a) * 0.33, h = Math.sin(a) * 0.33; b.tube(IL, [[x - c, 0.4 - h, z, 0.045], [x + c, 0.4 + h, z, 0.045]], { b: B[k], div: 1, seg: 4 }); } b.ell(IJ, [x, 0.4, z], [0.12, 0.12, 0.09], { b: B[k], g: 1, seg: [10, 6] }); } }
      // duwstang en treeplank achterop
      for (const z of [0.42, -0.42]) b.tube(IL, [[-1.1, 1.0, z, 0.05], [-1.42, 1.12, z, 0.05], [-1.58, 1.2, z, 0.05]], { b: B.kar, g: 1 }); b.tube(IL, [[-1.58, 1.2, -0.62, 0.06], [-1.58, 1.2, 0.62, 0.06]], { b: B.kar, g: 1, div: 1 });
      wand(-2.55, -1.2, 0.2, 0.3, 0, 0.9, HO); for (const z of [0.36, -0.36]) b.tube(IJ, [[-0.95, 0.55, z, 0.05], [-1.3, 0.3, z, 0.05]], { b: B.kar, div: 1, g: 1 });
      // geld: pakken met een crème band en een paddenstoel, en losse biljetten ertussen
      const pak = (bn, x, y, z, ry = 0, rz = 0, q = 1, rx = 0) => { const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(q, q, q)), zet = (ge, c, o) => { const h = ge.clone().applyMatrix4(M); h.deleteAttribute('uv'); b.add(h, c, { b: B[bn], g: 0.1, ...o }); };
        const plat = (w, h, d, r = 0.05) => { const s = new THREE.Shape(); s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); const e = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 1 }); e.translate(0, 0, -d / 2); return e; };
        zet(plat(0.86, 0.5, 0.22), 0x3fbf62); zet(new THREE.PlaneGeometry(0.72, 0.38).translate(0, 0, 0.119), 0xbdf0a8); zet(new THREE.PlaneGeometry(0.62, 0.28).translate(0, 0, 0.127), 0x58cf72); zet(plat(0.32, 0.53, 0.26, 0.02), 0xfff1cf); const kap = new THREE.CircleGeometry(0.12, 9, 0, PI); kap.translate(0, 0, 0.142); zet(kap, 0xff4a3d); const st = new THREE.PlaneGeometry(0.09, 0.11); st.translate(0, -0.05, 0.142); zet(st, 0xe0a870); };
      b.ell(0x2f8a4a, [0, 1.40, 0], [1.22, 0.42, 0.70], { b: B.berg, g: 0.1, seg: [14, 6] });
      for (const [x, y, z, ry, rz, rx] of [[-0.82, 1.66, 0.46, 0.15, 0.22, -0.5], [-0.05, 1.72, 0.56, -0.1, -0.12, -0.45], [0.74, 1.66, 0.46, -0.2, 0.16, -0.5], [-0.45, 1.84, 0.1, 0.3, -0.35, -0.6], [0.42, 1.86, 0.12, -0.2, 0.3, -0.6]]) pak('berg', x, y, z, ry, rz, 0.92, rx);
      b.ell(0x2f8a4a, [0, 1.84, 0], [0.86, 0.34, 0.52], { b: B.laag2, g: 0.1, seg: [12, 6] }); for (const [x, y, z, ry, rz, rx] of [[-0.55, 2.02, 0.36, 0.2, 0.3, -0.45], [0.18, 2.06, 0.42, -0.1, -0.16, -0.4], [0.76, 1.94, 0.2, -0.3, -0.5, -0.5]]) pak('laag2', x, y, z, ry, rz, 0.92, rx);
      b.ell(0x2f8a4a, [0, 2.2, 0], [0.5, 0.28, 0.36], { b: B.laag3, g: 0.1, seg: [10, 5] }); for (const [x, y, z, ry, rz, rx] of [[-0.24, 2.38, 0.26, 0.2, 0.42, -0.35], [0.36, 2.36, 0.24, -0.2, -0.32, -0.4]]) pak('laag3', x, y, z, ry, rz, 0.92, rx);
      // mol: breed en gedrongen, leren vest, rode halsdoek, grote graafklauwen
      b.add(blobGeo((x, y, z) => [MX + x * 0.52 * (1 - 0.12 * y), 0.86 + y * 0.58, z * 0.54 * (1 - 0.1 * y)], 20, 13), VA, { b: B.mol, g: 0.35, j: 0.2 });
      b.add(blobGeo((x, y, z) => [MX + x * 0.555 * (1 - 0.12 * y), 0.88 + clamp(y, -0.55, 0.62) * 0.56, z * 0.575 * (1 - 0.1 * y)], 20, 10), 0xb8743a, { b: B.mol, g: 0.3 }); b.ell(0xe8c9a4, gkG(0, 0.84, 0.36), [0.24, 0.42, 0.24], { b: B.mol, r: [0, RY, 0], g: 0.2, seg: [12, 8] });
      b.add(new THREE.TorusGeometry(0.40, 0.11, 7, 18), 0xe0392f, { b: B.mol, p: [MX, 1.30, 0], r: [PI / 2 - 0.05, 0, 0], g: 0.3 }); b.tube(0xe0392f, [[MX - 0.34, 1.3, 0.16, 0.10], [MX - 0.66, 1.26, 0.22, 0.10], [MX - 0.92, 1.36, 0.24, 0.03]], { b: B.mol, seg: 8, g: 0.3 });
      b.ell(VA, [MX, 1.60, 0], [0.50, 0.42, 0.48], { b: B.kop, g: 0.35, j: 0.2, seg: [18, 12] });
      { const n0 = gkG(0.06, 1.42, 0.34), n1 = gkG(0.10, 1.40, 0.60), n2 = gkG(0.13, 1.42, 0.78); b.tube(0x8a7c9a, [[...n0, 0.25], [...n1, 0.18], [...n2, 0.11]], { b: B.kop, seg: 12, g: 0.3 }); b.ell(0xff7f8e, gkG(0.14, 1.45, 0.86), [0.12, 0.10, 0.11], { b: B.kop, seg: [10, 7], g: 1, r: [0, RY, 0] }); }
      b.tube(0x2a1230, [[...gkG(-0.30, 1.38, 0.42), 0.02], [...gkG(-0.20, 1.30, 0.52), 0.032], [...gkG(-0.02, 1.27, 0.62), 0.034], [...gkG(0.14, 1.28, 0.66), 0.022]], { b: B.kop, seg: 6 });
      for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR', p = s < 0 ? 'pL' : 'pR'; eye(b, { p: N[e].slice(1), r: 0.20, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[p], pr: 0.5 }); }
      // helm met lamp
      b.add(new THREE.SphereGeometry(1, 22, 7, 0, TAU, 0, PI * 0.5), 0xffb52e, { b: B.kop, p: [MX - 0.04, 1.84, 0], s: [0.55, 0.40, 0.53], r: [0, 0, 0.12], g: 1 }); b.add(new THREE.CylinderGeometry(0.63, 0.65, 0.07, 28), 0xffb52e, { b: B.kop, p: [MX - 0.02, 1.86, 0], r: [-0.10, 0, 0.14], g: 0.9 }); b.tube(0xe08a1a, [[MX - 0.50, 1.98, 0, 0.05], [MX - 0.06, 2.26, 0, 0.055], [MX + 0.28, 2.19, 0, 0.05]], { b: B.kop, seg: 7, g: 0.8 });
      { const q = gkG(0.02, 2.10, 0.36), q2 = gkG(0.02, 2.10, 0.52); b.add(new THREE.CylinderGeometry(0.19, 0.15, 0.2, 18), IJ, { b: B.kop, p: q, r: [PI / 2, 0, -RY], ro: 'YXZ', g: 1 }); b.ell(IJ, q, [0.19, 0.19, 0.14], { b: B.kop, seg: [12, 7], r: [0, RY, 0], g: 1 }); b.ell(0xfff6b8, q2, [0.145, 0.145, 0.07], { b: B.kop, seg: [12, 6], r: [0, RY, 0], gl: 1.2, g: 0 }); }
      // armen naar de duwstang, roze klauwen eromheen; laarzen
      for (const [k, s] of [['aL', 1], ['aR', -1]]) { b.tube(VA, [[MX + 0.1, 1.12, 0.46 * s, 0.17], [MX + 0.26, 0.98, 0.58 * s, 0.15], [MX + 0.46, 1.16, 0.50 * s, 0.13]], { b: B[k], seg: 9, div: 2, g: 0.35 }); b.ell(HU, [MX + 0.54, 1.22, 0.48 * s], [0.17, 0.15, 0.18], { b: B[k], g: 0.5, seg: [10, 7] }); for (let i = -1; i < 2; i++) b.tube(0xfff0dc, [[MX + 0.6, 1.27, (0.48 + i * 0.105) * s, 0.05], [MX + 0.74, 1.23, (0.48 + i * 0.115) * s, 0.035], [MX + 0.78, 1.12, (0.48 + i * 0.12) * s, 0.012]], { b: B[k], seg: 5, div: 1, g: 0.8 }); }
      for (const [k, z] of [['fL', 0.2], ['fR', -0.2]]) { b.tube(VA, [[MX, 0.46, z, 0.17], [MX, 0.24, z, 0.14]], { b: B[k], seg: 9 }); b.ell(0x5a3a2a, [MX + 0.09, 0.13, z], [0.27, 0.14, 0.17], { b: B[k], g: 0.8, seg: [12, 8] }); b.add(new THREE.TorusGeometry(0.14, 0.045, 6, 16), 0xe8c9a4, { b: B[k], p: [MX, 0.28, z], r: [PI / 2, 0, 0] }); }
    });
    // q.vol 0..1 = hoe vol de kar zit; q.vy = springen. acties: loop, rijd, sprong, kiep (alles eruit)
    const self = rigActor(new Rig(g, N), { start: 'loop', r: 1.4, cy: 1.1, on(a, s) { if (a === 'loop') { s.vol = 0; s.vt = 0; s.hop = 0; } if (a === 'tik') { s.hop = 1; s.action = 'rijd'; } }, anim(n, dt, t, k, s, q) {
      const kiep = s.action === 'kiep', r = s.action === 'rijd' || kiep, vy = r && !kiep ? q.vy || 0 : 0, los = r && !kiep && (q.y || 0) > 0.05, doel = r ? clamp(q.vol || 0, 0, 1) : 0; s.vt = r ? damp(s.vt || 0, doel, 14, dt) : 0; s.hop = Math.max(0, (s.hop || 0) - dt * 7); s.wiel = (s.wiel || 0) - dt * (r ? 26 : 15); s.lucht = damp(s.lucht || 0, los ? 1 : 0, 20, dt);
      const V = s.vt, h = s.hop, ho = (r ? 0.022 : 0.03) * Math.sin(t * 31) * (los ? 0 : 1), om = kiep ? back(clamp(k / 0.16, 0, 1)) : r && q.k > 0.94 ? -0.10 * sst(0.94, 1, q.k) : 0;
      n.w1.rz = n.w2.rz = s.wiel; n.kar.y = Math.abs(ho); n.kar.rz = ho * 0.5 + clamp(vy * 0.008, -0.16, 0.18) - 0.85 * om; n.kar.sy = 1 - 0.10 * h + 0.05 * s.lucht;
      // de berg groeit; bij elke greep veert hij even op
      const leeg = kiep ? Math.max(0.05, 1 - k * 7) : 1, G = (0.62 + 0.5 * V + 0.10 * h) * leeg, pop = (a, b2) => back(clamp((V - a) / (b2 - a), 0, 1)); n.berg.sy = G; n.berg.sx = n.berg.sz = (0.93 + 0.07 * V) * (0.4 + 0.6 * leeg); const l2 = Math.max(0.001, pop(0.22, 0.42)), l3 = Math.max(0.001, pop(0.55, 0.78)); n.laag2.sx = n.laag2.sz = l2; n.laag2.sy = l2 * (1 + 0.15 * h); n.laag3.sx = n.laag3.sz = l3; n.laag3.sy = l3 * (1 + 0.3 * h);
      // mol: rent en duwt, of staat tijdens de rit op de plank en leunt mee; na het kiepen steekt hij zijn klauw op
      const w = t * 17, z = Math.sin(w), knip = fr(t / 3.4) > 0.955 ? 0.12 : 1;
      if (!r) { n.mol.y = 0.07 * Math.abs(z); n.mol.rz = -0.13 + 0.03 * z; n.kop.rz = 0.12 + 0.03 * Math.sin(w - 0.6); n.fL.rz = z * 0.95; n.fR.rz = -z * 0.95; n.fL.y = 0.1 * Math.max(0, Math.cos(w)); n.fR.y = 0.1 * Math.max(0, -Math.cos(w)); }
      else { const L = 0.20 + n.kar.y; n.mol.x = -0.02; n.mol.y = L + 0.20 * s.lucht; n.fL.y = n.fR.y = L + 0.14 * s.lucht; n.fL.rz = 0.10 - 0.55 * s.lucht; n.fR.rz = -0.10 - 0.35 * s.lucht; n.fL.x = 0.12; n.fR.x = -0.12; n.mol.rz = 0.10 - 0.22 * s.lucht - clamp(vy * 0.006, -0.12, 0.12); n.kop.rz = -0.06 + 0.16 * s.lucht; n.mol.sy = 1 - 0.08 * h; }
      if (kiep) { n.aL.rz = 0.6 + 0.12 * Math.sin(t * 14); n.aL.x = 0.12; n.mol.rz = 0.12; }
      n.eL.sy = n.eR.sy = 0.86 * knip; n.pL.x = n.pR.x = 0.015; n.pL.y = n.pR.y = r ? 0.02 : 0;
    } }); return self;
  },
  schild() {   // houten schild van de portier: gaat omhoog en omlaag
    const N = { s: [null, 0, 0, 0] }, B = Rig.bones(N), g = geoOf('schild', (b) => {
      b.add(new THREE.CylinderGeometry(1.42, 1.42, 0.2, 32), 0x9a5a30, { p: [0, 0, 0], r: [PI / 2, 0, PI / 2], g: 0.6 }); b.add(new THREE.TorusGeometry(1.42, 0.17, 10, 34), 0xd8dff4, { p: [-0.02, 0, 0], r: [0, PI / 2, 0], g: 1 }); b.ell(0xffc22e, [-0.16, 0, 0], [0.2, 0.42, 0.42], { g: 1, gl: 0.1 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.ell(0xd8dff4, [-0.12, Math.cos(a) * 1.08, Math.sin(a) * 1.08], 0.11, { g: 1, seg: [8, 6] }); }
      for (const z of [-0.55, 0, 0.55]) b.add(new THREE.BoxGeometry(0.04, 2.6, 0.05), 0x5a3018, { p: [-0.12, 0, z] });
    });
    const r = new Rig(g, N), S = rigActor(r, { start: 'op', r: 1, cy: 0, anim(n, dt, t, k, s) { const h = s.action === 'tik' ? Math.exp(-k * 8) : 0; n.s.rz = 0.25 * h * Math.sin(k * 50); n.s.x = 0.5 * h; } }); r.root.rotation.y = 0.62; return S;
  },
  doornstruik() {   // chagrijnige doornstruik
    const N = { lijf: [null, 0, 0, 0], eL: ['lijf', ...face(-0.24, 0.72, 0.5)], eR: ['lijf', ...face(0.24, 0.72, 0.5)], pL: ['eL', ...face(-0.24, 0.72, 0.5)], pR: ['eR', ...face(0.24, 0.72, 0.5)] }, B = Rig.bones(N);
    const g = geoOf('doorn', (b) => {
      b.add(blobGeo((x, y, z) => [x * 0.8, Math.max(0, 0.5 + y * 0.55), z * 0.66], 18, 12), 0x3a8a5a, { g: 0.2, c2: 0x1a2a4a, gy: [0, 0.8] });
      for (let i = 0; i < 9; i++) { const a = hash(i) * TAU, R = 0.55 + 0.6 * hash(i + 9), h = 0.45 + 0.65 * hash(i + 4), x = Math.cos(a), z = Math.sin(a), pts = [[x * R, 0, z * R * 0.7, 0.085], [x * R * 1.1, h * 0.7, z * R * 0.7, 0.08], [x * R * 0.35, h * 1.2, z * R * 0.2 + 0.25 * hash(i + 2), 0.07], [-z * R * 0.7, h * 0.75, x * R * 0.55, 0.06], [-x * R * 0.9, 0.2, -z * R * 0.7, 0.03]]; b.tube(0x9a5ac8, pts, { g: 0.4, c2: 0x5a2f90, gy: [0, 0.9], seg: 6 }); const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))); for (let j = 1; j < 7; j++) { const p = cv.getPoint(j / 7), d = p.clone().sub(new THREE.Vector3(0, 0.35, 0)).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); b.add(new THREE.ConeGeometry(0.055, 0.24, 5), 0xffd0f0, { p: [p.x + d.x * 0.15, p.y + d.y * 0.15, p.z + d.z * 0.15], r: [e.x, e.y, e.z], gl: 0.25 }); } }
      for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.18, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], white: 0xffe27a, pr: 0.42 }); b.tube(0x3a1a60, [[...face(s * 0.08, 0.82, 0.72), 0.045], [...face(s * 0.4, 0.98, 0.6), 0.055]], { div: 1 }); }
    });
    return rigActor(new Rig(g, N), { start: 'idle', r: 0.8, cy: 0.6, anim(n, dt, t, k, s) { const h = s.action === 'geraakt' ? Math.exp(-k * 5) * Math.sin(k * 30) * 0.3 : 0; n.lijf.sy = 1 + 0.03 * Math.sin(t * 3) + h; n.lijf.sx = 1 - h * 0.5; n.eL.sy = n.eR.sy = fr(t / 2.7) > 0.95 ? 0.1 : 0.85; } });
  },
};
// STUITERPADDENSTOEL: staat stil langs de weg. Hoge gebogen steel met een brede veerkrachtige hoed; alleen de hoed kaatst.
// .druk = zoveel meter is hij ingeveerd (game.js zet dit elke frame zolang Snuf erop staat); daarna veert hij vanzelf na.
function veerPaddo(m) {
  const { hw: R, h: H } = VEREN[m], D = R * 0.62, Y = H - D, r = R * 0.17, N = { voet: [null, 0, 0, 0], steel: ['voet', 0, 0, 0], hoed: ['voet', 0, Y, 0] }, B = Rig.bones(N), c = 0x74e63a, krom = (y) => 0.16 * R * Math.sin(y / Y * PI);
  const g = geoOf('veer' + m, (b) => {
    // lange, licht gebogen steel met een kraag en een voet vol kleine zwammen
    const P = []; for (let i = 0; i <= 9; i++) { const u = i / 9, y = u * (Y + 0.1 * D); P.push([krom(y), y, 0, r * (1.0 + 0.75 * Math.pow(1 - u, 5) + 0.18 * Math.pow(u, 6))]); } b.tube(0xffe6c8, P, { b: B.steel, seg: 16, div: 2, g: 0.3 });
    const ky = Y * 0.80; b.add(lathe([[r * 1.0, 0.16 * R], [r * 1.5, 0.05 * R], [r * 2.5, -0.13 * R], [r * 2.35, -0.17 * R], [r * 1.0, -0.02 * R]], 22), 0xfff6e4, { b: B.steel, p: [krom(ky), ky, 0], g: 0.2 });
    for (const [x, q, k] of [[-r * 2.3, 0.34, 0], [r * 2.4, 0.42, 1], [r * 3.6, 0.24, 0]]) { const h = q * R * 0.8; b.tube(0xffe6c8, [[x, 0, 0.1, q * R * 0.13], [x, h, 0.1, q * R * 0.11]], { b: B.voet, seg: 9, div: 1 }); b.add(new THREE.SphereGeometry(1, 16, 6, 0, TAU, 0, PI * 0.52), k ? 0xff9226 : 0xa6f23a, { b: B.voet, p: [x, h * 0.92, 0.1], s: [q * R * 0.42, q * R * 0.34, q * R * 0.42], g: 0.4 }); }
    // brede, veerkrachtige hoed met lamellen, stippen en een lichte rand
    const kap = opp([[0, H], [R * 0.38, H - D * 0.05], [R * 0.72, H - D * 0.24], [R * 0.95, H - D * 0.56], [R, H - D * 0.84]]); b.add(kap.geo(40, 12), c, { b: B.hoed, g: 0.3 });
    b.add(kap.plak(PI / 2 + 0.62, 0.40, (t) => { const x = Math.cos(t) * R * 0.17, y = Math.sin(t) * R * 0.055; return [x * 0.92 - y * 0.39, x * 0.39 + y * 0.92]; }, 0.014, 18), 0xffffff, { b: B.hoed, gl: 0.6, g: 0 });
    const onder = opp([[R * 0.98, H - D * 0.86], [R * 0.66, Y + D * 0.06], [r * 1.3, Y - D * 0.04], [0, Y - D * 0.04]]); b.add(onder.geo(40, 4), 0xffd9b0, { b: B.hoed, g: 0 });
    b.add(new THREE.TorusGeometry(R * 0.985, 0.07 * R, 10, 44), 0xfff04a, { b: B.hoed, p: [0, H - D * 0.85, 0], r: [PI / 2, 0, 0], gl: 0.9, g: 0 });
    for (const [h, v, q] of [[0.0, 0.62, 0.17], [0.78, 0.60, 0.13], [-0.78, 0.66, 0.13], [0.42, 0.34, 0.09], [1.25, 0.44, 0.10], [-1.25, 0.44, 0.10]]) b.add(kap.plak(PI / 2 + h, v, (t) => [Math.cos(t) * R * q, Math.sin(t) * R * q], 0.010, 20), 0xfff6d8, { b: B.hoed, gl: 0.4, g: 0 });
  });
  let v = 0, los = 9; const self = rigActor(new Rig(g, N), { start: 'rust', r: R, cy: H / 2, anim(n, dt, t, k, s) {
    if (s.druk > 0) { v = s.druk; los = 0; } else los += dt; const na = los * 1.0, d = s.druk > 0 ? s.druk : los < 1.2 ? -v * 0.62 * Math.exp(-na * 4.2) * Math.sin(na * 25) * (na < 0.03 ? na / 0.03 : 1) : 0, rust = Math.max(0, Math.sin(t * 3.4 + m)) ** 6;
    // de hoed deukt breed in en de lange steel buigt door: samen veren ze je terug
    const pl = clamp(d / D * 0.30, -0.18, 0.42), e = 0.025 * rust * (los > 1 ? 1 : 0); n.hoed.sy = 1 - pl + e; n.hoed.sx = n.hoed.sz = 1 + pl * 0.42 - e * 0.5; n.hoed.y = -(d - D * pl); const q = clamp((Y + n.hoed.y) / Y, 0.4, 1.3); n.steel.sy = q; n.steel.sx = 1 + (1 - q) * 3.2; n.steel.sz = 1; n.voet.rz = 0.012 * Math.sin(t * 1.3 + m) * (los > 1 ? 1 : 0);
  } }); self.druk = 0; return self;
}
export const HELPER_KINDS = ['boembes', 'raketslak', 'vuurvogel', 'pluis', 'worm', 'kikker', 'gulle', 'plak', 'doornstruik'];
export function createHelper(kind) {
  if (kind === 'pluis') return pluis();
  if (kind.startsWith('veer')) return veerPaddo(+kind[4]);
  if (HELP[kind]) return HELP[kind]();
  if (BLUB_KINDS.includes(kind)) { const b = createBlub(kind); b.r = 0.65; b.cy = 0.6; b.setAction('loop'); return b; }
  console.warn('createHelper: onbekend', kind); return HELP.boembes();
}
// ---- PLUIS: pluizenbol-fee; haar = paardenbloem, jurk van klokjesbloem ----
function pluis() {
  const Y = 0.85, N = { lijf: [null, 0, Y, 0], kop: ['lijf', 0, 1.02, 0], pluis: ['kop', 0, 1.35, 0], eL: ['kop', ...face(-0.15, 1.27, 0.27)], eR: ['kop', ...face(0.15, 1.27, 0.27)], pL: ['eL', ...face(-0.15, 1.27, 0.27)], pR: ['eR', ...face(0.15, 1.27, 0.27)], mond: ['kop', ...face(0, 1.09, 0.36)], aL: ['lijf', ...face(-0.16, 0.92, 0.05)], aR: ['lijf', ...face(0.16, 0.92, 0.05)], staf: ['aL', ...face(-0.52, 0.84, 0.2)], v1: ['lijf', -0.1, 0.95, 0.06], v2: ['lijf', -0.1, 0.95, -0.06], v3: ['lijf', -0.1, 0.8, 0.06], v4: ['lijf', -0.1, 0.8, -0.06], bL: ['lijf', 0, 0.5, 0.1], bR: ['lijf', 0, 0.5, -0.1] }, B = Rig.bones(N);
  const g = geoOf('pluis', (b) => {
    const skin = 0xffb896, dr = 0x9a4cff;
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, x = Math.cos(a), z = Math.sin(a); b.ell(i % 2 ? 0xd79aff : dr, [x * 0.19, 0.62, z * 0.19], [0.09, 0.27, 0.16], { b: B.lijf, r: [0, -a, 0.38], ro: 'YXZ', g: 0.7, gl: 0.12, seg: [10, 8] }); } b.ell(dr, [0, 0.86, 0], [0.17, 0.17, 0.16], { b: B.lijf, g: 0.7, gl: 0.1 });
    for (const z of [0.1, -0.1]) { const k = z > 0 ? B.bL : B.bR; b.tube(skin, [[0, 0.5, z, 0.05], [-0.03, 0.28, z, 0.045]], { b: k }); b.ell(0xffd84a, [0.02, 0.23, z], [0.1, 0.06, 0.06], { b: k, g: 0.8, gl: 0.15 }); }
    b.ell(skin, [0, 1.24, 0], [0.34, 0.31, 0.33], { b: B.kop, g: 0.5, j: 0.2 }); for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.15, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], pr: 0.62, iris: 0x5a1fa0 }); b.ell(0xff8fb0, face(s * 0.24, 1.13, 0.26), [0.06, 0.035, 0.03], { b: B.kop, r: [0, RY - s * 0.6, 0], gl: 0.3 }); const p = face(s * 0.36, 1.24, 0); b.add(new THREE.ConeGeometry(0.06, 0.24, 7), skin, { b: B.kop, p: [p[0], p[1] + 0.02, p[2]], r: [s * -1.0 * FR[2], 0, -s * 1.1 * FR[0]], g: 0.4 }); }
    { const m = N.mond.slice(1); b.ell(0x7a1f50, m, [0.075, 0.05, 0.03], { b: B.mond, r: [0, RY, 0] }); }
    // pluizenbol: steeltjes met zachte witte bolletjes
    b.ell(0xd6b0ff, [-0.06, 1.38, -0.05], [0.35, 0.27, 0.34], { b: B.pluis, g: 0.1, gl: 0.05 }); for (let i = 0; i < 44; i++) { const y = 1 - (i + 0.5) / 44 * 1.45, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, x = Math.cos(a) * r, z = Math.sin(a) * r; if (x * FD[0] + z * FD[2] > 0.35 && y < 0.42) continue; const q = 0.52; b.tube(0xe8c8ff, [[x * 0.25 - 0.05, 1.36 + y * 0.2, z * 0.25, 0.012], [x * q - 0.05, 1.38 + y * q, z * q, 0.01]], { b: B.pluis, seg: 3, div: 1, gl: 0.4 }); b.ell([0xf6e6ff, 0xffd0f0, 0xe6e0ff, 0xffffff][i % 4], [x * q - 0.05, 1.38 + y * q, z * q], 0.082, { b: B.pluis, gl: 0.12, g: 0, seg: [7, 5] }); }
    for (const s of [-1, 1]) { const a = N[s < 0 ? 'aL' : 'aR'], p = face(s * 0.44, 0.84, 0.18); b.tube(skin, [[a[1], a[2], a[3], 0.05], [p[0], p[1], p[2], 0.045]], { b: B[s < 0 ? 'aL' : 'aR'], div: 2 }); b.ell(skin, p, 0.065, { b: B[s < 0 ? 'aL' : 'aR'] }); }
    { const p = N.staf.slice(1); b.tube(0xfff0c0, [[p[0], p[1] - 0.12, p[2], 0.022], [p[0], p[1] + 0.42, p[2], 0.018]], { b: B.staf, div: 1, gl: 0.3 }); b.add(new THREE.OctahedronGeometry(0.12, 0), 0xffe86a, { b: B.staf, p: [p[0], p[1] + 0.52, p[2]], gl: 1.2 }); b.add(new THREE.OctahedronGeometry(0.1, 0), 0xffffff, { b: B.staf, p: [p[0], p[1] + 0.52, p[2]], r: [0.8, 0.4, 0.8], gl: 1.2 }); }
    // vleugels: vier blaadjes met lichte rand
    for (const [k, up, z] of [['v1', 1, 1], ['v2', 1, -1], ['v3', -1, 1], ['v4', -1, -1]]) { const p = N[k], L = up > 0 ? 0.62 : 0.42, a = up > 0 ? 2.35 : 3.75, cx = Math.cos(a) * L, cy = Math.sin(a) * L; b.ell(0x8ff4ff, [p[1] + cx * 0.75, p[2] + cy * 0.75, p[3] + z * 0.08], [L * 0.75, L * 0.36, 0.02], { b: B[k], r: [0, 0, a], gl: 0.45, g: 1, j: 0.9, seg: [16, 8] }); b.ell(0xffffff, [p[1] + cx * 0.8, p[2] + cy * 0.8, p[3] + z * 0.1], [L * 0.45, L * 0.16, 0.02], { b: B[k], r: [0, 0, a], gl: 0.6, seg: [12, 6] }); }
  });
  const prig = new Rig(g, N); prig.root.scale.setScalar(1.22); return rigActor(prig, { start: 'zweef', r: 1.0, cy: 1.05, anim(n, dt, t, k, s) {
    const f = Math.sin(t * 46), tv = s.action === 'toverij' ? Math.exp(-k * 2.2) : 0, b = Math.sin(t * 2.6); n.lijf.y = 0.10 * b; n.lijf.rz = -0.14 + 0.05 * Math.sin(t * 1.7) - TAU * (tv > 0 ? sst(0, 0.5, k) : 0); n.kop.rz = 0.10 * Math.sin(t * 2.1); n.v1.ry = 0.55 * f; n.v2.ry = -0.55 * f; n.v3.ry = 0.45 * f; n.v4.ry = -0.45 * f; n.v1.rz = 0.10 * f; n.v3.rz = -0.1 * f; n.aL.rz = -0.55 + 0.35 * Math.sin(t * 4) - 0.8 * tv; n.aR.rz = 0.35 + 0.15 * b; n.staf.rz = 0.5 * Math.sin(t * 4 - 0.6); n.bL.rz = 0.3 + 0.2 * Math.sin(t * 3); n.bR.rz = 0.3 - 0.2 * Math.sin(t * 3); n.pluis.sy = 1 + 0.03 * Math.sin(t * 5.2); n.eL.sy = n.eR.sy = fr(t / 2.9) > 0.95 ? 0.1 : 1; n.mond.sy = 1 + tv * 1.5;
  } });
}

// =====================================================================================================================
// VERRASSINGSEI
// =====================================================================================================================
export function createEi() {
  const Y = 0.98, N = { lijf: [null, 0, 0, 0], top: ['lijf', -0.55, 1.12, 0], b1: ['lijf', ...face(0, 0.7, 0.72)], b2: ['lijf', ...face(-0.3, 0.6, 0.66)], b3: ['lijf', ...face(0.3, 0.8, 0.66)], vL: ['lijf', -0.05, 1.05, 0.66], vR: ['lijf', -0.05, 1.05, -0.66], licht: ['lijf', 0, 1.0, 0] }, B = Rig.bones(N);
  const g = geoOf('ei', (b) => {
    const egg = (x, y, z) => [x * 0.72 * (1 - 0.16 * y), Y + y * 0.95, z * 0.72 * (1 - 0.16 * y)], C = [new THREE.Color(0xffd84a), new THREE.Color(0xff5fae), new THREE.Color(0x36dcd2)];
    const paint = (x, y, z) => { const a = Math.atan2(z, x), v = y - Y, zig = 0.09 * Math.asin(Math.sin(a * 6)); const e = (q, w) => 1 - sst(w - 0.018, w + 0.018, Math.abs(q)); let k = e(v - 0.02 + zig, 0.075); if (k > 0.01) return [C[0], k]; k = e(v - 0.34 + zig * 0.5, 0.05); if (k > 0.01) return [C[1], k]; k = e(v + 0.34 - zig * 0.5, 0.05); if (k > 0.01) return [C[2], k]; const d = Math.hypot(fr(a / TAU * 9 + 0.5) - 0.5, (Math.abs(v) - 0.6) * 2.2); k = 1 - sst(0.16, 0.26, d); return k > 0.01 ? [v > 0 ? C[2] : C[1], k] : null; };
    // onder- en bovenhelft met kartelrand
    for (const up of [0, 1]) { const q = new THREE.SphereGeometry(1, 90, 34, 0, TAU, up ? 0 : PI * 0.44, up ? PI * 0.47 : PI * 0.56), P = q.attributes.position; for (let i = 0; i < P.count; i++) { let y = P.getY(i); const a = Math.atan2(P.getZ(i), P.getX(i)); const z0 = 0.13 + 0.07 * Math.asin(Math.sin(a * 5 + 0.6)); if (up && y < z0 + 0.02) y = z0; if (!up && y > z0) y = z0; const r = Math.sqrt(1 - y * y), e = egg(Math.cos(a) * r, y, Math.sin(a) * r); P.setXYZ(i, ...e); } q.computeVertexNormals(); b.add(q, 0x7a4cff, { b: up ? B.top : B.lijf, g: 1, j: 0.25, gl: 0.08, paint }); }
    b.ell(0xfff6c0, [0, 1.0, 0], [0.5, 0.35, 0.5], { b: B.licht, gl: 1.4, g: 0 });
    const crack = (k, pts) => b.tube(0x1d0f38, pts.map(([u, y]) => { const v = y - Y, r = Math.sqrt(Math.max(0, 1 - (v / 0.95) ** 2)) * 0.72 * (1 - 0.16 * v / 0.95) + 0.012, a = FA - u / 0.72; return [Math.cos(a) * r, y, Math.sin(a) * r, 0.026]; }), { b: k, seg: 5, div: 1 });
    crack(B.b1, [[-0.1, 1.55], [0.06, 1.38], [-0.05, 1.22], [0.12, 1.05], [0, 0.9]]); crack(B.b2, [[-0.05, 1.22], [-0.24, 1.12], [-0.3, 0.92], [-0.46, 0.85], [-0.42, 0.66]]); crack(B.b3, [[0.12, 1.05], [0.3, 1.12], [0.36, 0.92], [0.52, 0.96], [0.56, 0.74]]);
    // bladvleugeltjes
    for (const s of [1, -1]) for (const [k, L, a] of [[0, 0.62, 0.55], [1, 0.52, 0.1], [2, 0.36, -0.35]]) b.ell([0x5cf09a, 0x36d6a0, 0x24b0a8][k], [-0.05 - 0.12 * k, 1.05 + Math.sin(a) * L * 0.7, s * (0.66 + Math.cos(a) * L * 0.75)], [0.15, 0.05, L * 0.75], { b: s > 0 ? B.vL : B.vR, r: [-s * a, 0, 0.3], gl: 0.3, g: 0.8, seg: [10, 8] });
  });
  const rig = new Rig(g, N); let sh = 0; const c = [0, 0, 0];
  const self = rigActor(rig, { start: 'zweef', r: 0.95, cy: 1.0, on(a, s) { if (a === 'tik') { s.crack = Math.min(3, s.crack + 1); sh = 1; } if (a === 'zweef') s.crack = 0; }, anim(n, dt, t, k, s) {
    sh = Math.max(0, sh - dt * 3.6); const f = Math.sin(t * 17), z = s.action === 'zweef' ? 1 : 0; n.lijf.y = z * 0.12 * Math.sin(t * 2.6); n.lijf.rz = z * 0.10 * Math.sin(t * 1.9) + sh * 0.28 * Math.sin(t * 46); n.lijf.sy = 1 - 0.14 * sh * Math.cos(k * 24) + 0.012 * Math.sin(t * 5); n.lijf.sx = n.lijf.sz = 1 + 0.09 * sh * Math.cos(k * 24);
    n.vL.rx = -0.75 * f * z + (1 - z) * 0.9; n.vR.rx = 0.75 * f * z - (1 - z) * 0.9; for (let i = 0; i < 3; i++) { c[i] = damp(c[i], (s.crack || 0) > i ? 1 : 0.001, 20, dt); const q = i === 0 ? n.b1 : i === 1 ? n.b2 : n.b3; q.sx = q.sy = q.sz = c[i]; }
    const o = s.action === 'open' ? back(clamp(k / 0.35, 0, 1)) : 0; n.top.rz = 1.7 * o; n.top.y = 0.15 * o; n.licht.sx = n.licht.sy = n.licht.sz = 0.7 + 0.75 * o + 0.06 * Math.sin(t * 12) * o; if (o) { n.lijf.sy *= 1 + 0.2 * Math.exp(-k * 6) * Math.sin(k * 26); }
  } }); self.crack = 0; return self;
}
// ---------------------------------------------------------------------------------------------------------------------
// await prewarm({ renderer, scene, camera, world, fx })   vóór de eerste ronde: bouwt en tekent alles één keer (32×32), zodat er tijdens
// de vlucht niets meer wordt opgebouwd of gecompileerd. De proefexemplaren blijven onzichtbaar bestaan (houden shaders en buffers vast).
// ---------------------------------------------------------------------------------------------------------------------
let _keep = null;
export async function prewarm({ renderer, scene, camera, world, fx, pause = true }) {
  if (_keep) return; _keep = new THREE.Group(); _keep.name = 'voorverwarmd'; scene.add(_keep); const wait = () => pause ? new Promise((r) => setTimeout(r, 0)) : null, x = camera.position.x, y = camera.position.y;
  await loadActors(); const L = [() => createKnalpaddo(), () => createSnuf(), () => createPip(), () => createEi(), ...[0, 1, 2].map((i) => () => createPortier(i)), ...['boembes', 'raketslak', 'vuurvogel', 'pluis', 'worm', 'kikker', 'wolk', 'hemelpijl', 'feestkever', 'bommer', 'spin', 'cocon', 'kanonkrab', 'schild'].map((k) => () => createHelper(k)), ...BLUB_KINDS.map((k) => () => createBlub(k))];
  for (const f of L) { const a = f(); a.root.position.set(x, y - 1, 0); a.root.traverse((m) => { m.frustumCulled = false; }); a.update(0.016, 0, { n: 3 }); _keep.add(a.root); await wait(); }
  const rt = new THREE.WebGLRenderTarget(32, 32), old = renderer.getRenderTarget(), un = world?.warm?.(true); fx?.warm?.(true);
  try { renderer.compile(scene, camera); renderer.setRenderTarget(rt); renderer.render(scene, camera); } finally { renderer.setRenderTarget(old); rt.dispose(); world?.warm?.(false); fx?.warm?.(false); _keep.visible = false; }
}
export const CREATORS = { createSnuf, createPip, createBlub, createBlubField, createPortier, createHelper, createKnalpaddo, createEi, loadActors };
