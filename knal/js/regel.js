// regel.js — de draaiknoppen van het admin-menu. Puur (geen three, geen DOM). STD = zoals het spel hoort te zijn; alleen wat afwijkt wordt op deze telefoon bewaard.
const KEY = 'knal_regel';
export const STD = {
  tempo: 1, launch: 1, top: 1, stuiter: 1, verlies: 1, zoom: 1, knal: 1,
  hulp: 1, band: 1, lont: 2.1, worm: 1,
  volk: 1, vliegers: 1, lucht: 1, helm: 1,
  zwamV: 1, zwamT: 1, kaats: 1, muur: 1,
  geld: 1, prijs: 1,
  begin: 0, god: 0, alleen: '', uit: '',
};
export const REGEL = { ...STD };
export function zetRegel(k, v) { if (!(k in STD) || typeof v !== typeof STD[k] || (typeof v === 'number' && !isFinite(v))) return false; REGEL[k] = v; return true; }
export const anders = () => { const u = {}; for (const k in STD) if (REGEL[k] !== STD[k]) u[k] = REGEL[k]; return u; };
export function bewaarRegel() { try { localStorage.setItem(KEY, JSON.stringify(anders())); } catch (e) {} }
export function wisRegel() { Object.assign(REGEL, STD); bewaarRegel(); }
export const isUit = (id) => REGEL.uit !== '' && REGEL.uit.split(',').includes(id);
try { if (typeof document !== 'undefined') { const r = JSON.parse(localStorage.getItem(KEY)) || {}; for (const k in r) zetRegel(k, r[k]); } } catch (e) {}
