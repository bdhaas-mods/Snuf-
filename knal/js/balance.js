// balance.js — alle getallen van SNUF KNALT!. Puur (geen three, geen DOM), ook gebruikt door tests/sim.mjs.
import { REGEL } from './regel.js';
export const MAX_LEVEL = 9;
// Prijstrap: elk niveau is 4 tot 8 keer zo duur als het vorige (prijs = base × TRAP[niveau]).
export const TAND_TRAP = [1, 2.5, 6, 14, 32];
export const TRAP = [1, 8, 60, 400, 2200, 11000, 52000, 235000, 1e6];
// topsnelheid: elke oude stap is in tweeën geknipt (samen even duur), en daarna gaat het nog zeven stappen door
export const SNEL_TRAP = [...TRAP.flatMap((p) => [p * 0.35, p * 0.65]), 1.4e6, 2e6, 2.9e6, 4.2e6, 6e6, 9e6, 13e6];
// Wat geld waard is per gebied: voorbij elke Reuzenzwam levert alles veel meer op.
export const WAARDE = [1, 5, 28, 150, 800, 4000];

// ---------- upgrades (winkel) ----------
// effect(l): korte tekst voor de winkelkaart bij niveau l
export const UPGRADES = [
  // lancering: je schot, de portier en wat hij oplevert
  { id: 'steel', naam: 'Tough Stem', kort: 'You launch harder.', max: 9, base: 400, op: 0, groep: 'lancering' },
  { id: 'bril', naam: 'Aiming Goggles', kort: 'Wider gold on the meter.', max: 9, base: 700, op: 300, groep: 'lancering' },
  { id: 'pijl', naam: 'Steady Hand', kort: 'The arrow on the meter moves slower.', max: 6, base: 1500, op: 1200, groep: 'lancering' },
  { id: 'ram', naam: 'Ram Head', kort: 'More damage to the gatekeeper.', max: 9, base: 1200, op: 1600, groep: 'lancering' },
  { id: 'start', naam: 'High Arc', kort: 'You fly higher after the gatekeeper.', max: 9, base: 1500, op: 3000, groep: 'lancering' },
  { id: 'stoot', naam: 'Shield Breaker', kort: 'Shields take damage too.', max: 6, base: 2000, op: 4400, groep: 'lancering' },
  { id: 'vuist', naam: 'Sledgehammer', kort: 'Direct hits give more speed.', max: 9, base: 2500, op: 6000, groep: 'lancering' },
  { id: 'beloning', naam: 'Bounty Hunter', kort: 'More cash for a K.O.', max: 6, base: 3000, op: 7600, groep: 'lancering' },
  // stuiter: alles wat je omhoog houdt
  { id: 'laarzen', naam: 'Bounce Boots', kort: 'Bounce higher, lose less speed.', max: 9, base: 1000, op: 0, groep: 'stuiter' },
  { id: 'stuit', naam: 'Super Bounce', kort: 'Dash from high up, bounce back higher.', max: 9, base: 1050, op: 0, groep: 'stuiter' },
  { id: 'kussen', naam: 'Crash Pad', kort: 'Your first crashes on the ground are free.', max: 4, base: 2500, op: 3400, groep: 'stuiter' },
  { id: 'wolk', naam: 'Cloud Steps', kort: 'Clouds bounce you higher.', max: 6, base: 2200, op: 5000, groep: 'stuiter' },
  { id: 'boei', naam: 'Life Buoy', kort: 'Saves you once when the spores catch you.', max: 5, base: 6000, op: 8800, groep: 'stuiter' },
  // vaart: snelheid maken, dashen en snelheid houden (ook in de Reuzenzwam)
  { id: 'sjaal', naam: 'Wind Scarf', kort: 'Raises your top speed.', max: 25, trap: SNEL_TRAP, base: 1200, op: 0, groep: 'vaart' },
  { id: 'neus', naam: 'Dash Power', kort: 'More dashes, wider impact.', max: 9, base: 1500, op: 1800, groep: 'vaart' },
  { id: 'muts', naam: 'Slick Cap', kort: 'You slide on when you hit the ground.', max: 9, base: 850, op: 800, groep: 'vaart' },
  { id: 'laad', naam: 'Fast Charger', kort: 'Your dash recharges faster.', max: 9, base: 1500, op: 2400, groep: 'vaart' },
  { id: 'wortel', naam: 'Chomp Jaws', kort: 'Go deeper into the Giant Shroom.', max: 9, base: 1100, op: 2200, groep: 'zwam' },
  { id: 'dreun', naam: 'Thunder Dash', kort: 'A good dash gives more speed.', max: 9, base: 2000, op: 3800, groep: 'vaart' },
  { id: 'zolen', naam: 'Steel Soles', kort: 'Less time stuck on a spike helmet.', max: 5, base: 2500, op: 5800, groep: 'vaart' },
  { id: 'meewind', naam: 'Tailwind', kort: 'Fly high and the wind pushes you faster.', max: 9, base: 3000, op: 6800, groep: 'vaart' },
  // geld: wat je vlucht oplevert
  { id: 'smulzak', naam: 'Deep Pockets', kort: 'More cash per runner.', max: 9, base: 900, op: 0, groep: 'geld' },
  { id: 'magneet', naam: 'Cash Magnet', kort: 'Cash in the air comes to you.', max: 9, base: 800, op: 600, groep: 'geld' },
  { id: 'ster', naam: 'Fat Stacks', kort: 'Cash in the air is worth more.', max: 9, base: 1350, op: 2000, groep: 'geld' },
  { id: 'reis', naam: 'Mileage Pay', kort: 'More cash for your distance.', max: 9, base: 1500, op: 2800, groep: 'geld' },
  { id: 'kas', naam: 'Combo Cash', kort: 'A high combo gives more cash.', max: 9, base: 2000, op: 4000, groep: 'geld' },
  { id: 'goud', naam: 'Gold Rush', kort: 'More Golden Shrooms on the road.', max: 6, base: 3000, op: 5400, groep: 'geld' },
  { id: 'bonus', naam: 'Bonus Board', kort: 'Bigger bonus on the results board.', max: 6, base: 4000, op: 6400, groep: 'geld' },
  { id: 'schat', naam: 'Treasure Digger', kort: 'More cash from the Giant Shroom.', max: 6, base: 5000, op: 8000, groep: 'zwam' },
  // hulpjes: staan bij de hulpjes zelf
  // per zwam een eigen gebit: alleen voor die ene zwam, en daar doet het veel
  { id: 'tand1', naam: 'Fresh Fangs', kort: 'Easier through Giant Shroom 1.', max: 5, base: 1500, op: 2000, trap: TAND_TRAP, groep: 'zwam' },
  { id: 'tand2', naam: 'Iron Fangs', kort: 'Easier through Giant Shroom 2.', max: 5, base: 12000, na: 1, trap: TAND_TRAP, groep: 'zwam' },
  { id: 'tand3', naam: 'Glow Fangs', kort: 'Easier through Giant Shroom 3.', max: 5, base: 90000, na: 2, trap: TAND_TRAP, groep: 'zwam' },
  { id: 'tand4', naam: 'Frost Fangs', kort: 'Easier through Giant Shroom 4.', max: 5, base: 550000, na: 3, trap: TAND_TRAP, groep: 'zwam' },
  { id: 'tand5', naam: 'Ember Fangs', kort: 'Easier through Giant Shroom 5.', max: 5, base: 3000000, na: 4, trap: TAND_TRAP, groep: 'zwam' },
  { id: 'klaver', naam: 'Lucky Clover', kort: 'Helpers show up more often.', max: 9, base: 1000, op: 400, groep: 'hulpjes' },
  { id: 'oog', naam: 'Long Reins', kort: 'Helpers carry you further.', max: 9, base: 1600, op: 2600, groep: 'hulpjes' },
  { id: 'band', naam: 'Strong Bond', kort: 'Helpers help you harder.', max: 9, base: 2600, op: 4800, groep: 'hulpjes' },
  { id: 'mand', naam: 'Egg Hunter', kort: 'More eggs along the way.', max: 5, base: 7500, op: 7200, groep: 'hulpjes' },
];
// tabs in de winkel, op volgorde van je vlucht; in 'hulpjes' liggen ook de HELPERS zelf
export const GROEPEN = [['lancering', 'Launch'], ['stuiter', 'Bounce'], ['vaart', 'Speed'], ['zwam', 'Shrooms'], ['geld', 'Cash'], ['hulpjes', 'Helpers']];
export const UPGRADE_IDS = UPGRADES.map(u => u.id);
const U = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

/** nette prijs: twee à drie cijfers die ertoe doen */
const net = v => { const m = Math.pow(10, Math.max(1, Math.floor(Math.log10(v)) - 1)); return Math.round(v / m * 2) / 2 * m; };
/** prijs om van `level` naar level+1 te gaan (null = maximaal) */
export function price(id, level) { const u = U[id]; return !u || level >= u.max ? null : net(u.base * (u.trap || TRAP)[level] * REGEL.prijs); }

// ---------- hulpjes ----------
// niveau 0 = nog niet ontgrendeld, 1 = ontgrendeld, 2..12 = elf verbeteringen
export const HELPER_MAX = 12;
/** hoe sterk een niveau in de vlucht telt: elke stap merk je, het hoogste is ruim twee keer zo ver als het oude maximum (4) */
export const hulpKracht = l => l > 0 ? 1 + 0.6 * (l - 1) : 0;
export const HELPERS = [
  { id: 'boembes',   naam: 'Bomber',      kort: 'Land on him: BOOM, way up!',         start: 1, thuis: 0, prijzen: [0, 2500, 30000, 330000] },
  { id: 'bolkikker', naam: 'Bloated Frog', kort: 'Hit him anywhere: sky high!', start: 1, thuis: 0, prijzen: [0, 3000, 35000, 360000] },
  { id: 'walvis',    naam: 'Cloud Whale', kort: 'Swims way up high. Tap fast: he blows you to the stars!', start: 0, thuis: 3, na: 3, prijzen: [900000, 1800000, 10000000, 55000000] },
  { id: 'gulle',     naam: 'Golden Shroom', kort: 'Stuffed with cash.',                      start: 1, thuis: 0, prijzen: [0, 2000, 25000, 300000] },
  // thuis = in dat gebied komt hij het vaakst langs. op = zo ver moet je ooit gekomen zijn; na = na die zwam in de winkel (gratis = dan krijg je hem cadeau)
  { id: 'raketslak', naam: 'Rocket Snail',   kort: 'Load him up, tap to fire, hold on!',       start: 0, thuis: 0, op: 0,    prijzen: [1250, 9000, 100000, 900000] },
  { id: 'geldkar',   naam: 'Cash Cart',     kort: 'Mine coaster! Tap to jump the gaps and grab the cash.', start: 0, thuis: 0, op: 600,  prijzen: [2500, 14000, 150000, 1350000] },
  { id: 'kanonkrab', naam: 'Cannon Crab',   kort: 'Tap: you fly where the barrel points.',  start: 0, thuis: 0, op: 1400,  prijzen: [4000, 18000, 200000, 1800000] },
  { id: 'bij',       naam: 'Rodeo Bee',   kort: 'Slap her as fast as you can: higher and faster!', start: 0, thuis: 1, na: 1, gratis: true, prijzen: [12000, 30000, 350000, 3000000] },
  { id: 'kikker',    naam: 'Bullfrog',      kort: 'Tap right when he lands: bigger leaps!', start: 0, thuis: 1, na: 1, prijzen: [15000, 40000, 300000, 2300000] },
  { id: 'vuurvogel', naam: 'Firebird',   kort: 'Hold: wings out. Let go: he dives and gains speed!', start: 0, thuis: 1, na: 1, prijzen: [35000, 90000, 600000, 4500000] },
  { id: 'hemelpijl', naam: 'Skyrocket',   kort: 'Tap on green to go higher, three times!',      start: 0, thuis: 2, na: 2, gratis: true, prijzen: [90000, 200000, 1000000, 7000000] },
  { id: 'spin',      naam: 'Swing Spider', kort: 'Let go before it eats you!',           start: 0, thuis: 2, na: 2, prijzen: [120000, 300000, 1800000, 12000000] },
  { id: 'worm',      naam: 'Tunnel Worm', kort: 'Hold to dive, let go to leap out.',          start: 0, thuis: 2, na: 2, prijzen: [250000, 600000, 3500000, 22000000] },
  { id: 'onweer',    naam: 'Storm Cloud', kort: 'Tap: lightning strikes the crowd below!', start: 0, thuis: 3, na: 3, gratis: true, prijzen: [600000, 1200000, 7000000, 45000000] },
  { id: 'pluis',     naam: 'Fluff',       kort: 'Rainbow turbo: good dashes make it last.', start: 0, thuis: 3, na: 3, prijzen: [1200000, 2500000, 14000000, 70000000] },
  { id: 'egel',      naam: 'Roller Hog',  kort: 'Rolls through everyone. Tap to jump!', start: 0, thuis: 4, na: 4, gratis: true, prijzen: [3000000, 6000000, 30000000, 150000000] },
];
export const HELPER_IDS = HELPERS.map(h => h.id);
const H = Object.fromEntries(HELPERS.map(h => [h.id, h]));
/** prijs om hulpje van `level` naar level+1 te brengen; level 0 -> ontgrendelen (null = maximaal) */
// prijzen = [ontgrendelen, eerste verbetering, _, oud eindbedrag]; daartussen loopt het vloeiend op tot 40 keer dat eindbedrag
export function helperPrice(id, level) { const h = H[id]; if (!h || level >= HELPER_MAX) return null; const p = h.prijzen; return net((level < 1 ? p[0] : p[1] * Math.pow(p[3] * 40 / p[1], (level - 1) / (HELPER_MAX - 2))) * REGEL.prijs); }
export const unlockPrice = id => helperPrice(id, 0);
export function gulleCoins(l) { return l > 0 ? Math.round(50 * Math.pow(1.71, l - 1)) : 0; }

// metertje op de raket: halve breedte van groen en van oranje, als deel van de cirkel (0 = bovenaan); omwentelingen per seconde per knal
export const METER_GROEN = 0.075, METER_ORANJE = 0.175, METER_TEMPO = [0.80, 0.98, 1.18];
// Rodeobij: elke tik geeft grip, de grip lekt weg; op nul word je eraf gesmeten
export const bijBuit = l => 0.7 + 0.3 * l, BIJ_TIJD = l => 4.4 / (1 + 0.05 * (l - 1)), BIJ_TIK = 0.17, bijLek = 0.60, karTijd = l => 3.3 + 0.2 * l, karBuit = l => 0.9 + 0.2 * l;

// ---------- formules ----------
export function launchSpeed(n) { return 40 + 3.2 * n + 0.42 * n * n; }      // net als de topsnelheid: elke stap doet meer dan de vorige
export function blubLoss(l) { return Math.pow(0.885, l); }
const GROND = 1.45;      // vaart verlies je alleen op de grond (en een tikje op een hoofd): de grond telt dus zwaar
export function groundLoss(l) { return Math.pow(0.895, l); }
export function maxDives(l) { return 3 + (l >= 1) + (l >= 3) + (l >= 5) + (l >= 7) + (l >= 9); }
export function diveRadius(l) { return 2.5 + 0.22 * l; }
export function coinMult(l) { return Math.pow(1.5, l); }
export function maxSpeed(l) { return 46 + 6.2 * l; }
/** niveau 0..25 → topsnelheid (m/s): begint laag en elke stap doet meer dan de vorige */
export const topSnelheid = (n) => 37 + 3.6 * n + 0.1008 * n * n;
/** vaart in m/s → de km/u op de teller. Zonder upgrade 65 (zoals het origineel begint), dan per niveau eerst 10 erbij, halverwege zo'n 50, op het eind ruim 200 (top: 2000) */
export const kmh = (v) => { if (v <= 37) return Math.max(0, v) * 65 / 37; const n = (-3.6 + Math.sqrt(12.96 + 0.4032 * (v - 37))) / 0.2016; return 65 + 10 * n + 0.1078 * n * n * n; };
export function gatePower(l) { return 1 + 0.3 * l; }
// stekelhelm: zo lang zit je vast (s) en zoveel van je vaart ben je kwijt, per niveau van Stalen Zolen
export const prikTijd = l => 0.36 + 1.09 * (1 - l / 5), prikVerlies = l => 0.04 + 0.32 * (1 - l / 5);
export function helperGap(l) { return Math.pow(0.845, l); }

// ---------- poppetjes ----------
export const CHARACTERS = [
  { id: 'snuf', naam: 'Snuf', kracht: 'His dash hits extra wide.', start: true },
  { id: 'pip',  naam: 'Pip',  kracht: 'Out of dashes? Tap for an extra jump.', mijlpaal: { type: 'afstand', waarde: 3200, tekst: 'Fly 3,200 meters' } },
  { id: 'kwak', naam: 'Kwak', kracht: 'His tongue pulls runners toward him.', mijlpaal: { type: 'later', waarde: 0, tekst: 'Coming in part 2' }, later: true },
];

// ---------- wereld ----------
export const ZONES = [
  { id: 'dorp',   naam: 'Shroomville Outskirts', van: 0 },
  { id: 'woud',   naam: 'Whisperwood',     van: 2695 },
  { id: 'moeras', naam: 'Glowing Swamp',      van: 7700 },
  { id: 'vorst',  naam: 'Frostcap Peaks',     van: 13100 },
  { id: 'gloed',  naam: 'Ember Hollow',       van: 18900 },
];
// Reuzenzwammen (zie REUZENZWAM.md). x = voorkant van de huid, dik = meters vlees. De huid is elke vlucht heel, de gang die je eet blijft.
// huid = stevigheid van de huid, taai = vaart (m/s) die een meter vers vlees kost; allebei gedeeld door gatePower (Vreetkaken)
export const KOL = 2, RIJ = 1, RIJEN = 24, HAP = 3;      // m per kolom, m per rij, aantal rijen, hoogte van je gang in rijen
// nodig = zo hard (km/u) moet je minstens gaan om door de huid te knallen; een verse dash of turbo scheelt een kwart
// ---- de sporenmuur (de Grote Nies): rolt achter iedereen aan. V = vaart per gebied (zelfde maat als vx), START = zo ver achter je begint hij, HIJG = hoe verder je voorligt, hoe harder hij zijn best doet (m/s per meter), LAAG = dikte van een laag, TOP = hoogte: tot aan de maan
export const MUUR = { V: [24, 37, 48, 57, 62, 62], TOPDEEL: 0.56, START: 70, INHAAL: 9, HIJG: 0.011, MAX: 7, EERST: 98, LAAG: 23, TOP: 604, SLUIP: 15, SJOK: 12, GROEI: 0.006, TOPGROEI: 0.6 };      // EERST = lengte van de eerste, lange laag; LAAG = de lagen daarna
MUUR.RAND = [0, 0, MUUR.EERST, MUUR.EERST + MUUR.LAAG, MUUR.EERST + 2 * MUUR.LAAG];
/** EIND = zoveel vaart (m/s) moet je aan het eind van de zwam nog over hebben, anders klap je binnenin plat tegen de achterkant. Bocht: kans en grootste helling van een bocht in het vlees */
export const WORM = { REL: 13, GROND: 30 };      // onder de grond graaft alles met je mee: geld, diamanten en stenen komen altijd met REL m/s op je af, hoe hard je ook gaat; de aarde zelf schuift hooguit met GROND m/s voorbij
export const ZWAM = { EIND: [17, 21, 26, 32, 39], BOCHT: 0.8, HELLING: 0.5 };
export const GATES = [
  { x: 2600,  dik: 130, huid: 12, nodig: 175, taai: 0.40, naam: 'The First Giant Shroom' },
  { x: 7600,  dik: 130, huid: 34, nodig: 260, taai: 2.0, naam: 'The Old Giant Shroom' },
  { x: 13000, dik: 130, huid: 54, nodig: 330, taai: 5.4, naam: 'The Glowing Giant Shroom' },
  { x: 18800, dik: 130, huid: 70, nodig: 390, taai: 12, naam: 'The Frozen Giant Shroom' },
  { x: 25000, dik: 130, huid: 90, nodig: 440, taai: 24, naam: 'The Ember Giant Shroom' },
];
// grote geldzakken in het vlees: vaste plek (kolom, rij), één keer te pakken
export const ZAKKEN = [[[29, 5]], [[20, 9], [48, 4]], [[25, 5], [52, 10]], [[17, 8], [44, 4]], [[22, 4], [51, 9]]], ZAK_GELD = [500, 6000, 80000, 450000, 2500000];
export const ZWAM_HX = 484, VERDIEP = 21, VERDIEPEN = 24;      // zoveel hoger is de steel dan één verdieping: samen met de hoed is een Reuzenzwam ruim 560 m hoog, net onder de maan (600). Hij heeft 24 verdiepingen van 21 m
/** diamanten in het vlees: per verdieping k (21 m) een paar, hoe hoger hoe groter en hoe meer waard. x = meters in de zwam, r = midden in rijen, R = halve breedte */
const DIA = {};
export function diamanten(i, k) {
  return DIA[i * 100 + k] ||= (k ? [0.27, 0.72] : [0.62]).map((f, n) => {
    const h = (q) => { const v = Math.sin((i * 31 + k * 7 + n * 3 + q) * 12.9898) * 43758.5453; return v - Math.floor(v); }, hoog = (k + (k ? 0.45 * n : 0)) * 10 / VERDIEPEN, R = 1.15 + 0.42 * hoog, r = k ? R + 2.5 + h(1) * (19 - 2 * R) : 17;
    return { x: Math.max(25.5 + R, Math.min(GATES[i].dik - 25.5 - R, (f + (h(2) - 0.5) * 0.24) * GATES[i].dik)), r, R, soort: (k + n + i) % 3, geld: Math.round(ZAK_GELD[i] * 0.8 * (1 + 0.55 * hoog + 0.11 * hoog * hoog)) };
  });
}
/** welke rijen van kolom c deze diamant vult (bits) */
export function diaRijen(d, c) { const u = Math.abs(c * KOL + KOL / 2 - d.x) / d.R; if (u > 1) return 0; const h = d.R * Math.min(1, 1.35 - u); let m = 0; for (let r = 0; r < RIJEN; r++) if (Math.abs(r + 0.5 - d.r) <= h) m |= 1 << r; return m; }
/** heeft een gang deze diamant al geraakt? */
export function diaWeg(d, gang) { for (let c = Math.max(0, Math.floor((d.x - d.R) / KOL)); c <= (d.x + d.R) / KOL && c < gang.length; c++) if (gang[c] & diaRijen(d, c)) return true; return false; }
export const kolommen = (i) => Math.ceil(GATES[i].dik / KOL);
/** rechte gang die voor deel f open is (oude opslag, tests) */
export function gangVan(i, f, rij = 3) { const g = new Uint32Array(kolommen(i)); g.fill(((1 << HAP) - 1) << rij, 0, Math.round(g.length * Math.max(0, Math.min(1, f)))); return g; }
/** hoe ver je vanaf kolom c op rij r zonder te eten door kunt; per kolom RIJEN waarden */
export function gangDiepte(g) {
  const n = g.length, D = new Uint8Array((n + 1) * RIJEN), B = (1 << HAP) - 1;
  for (let c = n - 1; c >= 0; c--) for (let r = 0; r <= RIJEN - HAP; r++) if (((g[c] >>> r) & B) === B) { let m = 0; for (let q = Math.max(0, r - 1); q <= Math.min(RIJEN - HAP, r + 1); q++) m = Math.max(m, D[(c + 1) * RIJEN + q]); D[c * RIJEN + r] = m + 1; }
  return D;
}
/** meters van de langste gang vanaf de voorkant */
export function gangMeters(g) { const D = gangDiepte(g); let m = 0; for (let r = 0; r < RIJEN; r++) m = Math.max(m, D[r]); return m * KOL; }
/** kleine schat in het vlees: om de ± 13 kolommen, per zwam op vaste plekken (geeft ook de rij, voor het beeld) */
export function schatRij(i, c) { const v = c % 13; return v === (5 + i * 3 + (c / 13 | 0) * 4) % 13 ? 4 + (c * 7 + i * 5) % 9 : -1; }
// taaiheid per meter / per seconde na 35 s, en de geldkraan
export const TOUGH_X = 0.000084, TOUGH_T = 0.027, COIN_K = 1.13;
export const END_SIGN = 25146;   // bordje "Wordt vervolgd"; daarna eindeloos moeras

// ---------- portiers ----------
export const PORTIERS = [
  { naam: 'Dozer', hp: 130 }, { naam: 'Miss Mirror', hp: 380 }, { naam: 'Colonel Chestnut', hp: 1000 },
];
export const KO_COINS = [250, 900, 3500];
/** hp van de n-de portier (0,1,2,3..): na drie begint de rij opnieuw, sterker */
export function portierHp(n) { return Math.round(PORTIERS[n % 3].hp * Math.pow(2.4, Math.floor(n / 3))); }
export function koCoins(n) { return Math.round(KO_COINS[n % 3] * Math.pow(22, Math.floor(n / 3))); }

// ---------- opdrachten ----------
// teller = veld van het rondoverzicht (zie result in game.js)
// bonus op het uitslagbord: haal je het doel, dan krijg je een kwart van je buit erbij. Doelen groeien mee met het aantal doorbraken.
export const BONUS = { blubs: [40, 90, 130, 170], combo: [20, 45, 80, 120], voltreffer: [1, 1, 1, 1] };
export function bonus(r, poorten, deel = 0.25) { const u = {}; for (const k in BONUS) { const doel = BONUS[k][Math.min(3, poorten)]; u[k] = { doel, geld: r[k] >= doel ? Math.max(5, Math.round(r.munten * deel)) : 0 }; } return u; }
export const MISSIONS = [
  { id: 'blubs',     tekst: n => `Splat ${n} runners`,                 veld: 'blubs',      doelen: [40, 120, 300, 700, 1500],    prijs: [300, 1500, 9000, 60000, 400000] },
  { id: 'voltreffer',tekst: n => `Score ${n} direct hit${n > 1 ? 's' : ''}`, veld: 'voltreffer', doelen: [1, 3, 6, 12, 25], prijs: [300, 1500, 9000, 60000, 400000] },
  { id: 'afstand',   tekst: n => `Fly ${n} m in one run`,       veld: 'afstand', eenRonde: true, doelen: [1600, 2700, 6000, 11000, 18000], prijs: [300, 1500, 9000, 60000, 400000] },
  { id: 'combo',     tekst: n => `Get a combo of ${n}`,         veld: 'combo',   eenRonde: true, doelen: [15, 40, 80, 150, 300], prijs: [300, 1500, 9000, 60000, 400000] },
  { id: 'hulpjes',   tekst: n => `Use ${n} helpers`,            veld: 'hulpjes',    doelen: [3, 8, 20, 45, 90],         prijs: [300, 1500, 9000, 60000, 400000] },
  { id: 'duiken',    tekst: n => `Dash onto a runner ${n} times`, veld: 'raakduiken', doelen: [5, 15, 35, 80, 160],       prijs: [300, 1500, 9000, 60000, 400000] },
];

/** niveau 1..9 → kracht 0..10 in de formules hieronder */
export const kracht = n => 10 * Math.pow(Math.min(9, n) / 9, 0.72);
/** in welk gebied ligt x (0..5)? */
export const gebied = x => { let z = 0; for (const g of GATES) if (x >= g.x + g.dik) z++; return z; };
/** afgeleide waarden: upgrades = {steel:0..10,...}, helpers = {boembes:0..4,...} */
export function derive(upgrades = {}, helpers = {}, poppetje = 'snuf') {
  // lange trappen (9): de eerste stappen doen het meest; korte trappen tellen gewoon per stap
  const n = id => Math.max(0, Math.min(U[id].max, upgrades[id] | 0)), l = id => U[id].max < 9 ? n(id) : kracht(n(id));
  const hl = {}; for (const h of HELPERS) hl[h.id] = hulpKracht(Math.max(h.start, Math.min(HELPER_MAX, helpers[h.id] | 0)));
  return {
    poppetje,
    launchSpeed: launchSpeed(n('steel')) * REGEL.launch,
    bounceVy: (22.5 + 0.45 * l('laarzen')) * REGEL.stuiter,
    blubLoss: blubLoss(l('laarzen')) * REGEL.verlies,
    groundLoss: groundLoss(l('muts')) * GROND * REGEL.verlies,
    maxDives: maxDives(l('neus')),
    diveRadius: diveRadius(l('neus')) * (poppetje === 'snuf' ? 1.2 : 1),
    extraHop: poppetje === 'pip',
    coinMult: coinMult(n('smulzak')),
    maxSpeed: topSnelheid(n('sjaal')) * REGEL.top,
    gatePower: gatePower(l('wortel')), tand: GATES.map((_, i) => n('tand' + (i + 1))),
    helperGap: helperGap(l('klaver')),
    goudBreed: 1 + 0.12 * l('bril'), pijlTraag: 1 + 0.08 * l('pijl'), ram: 1 + 0.2 * l('ram'), startHoog: 1.3 * l('start'), stoot: 0.2 + 0.08 * l('stoot'), critV: 1.2 + 0.02 * l('vuist'), koGeld: Math.pow(1.5, n('beloning')) * REGEL.geld,
    superstuit: 0.5 + 0.045 * l('stuit'), laad: 1 + 0.12 * l('laad'), dreun: 1 + 0.09 * l('dreun'), wolk: 2 * l('wolk'), meewind: 0.16 * l('meewind'),
    magneet: 0.5 * l('magneet'), sterWaarde: Math.pow(1.35, n('ster')), reis: Math.pow(1.35, n('reis')), kas: 1 + 0.15 * l('kas'), goudKans: 0.003 * l('goud'), bonusDeel: 0.25 + 0.04 * l('bonus'), schat: Math.pow(1.5, n('schat')) * REGEL.geld,
    oog: 1 + 0.06 * l('oog'), kussen: l('kussen'), band: 0.07 * l('band'), helm: 1 - 0.18 * l('zolen'), prikT: prikTijd(l('zolen')), prikV: prikVerlies(l('zolen')), veer: 0, veerV: 0, eiKans: 0.08 * l('mand'), boei: l('boei'),
    klim: (n('sjaal') / U.sjaal.max + n('stuit') / U.stuit.max + n('laarzen') / U.laarzen.max) / 3,      // hoe ver je klimkracht is (0..1)
    helpers: hl,
  };
}
