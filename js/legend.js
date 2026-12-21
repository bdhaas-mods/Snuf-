// legend.js — Meneer Kwak's legendarische combi's (18+) / magische toversnoepjes (kinderversie).
// Verkocht in De Groene Kamer (feeënboomhuis). Elk item is een gewone stapelbare 'pil'-dosis in de rugzak
// (telt mee voor de schijf van 5, combo's, kater-schuld en plat gaan) met een eigen transformatie.
//
// Werkwijze: main.js registreert LEGEND_ITEMS in PILLS/BAG_KEYS. Elke frame kijkt updateLegend() welke
// doses actief zijn (doseCount) en start/stopt de bijbehorende effecten ("reconcile"). Daardoor ruimt alles
// zichzelf op bij plat gaan (clearUps), level-wissel (disposeLegend), enz. Natuurkunde-haakjes op het game-object:
//   g.lgSpeed / g.lgJump / g.lgGrav (vermenigvuldigers), g.lgTime (tijdschaal-plafond), g.lgBusy (Snuf staat stil),
//   g.lgBlock (reden waarom de rugzak even niet mag).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let api = null;
let creatures = null;   // optioneel: js/creatures.js (makeFrogSuit) van de wezentjes-artiest
import('./creatures.js').then(m => { creatures = m; }).catch(() => {});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const KIDS = () => !!api?.KIDS?.();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _c = new THREE.Color();

// ============================== ITEMS ==============================
// time = duur van één dosis (s), price = bolletjes, css = kleurfilter als het het enige effect is
export const LEGEND_ITEMS = [
  { id: 'opblaas',   kleur: '#ff8ad8', icon: ['🎈', '🎈'], price: 9,  time: 15, css: 'saturate(1.35) hue-rotate(-20deg) brightness(1.06)' },
  { id: 'draak',     kleur: '#ff6a1a', icon: ['🐉', '🐲'], price: 12, time: 25, css: 'sepia(.3) saturate(1.6) hue-rotate(-20deg)' },
  { id: 'kikker',    kleur: '#4cd65a', icon: ['🐸', '🐸'], price: 12, time: 22, css: 'hue-rotate(-50deg) saturate(1.3)' },
  { id: 'mini',      kleur: '#7ad8ff', icon: ['🔬', '🐜'], price: 8,  time: 18, css: 'saturate(1.25) contrast(1.05)' },
  { id: 'reus',      kleur: '#ffb040', icon: ['🦖', '🦕'], price: 13, time: 16, css: 'sepia(.15) saturate(1.3) contrast(1.06)' },
  { id: 'spiegel',   kleur: '#d8f4ff', icon: ['🪞', '🪞'], price: 11, time: 25, css: 'saturate(.8) brightness(1.12) contrast(1.05)' },
  { id: 'flip',      kleur: '#b07aff', icon: ['🙃', '🙃'], price: 10, time: 10, css: 'hue-rotate(200deg) saturate(1.3)' },
  { id: 'regenboog', kleur: '#ff5ad8', icon: ['🌈', '🌈'], price: 9,  time: 20, css: 'saturate(1.7) brightness(1.05)' },
  { id: 'tijd',      kleur: '#cfd8ff', icon: ['⏱️', '⏰'], price: 15, time: 6.5, css: 'grayscale(.72) contrast(1.15) brightness(1.06)' },
  { id: 'orakel',    kleur: '#ffd84a', icon: ['👁️', '🦉'], price: 8,  time: 14, css: 'sepia(.25) saturate(1.4) brightness(1.08)' },
  { id: 'propeller', kleur: '#5fffd0', icon: ['🚁', '🚁'], price: 12, time: 16, css: 'saturate(1.3) hue-rotate(-12deg)' },
  { id: 'disco',     kleur: '#ff4dff', icon: ['🪩', '🪩'], price: 10, time: 18, css: 'saturate(1.6) contrast(1.08)' },
];
const ITEM = Object.fromEntries(LEGEND_ITEMS.map(i => [i.id, i]));
const IDS = LEGEND_ITEMS.map(i => i.id);

// ============================== TEKSTEN ==============================
const T = {
  adult: {
    kwak: 'Meneer Kwak', shopTitle: 'De Groene Kamer', shopSub: 'Legendarische combi\'s — familierecepten, geen vragen.',
    hello: ['Legendarische combi\'s, jongen. Niet van Pim, niet van Koos. Van mij. Kwak.', 'Ga zitten. Of blijf staan. In de Groene Kamer bepaal ik alleen de prijs.',
      'Alles hier is een familierecept. Vraag niet hoe. Vraag niet waarom. Kwak.', 'Je neus is bekend in het bos, Snuf. Laten we zaken doen.'],
    broke: 'Geen bolletjes, geen zaken. Zo werkt de familie. Kwak.', bye: 'Je weet waar je me vindt. Of eigenlijk… je weet het niet. Kwak.',
    buy: 'Koop', price: 'bolletjes', have: n => 'Je hebt ' + n + ' bolletje' + (n === 1 ? '' : 's') + '.', close: 'Laat maar',
    busy: 'Even wachten…', upside: 'Niet op je kop!',
    btn: { vuur: '🔥<br>VUUR', tong: '👅<br>TONG', knal: '🌈<br>KNAL', vlieg: '🚁<br>VLIEG' },
    items: {
      opblaas: ['Opblaaskap', 'je kop blaast op als een ballon: zweven! (pas op voor stekels)'],
      draak: ['Draakvuur Deluxe', 'spuw vuurballen met de VUUR-knop'],
      kikker: ['Kikkerkoning', 'word een kikker: reuzensprongen + TONG pakt bolletjes'],
      mini: ['Mini-Snuf', 'krimp tot 30%: alles is ineens reusachtig'],
      reus: ['Reus-Snuf', 'groei 3×: stampen, de aarde beeft, monsters vliegen'],
      spiegel: ['Spiegelpaddo', 'een spiegel-Snuf doet alles na en pakt bolletjes'],
      flip: ['Zwaartekrachtflip', '10 s ondersteboven lopen, de wereld op z\'n kop'],
      regenboog: ['Regenboogscheet', 'knallende regenboog-dash met de KNAL-knop'],
      tijd: ['Tijdstopper', 'de wereld staat stil, jij niet'],
      orakel: ['Paddo-Orakel', 'zie de hele route van bovenaf + lichtspoor'],
      propeller: ['Propellerneus', 'je neus wordt een propeller: VLIEG-knop'],
      disco: ['Discobal-Snuf', 'monsters gaan dansen in plaats van bijten'],
    },
    sell: {
      opblaas: 'De Opblaaskap. Je kop wordt een ballon, jongen. Blijf uit de buurt van stekels… en van mijn sigaar.',
      draak: 'Draakvuur Deluxe. Eén boer en het bos staat in de fik. Niet in mijn lounge spugen, capisce?',
      kikker: 'Kikkerkoning. Dan ben je eindelijk familie. Welkom bij de familie, jongen. Kwak.',
      mini: 'Mini-Snuf. Klein worden is niet erg. Ik ken grote jongens die heel klein eindigden.',
      reus: 'Reus-Snuf. Groot, sterk, stampen. Zo deed mijn oom ook zaken.',
      spiegel: 'Spiegelpaddo. Twee van jou. Eén die het werk doet, en één met een alibi.',
      flip: 'Zwaartekrachtflip. Boven wordt onder. Net als mijn boekhouding.',
      regenboog: 'Regenboogscheet. Geheim familierecept. Stil is ie niet. Mooi wel.',
      tijd: 'De Tijdstopper. Een paar seconden waarin niemand iets ziet. Wat je ermee doet… gaat mij niet aan.',
      orakel: 'Paddo-Orakel. Dan zie je alles, jongen. Alles. Ook dingen die je niet wilde zien.',
      propeller: 'Propellerneus. Met zo\'n neus moet je iets, dacht ik. Nou: vliegen dus.',
      disco: 'Discobal-Snuf. Monsters gaan dansen in plaats van bijten. Werkt ook op deurwaarders.',
    },
    use: {
      opblaas: ['Mijn kop… is een BALLON! Ik zweef, mattie!', 'Niemand prikt mij lek. NIEMAND.', 'Zo licht… zo leeg… zo lekker.'],
      draak: ['HAAAA! Ik ben een draak met een neus!', 'Mijn adem kan steen smelten. En monsters. Vooral monsters.', 'Wie wil er een warme knuffel? Niemand? Snap ik.'],
      kikker: ['Kwaak! Ik ben de koning van de vijver!', 'Mijn tong is drie meter lang. Dit verandert alles.', 'Ribbit, mattie. Ribbit.'],
      mini: ['Waarom is alles ineens zo GROOT?!', 'Een mier keek me net raar aan…', 'Ik ben klein maar ik ben gemeen!'],
      reus: ['IK BEN DE BERG!', 'Sorry boompjes, sorry paddenstoelen… sorry iedereen.', 'BOEM. BOEM. Elke stap een aardbeving!'],
      spiegel: ['Hé knapperd! O wacht, dat ben ik.', 'Jij links, ik rechts. Samen pakken we alles!', 'Doe je me na? Doe je me na?!'],
      flip: ['Waarom hangt het bos aan het plafond?!', 'Mijn hoed is nu een schoen. Denk ik.', 'Niet naar beneden kijken. Of boven. Wat is boven?'],
      regenboog: ['Dat was ik niet. Oké, dat was ik wel. En het was PRACHTIG.', 'Regenboog-power, recht uit de bron!', 'Ruik je dat? Dat is de geur van magie.'],
      tijd: ['Alles staat stil… behalve ik. Hihi.', 'Tik… tak… tik… ik heb alle tijd van de wereld.', 'Even niemand bewegen, ik ben bezig.'],
      orakel: ['Ik zie ALLES. De route, de bolletjes… mijn eigen kruin.', 'Het Orakel heeft gesproken: rechtdoor, en dan links.', 'Mijn derde oog prikt een beetje.'],
      propeller: ['Mijn neus draait! Ik VLIEG!', 'Wroemmmmm! Pip, ik kom eraan!', 'Eindelijk is die neus ergens goed voor.'],
      disco: ['Disco-Snuf in da house!', 'Iedereen dansen! Ook jij, slijmerd!', 'Saturday Night Fluisterwoud!'],
    },
    after: {
      opblaas: ['Pfffff… mijn hoofd is een leeggelopen luchtbed.', 'Wie heeft het ventiel eruit getrokken?'],
      draak: ['Mijn keel smaakt naar barbecue en spijt.', 'Hik… *rookwolkje*.'],
      kikker: ['Ik heb nog steeds zin in vliegjes. Is dat erg?', 'Ribbit… sorry. Gewoonte.'],
      mini: ['Ik ben weer gewoon groot. Nou ja, Snuf-groot.', 'Die mier en ik hebben nog een appeltje te schillen.'],
      reus: ['Au. Mijn knieën. Reus zijn is zwaar werk.', 'Ik denk dat ik een huisje heb geplet. Sorry!'],
      spiegel: ['Hij is weg… ik mis mezelf.', 'Zeven jaar ongeluk? Hoop het niet.'],
      flip: ['Mijn maag hangt nog ondersteboven.', 'Wat is boven? Wat is onder? Wat is soep?'],
      regenboog: ['Mijn achterkant heeft een kater. Kan dat?', 'Dat was de laatste regenboog. Voorlopig.'],
      tijd: ['Wauw. De tijd doet weer mee. Saai.', 'Ik heb vijf seconden geleefd die niemand zag.'],
      orakel: ['Ik zie weer gewoon. Jammer. Ook fijn.', 'Het Orakel is moe. Ik ook.'],
      propeller: ['Mijn neus is duizelig.', 'Wie heeft mijn wieken gestolen?'],
      disco: ['De muziek is op. Het feest in mijn hoofd niet.', 'Ik heb een monster leren dansen. Mijn levenswerk.'],
    },
    pop: 'POP!! Lek geprikt!', frogPoof: 'Kwaak!', mirrorBreak: '*kling*',
  },
  kids: {
    kwak: 'Meneer Kwak', shopTitle: 'De Toverkamer', shopSub: 'Legendarische toversnoepjes — elk snoepje een supertruc!',
    hello: ['Welkom in de Toverkamer! Mijn snoepjes zijn legendarisch. Echt waar, kwak!', 'Kies maar uit, Snuf! Elk snoepje doet iets geks.', 'Kwak kwak! Kijk maar rustig rond.'],
    broke: 'Oei, te weinig bolletjes! Zoek er nog een paar in het bos, kwak.', bye: 'Tot ziens, Snuf! Kwak kwak!',
    buy: 'Kies', price: 'bolletjes', have: n => 'Je hebt ' + n + ' bolletje' + (n === 1 ? '' : 's') + '.', close: 'Dag Meneer Kwak',
    busy: 'Even wachten…', upside: 'Eerst omdraaien!',
    btn: { vuur: '🔥<br>VUUR', tong: '👅<br>TONG', knal: '🌈<br>TOET', vlieg: '🚁<br>VLIEG' },
    items: {
      opblaas: ['Ballonbol-bonbon', 'je hoofd wordt een ballon: zweven!'],
      draak: ['Drakendrop', 'spuw vonkenballen met de VUUR-knop'],
      kikker: ['Kikkerkroon-snoepje', 'word een kikker: hoge sprongen + TONG'],
      mini: ['Krimpkauwgom', 'word piepklein: alles is reusachtig'],
      reus: ['Reuzenreep', 'word een reus: stamp stamp!'],
      spiegel: ['Spiegelsnoepje', 'een spiegel-Snuf doet alles na'],
      flip: ['Ondersteboven-spekje', 'loop op je kop!'],
      regenboog: ['Regenboogtoeter', 'zoef weg op een regenboog (TOET-knop)'],
      tijd: ['Tijdstop-lolly', 'alles staat stil, behalve jij'],
      orakel: ['Uilenoog-snoepje', 'zie de hele route van bovenaf'],
      propeller: ['Propellerneus-pastille', 'je neus wordt een propeller: vliegen!'],
      disco: ['Discodrop', 'alle monsters gaan dansen!'],
    },
    sell: {
      opblaas: 'Een Ballonbol-bonbon! Je hoofd wordt een ballon. Pas op voor prikkels!',
      draak: 'Drakendrop! Dan spuug je vonkjes, net als een echt draakje.',
      kikker: 'Het Kikkerkroon-snoepje! Dan word je een kikkerkoning, net als ik. Kwak!',
      mini: 'Krimpkauwgom! Dan ben je zo klein als een lieveheersbeestje.',
      reus: 'Een Reuzenreep! Dan ben je zo groot als een boom. Stamp stamp!',
      spiegel: 'Spiegelsnoepje! Dan krijg je een spiegel-vriendje dat alles nadoet.',
      flip: 'Ondersteboven-spekje! Dan loop je op je kop. Hihi!',
      regenboog: 'De Regenboogtoeter! Toet toet, en weg ben je op een regenboog!',
      tijd: 'Een Tijdstop-lolly! Alles staat even stil. Behalve jij!',
      orakel: 'Uilenoog-snoepje! Dan kijk je als een uil over het hele bos.',
      propeller: 'Propellerneus-pastille! Je neus gaat draaien en dan vlieg je!',
      disco: 'Discodrop! Dan gaan alle monsters dansen. Feest!',
    },
    use: {
      opblaas: ['Mijn hoofd is een ballon! Ik zweef!', 'Wieeee! Hoog in de lucht!', 'Niet prikken hoor!'],
      draak: ['Ik ben een draakje! Rawr!', 'Vonkjes! Kijk eens!', 'Wegwezen monsters, hier komt het draakje!'],
      kikker: ['Kwaak! Ik ben de kikkerkoning!', 'Mijn tong is supersnel!', 'Ribbit ribbit, hop hop!'],
      mini: ['Alles is zo GROOT!', 'Ik ben zo klein als een mier!', 'Hallo bloemetje, jij bent een boom!'],
      reus: ['Ik ben een REUS!', 'Stamp! Stamp! De grond trilt!', 'Kijk mij eens groot zijn!'],
      spiegel: ['Hoi spiegel-Snuf!', 'Doe me na! Hihi!', 'Samen pakken we alle bolletjes!'],
      flip: ['Ik loop op mijn kop!', 'Het bos hangt ondersteboven!', 'Wieee, alles is andersom!'],
      regenboog: ['Toet toet! Regenboog!', 'Zoef! Ik ben een regenboog-raket!', 'Wat een mooie kleuren!'],
      tijd: ['Alles staat stil! Hihi!', 'Ssst… de tijd slaapt even.', 'Ik ben de baas van de klok!'],
      orakel: ['Ik zie het hele bos!', 'Oehoe! Uilenogen!', 'Daar moet ik heen!'],
      propeller: ['Mijn neus is een propeller!', 'Ik vlieg als een helikopter!', 'Brrrrrrr! Omhoog!'],
      disco: ['Disco! Iedereen dansen!', 'Kijk, de monsters dansen mee!', 'Wat een feest!'],
    },
    after: {
      opblaas: ['Pfff… mijn hoofd is weer gewoon.', 'Dat was hoog!'],
      draak: ['Mijn mond is nog een beetje warm.', 'Dag draakje!'],
      kikker: ['Weer gewoon Snuf. Kwak… oeps!', 'Dag kikkerkroon!'],
      mini: ['Weer groot! Nou ja, Snuf-groot.', 'Dag miertjes!'],
      reus: ['Weer gewoon klein Snuf.', 'Dat was een reuzenavontuur!'],
      spiegel: ['Dag spiegel-vriendje!', 'Waar is mijn tweeling?'],
      flip: ['Pfoe, weer rechtop!', 'Mijn hoofd tolt een beetje.'],
      regenboog: ['De regenboog is op.', 'Toet… op.'],
      tijd: ['De tijd loopt weer!', 'Tik tak, daar gaan we weer.'],
      orakel: ['Dag uilenogen!', 'Nu weet ik de weg!'],
      propeller: ['Mijn neus is weer gewoon.', 'Landen!'],
      disco: ['Het feest is voorbij!', 'Wat dansten die monsters leuk!'],
    },
    pop: 'POP! Ballon kapot!', frogPoof: 'Kwaak!', mirrorBreak: '*kling*',
  },
};
const TX = () => T[KIDS() ? 'kids' : 'adult'];
export const itemName = id => TX().items[id]?.[0] || id;
export const itemInfo = id => TX().items[id]?.[1] || '';

// ============================== SETUP ==============================
let P0 = null;
export function setupLegend(a) {
  api = a;
  if (!P0 && a.P) P0 = { radius: a.P.radius, height: a.P.height, stepUp: a.P.stepUp };
  injectStyle();
  // knoppen/toetsen (één keer)
  if (!setupLegend.keys) {
    setupLegend.keys = true;
    addEventListener('keydown', e => { const id = KEYMAP[e.code]; if (!id || e.repeat || !S) return; S.press[id] = true; S.hold[id] = true; });
    addEventListener('keyup', e => { const id = KEYMAP[e.code]; if (id && S) S.hold[id] = false; });
  }
  queueMicrotask(() => { try { if (window.__snuf) window.__snuf.legend = DEBUG; } catch {} });
}
const KEYMAP = { KeyF: 'vuur', KeyT: 'tong', KeyG: 'knal', KeyV: 'vlieg' };
const BTN_OF = { draak: 'vuur', kikker: 'tong', regenboog: 'knal', propeller: 'vlieg' };

function injectStyle() {
  if (document.getElementById('lgStyle')) return;
  const st = document.createElement('style'); st.id = 'lgStyle';
  st.textContent = `
.lgPad{position:fixed;pointer-events:auto;width:74px;height:74px;border-radius:50%;border:4px solid var(--ink,#1d1240);box-shadow:0 6px 0 var(--ink,#1d1240),0 0 26px #ff8a3c88;padding:0;display:grid;place-items:center;font:800 13px/1.05 inherit;color:#1d1240;text-align:center;animation:lgIn .35s ease-out}
.lgPad.on,.lgPad:active{transform:translateY(4px);box-shadow:0 2px 0 var(--ink,#1d1240)}
.lgPad[data-s="0"]{right:calc(24px + env(safe-area-inset-right));bottom:calc(140px + env(safe-area-inset-bottom))}
.lgPad[data-s="1"]{right:calc(24px + env(safe-area-inset-right));bottom:calc(226px + env(safe-area-inset-bottom))}
.lgPad[data-s="2"]{right:calc(112px + env(safe-area-inset-right));bottom:calc(150px + env(safe-area-inset-bottom))}
.lgPad[data-s="3"]{right:calc(112px + env(safe-area-inset-right));bottom:calc(236px + env(safe-area-inset-bottom))}
@media (max-height:500px){.lgPad{width:62px;height:62px;font-size:11px}
.lgPad[data-s="0"]{bottom:calc(112px + env(safe-area-inset-bottom))}.lgPad[data-s="1"]{bottom:calc(184px + env(safe-area-inset-bottom))}
.lgPad[data-s="2"]{right:calc(96px + env(safe-area-inset-right));bottom:calc(116px + env(safe-area-inset-bottom))}.lgPad[data-s="3"]{right:calc(96px + env(safe-area-inset-right));bottom:calc(188px + env(safe-area-inset-bottom))}}
@media (max-height:340px){.lgPad{width:52px;height:52px;font-size:10px}.lgPad[data-s="0"]{bottom:calc(92px + env(safe-area-inset-bottom))}.lgPad[data-s="1"]{bottom:calc(150px + env(safe-area-inset-bottom))}
.lgPad[data-s="2"]{right:calc(82px + env(safe-area-inset-right));bottom:calc(92px + env(safe-area-inset-bottom))}.lgPad[data-s="3"]{right:calc(82px + env(safe-area-inset-right));bottom:calc(150px + env(safe-area-inset-bottom))}}
.lgPad.vuur{background:radial-gradient(circle at 40% 35%,#fff3a0,#ffb030 45%,#ff5a1a)}
.lgPad.tong{background:radial-gradient(circle at 40% 35%,#ffe0f0,#ff7ab8 55%,#d23a7a)}
.lgPad.knal{background:conic-gradient(#ff5a5a,#ffb030,#ffe84a,#5fff8a,#5fd8ff,#9a6aff,#ff5ad8,#ff5a5a)}
.lgPad.vlieg{background:radial-gradient(circle at 40% 35%,#e0fff6,#5fffd0 55%,#1aa88a)}
.lgPad.cd{filter:grayscale(.6) brightness(.8)}
@keyframes lgIn{from{transform:scale(.2);opacity:0}to{transform:scale(1);opacity:1}}
#lgChips{position:fixed;top:calc(62px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left));z-index:11;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start;gap:4px}
#lgChips i{font-style:normal;font-weight:800;font-size:14px;padding:1px 9px;border-radius:999px;background:#120c35d0;border:2px solid var(--c,#fff);color:#fff;box-shadow:0 0 10px var(--c,#fff);white-space:nowrap}
#lgChips i.end{opacity:.55}
@media (max-height:500px){#lgChips{top:calc(54px + env(safe-area-inset-top))}#lgChips i{font-size:12px;padding:0 7px}}
#lgFx{position:fixed;inset:0;pointer-events:none;z-index:6;opacity:0;transition:opacity .4s}
#lgFx.tijd{opacity:1;background:radial-gradient(ellipse at center,transparent 45%,#9ab0ff55 80%,#30407acc 100%)}
#lgFx.orakel{opacity:1;background:radial-gradient(ellipse at center,transparent 50%,#ffd84a33 78%,#5a3a00cc 100%)}
#lgFx.disco{opacity:1;background:radial-gradient(circle at 20% 30%,#ff4dff22,transparent 30%),radial-gradient(circle at 80% 60%,#4dffff22,transparent 30%);animation:lgDisco .5s steps(2) infinite}
@keyframes lgDisco{50%{filter:hue-rotate(120deg)}}
#lgClock{position:fixed;left:50%;top:50%;width:min(52vh,52vw);height:min(52vh,52vw);margin:calc(min(52vh,52vw)/-2) 0 0 calc(min(52vh,52vw)/-2);border-radius:50%;border:6px solid #ffffff55;box-shadow:0 0 40px #cfd8ff66,inset 0 0 40px #cfd8ff44;pointer-events:none;z-index:6;opacity:0;transition:opacity .5s}
#lgClock.on{opacity:.55}
#lgClock b{position:absolute;left:50%;bottom:50%;width:6px;margin-left:-3px;height:42%;background:#fff;border-radius:3px;transform-origin:50% 100%;box-shadow:0 0 10px #fff}
#lgClock b.m{height:30%;width:9px;margin-left:-4.5px;opacity:.8}
#lgShop .card{max-width:min(760px,96vw);padding:14px 16px 12px;background:linear-gradient(160deg,#0f3a26,#06180f 70%);border:4px solid #d8b24a;box-shadow:0 0 50px #39ff6a55,inset 0 0 40px #000a;text-align:left;max-height:94vh;display:flex;flex-direction:column}
#lgShop.kids .card{background:linear-gradient(160deg,#4a2a8a,#1a1248 70%);border-color:#ffd84a;box-shadow:0 0 50px #ff6ad588}
.lgHead{display:flex;gap:12px;align-items:center}
.lgHead canvas{flex:none;width:84px;height:84px;border-radius:50%;border:3px solid #d8b24a;background:#0a2016;box-shadow:0 0 18px #39ff6a66}
.lgHead h2{margin:0;font-size:28px;color:#ffe08a;text-shadow:0 2px 0 #000}
.lgHead p{margin:2px 0 0;font-size:14px;opacity:.85}
#lgSay{margin:8px 0 6px;padding:7px 12px;border-radius:14px;background:#00000055;border:2px solid #d8b24a66;font-style:italic;font-size:15px;min-height:2.4em}
#lgW{color:#ffd84a;font-weight:800;font-size:15px;margin:0 0 6px}
#lgList{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:7px;overflow-y:auto;padding:2px 4px 4px 0;min-height:0;flex:1 1 auto}
.lgIt{display:flex;align-items:center;gap:9px;padding:6px 8px;border-radius:14px;background:#ffffff10;border:2px solid #ffffff22}
.lgIt .ic{flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;font-size:26px;background:radial-gradient(circle,var(--c) 0%,transparent 75%);border:2px solid var(--c)}
.lgIt span{flex:1;min-width:0}
.lgIt b{display:block;font-size:15px;color:#fff}
.lgIt small{display:block;font-size:12px;opacity:.78;line-height:1.15}
.lgIt button{flex:none;min-width:58px;min-height:40px;border-radius:999px;border:3px solid #1d1240;background:#ffd84a;font-weight:800;font-size:14px;box-shadow:0 3px 0 #1d1240}
.lgIt button:disabled{opacity:.4}
.lgIt button:active{transform:translateY(2px);box-shadow:0 1px 0 #1d1240}
.lgIt.got{animation:lgGot .6s}
@keyframes lgGot{30%{background:#ffd84a55;transform:scale(1.03)}}
#lgShop .big{margin-top:8px;min-height:44px;font-size:17px;flex:none}
@media (max-height:500px){.lgHead canvas{width:56px;height:56px}.lgHead h2{font-size:21px}.lgHead p{font-size:12px}#lgSay{font-size:13px;margin:5px 0 4px;padding:4px 10px;min-height:0}#lgW{font-size:13px;margin:0 0 4px}
.lgIt{padding:4px 6px}.lgIt .ic{width:36px;height:36px;font-size:20px}.lgIt b{font-size:13px}.lgIt small{font-size:11px}.lgIt button{min-height:34px;min-width:50px;font-size:12px}#lgShop .big{min-height:38px;font-size:15px;margin-top:5px}#lgShop .card{padding:10px 12px 8px}}
`;
  document.head.appendChild(st);
}

// ============================== WINKEL ==============================
let shopEl = null, shopNpc = null;
function kwakPortrait(cv) {
  const x = cv.getContext('2d'), W = cv.width, K = KIDS();
  x.clearRect(0, 0, W, W);
  const g = x.createRadialGradient(W / 2, W * 0.4, 4, W / 2, W / 2, W / 2); g.addColorStop(0, K ? '#5a3aa0' : '#1d5a3a'); g.addColorStop(1, K ? '#1a1248' : '#061a10');
  x.fillStyle = g; x.fillRect(0, 0, W, W);
  // pak + das + gouden ketting
  x.fillStyle = K ? '#3a2a8a' : '#111'; x.beginPath(); x.ellipse(W / 2, W * 1.02, W * 0.46, W * 0.36, 0, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.moveTo(W * 0.42, W * 0.7); x.lineTo(W / 2, W * 0.95); x.lineTo(W * 0.58, W * 0.7); x.fill();
  x.fillStyle = K ? '#ff5ad8' : '#c8202a'; x.beginPath(); x.moveTo(W * 0.47, W * 0.72); x.lineTo(W * 0.53, W * 0.72); x.lineTo(W * 0.51, W * 0.95); x.lineTo(W * 0.49, W * 0.95); x.fill();
  x.strokeStyle = '#ffd84a'; x.lineWidth = W * 0.025; x.beginPath(); x.arc(W / 2, W * 0.66, W * 0.18, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
  // kikkerkop
  x.fillStyle = '#3fae4a'; x.beginPath(); x.ellipse(W / 2, W * 0.5, W * 0.33, W * 0.24, 0, 0, 7); x.fill();
  x.fillStyle = '#8ad870'; x.beginPath(); x.ellipse(W / 2, W * 0.58, W * 0.22, W * 0.12, 0, 0, 7); x.fill();
  for (const s of [-1, 1]) { x.fillStyle = '#3fae4a'; x.beginPath(); x.arc(W / 2 + s * W * 0.16, W * 0.32, W * 0.11, 0, 7); x.fill(); }
  if (K) { for (const s of [-1, 1]) { x.fillStyle = '#fff'; x.beginPath(); x.arc(W / 2 + s * W * 0.16, W * 0.31, W * 0.075, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(W / 2 + s * W * 0.15, W * 0.32, W * 0.035, 0, 7); x.fill(); }
    x.fillStyle = '#ffd84a'; x.beginPath(); x.moveTo(W * 0.36, W * 0.22); for (let i = 0; i <= 4; i++) { x.lineTo(W * (0.36 + i * 0.07), W * (i % 2 ? 0.08 : 0.14)); } x.lineTo(W * 0.64, W * 0.22); x.fill(); }
  else { x.fillStyle = '#0a0a0a'; x.beginPath(); x.roundRect(W * 0.24, W * 0.26, W * 0.22, W * 0.1, W * 0.03); x.roundRect(W * 0.54, W * 0.26, W * 0.22, W * 0.1, W * 0.03); x.fill(); x.fillRect(W * 0.45, W * 0.29, W * 0.1, W * 0.02);
    x.fillStyle = '#ffffff55'; x.fillRect(W * 0.27, W * 0.275, W * 0.05, W * 0.02); x.fillRect(W * 0.57, W * 0.275, W * 0.05, W * 0.02);
    // sigaar met gloed
    x.fillStyle = '#7a4a26'; x.save(); x.translate(W * 0.64, W * 0.56); x.rotate(-0.2); x.fillRect(0, -W * 0.018, W * 0.2, W * 0.036); x.fillStyle = '#ff6a1a'; x.fillRect(W * 0.19, -W * 0.018, W * 0.03, W * 0.036); x.restore(); }
  x.strokeStyle = '#1a5a22'; x.lineWidth = W * 0.02; x.beginPath(); x.arc(W / 2, W * 0.5, W * 0.16, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke();
}
function buildShop() {
  shopEl = document.createElement('div'); shopEl.className = 'screen'; shopEl.id = 'lgShop'; shopEl.hidden = true;
  shopEl.innerHTML = '<div class="card"><div class="lgHead"><canvas width="168" height="168"></canvas><div><h2></h2><p></p></div></div><div id="lgSay"></div><div id="lgW"></div><div id="lgList"></div><button class="big" id="lgClose"></button></div>';
  document.body.appendChild(shopEl);
  shopEl.querySelector('#lgClose').onclick = () => { api.audio.sfx('click'); closeLegendShop(true); };
}
export function openLegendShop(npc) {
  const g = api?.game; if (!g || !g.player) return;
  if (!shopEl) buildShop();
  shopNpc = npc || null;
  const X = TX();
  shopEl.classList.toggle('kids', KIDS());
  kwakPortrait(shopEl.querySelector('canvas'));
  shopEl.querySelector('h2').textContent = X.shopTitle + ' · ' + (npc?.name || X.kwak);
  shopEl.querySelector('.lgHead p').textContent = X.shopSub;
  shopEl.querySelector('#lgClose').textContent = X.close;
  const w = api.wallet(g);
  setShopSay(w < Math.min(...LEGEND_ITEMS.map(i => i.price)) ? X.broke : pick(X.hello));
  renderShop();
  shopEl.hidden = false; api.setState('shop'); api.endAllPointers?.(); api.audio.sfx('lgShop');
}
function setShopSay(text) { const el = shopEl.querySelector('#lgSay'); el.textContent = '“' + text + '”'; }
function renderShop() {
  const g = api.game, X = TX(), K = KIDS(), w = api.wallet(g), list = shopEl.querySelector('#lgList');
  shopEl.querySelector('#lgW').textContent = '✦ ' + X.have(w) + (api.bag ? '   🎒 ' + IDS.reduce((n, k) => n + (api.bag[k] || 0), 0) + ' combi' + (K ? '-snoepjes' : '\'s') + ' in je rugzak' : '');
  list.innerHTML = '';
  for (const it of LEGEND_ITEMS) {
    const row = document.createElement('div'); row.className = 'lgIt'; row.style.setProperty('--c', it.kleur); row.dataset.id = it.id;
    const ic = document.createElement('i'); ic.className = 'ic'; ic.textContent = it.icon[K ? 1 : 0];
    const sp = document.createElement('span'); sp.innerHTML = '<b></b><small></small>';
    sp.firstChild.textContent = itemName(it.id) + (api.bag?.[it.id] ? '  ×' + api.bag[it.id] : '');
    sp.lastChild.textContent = itemInfo(it.id) + ' · ' + Math.round(it.time) + ' s';
    const b = document.createElement('button'); b.textContent = it.price + ' ✦'; b.disabled = w < it.price;
    b.onclick = () => buyLegend(it.id, row);
    row.append(ic, sp, b); list.appendChild(row);
  }
}
function buyLegend(id, row) {
  const g = api.game, it = ITEM[id]; if (!g || !it) return;
  if (api.wallet(g) < it.price) { api.audio.sfx('hurt'); setShopSay(TX().broke); return; }
  api.spend(it.price); api.bagAdd(id); api.audio.sfx('lgBuy');
  setShopSay(TX().sell[id]);
  renderShop();
  const r = shopEl.querySelector('.lgIt[data-id="' + id + '"]'); if (r) { r.classList.remove('got'); void r.offsetWidth; r.classList.add('got'); }
}
export function closeLegendShop(talk) {
  if (!shopEl || shopEl.hidden) return;
  shopEl.hidden = true;
  if (api.getState() === 'shop') api.setState('play');
  if (api.input) { api.input.jump = false; api.input.talk = false; }
  if (talk) api.say(shopNpc?.name || TX().kwak, TX().bye, 2800);
}

// ============================== PROP (wat Snuf in het eet-scènetje opeet) ==============================
export function makeProp(id) {
  const it = ITEM[id] || LEGEND_ITEMS[0], col = new THREE.Color(it.kleur), K = KIDS();
  const grp = new THREE.Group();
  const mA = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.25 });
  const mB = new THREE.MeshStandardMaterial({ color: 0xffd84a, emissive: 0xffa020, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.4 });
  if (K) {   // snoepje in een gedraaid papiertje
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 9), mA); grp.add(ball);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.035, 8), mB); w.rotation.z = s * Math.PI / 2; w.position.x = s * 0.042; grp.add(w); }
  } else {   // tweekleurige 'combi'-capsule met gouden bandje
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.035, 4, 10), mA); a.rotation.z = Math.PI / 2; grp.add(a);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.012, 12), mB); band.rotation.z = Math.PI / 2; grp.add(band);
  }
  return grp;
}

// ============================== DEELTJES (1 draw call) ==============================
function makeFx(scene, tex, max = 900) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uScale: { value: 400 } },
    vertexShader: 'attribute float aSize; attribute vec4 aCol; varying vec4 vCol; uniform float uScale;\nvoid main(){ vCol = aCol; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / max(0.2, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying vec4 vCol;\nvoid main(){ vec4 t = texture2D(map, gl_PointCoord); float a = vCol.a * t.a; if (a < 0.004) discard; gl_FragColor = vec4(vCol.rgb * t.rgb, a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  mat.userData.shared = true;
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
  const vel = new Float32Array(max * 3), life = new Float32Array(max), age = new Float32Array(max), s0 = new Float32Array(max), grow = new Float32Array(max),
    grav = new Float32Array(max), drag = new Float32Array(max), rgb = new Float32Array(max * 3), a0 = new Float32Array(max);
  let head = 0, live = 0;
  return {
    pts,
    emit(x, y, z, vx, vy, vz, l, sz, hex, gr = 0, dr = 0, gw = 0, alpha = 1) {
      const i = head; head = (head + 1) % max;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      life[i] = l; age[i] = 0; s0[i] = sz; grow[i] = gw; grav[i] = gr; drag[i] = dr; a0[i] = alpha;
      _c.setHex(hex); rgb[i * 3] = _c.r; rgb[i * 3 + 1] = _c.g; rgb[i * 3 + 2] = _c.b; live = max;
    },
    burst(p, n, speed, l, sz, cols, gr = 0, dr = 1.5, gw = 0, up = 0) {
      for (let k = 0; k < n; k++) {
        _v4.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)); if (_v4.lengthSq() > 1) _v4.multiplyScalar(0.7);
        this.emit(p.x, p.y, p.z, _v4.x * speed, _v4.y * speed + up, _v4.z * speed, l * rnd(0.6, 1.2), sz * rnd(0.6, 1.3), pick(cols), gr, dr, gw);
      }
    },
    update(dt, cam, renderer) {
      if (cam && renderer) { const h = renderer.getDrawingBufferSize(_v2.set(0, 0, 0)).y || 400; mat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)); }
      if (!live) return;
      let any = 0;
      for (let i = 0; i < max; i++) {
        if (age[i] >= life[i]) { if (col[i * 4 + 3] !== 0) { col[i * 4 + 3] = 0; size[i] = 0; } continue; }
        any++;
        age[i] += dt; const k = age[i] / life[i], d = Math.exp(-drag[i] * dt);
        vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt; vel[i * 3 + 2] *= d;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        col[i * 4] = rgb[i * 3]; col[i * 4 + 1] = rgb[i * 3 + 1]; col[i * 4 + 2] = rgb[i * 3 + 2]; col[i * 4 + 3] = Math.max(0, fade) * a0[i];
        size[i] = s0[i] * (1 + grow[i] * k);
      }
      if (!any) live = 0;
      geo.attributes.position.needsUpdate = true; geo.attributes.aCol.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
    },
    dispose() { pts.parent?.remove(pts); geo.dispose(); mat.dispose(); },
  };
}

// ============================== TOESTAND PER LEVEL ==============================
let S = null;
function ensure(g) {
  if (S && S.g === g) return S;
  if (S) teardownAll(false);
  const glow = api.env?.makeGlowTexture ? api.env.makeGlowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)') : null;
  S = { g, glow, fx: makeFx(g.scene, glow), on: {}, press: {}, hold: {}, btns: {}, intro: null, sayT: 0, lastVy: 0, size: 1, lastGround: 0,
    fireballs: [], light: null, rings: [], chipKey: '', camN: new THREE.Vector3(), camL: new THREE.Vector3(), wasGrounded: true, prevVy: 0 };
  // monsters: dansende monsters bijten niet, reus/dash/kikker kunnen niet geraakt worden maar winnen
  const mc = api.monsterCtx;
  if (mc && !mc._lgWrapped) {
    const orig = mc.onHitPlayer; mc._lgWrapped = true;
    mc.onHitPlayer = (m, dir, dmg) => { try { if (S && legendHit(m)) return; } catch (e) { console.warn(e); } return orig(m, dir, dmg); };
  }
  return S;
}
function legendHit(m) {
  if (m._lgDance) return true;
  const s = S, g = s.g, p = g.player;
  if (!p) return false;
  const giant = s.size > 1.6, dash = s.on.regenboog?.dashT > 0;
  if (giant || dash) { const dx = p.pos.x - m.pos.x, dz = p.pos.z - m.pos.z; api.killMonster(m, dx, dz); s.fx.burst(_v.copy(m.pos).setY(m.pos.y + 0.6), 26, 5, 0.7, 0.5, dash ? RAINBOW : [0xffb040, 0xffffff], 4); if (giant) { g.shake = Math.max(g.shake, 0.25); api.audio.sfx('lgThud'); } return true; }
  return false;
}
const RAINBOW = [0xff4a4a, 0xffa030, 0xffe84a, 0x5fff8a, 0x5fd8ff, 0x8a6aff, 0xff5ad8];

// hoeveel tijd een item nog heeft (langste lopende dosis)
function leftTime(g, id) { let t = g.pills?.[id] || 0; if (g.extra) for (const d of g.extra) if (d.kind === 'pill' && d.k === id) t = Math.max(t, d.t); return t; }
function endDose(g, id) {   // dosis meteen laten aflopen (kater volgt via de gewone weg)
  if (g.extra) g.extra = g.extra.filter(d => !(d.kind === 'pill' && d.k === id));
  if (g.pills?.[id] > 0) g.pills[id] = 0.001;
}
const active = (s, id) => !!(s.on[id] && !s.on[id].ending);

// ============================== MAIN-HAKEN ==============================
// na het innemen (vanuit main.takePill): korte transformatie-scène
export function onTake(id) {
  const g = api?.game; if (!g?.player) return;
  const s = ensure(g), first = !s.on[id] || s.on[id].ending;
  if (s.on[id]?.ending) finishItem(s, id);
  api.audio.sfx('lgMagic');
  if (g.platPending) return;   // de 6e: Snuf gaat zo plat, geen show
  const dur = first ? (INTRO[id] || 1.4) : 0.7;
  s.intro = { id, T: 0, dur, first, ev: {}, yaw0: g.player.yaw };
  if (first && dur > 0.8) g.lgBusy = true;
  s.sayT = 0;
  setTimeout(() => { if (api.game === g && s.on[id] && !s.on[id].ending) { api.say('Snuf', pick(TX().use[id]), 3000); g.sayFxT = Math.max(g.sayFxT || 0, 7); } }, (dur + 0.3) * 1000);
}
const INTRO = { opblaas: 1.9, draak: 1.5, kikker: 1.4, mini: 1.4, reus: 1.7, spiegel: 1.7, flip: 1.1, regenboog: 1.3, tijd: 1.3, orakel: 4.8, propeller: 1.4, disco: 1.6 };

export function updateLegend(dt, t) {
  const g = api?.game; if (!g?.player) return;
  const s = ensure(g), p = g.player;
  // ---- reconcile: welke items zijn actief? ----
  for (const id of IDS) {
    const n = api.doseCount(g, 'pill', id), st = s.on[id];
    if (n > 0 && !st) startItem(s, id, n);
    else if (n > 0 && st && st.ending) { finishItem(s, id); startItem(s, id, n); }
    else if (n === 0 && st && !st.ending) { st.ending = true; st.endT = 0; try { DEF[id].end?.(s, st); } catch (e) { console.warn(e); } sayAfter(s, id); }
    else if (st) st.n = n;
  }
  // ---- vermenigvuldigers ----
  const sizeT = clamp(Math.pow(0.3, cnt(s, 'mini')) * Math.pow(3, cnt(s, 'reus')), 0.12, 4);
  s.size += (sizeT - s.size) * Math.min(1, dt * (sizeT > s.size ? 2.2 : 3));
  if (Math.abs(s.size - sizeT) < 0.004) s.size = sizeT;
  const sz = s.size;
  let spd = sz < 1 ? 0.62 + 0.38 * sz : Math.min(1.55, 1 + 0.22 * (sz - 1));
  let jmp = sz < 1 ? 0.72 + 0.28 * sz : Math.min(1.45, 1 + 0.14 * (sz - 1));
  if (active(s, 'kikker')) { jmp *= 1.75; spd *= 1.12; }
  if (active(s, 'opblaas')) spd *= 0.85;
  const flipOn = active(s, 'flip'), balloon = active(s, 'opblaas'), prop = active(s, 'propeller');
  const deflate = balloon && leftTime(g, 'opblaas') < 3.6;
  // zwaartekracht: flip bepaalt de richting (plafond-lopen), de ballon maakt alles zachtjes zwevend
  const inflating = s.intro?.id === 'opblaas' && s.intro.first && s.intro.T < 1.35;
  let G = 1;
  if (flipOn) G = balloon && !inflating ? -0.3 : -1;
  else if (balloon && !inflating) G = deflate ? 0.12 : -0.2 * Math.min(2, cnt(s, 'opblaas'));
  if (prop) G *= s.hold.vlieg ? 0.12 : 0.32;
  g.lgSpeed = spd; g.lgJump = jmp; g.lgGrav = G;
  g.lgTime = active(s, 'tijd') ? 0.015 : null;
  // ---- natuurkunde: maat ----
  if (api.P && P0) {
    api.P.radius = P0.radius * clamp(sz, 0.38, 1.75); api.P.height = P0.height * sz; api.P.stepUp = Math.max(0.25, P0.stepUp * clamp(sz, 0.5, 2.6));
  }
  p.ch.root.scale.setScalar(sz);
  // ---- verticaal: plafond (flip/ballon/propeller) ----
  verticalPost(s, g, p, dt, t, G, flipOn, balloon, deflate, prop);
  // ---- blokkade voor de rugzak ----
  g.lgBlock = g.lgBusy ? TX().busy : (s.on.flip && p.grounded && s.ceil) ? TX().upside : '';
  // ---- items ----
  for (const id of IDS) {
    const st = s.on[id]; if (!st) continue;
    try { if (st.ending) { st.endT += dt; if (DEF[id].done(s, st, dt, t)) finishItem(s, id); } else DEF[id].update(s, st, dt, t); }
    catch (e) { console.warn('legend', id, e); finishItem(s, id); }
  }
  updateIntro(s, g, dt, t);
  updateFireballs(s, g, dt);
  updateRings(s, dt);
  updateButtons(s, g);
  updateChips(s, g);
  // reus: stampen bij landen, dreun bij stappen
  const landed = p.grounded && !s.wasGrounded;
  if (sz > 1.6 && landed && s.prevVy < -3.5) stomp(s, g, p, sz);
  if (sz > 1.6 && p.grounded && Math.hypot(p.vel.x, p.vel.z) > 1.5) { s.stepAcc = (s.stepAcc || 0) + Math.hypot(p.vel.x, p.vel.z) * dt; if (s.stepAcc > 1.4 * sz) { s.stepAcc = 0; api.audio.sfx('lgThud'); g.shake = Math.max(g.shake, 0.1); s.fx.burst(_v.set(p.pos.x, p.pos.y + 0.1, p.pos.z), 8, 2.5, 0.6, 0.5, [0x9a8a7a, 0xc9b8a0], -1, 2); } }
  if (sz < 0.7 && s.wasGrounded && !p.grounded && p.vel.y > 3) api.audio.sfx('lgSqueak');
  s.wasGrounded = p.grounded; s.prevVy = p.vel.y;
  // zinnetjes tijdens het effect
  s.sayT += dt;
  if (s.sayT > 11) {
    s.sayT = rnd(0, 3); const ids = IDS.filter(id => active(s, id));
    if (ids.length && !g.player.talkingTo && !(g.self?.anim >= 0) && Math.random() < 0.7) { api.say('Snuf', pick(TX().use[pick(ids)]), 2800); g.sayFxT = Math.max(g.sayFxT || 0, 6); }
  }
  s.fx.update(dt, g.camera, api.renderer);
}
const cnt = (s, id) => (s.on[id] && !s.on[id].ending ? Math.max(1, s.on[id].n || 1) : 0);

function sayAfter(s, id) {
  const g = s.g;
  setTimeout(() => { if (api.game === g && !g.player?.talkingTo) api.say('Snuf', pick(TX().after[id]), 2800); }, 900);
}
function startItem(s, id, n) {
  const st = s.on[id] = { n, T: 0, ending: false, endT: 0 };
  try { DEF[id].start(s, st); } catch (e) { console.warn('legend start', id, e); }
  return st;
}
function finishItem(s, id) {
  const st = s.on[id]; if (!st) return;
  delete s.on[id];
  try { DEF[id].dispose(s, st); } catch (e) { console.warn('legend dispose', id, e); }
  if (s.intro?.id === id) { s.intro = null; if (s.g) s.g.lgBusy = false; }
}

// ---- verticale nabewerking na updatePlayer ----
function ceilAt(s, g, x, z, H) {
  const L = g.level;
  for (const r of L.interiors || []) if (r.min && r.max && x > r.min.x && x < r.max.x && z > r.min.z && z < r.max.z && g.player.pos.y < r.max.y && g.player.pos.y > r.min.y - 0.5) return r.max.y - 0.08;
  let gh = null; try { gh = L.groundHeight(x, z); } catch {}
  if (gh != null) s.lastGround = gh;
  return Math.max(s.lastGround + H, s.ceilMin ?? -1e9);
}
function verticalPost(s, g, p, dt, t, G, flipOn, balloon, deflate, prop) {
  const P = api.P;
  s.ceil = false;
  if (G < 0) {
    // impulsen (springen, salto, stomp) gaan bij omgekeerde zwaartekracht de andere kant op
    if (flipOn && p.vel.y - s.lastVy > 4) { p.vel.y = s.lastVy - (p.vel.y - s.lastVy) * 0.95; p.grounded = false; }
    const H = flipOn ? 7.5 : balloon ? 10 : 12;
    const cy = ceilAt(s, g, p.pos.x, p.pos.z, H);
    if (balloon && !flipOn) p.vel.y = Math.min(p.vel.y, 3.2, (cy - p.pos.y - P.height) * 1.6 + 0.25);
    else p.vel.y = Math.min(p.vel.y, 16);
    if (p.pos.y + P.height > cy) {
      p.pos.y = cy - P.height; if (p.vel.y > 0) p.vel.y = 0;
      if (flipOn) { if (!s.onCeil) { api.audio.sfx('land'); s.fx.burst(_v.set(p.pos.x, cy, p.pos.z), 10, 2, 0.5, 0.35, [0xc9a8ff, 0xffffff]); } p.grounded = true; p.groundRef = null; p.jumps = 0; p.flip = -1; s.onCeil = true; s.ceil = true; }
    } else s.onCeil = false;
    if (balloon && !flipOn) { p.pos.y += Math.sin(t * 1.7) * 0.15 * dt; p.pos.x += Math.sin(t * 0.37) * 0.6 * dt; p.pos.z += Math.cos(t * 0.29) * 0.5 * dt; }
  } else {
    s.onCeil = false;
    if (deflate) p.vel.y = Math.max(p.vel.y, -2.4);
  }
  if (prop) {
    const up = G < 0 ? -1 : 1;
    if (s.hold.vlieg) {
      let gh = null; try { gh = g.level.groundHeight(p.pos.x, p.pos.z); } catch {}
      if (gh != null) s.lastGround = gh;
      const top = (s.lastGround ?? p.pos.y) + 11;
      const want = up > 0 && p.pos.y > top ? 0 : 6.5 * up;
      p.vel.y += (want - p.vel.y) * Math.min(1, dt * 5); p.grounded = false;
    } else if (up > 0) p.vel.y = Math.max(p.vel.y, -3.2);
  }
  s.lastVy = p.vel.y;
  g.lgCeil = s.onCeil;
}

// ============================== CAMERA ==============================
export function legendCamera(dt, t) {
  const g = api?.game, s = S; if (!g?.player || !s || s.g !== g) return;
  const c = g.camera, p = g.player, cam = api.cam;
  const inScene = g.self?.anim >= 0 || g.sniff?.anim >= 0 || g.blow?.anim >= 0;
  const fl = s.on.flip, flipVis = fl ? fl.vis || 0 : 0;
  applyFlipCss(flipVis);
  if (inScene) return;
  const C = _v.copy(c.position), L = _v2.copy(cam.look); let reorient = false;
  // 0) zweven/vliegen: camera tilt mee omhoog (main laat de focus bewust achterblijven bij sprongen)
  const fly = (active(s, 'opblaas') || active(s, 'propeller')) && !p.grounded && !(fl && !fl.ending);
  const headK = s.on.opblaas?.k || 1;
  const want = fly ? Math.max(0, p.pos.y + (0.75 + 0.5 * (headK - 1)) * s.size - L.y) : 0;
  s.camLift = (s.camLift || 0) + (want - (s.camLift || 0)) * Math.min(1, dt * 4);
  if (s.camLift > 0.01) { C.y += s.camLift; L.y += s.camLift; }
  if (headK > 1.2) { _v3.subVectors(C, L); C.copy(L).addScaledVector(_v3, 1 + 0.3 * (headK - 1)); }
  // 1) maat: camera schaalt mee rond een verschoven kijkpunt (oriëntatie blijft, dus trip-zwaai blijft ook)
  const sz = s.size;
  if (Math.abs(sz - 1) > 0.01) {
    const k = sz < 1 ? Math.max(0.42, 0.3 + 0.7 * sz) : Math.min(2.3, 1 + 0.55 * (sz - 1));
    const dy = 1.05 * (sz - 1) * (sz < 1 ? 0.92 : 0.8);
    _v3.subVectors(C, L); L.y += dy; C.copy(L).addScaledVector(_v3, k);
    if (sz > 1.2 && api.camFree) { _v4.subVectors(C, L); const len = _v4.length(); _v4.multiplyScalar(1 / len); const fr = api.camFree(L, _v4, len); if (fr < len) C.copy(L).addScaledVector(_v4, Math.max(1.5, fr - 0.3)); }
  }
  // 2) ondersteboven: camera gespiegeld onder Snuf (het canvas zelf wordt verticaal gespiegeld via CSS)
  if (fl && flipVis > 0.5) {
    const off = L.y - p.pos.y, ly = p.pos.y + api.P.height - off;
    const cy = ly - (C.y - L.y);
    L.y = ly; C.y = cy; reorient = true;
    let gh = null; try { gh = g.level.groundHeight(C.x, C.z); } catch {}
    if (gh != null && C.y < gh + 0.4) C.y = gh + 0.4;
  }
  // 3) intro-scène: draaiende close-up
  const it = s.intro;
  if (it && it.id !== 'orakel' && it.id !== 'flip' && !(fl && flipVis > 0.5)) {
    const w = sst(0, 0.35, it.T) * (1 - sst(it.dur - 0.4, it.dur, it.T)) * (it.first ? 1 : 0.5);
    if (w > 0.001) {
      const a = it.yaw0 + 0.75 + it.T / it.dur * 0.9, r = (it.id === 'reus' ? 2.6 + 4 * sst(0.2, 1.4, it.T) : it.id === 'mini' ? 2.6 - 1.4 * sst(0.2, 1.2, it.T) : 3.0) * Math.max(0.7, sz);
      _v3.set(p.pos.x + Math.sin(a) * r, p.pos.y + (0.9 + (it.id === 'opblaas' ? 1.0 : 0)) * Math.max(0.6, sz), p.pos.z + Math.cos(a) * r);
      _v4.set(p.pos.x, p.pos.y + (it.id === 'opblaas' ? 1.2 : 0.65) * Math.max(0.5, sz), p.pos.z);
      if (api.camFree) { const d = _c3.subVectors(_v3, _v4), len = d.length(); d.multiplyScalar(1 / len); const fr = api.camFree(_v4, d, len); if (fr < len) _v3.copy(_v4).addScaledVector(d, Math.max(0.6, fr - 0.2)); }
      C.lerp(_v3, w); L.lerp(_v4, w); reorient = true;
    }
  }
  // 4) orakel: hoog boven het bos
  const ok = s.on.orakel;
  if (ok && ok.revealW > 0.001) {
    const w = ok.revealW, d = ok.dir;
    _v3.copy(p.pos).addScaledVector(d, 18 + ok.T * 5); _v3.y = p.pos.y;
    _v4.copy(_v3).addScaledVector(d, -24); _v4.y += 50;
    C.lerp(_v4, w); L.lerp(_v3, w); reorient = true;
  }
  c.position.copy(C);
  if (reorient) { c.up.set(0, 1, 0); c.lookAt(L); }
}
const _c3 = new THREE.Vector3();
let flipCss = -1;
function applyFlipCss(vis) {
  const sy = Math.cos(Math.PI * clamp(vis, 0, 1));
  const key = Math.round(sy * 100);
  if (key === flipCss) return; flipCss = key;
  const cv = api.canvas || document.getElementById('c');
  cv.style.scale = key === 100 ? '' : '1 ' + (sy).toFixed(3);
  const tg = document.getElementById('tags'); if (tg) tg.style.visibility = key === 100 ? '' : 'hidden';
}

// ============================== INTRO ==============================
function updateIntro(s, g, dt, t) {
  const it = s.intro; if (!it) { if (g.lgBusy) g.lgBusy = false; return; }
  it.T += dt;
  const p = g.player, once = k => (it.ev[k] ? false : (it.ev[k] = true));
  if (g.lgBusy) { p.vel.x *= 0.5; p.vel.z *= 0.5; }
  const st = s.on[it.id];
  try { INTROFX[it.id]?.(s, g, p, it, st, once, dt, t); } catch (e) { console.warn(e); }
  if (it.T >= it.dur) { s.intro = null; g.lgBusy = false; }
}
const headPos = (p, out) => p.ch.getAnchor('head', out);
const INTROFX = {
  opblaas(s, g, p, it, st, once) {
    for (const [k, tt] of [['a', 0.15], ['b', 0.65], ['c', 1.15]]) if (it.T > tt && once(k)) { api.audio.sfx('lgInflate', { dur: 0.4, pitch: 1 + (k.charCodeAt(0) - 97) * 0.25 }); s.fx.burst(headPos(p, _v), 14, 2.5, 0.5, 0.25, [0xff8ad8, 0xffffff]); }
  },
  draak(s, g, p, it, st, once) {
    if (it.T < 0.9 && Math.random() < 0.5) { p.ch.getAnchor('nostrilL', _v); s.fx.emit(_v.x, _v.y, _v.z, rnd(-0.3, 0.3), 0.8, rnd(-0.3, 0.3), 0.8, 0.18, 0x777777, -0.5, 1, 2, 0.5); }
    if (it.T > 0.9 && once('roar')) { api.audio.sfx('lgFire'); api.audio.sfx('lgBoom'); g.shake = 0.3; }
    if (it.T > 0.9 && it.T < 1.4) { headPos(p, _v); for (let i = 0; i < 6; i++) s.fx.emit(_v.x, _v.y + 0.1, _v.z, rnd(-1.2, 1.2), rnd(6, 10), rnd(-1.2, 1.2), 0.6, 0.55, pick([0xff5a1a, 0xffb030, 0xffe060]), 4, 1, 1.5); }
  },
  kikker(s, g, p, it, st, once) {
    if (it.T > 0.45 && once('poof')) { poofCloud(s, p, 0x5fff8a); api.audio.sfx('lgPoof'); }
    if (it.T > 0.8 && once('croak')) api.audio.sfx('lgCroak');
  },
  mini(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgShrink'); if (Math.random() < 0.6) spiral(s, p, it.T, 0x7ad8ff); },
  reus(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgGrow'); g.shake = Math.max(g.shake, 0.12 * sst(0, 1, it.T)); if (it.T > 1.3 && once('b')) stomp(s, g, p, s.size); },
  spiegel(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgMirror'); if (it.T > 1.0 && once('b')) { api.audio.sfx('lgShatter'); const c = st?.clones?.[0]; if (c) s.fx.burst(_v.copy(c.ch.root.position).setY(c.ch.root.position.y + 0.6), 40, 4, 0.8, 0.3, [0xd8f4ff, 0xffffff, 0x9ad8ff], 4); } },
  flip(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgFlip'); },
  regenboog(s, g, p, it, st, once) { g.shake = Math.max(g.shake, it.T < 0.8 ? 0.05 : 0); if (it.T > 0.8 && once('a')) { api.audio.sfx('lgFart', { kids: KIDS(), dur: 0.8 }); butt(p, _v); s.fx.burst(_v, 50, 4, 1.2, 0.45, KIDS() ? RAINBOW : RAINBOW.concat([0x9acd32, 0x9acd32]), -1, 2, 1.5); } },
  tijd(s, g, p, it, st, once) { if (once('a')) { api.audio.sfx('lgTimeStop'); ring(s, p.pos, 0xcfd8ff, 45, 1.0, true); } },
  orakel(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgOracle'); },
  propeller(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgProp'); },
  disco(s, g, p, it, st, once) { if (once('a')) api.audio.sfx('lgScratch'); if (it.T > 0.5 && once('b')) { api.audio.sfx('lgMagic'); s.fx.burst(_v.copy(p.pos).setY(p.pos.y + p.ch.height * s.size + 0.5), 40, 4, 1, 0.3, [0xff4dff, 0x4dffff, 0xffff4d, 0xffffff]); } },
};
function poofCloud(s, p, col) { for (let i = 0; i < 40; i++) s.fx.emit(p.pos.x + rnd(-0.4, 0.4), p.pos.y + rnd(0.1, 1.1), p.pos.z + rnd(-0.4, 0.4), rnd(-2, 2), rnd(0, 2.5), rnd(-2, 2), rnd(0.6, 1.1), rnd(0.4, 0.8), pick([col, 0xffffff, col]), -0.5, 2.5, 1.2, 0.8); }
function spiral(s, p, T, col) { const a = T * 14, r = 0.8; s.fx.emit(p.pos.x + Math.cos(a) * r, p.pos.y + 0.2 + T * 0.5, p.pos.z + Math.sin(a) * r, 0, 0.5, 0, 0.7, 0.22, pick([col, 0xffffff])); }
function butt(p, out) { return out.set(p.pos.x - Math.sin(p.yaw) * 0.25 * S.size, p.pos.y + 0.35 * S.size, p.pos.z - Math.cos(p.yaw) * 0.25 * S.size); }

// ---- schokgolf-ringen ----
function ring(s, pos, col, R, dur, sphere) {
  const g = s.g;
  const geo = sphere ? new THREE.SphereGeometry(1, 24, 14) : new THREE.RingGeometry(0.75, 1, 40);
  const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: sphere ? THREE.BackSide : THREE.DoubleSide });
  mat.userData.shared = true;
  const m = new THREE.Mesh(geo, mat); m.position.copy(pos); if (!sphere) { m.rotation.x = -Math.PI / 2; m.position.y += 0.15; } else m.position.y += 0.8;
  m.renderOrder = 4; m.frustumCulled = false; g.scene.add(m);
  s.rings.push({ m, T: 0, dur, R });
}
function updateRings(s, dt) {
  for (let i = s.rings.length - 1; i >= 0; i--) {
    const r = s.rings[i]; r.T += dt; const k = r.T / r.dur;
    r.m.scale.setScalar(0.3 + r.R * (1 - Math.pow(1 - Math.min(1, k), 3)));
    r.m.material.opacity = 0.8 * (1 - k);
    if (k >= 1) { r.m.parent?.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); s.rings.splice(i, 1); }
  }
}
function stomp(s, g, p, sz) {
  api.audio.sfx('lgStomp'); g.shake = Math.max(g.shake, 0.55);
  ring(s, p.pos, 0xffd08a, 4 * sz, 0.7);
  s.fx.burst(_v.set(p.pos.x, p.pos.y + 0.2, p.pos.z), 50, 6, 0.9, 0.7, [0xb09a80, 0xe0d0b0, 0xffffff], 3, 2, 1.5, 2);
  const R = 2.2 * sz;
  for (const m of g.monsters || []) if (m.alive && Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < R && Math.abs(m.pos.y - p.pos.y) < 3) api.killMonster(m, p.pos.x - m.pos.x, p.pos.z - m.pos.z);
}

// ============================== VUURBALLEN ==============================
function fireLight(s) {
  if (!s.light) { s.light = new THREE.PointLight(0xff8a3a, 0, 12, 1.6); s.g.scene.add(s.light); }
  return s.light;
}
function shootFire(s, g, p, n) {
  const K = KIDS(), sz = s.size;
  const mouth = p.ch.getAnchor('nose', _v3).clone(); mouth.y = Math.max(mouth.y, p.pos.y + 0.75 * sz);
  const fwd = _v4.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
  // automatisch een beetje mikken op het dichtstbijzijnde monster recht vooruit
  let best = null, bd = 26;
  for (const m of g.monsters || []) {
    if (!m.alive) continue; const dx = m.pos.x - p.pos.x, dz = m.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < bd && d > 0.5 && (dx * fwd.x + dz * fwd.z) / d > 0.8) { bd = d; best = m; }
  }
  const dir = new THREE.Vector3();
  if (best) dir.set(best.pos.x - mouth.x, best.pos.y + (best.height || 1) * 0.5 - mouth.y, best.pos.z - mouth.z).normalize(); else dir.set(fwd.x, 0.1, fwd.z).normalize();
  const shots = Math.min(5, 1 + (n - 1) * 2);
  for (let i = 0; i < shots; i++) {
    const a = (i - (shots - 1) / 2) * 0.16, d = dir.clone().applyAxisAngle(_up, a);
    const spr = new THREE.Sprite(s.fireMat || (s.fireMat = new THREE.SpriteMaterial({ map: s.glow, color: K ? 0xffc0f0 : 0xff9a3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    spr.scale.setScalar(0.9 * Math.max(0.6, sz)); spr.renderOrder = 4;
    const core = new THREE.Sprite(s.coreMat || (s.coreMat = new THREE.SpriteMaterial({ map: s.glow, color: 0xffffe0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    core.scale.setScalar(0.45); spr.add(core);
    spr.position.copy(mouth).addScaledVector(d, 0.2); g.scene.add(spr);
    s.fireballs.push({ spr, vel: d.multiplyScalar(19), life: 1.6, big: sz > 1.5 });
    if (s.fireballs.length > 10) killFireball(s, 0, false);
  }
  // vuurstoot uit de mond
  for (let i = 0; i < 24; i++) s.fx.emit(mouth.x, mouth.y, mouth.z, dir.x * rnd(4, 9) + rnd(-1, 1), dir.y * 6 + rnd(-0.5, 1.5), dir.z * rnd(4, 9) + rnd(-1, 1), rnd(0.25, 0.5), rnd(0.25, 0.5), pick(K ? [0xff9ae6, 0xffd84a, 0xffffff] : [0xff5a1a, 0xffb030, 0xffe060]), -1, 3, 1.5);
  api.audio.sfx('lgFire'); g.shake = Math.max(g.shake, 0.08);
  fireLight(s).intensity = 10; s.light.position.copy(mouth);
}
function killFireball(s, i, boom) {
  const f = s.fireballs[i]; s.fireballs.splice(i, 1);
  const g = s.g, K = KIDS();
  if (boom) {
    const P = f.spr.position;
    s.fx.burst(P, f.big ? 60 : 36, f.big ? 7 : 5, 0.7, f.big ? 0.8 : 0.5, K ? [0xff9ae6, 0xffd84a, 0x9ad8ff, 0xffffff] : [0xff5a1a, 0xffb030, 0xffe060, 0xffffff], 2, 2, 1.2);
    s.fx.burst(P, 12, 1.5, 1.4, 0.7, [0x553322, 0x775544], -1.2, 1.5, 2.5);
    api.audio.sfx('lgBoom', { big: f.big }); g.shake = Math.max(g.shake, 0.12);
    fireLight(s).intensity = 16; s.light.position.copy(P);
    for (const m of g.monsters || []) if (m.alive && m.pos.distanceTo(P) < (f.big ? 3.5 : 2.2)) api.killMonster(m, P.x - m.pos.x, P.z - m.pos.z);
  }
  f.spr.parent?.remove(f.spr);
}
function updateFireballs(s, g, dt) {
  const wd = dt * (g.timeScale ?? 1);   // vuurballen bevriezen mee in de Tijdstopper
  const L = g.level;
  for (let i = s.fireballs.length - 1; i >= 0; i--) {
    const f = s.fireballs[i], P = f.spr.position;
    f.life -= wd; f.vel.y -= 1.6 * wd; P.addScaledVector(f.vel, wd);
    f.spr.material.rotation += dt * 6; f.spr.scale.setScalar((f.big ? 2.0 : 1.25) * (1 + 0.18 * Math.sin(f.life * 40)));
    if (wd > 0.0005 && Math.random() < 0.9) s.fx.emit(P.x, P.y, P.z, rnd(-0.6, 0.6), rnd(0, 1), rnd(-0.6, 0.6), rnd(0.25, 0.45), rnd(0.25, 0.45), pick(KIDS() ? [0xff9ae6, 0xffd84a] : [0xff5a1a, 0xffb030, 0xffe060]), -0.5, 2, 0.5);
    let hit = f.life <= 0;
    if (!hit) { let gh = null; try { gh = L.groundHeight(P.x, P.z); } catch {} if (gh != null && P.y < gh + 0.1) hit = true; }
    if (!hit && api.collidersNear) for (const c of api.collidersNear(L, P.x - 0.3, P.z - 0.3, P.x + 0.3, P.z + 0.3)) {
      if (c.tag === 'villager') continue;
      if (c.type === 'box' ? P.x > c.min.x && P.x < c.max.x && P.z > c.min.z && P.z < c.max.z && P.y > c.min.y && P.y < c.max.y
        : c.type === 'cyl' && Math.hypot(P.x - c.x, P.z - c.z) < c.r && P.y > c.y0 && P.y < c.y1) { hit = true; break; }
    }
    if (!hit) for (const m of g.monsters || []) if (m.alive && Math.abs(P.x - m.pos.x) < 1.6 && Math.abs(P.z - m.pos.z) < 1.6 && P.y > m.pos.y - 0.3 && P.y < m.pos.y + (m.height || 1) + 0.4 && Math.hypot(P.x - m.pos.x, P.z - m.pos.z) < (m.radius || 0.5) + 0.5) { hit = true; break; }
    if (hit) killFireball(s, i, true);
  }
  if (s.light) {
    const nf = s.fireballs[s.fireballs.length - 1];
    if (nf) { s.light.position.lerp(nf.spr.position, 0.5); s.light.intensity = Math.max(s.light.intensity - dt * 20, 7 + Math.random() * 2); }
    else s.light.intensity = Math.max(0, s.light.intensity - dt * 30);
  }
}

// ============================== KNOPPEN + CHIPS ==============================
function updateButtons(s, g) {
  const want = [];
  for (const id of ['draak', 'kikker', 'regenboog', 'propeller']) if (active(s, id)) want.push(BTN_OF[id]);
  const ctl = document.getElementById('ctl');
  for (const b in s.btns) if (!want.includes(b)) { s.btns[b].remove(); delete s.btns[b]; s.hold[b] = false; }
  want.forEach((b, i) => {
    let el = s.btns[b];
    if (!el) {
      el = document.createElement('button'); el.className = 'lgPad ' + b; el.innerHTML = TX().btn[b];
      el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); s.press[b] = true; s.hold[b] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch {} });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { s.hold[b] = false; el.classList.remove('on'); });
      (ctl || document.body).appendChild(el); s.btns[b] = el;
    }
    if (el.dataset.s !== String(i)) el.dataset.s = String(i);
    const cd = b === 'vuur' ? (s.on.draak?.cd || 0) > 0.05 : b === 'knal' ? (s.on.regenboog?.cd || 0) > 0.05 : b === 'tong' ? !!s.on.kikker?.tongue : false;
    el.classList.toggle('cd', cd);
  });
}
function updateChips(s, g) {
  let el = document.getElementById('lgChips');
  const parts = [];
  for (const id of IDS) { const st = s.on[id]; if (!st || st.ending) continue; parts.push([id, Math.ceil(leftTime(g, id))]); }
  const key = parts.map(a => a.join(':')).join('|');
  if (key === s.chipKey) return; s.chipKey = key;
  if (!el) { el = document.createElement('div'); el.id = 'lgChips'; document.body.appendChild(el); }
  el.innerHTML = '';
  for (const [id, sec] of parts) { const i = document.createElement('i'); i.style.setProperty('--c', ITEM[id].kleur); i.textContent = ITEM[id].icon[KIDS() ? 1 : 0] + ' ' + sec + 's'; if (sec <= 3) i.className = 'end'; el.appendChild(i); }
  el.hidden = !parts.length;
}
function fxOverlay(cls, on) {
  let el = document.getElementById('lgFx');
  if (!el) { el = document.createElement('div'); el.id = 'lgFx'; document.body.appendChild(el); }
  el.classList.toggle(cls, on);
}

// ============================== KIKKER-MODEL (reserve als creatures.js er niet is) ==============================
function vcol(geo, hex) { const g = geo.index ? geo.toNonIndexed() : geo; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; }
const at = (geo, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => { geo.scale(sx, sy, sz); geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z); return geo; };
function makeFrog(K) {
  const root = new THREE.Group(); root.name = 'lgFrog';
  const body = new THREE.Group(); root.add(body);
  const GREEN = 0x3fbf5a, DARK = 0x2a8a3e, BELLY = 0xd2f5a8;
  const parts = [
    vcol(at(new THREE.SphereGeometry(0.42, 18, 12), 0, 0.4, 0, 1.08, 0.78, 1.15), GREEN),
    vcol(at(new THREE.SphereGeometry(0.36, 16, 10), 0, 0.33, 0.17, 0.95, 0.62, 0.8), BELLY),
    vcol(at(new THREE.SphereGeometry(0.33, 16, 10), 0, 0.62, 0.12, 1.1, 0.62, 0.95), GREEN),
    // ogen
    ...[-1, 1].flatMap(sd => [vcol(at(new THREE.SphereGeometry(0.15, 14, 10), sd * 0.19, 0.8, 0.15), GREEN), vcol(at(new THREE.SphereGeometry(0.115, 14, 10), sd * 0.2, 0.83, 0.22), 0xffffff),
      vcol(at(new THREE.SphereGeometry(0.06, 10, 8), sd * 0.21, 0.85, 0.31), 0x111118), vcol(at(new THREE.SphereGeometry(0.02, 6, 5), sd * 0.19, 0.88, 0.355), 0xffffff),
      vcol(at(new THREE.SphereGeometry(0.06, 8, 6), sd * 0.27, 0.58, 0.36, 1, 0.6, 0.4), 0xff9ab0),
      // stippen op de rug
      vcol(at(new THREE.SphereGeometry(0.06, 8, 6), sd * 0.18, 0.62, -0.22, 1, 0.5, 1), DARK), vcol(at(new THREE.SphereGeometry(0.045, 8, 6), sd * 0.3, 0.45, -0.3, 1, 0.5, 1), DARK),
      // voorpootjes
      vcol(at(new THREE.CylinderGeometry(0.05, 0.06, 0.28, 8), sd * 0.24, 0.15, 0.3, 1, 1, 1, 0.2, 0, sd * 0.15), GREEN),
      vcol(at(new THREE.SphereGeometry(0.09, 10, 6), sd * 0.27, 0.03, 0.4, 1.1, 0.3, 1.4), GREEN)]),
    // Snufs reuzenneus + oranje kuif + rode sjaal (het is wél Snuf)
    vcol(at(new THREE.SphereGeometry(0.1, 12, 10), 0, 0.6, 0.47, 1.05, 1, 1.7), 0xf2a07a),
    vcol(at(new THREE.SphereGeometry(0.045, 8, 6), 0, 0.6, 0.62), 0xff7a7a),
    vcol(at(new THREE.TorusGeometry(0.34, 0.06, 8, 22), 0, 0.42, 0.03, 1, 1, 1, Math.PI / 2 - 0.15), 0xd2382a),
    vcol(at(new THREE.BoxGeometry(0.1, 0.28, 0.04), 0.14, 0.3, -0.36, 1, 1, 1, 0.35, 0, 0.2), 0xd2382a),
    vcol(at(new THREE.ConeGeometry(0.05, 0.16, 6), 0.02, 0.98, 0.02, 1, 1, 1, -0.3, 0, -0.3), 0xffa040),
    // mond
    vcol(at(new THREE.TorusGeometry(0.17, 0.014, 5, 16, Math.PI), 0, 0.47, 0.37, 1.2, 0.6, 1, 0, 0, Math.PI), 0x1a4a20),
  ];
  // kroon
  const crown = [vcol(at(new THREE.CylinderGeometry(0.14, 0.15, 0.08, 14, 1, true), 0, 0.96, 0.05), 0xffd84a)];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; crown.push(vcol(at(new THREE.ConeGeometry(0.035, 0.1, 5), Math.sin(a) * 0.14, 1.04, 0.05 + Math.cos(a) * 0.14), 0xffd84a)); crown.push(vcol(at(new THREE.SphereGeometry(0.022, 6, 5), Math.sin(a) * 0.15, 0.97, 0.05 + Math.cos(a) * 0.15), [0xff2a6a, 0x3ff0d0, 0x7a4cff][i % 3])); }
  if (!K) crown.push(vcol(at(new THREE.BoxGeometry(0.2, 0.05, 0.02), 0, 0.84, 0.36), 0x0a0a0a));   // klein zonnebrilletje? nee: de grote ogen; dit is een gouden tand-glimmer
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
  const bodyMesh = new THREE.Mesh(mergeGeometries(parts), mat); bodyMesh.castShadow = true; body.add(bodyMesh);
  const crownMesh = new THREE.Mesh(mergeGeometries(crown), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.6, emissive: 0x6a4a00, emissiveIntensity: 0.5 })); body.add(crownMesh);
  // achterpoten (eigen groep, schoppen bij springen)
  const legs = [];
  for (const sd of [-1, 1]) {
    const lg = new THREE.Group(); lg.position.set(sd * 0.33, 0.25, -0.15); body.add(lg);
    const m = new THREE.Mesh(mergeGeometries([vcol(at(new THREE.SphereGeometry(0.2, 12, 8), 0, 0, 0, 0.75, 0.95, 1.25), GREEN), vcol(at(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), sd * 0.04, -0.12, 0.12, 1, 1, 1, 1.2), GREEN),
      vcol(at(new THREE.SphereGeometry(0.11, 10, 6), sd * 0.06, -0.22, 0.26, 1.2, 0.28, 1.6), DARK)]), mat);
    m.castShadow = true; lg.add(m); legs.push(lg);
  }
  // keelzak (doorschijnend roze, blaast op bij kwaken)
  const sacMat = new THREE.MeshStandardMaterial({ color: 0xffa0c8, transparent: true, opacity: 0.75, roughness: 0.2, emissive: 0xff4a8a, emissiveIntensity: 0.3 }); sacMat.userData.shared = true;
  const sac = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), sacMat); sac.position.set(0, 0.36, 0.38); sac.scale.setScalar(0.2); body.add(sac);
  // tong
  const tMat = new THREE.MeshStandardMaterial({ color: 0xff6aa8, emissive: 0xff2a6a, emissiveIntensity: 0.4, roughness: 0.3 });
  const tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1, 8).translate(0, 0.5, 0), tMat); tongue.visible = false; tongue.frustumCulled = false;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), tMat); tip.visible = false;
  const mouth = new THREE.Object3D(); mouth.position.set(0, 0.47, 0.42); body.add(mouth);
  return { root, body, legs, sac, tongue, tip, mouth, phase: 0, croakT: 2, sacK: 0, land: 0 };
}
function animFrog(F, dt, t, p, sz) {
  const hs = Math.hypot(p.vel.x, p.vel.z) / Math.max(0.3, sz), air = !p.grounded;
  if (p.grounded && hs > 0.8) F.phase += dt * (5 + hs * 0.9); else F.phase = F.phase * Math.exp(-dt * 6);
  const hop = p.grounded ? Math.abs(Math.sin(F.phase)) * Math.min(1, hs / 3) : 0;
  F.land = Math.max(0, F.land - dt * 4);
  F.body.position.y = hop * 0.22;
  const sq = F.land * 0.25;
  F.body.scale.set(1 + sq, 1 - sq + hop * 0.08 + (air ? 0.08 : 0), 1 + sq);
  F.body.rotation.x = air ? clamp(-p.vel.y * 0.04, -0.4, 0.4) : -hop * 0.15;
  const kick = air ? (p.vel.y > 0 ? 1 : 0.4) : hop;
  for (const l of F.legs) { l.rotation.x = kick * 1.1; l.position.z = -0.15 - kick * 0.12; }
  F.croakT -= dt;
  if (F.croakT <= 0) { F.croakT = rnd(3, 6); F.sacK = 1; api.audio.sfx('lgCroak', { pitch: rnd(0.8, 1.2) }); }
  F.sacK = Math.max(0, F.sacK - dt * 1.6);
  F.sac.scale.setScalar(0.2 + 1.1 * Math.sin(Math.min(1, F.sacK) * Math.PI) * (F.sacK > 0 ? 1 : 0));
}

// ============================== ITEM-DEFINITIES ==============================
// start(s, st) · update(s, st, dt, t) · end(s, st) (dosis op) · done(s, st, dt, t) → true als de uitloop klaar is · dispose(s, st)
const headGroup = p => p.ch.root.getObjectByName('head')?.parent || null;
const capGroup = p => p.ch.root.getObjectByName('cap')?.parent || null;
const DEF = {
  // ---------- 🎈 Opblaaskap ----------
  opblaas: {
    start(s, st) { st.k = 1; st.head = headGroup(s.g.player); st.cap = capGroup(s.g.player); st.pff = 0; },
    update(s, st, dt, t) {
      const g = s.g, p = g.player, it = s.intro, left = leftTime(g, 'opblaas'), n = cnt(s, 'opblaas');
      let target = 1.8 + 0.5 * Math.min(2, n);
      if (it?.id === 'opblaas' && it.first) target = 1 + (target - 1) * (it.T < 0.15 ? 0 : it.T < 0.65 ? 0.35 : it.T < 1.15 ? 0.65 : 1);
      if (left < 3.6) target = 1 + (target - 1) * clamp((left - 0.4) / 3.2, 0, 1);
      st.k += (target - st.k) * Math.min(1, dt * 6);
      const wob = 1 + Math.sin(t * 9) * 0.03 * (st.k - 1);
      if (st.head) st.head.scale.set(st.k * wob, st.k / wob, st.k * wob);
      // leeglopen: sissende luchtstraal uit de kruin
      if (left < 3.6) { st.pff -= dt; if (st.pff <= 0) { st.pff = 1.3; api.audio.sfx('lgDeflate', { dur: 1.2 }); } headPos(p, _v); _v.y += 0.35 * st.k * s.size; if (Math.random() < 0.8) s.fx.emit(_v.x, _v.y, _v.z, rnd(-1, 1), rnd(2, 4), rnd(-1, 1), 0.5, 0.18, 0xffffff, 0, 2, 1, 0.6); }
      // prikkerige monsters (of een plafond-tak) prikken hem lek
      if (st.k > 1.4) {
        headPos(p, _v); _v.y += 0.2 * st.k * s.size; const R = 0.35 * st.k * s.size + 0.5;
        for (const m of g.monsters || []) if (m.alive && (m.type === 'spikeroll' || m.type === 'bat' || m.type === 'spitter') && Math.abs(m.pos.x - _v.x) < R + 1 && Math.hypot(m.pos.x - _v.x, m.pos.y + (m.height || 1) * 0.5 - _v.y, m.pos.z - _v.z) < R + (m.radius || 0.5)) { st.popped = true; endDose(g, 'opblaas'); break; }
      }
      if (Math.random() < 0.15) { headPos(p, _v); s.fx.emit(_v.x + rnd(-0.3, 0.3), _v.y + 0.3, _v.z + rnd(-0.3, 0.3), 0, 0.6, 0, 0.8, 0.12, 0xff9ae6); }
    },
    end(s, st) {
      const p = s.g.player; headPos(p, _v);
      api.audio.sfx('lgPop'); s.fx.burst(_v, 60, 5, 0.8, 0.3, [0xff8ad8, 0xffffff, 0xffd84a, 0x9ad8ff], 3);
      s.g.shake = Math.max(s.g.shake, 0.2);
      if (st.popped) { api.toast(TX().pop, 1300); p.vel.y = Math.min(p.vel.y, 0); }
    },
    done(s, st, dt) { st.k += (1 - st.k) * Math.min(1, dt * 14); if (st.head) st.head.scale.setScalar(st.k); return Math.abs(st.k - 1) < 0.01; },
    dispose(s, st) { if (st.head) st.head.scale.set(1, 1, 1); },
  },
  // ---------- 🐉 Draakvuur ----------
  draak: {
    start(s, st) { st.cd = 0; },
    update(s, st, dt, t) {
      const g = s.g, p = g.player; st.cd = Math.max(0, st.cd - dt);
      if (s.press.vuur) { s.press.vuur = false; if (st.cd <= 0 && !g.lgBusy && api.getState() === 'play' && !(g.self?.anim >= 0) && !p.talkingTo) { st.cd = 0.38; shootFire(s, g, p, cnt(s, 'draak')); } }
      if (Math.random() < dt * 3) { p.ch.getAnchor(Math.random() < 0.5 ? 'nostrilL' : 'nostrilR', _v); s.fx.emit(_v.x, _v.y, _v.z, rnd(-0.2, 0.2), 0.6, rnd(-0.2, 0.2), 0.9, 0.14, KIDS() ? 0xffb0e0 : 0x666666, -0.4, 1, 2, 0.5); }
    },
    end() {}, done(s) { return !s.fireballs.length; }, dispose() {},
  },
  // ---------- 🐸 Kikkerkoning ----------
  kikker: {
    start(s, st) {
      const p = s.g.player; let F = null;
      try { if (creatures?.makeFrogSuit && !DEBUG.noSuit) { const suit = creatures.makeFrogSuit({ kids: KIDS() }); if (suit?.root && suit.update) F = wrapSuit(suit); } } catch (e) { console.warn('makeFrogSuit', e); }
      if (!F) F = makeFrog(KIDS());
      st.F = F; p.ch.root.add(F.root); s.g.scene.add(F.tongue, F.tip); st.tongue = null; st.revealed = false;
    },
    update(s, st, dt, t) {
      const g = s.g, p = g.player, F = st.F, it = s.intro;
      const show = !(it?.id === 'kikker' && it.first && it.T < 0.45);
      p.ch.root.children[0].visible = !show; F.root.visible = show;
      if (F.anim) F.anim(dt, t, p); else if (F.body) animFrog(F, dt, t, p, s.size);
      if (p.grounded && !st.wasG) { F.land = 1; } if (!p.grounded && st.wasG && p.vel.y > 3) api.audio.sfx('lgCroak', { pitch: 1.3 }); st.wasG = p.grounded;
      // tong
      if (s.press.tong) { s.press.tong = false; if (!st.tongue && !g.lgBusy && api.getState() === 'play' && !p.talkingTo) shootTongue(s, st, g, p); }
      updateTongue(s, st, g, p, dt);
    },
    end(s, st) { const p = s.g.player; poofCloud(s, p, 0x5fff8a); api.audio.sfx('lgPoof'); api.toast(TX().frogPoof, 900); },
    done() { return true; },
    dispose(s, st) {
      const p = s.g.player; if (p) p.ch.root.children[0].visible = true;
      if (st.tongue?.target?.orb) st.tongue.target.orb.g.position.copy(st.tongue.target.home);
      if (st.F?.suit) { st.F.root.parent?.remove(st.F.root); st.F.dispose(); }
      for (const o of [st.F?.suit ? null : st.F?.root, st.F?.tongue, st.F?.tip]) if (o) { o.parent?.remove(o); o.traverse(q => { q.geometry?.dispose?.(); q.material?.dispose?.(); }); }
    },
  },
  // ---------- 🔬 Mini-Snuf / 🦖 Reus-Snuf (de maat zit in updateLegend) ----------
  mini: { start() {}, update(s, st, dt, t) { if (Math.random() < dt * 4) { const p = s.g.player; s.fx.emit(p.pos.x + rnd(-0.2, 0.2), p.pos.y + 0.2, p.pos.z + rnd(-0.2, 0.2), 0, 0.3, 0, 0.6, 0.08, 0x7ad8ff); } },
    end() { api.audio.sfx('lgGrow'); }, done(s) { return s.size > 0.97 || cnt(s, 'reus') > 0; }, dispose() {} },
  reus: { start() {}, update() {}, end() { api.audio.sfx('lgShrink'); }, done(s) { return s.size < 1.03 || cnt(s, 'mini') > 0; }, dispose() {} },
  // ---------- 🪞 Spiegelpaddo ----------
  spiegel: {
    start(s, st) {
      const g = s.g, p = g.player;
      st.A = p.pos.clone(); st.N = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)); st.F = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      st.A.addScaledVector(st.N, 1.6);   // spiegelvlak iets naast Snuf: de kloon staat meteen 3,2 m naast hem
      st.clones = [];
      addClone(s, st, 0);
      // zwevende spiegelscherf op het spiegelvlak
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const x = cv.getContext('2d');
      const gr = x.createLinearGradient(0, 0, 64, 128); gr.addColorStop(0, 'rgba(160,230,255,.0)'); gr.addColorStop(0.3, 'rgba(200,240,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.9)'); gr.addColorStop(0.7, 'rgba(255,170,240,.5)'); gr.addColorStop(1, 'rgba(160,230,255,0)');
      x.fillStyle = gr; x.beginPath(); x.moveTo(20, 0); x.lineTo(64, 20); x.lineTo(48, 128); x.lineTo(0, 100); x.closePath(); x.fill();
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const mm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mm.userData.shared = true;
      st.shard = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), mm); g.scene.add(st.shard);
    },
    update(s, st, dt, t) {
      const g = s.g, p = g.player, n = Math.min(2, cnt(s, 'spiegel'));
      if (st.clones.length < n) addClone(s, st, 1);
      for (let i = 0; i < st.clones.length; i++) updateClone(s, st, st.clones[i], i, dt, t);
      // scherf: op het vlak, tussen Snuf en zijn spiegelbeeld
      const d = (p.pos.x - st.A.x) * st.N.x + (p.pos.z - st.A.z) * st.N.z;
      st.shard.position.set(p.pos.x - st.N.x * d, p.pos.y + 1.0 * s.size + Math.sin(t * 2) * 0.1, p.pos.z - st.N.z * d);
      st.shard.rotation.set(0, Math.atan2(st.N.x, st.N.z) + Math.PI / 2 + Math.sin(t * 0.7) * 0.3, Math.sin(t * 1.3) * 0.15);
      st.shard.scale.setScalar(s.size); st.shard.material.opacity = 0.55 + 0.25 * Math.sin(t * 3);
      if (Math.random() < dt * 6) s.fx.emit(st.shard.position.x + rnd(-0.3, 0.3), st.shard.position.y + rnd(-0.8, 0.8), st.shard.position.z + rnd(-0.3, 0.3), 0, 0.2, 0, 0.8, 0.1, pick([0xffffff, 0x9ad8ff, 0xff9ae6]));
    },
    end(s, st) { api.audio.sfx('lgShatter'); for (const c of st.clones) s.fx.burst(_v.copy(c.ch.root.position).setY(c.ch.root.position.y + 0.6 * s.size), 50, 4.5, 0.9, 0.3, [0xd8f4ff, 0xffffff, 0x9ad8ff, 0xff9ae6], 6); },
    done() { return true; },
    dispose(s, st) {
      for (const c of st.clones || []) { try { c.ch.dispose(); } catch {} }
      if (st.shard) { st.shard.parent?.remove(st.shard); st.shard.geometry.dispose(); st.shard.material.map?.dispose(); st.shard.material.dispose(); }
    },
  },
  // ---------- 🙃 Zwaartekrachtflip ----------
  flip: {
    start(s, st) { const p = s.g.player; st.vis = 0; st.rot = 0; s.ceilMin = p.pos.y + api.P.height + 2.5; st.A = p.pos.clone(); p.grounded = false; p.vel.y = Math.max(p.vel.y, 2); },
    update(s, st, dt, t) {
      const p = s.g.player;
      st.vis = Math.min(1, st.vis + dt / 0.8); st.rot = Math.min(Math.PI, st.rot + dt * Math.PI / 0.45);
      applyFlipRoot(p, st.rot);
      if (s.ceilMin != null && Math.hypot(p.pos.x - st.A.x, p.pos.z - st.A.z) > 8) s.ceilMin = null;
      if (Math.random() < dt * 5) s.fx.emit(p.pos.x + rnd(-0.4, 0.4), p.pos.y + rnd(0, 1), p.pos.z + rnd(-0.4, 0.4), 0, rnd(-1, -0.3), 0, 0.8, 0.1, pick([0xb07aff, 0xffffff]));
    },
    end(s, st) { api.audio.sfx('lgFlip'); s.ceilMin = null; const p = s.g.player; p.grounded = false; },
    done(s, st, dt) { const p = s.g.player; st.vis = Math.max(0, st.vis - dt / 0.7); st.rot = Math.max(0, st.rot - dt * Math.PI / 0.5); applyFlipRoot(p, st.rot); return st.vis <= 0 && st.rot <= 0; },
    dispose(s, st) { const p = s.g?.player; if (p) applyFlipRoot(p, 0, true); applyFlipCss(0); s.ceilMin = null; },
  },
  // ---------- 🌈 Regenboogscheet ----------
  regenboog: {
    start(s, st) { st.cd = 0; st.dashT = 0; st.trail = makeTrail(s.g.scene); st.dist = 0; st.last = s.g.player.pos.clone(); },
    update(s, st, dt, t) {
      const g = s.g, p = g.player; st.cd = Math.max(0, st.cd - dt); st.dashT = Math.max(0, st.dashT - dt);
      if (s.press.knal) { s.press.knal = false; if (st.cd <= 0 && !g.lgBusy && api.getState() === 'play' && !p.talkingTo && !(g.self?.anim >= 0)) dash(s, st, g, p); }
      if (st.dashT > 0) { butt(p, _v); for (let i = 0; i < 3; i++) s.fx.emit(_v.x, _v.y, _v.z, rnd(-1, 1), rnd(-0.5, 1), rnd(-1, 1), 0.6, 0.35, pick(RAINBOW), 0, 2, 1); for (const m of g.monsters || []) if (m.alive && Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < 1.7 * Math.max(1, s.size) && Math.abs(m.pos.y - p.pos.y) < 2) legendHit(m); }
      trailStep(st.trail, p, s.size, dt, st.dashT > 0 ? 1 : 0.35, true);
    },
    end() {},
    done(s, st, dt) { const p = s.g.player; return trailStep(st.trail, p, s.size, dt, 0, false); },
    dispose(s, st) { st.trail?.dispose(); },
  },
  // ---------- ⏱️ Tijdstopper ----------
  tijd: {
    start(s, st) { fxOverlay('tijd', true); st.tick = 0; st.k = 0; let el = document.getElementById('lgClock'); if (!el) { el = document.createElement('div'); el.id = 'lgClock'; el.innerHTML = '<b class="m"></b><b></b>'; document.body.appendChild(el); } el.classList.add('on'); st.el = el; },
    update(s, st, dt, t) {
      st.tick -= dt; st.k += dt;
      if (st.tick <= 0) { st.tick = 0.5; st.tock = !st.tock; api.audio.sfx('lgTick', { tock: st.tock }); }
      const hs = st.el.querySelectorAll('b'); hs[1].style.transform = 'rotate(' + Math.floor(st.k * 2) * 6 + 'deg)'; hs[0].style.transform = 'rotate(' + (st.k * 3) + 'deg)';
      const p = s.g.player; if (Math.random() < dt * 8) s.fx.emit(p.pos.x + rnd(-0.5, 0.5), p.pos.y + rnd(0.2, 1.2), p.pos.z + rnd(-0.5, 0.5), 0, 0, 0, 1.2, 0.12, 0xcfd8ff);
    },
    end(s, st) { api.audio.sfx('lgTimeGo'); fxOverlay('tijd', false); st.el?.classList.remove('on'); ring(s, s.g.player.pos, 0xcfd8ff, 20, 0.7, true); },
    done() { return true; },
    dispose(s, st) { fxOverlay('tijd', false); document.getElementById('lgClock')?.classList.remove('on'); },
  },
  // ---------- 👁️ Paddo-Orakel ----------
  orakel: {
    start(s, st) {
      const g = s.g, p = g.player; st.T = 0; st.revealW = 0; st.fog0 = g.scene.fog?.density; st.far0 = g.camera.far;
      // route vanaf Snuf richting het doel
      const route = (g.level.debug?.route || []).map(r => r.p).filter(Boolean);
      let pts = route.length > 3 ? route.map(v => v.clone()) : [p.pos.clone(), (g.level.goal?.position || p.pos.clone().add(new THREE.Vector3(0, 0, -60))).clone()];
      let ni = 0, nd = 1e9; pts.forEach((v, i) => { const d = Math.hypot(v.x - p.pos.x, v.z - p.pos.z); if (d < nd) { nd = d; ni = i; } });
      pts = pts.slice(ni); if (pts.length < 2) pts = [p.pos.clone(), (g.level.goal?.position || p.pos).clone().add(new THREE.Vector3(0, 0, -1))];
      pts.unshift(p.pos.clone());
      const thin = [pts[0]]; for (const v of pts) if (v.distanceTo(thin[thin.length - 1]) > 2.5) thin.push(v);
      if (thin.length < 2) thin.push(pts[pts.length - 1].clone().add(new THREE.Vector3(0, 0, -2)));
      for (const v of thin) v.y += 0.45;
      st.pts = thin;
      st.dir = new THREE.Vector3(thin[Math.min(thin.length - 1, 4)].x - p.pos.x, 0, thin[Math.min(thin.length - 1, 4)].z - p.pos.z); if (st.dir.lengthSq() < 0.01) st.dir.set(0, 0, -1); st.dir.normalize();
      const curve = new THREE.CatmullRomCurve3(thin, false, 'centripetal');
      const tube = new THREE.TubeGeometry(curve, Math.min(600, thin.length * 6), 0.28, 6, false);
      const mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uA: { value: 1 }, uK: { value: KIDS() ? 1 : 0 }, uW: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        vertexShader: 'uniform float uW; varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * uW, 1.0); }',
        fragmentShader: 'uniform float uT, uA, uK, uW; varying vec2 vUv; void main(){ float d = fract(vUv.x * 60.0 - uT * 1.5); float dash = smoothstep(0.0,0.15,d) * (1.0 - smoothstep(0.45,0.6,d)); vec3 c = mix(vec3(1.0,0.85,0.3), vec3(0.5,1.0,0.9), 0.5 + 0.5*sin(vUv.x*40.0 - uT*2.0)); if (uK > 0.5) c = mix(vec3(1.0,0.6,0.9), vec3(0.6,0.9,1.0), 0.5 + 0.5*sin(vUv.x*40.0 - uT*2.0)); gl_FragColor = vec4(c, (0.35 + 0.65*dash) * uA); }' });
      mat.userData.shared = true;
      st.tube = new THREE.Mesh(tube, mat); st.tube.renderOrder = 6; st.tube.frustumCulled = false; g.scene.add(st.tube);
      // bakens boven elk bolletje
      const orbs = (g.orbs || []).filter(o => !o.taken);
      if (orbs.length) {
        const bm = new THREE.MeshBasicMaterial({ color: 0xff7ad9, transparent: true, opacity: 0.35, depthTest: false, blending: THREE.AdditiveBlending, depthWrite: false }); bm.userData.shared = true;
        st.beacons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.9, 40, 6, 1, true).translate(0, 20, 0), bm, orbs.length); st.beacons.frustumCulled = false; st.orbs = orbs;
        const m4 = new THREE.Matrix4(); orbs.forEach((o, i) => st.beacons.setMatrixAt(i, m4.makeTranslation(o.base.x, o.base.y - 0.5, o.base.z))); g.scene.add(st.beacons);
      }
      // reuzenoog / uil boven het bos
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'); drawEye(x, KIDS());
      const et = new THREE.CanvasTexture(cv); et.colorSpace = THREE.SRGBColorSpace;
      st.eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: et, transparent: true, depthWrite: false, depthTest: false, opacity: 0, fog: false })); st.eye.scale.setScalar(34); st.eye.renderOrder = 7; g.scene.add(st.eye);
      // pijl boven Snuf
      const am = new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.9, depthTest: false }); am.userData.shared = true;
      st.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 4).rotateX(Math.PI / 2), am); st.arrow.renderOrder = 8; g.scene.add(st.arrow);
      fxOverlay('orakel', true);
    },
    update(s, st, dt, t) {
      const g = s.g, p = g.player, c = g.camera;
      st.T += dt;
      const it = s.intro, revealing = it?.id === 'orakel' && it.first;
      st.revealW = revealing ? sst(0, 1.0, it.T) * (1 - sst(it.dur - 1.0, it.dur, it.T)) : Math.max(0, st.revealW - dt * 2);
      if (!revealing && st.T > 0.5) fxOverlay('orakel', false);
      const w = st.revealW;
      if (g.scene.fog && st.fog0 != null) g.scene.fog.density = lerp(st.fog0, 0.0035, w);
      const far = lerp(st.far0, 520, w); if (Math.abs(c.far - far) > 0.5) { c.far = far; c.updateProjectionMatrix(); }
      st.tube.material.uniforms.uT.value = t; st.tube.material.uniforms.uA.value = 0.55 + 0.45 * w; st.tube.material.uniforms.uW.value = 1.1 * w;
      st.eye.position.copy(p.pos).addScaledVector(st.dir, 60); st.eye.position.y += 38; st.eye.material.opacity = 0.75 * w; st.eye.material.rotation = Math.sin(t * 0.5) * 0.1;
      if (st.beacons) { st.orbs.forEach((o, i) => { if (o.taken && !o._lgHid) { o._lgHid = true; st.beacons.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); st.beacons.instanceMatrix.needsUpdate = true; } }); st.beacons.material.opacity = 0.12 + 0.45 * w + 0.06 * Math.sin(t * 4); }
      // pijl naar het volgende routepunt
      let tgt = null; for (let i = 1; i < st.pts.length; i++) { const v = st.pts[i]; if (Math.hypot(v.x - p.pos.x, v.z - p.pos.z) > 6) { tgt = v; break; } }
      st.arrow.visible = !!tgt && w < 0.5;
      if (tgt) { st.arrow.position.set(p.pos.x, p.pos.y + (p.ch.height + 0.55) * s.size + Math.sin(t * 4) * 0.08, p.pos.z); st.arrow.lookAt(tgt.x, st.arrow.position.y, tgt.z); }
    },
    end(s, st) { fxOverlay('orakel', false); },
    done(s, st, dt) {
      const g = s.g, c = g.camera; st.revealW = Math.max(0, st.revealW - dt * 2);
      st.tube.material.uniforms.uA.value = Math.max(0, st.tube.material.uniforms.uA.value - dt * 1.5);
      if (g.scene.fog && st.fog0 != null) g.scene.fog.density = lerp(st.fog0, 0.0035, st.revealW);
      c.far = lerp(st.far0, 520, st.revealW); c.updateProjectionMatrix(); st.arrow.visible = false; st.eye.material.opacity = 0;
      return st.tube.material.uniforms.uA.value <= 0 && st.revealW <= 0;
    },
    dispose(s, st) {
      const g = s.g; if (g?.scene?.fog && st.fog0 != null) g.scene.fog.density = st.fog0;
      if (g?.camera && st.far0) { g.camera.far = st.far0; g.camera.updateProjectionMatrix(); }
      fxOverlay('orakel', false);
      for (const o of [st.tube, st.beacons, st.eye, st.arrow]) if (o) { o.parent?.remove(o); o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }
    },
  },
  // ---------- 🚁 Propellerneus ----------
  propeller: {
    start(s, st) {
      const g = s.g; st.spin = 0; st.k = 0;
      const grp = new THREE.Group(); const m1 = new THREE.MeshStandardMaterial({ color: 0x5fffd0, emissive: 0x1aa88a, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.3 });
      const m2 = new THREE.MeshStandardMaterial({ color: 0xffd84a, metalness: 0.7, roughness: 0.25 });
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), m2); grp.add(hub);
      st.blades = new THREE.Group(); grp.add(st.blades);
      for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.012).translate(0, 0.19, 0), m1); b.rotation.z = i / 3 * Math.PI * 2; b.rotation.y = 0.35; st.blades.add(b); }
      const discMat = new THREE.MeshBasicMaterial({ color: 0xbffff0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }); discMat.userData.shared = true;
      st.disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), discMat); grp.add(st.disc);
      st.grp = grp; g.scene.add(grp);
      api.audio.setLegendLoop?.('prop', 0.3);
    },
    update(s, st, dt, t) {
      const g = s.g, p = g.player, hold = !!s.hold.vlieg;
      st.k += ((hold ? 1 : 0.35) - st.k) * Math.min(1, dt * 4);
      st.spin += dt * (10 + 40 * st.k); st.blades.rotation.z = st.spin;
      st.disc.material.opacity = 0.12 + 0.2 * st.k;
      p.ch.getAnchor('nose', st.grp.position); st.grp.rotation.set(0, p.yaw, 0); st.grp.position.x += Math.sin(p.yaw) * 0.04 * s.size; st.grp.position.z += Math.cos(p.yaw) * 0.04 * s.size;
      st.grp.scale.setScalar(s.size * 2.2);
      api.audio.setLegendLoop?.('prop', 0.25 + 0.75 * st.k);
      if (hold && Math.random() < 0.7) s.fx.emit(p.pos.x + rnd(-0.3, 0.3), p.pos.y - 0.05, p.pos.z + rnd(-0.3, 0.3), rnd(-1.5, 1.5), -2, rnd(-1.5, 1.5), 0.5, 0.25, 0xbffff0, 0, 2, 1.5, 0.5);
    },
    end(s, st) { api.audio.setLegendLoop?.('prop', 0); api.audio.sfx('lgBreak'); s.fx.burst(st.grp.position, 20, 4, 0.8, 0.2, [0x5fffd0, 0xffd84a, 0xffffff], 6); },
    done() { return true; },
    dispose(s, st) { api.audio.setLegendLoop?.('prop', 0); if (st.grp) { st.grp.parent?.remove(st.grp); st.grp.traverse(q => { q.geometry?.dispose(); q.material?.dispose(); }); } },
  },
  // ---------- 🪩 Discobal-Snuf ----------
  disco: {
    start(s, st) {
      const g = s.g, p = g.player;
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const v = 150 + Math.random() * 105 | 0; x.fillStyle = `rgb(${v},${v},${Math.min(255, v + 30)})`; x.fillRect(i * 8, j * 8, 7, 7); }
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      st.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 2), new THREE.MeshStandardMaterial({ map: tex, metalness: 0.9, roughness: 0.15, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5, flatShading: true }));
      st.ball.position.y = p.ch.height + 0.55; p.ch.root.add(st.ball);
      st.light = new THREE.PointLight(0xff4dff, 7, 14, 1.4); g.scene.add(st.light);
      const sm = new THREE.MeshBasicMaterial({ map: s.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); sm.userData.shared = true;
      st.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), sm, 16); st.spots.frustumCulled = false; st.spots.renderOrder = 2; g.scene.add(st.spots);
      for (let i = 0; i < 16; i++) st.spots.setColorAt(i, _c.setHSL(i / 16, 1, 0.6));
      st.pins = new Map(); st.beat = 0;
      api.audio.setLegendLoop?.('disco', 1); fxOverlay('disco', true);
    },
    update(s, st, dt, t) {
      const g = s.g, p = g.player, sz = s.size;
      st.beat += dt * 122 / 60;
      const pump = Math.pow(1 - (st.beat % 1), 3);
      st.ball.rotation.y += dt * 2; st.ball.position.y = p.ch.height + 0.55 + Math.sin(t * 3) * 0.05;
      _v.set(0, 0, 0); st.ball.getWorldPosition(_v); st.light.position.copy(_v);
      st.light.color.setHSL((t * 0.4) % 1, 1, 0.6); st.light.intensity = 5 + 5 * pump;
      const m4 = new THREE.Matrix4(); let gh = null;
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2 + t * 0.9, r = (3 + (i % 4) * 1.6) * Math.max(0.6, sz), x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r;
        try { gh = g.level.groundHeight(x, z); } catch { gh = null; }
        m4.makeScale(1.4 + 0.8 * pump, 1, 1.4 + 0.8 * pump).setPosition(x, (gh ?? p.pos.y) + 0.14, z); st.spots.setMatrixAt(i, m4);
      }
      st.spots.instanceMatrix.needsUpdate = true;
      // Snuf grooved mee
      if (!(g.self?.anim >= 0)) { p.ch.root.rotation.order = 'YXZ'; if (!s.on.flip) p.ch.root.rotation.z = Math.sin(st.beat * Math.PI) * 0.12; }
      // monsters in de buurt gaan dansen
      for (const m of g.monsters || []) {
        if (!m.alive) { if (m._lgDance) { m._lgDance = false; st.pins.delete(m); } continue; }
        const d = Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z);
        if (!m._lgDance && d < 16) { m._lgDance = true; st.pins.set(m, m.pos.clone()); s.fx.burst(_v.copy(m.pos).setY(m.pos.y + 1), 14, 2.5, 0.6, 0.25, [0xff4dff, 0x4dffff, 0xffff4d]); }
        const pin = st.pins.get(m);
        if (pin && m.root) { m.pos.copy(pin); m.root.position.set(pin.x, pin.y + Math.abs(Math.sin(st.beat * Math.PI)) * 0.35, pin.z); m.root.rotation.y += dt * 4; m.root.rotation.z = Math.sin(st.beat * Math.PI) * 0.25; }
      }
      if (Math.random() < dt * 10) s.fx.emit(_v.x + rnd(-0.3, 0.3), _v.y, _v.z + rnd(-0.3, 0.3), rnd(-3, 3), rnd(-1, 2), rnd(-3, 3), 0.7, 0.15, pick([0xff4dff, 0x4dffff, 0xffff4d, 0xffffff]), 2, 1);
    },
    end(s, st) { api.audio.setLegendLoop?.('disco', 0); api.audio.sfx('lgScratch'); fxOverlay('disco', false); s.fx.burst(_v.copy(st.ball.getWorldPosition(_v)), 40, 4, 0.9, 0.25, [0xff4dff, 0x4dffff, 0xffff4d, 0xffffff], 4); },
    done() { return true; },
    dispose(s, st) {
      api.audio.setLegendLoop?.('disco', 0); fxOverlay('disco', false);
      for (const [m] of st.pins || []) { m._lgDance = false; if (m.root) m.root.rotation.z = 0; }
      const p = s.g?.player; if (p && !s.on.flip) p.ch.root.rotation.z = 0;
      for (const o of [st.ball, st.light, st.spots]) if (o) { o.parent?.remove(o); o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }
    },
  },
};
function applyFlipRoot(p, rot, reset) {
  const r = p.ch.root; r.rotation.order = 'YXZ';
  if (reset) { r.rotation.z = 0; return; }
  r.rotation.z = rot;
  r.position.y = p.pos.y + api.P.height * (1 - Math.cos(rot)) / 2;
}
function drawEye(x, K) {
  const W = 256;
  if (K) {   // uil
    x.fillStyle = 'rgba(180,140,90,0.85)'; x.beginPath(); x.ellipse(128, 140, 110, 95, 0, 0, 7); x.fill();
    for (const s of [-1, 1]) { x.fillStyle = '#fff6d0'; x.beginPath(); x.arc(128 + s * 50, 120, 44, 0, 7); x.fill(); x.fillStyle = '#ffb020'; x.beginPath(); x.arc(128 + s * 50, 120, 28, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(128 + s * 50, 120, 15, 0, 7); x.fill(); }
    x.fillStyle = '#ffa020'; x.beginPath(); x.moveTo(118, 160); x.lineTo(138, 160); x.lineTo(128, 185); x.fill();
    return;
  }
  const g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, 'rgba(255,240,200,0.9)'); g.addColorStop(0.6, 'rgba(255,200,80,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, W);
  x.fillStyle = 'rgba(255,255,255,0.92)'; x.beginPath(); x.moveTo(16, 128); x.quadraticCurveTo(128, 30, 240, 128); x.quadraticCurveTo(128, 226, 16, 128); x.fill();
  const ir = x.createRadialGradient(128, 128, 5, 128, 128, 52); ir.addColorStop(0, '#ffe060'); ir.addColorStop(0.5, '#8a3cff'); ir.addColorStop(1, '#3ff0d0');
  x.fillStyle = ir; x.beginPath(); x.arc(128, 128, 52, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(128, 128, 20, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(112, 112, 8, 0, 7); x.fill();
}
function wrapSuit(suit) {
  // creatures.makeFrogSuit(): { root, update(dt, t, {speed, grounded, vy}), shootTongue(len, dur), croak(), getTongueTip(out), dispose() }
  const tMat = new THREE.MeshStandardMaterial({ color: 0xff6aa8, emissive: 0xff2a6a, emissiveIntensity: 0.4, roughness: 0.3 });
  const tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1, 8).translate(0, 0.5, 0), tMat); tongue.visible = false; tongue.frustumCulled = false;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), tMat); tip.visible = false;
  const mouth = { getWorldPosition: out => { try { if (suit.getTongueTip) return suit.getTongueTip(out); } catch {} return suit.root.getWorldPosition(out).add(_v4.set(0, 0.5, 0)); } };
  const F = { root: suit.root, tongue, tip, mouth, suit, land: 0, croakT: 3 };
  F.anim = (dt, t, p) => {
    try {
      suit.update(dt, t, { speed: Math.hypot(p.vel.x, p.vel.z) / Math.max(0.3, S?.size || 1), grounded: p.grounded, vy: p.vel.y });
      F.croakT -= dt; if (F.croakT <= 0) { F.croakT = rnd(3.5, 6.5); suit.croak?.(); api.audio.sfx('lgCroak', { pitch: rnd(0.8, 1.2) }); }
      if (S?.on.kikker?.tongue && !F._open) { F._open = true; suit.shootTongue?.(0.08, 0.5); }
      if (!S?.on.kikker?.tongue) F._open = false;
    } catch (e) { console.warn('frogSuit', e); F.anim = null; }
  };
  F.dispose = () => { try { suit.dispose?.(); } catch {} };
  return F;
}
// ---- spiegel-klonen ----
function addClone(s, st, idx) {
  const g = s.g, p = g.player;
  const ch = api.createCharacter({ name: 'Spiegel-Snuf', hoodie: 0xd8f0ff, scarf: 0x7ad8ff, hair: 0xe8f8ff, nose: 1.55, scale: 0.6 });
  g.scene.add(ch.root);
  ch.root.traverse(o => { if (o.isMesh && o.material) { o.material.transparent = true; o.material.opacity = 0.82; o.material.userData.shared = true; } });
  ch.root.position.copy(p.pos);
  st.clones.push({ ch, idx, pos: new THREE.Vector3() });
  s.fx.burst(_v.copy(p.pos).setY(p.pos.y + 0.6), 30, 3, 0.8, 0.3, [0xd8f4ff, 0xffffff, 0x9ad8ff]);
}
function updateClone(s, st, c, i, dt, t) {
  const g = s.g, p = g.player;
  // spiegelen in het vlak (i=0: links/rechts; i=1: links/rechts én voor/achter)
  const q = c.pos.copy(p.pos);
  const d1 = (q.x - st.A.x) * st.N.x + (q.z - st.A.z) * st.N.z; q.x -= 2 * d1 * st.N.x; q.z -= 2 * d1 * st.N.z;
  let fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  let dn = fx * st.N.x + fz * st.N.z; fx -= 2 * dn * st.N.x; fz -= 2 * dn * st.N.z;
  if (i === 1) { const d2 = (q.x - st.A.x) * st.F.x + (q.z - st.A.z) * st.F.z - 2.5; q.x -= 2 * d2 * st.F.x; q.z -= 2 * d2 * st.F.z; dn = fx * st.F.x + fz * st.F.z; fx -= 2 * dn * st.F.x; fz -= 2 * dn * st.F.z; }
  let ghP = null, ghC = null; try { ghP = g.level.groundHeight(p.pos.x, p.pos.z); ghC = g.level.groundHeight(q.x, q.z); } catch {}
  const above = ghP != null ? p.pos.y - ghP : 0;
  q.y = ghC != null ? ghC + Math.max(0, above) : p.pos.y;
  if (s.on.flip) q.y = p.pos.y;
  const r = c.ch.root; r.position.lerp(q, Math.min(1, dt * 18)); r.rotation.order = 'YXZ'; r.rotation.y = Math.atan2(fx, fz); r.scale.setScalar(s.size);
  r.rotation.z = p.ch.root.rotation.z; if (s.on.flip) r.position.y = p.ch.root.position.y;
  c.ch.update(dt, { speed: Math.hypot(p.vel.x, p.vel.z), grounded: p.grounded, vy: p.vel.y, flip: p.flip, talking: false, hurt: 0, wave: false, carried: false, celebrate: false, noseLean: 0 });
  c.ch.setFlash(0.18 + 0.12 * Math.sin(t * 5 + i));
  // bolletjes pakken
  for (const o of g.orbs || []) if (!o.taken && Math.abs(o.base.x - r.position.x) < 1.6 && Math.abs(o.base.z - r.position.z) < 1.6 && o.g.position.distanceTo(_v.set(r.position.x, r.position.y + 0.6 * s.size, r.position.z)) < 1.1 * Math.max(1, s.size)) grabOrb(s, o);
  // salto van de kloon verslaat monsters
  if (p.flip >= 0) for (const m of g.monsters || []) if (m.alive && Math.hypot(m.pos.x - r.position.x, m.pos.z - r.position.z) < (m.radius || 0.5) + 0.8) api.killMonster(m, r.position.x - m.pos.x, r.position.z - m.pos.z);
  if (Math.random() < dt * 8) s.fx.emit(r.position.x + rnd(-0.3, 0.3), r.position.y + rnd(0.1, 1), r.position.z + rnd(-0.3, 0.3), 0, 0.4, 0, 0.6, 0.09, pick([0xffffff, 0x9ad8ff]));
}
function grabOrb(s, o) {
  const g = s.g, p = g.player; if (o.taken) return;
  o.taken = true; o.g.visible = false; g.stats.orbs++;
  if (p.hearts < p.maxHearts) { p.hearts++; api.toast('+1 leven ♥', 900); } else api.toast('Magie! ✦', 900);
  api.audio.sfx('orb'); g.sparkles?.burst?.(o.g.position, 40, [0xff7ad9, 0xffffff, 0xffd84a]); api.updateHud?.();
}
// ---- kikkertong ----
function shootTongue(s, st, g, p) {
  const F = st.F; F.mouth.getWorldPosition(_v);
  const fwd = _v2.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
  let best = null, bs = -1e9;
  const R = 13 * Math.max(0.6, s.size);
  for (const o of g.orbs || []) {
    if (o.taken) continue; const dx = o.g.position.x - _v.x, dz = o.g.position.z - _v.z, d = Math.hypot(dx, dz); if (d > R || Math.abs(o.g.position.y - _v.y) > 6) continue;
    const sc = (dx * fwd.x + dz * fwd.z) / Math.max(0.01, d) * 6 - d * 0.4; if (sc > bs) { bs = sc; best = { orb: o, pos: o.g.position, home: o.g.position.clone() }; }
  }
  for (const m of g.monsters || []) {
    if (!m.alive) continue; const dx = m.pos.x - _v.x, dz = m.pos.z - _v.z, d = Math.hypot(dx, dz); if (d > R * 0.8) continue;
    const sc = (dx * fwd.x + dz * fwd.z) / Math.max(0.01, d) * 6 - d * 0.4 + 1; if (sc > bs) { bs = sc; best = { m, pos: _v3.copy(m.pos).setY(m.pos.y + (m.height || 1) * 0.5).clone() }; }
  }
  const tgt = best ? best.pos.clone() : _v.clone().addScaledVector(fwd, 6 * Math.max(0.6, s.size));
  st.tongue = { T: 0, out: Math.max(0.12, tgt.distanceTo(_v) / 45), tgt, target: best, grabbed: false };
  api.audio.sfx('lgTongue'); F.sacK = 0.6;
}
function updateTongue(s, st, g, p, dt) {
  const F = st.F, tg = st.tongue;
  if (!tg) { F.tongue.visible = F.tip.visible = false; return; }
  tg.T += dt; F.mouth.getWorldPosition(_v);
  const back = 0.22;
  let k;
  if (tg.T < tg.out) k = tg.T / tg.out;
  else {
    if (!tg.grabbed) { tg.grabbed = true; if (tg.target?.m && tg.target.m.alive) { api.killMonster(tg.target.m, p.pos.x - tg.target.m.pos.x, p.pos.z - tg.target.m.pos.z); s.fx.burst(tg.tgt, 20, 3, 0.6, 0.3, [0xff6aa8, 0xffffff]); } }
    k = 1 - (tg.T - tg.out) / back;
  }
  k = clamp(k, 0, 1);
  const tip = _v2.copy(_v).lerp(tg.tgt, k);
  if (tg.grabbed && tg.target?.orb && !tg.target.orb.taken) tg.target.orb.g.position.copy(tip);
  const dir = _v3.subVectors(tip, _v), len = Math.max(0.01, dir.length());
  F.tongue.visible = F.tip.visible = true;
  F.tongue.position.copy(_v); F.tongue.quaternion.setFromUnitVectors(_up, dir.multiplyScalar(1 / len)); F.tongue.scale.set(s.size, len, s.size);
  F.tip.position.copy(tip); F.tip.scale.setScalar(s.size);
  if (tg.T >= tg.out + back) {
    if (tg.target?.orb && !tg.target.orb.taken) { tg.target.orb.g.position.copy(tg.target.home); grabOrb(s, tg.target.orb); }
    if (tg.target) api.audio.sfx('lgSlurp');
    st.tongue = null; F.tongue.visible = F.tip.visible = false;
  }
}
// ---- regenboogspoor: verticaal lint (6 kleurbanden), vervaagt met de tijd ----
function makeTrail(scene) {
  const N = 48, B = 7;
  const pos = new Float32Array(N * B * 3), col = new Float32Array(N * B * 4), idx = [];
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < B - 1; j++) { const a = i * B + j, b = a + B; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }); mat.userData.shared = true;
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
  const cols = [0xff3a3a, 0xff9a2a, 0xffe84a, 0x4aff7a, 0x4ad8ff, 0x8a5aff].map(h => new THREE.Color(h));
  return { mesh, geo, pts: [], N, B, cols, dispose() { mesh.parent?.remove(mesh); geo.dispose(); mat.dispose(); } };
}
function trailStep(tr, p, sz, dt, width, add) {
  const pts = tr.pts;
  for (const q of pts) q.age += dt;
  while (pts.length && pts[0].age > 1.6) pts.shift();
  if (add && width > 0) {
    const last = pts[pts.length - 1], bx = p.pos.x - Math.sin(p.yaw) * 0.3 * sz, by = p.pos.y + 0.55 * sz, bz = p.pos.z - Math.cos(p.yaw) * 0.3 * sz;
    if (!last || Math.hypot(last.x - bx, last.y - by, last.z - bz) > 0.22) { pts.push({ x: bx, y: by, z: bz, w: width * sz, age: 0, rx: Math.cos(p.yaw), rz: -Math.sin(p.yaw) }); if (pts.length > tr.N) pts.shift(); }
    else last.w = Math.max(last.w, width * sz);
  }
  const P = tr.geo.attributes.position.array, C = tr.geo.attributes.color.array, B = tr.B;
  for (let i = 0; i < tr.N; i++) {
    const q = pts[Math.min(pts.length - 1, i)];
    for (let j = 0; j < B; j++) {
      const o = (i * B + j);
      if (!q) { P[o * 3] = P[o * 3 + 1] = P[o * 3 + 2] = 0; C[o * 4 + 3] = 0; continue; }
      const a = i < pts.length ? Math.max(0, 1 - q.age / 1.6) : 0, h = (j / (B - 1) - 0.5) * q.w * 1.6;
      P[o * 3] = q.x + q.rx * h; P[o * 3 + 1] = q.y + Math.abs(h) * 0.25; P[o * 3 + 2] = q.z + q.rz * h;
      const c = tr.cols[Math.min(5, j === B - 1 ? 5 : j)];
      C[o * 4] = c.r; C[o * 4 + 1] = c.g; C[o * 4 + 2] = c.b; C[o * 4 + 3] = a * 0.9;
    }
  }
  tr.geo.attributes.position.needsUpdate = true; tr.geo.attributes.color.needsUpdate = true;
  return pts.length === 0;
}
function dash(s, st, g, p) {
  const sz = Math.max(0.7, s.size), sp = 23 * Math.min(1.5, sz);
  p.vel.x = Math.sin(p.yaw) * sp; p.vel.z = Math.cos(p.yaw) * sp; p.vel.y = Math.max(p.vel.y, s.on.flip ? -3 : 3.5);
  p.knock = 0.32; p.grounded = false; st.dashT = 0.4; st.cd = 0.75;
  api.audio.sfx('lgFart', { kids: KIDS(), dur: rnd(0.35, 0.6) }); g.shake = Math.max(g.shake, 0.12);
  butt(p, _v);
  s.fx.burst(_v, 36, 3.5, 0.9, 0.4, KIDS() ? RAINBOW.concat([0xffffff]) : RAINBOW.concat([0x9acd32, 0x9acd32, 0x9acd32]), -0.5, 2.5, 1.5);
  ring(s, _v.clone().setY(p.pos.y), 0xff9ae6, 2.5, 0.4);
}

// ============================== OPRUIMEN ==============================
function teardownAll(keepGame) {
  const s = S; if (!s) return;
  for (const id of Object.keys(s.on)) finishItem(s, id);
  for (const f of s.fireballs) f.spr.parent?.remove(f.spr);
  s.fireballs.length = 0;
  for (const r of s.rings) { r.m.parent?.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); }
  s.rings.length = 0;
  for (const b in s.btns) s.btns[b].remove();
  s.btns = {};
  if (s.light) s.light.parent?.remove(s.light);
  s.fireMat?.dispose(); s.coreMat?.dispose();
  s.fx.dispose(); s.glow?.dispose?.();
  const el = document.getElementById('lgChips'); if (el) { el.innerHTML = ''; el.hidden = true; }
  for (const c of ['tijd', 'orakel', 'disco']) fxOverlay(c, false);
  document.getElementById('lgClock')?.classList.remove('on');
  applyFlipCss(0);
  api.audio.setLegendLoop?.('disco', 0); api.audio.setLegendLoop?.('prop', 0);
  const g = s.g;
  if (g) {
    g.lgBusy = false; g.lgBlock = ''; g.lgTime = null; g.lgCeil = false; g.lgSpeed = g.lgJump = g.lgGrav = 1;
    const p = g.player; if (p?.ch?.root) { p.ch.root.scale.setScalar(1); p.ch.root.rotation.z = 0; if (p.ch.root.children[0]) p.ch.root.children[0].visible = true; const h = headGroup(p); if (h) h.scale.set(1, 1, 1); }
  }
  if (api.P && P0) Object.assign(api.P, P0);
  S = null;
}
export function disposeLegend() {
  try { if (shopEl && !shopEl.hidden) { shopEl.hidden = true; } } catch {}
  try { teardownAll(false); } catch (e) { console.warn('disposeLegend', e); S = null; if (api?.P && P0) Object.assign(api.P, P0); }
}

// ============================== TEST-HAAKJE ==============================
const DEBUG = {
  items: IDS, noSuit: false,
  give(id, n = 1) { if (!ITEM[id]) return false; for (let i = 0; i < n; i++) api.bagAdd(id); return true; },
  use(id) { return api.useItem(id); },
  force(id) { if (!ITEM[id]) return false; api.takePill(id); return true; },   // zonder eet-scène
  open() { openLegendShop({ name: TX().kwak, shop: 'legend' }); return !!shopEl && !shopEl.hidden; },
  close() { closeLegendShop(false); },
  buy(id) { const r = shopEl?.querySelector('.lgIt[data-id="' + id + '"]'); buyLegend(id, r); },
  press(b) { if (S) { S.press[b] = true; } },
  hold(b, on) { if (S) S.hold[b] = !!on; },
  get state() { return S; },
  get size() { return S?.size ?? 1; },
  active() { return S ? Object.keys(S.on).filter(k => !S.on[k].ending) : []; },
};
