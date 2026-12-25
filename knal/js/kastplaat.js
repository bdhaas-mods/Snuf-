// kastplaat.js — plaatjes voor de kledingkast en de eieren: dezelfde tekening als stijl 5, stilstaand op een canvas.
import { Pen } from './p2.js';
import { heldDelen, LEDEN } from './p2_held.js';
import { stuk, outfit } from './kleding.js';
const VAK = { hoed: [-0.92, 1.02, 0.98, 2.36], sjaal: [-0.42, 0.10, 0.52, 1.02], trui: [-0.56, 0.14, 0.46, 1.10], hand: [0.02, 0.22, 0.60, 0.72], schoen: [-0.46, -0.06, 0.28, 0.42] }, BIJ = { hoed: ['cap'], sjaal: ['tail', 'sjaal'], trui: ['torso'], hand: ['gloveR'], schoen: ['shoeL'] };
const _k = new Map(), doek = (vak, w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), s = Math.min(w / (vak[2] - vak[0]), h / (vak[3] - vak[1])); x.setTransform(s, 0, 0, -s, w / 2 - s * (vak[0] + vak[2]) / 2, h / 2 + s * (vak[1] + vak[3]) / 2); f(new Pen(x, false)); return c; };
const url = (sleutel, f) => { if (!_k.has(sleutel)) { if (_k.size > 160) _k.delete(_k.keys().next().value); _k.set(sleutel, f().toDataURL('image/png')); } return _k.get(sleutel); };
/** één kledingstuk (id leeg = het eigen stuk van deze held) */
export function stukPlaat(id, slot, wie = 'snuf', verf = null, px = 200) {
  const s = slot || stuk(id).slot, o = id ? outfit({ [s]: { id, verf } }) : outfit(null);
  return url([id, s, id && s !== 'hoed' ? '' : wie, verf, px].join('|'), () => { const D = heldDelen(wie, o); return doek(VAK[s], px, px, (P) => {
    if (s === 'sjaal') { for (const [b, f] of D) if (b === 'tail') f(P); const hd = D.find(([b]) => b === 'head'); const x = P.c; x.save(); x.beginPath(); x.rect(-1, 0, 2, 0.965); x.clip(); hd[1](P); x.restore(); return; }      // de sjaal zit om de hals: laat alleen dat stuk zien
    for (const [b, f] of D) if (BIJ[s].includes(b)) f(P); }); });
}
/** de hele held met zijn kleren aan */
export function heldPlaat(wie, aan, px = 460) {
  const o = outfit(aan); return url('h|' + wie + '|' + o.sleutel + '|' + px, () => { const D = heldDelen(wie, o), L = LEDEN('h_' + wie, o), P0 = { torso: 1 }; return doek([-0.98, -0.06, 1.02, 2.36], Math.round(px * 0.83), px, (P) => {
    const lid = (l) => { const [, x, y, , X, Y, k, d] = l, b = l[3][0] === 'g' ? 0.10 : 0; P.lijn([[x, y], [(x + X) / 2 - b * (X < x ? 1 : -1), (y + Y) / 2], [X, Y]], d, k, { ink: 0.035 }); };
    for (const l of L) if (!l[8]) lid(l); for (const [b, f] of D) { if (b === 'gloveL') for (const l of L) if (l[8]) lid(l); f(P); } }); });
}
