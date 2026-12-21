// music.js — procedurele zone-muziek voor Snuf en de Reuzenvogel (alles origineel en live gesynthetiseerd)
//
// ===================================== API =====================================
//   import { music } from './music.js';
//   music.play(zone, { fade = 2, kids = false })   zone: 'menu' | 'kroeg' | 'boomhuis' | 'kikkerclub' | 'race'
//        · idempotent: elke frame aanroepen is goedkoop (zelfde zone = niets doen)
//        · crossfade over `fade` s naar de nieuwe zone; er speelt altijd maar één zone-track
//        · vóór de eerste tik (audio.start()) wordt de wens onthouden en start de muziek zodra audio leeft
//        · terwijl een zone speelt wordt het oude achtergrond-muziekje van audio.js (bus 'music') weggedimd
//   music.stop({ fade = 2 })            fade uit (ambience/sfx van audio.js blijven gewoon)
//   music.setIntensity(x)               0..1 — 'race': meer lagen/open filter/pomp (zet ~1 vlak bij de finish)
//   music.setZoneGain(x)                0..1+ — muziekvolume (mute loopt via audio.setMuted → master)
//   music.setMuffle(m)                  0..1 — 0 helder, 1 'door de muur' (alleen dreun); afgevlakt (techno in de boomhuis-gang)
//   music.setPaused(bool)               pauze: zacht weg + scheduler stil; hervat op de tel
//   music.onBeat(cb)  → unsubscribe     cb(beat, bar, zone) op het moment dat de tel klinkt (±30 ms)
//   music.onNote(cb)  → unsubscribe     cb({ zone, inst, midi, vel, dur }) per gespeelde noot (voor muzikanten-animatie)
//   music.level(inst)                   0..1 'hoe hard speelt dit instrument nu' (vervalt snel) — goedkoop per frame
//   music.setInstGain(inst, x)          per-instrument volume (bv. 0 als een muzikant weg is)
//   music.sting(name)                   'count' (3/2/1-piep) | 'go' | 'countdown' (3-2-1-GO in 3 s) | 'checkpoint' | 'finish' | 'record' | 'fail'
//   music.zone / music.bpm / music.instruments(zone)
// Zones ook: 'techno' (128 bpm club-techno met acid; {kids:true} = kinderdisco).
// Instrumenten per zone (namen voor onNote/level/setInstGain):
//   kroeg:      fiddle, accordion, bass, drums (voetstampen/klappen/tamboerijn), crowd (geroezemoes-bed)
//   boomhuis:   lute (kever), flute (mot), marimba + chimes (paddenstoel-DJ), drums (kikker), bass, pad
//   kikkerclub: rhodes, bass, drums (brushes), vinyl, chimes (alleen kids)
//   race:       bass, arp, lead, pad, drums, fx
//   menu:       harp, musicbox, flute, pad, bass, chimes, drums
//   techno:     drums, acid, stab, pad (kids: bass, stab, lead, chimes), fx
// Alles loopt via audio.js' master → trip/combo/downer-FX vervormen de muziek mee; mute = master.
// CPU: korte look-ahead scheduler (setTimeout 30 ms, ~120 ms vooruit), getokkelde/geslagen klanken zijn
// eenmalig in JS gesynthetiseerde buffers (Karplus-Strong, modaal, FM) → 2 nodes per noot; voice-limits per instrument.

import { audio, audioCore } from './audio.js';

const F32 = Float32Array, TAU = Math.PI * 2;
const SR_S = 32000;                      // samplerate van gegenereerde buffers (geheugen sparen)
const LOOKAHEAD = 0.16, TICK_MS = 30;
const BASE = 0.62;                       // zone-bus niveau (na master 0.9 + compressor)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

// ---------- notatie: "F#5 - A5 ." → midi, -1 = vasthouden, 0 = rust ----------
const NN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nm(s) { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return NN[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; }
const bars = (lines) => lines.map((l) => l.trim().split(/\s+/).map((k) => (k === '.' ? 0 : k === '-' ? -1 : nm(k))));
function holdLen(bar, i) { let n = 1; while (bar[i + n] === -1) n++; return n; }

// =================== DSP in JS: buffers één keer genereren ===================
function biq(x, type, f, Q, sr, db = 0) {
  f = Math.min(f, sr * 0.45);
  const w = TAU * f / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * Q), A = Math.pow(10, db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const xi = x[i], y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
function norm(x, peak) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m > 0) { const k = peak / m; for (let i = 0; i < x.length; i++) x[i] *= k; } return x; }
function fadeTail(x, n) { n = Math.min(n | 0, x.length); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; }
const white = (n) => { const x = new F32(n); for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; return x; };
const sat = (x, d) => { const k = Math.tanh(d); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * d) / k; return x; };

// Karplus-Strong (met allpass-fijnstemming): luit, harp, contrabas
function genKS(sr, f, o) {
  const n = (o.dur * sr) | 0, y = new F32(n), b = o.damp, P = sr / f;
  let N = Math.floor(P - b - 0.1); if (N < 2) N = 2;
  const D = P - b - N, C = (1 - D) / (1 + D), g = Math.pow(10, -3 / (o.t60 * f));
  const ex = new F32(N); let lp = 0; const a = 0.06 + 0.9 * o.bright;
  for (let i = 0; i < N; i++) { lp += a * (Math.random() * 2 - 1 - lp); ex[i] = lp; }
  const pp = Math.max(1, Math.round(N * o.pos));
  for (let i = N - 1; i >= pp; i--) ex[i] -= ex[i - pp];
  let mean = 0; for (let i = 0; i < N; i++) mean += ex[i]; mean /= N;
  let apx = 0, apy = 0;
  for (let i = 0; i < n; i++) {
    const v0 = i >= N ? y[i - N] : 0, v1 = i > N ? y[i - N - 1] : 0, l = (1 - b) * v0 + b * v1;
    const ap = C * l + apx - C * apy; apx = l; apy = ap;
    y[i] = (i < N ? ex[i] - mean : 0) + g * ap;
  }
  if (o.thump) { const m = (0.09 * sr) | 0; for (let i = 0; i < m && i < n; i++) { const t = i / sr; y[i] += o.thump * Math.sin(TAU * f * 0.5 * t) * Math.exp(-t * 40) * Math.min(1, t * 900); } }
  for (const [ff, q, db] of o.body || []) biq(y, 'pk', ff, q, sr, db);
  if (o.hp) biq(y, 'hp', o.hp, 0.7, sr);
  if (o.lp) biq(y, 'lp', o.lp, 0.7, sr);
  return fadeTail(norm(y, 0.8), 0.04 * sr);
}
// modale synthese (som van uitstervende partialen): marimba, speeldoos, klokjes, glazen
function genModal(sr, f, parts, dur, mallet = 0, malletF = 3000) {
  const n = (dur * sr) | 0, y = new F32(n);
  for (const [r, a, t60] of parts) {
    const ff = f * r; if (ff > sr * 0.45) continue;
    const w = TAU * ff / sr, k = 6.9 / t60 / sr, ph = Math.random() * TAU;
    for (let i = 0; i < n; i++) y[i] += a * Math.sin(w * i + ph * 0.1) * Math.exp(-k * i);
  }
  const at = (0.0015 * sr) | 0; for (let i = 0; i < at; i++) y[i] *= i / at;
  if (mallet) { const m = (0.02 * sr) | 0, z = white(m); biq(z, 'bp', malletF, 1.2, sr); for (let i = 0; i < m; i++) y[i] += z[i] * mallet * Math.exp(-i / sr * 260); }
  return fadeTail(norm(y, 0.8), 0.05 * sr);
}
// lo-fi electric piano (FM-'tine' met bark)
function genRhodes(sr, m) {
  const f = mtof(m), dur = 2.1, n = (dur * sr) | 0, y = new F32(n);
  const t60 = clamp(4.2 - (m - 48) * 0.07, 1.2, 4.2), k = 6.9 / t60, tf = f * 7.1;
  const w = TAU * f / sr, wt = TAU * tf / sr, q9 = Math.exp(-9 / sr), q45 = Math.exp(-45 / sr), qk = Math.exp(-k / sr), q3 = Math.exp(-3 / sr), at = 0.0015 * sr;
  let e9 = 1, e45 = 0.2, ek = 1, e3 = 0.3; const hasT = tf < sr * 0.45;
  for (let i = 0; i < n; i++) {
    const ph = w * i, c = Math.sin(ph + (1.25 * e9 + 0.2) * Math.sin(ph));
    const tine = hasT && e45 > 1e-4 ? Math.sin(wt * i) * e45 : 0;
    y[i] = (c + tine) * (i < at ? i / at : 1) * ek * (0.7 + e3);
    e9 *= q9; e45 *= q45; ek *= qk; e3 *= q3;
  }
  sat(y, 1.5); biq(y, 'lp', 5200, 0.7, sr);
  return fadeTail(norm(y, 0.8), 0.06 * sr);
}
function drumGen(sr, kind) {
  const D = { kick: 0.5, kick2: 0.5, kickT: 0.55, kickSoft: 0.45, snare: 0.35, clap: 0.38, hat: 0.14, ohat: 0.6, brush: 0.25, swish: 0.5, shaker: 0.13,
    rim: 0.12, stomp: 0.4, tamb: 0.35, crash: 1.7, snap: 0.14 }[kind] || 0.3;
  const n = (D * sr) | 0, y = new F32(n);
  const metal = (dec) => { const fr = [205.3, 304.4, 369.6, 522.7, 540, 800], z = new F32(n);
    for (let i = 0; i < n; i++) { let s = 0; for (const q of fr) s += Math.sin(TAU * q * 1.7 * i / sr) > 0 ? 1 : -1; z[i] = s / 6 * Math.exp(-i / sr * dec); } return z; };
  if (kind === 'kick' || kind === 'kick2' || kind === 'kickSoft' || kind === 'kickT') {
    const P = kind === 'kickT' ? [46, 210, 42, 4.3, 2.6, 0.55] : kind === 'kick2' ? [52, 220, 38, 5.5, 3, 0.45] : kind === 'kick' ? [50, 130, 30, 7, 1.6, 0.3] : [46, 80, 20, 10, 1.2, 0.12];
    let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (P[0] + P[1] * Math.exp(-t * P[2])) / sr;
      y[i] = Math.sin(ph) * Math.exp(-t * P[3]) * Math.min(1, t * 600) + (t < 0.004 ? (Math.random() * 2 - 1) * P[5] * (1 - t / 0.004) : 0); }
    sat(y, P[4]); if (kind === 'kickSoft') biq(y, 'lp', 700, 0.7, sr);
  } else if (kind === 'snare') {
    const z = biq(white(n), 'hp', 1400, 0.7, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = (Math.sin(TAU * 185 * t) * 0.5 + Math.sin(TAU * 330 * t) * 0.25) * Math.exp(-t * 28) + z[i] * 0.75 * Math.exp(-t * 15); }
  } else if (kind === 'clap') {
    const z = biq(white(n), 'bp', 1150, 1.1, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = z[i] * (t < 0.034 ? Math.exp(-(t % 0.0113) * 230) : 0.9 * Math.exp(-(t - 0.034) * 17)); }
  } else if (kind === 'hat' || kind === 'ohat') {
    const dec = kind === 'hat' ? 55 : 6.5, z = metal(dec), w = white(n);
    for (let i = 0; i < n; i++) y[i] = z[i] * 0.6 + w[i] * 0.5 * Math.exp(-i / sr * dec);
    biq(y, 'hp', 7000, 0.7, sr); biq(y, 'hp', 7000, 0.7, sr);
  } else if (kind === 'brush') {
    const z = biq(white(n), 'bp', 3200, 0.7, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = z[i] * Math.min(1, t * 500) * Math.exp(-t * 22); }
  } else if (kind === 'swish') {
    const z = biq(biq(white(n), 'bp', 2400, 0.5, sr), 'lp', 6000, 0.7, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = z[i] * (t < 0.08 ? (t / 0.08) ** 2 : Math.exp(-(t - 0.08) * 9)); }
  } else if (kind === 'shaker') {
    const z = biq(white(n), 'hp', 5000, 0.7, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = z[i] * (t < 0.014 ? t / 0.014 : Math.exp(-(t - 0.014) * 48)); }
  } else if (kind === 'rim') {
    return genModal(sr, 1750, [[1, 1, 0.035], [2.2, 0.5, 0.02]], D, 0.5, 4000);
  } else if (kind === 'stomp') {
    const z = biq(white(n), 'lp', 600, 0.7, sr); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (48 + 70 * Math.exp(-t * 18)) / sr;
      y[i] = Math.sin(ph) * Math.exp(-t * 11) * Math.min(1, t * 400) + z[i] * 0.7 * Math.exp(-t * 32) + Math.sin(TAU * 185 * t) * 0.25 * Math.exp(-t * 30); }
  } else if (kind === 'tamb') {
    const z = biq(white(n), 'bp', 8200, 2, sr), m = metal(14);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = z[i] * Math.exp(-t * 13) + m[i] * 0.12; }
    biq(y, 'hp', 4500, 0.7, sr);
  } else if (kind === 'crash') {
    const z = metal(1.8), w = white(n);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = (z[i] * 0.5 + w[i] * 0.6 * Math.exp(-t * 2)) * Math.min(1, t * 300); }
    biq(y, 'hp', 3200, 0.7, sr);
  } else if (kind === 'snap') {
    const z = biq(white(n), 'bp', 2300, 2.5, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; y[i] = z[i] * Math.exp(-t * 70) + Math.sin(TAU * 1650 * t) * 0.3 * Math.exp(-t * 90); }
  }
  return fadeTail(norm(y, 0.85), 0.01 * sr);
}
// kroeg-geroezemoes: brabbelende stemmen (zaagtand door formantfilters), lachjes en glazen, naadloos lus
function* genCrowd(sr) {
  const T = 7, n = T * sr, nx = (0.6 * sr) | 0, VOW = [[800, 1200], [500, 900], [450, 1900], [320, 2300], [350, 800], [650, 1700], [600, 1000]];
  const out = [new F32(n), new F32(n)], ENV = new F32(257);
  for (let i = 0; i <= 256; i++) ENV[i] = Math.pow(Math.sin(Math.PI * i / 256), 0.7);
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  const bpc = (f, q) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; return [al / a0, -al / a0, -2 * Math.cos(w) / a0, (1 - al) / a0]; };
  for (let c = 0; c < 2; c++) {
    const y = new F32(n + nx);
    for (let v = 0; v < 5; v++) {
      yield 0;
      const f0b = rand(95, 230), vg = rand(0.4, 1); let i = (rand(0, 0.5) * sr) | 0, ph = 0;
      const st = [0, 0, 0, 0, 0, 0, 0, 0];
      const voice = (len, vow, f0, amp, glide) => {
        const A = bpc(vow[0], 6), B = bpc(vow[1], 8);
        for (let k = 0; k < len && i < n + nx; k++, i++) {
          const e = ENV[(k * 256 / len) | 0] * amp;
          ph += (f0 * (1 + glide * k / len)) / sr; if (ph > 1) ph -= 1; const s = (ph * 2 - 1) * 0.7 + rnd() * 0.3;
          const ya = A[0] * s + A[1] * st[1] - A[2] * st[2] - A[3] * st[3]; st[1] = st[0]; st[0] = s; st[3] = st[2]; st[2] = ya;
          const yb = B[0] * s + B[1] * st[5] - B[2] * st[6] - B[3] * st[7]; st[5] = st[4]; st[4] = s; st[7] = st[6]; st[6] = yb;
          y[i] += (ya + 0.6 * yb) * e;
        }
      };
      while (i < n + nx) {
        if (Math.random() < 0.14) { i += (rand(0.2, 1.1) * sr) | 0; continue; }
        if (Math.random() < 0.012) { for (let h = 0; h < 5; h++) { voice((0.085 * sr) | 0, VOW[0], f0b * 1.4 + h * 8, vg * 1.3, -0.1); i += (0.06 * sr) | 0; } continue; }
        voice((rand(0.07, 0.22) * sr) | 0, pick(VOW), f0b * rand(0.9, 1.15), vg * rand(0.35, 1), rand(-0.15, 0.1));
      }
    }
    for (let k = 0; k < 3; k++) { const cl = genModal(sr, rand(2300, 3100), [[1, 1, 0.5], [2.41, 0.6, 0.35], [3.97, 0.4, 0.2]], 0.5, 0.3, 6000), p = (rand(0, T) * sr) | 0;
      for (let j = 0; j < cl.length && p + j < n + nx; j++) y[p + j] += cl[j] * 0.05; }
    biq(y, 'lp', 2600, 0.7, sr); biq(y, 'hp', 140, 0.7, sr);
    for (let i = 0; i < nx; i++) { const k = i / nx; y[i] = y[i] * k + y[n + i] * (1 - k); }
    out[c].set(y.subarray(0, n));
  }
  const m = Math.max(...out.map((x) => x.reduce((a, b) => Math.max(a, Math.abs(b)), 0)));
  for (const x of out) for (let i = 0; i < n; i++) x[i] *= 0.7 / m;
  return out;
}
// vinyl-kraak: zacht geruis + tikjes + af en toe een plop
function genVinyl(sr) {
  const T = 6, n = T * sr, out = [];
  for (let c = 0; c < 2; c++) {
    const y = biq(white(n), 'lp', 3800, 0.7, sr); for (let i = 0; i < n; i++) y[i] *= 0.025;
    const cr = new F32(n);
    for (let k = 0; k < T * 28; k++) { const p = (Math.random() * (n - 40)) | 0, a = 0.05 + 0.5 * Math.random() ** 3; for (let j = 0; j < 14; j++) cr[p + j] += a * (Math.random() * 2 - 1) * Math.exp(-j / 2.5); }
    biq(cr, 'hp', 1200, 0.7, sr);
    for (let k = 0; k < T * 0.6; k++) { const p = (Math.random() * (n - 400)) | 0; for (let j = 0; j < 300; j++) cr[p + j] += 0.5 * Math.sin(j / 9) * Math.exp(-j / 60); }
    for (let i = 0; i < n; i++) y[i] += cr[i];
    out.push(y);
  }
  return out;
}

// ---------- buffer-cache per AudioContext ----------
const banks = new WeakMap();
function sample(E, key, gen, sr = SR_S) {
  let m = banks.get(E.ctx); if (!m) banks.set(E.ctx, (m = new Map()));
  let b = m.get(key);
  if (!b) {
    const d = gen(sr), chs = Array.isArray(d) ? d : [d];
    b = E.ctx.createBuffer(chs.length, chs[0].length, sr);
    chs.forEach((x, i) => b.getChannelData(i).set(x));
    m.set(key, b);
  }
  return b;
}
// buffer in stukjes bouwen (generator yieldt per stem) zodat er geen lange hapering ontstaat
function job(tr, key, gen, sr, done) {
  const m = banks.get(tr.E.ctx), have = m && m.get(key);
  if (have) { done(have); return; }
  const it = gen(sr), j = { it, run() { const r = it.next(); if (r.done) { done(sample(tr.E, key, () => r.value, sr)); return true; } return false; } };
  if (tr.offline) { while (!j.run()); } else tr.jobs.push(j);
}
function evict(E, prefixes) {
  const m = banks.get(E.ctx); if (!m) return;
  for (const k of [...m.keys()]) if (prefixes.some((p) => k.startsWith(p + ':'))) m.delete(k);
}

// ---------- instrument-presets ----------
const KS = {
  lute: (m) => ({ t60: clamp(1.9 - (m - 48) * 0.03, 0.6, 2), bright: 0.45, damp: 0.3, pos: 0.18, dur: 1.8, body: [[220, 1.2, 4], [520, 1.4, 3], [2600, 1, 1.5]], hp: 90, lp: 5500 }),
  harp: (m) => ({ t60: clamp(3.4 - (m - 48) * 0.05, 1.2, 3.4), bright: 0.4, damp: 0.25, pos: 0.32, dur: 3.0, body: [[380, 1, 2]], hp: 80, lp: 7000 }),
  ubass: () => ({ t60: 1.3, bright: 0.12, damp: 0.48, pos: 0.25, dur: 1.6, body: [[95, 1.2, 5], [260, 1, 3]], hp: 35, lp: 950, thump: 0.3 }),
};
const MODAL = {
  marimba: (sr, m) => { const d = clamp(1.0 - (m - 60) * 0.015, 0.35, 1.2); return genModal(sr, mtof(m), [[1, 1, d], [3.99, 0.35, d * 0.2], [9.9, 0.12, d * 0.07]], d + 0.3, 0.12, 2500); },
  musicbox: (sr, m) => genModal(sr, mtof(m), [[1, 1, 1.8], [2.98, 0.25, 0.5], [5.9, 0.12, 0.2], [9.2, 0.05, 0.1]], 2.0, 0.08, 6000),
  chime: (sr, m) => genModal(sr, mtof(m), [[1, 1, 2.4], [2.76, 0.5, 1.2], [5.4, 0.25, 0.5], [8.93, 0.12, 0.25]], 2.6, 0.05, 7000),
  clink: (sr, m) => genModal(sr, mtof(m), [[1, 1, 0.6], [2.41, 0.6, 0.4], [3.97, 0.4, 0.25], [5.8, 0.25, 0.15]], 0.7, 0.3, 6000),
};
function bufFor(E, I, m) {
  const k = I.kind, p = I.preset;
  if (k === 'ks') return sample(E, p + ':' + m, (sr) => genKS(sr, mtof(m), KS[p](m)));
  if (k === 'modal') return sample(E, p + ':' + m, (sr) => MODAL[p](sr, m));
  if (k === 'rhodes') return sample(E, 'rhodes:' + m, (sr) => genRhodes(sr, m), 24000);
  return null;
}

// ================= engine & tracks =================
const M = { E: null, tracks: [], cur: null, want: null, timer: null, zoneGain: 1, intensity: 0, paused: false, muffle: 0,
  beatCbs: [], noteCbs: [], queue: [], instUser: Object.create(null), duck: null };

const G = (ctx, v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const BQ = (ctx, type, f, Q = 0.7, gn = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; b.gain.value = gn; return b; };
const OSC = (ctx, type, f, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; return o; };
const drop = (nodes) => () => { for (const n of nodes) { try { n.disconnect(); } catch (e) {} } };
function setT(p, v, t, tau) { try { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.setTargetAtTime(v, t, tau); } catch (e) {} }

function makeEngine(ctx, dest, revIn, sfxDest) {
  const E = { ctx, revIn };
  // muur-demping (setMuffle): zone-bus → 2× lowpass → gain → uit (+ wat kamergalm); galm-sends ook gefilterd
  E.bus = G(ctx, BASE * M.zoneGain);
  E.mf1 = BQ(ctx, 'lowpass', 20000, 0.7); E.mf2 = BQ(ctx, 'lowpass', 20000, 0.7); E.mfG = G(ctx, 1); E.mfRev = G(ctx, 0);
  E.bus.connect(E.mf1); E.mf1.connect(E.mf2); E.mf2.connect(E.mfG); E.mfG.connect(dest);
  E.revBus = G(ctx, 1); E.rf = BQ(ctx, 'lowpass', 20000, 0.7); E.revBus.connect(E.rf); E.rf.connect(revIn || dest);
  E.mfG.connect(E.mfRev); E.mfRev.connect(revIn || dest);
  applyMuffle(E, M.muffle, 0.01);
  E.sfx = sfxDest || dest;
  E.noise = sample(E, 'noise:0', (sr) => [white(sr * 2), white(sr * 2)], 22050);
  return E;
}
function applyMuffle(E, m, tau = 0.15) {
  const t = E.ctx.currentTime, fc = 20000 * Math.pow(220 / 20000, m);
  setT(E.mf1.frequency, fc, t, tau); setT(E.mf2.frequency, Math.min(20000, fc * 1.5), t, tau); setT(E.mf1.Q, 0.7 + 1.8 * m, t, tau);
  setT(E.rf.frequency, fc, t, tau); setT(E.mfG.gain, 1 - 0.3 * m, t, tau); setT(E.mfRev.gain, 0.45 * m, t, tau);
}
const driveCurve = (k) => { const c = new F32(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; };
function attach(core) {
  M.E = makeEngine(core.ctx, core.master, core.reverbIn, core.buses && core.buses.sfx && core.buses.sfx.dry);
  // oude achtergrondmuziek van audio.js (bus 'music') via een dim-knop leiden: één muziek tegelijk
  try {
    const b = core.buses.music, ctx = core.ctx;
    const d1 = G(ctx, 1), d2 = G(ctx, 1);
    b.dry.disconnect(core.master); b.dry.connect(d1); d1.connect(core.master);
    b.wet.disconnect(core.reverbIn); b.wet.connect(d2); d2.connect(core.reverbIn);
    M.duck = [d1, d2];
  } catch (e) { M.duck = null; }
}
function setDuck(on) {
  if (!M.duck || !M.E) return;
  const t = M.E.ctx.currentTime;
  for (const d of M.duck) setT(d.gain, on ? 0 : 1, t, on ? 0.4 : 0.8);
}

// instrument-bus: [keten] → gain (× gebruiker) → pan → track.input (+ galm-send)
function mkInst(tr, name, o) {
  const ctx = tr.E.ctx, base = o.gain ?? 1;
  const g = G(ctx, base * (M.instUser[name] ?? 1));
  const chain = o.chain || [];
  for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
  if (chain.length) chain[chain.length - 1].connect(g);
  let out = g;
  if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; tr.nodes.push(p); }
  out.connect(o.dest || tr.input);
  if (o.rev) { const s = G(ctx, o.rev); out.connect(s); s.connect(tr.rev); tr.nodes.push(s); }
  tr.nodes.push(g, ...chain);
  const I = { name, kind: o.kind, preset: o.preset || name, in: chain[0] || g, g, base, max: o.max || 8, ends: [], lastT: -9, lastV: 0, o };
  if (o.kind === 'ks' || o.kind === 'modal' || o.kind === 'rhodes') tr.prefixes.add(o.kind === 'rhodes' ? 'rhodes' : I.preset);
  tr.insts[name] = I;
  return I;
}
function lfo(tr, f, depth, type = 'sine') { const ctx = tr.E.ctx, o = OSC(ctx, type, f), g = G(ctx, depth); o.connect(g); o.start(); tr.loops.push(o); tr.nodes.push(g); return g; }
function loopSrc(tr, buf, dest, vol, rate = 1) {
  const ctx = tr.E.ctx, s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
  const g = G(ctx, vol); s.connect(g); g.connect(dest); s.start(ctx.currentTime + 0.05, Math.random() * buf.duration * 0.9);
  tr.loops.push(s); tr.nodes.push(g); return g;
}

function voiceOk(I, t, dur) {
  if (I.ends.length >= I.max) I.ends = I.ends.filter((e) => e > t);
  if (I.ends.length >= I.max) return false;
  I.ends.push(t + dur); return true;
}
function emit(tr, I, t, midi, vel, dur) {
  if (tr.offline) return;
  if (M.queue.length < 400) M.queue.push({ t, tr, I, ev: { zone: tr.zone, inst: I.name, midi, vel, dur } });
}

// ---- speel een noot op instrument `name` (alle synthese-varianten) ----
function N(tr, name, t, midi, vel, dur) {
  const I = tr.insts[name]; if (!I || vel <= 0) return;
  if (!tr.offline) t = Math.max(t + (Math.random() * 2 - 1) * tr.Z.human, tr.E.ctx.currentTime + 0.005);
  vel *= 1 + rand(-0.12, 0.06);
  const span = I.kind === 'pad' ? dur + 2 : dur + 0.3;
  if (!voiceOk(I, t, span)) return;
  emit(tr, I, t, Array.isArray(midi) ? midi[0] : midi, vel, dur);
  if (tr.mute) return;
  const E = tr.E, ctx = E.ctx;
  switch (I.kind) {
    case 'ks': case 'modal': case 'rhodes': {
      const buf = bufFor(E, I, midi), s = ctx.createBufferSource(), g = G(ctx, vel);
      s.buffer = buf; s.connect(g); g.connect(I.in);
      if (I.wow) I.wow.connect(s.detune);
      let end = t + buf.duration;
      if (I.o.cut) { const c = t + Math.max(dur, 0.05) * I.o.cut; if (c < end) { g.gain.setValueAtTime(vel, c); g.gain.setTargetAtTime(0, c, I.o.rel || 0.06); end = Math.min(end, c + (I.o.rel || 0.06) * 6); } }
      s.start(t); s.stop(end);
      s.onended = () => { try { s.disconnect(); g.disconnect(); if (I.wow) I.wow.disconnect(s.detune); } catch (e) {} };
      break;
    }
    case 'reed': {          // accordeon: zaag + blokgolf iets ontstemd (musette)
      const f = mtof(midi), g = G(ctx, 0), end = t + dur + 0.25;
      const a = OSC(ctx, 'sawtooth', f, -4), b = OSC(ctx, 'square', f, 11);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.02); g.gain.setTargetAtTime(vel * 0.8, t + 0.02, 0.12); g.gain.setTargetAtTime(0, t + dur, 0.035);
      a.connect(g); b.connect(g); g.connect(I.in); a.start(t); b.start(t); a.stop(end); b.stop(end);
      a.onended = drop([a, b, g]);
      break;
    }
    case 'bowed': {         // viool: zaag met scoop, vertraagde vibrato en strijk-zwel
      const f = mtof(midi), g = G(ctx, 0), vg = G(ctx, 0), end = t + dur + 0.3, o = OSC(ctx, 'sawtooth', f);
      o.frequency.setValueAtTime(f * 0.982, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
      I.lfo.connect(vg); vg.connect(o.detune); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(1, t + Math.min(0.3, dur * 0.7) + 0.05);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.75, t + 0.045); g.gain.linearRampToValueAtTime(vel, t + Math.max(0.06, dur * 0.6)); g.gain.setTargetAtTime(0, t + dur, 0.05);
      o.connect(g); g.connect(I.in); o.start(t); o.stop(end);
      o.onended = () => { try { I.lfo.disconnect(vg); } catch (e) {} drop([o, vg, g])(); };
      break;
    }
    case 'flute': {         // fluit: sinus + 2e harmonische + adem-ruis
      const f = mtof(midi), end = t + dur + 0.35, g = G(ctx, 0), o = OSC(ctx, 'sine', f), o2 = OSC(ctx, 'sine', f * 2), g2 = G(ctx, 0.13), vg = G(ctx, 0);
      I.lfo.connect(vg); vg.connect(o.detune); vg.connect(o2.detune); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(1, t + Math.min(0.4, dur) + 0.1);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.07); g.gain.setTargetAtTime(vel * 0.82, t + 0.07, 0.3); g.gain.setTargetAtTime(0, t + dur, 0.06);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(I.in);
      const n = ctx.createBufferSource(); n.buffer = E.noise; n.loop = true;
      const bp = BQ(ctx, 'bandpass', Math.min(f * 2, 9000), 1.6), bg = G(ctx, 0);
      bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(vel * 0.5, t + 0.03); bg.gain.setTargetAtTime(vel * 0.12, t + 0.04, 0.08); bg.gain.setTargetAtTime(0, t + dur, 0.05);
      n.connect(bp); bp.connect(bg); bg.connect(I.in);
      o.start(t); o2.start(t); n.start(t, Math.random() * 1.5); o.stop(end); o2.stop(end); n.stop(end);
      o.onended = () => { try { I.lfo.disconnect(vg); } catch (e) {} drop([o, o2, g2, vg, g, n, bp, bg])(); };
      break;
    }
    case 'pad': {           // akkoord: twee ontstemde zagen per noot, langzame zwel
      const g = G(ctx, 0), att = Math.min(I.o.att ?? 0.9, dur * 0.5), rel = I.o.relT ?? 1.4, end = t + dur + rel * 2.5, oscs = [];
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + att); g.gain.setValueAtTime(vel, t + dur); g.gain.setTargetAtTime(0, t + dur, rel / 2.5);
      for (const m of midi) for (const d of I.o.det || [-8, 8]) { const o = OSC(ctx, I.o.wave || 'sawtooth', mtof(m), d + rand(-3, 3)); o.connect(g); o.start(t); o.stop(end); oscs.push(o); }
      g.connect(I.in); oscs[0].onended = drop([...oscs, g]);
      break;
    }
    case 'sub': {
      const g = G(ctx, 0), o = OSC(ctx, 'sine', mtof(midi)), o2 = OSC(ctx, 'triangle', mtof(midi) * 2), g2 = G(ctx, 0.12), end = t + dur + 0.4;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.03); g.gain.setTargetAtTime(vel * 0.8, t + 0.03, 0.4); g.gain.setTargetAtTime(0, t + dur, 0.08);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(I.in); o.start(t); o2.start(t); o.stop(end); o2.stop(end);
      o.onended = drop([o, o2, g2, g]);
      break;
    }
    case 'sbass': {         // race-synthbas: twee zagen → resonant filter met envelope
      const f = mtof(midi), g = G(ctx, 0), lp = BQ(ctx, 'lowpass', 200, 5), end = t + dur + 0.15;
      const a = OSC(ctx, 'sawtooth', f, 6), b = OSC(ctx, 'square', f / 2, -4), bg = G(ctx, 0.45), cut = 250 + 2600 * tr.int;
      lp.frequency.setValueAtTime(cut, t); lp.frequency.setTargetAtTime(160, t + 0.005, 0.06 + 0.05 * tr.int);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004); g.gain.setTargetAtTime(vel * 0.6, t + 0.01, 0.08); g.gain.setTargetAtTime(0, t + dur, 0.02);
      a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(g); g.connect(I.in); a.start(t); b.start(t); a.stop(end); b.stop(end);
      a.onended = drop([a, b, bg, lp, g]);
      break;
    }
    case 'acid': {          // 303-achtige acid: zaag → resonant filter met accent-envelope en glijdende noten
      const f = mtof(midi), acc = vel > 0.9, g = G(ctx, 0), lp = BQ(ctx, 'lowpass', 300, acc ? 15 : 10), o = OSC(ctx, 'sawtooth', f), end = t + dur + 0.2;
      if (I.slideFrom && t - I.slideAt < 0.05) { o.frequency.setValueAtTime(I.slideFrom, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); }
      const cut = tr.acidCut || 600;
      lp.frequency.setValueAtTime(Math.min(cut * (acc ? 4.5 : 2.6), 9000), t); lp.frequency.setTargetAtTime(cut * 0.6, t + 0.005, acc ? 0.12 : 0.07);
      const v = acc ? vel : vel * 0.75;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.003); g.gain.setTargetAtTime(v * 0.7, t + 0.01, 0.15); g.gain.setTargetAtTime(0, t + dur, 0.015);
      o.connect(lp); lp.connect(g); g.connect(I.in); o.start(t); o.stop(end); o.onended = drop([o, lp, g]);
      I.slideFrom = I.slide ? f : 0; I.slideAt = t + dur;
      break;
    }
    case 'pluckSynth': {    // arp / lead: kort, door gedeeld filter
      const f = mtof(midi), g = G(ctx, 0), end = t + dur + 0.25, oscs = [];
      for (const d of I.o.det || [0]) { const o = OSC(ctx, I.o.wave || 'square', f, d); o.connect(g); oscs.push(o); if (I.lfo) I.lfo.connect(o.detune); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004);
      if (I.o.sustain) { g.gain.setTargetAtTime(vel * 0.7, t + 0.01, 0.15); g.gain.setTargetAtTime(0, t + dur, 0.05); }
      else g.gain.setTargetAtTime(0, t + 0.004, I.o.dec || 0.09);
      g.connect(I.in); for (const o of oscs) { o.start(t); o.stop(end); }
      oscs[0].onended = () => { if (I.lfo) for (const o of oscs) { try { I.lfo.disconnect(o.detune); } catch (e) {} } drop([...oscs, g])(); };
      break;
    }
  }
}
// drum-/percussie-klap (buffer), rate = toonhoogte-variatie
function H(tr, kind, t, vel, inst = 'drums', rate = 1) {
  const I = tr.insts[inst]; if (!I || vel <= 0) return;
  if (!tr.offline) t = Math.max(t + (Math.random() * 2 - 1) * tr.Z.human * 0.6, tr.E.ctx.currentTime + 0.005);
  vel *= 1 + rand(-0.1, 0.05);
  if (!voiceOk(I, t, 0.4)) return;
  emit(tr, I, t, DRUM_ID[kind] || 0, vel, 0.1);
  if (tr.mute) return;
  const ctx = tr.E.ctx, buf = drumBuf(tr.E, kind);
  const s = ctx.createBufferSource(), g = G(ctx, vel); s.buffer = buf; s.playbackRate.value = rate * (1 + rand(-0.02, 0.02));
  s.connect(g); g.connect(I.in); s.start(t); s.onended = drop([s, g]);
}
const drumBuf = (E, kind) => sample(E, 'drum:' + kind, (sr) => drumGen(sr, kind), kind === 'hat' || kind === 'ohat' || kind === 'tamb' ? 44100 : SR_S);
const DRUM_ID = { kickT: 36, kick: 36, kick2: 36, kickSoft: 35, snare: 38, clap: 39, hat: 42, ohat: 46, brush: 40, swish: 40, shaker: 70, rim: 37, stomp: 35, tamb: 54, crash: 49, snap: 41 };

// ================= ZONES (alle melodieën/akkoorden origineel) =================
const ZONES = {};

// ---------- De Zwammenkroeg: gezellige folk-jig in 6/8 ----------
const KR = {
  ch: { D: { acc: [62, 66, 69], r: 38, f: 45 }, G: { acc: [62, 67, 71], r: 43, f: 38 }, A: { acc: [61, 64, 69], r: 45, f: 40 }, Bm: { acc: [62, 66, 71], r: 47, f: 42 } },
  harm: [['D', 'D'], ['D', 'D'], ['G', 'G'], ['A', 'A'], ['D', 'D'], ['D', 'D'], ['G', 'A'], ['D', 'D'],
    ['Bm', 'Bm'], ['Bm', 'Bm'], ['G', 'G'], ['A', 'A'], ['D', 'D'], ['G', 'G'], ['A', 'A'], ['D', 'D']],
  mel: bars([
    'D5 F#5 A5 A5 F#5 A5', 'B5 A5 F#5 E5 F#5 D5', 'G5 F#5 G5 B5 A5 G5', 'F#5 E5 D5 E5 - C#5',
    'D5 F#5 A5 D6 - B5', 'A5 F#5 D5 F#5 E5 D5', 'B4 D5 G5 E5 F#5 E5', 'D5 - - D5 . A4',
    'B5 - F#5 B5 C#6 D6', 'C#6 B5 A5 F#5 - B5', 'G5 A5 B5 D6 B5 G5', 'A5 - E5 C#5 E5 A5',
    'F#5 A5 D6 C#6 B5 A5', 'B5 G5 E5 G5 F#5 E5', 'C#5 E5 A5 G5 E5 C#5', 'D5 - - D5 . .']),
};
ZONES.kroeg = {
  bpm: 112, div: 3, spb: 6, groove: [0, 0.14, 0.08], human: 0.008, gain: 0.95, loop: 32,
  setup(tr) {
    const ctx = tr.E.ctx;
    mkInst(tr, 'fiddle', { kind: 'bowed', gain: 0.085, pan: 0.18, rev: 0.35, max: 4,
      chain: [BQ(ctx, 'highpass', 220), BQ(ctx, 'peaking', 450, 1.2, 4), BQ(ctx, 'peaking', 1900, 1.3, 6), BQ(ctx, 'peaking', 3300, 2, 3), BQ(ctx, 'lowpass', 5200, 0.8)] });
    tr.insts.fiddle.lfo = lfo(tr, 5.7, 16);
    mkInst(tr, 'accordion', { kind: 'reed', gain: 0.06, pan: -0.25, rev: 0.25, max: 9,
      chain: [BQ(ctx, 'lowpass', 2900, 0.7), BQ(ctx, 'peaking', 1150, 1, 5), BQ(ctx, 'highpass', 160)] });
    mkInst(tr, 'bass', { kind: 'ks', preset: 'ubass', gain: 0.42, rev: 0.12, max: 3, cut: 1, rel: 0.08 });
    mkInst(tr, 'drums', { gain: 0.42, rev: 0.25, max: 10, pan: 0.05 });
    mkInst(tr, 'crowd', { gain: 0.2, rev: 0.4 });
    job(tr, 'crowd:0', genCrowd, 16000, (buf) => { if (!tr.killed) loopSrc(tr, buf, tr.insts.crowd.in, 1); });
  },
  warm: [['drum', ['stomp', 'clap', 'tamb']], ['bass', [38, 45, 43, 40, 47, 42]]],
  step(tr, t, s, bar, sd) {
    const b = bar % 16, pass = (bar >> 4) & 1, beat = s < 3 ? 0 : 1, ch = KR.ch[KR.harm[b][beat]], B = s % 3, partB = b >= 8;
    if (B === 0) {
      N(tr, 'bass', t, beat ? ch.f : ch.r, beat ? 0.75 : 0.95, sd * 2.6);
      H(tr, 'stomp', t, beat ? 0.55 : 0.9);
      if (beat && (partB || pass)) H(tr, 'clap', t, 0.5);
      H(tr, 'tamb', t, 0.28);
    } else if (B === 2) {
      for (const m of ch.acc) N(tr, 'accordion', t, m, 0.55, sd * 0.8);
      H(tr, 'tamb', t, 0.14);
    } else if (partB && Math.random() < 0.45) for (const m of ch.acc) N(tr, 'accordion', t, m, 0.32, sd * 0.5);
    if (b % 8 === 7 && beat) H(tr, 'clap', t, 0.45 + 0.1 * B);
    const tok = KR.mel[b][s];
    if (tok > 0) {
      const dur = holdLen(KR.mel[b], s) * sd, acc = B === 0 ? 1 : 0.82;
      if (!pass) N(tr, 'fiddle', t, tok, 0.9 * acc, dur * 0.92);
      else N(tr, 'accordion', t, tok, 0.6 * acc, dur * 0.85);
    }
    if (pass && s === 0) N(tr, 'fiddle', t, ch.acc[2] + 12, 0.5, sd * 5.5);
    if (Math.random() < 0.03) H(tr, 'tamb', t + sd * 0.5, 0.1);
  },
};

// ---------- Feeënboomhuis: warme feeën-folk (band van wezentjes) ----------
const BH = {
  ch: { F: { l: [53, 60, 64, 69, 72], r: 41, p: [57, 60, 64] }, Am: { l: [57, 64, 67, 72, 76], r: 45, p: [57, 60, 64] }, Bb: { l: [58, 65, 69, 72, 77], r: 46, p: [58, 62, 65] },
    C: { l: [55, 60, 64, 67, 72], r: 48, p: [55, 60, 64] }, Dm: { l: [57, 62, 65, 69, 74], r: 50, p: [57, 62, 65] }, Cs: { l: [55, 60, 65, 67, 72], r: 48, p: [55, 60, 65] } },
  prog: ['F', 'Am', 'Bb', 'C', 'Dm', 'Am', 'Bb', ['Cs', 'C']],
  mel: bars(['A5 - C6 - E6 - D6 C6', 'C6 - - - . . E5 G5', 'A5 - D6 - C6 - Bb5 A5', 'G5 - - - . . . .',
    'F5 - A5 C6 D6 - F6 -', 'E6 - D6 C6 A5 - - -', 'D6 - C6 - Bb5 - A5 G5', 'F5 - - - E5 - - -']),
  arp: [0, 2, 1, 3, 2, 4, 3, 2], pent: [77, 79, 81, 84, 86, 89, 91, 93],
};
ZONES.boomhuis = {
  bpm: 96, div: 4, spb: 16, groove: [0, 0.3], human: 0.01, gain: 0.95, loop: 16,
  setup(tr) {
    const ctx = tr.E.ctx;
    mkInst(tr, 'lute', { kind: 'ks', preset: 'lute', gain: 0.5, pan: -0.3, rev: 0.3, max: 8 });
    mkInst(tr, 'flute', { kind: 'flute', gain: 0.07, pan: 0.25, rev: 0.45, max: 3, chain: [BQ(ctx, 'lowpass', 6000), BQ(ctx, 'highpass', 250)] });
    tr.insts.flute.lfo = lfo(tr, 5.0, 14);
    mkInst(tr, 'marimba', { kind: 'modal', preset: 'marimba', gain: 0.45, pan: 0.35, rev: 0.35, max: 8 });
    mkInst(tr, 'chimes', { kind: 'modal', preset: 'chime', gain: 0.12, pan: 0.5, rev: 0.6, max: 8 });
    mkInst(tr, 'bass', { kind: 'ks', preset: 'ubass', gain: 0.45, rev: 0.12, max: 3, cut: 1, rel: 0.1 });
    mkInst(tr, 'pad', { kind: 'pad', gain: 1, rev: 0.5, max: 3, att: 1.2, relT: 1.6, chain: [BQ(ctx, 'lowpass', 1100, 0.6)] });
    mkInst(tr, 'drums', { gain: 0.3, pan: -0.1, rev: 0.25, max: 10 });
  },
  warm: [['drum', ['kickSoft', 'rim', 'brush', 'shaker']], ['lute', [53, 55, 57, 58, 60, 62, 64, 65, 67, 69, 72, 74, 76, 77]], ['bass', [41, 45, 46, 48, 50, 52, 53, 55, 57]], ['marimba', [67, 69, 72, 74, 76, 77, 79, 81, 82, 84]]],
  step(tr, t, s, bar, sd) {
    const b = bar % 8, pass = (bar >> 3) & 1, half = s >= 8 ? 1 : 0, pr = BH.prog[b], ch = BH.ch[Array.isArray(pr) ? pr[half] : pr];
    const nxp = BH.prog[(b + 1) % 8], nx = BH.ch[Array.isArray(nxp) ? nxp[0] : nxp];
    if (s === 0 || (s === 8 && Array.isArray(pr))) N(tr, 'pad', t, ch.p, 0.028, sd * (Array.isArray(pr) ? 8 : 16));
    if (s === 0) N(tr, 'bass', t, ch.r, 0.9, sd * 5);
    if (s === 6) N(tr, 'bass', t, ch.r + 7, 0.6, sd * 3);
    if (s === 10) N(tr, 'bass', t, ch.r, 0.72, sd * 3);
    if (s === 14) N(tr, 'bass', t, nx.r + (Math.random() < 0.5 ? -1 : 2), 0.5, sd * 2);
    if (s % 2 === 0) {
      const v = s % 8 === 0 ? 0.75 : 0.5;
      if (s === 0 && bar % 2 === 0) { for (let i = 0; i < 3; i++) N(tr, 'lute', t + i * 0.018, ch.l[i], 0.6, sd * 8); }
      else N(tr, 'lute', t, ch.l[BH.arp[s / 2]], v, sd * 6);
      const tok = BH.mel[b][s / 2];
      if (tok > 0) {
        const dur = holdLen(BH.mel[b], s / 2) * 2 * sd;
        if (!pass) N(tr, 'flute', t, tok, 0.85, dur * 0.95);
        else N(tr, 'marimba', t, tok - 12, 0.75, dur);
      }
    }
    if (pass && s === 0 && bar % 2 === 0) N(tr, 'flute', t, ch.p[1] + 12, 0.5, sd * 14);
    if (!pass && (s === 3 || s === 7 || s === 11 || s === 14) && Math.random() < 0.35) N(tr, 'marimba', t, pick(ch.l) + 12, 0.32, sd);
    // kikker-drummer
    if (s === 0) H(tr, 'kickSoft', t, 0.85);
    if (s === 10) H(tr, 'kickSoft', t, 0.6);
    if (s === 7 && Math.random() < 0.25) H(tr, 'kickSoft', t, 0.4);
    if (s === 4 || s === 12) { H(tr, 'rim', t, 0.42); H(tr, 'brush', t, 0.35); }
    if (s % 2 === 0) H(tr, 'shaker', t, s % 4 === 2 ? 0.32 : 0.18);
    else if (Math.random() < 0.3) H(tr, 'shaker', t, 0.1);
    if (s % 2 && Math.random() < 0.12) H(tr, 'brush', t, 0.18);
    if (b === 7 && s >= 12) H(tr, 'rim', t, 0.25 + 0.05 * (s - 12));
    // paddenstoel-DJ: klokjes-glissando
    if (bar % 4 === 0 && s === 0) for (let i = 0; i < 5; i++) N(tr, 'chimes', t + i * 0.075, BH.pent[i + (bar % 8 ? 2 : 0)], 0.6 - i * 0.06, 1);
    else if (Math.random() < 0.025) N(tr, 'chimes', t, pick(BH.pent), 0.4, 1);
  },
};

// ---------- De Groene Kamer: rokerige lounge / jazz-hop ----------
const KK = {
  ch: [{ r: 38, v: [53, 57, 60, 64] }, { r: 43, v: [53, 57, 59, 64] }, { r: 36, v: [52, 55, 59, 62] }, { r: 45, v: [55, 58, 61, 65] },
    { r: 41, v: [57, 60, 64, 67] }, { r: 40, v: [55, 59, 62, 66] }, { r: 39, v: [55, 58, 62, 65] }, { r: 43, v: [53, 57, 60, 64] }],
  fill: [74, 77, 79, 81, 84, 86, 72, 69],
};
ZONES.kikkerclub = {
  bpm: 76, kidsBpm: 86, div: 4, spb: 16, groove: [0, 0.34], human: 0.012, gain: 1.0, loop: 8,
  setup(tr) {
    const ctx = tr.E.ctx, K = tr.kids;
    const tone = BQ(ctx, 'lowpass', K ? 9000 : 3400, 0.5); tone.connect(tr.out); tr.input = tone; tr.nodes.push(tone);
    const trem = G(ctx, 0.85); const tl = lfo(tr, 4.2, 0.15); tl.connect(trem.gain);
    mkInst(tr, 'rhodes', { kind: 'rhodes', gain: 0.2, rev: 0.4, max: 12, cut: 1, rel: 0.15, chain: [trem, BQ(ctx, 'lowpass', K ? 6000 : 3000, 0.6)] });
    tr.insts.rhodes.wow = lfo(tr, 0.55, K ? 3 : 9);
    mkInst(tr, 'bass', { kind: 'ks', preset: 'ubass', gain: 0.62, rev: 0.1, max: 3, cut: 1, rel: 0.07 });
    mkInst(tr, 'drums', { gain: 0.36, rev: 0.22, max: 10 });
    mkInst(tr, 'vinyl', { gain: K ? 0.08 : 0.32 });
    loopSrc(tr, sample(tr.E, 'vinyl:0', genVinyl, 22050), tr.insts.vinyl.in, 1);
    if (K) mkInst(tr, 'chimes', { kind: 'modal', preset: 'musicbox', gain: 0.1, pan: 0.4, rev: 0.5, max: 6 });
  },
  warm: [['drum', ['kickSoft', 'swish', 'brush', 'hat', 'snap']], ['rhodes', [52, 53, 55, 57, 58, 59, 60, 61, 62, 64, 65, 66, 67]], ['bass', [36, 38, 39, 40, 41, 43, 45, 47, 48, 50, 52, 55, 57]]],
  step(tr, t, s, bar, sd) {
    const b = bar % 8, ch = KK.ch[b], nx = KK.ch[(b + 1) % 8], K = tr.kids;
    const chord = (c, v, d) => c.v.forEach((m, i) => N(tr, 'rhodes', t + i * 0.009, m, v * (i === 3 ? 0.8 : 1), d));
    if (b % 2 === 0) {
      if (bar === 0 && s === 0) chord(ch, 0.7, sd * 5);
      if (s === 6) chord(ch, 0.5, sd * 2);
      if (s === 11) chord(ch, 0.55, sd * 3);
    } else {
      if (s === 3) chord(ch, 0.5, sd * 2);
      if (s === 8) chord(ch, 0.6, sd * 4);
      if (s === 14) chord(nx, 0.68, sd * 7);
    }
    if (b % 2 === 1 && s >= 4 && s <= 12 && s % 2 === 0 && Math.random() < (K ? 0.3 : 0.2)) N(tr, 'rhodes', t, pick(KK.fill), 0.4, sd * 2);
    // walking bass
    if (s === 0) N(tr, 'bass', t, ch.r, 0.95, sd * 3.6);
    if (s === 4) N(tr, 'bass', t, ch.r + (Math.random() < 0.6 ? 7 : 3), 0.7, sd * 3.6);
    if (s === 8) N(tr, 'bass', t, ch.r + (bar % 2 ? 12 : 10), 0.78, sd * 3.6);
    if (s === 6 && Math.random() < 0.3) N(tr, 'bass', t, ch.r + 12, 0.25, sd * 0.8);
    if (s === 12) N(tr, 'bass', t, nx.r + (Math.random() < 0.5 ? -1 : 1), 0.65, sd * 3.6);
    // brushes
    if (s === 0) H(tr, 'kickSoft', t, 0.9);
    if (s === 10 || (s === 7 && Math.random() < 0.3)) H(tr, 'kickSoft', t, s === 10 ? 0.6 : 0.4);
    if (s === 4 || s === 12) { H(tr, 'swish', t - 0.06, 0.5); H(tr, 'brush', t, 0.55); if (K) H(tr, 'snap', t, 0.45); }
    if (s % 2 === 0) H(tr, 'hat', t, s % 4 === 2 ? 0.22 : 0.13, 'drums', 0.9);
    else if (Math.random() < 0.2) H(tr, 'brush', t, 0.15);
    if (K && s % 2 === 0 && Math.random() < 0.08) N(tr, 'chimes', t, pick([74, 77, 79, 81, 84, 86]), 0.5, 1);
  },
};

// ---------- Race: opzwepend, met intensiteit 0..1 ----------
const RC = {
  ch: [{ r: 40, a: [64, 67, 71, 76], p: [64, 67, 71] }, { r: 36, a: [64, 67, 72, 76], p: [64, 67, 72] }, { r: 43, a: [62, 67, 71, 74], p: [62, 67, 71] }, { r: 38, a: [62, 66, 69, 74], p: [62, 66, 69] },
    { r: 40, a: [64, 67, 71, 76], p: [64, 67, 71] }, { r: 36, a: [64, 67, 72, 76], p: [64, 67, 72] }, { r: 45, a: [64, 69, 72, 76], p: [64, 69, 72] }, { r: 35, a: [63, 66, 71, 75], p: [63, 66, 71] }],
  lead: bars(['B5 - G5 - E5 - G5 A5', 'B5 - - - G5 - E6 -', 'D6 - B5 - G5 - A5 B5', 'A5 - - - F#5 - D5 -',
    'E5 - G5 B5 E6 - D6 B5', 'C6 - B5 - G5 - E5 -', 'A5 - C6 - E6 - D6 C6', 'B5 - - - D#6 - F#6 -']),
  arp: [0, 1, 2, 3, 1, 2, 3, 2],
};
ZONES.race = {
  bpm: 140, div: 4, spb: 16, groove: [0, 0.04], human: 0.003, gain: 0.9, loop: 8,
  setup(tr) {
    const ctx = tr.E.ctx;
    tr.pump = G(ctx, 1); tr.pump.connect(tr.input); tr.nodes.push(tr.pump);
    mkInst(tr, 'bass', { kind: 'sbass', gain: 0.2, dest: tr.pump, max: 4, chain: [BQ(ctx, 'highpass', 35)] });
    const af = BQ(ctx, 'lowpass', 900, 3);
    mkInst(tr, 'arp', { kind: 'pluckSynth', wave: 'square', dec: 0.08, gain: 0.09, pan: 0.2, rev: 0.25, dest: tr.pump, max: 6, chain: [af] });
    tr.arpF = af;
    const dl = ctx.createDelay(1); dl.delayTime.value = 60 / 140 * 0.75; const fb = G(ctx, 0.35), dg = G(ctx, 0.35);
    tr.insts.arp.g.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(dg); dg.connect(tr.input); tr.nodes.push(dl, fb, dg);
    mkInst(tr, 'lead', { kind: 'pluckSynth', wave: 'sawtooth', det: [-9, 9], sustain: true, gain: 0.08, pan: -0.1, rev: 0.35, max: 3, chain: [BQ(ctx, 'lowpass', 3200, 0.8)] });
    tr.insts.lead.lfo = lfo(tr, 5.5, 12);
    tr.insts.lead.g.connect(dl);
    mkInst(tr, 'pad', { kind: 'pad', gain: 1, rev: 0.45, dest: tr.pump, max: 3, att: 0.4, relT: 0.8, chain: [BQ(ctx, 'lowpass', 2400, 0.7)] });
    mkInst(tr, 'drums', { gain: 0.21, rev: 0.12, max: 12 });
    mkInst(tr, 'fx', { gain: 0.3, rev: 0.5 });
  },
  warm: [['drum', ['kick2', 'hat', 'ohat', 'clap', 'snare', 'crash']]],
  step(tr, t, s, bar, sd) {
    const I = tr.int, b = bar % 8, ch = RC.ch[b];
    if (s === 0) setT(tr.arpF.frequency, 700 + 5200 * I * I, t, 0.4);
    if (s % 4 === 0 && (I > 0.15 || s % 8 === 0)) {
      H(tr, 'kick2', t, 0.95);
      const d = 0.2 + 0.5 * I; tr.pump.gain.setValueAtTime(1 - d, t); tr.pump.gain.setTargetAtTime(1, t + 0.01, 0.07);
    }
    if (s % 4 === 2) N(tr, 'bass', t, s % 8 === 2 ? ch.r : ch.r + 12, 0.85, sd * 1.6);
    if (I > 0.5 && s % 4 === 3) N(tr, 'bass', t, ch.r + 12, 0.5, sd * 0.8);
    if (I > 0.5 && s % 4 === 1) N(tr, 'bass', t, ch.r, 0.45, sd * 0.8);
    if (I > 0.08 && s % 2 === 0) { if (s % 4 === 2 && I > 0.4) H(tr, 'ohat', t, 0.2); else H(tr, 'hat', t, s % 4 === 2 ? 0.45 : 0.3); }
    if (I > 0.55 && s % 2 === 1) H(tr, 'hat', t, 0.18);
    if (I > 0.3 && (s === 4 || s === 12)) { H(tr, 'clap', t, 0.7); if (I > 0.6) H(tr, 'snare', t, 0.4); }
    if (I > 0.72 && b === 7 && s >= 8) H(tr, 'snare', t, 0.22 + (s - 8) * 0.07);
    if (I > 0.22) N(tr, 'arp', t, ch.a[RC.arp[s % 8]] + (I > 0.8 && s % 8 >= 4 ? 12 : 0), 0.5 + 0.3 * (s % 4 === 0), sd * 0.9);
    if (I > 0.45 && s === 0) N(tr, 'pad', t, ch.p, 0.012 + 0.016 * I, sd * 15);
    if (I > 0.68 && s % 2 === 0) { const tok = RC.lead[b][s / 2]; if (tok > 0) N(tr, 'lead', t, tok, 0.8, holdLen(RC.lead[b], s / 2) * 2 * sd * 0.92); }
    if (I > 0.5 && b === 0 && s === 0) H(tr, 'crash', t, 0.5);
    if (I > 0.6 && b === 6 && s === 0) riser(tr, t, sd * 32, 0.5 * I);
  },
};
function riser(tr, t, dur, vel) {
  const I = tr.insts.fx; if (!I || tr.mute) return;
  const ctx = tr.E.ctx, n = ctx.createBufferSource(), bp = BQ(ctx, 'bandpass', 300, 2.5), g = G(ctx, 0);
  n.buffer = tr.E.noise; n.loop = true;
  bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.03);
  n.connect(bp); bp.connect(g); g.connect(I.in); n.start(t); n.stop(t + dur + 0.05); n.onended = drop([n, bp, g]);
}

// ---------- Titel/kaart: dromerig nachtjungle-thema ----------
const MN = {
  ch: [{ r: 45, p: [57, 60, 64, 71], h: [57, 64, 69, 71, 72, 76] }, { r: 41, p: [53, 57, 64, 71], h: [53, 60, 64, 69, 71, 76] }, { r: 48, p: [55, 59, 64, 72], h: [55, 60, 64, 67, 71, 76] },
    { r: 40, p: [55, 59, 62, 64], h: [52, 59, 62, 67, 71, 74] }, { r: 38, p: [53, 57, 60, 64], h: [50, 57, 60, 64, 65, 69] }, { r: 41, p: [57, 60, 64, 65], h: [53, 60, 64, 65, 69, 72] },
    { r: 43, p: [55, 59, 62, 64], h: [55, 59, 62, 64, 67, 71] }, { r: 40, p: [52, 57, 59, 64], h: [52, 57, 59, 64, 69, 71] }],
  e: { r: 40, p: [52, 56, 59, 64], h: [52, 56, 59, 64, 68, 71] },
  mel: bars(['E5 - - B5 A5 - - .', 'C6 - B5 - A5 - E5 -', 'G5 - - E5 G5 - C6 -', 'B5 - - - . . . .',
    'A5 - - F5 E5 - D5 -', 'C5 - E5 - A5 - G5 -', 'B5 - D6 - E6 - D6 B5', 'B5 - - - G#5 - - .']),
  pent: [81, 84, 86, 88, 91, 93],
};
ZONES.menu = {
  bpm: 68, div: 2, spb: 8, groove: [0, 0.08], human: 0.012, gain: 0.95, loop: 16,
  setup(tr) {
    const ctx = tr.E.ctx;
    mkInst(tr, 'harp', { kind: 'ks', preset: 'harp', gain: 0.42, pan: -0.25, rev: 0.55, max: 10 });
    mkInst(tr, 'musicbox', { kind: 'modal', preset: 'musicbox', gain: 0.32, pan: 0.2, rev: 0.6, max: 6 });
    mkInst(tr, 'flute', { kind: 'flute', gain: 0.11, pan: 0.15, rev: 0.6, max: 3, chain: [BQ(ctx, 'lowpass', 5000), BQ(ctx, 'highpass', 250)] });
    tr.insts.flute.lfo = lfo(tr, 4.6, 12);
    const pf = BQ(ctx, 'lowpass', 1000, 0.8); lfo(tr, 0.07, 350).connect(pf.frequency);
    mkInst(tr, 'pad', { kind: 'pad', gain: 1, rev: 0.7, max: 3, att: 2, relT: 2.5, det: [-9, 0, 9], chain: [pf] });
    mkInst(tr, 'bass', { kind: 'sub', gain: 0.11, max: 2 });
    mkInst(tr, 'chimes', { kind: 'modal', preset: 'chime', gain: 0.1, pan: 0.5, rev: 0.8, max: 6 });
    mkInst(tr, 'drums', { gain: 0.14, rev: 0.4, max: 4, pan: -0.3 });
  },
  warm: [['drum', ['shaker']], ['harp', [50, 52, 53, 55, 56, 57, 59, 60, 62, 64, 65, 67, 68, 69, 71, 72, 74, 76]], ['musicbox', [72, 76, 79, 81, 83, 84, 86, 88]]],
  step(tr, t, s, bar, sd) {
    const b = bar % 8, pass = (bar >> 3) & 1, ch = b === 7 && s >= 4 ? MN.e : MN.ch[b];
    if (s === 0) { N(tr, 'pad', t, ch.p, 0.02, sd * (b === 7 ? 4 : 8)); N(tr, 'bass', t, ch.r, 0.55, sd * 7.5); }
    if (b === 7 && s === 4) { N(tr, 'pad', t, ch.p, 0.02, sd * 4); }
    if (Math.random() < 0.82) N(tr, 'harp', t, ch.h[(s + (bar & 1) * 2) % 6], s % 2 ? 0.35 : 0.5, sd * 8);
    const tok = MN.mel[b][s];
    if (tok > 0) {
      const dur = holdLen(MN.mel[b], s) * sd;
      if (!pass) N(tr, 'musicbox', t, tok + 12, 0.6, dur);
      else { N(tr, 'flute', t, tok, 0.75, dur * 0.95); if (Math.random() < 0.3) N(tr, 'musicbox', t + sd, tok + 12, 0.3, sd); }
    }
    if (Math.random() < 0.08) N(tr, 'chimes', t, pick(MN.pent), 0.5, 1.5);
    if (pass && s % 2 === 1) H(tr, 'shaker', t, 0.25);
  },
};

// ---------- Techno (kikkerclub-VIP; door de muur in de gang via setMuffle) — kids: vrolijke kinderdisco ----------
const TK = {
  acid: [[[45, 1, 0], 0, [45, 0, 0], [57, 0, 1], [55, 0, 0], 0, [45, 1, 0], [48, 0, 0], [45, 0, 0], 0, [52, 1, 0], [45, 0, 1], [43, 0, 0], [45, 0, 0], 0, [50, 1, 0]],
    [[45, 1, 0], [45, 0, 0], 0, [57, 1, 1], [56, 0, 1], [55, 0, 0], 0, [45, 0, 0], [48, 1, 0], 0, [45, 0, 0], [52, 0, 1], [53, 0, 0], 0, [45, 1, 0], [43, 0, 1]]],
  stab: [57, 60, 64, 71], pad: [[45, 52, 57, 60], [41, 48, 53, 57]],
  kch: [{ b: 36, a: [64, 67, 72] }, { b: 43, a: [62, 67, 71] }, { b: 45, a: [64, 69, 72] }, { b: 41, a: [65, 69, 72] }],
  kmel: bars(['E6 - G6 E6 D6 - C6 -', 'D6 - B5 - G5 - B5 D6', 'C6 - E6 - A6 - G6 E6', 'F6 - E6 - D6 - C6 -']),
};
ZONES.techno = {
  bpm: 128, kidsBpm: 126, div: 4, spb: 16, groove: [0, 0.02], human: 0.002, gain: 0.9, loop: 16,
  setup(tr) {
    const ctx = tr.E.ctx, K = tr.kids;
    tr.pump = G(ctx, 1); tr.pump.connect(tr.input); tr.nodes.push(tr.pump);
    mkInst(tr, 'drums', { gain: 0.25, rev: 0.06, max: 14 });
    const dl = ctx.createDelay(1); dl.delayTime.value = 60 / tr.bpm * 0.75; const fb = G(ctx, 0.38), dg = G(ctx, 0.3);
    dl.connect(fb); fb.connect(dl); dl.connect(dg); dg.connect(tr.input); tr.nodes.push(dl, fb, dg);
    if (!K) {
      const sh = ctx.createWaveShaper(); sh.curve = driveCurve(2.5);
      mkInst(tr, 'acid', { kind: 'acid', gain: 0.075, rev: 0.12, dest: tr.pump, max: 5, chain: [sh, BQ(ctx, 'highpass', 45)] });
      mkInst(tr, 'stab', { kind: 'pluckSynth', wave: 'sawtooth', det: [-12, 12], dec: 0.12, gain: 0.045, rev: 0.4, dest: tr.pump, max: 8, chain: [BQ(ctx, 'lowpass', 1500, 1.5)] });
      mkInst(tr, 'pad', { kind: 'pad', gain: 1, rev: 0.6, dest: tr.pump, max: 3, att: 2, relT: 2, chain: [BQ(ctx, 'lowpass', 650, 0.8)] });
    } else {
      mkInst(tr, 'bass', { kind: 'pluckSynth', wave: 'square', dec: 0.14, gain: 0.1, dest: tr.pump, max: 3, chain: [BQ(ctx, 'lowpass', 900, 1)] });
      mkInst(tr, 'stab', { kind: 'pluckSynth', wave: 'square', det: [-8, 8], dec: 0.1, gain: 0.04, rev: 0.35, dest: tr.pump, max: 8, chain: [BQ(ctx, 'lowpass', 4200, 0.8)] });
      mkInst(tr, 'lead', { kind: 'pluckSynth', wave: 'triangle', dec: 0.2, gain: 0.13, rev: 0.4, max: 3, chain: [BQ(ctx, 'lowpass', 6000)] });
      mkInst(tr, 'chimes', { kind: 'modal', preset: 'chime', gain: 0.08, pan: 0.4, rev: 0.6, max: 6 });
    }
    tr.insts.stab.g.connect(dl);
    mkInst(tr, 'fx', { gain: 0.3, rev: 0.5 });
  },
  warm: [['drum', ['kickT', 'kick', 'hat', 'ohat', 'clap', 'snare', 'crash', 'rim']]],
  step(tr, t, s, bar, sd) {
    const K = tr.kids, b = bar % 16, build = b >= 12, gap = b === 15 && s >= 12;
    if (s % 4 === 0 && !gap) {
      H(tr, K ? 'kick' : 'kickT', t, 0.95);
      const d = K ? 0.25 : 0.42; tr.pump.gain.setValueAtTime(1 - d, t); tr.pump.gain.setTargetAtTime(1, t + 0.01, 0.08);
    }
    if (s % 4 === 2) H(tr, 'ohat', t, K ? 0.3 : 0.26);
    else if (s % 2 === 1 || build) H(tr, 'hat', t, (s % 2 ? 0.13 : 0.2) + (build ? 0.06 : 0));
    if ((s === 4 || s === 12) && !gap) H(tr, 'clap', t, 0.6);
    if (!K && bar % 2 && (s === 7 || s === 13)) H(tr, 'rim', t, 0.22);
    if (b === 14 && s % 4 === 0) H(tr, 'snare', t, 0.22);
    if (b === 15 && s % 2 === 0) H(tr, 'snare', t, 0.22 + s * 0.035);
    if (b === 12 && s === 0) riser(tr, t, sd * 60, 0.45);
    if (b === 0 && s === 0 && bar > 0) H(tr, 'crash', t, 0.4);
    if (!K) {
      if (s === 0) tr.acidCut = 260 + 900 * (0.5 - 0.5 * Math.cos(TAU * (bar % 32) / 32)) + (build ? (b - 11) * 320 : 0);
      const ph = TK.acid[bar % 2][s];
      if (ph && !gap) { tr.insts.acid.slide = !!ph[2]; N(tr, 'acid', t, ph[0], ph[1] ? 1 : 0.7, ph[2] ? sd * 1.05 : sd * 0.55); }
      if ((bar % 2 === 1 && (s === 3 || s === 10)) || (b % 4 === 3 && s === 14)) for (const m of TK.stab) N(tr, 'stab', t, m, 0.6, sd * 0.8);
      if (s === 0 && bar % 4 === 0) N(tr, 'pad', t, TK.pad[(bar >> 2) % 2], 0.018, sd * 62);
    } else {
      const ch = TK.kch[bar % 4];
      if (s % 4 === 2) N(tr, 'bass', t, ch.b + 12, 0.85, sd * 1.5);
      else if (s % 4 === 0) N(tr, 'bass', t, ch.b, 0.6, sd * 0.9);
      if (s === 6 || s === 14) for (const m of ch.a) N(tr, 'stab', t, m, 0.55, sd * 0.8);
      if ((bar % 8 >= 4 || build) && s % 2 === 0) { const tok = TK.kmel[bar % 4][s / 2]; if (tok > 0) N(tr, 'lead', t, tok, 0.7, holdLen(TK.kmel[bar % 4], s / 2) * 2 * sd); }
      if (build && s % 4 === 0) N(tr, 'chimes', t, pick([84, 88, 91, 96]), 0.4, 1);
    }
  },
};

// ---------- track-beheer ----------
function createTrack(E, zone, opts = {}) {
  const Z = ZONES[zone], ctx = E.ctx, t0 = ctx.currentTime;
  const tr = { E, Z, zone, kids: !!opts.kids, insts: {}, loops: [], nodes: [], jobs: [], prefixes: new Set(), step: 0, next: t0 + 0.12, t0,
    int: M.intensity, bpm: (opts.kids && Z.kidsBpm) || Z.bpm, offline: !!opts.offline, dead: false, deadAt: 0, mute: false };
  tr.out = G(ctx, 0); tr.out.connect(E.bus); tr.input = tr.out;
  tr.rev = G(ctx, 1); tr.rev.connect(E.revBus);
  Z.setup(tr);
  const fade = Math.max(0.05, opts.fade ?? 2);
  tr.out.gain.setValueAtTime(0, t0); tr.out.gain.linearRampToValueAtTime(Z.gain, t0 + fade);
  tr.warm = [];
  for (const [inst, notes] of Z.warm || []) for (const m of notes) tr.warm.push([inst, m]);
  return tr;
}
function warmSome(tr, budgetMs) {
  const t0 = performance.now();
  while ((tr.warm.length || tr.jobs.length) && performance.now() - t0 < budgetMs) {
    if (tr.jobs.length) { if (tr.jobs[0].run()) tr.jobs.shift(); continue; }
    const [i, m] = tr.warm.shift();
    if (i === 'drum') drumBuf(tr.E, m); else if (tr.insts[i]) bufFor(tr.E, tr.insts[i], m);
  }
}
function fadeOutTrack(tr, fade) {
  if (tr.dead) return;
  const t = tr.E.ctx.currentTime; fade = Math.max(0.05, fade);
  tr.dead = true; tr.deadAt = t + fade + 0.4;
  try { tr.out.gain.cancelScheduledValues(t); tr.out.gain.setValueAtTime(tr.out.gain.value, t); tr.out.gain.linearRampToValueAtTime(0, t + fade); } catch (e) {}
}
function killTrack(tr) {
  tr.killed = true; tr.jobs.length = 0;
  for (const s of tr.loops) { try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} }
  for (const n of tr.nodes) { try { n.disconnect(); } catch (e) {} }
  try { tr.out.disconnect(); tr.rev.disconnect(); } catch (e) {}
  for (const I of Object.values(tr.insts)) I.ends.length = 0;
  const live = new Set(); for (const o of M.tracks) if (o !== tr) for (const p of o.prefixes) live.add(p);
  evict(tr.E, [...tr.prefixes].filter((p) => !live.has(p)));
  M.queue = M.queue.filter((q) => q.tr !== tr);
}
function scheduleTrack(tr, now, horizon) {
  const Z = tr.Z, sd = 60 / tr.bpm / Z.div;
  if (!tr.offline && tr.next < now) {
    // te laat (haperende frame): de gemiste stapjes overslaan maar het ritme-raster houden; na lange pauze opnieuw beginnen
    if (now - tr.next > 1.5) tr.next = now + 0.05;
    else while (tr.next < now) { tr.next += sd; tr.step++; }
  }
  tr.mute = !tr.offline && audio.muted;                          // stil? dan alleen tellen (callbacks lopen door)
  let guard = 0;
  while (tr.next < horizon && guard++ < 48) {
    const s = tr.step % Z.spb, bar = Math.floor(tr.step / Z.spb);
    const t = tr.next + (Z.groove ? Z.groove[s % Z.groove.length] * sd : 0);
    tr.int += (M.intensity - tr.int) * Math.min(1, sd * 1.5);
    if (s % Z.div === 0 && !tr.offline && !tr.dead) M.queue.push({ t: tr.next, tr, beat: [tr.step / Z.div, bar, tr.zone] });
    try { Z.step(tr, t, s, bar, sd); } catch (e) { console.warn('music step', e); }
    tr.next += sd; tr.step++;
  }
}
function dispatch(now) {
  if (!M.queue.length) return;
  const keep = [];
  for (const q of M.queue) {
    if (q.t > now) { keep.push(q); continue; }
    if (q.beat) { for (const cb of M.beatCbs) { try { cb(q.beat[0], q.beat[1], q.beat[2]); } catch (e) {} } }
    else { q.I.lastT = q.t; q.I.lastV = q.ev.vel; for (const cb of M.noteCbs) { try { cb(q.ev); } catch (e) {} } }
  }
  M.queue = keep;
}
function startWanted() {
  const w = M.want, E = M.E;
  if (!w || !E || !ZONES[w.zone]) return;
  if (M.cur && !M.cur.dead && M.cur.zone === w.zone && M.cur.kids === !!w.opts.kids) return;
  if (M.cur) fadeOutTrack(M.cur, w.opts.fade ?? 2);
  M.cur = createTrack(E, w.zone, w.opts);
  M.tracks.push(M.cur);
  setDuck(true);
}
function loop() {
  M.timer = null;
  try {
    const core = audioCore();
    if (!M.E && core && core.ctx && core.master) attach(core);
    const E = M.E;
    if (E && E.ctx.state === 'running') {
      const now = E.ctx.currentTime;
      if (M.want) startWanted();
      for (const tr of M.tracks) if (tr.warm.length || tr.jobs.length) { warmSome(tr, 8); break; }
      if (!M.paused) for (const tr of M.tracks) {
        if ((tr.warm.length || tr.jobs.length) && now < tr.t0 + 1.5) { tr.next = Math.max(tr.next, now + 0.1); continue; }
        if (!tr.dead || now < tr.deadAt - 0.3) scheduleTrack(tr, now, now + LOOKAHEAD);
      }
      dispatch(now);
      for (const tr of M.tracks.slice()) if (tr.dead && now > tr.deadAt) { M.tracks.splice(M.tracks.indexOf(tr), 1); killTrack(tr); if (M.cur === tr) M.cur = null; }
    }
  } catch (e) { console.warn('music', e); }
  if (M.want || M.tracks.length) M.timer = setTimeout(loop, M.E ? TICK_MS : 250);
}
const kick = () => { if (!M.timer) M.timer = setTimeout(loop, 0); };

// ================= STINGS (race) =================
function brass(E, t, m, vel, dur, dest, rev) {
  const ctx = E.ctx, f = mtof(m), g = G(ctx, 0), lp = BQ(ctx, 'lowpass', 500, 1.2), end = t + dur + 0.5, oscs = [];
  for (const d of [-7, 0, 7]) { const o = OSC(ctx, 'sawtooth', f, d); o.connect(lp); o.start(t); o.stop(end); oscs.push(o); }
  lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(800 + 2600 * vel, t + 0.06); lp.frequency.setTargetAtTime(1200, t + 0.1, 0.3); lp.frequency.setTargetAtTime(300, t + dur, 0.1);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.06, t + 0.03); g.gain.setTargetAtTime(vel * 0.045, t + 0.05, 0.2); g.gain.setTargetAtTime(0, t + dur, 0.12);
  lp.connect(g); g.connect(dest); if (rev) { const s = G(ctx, 0.4); g.connect(s); s.connect(rev); oscs.push(s); }
  oscs[0].onended = drop([...oscs, lp, g]);
}
function blip(E, t, m, vel, dur, dest) {
  const ctx = E.ctx, g = G(ctx, 0), o = OSC(ctx, 'square', mtof(m)), o2 = OSC(ctx, 'sine', mtof(m) * 2), lp = BQ(ctx, 'lowpass', 4000);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.09, t + 0.005); g.gain.setValueAtTime(vel * 0.09, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.03);
  o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o2.start(t); o.stop(t + dur + 0.2); o2.stop(t + dur + 0.2); o.onended = drop([o, o2, lp, g]);
}
function hitTo(E, kind, t, vel, dest) {
  const ctx = E.ctx, buf = drumBuf(E, kind), s = ctx.createBufferSource(), g = G(ctx, vel);
  s.buffer = buf; s.connect(g); g.connect(dest); s.start(t); s.onended = drop([s, g]);
}
function modalTo(E, preset, t, m, vel, dest) {
  const ctx = E.ctx, buf = sample(E, preset + ':' + m, (sr) => MODAL[preset](sr, m)), s = ctx.createBufferSource(), g = G(ctx, vel);
  s.buffer = buf; s.connect(g); g.connect(dest); s.start(t); s.onended = drop([s, g]);
}
function playSting(E, name, t) {
  const d = E.sfx, rv = E.revBus;
  if (name === 'count') { blip(E, t, 76, 1, 0.16, d); hitTo(E, 'rim', t, 0.25, d); }
  else if (name === 'go') { blip(E, t, 88, 1, 0.35, d); for (const m of [64, 68, 71, 76]) brass(E, t, m, 0.9, 0.45, d, rv); hitTo(E, 'kick2', t, 0.6, d); hitTo(E, 'crash', t, 0.3, d); }
  else if (name === 'countdown') { for (let i = 0; i < 3; i++) playSting(E, 'count', t + i); playSting(E, 'go', t + 3); }
  else if (name === 'checkpoint') { [83, 88, 92].forEach((m, i) => modalTo(E, 'chime', t + i * 0.07, m, 0.22, d)); }
  else if (name === 'finish' || name === 'record') {
    const bt = 0.12;
    [[52, 0], [56, 1], [59, 2], [64, 3]].forEach(([m, i]) => brass(E, t + i * bt, m + 12, 0.8, bt * 0.9, d, rv));
    for (const m of [52, 59, 64, 68, 71]) brass(E, t + 4 * bt, m + (m < 60 ? 0 : 0), 1, 1.3, d, rv);
    hitTo(E, 'kick2', t + 4 * bt, 0.7, d); hitTo(E, 'crash', t + 4 * bt, 0.45, d);
    for (let i = 0; i < 6; i++) hitTo(E, 'snare', t + i * bt * 0.66, 0.12 + i * 0.05, d);
    const casc = name === 'record' ? [76, 80, 83, 88, 92, 95, 100] : [83, 88, 92, 95];
    casc.forEach((m, i) => modalTo(E, 'chime', t + 4 * bt + 0.15 + i * 0.08, m, 0.2, rv));
    if (name === 'record') for (const m of [64, 68, 71, 76]) brass(E, t + 4 * bt + 1.0, m + 12, 0.9, 1.0, d, rv);
  }
  else if (name === 'fail') { brass(E, t, 59, 0.6, 0.25, d, rv); brass(E, t + 0.28, 58, 0.6, 0.6, d, rv); }
}

// ================= PUBLIEKE API =================
export const music = {
  get zone() { return M.want ? M.want.zone : null; },
  get bpm() { return M.cur ? M.cur.bpm : 0; },
  get intensity() { return M.intensity; },
  instruments(zone) { return { kroeg: ['fiddle', 'accordion', 'bass', 'drums', 'crowd'], boomhuis: ['lute', 'flute', 'marimba', 'chimes', 'drums', 'bass', 'pad'],
    kikkerclub: ['rhodes', 'bass', 'drums', 'vinyl', 'chimes'], race: ['bass', 'arp', 'lead', 'pad', 'drums', 'fx'],
    techno: ['drums', 'acid', 'stab', 'pad', 'bass', 'lead', 'chimes', 'fx'], menu: ['harp', 'musicbox', 'flute', 'pad', 'bass', 'chimes', 'drums'] }[zone] || []; },
  play(zone, opts = {}) {
    try {
      if (!ZONES[zone]) return;
      const kids = !!opts.kids;
      if (M.want && M.want.zone === zone && !!M.want.opts.kids === kids) return;
      M.want = { zone, opts: { fade: opts.fade ?? 2, kids } };
      if (M.paused) music.setPaused(false);            // nieuwe zone = nieuw scherm: pauze is voorbij
      if (M.E && M.E.ctx.state === 'running') startWanted();
      kick();
    } catch (e) {}
  },
  stop(opts = {}) {
    try {
      M.want = null;
      if (M.paused) music.setPaused(false);
      music.setMuffle(0);
      if (M.cur) fadeOutTrack(M.cur, opts.fade ?? 2);
      M.cur = null; setDuck(false); kick();
    } catch (e) {}
  },
  setIntensity(x) { M.intensity = clamp(+x || 0, 0, 1); },
  // 0 = helder, 1 = door een muur (alleen dreun: lowpass ~220 Hz, wat resonantie, minder volume, kamergalm); afgevlakt, elke frame goedkoop
  setMuffle(m) { m = clamp(+m || 0, 0, 1); if (Math.abs(m - M.muffle) < 0.003) return; M.muffle = m; try { if (M.E) applyMuffle(M.E, m); } catch (e) {} },
  get muffle() { return M.muffle; },
  setZoneGain(x) { M.zoneGain = Math.max(0, +x || 0); if (M.E && !M.paused) setT(M.E.bus.gain, BASE * M.zoneGain, M.E.ctx.currentTime, 0.2); },
  setPaused(p) {
    p = !!p; if (p === M.paused) return; M.paused = p;
    try {
      if (!M.E) return;
      const t = M.E.ctx.currentTime;
      setT(M.E.bus.gain, p ? 0 : BASE * M.zoneGain, t, p ? 0.15 : 0.3);
      if (p) M.queue = M.queue.filter((q) => !q.beat);
    } catch (e) {}
  },
  onBeat(cb) { M.beatCbs.push(cb); return () => { const i = M.beatCbs.indexOf(cb); if (i >= 0) M.beatCbs.splice(i, 1); }; },
  onNote(cb) { M.noteCbs.push(cb); return () => { const i = M.noteCbs.indexOf(cb); if (i >= 0) M.noteCbs.splice(i, 1); }; },
  level(inst) {
    const tr = M.cur, I = tr && tr.insts[inst]; if (!I || !M.E) return 0;
    const dt = M.E.ctx.currentTime - I.lastT; return dt < 0 ? 0 : I.lastV * Math.exp(-dt * 7);
  },
  setInstGain(inst, x) {
    M.instUser[inst] = Math.max(0, +x || 0);
    for (const tr of M.tracks) { const I = tr.insts[inst]; if (I) setT(I.g.gain, I.base * M.instUser[inst], tr.E.ctx.currentTime, 0.1); }
  },
  sting(name) { try { if (M.E && M.E.ctx.state === 'running' && !audio.muted) playSting(M.E, name, M.E.ctx.currentTime + 0.02); } catch (e) {} },
};

// test-hulp: render een zone in de (Offline)AudioContext van audio.js — alles in één keer vooruit gepland
export function renderZoneOffline(zone, seconds, o = {}) {
  const core = audioCore(); if (!core || !core.ctx) return;
  const E = makeEngine(core.ctx, core.master, core.reverbIn, core.buses && core.buses.sfx.dry);
  if (o.muffle) applyMuffle(E, o.muffle, 0.01);
  if (o.zoneGain != null) E.bus.gain.value = BASE * o.zoneGain;
  const tr = createTrack(E, zone, { kids: o.kids, fade: o.fadeIn ?? 1, offline: true });
  tr.next = 0.1; if (o.startBar) tr.step = o.startBar * tr.Z.spb;
  while (tr.next < seconds - 0.2) { if (o.intensity) M.intensity = o.intensity(tr.next); scheduleTrack(tr, tr.next, tr.next + 0.001); }
  tr.out.gain.setValueAtTime(ZONES[zone].gain, Math.max(0.2, seconds - 2)); tr.out.gain.linearRampToValueAtTime(0, seconds - 0.1);
  for (const [t, name] of o.stings || []) playSting(E, name, t);
  return tr;
}
