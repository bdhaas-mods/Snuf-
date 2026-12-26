// ui.js — alle 2D-schermen van SNUF KNALT!. Geen three. Leest de stand uit meta.js en speelt zelf de menugeluiden.
//
// ===================================== API (voor GAME) =====================================
//   ui.show(naam, data?)     'titel' | 'start' | 'hud' | 'uitslag' | 'winkel' | 'ei' | 'pauze' | 'poppetjes' | 'opdrachten'
//        start:   { eerste?:bool (vingerhint; standaard: tot de eerste ronde gespeeld is), hand?:{x,y} 0..1 schermpositie van Snuf, portier?:{naam,hp,max} (standaard meta.portier()) }
//        uitslag: het object van meta.endRun(result)     hud: { figuur? }     pauze: { instellingen?:bool }
//   ui.hud({speed,max,duiken,maxDuiken,meter 0..1,afstand,munten,combo,poortAfstand,hop?,gevaar?})   elke frame; schrijft alleen wat verandert
//        speed/max in m/s; gevaar (bool) = rode rand, standaard onder 9 m/s of 15% van max
//        hop 0..1 = Pips extra sprong (1 = klaar), alleen zichtbaar bij Pip
//        poortAfstand = meters tot de volgende poort (null/0 = geen); combo-kreten komen vanzelf
//   ui.pop(tekst, soort?)    alleen 'super' en 'rood' komen in beeld (0,6 s, één tegelijk); andere soorten worden bewust genegeerd
//   ui.ko(naam, munten, {vlak=true, ms=1200}) → Promise   K.O.-moment: flits, effen felgekleurd vlak, groot woord en wegvliegende portier.
//                            vlak:false = alleen het woord (als GAME zelf het vlak en de 3D-portier toont). ms = totale duur
//   ui.tip(tekst)            zelfde hint, verdwijnt vanzelf na 1,8 s
//   ui.tik(tekst|null)       'TIK!'-hint met vinger onderin (raketslak, vuurvogel, …)
//   ui.wand(frac|null, naam?) balk tijdens het boren door de Reuzenzwam (frac = wat er nog over is)
//   ui.portier({hp,max,naam?}) balk in het startscherm bijwerken (met schud)
//   ui.flits(kleur='#fff', kracht=.3)  begrensd: max .35, 0,12 s, hooguit 2x per s   ui.toast(tekst, icoon?)   ui.hide()  (alles weg)
//   ui.loading(0..1, tekst?) / ui.loaded()
//   ui.on(event, cb) → uit()   events:
//        'play'      (SPELEN, NOG EEN KEER, VLIEG!) → maak een nieuwe ronde klaar en ui.show('start')
//        'pause' / 'resume' / 'restart' / 'home'    'home' vanuit pauze of start: ronde weggooien en ui.show('titel')
//        'upgrade'{id,niveau}  'character'{id}  'openEgg'{buit}  'mute'{effect,muziek}  'reset'  'scherm'{naam}
//   ui.scherm (huidig scherm)   ui.blokkeert (true = een menu ligt over het spel; negeer spelinvoer)
//   Invoer: knoppen houden hun eigen pointerdown tegen (stopPropagation); luister dus op window/document of de canvas.
//   Laagtijd: ui.show('winkel'|'poppetjes'|'opdrachten'|'ei') regelt de UI zelf, ook het teruggaan.
import { eiLicht } from './eifx.js';
import { keuze, STIJLNAAM, LIEDNAAM } from './keuze.js';
import { meta, KAART_INFO, RANGEN, EI_REEKS } from './meta.js';
import { SLOTS, SLOT_IDS, SETS, KLEDING, VERF, stuk } from './kleding.js';
import { stukPlaat, heldPlaat } from './kastplaat.js';
import { sfx } from './sfx.js';
import { offer } from './reward.js';
import * as B from './balance.js';
import * as A from './ui_art.js';

const D = document;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const ic = (n) => `<span class="ic">${A.icoon(n)}</span>`;
const heel = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
// geld: voluit tot een miljoen, daarna 1.25M / 3.4B
const nl = (n) => { n = Math.round(n); if (n < 1e6) return heel(n); const [d, l] = n < 1e9 ? [1e6, 'M'] : [1e9, 'B'], v = n / d; return (Math.floor(v * (v < 10 ? 100 : v < 100 ? 10 : 1)) / (v < 10 ? 100 : v < 100 ? 10 : 1)) + l; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const balk = (kmh) => Math.min(1, Math.sqrt(Math.max(0, kmh) / 2000));      // snelheidsbalk: vol bij 2000 km/u
const ICO = { neus: 'neus-upgrade', gulle: 'gulle' };
const upIc = (id) => ic(ICO[id] || id);
const OPIC = { blubs: 'blub', voltreffer: 'voltreffer', afstand: 'speel_', combo: 'laarzen', hulpjes: 'boembes', duiken: 'bliksem' };
const opIc = (id) => id === 'blubs' ? `<span class="ic">${A.zwam()}</span>` : id === 'afstand' ? ic('knoest') : ic(OPIC[id] || 'ster');
const held = (s) => meta.state.figuur === 'pip' ? A.pip(s) : A.snuf(s);
const rust = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;

const root = $('#ui'); const el = {}; const luister = {}; let nu = null, terugNaar = 'titel', timers = [];
const emit = (e, d) => { for (const f of (luister[e] || []).slice()) try { f(d); } catch (x) { console.error(x); } };
const later = (f, ms) => { const t = setTimeout(f, ms); timers.push(t); return t; };
const her = (n, c) => { n.classList.remove(c); void n.offsetWidth; n.classList.add(c); };
const knop = (doe, inh, cls = '', extra = '') => `<button type="button" class="knop ${cls}" data-doe="${doe}" ${extra}>${inh}</button>`;
const hoedknop = (doe, t, cls = '') => `<button type="button" class="hk ${cls}" data-doe="${doe}">${A.hoed()}<span class="k">${t}</span></button>`;
const stof = () => `<div class="stof t" aria-label="Cash">${ic('ster')}<b class="mt">0</b></div>`;
const blad = `${A.bladeren('onder')}${A.bladeren('onder').replace('blad onder', 'blad onder sp')}`;

// ================= deeltjes (sterren, confetti) op een eigen canvasje =================
const fx = { p: [], cv: null, g: null, raf: 0, t: 0 };
const STER = (() => { const p = new Path2D(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.52 : 1; p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); return p; })();
function fxLoop(t) {
  const dt = Math.min(0.04, (t - fx.t) / 1000 || 0.016); fx.t = t; const g = fx.g, r = fx.dpr; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, fx.w, fx.h);
  for (let i = fx.p.length - 1; i >= 0; i--) {
    const q = fx.p[i]; q.w -= dt; if (q.w > 0) continue; q.l += dt; const k = q.l / q.d;
    if (k >= 1) { fx.p.splice(i, 1); q.af && q.af(); continue; }
    if (q.naar) { const e = k * k, u = 1 - e; q.x = q.x0 * u + q.naar.x * e + Math.sin(k * Math.PI) * q.vx; q.y = q.y0 * u + q.naar.y * e + Math.sin(k * Math.PI) * q.vy; } else { q.vy += q.gr * dt; q.vx *= 1 - 1.2 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
    q.a += q.va * dt; const s = q.s * (q.naar ? 1 : Math.min(1, (1 - k) * 3));
    g.save(); g.translate(q.x, q.y); g.rotate(q.a); g.fillStyle = q.c;
    if (q.ster) { g.scale(s * 1.25, s * 1.25 * (0.35 + 0.65 * Math.abs(Math.cos(q.l * 7 + q.x0 || 0)))); g.lineJoin = 'round'; g.lineWidth = 0.34; g.strokeStyle = A.INK; g.strokeRect(-1, -0.56, 2, 1.12); g.fillStyle = '#5fcf83'; g.fillRect(-1, -0.56, 2, 1.12); g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(0, 0, 0.3, 0, 7); g.fill(); g.fillStyle = '#ffd23a'; g.fillRect(0.5, -0.56, 0.24, 1.12); } else { g.scale(1, Math.cos(q.l * 9 + q.a)); g.fillRect(-s * 0.6, -s * 0.4, s * 1.2, s * 0.8); }
    g.restore();
  }
  if (fx.p.length) fx.raf = requestAnimationFrame(fxLoop); else { fx.raf = 0; g.clearRect(0, 0, fx.w, fx.h); }
}
function fxAan() { if (fx.raf) return; const w = root.clientWidth, h = root.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (w !== fx.w || h !== fx.h) { fx.w = w; fx.h = h; fx.dpr = r; fx.cv.width = w * r; fx.cv.height = h * r; } fx.t = performance.now(); fx.raf = requestAnimationFrame(fxLoop); }
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
const mid = (n) => { const r = n.getBoundingClientRect(), o = root.getBoundingClientRect(); return { x: r.left + r.width / 2 - o.left, y: r.top + r.height / 2 - o.top }; };
const KLEUR = ['#ffd84a', '#ff6ad5', '#3ff0d0', '#ff4d5e', '#a05cff', '#6dff9a'];
function barst(x, y, n = 18, o = {}) { if (rust) n = Math.ceil(n / 4); const u = rem(); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (10 + Math.random() * 22) * u * (o.v || 1); fx.p.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 8 * u, gr: 48 * u, a: Math.random() * 6, va: Math.random() * 12 - 6, s: u * (0.4 + Math.random() * 0.5), l: 0, d: 0.7 + Math.random() * 0.5, w: 0, c: KLEUR[(Math.random() * 6) | 0], ster: o.ster ?? i % 2 === 0 }); } fxAan(); }
function confetti(n = 70) { if (rust) return; const u = rem(), W = root.clientWidth; for (let i = 0; i < n; i++) fx.p.push({ x: Math.random() * W, y: -u, vx: (Math.random() - 0.5) * 8 * u, vy: Math.random() * 6 * u, gr: 11 * u, a: Math.random() * 6, va: Math.random() * 8 - 4, s: u * (0.5 + Math.random() * 0.45), l: 0, d: 2 + Math.random(), w: Math.random() * 0.9, c: KLEUR[i % 6], ster: i % 4 === 0 }); fxAan(); }
function vliegSter(van, naar, n, perStuk) { const u = rem(), a = mid(van), b = mid(naar); for (let i = 0; i < n; i++) fx.p.push({ x: a.x, y: a.y, x0: a.x + (Math.random() - 0.5) * 2 * u, y0: a.y + (Math.random() - 0.5) * u, naar: b, vx: (Math.random() - 0.5) * 7 * u, vy: (Math.random() - 0.5) * 7 * u, a: 0, va: 8, s: u * 0.75, l: 0, d: 0.5, w: i * 0.05, c: '#ffd84a', ster: true, af: () => perStuk && perStuk(i) }); fxAan(); }

// telt een getal op in beeld
function tel(n, van, tot, ms, fmt = nl, per) { return new Promise((ok) => { if (!n || van === tot || ms <= 0) { if (n) n.textContent = fmt(tot); per && per(1); ok(); return; } const t0 = performance.now(), mijn = {}; n._tel = mijn; let v = null; (function f(t) { if (n._tel !== mijn) return ok(); const k = clamp((t - t0) / ms), e = 1 - Math.pow(1 - k, 2.4), w = Math.round(van + (tot - van) * e); if (w !== v) { v = w; n.textContent = fmt(w); if (!n._stil) sfx.play('tel', { p: e }); } per && per(e); if (k < 1) requestAnimationFrame(f); else ok(); })(t0); }); }
function munten(anim) { for (const m of $$('.scherm.aan .mt:not(.eigen)')) { const van = +m.dataset.v || 0, tot = meta.state.munten; m.dataset.v = tot; if (anim && van !== tot) { m._stil = true; tel(m, van, tot, 450); her(m.parentNode, 'hop'); } else m.textContent = nl(tot); } }

// ================= opbouw per scherm (pas bij eerste gebruik) =================
const bouw = {
  titel: () => `${blad}${A.logo()}
    <div class="rb" style="align-items:center">${stof()}${vol.kan ? knop('vol', ic('groot'), 'rond', 'aria-label="Full screen"') : ''}${knop('instellingen', ic('tand'), 'rond', 'aria-label="Settings"')}</div>
    <div class="lo">${knop('naar:winkel', `${ic('winkel')}Shop`, 'tegel hout')}${knop('naar:poppetjes', `${ic('poppetjes')}Heroes`, 'tegel hout')}${knop('naar:opdrachten', `${ic('lijst')}Goals`, 'tegel hout')}${knop('naar:ei', `${ic('ei')}<span class="eit">Egg</span>`, 'tegel hout')}</div>
    <div class="rec k"></div><div class="ro">${hoedknop('play', 'Play', 'adem')}</div>`,
  start: () => `<div class="lb">${knop('home', ic('huis'), 'rond', 'aria-label="Back to title"')}</div>
    <div class="portier"><div class="k nm"></div><div class="balk"><u></u><i></i></div></div>
    <div class="vinger"><svg class="spoor" viewBox="0 0 128 64"><path d="M118 10 Q60 14 12 46" fill="none" stroke="#1d1240" stroke-width="11" stroke-linecap="round"/><path d="M118 10 Q60 14 12 46" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg><div class="hnd">${A.hand()}</div></div>
    <div class="tip k"></div><div class="ro kaarten"></div>`,
  hud: () => `<div class="flits"></div><div class="gevaar"></div>
    <div class="dash"><div class="dash-vakken"></div><div class="dash-knop"><div class="uit">${A.icoon('bliksem')}</div><div class="in">${A.icoon('bliksem')}</div></div></div>
    <div class="mini"><div class="mr"><span class="ic">${A.icoon('ster')}</span><b class="t mt eigen">0</b></div></div>
    <div class="snel"><b class="t sp k">0</b><small class="k">km/h</small><div class="sb"><i></i><u hidden></u></div><div class="nodig k" hidden></div></div>
    <div class="rb">${knop('pause', ic('pauze'), 'rond', 'aria-label="Pause"')}</div>
    <div class="combo"><b class="x k"></b></div><div class="kreet k"></div>
    <div class="weg"><b class="t vast">0 m</b><div class="lijn"><q class="spo" hidden></q><i></i><em class="gas" hidden><svg viewBox="0 0 40 30" aria-hidden="true"><path d="M9 25C3 25 2 17 8 16 7 9 15 6 19 10 22 4 32 6 31 13 38 13 38 24 31 25Z" fill="#b9e85a" stroke="#1d1240" stroke-width="3.4" stroke-linejoin="round"/><path d="M13 14Q16 11 19 13M24 11Q27 10 28 13" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg><b class="t"></b></em><s class="rm" hidden></s><s class="vl" hidden></s><u></u></div><span class="ic wal">${A.icoon('knoest')}</span></div>
    <div class="tikhint" hidden>${`<span class="ic">${A.hand()}</span>`}<b class="k"></b></div>
    <div class="wand" hidden><div class="k">Giant Shroom</div><div class="balk"><i></i></div></div>`,
  uitslag: () => `${blad}<div class="held"></div><div class="bord hout"></div><div class="ukn"></div>`,
  winkel: () => `<div class="kop">${knop('terug', ic('terug'), 'rond', 'aria-label="Back"')}<div class="tabs">${B.GROEPEN.map(([g, n]) => knop('tab:' + g, n, 'turq')).join('')}</div>${stof()}${knop('play', 'Fly!', 'goud')}</div><div class="rek"></div><div class="straks"></div>`,
  poppetjes: () => `${blad}<div class="kop">${knop('terug', ic('terug'), 'rond', 'aria-label="Back"')}<h2>Who's flying?</h2>${knop('kast', `${ic('poppetjes')}Wardrobe`, 'turq')}${knop('play', 'Fly!', 'goud')}</div><div class="rij3"></div>`,
  kast: () => `<div class="kop">${knop('terug', ic('terug'), 'rond', 'aria-label="Back"')}<div class="tabs">${SLOTS.map(([g, n]) => knop('kasttab:' + g, n, 'turq')).join('')}</div>${knop('play', 'Fly!', 'goud')}</div><div class="kl"><div class="kheld hout"><button type="button" class="wis2" data-doe="kastheld" aria-label="Other hero"></button><img alt=""><div class="nm k"></div><div class="kk">${knop('kastwillekeurig', 'Mix it!', 'turq')}${knop('kastuit', 'Reset', '')}</div></div><div class="krek"></div></div><div class="kverf"></div>`,
  opdrachten: () => `${blad}<div class="kop">${knop('terug', ic('terug'), 'rond', 'aria-label="Back"')}<h2>Goals</h2>${stof()}${knop('play', 'Fly!', 'goud')}</div><div class="rij3"></div>`,
  ei: () => `${blad}<div class="kop">${knop('terug', ic('terug'), 'rond', 'aria-label="Back"')}<h2>Surprise Egg</h2>${stof()}</div><div class="eiplek" data-doe="ei" role="button" aria-label="Tap the egg"></div><div class="eitip k"></div><div class="eireeks"></div>`,
  pauze: () => '<div class="pp hout"></div>',
};
const VOL = ['kast', 'uitslag', 'winkel', 'ei', 'pauze', 'poppetjes', 'opdrachten'];
function maak(n) { if (el[n]) return el[n]; const s = document.createElement('section'); s.id = 's-' + n; s.className = 'scherm' + (VOL.includes(n) ? ' vol' : ''); s.innerHTML = bouw[n](); root.insertBefore(s, fx.cv); return el[n] = s; }

// ================= vullen =================
const vul = {
  titel(s) {
    const st = meta.state, k = meta.affordable().length, e = meta.eggs(); her(s, 'in');
    bol(s, 'naar:winkel', st.rondes && k ? '!' : ''); bol(s, 'naar:ei', e ? e : ''); bol(s, 'naar:poppetjes', meta.state.kastNieuw.length || ''); $('.rec', s).textContent = st.record ? `Record ${nl(st.record)} m` : '';
    sfx.music('menu');
  },
  start(s, d) {
    const st = meta.state, eerste = d.eerste ?? st.rondes === 0, p = d.portier || meta.portier();
    $('.vinger', s).hidden = !eerste; if (d.hand) { s.style.setProperty('--hx', d.hand.x * 100 + '%'); s.style.setProperty('--hy', d.hand.y * 100 + '%'); }
    $('.tip', s).textContent = eerste ? 'Drag Snuf back and let go!' : st.rondes < 5 ? 'Drag, then let go when the arrow is in the gold!' : '';
    ui.portier(p, true); kaarten(s); sfx.music('vlucht', 0);
  },
  hud(s) { H = {}; $('.combo', s).className = 'combo'; $('.combo', s).style.opacity = 0; $('.gevaar', s).className = 'gevaar'; ui.pop(null); ui.tik(null); ui.wand(null); },
  uitslag, winkel, poppetjes, opdrachten, ei: eiScherm, pauze, kast,
};
const bol = (s, doe, t) => { const b = $(`[data-doe="${doe}"]`, s); if (!b) return; $('.bol', b)?.remove(); if (t !== '') b.insertAdjacentHTML('beforeend', `<i class="bol">${t}</i>`); };
function kaarten(s) { const st = meta.state, h = Object.keys(KAART_INFO).filter((k) => st.kaarten[k] > 0); $('.kaarten', s).innerHTML = h.map((k) => knop('kaart:' + k, `${ic(k)}${KAART_INFO[k].naam.replace(' card', '')} ${st.gekozen[k] ? 'on' : '×' + st.kaarten[k]}`, 'kchip' + (st.gekozen[k] ? ' aan' : ''), `aria-pressed="${st.gekozen[k]}"`)).join(''); }

// ---------- uitslag ----------
const routeP = (m) => { const g = [0, ...B.GATES.map((x) => x.x), B.END_SIGN]; for (let i = 1; i < g.length; i++) if (m <= g[i]) return (i - 1 + (m - g[i - 1]) / (g[i] - g[i - 1])) / (g.length - 1); return 1; };
function uitslag(s, d) {
  $('.nieuwk', s)?.remove();
  if (!d.opdrachten) d = { afstand: 0, blubs: 0, combo: 0, munten: 0, voltreffer: 0, oudRecord: meta.state.record, record: meta.state.record, opdrachten: [], ontgrendeld: [], opdrachtMunten: 0, ...d };
  const kop = d.isRecord ? 'New record!' : d.eerste ? 'First flight!' : d.afstand > d.oudRecord * 0.85 ? 'Almost a record!' : ['Hard landing!', 'Strong flight!', 'Bite the dust!', 'What a crash!'][meta.state.rondes % 4];
  const X = d.extra || {}, bonusM = d.bonusMunten || 0, cel = (k, icn, c, t) => { const x = X[k] || { doel: 0, geld: 0 }; return `<div class="cf bn" data-k="${k}">${icn}<div><b class="${c}">0</b><small>${x.doel > 1 ? `${t} (${x.doel})` : t}</small></div>${x.geld ? `<div class="bon k">${ic('ster')}+${nl(x.geld)}</div>` : ''}</div>`; };
  $('.held', s).innerHTML = `<div class="stralen"></div>${Object.keys(meta.aan()).length ? `<img class="art" alt="" src="${heldPlaat(meta.state.figuur, meta.aan())}">` : held(d.isRecord || d.eerste ? 'juich' : d.afstand > d.oudRecord * 0.5 ? 'blij' : 'moe')}`;
  const kopIc = `<div class="me">${A.icoon('poppetjes')}</div>`, rP = routeP(d.oudRecord);
  $('.bord', s).innerHTML = `<div class="uk"><div class="k kopt">${kop}</div><b class="k af"><span class="a">0</span> m</b></div>
    <div class="route"><div class="lijn"></div><div class="af"></div>${B.GATES.map((g, i) => `<div class="ding" style="left:${routeP(g.x) * 100}%;${meta.poortHp(i) <= 0 ? 'opacity:.55' : ''}">${A.icoon('knoest')}</div>`).join('')}<div class="ding" style="left:100%">${A.ei(0)}</div>${d.oudRecord > 0 ? `<div class="vlag ${rP > 0.8 ? 'om' : ''}" style="left:${rP * 100}%"><b>${nl(d.oudRecord)}</b></div>` : ''}${kopIc}</div>
    <div class="cijfers">${cel('blubs', `<span class="ic">${A.zwam()}</span>`, 'b', 'splats')}${cel('combo', ic('laarzen'), 'c', 'combo')}${cel('voltreffer', ic('voltreffer'), 'v', 'direct hits')}<div class="cf st">${ic('ster')}<div><b class="m">0</b><small>cash</small></div></div></div>
    <div class="opd">${d.opdrachten.map((o) => `<div class="opdracht"><span>${o.tekst}</span><div class="balk" style="--p:${o.was / o.doel}"><i></i></div><div class="stempel">${ic('ster')}+${nl(o.prijs)}</div></div>`).join('')}</div>`;
  const n = meta.affordable().length, e = meta.state.eieren;
  $('.ukn', s).innerHTML = `<div class="links">${knop('home', ic('huis'), 'rond', 'aria-label="Back to title"')}${e > 0 ? knop('naar:ei', `${ic('ei')}Egg<i class="bol">${e}</i>`, 'turq') : ''}</div>${knop('naar:winkel', `${ic('winkel')}Shop${n ? '<i class="bol">!</i>' : ''}`, 'goud')}${hoedknop('play', 'Fly again')}`;
  sfx.music('winkel');
  // optellen: tikken op het bord slaat het over
  let snel = false; const D = (ms) => snel ? 0 : ms, wacht = (ms) => new Promise((r) => snel ? r() : later(r, ms)); const mijn = s._run = {}; const weg = () => s._run !== mijn;
  const route = $('.route', s), P = routeP(d.afstand), q = (c) => $(c, s);
  s._skip = () => { snel = true; for (const c of ['.uk .a', '.b', '.c', '.v', '.m']) { const n = q(c); if (n) n._tel = null; } eind(); }; let klaar = false;
  const eind = () => { if (klaar) return; klaar = true; s._skip = null; q('.uk .a').textContent = nl(d.afstand); q('.b').textContent = nl(d.blubs); q('.c').textContent = nl(d.combo); q('.v').textContent = nl(d.voltreffer || 0); q('.m').textContent = nl(d.munten + bonusM + d.opdrachtMunten); $$('.cf.bn', s).forEach((n) => $('.bon', n) && n.classList.add('raak')); route.style.setProperty('--p', P); opd(); if (d.isRecord) feest(); if (d.nieuw && d.nieuw.length) nieuwKaart(s, d.nieuw[0]); else if (d.nieuweKrachten) ui.toast(d.nieuweKrachten === 1 ? 'New upgrade in the shop!' : `${d.nieuweKrachten} new upgrades in the shop!`, 'winkel'); for (const c of d.ontgrendeld) ui.toast(`${B.CHARACTERS.find((x) => x.id === c).naam} joins the team!`, 'poppetjes'); };
  const opd = () => $$('.opdracht', s).forEach((k, i) => { const o = d.opdrachten[i]; $('.balk', k).style.setProperty('--p', o.stand / o.doel); if (o.klaar && !k.classList.contains('klaar')) { k.classList.add('klaar'); const m = mid(k); barst(m.x, m.y, 10); sfx.play('meter'); } });
  const feest = () => { if ($('.lint', s)) return; $('.held', s).insertAdjacentHTML('beforeend', '<div class="lint k">Record!</div>'); her($('.held .art', s), 'x'); sfx.play('record'); confetti(80); const m = mid($('.held', s)); barst(m.x, m.y, 30); };
  (async () => {
    await wacht(260); if (weg() || klaar) return;
    await tel(q('.uk .a'), 0, d.afstand, D(Math.min(800, 350 + d.afstand)), nl, (e) => route.style.setProperty('--p', routeP(d.afstand * e))); if (weg() || klaar) return;
    if (d.isRecord) feest();
    await Promise.all([tel(q('.b'), 0, d.blubs, D(420)), tel(q('.c'), 0, d.combo, D(420)), tel(q('.v'), 0, d.voltreffer || 0, D(300))]); if (weg() || klaar) return;
    await tel(q('.m'), 0, d.munten, D(400)); if (weg() || klaar) return;
    { let som = d.munten; for (const n of $$('.cf.bn', s)) { const x = X[n.dataset.k]; if (!x || !x.geld) continue; n.classList.add('raak'); const m = mid(n); barst(m.x, m.y, 12); sfx.play('meter'); vliegSter(n, q('.cf.st .ic'), 4, (i) => sfx.play('ster', { p: i / 4 })); await wacht(240); if (weg() || klaar) return; await tel(q('.m'), som, som + x.geld, D(260)); if (weg() || klaar) return; som += x.geld; } }
    opd(); if (d.opdrachtMunten) { await wacht(250); if (weg() || klaar) return; const doel = q('.cf.st .ic'); $$('.opdracht.klaar', s).forEach((k) => vliegSter(k, doel, 5, (i) => sfx.play('ster', { p: i / 5 }))); await wacht(320); if (weg() || klaar) return; await tel(q('.m'), d.munten + bonusM, d.munten + bonusM + d.opdrachtMunten, D(350)); if (weg() || klaar) return; }
    eind();
  })();
}

// een nieuw figuur ligt in de winkel: grote kaart over de uitslag
function nieuwKaart(s, id) {
  $('.nieuwk', s)?.remove(); const h = B.HELPERS.find((x) => x.id === id), n = document.createElement('div'); n.className = 'nieuwk';
  n.innerHTML = `<div class="kp hout"><div class="kf"><div class="stralen"></div>${upIc(id)}<b class="k">${h.naam}</b></div><div class="nt"><h2>New helper!</h2><p>${h.kort}</p><div class="twee">${knop('nieuwweg', 'Later', 'turq')}${knop('naarhulp', `${ic('winkel')}View`, 'goud')}</div></div></div>`;
  s.append(n); sfx.play('ei_open'); confetti(50);
}

// ---------- winkel ----------
const OUDE_TAB = { krachten: 'lancering', knal: 'lancering', vlucht: 'stuiter', geluk: 'hulpjes' };
let tab = 'lancering'; const isH = (u) => !!u.prijzen, maxVan = (u) => isH(u) ? B.HELPER_MAX : u.max, defVan = (id) => B.HELPERS.find((x) => x.id === id) || B.UPGRADES.find((x) => x.id === id);
const lijstVan = (t) => [...B.UPGRADES.filter((u) => u.groep === t), ...(t === 'hulpjes' ? B.HELPERS : [])], tabVan = (u) => isH(u) ? 'hulpjes' : u.groep;
// beste koop: eerst je eerste figuur, dan een nieuw figuur, dan de kracht die voor zijn prijs het meest doet
const KERN = { steel: 1.6, laarzen: 1.6, sjaal: 1.4, neus: 1.5, smulzak: 1.5, stuit: 1.2, wortel: 1.2, tand1: 1.4, tand2: 1.4, tand3: 1.4, tand4: 1.4, tand5: 1.4 };
function besteKoop() {
  if (!(meta.state.hulp.raketslak > 0) && meta.canBuy('raketslak')) return 'raketslak'; const k = meta.affordable(), n = k.filter((id) => meta.isHelper(id) && !meta.level(id)); if (n.length) return n[0];
  return k.map((id) => [id, (KERN[id] || (meta.isHelper(id) ? 0.9 : 1)) / meta.price(id)]).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
const eisX = (u) => u.na ? B.GATES[u.na - 1].x : u.op || 0;
const vrijVan = (t) => lijstVan(t).filter((u) => !meta.dicht(u.id)), slotVan = (t) => lijstVan(t).filter((u) => meta.dicht(u.id)).sort((a, b) => eisX(a) - eisX(b));
const eis = (u) => u.na ? `Break through Giant Shroom ${u.na}` : `Fly ${nl(u.op)} m`;
function kaartInh(u, beste) {
  const l = meta.level(u.id), max = maxVan(u), p = meta.price(u.id), vol = meta.fullPrice(u.id), kan = meta.canBuy(u.id), h = isH(u);
  const cls = `kaart hout${h ? ' fig' : ''}${p === null ? ' max' : kan ? ' kan' : ''}${h && !l ? ' dicht' : ''}`;
  const prijs = p === null ? '<div class="prijs"><span>Max!</span></div>' : `<div class="prijs" style="--p:${clamp(meta.state.munten / p)}">${ic('ster')}<span>${nl(p)}</span></div>`;
  return [cls, `${upIc(u.id)}<div class="nm k">${u.naam}</div><div class="kt">${u.kort}</div><div class="vt"><div class="pips${max > 9 ? " veel" : ""}" aria-label="Level ${l} of ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < l ? 'aan' : ''}"></i>`).join('')}</div>${prijs}</div>${p !== null && p < vol ? `<div class="korting">${A.icoon('korting')}</div>` : ''}${beste && kan ? '<div class="beste t">Best buy</div>' : ''}`];
}
const stippen = (s) => $$('.tabs .knop', s).forEach((k) => { const n = k.dataset.doe.slice(4); k.classList.toggle('aan', n === tab); k.classList.toggle('kan', n !== tab && lijstVan(n).some((u) => meta.canBuy(u.id))); });
function winkel(s, d = {}) {
  const beste = besteKoop(), t = OUDE_TAB[d.tab] || d.tab;
  // open op de tab met de beste koop; kun je niets betalen, dan op die met de goedkoopste kracht
  if (t) tab = t; else { const u = beste ? defVan(beste) : [...B.UPGRADES, ...B.HELPERS].filter((q) => !meta.dicht(q.id) && meta.price(q.id) !== null).sort((a, b) => meta.price(a.id) - meta.price(b.id))[0]; if (u) tab = tabVan(u); }
  stippen(s);
  const rang = (u) => u.id === beste ? 0 : meta.canBuy(u.id) ? 1 : meta.price(u.id) !== null ? 2 : 3, prijs = (u) => meta.price(u.id) || 0;
  const vrij = vrijVan(tab).sort((a, b) => rang(a) - rang(b) || prijs(a) - prijs(b)), slot = slotVan(tab), hulp = tab === 'hulpjes', r = $('.rek', s), n = vrij.length;
  let rij = vrij, klein = [];
  if (hulp) { klein = vrij.filter((u) => !isH(u)); const f = vrij.filter(isH); rij = [...f.slice(0, 2), ...klein, ...f.slice(2)]; }      // eerst de twee figuren die het meest voor de hand liggen, dan de krachten, dan de rest
  const groot = !hulp && n < 4, soort = hulp ? 'hulp' : groot ? 'groot' : n > 8 ? 'breed' : n === 4 ? 'een' : n < 7 ? 'drie' : 'vier';
  r.className = 'rek ' + soort; r.style.setProperty('--n', n); r.style.setProperty('--w', n === 3 ? '11.4rem' : '13rem'); r.scrollLeft = 0;
  const eerst = beste === 'raketslak' && !(meta.state.hulp.raketslak > 0);
  r.innerHTML = rij.map((u) => { const [c, h] = kaartInh(u, u.id === beste); return `<button type="button" class="${c}${klein.length % 2 && u === klein[klein.length - 1] ? ' hoog' : ''}" data-doe="koop:${u.id}">${h}${eerst && u.id === 'raketslak' ? `<div class="wijs">${A.hand()}</div>` : ''}</button>`; }).join('') + (groot && slot.length ? `<div class="lijstje${n < 2 ? ' twee' : ''}"><div class="k">Coming up</div>${slot.slice(0, n < 2 ? 6 : 4).map((u) => `<div class="str">${upIc(u.id)}<div><b class="t">${u.naam}</b><span>${eis(u)}</span>${u.na ? '' : `<div class="balk" style="--p:${clamp(meta.state.record / u.op)}"><i></i></div>`}</div></div>`).join('')}</div>` : '');
  // wat nog dicht zit: één regel onderin
  const v = $('.straks', s), q = slot[0]; v.hidden = groot || !q;
  if (!v.hidden) v.innerHTML = `${ic('slot')}<span class="t">Next:</span>${upIc(q.id)}<b class="t">${q.naam}</b><span class="eis">${eis(q)}</span>${q.na ? '' : `<div class="balk" style="--p:${clamp(meta.state.record / q.op)}"><i></i></div>`}${slot.length > 1 ? `<span class="nog">${slot.length - 1} more locked</span>` : ''}`;
  sfx.music('winkel');
}
function koop(id, k) {
  const s = el.winkel, u = defVan(id), hulp = isH(u);
  if (meta.dicht(id)) { sfx.play('niet'); her(k, 'nee'); ui.toast(eis(u), 'knoest'); return; }
  if (!meta.buy(id)) { sfx.play('niet'); her(k, 'nee'); const p = meta.price(id); if (p !== null) ui.toast(`You need ${nl(p - meta.state.munten)} more cash`, 'ster'); return; }
  const l = meta.level(id), max = maxVan(u), beste = besteKoop();
  vliegSter($('.stof .ic', s), $('.ic', k), 6); sfx.play('koop', { p: l / max }); munten(true);
  // kaarten blijven liggen waar ze lagen, zodat je kunt doortikken; pas bij wisselen van tab wordt opnieuw gesorteerd
  for (const c of $$('.kaart', s)) { const cid = c.dataset.doe.slice(5), hoog = c.classList.contains('hoog'), [cls, h] = kaartInh(defVan(cid), cid === beste); c.className = cls + (hoog ? ' hoog' : ''); c.innerHTML = h; }
  stippen(s); her(k, 'gekocht'); const p = $$('.pips i', k)[l - 1]; p && p.classList.add('nieuw'); later(() => { if (k.isConnected) { const m = mid($('.ic', k)); barst(m.x, m.y, l >= max ? 40 : 16, { v: 0.8 }); } if (hulp && l === 1) { sfx.play('hulp'); ui.toast(`${u.naam} flies with you now!`, id); } }, 380);
  emit('upgrade', { id, niveau: l });
}

// ---------- poppetjes, opdrachten ----------
function poppetjes(s) {
  $('.rij3', s).innerHTML = meta.characters().map((c) => `<button type="button" class="poppet hout${c.gekozen ? ' gk' : ''}${c.vrij ? '' : ' dicht' + (c.later ? '' : ' doel')}" data-doe="kies:${c.id}"><div class="pl">${c.id === 'kwak' ? A.kwak() : `<img class="art" alt="" src="${heldPlaat(c.id, meta.aan(c.id))}">`}</div><div><div class="nm k">${c.naam}</div><div class="kt">${c.kracht}</div>${c.gekozen ? '<span class="lab k">Flying!</span>' : c.vrij ? '<span class="lab k">Pick me</span>' : c.later ? '<span class="lab k">Later</span>' : `<div class="kt">${c.mijlpaal.tekst}</div><div class="balk" style="--p:${c.stand / c.mijlpaal.waarde}"><i></i></div>`}</div>${c.vrij ? '' : `<div class="sl">${A.icoon('slot')}</div>`}</button>`).join('');
}
function opdrachten(s) {
  $('.rij3', s).innerHTML = meta.missions().map((m) => `<div class="brief"><div class="pin"></div>${opIc(m.id)}<div class="wat">${m.tekst}</div><div><div class="balk" style="--p:${m.stand / m.doel}"><i></i></div><div class="stand"><span>${nl(m.stand)}/${nl(m.doel)}</span><span>${ic('ster')}${nl(m.prijs)}</span></div></div></div>`).join('');
}

// ---------- kledingkast ----------
let kSlot = 'hoed', kHeld = '', kastVan = 'poppetjes';
const vrijeHelden = () => meta.characters().filter((c) => c.vrij).map((c) => c.id), naamVan = (id) => meta.characters().find((c) => c.id === id).naam;
function kast(s, d = {}) {
  if (d.slot) kSlot = d.slot; if (!vrijeHelden().includes(kHeld) || d.begin) kHeld = meta.state.figuur; const aan = meta.aan(kHeld), nu_ = aan[kSlot], nieuw = meta.state.kastNieuw;
  $$('.tabs .knop', s).forEach((k) => { const n = k.dataset.doe.slice(8); k.classList.toggle('aan', n === kSlot); k.classList.toggle('kan', nieuw.some((id) => stuk(id).slot === n)); });
  $('.kheld img', s).src = heldPlaat(kHeld, aan); $('.kheld .nm', s).textContent = naamVan(kHeld); $('.wis2', s).hidden = vrijeHelden().length < 2; $('.wis2', s).innerHTML = ic('poppetjes');
  const l = KLEDING.filter((k) => k.slot === kSlot), rek = $('.krek', s), y = d.hou ? rek.scrollTop : 0;
  rek.innerHTML = `<button type="button" class="kst r0${nu_ ? '' : ' aan'}" data-doe="kastaan:"><img alt="" src="${stukPlaat(null, kSlot, kHeld)}"><b>${naamVan(kHeld)}'s own</b></button>` + l.map((k) => { const heb = meta.heeft(k.id), a = nu_ && nu_.id === k.id; return `<button type="button" class="kst r${k.rang}${a ? ' aan' : ''}${heb ? '' : ' dicht'}" data-doe="kastaan:${k.id}"><img alt="" src="${stukPlaat(k.id, kSlot, 'snuf', a ? nu_.verf : null)}"><b>${k.naam}</b><i>${RANGEN[k.rang]}</i>${heb ? '' : ic('ei')}${nieuw.includes(k.id) ? '<u>New!</u>' : ''}</button>`; }).join(''); rek.scrollTop = y;
  const k = nu_ && stuk(nu_.id), v = $('.kverf', s), tel_ = l.filter((q) => meta.heeft(q.id)).length; v.innerHTML = k && k.verf ? `<span class="k">Color</span>${VERF.map((c) => `<button type="button" class="vf${(nu_.verf || k.k[0]) === c ? ' aan' : ''}" style="--c:${c}" data-doe="kastverf:${c}" aria-label="Color ${c}"></button>`).join('')}` : `<span class="k">${tel_} of ${l.length} found. ${tel_ < l.length ? 'Crack eggs to find more!' : 'You have them all!'}</span>`;
}
const kastNa = (s, groot) => { kast(s, { hou: true }); const h = $('.kheld img', s); her(h, 'hup'); emit('kleren', { id: kHeld }); if (groot) { const m = mid(h); barst(m.x, m.y, groot); } };

// ---------- ei ----------
const wachtT = (ms) => { const m = Math.ceil(ms / 60000), u = Math.floor(m / 60); return u ? `${u} h ${m % 60} min` : `${m} min`; };
let barsten = 0, eiKlok = 0;
/** stippenrij: na elke tien eieren zeker een Supreme */
function eiReeks(s) { const e = $('.eireeks', s), o = meta.supremeOver(), n = EI_REEKS - o; e.innerHTML = `<span class="k">${o === 1 ? 'Supreme next!' : `Supreme in ${o}`}</span><div>${Array.from({ length: EI_REEKS }, (_, i) => `<i class="${i < n ? 'aan' : ''}${i === EI_REEKS - 1 ? ' laatst' : ''}"></i>`).join('')}</div>`; }
function eiScherm(s) {
  $('.buit', s)?.remove(); $('.eidoek', s)?.remove(); $$('.rangroep', s).forEach((n) => n.remove()); s.classList.remove('supreme', 'donker', 'schok'); eiBuit = null; if (eiL) eiL.wis(); eiReeks(s); barsten = 0; clearInterval(eiKlok); const n = meta.eggs() + (eiIn ? 1 : 0), p = $('.eiplek', s); p.hidden = false; p.className = 'eiplek ' + (n ? 'wieg' : 'leeg') + (n && meta.supremeOver() === 1 ? ' top' : ''); p.innerHTML = `${n ? '<div class="stralen"></div>' : ''}<div class="e">${A.ei(0)}</div>`;
  const zet = () => { if (nu !== 'ei') return clearInterval(eiKlok); if (!n && meta.eggWait() === 0) return eiScherm(s); $('.eitip', s).textContent = n ? (meta.supremeOver() === 1 ? 'Supreme egg! Crack it!' : 'Tap, tap, tap!') : `New free egg in ${wachtT(meta.eggWait())}`; }; later(zet, 0); if (!n) eiKlok = setInterval(zet, 5000);
}
async function eiTik(s) {
  const p = $('.eiplek', s); if (barsten < 0) return; if (!eiIn && !meta.eggs()) { sfx.play('niet'); return; }
  // bij de eerste tik ligt de inhoud al vast (en is hij van jou): zo verraadt het licht door de barsten stap voor stap hoe zeldzaam het wordt
  if (!eiIn) { barsten = -1; const r = await offer(meta.state.eieren > 0 ? 'ei' : 'gratisEi'); barsten = 0; if (!r.ok || nu !== 'ei') return; const b = meta.openEgg(); if (!b) { eiScherm(s); return; } eiIn = { b, top: Math.max(...b.map((q) => q.rang)) }; munten(); }
  const L = eiL || (eiL = eiLicht(s)), top = eiIn.top, m = mid(p);
  barsten++; if (barsten < 5) { const r = Math.min(top, barsten); eiBreuk(p, barsten, r); her(p, 'tik'); sfx.play('ei_tik', { p: barsten / 4 }); sfx.play('glim', { r, n: barsten }); L.barst(r, barsten, m.x, m.y - 0.4 * rem()); if (barsten === 4) $('.eitip', s).textContent = ['One more!', 'Something nice…', 'Ooh! Something special!', 'WOW! It glows gold!', 'NO WAY!!!'][top]; return; }
  barsten = -1; const buit = eiIn.b; eiIn = null; p.classList.remove('licht');
  sfx.play('ei_open'); later(() => sfx.play('schat', { r: top }), 180); L.open(top, m.x, m.y); if (top > 1) her(s, 'schok'); p.className = 'eiplek'; p.innerHTML = `<div class="e hb">${A.eiHelft(true)}</div><div class="e ho">${A.eiHelft(false)}</div>`; barst(m.x, m.y, 30, { v: 1.3 }); $('.eitip', s).textContent = '';
  later(() => {
    p.hidden = true; const d = document.createElement('div'); d.className = 'buit'; d.innerHTML = buit.map((b, i) => `<button type="button" class="bk r${b.rang}" style="--i:${i}" data-doe="eikaart:${i}" aria-label="Flip this card"><div class="gloed"></div><div class="rug">${A.ei(0)}</div><div class="voor"><div class="rang k">${RANGEN[b.rang]}</div>${b.kleding ? `<img class="art" alt="" src="${stukPlaat(b.kleding, stuk(b.kleding).slot)}">` : b.gratis ? upIc(b.soort) : A.icoon(b.soort)}<div class="gr k">${b.soort === 'sterrenstof' ? '+' + nl(b.aantal) : b.kleding ? 'New!' : b.gratis ? 'Free!' : b.aantal > 1 ? '×' + b.aantal : ''}</div><div class="nm">${b.naam}</div><div class="kt">${b.tekst}</div></div></button>`).join(''); s.insertBefore(d, $('.eitip', s));
    const doek = document.createElement('div'); doek.className = 'eidoek'; s.insertBefore(doek, d); eiBuit = { b: buit, om: new Set() }; $('.eitip', s).textContent = 'Tap a card to flip it!'; eiReeks(s);
  }, [520, 620, 850, 1150, 1600][top]); emit('openEgg', { buit });
}

let eiBuit = null, eiIn = null, eiL = null;      // eiIn: al geopend, maar nog niet helemaal gebarsten
const eiBreuk = (p, n, r) => { p.classList.remove('wieg'); p.classList.add('licht'); p.style.setProperty('--r', ['#fff3d0', '#4fa8ff', '#b34dff', '#ffc02e', '#ff5fc0'][r]); $('.e', p).innerHTML = A.ei(n); };
/** een kaart omdraaien: hoe zeldzamer, hoe groter het feest */
function eiKaart(s, i) {
  const B_ = eiBuit, k = $$('.bk', s)[i]; if (!B_ || !k || B_.om.has(i) || B_.bezig) return; B_.om.add(i); const b = B_.b[i], r = b.rang, wacht_ = [0, 0, 350, 650, 1100][r];
  if (r > 1) { B_.bezig = true; k.classList.add('span'); if (r > 2) s.classList.add('donker'); sfx.play('ei_tik', { p: 1 }); if (r > 2) sfx.riser(wacht_ / 1000); }      // even spanning voor hij omgaat
  later(() => {
    k.classList.remove('span'); k.classList.add('om'); const q = mid(k), S = (n, t, o) => later(() => { const m = mid(k); barst(m.x + (Math.random() - 0.5) * 9 * rem(), m.y + (Math.random() - 0.5) * 9 * rem(), n, o); }, t);
    sfx.play('kaart', { p: r / 4 }); if (r) sfx.play('schat', { r, kort: 1 }); if (eiL) eiL.kaart(r, q.x, q.y); barst(q.x, q.y, [6, 10, 14, 18, 24][r], { v: 0.8 + r * 0.18 });
    if (r > 0) her(k, 'plof'); if (r === 2) S(14, 200, {});
    if (r === 3) { sfx.play('voltreffer', { vol: 0.5 }); her(s, 'schok'); S(20, 180, {}); S(20, 380, {}); }
    if (r === 4) { her(s, 'schok'); s.classList.add('supreme'); for (let n = 0; n < 6; n++) S(20, 160 + n * 210, { v: 1.2 }); }
    if (r > 1) { const w = document.createElement('div'); w.className = `rangroep k r${r}`; w.textContent = RANGEN[r] + '!'; s.append(w); later(() => w.remove(), r === 4 ? 2100 : 1300); }
    if (b.soort === 'sterrenstof') vliegSter(k, $('.stof .ic', s), 6 + r * 4, () => {});
    later(() => { B_.klaar = (B_.klaar || 0) + 1; if (r > 1) { B_.bezig = false; s.classList.remove('donker'); } if (B_.klaar < 3) { $('.eitip', s).textContent = B_.om.size > 2 ? '' : B_.om.size === 2 ? 'One more!' : 'Tap the next one!'; return; }
      munten(true); $('.eitip', s).innerHTML = knop(meta.eggs() ? 'eiweer' : 'terug', meta.eggs() ? `Another egg (${meta.eggs()})` : 'Nice!', 'goud') + (B_.b.some((q) => q.kleding) ? knop('kast', 'Wear it!', 'turq') : ''); }, [450, 450, 700, 1100, 1900][r]);
  }, wacht_);
}

// ---------- pauze / instellingen ----------
let inst = false, proefT = 0;
// even voorluisteren: de gekozen vluchtmuziek op vol vermogen, daarna terug naar het menu
function proef() { clearTimeout(proefT); sfx.music('vlucht', 0.9); proefT = setTimeout(() => sfx.music('menu'), 14000); }
function proefStop() { if (proefT) { clearTimeout(proefT); proefT = 0; if (inst) sfx.music('menu'); } }
function pauze(s, d = {}) {
  if (d.instellingen !== undefined || !d.zelfde) inst = !!d.instellingen; const g = meta.state.geluid, sch = (k, i, t) => knop('zet:' + k, `${ic(i)}${t}<span class="st_">${g[k] ? 'on' : 'off'}</span>`, 'scha' + (g[k] ? '' : ' uit'), `aria-pressed="${g[k]}"`);
  $('.pp', s).innerHTML = d.wis ? `<h2>Erase everything?</h2><p class="vraag">Your cash, upgrades, eggs and record will be gone. This can't be undone.</p><div class="twee">${knop('wisnee', 'No, keep it', 'turq')}${knop('wisja', 'Yes, erase', 'rood')}</div>`
    : `<h2>${inst ? 'Settings' : 'Pause'}</h2><div class="twee">${sch('effect', g.effect ? 'geluid' : 'stil', 'Sound')}${sch('muziek', 'noot', 'Music')}</div>${inst ? `<div class="twee">${knop('stijl', `Style <span class="st_">${keuze.stijl} ${STIJLNAAM[keuze.stijl]}</span>`, 'scha')}${knop('lied', `Track <span class="st_">${keuze.lied} ${LIEDNAAM[keuze.lied].replace('&', '&amp;')}</span>`, 'scha')}</div>${knop('terug', 'Done', 'goud')}<div class="onder2"><button type="button" class="wis" data-doe="verhaal">Watch the story</button><button type="button" class="wis" data-doe="admin">Admin tool</button><button type="button" class="wis" data-doe="wis">Erase everything and start over</button></div>` : `${knop('resume', `${ic('speel')}Resume`, 'goud')}<div class="twee">${knop('home', `${ic('huis')}Quit`)}${knop('restart', 'Restart', 'turq')}</div>${ui.admin ? '<button type="button" class="wis" data-doe="admin">Admin tool</button>' : ''}`}`;
}

// ================= HUD per frame =================
// Regels: geen layout per frame. Balken = transform, flitsen = opacity via WAAPI (geen class-herstart, dus geen gedwongen reflow),
// tekst hooguit 12x per seconde en in vakken met vaste maat (contain: strict).
let H = {};
const KREET = [[25, 'Smashing!', 'super'], [50, 'Unstoppable!', 'super'], [100, 'Legend!', 'super']];
const speelAf = (n, kf, ms, easing = 'cubic-bezier(.2,.9,.3,1)') => { if (n && n.animate) n.animate(kf, { duration: ms, easing }); };
const HOP = [{ transform: 'scale(1)' }, { transform: 'scale(1.28)', offset: 0.3 }, { transform: 'scale(1)' }];
const sx = (n, k) => { n.style.transform = `scaleX(${k})`; };
function vakken(h, mx) {
  const pip = meta.state.figuur === 'pip';
  h.vk.innerHTML = Array.from({ length: mx }, () => '<div class="vak"><i></i><u></u></div>').join('') + (pip ? `<div class="vak sprong"><i></i><u></u><span class="ic">${A.icoon('laarzen')}</span></div>` : '');
  H.vk = $$('.vak', h.vk).map((v) => ({ v, i: v.children[0], u: v.children[1], k: -1 })); H.sp = pip ? H.vk.pop() : null; H.d = -1; H.me = -1;
}
function vakZet(q, k, laadt) { if (q.k === k) return; q.k = k; q.i.style.transform = `scaleY(${k})`; const vol = k === 1; if (vol !== q.vol) { q.vol = vol; q.v.classList.toggle('vol', vol); } }
// op de weg onderin: een rood pijltje bij je record en een cadeautje bij het volgende figuur
function merk(s, van, tot) { const z = (n, x) => { const f = (x - van) / (tot - van), e = $(n, s); e.hidden = !(x > 0 && f > 0.02 && f < 0.98); e.className = n.slice(1); e.style.left = f * 100 + '%'; }, v = meta.volgende(); z('.rm', meta.state.record); z('.vl', v ? v.op : 0); }
function hud(o) {
  const s = el.hud || maak('hud'); if (!H.s) H.s = { gv: $('.gevaar', s), sp: $('.sp', s), dash: $('.dash', s), kn: $('.dash-knop .in', s), knop: $('.dash-knop', s), vk: $('.dash-vakken', s), m: $('.weg .vast', s), naar: $('.weg', s), nb: $('.weg i', s), pt: $('.weg u', s), st: $('.mini .ic', s), mt: $('.mini .mt', s), cb: $('.combo', s), x: $('.combo .x', s) };
  const h = H.s, nuT = performance.now(), p = Math.round((o.speed || 0) / 2);
  const v0 = Math.max(0, o.speed || 0), gv = o.gevaar ?? v0 < Math.max(9, 0.15 * (o.max || 0)) * (H.gv ? 1.2 : 1); if (gv !== H.gv) h.gv.classList.toggle('aan', H.gv = gv);      // bijna stil: rode rand
  // dash-meter
  const mx = o.maxDuiken || 2; if (mx !== H.mx) { H.mx = mx; vakken(h, mx); }
  const d = Math.min(mx, Math.floor(o.duiken || 0)), me = d >= mx ? 0 : Math.round(clamp(o.meter || 0) * 40) / 40;
  if (d !== H.d || me !== H.me) {
    const oud = H.d; for (let i = 0; i < mx; i++) vakZet(H.vk[i], i < d ? 1 : i === d ? Math.min(0.97, me) : 0);
    if (d !== oud) {
      h.kn.style.opacity = d ? 1 : 0; h.dash.classList.toggle('leeg', !d);
      if (oud >= 0 && d < oud) { for (let i = d; i < oud; i++) { speelAf(H.vk[i].u, [{ opacity: 1, transform: 'scale(1,1)' }, { opacity: 0, transform: 'scale(2.6,1.15)' }], 170); } speelAf(h.knop, [{ transform: 'scale(1)' }, { transform: 'scale(.72) translateY(12%)', offset: 0.25 }, { transform: 'scale(1)' }], 150); }
      if (oud >= 0 && d > oud) { for (let i = oud; i < d; i++) { speelAf(H.vk[i].u, [{ opacity: 1 }, { opacity: 0 }], 240, 'linear'); speelAf(H.vk[i].v, [{ transform: 'skewY(-14deg) scale(1)' }, { transform: 'skewY(-14deg) scale(1.5,1.12)', offset: 0.3 }, { transform: 'skewY(-14deg) scale(1)' }], 200); } speelAf(h.knop, HOP, 200); }
    }
    H.d = d; H.me = me;
  }
  if (H.sp) { const v = Math.round(clamp(o.hop || 0) * 20) / 20, was = H.sp.k; if (v !== was) { vakZet(H.sp, v); if (v === 1 && was >= 0) speelAf(H.sp.u, [{ opacity: 1 }, { opacity: 0 }], 240, 'linear'); } }
  if (nu === 'hud' && (p !== H.ip || o.combo !== H.ic)) { H.ip = p; H.ic = o.combo; sfx.music('vlucht', 0.17 + 0.62 * clamp((v0 - 12) / 90) + Math.min(0.2, (o.combo || 0) / 120)); }
  // afstand, poort en sterrenstof
  if (nuT - (H.tT || 0) > 80 || nuT < H.tT) {
    H.tT = nuT; const a = Math.floor(o.afstand || 0), g = o.poortAfstand, m = Math.floor(o.munten || 0);
    if (a !== H.a) { H.a = a; h.m.textContent = nl(a) + ' m'; } const sp = Math.round(v0 * 3.6); if (sp !== H.sv) { H.sv = sp; h.sp.textContent = sp; const f = balk(sp), b = $('.snel .sb i', s); if (b) { b.style.transform = `scaleX(${f})`; } const kl = sp > 400 ? 'vol' : sp > 150 ? 'vlot' : ''; if (kl !== H.kl) { H.kl = kl; $('.snel', s).className = 'snel ' + kl; } }
    if (g > 0) { const doel = o.poortX || a + g; if (Math.abs(doel - (H.doel || 0)) > 5) { H.doel = doel; H.van = B.GATES.reduce((v, q) => q.x < doel - 5 ? Math.max(v, q.x) : v, 0); H.ris = false; merk(s, H.van, doel); } const k = Math.round(clamp((doel - g - H.van) / Math.max(1, doel - H.van)) * 200) / 200; { const q = o.muur === undefined ? 0 : Math.round(clamp((o.muur - H.van) / Math.max(1, doel - H.van)) * 200) / 200; if (q !== H.q) { H.q = q; const e = $('.spo', s); e.hidden = !q; e.style.transform = `scaleX(${q})`; const G = $('.gas', s); G.hidden = o.muur === undefined; G.style.left = q * 100 + '%'; }
      const m = o.muur === undefined ? null : Math.round((o.a0 - o.muur) / 10) * 10; if (m !== H.gm) { H.gm = m; const G = $('.gas', s); G.hidden = m === null; $('b', G).textContent = m > 0 ? nl(m) + ' m' : ''; G.classList.toggle('bij', m !== null && m < 60); } } if (k !== H.k) { H.k = k; sx(h.nb, k); h.pt.style.transform = `translateX(${k * 100}%)`; }
      const dicht = g < 120; if (dicht !== H.dicht) h.naar.classList.toggle('dicht', H.dicht = dicht); const over = g / Math.max(8, o.vaart || 0); if (nu === 'hud' && !H.ris && over < 2 && o.vaart > 12) { H.ris = true; sfx.riser(over); } }
    // vlak voor een Reuzenzwam: hoe hard je minstens moet gaan om erdoor te knallen
    const nd = g > 0 && g < 520 && o.nodig ? o.nodig : 0, ok = v0 * 3.6 >= nd; if (nd !== H.nd || (nd && ok !== H.ndOk)) { H.nd = nd; H.ndOk = ok; const e = $('.snel .nodig', s), u = $('.snel .sb u', s); e.hidden = u.hidden = !nd; if (nd) { e.textContent = 'Shroom: ' + nd + '+'; e.classList.toggle('goed', ok); u.style.left = balk(nd) * 100 + '%'; } }
    const nv = !(g > 0); if (nv !== H.nv) h.naar.classList.toggle('open', H.nv = nv);
    if (m !== H.mu) { h.mt.textContent = nl(m); if (m > H.mu && nuT - (H.mh || 0) > 180) { H.mh = nuT; speelAf(h.st, HOP, 180); } H.mu = m; }
  }
  const c = o.combo | 0;
  if (c !== H.c) { const op = c > (H.c || 0); H.c = c; const aan = c >= 5; if (aan !== H.ca) h.cb.style.opacity = (H.ca = aan) ? 1 : 0; if (aan) { h.x.textContent = '×' + c; const kl = c >= 25 ? 2 : c >= 10 ? 1 : 0; if (kl !== H.ck) { H.ck = kl; h.cb.classList.toggle('heet', kl === 1); h.cb.classList.toggle('gloei', kl === 2); } if (op) { speelAf(h.x, HOP, 160); for (const k of KREET) if (k[0] === c) ui.pop(k[1], k[2]); } } }
}

const stap = (i) => i === 'ring' ? '<svg class="art" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#1d1240" stroke-width="9"/><circle cx="50" cy="50" r="44" fill="none" stroke="#fff" stroke-width="4"/><circle cx="50" cy="50" r="25" fill="none" stroke="#1d1240" stroke-width="13"/><circle cx="50" cy="50" r="25" fill="none" stroke="#5dff7a" stroke-width="7"/><path d="M8 50h12M92 50H80M50 8v12M50 92V80" stroke="#1d1240" stroke-width="6" stroke-linecap="round"/></svg>'
  : i === 'tik' ? A.hand() : i === 'ster' ? A.icoon('ster') : `<svg class="art" viewBox="0 0 100 100"><path d="M50 6 88 48H66V92H34V48H12Z" ${i === 'duik' ? 'transform="rotate(180 50 50)"' : ''} fill="#ffd23a" stroke="#1d1240" stroke-width="8" stroke-linejoin="round"/></svg>`;

// ================= volledig scherm =================
// Eén knop op het titelscherm. Staat hij aan (standaard op een telefoon), dan gaat het spel bij SPELEN vanzelf schermvullend en blijft het liggend.
const alsApp = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches && !D.fullscreenElement;      // geïnstalleerd: vult het scherm al vanzelf
const vol = {
  kan: !alsApp && !!(D.fullscreenEnabled || D.webkitFullscreenEnabled), wil: matchMedia('(pointer:coarse)').matches, t: -9999,
  get aan() { return !!(D.fullscreenElement || D.webkitFullscreenElement); },
  async in(zeg) { if (vol.aan || !vol.kan) return; vol.t = performance.now(); try { const e = D.documentElement; await (e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen()); try { await screen.orientation.lock('landscape'); } catch (x) { /* niet elk toestel laat dat toe */ } } catch (x) { if (zeg) ui.toast('Full screen is not allowed here', 'groot'); } },
  uit() { vol.t = performance.now(); try { (D.exitFullscreen || D.webkitExitFullscreen).call(D); } catch (x) { /* al uit */ } },
  bewaar() { try { localStorage.setItem('knal_vol', vol.wil ? 1 : 0); } catch (x) { /* prive */ } },
};
try { const v = localStorage.getItem('knal_vol'); if (v !== null) vol.wil = v === '1'; } catch (x) { /* prive */ }
const volKnop = () => { for (const k of $$('[data-doe=vol]')) { k.innerHTML = ic(vol.aan ? 'klein' : 'groot'); k.setAttribute('aria-label', vol.aan ? 'Exit full screen' : 'Full screen'); } };
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) D.addEventListener(e, () => { vol.t = performance.now(); volKnop(); });

// ================= navigatie =================
const DOE = {
  play() { if (vol.wil) vol.in(); sfx.play('klik'); emit('play'); }, vol() { sfx.play('klik'); vol.wil = !vol.aan; vol.bewaar(); vol.aan ? vol.uit() : vol.in(true); }, home() { sfx.play('terug'); emit('home'); }, pause() { sfx.play('klik'); emit('pause'); if (nu === 'hud') ui.show('pauze'); }, resume() { sfx.play('klik'); hervat(); },
  nieuwweg(k) { sfx.play('klik'); k.closest('.nieuwk').remove(); }, naarhulp(k) { sfx.play('klik'); k.closest('.nieuwk').remove(); terugNaar = 'uitslag'; tab = 'hulpjes'; toon('winkel', { tab: 'hulpjes' }); },
  restart() { sfx.play('klik'); emit('restart'); }, verhaal() { proefStop(); sfx.play('klik'); emit('verhaal'); },
  instellingen() { sfx.play('klik'); terugNaar = 'titel'; toon('pauze', { instellingen: true }); }, naar(x) { sfx.play('klik'); terugNaar = nu === 'uitslag' || nu === 'titel' ? nu : terugNaar; toon(x); },
  terug() { proefStop(); sfx.play('terug'); if (nu === 'kast') { toon(kastVan === 'ei' ? 'ei' : 'poppetjes'); return; } toon(terugNaar, terugNaar === 'uitslag' ? { hou: true } : {}); }, tab(x) { sfx.play('klik'); winkel(el.winkel, { tab: x }); }, koop, kies(x, k) { const oud = meta.state.figuur; if (!meta.choose(x)) { sfx.play('niet'); her(k, 'nee'); return; } sfx.play('sprong'); poppetjes(el.poppetjes); const n = $(`[data-doe="kies:${x}"]`, el.poppetjes); her(n, 'hup'); if (oud !== x) { const m = mid($('.pl', n)); barst(m.x, m.y, 20); emit('character', { id: x }); } },
  kast() { sfx.play('klik'); kastVan = nu; const q = nu === 'ei' && eiBuit && [...eiBuit.b].reverse().find((b) => b.kleding); toon('kast', { begin: true, slot: q ? stuk(q.kleding).slot : '' }); }, kasttab(x) { sfx.play('klik'); kast(el.kast, { slot: x }); },
  kastaan(id, k) { if (id && !meta.heeft(id)) { sfx.play('niet'); her(k, 'nee'); ui.toast(`Find it in a${stuk(id).rang === 3 ? 'n' : ''} ${RANGEN[stuk(id).rang]} egg card!`, 'ei'); return; } meta.draag(kHeld, kSlot, id || null); sfx.play('sprong'); kastNa(el.kast, id ? 8 + 7 * stuk(id).rang : 6); },
  kastverf(c) { const a = meta.aan(kHeld)[kSlot]; if (!a) return; meta.draag(kHeld, kSlot, a.id, c); sfx.play('plet'); kastNa(el.kast, 0); },
  kastheld() { const l = vrijeHelden(); kHeld = l[(l.indexOf(kHeld) + 1) % l.length]; sfx.play('klik'); kast(el.kast, { hou: true }); her($('.kheld img', el.kast), 'hup'); },
  kastuit() { for (const q of SLOT_IDS) meta.draag(kHeld, q, null); sfx.play('terug'); kastNa(el.kast, 0); },
  kastwillekeurig() { for (const q of SLOT_IDS) { const l = [null, ...KLEDING.filter((k) => k.slot === q && meta.heeft(k.id))], k = l[Math.floor(Math.random() * l.length)]; meta.draag(kHeld, q, k && k.id, VERF[Math.floor(Math.random() * VERF.length)]); } sfx.play('kaart', { p: 0.8 }); kastNa(el.kast, 24); },
  kaart(x) { sfx.play(meta.kiesKaart(x) ? 'meter' : 'terug'); kaarten(el.start); }, ei() { eiTik(el.ei); }, eikaart(i) { eiKaart(el.ei, +i); }, eiweer() { sfx.play('klik'); eiScherm(el.ei); munten(); },
  stijl() { sfx.play('klik'); if (window.__stijl) window.__stijl(keuze.volgendeStijl()); pauze(el.pauze, { zelfde: true }); }, lied() { sfx.lied(keuze.volgendLied()); sfx.play('klik'); proef(); pauze(el.pauze, { zelfde: true }); },
  zet(x) { const g = meta.state.geluid; g[x] = !g[x]; meta.save(); sfx.setMute(g); sfx.play('klik'); pauze(el.pauze, { zelfde: true }); emit('mute', { ...g }); }, wis() { sfx.play('klik'); pauze(el.pauze, { zelfde: true, wis: true }); }, wisnee() { sfx.play('terug'); pauze(el.pauze, { zelfde: true }); },
  admin() { sfx.play('klik'); emit('admin'); },
  wisja() { sfx.play('boem'); meta.reset(); emit('reset'); ui.show('titel'); ui.toast('Fresh start. Have fun!', 'ei'); },
};
function hervat() { toon('hud', { hou: true }); sfx.pause(false); emit('resume'); }
function toon(n, d = {}) {
  if (!bouw[n]) return; const s = maak(n); fx.p.length = 0; if (n !== 'hud') $('.ko', root)?.remove(); timers.forEach(clearTimeout); timers = []; if (nu === 'uitslag' && el.uitslag._skip) el.uitslag._skip();
  const was = nu; nu = n; for (const k in el) el[k].classList.toggle('aan', k === n || (n === 'pauze' && k === 'hud' && was === 'hud'));
  if (n !== 'pauze' && was === 'pauze') sfx.pause(false); if (n === 'pauze' && was === 'hud') sfx.pause(true); if (n !== 'hud') sfx.wind(0);
  if (d.hou) { if (n === 'uitslag') { const k = meta.affordable().length, b = $('[data-doe="naar:winkel"]', s); $('.bol', b)?.remove(); if (k) b.insertAdjacentHTML('beforeend', '<i class="bol">!</i>'); { const q = $('[data-doe="naar:ei"]', s), n = meta.state.eieren; if (q) n ? $('.bol', q).textContent = n : q.remove(); } sfx.music('winkel'); } } else vul[n](s, d);
  munten(); emit('scherm', { naam: n });
}
const K = { tot: 0, r: 0, an: null }; let flitsT = -1e9;
const ui = {
  get scherm() { return nu; }, get netVol() { return performance.now() - vol.t < 1200; }, get blokkeert() { return nu !== 'hud' && nu !== 'start'; },
  show(n, d) { clearTimeout(proefT); proefT = 0; if (['titel', 'uitslag', 'start'].includes(n)) terugNaar = n === 'start' ? terugNaar : n; else if (VOL.includes(n) && (nu === 'uitslag' || nu === 'titel')) terugNaar = nu; toon(n, d || {}); },
  hide() { nu = null; for (const k in el) el[k].classList.remove('aan'); }, hud,
  on(e, f) { (luister[e] ||= []).push(f); return () => { luister[e] = luister[e].filter((x) => x !== f); }; },
  ko(naam, munten, o = {}) {
    const vlak = o.vlak !== false, ms = o.ms || 1200, n = document.createElement('div'); $('.ko', root)?.remove(); ui.pop(null); flitsT = performance.now(); n.className = 'ko' + (vlak ? ' vlak' : '');
    n.innerHTML = `${vlak ? `<div class="ko-straal"></div><div class="ko-pop">${A.blub(o.kleur || ['blauw', 'roze', 'paars'][meta.portier().i] || 'blauw')}</div>` : ''}<div class="ko-woord">${A.koWoord()}<div class="k ko-naam"></div>${munten ? `<div class="k ko-munt">${ic('ster')}+${nl(munten)}</div>` : ''}</div><div class="ko-wit"></div>`;
    $('.ko-naam', n).textContent = naam ? naam + ' is down!' : ''; root.insertBefore(n, fx.cv); speelAf($('.ko-wit', n), [{ opacity: vlak ? 1 : 0.35 }, { opacity: 0 }], 160, 'linear');
    speelAf($('.ko-woord', n), [{ transform: 'translate(-50%,-50%) scale(3.2) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(.9) rotate(-5deg)', opacity: 1, offset: 0.13 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-6deg)', offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1.07) rotate(-6deg)' }], ms, 'linear');
    if (vlak) speelAf($('.ko-pop', n), [{ transform: 'translate(0,0) rotate(0) scale(1)' }, { transform: 'translate(34rem,-13rem) rotate(900deg) scale(.55)' }], ms * 0.95, 'cubic-bezier(.15,.6,.5,1)');
    return new Promise((r) => setTimeout(() => { const eind = () => { n.remove(); r(); }; if (n.animate && n.isConnected) { n.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 100% 0 0)' }], { duration: 110, fill: 'forwards' }).onfinish = eind; } else eind(); }, ms - 110));
  },
  // tijdens de vlucht bijna geen kreten: alleen soort 'super' (voltreffer, poort, grote combo) en 'rood' (reserve); één tegelijk, 0,6 s
  pop(t, soort = 'goud', maat = '') {
    const n = $('.kreet', maak('hud')), T = performance.now(), klein = /^\+/.test(t || ''), r = maat ? 4 : soort === 'super' ? 3 : 2;
    if (!t) { K.tot = 0; K.an && K.an.cancel(); n.style.opacity = 0; return; } if (/^K\.O\./.test(t)) { if (!$('.ko', root)) ui.ko('', +(t.match(/\+(\d+)/) || [])[1] || 0, { vlak: false, ms: 900 }); return; } if (soort !== 'super' && soort !== 'rood') return; if (T < K.tot && r <= K.r) return;
    K.tot = T + (maat ? 1100 : 600); K.r = r; n.className = 'kreet k ' + soort + (maat ? ' ' + maat : '') + (klein ? ' klein' : ''); n.textContent = t; K.an && K.an.cancel(); const c = 'translate(-50%,-50%) ';
    if (n.animate) K.an = n.animate([{ opacity: 0, transform: c + 'scale(1.9)' }, { opacity: 1, transform: c + 'scale(.94)', offset: 0.12 }, { opacity: 1, transform: c + 'scale(1)', offset: 0.2 }, { opacity: 1, transform: c + 'scale(1)', offset: 0.78 }, { opacity: 0, transform: c + 'scale(1.06)' }], { duration: maat ? 1150 : 600, easing: 'linear' });
  },
  /** eerste ontmoeting met een figuur: kaart met twee stapjes; tik om door te gaan. null = weg */
  kennis(d, klaar) {
    $('.kennis', root)?.remove(); if (!d) return; const h = B.HELPERS.find((x) => x.id === d.id) || d, n = document.createElement('div'), t0 = performance.now(); n.className = 'kennis';
    if (d.film) n.innerHTML = `<div class="kp hout film"><div class="kfilm">${upIc(d.id)}<video src="${d.film}" muted autoplay loop playsinline disablepictureinpicture></video><b class="k">${h.naam}</b></div><div class="kl">${d.stappen.map(([i, t], q) => `<div><i>${q + 1}</i>${stap(i)}<b>${t}</b></div>`).join('')}</div></div><div class="kv k">Tap to continue</div>`; else
    n.innerHTML = `<div class="kp hout"><div class="kf"><div class="stralen"></div>${upIc(d.id)}<b class="k">${h.naam}</b></div>${d.stappen.map(([i, t], q) => `<div class="ks"><i>${q + 1}</i>${stap(i)}<b>${t}</b></div>`).join('')}</div><div class="kv k">Tap to continue</div>`;
    const weg = (e) => { e.stopPropagation(); e.preventDefault(); if (performance.now() - t0 < 650) return; n.remove(); sfx.play('klik'); klaar && klaar(); };
    n.addEventListener('pointerdown', weg); $('.toasts', root).textContent = ''; ui.tik(null); ui.pop(null); maak('hud').append(n); sfx.play('kaart', { p: 0.5 }); { const v = $('video', n); if (v) { v.muted = true; v.addEventListener('playing', () => v.classList.add('aan')); v.addEventListener('error', () => v.remove()); const q = v.play(); if (q) q.catch(() => {}); } }
  },
  /** het cadeautje op de weg is gehaald */
  vlag() { const v = $('.vl', maak('hud')); v.className = 'vl op'; speelAf(v, [{ transform: 'scale(1)' }, { transform: 'scale(2.6)', offset: 0.3 }, { transform: 'scale(1)' }], 500); },
  /** schade aan de portier: rood getal, grijs als het op zijn schild kwam */
  schade(x, y, n, blok, crit) { const s = maak('hud'); let e = $('.schade', s); if (!e) { e = document.createElement('div'); s.append(e); } e.className = 'schade k' + (blok ? ' blok' : crit ? ' crit' : ''); e.textContent = '-' + n; e.style.left = x * 100 + '%'; e.style.top = y * 100 + '%'; e.animate && e.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(2)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.12 }, { opacity: 1, transform: 'translate(-50%,-110%) scale(1)', offset: 0.75 }, { opacity: 0, transform: 'translate(-50%,-160%) scale(1)' }], { duration: 950 }); },
  portierHp(f, naam) { const s = maak('hud'); let e = $('.php', s); if (!e) { e = document.createElement('div'); e.className = 'php'; e.innerHTML = '<div class="k"></div><div class="balk"><i></i></div>'; s.append(e); } $('.k', e).textContent = naam; const b = $('.balk i', e); requestAnimationFrame(() => { b.style.transform = `scaleX(${clamp(f)})`; }); e.animate && e.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1500 }); },
  /** krachtmeter bij het trekken: m = pijl 0..1, c = midden van het goud, g = halve breedte; null = weg */
  kracht(m, c, g, goud) {
    const s = maak('start'); let e = $('.kracht', s); if (!e) { if (m === null) return; e = document.createElement('div'); e.className = 'kracht'; e.innerHTML = '<div class="kb"><i class="ge"></i><i class="gr"></i><i class="go"></i></div><b class="pl"></b>'; s.append(e); }
    if (m === null) { if (e._aan) { e._aan = false; e.classList.remove('aan'); } return; }
    if (e._c !== c || e._g !== g) { e._c = c; e._g = g; for (const [k, n] of [['ge', 6], ['gr', 3.2], ['go', 1]]) { const v = $('.' + k, e), a = Math.max(0, c - g * n), b = Math.min(1, c + g * n); v.style.bottom = a * 100 + '%'; v.style.height = (b - a) * 100 + '%'; } }
    if (!e._aan) { e._aan = true; e.classList.add('aan'); e._h = e.clientHeight; } $('.pl', e).style.transform = `translateY(${-m * (e._h || 200)}px)`; if (e._go !== goud) { e._go = goud; e.classList.toggle('nu', goud); }
  },
  schot(t) { const s = maak('start'); let e = $('.schot', s); if (!e) { e = document.createElement('div'); e.className = 'schot k'; s.append(e); } if (e._t === t) return; e._t = t; e.textContent = t; e.classList.toggle('nu', t === 'Now!'); },
  // geld in beeld: waar de teller staat (deel van het scherm), hupje bij binnenkomst, en '+12' op de plek van de klap
  muntPlek() { const m = $('#s-hud .mt', root); if (!m || !m.offsetParent) return null; const r = ($('#s-hud .mini .mr .ic', root) || m).getBoundingClientRect(), q = root.getBoundingClientRect(); return r.width ? { x: (r.left + r.width / 2 - q.left) / q.width, y: (r.top + r.height / 2 - q.top) / q.height } : null; },
  muntHop() { const n = $('#s-hud .mini .mr', root), T = performance.now(); if (n && n.animate && T - (ui._mh || 0) > 90) { ui._mh = T; n.animate([{ transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' }); } },
  plus(x, y, n, nieuw = true) {
    const s = maak('hud'); if (!ui._pl) { ui._pl = Array.from({ length: 5 }, () => { const e = document.createElement('div'); e.className = 'plus k'; s.append(e); return e; }); ui._pi = 0; }
    if (!nieuw && ui._pi) ui._pi--;      // zelfde reeks: hetzelfde getal loopt op
    const e = ui._pl[ui._pi++ % 5], g = Math.min(1.7, 0.95 + Math.log10(1 + n) * 0.14); e.textContent = '+' + nl(n); if (nieuw) { e.style.left = x * 100 + '%'; e.style.top = y * 100 + '%'; }
    if (e.animate) { for (const a of e.getAnimations()) a.cancel(); const c = `translate(-50%,-50%) scale(${g})`; e.animate([{ opacity: 0, transform: c + ' scale(.4)' }, { opacity: 1, transform: c + ' scale(1.2)', offset: 0.14 }, { opacity: 1, transform: c, offset: 0.26 }, { opacity: 1, transform: `translate(-90%,-120%) scale(${g})`, offset: 0.75 }, { opacity: 0, transform: `translate(-110%,-170%) scale(${g})` }], { duration: 720, easing: 'linear' }); }
  },
  geld: nl,
  tik(t) { clearTimeout(ui._tipT); const n = $('.tikhint', maak('hud')); if (n._t === t) return; n._t = t; n.hidden = !t; if (t) $('.k', n).textContent = t === true ? 'Tap!' : t; },
  tip(t) { ui.tik(t); clearTimeout(ui._tipT); if (t) ui._tipT = setTimeout(() => { if ($('.tikhint', maak('hud'))._t === t) ui.tik(null); }, 1800); },
  wand(f, naam) { const n = $('.wand', maak('hud')); if (f === null || f === undefined) { if (!n.hidden) n.hidden = true; return; } if (n.hidden) n.hidden = false; const k = Math.round(clamp(f) * 100) / 100; if (n._f !== k) { n._f = k; sx($('.balk i', n), k); } if (naam && n._n !== naam) $('.k', n).textContent = n._n = naam; },
  portier(p, stil) { const n = $('.portier', maak('start')); if (p.naam) $('.nm', n).textContent = p.naam; $('.balk', n).style.setProperty('--p', clamp(p.hp / (p.max || 1))); if (!stil) her(n, 'au'); },
  flits(k = '#fff', v = 0.3) { const T = performance.now(); if (T - flitsT < 500) return; flitsT = T; const n = $('.flits', maak('hud')); n.style.background = k; if (n.animate) n.animate([{ opacity: Math.min(0.35, v) }, { opacity: 0 }], { duration: 120, easing: 'linear' }); },
  toast(t, i) { const b = $('.toasts', root); while (b.children.length > 1) b.firstChild.remove(); const n = document.createElement('div'); n.className = 'toast'; n.innerHTML = i ? ic(i) : ''; n.append(t); n.onanimationend = (e) => { if (e.target === n) n.remove(); }; b.appendChild(n); },
  loading(p, t) { const b = $('#laadbalk'); if (b) b.style.setProperty('--p', clamp(p)); if (t && $('#laadtekst')) $('#laadtekst').textContent = t; },
  loaded() { const l = $('#laad'); if (!l) return; l.dataset.klaar = 1; ui.loading(1); setTimeout(() => l.classList.add('weg'), 150); },
  barst, confetti,
};
// ---------- start ----------
fx.cv = document.createElement('canvas'); fx.cv.id = 'uifx'; root.appendChild(fx.cv); fx.g = fx.cv.getContext('2d'); root.insertAdjacentHTML('beforeend', '<div class="toasts"></div>');
if ($('#laadlogo')) { $('#laadlogo').innerHTML = A.logo(); $('#laadbalk b').innerHTML = A.icoon('bliksem'); }
sfx.setMute(meta.state.geluid);
root.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-doe]') || ui.blokkeert && e.target.closest('.scherm')) e.stopPropagation(); });
root.addEventListener('click', (e) => {
  const k = e.target.closest('[data-doe]'); if (!k) { if (nu === 'uitslag' && el.uitslag._skip) el.uitslag._skip(); return; }
  const [a, x] = k.dataset.doe.split(':'), t = performance.now(); if (k._t && t - k._t < (a === 'ei' ? 60 : 160)) return; k._t = t; e.stopPropagation(); x === undefined ? DOE[a](k) : DOE[a](x, k);
});
// vingerhint: weg zodra je zelf sleept, terug als je na het loslaten nog steeds niet vliegt
let vT = 0; addEventListener('pointerdown', (e) => { if (nu !== 'start' || e.target.closest?.('[data-doe]')) return; clearTimeout(vT); el.start.classList.add('bezig'); }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { clearTimeout(vT); vT = setTimeout(() => el.start && el.start.classList.remove('bezig'), 1200); }, true);
document.addEventListener('visibilitychange', () => { if (document.hidden && nu === 'hud') { emit('pause'); ui.show('pauze'); } });
addEventListener('snufterug', (e) => { const n = nu === 'uitslag' && !e.defaultPrevented && $('.nieuwk', el.uitslag); if (n) { e.preventDefault(); sfx.play('terug'); n.remove(); } });      // terugknop: eerst de kaart 'New helper!' dicht
addEventListener('contextmenu', (e) => e.preventDefault());
export { ui };
export default ui;
