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
// createKatapult() (js/katapult.js)  .setPull(0..1, hoekRad)  .release()  .seat(out) = wereldpunt waar Snufs voeten staan, .axis = kantelhoek van het zitje (rad)
// createHelper(kind) boembes, raketslak, vuurvogel, pluis, bubbel, doornstruik, gulle, plak   .r = straal voor botsing, .cy = midden-hoogte
//    boembes: loop, tik, boem · raketslak: idle, vlieg · vuurvogel: vlieg, grijp, slag · pluis: zweef, toverij · bubbel: rol (opts.n = gevangen Blubs 0-3, opts.rider = true als Snuf erin zit: gezicht weg), plop
//    HANG = afstand voeten Snuf → voeten vuurvogel bij hangen; RIDE = zadel op de raketslak
// createEi()  acties: zweef, tik (elke keer een barst erbij), open   .crack 0..3
// ---------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { ST, V2D, F2D, reg, hullMat, regHull, setStyle, STIJLEN } from './stijl.js';
export { setStyle, STIJLEN };
import { onStyle } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, fr, hash, back, U, SHADE, FS_HEAD, builder, blobGeo, lathe, sph, tubeGeo, eye, Rig } from './artkit.js';
import { loadCharacterBase, createCharacter, lodReady } from './character.js';
import { vlees, bol, zet, druk, streep, vlekje, blad } from './tekenwerk.js';
import { createBlub, createBlubField, BLUB_KINDS, BLUB_COLORS, opp } from './blubs.js';
import { VEREN } from './physics.js';
import { slag, FPS, TEK, platLos, slangen } from './p2.js';
import { LEDEN, kleedVel, kleedWeg } from './p2_held.js';
import { kleedOpties, kleedRig } from './kleding3d.js';
import { createKatapult, createTuin } from './katapult.js'; export { createKatapult, createTuin };
import './p2_alles.js';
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
  sleur(o, k, t) { const f = Math.sin(t * 21), g = Math.cos(t * 17); gL(o, -0.10, 2.02, 0.22, 0, 0, 0.1); gR(o, 0.74 + 0.10 * f, 0.86 + 0.26 * g, -0.10, 0.4, 0, -1.0); sL(o, -0.10, -0.06 + 0.10 * f, 0.22 + 0.16 * g, 0.5 * f); sR(o, 0.12, -0.02 - 0.10 * f, -0.26 - 0.16 * g, 0.7); o[I.tilt] = 0.06 * f; o[I.lz] = 0.10 * g; o[I.hrx] = 0.18; o[I.mo] = 0.95; o[I.eye] = 1.12; o[I.brow] = 0.02; o[I.yaw] = 0.9; o[I.sq] = 1.10; },      // één hand vast, de rest wappert erachteraan
  mep(o, k, t) { POSES.slak(o, k, t); const e = k < 0.05 ? k / 0.05 : Math.exp(-(k - 0.05) * 9); gL(o, -0.62 - 0.22 * e, 1.55 - 1.25 * e, 0.40, -0.6 - 0.6 * e, 0, 0.1); o[I.udy] = -0.06 - 0.05 * e; o[I.mo] = 0.7; },
  slak(o, k, t) { const f = Math.sin(t * 16); gL(o, -0.30, 0.62, 0.46, -1.2, 0, 0.1); gR(o, 0.86, 1.46 + 0.06 * f, 0.10, 0, 0, -0.9); sL(o, -0.10, 0.05, 0.26, -0.4); sR(o, 0.10, 0.05, -0.10, 0.3); o[I.lx] = 0.26; o[I.udy] = -0.06 + 0.015 * f; o[I.hrx] = -0.32; o[I.mo] = 0.5; o[I.eye] = 0.85; o[I.brow] = -0.025; o[I.yaw] = 0.95; o[I.tilt] = -0.16; },
  bubbel(o, k, t) { const f = Math.sin(t * 24), g = Math.cos(t * 24); gL(o, -0.40, 0.72 + 0.06 * g, 0.12 - 0.34 * f, -1.0, 0, 0.2); gR(o, 0.40, 0.72 - 0.06 * g, 0.12 + 0.34 * f, -1.0, 0, -0.2); sL(o, 0, 0.20 * Math.max(0, g), 0.30 * f, -0.7 * f); sR(o, 0, 0.20 * Math.max(0, -g), -0.30 * f, 0.7 * f); o[I.lx] = 0.2; o[I.hrx] = -0.2; o[I.mo] = 0.1; o[I.eye] = 0.85; o[I.brow] = -0.025; o[I.yaw] = 0.98; o[I.udy] = 0.05 * Math.abs(f); },   // sprint op de plaats
  ren(o, k, t) {   // doodop sjokken: benen slepen, armen slap, hoofd naar voren, tong uit de mond
    const f = Math.sin(t * 9.5), g = Math.cos(t * 9.5), b = Math.abs(f); gL(o, -0.34, 0.44 + 0.03 * g, 0.16 - 0.26 * f, -0.3, 0, 0.2); gR(o, 0.34, 0.44 - 0.03 * g, 0.16 + 0.26 * f, -0.3, 0, -0.2); sL(o, -0.04, 0.13 * Math.max(0, g), 0.30 * f, -0.45 * f); sR(o, 0.04, 0.13 * Math.max(0, -g), -0.30 * f, 0.45 * f); o[I.lx] = 0.34; o[I.udy] = -0.07 + 0.05 * b; o[I.hrx] = 0.02 + 0.07 * g; o[I.hrz] = 0.05 * f; o[I.mo] = 0.75; o[I.eye] = 0.6; o[I.brow] = 0.02; o[I.yaw] = 0.95; o[I.sq] = 0.97 + 0.03 * b; o[I.tilt] = -0.12;
  },
  moe(o, k, t) {   // op één knie, vuist op de grond, zwaar ademen
    const b = Math.sin(t * 8), w = sst(0, 0.12, k); gL(o, -0.26, 0.14, 0.42, -0.2, 0, 0); gR(o, 0.30, 0.46, 0.30, -0.9, 0, -0.2); o[I.udy] = -0.17 * w; sL(o, -0.10, 0, 0.20); sR(o, 0.10, 0.0, -0.30, 0.8); o[I.lx] = 0.34 + 0.03 * b; o[I.hrx] = 0.06 + 0.05 * b; o[I.mo] = 0.5 + 0.4 * b; o[I.eye] = 0.55; o[I.brow] = -0.01; o[I.sq] = 1 + 0.022 * b; o[I.yaw] = 0.75;
  },
  geprikt(o, k, t) {   // zit vast op de stekels: benen wijd vooruit, armen maaien, ogen als schoteltjes
    const f = Math.sin(t * 31), g = Math.cos(t * 27); gL(o, -0.80, 1.34 + 0.20 * f, 0.10 + 0.12 * g, 0, 0, 0.9); gR(o, 0.80, 1.34 - 0.20 * g, 0.10 + 0.12 * f, 0, 0, -0.9); sL(o, -0.24, 0.42 + 0.08 * g, 0.52, -1.0); sR(o, 0.24, 0.42 - 0.08 * g, 0.52, -1.0); o[I.lx] = -0.10; o[I.hrx] = -0.12 + 0.06 * f; o[I.hrz] = 0.10 * g; o[I.mo] = 1; o[I.eye] = 1.22; o[I.brow] = 0.03; o[I.yaw] = 0.9; o[I.sq] = 1 + 0.03 * f;
  },
  bal(o, k, t, c) {   // opgerold: knieën tegen de borst, armen eromheen, kin op de borst; de hele bal rolt om zijn midden
    gL(o, -0.40, 0.62, 0.52, -1.1, 0, 0.7); gR(o, 0.40, 0.62, 0.52, -1.1, 0, -0.7); sL(o, -0.02, 0.46, 0.34, -0.5); sR(o, 0.02, 0.46, 0.30, -0.5); o[I.lx] = 0.42; o[I.udy] = -0.16; o[I.hrx] = 0.42; o[I.sq] = 0.86; o[I.eye] = 0.7; o[I.brow] = -0.02; o[I.mo] = -0.2; o[I.yaw] = 0.95; o[I.tilt] = c.rol || 0;
  },
  pannenkoek(o, k, t) {   // van opzij tegen de muur geplakt: armen omhoog, handen en zolen ertegenaan, gezicht scheef naar de kijker
    const f = Math.sin(t * 15) * 0.02; gL(o, -0.40, 1.98 + f, 0.66, -1.5, 0, 0.1); gR(o, 0.52, 1.22 - f, 0.72, -1.5, 0, -0.2); sL(o, -0.16, 0.12, 0.50, -1.35); sR(o, 0.26, -0.16, 0.44, -1.2); o[I.lx] = -0.10; o[I.hrx] = -0.20; o[I.hry] = -0.42; o[I.hrz] = 0.16; o[I.mo] = 1; o[I.eye] = 1.22; o[I.brow] = 0.04; o[I.yaw] = 1.12; o[I.sq] = 1;
  },
  opbuik(o, k, t) {   // languit op zijn buik, armen vooruit, kin op de grond (het spel legt hem plat)
    const b = Math.sin(t * 6) * 0.02; gL(o, -0.52, 1.72, 0.30, 0, 0, 0.3); gR(o, 0.62, 1.50, 0.42, 0, 0, -0.4); sL(o, -0.20, 0.02, -0.10, 0.9); sR(o, 0.24, 0.10, -0.04, 0.8); o[I.hrx] = -0.55; o[I.hry] = -0.30; o[I.mo] = 0.7; o[I.eye] = 0.62; o[I.brow] = 0.03; o[I.yaw] = 1.05; o[I.sq] = 1 + b;
  },
  juich(o, k, t) { const h = Math.max(0, Math.sin(t * 10)); gL(o, -0.72, 1.62 + 0.20 * h, 0.22, 0, 0, 0.2); gR(o, 0.40, 0.70, 0.30, -1.1, 0, -0.3); o[I.udy] = 0.14 * h; sL(o, -0.12, 0.1 * h, 0.04); sR(o, 0.12, 0.1 * h, 0.04); o[I.sq] = 0.95 + 0.08 * h; o[I.mo] = 0.9; o[I.hrx] = -0.22; o[I.eye] = 0.95; o[I.brow] = -0.012; o[I.yaw] = 0.55; },   // vuist in de lucht
};
export const SNUF_ACTIONS = Object.keys(POSES);
const FAST = { pannenkoek: 90, opbuik: 40, duik: 75, inslag: 90, stuiter: 60, vlieg: 34, gespannen: 40 };
function makeHero(opt, scale, kl = null) {
  const ch = createCharacter({ lod: true, scale, ...opt, ...kleedOpties(kl) }); ch.setLodForce(true);
  const root = new THREE.Group(), dirG = new THREE.Group(), strG = new THREE.Group(), tilt = new THREE.Group(), inner = new THREE.Group(), C = 0.9 * scale;
  root.name = opt.name; root.add(dirG); dirG.add(strG); strG.add(tilt); tilt.add(inner); inner.add(ch.root); dirG.position.y = C; inner.position.y = -C;
  const cur = new Float32Array(NP), tgt = new Float32Array(NP), ctx = { vx: 0, vy: 0, pull: 0, speed: 0 };
  const pose = { w: 1, gL: new Float32Array(6), gR: new Float32Array(6), sL: new Float32Array(6), sR: new Float32Array(6), lx: 0, lz: 0, tw: 0, udy: 0, hrx: 0, hry: 0, hrz: 0, mo: 0, eye: 1, eyeS: 1, brow: 0, sy: 0 }, arg = { grounded: true, speed: 0, pose };
  let action = 'klaar', k = 0, spr = 0, sprV = 0, first = true;
  // stijl 5: platte trekpop. Elk deel volgt het bijbehorende botje van het model; het vlak van de tekening is het vlak waar hij in kijkt
  let pop = null, LD = null, sl = null; const PN = Object.keys(ch.delen), PB = Object.fromEntries(PN.map((n, i) => [n, i])), PM = PN.map(() => new THREE.Matrix4()), pFl = { value: new THREE.Color(0, 0, 0) }, YR = 0.95, inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), wie = opt.name.toLowerCase(), soort = kleedVel(wie, kl), kr = kleedRig(kl, wie === 'pip' ? '#6a48e8' : '#8a4a22'), PV = PN.map((n) => { const p = ch.delen[n].userData.pivot; return [p.x * Math.cos(YR) + p.z * Math.sin(YR), p.y]; });
  const uitS = onStyle((s) => { if (s === 5 && !pop && TEK[soort]) { pop = platLos(soort, PB, PM, pFl); root.add(pop); LD = LEDEN(soort, kl); sl = [0, 1].map((v) => { const q = LD.filter((l) => l[8] === v), s = slangen(q.map((l) => ({ kleur: l[6], dik: l[7] * scale }))); s.L = q; s.mesh.renderOrder = v ? 3.1 : 2.9; pop.add(s.mesh); return s; }); } if (pop) { pop.visible = s === 5; inner.visible = s !== 5; } });
  if (kr) { inner.add(kr.root); const volg = () => kr.volg(ch.delen); kr.mesh.onBeforeRender = kr.hull.onBeforeRender = volg; kr.mesh.frustumCulled = false; }
  const popStand = () => { root.updateWorldMatrix(true, false); dirG.updateWorldMatrix(false, true); inv.copy(root.matrixWorld).invert(); const y = cur[I.yaw], ax = Math.cos(y), az = Math.sin(y); PN.forEach((n, i) => { rel.multiplyMatrices(inv, ch.delen[n].matrixWorld); const e = rel.elements, Y = e[4], Y2 = e[5], los = i > 6, X = los ? Y2 : e[0] * ax + e[8] * az, X2 = los ? -Y : e[1] * ax + e[9] * az, [px, py] = PV[i]; PM[i].set(X, Y, 0, e[12] - X * px - Y * py, X2, Y2, 0, e[13] - X2 * px - Y2 * py, 0, 0, 1, 0, 0, 0, 0, 1); }); for (const [n, x, y] of [['gloveL', -0.15, 0.67], ['gloveR', 0.18, 0.68]]) { const i = PB[n], T = PM[PB.torso].elements, M = PM[i].elements, [px, py] = PV[i], sx = T[0] * x + T[4] * y + T[12], sy = T[1] * x + T[5] * y + T[13], gx = M[0] * px + M[4] * py + M[12], gy = M[1] * px + M[5] * py + M[13], d = Math.hypot(gx - sx, gy - sy), w = clamp((d - 0.55) / 0.3, 0, 1); if (w > 0) { const S = Math.hypot(M[4], M[5]), a0 = Math.atan2(M[5], M[4]), a1 = Math.atan2(sy - gy, sx - gx), a = a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * w, Y = Math.cos(a) * S, Y2 = Math.sin(a) * S; PM[i].set(Y2, Y, 0, gx - Y2 * px - Y * py, -Y, Y2, 0, gy + Y * px - Y2 * py, 0, 0, 1, 0, 0, 0, 0, 1); } }   // gestrekte arm: de hand wijst van de schouder af
    const pt = (n, x, y) => { const e = PM[PB[n]].elements; return [e[0] * x + e[4] * y + e[12], e[1] * x + e[5] * y + e[13]]; }; for (const s of sl) s.L.forEach((l, i) => { const a = pt(l[0], l[1], l[2]), b = pt(l[3], l[4], l[5]), d = Math.hypot(b[0] - a[0], b[1] - a[1]); s.zet(i, ...a, ...b, l[3][0] === 'g' ? 0.34 * clamp(1.25 - d, 0.12, 1) : -0.12); }); };
  const self = {
    root, ch, scale, center: CENTER, get action() { return action; }, get time() { return k; },
    setAction(n, extra) { if (!POSES[n]) n = 'vlieg'; if (n === action && n !== 'stuiter' && n !== 'inslag') return; if (action === 'stuiter' || n === 'stuiter' || action === 'bal') cur[I.tilt] = cur[I.tilt] % TAU; if (cur[I.tilt] < -PI * 1.2) cur[I.tilt] += TAU; action = n; k = 0; if (n === 'moe') sprV -= 6; if (n === 'duik') sprV += 9; if (n === 'vlieg' && extra?.launch) sprV += 16; },
    bump(v) { sprV += v; }, flash: (v) => { kr?.flash(v); ch.setFlash(v); pFl.value.setRGB(v > 0.02 ? 1 : 0, 0.95 * v, 0.9 * v); },
    voor(v) { if (!pop || self.v5 === v) return; self.v5 = v; const o = v ? 0.6 : 0; pop.renderOrder = 3 + o; sl[0].mesh.renderOrder = 2.9 + o; sl[1].mesh.renderOrder = 3.1 + o; },      // plat: rijdt hij ergens op, dan hoort zijn been vóór het zadel
    anchor(n, out) { return ch.getAnchor(n, out); },
    update(dt, t, o) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; self.step(h, t - q, o); } while (q > 1e-4); },
    step(dt, t, o) {
      k += dt; if (o) { if (o.vx !== undefined) ctx.vx = o.vx; if (o.vy !== undefined) ctx.vy = o.vy; if (o.pull !== undefined) ctx.pull = o.pull; ctx.rol = o.rol || 0; } ctx.speed = Math.hypot(ctx.vx, ctx.vy);
      if (action === 'stuiter' && k > 0.31) { cur[I.tilt] += TAU; action = 'vlieg'; }
      tgt.fill(0); tgt[I.eye] = tgt[I.eyeS] = tgt[I.nose] = tgt[I.sq] = 1; POSES[action](tgt, k, t, ctx);
      const r = first ? 1 : 1 - Math.exp(-(FAST[action] || 28) * dt); first = false; for (let i = 0; i < NP; i++) cur[i] += (tgt[i] - cur[i]) * r;
      if (action === 'pannenkoek' || action === 'opbuik') cur[I.tilt] = 0; if (action === 'inslag' || action === 'stuiter') cur[I.sq] = tgt[I.sq]; if (action === 'stuiter' || action === 'bal') cur[I.tilt] = tgt[I.tilt];
      for (let i = 0; i < 6; i++) { pose.gL[i] = cur[i]; pose.gR[i] = cur[6 + i]; pose.sL[i] = cur[12 + i]; pose.sR[i] = cur[18 + i]; }
      pose.lx = cur[I.lx]; pose.lz = cur[I.lz]; pose.udy = cur[I.udy]; pose.hrx = cur[I.hrx]; pose.hry = cur[I.hry]; pose.hrz = cur[I.hrz]; pose.mo = cur[I.mo]; pose.eye = cur[I.eye]; pose.eyeS = cur[I.eyeS]; pose.brow = cur[I.brow];
      pose.boot = cur[I.boot];
      sprV += (-spr * 900 - sprV * 38) * dt; spr = clamp(spr + sprV * dt, -0.45, 0.6);
      // rek langs de vliegrichting (in de lucht) of recht omhoog (op de grond)
      const air = action === 'vlieg' || action === 'duik', a = action === 'duik' ? -PI / 2 + 0.2 : air && ctx.speed > 3 ? Math.atan2(ctx.vy, ctx.vx) : PI / 2, s = clamp((air ? (action === 'duik' ? 1.20 : 1) + (cur[I.sq] - 1) : cur[I.sq]) + spr, 0.3, 1.8), q = 1 / Math.sqrt(s);
      dirG.rotation.z = a; strG.scale.set(s, Math.min(q, 1.7), Math.min(q, 1.7)); tilt.rotation.z = -a + cur[I.tilt];
      dirG.position.y = C * (air || action === 'stuiter' || action === 'bal' || action === 'vuurvogelhang' || action === 'sleur' || action === 'bubbel' ? CENTER / C : s);   // op de grond: voeten blijven staan
      if (ST.n) { const sm = ch.smeer, sp2 = ctx.speed; let x = 0, y = 0; if (action === 'duik') y = k < 0.03 ? 0.8 : 1.7; else if (action === 'inslag' && k < 0.05) y = 0.6; else if ((action === 'vlieg' || action === 'stuiter') && sp2 > 26) { const q = clamp((sp2 - 40) / 60, 0, 1) * 0.35 + (k < 0.08 ? 1.3 : 0); x = -ctx.vx / sp2 * q; y = -ctx.vy / sp2 * q; } sm.set(x, y); }   // smear: één kant van de tekening wordt uitgetrokken
      inner.children[0].rotation.y = cur[I.yaw]; ch.update(dt, arg); if (pop && pop.visible && slag(self, dt)) popStand();
    },
    dispose() { uitS(); root.parent?.remove(root); kr?.dispose(); if (pop) pop.material.dispose(); kleedWeg(soort); ch.dispose(); },
  };
  self.update(0.016, 0, null); return self;
}
export function createSnuf(kleren = null) { return makeHero({ name: 'Snuf', nose: 1.12 }, 1.22, kleren); }
export function createPip(kleren = null) { return makeHero({ name: 'Pip', hoodie: 0xffb52e, scarf: 0x37d8ff, hair: 0x7a5cff, nose: 0.75 }, 0.98, kleren); }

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
  if (!_pg[i]) { const b = builder(); D.build(b, B, N); _pg[i] = b.build(); _pg[i].userData.soort = 'portier' + i; }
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
// =====================================================================================================================
// HULPJES
// =====================================================================================================================
const _hg = new Map(); const geoOf = (k, f) => { if (!_hg.has(k)) { const b = builder(); f(b); _hg.set(k, b.build()); _hg.get(k).userData.soort = k; } return _hg.get(k); };
function rigActor(rig, o) {
  strak(rig);
  const root = wrap(rig, false); let k = 0; const self = { root, rig, action: o.start, r: o.r, cy: o.cy, setAction(a) { if (a === self.action && a !== 'tik') return; self.action = a; k = 0; o.on?.(a, self); }, update(dt, t, q) { dt = Math.min(dt, 0.5); k += dt; if (!slag(self, dt) && k > dt) return; rig.rest(); o.anim(rig.n, ST.n === 5 ? Math.max(dt, 1 / FPS) : dt, t, k, self, q || NONE); rig.apply(); }, dispose() { root.parent?.remove(root); rig.dispose(); } };
  self.update(0.016, 0); return self;
}
const NONE = {};
// wielweb: spaken, doorhangende vangdraden, lange ankerdraden naar buiten beeld en een paar dauwdruppels (platte linten, zonder inktrand)
const WEB_F = 2.7; let _wg = null, _wk = null, _wm = null; const webMat = () => _wm || (_wm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false }));
function webGeo(stuk) {      // stuk: met een groot gat in het midden
  if (stuk ? _wk : _wg) return stuk ? _wk : _wg; const P = [], C = [], D = new THREE.Color(0xf4f0ff), Z = new THREE.Color(0xb9a8ec), W = new THREE.Color(0xffffff);
  const tri = (a, b, c, k) => { P.push(...a, 0, ...b, 0, ...c, 0); for (let i = 0; i < 3; i++) C.push(k.r, k.g, k.b); };
  const lint = (x0, y0, x1, y1, w, k) => { if (stuk) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(mx, my), L = Math.hypot(x1 - x0, y1 - y0); if (L > 1) { const R1 = Math.hypot(x1, y1), t = 1.35 / R1; x0 = x1 * t; y0 = y1 * t; if (t >= 1) return; } else if (r < 1.30 + 0.35 * hash(Math.round(Math.atan2(my, mx) * 5) + 9)) return; } x0 *= WEB_F; y0 *= WEB_F; x1 *= WEB_F; y1 *= WEB_F; w *= 1.5; const L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L * w / 2, ny = (x1 - x0) / L * w / 2, a = [x0 + nx, y0 + ny], b = [x0 - nx, y0 - ny], c = [x1 + nx, y1 + ny], d = [x1 - nx, y1 - ny]; tri(a, b, c, k); tri(c, b, d, k); };
  const lint2 = (...a) => { const s = stuk; stuk = false; lint(...a); stuk = s; };
  const n = 21, A = [], R = []; for (let i = 0; i < n; i++) { A.push(-PI / 2 + i / n * TAU + (i ? 0.16 * (hash(i * 3 + 1) - 0.5) : 0)); R.push(2.35 + 0.5 * hash(i * 7 + 2)); }
  const pt = (i, r) => { const k = ((i % n) + n) % n; return [Math.cos(A[k]) * r, Math.sin(A[k]) * r]; };
  if (stuk) for (let i = 0; i < n; i++) if (i % 2) { const a = pt(i, 1.36), o = 0.35 + 0.5 * hash(i + 3); lint2(a[0], a[1], a[0] * 0.9, a[1] - o, 0.045, D); }      // losse eindjes hangen naar beneden
  for (let i = 0; i < n; i++) { const up = Math.sin(A[i]), ver = i === 0 ? 1.2 : i === 6 || i === 9 || i === 12 || i === 15 ? 24 : R[i] + 0.12; lint(0, 0, ...pt(i, ver), 0.05, D); }
  for (let q = 0; q < 16; q++) for (let i = 0; i < n; i++) { const f = q < 2 ? 0.07 + q * 0.05 : 0.20 + (q - 2) * 0.0605, r0 = f * R[i], r1 = f * R[(i + 1) % n]; if (q > 2 && hash(q * 31 + i * 5) < 0.05) continue;
    const a = pt(i, r0), c = pt(i + 1, r1), m = [(a[0] + c[0]) / 2 * 0.90, (a[1] + c[1]) / 2 * 0.90]; let v = a; for (let u = 1; u <= 4; u++) { const t = u / 4, z = [(1 - t) * (1 - t) * a[0] + 2 * t * (1 - t) * m[0] + t * t * c[0], (1 - t) * (1 - t) * a[1] + 2 * t * (1 - t) * m[1] + t * t * c[1]]; lint(...v, ...z, 0.036, q % 2 ? Z : D); v = z; }
    if (q > 2 && hash(q * 17 + i * 11) < 0.20) { const o = 0.09 + 0.06 * hash(q + i), x = (a[0] + c[0]) / 2 * 0.95 * WEB_F, y = (a[1] + c[1]) / 2 * 0.95 * WEB_F - o * 0.4; for (let u = 0; u < 7; u++) tri([x, y], [x + Math.cos(u / 7 * TAU) * o, y + Math.sin(u / 7 * TAU) * o], [x + Math.cos((u + 1) / 7 * TAU) * o, y + Math.sin((u + 1) / 7 * TAU) * o], W); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return stuk ? (_wk = g) : (_wg = g);
}
// draad van 1 lang (wordt uitgerekt) met onderaan een knoop spinrag met een paar losse eindjes en dauwdruppels
function draadGeo() { if (_dr) return _dr; const vlak = (L) => { const P = [], C = []; for (const [p, k] of L) { const c = new THREE.Color(k); for (let i = 1; i < p.length - 1; i++) for (const v of [p[0], p[i], p[i + 1]]) { P.push(v[0], v[1], v[2] || 0); C.push(c.r, c.g, c.b); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; };
  const bar = (x, w, z) => [[x - w, 0, z], [x - w, -1, z], [x + w, -1, z], [x + w, 0, z]], rond = (x, y, rx, ry, z, s = 0) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * TAU, r = 1 + 0.07 * Math.sin(a * 5 + s); return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, z]; }), haal = (x0, y0, x1, y1, w, z) => { const L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L * w, ny = (x1 - x0) / L * w; return [[x0 - nx, y0 - ny, z], [x1, y1, z], [x0 + nx, y0 + ny, z]]; };
  const I = 0x1d1240, W = 0xffffff, L = 0xc9bcf2; _dr = vlak([[bar(0, 0.085, 0), I], [bar(0, 0.045, 0.02), W]]);
  _kn = vlak([[haal(-0.10, -0.25, -0.42, -0.80, 0.09, 0), I], [haal(0.10, -0.25, 0.34, -0.92, 0.09, 0), I], [haal(-0.10, -0.25, -0.38, -0.72, 0.045, 0.02), W], [haal(0.10, -0.25, 0.31, -0.84, 0.045, 0.02), W], [rond(0, 0, 0.36, 0.44, 0.03), I], [rond(0, 0, 0.29, 0.37, 0.05), W], [rond(0.08, -0.09, 0.19, 0.25, 0.06, 2), L], [rond(-0.02, 0.03, 0.17, 0.24, 0.07, 1), W], ...[0.16, 0, -0.16].map((y, i) => [[[-0.24, y - 0.04, 0.08], [0.02, y - 0.10 + 0.02 * i, 0.08], [0.24, y + 0.02, 0.08], [0.02, y - 0.055, 0.08]], 0x8f7fd6])]); return _dr; }
let _dr = null, _kn = null;
const strak = (rig) => { rig.mat.defines.STRAK = 1; rig.mat.needsUpdate = true; return rig; };      // hulpjes: schaduw met één strakke rand; de andere figuren houden hun stippelrand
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
  raketslak() {   // slak met een raketschelp: een opgerolde rood-gele hoorn met koperen straalpijp, vinnen, zadelriem en een wapperende sjaal
    const N = { lijf: [null, 0, 0, 0], romp: ['lijf', 0, 0, 0], kop: ['romp', 0.80, 0.40, 0], oL: ['kop', 1.14, 1.42, 0.18], oR: ['kop', 1.20, 1.42, -0.12], pL: ['oL', 1.30, 2.02, 0.30], pR: ['oR', 1.52, 1.94, -0.12], schelp: ['lijf', -0.2, 0.42, 0], vlam: ['schelp', -1.50, 0.90, 0], sjaal: ['kop', 0.80, 0.86, 0.34], punt: ['sjaal', 0.28, 0.94, 0.46], sjaalB: ['kop', 0.80, 0.82, 0.30], mond: ['kop', 1.42, 1.12, 0.30], staart: ['romp', -0.95, 0.14, 0] }, B = Rig.bones(N);
    const g = geoH('raketslak', (b) => {
      const c = 0x25e6d2, d = 0x1f8a80, RO = 0xff4b4b, GE = 0xffcf2e, KO = 0xc89060;
      // voet: platte zool met golvende zoom, loopt taps uit in een staartje
      const zoom = (u, h) => 1 + 0.07 * Math.sin(u * 34 + 1) * Math.max(0, Math.sin(h)) ** 2;
      b.add(loftH([[-0.80, 0.16, 0, 0.15, 0.30], [-0.35, 0.20, 0, 0.19, 0.44], [0.25, 0.23, 0, 0.22, 0.46], [0.72, 0.32, 0, 0.31, 0.40], [1.00, 0.36, 0, 0.27, 0.31]], { seg: 16, div: 2, kap: [0.8, 1] }), c, { b: B.romp, g: 0.8 }); b.add(loftH([[-0.62, 0.17, 0, 0.15, 0.33], [-1.05, 0.13, 0, 0.12, 0.22], [-1.45, 0.11, 0, 0.07, 0.12], [-1.78, 0.17, 0, 0.025, 0.03]], { seg: 14, div: 2 }), c, { b: B.staart, g: 0.6 });
      b.add(loftH([[-0.85, 0.05, 0, 0.05, 0.32], [-0.3, 0.05, 0, 0.055, 0.54], [0.35, 0.05, 0, 0.06, 0.57], [0.95, 0.06, 0, 0.06, 0.46], [1.28, 0.10, 0, 0.045, 0.20]], { seg: 14, div: 5, f: zoom }), d, { b: B.romp, g: 0 });
      // hals en kop in één doorlopende lijn
      b.add(loftH([[0.86, 0.40, 0, 0.32, 0.38], [0.98, 0.70, 0, 0.27, 0.32], [1.04, 0.98, 0, 0.25, 0.30], [1.08, 1.20, 0, 0.29, 0.34], [1.18, 1.36, 0.0, 0.25, 0.29]], { seg: 16, div: 3, kap: [1, 0.8] }), c, { b: B.kop, g: 0.8 }); b.add(loftH([[0.98, 1.27, 0, 0.27, 0.32], [1.22, 1.25, 0.03, 0.29, 0.34], [1.46, 1.19, 0.08, 0.235, 0.27], [1.62, 1.17, 0.11, 0.17, 0.19]], { seg: 16, div: 2, kap: [0.8, 0.95] }), c, { b: B.kop, g: 0.8 });
      for (const [x, y, z, q] of [[0.96, 0.52, 0.36, 0.085], [1.13, 0.60, 0.30, 0.055], [0.30, 0.36, 0.44, 0.07], [0.06, 0.32, 0.45, 0.045]]) b.ell(0x2fa9c4, [x, y, z], [q, q * 0.8, 0.03], { ...LOS, b: x > 0.5 ? B.kop : B.romp, r: [-0.2, x > 0.5 ? 0.35 : 0, 0], seg: [10, 5], gl: 0 });
      b.add(loftH([[1.22, 1.20, 0.46, 0.014], [1.33, 1.10, 0.46, 0.028], [1.50, 1.075, 0.42, 0.032], [1.67, 1.17, 0.36, 0.014]], { seg: 6, div: 3 }), 0x1a0b38, { ...LOS, b: B.mond, gl: 0 }); b.ell(0xff5cae, [1.17, 1.27, 0.40], [0.085, 0.060, 0.03], { ...LOS, b: B.kop, r: [0, 0.25, 0], gl: 0.4, seg: [12, 6] }); for (const x of [1.63, 1.71]) b.ell(0x1a0b38, [x, 1.30, 0.38], [0.014, 0.026, 0.014], { ...LOS, b: B.kop, gl: 0, seg: [6, 4] });
      // oogstelen met een koperen vliegbril
      for (const [o, p, z, dx, R] of [['oR', 'pR', -0.12, 0.30, 0.185], ['oL', 'pL', 0.18, 0.12, 0.225]]) { const [, x, y] = N[o], ex = x + dx, ey = N[p][2] - 0.02, ez = N[p][3], D = [0.62, 0.02, 0.78]; b.add(loftH([[x, y - 0.06, z * 0.8, 0.125], [x + dx * 0.25, y + 0.20, z * 1.0, 0.078], [ex - 0.05, ey - 0.16, ez - 0.02, 0.085], [ex - 0.02, ey, ez - 0.03, 0.15]], { seg: 11, div: 2 }), c, { b: B[o], g: 0.7 });
        oog(b, { p: [ex, ey, ez], r: R, dir: D, bw: B[o], bp: B[p], huid: c, lid: o === 'oL' ? 0.22 : 0.10, scheef: 0.18, pr: 0.48, kijk: [0.16, 0] }); const tr = new THREE.TorusGeometry(R * 1.10, 0.050, 7, 22); tr.rotateY(Math.atan2(D[0], D[2])); b.add(tr, KO, { b: B[o], p: [ex + 0.02, ey, ez + 0.035], g: 1 }); for (const q of [-1, 1]) b.ell(0x8a4a28, [ex + q * R * 1.02 * D[2], ey + 0.02, ez - q * R * 1.02 * D[0]], [0.045, 0.075, 0.06], { b: B[o], g: 0, seg: [8, 6] }); }
      // schelp: twee strengen die om elkaar heen tot een hoorn opgerold zijn
      const as = new THREE.CatmullRomCurve3([[-1.10, 0.92, 0], [-0.70, 0.967, 0], [-0.28, 1.017, 0], [0.10, 1.062, 0], [0.42, 1.10, 0]].map((v) => new THREE.Vector3(...v))), dikte = [0.34, 0.52, 0.575, 0.47, 0.25], wR = (u) => { const k = u * 4, i = Math.min(3, Math.floor(k)); return lerp(dikte[i], dikte[i + 1], (1 - Math.cos((k - i) * PI)) / 2); }, WN = 2.6;
      for (const st of [0, 1]) { const P = [], n = 28; for (let i = 0; i <= n; i++) { const u = i / n, a = u * WN * TAU + st * PI + 0.6, C = as.getPointAt(u), T = as.getTangentAt(u), r = wR(u), br = lerp(0.23, 0.155, u); P.push([C.x - T.y * Math.cos(a) * r * 0.60, C.y + T.x * Math.cos(a) * r * 0.60, Math.sin(a) * r * 0.60, r * 0.46, br]); } b.add(loftH(P, { seg: 8, div: 1, ref: [1, 0.25, 0], kap: [0.4, 0.6] }), st ? GE : RO, { b: B.schelp, g: 0.8 }); }
      b.add(loftH([[-1.10, 0.92, 0, 0.26], [-0.12, 1.036, 0, 0.42], [0.16, 1.069, 0, 0.33], [0.42, 1.10, 0, 0.20]], { seg: 10, div: 2 }), 0xa81c4c, { ...LOS, b: B.schelp, gl: 0 });
      { const p = as.getPointAt(1); b.add(loftH([[p.x - 0.05, p.y - 0.006, 0, 0.335], [p.x + 0.07, p.y + 0.008, 0, 0.330]], { seg: 14, div: 1, kap: [0.4, 0.4] }), KO, { b: B.schelp, g: 0.9 }); b.add(loftH([[p.x + 0.04, p.y + 0.005, 0, 0.290], [p.x + 0.18, p.y + 0.021, 0, 0.245], [p.x + 0.31, p.y + 0.037, 0, 0.150], [p.x + 0.41, p.y + 0.048, 0, 0.04]], { seg: 16, div: 2, kap: [0, 1] }), 0xfff0d8, { b: B.schelp, g: 0.9 }); }
      // vinnen: geklonken plaat, naar achteren gezwaaid
      const vinP = [[0.44, 0.36, 1], [0.14, 0.62], [-0.22, 0.98], [-0.60, 1.10, 1], [-0.52, 0.80], [-0.44, 0.52], [-0.30, 0.26, 1]]; for (const a of [-0.12, 1.85, -2.2]) { const f = plaat(vinP, 0.09, 0.022, 3); if (a > 1) f.scale(0.86, 0.70, 1); f.rotateX(a); b.add(f, 0x4a90ff, { b: B.schelp, p: [-0.86, 0.93, 0], g: 0.5 }); const r = plaat([[-0.06, 0.94, 1], [-0.22, 1.02], [-0.61, 1.12, 1], [-0.53, 0.82, 1], [-0.30, 0.84]], 0.105, 0.012, 3); if (a > 1) r.scale(0.86, 0.70, 1); r.rotateX(a); if (a > -1) b.add(r, 0xfff0d8, { ...LOS, b: B.schelp, p: [-0.86, 0.93, 0], gl: 0 }); }
      // koperen straalpijp met ring en roet
      const pijp = opp([[0.20, 0.16], [0.255, 0.10], [0.245, 0.0], [0.30, -0.13], [0.385, -0.27], [0.375, -0.31], [0.30, -0.29], [0.18, -0.12], [0, -0.10]], (p) => new THREE.Vector3(-1.24 + p.y * 1.1, 0.89 - p.x, p.z)); b.add(pijp.geo(18, 8, 0, 0.72), KO, { b: B.schelp, g: 1 }); b.add(pijp.geo(18, 3, 0.70, 1), 0x4a2a6e, { ...LOS, b: B.schelp, gl: 0 }); { const t = new THREE.TorusGeometry(0.392, 0.042, 6, 22); t.rotateY(PI / 2); b.add(t, 0xffcf2e, { b: B.schelp, p: [-1.555, 0.89, 0], g: 0.9 }); } for (const [y, z, l] of [[0.98, 0.33, 0.16], [0.80, 0.35, 0.11], [1.10, 0.25, 0.10]]) b.add(loftH([[-1.50, y, z + 0.04, 0.035], [-1.50 + l, y + 0.005, z - 0.045, 0.008]], { seg: 6, div: 1 }), 0x4a2a6e, { ...LOS, b: B.schelp, gl: 0 });
      // vlam: tongen die in punten uitwaaieren
      for (const [R, L, k, z, gl] of [[0.34, 1.55, 0xff9226, 0, 0.8], [0.235, 1.15, 0xffcf2e, 0.18, 1], [0.13, 0.72, 0xffffff, 0.30, 1.2]]) b.add(loftH([[-1.52, 0.89, z, R * 0.70], [-1.52 - L * 0.22, 0.89, z, R * 1.02], [-1.52 - L * 0.55, 0.885, z, R * 0.66], [-1.52 - L, 0.90, z, 0.015]], { seg: 12, div: 3, f: (u, h) => 1 + 0.13 * u * Math.sin(h * 5 + u * 5) }), k, { b: B.vlam, gl, g: 0, ...(z ? LOS : {}), ...(z ? { gl } : {}) });
      // zadel op een kleedje, met een riem om de schelp en een gesp
      b.add(loftH([[-0.52, 1.545, 0, 0.045, 0.30], [-0.10, 1.60, 0, 0.055, 0.40], [0.26, 1.60, 0, 0.045, 0.32]], { seg: 14, div: 3 }), 0x7a3cf0, { b: B.schelp, g: 0 }); b.add(loftH([[-0.52, 1.72, 0, 0.055, 0.17], [-0.40, 1.645, 0, 0.07, 0.24], [-0.10, 1.645, 0, 0.065, 0.27], [0.16, 1.68, 0, 0.055, 0.17], [0.27, 1.80, 0, 0.045, 0.07]], { seg: 14, div: 2 }), 0x8a4a28, { b: B.schelp, g: 0.7 });
      b.add(loftH([[-0.10, 1.60, 0.30, 0.080, 0.03], [-0.10, 1.40, 0.545, 0.080, 0.03], [-0.10, 1.06, 0.655, 0.080, 0.03], [-0.10, 0.70, 0.575, 0.080, 0.03], [-0.10, 0.40, 0.44, 0.080, 0.03]], { seg: 8, div: 3 }), 0x8a4a28, { b: B.schelp, j: DUN, g: 0.4 }); b.add(plaat([[-0.13, -0.10, 1], [0.13, -0.10, 1], [0.13, 0.10, 1], [-0.13, 0.10, 1]], 0.05, 0.02), GE, { b: B.schelp, p: [-0.10, 1.00, 0.685], j: DUN, g: 0.8 }); b.add(plaat([[-0.06, -0.04, 1], [0.06, -0.04, 1], [0.06, 0.04, 1], [-0.06, 0.04, 1]], 0.02, 0), 0x8a4a28, { ...LOS, b: B.schelp, p: [-0.10, 1.00, 0.72], gl: 0 });
      // sjaal: dikke kraag, knoop en twee slippen
      b.add(loftH([[0.74, 0.86, 0.10, 0.10], [0.86, 0.83, 0.33, 0.115], [1.10, 0.80, 0.37, 0.12], [1.32, 0.80, 0.16, 0.11], [1.33, 0.82, -0.16, 0.09]], { seg: 10, div: 3, ref: [0, 1, 0] }), RO, { b: B.kop, g: 0 }); b.ell(RO, [0.80, 0.85, 0.38], [0.11, 0.105, 0.09], { b: B.kop, r: [0, 0, 0.4], g: 0, seg: [11, 7] });
      b.add(loftH([[0.82, 0.86, 0.38, 0.05, 0.04], [0.55, 0.93, 0.47, 0.100, 0.035], [0.25, 0.94, 0.47, 0.115, 0.035]], { seg: 9, div: 2, kap: [0.5, 0.8] }), RO, { b: B.sjaal, j: DUN, g: 0 }); b.add(loftH([[0.32, 0.94, 0.47, 0.112, 0.035], [0.08, 0.89, 0.48, 0.120, 0.035], [-0.18, 0.93, 0.47, 0.13, 0.03]], { seg: 9, div: 2, kap: [0.5, 0.1] }), RO, { b: B.punt, j: DUN, g: 0 }); b.add(plaat([[-0.20, 0.79, 1], [-0.11, 0.80, 1], [-0.09, 1.06, 1], [-0.18, 1.07, 1]], 0.085, 0.005), 0xfff0d8, { ...LOS, b: B.punt, p: [0.03, 0, 0.47], gl: 0 });
      b.add(loftH([[0.82, 0.83, 0.36, 0.05, 0.04], [0.62, 0.74, 0.44, 0.085, 0.03], [0.42, 0.70, 0.46, 0.095, 0.025]], { seg: 8, div: 2, kap: [0.5, 0.2] }), 0xc22a3a, { b: B.sjaalB, j: DUN, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'idle', r: 1.0, cy: 0.95, anim(n, dt, t, k, s, q) {
      // span: q.q 0..1 = hoe ver hij is opgespannen. Hij trekt zijn lijf in, de schelp zwelt en trilt, de vlam groeit. los: alles schiet uit.
      const span = s.action === 'span', c = span ? clamp(q.q ?? 0.5, 0, 1) : 0, los = s.action === 'los' ? Math.exp(-k * 3) : 0, raket = s.action === 'raket', kaal = s.action === 'kaal', fly = raket || s.action === 'vlieg' || los > 0, tr = c * c * (c >= 1 ? 1.5 : 1), sh = Math.sin(t * 91) * tr, sv = Math.sin(t * 113 + 1) * tr;
      // kruipen: eerst strekt de kop zich, dan trekt de schelp bij, dan de staart
      const f = fr(t * 1.5), rek = fly || span ? 0 : f < 0.45 ? sst(0, 0.45, f) : 1 - sst(0.45, 1, f), na = fly || span ? 0 : (() => { const g2 = fr(f - 0.20); return g2 < 0.45 ? sst(0, 0.45, g2) : 1 - sst(0.45, 1, g2); })(), w = Math.sin(t * (fly ? 20 : 5));
      n.lijf.sx = 1 + 0.07 * rek + 0.012 * w * (fly ? 1 : 0) - 0.20 * c + 0.45 * los; n.lijf.sy = 1 - 0.05 * rek + 0.10 * c - 0.18 * los; if (span) { n.lijf.sx = n.lijf.sy = 1; } n.lijf.x = 0.03 * sh; n.staart.sx = 1 - 0.16 * na + 0.10 * rek; n.staart.rz = fly ? -0.10 + 0.10 * Math.sin(t * 15) : 0.05 * Math.sin(t * 3 - 1) - 0.12 * c;
      n.kop.rz = (fly ? -0.30 + 0.03 * w : -0.10 * rek + 0.05) + 0.10 * c; n.kop.x = 0.10 * c + 0.05 * rek; n.kop.y = 0.12 * c; n.kop.sx = n.kop.sy = 1 + 0.12 * c; const st = fly ? 0.62 : 0.20 * na - 0.10 * rek + 0.03 * Math.sin(t * 2.3); n.oL.rz = st - 0.15 * c + 0.1 * sh + (fly ? 0.05 * Math.sin(t * 13) : 0); n.oR.rz = st * 0.9 + 0.05 * Math.sin(t * 2.3 - 1.1) - 0.15 * c + 0.1 * sv;
      n.schelp.x = -0.10 * c - 0.03 * na; n.schelp.sx = n.schelp.sy = n.schelp.sz = 1 + 0.10 * c + 0.05 * (q.nood || 0) * (0.5 + 0.5 * Math.sin(t * 40)); n.schelp.y = 0.04 * sv; n.schelp.rz = (fly ? 0.02 * w : 0.045 * (na - 0.5)) + 0.05 * sh; n.schelp.rx = (fly ? 0.05 * Math.sin(t * 27) : 0) + 0.06 * sv;
      if (span && q.tilt) { n.schelp.rz += q.tilt; n.schelp.y += 0.62 * Math.sin(q.tilt); n.schelp.x -= 0.10 * Math.sin(q.tilt); }      // de slak blijft recht op de weg, alleen de raket op zijn rug wijst steeds verder omhoog
      const tel = Math.floor(t * 18), v = fly ? (0.92 + 0.30 * hash(tel) + 0.08 * Math.sin(t * 60) + 1.4 * los) * back(clamp(k / 0.10, 0, 1)) : 0.15 + 0.05 * hash(tel) + c * (0.75 + 0.22 * Math.sin(t * 47)); n.vlam.sx = v; n.vlam.sy = n.vlam.sz = fly ? 0.92 + 0.5 * los + 0.14 * hash(tel + 3) : 0.4 + 0.6 * c; n.vlam.rz = fly ? 0.05 * (hash(tel + 7) - 0.5) : 0;
      const wa = t * (fly ? 17 : 4), kr = fly ? 0.20 : 0.10, hang = fly ? -0.12 : 0.62 - 0.5 * c; n.sjaal.rz = hang + kr * Math.sin(wa); n.punt.rz = (fly ? 0 : 0.18) + kr * 1.7 * Math.sin(wa - 1.1); n.sjaalB.rz = hang * 0.8 + kr * 1.2 * Math.sin(wa - 0.6);
      n.mond.sy = 1 + (fly ? 0.12 : 0) + 0.2 * c; n.mond.sx = 1 + 0.10 * c; n.oL.sx = n.oL.sy = n.oR.sx = n.oR.sy = 1 + 0.15 * c; const kn = fly || span ? 1 : knipper(t, 3.3); n.pL.sy = n.pR.sy = kn; n.pL.x = n.pR.x = 0.02;
      // de raket schiet alleen weg: dan is de slak onzichtbaar. De slak die achterblijft heeft geen raket meer, veert na en kijkt hem met grote ogen na
      n.romp.sx = n.romp.sy = n.romp.sz = raket ? 0.0001 : 1; if (span) { n.romp.sx = 1 - 0.16 * c; n.romp.sy = 1 + 0.10 * c; } if (raket) n.lijf.sx = n.lijf.sy = 1;
      if (kaal) { const na2 = Math.exp(-k * 3.2) * Math.sin(k * 24); n.schelp.sx = n.schelp.sy = n.schelp.sz = 0.0001; n.lijf.sx = 1 + 0.16 * na2; n.lijf.sy = 1 - 0.20 * na2; n.kop.rz = 0.22 + 0.12 * na2; n.kop.y = 0.10; n.oL.sx = n.oL.sy = n.oR.sx = n.oR.sy = 1.28; n.oL.rz = n.oR.rz = -0.12 + 0.2 * na2; n.pL.x = n.pR.x = 0.05; n.pL.y = n.pR.y = 0.05; n.mond.sy = 1.5; }
    } });
  },
  worm() {   // reuzenregenworm, gewoon een worm: gladde ringen, spitse blinde kop, een leren zadel met teugel. Elk lid is een eigen botje, het spel legt ze op het gegraven spoor
    const n = 24, R = [0.50, 0.62, 0.69, 0.73, 0.75, 0.76, 0.77, 0.84, 0.88, 0.88, 0.84, 0.77, 0.75, 0.73, 0.70, 0.67, 0.63, 0.59, 0.54, 0.48, 0.42, 0.35, 0.27, 0.19], ZD = 4, N = {}; for (let i = 0; i < n; i++) N['s' + i] = [null, 0, 0, 0]; N.mond = ['s0', 0.40, -0.17, 0]; N.hoop = [null, 0, 0, 0]; for (let i = 0; i < 4; i++) { N['wal' + i] = [null, -2 - i, 0, 0]; N['kl' + i] = [null, 0, 0, 0]; } const B = Rig.bones(N), A = 0xff8a6a, L = 0xffd0a8, IN = 0x1a0b38;
    const g = geoOf('worm', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      for (let i = 1; i < n; i++) { const r = R[i], k = B['s' + i], za = i > 6 && i < 11, na = R[Math.min(n - 1, i + 1)], voor = R[i - 1], staart = i === n - 1;
        const v = staart ? vlees([[-0.46, 0, 0, 0.05], [-0.16, 0, 0, r * 0.8], [0.22, 0, 0, r * 1.1]], { seg: 14, n: 4, k0: 0.8, k1: 0.3 }) : vlees([[-0.36, 0, 0, na * 0.96], [-0.08, 0, 0, r], [0.14, 0, 0, r], [0.36, 0, 0, Math.min(r, voor) * 0.95]], { seg: 20, n: 4, k0: 0.45, k1: 0.45 });
        b.add(v, za ? L : A, { b: k, g: za ? 0.65 : 0.3 }); if (!staart && i !== ZD) ink(streep([v], [[-0.02, r * 0.86, 0.004], [0.03, r * 0.50, 0.018], [0.05, r * 0.02, 0.018], [0.02, -r * 0.5, 0.004]], { sch: 1 }), k, za ? 0xe8a07c : 0xd8604e); }
      const kop = vlees([[-0.36, 0, 0, 0.60], [-0.06, 0.01, 0, 0.55], [0.26, 0.02, 0, 0.43], [0.52, 0.02, 0, 0.27], [0.72, 0.0, 0, 0.09]], { seg: 20, n: 10, k0: 0.4, k1: 0.6 }); b.add(kop, A, { b: B.s0, g: 0.5 });
      for (const x of [-0.12, 0.16]) ink(streep([kop], [[x - 0.02, 0.44 - x * 0.3, 0.004], [x + 0.04, 0.20, 0.016], [x + 0.04, -0.12, 0.016], [x, -0.34, 0.004]], { sch: 1 }), B.s0, 0xd8604e);
      b.add(zet(bol(16, 5), [0.40, -0.17, 0.30], [0.17, 0.12, 0.10]), 0x4a1238, { b: B.mond, g: 0 });      // een klein zacht mondje, meer niet
      // leren zadel op lid 4: hoge boog achter, een beugel voor om je aan vast te houden, flap met stiksel, singel met gesp
      const S = B['s' + ZD], Z = R[ZD], flap = vlees([[-0.02, Z + 0.10, 0.30, 0.31, 0.05], [-0.03, Z * 0.72, 0.58, 0.33, 0.05], [-0.03, Z * 0.40, 0.74, 0.25, 0.045]], { seg: 14, n: 6 });
      b.add(vlees([[-0.02, Z * 0.30, 0.74, 0.060, 0.03], [-0.03, -Z * 0.15, 0.80, 0.060, 0.03], [-0.03, -Z * 0.62, 0.62, 0.060, 0.03], [-0.02, -Z * 0.98, 0.2, 0.060, 0.04]], { seg: 8, n: 7 }), 0x8a4a28, { b: S, g: 0 });
      b.add(flap, 0x8a4a28, { b: S, g: 0.2 }); ink(streep([flap], [[0.23, Z * 0.80, 0.008], [0.17, Z * 0.42, 0.012], [-0.03, Z * 0.26, 0.013], [-0.23, Z * 0.42, 0.012], [-0.29, Z * 0.76, 0.006]]), S, 0xc89060);
      b.add(vlees([[-0.50, Z + 0.24, 0, 0.10, 0.24], [-0.38, Z + 0.13, 0, 0.13, 0.33], [-0.12, Z + 0.05, 0, 0.16, 0.37], [0.18, Z + 0.06, 0, 0.15, 0.33], [0.38, Z + 0.12, 0, 0.10, 0.18]], { seg: 16, n: 12 }), 0x8a4a28, { b: S, g: 0.65 });
      b.add(vlees([[0.42, Z + 0.02, 0.10, 0.055], [0.46, Z + 0.34, 0.12, 0.055], [0.56, Z + 0.50, 0.12, 0.055], [0.70, Z + 0.44, 0.12, 0.055], [0.72, Z + 0.16, 0.12, 0.055], [0.70, Z - 0.04, 0.10, 0.05]], { seg: 8, n: 14 }), 0xffcf2e, { b: S, g: 0.4 });
      // hoofdstel: een riem om lid 1 en een teugel naar de beugel
      { const h = B.s1, r = R[1] + 0.03; b.add(vlees([[0, r, 0.05, 0.07, 0.04], [0, r * 0.72, r * 0.70, 0.07, 0.04], [0, 0, r + 0.02, 0.07, 0.04], [0, -r * 0.72, r * 0.70, 0.07, 0.04], [0, -r, 0.05, 0.07, 0.04]], { seg: 8, n: 10 }), 0x8a4a28, { b: h, g: 0 }); b.add(zet(bol(12, 5), [0.0, r * 0.62, r * 0.80], [0.10, 0.10, 0.05]), 0xffcf2e, { b: h, g: 0.4 }); }
      b.add(vlees([[-0.44, R[3] + 0.36, 0.34, 0.032], [0.0, R[3] + 0.14, 0.42, 0.032], [0.42, R[3] - 0.02, 0.46, 0.032], [0.74, R[3] - 0.22, 0.52, 0.032]], { seg: 6, n: 10 }), 0x5a2c1c, { b: B.s3, g: 0 });
      { const gx = -0.03, gy = -0.12, gz = 0.85; b.add(blad([[gx - 0.10, gy - 0.085], [gx + 0.10, gy - 0.085], [gx + 0.10, gy + 0.085], [gx - 0.10, gy + 0.085]], 0.04, gz, 2), 0xffcf2e, { b: S, g: 0.3 }); }
      // de hoop aarde waar hij onder zit: steile boeg vooraan, losse kluiten, barsten; erachter een ril die in stukken wegzakt
      const AA = 0x8a4a28, AL = 0xc89060, wal = (P, z, bone, seg = 16, q = 0) => { const v = vlees(P.map(([x, y, r]) => [x, y, z, r, r * 1.05]), { seg, n: 22 }), Q = v.attributes.position; for (let i = 0; i < Q.count; i++) { const x = Q.getX(i), y = Q.getY(i); Q.setY(i, Math.max(-0.06, y + (y > 0.05 ? 0.07 * Math.sin(x * 6.3 + q) + 0.035 * Math.sin(x * 13 + q * 2) : 0))); } b.add(v, AA, { b: bone, g: 0.3 }); return v; };
      wal([[-1.35, 0.15, 0.25], [-0.75, 0.55, 0.62], [0.0, 0.80, 0.80], [0.60, 0.62, 0.66], [1.05, 0.25, 0.30]], -0.45, B.hoop, 12, 2);
      const voor = wal([[-1.85, 0.0, 0.16], [-1.30, 0.16, 0.40], [-0.55, 0.40, 0.66], [0.20, 0.52, 0.78], [0.85, 0.34, 0.62], [1.32, 0.10, 0.36], [1.55, 0.0, 0.16]], 0.35, B.hoop, 18);
      for (const P of [[[-0.95, 0.42, 0.006], [-0.62, 0.62, 0.030], [-0.40, 0.50, 0.026], [-0.10, 0.74, 0.007]], [[0.18, 0.92, 0.006], [0.34, 0.66, 0.036], [0.62, 0.60, 0.028], [0.78, 0.36, 0.007]], [[-0.30, 0.22, 0.005], [0.02, 0.32, 0.022], [0.30, 0.22, 0.005]]]) ink(streep([voor], P, {}), B.hoop, 0x4a2a6e);
      for (const [x, y, w] of [[-0.25, 1.02, 0.22], [0.98, 0.62, 0.16], [-1.15, 0.42, 0.18]]) ink(streep([voor], [[x - w, y - 0.05, 0.006], [x, y, 0.034], [x + w, y - 0.07, 0.006]], {}), B.hoop, AL);
      const kluit = (x, y, z, r, q, bone, c = AA) => b.add(zet(blobGeo((u, v) => 1 + 0.17 * Math.sin(u * 5 + q) + 0.14 * Math.sin(v * 6 + q * 2), 10, 7), [x, y, z], [r * 1.2, r * 0.9, r]), c, { b: bone, g: 0.2 });
      for (const [x, y, z, r, q, c] of [[-0.62, 1.12, 0.1, 0.20, 1], [0.10, 1.36, 0.0, 0.24, 2], [0.72, 1.02, 0.25, 0.20, 3], [1.28, 0.36, 0.55, 0.22, 4], [-1.30, 0.50, 0.45, 0.17, 5], [0.42, 0.20, 1.02, 0.19, 6, 0xb8a8d0], [-0.72, 0.12, 0.95, 0.20, 7], [1.62, 0.08, 0.7, 0.14, 8, 0xb8a8d0]]) kluit(x, y, z, r, q, B.hoop, c || AA);
      for (let i = 0; i < 4; i++) { wal([[-0.55, 0, 0.12], [-0.2, 0.08, 0.32], [0.2, 0.08, 0.34], [0.55, 0, 0.14]], 0.3, B['wal' + i], 10, i); kluit(0.1, 0.36, 0.35, 0.13, i, B['wal' + i]); kluit(0, 0, 0.5, 0.15, i + 3, B['kl' + i]); }
    });
    return rigActor(new Rig(g, N), { start: 'gat', r: 1.4, cy: 1.8, anim(m, dt, t, k, s, q) {
      const graaf = s.action === 'graaf', hap = Math.max(0, 1 - (t - (s.hapT ?? -9)) * 6), hz = graaf ? 0.001 : 1; 
      // de hoop schudt en bolt op terwijl hij schuift; erachter blijft een ril omgewoelde aarde liggen die wegzakt, en er springen kluiten op
      m.hoop.sx = hz * (1 + 0.035 * Math.sin(t * 17)); m.hoop.sy = hz * (1 + 0.075 * Math.sin(t * 17 + 2) + 0.04 * Math.sin(t * 27)); m.hoop.sz = hz; m.hoop.rz = graaf ? 0 : 0.03 * Math.sin(t * 12);
      for (let i = 0; i < 4; i++) { const w = m['wal' + i], u = (i + fr(t * 3.2)) / 4, g2 = hz * (1 - u) * Math.min(1, (u + 0.08) * 8); w.x = -1.15 - 2.6 * u; w.sx = w.sz = Math.max(0.001, 0.55 + 0.45 * g2) * hz; w.sy = Math.max(0.001, g2); const K2 = m['kl' + i], v = fr(t * 2.3 + i * 0.27), n2 = Math.floor(t * 2.3 + i * 0.27); K2.x = 0.75 - 0.35 * i - v * (0.9 + hash(n2 + i * 7)); K2.y = 0.75 + (2.6 + hash(n2 * 3 + i)) * v * (1 - v) * 1.25 - 0.75 * v; K2.rz = v * 7 * (i % 2 ? 1 : -1); K2.sx = K2.sy = K2.sz = hz * (0.75 + 0.5 * hash(n2 + i)); }
      m.mond.sy = 0.35 + 0.25 * Math.sin(t * 11) + 1.5 * hap; m.mond.sx = 1 + 0.4 * hap;
      for (let i = 0; i < n; i++) { const o = m['s' + i]; if (graaf) { const w = q.leden && q.leden[i]; if (w) { o.x = w[0]; o.y = w[1]; o.rz = w[2]; } const f = 1 + 0.10 * Math.sin(t * 15 - i * 0.62) * (i ? 1 : 0.4); o.sx = 1.08 / f; o.sy = o.sz = f; continue; }
o.sx = o.sy = o.sz = 0.001; }
    } });
  },
  kikker() {   // Bullfrog: blauwe pijlgifkikker met gespierde dijen en hechtschijfjes aan zijn tenen; hurkt bij de landing en strekt zich helemaal uit in de sprong
    const HE = [-0.62, 0.72], KN = [0.12, 1.02], EN = [-0.86, 0.30], SC = [0.62, 0.70], N = { lijf: [null, 0, 0.7, 0], keel: ['lijf', 0.74, 0.66, 0], lid: ['lijf', 0.78, 1.45, 0], armN: ['lijf', ...SC, 0.42], armV: ['lijf', ...SC, -0.42], handN: ['armN', 0.74, 0.14, 0.6], handV: ['armV', 0.74, 0.14, -0.6] }; for (const q of ['N', 'V']) { const z = q === 'N' ? 0.52 : -0.52; N['d' + q] = ['lijf', ...HE, z]; N['s' + q] = ['d' + q, ...KN, z * 1.25]; N['v' + q] = ['s' + q, ...EN, z * 1.2]; N['t' + q] = ['v' + q, -0.28, 0.10, z * 1.2]; } const B = Rig.bones(N), BL = 0x2f86f0, DB = 0x2a4fc0, ZW = 0x1a0b38, GE = 0xffcf2e;
    const g = geoOf('kikker', (b) => {
      // lijf in één lijn van stuit tot snuit; de gele buik is hetzelfde vlees, met een scherpe kleurgrens
      const L = [[-0.88, 0.62, 0, 0.27, 0.34], [-0.52, 0.80, 0, 0.47, 0.52], [-0.05, 0.93, 0, 0.51, 0.62], [0.40, 0.99, 0, 0.42, 0.60], [0.80, 1.00, 0, 0.30, 0.52], [1.08, 0.98, 0, 0.17, 0.32]], rug = vlees(L, { seg: 20, n: 16, t0: -0.31, t1: 0.31 }), buik = vlees(L, { seg: 10, n: 16, t0: 0.31, t1: 0.69 }), lijf = [rug, buik];
      b.add(rug, BL, { g: 0.5 }); b.add(buik, GE, { g: 0.2 });
      b.add(vlees([[0.24, 0.66, 0, 0.12, 0.34], [0.62, 0.66, 0, 0.27, 0.46], [0.98, 0.78, 0, 0.16, 0.34]], { seg: 16, n: 7 }), GE, { b: B.keel, g: 0.2 });
      const ink = (g2, k = 0, c = ZW) => b.add(g2, c, { b: k, g: 0 });
      // elke pijlgifkikker heeft zijn eigen vlekken: een paar grote, wat kleine
      for (const [x, y, rx, ry, a, z] of [[-0.62, 1.00, 0.19, 0.12, 0.7, 1], [-0.16, 1.17, 0.26, 0.13, 0.12, 2.2], [0.33, 1.20, 0.13, 0.10, 0.2, 3.1], [0.12, 0.92, 0.17, 0.10, 0.5, 4], [-0.30, 0.90, 0.09, 0.07, 0.2, 5.4], [0.43, 0.96, 0.055, 0.05, 0, 6]]) ink(druk(lijf, vlekje(x, y, rx, ry, a, z)));
      // bek met een kalme krul, neusgat, trommelvlies achter het oog
      ink(streep(lijf, [[1.235, 1.00, 0.010], [1.08, 0.90, 0.020], [0.84, 0.855, 0.022], [0.62, 0.90, 0.017], [0.55, 0.965, 0.007]])); ink(druk(lijf, vlekje(1.17, 1.075, 0.026, 0.017, 0.5, 1)));
      // ogen: hoog op de kop, gouden iris met liggende pupil, zwaar bovenlid
      for (const z of [-0.36, 0.36]) {
        const v = z > 0, kas = zet(bol(26, 9), [0.74, 1.38, z], [0.27, 0.255, 0.22]), iris = zet(bol(24, 8), [0.785, 1.405, z + 0.10], [0.212, 0.212, 0.16]); b.add(kas, BL, { g: 0.4 }); b.add(iris, 0xffcf2e, { g: 0.2 });
        ink(druk([iris], [[0.655, 1.42], [0.73, 1.462], [0.83, 1.468], [0.935, 1.425], [0.85, 1.372], [0.74, 1.368]].map(([x, y]) => [x, y - 0.005]), { d: 0.02 })); b.add(druk([iris], vlekje(0.722, 1.497, 0.040, 0.032, 0.5, 1, 7), { d: 0.034 }), 0xffffff, { gl: 1 });
        if (v) ink(streep([iris, kas], [[0.555, 1.45, 0.005], [0.63, 1.575, 0.017], [0.78, 1.635, 0.023], [0.93, 1.575, 0.017], [1.005, 1.45, 0.005]], { d: 0.03 })); if (v) ink(streep(lijf.concat([kas]), [[0.60, 1.20, 0.004], [0.72, 1.150, 0.011], [0.86, 1.155, 0.004]]), 0, DB);
        b.add(zet(bol(22, 7), [0.782, 1.413, z + 0.115], [0.224, 0.222, 0.175]), BL, { b: B.lid, g: 0.4 });
      }
      for (const q of ['N', 'V']) {
        const v = q === 'N', S = v ? 1 : -1, z = 0.52 * S, z2 = z * 1.25, z3 = z * 1.2, za = 0.42 * S, D = B['d' + q], K = B['s' + q], V = B['v' + q], T = B['t' + q], A = B['arm' + q], H = B['hand' + q];
        // dij: dikke spier die in de heup verdwijnt; kuit met een bult vlak onder de knie; lange voetwortel
        const dij = vlees([[HE[0] - 0.02, HE[1] + 0.02, z * 0.82, 0.29, 0.20], [-0.36, 0.95, z * 1.12, 0.285, 0.23], [-0.08, 1.04, z * 1.22, 0.215, 0.19], [KN[0], KN[1], z2, 0.135, 0.14]], { seg: v ? 14 : 10, n: v ? 9 : 6 }), kuit = vlees([[KN[0], KN[1], z2, 0.135], [-0.10, 0.90, z2, 0.165], [-0.48, 0.61, z2, 0.118], [EN[0], EN[1], z3, 0.092]], { seg: v ? 12 : 9, n: v ? 8 : 5 });
        b.add(dij, BL, { b: D, g: 0.4 }); b.add(kuit, BL, { b: K, g: 0.4 }); b.add(vlees([[EN[0], EN[1], z3, 0.095], [-0.66, 0.15, z3, 0.10], [-0.28, 0.10, z3, 0.075]], { seg: 10, n: 6 }), BL, { b: V, g: 0.2 });
        for (const [x, y, e] of [[0.10, 0.17, -0.17], [0.40, 0.135, -0.05], [0.34, 0.045, 0.08], [0.10, -0.01, 0.16]]) { b.add(vlees([[-0.34, 0.10, z3, 0.055], [-0.10 + x * 0.35, (y + 0.10) / 2 + 0.035, z3 + e * 0.6, 0.036], [x, y, z3 + e, 0.030]], { seg: 6, n: 3, k0: 0, k1: 0 }), BL, { b: T, g: 0 }); b.add(zet(bol(12, 5), [x + 0.045, y - 0.008, z3 + e], [0.078, 0.060, 0.06]), DB, { b: T, g: 0 }); }
        if (v) { ink(druk([dij], vlekje(-0.36, 1.03, 0.17, 0.085, 0.34, 2)), D); ink(druk([dij], vlekje(-0.05, 1.05, 0.065, 0.05, 0, 3)), D); ink(druk([kuit], vlekje(-0.22, 0.83, 0.085, 0.05, 0.75, 1)), K); ink(druk([kuit], vlekje(-0.52, 0.58, 0.060, 0.042, 0.75, 4)), K); }
        // voorpoot: korte bovenarm, elleboog naar achteren, spreidvingers
        const arm = vlees([[SC[0], SC[1] + 0.04, za, 0.17, 0.15], [0.50, 0.42, za * 1.3, 0.125], [0.58, 0.25, za * 1.42, 0.098], [0.74, 0.13, za * 1.42, 0.075]], { seg: v ? 11 : 8, n: v ? 8 : 6 }); b.add(arm, BL, { b: A, g: 0.3 }); if (v) ink(druk([arm], vlekje(0.525, 0.46, 0.05, 0.065, 0.2, 2)), A);
        for (const [x, y, e] of [[1.03, 0.105, -0.09], [1.02, 0.02, 0.05], [0.84, -0.02, 0.10]]) { b.add(vlees([[0.70, 0.13, za * 1.42, 0.058], [(x + 0.72) / 2, (y + 0.13) / 2 + 0.03, za * 1.42 + e * 0.6, 0.036], [x, y, za * 1.42 + e, 0.028]], { seg: 6, n: 3, k0: 0, k1: 0 }), BL, { b: H, g: 0 }); b.add(zet(bol(12, 5), [x + 0.03, y - 0.008, za * 1.42 + e], [0.068, 0.053, 0.05]), DB, { b: H, g: 0 }); }
      }
      // leren zadeldekje dat over de rug hangt
      b.add(vlees([[-0.50, 1.27, 0, 0.055, 0.20], [-0.20, 1.40, 0, 0.075, 0.36], [0.10, 1.44, 0, 0.075, 0.38], [0.36, 1.44, 0, 0.085, 0.24]], { seg: 14, n: 8 }), 0x8a4a28, { g: 0.2 });
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.3, cy: 1.0, anim(m, dt, t, k, s, q) {
      // los in het veld: duiken → afzet → zweven met slepende poten → landen → even uitblazen
      const rit = s.action === 'spring', P = 0.80, f = fr(t / P); let u, hop = 0, pers = 0, rz = 0;
      if (rit) { u = q.strek || 0; pers = q.hurk || 0; m.lijf.y = -0.16 * pers; } else { const h = clamp((f - 0.30) / 0.52, 0, 1); hop = 4 * h * (1 - h); u = h > 0 && h < 1 ? 0.92 * sst(0, 0.16, h) * (1 - sst(0.42, 0.86, h)) : 0; pers = 0.9 * sst(0.10, 0.27, f) * (1 - sst(0.29, 0.34, f)) + 0.75 * sst(0.80, 0.85, f) * (1 - sst(0.87, 1, f)); rz = h > 0 && h < 1 ? lerp(0.34, -0.20, sst(0.15, 0.85, h)) : 0; m.lijf.y = 0.75 * hop - 0.15 * pers; m.lijf.rz = rz; }
      s.u = damp(s.u || 0, u, 26, dt); s.w = damp(s.w || 0, s.u, 13, dt); const v = s.u, na = s.w, adem = 0.012 * Math.sin(t * 3.1) * (1 - v); m.lijf.sx = 1 + 0.10 * v + 0.09 * pers; m.lijf.sy = 1 - 0.07 * v - 0.20 * pers + adem;
      for (const z of ['N', 'V']) { const e = z === 'N' ? 1 : 0.92; m['d' + z].rz = (-2.75 * v + 0.10 * pers) * e; m['s' + z].rz = (2.62 * v - 0.12 * pers) * e; m['v' + z].rz = -1.95 * v * e + 0.02 * pers; m['t' + z].rz = -0.55 * na * e + 0.75 * (na - v); m['arm' + z].rz = -1.35 * lerp(v, na, 0.4) * e - 0.12 * pers; m['hand' + z].rz = 0.30 * v - 0.9 * (v - na); }
      const pomp = Math.max(0, Math.sin(t * 7)) * (0.5 + 0.5 * Math.sin(t * 1.3)), kf = 1 + (rit ? 0.32 * pers + 0.05 * pomp * (1 - v) : 0.13 * pomp * (1 - v) + 0.18 * pers); m.keel.sx = 1 + (kf - 1) * 0.5; m.keel.sy = m.keel.sz = kf;
      // knipperen; bij een harde afzet knijpt hij zijn ogen even half dicht
      const kn = fr(t / 3.3), dicht = Math.max(kn > 0.955 ? 1 : 0, pers > 0.6 ? 0.55 : 0), l = Math.max(0.001, dicht); m.lid.sy = dicht ? l : 0.001; m.lid.sx = m.lid.sz = dicht ? 1 : 0.001; m.lid.y = dicht && dicht < 1 ? 0.10 : 0;
    } });
  },
  astro() {   // paddenstoelmannetje in een astronautenpak: tuimelt traag door de ruimte en zwaait
    const N = { lijf: [null, 0, 0.95, 0], kop: ['lijf', 0.03, 1.36, 0], tank: ['lijf', -0.5, 1.0, -0.2], aN: ['lijf', -0.42, 1.18, 0.3], aV: ['lijf', 0.40, 1.28, -0.2], bN: ['lijf', -0.22, 0.52, 0.2], bV: ['lijf', 0.24, 0.52, -0.2] }, B = Rig.bones(N), IN = 0x1a0b38, WI = 0xf4f6ff, OR = 0xff9226, RO = 0xff3b4a, BL = 0x4a62e0, CR = 0xffe2b8;
    const g = geoOf('astro', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), q = { seg: 18, n: 9 };
      b.add(vlees([[-0.62, 0.66, -0.34, 0.24], [-0.62, 1.30, -0.34, 0.26]], q), 0x7f8bc4, { b: B.tank, g: 0.3 });
      b.add(vlees([[0, 0.52, 0, 0.44, 0.36], [0, 0.92, 0, 0.54, 0.44], [0, 1.30, 0, 0.42, 0.36]], q), WI, { b: B.lijf, g: 0.2 }); b.add(zet(new THREE.BoxGeometry(0.52, 0.34, 0.10), [0.04, 0.90, 0.44]), BL, { b: B.lijf, g: 0 }); for (const [x, c] of [[-0.11, RO], [0.04, 0xffcf2e], [0.19, 0x5fe06a]]) b.add(zet(bol(10, 5), [x, 0.95, 0.51], [0.05, 0.05, 0.03]), c, { b: B.lijf, gl: 0.6, g: 0 });
      for (const [k, z, L] of [['aN', 0.34, [[-0.40, 1.20], [-0.70, 1.04], [-0.88, 0.82]]], ['aV', -0.24, [[0.40, 1.28], [0.72, 1.40], [0.96, 1.60]]]]) { b.add(vlees(L.map(([x, y], i) => [x, y, z, 0.17 - 0.01 * i]), { seg: 10, n: 6 }), WI, { b: B[k], g: 0 }); b.add(zet(bol(12, 5), [L[2][0], L[2][1], z], [0.19, 0.19, 0.17]), OR, { b: B[k], g: 0 }); }
      for (const [k, x, z] of [['bN', -0.24, 0.16], ['bV', 0.28, -0.16]]) { b.add(vlees([[x, 0.52, z, 0.20], [x + 0.02, 0.10, z, 0.18]], { seg: 10, n: 5 }), WI, { b: B[k], g: 0 }); b.add(zet(bol(14, 5), [x + 0.08, -0.10, z + 0.03], [0.30, 0.16, 0.2]), BL, { b: B[k], g: 0 }); }
      // glazen helm: donkere binnenkant achter hem, voor zijn gezicht alleen een glansstreep
      b.add(zet(bol(34, 9), [0.06, 2.06, -0.30], [0.96, 0.90, 0.30]), 0x35479c, { b: B.kop, g: 0 }); b.add(zet(new THREE.TorusGeometry(0.60, 0.13, 9, 26), [0.02, 1.30, 0.02], [1, 0.7, 1], [PI / 2, 0, 0]), OR, { b: B.kop, g: 0.2 });
      const K = vlees([[0.06, 1.40, 0.06, 0.44, 0.34], [0.06, 1.70, 0.06, 0.46, 0.36], [0.06, 1.92, 0.06, 0.36, 0.3]], q); b.add(K, CR, { b: B.kop, g: 0.2 }); b.add(new THREE.SphereGeometry(1, 26, 9, 0, TAU, 0, PI * 0.55), RO, { b: B.kop, p: [0.04, 1.98, 0.10], s: [0.74, 0.68, 0.50], g: 0.3 });
      const H = zet(bol(26, 9), [0.04, 1.98, 0.10], [0.74, 0.68, 0.50]); for (const [x, y, a, c] of [[-0.24, 2.32, 0.15, 0.12], [0.24, 2.42, 0.17, 0.11], [0.52, 2.14, 0.09, 0.09]]) ink(druk([H], vlekje(x, y, a, c, 0, 1, 10), { d: 0.03 }), B.kop, 0xffffff, 0.3);
      for (const x of [-0.02, 0.32]) { ink(druk([K], vlekje(x, 1.72, 0.115, 0.145, 0, 0, 10), { d: 0.05 }), B.kop, 0xffffff, 0.5); ink(druk([K], vlekje(x + 0.03, 1.71, 0.058, 0.085, 0, 0, 9), { d: 0.08 }), B.kop); } b.add(zet(bol(12, 5), [0.18, 1.58, 0.46], [0.11, 0.09, 0.08]), 0xffb48a, { b: B.kop, g: 0 });
      ink(streep(null, [[-0.68, 1.80, 0.010], [-0.72, 2.16, 0.055], [-0.50, 2.56, 0.050], [-0.24, 2.74, 0.008]], { z: 0.62 }), B.kop, 0xffffff, 0.8); ink(streep(null, [[0.84, 1.62, 0.006], [0.94, 1.94, 0.030], [0.88, 2.28, 0.006]], { z: 0.62 }), B.kop, 0x8fe6ff, 0.8);
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.5, cy: 1.2, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t * 1.5 + s.ph;
      n.lijf.rz = 0.34 * Math.sin(p * 0.6); n.lijf.y = 0.20 * Math.sin(p); n.kop.rz = -0.12 * Math.sin(p * 0.6 - 0.7); n.aV.rz = 0.45 + 0.5 * Math.sin(t * 7); n.aN.rz = -0.35 + 0.30 * Math.sin(p - 1); n.bN.rz = -0.30 + 0.34 * Math.sin(p * 1.2); n.bV.rz = 0.34 + 0.34 * Math.sin(p * 1.2 + 2); n.tank.rz = 0.05 * Math.sin(p - 1);
    } });
  },
  ufo() {   // vliegende schotel met een vrolijke groene alien onder een glazen koepel
    const N = { schijf: [null, 0, 1.0, 0], koepel: ['schijf', 0, 1.4, 0], alien: ['schijf', 0, 1.4, 0], straal: ['schijf', 0, 0.5, 0], l0: ['schijf', -1.62, 0.98, 0.5], l1: ['schijf', -0.84, 1.05, 0.9], l2: ['schijf', 0, 1.08, 1], l3: ['schijf', 0.84, 1.05, 0.9], l4: ['schijf', 1.62, 0.98, 0.5] }, B = Rig.bones(N), IN = 0x1a0b38, PA = 0xa05cff, GR = 0x7be04a, GE = 0xffcf2e;
    const g = geoOf('ufo', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      b.add(lathe([[0.3, 0.30], [0.55, 0.50], [1.5, 0.62], [2.34, 0.92], [1.6, 1.24], [0.9, 1.40], [0.2, 1.42]], 40), PA, { b: B.schijf, g: 0.4, s: [1, 1, 0.55] }); b.add(new THREE.CylinderGeometry(0.62, 0.40, 0.24, 24), GE, { b: B.schijf, p: [0, 0.38, 0], s: [1, 1, 0.55], gl: 0.5, g: 0 });
      b.add(zet(bol(30, 9), [0, 1.62, -0.36], [1.04, 1.16, 0.34]), 0x3a4aa8, { b: B.koepel, g: 0 });
      const K = vlees([[0, 1.38, 0.08, 0.30, 0.28], [0, 1.62, 0.08, 0.46, 0.36], [0, 1.90, 0.08, 0.54, 0.40], [0, 2.10, 0.08, 0.36, 0.3]], { seg: 24, n: 12 }); b.add(K, GR, { b: B.alien, g: 0.3 });
      for (const s of [-1, 1]) { ink(druk([K], vlekje(s * 0.24, 1.84, 0.14, 0.19, -s * 0.25, 0, 10), { d: 0.04 }), B.alien); ink(druk([K], vlekje(s * 0.24 - 0.03, 1.91, 0.045, 0.055, 0, 0, 8), { d: 0.07 }), B.alien, 0xffffff, 0.7); b.tube(GR, [[s * 0.18, 2.14, 0.08, 0.05], [s * 0.26, 2.42, 0.08, 0.04]], { b: B.alien, seg: 7, div: 1 }); b.add(zet(bol(10, 5), [s * 0.27, 2.46, 0.08], [0.09, 0.09, 0.09]), GE, { b: B.alien, gl: 0.6, g: 0 }); } ink(streep([K], [[-0.16, 1.58, 0.006], [0, 1.52, 0.024], [0.17, 1.59, 0.006]], { d: 0.05 }), B.alien);
      ink(streep(null, [[-0.86, 1.72, 0.008], [-0.80, 2.14, 0.055], [-0.52, 2.52, 0.045], [-0.26, 2.68, 0.006]], { z: 0.66 }), B.koepel, 0xffffff, 0.8);
      for (const [i, x] of [-1.62, -0.84, 0, 0.84, 1.62].entries()) b.add(zet(bol(14, 5), [x, 0.98 + 0.07 * (1 - (x / 1.62) ** 2), 1.12 * Math.sqrt(Math.max(0.06, 1 - (x / 2.2) ** 2)) + 0.06], [0.17, 0.13, 0.12]), i % 2 ? 0x5ff0e0 : GE, { b: B['l' + i], gl: 0.9, g: 0 });
      b.add(new THREE.CylinderGeometry(0.5, 1.3, 1.9, 22), 0xb8ff5a, { b: B.straal, p: [0, -0.60, -0.5], s: [1, 1, 0.16], gl: 0.9, g: 0 }); b.add(new THREE.CylinderGeometry(0.26, 0.70, 1.9, 18), 0xeaffb4, { b: B.straal, p: [0, -0.60, -0.36], s: [1, 1, 0.16], gl: 1, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 2.2, cy: 1.2, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t * 2.1 + s.ph;
      n.schijf.rz = 0.13 * Math.sin(p); n.schijf.y = 0.22 * Math.sin(p * 0.8 + 1); n.schijf.x = 0.18 * Math.sin(p * 0.5); n.alien.rz = 0.10 * Math.sin(p * 1.7); n.alien.y = 0.05 * Math.sin(p * 3); n.straal.sx = 1 + 0.10 * Math.sin(t * 9); n.straal.rz = -0.10 * Math.sin(p); for (let i = 0; i < 5; i++) { const v = fr(t * 1.6 + i / 5) < 0.4 ? 1.28 : 0.86; n['l' + i].sx = n['l' + i].sy = v; }
    } });
  },
  aster() {   // asteroïde die openbarst van de diamanten
    const N = { rots: [null, 0, 1.6, 0], d0: ['rots', 0.1, 1.7, 0.6], d1: ['rots', -0.9, 2.5, 0.3], d2: ['rots', 1.1, 0.8, 0.4], ster: ['rots', 0.4, 2.2, 1.6] }, B = Rig.bones(N), IN = 0x1a0b38, RO = 0x8a78b8, CY = 0x4fe8ff, RZ = 0xff6ad8;
    const g = geoOf('aster', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), K = vlees([[-0.1, 0.20, 0, 0.80, 0.7], [0.12, 0.80, 0, 1.45, 1.1], [-0.08, 1.60, 0, 1.70, 1.25], [0.10, 2.40, 0, 1.42, 1.1], [0, 3.0, 0, 0.75, 0.65]], { seg: 11, n: 7 }); b.add(K, RO, { b: B.rots, g: 0.4 });
      for (const [x, y, a, c, z] of [[-1.05, 1.20, 0.30, 0.24, 1], [0.95, 2.30, 0.24, 0.20, 2], [-0.30, 0.52, 0.22, 0.15, 3], [-0.35, 2.82, 0.20, 0.13, 1.4]]) ink(druk([K], vlekje(x, y, a, c, 0, z, 12), { d: 0.03 }), B.rots, 0x5f4c92, 0); ink(druk([K], vlekje(0.12, 1.62, 0.86, 0.66, 0.4, 2, 14), { d: 0.04 }), B.rots, 0x35205e, 0);
      const dia = (k, x, y, z, r, c, h) => { b.add(zet(new THREE.CylinderGeometry(0, r, r * 1.25, 6), [x + Math.sin(-h) * r * 0.62, y + Math.cos(h) * r * 0.62, z], [1, 1, 0.8], [0, 0, h]), c, { b: k, g: 0, gl: 0.75 }); b.add(zet(new THREE.CylinderGeometry(r, r * 0.72, r * 0.5, 6), [x + Math.sin(h) * r * 0.25, y - Math.cos(h) * r * 0.25, z], [1, 1, 0.8], [0, 0, h]), c, { b: k, g: 0, gl: 0.45 }); };
      dia(B.d0, -0.22, 1.50, 1.10, 0.46, CY, 0.35); dia(B.d0, 0.46, 1.42, 1.16, 0.40, RZ, -0.45); dia(B.d0, 0.14, 1.90, 1.12, 0.36, 0xc8fbff, 0); dia(B.d1, -1.02, 2.70, 0.35, 0.34, RZ, 0.75); dia(B.d2, 1.42, 0.92, 0.4, 0.34, CY, -1.5);
      for (const [x, y, s] of [[-0.42, 2.02, 0.26], [0.78, 1.86, 0.20]]) { ink(streep(null, [[x - s, y, 0.004], [x, y, 0.05], [x + s, y, 0.004]], { z: 1.75 }), B.ster, 0xffffff, 1); ink(streep(null, [[x, y - s, 0.004], [x, y, 0.05], [x, y + s, 0.004]], { z: 1.76 }), B.ster, 0xffffff, 1); }
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 2, cy: 1.6, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t * 0.9 + s.ph; n.rots.rz = 0.30 * Math.sin(p * 0.7); n.rots.y = 0.16 * Math.sin(p * 1.4); const q = 1 + 0.06 * Math.sin(t * 5 + s.ph); n.d0.sx = n.d0.sy = q; n.ster.sx = n.ster.sy = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.6 + s.ph)); } });
  },
  rog() {   // sterrenrog: zweeft met trage vleugelslagen door de ruimte
    const N = { lijf: [null, 0, 0.8, 0], vV: ['lijf', -0.1, 0.9, 0.5], vA: ['lijf', -0.1, 1.0, -0.5], s1: ['lijf', -1.3, 0.8, 0], s2: ['s1', -2.1, 0.86, 0] }, B = Rig.bones(N), IN = 0x1a0b38, BL = 0x4a56e0, LI = 0xb8c4ff, GE = 0xffe25a;
    const g = geoOf('rog', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), K = vlees([[-1.5, 0.80, 0, 0.16, 0.2], [-0.9, 0.84, 0, 0.44, 0.6], [0, 0.90, 0, 0.60, 0.8], [0.9, 0.86, 0, 0.52, 0.66], [1.5, 0.80, 0, 0.26, 0.36]], { seg: 22, n: 14 }); b.add(K, BL, { b: B.lijf, g: 0.35 });
      b.add(vlees([[0.55, 0.92, 0.35, 0.40, 0.18], [-0.1, 0.62, 1.0, 0.52, 0.13], [-0.7, 0.20, 1.6, 0.30, 0.09], [-1.1, -0.16, 1.9, 0.07, 0.05]], { seg: 14, n: 10 }), 0x5c6cf4, { b: B.vV, g: 0.3 }); b.add(vlees([[0.45, 1.02, -0.35, 0.36, 0.16], [-0.1, 1.42, -0.8, 0.46, 0.12], [-0.7, 1.86, -1.2, 0.26, 0.08], [-1.05, 2.20, -1.4, 0.06, 0.05]], { seg: 14, n: 10 }), 0x3440b4, { b: B.vA, g: 0.3 });
      b.add(vlees([[-1.3, 0.80, 0, 0.15], [-2.1, 0.86, 0, 0.08]], { seg: 8, n: 5 }), BL, { b: B.s1, g: 0 }); b.add(vlees([[-2.1, 0.86, 0, 0.08], [-2.9, 1.02, 0, 0.05]], { seg: 8, n: 5 }), BL, { b: B.s2, g: 0 }); b.add(zet(bol(12, 6), [-3.0, 1.04, 0], [0.20, 0.20, 0.18]), GE, { b: B.s2, gl: 0.9, g: 0 });
      ink(druk([K], [[-0.6, 0.48], [0.4, 0.40], [1.2, 0.56], [1.42, 0.70], [0.6, 0.66], [-0.4, 0.66]], { d: 0.03 }), B.lijf, LI, 0.1); for (const [x, y, r] of [[-0.62, 1.04, 0.09], [-0.20, 1.24, 0.12], [0.24, 1.10, 0.07], [-0.95, 0.92, 0.06]]) ink(druk([K], vlekje(x, y, r, r, 0, 0, 9), { d: 0.04 }), B.lijf, GE, 0.9);
      ink(druk([K], vlekje(0.98, 1.02, 0.17, 0.20, 0, 0, 12), { d: 0.05 }), B.lijf, 0xffffff, 0.5); ink(druk([K], vlekje(1.03, 1.01, 0.09, 0.12, 0, 0, 10), { d: 0.08 }), B.lijf); ink(druk([K], vlekje(1.00, 1.07, 0.03, 0.04, 0, 0, 8), { d: 0.11 }), B.lijf, 0xffffff, 0.8); ink(streep([K], [[0.98, 0.70, 0.006], [1.18, 0.64, 0.028], [1.36, 0.72, 0.006]], { d: 0.05 }), B.lijf);
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 2, cy: 0.9, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t * 2.6 + s.ph; n.lijf.y = 0.26 * Math.sin(p); n.lijf.rz = 0.10 * Math.cos(p); n.vV.rz = 0.10 + 0.42 * Math.sin(p - 0.5); n.vA.rz = -0.10 - 0.42 * Math.sin(p - 0.5); n.s1.rz = 0.20 * Math.sin(p - 1); n.s2.rz = 0.30 * Math.sin(p - 1.8); } });
  },
  sterkwal() {   // sterrenkwal: een gloeiende hoed met een ster erop en vijf slierten; veert als de beste
    const N = { hoed: [null, 0, 1.3, 0] }; for (let i = 0; i < 5; i++) N['t' + i] = ['hoed', -0.9 + i * 0.45, 1.2, 0.2 * (i % 2 ? 1 : -1)]; const B = Rig.bones(N), IN = 0x1a0b38, RZ = 0xff6ad0, LI = 0xffc4f0, GE = 0xffe25a;
    const g = geoOf('sterkwal', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }); for (let i = 0; i < 5; i++) { const x = -0.9 + i * 0.45, z = 0.2 * (i % 2 ? 1 : -1); b.add(vlees([[x, 1.25, z, 0.15], [x + 0.14, 0.75, z, 0.12], [x - 0.10, 0.25, z, 0.10], [x + 0.10, -0.25 - 0.25 * (i % 2), z, 0.05]], { seg: 8, n: 9 }), i % 2 ? 0x8f5cf0 : 0xb884ff, { b: B['t' + i], g: 0, gl: 0.2 }); }
      const K = vlees([[0, 1.10, 0, 1.42, 1.0], [0, 1.40, 0, 1.50, 1.05], [0, 1.95, 0, 1.22, 0.9], [0, 2.38, 0, 0.62, 0.5]], { seg: 30, n: 14, k0: 0.2 }); b.add(K, RZ, { b: B.hoed, g: 0.3, gl: 0.15 });
      const st = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU + PI / 2, r = i % 2 ? 0.17 : 0.40; return [0.02 + Math.cos(a) * r, 1.98 + Math.sin(a) * r * 0.9]; }); ink(druk([K], st, { d: 0.04 }), B.hoed, GE, 0.9); for (const x of [-0.92, 0.94]) ink(druk([K], vlekje(x, 1.72, 0.16, 0.20, 0, 1, 10), { d: 0.03 }), B.hoed, LI, 0.4);
      for (const x of [-0.30, 0.34]) { ink(druk([K], vlekje(x, 1.38, 0.10, 0.14, 0, 0, 10), { d: 0.05 }), B.hoed); ink(druk([K], vlekje(x + 0.03, 1.43, 0.035, 0.045, 0, 0, 8), { d: 0.08 }), B.hoed, 0xffffff, 0.8); } ink(streep([K], [[-0.10, 1.26, 0.006], [0.02, 1.20, 0.026], [0.14, 1.26, 0.006]], { d: 0.05 }), B.hoed);
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.6, cy: 1.5, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t * 2.8 + s.ph, q = Math.sin(p); n.hoed.y = 0.24 * Math.sin(p - 0.9); n.hoed.sx = n.hoed.sz = 1 + 0.08 * q; n.hoed.sy = 1 - 0.10 * q; for (let i = 0; i < 5; i++) n['t' + i].rz = 0.22 * Math.sin(p - 0.8 - i * 0.5) + (i - 2) * 0.05 * (1 + q); } });
  },
  portaal() {   // sterrenpoort: een draaiende krans met een kolk erin
    const N = { ring: [null, 0, 1.7, 0], kolk: ['ring', 0, 1.7, 0], kern: ['ring', 0, 1.7, 0.2], st: ['ring', 0, 1.7, 0.3] }, B = Rig.bones(N), PA = 0x8a4cf0, CY = 0x6ff4ff;
    const g = geoOf('portaal', (b) => {
      b.add(zet(new THREE.TorusGeometry(1.45, 0.26, 12, 40), [0, 1.7, 0], [0.80, 1.1, 0.7]), PA, { b: B.ring, g: 0.3 }); b.add(zet(bol(34, 8), [0, 1.7, -0.25], [1.06, 1.46, 0.12]), 0x24105a, { b: B.ring, g: 0, gl: 0.3 });
      for (let a = 0; a < 3; a++) b.add(vlees(Array.from({ length: 9 }, (_, i) => { const u = i / 8, h = a * TAU / 3 + u * 3.6, r = 0.14 + 0.86 * u; return [Math.cos(h) * r, 1.7 + Math.sin(h) * r, 0, 0.04 + 0.13 * Math.sin(PI * Math.min(1, u * 1.1)), 0.05]; }), { seg: 8, n: 18 }), a ? 0xb884ff : CY, { b: B.kolk, g: 0, gl: 0.8 });
      b.add(zet(bol(16, 7), [0, 1.7, 0.1], [0.24, 0.24, 0.1]), 0xffffff, { b: B.kern, g: 0, gl: 1 }); for (let i = 0; i < 6; i++) { const h = i / 6 * TAU; b.add(zet(new THREE.OctahedronGeometry(0.20), [Math.cos(h) * 1.17, 1.7 + Math.sin(h) * 1.60, 0.2], [1, 1.3, 0.6]), i % 2 ? 0xffe25a : CY, { b: B.st, g: 0, gl: 0.8 }); }
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.8, cy: 1.7, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t + s.ph; n.ring.y = 0.14 * Math.sin(p * 1.7); n.ring.rz = 0.07 * Math.sin(p * 1.2); n.kolk.rz = -t * 3.2; n.kolk.sy = 1.3; n.kern.sx = n.kern.sy = 1 + 0.25 * Math.sin(t * 8); n.st.sx = n.st.sy = 1 + 0.03 * Math.sin(t * 5); } });
  },
  maanling() {   // bewoner van de kapotte maan, op zijn eigen brokje met een vlaggetje
    const N = { brok: [null, 0, 0.6, 0], lijf: ['brok', -0.1, 1.2, 0], kop: ['lijf', -0.1, 1.9, 0], arm: ['lijf', 0.34, 1.75, 0.3], vlag: ['brok', 1.0, 1.2, 0] }, B = Rig.bones(N), IN = 0x1a0b38, MA = 0xe2cfd8, PA = 0xa98ad0, GR = 0x5fd6b4, OR = 0xff7a1e;
    const g = geoOf('maanling', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), M = vlees([[0.1, -0.35, 0, 0.35, 0.3], [-0.05, 0.10, 0, 1.0, 0.7], [0, 0.65, 0, 1.45, 0.95], [0, 1.02, 0, 1.36, 0.9]], { seg: 11, n: 6, k1: 0.15 }); b.add(M, MA, { b: B.brok, g: 0.4 }); for (const [x, y, a, c] of [[-0.70, 0.66, 0.24, 0.17], [0.55, 0.36, 0.20, 0.15], [0.98, 0.80, 0.14, 0.10]]) ink(druk([M], vlekje(x, y, a, c, 0, 1, 11), { d: 0.03 }), B.brok, PA); ink(streep([M], [[-0.25, 0.80, 0.02], [-0.10, 0.45, 0.06], [-0.22, 0.10, 0.04], [0.0, -0.15, 0.006]], { d: 0.05 }), B.brok, OR, 0.9);
      const L = vlees([[-0.1, 1.08, 0.05, 0.40, 0.34], [-0.1, 1.42, 0.05, 0.42, 0.36], [-0.1, 1.78, 0.05, 0.30, 0.26]], { seg: 18, n: 8 }); b.add(L, GR, { b: B.lijf, g: 0.3 });
      const K = vlees([[-0.1, 1.80, 0.08, 0.46, 0.38], [-0.1, 2.10, 0.08, 0.62, 0.46], [-0.1, 2.42, 0.08, 0.48, 0.38]], { seg: 24, n: 10 }); b.add(K, GR, { b: B.kop, g: 0.3 }); for (const q of [-1, 1]) { b.add(vlees([[-0.1 + q * 0.34, 2.46, 0, 0.13], [-0.1 + q * 0.52, 2.86, 0, 0.16], [-0.1 + q * 0.50, 3.12, 0, 0.05]], { seg: 9, n: 6 }), 0x3fae94, { b: B.kop, g: 0 }); ink(druk([K], vlekje(-0.06 + q * 0.23, 2.16, 0.15, 0.18, 0, 0, 12), { d: 0.04 }), B.kop, 0xffffff, 0.5); ink(druk([K], vlekje(-0.02 + q * 0.23, 2.15, 0.08, 0.11, 0, 0, 10), { d: 0.07 }), B.kop); }
      b.add(zet(bol(12, 6), [-0.02, 1.98, 0.52], [0.11, 0.08, 0.08]), 0xff9ab0, { b: B.kop, g: 0 }); ink(streep([K], [[-0.16, 1.88, 0.006], [0, 1.82, 0.028], [0.16, 1.89, 0.006]], { d: 0.05 }), B.kop); b.add(vlees([[0.22, 1.66, 0.3, 0.12], [0.55, 1.90, 0.32, 0.10], [0.66, 2.22, 0.32, 0.12]], { seg: 9, n: 6 }), GR, { b: B.arm, g: 0 });
      b.add(vlees([[1.0, 0.95, 0, 0.05], [1.0, 2.55, 0, 0.045]], { seg: 6, n: 2 }), 0x4a2a5a, { b: B.vlag, g: 0 }); b.add(zet(new THREE.BoxGeometry(0.78, 0.50, 0.06), [1.42, 2.28, 0]), 0xff4a5a, { b: B.vlag, g: 0 }); b.add(zet(bol(12, 5), [1.42, 2.28, 0.05], [0.15, 0.15, 0.03]), 0xfff3d0, { b: B.vlag, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.7, cy: 1.4, anim(n, dt, t, k, s) { s.ph ??= Math.random() * 6; const p = t * 1.4 + s.ph; n.brok.rz = 0.13 * Math.sin(p); n.brok.y = 0.20 * Math.sin(p * 0.9 + 1); n.lijf.sy = 1 + 0.04 * Math.sin(p * 3); n.kop.rz = 0.10 * Math.sin(p * 1.6); n.arm.rz = 0.5 * Math.sin(t * 8); n.vlag.rz = 0.05 * Math.sin(p * 2); } });
  },
  ballon() {   // luchtballon van een vliegenzwamhoed, met een mandje vol biljetten eronder
    const N = { bol: [null, 0, 1.6, 0], mand: ['bol', 0, 1.35, 0] }, B = Rig.bones(N), IN = 0x1a0b38, RO = 0xff3b4a, WI = 0xffffff, BR = 0xa9683a;
    const g = geoOf('ballon', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), P = [[0, 1.62, 0, 0.34], [0, 2.02, 0, 0.72], [0, 2.62, 0, 1.18], [0, 3.22, 0, 1.30], [0, 3.72, 0, 0.98]], q = { seg: 34, n: 22, k0: 0.1, k1: 0.55 }, H = vlees(P, q);
      b.add(H, RO, { b: B.bol, g: 0.3 });
      for (const [x, y, rx, ry, z] of [[-0.10, 3.36, 0.34, 0.30, 1], [-0.84, 2.98, 0.20, 0.25, 2], [0.72, 3.18, 0.22, 0.27, 3.1], [0.30, 2.62, 0.21, 0.18, 1.7], [-0.40, 2.48, 0.15, 0.13, 2.6], [-0.52, 3.86, 0.20, 0.11, 0.8], [0.42, 3.90, 0.16, 0.09, 2.2], [0.86, 2.62, 0.09, 0.12, 1.1]]) ink(druk([H], vlekje(x, y, rx, ry, 0, z, 12), { d: 0.03 }), B.bol, WI, 0.2);
      const kr = vlees([[0, 1.50, 0, 0.30], [0, 1.66, 0, 0.36], [0, 1.80, 0, 0.44]], { seg: 24, n: 5, k0: 0.1, k1: 0.1 }); b.add(kr, 0xfff0d8, { b: B.bol, g: 0.2 });
      for (const x of [-0.28, 0.28]) b.add(vlees([[x, 1.56, 0.12, 0.028], [x * 1.25, 1.0, 0.12, 0.028]], { seg: 6, n: 2 }), IN, { b: B.mand, g: 0 });
      const M = vlees([[0, 0.22, 0, 0.30, 0.28], [0, 0.44, 0, 0.42, 0.36], [0, 0.86, 0, 0.47, 0.40]], { seg: 22, n: 6, k0: 0.25, k1: 0 }); b.add(M, BR, { b: B.mand, g: 0.3 });
      for (const y of [0.46, 0.66]) ink(streep([M], [[-0.40, y, 0.010], [-0.1, y - 0.035, 0.026], [0.2, y - 0.03, 0.026], [0.41, y, 0.010]], { sch: 1 }), B.mand, BR); b.add(vlees([[-0.50, 0.88, 0.10, 0.075, 0.30], [0, 0.85, 0.16, 0.085, 0.34], [0.50, 0.88, 0.10, 0.075, 0.30]], { seg: 10, n: 8 }), 0xc89060, { b: B.mand, g: 0 });
      for (const [x, y, r] of [[-0.24, 1.02, 0.35], [0.05, 1.10, -0.12], [0.30, 1.00, -0.42]]) { b.add(zet(new THREE.BoxGeometry(0.40, 0.24, 0.05), [x, y, 0.02], 1, [0, 0, r]), 0x35b85a, { b: B.mand, g: 0 }); ink(zet(new THREE.BoxGeometry(0.13, 0.245, 0.06), [x, y, 0.025], 1, [0, 0, r]), B.mand, 0xfff0d8); }
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.4, cy: 2.4, anim(n, dt, t, k, s) { const p = s.ph || 0; n.bol.y = 0.16 * Math.sin(t * 1.3 + p); n.bol.rz = 0.045 * Math.sin(t * 0.9 + p); n.bol.sx = n.bol.sz = 1 + 0.018 * Math.sin(t * 2.1 + p); n.mand.rz = 0.13 * Math.sin(t * 0.9 + p - 0.9); } });
  },
  walvis() {   // wolkenwalvis: zwemt hoog tussen de wolken met mos en paddenstoelen op zijn rug; in zijn spuitgat past precies één Snuf
    const N = { lijf: [null, 0, 1.8, 0], s1: ['lijf', -2.3, 2.0, 0], s2: ['s1', -4.1, 2.45, 0], vV: ['lijf', 0.5, 1.0, -0.9], vN: ['lijf', 1.0, 0.95, 1.2], keel: ['lijf', 2.6, 1.50, 0], oog: ['lijf', 2.95, 2.0, 1.3], lid: ['lijf', 2.95, 2.0, 1.36], mond: ['lijf', 3.3, 1.35, 1.2], gat: ['lijf', 0.8, 3.45, 0], w1: ['lijf', -1.2, 0.45, 0.8], w2: ['lijf', 1.6, 0.1, 0.9] }, B = Rig.bones(N), IN = 0x1a0b38, BL = 0x5f9cff, DB = 0x3f74e0, CR = 0xfff0d2, WI = 0xffffff;
    const g = geoOf('walvis', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), H = vlees([[4.05, 1.80, 0, 1.12, 1.0], [3.2, 1.90, 0, 1.45, 1.30], [1.4, 1.92, 0, 1.70, 1.45], [-0.6, 1.92, 0, 1.45, 1.20], [-2.4, 2.05, 0, 0.85, 0.70]], { seg: 28, n: 16 }); b.add(H, BL, { b: B.lijf, g: 0.4 });
      b.add(vlees([[-1.9, 2.02, 0, 0.92, 0.72], [-3.2, 2.2, 0, 0.55, 0.42], [-4.2, 2.45, 0, 0.32, 0.26]], { seg: 18, n: 9 }), BL, { b: B.s1, g: 0.4 });
      b.add(zet(blad([[-4.0, 2.40], [-4.5, 2.95], [-5.3, 3.65], [-5.9, 3.80], [-5.6, 3.10], [-4.9, 2.45], [-5.5, 1.95], [-5.8, 1.45], [-5.1, 1.50], [-4.4, 2.00]], 0.12), [0, 0, 0]), DB, { b: B.s2, g: 0.3 });
      for (const [k, z, q] of [['vV', -1.0, 0.85], ['vN', 1.35, 1]]) b.add(blad([[1.35, 1.05], [0.95, 1.25], [0.35, 0.95], [-0.45, 0.05], [-0.85, -0.65], [-0.30, -0.60], [0.55, -0.05], [1.20, 0.55]].map(([x, y]) => [x * q - (z < 0 ? 0.5 : 0), y]), 0.12, z), DB, { b: B[k], g: 0.3 });
      const K = zet(bol(30, 8), [2.55, 1.02, 0.35], [1.75, 0.92, 1.15]); b.add(K, CR, { b: B.keel, g: 0.3 }); for (const [y, l] of [[1.20, 1.45], [0.92, 1.40], [0.66, 1.20], [0.42, 0.85]]) ink(streep([K], [[2.55 - l, y + 0.02, 0.006], [2.55, y - 0.10, 0.030], [2.55 + l, y + 0.04, 0.006]], { d: 0.04 }), B.keel, 0xc08a5a);
      const F = [H]; ink(druk(F, vlekje(2.95, 2.05, 0.27, 0.31, 0, 0, 10), { d: 0.05 }), B.oog); ink(druk(F, vlekje(2.95, 2.05, 0.21, 0.25, 0, 0, 10), { d: 0.07 }), B.oog, WI, 0.5); ink(druk(F, vlekje(3.02, 2.03, 0.12, 0.16, 0, 0, 9), { d: 0.09 }), B.oog); ink(druk(F, vlekje(3.05, 2.10, 0.045, 0.055, 0, 0, 7), { d: 0.11 }), B.oog, WI, 0.6);
      ink(streep(F, [[2.60, 2.32, 0.010], [2.90, 2.46, 0.045], [3.28, 2.34, 0.012]], { d: 0.06 }), B.lid); ink(streep(F, [[2.55, 1.62, 0.010], [3.1, 1.36, 0.040], [3.8, 1.42, 0.040], [4.5, 1.78, 0.012]], { d: 0.12 }), B.mond); ink(druk(F, vlekje(2.45, 1.72, 0.22, 0.12, 0, 0, 8), { d: 0.05 }), B.lijf, 0xff8fb4, 0.2);
      for (const [x, y, rx, ry] of [[-0.6, 2.9, 0.30, 0.16], [0.1, 2.6, 0.18, 0.12], [-1.3, 2.55, 0.20, 0.13], [2.0, 3.05, 0.26, 0.13]]) ink(druk(F, vlekje(x, y, rx, ry, 0, 2, 10), { d: 0.03 }), B.lijf, 0x9cc6ff, 0.2);
      b.add(zet(new THREE.TorusGeometry(0.62, 0.20, 10, 24), [0.8, 3.52, 0], [1, 0.55, 1], [PI / 2, 0, 0]), DB, { b: B.gat, g: 0.3 }); b.add(zet(bol(20, 6), [0.8, 3.50, 0], [0.55, 0.10, 0.5]), 0x12103a, { b: B.gat, g: 0 });
      b.add(zet(bol(20, 6), [-0.75, 3.20, 0.1], [0.75, 0.24, 0.6], [0, 0, 0.16]), 0x46c06a, { b: B.lijf, g: 0.2 }); for (const [x, y, h, r, c] of [[-0.95, 3.25, 0.55, 0.36, 0xf03a48], [-0.38, 3.36, 0.34, 0.24, 0xffc23a]]) { b.tube(CR, [[x, y, 0.1, 0.10], [x - 0.04, y + h, 0.1, 0.08]], { b: B.lijf, seg: 8 }); b.add(new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, PI * 0.55), c, { b: B.lijf, p: [x - 0.04, y + h - 0.05, 0.1], s: [r, r * 0.8, r], g: 0.3 }); }
      for (const [k, x, y, q] of [['w1', -1.2, 0.45, 1], ['w2', 1.6, 0.05, 0.9]]) for (const [dx, dy, r] of [[-0.95, 0, 0.42], [-0.3, 0.16, 0.58], [0.45, 0.10, 0.50], [1.0, -0.04, 0.34]]) b.add(zet(bol(16, 5), [x + dx * q, y + dy, 0.95], [r * q, r * 0.72 * q, 0.4]), 0xf2eeff, { b: B[k], g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 2.4, cy: 1.9, anim(n, dt, t, k, s, q) {      // pomp: q.q = hoe vol hij zit. spuit: alles eruit
      const vol = s.action === 'pomp' ? q.q || 0 : 0, sp = s.action === 'spuit', p = t * 1.9 + (s.ph || 0), v = sp ? Math.exp(-k * 4) * Math.cos(k * 17) : 0; s.vol = (s.vol || 0) + (vol - (s.vol || 0)) * Math.min(1, dt * 14); const o = s.vol, tr = o * o * Math.sin(t * 60) * 0.03;
      n.lijf.rz = 0.045 * Math.sin(p) - 0.05 * o; n.lijf.y = 0.14 * Math.sin(p - 0.7) - 0.45 * v; n.lijf.sy = 1 + 0.17 * o - 0.20 * v + tr; n.lijf.sx = 1 + 0.06 * o + 0.10 * v - tr; n.keel.sx = 1 + 0.16 * o; n.keel.sy = 1 + 0.75 * o - 0.25 * v; n.keel.y = -0.04 * o; n.mond.y = 0.10 * o;
      n.s1.rz = 0.13 * Math.sin(p - 0.9) + 0.35 * v; n.s2.rz = 0.24 * Math.sin(p - 1.7) + 0.5 * v; n.vN.rz = 0.20 * Math.sin(p - 0.4) - 0.6 * o + 0.8 * v; n.vV.rz = 0.20 * Math.sin(p) - 0.5 * o + 0.8 * v; n.gat.sx = 1 + 0.18 * o * Math.sin(t * 34) + (sp ? 0.35 * Math.exp(-k * 3) : 0); n.gat.sy = 1 + 0.25 * o;
      n.oog.sy = sp && k < 0.9 ? 0.12 : o > 0.85 ? 1.22 : fr(t / 4.3 + (s.ph || 0)) > 0.96 ? 0.12 : 1; n.oog.sx = o > 0.85 ? 1.12 : 1; n.lid.y = 0.16 * o; n.mond.sx = 1 - 0.35 * o; n.mond.sy = 1 + 0.4 * o; n.w1.x = 0.14 * Math.sin(p * 0.7); n.w2.x = 0.12 * Math.sin(p * 0.8 + 2); n.w1.y = 0.06 * Math.sin(p * 1.1); n.w2.y = -0.3 * o;
    } });
  },
  bolkikker() {   // kikker die zich volgezogen heeft met lucht: een buik als een ballon, zijn kop bovenop geduwd, voetjes eronder, en aan een touwtje hangt een paddenstoelmannetje
    const CY = 2.77, R = 2.55, N = { lijf: [null, 0, CY, 0], buik: ['lijf', 0, CY, 0], kop: ['lijf', 0, 5.06, 0.2], oL: ['kop', -0.26, 5.28, 0.3], oR: ['kop', 0.28, 5.28, 0.3], pL: ['oL', -0.28, 5.42, 0.6], pR: ['oR', 0.30, 5.41, 0.6], aL: ['lijf', -2.44, 3.10, 0.3], hL: ['aL', -2.66, 3.00, 0.3], aR: ['lijf', 2.44, 3.10, 0.3], hR: ['aR', 2.66, 3.00, 0.3], bL: ['lijf', -0.66, 0.44, 0.3], vL: ['bL', -0.76, 0.22, 0.3], bR: ['lijf', 0.70, 0.44, 0.3], vR: ['bR', 0.80, 0.22, 0.3], touw: ['lijf', 0, 0.30, 0], pop: ['touw', 0, -1.20, 0], xL: ['pop', -0.16, -3.12, 0], xR: ['pop', 0.18, -3.12, 0] }, B = Rig.bones(N), IN = 0x1a0b38, GR = 0x3cc45a, LI = 0xe6f77a, WI = 0xffffff, RZ = 0xff4f86, RO = 0xf0324a, HU = 0xffe0b8, OR = 0xff8a2a;
    const g = geoOf('bolkikker', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      // buik: strak als een ballon, het vel is zo ver uitgerekt dat het licht wordt
      const H = zet(bol(44, 10), [0, CY, 0], [R, R * 0.96, R * 0.86]); b.add(H, GR, { b: B.buik, g: 0.25 }); const BU = zet(bol(44, 10), [0.03, CY - 0.12, 0.80], [R * 0.88, R * 0.84, R * 0.80]); b.add(BU, LI, { b: B.buik, g: 0.25 });
      for (const [x, y, dx, dy] of [[-1.86, 2.10, 0.46, 0.05], [-1.98, 2.78, 0.44, -0.02], [-1.74, 3.42, 0.42, -0.08], [1.92, 2.10, -0.46, 0.05], [2.04, 2.78, -0.44, -0.02], [1.80, 3.42, -0.42, -0.08], [-1.12, 1.12, 0.20, 0.34], [-0.38, 0.84, 0.06, 0.38], [0.44, 0.84, -0.06, 0.38], [1.18, 1.12, -0.20, 0.34]]) ink(streep([BU], [[x, y, 0.040], [x + dx * 0.55, y + dy * 0.55, 0.024], [x + dx, y + dy, 0.003]], { d: 0.04 }), B.buik, 0x7ab84a);
      ink(druk([BU], vlekje(-0.94, 3.78, 0.48, 0.22, 0.72, 0, 12), { d: 0.05 }), B.buik, WI, 0.8); ink(druk([BU], vlekje(-1.52, 3.16, 0.13, 0.17, 0.4, 0, 8), { d: 0.05 }), B.buik, WI, 0.8); ink(streep([BU], [[-0.12, 1.88, 0.02], [0.03, 1.76, 0.06], [0.18, 1.88, 0.02]], { d: 0.05 }), B.buik, 0x7ab84a);
      // kop: piepklein, als het knoopje bovenop een ballon
      const K = zet(bol(26, 7), [0, 5.14, 0.10], [0.62, 0.33, 0.54]); b.add(K, GR, { b: B.kop, g: 0.2 });
      for (const x of [-0.45, 0.47]) { const W = zet(bol(20, 6), [x, 5.08, 0.34], [0.25, 0.21, 0.23]); b.add(W, GR, { b: B.kop, g: 0.2 }); ink(druk([W], vlekje(x + (x < 0 ? -0.03 : 0.03), 5.06, 0.12, 0.09, 0, 0, 10), { d: 0.03 }), B.kop, RZ, 0.2); }
      ink(streep([K], [[-0.18, 5.07, 0.014], [-0.08, 5.03, 0.034], [0.02, 5.07, 0.034], [0.12, 5.03, 0.034], [0.22, 5.07, 0.014]], { d: 0.05 }), B.kop);
      // kleine kraaloogjes die benauwd rondkijken
      for (const [o, p, x, y, r, px] of [['oL', 'pL', -0.27, 5.41, 0.25, 0.01], ['oR', 'pR', 0.29, 5.40, 0.235, 0.02]]) {
        const u = x < 0 ? -1 : 1; b.add(zet(bol(20, 6), [x - u * 0.02, y - 0.09, 0.14], [r * 1.10, r * 0.92, r]), GR, { b: B[o], g: 0.2 }); const O = zet(bol(24, 7), [x, y, 0.30], [r, r * 1.02, r]); b.add(O, WI, { b: B[o], g: 0 });
        ink(druk([O], vlekje(x + px, y + 0.01, 0.088, 0.100, 0, 0, 10), { d: 0.04 }), B[p]); ink(druk([O], vlekje(x + px + 0.03, y + 0.045, 0.030, 0.034, 0, 0, 8), { d: 0.06 }), B[p], WI, 0.6);
      }
      // spartelpootjes met zwemvliezen
      const poot = (k, v, P, V, r, T) => { b.add(vlees([[...P, r], [(P[0] + V[0]) / 2, (P[1] + V[1]) / 2, P[2], r * 0.86], [...V, r * 0.72]], { seg: 14, n: 6 }), GR, { b: B[k], g: 0.2 }); for (const [dx, dy] of T) { b.add(vlees([[...V, r * 0.66], [V[0] + dx * 0.6, V[1] + dy * 0.6, V[2], r * 0.42], [V[0] + dx, V[1] + dy, V[2], r * 0.36]], { seg: 10, n: 5 }), GR, { b: B[v], g: 0 }); b.add(zet(bol(12, 4), [V[0] + dx, V[1] + dy, V[2] + 0.02], [r * 0.56, r * 0.56, r * 0.5]), LI, { b: B[v], g: 0 }); } };
      poot('aL', 'hL', [-2.38, 3.12, 0.3], [-2.68, 2.99, 0.3], 0.13, [[-0.19, 0.10], [-0.23, -0.05], [-0.12, -0.18]]); poot('aR', 'hR', [2.38, 3.12, 0.3], [2.68, 2.99, 0.3], 0.13, [[0.19, 0.10], [0.23, -0.05], [0.12, -0.18]]);
      poot('bL', 'vL', [-0.64, 0.50, 0.3], [-0.78, 0.18, 0.3], 0.15, [[-0.28, -0.01], [-0.24, -0.14], [-0.07, -0.19]]); poot('bR', 'vR', [0.68, 0.50, 0.3], [0.82, 0.18, 0.3], 0.15, [[0.28, -0.01], [0.24, -0.14], [0.07, -0.19]]);
      // touwtje en het paddenstoelmannetje dat eraan hangt
      b.add(vlees([[0, 0.45, 0, 0.045], [0.03, -0.5, 0, 0.045], [0, -1.55, 0, 0.045]], { seg: 7, n: 8 }), 0xfff1cf, { b: B.touw, g: 0 });
      const X = B.pop; for (const u of [-1, 1]) { b.add(vlees([[u * 0.28, -2.70, -0.10, 0.10], [u * 0.52, -2.20, -0.62, 0.10], [u * 0.30, -1.62, -0.40, 0.10], [u * 0.05, -1.26 + u * 0.09, 0.02, 0.09]], { seg: 10, n: 12 }), 0x7a3ad0, { b: X, g: 0 }); b.add(zet(bol(14, 5), [u * 0.04, -1.24 + u * 0.10, 0.14], [0.14, 0.13, 0.13]), HU, { b: X, g: 0 }); }
      const L = zet(bol(24, 7), [0, -2.86, 0], [0.38, 0.44, 0.34]); b.add(L, 0x7a3ad0, { b: X, g: 0.2 }); for (const y of [-2.76, -3.00]) ink(streep([L], [[-0.36, y, 0.05], [0, y - 0.03, 0.055], [0.36, y, 0.05]], { d: 0.02 }), X, 0xffcf2e);
      for (const [k, x] of [['xL', -0.16], ['xR', 0.18]]) { b.add(vlees([[x, -3.12, 0, 0.12], [x * 1.1, -3.52, 0, 0.10]], { seg: 9, n: 4 }), HU, { b: B[k], g: 0 }); b.add(zet(bol(14, 5), [x * 1.1 + 0.05, -3.62, 0.04], [0.20, 0.13, 0.14]), RO, { b: B[k], g: 0 }); }
      const F = zet(bol(24, 7), [0.02, -2.34, 0.10], [0.44, 0.36, 0.38]); b.add(F, HU, { b: X, g: 0.1 }); const C = vlees([[0, -2.26, 0, 0.80, 0.62], [0, -2.10, 0, 0.84, 0.66], [0, -1.86, 0, 0.66, 0.52], [0, -1.68, 0, 0.30, 0.26]], { seg: 28, n: 12, k0: 0.1, k1: 0.5 }); b.add(C, OR, { b: X, g: 0.3 });
      for (const [x, y, rx, ry] of [[-0.40, -2.02, 0.15, 0.12], [0.16, -1.88, 0.16, 0.12], [0.54, -2.08, 0.10, 0.10]]) ink(druk([C], vlekje(x, y, rx, ry, 0, 1, 10), { d: 0.04 }), X, WI, 0.2);
      for (const x of [-0.13, 0.19]) { ink(druk([F], vlekje(x, -2.32, 0.105, 0.125, 0, 0, 10), { d: 0.03 }), X, WI); ink(druk([F], vlekje(x + 0.02, -2.30, 0.045, 0.055, 0, 0, 8), { d: 0.05 }), X); } b.add(zet(bol(14, 5), [0.04, -2.44, 0.46], [0.13, 0.10, 0.12]), 0xff9a7a, { b: X, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 2.7, cy: CY, anim(n, dt, t, k, s) {
      // hij hapt steeds een teug lucht: de buik schiet een stukje op, zakt wat terug, en weer. Komt Snuf eraan, dan pompt hij zich tot barstens toe vol en staat hij te trillen
      const doel = s.action === 'bang' ? 1 : 0; s.bg = (s.bg || 0) + (doel - (s.bg || 0)) * Math.min(1, dt * 7); const g = s.bg, p = s.ph || 0, w = t * 13 + p + (s.wx = (s.wx || 0) + dt * 13 * g), a = 1 + 0.25 * g, z = Math.sin(t * 2.0 + p);
      const fa = ((t * (0.9 + 1.6 * g) + p) % 1 + 1) % 1, hap = fa < 0.22 ? sst(0, 0.22, fa) : 1 - sst(0.22, 1, fa), tr = (0.004 + 0.026 * g) * Math.sin(t * 78), sw = (i, d = 0) => Math.sin(w * (1 + 0.07 * i) - d + i * 1.9);
      const bx = 0.90 + 0.09 * hap + 0.21 * g + tr, by = 0.91 + 0.07 * hap + 0.17 * g - tr, top = (by - 1) * R * 0.96, zij = (bx - 1) * R;
      n.lijf.rz = 0.09 * Math.sin(t * 1.3 + p); n.lijf.y = 0.18 * Math.sin(t * 1.7 + p); n.buik.sx = bx; n.buik.sy = by; n.buik.sz = bx;
      n.kop.y = top + 0.24; n.kop.z = 0.5; n.kop.sx = 1 + 0.10 * g + 0.05 * hap; n.kop.sy = 1 + 0.16 * hap * (1 - g) - 0.10 * g; n.kop.rz = 0.04 * z + tr;
      n.oL.sx = n.oL.sy = 0.95 + 0.08 * hap + 0.12 * g + tr; n.oR.sx = n.oR.sy = 0.95 + 0.08 * hap + 0.14 * g - tr; n.pL.x = 0.05 * Math.sin(t * 1.3 + p) - 0.07 * g; n.pR.x = 0.05 * Math.sin(t * 1.3 + p) - 0.07 * g; n.pL.sx = n.pL.sy = n.pR.sx = n.pR.sy = 1 - 0.25 * g;
      n.aL.x = -zij - 0.07; n.aR.x = zij + 0.07; n.bL.y = n.bR.y = -top; n.aL.rz = 0.7 * a * sw(0); n.hL.rz = 0.7 * a * sw(0, 1.1); n.aR.rz = 0.7 * a * sw(1); n.hR.rz = 0.7 * a * sw(1, 1.1); n.bL.rz = 0.6 * a * sw(2); n.vL.rz = 0.8 * a * sw(2, 1.2); n.bR.rz = 0.6 * a * sw(3); n.vR.rz = 0.8 * a * sw(3, 1.2);
      n.touw.y = -top; n.touw.rz = 0.16 * Math.sin(t * 1.9 + p - 0.8) - n.lijf.rz; n.pop.rz = 0.14 * Math.sin(t * 1.9 + p - 1.7); n.xL.rz = 0.45 * Math.sin(t * 5.2 + p) * (1 + g); n.xR.rz = 0.45 * Math.sin(t * 5.2 + p + 2.4) * (1 + g);
    } });
  },
  kwal() {   // zweefkwal: een bolle glimmende koepel waar je op veert, met slierten die nadeinen
    const N = { kop: [null, 0, 1.0, 0], oog: ['kop', 0.1, 0.92, 0.9], t0: ['kop', -0.78, 0.80, 0], t1: ['kop', -0.28, 0.72, 0.1], t2: ['kop', 0.26, 0.72, 0.1], t3: ['kop', 0.76, 0.80, 0] }, B = Rig.bones(N), IN = 0x1a0b38, CY = 0x2ff0dc, RZ = 0xff5cae, WI = 0xffffff;
    const g = geoOf('kwal', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      const H = vlees([[0, 0.72, 0, 1.22, 0.95], [0, 0.98, 0, 1.24, 0.96], [0, 1.30, 0, 1.06, 0.84], [0, 1.58, 0, 0.72, 0.60]], { seg: 36, n: 14, k0: 0.12, k1: 0.55 }); b.add(H, CY, { b: B.kop, g: 0.5 });
      for (const [x, y, rx, ry, z] of [[-0.55, 1.36, 0.15, 0.12, 1], [-0.12, 1.62, 0.18, 0.10, 2], [0.42, 1.48, 0.14, 0.12, 3], [0.84, 1.12, 0.11, 0.13, 1.6]]) ink(druk([H], vlekje(x, y, rx, ry, 0, z, 10), { d: 0.03 }), B.kop, RZ, 0.4);
      for (let i = 0; i < 7; i++) { const x = -1.02 + i * 0.34; b.add(zet(bol(16, 5), [x, 0.70 + 0.05 * Math.abs(i - 3) * 0.6, 0.10], [0.22, 0.17, 0.5]), RZ, { b: B.kop, g: 0.3 }); }
      for (const x of [-0.24, 0.36]) { ink(druk([H], vlekje(x, 1.02, 0.105, 0.150, 0, 0, 10), { d: 0.04 }), B.oog); ink(druk([H], vlekje(x + 0.035, 1.075, 0.036, 0.046, 0, 0, 8), { d: 0.06 }), B.oog, WI, 0.6); } ink(streep([H], [[-0.05, 0.885, 0.005], [0.06, 0.855, 0.020], [0.17, 0.885, 0.005]], { d: 0.04 }), B.oog);
      for (const [k, x, y, l, r, c] of [['t0', -0.80, 0.68, 1.05, 0.13, CY], ['t1', -0.28, 0.62, 1.35, 0.15, RZ], ['t2', 0.26, 0.62, 1.20, 0.15, CY], ['t3', 0.78, 0.68, 0.95, 0.13, RZ]]) b.add(vlees([[x, y, 0, r], [x + 0.10, y - l * 0.35, 0, r * 0.85], [x - 0.10, y - l * 0.70, 0, r * 0.6], [x + 0.06, y - l, 0, r * 0.2]], { seg: 12, n: 12 }), c, { b: B[k], g: 0.3 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.5, cy: 0.9, anim(n, dt, t, k, s) {
      const bo = s.action === 'boing', v = (d) => (bo && k > d ? Math.exp(-(k - d) * 4.6) * Math.cos((k - d) * 21) : 0), b = v(0), p = t * 2.3 + (s.ph || 0), a = Math.sin(p);
      n.kop.sy = 1 - 0.46 * b + 0.07 * a; n.kop.sx = n.kop.sz = 1 + 0.26 * b - 0.05 * a; n.kop.y = -0.34 * b + 0.12 * Math.sin(p - 0.8); n.oog.sy = bo && k < 0.3 ? 1.3 : fr(t / 3.1 + (s.ph || 0)) > 0.95 ? 0.12 : 1;
      for (let i = 0; i < 4; i++) { const T = n['t' + i]; T.rz = 0.17 * Math.sin(p - 0.9 - i * 0.7) + 0.5 * v(0.05 + 0.02 * i) * (i < 2 ? -1 : 1); T.sy = 1 - 0.10 * a + 0.5 * v(0.08); }
    } });
  },
  wolk() {   // slaapwolk onder een lange slaapmuts: trampoline in de lucht
    const N = { lijf: [null, 0, 0.5, 0], wL: ['lijf', -1.2, 0.5, 0], wR: ['lijf', 1.45, 0.45, 0], muts: ['lijf', 0.74, 1.40, 0], punt: ['muts', 1.34, 1.90, 0], kwast: ['punt', 1.92, 1.62, 0], ogen: ['lijf', 0.22, 0.74, 1.1], wakker: ['lijf', 0.22, 0.78, 1.1], mond: ['lijf', 0.27, 0.44, 1.1] }, B = Rig.bones(N), WI = 0xffffff, IN = 0x1a0b38;
    const g = geoOf('wolk', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), bult = (k, x, y, z, rx, ry, rz) => { const q = zet(bol(28, 5), [x, y, z], [rx, ry, rz]); b.add(q, WI, { b: B[k], g: 0 }); return q; };
      // eigen omtrek: hoge kruin links van het midden, lange lage flank rechts, sliert die achteraan wegkrult, vlakke onderkant
      const L = [bult('lijf', -0.92, 0.72, -0.05, 0.80, 0.66, 0.6), bult('lijf', 0.02, 0.98, -0.1, 0.92, 0.78, 0.66), bult('lijf', 1.02, 0.78, -0.05, 0.78, 0.62, 0.6), bult('lijf', 0.20, 0.44, 0.30, 1.18, 0.58, 0.78), bult('lijf', -0.85, 0.28, 0.24, 0.70, 0.42, 0.6), bult('lijf', 1.18, 0.27, 0.24, 0.66, 0.38, 0.58)], l = bult('wL', -1.66, 0.42, 0, 0.60, 0.48, 0.5), r = bult('wR', 1.86, 0.36, 0, 0.56, 0.42, 0.5);
      b.add(vlees([[-1.60, 0.24, 0, 0.26, 0.24], [-2.10, 0.12, 0, 0.17, 0.2], [-2.46, 0.20, 0, 0.115, 0.14], [-2.58, 0.40, 0, 0.075, 0.09], [-2.42, 0.48, 0, 0.018, 0.03]], { seg: 9, n: 11, k0: 0 }), WI, { b: B.wL, g: 0 });
      // drie wolkkrullen in de schaduwkleur, verder niets
      const krul = (G, k, x, y, R, z) => { const P = []; for (let i = 0; i < 8; i++) { const u = i / 7, a = 2.5 - u * 4.6 * z, q = R * (1 - 0.72 * u); P.push([x + (z > 0 ? 1 : -1) * Math.cos(a) * q, y + Math.sin(a) * q * 0.85, 0.008 + 0.034 * Math.sin(u * PI)]); } ink(streep(G, P, { sch: 1, m: 2 }), k, WI); }; krul([L[0]], B.lijf, -0.98, 0.98, 0.25, 1); krul([r], B.wR, 1.92, 0.42, 0.20, 1); krul([l], B.wL, -1.70, 0.48, 0.19, 1);
      // slapend gezicht: zware wimpers, blosjes, een mondje dat ademt
      const F = [zet(new THREE.PlaneGeometry(4, 3), [0.2, 0.7, 1.12])]; for (const [x, s, w] of [[-0.21, -1, 0.21], [0.64, 1, 0.20]]) { ink(streep(F, [[x - w, 0.815, 0.010], [x - w * 0.55, 0.715, 0.036], [x + w * 0.1, 0.675, 0.043], [x + w * 0.65, 0.715, 0.036], [x + w, 0.80, 0.010]], { d: 0.03 }), B.ogen); for (const u of [0, 0.42]) { const h = x + s * w * (0.62 + u), y = 0.722 + u * 0.13; ink(streep(F, [[h, y, 0.020], [h + s * 0.06, y - 0.05, 0.013], [h + s * 0.12, y - 0.062, 0.003]], { d: 0.034, m: 3 }), B.ogen); } if (s < 0) ink(streep(F, [[x - s * 0.16, 1.07, 0.006], [x, 1.105, 0.024], [x + s * 0.17, 1.045, 0.005]], { d: 0.03 }), B.ogen);
        ink(druk(F, vlekje(x + s * 0.30, 0.535, 0.135, 0.068, 0, 2), { d: 0.020 }), B.lijf, 0xff8a6a, 0.3); ink(druk(F, vlekje(x, 0.80, 0.180, 0.212, 0, 0, 9), { d: 0.06, m: 3, r: 2 }), B.wakker); ink(druk(F, vlekje(x, 0.80, 0.142, 0.174, 0, 0, 9), { d: 0.085, m: 3, r: 2 }), B.wakker, 0xffffff, 0.6); ink(druk(F, vlekje(x, 0.79, 0.070, 0.085, 0, 0, 8), { d: 0.11, m: 2, r: 1 }), B.wakker); }
      ink(druk(F, vlekje(0.27, 0.44, 0.115, 0.095, 0, 3), { d: 0.030 }), B.mond, 0x8a2f52); ink(druk(F, [[0.19, 0.405], [0.27, 0.435], [0.35, 0.405], [0.31, 0.360], [0.23, 0.360]], { d: 0.042 }), B.mond, 0xff5cae);
      // slaapmuts: gevouwen rand, gestreepte zak die omvalt, kwast die blijft bungelen
      const M = [[0.70, 1.36, 0, 0.500, 0.46], [0.90, 1.66, 0, 0.415, 0.38], [1.16, 1.86, 0, 0.300, 0.28], [1.42, 1.90, 0, 0.225, 0.21]], K = [[1.24, 1.89, 0, 0.268, 0.25], [1.52, 1.90, 0, 0.198, 0.19], [1.76, 1.79, 0, 0.130, 0.13], [1.92, 1.60, 0, 0.065, 0.07]], q = { seg: 14, n: 9, k0: 0, k1: 0.8 };
      b.add(vlees(M, { ...q, tot: 0.40 }), 0x4a90ff, { b: B.muts, g: 0.2 }); b.add(vlees(M, { ...q, van: 0.40, tot: 0.62 }), 0xfff0d8, { b: B.muts, g: 0 }); b.add(vlees(M, { ...q, van: 0.62 }), 0x4a90ff, { b: B.muts, g: 0 }); b.add(vlees(K, { ...q, tot: 0.38 }), 0x4a90ff, { b: B.punt, g: 0 }); b.add(vlees(K, { ...q, van: 0.38, tot: 0.64 }), 0xfff0d8, { b: B.punt, g: 0 }); b.add(vlees(K, { ...q, van: 0.64 }), 0x4a90ff, { b: B.punt, g: 0 });
      const zak = [vlees(M, q)]; ink(streep(zak, [[1.16, 1.60, 0.005], [1.02, 1.62, 0.020], [0.92, 1.52, 0.005]], { sch: 1 }), B.muts, 0x4a90ff);
      const rand = vlees([[0.24, 1.56, 0.30, 0.10, 0.16], [0.42, 1.40, 0.62, 0.145, 0.17], [0.74, 1.26, 0.78, 0.155, 0.17], [1.06, 1.18, 0.66, 0.140, 0.17], [1.22, 1.17, 0.34, 0.10, 0.14]], { seg: 10, n: 10 }); b.add(rand, 0xfff0d8, { b: B.muts, g: 0 }); ink(streep([rand], [[0.52, 1.42, 0.005], [0.56, 1.34, 0.018], [0.55, 1.25, 0.005]], { sch: 1 }), B.muts, 0xfff0d8); ink(streep([rand], [[0.94, 1.30, 0.005], [0.95, 1.22, 0.018], [0.92, 1.13, 0.005]], { sch: 1 }), B.muts, 0xfff0d8);
      const kw = blobGeo((x, y, z) => { const a = Math.atan2(y, x), s = 1 + 0.10 * Math.abs(Math.sin(a * 4.5 + 1)) * (1 - z * z); return [x * s, y * s, z]; }, 18, 8); b.add(zet(kw, [1.95, 1.44, 0.02], [0.205, 0.215, 0.19]), 0xffcf2e, { b: B.kwast, g: 0.3 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.6, cy: 0.7, anim(n, dt, t, k, s) {
      // ademen: langzaam vollopen, sneller leeg. boing: indeuken → opveren → uittrillen; flanken en muts komen er laat achteraan
      const bo = s.action === 'boing', v = (d) => (bo && k > d ? Math.exp(-(k - d) * 5.5) * Math.cos((k - d) * 25) : 0), b = v(0), b1 = v(0.05), b2 = v(0.09), b3 = v(0.14), p = fr(t / 3.4 + (s.ph || 0)), ad = p < 0.6 ? sst(0, 0.6, p) : 1 - sst(0.6, 1, p), a = 0.05 * (ad - 0.5), dr = Math.sin(t * 1.5 + (s.ph || 0));
      n.lijf.sy = 1 - 0.50 * b + a; n.lijf.sx = n.lijf.sz = 1 + 0.24 * b - a * 0.4; n.lijf.y = -0.30 * b + 0.08 * dr; n.lijf.rz = 0.015 * Math.sin(t * 1.1); n.wL.sy = 1 + 0.5 * (b - b1) + 0.03 * dr; n.wL.y = 0.32 * (b - b1); n.wL.x = -0.10 * b1; n.wL.rz = 0.05 * Math.sin(t * 1.5 - 1.2) - 0.18 * (b - b1); n.wR.y = 0.30 * (b - b1); n.wR.x = 0.10 * b1; n.wR.rz = -0.04 * Math.sin(t * 1.5 - 0.8) + 0.15 * (b - b1);
      n.muts.rz = 0.04 * Math.sin(t * 1.5 - 0.7) - 0.30 * b1; n.muts.y = 0.25 * (b - b1); n.muts.sy = 1 + 0.25 * (b - b1); n.punt.rz = 0.10 * Math.sin(t * 1.5 - 1.5) + 0.65 * b2; n.kwast.rz = 0.22 * Math.sin(t * 1.5 - 2.2) + 0.95 * b3; n.kwast.y = -0.02 * dr;
      // even klaarwakker van de klap, dan vallen de ogen weer dicht
      const wak = bo && k > 0.03 && k < 0.62, open = wak ? back(clamp((k - 0.03) / 0.09, 0, 1)) * (1 - sst(0.50, 0.62, k)) : 0; n.wakker.sx = wak ? 1 : 0.001; n.wakker.sy = Math.max(0.001, open); n.ogen.sx = n.ogen.sy = wak ? 0.001 : 1; n.ogen.y = -0.02 * ad; const m = bo && k < 0.62 ? 1.25 + 0.4 * b : 0.45 + 0.55 * (p < 0.6 ? 0.35 : 1) * (1 - 0.5 * ad); n.mond.sx = m * (1 - 0.15 * ad); n.mond.sy = m;
    } });
  },
  hemelpijl() {   // paddenstoelmannetje dat een grote vuurpijl op zijn rug draagt, met leren riemen; een oud roestig ding vol klinknagels, met een manometer erop geschroefd
    const RY0 = 3.0, MZ = 0.52, N = { man: [null, 0, 0.36, 0], fL: ['man', 0.02, 0.46, 0.17], fR: ['man', 0.02, 0.46, -0.17], raket: [null, 0, RY0, 0], vlam: ['raket', 0, RY0 - 1.42, 0], meter: ['raket', 0, RY0 - 0.12, 0], naald: ['meter', 0, RY0 - 0.12, 0], l0: ['raket', -0.2, RY0 + 0.60, 0.43], l1: ['raket', 0, RY0 + 0.60, 0.47], l2: ['raket', 0.2, RY0 + 0.60, 0.43], hoed: ['man', 0, 1.36, 0], aN: ['man', -0.30, 0.86, 0.16], aV: ['man', 0.30, 0.86, -0.16], lid: ['man', 0.16, 1.14, 0.3], pup: ['man', 0.16, 1.05, 0.3] }, B = Rig.bones(N), IN = 0x1a0b38, HU = 0xffd0a8, BL = 0x4a90ff;
    const g = geoOf('hemelpijl', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      // mannetje: stevig lijf, opgekropen truitje, hoed platgedrukt door het gewicht
      const LP = [[-0.01, 0.40, 0, 0.25, 0.24], [0.02, 0.60, 0, 0.345, 0.33], [0.01, 0.84, 0, 0.330, 0.31], [0, 1.12, 0, 0.345, 0.32], [0, 1.44, 0, 0.28, 0.26]], lijf = vlees(LP, { seg: 20, n: 12, k0: 0 }), trui = vlees([[0.0, 0.50, 0, 0.345, 0.33], [0.02, 0.62, 0, 0.378, 0.36], [0.01, 0.76, 0, 0.352, 0.335]], { seg: 20, n: 6, k0: 0, k1: 0.12 }); b.add(vlees([[-0.01, 0.38, 0, 0.25, 0.24], [0.01, 0.52, 0, 0.335, 0.32]], { seg: 18, n: 4, k0: 0.5 }), 0x4a2a6e, { b: B.man, g: 0 }); b.add(lijf, HU, { b: B.man, g: 0.2 }); b.add(trui, BL, { b: B.man, g: 0.2 });
      ink(streep([trui], [[-0.27, 0.58, 0.005], [-0.10, 0.52, 0.016], [0.10, 0.53, 0.006]], { sch: 1 }), B.man, BL); ink(streep([trui], [[0.30, 0.66, 0.005], [0.18, 0.60, 0.014], [0.06, 0.62, 0.005]], { sch: 1 }), B.man, BL);
      const hoed = (() => { const q = lathe([[0, 1.72], [0.26, 1.72], [0.50, 1.61], [0.68, 1.42], [0.715, 1.33], [0.68, 1.275], [0.58, 1.29], [0.36, 1.36], [0, 1.38]], 34), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x), rand = sst(0.35, 0.7, r); P.setXYZ(i, x * 1.03 - 0.02, y + 0.09 + rand * (0.035 * Math.sin(a * 3 + 0.6) + 0.02 * Math.sin(a * 5)) - 0.05 * x, z * 0.95); } q.computeVertexNormals(); return q; })(); b.add(hoed, 0xff9226, { b: B.hoed, g: 0.65 });
      for (const [x, y, rx, ry, a, z] of [[-0.36, 1.54, 0.125, 0.085, 0.5, 1], [0.10, 1.47, 0.105, 0.062, 0, 2], [0.03, 1.69, 0.10, 0.045, -0.1, 3], [0.47, 1.49, 0.075, 0.07, -0.6, 4]]) ink(druk([hoed], vlekje(x, y, rx, ry, a, z)), B.hoed, 0xfff0d8);
      // gezicht: grote ogen die omhoog gluren, knijpende wenkbrauwen, tanden op elkaar
      for (const [x, y, rx, ry, a] of [[0.020, 1.005, 0.138, 0.146, 0], [0.250, 1.010, 0.078, 0.136, 0]]) { ink(druk([lijf], vlekje(x, y, rx + 0.017, ry + 0.017, a, 0, 12), { d: 0.012 }), B.man); ink(druk([lijf], vlekje(x, y, rx, ry, a, 0, 12), { d: 0.024 }), B.man, 0xffffff, 0.6); ink(druk([lijf], vlekje(x + 0.022, y + 0.030, rx * 0.50, ry * 0.54, a, 2), { d: 0.036 }), B.pup); ink(druk([lijf], vlekje(x + 0.005, y + 0.065, 0.024, 0.022, 0, 1, 6), { d: 0.046, r: 1 }), B.pup, 0xffffff, 1); ink(druk([lijf], vlekje(x, y, rx + 0.012, ry + 0.012, a, 0, 12), { d: 0.052 }), B.lid, HU); ink(streep([lijf], [[x - rx * 0.9, y - ry * 0.55, 0.004], [x, y - ry * 0.85, 0.014], [x + rx * 0.9, y - ry * 0.5, 0.004]], { d: 0.06, m: 3 }), B.lid); }
      ink(streep([lijf], [[-0.125, 1.165, 0.004], [-0.03, 1.215, 0.017], [0.085, 1.225, 0.020], [0.105, 1.215, 0.006]], { d: 0.05 }), B.pup); ink(streep([lijf], [[0.330, 1.17, 0.004], [0.285, 1.21, 0.015], [0.215, 1.225, 0.006]], { d: 0.05 }), B.pup);
      ink(streep([lijf], [[0.02, 0.785, 0.012], [0.08, 0.81, 0.036], [0.19, 0.815, 0.040], [0.27, 0.80, 0.014]], { d: 0.022 }), B.man); ink(streep([lijf], [[0.045, 0.792, 0.006], [0.09, 0.81, 0.021], [0.19, 0.815, 0.024], [0.25, 0.80, 0.006]], { d: 0.034 }), B.man, 0xffffff, 0.6); for (const x of [0.11, 0.18]) ink(streep([lijf], [[x, 0.835, 0.005], [x + 0.004, 0.79, 0.005]], { d: 0.044, m: 2 }), B.man);
      ink(druk([lijf], vlekje(-0.145, 0.865, 0.065, 0.040, 0.2, 1), { d: 0.012 }), B.man, 0xff8a6a);
      // draagriemen: om zijn middel en schuin over zijn schouder, allebei door naar de raket achter hem
      { const LE = 0x8a4a28, G = 0xffcf2e; for (const P of [[[-1.02, 0.80, 0.05, 0.075], [-0.62, 0.70, 0.30, 0.075], [-0.24, 0.62, 0.37, 0.072], [0.10, 0.60, 0.40, 0.072], [0.36, 0.62, 0.18, 0.068], [0.39, 0.63, -0.1, 0.06]], [[-1.02, 1.34, 0.0, 0.07], [-0.62, 1.20, 0.26, 0.072], [-0.30, 1.02, 0.34, 0.070], [-0.21, 0.84, 0.36, 0.068], [-0.17, 0.66, 0.38, 0.060]]]) b.tube(LE, P, { b: B.man, seg: 9, div: 3 }); b.add(zet(bol(14, 5), [0.10, 0.60, 0.465], [0.085, 0.085, 0.03]), G, { b: B.man, g: 0.4 }); }
      // benen met knie, schoenen met neus en hak
      for (const [k, z] of [['fL', 0.17], ['fR', -0.17]]) { b.add(vlees([[0.0, 0.48, z, 0.135], [0.045, 0.32, z, 0.115], [0.0, 0.17, z, 0.092]], { seg: 10, n: 5 }), 0x4a2a6e, { b: B[k], g: 0 }); const sch = vlees([[-0.10, 0.125, z, 0.105, 0.105], [0.05, 0.12, z, 0.110, 0.115], [0.22, 0.095, z, 0.100, 0.120], [0.31, 0.085, z, 0.070, 0.09]], { seg: 14, n: 8 }); b.add(sch, 0x8a4a28, { b: B[k], g: 0.2 }); b.add(vlees([[-0.16, 0.030, z, 0.038, 0.10], [-0.03, 0.030, z, 0.030, 0.10], [0.12, 0.012, z, 0.026, 0.115], [0.36, 0.030, z, 0.024, 0.09]], { seg: 8, n: 6 }), IN, { b: B[k], g: 0 }); b.add(zet(new THREE.TorusGeometry(0.095, 0.034, 6, 14), [-0.01, 0.215, z], 1, [PI / 2, 0.12, 0]), 0xffd0a8, { b: B[k], g: 0 }); }
      // armen: mouw, onderarm, hand die de vin van onderen vastpakt
      for (const [k, s, z] of [['aN', -1, 0.30], ['aV', 1, -0.28]]) { const sx = (x) => x * s; b.add(vlees([[sx(0.24), 0.70, z * 0.55, 0.135, 0.12], [sx(0.44), 0.78, z * 0.9, 0.125], [sx(0.57), 0.99, z, 0.115]], { seg: 11, n: 6, k1: 0.4 }), BL, { b: B[k], g: 0 }); b.add(vlees([[sx(0.55), 0.98, z, 0.088], [sx(0.625), 1.20, z, 0.090], [sx(0.60), 1.42, z, 0.070], [sx(0.555), 1.60, z, 0.075]], { seg: 11, n: 7 }), HU, { b: B[k], g: 0 }); const hand = vlees([[sx(0.57), 1.58, z, 0.095, 0.08], [sx(0.55), 1.72, z, 0.125, 0.09], [sx(0.50), 1.83, z, 0.10, 0.08]], { seg: 12, n: 6 }); b.add(hand, HU, { b: B[k], g: 0.2 }); b.add(vlees([[sx(0.47), 1.64, z + 0.02, 0.050], [sx(0.38), 1.72, z + 0.03, 0.048], [sx(0.36), 1.79, z + 0.03, 0.036]], { seg: 8, n: 4 }), HU, { b: B[k], g: 0 }); if (s < 0) for (const e of [0, 1]) ink(streep([hand], [[sx(0.60 - e * 0.075), 1.875 - e * 0.02, 0.004], [sx(0.585 - e * 0.06), 1.80, 0.011], [sx(0.58 - e * 0.05), 1.745, 0.003]]), B[k]); }
      // oude vuurpijl: verweerde plaatstalen romp, één deuk, een opgelapt plaatje en roest die uitloopt
      const Y = RY0, ST = 0xb4c0d8, RO = 0x8a4a28, KO = 0xc89060, VR = 0xc22a3a, up = (P) => P.map(([y, r, x = 0]) => [x, Y + y, 0, r]);
      const romp = vlees(up([[-1.22, 0.30], [-0.90, 0.435], [-0.45, 0.475], [0.10, 0.47], [0.60, 0.445], [0.95, 0.40]]), { seg: 26, n: 14, k0: 0, k1: 0 }), R = [romp], RD = (y) => y < -0.9 ? 0.435 : y < 0.1 ? 0.475 : 0.47 - (y - 0.1) * 0.08; b.add(romp, ST, { b: B.raket, g: 0.3 });
      for (const y of [0.42, -0.70]) ink(streep(R, [-0.98, -0.6, 0, 0.6, 0.98].map((q) => [q * RD(y) * 0.99, Y + y, 0.011]), { d: 0.012 }), B.raket, 0x5a6480);
      for (const y of [0.34, -0.62]) for (const x of [-0.40, -0.26, -0.09, 0.09, 0.26, 0.40]) b.add(zet(bol(9, 4), [x * (y > 0 ? 0.97 : 1), Y + y, Math.sqrt(RD(y) ** 2 - x * x) + 0.006], [0.028, 0.028, 0.02]), 0xffffff, { b: B.raket, g: 0 });
      const roest = (P) => { ink(druk(R, P.map(([x, y]) => [x, Y + y]), { d: 0.013 }), B.raket, RO); }; roest([[-0.46, 0.47], [-0.30, 0.42], [-0.27, 0.28], [-0.32, 0.20], [-0.345, 0.02], [-0.38, 0.17], [-0.42, 0.14], [-0.46, 0.22]]); roest([[0.13, -0.74], [0.24, -0.66], [0.43, -0.66], [0.43, -0.86], [0.36, -0.82], [0.33, -0.94], [0.28, -0.80], [0.19, -0.82]]);
      { const lap = druk(R, [[0.20, 0.24], [0.42, 0.27], [0.43, 0.06], [0.22, 0.03]].map(([x, y]) => [x, Y + y]), { hoek: 1, d: 0.030, m: 3 }); ink(druk(R, [[0.18, 0.26], [0.44, 0.29], [0.45, 0.04], [0.20, 0.01]].map(([x, y]) => [x, Y + y]), { hoek: 1, d: 0.018, m: 3 }), B.raket); ink(lap, B.raket, KO); }
      ink(streep(R, [[-0.36, Y - 0.62, 0.004], [-0.31, Y - 0.78, 0.022], [-0.19, Y - 0.84, 0.004]], { sch: 1 }), B.raket, ST);
      // koperen banden
      for (const [y, h] of [[-0.98, 0.085], [0.84, 0.07]]) { const band = vlees(up([[y - h, RD(y) + (y < 0 ? -0.045 : 0.0)], [y - h * 0.5, RD(y) + 0.03], [y + h * 0.5, RD(y) + (y < 0 ? 0.035 : 0.018)], [y + h, RD(y) - 0.01]]), { seg: 26, n: 5, k0: 0, k1: 0 }); b.add(band, KO, { b: B.raket, g: 0.65 }); for (const x of [-0.33, -0.12, 0.12, 0.33]) ink(druk([band], vlekje(x, Y + y, 0.026, 0.026, 0, 0, 7), { r: 1 }), B.raket, 0x4a2a6e); }
      // neus: afgebladderde rode verf, licht verbogen, met een koperen punt
      const neus = vlees([[0, Y + 0.90, 0, 0.415], [0.0, Y + 1.12, 0, 0.375], [0.012, Y + 1.36, 0, 0.255], [0.035, Y + 1.55, 0, 0.125], [0.05, Y + 1.64, 0, 0.06]], { seg: 26, n: 11, k0: 0, k1: 0.4 }); b.add(neus, VR, { b: B.raket, g: 0.65 }); b.add(zet(bol(12, 5), [0.055, Y + 1.69, 0], [0.078, 0.07, 0.078]), KO, { b: B.raket, g: 0.3 });
      ink(druk([neus], [[0.12, 1.00], [0.17, 1.10], [0.27, 1.07], [0.36, 1.13], [0.375, 1.02], [0.30, 0.97], [0.22, 1.00]].map(([x, y]) => [x, Y + y])), B.raket, ST); ink(druk([neus], vlekje(-0.14, Y + 1.27, 0.055, 0.075, 0.3, 3)), B.raket, ST);
      // vinnen: getekende blaadjes, de achterste punt is ooit omgeklapt
      for (const s of [-1, 1]) { const V = [[0.34, -0.38], [0.62, -0.56], [0.86, -0.90], [0.97, -1.36], [s < 0 ? 0.88 : 0.93, -1.60], [0.72, -1.44], [0.52, -1.27], [0.30, -1.12]].map(([x, y]) => [s * x, Y + y]), vin = blad(s < 0 ? V : V.reverse(), 0.09, 0, 3); b.add(vin, VR, { b: B.raket, g: 0 }); const vl = [zet(new THREE.PlaneGeometry(3, 4), [0, Y - 1, 0.045])]; ink(druk(vl, [[0.90, -1.06], [0.945, -1.34], [0.875 + (s > 0 ? 0.04 : 0), -1.555], [0.74, -1.41], [0.79, -1.30], [0.76, -1.20], [0.86, -1.18]].map(([x, y]) => [s * x, Y + y]), { d: 0.006 }), B.raket, RO); for (const [x, y] of [[0.53, -0.72], [0.55, -0.96], [0.54, -1.18]]) ink(druk(vl, vlekje(s * x, Y + y, 0.026, 0.026, 0, 0, 7), { d: 0.008, r: 1 }), B.raket, 0xffffff); ink(streep(vl, [[s * 0.64, Y - 0.68, 0.004], [s * 0.76, Y - 0.98, 0.014], [s * 0.80, Y - 1.20, 0.004]], { sch: 1, d: 0.008 }), B.raket, VR); }
      b.add(vlees(up([[-1.50, 0.36], [-1.36, 0.30], [-1.22, 0.26]]), { seg: 22, n: 4, k0: 0.1, k1: 0 }), 0x5a6480, { b: B.raket, g: 0 }); b.add(zet(new THREE.TorusGeometry(0.355, 0.032, 6, 26), [0, Y - 1.48, 0], 1, [PI / 2, 0, 0]), RO, { b: B.raket, g: 0 });
      for (const [Rr, L, c, gl] of [[0.36, 1.7, 0xff9226, 0.8], [0.25, 1.25, 0xffcf2e, 1.1], [0.14, 0.8, 0xffffff, 1.4]]) b.add(blobGeo((x, y, z) => { const p = y > 0 ? 1 : (1 + y) ** 0.35 * (1 - 0.25 * y); return [x * Rr * Math.min(1.12, p), y > 0 ? y * Rr * 0.5 : y * L, z * Rr * Math.min(1.12, p)]; }, 16, 12), c, { b: B.vlam, p: [0, Y - 1.46, (0.36 - Rr) * 2.2], gl, g: 0 });
      // manometer: messing huis, roomwitte wijzerplaat met streepjes, smalle gekleurde boog, dunne wijzer, aansluiting met moer onderaan
      const D = [0, Y - 0.12, MZ], opm = (q, h, z, o = {}) => b.add(q, h, { b: B.meter, p: [0, D[1], D[2] + z], g: 0, gl: 0.25, ...o }), boog = (h, van, tot) => opm(new THREE.RingGeometry(0.205, 0.335, Math.max(5, Math.round((tot - van) * 60)), 1, -PI / 2 + van * TAU, (tot - van) * TAU), h, 0.014);
      b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 12), KO, { b: B.meter, p: [0, D[1] - 0.48, D[2] - 0.10], g: 0 }); b.add(new THREE.CylinderGeometry(0.125, 0.125, 0.11, 6), 0xffcf2e, { b: B.meter, p: [0, D[1] - 0.50, D[2] - 0.08], g: 0.2 });
      opm(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 40), 0xb8792a, -0.10, { r: [PI / 2, 0, 0], g: 0, gl: 0 }); opm(new THREE.TorusGeometry(0.385, 0.05, 8, 44), 0xffcf2e, 0, { g: 0.65, gl: 0 }); opm(new THREE.CircleGeometry(0.37, 36), 0xfff0d8, 0.008);
      boog(0xe0301f, METER_ORANJE, 1 - METER_ORANJE); boog(0xffa31a, METER_GROEN, METER_ORANJE); boog(0xffa31a, -METER_ORANJE, -METER_GROEN); boog(0x1fc83a, -METER_GROEN, METER_GROEN);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, g2 = new THREE.PlaneGeometry(0.018, i % 3 ? 0.05 : 0.085); g2.translate(0, i % 3 ? 0.325 : 0.31, 0); g2.rotateZ(a); opm(g2, 0x2a1a14, 0.020); }
      { const w = new THREE.Shape(); w.moveTo(-0.045, -0.12); w.lineTo(0.045, -0.12); w.lineTo(0.026, 0); w.lineTo(0.010, 0.325); w.lineTo(-0.010, 0.325); w.lineTo(-0.026, 0); w.closePath(); b.add(new THREE.ExtrudeGeometry(w, { depth: 0.02, bevelEnabled: false }), IN, { b: B.naald, p: [0, D[1], D[2] + 0.035] }); b.add(zet(bol(14, 5), [0, D[1], D[2] + 0.06], [0.055, 0.055, 0.03]), KO, { b: B.naald, g: 0 }); }
      ink(streep(null, [[-0.26, D[1] + 0.13, 0.004], [-0.20, D[1] + 0.225, 0.016], [-0.08, D[1] + 0.29, 0.004]], { z: D[2] + 0.075 }), B.meter, 0xffffff, 1);      // glans op het glas
      for (let i = 0; i < 3; i++) { const [, x, y, z] = N['l' + i]; b.add(zet(bol(16, 5), [x, y, z - 0.02], [0.086, 0.086, 0.03]), IN, { b: B.raket, g: 0 }); b.add(zet(bol(16, 5), [x, y, z], [0.062, 0.062, 0.05]), 0xffcf2e, { b: B['l' + i], gl: 0.8, g: 0 }); }      // drie lampjes op de romp: zoveel knallen heb je nog
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.0, cy: 1.6, anim(n, dt, t, k, s, q) {
      const vl = s.action === 'vlieg', w = t * 17, z = Math.sin(w); s.f = vl ? q.wijzer ?? 0 : (s.f || 0) + dt * 0.8; n.naald.rz = PI - TAU * s.f; n.lid.sy = 0.001; n.lid.sx = 0.001;
      if (vl) {      // het mannetje laat los en blijft achter; de raket is nu het draaipunt
        n.raket.y = -RY0; n.raket.sx = n.raket.sz = 1.32 + 0.06 * Math.sin(t * 60) * (q.gas || 0); n.raket.sy = 1.32 + 0.12 * (q.gas || 0); n.meter.rz = -(q.kant || 0); n.meter.sx = n.meter.sy = 1.42; const v = 0.45 + 0.9 * (q.gas || 0); n.vlam.sx = n.vlam.sz = (0.8 + 0.12 * Math.sin(t * 57)) * Math.min(1, 0.6 + v * 0.4); n.vlam.sy = v * (1 + 0.25 * Math.sin(t * 43)) * Math.min(1, k * 9); n.vlam.rz = 0.05 * Math.sin(t * 31);
        const m = Math.max(0.001, 1 - k * 2.6); n.man.sx = n.man.sy = n.man.sz = m; n.man.y = -RY0 + 0.4 - 30 * k; n.man.x = -14 * k; n.man.rz = 9 * k; n.aN.rz = 0.9; n.aV.rz = -0.9; for (let i = 0; i < 3; i++) { const u = i < 3 - (q.knal || 0) ? 1 : 0.001; n['l' + i].sx = n['l' + i].sy = n['l' + i].sz = u; }
      } else {      // draf met de raket op zijn rug: hij leunt naar voren tegen het gewicht in, de raket zwaait een tel later na
        const stap = Math.abs(z), klap = Math.max(0, 1 - stap * 2.4), na = Math.abs(Math.sin(w - 0.55)), hel = 0.05 * Math.sin(t * 2.3) + 0.03 * Math.sin(w - 0.8); n.vlam.sx = n.vlam.sy = n.vlam.sz = 0.001;
        n.man.y = 0.10 * stap - 0.03 * klap; n.man.sy = 1 - 0.07 * klap; n.man.sx = n.man.sz = 1 + 0.05 * klap; n.man.rz = -0.11 - 0.3 * hel + 0.03 * z; n.fL.rz = z * 0.95 + 0.2; n.fR.rz = -z * 0.95 + 0.2; n.fL.y = 0.09 * Math.max(0, Math.cos(w)); n.fR.y = 0.09 * Math.max(0, -Math.cos(w));
        n.raket.sx = n.raket.sy = n.raket.sz = 1.24; n.raket.x = -1.06 - 0.4 * hel; n.raket.y = 2.42 - RY0 + 0.10 * na; n.raket.z = -0.30; n.raket.rz = 0.13 + hel; n.meter.sx = n.meter.sy = 1.36; n.meter.rz = -n.raket.rz + 0.05 * Math.sin(w - 1);
        n.hoed.sy = 1 - 0.10 * klap; n.hoed.sx = n.hoed.sz = 1 + 0.04 * klap; n.hoed.rz = 0.4 * hel; n.aN.rz = 0.62 + 0.5 * hel; n.aN.y = -0.10; n.aV.rz = -1.05 + 0.45 * z; n.aV.sx = n.aV.sy = 0.84; n.aV.y = -0.04;
        n.pup.x = 0.022 * Math.sin(t * 2.3 + 1.2); n.pup.y = 0.018 * Math.max(0, Math.sin(t * 1.1)); if (fr(t / 2.4) > 0.94) { n.lid.sy = n.lid.sx = 1; }
      }
    } });
  },
  bij() {   // Rodeobij: een zware hommel met een leren zadel; bokt op en neer
    const N = { lijf: [null, 0, 1.45, 0], abd: ['lijf', -0.35, 1.45, 0], punt: ['abd', -1.35, 1.12, 0], kop: ['lijf', 0.98, 1.52, 0], aL: ['kop', 1.42, 1.98, 0.20], aR: ['kop', 1.50, 1.98, -0.12], vL: ['lijf', 0.28, 2.10, 0.42], vR: ['lijf', 0.34, 2.12, -0.40], wL: ['lijf', -0.02, 2.06, 0.46], wR: ['lijf', 0.06, 2.08, -0.44], p1: ['lijf', 0.72, 0.90, 0.2], p2: ['lijf', 0.32, 0.80, 0.2], p3: ['lijf', -0.12, 0.86, 0.2], ooglid: ['kop', 1.34, 1.66, 0.42] }, B = Rig.bones(N);
    const GO = 0xffb52e, LG = 0xffd84a, DO = 0x2a1a3c, WI = 0xfff2dc, LE = 0xa4582c, LD = 0x6b3a22, C = (h) => new THREE.Color(h), KD = C(DO), KG = C(GO), KW = C(WI);
    const g = geoOf('bij', (b) => {
      // achterlijf: dikke gebogen druppel, banden met een harig randje; op bot-overgang loopt hij door in de punt
      const mid = (u) => [-0.72 + 0.98 * u - 0.10 * (1 - u) * (1 - u), 1.40 - 0.13 * (1 - u) * (1 - u) + 0.10 * u, 0], dik = (u) => (0.90 - 0.10 * u) * (u < 0 ? 1 - 0.16 * u * u : 1);
      const band = (u, a) => { const r = u + 0.035 * Math.sin(a * 13) + 0.022 * Math.sin(a * 29 + 1); return r > 0.62 ? KG : r > 0.26 ? KD : r > -0.12 ? KG : r > -0.50 ? KD : KW; };
      b.add(blobGeo((X, Y, Z) => { const m = mid(Y), d = dik(Y); return [m[0] - X * 0.10 * (1 - Y), m[1] - X * d, Z * d * 0.95]; }, 40, 46), GO, { b: B.abd, g: 0.3, paint: (x, y, z) => { let u = 0; for (let k = 0; k < 6; k++) { const m = mid(u); u += (x - m[0]) / 1.25; } return [band(u, Math.atan2(y - mid(u)[1], z)), 1]; } });
      for (let i = 0; i < 11; i++) { const a = -0.5 + i / 10 * (PI + 0.9), u = i % 2 ? 0.26 : -0.50, m = mid(u), d = dik(u) * Math.sqrt(1 - u * u), y = Math.sin(a), z = Math.cos(a); if (z < -0.35) continue; b.tube(u > 0 ? GO : DO, [[m[0] + 0.06, m[1] + y * d * 0.96, z * d * 0.92, 0.07], [m[0] - 0.10, m[1] + y * d * 1.05, z * d * 1.0, 0.045], [m[0] - 0.22, m[1] + y * d * 1.05, z * d * 1.0, 0.004]], { b: B.abd, seg: 5, div: 1 }); }
      b.tube(DO, [[-1.62, 0.98, 0, 0.10], [-1.86, 0.80, 0, 0.055], [-2.02, 0.60, 0, 0.004]], { b: B.punt, seg: 8, g: 0.8 });
      // borststuk: bontkraag met plukken langs de omtrek
      b.add(blobGeo((X, Y, Z) => { const r = 1 + 0.035 * Math.sin(X * 11 + Y * 7) * Math.sin(Z * 9 + Y * 5); return [0.42 + X * 0.72 * r, 1.50 + Y * 0.76 * r, Z * 0.72 * r]; }, 30, 22), LG, { b: B.lijf, g: 0.2, c2: GO, gy: [0.85, 1.6] });
      const pluk = (x, y, z, a, L, w, c, k) => b.tube(c, [[x, y, z, w], [x + Math.cos(a) * L * 0.55, y + Math.sin(a) * L * 0.55, z, w * 0.72], [x + Math.cos(a - 0.35) * L, y + Math.sin(a - 0.35) * L, z, 0.004]], { b: k, seg: 6, div: 2 });
      for (let i = 0; i < 15; i++) { const a = 0.45 + i / 14 * 5.2, h = hash(i * 3 + 1); if (a > 1.75 && a < 2.75) continue; pluk(0.42 + Math.cos(a) * 0.62, 1.50 + Math.sin(a) * 0.66, 0.05 + 0.18 * h, a + 0.25, 0.24 + 0.12 * h, 0.13, i % 3 ? LG : GO, B.lijf); }
      for (let i = 0; i < 5; i++) { const y = 1.12 + i * 0.19; pluk(0.80 - 0.05 * Math.abs(i - 2), y, 0.52 - 0.05 * Math.abs(i - 2), -0.5 + 0.22 * i, 0.30, 0.12, WI, B.lijf); }      // lichte bef
      // kop: donker gezicht, groot glanzend oog met zwaar ooglid (nuchtere blik), kaken
      b.add(blobGeo((X, Y, Z) => [1.24 + X * (0.42 + 0.07 * Y), 1.50 + Y * 0.52, Z * 0.48], 22, 18), 0x4b3880, { b: B.kop, g: 0.5, c2: DO, gy: [1.0, 1.7] });
      b.ell(0xffffff, [1.36, 1.56, 0.36], [0.22, 0.28, 0.15], { b: B.kop, g: 0.4, r: [0, 0.42, -0.12], seg: [18, 14] }); b.ell(0x1d1240, [1.45, 1.54, 0.475], [0.105, 0.155, 0.05], { b: B.kop, r: [0, 0.42, -0.12], seg: [14, 10] }); b.ell(0xffffff, [1.41, 1.61, 0.525], [0.04, 0.05, 0.02], { b: B.kop, gl: 1, seg: [8, 6] });
      b.ell(0xffffff, [1.60, 1.58, 0.12], [0.11, 0.24, 0.13], { b: B.kop, g: 0.4, seg: [14, 10] }); b.ell(0x1d1240, [1.695, 1.55, 0.14], [0.03, 0.13, 0.07], { b: B.kop, seg: [10, 8] });
      b.add(blobGeo((X, Y, Z) => [1.35 + X * 0.27, 1.60 + Math.max(0.02, Y) * 0.29, 0.37 + Z * 0.20], 18, 14), 0x5d439c, { b: B.ooglid, g: 0.4, r: [0, 0, -0.10], piv: [1.35, 1.6, 0.37] });
      for (let i = 0; i < 4; i++) pluk(1.12 + i * 0.11, 1.94 - 0.03 * i * i * 0.4, 0.10 + 0.05 * i, 1.75 - 0.30 * i, 0.30 - 0.03 * i, 0.105, i % 2 ? GO : LG, B.kop);      // kuif
      b.tube(DO, [[1.50, 1.20, 0.26, 0.085], [1.66, 1.10, 0.22, 0.07], [1.72, 0.99, 0.12, 0.02]], { b: B.kop, seg: 8, g: 0.8 }); b.tube(DO, [[1.56, 1.22, 0.02, 0.08], [1.72, 1.13, 0.02, 0.06], [1.76, 1.02, 0.06, 0.02]], { b: B.kop, seg: 8, g: 0.8 });
      b.tube(0x1d1240, [[1.40, 1.26, 0.44, 0.02], [1.52, 1.235, 0.38, 0.035], [1.63, 1.27, 0.27, 0.015]], { b: B.kop, seg: 5 });
      for (const [k, x, z] of [['aL', 1.42, 0.20], ['aR', 1.50, -0.12]]) { b.tube(DO, [[x, 1.96, z, 0.055], [x + 0.10, 2.26, z * 1.3, 0.045], [x + 0.18, 2.42, z * 1.4, 0.05]], { b: B[k], seg: 7 }); b.tube(DO, [[x + 0.18, 2.42, z * 1.4, 0.055], [x + 0.44, 2.44, z * 1.7, 0.06], [x + 0.68, 2.30, z * 1.8, 0.075]], { b: B[k], seg: 7 }); }
      // vleugels: breed blad met nerven
      const vleugel = (k, x, y, z, L, W, a) => { const ca = Math.cos(a), sa = Math.sin(a), P = (u, v, d = 0) => [x + ca * u * L - sa * v * W, y + sa * u * L + ca * v * W, z + d]; b.add(blobGeo((X, Y, Z) => { const u = (Y + 1) / 2, w = Math.pow(Math.sin(PI * Math.min(1, 0.06 + u * 0.92)), 0.75) * (0.45 + 0.65 * u); return P(u, -X * w * 0.5 - 0.10 * u * u, Z * 0.035); }, 72, 40), 0xe6f8ff, { b: B[k], gl: 0.25, paint: (px, py) => { const dx = px - x, dy = py - y, u = (ca * dx + sa * dy) / L, v = (-sa * dx + ca * dy) / W + 0.10 * u * u; let d = 9; for (const [e, h] of [[0.92, 0.30], [0.95, 0.03], [0.80, -0.26]]) if (u < e) d = Math.min(d, Math.abs(v - h * Math.pow(u / e, 0.8)) - 0.022 * (1 - 0.6 * u)); return d < 0 ? [C(0x7fa8e0), 1] : u < 0.30 + 0.05 * Math.sin(v * 9) ? [C(0x9fd8ff), 0.9] : [KW, 0]; } });
      };
      vleugel('vR', 0.34, 2.12, -0.40, 2.15, 1.0, 2.55); vleugel('wR', 0.06, 2.08, -0.44, 1.4, 0.78, 2.95); vleugel('wL', -0.02, 2.06, 0.46, 1.45, 0.80, 3.02); vleugel('vL', 0.28, 2.10, 0.42, 2.2, 1.05, 2.70);
      // poten: dij, scheen, voetje; de achterste met een dikke klont stuifmeel
      for (const [k, x, y, q] of [['p1', 0.72, 0.92, [[0.20, -0.30], [0.10, -0.62], [0.26, -0.80]]], ['p2', 0.32, 0.82, [[0.10, -0.36], [-0.10, -0.72], [0.06, -0.92]]], ['p3', -0.12, 0.88, [[-0.16, -0.40], [-0.44, -0.78], [-0.34, -1.06]]]]) for (const z of [-0.34, 0.42]) { const f = [x, y, z * 0.8, 0.11], p = q.map(([a, c], i) => [x + a, y + c, z, [0.10, 0.085, 0.05][i]]); b.tube(DO, [f, p[0]], { b: B[k], seg: 10, div: 1 }); b.tube(DO, [p[0], p[1]], { b: B[k], seg: 10, div: 1 }); b.tube(LE, [p[1], p[2]], { b: B[k], seg: 7, div: 2 }); if (k === 'p3') b.add(blobGeo((X, Y, Z) => [x - 0.32 + X * 0.17 * (1 + 0.3 * Y), y - 0.62 + Y * 0.27, z + Z * 0.15], 14, 10), 0xff8a3a, { b: B[k], g: 0.2 }); }
      // zadel: leren zitting met opstaande voor- en achterkant, singel met gesp en een lus om je aan vast te houden
      b.add(blobGeo((X, Y, Z) => { const e = 0.16 * X * X * X * X + 0.05 * X; return [-0.18 + X * 0.60, 2.20 + e + Y * 0.10 - 0.18 * Z * Z, Z * 0.52]; }, 24, 12), LE, { b: B.lijf, g: 0.6 }); b.tube(WI, [[-0.66, 2.26, 0.44, 0.016], [-0.18, 2.13, 0.52, 0.02], [0.30, 2.30, 0.42, 0.016]], { b: B.lijf, seg: 5 });
      b.tube(LD, [[-0.02, 2.12, 0.50, 0.085], [0.04, 1.80, 0.76, 0.085], [0.04, 1.40, 0.82, 0.085], [0.0, 1.0, 0.70, 0.085], [-0.02, 0.76, 0.35, 0.08]], { b: B.lijf, seg: 8 }); b.ell(0xffd84a, [0.05, 1.46, 0.90], [0.13, 0.15, 0.05], { b: B.lijf, g: 1 }); b.ell(LD, [0.05, 1.46, 0.945], [0.065, 0.08, 0.03], { b: B.lijf });
      b.tube(LD, [[0.30, 2.26, 0.16, 0.06], [0.44, 2.56, 0.12, 0.055], [0.62, 2.50, 0.06, 0.055], [0.62, 2.18, 0.0, 0.06]], { b: B.lijf, seg: 7 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.4, cy: 1.4, anim(n, dt, t, k, s, q) {
      const rijd = s.action !== 'zweef', op = s.action === 'op', neer = s.action === 'neer', gooi = s.action === 'gooi', e = Math.exp(-k * 9), los = rijd ? 1 - (q.grip === undefined ? 1 : q.grip) : 0;
      // bokken: kop en achterlijf slaan tegen elkaar in, achterlijf komt later
      const klap = op ? e : neer ? -e : 0; s.na = damp(s.na || 0, klap, 14, dt); const na = s.na;
      n.lijf.y = rijd ? 0.03 * Math.sin(t * 31) : 0.07 * Math.sin(t * 5); n.lijf.rz = klap * 0.16 + (gooi ? -5.8 * Math.min(1, k * 2.6) * (1 - 0.0) : 0.03 * Math.sin(t * 2.3)); n.lijf.sy = 1 + 0.10 * klap; n.lijf.sx = 1 - 0.07 * klap;
      n.abd.rz = na * 0.42 + 0.05 * Math.sin(t * 3.1) + los * 0.10 * Math.sin(t * 27); n.punt.rz = na * 0.5; n.abd.sy = 1 + 0.025 * Math.sin(t * 4.2); n.kop.rz = -klap * 0.30 + 0.04 * Math.sin(t * 2.7 + 1); n.aL.rz = -na * 0.7 + 0.10 * Math.sin(t * 6); n.aR.rz = -na * 0.6 + 0.10 * Math.sin(t * 6 + 0.8);
      const f = Math.floor(t * 30) % 3, w = [0.36, 0.14, -0.08][f]; n.vL.rz = w; n.vR.rz = w * 0.9 + 0.08; n.wL.rz = w * 0.75 - 0.1; n.wR.rz = w * 0.7; n.vL.sy = n.vR.sy = f === 1 ? 0.92 : 1;
      n.p1.rz = 0.10 * Math.sin(t * 4) - na * 0.5; n.p2.rz = 0.12 * Math.sin(t * 4 + 1) - na * 0.6; n.p3.rz = 0.10 * Math.sin(t * 4 + 2) - na * 0.8 + (rijd ? -0.25 : 0);
      n.ooglid.y = fr(t / 3.4) > 0.955 ? -0.24 : 0.11 + 0.04 * (rijd ? 1 : 0); n.ooglid.sy = fr(t / 3.4) > 0.955 ? 1.9 : 1;
    } });
  },
  onweer() {   // Storm Cloud: stevige onweerswolk met een nuchtere blik; Snuf zit bovenop, onder zijn buik hangen de schichten al klaar
    const OX = 1.12, OY = 1.30, N = { lijf: [null, 0, 1.1, 0], kap: ['lijf', -0.1, 1.45, 0], achter: ['lijf', -0.85, 1.15, 0], kop: ['lijf', 0.70, 1.05, 0], buik: ['lijf', 0, 0.85, 0], oog: ['kop', OX, OY, 0.9], pup: ['oog', OX, OY, 0.9], brow: ['kop', OX, OY + 0.36, 0.95], mond: ['kop', 1.24, 0.80, 0.9], b1: ['buik', -0.62, 0.52, 0], b2: ['buik', 0.42, 0.50, 0], s1: ['achter', -1.75, 1.42, 0], s2: ['achter', -1.90, 1.02, 0], s3: ['buik', -1.45, 0.66, 0], gloed: ['lijf', -0.25, 0.95, 0.8], v1: ['lijf', 0, 1.2, 0.9], v2: ['lijf', 0, 1.2, 0.9] }, B = Rig.bones(N), LI = 0xb4c0d8, MI = 0x4452ff, DO = 0x4a2a6e, GE = 0xffcf2e;
    const g = geoH('onweer', (b) => {
      const ink = (g2, k, c = 0x1a0b38, gl = 0) => b.add(g2, c, { ...LOS, b: B[k], gl }), bult = (k, c, x, y, z, rx, ry, rz, s = 30, lob = 0, ph = 0) => { const v = bol(s, 7).clone(); if (lob) { const V = v.attributes.position; for (let i = 0; i < V.count; i++) { const X = V.getX(i), Y = V.getY(i), r = Math.hypot(X, Y), f = 1 + sst(0.35, 1, r) * (0.17 * Math.sqrt(Math.abs(Math.sin((Math.atan2(Y, X) + ph) * lob / 2))) - 0.10); V.setXY(i, X * f, Y * f); } v.computeVertexNormals(); } const q = zet(v, [x, y, z], [rx, ry, rz]); b.add(q, c, { b: B[k], g: 0 }); return q; };
      // drie lagen: lichte kruin achter, blauwgrijze flanken en kop, donkere buik
      const K = [bult('kap', LI, -1.02, 1.70, -0.35, 0.66, 0.70, 0.5), bult('kap', LI, -0.14, 1.46, -0.30, 0.86, 0.64, 0.55), bult('kap', LI, 0.92, 1.72, -0.35, 0.62, 0.66, 0.5), bult('kap', LI, -1.56, 1.42, -0.42, 0.46, 0.42, 0.4, 22), bult('kap', LI, 1.46, 1.58, -0.42, 0.50, 0.50, 0.4, 24)];
      const A = bult('achter', MI, -1.46, 0.98, 0.02, 0.60, 0.46, 0.55), M = bult('lijf', MI, -0.55, 1.18, 0.10, 0.84, 0.66, 0.62, 48, 6, 0.3), P = bult('kop', MI, 1.06, 1.12, 0.22, 1.00, 0.86, 0.72, 56, 7, 0.62), D = [bult('buik', DO, -1.12, 0.66, 0.05, 0.56, 0.30, 0.5), bult('buik', DO, -0.18, 0.60, 0.12, 0.74, 0.38, 0.55), bult('buik', DO, 0.96, 0.56, 0.02, 0.72, 0.30, 0.5)];
      const krul = (G, k, x, y, R, z, c) => { const Q = []; for (let i = 0; i < 8; i++) { const u = i / 7, a = 2.5 - u * 4.6 * z, q = R * (1 - 0.72 * u); Q.push([x + (z > 0 ? 1 : -1) * Math.cos(a) * q, y + Math.sin(a) * q * 0.85, 0.008 + 0.036 * Math.sin(u * PI)]); } b.add(streep(G, Q, { sch: 1, m: 2 }), c, { ...LOS, b: B[k], gl: 0 }); };
      krul([K[0]], 'kap', -1.10, 1.98, 0.22, 1, LI); krul([A], 'achter', -1.56, 1.06, 0.18, 1, MI); krul([M], 'lijf', -0.62, 1.44, 0.25, 1, MI);
      // slierten die achter hem aan waaien
      for (const [k, x, y, z, L, r, c] of [['s1', -1.62, 1.44, -0.25, 1.05, 0.21, LI], ['s2', -1.80, 1.04, 0, 1.30, 0.23, MI], ['s3', -1.40, 0.66, 0.05, 0.95, 0.17, DO]]) b.add(vlees([[x, y, z, r, r], [x - L * 0.42, y - 0.07, z, r * 0.80], [x - L * 0.80, y + 0.02, z, r * 0.45], [x - L, y + 0.15, z, r * 0.10]], { seg: 11, n: 9, k0: 0.6 }), c, { b: B[k], g: 0 });
      // schichten onder de buik: gele schicht met een witte kern
      const schicht = (x, y, q) => [[-0.02, 0.10], [-0.24, -0.26], [-0.04, -0.28], [-0.14, -0.62], [0.22, -0.16], [0.03, -0.14], [0.22, 0.10]].map(([X, Y]) => [x + X * q, y + Y * q, 1]);
      for (const [k, x, y, q] of [['b1', -0.72, 0.40, 1.0], ['b2', 0.40, 0.36, 0.84]]) { b.add(plaat(schicht(x, y, q), 0.07, 0.012), GE, { b: B[k], p: [0, 0, 0.62], g: 0, gl: 0.8 }); b.add(plaat(schicht(x + 0.008, y - 0.03, q * 0.55), 0.02, 0.004), 0xffffff, { ...LOS, b: B[k], p: [0.0, -0.05, 0.69], gl: 1 }); }
      // gezicht: grote ogen met een zwaar lid, één wenkbrauw omhoog, scheef mondje
      for (const [x, y, r, s, li, dx] of [[OX - 0.29, OY, 0.245, -1, 0.42, 0.22], [OX + 0.33, OY + 0.015, 0.215, 1, 0.26, 0.55]]) oog(b, { p: [x, y, s < 0 ? 0.80 : 0.72], r, dir: [dx, 0.04, 1], bw: B.oog, bp: B.pup, huid: MI, lid: li, scheef: s < 0 ? 0.10 : -0.06, pr: 0.46, kijk: [0.16, -0.06] });
      b.add(loftH([[OX - 0.58, OY + 0.30, 0.93, 0.03], [OX - 0.34, OY + 0.36, 1.02, 0.062], [OX - 0.09, OY + 0.31, 1.0, 0.035]], { seg: 8, div: 3 }), LI, { b: B.brow, j: DUN, g: 0 }); b.add(loftH([[OX + 0.16, OY + 0.37, 0.97, 0.034], [OX + 0.36, OY + 0.47, 0.92, 0.058], [OX + 0.56, OY + 0.40, 0.80, 0.028]], { seg: 8, div: 3 }), LI, { b: B.brow, j: DUN, g: 0 });
      ink(streep([P], [[1.02, 0.80, 0.006], [1.18, 0.755, 0.026], [1.38, 0.775, 0.028], [1.55, 0.875, 0.010]], { d: 0.03 }), 'mond'); ink(streep([P], [[1.50, 0.915, 0.004], [1.565, 0.880, 0.018], [1.59, 0.82, 0.004]], { d: 0.03 }), 'mond');
      // licht van binnen: brokken gloed die alleen bij een flits te zien zijn
      const G2 = [M, A, ...D]; for (const [x, y, rx, ry, z] of [[-0.38, 1.02, 0.50, 0.25, 1], [-1.32, 1.02, 0.30, 0.18, 2.4], [0.10, 0.58, 0.36, 0.12, 3.3]]) { ink(druk(G2, vlekje(x, y, rx, ry, 0.1, z, 11), { d: 0.03 }), 'gloed', GE, 0.8); ink(druk(G2, vlekje(x + 0.02, y, rx * 0.66, ry * 0.60, 0.1, z + 1, 10), { d: 0.05 }), 'gloed', 0xffffff, 1); }
      // vonkjes: korte knetterlijntjes, het spel laat ze over de omtrek springen
      for (const [k, q] of [['v1', 1], ['v2', -1]]) { const S = [[-0.20, 0.02], [-0.07, 0.10 * q], [0.03, -0.06 * q], [0.12, 0.09 * q], [0.24, -0.01]], lijn = (w) => { const U = S.map(([x, y], i) => [x, 1.2 + y + (i % 4 ? w : w * 0.3), 1]), O = S.map(([x, y], i) => [x, 1.2 + y - (i % 4 ? w : w * 0.3), 1]).reverse(); return [...U, ...O]; }; b.add(plaat(lijn(0.052), 0.03, 0.004), GE, { b: B[k], p: [0, 0, 0.9], g: 0, gl: 1, j: DUN }); b.add(plaat(lijn(0.020), 0.02, 0.003), 0xffffff, { ...LOS, b: B[k], p: [0, 0, 0.94], gl: 1 }); }
      // leren zitdekje met stiksel
      b.add(vlees([[-0.58, 2.05, 0.40, 0.07, 0.22], [-0.34, 2.02, 0.42, 0.12, 0.30], [0.08, 2.02, 0.42, 0.12, 0.30], [0.32, 2.05, 0.40, 0.07, 0.22]], { seg: 16, n: 8 }), 0x8a4a28, { b: B.kap, g: 0.2 });
    });
    const PL = [[-1.75, 1.95], [2.02, 1.30], [-2.10, 0.85], [1.68, 0.42], [1.62, 2.12], [-1.35, 0.32], [0.80, 0.20], [-0.95, 2.36]];
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.9, cy: 1.2, on(a, s) { if (a === 'flits') { s.fl = 0; s.action = 'rijd'; } }, anim(n, dt, t, k, s, q) {
      const rijd = s.action === 'rijd', la = clamp(q.lading || 0, 0, 1); s.la = damp(s.la || 0, la, 10, dt); s.rij = damp(s.rij || 0, rijd ? 1 : 0, 9, dt); s.fl = (s.fl ?? 9) + dt; const L = s.la, R = s.rij, f = s.fl;
      // flits: in 0,06 s samenknijpen, dan terugveren; de lagen komen er na elkaar achteraan
      const kn = (d) => { const u = f - d; return u < 0 || u > 0.5 ? 0 : u < 0.06 ? sst(0, 0.06, u) : Math.exp(-(u - 0.06) * 9) * Math.cos((u - 0.06) * 21); }, a = kn(0), a1 = kn(0.03), a2 = kn(0.06), ad = Math.sin(t * 2.1), dr = Math.sin(t * 1.7), tril = 0.012 * L * Math.sin(t * 61);
      n.lijf.y = (1 - R) * 0.12 * dr + R * 0.04 * Math.sin(t * 7) - 0.06 * a; n.lijf.x = tril; n.lijf.rz = 0.025 * Math.sin(t * 1.3) * (1 - R) - 0.03 * R; n.lijf.sy = 1 - 0.17 * a + 0.05 * L + 0.012 * ad; n.lijf.sx = 1 + 0.09 * a + 0.04 * L + 0.05 * R * 0.5; n.lijf.sz = 1;
      const vol = 1 + 0.10 * L; n.kap.sx = vol; n.kap.sy = 1 + 0.03 * L - 0.10 * (a1 - a) + 0.015 * Math.sin(t * 2.1 - 0.6); n.kap.x = -0.04 * R; n.achter.sx = n.achter.sy = vol + 0.05 * L + 0.02 * Math.sin(t * 2.1 - 1.2); n.achter.x = -0.06 * R + 0.07 * a1; n.achter.y = 0.04 * Math.sin(t * 2.3 - 1) + 0.05 * (a - a1); n.buik.sx = vol; n.buik.sy = 1 + 0.30 * L + 0.35 * a1; n.kop.sx = n.kop.sy = 1 + 0.04 * L + 0.012 * Math.sin(t * 2.1 - 0.4); n.kop.x = 0.04 * R; n.kop.rz = 0.03 * Math.sin(t * 1.9 - 0.8) - 0.05 * a1;
      // slierten: los hangen ze kort achter hem, in de vaart waaien ze lang uit
      for (const [m, i] of [[n.s1, 0], [n.s2, 1], [n.s3, 2]]) { const w = lerp(2.2, 13, R); s['w' + i] = (s['w' + i] || i) + w * dt; const g2 = Math.sin(s['w' + i] - i * 1.3); m.rz = lerp(0.10, 0.13, R) * g2 + lerp(0.10 - 0.1 * i, 0, R); m.sx = lerp(0.50, 1.25 + 0.10 * g2, R); m.sy = lerp(0.9, 1 + 0.10 * Math.cos(s['w' + i]), R); }
      // schichten: wiebelen los; hoe voller geladen, hoe langer; bij de flits schieten ze er even uit
      const st = Math.floor(t * 12); for (const [m, i] of [[n.b1, 0], [n.b2, 1]]) { m.rz = 0.10 * Math.sin(t * 2.6 + i * 2) + L * 0.18 * (hash(st + i * 7) - 0.5) - 0.16 * R; m.sy = m.sx = (0.86 + 0.32 * L + 0.05 * Math.sin(t * 5 + i)) * (1 + 0.55 * Math.max(0, a)); }
      const gl = f < 0.20 && f > 0.015, h = Math.floor(f * 30) % 2; n.gloed.sx = n.gloed.sy = gl ? (h ? 0.86 : 1.08) : 0.001; n.gloed.sz = gl ? 1 : 0.001; n.gloed.z = gl ? 0 : -0.8;
      for (const [m, i] of [[n.v1, 0], [n.v2, 1]]) { const u = Math.floor(t * 11 + i * 0.5), aan = hash(u * 3 + i * 17) < (L < 0.08 ? 0 : 0.25 + 0.75 * L), p = PL[Math.floor(hash(u + i * 31) * PL.length)], z = aan ? 0.75 + 0.55 * L * hash(u + 5) : 0.001; m.x = aan ? p[0] : 0; m.y = aan ? p[1] - 1.2 : 0; m.z = aan ? 0 : -0.9; m.rz = hash(u * 7 + i) * TAU; m.sx = m.sy = m.sz = z; }
      // blik: knipperen, af en toe opzij kijken, bij de flits één tel dichtgeknepen
      const kl = f < 0.13 ? 0.22 : knipper(t, 3.7), kijk = sst(0.55, 0.60, fr(t / 5.1)) - sst(0.80, 0.85, fr(t / 5.1)); n.oog.sy = kl; n.oog.sx = f < 0.13 ? 1.10 : 1; n.pup.x = 0.02 * R - 0.05 * kijk * (1 - R); n.pup.y = -0.02 * R; n.pup.z = 0.03 + 0.03 * kijk; n.brow.y = 0.05 * kijk - (f < 0.13 ? 0.09 : 0) + 0.03 * L; n.brow.rz = 0.05 * kijk; n.mond.sx = 1 + 0.12 * a + 0.06 * kijk; n.mond.x = 0.02 * R;
    } });
  },
  egel() {   // Roller Hog: grote goedmoedige egel met mos en bladeren tussen de stekels; rolt zich op tot een bal waar Snuf overheen loopt
    const CY = 1.7, N = { lijf: [null, 0, 0, 0], bal: ['lijf', 0, CY, 0], buik: ['bal', 0.20, 0.85, 0.5], kop: ['bal', 1.05, 1.38, 0.35], oog: ['kop', 1.50, 1.66, 0.85], pup: ['oog', 1.50, 1.66, 0.85], oor: ['kop', 1.02, 1.98, 0.6], mond: ['kop', 1.80, 1.18, 0.7], fN: ['bal', 0.78, 0.62, 0.62], fV: ['bal', 0.98, 0.62, -0.45], aN: ['bal', -0.72, 0.62, 0.62], aV: ['bal', -0.50, 0.62, -0.45], slaap: ['kop', 1.50, 1.60, 0.85], na: ['bal', -0.98, 2.95, 0.3], g1: ['bal', 0, CY, 0], g2: ['bal', 0, CY, 0], g3: ['bal', 0, CY, 0] }, B = Rig.bones(N), BR = 0x8a4a28, TA = 0xc89060, CR = 0xffd0a8, IV = 0xfff0d8, GR = 0x3fb060, MO = 0xa6f23a, LE = 0x6b3a22, GO = 0xffcf2e;
    const C = (h) => new THREE.Color(h);
    const g = geoH('egel', (b) => {
      b.add(blobGeo((x, y, z) => [x * 1.30, CY + y * 1.30, z * 1.18], 24, 15), BR, { b: B.bal, g: 0 });
      // stekels: dikke kegels in banen, allemaal met de slag mee naar achteren; donkere voet, lichte punt
      const kI = C(IV), kT = C(TA), riem = (a, f) => Math.abs(Math.cos(a) * Math.cos(f) + 0.16) < 0.12 && f > 0.2;
      for (const [f, n0, L, w, o] of [[-0.36, 14, 0.58, 0.20, 0.5], [0, 21, 0.60, 0.20, 0], [0.40, 18, 0.58, 0.20, 0.5], [0.78, 11, 0.62, 0.20, 0.2], [1.16, 5, 0.62, 0.20, 0.1]]) for (let i = 0; i < n0; i++) {
        const a = (i + o + 0.22 * (hash(i * 3 + f * 10) - 0.5)) / n0 * TAU; if (riem(a, f)) continue; const cf = Math.cos(f), sf = Math.sin(f), d = [Math.cos(a) * cf, Math.sin(a) * cf, sf], q = Math.max(0, sf); let tx = lerp(-Math.sin(a), -1, Math.min(1, q * 1.3)), ty = lerp(Math.cos(a), 0.35, Math.min(1, q * 1.3)); const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; const uit = 0.80 * (1 - 0.8 * q), mee = 0.52 + 0.45 * q, l = L * (0.88 + 0.24 * hash(i * 7 + f * 31)), v = [d[0] * uit + tx * mee, d[1] * uit + ty * mee, d[2] * 0.42];
        const p = [d[0] * 1.16, CY + d[1] * 1.16, d[2] * 1.06], at = (u, k2 = 0) => [p[0] + v[0] * l * u + d[0] * k2, p[1] + v[1] * l * u + d[1] * k2, p[2] + v[2] * l * u + d[2] * k2]; const P = [[...at(0), w], [...at(0.52, 0.05), w * 0.74], [...at(0.56, 0.05), w * 0.71], [...at(1.0, 0.05 + 0.12 * q), 0.012]];
        b.tube(i % 4 === 1 ? TA : BR, P, { b: B.bal, seg: 5, div: 1, g: 0, paint: (x, y, z) => { const u = ((x - p[0]) * v[0] + (y - p[1]) * v[1] + (z - p[2]) * v[2]) / (l * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2])); return u > 0.60 ? [kI, 1] : null; } });
      }
      // leren tuigje: riem om het lijf met een gesp
      { const R = [], n0 = 13; for (let i = 0; i < n0; i++) { const a = -1.12 + i / (n0 - 1) * (1.12 + PI / 2); R.push([-0.16, CY + Math.sin(a) * 1.50, Math.cos(a) * 1.50, 0.05, 0.16]); } b.add(loftH(R, { seg: 8, div: 1, ref: [1, 0, 0] }), LE, { b: B.bal, g: 0.5 }); const vk = (x, y) => (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.4 * x, Math.sign(s) * Math.abs(s) ** 0.4 * y]; }, pl = (f, h, z, o) => { const V = []; for (let i = 0; i < 16; i++) V.push(f(i / 16 * TAU)); const q = plaat(V, 0.06, 0.015, 1); q.rotateX(-0.12); b.add(q, h, { b: B.bal, p: [-0.16, 1.95, z], g: 0.6, ...o }); }; pl(vk(0.25, 0.21), GO, 1.58, {}); pl(vk(0.14, 0.11), LE, 1.63, { ...LOS, gl: 0 }); pl(vk(0.035, 0.16), GO, 1.68, { ...LOS }); }
      const blaadje = (k, x, y, z, a, s, c, nerf = 0x8a4a28) => { const V = [[0, 0], [0.13, 0.13], [0.34, 0.17], [0.56, 0.08], [0.74, 0], [0.56, -0.09], [0.34, -0.16], [0.13, -0.12]], D = (q) => q.map(([X, Y, w]) => { const u = X * s, v = Y * s, ca = Math.cos(a), sa = Math.sin(a); return [x + u * ca - v * sa, y + u * sa + v * ca, ...(w ? [w] : [])]; }); b.add(blad(D(V), 0.045, z, 3), c, { b: B[k], g: 0 }); b.add(streep(null, D([[-0.10, -0.02, 0.022 * s], [0.25, 0.01, 0.020 * s], [0.64, 0, 0.006]]), { z: z + 0.062, m: 3 }), nerf, { ...LOS, b: B[k], gl: 0 }); };
      const mos = (k, a, f, s) => { const d = [Math.cos(a) * Math.cos(f), Math.sin(a) * Math.cos(f), Math.sin(f)], p = [d[0] * 1.40, CY + d[1] * 1.40, d[2] * 1.36], tx = -Math.sin(a), ty = Math.cos(a); for (const [u, r, c] of [[-0.24, 0.17, GR], [0.26, 0.15, GR], [0, 0.23, MO]]) b.add(zet(bol(12, 5), [p[0] + tx * u * s, p[1] + ty * u * s, p[2] + 0.04], [r * s * 1.15, r * s, r * s]), c, { b: B[k], g: 0 }); };
      mos('bal', 2.02, 0.45, 1.0); mos('bal', 0.95, 0.60, 0.85); mos('bal', -2.5, 0.55, 0.9);
      blaadje('bal', -0.66, 2.50, 1.30, 2.5, 0.90, 0xffcf2e); blaadje('bal', 0.55, 2.55, 1.35, 1.15, 0.85, GR, 0x1f8a80); blaadje('bal', -1.05, 1.50, 1.30, 3.0, 0.80, 0xff9226);
      blaadje('na', -0.98, 2.95, 0.35, 2.35, 1.05, 0xff9226);
      // groei: steeds meer blad en hoedjes blijven aan hem plakken
      const zwam = (k, a, f, s, c) => { const d = [Math.cos(a) * Math.cos(f), Math.sin(a) * Math.cos(f), Math.sin(f)], R = 1.42, p = [d[0] * R, CY + d[1] * R, d[2] * R], rz = a - PI / 2, u = 0.22 * s; b.tube(IV, [[p[0], p[1], p[2], 0.09 * s], [p[0] + Math.cos(a) * u, p[1] + Math.sin(a) * u, p[2] + 0.05, 0.08 * s]], { b: B[k], seg: 8, div: 1, g: 0 }); const h = opp([[0, 0.30], [0.15, 0.27], [0.28, 0.14], [0.30, 0.02], [0.22, -0.03], [0, -0.03]]).geo(18, 7), q = zet(h, [p[0] + Math.cos(a) * u, p[1] + Math.sin(a) * u, p[2] + 0.05], s, [0.35 * Math.sin(f), 0, rz]); b.add(q, c, { b: B[k], g: 0.4 }); for (const [x, y, r] of [[-0.10, 0.15, 0.055], [0.09, 0.20, 0.045], [0.16, 0.07, 0.04]]) { const X = x * s, Y = y * s, cx = p[0] + Math.cos(a) * u + X * Math.cos(rz) - Y * Math.sin(rz), cy = p[1] + Math.sin(a) * u + X * Math.sin(rz) + Y * Math.cos(rz); b.add(druk([q], vlekje(cx, cy, r * s, r * s, 0, 0, 7), { d: 0.012, m: 2, r: 1 }), 0xffffff, { ...LOS, b: B[k], gl: 0 }); } };
      zwam('g1', 1.35, 0.15, 1.15, 0xff4b4b); blaadje('g1', 1.05, 1.95, 1.25, 0.35, 0.95, 0xff9226); blaadje('g1', -0.55, 0.75, 1.20, 4.1, 0.9, GR, 0x1f8a80); mos('g1', 2.75, 0.35, 0.9);
      zwam('g2', 2.75, 0.25, 1.25, 0x25e6d2); zwam('g2', -0.95, 0.20, 1.0, 0xff4b4b); blaadje('g2', 0.35, 2.95, 0.95, 1.5, 1.0, 0xffcf2e); blaadje('g2', -1.35, 1.15, 0.85, 3.7, 1.0, 0xff9226); blaadje('g2', 0.55, 0.65, 1.15, -0.9, 0.9, 0xffcf2e);
      zwam('g3', 0.45, 0.30, 1.35, 0xffcf2e); zwam('g3', -2.2, 0.25, 1.2, 0xff4b4b); zwam('g3', 2.05, 0.75, 1.05, 0x25e6d2); blaadje('g3', 1.35, 1.35, 0.90, -0.3, 1.0, GR, 0x1f8a80); blaadje('g3', -0.35, 3.10, 0.65, 1.8, 1.0, GR, 0x1f8a80);
      // buik en poten
      b.add(blobGeo((x, y, z) => { const a = Math.atan2(y, x), r = 1 + 0.035 * Math.sin(a * 17); return [0.18 + x * 1.10 * r, 0.86 + y * 0.46 * r, 0.44 + z * 0.66]; }, 36, 9), CR, { b: B.buik, g: 0 });
      for (const [k, x, z, v] of [['fN', 0.70, 0.72, 0], ['fV', 0.92, -0.45, 1], ['aN', -0.72, 0.72, 0], ['aV', -0.50, -0.45, 1]]) { const c = v ? TA : CR; b.add(vlees([[x, 0.66, z, 0.27], [x + 0.01, 0.38, z + 0.02, 0.215], [x + 0.03, 0.20, z + 0.04, 0.19]], { seg: 10, n: 4 }), c, { b: B[k], g: 0 }); b.add(vlees([[x - 0.03, 0.15, z + 0.06, 0.155, 0.20], [x + 0.13, 0.145, z + 0.06, 0.15, 0.21], [x + 0.24, 0.125, z + 0.06, 0.115, 0.18]], { seg: 10, n: 3 }), c, { b: B[k], g: 0 }); }
      // kop: ronde wang die uitloopt in een opgewipte snuit
      const kop = vlees([[0.92, 1.42, 0.30, 0.60, 0.60], [1.28, 1.42, 0.34, 0.60, 0.60], [1.66, 1.30, 0.36, 0.41, 0.46], [1.98, 1.27, 0.37, 0.24, 0.28], [2.24, 1.36, 0.38, 0.145, 0.17]], { seg: 22, n: 10 }); b.add(kop, CR, { b: B.kop, g: 0 });
      b.add(zet(bol(18, 7), [2.34, 1.43, 0.40], [0.165, 0.145, 0.15]), 0x4a2a6e, { b: B.kop, g: 0.9 });
      const ink = (g2, k, c = 0x1a0b38, gl = 0) => b.add(g2, c, { ...LOS, b: B[k], gl }); ink(druk([kop], vlekje(1.30, 1.17, 0.17, 0.105, 0.1, 0, 10), { d: 0.012 }), 'kop', 0xff8a6a, 0.2);
      ink(streep([kop], [[2.12, 1.20, 0.008], [1.94, 1.115, 0.024], [1.72, 1.09, 0.027], [1.53, 1.17, 0.018], [1.47, 1.26, 0.006]], { d: 0.02 }), 'mond');
      oog(b, { p: [1.42, 1.62, 0.80], r: 0.225, dir: [0.42, 0.10, 1], bw: B.oog, bp: B.pup, huid: CR, lid: 0.10, scheef: 0.22, pr: 0.56, kijk: [0.14, 0.02] }); oog(b, { p: [1.80, 1.58, 0.62], r: 0.165, dir: [0.75, 0.10, 0.8], bw: B.oog, bp: B.pup, huid: CR, lid: 0.10, scheef: -0.18, pr: 0.56, kijk: [0.10, 0.02] });
      b.add(loftH([[1.16, 1.84, 0.94, 0.020], [1.33, 1.975, 0.98, 0.044], [1.55, 2.03, 0.94, 0.022]], { seg: 7, div: 2 }), LE, { b: B.oog, j: DUN, g: 0 });
      ink(streep([kop], [[1.24, 1.60, 0.008], [1.34, 1.50, 0.030], [1.50, 1.47, 0.034], [1.64, 1.53, 0.026], [1.72, 1.64, 0.007]], { d: 0.03 }), 'slaap');
      // kuif van stekels over het voorhoofd, rond oor
      for (let i = 0; i < 7; i++) { const u = i / 6, x = 1.50 - 0.62 * u, y = 2.0 - 0.10 * (1 - u) + 0.06 * u, z = 0.10 + 0.55 * Math.sin(u * PI * 0.8), a = 1.35 + 0.95 * u; b.tube(i % 2 ? TA : BR, [[x, y - 0.12, z, 0.15], [x + Math.cos(a) * 0.24, y + Math.sin(a) * 0.20, z, 0.10], [x + Math.cos(a + 0.35) * 0.50, y + Math.sin(a + 0.35) * 0.44, z, 0.010]], { b: B.kop, seg: 6, div: 1, g: 0, c2: i % 2 ? TA : BR, gy: [y + 0.10, y + 0.30] }); }
      for (const [y0, h, h2, s, z] of [[1.55, BR, 0, 1, 0.80], [1.20, TA, 0, 1, 0.76], [0.92, BR, 0, 0.9, 0.70]]) b.tube(h, [[0.92, y0, z, 0.17], [0.70, y0 + 0.08, z + 0.12, 0.13], [0.42, y0 + 0.10, z + 0.10, 0.01]], { b: B.kop, seg: 6, div: 1, g: 0 });
      const oorG = zet(bol(18, 6), [1.00, 1.98, 0.72], [0.225, 0.245, 0.10], [0, 0, 0.25]); b.add(oorG, CR, { b: B.oor, g: 0 }); ink(druk([oorG], vlekje(1.01, 1.97, 0.125, 0.145, 0.25, 0, 9), { d: 0.02 }), 'oor', 0xe8a490);
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.7, cy: 1.7, on(a, s) { if (a === 'land') { s.lt = 0; s.action = 'rol'; } }, anim(n, dt, t, k, s, q) {
      const los = s.action === 'loop', sp = s.action === 'spring', gr = clamp(q.groei || 0, 0, 1), rol = q.rol || 0; s.m = damp(s.m ?? (los ? 0 : 1), los ? 0 : 1, 16, dt); s.st = damp(s.st || 0, sp ? 1 : 0, 15, dt); s.lt = (s.lt ?? 9) + dt; s.gr = damp(s.gr || 0, los ? 0 : gr, 8, dt);
      const m = s.m, l = 1 - m, dl = clamp(s.vr === undefined ? 0 : (rol - s.vr) / Math.max(dt, 1e-3), -14, 14); s.vr = rol; s.om = damp(s.om || 0, dl, 7, dt);
      // sjokken: elke stap zakt het lijf en deint de kop na
      const w = t * 7.2, stap = Math.abs(Math.sin(w)), sch = 1 + 0.35 * s.gr, pl = s.lt < 0.2 ? Math.sin(s.lt / 0.2 * PI) : 0, na = s.lt > 0.2 && s.lt < 0.5 ? 0.05 * Math.sin((s.lt - 0.2) / 0.3 * PI) : 0, y = 0.10 * l + 0.05 * stap * l;
      n.lijf.sy = sch * (1 - 0.24 * pl + 0.15 * s.st + na); n.lijf.sx = sch * (1 + 0.15 * pl - 0.09 * s.st - na * 0.5); n.lijf.sz = sch;
      n.bal.rz = m * rol + l * 0.035 * Math.sin(w); n.bal.y = y - 0.04 * l; n.bal.sy = 1 - 0.07 * l; n.bal.sx = 1 + 0.04 * l;
      // opgerold: kop en poten vouwen naar het midden van de bal, tevreden met de ogen dicht
      n.kop.x = -0.26 * m + 0.03 * Math.sin(w - 0.8) * l; n.kop.y = 0.74 * m + (0.05 * Math.sin(w * 2 - 1.0) - 0.10) * l; n.kop.z = 1.15 * m; n.kop.rz = -1.95 * m + 0.05 * Math.sin(w - 1.1) * l; n.kop.sx = n.kop.sy = 1 - 0.22 * m; n.kop.sz = 1 - 0.3 * m; n.oor.rz = 0.14 * Math.sin(w * 2 - 1.8) * l + 0.3 * m;
      n.buik.x = -0.52 * m; n.buik.y = 0.40 * m; n.buik.z = 0.72 * m; n.buik.sx = 1 - 0.32 * m; n.buik.sy = 1 + 0.10 * m;
      for (const [f, i, x, py, r] of [[n.fN, 0, -0.62, 0.72, -1.7], [n.aV, 0, 0.2, 0.5, 0], [n.aN, 1, 0.40, 0.22, 0.95], [n.fV, 1, -0.4, 0.5, 0]]) { const h = w + i * PI, c = Math.max(0, Math.cos(h)), ach = f === n.aV || f === n.fV; f.x = 0.24 * Math.sin(h) * l + x * m; f.y = (0.17 * c - y - 0.02) * l + py * m; f.rz = (0.30 * Math.sin(h) - 0.25 * c) * l + r * m; f.z = ach ? 0 : 0.95 * m; const z = ach ? Math.max(0.001, l) : 1 - 0.15 * m; f.sx = f.sy = f.sz = z; }
      n.na.rz = 0.12 * Math.sin(t * 5) * l + m * (clamp(-s.om * 0.075, -0.9, 0.9) + 0.16 * Math.sin(t * 27) * Math.min(1, Math.abs(s.om) / 4));
      for (const [o, i] of [[n.g1, 0], [n.g2, 1], [n.g3, 2]]) { const u = clamp((s.gr - 0.10 - i * 0.28) / 0.16, 0, 1), z = Math.max(0.001, back(u)); o.sx = o.sy = o.sz = u ? z : 0.001; }
      const dicht = m > 0.5; n.oog.sy = dicht ? 0.001 : knipper(t, 3.4); n.oog.sx = n.oog.sz = dicht ? 0.001 : 1; n.oog.z = dicht ? -0.5 : 0; n.slaap.sx = n.slaap.sy = dicht ? 1 : 0.001; n.slaap.z = dicht ? 0 : -0.5; n.pup.x = 0.016 * Math.sin(t * 0.9); n.pup.y = 0.012 * Math.sin(t * 1.3); n.pup.z = 0.03; n.mond.sx = 1 + 0.06 * Math.sin(t * 1.7);
    } });
  },
  bommer() {   // paddenstoelmannetje dat een gietijzeren reuzenbom op zijn hoofd draagt: de hoed zakt in, de knieën buigen door, de lont vonkt
    const BY = 2.62, N = { lijf: [null, 0, 0.42, 0], hoed: ['lijf', 0, 1.40, 0], bom: ['lijf', 0, 1.62, 0], lont: ['bom', 0.20, BY + 1.08, 0], vonk: ['lont', 0.62, BY + 1.44, 0.05], doods: ['bom', ...face(0.12, BY - 0.02, 0.96)], eL: ['lijf', ...face(-0.165, 1.10, 0.35)], eR: ['lijf', ...face(0.175, 1.085, 0.34)], pL: ['eL', ...face(-0.165, 1.10, 0.35)], pR: ['eR', ...face(0.175, 1.085, 0.34)], brow: ['lijf', ...face(0, 1.28, 0.42)], mond: ['lijf', ...face(0.01, 0.815, 0.42)], aL: ['lijf', ...face(-0.34, 0.86, 0.04)], aR: ['lijf', ...face(0.34, 0.86, 0.04)], fL: [null, 0, 0.52, 0.18], fR: [null, 0, 0.52, -0.18], drup: ['lijf', ...face(-0.52, 1.20, 0.30)] }, B = Rig.bones(N);
    const g = geoH('bommer', (b) => {
      const H = 0xffd9b8, HD = 0xe8a490, IJ = 0x1a0b38;
      // lijf: gedrongen peer, hemd, brede sjouwriem, broek
      const lijf = opp([[0, 1.52], [0.27, 1.47], [0.365, 1.26], [0.385, 1.05], [0.355, 0.86], [0.375, 0.72], [0.415, 0.58], [0.385, 0.47], [0.22, 0.40], [0, 0.39]], (p) => { p.x += 0.05 * Math.sin((p.y - 0.3) * 2.2); return p; }); b.add(lijf.geo(18, 5, 0.1, 0.55), H, { b: B.lijf, g: 0.3 }); b.add(lijf.geo(18, 3, 0.52, 0.72, 0.018), 0xffffff, { b: B.lijf, g: 0 }); b.add(lijf.geo(18, 4, 0.72, 1, 0.020), 0x4452ff, { b: B.lijf, g: 0 }); b.add(lijf.geo(18, 2, 0.655, 0.745, 0.055), 0x8a4a28, { b: B.lijf, g: 0.5 });
      for (const s of [-1, 1]) b.add(loftH([[...face(s * 0.24, 0.78, 0.29), 0.045, 0.02], [...face(s * 0.29, 0.95, 0.20), 0.045, 0.02]], { seg: 8, div: 2, ref: FD }), 0xffffff, { ...LOS, b: B.lijf, gl: 0 });
      b.add(lijf.plak(FA, 0.70, (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.4 * 0.10, Math.sign(s) * Math.abs(s) ** 0.4 * 0.075]; }, 0.07, 16), 0xffcf2e, { b: B.lijf, j: DUN, g: 0.6 }); b.add(lijf.plak(FA, 0.70, (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.4 * 0.05, Math.sign(s) * Math.abs(s) ** 0.4 * 0.035]; }, 0.08, 12), 0x8a4a28, { ...LOS, b: B.lijf, gl: 0 });
      // hoed: door het gewicht ingedeukt tot een schaal, rand golft en hangt voor
      const hoed = opp([[0, 1.52], [0.30, 1.53], [0.50, 1.66], [0.66, 1.69], [0.80, 1.58], [0.85, 1.44], [0.79, 1.39]], (p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z); p.y += 0.03 * p.z + r * r * (0.055 * Math.sin(a * 3 + 0.6) + 0.03 * Math.sin(a * 5)) - 0.05 * p.x; return p; }), dicht = opp([[0.80, 1.402], [0.55, 1.45], [0, 1.47]]); b.add(hoed.geo(28, 9), 0xff4b4b, { b: B.hoed, g: 0.5 }); b.add(dicht.geo(18, 2), 0xffd0a8, { b: B.hoed, g: 0 });
      for (const [a, v, x, y] of [[0.62, 0.66, 0.13, 0.10], [-0.12, 0.70, 0.17, 0.12], [-0.95, 0.65, 0.12, 0.10], [1.35, 0.72, 0.09, 0.10], [0.25, 0.86, 0.06, 0.045], [-0.62, 0.86, 0.05, 0.04]]) b.add(hoed.plak(FA + a, v, rondje(x, y), 0.012, 13), 0xfff4e4, { ...LOS, b: B.hoed });
      // gezicht: grote ogen, opgetrokken wenkbrauwen, bolle wangen en op elkaar geklemde tanden
      for (const s of [-1, 1]) { const L = s < 0, e = L ? 'eL' : 'eR'; oog(b, { p: N[e].slice(1), r: L ? 0.165 : 0.150, dir: [FD[0] + FR[0] * s * 0.12, 0.05, FD[2] + FR[2] * s * 0.12], bw: B[e], bp: B[L ? 'pL' : 'pR'], huid: H, lid: 0.12, scheef: -s * 0.25, pr: 0.42, kijk: [0.10, 0.12] });
        b.add(loftH([[...face(s * 0.07, L ? 1.36 : 1.335, 0.44), 0.026], [...face(s * 0.17, L ? 1.355 : 1.325, 0.46), 0.036], [...face(s * 0.29, L ? 1.29 : 1.265, 0.41), 0.014]], { seg: 6, div: 2 }), 0x4a2a6e, { b: B.brow, j: DUN, g: 0 }); b.ell(0xff9a8a, face(s * 0.255, 0.90, 0.31), [0.095, 0.078, 0.07], { ...LOS, b: B.mond, r: [0, RY, 0], gl: 0, seg: [12, 7] }); }
      b.add(loftH([[...face(0.005, 1.02, 0.38), 0.05], [...face(0.03, 0.985, 0.48), 0.085, 0.08], [...face(0.04, 0.955, 0.53), 0.07]], { seg: 10, div: 2 }), HD, { b: B.lijf, g: 0.7 });
      { const M = (P, dz, h, o = {}) => { const m = plaat(P, 0.03, 0.006); m.rotateY(RY); b.add(m, h, { b: B.mond, p: face(0.01, 0.815, 0.415 + dz), ...o }); }; M([[-0.155, 0.045], [-0.05, 0.040], [0.08, 0.055], [0.165, 0.030], [0.150, -0.045], [0.03, -0.062], [-0.12, -0.055]], 0, 0x2a0a2c, { ...LOS, gl: 0 }); M([[-0.128, 0.030], [0, 0.026], [0.135, 0.022], [0.122, -0.030], [0.01, -0.042], [-0.10, -0.036]], 0.022, 0xffffff, LOS); for (const u of [-0.06, 0.01, 0.075]) M([[u - 0.006, 0.026, 1], [u + 0.006, 0.026, 1], [u + 0.003, -0.034, 1], [u - 0.003, -0.034, 1]], 0.030, 0x8d6fcc, { ...LOS, gl: 0 }); }
      // armen: schouder, elleboog naar buiten, platte handen met vingers tegen het ijzer
      for (const s of [-1, 1]) { const k = B[s < 0 ? 'aL' : 'aR'], F = (u, y, d, r, q) => [...face(s * u, y, d), r, q ?? r]; b.add(loftH([F(0.25, 0.84, 0.02, 0.095), F(0.47, 0.98, 0.12, 0.118), F(0.63, 1.24, 0.20, 0.088), F(0.70, 1.48, 0.26, 0.112), F(0.665, 1.72, 0.32, 0.070), F(0.68, 1.86, 0.37, 0.118, 0.085), F(0.705, 1.98, 0.42, 0.095, 0.07)], { seg: 9, div: 2, kap: [0, 0.8] }), H, { b: k, g: 0.3 }); for (const [u0, u1, y1, d1, r] of [[0.63, 0.57, 2.13, 0.58, 0.047], [0.70, 0.71, 2.19, 0.55, 0.052], [0.77, 0.84, 2.13, 0.46, 0.046]]) b.add(loftH([F(u0, 1.93, 0.40, r * 1.08), F((u0 + u1) / 2, (1.95 + y1) / 2, (0.46 + d1) / 2 + 0.03, r), F(u1, y1, d1, r * 0.86)], { seg: 6, div: 1 }), H, { b: k, j: DUN, g: 0.3 }); b.add(loftH([F(0.64, 1.82, 0.37, 0.05), F(0.53, 1.88, 0.46, 0.052), F(0.46, 1.98, 0.52, 0.038)], { seg: 6, div: 1 }), H, { b: k, j: DUN, g: 0.3 }); }
      // benen: door de knieën, stevige werklaarzen
      for (const [f, s] of [['fL', 1], ['fR', -1]]) { const z = 0.18 * s, k = B[f]; b.add(loftH([[-0.02, 0.55, z, 0.165], [0.08, 0.40, z + 0.05 * s, 0.148], [0.0, 0.24, z + 0.04 * s, 0.11]], { seg: 11, div: 2 }), 0x4452ff, { b: k, g: 0.2 }); laarsH(b, k, 0, z + 0.04 * s, 0.215, { c: 0x8a4a28, om: 0xc89060, s: 0.94 }); }
      // bom: gietijzer met gietnaad, butsen en een zwaar uitgezakte onderkant
      const bom = opp([[0, BY + 0.93], [0.34, BY + 0.87], [0.70, BY + 0.62], [0.92, BY + 0.20], [0.955, BY - 0.18], [0.80, BY - 0.60], [0.46, BY - 0.87], [0, BY - 0.95]]); b.add(bom.geo(36, 14), IJ, { b: B.bom, g: 0 });
      b.add(bom.geo(32, 1, 0.560, 0.585, 0.014), 0x4a2a6e, { ...LOS, b: B.bom, gl: 0 });
      b.add(bom.plak(PI / 2 + 0.52, 0.29, (t) => { const x = Math.cos(t), y = Math.sin(t); return [x * 0.30 + 0.05 * y * y, y * (0.115 + 0.035 * x)]; }, 0.012, 18, 0.62), 0xc4d0ea, { ...LOS, b: B.bom, gl: 0.8 }); b.add(bom.plak(PI / 2 + 0.98, 0.45, rondje(0.05, 0.085), 0.012, 10), 0xc4d0ea, { ...LOS, b: B.bom, gl: 0.8 });
      for (const [a, v, x, y, r] of [[0.75, 0.72, 0.10, 0.035, 0.5], [-0.50, 0.30, 0.085, 0.03, -0.4]]) { b.add(bom.plak(PI / 2 + a, v, rondje(x, y), 0.010, 10, r), 0x5a6480, { ...LOS, b: B.bom, gl: 0 }); }
      { const t = -0.17, h = [0.17, BY, 0]; b.add(opp([[0.36, 0.80], [0.32, 0.91], [0.25, 0.97], [0.25, 1.05], [0.32, 1.08], [0.32, 1.16], [0.22, 1.19], [0, 1.17]].reverse()).geo(20, 14), 0xb4c0d8, { b: B.bom, p: h, r: [0, 0, t], g: 0.8, c2: 0x5a6480, gy: [BY + 0.80, BY + 1.02] }); }
      b.add(loftH([[0.18, BY + 1.06, 0, 0.082], [0.27, BY + 1.30, 0.02, 0.078], [0.42, BY + 1.45, 0.04, 0.074], [0.62, BY + 1.44, 0.05, 0.060]], { seg: 7, div: 5, f: (u, h) => 1 + 0.14 * Math.sin(u * 40 + h) }), 0xffd0a8, { b: B.lont, j: DUN, g: 0 });
      for (const [R, r, c, z, gl] of [[0.37, 0.17, 0xff9226, 0, 0.9], [0.24, 0.12, 0xffcf2e, 0.05, 1], [0.12, 0.07, 0xffffff, 0.09, 1]]) b.add(plaat(vonkVorm(6, R, r, z * 6), 0.05, 0.01), c, { b: B.vonk, p: [0.62, BY + 1.44, 0.07 + z], g: 0, gl, ...(z ? LOS : {}) });
      // waarschuwingsbord op de romp
      { const a = FA - 0.125, v = 0.50, P = (r, u, h, o = {}) => b.add(bom.plak(a, v, r, u, 20), h, { b: B.doods, ...LOS, ...o }); P(rondje(0.40), 0.020, 0xfff0d8, { j: DUN, gl: 0 }); P(rondje(0.335), 0.034, 0xff4b4b, { gl: 0.7 }); P((t) => { const x = Math.cos(t), y = Math.sin(t); return [x * (0.038 + 0.020 * (y + 1)), 0.070 + y * 0.145]; }, 0.046, 0xffffff, { gl: 1 }); b.add(bom.plak(a, v + 0.074, rondje(0.047), 0.046, 14), 0xffffff, { b: B.doods, ...LOS, gl: 1 }); }
      b.add(loftH([[...face(-0.52, 1.27, 0.30), 0.006], [...face(-0.52, 1.20, 0.30), 0.045], [...face(-0.52, 1.15, 0.30), 0.052]], { seg: 9, div: 2 }), 0x56e6e6, { b: B.drup, j: DUN, g: 1, gl: 0.3 });
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.0, cy: 1.6, anim(n, dt, t, k, s) {
      // elke stap valt het gewicht in zijn knieën; de bom komt net later aan en veert na. Soms dreigt hij om te kieperen en vangt hij hem op.
      const w = t * 16.5, q = Math.sin(w), d = w / PI + 0.15, z1 = zak(d), z2 = zak(d - 0.13), wi = fr(t / 3.7), kan = wi > 0.62 ? Math.sin((wi - 0.62) / 0.38 * PI) : 0, zw = 0.055 * Math.sin(w * 0.5 - 0.7) + 0.13 * kan * Math.sin((wi - 0.62) * 24);
      n.lijf.y = 0.06 - 0.12 * z1; n.lijf.sy = 1.02 - 0.09 * z1; n.lijf.sx = n.lijf.sz = 1 + 0.05 * z1; n.lijf.rz = -0.05 + 0.03 * q - 0.45 * zw; n.hoed.sy = 1.04 - 0.16 * z2; n.hoed.sx = n.hoed.sz = 1 + 0.05 * z2; n.hoed.rz = 0.3 * zw;
      n.bom.y = 0.05 - 0.09 * z2; n.bom.rz = zw; n.bom.sy = 1 - 0.025 * z2; n.bom.sx = n.bom.sz = 1 + 0.018 * z2; const r = clamp((0.05 - 0.09 * z2) / 1.0, -0.1, 0.1); n.aL.sy = 1 + r - 0.5 * zw; n.aR.sy = 1 + r + 0.5 * zw; n.aL.rz = n.aR.rz = 0.75 * zw;
      stapH(n, w, 0.17, 0.17);
      const p = Math.pow(0.5 + 0.5 * Math.sin(t * 9), 4); n.doods.sx = n.doods.sy = n.doods.sz = 0.90 + 0.16 * p; n.doods.x = 0.02 * p; n.doods.z = 0.03 * p;
      const tel = Math.floor(t * 14), v = 0.85 + 0.45 * hash(tel); n.vonk.sx = n.vonk.sy = v; n.vonk.rz = hash(tel + 5) * TAU; n.lont.rz = -0.8 * zw + 0.06 * Math.sin(w - 1.4);
      const kn = knipper(t, 2.9); n.eL.sy = n.eR.sy = kn; n.pL.y = n.pR.y = 0.02 + 0.03 * kan; n.pL.x = n.pR.x = 0.015; n.brow.y = 0.02 * z1 + 0.045 * kan; n.mond.sx = 1 + 0.08 * z1; n.mond.sy = 1 + 0.16 * z1 + 0.25 * kan;
      const u = fr(t * 0.85), dr = u < 0.5 ? u / 0.5 : 0; n.drup.x = -0.55 * dr; n.drup.y = 0.55 * dr - 1.3 * dr * dr; n.drup.rz = -0.6 * dr; n.drup.sx = n.drup.sy = n.drup.sz = u < 0.5 ? Math.min(1, dr * 5) * (1 - sst(0.8, 1, dr)) + 0.001 : 0.001;
    } });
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
      const w = s.web; if (w) { const v = haal ? 0.018 + 0.02 * hap : 0.008; w.rotation.z = v * Math.sin(s.ph * 1.0); w.scale.set(1 - v * Math.sin(s.ph * 2), 1 + v * 1.4 * Math.sin(s.ph * 2), 1); w.position.y = 7.0 + n.lijf.y * 0.5; } n.abd.sx = n.abd.sz = 1 + 0.03 * Math.sin(t * 3) + (eet ? 0.10 * Math.sin(Math.min(1, k * 2.5) * PI) : 0); n.abd.rz = 0.04 * Math.sin(t * 1.7);
      const open = haal ? 0.10 + 0.55 * hap : eet ? 0.30 + 0.30 * Math.sin(t * 26) : los ? 0.5 * Math.exp(-k * 3) : 0.06 + 0.05 * Math.sin(t * 2.6); n.kL.rz = -open; n.kR.rz = open;
      for (let i = 0; i < 4; i++) for (const z of [-1, 1]) { const p = n['p' + i + (z < 0 ? 'L' : 'R')]; if (!i && haal) { const w = Math.sin(s.ph + (z > 0 ? PI : 0)); p.y = 0.16 * w; p.rz = z * (0.10 - 0.16 * w); } else p.rz = z * ((haal ? 0.05 : 0.07) * Math.sin(t * (haal ? 5 : 1.9) + i * 1.7 + z) + (eet ? -0.16 + 0.06 * Math.sin(t * 20 + i) : 0) + (los ? 0.35 * Math.exp(-k * 3) : 0)); }
    } }); S.web = new THREE.Mesh(webGeo(), webMat()); S.web.position.set(0, 7.0, -1.2); S.web.renderOrder = -1; S.web.frustumCulled = false; S.root.add(S.web); S.webStuk = (v) => { S.web.geometry = webGeo(v); };
    // de hangdraad: loopt van zijn achterpoten langs zijn lijf naar beneden en eindigt in een kleverige knoop; wiegt zacht, het eind komt achteraan
    const dr = S.draad = new THREE.Mesh(draadGeo(), webMat()); { const kn = new THREE.Mesh(_kn, dr.material); kn.position.set(0, -1, 0.02); kn.frustumCulled = false; dr.add(kn); } dr.position.set(0, 0.35, 0.3); dr.frustumCulled = false; dr.visible = false; S.root.add(dr);
    S.hang = (L, dt, t) => { dr.visible = L > 0; if (!L) return; dr.scale.set(1.7, L + 0.35, 1); dr.rotation.z = 0.018 * Math.sin(t * 1.1); dr.children[0].scale.set(1.5 / 1.7, 1.5 / (L + 0.35), 1); dr.children[0].rotation.z = 0.10 * Math.sin(t * 1.5 - 0.9); }; return S;
  },
  zaad() {   // zwevend distelzaad: een stekelige bol onder een plukje pluis; ontwijken als je op de vuurvogel zit
    const N = { lijf: [null, 0, 0, 0], pluis: ['lijf', 0, 0.75, 0], bol: ['lijf', 0, 0, 0] }, B = Rig.bones(N);
    const g = geoOf('zaad', (b) => {
      b.add(bol(20, 12), 0x8a4ad8, { b: B.bol, s: [0.72, 0.72, 0.6], g: 0.3 }); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = 0.68; b.add(new THREE.ConeGeometry(0.15, 0.55, 6), 0xffe0a0, { b: B.bol, p: [Math.cos(a) * (r + 0.2), Math.sin(a) * (r + 0.2), 0], r: [0, 0, a - PI / 2], g: 0 }); }
      for (const [x, y] of [[-0.25, 0.2], [0.22, 0.1], [0, -0.3]]) b.add(new THREE.ConeGeometry(0.13, 0.4, 6), 0xffe0a0, { b: B.bol, p: [x, y, 0.6], r: [PI / 2 - 0.4, 0, 0], g: 0 });
      b.tube(0x3f8f4a, [[0, 0.6, 0, 0.07], [0.04, 1.2, 0, 0.05], [0, 1.6, 0, 0.05]], { b: B.pluis, seg: 6 }); for (let i = 0; i < 9; i++) { const a = PI * (0.12 + 0.76 * i / 8), l = 0.95; b.tube(0xfff6e6, [[0, 1.6, 0, 0.035], [Math.cos(a) * l * 0.6, 1.6 + Math.sin(a) * l * 0.6, 0, 0.03], [Math.cos(a) * l, 1.6 + Math.sin(a) * l * 0.85, 0, 0.09]], { b: B.pluis, seg: 5 }); }
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1, cy: 0, anim(n, dt, t, k, s) { const p = s.p0 ?? (s.p0 = Math.random() * 6); n.lijf.rz = 0.16 * Math.sin(t * 1.7 + p); n.pluis.rz = 0.14 * Math.sin(t * 2.6 + p + 1); n.pluis.sx = 1 + 0.06 * Math.sin(t * 5 + p); n.bol.rz = 0.25 * Math.sin(t * 1.2 + p); } });
  },
  vuurvogel() {   // onze vuurvogel: glad lijf, brede waaiers van grote veren, stevige haaksnavel
    const N = { lijf: [null, 0, 1.25, 0], kop: ['lijf', 0.72, 1.72, 0], bek: ['kop', 1.28, 1.98, 0.05], vN: ['lijf', 0.12, 1.62, 0.34], tN: ['vN', -0.12, 2.46, 0.34], vV: ['lijf', 0.12, 1.62, -0.34], tV: ['vV', -0.12, 2.46, -0.34], s1: ['lijf', -0.85, 1.02, 0], s2: ['lijf', -0.85, 1.02, 0], s3: ['lijf', -0.85, 1.02, 0], poot: ['lijf', 0.05, 0.8, 0], kuif: ['kop', 0.86, 2.28, 0], lid: ['kop', 1.09, 2.13, 0.34], oN: ['lijf', 0.12, 1.55, 0.34], oV: ['lijf', 0.12, 1.55, -0.34], dN: ['lijf', 0.45, 1.55, 0.34], dV: ['lijf', 0.45, 1.55, -0.34] }, B = Rig.bones(N), RO = 0xff4b4b, OR = 0xff9226, GO = 0xffcf2e, BL = 0x2f86f0, PA = 0x4452ff, IN = 0x1a0b38;
    const g = geoOf('vuurvogel', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      // veer: gebogen blad vanaf (x, y) onder hoek a met lengte l en breedte w; krom = buiging, de punt in een tweede kleur met een V-rand
      const dk = (c) => ((c >> 16 & 255) * 0.80 << 16) | ((c >> 8 & 255) * 0.56 << 8) | ((c & 255) * 0.80); let ver = 0;      // ver: de achterste vleugel is donkerder
      const veer = (k, x, y, z, a, l, w, krom, c, c2, o = {}) => { if (ver) { c = dk(c); if (c2) c2 = dk(c2); } const P = []; for (let i = 0; i < 5; i++) { const u = i / 4, h = a + krom * (u - 0.35), r = l * u; P.push([x + Math.cos(h) * r, y + Math.sin(h) * r, z, w * [0.42, 0.80, 1.0, 0.86, 0.34][i], 0.045]); } const q = { seg: 8, n: 8, k0: 0, k1: 0.95 }, g1 = o.g ?? 0.62; if (!c2) { b.add(vlees(P, q), c, { b: k, g: 0 }); return; } b.add(vlees(P, { ...q, tot: g1, v: 0.09 }), c, { b: k, g: 0 }); b.add(vlees(P, { ...q, van: g1, v: 0.09 }), c2, { b: k, g: 0 });
        if (o.as) ink(streep(null, [[P[0][0], P[0][1], 0.006], [P[2][0], P[2][1], 0.013], [(P[3][0] * 2 + P[4][0]) / 3, (P[3][1] * 2 + P[4][1]) / 3, 0.004]], { z: z + 0.04, m: 4 }), k); };
      // staart: drie lange sierveren met een oogvlek, korte dekveren eroverheen
      veer(B.s1, -0.72, 1.08, -0.12, PI - 0.16, 2.35, 0.19, -0.30, RO, GO, { g: 0.66 }); veer(B.s3, -0.72, 0.98, -0.04, PI + 0.38, 2.0, 0.18, 0.26, RO, OR, { g: 0.6 }); veer(B.s2, -0.72, 1.03, 0.06, PI + 0.07, 2.85, 0.215, -0.12, OR, GO, { g: 0.70, as: 1 });
      veer(B.s1, -0.62, 1.12, 0.12, PI - 0.10, 1.15, 0.15, -0.2, PA); veer(B.s3, -0.62, 0.98, 0.13, PI + 0.32, 1.05, 0.15, 0.2, PA); veer(B.s2, -0.60, 1.05, 0.17, PI + 0.10, 1.30, 0.16, 0, BL);
      // vleugels: armpennen aan de arm, handpennen in een waaier vanaf de pols, dekveren als één zachte rand eroverheen
      for (const [v, t, z, q] of [['vV', 'tV', -0.34, -1], ['vN', 'tN', 0.34, 1]]) { ver = q < 0;
        const zz = (i) => z - q * 0.02 * i; [[3.02, 1.00], [2.80, 1.28], [2.58, 1.50], [2.38, 1.66]].forEach(([a, l], i) => veer(B[v], -0.02 - 0.02 * i, 1.62 + 0.17 * i, zz(4 - i), a, l, 0.205, 0.28, RO, OR, { g: 0.66 }));
        [[2.36, 1.42], [2.14, 1.62], [1.92, 1.74], [1.70, 1.72], [1.47, 1.52]].forEach(([a, l], i) => veer(B[t], -0.12 + 0.035 * i, 2.36 + 0.03 * i, zz(3 - i * 0.8), a, l, 0.185, 0.24, OR, GO, { g: 0.56, as: q > 0 && i === 2 }));
        // arm en dekveren
        b.add(vlees([[0.16, 1.50, z * 0.8, 0.30, 0.17], [0.05, 1.86, z, 0.255, 0.12], [-0.03, 2.22, z, 0.20, 0.10], [-0.04, 2.58, z, 0.12, 0.08]], { seg: 14, n: 8 }), ver ? dk(BL) : BL, { b: B[v], g: 0.2 });
        if (q > 0) for (const [k, x, y, a, l] of [['vN', -0.10, 1.86, 2.75, 0.50], ['vN', -0.12, 2.12, 2.50, 0.52], ['tN', -0.10, 2.40, 2.22, 0.50]]) veer(B[k], x, y, z + 0.075, a, l, 0.135, 0.2, PA); else veer(B.vV, -0.10, 2.0, z + 0.06, 2.6, 0.6, 0.2, 0.2, PA);
      }
      // poten: bevederde dij, loopbeen met kniknop, drie tenen met een nagel
      for (const z of [-0.2, 0.24]) { b.add(vlees([[-0.06, 0.92, z, 0.20, 0.18], [0.0, 0.68, z, 0.145], [0.05, 0.52, z, 0.075]], { seg: 10, n: 5 }), BL, { b: B.poot, g: 0 }); b.add(vlees([[0.04, 0.58, z, 0.052], [0.09, 0.38, z, 0.045], [0.12, 0.20, z, 0.058]], { seg: 8, n: 5 }), GO, { b: B.poot, g: 0 }); for (const [dx, dy, e] of [[0.33, -0.06, 0.05], [0.16, -0.17, 0.1], [-0.22, -0.08, 0]]) b.add(vlees([[0.12, 0.21, z, 0.050], [0.12 + dx * 0.55, 0.23 + dy * 0.35, z + e, 0.046], [0.12 + dx, 0.18 + dy, z + e, 0.014]], { seg: 7, n: 4 }), GO, { b: B.poot, g: 0 }); }
      // lijf: ronde borst, slanke stuit, hals die doorloopt in de kop; warme bef over de borst
      const lijf = vlees([[-1.02, 1.04, 0, 0.10, 0.14], [-0.62, 1.04, 0, 0.30, 0.34], [-0.12, 1.13, 0, 0.50, 0.50], [0.32, 1.32, 0, 0.51, 0.52], [0.64, 1.64, 0, 0.36, 0.40], [0.82, 1.92, 0, 0.31, 0.33]], { seg: 22, n: 18 }); b.add(lijf, BL, { b: B.lijf, g: 0.3 });
      ink(druk([lijf], [[0.96, 1.62], [0.72, 1.56], [0.50, 1.36], [0.34, 1.10], [0.10, 0.92], [0.16, 0.74], [0.48, 0.80], [0.80, 1.06], [0.95, 1.36]], { c: [0.60, 1.20], r: 5 }), B.lijf, OR);
      for (const [x, y] of [[0.44, 1.16], [0.64, 1.36], [0.58, 1.02]]) ink(streep([lijf], [[x - 0.09, y + 0.05, 0.004], [x, y - 0.035, 0.020], [x + 0.10, y + 0.03, 0.004]], { d: 0.03, sch: 1 }), B.lijf, OR); for (const [x, y] of [[-0.42, 1.16], [-0.20, 0.96], [-0.52, 0.93]]) ink(streep([lijf], [[x - 0.11, y + 0.05, 0.004], [x, y - 0.045, 0.024], [x + 0.11, y + 0.04, 0.004]], { sch: 1 }), B.lijf, BL);
      // kuif, kop, snavel
      for (const [a, l, c, z, h] of [[2.60, 0.72, OR, -0.06, 0.5], [2.16, 0.98, RO, -0.02, 0.55], [1.72, 0.92, RO, 0.02, 0.6]]) veer(B.kuif, 0.90, 2.18, z, a, l, 0.125, h, c, GO, { g: 0.55 });
      const kop = vlees([[0.70, 1.86, 0, 0.30, 0.30], [0.90, 2.03, 0, 0.375, 0.35], [1.12, 2.06, 0, 0.33, 0.31], [1.26, 2.04, 0, 0.22, 0.22]], { seg: 22, n: 9 }); b.add(kop, BL, { b: B.kop, g: 0.3 });
      ink(druk([kop], [[0.90, 2.12], [1.02, 2.27], [1.20, 2.25], [1.33, 2.10], [1.25, 1.92], [1.08, 1.86], [0.94, 1.95]]), B.kop, 0xffffff);
      const oog = zet(bol(22, 6), [1.10, 2.11, 0.33], [0.135, 0.150, 0.06]); b.add(oog, IN, { b: B.kop, g: 0 }); ink(druk([oog], [[1.03, 2.06], [1.07, 2.015], [1.14, 2.01], [1.19, 2.06], [1.13, 2.055]], { d: 0.02 }), B.kop, OR, 0.5); ink(druk([oog], vlekje(1.065, 2.175, 0.042, 0.038, 0.4, 2, 7), { d: 0.02 }), B.kop, 0xffffff, 1); ink(druk([oog], vlekje(1.15, 2.125, 0.015, 0.015, 0, 1, 6), { d: 0.02 }), B.kop, 0xffffff, 1);
      b.add(zet(bol(20, 6), [1.10, 2.11, 0.36], [0.155, 0.170, 0.06]), BL, { b: B.lid, g: 0 }); ink(streep(null, [[0.92, 2.17, 0.005], [0.98, 2.275, 0.020], [1.11, 2.315, 0.022], [1.23, 2.265, 0.006]], { z: 0.43 }), B.kop);
      const sn = vlees([[1.24, 2.05, 0.04, 0.20, 0.17], [1.46, 2.075, 0.04, 0.165, 0.14], [1.68, 2.00, 0.04, 0.115, 0.10], [1.80, 1.86, 0.04, 0.060, 0.06], [1.81, 1.72, 0.04, 0.014, 0.02]], { seg: 14, n: 12, k0: 0.3 }); b.add(sn, GO, { b: B.kop, g: 0.65 }); ink(streep([sn], [[1.33, 2.00, 0.006], [1.40, 1.985, 0.013], [1.47, 2.00, 0.004]], { d: 0.02 }), B.kop, OR); ink(druk([sn], vlekje(1.39, 2.12, 0.030, 0.016, 0.3, 1)), B.kop);
      b.add(vlees([[1.20, 1.92, 0.03, 0.115, 0.13], [1.42, 1.885, 0.03, 0.085, 0.10], [1.60, 1.865, 0.03, 0.022, 0.04]], { seg: 10, n: 6, k0: 0.3 }), OR, { b: B.bek, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'vlieg', r: 1.5, cy: 1.2, anim(n, dt, t, k, s, q) {
      const slag = s.action === 'slag' && k < 0.32; if (s.action === 'slag' && k <= dt) s.ph = 0; if (s.action === 'slag') s.zw = 1; if (s.action === 'zadel') s.zw = 1; if (s.action === 'vlieg' || s.action === 'grijp') s.zw = 0; s.ph = (s.ph || 0) + dt * (slag ? 20 : s.zw ? 2.4 : s.action === 'vlieg' ? 9 : 10.5);
      // neerslag snel en breed, opslag trager met gevouwen handpennen; het lijf hangt een tel achter de vleugels aan
      const f = s.ph + 0.35 * Math.sin(s.ph), c = Math.cos(f), a = 0.70 - (slag ? 0.95 : 0.74) * c, naijl = 0.50 * Math.sin(f - 0.35), hang = s.action !== 'vlieg', op = Math.max(0, -Math.sin(f)), zw = Math.sin(f - 0.9);
      n.vN.rx = a; n.vV.rx = -a; n.tN.rx = -naijl; n.tV.rx = naijl; n.vN.rz = 0.12 * c + 0.10 * op; n.vV.rz = 0.12 * c + 0.06 * op; n.tN.rz = 0.20 * op - 0.10 * (1 - op); n.tV.rz = 0.20 * op - 0.06 * (1 - op);
      // op zijn rug: vleugels wijd open (omhoog zweven) of strak naar achteren gevouwen (vrije val)
      const rit = s.action === 'open' ? 1 : s.action === 'dicht' ? 0 : -1; if (rit >= 0) s.op = s.op === undefined ? rit : damp(s.op, rit, rit ? 16 : 13, dt); else s.op = undefined;
      // plat heeft hij drie paar getekende vleugels: gewoon (klapperen), wijd open en strak dichtgevouwen
      const plat = ST.n === 5, toon = (b, x, y = x) => { b.sx = x; b.sy = y; }, NUL = 0.0001; toon(n.oN, NUL); toon(n.oV, NUL); toon(n.dN, NUL); toon(n.dV, NUL); toon(n.vN, 1); toon(n.vV, 1); toon(n.tN, 1); toon(n.tV, 1); n.poot.sx = n.poot.sy = n.poot.sz = 1; n.kuif.sy = 1;
      const o = rit < 0 ? 0 : s.op, D = rit < 0 ? 0 : 1 - o, fl = rit === 1 ? Math.max(0, k - 0.30) * 6.2 : 0, st = Math.cos(fl), tr = 0.035 * Math.sin(t * 38) * D;      // eerst wijd open blijven hangen, dan grote rustige slagen
      if (rit >= 0) { n.tN.rx = n.tV.rx = 0;
        if (plat) { n.vN.rx = n.vV.rx = 0; toon(n.vN, NUL); toon(n.vV, NUL); if (o > 0.45) { const blad = (f) => { const v = 0.30 + 0.75 * Math.cos(f); return Math.abs(v) < 0.24 ? (v < 0 ? -0.24 : 0.24) : v; }, g = 0.55 + 0.45 * o; toon(n.oN, g, blad(fl) * g); toon(n.oV, g, blad(fl - 0.18) * g); n.oN.rz = 0.58 + 0.10 * Math.sin(fl) + 0.5 * D; n.oV.rz = -0.42 + 0.10 * Math.sin(fl) + 0.6 * D; } else { toon(n.dN, 1, 1 + 0.5 * o); toon(n.dV, 1, 1 + 0.5 * o); n.dN.rz = tr - 0.7 * o; n.dV.rz = -0.10 - tr - 0.8 * o; } }
        else { n.vN.rx = lerp(0.10, 0.20 + 0.72 * st, o); n.vV.rx = -n.vN.rx; n.vN.rz = lerp(1.72, 0.52, o) + tr; n.vV.rz = lerp(1.60, -0.62, o) - tr; n.vN.z = 1.15; n.vN.y = -0.276 - 0.10 * o; n.vV.z = -0.5; n.vV.y = 0.12;      // Snuf zit ertussen: voorste vleugel vóór zijn been, achterste achter zijn rug
          n.tN.rz = lerp(0.42, 0, o); n.tV.rz = lerp(0.36, 0, o); n.tN.rx = -0.35 * Math.sin(fl) * o; n.tV.rx = -n.tN.rx; toon(n.vN, lerp(0.62, 1.15, o), lerp(0.95, 1.15, o)); toon(n.vV, lerp(0.62, 1.15, o), lerp(0.95, 1.15, o)); } }
      else if (ST.n === 5) { const v = 0.24 + 0.80 * c; n.vN.rx = n.vV.rx = n.tN.rx = n.tV.rx = 0; n.vN.sy = v; n.vV.sy = 0.24 + 0.80 * Math.cos(f - 0.2); n.tN.sy = n.tV.sy = 1 + 0.25 * Math.sin(f - 0.35) * Math.sign(v || 1); n.vN.rz *= 0.6; n.tN.rz *= 0.5; n.tV.rz *= 0.5; }      // plat: de vleugel klapt als een papieren blad om
      n.lijf.y = 0.11 * Math.cos(f - 0.5); s.rz = damp(s.rz || 0, rit >= 0 || s.action === 'zadel' ? 0 : clamp((q.vy || 0) * 0.022, -0.35, 0.4), 12, dt); n.lijf.rz = (hang ? s.rz : 0.05 * Math.sin(t * 2)) + 0.025 * zw; s.st = damp(s.st || 0, n.lijf.rz, 5, dt);
      n.kop.rz = -0.6 * n.lijf.rz + 0.04 * Math.sin(t * 3) - 0.04 * zw; n.kuif.rz = 0.12 * Math.sin(f - 1.6) + (slag ? 0.35 : 0) + 0.3 * (n.lijf.rz - s.st); n.bek.rz = slag ? -0.42 : -0.03 - 0.10 * Math.max(0, Math.sin(t * 1.1) - 0.9) * 8;
      ['s2', 's1', 's3'].forEach((v, i) => { n[v].rz = 0.075 * Math.sin(f - 1.2 - i * 0.7) + 0.05 * Math.sin(t * 2.3 - i) - 0.9 * (n.lijf.rz - s.st) - 0.25 * n.lijf.rz + (slag ? [0, -0.10, 0.10][i] : 0); }); n.poot.rz = hang ? -n.lijf.rz : -0.9 + 0.06 * zw;
      if (rit >= 0) {      // duik: kop, rug en staart op één lijn, pootjes ingetrokken, kuif plat · zweven: borst omhoog, staart als een waaier, poten los eronder
        n.lijf.y = 0.10 * Math.sin(fl) * o; n.lijf.rz = lerp(0.10 + 0.05 * Math.sin(fl), -0.42 + 0.4 * tr, D); n.kop.rz = lerp(-0.12 - 0.04 * Math.sin(fl), 0.40, D); n.kuif.rz = lerp(-0.10 + 0.12 * Math.sin(fl - 0.8), 0.62 + 2 * tr, D); n.kuif.sy = lerp(1, 0.72, D); n.bek.rz = lerp(k < 0.35 ? -0.40 : -0.05, 0.02, D);
        n.poot.rz = lerp(0.18 + 0.16 * Math.sin(fl - 0.6), -1.42, D); n.poot.sx = n.poot.sy = n.poot.sz = lerp(1, 0.66, D);
        const w = 0.05 * Math.sin(t * 26); n.s2.rz = lerp(-0.22 + 0.10 * Math.sin(fl - 0.9), 0.36 + w, D); n.s1.rz = lerp(-0.62 + 0.10 * Math.sin(fl - 1.1), 0.50 + 0.8 * w, D); n.s3.rz = lerp(0.24 + 0.10 * Math.sin(fl - 0.7), 0.14 + 1.2 * w, D); }
      const dicht = fr(t / 2.6) > 0.95 ? 1 : 0.001; n.lid.sx = n.lid.sy = n.lid.sz = dicht;
    } });
  },
  kanonkrab() {   // krab met een gietijzeren scheepskanon op een houten affuit, vastgesjord met touw; één grote en één kleine schaar
    const N = { lijf: [null, 0, 0.7, 0], loop: ['lijf', 0, 1.35, 0], eL: ['lijf', 1.00, 1.06, 0.58], eR: ['lijf', 1.22, 1.02, 0.28], pL: ['eL', 1.02, 1.70, 0.74], pR: ['eR', 1.40, 1.64, 0.32], s1: ['lijf', 1.0, 0.66, 0.55], t1: ['s1', 1.80, 1.06, 0.95], s2: ['lijf', 0.92, 0.72, -0.5], p1: [null, 0.36, 0.62, 0.5], p2: [null, 0, 0.62, 0.55], p3: [null, -0.55, 0.62, 0.5], p4: [null, 0.5, 0.62, -0.5], p5: [null, 0, 0.62, -0.5], p6: [null, -0.5, 0.62, -0.5], mond: ['lijf', 0.68, 1.06, 1.0] }, B = Rig.bones(N);
    const g = geoH('kanonkrab', (b) => {
      const c = 0xff4b4b, d = 0xc22a3a, L = 0xffd0a8, IJ = 0x5a6480, KO = 0xffcf2e, HO = 0x8a4a28, HL = 0xc89060, T = 0xfff0d8;
      // schild: breed en gewelfd met een scherpe rand, ribbels achteraan en stompe horens; lichte onderkant
      const vorm = (p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z); p.y += 0.10 * p.x * r * 0.5 + 0.02 * r * Math.sin(a * 7); p.z *= 0.80; p.x += 0.06 * Math.max(0, p.x) * r; return p; }, rug = opp([[0, 1.24], [0.42, 1.20], [0.78, 1.04], [1.02, 0.84], [1.10, 0.70], [1.06, 0.64]], vorm), buik = opp([[1.05, 0.655], [0.90, 0.50], [0.55, 0.40], [0, 0.38]], vorm);
      b.add(rug.geo(24, 7), c, { b: B.lijf, g: 0.3 }); b.add(buik.geo(20, 3), L, { b: B.lijf, g: 0 }); b.add(rug.geo(24, 1, 0.90, 0.985, 0.022), 0xff9226, { ...LOS, b: B.lijf, gl: 0 });
      for (const [a, s] of [[2.55, 1], [2.95, 0.8], [0.25, 0.7]]) { const p = rug.P(a, 0.93), n = rug.N(a, 0.93); b.add(loftH([[p.x - n.x * 0.05, p.y, p.z - n.z * 0.05, 0.11 * s], [p.x + n.x * 0.12 * s, p.y + 0.03, p.z + n.z * 0.12 * s, 0.075 * s], [p.x + n.x * 0.26 * s, p.y + 0.13 * s, p.z + n.z * 0.2 * s, 0.015]], { seg: 8, div: 2 }), c, { b: B.lijf, g: 0.4 }); }
      for (const [a, v, x, y] of [[2.05, 0.66, 0.13, 0.085], [2.42, 0.62, 0.08, 0.06], [1.72, 0.74, 0.06, 0.045]]) b.add(rug.plak(a, v, rondje(x, y), 0.012, 13), 0xffb87a, { ...LOS, b: B.lijf });
      // gezicht: oogstelen, vriendelijke bek, wangetjes
      for (const [e, p, r, lid] of [['eR', 'pR', 0.20, 0.10], ['eL', 'pL', 0.245, 0.20]]) { const [, x, y, z] = N[e], [, X, Y, Z] = N[p]; b.add(loftH([[x - 0.02, y - 0.14, z - 0.06, 0.135], [x + 0.01, y + 0.12, z, 0.085], [X - 0.05, Y - 0.15, Z - 0.05, 0.095], [X - 0.03, Y - 0.02, Z - 0.06, 0.16]], { seg: 9, div: 2 }), c, { b: B[e], g: 0.7 }); oog(b, { p: [X, Y + 0.03, Z], r, dir: [0.55, 0.02, 0.84], bw: B[e], bp: B[p], huid: c, lid, scheef: 0.2, pr: 0.46, kijk: [0.10, 0.05] }); }
      b.add(loftH([[0.44, 1.14, 1.05, 0.016], [0.55, 1.01, 1.05, 0.042], [0.78, 1.00, 1.05, 0.044], [0.95, 1.15, 1.05, 0.016]], { seg: 6, div: 3 }), 0x1a0b38, { ...LOS, b: B.mond, gl: 0 }); b.add(plaat([[-0.05, 0.05, 1], [0.05, 0.05, 1], [0.045, -0.05], [-0.035, -0.055]], 0.03, 0.004), 0xffffff, { ...LOS, b: B.mond, p: [0.70, 0.955, 1.10], s: 1.3, r: [0, 0, 0.03] });
      // scharen: gebogen arm, bolle hand, vaste vinger en een losse duim met knobbels
      const schaar = (k, tk, z, q, x0, y0) => { const X = (x) => x0 + (x - x0) * q, Y = (y) => y0 + (y - y0) * q, P = (a) => a.map(([x, y, dz, r, s]) => [X(x), Y(y), z + dz * q, r * q, (s ?? r) * q]);
        b.add(loftH([[0.96, 0.66, z * 0.55, 0.13], ...P([[1.24, 0.46, 0, 0.115], [1.52, 0.54, 0.04, 0.125]])], { seg: 10, div: 2 }), d, { b: B[k], g: 0.6 });
        b.add(loftH(P([[1.46, 0.58, 0.04, 0.13, 0.12], [1.60, 0.78, 0.06, 0.29, 0.21], [1.62, 1.06, 0.06, 0.30, 0.22], [1.54, 1.36, 0.06, 0.205, 0.16], [1.56, 1.60, 0.05, 0.12, 0.10], [1.70, 1.78, 0.04, 0.03, 0.03]]), { seg: 13, div: 2 }), c, { b: B[k], g: 0.9 });
        b.add(loftH(P([[1.78, 0.98, 0.06, 0.13, 0.13], [1.96, 1.16, 0.06, 0.135, 0.12], [2.00, 1.42, 0.05, 0.095, 0.09], [1.86, 1.66, 0.04, 0.025, 0.025]]), { seg: 10, div: 2 }), c, { b: B[tk], g: 0.9 }); for (const [x, y, r] of [[1.735, 1.40, 0.055], [1.665, 1.55, 0.042]]) b.ell(L, [X(x), Y(y), z + 0.12 * q], r * q, { ...LOS, b: B[k], gl: 0, seg: [8, 6] }); b.ell(L, [X(1.88), Y(1.42), z + 0.13 * q], 0.045 * q, { ...LOS, b: B[tk], gl: 0, seg: [8, 6] });
        if (q > 0.9) for (const [x, y, r] of [[1.47, 0.86, 0.045], [1.55, 0.74, 0.03]]) b.ell(0xffb87a, [X(x), Y(y), z + 0.27 * q], r, { ...LOS, b: B[k], gl: 0, seg: [8, 5] }); };
      schaar('s2', 's2', -0.85, 0.72, 1.0, 0.66); schaar('s1', 't1', 0.92, 1, 1.0, 0.66);
      // poten: dij omhoog, scheen als een sikkel naar een punt
      for (const [k, x, v] of [['p1', 0.34, 0.66], ['p2', -0.10, -0.16], ['p3', -0.58, -0.98]]) { b.add(loftH([[x, 0.60, 0.50, 0.12], [lerp(x, v, 0.55), 0.70, 0.84, 0.125], [v, 0.60, 1.05, 0.085]], { seg: 8, div: 2 }), c, { b: B[k], g: 0.7 }); b.add(loftH([[v - 0.01, 0.64, 1.04, 0.090], [v + 0.10 * Math.sign(v), 0.42, 1.12, 0.085], [v + 0.09 * Math.sign(v), 0.17, 1.12, 0.055], [v - 0.02 * Math.sign(v), 0.0, 1.08, 0.012]], { seg: 8, div: 2, kap: [0.8, 0] }), d, { b: B[k], g: 0.6 }); }
      for (const [k, x, v] of [['p4', 0.5, 0.82], ['p5', 0.0, -0.18], ['p6', -0.5, -0.80]]) b.add(loftH([[x, 0.60, -0.5, 0.10], [v, 0.66, -0.86, 0.10], [v * 1.08, 0.36, -0.96, 0.07], [v, 0.02, -0.92, 0.012]], { seg: 6, div: 1 }), d, { b: B[k], g: 0.4 });
      // affuit: twee gezaagde wangen met nerf, bouten, en een sjorring om het schild
      for (const z of [-0.60, 0.60]) { b.add(plaat([[-0.66, 1.00, 1], [-0.62, 1.22, 1], [-0.36, 1.27, 1], [-0.30, 1.42, 1], [-0.12, 1.50], [0.14, 1.50], [0.30, 1.40, 1], [0.38, 1.24, 1], [0.60, 1.18, 1], [0.62, 0.96, 1], [0.0, 1.04]], 0.15, 0.025, 3), HO, { b: B.lijf, p: [0, 0, z], g: 0.2 }); if (z > 0) { for (const [x0, y0, x1, y1] of [[-0.56, 1.16, -0.20, 1.20], [-0.42, 1.09, 0.24, 1.13], [0.10, 1.21, 0.50, 1.13]]) b.add(loftH([[x0, y0, z + 0.08, 0.008], [(x0 + x1) / 2, (y0 + y1) / 2 + 0.025, z + 0.08, 0.015], [x1, y1, z + 0.08, 0.006]], { seg: 5, div: 2 }), 0x4a2a6e, { ...LOS, b: B.lijf, gl: 0 }); b.add(new THREE.CylinderGeometry(0.115, 0.13, 0.12, 14), IJ, { b: B.lijf, p: [0, 1.35, z + 0.09], r: [PI / 2, 0, 0], j: DUN, g: 0.8 }); b.ell(0xb4c0d8, [-0.02, 1.37, z + 0.15], [0.05, 0.05, 0.02], { ...LOS, b: B.lijf, seg: [8, 5] }); } }
      for (const x of [-0.50, 0.24]) b.add(loftH([[x, 1.14, 0.70, 0.055], [x * 1.06, 1.02, 0.80, 0.055], [x * 1.12, 0.84, 0.90, 0.055], [x * 1.12, 0.62, 0.88, 0.055], [x * 1.0, 0.46, 0.72, 0.05]], { seg: 5, div: 3, f: (u, h) => 1 + 0.16 * Math.sin(u * 40 + h) }), T, { b: B.lijf, j: DUN, g: 0 });
      // kanon wijst in ruststand naar +x: kulas met druif, versterkte banden, taps naar de monding die weer uitloopt
      const R = (P, o = {}) => { const q = new THREE.LatheGeometry(P.map(([r, x]) => new THREE.Vector2(r, x)), o.seg || 22); q.deleteAttribute('uv'); q.rotateZ(-PI / 2); q.translate(0, 1.45, 0); return q; }, glad = (P, n) => new THREE.SplineCurve(P.map((v) => new THREE.Vector2(...v))).getPoints(n).map((v) => [Math.max(0, v.x), v.y]);
      b.add(R(glad([[0, -0.74], [0.24, -0.71], [0.45, -0.58], [0.575, -0.34], [0.585, -0.05], [0.545, 0.35], [0.515, 0.80], [0.52, 1.10], [0.60, 1.36], [0.645, 1.46]], 11)), IJ, { b: B.loop, g: 1 }); b.add(R([[0.655, 1.45], [0.645, 1.50], [0.57, 1.505], [0.49, 1.36], [0.46, 0.9]]), 0x4a2a6e, { ...LOS, b: B.loop, gl: 0 });
      b.add(R(glad([[0, -1.02], [0.10, -1.00], [0.145, -0.90], [0.09, -0.80], [0.075, -0.74], [0.15, -0.69]], 9), { seg: 16 }), KO, { b: B.loop, g: 1 });
      for (const [x, r, w, h] of [[-0.36, 0.565, 0.085, 0.05], [0.26, 0.545, 0.075, 0.05], [1.44, 0.63, 0.085, 0.075]]) b.add(R([[r, x - w], [r + h, x - w * 0.75], [r + h * 1.25, x], [r + h, x + w * 0.75], [r, x + w]]), KO, { b: B.loop, g: 1 });
      for (let i = 0; i < 5; i++) { const a = -0.25 + i * 0.48; b.ell(T, [-0.36, 1.45 + Math.sin(a) * 0.63, Math.cos(a) * 0.63], [0.030, 0.030, 0.030], { ...LOS, b: B.loop, seg: [7, 5] }); }
      for (const [x, a, l, w] of [[0.80, 0.52, 0.30, 0.055], [1.16, 0.55, 0.07, 0.045]]) b.add(loftH([[x - l, 1.45 + Math.sin(a) * 0.545, Math.cos(a) * 0.545, w * 0.5, 0.012], [x, 1.45 + Math.sin(a) * 0.525, Math.cos(a) * 0.525, w, 0.012], [x + l * 0.8, 1.45 + Math.sin(a) * 0.525, Math.cos(a) * 0.525, w * 0.5, 0.012]], { seg: 8, div: 2 }), 0xc4d0ea, { ...LOS, b: B.loop, gl: 0.7 }); for (const [x, a, q] of [[0.62, -0.10, 0.05], [1.0, 0.05, 0.035], [0.0, 0.1, 0.04]]) b.ell(0x4a2a6e, [x, 1.45 + Math.sin(a) * 0.52, Math.cos(a) * 0.535], [q * 1.3, q * 0.7, 0.012], { ...LOS, b: B.loop, r: [0, 0, 0.4], gl: 0, seg: [8, 5] });
    });
    const S = rigActor(new Rig(g, N), { start: 'loop', r: 1.3, cy: 1.0, anim(n, dt, t, k, s, q) {
      const w = t * 19, mik = s.action === 'mik', vu = s.action === 'vuur', a = mik ? (s.h = q.hoek ?? 0.5) : vu ? s.h ?? 0.7 : 0.50 + 0.13 * Math.sin(t * 2.6), k2 = vu ? Math.exp(-k * 7) * Math.cos(k * 14) : 0; n.loop.rz = a; n.loop.x = -0.42 * k2 * Math.cos(a); n.loop.y = -0.42 * k2 * Math.sin(a); n.loop.sx = 1 - 0.38 * k2; n.loop.sy = n.loop.sz = 1 + 0.26 * k2;
      // hij leunt tegen de loop in en zijn ogen gaan mee; tijdens het lopen hobbelt het gewicht na
      const z1 = zak(w / PI), z2 = zak(w / PI - 0.16), loop = mik || vu ? 0.35 : 1; n.lijf.y = (0.05 - 0.09 * z1) * loop - 0.24 * k2; n.lijf.sy = 1 - 0.04 * z1 * loop - 0.10 * Math.max(0, k2); n.lijf.sx = 1 + 0.02 * z1 * loop + 0.05 * Math.max(0, k2); n.lijf.rz = (mik ? 0.20 * (a - 0.78) : 0.12 * k2) + 0.025 * Math.sin(w * 0.5) * loop; n.loop.rz += -n.lijf.rz - 0.04 * z2 * loop * (mik || vu ? 0 : 1); if (!mik && !vu) n.loop.y = -0.035 * z2;
      s.o = damp(s.o || 0, mik ? 0.45 * (a - 0.78) : 0, 14, dt); n.eL.rz = s.o + 0.06 * Math.sin(w - 0.9) * loop - 0.25 * k2; n.eR.rz = s.o + 0.06 * Math.sin(w - 1.6) * loop - 0.25 * k2; n.pL.y = n.pR.y = mik ? 0.07 * (a - 0.78) / 0.66 : 0; const kn = vu && k < 0.22 ? 0.12 : knipper(t, 3.5); n.pL.sy = n.pR.sy = kn;
      const poot = (o, f) => { const v = Math.sin(w + f), op = Math.max(0, Math.cos(w + f)); o.rz = (0.26 * v) * loop; o.x = 0.10 * v * loop; o.y = 0.14 * op * loop; }; poot(n.p1, 0); poot(n.p2, 2.2); poot(n.p3, 4.3); poot(n.p4, 3.2); poot(n.p5, 5.3); poot(n.p6, 1.1);
      const kl = Math.max(0, Math.sin(t * 5.2)) ** 6; n.s1.rz = -0.22 + 0.10 * Math.sin(t * 5.2 - 0.6) + (mik ? 0.5 * (a - 0.78) : 0) + 0.35 * k2; n.t1.rz = -0.34 * (1 - kl) - 0.1; n.s2.rz = 0.14 * Math.sin(t * 5.2 + 1.4) + 0.35 * k2; n.mond.sy = 1 + 0.9 * Math.max(0, k2); n.mond.sx = 1 - 0.15 * Math.max(0, k2);
    } }); return S;
  },
  geldkar() {   // houten mijnkar vol biljetten; een stoere mol met mijnlamp duwt, en rijdt tijdens de rit mee op de treeplank
    const MX = -2.12, gkG = (u, y, d) => { const q = face(u, y, d); return [MX + q[0], q[1], q[2]]; }, EL = gkG(-0.17, 1.655, 0.52), ER = gkG(0.17, 1.64, 0.50);
    const N = { kar: [null, 0.78, 0.4, 0], w1: ['kar', 0.78, 0.4, 0], w2: ['kar', -0.78, 0.4, 0], berg: ['kar', 0, 1.42, 0], laag2: ['berg', 0, 1.8, 0], laag3: ['laag2', 0, 2.2, 0], mol: [null, MX, 0.3, 0], kop: ['mol', MX, 1.28, 0], eL: ['kop', ...EL], eR: ['kop', ...ER], pL: ['eL', ...EL], pR: ['eR', ...ER], aL: ['mol', MX + 0.12, 1.12, 0.46], aR: ['mol', MX + 0.12, 1.12, -0.46], fL: [null, MX, 0.46, 0.36], fR: [null, MX, 0.46, -0.2], sjaal: ['mol', MX - 0.36, 1.24, 0.24], punt: ['sjaal', MX - 0.72, 1.26, 0.28] }, B = Rig.bones(N);
    const g = geoH('geldkar', (b) => {
      const HO = 0xc89060, HD = 0x8a4a28, IJ = 0x5a6480, IL = 0xb4c0d8, VA = 0x6a7498, HU = 0xffb09a, NF = 0x4a2a6e;
      // bak: rode ijzeren racekar met een koperen neus, een bliksemstreep, een grote koplamp en twee uitlaten
      const RO = 0xe0303c, RD = 0x9c1c34, CRE = 0xfff1cf, KP = 0xffb52e, ijz = (P, z, d, c, o = {}) => b.add(plaat(P, d, 0.03, 2), c, { b: B.kar, p: [0, 0, z], g: 0.6, ...o });
      ijz([[-1.30, 0.58], [0.98, 0.52], [1.48, 0.74], [1.62, 0.98], [1.46, 1.24], [1.30, 1.46], [-1.34, 1.50], [-1.50, 1.24], [-1.46, 0.80]], 0, 1.40, RO);
      ijz([[-1.30, 0.50], [1.00, 0.46], [1.20, 0.60, 0], [-1.34, 0.66, 0]], 0, 1.48, IJ, { g: 0.8 }); ijz([[-1.42, 1.38], [1.36, 1.34], [1.32, 1.54], [-1.42, 1.58]], 0, 1.52, IL, { g: 0.9 });
      ijz([[-1.40, 1.16, 1], [-0.10, 1.14, 1], [-0.24, 0.98, 1], [1.30, 1.06, 1], [0.44, 0.76, 1], [0.60, 0.90, 1], [-1.40, 0.88, 1]], 0.715, 0.03, CRE, { ...LOS, gl: 0.2, g: 0 });
      b.ell(KP, [1.50, 0.96, 0], [0.30, 0.30, 0.52], { b: B.kar, g: 0.8, seg: [14, 9] }); b.ell(RD, [1.76, 0.94, 0], [0.10, 0.13, 0.22], { b: B.kar, g: 0.4, seg: [10, 6] });
      b.ell(IJ, [1.24, 1.66, 0.30], [0.26, 0.25, 0.25], { b: B.kar, g: 0.9, seg: [14, 9] }); b.ell(0xfff6b8, [1.40, 1.66, 0.34], [0.15, 0.19, 0.20], { b: B.kar, ...LOS, gl: 1.2, g: 0, seg: [14, 8] });
      for (const [y, x0] of [[0.70, -1.62], [0.92, -1.74]]) { b.tube(IL, [[0.10, y - 0.06, 0.74, 0.06], [-1.10, y - 0.04, 0.82, 0.075], [x0, y + 0.08, 0.82, 0.085]], { b: B.kar, g: 1, div: 2 }); b.ell(NF, [x0 - 0.05, y + 0.09, 0.82], [0.03, 0.06, 0.06], { ...LOS, b: B.kar, gl: 0, seg: [8, 5] }); }
      for (const [x, y] of [[-1.24, 1.30], [-0.62, 1.29], [0.02, 1.28], [0.66, 1.27], [1.20, 1.24]]) b.ell(KP, [x, y, 0.72], [0.05, 0.05, 0.035], { b: B.kar, ...LOS, g: 1, seg: [8, 5] });
      // gegoten wielen: gebogen spaken, naaf met bout, een schilferplek zodat je ze ziet draaien
      for (const [k, x] of [['w1', 0.78], ['w2', -0.78]]) { b.tube(IJ, [[x, 0.4, -0.7, 0.07], [x, 0.4, 0.86, 0.07]], { b: B[k], div: 1, seg: 6 }); for (const z of [0.88, -0.72]) { const v = z > 0; b.add(new THREE.TorusGeometry(0.325, 0.088, v ? 6 : 4, v ? 24 : 10), IL, { b: B[k], p: [x, 0.4, z], g: 0.9 }); if (!v) continue; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, w = a + 0.35, m = a + 0.05; b.add(loftH([[x + Math.cos(a) * 0.05, 0.4 + Math.sin(a) * 0.05, z, 0.060, 0.045], [x + Math.cos(m) * 0.18, 0.4 + Math.sin(m) * 0.18, z, 0.040, 0.035], [x + Math.cos(w) * 0.32, 0.4 + Math.sin(w) * 0.32, z, 0.055, 0.045]], { seg: 6, div: 1, kap: [0, 0] }), IL, { b: B[k], j: DUN, g: 0.6 }); } b.ell(IJ, [x, 0.4, z + 0.03], [0.135, 0.135, 0.09], { b: B[k], g: 0.9, seg: [12, 7] }); b.add(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6), 0xffcf2e, { b: B[k], p: [x, 0.4, z + 0.12], r: [PI / 2, 0, 0], ...LOS }); b.ell(HD, [x + 0.25, 0.4 + 0.20, z + 0.075], [0.060, 0.035, 0.012], { ...LOS, b: B[k], r: [0, 0, 2.2], gl: 0, seg: [8, 4] }); } }
      // duwstang en treeplank achterop
      for (const z of [0.42, -0.42]) b.add(loftH([[-1.05, 1.0, z, 0.055], [-1.36, 1.05, z, 0.05], [-1.58, 1.2, z, 0.055]], { seg: 7, div: 2 }), IL, { b: B.kar, g: 0.9 }); b.tube(IL, [[-1.58, 1.2, -0.62, 0.062], [-1.58, 1.2, 0.64, 0.062]], { b: B.kar, g: 1, div: 1 });
      b.add(plaat([[-2.60, 0.215, 1], [-1.15, 0.20, 1], [-1.15, 0.305, 1], [-2.0, 0.29], [-2.57, 0.325, 1]], 0.62, 0.022, 2), HO, { b: B.kar, g: 0.2 }); b.add(loftH([[-2.45, 0.262, 0.32, 0.007], [-2.0, 0.25, 0.32, 0.012], [-1.6, 0.262, 0.32, 0.006]], { seg: 4, div: 2 }), HD, { ...LOS, b: B.kar, gl: 0 }); for (const z of [0.24, -0.24]) b.tube(IJ, [[-0.95, 0.55, z, 0.05], [-1.3, 0.3, z, 0.05]], { b: B.kar, div: 1, g: 1, seg: 6 });
      // geld: pakken met een crème band en een paddenstoel; elke hoek licht omgekruld
      const pak = (bn, x, y, z, ry = 0, rz = 0, q = 1, rx = 0) => { const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(q, q, q)), zet = (ge, c, o) => { const h = ge.clone().applyMatrix4(M); if (h.attributes.uv) h.deleteAttribute('uv'); b.add(h, c, { b: B[bn], g: 0.1, ...o }); }, vlak = (w, h, d, dx = 0) => { const p = new THREE.PlaneGeometry(w, h); p.translate(dx, 0, d); return p; };
        zet(plaat([[-0.43, -0.25, 1], [0.0, -0.245], [0.43, -0.25, 1], [0.435, 0.0], [0.43, 0.25, 1], [0.0, 0.258], [-0.43, 0.25, 1], [-0.435, 0]], 0.22, 0, 1), 0x3fb060); zet(vlak(0.72, 0.38, 0.119), 0xbdec66, LOS); zet(vlak(0.63, 0.29, 0.127), 0x3fb060, { ...LOS, gl: 0 }); for (const s of [-1, 1]) { const c = new THREE.CircleGeometry(0.062, 8); c.translate(s * 0.235, 0, 0.133); zet(c, 0xbdec66, LOS); }
        zet(plaat([[-0.155, -0.262, 1], [0.155, -0.262, 1], [0.155, 0.265, 1], [-0.155, 0.265, 1]], 0.26, 0), 0xfff1cf, { ...LOS, gl: 0 }); const kap = new THREE.CircleGeometry(0.115, 9, 0, PI); kap.scale(1, 1.08, 1); kap.translate(0, 0.0, 0.142); zet(kap, 0xff4b4b, LOS); const st = new THREE.PlaneGeometry(0.075, 0.11); st.translate(0, -0.055, 0.142); zet(st, 0xc89060, { ...LOS, gl: 0 }); };
      b.ell(0x1f8a80, [0, 1.40, 0], [1.22, 0.42, 0.70], { b: B.berg, g: 0, seg: [14, 6] });
      for (const [x, y, z, ry, rz, rx] of [[-0.45, 1.87, 0.1, 0.3, -0.42, -0.6], [0.44, 1.86, 0.12, -0.2, 0.24, -0.6], [-0.84, 1.66, 0.46, 0.15, 0.26, -0.5], [0.76, 1.68, 0.46, -0.2, 0.30, -0.5], [-0.06, 1.71, 0.56, -0.1, -0.08, -0.45]]) pak('berg', x, y, z, ry, rz, 0.92, rx);
      b.ell(0x1f8a80, [0, 1.84, 0], [0.86, 0.34, 0.52], { b: B.laag2, g: 0, seg: [12, 6] }); for (const [x, y, z, ry, rz, rx] of [[0.76, 1.94, 0.2, -0.3, -0.5, -0.5], [-0.56, 2.02, 0.36, 0.2, 0.34, -0.45], [0.18, 2.06, 0.42, -0.1, -0.13, -0.4]]) pak('laag2', x, y, z, ry, rz, 0.92, rx);
      b.ell(0x1f8a80, [0, 2.2, 0], [0.5, 0.28, 0.36], { b: B.laag3, g: 0, seg: [10, 5] }); for (const [x, y, z, ry, rz, rx] of [[-0.24, 2.38, 0.24, 0.2, 0.48, -0.35], [0.34, 2.37, 0.30, -0.2, -0.26, -0.4]]) pak('laag3', x, y, z, ry, rz, 0.92, rx);
      // mol: hangende buik en korte nek, leren vest met stiksel, rode halsdoek
      const romp = opp([[0, 1.42], [0.30, 1.36], [0.42, 1.18], [0.505, 0.92], [0.565, 0.68], [0.50, 0.44], [0.30, 0.34], [0, 0.33]], (p) => { p.x += MX + 0.05 * Math.sin((p.y - 0.4) * 2.6) + 0.04; p.z *= 1.02; return p; }); b.add(romp.geo(18, 8), VA, { b: B.mol, g: 0.2 }); b.add(romp.geo(18, 4, 0.12, 0.66, 0.035), HO, { b: B.mol, g: 0.2 }); b.add(romp.plak(FA, 0.44, (t) => { const y = Math.sin(t); return [Math.cos(t) * (0.17 - 0.05 * y), y * 0.36]; }, 0.055, 20), 0xffd0a8, { b: B.mol, ...LOS, gl: 0 });
      for (const s of [-1, 1]) for (const v of [0.34, 0.47]) b.add(romp.plak(FA - s * 0.52, v, rondje(0.040), 0.052, 9), HD, { ...LOS, b: B.mol, gl: 0 }); b.add(romp.plak(FA + 0.98, 0.53, (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.5 * 0.13, Math.sign(s) * Math.abs(s) ** 0.5 * 0.10]; }, 0.055, 14, 0.12), HD, { b: B.mol, ...LOS, gl: 0 });
      b.add(loftH(Array.from({ length: 7 }, (_, i) => { const a = -0.55 + i / 6 * 4.7; return [MX + 0.04 + Math.cos(a) * 0.39, 1.30 - 0.07 * Math.max(0, Math.cos(a - FA)) + (i % 2) * 0.012, Math.sin(a) * 0.39, 0.105 + (i % 2) * 0.012]; }), { seg: 7, div: 2, ref: [0, 1, 0] }), 0xff4b4b, { b: B.mol, g: 0 });
      b.add(loftH([[MX - 0.30, 1.25, 0.24, 0.06, 0.05], [MX - 0.52, 1.24, 0.29, 0.105, 0.04], [MX - 0.76, 1.26, 0.28, 0.115, 0.035]], { seg: 8, div: 2 }), 0xff4b4b, { b: B.sjaal, j: DUN, g: 0 }); b.add(loftH([[MX - 0.70, 1.26, 0.28, 0.113, 0.035], [MX - 0.92, 1.31, 0.28, 0.10, 0.03], [MX - 1.14, 1.27, 0.28, 0.015, 0.015]], { seg: 8, div: 2 }), 0xff4b4b, { b: B.punt, j: DUN, g: 0 });
      // kop: één spitse molensnuit vanaf de schedel, roze neus, snorharen, twee voortandjes
      b.add(loftH([[...gkG(-0.02, 1.60, -0.30), 0.30, 0.34], [...gkG(0, 1.62, 0.0), 0.42, 0.48], [...gkG(0.01, 1.56, 0.32), 0.33, 0.37], [...gkG(0.03, 1.475, 0.58), 0.20, 0.22], [...gkG(0.05, 1.45, 0.78), 0.125, 0.14]], { seg: 16, div: 2, ref: FR }), VA, { b: B.kop, g: 0.2 });
      b.add(loftH([[...gkG(0.03, 1.40, 0.48), 0.17, 0.20], [...gkG(0.045, 1.395, 0.68), 0.125, 0.155], [...gkG(0.05, 1.41, 0.80), 0.07, 0.09]], { seg: 12, div: 2, ref: FR }), 0xffd0a8, { b: B.kop, j: DUN, g: 0 }); b.ell(0xff5cae, gkG(0.055, 1.485, 0.90), [0.128, 0.100, 0.105], { b: B.kop, seg: [14, 9], g: 1, r: [0, RY, 0] });
      b.add(loftH([[...gkG(-0.20, 1.41, 0.66), 0.010], [...gkG(-0.10, 1.345, 0.84), 0.024], [...gkG(0.05, 1.325, 0.92), 0.026], [...gkG(0.20, 1.355, 0.86), 0.012]], { seg: 6, div: 2 }), 0x1a0b38, { ...LOS, b: B.kop, gl: 0 }); { const P = plaat([[-0.055, 0.04, 1], [-0.003, 0.04, 1], [-0.003, 0.034, 1], [0.003, 0.034, 1], [0.003, 0.04, 1], [0.055, 0.04, 1], [0.045, -0.055], [0.006, -0.06, 1], [0, 0.0, 1], [-0.006, -0.06, 1], [-0.045, -0.052]], 0.03, 0.003, 2); P.rotateY(RY); b.add(P, 0xffffff, { ...LOS, b: B.kop, p: gkG(0.045, 1.275, 0.94) }); }
      for (const s of [-1, 1]) { const L = s < 0, e = L ? 'eL' : 'eR'; oog(b, { p: L ? EL : ER, r: L ? 0.165 : 0.150, dir: [FD[0] + FR[0] * s * 0.10, 0.06, FD[2] + FR[2] * s * 0.10], bw: B[e], bp: B[L ? 'pL' : 'pR'], huid: VA, lid: 0.24, scheef: -s * 0.12, pr: 0.52, kijk: [0.12, 0] }); for (const h of [0.03, -0.05]) b.add(loftH([[...gkG(s * 0.12, 1.43 + h * 0.4, 0.76), 0.009], [...gkG(s * 0.30, 1.43 + h, 0.74), 0.008], [...gkG(s * 0.43, 1.41 + h * 2, 0.68), 0.003]], { seg: 4, div: 2 }), 0x1a0b38, { ...LOS, b: B.kop, gl: 0 }); }
      for (const [x, y, z, a] of [[-0.44, 1.53, 0.18, 2.75], [-0.46, 1.43, 0.16, 3.15]]) { b.add(loftH([[MX + x + 0.10, y, z, 0.075, 0.05], [MX + x - 0.02, y - 0.01, z, 0.05, 0.03], [MX + x + Math.cos(a) * 0.16, y + Math.sin(a) * 0.12 - 0.03, z, 0.006]], { seg: 7, div: 2 }), VA, { b: B.kop, j: DUN, g: 0 }); }
      // helm: bol met klep voor, versterkingsrib, een buts en de lamp aan een leren band
      { const h = opp([[0, 0.44], [0.24, 0.41], [0.44, 0.24], [0.53, 0.03], [0.56, -0.02], [0.66, -0.05], [0.655, -0.085], [0.54, -0.06]], (p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z), v = Math.max(0, r - 0.53) / 0.13 * Math.max(0, Math.cos(a - FA + 0.2)); const x = p.x + Math.cos(a) * v * 0.10, y = p.y - v * 0.045, z = p.z * 0.96, c = Math.cos(0.20), s = Math.sin(0.20); return new THREE.Vector3(MX - 0.07 + x * c - y * s, 1.96 + x * s + y * c, z); }); b.add(h.geo(24, 10), 0xffcf2e, { b: B.kop, g: 0.9 });
        b.add(loftH([[-0.52, 0.03], [-0.36, 0.31], [-0.02, 0.455], [0.28, 0.41]].map(([x, y]) => [MX - 0.10 + x, 1.95 + y + x * 0.08, 0.02, 0.045, 0.06]), { seg: 7, div: 3 }), 0xff9226, { b: B.kop, j: DUN, g: 0.3 }); b.add(h.plak(FA + 1.05, 0.40, rondje(0.055, 0.030), 0.012, 10, 0.5), 0xff9226, { ...LOS, b: B.kop, gl: 0 }); b.add(h.geo(24, 1, 0.42, 0.50, 0.016), HD, { ...LOS, b: B.kop, gl: 0 });
        const q = gkG(0.02, 2.16, 0.40), as = (P, c, o = {}) => { const l = opp(P); const G = l.geo(14, 4); G.rotateX(PI / 2); G.rotateY(RY); b.add(G, c, { b: B.kop, p: q, ...o }); }; as([[0, 0.20], [0.12, 0.19], [0.165, 0.17], [0.20, 0.17], [0.205, 0.10], [0.15, 0.0], [0.11, -0.12]], IJ, { g: 0.9 }); as([[0, 0.245], [0.10, 0.225], [0.148, 0.175]], 0xfff6b8, { ...LOS, gl: 1.2 }); }
      // armen: brede graafhanden met lange nagels om de duwstang; laarzen
      for (const [k, s] of [['aL', 1], ['aR', -1]]) { b.add(loftH([[MX + 0.06, 1.14, 0.44 * s, 0.175], [MX + 0.24, 0.96, 0.60 * s, 0.155], [MX + 0.42, 1.08, 0.55 * s, 0.115], [MX + 0.50, 1.19, 0.50 * s, 0.105]], { seg: 10, div: 2 }), VA, { b: B[k], g: 0.2 }); b.add(loftH([[MX + 0.42, 1.14, 0.51 * s, 0.10, 0.12], [MX + 0.55, 1.24, 0.49 * s, 0.135, 0.18], [MX + 0.67, 1.27, 0.48 * s, 0.085, 0.17]], { seg: 11, div: 2 }), HU, { b: B[k], g: 0.3 }); for (let i = -1; i < 2; i++) b.add(loftH([[MX + 0.62, 1.30, (0.48 + i * 0.115) * s, 0.052], [MX + 0.78, 1.26, (0.49 + i * 0.13) * s, 0.040], [MX + 0.83, 1.10, (0.49 + i * 0.13) * s, 0.008]], { seg: 6, div: 2 }), 0xfff0d8, { b: B[k], j: DUN, g: 0.6 }); }
      for (const [k, z] of [['fL', 0.36], ['fR', -0.16]]) { b.add(loftH([[MX, 0.50, z, 0.18], [MX + 0.02, 0.24, z, 0.125]], { seg: 10, div: 1 }), VA, { b: B[k], g: 0 }); laarsH(b, B[k], MX, z, 0.22, { c: HD, om: 0xffd0a8 }); }
    });
    // q.vol 0..1 = hoe vol de kar zit; q.vy = springen. acties: loop, rijd, sprong, kiep (alles eruit)
    const self = rigActor(new Rig(g, N), { start: 'loop', r: 1.4, cy: 1.1, on(a, s) { if (a === 'loop') { s.vol = 0; s.vt = 0; s.hop = 0; } if (a === 'tik') { s.hop = 1; s.action = 'rijd'; } }, anim(n, dt, t, k, s, q) {
      const kiep = s.action === 'kiep', r = s.action === 'rijd' || kiep, vy = r && !kiep ? q.vy || 0 : 0, los = r && !kiep && (q.y || 0) > 0.05, doel = r ? clamp(q.vol || 0, 0, 1) : 0; s.vt = r ? damp(s.vt || 0, doel, 14, dt) : 0; s.hop = Math.max(0, (s.hop || 0) - dt * 7); s.wiel = (s.wiel || 0) - dt * (r ? 26 : 15); s.lucht = damp(s.lucht || 0, los ? 1 : 0, 20, dt);
      const V = s.vt, h = s.hop, hob = zak(t * 5.1 + 0.3 * Math.sin(t * 1.9)), ho = (r ? 0.022 : 0.030) * hob * (los ? 0 : 1), om = kiep ? back(clamp(k / 0.16, 0, 1)) : r && q.k > 0.94 ? -0.10 * sst(0.94, 1, q.k) : 0;
      n.w1.rz = n.w2.rz = s.wiel; n.kar.y = ho; n.kar.rz = ho * 0.6 * (fr(t * 2.55) > 0.5 ? 1 : -1) + clamp(vy * 0.008, -0.16, 0.18) - 0.85 * om; n.kar.sy = 1 - 0.10 * h + 0.05 * s.lucht;
      // de berg groeit; bij elke greep veert hij even op, en bij elke hobbel deint hij na
      const leeg = kiep ? Math.max(0.05, 1 - k * 7) : 1, na = los ? 0 : 0.04 * zak(t * 5.1 + 0.3 * Math.sin(t * 1.9) - 0.18), G = (0.62 + 0.5 * V + 0.10 * h - na) * leeg, pop = (a, b2) => back(clamp((V - a) / (b2 - a), 0, 1)); n.berg.sy = G; n.berg.sx = n.berg.sz = (0.93 + 0.07 * V) * (0.4 + 0.6 * leeg); const l2 = Math.max(0.001, pop(0.22, 0.42)), l3 = Math.max(0.001, pop(0.55, 0.78)); n.laag2.sx = n.laag2.sz = l2; n.laag2.sy = l2 * (1 + 0.15 * h); n.laag2.rz = 0.8 * na; n.laag3.sx = n.laag3.sz = l3; n.laag3.sy = l3 * (1 + 0.3 * h); n.laag3.rz = -1.2 * na;
      // mol: rent en duwt met zijn hele gewicht, of staat tijdens de rit op de plank en leunt mee; na het kiepen steekt hij zijn klauw op
      const w = t * 15, z = Math.sin(w), z1 = zak(w / PI), z2 = zak(w / PI - 0.18), sj = t * (r ? 15 : 11);
      if (!r) { n.mol.y = 0.05 - 0.08 * z1; n.mol.sy = 1.01 - 0.05 * z1; n.mol.rz = -0.16 + 0.035 * z; n.kop.rz = 0.13 + 0.07 * z2 - 0.03; n.kop.y = -0.025 * z2; stapH(n, w, 0.17, 0.15); }
      else { const L = 0.20 + n.kar.y, ad = 0.012 * Math.sin(t * 5); n.mol.x = -0.02; n.mol.y = L + 0.20 * s.lucht; n.fL.y = n.fR.y = L + 0.14 * s.lucht; n.fL.rz = 0.10 - 0.55 * s.lucht; n.fR.rz = -0.10 - 0.35 * s.lucht; n.fL.x = 0.12; n.fR.x = -0.12; n.fL.z = -0.14; s.leun = damp(s.leun || 0, clamp(vy * 0.006, -0.12, 0.12), 9, dt); n.mol.rz = 0.10 - 0.22 * s.lucht - s.leun; n.kop.rz = -0.06 + 0.16 * s.lucht + 0.5 * s.leun + 0.03 * hob; n.mol.sy = 1 - 0.08 * h + ad; }
      if (kiep) { n.aL.rz = 0.6 + 0.12 * Math.sin(t * 14); n.aL.x = 0.12; n.mol.rz = 0.12; }
      n.sjaal.rz = 0.10 * Math.sin(sj) + 0.25 * s.lucht; n.punt.rz = 0.24 * Math.sin(sj - 1.1) + 0.2 * s.lucht;
      const kn = knipper(t, 3.4); n.eL.sy = n.eR.sy = kn * (kiep ? 0.7 : 1); n.pL.x = n.pR.x = 0.015; n.pL.y = n.pR.y = r ? 0.02 : 0;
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
// ---- tekengereedschap voor de zelfgetekende hulpjes: tapse gebogen vormen, uitgesneden platen en plakkers zonder inktlijn ----
const LOS = { j: 0.777, g: 0, gl: 0.3 }, DUN = 0.888;      // j = LOS: geen inktlijn (stippen, nerf, glans); j = DUN: smal ding dat toch een stevige lijn verdient
function geoH(k, f) {
  const g = geoOf(k, f), O = g.attributes.aO, M = g.attributes.aMat; if (g.userData.lijn || !O) return g; g.userData.lijn = 1;
  for (let i = 0; i < O.count; i++) { const j = M.getZ(i); if (Math.abs(j - 0.777) < 1e-3) O.setXYZ(i, 0, 0, 0); else if (Math.abs(j - DUN) < 1e-3) { const L = Math.hypot(O.getX(i), O.getY(i), O.getZ(i)) || 1, q = 0.5 / L; O.setXYZ(i, O.getX(i) * q, O.getY(i) * q, O.getZ(i) * q); } } return g;
}
// loft: huid langs een kromme. p = [x, y, z, a, b]: a = halve dikte in het vlak, b = halve diepte (weg = a). o: seg, div, kap [begin, eind] rondheid, ref, f(u, hoek) vervormt
function loftH(p, o = {}) {
  const { seg = 14, div = 4, kap = [0.8, 0.8], ref = [0, 0, 1], f = null } = o, n = (p.length - 1) * div, V = (q) => new THREE.Vector3(q[0], q[1], q[2]), C = new THREE.CatmullRomCurve3(p.map(V), false, 'centripetal'), Rf = new THREE.Vector3(...ref), pos = [], idx = [], mid = [], O = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), Bn = new THREE.Vector3();
  const rad = (k) => { const i = Math.min(p.length - 2, Math.floor(k)), t = k - i, g = (j, w) => { const q = p[clamp(j, 0, p.length - 1)]; return q[w] ?? q[3]; }, h = (w) => { const a = g(i - 1, w), b = g(i, w), c = g(i + 1, w), d = g(i + 2, w); return Math.max(0.002, 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)); }; return [h(3), h(4)]; };
  const ring = (u, uit, kr) => { C.getPoint(u, O); C.getTangent(u, T); S.crossVectors(Rf, T); if (S.lengthSq() < 1e-4) S.set(1, 0, 0); S.normalize(); Bn.crossVectors(T, S).normalize(); const [a, b] = rad(u * (p.length - 1)); O.addScaledVector(T, uit * Math.min(a, b)); mid.push(O.x, O.y, O.z); for (let j = 0; j < seg; j++) { const h = j / seg * TAU, m = kr * (f ? f(u, h) : 1), x = Math.cos(h) * a * m, y = Math.sin(h) * b * m; pos.push(O.x + S.x * x + Bn.x * y, O.y + S.y * x + Bn.y * y, O.z + S.z * x + Bn.z * y); } };
  if (kap[0]) for (const h of [1, 0.55]) ring(0, -Math.sin(h * PI / 2) * kap[0], Math.max(0.02, Math.cos(h * PI / 2))); for (let i = 0; i <= n; i++) ring(i / n, 0, 1); if (kap[1]) for (const h of [0.55, 1]) ring(1, Math.sin(h * PI / 2) * kap[1], Math.max(0.02, Math.cos(h * PI / 2)));
  const m = mid.length / 3; for (let i = 0; i < m - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal; let s = 0; for (let i = 0; i < m; i++) for (let j = 0; j < seg; j++) { const k = i * seg + j; s += N.getX(k) * (pos[k * 3] - mid[i * 3]) + N.getY(k) * (pos[k * 3 + 1] - mid[i * 3 + 1]) + N.getZ(k) * (pos[k * 3 + 2] - mid[i * 3 + 2]); }
  if (s < 0) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); return g;
}
// plaat: met de schaar uitgeknipte vorm; punten [x, y] vloeien in elkaar over, [x, y, 1] is een scherpe hoek
function plaat(p, dik = 0.06, rand = 0.02, div = 4) {
  let i0 = p.findIndex((q) => q[2]); const los = i0 < 0; if (los) i0 = 0; const q = [...p.slice(i0), ...p.slice(0, i0), p[i0]], s = new THREE.Shape(); s.moveTo(q[0][0], q[0][1]);
  if (los) { const c = new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(v[0], v[1], 0)), true, 'centripetal'); for (const v of c.getPoints(p.length * div).slice(1, -1)) s.lineTo(v.x, v.y); } else { let run = [q[0]]; for (let i = 1; i < q.length; i++) { run.push(q[i]); if (q[i][2]) { if (run.length > 2) for (const v of new THREE.CatmullRomCurve3(run.map((w) => new THREE.Vector3(w[0], w[1], 0)), false, 'centripetal').getPoints((run.length - 1) * div).slice(1)) s.lineTo(v.x, v.y); else s.lineTo(q[i][0], q[i][1]); run = [q[i]]; } } }
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, dik - rand * 2), bevelEnabled: rand > 0, bevelSize: rand, bevelThickness: rand, bevelSegments: 1 }); g.translate(0, 0, -dik / 2 + rand); g.deleteAttribute('uv'); return g;
}
const rondje = (x, y = x) => (t) => [Math.cos(t) * x, Math.sin(t) * y];
// oog met ooglid: wit, pupil, twee lichtjes; lid 0..1 = hoe ver het bovenlid zakt, scheef = helling
function oog(b, { p, r, dir, bw, bp, huid, lid = 0.2, scheef = 0, pr = 0.5, kijk = [0.12, 0], onder = 0 }) {
  const d = new THREE.Vector3(...dir).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))), e = new THREE.Euler().setFromQuaternion(q), rr = [e.x, e.y, e.z], at = (x, y, k) => { const v = new THREE.Vector3(x * r, y * r, k * r).applyQuaternion(q); return [p[0] + v.x, p[1] + v.y, p[2] + v.z]; };
  b.ell(0xffffff, p, [r, r * 1.08, r * 0.66], { b: bw, r: rr, g: 0.2, gl: 0.5, seg: [15, 9] }); const [kx, ky] = kijk; b.ell(0x1d1240, at(kx, ky, 0.42), [r * pr, r * pr * 1.16, r * 0.29], { ...LOS, b: bp, r: rr, gl: 0, seg: [11, 6] }); b.ell(0xffffff, at(kx - pr * 0.34, ky + pr * 0.46, 0.69), [r * pr * 0.32, r * pr * 0.34, r * 0.05], { ...LOS, b: bp, r: rr, gl: 1, seg: [7, 4] });
  const half = (onderlid, k) => { const g = new THREE.SphereGeometry(1, 13, 4, 0, TAU, 0, PI * (0.18 + 0.42 * k)); if (onderlid) g.rotateZ(PI); g.rotateX(onderlid ? -0.25 : 0.25); g.rotateZ(onderlid ? 0 : scheef); g.scale(r * 1.09, r * 1.17, r * 0.78); g.applyQuaternion(q); b.add(g, huid, { b: bw, p, g: 0.2 }); }; if (lid) half(0, lid); if (onder) half(1, onder);
}
// laars met neus, hak, zool en omslag
function laarsH(b, bot, x, z, h, o = {}) {
  const s = o.s || 1, L = (q) => q.map(([X, Y, a, c]) => [x + X * s, Y * s, z, a * s, c * s]);
  b.add(loftH(L([[-0.13, 0.125, 0.085, 0.10], [0.02, 0.135, 0.105, 0.115], [0.18, 0.125, 0.092, 0.135], [0.31, 0.125, 0.080, 0.125]]), { seg: 12, div: 1 }), o.c, { b: bot, g: 0.7 });
  b.add(plaat([[-0.22, 0.0, 1], [-0.07, 0.0, 1], [-0.05, 0.025, 1], [0.08, 0.022], [0.30, 0.012], [0.41, 0.045], [0.40, 0.075, 1], [-0.23, 0.075, 1]].map(([X, Y, h2]) => [x + X * s, Y * s, h2]), 0.27 * s, 0.015), o.zool || 0x4a2a6e, { b: bot, p: [0, 0, z], g: 0 });
  b.add(loftH([[x - 0.03 * s, 0.13 * s, z, 0.105 * s], [x - 0.045 * s, h * 0.6, z, 0.098 * s], [x - 0.03 * s, h, z, 0.118 * s]], { seg: 11, div: 1, kap: [0, 0] }), o.c, { b: bot, g: 0.3 }); b.add(loftH([[x - 0.035 * s, h - 0.05 * s, z, 0.13 * s], [x - 0.025 * s, h + 0.04 * s, z, 0.137 * s]], { seg: 11, div: 1, kap: [0.35, 0.35] }), o.om || o.c, { b: bot, g: 0.2 });
}
const knipper = (t, p = 3.1, na = 0) => { const k = fr(t / p + na); return k > 0.965 ? 0.10 : k > 0.945 ? 0.45 : 1; };
const zak = (d) => { d = fr(d); return d < 0.28 ? sst(0, 0.28, d) : 1 - sst(0.28, 1, d); };      // doorveren onder gewicht: snel erin, traag eruit
// stap: been zwaait, voet tilt op en rolt af (hak eerst, dan de neus)
const stapH = (n, w, ver, op) => { for (const [f, m] of [[n.fL, 1], [n.fR, -1]]) { const v = m * Math.sin(w), c = Math.max(0, m * Math.cos(w)); f.x = ver * v; f.y = op * c; f.rz = 0.40 * v - 0.45 * c * (1 - v); } };
const vonkVorm = (n, R, r0, dr = 0) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU + dr, r = i % 2 ? r0 : R * (0.78 + 0.34 * hash(i * 3 + n)); p.push([Math.cos(a) * r, Math.sin(a) * r, 1]); } return p; };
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
// ---- bliksem van de onweerswolk: één mesh met inktlijn, gele rand en witte kern; wisselt in 0,16 s twee keer van vorm ----
// createBliksem() → { root, toon(x0, y0, x1, y1), update(dt) }  van wolk naar grond, in wereldmaten (root op de oorsprong laten)
export function createBliksem() {
  const P = 9, Z = 4, LAAG = [[0.36, 0x160826], [0.225, 0xffcf2e], [0.10, 0xffffff]], per = (P - 1 + Z - 1) * 6, pos = new Float32Array(per * LAAG.length * 3), col = new Float32Array(pos.length), c = new THREE.Color(); LAAG.forEach(([, k], i) => { c.set(k); for (let j = 0; j < per; j++) c.toArray(col, (i * per + j) * 3); });
  const g = new THREE.BufferGeometry(), A = new THREE.BufferAttribute(pos, 3); A.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', A); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })); mesh.frustumCulled = false; const root = new THREE.Group(); root.add(mesh); root.visible = false;
  const S = [], T = []; for (let i = 0; i < P; i++) S.push([0, 0, 0]); for (let i = 0; i < Z; i++) T.push([0, 0, 0]); let o = 0, tel = 0, k = 9, vorm = -1; const doel = [0, 0, 0, 0], DUUR = 0.16;
  // lint met scherpe hoeken: elke hoek krijgt zijn eigen verstek, het eind loopt uit in een punt
  const zijde = (L, i, w, uit) => { const a = L[Math.max(0, i - 1)], b = L[i], d = L[Math.min(L.length - 1, i + 1)]; let ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - b[0], vy = d[1] - b[1]; const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); if (lu) { ux /= lu; uy /= lu; } else { ux = vx / lv; uy = vy / lv; } if (lv) { vx /= lv; vy /= lv; } else { vx = ux; vy = uy; } let nx = -(uy + vy), ny = ux + vx; const n = Math.hypot(nx, ny) || 1; nx /= n; ny /= n; const m = Math.min(1.9, 1 / Math.max(0.3, nx * -vy + ny * vx)) * w * b[2]; uit[0] = b[0] + nx * m; uit[1] = b[1] + ny * m; uit[2] = b[0] - nx * m; uit[3] = b[1] - ny * m; if (i === L.length - 1) { const e = w * 1.1; uit[0] += vx * e; uit[1] += vy * e; uit[2] += vx * e; uit[3] += vy * e; } }, a4 = [0, 0, 0, 0], b4 = [0, 0, 0, 0];
  const zetp = (x, y, z) => { pos[o++] = x; pos[o++] = y; pos[o++] = z; }, lint = (L, w, z) => { for (let i = 0; i < L.length - 1; i++) { zijde(L, i, w, a4); zijde(L, i + 1, w, b4); zetp(a4[0], a4[1], z); zetp(a4[2], a4[3], z); zetp(b4[0], b4[1], z); zetp(b4[0], b4[1], z); zetp(a4[2], a4[3], z); zetp(b4[2], b4[3], z); } };
  const teken = () => {
    const [x0, y0, x1, y1] = doel, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, uw = Math.min(0.85, L * 0.12), h = tel * 13 + vorm * 5;
    for (let i = 0; i < P; i++) { const u = i / (P - 1), rand = i === 0 || i === P - 1, s = rand ? 0 : (i % 2 ? 1 : -1) * uw * (0.55 + 0.75 * hash(h + i)), v = rand ? 0 : (i % 2 ? 0.045 : -0.045); S[i][0] = x0 + dx * (u + v) + nx * s; S[i][1] = y0 + dy * (u + v) + ny * s; S[i][2] = 1 - 0.55 * u * u; }
    const q = 3 + vorm % 2, b = S[q], z = q % 2 ? 1 : -1, r = L * 0.075; for (let i = 0; i < Z; i++) { T[i][0] = b[0] + dx / L * r * i * 0.9 + nx * z * (r * i * 0.75 + (i % 2 ? 0.22 : -0.05) * uw * (i ? 1 : 0)); T[i][1] = b[1] + dy / L * r * i * 0.9 + ny * z * (r * i * 0.75 + (i % 2 ? 0.22 : -0.05) * uw * (i ? 1 : 0)); T[i][2] = 0.62 * (1 - i / Z); }
    o = 0; const dun = k > DUUR * 0.7 ? 0.62 : 1; LAAG.forEach(([w], i) => { lint(T, w * (i ? dun : dun * 1.08), 0.55 + i * 0.03); lint(S, w * dun, 0.55 + i * 0.03); }); A.needsUpdate = true;
  };
  return { root, toon(x0, y0, x1, y1) { doel[0] = x0; doel[1] = y0; doel[2] = x1; doel[3] = y1; tel++; k = 0; vorm = 0; teken(); root.visible = true; }, update(dt) { if (!root.visible) return; k += dt; if (k >= DUUR) { root.visible = false; return; } const v = Math.floor(k / DUUR * 3); if (v !== vorm) { vorm = v; teken(); } }, dispose() { root.parent?.remove(root); g.dispose(); mesh.material.dispose(); } };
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
function pluis() {   // haar als een uitgebloeide paardenbloem, rok van een klokjesbloem, libelvleugels en een sterrenstaf
  const Y = 0.85, N = { lijf: [null, 0, Y, 0], rok: ['lijf', 0, 0.80, 0], bN: ['rok', 0.0, 0.52, 0.08], bV: ['rok', 0.06, 0.52, -0.08], kop: ['lijf', 0.02, 1.05, 0], pluis: ['kop', -0.06, 1.42, 0], oog: ['kop', 0.11, 1.21, 0.25], pup: ['oog', 0.11, 1.25, 0.27], lid: ['kop', 0.11, 1.33, 0.27], mond: ['kop', 0.145, 1.125, 0.25], aN: ['lijf', -0.09, 0.97, 0.12], aV: ['lijf', 0.10, 0.97, 0.0], staf: ['aV', 0.47, 1.00, 0.1], v1: ['lijf', -0.08, 0.96, -0.14], v2: ['lijf', -0.04, 0.98, -0.2], v3: ['lijf', -0.08, 0.90, -0.13], v4: ['lijf', 0.04, 0.88, -0.2] }, B = Rig.bones(N), HU = 0xffd0a8, PA = 0x7a3cf0, LI = 0xb088f0, GO = 0xffcf2e, IN = 0x1a0b38;
  const g = geoOf('pluis', (b) => {
    const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
    // vleugels: twee grote en twee kleine, met nerven en een lichte cel
    const vleugel = (k, V, cel, nerf, z) => { b.add(blad(V, 0.10, z, 4), 0x25e6d2, { b: B[k], g: 0, gl: 0.2 }); const vl = [zet(new THREE.PlaneGeometry(6, 6), [0, 1, z + 0.05])]; for (const c of cel) ink(druk(vl, c, { d: 0.006, r: 1, m: 3 }), B[k], 0xffffff, 0.6); for (const q of nerf) ink(streep(vl, q, { d: 0.010, m: 3 }), B[k], 0x1f8a80); };
    vleugel('v1', [[-0.06, 0.98], [-0.30, 1.22], [-0.62, 1.60], [-0.98, 1.86], [-1.16, 1.78], [-1.14, 1.52], [-0.98, 1.24], [-0.66, 1.02], [-0.30, 0.92]], [[[-0.66, 1.50], [-0.94, 1.72], [-1.04, 1.66], [-0.92, 1.44], [-0.74, 1.32]], [[-0.44, 1.10], [-0.76, 1.28], [-0.88, 1.24], [-0.68, 1.09]]], [[[-0.10, 0.98, 0.010], [-0.52, 1.24, 0.013], [-1.06, 1.62, 0.004]]], -0.14);
    vleugel('v2', [[-0.02, 1.0], [-0.20, 1.40], [-0.46, 1.86], [-0.66, 2.10], [-0.84, 2.06], [-0.86, 1.80], [-0.66, 1.40], [-0.34, 1.08]], [[[-0.52, 1.72], [-0.68, 1.94], [-0.76, 1.84], [-0.66, 1.60]]], [], -0.24);
    vleugel('v3', [[-0.05, 0.92], [-0.34, 0.86], [-0.66, 0.72], [-0.84, 0.50], [-0.76, 0.36], [-0.54, 0.38], [-0.28, 0.58], [-0.08, 0.80]], [[[-0.38, 0.74], [-0.62, 0.62], [-0.70, 0.48], [-0.52, 0.50], [-0.36, 0.62]]], [[[-0.10, 0.89, 0.009], [-0.38, 0.76, 0.012], [-0.74, 0.46, 0.004]]], -0.10);
    vleugel('v4', [[0.04, 0.90], [0.28, 0.84], [0.50, 0.66], [0.56, 0.50], [0.44, 0.44], [0.24, 0.58], [0.08, 0.78]], [], [], -0.24);
    // benen die achter haar aan zweven, puntschoentjes
    for (const [k, z, P, S] of [['bN', 0.09, [[0.01, 0.62, 0.075], [0.03, 0.44, 0.066], [-0.05, 0.27, 0.047], [-0.15, 0.15, 0.034]], [[-0.11, 0.18, 0.046], [-0.19, 0.095, 0.058], [-0.28, 0.02, 0.040], [-0.37, -0.02, 0.012]]], ['bV', -0.09, [[0.08, 0.62, 0.072], [0.17, 0.47, 0.062], [0.11, 0.33, 0.046], [0.0, 0.26, 0.034]], [[0.04, 0.285, 0.044], [-0.06, 0.225, 0.054], [-0.16, 0.18, 0.038], [-0.25, 0.165, 0.012]]]]) { b.add(vlees(P.map(([x, y, r]) => [x, y, z, r]), { seg: 9, n: 7 }), HU, { b: B[k], g: 0 }); b.add(vlees(S.map(([x, y, r]) => [x, y, z, r]), { seg: 10, n: 7 }), GO, { b: B[k], g: 0.3 }); }
    // rok: omgekeerde klokjesbloem, vijf blaadjes met omkrullende punten
    const rok = (() => { const q = lathe([[0.105, 0.86], [0.125, 0.78], [0.200, 0.70], [0.270, 0.61], [0.310, 0.53], [0.365, 0.475]], 40), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x), t = clamp((0.80 - y) / 0.325, 0, 1), p = Math.abs(Math.cos(2.5 * (a - 1.35))), e = 1 + 0.10 * t * (p - 0.5) + 0.20 * t ** 5 * p; P.setXYZ(i, x * e - 0.05 * t * t, y - 0.12 * t ** 3 * p + 0.05 * t ** 7 * p, z * e); } q.computeVertexNormals(); return q; })(); b.add(rok, PA, { b: B.rok, g: 0.3 });
    for (const [x0, x1, x2] of [[-0.075, -0.20, -0.29], [0.0, 0.025, 0.04], [0.07, 0.19, 0.25]]) ink(streep([rok], [[x0 * 1.3, 0.715, 0.004], [x1, 0.65, 0.028], [x2, 0.50, 0.006]]), B.rok, LI); for (const [x0, x1, x2] of [[-0.04, -0.10, -0.14], [0.045, 0.12, 0.145]]) ink(streep([rok], [[x0 * 1.4, 0.665, 0.003], [x1, 0.62, 0.010], [x2, 0.50, 0.012]], { sch: 1 }), B.rok, PA);
    // lijfje en bladkraag
    b.add(vlees([[0.0, 0.82, 0, 0.098, 0.092], [0.005, 0.90, 0, 0.116, 0.105], [0.015, 0.99, 0, 0.095, 0.085]], { seg: 14, n: 6, k0: 0 }), PA, { b: B.lijf, g: 0.3 }); b.add(vlees([[0.015, 0.99, 0, 0.055], [0.03, 1.12, 0, 0.055]], { seg: 9, n: 2 }), HU, { b: B.lijf, g: 0 });
    for (const [x, y, z] of [[-0.135, 0.965, 0.06], [-0.055, 0.905, 0.125], [0.055, 0.90, 0.13], [0.15, 0.96, 0.06]]) b.add(vlees([[0.012 + (x - 0.012) * 0.2, 1.015, z * 0.7, 0.032, 0.02], [0.012 + (x - 0.012) * 0.7, 0.985, z, 0.044, 0.016], [x, y, z, 0.006, 0.008]], { seg: 7, n: 4 }), 0x3fb060, { b: B.lijf, g: 0 });
    // hoofd met kleine kin en puntoor
    const kop = vlees([[0.075, 1.105, 0, 0.135, 0.15], [0.055, 1.20, 0, 0.235, 0.23], [0.03, 1.32, 0, 0.265, 0.25], [0.01, 1.42, 0, 0.22, 0.22]], { seg: 22, n: 9 }); b.add(kop, HU, { b: B.kop, g: 0, gl: 0.35 }); const oor = vlees([[-0.14, 1.18, 0.13, 0.055, 0.03], [-0.24, 1.225, 0.21, 0.064, 0.03], [-0.37, 1.32, 0.21, 0.010, 0.012]], { seg: 9, n: 5 }); b.add(oor, HU, { b: B.kop, g: 0, gl: 0.35 }); ink(streep([oor], [[-0.17, 1.205, 0.005], [-0.24, 1.24, 0.016], [-0.31, 1.285, 0.003]], { sch: 1 }), B.kop, HU);
    // gezicht: heldere ogen met wimperlijn, klein neusje, scheve glimlach
    for (const [x, y, rx, ry, a, s] of [[0.020, 1.232, 0.086, 0.108, 0.05, -1], [0.208, 1.242, 0.054, 0.100, -0.05, 1]]) { ink(druk([kop], vlekje(x, y, rx, ry, a, 0, 12), { d: 0.012 }), B.oog, 0xffffff, 0.6); ink(druk([kop], vlekje(x + 0.014, y - 0.004, rx * 0.66, ry * 0.76, a, 0, 10), { d: 0.020 }), B.pup, 0x7a3cf0, 0.6); ink(druk([kop], vlekje(x + 0.016, y + 0.004, rx * 0.40, ry * 0.50, a, 0, 8), { d: 0.027, r: 2 }), B.pup); ink(druk([kop], vlekje(x + 0.036 * (s < 0 ? 1 : 0.6), y + 0.036, rx * 0.25, ry * 0.23, 0, 0, 7), { d: 0.034, r: 1 }), B.pup, 0xffffff, 1);
      const e = s * rx; ink(streep([kop], s < 0 ? [[x + rx * 0.95, y + ry * 0.45, 0.006], [x + rx * 0.35, y + ry * 1.0, 0.013], [x - rx * 0.6, y + ry * 0.84, 0.016], [x - rx * 1.40, y + ry * 0.80, 0.003]] : [[x - rx * 0.95, y + ry * 0.45, 0.006], [x - rx * 0.2, y + ry * 1.0, 0.012], [x + rx * 0.7, y + ry * 0.78, 0.012], [x + rx * 1.3, y + ry * 0.80, 0.003]], { d: 0.040 }), B.lid); }
    ink(streep([kop], [[0.145, 1.185, 0.003], [0.170, 1.165, 0.010], [0.150, 1.150, 0.003]], { sch: 1 }), B.kop, HU); ink(streep([kop], [[0.075, 1.112, 0.003], [0.130, 1.082, 0.009], [0.198, 1.108, 0.010], [0.212, 1.128, 0.003]], { d: 0.014 }), B.kop); ink(druk([kop], [[0.085, 1.118], [0.145, 1.128], [0.205, 1.122], [0.188, 1.062], [0.135, 1.045], [0.100, 1.070]], { d: 0.026 }), B.mond, 0x8a2f52); ink(druk([kop], [[0.110, 1.070], [0.150, 1.082], [0.186, 1.072], [0.160, 1.052], [0.130, 1.052]], { d: 0.034, r: 1 }), B.mond, 0xff5cae);
    ink(druk([kop], vlekje(-0.085, 1.125, 0.036, 0.020, 0.1, 1), { d: 0.010 }), B.kop, 0xff8a6a);
    // haar: één grote zachte pluisbol met een geschulpte rand, vezels vanuit de kruin, en een paar zaadjes die er bijna af waaien
    const bolle = (() => { const q = bol(72, 9).clone(), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, y), a = Math.atan2(y, x), s = Math.abs(Math.sin(a * 6.5 + 0.5)), f = 1 + sst(0.45, 1, r) * (0.17 * Math.sqrt(s) - 0.10) + 0.05 * Math.sin(a * 2 + 2.2); P.setXYZ(i, -0.085 + x * f * 0.485, 1.475 + y * f * 0.455, -0.01 + z * 0.20); } q.computeVertexNormals(); return q; })(); b.add(bolle, 0xffffff, { b: B.pluis, g: 0 });
    for (const [a, r0, r1] of [[2.95, 0.22, 0.40], [2.55, 0.26, 0.43], [2.15, 0.20, 0.38], [1.75, 0.27, 0.42], [1.35, 0.22, 0.39], [0.95, 0.27, 0.42], [3.4, 0.26, 0.40]]) { const c = Math.cos(a), s = Math.sin(a), ox = -0.085, oy = 1.475; ink(streep([bolle], [[ox + c * r0, oy + s * r0, 0.004], [ox + c * (r0 + r1) / 2, oy + s * (r0 + r1) / 2, 0.009], [ox + c * r1, oy + s * r1, 0.003]], { sch: 1, m: 3 }), B.pluis, 0xffffff); for (const e of [-0.13, 0.13]) ink(streep([bolle], [[ox + c * (r1 - 0.06), oy + s * (r1 - 0.06), 0.004], [ox + Math.cos(a + e) * r1, oy + Math.sin(a + e) * r1, 0.006]], { sch: 1, m: 2 }), B.pluis, 0xffffff); }
    for (const P of [[[0.02, 1.54, 0.10], [-0.10, 1.50, 0.11], [-0.215, 1.38, 0.085], [-0.235, 1.23, 0.012]], [[0.04, 1.55, 0.09], [0.0, 1.50, 0.10], [-0.055, 1.42, 0.07], [-0.085, 1.335, 0.010]], [[0.05, 1.55, 0.09], [0.15, 1.50, 0.105], [0.225, 1.42, 0.075], [0.262, 1.325, 0.010]]]) b.add(vlees(P.map(([x, y, r], i) => [x, y, [0.14, 0.215, 0.235, 0.215][i], r, r * 0.7]), { seg: 10, n: 8 }), LI, { b: B.pluis, g: 0.3 });
    for (const [a, l, s] of [[2.75, 0.20, 1], [2.05, 0.24, 1.1], [1.2, 0.20, 0.95], [0.62, 0.17, 0.85]]) { const c = Math.cos(a), q = Math.sin(a), x0 = -0.085 + c * 0.42, y0 = 1.475 + q * 0.40, x1 = x0 + c * l, y1 = y0 + q * l; b.add(vlees([[x0, y0, -0.16, 0.012], [x1, y1, -0.16, 0.009]], { seg: 5, n: 2, k0: 0, k1: 0 }), 0xffffff, { b: B.pluis, g: 0, gl: 0.6 }); const V = []; for (let i = 0; i < 5; i++) { const h = a + (i - 2) * 0.42, r = 0.115 * s * (1 - 0.06 * Math.abs(i - 2)), m = a + (i - 1.5) * 0.42; V.push([x1 + Math.cos(h) * r, y1 + Math.sin(h) * r]); if (i < 4) V.push([x1 + Math.cos(m) * r * 0.66, y1 + Math.sin(m) * r * 0.66]); } V.push([x1 - c * 0.02, y1 - q * 0.02]); b.add(blad(V.reverse(), 0.03, -0.16, 2), 0xffffff, { b: B.pluis, g: 0, gl: 0.3 }); }
    // armen: pofmouw, slanke arm, handje; de voorste houdt de staf op, de andere zwiert naar achteren
    for (const [k, P, z] of [['aN', [[-0.10, 0.955, 0.050], [-0.245, 0.865, 0.044], [-0.365, 0.895, 0.034]], 0.14], ['aV', [[0.12, 0.95, 0.050], [0.28, 0.875, 0.044], [0.43, 0.965, 0.036]], 0.04]]) { b.add(vlees(P.map(([x, y, r], i) => [x, y, z + i * 0.03, r]), { seg: 9, n: 7 }), HU, { b: B[k], g: 0 }); const [x, y] = P[0]; b.add(zet(bol(14, 6), [x * 1.15, y + 0.005, z], [0.088, 0.078, 0.08]), PA, { b: B[k], g: 0.3 }); }
    b.add(vlees([[-0.36, 0.895, 0.20, 0.042], [-0.42, 0.93, 0.20, 0.046], [-0.485, 0.985, 0.20, 0.016]], { seg: 8, n: 4 }), HU, { b: B.aN, g: 0 }); b.add(vlees([[-0.40, 0.92, 0.21, 0.02], [-0.405, 0.995, 0.21, 0.013]], { seg: 6, n: 2 }), HU, { b: B.aN, g: 0 }); b.add(zet(bol(14, 6), [0.465, 0.995, 0.12], [0.062, 0.058, 0.05]), HU, { b: B.aV, g: 0 });
    b.add(vlees([[0.40, 0.83, 0.09, 0.016], [0.47, 1.00, 0.09, 0.019], [0.545, 1.20, 0.09, 0.016], [0.60, 1.38, 0.09, 0.014]], { seg: 7, n: 6 }), 0xc89060, { b: B.staf, g: 0 });
    { const V = [], S = [0.635, 1.49]; for (let i = 0; i < 10; i++) { const a = PI / 2 - 0.22 + i * PI / 5, r = i % 2 ? 0.088 : 0.185; V.push([S[0] + Math.cos(a) * r, S[1] + Math.sin(a) * r]); } b.add(blad(V, 0.07, 0.10, 2), GO, { b: B.staf, g: 0, gl: 0.35 }); ink(streep(null, [[S[0] - 0.075, S[1] + 0.02, 0.004], [S[0] - 0.035, S[1] + 0.075, 0.015], [S[0] + 0.01, S[1] + 0.105, 0.004]], { z: 0.15 }), B.staf, 0xffffff, 1); }
  });
  const prig = new Rig(g, N); prig.root.scale.setScalar(1.22); return rigActor(prig, { start: 'zweef', r: 1.0, cy: 1.05, anim(n, dt, t, k, s) {
    // zweven op een adem: het lijf gaat voor, rok, benen en haar volgen elk een tel later; na de spreuk draait ze rond en veert na
    const f = Math.sin(t * 46), f2 = Math.sin(t * 46 - 0.9), tv = s.action === 'toverij' ? Math.exp(-k * 2.2) : 0, b = Math.sin(t * 2.4) + 0.25 * Math.sin(t * 4.8 + 0.6), w = (d) => Math.sin(t * 2.4 - d), dr = s.action === 'toverij' ? -TAU * back(clamp(k / 0.62, 0, 1)) : 0, vaart = s.action === 'toverij' && k < 0.62 ? Math.sin(k / 0.62 * PI) : 0;
    n.lijf.y = 0.10 * b; n.lijf.rz = -0.13 + 0.05 * w(0.5) + dr; n.rok.rz = 0.10 * w(1.1) + 0.05 + 0.35 * vaart; n.rok.sx = 1 + 0.05 * w(1.6) + 0.22 * vaart; n.rok.sy = 1 - 0.04 * w(1.6); n.kop.rz = 0.08 * w(1.0) + 0.05 * Math.sin(t * 0.9); n.pluis.rz = 0.07 * w(1.7) + 0.30 * vaart; n.pluis.sx = 1 + 0.02 * w(2.2) + 0.08 * tv; n.pluis.sy = 1 + 0.025 * w(2.6) + 0.08 * tv;
    n.v1.ry = 0.52 * f; n.v2.ry = -0.52 * f; n.v3.ry = 0.5 * f2; n.v4.ry = -0.5 * f2; n.v1.rz = 0.08 * f; n.v3.rz = -0.08 * f2; n.aN.rz = 0.10 + 0.20 * w(1.3) - 0.5 * vaart; n.aV.rz = 0.10 * w(0.9) + 0.55 * tv; n.staf.rz = 0.16 * w(1.6) - 0.35 * vaart; n.bN.rz = 0.10 * w(1.9) - 0.10 - 0.4 * vaart; n.bV.rz = 0.13 * w(2.4) - 0.3 * vaart;
    const kn = fr(t / 3.1), dicht = kn > 0.955 || (kn > 0.86 && kn < 0.89) ? 1 : 0; n.oog.sy = dicht ? 0.05 : 1 + 0.12 * tv; n.lid.y = dicht ? -0.125 : 0.012 * tv; const kijk = sst(0.3, 0.36, fr(t / 4.3)) - sst(0.7, 0.76, fr(t / 4.3)); n.pup.x = 0.012 * kijk; n.pup.y = -0.010 * kijk; n.mond.sx = n.mond.sy = s.action === 'toverij' && k < 1.1 ? back(clamp(k / 0.12, 0, 1)) : 0.001;
  } });
}

// =====================================================================================================================
// VERRASSINGSEI
// =====================================================================================================================
export function createEi() {
  const Y = 0.98, N = { lijf: [null, 0, 0, 0], top: ['lijf', -0.55, 1.12, 0], b1: ['lijf', ...face(0, 0.7, 0.72)], b2: ['lijf', ...face(-0.3, 0.6, 0.66)], b3: ['lijf', ...face(0.3, 0.8, 0.66)], vL: ['lijf', -0.60, 0.98, -0.1], vR: ['lijf', 0.60, 0.98, -0.1], licht: ['lijf', 0, 0.92, 0] }, B = Rig.bones(N), IN = 0x1a0b38, PA = 0x7a3cf0;
  const g = geoOf('ei', (b) => {
    const ink = (g2, k, c, gl = 0, o = 0.65) => b.add(g2, c, { b: k, g: o, gl }), kart = (a) => 0.13 + 0.075 * Math.asin(Math.sin(a * 5 + 0.6)) + 0.02 * Math.sin(a * 3), S = (y, a, d = 1) => { const r = Math.sqrt(Math.max(0, 1 - y * y)) * 0.72 * (1 - 0.16 * y) * d; return [Math.cos(a) * r, Y + y * 0.95 * (d < 1 ? 0.95 : 1), Math.sin(a) * r]; };
    // schaaldelen: beide helften delen precies dezelfde breuklijn
    const deel = (y0, y1, rij, d = 1, om = 0) => { const n = 60, pos = [], idx = []; for (let i = 0; i <= rij; i++) for (let j = 0; j <= n; j++) { const a = j / n * TAU, A = Math.asin(clamp(y0(a), -1, 1)), C = Math.asin(clamp(y1(a), -1, 1)); pos.push(...S(Math.sin(A + (C - A) * i / rij), a, d)); } for (let i = 0; i < rij; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, c = a + n + 1; if (om) idx.push(a, a + 1, c, c, a + 1, c + 1); else idx.push(a, c, a + 1, c, c + 1, a + 1); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); q.computeVertexNormals(); const M = q.attributes.normal; for (let i = 0; i <= rij; i++) { const u = i * (n + 1), v = u + n, x = M.getX(u) + M.getX(v), y = M.getY(u) + M.getY(v), z = M.getZ(u) + M.getZ(v), l = Math.hypot(x, y, z) || 1; M.setXYZ(u, x / l, y / l, z / l); M.setXYZ(v, x / l, y / l, z / l); } return q; };
    const onder = deel(() => -0.9999, kart, 13), boven = deel(kart, () => 0.9999, 13); b.add(onder, PA, { b: B.lijf, g: 0.65 }); b.add(boven, PA, { b: B.top, g: 0.65 });
    // binnenkant met een dikke lichte schaalrand
    const rand = (k) => { const n = 60, pos = [], nor = [], idx = []; for (let j = 0; j <= n; j++) { const a = j / n * TAU, y = kart(a); for (const d of [0.985, 0.88]) { const p = S(y, a, d); pos.push(p[0], Y + y * 0.95, p[2]); nor.push(0, 0.6, 0.8); } } for (let j = 0; j < n; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setIndex(idx); b.add(q, 0xfff0d8, { b: k, g: 0, gl: 0.3 }); }; rand(B.lijf); rand(B.top); b.add(deel(() => -0.9999, kart, 6, 0.88), 0x4a2a6e, { b: B.lijf, g: 0 }); b.add(deel(kart, () => 0.9999, 6, 0.88), 0x4a2a6e, { b: B.top, g: 0 });
    b.add(zet(bol(24, 8), [0, 0.86, 0], [0.50, 0.30, 0.46]), 0xffcf2e, { b: B.licht, gl: 0.9, g: 0 }); b.add(zet(bol(20, 6), [0, 0.90, 0.2], [0.34, 0.20, 0.36]), 0xfff0d8, { b: B.licht, gl: 1.2, g: 0 });
    // met de hand beschilderd: golvende banden en ongelijke stippen, elk op zijn eigen schaaldeel
    const band = (G, k, y, h, golf, w, c, ph) => { const P = []; for (let i = 0; i <= 16; i++) { const a = PI * (0.94 - 0.88 * i / 16), yy = y + h * Math.sin(i * PI / 2 * golf + ph) * Math.min(1, Math.sin(a) * 1.4), p = S(yy, a); P.push([p[0], p[1], w * (1 + 0.18 * Math.sin(i * 2.3 + ph))]); } ink(streep([G], P, { m: 3, d: 0.012 }), k, c); };
    band(boven, B.top, 0.46, 0.05, 1, 0.042, 0xff5cae, 0.4); band(onder, B.lijf, -0.10, 0.075, 1, 0.062, 0xffcf2e, 1.2); band(onder, B.lijf, -0.44, 0.035, 1, 0.034, 0x25e6d2, 0.2);
    for (const [a, y, r, z] of [[2.55, 0.74, 0.050, 1], [2.0, 0.70, 0.066, 2], [1.4, 0.73, 0.060, 3], [0.78, 0.69, 0.054, 4]]) { const p = S(y, a); ink(druk([boven], vlekje(p[0], p[1], r * 0.8, r, 0, z)), B.top, 0x25e6d2); } for (const [a, y, r, z] of [[2.4, -0.68, 0.056, 2], [1.75, -0.72, 0.068, 1], [1.1, -0.69, 0.058, 5]]) { const p = S(y, a); ink(druk([onder], vlekje(p[0], p[1], r, r * 0.75, 0, z)), B.lijf, 0xff5cae); }
    // barsten: hoekige penseelstreken die in een punt uitlopen
    const heel = [onder, boven], crack = (k, P) => { const n = P.length; ink(streep(heel, P.map(([u, y], i) => { const v = (y - Y) / 0.95, r = Math.sqrt(1 - v * v) * 0.72 * (1 - 0.16 * v); return [Math.cos(FA - u / 0.72) * r, y, 0.024 * (1 - i / n) + 0.003]; }), { hoek: 1, m: 2, d: 0.022 }), k, IN, 0, 0); };
    crack(B.b1, [[0.0, 1.22], [-0.10, 1.34], [0.04, 1.42], [-0.06, 1.60]]); crack(B.b1, [[0.0, 1.22], [0.10, 1.08], [-0.01, 0.99], [0.05, 0.84]]); crack(B.b2, [[0.0, 1.22], [-0.20, 1.17], [-0.28, 1.00], [-0.44, 0.96], [-0.46, 0.74]]); crack(B.b2, [[-0.28, 1.00], [-0.24, 0.88], [-0.32, 0.78]]); crack(B.b3, [[0.10, 1.08], [0.26, 1.14], [0.34, 0.98], [0.46, 1.0], [0.50, 0.80]]); crack(B.b3, [[0.26, 1.14], [0.36, 1.26], [0.34, 1.38]]);
    // bladvleugeltjes opzij, met een nerf
    for (const s of [-1, 1]) for (const [L, a, c, z] of [[0.62, 0.95, 0x3fb060, -0.16], [0.70, 0.42, 0xa6f23a, -0.10], [0.46, -0.12, 0x3fb060, -0.14]]) { const P = [0, 0.33, 0.68, 1].map((u, i) => { const h = a + 0.45 * (u - 0.4), l = L * u; return [s * (0.56 + Math.cos(h) * l), 0.98 + Math.sin(h) * l, z, [0.045, 0.125, 0.105, 0.008][i], 0.03]; }), k = s > 0 ? B.vR : B.vL, q = vlees(P, { seg: 10, n: 9 }); b.add(q, c, { b: k, g: 0 }); ink(streep([q], [[P[0][0], P[0][1], 0.006], [P[1][0], P[1][1], 0.013], [(P[2][0] + P[3][0]) / 2, (P[2][1] + P[3][1]) / 2, 0.003]], { sch: 1 }), k, c, 0, 0); }
  });
  const rig = new Rig(g, N); let sh = 0; const c = [0, 0, 0];
  const self = rigActor(rig, { start: 'zweef', r: 0.95, cy: 1.0, on(a, s) { if (a === 'tik') { s.crack = Math.min(3, s.crack + 1); sh = 1; } if (a === 'zweef') s.crack = 0; }, anim(n, dt, t, k, s) {
    // twee vlugge vleugelslagen, dan even zweven; af en toe wiebelt er iets van binnen
    sh = Math.max(0, sh - dt * 3.6); const z = s.action === 'zweef' ? 1 : 0, cy = fr(t / 0.9), sl = cy < 0.62 ? 1 : 1 - sst(0.62, 0.75, cy) * 0.75, f = Math.sin(t * 21) * sl, wi = fr(t / 3.7) > 0.86 ? Math.sin(t * 38) * Math.sin((fr(t / 3.7) - 0.86) / 0.14 * PI) : 0; n.lijf.y = z * (0.11 * Math.sin(t * 2.6) + 0.03 * Math.sin(t * 21 - 1)); n.lijf.rz = z * (0.09 * Math.sin(t * 1.9) + 0.07 * wi) + sh * 0.28 * Math.sin(t * 46); n.lijf.sy = 1 - 0.14 * sh * Math.cos(k * 24) + 0.012 * Math.sin(t * 5); n.lijf.sx = n.lijf.sz = 1 + 0.09 * sh * Math.cos(k * 24);
    const vl = z ? 0.55 * f + 0.1 : -0.75 + 0.5 * sh * Math.sin(t * 40); n.vR.rz = vl; n.vL.rz = -vl; for (let i = 0; i < 3; i++) { c[i] = damp(c[i], (s.crack || 0) > i ? 1 : 0.001, 20, dt); const q = i === 0 ? n.b1 : i === 1 ? n.b2 : n.b3; q.sx = q.sy = q.sz = c[i]; }
    const o = s.action === 'open' ? back(clamp(k / 0.35, 0, 1)) : 0; if (s.action === 'open') n.b1.sx = n.b1.sy = n.b1.sz = n.b2.sx = n.b2.sy = n.b2.sz = n.b3.sx = n.b3.sy = n.b3.sz = 0.001; n.top.rz = 1.7 * o; n.top.y = 0.15 * o; n.licht.sx = n.licht.sy = n.licht.sz = 0.7 + 0.40 * o + 0.05 * Math.sin(t * 12) * o; if (o) { n.lijf.sy *= 1 + 0.2 * Math.exp(-k * 6) * Math.sin(k * 26); }
  } }); self.crack = 0; return self;
}
// ---------------------------------------------------------------------------------------------------------------------
// await prewarm({ renderer, scene, camera, world, fx })   vóór de eerste ronde: bouwt en tekent alles één keer (32×32), zodat er tijdens
// de vlucht niets meer wordt opgebouwd of gecompileerd. De proefexemplaren blijven onzichtbaar bestaan (houden shaders en buffers vast).
// ---------------------------------------------------------------------------------------------------------------------
let _keep = null;
export async function prewarm({ renderer, scene, camera, world, fx, pause = true }) {
  if (_keep) return; _keep = new THREE.Group(); _keep.name = 'voorverwarmd'; scene.add(_keep); const wait = () => pause ? new Promise((r) => setTimeout(r, 0)) : null, x = camera.position.x, y = camera.position.y;
  await loadActors(); const L = [() => createKatapult(), () => createTuin(), () => createSnuf(), () => createPip(), () => createEi(), ...[0, 1, 2].map((i) => () => createPortier(i)), ...['boembes', 'raketslak', 'vuurvogel', 'pluis', 'worm', 'kikker', 'wolk', 'kwal', 'ballon', 'astro', 'ufo', 'aster', 'rog', 'sterkwal', 'portaal', 'maanling', 'bolkikker', 'walvis', 'hemelpijl', 'bij', 'onweer', 'egel', 'bommer', 'spin', 'cocon', 'kanonkrab', 'schild'].map((k) => () => createHelper(k)), ...BLUB_KINDS.map((k) => () => createBlub(k))];
  for (const f of L) { const a = f(); a.root.position.set(x, y - 1, 0); a.root.traverse((m) => { m.frustumCulled = false; }); a.update(0.016, 0, { n: 3 }); _keep.add(a.root); await wait(); }
  const rt = new THREE.WebGLRenderTarget(32, 32), old = renderer.getRenderTarget(), un = world?.warm?.(true); fx?.warm?.(true);
  try { renderer.compile(scene, camera); renderer.setRenderTarget(rt); renderer.render(scene, camera); } finally { renderer.setRenderTarget(old); rt.dispose(); world?.warm?.(false); fx?.warm?.(false); _keep.visible = false; }
}
export const CREATORS = { createSnuf, createPip, createBlub, createBlubField, createPortier, createHelper, createKatapult, createTuin, createEi, loadActors };
