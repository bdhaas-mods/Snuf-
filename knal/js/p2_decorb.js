// p2_decorb.js — platte tekeningen van het decor van gebied 4 (Frostcap Peaks) en 5 (Ember Hollow). Zie P2_TEKENEN.md
// Elk stuk is één deel op botje 0. Licht komt van linksboven; de lijn is hier een tint zachter dan bij de figuren (decor staat erachter).
import { teken, eiv, hoekig, donker, lichter, mengsel } from './p2.js';
const PI = Math.PI, sin = Math.sin, cos = Math.cos;
const I4 = '#34326e', I5 = '#321a48', SN = '#f3f6ff', SNS = '#b7c6ee', SNL = '#5566a8', GL = '#ffd566';   // lijn koud / warm, sneeuw, sneeuwschaduw, sneeuwlijn, lamplicht
const V = -0.32;                                                                                          // zover loopt alles onder de grond door
const blok = (x0, y0, x1, y1) => hoekig([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const boog = (x, y, w, h) => { const p = [[x - w, y]], n = 14; for (let i = 0; i <= n; i++) { const a = PI - i / n * PI; p.push([x + cos(a) * w, y + h - w + sin(a) * w]); } p.push([x + w, y]); return hoekig(p); };   // deurboog: halve breedte w, hele hoogte h
// ---------------- sneeuw ----------------
const hoop = (P, x, r, h = r * 0.5, i = 0.065) => P.vorm([[x - r, V, 1], [x - r * 1.02, V + 0.16], [x - r * 0.72, h * 0.62], [x - r * 0.2, h], [x + r * 0.28, h * 0.82], [x + r * 0.62, h * 0.72], [x + r * 0.95, h * 0.2], [x + r * 1.04, V + 0.12], [x + r * 1.02, V, 1]], SN, { ink: i, lijn: SNL, schaduw: SNS, diep: 0.24, kant: [-0.45, 0.6] });
/** sneeuwmuts op een koepel (x, y, rx, ry); a = hoe ver hij van de top naar beneden komt, L = diepte van de lobben van links naar rechts */
const muts = (P, x, y, rx, ry, a, L, i = 0.07) => {
  const p = [], n = 12, X = rx * 1.03, Y = ry * 1.07, zak = ry * 0.10; for (let k = 0; k <= n; k++) { const b = -a + 2 * a * k / n; p.push([x + sin(b) * X, y + cos(b) * Y]); }
  const m = L.length, yb = y + cos(a) * Y; for (let k = 0; k < m; k++) { const t = 1 - (k + 0.5) / m * 2, q = sin(a) * X * 0.97, d = L[m - 1 - k], top = yb + zak * 0.4 + (1 - t * t) * ry * 0.06; const b = 0.9 + 0.35 * sin(k * 2.1 + x); p.push([x + (t + 0.46 * b / m) * q, top - d * 0.72], [x + t * q, top - d], [x + (t - 0.46 * b / m) * q, top - d * 0.72]); if (k < m - 1) p.push([x + (t - 0.86 / m) * q, top + zak * 0.8], [x + (t - 1.14 / m) * q, top + zak]); }
  P.vorm(p, SN, { ink: i, lijn: SNL, schaduw: SNS, diep: 0.17, kant: [-0.35, 0.75] });
};
const pegels = (P, L, c = '#d3e6ff') => { for (const [x, y, l, w = 0.14] of L) { P.vorm([[x - w, y + 0.08, 1], [x + w, y + 0.08, 1], [x + w * 0.55, y - l * 0.4], [x + 0.01, y - l, 1], [x - w * 0.6, y - l * 0.45]], c, { ink: 0.042, lijn: '#6a86c6', schaduw: false }); P.lijn([[x - w * 0.35, y - 0.02], [x - w * 0.15, y - l * 0.55]], w * 0.4, '#ffffff', { punt: 1 }); } };
// ---------------- paddenstoelhoed ----------------
/** o: st = stippen [u, v, r] (u −1..1 over de breedte, v 0..1 over de hoogte), sk = stipkleur, lam = [halve steelbreedte, hoogte, kleur], lijn */
const koepel = (x, y, rx, ry) => { const p = []; for (let k = 0; k <= 10; k++) { const b = PI - k / 10 * PI, c = cos(b), s = sin(b); p.push([x + Math.sign(c) * Math.abs(c) ** 0.92 * rx, y + s * ry]); } p.push([x + rx * 0.965, y - ry * 0.10], [x + rx * 0.6, y - ry * 0.13], [x, y - ry * 0.17], [x - rx * 0.6, y - ry * 0.13], [x - rx * 0.965, y - ry * 0.10]); return p; };
const hoed = (P, x, y, rx, ry, c, o = {}) => {
  const i = o.ink ?? 0.08, l = o.lijn || I5;
  if (o.lam) { const [w, h, k] = o.lam; P.vorm([[x - rx * 0.86, y - ry * 0.03, 1], [x - rx * 0.45, y - h * 0.62], [x - w, y - h, 1], [x + w, y - h, 1], [x + rx * 0.45, y - h * 0.62], [x + rx * 0.86, y - ry * 0.03, 1]], k, { ink: i * 0.85, lijn: l, schaduw: false }); for (let j = -5; j <= 5; j++) if (j) P.lijn([[x + j / 5.6 * w * 0.98, y - h * 0.95], [x + j / 5.6 * rx * 0.62, y - ry * 0.1 - h * 0.16]], i * 0.4, donker(k, 0.5)); }
  const v = koepel(x, y, rx, ry); P.vorm(v, c, { ink: 0, diep: 0.2, licht: false });
  P.binnen(v, (Q) => { for (const [u, w, r] of o.st || []) { const X = x + u * rx, Y = y + w * ry * Math.sqrt(Math.max(0.05, 1 - u * u)), a = r * (1 - 0.45 * Math.abs(u) ** 1.6), b = r * (0.60 + 0.25 * (1 - w)), R = -u * 0.75; Q.stip(X + 0.05, Y - 0.06, a, b, donker(c, 0.5), R); Q.stip(X, Y, a, b, o.sk || '#ffe9c4', R); Q.stip(X - a * 0.12, Y + b * 0.16, a * 0.72, b * 0.66, lichter(o.sk || '#ffe9c4', 0.5), R); } });
  P.rand(v, i, l); if (!o.mat) P.lijn(Array.from({ length: 6 }, (_, k) => { const b = 2.72 - k * 0.13; return [x + cos(b) * rx * 0.86, y + sin(b) * ry * 0.84]; }), rx * 0.028 + 0.03, lichter(c, 0.55), { punt: 1 });
};
// ---------------- deur, raam, lampion ----------------
const deur = (P, x, y, w, h, c, o = {}) => {
  const l = o.lijn || I5, k = o.kozijn || '#8a5a5e', b = boog(x, y, w, h); P.vorm(boog(x, y, w * 1.26, h + w * 0.26), k, { ink: 0.07, lijn: l, schaduw: false }); if (o.stenen) for (let j = 1; j < 8; j++) { const a = j / 8 * PI, X = x + cos(a) * w, Y = y + h - w + sin(a) * w; P.lijn([[X, Y], [X + cos(a) * w * 0.26, Y + sin(a) * w * 0.26]], 0.035, l); }
  P.vorm(b, c, { ink: 0, diep: 0.12 }); P.binnen(b, (Q) => { for (const d of [-0.5, 0, 0.5]) Q.lijn([[x + d * w, y], [x + d * w, y + h]], 0.035, donker(c, 0.6)); Q.lijn([[x - w * 0.74, y], [x - w * 0.74, y + h - w * 0.3]], 0.05, lichter(c, 0.35)); }); for (const q of [0.26, 0.68]) P.lijn([[x - w * 0.95, y + h * q], [x - w * 0.1, y + h * q]], [0.10, 0.075, 0.03], donker(k, 0.72));
  P.rand(b, 0.06, l); const R = w * 0.3; P.rond(x + w * 0.18, y + h - w * 0.88, R, R, GL, { ink: 0.05, lijn: l, schaduw: '#ffae3e', diep: 0.2 }); P.rond(x + w * 0.66, y + h * 0.42, 0.085, 0.085, '#ffcf4e', { ink: 0.035, lijn: l, schaduw: false });
  if (!o.kaal) P.vorm(blok(x - w * 1.55, y - 0.26, x + w * 1.55, y + 0.12), o.stoep || '#b99aa6', { ink: 0.06, lijn: l, schaduw: false }).lijn([[x - w * 1.5, y + 0.06], [x + w * 1.5, y + 0.06]], 0.05, lichter(o.stoep || '#b99aa6', 0.5));
};
const raam = (P, x, y, r, o = {}) => {
  const l = o.lijn || I5, k = o.kozijn || '#8a5a5e'; if (o.gloed !== 0) P.stip(x, y, r * 1.75, r * 1.75, '#ffcf6a', 0, 0.13); P.rond(x, y, r * 1.3, r * 1.3, k, { ink: 0.06, lijn: l, diep: 0.1 }); P.rond(x, y, r, r, GL, { ink: 0.045, lijn: l, schaduw: '#ffb23e', diep: 0.16 }); P.vlek([[x - r * 0.62, y + r * 0.25], [x - r * 0.25, y + r * 0.7], [x - r * 0.05, y + r * 0.62], [x - r * 0.52, y + r * 0.05]], '#fff4c2');
  P.lijn([[x, y - r], [x, y + r]], r * 0.17, l); P.lijn([[x - r, y], [x + r, y]], r * 0.17, l); if (o.sneeuw) P.vorm([[x - r * 1.45, y - r * 1.02], [x - r * 0.9, y - r * 0.72], [x, y - r * 0.8], [x + r * 0.9, y - r * 0.68], [x + r * 1.45, y - r * 1.05], [x + r * 0.8, y - r * 1.36], [x - r * 0.7, y - r * 1.34]], SN, { ink: 0.05, lijn: SNL, schaduw: SNS });
};
const lampion = (P, x, y, r, c, L, l = I5, gl = 1) => {
  if (gl) P.stip(x, y, r * 1.65, r * 1.55, lichter(c, 0.2), 0, 0.16); P.lijn([[x, y + r * 0.8 + L], [x, y + r * 0.8]], 0.055, l); P.lijn([[x, y - r * 0.9], [x + 0.02, y - r * 1.75]], r * 0.17, '#c22a4a', { ink: 0.022, lijn: l, schaduw: false });
  const v = eiv(x, y, r, r * 0.88); P.vorm(v, c, { ink: 0, schaduw: mengsel(c, '#d8483a', 0.45), diep: 0.15 }); P.stip(x - r * 0.08, y - r * 0.05, r * 0.46, r * 0.55, '#fff2b4', 0, 0.85); for (const q of [-0.62, 0, 0.62]) P.lijn([[x + q * r * 0.35, y + r * 0.84], [x + q * r * 1.12, y], [x + q * r * 0.35, y - r * 0.84]], 0.028, mengsel(c, '#a8303a', 0.6));
  P.rand(v, 0.055, l); for (const q of [1, -1]) P.vorm(blok(x - r * 0.5, y + q * r * 0.88 - r * 0.13, x + r * 0.5, y + q * r * 0.88 + r * 0.13), '#7a3a5e', { ink: 0.045, lijn: l, schaduw: false });
};
// ---------------- zeskantige basaltzuil ----------------
const zuil = (P, x, h, r, c, o = {}) => {
  const l = o.lijn || I5, e = r * 0.17, t = o.top || mengsel(c, '#cdbcd8', 0.55), f = r * 0.46, L = lichter(c, 0.14), D = donker(c, 0.42);
  P.vorm(hoekig([[x - r, V], [x - r, h], [x + r, h], [x + r, V]]), c, { ink: 0, schaduw: false }); P.vlek(hoekig([[x - r, V], [x - r, h], [x - f, h - e], [x - f, V]]), L); P.vlek(hoekig([[x + f, V], [x + f, h - e], [x + r, h], [x + r, V]]), D);
  for (let k = 0, y = h - 0.9 - (Math.abs(x * 7.7) % 0.7); y > 0.3; y -= 1.35 + 0.5 * sin(x * 5 + k), k++) { P.lijn(hoekig([[x - r, y + e], [x - f, y], [x + (k % 2 ? f : f * 0.2), y]]), 0.04, donker(c, 0.62)); if (k % 2) P.lijn(hoekig([[x + f, y - 0.4], [x + r, y - 0.4 + e]]), 0.04, donker(c, 0.75)); }
  P.lijn([[x - f, V], [x - f, h - e]], 0.035, donker(c, 0.5)); P.lijn([[x + f, V], [x + f, h - e]], 0.035, donker(c, 0.7));
  P.rand(hoekig([[x - r, V], [x - r, h], [x - f, h + e], [x + f, h + e], [x + r, h], [x + r, V]]), 0.075, l); P.vorm(hoekig([[x - r, h], [x - f, h + e], [x + f, h + e], [x + r, h], [x + f, h - e], [x - f, h - e]]), t, { ink: 0.045, lijn: l, schaduw: false });
};
const lava = (P, v, w) => { P.lijn(v, w.map((q) => q * 2.7), '#ff8a3a', { }); P.lijn(v, w.map((q) => q * 1.5), '#ffb23e'); P.lijn(v, w.map((q) => q * 0.6), '#fff0a0'); };

// =====================================================================================================================
// gebied 4: Frostcap Peaks
// =====================================================================================================================
const skihut = (P) => {
  const l = I4, HOUT = '#b0715a', DAK = '#7a4fd0', S = (s, t, d = 0) => [s * (5.75 - 5.75 * t + 0.777 * d), -0.10 + 7.10 * t + 0.63 * d];   // punt op het dakvlak: s = kant, t 0..1 omhoog, d = naar buiten
  P.vorm(blok(2.55, 2.6, 3.5, 6.9), '#7a82a8', { ink: 0.075, lijn: l, diep: 0.24 }); for (const [x, y] of [[2.62, 6.2], [3.0, 5.7], [2.62, 5.2]]) P.lijn([[x, y], [x + 0.45, y]], 0.045, '#525a86'); P.vorm(blok(2.42, 6.62, 3.63, 6.95), '#8d95ba', { ink: 0.07, lijn: l, schaduw: false }); P.vorm([[2.35, 6.92], [2.45, 7.28], [3.0, 7.48], [3.55, 7.3], [3.72, 6.95], [3.4, 6.82], [3.0, 6.9], [2.7, 6.8]], SN, { ink: 0.065, lijn: SNL, schaduw: SNS });
  // gevel van liggende stammen
  const g = hoekig([[-5.2, V], [-5.2, 0.35], [0, 6.75], [5.2, 0.35], [5.2, V]]); P.vorm(g, HOUT, { ink: 0, schaduw: false });
  P.binnen(g, (Q) => {
    for (let i = 0; i < 10; i++) { const y = 0.62 + i * 0.66; Q.vlek(blok(-6, y, 6, y + 0.18), donker(HOUT, 0.34)); Q.vlek(blok(-6, y + 0.52, 6, y + 0.62), lichter(HOUT, 0.22)); Q.lijn([[-6, y], [6, y]], 0.05, donker(HOUT, 0.75)); for (let k = 0; k < 3; k++) { const x = -3.6 + ((i * 2.7 + k * 3.1) % 7.4); Q.lijn([[x, y + 0.36], [x + 0.5 + 0.2 * k, y + 0.35]], 0.035, donker(HOUT, 0.45)); } }
    Q.vlek(blok(-6, V, 6, 0.60), '#7a82a8'); for (let i = 0; i < 12; i++) Q.vorm(eiv(-5.0 + i * 0.92, 0.12 + 0.08 * (i % 2), 0.44, 0.36), i % 3 ? '#8e97bd' : '#a3abcc', { ink: 0.05, lijn: '#525a86', schaduw: false });
    for (const s of [-1, 1]) Q.vlek(hoekig([S(s, -0.1, -0.1), S(s, 1.1, -0.1), S(s, 1.1, s < 0 ? -0.95 : -0.65), S(s, -0.1, s < 0 ? -0.95 : -0.65)]), donker(HOUT, 0.55));   // slagschaduw van het dak
  });
  P.lijn([[-5.2, V], [-5.2, 0.3]], 0.06, l); P.lijn([[5.2, V], [5.2, 0.3]], 0.06, l);
  // luiken en vierkant raam
  { const x = 1.95, y = 1.78; P.stip(x, y, 1.25, 1.1, '#ffcf6a', 0, 0.18); P.vorm(blok(x - 0.72, y - 0.68, x + 0.72, y + 0.68), '#8a4f4a', { ink: 0.065, lijn: l, schaduw: false }); P.vorm(blok(x - 0.56, y - 0.52, x + 0.56, y + 0.52), GL, { ink: 0.05, lijn: l, schaduw: '#ffb23e', diep: 0.13 }); P.vlek(hoekig([[x - 0.45, y - 0.05], [x - 0.45, y + 0.42], [x - 0.1, y + 0.42]]), '#fff4c2'); P.lijn([[x, y - 0.5], [x, y + 0.5]], 0.09, l); P.lijn([[x - 0.54, y + 0.06], [x + 0.54, y + 0.06]], 0.09, l);
    for (const s of [-1, 1]) { P.vorm(blok(x + s * 0.98 - 0.27, y - 0.68, x + s * 0.98 + 0.27, y + 0.68), '#2f9c96', { ink: 0.06, lijn: l, schaduw: false }); for (const q of [-0.4, -0.14, 0.12, 0.38]) P.lijn([[x + s * 0.98 - 0.16, y + q], [x + s * 0.98 + 0.16, y + q]], 0.05, '#1f6c78'); }
    P.vorm([[x - 1.0, y - 0.86], [x - 0.8, y - 0.58], [x - 0.2, y - 0.5], [x + 0.4, y - 0.56], [x + 0.85, y - 0.56], [x + 1.0, y - 0.86], [x, y - 0.94]], SN, { ink: 0.055, lijn: SNL, schaduw: SNS }); }
  deur(P, -0.95, 0.12, 0.8, 2.25, '#3f7ec0', { lijn: l, kozijn: '#8a4f4a', stoep: '#c9d3ee' });
  // lampje naast de deur
  P.stip(0.42, 2.0, 0.42, 0.42, '#ffcf6a', 0, 0.25); P.lijn([[0.42, 2.42], [0.42, 2.2]], 0.05, l); P.vorm(blok(0.29, 1.8, 0.55, 2.14), GL, { ink: 0.05, lijn: l, schaduw: false }); P.vorm(hoekig([[0.2, 2.13], [0.42, 2.34], [0.64, 2.13]]), '#5a4a90', { ink: 0.04, lijn: l, schaduw: false });
  // zolderraam en balkon
  raam(P, 0, 4.66, 0.46, { lijn: l, kozijn: '#8a4f4a' });
  P.vlek(blok(-1.95, 2.92, 1.95, 3.12), donker(HOUT, 0.62), 0.8); for (let i = 0; i < 8; i++) { const x = -1.68 + i * 0.48; P.vorm(blok(x - 0.13, 3.34, x + 0.13, 3.92), '#c98a62', { ink: 0.045, lijn: l, schaduw: false }); P.stip(x, 3.63, 0.05, 0.07, '#7a4440'); } P.lijn([[-1.98, 3.26], [1.98, 3.26]], 0.24, '#9a5a4a', { ink: 0.055, lijn: l, schaduw: false }); P.lijn([[-1.9, 3.95], [1.9, 3.95]], 0.13, '#9a5a4a', { ink: 0.05, lijn: l, schaduw: false }); P.vorm([[-2.0, 4.0], [-1.7, 4.2], [-0.8, 4.14], [0.2, 4.2], [1.2, 4.13], [1.8, 4.2], [2.0, 4.0], [1.0, 3.98], [-0.6, 4.0]], SN, { ink: 0.05, lijn: SNL, schaduw: false });
  // dak: ijspegels, windveren, pak sneeuw
  pegels(P, [[...S(-1, 0.17, -0.25), 0.85, 0.13], [...S(-1, 0.29, -0.25), 0.55, 0.11], [...S(-1, 0.42, -0.25), 0.8, 0.13], [...S(1, 0.44, -0.25), 0.6, 0.12], [...S(1, 0.31, -0.25), 0.95, 0.14], [...S(1, 0.19, -0.25), 0.55, 0.11]]);
  for (const s of [1, -1]) { P.vorm(hoekig([S(s, 0.03, -0.34), S(s, 1.10, -0.34), S(s, 1.10, 0.20), S(s, 0.0, 0.20)]), DAK, { ink: 0.075, lijn: l, schaduw: false }); P.lijn([S(s, 0, -0.18), S(s, 1.07, -0.18)], 0.09, s < 0 ? lichter(DAK, 0.3) : donker(DAK, 0.35)); }
  P.vorm([S(-1, 0.0, 0.10), S(-1, -0.03, 0.62), S(-1, 0.10, 1.05), S(-1, 0.32, 0.98), S(-1, 0.55, 1.12), S(-1, 0.8, 0.96), [-0.75, 7.62], [0.05, 7.98], [0.85, 7.55], S(1, 0.76, 1.0), S(1, 0.52, 1.10), S(1, 0.3, 0.95), S(1, 0.08, 1.08), S(1, -0.05, 0.6), S(1, 0.01, 0.10), S(1, 0.10, 0.22), S(1, 0.18, -0.08), S(1, 0.27, 0.16), S(1, 0.42, 0.10), S(1, 0.52, -0.14), S(1, 0.62, 0.14), S(1, 0.8, 0.08), [0.62, 6.75], [0.1, 6.42], [-0.45, 6.72], S(-1, 0.8, 0.12), S(-1, 0.68, -0.12), S(-1, 0.57, 0.14), S(-1, 0.4, 0.12), S(-1, 0.30, -0.12), S(-1, 0.2, 0.14), S(-1, 0.09, 0.20)], SN, { ink: 0.08, lijn: SNL, schaduw: SNS, diep: 0.05, kant: [-0.2, 0.85] });
  // ski's tegen de gevel
  for (const [x, c, d] of [[-3.45, '#ff9a36', 0], [-3.02, '#2fc0cc', 0.1]]) { P.lijn([[x, V + 0.1], [x + 0.30, 1.4 + d], [x + 0.52, 2.35 + d], [x + 0.44, 2.72 + d]], [0.2, 0.2, 0.12], c, { ink: 0.045, lijn: l, schaduw: false }); P.lijn([[x + 0.14, 0.72], [x + 0.36, 0.68]], 0.12, donker(c, 0.7)); }
  hoop(P, -5.5, 1.35, 0.85); hoop(P, 3.75, 0.95, 0.42); hoop(P, 5.55, 1.5, 0.9);
};

const iglo = (P) => {
  const l = I4, YS = '#cddcf8', VG = '#8ea6dc';
  const koepelIjs = (x, r, n, licht) => {
    const v = []; for (let k = 0; k <= 12; k++) { const a = PI - k / 12 * PI; v.push([x + cos(a) * r, sin(a) * r * 0.98]); } v.push([x + r, V, 1], [x - r, V, 1]); v[0][2] = v[12][2] = 0; P.vorm(v, YS, { ink: 0, schaduw: '#a3b8e8', diep: 0.13 });
    P.binnen(v, (Q) => { const pt = (t, a) => [x + cos(a) * cos(t * PI / 2) * r, sin(t * PI / 2) * r * 0.98 - 0.05 * r * sin(a) * cos(t * PI / 2)]; for (const [k, j, c] of licht) { const N = n - k, a0 = (j + 0.5 * (k % 2)) / N * PI, a1 = a0 + PI / N; Q.vlek(hoekig([pt(k / 5, a0), pt((k + 1) / 5, a0), pt((k + 1) / 5, a1), pt(k / 5, a1)]), c); }
      for (let k = 1; k < 5; k++) Q.lijn(Array.from({ length: 13 }, (_, i) => pt(k / 5, i / 12 * PI)), 0.06, VG); for (let k = 0; k < 5; k++) { const N = n - k; for (let j = 0; j <= N; j++) { const a = (j + 0.5 * (k % 2)) / N * PI; if (a > PI) continue; Q.lijn([pt(k / 5, a), pt((k + 1) / 5, a)], 0.055, VG); } } });
    P.rand(v, 0.08, l);
  };
  // schoorsteen met hoedje, vlag
  P.vorm(hoekig([[0.28, 3.8], [0.30, 6.1], [1.12, 6.1], [1.12, 3.8]]), '#7a82a8', { ink: 0.07, lijn: l, diep: 0.25 }); hoed(P, 0.7, 6.0, 1.2, 0.85, '#8a5ae0', { ink: 0.07, lijn: l, mat: 1 }); muts(P, 0.7, 6.0, 1.2, 0.85, 1.12, [0.18, 0.32, 0.2], 0.06);
  P.lijn([[-6.55, V], [-6.45, 5.7]], 0.17, '#9a6458', { ink: 0.055, lijn: l, schaduw: false }); P.rond(-6.45, 5.78, 0.16, 0.16, '#ffcf4e', { ink: 0.045, lijn: l, schaduw: false }); P.vorm([[-6.34, 5.5, 1], [-5.7, 5.42], [-5.2, 5.18], [-4.5, 5.12, 1], [-5.2, 4.72], [-5.75, 4.6], [-6.36, 4.42, 1]], '#ff7e6a', { ink: 0.065, lijn: l, diep: 0.2 }); P.rond(-5.78, 5.0, 0.2, 0.2, '#ffe9c4', { ink: 0, schaduw: false });
  koepelIjs(4.75, 2.7, 6, [[0, 3, '#dfeafd'], [1, 2, '#bccdf2'], [2, 1, '#dfeafd']]); muts(P, 4.75, 0, 2.7, 2.65, 0.92, [0.3, 0.6, 0.3]);
  koepelIjs(-1.4, 5.0, 9, [[0, 1, '#bccdf2'], [0, 7, '#e0ebfd'], [1, 0, '#b9caf0'], [1, 5, '#e0ebfd'], [1, 7, '#e0ebfd'], [2, 1, '#bccdf2'], [2, 4, '#e0ebfd'], [2, 6, '#dfeafd'], [3, 1, '#bccdf2'], [0, 2, '#b4c6ee']]); muts(P, -1.4, 0, 5.0, 4.9, 0.86, [0.35, 0.8, 0.45, 0.95, 0.4], 0.08);
  raam(P, 1.45, 2.0, 0.5, { lijn: l, kozijn: '#9db4e6', sneeuw: 1 });
  // gang
  const x = -2.0; P.vorm(boog(x, V, 2.05, 3.05), '#dbe7fc', { ink: 0.08, lijn: l, schaduw: '#a9bdea', diep: 0.1 }); for (let j = 1; j < 9; j++) { const a = j / 9 * PI; P.lijn([[x + cos(a) * 1.35, 0.72 + sin(a) * 1.3], [x + cos(a) * 1.98, 0.72 + sin(a) * 1.95]], 0.055, VG); } for (const s of [-1, 1]) P.lijn([[x + s * 1.35, 0.5], [x + s * 2.0, 0.5]], 0.055, VG);
  P.vorm(boog(x, V, 1.3, 2.35), '#53408c', { ink: 0.07, lijn: l, schaduw: false }); P.vorm(boog(x + 0.05, V, 1.0, 1.95), '#ffb648', { ink: 0, schaduw: false }); P.vorm(boog(x + 0.05, V, 0.68, 1.5), '#ffe08a', { ink: 0, schaduw: false }); P.vlek([[x - 1.15, V], [x - 0.6, 0.14], [x + 0.7, 0.14], [x + 1.2, V]], '#c98a86');
  P.vorm([[x - 1.62, 1.85], [x - 1.35, 2.35], [x - 0.7, 2.78], [x + 0.05, 2.95], [x + 0.8, 2.76], [x + 1.4, 2.32], [x + 1.68, 1.8], [x + 1.4, 1.75], [x + 1.1, 2.12], [x + 0.6, 2.2], [x + 0.35, 2.48], [x - 0.1, 2.46], [x - 0.4, 2.2], [x - 0.75, 2.3], [x - 1.15, 1.98], [x - 1.4, 1.62]], SN, { ink: 0.065, lijn: SNL, schaduw: SNS, diep: 0.12, kant: [-0.2, 0.8] }); pegels(P, [[x - 0.62, 2.0, 0.5, 0.1], [x + 0.55, 2.05, 0.38, 0.09], [x + 0.85, 1.9, 0.6, 0.1]]);
  // sleetje
  P.lijn([[2.35, 0.32], [3.7, 0.32], [4.15, 0.46], [4.2, 0.78]], 0.10, '#c2483e', { ink: 0.04, lijn: l, schaduw: false }); for (const q of [2.7, 3.55]) P.lijn([[q, 0.34], [q, 0.66]], 0.09, '#9a6458', { ink: 0.035, lijn: l, schaduw: false }); P.lijn([[2.3, 0.72], [3.95, 0.72]], 0.13, '#d99a66', { ink: 0.045, lijn: l, schaduw: false });
  hoop(P, -5.7, 1.15, 0.62); hoop(P, 1.55, 0.95, 0.5); hoop(P, 3.4, 1.3, 0.24); hoop(P, 6.75, 1.05, 0.62);
};

const ijstoren = (P) => {
  const l = I4, ST = '#d6d9fb', HT = '#a86a78';
  // steel van het bijgebouw en van de toren
  const steel = [[-3.0, V, 1], [-2.75, 0.2], [-2.2, 0.9], [-1.85, 2.4], [-1.72, 4.4], [-1.85, 5.6], [-2.3, 6.7, 1], [2.3, 6.7, 1], [1.85, 5.6], [1.72, 4.4], [1.85, 2.4], [2.2, 0.9], [2.75, 0.2], [3.0, V, 1]]; P.vorm(steel, ST, { ink: 0, schaduw: '#a9aee6', diep: 0.17 });
  P.binnen(steel, (Q) => { for (const [x, y, h] of [[-1.35, 1.2, 1.6], [-1.2, 4.7, 1.2], [0.4, 0.4, 1.4], [0.55, 2.5, 0.8], [1.15, 1.9, 1.3]]) Q.lijn([[x, y], [x * 0.93, y + h * 0.5], [x * 0.94, y + h]], 0.05, '#aab0e4', { punt: 1 }); Q.vlek([[-2.4, 6.3], [0, 5.92], [2.4, 6.3], [2.4, 7], [-2.4, 7]], '#8f92d4'); }); P.rand(steel, 0.08, l);
  // trap: eerste slag rechtsom, verdwijnt achter de toren, tweede slag naar het bovendeurtje
  const trede = (x, y, w) => { P.vorm(blok(x - w, y - 0.16, x + w, y + 0.04), HT, { ink: 0.05, lijn: l, schaduw: false }); P.vorm([[x - w * 1.05, y + 0.02], [x - w * 0.7, y + 0.17], [x + w * 0.1, y + 0.19], [x + w * 0.85, y + 0.14], [x + w * 1.05, y + 0.02]], SN, { ink: 0.04, lijn: SNL, schaduw: false }); };
  const leuning = (a, b, n) => { for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; P.lijn([[x, y], [x, y + 0.72]], 0.07, HT, { ink: 0.025, lijn: l, schaduw: false }); } P.lijn([[a[0], a[1] + 0.72], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.62], [b[0], b[1] + 0.72]], 0.055, '#ffb454', { ink: 0.025, lijn: l, schaduw: false }); };
  for (let i = 0; i < 4; i++) trede(1.0 + i * 0.47, 0.5 + i * 0.42, 0.36 - i * 0.03); leuning([1.0, 0.6], [2.35, 1.8], 2);
  deur(P, 0.98, 4.86, 0.4, 1.12, '#e0708a', { lijn: l, kozijn: '#8a5a86', kaal: 1 }); for (let i = 0; i < 7; i++) trede(-1.95 + i * 0.42, 3.0 + i * 0.29, 0.31); trede(1.12, 4.8, 0.62); leuning([-1.9, 3.08], [0.5, 4.75], 4);
  raam(P, -0.72, 5.3, 0.4, { lijn: l, kozijn: '#8a5a86', sneeuw: 0 }); deur(P, -0.75, 0.10, 0.78, 2.15, '#8a5ac0', { lijn: l, kozijn: '#8a5a86', stoep: '#c9d3ee' });
  // grote hoed met lamellen, ijspegels en sneeuw
  pegels(P, [[-4.6, 6.55, 1.0], [-4.05, 6.5, 0.6, 0.12], [-3.45, 6.48, 1.45, 0.17], [-2.75, 6.42, 0.75, 0.13], [2.7, 6.42, 0.9, 0.14], [3.35, 6.48, 0.55, 0.12], [3.95, 6.5, 1.35, 0.17], [4.6, 6.55, 0.75, 0.13]]);
  hoed(P, 0, 6.85, 5.2, 2.9, '#4f92ea', { lijn: l, mat: 1, lam: [1.95, 0.95, '#b69af0'] }); muts(P, 0, 6.85, 5.2, 2.9, 1.17, [0.45, 1.0, 0.5, 1.15, 0.6, 0.4], 0.085);
  // bijgebouw
  const b = [[3.0, V, 1], [3.12, 0.6], [3.2, 2.3, 1], [5.6, 2.3, 1], [5.68, 0.6], [5.8, V, 1]]; P.vorm(b, '#e4e2fd', { ink: 0.075, lijn: l, schaduw: '#b2b2e8', diep: 0.17 }); raam(P, 4.4, 1.18, 0.42, { lijn: l, kozijn: '#8a5a86', sneeuw: 1 }); pegels(P, [[2.75, 2.12, 0.62, 0.11], [3.3, 2.08, 0.42, 0.1], [5.75, 2.1, 0.75, 0.12]]);
  hoed(P, 4.4, 2.35, 2.3, 1.6, '#f07ab8', { lijn: l, mat: 1, ink: 0.075 }); muts(P, 4.4, 2.35, 2.3, 1.6, 1.12, [0.3, 0.62, 0.3], 0.07);
  hoop(P, -3.35, 1.55, 0.8); hoop(P, 2.75, 0.75, 0.42); hoop(P, 6.2, 1.05, 0.6);
};

/** krans van een naaldboom: top (x, y), halve breedte r, hoogte h, n lobben onderaan; w = hoeveel sneeuw (0..1) */
const krans = (P, x, y, r, h, n, c, w, seed = 0) => {
  const onder = []; for (let k = 0; k < n; k++) { const t = 1 - (k + 0.5) / n * 2, yy = y - h + (1 - t * t) * -0.10 * h; onder.push([x + r * (t + 0.78 / n), yy + 0.02 * h], [x + r * (t - 0.1 / n), yy - 0.10 * h * (1 + 0.3 * sin(k * 2.3 + seed))]); if (k < n - 1) onder.push([x + r * (t - 1 / n), yy + 0.13 * h, 1]); }
  const v = [[x, y, 1], [x + r * 0.30, y - h * 0.42], [x + r * 0.62, y - h * 0.74], [x + r * 1.04, y - h * 0.94], ...onder.slice(1), [x - r * 1.04, y - h * 0.94], [x - r * 0.62, y - h * 0.74], [x - r * 0.30, y - h * 0.42]]; P.vorm(v, c, { ink: 0, schaduw: donker(c, 0.42), diep: 0.17, kant: [-0.8, 0.45] });
  P.binnen(v, (Q) => { for (let k = 0; k < n; k++) { const t = -0.8 + 1.6 * k / (n - 1); Q.lijn([[x + r * t * 0.72, y - h * 0.72], [x + r * t * 0.94, y - h * 0.98]], 0.055, donker(c, 0.55), { punt: 1 }); } });
  P.rand(v, 0.08, I4); if (!w) return; const q = w; P.vorm([[x, y + 0.10], [x + r * 0.27, y - h * 0.34], [x + r * 0.60 * q + r * 0.1, y - h * 0.66 * q - h * 0.02], [x + r * 0.92 * q, y - h * 0.86 * q], [x + r * 0.74 * q, y - h * 0.98 * q], [x + r * 0.48 * q, y - h * 0.76 * q], [x + r * 0.26 * q, y - h * 0.98 * q], [x + r * 0.02, y - h * 0.72 * q], [x - r * 0.22 * q, y - h * 1.04 * q], [x - r * 0.46 * q, y - h * 0.76 * q], [x - r * 0.76 * q, y - h * 0.96 * q], [x - r * 0.92 * q, y - h * 0.84 * q], [x - r * 0.60 * q - r * 0.1, y - h * 0.62 * q], [x - r * 0.27, y - h * 0.32]], SN, { ink: 0.065, lijn: SNL, schaduw: SNS, diep: 0.17 });
};
const sneeuwden = (P) => {
  P.vorm([[-0.62, V, 1], [-0.42, 0.3], [-0.34, 2.2], [0.34, 2.2], [0.42, 0.3], [0.62, V, 1]], '#7a62a8', { ink: 0.08, lijn: I4, diep: 0.3 }); P.lijn([[-0.1, 0.1], [-0.08, 0.9]], 0.05, '#54427e', { punt: 1 });
  krans(P, 0.02, 4.4, 2.5, 2.9, 6, '#3f7cc4', 0.86, 0); krans(P, 0.06, 6.0, 2.05, 2.65, 5, '#2b938c', 0.84, 1); krans(P, 0.10, 7.6, 1.6, 2.5, 4, '#3f7cc4', 0.84, 2); krans(P, 0.14, 9.15, 1.15, 2.4, 3, '#2b938c', 0.8, 3); hoop(P, 0.1, 1.15, 0.42);
};
const sneeuwspar = (P) => {
  P.vorm([[-0.42, V, 1], [-0.28, 0.4], [-0.24, 1.6], [0.24, 1.6], [0.28, 0.4], [0.42, V, 1]], '#7a62a8', { ink: 0.07, lijn: I4, diep: 0.3 });
  for (let i = 0; i < 5; i++) krans(P, 0.03 * sin(i * 2), 2.95 + i * 1.28, 1.62 - i * 0.24, 2.15 - i * 0.05, 5 - (i >> 1), i % 2 ? '#4a8ad2' : '#3b72bc', 0.78, i); hoop(P, -0.05, 0.8, 0.32);
};
const ijslicht = (P) => {
  const l = I4; P.stip(0, 2.22, 0.78, 0.78, '#ffd56a', 0, 0.20); P.lijn([[0, V + 0.2], [0.02, 1.0], [0, 1.95]], [0.25, 0.19, 0.17], '#7a62a8', { ink: 0.045, lijn: l }); P.lijn([[-0.34, 1.42], [0, 1.52], [0.34, 1.42]], 0.09, '#7a62a8', { ink: 0.035, lijn: l, schaduw: false });
  const g = hoekig([[-0.25, 1.88], [-0.37, 2.58], [0.37, 2.58], [0.25, 1.88]]); P.vorm(g, '#b9d8ff', { ink: 0, schaduw: '#86aeee', diep: 0.2 }); P.vlek([[-0.02, 2.5], [0.15, 2.2], [0.1, 1.98], [-0.1, 1.98], [-0.16, 2.2]], '#ff9f3a'); P.vlek([[0.0, 2.36], [0.08, 2.15], [0.0, 2.0], [-0.09, 2.13]], '#fff0a0'); P.lijn([[-0.13, 1.88], [-0.19, 2.58]], 0.03, '#7ea2e2'); P.lijn([[0.13, 1.88], [0.19, 2.58]], 0.03, '#7ea2e2'); P.lijn([[-0.29, 2.42], [-0.26, 2.15]], 0.05, '#ffffff'); P.rand(g, 0.05, l); P.lijn([[-0.3, 1.88], [0.3, 1.88]], 0.10, '#8a72b8', { ink: 0.035, lijn: l, schaduw: false });
  pegels(P, [[-0.42, 2.56, 0.34, 0.06], [0.44, 2.56, 0.27, 0.055], [0.3, 2.56, 0.16, 0.045]]); P.vorm([[-0.55, 2.52], [-0.48, 2.74], [-0.2, 2.92], [0.12, 2.93], [0.44, 2.76], [0.57, 2.53], [0.38, 2.49], [0.2, 2.56], [0.02, 2.47], [-0.18, 2.56], [-0.38, 2.48]], SN, { ink: 0.05, lijn: SNL, schaduw: SNS }); hoop(P, 0.02, 0.6, 0.3, 0.05);
};
const sneeuwhoop = (P) => {
  const l = I4; P.lijn([[-0.42, 0.2], [-0.55, 0.95], [-0.72, 1.28], [-0.98, 1.52]], [0.13, 0.10, 0.05], '#7a62a8', { ink: 0.035, lijn: l, schaduw: false }); P.lijn([[-0.55, 0.92], [-0.36, 1.2], [-0.2, 1.46]], [0.08, 0.07, 0.04], '#7a62a8', { ink: 0.035, lijn: l, schaduw: false }); P.vorm([[-0.86, 1.36], [-0.74, 1.42], [-0.6, 1.24], [-0.52, 1.10], [-0.62, 1.10], [-0.74, 1.24]], SN, { ink: 0.035, lijn: SNL, schaduw: false }); for (const [x, y] of [[-0.99, 1.53], [-0.2, 1.48], [-0.34, 1.08]]) P.rond(x, y, 0.075, 0.075, '#ff5a6a', { ink: 0.03, lijn: l, schaduw: false });
  hoop(P, 0.98, 0.66, 0.42, 0.055); P.vorm([[-1.32, V, 1], [-1.3, -0.08], [-1.02, 0.22], [-0.62, 0.42], [-0.2, 0.66], [0.25, 0.64], [0.62, 0.42], [0.95, 0.24], [1.2, 0.0], [1.22, V, 1]], SN, { ink: 0.055, lijn: SNL, schaduw: SNS, diep: 0.25, kant: [-0.45, 0.6] }); P.lijn([[-0.75, 0.16], [-0.45, 0.3], [-0.2, 0.36]], 0.04, SNS, { punt: 1 }); P.stip(0.62, 0.08, 0.05, 0.03, '#ffffff');
};
const spriet = (P, x, a, h, w, c, l, i = 0.032) => { const X = x + sin(a) * h, Y = cos(a) * h, m = 0.5, nx = cos(a) * w, ny = -sin(a) * w; P.vorm([[x - w, V * 0.35, 1], [x + sin(a) * h * m * 0.6 - nx, Y * m - ny], [X, Y, 1], [x + sin(a) * h * m * 0.6 + nx, Y * m + ny], [x + w, V * 0.35, 1]], c, { ink: i, lijn: l, schaduw: false }); };
const ijspol = (P) => { for (const [x, a, h, c] of [[-0.16, -0.62, 0.42, '#a8ccf8'], [0.18, 0.66, 0.44, '#a8ccf8'], [-0.10, -0.34, 0.56, '#d6e8ff'], [0.12, 0.36, 0.6, '#c2dcff'], [0.0, 0.02, 0.68, '#e6f1ff']]) spriet(P, x, a, h, 0.06, c, '#5a74b8'); hoop(P, 0, 0.45, 0.13, 0.036); };

// =====================================================================================================================
// gebied 5: Ember Hollow
// =====================================================================================================================
const B1 = '#66708f', B2 = '#7f7092', B3 = '#5a4280', ROOD = '#c43c4a';
const vlam = (P, x, y, h, k) => { const f = (s, c) => P.vlek([[x - 0.42 * s, y + 0.1 * s], [x - 0.5 * s, y + 0.42 * s], [x - 0.24 * s, y + 0.72 * s], [x - 0.2 * s, y + 1.02 * s, 1], [x + 0.02 * s, y + 0.8 * s], [x + 0.10 * s, y + 1.3 * s, 1], [x + 0.34 * s, y + 0.82 * s], [x + 0.36 * s, y + 0.62 * s], [x + 0.5 * s, y + 0.4 * s], [x + 0.4 * s, y + 0.08 * s], [x, y - 0.02 * s]], c); f(h, k[0]); f(h * 0.66, k[1]); f(h * 0.36, k[2]); };
const smidse = (P) => {
  const l = I5;
  // schoorsteen met vuurgloed
  P.stip(3.5, 9.0, 1.05, 0.75, '#ff9a3a', 0, 0.22); vlam(P, 3.5, 8.7, 0.72, ['#ff7a34', '#ffb23e', '#fff0a0']); P.vorm(hoekig([[2.72, 5.6], [2.86, 8.6], [4.14, 8.6], [4.28, 5.6]]), B1, { ink: 0.08, lijn: l, diep: 0.26 }); for (const [x, y, w] of [[2.9, 8.05, 0.6], [3.5, 7.55, 0.65], [2.85, 7.1, 0.7]]) P.lijn([[x, y], [x + w, y]], 0.05, donker(B1, 0.6)); P.vorm(blok(2.62, 8.45, 4.38, 8.86), '#7a5a92', { ink: 0.075, lijn: l, diep: 0.25 });
  // muur van basaltblokken
  const m = blok(-4.75, V, 4.75, 5.2); P.vorm(m, '#43305e', { ink: 0, schaduw: false });
  const steen = (Q, x, y, w, h, c, i) => { Q.vorm([[x + 0.10, y + 0.05], [x + w * 0.5, y + 0.03], [x + w - 0.10, y + 0.05], [x + w - 0.04, y + h * 0.5], [x + w - 0.10, y + h - 0.06], [x + w * 0.5, y + h - 0.04], [x + 0.10, y + h - 0.06], [x + 0.04, y + h * 0.5]], c, { ink: i, lijn: l, schaduw: donker(c, 0.3), diep: 0.13 }); Q.lijn([[x + 0.2, y + h - 0.17], [x + w * 0.55, y + h - 0.16]], 0.055, lichter(c, 0.28), { punt: 1 }); };
  const T = [B1, '#727b9a', B2, B1, '#5d6686', B2, B1]; for (let k = 0; k < 6; k++) { const y = V + 0.02 + k * 0.93; let x = -4.75 - (k % 2 ? 0 : 0.2); for (let j = 0; x < 4.6; j++) { const w = Math.min(1.15 + 0.5 * Math.abs(sin(k * 3.1 + j * 1.9)), 4.75 + (k % 2 ? 0 : 0.2) - x); steen(P, x, y, w < 0.5 ? 0.5 : w, 0.93, T[(j * 3 + k * 2) % 7], 0.045); x += w; } }
  P.vlek(blok(-4.74, 4.5, 4.74, 5.25), '#2c1a48', 0.42);
  // vuurmond
  const x = -1.45; P.binnen(blok(-4.9, V, 4.9, 4.6), (Q) => Q.stip(x, 1.5, 2.95, 2.95, '#ff9a3a', 0, 0.18)); P.vorm(boog(x, V, 1.98, 3.95), '#8f7a9c', { ink: 0.085, lijn: l, diep: 0.1 }); for (let j = 1; j < 9; j++) { const a = j / 9 * PI; P.lijn([[x + cos(a) * 1.45, 1.65 + sin(a) * 1.42], [x + cos(a) * 1.94, 1.65 + sin(a) * 1.9]], 0.06, '#4a3264'); } for (const s of [-1, 1]) for (const y of [0.35, 1.05]) P.lijn([[x + s * 1.44, y], [x + s * 1.95, y]], 0.06, '#4a3264');
  const v = boog(x, V, 1.42, 3.38); P.vorm(v, '#7a2440', { ink: 0, schaduw: false }); P.binnen(v, (Q) => { Q.vlek(boog(x, V, 1.2, 2.95), '#c8402e'); vlam(Q, x - 0.62, 0.28, 1.35, ['#ff7a34', '#ffa83a', '#ffe27a']); vlam(Q, x + 0.66, 0.28, 1.2, ['#ff7a34', '#ffa83a', '#ffe27a']); vlam(Q, x, 0.22, 1.95, ['#ff8f36', '#ffc24a', '#fff3b0']); for (let j = 0; j < 7; j++) Q.stip(x - 1.2 + j * 0.4, 0.22 + 0.06 * (j % 2), 0.28, 0.2, j % 2 ? '#5a2a48' : '#e85a34'); }); P.rand(v, 0.08, l);
  P.lijn([[x - 1.4, 0.92], [x + 1.4, 0.92]], 0.10, '#3c2654', { ink: 0.02, lijn: l, schaduw: false }); for (const q of [-0.9, -0.3, 0.3, 0.9]) P.lijn([[x + q, V], [x + q, 1.2]], 0.10, '#3c2654', { ink: 0.02, lijn: l, schaduw: false }); P.vorm(blok(x - 2.2, V, x + 2.2, 0.06), '#9d8aa8', { ink: 0.065, lijn: l, schaduw: false });
  raam(P, 2.95, 3.0, 0.56, { lijn: l, kozijn: '#8a4f4a' });
  // uithangbord met hamer
  P.lijn([[-4.7, 3.95], [-5.95, 3.95]], 0.12, '#5a4280', { ink: 0.04, lijn: l, schaduw: false }); for (const q of [-5.75, -5.05]) P.lijn([[q, 3.9], [q, 3.55]], 0.045, l); P.vorm([[-6.0, 3.55], [-5.4, 3.62], [-4.82, 3.55], [-4.8, 3.0], [-4.86, 2.5], [-5.4, 2.42], [-5.98, 2.5], [-6.02, 3.0]], '#c98a52', { ink: 0.065, lijn: l, diep: 0.12 }); P.lijn([[-5.65, 2.7], [-5.25, 3.2]], 0.10, '#6a3a3e'); P.vorm(hoekig([[-5.52, 3.26], [-5.24, 3.46], [-4.98, 3.08], [-5.26, 2.9]]), '#d4dcee', { ink: 0.04, lijn: l, schaduw: false });
  // aambeeld op een stronk, emmer
  P.vorm([[2.0, V, 1], [2.12, 0.3], [2.1, 0.95, 1], [3.2, 0.95, 1], [3.18, 0.3], [3.3, V, 1]], '#a8674a', { ink: 0.07, lijn: l, diep: 0.22 }); P.lijn([[2.4, 0.1], [2.42, 0.65]], 0.045, '#6a3a3e', { punt: 1 }); P.vorm([[1.55, 1.62, 1], [2.05, 1.66, 1], [3.55, 1.66, 1], [3.52, 1.36, 1], [3.0, 1.28], [2.92, 1.1], [3.15, 0.93, 1], [2.15, 0.93, 1], [2.4, 1.1], [2.35, 1.3], [1.95, 1.4]], '#a9b4d2', { ink: 0.07, lijn: l, diep: 0.2 }); P.lijn([[2.1, 1.58], [3.35, 1.58]], 0.06, '#e6ecfa'); P.lijn([[2.75, 1.78], [3.35, 2.3]], 0.10, '#b0714e', { ink: 0.04, lijn: l, schaduw: false }); P.vorm(hoekig([[2.45, 1.72], [2.62, 2.04], [3.0, 1.84], [2.84, 1.68]]), '#7a84a6', { ink: 0.05, lijn: l, schaduw: false });
  P.vorm(hoekig([[3.95, V], [3.82, 0.72], [4.78, 0.72], [4.65, V]]), '#8a5a6e', { ink: 0.06, lijn: l, diep: 0.2 }); P.lijn([[3.88, 0.42], [4.72, 0.42]], 0.08, '#c8a05a'); for (const [q, w] of [[4.05, 0.2], [4.32, 0.24], [4.58, 0.19]]) P.rond(q, 0.74, w, w * 0.8, '#4a3264', { ink: 0.045, lijn: l, schaduw: false }); P.stip(4.33, 0.82, 0.08, 0.05, '#ff9a3a');
  hoed(P, 0, 5.4, 6.85, 2.85, ROOD, { lijn: l, sk: '#ffce62', lam: [4.7, 0.62, '#d9a56e'], st: [[-0.72, 0.42, 0.55], [-0.24, 0.40, 0.85], [0.06, 0.90, 0.6], [0.40, 0.46, 0.7], [0.80, 0.34, 0.45]] });
};
const theehuis = (P) => {
  const l = I5, MUUR = '#f3cba6', DK = '#8f3a5c', OR = '#f09a3e';
  for (const [x, h, c] of [[-5.0, 0.62, B1], [5.0, 0.62, B3], [-3.75, 0.98, B2], [3.75, 0.98, B1], [-2.5, 0.84, B1], [2.5, 0.84, B2]]) zuil(P, x, h, 0.68, c, { lijn: l }); 
  P.vorm(blok(-4.1, 0.86, 4.1, 1.16), '#a58a9e', { ink: 0.07, lijn: l, schaduw: false }); P.lijn([[-4.0, 1.09], [4.0, 1.09]], 0.05, '#cdb6c2');
  const m = hoekig([[-3.2, 1.14], [-3.2, 4.5], [3.2, 4.5], [3.2, 1.14]]); P.vorm(m, MUUR, { ink: 0, schaduw: donker(MUUR, 0.24), diep: 0.09 }); P.vlek(blok(-3.2, 3.6, 3.2, 4.5), '#8a4a62', 0.45); P.vlek(blok(-3.2, 1.14, 3.2, 1.72), '#d08a72'); P.lijn([[-3.2, 1.74], [3.2, 1.74]], 0.06, DK); P.rand(m, 0.08, l);
  for (const x of [-2.75, 2.75]) { P.vorm(blok(x - 0.22, 1.14, x + 0.22, 4.5), DK, { ink: 0.065, lijn: l, diep: 0.25 }); P.vorm(blok(x - 0.34, 1.12, x + 0.34, 1.4), OR, { ink: 0.05, lijn: l, schaduw: false }); }
  // schuifdeuren met rasterpapier in een rond portaal
  const d = eiv(-0.25, 2.42, 1.42, 1.36); P.stip(-0.25, 2.4, 1.95, 1.8, '#ffcf6a', 0, 0.2); P.vorm(eiv(-0.25, 2.42, 1.62, 1.55), '#8a4a42', { ink: 0.07, lijn: l, diep: 0.06 }); P.vorm(d, '#ffd982', { ink: 0, schaduw: '#ffb85a', diep: 0.1 }); P.binnen(d, (Q) => { for (const x of [-1.3, -0.95, -0.6, 0.1, 0.45, 0.8]) Q.lijn([[x, 1], [x, 4]], 0.05, '#a85a48'); for (const y of [1.75, 2.3, 2.85, 3.35]) Q.lijn([[-2, y], [1.5, y]], 0.05, '#a85a48'); Q.lijn([[-0.25, 1], [-0.25, 4]], 0.18, '#8a4a42'); Q.vlek(blok(-2, 0.9, 1.5, 1.42), '#8a4a42'); }); P.rand(d, 0.06, l); for (const q of [-0.42, -0.08]) P.stip(q, 2.3, 0.045, 0.12, '#ffcf4e');
  // theepot-bord, raampje
  raam(P, 2.02, 2.72, 0.36, { lijn: l, kozijn: '#8a4a42' });
  // traptreden
  for (const [y, w] of [[0.78, 1.25], [0.42, 1.55], [0.05, 1.85]]) { P.vorm(blok(-0.25 - w, V, -0.25 + w, y + 0.26), '#a58a9e', { ink: 0.06, lijn: l, schaduw: false }); P.lijn([[-0.2 - w, y + 0.19], [-0.3 + w, y + 0.19]], 0.05, '#cdb6c2'); }
  // bovenkamer
  P.vorm(hoekig([[-1.85, 5.0], [-1.75, 6.9], [1.75, 6.9], [1.85, 5.0]]), MUUR, { ink: 0.075, lijn: l, schaduw: donker(MUUR, 0.24), diep: 0.14 }); for (const x of [-1.2, 0, 1.2]) raam(P, x, 6.08, 0.3, { lijn: l, kozijn: '#8a4a42', gloed: 0 });
  // onderdak: hol gebogen met opwippende punten
  const D = [[-1.95, 5.72, 1], [-3.2, 5.12], [-4.9, 4.52], [-6.1, 4.58], [-6.45, 4.92, 1], [-6.3, 4.28], [-5.6, 4.02], [-3, 3.98], [0, 3.95], [3, 3.98], [5.6, 4.02], [6.3, 4.28], [6.45, 4.92, 1], [6.1, 4.58], [4.9, 4.52], [3.2, 5.12], [1.95, 5.72, 1]]; P.vorm(D, DK, { ink: 0, schaduw: donker(DK, 0.35), diep: 0.16 }); P.binnen(D, (Q) => { for (let j = -9; j <= 9; j++) Q.lijn([[j * 0.20, 5.8], [j * 0.36, 5.0], [j * 0.66, 4.1]], 0.055, donker(DK, 0.55)); Q.lijn([[-1.8, 5.55], [-3.1, 4.98], [-4.7, 4.42]], 0.10, lichter(DK, 0.35), { punt: 1 }); Q.lijn([[-7, 4.75], [-6.3, 4.22], [-5.5, 4.1], [0, 4.04], [5.5, 4.1], [6.3, 4.22], [7, 4.75]], 0.24, OR); }); P.rand(D, 0.08, l); P.vorm(blok(-2.05, 5.58, 2.05, 5.8), OR, { ink: 0.06, lijn: l, schaduw: false });
  // hoed met gouden knop
  P.vorm([[-0.2, 8.4, 1], [-0.34, 8.75], [-0.16, 9.02], [0, 9.38, 1], [0.16, 9.02], [0.34, 8.75], [0.2, 8.4, 1]], '#ffcf5a', { ink: 0.06, lijn: l, schaduw: '#e8963a' }); hoed(P, 0, 7.05, 3.4, 1.55, ROOD, { lijn: l, sk: '#ffdcb4', lam: [1.75, 0.42, '#e8b088'], st: [[-0.62, 0.4, 0.36], [-0.12, 0.45, 0.46], [0.42, 0.42, 0.4], [0.12, 0.92, 0.3], [0.8, 0.3, 0.26]] });
  for (const [x, c, r] of [[-5.55, '#ffcf5a', 0.5], [-4.05, '#ff9a5a', 0.44], [4.05, '#ff9a5a', 0.44], [5.55, '#ffcf5a', 0.5]]) lampion(P, x, 3.02, r, c, 0.62 + (0.5 - r) * 0.8, l);
};
const zuilenhuis = (P) => {
  const l = I5, st = '#f5c9a0'; const z = (x, h, r, c) => zuil(P, x, h, r, c, { lijn: l });
  z(1.3, 7.9, 1.2, B1); hoed(P, 1.3, 8.05, 2.65, 1.6, '#e88468', { lijn: l, sk: '#ffe6c4', lam: [1.15, 0.45, '#f0c08c'], st: [[-0.6, 0.42, 0.34], [-0.05, 0.5, 0.45], [0.55, 0.45, 0.36], [0.2, 0.95, 0.24]] });
  z(-2.1, 6.5, 1.15, B3); hoed(P, -2.1, 6.62, 2.15, 1.3, ROOD, { lijn: l, sk: st, lam: [1.1, 0.38, '#e0a878'], st: [[-0.5, 0.45, 0.28], [0.12, 0.6, 0.36], [0.66, 0.35, 0.24]] });
  z(-5.0, 2.6, 0.95, B1); hoed(P, -5.0, 2.72, 1.5, 0.95, '#f0964a', { lijn: l, sk: '#ffe6c4', lam: [0.9, 0.28, '#f3c890'], ink: 0.075, st: [[-0.4, 0.5, 0.2], [0.35, 0.45, 0.24]] });
  z(4.55, 3.4, 0.98, B3); hoed(P, 4.55, 3.52, 1.6, 1.0, ROOD, { lijn: l, sk: st, lam: [0.92, 0.3, '#e0a878'], ink: 0.075, st: [[-0.35, 0.5, 0.24], [0.4, 0.5, 0.2]] });
  z(-3.7, 4.6, 1.0, B2); z(3.05, 5.0, 1.05, B2); z(-0.45, 5.4, 1.12, B1); z(5.65, 1.8, 0.85, B1); z(2.25, 2.3, 0.95, B3); z(-4.35, 1.5, 0.85, B3);
  lava(P, [[1.0, 2.65], [0.82, 3.5], [1.02, 4.4], [0.92, 5.2]], [0.10, 0.08, 0.03]); lava(P, [[3.75, 0.0], [3.62, 1.4], [3.8, 2.6], [3.72, 3.3]], [0.11, 0.09, 0.03]); lava(P, [[-3.02, 0.0], [-3.1, 1.0], [-2.98, 1.9]], [0.09, 0.07, 0.02]);
  raam(P, 1.35, 6.2, 0.46, { lijn: l }); raam(P, -3.68, 3.35, 0.42, { lijn: l }); raam(P, -0.45, 3.75, 0.4, { lijn: l }); deur(P, -0.5, 0.14, 0.82, 2.3, '#d0744a', { lijn: l, kozijn: '#a58a9e', stenen: 1, stoep: '#a58a9e' });
  // balkonnetje op de rechter zuil + lampions aan een arm
  P.lijn([[3.9, 4.5], [5.1, 4.98], [6.35, 4.85], [6.6, 4.62]], [0.2, 0.15, 0.09], '#7a4a86', { ink: 0.05, lijn: l, schaduw: false }); lampion(P, 5.15, 4.0, 0.33, '#ff9a5a', 0.68, l); lampion(P, 6.25, 3.72, 0.44, '#ffcf5a', 0.75, l);
  for (const [x, y, r] of [[-5.75, 0.05, 0.3], [6.55, 0.02, 0.32], [1.05, 0.0, 0.26]]) P.vorm(hoekig([[x - r * 1.3, V], [x - r * 1.1, y + r * 0.5], [x - r * 0.2, y + r], [x + r * 0.9, y + r * 0.6], [x + r * 1.3, V]]), B2, { ink: 0.055, lijn: l, diep: 0.25 });
};
const basaltrots = (P) => {
  const l = I5, z = (x, h, r, c) => zuil(P, x, h, r, c, { lijn: l }); z(0.3, 8.4, 1.1, B3); hoed(P, 0.3, 8.55, 2.3, 1.4, ROOD, { lijn: l, ink: 0.09, lam: [1.05, 0.42, '#d9a07a'], sk: '#f5c9a0', st: [[-0.5, 0.45, 0.34], [0.15, 0.55, 0.42], [0.68, 0.35, 0.26]] });
  z(-1.3, 6.2, 1.0, B1); hoed(P, -1.35, 6.32, 1.55, 0.95, '#e88468', { lijn: l, ink: 0.085, lam: [0.95, 0.3, '#f0c08c'], sk: '#ffe6c4', st: [[-0.35, 0.5, 0.24], [0.4, 0.5, 0.26]] }); z(-2.6, 3.6, 0.92, B3); z(2.9, 3.0, 0.88, B3); z(1.75, 5.6, 0.95, B1); z(-0.4, 3.4, 0.9, B2);
  lava(P, [[0.72, 0.0], [0.9, 1.7], [0.74, 3.0], [0.86, 4.4]], [0.13, 0.10, 0.04]); lava(P, [[0.86, 1.5], [1.15, 2.0], [1.22, 2.6]], [0.07, 0.06, 0.02]); lava(P, [[-1.62, 0.0], [-1.5, 0.9], [-1.6, 1.7]], [0.09, 0.07, 0.02]);
};
const gloeipaddo = (P) => {
  const l = I5, c = '#d9a878'; P.stip(-0.05, 3.55, 2.15, 0.95, '#ffb43a', 0, 0.15);
  P.lijn([[0.12, 0.85], [0.75, 1.25], [1.03, 1.7], [1.06, 2.3]], [0.36, 0.28, 0.25], c, { ink: 0.055, lijn: l }); P.stip(1.06, 2.2, 0.95, 0.5, '#ffb43a', 0, 0.18); P.vorm([[0.4, 2.3], [0.8, 2.12], [1.06, 2.08], [1.35, 2.12], [1.72, 2.3], [1.06, 2.4]], '#ffc04a', { ink: 0.045, lijn: l, schaduw: false }); hoed(P, 1.06, 2.36, 0.82, 0.62, ROOD, { lijn: l, ink: 0.06, sk: '#ffb45a', st: [[-0.35, 0.5, 0.13], [0.35, 0.5, 0.15]] });
  P.vorm([[-0.62, V, 1], [-0.42, 0.25], [-0.24, 1.2], [-0.2, 2.2], [-0.34, 3.5, 1], [0.26, 3.5, 1], [0.22, 2.4], [0.36, 1.3], [0.46, 0.4], [0.66, V, 1]], c, { ink: 0.07, lijn: l, diep: 0.3 }); P.lijn([[-0.12, 0.3], [0.02, 1.0], [0.02, 1.7]], 0.05, donker(c, 0.4), { punt: 1 }); P.vorm([[-0.42, 2.72], [0, 2.62], [0.4, 2.72], [0.36, 2.92], [0, 2.86], [-0.34, 2.92]], '#f0c898', { ink: 0.05, lijn: l, schaduw: false });
  const L = eiv(-0.05, 3.72, 1.66, 0.42); P.vorm(L, '#ffb03a', { ink: 0, schaduw: false }); P.binnen(L, (Q) => { Q.stip(-0.05, 3.55, 1.0, 0.26, '#ffdc74'); for (let j = -8; j <= 8; j++) Q.lijn([[-0.05 + j * 0.05, 3.42], [-0.05 + j * 0.24, 3.95]], 0.045, '#e87a34'); }); P.rand(L, 0.07, l);
  hoed(P, -0.05, 3.86, 1.88, 1.35, '#96385a', { lijn: l, sk: '#ffa63e', st: [[-0.58, 0.42, 0.24], [-0.05, 0.5, 0.34], [0.52, 0.45, 0.27], [0.22, 0.92, 0.2], [-0.4, 0.88, 0.15]] });
  for (const [x, y] of [[-1.2, 3.02], [0.62, 2.95], [-0.72, 2.55]]) P.stip(x, y, 0.055, 0.075, '#ffd86a');
};
const lampionpaal = (P) => {
  const l = I5, c = '#7a4a86'; P.lijn([[0, V + 0.2], [0.02, 1.6], [0, 3.05]], [0.27, 0.21, 0.18], c, { ink: 0.05, lijn: l }); P.lijn([[-1.35, 3.12], [-1.1, 2.94], [0, 3.16], [1.1, 2.94], [1.35, 3.12]], [0.08, 0.17, 0.08], c, { ink: 0.045, lijn: l, schaduw: false }); P.rond(0, 3.3, 0.13, 0.15, '#ffcf5a', { ink: 0.04, lijn: l, schaduw: false }); P.lijn([[-0.42, 3.06], [0, 2.66], [0.42, 3.06]], 0.09, c, { ink: 0.035, lijn: l, schaduw: false });
  lampion(P, -0.95, 2.18, 0.37, '#ff9a5a', 0.46, l); lampion(P, 0.95, 2.04, 0.43, '#ffcf5a', 0.55, l);
  for (const [x, h, r, k] of [[-0.32, 0.34, 0.24, B3], [0.34, 0.26, 0.24, B2], [0.02, 0.5, 0.29, B1]]) { P.vorm(hoekig([[x - r, V], [x - r, h], [x - r * 0.45, h + 0.05], [x + r * 0.45, h + 0.05], [x + r, h], [x + r, V]]), k, { ink: 0.045, lijn: l, schaduw: false }); P.vlek(hoekig([[x + r * 0.42, V], [x + r * 0.42, h - 0.06], [x + r * 0.9, h - 0.02], [x + r * 0.9, V]]), donker(k, 0.4)); P.lijn([[x - r * 0.75, h - 0.03], [x + r * 0.7, h - 0.03]], 0.05, lichter(k, 0.35)); }
};
const kolen = (P) => {
  const l = I5; P.stip(0.02, 0.34, 1.25, 0.66, '#ff9a3a', 0, 0.15); P.vlek([[-0.95, V * 0.6], [-0.85, 0.3], [-0.3, 0.66], [0.3, 0.72], [0.85, 0.35], [1.0, V * 0.6]], '#ff7a34'); P.vlek([[-0.7, -0.1], [-0.4, 0.4], [0.1, 0.52], [0.55, 0.3], [0.75, -0.1]], '#ffc24a');
  const kei = (x, y, r, c, a) => { const p = Array.from({ length: 7 }, (_, i) => { const t = a + i / 7 * 2 * PI, q = r * (0.92 + 0.13 * sin(i * 2.4 + a * 5)); return [x + cos(t) * q * 1.12, y + sin(t) * q * 0.9]; }), top = p.map(([X, Y]) => [x - r * 0.16 + (X - x) * 0.5, y + r * 0.22 + (Y - y) * 0.46]); P.vorm(hoekig(p), c, { ink: 0.05, lijn: l, schaduw: donker(c, 0.42), diep: 0.24 }); P.vlek(hoekig(top), lichter(c, 0.2)); P.lijn([[x + r * 0.5, y - r * 0.62], [x + r * 0.86, y - r * 0.25]], 0.045, '#ff9a4a', { punt: 1 }); };
  kei(-0.42, 0.60, 0.29, B2, 0.3); kei(0.2, 0.68, 0.36, B3, 0.9); kei(-0.8, 0.16, 0.42, B1, 0.1); kei(0.78, 0.18, 0.46, B1, 0.5); kei(-0.06, 0.20, 0.39, B2, 0.75);
  vlam(P, 0.36, 0.28, 0.3, ['#ff8f36', '#ffc24a', '#fff3b0']); for (const [x, y] of [[-0.12, 1.2], [0.62, 1.02], [-0.72, 0.92]]) P.stip(x, y, 0.04, 0.055, '#ffc24a');
};
const asgras = (P) => { for (const [x, a, h, c] of [[-0.18, -0.78, 0.5, '#d99a6a'], [0.18, 0.8, 0.5, '#d99a6a'], [-0.12, -0.46, 0.62, '#ff9a74'], [0.13, 0.48, 0.64, '#f2a86e'], [-0.05, -0.16, 0.58, '#d99a6a'], [0.04, 0.16, 0.74, '#ffb07a']]) spriet(P, x, a, h, 0.058, c, '#6a3448'); };

const S = (ppu, f) => ({ ppu, delen: [[0, f]] });
teken({
  d_skihut: S(54, skihut), d_iglo: S(54, iglo), d_ijstoren: S(54, ijstoren), d_sneeuwden: S(56, sneeuwden), d_sneeuwspar: S(60, sneeuwspar), d_ijslicht: S(90, ijslicht), d_sneeuwhoop: S(90, sneeuwhoop), d_ijspol: S(100, ijspol),
  d_smidse: S(54, smidse), d_theehuis: S(54, theehuis), d_zuilenhuis: S(54, zuilenhuis), d_basaltrots: S(56, basaltrots), d_gloeipaddo: S(70, gloeipaddo), d_lampion: S(90, lampionpaal), d_kolen: S(90, kolen), d_asgras: S(100, asgras),
});
