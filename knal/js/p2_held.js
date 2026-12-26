// p2_held.js — Snuf en Pip als platte trekpop. Botjes: torso tail head cap eyeL eyeR brows mouth gloveL gloveR shoeL shoeR (L = dichtbij, R = verste kant).
// Armen en benen zijn slappe slangetjes die actors.js elke stand opnieuw trekt (LEDEN hieronder: kleur en dikte).
import { teken, eiv, donker, lichter, velWeg } from './p2.js';
import { KD, HOED } from './p2_kleding.js';
const HUID = '#ffcf9c', CR = '#fff0d2';
const held = (k) => { const O = k.o || {}, S5 = O.schoen, H5 = O.hand, T5 = O.trui, J5 = O.sjaal, M5 = O.hoed;
  const schoen = (x, c) => (P) => { P.vorm([[x - 0.15, 0.30], [x + 0.03, 0.31], [x + 0.07, 0.19], [x + 0.21, 0.15], [x + 0.25, 0.05], [x + 0.22, 0.0, 1], [x - 0.15, 0.0, 1], [x - 0.17, 0.12]], c, { ink: 0.034, diep: 0.22 }); P.lijn([[x - 0.15, 0.035], [x + 0.03, 0.03], [x + 0.23, 0.035]], 0.045, '#5a2c1c'); P.vorm([[x - 0.18, 0.31], [x - 0.06, 0.35], [x + 0.06, 0.32], [x + 0.07, 0.25], [x - 0.05, 0.23], [x - 0.18, 0.25]], CR, { ink: 0.03 }); P.glans(x + 0.09, 0.135, 0.09, -0.3, 0.03); };
  const hand = (x, y, c, s) => (P) => { P.vorm([[x - 0.09, y + 0.04], [x - 0.125, y - 0.06], [x - 0.09, y - 0.17], [x + 0.02, y - 0.20], [x + 0.10, y - 0.14], [x + 0.115, y - 0.03], [x + 0.08, y + 0.04]], c, { ink: 0.034, diep: 0.2 }); P.vorm([[x + 0.05 * s, y - 0.01], [x + 0.13 * s, y - 0.02], [x + 0.18 * s, y - 0.08], [x + 0.14 * s, y - 0.13], [x + 0.06 * s, y - 0.10]], c, { ink: 0.03, schaduw: false }); P.lijn([[x - 0.05, y - 0.19], [x - 0.045, y - 0.13]], 0.018); P.lijn([[x + 0.02, y - 0.20], [x + 0.022, y - 0.14]], 0.018); P.vorm([[x - 0.12, y + 0.09], [x, y + 0.11], [x + 0.11, y + 0.09], [x + 0.115, y + 0.015], [x, y - 0.005], [x - 0.12, y + 0.015]], CR, { ink: 0.03 }); };
  const oog = (x, y, r) => (P) => { P.oog(x, y, r, { hoog: 1.22, ink: 0.026 }); P.stip(x + r * 0.34, y - r * 0.06, r * 0.56, r * 0.74, k.iris); P.stip(x + r * 0.42, y - r * 0.06, r * 0.36, r * 0.5, '#160a2c'); P.stip(x + r * 0.58, y + r * 0.24, r * 0.17, r * 0.17, '#ffffff'); };
  const hoed = [[-0.68, 1.31], [-0.63, 1.51], [-0.42, 1.70], [-0.12, 1.82], [0.18, 1.81], [0.46, 1.68], [0.67, 1.50], [0.72, 1.34], [0.63, 1.28], [0.32, 1.40], [0.02, 1.43], [-0.30, 1.38], [-0.58, 1.23]];
  return { ppu: 190, delen: [
    ['gloveR', (P) => { hand(0.32, 0.51, k.handR, 1)(P); if (H5) KD.hand(P, 0.32, 0.51, H5); }], ['shoeR', (P) => { schoen(0.13, k.schoenR)(P); if (S5) KD.schoen(P, 0.13, S5); }],
    ...(J5 && ['bont', 'koning'].includes(J5.d) ? [] : [['tail', (P) => { if (J5) return KD.sjaalEind(P, J5); P.vorm([[0.17, 0.88], [0.31, 0.86], [0.35, 0.70], [0.33, 0.50], [0.36, 0.38, 1], [0.21, 0.36, 1], [0.22, 0.55], [0.20, 0.72]], k.sjaal, { ink: 0.032 }); for (const i of [0, 1, 2]) P.lijn([[0.235 + i * 0.045, 0.385], [0.23 + i * 0.048, 0.31]], 0.028, k.franje); P.lijn([[0.22, 0.52], [0.33, 0.53]], 0.022, k.franje); }]]),
    ['torso', (P) => {
      P.vorm([[-0.24, 0.92], [-0.38, 0.84], [-0.36, 0.70], [-0.20, 0.72]], donker(k.trui, 0.2), { ink: 0.034 });   // capuchon
      const b = [[-0.18, 0.86], [-0.30, 0.68], [-0.35, 0.46], [-0.26, 0.28], [-0.02, 0.215], [0.24, 0.27], [0.35, 0.45], [0.32, 0.66], [0.20, 0.86], [0.0, 0.90]]; P.vorm(b, k.trui, { ink: 0.04, diep: 0.15, licht: lichter(k.trui, 0.35) }); if (T5 && T5.d !== 'glad') return KD.trui(P, b, T5);
      P.binnen(b, (Q) => { Q.vlek([[-0.40, 0.33], [-0.1, 0.27], [0.4, 0.31], [0.4, 0.1], [-0.4, 0.1]], donker(k.trui, 0.42)); for (let i = -4; i < 6; i++) Q.lijn([[i * 0.075, 0.21], [i * 0.074, 0.29]], 0.016, donker(k.trui, 0.8)); });
      P.rand(b, 0.04); P.vlek([[0.02, 0.44], [0.10, 0.52], [0.22, 0.52], [0.27, 0.43], [0.24, 0.36], [0.06, 0.36]], donker(k.trui, 0.34)); P.lijn([[0.03, 0.45], [0.10, 0.525], [0.22, 0.525], [0.27, 0.45]], 0.022);   // buidelzak
      const s = [0.12, 0.665], S = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5 + 0.1, r = i % 2 ? 0.035 : 0.078; return [s[0] + Math.cos(a) * r, s[1] + Math.sin(a) * r, 1]; }); P.vorm(S, k.ster, { ink: 0.018, schaduw: false }); P.lijn([[0.12, 0.80], [0.12, 0.74]], 0.018, k.ster); }],
    ['shoeL', (P) => { schoen(-0.06, k.schoenL)(P); if (S5) KD.schoen(P, -0.06, S5); }],
    ['head', (P) => {
      P.vorm([[-0.23, 1.44], [-0.24, 1.22], [-0.25, 1.02], [-0.17, 0.88], [0.0, 0.83], [0.20, 0.85], [0.31, 0.93], [0.33, 1.02], [0.30, 1.14], [0.30, 1.30], [0.28, 1.44]], HUID, { ink: 0.038, diep: 0.13 });
      P.stip(0.04, 1.0, 0.075, 0.05, '#ff9a80', 0, 0.75); P.lijn([[-0.13, 1.10], [-0.17, 1.16], [-0.12, 1.20], [-0.09, 1.15]], 0.02);   // blos, oortje
      if (M5 && !DOP_.includes(M5.vorm)) P.vorm([[-0.27, 1.34], [-0.28, 1.46], [-0.17, 1.56], [0.02, 1.60], [0.20, 1.56], [0.31, 1.45], [0.31, 1.36], [0.02, 1.41]], k.haar, { ink: 0.036 }); if (J5) return KD.sjaal(P, J5); P.vorm([[-0.24, 0.94], [-0.05, 0.86], [0.18, 0.86], [0.33, 0.94], [0.34, 0.85], [0.18, 0.765], [-0.05, 0.765], [-0.25, 0.84]], k.sjaal, { ink: 0.034 }); P.lijn([[-0.08, 0.855], [-0.09, 0.78]], 0.018, donker(k.sjaal, 0.6)); P.lijn([[0.08, 0.85], [0.085, 0.77]], 0.018, donker(k.sjaal, 0.6)); }],
    ['eyeR', oog(0.255, 1.185, 0.078)], ['eyeL', oog(0.085, 1.185, 0.098)],
    ['mouth', (P) => { P.vorm([[0.05, 1.005, 1], [0.17, 0.985], [0.30, 1.01, 1], [0.26, 0.925], [0.16, 0.895], [0.08, 0.935]], '#4a0f2c', { ink: 0.026, schaduw: false }); P.vlek([[0.075, 0.995], [0.17, 0.98], [0.28, 0.998], [0.27, 0.965], [0.17, 0.95], [0.09, 0.968]], '#ffffff'); P.stip(0.17, 0.918, 0.05, 0.022, '#ff6f7c'); }],
    ['head', (P) => { const n = k.neus; P.vorm([[0.22, 1.15], [0.33, 1.185 + 0.02 * n], [0.40 + 0.07 * n, 1.14], [0.42 + 0.08 * n, 1.05], [0.36 + 0.04 * n, 0.99], [0.25, 1.0], [0.20, 1.07]], lichter(HUID, 0.12), { ink: 0.034, diep: 0.2 }); P.stip(0.34, 1.12, 0.04, 0.025, '#ffffff', 0.4, 0.8); for (const [x, y] of [[0.29, 1.05], [0.33, 1.075], [0.325, 1.03]]) P.stip(x, y, 0.009, 0.009, '#d8834e'); }],
    ['brows', (P) => { P.lijn([[-0.02, 1.305], [0.08, 1.35], [0.165, 1.318]], [0.03, 0.058, 0.026], k.haar, { ink: 0.014 }); P.lijn([[0.225, 1.315], [0.28, 1.34], [0.33, 1.305]], [0.024, 0.048, 0.02], k.haar, { ink: 0.014 }); }],
    ['cap', (P) => { if (M5 && HOED[M5.vorm]) return HOED[M5.vorm](P, M5, k);
      P.vorm([[-0.58, 1.26], [-0.28, 1.42], [0.02, 1.46], [0.32, 1.43], [0.63, 1.30], [0.40, 1.355], [0.05, 1.355], [-0.30, 1.315]], '#e8b48a', { ink: 0.034, schaduw: false }); for (const x of [-0.42, -0.30, -0.17, -0.04, 0.10, 0.24, 0.38]) P.lijn([[x, 1.42 - 0.35 * x * x], [x * 0.94, 1.365 - 0.14 * x * x]], 0.016, '#a5684c');
      P.lijn([[0.02, 1.81], [0.0, 1.88], [0.055, 1.90], [0.03, 1.95]], 0.034, HUID, { ink: 0.016, schaduw: false }); P.rond(0.055, 1.985, 0.045, 0.052, HUID, { ink: 0.026 });
      P.vorm(hoed, k.hoed, { ink: 0.046, diep: 0.17, licht: lichter(k.hoed, 0.3) });
      P.binnen(hoed, (Q) => { for (const [x, y, a, b, r] of [[0.20, 1.63, 0.12, 0.075, -0.3], [-0.14, 1.745, 0.10, 0.045, 0.2], [0.53, 1.42, 0.07, 0.085, 0.4], [-0.10, 1.47, 0.075, 0.05, 0], [-0.55, 1.36, 0.055, 0.075, 0.3], [0.30, 1.40, 0.05, 0.032, 0]]) { Q.stip(x + 0.012, y - 0.014, a, b, donker(CR, 0.35), r); Q.stip(x, y, a * 0.94, b * 0.92, CR, r); } });
      P.rand(hoed, 0.046); P.glans(-0.40, 1.585, 0.26, 0.72, 0.062); P.stip(-0.52, 1.455, 0.024, 0.03, '#ffffff'); }],
    ['gloveL', (P) => { hand(-0.22, 0.51, k.handL, 1)(P); if (H5) KD.hand(P, -0.22, 0.51, H5); }],
  ] };
};
const SN = { hoed: '#ec2f3c', trui: '#1fa58c', sjaal: '#e0913c', franje: '#5b2a8c', ster: '#ffd23a', haar: '#8a4a22', iris: '#1f9a5c', handL: '#ff962a', handR: '#ff5fa8', schoenL: '#3f98ff', schoenR: '#ffd02e', neus: 1 };
const PI2 = { ...SN, hoed: '#8a4dff', trui: '#ffb52e', sjaal: '#37d8ff', franje: '#ffffff', haar: '#6a48e8', ster: '#ff5f8a', neus: 0.55 };
teken({ h_snuf: held(SN), h_pip: held(PI2) }); const DOP_ = ['paddo', 'lava', 'ijs', 'heelal'];
/** kleuren van een held met zijn kleren aan */
export const kleed = (wie, o) => { const k = { ...(wie === 'pip' ? PI2 : SN), o }; if (!o) return k; if (o.trui) k.trui = o.trui.k[0], k.ster = o.trui.k[2]; if (o.sjaal) k.sjaal = o.sjaal.k[0], k.franje = donker(o.sjaal.k[0], 0.4); if (o.hand) k.handL = k.handR = o.hand.k[0]; if (o.schoen) k.schoenL = k.schoenR = o.schoen.k[0]; if (o.hoed && o.hoed.vorm === 'paddo') k.hoed = o.hoed.k[0]; return k; };
/** maakt (één keer) het vel voor deze kleren; naam = TEK-sleutel */
export const kleedVel = (wie, o) => { if (!o || !o.sleutel) return 'h_' + wie; const n = 'h_' + wie + '~' + o.sleutel; teken({ [n]: held(kleed(wie, o)) }); return n; };
export const kleedWeg = (n) => { if (n.includes('~')) velWeg(n); };
/** een familielid: zelfde bouw, eigen kleuren (voor de intro) */
export const heldMet = (k) => held({ ...SN, ...k }).delen;
export const heldDelen = (wie, o) => held(kleed(wie, o)).delen;
/** armen en benen: [botje-begin, x, y, botje-eind, x, y, kleur, dikte, voorkant?] */
export const LEDEN = (n, o) => { const k = kleed(n.replace(/^h_|~.*$/g, ''), o); return [['torso', 0.18, 0.68, 'gloveR', 0.32, 0.58, k.trui, 0.115, 0], ['torso', 0.10, 0.27, 'shoeR', 0.09, 0.30, '#3b2a7c', 0.10, 0], ['torso', -0.10, 0.27, 'shoeL', -0.10, 0.30, '#3b2a7c', 0.11, 0], ['torso', -0.15, 0.67, 'gloveL', -0.22, 0.58, k.trui, 0.125, 1]]; };
