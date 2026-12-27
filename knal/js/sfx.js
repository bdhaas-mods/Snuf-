// sfx.js — alle geluid van SNUF KNALT!: eigen zware effecten en eigen muziek, live gesynthetiseerd (WebAudio, geen bestanden).
//
// ===================================== API =====================================
//   sfx.play(name, opts?)     opts: { vol=1, combo, p (0..1), pan (-1..1) }   onbekende naam = stil. Namen: zie FX en ALIAS.
//        rek(p) knal · dash (= 'duik') · inslag(p = valsnelheid 0..1) · stuiter(combo) plet(combo) grond · boem voltreffer tik_portier ko
//        poort(p) poortdoor (doet ook de muziek-drop) vuurwerk · munt gulle meter sprong hulp slak vogel vleugel pluis bubbel plak doorn doorstart moe
//        klik terug koop(p) niet record tel ster ei_tik(p) ei_open kaart
//   sfx.music('menu'|'vlucht'|'winkel'|null, intensity 0..1)   elke frame mag. Tijdens de vlucht zet ui.hud de intensiteit (snelheid + combo).
//        lagen vlucht: 0 sub+puls · .16 volle drums en basriff · .4 gitaar · .58 arpeggio en 16den · .76 lead en dubbele kick
//   sfx.riser(sec=2)          opbouw: roffel en stijgende ruis (ui.hud roept dit aan als de Knoestwal nadert)
//   sfx.drop()                klap + refrein op volle sterkte, meteen op de tel van het moment (8 maten)
//   sfx.wind(0..1)            wind bij snelheid · sfx.pause(bool) · sfx.mute = bool · sfx.setMute({effect,muziek}) (true = aan)
//   sfx.unlock()              gaat vanzelf bij de eerste aanraking; stopt vanzelf op de achtergrond.  sfx.slowmo() is vervallen (doet niets).
import { keuze } from './keuze.js';
const FXV = 0.8, MUV = 0.72;
let kol = null, kolNu = 0, ctx = null, master, busFx, busMu, duckMu, rev, noiseBuf, buf = {}, windG, windF;
let muted = false, onFx = true, onMu = true, paused = false, want = null, inten = 0, wind = 0;
const last = {}; let voices = 0;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const to = (p, v, tau = 0.05) => { const t = ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tau); };
const G = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const F = (type, f, q = 0.7, db = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; return b; };
const S = (k, asym = 0) => { const w = ctx.createWaveShaper(), c = new Float32Array(2049), n = Math.tanh(k); for (let i = 0; i < 2049; i++) { const x = (i - 1024) / 1024; c[i] = Math.tanh(k * (x + asym)) / n - Math.tanh(k * asym) / n; } w.curve = c; w.oversample = '2x'; return w; };
const lijn = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[0]; };

// ---------- slagwerk: één keer in JS uitgerekend, daarna 1 bron per slag ----------
function maakBufs() {
  const sr = ctx.sampleRate, mk = (sec, f, piek = 0.95) => { const n = Math.floor(sr * sec), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); let m = 0; f(d, n); for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const e = Math.floor(sr * 0.01); for (let i = 0; i < n; i++) d[i] *= piek / m * Math.min(1, (n - i) / e); return b; };
  const R = () => Math.random() * 2 - 1, X = Math.exp, zaag = (d, n, f) => { let hp = 0, p = 0; for (let i = 0; i < n; i++) { const x = d[i]; hp = f * (hp + x - p); p = x; d[i] = hp; } };
  buf.kick = mk(0.34, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (47 + 210 * X(-t * 38) + 60 * X(-t * 11)) / sr; d[i] = Math.tanh(2.6 * Math.sin(ph * 6.2832) * X(-t * 8.5)) + 0.5 * R() * X(-t * 420) + 0.3 * Math.sin(t * 6.2832 * 3400) * X(-t * 300); } });
  buf.snare = mk(0.36, (d, n) => { let ph = 0, lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (178 + 130 * X(-t * 60)) / sr; const r = R(); lp += (r - lp) * 0.62; d[i] = Math.tanh(1.7 * (0.85 * Math.sin(ph * 6.2832) * X(-t * 21) + 0.95 * (r - lp * 0.45) * (X(-t * 17) * 0.75 + X(-t * 90)))); } });
  const metaal = [2.0, 3.0, 4.16, 5.43, 6.79, 8.21];
  const hat = (sec, k) => mk(sec, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; let s = 0; for (const m of metaal) s += Math.sign(Math.sin(t * 6.2832 * 540 * m)); d[i] = (s * 0.12 + R() * 0.55) * X(-t * k); } zaag(d, n, 0.35); zaag(d, n, 0.5); }, 0.7);
  buf.hat = hat(0.07, 70); buf.open = hat(0.3, 13); buf.crash = mk(1.7, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; let s = 0; for (const m of metaal) s += Math.sign(Math.sin(t * 6.2832 * 317 * m * 1.07)); d[i] = (s * 0.09 + R() * 0.7) * (X(-t * 3) * 0.8 + X(-t * 25)); } zaag(d, n, 0.6); }, 0.8);
  buf.tom = mk(0.4, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (92 + 90 * X(-t * 22)) / sr; d[i] = Math.tanh(1.9 * Math.sin(ph * 6.2832) * X(-t * 9)) + 0.25 * R() * X(-t * 110); } });
  // grote inslag: sub-val, krak en puin
  buf.dreun = mk(1.3, (d, n) => { let ph = 0, lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (70 + 130 * X(-t * 13)) / sr; const r = R(); lp += (r - lp) * (0.05 + 0.5 * X(-t * 14)); d[i] = Math.sin(ph * 6.2832) * X(-t * 5) + 1.1 * lp * X(-t * 8) + 0.12 * r * X(-t * 95); } });
  buf.klap = mk(0.3, (d, n) => { let ph = 0, lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (105 + 190 * X(-t * 32)) / sr; const r = R(); lp += (r - lp) * 0.33; d[i] = Math.sin(ph * 6.2832) * X(-t * 15) + 0.6 * lp * X(-t * 34) + 0.06 * r * X(-t * 260); } });
  buf.krak = mk(0.2, (d, n) => { let l1 = 0, l2 = 0; for (let i = 0; i < n; i++) { const t = i / sr, a = Math.min(1, t * 300) * (X(-t * 30) + 0.35 * X(-Math.pow((t - 0.06) * 60, 2)) + 0.2 * X(-Math.pow((t - 0.11) * 60, 2))); l1 += (R() * a - l1) * 0.16; l2 += (l1 - l2) * 0.3; d[i] = l2; } }, 0.6);      // zachte brokkel, geen losse pieken
  // eierschaal: elke breuk is een tikje dat de dunne harde schaal (2–7 kHz) en de holle binnenkant (± 900 Hz) laat klinken
  const schaal = (sec, breuken) => mk(sec, (d, n) => { for (const [t0, v] of breuken()) { const i0 = Math.floor(t0 * sr), M = 4, f = Array.from({ length: M }, () => 1500 + 3300 * Math.random()), k = f.map(() => 260 + 520 * Math.random()), hol = 760 + 380 * Math.random(), len = Math.min(n - i0, Math.floor(sr * 0.05)); for (let i = 0; i < len; i++) { const t = i / sr; let x = R() * X(-t * 900) * 0.5; for (let m = 0; m < M; m++) x += 0.55 * Math.sin(6.2832 * f[m] * t) * X(-t * k[m]); d[i0 + i] += v * (x + 0.55 * Math.sin(6.2832 * hol * t) * X(-t * 95)); } } });
  const tikken = (t0, duur, n, v) => Array.from({ length: n }, () => { const u = Math.random(); return [t0 + duur * u * u, v * Math.pow(Math.random(), 1.6) * (1 - 0.6 * u)]; });
  buf.schil = [0, 1, 2].map((q) => schaal(0.34, () => [[0, 1], [0.012 + 0.01 * Math.random(), 0.7], ...tikken(0.02, 0.17, 16 + q * 7, 0.6)]));      // knak + nakraken
  buf.splijt = schaal(0.95, () => [[0, 0.6], ...Array.from({ length: 26 }, (_, i) => [0.03 + 0.24 * Math.pow(i / 26, 0.8) + 0.006 * Math.random(), 0.18 + 0.45 * (i / 26) * Math.random()]), [0.29, 1.25], [0.302, 1], [0.318, 0.8], ...tikken(0.33, 0.22, 26, 0.6), ...tikken(0.45, 0.4, 13, 0.32)]);      // scheurt open, breekt, scherven vallen
}
function build(c) {
  ctx = c;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.006; comp.release.value = 0.14; comp.knee.value = 8;
  const lim = ctx.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i - 512) / 512 * 2, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); } lim.curve = cv;
  // kolder: alles loopt door een korte echo waarvan de lengte langzaam heen en weer gaat; daardoor zwabbert de toonhoogte. Normaal staat die weg dicht
  kol = { recht: G(1), nat: G(0), lp: F('lowpass', 18000, 0.6), d: ctx.createDelay(0.2), l1: ctx.createOscillator(), l2: ctx.createOscillator(), a1: G(0), a2: G(0), terug: G(0) }; kol.d.delayTime.value = 0.06; kol.l1.frequency.value = 0.55; kol.l2.frequency.value = 1.9; kol.l1.connect(kol.a1); kol.a1.connect(kol.d.delayTime); kol.l2.connect(kol.a2); kol.a2.connect(kol.d.delayTime); kol.l1.start(); kol.l2.start(); const samen = G(1);
  master = G(muted ? 0 : 0.9); lijn(master, kol.recht, samen); lijn(master, kol.d, kol.lp, kol.nat, samen); lijn(kol.lp, kol.terug, kol.d); const muur = ctx.createDynamicsCompressor(); muur.threshold.value = -9; muur.ratio.value = 20; muur.attack.value = 0.001; muur.release.value = 0.09; muur.knee.value = 3; lijn(samen, comp, G(0.5), muur, G(0.59), lim, ctx.destination);      // muur = harde rem op pieken, zodat het nooit gaat kraken als er veel tegelijk klinkt. De versterking zit al in de rem
  busFx = G(onFx ? FXV : 0); { const c2 = ctx.createDynamicsCompressor(); c2.threshold.value = -24; c2.ratio.value = 5; c2.attack.value = 0.002; c2.release.value = 0.12; c2.knee.value = 10; lijn(busFx, F('highpass', 125, 0.7), F('highpass', 125, 0.7), F('highshelf', 4200, 0.7, -6), c2, G(0.46), master); }
  busMu = G(muVol()); duckMu = G(1); lijn(busMu, duckMu, master);
  const n = Math.floor(ctx.sampleRate * 0.9), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) * Math.pow(1 - i / n, 4) - lp) * 0.35; d[i] = lp; } }
  rev = ctx.createConvolver(); rev.buffer = ir; lijn(rev, F('highpass', 220), G(0.55), master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  buf = {}; maakBufs();
}
function startWind() { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; windF = F('bandpass', 400, 0.6); windG = G(0); lijn(s, windF, windG, busFx); s.start(); }
function unlock() {
  try {
    if (!ctx) { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return; build(new AC({ latencyHint: 0.045 })); startWind(); tick(); }
    if (ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  } catch (e) { console.warn('geluid', e); }
}

// ================= bouwstenen =================
let out = null;
function env(g, t, a, d, v, h = 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); if (h) g.gain.linearRampToValueAtTime(v * 0.8, t + a + d * h); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v * 0.012), t + a + d); g.gain.linearRampToValueAtTime(0, t + a + d + 0.015); }
function klaar(bron, ...rest) { voices++; bron.onended = () => { voices--; for (const n of rest) n.disconnect(); }; }
function T(type, t, f0, f1, d, v, o = {}) {      // toon met glij
  const os = ctx.createOscillator(), g = G(0); os.type = type; if (o.det) os.detune.value = o.det; os.frequency.setValueAtTime(Math.max(20, f0), t); if (f1 !== f0) os.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.glide || d));
  env(g, t, o.a || 0.003, d, v, o.h); let n = os; if (o.lp) { const f = F('lowpass', o.lp, o.q || 0.7); f.frequency.setValueAtTime(o.lp, t); if (o.lp1) f.frequency.exponentialRampToValueAtTime(o.lp1, t + (o.lt || d)); n.connect(f); n = f; }
  n.connect(g); g.connect(o.to || out); if (o.rev) { const r = G(o.rev); g.connect(r); r.connect(rev); klaar(os, g, r); } else klaar(os, g); os.start(t); os.stop(t + (o.a || 0.003) + d + 0.03);
}
function N(ft, t, f0, f1, d, v, o = {}) {        // gefilterde ruis
  const s = ctx.createBufferSource(), f = F(ft, f0, o.q || 0.8), g = G(0); s.buffer = noiseBuf; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + (o.a || 0) + d);
  env(g, t, o.a || 0.002, d, v); s.connect(f); f.connect(g); g.connect(o.to || out); if (o.rev) { const r = G(o.rev); g.connect(r); r.connect(rev); klaar(s, g, r); } else klaar(s, g); s.start(t, Math.random() * 1.2); s.stop(t + (o.a || 0.002) + d + 0.03);
}
function B(naam, t, v, o = {}) { const s = ctx.createBufferSource(), g = G(v); s.buffer = buf[naam]; s.playbackRate.value = o.r || 1; s.connect(g); g.connect(o.to || out); if (o.rev) { const r = G(o.rev); g.connect(r); r.connect(rev); klaar(s, g, r); } else klaar(s, g); s.start(t); }
const vijf = (t, m, d, v, o = {}) => { for (const k of [0, 7, 12]) T('sawtooth', t, hz(m + k), hz(m + k), d, v, { lp: 2600, lp1: 700, det: k ? 6 : -6, h: 0.4, ...o }); };   // powerakkoord
const tik = (t, f, v) => { T('square', t, f, f * 0.6, 0.018, v, { lp: 5200 }); N('highpass', t, 3800, 3800, 0.012, v * 0.9); };
const TOON = [0, 3, 5, 7, 10];                    // e-mineur pentatonisch
const pent = (n) => 40 + 12 * Math.floor(n / 5) + TOON[n % 5];
function bukMuziek(diep, sec) { if (!duckMu) return; const t = ctx.currentTime, g = duckMu.gain; g.cancelScheduledValues(t); g.setTargetAtTime(diep, t, 0.008); g.setTargetAtTime(1, t + sec, 0.12); }

// ================= effecten =================
const FX = {
  rek(t, o) { const p = clamp(o.p ?? 0.5); T('sawtooth', t, 48 + 40 * p, 55 + 52 * p, 0.12, 0.3, { lp: 380 + 700 * p, q: 4 }); B('krak', t, 0.22 + 0.2 * p, { r: 0.6 + 0.4 * p }); },
  knal(t) { B('dreun', t, 0.95, { r: 1.15, rev: 0.35 }); B('snare', t, 0.45, { r: 0.7 }); N('bandpass', t + 0.02, 500, 5200, 0.4, 0.55, { a: 0.05, q: 0.9 }); T('sawtooth', t, 60, 240, 0.28, 0.25, { lp: 900, glide: 0.2 }); bukMuziek(0.45, 0.22); },
  dash(t) { N('bandpass', t, 900, 7500, 0.09, 0.95, { a: 0.012, q: 0.8 }); N('bandpass', t + 0.05, 5200, 380, 0.2, 0.6, { q: 0.9 }); T('sawtooth', t, 420, 46, 0.19, 0.42, { lp: 2600, lp1: 220 }); T('sine', t, 170, 38, 0.2, 0.6); tik(t, 2400, 0.16); },
  inslag(t, o) { const p = clamp(o.p ?? 0.6); B('dreun', t, 0.6 + 0.45 * p, { r: 1.45 - 0.5 * p, rev: 0.1 + 0.3 * p }); B('klap', t, 0.6); B('krak', t + 0.015, 0.4 + 0.35 * p, { r: 0.8 }); if (p > 0.55) { B('krak', t + 0.09, 0.35, { r: 0.55 }); bukMuziek(0.5, 0.16); } },
  stuiter(t, o) { const c = Math.min(20, Math.max(0, (o.combo || 1) - 1)), f = hz(pent(Math.min(14, c)) + 5); B('klap', t, 0.5, { r: 1.15 + c * 0.018 }); T('sawtooth', t, f * 0.75, f, 0.085, 0.13, { lp: 1500 + c * 120, lp1: 500, glide: 0.03 }); if (c >= 10) tik(t, 1500, 0.07); },
  plet(t, o) { const c = Math.min(14, o.combo || 1); B('klap', t, 0.95, { r: 0.9 }); B('krak', t + 0.01, 0.5); N('bandpass', t, 1500, 340, 0.12, 0.5, { q: 1.4 }); vijf(t + 0.01, pent(Math.min(9, c)) , 0.16, 0.07); },
  // nat uiteenspatten: zuigende plop, vochtige klodder, een paar druppels erachteraan
  spat(t, o) { const r = 0.88 + Math.random() * 0.3, g = o.groot ? 1.25 : 1; T('sine', t, 520 * r, 84 * r, 0.085, 0.62 * g, { glide: 0.07 }); N('lowpass', t, 3400 * r, 260, 0.13, 0.62 * g, { q: 2.6 }); N('bandpass', t + 0.02, 1150 * r, 420, 0.16, 0.5, { q: 3.2 }); T('triangle', t + 0.035, 190 * r, 420 * r, 0.05, 0.22, { glide: 0.045 }); for (let i = 0; i < (o.groot ? 4 : 3); i++) { const q = t + 0.08 + i * 0.045 + Math.random() * 0.03, f = 520 + Math.random() * 620; T('sine', q, f, f * 1.9, 0.035, 0.13 - i * 0.02, { glide: 0.03 }); } },
  maat(t, o) { const f = hz(64 + [0, 4, 7, 12][Math.min(3, (o.n || 1) - 1)]); T('sine', t, f, f, 0.22, 0.34); T('sine', t, f * 2, f * 2, 0.16, 0.18); T('triangle', t, f * 3, f * 3, 0.07, 0.1); B('klap', t, 0.35, { r: 1.4 }); },
  grond(t) { B('klap', t, 0.8, { r: 0.72 }); N('lowpass', t, 1300, 200, 0.22, 0.5); B('krak', t + 0.03, 0.25, { r: 0.7 }); },
  boem(t) { B('dreun', t, 1.1, { r: 0.95, rev: 0.5 }); B('klap', t, 0.7); N('lowpass', t, 8000, 160, 0.6, 0.6, { rev: 0.4 }); for (let i = 0; i < 4; i++) B('krak', t + 0.12 + i * 0.08, 0.32 - i * 0.05, { r: 0.55 + Math.random() * 0.4 }); bukMuziek(0.4, 0.28); },
  voltreffer(t) { B('dreun', t, 0.9, { r: 1.2, rev: 0.3 }); B('snare', t, 0.7, { r: 0.85, rev: 0.4 }); vijf(t + 0.02, 52, 0.5, 0.13, { rev: 0.4 }); T('sawtooth', t, 1900, 130, 0.22, 0.18, { lp: 4500, lp1: 500 }); bukMuziek(0.45, 0.25); },
  tik_portier(t) { B('klap', t, 0.95, { r: 0.85 }); B('tom', t, 0.55, { r: 0.8 }); N('bandpass', t, 900, 260, 0.13, 0.4, { q: 1.2 }); },
  ko(t) { FX.boem(t); vijf(t + 0.16, 40, 0.16, 0.16); vijf(t + 0.34, 43, 0.16, 0.16); vijf(t + 0.52, 47, 0.75, 0.17, { rev: 0.4 }); B('crash', t + 0.52, 0.4); B('kick', t + 0.52, 0.8); },
  poort(t, o) { const p = clamp(o.p ?? 0.5); B('krak', t, 0.9, { r: 0.65 + 0.35 * p }); B('klap', t, 0.6, { r: 0.8 + 0.3 * p }); T('sawtooth', t, 70 + 70 * p, 50, 0.1, 0.25, { lp: 700 }); },
  poortdoor(t) { FX.boem(t); for (let i = 0; i < 5; i++) B('krak', t + i * 0.055, 0.7, { r: 0.5 + Math.random() * 0.5 }); sfx.drop(); },
  vuurwerk(t) { B('dreun', t + 0.1, 0.35, { r: 1.9, rev: 0.7 }); N('highpass', t + 0.12, 5000, 3000, 0.35, 0.14, { rev: 0.5 }); },
  slak(t) { T('sawtooth', t, 42, 210, 0.75, 0.4, { lp: 700, lp1: 2200, a: 0.02 }); N('bandpass', t, 400, 3200, 0.8, 0.6, { a: 0.04, q: 0.7 }); B('klap', t, 0.7, { r: 0.8 }); },
  vogel(t) { T('sawtooth', t, 780, 1500, 0.1, 0.13, { lp: 4200 }); T('sawtooth', t + 0.09, 1500, 560, 0.3, 0.15, { lp: 4200, lp1: 1200, rev: 0.5 }); N('lowpass', t, 2400, 260, 0.35, 0.6, { a: 0.03 }); },
  bij(t) { for (let i = 0; i < 3; i++) T('sawtooth', t + i * 0.09, 150 + 34 * i, 205 + 40 * i, 0.11, 0.17, { lp: 1100, a: 0.02 }); N('lowpass', t, 900, 300, 0.2, 0.4); },
  zoem(t, o = {}) { const p = 1 + 0.5 * (o.p || 0); T('sawtooth', t, 142 * p, (o.op === false ? 118 : 176) * p, 0.19, 0.13, { lp: 1000, a: 0.03, h: 0.4 }); T('triangle', t, 284 * p, (o.op === false ? 236 : 352) * p, 0.15, 0.07, { a: 0.03 }); },
  donder(t, o = {}) { N('highpass', t, 3000, 900, 0.09, 0.35); T('sawtooth', t, 900, 90, 0.16, 0.10, { lp: 2600 }); B('klap', t, 0.45, { r: 0.8 }); B('dreun', t + 0.04, 0.35 + 0.04 * Math.min(8, o.n || 0), { r: 0.8, rev: 0.3 }); },
  vleugel(t) { N('lowpass', t, 500, 1700, 0.07, 0.8, { a: 0.02 }); N('lowpass', t + 0.08, 1500, 200, 0.14, 0.7); T('sine', t + 0.05, 120, 48, 0.14, 0.55); },
  pluis(t) { N('bandpass', t, 600, 6500, 0.45, 0.5, { a: 0.1, q: 1.2 }); for (const k of [0, 7, 12, 15]) T('sawtooth', t, hz(52 + k) * 0.5, hz(52 + k), 0.55, 0.075, { lp: 900, lp1: 4200, glide: 0.25, a: 0.02, h: 0.5, rev: 0.4 }); B('klap', t, 0.5); },
  kwaak(t, o = {}) { const p = 1 + 0.12 * (o.n || 0); for (let i = 0; i < 2; i++) T('sawtooth', t + i * 0.085, 92 * p, 150 * p, 0.075, 0.34, { lp: 900, q: 6 }); N('bandpass', t, 520 * p, 760 * p, 0.17, 0.28, { q: 5 }); },
  graaf(t) { N('lowpass', t, 900, 220, 0.24, 0.5); B('klap', t, 0.35, { r: 0.55 }); },
  rots(t) { B('klap', t, 0.7, { r: 0.6 }); for (let i = 0; i < 3; i++) B('krak', t + i * 0.05, 0.35, { r: 0.7 + 0.15 * i }); N('lowpass', t, 1600, 200, 0.22, 0.5); },
  bubbel(t) { B('klap', t, 0.7, { r: 0.7 }); T('sine', t, 90, 260, 0.13, 0.5); T('sine', t + 0.09, 130, 340, 0.11, 0.35); N('lowpass', t, 900, 260, 0.2, 0.4); },
  plak(t) { T('sawtooth', t, 120, 42, 0.32, 0.45, { lp: 520, q: 5 }); N('bandpass', t, 700, 220, 0.2, 0.6, { q: 2 }); },
  doorn(t) { N('highpass', t, 3200, 1800, 0.06, 0.4); B('krak', t, 0.6, { r: 1.2 }); T('square', t, 210, 80, 0.1, 0.18, { lp: 1200 }); },
  hulp(t) { B('kick', t, 0.5); vijf(t, 52, 0.12, 0.09); vijf(t + 0.1, 59, 0.22, 0.09); },
  gulle(t) { B('klap', t, 0.7); for (let i = 0; i < 5; i++) FX.munt(t + 0.03 + i * 0.045); },
  munt(t) { const f = 2350 + Math.random() * 260; T('square', t, f, f, 0.03, 0.05, { lp: 6500 }); T('sine', t + 0.025, f * 1.5, f * 1.5, 0.09, 0.09); T('sine', t + 0.025, f * 2.41, f * 2.41, 0.04, 0.035); },
  meter(t) { tik(t, 1300, 0.12); T('sawtooth', t, 330, 990, 0.09, 0.13, { lp: 3500 }); N('highpass', t + 0.05, 5200, 7200, 0.09, 0.14); T('sine', t + 0.06, 150, 90, 0.09, 0.3); },
  sprong(t) { B('klap', t, 0.4, { r: 1.5 }); N('bandpass', t, 500, 2600, 0.13, 0.4, { a: 0.02 }); },
  doorstart(t) { FX.slak(t); B('dreun', t + 0.1, 0.8, { r: 1.2 }); vijf(t + 0.12, 45, 0.5, 0.13, { rev: 0.3 }); },
  nies(t, o) { const k = o.groot ? 0.42 : 1, u = o.groot ? 1.5 : 1, a = t, h = t + 0.62 * u;      // aah, aah … TSJOE: twee happen adem en dan de klap
    for (const [q, f] of [[0, 300], [0.27 * u, 360]]) T('sawtooth', a + q, f * k, f * 1.25 * k, 0.17 * u, 0.20, { glide: 0.17 * u, lp: 1100, lp1: 1700, a: 0.03 });
    N('highpass', h, 3800 * (o.groot ? 0.6 : 1), 2200, 0.10 * u, 0.55, { q: 0.8 }); N('bandpass', h + 0.03, 1900 * k, 420 * k, 0.26 * u, 0.8, { q: 1.1 }); T('sawtooth', h + 0.03, 520 * k, 150 * k, 0.34 * u, 0.42, { glide: 0.28 * u, lp: 1500, lp1: 420 }); if (o.groot) B('dreun', h, 0.9, { r: 0.75 }); },
  twang(t, o) { const p = o.p ?? 1; T('triangle', t, 92, 205 + 90 * p, 0.10, 0.55, { glide: 0.06 }); for (let i = 0; i < 5; i++) T('triangle', t + 0.07 + i * 0.055, 215 - i * 12, 150 - i * 8, 0.07, 0.42 * Math.pow(0.68, i), { glide: 0.05 }); N('bandpass', t, 700, 2400, 0.16, 0.35, { q: 1.4 }); B('tom', t, 0.5, { r: 1.25 }); },
  /** één praatklankje, overgenomen uit het eerste Snuf-spel (audio.js, 'talk'): zaagtand door twee formantfilters, 70 tot 130 ms. o.p = stemhoogte */
  praat(t, o) {
    const p = o.p || 1, rr = (a, b) => a + (b - a) * Math.random(), f = 210 * p * rr(0.85, 1.3), d = rr(0.07, 0.13), V = [[800, 1200], [500, 900], [450, 1900], [320, 2300], [350, 800], [650, 1700]][Math.random() * 6 | 0], s = ctx.createOscillator(), a = F('bandpass', V[0] * Math.sqrt(p), 4), b = F('bandpass', V[1] * Math.sqrt(p), 5), g = G(0), v = p > 1.5 ? 0.62 : 0.80;
    s.type = 'sawtooth'; s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(f * rr(0.85, 1.2), t + d); s.connect(a); s.connect(b); a.connect(g); b.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.setValueAtTime(v * 0.875, t + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + d); klaar(s, a, b, g); s.start(t); s.stop(t + d + 0.03);
  },
  // ---- beginverhaal: elk moment één duidelijk geluid ----
  i_puf(t, o) { const p = o.p || 1; N('bandpass', t, 1100 * p, 380 * p, 0.20, 0.55, { a: 0.018, q: 0.9 }); T('sine', t, 250 * p, 120 * p, 0.13, 0.42, { a: 0.008 }); },
  i_stem(t, o) {      // één klank met een duidelijke richting: o.a → o.b (Hz), o.d lang, o.m = [klinker begin, klinker eind]
    const V = { o: [450, 850], a: [850, 1250], i: [320, 2300], e: [550, 1800], m: [280, 900] }, [m0, m1] = o.m || ['o', 'o'], s = ctx.createOscillator(), a = F('bandpass', V[m0][0], 3.2), b = F('bandpass', V[m0][1], 4.2), g = G(0), d = o.d || 0.3, tr = ctx.createOscillator(), tg = G((o.a || 220) * 0.025);
    s.type = 'sawtooth'; s.frequency.setValueAtTime(o.a || 220, t); s.frequency.exponentialRampToValueAtTime(o.b || o.a || 220, t + d * 0.85); tr.frequency.value = 6.2; tr.connect(tg); tg.connect(s.frequency); a.frequency.linearRampToValueAtTime(V[m1][0], t + d * 0.7); b.frequency.linearRampToValueAtTime(V[m1][1], t + d * 0.7); s.connect(a); s.connect(b); a.connect(g); b.connect(g); g.connect(out); env(g, t, 0.03, d, 0.85, 0.7); klaar(s, a, b, g); s.start(t); tr.start(t); s.stop(t + d + 0.08); tr.stop(t + d + 0.08);
  },
  i_maan(t) { [96, 91, 88, 84, 79, 76, 72].forEach((m, i) => T('sine', t + i * 0.15, hz(m), hz(m), 0.42, 0.26 - i * 0.008, { a: 0.006, rev: 0.45 })); },
  i_ding(t, o) { const f = hz(o.m || 84); T('sine', t, f, f, 0.65, 0.34, { rev: 0.5 }); T('sine', t, f * 2.76, f * 2.76, 0.18, 0.10, { rev: 0.4 }); T('sine', t + 0.08, f * 1.5, f * 1.5, 0.6, 0.20, { rev: 0.5 }); },
  i_stap(t, o) { const p = o.p || 1; T('sine', t, 420 * p, 230 * p, 0.055, 0.5); N('bandpass', t, 1500, 900, 0.03, 0.25); },
  i_piep(t, o) { const p = clamp(o.p ?? 0.4), n = 7; for (let i = 0; i < n; i++) { const f = (430 + 420 * p) * (1 + i * 0.055); T('triangle', t + i * 0.052, f, f * 1.22, 0.042, 0.30 + 0.12 * p, { a: 0.006 }); } },      // kurk die langs de rand schuurt
  i_kurk(t) { T('triangle', t, 760, 300, 0.10, 0.45, { a: 0.004 }); B('klap', t + 0.10, 0.85, { r: 0.95 }); T('sine', t + 0.10, 330, 140, 0.20, 0.7); T('sine', t + 0.30, hz(72), hz(72), 0.5, 0.16, { a: 0.02, rev: 0.5 }); T('sine', t + 0.42, hz(79), hz(79), 0.7, 0.16, { a: 0.02, rev: 0.5 }); },
  i_tiktok(t, o) { const f = o.n % 2 ? 900 : 1250; T('sine', t, f, f * 0.8, 0.045, 0.42, { rev: 0.25 }); T('triangle', t, f * 2.4, f * 2, 0.015, 0.16); },
  i_groei(t, o) { const f = hz(64 + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22][(o.n || 0) % 10]); T('sine', t, f * 0.7, f, 0.24, 0.42, { glide: 0.04, rev: 0.2 }); T('sine', t, f * 4, f * 4, 0.05, 0.12); },
  i_borrel(t, o) { const p = clamp(o.p ?? 0.4); for (let i = 0; i < 5; i++) { const f = 190 + 150 * p + 60 * ((i * 7) % 3); T('sine', t + i * 0.075, f, f * 1.7, 0.06, 0.38, { a: 0.008 }); } },
  i_plop(t) { bukMuziek(0.3, 0.3); T('sine', t, 210, 1150, 0.075, 0.95, { glide: 0.07 }); N('bandpass', t + 0.06, 1700, 700, 0.09, 0.8, { q: 0.8, rev: 0.4 }); T('sine', t + 0.075, 620, 150, 0.28, 0.6, { rev: 0.3 }); B('klap', t + 0.07, 0.7); },
  i_spuit(t, o) { const n = o.n || 14; for (let i = 0; i < n; i++) { const p = 0.75 + 0.7 * ((i * 5) % 7) / 7; N('bandpass', t + i * 0.085, 1250 * p, 500 * p, 0.11, 0.42 * (1 - 0.5 * i / n), { a: 0.012, q: 1.1 }); if (i % 2) T('sine', t + i * 0.085, 260 * p, 420 * p, 0.07, 0.22 * (1 - 0.5 * i / n), { a: 0.01 }); } },
  i_fluit(t, o) { const d = o.d || 1.2, op = o.af ? [2100, 480] : [520, 2300]; T('sine', t, op[0], op[1], d, 0.30, { glide: d, a: 0.03, h: 0.8 }); T('triangle', t, op[0] * 1.005, op[1] * 1.005, d, 0.09, { glide: d, a: 0.03, h: 0.8 }); },
  i_ting(t) { for (const [m, v, d] of [[88, 0.42, 1.5], [95, 0.26, 1.2], [100, 0.20, 0.9], [107, 0.10, 0.5]]) T('sine', t, hz(m), hz(m), d, v, { rev: 0.6 }); N('highpass', t, 5000, 5000, 0.02, 0.25); for (let i = 0; i < 5; i++) T('sine', t + 0.25 + i * 0.09, hz(91 + [0, 4, 7, 12, 16][i]), hz(91 + [0, 4, 7, 12, 16][i]), 0.25, 0.10, { rev: 0.6 }); },
  i_plof(t) { B('klap', t, 0.8, { r: 0.85 }); T('sine', t, 260, 120, 0.14, 0.55); N('bandpass', t + 0.02, 700, 300, 0.14, 0.3, { a: 0.01 }); },
  i_boing(t, o) { const f = 210 * (o.p || 1); for (let i = 0; i < 5; i++) T('triangle', t + i * 0.085, f * (1.7 - i * 0.06), f * (1.0 + 0.02 * i), 0.08, 0.42 * (1 - i * 0.16), { glide: 0.075, a: 0.004 }); },
  i_snurk(t) { T('sawtooth', t, 95, 128, 0.50, 0.30, { glide: 0.45, a: 0.12, lp: 650, lp1: 1100 }); T('sine', t + 0.68, 720, 480, 0.42, 0.20, { glide: 0.40, a: 0.06 }); },
  peper(t) { for (const q of [0, 0.045]) N('bandpass', t + q, 2600, 1700, 0.035, 0.42, { q: 1.6 }); T('square', t, 190, 150, 0.03, 0.10, { lp: 900 }); },
  snuif(t) { for (const [q, d] of [[0, 0.42], [0.52, 0.72]]) N('bandpass', t + q, 700, 2100, d, 0.42, { a: 0.10, q: 2.2 }); },
  gaap(t) { T('sine', t, 300, 170, 0.55, 0.22, { glide: 0.5, a: 0.12 }); },
  snurk(t) { for (const q of [0, 1.05]) { T('sawtooth', t + q, 74, 96, 0.42, 0.26, { glide: 0.4, a: 0.12, lp: 420, lp1: 900 }); T('sine', t + q + 0.55, 620, 420, 0.30, 0.09, { glide: 0.28, a: 0.05 }); } },
  moe(t) { B('dreun', t, 0.55, { r: 0.8 }); [47, 46, 40].forEach((m, i) => vijf(t + 0.08 + i * 0.2, m, i === 2 ? 0.8 : 0.17, 0.11, { lp: 1300, lp1: 300 })); },
  // menu
  klik(t) { tik(t, 1750, 0.24); T('sine', t, 210, 95, 0.045, 0.4); },
  terug(t) { tik(t, 1100, 0.2); T('sine', t, 160, 70, 0.05, 0.4); },
  koop(t, o) { const k = Math.round(clamp(o.p ?? 0.3) * 5); tik(t, 1900, 0.2); B('kick', t, 0.6); B('snare', t + 0.07, 0.4, { r: 1.15 }); vijf(t + 0.07, 45 + TOON[k % 5] + (k > 4 ? 12 : 0), 0.35, 0.12, { rev: 0.25 }); FX.munt(t + 0.05); },
  niet(t) { T('sawtooth', t, 105, 92, 0.08, 0.35, { lp: 700 }); T('sawtooth', t + 0.1, 92, 74, 0.13, 0.35, { lp: 600 }); },
  tel(t, o) { const f = 1100 + 900 * clamp(o.p ?? 0); T('square', t, f, f, 0.012, 0.09, { lp: 5000 }); },
  ster(t, o) { FX.munt(t); T('sawtooth', t, hz(64 + TOON[Math.round(clamp(o.p ?? 0) * 4)]), hz(64 + TOON[Math.round(clamp(o.p ?? 0) * 4)]), 0.07, 0.07, { lp: 3000 }); },
  record(t) { [[0, 40], [0.14, 40], [0.28, 43], [0.42, 45], [0.62, 52]].forEach(([d, m], i) => { vijf(t + d, m, i === 4 ? 1.1 : 0.11, 0.15, { rev: 0.3 }); B('kick', t + d, 0.7); if (i > 2) B('snare', t + d, 0.5); }); B('crash', t + 0.62, 0.5); B('dreun', t + 0.62, 0.7); },
  ei_tik(t, o) { const p = clamp(o.p ?? 0.3), B1 = (dt, v, r) => { buf.schilNu = buf.schil[(Math.random() * 3) | 0]; B('schilNu', t + dt, v, { r }); }; bukMuziek(0.35, 0.12); B1(0, 0.62, 1.0 - 0.18 * p + 0.08 * Math.random()); if (p > 0.45) B1(0.07 + 0.03 * Math.random(), 0.24 + 0.2 * p, 0.88); if (p > 0.9) B1(0.17, 0.4, 0.78); },
  ei_open(t) { bukMuziek(0.6, 0.35); B('splijt', t, 0.72, { r: 0.9, rev: 0.08 }); vijf(t + 0.42, 52, 0.7, 0.07, { rev: 0.4 }); },
  glim(t, o) { const r = o.r | 0, f = 520 * Math.pow(1.122, (o.n || 1) * 2 + r); T('triangle', t + 0.05, f, f * 1.01, 0.32, 0.16 + 0.03 * r, { a: 0.02, rev: 0.4 }); if (r) T('sine', t + 0.12, f * 1.5, f * 1.5, 0.38, 0.12, { a: 0.02, rev: 0.5 }); if (r > 1) T('sine', t + 0.19, f * 2, f * 2, 0.45, 0.10, { a: 0.02, rev: 0.5 }); if (r > 2) for (let i = 0; i < 5; i++) T('sine', t + 0.22 + i * 0.05, f * (2 + i * 0.5), f * (2 + i * 0.5), 0.16, 0.06, { rev: 0.5 }); },
  // het wijsje van een vondst: hoe zeldzamer, hoe langer en voller. Rang 4 is een hele fanfare
  schat(t, o) {
    const r = clamp(o.r | 0, 0, 4), k = o.kort ? Math.max(0, r - 1) : r, W = [[64, 71], [64, 68, 71, 76], [59, 64, 68, 71, 76, 80], [59, 64, 68, 71, 76, 80, 83, 88], [52, 59, 64, 68, 71, 76, 80, 83, 88, 92]][k], st = [0.09, 0.08, 0.075, 0.07, 0.065][k], e = t + W.length * st; bukMuziek(0.35, 0.5 + k * 0.45);
    W.forEach((m, i) => { T('triangle', t + i * st, hz(m), hz(m), 0.26, 0.24, { rev: 0.3 }); T('square', t + i * st, hz(m), hz(m), 0.10, 0.05, { lp: 3200 }); });
    if (k > 0) for (const m of [64, 68, 71]) T('sawtooth', e, hz(m), hz(m), 0.35 + 0.25 * k, 0.07, { lp: 2400, lp1: 900, a: 0.02, rev: 0.4 });
    if (k > 1) { B('crash', e, 0.16 + 0.07 * k, {}); T('triangle', e, hz(88), hz(88), 0.6, 0.14, { rev: 0.5 }); }
    if (k > 2) [[0.36, 71], [0.50, 76], [0.64, 80], [0.86, 83]].forEach(([d, m]) => { T('triangle', e + d, hz(m), hz(m), 0.30, 0.22, { rev: 0.35 }); T('sawtooth', e + d, hz(m - 12), hz(m - 12), 0.24, 0.07, { lp: 2200 }); });
    if (k > 3) { const q = e + 1.16; for (const m of [52, 59, 64, 68, 71, 76]) T('sawtooth', q, hz(m), hz(m), 1.5, 0.065, { lp: 3000, lp1: 900, a: 0.03, rev: 0.5 }); B('crash', q, 0.42, {}); for (let i = 0; i < 14; i++) { const m = [76, 80, 83, 88][i % 4] + 12 * (i >> 3); T('sine', q + 0.1 + i * 0.07, hz(m), hz(m), 0.2, 0.08, { rev: 0.5 }); } } },
  kaart(t, o) { N('bandpass', t, 900, 5000, 0.07, 0.45, { a: 0.02 }); B('klap', t + 0.08, 0.6, { r: 1.2 }); vijf(t + 0.08, 52 + TOON[Math.round(clamp(o.p ?? 0) * 3)], 0.2, 0.08); },
};
const ALIAS = { tok: 'tik_portier', plof: 'grond', duik: 'dash', stretch: 'rek', launch: 'knal', bounce: 'stuiter', ground: 'grond', dive: 'dash', splat: 'plet', impact: 'inslag', klap: 'vleugel', explosion: 'boem', explosie: 'boem', ontploffing: 'boem', boembes: 'boem', coin: 'munt', munten: 'munt', crit: 'voltreffer', gate: 'poort', gateBreak: 'poortdoor', poortDoor: 'poortdoor', gateCrack: 'poort',
  firework: 'vuurwerk', raketslak: 'slak', vuurvogel: 'vogel', flap: 'vleugel', vleugelslag: 'vleugel', click: 'klik', back: 'terug', buy: 'koop', deny: 'niet', egg: 'ei_tik', eggOpen: 'ei_open', card: 'kaart', tired: 'moe', portier: 'tik_portier', hit: 'tik_portier', helper: 'hulp', hop: 'sprong', plakblub: 'plak', reservevuur: 'doorstart' };
const LICHT = new Set(['munt', 'spat', 'tik', 'tel', 'tok', 'rek', 'niet', 'sprong', 'vleugel', 'krak']); let druk0 = 0, drukN = 0;
const GAP = { munt: 0.06, spat: 0.07, niet: 0.12, rek: 0.07, tel: 0.045, poort: 0.05, stuiter: 0.05, plet: 0.07, inslag: 0.09, krak: 0.05, ei_tik: 0.05, boem: 0.12 };

// ================= muziek =================
// "Knoestbreker": eigen compositie, e-mineur, 146 bpm. Gecomponeerd en gesynthetiseerd in tests/muziek.js, vooraf gerenderd tot
// lussen per laag in audio/m_*.mp3 (tests/muziek_bouw.py). In het spel lopen de lagen synchroon en regelen we alleen volumes: bijna gratis op een telefoon.
const LIED_BPM = { A: 116, B: 140, C: 172, D: 174, E: 172, F: 174, G: 170, H: 164 }; let lied = keuze.lied;
const BPM = { vlucht: LIED_BPM[lied], menu: 98, winkel: 98 };
const LAGEN = { vlucht: ['laag', 'basis', 'riff', 'gitaar', 'arp', 'lead'], menu: ['menu', 'menulead'], winkel: ['menu'] };
const DREMPEL = { riff: 0.16, gitaar: 0.4, arp: 0.58, lead: 0.76 };
const bank = {}; let laadt = {}, cur = null; const oude = [];
function haal(l) { if (bank[l] || laadt[l]) return; laadt[l] = 1; const van = lied; fetch(new URL(`../audio/m_${LAGEN.vlucht.includes(l) ? van + '_' : ''}${l}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(l + ' ' + r.status); return r.arrayBuffer(); }).then((a) => new Promise((ok, nee) => ctx.decodeAudioData(a, ok, nee))).then((b) => { if (van === lied || !LAGEN.vlucht.includes(l)) bank[l] = b; }).catch((e) => { console.warn('muziek', e); setTimeout(() => { laadt[l] = 0; }, 8000); }); }
const maatS = (n) => 240 / BPM[n];
function start(name, t, vanMaat = 0, fade = 0.05) {     // elke lus: 2 maten aanloop + 16 maten + 2 maten uitloop; we lussen maat 1..17
  const g = G(0), m = maatS(name), tr = { name, g, L: {}, lv: {}, b: [], dropT: 0, bouwT: 0, t0: t - (2 + vanMaat) * m }; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + fade); g.connect(busMu);
  for (const l of LAGEN[name]) { const s = ctx.createBufferSource(), lg = G(0); s.buffer = bank[l]; s.loop = true; s.loopStart = m; s.loopEnd = 17 * m; s.connect(lg); lg.connect(g); s.start(t, (2 + vanMaat) * m); tr.b.push(s); tr.L[l] = lg; tr.lv[l] = -1; }
  lagen(tr, t, true); return tr;
}
function lagen(tr, t, meteen) {
  const vl = tr.name === 'vlucht', bouw = t < tr.bouwT, x = t < tr.dropT ? 1 : inten;
  for (const l in tr.L) { let v = 1; if (vl) { v = l === 'laag' ? 1 - clamp((x - 0.14) / 0.05) : l === 'basis' ? clamp((x - 0.14) / 0.05) : clamp((x - DREMPEL[l]) / 0.1); if (bouw) v = l === 'riff' ? 0.5 : l === 'arp' ? 0.8 : 0; }
    if (Math.abs(v - tr.lv[l]) > 0.03 || (v !== tr.lv[l] && (v === 0 || v === 1))) { tr.lv[l] = v; const p = tr.L[l].gain; if (meteen) p.setValueAtTime(v, t); else p.setTargetAtTime(v, t, bouw ? 0.03 : 0.12); } }
}
function weg(tr, t, tau) { tr.g.gain.cancelScheduledValues(t); tr.g.gain.setTargetAtTime(0, t, tau); for (const s of tr.b) s.stop(t + tau * 6); tr.dood = t + tau * 6 + 0.1; oude.push(tr); }
let timer = 0;
function tick() {
  timer = setTimeout(tick, 50);
  try {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime;
    for (let i = oude.length - 1; i >= 0; i--) if (t > oude[i].dood) { oude[i].g.disconnect(); oude.splice(i, 1); }
    if (want) for (const l of LAGEN[want]) haal(l); if (want === 'menu' && bank.menu && bank.menulead) for (const l of LAGEN.vlucht) haal(l);      // vlucht alvast klaarzetten
    if ((cur ? cur.name : null) !== want && (!want || LAGEN[want].every((l) => bank[l]))) {
      const oud = cur, zelfde = oud && want && BPM[oud.name] === BPM[want] ? ((t - oud.t0) / maatS(want) - 2) % 16 : 0;      // menu <-> winkel loopt gewoon door
      if (oud) weg(oud, t, want === 'vlucht' ? 0.06 : 0.15); cur = want ? start(want, t + 0.02, Math.max(0, zelfde), oud && zelfde ? 0.4 : 0.05) : null;
    }
    if (cur) lagen(cur, t);
  } catch (e) { console.warn('muziek', e); }
}
function riser(sec) {     // toon omhoog (zonder windruis) + versnellende roffel
  const t = ctx.currentTime + 0.02, e = 60 / BPM.vlucht / 4, n = Math.max(8, Math.round(sec / e)), g = cur.g; cur.bouwT = t + n * e + 0.6; sec = n * e;
  T('sawtooth', t, 82, 330, sec * 0.1, 0.11, { a: sec * 0.95, glide: sec, lp: 500, lp1: 4000, lt: sec, to: g });
  for (let s = 0; s < n; s++) { const k = s / n; if (s % (k < 0.4 ? 4 : k < 0.75 ? 2 : 1) === 0) B('snare', t + s * e, 0.18 + 0.4 * k, { to: g, r: 0.9 + 0.5 * k }); }
}
function drop() { const t = ctx.currentTime + 0.015, w = cur; weg(w, t, 0.012); cur = start('vlucht', t, 8, 0.004); cur.dropT = t + 8 * maatS('vlucht'); lagen(cur, t, true); B('crash', t, 0.5, { to: busMu }); }
const speelt = () => cur && cur.name === 'vlucht' && ctx && ctx.state === 'running' && !muted && onMu && !paused;
function muVol() { return onMu && !paused ? MUV : 0; }

export const sfx = {
  unlock,
  play(name, o = {}) {
    if (!ctx || ctx.state !== 'running' || muted) return;
    const n = FX[name] ? name : ALIAS[name]; if (!n) return; if (!onFx) { if (n === 'poortdoor') sfx.drop(); return; }
    const t = ctx.currentTime; if (t - (last[n] ?? -9) < (GAP[n] ?? 0.03)) return; const min = LICHT.has(n);      // te veel tegelijk: dan vallen eerst de kleine geluidjes weg
    if (voices > (min ? 26 : 46)) return; if (t - druk0 > 0.08) { druk0 = t; drukN = 0; } if (++drukN > (min ? 3 : 7)) return; last[n] = t;
    try {
      const g = G(o.vol ?? 1); if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); g.connect(p); p.connect(busFx); } else g.connect(busFx);
      out = g; FX[n](t + 0.001, o); out = null;
    } catch (e) { out = null; }
  },
  /** het beginverhaal: eigen muziek. laad() mag vast vooruit; start() geeft een klok terug waar het beeld op meeloopt */
  verhaal: {
    ruw: null, laad() { return this.ruw ||= Promise.all(['v_muziek'].map((n) => fetch(new URL(`../audio/${n}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); }))).catch((e) => { this.ruw = null; throw e; }); },
    async start() {
      const ab = await this.laad(); unlock(); if (!ctx) throw new Error('geen geluid'); const [mu] = await Promise.all(ab.map((b) => ctx.decodeAudioData(b.slice(0)))); if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]); if (ctx.state !== 'running') throw new Error('geluid staat stil');
      const t0 = ctx.currentTime + 0.08, gm = G(onMu ? 0.52 : 0), L = [[mu, gm]].map(([b, g]) => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(g); g.connect(master); s.start(t0); return s; });
      return { get loopt() { return ctx.state === 'running'; }, tijd: () => ctx.currentTime - t0, stop() { const t = ctx.currentTime; for (const g of [gm]) { g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.35); } for (const s of L) try { s.stop(t + 0.4); } catch (e) {} } };
    },
  },
  lied(v) { if (!LIED_BPM[v] || v === lied) return; lied = v; if (cur && cur.name === 'vlucht') { weg(cur, ctx.currentTime, 0.08); cur = null; } BPM.vlucht = LIED_BPM[v]; for (const l of LAGEN.vlucht) { delete bank[l]; laadt[l] = 0; } },
  film: false,      // zolang het beginverhaal loopt mag geen ander liedje beginnen
  music(name, intensity) { if (this.film) return; want = BPM[name] ? name : null; if (intensity !== undefined) inten = clamp(+intensity || 0); },
  riser(sec = 2) { try { if (speelt() && ctx.currentTime > cur.bouwT + 3 && ctx.currentTime > cur.dropT) riser(clamp(sec, 0.6, 5)); } catch (e) {} },
  drop() { try { if (speelt()) drop(); } catch (e) {} },
  wind() { const x = 0; /* geen windruis meer: die suisde bij hoge snelheid overal doorheen */ if (!ctx || !windG || Math.abs(x - wind) < 0.02) return; wind = x; to(windG.gain, x * x * 0.26, 0.1); to(windF.frequency, 260 + 1300 * x, 0.12); },
  slowmo() {},
  /** 0 = gewoon, 1 = alle geluid zwabbert en klinkt dof (in de sporenwolk) */
  kolder(k) { if (k === kolNu) return; kolNu = k; if (!ctx || !kol) return; to(kol.recht.gain, k ? 0 : 1, 0.12); to(kol.nat.gain, k ? 0.95 : 0, 0.12); to(kol.lp.frequency, k ? Math.max(850, 6200 - 4100 * k) : 18000, 0.25); to(kol.a1.gain, 0.022 * k, 0.4); to(kol.a2.gain, 0.0032 * k, 0.4); to(kol.terug.gain, Math.min(0.5, 0.34 * k), 0.3); to(kol.l1.frequency, 0.55 + 0.35 * k, 0.4); },
  pause(p) { paused = !!p; if (ctx) { to(busMu.gain, muVol(), 0.06); if (paused) { wind = 0; to(windG.gain, 0, 0.05); } } },
  get mute() { return muted; },
  set mute(v) { muted = !!v; if (ctx) to(master.gain, muted ? 0 : 0.9, 0.03); },
  setMute({ effect, muziek } = {}) { if (effect !== undefined) onFx = !!effect; if (muziek !== undefined) onMu = !!muziek; if (ctx) { to(busFx.gain, onFx ? FXV : 0, 0.03); to(busMu.gain, muVol(), 0.06); } },
  get names() { return [...Object.keys(FX), ...Object.keys(ALIAS)]; },
  get _stand() { return { ctx: ctx && ctx.state, want, nu: cur && cur.name, inten, lagen: cur && cur.lv, maat: cur && +(((ctx.currentTime - cur.t0) / maatS(cur.name) - 2) % 16).toFixed(1), stemmen: voices, volume: busMu && +busMu.gain.value.toFixed(2) }; },
  // gereedschap voor tests/muziek.js en tests/ui_audio.py: zet alles tijdelijk in een andere (offline) context
  async _in(sec, f, kanalen = 2) {
    const save = [ctx, master, busFx, busMu, duckMu, rev, noiseBuf, buf, out, cur]; const c = new OfflineAudioContext(kanalen, Math.round(44100 * sec), 44100);
    try { build(c); busMu.gain.value = MUV; busFx.gain.value = FXV; cur = null; out = busFx; f({ ctx: c, master, busFx, busMu, rev, G, F, S, T, N, B, lijn, hz, FX }); } finally { [ctx, master, busFx, busMu, duckMu, rev, noiseBuf, buf, out, cur] = save; }
    voices = 0; const b = await c.startRendering(); voices = 0; return b;
  },
  _uit: (n) => { out = n; },
  _fx: (n, sec, o = {}) => sfx._in(sec, () => FX[n](0.01, o)),
};
if (typeof document !== 'undefined') {
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, unlock, { capture: true, passive: true });
  const zicht = () => { if (!ctx) return; try { if (document.hidden) ctx.suspend(); else ctx.resume().catch(() => {}); } catch (e) {} };
  document.addEventListener('visibilitychange', zicht); addEventListener('pagehide', () => { try { ctx && ctx.suspend(); } catch (e) {} }); addEventListener('pageshow', zicht);
}
