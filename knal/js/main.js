// main.js — opstarten, lus, kwaliteit, schermen aan elkaar knopen.
import * as THREE from 'three';
import * as actors from './actors.js';
import { createWorld } from './world.js';
import { createFx } from './fx.js';
import { ui } from './ui.js';
import { meta } from './meta.js';
import { sfx } from './sfx.js';
import { createGame } from './game.js';
import { GATES } from './balance.js';
import { tekenPas, onStyle, ST } from './stijl.js';
import { velHerstel } from './p2.js';
import { maakKolder } from './sporen.js';
import { speelIntro } from './intro.js';
import { createAdmin } from './admin.js';

const Q = new URLSearchParams(location.search), TEST = Q.has('test');
const canvas = document.getElementById('c') || document.body.insertBefore(document.createElement('canvas'), document.body.firstChild);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !TEST, powerPreference: 'high-performance', stencil: false });
renderer.info.autoReset = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 2, 1, 400); tekenPas(renderer, scene);

// ---------- kwaliteit ----------
// pixelratio-plafond en een trap naar beneden; de laatst gebruikte trede wordt onthouden
// elke stijl onthoudt zijn eigen trede: een zware stijl mag de andere niet wazig maken. "Real 2D" is licht en tekent op (bijna) volle schermscherpte
const LADDERS = { 3: [1.75, 1.45, 1.2, 1, 0.8], 5: [3, 2.5, 2.1, 1.8, 1.5] }, trap = () => LADDERS[ST.n === 5 ? 5 : 3], qKey = () => 'knal_q_' + ST.n;
let lvl = 0, W = 0, H = 0; const leesQ = () => { lvl = TEST ? 4 : 0; try { if (!TEST) lvl = Math.max(0, Math.min(4, (+localStorage.getItem(qKey()) || 0) - 1)); } catch (e) {} }; leesQ();
function resize() {
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);
  const cap = Math.sqrt((ST.n === 5 ? 4e6 : 1.25e6) / (W * H));                 // grens aan het aantal pixels
  renderer.setPixelRatio(TEST ? 0.6 : Math.min(devicePixelRatio || 1, trap()[lvl], cap)); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix(); if (game && game.sim && game.phase !== 'vlucht' && game.phase !== 'einde') game.snapCam(); if (game && game.phase === 'vlucht' && H > W && W <= 900) pause();
}
let qSum = 0, qN = 0, wait = 0;
function watch(ms) {   // elke 24 beelden (~0,4 s) kijken; onder ~52 beelden/s meteen een trede lager, onder ~32 twee
  if (TEST || Q.has('hi') || ms > 250) return; if (wait > 0) { wait -= ms; return; }
  qSum += ms; if (++qN < 24) return; const avg = qSum / qN; qSum = qN = 0;
  if (avg > (ST.n === 5 ? 21 : 19.2) && lvl < 4) { lvl = Math.min(4, lvl + (avg > 31 ? 2 : 1)); wait = 350; resize(); applyQ(); try { localStorage.setItem(qKey(), lvl); } catch (e) {} }
}
function applyQ() { if (world) world.setQuality(TEST ? 0 : lvl < 1 ? 2 : lvl < 3 ? 1 : 0); }

{ const c = document.createElement('style'); c.textContent = '.sleept #s-start .vinger,.sleept #s-start .tip{opacity:0!important;transition:opacity .15s}.knal-reden{position:absolute!important;left:1.2rem;top:1.1rem;width:12.6rem;font-size:1.05rem;line-height:1.2;color:#e6d9ff;pointer-events:none}'
  // de 3D-kaart toont al het woord KNAL OUT!; van ui.ko blijven alleen naam en sterrenstof over
  + '.ko:not(.vlak) .ko-svg{display:none}.ko:not(.vlak) .ko-woord{left:80%;top:76%;width:18rem}'; document.head.appendChild(c); }
let game = null, world = null, fx = null, manual = false, last = 0, screen = '';
const show = (n, d) => { screen = n; ui.show(n, d); };

function toStart() { if (!game) return; game.start(); game.update(0.001); game.snapCam(); camera.updateMatrixWorld(); show('start', { portier: meta.portier(), eerste: meta.state.rondes === 0, hand: hand() }); sfx.music('vlucht', 0.15); }
// waarom de ronde stopte: één regel onder het uitslagbord
function why(t) { const s = document.getElementById('s-uitslag'); if (!s) return; let n = s.querySelector('.knal-reden'); if (!n) { n = document.createElement('div'); n.className = 'knal-reden'; s.appendChild(n); } n.textContent = t; }
// het verhaal van de Grote Nies: vóór de allereerste vlucht, en opnieuw te bekijken bij de instellingen
function verhaal(na) { if (verhaal.bezig) return; verhaal.bezig = true; meta.state.gezien.intro10 = true; meta.save(); manual = true; speelIntro({ wie: meta.state.figuur, aan: meta.aan(), sfx, klaar() { verhaal.bezig = false; manual = game.stil = false; last = 0; if (na) na(); } }); }
const _v = new THREE.Vector3();
function hand() { _v.copy(game.hero.root.position); _v.y += 1; _v.project(camera); return { x: _v.x * 0.5 + 0.5, y: 0.5 - _v.y * 0.5 }; }
function toTitle() { game.title(); game.snapCam(); show('titel'); sfx.music('menu'); }
function pause() { if (!game || game.paused || !(game.phase === 'vlucht' || game.phase === 'start')) return; game.input.cancel(); game.paused = true; sfx.pause(true); show('pauze'); }
function resume() { if (!game || !game.paused) return; game.paused = false; sfx.pause(false); last = 0; show(game.phase === 'start' ? 'start' : 'hud', game.phase === 'start' ? { portier: meta.portier(), terug: true } : { hou: true }); }

async function boot() {
  world = createWorld(scene, { gates: GATES, quality: TEST ? 0 : 2 }); fx = createFx(scene, { canvas });
  game = createGame({ scene, camera, world, actors, fx, sfx, ui, meta,
    onLaunch() { show('hud'); sfx.music('vlucht', 0.6); },
    onEnd(result) { const o = meta.endRun(result); show('uitslag', o); sfx.music('winkel'); why(result.redenTekst); } });
  game.kolder = maakKolder(renderer, scene);
  let stijl0 = ST.n; onStyle((n) => { if (n === stijl0) return; stijl0 = n; leesQ(); qSum = qN = 0; wait = 1500; resize(); applyQ(); });
  resize(); addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));

  if (!meta.state.gezien.intro10 && !TEST) setTimeout(() => sfx.verhaal.laad().catch(() => {}), 1500);
  ui.on('play', () => { if (meta.state.gezien.intro10 || (TEST && !Q.has('intro'))) return toStart(); verhaal(toStart); }); ui.on('verhaal', () => verhaal(null)); ui.on('home', () => { if (game.paused) { game.paused = false; sfx.pause(false); } toTitle(); });
  ui.on('pause', pause); ui.on('resume', resume);
  ui.on('restart', () => { game.paused = false; sfx.pause(false); toStart(); });
  const admin = createAdmin({ meta, ui, sfx, omhoog: () => game.omhoog(), pas: () => { if (game.sim && game.phase !== 'vlucht') { if (game.phase === 'titel') { game.title(); game.snapCam(); } } } }); ui.on('admin', admin.open); ui.admin = admin.gebruikt();
  { let kt = 0; ui.on('kleren', () => { clearTimeout(kt); kt = setTimeout(() => { if (game.phase === 'titel') game.title(); }, 450); }); }
  ui.on('reset', () => { if (game.phase === 'titel') game.title(); });
  ui.on('character', () => { if (game.phase === 'titel') { game.title(); } });

  // invoer: alleen op het canvas; één vinger telt
  let pid = null, veegId = null; const I = game.input, vast = new Set();      // vast = vingers die tijdens de vlucht op het scherm staan (de worm stuur je door vast te houden)
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); if (game.phase === 'vlucht') { vast.add(e.pointerId); veegId = e.pointerId; I.down(e.clientX, e.clientY); return; } if (pid !== null) return; pid = e.pointerId; try { canvas.setPointerCapture(pid); } catch (x) {} I.down(e.clientX, e.clientY); });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId === pid) I.move(e.clientX, e.clientY); else if (e.pointerId === veegId && vast.has(e.pointerId)) I.veeg(e.clientY); });
  const los = (e) => { if (vast.delete(e.pointerId) && !vast.size) I.los(); };
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, los, true); addEventListener('blur', () => { vast.clear(); I.los(); });
  const up = (e) => { if (e.pointerId !== pid) return; pid = null; I.up(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === pid) { pid = null; I.cancel(); } });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { if (e.repeat) return; if (e.code === 'Space' && game.phase === 'vlucht') { e.preventDefault(); I.down(0, 0); } if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && game.phase === 'vlucht') { e.preventDefault(); I.kies(e.code === 'ArrowUp' ? 1 : -1); } if (e.code === 'Escape') (game.paused ? resume : pause)(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', () => { if (!TEST && !ui.netVol) pause(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pause(); });
  canvas.addEventListener('webglcontextrestored', () => { velHerstel(); resize(); });

  window.__knal = { game, meta, ui, world, fx, sfx, renderer, scene, camera, THREE, get state() { return { screen, phase: game.phase, paused: game.paused, lvl, s: game.sim && game.sim.s, res: game.sim && game.sim.res }; },
    manual(on) { manual = game.stil = !!on; last = 0; }, beeld(ms = 17) { doeVoor(); game.update(ms / 1000); renderer.render(scene, camera); doeNa(ms); }, tick(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) game.update(dt); renderer.render(scene, camera); }, setSeed: (n) => game.setSeed(n), start: toStart, titel: toTitle, pause, resume };
  applyQ(); game.title(); game.warm(() => renderer.render(scene, camera)); await actors.prewarm({ renderer, scene, camera, world, fx }); toTitle();
  requestAnimationFrame(loop);
  ui.loaded();
  window.__knalKlaar = true;
}
// ---------- voordoen op de uitlegkaart: het echte tekenvlak schuift in het venster van de kaart, een foto van het stilstaande spel vult de achtergrond ----------
const HAND = '<svg viewBox="0 0 64 64"><path d="M24 34V11a5 5 0 0 1 10 0v17l3-1a5 5 0 0 1 7 3 5 5 0 0 1 7 3 5 5 0 0 1 6 5v9c0 9-6 15-15 15h-5c-6 0-10-3-13-8L13 41c-2-4 3-8 7-5z" fill="#fff3dc" stroke="#1d1240" stroke-width="4" stroke-linejoin="round"/><path d="M34 28v8M44 31v6M51 34v5" stroke="#1d1240" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';
const doe = { aan: false, t: 0, foto: null, el: null, oud: '' };
function doeZet() { const v = document.querySelector('.kfilm'); if (!v) return; const r = v.getBoundingClientRect(), b = v.clientLeft, S = canvas.style, E = doe.el.style, w = r.width - 2 * b, h = r.height - 2 * b, z = [r.left, r.top, w, h].map((q) => q.toFixed(1)).join(); if (z === doe.plek) return; doe.plek = z; for (const q of [S, E]) { q.left = r.left + b + 'px'; q.top = r.top + b + 'px'; q.width = w + 'px'; q.height = h + 'px'; } E.fontSize = h / 27 + 'px'; }
function doeUit() { doe.aan = false; canvas.classList.remove('demo'); canvas.style.cssText = 'touch-action:none'; doe.el.hidden = true; doe.foto.remove(); }
/** vóór het beeld: is de kaart weg, dan staat het tekenvlak meteen weer op zijn plek */
function doeVoor() { if (doe.aan && !game.demo) doeUit(); }
/** na het beeld (zelfde tel, dan staat het plaatje er nog) */
function doeNa(ms) {
  if (game.demoWil && !doe.aan) { document.documentElement.style.setProperty('--beeld', W / H); if ((doe.t += ms) < 360) return; doe.t = 0; const f = doe.foto || (doe.foto = document.createElement('canvas')); f.className = 'demofoto'; f.width = canvas.width; f.height = canvas.height; f.getContext('2d').drawImage(canvas, 0, 0); canvas.after(f);
    if (!doe.el) { doe.el = document.createElement('div'); doe.el.id = 'doe'; doe.el.innerHTML = `<b class="n"></b><div class="r"></div><div class="h">${HAND}</div><b class="t"></b>`; document.body.append(doe.el); } doe.el.hidden = false; doe.el.querySelector('.n').textContent = document.querySelector('.kfilm b')?.textContent || ''; doe.oud = ''; canvas.classList.add('demo'); doe.aan = true; doe.plek = ''; doeZet(); game.demoStart(); game.update(0.02); renderer.render(scene, camera); return; }
  if (!game.demoWil) doe.t = 0; if (!doe.aan || !game.demo) return; doeZet(); const p = game.paused; canvas.style.visibility = p ? 'hidden' : ''; doe.el.hidden = p; const h = game.demo.hand, k = h.in + h.txt + h.kl; if (k === doe.oud) return; doe.oud = k; doe.el.classList.toggle('in', h.in); const t = doe.el.querySelector('.t'); t.textContent = h.txt; t.className = 't ' + h.kl;
}
addEventListener('resize', () => { if (doe.aan) { document.documentElement.style.setProperty('--beeld', innerWidth / innerHeight); doeZet(); } });
function loop(now) {
  requestAnimationFrame(loop); if (manual) return;
  const ms = last ? now - last : 16.7;
  if (game.phase === 'uitslag' && ms < 45) return;            // onder het uitslagbord en in de winkel: 20 beelden/s is genoeg
  last = now; if (game.phase !== 'uitslag') watch(ms);
  doeVoor(); game.update(Math.min(ms, 250) / 1000); renderer.render(scene, camera); doeNa(ms);
}
ui.loading(0.35); actors.loadActors().then(() => { ui.loading(0.85); return new Promise((ok) => setTimeout(ok, 30)); }).then(boot).catch((e) => { console.error(e); if (window.knalFout) window.knalFout(); });
