// meta.js — voortgang van SNUF KNALT!: opslag, winkel, poppetjes, opdrachten, eieren. Geen three, geen DOM.
//
// ===================================== API (voor GAME) =====================================
//   meta.state          { munten, upgrades{id:0..10}, hulp{id:0..4}, figuur, figuren{snuf,pip}, eieren, gratisEiOp,
//                         kaarten{reservevuur,neusraket,voltreffer}, gekozen{…:bool}, kortingen, record, rondes,
//                         totaal{blubs,…}, zwam[{open: ooit doorbroken, gang: 6 hex-tekens per kolom}], portier{n,hp|null}, missies[3], gezien{}, geluid{} }
//   meta.stats()        → derive(...) uit balance.js (launchSpeed, bounceVy, maxDives, …)
//   meta.startRun()     → { ...stats, kaarten:{reservevuur,neusraket,voltreffer} }  verbruikt de aangetikte kaarten; aanroepen bij LOSLATEN
//   meta.endRun(result) → overzicht dat je zo aan ui.show('uitslag', overzicht) geeft.
//        result: { afstand, blubs, voltreffer, combo, hulpjes, raakduiken, munten, duiken?, hoogte?, eieren?,
//                  zwammen?: [{open, gang:Uint32Array}], portier?: {n,hp} }   (ontbrekende velden = 0 / ongewijzigd)
//   meta.poortHp(i)                           meters van Reuzenzwam i die nog dicht zijn (0 = ooit doorbroken)
//   meta.zwammen() / zetGang(i,gang)          stand voor createSim · gang tussendoor bewaren
//   meta.setPoortHp(i,hp)                     voor tests: rechte gang tot er hp meter over is, 0 = open, null = heel
//   meta.portier() / setPortier(n,hp)         huidige portier {n, i:0..2, hp, max, naam}
//   meta.save()         bewaren (gaat vanzelf bij kopen, endRun, eieren en als de app naar de achtergrond gaat)
//   meta.buy(id) / price(id) / canBuy(id)     upgrade- en hulpje-ids door elkaar
//   meta.missions()     → [{ id, tekst, stand, doel, prijs }]
//   meta.openEgg()      → 3 kaartjes [{soort,naam,tekst,aantal}] (al bijgeschreven) of null
//   meta.eggWait()      → ms tot het gratis ei (0 = klaar)
//   meta.reset()        alles wissen
import * as B from './balance.js';
import { KLEDING, SLOT_IDS, VERF, stuk } from './kleding.js';

const KEY = 'knal_save1', EI_MS = 3 * 3600e3, RANG_KANS = [0.60, 0.25, 0.10, 0.04, 0.01];
/** elk zoveelste ei heeft zeker een Supreme-kaart */
export const EI_REEKS = 10;
export const RANGEN = ['Common', 'Rare', 'Super Rare', 'Ultimate Rare', 'Supreme'];
const int = (v, a, b, d = a) => (typeof v === 'number' && isFinite(v)) ? Math.max(a, Math.min(b, Math.floor(v))) : d;
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const KAARTEN = ['reservevuur', 'neusraket', 'voltreffer'];
const TELLERS = ['blubs', 'voltreffer', 'hulpjes', 'raakduiken', 'duiken', 'afstand', 'maan'];
export const KAART_INFO = {
  reservevuur: { naam: 'Backup Fire', tekst: 'Saves you once when the spores catch you.' },
  neusraket: { naam: 'Dash Rocket', tekst: 'Two extra dashes in one run.' },
  voltreffer: { naam: 'Direct Hit card', tekst: 'Your next launch always hits.' },
};

// gang ↔ tekst: 6 hex-tekens (24 rijen) per kolom; lege kolommen aan het eind laten we weg
const OUD_HP = [54, 240, 520];
const naarHex = (g) => { let n = g.length, t = ''; while (n && !g[n - 1]) n--; for (let c = 0; c < n; c++) t += (g[c] & 0xffffff).toString(16).padStart(6, '0'); return t; };
const vanHex = (t, i) => { const g = new Uint32Array(B.kolommen(i)); if (typeof t === 'string' && /^[0-9a-f]*$/.test(t)) for (let c = 0; c < g.length && c * 6 + 6 <= t.length; c++) g[c] = parseInt(t.substr(c * 6, 6), 16); return g; };

// niveau uit de oude winkel (10 kleine stapjes) → nieuwe winkel (9 grote); hooguit 4, anders kost het volgende niveau meteen een fortuin
const oudNiveau = (l) => l < 1 ? 0 : l < 3 ? 1 : l < 5 ? 2 : l < 7 ? 3 : 4;
// maakt van WAT dan ook (kapotte opslag, oude versie, null) een geldige stand
export function clean(raw) {
  const r = obj(raw), now = Date.now(), s = {};
  s.v = 9;       // v8: topsnelheid heeft 25 kleinere niveaus in plaats van 9 · v7: hulpjes hebben 12 niveaus in plaats van 4 (oude niveaus schuiven mee omhoog) · v6: alle afstanden twee keer zo groot · v2: alle bedragen twee keer zo groot, dus ook wat je al gespaard had · v3: Reuzenzwammen met een blijvende gang · v4: alle zwammen weer helemaal dicht (nieuwe regels) · v5: prijzen op grote schaal, zie oudNiveau
  const oud = !(r.v >= 5), groot = obj(r.zwam && r.zwam[2]).open ? 400 : obj(r.zwam && r.zwam[1]).open ? 60 : obj(r.zwam && r.zwam[0]).open ? 12 : 3;
  s.munten = int(r.munten, 0, 9e14) * (r.v === 1 ? 2 : 1); if (oud) s.munten = Math.round(s.munten * groot);
  s.upgrades = {}; for (const u of B.UPGRADES) { const l = int(obj(r.upgrades)[u.id], 0, r.v >= 8 ? u.max : 10), w = oud ? oudNiveau(l) : l; s.upgrades[u.id] = Math.min(u.max, u.id === 'sjaal' && !(r.v >= 8) ? w * 2 : w); }
  { const l = int(obj(r.upgrades).veer, 0, 9); let terug = 0; if (!oud) for (let i = 0; i < l; i++) terug += 1500 * B.TRAP[i]; s.munten += terug; }      // Spring Power bestaat niet meer: geld terug
  const hulpNiveau = (l) => r.v >= 7 ? l : [0, 1, 3, 5, 8][l];      // nooit zwakker dan het was
  s.hulp = {}; for (const h of B.HELPERS) s.hulp[h.id] = hulpNiveau(int(obj(r.hulp)[h.id], h.start, r.v >= 7 ? B.HELPER_MAX : oud ? 3 : 4));
  if (obj(r.hulp).eenhoorn > 0) s.hulp.vuurvogel = Math.max(s.hulp.vuurvogel, hulpNiveau(int(r.hulp.eenhoorn, 0, 4)));      // de vuurvogel heeft de plek van de eenhoorn
  if (obj(r.hulp).feestkever > 0) s.hulp.bij = Math.max(s.hulp.bij, hulpNiveau(int(r.hulp.feestkever, 0, 4)));      // de Rodeobij heeft de plek van de feestkever
  if (obj(r.hulp).bubbel > 0) s.hulp.worm = Math.max(s.hulp.worm, hulpNiveau(int(r.hulp.bubbel, 0, 4)));      // de Tunnelworm heeft de plek van de bubbel
  // kledingkast: wat je gevonden hebt, wat nog 'nieuw' is, en wat elke held aanheeft
  { const van = (v) => (Array.isArray(v) ? v : []).filter((id, i, a) => typeof id === 'string' && stuk(id) && a.indexOf(id) === i); s.kast = [...new Set([...KLEDING.filter((k) => k.start).map((k) => k.id), ...van(r.kast)])]; s.kastNieuw = van(r.kastNieuw).filter((id) => s.kast.includes(id)); s.aan = {};
    for (const w of ['snuf', 'pip']) { const a = obj(obj(r.aan)[w]); s.aan[w] = {}; for (const q of SLOT_IDS) { const x = obj(a[q]), k = stuk(x.id); if (k && k.slot === q && s.kast.includes(k.id)) s.aan[w][q] = k.verf && VERF.includes(x.verf) ? { id: k.id, verf: x.verf } : { id: k.id }; } } }
  s.figuren = { snuf: true, pip: obj(r.figuren).pip === true };
  s.figuur = s.figuren[r.figuur] === true ? r.figuur : 'snuf';
  s.eieren = int(r.eieren, 0, 99, 0); s.eiTel = int(r.eiTel, 0, EI_REEKS - 1, 0);
  s.gratisEiOp = int(r.gratisEiOp, 0, now + EI_MS, 0);       // klok teruggezet? nooit langer dan 3 uur wachten
  s.kaarten = {}; s.gekozen = {};
  for (const k of KAARTEN) { s.kaarten[k] = int(obj(r.kaarten)[k], 0, 99); s.gekozen[k] = s.kaarten[k] > 0 && obj(r.gekozen)[k] === true; }
  s.kortingen = int(r.kortingen, 0, 9);
  const ver = r.v >= 6 ? 1 : 2; s.record = int(r.record, 0, 1e7) * ver; s.beste = int(r.beste, 0, 9e14); s.rondes = int(r.rondes, 0, 1e7);
  s.totaal = {}; for (const t of TELLERS) s.totaal[t] = int(obj(r.totaal)[t], 0, 9e9);
  const p = Array.isArray(r.poorten) ? r.poorten : [], z = Array.isArray(r.zwam) ? r.zwam : null;
  s.zwam = B.GATES.map((g, i) => {
    if (z) { const hoog = {}, h = obj(obj(z[i]).hoog); for (let k = 1; k < B.VERDIEPEN; k++) if (h[k]) { const t = naarHex(vanHex(h[k], i)); if (t) hoog[k] = t; } return { open: obj(z[i]).open === true, gang: naarHex(vanHex(obj(z[i]).gang, i)), hoog }; }
    // oude Knoestwal (hp over van OUD_HP): open blijft 'ooit doorbroken' met 60% gang, halve schade een evenredig deel
    const f = typeof p[i] === 'number' && isFinite(p[i]) ? Math.max(0, Math.min(1, 1 - p[i] / OUD_HP[i])) : 0;
    return { open: f >= 1, gang: naarHex(B.gangVan(i, 0.6 * f)), hoog: {} };
  });
  if (!(r.v >= 9) && !s.zwam[2].open && s.hulp.walvis > 0) { s.munten += 5000 * (s.hulp.walvis - 1); s.hulp.walvis = 0; }      // v9: de wolkenwalvis komt pas na de derde zwam vrij
  vrij(s); if (!(r.v >= 4)) for (const q of s.zwam) { q.open = false; q.gang = ''; }      // oude gangen kwamen uit versies waarin je er zo doorheen gleed: alleen wat je nu zelf vreet telt
  const po = obj(r.portier); s.portier = { n: int(po.n, 0, 999), hp: null };
  if (typeof po.hp === 'number' && po.hp > 0) s.portier.hp = Math.min(po.hp, B.portierHp(s.portier.n));
  s.missies = [];
  for (const m of Array.isArray(r.missies) ? r.missies : []) {
    const d = B.MISSIONS.find((x) => x.id === obj(m).id); if (!d || s.missies.length >= 3 || s.missies.some((x) => x.id === d.id)) continue;
    s.missies.push({ id: d.id, stand: int(m.stand, 0, 9e9) * (d.id === 'afstand' && !(r.v >= 6) ? 2 : 1) });
  }
  s.trap = {}; for (const m of B.MISSIONS) s.trap[m.id] = int(obj(r.trap)[m.id], 0, 200);
  s.rij = int(r.rij, 0, 1e6);
  s.gezien = {}; for (const k in obj(r.gezien)) if (r.gezien[k] === true && k.length < 24) s.gezien[k] = true;
  const g = obj(r.geluid); s.geluid = { effect: g.effect !== false, muziek: g.muziek !== false };
  vulMissies(s);
  return s;
}
// wie een poort doorbreekt, krijgt het hulpje dat erbij hoort cadeau
function vrij(s) { for (const h of B.HELPERS) if (h.gratis && s.zwam[h.na - 1].open && !s.hulp[h.id]) s.hulp[h.id] = 1; }
function vulMissies(s) {
  for (let n = 0; s.missies.length < 3 && n < 40; n++) {
    const d = B.MISSIONS[s.rij++ % B.MISSIONS.length];
    if (!s.missies.some((m) => m.id === d.id)) s.missies.push({ id: d.id, stand: 0 });
  }
}
// doel en prijs per trap; voorbij de lijst groeit het door
function trap(d, t) {
  const n = d.doelen.length - 1, over = Math.max(0, t - n), i = Math.min(t, n);
  const k = d.eenRonde ? Math.pow(1.15, over) : Math.pow(1.6, over), rond = (v) => v > 100 ? Math.round(v / 50) * 50 : Math.round(v);
  return { doel: over ? rond(d.doelen[i] * k) : d.doelen[i], prijs: over ? rond(d.prijs[i] * Math.pow(6, over)) : d.prijs[i] };
}

let geheugen = null;       // valt terug op geheugen als opslag niet mag (privévenster)
function lees() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return geheugen; } }

export const meta = {
  state: clean(lees()),
  save() { geheugen = meta.state; try { localStorage.setItem(KEY, JSON.stringify(meta.state)); return true; } catch (e) { return false; } },
  reset() { const g = meta.state.geluid; meta.load({ geluid: g }); meta.save(); },
  load(raw) { const n = clean(raw), s = meta.state; for (const k in s) delete s[k]; Object.assign(s, n); return s; },   // zelfde object blijft geldig

  stats() { const s = meta.state; return B.derive(s.upgrades, s.hulp, s.figuur); },
  startRun() {
    const s = meta.state, kaarten = {};
    for (const k of KAARTEN) { kaarten[k] = !!(s.gekozen[k] && s.kaarten[k] > 0); if (kaarten[k]) s.kaarten[k]--; s.gekozen[k] = false; }
    meta.save(); return { ...meta.stats(), kaarten };
  },
  kiesKaart(k) { const s = meta.state; if (!(s.kaarten[k] > 0)) return false; s.gekozen[k] = !s.gekozen[k]; meta.save(); return s.gekozen[k]; },

  // ---------- winkel ----------
  isHelper: (id) => B.HELPER_IDS.includes(id),
  level(id) { return meta.isHelper(id) ? meta.state.hulp[id] : (meta.state.upgrades[id] ?? 0); },
  fullPrice(id) { return meta.isHelper(id) ? B.helperPrice(id, meta.level(id)) : B.price(id, meta.level(id)); },
  price(id) { const p = meta.fullPrice(id); return p === null ? null : meta.state.kortingen > 0 ? Math.max(5, Math.round(p * 0.7 / 10) * 10) : p; },
  // sommige hulpjes komen pas in de winkel na een doorbraak
  // geeft '' als het open is, anders wat je nog moet doen ('Poort 1' of '1600 m')
  dicht(id) { const h = B.HELPERS.find((x) => x.id === id) || B.UPGRADES.find((x) => x.id === id); if (!h || meta.level(id) > 0) return ''; if (h.na) return meta.state.zwam[h.na - 1].open ? '' : 'Shroom ' + h.na; return h.op > meta.state.record ? h.op + ' m' : ''; },
  /** het eerstvolgende figuur dat je met afstand vrijspeelt */
  volgende() { return B.HELPERS.filter((h) => h.op > meta.state.record && !(meta.state.hulp[h.id] > 0)).sort((a, b) => a.op - b.op)[0] || null; },
  /** net gekocht en nog nooit ontmoet: die komt als eerste langs */
  onbekend() { const h = B.HELPERS.find((x) => x.id !== 'gulle' && x.id !== 'boembes' && x.id !== 'bolkikker' && meta.state.hulp[x.id] > 0 && !meta.state.gezien['k_' + x.id]); return h ? h.id : ''; },
  canBuy(id) { if (meta.dicht(id)) return false; const p = meta.price(id); return p !== null && p <= meta.state.munten; },
  affordable() { return [...B.UPGRADE_IDS, ...B.HELPER_IDS].filter(meta.canBuy); },
  buy(id) {
    const p = meta.price(id), s = meta.state; if (meta.dicht(id) || p === null || p > s.munten) return false;
    s.munten -= p; if (s.kortingen > 0) s.kortingen--;
    if (meta.isHelper(id)) s.hulp[id]++; else s.upgrades[id]++;
    meta.save(); return true;
  },

  // ---------- poppetjes ----------
  characters() {
    const s = meta.state;
    return B.CHARACTERS.map((c) => ({ ...c, vrij: s.figuren[c.id] === true, gekozen: s.figuur === c.id, stand: c.mijlpaal ? Math.min(s.record, c.mijlpaal.waarde) : 0 }));
  },
  choose(id) { if (meta.state.figuren[id] !== true) return false; meta.state.figuur = id; meta.save(); return true; },

  // ---------- kleding ----------
  heeft: (id) => meta.state.kast.includes(id),
  aan: (wie = meta.state.figuur) => meta.state.aan[wie] || {},
  /** trekt iets aan; id leeg = weer het eigen kledingstuk */
  draag(wie, slot, id, verf) { const a = meta.state.aan[wie], k = id && stuk(id); if (!a) return false; if (!id) delete a[slot]; else { if (!k || k.slot !== slot || !meta.heeft(id)) return false; a[slot] = k.verf && VERF.includes(verf) ? { id, verf } : { id }; const n = meta.state.kastNieuw.indexOf(id); if (n >= 0) meta.state.kastNieuw.splice(n, 1); } meta.save(); return true; },
  /** een nieuw stuk uit het ei: rang r, of null als je daar alles al van hebt. Black Ice eerst: hoed, dan sjaal */
  vindKleding(r, rnd) { const s = meta.state, l = KLEDING.filter((k) => k.rang === r && !s.kast.includes(k.id)); if (!l.length) return null; const ijs = r === 4 && ['ijs_hoed', 'ijs_sjaal'].find((id) => !s.kast.includes(id)), k = ijs ? stuk(ijs) : l[Math.floor(rnd() * l.length)]; s.kast.push(k.id); s.kastNieuw.push(k.id); return k; },

  // ---------- opdrachten ----------
  missions() {
    return meta.state.missies.map((m) => { const d = B.MISSIONS.find((x) => x.id === m.id), t = trap(d, meta.state.trap[m.id]); return { id: m.id, tekst: d.tekst(t.doel), stand: Math.min(m.stand, t.doel), ...t, eenRonde: !!d.eenRonde }; });
  },

  // ---------- poorten en portier ----------
  gang(i) { return vanHex(meta.state.zwam[i].gang, i); },
  zwammen() { return B.GATES.map((g, i) => ({ open: meta.state.zwam[i].open, gang: meta.gang(i), hoog: Object.fromEntries(Object.entries(meta.state.zwam[i].hoog || {}).map(([k, t]) => [k, vanHex(t, i)])) })); },
  poortHp(i) { const g = B.GATES[i]; return !g || meta.state.zwam[i].open ? 0 : Math.max(1, g.dik - Math.max(B.gangMeters(meta.gang(i)), ...Object.values(meta.state.zwam[i].hoog || {}).map((t) => B.gangMeters(vanHex(t, i))))); },
  /** gegeten stukken erbij (nooit eraf); open = erdoorheen geweest */
  zetGang(i, gang, open, k = 0) { const q = meta.state.zwam[i]; if (!q || !gang) return; const g = k ? vanHex((q.hoog || (q.hoog = {}))[k], i) : meta.gang(i); for (let c = 0; c < g.length; c++) g[c] |= gang[c] | 0; if (k) q.hoog[k] = naarHex(g); else q.gang = naarHex(g);      // k = verdieping, 0 is de begane grond
    if (open) { q.open = true; vrij(meta.state); } },
  setPoortHp(i, hp) { const g = B.GATES[i]; if (!g) return; const f = hp === null ? 0 : 1 - Math.max(0, Math.min(g.dik, hp)) / g.dik; meta.state.zwam[i] = { open: f >= 1, gang: naarHex(B.gangVan(i, f)), hoog: {} }; vrij(meta.state); },
  portier() { const p = meta.state.portier, max = B.portierHp(p.n); return { n: p.n, i: p.n % 3, max, hp: p.hp ?? max, naam: B.PORTIERS[p.n % 3].naam }; },
  setPortier(n, hp) { const s = meta.state; s.portier.n = int(n, 0, 999); s.portier.hp = (typeof hp === 'number' && hp > 0) ? hp : null; },

  // ---------- eieren ----------
  eggWait() { return Math.max(0, meta.state.gratisEiOp - Date.now()); },
  eggs() { return meta.state.eieren + (meta.eggWait() === 0 ? 1 : 0); },
  /** nog zoveel eieren tot een gegarandeerde Supreme (1 = het volgende ei) */
  supremeOver() { return EI_REEKS - meta.state.eiTel; },
  /** gratis niveau: goed = het duurste dat bij je vluchten past, anders het goedkoopste */
  gratisNiveau(goed) {
    const s = meta.state, l = [...B.UPGRADE_IDS, ...B.HELPER_IDS].filter((id) => !meta.dicht(id) && meta.fullPrice(id) !== null).sort((a, b) => meta.fullPrice(a) - meta.fullPrice(b)); if (!l.length) return null;
    const pas = l.filter((id) => meta.fullPrice(id) <= Math.max(2500, s.beste * 4)), id = goed && pas.length ? pas[pas.length - 1] : l[0]; if (meta.isHelper(id)) s.hulp[id]++; else s.upgrades[id]++; return id;
  },
  /** drie kaarten, elk met een rang 0..4 (Common … Supreme). Alles is meteen bijgeschreven en opgeslagen, ook als je de app sluit voor je ze omdraait. */
  openEgg(rnd = Math.random) {
    const s = meta.state;
    if (s.eieren > 0) s.eieren--; else if (meta.eggWait() === 0) s.gratisEiOp = Date.now() + EI_MS; else return null;
    s.eiTel++; const top = s.eiTel >= EI_REEKS; if (top) s.eiTel = 0;
    const basis = Math.max(400, s.beste * 0.2), geld = (k) => { const v = basis * k * (0.85 + rnd() * 0.3), m = Math.pow(10, Math.max(1, Math.floor(Math.log10(v)) - 1)); return Math.round(v / m) * m; };      // een ei is een flink deel van je beste vlucht waard
    const trek = () => { let q = rnd(), i = 0; while (i < 4 && q >= RANG_KANS[i]) q -= RANG_KANS[i++]; return i; };
    const rang = [trek(), trek(), Math.max(1, trek())]; if (top) rang[2] = 4; if (!top) rang.sort((a, b) => a - b);      // de mooiste ligt rechts
    const had = new Set(), cash = (r) => { const n = geld([0.8, 2, 5, 12, 25][r]); s.munten += n; return { soort: 'sterrenstof', naam: ['Cash', 'Cash Stack', 'Cash Pile', 'Cash Mountain', 'Treasure'][r], aantal: n, tekst: 'For the shop.' }; };
    const kaart = (k, n) => { n = Math.min(n, 99 - s.kaarten[k]); if (n < 1) return null; s.kaarten[k] += n; return { soort: k, aantal: n, ...KAART_INFO[k] }; }, korting = (n) => { n = Math.min(n, 9 - s.kortingen); if (n < 1) return null; s.kortingen += n; return { soort: 'korting', naam: 'Discount', aantal: n, tekst: n > 1 ? `Cheaper: your next ${n} buys.` : 'Cheaper: your next buy.' }; };
    const ei = (n) => { n = Math.min(n, 99 - s.eieren); if (n < 1) return null; s.eieren += n; return { soort: 'ei', naam: n > 1 ? 'Extra eggs' : 'Extra egg', aantal: n, tekst: 'Crack on!' }; }, op = (goed) => { const id = meta.gratisNiveau(goed); if (!id) return null; const d = B.HELPERS.find((x) => x.id === id) || B.UPGRADES.find((x) => x.id === id); return { soort: id, naam: d.naam, aantal: 1, tekst: 'Free upgrade!', gratis: true }; };
    const los = () => KAARTEN[Math.floor(rnd() * KAARTEN.length)], BAK = [
      [cash, () => kaart(los(), 1), () => korting(1)],
      [cash, () => kaart(los(), 2), () => korting(2)],
      [cash, () => { if (KAARTEN.some((k) => s.kaarten[k] >= 99)) return null; for (const k of KAARTEN) s.kaarten[k] = Math.min(99, s.kaarten[k] + 1); return { soort: 'voltreffer', naam: 'Full set', aantal: 1, tekst: 'One of every launch card.' }; }, () => ei(1)],
      [cash, () => op(false), () => ei(2)],
      [cash, () => op(true), () => ei(3)]];
    const kleed = (r) => { const k = meta.vindKleding(r, rnd); return k && { soort: 'kleding', kleding: k.id, naam: k.naam, aantal: 1, tekst: `${k.setNaam} set` }; };
    const uit = rang.map((r, i) => { if (r === 4 || rnd() < 0.55) { const q = kleed(r); if (q) return { rang: r, ...q }; } let k = Math.floor(rnd() * 3); for (let i = 0; i < 3 && had.has(k); i++) k = (k + 1) % 3; had.add(k); return { rang: r, ...(BAK[r][k](r) || cash(r)) }; });      // drie keer iets anders
    meta.save(); return uit;
  },

  // ---------- einde ronde ----------
  endRun(result) {
    const s = meta.state, r = { ...obj(result) }, n = (k) => int(r[k], 0, 9e14), afstand = n('afstand');
    const oudRecord = s.record, eerste = s.rondes === 0;
    s.rondes++;
    // na je tweede vlucht kun je altijd je eerste figuur kopen
    const start = s.rondes === 2 && !s.hulp.raketslak ? Math.max(0, B.helperPrice('raketslak', 0) - s.munten - n('munten')) : 0; r.munten = n('munten') + start; s.munten += n('munten'); s.beste = Math.max(s.beste, n('munten')); s.eieren = Math.min(99, s.eieren + (n('eieren') || (r.ei ? 1 : 0)));
    const extra = B.bonus({ blubs: n('blubs'), combo: n('combo'), voltreffer: n('voltreffer'), munten: n('munten') }, s.zwam.filter((q) => q.open).length, B.derive(s.upgrades, s.hulp).bonusDeel), bonusMunten = Object.values(extra).reduce((a, b) => a + b.geld, 0); s.munten += bonusMunten;
    for (const t of TELLERS) s.totaal[t] += n(t);
    if (Array.isArray(r.zwammen)) r.zwammen.forEach((q, i) => { if (!q) return; meta.zetGang(i, q.gang, q.open); for (const k in q.hoog || {}) meta.zetGang(i, q.hoog[k], q.open, +k); }); delete r.zwammen;
    if (r.portier && typeof r.portier === 'object') meta.setPortier(r.portier.n, r.portier.hp);
    if (afstand > s.record) s.record = afstand;
    // opdrachten
    const opdrachten = [], bonus = [];
    for (const m of s.missies) {
      const d = B.MISSIONS.find((x) => x.id === m.id), t = trap(d, s.trap[m.id]), was = m.stand;
      m.stand = d.eenRonde ? Math.max(m.stand, n(d.veld)) : m.stand + n(d.veld);
      const klaar = m.stand >= t.doel;
      opdrachten.push({ id: m.id, tekst: d.tekst(t.doel), was: Math.min(was, t.doel), stand: Math.min(m.stand, t.doel), doel: t.doel, prijs: t.prijs, klaar });
      if (klaar) { s.munten += t.prijs; s.trap[m.id]++; bonus.push(t.prijs); }
    }
    s.missies = s.missies.filter((m, i) => !opdrachten[i].klaar); vulMissies(s);
    // mijlpalen
    const ontgrendeld = [];
    for (const c of B.CHARACTERS) if (!c.later && !s.figuren[c.id] && c.mijlpaal && c.mijlpaal.type === 'afstand' && s.record >= c.mijlpaal.waarde) { s.figuren[c.id] = true; ontgrendeld.push(c.id); }
    const nieuw = B.HELPERS.filter((h) => h.op > oudRecord && h.op <= s.record && !(s.hulp[h.id] > 0)).map((h) => h.id);
    const nieuweKrachten = B.UPGRADES.filter((u) => u.op > oudRecord && u.op <= s.record && !s.upgrades[u.id]).length;
    meta.save();
    return { ...r, nieuweKrachten, extra, bonusMunten, nieuw, afstand, blubs: n('blubs'), combo: n('combo'), munten: n('munten'), voltreffer: n('voltreffer'), oudRecord, record: s.record,
      isRecord: afstand > oudRecord && !eerste, eerste, opdrachten, opdrachtMunten: bonus.reduce((a, b) => a + b, 0), ontgrendeld, totaalMunten: s.munten };
  },
};
if (typeof addEventListener === 'function' && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) meta.save(); });
}
