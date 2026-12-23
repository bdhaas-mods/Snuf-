// ui_art.js — eigen handgetekende plaatjes (inline SVG) voor de menu's. Alles zelf getekend, geen externe bestanden.
export { icoon, ei, eiHelft, zwam, hand } from './ui_iconen.js';   // de symbolen staan apart
export const INK = '#1d1240';
let uid = 0;
const S = (vb, inner, cls = '') => `<svg class="art ${cls}" viewBox="${vb}" aria-hidden="true"><g stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" fill="none">${inner}</g></svg>`;
const REGEN = ['#ff4d5e', '#ff9a2e', '#ffd84a', '#4ed06a', '#35a7ff', '#a05cff'];
const glans = (d, w = 5, o = 0.65) => `<path d="${d}" stroke="#fff" stroke-width="${w}" opacity="${o}"/>`;
const oog = (x, y, r, iris = INK, kijk = 2) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.12}" fill="#fff" stroke-width="3.5"/><circle cx="${x + kijk}" cy="${y + 1}" r="${r * 0.6}" fill="${iris}" stroke="none"/><circle cx="${x + kijk}" cy="${y + 1}" r="${r * 0.34}" fill="${INK}" stroke="none"/><circle cx="${x + kijk + r * 0.2}" cy="${y - r * 0.25}" r="${r * 0.2}" fill="#fff" stroke="none"/>`;
const ster5 = (cx, cy, R, r = R * 0.52, rot = -90) => { let d = ''; for (let i = 0; i < 10; i++) { const a = (rot + i * 36) * Math.PI / 180, q = i % 2 ? r : R; d += (i ? 'L' : 'M') + (cx + Math.cos(a) * q).toFixed(1) + ' ' + (cy + Math.sin(a) * q).toFixed(1); } return d + 'Z'; };

// ---------- poppetjes ----------
export function figuur(o = {}) {
  const c = { kap: '#ee2b3b', kapD: '#b3123a', stip: '#fff6e4', trui: '#12a58c', truiD: '#0a7a72', neus: 1, l: '#35b84f', r: '#2f8cf0', sjaal: REGEN, stemming: 'blij', antenne: true, hl: '#ff8a2b', hr: '#ff5fa8', ...o };
  const m = c.stemming, n = 21 * c.neus, id = 'f' + (++uid);
  const armL = m === 'juich' ? 'translate(-2 -84) rotate(-24 34 188)' : m === 'moe' ? 'translate(8 18)' : '', armR = m === 'juich' ? 'translate(2 -88) rotate(24 166 188)' : m === 'moe' ? 'translate(-8 18)' : m === 'wijs' ? 'translate(6 -30) rotate(-30 166 188)' : '';
  const sj = c.sjaal.map((k, i) => `<rect x="${54 + i * 15.6}" y="150" width="16.5" height="34" fill="${k}" stroke="none"/>`).join('');
  const st = c.sjaal.map((k, i) => `<rect x="104" y="${172 + i * 7.6}" width="30" height="8.2" fill="${k}" stroke="none"/>`).join('');
  return S('0 0 200 250', `
  <path d="M62 226 C60 214 92 212 94 226 L94 240 C94 246 54 247 55 240 C55 234 60 232 62 226Z" fill="#2f7df0"/><path d="M106 226 C108 212 140 214 138 226 C140 232 146 234 146 240 C146 247 106 246 106 240Z" fill="#ffc93a"/>
  <path d="M64 168 C38 196 48 230 100 230 C152 230 162 196 136 168Z" fill="${c.trui}"/><path d="M57 200 C56 222 76 227 100 227 C130 227 150 220 149 198 C140 216 74 222 57 200Z" fill="${c.truiD}" stroke="none"/>
  <path d="${ster5(78, 200, 13)}" fill="#ffd84a" stroke-width="3.5"/>
  <g transform="${armL}"><path d="M22 176 C10 186 14 208 30 208 C46 208 52 194 46 180Z" fill="${c.hl}"/><path d="M20 178 C24 168 44 168 50 178 C50 186 22 188 20 178Z" fill="#fff3df"/></g>
  <g transform="${armR}"><path d="M178 176 C190 186 186 208 170 208 C154 208 148 194 154 180Z" fill="${c.hr}"/><path d="M180 178 C176 168 156 168 150 178 C150 186 178 188 180 178Z" fill="#fff3df"/></g>
  <path d="M66 88 C62 116 52 126 54 144 C56 172 144 172 146 144 C148 126 138 116 134 88Z" fill="#ffd9b0"/><path d="M57 146 C64 166 136 166 143 146 C140 172 60 172 57 146Z" fill="#eda985" stroke="none"/>
  <clipPath id="${id}"><path d="M52 160 C80 172 120 172 148 160 L150 176 C122 190 78 190 50 176Z"/></clipPath><clipPath id="${id}t"><path d="M106 174 L132 170 L136 214 L108 217Z"/></clipPath>
  <g clip-path="url(#${id}t)">${st}</g><path d="M106 174 L132 170 L136 214 L108 217Z"/><g clip-path="url(#${id})">${sj}</g><path d="M52 160 C80 172 120 172 148 160 L150 176 C122 190 78 190 50 176Z"/>
  ${m === 'moe' ? `<path d="M74 112 Q84 120 94 112 M106 112 Q116 120 126 112" stroke-width="5"/>` : oog(84, 111, 13, c.l) + oog(116, 111, 13, c.r)}
  <path d="${m === 'moe' ? 'M68 100 Q82 100 92 106 M132 100 Q118 100 108 106' : 'M68 96 Q80 86 93 93 M132 96 Q120 86 107 93'}" stroke="#5b2a1e" stroke-width="7"/>
  <path d="${m === 'moe' ? 'M84 156 Q100 147 116 156' : m === 'juich' ? 'M72 142 Q100 178 128 142 Q100 152 72 142Z' : 'M72 144 Q100 170 128 144 Q100 155 72 144Z'}" fill="${m === 'moe' ? 'none' : '#7a1230'}" stroke-width="4"/>${m === 'moe' ? '' : `<path d="M79 148 Q100 158 121 148 Q100 154 79 148Z" fill="#fff" stroke="none"/>`}
  <ellipse cx="100" cy="132" rx="${n}" ry="${n * 0.76}" fill="#f3a07d"/>${glans(`M${100 - n * 0.55} ${132 - n * 0.3} Q${100 - n * 0.3} ${132 - n * 0.55} ${100 - n * 0.02} ${132 - n * 0.5}`, 4, 0.7)}<g fill="#b9573a" stroke="none"><circle cx="${100 - n * 0.3}" cy="131" r="2"/><circle cx="102" cy="126" r="2"/><circle cx="${100 + n * 0.4}" cy="131" r="2"/><circle cx="98" cy="137" r="1.8"/></g>
  ${c.antenne ? `<path d="M108 24 q12 -3 7 -9 q-8 -5 2 -7 " stroke="${INK}" stroke-width="8"/><path d="M108 24 q12 -3 7 -9 q-8 -5 2 -7" stroke="#7fae4a" stroke-width="4"/><circle cx="121" cy="7" r="7.5" fill="#ffe14a" stroke-width="4" transform="translate(0 3)"/>` : `<path d="M92 26 Q86 8 98 6 M100 24 Q102 6 114 10" stroke="#6a3a1a" stroke-width="7"/>`}
  <path d="M44 92 C70 104 130 104 156 92 L150 84 L50 84Z" fill="#ffe9cf"/>
  <path d="M12 84 C8 44 56 20 102 21 C150 22 194 50 188 86 C186 100 158 90 100 90 C44 90 14 100 12 84Z" fill="${c.kap}"/><path d="M15 82 C40 72 158 72 185 82 C186 96 156 87 100 87 C46 87 16 96 15 82Z" fill="${c.kapD}" stroke="none"/>
  <g fill="${c.stip}" stroke="none"><ellipse cx="54" cy="54" rx="13" ry="10" transform="rotate(-24 54 54)"/><ellipse cx="100" cy="40" rx="14" ry="9"/><ellipse cx="148" cy="55" rx="12" ry="10" transform="rotate(24 148 55)"/><ellipse cx="82" cy="68" rx="7" ry="5"/><ellipse cx="124" cy="69" rx="8" ry="5"/><ellipse cx="26" cy="75" rx="6" ry="6"/><ellipse cx="173" cy="76" rx="6" ry="6"/></g>${glans('M36 42 Q58 29 82 27', 5, 0.55)}
  ${m === 'moe' ? '<path d="M152 112 q8 12 0 17 q-9 -5 0 -17Z" fill="#7fdcff" stroke-width="3.5"/>' : ''}`);
}
export const snuf = (stemming = 'blij') => figuur({ stemming });
export const pip = (stemming = 'blij') => figuur({ stemming, kap: '#ffb02e', kapD: '#d9781a', trui: '#f0702a', truiD: '#b9471c', neus: 0.62, l: '#8a5a2c', r: '#8a5a2c', sjaal: ['#2f7fd6', '#7cc4ff', '#2f7fd6', '#7cc4ff', '#2f7fd6', '#7cc4ff'], antenne: false, hl: '#4ed06a', hr: '#4ed06a' });
export const kwak = () => S('0 0 200 250', `<g fill="#3a2475" stroke="#8b6be0" stroke-width="4"><path d="M58 214 q-26 4 -22 22 h50 l4 -20Z M142 214 q26 4 22 22 h-50 l-4 -20Z"/><path d="M52 122 C24 170 42 230 100 230 C158 230 176 170 148 122Z"/><path d="M44 150 q-28 12 -22 42 q14 8 22 -6 l12 -22Z M156 150 q28 12 22 42 q-14 8 -22 -6 l-12 -22Z"/><path d="M28 100 C20 60 60 54 100 54 C140 54 180 60 172 100 C168 140 32 140 28 100Z"/><circle cx="58" cy="52" r="24"/><circle cx="142" cy="52" r="24"/></g><path d="M58 50 q10 -10 18 2 M124 52 q8 -12 18 -2 M50 106 Q100 130 150 106" stroke="#ffd84a" stroke-width="5"/>`, 'sil');

export function blub(k = 'groen', extra = '') {
  const [a, b] = { groen: ['#5be08a', '#22a86c'], roze: ['#ff86c8', '#d6468f'], blauw: ['#5fd0ff', '#2289d0'], goud: ['#ffe35a', '#f0a51e'], paars: ['#b78bff', '#7747d6'], plak: ['#c9e04a', '#7da01e'] }[k] || ['#5be08a', '#22a86c'];
  return S('0 0 100 100', `<path d="M12 78 C6 46 22 24 50 24 C78 24 94 46 88 78 C86 92 74 84 66 91 C58 97 50 86 42 91 C32 98 14 92 12 78Z" fill="${a}"/><path d="M13 72 C24 84 76 84 87 72 C88 92 74 84 66 90 C58 96 50 85 42 90 C32 96 14 92 13 72Z" fill="${b}" stroke="none"/><path d="M46 24 Q44 14 50 9 M56 25 Q62 18 68 18" stroke-width="5"/><circle cx="51" cy="8" r="5" fill="#ffe14a" stroke-width="3.5"/><circle cx="70" cy="17" r="4.5" fill="#ff86c8" stroke-width="3.5"/>${oog(37, 50, 10, '#4b2a9a')}${oog(63, 50, 10, '#4b2a9a')}<path d="M38 66 Q50 78 62 66 Q50 71 38 66Z" fill="#5a1540" stroke-width="3.5"/>${glans('M24 48 Q27 36 38 32', 5)}${extra}`);
}

// ---------- logo: eigen letterstreken, geen lettertype ----------
export function logo() {
  const id = 'lg' + (++uid);
  // elke letter: [x, y, draai, schaal, streken]
  const sn = [[-6, 24, -9, 1, 'M52 8 C38 -6 4 0 6 26 C8 48 54 42 54 72 C52 104 8 104 -2 84'], [78, 10, -4, 1, 'M0 100 L4 0 L52 98 L56 -2'], [166, 4, 3, 1, 'M0 0 C-2 62 2 100 31 100 C62 100 62 60 60 -2'], [256, 8, 8, 1, 'M54 -3 L0 2 L2 102 M2 52 L42 48']];
  const kn = [[0, 0, -6, 1, 'M2 0 L4 104 M58 -6 L8 56 M24 42 L64 104'], [82, -8, -3, 1, 'M0 102 L4 0 L56 100 L60 -4'], [164, -14, 0, 1, 'M0 104 L36 0 L74 104 M16 70 L60 68'], [260, -11, 3, 1, 'M0 0 L4 102 L50 98'], [318, -6, 5, 1, 'M0 4 L72 -4 M37 0 L39 106']];
  const g = (l) => l.map(([x, y, r, s, d]) => `<path d="${d}" transform="translate(${x} ${y}) rotate(${r} 30 50) scale(${s})"/>`).join('');
  const lagen = (l, vul, donker, licht) => `<g stroke="${INK}" stroke-width="50" transform="translate(0 9)">${g(l)}</g><g stroke="${INK}" stroke-width="50">${g(l)}</g><g stroke="${donker}" stroke-width="31" transform="translate(0 6)">${g(l)}</g><g stroke="${vul}" stroke-width="29">${g(l)}</g><g stroke="${licht}" stroke-width="5" opacity=".75" transform="translate(-5 -6)" stroke-dasharray="34 400">${g(l)}</g>`;
  const stip = [[8, 48, 6], [38, 74, 5], [46, 106, 6], [84, 66, 6], [112, 66, 5], [140, 34, 5], [170, 48, 6], [198, 106, 6], [228, 60, 5], [262, 32, 5], [258, 92, 6], [300, 20, 5], [294, 60, 4]];
  const stralen = Array.from({ length: 26 }, (_, i) => { const a = i / 26 * Math.PI * 2, r = i % 2 ? 0.74 : 1 + ((i * 7) % 5) * 0.05; return `${(262 + Math.cos(a) * 262 * r).toFixed(0)} ${(142 + Math.sin(a) * 166 * r).toFixed(0)}`; }).join('L');
  return `<svg class="logo" viewBox="-14 -40 552 352" role="img" aria-label="Snuf Knalt!"><defs><radialGradient id="${id}"><stop offset="0" stop-color="#ff7ad9"/><stop offset=".7" stop-color="#9a45f2"/><stop offset="1" stop-color="#6a2ad0"/></radialGradient></defs>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="lg-knal" d="M${stralen}Z" fill="url(#${id})" stroke="${INK}" stroke-width="13"/>
  <g class="lg-1" transform="translate(84 -8) rotate(-3 150 60) scale(1.06)">${lagen(sn, '#ff3b49', '#c4123c', '#ffd0d4')}<g fill="#fff6e4">${stip.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g></g>
  <g class="lg-2" transform="translate(40 166) rotate(-2 200 50)">${lagen(kn, '#ffd23a', '#f08a1c', '#fffbe0')}
   <g transform="translate(424 -14) rotate(9)"><path d="M6 0 L10 62" stroke="${INK}" stroke-width="50" transform="translate(0 9)"/><path d="M6 0 L10 62" stroke="${INK}" stroke-width="50"/><path d="M6 0 L10 62" stroke="#f08a1c" stroke-width="31" transform="translate(0 6)"/><path d="M6 0 L10 62" stroke="#ffd23a" stroke-width="29"/>
    <g stroke="${INK}" stroke-width="50"><path d="M12 112 V121 M12 112 h.1"/></g><path d="M12 118 h.1" stroke="#f08a1c" stroke-width="31"/><path d="M12 112 h.1" stroke="#ffd23a" stroke-width="29"/><path d="M4 106 q3 -5 8 -5" stroke="#fffbe0" stroke-width="5" opacity=".8"/></g></g></g></svg>`;
}

// groot woord voor het K.O.-moment, zelfde streekletters als het logo
export function koWoord() {
  const g = `<path d="M4 0 L8 104 M66 -6 L12 58 M28 44 L74 106"/><path d="M104 104 v.1"/><path transform="translate(140 -4)" d="M40 0 C12 -2 0 26 2 56 C4 90 18 106 42 104 C70 102 80 78 78 48 C76 18 64 2 40 0Z"/><path d="M252 100 v.1"/><path transform="translate(284 -8)" d="M8 -4 L12 62 M14 106 v.1"/>`;
  return `<svg class="ko-svg" viewBox="-40 -44 384 206" role="img" aria-label="K.O.!"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${INK}" stroke-width="58" transform="translate(5 12)">${g}</g><g stroke="${INK}" stroke-width="54">${g}</g><g stroke="#e0203c" stroke-width="34" transform="translate(0 5)">${g}</g><g stroke="#fff" stroke-width="30">${g}</g><g stroke="#ffd23a" stroke-width="30" stroke-dasharray="0">${g}</g><g stroke="#fffbe0" stroke-width="5" opacity=".85" transform="translate(-6 -6)" stroke-dasharray="36 600">${g}</g></g></svg>`;
}

// ---------- decor ----------
const blad = (x, y, r, s, k, k2) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0 C30 -34 84 -34 124 0 C84 34 30 34 0 0Z" fill="${k}" stroke="${INK}" stroke-width="5"/><path d="M4 0 H108 M34 0 L52 -17 M34 0 L52 17 M62 0 L80 -15 M62 0 L80 15" stroke="${k2}" stroke-width="4"/></g>`;
export function bladeren(kant) {      // hoekdecor, 260x200, punt linksonder of linksboven
  const a = kant === 'boven' ? [[-14, 30, 4, 1.5], [-10, 6, 40, 1.35], [40, -12, 62, 1.1], [-22, 70, -12, 1.05]] : [[-14, 176, -6, 1.5], [-10, 200, -42, 1.4], [46, 216, -64, 1.1], [-22, 130, 10, 1]];
  const k = [['#2a7f74', '#1c5c5e'], ['#35a37a', '#22745f'], ['#6a48c9', '#4a2f9c'], ['#4b2f9e', '#35207a']];
  return `<svg class="blad ${kant}" viewBox="0 0 260 200" aria-hidden="true"><g fill="none" stroke-linecap="round">${a.map((q, i) => blad(q[0], q[1], q[2], q[3], ...k[i])).reverse().join('')}</g></svg>`;
}
// paddenstoelknop: hoed als knop
export const hoed = (k = '#ee2b3b', d = '#b3123a') => `<svg class="hoed" viewBox="0 0 260 120" preserveAspectRatio="none" aria-hidden="true"><path d="M8 88 C2 40 60 8 132 8 C206 8 258 42 252 88 C250 110 196 104 130 104 C62 104 10 110 8 88Z" fill="${INK}" stroke="${INK}" stroke-width="12" transform="translate(0 5)"/><path d="M8 84 C2 36 60 6 132 6 C206 6 258 38 252 84 C250 104 196 98 130 98 C62 98 10 104 8 84Z" fill="${k}" stroke="${INK}" stroke-width="8"/><path d="M11 78 C60 94 200 94 249 78 C252 101 196 94 130 94 C64 94 12 101 11 78Z" fill="${d}"/><g fill="#fff6e4"><ellipse cx="46" cy="42" rx="14" ry="9" transform="rotate(-28 46 42)"/><ellipse cx="96" cy="20" rx="12" ry="6"/><ellipse cx="170" cy="19" rx="15" ry="7"/><ellipse cx="222" cy="48" rx="12" ry="10" transform="rotate(30 222 48)"/><ellipse cx="24" cy="70" rx="7" ry="6"/><ellipse cx="238" cy="74" rx="6" ry="5"/></g><path d="M30 34 Q54 18 78 14" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".5"/></svg>`;
export { REGEN };
