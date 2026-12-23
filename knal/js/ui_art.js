// ui_art.js — eigen getekende plaatjes (inline SVG) voor de menu's: poppetjes, logo, hoedknop, bladeren en de houten lijsten om knoppen en kaarten.
// Alles gaat door dezelfde 'hand' als de symbolen (ui_iconen.js): lijn, schaduw en glans horen bij elkaar.
import { icoon, ei, eiHelft, zwam, hand, metHand, m, v, s, l, ov, stip, tf, hd, schrijf, mengK, donker, hoedD, nagel, kijk } from './ui_iconen.js';
export { icoon, ei, eiHelft, zwam, hand };
export const INK = '#1d1240';
const LIJN = '#170f1f';
let uid = 0;
const S = (vb, inner, cls = '') => `<svg class="art ${cls}" viewBox="${vb}" aria-hidden="true"><g stroke="${LIJN}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" fill="none">${inner.replace(/§/g, 'a' + (++uid))}</g></svg>`;
const REGEN = ['#e8404a', '#f08a2c', '#f7cd45', '#57bb62', '#3f95e0', '#9460d8'];
const HAND = { a: 1.3, s: 1.4, f: 0.5 };

// ---------- poppetjes ----------
const oog = (x, y, r, iris, dx = 2) => `${m(ov(x, y, r, r * 1.12), '#fdf8ea', { h: 0, q: 3, z: 0.22, w: 4 })}${v(ov(x + dx, y + 1.5, r * 0.6, r * 0.68), iris)}${v(ov(x + dx, y + 2, r * 0.34, r * 0.42), LIJN)}${v(ov(x + dx - r * 0.24, y - r * 0.3, r * 0.2), '#fff')}${s(`M${x - r * 1.1} ${y - r * 0.4}C${x - r * 0.7} ${y - r * 1.3} ${x + r * 0.7} ${y - r * 1.3} ${x + r * 1.1} ${y - r * 0.3}`, LIJN, 6)}`;
const want = (x, y, r, sp, k) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${sp} 1)">${m('M-13 5C-21 -4 -20 -22 -8 -27C0 -31 12 -29 16 -20C20 -10 17 0 11 6Z', k, { q: 6, h: 3 })}${m('M9 -8C15 -16 23 -16 24 -10C25 -4 18 3 9 5Z', k, { q: 3, h: 0 })}${m('M-15 2C-6 5 5 5 14 2C17 6 17 11 14 15C5 18 -6 18 -15 15C-18 11 -18 6 -15 2Z', '#f8edd2', { q: 4, h: 0 })}</g>`;
export function figuur(o = {}) {
  const c = { kap: '#e2332f', stip: '#fdf1d6', trui: '#1c9a84', neus: 1, l: '#4aa84a', r: '#3b86dd', sjaal: ['#f5bd37', '#f5bd37', '#f5bd37', '#7a4a9e', '#f5bd37', '#f5bd37'], stemming: 'blij', antenne: true, hl: '#f08a2c', hr: '#ec62a0', bl: '#3578dd', br: '#f5bd37', ...o };
  const st = c.stemming, juich = st === 'juich', moe = st === 'moe', n = 22 * c.neus, huid = '#f6cfa0';
  // armen: schouder → elleboog → pols, met de want eraan
  const armL = juich ? 'M60 186C44 176 32 158 27 138' : moe ? 'M58 188C46 198 42 208 41 218' : 'M58 188C40 190 34 204 46 214', armR = juich ? 'M140 186C156 176 168 160 174 136' : moe ? 'M142 188C154 198 158 208 159 218' : 'M142 188C158 188 170 178 176 164';
  const wL = juich ? [25, 132, -14, -1] : moe ? [41, 226, 176, 1] : [54, 217, 118, -1], wR = juich ? [176, 130, 12, 1] : moe ? [159, 226, 184, -1] : [179, 158, 20, 1];
  const baan = (x0, stap, br, top, bot, scheef) => c.sjaal.map((k, i) => v(`M${x0 + i * stap} ${top}H${x0 + i * stap + br}L${x0 + i * stap + br + scheef} ${bot}H${x0 + i * stap + scheef}Z`, k)).join('');
  return metHand({ ...HAND, sh: moe ? -0.03 : 0.025 }, () => S('0 -8 200 258', `
  ${m('M62 212C61 220 61 226 60 231C48 233 38 238 37 246C54 250 78 250 94 247C96 236 96 224 94 212Z', c.bl, { q: 7, h: 0, b: v('M30 241H100V256H30Z', mengK(c.bl, '#0c0820', 0.55)) })}${m('M106 212C104 224 104 236 106 247C122 250 146 250 163 246C162 238 152 233 140 231C139 226 139 220 138 212Z', c.br, { q: 7, h: 0, b: v('M100 241H170V256H100Z', mengK(c.br, '#3a1408', 0.5)) })}
  ${l(armL, c.trui, 17)}
  ${m('M66 166C44 184 38 208 54 222C78 231 122 231 146 222C162 208 156 184 134 166Z', c.trui, { q: 13, h: 0, b: s('M72 226C74 216 72 208 66 202M128 226C126 218 128 210 134 204', donker(c.trui), 4) })}
  ${m('M58 214C84 222 116 222 142 214L143 224C116 232 84 232 57 224Z', '#7a4526', { q: 4, h: 0, w: 4 })}${m('M91 215C97 213 103 213 109 215C111 220 111 226 109 231C103 233 97 233 91 231C89 226 89 220 91 215Z', '#f0b136', { q: 3, h: 2, w: 4 })}
  ${l(armR, c.trui, 17)}${want(...wL, c.hl)}${want(...wR, c.hr)}
  ${m('M64 88C62 108 50 118 51 138C52 164 74 174 101 174C128 174 149 163 149 138C150 118 137 108 136 88Z', huid, { q: 10, h: 0, z: 0.4 })}
  ${m('M112 168C120 164 130 163 137 166C138 180 146 194 150 210C142 210 134 213 125 218C123 200 118 184 112 168Z', '#fff', { q: 5, h: 0, b: `<g transform="translate(110 160) rotate(80)">${baan(0, 10, 11, -46, 14, 0)}</g>` })}
  ${m('M48 162C66 175 132 176 152 161C157 167 157 176 153 183C130 197 70 198 47 184C43 176 43 168 48 162Z', '#fff', { q: 7, h: 0, b: baan(34, 21, 22, 146, 200, 9) + s('M60 177C82 187 118 187 140 176', LIJN, 3) })}
  ${moe ? `${s('M66 118C73 125 83 125 90 118M110 118C117 125 127 125 134 118', LIJN, 7)}` : oog(77, 116, 14.5, c.l, 3) + oog(122, 115, 14.5, c.r, 1)}
  ${m(juich ? 'M72 144C86 152 116 152 130 143C130 162 117 171 102 171C86 171 74 163 72 144Z' : 'M72 147C86 154 116 154 131 145C129 160 117 168 102 168C88 168 76 161 72 147Z', '#6d1430', { q: 0, h: 0, w: 4, b: v('M66 142C84 151 118 151 136 140L134 150C116 158 86 158 70 152Z', '#fffaf0') + v('M84 175C88 161 112 159 120 173Z', '#e0586a') }).repeat(moe ? 0 : 1)}${moe ? s('M84 161C93 154 108 154 118 160', LIJN, 6) : ''}
  ${m(tf('M81 135C80 124 89 118 100 119C112 118 121 125 121 136C120 147 111 152 99 151C88 151 81 145 81 135Z', { s: 0.35 + 0.65 * c.neus, cx: 100, cy: 135 }), '#ee9a74', { q: 6, h: 3.4, w: 4.6, g: 0.9 })}${stip([[100 - n * 0.3, 139, 2], [104, 142, 2.2], [100 + n * 0.4, 136, 1.8]], '#b9573a')}
  <g transform="translate(0 -10)">${c.antenne ? `${l('M110 27C122 24 119 17 112 16C105 13 110 6 117 9', '#7fae4a', 3.2)}${m(ov(121, 10, 7.5), '#f7cd45', { q: 3, h: 0, w: 4 })}` : l('M92 28C86 16 88 8 97 5M103 26C103 14 108 8 116 10', '#8a5a2c', 3)}
  ${m('M38 88C62 80 138 80 164 86C160 95 150 100 140 98C130 104 120 97 110 101C100 106 90 98 80 101C70 105 62 97 54 99C47 99 41 95 38 88Z', '#fbe5c4', { q: 4, h: 0, w: 4, b: s('M66 88L64 104M88 86V106M112 86L113 106M136 87L138 102', '#c99b68', 3) })}
  ${m('M10 86C3 48 44 21 98 20C152 18 200 46 191 88C189 101 172 92 152 93C132 95 118 89 98 91C78 93 62 98 44 95C28 93 13 100 10 86Z', c.kap, { q: 14, h: 6, w: 6, g: 0.85, b: stip([[56, 52, 16, 12, -26], [106, 37, 18, 10, 4], [154, 56, 13, 13, 26], [84, 71, 8, 6], [124, 72, 10, 6], [24, 74, 8, 9], [177, 77, 8, 8]], c.stip) })}</g>
  ${s(moe ? 'M62 111C72 106 82 103 92 103M138 111C128 106 118 103 108 103' : juich ? 'M58 100C66 89 80 87 92 92M142 99C134 88 120 86 108 91' : 'M60 101C67 93 80 91 92 95M141 99C133 90 119 89 107 94', '#5b2a1e', 7)}
  ${moe ? m('M154 108C160 118 160 126 154 128C146 128 146 118 154 108Z', '#7fdcff', { q: 2, h: 0, w: 3.6 }) : ''}`));
}
export const snuf = (stemming = 'blij') => figuur({ stemming });
export const pip = (stemming = 'blij') => figuur({ stemming, kap: '#f5a52b', trui: '#e0652c', neus: 0.64, l: '#8a5a2c', r: '#8a5a2c', sjaal: ['#2f73c8', '#8cc6f2', '#2f73c8', '#8cc6f2', '#2f73c8', '#8cc6f2'], antenne: false, hl: '#57bb62', hr: '#57bb62', bl: '#7a4a9e', br: '#7a4a9e' });
export const kwak = () => metHand({ ...HAND, s: 3 }, () => { const k = '#4a3390', f = (d, o = {}) => m(d, k, { q: 9, h: 0, w: 5, z: 0.45, ...o }); return S('0 0 200 250', `${f('M62 204C40 208 22 222 28 238C48 244 72 244 98 238L92 206Z')}${f('M138 204C160 208 178 222 172 238C152 244 128 244 102 238L108 206Z')}${f('M54 122C24 164 40 230 100 231C160 230 176 164 146 122Z', { b: v('M66 160C60 200 74 226 104 226C132 226 142 196 136 160Z', '#6a50bd') })}${f('M46 150C22 160 12 180 20 198C32 206 44 200 48 186L60 164Z')}${f('M154 150C178 160 188 180 180 198C168 206 156 200 152 186L140 164Z')}${f('M24 102C16 74 34 62 36 48C40 24 76 24 82 48C94 44 106 44 118 48C124 24 160 24 164 48C166 62 184 74 176 102C170 136 30 136 24 102Z', { h: 4, g: 0.4 })}${s('M44 52C52 40 66 42 72 54M128 54C134 42 148 40 156 52', '#f7cd45', 7)}${s('M48 100C76 122 126 120 152 98', '#f7cd45', 7)}${s('M88 86L90 90M110 86L112 90', '#2a1a5e', 6)}`, 'sil'); });

export function blub(k = 'groen', extra = '') {
  const a = { groen: '#4fc97c', roze: '#ee70b0', blauw: '#4ba9ea', goud: '#f5c23c', paars: '#9a6fe0', plak: '#b4cc3e' }[k] || '#4fc97c';
  return metHand({ a: 0.9, s: 2 }, () => S('0 0 100 100', `${l('M46 26C44 18 46 12 51 9', a, 2.6)}${l('M57 26C60 20 64 18 69 18', a, 2.6)}${m(ov(51, 8, 5), '#f7cd45', { h: 0, q: 2, w: 3 })}${m(ov(70, 17, 4.6), '#ee70b0', { h: 0, q: 2, w: 3 })}${m('M10 78C4 46 20 22 49 22C78 22 95 46 90 77C88 92 76 82 67 90C58 97 50 85 42 91C31 99 13 92 10 78Z', a, { q: 10, h: 4, g: 0.9 })}${kijk(36, 50, 11, 1)}${kijk(63, 49, 11, -1)}${s('M37 67C44 75 56 75 63 66', LIJN, 4)}${extra}`));
}

// ---------- logo: eigen getekende letters ----------
const LETTER = {
  S: 'M71 7C55 -6 14 -6 7 22C1 47 20 55 39 60C49 63 48 73 37 73C27 74 17 70 7 63L-2 91C16 107 63 110 77 83C87 58 67 46 47 40C36 36 38 27 47 27C55 27 60 30 66 35Z',
  N: 'M1 5L31 -1L55 47L53 3L85 -3C82 30 84 66 88 100L57 106L32 58L34 103L1 106C5 70 4 38 1 5Z',
  U: 'M-1 3L31 -1C31 20 29 42 32 60C34 77 49 76 50 60C52 42 50 20 49 -1L82 -4C80 22 83 46 80 69C74 112 8 113 3 71C0 48 3 24 -1 3Z',
  F: 'M1 5C26 4 50 -1 74 -7L78 23C64 25 48 27 33 28L34 42L64 38L66 65L35 68L38 104L3 108C6 72 5 38 1 5Z',
  K: 'M1 5L34 -1L33 37L57 -6L95 -1L62 44L98 97L61 108L35 67L38 105L3 109C6 72 5 38 1 5Z',
  A: 'M31 1L68 -4C75 32 86 66 99 100L64 107L59 89L37 91L33 110L-3 105C10 68 21 34 31 1ZM50 33L42 65L57 64Z',
  L: 'M0 2L35 -4C35 24 33 48 36 74L77 67L81 98C54 104 28 105 4 108C7 70 5 36 0 2Z',
  T: 'M-3 8C28 6 58 0 87 -8L92 23L61 28C61 54 62 78 66 103L31 108C33 82 32 58 30 33L0 37Z',
  '!': 'M2 1L42 -5C43 22 38 46 33 68L13 71C8 48 3 24 2 1ZM11 81C19 78 28 77 36 78C39 86 40 94 38 102C30 106 21 107 13 105C10 97 9 89 11 81Z',
};
const letter = (t, x, y, r, q, k, o = {}) => { const d = LETTER[t], D = metHand({ a: 1.1, s: x * 0.013 + 1, f: 0.6 }, () => schrijf(hd(d))); return `<g transform="translate(${x} ${y}) rotate(${r} 40 52) scale(${q})">` + `<path d="${D}" fill="${LIJN}" stroke="${LIJN}" stroke-width="17" transform="translate(3.500 11)"/><path d="${D}" fill="${LIJN}" stroke="${LIJN}" stroke-width="17"/>` + `<path d="${D}" fill="${o.zij}" stroke="${o.zij}" stroke-width="4" transform="translate(2.500 6)"/>` + metHand({ a: 1.1, s: x * 0.013 + 1, f: 0.6 }, () => m(d, k, { q: 9, h: 5.4, g: 0.95, w: 3.4, z: 0.4, b: o.b || '' })) + '</g>'; };
const barstD = (d) => s(d, '#8a3d10', 4.4);
export function logo() {
  const R = '#e6352f', G = '#ffc62e', zr = { zij: '#8e1230' }, zg = { zij: '#c4621a' };
  const straal = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2 + 0.07 * Math.sin(i * 3.1), r = i % 2 ? 0.8 + 0.03 * Math.sin(i * 2.2) : 1.08 + 0.09 * Math.sin(i * 1.7 + 0.5); return `${(272 + Math.cos(a) * 272 * r).toFixed(0)} ${(140 + Math.sin(a) * 176 * r).toFixed(0)}`; }).join('L');
  const kl = (q) => tf(`M${straal}Z`, { s: q, cx: 272, cy: 140 });
  const inh = `<g class="lg-knal">${metHand({ a: 2, s: 2, f: 0.3 }, () => m(kl(1), '#5b2fb4', { q: 0, h: 0, w: 11, b: v(kl([0.88, 0.86]), '#8a4be0') + v(kl([0.66, 0.68]), '#c37df5') }))}</g>
  <g class="lg-1">${letter('S', 68, 0, -9, 1.26, R, { ...zr, b: stip([[20, 22, 8, 10, 20], [54, 56, 8, 7], [24, 92, 9, 7]], '#fff1d8') })}${letter('U', 270, -22, 3, 1.22, R, { ...zr, b: stip([[14, 26, 8, 9], [66, 48, 8, 10, 10], [30, 92, 10, 7]], '#fff1d8') })}${letter('N', 168, -10, -5, 1.26, R, { ...zr, b: stip([[16, 30, 7, 9], [46, 62, 8, 9, 30], [72, 20, 7, 8], [74, 86, 8, 7], [17, 88, 7, 8]], '#fff1d8') })}${letter('F', 370, -14, 9, 1.24, R, { ...zr, b: stip([[18, 18, 8, 7], [56, 10, 8, 6, -10], [20, 84, 8, 9], [52, 52, 6, 6]], '#fff1d8') })}</g>
  <g class="lg-2">${letter('K', 14, 156, -9, 1.22, G, { ...zg, b: barstD('M4 74L14 78L12 88L22 96M86 2L78 12L82 20') })}${letter('A', 216, 146, 1, 1.16, G, { ...zg, b: barstD('M78 104L76 92L84 86L80 76') })}${letter('N', 122, 146, -3, 1.2, G, { ...zg, b: barstD('M56 2L64 14L60 22') })}${letter('L', 322, 144, 2, 1.18, G, { ...zg, b: barstD('M78 70L66 80L70 90L62 100') })}${letter('T', 398, 136, 7, 1.24, G, { ...zg, b: barstD('M88 22L76 14L70 18M34 106L42 94L38 84') })}${letter('!', 510, 130, 13, 1.26, G, { ...zg })}</g>`;
  return `<svg class="logo" viewBox="-16 -56 608 388" role="img" aria-label="Snuf Knalt!"><g fill="none" stroke="${LIJN}" stroke-linecap="round" stroke-linejoin="round">${inh.replace(/§/g, 'lg' + (++uid))}</g></svg>`;
}
// groot woord voor het K.O.-moment, zelfde letters als het logo
export function koWoord() {
  const w = { zij: '#e0203c' }, O = 'M42 -3C12 -4 -3 22 0 55C3 90 20 109 45 107C76 104 88 78 84 47C81 16 68 -2 42 -3ZM43 27C53 28 55 40 55 53C55 66 52 77 44 77C34 77 31 66 30 54C29 40 32 27 43 27Z'; LETTER.O = O; LETTER.punt = 'M2 78C10 75 20 75 29 77C32 86 32 96 30 105C21 108 11 108 2 105C-1 96 -1 87 2 78Z';
  return `<svg class="ko-svg" viewBox="-40 -44 384 206" role="img" aria-label="K.O.!"><g fill="none" stroke="${LIJN}" stroke-linecap="round" stroke-linejoin="round">${(letter('K', -20, -2, -6, 1.2, '#ffd23a', w) + letter('O', 130, -6, 3, 1.2, '#ffd23a', w) + letter('punt', 98, 0, 0, 1, '#ffd23a', w) + letter('punt', 242, -2, 0, 1, '#ffd23a', w) + letter('!', 286, -10, 9, 1.2, '#ffd23a', w)).replace(/§/g, 'ko' + (++uid))}</g></svg>`;
}

// ---------- decor ----------
const blad = (x, y, r, q, k) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${q})">${m('M0 2C22 -30 62 -40 126 -8C104 10 88 26 58 28C32 30 12 20 0 2Z', k, { q: 8, h: 3, g: 0.4, w: 4.4, b: s('M4 2C40 -4 80 -8 116 -8', donker(k), 3) + s('M32 0C40 -8 46 -14 50 -22M60 -4C68 -12 74 -18 80 -24M34 2C42 8 48 14 52 22M62 -4C70 2 76 8 80 16', donker(k), 2) })}</g>`;
export function bladeren(kant) {      // hoekdecor, 260x200, punt linksonder of linksboven
  const a = kant === 'boven' ? [[-14, 30, 4, 1.5], [-10, 6, 40, 1.35], [40, -12, 62, 1.1], [-22, 70, -12, 1.05]] : [[-14, 180, -10, 1.45], [-14, 204, -44, 1.4], [44, 216, -62, 1.05], [-26, 140, 12, 0.95]];
  const k = ['#2c8276', '#3b9f72', '#5d44ad', '#463291'];
  return metHand({ a: 1.2, s: 2, f: 0.7 }, () => `<svg class="blad ${kant}" viewBox="0 0 260 200" aria-hidden="true"><g fill="none" stroke="${LIJN}" stroke-linecap="round" stroke-linejoin="round">${a.map((q, i) => blad(q[0], q[1], q[2], q[3], k[i])).reverse().join('').replace(/§/g, 'bl' + (++uid))}</g></svg>`);
}
// paddenstoelknop: hoed als knop
export const hoed = (k = '#e2332f') => metHand({ a: 1.4, s: 1, f: 0.4 }, () => `<svg class="hoed" viewBox="0 0 260 120" preserveAspectRatio="none" aria-hidden="true"><g stroke="${LIJN}" stroke-linejoin="round" stroke-linecap="round" fill="none"><g transform="translate(3 8)"><path d="${schrijf(hd('M8 86C0 40 58 5 128 5C206 4 262 38 252 87C249 104 226 97 200 99C172 101 160 96 130 98C98 100 86 104 58 101C34 99 11 105 8 86Z'))}" fill="${LIJN}" stroke-width="10"/></g>${m('M8 86C0 40 58 5 128 5C206 4 262 38 252 87C249 104 226 97 200 99C172 101 160 96 130 98C98 100 86 104 58 101C34 99 11 105 8 86Z', k, { q: 13, h: 6, w: 8, g: 0.8, b: stip([[48, 44, 17, 11, -28], [100, 19, 15, 7, -4], [172, 19, 18, 8, 6], [222, 48, 14, 12, 30], [24, 76, 9, 8], [240, 78, 8, 7]], '#fdf1d6') })}</g></svg>`.replace(/§/g, 'hd' + (++uid)));

// ---------- houten lijsten: één tekening per soort, door de browser in negen vlakken om elk vak gespannen ----------
const uri = (w, h, inner) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g fill="none" stroke="${LIJN}" stroke-linejoin="round" stroke-linecap="round">${inner.replace(/§/g, 'q')}</g></svg>`)}")`;
// omtrek van een plank: hoeken elk net anders, randen met een enkele hap eruit
const plankD = (x, y, w, h, r, hap = 1) => { const a = x + w, b = y + h; return `M${x + r} ${y + 1}C${x + w * 0.35} ${y - 1 * hap} ${x + w * 0.6} ${y + 2 * hap} ${a - r * 1.2} ${y}C${a - r * 0.4} ${y} ${a} ${y + r * 0.35} ${a} ${y + r}C${a + hap} ${y + h * 0.4} ${a - 1.5 * hap} ${y + h * 0.65} ${a} ${b - r * 0.8}C${a} ${b - r * 0.3} ${a - r * 0.35} ${b} ${a - r * 0.9} ${b}C${x + w * 0.65} ${b + hap} ${x + w * 0.4} ${b - 1.5 * hap} ${x + r * 1.1} ${b}C${x + r * 0.4} ${b} ${x} ${b - r * 0.4} ${x} ${b - r * 1.1}C${x - hap} ${y + h * 0.6} ${x + 1.5 * hap} ${y + h * 0.4} ${x} ${y + r * 1.1}C${x} ${y + r * 0.4} ${x + r * 0.35} ${y + 1} ${x + r} ${y + 1}Z`; };
const ST = { a: 0, s: 1 };
/** kaart: 120x120, snede 30; het midden blijft open zodat de nerf van de achtergrond doorloopt */
function kaartLijst(k, o = {}) {
  const li = mengK(k, '#ffe6b0', 0.42), do_ = mengK(k, '#2a0f1c', 0.45), D = schrijf(hd(plankD(5, 5, 110, 106, 13)));
  return uri(120, 120, `<path d="${D}" fill="none" stroke="#0d0620" stroke-width="7" transform="translate(1 4.500)" opacity=".7"/><clipPath id="§k"><path d="${D}"/></clipPath><g clip-path="url(#§k)" stroke="none">`
    // afgesleten rand: licht boven en links, donker onder en rechts, met rafels
    + `<path d="M0 0H120V9.500C104 11.500 92 9 80 10.500C66 12 52 9 40 10.500C30 12 20 10 13 13C10.500 20 12.500 30 10.500 40C9 52 11.500 64 10 76C9 88 11 96 9 106L0 120Z" fill="${li}"/><path d="M120 120H0V106C14 102 28 105.500 42 104C58 102 72 106 88 104C97 103 104 104 107 98C109 88 106.500 78 108 66C109.500 52 107 40 108 28C108.500 18 107 12 110 6H120Z" fill="${do_}"/>`
    + `<path d="M28 5L34 14L40 5ZM82 112L87 101L93 112Z" fill="${do_}"/></g>`
    + ([[17.5, 18, 20], [102.5, 17.5, 115], [17, 97.5, 70], [102, 98, 160]].slice(0, o.spijkers ?? 0).map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})" ><path d="${schrijf(hd(ov(0.6, 0.8, 4.4)))}" fill="${do_}" stroke="none"/><path d="${schrijf(hd(ov(0, 0, 3.4)))}" fill="${o.spijker || '#8b93a6'}" stroke-width="1.800"/><path d="M-1.800 0L1.800 .3" stroke-width="1.200"/></g>`).join(''))
    + `<path d="${D}" stroke-width="5.400"/>${o.rand ? `<path d="${D}" stroke="${o.rand}" stroke-width="2.400" transform="translate(60 58) scale(1.062) translate(-60 -58)"/>` : ''}`);
}
/** geverfde houten knop: 100x60, snede 20 24; verf is op de hoeken weggesleten */
function knopLijst(k, hout = '#b98450') {
  const li = mengK(k, '#fff6da', 0.5), do_ = mengK(mengK(k, '#000000', 0.32), '#3d0f58', 0.26), D = schrijf(hd(plankD(4, 4, 92, 48, 12, 0.7)));
  return uri(100, 62, `<path d="${D}" fill="${LIJN}" stroke-width="7" transform="translate(.8 4.500)"/><clipPath id="§k"><path d="${D}"/></clipPath><g clip-path="url(#§k)" stroke="none"><path d="M0 0H100V62H0Z" fill="${k}"/><path d="M0 62H100V0H94C93 14 95 26 92 36C89 45 80 43 70 44.500C56 46 44 43 30 45C18 46 8 44 5 38L0 40Z" fill="${do_}"/><path d="M26 25C40 23.500 58 26.500 75 24.500M24 34C44 32 54 35.500 72 33.500" stroke="${do_}" stroke-width="1.300" opacity=".35"/>`
    + `<path d="M11 13C13 9.500 17 8.600 22 8.800C38 9.600 58 7.600 76 8.600C79 9 79 11 76 11.200C58 10.800 38 12.400 22 11.800C17 11.800 14.500 13 13 17C11.500 18.500 10 16.500 11 13Z" fill="${li}"/><path d="M83 9.500C86 9 88 10 89 12C88 13 85.500 12.500 83 11.500Z" fill="${li}"/>`
    + `<path d="M4 44C9 45 10 48 15 48.500C17 50 16 53 18 56H0V44Z" fill="${hout}"/><path d="M97 2V14C94 13 94.500 10 91 9C89 7.500 90 5 88 2Z" fill="${hout}"/></g><path d="M5.500 43.500C9 45 10.500 47.500 15 48.200M96 14.500C94 13 94 10.500 91 9.300" stroke="${do_}" stroke-width="1.500"/><path d="${D}" stroke-width="4.600"/>`);
}
/** uitgesneden gleuf: teller, balken en donkere borden */
const gleuf = (k, rim = 0, r = 14) => { const D = schrijf(hd(plankD(4, 4, 92, 50, r, 0.8))); return uri(100, 60, `<path d="${D}" fill="#0d0620" stroke="#0d0620" stroke-width="5" transform="translate(.8 3)" opacity=".55"/><path d="${D}" fill="${k}" stroke="none"/><clipPath id="§k"><path d="${D}"/></clipPath><g clip-path="url(#§k)"><path d="${D}" stroke="${mengK(k, '#05020f', 0.6)}" stroke-width="13" transform="translate(2.500 4)"/>${rim ? `<path d="${D}" stroke="${rim}" stroke-width="12"/><path d="${D}" stroke="${mengK(rim, '#2a0f1c', 0.45)}" stroke-width="11" transform="translate(-2 -2.500)" stroke-dasharray="0 74 200 400"/>` : ''}</g>${rim ? `<path d="${schrijf(hd(plankD(10.5, 10.5, 79, 37, r * 0.6, 0.6)))}" stroke-width="2.200"/>` : ''}<path d="${D}" stroke-width="4.400"/>`); };
/** perkament met gescheurde randen en een ezelsoor */
function papier(k = '#f4e2b4') {
  const D = 'M5 8C12 3 20 7 29 4C40 7 52 3 64 6C76 3 88 7 97 4C104 7 110 4 115 8C112 20 116 32 113 44C116 58 112 70 115 82L113 92L96 112C84 108 74 113 62 110C50 113 40 108 28 111C20 108 12 113 6 109C9 98 4 88 7 76C3 62 8 50 5 38C8 26 3 18 5 8Z', d = mengK(k, '#8a4a1c', 0.4);
  return uri(120, 120, `<path d="${D}" fill="#0d0620" stroke="#0d0620" stroke-width="5" transform="translate(1 5)" opacity=".55"/><path d="${D}" fill="${k}" stroke="none"/><clipPath id="§k"><path d="${D}"/></clipPath><g clip-path="url(#§k)" stroke="none"><path d="M120 120H0V104C20 108 34 102 52 105C70 108 88 102 102 96C109 88 106 70 109 54C107 38 110 22 108 0H120Z" fill="${d}" opacity=".5"/><path d="M9 14C10 10 14 10 24 9M10 20C11 34 9 40 11 52" stroke="#fffaf0" stroke-width="2.600"/></g><path d="M113 92C108 91 102 92 97 91C97 98 97 105 96 112Z" fill="${mengK(k, '#ffffff', 0.35)}" stroke-width="2.600"/><path d="${D}" stroke-width="4.600"/>`);
}
/** nerf: weinig lijnen, taps, met één noest; doorlopend te leggen */
const nerf = (k) => uri(320, 160, `<g stroke="none">${metHand({ a: 0.6, s: 1 }, () => [['M10 18C60 12 110 24 170 16', 3], ['M200 20C240 26 280 14 312 19', 2.6], ['M30 44C70 40 110 50 134 46', 2.6], ['M190 46C230 40 270 52 306 44', 3], ['M4 78C50 70 90 84 126 76C142 72 150 64 166 64C184 64 190 74 208 78C240 82 280 74 316 78', 3.4], ['M128 86C144 90 150 98 166 98C184 98 192 90 210 86', 3], ['M20 108C60 102 100 114 140 112', 2.6], ['M216 112C250 106 280 118 310 110', 3], ['M50 140C100 134 160 148 220 138', 3.4], ['M250 142C270 138 290 144 306 140', 2.4]].map(([d, w]) => s(d, k, w)).join('') + s('M154 81C156 74 176 73 180 81C178 89 158 90 154 81ZM161 81C164 78 170 78 173 81', k, 2.8))}</g>`);
/** onregelmatige zonnestralen achter een figuur of ei */
const stralenD = () => { let d = ''; for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283 + 0.07 * Math.sin(i * 2.7), b = 0.1 + 0.035 * Math.sin(i * 1.9), R = 190 + 14 * Math.sin(i * 3.3); d += `M200 200L${(200 + Math.cos(a - b) * R).toFixed(0)} ${(200 + Math.sin(a - b) * R).toFixed(0)}L${(200 + Math.cos(a + b) * R).toFixed(0)} ${(200 + Math.sin(a + b) * R).toFixed(0)}Z`; } return d; };
/** nachtbos als silhouet onder de menuschermen */
function bos() {
  const zw = (x, y, w, h, k) => `<path d="M${x - w * 0.2} ${y}C${x - w * 0.12} ${y - h * 0.4} ${x - w * 0.14} ${y - h * 0.6} ${x - w * 0.1} ${y - h}H${x + w * 0.12}C${x + w * 0.12} ${y - h * 0.6} ${x + w * 0.16} ${y - h * 0.3} ${x + w * 0.26} ${y}Z${tf(hoedD(x, y - h * 0.86, w, w * 0.78), {})}" fill="${k}"/>`;
  return uri(1000, 420, `<g stroke="none">${zw(90, 420, 120, 300, '#2c1b66')}${zw(330, 420, 70, 170, '#2c1b66')}${zw(620, 420, 90, 210, '#2c1b66')}${zw(900, 420, 135, 330, '#2c1b66')}${zw(470, 420, 44, 96, '#2c1b66')}<path d="M0 420V352C70 336 130 366 210 350C300 332 360 372 450 356C540 340 620 376 720 354C810 338 900 366 1000 344V420Z" fill="#22134f"/>${zw(210, 400, 46, 90, '#22134f')}${zw(760, 400, 54, 110, '#22134f')}<path d="M0 420V390C120 376 240 402 380 388C520 376 660 404 800 386C880 378 940 392 1000 382V420Z" fill="#190c3d"/></g>`);
}
export function lijsten() {
  const H = '#ab6c3b', P = '#6c5792', kl = (inh, w = 40, h = 40) => uri(w, h, inh);
  return metHand({ ...ST, a: 0.8, s: 1.6, f: 0.6 }, () => ({
    nerf: nerf('#7d4a24'), nerfd: nerf('#473070'),
    'l-bord': kaartLijst(H, { spijkers: 4 }), 'l-hout': kaartLijst(H, { spijkers: 2 }), 'l-klein': kaartLijst(H), 'l-goud': kaartLijst(H, { spijkers: 2, rand: '#ffcf3f' }), 'l-goudk': kaartLijst(H, { rand: '#ffcf3f' }), 'l-dicht': kaartLijst(P, { spijkers: 2 }), 'l-dichtgoud': kaartLijst(P, { spijkers: 2, rand: '#ffcf3f' }),
    'k-paars': knopLijst('#7a52d4'), 'k-goud': knopLijst('#f6b52c'), 'k-turq': knopLijst('#2bb39f'), 'k-rood': knopLijst('#d8392f'), 'k-bruin': knopLijst('#8d5932', '#c08a55'), 'k-grijs': knopLijst('#6a5b92'), 'k-hout': knopLijst('#b57440', '#dba869'),
    'g-teller': gleuf('#2a1854', '#a5683a'), 'g-donker': gleuf('#26164f'), 'g-bruin': gleuf('#74421f'), 'g-raak': gleuf('#c07c1e'), 'g-goud': gleuf('#ffc232', 0, 20), 'g-turq': gleuf('#26ab98', 0, 20),
    papier: papier(), papierk: papier('#cfeebb'), stralen: uri(400, 400, `<path d="${stralenD()}" fill="#ffd668" stroke="none"/>`), bos: bos(), straalko: uri(400, 400, `<path d="${stralenD()}" fill="#ff74a8" stroke="none"/>`),
    speld: kl(m(ov(19, 18, 12, 11.5), '#d8392f', { q: 5, h: 2.6, w: 4, g: 0.9 })), touw: uri(24, 60, `${m('M7 -6H17C15 14 18 38 16 66H7C9 40 5 16 7 -6Z', '#d9b777', { q: 3, h: 0, w: 4, b: s('M6 8L18 2M6 20L18 14M6 32L18 26M6 44L18 38M6 56L18 50', '#8a5f2c', 2.6) })}`),
    pion: kl(`${m('M15 20H25L27 36H13Z', '#f1deb4', { q: 3, h: 0, w: 4 })}${m(hoedD(20, 22, 16, 17), '#e2332f', { q: 5, h: 0, w: 4, b: stip([[13, 14, 3.4], [23, 10, 3.4, 2.6], [30, 17, 2.6]]) })}`),
    vaan: kl(`${s('M9 4L10 37', LIJN, 6, 'recht')}${m('M11 5C19 9 26 3 35 7L29 14L34 22C26 19 19 24 11 20Z', '#e2332f', { q: 4, h: 0, w: 3.6 })}`),
    kist: kl(m('M7 13C16 11 25 11 33 13C35 20 34 28 32 34C24 36 15 36 8 34C5 27 5 20 7 13Z', '#f6b52c', { q: 5, h: 0, w: 4, b: v('M17 8H24V40H17Z', '#e2332f') + v('M2 19H38V23H2Z', '#e2332f') })), kistop: kl(m('M7 13C16 11 25 11 33 13C35 20 34 28 32 34C24 36 15 36 8 34C5 27 5 20 7 13Z', '#6fc95a', { q: 5, h: 0, w: 4 })),
  }));
}
/** zet de lijsten klaar voor de stijlen in ui.css */
export function zetLijsten() { const L = lijsten(), r = document.documentElement.style; for (const k in L) r.setProperty('--' + k, L[k]); }
export { REGEN };
