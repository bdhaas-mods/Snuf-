// physics.js — pure, deterministische simulatie (geen three, geen DOM, geen Math.random/Date).
// Vaste stap STEP. De buitenwereld doet: launch() / tap() / step(), en leest `s`, `ents` en `events`.
import { GATES, END_SIGN, portierHp, koCoins, gulleCoins, TOUGH_X, TOUGH_T, COIN_K, KAMER, hemelTop, feestBuit, FEEST_TIKKEN } from './balance.js';

export const STEP = 1 / 120;
export const LAUNCH_X = 0, LAUNCH_Y = 2.4, PORTIER_X = 15;
/** hoe lang Snuf onderweg is van de Knalpaddo tot de portier (s) */
export const schotTijd = (v) => (PORTIER_X - 1.4) / v;
const MAAT = 0.62, PIJL_T = 0.95, SLINGER = 1.7, LOOP = 1.4;      // ritmes van de uitdagingen
const G_UP = 58, G_DOWN = 62, V_TERM = -62, DASH_V = 78, HOLD = 0.11;     // zwaar en direct; nergens zweeftijd
const SPAWN_AHEAD = 66, DESPAWN = 14;
const TAP_BUFFER = 0.22, VEER_MAX = 74;      // hoogste stuiter: ongeveer 47 m

export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// hw = halve breedte, h = hoogte, up = extra stuiter
export const BLUBS = {
  gewoon:  { hw: 0.80, h: 2.00, run: 6.5, coins: 1, up: 0 },
  snel:    { hw: 0.70, h: 0.95, run: 11, coins: 2, up: 0.8 },
  dik:     { hw: 1.25, h: 1.75, run: 4.5, coins: 3, up: 4.5 },
  vlieger: { hw: 0.90, h: 2.60, run: 5.0, coins: 2, up: 1.5, fly: true },
  plak:    { hw: 0.90, h: 0.90, run: 2.5, coins: 2, up: -3 },
  gulle:   { hw: 1.10, h: 2.40, run: 9.0, coins: 0, up: 4.5 },
  rover:   { hw: 0.75, h: 1.50, run: 8.5, coins: 2, up: 1.8 },             // Rovertje: paddenstoelmannetje met masker
  helm:    { hw: 0.85, h: 2.30, run: 7.0, coins: 5, up: -1.5, hard: true }, // gepantserd: alleen een dash of knal krijgt hem plat
};
export const HELPER_DEF = {
  boembes:   { hw: 1.35, h: 1.9, run: 7 },
  raketslak: { hw: 1.70, h: 1.9, run: 7 },
  bubbel:    { hw: 1.80, h: 2.6, run: 5 },
  vuurvogel: { hw: 2.10, h: 2.4, run: 13, air: true },
  pluis:     { hw: 2.00, h: 1.8, run: 11, air: true },
  ei:        { hw: 1.80, h: 1.6, run: 12, air: true },
  hemelpijl: { hw: 1.60, h: 2.6, run: 8 },
  feestkever: { hw: 2.40, h: 2.8, run: 11, air: true },
  eenhoorn:  { hw: 2.20, h: 2.4, run: 12, air: true },
  spin:      { hw: 2.00, h: 2.6, run: 11, air: true },
  kanonkrab: { hw: 1.90, h: 2.0, run: 7 },
  wolk:      { hw: 2.70, h: 1.5, run: 0 },          // slaapwolk: een trampoline in de lucht
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// de menigte rent met de vlieger mee: zo blijft een groep lang genoeg in beeld om op te mikken
const MEE = 0.70, MEE_LUCHT = 0.62;
const LANG = [2.0, 1.85, 2.2, 1.8, 2.1];      // zo hoog zijn ze ook echt in beeld (Puntje, Bolle, Slungel, Ukkie, Stoer)
const PAD = 0.95;      // vergevende extra trefbreedte rond Snuf

/**
 * cfg: {stats, seed, gates:[hpFrac..], portier:{n,hp}, boosts:{reserve,raket,voltreffer}, eggChance, ronde (aantal gespeelde rondes; de eerste twee zijn kaal), eerst (figuur dat als eerste langskomt)}
 */
export function createSim(cfg) {
  const st = cfg.stats, R = rng(cfg.seed || 1), R2 = rng((cfg.seed || 1) ^ 0x5bd1e995), hl = st.helpers || {};
  const events = [], ents = []; let uid = 1;
  const gates = GATES.map((g, i) => ({ ...g, i, max: g.hp, hp: g.hp * (cfg.gates && cfg.gates[i] != null ? cfg.gates[i] : 1), seen: false, plaat2: false }));
  const portier = { n: cfg.portier ? cfg.portier.n : 0, hp: 0 }; portier.max = portierHp(portier.n); portier.hp = cfg.portier && cfg.portier.hp != null ? cfg.portier.hp : portier.max;
  let boosts = cfg.boosts || {};
  const s = {
    mode: 'klaar', x: LAUNCH_X, y: LAUNCH_Y, px: LAUNCH_X, py: LAUNCH_Y, vx: 0, vy: 0, t: 0, modeT: 0, modeMax: 0,
    dives: Math.min(st.maxDives + (boosts.raket ? 2 : 0), st.maxDives + 2), maxDives: st.maxDives, meter: 0,
    dive: 0, diveT: 0, auto: false, diveY: 0, apex: LAUNCH_Y, spin: false, buf: 0,
    combo: 0, turboT: 0, stickT: 0, hopCd: 0, reserve: boosts.reserve ? 1 : 0, gate: -1, grounded: 0, lastHit: '', ended: false, reason: '',
    maxVx: st.maxSpeed, portierDone: false, bubbleN: 0, hold: 0, holdY: 0, nextVy: 0, chain: 0, perfect: 0, launchV: 0, endT: 0, signed: false, kussens: 0, boeiOp: false,
  };
  const res = { afstand: 0, blubs: 0, combo: 0, munten: 0, voltreffer: 0, ko: 0, hulpjes: 0, duiken: 0, raakduiken: 0, perfect: 0, eieren: 0, tijd: 0, topsnelheid: 0, hoogte: 0, poorten: 0, grond: 0, hulp: {} };
  const ev = (type, o) => { const e = o || {}; e.type = type; if (e.x === undefined) { e.x = s.x; e.y = s.y; } events.push(e); };

  // ---------- spawner ----------
  let nextBlub = 26, nextHelper = (cfg.ronde < 2 ? 55 : 40) + R() * 25, nextStar = 60 + R() * 40, nextAir = 70 + R() * 20, nextDorp = 24 + R() * 20, nextEgg = R() < ((cfg.eggChance != null ? cfg.eggChance : 0.3) + st.eiKans) ? 200 + R() * 260 : Infinity;
  let miss = 0, first = true, bag = [], mercy = false, lastHelpT = 0;
  const free = [], kaal = cfg.ronde != null && cfg.ronde < 2;      // ronde 1 en 2: alleen het volk en een Gouden Zwam
  let wieZak = [], vlZak = [];      // om de beurt een ander typetje, nooit drie dezelfde op een rij
  const trek = (zak, n) => { if (!zak.length) { for (let i = 0; i < n; i++) zak.push(i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = zak[i]; zak[i] = zak[j]; zak[j] = t; } } return zak.pop(); };
  let nextSky = 60;
  function add(type, kind, x, y, def, run) {
    const e = free.pop() || {};
    e.id = uid++; e.type = type; e.kind = kind; e.x = e.px = x; e.y = e.py = e.y0 = y; e.vx = run; e.hw = def.hw; e.h = def.h; e.fly = !!(def.fly || def.air); e.alive = true; e.ph = R() * 6.283; e.n = 0; e.run = run; e.mee = 1; e.zn = 0; e.wie = undefined;
    ents.push(e); return e;
  }
  const nearGate = x => { for (const g of gates) if (x > g.x - 7 && x < g.x + g.dik + KAMER + 6) return g; return null; };
  function helperBag() {
    if (!bag.length) {
      const w = { boembes: 3, raketslak: 2, bubbel: 2, pluis: 2, vuurvogel: 2, gulle: 2, hemelpijl: 2, feestkever: 2, eenhoorn: 2, spin: 2, kanonkrab: 2 };
      for (const k in w) if (hl[k] > 0 && !(kaal && k === 'boembes')) for (let i = 0; i < w[k]; i++) bag.push(k);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
    }
    return bag.pop();
  }
  function spawnHelper(x) {
    let k = first ? (kaal ? 'gulle' : cfg.eerst || 'boembes') : helperBag(); first = false; if (!k) return;
    if (k === 'gulle') { add('blub', 'gulle', x, 0, BLUBS.gulle, BLUBS.gulle.run); return; }
    const d = HELPER_DEF[k];
    if (!d.air) { for (const e of ents) if (e.type === 'blub' && !e.fly && Math.abs(e.x - x) < 5) e.alive = false; nextBlub = Math.max(nextBlub, x + 5.5); }      // vrije ruimte: je ziet meteen wie bijzonder is
    add('hulp', k, x, d.air ? clamp(s.y, 4, 12) : 0, d, Math.max(d.run, s.vx * (d.air ? 0.42 : 0.25)));
  }
  const helperAhead = () => { for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'hulp' && e.kind !== 'ei' && e.x > s.x && e.x < s.x + 45) return true; } return false; };
  function spawn() {
    const lim = s.x + SPAWN_AHEAD;
    while (nextBlub < lim) {
      const x = nextBlub, g = nearGate(x); if (g) { nextBlub = g.x + g.dik + KAMER + 8; continue; }
      const z = x < GATES[0].x ? 0 : x < GATES[1].x ? 1 : 2, r = R();
      // ieder rent voor zich, met een eigen tempo; af en toe eentje met een helm
      if (x > 450 && r < 0.025 + z * 0.012) { add('blub', 'helm', x, 0, BLUBS.helm, BLUBS.helm.run).zn = z; nextBlub += 5 + R() * 2; continue; }
      const e = add('blub', 'gewoon', x, 0, BLUBS.gewoon, BLUBS.gewoon.run * (0.7 + R() * 0.7)); e.zn = z; e.wie = trek(wieZak, 5); e.h = LANG[e.wie]; if (st.goudKans && R2() < st.goudKans) { e.kind = 'gulle'; e.wie = undefined; e.h = BLUBS.gulle.h; e.hw = BLUBS.gulle.hw; } e.mee = 0.66 + R() * 0.54;
      nextBlub += (1.45 + R() * 1.65) * (1 + Math.min(0.35, x / 30000));
    }
    while (nextAir < lim) {       // ook boven de grond altijd iets te raken
      if (!nearGate(nextAir)) { const d = BLUBS.vlieger, y = 4.2 + R() * 11, m = R() < 0.4 ? 2 : 1; for (let i = 0; i < m; i++) add('blub', 'vlieger', nextAir + i * 2.6, y + i * 0.9, d, d.run).zn = trek(vlZak, 4); }
      nextAir += 18 + R() * 28;
    }
    while (nextSky < lim) {       // de hoge lucht: slaapwolken als trampoline, vliegers en slingers sterrenstof, tot 50 m hoog
      if (!nearGate(nextSky)) {
        const q = R(), y = 13 + R() * R() * 36;
        if (q < 0.42) add('wolk', 'wolk', nextSky, y, HELPER_DEF.wolk, 4);
        else if (q < 0.72) { const n = 1 + Math.floor(R() * 3); for (let i = 0; i < n; i++) add('blub', 'vlieger', nextSky + i * 2.4, y + 2 + i * 0.7, BLUBS.vlieger, BLUBS.vlieger.run).zn = trek(vlZak, 4); }
        else { const n = 7 + Math.floor(R() * 5), a = 1.5 + R() * 3; for (let i = 0; i < n; i++) add('ster', 'ster', nextSky + i * 2.3, y + 2 + Math.sin(i / (n - 1) * Math.PI) * a, { hw: 0.7, h: 0.7 }, 0); }
      }
      nextSky += 9 + R() * 12;
    }
    while (nextHelper < lim) {
      const g = nearGate(nextHelper); if (g) { nextHelper = g.x + g.dik + KAMER + 20; continue; }
      spawnHelper(nextHelper); nextHelper += (200 + R() * 120) * (0.75 + s.vx / 110) * st.helperGap * (kaal ? 0.4 : miss >= 2 ? 0.5 : miss ? 0.75 : 1);
    }
    while (nextStar < lim) {
      if (!nearGate(nextStar) && !nearGate(nextStar + 18)) { const n = 5 + Math.floor(R() * 4), h = 3 + R() * 10, a = 1 + R() * 2.5; for (let i = 0; i < n; i++) add('ster', 'ster', nextStar + i * 2.4, h + Math.sin(i / (n - 1) * Math.PI) * a, { hw: 0.7, h: 0.7 }, 0); }
      nextStar += 70 + R() * 90;
    }
    for (const g of gates) if (!g.bonus && g.x + 8 < lim && s.x < g.x) { g.bonus = true; for (let i = 0; i < 18; i++) add('ster', 'ster', g.x + g.dik + 3 + (i >> 1) * 2.6, (i & 1 ? 8.2 : 4.4) + Math.sin(i * 0.45) * 1.2, { hw: 0.7, h: 0.7 }, 0); }
    if (nextEgg < lim) { if (!nearGate(nextEgg)) add('hulp', 'ei', nextEgg, 7, HELPER_DEF.ei, Math.max(12, s.vx * 0.42)); nextEgg = Infinity; }
    // redding: bijna stil en al een tijd niets gehad -> één hulpje net buiten beeld
    if (kaal && !mercy && s.mode === 'vlieg' && s.vx < 17 && s.t > 2) { mercy = true; if (!nearGate(s.x + 26)) add('blub', 'gulle', s.x + 26, 0, BLUBS.gulle, -3); }      // ook je eerste vlucht krijgt een tweede kans
    if (!mercy && !kaal && s.mode === 'vlieg' && s.vx < 17 && s.t > 5 && s.t - lastHelpT > 5 && !helperAhead()) { mercy = true; if (R() < (res.hulpjes ? 0.6 : 1) && !nearGate(s.x + 32)) add('hulp', 'boembes', s.x + 32, 0, HELPER_DEF.boembes, -3); }
  }

  // ---------- hulpfuncties ----------
  function coins(n) { const c = Math.max(1, Math.round(n * COIN_K * st.coinMult * (1 + Math.min(s.combo, 25) * 0.04 * st.kas) + R2() * 0.999 - 0.5)); res.munten += c; return c; }
  function munt(n) { const c = Math.round(n * st.coinMult * (1 + Math.min(s.combo, 25) * 0.02)); res.munten += c; return c; }     // vaste buit (Gulle Blub)
  function meter(v) { if (s.dives >= s.maxDives) { s.meter = 0; return; } s.meter += v * st.laad; if (s.meter >= 1) { s.dives++; s.meter = s.dives >= s.maxDives ? 0 : s.meter - 1; ev('lading'); } }
  // hoe verder, hoe taaier de lucht en de Blubs: zo eindigt elke ronde, en voel je elke upgrade
  const tough = () => (kaal ? 0.85 : 1) + s.x * TOUGH_X + Math.max(0, res.tijd - 25) * TOUGH_T;
  function kill(e, how, cm) {
    e.alive = false; res.blubs++; if (how !== 'muur') { s.combo++; if (s.combo > res.combo) res.combo = s.combo; }
    const c = e.kind === 'gulle' ? munt(gulleCoins(Math.max(1, hl.gulle | 0))) : coins(BLUBS[e.kind].coins * (cm || 1));
    if (e.kind === 'gulle') { res.hulpjes++; res.hulp.gulle = (res.hulp.gulle | 0) + 1; miss = 0; lastHelpT = s.t; }
    ev('plet', { id: e.id, kind: e.kind, x: e.x, y: e.y + e.h * 0.5, how, coins: c, combo: s.combo });
  }
  function killRadius(cx, r, how, maxY) { let n = 0; for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'blub' && Math.abs(e.x - cx) < r + e.hw * 0.5 && e.y < maxY) { kill(e, how); n++; } } return n; }
  function setMode(m, max) { s.mode = m; s.modeT = 0; s.modeMax = max || 0; s.hold = 0; s.dive = 0; s.spin = false; s.apex = s.y; }
  function fly(vy) { s.buf = 0; s.rust = 0.2; s.mode = 'vlieg'; s.modeT = 0; s.hold = 0; s.dive = 0; s.vy = vy; s.apex = s.y; }

  // contact: 0,11 s ingedrukt op de plek terwijl de wereld doorscrolt, dan pas omhoog
  // op het hoofd landen: nooit lager dan de schouders, dus Snuf zakt niet meer door iemand heen
  const opHoofd = (e) => clamp(s.y, e.y + e.h * 0.74, e.y + e.h);
  // wie tijdens zo'n klap onder hem terechtkomt, spat ook uit elkaar
  function onderVoet() { for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'blub' && !e.fly && !BLUBS[e.kind].hard && Math.abs(e.x - s.x) < 1.25 && s.y < e.h * 0.9) { kill(e, 'stuiter'); meter(1 / 14); } } }
  function contact(vy, y, h) { s.voet = s.t; s.nextVy = vy; s.hold = h === undefined ? HOLD : h; s.holdY = y; s.y = y; s.vy = 0; s.apex = y; }
  const PERFECT_R = 1.75;      // midden in een groepje van 3+ = perfecte timing
  function diveLand(blub) {
    const auto = s.auto, spin = s.spin, val = Math.max(0, s.diveY - s.y), drop = Math.min(val, 25);
    const r = st.diveRadius * (auto ? 1.25 : 1);
    let kern = 0; for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'blub' && Math.abs(e.x - s.x - 0.6) < PERFECT_R && Math.abs(e.y - (blub ? blub.y : 0)) < 2.5) kern++; }
    const n = killRadius(s.x + 0.6, r, 'duik', 3.2 + (blub ? blub.y : 0));
    s.dive = 0; s.spin = false; s.auto = false;
    if (s.stickT > 0) { s.stickT = 0; ev('los'); }
    let up; const perfect = kern >= 2 && !auto;
    if (n) {
      if (!auto && !spin) res.raakduiken++;
      // timing loont: elke rake dash op rij telt op, twee of meer tegelijk is 'perfect'
      if (!auto) { if (perfect) { s.chain++; res.perfect++; } else s.chain = 0; } const ch = Math.min(s.chain, 6);
      let g = (perfect ? (3.6 + 0.3 * Math.min(n, 7)) * (1 + 0.12 * (ch - 1)) : 0.1 + 0.25 * Math.min(n, 4)) / (0.7 + 0.3 * tough()) * (auto ? 0.5 : 1); g *= (1 + st.maxSpeed / 160) * st.dreun;
      s.vx += g; s.maxVx = Math.max(s.maxVx, Math.min(st.maxSpeed * 1.15, s.vx + 1)); up = st.bounceVy + 7 + Math.min(n, 5) * 1.6 + drop * 0.22;
      // van hoog op een poppetje: je krijgt je hoogte terug (en met Superstuit steeds meer), dus elke dash kan hoger dan de vorige
      if (!auto) up = Math.min(VEER_MAX, Math.max(up, Math.sqrt(2 * G_UP * val * st.superstuit) + 8 + Math.min(n, 4) * 0.8)); meter(0.05 * n + (perfect ? 0.3 : 0)); if (s.turboT > 0 && !auto) s.turboT = Math.min(5.5, s.turboT + 0.8);
    } else { s.chain = 0; if (auto) s.vx *= 1 - 0.05 * st.groundLoss; else s.vx += 0.6; up = st.bounceVy * 0.95 + drop * 0.12; }      // dash op kale grond: geen vaart kwijt
    contact(up, blub && blub.fly ? blub.y : 0, blub && blub.fly ? 0.05 : HOLD);
    ev('duikraak', { hoog: n && up > 38 ? (up * up) / (2 * G_UP) : 0, n, perfect, chain: s.chain, kind: blub ? blub.kind : '', auto, spin, r, drop, kracht: clamp(0.55 + drop / 16 + n * 0.07, 0.55, 1.8) });
  }
  function bounceBlub(e) {
    const d = BLUBS[e.kind], turbo = s.turboT > 0;
    if (!turbo) s.vx -= (0.45 + s.vx * 0.022) * st.blubLoss * tough() * (s.stickT > 0 ? 1.4 : 1);
    contact(st.bounceVy + d.up + clamp(-s.vy - 24, 0, 40) * 0.12, opHoofd(e), 0.05); s.lastHit = 'blub';
    if (d.hard && !turbo) { s.vx -= s.vx * 0.05 * st.blubLoss * st.helm; s.chain = 0; e.vx += 3; s.combo++; if (s.combo > res.combo) res.combo = s.combo; ev('tok', { id: e.id, x: e.x, y: e.y + e.h }); return; }
    kill(e, 'stuiter'); meter(1 / 6); for (let i = 0; i < ents.length; i++) { const q = ents[i]; if (q.alive && q !== e && q.type === 'blub' && q.kind === 'gewoon' && Math.abs(q.x - e.x) < 1.5 && Math.abs(q.y - e.y) < 1) { kill(q, 'stuiter'); meter(1 / 14); } }      // de buurman spat mee
    if (e.kind === 'plak' && !turbo) { s.stickT = 4.5; ev('plak'); }
    ev('stuiter', { kind: e.kind, combo: s.combo });
  }
  function hitGround() {
    const zacht = s.kussens < st.kussen && s.turboT <= 0, turbo = s.turboT > 0 || zacht, imp = Math.min(-s.vy, 60); if (zacht) { s.kussens++; ev('kussen'); } s.y = 0; res.grond++;
    s.grondV = s.vx;
    if (!turbo) { const k = st.groundLoss; s.vx -= (1.6 + s.vx * 0.095) * k * (0.6 + 0.4 * tough()) + (s.vx < 8 ? 2 : 0); if (s.combo >= 5) ev('comboweg', { combo: s.combo }); s.combo = 0; s.chain = 0; }
    contact(turbo ? st.bounceVy : Math.max(11, st.bounceVy * 0.42 + imp * 0.2) * clamp(s.vx / 12, 0.45, 1), 0); s.lastHit = 'grond';
    ev('grond', { imp, turbo });
  }
  function useHelper(e) {
    e.alive = false; miss = 0; lastHelpT = s.t; const l = Math.max(1, hl[e.kind] | 0);
    if (e.kind === 'ei') { res.eieren++; ev('ei', { id: e.id, x: e.x, y: e.y }); return; }
    res.hulpjes++; res.hulp[e.kind] = (res.hulp[e.kind] | 0) + 1; s.combo++;
    if (s.stickT > 0) { s.stickT = 0; ev('los'); }
    ev('hulp', { id: e.id, kind: e.kind, x: e.x, y: e.y });
    if (e.kind === 'boembes') { const p = 1 + 0.18 * (l - 1) + st.band; killRadius(e.x, 9.5, 'knal', 99); fly(47 + 3 * p); s.vx += 8 * p * (1 + st.maxSpeed / 160); s.y = Math.max(s.y, 1.2); }
    else if (e.kind === 'hemelpijl') { setMode('pijl', PIJL_T); s.level = l; s.vx = Math.max(s.vx, 26) + 3; s.top = Math.max(hemelTop(l), s.y + 14); s.dives = Math.min(s.dives + 1, s.maxDives); }
    else if (e.kind === 'eenhoorn') { setMode('eenhoorn', MAAT * 4 + 0.3); s.level = l; s.beat = 0; s.raak = 0; s.y0 = clamp(s.y, 5, 30); s.vx = Math.max(s.vx, 30) + 3; s.vy = 0; }
    else if (e.kind === 'spin') { setMode('spin', SLINGER * 2); s.level = l; s.L = 5.2; s.px0 = s.x + s.L * Math.sin(1.15); s.py0 = Math.max(s.y, 3) + s.L * Math.cos(1.15) + 0.5; s.pv = Math.max(s.vx, 26) * 0.9; s.vx = Math.max(s.vx, 26); }
    else if (e.kind === 'kanonkrab') { setMode('kanon', LOOP * 2); s.level = l; s.vx = Math.max(s.vx, 26); s.vy = 0; }
    else if (e.kind === 'feestkever') { setMode('feest', 3); s.level = l; s.vx = Math.max(s.vx, 26) + 2; s.hits = 0; s.vy = 0; s.kx = 0; }
    else if (e.kind === 'pluis') { s.turboT = 3 + 0.6 * l; s.vx += 10; s.hold = 0; if (s.dive || s.vy < 14) { s.dive = 0; s.vy = 22; } }
    else if (e.kind === 'raketslak') { setMode('slak', 1.5); s.level = l; s.vx = Math.max(s.vx, 30) + 5; s.y = Math.max(s.y, 1.3); }
    else if (e.kind === 'vuurvogel') { setMode('vogel', 2.8 + 0.5 * l); for (let i = 0; i < 16; i++) add('ster', 'ster', s.x + 14 + i * 5.2, 7 + Math.sin(i * 0.75) * 3.4, { hw: 0.7, h: 0.7 }, 0); s.vx = Math.max(s.vx, 30) + 5; s.vy = 16; }
    else if (e.kind === 'bubbel') { setMode('bubbel', 2.4 + 0.5 * l); s.vx = Math.max(s.vx, 30) + 2; s.bubbleN = 0; s.vy = 0; }
  }
  function slakJump(tapped) {
    const l = s.level || 1, p = 1 + 0.16 * (l - 1) + st.band, f = clamp(s.modeT / s.modeMax, 0, 1), perfect = tapped && s.modeT > s.modeMax - 0.36 * st.oog;
    s.vx += tapped ? (3.5 + 5.5 * f + (perfect ? 6 : 0)) * p : 2; fly(tapped ? 24 : 14); s.spin = !!tapped; s.auto = false;
    ev('slaksprong', { perfect, tapped: !!tapped });
  }
  const kracht = () => 1 + 0.18 * ((s.level || 1) - 1) + st.band;
  function pijlLos(tapped) { const perfect = tapped && s.modeT > PIJL_T - 0.18 * st.oog; fly(perfect ? 30 : 20); s.vx += (perfect ? 11 : tapped ? 4 : 2) * kracht(); ev('pijllos', { perfect, tapped }); }
  function maat(goed, precies) {      // eenhoorn: vier ringen op de maat
    s.beat++; if (goed) { s.raak++; s.vx += (2 + s.raak * 1.3) * kracht(); s.combo++; } ev('maat', { goed, precies, n: s.beat, raak: s.raak });
    if (s.beat >= 4) { const n = s.raak; if (n === 4) s.vx += 6 * kracht(); fly(16 + n * 6); s.dives = Math.min(s.dives + (n === 4 ? 2 : n > 1 ? 1 : 0), s.maxDives); ev('eenhoornweg', { n, perfect: n === 4 }); }
  }
  const zwaai = (t) => -1.15 * Math.cos(t * 6.2832 / SLINGER), loop = (t) => (45 - 38 * Math.cos(t * 6.2832 / LOOP)) * Math.PI / 180;
  const dichtst = (t, T0, P) => { const k = Math.max(0, Math.round((t - T0) / P)); return t - (T0 + k * P); };      // hoe ver naast het beste moment
  function spinLos(tapped) { const d = Math.abs(dichtst(s.modeT, 0.579, SLINGER)), perfect = tapped && d < 0.11 * st.oog, q = tapped ? clamp(1 - d / 0.6, 0, 1) : 0; s.vx += (1 + 6 * q + (perfect ? 5 : 0)) * kracht(); fly(16 + 14 * q + (perfect ? 8 : 0)); ev('spinlos', { perfect, tapped }); }
  function vuur(tapped) { const a = loop(s.modeT), q = tapped ? 1 - Math.abs(a - 0.785) / 0.665 : 0, perfect = tapped && q > 1 - 0.28 * st.oog; s.y = Math.max(s.y, 1.6); s.vx += (2 + 6 * q + (perfect ? 6 : 0)) * kracht(); fly(tapped ? 20 + 26 * Math.sin(a) + (perfect ? 6 : 0) : 18); ev('vuur', { perfect, tapped, a }); }
  function bubbelLos(tapped) { const perfect = tapped && s.modeT > s.modeMax - 0.42 * st.oog, n = s.bubbleN; fly(24 + Math.min(n, 16) * 0.5 + (perfect ? 12 : 0)); s.vx += Math.min(n, 18) * 0.4 + (perfect ? 7 : 0) * kracht(); ev('bubbelpop', { n, perfect }); }
  /** seconden tot het beste tikmoment (de sluitende ring); null = geen uitdaging bezig */
  function ring() {
    const t = s.modeT, volgende = (T0, P) => { let r = T0 - t; while (r < -0.1) r += P; return r; };
    if (s.mode === 'eenhoorn') return (s.beat + 1) * MAAT - t; if (s.mode === 'slak') return s.modeMax - 0.16 - t; if (s.mode === 'pijl') return PIJL_T - 0.08 - t; if (s.mode === 'bubbel') { const r = s.modeMax - 0.16 - t; return r < 1 ? r : null; }
    if (s.mode === 'spin') return volgende(0.579, SLINGER); if (s.mode === 'kanon') return volgende(LOOP / 4, LOOP / 2); return null;
  }
  function feestKnal() {       // hoe meer tikken, hoe groter de klap
    const n = s.hits, vol = n >= FEEST_TIKKEN, b = coins((6 + n * 2.4 + (vol ? 22 : 0)) * feestBuit(s.level)); fly(28 + n * 0.9); s.vx += 2 + n * 0.45 + (vol ? 5 : 0); s.dives = Math.min(s.dives + (vol ? 2 : 1), s.maxDives);
    for (let i = 0; i < (vol ? 16 : 8); i++) add('ster', 'ster', s.x + 9 + i * 2.2, s.y + 4 + Math.sin(i * 0.4) * 3, { hw: 0.7, h: 0.7 }, 0);
    ev('feestknal', { n, vol, coins: b });
  }
  function hop() { s.hopCd = 5; s.vy = 26; s.dive = 0; s.apex = s.y; s.vx += 1.5; ev('hop'); }
  function startDive(auto) {
    s.auto = auto; if (!auto) { s.dives--; res.duiken++; }
    s.dive = 1; s.diveT = 0; s.diveY = s.y; ev('duik', { auto });
  }

  /** geeft true als de tik iets deed */
  function tap() {
    if (s.ended || s.mode === 'klaar') return false;
    if (s.mode === 'slak') { if (s.modeT > 0.12) { slakJump(true); return true; } s.buf = TAP_BUFFER; return false; }
    if (s.mode === 'pijl') { if (s.modeT > 0.25) { pijlLos(true); return true; } return false; }
    if (s.mode === 'eenhoorn') { const d = s.modeT - (s.beat + 1) * MAAT; if (d < -0.4) return false; maat(Math.abs(d) < 0.13 * st.oog, Math.abs(d) < 0.06 * st.oog); return true; }
    if (s.mode === 'spin') { if (s.modeT > 0.2) { spinLos(true); return true; } return false; }
    if (s.mode === 'kanon') { if (s.modeT > 0.12) { vuur(true); return true; } return false; }
    if (s.mode === 'bubbel') { if (s.modeT > s.modeMax - 0.75) { bubbelLos(true); return true; } return false; }
    if (s.mode === 'feest') { if (s.modeT < 0.15) return true; s.hits++; s.combo++; if (s.combo > res.combo) res.combo = s.combo; const c = coins(1.6 * feestBuit(s.level)); ev('mep', { n: s.hits, coins: c }); if (s.hits >= FEEST_TIKKEN) feestKnal(); return true; }
    if (s.mode === 'vogel') { s.vy = 15; s.vx += 0.8; ev('klap'); return true; }
    if (s.mode === 'boor') { if (s.dives > 0) { s.dives--; s.vx += 16; ev('boorstoot'); return true; } ev('leeg'); return false; }
    if (s.mode === 'vlieg') {
      if (s.dive || s.rust > 0) return false;      // natikken na een uitdaging is geen dash
      if (s.hold > 0) {      // net op de grond gesmakt? een dash redt je vaart en schiet je weer omhoog
        if (s.dives > 0 && s.lastHit === 'grond' && s.grondV > 0) { s.dives--; res.duiken++; s.vx = Math.max(s.vx, s.grondV + 0.6); s.grondV = 0; s.nextVy = st.bounceVy * 0.95; ev('redding', {}); return true; }
        s.buf = TAP_BUFFER; return false;
      }
      if (s.dives > 0) { startDive(false); return true; }
      if (st.extraHop && s.hopCd <= 0) { hop(); return true; }
      ev('leeg');
    }
    return false;
  }

  function launch(pull, angle, crit, kaarten) {
    if (s.mode !== 'klaar') return;
    if (kaarten) { boosts = kaarten; s.reserve = boosts.reserve ? 1 : 0; s.dives = st.maxDives + (boosts.raket ? 2 : 0); }
    pull = clamp(pull, 0.15, 1.2);      // boven 1 = in het goud van de krachtmeter angle = clamp(angle, 0.12, 1.2);
    const v = st.launchSpeed * (0.45 + 0.55 * pull) * 1;
    s.mode = 'schot'; s.modeT = 0; s.uitslag = typeof crit === 'string' ? crit : crit ? 'crit' : 'open'; if (boosts.voltreffer) s.uitslag = 'crit'; s.crit = s.uitslag === 'crit'; s.launchV = v; s.hoek = angle; s.vx = v; s.vy = 0; s.x = LAUNCH_X; s.y = LAUNCH_Y; s.apex = s.y; s.maxVx = Math.max(st.maxSpeed, v * 0.9);
    ev('knal', { v, crit: s.crit, pull });
  }
  function hitPortier() {
    s.portierDone = true; const blok = s.uitslag === 'schild', dmg = Math.round(s.launchV * st.ram * (s.crit ? 2.2 : blok ? st.stoot : 1)); portier.hp = Math.max(0, portier.hp - dmg);
    let c = s.crit ? coins(12 + portier.n * 6) : 0; const ko = portier.hp <= 0, n = portier.n;
    if (s.crit) res.voltreffer++;
    if (ko) { const k = Math.round(koCoins(n) * st.koGeld); res.munten += k; c += k; res.ko++; portier.n++; portier.max = portier.hp = portierHp(portier.n); }
    // na de klap pas echt de lucht in; op het schild verlies je vaart, een voltreffer geeft juist extra
    const k = blok ? 0.6 + st.stoot : s.crit ? st.critV : 1; s.vx = s.launchV * Math.cos(s.hoek) * k + (ko ? 3 : 0); fly((s.launchV * Math.sin(s.hoek) * 0.95 + 7 + st.startHoog) * (blok ? 0.9 : s.crit ? 1.1 : 1));
    ev('portier', { x: PORTIER_X, y: s.y, n, crit: s.crit, blok, ko, coins: c, dmg, frac: ko ? 0 : portier.hp / portier.max });
  }
  function end(reason) {
    if (s.ended) return;
    if (s.reserve > 0) {
      s.reserve--; const back = reason === 'wal';
      s.stickT = 0; s.turboT = 0; if (back) { s.vx = 32; s.mode = 'boor'; } else { fly(34); s.vx = Math.max(30, st.launchSpeed * 0.75); }
      ev('reserve'); return;
    }
    if (st.boei && !s.boeiOp && reason !== 'wal') { s.boeiOp = true; s.stickT = 0; fly(24 + 1.5 * st.boei); s.vx = 15 + 3 * st.boei; ev('boei'); return; }
    s.ended = true; s.reason = reason; s.mode = 'einde'; s.modeT = 0; ev('einde', { reason });
  }

  // ---------- stap ----------
  function step() {
    const dt = STEP; s.px = s.x; s.py = s.y;
    for (let i = 0; i < ents.length; i++) { ents[i].px = ents[i].x; ents[i].py = ents[i].y; }
    s.t += dt; s.modeT += dt;
    if (s.mode === 'klaar') { s.t = 0; s.rust = 0; spawn(); moveEnts(dt, true); return; }
    if (s.mode === 'einde') {       // korte buiteling
      s.vx = Math.max(0, s.vx - 14 * dt); s.x += s.vx * dt; if (s.reason !== 'wal') { s.vy -= G_DOWN * dt; s.y += s.vy * dt; if (s.y < 0) { s.y = 0; s.vy = s.vy < -3 ? -s.vy * 0.35 : 0; } }
      s.endT += dt; moveEnts(dt, false); return;
    }
    res.tijd += dt; if (s.hold <= 0) s.buf -= dt; if (s.buf > 0 && s.mode === 'vlieg' && !s.dive && s.hold <= 0 && s.vy > 0) { s.buf = 0; if (s.dives > 0) tap(); } if (s.hopCd > 0) s.hopCd -= dt; if (s.rust > 0) s.rust -= dt;
    if (s.turboT > 0) { s.turboT -= dt; if (s.turboT <= 0) ev('turbouit'); }
    if (s.stickT > 0) { s.stickT -= dt; s.vx -= 2.4 * dt; if (s.stickT <= 0) ev('los'); }

    if (s.mode === 'schot') { const q = clamp(s.x / (PORTIER_X - 1.4), 0, 1); s.y = LAUNCH_Y + (1.3 - LAUNCH_Y) * q + Math.sin(q * Math.PI) * 0.7; }
    else if (s.mode === 'vlieg' && s.hold > 0) { s.hold -= dt; s.vx -= 0.16 * dt; onderVoet(); if (s.hold <= 0) { s.vy = s.nextVy; ev('afzet', { vy: s.vy }); } }
    else if (s.mode === 'vlieg') {
      if (s.dive === 1) { s.diveT -= dt; s.vy = -DASH_V; if (s.diveT <= 0) { s.dive = 2; s.vy = -DASH_V; ev('duikval', { auto: s.auto }); } }
      else if (s.dive === 2) s.vy = -DASH_V;
      else { s.vy -= (s.vy > 0 ? G_UP : G_DOWN) * dt; if (s.vy < V_TERM) s.vy = V_TERM; }
      if (s.turboT <= 0) s.vx -= (0.30 + s.vx * 0.010) * st.lucht * tough() * dt;
      s.y += s.vy * dt;
      if (s.y > s.apex) s.apex = s.y;
    } else if (s.mode === 'slak') {
      s.vy += ((s.y > 12 ? 2 : 12) - s.vy) * Math.min(1, dt * 8); s.y += s.vy * dt; s.vx += 3 * dt; if (s.modeT >= s.modeMax) slakJump(false);
    } else if (s.mode === 'vogel') {
      s.vy -= 42 * dt; s.y += s.vy * dt; if (s.y < 2.4) { s.y = 2.4; s.vy = Math.max(s.vy, 8); } if (s.y > 13) { s.y = 13; s.vy = Math.min(0, s.vy); }
      if (s.modeT >= s.modeMax) { fly(22); s.vx += 4; ev('vogelweg'); }
    } else if (s.mode === 'pijl') { const d = s.top - s.y; s.vy = clamp(d * 9, 12, 62) * clamp(0.35 + s.modeT * 8, 0, 1); s.y += s.vy * dt; if (s.modeT >= PIJL_T + 0.05) pijlLos(false);
    } else if (s.mode === 'eenhoorn') { s.y += (s.y0 + 4 + Math.sin(s.modeT / MAAT * Math.PI) * 2.2 - s.y) * Math.min(1, dt * 7); if (s.modeT > (s.beat + 1) * MAAT + 0.14) maat(false, false);
    } else if (s.mode === 'spin') { const a = zwaai(s.modeT); s.px0 += s.pv * dt; s.x = s.px0 + Math.sin(a) * s.L - s.vx * dt; s.y = Math.max(0.6, s.py0 - Math.cos(a) * s.L); if (s.modeT >= s.modeMax) spinLos(false);
    } else if (s.mode === 'kanon') { s.y += (1.5 - s.y) * Math.min(1, dt * 20); if (s.modeT >= s.modeMax) vuur(false);
    } else if (s.mode === 'feest') { s.y += (clamp(s.y, 5, 40) - s.y) * Math.min(1, dt * 6) + 1.2 * dt; if (s.modeT >= s.modeMax) feestKnal();
    } else if (s.mode === 'bubbel') {
      s.y += (0 - s.y) * Math.min(1, dt * 14); if (s.modeT >= s.modeMax) bubbelLos(false);
    } else if (s.mode === 'boor') { drill(dt); }
    if (s.mode !== 'boor') {
      if (s.vx > s.maxVx) s.vx -= (s.vx - s.maxVx) * 4 * dt;
      s.maxVx += (st.maxSpeed - s.maxVx) * 0.06 * dt;
      s.x += Math.max(0, s.vx) * dt;
      for (let i = 0; i < gates.length; i++) { const g = gates[i]; if (!g.seen && s.x >= g.x) { g.seen = true; if (g.hp <= 0) ev('doorgat', { i }); else if (s.vx * st.gatePower >= g.hp) { const need = g.hp / st.gatePower; ev('poort', { i, frac: g.hp / g.max, door: true }); g.hp = 0; g.vers = true; s.vx -= Math.min(s.vx * 0.15, need * 0.4); const c = gateCoins(i); res.munten += c; res.poorten++; res.eieren++; s.dives = Math.min(s.dives + 1, s.maxDives + 1); s.hold = 0; s.dive = 0; s.vy = Math.max(s.vy, 30); s.vx = Math.max(s.vx + 6, 38); ev('doorbraak', { i, coins: c, door: true }); } else { s.gate = i; s.x = g.x; setMode('boor'); s.y = Math.max(1.2, s.y); ev('poort', { i, frac: g.hp / g.max }); } } }
    }
    for (let i = 0; i < gates.length; i++) { const g = gates[i]; if (!g.plaat2 && s.x >= g.x + 1.5 + KAMER && g.hp <= 0) { g.plaat2 = true; ev('plaat2', { i, vers: g.vers }); } }
    if (!s.portierDone && s.x >= PORTIER_X - 1.4) hitPortier();
    if (!s.signed && s.x >= END_SIGN) { s.signed = true; res.munten += 1000; ev('bordje'); }
    if (s.mode !== 'boor' && s.mode !== 'schot' && !(s.mode === 'vlieg' && s.hold > 0)) collide();
    moveEnts(dt, false); spawn();
    if (s.x > res.afstand) res.afstand = s.x; if (s.vx > res.topsnelheid) res.topsnelheid = s.vx; if (s.y > res.hoogte) res.hoogte = s.y;
    if (s.mode === 'vlieg' && s.vx < 2.5) { s.vx = Math.max(0, s.vx); end(s.stickT > 0 ? 'plak' : 'op'); }
  }
  const gateCoins = i => Math.round((200 + 400 * i) * st.schat);
  function drill(dt) {
    const g = gates[s.gate], dv = Math.min(s.vx, (48 + s.vx * 0.8) * dt); s.vx -= dv; g.hp -= dv * st.gatePower; s.vy = 0;
    s.y += (2.6 - s.y) * Math.min(1, dt * 8);
    const tx = g.x + g.dik * (1 - Math.max(0, g.hp) / g.max); s.x += (Math.max(s.x, tx) - s.x) * Math.min(1, dt * 24);
    if (g.hp <= 0) { g.hp = 0; g.vers = true; res.poorten++; res.eieren++; s.dives = Math.min(s.dives + 1, s.maxDives + 1); s.x = g.x + g.dik; s.vx = Math.max(s.vx + 12, 40); const c = gateCoins(s.gate); res.munten += c; fly(30); ev('doorbraak', { i: s.gate, coins: c }); s.gate = -1; }
    else if (s.vx <= 0.05) { s.vx = 0; end('wal'); }
  }
  function collide() {
    const down = s.vy <= 0, x = s.x, y = s.y; let landed = null;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i]; if (!e.alive || e.type === 'dorp') continue; const dx = Math.abs(e.x - x); if (dx > 4) continue;
      if (e.type === 'ster') { if (dx < 1.7 + st.magneet && Math.abs(e.y - (y + 0.8)) < 2.1 + st.magneet) { e.alive = false; res.munten += Math.max(2, Math.round(2 * st.coinMult * st.sterWaarde)); ev('ster', { id: e.id, x: e.x, y: e.y }); } continue; }
      if (dx > e.hw + PAD) continue;
      if (e.type === 'wolk') {       // alleen van boven: kaatst je verder omhoog zonder vaart te kosten
        if (s.mode === 'vlieg' && down && s.py >= e.y + 0.3 && y <= e.y + e.h) { const dash = !!s.dive; s.dive = 0; s.spin = false; if (e.n++) { e.alive = false; } s.vx += dash ? 2.2 : 0.8; contact((dash ? 48 : 38) + st.wolk, e.y + 0.9, 0.07); s.lastHit = 'wolk'; ev('wolk', { id: e.id, x: e.x, y: e.y, dash }); return; } continue;
      }
      if (e.type === 'hulp') {
        if (s.mode !== 'vlieg') { if (e.kind === 'ei' && y < e.y + e.h && y + 1.7 > e.y) useHelper(e); continue; }
        if (e.fly ? (y < e.y + e.h + 0.5 && y + 1.9 > e.y - 0.4) : y < e.h + 0.3) { useHelper(e); if (s.mode !== 'vlieg' || e.kind === 'boembes') return; }
        continue;
      }
      // Blub
      if (s.mode === 'bubbel') { if (e.y < 4 && dx < e.hw + 1.7) { s.bubbleN++; kill(e, 'bubbel'); } continue; }
      if (s.mode === 'pijl') { if (Math.abs(e.y - y) < 3) kill(e, 'vuur'); continue; }
      if (s.mode === 'feest' || s.mode === 'spin') continue; if (s.mode === 'eenhoorn' || s.mode === 'kanon') { if (Math.abs(e.y - y) < 2.4) kill(e, 'slak'); continue; }
      if (s.mode === 'vogel') { if (e.y < y + 1) { kill(e, 'vuur'); } continue; }
      if (s.mode === 'slak') { if (Math.abs(e.y - y) < 2.2) kill(e, 'slak'); continue; }
      if (s.dive === 2 || (s.spin && down)) { if (y <= e.y + e.h * (e.fly ? 1 : 0.6) && y > e.y - 1.7) { if (s.spin && !s.dive) { s.auto = false; s.diveY = s.apex; } landed = e; break; } continue; }
      if (y <= e.y + e.h + 0.15 && y + 1.5 > e.y) {
        if (down) { if (!landed || dx < Math.abs(landed.x - x)) landed = e; } else if (e.fly || s.turboT > 0) kill(e, 'tik'); else if (y < e.h * 0.7) { if (s.t - (s.voet || 0) < 0.16 && !BLUBS[e.kind].hard) { kill(e, 'stuiter'); meter(1 / 14); } else { landed = e; } }      // van de grond tegen iemand aan: over hem heen, niet erdoor
      }
    }
    if (landed) { if (s.dive === 2 || s.spin) diveLand(landed); else bounceBlub(landed); return; }
    if (s.mode === 'vlieg' && s.y <= 0 && s.vy <= 0) { s.y = 0; if (s.dive === 2) diveLand(null); else { s.spin = false; hitGround(); } }
  }
  function landX() {   // geschatte landingsplek
    const v = s.vy, h = Math.max(0, s.y); return s.x + s.vx * ((s.dive ? h / DASH_V : v > 0 ? v / G_UP + Math.sqrt(2 * (h + v * v / (2 * G_UP)) / G_DOWN) : (v + Math.sqrt(v * v + 2 * G_DOWN * h)) / G_DOWN));
  }
  // wie achter een poort staat, wacht daar tot jij erdoor komt (anders is de weg erna leeg)
  const wacht = () => { for (const g of gates) if (s.x < g.x + g.dik + KAMER - 6) return g.x + g.dik + KAMER - 2; return Infinity; };
  function moveEnts(dt, idle) {
    const lx = s.mode === 'vlieg' ? landX() : -1e9;
    let w = 0; const v = Math.max(0, s.vx), glad = Math.min(1, dt * 5);
    if (!idle && s.mode !== 'einde' && s.mode !== 'boor') { const w = wacht(); if (nextBlub < w) nextBlub += MEE * v * dt; if (nextAir < w) nextAir += MEE_LUCHT * v * dt; if (nextSky < w) nextSky += 0.35 * v * dt; }
    const grens = wacht();
    // je valt bijna: het dichtstbijzijnde rennertje loopt je onopvallend tegemoet, zodat je op hem stuitert en niet er net naast
    let bij = null; if (s.mode === 'vlieg' && !s.dive && s.vy < 0 && s.y < 9 && s.hold <= 0) { let b = 4.2; for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.kind === 'gewoon') { const d = Math.abs(lx - e.x); if (d < b) { b = d; bij = e; } } } if (b < 1.2) bij = null; }
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (e.alive) {
        if (e.x < s.x - DESPAWN) { if (e.type === 'hulp') { miss++; if (nextHelper > s.x + 130) nextHelper = Math.max(s.x + SPAWN_AHEAD, nextHelper - 80); ev('weg', { id: e.id, etype: 'hulp' }); } else ev('weg', { id: e.id, etype: e.type }); e.alive = false; }
        else if (e.type !== 'ster' && !idle) {       // voor het schot staan ze uitdagend klaar
          if (e.type === 'blub' || e.type === 'wolk' || (e.type === 'hulp' && !e.fly && e.vx > 0)) { const m = e.type === 'wolk' ? 0.35 : e.type === 'hulp' ? 0.66 : e.fly ? MEE_LUCHT : MEE, want = e.x > grens ? 0 : clamp(v * m * e.mee * (e.wie !== undefined ? 1 + 0.10 * Math.sin(s.t * 1.3 + e.ph) : 1), Math.min(e.run, v * 0.8 + 1), 80); if (e.vx > -1) e.vx += (want - e.vx) * glad; }
          const rust = e.type === 'hulp' && e.x > grens;
          if (e.type === 'hulp' && s.t > 0.5 && e.vx > 0) { const m = Math.max(5, s.vx * 0.6); if (e.vx > m) e.vx = m; }
          if (e.wie !== undefined && !idle) for (let j = 0; j < ents.length; j++) { const q = ents[j]; if (q !== e && q.wie !== undefined && q.alive) { const d = e.x - q.x; if (d > -1.5 && d < 1.5) e.x += (d < 0 || (d === 0 && e.id < q.id) ? -1 : 1) * 2.2 * dt; } }      // niet precies in elkaar lopen
          if (!rust) e.x += e.vx * dt; if (e === bij) e.x += clamp(lx - e.x, -9 * dt, 9 * dt);
          if (e.type === 'hulp' && s.mode === 'vlieg') {
            const ahead = e.x - s.x;
            if (e.fly) { if (ahead > 0 && ahead < 60) e.y += clamp(clamp(s.y + s.vy * 0.08, 2.2, 16) - e.y, -17 * dt, 17 * dt); }
            else if (ahead > -1 && ahead < 55 && s.dive !== 2) { const d = lx - e.x; const m = (res.hulpjes ? 10 : 17) * dt; if (Math.abs(d) < (res.hulpjes ? 16 : 32)) e.x += clamp(d, -m, m); }   // onzichtbare vergeving
          } else if (e.fly && e.type === 'blub') e.y = e.y0 + Math.sin(s.t * 5 + e.ph) * 0.4;
          const g = nearGate(e.x); if (g && e.vx > 0 && g.hp > 0 && e.x < g.x) {       // dichte poort: buiten beeld wachten ze, en zodra je het ziet rennen ze zich te pletter
            const stop = g.x - 3 - e.ph * 2.2; if (e.type === 'blub' && e.kind !== 'gulle' && s.x > g.x - 25 && s.mode !== 'einde') { if (e.x > g.x - 1.1) { e.x = g.x - 1; kill(e, 'muur', 2); } }
            else if (e.x > stop) e.x = Math.max(stop, e.x - e.vx * dt);
          }
        }
      }
      if (e.alive) ents[w++] = e; else free.push(e);
    }
    ents.length = w;
  }
  // bonus in de wortelkamer: twee bogen sterrenstof tussen de platen
  for (const g of gates) g.bonus = false;
  spawn();
  return { s, ents, events, gates, portier, res, stats: st, step, tap, launch, landX, ring, loop, zwaai, addTest: (type, kind, x, y) => add(type, kind, x, y, (type === 'blub' ? BLUBS : HELPER_DEF)[kind], 0) };
}
/** sterrenstof voor de afgelegde afstand (los van Blubs) */
export function distanceCoins(res, st) { return Math.round(res.afstand / 22 * Math.sqrt(st.coinMult) * st.reis); }
