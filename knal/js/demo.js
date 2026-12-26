// demo.js — de uitleg bij een nieuw figuur: geen filmpje, maar het spel zelf dat zich even voordoet. Een eigen simulatie met een bot aan de knoppen; game.js tekent hem gewoon in de echte wereld.
// Hier staat alleen wat de bot doet en wat de hand laat zien. Puur: geen three, geen DOM.
import { createSim } from './physics.js';
import { derive, GATES, UPGRADES, HELPERS } from './balance.js';

const MODE = { raketslak: 'slak', kanonkrab: 'kanon', geldkar: 'kar', bij: 'bij', hemelpijl: 'pijl', spin: 'spin', onweer: 'onweer', egel: 'egel', worm: 'worm', kikker: 'kikker', vuurvogel: 'vogel', walvis: 'walvis' };
export const DEMOS = new Set([...Object.keys(MODE), 'helm']);
const ZAAD = { geldkar: 1 };                              // beginworp waarbij hij er mooi op landt; lukt het toch niet, dan pakt hij vanzelf de volgende
const INZOOM = { raketslak: 1.45, kanonkrab: 1.45, hemelpijl: 1.8, kikker: 1.25, bij: 1.35, egel: 1.2, walvis: 1.2 };
const LANG = { geldkar: 560, worm: 500, vuurvogel: 500, bij: 330, walvis: 330, egel: 400, onweer: 380 };

/** een verse vlucht op vaart, met het figuur vlak voor hem op de weg */
export function demoSim(k, zaad) {
  const up = {}, hl = {}; for (const u of UPGRADES) up[u.id] = 2; for (const h of HELPERS) hl[h.id] = 2;
  const S = createSim({ stats: derive(up, hl), seed: zaad, gates: GATES.map(() => ({ open: false, gang: null })), portier: { n: 0, hp: 1 }, eggChance: 0, ronde: 9 }), s = S.s; for (const g of S.gates) g.x += 1e5;
  const zoek = () => { for (const e of S.ents) if (e.type === 'hulp' || (e.type === 'blub' && e.kind !== 'gewoon') || (e.fly && e.x < s.x + 400)) e.alive = false; };
  S.launch(1, 0.7, 'crit'); for (let i = 0; i < 900 && !(s.portierDone && s.x > 60 && s.mode === 'vlieg'); i++) { S.step(); S.events.length = 0; } s.portierDone = true; zoek(); for (let i = 0; i < 90; i++) { S.step(); S.events.length = 0; } zoek();
  s.ended = false; s.mode = 'vlieg'; s.y = s.py = k === 'walvis' ? 15 : 7; s.vy = -2; s.vx = 42; s.hold = 0; s.dive = 0; s.dives = Math.max(1, s.dives); s.apex = s.y; s.stickT = 0; s.vrij = null; s.af = -999;
  S.addTest(k === 'helm' ? 'blub' : 'hulp', k, s.x + (k === 'helm' ? 36 : k === 'walvis' ? 34 : 22), ['walvis', 'vuurvogel', 'spin'].includes(k) ? 0.5 : 0); return S;
}
/** D = één voorstelling: stap() per 1/60 s; doet mee: tik(), druk(aan), zet(sim) om opnieuw te beginnen */
export function maakDemo(k, { zet, tik, druk, verder }) {
  let S, s, F, zaad = ZAAD[k] || 1; const M = MODE[k], D = { k, zoom: 1, hand: { in: false, txt: '', kl: '' }, vast: 0 };
  const begin = () => { S = demoSim(k, zaad); s = S.s; F = { n: 0, rit: 0, in: 0, na: 0, uitN: 0 }; D.vast = 0; D.zoom = 1; D.nieuw = 1; zet(S); };
  D.stap = () => {
    if (D.vast > 0) { D.vast--; return; }      // even stil op het moment dat telt
    if (F.wacht) { F.wacht = 0; tik(); verder(); return; }
    F.n++; s.af = -999; s.wolkT = 0; s.laag = 0; let txt = '', kl = '', inn = false; const rijdt = M && s.mode === M;
    const nu = (t, v = 0) => { F.wacht = 1; F.in = 10; F.tik = (F.tik | 0) + 1; F.txt = t; D.vast = v; }, wissel = (wil, min) => { F.wis = (F.wis || 0) + 1; if (F.h === undefined || (wil !== F.h && F.wis > min)) { F.wis = 0; F.h = wil; const n = wil ? 'a' : 'b'; if (!F[n]) { F[n] = 1; D.vast = 34; } } druk(F.h); };
    if (M && F.rit) for (const e of S.ents) if (e.type === 'hulp') e.alive = false;
    if (k === 'helm') { const e = S.ents.find((q) => q.alive && q.kind === 'helm'); if (e && !F.tik) { const val = Math.max(0, s.y - 1.6) / 78; if (e.x - s.x <= (s.vx * 1.6 + (e.vx || 0)) * val + 1.2) nu('TAP!', 48); else txt = 'WAIT…'; } if (F.tik) F.na++; }
    else if (rijdt) { F.rit++; const q = S.kans();
      if (M === 'slak' || M === 'kanon' || M === 'spin') { if (!F.tik && F.rit > (M === 'slak' ? 34 : M === 'kanon' ? 50 : 30) && q > 0.96) nu('TAP!', 50); else if (!F.tik) txt = 'WAIT…'; }
      else if (M === 'pijl') { if (!F.in && s.knal < 3 && s.sinds > 0.3 && q >= 0.99) nu('TAP!', F.tik ? 22 : 50); else if (!F.in && s.knal < 3) txt = 'WAIT…'; }
      else if (M === 'kikker') { if (!F.in && q > 0 && !s.sOk && !s.sFout && s.hurk > 0) nu('TAP!', F.tik ? 14 : 50); else if (!F.in) txt = 'WAIT…'; }
      else if (M === 'walvis' || M === 'bij') { if (F.rit > 14) { F.vol = 1; if (F.rit % 7 === 0) { nu('TAP FAST!'); F.in = 4; } } }
      else if (M === 'onweer') { if (F.rit > 20 && s.lading >= 1 && F.rit - (F.l || -99) > 38) { F.l = F.rit; nu('TAP!', F.tik ? 0 : 40); } }
      else if (M === 'egel') { if (F.rit > 40 && s.y <= 0 && F.rit - (F.l || -99) > 64) { F.l = F.rit; nu('TAP!', F.tik ? 0 : 40); } }
      else if (M === 'worm') { let e = null; for (const z of S.ents) if (z.rit && z.alive && z.x > s.x + 2 && (!e || z.x < e.x)) e = z; wissel(F.rit < 20 || (!!e && e.y - 1 < s.y + s.vy * 0.13), 14); }
      else if (M === 'vogel') { if (s.vf === 2) wissel(F.h ? s.y < 24 : s.y + s.vy * 0.1 < 8, 0); }
      else if (M === 'kar' && s.mijn && s.mijn.fase) { const m = s.mijn, z = m.st.find((p) => !p.pak && p.b > m.u); if (z && !m.los && z.a - m.u < m.v * 0.05 && m.u < z.b) nu('TAP!', F.tik ? 0 : 46); else if (z && z.dub && m.los && m.sprong === 1 && m.vy < 3) { nu('TAP AGAIN!', F.dub ? 0 : 46); F.dub = 1; } }
    } else if (F.rit) { F.na++; druk(false); }
    if (F.in > 0) { F.in--; txt = F.txt; kl = 'nu'; inn = true; } if (rijdt && F.vol) { txt = 'TAP FAST!'; kl = 'nu'; }
    if (rijdt && F.h !== undefined) { inn = F.h; txt = F.h ? 'HOLD' : 'LET GO'; kl = F.h ? 'nu' : 'los'; } D.hand = { in: inn, txt, kl };
    D.zoom += ((rijdt && INZOOM[k] || 1) - D.zoom) * 0.12; if (!F.wacht) verder();
    if (M && !F.rit && F.n > 110) { zaad++; begin(); } else if (F.na > 80 || F.n > (LANG[k] || 440) || s.ended) begin();
  };
  D.begin = begin; D.proef = () => [F.rit, F.tik | 0, zaad, F.n]; return D;
}
