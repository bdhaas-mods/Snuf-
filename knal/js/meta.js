// meta.js — voortgang van SNUF KNALT!: opslag, winkel, poppetjes, opdrachten, eieren. Geen three, geen DOM.
//
// ===================================== API (voor GAME) =====================================
//   meta.state          { munten, upgrades{id:0..10}, hulp{id:0..4}, figuur, figuren{snuf,pip}, eieren, gratisEiOp,
//                         kaarten{reservevuur,neusraket,voltreffer}, gekozen{…:bool}, kortingen, record, rondes,
//                         totaal{blubs,…}, poorten[hp over, null = nog heel, 0 = gat], portier{n,hp|null}, missies[3], gezien{}, geluid{} }
//   meta.stats()        → derive(...) uit balance.js (launchSpeed, bounceVy, maxDives, …)
//   meta.startRun()     → { ...stats, kaarten:{reservevuur,neusraket,voltreffer} }  verbruikt de aangetikte kaarten; aanroepen bij LOSLATEN
//   meta.endRun(result) → overzicht dat je zo aan ui.show('uitslag', overzicht) geeft.
//        result: { afstand, blubs, voltreffer, combo, hulpjes, raakduiken, munten, duiken?, hoogte?, eieren?,
//                  poorten?: [hp over per poort], portier?: {n,hp} }   (ontbrekende velden = 0 / ongewijzigd)
//   meta.poortHp(i) / setPoortHp(i,hp)        blijvende schade aan de Knoestwallen (0 = gat)
//   meta.portier() / setPortier(n,hp)         huidige portier {n, i:0..2, hp, max, naam}
//   meta.save()         bewaren (gaat vanzelf bij kopen, endRun, eieren en als de app naar de achtergrond gaat)
//   meta.buy(id) / price(id) / canBuy(id)     upgrade- en hulpje-ids door elkaar
//   meta.missions()     → [{ id, tekst, stand, doel, prijs }]
//   meta.openEgg()      → 3 kaartjes [{soort,naam,tekst,aantal}] (al bijgeschreven) of null
//   meta.eggWait()      → ms tot het gratis ei (0 = klaar)
//   meta.reset()        alles wissen
import * as B from './balance.js';

const KEY = 'knal_save1', EI_MS = 3 * 3600e3;
const int = (v, a, b, d = a) => (typeof v === 'number' && isFinite(v)) ? Math.max(a, Math.min(b, Math.floor(v))) : d;
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const KAARTEN = ['reservevuur', 'neusraket', 'voltreffer'];
const TELLERS = ['blubs', 'voltreffer', 'hulpjes', 'raakduiken', 'duiken', 'afstand'];
export const KAART_INFO = {
  reservevuur: { naam: 'Reservevuur', tekst: 'Eén keer opnieuw vonken als je stilvalt.' },
  neusraket: { naam: 'Dashraket', tekst: 'Twee dashes extra in één ronde.' },
  voltreffer: { naam: 'Voltreffer-kaart', tekst: 'Je volgende knal is altijd raak.' },
};

// maakt van WAT dan ook (kapotte opslag, oude versie, null) een geldige stand
export function clean(raw) {
  const r = obj(raw), now = Date.now(), s = {};
  s.v = 2;       // v2: alle bedragen twee keer zo groot, dus ook wat je al gespaard had
  s.munten = int(r.munten, 0, 9e9) * (r.v === 1 ? 2 : 1);
  s.upgrades = {}; for (const u of B.UPGRADES) s.upgrades[u.id] = int(obj(r.upgrades)[u.id], 0, u.max);
  s.hulp = {}; for (const h of B.HELPERS) s.hulp[h.id] = int(obj(r.hulp)[h.id], h.start, B.HELPER_MAX);
  s.figuren = { snuf: true, pip: obj(r.figuren).pip === true };
  s.figuur = s.figuren[r.figuur] === true ? r.figuur : 'snuf';
  s.eieren = int(r.eieren, 0, 99, 0);
  s.gratisEiOp = int(r.gratisEiOp, 0, now + EI_MS, 0);       // klok teruggezet? nooit langer dan 3 uur wachten
  s.kaarten = {}; s.gekozen = {};
  for (const k of KAARTEN) { s.kaarten[k] = int(obj(r.kaarten)[k], 0, 99); s.gekozen[k] = s.kaarten[k] > 0 && obj(r.gekozen)[k] === true; }
  s.kortingen = int(r.kortingen, 0, 9);
  s.record = int(r.record, 0, 1e7); s.rondes = int(r.rondes, 0, 1e7);
  s.totaal = {}; for (const t of TELLERS) s.totaal[t] = int(obj(r.totaal)[t], 0, 9e9);
  const p = Array.isArray(r.poorten) ? r.poorten : [];
  s.poorten = B.GATES.map((g, i) => (typeof p[i] === 'number' && isFinite(p[i])) ? Math.max(0, Math.min(g.hp, p[i])) : null);
  vrij(s);
  const po = obj(r.portier); s.portier = { n: int(po.n, 0, 999), hp: null };
  if (typeof po.hp === 'number' && po.hp > 0) s.portier.hp = Math.min(po.hp, B.portierHp(s.portier.n));
  s.missies = [];
  for (const m of Array.isArray(r.missies) ? r.missies : []) {
    const d = B.MISSIONS.find((x) => x.id === obj(m).id); if (!d || s.missies.length >= 3 || s.missies.some((x) => x.id === d.id)) continue;
    s.missies.push({ id: d.id, stand: int(m.stand, 0, 9e9) });
  }
  s.trap = {}; for (const m of B.MISSIONS) s.trap[m.id] = int(obj(r.trap)[m.id], 0, 200);
  s.rij = int(r.rij, 0, 1e6);
  s.gezien = {}; for (const k in obj(r.gezien)) if (r.gezien[k] === true && k.length < 24) s.gezien[k] = true;
  const g = obj(r.geluid); s.geluid = { effect: g.effect !== false, muziek: g.muziek !== false };
  vulMissies(s);
  return s;
}
// wie een poort doorbreekt, krijgt het hulpje dat erbij hoort cadeau
function vrij(s) { for (const h of B.HELPERS) if (h.na && s.poorten[h.na - 1] === 0 && !s.hulp[h.id]) s.hulp[h.id] = 1; }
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
  return { doel: over ? rond(d.doelen[i] * k) : d.doelen[i], prijs: over ? rond(d.prijs[i] * Math.pow(1.5, over)) : d.prijs[i] };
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
  price(id) { const p = meta.fullPrice(id); return p === null ? null : meta.state.kortingen > 0 ? Math.max(5, Math.round(p * 0.7 / 5) * 5) : p; },
  // sommige hulpjes komen pas in de winkel na een doorbraak
  // geeft '' als het open is, anders wat je nog moet doen ('Poort 1' of '1600 m')
  dicht(id) { const h = B.HELPERS.find((x) => x.id === id) || B.UPGRADES.find((x) => x.id === id); if (!h || meta.level(id) > 0) return ''; if (h.na) { const p = meta.state.poorten[h.na - 1]; return p === null || p > 0 ? 'Poort ' + h.na : ''; } return h.op > meta.state.record ? h.op + ' m' : ''; },
  /** het eerstvolgende figuur dat je met afstand vrijspeelt */
  volgende() { return B.HELPERS.filter((h) => h.op > meta.state.record && !(meta.state.hulp[h.id] > 0)).sort((a, b) => a.op - b.op)[0] || null; },
  /** net gekocht en nog nooit ontmoet: die komt als eerste langs */
  onbekend() { const h = B.HELPERS.find((x) => x.id !== 'gulle' && x.id !== 'boembes' && meta.state.hulp[x.id] > 0 && !meta.state.gezien['k_' + x.id]); return h ? h.id : ''; },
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

  // ---------- opdrachten ----------
  missions() {
    return meta.state.missies.map((m) => { const d = B.MISSIONS.find((x) => x.id === m.id), t = trap(d, meta.state.trap[m.id]); return { id: m.id, tekst: d.tekst(t.doel), stand: Math.min(m.stand, t.doel), ...t, eenRonde: !!d.eenRonde }; });
  },

  // ---------- poorten en portier ----------
  poortHp(i) { const h = meta.state.poorten[i], g = B.GATES[i]; return g ? (h === null || h === undefined ? g.hp : h) : 0; },
  setPoortHp(i, hp) { if (B.GATES[i] && isFinite(hp)) { meta.state.poorten[i] = Math.max(0, Math.min(B.GATES[i].hp, hp)); vrij(meta.state); } },
  portier() { const p = meta.state.portier, max = B.portierHp(p.n); return { n: p.n, i: p.n % 3, max, hp: p.hp ?? max, naam: B.PORTIERS[p.n % 3].naam }; },
  setPortier(n, hp) { const s = meta.state; s.portier.n = int(n, 0, 999); s.portier.hp = (typeof hp === 'number' && hp > 0) ? hp : null; },

  // ---------- eieren ----------
  eggWait() { return Math.max(0, meta.state.gratisEiOp - Date.now()); },
  eggs() { return meta.state.eieren + (meta.eggWait() === 0 ? 1 : 0); },
  openEgg(rnd = Math.random) {
    const s = meta.state;
    if (s.eieren > 0) s.eieren--; else if (meta.eggWait() === 0) s.gratisEiOp = Date.now() + EI_MS; else return null;
    const basis = 40 + Math.min(900, s.record * 0.12), stof = () => Math.round(basis * (0.8 + rnd() * 0.8) / 5) * 10;
    const uit = [{ soort: 'sterrenstof', naam: 'Sterrenstof', aantal: stof(), tekst: 'Voor in de winkel.' }];
    const bak = [...KAARTEN, 'korting', 'sterrenstof'];
    while (uit.length < 3) {
      const k = bak.splice(Math.floor(rnd() * bak.length), 1)[0];
      if (k === 'sterrenstof') uit.push({ soort: k, naam: 'Sterrenstof', aantal: stof(), tekst: 'Nog een handje extra.' });
      else if (k === 'korting') { if (s.kortingen < 9) uit.push({ soort: k, naam: 'Korting', aantal: 1, tekst: '30% korting op je volgende aankoop.' }); }
      else uit.push({ soort: k, aantal: 1, ...KAART_INFO[k] });
    }
    for (const u of uit) { if (u.soort === 'sterrenstof') s.munten += u.aantal; else if (u.soort === 'korting') s.kortingen++; else s.kaarten[u.soort]++; }
    meta.save(); return uit;
  },

  // ---------- einde ronde ----------
  endRun(result) {
    const s = meta.state, r = { ...obj(result) }, n = (k) => int(r[k], 0, 1e9), afstand = n('afstand');
    const oudRecord = s.record, eerste = s.rondes === 0;
    s.rondes++;
    // na je tweede vlucht kun je altijd je eerste figuur kopen
    const start = s.rondes === 2 && !s.hulp.raketslak ? Math.max(0, B.helperPrice('raketslak', 0) - s.munten - n('munten')) : 0; r.munten = n('munten') + start; s.munten += n('munten'); s.eieren = Math.min(99, s.eieren + (n('eieren') || (r.ei ? 1 : 0)));
    const extra = B.bonus({ blubs: n('blubs'), combo: n('combo'), voltreffer: n('voltreffer'), munten: n('munten') }, s.poorten.filter((h) => h === 0).length, B.derive(s.upgrades, s.hulp).bonusDeel), bonusMunten = Object.values(extra).reduce((a, b) => a + b.geld, 0); s.munten += bonusMunten;
    for (const t of TELLERS) s.totaal[t] += n(t);
    if (Array.isArray(r.poorten)) r.poorten.forEach((h, i) => typeof h === 'number' && meta.setPoortHp(i, h));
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
