// audio.js — Snuf en de Reuzenvogel
// Alle geluiden worden live gesynthetiseerd met WebAudio (geen bestanden).
//  - nachtelijke jungle-ambience (krekels, kikkers, uilen/nachtvogels, ritselende bladeren, magische belletjes, wind)
//  - stromend water (gefilterde ruis + bubbeltjes), luidheid via setWater()
//  - zachte procedurele muziek (pad + arpeggio/marimba) met look-ahead scheduler
//  - sfx(name, opts)
// Alles is een stille no-op vóór start() en gooit nooit een exception.

let ctx = null;
let master = null, comp = null, reverbIn = null;
let fx = null;   // trip-/downer-effecten tussen master en compressor
let noiseBuf = null;
let hasPan = false;
let buses = null;               // { sfx, music, amb, water } elk { dry, wet, set() }
let waterGain = null;           // extra gain voor water-niveau (setWater)
let _muted = false;
let scene = 'none';
let waterLevel = 0;
let timer = null;
let lastSfx = Object.create(null);

// ---------- scene-instellingen ----------
const SCENES = {
  none:  { amb: 0,    music: 0,    water: 0,   style: 'level' },
  menu:  { amb: 1.0,  music: 1.0,  water: 1.0, style: 'menu'  },
  level: { amb: 0.85, music: 0.55, water: 1.0, style: 'level' },
  intro: { amb: 0.6,  music: 0.8,  water: 0.7, style: 'intro' },
};
const BUS_BASE = { sfx: 0.9, music: 0.32, amb: 0.7, water: 0.22 };

// ---------- kleine helpers ----------
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => ctx.currentTime;

function safe(fn) {
  return function (...args) {
    try { return fn.apply(this, args); } catch (e) { /* audio mag het spel nooit breken */ }
  };
}

// Een "voice" verzamelt nodes; zodra alle bronnen klaar zijn worden alle nodes losgekoppeld (geen lekken).
function V() {
  const v = { nodes: [], srcs: 0, ended: 0 };
  v.n = (node) => { v.nodes.push(node); return node; };
  v.s = (node, t0, t1, offset) => {
    v.nodes.push(node);
    v.srcs++;
    node.onended = () => {
      if (++v.ended >= v.srcs) {
        for (const x of v.nodes) { try { x.disconnect(); } catch (e) {} }
        v.nodes.length = 0;
      }
    };
    if (offset !== undefined) node.start(t0, offset); else node.start(t0);
    node.stop(t1);
    return node;
  };
  return v;
}
function osc(v, type, freq) {
  const o = v.n(ctx.createOscillator());
  o.type = type; o.frequency.value = freq;
  return o;
}
function gain(v, val = 0) {
  const g = v.n(ctx.createGain());
  g.gain.value = val;
  return g;
}
function filt(v, type, freq, Q = 1) {
  const f = v.n(ctx.createBiquadFilter());
  f.type = type; f.frequency.value = freq; f.Q.value = Q;
  return f;
}
function noise(v) {
  const s = v.n(ctx.createBufferSource());
  s.buffer = noiseBuf; s.loop = true;
  return s;
}
// start een noise-bron op een willekeurige plek in de buffer
function startNoise(v, s, t0, t1) { v.s(s, t0, t1, Math.random() * (noiseBuf.duration - 0.1)); }

// node → (panner) → bus.dry  (+ reverb send → bus.wet)
function route(v, node, bus, pan = 0, rev = 0) {
  let out = node;
  if (pan && hasPan) {
    const p = v.n(ctx.createStereoPanner());
    p.pan.value = clamp(pan, -1, 1);
    node.connect(p); out = p;
  }
  out.connect(bus.dry);
  if (rev > 0) {
    const g = gain(v, rev);
    out.connect(g); g.connect(bus.wet);
  }
}
// envelope: 0 → peak (attack) → ~0 (exp decay)
function env(param, t, a, peak, d) {
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function makeBus(base) {
  const dry = ctx.createGain(), wet = ctx.createGain();
  dry.gain.value = 0; wet.gain.value = 0;
  dry.connect(master); wet.connect(reverbIn);
  return {
    dry, wet, base,
    set(level, tau = 0.5) {
      const t = now();
      for (const g of [dry, wet]) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.setTargetAtTime(level * base, t, tau);
      }
    },
  };
}

// ---------- init ----------
function init() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  hasPan = typeof ctx.createStereoPanner === 'function';

  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
  comp.attack.value = 0.005; comp.release.value = 0.25;
  comp.connect(ctx.destination);

  master = ctx.createGain();
  master.gain.value = _muted ? 0 : 0.9;
  // droog pad met een lowpass (downer = dof) + nat 'trip'-pad: wiebelende vertraging (flanger/chorus),
  // zwiepende resonantie, tremolo en ruimtelijke echo's. Normaal staat het natte pad op 0.
  const dryLP = ctx.createBiquadFilter(); dryLP.type = 'lowpass'; dryLP.frequency.value = 20000; dryLP.Q.value = 0.5;
  const dry = ctx.createGain(); dry.gain.value = 1;
  master.connect(dryLP); dryLP.connect(dry); dry.connect(comp);
  const wob = ctx.createDelay(0.1); wob.delayTime.value = 0.014;
  const wobLfo = ctx.createOscillator(); wobLfo.frequency.value = 0.42; const wobDepth = ctx.createGain(); wobDepth.gain.value = 0.011;
  wobLfo.connect(wobDepth); wobDepth.connect(wob.delayTime); wobLfo.start();
  const wobFb = ctx.createGain(); wobFb.gain.value = 0.62; wob.connect(wobFb); wobFb.connect(wob);
  const sweep = ctx.createBiquadFilter(); sweep.type = 'peaking'; sweep.frequency.value = 900; sweep.Q.value = 4; sweep.gain.value = 14;
  const swLfo = ctx.createOscillator(); swLfo.frequency.value = 0.18; const swDepth = ctx.createGain(); swDepth.gain.value = 700;
  swLfo.connect(swDepth); swDepth.connect(sweep.frequency); swLfo.start();
  const trem = ctx.createGain(); trem.gain.value = 0.75;
  const trLfo = ctx.createOscillator(); trLfo.frequency.value = 5.5; const trDepth = ctx.createGain(); trDepth.gain.value = 0.25;
  trLfo.connect(trDepth); trDepth.connect(trem.gain); trLfo.start();
  const echo = ctx.createDelay(1.0); echo.delayTime.value = 0.27; const echoFb = ctx.createGain(); echoFb.gain.value = 0.4;
  echo.connect(echoFb); echoFb.connect(echo);
  const wet = ctx.createGain(); wet.gain.value = 0;
  master.connect(wob); wob.connect(sweep); sweep.connect(trem); trem.connect(wet); trem.connect(echo); echo.connect(wet);
  wet.connect(comp);
  fx = { dryLP, dry, wet, wobDepth, trDepth };

  // gedeelde stereo-ruisbuffer (4 s)
  const len = (ctx.sampleRate * 4) | 0;
  noiseBuf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = noiseBuf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  // eenvoudige convolver-galm (gegenereerde impulsrespons) — jungle-ruimte
  const irLen = (ctx.sampleRate * 2.8) | 0;
  const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < irLen; i++) {
      const k = i / irLen;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 2.6) * (i < 200 ? i / 200 : 1);
    }
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  reverbIn = ctx.createGain(); reverbIn.gain.value = 1;
  const revLP = ctx.createBiquadFilter(); revLP.type = 'lowpass'; revLP.frequency.value = 5000;
  const reverbOut = ctx.createGain(); reverbOut.gain.value = 0.55;
  reverbIn.connect(revLP); revLP.connect(conv); conv.connect(reverbOut); reverbOut.connect(master);

  buses = {
    sfx: makeBus(BUS_BASE.sfx),
    music: makeBus(BUS_BASE.music),
    amb: makeBus(BUS_BASE.amb),
    water: makeBus(BUS_BASE.water),
  };
  buses.sfx.set(1, 0.01);

  buildContinuousLayers();
  try { buildRecordings(); } catch (e) { console.warn(e); }

  // iOS-ontgrendeling: één stille buffer afspelen
  try {
    const sb = ctx.createBufferSource();
    sb.buffer = ctx.createBuffer(1, 1, 22050);
    sb.connect(ctx.destination); sb.start(0);
    sb.onended = () => { try { sb.disconnect(); } catch (e) {} };
  } catch (e) {}

  // batterij sparen: pauzeren als de tab verborgen is
  try {
    document.addEventListener('visibilitychange', () => {
      try {
        if (!ctx) return;
        if (document.hidden) ctx.suspend();
        else ctx.resume();
      } catch (e) {}
    });
  } catch (e) {}

  resetSchedulers();
  timer = setTimeout(tick, 50);
}

// ---------- continue lagen: wind + water ----------
let windGain = null;
function buildContinuousLayers() {
  const t = now();
  // wind: zeer lage ruisbed met langzame filter-LFO
  {
    const v = V();
    const n = noise(v);
    const lp = filt(v, 'lowpass', 260, 0.7);
    windGain = gain(v, 0.16);
    const lfo = osc(v, 'sine', 0.07);
    const lfoG = gain(v, 120);
    lfo.connect(lfoG); lfoG.connect(lp.frequency);
    const lfo2 = osc(v, 'sine', 0.045);
    const lfo2G = gain(v, 0.07);
    lfo2.connect(lfo2G); lfo2G.connect(windGain.gain);
    n.connect(lp); lp.connect(windGain);
    route(v, windGain, buses.amb, 0, 0.15);
    startNoise(v, n, t, 1e9); v.s(lfo, t, 1e9); v.s(lfo2, t, 1e9);
  }
  // water: drie gelaagde ruisbanden met trage modulaties → waterGain → water-bus
  {
    const v = V();
    waterGain = gain(v, 0);
    route(v, waterGain, buses.water, 0, 0.25);
    const layers = [
      { type: 'bandpass', f: 520, Q: 0.9, g: 0.55, lfoF: 0.23, lfoTo: 'gain', depth: 0.18 },
      { type: 'bandpass', f: 1900, Q: 1.4, g: 0.3, lfoF: 0.37, lfoTo: 'freq', depth: 500 },
      { type: 'lowpass', f: 220, Q: 0.6, g: 0.5, lfoF: 0.11, lfoTo: 'gain', depth: 0.15 },
      { type: 'bandpass', f: 3800, Q: 2.0, g: 0.12, lfoF: 1.7, lfoTo: 'gain', depth: 0.08 },
    ];
    for (const L of layers) {
      const n = noise(v);
      const f = filt(v, L.type, L.f, L.Q);
      const g = gain(v, L.g * 0.12);
      const lfo = osc(v, 'sine', L.lfoF * rand(0.9, 1.1));
      const lg = gain(v, L.depth);
      lfo.connect(lg);
      lg.connect(L.lfoTo === 'gain' ? g.gain : f.frequency);
      n.connect(f); f.connect(g); g.connect(waterGain);
      startNoise(v, n, t, 1e9); v.s(lfo, t, 1e9);
    }
  }
}

// ---------- echte water-opnames (CC0) ----------
let waterfallGain = null, waterfallLevel = 0;
const recSrcs = [];   // lopende water-opnames (slow-motion: lagere afspeelsnelheid)
let slowLevel = 0, slowLP = null;
const REC = { stream: new URL('../audio/stream.mp3', import.meta.url).href, waterfall: new URL('../audio/waterfall.mp3', import.meta.url).href };
function loadRecording(url, dest, vol) {
  fetch(url).then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej))).then(buf => {
    if (!ctx) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    // mp3-encoder-stilte aan begin en eind overslaan → naadloze lus
    src.loopStart = 0.06; src.loopEnd = Math.max(0.2, buf.duration - 0.06);
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(dest);
    src.start(now() + 0.05, Math.random() * buf.duration * 0.8);
    recSrcs.push(src); src.playbackRate.value = 1 - 0.22 * slowLevel;
  }).catch(e => console.warn('watergeluid laden mislukt', e));
}
function buildRecordings() {
  // beekje: volgt setWater() via waterGain
  loadRecording(REC.stream, waterGain, 0.7);
  // waterval: eigen niveau via setWaterfall()
  waterfallGain = ctx.createGain(); waterfallGain.gain.value = 0;
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) { waterfallGain.connect(p); p.connect(buses.water.dry); } else waterfallGain.connect(buses.water.dry);
  loadRecording(REC.waterfall, waterfallGain, 0.6);
}
function applyWaterfall(tau = 0.3) {
  if (!ctx || !waterfallGain) return;
  const t = now(), l = clamp(waterfallLevel, 0, 1);
  waterfallGain.gain.cancelScheduledValues(t);
  waterfallGain.gain.setValueAtTime(waterfallGain.gain.value, t);
  waterfallGain.gain.setTargetAtTime(l * l, t, tau);
}

function applyWater(tau = 0.3) {
  if (!ctx || !waterGain) return;
  const t = now();
  const lvl = clamp(waterLevel, 0, 1);
  waterGain.gain.cancelScheduledValues(t);
  waterGain.gain.setValueAtTime(waterGain.gain.value, t);
  waterGain.gain.setTargetAtTime(lvl * lvl * 0.8 + lvl * 0.2, t, tau);
}

// ================= AMBIENCE-EVENTS =================
function cricket(t, o = {}) {
  const v = V();
  const f = o.freq || rand(4100, 5400);
  const o1 = osc(v, 'sine', f);
  const o2 = osc(v, 'sine', f * 2.01);
  const g2 = gain(v, 0.12);
  const g = gain(v, 0);
  o1.connect(g); o2.connect(g2); g2.connect(g);
  const pulses = o.pulses || ((rand(3, 6)) | 0);
  const on = o.on || rand(0.011, 0.016), off = o.off || rand(0.014, 0.022);
  const peak = o.gain || rand(0.025, 0.06);
  let tt = t;
  for (let i = 0; i < pulses; i++) {
    g.gain.setValueAtTime(0, tt);
    g.gain.linearRampToValueAtTime(peak, tt + on * 0.3);
    g.gain.linearRampToValueAtTime(0, tt + on);
    tt += on + off;
  }
  route(v, g, o.bus || buses.amb, o.pan !== undefined ? o.pan : rand(-0.9, 0.9), 0.2);
  v.s(o1, t, tt + 0.02); v.s(o2, t, tt + 0.02);
}

// kikker: AM'd sawtooth door bandpass (ribbit/croak)
function croak(t, o = {}) {
  const v = V();
  const base = o.base || rand(110, 240);
  const pulses = o.pulses || ((rand(1, 3.5)) | 0);
  const dur = o.dur || rand(0.09, 0.2);
  const gap = o.gap || rand(0.05, 0.12);
  const peak = o.gain || 0.08;
  const car = osc(v, 'sawtooth', base);
  const am = osc(v, 'square', rand(28, 55));
  const amG = gain(v, 0.5);
  const amp = gain(v, 0.5);
  am.connect(amG); amG.connect(amp.gain);
  const bp = filt(v, 'bandpass', base * rand(3.5, 5.5), rand(3, 6));
  const bp2 = filt(v, 'bandpass', base * 1.6, 2);
  const g2 = gain(v, 0.7);
  const e = gain(v, 0);
  car.connect(amp); amp.connect(bp); amp.connect(bp2); bp2.connect(g2);
  bp.connect(e); g2.connect(e);
  let tt = t;
  for (let i = 0; i < pulses; i++) {
    e.gain.setValueAtTime(0.0001, tt);
    e.gain.linearRampToValueAtTime(peak, tt + 0.015);
    e.gain.setValueAtTime(peak, tt + dur * 0.6);
    e.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
    car.frequency.setValueAtTime(base * 1.08, tt);
    car.frequency.exponentialRampToValueAtTime(base * 0.88, tt + dur);
    tt += dur + gap;
  }
  let out = e;
  if (o.distant) { const lp = filt(v, 'lowpass', 900, 0.7); e.connect(lp); out = lp; }
  route(v, out, o.bus || buses.amb, o.pan !== undefined ? o.pan : rand(-0.8, 0.8), o.rev !== undefined ? o.rev : 0.35);
  v.s(car, t, tt + 0.05); v.s(am, t, tt + 0.05);
}

// boomkikker-piepjes
function peeper(t, o = {}) {
  const v = V();
  const f = rand(2300, 3100);
  const s = osc(v, 'sine', f);
  const g = gain(v, 0);
  s.connect(g);
  const n = (rand(2, 5)) | 0;
  let tt = t;
  const peak = o.gain || rand(0.02, 0.04);
  for (let i = 0; i < n; i++) {
    s.frequency.setValueAtTime(f * 0.85, tt);
    s.frequency.exponentialRampToValueAtTime(f, tt + 0.06);
    g.gain.setValueAtTime(0, tt);
    g.gain.linearRampToValueAtTime(peak, tt + 0.01);
    g.gain.linearRampToValueAtTime(0, tt + 0.08);
    tt += rand(0.18, 0.3);
  }
  route(v, g, buses.amb, rand(-0.9, 0.9), 0.4);
  v.s(s, t, tt + 0.05);
}

function owl(t) {
  const v = V();
  const f = rand(320, 400);
  const s = osc(v, 'sine', f);
  const s2 = osc(v, 'triangle', f);
  const g2 = gain(v, 0.15);
  const g = gain(v, 0);
  const lp = filt(v, 'lowpass', 900, 0.5);
  s.connect(g); s2.connect(g2); g2.connect(g); g.connect(lp);
  const hoots = pick([2, 3, 3, 4]);
  let tt = t;
  for (let i = 0; i < hoots; i++) {
    const len = i === hoots - 1 ? 0.55 : rand(0.22, 0.32);
    const ff = f * (i === 0 ? 1 : rand(0.92, 1.02));
    for (const o of [s, s2]) {
      o.frequency.setValueAtTime(ff * 0.92, tt);
      o.frequency.linearRampToValueAtTime(ff, tt + 0.06);
      o.frequency.linearRampToValueAtTime(ff * 0.9, tt + len);
    }
    g.gain.setValueAtTime(0, tt);
    g.gain.linearRampToValueAtTime(0.07, tt + 0.07);
    g.gain.linearRampToValueAtTime(0, tt + len);
    tt += len + rand(0.12, 0.25);
  }
  route(v, lp, buses.amb, rand(-0.7, 0.7), 0.7);
  v.s(s, t, tt); v.s(s2, t, tt);
}

function whistleBird(t) {
  const v = V();
  const f0 = rand(1400, 2200), f1 = f0 * rand(1.3, 1.8);
  const s = osc(v, 'sine', f0);
  const vib = osc(v, 'sine', rand(18, 32));
  const vibG = gain(v, rand(30, 90));
  vib.connect(vibG); vibG.connect(s.frequency);
  const g = gain(v, 0);
  s.connect(g);
  const reps = pick([1, 2, 2, 3]);
  const down = Math.random() < 0.5;
  let tt = t;
  for (let i = 0; i < reps; i++) {
    const len = rand(0.2, 0.4);
    s.frequency.setValueAtTime(down ? f1 : f0, tt);
    s.frequency.exponentialRampToValueAtTime(down ? f0 : f1, tt + len * 0.7);
    s.frequency.exponentialRampToValueAtTime(down ? f0 * 0.8 : f1 * 0.9, tt + len);
    g.gain.setValueAtTime(0, tt);
    g.gain.linearRampToValueAtTime(0.035, tt + 0.03);
    g.gain.linearRampToValueAtTime(0, tt + len);
    tt += len + rand(0.08, 0.2);
  }
  route(v, g, buses.amb, rand(-0.9, 0.9), 0.6);
  v.s(s, t, tt); v.s(vib, t, tt);
}

function rustle(t) {
  const v = V();
  const n = noise(v);
  const bp = filt(v, 'bandpass', rand(2200, 4800), 0.6);
  const hp = filt(v, 'highpass', 900, 0.5);
  const g = gain(v, 0);
  n.connect(bp); bp.connect(hp); hp.connect(g);
  const dur = rand(0.6, 1.8);
  const peak = rand(0.025, 0.06);
  g.gain.setValueAtTime(0, t);
  const steps = 6 + ((Math.random() * 6) | 0);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    const shape = Math.sin(k * Math.PI);
    g.gain.linearRampToValueAtTime(peak * shape * rand(0.4, 1), t + dur * k);
  }
  route(v, g, buses.amb, rand(-1, 1), 0.2);
  startNoise(v, n, t, t + dur + 0.05);
}

const PENTA = [57, 60, 62, 64, 67]; // A C D E G
function chime(t, o = {}) {
  const count = o.count || pick([1, 2, 3, 3, 4]);
  let tt = t;
  const up = Math.random() < 0.6;
  let idx = (Math.random() * 5) | 0;
  for (let i = 0; i < count; i++) {
    const m = PENTA[(idx + 5) % 5] + 24 + (Math.random() < 0.3 ? 12 : 0);
    bell(tt, mtof(m), o.gain || rand(0.018, 0.035), o.bus || buses.amb, rand(-0.8, 0.8), o.rev || 0.8, o.dur || 2.2);
    idx += up ? 1 : -1;
    tt += o.step || rand(0.12, 0.22);
  }
}
function bell(t, f, peak, bus, pan = 0, rev = 0.5, dur = 1.8) {
  const v = V();
  const a = osc(v, 'triangle', f);
  const b = osc(v, 'sine', Math.min(f * 2.76, 20000));   // hoge belletjes (> ~4 kHz): boventoon niet boven de Nyquist-grens (console-waarschuwing)
  const c = osc(v, 'sine', Math.min(f * 5.4, 20000));
  const ga = gain(v, 0), gb = gain(v, 0), gc = gain(v, 0);
  a.connect(ga); b.connect(gb); c.connect(gc);
  env(ga.gain, t, 0.004, peak, dur);
  env(gb.gain, t, 0.002, peak * 0.4, dur * 0.45);
  env(gc.gain, t, 0.001, peak * 0.2, dur * 0.2);
  const m = gain(v, 1);
  ga.connect(m); gb.connect(m); gc.connect(m);
  route(v, m, bus, pan, rev);
  const end = t + dur + 0.1;
  v.s(a, t, end); v.s(b, t, end); v.s(c, t, end);
}

function bubble(t, o = {}) {
  const v = V();
  const f = o.freq || rand(280, 900);
  const s = osc(v, 'sine', f);
  const g = gain(v, 0);
  s.connect(g);
  const d = rand(0.03, 0.07);
  s.frequency.setValueAtTime(f, t);
  s.frequency.exponentialRampToValueAtTime(f * rand(1.8, 2.8), t + d);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.gain || rand(0.03, 0.08), t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  route(v, g, o.bus || buses.water, rand(-0.6, 0.6), 0.3);
  v.s(s, t, t + d + 0.02);
}

// ================= MUZIEK =================
const CHORDS = {
  Am: { pad: [57, 60, 64], bass: 45 },
  F:  { pad: [57, 60, 65], bass: 41 },
  C:  { pad: [55, 60, 64], bass: 48 },
  G:  { pad: [55, 59, 62], bass: 43 },
  Dm: { pad: [57, 62, 65], bass: 50 },
  Em: { pad: [55, 59, 64], bass: 40 },
  Bb: { pad: [58, 62, 65], bass: 46 },
  E:  { pad: [56, 59, 64], bass: 40 },
  Fmaj7: { pad: [57, 60, 64, 65], bass: 41 },
};
const STYLES = {
  menu:  { bpm: 74, prog: ['Am', 'Fmaj7', 'C', 'G'], padGain: 0.05, cutoff: 1300, arpP: 0.6, melP: 0.28, arpOct: 12, ostinato: false },
  level: { bpm: 64, prog: ['Am', 'F', 'C', 'G', 'Am', 'Dm', 'F', 'Em'], padGain: 0.04, cutoff: 850, arpP: 0.28, melP: 0.12, arpOct: 0, ostinato: false },
  intro: { bpm: 86, prog: ['Am', 'Bb', 'Am', 'E'], padGain: 0.045, cutoff: 1000, arpP: 0.2, melP: 0.0, arpOct: 12, ostinato: true },
};

const mus = { next: 0, step: 0, chord: 0, active: false };
const ambNext = { cricket: 0, frog: 0, peeper: 0, bird: 0, rustle: 0, chime: 0, bubble: 0 };

function resetSchedulers() {
  const t = ctx ? now() : 0;
  mus.next = t + 0.15; mus.step = 0; mus.chord = 0;
  for (const k in ambNext) ambNext[k] = t + rand(0.1, 1.5);
}

function padChord(t, chordName, dur, st) {
  const ch = CHORDS[chordName];
  const v = V();
  const lp = filt(v, 'lowpass', st.cutoff * 0.5, 0.6);
  const g = gain(v, 0);
  const att = Math.min(1.4, dur * 0.4);
  const rel = 1.8;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(st.padGain, t + att);
  g.gain.setValueAtTime(st.padGain, t + dur);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  lp.frequency.setValueAtTime(st.cutoff * 0.5, t);
  lp.frequency.linearRampToValueAtTime(st.cutoff, t + dur * 0.5);
  lp.frequency.linearRampToValueAtTime(st.cutoff * 0.6, t + dur + rel);
  lp.connect(g);
  const end = t + dur + rel + 0.05;
  for (const m of ch.pad) {
    for (const det of [-7, 7]) {
      const o = osc(v, 'sawtooth', mtof(m));
      o.detune.value = det + rand(-2, 2);
      o.connect(lp);
      v.s(o, t, end);
    }
  }
  // warme sinus-bas
  const b = osc(v, 'sine', mtof(ch.bass));
  const bg = gain(v, 0.9);
  b.connect(bg); bg.connect(g);
  v.s(b, t, end);
  // tremolo voor spanning in intro
  if (st.ostinato) {
    const tr = osc(v, 'sine', 5.5);
    const trg = gain(v, st.padGain * 0.35);
    tr.connect(trg); trg.connect(g.gain);
    v.s(tr, t, end);
  }
  route(v, g, buses.music, 0, 0.6);
}

function marimba(t, f, peak, pan = 0, rev = 0.45, dec = 0.7) {
  const v = V();
  const a = osc(v, 'sine', f);
  const b = osc(v, 'sine', f * 4);
  const c = osc(v, 'triangle', f * 2);
  const ga = gain(v, 0), gb = gain(v, 0), gc = gain(v, 0);
  a.connect(ga); b.connect(gb); c.connect(gc);
  env(ga.gain, t, 0.003, peak, dec);
  env(gb.gain, t, 0.001, peak * 0.25, dec * 0.12);
  env(gc.gain, t, 0.002, peak * 0.15, dec * 0.4);
  const m = gain(v, 1);
  ga.connect(m); gb.connect(m); gc.connect(m);
  route(v, m, buses.music, pan, rev);
  const end = t + dec + 0.05;
  v.s(a, t, end); v.s(b, t, end); v.s(c, t, end);
}

function pluck(t, f, peak, pan = 0, rev = 0.4, dec = 0.35) {
  const v = V();
  const o = osc(v, 'triangle', f);
  const lp = filt(v, 'lowpass', f * 6, 1);
  const g = gain(v, 0);
  lp.frequency.setValueAtTime(f * 8, t);
  lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + dec);
  o.connect(lp); lp.connect(g);
  env(g.gain, t, 0.003, peak, dec);
  route(v, g, buses.music, pan, rev);
  v.s(o, t, t + dec + 0.05);
}

function musicStep(t, st, stepDur) {
  const prog = st.prog;
  const STEPS_PER_CHORD = 16; // 2 maten van 8 achtsten
  const s = mus.step % STEPS_PER_CHORD;
  const chordName = prog[mus.chord % prog.length];
  const ch = CHORDS[chordName];
  if (s === 0) padChord(t, chordName, stepDur * STEPS_PER_CHORD, st);

  // arpeggio (dromerig, spaarzaam)
  if (Math.random() < st.arpP && (s % 2 === 0 || Math.random() < 0.4)) {
    const tones = ch.pad.concat(ch.pad.map((m) => m + 12));
    const i = (s + ((Math.random() * 2) | 0)) % tones.length;
    const m = tones[i] + st.arpOct;
    pluck(t, mtof(m), st === STYLES.level ? 0.035 : 0.045, rand(-0.5, 0.5), 0.5);
  }
  // marimba-melodie (pentatonisch, hoog)
  if (st.melP > 0 && s % 2 === 0 && Math.random() < st.melP) {
    const m = pick(PENTA) + 24 - (st === STYLES.level ? 12 : 0);
    marimba(t, mtof(m), 0.06, rand(-0.4, 0.4), 0.55, 0.9);
  }
  // spannende ostinato (intro)
  if (st.ostinato) {
    const accent = s % 4 === 0;
    pluck(t, mtof(ch.bass + 12), accent ? 0.07 : 0.04, 0, 0.2, 0.18);
    if (s === 14 || s === 7) marimba(t, mtof(ch.pad[2] + 13), 0.03, rand(-0.6, 0.6), 0.7, 0.5); // dissonant tikje
  }

  mus.step++;
  if (mus.step % STEPS_PER_CHORD === 0) mus.chord++;
}

// ================= SCHEDULER =================
function tick() {
  timer = null;
  try {
    if (ctx && ctx.state !== 'closed') {
      const t = now();
      const horizon = t + 0.3;
      const sc = SCENES[scene] || SCENES.none;

      // --- muziek ---
      if (sc.music > 0 && ctx.state === 'running') {
        const st = STYLES[sc.style];
        const stepDur = 60 / st.bpm / 2;
        if (mus.next < t) mus.next = t + 0.05;      // na pauze niet inhalen
        let guard = 0;
        while (mus.next < horizon && guard++ < 16) {
          musicStep(mus.next, st, stepDur);
          mus.next += stepDur;
        }
      } else {
        mus.next = t + 0.1; mus.step = 0;
      }

      // --- ambience ---
      if (sc.amb > 0 && ctx.state === 'running') {
        const menu = scene === 'menu';
        const sched = (key, fn, interval) => {
          if (ambNext[key] < t) ambNext[key] = t + rand(0, 0.2);
          let guard = 0;
          while (ambNext[key] < horizon && guard++ < 8) {
            fn(ambNext[key]);
            ambNext[key] += interval();
          }
        };
        sched('cricket', (tt) => cricket(tt), () => rand(0.18, 0.75));
        sched('frog', (tt) => {
          const distant = Math.random() < 0.6;
          croak(tt, { distant, gain: distant ? rand(0.03, 0.06) : rand(0.06, 0.1), rev: distant ? 0.6 : 0.3,
            base: Math.random() < 0.3 ? rand(80, 120) : rand(140, 260) });
        }, () => rand(0.9, 3.8));
        sched('peeper', (tt) => peeper(tt), () => rand(2.5, 7));
        sched('bird', (tt) => (Math.random() < 0.5 ? owl(tt) : whistleBird(tt)), () => rand(6, 15));
        sched('rustle', (tt) => rustle(tt), () => rand(2.5, 7));
        sched('chime', (tt) => chime(tt), () => (menu ? rand(2.5, 5.5) : rand(4, 9)));
      } else {
        for (const k in ambNext) if (k !== 'bubble') ambNext[k] = t + rand(0.2, 1.5);
      }

      // --- kroeg-jukebox: vrolijk 3/4 hoempa-deuntje (alleen dichtbij, via setTavern) ---
      if (tav.level > 0.01 && tav.out && ctx.state === 'running') {
        const beat = 60 / TAV_BPM;
        if (tav.next < t) tav.next = t + 0.05;
        let guard = 0;
        while (tav.next < horizon && guard++ < 8) { tavStep(tav.next, beat); tav.next += beat; }
      } else tav.next = t + 0.1;

      // --- dub-lusje bij de blowhoek (alleen hoorbaar dichtbij, via setDub) ---
      if (dub.level > 0.01 && dub.out && ctx.state === 'running') {
        const stepDur = 60 / DUB_BPM / 2;
        if (dub.next < t) dub.next = t + 0.05;
        let guard = 0;
        while (dub.next < horizon && guard++ < 8) { dubStep(dub.next, stepDur); dub.next += stepDur; }
      } else dub.next = t + 0.1;

      // --- water-bubbeltjes ---
      const wl = clamp(waterLevel, 0, 1) * sc.water;
      if (wl > 0.05 && ctx.state === 'running') {
        if (ambNext.bubble < t) ambNext.bubble = t + rand(0, 0.1);
        let guard = 0;
        while (ambNext.bubble < horizon && guard++ < 12) {
          bubble(ambNext.bubble, { gain: rand(0.02, 0.07) });
          ambNext.bubble += rand(0.05, 0.4) / (0.3 + wl);
        }
      } else {
        ambNext.bubble = t + 0.2;
      }
    }
  } catch (e) { /* nooit crashen */ }
  timer = setTimeout(tick, 100);
}

// ================= SFX =================
const RATE = { step: 0.085, talk: 0.05, frog: 0.12, splash: 0.1, land: 0.07, orb: 0.04, jump: 0.05,
  bird: 0.25, birdCry: 0.4, bounce: 0.08, spit: 0.06, stomp: 0.05, hurt: 0.15, whoosh: 0.08, click: 0.03, chill: 0.3, voices: 0.6, cough: 0.4, gibber: 0.15, burp: 1.2, hiccup: 0.8, clink: 0.2 };

function whooshAt(t, o = {}) {
  const v = V();
  const n = noise(v);
  const bp = filt(v, 'bandpass', 400, 1.2);
  const g = gain(v, 0);
  const dur = o.dur || 0.45;
  const f0 = o.f0 || 350, f1 = o.f1 || 2200;
  bp.frequency.setValueAtTime(f0, t);
  bp.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.55);
  bp.frequency.exponentialRampToValueAtTime(f0 * 1.4, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.gain || 0.25, t + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(bp); bp.connect(g);
  let out = g;
  if (hasPan && o.sweep !== false) {
    const p = v.n(ctx.createStereoPanner());
    p.pan.setValueAtTime(-0.6, t); p.pan.linearRampToValueAtTime(0.6, t + dur);
    g.connect(p); out = p;
  }
  route(v, out, buses.sfx, 0, o.rev || 0.15);
  startNoise(v, n, t, t + dur + 0.05);
}

function sweepTone(t, o) {
  // generieke toon met pitch-sweep en envelope
  const v = V();
  const s = osc(v, o.type || 'sine', o.f0);
  s.frequency.setValueAtTime(o.f0, t);
  if (o.fMid) {
    s.frequency.exponentialRampToValueAtTime(o.fMid, t + (o.tMid || o.dur * 0.3));
    s.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  } else {
    s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.sweep || o.dur));
  }
  let src = s;
  if (o.vib) {
    const l = osc(v, 'sine', o.vib);
    const lg = gain(v, o.vibDepth || 20);
    if (o.vibDecay) lg.gain.exponentialRampToValueAtTime(1, t + o.dur);
    l.connect(lg); lg.connect(s.frequency);
    v.s(l, t, t + o.dur + 0.05);
  }
  const g = gain(v, 0);
  if (o.lp) {
    const lp = filt(v, 'lowpass', o.lp, o.lpQ || 1);
    s.connect(lp); lp.connect(g);
  } else s.connect(g);
  env(g.gain, t, o.attack || 0.005, o.gain || 0.2, o.dur);
  route(v, g, o.bus || buses.sfx, o.pan || 0, o.rev || 0);
  v.s(src, t, t + o.dur + (o.attack || 0.005) + 0.05);
}

function noiseHit(t, o) {
  const v = V();
  const n = noise(v);
  const f = filt(v, o.type || 'lowpass', o.f || 800, o.Q || 0.7);
  const g = gain(v, 0);
  if (o.f1) {
    f.frequency.setValueAtTime(o.f, t);
    f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  }
  n.connect(f); f.connect(g);
  env(g.gain, t, o.attack || 0.003, o.gain || 0.2, o.dur);
  route(v, g, buses.sfx, o.pan || 0, o.rev || 0);
  startNoise(v, n, t, t + o.dur + (o.attack || 0.003) + 0.05);
}

const VOWELS = [[800, 1200], [500, 900], [450, 1900], [320, 2300], [350, 800], [650, 1700]];

// ---------- kroeg: hoempa-wals (eigen akkoorden), accordeon-achtige stabs + bas + simpele melodie ----------
const TAV_BPM = 168;
const tav = { level: 0, next: 0, step: 0, out: null };
const TAV_CH = [{ bass: 48, pad: [60, 64, 67] }, { bass: 43, pad: [59, 62, 67] }, { bass: 48, pad: [60, 64, 67] }, { bass: 41, pad: [60, 65, 69] },
  { bass: 48, pad: [60, 64, 67] }, { bass: 43, pad: [59, 62, 65] }, { bass: 45, pad: [60, 64, 69] }, { bass: 43, pad: [59, 62, 67] }];
const TAV_MEL = [72, 74, 76, 79, 76, 74, 72, 71, 72, 76, 79, 81, 79, 76, 74, 72];
function buildTav() { tav.out = ctx.createGain(); tav.out.gain.value = 0; tav.out.connect(master); }
function tavStep(t, beat) {
  const s = tav.step % 3, bar = (tav.step / 3 | 0) % TAV_CH.length, ch = TAV_CH[bar];
  if (s === 0) { const v = V(), o = osc(v, 'triangle', mtof(ch.bass - 12)), g = gain(v, 0); o.connect(g); env(g.gain, t, 0.005, 0.2, beat * 0.8); g.connect(tav.out); v.s(o, t, t + beat); }
  else {
    const v = V(), lp = filt(v, 'lowpass', 2200, 0.8), g = gain(v, 0), tr = osc(v, 'sine', 6), tg = gain(v, 0.02);
    tr.connect(tg); tg.connect(g.gain);
    for (const m of ch.pad) for (const d of [-6, 6]) { const o = osc(v, 'sawtooth', mtof(m)); o.detune.value = d; o.connect(lp); v.s(o, t, t + beat * 0.6); }
    lp.connect(g); env(g.gain, t, 0.01, 0.045, beat * 0.45); g.connect(tav.out); v.s(tr, t, t + beat * 0.6);
  }
  if (s !== 1 || Math.random() < 0.5) { const m = TAV_MEL[(tav.step >> 1) % TAV_MEL.length]; const v = V(), o = osc(v, 'square', mtof(m)), lp = filt(v, 'lowpass', 1800, 1), g = gain(v, 0); o.connect(lp); lp.connect(g); env(g.gain, t, 0.01, 0.035, beat * 0.7); g.connect(tav.out); v.s(o, t, t + beat * 0.8); }
  tav.step++;
}

// ---------- blowhoek: zacht procedureel dub/reggae-lusje (eigen akkoorden, geen bestaande muziek) ----------
// Eén-drop ritme: rimshot + zachte kick op tel 3, 'skank'-akkoordjes op de tegentijd met dub-echo, ronde bas.
const DUB_BPM = 72;
const dub = { level: 0, next: 0, step: 0, out: null, send: null };
const DUB_CH = [{ pad: [57, 60, 64], bass: [45, 0, 0, 48, 0, 52, 50, 0] }, { pad: [57, 62, 65], bass: [38, 0, 0, 41, 0, 45, 43, 0] },
  { pad: [55, 60, 64], bass: [36, 0, 0, 40, 0, 43, 41, 0] }, { pad: [55, 59, 62], bass: [43, 0, 0, 47, 0, 50, 45, 0] }];
function buildDub() {
  dub.out = ctx.createGain(); dub.out.gain.value = 0;
  dub.out.connect(master);
  // dub-echo: gestippelde achtste, filter in de terugkoppeling (elke herhaling doffer)
  const d = ctx.createDelay(1.5); d.delayTime.value = 60 / DUB_BPM * 0.75;
  const fb = ctx.createGain(); fb.gain.value = 0.46;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
  dub.send = ctx.createGain(); dub.send.gain.value = 1;
  dub.send.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(dub.out);
}
function dubNode(v, node, echo = 0) {
  node.connect(dub.out);
  if (echo > 0) { const g = gain(v, echo); node.connect(g); g.connect(dub.send); }
}
function dubStep(t, sd) {
  const s = dub.step % 8, bar = (dub.step / 8 | 0) % 4, ch = DUB_CH[bar];
  // skank: kort, scherp akkoordje op de tegentijd (2 en 4)
  if (s === 2 || s === 6) {
    const v = V(), bp = filt(v, 'bandpass', 1400, 0.9), g = gain(v, 0);
    for (const m of ch.pad) { const o = osc(v, 'square', mtof(m + 12)); o.connect(bp); v.s(o, t, t + 0.2); }
    bp.connect(g); env(g.gain, t, 0.004, 0.05, 0.11); dubNode(v, g, s === 6 ? 0.55 : 0.25);
  }
  // bas: rond en warm
  const bn = ch.bass[s];
  if (bn) {
    const v = V(), o = osc(v, 'sine', mtof(bn)), o2 = osc(v, 'triangle', mtof(bn)), lp = filt(v, 'lowpass', 320, 1.2), g = gain(v, 0);
    o.connect(lp); o2.connect(lp); lp.connect(g); env(g.gain, t, 0.01, 0.22, sd * 1.6); dubNode(v, g);
    v.s(o, t, t + sd * 1.8); v.s(o2, t, t + sd * 1.8);
  }
  // one-drop: kick + rimshot op tel 3; hi-hatje op elke achtste
  if (s === 4) {
    sweepToneTo(t, { f0: 120, f1: 48, dur: 0.25, gain: 0.3 });
    const v = V(), n = noise(v), bp = filt(v, 'bandpass', 1900, 6), g = gain(v, 0);
    n.connect(bp); bp.connect(g); env(g.gain, t, 0.001, 0.12, 0.06); dubNode(v, g, 0.6); startNoise(v, n, t, t + 0.1);
  }
  { const v = V(), n = noise(v), hp = filt(v, 'highpass', 7000, 0.7), g = gain(v, 0);
    n.connect(hp); hp.connect(g); env(g.gain, t + (s % 2 ? 0.03 : 0), 0.001, s % 2 ? 0.02 : 0.012, 0.035); dubNode(v, g); startNoise(v, n, t, t + 0.1); }
  dub.step++;
}
// kick-toon naar de dub-uitgang
function sweepToneTo(t, o) {
  const v = V(), s = osc(v, 'sine', o.f0), g = gain(v, 0);
  s.frequency.setValueAtTime(o.f0, t); s.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  s.connect(g); env(g.gain, t, 0.003, o.gain, o.dur); dubNode(v, g); v.s(s, t, t + o.dur + 0.05);
}
// gefluisterde lettergreep: ruis door twee formant-filters (klinker), zachte envelop, panning
function whisperSyl(t, dur, vow, peak, pan, voiced, f0) {
  const v = V(), n = noise(v), f1 = filt(v, 'bandpass', vow[0], 6), f2 = filt(v, 'bandpass', vow[1], 8), g = gain(v, 0);
  n.connect(f1); n.connect(f2); f1.connect(g); f2.connect(g);
  if (voiced) {   // heel zacht stemhebbend: zaagtand door dezelfde formanten
    const o = osc(v, 'sawtooth', f0); const og = gain(v, 0.25);
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * rand(0.8, 1.2), t + dur);
    o.connect(og); og.connect(f1); og.connect(f2); v.s(o, t, t + dur + 0.1);
  }
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  route(v, g, buses.sfx, pan, 0.7);
  startNoise(v, n, t, t + dur + 0.05);
}


// één blie-bla-lettergreep: medeklinker-aanzet (b/p-plofje, l-glij, f-sis) + klinker door formant-filters met toonhoogte-glij
const GVOW = { ie: [300, 2350], i: [360, 2100], ee: [420, 2100], e: [500, 1850], ë: [500, 1850], a: [800, 1250], aa: [820, 1200],
  o: [470, 880], oo: [450, 820], oe: [320, 760], u: [380, 1600], ui: [560, 1650], eu: [420, 1450] };
function gibSyl(t, syl, f0, glide, pan, vol, whisper) {
  const m = syl.match(/^([bpfgkwmnlzsvdrt]*)(ie|oe|aa|ui|eu|ee|oo|a|e|i|o|u|ë)([bpklmnstf]?)$/) || ['', 'b', 'a', ''];
  const on = m[1] || '', vw = GVOW[m[2]] || GVOW.a, coda = m[3] || '';
  const v = V();
  const dur = (m[2].length > 1 ? 0.17 : 0.12) * rand(0.9, 1.25) + (coda ? 0.03 : 0);
  const hasL = on.includes('l') || on.includes('w'), plos = /^[bpgkdt]/.test(on), fric = /^[fsvz]/.test(on);
  const t0 = t + (fric ? 0.05 : 0) + (hasL ? 0.015 : 0);
  // aanzet
  if (plos) noiseHit(t, { type: on[0] === 'p' || on[0] === 't' || on[0] === 'k' ? 'highpass' : 'lowpass', f: on[0] === 'p' || on[0] === 'k' ? 2200 : 500, dur: 0.018, gain: 0.16 * vol, pan });
  if (fric) noiseHit(t, { type: 'highpass', f: on[0] === 'f' ? 2600 : 4200, dur: 0.06, attack: 0.01, gain: 0.07 * vol, pan });
  // klinker
  const src = whisper ? noise(v) : osc(v, 'sawtooth', f0);
  if (!whisper) {
    src.frequency.setValueAtTime(f0 * (plos ? 0.85 : 1), t0);
    src.frequency.exponentialRampToValueAtTime(f0 * glide, t0 + dur);
    const lfo = osc(v, 'sine', rand(5, 8)), lg = gain(v, f0 * 0.03); lfo.connect(lg); lg.connect(src.frequency); v.s(lfo, t0, t0 + dur + 0.05);
  }
  const k = Math.sqrt(f0 / 210) * 0.35 + 0.75;
  const f1 = filt(v, 'bandpass', vw[0] * k, whisper ? 7 : 4), f2 = filt(v, 'bandpass', vw[1] * k, whisper ? 9 : 6);
  if (hasL) { f2.frequency.setValueAtTime(900 * k, t0 - 0.015); f2.frequency.linearRampToValueAtTime(vw[1] * k, t0 + 0.05); }
  const g = gain(v, 0);
  src.connect(f1); src.connect(f2); f1.connect(g); f2.connect(g);
  const pk = (whisper ? 0.5 : 0.32) * vol;
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(pk, t0 + 0.015);
  g.gain.setValueAtTime(pk * 0.85, t0 + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + (coda === 'p' || coda === 'b' ? 0.005 : 0.04));
  route(v, g, buses.sfx, pan, 0.45);
  if (whisper) startNoise(v, src, t0, t0 + dur + 0.08); else v.s(src, t0, t0 + dur + 0.08);
  if (coda === 'p' || coda === 'b') noiseHit(t0 + dur, { type: 'lowpass', f: 700, dur: 0.02, gain: 0.08 * vol, pan });
  else if (coda === 's' || coda === 'f') noiseHit(t0 + dur * 0.9, { type: 'highpass', f: 3500, dur: 0.05, gain: 0.05 * vol, pan });
  return dur + (fric ? 0.05 : 0) + (coda ? 0.03 : 0);
}
// slikken (pil): 'glk'
function gulpAt(t) {
  sweepTone(t, { type: 'sine', f0: 320, f1: 140, dur: 0.12, gain: 0.25 });
  noiseHit(t + 0.02, { type: 'bandpass', f: 600, Q: 3, dur: 0.05, gain: 0.08 });
}
const SFX = {
  click(t) {
    sweepTone(t, { type: 'sine', f0: 1100, f1: 650, dur: 0.07, gain: 0.22 });
    sweepTone(t, { type: 'triangle', f0: 2200, f1: 1800, dur: 0.04, gain: 0.06 });
  },
  jump(t) {
    sweepTone(t, { type: 'triangle', f0: 260, f1: 720, sweep: 0.14, dur: 0.2, gain: 0.22, lp: 2500 });
    noiseHit(t, { type: 'highpass', f: 1500, dur: 0.12, gain: 0.05 });
  },
  flip(t) {
    whooshAt(t, { dur: 0.42, f0: 400, f1: 2600, gain: 0.22 });
    const notes = [76, 79, 81, 84, 88];
    notes.forEach((m, i) => bell(t + 0.05 + i * 0.045, mtof(m), 0.05, buses.sfx, -0.5 + i * 0.25, 0.5, 0.5));
  },
  land(t) {
    sweepTone(t, { type: 'sine', f0: 150, f1: 55, dur: 0.14, gain: 0.3 });
    noiseHit(t, { type: 'lowpass', f: 700, dur: 0.08, gain: 0.12 });
  },
  step(t) {
    noiseHit(t, { type: 'bandpass', f: rand(700, 1600), Q: 1.2, dur: rand(0.035, 0.06), gain: rand(0.05, 0.09), pan: rand(-0.15, 0.15) });
    sweepTone(t, { type: 'sine', f0: rand(110, 150), f1: 60, dur: 0.05, gain: rand(0.06, 0.1) });
  },
  hurt(t) {
    // cartoon "oef" + boing
    const v = V();
    const s = osc(v, 'sawtooth', 420);
    s.frequency.setValueAtTime(440, t);
    s.frequency.exponentialRampToValueAtTime(170, t + 0.32);
    const l = osc(v, 'sine', 16);
    const lg = gain(v, 40);
    lg.gain.setValueAtTime(40, t); lg.gain.exponentialRampToValueAtTime(2, t + 0.35);
    l.connect(lg); lg.connect(s.frequency);
    const f1 = filt(v, 'bandpass', 750, 3), f2 = filt(v, 'bandpass', 1200, 4);
    f1.frequency.setValueAtTime(800, t); f1.frequency.exponentialRampToValueAtTime(450, t + 0.3);
    const g = gain(v, 0);
    s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g);
    env(g.gain, t, 0.01, 0.55, 0.34);
    route(v, g, buses.sfx, 0, 0.15);
    v.s(s, t, t + 0.42); v.s(l, t, t + 0.42);
    noiseHit(t, { type: 'lowpass', f: 500, dur: 0.1, gain: 0.15 });
  },
  orb(t) {
    [72, 76, 79, 84, 88].forEach((m, i) => bell(t + i * 0.055, mtof(m), 0.07, buses.sfx, -0.3 + i * 0.15, 0.6, 0.9));
    sweepTone(t, { type: 'sine', f0: 600, f1: 2400, dur: 0.3, gain: 0.05, rev: 0.4 });
  },
  stomp(t) {
    sweepTone(t, { type: 'sine', f0: 520, f1: 110, sweep: 0.12, dur: 0.16, gain: 0.32 });
    sweepTone(t + 0.08, { type: 'triangle', f0: 180, f1: 420, dur: 0.22, gain: 0.15, vib: 22, vibDepth: 50, vibDecay: true });
    noiseHit(t, { type: 'lowpass', f: 1200, f1: 300, dur: 0.15, gain: 0.15 });
  },
  monsterDie(t) {
    sweepTone(t, { type: 'sine', f0: 900, f1: 180, dur: 0.08, gain: 0.3 });
    noiseHit(t, { type: 'highpass', f: 2000, dur: 0.05, gain: 0.12 });
    [84, 88, 91, 96, 91, 100].forEach((m, i) => bell(t + 0.06 + i * 0.04, mtof(m), 0.035, buses.sfx, rand(-0.7, 0.7), 0.6, 0.45));
  },
  splash(t) {
    noiseHit(t, { type: 'bandpass', f: 1800, f1: 500, Q: 0.8, dur: 0.45, gain: 0.3, rev: 0.2 });
    noiseHit(t, { type: 'highpass', f: 3500, dur: 0.15, gain: 0.08 });
    for (let i = 0; i < 6; i++) bubble(t + 0.05 + Math.random() * 0.35, { bus: buses.sfx, gain: rand(0.04, 0.1), freq: rand(400, 1200) });
  },
  bird(t, o) {
    // zachte, zware vleugelslagen: een diepe 'woesj' per slag, geen knal
    const count = (o && o.count) || 3, k = o?.vol ?? 1; if (k < 0.03) return;
    for (let i = 0; i < count; i++) {
      const tt = t + i * rand(0.42, 0.5);
      noiseHit(tt, { type: 'lowpass', f: 650, f1: 140, dur: 0.38, attack: 0.09, gain: 0.16 * k, rev: 0.3 });
      sweepTone(tt + 0.05, { type: 'sine', f0: 70, f1: 42, dur: 0.26, gain: 0.09 * k });
    }
  },
  birdCry(t, o) {   // o: { vol 0..1 (afstand), pitch }
    // majestueuze feniks-roep: zuivere, zingende toon met vibrato (geen schurend gekrijs),
    // een zachtere echo-roep erachteraan en een glinstering van belletjes, veel galm.
    const vk = Math.max(0.02, Math.min(1, o?.vol ?? 1)), pk = o?.pitch || 1;
    const call = (t0, base, vol, dur) => {
      base *= pk; vol *= vk;
      const v = V();
      const f1 = osc(v, 'sine', base), f2 = osc(v, 'triangle', base * 2), f3 = osc(v, 'sine', base * 3);
      const vib = osc(v, 'sine', 6.2), vibG = gain(v, 0);
      vib.connect(vibG); vibG.connect(f1.frequency); vibG.connect(f2.frequency); vibG.connect(f3.frequency);
      vibG.gain.setValueAtTime(0, t0); vibG.gain.linearRampToValueAtTime(base * 0.035, t0 + dur * 0.5);
      for (const [o, m] of [[f1, 1], [f2, 2], [f3, 3]]) {
        o.frequency.setValueAtTime(base * 0.62 * m, t0);
        o.frequency.exponentialRampToValueAtTime(base * m, t0 + 0.16);
        o.frequency.exponentialRampToValueAtTime(base * 0.86 * m, t0 + dur * 0.65);
        o.frequency.exponentialRampToValueAtTime(base * 0.5 * m, t0 + dur);
      }
      const h2 = gain(v, 0.28), h3 = gain(v, 0.08);
      const lp = filt(v, 'lowpass', 2600, 0.5), g = gain(v, 0);
      f1.connect(lp); f2.connect(h2); h2.connect(lp); f3.connect(h3); h3.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.12);
      g.gain.setValueAtTime(vol * 0.85, t0 + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      route(v, g, buses.sfx, 0, 0.85);
      for (const o of [f1, f2, f3, vib]) v.s(o, t0, t0 + dur + 0.05);
    };
    call(t, 980, 0.065, 1.15);
    call(t + 0.42, 760, 0.035, 0.9);
    noiseHit(t, { type: 'bandpass', f: 1800, Q: 0.7, dur: 0.8, attack: 0.15, gain: 0.025 * vk, rev: 0.6 });
    [88, 91, 95, 98, 100].forEach((m, i) => bell(t + 0.25 + i * 0.09, mtof(m), 0.02 * vk, buses.sfx, rand(-0.6, 0.6), 0.9, 0.6));
  },
  talk(t, o) {
    const p = (o && o.pitch) || 1, fm = (o && o.formant) || 1, grit = (o && o.grit) || 0;
    const v = V();
    const f = 210 * p * rand(0.85, 1.3);
    const dur = rand(0.07, 0.13) * ((o && o.dur) || 1);
    if (grit > 0) {   // grom/rasp: sub-octaaf blok + dof geruis (Meneer Kwak)
      const sq = osc(v, 'square', f * 0.5), lpG = filt(v, 'lowpass', 520, 1.2), gg = gain(v, 0);
      sq.connect(lpG); lpG.connect(gg); env(gg.gain, t, 0.01, 0.22 * grit, dur * 1.1); route(v, gg, buses.sfx, (o && o.pan) || 0, 0.15); v.s(sq, t, t + dur * 1.2);
      const am = osc(v, 'square', 38 + rand(0, 10)), amg = gain(v, 0.5 * grit); am.connect(amg); amg.connect(gg.gain); v.s(am, t, t + dur * 1.2);
    }
    const s = osc(v, 'sawtooth', f);
    s.frequency.setValueAtTime(f, t);
    s.frequency.exponentialRampToValueAtTime(f * rand(0.85, 1.2), t + dur);
    const vw = pick(VOWELS);
    const f1 = filt(v, 'bandpass', vw[0] * Math.sqrt(p) * fm, 4), f2 = filt(v, 'bandpass', vw[1] * Math.sqrt(p) * fm, 5);
    const g = gain(v, 0);
    s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.4, t + 0.012);
    g.gain.setValueAtTime(0.35, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    route(v, g, buses.sfx, (o && o.pan) || 0, 0.1);
    v.s(s, t, t + dur + 0.03);
  },
  // Feeënboomhuis: feeënstof-glinster en de piep van de pasjeslezer (o.ok = hoge 'goedgekeurd'-piep)
  fee(t) {
    [84, 88, 91, 96, 100].forEach((m, i) => bell(t + i * 0.06, mtof(m), 0.035, buses.sfx, (i - 2) * 0.3, 0.8, 1.2));
    chime(t + 0.25, { count: 5, bus: buses.sfx, gain: 0.025, step: 0.05, rev: 0.9, dur: 1.4 });
  },
  beep(t, o) {
    const v = V(), f = o && o.ok ? 1760 : 1320, s = osc(v, 'square', f), g = gain(v, 0), lp = filt(v, 'lowpass', 3500, 0.7);
    s.connect(lp); lp.connect(g); env(g.gain, t, 0.004, 0.05, o && o.ok ? 0.28 : 0.1); route(v, g, buses.sfx, 0, 0.1); v.s(s, t, t + 0.35);
  },
  checkpoint(t) {
    [69, 73, 76, 81].forEach((m, i) => bell(t + i * 0.09, mtof(m), 0.07, buses.sfx, 0, 0.7, 1.4));
    chime(t + 0.4, { count: 4, bus: buses.sfx, gain: 0.03, step: 0.06, rev: 0.8, dur: 1.2 });
  },
  win(t) {
    const seq = [[67, 0, 0.12], [72, 0.13, 0.12], [76, 0.26, 0.12], [79, 0.39, 0.25], [76, 0.66, 0.12], [79, 0.79, 0.12], [84, 0.92, 0.9]];
    for (const [m, dt, d] of seq) {
      sweepTone(t + dt, { type: 'square', f0: mtof(m), f1: mtof(m) * 1.001, dur: d + 0.15, gain: 0.08, lp: 2200, rev: 0.4 });
      sweepTone(t + dt, { type: 'triangle', f0: mtof(m), f1: mtof(m), dur: d + 0.2, gain: 0.12, rev: 0.4 });
    }
    [48, 55, 60].forEach((m, i) => sweepTone(t + 0.92, { type: 'triangle', f0: mtof(m), f1: mtof(m), dur: 1.2, gain: 0.08 - i * 0.015, rev: 0.4 }));
    chime(t + 1.0, { count: 5, bus: buses.sfx, gain: 0.04, step: 0.07, rev: 0.8 });
  },
  gameover(t) {
    const seq = [67, 66, 65, 64];
    seq.forEach((m, i) => {
      const last = i === seq.length - 1;
      sweepTone(t + i * 0.38, { type: 'sawtooth', f0: mtof(m), f1: mtof(m) * (last ? 0.94 : 0.995), dur: last ? 1.3 : 0.34,
        gain: 0.12, lp: 1100, rev: 0.4, vib: last ? 5.5 : 0, vibDepth: last ? 8 : 0 });
    });
    sweepTone(t + 3 * 0.38, { type: 'sine', f0: mtof(40), f1: mtof(40) * 0.95, dur: 1.4, gain: 0.15 });
  },
  whoosh(t) { whooshAt(t, { dur: 0.5 }); },
  sniff(t) {
    // een lange, stijgende snuif door de neus + een 'pling'
    noiseHit(t, { type: 'bandpass', f: 900, f1: 3800, Q: 1.4, dur: 0.75, attack: 0.25, gain: 0.22, rev: 0.15 });
    noiseHit(t + 0.05, { type: 'highpass', f: 2500, dur: 0.6, attack: 0.3, gain: 0.06, rev: 0.1 });
    bell(t + 0.8, mtof(96), 0.05, buses.sfx, 0, 0.6, 0.5);
  },
  trip(t) {
    // magische opstijgende akkoorden + glinsteringen: de trip begint
    [72, 76, 79, 83, 86, 88, 91, 95].forEach((m, i) => bell(t + i * 0.07, mtof(m), 0.045, buses.sfx, rand(-0.8, 0.8), 1.2, 0.8));
    sweepTone(t, { type: 'sine', f0: 110, f1: 880, dur: 1.4, gain: 0.08 });
  },
  tripEnd(t) {
    sweepTone(t, { type: 'sine', f0: 660, f1: 90, dur: 1.2, gain: 0.07 });
  },
  frog(t, o) {
    croak(t, { bus: buses.sfx, pan: (o && o.pan) || 0, gain: 0.16 * ((o && o.volume) !== undefined ? o.volume : 1),
      base: rand(120, 230), pulses: pick([1, 2, 2, 3]), rev: 0.25 });
  },
  spit(t) {
    noiseHit(t, { type: 'highpass', f: 1800, dur: 0.06, gain: 0.15 });
    sweepTone(t + 0.01, { type: 'sine', f0: 700, f1: 220, dur: 0.12, gain: 0.25 });
  },
  bounce(t) {
    sweepTone(t, { type: 'sine', f0: 140, f1: 620, sweep: 0.25, dur: 0.5, gain: 0.3, vib: 13, vibDepth: 60, vibDecay: true });
    sweepTone(t, { type: 'triangle', f0: 280, f1: 1240, sweep: 0.25, dur: 0.35, gain: 0.06 });
  },
  // ---- kroeg ----
  burp(t) { sweepTone(t, { type: 'sawtooth', f0: 110, f1: 70, dur: 0.35, gain: 0.12, lp: 500, vib: 18, vibDepth: 12 }); noiseHit(t, { type: 'lowpass', f: 400, dur: 0.3, gain: 0.06 }); },
  hiccup(t) { sweepTone(t, { type: 'triangle', f0: 380, f1: 720, dur: 0.09, gain: 0.16 }); noiseHit(t, { type: 'bandpass', f: 1200, Q: 2, dur: 0.05, gain: 0.05 }); },
  clink(t) { bell(t, 2350, 0.05, buses.sfx, 0.2, 0.3, 0.6); bell(t + 0.015, 3120, 0.035, buses.sfx, -0.2, 0.3, 0.5); },
  // ---- blowhoek ----
  gulp(t) { gulpAt(t); sweepTone(t + 0.25, { type: 'triangle', f0: 600, f1: 900, dur: 0.08, gain: 0.06 }); },
  lighter(t) {
    noiseHit(t, { type: 'highpass', f: 3000, dur: 0.03, gain: 0.18 });
    noiseHit(t + 0.06, { type: 'bandpass', f: 700, Q: 0.8, dur: 0.35, attack: 0.04, gain: 0.08 });
  },
  toke(t, o) {
    // lange diepe haal: aanzuigende adem (stijgend) + knisperend gloeiend puntje
    const dur = (o && o.dur) || 2.2;
    noiseHit(t, { type: 'bandpass', f: 500, f1: 1500, Q: 1.1, dur, attack: dur * 0.6, gain: 0.13, rev: 0.1 });
    for (let i = 0; i < 26; i++) {
      const tt = t + Math.random() * dur * 0.95;
      noiseHit(tt, { type: 'highpass', f: rand(2500, 6000), dur: rand(0.008, 0.02), gain: rand(0.04, 0.12), pan: rand(-0.2, 0.2) });
    }
  },
  exhale(t) {
    // grote wolk uitblazen: lange, zakkende ruis + lage adem
    noiseHit(t, { type: 'lowpass', f: 1800, f1: 350, Q: 0.6, dur: 1.7, attack: 0.08, gain: 0.26, rev: 0.25 });
    noiseHit(t + 0.05, { type: 'bandpass', f: 300, Q: 0.8, dur: 1.2, attack: 0.1, gain: 0.1 });
  },
  cough(t, o) {
    const n = (o && o.n) || 2, p = (o && o.pitch) || 1;
    for (let i = 0; i < n; i++) {
      const tt = t + i * rand(0.2, 0.28);
      noiseHit(tt, { type: 'bandpass', f: 750 * p, Q: 1.4, dur: 0.16, attack: 0.006, gain: 0.3, pan: (o && o.pan) || 0 });
      sweepTone(tt, { type: 'sawtooth', f0: 190 * p, f1: 120 * p, dur: 0.14, gain: 0.05, lp: 900, pan: (o && o.pan) || 0 });
    }
  },
  laugh(t, o) {
    // loom 'heh heh heh' (afnemend, met klinker-formant)
    const p = (o && o.pitch) || 1, pan = (o && o.pan) || 0, vol = (o && o.volume) ?? 1, n = 3 + (Math.random() * 3 | 0);
    for (let i = 0; i < n; i++) {
      const tt = t + i * rand(0.16, 0.22), f = (170 - i * 9) * p;
      const v = V(), s = osc(v, 'sawtooth', f), f1 = filt(v, 'bandpass', 650 * p, 4), f2 = filt(v, 'bandpass', 1650 * p, 6), g = gain(v, 0);
      s.frequency.setValueAtTime(f, tt); s.frequency.exponentialRampToValueAtTime(f * 0.85, tt + 0.12);
      s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g); env(g.gain, tt, 0.01, 0.16 * vol, 0.12);
      route(v, g, buses.sfx, pan, 0.2); v.s(s, tt, tt + 0.2);
      noiseHit(tt, { type: 'bandpass', f: 1400, Q: 1, dur: 0.1, gain: 0.03 * vol, pan });
    }
  },
  voices(t, o) {
    // STEMMEN: gefluisterd gebrabbel dat om je heen zweeft (geen echte woorden)
    const pan0 = (o && o.pan) ?? rand(-1, 1), dir = Math.random() < 0.5 ? -1 : 1, n = 5 + (Math.random() * 6 | 0);
    const low = Math.random() < 0.4, f0 = low ? rand(85, 120) : rand(150, 230);
    let tt = t;
    for (let i = 0; i < n; i++) {
      const d = rand(0.09, 0.24);
      whisperSyl(tt, d, pick(VOWELS), rand(0.05, 0.11) * ((o && o.volume) ?? 1), clamp(pan0 + dir * i * 0.15, -1, 1), Math.random() < 0.35, f0);
      tt += d * rand(0.7, 1.1) + (Math.random() < 0.2 ? rand(0.1, 0.3) : 0);
    }
  },
  // GIBBER: blie-bla-bloep-taal van de stemmen tijdens de HIGH. o.text = 'blie bla bloep… plie?' (main laat dezelfde tekst
  // als ondertitel zien), o.pitch = stem-hoogte per 'spreker', o.pan, o.whisper (gefluisterd), o.volume
  gibber(t, o) {
    o = o || {};
    const text = o.text || pick(['blie bla bloep', 'plie floe wobbel?', 'bloep… bloep bla', 'fliebel plop plie!']);
    const p = o.pitch || rand(0.7, 1.9), vol = o.volume ?? 1, pan0 = o.pan ?? rand(-0.8, 0.8), drift = rand(-0.5, 0.5);
    let tt = t, n = 0;
    const words = text.toLowerCase().split(/\s+/);
    words.forEach((w, wi) => {
      const ask = /\?/.test(w), shout = /!/.test(w), dots = /…|\.\.\./.test(w);
      const syls = w.replace(/[^a-zë]/g, '').match(/([bpfgkwmnlzsvdrt]*)(ie|oe|aa|ui|eu|ee|oo|a|e|i|o|u|ë)([bpklmnstf]?)/g) || ['bla'];
      syls.forEach((sy, si) => {
        const last = wi === words.length - 1 && si === syls.length - 1;
        const dur = gibSyl(tt, sy, 210 * p * rand(0.9, 1.12), ask && last ? 1.45 : shout ? 1.15 : rand(0.85, 1.12),
          clamp(pan0 + drift * (n++ * 0.08), -1, 1), (shout ? 1.25 : 1) * vol, !!o.whisper);
        tt += dur * rand(0.85, 1.0);
      });
      tt += dots ? rand(0.3, 0.45) : rand(0.06, 0.14);
    });
  },
  chill(t) {
    // 'chill' in plaats van au: zachte belletjes + luchtje
    [79, 84, 88].forEach((m, i) => bell(t + i * 0.06, mtof(m), 0.04, buses.sfx, rand(-0.4, 0.4), 0.8, 0.7));
    noiseHit(t, { type: 'highpass', f: 2500, dur: 0.35, attack: 0.08, gain: 0.03 });
  },
  stretch(t) {
    // alles rekt uit: lange wiebelende glijtoon omlaag en weer omhoog + zwiep
    sweepTone(t, { type: 'sine', f0: 520, fMid: 90, tMid: 1.0, f1: 330, dur: 2.0, gain: 0.12, vib: 4.5, vibDepth: 40, rev: 0.5 });
    sweepTone(t + 0.05, { type: 'triangle', f0: 260, fMid: 60, tMid: 1.0, f1: 170, dur: 2.0, gain: 0.05, vib: 3.2, vibDepth: 25 });
    whooshAt(t + 0.2, { dur: 1.4, f0: 200, f1: 1400, gain: 0.12, rev: 0.4 });
  },
};

// ================= PUBLIEKE API =================
export const audio = {
  get muted() { return _muted; },
  set muted(v) { this.setMuted(v); },

  start: safe(function () {
    if (!ctx) init();
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
  }),

  setMuted: safe(function (m) {
    _muted = !!m;
    if (!ctx || !master) return;
    const t = now();
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.setTargetAtTime(_muted ? 0 : 0.9, t, 0.12);
  }),

  setScene: safe(function (name) {
    if (!SCENES[name]) name = 'none';
    const prev = scene;
    scene = name;
    if (name === 'menu') { waterLevel = 0.5; waterfallLevel = 0.35; } else if (prev !== name) waterfallLevel = 0;
    applyWaterfall(0.5);
    if (name === 'menu') waterLevel = 0.5;
    else if ((name === 'level' || name === 'intro') && prev !== name) waterLevel = 0.25;
    else if (name === 'none') waterLevel = 0;
    if (!ctx || !buses) return;
    const sc = SCENES[name];
    const tau = 1.5 / 3; // ~1.5 s crossfade
    buses.amb.set(sc.amb, tau);
    buses.music.set(sc.music, tau);
    buses.water.set(sc.water, tau);
    if (prev !== name) { mus.step = 0; mus.chord = 0; }
    applyWater(tau);
  }),

  // 'none' | 'trip' (alles klinkt wiebelig, zwiepend en galmend) | 'down' (dof, mat en traag) | 'high' (zacht galmend) | 'munch'
  setTrip: safe(function (mode) {
    if (!ctx || !fx) return;
    const t = now();
    const set = (p, v, tau) => { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.setTargetAtTime(v, t, tau); };
    if (mode === 'trip') { set(fx.wet.gain, 0.7, 0.6); set(fx.dry.gain, 0.5, 0.6); set(fx.dryLP.frequency, 20000, 0.3); set(fx.wobDepth.gain, 0.011, 0.5); }
    else if (mode === 'happy') { set(fx.wet.gain, 0.22, 0.6); set(fx.dry.gain, 1, 0.6); set(fx.dryLP.frequency, 20000, 0.3); set(fx.wobDepth.gain, 0.0015, 0.5); }
    else if (mode === 'high') { set(fx.wet.gain, 0.42, 1.0); set(fx.dry.gain, 0.75, 1.0); set(fx.dryLP.frequency, 6000, 0.8); set(fx.wobDepth.gain, 0.006, 0.8); }
    else if (mode === 'munch') { set(fx.wet.gain, 0.1, 1.2); set(fx.dry.gain, 0.9, 1.2); set(fx.dryLP.frequency, 2400, 1.2); set(fx.wobDepth.gain, 0.003, 1); }
    else if (mode === 'down') { set(fx.wet.gain, 0.12, 1.2); set(fx.dry.gain, 0.85, 1.2); set(fx.dryLP.frequency, 650, 1.5); set(fx.wobDepth.gain, 0.004, 1); }
    else { set(fx.wet.gain, 0, 1.0); set(fx.dry.gain, 1, 1.0); set(fx.dryLP.frequency, 20000, 1.2); if (fx.trDepth) set(fx.trDepth.gain, 0.25, 0.5); }
  }),

  // combo (meerdere effecten tegelijk): hoe hoger, hoe meer wiebel, galm, tremolo en zwiep; kinderversie blijft vrolijk-licht
  setCombo: safe(function (lvl, kids) {
    if (!ctx || !fx) return;
    const t = now(), L = clamp(+lvl || 2, 2, 6);
    const set = (p, v, tau) => { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.setTargetAtTime(v, t, tau); };
    if (kids) { set(fx.wet.gain, Math.min(0.4, 0.2 + 0.05 * L), 0.6); set(fx.dry.gain, 1, 0.6); set(fx.dryLP.frequency, 20000, 0.3); set(fx.wobDepth.gain, 0.0015 + 0.0005 * L, 0.5); return; }
    set(fx.wet.gain, Math.min(0.9, 0.4 + 0.13 * L), 0.6); set(fx.dry.gain, Math.max(0.35, 0.75 - 0.1 * L), 0.6);
    set(fx.dryLP.frequency, Math.max(2500, 14000 - 2500 * L), 0.6); set(fx.wobDepth.gain, Math.min(0.03, 0.006 + 0.004 * L), 0.5);
    if (fx.trDepth) set(fx.trDepth.gain, Math.min(0.6, 0.2 + 0.08 * L), 0.5);
  }),

  setWaterfall: safe(function (level) {
    const l = clamp(+level || 0, 0, 1);
    if (Math.abs(l - waterfallLevel) < 0.002) return;
    waterfallLevel = l; applyWaterfall(0.25);
  }),

  // blowhoek-dublusje: 0 = stil, 1 = vlakbij (elke frame aanroepen is goedkoop)
  setDub: safe(function (level) {
    const l = clamp(+level || 0, 0, 1);
    if (Math.abs(l - dub.level) < 0.005 && (dub.out || !ctx)) return;
    dub.level = l;
    if (!ctx || !master) return;
    if (!dub.out) buildDub();
    const t = now(); dub.out.gain.cancelScheduledValues(t); dub.out.gain.setValueAtTime(dub.out.gain.value, t);
    dub.out.gain.setTargetAtTime(l * l * 0.55, t, 0.3);
  }),

  // slow-motion (blowhoek-HIGH): 0 = normaal, 1 = traag — water/ambience zakken in toonhoogte, alles iets doffer + echoënder
  setSlow: safe(function (level) {
    const l = clamp(+level || 0, 0, 1);
    if (Math.abs(l - slowLevel) < 0.01 && !(l === 0 && slowLevel !== 0)) return;
    slowLevel = l;
    if (!ctx || !buses) return;
    const t = now();
    for (const s of recSrcs) { s.playbackRate.cancelScheduledValues(t); s.playbackRate.setTargetAtTime(1 - 0.35 * l, t, 0.3); }
    if (!slowLP) {   // ambience-bus: extra lowpass + een beetje meer galm-send
      slowLP = ctx.createBiquadFilter(); slowLP.type = 'lowpass'; slowLP.frequency.value = 20000;
      try { buses.amb.dry.disconnect(master); buses.amb.dry.connect(slowLP); slowLP.connect(master); } catch (e) {}
    }
    slowLP.frequency.cancelScheduledValues(t); slowLP.frequency.setTargetAtTime(20000 - 17500 * l, t, 0.3);
    if (fx) { fx.wobDepth.gain.cancelScheduledValues(t); fx.wobDepth.gain.setTargetAtTime(0.006 + 0.006 * l, t, 0.5); }
  }),

  // kroeg-jukebox: 0 = stil, 1 = vlakbij
  setTavern: safe(function (level) {
    const l = clamp(+level || 0, 0, 1);
    if (Math.abs(l - tav.level) < 0.005 && (tav.out || !ctx)) return;
    tav.level = l;
    if (!ctx || !master) return;
    if (!tav.out) buildTav();
    const t = now(); tav.out.gain.cancelScheduledValues(t); tav.out.gain.setValueAtTime(tav.out.gain.value, t); tav.out.gain.setTargetAtTime(l * l * 0.6, t, 0.3);
  }),

  setWater: safe(function (level) {
    const l = clamp(+level || 0, 0, 1);
    if (Math.abs(l - waterLevel) < 0.002) return; // elke frame aanroepen is goedkoop
    waterLevel = l;
    applyWater(0.25);
  }),

  sfx: safe(function (name, opts) {
    if (!ctx || ctx.state === 'closed') return;
    const fn = SFX[name];
    if (!fn) return;
    const t = now();
    const minGap = RATE[name] || 0.02;
    if (lastSfx[name] !== undefined && t - lastSfx[name] < minGap && t >= lastSfx[name]) return;
    lastSfx[name] = t;
    fn(t + 0.005, opts || {});
  }),
};


// ================= LEGENDARISCHE COMBI'S (legend.js, Meneer Kwak) =================
// Eigen sfx (allemaal 'lg…') + twee lussen: disco-beat en propeller-gezoem. Los blok, raakt de rest niet.
Object.assign(RATE, { lgThud: 0.2, lgSqueak: 0.08, lgTick: 0.3, lgFire: 0.12, lgCroak: 0.4, lgTongue: 0.15, lgBuy: 0.15 });
function lgBells(t, notes, gap, peak, rev = 0.6, dur = 0.9) { notes.forEach((m, i) => bell(t + i * gap, mtof(m), peak, buses.sfx, -0.6 + 1.2 * i / Math.max(1, notes.length - 1), rev, dur)); }
Object.assign(SFX, {
  lgBuy(t) { lgBells(t, [84, 88, 91, 96], 0.05, 0.06, 0.5, 0.7); noiseHit(t, { type: 'highpass', f: 5000, dur: 0.25, gain: 0.05 }); croak(t + 0.25, { gain: 0.2, base: 95, pulses: 2, bus: buses.sfx, pan: 0, rev: 0.3 }); },
  lgShop(t) { [48, 55, 60, 63].forEach((m, i) => sweepTone(t + i * 0.03, { type: 'triangle', f0: mtof(m), f1: mtof(m), dur: 1.4, attack: 0.15, gain: 0.05, lp: 900, rev: 0.6 })); },
  lgMagic(t) { lgBells(t, [72, 79, 84, 88, 91, 96], 0.06, 0.05, 0.8, 1.1); whooshAt(t, { dur: 0.8, f0: 600, f1: 4000, gain: 0.1, rev: 0.5 }); },
  lgInflate(t, o) { const d = o.dur || 0.5; sweepTone(t, { type: 'sawtooth', f0: 140 * (o.pitch || 1), f1: 420 * (o.pitch || 1), dur: d, gain: 0.07, lp: 1400, vib: 16, vibDepth: 25 }); noiseHit(t, { type: 'bandpass', f: 1800, f1: 3500, Q: 2, dur: d, attack: 0.05, gain: 0.06 }); },
  lgDeflate(t, o) { const d = o.dur || 1.2; noiseHit(t, { type: 'bandpass', f: 3000, f1: 500, Q: 3, dur: d, attack: 0.05, gain: 0.11 }); sweepTone(t, { type: 'sawtooth', f0: 380, f1: 120, dur: d, gain: 0.04, lp: 900, vib: 24, vibDepth: 40 }); },
  lgPop(t) { noiseHit(t, { type: 'highpass', f: 900, dur: 0.09, gain: 0.45 }); sweepTone(t, { type: 'sine', f0: 220, f1: 50, dur: 0.18, gain: 0.35 }); lgBells(t + 0.08, [88, 91, 96], 0.04, 0.04); },
  lgFire(t) { noiseHit(t, { type: 'lowpass', f: 2600, f1: 500, dur: 0.45, attack: 0.02, gain: 0.3 }); sweepTone(t, { type: 'sawtooth', f0: 160, f1: 70, dur: 0.4, gain: 0.08, lp: 700, vib: 30, vibDepth: 20 }); for (let i = 0; i < 5; i++) noiseHit(t + rand(0.05, 0.4), { type: 'highpass', f: 3000, dur: 0.02, gain: 0.05 }); },
  lgBoom(t, o) { const k = o.big ? 1.6 : 1; noiseHit(t, { type: 'lowpass', f: 1800 * k, f1: 120, dur: 0.6 * k, gain: 0.35 }); sweepTone(t, { type: 'sine', f0: 120, f1: 32, dur: 0.5 * k, gain: 0.45 }); },
  lgPoof(t) { noiseHit(t, { type: 'bandpass', f: 600, f1: 3000, Q: 1.2, dur: 0.5, attack: 0.02, gain: 0.25 }); lgBells(t + 0.12, [79, 83, 86, 91], 0.05, 0.05); },
  lgCroak(t, o) { const b = 85 * (o.pitch || 1); croak(t, { gain: 0.3, base: b, pulses: 2, dur: 0.16, gap: 0.06, bus: buses.sfx, pan: 0, rev: 0.3 }); },
  lgTongue(t) { sweepTone(t, { type: 'sine', f0: 300, f1: 1400, dur: 0.12, gain: 0.2 }); noiseHit(t, { type: 'bandpass', f: 1200, Q: 4, dur: 0.1, gain: 0.08 }); },
  lgSlurp(t) { sweepTone(t, { type: 'sine', f0: 900, f1: 200, dur: 0.25, gain: 0.18, vib: 30, vibDepth: 60 }); gulpAt(t + 0.22); },
  lgShrink(t) { sweepTone(t, { type: 'square', f0: 900, f1: 1800, dur: 0.9, gain: 0.05, lp: 3000, vib: 9, vibDepth: 60 }); lgBells(t, [96, 93, 91, 88, 84], 0.1, 0.04); },
  lgGrow(t) { sweepTone(t, { type: 'sawtooth', f0: 55, f1: 110, dur: 1.4, attack: 0.2, gain: 0.14, lp: 600 }); sweepTone(t, { type: 'sawtooth', f0: 82, f1: 165, dur: 1.4, attack: 0.2, gain: 0.08, lp: 900 }); noiseHit(t, { type: 'lowpass', f: 200, dur: 1.4, attack: 0.3, gain: 0.25 }); },
  lgStomp(t) { sweepTone(t, { type: 'sine', f0: 90, f1: 28, dur: 0.7, gain: 0.6 }); noiseHit(t, { type: 'lowpass', f: 900, f1: 80, dur: 0.6, gain: 0.35 }); },
  lgThud(t) { sweepTone(t, { type: 'sine', f0: 70, f1: 35, dur: 0.25, gain: 0.3 }); },
  lgSqueak(t) { sweepTone(t, { type: 'square', f0: 1400, f1: 2600, dur: 0.09, gain: 0.05, lp: 4000 }); },
  lgMirror(t) { lgBells(t, [91, 95, 98, 103, 98, 95], 0.05, 0.05, 0.9, 1.4); },
  lgShatter(t) { for (let i = 0; i < 10; i++) { const tt = t + rand(0, 0.35); noiseHit(tt, { type: 'highpass', f: rand(4000, 8000), dur: 0.04, gain: 0.08 }); bell(tt, rand(2500, 5000), 0.025, buses.sfx, rand(-0.8, 0.8), 0.4, 0.3); } },
  lgFlip(t) { whooshAt(t, { dur: 0.9, f0: 2400, f1: 200, gain: 0.25 }); sweepTone(t, { type: 'triangle', f0: 900, f1: 120, dur: 0.9, gain: 0.08, vib: 7, vibDepth: 50 }); },
  lgFart(t, o) {
    if (o.kids) { [0, 0.12].forEach((d, i) => sweepTone(t + d, { type: 'square', f0: i ? 520 : 390, f1: i ? 600 : 440, dur: 0.16, gain: 0.08, lp: 2500 })); lgBells(t + 0.2, [84, 88, 91, 96], 0.04, 0.05); return; }
    const d = o.dur || 0.55;
    sweepTone(t, { type: 'sawtooth', f0: 95, f1: 62, dur: d, gain: 0.2, lp: 650, vib: 34, vibDepth: 22 });
    noiseHit(t, { type: 'lowpass', f: 500, dur: d, gain: 0.12 }); lgBells(t + d * 0.6, [84, 88, 91], 0.05, 0.04);
  },
  lgTimeStop(t) { sweepTone(t, { type: 'sine', f0: 900, f1: 60, dur: 1.2, gain: 0.25, rev: 0.8 }); whooshAt(t, { dur: 1.0, f0: 3000, f1: 300, gain: 0.2, rev: 0.7 }); bell(t + 0.9, mtof(60), 0.12, buses.sfx, 0, 0.9, 2.5); },
  lgTimeGo(t) { sweepTone(t, { type: 'sine', f0: 60, f1: 900, dur: 0.8, gain: 0.2, rev: 0.6 }); whooshAt(t, { dur: 0.8, f0: 300, f1: 3000, gain: 0.18 }); },
  lgTick(t, o) { noiseHit(t, { type: 'bandpass', f: o.tock ? 1800 : 2600, Q: 8, dur: 0.03, gain: 0.25, rev: 0.5 }); },
  lgOracle(t) { [60, 64, 67, 71, 76].forEach((m, i) => sweepTone(t + i * 0.08, { type: 'sine', f0: mtof(m), f1: mtof(m), dur: 2.2, attack: 0.4, gain: 0.05, vib: 5, vibDepth: 4, rev: 0.9 })); lgBells(t + 0.3, [84, 91, 96], 0.2, 0.04, 0.9, 1.5); },
  lgScratch(t) { noiseHit(t, { type: 'bandpass', f: 600, f1: 2500, Q: 3, dur: 0.18, gain: 0.25 }); noiseHit(t + 0.2, { type: 'bandpass', f: 2500, f1: 500, Q: 3, dur: 0.2, gain: 0.25 }); },
  lgProp(t) { sweepTone(t, { type: 'sawtooth', f0: 40, f1: 160, dur: 0.9, gain: 0.08, lp: 900 }); },
  lgBreak(t) { noiseHit(t, { type: 'highpass', f: 1500, dur: 0.2, gain: 0.2 }); sweepTone(t, { type: 'square', f0: 600, f1: 90, dur: 0.5, gain: 0.06, lp: 1500 }); },
});
// ---- lussen ----
const lgl = { disco: 0, prop: 0, timer: 0, next: 0, step: 0, out: null, pr: null };
const DISCO_BPM = 122, DISCO_B = [36, 36, 48, 36, 39, 39, 51, 41];
function lgDiscoStep(t, sd) {
  const s = lgl.step % 16, bar = (lgl.step >> 4) % 2, o = lgl.out;
  const hit = (fn) => { const v = V(); fn(v); };
  if (s % 4 === 0) hit(v => { const k = osc(v, 'sine', 150), g = gain(v, 0); k.frequency.setValueAtTime(150, t); k.frequency.exponentialRampToValueAtTime(45, t + 0.15); k.connect(g); env(g.gain, t, 0.002, 0.5, 0.22); g.connect(o); v.s(k, t, t + 0.3); });
  if (s % 4 === 2) hit(v => { const n = noise(v), h = filt(v, 'highpass', 7500, 0.7), g = gain(v, 0); n.connect(h); h.connect(g); env(g.gain, t, 0.002, 0.09, 0.09); g.connect(o); startNoise(v, n, t, t + 0.12); });
  if (s % 8 === 4) hit(v => { const n = noise(v), b = filt(v, 'bandpass', 1800, 1.4), g = gain(v, 0); n.connect(b); b.connect(g); env(g.gain, t, 0.002, 0.16, 0.14); g.connect(o); startNoise(v, n, t, t + 0.2); });
  if (s % 2 === 0) hit(v => { const m = DISCO_B[(s >> 1) % 8] + (bar ? 5 : 0), b = osc(v, 'sawtooth', mtof(m)), lp = filt(v, 'lowpass', 500, 4), g = gain(v, 0); b.connect(lp); lp.connect(g); env(g.gain, t, 0.005, 0.14, sd * 1.6); g.connect(o); v.s(b, t, t + sd * 2); });
  if (s === 3 || s === 11) hit(v => { const lp = filt(v, 'lowpass', 3000, 1), g = gain(v, 0); for (const m of (bar ? [65, 69, 72] : [60, 64, 67])) { const so = osc(v, 'sawtooth', mtof(m + 12)); so.detune.value = rand(-8, 8); so.connect(lp); v.s(so, t, t + 0.3); } lp.connect(g); env(g.gain, t, 0.005, 0.05, 0.22); g.connect(o); });
  lgl.step++;
}
function lgLoop() {
  try {
    if (!ctx) return;
    const t = now(), sd = 60 / DISCO_BPM / 4;
    if (lgl.disco > 0.01) { if (lgl.next < t) lgl.next = t + 0.05; while (lgl.next < t + 0.25) { lgDiscoStep(lgl.next, sd); lgl.next += sd; } }
  } catch (e) {}
}
audio.setLegendLoop = safe(function (name, level) {
  if (!ctx || !master) return;
  const l = clamp(+level || 0, 0, 1), t = now();
  if (name === 'disco') {
    if (!lgl.out) { lgl.out = ctx.createGain(); lgl.out.gain.value = 0; lgl.out.connect(master); }
    if (Math.abs(l - lgl.disco) < 0.01) return;
    lgl.disco = l; lgl.out.gain.cancelScheduledValues(t); lgl.out.gain.setValueAtTime(lgl.out.gain.value, t); lgl.out.gain.setTargetAtTime(l * 0.55, t, 0.2);
  } else if (name === 'prop') {
    if (l > 0.01 && !lgl.pr) {   // zaagtand door een lowpass, gehakt door een snelle blokgolf (wiekslag)
      const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), am = ctx.createGain(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 85; lp.type = 'lowpass'; lp.frequency.value = 700; am.gain.value = 0.5; g.gain.value = 0;
      lfo.type = 'square'; lfo.frequency.value = 22; lg.gain.value = 0.45; lfo.connect(lg); lg.connect(am.gain);
      o.connect(lp); lp.connect(am); am.connect(g); g.connect(master); o.start(); lfo.start();
      lgl.pr = { o, lp, am, g, lfo, lg };
    }
    if (!lgl.pr) return;
    lgl.prop = l; const p = lgl.pr;
    p.g.gain.setTargetAtTime(l * 0.09, t, 0.08); p.o.frequency.setTargetAtTime(70 + 70 * l, t, 0.15); p.lfo.frequency.setTargetAtTime(14 + 20 * l, t, 0.15); p.lp.frequency.setTargetAtTime(500 + 900 * l, t, 0.15);
    if (l <= 0.01) { const q = p; lgl.pr = null; setTimeout(() => { try { q.o.stop(); q.lfo.stop(); for (const n of Object.values(q)) n.disconnect(); } catch (e) {} }, 600); }
  }
  if (!lgl.timer && (lgl.disco > 0.01)) lgl.timer = setInterval(lgLoop, 60);
  if (lgl.timer && lgl.disco <= 0.01) { clearInterval(lgl.timer); lgl.timer = 0; }
});

// music.js (zone-muziek) haakt hier in: context, master (→ trip-FX → comp), galm-ingang en bussen
export function audioCore() { return { ctx, master, reverbIn, buses, get muted() { return _muted; } }; }
