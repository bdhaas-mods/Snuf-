// p2_rug.js — platte tekeningen van de verre heuvelruggen (gebied 1–5). Zie P2_TEKENEN.md
// Eén rug = 120 m breed en herhaalt naadloos: alles wordt ook 120 m naar links en rechts getekend en dan op ±60 (+ een haar) afgeknipt.
// Houd hoge dingen weg van de naad: world.js geeft elke tegel een iets andere hoogte (± 8 %), dus daar zou je een knik zien.
import { teken, hoekig, donker, lichter } from './p2.js';
const TAU = Math.PI * 2, W = 120, R = 60.2, ONDER = -6.4, sin = Math.sin, cos = Math.cos;
const ry = (x, a, s) => a * (0.55 + 0.25 * sin(x / W * TAU * 2 + s) + 0.2 * sin(x / W * TAU * 5 + s * 2.3));      // zelfde golf als `ridge` in world.js
const O = { bibber: 0 };
const maak = (hoog, f) => [[0, (P) => { const v = hoekig([[-R, ONDER], [-R, hoog], [R, hoog], [R, ONDER]]); P.binnen(v, f); }]];
/** golvende strook van y(x) naar beneden: lichte bovenrand, vlak, dunne lijn */
const golf = (Q, y, c, o = {}) => { const top = []; for (let x = -63; x <= 63; x += 1) top.push([x, y(x)]); const vul = (d, k, a = 1) => { const v = hoekig([[-63, ONDER - 1], ...top.map(([x, q]) => [x, q - d]), [63, ONDER - 1]]); Q.vlek(v, k, a); }; vul(0, o.rand || lichter(c, 0.28)); vul(o.dik ?? 0.7, c); const l = top.map((p) => [...p]); l.klaar = 1; Q.lijn(l, 0.3, o.lijn || donker(c, 0.5)); };
/** teken g op x en, waar nodig, ook op x ± 120 */
const zet = (x, w, g) => { for (const d of [-W, 0, W]) if (Math.abs(x + d) < 62 + w) g(x + d); };
const vorm = (Q, v, c, o = {}) => Q.vorm(v, c, { ink: 0.24, lijn: donker(c, 0.5), diep: 0.15, ...O, ...o });
const kap = (Q, x, y, rx, ry_, c, o = {}) => { const p = []; for (let k = 0; k <= 8; k++) { const b = Math.PI * (1 - k / 8); p.push([x + cos(b) * rx, y + sin(b) * ry_]); } p.push([x + rx * 0.9, y - ry_ * 0.14], [x, y - ry_ * 0.2], [x - rx * 0.9, y - ry_ * 0.14]); vorm(Q, p, c, o); return p; };
const licht = (Q, x, y, rx, ryy, c = '#ffe07a') => { Q.stip(x, y, rx * 2, ryy * 1.8, c, 0, 0.22); Q.stip(x, y, rx, ryy, c); };

// 1 Shroomville Outskirts: ronde heuvels met een dorp van paddenstoelhuizen
const rug0 = maak(20, (Q) => {
  const a = '#8a62d6', y1 = (x) => ry(x, 9, 1), y0 = (x) => 6.2 + 1.7 * sin(x / W * TAU * 3 + 2.4) + 0.8 * sin(x / W * TAU * 4 + 0.6); golf(Q, y0, '#a98ae6', { rand: '#bfa4f0' });
  for (const [x, s, c, h] of [[-52, 2.5, '#ff7aa2', 1.5], [-41.5, 1.6, '#4fd0d6', 1.2], [-27, 2.2, '#ffa95a', 1.7], [-9, 3.1, '#ff7aa2', 1.35], [2.5, 1.7, '#c98aff', 1.9], [19, 2.7, '#ffa95a', 1.4], [30.5, 1.7, '#4fd0d6', 1.3], [45, 2.8, '#c98aff', 1.6]]) zet(x, 6, (X) => {
    const y = y1(x) - 0.9; vorm(Q, [[X - 0.62 * s, y - 1.4, 1], [X - 0.46 * s, y + h * s * 0.5], [X - 0.5 * s, y + h * s, 1], [X + 0.5 * s, y + h * s, 1], [X + 0.46 * s, y + h * s * 0.5], [X + 0.62 * s, y - 1.4, 1]], '#e2cffa', { diep: 0.24 }); licht(Q, X, y + h * s * 0.62, 0.17 * s, 0.22 * s);
    kap(Q, X, y + h * s, 1.55 * s, 1.0 * s, c, { diep: 0.2 }); for (const [u, v, r] of [[-0.75, 0.42, 0.2], [0.1, 0.52, 0.26], [0.9, 0.32, 0.17]]) Q.stip(X + u * s, y + (h + v) * s, r * s, r * 0.8 * s, '#fff0dc', -u * 0.5); });
  golf(Q, y1, a, { dik: 0.8 }); golf(Q, (x) => ry(x, 9, 1) - 4.6 - 1.4 * sin(x / W * TAU * 3 + 1), '#7450c2', { rand: '#7f5ace', dik: 0.5 });
});
// 2 Whisperwood: rijen slanke krulsparren
const spar = (Q, X, y, w, h, c) => vorm(Q, [[X + 0.12 * w, y + h, 1], [X + 0.34 * w, y + h * 0.68], [X + 0.72 * w, y + h * 0.5, 1], [X + 0.48 * w, y + h * 0.5], [X + 1.0 * w, y + h * 0.22, 1], [X + 0.7 * w, y + h * 0.22], [X + 1.25 * w, y - 1.6, 1], [X - 1.25 * w, y - 1.6, 1], [X - 0.7 * w, y + h * 0.22], [X - 1.0 * w, y + h * 0.22, 1], [X - 0.48 * w, y + h * 0.5], [X - 0.72 * w, y + h * 0.5, 1], [X - 0.26 * w, y + h * 0.68]], c, { diep: 0.28, kant: [-0.9, 0.2] });
const rug1 = maak(19, (Q) => {
  const y1 = (x) => ry(x, 7, 2); golf(Q, (x) => 5.6 + 1.5 * sin(x / W * TAU * 2 + 4.6) + 0.7 * sin(x / W * TAU * 5 + 2), '#5c9ce6', { rand: '#74b0f0' });
  for (const [x, h, w] of [[-53, 8, 1.9], [-36, 7, 1.8], [-16, 9.5, 2.1], [6, 7.5, 1.9], [27, 8, 1.9], [47, 9, 2]]) zet(x, 4, (X) => spar(Q, X, y1(x) + 0.4, w, h, '#5a96e0'));
  for (const [x, h, w] of [[-57, 10.5, 2.3], [-49.5, 6.5, 1.8], [-42.5, 9.5, 2.2], [-29, 7.5, 2.0], [-22, 11, 2.4], [-9.5, 6.5, 1.8], [-3, 9, 2.1], [13, 10.5, 2.4], [20, 6.5, 1.8], [34, 10, 2.3], [40.5, 7, 1.9], [53, 7.5, 1.9]]) zet(x, 4, (X) => spar(Q, X, y1(x) - 0.6, w, h, '#3f7ed2'));
  golf(Q, y1, '#3a70c8', { dik: 0.6 }); golf(Q, (x) => ry(x, 7, 2) - 4.0 - 1.0 * sin(x / W * TAU * 3 + 2), '#2f5eb2', { rand: '#386abf', dik: 0.4 });
});
// 3 Glowing Swamp: hoge schermpaddenstoelen met gloeipeultjes
const rug2 = maak(23, (Q) => {
  const y1 = (x) => ry(x, 6, 3); golf(Q, (x) => 4.8 + 1.3 * sin(x / W * TAU * 3 + 1.4), '#a878d2', { rand: '#bb8ee0' });
  const boom = (x, h, r, c, st) => zet(x, r + 1, (X) => { const y = y1(x) - 0.8, t = y + h; Q.lijn([[X - 0.2, y - 1], [X + 0.8, y + h * 0.45], [X, t]], [1.9, 1.15, 1.25], st, { ink: 0.2, lijn: donker(st, 0.5) }); for (const [u, d] of [[-0.72, 1.7], [-0.3, 2.7], [0.36, 1.9], [0.74, 2.6]]) { Q.lijn([[X + u * r, t], [X + u * r, t - d]], 0.14, donker(c, 0.5)); licht(Q, X + u * r, t - d - 0.3, 0.32, 0.5, '#e8ff8a'); } kap(Q, X, t - 0.15, r, r * 0.46, c, { diep: 0.26 }); Q.stip(X - r * 0.4, t + r * 0.2, r * 0.2, r * 0.07, lichter(c, 0.4), 0.35); });
  for (const [x, h, r] of [[-44, 13.5, 4], [-14, 14, 4.2], [22, 12.5, 4], [50, 14, 4.2]]) boom(x, h, r, '#a4d082', '#bd92da');
  for (const [x, h, r] of [[-54.2, 8.5, 5], [-32, 9.5, 5.6], [-3, 8, 5], [11, 11, 5.6], [36, 9, 5.8]]) boom(x, h, r, '#7fbf5a', '#a06cc8');
  golf(Q, y1, '#8648b2', { dik: 0.6 }); golf(Q, (x) => ry(x, 6, 3) - 3.6 - 0.9 * sin(x / W * TAU * 4 + 1), '#6e3a9a', { rand: '#7a42a6', dik: 0.4 });
});
// 4 Frostcap Peaks: besneeuwde bergen en reuzenpaddenstoelen met sneeuwmuts
const rug3 = maak(24, (Q) => {
  const y1 = (x) => ry(x, 7, 4), ijs = '#e6eeff', ijsS = '#a9bcec';
  const berg = (x, h, r, c) => zet(x, r + 1, (X) => { const y = -3, T = h + 3, p = (u, v) => [X + u * r, y + v * T]; const v = hoekig([p(-1.25, 0), p(-0.62, 0.42), p(-0.5, 0.44), p(-0.2, 0.82), p(-0.02, 1), p(0.12, 0.88), p(0.24, 0.84), p(0.5, 0.5), p(0.66, 0.44), p(1.25, 0)]); Q.vlek(v, c); Q.vlek(hoekig([p(-0.02, 1), p(0.12, 0.88), p(0.24, 0.84), p(0.5, 0.5), p(0.66, 0.44), p(1.25, 0), p(0.3, 0), p(0.12, 0.34), p(0.22, 0.55), p(0.02, 0.76)]), donker(c, 0.3));
    const sn = hoekig([p(-0.02, 1), p(0.12, 0.88), p(0.24, 0.84), p(0.42, 0.60), p(0.27, 0.66), p(0.17, 0.54), p(0.02, 0.68), p(-0.13, 0.52), p(-0.23, 0.64), p(-0.375, 0.6), p(-0.2, 0.82)]); Q.vlek(sn, ijs); Q.vlek(hoekig([p(-0.02, 1), p(0.12, 0.88), p(0.24, 0.84), p(0.42, 0.60), p(0.27, 0.66), p(0.17, 0.54), p(0.06, 0.65), p(0.1, 0.78), p(0.0, 0.86)]), ijsS); Q.lijn(sn, 0.16, donker(ijsS, 0.45)); Q.rand(v, 0.2, donker(c, 0.5)); });
  berg(-16, 13.5, 9, '#7f97de'); berg(29, 16, 10, '#7f97de'); berg(-49, 18.5, 11, '#6078c8'); berg(-26, 17.5, 10.5, '#6078c8'); berg(3, 15, 9.5, '#6078c8'); berg(38, 19.5, 11, '#6078c8');
  const reus = (x, h, r) => zet(x, r + 1, (X) => { const y = y1(x) - 3.5, t = y1(x) + h, c = '#5a78d0'; vorm(Q, [[X - r * 1.0, y, 1], [X - r * 0.58, y + (t - y) * 0.5], [X - r * 0.48, t, 1], [X + r * 0.48, t, 1], [X + r * 0.58, y + (t - y) * 0.5], [X + r * 1.0, y, 1]], '#8a9ce0', { diep: 0.18 }); licht(Q, X - r * 0.12, t - h * 0.48, 0.42, 0.55); kap(Q, X, t, r * 1.15, r * 0.82, c, { diep: 0.17 });
    const p = []; for (let k = 0; k <= 8; k++) { const b = -1.1 + 2.2 * k / 8; p.push([X + sin(b) * r * 1.18, t + cos(b) * r * 0.87]); } p.push([X + r * 0.8, t + r * 0.24], [X + r * 0.45, t + r * 0.36], [X + r * 0.12, t + r * 0.2], [X - r * 0.25, t + r * 0.4], [X - r * 0.62, t + r * 0.2], [X - r * 0.9, t + r * 0.32]); Q.vorm(p, ijs, { ink: 0.2, lijn: donker(ijsS, 0.45), schaduw: ijsS, diep: 0.2, kant: [-0.4, 0.75], ...O }); });
  reus(-37.5, 6.5, 5.6); reus(-12.5, 7.5, 6.6); reus(18.5, 6.5, 5.6); reus(51.5, 7.5, 6.2);
  golf(Q, y1, '#4e68bc', { rand: ijs, dik: 0.75, lijn: donker(ijsS, 0.45) }); const y2 = (x) => ry(x, 7, 4) - 3.4 - 1.1 * sin(x / W * TAU * 3); for (const [x, h, w] of [[-52, 5, 1.4], [-48.5, 3.8, 1.2], [-25, 5.2, 1.5], [3, 4.6, 1.4], [7, 5.8, 1.5], [31, 5, 1.4], [35, 3.8, 1.2]]) zet(x, 3, (X) => spar(Q, X, y2(x) + 1.0, w, h + 1.6, '#3e58ac')); golf(Q, y2, '#3e58ac', { rand: '#b4c4ee', dik: 0.55, lijn: '#4a5a9c' });
});
// 5 Ember Hollow: vuurbergen, basaltzuilen, gloeiende naden
const rug4 = maak(25, (Q) => {
  const y1 = (x) => ry(x, 7, 5);
  const vulkaan = (x, h, r, c) => zet(x, r + 3, (X) => { const y = -3, T = h - y, p = (u, v) => [X + u * r, y + v * T]; 
    const v = [p(-1.3, 0), p(-0.78, 0.3), p(-0.42, 0.68), p(-0.24, 1), p(0.24, 1), p(0.42, 0.68), p(0.78, 0.3), p(1.3, 0)]; v[0][2] = v[3][2] = v[4][2] = v[7][2] = 1; vorm(Q, v, c, { ink: 0.22, schaduw: donker(c, 0.3), diep: 0.2, kant: [-0.9, 0.15] });
    const st = (d, k) => Q.vlek([p(-0.20 + d, 1.005), p(0.20 - d, 1.005), p(0.24 - d, 0.88), p(0.33 - d, 0.72), p(0.30, 0.57 + d), p(0.19 + d, 0.70), p(0.12 + d * 0.4, 0.86), p(0.04, 0.78 + d), p(-0.04 + d * 0.5, 0.87), p(-0.13 + d, 0.70 + d)], k); st(0, '#ff8436'); st(0.045, '#ffc65a'); Q.lijn([p(-0.24, 1), p(0, 0.985), p(0.24, 1)], 0.35, '#ffe08a'); });
  vulkaan(-29, 13, 8.5, '#a05a7c'); vulkaan(24, 14, 9, '#a05a7c'); vulkaan(-48, 17.5, 10.5, '#7e3c62'); vulkaan(-7, 19.5, 11, '#7e3c62'); vulkaan(41, 17, 10, '#7e3c62');
  const zuilen = (x, h, L) => zet(x, 5, (X) => { const y = y1(x) - 2; for (const [d, k, w, c] of L) { const a = X + d, t = y + 2 + h * k; Q.vlek(hoekig([[a - w, y], [a - w, t], [a + w, t], [a + w, y]]), c); Q.vlek(hoekig([[a + w * 0.35, y], [a + w * 0.35, t], [a + w, t], [a + w, y]]), donker(c, 0.35)); Q.vlek(hoekig([[a - w, t], [a - w * 0.45, t + 0.35], [a + w * 0.45, t + 0.35], [a + w, t], [a + w * 0.45, t - 0.3], [a - w * 0.45, t - 0.3]]), lichter(c, 0.3)); Q.rand(hoekig([[a - w, y], [a - w, t], [a - w * 0.45, t + 0.35], [a + w * 0.45, t + 0.35], [a + w, t], [a + w, y]]), 0.17, donker(c, 0.6)); } });
  zuilen(-38, 6.5, [[0.4, 1, 1.05, '#8a4e74'], [-1.5, 0.62, 1, '#7a4270'], [2.2, 0.45, 0.95, '#7a4270']]); zuilen(-20.5, 7, [[-0.6, 1, 1.05, '#8a4e74'], [1.4, 0.7, 1, '#7a4270'], [3.2, 0.36, 0.9, '#8a4e74']]); zuilen(11, 6.5, [[0, 1, 1.05, '#8a4e74'], [-1.9, 0.6, 1, '#7a4270'], [1.8, 0.45, 0.95, '#7a4270']]); zuilen(52.5, 7, [[0.3, 1, 1.05, '#8a4e74'], [2.2, 0.62, 1, '#7a4270'], [-1.6, 0.4, 0.95, '#7a4270']]);
  golf(Q, y1, '#6a3058', { rand: '#8a466e', dik: 0.6 }); const y2 = (x) => ry(x, 7, 5) - 3.6 - 1.0 * sin(x / W * TAU * 3 + 2); golf(Q, y2, '#552648', { rand: '#ff9a4a', dik: 0.42, lijn: '#7a2c46' });
  for (const [x, d, r] of [[-47, 1.5, 0.45], [-28, 1.9, 0.38], [-13, 1.4, 0.45], [4, 2.0, 0.4], [19, 1.5, 0.45], [33, 1.8, 0.4], [50, 1.6, 0.45]]) zet(x, 1, (X) => licht(Q, X, y1(x) - d, r, r * 0.62, '#ffb45a'));
});
teken({ d_rug0: { ppu: 8, delen: rug0 }, d_rug1: { ppu: 8, delen: rug1 }, d_rug2: { ppu: 8, delen: rug2 }, d_rug3: { ppu: 8, delen: rug3 }, d_rug4: { ppu: 8, delen: rug4 } });
