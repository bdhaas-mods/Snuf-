// Snuf en de Reuzenvogel — hoofdprogramma: renderer, schermen, speler, camera, HUD.
import * as THREE from 'three';
import { audio } from './audio.js';
import { music } from './music.js';
import * as env from './env.js';
import { loadCharacterBase, createCharacter, makeProp, setCharacterLodScale } from './character.js';
import { setCreatureDetail, setCreatureLodScale } from './creatures.js';
import { buildLevel1 } from './world.js';
import { createMonster } from './monsters.js';
import { createMenuScene, createMapCard, createTitle } from './menu.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as scores from './scores.js';
import * as legend from './legend.js';
import { collectInstanceCullers } from './lod.js';
import { COURSES, courseById, createCourseMap, raceCountdown, racePenalty, applyCourseTexts } from './courses.js';
const cleanName = scores.cleanName;

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ---------- Renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const TESTMODE = new URLSearchParams(location.search).has('test');
// Kwaliteitsniveaus (0 = mooist). adaptQuality() zakt automatisch als het beeld hapert; het laatst gekozen
// niveau wordt onthouden (één stap beter dan vorige keer, zodat één slechte sessie niet alles verpest).
const QUALITY = [
  { pr: 1.5, shadows: true },
  { pr: 1.2, shadows: true },
  { pr: 1.1, shadows: false },
  { pr: 0.9, shadows: false },
];
let qLevel = 0;
try { qLevel = clamp((+localStorage.getItem('snuf_q') || 0) - 1, 0, QUALITY.length - 1); } catch {}
// perf v34: LOD-afstanden (poppetjes, wezentjes, kleine planten) en wezen-detail schalen mee met het niveau
const LOD_K = [1.25, 1, 0.8, 0.65], CREATURE_DETAIL = [1, 0.85, 0.7, 0.6];
let perfLodK = 1;
function applyQuality() {
  const q = QUALITY[qLevel];
  renderer.setPixelRatio(TESTMODE ? 0.5 : Math.min(devicePixelRatio, q.pr));
  renderer.shadowMap.enabled = !TESTMODE && q.shadows;
  perfLodK = LOD_K[qLevel] ?? 1;
  try { setCharacterLodScale(perfLodK); setCreatureLodScale(perfLodK); setCreatureDetail(CREATURE_DETAIL[qLevel] ?? 1); } catch (e) { console.warn(e); }
}
applyQuality();
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoft is op telefoons merkbaar duurder
const CAM_FAR = 190;                            // voorbij ~150 m is alles toch in de mist verdwenen
let view = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1, 0.1, 600) };
// Verticale kijkhoek afgeleid van de beeldverhouding: liggend op een brede telefoon (2.2–3:1) blijft de
// horizontale hoek ~95° zodat het beeld niet als een vissenoog uitrekt.
function fovFor(aspect) {
  if (aspect < 1) return 68;
  const v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(95) / 2) / aspect);
  return clamp(THREE.MathUtils.radToDeg(v), 44, 60);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  for (const cam of [view.camera, game?.camera]) if (cam) {
    cam.aspect = w / h;
    if (cam === game?.camera) cam.fov = fovFor(w / h);
    else { cam.userData.fov0 ??= cam.fov; cam.fov = w < h ? Math.max(cam.userData.fov0, 68) : cam.userData.fov0; }
    cam.updateProjectionMatrix();
  }
}
addEventListener('resize', resize);
// telefoon rechtop gedraaid tijdens het spelen → het draai-scherm komt ervoor, dus even pauzeren
addEventListener('resize', () => { if (state === 'play' && innerHeight > innerWidth && innerWidth <= 820 && !document.body.classList.contains('portrait-ok')) togglePause(); });
// Android geeft na het draaien soms pas later de juiste maten door
addEventListener('orientationchange', () => { resize(); setTimeout(resize, 250); setTimeout(resize, 700); });
window.visualViewport?.addEventListener('resize', () => resize());

// ---------- Opslag (voortgang) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('snuf_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('snuf_' + k, JSON.stringify(v)); } catch {} },
};

// ---------- Modus: 'adult' (18+) of 'kids' (kinderversie met toversnoep) ----------
// Eén schakelaar; alle teksten die verschillen staan in TXT. Vast per level-start (wisselen = terug naar titel).
let MODE = store.get('mode', null);               // null = nog niet gevraagd
if (MODE !== 'kids' && MODE !== 'adult') MODE = null;   // kapotte/onbekende opslag → gewoon opnieuw vragen
const KIDS = () => MODE === 'kids';
const TXT = {
  adult: {
    sniffBtn: 'SNUF<br>SNUIF!', takeBtn: 'MEE-<br>NEMEN',
    sn_psst: 'Psst… niemand kijkt toch?', sn_snort: 'SNNNNNNRRRRRFFF!!!', sn_snf: 'snf! snf!', sn_strak: 'WOAAAAH! IK STA HELEMAAL STRAK!',
    tripChip: 'STRAK ✦ ', downChip: 'DOWNER… ', tripToast: 'STRAK! Alles is MAGIE!', tripSay: 'Mijn neus… ik ruik KLEUREN! Mijn laarzen gaan vanzelf! IK KAN ALLES!',
    downToast: 'Oei… de downer.', downSay: 'Ugh… mijn laarzen zijn van lood.', downEnd: 'Pfoe… weer de oude Snuf.',
    downSays: ['Ugh… alles is zo grijs.', 'Mijn neus doet pijn…', 'Ik wil gewoon even liggen.', 'Waarom deed ik dat nou…'],
    dealer: 'Pillen-Pim', dealerLines: ['Ewa mattie! Alles rustig? Kom effe hier, niet zo lauw doen.', 'Ik heb die pillen hier, kaulo sterk, wollah. Zie je geen scotoe in de buurt? Nee? Oké.', 'Twee bolletjes per stuk, broer. Geen gezeik, geen tori\'s.'],
    shopBroke: 'Ben je skeer? Ga eerst doekoe halen, bro. Bolletjes zoeken in het bos!', shopAsk: 'Zeg het maar, wat wil je? Gaat in je tas.',
    shopBought: 'Zit in je tas, mattie. Neem \'m wanneer je wil.', shopClose: 'Oké, geen stress. Je weet me te vinden, sahbi.',
    // ---- De Zwammenkroeg ----
    barman: 'Kroeg-Koos', barLines: ['Ewa, welkom in De Zwammenkroeg! Hier drinken we op het leven, de paddenstoelen en jouw neus.', 'Ik heb van alles, mattie: bier, whisky, wodka, bubbels… zelfs groene fee-sap. Twee bolletjes per glas.', 'Zeg het maar, wat mag het zijn?'],
    barAsk: 'Wat mag het zijn? Gaat in je rugzak, drinken wanneer je wil.', barBroke: 'Geen bolletjes, geen bier, mattie. Zo werkt dat hier.', barBought: 'Proost! Zit in je rugzak.', barClose: 'Tot zo, mattie. Niet te hard van stapel!',
    drinks: { bier: ['Paddenbier', 'tipsy: zwaaien, zigzaggen, +20% snelheid'], whisky: ['Vuurwhisky', 'vuurspoor bij springen, monsters vluchten'], wodka: ['Mistwodka', 'spookmodus: monsters zien je niet'],
      bubbel: ['Bubbelwijn', 'zweefsprongen vol belletjes'], absint: ['Groene Absint-fee', 'een feetje + driedubbele sprong'], schnaps: ['Snufschnaps', 'extra neus + pijltjes naar bolletjes'] },
    drinkSays: { bier: ['Hik! Ik loop… een beetje… schuin?', 'Paddenbier! Smaakt naar bos en vrijheid.', 'Proost, mattie! …tegen wie praat ik eigenlijk?', 'Waarom staat de grond scheef? Hik!'],
      whisky: ['HAAA! Ik spuw vuur! Pas op, monsters!', 'Mijn keel staat in de fik… en ik vind het heerlijk!', 'Wie durft? Kom maar, ik ben een draak!'],
      wodka: ['Ik ben… doorzichtig? Hallo? Ziet iemand mij?', 'Spookmodus aan. Boe!', 'De monsters kijken dwars door me heen, haha!'],
      bubbel: ['Ik zit vol bubbels! Ik zweef bijna!', 'Pop! Pop! Overal bubbeltjes!', 'Zo licht als een zeepbel… met een neus.'],
      absint: ['Er vliegt een groen feetje naast me! Hoi feetje!', 'Alles is groen. Groen is mooi. Ik ben groen.', 'Drie keer springen? Het feetje zegt ja!'],
      schnaps: ['Mijn neus! Hij groeit weer! Ik RUIK de bolletjes!', 'Snuf snuf… daar! En daar! Bolletjes!', 'Met deze neus vind ik alles, mattie.'] },
    drinkKater: ['Ugh… mijn hoofd is een biervat.', 'Nooit meer paddenbier. Echt nooit.', 'Wie heeft er een kroeg in mijn hoofd gebouwd?', 'Hik… au. Zelfs de hik doet pijn.', 'Ik proef nog steeds vuur. En spijt.'],
    pills: { blauw: ['Blauwe Springer', 'super hoog springen'], roze: ['Roze Giechelpil', 'giechelen en sneller rennen'], groen: ['Groene Zweefpil', 'zweven als een veertje'] },
    pillSays: { blauw: 'Mijn laarzen zijn VEREN! Boing boing!', roze: 'Hihihi… waarom is alles zo GRAPPIG?! Hahaha!', groen: 'Ik ben zo licht als een paardenbloempluisje…' },
    katerToast: 'Kleine kater…', katerChip: 'KATER… ', katerCss: 'grayscale(.4) brightness(.85)',
    bas: 'Blowende Bas', basLand: ['Rustig aan, mattie, eerst even landen.', 'Kom over een minuutje terug, dan rollen we er nog eentje. Ik ga nergens heen hoor.'],
    basBusy: ['Ho ho, rustig mattie… jij zit al ergens op, dat zie ik zo aan je neus.', 'Eerst even uitzweten, dan praten we verder. Wacht maar effe.'],
    basTakeOnly: 'Maar eentje voor onderweg… dat kan altijd. Eeyyy… moet je?',
    basAgain: ['Eeyyy, daar is ie weer! De man met de neus!', 'Eeyyy… moet je?'],
    basFirst: ['Eeeyyy… Snuf, toch? Kom erbij man, alles is chill hier.', 'Wij zitten hier gewoon… beetje te genieten. Van de plantjes. Zelf gekweekt, biologisch en alles.',
      'Weet je wat het is met die reuzenvogels… die vliegen gewoon, weet je. Vrij. Diep man.', 'Eeyyy… moet je?'],
    basNo: 'Ook goed, man. Respect. Geen stress… blijft er meer over voor ons. Heheh.', basHere: 'Hier mattie. Rustig aan he… is van de goeie.',
    basTake: 'Hier, eentje voor onderweg. Rustig aan he, mattie… niet alles in één keer.',
    qTitle: 'Blowende Bas', qText: '“Eeyyy… moet je?”', qYes: 'Ja, flinke hijs!', qTake: 'Eentje voor onderweg', qNo: 'Nee, laat maar',
    hjDrag: 'Sssssssssssssssssss…', hjHold: 'Mmmmmhhh…!', hjLine: 'Ehhhh… dit is… heel… lang…', selfLine: 'Ehhh… zelf gerold… heel… lang…',
    highToast: 'HIGH ✦ alles is zacht…', highChip: 'HIGH ✦ ', munchToast: '…trek.', munchChip: 'TREK… ', munchSay: 'Ik heb zó’n trek in besjes… zó’n trek…', munchEnd: 'Weer met beide laarzen op de grond.',
    chill: ['chill ✌', 'boeien ✌', 'zacht man…', 'hihi ✌'], fellHigh: 'Zweeeef… oeps!', whisperP: 0.3,
    highSays: ['Hihi… mijn neus is zó groot… hoe past die op mijn hoofd?', 'Waarom praat die paddenstoel tegen me?', 'Alles is één, man… ook die kikker.', 'Ik voel me net een wolkje…', 'Wacht… waar was ik ook alweer naartoe?', 'Die bomen… ademen die nou?'],
    mutter: ['…zeggen die nou dat mijn neus te groot is?', '…blie bla wát? Ik versta jullie niet, bomen.', '…oké oké, ik loop wel door…', '…wie zei dat? Jij, paddenstoel?', '…bloep. Bloep! Hihi, ik praat het al.', '…plie? Nee, ík plie.', '…psst, zijn jullie aardig of eng?', '…wobbel. Ja. Wobbel, helemaal mee eens.'],
    items: { lijntje: ['Zakje wit poeder', 'STRAK (40 s), daarna een downer'], joint: ['Jointje', 'HIGH (35 s): slow-motion, geen hartjes kwijt'] },
    pillNoun: 'pil', bagFirst: 'In je rugzak! 🎒',
    selfSniff: ['Tik tik tik…', 'SNNNNRRRF!!', 'WOAAAH! STRAK!'], selfPill: 'Glk!',

    // ---- combo's, nieuwe zinnetjes ----
    comboNames: ['', '', 'DUBBEL', 'KOSMISCH', 'GALACTISCH', 'SCHIJF VAN 5'], max5: 'Max 5 tegelijk, mattie', warn6: '⚠ Nog eentje en je gaat plat!', schijf: 'JE HEBT DE SCHIJF VAN 5! 🥦',
    effSays: {
      trip: ['Ik ben zo strak als een gitaarsnaar, mattie!', 'Mijn neus heeft zijn eigen hartslag!', 'Wie heeft de wereld op dubbele snelheid gezet?', 'Ik kan het gras horen groeien. Het groeit TE LANGZAAM.',
        'Ewa, ik ren sneller dan mijn eigen schaduw!', 'Ik moet iets doen. Alles. Nu. Tegelijk!', 'Mijn tanden zijn aan het dansen…', 'Ik ben de koning van het Fluisterwoud, wollah!'],
      pill: ['Mijn voeten zijn van marshmallow en raketten!', 'Waarom ruikt de lucht naar aardbeien?', 'Ik voel me als een stuiterbal in een wasmachine!', 'Hihi… zelfs mijn sjaal giechelt!',
        'Iemand moet tegen de zwaartekracht zeggen dat ze rustig aan moet doen.', 'Kaulo lekker gevoel, broer. Echt.'],
      high: ['Wacht… heb ik altijd al handen gehad?', 'Die paddenstoel kijkt me al de hele tijd aan…', 'Als je goed luistert, zingt het mos.', 'Ik denk dat ik een boom ben. Een kleine. Met een neus.',
        'Alles is één. Ook die steen. Vooral die steen.', 'Hoe lang loop ik hier al? Vijf minuten? Vijf jaar?'],
      combo: ['Ik zie geluid en ik hoor kleuren, mattie!', 'Mijn neus heeft nu zijn eigen postcode.', 'Ik ben drie Snuffen tegelijk en we zijn het allemaal oneens!', 'Waarom draait de lucht? Wie draait de lucht?!',
        'Dit is geen jungle meer, dit is een discotheek!', 'Ewa, ik zweef, ik ren én ik giechel. Multitasken!', 'Ik heb met een kikker over het leven gepraat. Hij had gelijk.', 'Ik voel mijn haar. Elk haartje. Apart.',
        'Mijn hoofd is een ballon en iemand heeft het touwtje losgelaten.'],
    },
    afterSays: ['Ugh… alles is zo grijs.', 'Mijn neus doet pijn… en hij is nóg groter ook.', 'Waarom deed ik dat nou…', 'Nooit meer. Echt. Tot de volgende keer.', 'Mijn hoofd voelt als een natte sok.',
      'Wie heeft mijn energie gestolen?', 'Ik ben moe van het moe zijn.', 'Mijn laarzen zijn van lood, mattie.', 'Zelfs de vuurvliegjes zijn te fel.', 'Ik wil gewoon even onder een blad liggen.',
      'Mijn neus heeft hoofdpijn. Kan dat?', 'Waarom is de maan zo hard? Zet die maan zachter!', 'Het voelt alsof er iemand op mijn hoofd zit.', 'Wakker worden. Nee. Toch niet.', 'Ugh, mijn mond smaakt naar oude paddenstoelensoep.',
      'Ik ga nooit meer naar Pim. Misschien. Morgen.', 'Ik voel me als een leeggelopen luchtbedje.', 'Alles kraakt. Ik kraak. De wereld kraakt.', 'Pip, wacht nog even… ik kom eraan. Langzaam.', 'Te veel van alles is… gewoon te veel.',
      'Wie heeft het licht zo hard gezet?'],
    comboSubs: ['…tel tot tien, Snuf. Eén… zeven… banaan.', '…rustig ademen. In. Uit. In. Ehh, hoe ging dat ook alweer?', '…niet naar de gezichten kijken. Niet kijken. Ze kijken terug.',
      '…ben ik nou snel of is de wereld traag?', '…ik moet echt iets eten. Of slapen. Of allebei.', '…mijn neus is groter dan mijn plannen.'],
    debtSays: ['Ohhh nee… het komt nu allemaal tegelijk binnen.', 'Alles wat ik heb uitgesteld klopt nu op de deur. Hard.', 'Dit is de rekening, mattie. Met rente.',
      'Elke snuif, elke pil, elke hijs… ze komen nu allemaal terug om gedag te zeggen.', 'Ik had dit gisteren moeten voelen, niet nu allemaal tegelijk!', 'Mijn kater heeft een kater.',
      'Zo voelt een vrachtwagen vol spijt.', 'Uitgesteld is niet afgesteld… au.'],
    platToast: 'Snuf gaat even plat…', platSay0: 'Woooaaah… alles draait…', platLine: 'Oké… dat was misschien iets té veel van alles.', moreBas: 'Nog eentje erbovenop? Jij durft, mattie. Eeyyy… moet je?',
  },
  kids: {
    sniffBtn: 'SNOEP-<br>JE!', takeBtn: 'MEE-<br>NEMEN',
    sn_strak: 'WOEHOE! SUIKERRUSH!',
    tripChip: 'SUIKERRUSH ✦ ', downChip: 'DIPJE… ', tripToast: 'SUIKERRUSH! Alles is MAGIE!', tripSay: 'Het bruist in mijn buik! Mijn laarzen gaan vanzelf! IK KAN ALLES!',
    downToast: 'Even een suikerdipje…', downSay: 'Gaaap… even uitrusten…', downEnd: 'Weer helemaal fit!',
    downSays: ['Gaaap… even uitrusten…', 'Ik loop gewoon lekker rustig.', 'Hmm, een dutje zou fijn zijn.'],
    dealer: 'Snoep-Sam', dealerLines: ['Hoi Snuf! Kom maar kijken, ik heb toversnoep!', 'Elk snoepje geeft je een supertruc. Twee bolletjes per stuk.', 'Wil je een toverlolly?'],
    shopBroke: 'Oei, je hebt niet genoeg bolletjes. Zoek er nog een paar in het bos!', shopAsk: 'Kies maar uit! Het gaat in je rugzak.',
    shopBought: 'Zit in je rugzak! Eet hem op wanneer je wil.', shopClose: 'Oké! Tot zo, Snuf!',
    barman: 'IJs-Koos', barLines: ['Hoi Snuf! Welkom in IJssalon De Zwam!', 'Ik heb limonade, milkshakes en ijsthee met toverkrachten. Twee bolletjes per glas.', 'Wat wil je proberen?'],
    barAsk: 'Kies maar! Het gaat in je rugzak.', barBroke: 'Oei, niet genoeg bolletjes. Zoek er nog een paar!', barBought: 'Alsjeblieft! Zit in je rugzak.', barClose: 'Doei Snuf, tot zo!',
    drinks: { bier: ['Prikkel-limonade', 'wiebelen en zigzaggen, +20% snelheid'], whisky: ['Vuur-ijsthee', 'vonkjesspoor bij springen, monsters vluchten'], wodka: ['Spook-smoothie', 'spookje: monsters zien je niet'],
      bubbel: ['Bubbel-cola', 'zweefsprongen vol belletjes'], absint: ['Fee-frisdrank', 'een feetje + driedubbele sprong'], schnaps: ['Snuf-shake', 'extra neus + pijltjes naar bolletjes'] },
    drinkSays: { bier: ['Hik! Het prikt in mijn neus!', 'Wiebel wiebel, ik loop een beetje gek!', 'Prikkel-power!'], whisky: ['Hete ijsthee?! Ik spuw vonkjes!', 'Wegwezen monsters, ik ben een draakje!', 'Fjoeh, dat was pittig!'],
      wodka: ['Boe! Ik ben een spookje!', 'Kun je me nog zien? Hihi!', 'De monsters zien me niet!'], bubbel: ['Ik zit vol bubbels!', 'Pop pop pop!', 'Ik zweef als een zeepbel!'],
      absint: ['Een feetje! Hoi feetje!', 'Drie keer springen, joepie!', 'Alles is groen en glitterig!'], schnaps: ['Mijn neus wordt nóg groter! Hihi!', 'Ik ruik bolletjes!', 'Snuf snuf, daarheen!'] },
    drinkKater: ['Pfoe, wat een buikpijntje van al die bubbels.', 'Even een glaasje water…', 'Mijn buik klotst.'],
    pills: { blauw: ['Blauwe Stuiterbal-kauwgom', 'super hoog springen'], roze: ['Roze Giechel-lolly', 'sneller rennen en giechelen'], groen: ['Groene Zweef-zuurtje', 'zweven als een veertje'] },
    pillSays: { blauw: 'Boing boing! Ik stuiter als een bal!', roze: 'Hihihi… waarom is alles zo GRAPPIG?! Hahaha!', groen: 'Ik ben zo licht als een paardenbloempluisje…' },
    katerToast: 'Even een suikerdipje…', katerChip: 'DIPJE… ', katerCss: 'saturate(.85) brightness(.95)',
    bas: 'Marshmallow-Max', basLand: ['Rustig aan, eerst even uitbuiken!', 'Kom zo maar terug, dan rooster ik er nog eentje.'],
    basBusy: ['Wacht even, je hebt net al iets lekkers op.', 'Kom zo maar terug!'],
    basTakeOnly: 'Maar eentje voor onderweg mag wel! Wil je er een?',
    basAgain: ['Hé Snuf, daar ben je weer!', 'Wil je een reuzen-marshmallow?'],
    basFirst: ['Hoi Snuf! Kom lekker bij het vuur zitten.', 'Wij roosteren marshmallows. Goudbruin is het lekkerst!', 'Weet je… de reuzenvogels houden vast ook van marshmallows.', 'Wil je een reuzen-marshmallow?'],
    basNo: 'Oké! Dan eet ik hem zelf op. Hihi.', basHere: 'Hier, een reuzen-marshmallow! Pas op, nog warm!',
    basTake: 'Hier, voor onderweg! Lekker bewaren in je rugzak.',
    qTitle: 'Marshmallow-Max', qText: '“Wil je een reuzen-marshmallow?”', qYes: 'Ja, lekker!', qTake: 'Eentje voor onderweg', qNo: 'Nee, dank je',
    hjDrag: 'Mmmmm… nom nom nom…', hjHold: 'Mmmmmhhh…!', hjLine: 'Ehhh… alles… is… zo… zacht…', selfLine: 'Mmmh… alles… wordt… zo… zacht…',
    highToast: 'DROOMWOLK ✦ alles is zacht…', highChip: 'DROOMWOLK ✦ ', munchToast: 'Even uitbuiken…', munchChip: 'UITBUIKEN… ', munchSay: 'Mmm… ik heb nog wel zin in besjes!', munchEnd: 'Weer helemaal fit!',
    chill: ['Boing!', 'Boing! ✨', 'Hihi, boing!', 'Niks aan de hand!'], fellHigh: 'Boing… oeps!', whisperP: 0,
    highSays: ['Alles is zacht als een kussen…', 'Ik voel me net een wolkje…', 'Hihi, mijn neus is zó groot!', 'Die bloemen lachen naar me!', 'Ik zweef op een droomwolk…'],
    mutter: ['…de wolkjes zingen voor mij!', '…blie bla bloep! Ik zing gewoon mee!', '…hoi sterretje! Jij ook hoi?', '…plie? Plie plie! Hihi.', '…bloep! Ik praat het al!', '…zijn jullie ook zo vrolijk?'],
    items: { lijntje: ['Bruisbonbon', 'SUIKERRUSH (40 s): supersnel'], joint: ['Reuzen-marshmallow', 'DROOMWOLK (35 s): slow-motion, geen hartjes kwijt'] },
    pillNoun: 'snoepje', bagFirst: 'In je rugzak! 🎒',
    selfSniff: ['Een bruisbonbon…', 'HAP! Bzzzzzz!', 'WOEHOE! SUIKERRUSH!'], selfPill: 'Mmm, hap!',

    comboNames: ['', '', 'SUPER', 'MEGA', 'GIGA', 'SCHIJF VAN 5'], max5: 'Max 5 snoepjes tegelijk!', warn6: '⚠ Nog eentje en je valt in slaap!', schijf: 'DE SCHIJF VAN 5! 🍬',
    effSays: {
      trip: ['Het bruist tot in mijn tenen!', 'Ik ben sneller dan een raket!', 'Wie wil er een wedstrijdje doen?!', 'Mijn neus kriebelt van de bubbels!', 'Ik kan wel tien rondjes rennen!', 'Bzzzz! Ik ben een hommel!', 'Alles gaat zo snel, hihi!', 'Ik ben de snelste paddenstoel ooit!'],
      pill: ['Boing boing, ik ben een stuiterbal!', 'Ik zweef als een zeepbel!', 'Hihi, zelfs mijn sjaal moet lachen!', 'Mijn laarzen zijn van veertjes!', 'Wie heeft de zwaartekracht uitgezet?', 'Dit snoepje is magisch!'],
      high: ['Alles is zo zacht…', 'De wolkjes zwaaien naar me!', 'Ik ben een pluisje in de wind…', 'De bloemen zingen een liedje!', 'Ik voel me net een donzig kussen.', 'Alles gaat zo lekker langzaam…'],
      combo: ['Ik ben een raket-stuiterbal-wolkje!', 'Regenboog-power!', 'Mijn neus is de grootste ter wereld!', 'Alles draait als een draaimolen!', 'Ik ben drie Snuffen tegelijk, hihi!', 'Dit is het allervrolijkste feest!',
        'De sterren doen een dansje!', 'Ik heb zoveel energie, ik kan wel vliegen!', 'Joepie! Super-mega-snoep-kracht!'],
    },
    afterSays: ['Gaaap… even uitrusten…', 'Ik loop gewoon lekker rustig.', 'Hmm, een dutje zou fijn zijn.', 'Mijn buik zegt: nu even geen snoep meer.', 'Pfoe, dat was veel suiker!', 'Ik heb zin in een appel.', 'Even op adem komen…',
      'Wat een avontuur!', 'Mijn benen zijn een beetje moe.', 'Volgende keer neem ik er maar één.', 'Ik drink straks een groot glas water.', 'Gaaap… ik ben een slaperige paddenstoel.', 'Rustig aan, Snuf, rustig aan.',
      'Mijn neus is nog steeds groot, hihi.', 'Even zitten op een paddenstoeltje…', 'Ik voel me als een warme deken.', 'Langzaam is ook leuk.', 'Mmm… een slaapliedje in mijn hoofd.', 'Even helemaal niks, heerlijk.', 'Pip, ik kom zo! Eerst even rusten.'],
    comboSubs: ['…tel tot tien. Eén, twee… regenboog!', '…ik zing een liedje voor de sterren.', '…hoi wolkje, jij ook hoi!', '…zó veel kleuren!', '…ik ben een draaitol!', '…mijn neus is een ballon, hihi.'],
    debtSays: ['Oei… nu komt al dat snoep tegelijk binnen!', 'Mijn buik doet: woeoeoeh…', 'Al die suiker zakt nu in één keer weg…', 'Ik ben zo moe als tien slaperige paddenstoelen.',
      'Gaaap… alles tegelijk moe!', 'Volgende keer eet ik een appel tussendoor.', 'Mijn energie is op vakantie gegaan.', 'Even op een zacht mosje liggen…'],
    platToast: 'Snuf valt even in slaap…', platSay0: 'Gaaap… ik ben zóóó moe…', platLine: 'Hihi… ik heb even heerlijk gedut!', moreBas: 'Nog eentje? Oké, maar dan wel langzaam opeten! Wil je er een?',
  },
};
const TX = () => TXT[KIDS() ? 'kids' : 'adult'];
const pickT = k => { const a = TX()[k]; return a[Math.random() * a.length | 0]; };

// ---------- UI helpers ----------
const ui = $('ui');
// Toasts in een wachtrij: een nieuwe melding verdringt een oude pas als die even te zien was
let toastT = 0, toastQ = [], toastBusy = false, toastShownAt = 0;
function toast(text, ms = 1400) {
  if (toastQ.length && toastQ[toastQ.length - 1].text === text) return;
  toastQ.push({ text, ms }); if (toastQ.length > 3) toastQ.shift();
  if (!toastBusy) nextToast();
  else if (performance.now() - toastShownAt > 600) { clearTimeout(toastT); nextToast(); }
}
function nextToast() {
  const t = $('toast'), item = toastQ.shift();
  if (!item) { toastBusy = false; t.classList.remove('on'); return; }
  toastBusy = true; toastShownAt = performance.now();
  t.textContent = item.text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  toastT = setTimeout(() => { t.classList.remove('on'); toastT = setTimeout(nextToast, 250); }, toastQ.length ? Math.min(item.ms, 800) : item.ms);
}
function clearToasts() { toastQ = []; clearTimeout(toastT); toastBusy = false; $('toast').classList.remove('on'); }
let hintT = 0;
function hint(text, ms = 4000) { if (game?.player?.talkingTo || state !== 'play' || game?.sniff?.anim >= 0 || game?.trip > 0 || game?.high > 0 || game?.combo > 0 || !$('tripChip').hidden || game?.blow?.anim >= 0 || game?.self?.anim >= 0) return; const h = $('hint'); h.textContent = text; h.style.opacity = 1; clearTimeout(hintT); hintT = setTimeout(() => (h.style.opacity = 0), ms); }
function clearHint() { clearTimeout(hintT); $('hint').style.opacity = 0; }
// Kort zwart beeld (bij terugzetten na een val)
function fadeFlash(color = '#05031a', ms = 550) { const f = $('fade'); f.style.background = color; f.style.transition = 'none'; f.style.opacity = 1; void f.offsetWidth; f.style.transition = `opacity ${ms}ms ease-out`; f.style.opacity = 0; }
function letterbox(on) { $('lbT').classList.toggle('on', on); $('lbB').classList.toggle('on', on); }

// Spraakballon met typemachine-effect
let sayJob = 0, sayTyping = false, sayText = '';
function showSay(name, text, more) {
  const job = ++sayJob;
  sayText = text; sayTyping = true;
  $('say').hidden = false; $('sayN').textContent = name; $('sayT').textContent = ''; $('sayM').textContent = more ? 'Tik om verder te gaan ▸' : '';
  // hoogte vastzetten op de volledige tekst, zodat de ballon niet groeit tijdens het typen
  $('sayT').style.minHeight = ''; $('sayT').textContent = text; $('sayT').style.minHeight = $('sayT').offsetHeight + 'px'; $('sayT').textContent = '';
  let i = 0;
  // stem per personage: npc.voice = { pitch, formant, speed, grit } (bv. Meneer Kwak diep en grommerig, feetjes hoog)
  const vo = game?.npcs?.find(n => n.name === name && n.voice)?.voice || null;
  const tick = () => {
    if (job !== sayJob) return;
    i += 2; $('sayT').textContent = text.slice(0, i);
    if (i % 6 === 0) audio.sfx('talk', vo ? { pitch: vo.pitch, formant: vo.formant, grit: vo.grit, dur: vo.speed } : { pitch: name === 'Snuf' ? 0.85 : 1 + (name.length % 4) * 0.12 });
    if (i < text.length) setTimeout(tick, 28 * (vo?.speed || 1)); else sayTyping = false;
  };
  tick();
}
function finishSay() { sayJob++; sayTyping = false; $('sayT').textContent = sayText; }
function hideSay() { sayJob++; sayTyping = false; $('say').hidden = true; $('ctl').classList.remove('talking'); }
function say(name, text, ms = 2600) {
  // tijdens een gesprek met een poppetje niet ertussendoor praten
  if (state === 'play' && game?.player?.talkingTo) return Promise.resolve();
  showSay(name, text, false); const job = sayJob;
  return new Promise(r => setTimeout(() => { if (job === sayJob && !(game?.player?.talkingTo)) $('say').hidden = true; r(); }, ms));
}

// ---------- Laden ----------
function progress(p, msg) { $('bar').firstElementChild.style.width = Math.round(p * 100) + '%'; if (msg) $('loadmsg').textContent = msg; }

// ---------- Schermen ----------
let state = 'loading';
let menu = null, title = null, mapCard = null;
const LEVELS = [
  { name: 'Het Fluisterwoud', unlocked: true },
  { name: 'Kristalgrotten', unlocked: false },
  { name: 'Wolkenbrug', unlocked: false },
  { name: 'Vogelnest-top', unlocked: false },
  { name: 'Sterrenmeer', unlocked: false },
];
// ---- parcours (race) ----
let course = COURSES[0];                     // het parcours dat nu geladen is / wordt
const courseId = () => course?.id || 'fluisterwoud';
// persoonlijk record per parcours + modus (parcours 1 houdt de oude sleutels pb_adult / pb_kids)
const pbKey = id => 'pb_' + (id && id !== 'fluisterwoud' ? id + '_' : '') + (KIDS() ? 'kids' : 'adult');
// opgeslagen record/naam kunnen kapot zijn (tekst, negatief, object): alleen een echt getal > 10 s resp. een nette naam telt
const pbOf = id => { const v = store.get(pbKey(id), 0); return typeof v === 'number' && Number.isFinite(v) && v > 10000 ? v : 0; };
const runName = () => { const v = store.get('runName', ''); return typeof v === 'string' || typeof v === 'number' ? cleanName(v) : ''; };
async function courseStats(id) { return { pb: pbOf(id), top: await scores.top(3, id).catch(() => []) }; }

function enterMenu(showMap) {
  disposeGame();
  if (!menu) {
    try { menu = createMenuScene(renderer, env, { sfx: (n, o) => audio.sfx(n, o) }); }
    catch (e) { console.error('menu', e); menu = fallbackMenu(); }
  }
  view = { scene: menu.scene, camera: menu.camera }; resize();
  $('hud').hidden = true; $('ctl').hidden = true; hideSay();
  audio.setScene('menu'); music.play('menu', { fade: 2.5 });
  if (!title) title = createTitle(ui, { onStart: () => { audio.start(); audio.sfx('click'); title.hide(); mapCard.show(); state = 'map'; } });
  // parcourskaart (courses.js): elk parcours met record + top 3; nieuw parcours = regel in COURSES
  if (!mapCard) mapCard = createCourseMap(ui, { courses: COURSES, getStats: courseStats,
    onPlay: id => { audio.start(); audio.sfx('click'); mapCard.hide(); startLevel(id); },
    onBack: () => { audio.sfx('click'); mapCard.hide(); title.show(); state = 'title'; } });
  if (showMap) { title.hide(); mapCard.show(); state = 'map'; } else { mapCard.hide(); title.show(); state = 'title'; }
  $('fsB').hidden = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  $('ageB').hidden = false;
  if (!MODE && $('load').hidden) $('ageQ').hidden = false;    // eerste keer: leeftijd vragen (na het laadscherm)
}
// leeftijd → modus. Wisselen = alles opnieuw vanaf het titelscherm (rugzak leeg, andere inhoud).
function setMode(m) {
  const next = m === 'kids' ? 'kids' : 'adult', changed = MODE !== next;
  MODE = next; store.set('mode', MODE); $('ageQ').hidden = true;
  if (changed) { for (const k of BAG_KEYS) bag[k] = 0; saveBag(); }
  if (changed && (game || state === 'pause')) { $('pause').hidden = true; enterMenu(false); }
}
$('ageYes').onclick = () => { audio.start(); audio.sfx('click'); setMode('adult'); };
$('ageNo').onclick = () => { audio.start(); audio.sfx('click'); setMode('kids'); };
$('ageB').onclick = () => { audio.sfx('click'); $('ageQ').hidden = false; };
$('noseB').onclick = () => {
  audio.sfx('orb'); noseBase = 1; noseMul = 1; store.set('nose', 1);
  try { game?.player?.ch.setNose?.(1, 1, 1, 0); } catch {}
  $('noseB').textContent = '👃 Neus is weer normaal!'; setTimeout(() => { $('noseB').textContent = '👃 Neus weer klein'; }, 1800);
};
$('agePauseB').onclick = () => { audio.sfx('click'); $('ageQ').hidden = false; };
function fallbackMenu() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1a1248);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100); camera.position.set(0, 2, 6);
  return { scene, camera, update() {}, dispose() {} };
}

// ---------- Spel ----------
let game = null;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

function buildGameScene(villageMod, buildFn) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1a1450, 0.014);
  scene.background = new THREE.Color(0x0c0a2a);
  const camera = new THREE.PerspectiveCamera(fovFor(innerWidth / innerHeight), innerWidth / innerHeight, 0.1, CAM_FAR);
  scene.add(new THREE.HemisphereLight(0x9a8cff, 0x22104a, 1.0));
  scene.add(new THREE.AmbientLight(0x3a2a7a, 0.35));
  const moon = new THREE.DirectionalLight(0xc8c0ff, 1.6);
  moon.position.set(-12, 30, 8); moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  // strak schaduwkader rond Snuf: 28×28 m, licht staat ~33 m weg
  Object.assign(moon.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 10, far: 60 });
  moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);
  // Zacht licht rond Snuf zodat hij altijd goed te zien is
  const heroLight = new THREE.PointLight(0xffd6ff, 6, 9, 1.6);
  scene.add(heroLight);

  let level;
  try { level = (buildFn || buildLevel1)(scene, env); }
  catch (e) { console.error('level', e); level = fallbackLevel(scene); }
  if (!level.killY && level.killY !== 0) level.killY = -15;
  // Zwammendorp (js/village.js) erbij: eigen grond binnen contains(), colliders en praatbare dorpelingen samenvoegen
  let village = null;
  if (typeof villageMod?.buildVillage === 'function') {
    try { village = villageMod.buildVillage(scene, env, { createCharacter, kids: KIDS() }); }
    catch (e) { console.error('village', e); village = null; }
  }
  if (village) {
    const worldGH = level.groundHeight.bind(level);
    level.groundHeight = (x, z) => {
      try { if (village.contains(x, z)) { const h = village.groundHeight(x, z); if (h != null && !Number.isNaN(h)) return h; } } catch {}
      return worldGH(x, z);
    };
    level.colliders = (level.colliders || []).concat(village.colliders || []);
    level.npcs = (level.npcs || []).concat(village.npcs || []);
    level.interiors = village.interiors || [];
    // dorpsgeluiden → bestaande effecten, alleen als Snuf in de buurt is
    const VS = { creak: ['whoosh', { }], thud: ['land', {}], pop: ['orb', {}], grow: ['orb', {}], splash: ['splash', {}], meow: ['talk', { pitch: 2.2 }], clink: ['clink', {}] };
    village.onSound = (name, pos) => {
      const m = VS[name]; if (!m) return;
      const pp = game?.player?.pos; if (pp && pos && pp.distanceTo(pos) > 22) return;
      audio.sfx(m[0], m[1]);
    };
  }
  // Lucht toevoegen als het level er zelf geen heeft
  let sky = null;
  if (!scene.userData.hasSky && !level.sky) { try { sky = env.createSky(scene); } catch (e) { console.warn(e); } }
  const sparkles = level.sparkles || safe(() => env.createSparkles(scene, { max: 500 }));
  const drops = safe(() => env.createWaterDrops(scene, { max: 400 }));
  return { scene, camera, moon, heroLight, level, village, sky, sparkles, drops };
}
function safe(fn) { try { return fn(); } catch (e) { console.warn(e); return null; } }

function fallbackLevel(scene) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 60), new THREE.MeshStandardMaterial({ color: 0x2a1f5a }));
  g.rotation.x = -Math.PI / 2; g.position.z = -150; g.receiveShadow = true; scene.add(g);
  return { name: 'Het Fluisterwoud', introSpot: { position: new THREE.Vector3(), yaw: 0 }, spawn: new THREE.Vector3(0, 0, 0), spawnYaw: Math.PI,
    groundHeight: (x, z) => (Math.abs(x) < 30 && z < 30 && z > -330 ? 0 : null), colliders: [], npcs: [], monsterSpawns: [], orbs: [],
    checkpoints: [], goal: { position: new THREE.Vector3(0, 0, -300), radius: 4 }, streams: [], frogs: [], update() {}, killY: -15 };
}

// ----- Orbs (levensbolletjes) -----
const orbGeo = new THREE.IcosahedronGeometry(0.28, 2);
const orbMat = new THREE.MeshStandardMaterial({ color: 0xff7ad9, emissive: 0xff3cc8, emissiveIntensity: 1.4, roughness: 0.2 });
let glowTex = null, orbGlowMat = null;
// klein wit hartje voor op het bolletje: één samengevoegde geometrie (= 1 draw call per bolletje i.p.v. 3)
const heartGeo = mergeGeometries([
  new THREE.SphereGeometry(0.07, 10, 8).translate(-0.05, 0.03, 0.3),
  new THREE.SphereGeometry(0.07, 10, 8).translate(0.05, 0.03, 0.3),
  new THREE.ConeGeometry(0.1, 0.13, 10).rotateZ(Math.PI).translate(0, -0.05, 0.3),
].map(g => g.toNonIndexed()));
const heartMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const SHARED = new Set([orbGeo, orbMat, heartGeo, heartMat]);   // niet weggooien bij disposeGame
function makeOrb(scene, pos) {
  const g = new THREE.Group(); g.position.copy(pos);
  const core = new THREE.Mesh(orbGeo, orbMat); g.add(core);
  if (!glowTex) { glowTex = safe(() => env.makeGlowTexture('rgba(255,200,240,1)', 'rgba(255,80,200,0)')); if (glowTex) SHARED.add(glowTex); }
  if (glowTex && !orbGlowMat) { orbGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff9ae6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); SHARED.add(orbGlowMat); }
  if (orbGlowMat) { const s = new THREE.Sprite(orbGlowMat); s.scale.setScalar(1.6); g.add(s); }
  g.add(new THREE.Mesh(heartGeo, heartMat));
  scene.add(g);
  return { g, core, base: pos.clone(), taken: false, phase: Math.random() * 6 };
}

// ----- Checkpoints -----
function makeCheckpoint(scene, cp) {
  const g = new THREE.Group(); g.position.copy(cp.position); g.position.x += 2.4;
  const gh = game?.level?.groundHeight?.(g.position.x, g.position.z); if (gh != null && Math.abs(gh - cp.position.y) < 2) g.position.y = gh;
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.3, 7), new THREE.MeshStandardMaterial({ color: 0x3a2f7a, roughness: 0.8, flatShading: true }));
  stone.position.y = 0.65; stone.castShadow = true; g.add(stone);
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x9a8cff, emissive: 0x5a4cff, emissiveIntensity: 0.6 });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), gemMat); gem.position.y = 1.75; g.add(gem);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 14, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x8a7cff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 7.5; g.add(beam);
  scene.add(g);
  return { ...cp, g, gem, gemMat, beam, active: false };
}

// ----- Afstandscullen van NPC's/monsters -----
// Elk personage is ~40 meshes; ver weg (achter de mist of buiten beeld) tekenen we ze niet en slaan we de
// animatie over. Schaduw werpen alleen dichtbij. Hysterese voorkomt knipperen op de grens.
const CULL_FAR = 60, CULL_NEAR = 54, SHADOW_R = 15;   // verder dan 54–60 m: mist verbergt ze toch (was 38–44: zichtbaar ploppen)
function makeActor(root, shadows = true) {
  const meshes = [];
  if (shadows) root.traverse(o => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) meshes.push(o); });   // alleen wat het model zelf al liet schaduwen
  return { root, meshes, near: true, shadow: null };
}
// geeft true terug als het personage actief (dichtbij) is
function cullActor(a, pos, px, pz) {
  const d = Math.hypot(pos.x - px, pos.z - pz);
  if (a.near ? d > CULL_FAR : d < CULL_NEAR) { a.near = !a.near; a.root.visible = a.near; }
  const sh = a.near && d < SHADOW_R;
  if (sh !== a.shadow) { a.shadow = sh; for (const m of a.meshes) m.castShadow = sh; }
  return a.near;
}

// ----- NPC's -----
function makeNpc(scene, data) {
  const ch = createCharacter({ hoodie: data.hoodie, scarf: data.scarf, hair: data.hair, skin: data.skin, scale: data.scale || 0.6, name: data.name });
  ch.root.position.copy(data.position); ch.root.rotation.y = data.yaw || 0;
  scene.add(ch.root);
  const tag = document.createElement('div'); tag.className = 'tag'; tag.innerHTML = '<i>!</i><span></span>';
  tag.querySelector('span').textContent = data.name; $('tags').appendChild(tag);
  return { ...data, ch, tag, talked: false, talking: false, yaw0: data.yaw || 0, actor: makeActor(ch.root) };
}

// ----- Start van het level -----
let starting = false;
async function startLevel(id) {
  if (starting) return;          // dubbel tikken op "Speel" start niet twee keer
  starting = true;
  if (typeof id === 'string') course = courseById(id);   // zonder id: hetzelfde parcours opnieuw
  try { await startLevelInner(); } finally { starting = false; }
}
async function startLevelInner() {
  state = 'laden'; music.stop({ fade: 1.5 }); $('fsB').hidden = true; $('ageB').hidden = true; $('ageQ').hidden = true;
  $('sniffB').innerHTML = TX().sniffBtn; $('takeB').innerHTML = TX().takeBtn; $('shopH').textContent = TX().dealer; updateBagBtn();
  try { title?.hide(); mapCard?.hide(); } catch {}
  const lvlT0 = performance.now(); $('load').classList.remove('out');
  $('load').hidden = false; progress(0.2, course.name + ' opbouwen…');
  applyCourseTexts(course); $('restartB').hidden = $('winAgainB').hidden = !course.race;
  // dorp-module is optioneel: ontbreekt hij of gaat er iets mis, dan speelt het level gewoon zonder dorp
  const villageMod = course.village ? await import('./village.js').catch(e => { console.warn('village.js niet geladen', e); return null; }) : null;
  const thMod = villageMod ? await import('./treehouse.js').then(async m => { await m.ready; return m; }).catch(e => { console.warn('treehouse.js niet geladen', e); return null; }) : null;   // Feeënboomhuis
  const birdMod = villageMod ? await import('./birds.js').then(async m => { await m.loadBirds(); return m; }).catch(e => { console.warn('birds.js niet geladen', e); return null; }) : null;   // reuzenvogels + Vogelweide
  const buildFn = course.id === 'fluisterwoud' ? null : await course.load().catch(e => { console.error('parcours niet geladen', e); return null; });
  disposeGame();
  const g = buildGameScene(villageMod, buildFn);
  g.course = course;
  game = g;
  if (g.village && birdMod?.buildBirds) safe(() => mountBirds(g, birdMod));
  if (g.village && thMod?.buildTreehouse) safe(() => mountTreehouse(g, thMod));
  progress(0.7, 'Wezentjes wakker maken…');
  await new Promise(r => setTimeout(r, 30));
  view = { scene: g.scene, camera: g.camera }; resize();
  // menu opruimen
  if (menu) { try { menu.dispose(); } catch {} menu = null; }

  const L = g.level;
  g.player = createPlayer(g.scene, L);
  g.orbs = (L.orbs || []).map(o => makeOrb(g.scene, o.position.clone().add(new THREE.Vector3(0, 0.9, 0))));
  g.checkpoints = (L.checkpoints || []).map(cp => makeCheckpoint(g.scene, cp));
  g.camIndex = safe(() => buildCamIndex(g.scene, L));
  g.npcs = []; g.monsters = [];
  g.stats = { t: 0, orbs: 0, ko: 0 };
  g.pills = {}; g.extra = []; g.trip = 0; g.high = 0; g.down = 0; g.kater = 0; g.munch = 0; g.katerDebt = 0; g.debtK = 0;
  g.shake = 0;
  await loadLinger(lvlT0, 5);
  progress(1, 'Klaar!');
  await new Promise(r => setTimeout(r, 300));
  await fadeLoad();

  fadeFlash('#05031a', 900);
  if (game !== g) return;

  // ---- Spelen ----
  g.npcs = (L.npcs || []).map(n => safe(() => makeNpc(g.scene, n))).filter(Boolean);
  safe(() => setupSniff(g));
  safe(() => setupDealer(g));
  safe(() => setupBlowhoek(g));
  safe(() => setupBar(g));
  if (g.th) safe(() => g.th.setup(treehouseApi(g)));
  if (g.birds) safe(() => g.birds.setup({ g, cam, sfx: (n, o) => audio.sfx(n, o) }));
  safe(() => setupRun(g));
  if (g.village) safe(() => setupBoard(g));
  // monsters.js laat zelf alleen het hoofdmesh schaduw werpen; wij cullen ze wel strenger (40 m i.p.v. 72 m)
  g.monsters = (L.monsterSpawns || []).map(m => safe(() => {
    const mo = createMonster(g.scene, m.type, m.position.clone(), m.patrol);
    if (mo.root) mo.actor = makeActor(mo.root, false);
    return mo;
  })).filter(Boolean);
  g.player.ch.root.visible = true;
  setupProgress(L, g.checkpoints);
  input.talk = input.jump = false; endAllPointers();
  respawn(true);
  snapCamera();
  state = 'play';
  audio.setScene('level');
  $('hud').hidden = false; $('ctl').hidden = false;
  updateHud();
  if (!L.race) toast(course.name);
  qWarm = 3;
  const h1 = setTimeout(() => game === g && !L.race && hint(isTouch ? 'Linkerduim: lopen · rechts slepen: camera draaien' : 'WASD/pijltjes: lopen · muis slepen: camera · spatie: springen', 5000), 1500);
  const h2 = setTimeout(() => game === g && !L.race && hint('Tik in de lucht nóg een keer op SPRING voor een salto! Salto’s verslaan monsters.', 5000), 7500);
  g.timers = [h1, h2];
}

// Alles van het level opruimen (geometrie, materialen, texturen, DOM-labels), zodat terug naar de kaart
// en opnieuw starten geen geheugen lekt.
function disposeGame() {
  audio.setTavern?.(0);
  try { music.setZoneGain(1); music.setIntensity(0); raceCountdown(null); } catch {}   // kroeg-volume / race-opbouw / aftel-cijfer niet meenemen naar het menu
  safe(() => legend.disposeLegend());
  document.body.classList.remove('running'); $('boardP').hidden = true; $('nameP').hidden = true; $('boardB').hidden = true; $('winRun').hidden = true;
  { const el = $('schijf'); clearTimeout(el._t); el.classList.remove('on'); }   // SCHIJF VAN 5-banner bleef anders nog 3 s over het menu staan
  post.amt = 0; fxFilter = ''; fxChip = ''; fxAudio = ''; recentUses.length = 0;
  if (game?.self) endSelf(game, false);
  $('bag').hidden = true;
  stopTripVisuals();
  stopHighVisuals();
  $('c').style.filter = ''; $('shop').hidden = true;
  if (!game) return;
  const g = game; game = null;
  for (const t of g.timers || []) clearTimeout(t);
  monsterCtx.sparkles = null; monsterCtx.lastMonster = null;
  $('tags').innerHTML = '';
  clearToasts(); clearHint(); hideSay();
  $('talkB').hidden = true; endAllPointers();
  for (const m of g.monsters || []) try { m.dispose?.(); } catch {}
  for (const n of g.npcs || []) try { n.ch.dispose?.(); } catch {}
  try { g.player?.ch.dispose?.(); } catch {}
  try { g.level?.dispose?.(); } catch {}
  const mats = new Set(), texs = new Set(), geos = new Set();
  const collect = o => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
  };
  // het dorp haalt zijn hele groep uit de scène (scene.remove(root)) en ruimt zelf maar een deel op: de deeltjes (vuurvliegjes e.d.)
  // eerst hier verzamelen, anders lekt er bij elke level-start een geometrie + shader
  try { g.village?.root?.traverse(o => { if (o.isPoints) collect(o); }); } catch {}
  try { g.village?.dispose?.(); } catch {}
  try { g.th?.dispose?.(); } catch {}
  try { g.birds?.dispose?.(); } catch {} $('voerB').hidden = $('aaiB').hidden = true;
  g.scene.traverse(collect);
  for (const m of mats) {
    for (const k in m) { const v = m[k]; if (v && v.isTexture) texs.add(v); }
    if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (v && v.isTexture) texs.add(v); }
  }
  if (g.scene.background?.isTexture) texs.add(g.scene.background);
  for (const s of [geos, mats, texs]) for (const x of s) if (!SHARED.has(x)) try { x.dispose(); } catch {}
  g.moon.shadow.map?.dispose(); g.moon.shadow.map = null;
  g.scene.clear();
  renderer.renderLists.dispose();
}

// ---------- Speler ----------
const P = { radius: 0.35, height: 1.1, speed: 6.2, accelG: 42, accelA: 16, gravity: 24, jumpV: 8.8, flipV: 8.0, stepUp: 0.45 };
function createPlayer(scene, L) {
  const ch = createCharacter({ name: 'Snuf' });
  scene.add(ch.root); wrapNose(ch);
  return {
    ch, pos: L.spawn.clone(), prevY: L.spawn.y, vel: new THREE.Vector3(), yaw: L.spawnYaw ?? Math.PI,
    grounded: false, groundRef: null, coyote: 0, jumpBuf: 0, jumps: 0, flip: -1,
    hearts: 3, maxHearts: 5, inv: 0, hurt: 0, checkpoint: L.spawn.clone(), checkpointYaw: L.spawnYaw ?? Math.PI, cpIndex: -1,
    stepT: 0, alive: true, talkingTo: null, knock: 0, fwd: 0, inWater: false,
  };
}
function respawn(full) {
  const p = game.player;
  p.pos.copy(p.checkpoint); p.pos.y += 0.5; p.vel.set(0, 0, 0); p.yaw = p.checkpointYaw; p.flip = -1;
  p.grounded = false; p.groundRef = null; p.inv = 1.5; p.alive = true; p.knock = 0; p.jumps = 0; p.jumpBuf = 0; p.portalCd = 1; p.portalLock = true;
  if (full) p.hearts = Math.max(p.hearts, 3);
  if (p.talkingTo) { p.talkingTo.talking = false; p.talkingTo = null; hideSay(); }
  snapCamera();
}

// ---------- Invoer ----------
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const input = { x: 0, z: 0, jump: false, jumpHeld: false, talk: false, sniff: false, take: false };
const keys = {};
addEventListener('keydown', e => {
  if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'Enter') { input.talk = true; input.sniff = true; }
  if (e.code === 'Escape' && (state === 'play' || state === 'pause')) togglePause();
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });

// Zwevende joystick (linkerhelft): dode zone, zachte responscurve, en de voet schuift mee als de duim
// verder gaat dan de rand — zo kun je meteen de andere kant op zonder eerst terug te schuiven.
const stick = $('stick'), knob = $('knob');
const STICK_R = 52, DEAD = 0.14;
let stickId = null, camId = null, sx = 0, sy = 0, lx = 0, ly = 0;
let tapId = null, tapX = 0, tapY = 0, tapT = 0;
canvas.addEventListener('pointerdown', e => {
  if (state !== 'play') return;
  if (game?.player?.talkingTo) { tapId = e.pointerId; tapX = e.clientX; tapY = e.clientY; tapT = performance.now(); }
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && stickId === null) {
    stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
    stick.style.display = 'block'; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; knob.style.transform = '';
  } else if (camId === null) { camId = e.pointerId; lx = e.clientX; ly = e.clientY; cam.dragT = 0; }
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - sx, dy = e.clientY - sy; let l = Math.hypot(dx, dy);
    if (l > STICK_R) { // voet volgt de duim
      const k = (l - STICK_R) / l; sx += dx * k; sy += dy * k; dx = e.clientX - sx; dy = e.clientY - sy; l = STICK_R;
      stick.style.left = sx + 'px'; stick.style.top = sy + 'px';
    }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const n = l / STICK_R, m = n < DEAD ? 0 : Math.pow((n - DEAD) / (1 - DEAD), 1.25);
    input.x = l > 0 ? dx / l * m : 0; input.z = l > 0 ? dy / l * m : 0;
  } else if (e.pointerId === camId) {
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    // gevoeligheid t.o.v. schermgrootte: een halve schermbreedte slepen ≈ 150° draaien
    const s = 5.2 / Math.max(500, innerWidth);
    cam.yaw -= dx * s; cam.pitch = clamp(cam.pitch + dy * s * 0.75, 0.02, 1.15); cam.dragT = 0;
  }
});
function endPtr(e) {
  if (e.pointerId === stickId) { stickId = null; input.x = input.z = 0; stick.style.display = 'none'; knob.style.transform = ''; }
  if (e.pointerId === camId) camId = null;
  // korte tik op het beeld tijdens een gesprek = verder
  if (e.pointerId === tapId) {
    tapId = null;
    if (e.type === 'pointerup' && performance.now() - tapT < 350 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 14 && game?.player?.talkingTo) input.talk = true;
  }
}
function endAllPointers() { stickId = camId = tapId = null; input.x = input.z = 0; stick.style.display = 'none'; knob.style.transform = ''; }
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('lostpointercapture', endPtr);
canvas.addEventListener('wheel', e => { cam.dist = clamp(cam.dist + e.deltaY * 0.004, 3, 10); }, { passive: true });
const jumpB = $('jumpB');
jumpB.addEventListener('pointerdown', e => { e.preventDefault(); input.jump = true; jumpB.classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) jumpB.addEventListener(ev, () => jumpB.classList.remove('on'));
$('talkB').addEventListener('pointerdown', e => { e.preventDefault(); input.talk = true; });
$('sniffB').addEventListener('pointerdown', e => { e.preventDefault(); input.sniff = true; });
$('takeB').addEventListener('pointerdown', e => { e.preventDefault(); input.take = true; });
$('say').addEventListener('pointerdown', () => { input.talk = true; });

// ---------- Camera ----------
// Opbouw: een "focus"-punt volgt Snuf (gedempt; verticaal rustig tijdens sprongen), de camera staat op
// yaw/pitch/afstand daarvan. Draaien met de vinger werkt direct (geen vertraging), alleen de focus is gedempt.
// Botsing: lijn focus→camera tegen terrein (groundHeight) en grote colliders; de camera schuift dan snel naar
// binnen en daarna rustig weer naar buiten.
const CAM_PITCH0 = 0.34;
const cam = { yaw: 0, pitch: CAM_PITCH0, dist: 5.4, dragT: 9, pos: new THREE.Vector3(), look: new THREE.Vector3(),
  curDist: 5.4, focusY: 0, ahead: new THREE.Vector3(), lastHit: 0 };
function snapCamera() {
  const p = game.player;
  cam.yaw = p.yaw + Math.PI; cam.pitch = CAM_PITCH0; cam.dragT = 9;
  cam.focusY = p.pos.y; cam.ahead.set(0, 0, 0); cam.curDist = cam.dist;
  placeCamera(1, true);
}
// Hoe ver mag de camera van o (richting d, eenheidsvector) staan voordat er iets tussen zit?
const _cc = new THREE.Vector3();
function camClearance(o, d, maxD) {
  const L = game.level; let t = maxD;
  // 1) terrein: bemonster de lijn, verfijn met bisectie
  const N = 12; let prev = 0;
  for (let i = 1; i <= N; i++) {
    const s = maxD * i / N;
    const gh = L.groundHeight(o.x + d.x * s, o.z + d.z * s);
    if (gh != null && o.y + d.y * s < gh + 0.35) {
      let a = prev, b = s;
      for (let k = 0; k < 4; k++) { const m = (a + b) / 2, h = L.groundHeight(o.x + d.x * m, o.z + d.z * m); if (h != null && o.y + d.y * m < h + 0.35) b = m; else a = m; }
      t = a; break;
    }
    prev = s;
  }
  // 2) colliders (dozen en cilinders), iets opgeblazen zodat het near-plane er niet in snijdt
  const pad = 0.25, ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9);
  const ex = o.x + d.x * maxD, ez = o.z + d.z * maxD;
  for (const c of collidersNear(L, Math.min(o.x, ex) - 1, Math.min(o.z, ez) - 1, Math.max(o.x, ex) + 1, Math.max(o.z, ez) + 1)) {
    if (c.type === 'box') {
      if (c.max.y - c.min.y < 0.9 && c.max.y < o.y - 0.6) continue;            // lage dingen onder de lijn
      let t0 = ((d.x >= 0 ? c.min.x - pad : c.max.x + pad) - o.x) * ix, t1 = ((d.x >= 0 ? c.max.x + pad : c.min.x - pad) - o.x) * ix;
      const ty0 = ((d.y >= 0 ? c.min.y - pad : c.max.y + pad) - o.y) * iy, ty1 = ((d.y >= 0 ? c.max.y + pad : c.min.y - pad) - o.y) * iy;
      if (ty0 > t0) t0 = ty0; if (ty1 < t1) t1 = ty1;
      const tz0 = ((d.z >= 0 ? c.min.z - pad : c.max.z + pad) - o.z) * iz, tz1 = ((d.z >= 0 ? c.max.z + pad : c.min.z - pad) - o.z) * iz;
      if (tz0 > t0) t0 = tz0; if (tz1 < t1) t1 = tz1;
      if (t0 <= t1 && t0 > 0 && t0 < t) t = t0;                                 // t0 <= 0: focus zit erin → negeren
    } else if (c.type === 'cyl') {
      const r = c.r + pad, fx = o.x - c.x, fz = o.z - c.z;
      const a = d.x * d.x + d.z * d.z; if (a < 1e-6) continue;
      const b = fx * d.x + fz * d.z, cc = fx * fx + fz * fz - r * r;
      if (cc < 0) continue;                                                     // focus binnen de cilinder
      const disc = b * b - a * cc; if (disc < 0) continue;
      const th = (-b - Math.sqrt(disc)) / a;
      if (th <= 0 || th >= t) continue;
      const y = o.y + d.y * th;
      if (y > c.y0 - pad && y < c.y1 + pad) t = th;
      else if (d.y < 0 && y > c.y1 + pad) { const tt = (c.y1 + pad - o.y) / d.y; _cc.set(o.x + d.x * tt - c.x, 0, o.z + d.z * tt - c.z); if (tt > 0 && tt < t && _cc.x * _cc.x + _cc.z * _cc.z < r * r) t = tt; }
    }
  }
  return t;
}
// ---- Camera-botsing tegen de echte (samengevoegde) wereldmeshes ----
// groundHeight + colliders dekken niet alles (klifwanden, grote rotsen, boomwortels). Bij de start van het
// level stoppen we de driehoeken van grote, vaste meshes in de buurt van het pad in een 2D-raster (cellen van
// 3 m). Per frame testen we alleen de driehoeken in de cellen waar de cameralijn doorheen gaat.
const CELL = 3;
function buildCamIndex(scene, L) {
  const t0 = performance.now();
  const vil = game?.village;
  const near = (x, z) => {
    try { if (vil?.contains(x, z)) return true; } catch {}
    const px = L.debug?.pathX, hw = L.debug?.halfW;
    if (typeof px !== 'function') return true;
    try { return Math.abs(x - px(z)) < (typeof hw === 'function' ? hw(z) : 4) + 9; } catch { return true; }
  };
  const tris = [];                       // platte lijst: 9 floats per driehoek
  const cells = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.noCam) return;
    const m = o.material; if (!m || Array.isArray(m) || m.transparent || m.depthWrite === false || m.wireframe) return;
    const g = o.geometry, pos = g?.attributes?.position; if (!pos || pos.itemSize !== 3) return;
    const n = (g.index ? g.index.count : pos.count) / 3;
    if (n < 150) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const s = g.boundingBox.getSize(a); if (Math.max(s.x, s.y, s.z) < 6) return;
    meshes.push(o);
  });
  let id = 0;
  for (const o of meshes) {
    const g = o.geometry, pos = g.attributes.position, idx = g.index, mw = o.matrixWorld, n = (idx ? idx.count : pos.count) / 3;
    for (let i = 0; i < n; i++) {
      const i0 = idx ? idx.getX(i * 3) : i * 3, i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1, i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw); b.fromBufferAttribute(pos, i1).applyMatrix4(mw); c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
      if (!near(cx, cz)) continue;
      const x0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL);
      const z0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 64) continue;   // reuzendriehoek (bv. lucht) overslaan
      tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const k = gx * 100003 + gz; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(id);
      }
      id++;
    }
  }
  const idx = { tris: new Float32Array(tris), cells, stamp: new Uint32Array(id), frame: 1 };
  if (TESTMODE) console.log('camIndex', meshes.length, 'meshes,', id, 'driehoeken,', cells.size, 'cellen,', Math.round(performance.now() - t0), 'ms');
  return idx;
}
// afstand langs (o + d*t) tot de eerste driehoek, of maxD
function camIndexHit(ci, o, d, maxD) {
  if (!ci) return maxD;
  const T = ci.tris, st = ci.stamp, fr = ++ci.frame; let best = maxD;
  const steps = Math.ceil(maxD / (CELL * 0.5)) + 1;
  for (let s = 0; s <= steps; s++) {
    const t = Math.min(maxD, s * CELL * 0.5);
    const gx = Math.floor((o.x + d.x * t) / CELL), gz = Math.floor((o.z + d.z * t) / CELL);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      if (ox && oz) continue;      // kruisje i.p.v. 3×3 is genoeg (stapgrootte = halve cel)
      const l = ci.cells.get((gx + ox) * 100003 + gz + oz); if (!l) continue;
      for (let j = 0; j < l.length; j++) {
        const i = l[j]; if (st[i] === fr) continue; st[i] = fr;
        // Möller–Trumbore
        const k = i * 9;
        const e1x = T[k + 3] - T[k], e1y = T[k + 4] - T[k + 1], e1z = T[k + 5] - T[k + 2];
        const e2x = T[k + 6] - T[k], e2y = T[k + 7] - T[k + 1], e2z = T[k + 8] - T[k + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz; if (det > -1e-7 && det < 1e-7) continue;
        const inv = 1 / det, tx = o.x - T[k], ty = o.y - T[k + 1], tz = o.z - T[k + 2];
        const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (d.x * qx + d.y * qy + d.z * qz) * inv; if (v < 0 || u + v > 1) continue;
        const th = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (th > 0.3 && th < best) best = th;
      }
    }
  }
  return best;
}

// in welk huisje (interieur-AABB van het dorp) staat Snuf?
function interiorAt(pos) {
  const list = game.level.interiors; if (!list || !list.length) return null;
  for (const r of list) if (pos.x > r.min.x && pos.x < r.max.x && pos.z > r.min.z && pos.z < r.max.z && pos.y < r.max.y && pos.y > r.min.y - 0.5) return r;
  return null;
}
const _dir = new THREE.Vector3();
function placeCamera(dt, snap) {
  const p = game.player, c = game.camera;
  const sn = game.sniff;
  if (sn && sn.anim >= 0 && sn.stand) { sniffCamera(dt); return; }
  if (game.blow && game.blow.anim >= 0 && game.blow.stand) { blowCamera(dt, tAll); return; }
  if (game.self && game.self.anim >= 0 && game.self.cam) { selfCamera(dt, tAll); return; }
  // focus-hoogte: op de grond volgen, in de lucht pas als Snuf boven/onder een band komt (rustig bij springen)
  const want = p.grounded || p.talkingTo || state !== 'play' ? p.pos.y : clamp(cam.focusY, p.pos.y - 1.5, p.pos.y);
  cam.focusY = snap ? p.pos.y : damp(cam.focusY, want, p.grounded ? 7 : 5, dt);
  if (cam.focusY < p.pos.y - 2) cam.focusY = p.pos.y - 2;            // nooit te ver achterblijven (springbloemen)
  // een stukje vooruit kijken in de looprichting
  const ax = clamp(p.vel.x * 0.22, -1.4, 1.4), az = clamp(p.vel.z * 0.22, -1.4, 1.4);
  if (snap) cam.ahead.set(0, 0, 0); else { cam.ahead.x = damp(cam.ahead.x, p.talkingTo ? 0 : ax, 2.5, dt); cam.ahead.z = damp(cam.ahead.z, p.talkingTo ? 0 : az, 2.5, dt); }
  const target = tmpV.set(p.pos.x + cam.ahead.x, cam.focusY + 1.05, p.pos.z + cam.ahead.z);
  let d = cam.dist;
  if (p.talkingTo) {
    // over de schouder: kijk naar het midden tussen Snuf en de spreker, vanaf de zijkant
    const n = p.talkingTo.ch.root.position;
    target.set((p.pos.x + n.x) / 2, p.pos.y + 1.0, (p.pos.z + n.z) / 2);
    const side = Math.atan2(n.x - p.pos.x, n.z - p.pos.z) + Math.PI / 2 + 0.35;
    cam.yaw += angDiff(cam.yaw, side) * Math.min(1, dt * 3); cam.pitch = damp(cam.pitch, 0.2, 3, dt);
    d = 4.2;
  }
  // binnen in een huisje: camera dichterbij en binnen de muren houden
  const room = interiorAt(p.pos);
  if (room) d = Math.min(d, 3.0);
  if (snap) cam.look.copy(target); else cam.look.lerp(target, 1 - Math.exp(-dt * 12));
  const cp = Math.cos(cam.pitch);
  _dir.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  // botsing: snel naar binnen, rustig naar buiten
  const free = Math.max(1.1, Math.min(camClearance(cam.look, _dir, d), camIndexHit(game.camIndex, cam.look, _dir, d)) - 0.25);
  if (snap || free < cam.curDist) cam.curDist = snap ? free : damp(cam.curDist, free, 22, dt);
  else cam.curDist = damp(cam.curDist, free, 2.2, dt);
  cam.pos.copy(cam.look).addScaledVector(_dir, cam.curDist);
  if (room) {
    cam.pos.x = clamp(cam.pos.x, room.min.x + 0.35, room.max.x - 0.35);
    cam.pos.z = clamp(cam.pos.z, room.min.z + 0.35, room.max.z - 0.35);
    cam.pos.y = Math.min(cam.pos.y, room.max.y - 0.3);
  }
  // laatste vangnet: nooit onder de grond
  const gh = game.level.groundHeight(cam.pos.x, cam.pos.z);
  if (gh != null && cam.pos.y < gh + 0.5) cam.pos.y = gh + 0.5;
  c.position.copy(cam.pos);
  if (game.shake > 0) { c.position.x += (Math.random() - 0.5) * game.shake; c.position.y += (Math.random() - 0.5) * game.shake; }
  c.lookAt(cam.look);
}

// ---------- Botsingen ----------
// Ruimtelijk raster (4 m cellen over XZ) van alle vaste colliders, één keer opgebouwd na het laden.
// Bewegende platforms (collider met .vel) staan in een aparte lijst die altijd meedoet. Resultaten worden in
// de oorspronkelijke volgorde teruggegeven, zodat het gedrag precies gelijk is aan "alles aflopen".
const GCELL = 4;
function buildColliderGrid(list) {
  const cells = new Map(), dyn = [], big = [];
  list.forEach((c, i) => {
    c._i = i; c._q = 0;
    if (c.vel || c.tag === 'villager') { dyn.push(c); return; }   // bewegend: altijd meenemen
    let x0, x1, z0, z1;
    if (c.type === 'box') { x0 = c.min.x; x1 = c.max.x; z0 = c.min.z; z1 = c.max.z; }
    else if (c.type === 'cyl') { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
    else { big.push(c); return; }
    const gx0 = Math.floor((x0 - 1) / GCELL), gx1 = Math.floor((x1 + 1) / GCELL), gz0 = Math.floor((z0 - 1) / GCELL), gz1 = Math.floor((z1 + 1) / GCELL);
    if ((gx1 - gx0 + 1) * (gz1 - gz0 + 1) > 400) { big.push(c); return; }
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const k = gx * 73856 + gz; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(c);
    }
  });
  return { cells, dyn, big, q: 0, out: [], n: list.length };
}
const _byIndex = (a, b) => a._i - b._i;
// alle colliders waarvan de cel (x0..x1, z0..z1) raakt; gedeelde uitvoer-array (niet bewaren!)
function collidersNear(L, x0, z0, x1, z1) {
  let G = L._grid;
  const list = L.colliders || [];
  if (!G || G.n !== list.length) G = L._grid = buildColliderGrid(list);   // lijst veranderd → opnieuw
  const out = G.out; out.length = 0; const q = ++G.q;
  const gx0 = Math.floor(x0 / GCELL), gx1 = Math.floor(x1 / GCELL), gz0 = Math.floor(z0 / GCELL), gz1 = Math.floor(z1 / GCELL);
  for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
    const l = G.cells.get(gx * 73856 + gz); if (!l) continue;
    for (let i = 0; i < l.length; i++) { const c = l[i]; if (c._q !== q) { c._q = q; out.push(c); } }
  }
  for (const c of G.big) out.push(c);
  for (const c of G.dyn) out.push(c);
  if (out.length > 1) out.sort(_byIndex);
  return out;
}

function groundAt(L, x, z, feetY, r) {
  let best = null, ref = null;
  const h = L.groundHeight(x, z);
  if (h != null && h <= feetY + P.stepUp) { best = h; }
  for (const c of collidersNear(L, x - r, z - r, x + r, z + r)) {
    if (c.type === 'box') {
      if (x > c.min.x - r * 0.5 && x < c.max.x + r * 0.5 && z > c.min.z - r * 0.5 && z < c.max.z + r * 0.5) {
        const top = c.max.y;
        if (top <= feetY + P.stepUp && (best === null || top > best)) { best = top; ref = c; }
      }
    } else if (c.type === 'cyl') {
      if (Math.hypot(x - c.x, z - c.z) < c.r + r * 0.3) {
        const top = c.y1;
        if (top <= feetY + P.stepUp && (best === null || top > best)) { best = top; ref = c; }
      }
    }
  }
  return { y: best, ref };
}
const _cand = [];
function pushOut(L, p) {
  const r = P.radius, feet = p.pos.y, head = p.pos.y + P.height;
  // kopie van de lijst: pushOut verschuift p.pos tijdens de lus (zelfde kandidaten als de volledige lus binnen 1 m)
  const near = collidersNear(L, p.pos.x - r - 1, p.pos.z - r - 1, p.pos.x + r + 1, p.pos.z + r + 1);
  const cand = _cand; cand.length = 0; for (const c of near) cand.push(c);
  for (const c of cand) {
    if (c.type === 'box') {
      if (feet >= c.max.y - P.stepUp * 0.6 || head <= c.min.y) continue;
      const cx = clamp(p.pos.x, c.min.x, c.max.x), cz = clamp(p.pos.z, c.min.z, c.max.z);
      let dx = p.pos.x - cx, dz = p.pos.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.pos.x += dx * k; p.pos.z += dz * k; }
      else { // midden in de doos: kortste weg naar buiten
        const opts = [[c.min.x - r - p.pos.x, 0], [c.max.x + r - p.pos.x, 0], [0, c.min.z - r - p.pos.z], [0, c.max.z + r - p.pos.z]];
        opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1])); p.pos.x += opts[0][0]; p.pos.z += opts[0][1];
      }
    } else if (c.type === 'cyl') {
      if (feet >= c.y1 - P.stepUp * 0.6 || head <= c.y0) continue;
      const dx = p.pos.x - c.x, dz = p.pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-6) { p.pos.x = c.x + dx / d * m; p.pos.z = c.z + dz / d * m; }
    }
  }
}
function ceiling(L, p) {
  if (p.vel.y <= 0) return;
  const head = p.pos.y + P.height;
  for (const c of collidersNear(L, p.pos.x, p.pos.z, p.pos.x, p.pos.z)) {
    if (c.type !== 'box') continue;
    if (p.pos.x > c.min.x && p.pos.x < c.max.x && p.pos.z > c.min.z && p.pos.z < c.max.z && head > c.min.y && p.prevY + P.height <= c.min.y + 0.05) {
      p.pos.y = c.min.y - P.height; p.vel.y = 0;
    }
  }
}

// ---------- Speler-update ----------
// parcours-hook (bv. Hemeltoren: windzuilen, turbo via p.speedMul, sporenballen, valgrens)
const hookApi = { sfx: (n, o) => audio.sfx(n, o), get sparkles() { return game?.sparkles; } };
function updatePlayer(dt) {
  const g = game, p = g.player, L = g.level;
  const talking = (g.sniff && g.sniff.anim >= 0) || (g.blow && g.blow.anim >= 0) || (g.self && g.self.anim >= 0) || !!p.talkingTo || !!g.lgBusy || !!g.th?.busy || !!g.birds?.busy;
  // invoer → wereldrichting t.o.v. camera
  let ix = input.x + ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
  let iz = input.z + ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - ((keys.KeyW || keys.ArrowUp) ? 1 : 0);
  if (keys.KeyQ) cam.yaw += dt * 2;
  let il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; il = 1; }
  if (talking || !p.alive || state !== 'play' || g.run?.cd > 0) { ix = iz = 0; il = 0; }
  // hoeveel "vooruit" de stick staat (voor de meedraaiende camera; zijwaarts/achteruit = niet meedraaien)
  p.fwd = il > 0.2 ? clamp(-iz / il, 0, 1) * il : 0;
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  const mx = rx * ix + fx * -iz, mz = rz * ix + fz * -iz;
  const sp = P.speed * (p.inWater ? 0.8 : 1) * effSpeed(g) * (p.speedMul || 1);
  const acc = p.grounded ? P.accelG : P.accelA;
  const k = 1 - Math.exp(-acc * dt / 6);
  if (p.knock > 0) p.knock -= dt;
  else { p.vel.x = lerp(p.vel.x, mx * sp, k); p.vel.z = lerp(p.vel.z, mz * sp, k); }
  if (il > 0.15) p.yaw += angDiff(p.yaw, Math.atan2(mx, mz)) * Math.min(1, dt * 14);

  // springen: coyote-tijd + buffer; tweede sprong = salto
  p.coyote = p.grounded ? 0.12 : p.coyote - dt;
  if (input.jump && !talking && state === 'play' && !(g.run?.cd > 0)) p.jumpBuf = 0.15;
  input.jump = false;
  p.jumpBuf -= dt;
  if (p.jumpBuf > 0) {
    if (p.coyote > 0) { p.vel.y = P.jumpV * effJump(g); p.grounded = false; p.coyote = 0; p.jumps = 1; p.jumpBuf = 0; audio.sfx('jump'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.1, p.pos.z), 8, [0xffd84a, 0xffffff]); }
    else if (p.jumps < 2 + doseCount(g, 'pill', 'absint') && (p.flip < 0 || p.jumps >= 2)) { p.vel.y = P.flipV; p.jumps++; p.flip = 0; p.jumpBuf = 0; audio.sfx('flip'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z), 22, [0xc9a8ff, 0xff6ad5, 0x5fd8ff]); }
  }
  if (p.flip >= 0) { p.flip += dt / 0.55; if (p.flip >= 1) p.flip = -1; if (Math.random() < 0.6) g.sparkles?.trail?.(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z)); }

  // meebewegen met bewegend platform
  if (p.grounded && p.groundRef?.vel) { const cd = dt * (g.carryK ?? 1); p.pos.x += p.groundRef.vel.x * cd; p.pos.z += p.groundRef.vel.z * cd; p.pos.y += Math.max(0, p.groundRef.vel.y * cd); }

  if (L.playerHook) try { L.playerHook(p, dt, hookApi); } catch (e) { console.warn('playerHook', e); }
  // zwaartekracht (sneller vallen voelt strakker)
  const grav = P.gravity * (p.vel.y < 0 ? 1.25 : 1) * effGrav(g);
  p.vel.y -= grav * dt; if (p.vel.y < -30) p.vel.y = -30;
  p.prevY = p.pos.y;
  const wasGrounded = p.grounded;

  // horizontaal + botsingen
  p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
  pushOut(L, p);
  // verticaal
  p.pos.y += p.vel.y * dt;
  ceiling(L, p);
  const gr = groundAt(L, p.pos.x, p.pos.z, Math.max(p.prevY, p.pos.y), P.radius);
  p.grounded = false;
  if (gr.y !== null) {
    const snapDown = wasGrounded && p.vel.y <= 0 && p.pos.y - gr.y < 0.55;
    if ((p.vel.y <= 0 && p.pos.y <= gr.y + 0.02) || snapDown) {
      p.pos.y = gr.y;
      if (gr.ref?.bounce) {
        p.vel.y = gr.ref.bounce; p.jumps = 1; audio.sfx('bounce');
        g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.2, p.pos.z), 26, [0xff6ad5, 0xffd84a, 0x5fd8ff]);
      } else {
        if (!wasGrounded && p.prevY - p.pos.y > 0.05) { audio.sfx('land'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.05, p.pos.z), 6, [0xc9a8ff]); }
        p.vel.y = 0; p.grounded = true; p.groundRef = gr.ref; p.jumps = 0; p.flip = -1;
      }
    }
  }
  // water: stroming, spetters, geluid
  p.inWater = false; let wd = 1e9;
  for (const s of L.streams || []) {
    try {
      const d = s.distanceTo(p.pos); if (d < wd) wd = d;
      if (s.isInside(p.pos) && p.pos.y < (L.groundHeight(p.pos.x, p.pos.z) ?? -99) + 0.4) {
        p.inWater = true; const f = s.flowDir(p.pos);
        // stroming duwt zachtjes mee, maar nooit over een rand (bv. waterval in de kloof)
        const nx = p.pos.x + f.x * 1.1 * dt, nz = p.pos.z + f.z * 1.1 * dt;
        const ah = L.groundHeight(nx + f.x * 0.6, nz + f.z * 0.6);
        if (ah != null && ah > p.pos.y - 0.4) { p.pos.x = nx; p.pos.z = nz; }
      }
    } catch {}
  }
  audio.setWater(clamp(1 - wd / 28, 0, 1));
  // waterval: luider hoe dichterbij (3D-afstand tot de val)
  let fd = 1e9;
  for (const s of L.streams || []) for (const f of s.waterfalls || []) {
    const mx = (f.top.x + f.bottom.x) / 2, my = (f.top.y + f.bottom.y) / 2, mz = (f.top.z + f.bottom.z) / 2;
    const d = Math.hypot(p.pos.x - mx, (p.pos.y - my) * 0.5, p.pos.z - mz); if (d < fd) fd = d;
  }
  audio.setWaterfall?.(clamp(1 - fd / 30, 0, 1));
  const hs = Math.hypot(p.vel.x, p.vel.z);
  if (p.grounded && hs > 1) {
    p.stepT -= dt * hs;
    if (p.stepT <= 0) {
      p.stepT = 2.2;
      if (p.inWater) { audio.sfx('splash'); g.drops?.splash?.(tmpV.set(p.pos.x, p.pos.y + 0.05, p.pos.z), 10, 0.8); }
      else audio.sfx('step');
    }
  }
  if (!wasGrounded && p.grounded && p.inWater) g.drops?.splash?.(tmpV.set(p.pos.x, p.pos.y + 0.05, p.pos.z), 30, 1.4);

  // val in het ravijn
  if (p.pos.y < L.killY) { loseHeart(null, true); }

  p.inv -= dt; p.hurt = Math.max(0, p.hurt - dt * 2);
  // animatie
  p.ch.root.position.copy(p.pos);
  p.ch.root.rotation.y = p.yaw;
  p.ch.root.visible = p.inv > 0 ? Math.sin(performance.now() / 50) > -0.4 : true;
  const scn = g.sniff && g.sniff.anim >= 0 ? g.sniff : g.blow && g.blow.anim >= 0 ? g.blow : g.self && g.self.anim >= 0 ? g.self : (g.th?.scn || g.birds?.scn || null);
  if (scn && scn.rootPos) { p.ch.root.position.copy(scn.rootPos); p.ch.root.rotation.y = scn.curYaw; }   // scène: wortel van vorig frame (wereld-doelen voor de wanten)
  p.ch.update(dt, { speed: scn ? scn.walk : hs, grounded: scn ? true : p.grounded || !!g.lgCeil, vy: p.vel.y, flip: p.flip, talking: talking && p.talkingTo?.snufSpeaks, hurt: p.hurt, wave: false, carried: false, celebrate: state === 'win', pose: scn ? scn.pose : null, noseLean: (noseBase - 1) / 2 });
}

function loseHeart(dir, fell) {
  const p = game.player;
  if (!fell && p.inv > 0) return;
  // race-parcours: vallen kost geen hartje maar strafseconden (terug naar het laatste checkpoint)
  if (fell && game.level.race) { raceFall(); return; }
  // HIGH (blowhoek): niks doet pijn — in het ravijn vallen zet je wel terug, maar zonder hartje
  if (game.high > 0 || game.blow?.anim >= 0 || game.self?.anim >= 0) {
    if (fell) { toast(TX().fellHigh); fadeFlash(); respawn(false); }
    else chillHit(p);
    return;
  }
  p.hearts--; p.hurt = 1; p.inv = 1.6; game.shake = 0.35;
  audio.sfx('hurt'); flashHurt();
  if (dir && !fell) { p.vel.x = dir.x * 8; p.vel.z = dir.z * 8; p.vel.y = 6; p.knock = 0.3; p.grounded = false; }
  updateHud();
  if (p.hearts <= 0) { gameOver(); return; }
  if (fell) { toast('Oeps!'); fadeFlash(); respawn(false); }
}
function flashHurt() { const h = $('hurt'); h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 220); }

// ---------- Monsters ----------
const monsterCtx = {
  playerPos: new THREE.Vector3(), playerAlive: true,
  groundHeight: (x, z) => game.level.groundHeight(x, z),
  sparkles: null,
  onHitPlayer: (m, dir) => {
    const p = game?.player; if (!p || p.flip >= 0 || state !== 'play') return;
    // valt Snuf net bovenop het monster? dan is het een stomp, geen treffer
    if (p.vel.y < 0 && m.stompable !== false && p.pos.y > m.pos.y + (m.height || 1) * 0.55) return;
    if (doseCount(game, 'pill', 'whisky') > 0) { killMonster(m, p.pos.x - m.pos.x, p.pos.z - m.pos.z); game.sparkles?.burst?.(tmpV.copy(m.pos).setY(m.pos.y + 0.6), 30, [0xff5a1a, 0xffb030]); toast(KIDS() ? 'Vonkjes! 🔥' : 'VUURSPUWER! 🔥', 900); return; }
    loseHeart(dir || new THREE.Vector3(0, 0, 1));
  },
  sfx: (n, o) => audio.sfx(n, o),
};
function updateMonsters(dt, t) {
  const g = game, p = g.player;
  monsterCtx.playerPos.copy(p.pos); monsterCtx.playerAlive = p.alive && state === 'play' && !p.talkingTo && !(g.blow && g.blow.anim >= 0) && !(g.self && g.self.anim >= 0) && !(doseCount(g, 'pill', 'wodka') > 0); monsterCtx.sparkles = g.sparkles;
  for (let i = g.monsters.length - 1; i >= 0; i--) {
    const m = g.monsters[i];
    if (m.actor && m.alive && !cullActor(m.actor, m.pos, p.pos.x, p.pos.z)) continue;   // ver weg: slapen
    // eerst kijken of Snuf het monster raakt (salto / erop springen), pas dán mag het monster Snuf raken
    if (m.alive && p.alive && state === 'play' && resolveMonster(m, p)) continue;
    try { m.update(dt, t, monsterCtx); } catch (e) { console.warn('monster', e); g.monsters.splice(i, 1); continue; }
    if (m.removed) { g.monsters.splice(i, 1); continue; }
  }
}
// true = monster verslagen
function resolveMonster(m, p) {
  const dx = p.pos.x - m.pos.x, dz = p.pos.z - m.pos.z, dxz = Math.hypot(dx, dz);
  const top = m.pos.y + (m.height || 1), r = m.radius || 0.5;
  // salto = superaanval
  if (p.flip >= 0 && dxz < r + 0.75 && p.pos.y < top + 0.5 && p.pos.y + P.height > m.pos.y) { killMonster(m, dx, dz); return true; }
  // erop springen (een beetje vergevingsgezind)
  if (p.vel.y < 0 && dxz < r + 0.4 && p.prevY >= top - 0.4 && p.pos.y <= top + 0.3) {
    if (m.stompable !== false) { killMonster(m, dx, dz); p.vel.y = 9; p.jumps = 1; p.flip = -1; audio.sfx('stomp'); return true; }
    if (p.inv <= 0) { loseHeart(dxz > 0.05 ? tmpV2.set(dx / dxz, 0, dz / dxz) : tmpV2.set(Math.sin(p.yaw + Math.PI), 0, Math.cos(p.yaw + Math.PI))); p.vel.y = 7; }
  }
  return false;
}
function killMonster(m, dx, dz) {
  // kill() zelf geeft al geluid + sterretjes (via de laatst gebruikte ctx)
  if (!m.lastCtx) m.lastCtx = monsterCtx;
  try { m.kill(tmpV.set(-dx, 0, -dz).normalize()); } catch {}
  game.stats.ko++;
  game.shake = Math.max(game.shake, 0.15);
}

// ---------- Bolletjes, checkpoints, NPC's, doel ----------
function updatePickups(dt, t) {
  const g = game, p = g.player;
  for (const o of g.orbs) {
    if (o.taken) continue;
    const od = Math.abs(o.base.z - p.pos.z) + Math.abs(o.base.x - p.pos.x);
    o.g.visible = od < 60;
    if (!o.g.visible) continue;
    o.g.position.y = o.base.y + Math.sin(t * 2.2 + o.phase) * 0.18;
    o.g.rotation.y += dt * 1.5;
    if (o.g.position.distanceTo(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z)) < 1.05) {
      o.taken = true; o.g.visible = false; g.stats.orbs++;
      if (p.hearts < p.maxHearts) { p.hearts++; toast('+1 leven ♥', 900); } else toast('Magie! ✦', 900);
      audio.sfx('orb'); g.sparkles?.burst?.(o.g.position, 40, [0xff7ad9, 0xffffff, 0xffd84a]); updateHud();
    }
  }
  g.checkpoints.forEach((cp, i) => {
    cp.gem.rotation.y += dt * 2; cp.gem.position.y = 1.75 + Math.sin(t * 2) * 0.1;
    if (!cp.active && Math.hypot(p.pos.x - cp.position.x, p.pos.z - cp.position.z) < (cp.radius || 2.5) && Math.abs(p.pos.y - cp.position.y) < 3) {
      cp.active = true; cp.gemMat.color.set(0xffd84a); cp.gemMat.emissive.set(0xffa020); cp.gemMat.emissiveIntensity = 1.4;
      cp.beam.material.color.set(0xffd84a); cp.beam.material.opacity = 0.14;
      // alleen vooruit: een eerder checkpoint (teruggelopen) verplaatst je startplek niet terug
      if (i > p.cpIndex) {
        p.cpIndex = i; p.checkpoint.copy(cp.position);
        // kijkrichting bij terugzetten: richting het volgende stuk route
        const nx = (g.level.debug?.route || []).find(r => r.p.z < cp.position.z - 6)?.p || g.level.goal?.position;
        p.checkpointYaw = cp.yaw ?? (nx ? Math.atan2(nx.x - cp.position.x, nx.z - cp.position.z) : p.yaw);
      }
      audio.sfx('checkpoint'); toast('Checkpoint!'); g.sparkles?.burst?.(tmpV.copy(cp.position).setY(cp.position.y + 1.8), 50, [0xffd84a, 0xffffff]);
      updateProgress(true);
    }
  });
  // NPC's
  let near = null, nd = 3.2;
  for (const n of g.npcs) {
    if (!cullActor(n.actor, n.ch.root.position, p.pos.x, p.pos.z)) continue;
    const d = Math.hypot(p.pos.x - n.ch.root.position.x, p.pos.z - n.ch.root.position.z);
    const look = d < 7 ? Math.atan2(p.pos.x - n.ch.root.position.x, p.pos.z - n.ch.root.position.z) : n.yaw0;
    n.ch.root.rotation.y += angDiff(n.ch.root.rotation.y, look) * Math.min(1, dt * 4);
    n.ch.update(dt, { speed: 0, grounded: true, vy: 0, flip: -1, talking: n.talking, hurt: 0, wave: d < 7 && !n.talked && !n.talking && !n.pose, carried: false, celebrate: false, pose: n.pose || null });
    if (d < nd) { nd = d; near = n; }
  }
  const tb = $('talkB');
  const inScene = (g.blow && g.blow.anim >= 0) || (g.self && g.self.anim >= 0) || !!g.th?.busy || !!g.birds?.busy;
  tb.hidden = !near || !!p.talkingTo || sniffNear(g) || inScene;
  if (inScene) input.talk = false;   // tijdens de hijs-scène niet gaan kletsen
  // veiligheidsnet: gesprek stopt als Snuf (bijv. door een portaal of val) ver weg is
  if (p.talkingTo && p.talkingTo.ch && Math.hypot(p.pos.x - p.talkingTo.ch.root.position.x, p.pos.z - p.talkingTo.ch.root.position.z) > 6) endTalk();
  if (input.talk) {
    input.talk = false;
    if (p.talkingTo) advanceTalk();
    else if (near) startTalk(near);
  }
  // doel
  const goal = g.level.goal;
  if (goal && state === 'play' && Math.hypot(p.pos.x - goal.position.x, p.pos.z - goal.position.z) < (goal.radius || 4) && Math.abs(p.pos.y - goal.position.y) < 6) win();
}
function startTalk(n) {
  const p = game.player; p.talkingTo = n; clearHint();
  if (n.linesFn) n.lines = n.linesFn();
  p.yaw = Math.atan2(n.ch.root.position.x - p.pos.x, n.ch.root.position.z - p.pos.z); n.talking = true; n.talked = true; n.line = 0;
  p.vel.x = p.vel.z = 0;
  n.tag.querySelector('i').style.visibility = 'hidden';
  $('ctl').classList.add('talking');
  showSay(n.name, n.lines[0] || 'Hoi Snuf!', true);
}
function advanceTalk() {
  const p = game.player, n = p.talkingTo;
  // eerste tik tijdens het typen: meteen de hele zin tonen
  if (sayTyping) { finishSay(); return; }
  n.line++;
  if (n.line >= n.lines.length) { const shop = n.shop, after = n.onEnd; endTalk(); if (shop) openShop(n); else after?.(n); return; }
  showSay(n.name, n.lines[n.line], true);
}
function endTalk() {
  const p = game?.player; if (!p?.talkingTo) return;
  p.talkingTo.talking = false; p.talkingTo = null; hideSay();
  $('ctl').classList.remove('talking');
  cam.dragT = 0;   // camera niet meteen terugzwiepen
}

// ---------- Portaaltjes ----------
// Op het gloeiende stapvlak lopen → flits, sterretjes aan beide kanten, 'whoosh', en je staat bij het doel.
// Daarna 1,5 s afkoelen én eerst van alle stapvlakken af moeten, zodat je niet heen-en-weer stuitert.
function updatePortals(dt) {
  const g = game, p = g.player, list = g.level.portals;
  if (!list || !list.length || p.talkingTo) return;
  p.portalCd = Math.max(0, (p.portalCd || 0) - dt);
  let on = null;
  for (const pt of list) {
    const dx = p.pos.x - pt.position.x, dz = p.pos.z - pt.position.z;
    if (!pt._hinted && pt.hint && dx * dx + dz * dz < 25) { pt._hinted = true; hint(pt.hint, 4000); }
    if (dx * dx + dz * dz < (pt.radius || 1) ** 2 && Math.abs(p.pos.y - pt.position.y) < 1.2) { on = pt; break; }
  }
  if (!on) { p.portalLock = false; return; }
  if (p.portalLock || p.portalCd > 0 || !p.grounded) return;
  const col = '#' + new THREE.Color(on.color ?? 0xc9a8ff).getHexString();
  g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.8, p.pos.z), 40, [0xffffff, 0xc9a8ff, 0x5fd8ff, on.color ?? 0xff6ad5]);
  audio.sfx('whoosh');
  p.pos.copy(on.target); p.pos.y += 0.05; p.vel.set(0, 0, 0); p.prevY = p.pos.y;
  p.yaw = on.targetYaw ?? p.yaw; p.flip = -1; p.jumps = 0; p.groundRef = null; p.knock = 0;
  p.portalCd = 1.5; p.portalLock = true;
  snapCamera();
  fadeFlash(col, 380);
  g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.8, p.pos.z), 50, [0xffffff, 0xc9a8ff, 0x5fd8ff, on.color ?? 0xff6ad5]);
  toast('→ ' + (on.name || 'Portaal'), 1300);
  if (g.run?.active) g.run.portals = true;
  updateProgress(true);
}

// ---------- Het snuif-tafeltje (18+) ----------
// In huisje H5 staat een laag tafeltje met een lijntje wit poeder. Snuf snuift het op ('SNUIF!')
// en belandt in een magische trip: kleuren draaien, alles glinstert en hij rent en springt veel sneller.
const TRIP_TIME = 40, DOWN_TIME = 20, SNIFF_RESPAWN = 45, SCENE_TIME = 9.5;
const LINE_HALF = 0.17, LINE_Y = 0.424, LINE_Z = 0.19, NOTE_LEN = 0.14, STAND_D = 0.64;
function setupSniff(g) {
  const ints = g.level.interiors || [];
  const box = ints.find(b => b.id === 'H5') || ints[ints.length - 1];
  if (!box) return;
  const c = box.center || new THREE.Vector3((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2);
  const door = box.door ? new THREE.Vector3(box.door.x, 0, box.door.z) : null;
  // vrije plek zoeken: niet in een collider, niet vlak bij de deur
  let spot = null;
  for (const rr of [1.2, 0.6, 1.8, 0])
    for (let k = 0; k < 12 && !spot; k++) {
      const a = k / 12 * Math.PI * 2, x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
      if (door && Math.hypot(x - door.x, z - door.z) < 2.2) continue;
      const blocked = (g.level.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl'
        ? Math.hypot(x - q.x, z - q.z) < q.r + 0.75
        : x > q.min.x - 0.75 && x < q.max.x + 0.75 && z > q.min.z - 0.75 && z < q.max.z + 0.75) && (q.type === 'cyl' ? q.y1 : q.max.y) > 0.05);
      if (!blocked) spot = new THREE.Vector3(x, 0, z);
    }
  if (!spot) spot = c.clone();
  const grp = new THREE.Group(); grp.position.copy(spot);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b3f24, roughness: 0.8 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20), wood); top.position.y = 0.38; grp.add(top);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.36, 10), wood); leg.position.y = 0.18; grp.add(leg);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.2), new THREE.MeshStandardMaterial({ color: 0x1a1a24, roughness: 0.15, metalness: 0.6 }));
  tray.position.set(0, 0.417, LINE_Z); grp.add(tray);
  // lijntje = platgedrukte rups poeder; geometrie loopt van x=0 tot x=1 (zodat hij vanaf de briefjes-punt kan krimpen)
  const lineGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1).rotateZ(Math.PI / 2).translate(0.5, 0, 0);
  const line = new THREE.Mesh(lineGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 1 }));
  line.position.set(-LINE_HALF, LINE_Y, LINE_Z); line.scale.set(LINE_HALF * 2, 0.016, 0.028); grp.add(line);
  // gerold briefje ernaast (rekwisiet op tafel) + een los exemplaar in de wereld voor de scène
  const noteMat = new THREE.MeshStandardMaterial({ map: noteTexture(), roughness: 0.75, side: THREE.DoubleSide });
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 10, 1, true), noteMat);
  roll.rotation.z = Math.PI / 2; roll.position.set(0.12, 0.437, -0.02); grp.add(roll);
  grp.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  g.scene.add(grp);
  const note = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), noteMat);
  note.visible = false; note.castShadow = true; g.scene.add(note);
  g.level.colliders.push({ type: 'cyl', x: spot.x, z: spot.z, r: 0.42, y0: 0, y1: 0.41, tag: 'sniffTable' });
  g.sniff = { grp, line, roll, note, puffs: makePuffs(g.scene), spot, room: box, ready: true, respawn: 0, anim: -1, pose: null, walk: 0 };
  if (KIDS()) {   // kinderversie: glazen schaal vol gloeiende bruisbonbons i.p.v. het lijntje
    line.visible = roll.visible = tray.visible = false;
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
    bowl.scale.y = 0.7; bowl.position.y = 0.55; grp.add(bowl);
    const cs = [], cols = [0xff5ad8, 0xffd84a, 0x5fffd0, 0x7a8cff, 0xff8a3a];
    for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.03 + (i % 5) * 0.03, y = 0.44 + (i / 26) * 0.11; cs.push(bCol(new THREE.SphereGeometry(0.032, 8, 6).translate(Math.cos(a) * r, y, Math.sin(a) * r), cols[i % 5])); }
    const candies = new THREE.Mesh(bMerge(cs), new THREE.MeshBasicMaterial({ vertexColors: true })); grp.add(candies);
    g.sniff.bowlTop = candies;
  }
  g.trip = 0;
}
// bankbiljet-textuur (groen, randje, ovaal, '50')
function noteTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#5f9a52'); gr.addColorStop(0.5, '#9fd08a'); gr.addColorStop(1, '#5f9a52');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 64);
  x.strokeStyle = '#2f5a2a'; x.lineWidth = 4; x.strokeRect(3, 3, 122, 58);
  x.fillStyle = '#d9f0c0'; x.beginPath(); x.ellipse(40, 32, 16, 20, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#2f5a2a'; x.font = 'bold 26px sans-serif'; x.fillText('50', 70, 42);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// kleine poeder-wolkjes (1 draw call, alleen zichtbaar als er deeltjes leven)
function makePuffs(scene) {
  const N = 90, pos = new Float32Array(N * 3), colA = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x = cv.getContext('2d');
  const rg = x.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, '#fff'); rg.addColorStop(0.5, 'rgba(255,255,255,0.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = rg; x.fillRect(0, 0, 32, 32);
  const mat = new THREE.PointsMaterial({ size: 0.022, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 7; scene.add(pts);
  let next = 0, alive = 0;
  return {
    emit(p, vx, vy, vz, l) {
      const i = next; next = (next + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      life[i] = max[i] = l; pts.visible = true; alive = 1;
    },
    update(dt) {
      if (!alive) return;
      let any = 0; const dr = Math.exp(-dt * 3);
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { colA[i * 3] = colA[i * 3 + 1] = colA[i * 3 + 2] = 0; continue; }
        life[i] -= dt; any = 1;
        vel[i * 3] *= dr; vel[i * 3 + 1] = vel[i * 3 + 1] * dr + 0.15 * dt; vel[i * 3 + 2] *= dr;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const k = Math.max(0, life[i] / max[i]) * 0.9; colA[i * 3] = colA[i * 3 + 1] = colA[i * 3 + 2] = k;
      }
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
      if (!any) { alive = 0; pts.visible = false; }
    },
  };
}
function sniffNear(g) {
  const s = g.sniff, p = g.player;
  return !!(s && s.ready && s.anim < 0 && !p.talkingTo && p.grounded && !(g.blow?.anim >= 0) && !(g.self?.anim >= 0) && Math.hypot(p.pos.x - s.spot.x, p.pos.z - s.spot.z) < 1.6);
}
// is dit camerapunt vrij (binnen het ronde huisje, niet in een meubel)?
function sniffCamFree(s, q) {
  const r = s.room; if (r) {
    const cx = r.center ? r.center.x : (r.min.x + r.max.x) / 2, cz = r.center ? r.center.z : (r.min.z + r.max.z) / 2;
    const rad = r.radius ?? Math.min(r.max.x - r.min.x, r.max.z - r.min.z) / 2;
    if (Math.hypot(q.x - cx, q.z - cz) > rad - 0.32) return false;
    if (q.y > r.max.y - 0.25) return false;
  }
  for (const c of game.level.colliders) {
    if (c.tag === 'villager' || c.tag === 'sniffTable') continue;
    if (c.type === 'cyl') { if (q.y > c.y0 - 0.1 && q.y < c.y1 + 0.12 && Math.hypot(q.x - c.x, q.z - c.z) < c.r + 0.12) return false; }
    else if (c.type === 'box') { if (q.x > c.min.x - 0.12 && q.x < c.max.x + 0.12 && q.z > c.min.z - 0.12 && q.z < c.max.z + 0.12 && q.y > c.min.y - 0.1 && q.y < c.max.y + 0.12) return false; }
  }
  return true;
}
// camera-shots van de scène (wereldposities) voor een gegeven opstelling
function sniffShots(s, out) {
  const C = s.spot, f = s.fwd, d = s.dirS;
  const E = tmpV3.copy(C).addScaledVector(d, LINE_HALF).setY(LINE_Y); E.z += LINE_Z;
  out.side.copy(s.stand).addScaledVector(d, 1.2).addScaledVector(f, 0.5).setY(0.86);
  out.close.copy(C).addScaledVector(f, 0.42).addScaledVector(d, 0.12).setY(0.6);
  out.front.copy(C).addScaledVector(f, 0.45).addScaledVector(d, 0.45).setY(0.86);
  out.wide.copy(C).addScaledVector(f, 0.55).addScaledVector(d, 0.3).setY(0.92);
  return out;
}
const tmpV3 = new THREE.Vector3(), _sA = new THREE.Vector3(), _sB = new THREE.Vector3(), _sN = new THREE.Vector3(), _sT = new THREE.Vector3(),
  _sD = new THREE.Vector3(), _sUp = new THREE.Vector3(0, 1, 0), _sQ = new THREE.Quaternion(), _sQ2 = new THREE.Quaternion();
const _shots = { side: new THREE.Vector3(), close: new THREE.Vector3(), front: new THREE.Vector3(), wide: new THREE.Vector3() };
// opstelling kiezen: Snuf staat aan een lange kant van het lijntje (±z), snuift naar de ruimste kant (±x)
function sniffSetup(s, p) {
  let best = null, bestSc = 1e9;
  for (const zs of [1]) for (const xs of [1, -1]) {      // het spiegeltje ligt aan de +z rand van het tafeltje
    s.stand = new THREE.Vector3(s.spot.x, 0, s.spot.z + zs * STAND_D);
    s.fwd = new THREE.Vector3(0, 0, -zs); s.dirS = new THREE.Vector3(xs, 0, 0);
    sniffShots(s, _shots);
    let sc = (Math.sign(p.pos.z - s.spot.z || 1) === zs ? 0 : 4);
    for (const k of ['side', 'close', 'front', 'wide']) {
      const q = _shots[k];
      if (!sniffCamFree(s, q)) sc += k === 'close' ? 20 : 8;
      // meubels vlak vóór de lens (tussen camera en Snuf) kosten punten
      const vx = s.stand.x - q.x, vz = s.stand.z - q.z, vl = Math.hypot(vx, vz) || 1;
      for (const c of game.level.colliders) {
        if (c.tag === 'villager' || c.tag === 'sniffTable' || /_wall|_door/.test(c.tag || '')) continue;
        const cx = c.type === 'cyl' ? c.x : c.min ? (c.min.x + c.max.x) / 2 : null, cz = c.type === 'cyl' ? c.z : c.min ? (c.min.z + c.max.z) / 2 : null;
        if (cx === null || (c.type === 'cyl' ? c.y1 : c.max.y) < 0.3) continue;
        const ax = cx - q.x, az = cz - q.z, al = Math.hypot(ax, az);
        if (al < 1.8 && (ax * vx + az * vz) / (al * vl) > 0.6) sc += 3;
      }
    }
    if (!sniffCamFree(s, tmpV.copy(s.stand).setY(0.6))) sc += 30;
    if (window.__sniffDir) sc += xs === window.__sniffDir ? 0 : 1000;   // test-hook
    if (sc < bestSc) { bestSc = sc; best = [zs, xs]; }
  }
  const [zs, xs] = best;
  s.stand.set(s.spot.x, p.pos.y, s.spot.z + zs * STAND_D);
  s.fwd.set(0, 0, -zs); s.dirS.set(xs, 0, 0);
  s.yaw = Math.atan2(s.fwd.x, s.fwd.z);
  // rechts van Snuf (+X van het karakter) in de wereld; welke hand houdt het briefje (de kant van de camera)
  const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  s.nh = rx * s.dirS.x + rz * s.dirS.z > 0 ? -1 : 1;   // briefjes-hand aan de kant waar het snuiven begint (weg van de close-up camera)
  s.side = s.dirS.clone();
  s.physStand = s.stand.clone().addScaledVector(s.fwd, -0.16);   // waar de botsingen hem willen hebben
  // staat hij aan de verkeerde kant van het tafeltje: eerst eromheen lopen
  const rel = tmpV.subVectors(p.pos, s.spot);
  s.via = rel.dot(s.fwd) > -0.25 ? new THREE.Vector3(s.spot.x + (rel.x >= 0 ? 0.95 : -0.95), p.pos.y, s.spot.z + 0.25) : null;
}
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
// scène-tijdlijn (s)
const SN = { walk: 0.7, look: 3.0, bend: 3.8, snort: 5.05, snap: 5.3, sniffs: 6.0, wipe: 6.5, shake: 7.05 };
function sniffPose(s, T, t) {
  const P = s.pose || (s.pose = { w: 1, gL: [0, 0, 0, 0, 0, 0], gR: [0, 0, 0, 0, 0, 0], nL: [0, 0, 0], nR: [0, 0, 0] });
  const nh = s.nh, gH = nh > 0 ? P.gR : P.gL, gO = nh > 0 ? P.gL : P.gR;   // gH = briefjes-hand, gO = andere hand
  const nOff = nh > 0 ? P.nR : P.nL, oOff = nh > 0 ? P.nL : P.nR;
  const set6 = (a, x, y, z, rx, ry, rz) => { a[0] = x; a[1] = y; a[2] = z; a[3] = rx; a[4] = ry; a[5] = rz; };
  const mix6 = (a, k, x, y, z, rx, ry, rz) => { a[0] += (x - a[0]) * k; a[1] += (y - a[1]) * k; a[2] += (z - a[2]) * k; a[3] += (rx - a[3]) * k; a[4] += (ry - a[4]) * k; a[5] += (rz - a[5]) * k; };
  P.w = Math.min(1, T / 0.25);
  P.lx = 0; P.lz = 0; P.tw = 0; P.udy = 0; P.hrx = 0; P.hry = 0; P.hrz = 0; P.mo = 0; P.eye = 1; P.eyeS = 1; P.brow = 0; P.sy = 0;
  P.nLw = P.nRw = 0;
  // 1) rollen: briefje tussen de wanten (wanten wrijven tegen elkaar in), hoofd kijkt naar de handen
  const rub = Math.sin(t * 17), w = nh;
  set6(gH, w * 0.2, 0.74 + 0.02 * rub, 0.5 + 0.05 * rub, -0.6, 0, -w * 1.2);
  set6(gO, -w * 0.2, 0.74 - 0.02 * rub, 0.5 - 0.05 * rub, -0.6, 0, w * 1.2);
  P.hrx = 0.28; P.lx = 0.05; P.udy = -0.02;
  // stiekem links/rechts kijken (ogen samengeknepen, wenkbrauwen omlaag)
  const lk = sst(0.75, 0.95, T) * (1 - sst(2.65, 2.95, T));
  const dir = sst(1.6, 1.95, T) * 2 - 1;                        // eerst links (-1) dan rechts (+1)
  P.hry = lk * dir * -0.85; P.tw = lk * dir * -0.18; P.hrx -= lk * 0.3;
  P.eye = 1 - 0.5 * lk; P.brow = -0.035 * lk; P.udy -= 0.04 * lk;
  if (T < SN.walk) { P.hrx = 0.05; P.eye = 1; }
  // 2) voorover buigen: briefjes-hand naar het neusgat, andere hand drukt het andere neusgat dicht
  const kb = sst(SN.look, SN.bend - 0.1, T);
  P.lx += (0.5 - P.lx) * kb; P.hrx += (0.03 - P.hrx) * kb; P.udy += (0 - P.udy) * kb; P.hry *= 1 - kb; P.tw *= 1 - kb;
  P.eye += (0.75 - P.eye) * kb; P.brow += (-0.02 - P.brow) * kb;
  P[nh > 0 ? 'nLw' : 'nRw'] = sst(SN.look + 0.15, SN.bend, T);
  P.udy += kb * (s.ns - 1) * 0.15;                       // hoe dikker de neus, hoe hoger het hoofd (neusgat blijft boven de punt)
  P.wR = P.wL = s.grip; P.wRw = P.wLw = 0; P[nh > 0 ? 'wRw' : 'wLw'] = kb;
  oOff[0] = -nh * 0.15; oOff[1] = -0.06; oOff[2] = 0.03;
  gH[3] += (-1.3 - gH[3]) * kb; gH[5] += (-nh * 1.6 - gH[5]) * kb;
  gO[3] += (-1.0 - gO[3]) * kb; gO[5] += (nh * 1.9 - gO[5]) * kb;
  // 3) SNUIF: hoofd glijdt mee (via de wortel), ogen dicht geknepen, lijf trilt
  const ks = sst(SN.bend, SN.bend + 0.12, T) * (1 - sst(SN.snort - 0.05, SN.snort + 0.08, T));
  P.eye += (0.12 - P.eye) * ks; P.mo += -0.35 * ks; P.brow += 0.03 * ks;
  P.hrz += ks * Math.sin(t * 31) * 0.025; P.hry += ks * (s.u - 0.5) * -0.35 * nh;
  // 4) hoofd naar achteren (boing!), ogen wijd open, armen schieten uit
  const kp = sst(SN.snort - 0.04, SN.snort + 0.1, T);   // (elke volgende fase mengt over de vorige heen)
  P.lx += (-0.3 - P.lx) * kp; P.hrx += (-0.5 - P.hrx) * kp; P.udy += (0.02 - P.udy) * kp; P.hrz *= 1 - kp;
  P.eye += (1.15 - P.eye) * kp; P.eyeS += 0.4 * kp; P.brow += (0.07 - P.brow) * kp; P.mo += (0.7 - P.mo) * kp; P.hry *= 1 - kp;
  P.nLw *= 1 - kp; P.nRw *= 1 - kp; P.wLw *= 1 - kp; P.wRw *= 1 - kp;
  mix6(gH, kp, nh * 0.42, 1.0, 0.3, -1.5, 0, -nh * 1.2); mix6(gO, kp, -nh * 0.42, 1.0, 0.3, -1.5, 0, nh * 1.2);
  // 5) snuf-snuf: korte schokjes omhoog, ogen knijpen mee
  const kf = sst(SN.snap + 0.02, SN.snap + 0.22, T);
  const sn1 = Math.exp(-Math.pow((T - 3.95) / 0.05, 2)), sn2 = Math.exp(-Math.pow((T - 4.22) / 0.05, 2));
  const jerk = sn1 + sn2;
  P.lx += (-0.06 - P.lx) * kf; P.hrx += (-0.12 - 0.22 * jerk - P.hrx) * kf; P.udy += (0 - P.udy) * kf;
  P.eye += (1.0 - 0.8 * jerk - P.eye) * kf; P.eyeS += (1.1 - P.eyeS) * kf; P.mo += (-0.3 - P.mo) * kf; P.brow += (0.02 + 0.04 * jerk - P.brow) * kf;
  mix6(gH, kf, nh * 0.3, 0.5, 0.2, -0.3, 0, -nh * 0.5); mix6(gO, kf, -nh * 0.3, 0.5, 0.2, -0.3, 0, nh * 0.5);
  // 6) neus afvegen met de rug van de want (andere hand), hoofd draait weg
  const kw = sst(SN.sniffs - 0.08, SN.sniffs + 0.08, T) * (1 - sst(SN.wipe - 0.06, SN.wipe + 0.06, T));
  if (kw > 0) {
    const u = sst(SN.sniffs + 0.02, SN.wipe - 0.06, T);
    P[nh > 0 ? 'nLw' : 'nRw'] = kw;
    oOff[0] = nh * (0.3 - 0.62 * u); oOff[1] = -0.16 + 0.03 * Math.sin(u * Math.PI); oOff[2] = 0.07 + 0.05 * Math.sin(u * Math.PI);
    gO[3] += (-1.4 - gO[3]) * kw; gO[4] += (nh * 0.8 - gO[4]) * kw; gO[5] += (nh * 0.4 - gO[5]) * kw;
    P.hry += kw * nh * (0.25 - 0.5 * u) * -1; P.hrz += kw * nh * 0.12; P.eye += (0.4 - P.eye) * kw; P.mo += (-0.4 - P.mo) * kw;
  }
  // 7) hoofd schudden als een natte hond
  const kh = sst(SN.wipe, SN.wipe + 0.06, T) * (1 - sst(SN.shake - 0.05, SN.shake + 0.05, T));
  if (kh > 0) {
    const tau = T - SN.wipe, env = Math.sin(Math.min(1, tau / 0.55) * Math.PI);
    P.hrz += kh * Math.sin(tau * 2 * Math.PI * 7) * 0.5 * env; P.hry += kh * Math.sin(tau * 2 * Math.PI * 7 + 1.2) * 0.32 * env;
    P.lz += kh * Math.sin(tau * 2 * Math.PI * 7 + 0.4) * 0.07 * env; P.eye += (0.15 - P.eye) * kh; P.mo += (0.3 - P.mo) * kh;
  }
  // 8) STRAK: kaarsrecht, armen stijf langs het lijf, ogen enorm, grote grijns
  const kk = sst(SN.shake - 0.02, SN.shake + 0.12, T);
  if (kk > 0) {
    const tr = Math.sin(t * 47) * 0.02;
    P.sy += (0.13 - P.sy) * kk; P.lx += (-0.1 - P.lx) * kk; P.hrx += (-0.16 + tr - P.hrx) * kk; P.hrz += (tr - P.hrz) * kk; P.hry *= 1 - kk; P.lz *= 1 - kk;
    P.eye += (1.25 - P.eye) * kk; P.eyeS += (1.45 - P.eyeS) * kk; P.brow += (0.08 - P.brow) * kk; P.mo += (1.0 - P.mo) * kk;
    mix6(gH, kk, nh * 0.36, 0.4 + tr, 0.04, 0, 0, -nh * 0.2); mix6(gO, kk, -nh * 0.36, 0.4 - tr, 0.04, 0, 0, nh * 0.2);
  }
  return P;
}
// neus-veer: schaal + snelheid (squash & stretch), substappen voor stabiliteit
function noseSpring(s, target, dt) {
  const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
  for (let i = 0; i < n; i++) { s.nv += ((target - s.ns) * 170 - s.nv * 7.5) * h; s.ns += s.nv * h; }
}
function placeNote(s, a, b, r, spin) {
  const n = s.note; _sD.subVectors(b, a); const L = Math.max(1e-4, _sD.length());
  n.position.addVectors(a, b).multiplyScalar(0.5);
  _sQ.setFromUnitVectors(_sUp, _sD.multiplyScalar(1 / L)); _sQ2.setFromAxisAngle(_sUp, spin);
  n.quaternion.multiplyQuaternions(_sQ, _sQ2); n.scale.set(r, L, r);
}
function setLine(s, tip) {   // tip = positie van de briefjes-punt langs de lijn (lokale x), rest ligt aan de eind-kant
  const d = s.dirS ? s.dirS.x : 1;
  const a = d > 0 ? tip : -LINE_HALF, b = d > 0 ? LINE_HALF : tip;
  s.line.visible = b - a > 0.004; s.line.position.x = a; s.line.scale.x = Math.max(0.001, b - a);
}
function startSniffScene(g, s, p) {
  s.anim = 0; s.ready = false; $('sniffB').hidden = true;
  sniffSetup(s, p);
  s.from = p.pos.clone(); s.u = 0; s.tipX = 0; s.ns = 1; s.nv = 0; s.red = 0; s.off = new THREE.Vector3(); s.ev = {};
  s.spin = 0; s.noteR = 0.022; s.toss = null; s.cut = 1; s.curYaw = p.yaw; s.grip = new THREE.Vector3();
  s.roll.visible = false; s.note.visible = true;
  p.vel.set(0, 0, 0); p.ch.root.rotation.order = 'YXZ';
  $('ctl').classList.add('scene'); letterbox(true); clearHint(); hideSay();
}
function endSniffScene(g, s, p) {
  s.anim = -1; s.pose = null; s.walk = 0; s.rootPos = null;
  s.note.visible = false; s.roll.visible = true;
  p.pos.x = s.physStand.x; p.pos.z = s.physStand.z; p.vel.set(0, 0, 0);
  p.ch.root.rotation.x = p.ch.root.rotation.z = 0;
  g.camera.fov = fovFor(innerWidth / innerHeight); g.camera.updateProjectionMatrix();
  // gameplay-camera achter Snuf, kijkend naar de tafel-kant weg
  cam.yaw = s.yaw + Math.PI; cam.look.copy(p.pos).setY(p.pos.y + 1.05);
  $('ctl').classList.remove('scene'); letterbox(false);
  startTrip();
}
function sniffScene(dt, t) {
  const g = game, s = g.sniff, p = g.player, ch = p.ch;
  s.anim += dt; const T = s.anim, ev = s.ev;
  const once = k => (ev[k] ? false : (ev[k] = true));
  // --- wortel: naar de tafel lopen, daarna (visueel) bijsturen zodat het neusgat precies boven de punt hangt ---
  const kw = sst(0, SN.walk, T);
  p.yaw = s.yaw; p.vel.set(0, 0, 0);
  p.pos.x += (s.physStand.x - p.pos.x) * Math.min(1, dt * 6); p.pos.z += (s.physStand.z - p.pos.z) * Math.min(1, dt * 6);
  s.walk = T < SN.walk ? 1.6 * Math.sin(Math.PI * Math.min(1, T / SN.walk)) : 0;
  const root = ch.root;
  if (s.via) { if (kw < 0.5) root.position.copy(s.from).lerp(s.via, kw * 2); else root.position.copy(s.via).lerp(s.stand, kw * 2 - 1); }
  else root.position.copy(s.from).lerp(s.stand, kw);
  root.position.y = p.pos.y;
  // eerst in de looprichting kijken, de laatste stapjes naar het tafeltje draaien
  let yawT = s.yaw;
  if (kw < 0.8) { const tx = (s.via && kw < 0.5 ? s.via : s.stand); const dx = tx.x - root.position.x, dz = tx.z - root.position.z; if (dx * dx + dz * dz > 0.02) yawT = Math.atan2(dx, dz); }
  s.curYaw += angDiff(s.curYaw, yawT) * Math.min(1, dt * 10); p.yaw = s.curYaw;
  root.rotation.set(0, s.curYaw, 0, 'YXZ');
  // snuif-voortgang langs de lijn (0..1), iets traag-snel-traag
  const u0 = clamp((T - SN.bend - 0.05) / (SN.snort - SN.bend - 0.15), 0, 1);
  s.u = u0 < 0.5 ? 2 * u0 * u0 * 0.6 + u0 * 0.4 : 1 - (2 * (1 - u0) * (1 - u0) * 0.6 + (1 - u0) * 0.4);
  const C = s.spot, d = s.dirS.x;
  const tipX = d * (-LINE_HALF + 2 * LINE_HALF * s.u);   // lokale x van de briefjes-punt
  const tip = _sT.set(C.x + tipX, LINE_Y + 0.006, C.z + LINE_Z);
  // neusgat zoeken met de wortel op zijn plek; daarna het verschil (horizontaal) als verschuiving
  const nostril = ch.getAnchor(s.nh > 0 ? 'nostrilR' : 'nostrilL', _sN);
  const kb = sst(SN.look, SN.bend - 0.05, T) * (1 - sst(SN.snort - 0.02, SN.snort + 0.18, T));
  const want = _sA.copy(tip).addScaledVector(s.fwd, -0.03);
  const ox = (want.x - nostril.x) * kb, oz = (want.z - nostril.z) * kb, oy = clamp(tip.y + 0.095 - nostril.y, -0.06, 0.06) * kb;
  root.position.x += ox; root.position.z += oz; root.position.y += oy;
  nostril.x += ox; nostril.z += oz; nostril.y += oy;
  // eindpose: terugschuiven naar de plek waar de botsingen hem hebben willen
  const kr = sst(SN.shake, SCENE_TIME, T);
  if (kr > 0) { root.position.x += (s.physStand.x - s.stand.x) * kr; root.position.z += (s.physStand.z - s.stand.z) * kr; }
  // trillen na het snuiven
  if (T > SN.snort) { const a = T > SN.shake ? 0.018 : 0.008; root.position.x += (Math.random() - 0.5) * a; root.position.z += (Math.random() - 0.5) * a; }
  (s.rootPos ||= new THREE.Vector3()).copy(root.position);
  // --- lijn krimpt precies tot waar de punt is ---
  if (T > SN.bend) { s.tipX = tipX; setLine(s, tipX); }
  // --- briefje ---
  const hA = ch.getAnchor(s.nh > 0 ? 'handR' : 'handL', _sA), oA = ch.getAnchor(s.nh > 0 ? 'handL' : 'handR', _sB);
  hA.x += ox; hA.y += oy; hA.z += oz; oA.x += ox; oA.y += oy; oA.z += oz;
  s.noteR += (0.013 - s.noteR) * (1 - Math.exp(-dt * (T > SN.walk ? 1.6 : 0.3)));   // strakker oprollen
  s.spin += dt * (T < SN.look ? 14 * Math.sign(Math.sin(t * 17 + 1.6)) : 0);
  if (T < SN.snort) {
    // tussen de wanten (rollen) → van neusgat naar de punt op de lijn
    const mid = tmpV3.addVectors(hA, oA).multiplyScalar(0.5), ax = _sD.subVectors(hA, oA);
    const al = ax.length() || 1; ax.multiplyScalar(NOTE_LEN / 2 / al);
    const a1 = tmpV2.copy(mid).sub(ax), b1 = tmpV.copy(mid).add(ax);
    const kn = sst(SN.look + 0.15, SN.bend - 0.05, T);
    // na de buiging: bovenkant in het neusgat, onderkant op de punt (een ietsje in het poeder)
    const nd = _sQv.subVectors(nostril, tip).normalize();
    const top = a1.lerp(nd.multiplyScalar(NOTE_LEN).add(tip), kn), bot = b1.lerp(tip, kn);
    placeNote(s, top, bot, s.noteR, s.spin);
    // de want knijpt het briefje bovenaan vast, van de buitenkant (zodat punt + lijn zichtbaar blijven)
    s.grip.copy(bot).lerp(top, 0.8).addScaledVector(s.fwd, -0.045)
      .add(tmpV3.set(Math.cos(s.curYaw) * s.nh * 0.015, 0, -Math.sin(s.curYaw) * s.nh * 0.015));
  } else {
    // weggeschoten: tolt in een boogje terug op het tafeltje
    if (!s.toss) s.toss = { p0: s.note.position.clone(), t0: T, spin: 0 };
    const k = Math.min(1, (T - s.toss.t0) / 0.45);
    const end = tmpV3.copy(C).add(tmpV2.set(0.12, 0.437, -0.02));
    const pos = tmpV2.copy(s.toss.p0).lerp(end, k); pos.y += Math.sin(Math.PI * k) * 0.25;
    s.toss.spin += dt * 25 * (1 - k);
    const ax = tmpV.set(Math.cos(s.toss.spin), Math.sin(s.toss.spin) * (1 - k), 0).normalize().multiplyScalar(NOTE_LEN / 2);
    placeNote(s, _sA.copy(pos).sub(ax), _sB.copy(pos).add(ax), s.noteR, 0);
  }
  // --- poeder-deeltjes: worden de neus in gezogen ---
  if (T > SN.bend && T < SN.snort - 0.05) {
    s.pAcc = (s.pAcc || 0) + dt * 70;
    while (s.pAcc > 1) {
      s.pAcc -= 1; const r = Math.random();
      if (r < 0.75) { const sp = 2.2 + Math.random(); s.puffs.emit(tmpV.set(tip.x + d * (0.005 + Math.random() * 0.02), tip.y, tip.z + (Math.random() - 0.5) * 0.02), (nostril.x - tip.x) * sp, (nostril.y - tip.y) * sp, (nostril.z - tip.z) * sp, 0.32); }
      else s.puffs.emit(tmpV.set(tip.x, tip.y + 0.004, tip.z), (Math.random() - 0.5) * 0.12, 0.02 + Math.random() * 0.06, (Math.random() - 0.5) * 0.12, 0.5);
    }
  }
  s.puffs.update(dt);
  // --- neus: opblazen tijdens het snuiven, BOING bij de snap, pulseren bij snuf-snuf, leeglopen ---
  let nt = 1;
  if (T > SN.look) nt = 1.25 * sst(SN.look, SN.bend, T) + (1 - sst(SN.look, SN.bend, T));
  if (T > SN.bend) nt = 1.25 + 1.2 * s.u + Math.sin(t * 24) * 0.05 * s.u;
  if (T > SN.snort) nt = 1.85;
  if (T > SN.snap + 0.1) nt = 1.7;
  if (T > SN.sniffs) nt = 1.5;
  if (T > SN.wipe) nt = 1.35;
  if (T > SN.shake) nt = 1.3 - 0.1 * sst(SN.shake, SCENE_TIME, T);
  if (T > SN.snort && once('snap')) { s.nv += 16; audio.sfx('bounce'); g.shake = Math.max(g.shake, 0.18); s.cut = 1; }
  if (T > 5.43 && once('sn1')) { s.nv += 7; audio.sfx('spit'); nostrilPuff(s, ch); }
  if (T > 5.7 && once('sn2')) { s.nv += 8; audio.sfx('spit'); nostrilPuff(s, ch); }
  noseSpring(s, nt, dt);
  const q = clamp(s.nv * 0.035, -0.35, 0.35);
  let sx = s.ns * (1 - q * 0.45), sy = s.ns * (1 - q * 0.35), sz = s.ns * (1 + q);
  const kwp = sst(SN.sniffs, SN.sniffs + 0.1, T) * (1 - sst(SN.wipe - 0.1, SN.wipe, T));     // afvegen: neus plat naar opzij
  sx *= 1 + 0.25 * kwp; sz *= 1 - 0.2 * kwp;
  if (T > SN.wipe && T < SN.shake) { const tau = T - SN.wipe; const wob = Math.sin(tau * 2 * Math.PI * 7 - 0.6) * 0.18 * Math.sin(Math.min(1, tau / 0.55) * Math.PI); sx *= 1 + wob; sy *= 1 - wob * 0.5; }
  s.red += ((T > SN.bend ? 0.2 + 0.6 * s.u : 0) + (T > SN.snort ? 0.75 - 0.35 * sst(SN.snort, SCENE_TIME, T) : 0) - s.red) * (1 - Math.exp(-dt * 5));
  ch.setNose(sx, sy, sz, s.red);
  // --- pose voor de volgende update ---
  s.pose = sniffPose(s, T, t);
  // --- geluiden / tekst / effecten ---
  if (T > 0.8 && once('psst')) showSay('Snuf', 'Psst… niemand kijkt toch?', false);
  if (T > SN.look && once('hide1')) hideSay();
  if (T > SN.bend && once('snort')) { audio.sfx('sniff'); showSay('Snuf', 'SNNNNNNRRRRRFFF!!!', false); }
  if (T > SN.bend + 0.55 && once('snort2')) audio.sfx('sniff');
  if (T > SN.snap && once('snf')) showSay('Snuf', 'snf! snf!', false);
  if (T > SN.wipe && once('shake')) { audio.sfx('whoosh'); hideSay(); }
  if (T > SN.shake && once('strak')) {
    g.shake = 0.5; flashWhite();
    showSay('Snuf', TX().sn_strak, false);
    g.sparkles?.burst?.(tmpV.copy(root.position).setY(root.position.y + 0.9), 70, [0xffffff, 0xff5ad8, 0xffd84a, 0x5fffd0]);
  }
  if (T > SCENE_TIME) endSniffScene(g, s, p);
}
const _sQv = new THREE.Vector3();
function nostrilPuff(s, ch) {
  for (const k of ['nostrilL', 'nostrilR']) {
    const n = ch.getAnchor(k, _sQv);
    for (let i = 0; i < 7; i++) s.puffs.emit(n, (Math.random() - 0.5) * 0.35 + s.fwd.x * 0.25, -0.05 + Math.random() * 0.15, (Math.random() - 0.5) * 0.35 + s.fwd.z * 0.25, 0.45);
  }
}
const _fogBase = new THREE.Color(), _tmpC = new THREE.Color();
function updateSniff(dt, t) {
  const g = game, s = g?.sniff; if (!s) return;
  const p = g.player, near = sniffNear(g);
  const sb = $('sniffB'); if (sb.hidden === near) sb.hidden = !near;
  const tk = $('takeB'); if (tk.hidden === near) tk.hidden = !near;
  if (near && input.take) { s.ready = false; s.respawn = 0; s.line.visible = false; bagAdd('lijntje'); if (s.bowlTop) s.bowlTop.visible = false; }
  else if (near && input.sniff) {
    if (KIDS()) { s.ready = false; s.respawn = 0; if (s.bowlTop) s.bowlTop.visible = false; p.yaw = Math.atan2(s.spot.x - p.pos.x, s.spot.z - p.pos.z); startSelf(g, 'lijntje'); }
    else startSniffScene(g, s, p);
  }
  input.sniff = false; input.take = false;
  if (s.anim >= 0) sniffScene(dt, t);
  if (!s.ready && s.anim < 0) { s.respawn += dt; if (s.respawn > SNIFF_RESPAWN) { s.respawn = 0; s.ready = true; s.line.visible = !KIDS(); if (s.bowlTop) s.bowlTop.visible = true; s.line.position.x = -LINE_HALF; s.line.scale.x = LINE_HALF * 2; } }
  if (g.trip > 0) {
    g.trip -= dt;
    // regenboog-spoor achter Snuf
    if (Math.random() < 0.9) g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.4, p.pos.z), 2, [0xff5ad8, 0xffd84a, 0x5fffd0, 0x7a8cff]);
    const hue = (t * 0.25) % 1;
    g.scene.fog?.color.setHSL(hue, 0.6, 0.16);
    g.heroLight.color.setHSL((hue + 0.5) % 1, 0.9, 0.7); g.heroLight.intensity = 10;
    $('tripChip').textContent = TX().tripChip + Math.ceil(g.trip) + 's';
    // strak staan: Snuf trilt en schokt, de wereld bonkt mee
    p.ch.root.position.x += (Math.random() - 0.5) * 0.05; p.ch.root.position.z += (Math.random() - 0.5) * 0.05;
    p.ch.root.rotation.z = Math.sin(t * 38) * 0.05;
    if (Math.random() < dt * 1.5) g.shake = Math.max(g.shake, 0.12);
    // neus blijft iets dikker en trekt af en toe (snuf!)
    s.twitch = Math.max(0, (s.twitch || 0) - dt * 5); if (Math.random() < dt * 0.5) s.twitch = 1;
    const nk = Math.min(1, (TRIP_TIME - g.trip) / 1.5);
    const tw = s.twitch * Math.sin(s.twitch * 18) * 0.12;
    p.ch.setNose?.((1.2 - 0.1 * nk) * (1 + tw), (1.2 - 0.1 * nk) * (1 - tw * 0.5), (1.2 - 0.1 * nk) * (1 + tw), 0.4 - 0.15 * nk);
    if (g.trip <= 0 && !promoteDose(g, 'trip')) endTrip();
  }
  if (g.down > 0) {
    g.down -= dt;
    // downer: hangend, traag, alles grauw
    const dk = g.downK || 0;
    p.ch.root.rotation.order = 'YXZ'; p.ch.root.rotation.x = (KIDS() ? 0.08 : 0.22 + 0.12 * dk) + Math.sin(t * 0.8) * (0.04 + 0.05 * dk); p.ch.root.rotation.z = Math.sin(t * 0.6) * (0.04 + 0.08 * dk);
    $('tripChip').textContent = TX().downChip + Math.ceil(g.down) + 's';
    const k = Math.min(1, Math.max(0, g.down / DOWN_TIME));
    p.ch.setNose?.(1 + 0.08 * k, 1 + 0.08 * k, 1 + 0.08 * k, KIDS() ? 0 : 0.45 * k);   // pijnlijk rode neus die langzaam bijtrekt
    if (g.down <= 0) endDown();
  }
  if (s.anim < 0 && !(g.down > 0) && !(g.trip > 0) && p.ch.root.rotation.x) { p.ch.root.rotation.x = 0; p.ch.root.rotation.z = 0; }
}
// camera tijdens de snuif-scène: zijshot → inzoomen tot extreme close-up laag over het tafelblad → cut naar voren → whip naar wijd
const _cL = new THREE.Vector3(), _cP = new THREE.Vector3();
function sniffCamera(dt) {
  const s = game.sniff, c = game.camera, T = s.anim, ch = game.player.ch;
  sniffShots(s, _shots);
  const head = ch.getAnchor('head', _cL), nose = ch.getAnchor('nose', tmpV3);
  let fov = 46, rate = 5, lookRate = 7;
  const P = _cP;
  if (T < SN.look) {
    // medium zijshot, langzaam inschuiven
    P.copy(_shots.side).addScaledVector(s.dirS, -0.3 * sst(SN.walk * 0.5, SN.look, T)).setY(0.88 - 0.08 * sst(0, SN.look, T));
    _sA.copy(head).lerp(_sB.copy(s.spot).setY(0.5), 0.35).setY(0.62);
    rate = T < SN.walk ? 3.5 : 4;
  } else if (T < SN.snort) {
    // push-in naar een extreme close-up: neus + briefje + lijn, laag over het tafelblad
    const k = sst(SN.look, SN.bend + 0.05, T);
    P.copy(_shots.side).addScaledVector(s.dirS, -0.3).setY(0.8).lerp(_shots.close, k);
    P.addScaledVector(s.fwd, 0.14 * s.u).addScaledVector(s.dirS, 0.22 * s.u);   // meeschuiven met het hoofd, iets terug als de neus groeit
    _sA.copy(s.note.position).lerp(nose, 0.5 + 0.2 * k);
    _sA.y = Math.max(_sA.y, LINE_Y + 0.03) + 0.02 * k;
    fov = 46 - 6 * k; rate = 3 + 5 * k; lookRate = 6 + 6 * k;
  } else if (T < SN.shake) {
    // CUT: medium front-shot over de tafel heen, op het hoofd
    P.copy(_shots.front);
    _sA.copy(head).lerp(nose, 0.4); _sA.y += 0.04;
    fov = 44; rate = 6; lookRate = 10;
  } else {
    // whip naar een wijder shot voor het STRAK-moment
    P.copy(_shots.wide);
    _sA.copy(head).setY(head.y - 0.08);
    fov = 50; rate = 9; lookRate = 12;
  }
  // nooit door muren / meubels: richting het kijkpunt schuiven tot het vrij is
  for (let i = 0; i < 10 && !sniffCamFree(s, P); i++) P.lerp(_sA, 0.15);
  if (s.dbgCam) { P.fromArray(s.dbgCam.p); _sA.fromArray(s.dbgCam.l); fov = s.dbgCam.fov || 50; s.cut = 1; }   // test-hook
  if (s.cut) { s.cut = 0; cam.pos.copy(P); cam.look.copy(_sA); c.fov = fov; }
  else { cam.pos.lerp(P, 1 - Math.exp(-dt * rate)); cam.look.lerp(_sA, 1 - Math.exp(-dt * lookRate)); }
  c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 6)); c.updateProjectionMatrix();
  c.position.copy(cam.pos);
  if (game.shake > 0) { c.position.x += (Math.random() - 0.5) * game.shake * 0.25; c.position.y += (Math.random() - 0.5) * game.shake * 0.25; }
  c.lookAt(cam.look);
}
function startTrip() {
  const g = game; if (g.trip > 0) (g.extra ||= []).push({ kind: 'trip', k: null, t: TRIP_TIME }); else g.trip = TRIP_TIME; noteUse(g, 'trip'); g._fogSaved ??= g.scene.fog?.color.clone();
  audio.sfx('trip'); audio.setTrip?.(KIDS() ? 'happy' : 'trip'); hideSay(); clearHint();
  $('c').classList.remove('tripFade'); $('c').classList.add('trip');
  $('tripChip').hidden = false;
  toast(TX().tripToast, 1800);
  g.sparkles?.burst?.(tmpV.copy(g.player.pos).setY(g.player.pos.y + 1), 90, [0xff5ad8, 0xffd84a, 0x5fffd0, 0x7a8cff, 0xffffff]);
  setTimeout(() => { if (game === g && g.trip > 0) say('Snuf', TX().tripSay, 3400); }, 1200);
}
function endTrip() {
  const g = game; g.trip = 0; audio.sfx('tripEnd');
  stopTripVisuals(true);
  if (g._fogSaved) g.scene.fog?.color.copy(g._fogSaved);
  g.heroLight.color.set(0x8890b0); g.heroLight.intensity = 3;
  // en dan… de downer
  { const H = heavyness(g); if (!startAfter(g, 'down', Math.min(KIDS() ? 14 : 60, (KIDS() ? 10 : DOWN_TIME) * H), afterK(H))) return; }
  toast(TX().downToast, 1800);
  setTimeout(() => { if (game === g && g.down > 0) say('Snuf', TX().downSay, 2800); }, 1500);
}
function endDown() {
  const g = game; g.down = 0; audio.setTrip?.('none');
  $('c').classList.remove('down', 'dip'); $('tripChip').hidden = true; $('tripChip').classList.remove('down');
  g.heroLight.color.set(0xffd6ff); g.heroLight.intensity = 6;
  g.player.ch.root.rotation.x = 0; g.player.ch.root.rotation.z = 0; g.player.ch.setNose?.(1, 1, 1, 0);
  toast(TX().downEnd, 1500);
}
function flashWhite() { const h = $('hurt'); h.style.boxShadow = 'inset 0 0 0 100vmax #ffffffcc'; h.style.opacity = 1; setTimeout(() => { h.style.opacity = 0; setTimeout(() => h.style.boxShadow = '', 300); }, 160); }
function stopTripVisuals(keepChip) {
  const c = $('c');
  if (!keepChip) { c.classList.remove('down', 'dip'); $('tripChip').classList.remove('down'); if (game) game.down = 0; audio.setTrip?.('none'); }
  if (c.classList.contains('trip')) { c.classList.remove('trip'); c.classList.add('tripFade'); setTimeout(() => c.classList.remove('tripFade'), 2100); }
  if (!keepChip) { $('tripChip').hidden = true; game?.player?.ch?.setNose?.(1, 1, 1, 0); }
  if (game?.camera) resize();
}
function tripCamera(dt, t) {
  const g = game; if (!g || !(g.trip > 0)) return;
  const k = Math.min(1, g.trip / 2, (TRIP_TIME - g.trip) / 1.5);   // zacht in en uit
  g.camera.fov = fovFor(innerWidth / innerHeight) + Math.sin(t * 2.3) * 7 * k;
  g.camera.updateProjectionMatrix();
  g.camera.rotateZ(Math.sin(t * 1.1) * 0.06 * k);
}

// ---------- Pillen-Pim: de dealer in het dorp (18+, verzonnen magische pillen) ----------
const PILLS = {
  blauw: { kleur: '#4aa8ff', css: 'hue-rotate(-25deg) saturate(1.5)' },
  roze:  { kleur: '#ff6ad5', css: 'saturate(1.8) hue-rotate(35deg) brightness(1.08)' },
  groen: { kleur: '#5fff8a', css: 'saturate(1.4) hue-rotate(80deg)' },
};
// naam + uitleg hangen af van de modus (pil of toversnoepje)
for (const k in PILLS) Object.defineProperties(PILLS[k], { naam: { get: () => TX().pills[k][0] }, uitleg: { get: () => TX().pills[k][1] } });
const PILL_TIME = 30, PILL_PRICE = 2;
function setupDealer(g) {
  const v = g.village; if (!v) return;
  // rustig steegje: vrije plek in het dorp, niet te dicht bij het plein of de intro-plek
  const cands = [[-34, 58], [-38, 34], [34, 56], [-26, 70], [38, 40], [-44, 20], [24, 74]];
  let spot = null;
  for (const [x, z] of cands) {
    if (v.contains && !v.contains(x, z)) continue;
    const free = !(g.level.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl'
      ? Math.hypot(x - q.x, z - q.z) < q.r + 1.6
      : x > q.min.x - 1.6 && x < q.max.x + 1.6 && z > q.min.z - 1.6 && z < q.max.z + 1.6));
    if (free) { spot = new THREE.Vector3(x, v.groundHeight ? v.groundHeight(x, z) : 0, z); break; }
  }
  if (!spot) return;
  const n = makeNpc(g.scene, {
    name: TX().dealer, position: spot, yaw: Math.atan2(-spot.x, -spot.z),
    hoodie: KIDS() ? 0xff6ad5 : 0x1b1b22, scarf: KIDS() ? 0xffd84a : 0x39ff6a, hair: KIDS() ? 0xffb060 : 0x15151c, shop: true,
    lines: TX().dealerLines.slice(),
  });
  n.ch.update(0, { speed: 0 });
  g.npcs.push(n);
  // klein lampje: groene gloed in het steegje
  const glow = new THREE.PointLight(KIDS() ? 0xff7ad9 : 0x39ff6a, 3, 6, 2); glow.position.set(spot.x, 1.6, spot.z); g.scene.add(glow);
  if (KIDS()) safe(() => candyCart(g, spot));
  g.dealer = n; g.spent = 0; g.bonus = 20;   // 20 bolletjes startkapitaal
}
// snoepkar van Snoep-Sam (kinderversie): roze kar, gestreepte luifel, snoeppotten — achter Sam, weg van het plein
function candyCart(g, spot) {
  const f = _bA.set(-spot.x, 0, -spot.z).normalize(), yaw = Math.atan2(f.x, f.z);
  const C = new THREE.Vector3().copy(spot).addScaledVector(f, -1.3);
  const grp = new THREE.Group(); grp.position.copy(C); grp.rotation.y = yaw; g.scene.add(grp);
  const parts = [];
  parts.push(bCol(new THREE.BoxGeometry(1.5, 0.7, 0.7).translate(0, 0.65, 0), 0xff8ad0));
  parts.push(bCol(new THREE.BoxGeometry(1.56, 0.06, 0.76).translate(0, 1.02, 0), 0xffffff));
  parts.push(bCol(new THREE.BoxGeometry(1.52, 0.08, 0.72).translate(0, 0.32, 0), 0xffffff));
  for (const e of [-1, 1]) {
    parts.push(bCol(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 14).rotateZ(Math.PI / 2).translate(e * 0.55, 0.26, 0.38), 0xffd84a));
    parts.push(bCol(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10).rotateZ(Math.PI / 2).translate(e * 0.55, 0.26, 0.4), 0xff5ad8));
    for (const z of [-0.3, 0.3]) parts.push(bCol(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6).translate(e * 0.72, 1.5, z), 0xffffff));
  }
  // snoeppotten met gekleurde snoepjes
  [[-0.45, 0xff5ad8], [0, 0x5fffd0], [0.45, 0xffd84a]].forEach(([x, c]) => {
    for (let i = 0; i < 7; i++) parts.push(bCol(new THREE.SphereGeometry(0.035, 7, 5).translate(x + (i % 3 - 1) * 0.05, 1.1 + (i / 3 | 0) * 0.05, 0.1 + (i % 2) * 0.04), c));
  });
  const body = new THREE.Mesh(bMerge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x2a1020 }));
  body.castShadow = true; grp.add(body);
  const jars = new THREE.Mesh(bMerge([-0.45, 0, 0.45].map(x => new THREE.CylinderGeometry(0.11, 0.11, 0.2, 12).translate(x, 1.15, 0.12).toNonIndexed())),
    new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false }));
  grp.add(jars);
  // gestreepte luifel (canvas-textuur)
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 16; const x = cv.getContext('2d');
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#ff4d8d'; x.fillRect(i * 16, 0, 16, 16); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const awn = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.95), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.7 }));
  awn.rotation.x = -Math.PI / 2 + 0.25; awn.position.set(0, 2.02, 0.05); grp.add(awn);
  const L2W = (lx, lz) => _bB.set(lx, 0, lz).applyAxisAngle(_bUp, yaw).add(C);
  const xs = [], zs = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { L2W(a * 0.8, b * 0.45); xs.push(_bB.x); zs.push(_bB.z); }
  g.level.colliders.push({ type: 'box', min: new THREE.Vector3(Math.min(...xs), C.y, Math.min(...zs)), max: new THREE.Vector3(Math.max(...xs), C.y + 1.05, Math.max(...zs)), tag: 'candyCart' });
}
function wallet(g) { return Math.max(0, g.stats.orbs + (g.bonus || 0) - (g.spent || 0)); }
function openShop(n) {
  if (n?.shop === 'legend') return legend.openLegendShop(n);
  const g = game, w = wallet(g);
  $('shopW').textContent = 'Je hebt ' + w + ' bolletje' + (w === 1 ? '' : 's') + '.';
  $('shopList').innerHTML = '';
  const bar = n?.shop === 'bar'; shopOwner = n?.name || TX().dealer; $('shopH').textContent = shopOwner;
  for (const [k, p] of Object.entries(PILLS)) {
    if (!!p.drink !== bar || p.legend) continue;
    const b = document.createElement('button'); b.className = 'big alt pillB';
    b.innerHTML = '<i style="background:' + p.kleur + '"></i><span></span>';
    b.querySelector('span').textContent = p.naam + ' — ' + p.uitleg + ' (' + PILL_PRICE + ')';
    b.disabled = w < PILL_PRICE;
    b.onclick = () => { audio.sfx('click'); buyPill(k); };
    $('shopList').appendChild(b);
  }
  $('shopMsg').textContent = bar ? (w < PILL_PRICE ? TX().barBroke : TX().barAsk) : (w < PILL_PRICE ? TX().shopBroke : TX().shopAsk);
  shopBar = bar;
  $('shop').hidden = false; state = 'shop';
}
function closeShop(msg) {
  $('shop').hidden = true; if (state === 'shop') state = 'play';
  input.jump = input.talk = false;
  if (msg) say(shopOwner || TX().dealer, msg, 2800);
}
let shopOwner = '', shopBar = false;
$('shopClose').onclick = () => { audio.sfx('click'); closeShop(shopBar ? TX().barClose : TX().shopClose); };
function buyPill(k) {
  const g = game; if (wallet(g) < PILL_PRICE) return;
  g.spent += PILL_PRICE; closeShop(PILLS[k].drink ? TX().barBought : TX().shopBought); bagAdd(k); if (PILLS[k].drink) audio.sfx('clink');
}
function takePill(k) {
  const g = game, p = PILLS[k]; g.pills ||= {};
  if (g.pills[k] > 0) (g.extra ||= []).push({ kind: 'pill', k, t: p.time || PILL_TIME }); else g.pills[k] = p.time || PILL_TIME;
  noteUse(g, 'pill');
  if (p.legend) { legend.onTake(k); toast(p.naam + '!', 1600); return; }
  audio.sfx('orb'); audio.sfx('trip');
  g.sparkles?.burst?.(tmpV.copy(g.player.pos).setY(g.player.pos.y + 1), 60, [parseInt(p.kleur.slice(1), 16), 0xffffff]);
  toast(p.naam + '!', 1600);
  if (p.drink) setTimeout(() => audio.sfx('hiccup'), 600);
  setTimeout(() => { if (game === g && g.pills?.[k] > 0) say('Snuf', p.drink ? TX().drinkSays[k][Math.random() * TX().drinkSays[k].length | 0] : TX().pillSays[k], 3000); }, 900);
}
// pillen/snoepjes lopen los van elkaar af (stapelen kan); na afloop een kater die zwaarder wordt met elk gebruik + combo
function updatePill(dt, t) {
  const g = game; if (!g) return;
  g.pills ||= {};
  for (const k in g.pills) {
    g.pills[k] -= dt;
    if (Math.random() < 0.5) g.sparkles?.burst?.(tmpV.set(g.player.pos.x, g.player.pos.y + 0.3, g.player.pos.z), 1, [parseInt(PILLS[k].kleur.slice(1), 16)]);
    if (k === 'roze' && Math.random() < dt * 0.5) audio.sfx('talk', { pitch: 1.8 + Math.random() });
    if (g.pills[k] <= 0 && !promoteDose(g, 'pill', k)) {
      delete g.pills[k];
      const H = heavyness(g);
      if (startAfter(g, 'kater', Math.min(60, 10 * H), afterK(H))) { toast(TX().katerToast, 1400); if (PILLS[k].drink) setTimeout(() => { if (game === g && g.kater > 0) say('Snuf', pickT('drinkKater'), 2800); }, 1200); }
    }
  }
  if (g.kater > 0) { g.kater -= dt; if (g.kater <= 0) { g.kater = 0; g.katerK = 0; } }
}

// ---------- De blowhoek (18+): Blowende Bas en zijn maten ----------
// Achter in het dorp zitten drie paddenstoelmannetjes rond een gloeiend vuurschaaltje een jointje door te geven,
// naast een plantenbak met wietplantjes en een boombox met een loom dub-lusje. Bas vraagt "Eeyyy… moet je?" →
// 'flinke hijs'-scène (haal, vasthouden, ENORME wolk, hoesten) → alles rekt helemaal uit → HIGH (35 s: geen hartjes
// verliezen, stemmen horen, gezichten zien, rook over het scherm) → trek in besjes (8 s) → 60 s eerst even landen.
const HIGH_TIME = 35, MUNCH_TIME = 8, HIJS_CD = 60, HIJS_TIME = 8.4;
const HJ = { walk: 0.75, take: 1.3, mouth: 2.0, drag: 2.1, dragEnd: 4.35, blow: 5.45, blowEnd: 6.35, cough: 6.1, line: 6.5, stretch: 6.55 };
const CYC = 7.4;   // één rondje jointje-doorgeven in de kring (s)
const _bA = new THREE.Vector3(), _bB = new THREE.Vector3(), _bC = new THREE.Vector3(), _bD = new THREE.Vector3(), _bE = new THREE.Vector3(),
  _bF = new THREE.Vector3(), _bR = new THREE.Vector3(), _bUp = new THREE.Vector3(0, 1, 0), _bZ = new THREE.Vector3(0, 0, 1),
  _bQ = new THREE.Quaternion(), _bQ2 = new THREE.Quaternion(), _bV2 = new THREE.Vector2();

// ---- geometrie-hulpjes: kleur per vertex + samenvoegen (1 draw call per materiaal) ----
function bCol(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose();
  const c = typeof hex === 'function' ? null : new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3), P = g.attributes.position.array;
  for (let i = 0; i < n; i++) {
    const cc = c || hex(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], _tmpC);
    a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const bAt = (geo, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => { geo.scale(s, s, s); geo.rotateX(rx); geo.rotateZ(rz); geo.rotateY(ry); geo.translate(x, y, z); return geo; };
function bMerge(list) { const m = mergeGeometries(list); for (const g of list) g.dispose(); return m; }

// gezaagd blaadje (lancetvorm met zaagtandjes), basis in de oorsprong, wijst naar +Y
function leafletGeo(L, W) {
  const sh = new THREE.Shape(), n = 7, w = y => W * Math.sin(Math.PI * Math.pow(Math.min(1, y / L), 0.72));
  sh.moveTo(0, 0);
  for (let i = 1; i <= n; i++) { const y1 = L * (i - 0.45) / (n + 0.5), y2 = L * i / (n + 0.5); sh.lineTo(w(y1) * 0.78, y1); sh.lineTo(w(y2) * 1.04, Math.min(L, y2 + L * 0.03)); }
  sh.lineTo(0, L);
  for (let i = n; i >= 1; i--) { const y1 = L * (i - 0.45) / (n + 0.5), y2 = L * i / (n + 0.5); sh.lineTo(-w(y2) * 1.04, Math.min(L, y2 + L * 0.03)); sh.lineTo(-w(y1) * 0.78, y1); }
  return new THREE.ShapeGeometry(sh, 1);
}
// het bekende 7-vingerige waaierblad; ligt na afloop bijna plat (bovenkant omhoog), wijst naar −Z, punten hangen iets
function fanLeafGeo(tipHex) {
  const ang = [-1.38, -0.92, -0.46, 0, 0.46, 0.92, 1.38], len = [0.36, 0.6, 0.85, 1, 0.85, 0.6, 0.36];
  const parts = ang.map((a, k) => leafletGeo(0.3 * len[k], 0.045 * (0.65 + 0.35 * len[k])).rotateZ(-a).toNonIndexed());
  parts.push(new THREE.BoxGeometry(0.01, 0.09, 0.005).translate(0, -0.045, 0).toNonIndexed());   // steeltje
  const g = mergeGeometries(parts); for (const p of parts) p.dispose();
  const P = g.attributes.position.array;
  for (let i = 0; i < P.length; i += 3) { const r2 = P[i] * P[i] + P[i + 1] * P[i + 1]; P[i + 2] -= 1.1 * r2; }   // punten hangen
  g.rotateX(-Math.PI / 2 + 0.45); g.computeVertexNormals();
  const base = new THREE.Color(0x1c6a22), tip = new THREE.Color(tipHex);
  return bCol(g, (x, y, z, o) => o.copy(base).lerp(tip, Math.min(1, Math.hypot(x, z) / 0.28)));
}
// één wietplant: stengel, paren waaierbladeren die naar boven kleiner worden, paars getinte toppen
function plantGeos(H, seed, fan, fanP, out) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  out.push(bCol(new THREE.CylinderGeometry(0.011, 0.02, H, 5).translate(0, H / 2, 0), 0x3d7a2a));
  let i = 0;
  for (let y = 0.1 * H; y < H * 0.92; y += 0.11 * H, i++) {
    const k = y / H, s = 1.25 - 0.75 * k, src = k > 0.66 ? fanP : fan;
    for (const side of [0, Math.PI]) out.push(src.clone().scale(s, s, s).rotateY(side + i * 1.57 + rnd() * 0.4).translate(0, y, 0));
    if (k > 0.5) {   // zijtopjes
      const a = i * 1.57 + 0.8, r = 0.05;
      for (let b = 0; b < 3; b++) out.push(bCol(new THREE.IcosahedronGeometry(0.026 + rnd() * 0.01, 0).translate(Math.sin(a) * r, y + 0.03 + b * 0.03, Math.cos(a) * r), rnd() < 0.5 ? 0x9a5ad8 : 0x76b54e));
    }
  }
  // top-kola: trosje paars-groene bolletjes met oranje haartjes
  for (let b = 0; b < 14; b++) {
    const yy = H - 0.06 + b * 0.017, rr = 0.045 * (1 - b / 16);
    out.push(bCol(new THREE.IcosahedronGeometry(0.026 + rnd() * 0.01, 0).translate((rnd() - 0.5) * rr * 2, yy, (rnd() - 0.5) * rr * 2), [0x9a5ad8, 0x7cc050, 0xb07ae6, 0x6aa848][b % 4]));
    if (b % 2) out.push(bCol(new THREE.IcosahedronGeometry(0.009, 0).translate((rnd() - 0.5) * 0.07, yy + 0.02, (rnd() - 0.5) * 0.07), 0xff8a2a));
  }
  out.push(fanP.clone().scale(0.45, 0.45, 0.45).rotateY(rnd() * 6).translate(0, H - 0.02, 0));
}

// bloemen- en aardbeienbak (kinderversie): ronde blaadjes, rode aardbeien, vrolijke bloemen
function kidsPlanter(px, pz, out) {
  let seed = 4242; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9; i++) {
    const z = pz - 1.1 + i * 0.27, x = px + (i % 2 ? 0.16 : -0.16);
    if (i % 3 === 1) {   // bloem
      const H = 0.35 + rnd() * 0.3, col = [0xff6ad5, 0xffd84a, 0x9ad8ff, 0xff8a3a][i % 4];
      out.push(bCol(new THREE.CylinderGeometry(0.01, 0.014, H, 5).translate(x, 0.5 + H / 2, z), 0x3d8a2a));
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; out.push(bCol(new THREE.SphereGeometry(0.05, 6, 4).scale(1, 0.35, 0.6).translate(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06).rotateY(rnd()).translate(x, 0.5 + H, z), col)); }
      out.push(bCol(new THREE.SphereGeometry(0.035, 8, 6).translate(x, 0.51 + H, z), 0xfff27a));
      out.push(bCol(new THREE.CircleGeometry(0.06, 7).scale(1, 0.5, 1).rotateX(-1.1).translate(x + 0.04, 0.6, z), 0x4cc24a));
    } else {             // aardbeienplantje
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + rnd(); out.push(bCol(new THREE.CircleGeometry(0.07, 8).rotateX(-1.2).translate(0, 0, -0.06).rotateY(a).translate(x, 0.56 + rnd() * 0.06, z), k % 2 ? 0x4cc24a : 0x3aa83a)); }
      for (let k = 0; k < 3; k++) { const a = rnd() * 6.28; out.push(bCol(new THREE.ConeGeometry(0.03, 0.06, 7).rotateX(Math.PI).translate(x + Math.cos(a) * 0.09, 0.55, z + Math.sin(a) * 0.09), 0xe8243a)); }
    }
  }
}
// vlammetjes-textuur (oranje-geel, zachte rand)
function flameTexture() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const x = cv.getContext('2d');
  const gr = x.createRadialGradient(32, 100, 2, 32, 90, 60); gr.addColorStop(0, 'rgba(255,250,200,1)'); gr.addColorStop(0.3, 'rgba(255,190,60,0.9)'); gr.addColorStop(0.65, 'rgba(255,80,20,0.45)'); gr.addColorStop(1, 'rgba(255,40,0,0)');
  x.fillStyle = gr; x.beginPath(); x.moveTo(32, 4); x.bezierCurveTo(56, 50, 62, 90, 32, 124); x.bezierCurveTo(2, 90, 8, 50, 32, 4); x.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// rook: eigen Points-shader (grootte + alfa per deeltje, zachte wolk-textuur), 1 draw call, vaste buffers
function makeSmoke(scene, N = 340) {
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), siz = new Float32Array(N), alp = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), s0 = new Float32Array(N), s1 = new Float32Array(N), a0 = new Float32Array(N), crl = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1)); geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
  for (const [cx, cy, r, a] of [[32, 34, 26, 0.55], [22, 28, 15, 0.5], [42, 26, 14, 0.5], [30, 42, 16, 0.4], [40, 40, 12, 0.35]]) {
    const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, `rgba(255,255,255,${a})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(cv);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uScale: { value: 300 } },
    vertexShader: 'attribute vec3 aCol; attribute float aSize; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA;\n' +
      'void main(){ vC = aCol; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;\n' +
      ' gl_PointSize = aAlpha > 0.001 ? aSize * uScale / max(0.05, -mv.z) : 0.0; }',
    fragmentShader: 'uniform sampler2D uMap; varying vec3 vC; varying float vA;\n' +
      'void main(){ vec4 t = texture2D(uMap, gl_PointCoord); float a = t.a * vA; if (a < 0.004) discard; gl_FragColor = vec4(vC, a); }',
    transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 8; pts.visible = false; scene.add(pts);
  let next = 0, alive = 0;
  return {
    pts,
    // emit(x,y,z, vx,vy,vz, levensduur, beginGrootte, eindGrootte, alfa, kleur(hex-getal of r,g,b in 0..1), krul)
    emit(px, py, pz, vx, vy, vz, l, sa, sb, a, r = 0.86, gC = 0.85, bC = 0.92, curl = 0.3) {
      const i = next; next = (next + 1) % N;
      pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      col[i * 3] = r; col[i * 3 + 1] = gC; col[i * 3 + 2] = bC;
      life[i] = max[i] = l; s0[i] = sa; s1[i] = sb; a0[i] = a; crl[i] = curl; alp[i] = 0; siz[i] = sa;
      pts.visible = true; alive = 1;
    },
    update(dt, t, camera) {
      if (!alive) return;
      renderer.getDrawingBufferSize(_bV2);
      mat.uniforms.uScale.value = _bV2.y * 0.5 * camera.projectionMatrix.elements[5];
      let any = 0; const dr = Math.exp(-dt * 1.6);
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { alp[i] = 0; continue; }
        life[i] -= dt; any = 1;
        const k = 1 - Math.max(0, life[i]) / max[i], c = crl[i];
        // opstijgen + kringelen (zachte krul rond de verticaal)
        vel[i * 3] = vel[i * 3] * dr + Math.sin(t * 1.7 + i * 1.3) * c * dt; vel[i * 3 + 2] = vel[i * 3 + 2] * dr + Math.cos(t * 1.4 + i * 0.7) * c * dt;
        vel[i * 3 + 1] = vel[i * 3 + 1] * dr + 0.22 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        siz[i] = s0[i] + (s1[i] - s0[i]) * Math.sqrt(k);
        alp[i] = a0[i] * Math.min(1, k * 8) * (1 - k) * (1 - k * 0.3);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aCol.needsUpdate = true;
      if (!any) { alive = 0; pts.visible = false; }
    },
  };
}

// jointje: filter aan de mond-kant (oorsprong), papier loopt naar +Z, gloeiend puntje op het eind
const JOINT_L = 0.2;   // cartoon-maat: goed te zien naast de reuzenneus
let jointGeo = null;
function makeJoint(scene) {
  if (!jointGeo) {
    jointGeo = bMerge([
      bCol(new THREE.CylinderGeometry(0.019, 0.011, JOINT_L, 8, 1).rotateX(Math.PI / 2).translate(0, 0, JOINT_L / 2), 0xf6f2e8),
      bCol(new THREE.CylinderGeometry(0.0115, 0.0115, 0.03, 8, 1).rotateX(Math.PI / 2).translate(0, 0, 0.015), 0xd9b48a),
      bCol(new THREE.ConeGeometry(0.019, 0.016, 8).rotateX(Math.PI / 2).translate(0, 0, JOINT_L + 0.006), 0x3a2a20),
    ]);
    SHARED.add(jointGeo);
  }
  const m = new THREE.Mesh(jointGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5a1a }));
  ember.position.z = JOINT_L + 0.008; m.add(ember);
  if (!glowTex) { glowTex = safe(() => env.makeGlowTexture('rgba(255,200,240,1)', 'rgba(255,80,200,0)')); if (glowTex) SHARED.add(glowTex); }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.z = JOINT_L + 0.008; glow.scale.setScalar(0.09); m.add(glow);
  return { mesh: m, ember, glow, heat: 0.2, tip: new THREE.Vector3(), base: new THREE.Vector3(), D: new THREE.Vector3(0, 1, 0), smokeAcc: 0 };
}
// mondpunt van een karakter (wereld): midden van het mond-mesh, iets naar voren
function mouthOf(ch, out) {
  const m = ch._mouth || (ch._mouth = ch.root.getObjectByName('mouth')?.parent || null);
  if (!m) return ch.getAnchor('noseC', out);
  m.updateWorldMatrix(true, false); out.setFromMatrixPosition(m.matrixWorld);
  return out.addScaledVector(_bF.set(Math.sin(ch.root.rotation.y), 0, Math.cos(ch.root.rotation.y)), 0.035);
}
// richting van het jointje (wereld) voor karakter ch, hand side (+1 = handR, −1 = handL), mondgewicht k (0 = los in de hand)
function jointDir(ch, side, k, out) {
  const y = ch.root.rotation.y, fx = Math.sin(y), fz = Math.cos(y), rx = Math.cos(y) * side, rz = -Math.sin(y) * side;
  const ax = rx * 0.35 + fx * 0.5, ay = 0.78, az = rz * 0.35 + fz * 0.5;           // los: puntje schuin omhoog naar voren/buiten
  const bx = fx * 0.5 + rx * 0.8, by = -0.32, bz = fz * 0.5 + rz * 0.8;        // aan de mond: naar voren en opzij, iets omlaag
  return out.set(ax + (bx - ax) * k, ay + (by - ay) * k, az + (bz - az) * k).normalize();
}
// jointje in de want houden (attach) en zó draaien dat het filter in de mond zit als k = 1
function holdJoint(J, ch, side, k, mouth) {
  const slot = J.mesh.parent; if (!slot) return;
  jointDir(ch, side, k, J.D);
  slot.updateWorldMatrix(true, false);
  const palm = _bA.setFromMatrixPosition(slot.matrixWorld);
  J.base.copy(palm).addScaledVector(J.D, -0.05);
  if (k > 0 && mouth) J.base.lerp(mouth, k);
  J.tip.copy(J.base).addScaledVector(J.D, JOINT_L);
  _bQ.setFromUnitVectors(_bZ, J.D);
  slot.getWorldQuaternion(_bQ2).invert(); J.mesh.quaternion.multiplyQuaternions(_bQ2, _bQ);
  slot.worldToLocal(J.mesh.position.copy(J.base));
}
// gloeiend puntje: hitte 0..1 → kleur + gloed-grootte; rookdraadje uit het puntje
function emberGlow(J, dt, smoke, rate) {
  const h = J.heat;
  J.ember.material.color.setRGB(1, 0.3 + 0.55 * h, 0.08 + 0.4 * h * h);
  J.glow.scale.setScalar(0.08 + 0.3 * h * h + Math.random() * 0.012);
  J.glow.material.opacity = 0.6 + 0.4 * h;
  J.smokeAcc += dt * rate;
  while (J.smokeAcc > 1) { J.smokeAcc -= 1; smoke.emit(J.tip.x, J.tip.y + 0.01, J.tip.z, (Math.random() - 0.5) * 0.03, 0.12 + Math.random() * 0.08, (Math.random() - 0.5) * 0.03, 2.6, 0.03, 0.28, 0.32, 0.85, 0.85, 0.9, 0.5); }
}
// rookwolk uit de mond (richting dir, kracht power)
function exhaleFrom(smoke, m, dir, n, power, big) {
  for (let i = 0; i < n; i++) {
    const sp = power * (0.6 + Math.random() * 0.6);
    smoke.emit(m.x, m.y, m.z, dir.x * sp + (Math.random() - 0.5) * power * 0.6, dir.y * sp + (Math.random() - 0.3) * power * 0.35, dir.z * sp + (Math.random() - 0.5) * power * 0.6,
      big ? 1.4 + Math.random() * 0.8 : 1.8 + Math.random(), big ? 0.12 : 0.05, big ? 0.8 + Math.random() * 0.7 : 0.35 + Math.random() * 0.25, big ? 0.5 : 0.4, 0.9, 0.89, 0.95, 0.6);
  }
}

// pose-object voor poppenspel (zelfde velden als de snuif-scène)
function mkPose() { return { w: 1, gL: [0, 0, 0, 0, 0, 0], gR: [0, 0, 0, 0, 0, 0], wL: new THREE.Vector3(), wR: new THREE.Vector3(), wLw: 0, wRw: 0, lx: 0, lz: 0, tw: 0, udy: 0, hrx: 0, hry: 0, hrz: 0, mo: 0, eye: 1, eyeS: 1, brow: 0, sy: 0 }; }
const set6 = (a, x, y, z, rx, ry, rz) => { a[0] = x; a[1] = y; a[2] = z; a[3] = rx; a[4] = ry; a[5] = rz; };
const mix6 = (a, k, x, y, z, rx, ry, rz) => { a[0] += (x - a[0]) * k; a[1] += (y - a[1]) * k; a[2] += (z - a[2]) * k; a[3] += (rx - a[3]) * k; a[4] += (ry - a[4]) * k; a[5] += (rz - a[5]) * k; };
function resetPose(P) { P.w = 1; P.wLw = P.wRw = 0; P.lx = P.lz = P.tw = P.udy = P.hrx = P.hry = P.hrz = P.mo = P.brow = P.sy = 0; P.eye = 1; P.eyeS = 1; }

// ---- opbouw ----
function setupBlowhoek(g) {
  const v = g.village; if (!v) return;
  // rustig achterhoekje: ver van het plein, de dealer en het snuifhuisje, met ruimte voor kring + plantenbak
  const cands = [[-31, 75], [49, 69], [18, 78], [-41, 21]];
  const dealer = g.dealer?.ch.root.position, h5 = (g.level.interiors || []).find(b => b.id === 'H5');
  const h5c = h5 ? (h5.center || _bA.set((h5.min.x + h5.max.x) / 2, 0, (h5.min.z + h5.max.z) / 2)).clone() : null;
  let C = null;
  for (const [x, z] of cands) {
    if (v.contains && !v.contains(x, z)) continue;
    if (Math.hypot(x, z - 13) < 26 || (dealer && Math.hypot(x - dealer.x, z - dealer.z) < 18) || (h5c && Math.hypot(x - h5c.x, z - h5c.z) < 18)) continue;
    const R = 4.6;
    const free = !(g.level.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl'
      ? Math.hypot(x - q.x, z - q.z) < q.r + R
      : q.min && x > q.min.x - R && x < q.max.x + R && z > q.min.z - R && z < q.max.z + R));
    if (free) { C = new THREE.Vector3(x, v.groundHeight ? v.groundHeight(x, z) : 0, z); break; }
  }
  if (!C) return;
  // de kring kijkt naar het dorp toe (open kant = waar Snuf aankomt)
  const ry = Math.atan2(0 - C.x, 45 - C.z);
  const grp = new THREE.Group(); grp.position.copy(C); grp.rotation.y = ry; g.scene.add(grp);
  const L2W = (x, z, out) => out.set(x, 0, z).applyAxisAngle(_bUp, ry).add(C);
  const gh = (x, z) => (v.groundHeight ? v.groundHeight(x, z) : C.y);

  // --- rekwisieten (1 samengevoegde geometrie, vertex-kleuren) ---
  const props = [];
  // vuurschaaltje op drie pootjes
  props.push(bCol(new THREE.CylinderGeometry(0.44, 0.26, 0.28, 14, 1, true).translate(0, 0.38, 0), 0x3b3438));
  props.push(bCol(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 14).translate(0, 0.24, 0), 0x2a2428));
  props.push(bCol(new THREE.TorusGeometry(0.44, 0.03, 5, 18).rotateX(Math.PI / 2).translate(0, 0.52, 0), 0x55494c));
  for (let i = 0; i < 3; i++) props.push(bCol(new THREE.CylinderGeometry(0.025, 0.02, 0.26, 5).translate(Math.sin(i * 2.09) * 0.2, 0.12, Math.cos(i * 2.09) * 0.2), 0x2a2428));
  // zitplekken rond het vuur (achterkant): boomstammetje, kratje, zitzak
  const seats = [{ a: Math.PI, type: 'log' }, { a: Math.PI - 1.2, type: 'crate' }, { a: Math.PI + 1.2, type: 'bag' }];
  for (const s of seats) {
    s.x = Math.sin(s.a) * 1.55; s.z = Math.cos(s.a) * 1.55; s.yaw = s.a + Math.PI;
    if (s.type === 'log') {
      props.push(bCol(bAt(new THREE.CylinderGeometry(0.15, 0.15, 0.95, 10), s.x, 0.15, s.z, 0, s.yaw, Math.PI / 2), 0x6b4226));
      for (const e of [-1, 1]) props.push(bCol(bAt(new THREE.CylinderGeometry(0.135, 0.135, 0.012, 10), s.x + Math.cos(s.yaw) * e * 0.476, 0.15, s.z - Math.sin(s.yaw) * e * 0.476, 0, s.yaw, Math.PI / 2), 0xd2a06a));
    } else if (s.type === 'crate') {
      props.push(bCol(bAt(new THREE.BoxGeometry(0.5, 0.28, 0.45), s.x, 0.14, s.z, 0, s.yaw), 0xa06e3a));
      for (const y of [0.06, 0.2]) props.push(bCol(bAt(new THREE.BoxGeometry(0.52, 0.035, 0.47), s.x, y, s.z, 0, s.yaw), 0x6e4622));
    } else {
      props.push(bCol(new THREE.SphereGeometry(0.4, 12, 8).scale(1, 0.5, 1).translate(s.x, 0.17, s.z), 0x2e9a4a));
    }
  }
  // extra zitzakken (rood + geel) en een kleedje in rood-geel-groen
  props.push(bCol(new THREE.SphereGeometry(0.38, 12, 8).scale(1, 0.5, 1).translate(-1.9, 0.17, 1.0), 0xd2382a));
  props.push(bCol(new THREE.SphereGeometry(0.36, 12, 8).scale(1, 0.5, 1).translate(2.55, 0.16, 0.2), 0xf2c21a));
  [0xd2382a, 0xf2c21a, 0x2e9a4a].forEach((c, i) => props.push(bCol(new THREE.BoxGeometry(1.3, 0.012, 0.27).translate(-0.2, 0.008, 1.25 + i * 0.27), c)));
  // tweede kratje met een boombox erop
  const bx = 2.35, bz = -1.55;
  props.push(bCol(new THREE.BoxGeometry(0.46, 0.3, 0.4).translate(bx, 0.15, bz), 0x9a6a36));
  props.push(bCol(bAt(new THREE.BoxGeometry(0.44, 0.24, 0.13), bx, 0.42, bz, 0, -0.5), 0x2a2a32));
  for (const e of [-1, 1]) {
    props.push(bCol(bAt(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 14).rotateX(Math.PI / 2).translate(e * 0.125, 0, 0.068), bx, 0.42, bz, 0, -0.5), 0x0e0e12));
    props.push(bCol(bAt(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 10).rotateX(Math.PI / 2).translate(e * 0.125, 0, 0.07), bx, 0.42, bz, 0, -0.5), 0x8a8a96));
    props.push(bCol(bAt(new THREE.BoxGeometry(0.025, 0.07, 0.025).translate(e * 0.14, 0.15, 0), bx, 0.42, bz, 0, -0.5), 0x1a1a20));
  }
  props.push(bCol(bAt(new THREE.BoxGeometry(0.31, 0.025, 0.03).translate(0, 0.19, 0), bx, 0.42, bz, 0, -0.5), 0x1a1a20));
  props.push(bCol(bAt(new THREE.BoxGeometry(0.1, 0.045, 0.01).translate(0, 0.05, 0.068), bx, 0.42, bz, 0, -0.5), 0x3ad8ff));
  // verhoogde houten plantenbak (lange kant langs lokaal Z), gieter ernaast
  const px = -3.2, pz = -0.3;
  for (const e of [-1, 1]) {
    for (const [y, c] of [[0.2, 0x8a5a30], [0.42, 0x9a6838]]) {
      props.push(bCol(new THREE.BoxGeometry(0.06, 0.2, 2.6).translate(px + e * 0.45, y, pz), c));
      props.push(bCol(new THREE.BoxGeometry(0.9, 0.2, 0.06).translate(px, y, pz + e * 1.28), c));
    }
    for (const f of [-1, 1]) props.push(bCol(new THREE.BoxGeometry(0.1, 0.6, 0.1).translate(px + e * 0.46, 0.3, pz + f * 1.29), 0x6a4222));
  }
  props.push(bCol(new THREE.BoxGeometry(0.86, 0.05, 2.5).translate(px, 0.49, pz), 0x3a2414));
  const wx = -2.45, wz = 1.15;
  props.push(bCol(new THREE.CylinderGeometry(0.09, 0.1, 0.18, 12).translate(wx, 0.09, wz), 0x3aa8c8));
  props.push(bCol(new THREE.CylinderGeometry(0.012, 0.02, 0.24, 6).rotateZ(-0.9).translate(wx + 0.16, 0.16, wz), 0x3aa8c8));
  props.push(bCol(new THREE.TorusGeometry(0.07, 0.012, 5, 10, Math.PI).translate(wx, 0.18, wz), 0x2a88a8));
  const propMesh = new THREE.Mesh(bMerge(props), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  propMesh.castShadow = propMesh.receiveShadow = true; grp.add(propMesh);

  // --- de plantjes (1 samengevoegde geometrie, dubbelzijdig, licht zelf-gloeiend zodat ze 's nachts goed te zien zijn) ---
  const plants = [];
  if (KIDS()) kidsPlanter(px, pz, plants);
  else {
    const fan = fanLeafGeo(0x6ee04f), fanP = fanLeafGeo(0x9a62d8);
    [[-0.95, 1.2], [-0.45, 1.0], [0.05, 1.35], [0.55, 1.05], [1.0, 1.25]].forEach(([o, H], i) => {
      const list = []; plantGeos(H, 1234 + i * 977, fan, fanP, list);
      const m = bMerge(list); m.translate(px + (i % 2 ? 0.14 : -0.14), 0.5, pz + o); plants.push(m);
    });
    fan.dispose(); fanP.dispose();
  }
  const plantMesh = new THREE.Mesh(bMerge(plants), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x0e3a12, emissiveIntensity: 1 }));
  plantMesh.castShadow = true; grp.add(plantMesh);

  // --- gloeiende kooltjes + vlammetjes ---
  const coals = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.08 + (i % 3) * 0.07; coals.push(bCol(new THREE.IcosahedronGeometry(0.07 + (i % 2) * 0.03, 0).translate(Math.sin(a) * r, 0.31, Math.cos(a) * r), i % 3 ? 0xff5a1a : 0xffb03a)); }
  grp.add(new THREE.Mesh(bMerge(coals), new THREE.MeshBasicMaterial({ vertexColors: true })));
  const flame = new THREE.Mesh(bMerge([new THREE.PlaneGeometry(0.5, 0.8).translate(0, 0.4, 0).toNonIndexed(), new THREE.PlaneGeometry(0.5, 0.8).translate(0, 0.4, 0).rotateY(Math.PI / 2).toNonIndexed()]),
    new THREE.MeshBasicMaterial({ map: flameTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  flame.position.y = 0.3; flame.renderOrder = 6; grp.add(flame);
  const fireLight = new THREE.PointLight(0xff8a3a, 3, 8, 1.6); fireLight.position.set(0, 0.9, 0); grp.add(fireLight);

  // --- botsingen (wereld) ---
  const cols = [];
  const cyl = (lx, lz, r, h, tag) => { L2W(lx, lz, _bA); cols.push({ type: 'cyl', x: _bA.x, z: _bA.z, r, y0: C.y, y1: C.y + h, tag }); };
  cyl(0, 0, 0.5, 0.5, 'blowFire');
  for (const s of seats) cyl(s.x, s.z, 0.42, 0.3, 'blowSeat');
  cyl(-1.9, 1.0, 0.38, 0.3, 'blowSeat'); cyl(2.55, 0.2, 0.36, 0.3, 'blowSeat'); cyl(bx, bz, 0.34, 0.55, 'blowBox');
  { // plantenbak = box in wereld (AABB van de gedraaide bak)
    const xs = [], zs = []; for (const e of [-1, 1]) for (const f of [-1, 1]) { L2W(px + e * 0.5, pz + f * 1.33, _bA); xs.push(_bA.x); zs.push(_bA.z); }
    cols.push({ type: 'box', min: new THREE.Vector3(Math.min(...xs), C.y, Math.min(...zs)), max: new THREE.Vector3(Math.max(...xs), C.y + 0.55, Math.max(...zs)), tag: 'blowPlanter' });
  }
  g.level.colliders.push(...cols);

  // --- de drie maten in de kring ---
  const looks = [{ hoodie: 0xc8402a, scarf: 0xf2c21a, hair: 0x2a1a10 }, { hoodie: 0x2a8a5a, scarf: 0xd2382a, hair: 0xe8b060 }, { hoodie: 0x6a4acf, scarf: 0x3ad8a0, hair: 0x1a1a22 }];
  const sitters = seats.map((s, i) => {
    const ch = createCharacter({ ...looks[i], name: 'Maat' + i });
    L2W(s.x * 0.97, s.z * 0.97, ch.root.position); ch.root.position.y = gh(ch.root.position.x, ch.root.position.z) + (s.type === 'bag' ? 0.02 : 0.05);
    ch.root.rotation.y = ry + s.yaw; g.scene.add(ch.root);
    return { ch, pose: mkPose(), actor: makeActor(ch.root), laughT: 0, laughNext: 4 + i * 3 + Math.random() * 5, coughT: 0, ph: i * 2.1 };
  });
  // Blowende Bas: praatbaar, staat rechtsvoor bij de kring
  const basPos = L2W(1.55, 1.05, new THREE.Vector3()); basPos.y = gh(basPos.x, basPos.z);
  const bas = makeNpc(g.scene, { name: TX().bas, position: basPos, yaw: ry, hoodie: 0x3a7a2a, scarf: 0xf2c21a, hair: 0x2a1a0a });
  bas.linesFn = () => basLines(g); bas.onEnd = n => { if (canHijs(g) || canTake(g)) openBlow(n); };
  bas.lines = basLines(g);
  bas.ch.update(0, { speed: 0 });
  g.npcs.push(bas);
  const smoke = makeSmoke(g.scene);
  const K = KIDS(), jA = K ? null : makeJoint(), jB = K ? makeMallow() : makeJoint();
  if (K) for (const s of sitters) { s.mallow = makeMallow(); s.ch.attach('handR', s.mallow.mesh); }
  else sitters[0].ch.attach('handR', jA.mesh);
  bas.ch.attach('handR', jB.mesh);
  g.blow = {
    C, ry, grp, flame, fireLight, sitters, bas, smoke, jA, jB, holder: 0, cyc: 0, jBowner: 'bas', basPose: mkPose(), basToke: 6,
    anim: -1, pose: null, walk: 0, rootPos: null, curYaw: 0, cd: 0, visits: 0, hazeT: 0, stretch: 0, stretchK: 0, chillT: 0, cssT: '',
    faces: null, whispT: 0, voiceT: 0, faceT: 0, sayT: 0, pulseT: 0, puffT: 0,
    lx: new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)), fz: new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)),
  };
  g.high = 0; g.munch = 0;
}
// Lichte 'blowhoek' zonder kring/Bas: alleen rook + HIGH-toestand, zodat de rugzak-joint / reuzen-marshmallow
// overal werkt (race-parcours, hele bos). Wordt pas gemaakt bij het eerste gebruik.
function blowLite(g) {
  if (g.blow) return g.blow;
  g.blow = { lite: true, C: new THREE.Vector3(1e6, 0, 1e6), smoke: makeSmoke(g.scene, 180), anim: -1, cd: 0, visits: 0, stretch: 0, stretchK: 0, chillT: 0, cssT: '',
    faces: null, voiceT: 0, faceT: 0, sayT: 0, pulseT: 0, puffT: 0, takeCd: 0 };
  g.high ??= 0; g.munch ??= 0;
  return g.blow;
}

// ---- Bas praat ----
function hijsBusy(g) { return (g.sniff && g.sniff.anim >= 0) || (g.self && g.self.anim >= 0); }
function canHijs(g) { const b = g.blow; return !!b && !b.lite && !hijsBusy(g) && b.anim < 0; }
function canTake(g) { const b = g.blow; return !!b && !b.lite && b.anim < 0 && !(b.takeCd > 0); }
function basLines(g) {
  const b = g.blow, X = TX();
  if (comboLevel(g) > 0 || g.down > 0 || g.kater > 0 || g.munch > 0) return [X.basBusy[0], X.moreBas];
  return (b?.visits > 0 ? X.basAgain : X.basFirst).slice();
}
function openBlow(n) {
  const g = game, X = TX();
  $('blowQh').textContent = X.qTitle; $('blowQp').textContent = X.qText; $('blowNo').textContent = X.qNo;
  $('blowYes').textContent = canHijs(g) ? X.qYes : X.qYes + ' (' + (KIDS() ? 'eerst uitbuiken' : 'eerst landen') + ')'; $('blowYes').disabled = !canHijs(g);
  $('blowTake').textContent = canTake(g) ? X.qTake : X.qTake + ' (net gehad)'; $('blowTake').disabled = !canTake(g);
  $('blowQ').hidden = false; state = 'shop'; endAllPointers(); clearHint();
  try { $('blowYes').focus({ preventScroll: true }); } catch {}
}
function closeBlow(yes) {
  const g = game; $('blowQ').hidden = true; if (state === 'shop') state = 'play';
  input.jump = input.talk = false;
  if (!g?.blow) return;
  if (yes === 'take' && canTake(g)) { g.blow.takeCd = 45; bagAdd('joint'); setTimeout(() => { if (game === g) say(TX().bas, TX().basTake, 2800); }, 400); }
  else if (yes === true && canHijs(g)) { g.blow.visits++; startHijs(g); }
  else say(TX().bas, TX().basNo, 2800);
}
$('blowTake').onclick = () => { audio.sfx('click'); closeBlow('take'); };
$('blowYes').onclick = () => { audio.sfx('click'); closeBlow(true); };
$('blowNo').onclick = () => { audio.sfx('click'); closeBlow(false); };

// ---- de kring: zitten, haal nemen, wolkje blazen, doorgeven, lachen ----
function sitBase(P, t, ph) {
  resetPose(P);
  set6(P.gL, -0.2, 0.37 + Math.sin(t * 2 + ph) * 0.015, 0.36, -0.55, 0, 0.75); set6(P.gR, 0.2, 0.37 + Math.sin(t * 2 + ph + 1) * 0.015, 0.36, -0.55, 0, -0.75);
  P.eye = 0.55; P.hrz = Math.sin(t * 0.7 + ph) * 0.07; P.hry = Math.sin(t * 0.37 + ph * 2) * 0.22; P.hrx = 0.04;
}
// toke-pose: hand met jointje naar de mond (k), inademen (inh), vasthouden, uitblazen (ex)
function tokePose(P, side, k, inh, hold, ex, mouth, D) {
  const g = side > 0 ? P.gR : P.gL;
  mix6(g, Math.max(k, 0.0001), side * 0.12, 0.85, 0.5, -1.4, 0, side * -0.6);
  if (k > 0.001) {
    (side > 0 ? P.wR : P.wL).copy(mouth).addScaledVector(D, 0.045).addScaledVector(_bUp, -0.035);
    if (side > 0) P.wRw = k; else P.wLw = k;
  }
  P.eye += (0.25 - P.eye) * inh; P.hrx += -0.12 * inh; P.sy += 0.05 * inh + 0.04 * hold; P.mo += -0.35 * (inh + hold);
  P.hrx += -0.28 * ex; P.mo += 0.55 * ex; P.eye += (0.4 - P.eye) * ex;
}
function holdBase(P, side) { mix6(side > 0 ? P.gR : P.gL, 1, side * 0.3, 0.62, 0.4, -0.7, 0, side * -0.5); }
function updateCircle(dt, t, dist) {
  if (KIDS()) return updateCircleKids(dt, t, dist);
  const g = game, b = g.blow, p = g.player, sm = b.smoke;
  // vuur: flakkeren
  const fl = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 23 + 1) * 0.06 + Math.random() * 0.05;
  b.flame.scale.set(1, fl, 1); b.flame.rotation.y += dt * 0.4; b.fireLight.intensity = 2.4 + fl * 1.2;
  if (Math.random() < dt * 4) sm.emit(b.C.x + (Math.random() - 0.5) * 0.3, b.C.y + 0.8, b.C.z + (Math.random() - 0.5) * 0.3, 0, 0.35, 0, 3.5, 0.15, 0.9, 0.12, 0.6, 0.6, 0.66, 0.6);
  // lome nevel over het plekje (lang levende, grote vlokken)
  b.hazeT -= dt;
  if (b.hazeT <= 0) {
    b.hazeT = 0.9 + Math.random() * 0.6; const a = Math.random() * 6.28, r = Math.random() * 3.2;
    sm.emit(b.C.x + Math.cos(a) * r, b.C.y + 0.9 + Math.random() * 1.4, b.C.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.08, -0.18, (Math.random() - 0.5) * 0.08, 11, 2.0, 3.6, 0.1, 0.78, 0.8, 0.86, 0.15);
  }
  b.cyc += dt;
  if (b.cyc > CYC) { b.cyc -= CYC; b.holder = (b.holder + 1) % 3; }
  const T = b.cyc, h = b.holder, nx = (h + 1) % 3;
  const hearK = clamp(1 - (dist - 2) / 14, 0, 1);
  const k = sst(0.1, 0.9, T) * (1 - sst(2.3, 2.9, T)), inh = sst(0.9, 1.2, T) * (1 - sst(2.2, 2.4, T)), hold = sst(2.3, 2.6, T) * (1 - sst(3.5, 3.7, T)), ex = sst(3.6, 3.8, T) * (1 - sst(4.5, 4.8, T));
  const pass = sst(4.8, 5.4, T) * (1 - sst(5.9, 6.5, T));
  const H = b.sitters[h], R = b.sitters[nx];
  const passPt = _bE.copy(H.ch.root.position).add(R.ch.root.position).multiplyScalar(0.5).lerp(b.C, 0.18); passPt.y = b.C.y + 0.5;
  b.sitters.forEach((s, i) => {
    if (!cullActor(s.actor, s.ch.root.position, p.pos.x, p.pos.z)) return;
    const P = s.pose; sitBase(P, t, s.ph);
    let ex2 = 0;
    if (i === h) {
      holdBase(P, 1);
      mouthOf(s.ch, _bC); jointDir(s.ch, 1, k, _bD);
      tokePose(P, 1, k, inh, hold, ex, _bC, _bD); ex2 = ex;
      if (pass > 0) { mix6(P.gR, pass, 0.25, 0.55, 0.5, -0.8, 0, -0.6); P.wR.copy(passPt); P.wRw = pass; }
    } else if (i === nx && pass > 0) { mix6(P.gR, pass, 0.25, 0.55, 0.5, -0.8, 0, -0.6); P.wR.copy(passPt).addScaledVector(b.lx, 0.02); P.wRw = pass; }
    // lachbuien en hoestjes
    s.laughNext -= dt;
    if (s.laughNext <= 0 && i !== h) { s.laughNext = 7 + Math.random() * 9; s.laughT = 1.3; if (hearK > 0.05) audio.sfx('laugh', { pitch: 0.85 + i * 0.12, volume: hearK, pan: 0 }); }
    if (s.laughT > 0) { s.laughT -= dt; const q = Math.min(1, s.laughT * 3), jig = Math.abs(Math.sin(t * 15)); P.hrx += -0.25 * q; P.mo += (0.4 + 0.4 * jig) * q; P.udy += 0.02 * jig * q; P.eye *= 1 - 0.7 * q; P.lx += -0.06 * q; }
    if (s.coughT > 0) { s.coughT -= dt; const c = Math.max(0, Math.sin(s.coughT * 22)); P.lx += 0.22 * c; P.mo += 0.5 * c; P.eye *= 0.5; }
    s.ch.update(dt, { speed: 0, grounded: true, vy: 0, flip: -1, sit: true, pose: P });
    if (i === h) {
      // uitblazen: wolkje omhoog/vooruit, soms hoesten of lachen
      if (ex2 > 0.2 && Math.random() < dt * 20) { mouthOf(s.ch, _bC); exhaleFrom(sm, _bC, _bF.set(Math.sin(s.ch.root.rotation.y) * 0.6, 0.8, Math.cos(s.ch.root.rotation.y) * 0.6), 1, 0.5, false); }
      if (T > 4.5 && T - dt <= 4.5 && Math.random() < 0.4) { s.coughT = 0.7; if (hearK > 0.05) audio.sfx('cough', { n: 2, pitch: 0.9 + i * 0.1 }); }
    }
  });
  // jointje A wisselt van hand halverwege het doorgeven
  if (T > 5.6 && T - dt <= 5.6) { const m = H.ch.detach('handR'); if (m) R.ch.attach('handR', m); }
  const owner = T > 5.6 ? R : H;
  if (owner.actor.near) {
    mouthOf(owner.ch, _bC);
    b.jA.heat += ((owner === H ? 0.25 + 0.75 * inh : 0.25) - b.jA.heat) * Math.min(1, dt * 6);
    holdJoint(b.jA, owner.ch, 1, owner === H ? k : 0, _bC);
    emberGlow(b.jA, dt, sm, owner === H && inh > 0.3 ? 1 : 5);
    if (owner === H && inh > 0.3 && Math.random() < dt * 30) {   // rook wordt het puntje in gezogen
      const m = _bC; sm.emit(b.jA.tip.x, b.jA.tip.y, b.jA.tip.z, (m.x - b.jA.tip.x) * 5, (m.y - b.jA.tip.y) * 5, (m.z - b.jA.tip.z) * 5, 0.25, 0.02, 0.05, 0.4);
    }
  }
}
// kampvuurhoek (kinderversie): marshmallows roosteren boven het vuur, af en toe eentje opeten en lachen
function updateCircleKids(dt, t, dist) {
  const g = game, b = g.blow, p = g.player;
  const fl = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 23 + 1) * 0.06 + Math.random() * 0.05;
  b.flame.scale.set(1, fl, 1); b.flame.rotation.y += dt * 0.4; b.fireLight.intensity = 2.4 + fl * 1.2;
  if (Math.random() < dt * 3) g.sparkles?.burst?.(_bE.set(b.C.x + (Math.random() - 0.5) * 0.3, b.C.y + 0.7, b.C.z + (Math.random() - 0.5) * 0.3), 1, [0xffb03a, 0xffd84a]);
  const hearK = clamp(1 - (dist - 2) / 14, 0, 1);
  b.sitters.forEach((s, i) => {
    if (!cullActor(s.actor, s.ch.root.position, p.pos.x, p.pos.z)) return;
    const P = s.pose; sitBase(P, t, s.ph); P.eye = 0.95;
    s.eatNext = (s.eatNext ?? 4 + i * 3) - dt;
    if (s.eatNext <= 0 && !(s.eatT > 0)) { s.eatT = 2.4; s.eatNext = 8 + Math.random() * 7; }
    let k = 0;
    if (s.eatT > 0) { s.eatT -= dt; const u = 2.4 - s.eatT; k = sst(0, 0.5, u) * (1 - sst(1.8, 2.3, u)); if (u > 0.5 && u < 1.8) P.mo += Math.max(0, Math.sin(t * 13)) * 0.5; if (u > 1.9 && u - dt <= 1.9 && hearK > 0.05) audio.sfx('laugh', { pitch: 1.2 + i * 0.12, volume: hearK }); }
    // roosteren: hand naar voren, marshmallow boven het vuur
    _bE.subVectors(b.C, s.ch.root.position).setY(0).normalize();
    const roast = 1 - k;
    mix6(P.gR, roast, 0.22, 0.6, 0.5, -0.9, 0, -0.5); P.wR.copy(s.ch.root.position).addScaledVector(_bE, 0.42); P.wR.y = b.C.y + 0.42 + Math.sin(t * 1.3 + i) * 0.02; P.wRw = roast;
    mouthOf(s.ch, _bC); jointDir(s.ch, 1, 1, _bD);
    if (k > 0) tokePose(P, 1, k, 0, 0, 0, _bC, _bD);
    s.laughNext -= dt;
    if (s.laughNext <= 0) { s.laughNext = 7 + Math.random() * 9; s.laughT = 1.3; if (hearK > 0.05) audio.sfx('laugh', { pitch: 1.1 + i * 0.12, volume: hearK }); }
    if (s.laughT > 0) { s.laughT -= dt; const q = Math.min(1, s.laughT * 3), jig = Math.abs(Math.sin(t * 15)); P.hrx += -0.25 * q; P.mo += (0.4 + 0.4 * jig) * q; P.udy += 0.02 * jig * q; }
    s.ch.update(dt, { speed: 0, grounded: true, vy: 0, flip: -1, sit: true, pose: P });
    const J = s.mallow; if (!J) return;
    if (k > 0.02) holdMallow(J, s.ch, 1, k, _bC);
    else {   // stokje van de hand naar het vuur
      const slot = J.mesh.parent; if (!slot) return;
      slot.updateWorldMatrix(true, false); _bA.setFromMatrixPosition(slot.matrixWorld);
      J.D.set(b.C.x - _bA.x, b.C.y + 0.62 - _bA.y, b.C.z - _bA.z).normalize();
      J.base.copy(_bA).addScaledVector(J.D, 0.26); setPropWorld(J.mesh, J.base, _sF.copy(J.D).negate());
    }
    J.puff.material.emissive.setRGB(0.25 + 0.15 * Math.sin(t * 3 + i), 0.12, 0.04);
  });
}
// Bas: houdt zijn eigen jointje vast en neemt af en toe zelf een haaltje
function updateBas(dt, t) {
  const g = game, b = g.blow, n = b.bas, P = b.basPose;
  if (!n.actor.near) return;
  if (b.jB.mallow) { if (b.anim < 0) n.pose = null; if (b.jBowner === 'bas') { mouthOf(n.ch, _bC); holdMallow(b.jB, n.ch, 1, 0, _bC); } return; }
  const inScene = b.anim >= 0;
  let k = 0, inh = 0, ex = 0;
  if (!inScene && !n.talking && b.jBowner === 'bas') {
    b.basToke -= dt;
    if (b.basToke < -4.2) b.basToke = 7 + Math.random() * 6;
    const T = -b.basToke;
    if (b.basToke < 0) { k = sst(0, 0.6, T) * (1 - sst(2.1, 2.6, T)); inh = sst(0.6, 0.8, T) * (1 - sst(1.8, 2.0, T)); ex = sst(2.6, 2.8, T) * (1 - sst(3.6, 4.0, T)); }
  }
  if (!inScene) {
    if (k > 0 || ex > 0) {
      resetPose(P); set6(P.gL, -0.48, 0.52, 0.1, 0, 0, 0.3); set6(P.gR, 0.48, 0.52, 0.1, 0, 0, -0.3);
      holdBase(P, 1); mouthOf(n.ch, _bC); jointDir(n.ch, 1, k, _bD); tokePose(P, 1, k, inh, 0, ex, _bC, _bD);
      P.w = Math.min(1, Math.max(k, ex) * 3); n.pose = P;
      if (ex > 0.3 && Math.random() < dt * 18) { mouthOf(n.ch, _bC); exhaleFrom(b.smoke, _bC, _bF.set(Math.sin(n.ch.root.rotation.y) * 0.5, 0.85, Math.cos(n.ch.root.rotation.y) * 0.5), 1, 0.5, false); }
    } else n.pose = null;
  }
  if (b.jBowner === 'bas') {
    mouthOf(n.ch, _bC);
    b.jB.heat += (0.25 + 0.75 * inh - b.jB.heat) * Math.min(1, dt * 6);
    holdJoint(b.jB, n.ch, 1, k, _bC);
    emberGlow(b.jB, dt, b.smoke, 5);
  }
}

// ---- 'Flinke hijs'-scène ----
function startHijs(g) {
  const b = g.blow, p = g.player, B = b.bas.ch.root.position;
  b.anim = 0; b.ev = {}; b.cut = 1; b.walk = 0; b.pose = mkPose(); b.from = p.pos.clone();
  b.stand = new THREE.Vector3().copy(B).addScaledVector(b.fz, 0.95); b.stand.y = p.pos.y;
  b.yaw = Math.atan2(B.x - b.stand.x, B.z - b.stand.z); b.curYaw = p.yaw; b.basToke = 9;
  b.head = p.ch.root.getObjectByName('head')?.parent || null;
  p.vel.set(0, 0, 0); p.ch.root.rotation.order = 'YXZ';
  if (p.talkingTo) endTalk();
  $('ctl').classList.add('scene'); $('talkB').hidden = true; letterbox(true); clearHint(); hideSay();
}
function hijsPose(b, T, t) {
  const P = b.pose; resetPose(P);
  P.w = Math.min(1, T / 0.25);
  set6(P.gL, -0.45, 0.52 + Math.sin(t * 2.4) * 0.02, 0.12, 0, 0, 0.3); set6(P.gR, 0.45, 0.52 + Math.sin(t * 2.4 + 1) * 0.02, 0.12, 0, 0, -0.3);
  // 1) linkerwant pakt het jointje aan
  const kr = sst(HJ.walk - 0.1, HJ.take - 0.1, T) * (1 - sst(HJ.take + 0.05, HJ.mouth - 0.1, T));
  if (kr > 0) { mix6(P.gL, kr, -0.3, 0.72, 0.45, -0.8, 0, 0.6); P.wL.copy(b.handover); P.wLw = kr; }
  // 2) naar de mond, lange haal (hoofd een tikje achterover, ogen dicht), 3) vasthouden, 4) uitblazen
  const km = sst(HJ.take + 0.05, HJ.mouth, T) * (1 - sst(HJ.dragEnd, HJ.dragEnd + 0.45, T));
  const inh = sst(HJ.drag, HJ.drag + 0.3, T) * (1 - sst(HJ.dragEnd - 0.1, HJ.dragEnd + 0.1, T));
  const hold = sst(HJ.dragEnd, HJ.dragEnd + 0.25, T) * (1 - sst(HJ.blow - 0.1, HJ.blow + 0.05, T));
  const ex = sst(HJ.blow - 0.05, HJ.blow + 0.1, T) * (1 - sst(HJ.blowEnd - 0.2, HJ.blowEnd + 0.1, T));
  if (T > HJ.take) { mix6(P.gL, 1 - km, -0.3, 0.55, 0.35, -0.7, 0, 0.5); }
  tokePose(P, -1, km, inh, hold, ex, b.mouth, b.D);
  P.lx += -0.08 * inh + 0.18 * ex; P.brow += 0.04 * inh - 0.02 * hold; P.eye += (0.5 - P.eye) * hold;
  // vasthouden: trillen, rood aanlopen
  if (hold > 0) { P.hrz += Math.sin(t * 29) * 0.02 * hold; P.sy += 0.03 * hold; }
  // 5) hoesten: rechterwant voor de mond, lijf schokt
  const kc = sst(HJ.cough - 0.1, HJ.cough + 0.05, T) * (1 - sst(HJ.line, HJ.line + 0.3, T));
  if (kc > 0) {
    const c = Math.max(0, Math.sin((T - HJ.cough) * 19)) * kc;
    mix6(P.gR, kc, 0.06, 0.9, 0.55, -1.3, 0, 0.6); P.lx += 0.25 * c; P.hrx += 0.15 * c; P.eye = 0.2 + 0.5 * (1 - c); P.mo += 0.3 * c;
  }
  // 6) de zin + uitrekken: loom wiebelen, ogen half dicht, mond praat
  const kl = sst(HJ.line - 0.1, HJ.line + 0.3, T);
  if (kl > 0) {
    P.eye += (0.42 - P.eye) * kl; P.brow += 0.03 * kl; P.mo += kl * (0.15 + 0.35 * Math.max(0, Math.sin(t * 9))) * (T < HJ.line + 2 ? 1 : 0.2);
    P.hrz += kl * Math.sin(t * 1.3) * 0.18; P.lz += kl * Math.sin(t * 1.1) * 0.06; P.sy += kl * Math.sin(t * 2.2) * 0.08;
    mix6(P.gL, kl, -0.55, 0.62 + Math.sin(t * 1.7) * 0.12, 0.2, 0, 0, 0.6); mix6(P.gR, kl, 0.55, 0.62 + Math.sin(t * 1.7 + 2) * 0.12, 0.2, 0, 0, -0.6);
  }
  P.inh = inh; P.hold = hold; P.ex = ex; P.km = km;
  return P;
}
function hijsScene(dt, t) {
  const g = game, b = g.blow, p = g.player, ch = p.ch, sm = b.smoke, bas = b.bas;
  b.anim += dt; const T = b.anim, ev = b.ev;
  const once = k => (ev[k] ? false : (ev[k] = true));
  // --- wortel: naar Bas toe lopen en hem aankijken ---
  const kw = sst(0, HJ.walk, T);
  p.yaw = b.yaw; p.vel.set(0, 0, 0);
  p.pos.x += (b.stand.x - p.pos.x) * Math.min(1, dt * 6); p.pos.z += (b.stand.z - p.pos.z) * Math.min(1, dt * 6);
  b.walk = T < HJ.walk ? 1.5 * Math.sin(Math.PI * Math.min(1, T / HJ.walk)) : 0;
  const root = ch.root;
  root.position.copy(b.from).lerp(b.stand, kw); root.position.y = p.pos.y;
  let yawT = b.yaw;
  if (kw < 0.75) { const dx = b.stand.x - root.position.x, dz = b.stand.z - root.position.z; if (dx * dx + dz * dz > 0.02) yawT = Math.atan2(dx, dz); }
  b.curYaw += angDiff(b.curYaw, yawT) * Math.min(1, dt * 10); p.yaw = b.curYaw;
  root.rotation.set(0, b.curYaw, 0, 'YXZ');
  if (T > HJ.stretch) { const w = sst(HJ.stretch, HIJS_TIME, T); root.rotation.z = Math.sin(t * 1.6) * 0.1 * w; root.rotation.x = Math.sin(t * 1.1) * 0.05 * w; }
  (b.rootPos ||= new THREE.Vector3()).copy(root.position);
  // --- Bas: steekt het jointje uit, daarna rustig terug ---
  const B = bas.ch.root.position;
  (b.handover ||= new THREE.Vector3()).copy(B).lerp(b.stand, 0.5).addScaledVector(b.lx, 0.06); b.handover.y = B.y + 0.6;
  const kb = sst(0.15, HJ.take - 0.15, T) * (1 - sst(HJ.take + 0.1, HJ.take + 0.6, T));
  const BP = b.basPose; resetPose(BP); set6(BP.gL, -0.48, 0.52, 0.1, 0, 0, 0.3); set6(BP.gR, 0.48, 0.52, 0.1, 0, 0, -0.3);
  mix6(BP.gR, kb, 0.3, 0.72, 0.45, -0.8, 0, -0.6); BP.wR.copy(b.handover); BP.wRw = kb; BP.eye = 0.55; BP.mo = T > 0.3 && T < 1.4 ? 0.3 * Math.max(0, Math.sin(t * 10)) : 0;
  if (T > HJ.blow + 0.3) { BP.hrx = -0.2; BP.mo = 0.5 * Math.abs(Math.sin(t * 13)); BP.eye = 0.25; }   // Bas lacht hem uit
  bas.pose = BP;
  // --- jointje: van Bas naar Snuf ---
  if (T > HJ.take && once('take')) { const m = bas.ch.detach('handR'); if (m) ch.attach('handL', m); b.jBowner = 'snuf'; audio.sfx('click'); }
  b.mouth ||= new THREE.Vector3(); b.D ||= new THREE.Vector3();
  mouthOf(ch, b.mouth); jointDir(ch, -1, 1, b.D);
  b.pose = hijsPose(b, T, t);
  const P = b.pose;
  const K = KIDS();
  if (K) { if (b.jB.puff) b.jB.puff.scale.setScalar(Math.max(0.05, 1 - 0.9 * sst(HJ.drag, HJ.dragEnd, T))); }
  else b.jB.heat += ((T > HJ.drag && T < HJ.dragEnd ? 0.35 + 0.65 * sst(HJ.drag, HJ.drag + 1.2, T) : 0.25) - b.jB.heat) * Math.min(1, dt * 5);
  // --- rook (alleen 18+) ---
  if (!K && P.inh > 0.3 && Math.random() < dt * 40) { const m = b.mouth, q = b.jB.tip; sm.emit(q.x, q.y, q.z, (m.x - q.x) * 4, (m.y - q.y) * 4, (m.z - q.z) * 4, 0.28, 0.02, 0.06, 0.45); }
  if (!K && P.hold > 0.5 && Math.random() < dt * 5) {   // een sliertje ontsnapt uit de reuzenneus
    const n = ch.getAnchor(Math.random() < 0.5 ? 'nostrilL' : 'nostrilR', _bC); sm.emit(n.x, n.y, n.z, (Math.random() - 0.5) * 0.05, -0.02, (Math.random() - 0.5) * 0.05, 1.4, 0.03, 0.18, 0.35);
  }
  if (!K && P.hold > 0.6 && once('tears')) b.tearT = 0;
  if (b.tearT !== undefined && b.tearT < 1.2) {   // ogen tranen een beetje
    b.tearT += dt;
    if (Math.random() < dt * 3) for (const e of ['eyeL', 'eyeR']) {
      const o = (ch['_' + e] ||= ch.root.getObjectByName(e)?.parent || null); if (!o) continue;
      o.updateWorldMatrix(true, false); _bC.setFromMatrixPosition(o.matrixWorld).addScaledVector(b.D, 0.0);
      sm.emit(_bC.x, _bC.y - 0.03, _bC.z, 0, -0.12, 0, 0.6, 0.012, 0.014, 0.9, 0.6, 0.85, 1.0, 0);
    }
  }
  if (K && T > HJ.blow && once('burp')) { audio.sfx('bounce'); audio.sfx('laugh', { pitch: 1.4 }); g.sparkles?.burst?.(b.mouth, 50, [0xff9ae6, 0xffd84a, 0x9ad8ff, 0xffffff]); }
  if (!K && T > HJ.blow && T < HJ.blowEnd) {   // ENORME wolk, recht op de camera af
    _bF.copy(b.lx).multiplyScalar(1.1).addScaledVector(b.fz, -0.45); _bF.y = 0.1; _bF.normalize();
    b.blowAcc = (b.blowAcc || 0) + dt * 75;
    while (b.blowAcc > 1) { b.blowAcc -= 1; exhaleFrom(sm, b.mouth, _bF, 1, 1.6, true); }
  }
  // wolk over het hele beeld (CSS-laag)
  const co = K ? 0 : sst(HJ.blow + 0.1, HJ.blow + 0.5, T) * (1 - sst(HJ.blowEnd - 0.25, HJ.line + 0.1, T)) * 0.9;
  const cs = co.toFixed(2); if (cs !== b.cloudS) { b.cloudS = cs; $('cloudFx').style.opacity = cs; $('cloudFx').style.transform = 'scale(' + (1 + 0.25 * sst(HJ.blow, HJ.line + 0.8, T)).toFixed(3) + ')'; }
  // --- wangen bol (hoofd iets breder) + mond getuit tijdens vasthouden ---
  if (b.head) { const q = P.hold; b.head.scale.set(1 + 0.12 * q, 1 - 0.02 * q, 1 + 0.06 * q); }
  b.puff = P.hold;
  ch.setNose?.(1, 1, 1, (K ? 0.25 : 0.45) * P.hold + (K ? 0 : 0.15) * P.ex);
  // --- uitrekken ---
  b.stretch = sst(HJ.stretch, HJ.stretch + 0.7, T);
  // --- geluid + tekst ---
  if (T > 0.3 && once('bas')) showSay(TX().bas, TX().basHere, false);
  if (T > HJ.take + 0.3 && once('hide1')) hideSay();
  if (!K && T > HJ.mouth - 0.3 && once('light')) audio.sfx('lighter');
  if (T > HJ.drag && once('drag')) { if (!K) audio.sfx('toke', { dur: HJ.dragEnd - HJ.drag }); showSay('Snuf', TX().hjDrag, false); }
  if (K && T > HJ.drag && T < HJ.dragEnd && Math.random() < dt * 4) audio.sfx('talk', { pitch: 0.6 });
  if (T > HJ.dragEnd + 0.1 && once('hold')) showSay('Snuf', TX().hjHold, false);
  if (T > HJ.blow && once('blow')) { if (!K) audio.sfx('exhale'); hideSay(); g.shake = Math.max(g.shake, 0.12); }
  if (T > HJ.cough && once('cough')) audio.sfx(K ? 'laugh' : 'cough', K ? { pitch: 1.2 } : { n: 3, pitch: 0.8 });
  if (T > HJ.line && once('line')) say('Snuf', TX().hjLine, 3600);
  if (T > HJ.stretch && once('stretch')) audio.sfx('stretch');
  if (T > HIJS_TIME) endHijs(g);
}
function endHijs(g) {
  const b = g.blow, p = g.player;
  b.anim = -1; b.pose = null; b.walk = 0; b.rootPos = null; b.bas.pose = null; b.tearT = undefined; b.blowAcc = 0;
  // jointje terug naar Bas
  const m = p.ch.detach('handL'); if (m) b.bas.ch.attach('handR', m); b.jBowner = 'bas'; if (b.jB.puff) b.jB.puff.scale.setScalar(1);
  if (b.head) b.head.scale.set(1, 1, 1);
  p.ch.setNose?.(1, 1, 1, 0);
  p.pos.x = b.stand.x; p.pos.z = b.stand.z; p.vel.set(0, 0, 0);
  p.ch.root.rotation.x = p.ch.root.rotation.z = 0;
  cam.yaw = b.yaw + Math.PI; cam.look.copy(p.pos).setY(p.pos.y + 1.05); cam.dragT = 0;
  $('cloudFx').style.opacity = 0; b.cloudS = '';
  $('ctl').classList.remove('scene'); letterbox(false);
  startHigh(g);
}
// camera: twee-shot → close-up profiel (haal, vasthouden) → cut van voren (wolk in je gezicht) → wijd + uitrekken
const _hP = new THREE.Vector3(), _hL = new THREE.Vector3();
function blowCamera(dt, t) {
  const g = game, b = g.blow, c = g.camera, T = b.anim, ch = g.player.ch;
  const head = ch.getAnchor('head', _bB), S = b.stand, B = b.bas.ch.root.position, r = b.lx, f = _bD.subVectors(B, S).setY(0).normalize();
  let fov = 46, rate = 4, lookRate = 6;
  if (T < HJ.take + 0.25) {
    _hP.copy(S).lerp(B, 0.5).addScaledVector(r, 2.4).addScaledVector(f, -0.3); _hP.y = S.y + 1.15;
    _hL.copy(S).lerp(B, 0.5); _hL.y = S.y + 0.75;
  } else if (T < HJ.blow) {
    const k = sst(HJ.dragEnd, HJ.blow, T);     // vasthouden: langzaam inzoomen
    _hP.copy(b.mouth).addScaledVector(r, 0.85 - 0.25 * k).addScaledVector(f, 0.3 - 0.05 * k); _hP.y = b.mouth.y + 0.02 + 0.03 * k;
    _hL.copy(b.mouth).lerp(head, 0.3).addScaledVector(r, 0.05);
    fov = 40 - 5 * k; rate = 3; lookRate = 5;
    if (once2(b, 'cut1')) b.cut = 1;
  } else if (T < HJ.line) {
    _hP.copy(S).addScaledVector(r, 1.15).addScaledVector(f, 0.6); _hP.y = S.y + 0.85;
    _hL.copy(head); _hL.y -= 0.05; fov = 46; rate = 2; lookRate = 6;
    if (once2(b, 'cut2')) b.cut = 1;
  } else {
    _hP.copy(S).addScaledVector(r, 2.4).addScaledVector(f, 0.9); _hP.y = S.y + 1.3;
    _hL.copy(S).addScaledVector(f, 0.15); _hL.y += 0.7; fov = 50; rate = 2.5; lookRate = 4;
  }
  if (b.cut) { b.cut = 0; cam.pos.copy(_hP); cam.look.copy(_hL); c.fov = fov; }
  else { cam.pos.lerp(_hP, 1 - Math.exp(-dt * rate)); cam.look.lerp(_hL, 1 - Math.exp(-dt * lookRate)); }
  c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 6));
  const s = b.stretch;
  const fovNow = c.fov; c.fov = fovNow + Math.sin(t * 2.1) * 9 * s;       // FOV ademt mee
  c.updateProjectionMatrix(); c.fov = fovNow;
  c.position.copy(cam.pos);
  if (g.shake > 0) { c.position.x += (Math.random() - 0.5) * g.shake * 0.2; c.position.y += (Math.random() - 0.5) * g.shake * 0.2; }
  c.lookAt(cam.look);
  if (s > 0) { c.rotateZ(Math.sin(t * 1.3) * 0.08 * s); applyStretch(c, s, t); }
}
function once2(o, k) { o.ev ||= {}; return o.ev[k] ? false : (o.ev[k] = true); }
// alles rekt uit: niet-uniforme schaal + scheefstand van de projectiematrix (golvend), en het canvas zelf wiebelt mee
function applyStretch(c, a, t) {
  const e = c.projectionMatrix.elements;
  const sx = 1 + a * (0.34 * Math.sin(t * 1.9) + 0.12 * Math.sin(t * 4.3 + 1)), sy = 1 + a * (0.3 * Math.sin(t * 1.4 + 2.1) + 0.1 * Math.sin(t * 3.7));
  e[0] *= sx; e[5] *= sy; e[4] += a * 0.16 * Math.sin(t * 0.9 + 0.5) * e[5]; e[1] += a * 0.07 * Math.sin(t * 1.2) * e[0];
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  const b = game.blow;
  const csx = 1 + a * 0.07 * (1 + Math.sin(t * 2.3)), csy = 1 + a * 0.07 * (1 + Math.sin(t * 1.7 + 1.5));
  const key = csx.toFixed(3) + ',' + csy.toFixed(3);
  if (key !== b.cssT) { b.cssT = key; canvas.style.transform = 'scale(' + key + ')'; }
}
function clearStretchCss() { const b = game?.blow; if (b && b.cssT) b.cssT = ''; canvas.style.transform = ''; }

// ---- HIGH ----
// Slow-motion: na het uitrekken zakt de tijd in ~1,5 s naar ~0,45 (ademend 0,4–0,55), bij de trek weer terug naar 1.
function updateTimeScale(g, dt) {
  // slow-motion stapelt per actieve joint/marshmallow-dosis: 0.45^n (min 0.08), zacht ademend
  const n = doseCount(g, 'high'); g.slowN = n;
  let target = 1;
  if (n > 0 && !(g.blow?.anim >= 0) && !(g.self?.anim >= 0)) target = Math.max(0.08, Math.pow(0.45, n)) * (1 + 0.12 * Math.sin(tAll * 0.5));
  const cur = g.timeScale ?? 1;
  let ts = cur + (target - cur) * (1 - Math.exp(-dt * 2.2));
  if (target === 1 && ts > 0.998) ts = 1;
  if (g.lgTime != null) ts = Math.min(ts, g.lgTime);   // Tijdstopper (legend.js)
  g.timeScale = ts;
  if (ts !== cur || ts < 1) audio.setSlow?.(clamp((1 - ts) / 0.75, 0, 1));
  return ts;
}
function startHigh(g) {
  const b = g.blow;
  if (g.high > 0) (g.extra ||= []).push({ kind: 'high', k: null, t: HIGH_TIME });
  noteUse(g, 'high');
  if (!(g.high > 0)) g.high = HIGH_TIME; b.stretchK = 1; b.faceT = 2; b.reactT = 0; b.voiceT = 2.5; b.sayT = 10; b.pulseT = 5; b.puffT = 3;
  if (!b.faces) b.faces = makeFaces(g.scene);
  $('c').classList.remove('munch'); $('c').classList.add('high'); $('smokeFx').classList.add('on');
  $('tripChip').hidden = false; $('tripChip').classList.remove('down'); $('tripChip').classList.add('high');
  audio.setTrip?.('high'); audio.sfx('chill');
  toast(TX().highToast, 1800);
  g.sparkles?.burst?.(tmpV.copy(g.player.pos).setY(g.player.pos.y + 1), 50, [0x5fff8a, 0xffd84a, 0xd2382a, 0xc9a8ff]);
}
function startMunch(g) {
  const b = g.blow; g.high = 0;
  { const H = heavyness(g); if (!startAfter(g, 'munch', Math.min(40, MUNCH_TIME * H), afterK(H))) { $('smokeFx').classList.remove('on'); return; } }
  $('c').classList.remove('high'); $('c').classList.add('munch'); $('smokeFx').classList.remove('on');
  $('tripChip').classList.remove('high'); $('tripChip').classList.add('down');
  audio.setTrip?.('munch'); toast(TX().munchToast, 1400);
  setTimeout(() => { if (game === g && g.munch > 0) say('Snuf', TX().munchSay, 3200); }, 700);
}
function endMunch(g) {
  const b = g.blow; g.munch = 0; b.cd = HIJS_CD;
  $('c').classList.remove('munch'); $('tripChip').hidden = true; $('tripChip').classList.remove('down', 'high');
  audio.setTrip?.('none'); clearStretchCss(); resize();
  toast(TX().munchEnd, 1600);
}
// alle HIGH-effecten opruimen (bij weggaan, game over, opnieuw starten)
function stopHighVisuals() {
  const c = $('c'); c.classList.remove('high', 'munch'); c.style.transform = '';
  $('smokeFx').classList.remove('on'); $('cloudFx').style.opacity = 0; $('chillPop').style.opacity = 0; $('blowQ').hidden = true;
  hideSubs();
  $('tripChip').classList.remove('high');
  audio.setDub?.(0); audio.setSlow?.(0);
  const g = game; if (!g) return;
  g.timeScale = 1;
  if (g.high > 0 || g.munch > 0) { audio.setTrip?.('none'); $('tripChip').hidden = true; }
  g.high = 0; g.munch = 0;
  if (g.blow) { g.blow.stretchK = 0; g.blow.stretch = 0; g.blow.cssT = ''; if (g.blow.head) g.blow.head.scale.set(1, 1, 1); if (g.blow.faces) for (const f of g.blow.faces) { f.t = f.dur; f.spr.visible = false; } }
  if (g.camera) resize();
}
// raak je iets tijdens de HIGH: geen hartje kwijt, maar 'chill ✌' en belletjes
function chillHit(p) {
  const g = game; p.inv = 1.0; audio.sfx('chill');
  g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 1, p.pos.z), 24, [0x5fff8a, 0xffd84a, 0xffffff]);
  const el = $('chillPop'); el.textContent = pickT('chill');
  if (g.blow) g.blow.chillT = 1.2;
}

// spookachtige gezichten (canvas-texturen; vrolijk, stoned, slaperig, eng-schattig, paddenstoel)
function faceTexture(k) {
  if (KIDS() && (k === 1 || k === 3)) return kidsFaceTexture(k);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d');
  const rg = x.createRadialGradient(128, 128, 10, 128, 128, 128); rg.addColorStop(0, 'rgba(210,190,255,0.5)'); rg.addColorStop(0.6, 'rgba(140,110,255,0.22)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = rg; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = 13; x.shadowColor = '#ffffff'; x.shadowBlur = 18;
  const eye = (cx, cy, rx, ry, px, py) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(cx + px, cy + py, Math.min(rx, ry) * 0.45, 0, 7); x.fill(); x.restore(); };
  const spiral = (cx, cy) => { x.beginPath(); for (let a = 0; a < 16; a += 0.2) { const r = a * 1.9; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.stroke(); };
  if (k === 0) { eye(92, 100, 26, 34, 6, 8); eye(164, 100, 26, 34, -4, 8); x.beginPath(); x.arc(128, 150, 52, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke(); }
  else if (k === 1) { spiral(90, 104); spiral(166, 104); x.beginPath(); x.moveTo(70, 160); x.bezierCurveTo(100, 200, 156, 200, 186, 160); x.stroke(); x.beginPath(); x.ellipse(140, 192, 14, 18, 0.3, 0, 7); x.fill(); }
  else if (k === 2) { for (const cx of [92, 164]) { x.beginPath(); x.arc(cx, 108, 24, 0, Math.PI); x.stroke(); x.beginPath(); x.moveTo(cx - 28, 106); x.lineTo(cx + 28, 106); x.stroke(); } x.beginPath(); x.ellipse(128, 172, 16, 20, 0, 0, 7); x.stroke(); x.font = 'bold 34px sans-serif'; x.fillText('z', 196, 70); x.font = 'bold 24px sans-serif'; x.fillText('z', 216, 44); }
  else if (k === 3) { eye(88, 102, 34, 38, 8, 0); eye(170, 112, 14, 16, -3, 2); x.beginPath(); x.moveTo(62, 162); for (let i = 0; i <= 8; i++) x.lineTo(62 + i * 17, 162 + (i % 2 ? 18 : 0)); x.stroke(); x.beginPath(); x.arc(128, 160, 68, 0.1 * Math.PI, 0.9 * Math.PI); x.stroke(); }
  else { x.beginPath(); x.moveTo(30, 110); x.bezierCurveTo(40, 20, 216, 20, 226, 110); x.closePath(); x.stroke(); for (const [dx, dy, r] of [[80, 70, 12], [140, 55, 9], [180, 84, 11]]) { x.beginPath(); x.arc(dx, dy, r, 0, 7); x.fill(); }
    x.beginPath(); x.moveTo(86, 150); x.lineTo(100, 136); x.lineTo(114, 150); x.stroke(); x.beginPath(); x.moveTo(142, 150); x.lineTo(156, 136); x.lineTo(170, 150); x.stroke(); x.beginPath(); x.arc(128, 168, 30, 0.1 * Math.PI, 0.9 * Math.PI); x.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function kidsFaceTexture(k) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d');
  x.strokeStyle = '#fff'; x.fillStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 12; x.lineCap = x.lineJoin = 'round'; x.shadowColor = '#fff'; x.shadowBlur = 16;
  x.beginPath();
  if (k === 1) { for (let i = 0; i < 10; i++) { const r = i % 2 ? 50 : 112, a = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(128 + Math.cos(a) * r, 136 + Math.sin(a) * r); } x.closePath(); }
  else { for (const [cx, cy, r] of [[80, 140, 50], [128, 110, 62], [180, 140, 50]]) x.arc(cx, cy, r, Math.PI * 0.95, Math.PI * 2.05); x.lineTo(220, 180); x.lineTo(36, 180); x.closePath(); }
  x.fill(); x.stroke();
  x.fillStyle = '#fff'; for (const cx of [104, 152]) { x.beginPath(); x.arc(cx, 130, 10, 0, 7); x.fill(); }
  x.beginPath(); x.arc(128, 148, 24, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
  x.fillStyle = 'rgba(255,150,200,0.7)'; for (const cx of [86, 170]) { x.beginPath(); x.arc(cx, 152, 11, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// zwevend oog / paddenstoeltje voor de combo-visioenen
function visionTexture(k) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  x.lineWidth = 6; x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 10;
  if (k === 5) { x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.ellipse(64, 64, 52, 30, 0, 0, 7); x.fill(); x.stroke();
    x.fillStyle = KIDS() ? '#6ad0ff' : '#8a3cff'; x.beginPath(); x.arc(64, 64, 20, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(64, 64, 9, 0, 7); x.fill(); }
  else { x.fillStyle = 'rgba(255,90,160,0.85)'; x.beginPath(); x.moveTo(12, 66); x.bezierCurveTo(16, 10, 112, 10, 116, 66); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#fff'; for (const [a, b2, r] of [[40, 40, 9], [72, 30, 7], [92, 50, 8]]) { x.beginPath(); x.arc(a, b2, r, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(255,240,220,0.9)'; x.fillRect(50, 66, 28, 46); x.strokeRect(50, 66, 28, 46); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeFaces(scene) {
  const tints = [0xc9a8ff, 0x7affd8, 0xff9ae6, 0xfff07a, 0x9ad8ff, 0xffffff, 0xffb0e0, 0xc9a8ff];
  return [0, 1, 2, 3, 4, 5, 6, 0].map((k, i) => {
    const m = new THREE.SpriteMaterial({ map: k >= 5 ? visionTexture(k) : faceTexture(k), color: tints[i], transparent: true, opacity: 0, depthWrite: false, depthTest: true, fog: true });
    const spr = new THREE.Sprite(m); spr.visible = false; spr.renderOrder = 2; spr.frustumCulled = false; scene.add(spr);
    return { spr, t: 1, dur: 1, sc: 3, ph: i * 1.7, vel: new THREE.Vector3(), kind: k };
  });
}
function spawnFace(g, f) {
  // ver weg tussen de boomtoppen, ongeveer in de kijkrichting (±50°): je ziet ze maar half
  // bij een combo komen ze dichterbij en worden ze duidelijker (oog/paddenstoel = zwevend visioen)
  const lvl = Math.max(1, g.combo || 1), near = 1 + 0.35 * (lvl - 1);
  const p = g.player.pos, a = cam.yaw + Math.PI + (Math.random() - 0.5) * 1.75, d = Math.max(7, (18 + Math.random() * 17) / near);
  f.spr.position.set(p.x + Math.sin(a) * d, p.y + (3 + Math.random() * 7) / Math.sqrt(near), p.z + Math.cos(a) * d);
  f.vel.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.5);
  f.t = 0; f.dur = 6 + Math.random() * 4; f.sc = (9 + Math.random() * 7) / Math.sqrt(near) * (f.kind >= 5 ? 0.5 : 1); f.amax = Math.min(0.5, 0.18 + Math.random() * 0.07 + 0.08 * (lvl - 1)); f.spr.visible = true;
}
// stemmen in 'hun taal' (blie-bla-bloep): willekeurige zinnetjes, dezelfde tekst gaat naar audio én ondertitel
const GIB_ON = ['b', 'bl', 'p', 'pl', 'fl', 'w', 'gl', 'bl', 'pl'], GIB_V = ['ie', 'a', 'oe', 'o', 'e', 'ui', 'aa', 'ie', 'oe'], GIB_C = ['', '', '', 'p', 'b', 'l', 'm', 'p'];
const GIB_WORDS = ['blie', 'bla', 'bloep', 'plie', 'floe', 'wobbel', 'plop', 'bliebel', 'floep', 'pliep', 'blaa', 'wiebel', 'bloebel', 'plaa', 'flie', 'boep', 'plibbel', 'woep'];
function gibPhrase() {
  const r = a => a[Math.random() * a.length | 0], n = 2 + (Math.random() * 4 | 0), out = [];
  for (let w = 0; w < n; w++) out.push(Math.random() < 0.85 ? r(GIB_WORDS) : r(GIB_ON) + r(GIB_V) + r(GIB_C));
  let t = out.join(' ');
  if (Math.random() < 0.35) t = t.replace(' ', '… ');
  return t + r(['…', '?', '!', '', '…?']);
}
// ondertitel onderin (klein, cursief): 'g' = wat de stemmen zeggen, 's' = Snuf die in zichzelf praat
function showSub(kind, text, sec) {
  const g = game, b = g?.blow, el = $(kind === 'g' ? 'subG' : 'subS'); if (!el) return;
  el.textContent = text; el.classList.add('on');
  if (b) b[kind === 'g' ? 'subGT' : 'subST'] = sec;
}
function hideSubs() { $('subG').classList.remove('on'); $('subS').classList.remove('on'); }
function voiceBurst(g, b) {
  const text = gibPhrase(), pan = Math.random() * 1.8 - 0.9;
  audio.sfx('gibber', { text, pitch: (KIDS() ? [1.2, 1.45, 1.7, 2.0] : [0.62, 0.8, 1.05, 1.35, 1.8])[Math.random() * (KIDS() ? 4 : 5) | 0], pan, whisper: Math.random() < TX().whisperP, volume: 0.85 });
  showSub('g', '‹ ' + text + ' ›', 2.6 + text.length * 0.03);
  if (Math.random() < 0.65) b.reactT = 1.9 + Math.random() * 0.6;
}
function updateHigh(dt, t) {
  const g = game, b = g.blow, p = g.player;
  if (g.high > 0) {
    g.high -= dt;
    $('tripChip').textContent = TX().highChip + Math.max(0, Math.ceil(g.high)) + 's';
    // uitrekken: start vol, zakt naar een loom golfje; om de paar seconden een nieuwe rek-golf
    b.stretchK = Math.max(0, b.stretchK - dt / 2.8);
    b.pulseT -= dt; if (b.pulseT < -1.4) { b.pulseT = 4 + Math.random() * 3; audio.sfx('stretch'); }
    const pulse = b.pulseT < 0 ? Math.sin(Math.PI * (-b.pulseT / 1.4)) : 0;
    b.stretch = Math.max(b.stretchK, 0.16 + 0.7 * pulse) * Math.min(1, g.high / 1.5);
    // gezichten, fluisteringen, stemmen
    b.faceT -= dt; if (b.faceT <= 0) { b.faceT = 2.5 + Math.random() * 3; const f = b.faces.find(q => q.t >= q.dur); if (f) spawnFace(g, f); }
    b.voiceT -= dt; if (b.voiceT <= 0) { b.voiceT = 4 + Math.random() * 3.5; voiceBurst(g, b); }
    if (b.reactT > 0) { b.reactT -= dt; if (b.reactT <= 0) showSub('s', '(Snuf, in zichzelf) ' + pickT('mutter'), 4); }
    b.sayT -= dt; if (b.sayT <= 0) { b.sayT = 11 + Math.random() * 5; if (!(b.subST > 0)) showSub('s', '(Snuf, in zichzelf) …' + pickT('highSays'), 4); }
    // af en toe een rookwolkje uit Snuf
    b.puffT -= dt; if (b.puffT <= 0) { b.puffT = 4 + Math.random() * 3; mouthOf(p.ch, _bC); if (KIDS()) g.sparkles?.burst?.(_bC, 12, [0xff9ae6, 0x9ad8ff, 0xffffff]); else exhaleFrom(b.smoke, _bC, _bF.set(Math.sin(p.yaw), 0.6, Math.cos(p.yaw)).normalize(), 10, 0.6, false); }
    if (Math.random() < dt * 3) g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.5, p.pos.z), 1, [0x5fff8a, 0xffd84a, 0xd2382a]);
    if (g.high <= 0 && !promoteDose(g, 'high')) startMunch(g);
  } else {
    b.stretch = Math.max(0, b.stretch - dt * 1.5);
    if (g.munch > 0) {
      g.munch -= dt; $('tripChip').textContent = TX().munchChip + Math.max(0, Math.ceil(g.munch)) + 's';
      if (g.munch <= 0) endMunch(g);
    } else if (b.cd > 0) b.cd -= dt;
  }
  if (b.takeCd > 0) b.takeCd -= dt;
  if (b.subGT > 0) { b.subGT -= dt; if (b.subGT <= 0) $('subG').classList.remove('on'); }
  if (b.subST > 0) { b.subST -= dt; if (b.subST <= 0) $('subS').classList.remove('on'); }
  // gezichten: in- en uitfaden, drijven, langzaam vervormen
  if (b.faces) for (const f of b.faces) {
    if (f.t >= f.dur) { if (f.spr.visible) f.spr.visible = false; continue; }
    f.t += dt; const k = Math.min(1, f.t / f.dur), s = Math.sin(Math.PI * k);
    f.spr.material.opacity = s * s * (f.amax || 0.2);
    f.spr.position.addScaledVector(f.vel, dt);
    f.spr.scale.set(f.sc * (1 + 0.18 * Math.sin(t * 1.3 + f.ph)), f.sc * (1 + 0.18 * Math.cos(t * 1.05 + f.ph)), 1);
    f.spr.material.rotation = 0.25 * Math.sin(t * 0.5 + f.ph);
  }
  // 'chill ✌'-ballonnetje boven Snuf
  if (b.chillT > 0) {
    b.chillT -= dt; const el = $('chillPop');
    projV.copy(p.pos); projV.y += 1.5; projV.project(g.camera);
    el.style.transform = `translate(${((projV.x * 0.5 + 0.5) * innerWidth).toFixed(0)}px,${((-projV.y * 0.5 + 0.5) * innerHeight - 20 * (1.2 - b.chillT)).toFixed(0)}px) translate(-50%,-100%)`;
    el.style.opacity = b.chillT > 0 ? Math.min(1, b.chillT * 3).toFixed(2) : 0;
  }
}
// dromerige camera tijdens HIGH: trage zwaai, FOV ademt, uitrekken
function highCamera(dt, t) {
  const g = game, b = g?.blow; if (!b) return;
  if (b.anim >= 0) return;
  const a = Math.max(b.stretch || 0, b.stretchC || 0), lvl = g.combo || 0;
  if (!(g.high > 0) && lvl < 2 && a <= 0.001) { if (b.cssT) { clearStretchCss(); resize(); } return; }
  const c = g.camera, dz = g.high > 0 || lvl >= 2 ? 1 + 0.6 * Math.max(0, lvl - 1) : 0;
  c.fov = fovFor(innerWidth / innerHeight) + Math.sin(t * 0.7) * 4 * dz + Math.sin(t * 2.1) * 8 * a;
  c.updateProjectionMatrix();
  // dromerige zwaai, bij hogere combo's ook een trage camera-drift
  if (dz > 0) { c.rotateZ(Math.sin(t * 0.45) * 0.05 * dz); c.rotateX(Math.sin(t * 0.33) * 0.02 * dz); c.rotateY(Math.sin(t * 0.21) * 0.025 * Math.max(0, lvl - 1)); }
  if (a > 0.001) applyStretch(c, a, t);
}
function updateBlow(dt, t, wdt = dt, tw = t) {
  const g = game, b = g?.blow; if (!b) return;
  if (b.lite) { b.smoke.update(wdt, tw, g.camera); updateHigh(dt, t); return; }   // geen kring/Bas
  const p = g.player, d = Math.hypot(p.pos.x - b.C.x, p.pos.z - b.C.z);
  audio.setDub?.(clamp(1 - (d - 3) / 22, 0, 1));
  if (b.anim >= 0) hijsScene(dt, t);
  if (d < 48 || b.anim >= 0) { updateCircle(wdt, tw, d); updateBas(wdt, tw); }
  else if (b.jBowner === 'snuf' && b.anim < 0) { const m = p.ch.detach('handL'); if (m) b.bas.ch.attach('handR', m); b.jBowner = 'bas'; }
  if (b.anim >= 0 && b.jBowner === 'snuf') {   // jointje in Snufs linkerwant (na zijn eigen update)
    if (b.jB.mallow) holdMallow(b.jB, p.ch, -1, b.pose?.km || 0, b.mouth); else { holdJoint(b.jB, p.ch, -1, b.pose?.km || 0, b.mouth); emberGlow(b.jB, dt, b.smoke, 4); }
    if (b.puff > 0.01) { const mo = p.ch._mouth; if (mo) mo.scale.set(mo.scale.x * (1 - 0.45 * b.puff), mo.scale.y * (1 - 0.6 * b.puff), mo.scale.z); }
  }
  b.smoke.update(wdt, tw, g.camera);
  updateHigh(dt, t);
}

// ---------- Rugzak: trucs meenemen, bij je houden en zelf kiezen wanneer ----------
// Items: 'lijntje' (snuiftafel / bruisbonbon), de drie pillen/snoepjes, 'joint' (Bas / reuzen-marshmallow).
// Bewaard in localStorage (blijft over een herstart heen). Gebruiken = een kort eigen scènetje, daarna het effect.
const BAG_KEYS = ['lijntje', 'blauw', 'roze', 'groen', 'joint'];
const bag = { lijntje: 0, blauw: 0, roze: 0, groen: 0, joint: 0 };
{ // opslag kan kapot zijn (oude versie, met de hand aangepast): alleen nette aantallen overnemen
  const sv = store.get('bag', null);
  if (sv && typeof sv === 'object' && !Array.isArray(sv)) for (const k in sv) { const n = Math.floor(+sv[k]); if (n > 0 && n < 1000) bag[k] = n; }
}
const bagName = k => PILLS[k] ? PILLS[k].naam : TX().items[k][0];
const bagInfo = k => PILLS[k] ? PILLS[k].uitleg : TX().items[k][1];
function bagTotal() { let n = 0; for (const k of BAG_KEYS) n += bag[k] || 0; return n; }
function saveBag() { store.set('bag', bag); updateBagBtn(); }
function updateBagBtn() { const n = bagTotal(); $('bagN').textContent = n; $('bagN').hidden = !n; }
function bagAdd(k) {
  bag[k] = (bag[k] || 0) + 1; saveBag();
  const first = !store.get('bagSeen', false); store.set('bagSeen', true);
  toast(first ? TX().bagFirst : '+1 ' + bagName(k) + ' 🎒', first ? 2200 : 1500);
  audio.sfx('orb');
  const b = $('bagB'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
}
// waarom kan dit item nu niet? ('' = mag)
function useBlock(g, k) {
  if (!g || !g.player) return 'Nu even niet';
  if (!(bag[k] > 0)) return 'Op';
  if (g.self?.anim >= 0 || g.sniff?.anim >= 0 || g.blow?.anim >= 0 || g.player.talkingTo) return 'Even wachten…';
  if (g.lgBlock) return g.lgBlock;
  if (!g.player.alive) return 'Eerst landen';   // in de lucht mag wel: het scènetje wacht tot je geland bent (zie useItem)
  return '';
}
function openBag() {
  const g = game; if (!g || state !== 'play') return;
  if (g.self?.anim >= 0 || g.sniff?.anim >= 0 || g.blow?.anim >= 0) return;
  if (g.player.talkingTo) endTalk();
  renderBag(); $('bag').hidden = false; state = 'shop'; endAllPointers(); clearHint(); audio.sfx('click');
}
function renderBag() {
  const g = game, list = $('bagList'); list.innerHTML = '';
  let any = false;
  for (const k of BAG_KEYS) {
    if (!(bag[k] > 0)) continue; any = true;
    const row = document.createElement('div'); row.className = 'bagRow';
    const ic = document.createElement('i'); ic.className = 'bagIc';
    if (PILLS[k]?.icon) ic.textContent = PILLS[k].icon[KIDS() ? 1 : 0]; else if (PILLS[k]) ic.style.background = PILLS[k].kleur; else ic.textContent = k === 'joint' ? (KIDS() ? '🍡' : '🌿') : (KIDS() ? '🍬' : '🤍');
    const tx = document.createElement('span'); tx.innerHTML = '<b></b><small></small>';
    tx.firstChild.textContent = bagName(k) + '  ×' + bag[k]; tx.lastChild.textContent = bagInfo(k);
    const why = useBlock(g, k), bt = document.createElement('button'); bt.className = 'useB';
    bt.textContent = why ? why : 'Gebruik'; bt.disabled = !!why;
    bt.onclick = () => { audio.sfx('click'); useItem(k); };
    row.append(ic, tx, bt); list.appendChild(row);
  }
  $('bagEmpty').hidden = any;
}
function closeBag() { $('bag').hidden = true; if (state === 'shop') state = 'play'; input.jump = input.talk = false; }
$('bagB').onclick = () => openBag();
$('bagClose').onclick = () => { audio.sfx('click'); closeBag(); };
function useItem(k) {
  const g = game; if (useBlock(g, k)) return false;
  if (k === 'joint') blowLite(g);   // werkt ook zonder blowhoek (race, bos)
  if (!g.player.grounded) { g.pendingUse = k; closeBag(); toast('Eerst landen…', 900); return true; }   // updateSelf start hem bij de landing
  g.pendingUse = null; bag[k]--; saveBag(); closeBag(); startSelf(g, k); return true;
}

// ---- eigen scènetjes bij gebruik ----
const SELF_T = { snort: 3.9, eat: 1.7, bonbon: 2.8, smoke: 5.8, mallow: 5.2, plat: 8.7 };
const PLAT_LEAD = 5.5;   // aanloop: licht valt uit als een kapotte lamp
const _sm = new THREE.Vector3(), _sP = new THREE.Vector3(), _sL = new THREE.Vector3(), _sF = new THREE.Vector3(), _sLf = new THREE.Vector3(), _sX = new THREE.Vector3(), _sY = new THREE.Vector3();
// klein rekwisiet zonder vaste plek in de want: wereldpositie + richting omzetten naar het hand-slot
function setPropWorld(mesh, pos, dir) {
  const slot = mesh.parent; if (!slot) return;
  slot.updateWorldMatrix(true, false);
  _bQ.setFromUnitVectors(_bZ, dir); slot.getWorldQuaternion(_bQ2).invert(); mesh.quaternion.multiplyQuaternions(_bQ2, _bQ);
  slot.worldToLocal(mesh.position.copy(pos));
}
// reuzen-marshmallow op een stokje (kinderversie): marshmallow aan de oorsprong-kant, stok loopt naar +Z
let mallowGeo = null, mallowPuffGeo = null;
function makeMallow() {
  if (!mallowGeo) {
    mallowGeo = bCol(new THREE.CylinderGeometry(0.007, 0.009, 0.34, 6).rotateX(Math.PI / 2).translate(0, 0, 0.17), 0x9a6a3a); SHARED.add(mallowGeo);
    mallowPuffGeo = bMerge([bCol(new THREE.CylinderGeometry(0.05, 0.05, 0.075, 12).rotateX(Math.PI / 2).translate(0, 0, -0.01), 0xfff4ea),
      bCol(new THREE.CylinderGeometry(0.051, 0.051, 0.03, 12).rotateX(Math.PI / 2).translate(0, 0, 0.02), 0xc8803a)]); SHARED.add(mallowPuffGeo);
  }
  const m = new THREE.Mesh(mallowGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const puff = new THREE.Mesh(mallowPuffGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: 0x3a2a20 })); m.add(puff);
  return { mesh: m, puff, ember: null, glow: null, heat: 0, tip: new THREE.Vector3(), base: new THREE.Vector3(), D: new THREE.Vector3(0, 1, 0), smokeAcc: 0, mallow: true };
}
// marshmallow vasthouden: los = stok omhoog (marshmallow boven), k → 1 = marshmallow in de mond
function holdMallow(J, ch, side, k, mouth) {
  const slot = J.mesh.parent; if (!slot) return;
  slot.updateWorldMatrix(true, false);
  const palm = _bA.setFromMatrixPosition(slot.matrixWorld);
  jointDir(ch, side, 0, _sX).negate(); jointDir(ch, side, 1, _sY).negate();   // −richting: de marshmallow-kant wijst omhoog/naar de mond
  J.D.copy(_sX).lerp(_sY, k).normalize();
  J.base.copy(palm).addScaledVector(J.D, -0.26);                                   // marshmallow 26 cm voorbij de hand
  if (k > 0 && mouth) J.base.lerp(_sm.copy(mouth).addScaledVector(J.D, -0.02), k);
  setPropWorld(J.mesh, J.base, _sF.copy(J.D).negate());
  J.tip.copy(J.base);
}
function makeCandy(color, big) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.032 : 0.02, 10, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.3 }));
  if (!big) m.scale.set(1, 0.7, 1.5);   // pil/snoepje: langwerpig
  return m;
}
// 'z'-plaatje voor de slaap-variant (kinderversie)
let _zzzTex = null;
function zzzTexture() {
  if (_zzzTex) return _zzzTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
  x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 6; x.strokeStyle = '#1d1240'; x.strokeText('z', 32, 34); x.fillStyle = '#fff'; x.fillText('z', 32, 34);
  _zzzTex = new THREE.CanvasTexture(cv); _zzzTex.colorSpace = THREE.SRGBColorSpace; SHARED.add(_zzzTex); return _zzzTex;
}
function startSelf(g, k) {
  const p = g.player, K = KIDS();
  const kind = k === 'plat' ? 'plat' : PILLS[k] ? 'eat' : k === 'lijntje' ? (K ? 'bonbon' : 'snort') : (K ? 'mallow' : 'smoke');
  const s = g.self = { kind, item: k, anim: 0, ev: {}, pose: mkPose(), walk: 0, rootPos: p.pos.clone(), curYaw: p.yaw, yaw: p.yaw, cut: 1, ns: 1, nv: 0, stretch: 0, len: SELF_T[kind], cam: kind !== 'eat' };
  p.vel.set(0, 0, 0); p.ch.root.rotation.order = 'YXZ';
  s.head = p.ch.root.getObjectByName('head')?.parent || null;
  if (s.cam) { $('ctl').classList.add('scene'); letterbox(true); }
  clearHint(); hideSay(); $('talkB').hidden = true;
  if (kind === 'plat') {   // sterretjes (18+) of zzz'jes (kinderversie) rond het hoofd
    s.stars = []; const tex = K ? zzzTexture() : glowTex;
    for (let i = 0; i < 5; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: K ? 0xbfe8ff : [0xffd84a, 0xffffff, 0xff9ae6][i % 3], transparent: true, depthWrite: false, opacity: 0 })); sp.scale.setScalar(K ? 0.22 : 0.16); g.scene.add(sp); s.stars.push(sp); }
    s.light0 = [g.moon.intensity, g.heroLight.intensity]; s.beatT = 0;
    showSay('Snuf', TX().platSay0, false);
  } else if (kind === 'smoke' || kind === 'mallow') {
    s.J = kind === 'mallow' ? makeMallow() : makeJoint(); s.J.heat = 0; p.ch.attach('handL', s.J.mesh);
    if (kind === 'smoke') {   // aansteker met vlammetje
      s.lighter = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.016), new THREE.MeshStandardMaterial({ color: 0xd2382a, roughness: 0.4 }));
      s.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.flame.position.set(0, 0.05, 0); s.flame.scale.setScalar(0.001); s.lighter.add(s.flame);
      p.ch.attach('handR', s.lighter); s.lighter.position.set(0, 0.03, 0.02);
    }
  } else if (kind === 'snort') {
    s.zak = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.01), new THREE.MeshStandardMaterial({ color: 0xf4f4ff, transparent: true, opacity: 0.85, roughness: 0.2 }));
    p.ch.attach('handR', s.zak); s.zak.position.set(0, 0.03, 0.03);
    s.line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3 }));
    s.line.scale.set(1, 1, 0.001); s.line.visible = false; p.ch.attach('handL', s.line);
    s.puffs = s.puffs || makePuffs(g.scene);
  } else {
    const col = PILLS[k] ? parseInt(PILLS[k].kleur.slice(1), 16) : 0xff5ad8;
    s.candy = PILLS[k]?.legend ? legend.makeProp(k) : PILLS[k]?.drink ? makeGlass(PILLS[k]) : makeCandy(col, kind === 'bonbon'); p.ch.attach('handR', s.candy); s.candy.position.set(0, 0.02, 0.04);
  }
}
function endSelf(g, done) {
  const s = g.self, p = g.player; if (!s) return;
  s.anim = -1; g.self = null;
  for (const [slot, o] of [['handL', s.J?.mesh], ['handR', s.lighter], ['handL', s.line], ['handR', s.zak], ['handR', s.candy]]) {
    if (!o) continue; if (o.parent) p.ch.detach(slot);
    o.traverse(q => { if (q.material) q.material.dispose(); if (q.geometry && !SHARED.has(q.geometry)) q.geometry.dispose(); });
  }
  if (s.head) s.head.scale.set(1, 1, 1);
  if (s.stars) for (const sp of s.stars) { g.scene.remove(sp); sp.material.dispose(); }
  p.ch.root.rotation.x = p.ch.root.rotation.z = 0;
  $('cloudFx').style.opacity = 0; if (s.kind === 'plat') $('fade').style.opacity = 0;
  if (s.cam) { $('ctl').classList.remove('scene'); letterbox(false); cam.yaw = s.yaw + Math.PI; cam.dragT = 0; g.camera.fov = fovFor(innerWidth / innerHeight); g.camera.updateProjectionMatrix(); }
  if (!done) { p.ch.setNose?.(1, 1, 1, 0); return; }
  if (s.kind === 'plat') { if (s.light0) { g.moon.intensity = s.light0[0]; g.heroLight.intensity = s.light0[1]; } audio.setSlow?.(0); hideSay(); platAftermath(g); }
  else if (s.kind === 'eat') takePill(s.item);
  else if (s.kind === 'snort' || s.kind === 'bonbon') startTrip();
  else { if (g.blow) { g.blow.stretch = s.stretch; } startHigh(g); }
}
function selfPose(s, T, t, g) {
  const P = s.pose, ch = g.player.ch; resetPose(P);
  P.w = Math.min(1, T / 0.2);
  set6(P.gL, -0.45, 0.52 + Math.sin(t * 2.4) * 0.02, 0.12, 0, 0, 0.3); set6(P.gR, 0.45, 0.52 + Math.sin(t * 2.4 + 1) * 0.02, 0.12, 0, 0, -0.3);
  mouthOf(ch, _sm); s.mouth = s.mouth || new THREE.Vector3(); s.mouth.copy(_sm);
  if (s.kind === 'plat') {
    if (T < PLAT_LEAD) { const k = T / PLAT_LEAD; P.hrz += Math.sin(t * 2.3) * 0.2 * k; P.lz += Math.sin(t * 1.7) * 0.08 * k; P.eye = 1 - 0.6 * k; return P; }
    T = T - PLAT_LEAD + 1.45;
    const w = sst(0, 0.4, T) * (1 - sst(1.0, 1.3, T)), fl = sst(1.0, 1.25, T);
    P.hry += Math.sin(t * 7) * 0.5 * w; P.hrz += Math.sin(t * 5) * 0.3 * w; P.eye = 0.35 + 0.3 * Math.abs(Math.sin(t * 9)) * w; P.mo = 0.4 * w;
    mix6(P.gL, w, -0.55, 0.95 + Math.sin(t * 11) * 0.1, 0.2, 0, 0, 0.9); mix6(P.gR, w, 0.55, 0.95 + Math.cos(t * 11) * 0.1, 0.2, 0, 0, -0.9);
    mix6(P.gL, fl, -0.6, 0.6, 0.1, 0, 0, 1.4); mix6(P.gR, fl, 0.6, 0.6, 0.1, 0, 0, -1.4); P.eye += (0.05 - P.eye) * fl; P.mo += 0.5 * fl;
  } else if (s.kind === 'eat' || s.kind === 'bonbon') {
    const k = sst(0.05, 0.5, T) * (1 - sst(0.75, 1.1, T));
    jointDir(ch, 1, 1, _bD); tokePose(P, 1, k, 0, 0, 0, s.mouth, _bD);
    const sw = sst(0.5, 0.65, T) * (1 - sst(1.0, 1.3, T));   // slikken: hoofd achterover, ogen dicht
    P.hrx += -0.35 * sw; P.eye += (0.2 - P.eye) * sw; P.mo += Math.max(0, Math.sin(t * 16)) * 0.3 * sst(0.6, 0.8, T) * (1 - sst(1.4, 1.6, T));
    if (s.kind === 'bonbon') { const f = sst(1.0, 1.3, T); P.eye += (1.2 - P.eye) * f; P.eyeS += 0.4 * f; P.mo += 0.6 * f; P.sy += 0.06 * f * Math.sin(t * 30); mix6(P.gL, f, -0.42, 1.0, 0.3, -1.5, 0, 0.9); mix6(P.gR, f, 0.42, 1.0, 0.3, -1.5, 0, -0.9); }
  } else if (s.kind === 'snort') {
    // 1) zakje tikken boven de linkerwant (rug van de hand), 2) want naar het neusgat, 3) SNUIF, 4) hoofd achterover, schudden
    const kt = sst(0.05, 0.45, T) * (1 - sst(1.25, 1.5, T)), tap = Math.max(0, Math.sin(t * 22)) * sst(0.5, 0.6, T) * (1 - sst(1.1, 1.2, T));
    mix6(P.gL, kt, -0.08, 0.66, 0.42, 0, 0, 0.2); mix6(P.gR, kt, 0.06, 0.8 + 0.04 * tap, 0.42, 0, 0, -1.6 - 0.3 * tap);
    P.hrx += 0.35 * kt; P.eye += (0.75 - P.eye) * kt;
    const kn = sst(1.3, 1.85, T) * (1 - sst(2.45, 2.6, T));
    if (kn > 0) { mix6(P.gL, kn, -0.1, 0.95, 0.45, -0.3, 0, 1.0); ch.getAnchor('nostrilL', P.wL); P.wL.y -= 0.035; P.wLw = kn; P.hrx += 0.15 * kn; }
    const ks = sst(1.9, 2.0, T) * (1 - sst(2.4, 2.5, T)); P.eye += (0.1 - P.eye) * ks; P.hrz += Math.sin(t * 31) * 0.03 * ks;
    const kp = sst(2.45, 2.6, T); P.hrx += -0.45 * kp * (1 - sst(2.9, 3.3, T)); P.eye += (1.25 - P.eye) * kp; P.eyeS += 0.4 * kp; P.mo += 0.8 * kp; P.brow += 0.07 * kp;
    if (T > 2.9 && T < 3.5) { const tau = T - 2.9; P.hrz += Math.sin(tau * 44) * 0.45 * Math.sin(Math.min(1, tau / 0.6) * Math.PI); }
    mix6(P.gR, kp, 0.42, 1.0, 0.3, -1.5, 0, -1.2); mix6(P.gL, kp, -0.42, 1.0, 0.3, -1.5, 0, 1.2);
  } else {
    // joint (zelf aansteken) of reuzen-marshmallow (opeten)
    const sm = s.kind === 'smoke';
    const km = sst(0.05, 0.6, T) * (1 - sst(sm ? 3.0 : 2.4, sm ? 3.4 : 2.8, T));
    const inh = sm ? sst(1.0, 1.3, T) * (1 - sst(2.9, 3.05, T)) : 0, hold = sst(sm ? 3.0 : 2.4, sm ? 3.2 : 2.6, T) * (1 - sst(sm ? 3.65 : 2.95, sm ? 3.8 : 3.05, T));
    const ex = sm ? sst(3.7, 3.85, T) * (1 - sst(4.4, 4.7, T)) : sst(3.0, 3.1, T) * (1 - sst(3.4, 3.6, T));
    jointDir(ch, -1, 1, _bD); tokePose(P, -1, km, inh, hold, ex, s.mouth, _bD);
    if (!sm && T > 0.6 && T < 2.4) P.mo += Math.max(0, Math.sin(t * 13)) * 0.45;   // kauwen
    if (sm) {   // aansteker naar het puntje
      const kl = sst(0.45, 0.8, T) * (1 - sst(1.35, 1.6, T));
      if (kl > 0 && s.J) { mix6(P.gR, kl, 0.1, 0.8, 0.55, -1.0, 0, -0.4); P.wR.copy(s.J.tip).addScaledVector(_bUp, -0.06); P.wRw = kl; }
    }
    const kc = sm ? sst(4.3, 4.4, T) * (1 - sst(4.8, 5.0, T)) : 0;
    if (kc > 0) { const c = Math.max(0, Math.sin((T - 4.3) * 19)) * kc; mix6(P.gR, kc, 0.06, 0.9, 0.55, -1.3, 0, 0.6); P.lx += 0.25 * c; P.eye = 0.25 + 0.5 * (1 - c); }
    const kz = sst(sm ? 4.8 : 3.6, sm ? 5.1 : 3.9, T);
    if (kz > 0) { P.eye += (0.42 - P.eye) * kz; P.hrz += kz * Math.sin(t * 1.3) * 0.18; P.sy += kz * Math.sin(t * 2.2) * 0.08;
      mix6(P.gL, kz, -0.55, 0.62 + Math.sin(t * 1.7) * 0.12, 0.2, 0, 0, 0.6); mix6(P.gR, kz, 0.55, 0.62 + Math.sin(t * 1.7 + 2) * 0.12, 0.2, 0, 0, -0.6); }
    P.km = km; P.inh = inh; P.hold = hold; P.ex = ex;
  }
  return P;
}
function updateSelf(dt, t) {
  const g = game, s = g?.self;
  // in de lucht gekozen rugzak-item: starten zodra Snuf weer staat
  if (g?.pendingUse && !(s?.anim >= 0) && state === 'play' && g.player.grounded && g.player.alive) { const k = g.pendingUse; g.pendingUse = null; useItem(k); return; }
  if (!s || s.anim < 0) return;
  const p = g.player, ch = p.ch, K = KIDS();
  s.anim += dt; let T = s.anim; const ev = s.ev, once = k => (ev[k] ? false : (ev[k] = true));
  p.vel.x = p.vel.z = 0; p.yaw = s.yaw; s.rootPos.copy(p.pos); s.curYaw = s.yaw;
  s.pose = selfPose(s, T, t, g);
  const P = s.pose, sm = g.blow?.smoke;
  // rekwisieten volgen (na de karakter-update van deze frame)
  if (s.kind === 'plat' && T < PLAT_LEAD) {
    // aanloop: licht flikkert steeds erger, beeld helt over, hartslag-bonk, stemmen weg
    const k = T / PLAT_LEAD, K2 = KIDS();
    const off = Math.random() < (K2 ? 0.06 : 0.1) + 0.5 * k * k * (K2 ? 0.5 : 1);
    const lv = off ? (K2 ? 0.45 : 0.08) : 1 - 0.3 * k;
    g.moon.intensity = s.light0[0] * lv; g.heroLight.intensity = s.light0[1] * lv;
    $('fade').style.background = '#000'; $('fade').style.transition = 'none'; $('fade').style.opacity = (off ? (K2 ? 0.35 : 0.75) : 0.15 * k).toFixed(2);
    ch.root.rotation.order = 'YXZ'; ch.root.rotation.z = Math.sin(t * 2.1) * 0.15 * k;
    g.camera.rotateZ(Math.sin(t * 0.9) * 0.12 * k);
    s.beatT -= dt; if (s.beatT <= 0) { s.beatT = 0.95 - 0.5 * k; audio.sfx('land'); g.shake = Math.max(g.shake, 0.06 + 0.1 * k); }
    audio.setSlow?.(k); hideSubs();
  } else if (s.kind === 'plat') {
    if (once('cut')) { clearUps(g); g.moon.intensity = s.light0[0]; g.heroLight.intensity = s.light0[1]; audio.sfx('stomp'); toast(TX().platToast, 2000); hideSay(); }
    const T0 = T; T = T - PLAT_LEAD + 1.45;
    // duizelig wiebelen → achterover plat (met stuiter) → sterretjes → zwart → wakker bij het checkpoint
    const root = ch.root; root.rotation.order = 'YXZ';
    const fall = sst(1.0, 1.45, T), bounce = T > 1.45 ? Math.exp(-(T - 1.45) * 6) * Math.sin((T - 1.45) * 18) * 0.15 : 0;
    root.rotation.x = -1.45 * fall + bounce; root.rotation.z = Math.sin(t * 6) * 0.25 * (1 - fall) * sst(0, 0.4, T);
    if (T > 1.4 && once('thud')) { audio.sfx('land'); g.shake = 0.35; audio.sfx(KIDS() ? 'chill' : 'bounce'); }
    const head = ch.getAnchor('head', _sP);
    s.stars.forEach((sp, i) => { const a = t * 3 + i * 1.257; sp.position.set(head.x + Math.cos(a) * 0.3, head.y + 0.25 + Math.sin(t * 4 + i) * 0.04, head.z + Math.sin(a) * 0.3); sp.material.opacity = sst(1.3, 1.6, T) * (1 - sst(3.6, 4.0, T)); });
    if (T > 1.6 && Math.random() < dt * 1.2) audio.sfx(KIDS() ? 'chill' : 'orb');
    $('fade').style.background = '#000'; $('fade').style.transition = 'none'; $('fade').style.opacity = (T0 - PLAT_LEAD < 0.7 ? 1 : sst(2.9, 3.7, T)).toFixed(2);   // ineens uit
  } else if (s.kind === 'eat' || s.kind === 'bonbon') {
    if (T > 0.55 && once('gulp')) { audio.sfx('gulp'); if (s.candy) s.candy.visible = false; if (s.kind === 'eat') showSay('Snuf', TX().selfPill, false); }
    if (s.kind === 'bonbon') {
      if (T > 0.15 && once('b0')) showSay('Snuf', TX().selfSniff[0], false);
      if (T > 0.6 && once('b1')) { showSay('Snuf', TX().selfSniff[1], false); audio.sfx('sniff'); }
      if (T > 0.7 && T < 2.4 && Math.random() < dt * 25) g.sparkles?.burst?.(mouthOf(ch, _sm), 2, [0xff5ad8, 0xffd84a, 0x5fffd0, 0xffffff]);
      let nt = 1 + 0.7 * sst(0.7, 1.6, T) - 0.25 * sst(2.0, 2.8, T); noseSpring(s, nt, dt);
      if (T > 1.3 && once('pop')) { s.nv += 10; audio.sfx('bounce'); flashWhite(); g.shake = 0.3; showSay('Snuf', TX().selfSniff[2], false); }
      ch.setNose?.(s.ns, s.ns, s.ns, 0.35 * sst(0.8, 1.4, T));
    }
  } else if (s.kind === 'snort') {
    const palmL = ch.getAnchor('handL', _sP), y = s.yaw;
    _sF.set(Math.cos(y), 0, -Math.sin(y));                   // lijntje dwars over de rug van de want
    const u = clamp((T - 1.9) / 0.5, 0, 1);
    if (T > 0.75) s.line.visible = u < 0.98;
    s.line.scale.z = Math.max(0.001, (T < 0.75 ? 0 : Math.min(1, (T - 0.75) / 0.4)) * 0.1 * (1 - u));
    setPropWorld(s.line, _sL.copy(palmL).addScaledVector(_bUp, 0.05).addScaledVector(_sF, -0.05 + 0.1 * u), _sF);
    if (T > 0.55 && T < 1.15 && Math.random() < dt * 8) audio.sfx('click');
    if (T > 0.3 && once('s0')) showSay('Snuf', TX().selfSniff[0], false);
    if (T > 1.9 && once('s1')) { audio.sfx('sniff'); showSay('Snuf', TX().selfSniff[1], false); }
    if (T > 1.9 && T < 2.4 && Math.random() < dt * 60) { const n = ch.getAnchor('nostrilL', _sm); s.puffs.emit(_sL, (n.x - _sL.x) * 3, (n.y - _sL.y) * 3, (n.z - _sL.z) * 3, 0.3); }
    s.puffs.update(dt);
    let nt = 1 + 0.9 * sst(1.9, 2.4, T); if (T > 2.6) nt = 1.6; if (T > 3.3) nt = 1.3;
    noseSpring(s, nt, dt);
    if (T > 2.5 && once('boing')) { s.nv += 14; audio.sfx('bounce'); flashWhite(); g.shake = 0.45; showSay('Snuf', TX().selfSniff[2], false); }
    ch.setNose?.(s.ns, s.ns, s.ns, 0.6 * sst(1.9, 2.4, T));
  } else {
    const smk = s.kind === 'smoke', J = s.J;
    if (smk) {
      holdJoint(J, ch, -1, P.km || 0, s.mouth);
      J.heat += ((T > 0.85 && T < 1.5 ? 0.6 : 0) + (P.inh > 0 ? 0.35 + 0.65 * P.inh : 0.2) - J.heat) * Math.min(1, dt * 5);
      emberGlow(J, dt, sm, T > 1 ? 4 : 0);
      if (s.flame) { const on = T > 0.75 && T < 1.45; s.flame.scale.setScalar(on ? 0.06 + Math.random() * 0.02 : 0.001); }
      if (T > 0.72 && once('light')) audio.sfx('lighter');
      if (T > 1.0 && once('drag')) { audio.sfx('toke', { dur: 2.0 }); showSay('Snuf', TX().hjDrag, false); }
      if (P.inh > 0.3 && sm && Math.random() < dt * 40) { const q = J.tip, m = s.mouth; sm.emit(q.x, q.y, q.z, (m.x - q.x) * 4, (m.y - q.y) * 4, (m.z - q.z) * 4, 0.28, 0.02, 0.06, 0.45); }
      if (T > 3.1 && once('hold')) showSay('Snuf', TX().hjHold, false);
      if (T > 3.7 && once('blow')) { audio.sfx('exhale'); hideSay(); }
      if (T > 3.75 && T < 4.5 && sm) {
        _sF.set(-Math.cos(s.yaw) * 1.1 + Math.sin(s.yaw) * 0.8, 0.1, Math.sin(s.yaw) * 1.1 + Math.cos(s.yaw) * 0.8).normalize();
        s.blowAcc = (s.blowAcc || 0) + dt * 70; while (s.blowAcc > 1) { s.blowAcc -= 1; exhaleFrom(sm, s.mouth, _sF, 1, 1.5, true); }
      }
      const co = sst(3.8, 4.2, T) * (1 - sst(4.4, 4.9, T)) * 0.75; $('cloudFx').style.opacity = co.toFixed(2);
      if (T > 4.3 && once('cough')) audio.sfx('cough', { n: 3, pitch: 0.8 });
      if (T > 4.8 && once('line')) say('Snuf', TX().selfLine, 3400);
      s.stretch = sst(4.9, 5.6, T);
    } else {
      holdMallow(J, ch, -1, P.km || 0, s.mouth);
      const bite = sst(0.7, 2.3, T); J.puff.scale.setScalar(Math.max(0.05, 1 - 0.9 * bite));
      if (T > 0.6 && once('nom')) showSay('Snuf', TX().hjDrag, false);
      if (T > 0.7 && T < 2.3 && Math.random() < dt * 4) audio.sfx('talk', { pitch: 0.6 });
      if (T > 2.5 && once('hold')) showSay('Snuf', TX().hjHold, false);
      if (T > 3.0 && once('burp')) { audio.sfx('bounce'); audio.sfx('laugh', { pitch: 1.4 }); hideSay(); g.sparkles?.burst?.(mouthOf(ch, _sm), 40, [0xff9ae6, 0xffd84a, 0x9ad8ff, 0xffffff]); }
      if (T > 3.6 && once('line')) say('Snuf', TX().selfLine, 3400);
      s.stretch = sst(3.8, 4.6, T);
    }
    if (s.head) { const q = P.hold || 0; s.head.scale.set(1 + 0.12 * q, 1 - 0.02 * q, 1 + 0.06 * q); }
    if (smk) ch.setNose?.(1, 1, 1, 0.45 * (P.hold || 0) + 0.15 * (P.ex || 0));
    if (T > 4.4 - (smk ? 0 : 0.6) && once('stretchS')) audio.sfx('stretch');
  }
  if (s.anim > s.len) endSelf(g, true);
}
// close-up camera voor de eigen scènetjes (botst niet door muren)
function selfCamera(dt, t) {
  const g = game, s = g.self, c = g.camera, ch = g.player.ch, T = s.anim, S = g.player.pos;
  const y = s.yaw; _sF.set(Math.sin(y), 0, Math.cos(y)); _sLf.set(-Math.cos(y), 0, Math.sin(y));
  const m = s.mouth || mouthOf(ch, _sm);
  let fov = 42;
  const late = s.kind === 'smoke' ? 4.85 : s.kind === 'mallow' ? 3.7 : 99, mid = s.kind === 'smoke' ? 3.7 : 99;
  const far = (s.kind === 'bonbon' || s.kind === 'mallow' ? 1.4 : s.kind === 'plat' ? 2.4 : 1) * (0.75 + 0.25 * noseBase);
  if (T < mid) { _sP.copy(m).addScaledVector(_sLf, 0.8 * far).addScaledVector(_sF, 0.6 * far); _sP.y = m.y + 0.06; _sL.copy(m).addScaledVector(_sF, 0.05).addScaledVector(_sLf, 0.05); if (s.kind === 'snort' || s.kind === 'bonbon') { ch.getAnchor('nose', _sY); _sL.lerp(_sY, 0.4); }
    if (s.kind === 'snort' && T < 1.35) { ch.getAnchor('handL', _sL); _sL.y = Math.max(_sL.y + 0.05, m.y - 0.18); _sP.copy(_sL).addScaledVector(_sLf, 0.45).addScaledVector(_sF, 0.55); _sP.y += 0.22; } }
  else if (T < late) { _sP.copy(S).addScaledVector(_sLf, 1.15).addScaledVector(_sF, 0.9); _sP.y = S.y + 0.9; ch.getAnchor('head', _sL); fov = 46; }
  else { _sP.copy(S).addScaledVector(_sLf, 2.2).addScaledVector(_sF, 1.4); _sP.y = S.y + 1.3; _sL.copy(S); _sL.y += 0.7; fov = 50; }
  // nooit door muren/bomen
  _sY.subVectors(_sP, _sL); const L = _sY.length(); _sY.multiplyScalar(1 / L);
  const free = Math.min(camClearance(_sL, _sY, L), camIndexHit(g.camIndex, _sL, _sY, L)) - 0.12;
  _sP.copy(_sL).addScaledVector(_sY, Math.max(0.3, Math.min(L, free)));
  if (s.cut) { s.cut = 0; cam.pos.copy(_sP); cam.look.copy(_sL); c.fov = fov; }
  else { cam.pos.lerp(_sP, 1 - Math.exp(-dt * 4)); cam.look.lerp(_sL, 1 - Math.exp(-dt * 7)); }
  c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 5));
  const a = s.stretch || 0, f0 = c.fov; c.fov = f0 + Math.sin(t * 2.1) * 9 * a; c.updateProjectionMatrix(); c.fov = f0;
  c.position.copy(cam.pos);
  if (g.shake > 0) { c.position.x += (Math.random() - 0.5) * g.shake * 0.2; c.position.y += (Math.random() - 0.5) * g.shake * 0.2; }
  c.lookAt(cam.look);
  if (a > 0 && g.blow) { c.rotateZ(Math.sin(t * 1.3) * 0.08 * a); applyStretch(c, a, t); }
}

// ---------- Combo's: meerdere effecten tegelijk, steeds heftiger ----------
// Combo-niveau = aantal actieve 'op'-effecten (trip + HIGH + elke pil). Elk niveau erbij: meer gezichten, harder
// uitrekken, kleuren draaien, dubbelzien (post-pass), meer stemmen, zwaardere audio. Elk gebruik maakt de neus
// blijvend groter (krimpt heel langzaam als je nuchter speelt) en de kater daarna zwaarder. Te gek = even plat.
let usesTotal = store.get('uses', 0), noseBase = store.get('nose', 1);
if (!(usesTotal >= 0 && usesTotal < 1e6)) usesTotal = 0;            // kapotte opslag (tekst, NaN, null) → standaard
if (!(noseBase >= 1 && noseBase <= 40)) noseBase = 1;
const recentUses = [];
function comboLevel(g) { let n = (g.trip > 0 ? 1 : 0) + (g.high > 0 ? 1 : 0); if (g.pills) for (const k in g.pills) n++; return n + (g.extra ? g.extra.length : 0); }
const MAX_DOSES = 5;
// hoeveel doses van één soort er actief zijn (basis + extra's)
function doseCount(g, kind, k) {
  let n = kind === 'trip' ? (g.trip > 0 ? 1 : 0) : kind === 'high' ? (g.high > 0 ? 1 : 0) : (g.pills?.[k] > 0 ? 1 : 0);
  if (g.extra) for (const d of g.extra) if (d.kind === kind && d.k === (k ?? null)) n++;
  return n;
}
// basis-dosis op: neem een lopende extra van dezelfde soort over (dan nog geen nasleep)
function promoteDose(g, kind, k) {
  const ex = g.extra; if (!ex) return false;
  for (let i = 0; i < ex.length; i++) {
    const d = ex[i]; if (d.kind !== kind || d.k !== (k ?? null)) continue;
    ex.splice(i, 1);
    if (kind === 'trip') g.trip = d.t; else if (kind === 'high') g.high = d.t; else g.pills[k] = d.t;
    return true;
  }
  return false;
}
// extra doses tellen af; een uitgewerkte extra geeft alleen wat kater-schuld
function updateExtras(dt) {
  const g = game, ex = g?.extra; if (!ex || !ex.length) return;
  for (let i = ex.length - 1; i >= 0; i--) {
    ex[i].t -= dt;
    if (ex[i].t <= 0) { const d = ex.splice(i, 1)[0]; const H = heavyness(g); startAfter(g, d.kind === 'trip' ? 'down' : d.kind === 'high' ? 'munch' : 'kater', 6 * H, afterK(H)); }
  }
}
// hoe zwaar de nasleep wordt: groeit met elk gebruik deze sessie en met de hoogste combo
function heavyness(g) { return Math.min(3, (1 + 0.12 * usesTotal) * (1 + 0.3 * Math.max(0, (g.comboPeak || 1) - 1))); }
const afterK = H => clamp((H - 1) / 1.6, 0, 1);
function noteUse(g, kind) {
  usesTotal++; store.set('uses', usesTotal);
  noseBase = noseBase * 1.12; store.set('nose', noseBase);
  g.noseBounce = 1; recentUses.push(tAll);
  if (comboLevel(g) > MAX_DOSES) g.platPending = true;   // de 6e erbij: Snuf gaat plat
  for (const k of ['down', 'kater', 'munch']) if (g[k] > 0) { g.katerDebt = (g.katerDebt || 0) + g[k]; g.debtK = Math.max(g.debtK || 0, g[k + 'K'] || 0); g[k] = 0; g[k + 'K'] = 0; }
  g.comboPeak = Math.max(g.comboPeak || 0, comboLevel(g));
  g.sayFxT = 4;
}
// Kater-schuld: zolang er nog iets werkt komt de nasleep niet; die wordt opgespaard. Pas als álles uitgewerkt is
// komt één gecombineerde downer/kater/trek (max 120 s, kinderversie max 40 s), zwaarder naarmate de schuld groter is.
function startAfter(g, type, dur, k) {
  if (comboLevel(g) > 0) { g.katerDebt = (g.katerDebt || 0) + dur; g.debtK = Math.max(g.debtK || 0, k); return false; }
  const debt = g.katerDebt || 0, total = Math.min(10, dur + debt);   // nooit langer dan 10 s; de schuld maakt hem wel zwaarder
  g[type] = Math.max(g[type] || 0, total); g[type + 'K'] = KIDS() ? 0 : clamp(Math.max(k, g.debtK || 0) + debt / 120, 0, 1);
  g.katerDebt = 0; g.debtK = 0;
  if (debt > 1) setTimeout(() => { if (game === g && (g[type] > 0)) say('Snuf', pickT('debtSays'), 3400); }, 2600);
  return true;
}
function effSpeed(g) {
  // alle boosts vermenigvuldigen (elke dosis telt), met een plafond zodat het bestuurbaar blijft
  let m = Math.pow(2.3, doseCount(g, 'trip')) * Math.pow(1.4, doseCount(g, 'pill', 'roze')) * Math.pow(1.2, doseCount(g, 'pill', 'bier'));
  if (g.high > 0) m *= 0.95;
  if (g.down > 0) m *= KIDS() ? 0.8 : lerp(0.55, 0.38, g.downK || 0);
  if (g.kater > 0) m *= KIDS() ? 0.9 : lerp(0.78, 0.55, g.katerK || 0);
  if (g.munch > 0) m *= lerp(0.8, 0.6, g.munchK || 0);
  return clamp(m * (g.lgSpeed || 1), 0.3, 4);
}
function effJump(g) {
  let m = Math.pow(1.15, doseCount(g, 'trip')) * Math.pow(1.6, doseCount(g, 'pill', 'blauw')) * Math.pow(1.15, doseCount(g, 'pill', 'whisky'));
  if (g.down > 0) m *= 0.8;
  if (g.kater > 0 && !KIDS()) m *= lerp(0.95, 0.8, g.katerK || 0);
  return clamp(m * (g.lgJump || 1), 0.5, 2.6);
}
const effGrav = g => Math.max(0.2, Math.pow(0.33, doseCount(g, 'pill', 'groen')) * Math.pow(0.55, doseCount(g, 'pill', 'bubbel'))) * (g.lgGrav ?? 1);
// neus: Snufs setNose wordt omwikkeld zodat elke aanroep meeschaalt met de blijvende neusgroei (+ stuiter bij gebruik)
let noseMul = 1;
function wrapNose(ch) {
  const raw = ch.setNose; if (!raw || ch._noseWrapped) return; ch._noseWrapped = true; ch._noseRaw = raw;
  ch.setNose = (sx = 1, sy = sx, sz = sx, red = 0) => raw(sx * noseMul, sy * noseMul, sz * noseMul, red);
  ch.setNose(1, 1, 1, 0);
}

// ---- post-pass (alleen bij combo ≥ 2): kleurschifting, dubbelzien, caleidoscoop-draaiing, ademend beeld ----
const post = { rt: null, scene: null, cam: null, mat: null, amt: 0, kal: 0, breath: 0, w: 0, h: 0 };
function postInit() {
  post.scene = new THREE.Scene(); post.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  post.mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uAmt: { value: 0 }, uT: { value: 0 }, uKal: { value: 0 }, uBreath: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmt, uT, uKal, uBreath; varying vec2 vUv;
      void main(){
        vec2 c = vUv - 0.5;
        c *= 1.0 - uBreath * (0.035 * sin(uT * 1.6) + 0.02);
        float a = uKal * 0.22 * sin(uT * 0.55);
        vec2 r = mat2(cos(a), -sin(a), sin(a), cos(a)) * c;
        vec2 uv = r + 0.5;
        float o = uAmt * 0.009;
        vec3 col = vec3(texture2D(tDiffuse, uv + vec2(o, o * 0.3)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(o, o * 0.3)).b);
        vec3 gh = texture2D(tDiffuse, uv + vec2(sin(uT * 0.9), cos(uT * 0.7)) * 0.028 * uAmt).rgb;
        col = mix(col, gh, 0.3 * min(1.0, uAmt));
        vec3 ka = texture2D(tDiffuse, 0.5 + abs(r) * vec2(1.0, 1.0)).rgb;
        col = mix(col, ka, 0.22 * uKal * (0.5 + 0.5 * sin(uT * 0.8)));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post.mat); q.frustumCulled = false; post.scene.add(q);
}
const _pv2 = new THREE.Vector2();
function renderFrame() {
  const usePost = game && view.scene === game.scene && post.amt > 0.01;
  if (!usePost) { renderer.render(view.scene, view.camera); return; }
  if (!post.mat) postInit();
  renderer.getDrawingBufferSize(_pv2);
  const sc = [0.8, 0.7, 0.6, 0.5][qLevel] || 0.5, w = Math.max(64, _pv2.x * sc | 0), h = Math.max(64, _pv2.y * sc | 0);
  if (!post.rt || post.w !== w || post.h !== h) {
    post.rt?.dispose(); post.w = w; post.h = h;
    post.rt = new THREE.WebGLRenderTarget(w, h); post.rt.texture.colorSpace = THREE.SRGBColorSpace;
  }
  renderer.setRenderTarget(post.rt); renderer.render(view.scene, view.camera); renderer.setRenderTarget(null);
  const u = post.mat.uniforms; u.tDiffuse.value = post.rt.texture; u.uAmt.value = post.amt; u.uT.value = tAll; u.uKal.value = post.kal; u.uBreath.value = post.breath;
  renderer.render(post.scene, post.cam);
}
function postDispose() { post.rt?.dispose(); post.rt = null; post.amt = 0; }

// ---- centraal: kleurfilter, chip, audio, zinnetjes, neus, plat-gaan (elke frame, echte tijd) ----
let fxFilter = '', fxAudio = '', fxAudioT = 0, fxChip = '';
function schijfVan5(g) {
  const el = $('schijf'); el.textContent = TX().schijf; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 3200);
  audio.sfx('win'); audio.sfx('checkpoint'); flashWhite(); g.shake = Math.max(g.shake, 0.3);
  g.sparkles?.burst?.(tmpV.copy(g.player.pos).setY(g.player.pos.y + 1.2), 120, [0x5fff8a, 0xffd84a, 0xff5ad8, 0x5fd8ff, 0xffffff]);
}
function updateFx(dt, t) {
  const g = game; if (!g?.player) return;
  const p = g.player, lvl = comboLevel(g), K = KIDS(), X = TX(), b = g.blow;
  const after = g.down > 0 || g.kater > 0 || g.munch > 0, scene = g.self?.anim >= 0 || g.sniff?.anim >= 0 || b?.anim >= 0;
  if (lvl > 0) g.comboPeak = Math.max(g.comboPeak || 0, lvl); else if (!after) g.comboPeak = 0;
  if (lvl >= MAX_DOSES && (g.combo || 0) < MAX_DOSES) schijfVan5(g);
  g.combo = lvl;
  // --- neus: blijvend groter, stuiter bij gebruik, in een paar minuten weer kleiner als je nuchter bent ---
  if (lvl === 0 && !after && noseBase > 1) { noseBase = Math.max(1, noseBase * Math.pow(0.99, dt / 2.5)); g.noseSaveT = (g.noseSaveT || 0) + dt; if (g.noseSaveT > 10) { g.noseSaveT = 0; store.set('nose', noseBase); } }
  g.noseBounce = Math.max(0, (g.noseBounce || 0) - dt * 1.4);
  const nb = g.noseBounce, newMul = noseBase * (1 + 0.25 * doseCount(g, 'pill', 'schnaps')) * (1 + 0.35 * nb * Math.sin((1 - nb) * 14) * nb);
  if (Math.abs(newMul - noseMul) > 0.001) { noseMul = newMul; if (!(g.trip > 0) && !(g.down > 0) && !scene) p.ch.setNose?.(1, 1, 1, 0); }
  // --- kleurfilter van het canvas (stapelbaar) ---
  let f = '';
  if (g.trip > 0) f += `hue-rotate(${Math.round((t * 112) % 360)}deg) saturate(${lvl >= 2 ? 1.3 : 1.8}) contrast(1.04) `;
  if (lvl < 2) {   // los effect: eigen kleur; bij een combo neemt het combo-filter het over (anders stapelt het tot onleesbaar)
    if (g.high > 0) f += 'saturate(1.5) contrast(.92) brightness(1.06) ';
    if (g.pills) for (const k in g.pills) f += PILLS[k].css + ' ';
  }
  if (lvl >= 2) f += `hue-rotate(${Math.round(Math.sin(t * (0.6 + 0.3 * lvl)) * 22 * lvl)}deg) saturate(${(1 + 0.06 * lvl).toFixed(2)}) contrast(${(0.98 + 0.02 * lvl).toFixed(2)}) `;
  if (after && lvl === 0) {
    const k = Math.max(g.downK || 0, g.katerK || 0, g.munchK || 0);
    f += K ? 'saturate(.85) brightness(.95)' : `grayscale(${(0.45 + 0.45 * k).toFixed(2)}) brightness(${(0.85 - 0.15 * k).toFixed(2)}) contrast(.92)`;
  }
  f = f.trim();
  if (f !== fxFilter) { fxFilter = f; canvas.style.filter = f; }
  // --- chip ---
  const ch = $('tripChip'); let txt = '', cls = '';
  let left = Math.max(g.trip || 0, g.high || 0); if (g.pills) for (const k in g.pills) left = Math.max(left, g.pills[k]);
  if (lvl >= 2) { txt = 'COMBO x' + lvl + ' ✦ ' + X.comboNames[Math.min(5, lvl)] + ' ' + Math.ceil(left) + 's' + (g.slowN > 1 ? '  🐌 SLOWMO x' + g.slowN : ''); cls = 'combo'; }
  else if (g.trip > 0) txt = X.tripChip + Math.ceil(g.trip) + 's';
  else if (g.high > 0) { txt = X.highChip + Math.ceil(g.high) + 's'; cls = 'high'; }
  else if (lvl === 1) { const k = Object.keys(g.pills)[0]; txt = PILLS[k].naam.toUpperCase() + ' ✦ ' + Math.ceil(g.pills[k]) + 's'; }
  if (lvl > 0 && g.katerDebt > 0.5) txt += '  ⏳ ' + (K ? 'dipje ' : 'kater ') + Math.ceil(Math.min(10, g.katerDebt)) + 's';   // de nasleep duurt nooit langer dan 10 s (zie startAfter); schuld maakt hem alleen zwaarder
  else if (g.down > 0) { txt = X.downChip + Math.ceil(g.down) + 's'; cls = 'down'; }
  else if (g.munch > 0) { txt = X.munchChip + Math.ceil(g.munch) + 's'; cls = 'down'; }
  else if (g.kater > 0) { txt = X.katerChip + Math.ceil(g.kater) + 's'; cls = 'down'; }
  const key = txt + '|' + cls;
  if (ch.textContent !== txt) ch.textContent = txt;
  if (key !== fxChip || ch.hidden !== !txt) { fxChip = key; ch.hidden = !txt; ch.classList.toggle('combo', cls === 'combo'); ch.classList.toggle('high', cls === 'high'); ch.classList.toggle('down', cls === 'down'); }
  // --- audio: één modus voor alles samen (om de paar seconden opnieuw, want losse effecten zetten ook iets) ---
  const am = lvl >= 2 ? 'combo' + lvl : g.trip > 0 || g.pills?.roze > 0 ? (K ? 'happy' : 'trip') : g.high > 0 ? 'high' : g.down > 0 ? (K ? 'none' : 'down') : g.munch > 0 ? 'munch' : 'none';
  fxAudioT -= dt;
  if (am !== fxAudio || fxAudioT <= 0) { fxAudio = am; fxAudioT = 2; if (lvl >= 2) audio.setCombo?.(lvl, K); else audio.setTrip?.(am); }
  // --- post-pass + uitrekken: zwaarder per niveau ---
  const ta = lvl >= 2 ? Math.min(2.6, 0.5 + 0.5 * (lvl - 1)) : 0;
  post.amt += (ta - post.amt) * Math.min(1, dt * 1.5);
  post.kal += ((lvl >= 3 ? 0.3 + 0.2 * (lvl - 3) : 0) - post.kal) * Math.min(1, dt * 1.2);
  post.breath += ((lvl >= 2 ? Math.min(1.5, 0.4 * lvl) : 0) - post.breath) * Math.min(1, dt * 1.2);
  if (b) {
    b.comboT = (b.comboT || 0) - dt;
    if (lvl >= 2 && b.comboT < -1.2) { b.comboT = Math.max(1.2, 4.5 - lvl * 0.8); audio.sfx('stretch'); }
    const pulse = lvl >= 2 && b.comboT < 0 ? Math.sin(Math.PI * (-b.comboT / 1.2)) : 0;
    b.stretchC = lvl >= 2 ? Math.min(1.6, 0.12 * lvl + (0.35 + 0.25 * lvl) * pulse) : Math.max(0, (b.stretchC || 0) - dt);
    // gezichten / zwevende ogen en paddenstoelen + stemmen ook zonder HIGH, zodra het een combo is
    if (lvl >= 2 && !(g.high > 0)) comboVisions(g, b, dt, lvl);
    if (lvl >= 2 && g.high > 0) { b.faceT -= dt * (lvl - 1) * 0.6; b.voiceT -= dt * (lvl - 1) * 0.5; }
  }
  if (lvl >= 2) { $('smokeFx').classList.add('on'); } else if (!(g.high > 0)) $('smokeFx').classList.remove('on');
  // --- zinnetjes tijdens effecten (ondertitel) en mopperen tijdens de nasleep (ballon) ---
  g.sayFxT = (g.sayFxT ?? 6) - dt;
  if (g.sayFxT <= 0 && !p.talkingTo && !scene) {
    if (lvl > 0) {
      g.sayFxT = Math.max(4, 11 - lvl * 1.8) + Math.random() * 4;
      const type = lvl >= 2 ? 'combo' : g.trip > 0 ? 'trip' : g.high > 0 ? 'high' : 'pill';
      const line = Math.random() < 0.25 && lvl >= 2 ? pickT('comboSubs') : X.effSays[type][Math.random() * X.effSays[type].length | 0];
      if (b) showSub('s', '(Snuf) ' + line, 4); else say('Snuf', line, 3000);
    } else if (after) {
      const k = Math.max(g.downK || 0, g.katerK || 0, g.munchK || 0);
      g.sayFxT = (9 - 4 * k) + Math.random() * 4;
      say('Snuf', pickT('afterSays'), 2800);
    } else g.sayFxT = 5;
  }
  // --- te veel van alles: even plat (kinderversie: even in slaap) ---
  while (recentUses.length && tAll - recentUses[0] > 90) recentUses.shift();
  if (g.platPending && !scene && p.alive && state === 'play' && p.grounded) { g.platPending = false; recentUses.length = 0; startSelf(g, 'plat'); }
}
// visioenen bij een combo zonder HIGH: dezelfde gezichten/ogen/paddenstoelen + stemmen
function comboVisions(g, b, dt, lvl) {
  if (!b.faces) b.faces = makeFaces(g.scene);
  b.faceT = (b.faceT ?? 1) - dt * (lvl - 1) * 0.7;
  if (b.faceT <= 0) { b.faceT = 2.5 + Math.random() * 2.5; const f = b.faces.find(q => q.t >= q.dur); if (f) spawnFace(g, f); }
  b.voiceT = (b.voiceT ?? 2) - dt * (lvl - 1) * 0.6;
  if (b.voiceT <= 0) { b.voiceT = 3.5 + Math.random() * 3; voiceBurst(g, b); }
  if (b.reactT > 0) { b.reactT -= dt; if (b.reactT <= 0) showSub('s', '(Snuf, in zichzelf) ' + pickT('mutter'), 4); }
}
// na het plat gaan: alles eraf, wakker worden bij het checkpoint met een flinke kater
function clearUps(g) {
  g.trip = 0; g.pills = {}; g.extra = []; g.down = 0; g.munch = 0;
  if (g.high > 0) { stopHighVisuals(); }
  stopTripVisuals(true);
  if (g._fogSaved) g.scene.fog?.color.copy(g._fogSaved);
  g.heroLight.color.set(0xffd6ff); g.heroLight.intensity = 6;
  post.amt = 0;
}
function platAftermath(g) {
  const p = g.player, K = KIDS();
  clearUps(g); g.comboPeak = 4;
  respawn(false); fadeFlash('#000', 1400);
  g.kater = 10; g.katerK = K ? 0 : 1;
  g.katerDebt = 0; g.debtK = 0;
  p.ch.setNose?.(1, 1, 1, 0);
  setTimeout(() => { if (game === g) say('Snuf', TX().platLine, 3800); }, 900);
}

// ---------- Speedrun: start bij de bospoort → finish bij de spiraalpoort, scorebord in het dorp ----------
// Over de startstrepen het bos in = de klok loopt (ook tijdens eigen scènes; níet in het pauzemenu). Terug het dorp in
// = run gestopt. Portaal gebruikt = 🌀 achter je tijd. Bij de finish: tijd groot + confetti + naam → scorebord.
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
function setupRun(g) {
  if (g.level.race) { setupRace(g); return; }
  const L = g.level, stems = (L.colliders || []).filter(c => c.tag === 'gatestem');
  const run = g.run = { active: false, ms: 0, portals: false, side: 0, asked: false };
  let C, ax;
  if (stems.length >= 2) { C = new THREE.Vector3((stems[0].x + stems[1].x) / 2, 0, (stems[0].z + stems[1].z) / 2); ax = new THREE.Vector3(stems[1].x - stems[0].x, 0, stems[1].z - stems[0].z); }
  else { C = new THREE.Vector3(0, 0, -15.2); ax = new THREE.Vector3(1, 0, 0); }
  const w = Math.max(4, ax.length() - 1.6); ax.normalize();
  const f = new THREE.Vector3(ax.z, 0, -ax.x); if (f.z > 0) f.negate();          // vooruit = het bos in (−z)
  const S = C.clone().addScaledVector(f, 1.2); S.y = L.groundHeight(S.x, S.z) ?? 0;
  Object.assign(run, { S, f, ax, halfW: w / 2 + 0.8 });
  // startstrepen (geblokt, licht gloeiend) + START-banner tussen de stelen
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.9), new THREE.MeshBasicMaterial({ map: checkerTex(Math.round(w / 0.45), 2, '#f4f0ff'), transparent: true, opacity: 0.9, depthWrite: false }));
  stripe.rotation.x = -Math.PI / 2; stripe.rotation.z = Math.atan2(ax.z, ax.x) * -1; stripe.position.copy(S).setY(S.y + 0.04); stripe.renderOrder = 1; g.scene.add(stripe);
  const ban = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshBasicMaterial({ map: bannerTex('START', '#2e9a4a'), side: THREE.DoubleSide }));
  ban.position.copy(C).setY((L.groundHeight(C.x, C.z) ?? 0) + 3.4); ban.rotation.y = Math.atan2(f.x, f.z) + Math.PI; g.scene.add(ban);
  // finish: geblokte ring bij de spiraalpoort + FINISH-banner (sprite, kijkt altijd naar je)
  const G = L.goal?.position;
  if (G) {
    const ring = new THREE.Mesh(new THREE.RingGeometry((L.goal.radius || 2.6) - 0.6, (L.goal.radius || 2.6), 32, 1), new THREE.MeshBasicMaterial({ map: checkerTex(24, 1, '#ffd84a'), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(G).setY(G.y + 0.06); g.scene.add(ring);
    const fs = new THREE.Sprite(new THREE.SpriteMaterial({ map: bannerTex('FINISH', '#d2382a') })); fs.scale.set(4, 1, 1); fs.position.copy(G).setY(G.y + 4.2); g.scene.add(fs);
  }
  run.last = sideOf(run, g.player?.pos || S);
}
const sideOf = (run, p) => (p.x - run.S.x) * run.f.x + (p.z - run.S.z) * run.f.z;
function updateRun(dt) {
  const g = game, run = g?.run; if (!run) return;
  if (run.race) { updateRace(dt); return; }
  const p = g.player.pos, side = sideOf(run, p), lat = Math.abs((p.x - run.S.x) * run.ax.x + (p.z - run.S.z) * run.ax.z);
  // eerste keer bij de start: naam vragen (als die er nog niet is)
  if (!run.asked && !runName() && side > -7 && side < 1 && lat < run.halfW + 3 && !p.talkingTo && state === 'play') { run.asked = true; openName(); }
  if (!run.active && run.last <= 0 && side > 0 && lat < run.halfW) {
    run.active = true; run.ms = 0; run.portals = false; document.body.classList.add('running');
    audio.sfx('checkpoint'); toast('GO! ⏱', 1100); fadeFlash('#ffffff', 300);
  } else if (run.active && side < -2.5) {
    run.active = false; document.body.classList.remove('running'); toast('Run gestopt — terug in het dorp', 1600);
  }
  run.last = side;
  if (run.active) { run.ms += dt * 1000; const tx = fmtMs(run.ms) + (run.portals ? ' 🌀' : ''); if ($('runT').textContent !== tx) $('runT').textContent = tx; }
}
// ---- race-parcours (bv. De Hemeltoren): aftellen 3-2-1-GO, klok vanaf GO, vallen = checkpoint + strafseconden ----
const RACE_CD = 3.9;   // eerste ~0,9 s niets, dan 3 · 2 · 1 · GO!
function setupRace(g) {
  g.run = { race: true, active: false, ms: 0, portals: false, cd: RACE_CD, shown: '', asked: false, pens: 0 };
  $('runT').textContent = fmtMs(0); document.body.classList.add('running');
  raceCountdown(null);
  music.play('race', { fade: 1.5, kids: KIDS() }); music.setIntensity(0);
}
function updateRace(dt) {
  const g = game, run = g.run, p = g.player;
  // nog geen naam? eerst vragen (het aftellen wacht zolang het naamvenster open is)
  if (!run.asked) { run.asked = true; if (!runName()) { openName(); return; } }
  if (run.cd > 0) {
    run.cd -= dt;
    const n = run.cd > 3 ? '' : run.cd > 2 ? '3' : run.cd > 1 ? '2' : run.cd > 0 ? '1' : 'GO!';
    if (n !== run.shown) {
      run.shown = n;
      if (n === 'GO!') { raceCountdown('GO!'); audio.sfx('checkpoint'); music.sting('go'); fadeFlash('#ffffff', 260); run.active = true; run.ms = 0; }
      else if (n) { raceCountdown(n); audio.sfx('click'); music.sting('count'); }
    }
    if (p) { p.vel.x = p.vel.z = 0; }
    if (run.cd > 0) return;
    run.ms += -run.cd * 1000;   // wat er van deze tik na GO over was
  } else if (run.active) run.ms += dt * 1000;
  if (run.active) { const tx = fmtMs(run.ms); if ($('runT').textContent !== tx) $('runT').textContent = tx; music.setIntensity(prog.best); }
}
function raceFall() {
  const g = game, run = g.run, pen = (g.level.race.penalty ?? 3);
  if (run?.active) { run.ms += pen * 1000; run.pens++; racePenalty('+' + pen + ' s'); music.sting('fail'); }
  toast('Oeps!', 900); fadeFlash(); audio.sfx('hurt'); respawn(false);
}
// opnieuw vanaf de start (zonder opnieuw te laden): checkpoints uit, bolletjes terug, opnieuw aftellen
function restartRace() {
  const g = game; if (!g?.level?.race) return;
  const p = g.player, L = g.level;
  $('win').hidden = true; $('pause').hidden = true; $('over').hidden = true; $('winRun').hidden = true;
  for (const cp of g.checkpoints) {
    cp.active = false; cp.gemMat.color.set(0x9a8cff); cp.gemMat.emissive.set(0x5a4cff); cp.gemMat.emissiveIntensity = 0.6;
    cp.beam.material.color.set(0x8a7cff); cp.beam.material.opacity = 0.08;
  }
  for (const o of g.orbs) { o.taken = false; o.g.visible = true; }
  g.stats = { t: 0, orbs: 0, ko: 0 };
  p.checkpoint.copy(L.spawn); p.checkpointYaw = L.spawnYaw ?? Math.PI; p.cpIndex = -1; p.hearts = 3; p.speedMul = 1;
  prog.best = 0; prog.last = -1;
  respawn(true); snapCamera();
  setupRace(g); g.run.asked = true;
  state = 'play'; $('ctl').hidden = false; input.jump = false; updateHud(); updateProgress(true);
}
const fmtMs = ms => { const t = Math.max(0, Math.round(ms / 10)), cs = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000); return m + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0'); };
// finish (vanuit win()): tijd stoppen, persoonlijk record, naam + insturen
function finishRun(g) {
  const run = g.run; document.body.classList.remove('running');
  const ok = !!run?.active && run.ms > 10000;
  if (run) run.active = false;
  $('winRun').hidden = false;
  if (!ok) { $('winRunT').textContent = 'Geen geldige run'; $('winPB').textContent = g.level.race ? 'Wacht op GO! bij de start om op het scorebord te komen.' : 'Start bij de startstrepen bij de bospoort om op het scorebord te komen.'; $('winSend').hidden = true; $('winName').hidden = true; return; }
  const key = pbKey(courseId()), pb = pbOf(courseId()), isPB = !pb || run.ms < pb;
  if (isPB) store.set(key, run.ms);
  if (g.level.race) music.sting(isPB ? 'record' : 'finish');
  $('winRunT').textContent = 'Jouw tijd: ' + fmtMs(run.ms) + (run.portals ? ' 🌀' : '');
  if (run.pens) $('winRunT').title = run.pens + '× gevallen (+' + run.pens * (g.level.race?.penalty ?? 3) + ' s)';
  $('winPB').textContent = (isPB ? '🏆 Nieuw persoonlijk record!' : 'Jouw record: ' + fmtMs(pb)) + (run.pens ? ' · ' + run.pens + '× gevallen (+' + run.pens * (g.level.race?.penalty ?? 3) + ' s)' : '');
  $('winName').hidden = false; $('winName').value = runName(); $('winSend').hidden = false; $('winSend').disabled = false; $('winSend').textContent = 'Zet je tijd op het scorebord';
  g.runResult = { ms: run.ms, portals: run.portals, course: courseId() };
  confetti();
}
function confetti() {
  const box = $('confetti'); box.innerHTML = '';
  const cols = ['#ff5ad8', '#ffd84a', '#5fffd0', '#7a8cff', '#ffffff', '#ff4d6d'];
  for (let i = 0; i < 60; i++) {
    const s = document.createElement('i'); s.style.left = (Math.random() * 100) + '%'; s.style.background = cols[i % cols.length];
    s.style.animationDelay = (Math.random() * 1.2).toFixed(2) + 's'; s.style.animationDuration = (2.2 + Math.random() * 1.8).toFixed(2) + 's';
    s.style.transform = 'rotate(' + (Math.random() * 360 | 0) + 'deg)'; box.appendChild(s);
  }
  box.hidden = false; setTimeout(() => { box.hidden = true; box.innerHTML = ''; }, 4500);
}
$('winSend').onclick = async () => {
  const g = game, r = g?.runResult; if (!r) return;
  const name = cleanName($('winName').value); if (!name) { $('winName').focus(); toast('Vul eerst je naam in', 1200); return; }
  store.set('runName', name); $('winSend').disabled = true; audio.sfx('click');
  const ok = await scores.submit({ name, ms: r.ms, portals: r.portals, mode: KIDS() ? 'kids' : 'adult', course: r.course || courseId() });
  $('winSend').textContent = ok ? '✔ Op het scorebord!' : 'Mislukt…'; g.runResult = null;
  refreshBoard();
};
// ---- naam invoeren ----
let nameBack = 'play';   // waar we na het naamvenster naar terug moeten (vanuit het pauze-scorebord: terug naar pauze)
function openName() {
  nameBack = state === 'pause' ? 'pause' : 'play';
  $('nameIn').value = runName(); $('nameP').hidden = false; state = 'shop'; endAllPointers();
  setTimeout(() => { try { $('nameIn').focus({ preventScroll: true }); } catch {} }, 50);
}
function closeName(save) {
  if (save) { const n = cleanName($('nameIn').value); if (n) { store.set('runName', n); toast('Hoi ' + n + '! Succes met je run!', 1600); } }
  $('nameP').hidden = true; if (state === 'shop') state = nameBack; nameBack = 'play'; input.jump = input.talk = false;
}
$('nameOk').onclick = () => { audio.sfx('click'); closeName(true); };
$('nameLater').onclick = () => { audio.sfx('click'); closeName(false); };
$('nameIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') closeName(true); });
$('winName').addEventListener('keydown', e => e.stopPropagation());

// ---- scorebord in het dorp ----
function setupBoard(g) {
  const L = g.level, v = g.village;
  const SQ = new THREE.Vector3(0, 0, 13);
  let spot = null, look = SQ;
  // eerst: naast de bospoort bij de START-streep, zodat je de tijden ziet vlak voor je begint
  for (const [x, z] of [[-5.2, -1.6], [5.2, -1.6], [-5.6, 0.4], [5.6, 0.4], [-4.8, -3.2], [4.8, -3.2]]) {
    if (spot) break;
    const free = !(L.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl' ? Math.hypot(x - q.x, z - q.z) < q.r + 1.8
      : q.min && x > q.min.x - 1.8 && x < q.max.x + 1.8 && z > q.min.z - 1.8 && z < q.max.z + 1.8));
    if (free) { spot = new THREE.Vector3(x, L.groundHeight(x, z) ?? 0, z); look = new THREE.Vector3(x * 0.2, 0, z + 8); }
  }
  for (const r of [9.5, 11, 8.5, 12.5]) for (let k = 0; k < 16 && !spot; k++) {
    const a = k / 16 * Math.PI * 2 + 0.2, x = SQ.x + Math.sin(a) * r, z = SQ.z + Math.cos(a) * r;
    if (z < 2 || (v && v.contains && !v.contains(x, z))) continue;
    const free = !(L.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl' ? Math.hypot(x - q.x, z - q.z) < q.r + 2.0
      : q.min && x > q.min.x - 2.0 && x < q.max.x + 2.0 && z > q.min.z - 2.0 && z < q.max.z + 2.0));
    if (free) spot = new THREE.Vector3(x, L.groundHeight(x, z) ?? 0, z);
  }
  if (!spot) return;
  const yaw = Math.atan2(look.x - spot.x, look.z - spot.z);
  const grp = new THREE.Group(); grp.position.copy(spot); grp.rotation.y = yaw; grp.scale.setScalar(1.35); g.scene.add(grp);
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.85 });
  for (const e of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.9, 8), wood); post.position.set(e * 1.3, 1.45, 0); post.castShadow = true; grp.add(post); }
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.75, 0.1), wood); back.position.set(0, 1.85, -0.02); back.castShadow = true; grp.add(back);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 0.5), new THREE.MeshStandardMaterial({ color: 0xd2382a, roughness: 0.7 })); roof.position.set(0, 2.82, 0.05); roof.rotation.x = 0.25; grp.add(roof);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 344;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ map: tex })); face.position.set(0, 1.85, 0.04); grp.add(face);
  const lamp = new THREE.PointLight(0xffe0a0, 2, 5, 2); lamp.position.set(0, 2.6, 0.8); grp.add(lamp);
  g.level.colliders.push({ type: 'cyl', x: spot.x, z: spot.z, r: 1.8, y0: spot.y, y1: spot.y + 3.9, tag: 'scoreBoard' });
  g.board = { spot, cv, tex, rows: [] };
  drawBoard([]); refreshBoard();
}
function drawBoard(rows) {
  const b = game?.board; if (!b) return;
  const x = b.cv.getContext('2d'), W = b.cv.width, H = b.cv.height;
  x.fillStyle = '#2a1a3a'; x.fillRect(0, 0, W, H); x.strokeStyle = '#ffd84a'; x.lineWidth = 6; x.strokeRect(4, 4, W - 8, H - 8);
  x.fillStyle = '#ffd84a'; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.fillText('🏆 SCOREBORD', W / 2, 44);
  x.font = '16px sans-serif'; x.fillStyle = '#c9a8ff'; x.fillText('bospoort → spiraalpoort', W / 2, 66);
  x.textAlign = 'left'; x.font = 'bold 22px sans-serif';
  if (!rows.length) { x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText('Nog niemand… wees de eerste!', W / 2, 180); }
  rows.slice(0, 10).forEach((r, i) => {
    const y = 96 + i * 24; x.fillStyle = i === 0 ? '#ffd84a' : i < 3 ? '#e8e0ff' : '#ffffff';
    x.fillText((i + 1) + '.', 24, y); x.fillText(r.name.slice(0, 16), 64, y);
    x.textAlign = 'right'; x.fillText(fmtMs(r.ms) + (r.portals ? ' 🌀' : '') + (r.mode === 'kids' ? ' 🧒' : ''), W - 24, y); x.textAlign = 'left';
  });
  b.tex.needsUpdate = true; b.rows = rows;
}
function refreshBoard() { scores.top(10, courseId()).then(rows => { if (game?.board) drawBoard(rows); if (!$('boardP').hidden) fillBoardPanel(rows); }).catch(() => {}); }
function fillBoardPanel(rows) {
  const list = $('boardList'); list.innerHTML = '';
  if (!rows.length) { list.textContent = 'Nog niemand… wees de eerste!'; return; }
  rows.slice(0, 10).forEach((r, i) => {
    const row = document.createElement('div'); row.className = 'bRow' + (i === 0 ? ' gold' : '');
    const a = document.createElement('b'); a.textContent = (i + 1) + '.';
    const n = document.createElement('span'); n.textContent = r.name;
    const t = document.createElement('i'); t.textContent = fmtMs(r.ms) + (r.portals ? ' 🌀' : '') + (r.mode === 'kids' ? ' 🧒' : '');
    row.append(a, n, t); list.appendChild(row);
  });
}
let boardFromPause = false;
function openBoard(fromPause) {
  boardFromPause = !!fromPause; $('boardP').hidden = false; if (!fromPause) { state = 'shop'; endAllPointers(); }
  $('boardList').textContent = 'Laden…'; scores.top(10, courseId()).then(rows => { fillBoardPanel(rows); if (game?.board) drawBoard(rows); }).catch(() => fillBoardPanel([]));
  $('boardMine').textContent = (runName() ? 'Jouw naam: ' + runName() + ' · ' : '') + 'record: ' + (pbOf(courseId()) ? fmtMs(pbOf(courseId())) : '—');
}
function closeBoard() { $('boardP').hidden = true; if (!boardFromPause && state === 'shop') state = 'play'; input.jump = input.talk = false; }
$('boardClose').onclick = () => { audio.sfx('click'); closeBoard(); };
$('boardName').onclick = () => { audio.sfx('click'); closeBoard(); if (state === 'play' || state === 'pause') openName(); };   // ook vanuit het pauze-scorebord
$('pauseBoardB').onclick = () => { audio.sfx('click'); openBoard(true); };
$('boardB').addEventListener('pointerdown', e => { e.preventDefault(); if (state === 'play') openBoard(false); });
function updateBoardBtn() {
  const g = game, b = g?.board, p = g?.player; if (!b || !p) return;
  const near = state === 'play' && !p.talkingTo && Math.hypot(p.pos.x - b.spot.x, p.pos.z - b.spot.z) < 3.2 && !(g.self?.anim >= 0) && !(g.blow?.anim >= 0);
  if ($('boardB').hidden === near) $('boardB').hidden = !near;
}

// ---------- De Zwammenkroeg (achterdorp): barman Kroeg-Koos verkoopt drankjes (kinderversie: IJs-Koos, limonades) ----------
// Drankjes zijn gewone stapelbare 'pil'-doses (zelfde rugzak, schijf van 5, kater via de schuld), elk met een eigen effect.
const DRINKS = {
  bier:    { kleur: '#e8b040', css: 'sepia(.2) saturate(1.25)', icon: ['🍺', '🥤'] },
  whisky:  { kleur: '#ff7a2a', css: 'sepia(.35) saturate(1.5) hue-rotate(-15deg)', icon: ['🥃', '🧋'] },
  wodka:   { kleur: '#cfe8ff', css: 'saturate(.7) brightness(1.1)', icon: ['🍸', '👻'] },
  bubbel:  { kleur: '#ff9ae6', css: 'saturate(1.3) hue-rotate(160deg)', icon: ['🍾', '🫧'] },
  absint:  { kleur: '#5fff8a', css: 'hue-rotate(70deg) saturate(1.6)', icon: ['🧚', '🧚'] },
  schnaps: { kleur: '#ffd84a', css: 'saturate(1.2) brightness(1.05)', icon: ['👃', '👃'] },
};
for (const k in DRINKS) {
  PILLS[k] = Object.assign(DRINKS[k], { drink: true, shop: 'bar' });
  Object.defineProperties(PILLS[k], { naam: { get: () => TX().drinks[k][0] }, uitleg: { get: () => TX().drinks[k][1] } });
  BAG_KEYS.push(k);
}
// Meneer Kwak's legendarische combi's (js/legend.js): ook gewone stapelbare 'pil'-doses met een eigen transformatie
for (const it of legend.LEGEND_ITEMS) {
  PILLS[it.id] = { kleur: it.kleur, css: it.css, icon: it.icon, time: it.time, legend: true, shop: 'legend' };
  Object.defineProperties(PILLS[it.id], { naam: { get: () => legend.itemName(it.id) }, uitleg: { get: () => legend.itemInfo(it.id) } });
  BAG_KEYS.push(it.id);
}
legend.setupLegend({
  env, audio, P, cam, input, canvas, renderer, createCharacter, monsterCtx, KIDS, bag, toast, say: (n, t, ms) => say(n, t, ms),
  get game() { return game; }, getState: () => state, setState: v => { state = v; }, endAllPointers: () => endAllPointers(),
  doseCount: (g, kind, k) => doseCount(g, kind, k), wallet: g => wallet(g), spend: n => { if (game) game.spent = (game.spent || 0) + n; },
  bagAdd: k => bagAdd(k), useItem: k => useItem(k), takePill: k => takePill(k), updateHud: () => updateHud(),
  killMonster: (m, dx, dz) => killMonster(m, dx, dz), collidersNear: (L, a, b, c, d) => collidersNear(L, a, b, c, d),
  camFree: (o, d, m) => Math.min(camClearance(o, d, m), camIndexHit(game?.camIndex, o, d, m)),
});
const drinkN = (g, k) => doseCount(g, 'pill', k);
function setupBar(g) {
  const sp = g.village?.spots?.kroeg; if (!sp) return;
  const X = TX(), pos = sp.barman.clone(); pos.y = g.level.groundHeight(pos.x, pos.z) ?? 0;
  const n = makeNpc(g.scene, { name: X.barman, position: pos, yaw: sp.barmanYaw, hoodie: KIDS() ? 0xff9ae6 : 0x7a3a1a, scarf: KIDS() ? 0x9ad8ff : 0xf2e6d0, hair: 0x2a1a10, shop: 'bar', lines: X.barLines.slice() });
  n.ch.update(0, { speed: 0 }); g.npcs.push(n);
  g.bar = { n, center: sp.center.clone(), jukebox: sp.jukebox.clone(), fairy: null, arrows: [], wodkaOn: false, musOn: false, musGain: 1 };
}
// ---------- Feeënboomhuis (js/treehouse.js): eigen grond/colliders/camera-ruimtes erbij, wezens praten via makeNpc-achtige records ----------
// ---------- Reuzenvogels + De Vogelweide (js/birds.js) ----------
function mountBirds(g, mod) {
  const L = g.level, b = mod.buildBirds(g.scene, env, { createCharacter, makeProp, kids: KIDS(), level: L });
  L.colliders.push(...b.colliders); L.npcs = (L.npcs || []).concat(b.npc); g.birds = b;
  // Pip staat bij de finish te wachten
  const q = L.goal?.position; if (q) L.npcs.push({ name: 'Pip', position: new THREE.Vector3(q.x + 2.6, L.groundHeight(q.x + 2.6, q.z + 2.4) ?? q.y, q.z + 2.4), yaw: 0, hoodie: 0xf08a1c, scarf: 0x2f7fd6, hair: 0x6a3a1a, lines: ['Snuf! Daar ben je eindelijk! Kom, door de poort!'] });
}
const birdCtx = { pos: null, cam: null, lodK: 1, q: 0, shadows: false, hidden: false, canAct: false };
function updateBirds(g, dt, t) {
  const c = birdCtx, p = g.player, a = g.th?.area;
  c.pos = p.pos; c.cam = g.camera; c.lodK = perfLodK; c.q = qLevel; c.shadows = renderer.shadowMap.enabled;
  c.hidden = !!a && a !== 'hall' && a !== 'porch' && a !== 'balcony';
  c.canAct = state === 'play' && p.alive && p.grounded && !p.talkingTo && $('talkB').hidden && $('sniffB').hidden && !g.lgBusy && !(g.self?.anim >= 0) && !(g.blow?.anim >= 0) && !g.th?.busy;
  g.birds.update(dt, t, c); birdCtx.pos = birdCtx.cam = null;
  const hide = !g.birds.near || state !== 'play' || g.birds.busy; if ($('voerB').hidden !== hide) $('voerB').hidden = $('aaiB').hidden = hide;
}
$('voerB').addEventListener('pointerdown', e => { e.preventDefault(); game?.birds?.start('voer'); });
$('aaiB').addEventListener('pointerdown', e => { e.preventDefault(); game?.birds?.start('aai'); });
function mountTreehouse(g, mod) {
  const L = g.level, th = mod.buildTreehouse(g.scene, env, { createCharacter, kids: KIDS() });
  const gh = L.groundHeight;
  L.groundHeight = (x, z) => (th.footprint(x, z) ? th.groundHeight(x, z) : gh(x, z));
  L.colliders.push(...th.colliders);
  L.interiors = (L.interiors || []).concat(th.interiors);
  g.th = th;
}
function treehouseApi(g) {
  return {
    game: g, kids: KIDS(), renderer, cam, input,
    say, toast, hint, letterbox, snapCamera, endTalk, sfx: (n, o) => audio.sfx(n, o),
    addNpc(data, ch) {   // ch = { root, update(dt, s), dispose() } — eigen wezen i.p.v. een poppetje
      ch.root.position.copy(data.position); ch.root.rotation.y = data.yaw || 0; g.scene.add(ch.root);
      const tag = document.createElement('div'); tag.className = 'tag'; tag.innerHTML = '<i>!</i><span></span>';
      tag.querySelector('span').textContent = data.name; $('tags').appendChild(tag);
      const n = { ...data, ch, tag, talked: false, talking: false, yaw0: data.yaw || 0, actor: makeActor(ch.root) };
      g.npcs.push(n); return n;
    },
    ask: (title, text, yes, no) => new Promise(res => {
      $('feeQh').textContent = title; $('feeQp').textContent = text; $('feeYes').textContent = yes; $('feeNo').textContent = no;
      $('feeQ').hidden = false; state = 'shop'; endAllPointers(); clearHint();
      const done = v => { $('feeQ').hidden = true; if (state === 'shop') state = 'play'; input.jump = input.talk = false; $('feeYes').onclick = $('feeNo').onclick = null; audio.sfx('click'); res(v); };
      $('feeYes').onclick = () => done(true); $('feeNo').onclick = () => done(false);
    }),
    openLegend: async n => { try { n.shop = 'legend'; openShop(n); return true; } catch (e) { console.warn(e); return false; } },
    // gokautomaten (VIP-club): zelfde bolletjes-portemonnee als de winkels; pay(n) > 0 = inzet, < 0 = uitbetaling
    wallet: () => wallet(g), pay: n => { g.spent = (g.spent || 0) + n; updateHud(); },
    pause: on => { if (on) { state = 'shop'; endAllPointers(); clearHint(); } else if (state === 'shop') { state = 'play'; input.jump = input.talk = false; } },
    get state() { return state; },
    audio,   // boomhuis: achtergrond-ambience uit zolang je in de boom bent
  };
}
// glaasje/mok voor het drink-scènetje (in de rechterwant)
function makeGlass(p) {
  const col = parseInt(p.kleur.slice(1), 16);
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.45, roughness: 0.05 }));
  const drink = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.09, 10), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6 }));
  drink.position.y = -0.012; glass.add(drink); g.add(glass);
  if (KIDS()) { const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 5), new THREE.MeshStandardMaterial({ color: 0xffffff })); straw.position.set(0.015, 0.07, 0); straw.rotation.z = 0.3; g.add(straw); }
  return g;
}
// effecten van drankjes die niet in snelheid/sprong/zwaartekracht zitten (echte tijd, na de speler-update)
const _dR = new THREE.Vector3(), _dV = new THREE.Vector3();
function updateBar(dt, t) {
  const g = game, b = g?.bar, p = g?.player; if (!p) return;
  if (b) {
    const d = Math.hypot(p.pos.x - b.jukebox.x, p.pos.z - b.jukebox.z), inK = d < (b.musOn ? 30 : 24) && p.pos.y < 20 && !g.th?.area;
    if (inK !== b.musOn) { b.musOn = inK; if (inK) music.play('kroeg', { fade: 2, kids: KIDS() }); else { if (music.zone === 'kroeg') music.stop({ fade: 2.5 }); music.setZoneGain(1); } }
    if (inK) { const gz = Math.round(clamp(1.1 - (d - 6) / 22, 0.2, 1) * 20) / 20; if (gz !== b.musGain) { b.musGain = gz; music.setZoneGain(gz); } } else b.musGain = 1;
    audio.setTavern?.(0);
  }
  const nB = drinkN(g, 'bier'), nW = drinkN(g, 'whisky'), nV = drinkN(g, 'wodka'), nBu = drinkN(g, 'bubbel'), nA = drinkN(g, 'absint'), nS = drinkN(g, 'schnaps');
  // paddenbier: zigzaggen + boertjes
  if (nB > 0 && p.grounded && Math.hypot(p.vel.x, p.vel.z) > 1) {
    _dR.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw)); const w = Math.sin(t * 2.2) * 1.6 * Math.min(2, nB);
    p.pos.x += _dR.x * w * dt; p.pos.z += _dR.z * w * dt;
  }
  if ((nB > 0 || nBu > 0) && Math.random() < dt * 0.12) audio.sfx(Math.random() < 0.5 ? 'burp' : 'hiccup');
  // vuurwhisky: vuurspoor bij springen
  if (nW > 0 && !p.grounded && Math.random() < 0.8) g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.1, p.pos.z), 2, [0xff5a1a, 0xffb030, 0xffe060]);
  // mistwodka: half doorzichtig (monsters negeren je, zie updateMonsters)
  const ghost = nV > 0;
  if (b && ghost !== b.wodkaOn) {
    b.wodkaOn = ghost;
    p.ch.root.traverse(o => { if (o.isMesh && o.material && !o.material.userData?.shared) { o.material.transparent = ghost; o.material.opacity = ghost ? 0.38 : 1; o.material.depthWrite = !ghost; o.material.needsUpdate = true; } });
  }
  // bubbelwijn: belletjes
  if (nBu > 0 && Math.random() < 0.6) g.sparkles?.burst?.(tmpV.set(p.pos.x + (Math.random() - 0.5) * 0.6, p.pos.y + 0.3 + Math.random() * 0.8, p.pos.z + (Math.random() - 0.5) * 0.6), 1, [0xbff6ff, 0xffffff, 0xff9ae6]);
  // groene fee: zweeft om Snuf heen
  if (b) {
    if (nA > 0 && !b.fairy) { b.fairy = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x7aff9a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); b.fairy.scale.setScalar(0.35); g.scene.add(b.fairy); }
    if (b.fairy) {
      b.fairy.visible = nA > 0;
      if (nA > 0) { b.fairy.position.set(p.pos.x + Math.cos(t * 2.1) * 0.7, p.pos.y + 1.4 + Math.sin(t * 3.3) * 0.15, p.pos.z + Math.sin(t * 2.1) * 0.7); b.fairy.scale.setScalar(0.3 + 0.08 * Math.sin(t * 12)); if (Math.random() < 0.5) g.sparkles?.burst?.(b.fairy.position, 1, [0x7aff9a, 0xffffff]); }
    }
    // snufschnaps: pijltjes naar de dichtstbijzijnde bolletjes
    const want = nS > 0 ? 3 : 0;
    while (b.arrows.length < want) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: arrowTex(), color: 0xffd84a, transparent: true, depthTest: false })); s.scale.setScalar(0.55); s.renderOrder = 10; g.scene.add(s); b.arrows.push(s); }
    for (const a of b.arrows) a.visible = false;
    if (want) {
      const near = (g.orbs || []).filter(o => !o.taken).map(o => [o, Math.hypot(o.base.x - p.pos.x, o.base.z - p.pos.z)]).sort((a, c) => a[1] - c[1]).slice(0, want);
      near.forEach(([o, d], i) => {
        const a = b.arrows[i]; _dV.set(o.base.x - p.pos.x, 0, o.base.z - p.pos.z).normalize();
        a.position.set(p.pos.x + _dV.x * (1.3 + i * 0.35), p.pos.y + 1.5 + i * 0.25, p.pos.z + _dV.z * (1.3 + i * 0.35));
        tmpV.copy(o.base).project(g.camera); tmpV2.copy(p.pos).setY(p.pos.y + 1.5).project(g.camera);
        a.material.rotation = Math.atan2(tmpV.y - tmpV2.y, tmpV.x - tmpV2.x) - Math.PI / 2; a.visible = true; a.material.opacity = clamp(1.4 - d / 60, 0.35, 1);
      });
    }
  }
}
let _arrowTex = null;
function arrowTex() {
  if (_arrowTex) return _arrowTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.strokeStyle = '#1d1240'; x.lineWidth = 5; x.beginPath(); x.moveTo(32, 4); x.lineTo(56, 36); x.lineTo(40, 36); x.lineTo(40, 60); x.lineTo(24, 60); x.lineTo(24, 36); x.lineTo(8, 36); x.closePath(); x.stroke(); x.fill();
  _arrowTex = new THREE.CanvasTexture(cv); _arrowTex.colorSpace = THREE.SRGBColorSpace; SHARED.add(_arrowTex); return _arrowTex;
}
// tipsy camera (paddenbier): zachte zwaai, meer per biertje
function barCamera(dt, t) {
  const g = game; if (!g?.player) return; const n = drinkN(g, 'bier'); if (!n) return;
  if (g.blow?.anim >= 0 || g.self?.anim >= 0) return;
  g.camera.rotateZ(Math.sin(t * 0.9) * 0.05 * Math.min(3, n)); g.camera.rotateX(Math.sin(t * 0.6 + 1) * 0.02 * Math.min(3, n));
}

// ---------- HUD ----------
function updateHud() {
  if (!game) return;
  const p = game.player;
  $('hearts').innerHTML = '♥'.repeat(Math.max(0, p.hearts)) + '<span class="e">' + '♥'.repeat(Math.max(0, p.maxHearts - p.hearts)) + '</span>';
  $('orbs').textContent = '✦ ' + game.stats.orbs + '/' + game.orbs.length;
}
// Voortgangsbalk: hoe ver langs de route (z van start naar doel), met streepjes voor checkpoints
const prog = { z0: 0, z1: -1, last: -1, best: 0 };
function setupProgress(L, cps) {
  prog.z0 = L.spawn.z; prog.z1 = L.goal?.position.z ?? L.spawn.z - 250; prog.last = -1; prog.best = 0;
  prog.fn = typeof L.progressAt === 'function' ? L.progressAt : null;   // parcours met eigen route (klimt, draait rond)
  const el = $('prog'); el.querySelectorAll('.cp').forEach(e => e.remove());
  for (const cp of cps) {
    const t = document.createElement('i'); t.className = 'cp';
    t.style.left = (clamp(prog.fn ? prog.fn(cp.position) : (prog.z0 - cp.position.z) / (prog.z0 - prog.z1), 0, 1) * 100).toFixed(1) + '%';
    el.appendChild(t); cp.tick = t;
  }
}
function updateProgress(force) {
  const g = game; if (!g) return;
  const f = clamp(prog.fn ? prog.fn(g.player.pos) : (prog.z0 - g.player.pos.z) / (prog.z0 - prog.z1 || 1), 0, 1);
  prog.best = Math.max(prog.best, f);
  if (!force && Math.abs(f - prog.last) < 0.002) return;
  prog.last = f;
  const el = $('prog');
  el.style.setProperty('--p', (f * 100).toFixed(1) + '%');
  el.style.setProperty('--b', (prog.best * 100).toFixed(1) + '%');
  for (const cp of g.checkpoints) cp.tick?.classList.toggle('on', cp.active);
}
// Checkpoints ver weg niet tekenen
function cullWorld() {
  const p = game.player.pos;
  for (const cp of game.checkpoints) cp.g.visible = Math.abs(cp.position.z - p.z) < 70;
  perfCull(game);
}
// ---- perf v34: zones + instantie-culling (zie js/lod.js) ----
// - In de gang/kamers/club van het Feeënboomhuis zijn dorp en bos onzichtbaar (camera.far 75, kleine raampjes): verbergen.
// - In de zaal is het dorp alleen door de oostramen te zien, het bos door de ramen/voordeur: verbergen als die buiten beeld zijn.
// - Statische plant-instanties (dorp + bos) alleen tekenen binnen beeld en mist-afstand.
const _pfFr = new THREE.Frustum(), _pfM = new THREE.Matrix4(), _pfS = new THREE.Sphere(), _pfE = new THREE.Vector3(), _pfA = new THREE.Vector3(), _pfB = new THREE.Vector3(), _pfC = new THREE.Vector3(), _pfN = new THREE.Vector3();
// openingen in de zaalmuur (treehouse.js): [hoek°, halve breedte, midden-hoogte, halve hoogte, oost(dorp zichtbaar)]
const TH_OPEN = [[0, 2.2, 2.65, 2.2, 1], [38, 0.65, 2.6, 0.65, 1], [302, 0.65, 2.9, 0.65, 1], [142, 0.65, 2.6, 0.65, 0], [238, 0.65, 2.6, 0.65, 0], [172, 0.55, 3.0, 0.55, 0], [270, 1.3, 1.55, 1.55, 0]];
const _pfPool = [];   // hergebruikte portaal-vlakken (geen allocaties per frame)
function portalFor(i, cam, T, deg, hw, cy, hh) {
  const P = _pfPool[i] || (_pfPool[i] = [0, 1, 2, 3].map(() => new THREE.Plane()));
  const r = deg * Math.PI / 180, cx = Math.cos(r), cz = Math.sin(r), tx = -cz, tz = cx, R = 11.2;
  _pfC.set(T.x + cx * R, T.floor + cy, T.z + cz * R); cam.getWorldPosition(_pfE);
  hw += 0.3; hh += 0.3;
  const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) {
    const a = cs[k], b = cs[(k + 1) & 3];
    _pfA.set(_pfC.x + tx * hw * a[0], _pfC.y + hh * a[1], _pfC.z + tz * hw * a[0]).sub(_pfE);
    _pfB.set(_pfC.x + tx * hw * b[0], _pfC.y + hh * b[1], _pfC.z + tz * hw * b[0]).sub(_pfE);
    _pfN.crossVectors(_pfA, _pfB).normalize();
    P[k].setFromNormalAndCoplanarPoint(_pfN, _pfE);
    if (P[k].distanceToPoint(_pfC) < 0) P[k].negate();
  }
  return P;
}
function perfCull(g) {
  const P = g.perf || (g.perf = { init: false, vil: null, wld: null, cullers: [], hideV: false, hideW: false, portals: [], portalOn: false, meshes: [], off: new Set() });
  if (!P.init) {
    P.init = true;
    P.vil = g.scene.children.find(o => o.name === 'Zwammendorp') || null;
    P.wld = g.scene.children.find(o => o.name === 'Fluisterwoud') || null;
    // kleine planten (varens, bloemen, struiken, steentjes, mini-zwammen) krimpen weg tussen ~34 en 50 m (× kwaliteit; hoog 42–62 m); grote zwammen/bomen niet
    try { P.cullers = collectInstanceCullers([P.vil, P.wld], { fadeFor: (o, r) => (/mush[0-9]|tree/.test(o.name) || r > 2.4 ? null : [34, 50]) }); } catch (e) { console.warn('instCull', e); P.cullers = []; }
  }
  let hideV = false, hideW = false, portal = false;
  const th = g.th, a = th && !th.busy ? th.area : null;
  if (a && a !== 'hall' && a !== 'porch' && a !== 'balcony') hideV = hideW = true;
  else if (a === 'hall' && th.debug?.TREE) {
    // zaal: buiten is alleen door de ramen/voordeur te zien → portaal-culling (per raam een smalle kijk-piramide)
    const T = th.debug.TREE, cam = g.camera; cam.updateMatrixWorld();
    _pfM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _pfFr.setFromProjectionMatrix(_pfM);
    let east = false, n = 0;
    P.portals.length = 0;
    for (const [deg, hw, cy, hh, e] of TH_OPEN) {
      const r = deg * Math.PI / 180; _pfS.center.set(T.x + Math.cos(r) * 11.2, T.floor + cy, T.z + Math.sin(r) * 11.2); _pfS.radius = Math.max(hw, hh) + 0.6;
      if (!_pfFr.intersectsSphere(_pfS)) continue;
      if (e) east = true;
      P.portals.push(portalFor(n++, cam, T, deg, hw, cy, hh));
    }
    hideV = !east; hideW = !n; portal = n > 0;
  }
  if (P.vil && hideV !== P.hideV) { P.hideV = hideV; P.vil.visible = !hideV; }
  if (P.wld && hideW !== P.hideW) { P.hideW = hideW; P.wld.visible = !hideW; }
  // losse meshes van dorp/bos buiten alle portalen: via layers uitzetten (botst niet met de eigen visible-LOD van world.js)
  if (portal) {
    if (!P.meshes.length) for (const r of [P.vil, P.wld]) r?.traverse(o => { if ((o.isMesh || o.isPoints) && !o.isInstancedMesh && o.frustumCulled && o.geometry) P.meshes.push(o); });
    for (const o of P.meshes) {
      if (!o.visible) continue;
      const bs = o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere);
      _pfS.copy(bs).applyMatrix4(o.matrixWorld);
      let ok = false;
      for (let q = 0; q < P.portals.length && !ok; q++) { const ps = P.portals[q]; ok = true; for (let k = 0; k < 4; k++) if (ps[k].distanceToPoint(_pfS.center) < -_pfS.radius) { ok = false; break; } }
      if (ok === P.off.has(o)) { if (ok) { P.off.delete(o); o.layers.set(0); } else { P.off.add(o); o.layers.set(31); } }
    }
  } else if (P.off.size) { for (const o of P.off) o.layers.set(0); P.off.clear(); }
  if (P.cullers.length) {
    const fog = g.scene.fog, fd = fog && fog.density ? 2.05 / fog.density : 1e9, md = Math.min(g.camera.far, fd);
    const fk = (fog && fog.density ? clamp(0.014 / fog.density, 1, 1.6) : 1) * perfLodK;   // dunnere mist (boomhuis) → verder
    const force = portal !== P.portalOn; P.portalOn = portal;   // portalen volgen de camera: de culler herberekent al bij camerabeweging
    for (const c of P.cullers) if (c.im.parent?.visible !== false) c.update(g.camera, md, force, fk, portal ? P.portals : null);
  }
}

const projV = new THREE.Vector3();
function updateTags() {
  const g = game, top = innerHeight < 341 ? 44 : 60;   // niet over de HUD-balk heen
  // binnen in een huisje: alleen naamkaartjes van wie ook binnen staat (niet door de muren heen)
  const inside = (g.level.interiors || []).find(b => b.min && b.max && g.player.pos.x > b.min.x && g.player.pos.x < b.max.x && g.player.pos.z > b.min.z && g.player.pos.z < b.max.z) || null;
  for (const n of g.npcs) {
    const near = n.actor?.near !== false;
    const d = near ? n.ch.root.position.distanceTo(g.player.pos) : 99;
    let vis = near && d < 22 && !(g.player.talkingTo === n);
    if (vis && inside) { const q = n.ch.root.position; vis = q.x > inside.min.x && q.x < inside.max.x && q.z > inside.min.z && q.z < inside.max.z; }
    if (vis) { projV.copy(n.ch.root.position); projV.y += n.tagY ?? 1.55; projV.project(g.camera); vis = projV.z < 1 && Math.abs(projV.x) < 1.1; }
    const x = (projV.x * 0.5 + 0.5) * innerWidth, y = (-projV.y * 0.5 + 0.5) * innerHeight;
    if (vis && y < top) vis = false;
    // alleen DOM aanraken als er iets verandert (scheelt layout-werk op telefoons)
    if (n.tagVis !== vis) { n.tagVis = vis; n.tag.style.display = vis ? 'block' : 'none'; }
    if (vis) { n.tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; n.tag.style.opacity = clamp(1.4 - d / 16, 0, 1).toFixed(2); }
  }
}

// ---------- Einde ----------
function gameOver() {
  state = 'over'; game.player.alive = false; audio.sfx('gameover');
  endTalk(); endAllPointers(); clearHint(); clearToasts();
  $('ctl').hidden = true; $('over').hidden = false;
}
$('retryB').onclick = () => {
  if (state !== 'over' || !game) return;
  audio.sfx('click'); $('over').hidden = true; game.player.hearts = 3; respawn(true); fadeFlash(); updateHud();
  state = 'play'; $('ctl').hidden = false; input.jump = false;
};
$('overMapB').onclick = () => { audio.sfx('click'); $('over').hidden = true; enterMenu(true); };
function win() {
  state = 'win'; audio.sfx('win'); endTalk(); hideSay(); clearHint(); endAllPointers(); $('talkB').hidden = true;
  const s = game.stats, m = Math.floor(s.t / 60), sec = Math.floor(s.t % 60);
  $('wsTime').textContent = m + ':' + String(sec).padStart(2, '0'); $('wsOrbs').textContent = s.orbs + '/' + game.orbs.length; $('wsKo').textContent = s.ko;
  $('winT').textContent = course.win?.text || game.level.winText || 'Pip stond je al op te wachten bij de magische poort! Volgende halte: de Kristalgrotten!';
  game.sparkles?.burst?.(tmpV.copy(game.player.pos).setY(game.player.pos.y + 1), 80, [0xffd84a, 0xff6ad5, 0x5fd8ff, 0xffffff]);
  if (!game.level.race) { const best = store.get('best1', 0); if (!best || s.t < best) store.set('best1', s.t); store.set('done1', true); }
  $('ctl').hidden = true;
  safe(() => finishRun(game));
  setTimeout(() => { $('win').hidden = false; }, 1600);
}
$('winMapB').onclick = () => { audio.sfx('click'); $('win').hidden = true; enterMenu(true); };

// ---------- Pauze ----------
function togglePause() {
  if (state === 'play') { state = 'pause'; $('pause').hidden = false; endAllPointers(); input.jump = false; soundLabel(); fsLabel(); }
  else if (state === 'pause') { state = 'play'; $('pause').hidden = true; input.jump = false; input.talk = false; clock.getDelta(); }
  music.setPaused(state === 'pause');
}
// App naar de achtergrond (telefoon op slot, ander app) → automatisch pauze
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') togglePause(); });
$('pauseB').onclick = () => { audio.sfx('click'); togglePause(); };
$('resumeB').onclick = () => { audio.sfx('click'); togglePause(); };
$('mapB').onclick = () => { audio.sfx('click'); $('pause').hidden = true; enterMenu(true); };
// race-knoppen: "↺ Opnieuw starten" in de pauze en "↺ Nog een keer!" na de finish (alleen bij race-parcours zichtbaar)
for (const [id, before, txt] of [['restartB', 'mapB', '↺ Opnieuw starten'], ['winAgainB', 'winMapB', '↺ Nog een keer!']]) {
  const b = document.createElement('button'); b.id = id; b.className = 'big' + (id === 'restartB' ? ' alt' : ''); b.textContent = txt; b.hidden = true;
  $(before).before(b); b.onclick = () => { audio.sfx('click'); restartRace(); };
}
function soundLabel() { $('soundB').textContent = 'Geluid: ' + (audio.muted ? 'uit' : 'aan'); }
$('soundB').onclick = () => { audio.start(); audio.setMuted(!audio.muted); soundLabel(); };

// ---------- Hoofdlus ----------
const clock = new THREE.Clock();
let tAll = 0;
let manualTick = false;   // test-hook: __snuf.manual(true) + __snuf.tick(dt) stapt het spel deterministisch
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (!manualTick) tick(dt);
  adaptQuality(dt);
  renderFrame();
}
let tW = 0;               // wereld-tijd (loopt trager tijdens de slow-motion van de HIGH)
function tick(dt) {
  tAll += dt;
  if (state === 'title' || state === 'map') { try { menu?.update(dt, tAll); } catch (e) { console.warn(e); } }
  if (game && (state === 'play' || state === 'laden' || state === 'win' || state === 'over')) {
    const g = game;
    // slow-motion: de wereld krijgt wdt, Snuf iets trager (pdt), HUD-timers/camera/scènes blijven in echte tijd
    const ts = updateTimeScale(g, dt), wdt = dt * ts, slow = clamp((1 - ts) / 0.55, 0, 1), pdt = dt * Math.max(0.45, lerp(1, [1, 0.75, 0.6, 0.5][Math.min(3, g.slowN || 0)] ?? 0.45, Math.min(1, slow)));
    tW += wdt;
    try { g.level.update?.(wdt, tW, state === 'laden' || !g.player ? g.camera.position : g.player.pos); } catch (e) { console.warn('level.update', e); }
    // perf v34: dorp verborgen (binnen in het boomhuis) → dorpsleven op ~8 Hz bijwerken met opgespaarde tijd
    const vDt = g.perf?.hideV ? (g.perf.vAcc = (g.perf.vAcc || 0) + wdt) : wdt;
    if (!g.perf?.hideV || vDt > 0.12) { if (g.perf) g.perf.vAcc = 0;
    try { g.village?.update?.(vDt, tW, state === 'laden' || !g.player ? g.camera.position : g.player.pos); } catch (e) { console.warn('village.update', e); } }
    try { g.sky?.update?.(wdt, tW); } catch {}
    g.sparkles?.update?.(wdt); g.drops?.update?.(wdt);
    if (state === 'play' || state === 'win' || state === 'over') {
      if (state === 'play') g.stats.t += dt;
      // twee substappen voor stabiele botsingen
      const hs0 = Math.hypot(g.player.vel.x, g.player.vel.z), n = Math.min(8, Math.max(pdt > 1 / 45 ? 2 : 1, Math.ceil(hs0 * pdt / 0.15)));
      g.carryK = pdt > 0 ? wdt / pdt : 1;   // bewegende platforms lopen op wereldtijd: meenemen met dezelfde verplaatsing (slow-mo!)
      for (let i = 0; i < n; i++) updatePlayer(pdt / n);
      updateMonsters(wdt, tW);
      updatePickups(wdt, tW);
      updateSniff(dt, tAll);
      updatePill(dt, tAll);
      updateSelf(dt, tAll);
      updateBlow(dt, tAll, wdt, tW);
      updateBar(dt, tAll);
      try { legend.updateLegend(dt, tAll); } catch (e) { console.warn('legend', e); }
      updateExtras(dt);
      updateFx(dt, tAll);
      if (state === 'play') updatePortals(dt);
      if (state === 'play') updateRun(dt);
      updateBoardBtn();
      // camera volgt achter Snuf als je niet zelf draait (MMO-stijl)
      // alleen als de stick (ongeveer) vooruit staat; zo vecht de camera niet tegen zijwaarts lopen
      cam.dragT += dt;
      const moving = Math.hypot(g.player.vel.x, g.player.vel.z) > 1.5;
      if (state === 'win') cam.yaw += dt * 0.35;                       // feestelijk rondje
      else if (cam.dragT > 1.0 && moving && camId === null && g.player.fwd > 0) {
        const diff = angDiff(cam.yaw, g.player.yaw + Math.PI);
        cam.yaw += diff * Math.min(1, dt * 2.2 * g.player.fwd);
        // pitch rustig terug naar de standaardhoek
        cam.pitch = damp(cam.pitch, CAM_PITCH0, 0.8 * g.player.fwd, dt);
      }
      g.shake = Math.max(0, g.shake - dt);
      placeCamera(dt);
      if (g.th) try { g.th.update(dt, tAll, wdt, tW); } catch (e) { console.warn('boomhuis', e); }   // Feeënboomhuis: scènes, LOD, camera binnen
      if (g.birds) try { updateBirds(g, wdt, tW); } catch (e) { console.warn('vogels', e); }
      tripCamera(dt, tAll);
      highCamera(dt, tAll);
      barCamera(dt, tAll);
      try { legend.legendCamera(dt, tAll); } catch (e) { console.warn('legendCam', e); }
      updateTags();
      cullWorld();
      updateProgress();
      // licht en schaduw volgen Snuf (op schaduw-texels uitgelijnd tegen flikkeren)
      const pp = g.player.pos, sn = 28 / 1024;
      const qx = Math.round(pp.x / sn) * sn, qy = Math.round(pp.y / sn) * sn, qz = Math.round(pp.z / sn) * sn;
      g.moon.position.set(qx - 12, qy + 30, qz + 8); g.moon.target.position.set(qx, qy, qz);
      g.heroLight.position.set(pp.x, pp.y + 2.2, pp.z + 0.6);
    }
  }
}

// Automatische kwaliteit: haperde het beeld, dan scherpte en schaduwen omlaag
// Meet de echte frametijd (niet de afgekapte dt), sla de eerste seconden na start/pauze over (shaders
// compileren), en zak pas na twee slechte meetvensters achter elkaar.
let qAcc = 0, qN = 0, qBad = 0, qWarm = 3, qLast = 0;
function adaptQuality(dt) {
  const now = performance.now(), raw = qLast ? (now - qLast) / 1000 : dt; qLast = now;
  if (TESTMODE || state !== 'play' || document.hidden) { qAcc = qN = 0; return; }
  if (qWarm > 0) { qWarm -= dt; return; }
  if (raw > 0.5) return;                       // hikje (tab gewisseld e.d.) telt niet mee
  qAcc += raw; qN++;
  if (qN < 120) return;
  const avg = qAcc / qN; qAcc = 0; qN = 0;
  qBad = avg > 1 / 36 ? qBad + 1 : 0;
  if (qBad >= 2 && qLevel < QUALITY.length - 1) {
    qBad = 0; qLevel++;
    const hadShadows = renderer.shadowMap.enabled;
    applyQuality();
    if (hadShadows !== renderer.shadowMap.enabled) game?.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    resize(); qWarm = 2;
    store.set('q', qLevel);
    if (TESTMODE) console.log('kwaliteit omlaag →', qLevel);
  }
}

// ---------- Laadscherm: blijft net iets langer staan, balk loopt rustig vol, tips wisselen ----------
const BOOT_T0 = performance.now();
const LOAD_TIPS = ['Tip: tik twee keer op SPRING voor een salto!', 'Tip: veeg rechts over het scherm om rond te kijken.', 'Tip: het portaal aan het eind brengt je terug naar het dorp.',
  'Tip: verzamel bolletjes, die heb je nodig in het dorp.', 'Tip: praat met iedereen in Zwammendorp.', 'Tip: houd je telefoon op zijn kant.'];
async function loadLinger(t0, minS) {
  if (TESTMODE) return;
  const bar = $('bar').firstElementChild, from = parseFloat(bar.style.width) / 100 || 0.5;
  $('loadtip').textContent = LOAD_TIPS[Math.random() * LOAD_TIPS.length | 0];
  while (true) {
    const k = (performance.now() - t0) / 1000 / minS; if (k >= 1) break;
    bar.style.width = Math.round((from + (0.96 - from) * (1 - Math.pow(1 - Math.min(1, k), 1.6))) * 100) + '%';
    if ((performance.now() - (loadLinger.tipT || 0)) > 2600) { loadLinger.tipT = performance.now(); $('loadtip').textContent = LOAD_TIPS[Math.random() * LOAD_TIPS.length | 0]; }
    await new Promise(r => setTimeout(r, 60));
  }
}
function fadeLoad() {
  const L = $('load'); if (TESTMODE) { L.hidden = true; if (!MODE && (state === 'title' || state === 'map')) $('ageQ').hidden = false; return Promise.resolve(); }
  L.classList.add('out');
  return new Promise(r => setTimeout(() => { L.hidden = true; L.classList.remove('out'); if (!MODE && (state === 'title' || state === 'map')) $('ageQ').hidden = false; r(); }, 550));
}

// ---------- Opstarten ----------
async function boot() {
  try {
    progress(0.15, 'Snuf wakker maken…');
    await loadCharacterBase();
    progress(0.6, 'Magische jungle laten gloeien…');
    await new Promise(r => setTimeout(r, 20));
    enterMenu(false);
    resize();
    await loadLinger(BOOT_T0, 6.5);
    progress(1, 'Klaar!');
    await new Promise(r => setTimeout(r, 450));
    await fadeLoad();
    frame();
  } catch (e) {
    console.error(e);
    $('loadmsg').textContent = 'Er ging iets mis bij het laden: ' + e.message;
  }
}
boot();
// Liggend spelen: probeer volledig scherm + liggende stand vast te zetten (lukt niet overal, dan blijft het draai-scherm)
async function goLandscape() {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen && (isApp || matchMedia('(pointer: coarse)').matches)) await el.requestFullscreen({ navigationUI: 'hide' });
  } catch {}
  try { await screen.orientation?.lock?.('landscape'); } catch {}
}
async function toggleFullscreen() {
  try {
    const el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) throw new Error('geen fullscreen');
    await req.call(el, { navigationUI: 'hide' });
    try { await screen.orientation?.lock?.('landscape'); } catch {}
  } catch (e) { toast('Volledig scherm mag hier niet', 1800); hint('Tip: gebruik de app-versie van Snuf voor volledig scherm.', 4000); }
}
function fsLabel() { const on = !!(document.fullscreenElement || document.webkitFullscreenElement); $('fsB').textContent = on ? '⛶ Klein scherm' : '⛶ Volledig scherm'; $('fsPauseB').textContent = on ? 'Klein scherm' : 'Volledig scherm'; }
document.addEventListener('fullscreenchange', () => { fsLabel(); resize(); });
$('fsB').onclick = () => { audio.start(); toggleFullscreen(); };
$('fsPauseB').onclick = () => { audio.sfx('click'); toggleFullscreen(); };
$('rotOk').onclick = () => { document.body.classList.add('portrait-ok'); };
// Bij elke tik: als we niet volledig scherm zijn, probeer het (vooral voor de geïnstalleerde app, waar het altijd mag)
const isApp = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
addEventListener('pointerdown', () => {
  if (state === 'loading') return;
  if (isApp ? !document.fullscreenElement : !goLandscape.done) { goLandscape.done = true; goLandscape(); }
}, true);
// Eerste aanraking start het geluid (browsers vereisen een gebaar)
addEventListener('pointerdown', () => audio.start(), { once: true });

// Handig voor testen
window.__snuf = { get game() { return game; }, get course() { return course?.id; }, restartRace: () => restartRace(), step: (dt = 1 / 30, n = 1) => { for (let i = 0; i < n; i++) tick(dt); }, bag, useItem: k => useItem(k), openBag: () => openBag(), setMode: m => setMode(m), get mode() { return MODE; }, get state() { return state; }, input, cam, startLevel, enterMenu, renderer, get view() { return view; }, loseHeart: (d, f) => loseHeart(d, f),
  hijs: () => { if (game?.blow && canHijs(game)) { game.blow.visits++; startHijs(game); return true; } return false; },
  manual: on => { manualTick = !!on; },
  // perf-tests: kwaliteitsniveau zetten (o.shadows forceert schaduwen ook in ?test)
  quality: (l, o = {}) => { qLevel = clamp(l | 0, 0, QUALITY.length - 1); applyQuality(); if (o.shadows != null) renderer.shadowMap.enabled = !!o.shadows; game?.scene.traverse(x => { if (x.material) for (const m of [].concat(x.material)) m.needsUpdate = true; }); resize(); return { q: qLevel, shadows: renderer.shadowMap.enabled, pr: renderer.getPixelRatio() }; }, tick: (dt = 1 / 30, n = 1) => { for (let i = 0; i < n; i++) tick(dt); renderFrame(); },
  get nose() { return noseBase; }, get uses() { return usesTotal; },
  snap: () => { const y = cam.yaw, pi = cam.pitch; snapCamera(); cam.yaw = y; cam.pitch = pi; placeCamera(1, true); } };
