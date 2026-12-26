// physics.js — pure, deterministische simulatie (geen three, geen DOM, geen Math.random/Date).
// Vaste stap STEP. De buitenwereld doet: launch() / tap() / step(), en leest `s`, `ents` en `events`.
import { LAVA, ROOD, BREEK, isWeg } from './stand.js';
import { MUUR, WORM, ZWAM, VERDIEP, VERDIEPEN, kmh, diamanten, diaRijen, diaWeg, ZWAM_HX, HELPERS, ZAKKEN, ZAK_GELD, WAARDE, gebied, GATES, END_SIGN, portierHp, koCoins, gulleCoins, TOUGH_X, TOUGH_T, COIN_K, KOL, RIJEN, HAP, kolommen, gangVan, gangDiepte, gangMeters, schatRij, METER_GROEN, METER_ORANJE, METER_TEMPO, bijBuit, BIJ_TIJD, BIJ_TIK, bijLek, karTijd, karBuit } from './balance.js';
import { REGEL, isUit } from './regel.js';

export const STEP = 1 / 120;
// XK: zoveel meter schuift de wereld voorbij per 1 m/s vaart in de rekenregels. Snelheid op het scherm en op de teller = vx * XK.
// (nagemeten in het voorbeeld: 135-163 op de teller = 3 tot 3,6 schermbreedtes per seconde; met 1,6 zitten wij daar halverwege het spel ook)
export const XK = 1.6;
export const LAUNCH_X = 0, LAUNCH_Y = 2.4, PORTIER_X = 15;
/** hoe lang Snuf onderweg is van de Knalpaddo tot de portier (s) */
export const schotTijd = (v) => (PORTIER_X - 1.4) / v;
// hulpjes-ritten: je ziet aan het figuur zelf wat een tik nu zou doen; elk moment werkt, het ene is beter
const SLINGER = 3.0, ZWAAI = 1.02, DRAAD = 31, KORT = 1.5, HAP_T = 0.75, LOOP = 1.5, SLAK_VOL = 1.25, STEILST = Math.PI / 4;
/** de mijn van de Geldkar: sporen boven elkaar (hoog = het bovenste, elk volgende `stap` lager), lengte van de hellingen, tempo waarin de mijn voorbijschuift (loopt op), en hoeveel puin er per golf ligt */
export const MIJN = { hoog: -6.6, helling: 26, laag: -43, v: 40, vTop: 64, lus: 5.2 };      // de mijnachtbaan: hoogte van de ingang, lengte van een helling, bodem van de grot, vaart, straal van de looping
const KAR_V = 21, KAR_V2 = 17, KAR_G = 56, KAR_DT = 0.095, KAR_BILJET = 2.0;      // Geldkar: afzet, tweede sprong, zwaartekracht, tijd tussen twee biljetten en wat er een extra waard is
const G_UP = 58, G_DOWN = 62, V_TERM = -62, DASH_V = 78, HOLD = 0.11;     // zwaar en direct; nergens zweeftijd
const GELDRIJ = [1, 2, 2, 3, 3];      // verderop hangt het geld in meer rijen boven elkaar (samen evenveel waard)
// nooit zomaar stil: onder VAL kost elke smak je een leven, na de derde krabbelt hij op en sjokt hij verder (VX). Tik = een sprongetje; raak je dan iemand, dan zit je er weer bovenop (RED)
export const REN = { VX: 5.5, VAL: 13, KEER: 3, HOP: 21, HOPV: 9.5, RED: 21, MOE: 1.5, VOLK: 2.6, LAAD: 0.24 };
// hoog in de lucht is de lucht dun: daar trekt de zwaartekracht minder hard aan je op weg omhoog, dus een goede klap brengt je echt ver
export const MAAN_STOF = 2, MAAN_VAL = 4.6, MAAN = 600, PLANEET = 1250, RUIMTE = 150;      // vanaf deze hoogte (m) ben je in de ruimte
// hoe hoger, hoe minder de grond aan je trekt; hoe ver (u, 0..1) hangt af van hoe ver je in het spel bent, zodat de ruimte en de maan pas later komen
const trekkracht = (y, u) => G_UP * (1 - (0.44 + 0.14 * u) * Math.max(0, Math.min(1, (y - 14) / 14)) - 0.24 * u * Math.max(0, Math.min(1, (y - 55) / 95)) - 0.055 * u * Math.max(0, Math.min(1, (y - 260) / 190)));
const valV = (y) => y > 620 ? -52 : y > RUIMTE ? -36 : V_TERM;      // in de ruimte zak je rustiger
// hoe verder in het spel, hoe minder volk op straat en in de lucht: dan heb je je vaart echt nodig
const DUN = [1, 0.86, 0.69, 0.54, 0.42, 0.32], dun = (x) => { let i = 0; while (i < GATES.length && x >= GATES[i].x) i++; const a = i ? GATES[i - 1].x : 0, b = i < GATES.length ? GATES[i].x : a + 6000, u = Math.max(0, Math.min(1, (x - a) / (b - a))); return DUN[i] + (DUN[Math.min(5, i + 1)] - DUN[i]) * u * 0.6; };
// iedereen beweegt ongeveer met jou mee: het verschil in vaart groeit bijna niet meer als jij heel hard gaat
const verschil = (v, m) => { const r = (1 - m) * v; return v < 55 ? r : (1 - m) * (55 + (v - 55) * 0.16); };
const SPAWN_AHEAD = 66, DESPAWN = 14;
const PLAN_VAL = 6.2, valC = (top, T) => (top - 10 * T) / T ** 3;      // zo is hij in precies zoveel tellen beneden
export const NIEUW = new Set(['aster', 'rog', 'sterkwal', 'portaal', 'maanling']);      // wat er boven de oude maan leeft
export const STEEL = 22.6 + ZWAM_HX;      // vanaf hier begint de hoed
const BEK = 0.7, PLAFOND = 18.5, BAL_MAX = 60, BAL_G = 34, VLEES_G = 5.5, VLEES_REM = 2.6, KRUIP = 5, KLEM = 13, KETS = 0.5, PLAK_T = 0.75;      // hap-afstand voor Snuf (m); hoogste punt waar je binnenkomt; de bal: hoogste vaart, zwaartekracht in lege ruimte en in vlees, hoe stroperig vlees is, kruipvaart en hoelang hij die volhoudt, terugkaats op de bodem
const TAU = Math.PI * 2;
const TAP_BUFFER = 0.22, VEER_MAX = 74, veerMax = (st) => VEER_MAX + 62 * (st.superstuit - 0.5);      // Super Bounce tilt het plafond op · hoogste stuiter: ongeveer 47 m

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
  helm:    { hw: 0.70, h: 4.40, run: 7.0, coins: 5, up: -1.5, hard: true }, // stekelhelm: h = de punt van de hoogste stekel; land je erop, dan zit je vast (modus 'prik')
};
export const HELPER_DEF = {
  boembes:   { hw: 1.35, h: 1.9, run: 7 },
  raketslak: { hw: 1.70, h: 1.9, run: 7 },
  worm:      { hw: 2.40, h: 2.0, run: 7 },          // een hoop aarde die over de weg schuift; de worm zit eronder
  kikker:    { hw: 2.00, h: 2.4, run: 6 },
  vuurvogel: { hw: 2.10, h: 2.4, run: 13, air: true },
  pluis:     { hw: 2.00, h: 1.8, run: 11, air: true },
  ei:        { hw: 1.80, h: 1.6, run: 12, air: true },
  hemelpijl: { hw: 1.60, h: 3.4, run: 8 },
  bij:       { hw: 2.20, h: 2.8, run: 12, air: true },
  spin:      { hw: 0.55, h: 30.5, run: 11, air: true },          // hangt hoog; wat je raakt is zijn draad, die tot vlak boven de weg hangt
  kanonkrab: { hw: 1.90, h: 2.0, run: 7 },
  geldkar:   { hw: 1.90, h: 2.0, run: 8 },
  onweer:    { hw: 2.40, h: 2.6, run: 12, air: true },
  egel:      { hw: 2.00, h: 3.2, run: 8 },
  bolkikker: { hw: 2.70, h: 5.5, run: 0 },          // opgeblazen kikker: ontploft en schiet je omhoog, waar je hem ook raakt
  kwal:      { hw: 2.10, h: 1.8, run: 0 },          // zweefkwal: veert je nog hoger dan een wolk
  ballon:    { hw: 1.70, h: 4.4, run: 0 },          // geldballon: vlieg erdoorheen en hij knapt
  astro:     { hw: 2.00, h: 4.2, run: 0 },          // paddenstoelmannetje in een ruimtepak: raak hem en je zweeft hoger
  ufo:       { hw: 3.40, h: 3.8, run: 0 },          // alien in zijn vliegende schotel: een flinke stoot vooruit en omhoog
  aster:     { hw: 3.20, h: 5.6, run: 0 },          // asteroïde vol diamanten: breekt open
  rog:       { hw: 4.00, h: 2.6, run: 0 },          // sterrenrog: slingert je vooruit en omhoog
  sterkwal:  { hw: 2.80, h: 3.4, run: 0 },          // sterrenkwal: de beste trampoline die er is
  portaal:   { hw: 2.60, h: 6.4, run: 0 },          // sterrenpoort: een heel stuk hoger er weer uit
  maanling:  { hw: 2.70, h: 5.0, run: 0 },          // bewoner van de kapotte maan op zijn eigen brokje
  walvis:    { hw: 3.60, h: 3.6, run: 0, air: true },      // wolkenwalvis: zwemt heel hoog; je zakt in zijn spuitgat, pompt hem vol en hij blaast je nog veel hoger
  wolk:      { hw: 2.70, h: 1.5, run: 0 },          // slaapwolk: een trampoline in de lucht
};
// stuiterpaddenstoelen: hoog op een steel. Door de steel vlieg je gewoon heen, alleen van boven op de hoed kaats je. hw = halve hoed, h = bovenkant hoed, vy/vx = afzet, diep = zo ver veert hij in
export const VEREN = [
  { hw: 1.9, h: 6.4, vy: 29, vx: 2.4, diep: 1.3 },
  { hw: 2.5, h: 9.2, vy: 34, vx: 3.4, diep: 1.7 },
  { hw: 3.1, h: 12.4, vy: 39, vx: 4.6, diep: 2.2 },
];
export const VEER_T = 0.22, VEER_VAN = 900, PRIK_ZIT = 1.5;      // duur van het inveren (s) · vanaf deze afstand · zo diep zakt Snuf in de stekels (m)
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// de menigte rent met de vlieger mee: zo blijft een groep lang genoeg in beeld om op te mikken
const MEE = 0.70, MEE_LUCHT = 0.62;
const LANG = [2.0, 1.85, 2.2, 1.8, 2.1];      // zo hoog zijn ze ook echt in beeld (Puntje, Bolle, Slungel, Ukkie, Stoer)
const PAD = 0.95;      // vergevende extra trefbreedte rond Snuf
// hulpjes volgen hun eigen vaste baan en komen NOOIT naar je toe: jij moet ze raken. Daarvoor zijn ze iets breder, en bij een dash nog wat meer.
const WORM_A = 108, WORM_C = 5.2, WORM_D = -10.4, WORM_T = -0.6, WORM_G = 38, WORM_K = 1.16, KIK_G = 74, KIK_VOOR = 0.13, KIK_NA = 0.17;      // graafsnelheid, diepste en hoogste baan · zwaartekracht van de kikker, hoeveel s te vroeg / te laat nog goed is
export const SPIN_OP = 34, SPIN_LAAG = 3.0;      // zo hoog hangt de spin boven het eind van zijn draad · en dat eind boven de weg
const WEB_Y = SPIN_OP + 10.5, WEB_R = 6.0;      // spinnenweb boven de spin: midden en straal waarbinnen je blijft hangen
const HULP_PAD = 0.6, HULP_DASH = 0.45, VLIEG_LAAG = 3.4, VLIEG_HOOG = 6.6, GOLF = 0.5;      // extra breedte (m) · hoogtes van vliegers: binnen een gewone stuiter · uitslag van hun golf
const BEELD = 34, MOE = 0.08;      // pas ruim buiten beeld (m vooruit) kiest een hulpje zijn tempo; daarna ligt het vast en wordt hij alleen heel rustig moe
const tempo = (v) => Math.max(5, Math.min(v * 0.82, v - 9));      // zo loop je een hulpje met ongeveer 13 m/s in: lang genoeg in beeld om te mikken
const EERSTE = 320, ZELDEN = 5.4, NOOD_X = 30;      // zolang je er nog geen hebt: meters tot de volgende kans · hoe ver vooruit de redding klaarstaat (net buiten beeld)

/**
 * cfg: {stats, seed, gates:[{open, gang:Uint32Array}..] (of een getal: deel dat nog dicht is, 0 = open), portier:{n,hp}, boosts:{reserve,raket,voltreffer}, eggChance, ronde (aantal gespeelde rondes; de eerste twee zijn kaal), eerst (figuur dat als eerste langskomt)}
 */
export function createSim(cfg) {
  const st = cfg.stats, R = rng(cfg.seed || 1), R2 = rng((cfg.seed || 1) ^ 0x5bd1e995), R3 = rng((cfg.seed || 1) ^ 0x2f6e2b1), R4 = rng((cfg.seed || 1) ^ 0x71c3a5d), hl = st.helpers || {};
  const events = [], ents = []; let uid = 1;
  // hp = meters die nog dicht zijn (0 = ooit doorbroken), max = dikte; huidNu = wat er deze vlucht van de huid over is
  const gates = GATES.map((g, i) => {
    const q = cfg.gates ? cfg.gates[i] : null, n = kolommen(i), gang = new Uint32Array(n), hoog = {}; let open = false; if (q && q.hoog) for (const k in q.hoog) { hoog[k] = new Uint32Array(n); hoog[k].set(q.hoog[k].subarray(0, n)); }
    if (typeof q === 'number') { gang.set(gangVan(i, 1 - q)); open = q <= 0; } else if (q) { open = !!q.open; if (q.gang) gang.set(q.gang.subarray ? q.gang.subarray(0, n) : q.gang.slice(0, n)); }
    return { ...g, taai: g.taai * REGEL.zwamT, nodig: Math.round(g.nodig * REGEL.zwamV * (1 - 0.05 * (st.tand ? st.tand[i] || 0 : 0))), i, n, gang, gangen: { 0: gang, ...hoog }, vd: 0, basis: 0, open, huidNu: g.huid, max: g.dik, hp: open ? 0 : Math.max(1, g.dik - Math.max(gangMeters(gang), ...Object.values(hoog).map(gangMeters))), seen: false, klaar: false, D: null };
  });
  const portier = { n: cfg.portier ? cfg.portier.n : 0, hp: 0 }; portier.max = portierHp(portier.n); portier.hp = cfg.portier && cfg.portier.hp != null ? cfg.portier.hp : portier.max;
  let boosts = cfg.boosts || {};
  const s = {
    nMaan: cfg.maan | 0, weg: isWeg(cfg.maan | 0), brand: 0, meteoren: [], vuurT: 3,
    mode: 'klaar', x: LAUNCH_X, y: LAUNCH_Y, px: LAUNCH_X, py: LAUNCH_Y, vx: 0, vy: 0, t: 0, modeT: 0, modeMax: 0,
    dives: Math.min(st.maxDives + (boosts.raket ? 2 : 0), st.maxDives + 2), maxDives: st.maxDives, meter: 0,
    dive: 0, diveT: 0, auto: false, diveY: 0, apex: LAUNCH_Y, spin: false, buf: 0,
    combo: 0, turboT: 0, stickT: 0, hopCd: 0, reserve: boosts.reserve ? 1 : 0, gate: -1, grounded: 0, lastHit: '', ended: false, reason: '',
    maxVx: st.maxSpeed, portierDone: false,  hold: 0, holdY: 0, nextVy: 0, chain: 0, perfect: 0, launchV: 0, endT: 0, signed: false, kussens: 0, boeiOp: false, vast: 0, dashT: -9, inHuid: false, druk: false, lading: 0, flits: 0, rolG: 0, tel: 0, wy: 0, karBuf: 0, raak: 0, hoedT: -9, kruip: 0, traag: 0, kol: -1, eetV: 0, eetRest: 0,
  };
  const res = { afstand: 0, blubs: 0, combo: 0, munten: 0, voltreffer: 0, ko: 0, hulpjes: 0, duiken: 0, raakduiken: 0, perfect: 0, eieren: 0, tijd: 0, topsnelheid: 0, hoogte: 0, poorten: 0, gegeten: 0, eetgeld: 0, grond: 0, hulp: {} };
  const ev = (type, o) => { const e = o || {}; e.type = type; if (e.x === undefined) { e.x = s.x; e.y = s.y; } if (s.lok && e.y !== undefined) e.y += s.lok; events.push(e); };

  // ---------- spawner ----------
  let nextBlub = 26, nextHelper = 110 + R() * 60, nextStar = 60 + R() * 40, nextAir = 70 + R() * 20, nextDorp = 24 + R() * 20, nextEgg = R() < ((cfg.eggChance != null ? cfg.eggChance : 0.3) + st.eiKans) ? 350 + R() * 420 : Infinity;
  let miss = 0, first = true, bag = [], mercy = false, lastHelpT = 0;
  const free = [], kaal = cfg.ronde != null && cfg.ronde < 2;      // ronde 1 en 2: alleen het volk en een Gouden Zwam
  let wieZak = [], vlZak = [];      // om de beurt een ander typetje, nooit drie dezelfde op een rij
  const trek = (zak, n) => { if (!zak.length) { for (let i = 0; i < n; i++) zak.push(i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = zak[i]; zak[i] = zak[j]; zak[j] = t; } } return zak.pop(); };
  // vijf lagen lucht boven elkaar, elk met een eigen vulling, tot hoog bij de maan
  const LAAG_HOOG = 5, LAGEN = [[11.5, 7], [19, 7.5], [27, 7.5], [35, 8.5], [44, 9], [56, 10], [70, 11], [85, 13], [102, 15], [121, 17], [142, 14], [160, 16], [180, 18], [202, 20], [226, 22], [252, 25], [282, 28], [314, 32], [350, 34], [388, 36], [428, 40], [472, 44], [520, 46], [570, 18], [598, 30], [634, 34], [674, 38], [718, 40], [764, 42], [812, 44], [862, 46], [914, 48], [968, 50], [1024, 52], [1082, 52], [1140, 50], [1196, 20]], LAAG_WEG = 24, R6 = rng((cfg.seed || 1) ^ 0x33c1d97), RM = rng((cfg.seed || 1) ^ 0x5e1f0a3), nextSky = [70, 95, 80, 105, 88, ...Array(32).fill(0)], R5 = rng((cfg.seed || 1) ^ 0x1d872b4); let nextVeer = Infinity;
  function add(type, kind, x, y, def, run) {
    const e = free.pop() || {};
    e.id = uid++; e.type = type; e.kind = kind; e.x = e.px = x; e.y = e.py = e.y0 = y; e.vx = run; e.hw = def.hw; e.h = def.h; e.fly = !!(def.fly || def.air); e.alive = true; e.ph = R() * 6.283; e.n = 0; e.run = run; e.mee = 1; e.zn = 0; e.wie = undefined; e.rit = false; e.deel = 0; e.rijk = 0; e.vast = false; e.eigen = type === 'hulp'; e.webStuk = false;
    if (s.vx > 45 && s.mode !== 'klaar' && s.mode !== 'boor' && (type === 'blub' || type === 'wolk') && kind !== 'gulle' && x < wacht()) e.vx = Math.max(run, s.vx - verschil(s.vx, type === 'wolk' ? 0.35 : e.fly ? MEE_LUCHT : MEE));      // komt meteen op tempo in beeld
    ents.push(e); return e;
  }
  const nearGate = x => { for (const g of gates) if (x > g.x - 7 && x < g.x + g.dik + 6) return g; return null; };
  let bagZ = 0;
  function helperBag() {
    const thuis = Math.min(4, gebied(s.x)); if (thuis !== bagZ) { bag.length = 0; bagZ = thuis; }      // elk gebied heeft zijn eigen vaste gasten
    if (!bag.length) {
      const w = { boembes: 3, bolkikker: 2, raketslak: 2, worm: 2, kikker: 2, pluis: 2, vuurvogel: 3, gulle: 2, hemelpijl: 2, bij: 2, spin: 2, kanonkrab: 2, geldkar: 2, onweer: 2, egel: 2 }; for (const h of HELPERS) if (h.thuis === thuis && thuis) w[h.id] *= 2.5;
      for (const k in w) if (hl[k] > 0 && !isUit(k) && !(kaal && (k === 'boembes' || k === 'bolkikker'))) for (let i = 0; i < w[k]; i++) bag.push(k);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
    }
    return bag.pop();
  }
  const eigen = (e, wandelt) => { e.eigen = true; if (wandelt) { e.vast = true; e.vx = 3; } return e; };
  function spawnHelper(x) {
    // het figuur van de kennismaking blijft langskomen tot je hem een keer hebt; de allereerste wandelt rustig, vlak na de portier
    const begin = first, k0 = first ? (kaal ? 'gulle' : cfg.eerst || 'boembes') : !kaal && cfg.eerst && !res.hulp[cfg.eerst] ? cfg.eerst : helperBag(); first = false; const k = REGEL.alleen || k0; if (!k || isUit(k)) return;
    if (k === 'gulle') { eigen(add('blub', 'gulle', x, 0, BLUBS.gulle, tempo(s.vx)), begin); return; }
    const d = HELPER_DEF[k];
    if (k === 'bolkikker') { for (const e of ents) if (e.type === 'blub' && e.fly && Math.abs(e.x - x) < 5) e.alive = false; eigen(add('wolk', k, x, 5.0 + R3() * 2.6, d, 3)); return; }
    if (k === 'walvis') { zetWalvis(x, 5 + R3() * 2); return; }
    if (k === 'spin') for (const e of ents) if ((e.type === 'wolk' || (e.type === 'blub' && e.fly)) && Math.abs(e.x - x) < 7) e.alive = false;      // vrij zicht op de spin en zijn draad
    if (!d.air) { for (const e of ents) if (e.type === 'blub' && !e.fly && Math.abs(e.x - x) < 5) e.alive = false; nextBlub = Math.max(nextBlub, x + 5.5); }      // vrije ruimte: je ziet meteen wie bijzonder is
    eigen(add('hulp', k, x, k === 'spin' ? SPIN_LAAG + R3() * 0.8 : d.air ? VLIEG_LAAG + R3() * (VLIEG_HOOG - VLIEG_LAAG) : 0, d, tempo(s.vx)), begin);
  }
  function zetWalvis(x, y) { for (const e of ents) if ((e.type === 'wolk' || (e.type === 'blub' && e.fly) || e.type === 'ster') && Math.abs(e.x - x) < 8 && Math.abs(e.y - y - 1.5) < 6) e.alive = false; const e = add('hulp', 'walvis', x, y, HELPER_DEF.walvis, 4); e.vast = true; return e; }
  /** waar ben je straks als je niets doet? tot je op de terugweg onder Y zakt */
  const open0 = gates.filter((g) => g.open).length, ijl = open0 ? clamp(0.5 * Math.min(1, open0 / 3) + 0.5 * (st.klim || 0), 0, 1) : 0.2 * (st.klim || 0), omhoogG = (y) => trekkracht(y, ijl), leeg = 1 + 0.5 * (1 - ijl);      // leeg: in het begin hangt er minder in de lucht
  const topY = () => { let y = s.y, v = s.vy; for (let i = 0; i < 300 && v > 0; i++) { y += v / 30; v -= omhoogG(y) / 30; } return y; };
  // ga je zo hoog dat je daar iets kunt raken, dan zwemt er soms een wolkenwalvis op je weg terug naar beneden. Hij zwemt zijn eigen baan: soms moet je er zelf nog naartoe duiken
  let walvisX = -1e9, walvisN = 0;
  function zoekWalvis() {
    s.walvisT = topY(); if (!(hl.walvis > 0) || isUit('walvis') || REGEL.hulp <= 0 || kaal || !s.portierDone || s.walvisT < 34 || s.x - walvisX < 700) return;
    if (R3() > (walvisN ? 0.24 : 0.50) + 0.05 * hl.walvis) return; const Y = Math.min(s.walvisT - 7, 27 + R3() * 14); let y = s.y, v = s.vy, x = s.x, i = 0;
    for (; i < 600 && (v > 0 || y > Y + 3.4); i++) { v = Math.max(valV(y), v - (v > 0 ? omhoogG(y) : G_DOWN) / 60); y += v / 60; x += s.vx * 0.985 * XK / 60; } if (x - s.x < 40) return;
    for (const g of gates) if (x < g.x + g.dik && x > g.x - 190) return; walvisX = x; walvisN++; zetWalvis(x - 4 * XK * i / 60 + 1 + R3() * 7, Y);
  }
  const helperAhead = () => { for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.eigen && e.kind !== 'ei' && e.x > s.x && e.x < s.x + 30) return true; } return false; };
  function spawn() {
    const lim = s.x + SPAWN_AHEAD;
    while (nextBlub < lim) {
      const x = nextBlub, g = nearGate(x); if (g) { nextBlub = g.x + g.dik + 8; continue; }
      const z = GATES.reduce((q, g, i) => q + (i < 4 && x >= g.x), 0), r = R();
      // ieder rent voor zich, met een eigen tempo; af en toe eentje met een helm
      if (x > 900 && r < (0.012 + Math.min(z, 3) * 0.012) * REGEL.helm) { add('blub', 'helm', x, 0, BLUBS.helm, BLUBS.helm.run).zn = z; nextBlub += 5 + R() * 2; continue; }
      const e = add('blub', 'gewoon', x, 0, BLUBS.gewoon, BLUBS.gewoon.run * (0.7 + R() * 0.7)); e.zn = z; e.wie = trek(wieZak, 5); e.h = LANG[e.wie]; if (st.goudKans && R2() < st.goudKans) { e.kind = 'gulle'; e.wie = undefined; e.h = BLUBS.gulle.h; e.hw = BLUBS.gulle.hw; } e.mee = 0.66 + R() * 0.54;
      nextBlub += (1.85 + R() * 2.10) / dun(x) / REGEL.volk;
    }
    while (nextAir < lim) {       // ook boven de grond altijd iets te raken
      if (!nearGate(nextAir)) { const d = BLUBS.vlieger, y = 4.2 + R() * 11, m = R() < 0.4 ? 2 : 1; for (let i = 0; i < m; i++) add('blub', 'vlieger', nextAir + i * 2.6, y + i * 0.9, d, d.run).zn = trek(vlZak, 4); }
      nextAir += (24 + R() * 34) / dun(nextAir) * leeg / REGEL.vliegers;
    }
    if (REGEL.lucht > 0) for (let l = 0; l < LAGEN.length; l++) while (nextSky[l] < lim) {
      if (l >= LAAG_HOOG && Math.max(s.y, s.vy > 0 ? s.walvisT || 0 : 0) < LAGEN[l][0] - 14) { nextSky[l] = lim + 1; break; }      // zo hoog hangt er alleen iets als je er ook komt
      if (l >= LAAG_HOOG && LAGEN[l][0] < STEEL + 60) { const g = nearGate(nextSky[l]) || nearGate(nextSky[l] + 26); if (g) { nextSky[l] = g.x + g.dik + 16; continue; } }      // niets in de steel of de hoed van een Reuzenzwam
      if (l >= LAAG_WEG) {      // voorbij de oude maan: alleen als die weg is
        if (!s.weg) { nextSky[l] = lim + 1; break; } const x = nextSky[l], [y0, dy] = LAGEN[l], y = y0 + R6() * dy, q = R6(), k = q < 0.27 ? 'aster' : q < 0.44 ? 'sterkwal' : q < 0.59 ? 'rog' : q < 0.72 ? 'maanling' : q < 0.80 ? 'portaal' : ''; let br = 7;
        if (k === 'portaal' && y0 > 1090) { nextSky[l] = x + 40; continue; }
        if (k) { add('wolk', k, x, y, HELPER_DEF[k], 5); if (k === 'aster' && R6() < 0.45) { add('wolk', 'aster', x + 9, y + 5 - 10 * R6(), HELPER_DEF.aster, 5); br = 16; } }
        else { const n = 9 + Math.floor(R6() * 5); for (let i = 0; i < n; i++) { const e = add('ster', 'ster', x + i * 2.6, y + Math.sin(i / (n - 1) * TAU) * 3, { hw: 0.7, h: 0.7 }, 0); e.deel = 1; e.rijk = 9 + 0.5 * (l - LAAG_WEG); } br = n * 2.6; }
        nextSky[l] += br + (24 + R6() * 36) / REGEL.lucht; continue;
      }
      const x = nextSky[l], [y0, dy] = LAGEN[l], y = y0 + R5() * dy, q = R5(); let br = 6;
      const vlieger = (dx, h) => { add('blub', 'vlieger', x + dx, h, BLUBS.vlieger, BLUBS.vlieger.run).zn = trek(vlZak, 4); }, rij = Math.min(2, GELDRIJ[gebied(x)] || 1), biljet = (dx, h) => { for (let q = 0; q < rij; q++) add('ster', 'ster', x + dx + q * 1.2, h + q * 1.7, { hw: 0.7, h: 0.7 }, 0).deel = 1 / rij; };
      if (l >= LAAG_HOOG) {      // hoe hoger, hoe meer elk biljet waard is; verder is het er stil
        if (y0 >= RUIMTE && q < 0.62) {      // de ruimte: zwevende astronauten en aliens in hun ufo
          if (q < 0.40) { const n = 1 + Math.floor(R5() * 3); for (let i = 0; i < n; i++) add('wolk', 'astro', x + i * 5.5, y + (i % 2) * 4 - 1, HELPER_DEF.astro, 4); br = n * 5.5; } else { add('wolk', 'ufo', x, y, HELPER_DEF.ufo, 6); br = 7; }
        } else if (q < 0.16) { for (let i = 0; i < 3; i++) vlieger(i * 2.8, y + Math.abs(i - 1) * 1.3); br = 9; }
        else { const k = Math.floor(R5() * 3), n = 9 + Math.floor(R5() * 5), zet = (dx, h) => { const e = add('ster', 'ster', x + dx, h, { hw: 0.7, h: 0.7 }, 0); e.deel = 1; e.rijk = 1 + 0.4 * (l - LAAG_HOOG); }; br = n * 2.6; for (let i = 0; i < n; i++) { const u = i / (n - 1); if (k === 2) { zet((i >> 1) * 2.8, y + (i & 1) * 2.4); } else zet(i * 2.6, y + (k ? Math.sin(u * TAU) * 2.6 : Math.sin(u * Math.PI) * 4)); } }
        nextSky[l] += br + (y0 >= RUIMTE ? 10 + R5() * 22 : 24 + R5() * 34) / Math.sqrt(dun(x)) / REGEL.lucht; continue;
      }
      if (!nearGate(x) && !nearGate(x + 20)) {
        if (q < 0.24) add('wolk', 'wolk', x, y, HELPER_DEF.wolk, 4);
        else if (q < 0.33) add('wolk', 'kwal', x, y, HELPER_DEF.kwal, 4);
        else if (q < 0.45) add('wolk', 'ballon', x, y - 1.5, HELPER_DEF.ballon, 4);
        else if (q < 0.76) { const n = 2 + Math.floor(R5() * 2), v = R5() < 0.5; for (let i = 0; i < n; i++) vlieger(i * 2.8, y + (v ? Math.abs(i - (n - 1) / 2) * 1.3 : i * 0.9)); br = n * 2.8; }      // een zwermpje: in een punt of schuin omhoog
        else { const k = Math.floor(R5() * 3), n = 8 + Math.floor(R5() * 4); br = n * 2.3; for (let i = 0; i < n; i++) { const u = i / (n - 1); if (k === 2) biljet((i >> 1) * 2.4, y + (i & 1) * 2.1); else biljet(i * 2.3, y + (k ? Math.sin(u * TAU) * 1.9 : Math.sin(u * Math.PI) * (2 + dy * 0.12))); } if (k === 2) br = n * 1.2; }
      }
      nextSky[l] += br + (30 + R5() * 44) / dun(x) * leeg / REGEL.lucht;
    }
    while (nextHelper < lim) {
      const g = nearGate(nextHelper); if (g) { nextHelper = g.x + g.dik + 20; continue; }
      if (REGEL.hulp <= 0) { nextHelper = Infinity; break; } spawnHelper(nextHelper); nextHelper += !res.hulpjes ? EERSTE * (0.8 + R() * 0.4) / REGEL.hulp : (300 + R() * 180) * (0.77 + s.vx / 150) * ZELDEN * st.helperGap * (kaal ? 0.6 : 1) / REGEL.hulp;
    }
    while (nextStar < lim) {
      if (!nearGate(nextStar) && !nearGate(nextStar + 18)) { const rij = GELDRIJ[gebied(nextStar)] || 1, n = 5 + Math.floor(R() * 4), h = 3 + R() * 10, a = 1 + R() * 2.5; for (let i = 0; i < n; i++) for (let q = 0; q < rij; q++) add('ster', 'ster', nextStar + i * 2.4 + q * 1.2, h + Math.sin(i / (n - 1) * Math.PI) * a + q * 1.7, { hw: 0.7, h: 0.7 }, 0).deel = 1 / rij; }
      nextStar += 90 + R() * 110;
    }
    for (const g of gates) if (!g.bonus && g.x + 8 < lim && s.x < g.x) { g.bonus = true; for (let i = 0; i < 18; i++) add('ster', 'ster', g.x + g.dik + 8 + (i >> 1) * 2.6, (i & 1 ? 12.2 : 8.4) + Math.sin(i * 0.45) * 1.2, { hw: 0.7, h: 0.7 }, 0); gangMunten(g); }
    if (nextEgg < lim) { if (!nearGate(nextEgg)) add('hulp', 'ei', nextEgg, 5.5, HELPER_DEF.ei, tempo(s.vx)); nextEgg = Infinity; }
    // redding: bijna stil en een tijd niets gehad -> een hulpje net buiten beeld, dat daar rustig wandelt. Nog niets geraakt deze vlucht? Dan telkens een nieuwe kans.
    if (s.mode === 'vlieg' && s.vx < 17 && REGEL.hulp > 0 && !isUit('boembes') && !nearGate(s.x + NOOD_X) && !mercy && s.t > 4 && s.t - lastHelpT > 5 && !helperAhead()) {
      mercy = true; if (!res.hulpjes || R() < 0.6) eigen(kaal ? add('blub', 'gulle', s.x + NOOD_X, 0, BLUBS.gulle, 3) : add('hulp', 'boembes', s.x + NOOD_X, 0, HELPER_DEF.boembes, 3), true);
    }
  }

  // ---------- hulpfuncties ----------
  const W = () => WAARDE[gebied(s.x)] * REGEL.geld;      // geld is verderop meer waard
  function coins(n) { const c = Math.max(1, Math.round(n * W() * COIN_K * st.coinMult * (1 + Math.min(s.combo, 25) * 0.04 * st.kas) + R2() * 0.999 - 0.5)); res.munten += c; return c; }
  function munt(n) { const c = Math.round(n * W() * st.coinMult * (1 + Math.min(s.combo, 25) * 0.02)); res.munten += c; return c; }     // vaste buit (Gulle Blub)
  function meter(v) { if (s.dives >= s.maxDives) { s.meter = 0; return; } s.meter += v * st.laad; if (s.meter >= 1) { s.dives++; s.meter = s.dives >= s.maxDives ? 0 : s.meter - 1; ev('lading'); } }
  // hoe verder, hoe taaier de lucht en de Blubs: zo eindigt elke ronde, en voel je elke upgrade
  const tough = () => (kaal ? 0.85 : 1) + s.x * TOUGH_X + Math.max(0, res.tijd - 25) * TOUGH_T;
  function kill(e, how, cm) {
    e.alive = false; res.blubs++; if (how !== 'muur') { s.combo++; if (s.combo > res.combo) res.combo = s.combo; }
    const c = e.kind === 'gulle' ? munt(gulleCoins(Math.max(1, hl.gulle || 0))) : coins(BLUBS[e.kind].coins * 1.5 * (cm || 1));
    if (e.kind === 'gulle') { res.hulpjes++; res.hulp.gulle = (res.hulp.gulle | 0) + 1; miss = 0; lastHelpT = s.t; }
    muurDuw(5); ev('plet', { id: e.id, kind: e.kind, zn: e.zn, wie: e.wie, x: e.x, y: e.y + e.h * 0.5, how, coins: c, combo: s.combo });
  }
  function killRadius(cx, r, how, maxY) { let n = 0; for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'blub' && Math.abs(e.x - cx) < r + e.hw * 0.5 && e.y < maxY) { kill(e, how); n++; } } return n; }
  function setMode(m, max) { s.mode = m; s.modeT = 0; s.modeMax = max || 0; s.hold = 0; s.dive = 0; s.spin = false; s.apex = s.y; }
  function fly(vy) { s.buf = 0; s.rust = 0.2; s.mode = 'vlieg'; s.modeT = 0; s.hold = 0; s.dive = 0; s.vy = vy; s.apex = s.y; }

  /** dashes erbij; een overschot (Dashraket, doorbraak) raak je nooit kwijt */
  function plusDash(n, extra) { s.dives = Math.max(s.dives, Math.min(s.dives + n, s.maxDives + (extra | 0))); }
  // contact: 0,11 s ingedrukt op de plek terwijl de wereld doorscrolt, dan pas omhoog
  // op het hoofd landen: nooit lager dan de schouders, dus Snuf zakt niet meer door iemand heen
  const opHoofd = (e) => clamp(s.y, e.y + e.h * 0.74, e.y + e.h);
  // wie tijdens zo'n klap onder hem terechtkomt, spat ook uit elkaar
  function onderVoet() { for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'blub' && !e.fly && !BLUBS[e.kind].hard && Math.abs(e.x - s.x) < 1.25 && s.y < e.h * 0.9) { kill(e, 'stuiter'); meter(1 / 14); } } }
  function contact(vy, y, h) { s.voet = s.t; s.nextVy = vy; s.hold = h === undefined ? HOLD : h; s.holdY = y; s.y = y; s.vy = 0; s.apex = y; }
  const PERFECT_R = 1.75;      // midden in een groepje van 3+ = perfecte timing
  function diveLand(blub) {
    s.lastHit = 'duik'; const auto = s.auto, spin = s.spin, val = Math.max(0, s.diveY - s.y), drop = Math.min(val, 25);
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
      if (s.vx > st.maxSpeed) g *= 0.3; s.vx = Math.max(s.vx, Math.min(s.vx + g, st.maxSpeed * 1.15)); up = st.bounceVy + 7 + Math.min(n, 5) * 1.6 + drop * 0.22;
      // van hoog op een poppetje: je krijgt je hoogte terug (en met Superstuit steeds meer), dus elke dash kan hoger dan de vorige
      if (!auto) up = Math.min(veerMax(st), Math.max(up, Math.sqrt(2 * G_UP * val * st.superstuit) + 8 + Math.min(n, 4) * 0.8)); meter(0.05 * n + (perfect ? 0.3 : 0)); if (s.turboT > 0 && !auto) s.turboT = Math.min(Math.max(5.5, s.turboVol || 0), s.turboT + 0.8);
    } else { s.chain = 0; if (auto) s.vx *= 1 - 0.05 * st.groundLoss; else s.vx += 0.6; up = st.bounceVy * 0.95 + drop * 0.12; }      // dash op kale grond: geen vaart kwijt
    contact(up, blub && blub.fly ? blub.y : 0, blub && blub.fly ? 0.05 : HOLD);
    if (n) redZet(); else s.hopje = s.hopje && !n; muurDuw(n ? 10 : 0); ev('duikraak', { hoog: n && up > 38 ? (up * up) / (2 * G_UP) : 0, n, perfect, chain: s.chain, kind: blub ? blub.kind : '', auto, spin, r, drop, kracht: clamp(0.55 + drop / 16 + n * 0.07, 0.55, 1.8) });
  }
  function bounceBlub(e) {
    const d = BLUBS[e.kind], turbo = s.turboT > 0;
    if (!turbo) s.vx -= (0.08 + s.vx * 0.004) * (1 + Math.max(0, res.tijd - 150) / 40) * st.blubLoss * (s.stickT > 0 ? 6 : 1);      // op een hoofd: een heel klein tikje vaart
    contact(st.bounceVy + d.up + clamp(-s.vy - 24, 0, 40) * 0.12, d.hard ? Math.max(s.y, 1.6) : opHoofd(e), 0.05); s.lastHit = 'blub';
    if (d.hard && !turbo) { redZet(); s.vx -= s.vx * 0.05 * st.blubLoss * st.helm; s.chain = 0; e.vx += 3; s.combo++; if (s.combo > res.combo) res.combo = s.combo; ev('tok', { id: e.id, x: e.x, y: e.y + e.h }); return; }
    kill(e, 'stuiter'); meter(1 / 6); for (let i = 0; i < ents.length; i++) { const q = ents[i]; if (q.alive && q !== e && q.type === 'blub' && q.kind === 'gewoon' && Math.abs(q.x - e.x) < 1.5 && Math.abs(q.y - e.y) < 1) { kill(q, 'stuiter'); meter(1 / 14); } }      // de buurman spat mee
    if (e.kind === 'plak' && !turbo) { s.stickT = 4.5; ev('plak'); }
    redZet(); ev('stuiter', { kind: e.kind, combo: s.combo });
  }
  function renStart() { setMode('ren'); s.y = 0; s.vy = 0; s.hopje = false; s.val = 0; if (s.stickT > 0) { s.stickT = 0; ev('los'); } s.combo = 0; s.meter = Math.max(0, s.meter); ev('ren'); }
  /** iemand geraakt terwijl je bijna stil stond: een kleine zet, genoeg om er weer bovenop te komen */
  function redZet() { s.val = 0; if (s.vx < REN.RED) { const g = !!s.hopje; if (g) { const m = s.moeh = (s.moeh || 0) + 1; s.vx = Math.max(s.vx, REN.RED - REN.MOE * Math.min(4, m - 1)); muurDuw(Math.max(4, 16 - 3 * m)); ev('gered', { n: m }); } else if (s.vx < 12) s.vx += 0.8; } s.hopje = false; }
  function hitGround() {
    const zacht = s.kussens < st.kussen && s.turboT <= 0, turbo = s.turboT > 0 || zacht, imp = Math.min(-s.vy, 60); if (zacht) { s.kussens++; ev('kussen'); } s.y = 0; res.grond++;
    s.grondV = s.vx;
    if (!turbo) { const k = st.groundLoss * (kaal ? 0.55 : 1); s.vx -= (1.6 + s.vx * 0.095) * k * (0.6 + 0.4 * tough()) * (1 + Math.max(0, res.tijd - 75) / 60) + (s.vx < 8 ? 2 : 0) + Math.max(0, s.vx - st.maxSpeed) * 0.35; if (s.combo >= 5) ev('comboweg', { combo: s.combo }); s.combo = 0; s.chain = 0; }
    if (!turbo && !REGEL.god) { if (s.vx < REN.VAL) { s.val = (s.val || 0) + 1; s.vx = Math.max(s.vx, 6.5); } if (s.hopje || s.val >= REN.KEER) { s.lastHit = 'grond'; ev('grond', { imp: Math.min(imp, 14), turbo }); renStart(); return; } }
    contact(turbo ? st.bounceVy : Math.max(11, st.bounceVy * 0.42 + imp * 0.2) * clamp(s.vx / 12, 0.45, 1), 0); s.lastHit = 'grond';
    ev('grond', { imp, turbo });
  }
  // ---------- stuiterpaddenstoel ----------
  const veerVrij = (x) => !nearGate(x - 6) && !nearGate(x) && !nearGate(x + 14), veerMaat = (z) => { const q = R3(); return q < 0.42 - z * 0.1 ? 0 : q < 0.82 - z * 0.12 ? 1 : 2; };
  function zetVeer(x, maat, rest) { const e = add('veer', 'veer' + maat, x, 0, VEREN[maat], 0); e.maat = maat; e.n = rest; return e; }
  function veerLand(e) {      // hij veert diep in (modus 'veer') en kaatst je daarna weg
    const d = VEREN[e.maat], dash = s.dive === 2, val = Math.max(0, (dash ? s.diveY : s.apex) - e.h);
    let up = d.vy + st.veer; if (dash) up = Math.max(up + 9, Math.sqrt(2 * G_UP * val * st.superstuit) + 8 + 3 * e.maat);
    if (s.stickT > 0) { s.stickT = 0; ev('los'); } if (dash) res.raakduiken++;
    s.combo++; if (s.combo > res.combo) res.combo = s.combo; meter(0.12);
    setMode('veer', VEER_T); s.auto = false; s.veer = e; s.veerDash = dash; s.nextVy = Math.min(VEER_MAX, up); s.y = Math.min(s.y, e.h); s.vy = 0; s.lastHit = 'veer';
    ev('veer', { id: e.id, x: e.x, y: e.h, maat: e.maat, dash });
  }
  function veerWeg() {
    const e = s.veer, d = VEREN[e.maat], vx0 = s.vx; s.veer = null; s.y = e.h; s.vx += (d.vx + st.veerV + (s.veerDash ? 2 : 0)) / (0.75 + 0.25 * tough()); fly(s.nextVy);
    // reeksje: de volgende staat precies waar je neerkomt als je niets doet
    if (e.n > 0) { const m = R3() < 0.6 ? 1 : 2, top = VEREN[m].h; let x = s.x, y = s.y, vx = s.vx, vy = s.vy; for (let t = 0; t < 4 && (vy > 0 || y > top); t += 1 / 60) { vy = Math.max(V_TERM, vy - (vy > 0 ? omhoogG(y) : G_DOWN) / 60); y += vy / 60; x += vx / 60; }
      if (veerVrij(x) && x > s.x + 12) { for (const q of ents) if (q.type === 'veer' && Math.abs(q.x - x) < 7 && q !== e) q.alive = false; zetVeer(x, m, e.n - 1); if (nextVeer < x + 45) nextVeer = x + 45; } }
    e.n = 0; ev('veerweg', { id: e.id, x: e.x, y: e.h, maat: e.maat, dash: s.veerDash, hoog: s.vy * s.vy / (2 * G_UP), dv: s.vx - vx0 });
  }
  // ---------- stekelhelm: je blijft op de stekels steken en tolt mee ----------
  function prikVast(e) {
    const T = st.prikT, combo = s.combo; if (s.stickT > 0) { s.stickT = 0; ev('los'); }
    s.combo = 0; s.chain = 0; setMode('prik', T); s.auto = false; s.prik = e; s.pv0 = s.pv = s.vx; s.prikY = s.y = Math.min(s.y, e.h); s.vy = 0; s.lastHit = 'helm'; e.vx = s.vx; ev('prik', { id: e.id, x: e.x, y: e.h, T, combo });
  }
  function prikLos() {
    const e = s.prik; s.prik = null; s.vx = s.pv; s.y = e.h; if (e.alive) kill(e, 'los'); fly(st.bounceVy + 1); ev('priklos', { x: s.x, y: e.h, verlies: s.pv0 - s.pv });
  }
  function useHelper(e) {
    e.alive = false; miss = 0; lastHelpT = s.t; const l = Math.max(1, hl[e.kind] || 0);
    if (e.kind === 'ei') { res.eieren++; ev('ei', { id: e.id, x: e.x, y: e.y }); return; }
    res.hulpjes++; res.hulp[e.kind] = (res.hulp[e.kind] | 0) + 1; s.combo++; s.vx += (st.oog - 1) * 10;      // Lange Teugel
    if (s.stickT > 0) { s.stickT = 0; ev('los'); }
    ev('hulp', { id: e.id, kind: e.kind, x: e.x, y: e.y });
    if (e.kind === 'boembes') { const p = 1 + 0.18 * (l - 1) + st.band; killRadius(e.x, 9.5, 'knal', 99); fly((47 + 3 * p) * (1 + 0.03 * (l - 1))); s.vx += 8 * p * REGEL.band * (1 + st.maxSpeed / 160); s.y = Math.max(s.y, 1.2); }
    else if (e.kind === 'hemelpijl') { setMode('pijl', 99); s.level = l; s.knal = 0; s.wijzer = 0.42; s.sinds = 0; s.vx = Math.max(s.vx, 26) + 3; s.vy = 34; plusDash(1); }
    else if (e.kind === 'vuurvogel') {      // je springt meteen op zijn rug. 0: hij klimt · 2: vrije val; vasthouden = vleugels open en omhoog, loslaten = weer vallen en vaart maken · dan gooit hij je eraf
      setMode('vogel', 0.95); s.level = l; s.vf = 0; s.raak = 0; s.tref = 0; s.kracht = 0; s.open = false; s.y = Math.max(s.y, 3); s.vx = Math.max(s.vx, 30) + 2; s.vy = 14; s.vbx = 0; s.vby = s.y;
    }
    else if (e.kind === 'geldkar') { setMode('kar', karTijd(l) * st.oog); s.level = l; s.raak = 0; s.karG = 0; s.karS = 0; s.karBuf = 0; s.bewaar = s.vx = s.pv = Math.max(s.vx, 20); s.maxVx = Math.max(s.maxVx, s.bewaar); s.vy = Math.min(s.vy, 0); s.mijn = mijnPlan(); if (s.mijn) s.modeMax = 1.6; s.karN = karBaan(); if (s.mijn) s.modeMax = 99; }
    else if (e.kind === 'spin') {      // je grijpt de draad waar je hem raakt en zwaait meteen door; de spin blijft waar hij hing
      setMode('spin', 9); s.level = l; s.px0 = e.x; s.py0 = e.y + SPIN_OP; s.draad = clamp(s.py0 - s.y, DRAAD * 0.8, DRAAD); s.fase = Math.PI / 2; s.haal = DRAAD / (1.9 * (1 + 0.10 * (l - 1)) * st.oog); s.gx = s.x; s.gy = s.y; s.pv = s.vx = Math.max(s.vx, 26); s.vy = 0;
    }
    else if (e.kind === 'kanonkrab') { setMode('kanon', LOOP * 2.35); s.level = l; s.vx = Math.max(s.vx, 26); s.vy = 0; }
    else if (e.kind === 'walvis') { setMode('walvis', 1.7); s.level = l; s.pomp = 0; s.bewaar = s.vx = s.pv = Math.max(s.vx, 24); s.maxVx = Math.max(s.maxVx, s.bewaar); s.vy = 0; s.wdx = e.x - s.x; s.wdy = e.y + 4.3 - s.y; s.wdoel = e.y + 4.3; walvisX = s.x; }
    else if (e.kind === 'bij') { setMode('bij', BIJ_TIJD(l)); s.level = l; s.vx = Math.max(s.vx, 28) + 3; s.hits = 0; s.vy = 6; s.grip = 0.8; s.tempo = 3.5; }
    else if (e.kind === 'onweer' || e.kind === 'egel') { const O = e.kind === 'onweer'; setMode(e.kind, (O ? 5.2 : 4.0 + 0.3 * l) * st.oog); s.level = l; s.bewaar = s.vx = s.pv = Math.max(s.vx, 20); s.maxVx = Math.max(s.maxVx, s.bewaar); s.raak = 0; s.ritG = 0; s.lading = 0.4; s.flits = 5 + Math.round(l); s.vy = O ? 8 : 0; s.rolG = 0; if (!O) s.y = 0; }
    else if (e.kind === 'pluis') { s.turboT = s.turboVol = (3 + 0.6 * l) * st.oog; s.vx += (10 + 3 * (l - 1)) * (1 + st.band) * REGEL.band; s.hold = 0; if (s.dive || s.vy < 14) { s.dive = 0; s.vy = 22; } }
    else if (e.kind === 'raketslak') { setMode('slak', REGEL.lont); s.level = l; s.vx = Math.max(s.vx, 30) + 3; s.vy = 0; }
    else if (e.kind === 'worm') { setMode('worm', (5.2 + 0.7 * l) * st.oog); s.level = l; s.bewaar = Math.max(s.vx, 32) + 4; s.vx = s.pv = s.bewaar;      // hij graaft net zo hard als jij vloog
      s.maxVx = Math.max(s.maxVx, s.bewaar); s.vy = -8; s.gr = -1; s.op = false; s.duik = 0; s.sprongen = 0; s.raak = 0; s.wormG = 0; s.rotsen = []; s.diam = []; s.edel = 0; s.wormN = wormBaan(); }
    else if (e.kind === 'kikker') { setMode('kikker', 99); s.level = l; s.vx = Math.max(s.vx, 28) + 2; s.vy = 0; s.hop = 0; s.goed = 0; s.hurk = 0.20; s.sOk = false; s.sFout = false; }
  }
  // ---------- ritten: de uitkomst volgt vloeiend uit wat je ziet ----------
  const hoogte = () => 1 + 0.03 * ((s.level || 1) - 1);                                   // een beter hulpje gooit je ook hoger weg
  const kracht = () => (1 + 0.18 * ((s.level || 1) - 1) + st.band) * REGEL.band;
  const veer = (t) => Math.min(1, t / Math.min(SLAK_VOL + 0.4, REGEL.lont * 0.88));                                        // raketslak: hoe ver hij in elkaar zit
  const slakHoek = (t) => 0.04 + 0.56 * veer(t);                                        // ... en hoe ver zijn neus omhoog wijst
  const loop = (t) => 0.78 - 0.66 * Math.cos(t * 6.2832 / LOOP);                        // kanonkrab: hoek van de loop (7 tot 83 graden)
  // slingerspin: hij haalt de draad in. Hoe korter de draad, hoe sneller je zwaait en hoe harder je wegschiet, maar aan het eind wachten zijn kaken
  const SV = (8.4 * 1.18 / 1.8) / (DRAAD * ZWAAI / SLINGER);      // vaart omgerekend naar de oude korte draad, zodat de sprong even sterk blijft
  const TEMPO = 6.2832 / SLINGER, zwaai = () => -ZWAAI * Math.cos(s.fase), zwaaiV = () => ZWAAI * TEMPO * Math.sin(s.fase) * DRAAD, haalK = () => clamp((DRAAD - s.draad) / (DRAAD - KORT), 0, 1);
  /** 0..1: hoe goed een tik op dit moment uitpakt (voor de animatie, het geluid en de testspelers) */
  function kans() {
    const t = s.modeT;
    if (s.mode === 'walvis') return s.pomp; if (s.mode === 'slak') return veer(t); if (s.mode === 'kikker') return !s.sOk && !s.sFout && (s.hurk > 0 || (s.vy < 0 && s.y < -s.vy * KIK_VOOR)) ? 1 : 0;
    if (s.mode === 'pijl') return s.sinds < 0.24 ? 0 : [0, 0.6, 1][meter3()];
    if (s.mode === 'kanon') return clamp(1 - Math.abs(loop(t) - STEILST) / 0.72, 0, 1);
    if (s.mode === 'spin') { const a = zwaai(t), v = zwaaiV(t) * SV; return v > 0 && a > 0 ? clamp(v * Math.sin(2 * a) / 25.5, 0, 1) : 0; }
    return 0;
  }
  /** te lang gewacht: zijn schelp houdt het niet meer en ontploft onder je. Je vliegt eraf, zonder zijn snelheid */
  function slakBoem() {
    s.y = Math.max(s.y, 1.2); killRadius(s.x, 5, 'knal', 4); fly(27); s.spin = false; s.auto = false; ev('slakboem');
  }
  // en midden in de lucht knalt hij uit elkaar: je raakt niets kwijt en vliegt gewoon door
  function raketKnal() {      // de brandstof is op: jij springt eraf, de lege raket suist door en slaat verderop in
    const q = s.rq; raketVrij('raketslak'); s.vx += 1 + 2 * q; fly(17 + 8 * q); s.spin = true; ev('raketlos', { q });
  }
  /** jij springt eraf en de lege raket gaat er zonder stuur vandoor, elke keer anders: rechtdoor, tollen, kringels, omhoog, terug, omlaag of slingerend. b = [draai of slinger, eigen vaart, koers] */
  function raketVrij(k) {
    const h0 = Math.atan2(s.vy, 26 + s.vx * 0.45), kant = R3() < 0.5 ? 1 : -1, n = Math.floor(R3() * 7); s.vrijN = n === s.vrijN ? (n + 1 + Math.floor(R3() * 6)) % 7 : n;      // nooit twee keer hetzelfde achter elkaar
    const b = [[0, 40, -0.35], [17 * kant, 7, null], [7.5 * kant, 38, null], [0.25, 46, 1.35], [0.35, 30, 2.75], [0.2, 34, -0.9], [1.1, 34, 0.35]][s.vrijN]; s.vrij = { k, soort: s.vrijN, b, x: s.x, y: s.y + 0.5, vm: s.vx, h: h0, op: [0, 6, 4, 0, 5, 0, 2][s.vrijN], t: 0, duur: 1.3 + R3() * 0.7 }; ev('raketweg', { soort: s.vrijN, k });
  }
  function vrijeRaket(dt) {
    const r = s.vrij, u = r.t += dt, [w, v, doel] = r.b, k = r.k; if (doel !== null) r.h += (doel + (w ? w * Math.sin(u * 13) : 0) - r.h) * Math.min(1, dt * 7); else r.h += w * dt;      // hij hangt aan jouw vaart, en daarbovenop gaat hij zijn eigen gang
    r.vm += (r.soort === 4 ? -10 : 0) * dt; r.x += (r.vm * XK + v * Math.cos(r.h)) * dt; r.y += (v * Math.sin(r.h) + r.op) * dt; let muur = false; for (const g of gates) if (r.x > g.x - 2 && s.x < g.x && r.y < 60) muur = true;
    if (r.y <= 0.4 || muur || r.t > r.duur) { r.y = Math.max(0.4, r.y); s.vrij = null; const n = killRadius(r.x, 9, 'knal', 6); ev('raketinslag', { x: r.x, y: r.y, n, laag: r.y < 6 }); }
  }
  function slakJump(tapped) {
    // los! De raket schiet weg met Snuf erop en trekt een boog: hoe langer opgeladen, hoe harder, hoger en verder
    const q = tapped ? veer(s.modeT) : 0.5, l = s.level, a = slakHoek(s.modeT); s.vx += (2 + 14 * q * q) * kracht(); s.y = Math.max(s.y, 1.2); setMode('raket', (0.55 + 0.80 * q) * (1 + 0.28 * (l - 1))); s.level = l; s.rq = q; s.vy = s.rv = (13 + 23 * q) * (1 + 0.07 * (l - 1)); s.auto = false;
    ev('slaksprong', { q, tapped, a });
  }
  // vuurpijl met een metertje: 2 = groen, 1 = oranje, 0 = rood
  const meter3 = () => { const f = s.wijzer - Math.floor(s.wijzer), d = Math.min(f, 1 - f); return d < METER_GROEN ? 2 : d < METER_ORANJE ? 1 : 0; };
  function pijlLos() { raketVrij('hemelpijl'); fly(22); s.vx += 3 * kracht(); ev('pijllos', { n: s.knal }); }
  function pijlTik() {
    if (s.knal >= 3 || s.sinds < 0.22) return; const q = meter3();
    if (!q) { const vx = s.vx, vy = s.vy; fly(clamp(vy, 12, 24)); s.vx = vx; ev('pijlboem', { x: s.x, y: s.y }); return; }      // rood: hij ontploft, jij vliegt met dezelfde vaart verder
    s.knal++; s.sinds = 0; s.vy = (q > 1 ? 52 : 30) * (1 + 0.16 * (s.level - 1)); s.vx += (q > 1 ? 10 : 5) * kracht() * (1 + 0.14 * (s.level - 1)); ev('pijlknal', { q, n: s.knal });
  }
  function walvisSpuit() { const p = s.pomp, l = s.level; s.vx = s.bewaar + (5 + 8 * p) * kracht(); s.y += 0.6; fly((50 + 18 * p + 3 * (l - 1)) * Math.min(1.25, 1 + st.band * 0.5)); plusDash(1); s.lastHit = 'wolk'; s.walvisT = topY(); s.wchk = true; ev('walvisspuit', { p, hoog: s.walvisT }); }
  /** één stapje op de vuurvogel. open = vleugels gespreid: hij veert op met de vaart van zijn duik en klimt daarna rustig door; dicht = vrije val */
  const vogelTik = (o, dt) => {
    if (o.open) { o.vy += (9 + o.kracht * 0.62 - o.vy) * Math.min(1, dt * 6.5); o.kracht = Math.max(0, o.kracht - o.kracht * 1.1 * dt); }
    else { o.vy = Math.max(-60, o.vy - 84 * dt); if (o.vy < 0) { o.kracht = Math.min(48, Math.max(o.kracht, -o.vy)); o.vx += 6.5 * -o.vy / 60 * kracht() * dt; } }
    o.y += o.vy * dt; if (o.y > 52) { o.y = 52; if (o.vy > 0) o.vy = 0; }
  };
  /** het geld ligt langs een voorgespeelde vlucht: duiken tot vlak boven de weg, optrekken, weer duiken */
  function vogelBaan() { const o = { y: s.y, vy: s.vy, vx: s.vx, open: false, kracht: 0 }; let x = s.x, n = 0, T = 0, laag = 8, hoog = 24; for (let t = 0; t < s.modeMax - 0.2; t += STEP) { if (!o.open && o.y < laag + Math.max(0, -o.vy) * 0.10) { o.open = true; hoog = 20 + R3() * 10; } else if (o.open && o.y > hoog) { o.open = false; laag = 5 + R3() * 6; } vogelTik(o, STEP); x += o.vx * STEP * XK; if (nearGate(x + 42)) break; if ((T += STEP) > 0.085 && t > 0.3) { T = 0; add('ster', 'ster', x, Math.max(0.6, o.y - 0.2), { hw: 0.7, h: 0.7 }, 0).rit = true; n++; } } return Math.max(1, n); }
  const baanWeg = () => { for (const e of ents) if (e.type === 'zaad' || (e.type === 'ster' && e.rit)) e.alive = false; };
  function vogelLos() { const q = clamp(s.raak / (s.vogelN * 0.7), 0, 1); baanWeg(); fly((25 + 15 * q) * hoogte()); s.vx += (9 + 14 * q) * kracht(); plusDash((q > 0.75 ? 2 : q > 0.3 ? 1 : 0)); ev('vogelweg', { q, n: s.raak }); }
  function vogelStap(dt) {
    for (const g of gates) if (s.x < g.x && s.x > g.x - 42 && s.y < STEEL + 40) { s.vogelN ||= 1; vogelLos(); return; }
    if (s.vf === 0) { s.vy += (31 - s.vy) * Math.min(1, 6 * dt); s.y = Math.min(48, s.y + s.vy * dt); if (s.modeT >= s.modeMax) { const l = s.level; setMode('vogel', (5.4 + 0.6 * l) * st.oog); s.level = l; s.vf = 2; s.vogelN = vogelBaan(); ev('vogelval'); } return; }
    for (const e of ents) if (e.x > s.x + 26 && ((e.type === 'wolk') || (e.type === 'blub' && e.fly) || (e.type === 'hulp' && e.y > 3 && !e.mijn)) && e.y < 26) e.alive = false;      // vrije baan
    const open = !!s.druk; if (open !== s.open) { s.open = open; ev(open ? 'vogelopen' : 'vogeldicht'); } vogelTik(s, dt);
    if (s.y < 2.6) { s.y = 2.6; if (s.vy < -20) { s.vx = Math.max(20, s.vx * 0.90); s.kracht = 14; ev('vogelgrond'); } s.vy = Math.max(s.vy, 15); }      // te laat opgetrokken: hij schampt de weg en dat kost vaart
    if (s.modeT >= s.modeMax) vogelLos();
  }
  // ---------- Geldkar: een lint van biljetten, laag over de weg en in bogen die precies een sprong (of dubbele sprong) volgen ----------
  function karBaan() {
    const eind = s.modeMax - 0.3; let T = 0.42, n = 0; const leg = (t, y) => { const x = s.x + s.pv * t * XK; if (t < eind && !nearGate(x)) { add('ster', 'ster', x, y + 1.3, { hw: 0.7, h: 0.7 }, 0).rit = true; n++; } };
    const top = 0.36, y1 = KAR_V * top - KAR_G / 2 * top * top;      // hier komt de tweede sprong
    for (let i = 0; T < eind; i++) {
      if (i % 2 === 0) { for (let k = 0; k < 4; k++) leg(T + k * KAR_DT, 0); T += 4 * KAR_DT; continue; }
      const dub = i % 4 === 3, L = dub ? top + (KAR_V2 + Math.sqrt(KAR_V2 * KAR_V2 + 2 * KAR_G * y1)) / KAR_G : 2 * KAR_V / KAR_G;
      for (let t = KAR_DT; t < L; t += KAR_DT) { const u = t - top; leg(T + t, dub && u > 0 ? y1 + KAR_V2 * u - KAR_G / 2 * u * u : KAR_V * t - KAR_G / 2 * t * t); } T += L + 0.05;
    }
    return Math.max(1, n);
  }
  /** meer vaart tijdens een rit: het geld dat klaarligt schuift mee, zodat je sprongen blijven kloppen */
  function ritVaart(dv) { const v = s.pv + dv, k = v / s.pv; s.pv = s.vx = v; s.bewaar = Math.max(s.bewaar || 0, v); if (s.mode === 'worm') { s.pv /= k; wormRek(k); } if (s.mode === 'kar') for (const e of ents) if (e.type === 'ster' && e.rit && e.x > s.x) e.x = e.px = s.x + (e.x - s.x) * k; }
  /** de worm gaat harder of zachter */
  function wormRek(k) { s.pv = s.vx = s.pv * k; }
  /** alles onder de grond graaft mee: het komt rustig op je af in plaats van op volle vaart */
  function wormMee(dt) { const d = Math.max(0, s.vx * XK - WORM.REL) * dt; for (const e of ents) if (e.type === 'ster' && e.rit) { e.x += d; e.px = e.x; } for (const l of [s.diam, s.rotsen]) for (const e of l) { e.x += d; e.ph = (e.ph || 0) - 2.4 * dt; } }
  /** een bom onder je kar, egel of worm: hij gaat gewoon af en blaast je vooruit */
  function ritBom(e, rit = true) { e.alive = false; res.hulpjes++; res.hulp.boembes = (res.hulp.boembes | 0) + 1; miss = 0; lastHelpT = s.t; s.raak += killRadius(e.x, 9.5, 'knal', 99); if (rit) ritVaart(9 * kracht()); if (s.mode === 'kar' || s.mode === 'egel') { s.vy = Math.max(s.vy, 26); s.y = Math.max(s.y, 0.05); if (s.mode === 'kar') s.karS = 1; } coins(8); ev('ritbom', { id: e.id, x: e.x, y: 0 }); }
  // ---------- de mijn: na een stukje weg duikt de kar de grond in, een achtbaan door een grote grot ----------
  // Bergop en bergaf met echte vaart, kloven zonder rails en puin om overheen te springen (nog een tik = dubbele sprong), en een looping. Boven elke sprong hangt een zak geld.
  const mijnY = (m, u) => { const K = m.K; if (u <= K[0][0]) return K[0][1]; let i = 1; while (i < K.length - 1 && K[i][0] < u) i++; const [a, y0] = K[i - 1], [b, y1] = K[i], q = clamp((u - a) / (b - a), 0, 1); return y0 + (y1 - y0) * q * q * (3 - 2 * q); };
  function mijnPlan() {      // is er weinig ruimte tot de volgende Reuzenzwam, dan is de baan korter; past het echt niet, dan blijft de kar gewoon op de weg
    const x0 = s.x + s.pv * 1.6 * XK, H = MIJN.helling; let ruim = 1e9; for (const g of gates) if (g.x + g.dik > s.x) ruim = Math.min(ruim, g.x - 40 - x0); const tijd = ruim / (s.pv * XK * 1.25);
    let P = ['kloof', 'puin', 'lus', 'dubbel', 'berg', 'kloof', 'puin']; { const p = ['puin', 'lus', 'berg', 'dubbel', 'kloof']; for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(R4() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } P = ['kloof', ...p]; } while (P.length > 3 && tijd < 4.2 + 1.45 * P.length) P.pop(); if (tijd < 4.2 + 1.45 * P.length) return null;
    const K = [[0, 0], [H, MIJN.hoog]], st = [], gat = [], puin = [], lus = [], geld = []; let u = H, y = MIJN.hoog; const plat = (d) => { u += d; K.push([u, y]); }, naar = (d, h) => { u += d; y = h; K.push([u, y]); }, rij = (a, b, h = 1.7) => geld.push({ a, b, h });
    plat(9); naar(36, -24); rij(u - 32, u - 4); plat(12);
    P.forEach((p, i) => {
      if (p === 'kloof' || p === 'dubbel') { const D = p === 'dubbel', w = D ? 27 + R4() * 3 : 15 + R4() * 4; plat(10); gat.push([u, u + w]); st.push({ u: u + w * 0.5, y: y + (D ? 6.8 : 5.0), pak: 0, a: u, b: u + w, dub: D }); plat(w); plat(17); rij(u - 12, u - 2); }
      else if (p === 'puin') { plat(15); puin.push({ u, y, raak: 0 }); st.push({ u, y: y + 5.6, pak: 0, a: u - 4, b: u + 3 }); plat(17); }
      else if (p === 'lus') { plat(11); lus.push({ u, y, af: 0 }); K.push([u + 6, y]); u += 6; plat(12); }
      else { const h = y; rij(u + 3, u + 47); naar(25, Math.min(-11, h + 12)); naar(25, h - 3); plat(8); }
      const z = clamp(y + (R4() < 0.5 ? 1 : -1) * (7 + R4() * 7), -33, -13); if (i < P.length - 1) { rij(u + 4, u + 22); naar(26 + Math.abs(z - y) * 0.5, z); }
    });
    naar(Math.max(30, Math.abs(y - MIJN.hoog) * 1.6), MIJN.hoog); plat(8); const eind = u; K.push([u + H, 0]); const m = { x0, u: -1e3, ux: -1e3, fase: 0, v: 0, vy: 0, los: 0, sprong: 0, K, st, gat, puin, lus, eind, goed: 0, raak: 0, hoek: 0, rond: null, geld: [] };
    for (const g of geld) for (let q = g.a; q <= g.b; q += 3.1) m.geld.push({ u: q, y: mijnY(m, q) + g.h, pak: 0 }); for (const g of st) for (const k of [-1, 1]) m.geld.push({ u: g.u + k * 4.4, y: g.y - 1.1, pak: 0 }); m.geld.sort((p, q) => p.u - q.u); return m;
  }
  function mijnSprong() {
    const m = s.mijn; if (!m || !m.fase || m.rond || m.u < 14 || m.u > m.eind - 2) return; for (const l of m.lus) if (!l.af && l.u > m.u && l.u - m.u < 9) return;      // vlak voor de looping blijf je op de rails
    if (m.sprong >= 2) { s.karBuf = 0.14; return; } const h = m.los ? 0 : (mijnY(m, m.u + 0.5) - mijnY(m, m.u - 0.5)) * m.v; m.vy = m.sprong ? KAR_V2 : KAR_V + 0.4 * h; m.sprong++; m.los = 1; ev('mijnhop', { n: m.sprong });
  }
  function mijnStap(dt) {
    const m = s.mijn, y0 = s.y, crash = (op, k) => { m.raak++; s.pv = Math.max(16, s.pv * 0.93); s.vx = s.bewaar = s.pv; m.v = Math.max(28, m.v * k); m.vy = op; m.los = 1; m.sprong = 2; ev('mijnpuin', { i: m.raak, y: s.y }); }; s.vx = s.pv; s.karBuf -= dt;
    for (const g of m.geld) if (!g.pak && Math.abs(g.u - m.ux) < 1.7 && Math.abs(g.y - s.y - 1.5) < 2.5 + 0.2 * st.magneet) { g.pak = 1; const c = coins(5 * karBuit(s.level)); s.karG += c; s.raak++; ev('mijngeld', { u: g.u }); }
    if (m.rond) { const l = m.rond, r = MIJN.lus; m.v += (50 - m.v) * Math.min(1, dt * 3); l.p += m.v * dt / (6.2832 * r); if (l.p >= 1) { m.rond = null; m.u = m.ux = l.u + 6; m.hoek = 0; s.y = l.y; ev('mijnland', {}); } else { const f = l.p * 6.2832; m.ux = l.u + r * Math.sin(f) + 6 * l.p; s.y = l.y + r * (1 - Math.cos(f)); m.hoek = f; } s.vy = 0; return; }
    const hel = mijnY(m, m.u + 0.6) - mijnY(m, m.u - 0.6), h = Math.atan2(hel, 1.2), wil = m.u > m.eind + 4 ? Math.max(44, s.pv * XK) : MIJN.v + 8 * clamp(m.u / m.eind, 0, 1); m.v = clamp(m.v + ((wil - m.v) * 1.1 - (m.los ? 0 : 42 * Math.sin(h))) * dt, 27, MIJN.vTop); m.u += m.v * dt; m.ux = m.u;
    const y1 = mijnY(m, m.u), gat = m.gat.find((g) => m.u > g[0] && m.u < g[1]);
    if (!m.los) {
      if (gat) { m.los = 1; m.vy = hel / 1.2 * m.v; } else { let y = y1; if (m.lucht > 0) { m.lv -= KAR_G * dt; m.lucht = Math.max(0, m.lucht + m.lv * dt); y += m.lucht; } s.y = y; for (const l of m.lus) if (!l.af && m.u >= l.u) { l.af = 1; l.p = 0; m.rond = l; ev('mijnlus'); } }
    } else {
      m.vy -= KAR_G * dt; s.y += m.vy * dt; if (gat) { if (s.y < y1 - 3.6 && m.vy < 0) crash(31, 0.72); } else if (s.y <= y1 && m.vy <= Math.max(0, hel / 1.2 * m.v) + 0.01) { s.y = y1; m.los = 0; m.sprong = 0; for (const l of m.lus) if (m.u > l.u + 0.5) l.af = 1; ev('mijnland', {}); if (s.karBuf > 0) { s.karBuf = 0; mijnSprong(); } }
    }
    for (const p of m.puin) if (!p.raak && Math.abs(p.u - m.u) < 1.9 && s.y < p.y + 1.7) { p.raak = 1; crash(17, 0.62); }
    for (const [i, t] of m.st.entries()) if (!t.pak) { if (Math.abs(m.u - t.u) < 2.2 && Math.abs(s.y + 1.6 - t.y) < 3.1 + 0.2 * st.magneet) { t.pak = 1; m.goed++; const c = coins(55 * karBuit(s.level)); s.karG += c; ritVaart(1.6 * kracht()); ev('mijnzak', { n: m.goed, i, van: m.st.length, coins: c, y: s.y }); } else if (m.u > t.u + 2.2) { t.pak = 2; ev('mijnmis', { i }); } }
    m.hoek += ((m.los ? clamp(m.vy * 0.014, -0.42, 0.40) : h) - m.hoek) * Math.min(1, dt * (m.los ? 9 : 22)); s.vy = clamp((s.y - y0) / dt, -60, 60);
    for (const g of gates) if (s.x < g.x && s.x > g.x - 12) s.x = Math.min(s.x, g.x - 11);
    if (m.u >= m.eind + MIJN.helling) mijnLos();
  }
  function mijnLos() {      // boven de grond: hoe meer zakken, hoe harder je eruit schiet; alles gepakt = een gigantische knal omhoog
    const m = s.mijn, n = m.goed, N = m.st.length, alles = n >= N, q = n / N, b = coins((15 + 90 * q + (alles ? 170 : 0)) * karBuit(s.level)); s.vx = Math.max(s.vx, s.bewaar); s.y = 1.2; killRadius(s.x, 7, 'knal', 99);
    fly((alles ? 72 : 24 + 24 * q) * hoogte()); s.vx += (alles ? 27 : 2 + 13 * q) * kracht(); plusDash((alles ? 3 : 1)); s.mijn = null; for (const e of ents) if (e.type === 'hulp' && Math.abs(e.x - s.x) < 40) e.alive = false; ev('mijnlos', { n, van: N, alles, q, coins: s.karG + b });
  }
  function karSprong() { if (s.karS >= 2) { s.karBuf = 0.13; return; } s.vy = s.karS ? KAR_V2 : KAR_V; s.karS++; ev('karsprong', { n: s.karS }); }
  /** hoe vol de kar zit, 0..1 */
  const karVol = () => clamp((s.raak || 0) / (s.karN || 1), 0, 1);
  function karLos() {      // hij kiept: jij eruit, en hoe voller hoe verder en hoe meer geld
    s.vx = Math.max(s.vx, s.bewaar);
    const q = karVol(), vol = q >= 0.85, b = coins((5 + 9 * q * q + (vol ? 9 : 0)) * karBuit(s.level)); s.y = Math.max(s.y, 1.2); fly((24 + 14 * q + (vol ? 3 : 0)) * hoogte()); s.vx += (5 + 7 * q) * kracht(); plusDash((vol ? 2 : 1));
    ev('karkiep', { q, vol, n: s.raak, coins: s.karG + b });
  }
  // precies de kant op en met de vaart die je aan de draad hebt
  function spinLos(tapped) { const a = zwaai(s.modeT), v = zwaaiV(s.modeT) * SV, q = kans() * (tapped ? 1 : 0.5), k = tapped ? 1 : 0.6; const h = 0.84 + 0.80 * haalK(); s.vx = Math.max(s.pv, s.pv + (0.26 * v * Math.cos(a) * k + 6 * q) * kracht() * h); fly(Math.max(5, 7 + 1.75 * v * Math.sin(a) * k * h)); ev('spinlos', { q, tapped, a }); }
  function vuur(tapped) { const a = loop(s.modeT), q = kans() * (tapped ? 1 : 0.5); s.y = 1.9 + 1.6 * Math.sin(a); s.vx += (15 * Math.cos(a) * (0.45 + 0.55 * q)) * (tapped ? 1 : 0.5) * kracht(); fly((tapped ? 48 : 30) * Math.sin(a) * (1 + 0.20 * (s.level - 1)) + 2); ev('vuur', { q, tapped, a }); }
// ---------- Tunnelworm: vasthouden = omlaag, loslaten = omhoog. Hij heeft massa, dus zijn baan is altijd een vloeiende golf ----------
  // Boven de grond is er alleen zwaartekracht: hij springt er als een dolfijn uit en duikt er in een boog weer in (vasthouden = sneller terug omlaag).
  // hoe beter de worm, hoe dieper hij kan (en hoe harder hij graaft, anders kom je niet meer boven)
  const wormD = () => WORM_D - 6.6 * ((s.level || 1) - 1), wormA = () => WORM_A * (1 + 0.10 * ((s.level || 1) - 1));
  const wormStuur = (o, dt) => { const WD = wormD();      // o.duik: na de landing schiet hij eerst vanzelf een stuk de grond in
    if (o.duik > 0) o.duik -= dt; const gr = o.duik > 0 ? -1 : o.gr;
    if (o.y > WORM_T) o.vy -= WORM_G * (gr < 0 ? 1.9 : 1) * dt;
    else { const on = WD + 1.9 - o.y; o.vy += (gr * wormA() - o.vy * WORM_C + (on > 0 ? on * 95 : 0)) * dt; }
    const y0 = o.y; o.y += o.vy * dt; if (o.y < WD) { o.y = WD; if (o.vy < 0) o.vy = 0; } o.kant = 0;
    if (y0 <= WORM_T && o.y > WORM_T) { o.vy = Math.max(9, o.vy * WORM_K * REGEL.worm); o.kant = 1; } else if (y0 > WORM_T && o.y <= WORM_T) { o.kant = -1; o.duik = 0.24; }
  };
  const lerpD = (a, b, u) => a + (b - a) * u;
  function wormBaan() {      // het geld ligt in een slangenlijn die precies bij zijn stuurgedrag past
    // een voorgespeelde rit: duiken, loslaten, met een boog de lucht in, weer duiken; soms een golf die onder de grond blijft
    const eind = s.modeMax - 0.25, pad = [], o = { y: s.y, vy: -8, gr: -1, kant: 0, duik: 0 }; let n = 0, rots = 1.0, ster = 0.42, diepst = wormD() + 2.6, diep = Math.min(-6.5 - R() * 2, diepst * (0.7 + 0.2 * R())), golf = false, nr = 0, edel = 0.7; const geld = [];
    for (let T = 0; T < eind; T += STEP) {
      if (T > 0.34) { if (o.gr < 0) { if (o.y < diep) { o.gr = 1; golf = nr > 0 && R() < 0.3; nr++; } } else if (golf ? o.y > -4.6 && o.vy > 0 : o.y < -1.4 && o.vy < 0 && o.weg) { o.gr = -1; o.weg = false; diep = -5.5 - R() * 3.2; if (s.level > 1 && R() < 0.65) diep = lerpD(diep, diepst, 0.35 + 0.65 * R()); } }
      wormStuur(o, STEP); if (o.kant > 0) o.weg = true; const y = o.y, x = s.x + WORM.REL * T; pad.push([x, y]); if (nearGate(s.x + s.pv * T * XK + Math.max(19, s.pv * XK * 0.35))) break;
      if (T >= ster) { ster += 0.05; geld.push([x, y + 1]); } if (y < -3.2 && T > edel && (o.vy > -3 && o.vy < 6 || T > edel + 0.35)) { edel = T + 0.75; s.diam.push({ x, y: y + 1, heel: true, soort: s.diam.length % 3 }); }
    }
    for (const [x, y] of geld) if (!s.diam.some((d) => Math.abs(d.x - x) < 4.2 && Math.abs(d.y - y) < 2.4)) { add('ster', 'ster', x, y, { hw: 0.7, h: 0.7 }, 0).rit = true; n++; }
    for (let T = rots; T * WORM.REL < WORM.REL * pad.length * STEP - 4; T += 0.62 + R() * 0.45) {      // stenen naast het spoor, nooit erop: een paar plekken proberen en de vrije nemen
      const x = s.x + WORM.REL * T, r = 1.1 + R() * 0.5; for (let i = 0; i < 10; i++) { const ry = -3.4 - R() * Math.min(13, -wormD() - 3.6), rx = x + (R() - 0.5) * 5; if (pad.some(([px, py]) => Math.abs(px - rx) < 4 && Math.hypot(px - rx, py + 1 - ry) < r + 1.5) || s.diam.some((d) => Math.hypot(d.x - rx, d.y - ry) < r + 4) || s.rotsen.some((q) => Math.hypot(q.x - rx, q.y - ry) < 6)) continue; s.rotsen.push({ x: rx, y: ry, r, heel: true, ph: R() * 6.28 }); break; }
    }
    return Math.max(1, n);
  }
  const wormVol = () => clamp((s.raak || 0) / (s.wormN || 1), 0, 1);
  function wormLos() {
    s.vx = Math.max(s.vx, s.bewaar);
    const q = wormVol(), vol = q >= 0.8, b = coins((8 + 16 * q * q + (vol ? 12 : 0)) * karBuit(s.level)); for (const e of ents) if (e.type === 'ster' && e.rit) e.alive = false; s.rotsen = []; s.diam = [];
    killRadius(s.x, 5, 'knal', 4); s.y = Math.max(s.y, 2.2); fly((28 + 15 * q + (vol ? 3 : 0)) * hoogte()); s.vx += (7 + 10 * q) * kracht(); plusDash((vol ? 2 : 1)); ev('wormlos', { q, coins: b, x: s.x });
  }
  // ---------- Bullfrog: vier sprongen; tik je op het moment dat hij landt, dan wordt de volgende groter ----------
  function kikTik() { if (s.sOk || s.sFout) return; if (s.hurk > 0 || (s.vy < 0 && s.y < -s.vy * KIK_VOOR)) { s.sOk = true; ev('kikraak', { n: s.goed + 1 }); } else { s.sFout = true; ev('kikmis'); } }
  function kikSprong() {
    if (s.sOk) { s.goed++; s.vx += 5 * kracht(); s.maxVx = Math.max(s.maxVx, s.vx); }
    if (s.hop >= 4) { const q = s.goed / 5; s.y = 1.8; fly((27 + 4.4 * s.goed) * hoogte()); s.vx += 3 * kracht(); plusDash(1); ev('kiklos', { q, n: s.goed }); return; }
    s.vy = (24 + 4.2 * s.goed) * (1 + 0.03 * (s.level - 1)); ev('kiksprong', { ok: s.sOk, n: s.goed }); s.sOk = s.sFout = false;
  }
  // ---------- Storm Cloud: elke tik een bliksem recht onder je; mik op de drukte ----------
  function flits() {
    if (s.lading < 1 || s.flits <= 0) return; s.lading = 0; s.flits--; const x = s.x + 2.2; let c0 = res.munten; const n = killRadius(x, 3.0 + 0.25 * s.level, 'knal', 9); s.raak += n; s.bewaar += Math.min(n, 6) * 0.55 * kracht(); const b = n ? coins(n * 1.6 * bijBuit(s.level)) : 0; ev('bliksem', { x, n, coins: b, over: s.flits });
    if (s.flits <= 0) s.modeMax = Math.min(s.modeMax, s.modeT + 0.45);
  }
  // ---------- Roller Hog: rolt iedereen plat en groeit; tik = sprong, de landing dreunt ----------
  function hogSprong() { if (s.y > 0) { s.karBuf = 0.14; return; } s.vy = 25; s.y = 0.01; ev('hogsprong'); }
  function ritLos(k) { const O = k === 'onweer', q = clamp(s.raak / (O ? 22 : 34), 0, 1), b = coins((8 + 26 * q) * bijBuit(s.level)); s.vx = Math.max(s.vx, s.bewaar); s.y = Math.max(s.y, O ? 0 : 3); fly((24 + 17 * q) * hoogte()); s.vx += (3 + 7 * q) * kracht(); plusDash((q > 0.7 ? 2 : 1)); ev('ritlos', { kind: k, q, n: s.raak, coins: b }); }
  // ---------- Rodeobij: tik zo snel je kunt; elke tik is een klap op haar kont. Hoe sneller, hoe harder ze klimt en hoe meer vaart. Boven gooit ze je eraf ----------
  const BIJ_TOP = 200;
  function bijTik() {
    s.hits++; s.combo++; if (s.combo > res.combo) res.combo = s.combo; s.grip = Math.min(1, s.grip + BIJ_TIK); s.tempo += 2.4; s.vx += 0.42 * kracht();
    const c = coins(1.7 * bijBuit(s.level)); ev('bijtik', { n: s.hits, wip: 1, coins: c });
  }
  function bijLos() { baanWeg();      // de hele rit volgehouden: ze slingert je met een grote boog vooruit
    const n = Math.min(s.hits, 36), q = clamp((s.hits / Math.max(0.5, s.modeT) - 3) / 5, 0, 1), b = coins((14 + n * 2.6 + 14 * q) * bijBuit(s.level)); fly((33 + 11 * q) * hoogte()); s.vx += (5 + 9 * q) * kracht(); plusDash((q > 0.8 ? 2 : 1)); ev('bijlos', { n, q, coins: b });
  }
  function bijAf() { baanWeg(); setMode('smak'); s.vy = -30; s.combo = 0; ev('bijaf'); }      // te traag getikt: eraf gesmeten
  function hop() { s.hopCd = 5; s.vy = 26; s.dive = 0; s.apex = s.y; s.vx += 1.5; ev('hop'); }
  // ---------- de maan: zo hoog dat je ertegenaan knalt. fase 1 = in de stofwolk, 2 = op een gloeiend brok naar beneden, 3 = de inslag veegt alles weg
  function maanRaak() {
    const v = s.vx; setMode('maan', 9); s.fase = 1; s.bewaar = v; s.vMaan = Math.max(8, v); s.top = s.weg ? PLANEET : MAAN; s.valD = s.weg ? PLAN_VAL : MAAN_VAL; if (!s.weg) s.nMaan++;
    s.y = s.top; s.vx = s.vMaan; s.vy = 0; s.heet = 0; s.golf = 0; coins(s.weg ? 2400 : 400); ev('maanraak', { n: s.nMaan, planeet: !!s.weg });
  }
  // ---------- vuurballen: vallen naast je mee, komen af en toe zomaar uit de lucht, en als de maan breekt regent het brokstukken
  function meeVuur() {
    if (s.weg || s.nMaan < LAVA) return; const breek = s.nMaan >= BREEK, n = breek ? 13 : Math.min(9, 2 + s.nMaan - LAVA);
    for (let i = 0; i < n; i++) { const k = i % 2 ? -1 : 1, d = 6 + (i >> 1) * 5.5 + RM() * 4; s.meteoren.push({ id: ++uid, mee: true, dx: k * d + 3, dy: -7 + RM() * 26, x: s.x + k * d, y: s.y, vx: s.vx * XK, vy: -10, m: breek ? 1.2 + RM() * 2.2 : 0.7 + RM() * 0.7 }); }
  }
  function vuurStap(dt) {
    const L = s.meteoren, val = s.mode === 'maan' && s.fase === 2; if (s.brand) s.brand += dt;
    if (s.portierDone && !s.ended && s.mode !== 'boor' && s.mode !== 'maan' && (s.brand || (!s.weg && s.nMaan >= LAVA)) && (s.vuurT -= dt) <= 0) {
      s.vuurT = s.brand ? (s.brand < 16 ? 0.28 + RM() * 0.5 : 1.2 + RM() * 1.8) : s.nMaan >= ROOD ? 2.5 + RM() * 4 : 6 + RM() * 9;
      const vy = -62 - RM() * 22, hoog = s.y > 110, y = Math.max(0, s.y) + 62, T = (hoog ? 62 : y) / -vy, vx = -10 - RM() * 16, land = s.x + s.vx * XK * T + 4 + RM() * 44; if (hoog || !nearGate(land)) L.push({ id: ++uid, x: land - vx * T, y, vx, vy, m: s.brand ? 0.9 + RM() * 2.4 : 0.8 + RM() * 0.9 });
    }
    for (let i = L.length - 1; i >= 0; i--) { const m = L[i];
      if (m.mee && val) { m.x = s.x + m.dx * Math.min(1, 0.25 + s.valT * 0.7); m.y = s.y + m.dy * Math.min(1, s.valT * 0.7); m.vx = s.vx * XK; m.vy = s.vy; } else { if (m.mee) { m.mee = false; m.vx = 0; m.vy = Math.max(-110, m.vy); } m.x += m.vx * dt; m.y += m.vy * dt; }
      if (m.y <= 0) { L.splice(i, 1); killRadius(m.x, 4 + 1.6 * m.m, 'knal', 9); ev('meteoor', { x: m.x, m: m.m }); } else if (m.y < s.y - 95 || m.x < s.x - 90) L.splice(i, 1);
    }
  }
  function maanStap(dt) {
    if (s.fase === 1) {      // je vaart loopt gewoon door, en de stofwolk gaat met je mee
      s.y = s.top; s.vx = s.vMaan; for (const g of gates) if (s.x > g.x - 6) g.seen = g.over = true;
      if (s.modeT > MAAN_STOF) {
        const L = s.vMaan * XK * s.valD, x0 = s.x;      // valt het brok straks door een Reuzenzwam? Dan schuif je in de stofwolk ongezien een stuk op
        for (const g of gates) if (s.x < g.x + g.dik + 34 && s.x + L > g.x - 60) { const voor = gates.filter((q) => q.x < g.x).reduce((m, q) => Math.max(m, q.x + q.dik + 34), 20); if (s.x > g.x - 12) { s.x = g.x + g.dik + 34; g.seen = g.over = true; } else { s.x = Math.max(voor, g.x - 60 - L); s.vMaan = Math.min(s.vMaan, Math.max(4, (g.x - 60 - s.x) / (XK * s.valD))); } }
        if (s.x !== x0) s.px = s.x; s.fase = 2; s.valT = 0; s.vy = -10; s.vx = s.vMaan; meeVuur(); ev('maanval');
      } return;
    }
    if (s.fase === 2) {
      s.valT += dt; { const C = valC(s.top, s.valD); s.vy = -(10 + 3 * C * s.valT * s.valT); s.y = s.top - 10 * s.valT - C * s.valT ** 3; } s.vx = s.vMaan; s.heet = Math.pow(clamp((s.top - s.y) / (s.top - RUIMTE), 0, 1), 0.8);      // eerst traag door de wolk, dan steeds sneller; vuurrood zodra hij de ruimte uit komt
      for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && e.type === 'blub' && e.y > 3 && Math.abs(e.x - s.x) < 4 && Math.abs(e.y - s.y) < 5) kill(e, 'slak'); else if (e.alive && (e.kind === 'astro' || e.kind === 'ufo' || NIEUW.has(e.kind)) && Math.abs(e.x - s.x - 2) < 7 && Math.abs(e.y - s.y) < 8) { e.alive = false; ev(e.kind, { id: e.id, x: e.x, y: e.y + 1.2, coins: coins(20) }); } }
      if (s.y <= 0) { s.y = 0; s.vy = 0; s.vx = 3; s.fase = 3; s.golf = 6; s.klapX = s.x; s.klapT = 0; if (!s.weg && s.nMaan >= BREEK) { s.weg = true; s.brand = 0.001; } ev('maanklap', { breek: s.brand === 0.001 }); } return;
    }
    s.klapT += dt; s.golf = 6 + 78 * Math.min(1, s.klapT / 0.34);      // de schokgolf: iedereen in beeld in één keer weggevaagd
    for (let i = 0; i < ents.length; i++) { const e = ents[i]; if (e.alive && (e.type === 'blub' || e.type === 'wolk') && Math.abs(e.x - s.klapX) < s.golf && e.y < s.golf * 0.6 + 4) { if (e.type === 'blub') kill(e, 'slak'); else { e.alive = false; coins(8); } } }
    if (s.klapT >= 0.36) { const b = s.bewaar; plusDash(9); fly(86); s.vx = Math.max(b, st.maxSpeed) * 1.32 + 12; s.combo += 10; if (s.combo > res.combo) res.combo = s.combo; s.lastHit = 'maan'; ev('maanlos'); }
  }
  function startDive(auto) {
    s.auto = auto; if (!auto) { s.dives--; res.duiken++; s.dashT = s.t; }
    s.dive = 1; s.diveT = 0; s.diveY = s.y; ev('duik', { auto });
  }

  /** vinger op het scherm of eraf: alleen de worm let daarop */
  function druk(aan) { s.druk = !!aan; }
  /** geeft true als de tik iets deed */
  /** kant: 1 = omhoog geveegd, -1 = omlaag; alleen de Geldkar in de mijn kijkt ernaar */
  function tap(kant = 0) {
    if (s.ended || s.mode === 'klaar') return false;
    if (s.mode === 'pijl') { pijlTik(); return true; }
    if (s.mode === 'raket') return true;
    if (s.mode === 'vogel') return true;      // stuurt met druk()
    if (s.mode === 'kar') { if (s.mijn && s.mijn.fase) mijnSprong(); else if (s.modeT > 0.12) karSprong(); return true; }
    if (s.mode === 'slak' || s.mode === 'spin' || s.mode === 'kanon' ) {
      if (s.modeT < 0.22) return true;      // natikken van je dash telt nog niet
      if (s.mode === 'slak') slakJump(true); else if (s.mode === 'spin') spinLos(true); else vuur(true); return true;
    }
    if (s.mode === 'worm') return true;      // stuurt met druk()
    if (s.mode === 'kikker') { if (s.modeT > 0.10) kikTik(); return true; }
    if (s.mode === 'walvis') { if (s.modeT > 0.12) { s.pomp = Math.min(1, s.pomp + 0.15); ev('walvispomp', { p: s.pomp }); } return true; }
    if (s.mode === 'bij') { if (s.modeT > 0.12) bijTik(); return true; }
    if (s.mode === 'smak' || s.mode === 'maan') return true;
    if (s.mode === 'ren') { if (s.modeT > 0.10) { s.hopje = true; s.vx = Math.max(s.vx, REN.HOPV); fly(REN.HOP); ev('renhop'); } return true; }
    if (s.mode === 'onweer') { if (s.modeT > 0.15) flits(); return true; }
    if (s.mode === 'egel') { if (s.modeT > 0.12) hogSprong(); return true; }
    if (s.mode === 'boor') return false;      // in de Reuzenzwam kun je niet dashen: het gaat om de vaart waarmee je binnenkomt
    if (s.mode === 'prik') { if (s.modeT < s.modeMax) { s.modeT += 0.09; ev('priktik'); } return true; }      // elke tik wrikt je iets sneller los
    if (s.mode === 'veer') return false;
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
    pull = clamp(pull, 0.15, 1.2);      // boven 1 = in het goud van de krachtmeter
    angle = clamp(angle, 0.12, 1.2);
    const v = st.launchSpeed * (0.45 + 0.55 * pull) * 1;
    s.mode = 'schot'; s.modeT = 0; s.uitslag = typeof crit === 'string' ? crit : crit ? 'crit' : 'open'; if (boosts.voltreffer) s.uitslag = 'crit'; s.crit = s.uitslag === 'crit'; s.launchV = v; s.hoek = angle; s.vx = v; s.vy = 0; s.x = LAUNCH_X; s.y = LAUNCH_Y; s.apex = s.y; s.maxVx = Math.max(st.maxSpeed, v * 0.9); s.lt = v;
    ev('knal', { v, crit: s.crit, pull });
  }
  function hitPortier() {
    s.portierDone = true; const blok = s.uitslag === 'schild', dmg = Math.round(s.launchV * st.ram * (s.crit ? 2.2 : blok ? st.stoot : 1)); portier.hp = Math.max(0, portier.hp - dmg);
    let c = s.crit ? coins(12 + portier.n * 6) : 0; const ko = portier.hp <= 0, n = portier.n;
    if (s.crit) res.voltreffer++;
    if (ko) { const k = Math.round(koCoins(n) * st.koGeld); res.munten += k; c += k; res.ko++; portier.n++; portier.max = portier.hp = portierHp(portier.n); }
    // na de klap pas echt de lucht in; op het schild verlies je vaart, een voltreffer geeft juist extra
    const k = blok ? Math.min(0.97, 0.6 + st.stoot) : s.crit ? st.critV : 1; s.vx = s.launchV * Math.cos(s.hoek) * k + (ko ? 3 : 0); fly((s.launchV * Math.sin(s.hoek) * 0.95 + 7 + st.startHoog) * (blok ? 0.9 : s.crit ? 1.1 : 1));
    ev('portier', { x: PORTIER_X, y: s.y, n, crit: s.crit, blok, ko, coins: c, dmg, frac: ko ? 0 : portier.hp / portier.max });
  }
  function end(reason) {
    if (s.ended) return;
    if (s.reserve > 0) {
      s.reserve--; const back = reason === 'wal'; muurWeg(45); ev('spoor', { laag: 0, van: 4 });
      s.stickT = 0; s.turboT = 0; if (back) { s.mode = 'boor'; s.vx = 0; boorDash(s.inHuid ? Math.max(34, gates[s.gate].nodig / (3.6 * XK * 1.35) + 1) : 34); } else { fly(34); s.vx = Math.max(30, st.launchSpeed * 0.75); }
      ev('reserve'); return;
    }
    if (st.boei && !s.boeiOp && reason !== 'wal') { s.boeiOp = true; muurWeg(35); ev('spoor', { laag: 0, van: 4 }); s.stickT = 0; fly(24 + 1.5 * st.boei); s.vx = 15 + 3 * st.boei; ev('boei'); return; }
    if (s.gate >= 0) meet(gates[s.gate]); s.ended = true; s.reason = reason; s.mode = 'einde'; s.modeT = 0; ev('einde', { reason });
  }

  // ---------- de sporenmuur ----------
  // Hij rolt met vaste vaart achter je aan. Ben je te traag, dan haalt hij je in: laag 1 kleuren, laag 2 geluid, laag 3 alles tegelijk, laag 4 = slapen.
  // Alles wat je raakt duwt je er weer een stuk uit. Tijdens een rit, in de mijn, op de maan en in een Reuzenzwam ben je veilig.
  const ONVEILIG = ['vlieg', 'ren', 'prik', 'web', 'smak', 'gegeten'];
  // Alles gaat via de AFSTAND tot Snuf (s.af: + = hij zit in de wolk) en die verandert nooit met een sprong: duwtjes, ritten en reddingen lopen vloeiend uit.
  function muurStap(dt) {
    if (!s.portierDone || REGEL.muur <= 0) return; const G0 = Math.min(5, gebied(s.x)), dx = s.x - s.px, vh = Math.abs(dx) > 12 ? 0 : dx / dt; if (s.af === undefined) { s.af = -MUUR.START; s.afV = 0; s.duw = s.duwV = 0; s.wolkT = 0; }
    // Hij is een echt ding dat achter je aan rolt, met zijn eigen vaart. Vlieg je hard, dan bouw je dus een voorsprong op, en die houd je: ook dwars door een zwam heen.
    const rit = !ONVEILIG.includes(s.mode) && s.mode !== 'boor', sloom = s.mode === 'ren' || s.hopje, V = Math.max(MUUR.V[G0], st.maxSpeed / Math.max(1, REGEL.top) * MUUR.TOPDEEL) * REGEL.muur * XK * Math.min(1, 0.4 + s.t / 12) * (1 + Math.min(MUUR.TOPGROEI, s.t * MUUR.GROEI)); let v = V - vh + Math.max(0, -s.af - 60) * MUUR.HIJG;
    if (sloom) v = Math.max(Math.min(v, (s.vx + 10) * XK), -s.af / MUUR.INHAAL);      // sjok je, dan komt een verre wolk sneller dichterbij: anders sta je eindeloos te wachten
    if (rit) v = s.af > -28 ? -clamp((s.af + 28) * 1.6, 16, 70) : Math.min(v, 0);      // op een rit haalt hij je nooit in
    else if (s.mode === 'boor') { const muurX = gates[s.gate].x - 6 - s.x; if (s.af > muurX - 1) v = -vh - Math.max(0, s.af - muurX) * 4; }      // een zwam houdt hem tegen, tot jij erdoor bent
    else if (s.af > -4) v = Math.min(v, sloom ? MUUR.SJOK + 1.5 * Math.min(4, s.moeh || 0) : MUUR.SLUIP);
    const uitdehand = rit || s.mode === 'boor', hoog = false;
    s.afV += (v - s.afV) * Math.min(1, dt * 5); s.duwV += (Math.min(110, s.duw * 3.2) - s.duwV) * Math.min(1, dt * 9); const d0 = Math.min(s.duw, s.duwV * dt); s.duw -= d0; s.af += s.afV * dt - d0;
    s.muur = s.x + s.af; const d = s.af, vrij = d <= 0 || uitdehand || hoog, n = vrij ? 0 : d < MUUR.EERST ? 1 : Math.min(4, 2 + Math.floor((d - MUUR.EERST) / MUUR.LAAG)), oud = s.laag || 0, l = !vrij && n < oud && n > 0 && d > MUUR.RAND[oud] - 1.5 ? oud : n;      // een beetje speling, dan springt hij niet heen en weer tussen twee lagen
    s.wolkT = vrij ? Math.max(0, s.wolkT - dt * MUUR.MAX / 2) : s.wolkT + dt;      // hoe lang je er al in zit: alles wordt steeds heftiger. Eruit = weer schoon
    if (l !== oud) { s.laag = l; if (l > (s.laagMax || 0)) s.laagMax = l; ev('spoor', { laag: l, van: oud }); if (!l) { if (s.laagMax >= 2 || s.diepT > 4) { res.ontsnapt = (res.ontsnapt || 0) + 1; ev('ontsnapt', { diep: s.laagMax }); } s.laagMax = 0; } } s.diepT = s.wolkT;
    if ((s.laag === 4 || s.wolkT >= MUUR.MAX) && !REGEL.god) end('slaap');      // te diep, of te lang erin: je gaat neer
  }
  const muurDuw = (m) => { if (s.af > -6) s.duw = Math.min(34, s.duw + m); }, muurWeg = (m) => { if (s.af === undefined) return; s.duw = Math.max(s.duw, s.af + m); s.laag = s.laagMax = 0; s.afV = Math.min(0, s.afV); };

  // ---------- stap ----------
  function step() {
    const dt = STEP; s.px = s.x; s.py = s.y;
    for (let i = 0; i < ents.length; i++) { ents[i].px = ents[i].x; ents[i].py = ents[i].y; }
    s.t += dt; s.modeT += dt; if (s.vrij && s.mode !== 'klaar') vrijeRaket(dt);
    if (s.mode === 'klaar') { s.t = 0; s.rust = 0; spawn(); moveEnts(dt, true); return; }
    if (s.mode === 'einde') {       // korte buiteling
      s.vx = Math.max(0, s.vx - 14 * dt); s.x += s.vx * dt * XK; if (s.reason !== 'wal') { s.vy -= G_DOWN * dt; s.y += s.vy * dt; if (s.y < 0) { s.y = 0; s.vy = s.vy < -3 ? -s.vy * 0.35 : 0; } }
      s.endT += dt; if (s.af !== undefined) { s.afV += ((s.af > 150 ? 0 : 15) - s.afV) * Math.min(1, dt * 3); s.af += s.afV * dt; s.muur = s.x + s.af; } moveEnts(dt, false); return;
    }
    res.tijd += dt; if (s.hold <= 0) s.buf -= dt; if (s.buf > 0 && s.mode === 'vlieg' && !s.dive && s.hold <= 0 && s.vy > 0) { s.buf = 0; if (s.dives > 0) tap(); } if (s.hopCd > 0) s.hopCd -= dt; if (s.rust > 0) s.rust -= dt;
    if (s.turboT > 0 && s.mode !== 'boor') { s.turboT -= dt; if (s.turboT <= 0) ev('turbouit'); }
    if (s.stickT > 0) { s.stickT -= dt; if (s.stickT <= 0) ev('los'); }

    if (s.portierDone && s.mode === 'vlieg') { if (REGEL.begin > 1 && !s.gesprongen) { s.gesprongen = true; naarLevel(REGEL.begin); } if (REGEL.god && s.vx < 32) s.vx = 32; }
    if (s.mode === 'schot') { const q = clamp(s.x / (PORTIER_X - 1.4), 0, 1); s.y = LAUNCH_Y + (1.3 - LAUNCH_Y) * q + Math.sin(q * Math.PI) * 0.7; }
    else if (s.mode === 'vlieg' && s.hold > 0) { s.hold -= dt; onderVoet(); if (s.hold <= 0) { s.vy = s.nextVy; ev('afzet', { vy: s.vy }); } }
    else if (s.mode === 'vlieg') {
      if (s.dive === 1) { s.diveT -= dt; s.vy = -DASH_V; if (s.diveT <= 0) { s.dive = 2; s.vy = -DASH_V; ev('duikval', { auto: s.auto }); } }
      else if (s.dive === 2) s.vy = -DASH_V;
      else { if (s.vy > 26 && s.y > 1) { if (!s.wchk) { s.wchk = true; zoekWalvis(); } } else if (s.vy < 0) s.wchk = false; s.vy -= (s.vy > 0 ? omhoogG(s.y) : G_DOWN) * dt; { const T = valV(s.y); if (s.vy < T) s.vy = s.vy < T - 3 ? s.vy + 160 * dt : T; } }
      if (s.y >= (s.weg ? PLANEET : MAAN) && s.vy > 0) { maanRaak(); }
      if (s.y > RUIMTE && !s.ruimte) { s.ruimte = true; ev('ruimte'); }
      if (s.y > 14 && st.meewind && s.vx < st.maxSpeed * 1.1) s.vx += st.meewind * dt;      // in de lucht blijft je vaart gelijk; met Meewind win je hoog in de lucht zelfs iets
      s.y += s.vy * dt;
      if (s.y > s.apex) s.apex = s.y;
    } else if (s.mode === 'slak') {
      s.y += (0.15 - s.y) * Math.min(1, dt * 14); s.vx += 2.4 * dt; if (s.modeT >= s.modeMax) slakBoem();      // kruipt ineen terwijl hij over de weg glijdt
    } else if (s.mode === 'raket') {
      s.vy -= (s.rv + 9) / s.modeMax * dt; s.y = Math.max(0.6, s.y + s.vy * dt); if (s.modeT >= s.modeMax) raketKnal();
    } else if (s.mode === 'pijl') {
      s.sinds += dt; if (s.knal < 3) s.wijzer += METER_TEMPO[s.knal] / (1 + 0.09 * (s.level - 1)) * dt; s.vy += (2.5 - s.vy) * Math.min(1, 4 * dt); s.y = Math.min(170 + 45 * (s.level - 1), s.y + s.vy * dt);
      if (s.sinds > (s.knal >= 3 ? 0.55 + 0.16 * (s.level - 1) : 3.4)) pijlLos();      // alle drie op, of de brandstof is op
    } else if (s.mode === 'vogel') {      // vliegen: de vaart loopt vanzelf op, zakken gaat zacht (gespreide vleugels)
      vogelStap(dt);
    } else if (s.mode === 'kar') {      // vaste vaart over de weg; vlak voor een Reuzenzwam kiept hij je er met een dash-klap in
      if (s.mijn) { const m = s.mijn; if (!m.fase) { m.u = m.ux = s.x - m.x0; if (m.u >= 0) { m.fase = 1; m.v = s.pv * XK; m.lucht = Math.max(0, s.y); m.lv = s.vy; for (const e of ents) if (e.type === 'ster' && e.rit) e.alive = false; ev('mijnin'); } } }
      if (s.mijn && s.mijn.fase) mijnStap(dt); else {
      s.vx = s.pv; s.vy -= KAR_G * dt; s.y += s.vy * dt; s.karBuf -= dt; if (s.y <= 0) { s.y = 0; s.vy = 0; if (s.karS) { s.karS = 0; ev('karland'); if (s.karBuf > 0) { s.karBuf = 0; karSprong(); } } }
      let nabij = false; for (const g of gates) if (s.x < g.x && s.x > g.x - 8) nabij = true; if (nabij) s.dashT = s.t; if (nabij || s.modeT >= s.modeMax) karLos(); }
    } else if (s.mode === 'spin') {
      const g = Math.min(1, s.modeT / 0.28); s.px0 += s.pv * dt * XK; s.gx += s.pv * dt * XK;      // eerst even naar de draad toe
      s.fase += TEMPO * Math.sqrt(DRAAD / s.draad) * dt; if (s.modeT > 0.75) s.draad = Math.max(KORT, s.draad - s.haal * (0.55 + 0.45 * clamp((s.modeT - 0.75) / 1.2, 0, 1)) * dt); const a = zwaai();
      s.x = s.gx + (s.px0 + Math.sin(a) * s.draad - s.gx) * g - s.vx * dt * XK; s.y = s.gy + (s.py0 - Math.cos(a) * s.draad - s.gy) * g;
      if (s.draad <= KORT) { setMode('gegeten', HAP_T); s.x = s.px0; s.y = s.py0 - KORT; s.vy = 0; ev('gehapt'); }      // te laat losgelaten
    } else if (s.mode === 'web') {      // ingesponnen: dashen kan niet, je vliegt door tot je op de grond stuitert en het rag eraf springt
      s.vy = Math.max(V_TERM, s.vy - (s.vy > 0 ? G_UP : G_DOWN) * dt); s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vx = Math.max(12, s.vx * 0.68); s.lastHit = 'web'; fly(27); ev('weblos'); }
    } else if (s.mode === 'gegeten') {      // even in zijn kaken; je breekt uit, maar bent een flink stuk vaart kwijt
      s.vx = s.pv * 0.3; s.vy = 0; s.px0 += s.vx * dt * XK; s.y = s.py0 - KORT;
      if (s.modeT >= s.modeMax) { s.vx = s.pv; fly(-46); ev('uitgespuugd'); }
    } else if (s.mode === 'kanon') { s.y += (1.5 - s.y) * Math.min(1, dt * 16); if (s.modeT >= s.modeMax) vuur(false);
    } else if (s.mode === 'walvis') {      // je zakt in zijn spuitgat en hij zwemt met je mee, steeds boller
      const k = Math.exp(-11 * dt); s.wdx *= k; s.wdy *= k; s.vx = s.pv; s.y = s.wdoel - s.wdy; if (s.modeT >= s.modeMax) walvisSpuit();
    } else if (s.mode === 'bij') {      // wild op en neer om haar vaste hoogte; de grip lekt steeds sneller weg
      s.tempo -= s.tempo * 2.4 * dt; { const wil = clamp((s.tempo - 2.3) * 3.1 * (s.tempo > 2.3 ? 1 + 0.12 * (s.level - 1) : 2), -13, 60); s.vy += (wil - s.vy) * Math.min(1, 9 * dt); } s.y += s.vy * dt;      // tempo = hoeveel keer per seconde je tikt
      if (s.y < 2.5) { s.y = 2.5; if (s.vy < 0) s.vy = 0; } if (s.y > BIJ_TOP) { s.y = BIJ_TOP; if (s.vy > 0) s.vy = 0; }
      if (s.modeT > 0.55) s.grip -= bijLek * dt;
      let nabij = false; for (const g of gates) if (s.x < g.x && s.x > g.x - 35) nabij = true; if (s.grip <= 0) bijAf(); else if (nabij || s.modeT >= s.modeMax) bijLos();
    } else if (s.mode === 'onweer') {      // drijft op vaste hoogte boven de menigte en laadt steeds weer op
      s.vx = s.pv; s.vy += ((10.2 - s.y) * 30 - s.vy * 8) * dt; s.y += s.vy * dt; s.lading = Math.min(1, s.lading + dt / 0.42);
      let nabij = false; for (const g of gates) if (s.x < g.x && s.x > g.x - 32) nabij = true; if (nabij || s.modeT >= s.modeMax) ritLos('onweer');
    } else if (s.mode === 'egel') {
      s.vx = s.pv; s.karBuf -= dt; if (s.y > 0 || s.vy > 0) { s.vy -= 78 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; const n = killRadius(s.x + 1, 4.6 + 2.2 * s.rolG, 'slak', 5); s.raak += n; if (n) ritVaart(Math.min(n, 6) * 0.4 * kracht()); ev('hogland', { n }); if (s.karBuf > 0) { s.karBuf = 0; hogSprong(); } } }
      s.rolG = clamp(s.raak / 26, 0, 1); let nabij = false; for (const g of gates) if (s.x < g.x && s.x > g.x - 14) nabij = true; if (nabij || s.modeT >= s.modeMax) ritLos('egel');
    } else if (s.mode === 'maan') { maanStap(dt);
    } else if (s.mode === 'ren') {      // sjokken: heel traag, maar je dash laadt langzaam weer op
      s.y = 0; s.vy = 0; s.vx += (REN.VX - s.vx) * Math.min(1, dt * 4); meter(REN.LAAD * dt); if (REGEL.muur <= 0 && s.modeT > 5) end('op');
    } else if (s.mode === 'smak') {      // tegen de grond gesmeten: veel vaart kwijt, daarna een lage stuiter
      s.vy = Math.max(-62, s.vy - 90 * dt); s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vx = Math.max(12, s.vx * 0.58); s.lastHit = 'smak'; fly(17); ev('bijsmak'); }
    } else if (s.mode === 'worm') {      // onder de grond; tegen het einde (of vlak voor een Reuzenzwam) schiet hij naar boven
      s.vx = s.pv; wormMee(dt); if (!s.op) { let nabij = false; for (const g of gates) if (s.x < g.x && s.x > g.x - Math.max(38, s.vx * XK * (0.35 + Math.max(0.27, -s.y / 30)))) nabij = true; if (nabij || s.modeT >= s.modeMax) { s.op = true; ev('wormop'); } }
      if (s.op) { s.vy += (30 + 3 * (s.level - 1) - s.vy) * Math.min(1, 12 * dt); s.y += s.vy * dt; if (s.y >= 0) wormLos(); } else { const wil = s.modeT < 0.34 || s.druk ? -1 : 1; if (wil !== s.gr) { s.gr = wil; ev('wormkeer', { gr: wil }); } const o = { y: s.y, vy: s.vy, gr: s.gr, kant: 0, duik: s.duik }; wormStuur(o, dt); s.duik = o.duik; s.y = o.y; s.vy = o.vy; if (o.kant && s.modeT > 0.3) { if (o.kant > 0) s.sprongen++; killRadius(s.x, 3.2, 'knal', 3); ev(o.kant > 0 ? 'wormuit' : 'wormin', { x: s.x, vy: s.vy, n: s.sprongen }); } }
      for (const d of s.diam) if (d.heel && Math.abs(d.x - s.x) < 2.0 && Math.abs(d.y - s.y - 1) < 2.2 + 0.15 * st.magneet) { d.heel = false; s.edel++; const c = coins(3 * karBuit(s.level)); s.wormG += c; const v = s.pv + (2.2 + 0.25 * s.edel) * kracht(); wormRek(v / s.pv); s.bewaar = Math.max(s.bewaar, s.pv); ev('diamant', { x: d.x, y: d.y, n: s.edel, soort: d.soort, coins: c }); }
      for (const r of s.rotsen) if (r.heel && Math.hypot(r.x - s.x, r.y - s.y - 1) < r.r + 0.75) { r.heel = false; wormRek(Math.max(18, s.pv * 0.90) / s.pv); s.bewaar = s.pv; ev('rots', { x: r.x, y: r.y }); }
    } else if (s.mode === 'kikker') {
      if (s.hurk > 0) { s.y = 0; s.hurk -= dt; if (s.hurk <= 0) kikSprong(); }
      else { s.vy -= KIK_G * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; s.hop++; s.hurk = KIK_NA; const n = killRadius(s.x, 5 + 0.9 * s.goed, 'slak', 3.6); ev('kikland', { n, k: s.goed }); } }
    } else if (s.mode === 'veer') {      // Snuf blijft op de hoed terwijl die inveert; de wereld staat dan bijna stil
      const e = s.veer, q = clamp(s.modeT / s.modeMax, 0, 1), rand = e.hw * 0.6; s.y = e.h - VEREN[e.maat].diep * veerDiep(q); s.x += (clamp(s.x, e.x - rand, e.x + rand) - s.x) * Math.min(1, dt * 22) + s.vx * dt * XK * (Math.max(0, 1 - q * 5) * 0.6 - 1); if (q >= 1) veerWeg();
    } else if (s.mode === 'prik') {      // vaart lekt weg zolang je vastzit
      s.pv -= s.pv0 * st.prikV * dt / st.prikT; s.vx += (s.pv * 0.62 - s.vx) * Math.min(1, dt * 9); s.y += (s.prik.h - PRIK_ZIT - s.y) * Math.min(1, dt * 26);
      let nabij = false; for (const g of gates) if (s.x < g.x && s.x > g.x - 8) nabij = true; if (s.modeT >= s.modeMax || nabij) prikLos();
    } else if (s.mode === 'boor') { drill(dt); }
    // boven je topsnelheid tikt elk extraatje steeds minder hard aan: niets remt je in de lucht af, maar je vliegt ook niet eindeloos harder
    if (res.tijd > 140 && s.mode !== 'schot' && s.vx > (s.vRef || 0) && s.vRef > 25) s.vx = s.vRef + (s.vx - s.vRef) / (1 + (res.tijd - 140) / 25);      // na ruim twee minuten raakt de fut eruit: extraatjes helpen steeds minder
    { const M = st.maxSpeed, b = Math.max(s.vRef || 0, M); if (s.vx > b && s.mode !== 'schot') { const q = (b - M) / (0.32 * M); s.vx = Math.max(b, Math.min(b + (s.vx - b) / (1 + q * q * 3), (1.55 - 0.20 * clamp((M - 108) / 82, 0, 1)) * M)); if (s.pv && ['kar', 'egel', 'onweer', 'worm'].includes(s.mode)) s.pv = Math.min(s.pv, s.vx); if (s.bewaar > s.vx) s.bewaar = s.vx; }
      // boven je topsnelheid is maar voor even: een boost mag eroverheen, daarna zak je vlot terug naar je top
      s.lt = Math.max(0, (s.lt || 0) - (2 + 0.16 * Math.max(0, (s.lt || 0) - M)) * dt); const top = Math.max(M, s.lt); if (s.vx > (s.vRef || 0) + 0.25) s.boostT = 0.9; else if (s.boostT > 0) s.boostT -= dt; else if (s.vx > top && s.mode === 'vlieg') s.vx = top + (s.vx - top) * Math.exp(-1.4 * dt); s.vRef = s.vx; }
    if (s.mode !== 'boor') {
      s.x += Math.max(0, s.vx) * dt * (s.mode === 'schot' ? 1 : XK);
      for (let i = 0; i < gates.length; i++) {
        const g = gates[i]; if (g.seen) continue; const d = g.x - s.x;
        if (d <= 0) { g.seen = true; if (s.y >= STEEL) g.over = true; else inZwam(g); }      // erboven: over de hoed · anders erin, op de hoogte waar je hem raakt
      }
    }
    if (s.y > STEEL - 4 && s.mode !== 'maan') overHoed();
    if (!s.portierDone && s.x >= PORTIER_X - 1.4) hitPortier();
    if (!s.signed && s.x >= END_SIGN) { s.signed = true; res.munten += 250000; ev('bordje'); }
    bommen();
    if (s.mode !== 'schot' && s.mode !== 'prik' && s.mode !== 'maan' && s.mode !== 'veer' && !(s.mode === 'vlieg' && s.hold > 0)) collide();
    moveEnts(dt, false); spawn(); if (s.meteoren.length || s.brand || s.nMaan >= LAVA) vuurStap(dt);
    muurStap(dt);
    if (s.x > res.afstand) res.afstand = s.x; if (s.combo > res.combo) res.combo = s.combo; if (s.vx > res.topsnelheid) res.topsnelheid = s.vx; if (s.y > res.hoogte) res.hoogte = s.y;
    if (s.mode === 'vlieg' && s.vx < 4) s.vx = 4;
  }
  // ---------- de Reuzenzwam ----------
  // Hij is ruim 560 m hoog, bijna tot de maan. Kom je hoog genoeg, dan spring je eroverheen; land je op de hoed, dan kaats je daarvan weer omhoog.
  const hoedY = (g, x) => { const u = (x - g.x - g.dik / 2) / (g.dik / 2 + 11); return u > -1 && u < 1 ? ZWAM_HX + 29.2 - 0.6 * u * u + (30 + g.dik * 0.14) * Math.sqrt(1 - u * u) : -1; };
  function overHoed() {
    for (let i = 0; i < gates.length; i++) { const g = gates[i]; if (s.x < g.x - 11 || s.x > g.x + g.dik + 11) continue; const h = hoedY(g, s.x);
      if (h > 0 && s.y >= STEEL && s.y <= h) { if (s.mode === 'vlieg') { if (s.vy <= 0 || s.y < h - 1) { const dash = !!s.dive, val = Math.max(0, s.apex - h); s.dive = 0; s.spin = false; s.y = h; fly(dash ? 26 : 20); if (dash) plusDash(1); s.lastHit = 'wolk'; if (!(s.t - s.hoedT < 0.25)) { s.combo++; ev('hoed', { x: s.x, y: h, i: g.i, dash }); } s.hoedT = s.t; } } else { s.y = h; if (s.vy < 0) s.vy = 0; } }
      if (g.over && !g.gevierd && s.x > g.x + g.dik + 2) { g.gevierd = true; const c = gateCoins(g.i, false); res.munten += c; plusDash(2); ev('overzwam', { i: g.i, coins: c }); } }
  }
  const bijt = (i) => 1 + 0.55 * (st.tand ? st.tand[i] || 0 : 0);      // het gebit voor deze ene zwam
  const gateCoins = (i, eerste) => Math.round([3000, 25000, 200000, 1200000, 8000000][i] * (eerste ? 1 : 0.2) * st.schat);
  const BITS = (1 << HAP) - 1, RMAX = RIJEN - HAP, ROL = 0.07;      // vaart die een meter over de bodem rollen kost
  /** munten in de gang die er al ligt: een lint dat je onderweg opraapt */
  function gangMunten(g) {
    const D = gangDiepte(g.gang); let r = -1, m = 0; for (let q = 0; q <= RMAX; q++) if (D[q] > m) { m = D[q]; r = q; } if (r < 0) return;
    for (let c = 0; c < g.n && D[c * RIJEN + r] > 0; c++) { if (c > 1 && c % 3 === 0) add('ster', 'ster', g.x + (c + 0.5) * KOL, r + 1.1 + Math.sin(c * 0.5) * 0.35, { hw: 0.7, h: 0.7 }, 0); let b = r, bm = -1; for (let q = Math.max(0, r - 1); q <= Math.min(RMAX, r + 1); q++) { const v = D[(c + 1) * RIJEN + q] - Math.abs(q - r) * 0.1; if (v > bm) { bm = v; b = q; } } r = b; }
  }
  /** je knalt tegen de huid. Een verse dash, een turbo of een figuur waar je op zit slaat harder */
  function inZwam(g) {
    const vol = s.t - s.dashT < 0.35 || s.turboT > 0 || !['vlieg', 'schot', 'ren'].includes(s.mode); s.gate = g.i; s.x = g.x; if (s.stickT > 0) { s.stickT = 0; ev('los'); }
    s.wy = clamp(s.vy * 0.8, -24, 20); s.happen = 0; setMode('boor'); s.vy = 0; s.vast = 0; s.inHuid = true; s.achter = false; s.bocht = null; s.bochtX = s.x + 8 + R3() * 10; s.kol = -1; s.vx = Math.max(s.vx, 3); s.eetV = s.vx; const k = clamp(Math.floor(s.y / VERDIEP), 0, VERDIEPEN - 1); g.vd = k; g.basis = k * VERDIEP; g.gang = g.gangen[k] || (g.gangen[k] = new Uint32Array(g.n)); s.y = clamp(s.y, g.basis + 0.5, g.basis + RMAX + 0.5); g.D = gangDiepte(g.gang);
    ev('poort', { i: g.i, frac: g.hp / g.max }); huid(g, vol ? 1.35 : 1);
  }
  function huid(g, k) {
    if (s.vx * 3.6 * XK * k < g.nodig) { s.traag = Math.round(kmh(s.vx)); s.vx = 0; s.wy = 0; s.flop = 0; ev('vast', { i: g.i, huid: true, frac: 1 }); return; }      // te langzaam: je stuitert van de huid af
    s.vx = Math.max(12, s.vx * 0.58); s.inHuid = false; s.vast = 0; ev('huid', { i: g.i, y: s.y + 1 });
  }
  function boorDash(v) { const g = gates[s.gate]; s.dashT = s.t; s.vast = 0; if (s.achter) { s.achter = false; s.flop = 0; s.vx = 60; } s.vx += v; s.eetV = Math.max(s.eetV, 30); if (s.inHuid) { if (s.flop) { g.vd = 0; g.basis = 0; g.gang = g.gangen[0]; g.D = gangDiepte(g.gang); s.y = 0.5; s.flop = 0; ev('poort', { i: g.i, frac: g.hp / g.max }); } huid(g, 1.35); } }
  // Opgerold als een bal door de zwam, in zijn EIGEN boog: hij volgt geen gang. Waar al vlees weg is, is gewoon lucht: niets remt, maar hij valt er wel.
  // Vers vlees remt hem per meter af (en maakt het vallen stroperig), tot hij nog even vooruit kruipt en blijft steken.
  // de steel heeft negen verdiepingen van 21 m; op elke verdieping vreet je je eigen gang, en die blijft ook liggen
  function drill(dt) { const b = s.inHuid ? 0 : gates[s.gate].basis; s.y -= b; s.lok = b; drillStap(dt); s.y += b; s.lok = 0; }
  function drillStap(dt) {
    const g = gates[s.gate]; s.vy = 0;
    if (s.vx <= 0) {
      s.vx = 0; s.eetV = 0; s.vast += dt;
      if (s.inHuid) {      // plat als een pannenkoek tegen de huid: even plakken, dan omlaag glijden, en onderaan valt hij achterover
        if (s.vast > PLAK_T && !s.flop) { s.wy = Math.max(-26 - s.y * 1.2, s.wy - (60 + 2 * s.y) * dt); s.y += s.wy * dt; if (s.y <= 0) { s.y = 0; s.wy = 0; s.flop = s.vast; ev('flop'); } }
        if (s.flop && s.vast > s.flop + 0.7) end('wal'); return;
      }
      if (s.achter && !s.flop && s.vast > PLAK_T) { s.flop = s.vast; ev('flop'); }      // plat tegen de binnenkant geplakt, daarna klapt hij achterover zijn eigen gang in
      if (s.vast > (s.achter ? PLAK_T + 0.8 : 0.7)) end('wal'); return;
    }
    if (s.inHuid) return;
    if (s.tel > 0) s.tel -= dt; const vers = s.tel > 0; let bodem = false;
    // in vers vlees schiet hij soms ineens in een bocht omhoog of omlaag weg
    if (vers && !s.bocht && s.x > s.bochtX && s.vx > KLEM) { s.bochtX = s.x + 16 + R3() * 18; if (R3() < ZWAM.BOCHT) { const op = R3() < 0.5 ? s.y < RMAX - 6 : s.y < 6.5, ruim = op ? RMAX - s.y : s.y - 0.5, h = ZWAM.HELLING * (0.7 + 0.3 * R3()), L = Math.min(18 + R3() * 26, ruim * Math.PI / 2 / h); s.bocht = { k: op ? h : -h, x: s.x, L }; s.bochtX += L; ev('bocht', { op, x: s.x, y: g.basis + s.y }); } }
    if (s.bocht) { const u = (s.x - s.bocht.x) / s.bocht.L; if (u >= 1 || s.y >= RMAX + 0.4 && s.bocht.k > 0) s.bocht = null; else s.wy = s.bocht.k * Math.sin(Math.PI * Math.max(0.04, u)) * Math.min(s.vx, BAL_MAX) * XK; }
    else if (vers) s.wy -= (VLEES_G + VLEES_REM * s.wy) * dt; else s.wy -= BAL_G * dt;
    s.y += s.wy * dt; if (s.y > RMAX + 0.5) { s.y = RMAX + 0.5; s.wy = Math.min(s.wy, 0); }
    if (s.y <= 0.5) {      // op de bodem kaatst hij weer omhoog, zolang er nog vaart in zit
      const v = -s.wy, op = s.vx > KLEM && REGEL.kaats > 0; s.y = 0.5; bodem = true; s.wy = op ? clamp(9 + v * 0.8, 15, 25) * REGEL.kaats : v > 3.5 ? v * KETS : 0; if (op || v > 7) ev('rolstuit', { v: Math.max(v, op ? 10 : 0), op }); }
    s.eetV = Math.min(s.vx, BAL_MAX); const stap = s.eetV * dt * XK; s.x += stap; if (bodem) s.vx -= ROL * stap;
    const c = Math.floor((s.x + BEK - g.x) / KOL), rij = clamp(Math.round(s.y - 0.5), 0, RMAX); s.kol = c;
    if (c < g.n) {
      const nieuw = (BITS << rij) & ~g.gang[c];
      if (nieuw && c === g.n - 1 && s.vx * Math.sqrt(bijt(g.i)) < ZWAM.EIND[g.i]) {      // de achterkant: heb je daar geen vaart genoeg meer, dan klap je er van binnen plat tegenaan
        s.traag = Math.round(kmh(s.vx)); s.vx = 0; s.wy = 0; s.flop = 0; s.bocht = null; s.achter = true; meet(g); ev('vast', { i: g.i, huid: true, achter: true, frac: g.hp / g.max }); return; }
      if (nieuw) { s.happen++;
        for (const [zc, zr] of ZAKKEN[g.i] || []) if (zc === c && Math.abs(zr - rij - 1) <= 2 && !(g.gang[c] >>> zr & 1)) { if (!(g.gang[c] >>> Math.max(0, zr - 1) & 7)) { const m = Math.round(ZAK_GELD[g.i] * Math.sqrt(st.coinMult) * st.schat); res.munten += m; ev('geldzak', { x: s.x, y: s.y, coins: m }); } }
        for (const d of diamanten(g.i, g.vd)) if (nieuw & diaRijen(d, c) && !diaWeg(d, g.gang)) { const m = Math.round(d.geld * Math.sqrt(st.coinMult) * st.schat); res.munten += m; ev('edelsteen', { x: g.x + d.x, y: g.basis + d.r, R: d.R, soort: d.soort, coins: m }); }
        let n = 0; for (let b = nieuw; b; b &= b - 1) n++; const kaal0 = g.gang[c] === 0, deel = n / HAP; g.gang[c] |= nieuw; s.tel = Math.min(0.5, KOL * 1.1 / Math.max(4, s.eetV)); let week = 1; for (const k in g.gangen) if (+k !== g.vd && g.gangen[k][c]) { week = 0.45; break; }      // heb je hier op een andere hoogte al gegeten, dan is het vlees slap geworden
        s.vx -= g.taai * KOL * deel * week / (st.gatePower * bijt(g.i)); res.gegeten += KOL * deel;
        let m = 2 * deel * WAARDE[g.i] * Math.sqrt(st.coinMult) * st.schat, sch = kaal0 && schatRij(g.i, c) >= 0; if (sch) m += 18 * WAARDE[g.i] * Math.sqrt(st.coinMult) * st.schat; s.eetRest += m; const heel = Math.floor(s.eetRest); s.eetRest -= heel; res.munten += heel; res.eetgeld += heel;
        ev('hap', { i: g.i, kolom: c, bits: nieuw, vers: deel, coins: heel, schat: sch });
      }
    }
    // te langzaam voor vers vlees? dan zit je meteen klem, op die plek: niet doorkruipen en niet wegzakken. De eerste happen lukken altijd.
    if (vers && s.vx < KLEM && s.happen >= 3) { s.vx = 0; meet(g); ev('vast', { i: g.i, huid: false, frac: g.hp / g.max }); return; }
    if (s.vx < KRUIP) { if (vers || bodem) { if (s.happen >= 3 || (bodem && !vers)) { s.vx = 0; meet(g); ev('vast', { i: g.i, huid: false, frac: g.hp / g.max }); return; } } s.vx = KRUIP; }
    if (s.x >= g.x + g.dik) uitZwam(g);
  }
  const meet = (g) => { if (!g.open) g.hp = Math.max(1, g.dik - Math.max(...Object.values(g.gangen).map(gangMeters))); };
  function uitZwam(g) {
    const eerste = !g.open, c = gateCoins(g.i, eerste); g.open = true; g.klaar = true; g.hp = 0; g.D = null; res.munten += c; res.poorten++; if (eerste) res.eieren++; plusDash(1, 1);
    s.x = g.x + g.dik; s.vx = Math.max(s.vx + (eerste ? 16 : 12), 42 + 5 * g.i); s.maxVx = Math.max(s.maxVx, s.vx); fly(eerste ? 44 : 38); s.gate = -1; ev('doorbraak', { i: g.i, eerste, coins: c });
  }
  /** admin: meteen verder in level n (1..5) */
  function naarLevel(n) {
    const g0 = GATES[n - 2]; if (!g0) return; const x = g0.x + g0.dik + 60;
    for (const g of gates) if (g.x < x) { g.seen = true; g.bonus = true; }
    for (const e of ents) e.alive = false; s.x = s.px = x; res.afstand = Math.max(res.afstand, x);
    nextBlub = x + 14; nextHelper = x + 110; nextStar = x + 40; nextAir = x + 45; for (let i = 0; i < nextSky.length; i++) nextSky[i] = x + 30 + i * 15; ev('naarlevel', { n });
  }
  /** deel van de dikte dat op jouw hoogte al open is (0..1) */
  function voortgang() { const g = gates[s.gate]; return g ? clamp((s.x + BEK - g.x) / g.dik, 0, 1) : 0; }
  /** de bom gaat altijd af zodra je eroverheen gaat: hoe hard je ook gaat (tussen twee stappen door), waar je ook op zit en waar je ook aan vastzit */
  function bommen() {
    const m = s.mode; if (m === 'schot' || m === 'boor' || m === 'maan' || m === 'einde' || m === 'gegeten' || s.ended || s.inHuid || (s.mijn && s.mijn.fase) || s.y > (m === 'vlieg' ? 3.4 : 4.4) || (m === 'worm' && s.y < -2.5)) return;
    for (const e of ents) { if (!e.alive || e.kind !== 'boembes') continue; const a = e.px - s.px, b = e.x - s.x, breed = e.hw + PAD + HULP_PAD + (s.dive ? HULP_DASH : 0); if (Math.abs(b) > breed && !(a > 0 && b < 0)) continue;
      if (m === 'vlieg' || m === 'ren' || m === 'smak' || m === 'web' || m === 'prik') { if (m === 'prik') prikLos(); if (s.mode !== 'vlieg') { setMode('vlieg'); s.val = 0; } useHelper(e); } else { if (m === 'slak') s.pv = s.vx; ritBom(e, m === 'slak' || m === 'kar' || m === 'egel' || m === 'worm'); } return; }
  }
  function collide() {
    if (s.mijn && s.mijn.fase) return;      // onder de grond kom je niemand tegen
    const down = s.vy <= 0, x = s.x, y = s.y; let landed = null;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i]; if (!e.alive || e.type === 'dorp') continue; const dx = Math.abs(e.x - x); if (dx > 4) continue;
      if (e.type === 'ster' && s.mode === 'kar' && e.rit) { if (dx < 1.5 && Math.abs(e.y - (y + 1.3)) < 1.4 + 0.15 * st.magneet) { e.alive = false; const c = Math.round(W() * st.coinMult * st.sterWaarde); res.munten += c; s.karG += c + coins(KAR_BILJET * karBuit(s.level)); s.raak++; ev('ster', { id: e.id, x: e.x, y: e.y, rit: s.raak }); } continue; }
      if (s.mode === 'worm') { if (e.type === 'ster' && e.rit && dx < 1.7 && Math.abs(e.y - (y + 1)) < 1.75 + 0.15 * st.magneet) { e.alive = false; const c = Math.round(W() * st.coinMult * st.sterWaarde), b = c + coins(KAR_BILJET * 0.5 * karBuit(s.level)); res.munten += c; s.wormG += b; s.raak++; ev('ster', { id: e.id, x: e.x, y: e.y, rit: s.raak }); } else if (e.type === 'blub' && y > -2.5 && dx < e.hw + 1.4 && e.y < y + 2.8 && e.y + e.h > y - 0.4) { kill(e, 'slak', 1.5); } continue; }
      if (e.type === 'zaad') continue;
      if (e.type === 'ster') { if (dx < 1.7 + st.magneet && Math.abs(e.y - (y + 0.8)) < 2.1 + st.magneet) { e.alive = false; res.munten += Math.max(1, Math.round((s.mode === 'vogel' && e.rit ? 3.4 : 2) * W() * st.coinMult * st.sterWaarde * (e.deel || 1) * (e.rijk || 1))); if (s.mode === 'vogel') { if (e.rit) s.raak++; s.vx += 0.35 * kracht() * (e.deel || 1); } ev('ster', { id: e.id, x: e.x, y: e.y, rit: s.mode === 'vogel' ? s.raak : 0 }); } continue; }
      if (e.kind === 'spin' && s.mode === 'vlieg' && !e.webStuk && s.turboT <= 0 && dx * dx + (y + 1 - e.y - WEB_Y) ** 2 < WEB_R * WEB_R) {      // dwars door zijn web: je breekt er gewoon doorheen en maakt je boog af, maar wel ingepakt
        e.webStuk = true; const vy = s.vy; setMode('web'); s.vy = vy < -40 ? -40 : vy; ev('web', { id: e.id, x, y }); return;
      }
      if (s.mode === 'web') { if (e.type === 'blub' && dx < e.hw + 0.9 && y < e.y + e.h && y + 2 > e.y) kill(e, 'slak'); continue; }
      if (s.mode === 'boor' || dx > e.hw + PAD + (e.eigen ? HULP_PAD + (s.dive ? HULP_DASH : 0) : 0)) continue;
      if (e.kind === 'ballon') {      // knapt van elke kant voor geld; alleen als je erop landt krijg je een zet
        if ((s.mode === 'vlieg' || s.mode === 'vogel' || s.mode === 'pijl' || s.mode === 'raket' || s.mode === 'kanon') && y < e.y + e.h && y + 1.8 > e.y) { e.alive = false; const c = coins(22); if (s.mode === 'vlieg' && down) { s.vx += 4; fly(33 + st.wolk * 0.5); } s.combo++; s.lastHit = 'wolk'; ev('ballon', { id: e.id, x: e.x, y: e.y + 2.6, coins: c }); return; } continue;
      }
      if (e.kind === 'astro' || e.kind === 'ufo') {      // van elke kant raak voor geld; alleen als je erop landt krijg je een zet, bij de ufo ook flink vooruit
        if (s.mode !== 'boor' && y < e.y + e.h && y + 1.9 > e.y - (e.kind === 'ufo' ? 0.8 : 0.3)) { const U = e.kind === 'ufo'; e.alive = false; const c = coins(U ? 90 : 34); if (s.mode === 'vlieg' && down) { s.vx += U ? 12 : 4; fly(U ? 58 : 42); plusDash(1); } s.combo++; s.lastHit = 'wolk'; ev(e.kind, { id: e.id, x: e.x, y: e.y + 1.2, coins: c }); return; } continue;
      }
      if (NIEUW.has(e.kind)) {      // boven de oude maan: alles brengt je verder omhoog, van welke kant je het ook raakt
        if ((s.mode === 'vlieg' || s.mode === 'vogel' || s.mode === 'pijl' || s.mode === 'raket' || s.mode === 'kanon') && y < e.y + e.h && y + 1.9 > e.y - 0.3) {
          const k = e.kind, vlieg = s.mode === 'vlieg', dash = !!s.dive, op = Math.max(0, s.vy), c = coins(k === 'aster' ? (dash ? 520 : 340) : 90); e.alive = false; s.combo++; s.lastHit = 'wolk'; const y1 = s.y;
          if (vlieg) { s.vx += { aster: 5, rog: 16, sterkwal: 5, portaal: 6, maanling: 8 }[k]; fly(op * 0.4 + ({ aster: 38, rog: 48, sterkwal: 62, portaal: 44, maanling: 45 }[k]) * (dash ? 1.12 : 1)); s.vy = Math.min(s.vy, 104); plusDash(k === 'maanling' ? 2 : 1); if (k === 'portaal') { s.y = Math.min(PLANEET - 70, s.y + 80); s.py = s.y; s.apex = s.y; } }
          ev(k, { id: e.id, x: e.x, y: e.y + e.h / 2, coins: c, dash, y1 }); return;
        } continue;
      }
      if (e.kind === 'bolkikker') {      // BOEM: waar je hem ook raakt, je schiet omhoog
        if (s.mode === 'vlieg' && y < e.y + e.h && y + 1.8 > e.y - (dx < 1.6 ? 3.2 : 0)) {
          e.alive = false; const lv = Math.max(1, hl.bolkikker || 0), P = (1 + 0.14 * (lv - 1) + st.band) * REGEL.band, dash = !!s.dive, kant = 'op';
          for (const o of ents) if (o.alive && o.type === 'blub' && Math.abs(o.x - e.x) < 6 && Math.abs(o.y - e.y) < 6) kill(o, 'knal');
          res.hulpjes++; res.hulp.bolkikker = (res.hulp.bolkikker | 0) + 1; miss = 0; lastHelpT = s.t; s.combo++;
          s.vx += 5 * P; fly((dash ? 60 : 52) + 4 * P + 1.2 * (lv - 1) + st.wolk);
          coins(6); s.lastHit = 'wolk'; ev('bolkikker', { id: e.id, x: e.x, y: e.y + 2.6, kant }); return;
        } continue;
      }
      if (e.kind === 'kwal') {
        if (s.mode === 'vlieg' && down && s.py >= e.y + 0.3 && y <= e.y + e.h) { const dash = !!s.dive; s.dive = 0; s.spin = false; if (e.n++ > 1) e.alive = false; s.vx += dash ? 5 : 3; contact((dash ? 50 : 38) + st.wolk, e.y + 1.2, 0.09); s.lastHit = 'wolk'; ev('kwal', { id: e.id, x: e.x, y: e.y, dash }); return; } continue;
      }
      if (e.type === 'wolk') {       // alleen van boven: kaatst je verder omhoog zonder vaart te kosten
        if (s.mode === 'vlieg' && down && s.py >= e.y + 0.3 && y <= e.y + e.h) { const dash = !!s.dive; s.dive = 0; s.spin = false; if (e.n++) { e.alive = false; } s.vx += dash ? 4 : 2.2; contact((dash ? 44 : 32) + st.wolk, e.y + 0.9, 0.07); s.lastHit = 'wolk'; ev('wolk', { id: e.id, x: e.x, y: e.y, dash }); return; } continue;
      }
      if (e.type === 'veer') { if (s.mode === 'vlieg' && down && s.py >= e.h - 0.5 && y <= e.h) { veerLand(e); return; } continue; }
      if (e.type === 'hulp') {
        if (e.kind === 'boembes' && (s.mode === 'kar' || s.mode === 'egel' || s.mode === 'slak' || (s.mode === 'worm' && y > -2.5)) && y < e.h + 1.2) { if (s.mode === 'slak') { s.pv = s.vx; ritBom(e); } else ritBom(e); continue; }
        if (s.mode === 'ren' && !e.fly && y < e.h) { s.mode = 'vlieg'; s.val = 0; }      // een hulpje op straat pikt je gewoon op
        if (s.mode !== 'vlieg') { if (e.kind === 'ei' && y < e.y + e.h && y + 1.7 > e.y) useHelper(e); continue; }
        if (e.fly ? (y < e.y + e.h + 0.5 && y + 1.9 > e.y - 0.4) : y < e.h + 0.3) { useHelper(e); if (s.mode !== 'vlieg' || e.kind === 'boembes') return; }
        continue;
      }
      // Blub
      if (s.mode === 'ren') continue;
      if (s.mode === 'kikker') { if (s.y > 0.5 && Math.abs(e.y - y - 0.6) < 2.2) kill(e, 'slak'); continue; }
      if (s.mode === 'pijl') { if (Math.abs(e.y - y) < 3) kill(e, 'vuur'); continue; }
      if (s.mode === 'onweer') continue; if (s.mode === 'bij') { if (e.y < y + 1.6 && e.y + e.h > y - 1.4) { kill(e, 'slak'); s.vx += 0.3 * kracht(); } continue; } if (s.mode === 'egel') { if (e.y < s.y + 3.6 + 1.2 * s.rolG && e.y + e.h > s.y) { kill(e, 'slak', 1.8); s.raak++; ritVaart(0.4 * kracht()); } continue; } if (s.mode === 'smak') { if (y < e.y + e.h && y + 1.7 > e.y) kill(e, 'slak'); continue; } if (s.mode === 'vogel' || s.mode === 'raket' || s.mode === 'kanon' || s.mode === 'spin') { if (Math.abs(e.y - y) < 2.4) kill(e, 'slak'); continue; }
      if (s.mode === 'kar') { if (Math.abs(e.y - y) < 2.2) { kill(e, 'slak', 0.25); ritVaart(0.55 * kracht()); ev('karraak', { x: e.x, y: e.y }); } continue; }      // spatten opzij; het geld zit in de biljetten
      if (s.mode === 'slak') { if (Math.abs(e.y - y) < 2.2) kill(e, 'slak'); continue; }
      if (e.kind === 'helm' && s.turboT <= 0 && s.mode === 'vlieg' && !s.dive) {      // van boven: vast op de stekels · van opzij tegen zijn harnas: alleen een tik
        if (down && y <= e.h && y > 1.7) { prikVast(e); return; } if (y > 1.7) continue;
      }
      if (s.dive === 2 || (s.spin && down)) { if (y <= e.y + e.h * (e.fly ? 1 : 0.6) && y > e.y - 1.7) { if (s.spin && !s.dive) { s.auto = false; s.diveY = s.apex; } landed = e; break; } continue; }
      if (y <= e.y + e.h + 0.15 && y + 1.5 > e.y) {
        if (down) { if (!landed || dx < Math.abs(landed.x - x)) landed = e; } else if (e.fly || s.turboT > 0) kill(e, 'tik'); else if (y < e.h * 0.7) { if (s.t - (s.voet || 0) < 0.16 && !BLUBS[e.kind].hard) { kill(e, 'stuiter'); meter(1 / 14); } else { landed = e; } }      // van de grond tegen iemand aan: over hem heen, niet erdoor
      }
    }
    if (landed) { if (s.dive === 2 || s.spin) diveLand(landed); else bounceBlub(landed); return; }
    if (s.mode === 'vlieg' && s.y <= 0 && s.vy <= 0) { s.y = 0; if (s.dive === 2) diveLand(null); else { s.spin = false; hitGround(); } }
  }
  const veerDiep = (q) => Math.sin(Math.PI * Math.pow(q, 0.72));      // snel omlaag, krachtig omhoog
  function landX() {   // geschatte landingsplek
    const v = s.vy, h = Math.max(0, s.y); if (!s.dive && (h > 14 || v > 34)) { let y = h, u = v, T = 0; while (y > 0 && T < 14) { u = Math.max(V_TERM, u - (u > 0 ? omhoogG(y) : G_DOWN) / 20); y += u / 20; T += 1 / 20; } return s.x + s.vx * XK * T; } return s.x + s.vx * XK * ((s.dive ? h / DASH_V : v > 0 ? v / G_UP + Math.sqrt(2 * (h + v * v / (2 * G_UP)) / G_DOWN) : (v + Math.sqrt(v * v + 2 * G_DOWN * h)) / G_DOWN));
  }
  // wie achter een poort staat, wacht daar tot jij erdoor komt (anders is de weg erna leeg)
  const wacht = () => { for (const g of gates) if (s.x < g.x + g.dik - 6) return g.x + g.dik - 2; return Infinity; };
  const sterMee = (v) => Math.max(0, v - 70) * 0.75;
  function moveEnts(dt, idle) {
    let w = 0; const v = s.gate >= 0 && s.inHuid && s.vx <= 0 ? 15 : Math.max(0, s.vx), glad = Math.min(1, dt * 5);
    if (!idle && s.mode !== 'einde' && s.mode !== 'boor') { const w = wacht(); if (nextBlub < w) nextBlub += (v - verschil(v, MEE)) * dt * XK; if (nextAir < w) nextAir += (v - verschil(v, MEE_LUCHT)) * dt * XK; for (let i = 0; i < nextSky.length; i++) if (nextSky[i] < w) nextSky[i] += (v - verschil(v, 0.35)) * dt * XK; if (nextStar < w) nextStar += sterMee(v) * dt * XK; }
    const grens = wacht();
    // val je bijna stil, dan krijgt iedereen op straat het door: ze zetten het op een sprinten en rennen door, ook als jij al ligt
    s.bang = !idle && s.t > 1.5 && s.mode === 'einde' && !s.inHuid; const sjok = s.mode === 'ren' || s.hopje;      // sjok je zelf, dan is ook het volk op: zo kun je ze inhalen
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (e.alive) {
        if (e.x < s.x - DESPAWN) { if (e.type === 'hulp') { miss++; ev('weg', { id: e.id, etype: 'hulp' }); } else ev('weg', { id: e.id, etype: e.type }); e.alive = false; }
        else if (e.type === 'ster') { if (!idle && !e.rit && e.x < grens && e.x > s.x - 4 && v > 70 && !nearGate(e.x)) e.x += sterMee(v) * dt * XK; }      // bij enorme vaart drijft het geld met je mee, anders flitst het voorbij
        else if (!idle) {       // voor het schot staan ze uitdagend klaar
          if ((e.type === 'blub' && !e.eigen) || (e.type === 'wolk' && !e.eigen)) { const m = e.type === 'wolk' ? 0.35 : e.fly ? MEE_LUCHT : MEE, want = e.x > grens ? 0 : clamp(v - verschil(v, m * e.mee * (e.wie !== undefined ? 1 + 0.10 * Math.sin(s.t * 1.3 + e.ph) : 1)), Math.min(e.run, v * 0.8 + 1), v + 8), ren = s.bang && e.type === 'blub' && !e.fly, brand = s.brand > 0 && !e.fly && e.type === 'blub'; if (e.vx > -1) e.vx += ((ren ? 15 + 5 * e.mee : sjok && !e.fly && e.type === 'blub' ? REN.VOLK + 0.5 * Math.sin(e.ph) : want + (brand ? 9 * Math.sin(s.t * 3.1 + e.ph) + 3 : 0)) - e.vx) * glad; }
          const rust = e.eigen && e.x > grens;
          // buiten beeld kiest hij een tempo dat bij jouw vaart past (zo zie je hem lang genoeg); eenmaal in beeld ligt dat vast
          if (e.eigen && !e.vast) { if (e.x < s.x + BEELD) e.vast = true; else if (!rust) e.vx += (tempo(v) - e.vx) * glad; } else if (e.eigen && !rust && e.vx > 4) e.vx -= (e.vx - 4) * MOE * dt;
          if (e.wie !== undefined && !idle) for (let j = 0; j < ents.length; j++) { const q = ents[j]; if (q !== e && q.wie !== undefined && q.alive) { const d = e.x - q.x; if (d > -1.5 && d < 1.5) e.x += (d < 0 || (d === 0 && e.id < q.id) ? -1 : 1) * 2.2 * dt; } }      // niet precies in elkaar lopen
          if (e === s.prik) { e.vx = s.vx; e.x = s.x; } else if (!rust) e.x += e.vx * dt * XK; if (s.prik && e !== s.prik && e.type === 'blub' && !e.eigen && !e.fly && Math.abs(e.x - s.x) < 2.3) e.x += (e.x < s.x ? -16 : 16) * dt;      // wie te dicht bij de tol komt, stuift opzij
          if (e.fly) e.y = e.type === 'hulp' ? e.y0 + Math.sin(s.t * 2.2 + e.ph) * GOLF : e.y0 + Math.sin(s.t * 5 + e.ph) * 0.4;
          const g = nearGate(e.x); if (g && e.vx > 0 && e.px < g.x) {       // niemand rent de zwam in: buiten beeld wachten ze, en zodra je het ziet rennen ze zich te pletter tegen de huid
            const stop = g.x - 3 - e.ph * 2.2; if (e.type === 'blub' && e.kind !== 'gulle' && s.x > g.x - 36 && (s.mode !== 'einde' || s.inHuid)) { if (e.x > g.x - 1.1) { e.x = g.x - 1; kill(e, 'muur', 2); } }
            else if (e.x > stop) e.x = Math.min(g.x - 1.5, Math.max(stop, e.x - e.vx * dt * XK));
          }
        }
      }
      if (e.alive) ents[w++] = e; else free.push(e);
    }
    ents.length = w;
  }
  for (const g of gates) g.bonus = false;
  spawn();
  return { s, ents, events, gates, portier, res, stats: st, step, tap, druk, launch, voortgang, landX, kans, mijnY, karVol, wormVol, loop, haalK, slakHoek, addTest: (type, kind, x, y) => add(type, kind, x, y, type === 'veer' ? VEREN[+kind[4]] : (type === 'blub' ? BLUBS : HELPER_DEF)[kind], 0) };
}
/** geld voor de afgelegde afstand (los van Blubs) */
export function distanceCoins(res, st) { let som = 0, van = 0; WAARDE.forEach((w, i) => { const tot = i < GATES.length ? GATES[i].x + GATES[i].dik : 1e9; som += Math.max(0, Math.min(res.afstand, tot) - van) * w; van = tot; }); return Math.round(som / 36 * Math.sqrt(st.coinMult) * st.reis * REGEL.geld); }
