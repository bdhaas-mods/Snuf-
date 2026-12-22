// balance.js — alle getallen van SNUF KNALT!. Puur (geen three, geen DOM), ook gebruikt door tests/sim.mjs.
export const MAX_LEVEL = 10;
export const PRICE_GROWTH = 1.55;

// ---------- upgrades (winkel) ----------
// effect(l): korte tekst voor de winkelkaart bij niveau l
export const UPGRADES = [
  // lancering: je schot, de portier en wat hij oplevert
  { id: 'steel', naam: 'Taaie Steel', kort: 'Je knalt harder weg.', max: 10, base: 190, op: 0, groep: 'lancering' },
  { id: 'bril', naam: 'Richtbril', kort: 'Breder goud op de meter.', max: 8, base: 150, op: 150, groep: 'lancering' },
  { id: 'pijl', naam: 'Vaste Hand', kort: 'De pijl op de meter gaat trager.', max: 6, base: 240, op: 600, groep: 'lancering' },
  { id: 'ram', naam: 'Ramkop', kort: 'Meer schade aan de portier.', max: 8, base: 260, op: 800, groep: 'lancering' },
  { id: 'start', naam: 'Hoge Boog', kort: 'Na de portier ga je hoger weg.', max: 8, base: 320, op: 1500, groep: 'lancering' },
  { id: 'stoot', naam: 'Schildbreker', kort: 'Ook een schild krijgt schade.', max: 6, base: 380, op: 2200, groep: 'lancering' },
  { id: 'vuist', naam: 'Mokerslag', kort: 'Voltreffers geven meer vaart.', max: 8, base: 460, op: 3000, groep: 'lancering' },
  { id: 'beloning', naam: 'Premiejager', kort: 'Meer geld voor een K.O.', max: 6, base: 520, op: 3800, groep: 'lancering' },
  // stuiter: alles wat je omhoog houdt
  { id: 'laarzen', naam: 'Stuiterlaarzen', kort: 'Hoger stuiteren, minder vaart kwijt.', max: 10, base: 200, op: 0, groep: 'stuiter' },
  { id: 'stuit', naam: 'Superstuit', kort: 'Dash van hoog, stuiter hoger terug.', max: 10, base: 210, op: 0, groep: 'stuiter' },
  { id: 'veer', naam: 'Veerkracht', kort: 'Stuiterzwammen kaatsen je hoger.', max: 8, base: 300, op: 1100, groep: 'stuiter' },
  { id: 'kussen', naam: 'Valkussen', kort: 'Je eerste klappen op de grond zijn gratis.', max: 4, base: 420, op: 1700, groei: 2.1, groep: 'stuiter' },
  { id: 'wolk', naam: 'Wolkentrap', kort: 'Wolken kaatsen je hoger.', max: 6, base: 340, op: 2500, groep: 'stuiter' },
  { id: 'boei', naam: 'Reddingsboei', kort: 'Eén extra sprong als je stilvalt.', max: 5, base: 900, op: 4400, groei: 1.9, groep: 'stuiter' },
  // vaart: snelheid maken, dashen en snelheid houden (ook in de Reuzenzwam)
  { id: 'sjaal', naam: 'Windsjaal', kort: 'Je topsnelheid gaat omhoog.', max: 10, base: 190, op: 0, groep: 'vaart' },
  { id: 'neus', naam: 'Dashkracht', kort: 'Meer dashes, bredere klap.', max: 10, base: 240, op: 900, groep: 'vaart' },
  { id: 'muts', naam: 'Gladde Hoed', kort: 'Je glijdt door als je de grond raakt.', max: 10, base: 160, op: 400, groep: 'vaart' },
  { id: 'laad', naam: 'Snellader', kort: 'Je dash laadt sneller op.', max: 8, base: 280, op: 1200, groep: 'vaart' },
  { id: 'wortel', naam: 'Vreetkaken', kort: 'Dieper door de Reuzenzwam.', max: 10, base: 220, op: 1100, groep: 'vaart' },
  { id: 'dreun', naam: 'Dreundash', kort: 'Een rake dash geeft meer vaart.', max: 8, base: 360, op: 1900, groep: 'vaart' },
  { id: 'zolen', naam: 'Stalen Zolen', kort: 'Korter vast op een stekelhelm.', max: 5, base: 460, op: 2900, groei: 1.8, groep: 'vaart' },
  { id: 'meewind', naam: 'Meewind', kort: 'De lucht remt je minder af.', max: 8, base: 520, op: 3400, groep: 'vaart' },
  // geld: wat je vlucht oplevert
  { id: 'smulzak', naam: 'Diepe Zakken', kort: 'Meer geld per renner.', max: 10, base: 220, op: 0, groep: 'geld' },
  { id: 'magneet', naam: 'Geldmagneet', kort: 'Geld in de lucht komt naar je toe.', max: 8, base: 200, op: 300, groep: 'geld' },
  { id: 'ster', naam: 'Dikke Bundels', kort: 'Geld in de lucht is meer waard.', max: 8, base: 260, op: 1000, groep: 'geld' },
  { id: 'reis', naam: 'Kilometergeld', kort: 'Meer geld voor je afstand.', max: 8, base: 300, op: 1400, groep: 'geld' },
  { id: 'kas', naam: 'Combokas', kort: 'Een hoge combo geeft meer geld.', max: 8, base: 380, op: 2000, groep: 'geld' },
  { id: 'goud', naam: 'Goudkoorts', kort: 'Vaker een Gouden Zwam op de weg.', max: 6, base: 480, op: 2700, groep: 'geld' },
  { id: 'bonus', naam: 'Bonusbord', kort: 'Meer bonus op het uitslagbord.', max: 6, base: 560, op: 3200, groep: 'geld' },
  { id: 'schat', naam: 'Schatgraver', kort: 'Meer geld uit de Reuzenzwam.', max: 6, base: 640, op: 4000, groep: 'geld' },
  // hulpjes: staan bij de hulpjes zelf
  { id: 'klaver', naam: 'Geluksklaver', kort: 'Hulpjes komen vaker langs.', max: 10, base: 200, op: 200, groep: 'hulpjes' },
  { id: 'oog', naam: 'Lange Teugel', kort: 'Hulpjes nemen je verder mee.', max: 8, base: 300, op: 1300, groep: 'hulpjes' },
  { id: 'band', naam: 'Sterke Band', kort: 'Hulpjes helpen je harder.', max: 8, base: 440, op: 2400, groep: 'hulpjes' },
  { id: 'mand', naam: 'Eierjager', kort: 'Vaker een ei onderweg.', max: 5, base: 600, op: 3600, groei: 1.8, groep: 'hulpjes' },
];
// tabs in de winkel, op volgorde van je vlucht; in 'hulpjes' liggen ook de HELPERS zelf
export const GROEPEN = [['lancering', 'Lancering'], ['stuiter', 'Stuiter'], ['vaart', 'Vaart'], ['geld', 'Geld'], ['hulpjes', 'Hulpjes']];
export const UPGRADE_IDS = UPGRADES.map(u => u.id);
const U = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

const r5 = v => v < 200 ? Math.round(v / 5) * 5 : v < 2000 ? Math.round(v / 10) * 10 : Math.round(v / 50) * 50;
/** prijs om van `level` naar level+1 te gaan (null = maximaal) */
export function price(id, level) { const u = U[id]; return !u || level >= u.max ? null : r5(u.base * Math.pow(u.groei || PRICE_GROWTH, level)); }

// ---------- hulpjes ----------
// niveau 0 = nog niet ontgrendeld, 1 = ontgrendeld, 2..4 = drie verbeteringen
export const HELPER_MAX = 4;
export const HELPERS = [
  { id: 'boembes',   naam: 'Bommer',      kort: 'Land op hem: BOEM, ver omhoog!',         start: 1, prijzen: [0, 320, 1040, 3000] },
  { id: 'gulle',     naam: 'Gouden Zwam', kort: 'Zit propvol geld.',                      start: 1, prijzen: [0, 300, 960, 2800] },
  // op = zo ver moet je ooit gekomen zijn voordat dit figuur in de winkel ligt (steeds één nieuw figuur tegelijk)
  { id: 'raketslak', naam: 'Raketslak',   kort: 'Zit hij strak in elkaar? Tik: lanceren!',       start: 0, op: 0,    prijzen: [150, 520, 1500, 4400] },
  { id: 'geldkar',   naam: 'Geldkar',     kort: 'Tik: de kar springt. Rijd hem vol geld!', start: 0, op: 300,  prijzen: [280, 640, 1600, 4600] },
  { id: 'kanonkrab', naam: 'Kanonkrab',   kort: 'Tik: je vliegt waar de loop heen wijst.',  start: 0, op: 700,  prijzen: [420, 760, 1700, 4800] },
  { id: 'feestkever', naam: 'Feestkever', kort: 'Tik hem zo snel je kunt kapot!',         start: 0, na: 1,    prijzen: [1200, 960, 2000, 5600] },
  { id: 'eenhoorn',  naam: 'Eenhoorn',    kort: 'Tik voor een vleugelslag, volg het geld.', start: 0, op: 1600, prijzen: [640, 860, 1700, 4800] },
  { id: 'hemelpijl', naam: 'Hemelpijl',   kort: 'Schiet je vanzelf naar de wolken.',      start: 0, op: 2200, prijzen: [800, 900, 1700, 4800] },
  { id: 'spin',      naam: 'Slingerspin', kort: 'Slinger mee en tik om los te laten.',           start: 0, op: 2900, prijzen: [960, 1000, 1900, 5200] },
  { id: 'bubbel',    naam: 'Bubbel',      kort: 'Rol iedereen op en tik hem kapot.',          start: 0, op: 3500, prijzen: [1100, 1000, 1900, 5200] },
  { id: 'pluis',     naam: 'Pluis',       kort: 'Regenboog-turbo: rake dashes verlengen hem.', start: 0, op: 4300, prijzen: [1300, 1100, 2000, 5600] },
  { id: 'vuurvogel', naam: 'Vuurvogel',   kort: 'Tik om te klapperen en grijp het geld.', start: 0, op: 5400, prijzen: [1700, 1300, 2400, 6400] },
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
  { id: 'snuf', naam: 'Snuf', kracht: 'Zijn dash slaat extra breed in.', start: true },
  { id: 'pip',  naam: 'Pip',  kracht: 'Dash leeg? Tik voor een extra sprong.', mijlpaal: { type: 'afstand', waarde: 1600, tekst: 'Kom 1600 meter ver' } },
  { id: 'kwak', naam: 'Kwak', kracht: 'Zijn tong trekt zwammetjes naar zich toe.', mijlpaal: { type: 'later', waarde: 0, tekst: 'Komt in deel 2' }, later: true },
];

// ---------- wereld ----------
export const ZONES = [
  { id: 'dorp',   naam: 'Zwammendorp-rand', van: 0 },
  { id: 'woud',   naam: 'Fluisterwoud',     van: 1295 },
  { id: 'moeras', naam: 'Gloeimoeras',      van: 3765 },
];
// Reuzenzwammen (zie REUZENZWAM.md). x = voorkant van de huid, dik = meters vlees. De huid is elke vlucht heel, de gang die je eet blijft.
// huid = stevigheid van de huid, taai = vaart (m/s) die een meter vers vlees kost; allebei gedeeld door gatePower (Vreetkaken)
export const KOL = 2, RIJ = 1, RIJEN = 24, HAP = 3;      // m per kolom, m per rij, aantal rijen, hoogte van je gang in rijen
// nodig = zo hard (km/u) moet je minstens gaan om door de huid te knallen; een verse dash of turbo scheelt een kwart
export const GATES = [
  { x: 1250, dik: 90, huid: 12, nodig: 110, taai: 1.0, naam: 'De eerste Reuzenzwam' },
  { x: 3700, dik: 130, huid: 34, nodig: 180, taai: 2.0, naam: 'De oude Reuzenzwam' },
  { x: 7690, dik: 180, huid: 54, nodig: 240, taai: 4.9, naam: 'De laatste Reuzenzwam' },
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
  { naam: 'Dommel', hp: 130 }, { naam: 'Juffrouw Spiegel', hp: 380 }, { naam: 'Kolonel Kastanje', hp: 1000 },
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
  { id: 'blubs',     tekst: n => `Plet ${n} zwammetjes`,                 veld: 'blubs',      doelen: [40, 120, 300, 700, 1500],    prijs: [60, 140, 320, 720, 1600] },
  { id: 'voltreffer',tekst: n => `Scoor ${n} voltreffer${n > 1 ? 's' : ''}`, veld: 'voltreffer', doelen: [1, 3, 6, 12, 25], prijs: [60, 140, 320, 670, 1440] },
  { id: 'afstand',   tekst: n => `Vlieg ${n} m in één ronde`,       veld: 'afstand', eenRonde: true, doelen: [800, 1350, 3000, 5500, 9000], prijs: [60, 180, 420, 960, 2080] },
  { id: 'combo',     tekst: n => `Haal een combo van ${n}`,         veld: 'combo',   eenRonde: true, doelen: [15, 40, 80, 150, 300], prijs: [60, 140, 350, 770, 1600] },
  { id: 'hulpjes',   tekst: n => `Gebruik ${n} hulpjes`,            veld: 'hulpjes',    doelen: [3, 8, 20, 45, 90],         prijs: [60, 140, 340, 720, 1520] },
  { id: 'duiken',    tekst: n => `Dash ${n} keer op een zwammetje`, veld: 'raakduiken', doelen: [5, 15, 35, 80, 160],       prijs: [60, 150, 340, 720, 1520] },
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
