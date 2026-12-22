// balance.js — alle getallen van SNUF KNALT!. Puur (geen three, geen DOM), ook gebruikt door tests/sim.mjs.
export const MAX_LEVEL = 10;
export const PRICE_GROWTH = 1.55;

// ---------- upgrades (winkel) ----------
// effect(l): korte tekst voor de winkelkaart bij niveau l
export const UPGRADES = [
  // lancering: je schot, de portier en wat hij oplevert
  { id: 'steel', naam: 'Tough Stem', kort: 'You launch harder.', max: 10, base: 190, op: 0, groep: 'lancering' },
  { id: 'bril', naam: 'Aiming Goggles', kort: 'Wider gold on the meter.', max: 8, base: 150, op: 150, groep: 'lancering' },
  { id: 'pijl', naam: 'Steady Hand', kort: 'The arrow on the meter moves slower.', max: 6, base: 240, op: 600, groep: 'lancering' },
  { id: 'ram', naam: 'Ram Head', kort: 'More damage to the gatekeeper.', max: 8, base: 260, op: 800, groep: 'lancering' },
  { id: 'start', naam: 'High Arc', kort: 'You fly higher after the gatekeeper.', max: 8, base: 320, op: 1500, groep: 'lancering' },
  { id: 'stoot', naam: 'Shield Breaker', kort: 'Shields take damage too.', max: 6, base: 380, op: 2200, groep: 'lancering' },
  { id: 'vuist', naam: 'Sledgehammer', kort: 'Direct hits give more speed.', max: 8, base: 460, op: 3000, groep: 'lancering' },
  { id: 'beloning', naam: 'Bounty Hunter', kort: 'More cash for a K.O.', max: 6, base: 520, op: 3800, groep: 'lancering' },
  // stuiter: alles wat je omhoog houdt
  { id: 'laarzen', naam: 'Bounce Boots', kort: 'Bounce higher, lose less speed.', max: 10, base: 200, op: 0, groep: 'stuiter' },
  { id: 'stuit', naam: 'Super Bounce', kort: 'Dash from high up, bounce back higher.', max: 10, base: 210, op: 0, groep: 'stuiter' },
  { id: 'veer', naam: 'Spring Power', kort: 'Bounce shrooms launch you higher.', max: 8, base: 300, op: 1100, groep: 'stuiter' },
  { id: 'kussen', naam: 'Crash Pad', kort: 'Your first crashes on the ground are free.', max: 4, base: 420, op: 1700, groei: 2.1, groep: 'stuiter' },
  { id: 'wolk', naam: 'Cloud Steps', kort: 'Clouds bounce you higher.', max: 6, base: 340, op: 2500, groep: 'stuiter' },
  { id: 'boei', naam: 'Life Buoy', kort: 'One extra jump when you stall.', max: 5, base: 900, op: 4400, groei: 1.9, groep: 'stuiter' },
  // vaart: snelheid maken, dashen en snelheid houden (ook in de Reuzenzwam)
  { id: 'sjaal', naam: 'Wind Scarf', kort: 'Raises your top speed.', max: 10, base: 190, op: 0, groep: 'vaart' },
  { id: 'neus', naam: 'Dash Power', kort: 'More dashes, wider impact.', max: 10, base: 240, op: 900, groep: 'vaart' },
  { id: 'muts', naam: 'Slick Cap', kort: 'You slide on when you hit the ground.', max: 10, base: 160, op: 400, groep: 'vaart' },
  { id: 'laad', naam: 'Fast Charger', kort: 'Your dash recharges faster.', max: 8, base: 280, op: 1200, groep: 'vaart' },
  { id: 'wortel', naam: 'Chomp Jaws', kort: 'Go deeper into the Giant Shroom.', max: 10, base: 220, op: 1100, groep: 'vaart' },
  { id: 'dreun', naam: 'Thunder Dash', kort: 'A good dash gives more speed.', max: 8, base: 360, op: 1900, groep: 'vaart' },
  { id: 'zolen', naam: 'Steel Soles', kort: 'Less time stuck on a spike helmet.', max: 5, base: 460, op: 2900, groei: 1.8, groep: 'vaart' },
  { id: 'meewind', naam: 'Tailwind', kort: 'The air slows you down less.', max: 8, base: 520, op: 3400, groep: 'vaart' },
  // geld: wat je vlucht oplevert
  { id: 'smulzak', naam: 'Deep Pockets', kort: 'More cash per runner.', max: 10, base: 220, op: 0, groep: 'geld' },
  { id: 'magneet', naam: 'Cash Magnet', kort: 'Cash in the air comes to you.', max: 8, base: 200, op: 300, groep: 'geld' },
  { id: 'ster', naam: 'Fat Stacks', kort: 'Cash in the air is worth more.', max: 8, base: 260, op: 1000, groep: 'geld' },
  { id: 'reis', naam: 'Mileage Pay', kort: 'More cash for your distance.', max: 8, base: 300, op: 1400, groep: 'geld' },
  { id: 'kas', naam: 'Combo Cash', kort: 'A high combo gives more cash.', max: 8, base: 380, op: 2000, groep: 'geld' },
  { id: 'goud', naam: 'Gold Rush', kort: 'More Golden Shrooms on the road.', max: 6, base: 480, op: 2700, groep: 'geld' },
  { id: 'bonus', naam: 'Bonus Board', kort: 'Bigger bonus on the results board.', max: 6, base: 560, op: 3200, groep: 'geld' },
  { id: 'schat', naam: 'Treasure Digger', kort: 'More cash from the Giant Shroom.', max: 6, base: 640, op: 4000, groep: 'geld' },
  // hulpjes: staan bij de hulpjes zelf
  { id: 'klaver', naam: 'Lucky Clover', kort: 'Helpers show up more often.', max: 10, base: 200, op: 200, groep: 'hulpjes' },
  { id: 'oog', naam: 'Long Reins', kort: 'Helpers carry you further.', max: 8, base: 300, op: 1300, groep: 'hulpjes' },
  { id: 'band', naam: 'Strong Bond', kort: 'Helpers help you harder.', max: 8, base: 440, op: 2400, groep: 'hulpjes' },
  { id: 'mand', naam: 'Egg Hunter', kort: 'More eggs along the way.', max: 5, base: 600, op: 3600, groei: 1.8, groep: 'hulpjes' },
];
// tabs in de winkel, op volgorde van je vlucht; in 'hulpjes' liggen ook de HELPERS zelf
export const GROEPEN = [['lancering', 'Launch'], ['stuiter', 'Bounce'], ['vaart', 'Speed'], ['geld', 'Cash'], ['hulpjes', 'Helpers']];
export const UPGRADE_IDS = UPGRADES.map(u => u.id);
const U = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

const r5 = v => v < 200 ? Math.round(v / 5) * 5 : v < 2000 ? Math.round(v / 10) * 10 : Math.round(v / 50) * 50;
/** prijs om van `level` naar level+1 te gaan (null = maximaal) */
export function price(id, level) { const u = U[id]; return !u || level >= u.max ? null : r5(u.base * Math.pow(u.groei || PRICE_GROWTH, level)); }

// ---------- hulpjes ----------
// niveau 0 = nog niet ontgrendeld, 1 = ontgrendeld, 2..4 = drie verbeteringen
export const HELPER_MAX = 4;
export const HELPERS = [
  { id: 'boembes',   naam: 'Bomber',      kort: 'Land on him: BOOM, way up!',         start: 1, prijzen: [0, 320, 1040, 3000] },
  { id: 'gulle',     naam: 'Golden Shroom', kort: 'Stuffed with cash.',                      start: 1, prijzen: [0, 300, 960, 2800] },
  // op = zo ver moet je ooit gekomen zijn voordat dit figuur in de winkel ligt (steeds één nieuw figuur tegelijk)
  { id: 'raketslak', naam: 'Rocket Snail',   kort: 'Wound up tight? Tap to launch!',       start: 0, op: 0,    prijzen: [150, 520, 1500, 4400] },
  { id: 'geldkar',   naam: 'Cash Cart',     kort: 'Tap: the cart jumps. Fill it with cash!', start: 0, op: 300,  prijzen: [280, 640, 1600, 4600] },
  { id: 'kanonkrab', naam: 'Cannon Crab',   kort: 'Tap: you fly where the barrel points.',  start: 0, op: 700,  prijzen: [420, 760, 1700, 4800] },
  { id: 'feestkever', naam: 'Party Beetle', kort: 'Tap as fast as you can to break it!',         start: 0, na: 1,    prijzen: [1200, 960, 2000, 5600] },
  { id: 'eenhoorn',  naam: 'Unicorn',    kort: 'Tap to flap, follow the cash.', start: 0, op: 1600, prijzen: [640, 860, 1700, 4800] },
  { id: 'hemelpijl', naam: 'Skyrocket',   kort: 'Shoots you up to the clouds.',      start: 0, op: 2200, prijzen: [800, 900, 1700, 4800] },
  { id: 'spin',      naam: 'Swing Spider', kort: 'Swing along and tap to let go.',           start: 0, op: 2900, prijzen: [960, 1000, 1900, 5200] },
  { id: 'bubbel',    naam: 'Bubble',      kort: 'Roll everyone up and tap to pop it.',          start: 0, op: 3500, prijzen: [1100, 1000, 1900, 5200] },
  { id: 'pluis',     naam: 'Fluff',       kort: 'Rainbow turbo: good dashes make it last.', start: 0, op: 4300, prijzen: [1300, 1100, 2000, 5600] },
  { id: 'vuurvogel', naam: 'Firebird',   kort: 'Tap to flap and grab the cash.', start: 0, op: 5400, prijzen: [1700, 1300, 2400, 6400] },
];
export const HELPER_IDS = HELPERS.map(h => h.id);
const H = Object.fromEntries(HELPERS.map(h => [h.id, h]));
/** prijs om hulpje van `level` naar level+1 te brengen; level 0 -> ontgrendelen (null = maximaal) */
export function helperPrice(id, level) { const h = H[id]; return !h || level >= HELPER_MAX ? null : h.prijzen[level]; }
export const unlockPrice = id => helperPrice(id, 0);
export function gulleCoins(l) { return [0, 50, 90, 150, 250][l] || 0; }

export const hemelTop = l => 30 + 5 * l, feestBuit = l => 0.7 + 0.3 * l, FEEST_TIKKEN = 14, karTijd = l => 3.3 + 0.2 * l, karBuit = l => 0.9 + 0.2 * l;

// ---------- formules ----------
export function launchSpeed(l) { return 41 + 6.2 * l; }
export function blubLoss(l) { return Math.pow(0.885, l); }
export function groundLoss(l) { return Math.pow(0.895, l); }
export function maxDives(l) { return 3 + (l >= 1) + (l >= 3) + (l >= 5) + (l >= 7) + (l >= 9); }
export function diveRadius(l) { return 2.5 + 0.22 * l; }
export function coinMult(l) { return 1 + 0.2 * l; }
export function maxSpeed(l) { return 46 + 6.2 * l; }
export function gatePower(l) { return 1 + 0.3 * l; }
// stekelhelm: zo lang zit je vast (s) en zoveel van je vaart ben je kwijt, per niveau van Stalen Zolen
export const prikTijd = l => 0.36 + 1.09 * (1 - l / 5), prikVerlies = l => 0.04 + 0.32 * (1 - l / 5);
export function helperGap(l) { return Math.pow(0.945, l); }

// ---------- poppetjes ----------
export const CHARACTERS = [
  { id: 'snuf', naam: 'Snuf', kracht: 'His dash hits extra wide.', start: true },
  { id: 'pip',  naam: 'Pip',  kracht: 'Out of dashes? Tap for an extra jump.', mijlpaal: { type: 'afstand', waarde: 1600, tekst: 'Fly 1,600 meters' } },
  { id: 'kwak', naam: 'Kwak', kracht: 'His tongue pulls runners toward him.', mijlpaal: { type: 'later', waarde: 0, tekst: 'Coming in part 2' }, later: true },
];

// ---------- wereld ----------
export const ZONES = [
  { id: 'dorp',   naam: 'Shroomville Outskirts', van: 0 },
  { id: 'woud',   naam: 'Whisperwood',     van: 1295 },
  { id: 'moeras', naam: 'Glowing Swamp',      van: 3765 },
];
// Reuzenzwammen (zie REUZENZWAM.md). x = voorkant van de huid, dik = meters vlees. De huid is elke vlucht heel, de gang die je eet blijft.
// huid = stevigheid van de huid, taai = vaart (m/s) die een meter vers vlees kost; allebei gedeeld door gatePower (Vreetkaken)
export const KOL = 2, RIJ = 1, RIJEN = 24, HAP = 3;      // m per kolom, m per rij, aantal rijen, hoogte van je gang in rijen
// nodig = zo hard (km/u) moet je minstens gaan om door de huid te knallen; een verse dash of turbo scheelt een kwart
export const GATES = [
  { x: 1250, dik: 90, huid: 12, nodig: 110, taai: 1.0, naam: 'The First Giant Shroom' },
  { x: 3700, dik: 130, huid: 34, nodig: 180, taai: 2.0, naam: 'The Old Giant Shroom' },
  { x: 7690, dik: 180, huid: 54, nodig: 240, taai: 4.9, naam: 'The Last Giant Shroom' },
];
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
export const TOUGH_X = 0.00028, TOUGH_T = 0.045, COIN_K = 0.81;
export const END_SIGN = 7886;   // bordje "Wordt vervolgd"; daarna eindeloos moeras

// ---------- portiers ----------
export const PORTIERS = [
  { naam: 'Dozer', hp: 130 }, { naam: 'Miss Mirror', hp: 380 }, { naam: 'Colonel Chestnut', hp: 1000 },
];
export const KO_COINS = [80, 220, 520];
/** hp van de n-de portier (0,1,2,3..): na drie begint de rij opnieuw, sterker */
export function portierHp(n) { return Math.round(PORTIERS[n % 3].hp * Math.pow(2.4, Math.floor(n / 3))); }
export function koCoins(n) { return Math.round(KO_COINS[n % 3] * Math.pow(1.8, Math.floor(n / 3))); }

// ---------- opdrachten ----------
// teller = veld van het rondoverzicht (zie result in game.js)
// bonus op het uitslagbord: haal je het doel, dan krijg je een kwart van je buit erbij. Doelen groeien mee met het aantal doorbraken.
export const BONUS = { blubs: [40, 90, 130, 170], combo: [20, 45, 80, 120], voltreffer: [1, 1, 1, 1] };
export function bonus(r, poorten, deel = 0.25) { const u = {}; for (const k in BONUS) { const doel = BONUS[k][Math.min(3, poorten)]; u[k] = { doel, geld: r[k] >= doel ? Math.max(5, Math.round(r.munten * deel)) : 0 }; } return u; }
export const MISSIONS = [
  { id: 'blubs',     tekst: n => `Splat ${n} runners`,                 veld: 'blubs',      doelen: [40, 120, 300, 700, 1500],    prijs: [60, 140, 320, 720, 1600] },
  { id: 'voltreffer',tekst: n => `Score ${n} direct hit${n > 1 ? 's' : ''}`, veld: 'voltreffer', doelen: [1, 3, 6, 12, 25], prijs: [60, 140, 320, 670, 1440] },
  { id: 'afstand',   tekst: n => `Fly ${n} m in one run`,       veld: 'afstand', eenRonde: true, doelen: [800, 1350, 3000, 5500, 9000], prijs: [60, 180, 420, 960, 2080] },
  { id: 'combo',     tekst: n => `Get a combo of ${n}`,         veld: 'combo',   eenRonde: true, doelen: [15, 40, 80, 150, 300], prijs: [60, 140, 350, 770, 1600] },
  { id: 'hulpjes',   tekst: n => `Use ${n} helpers`,            veld: 'hulpjes',    doelen: [3, 8, 20, 45, 90],         prijs: [60, 140, 340, 720, 1520] },
  { id: 'duiken',    tekst: n => `Dash onto a runner ${n} times`, veld: 'raakduiken', doelen: [5, 15, 35, 80, 160],       prijs: [60, 150, 340, 720, 1520] },
];

/** afgeleide waarden: upgrades = {steel:0..10,...}, helpers = {boembes:0..4,...} */
export function derive(upgrades = {}, helpers = {}, poppetje = 'snuf') {
  const l = id => Math.max(0, Math.min(MAX_LEVEL, upgrades[id] | 0));
  const hl = {}; for (const h of HELPERS) hl[h.id] = Math.max(h.start, Math.min(HELPER_MAX, helpers[h.id] | 0));
  return {
    poppetje,
    launchSpeed: launchSpeed(l('steel')),
    bounceVy: 22.5 + 0.45 * l('laarzen'),
    blubLoss: blubLoss(l('laarzen')),
    groundLoss: groundLoss(l('muts')),
    maxDives: maxDives(l('neus')),
    diveRadius: diveRadius(l('neus')) * (poppetje === 'snuf' ? 1.2 : 1),
    extraHop: poppetje === 'pip',
    coinMult: coinMult(l('smulzak')),
    maxSpeed: maxSpeed(l('sjaal')),
    gatePower: gatePower(l('wortel')),
    helperGap: helperGap(l('klaver')),
    goudBreed: 1 + 0.12 * l('bril'), pijlTraag: 1 + 0.08 * l('pijl'), ram: 1 + 0.2 * l('ram'), startHoog: 1.3 * l('start'), stoot: 0.2 + 0.08 * l('stoot'), critV: 1.2 + 0.02 * l('vuist'), koGeld: 1 + 0.25 * l('beloning'),
    superstuit: 0.5 + 0.045 * l('stuit'), laad: 1 + 0.12 * l('laad'), dreun: 1 + 0.09 * l('dreun'), wolk: 2 * l('wolk'), lucht: Math.pow(0.95, l('meewind')),
    magneet: 0.5 * l('magneet'), sterWaarde: 1 + 0.25 * l('ster'), reis: 1 + 0.2 * l('reis'), kas: 1 + 0.15 * l('kas'), goudKans: 0.003 * l('goud'), bonusDeel: 0.25 + 0.04 * l('bonus'), schat: 1 + 0.25 * l('schat'),
    oog: 1 + 0.06 * l('oog'), kussen: l('kussen'), band: 0.07 * l('band'), helm: 1 - 0.18 * l('zolen'), prikT: prikTijd(l('zolen')), prikV: prikVerlies(l('zolen')), veer: 1.5 * l('veer'), veerV: 0.8 * l('veer'), eiKans: 0.08 * l('mand'), boei: l('boei'),
    helpers: hl,
  };
}
