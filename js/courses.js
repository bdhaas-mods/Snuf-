// courses.js — de parcours-tabel + de "Kies je parcours"-kaart + kleine race-UI (aftellen, strafseconden).
// Een nieuw parcours toevoegen = één regel in COURSES met een load() die de bouwfunctie (scene, env) -> Level teruggeeft.
//
// export const COURSES, courseById(id)
// export function createCourseMap(container, { courses, onPlay(id), getStats(id) -> Promise<{ pb, top:[rows] }>, onBack? })
//          -> { el, show(), hide(), refresh() }
// export function raceCountdown(text|null)      // groot midden-in-beeld: '3','2','1','GO!'; null = weg
// export function racePenalty(text)             // rode '+3 s' onder de klok
// export function applyCourseTexts(course)      // HUD-chip, pauze/winst/scorebord-teksten, intro-knop
export const COURSES = [
  {
    id: 'fluisterwoud', nr: 1, name: 'Het Fluisterwoud', tag: 'Zwammendorp → spiraalpoort',
    desc: 'Het grote avontuur: vanaf het dorp door het bos, over beekjes en springbloemen naar de spiraalpoort.',
    village: true, intro: true, race: false, diff: 2, color: '#3ff0d0',
    board: 'bospoort → spiraalpoort',
    win: { title: 'Level 1 gehaald!', text: 'De reuzenvogel vloog met Pip door de magische poort… Volgende halte: de Kristalgrotten!' },
    pause: 'Even op adem komen in het Fluisterwoud.',
    load: () => import('./world.js').then(m => m.buildLevel1),
  },
  {
    id: 'hemeltoren', nr: 2, name: 'De Hemeltoren', tag: 'Racebaan hoog boven de wolken',
    desc: 'Wenteltrap, kristalbalken, glijbaan, windzuilen en stuiterzwammen — 108 meter omhoog!',
    village: false, intro: false, race: true, diff: 4, color: '#ff6ad5',
    board: 'start → Hemeltop',
    win: { title: '🏁 Hemeltoren gehaald!', text: 'Je stond op de Hemeltop, hoger dan de wolken! Kun je het nóg sneller?' },
    pause: 'Even pauze — de klok staat stil.',
    load: () => import('./course_sky.js').then(m => m.buildHemeltoren),
  },
];
export const courseById = id => COURSES.find(c => c.id === id) || COURSES[0];

const FONT = '"Baloo 2", system-ui, sans-serif';
const fmt = ms => { const t = Math.max(0, Math.round(ms / 10)), cs = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000); return m + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0'); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let styled = false;
function injectStyle() {
  if (styled) return; styled = true;
  const st = document.createElement('style');
  st.textContent = `
.cm-wrap{position:fixed;inset:0;z-index:12;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
  padding:calc(10px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));
  background:radial-gradient(ellipse at 50% 40%,rgba(30,16,80,.35),rgba(8,5,30,.82));font-family:${FONT};color:#fff}
.cm-wrap.cm-hidden{display:none}
.cm-head{display:flex;align-items:center;gap:12px;width:min(100%,900px)}
.cm-head h2{margin:0;font-size:clamp(20px,5.5vh,30px);font-weight:800;text-shadow:0 3px 0 #1d1240,0 0 18px #7a4cff;flex:1;text-align:center}
.cm-back{min-height:40px;padding:0 14px;border-radius:999px;border:3px solid #1d1240;background:#ffffffe0;font:800 15px ${FONT};color:#1d1240;box-shadow:0 3px 0 #1d1240}
.cm-row{display:flex;gap:14px;max-width:100%;overflow-x:auto;padding:4px 4px 10px;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch}
.cm-card{scroll-snap-align:center;flex:none;width:min(300px,40vw);min-width:220px;border-radius:22px;border:4px solid #1d1240;background:linear-gradient(#2e2170,#1a1248);
  box-shadow:0 6px 0 #1d1240,0 0 34px var(--cm-c,#7a4cff);display:flex;flex-direction:column;overflow:hidden;animation:cm-in .5s cubic-bezier(.2,1.3,.4,1) both}
.cm-card:nth-child(2){animation-delay:.08s}.cm-card:nth-child(3){animation-delay:.16s}
@keyframes cm-in{from{transform:translateY(30px) scale(.9);opacity:0}to{transform:none;opacity:1}}
.cm-pic{position:relative;height:clamp(70px,24vh,130px);flex:none}
.cm-pic canvas{width:100%;height:100%;display:block}
.cm-nr{position:absolute;left:10px;top:8px;width:34px;height:34px;border-radius:50%;background:var(--cm-c);color:#1d1240;font-weight:800;font-size:20px;display:grid;place-items:center;border:3px solid #1d1240}
.cm-body{padding:6px 12px 10px;display:flex;flex-direction:column;gap:2px;flex:1;min-height:0}
.cm-name{font-size:clamp(17px,5vh,22px);font-weight:800;line-height:1.05}
.cm-tag{font-size:12.5px;color:#d8c8ff;line-height:1.15}
.cm-diff{font-size:12px;color:#ffd84a;letter-spacing:1px}
.cm-pb{font-size:13.5px;font-weight:700;color:#7affe0}
.cm-top{font-size:12px;line-height:1.3;color:#fff;min-height:3.9em;margin:0;padding:0;list-style:none}
.cm-top li{display:flex;gap:6px}.cm-top li b{width:16px;color:#ffd84a}.cm-top li span{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.cm-top li i{font-style:normal;font-variant-numeric:tabular-nums}
.cm-card .sm-btn,.cm-go{margin-top:auto;min-height:44px;border-radius:999px;border:4px solid #1d1240;background:linear-gradient(#fff3a0,#ffb02a);font:800 20px ${FONT};color:#3a0f4a;box-shadow:0 4px 0 #1d1240;cursor:pointer;pointer-events:auto}
.cm-card .sm-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #1d1240}
.cm-card.cm-soon{opacity:.75;border-style:dashed;box-shadow:none;justify-content:center;align-items:center;text-align:center;padding:14px;gap:6px}
.cm-soon .cm-lock{font-size:40px}
@media (max-height:420px){.cm-wrap{gap:4px}.cm-top{min-height:0}.cm-tag{display:none}.cm-card .sm-btn{min-height:40px;font-size:18px}.cm-body{gap:1px;padding:4px 10px 8px}}
@media (max-height:340px){.cm-top li:nth-child(3){display:none}.cm-pic{height:56px}}
#raceCd{position:fixed;left:0;right:0;top:26%;text-align:center;z-index:21;pointer-events:none;font:800 clamp(64px,22vh,130px)/1 ${FONT};color:#fff;
  text-shadow:0 6px 0 #1d1240,0 0 40px #ff6ad5;opacity:0}
#raceCd.on{animation:cd-pop .9s ease-out both}
#raceCd.go{color:#7affe0;text-shadow:0 6px 0 #1d1240,0 0 50px #3ff0d0}
@keyframes cd-pop{0%{transform:scale(2.2);opacity:0}18%{transform:scale(1);opacity:1}75%{opacity:1}100%{transform:scale(.85);opacity:0}}
#racePen{position:fixed;left:50%;top:calc(82px + env(safe-area-inset-top));transform:translateX(-50%);z-index:21;pointer-events:none;font:800 24px ${FONT};color:#ff4d6d;text-shadow:0 3px 0 #1d1240;opacity:0}
#racePen.on{animation:pen-up 1.4s ease-out both}
@keyframes pen-up{0%{opacity:0;transform:translate(-50%,10px) scale(1.4)}15%{opacity:1;transform:translate(-50%,0) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-14px)}}
@media (max-height:500px){#racePen{top:calc(66px + env(safe-area-inset-top));font-size:20px}}
`;
  document.head.appendChild(st);
}

// ---------- kleine tekeningetjes per parcours ----------
function drawPic(id, cv, color) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  const W = Math.max(10, r.width), H = Math.max(10, r.height);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0b0830'); sky.addColorStop(1, id === 'hemeltoren' ? '#4a2f9e' : '#1f3a6a');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(255,255,220,${0.3 + (i % 5) * 0.12})`; g.fillRect((i * 97.3) % W, (i * 41.7) % (H * 0.6), 1.6, 1.6); }
  if (id === 'hemeltoren') {
    // wolkenzee
    g.fillStyle = 'rgba(200,180,255,.55)';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(i * W / 8, H * 0.96, H * 0.16, 0, 6.3); g.fill(); }
    // toren met wenteltrap
    const tx = W * 0.32, tw = W * 0.07;
    g.fillStyle = '#d8c8ff'; g.fillRect(tx - tw / 2, H * 0.28, tw, H * 0.7);
    g.strokeStyle = '#ff7ac8'; g.lineWidth = 3;
    for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(tx, H * (0.85 - k * 0.15), tw * 1.6, H * 0.03, 0, 0, Math.PI); g.stroke(); }
    g.fillStyle = '#ff5ab8'; g.beginPath(); g.ellipse(tx, H * 0.28, tw * 2.3, H * 0.09, 0, Math.PI, 0); g.fill();
    // zwevende eilanden + windzuil + finishvlag
    const isl = (x, y, s) => { g.fillStyle = '#46d6a0'; g.fillRect(x - s, y, 2 * s, s * 0.35); g.fillStyle = '#4a3a8a'; g.beginPath(); g.moveTo(x - s, y + s * 0.35); g.lineTo(x + s, y + s * 0.35); g.lineTo(x, y + s * 1.4); g.fill(); };
    isl(W * 0.6, H * 0.62, W * 0.06); isl(W * 0.75, H * 0.42, W * 0.05); isl(W * 0.88, H * 0.22, W * 0.06);
    g.fillStyle = 'rgba(106,255,240,.35)'; g.fillRect(W * 0.66, H * 0.28, W * 0.04, H * 0.34);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(W * 0.9, H * 0.22); g.lineTo(W * 0.9, H * 0.06); g.stroke();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(W * 0.9 + i * 5, H * 0.06 + j * 5, 5, 5); }
  } else {
    // bos met kronkelpad en spiraalpoort
    g.fillStyle = '#16123a'; for (let i = 0; i < 7; i++) { const x = (i + 0.5) * W / 7; g.beginPath(); g.moveTo(x - 18, H); g.lineTo(x, H * (0.25 + (i % 3) * 0.1)); g.lineTo(x + 18, H); g.fill(); }
    g.strokeStyle = '#c9a8ff'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(W * 0.15, H); g.bezierCurveTo(W * 0.5, H * 0.8, W * 0.3, H * 0.55, W * 0.62, H * 0.42); g.stroke();
    const px = W * 0.7, py = H * 0.36; for (let k = 5; k > 0; k--) { g.strokeStyle = k % 2 ? '#c9a8ff' : '#ff6ad5'; g.lineWidth = 2.5; g.beginPath(); g.arc(px, py, k * H * 0.04, 0, 6.3); g.stroke(); }
    // paddenstoelhuisjes
    for (const [x, c] of [[0.12, '#ff5ab8'], [0.27, '#ff8a3c']]) { g.fillStyle = '#f0e2ff'; g.fillRect(W * x - 7, H * 0.78, 14, H * 0.16); g.fillStyle = c; g.beginPath(); g.ellipse(W * x, H * 0.78, 16, 10, 0, Math.PI, 0); g.fill(); }
  }
  g.fillStyle = color; g.globalAlpha = 0.15; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
}

export function createCourseMap(container, { courses = COURSES, onPlay, getStats, onBack } = {}) {
  injectStyle();
  const el = document.createElement('div'); el.className = 'cm-wrap cm-hidden'; el.id = 'courseMap';
  const head = document.createElement('div'); head.className = 'cm-head';
  const back = document.createElement('button'); back.className = 'cm-back'; back.type = 'button'; back.textContent = '← Terug';
  const h2 = document.createElement('h2'); h2.textContent = '🗺 Kies je parcours';
  const spacer = document.createElement('div'); spacer.style.width = '84px';
  head.append(back, h2, spacer);
  const row = document.createElement('div'); row.className = 'cm-row';
  el.append(head, row); container.appendChild(el);
  back.addEventListener('click', e => { e.stopPropagation(); onBack?.(); });
  if (!onBack) back.style.visibility = 'hidden';

  const cards = courses.map(c => {
    const card = document.createElement('div'); card.className = 'cm-card'; card.dataset.course = c.id; card.style.setProperty('--cm-c', c.color);
    card.innerHTML = `<div class="cm-pic"><canvas></canvas><div class="cm-nr">${c.nr}</div></div>
      <div class="cm-body"><div class="cm-name">${esc(c.name)}</div><div class="cm-tag">${esc(c.tag)}</div>
      <div class="cm-diff">${'★'.repeat(c.diff)}${'☆'.repeat(5 - c.diff)}${c.race ? ' · ⏱ race' : ''}</div>
      <div class="cm-pb">🏆 jouw record: —</div><ol class="cm-top"></ol>
      <button class="sm-btn" type="button">${c.race ? '🏁 Race!' : '▶ Speel'}</button></div>`;
    card.querySelector('button').addEventListener('click', e => { e.stopPropagation(); onPlay?.(c.id); });
    row.appendChild(card);
    return { c, card, pic: card.querySelector('canvas'), pb: card.querySelector('.cm-pb'), top: card.querySelector('.cm-top') };
  });
  const soon = document.createElement('div'); soon.className = 'cm-card cm-soon';
  soon.innerHTML = '<div class="cm-lock">🔒</div><div class="cm-name">Binnenkort…</div><div class="cm-tag">Nieuwe parcours komen eraan!</div>';
  row.appendChild(soon);

  async function refresh() {
    for (const k of cards) {
      try {
        const s = (await getStats?.(k.c.id)) || {};
        k.pb.textContent = '🏆 jouw record: ' + (s.pb ? fmt(s.pb) : '—');
        const rows = (s.top || []).slice(0, 3);
        k.top.innerHTML = rows.length ? rows.map((r, i) => `<li><b>${i + 1}.</b><span>${esc(r.name)}</span><i>${fmt(r.ms)}${r.portals ? ' 🌀' : ''}</i></li>`).join('')
          : '<li><span style="color:#c9b8ff">Nog geen tijden — wees de eerste!</span></li>';
      } catch { /* scorebord is extra */ }
    }
  }
  const redraw = () => { for (const k of cards) try { drawPic(k.c.id, k.pic, k.c.color); } catch { /* */ } };
  addEventListener('resize', () => { if (!el.classList.contains('cm-hidden')) redraw(); });
  return {
    el,
    show() { el.classList.remove('cm-hidden'); for (const k of cards) { k.card.style.animation = 'none'; void k.card.offsetWidth; k.card.style.animation = ''; } requestAnimationFrame(redraw); refresh(); },
    hide() { el.classList.add('cm-hidden'); },
    refresh,
  };
}

// ---------- race-UI ----------
function ensure(id) { let e = document.getElementById(id); if (!e) { injectStyle(); e = document.createElement('div'); e.id = id; document.body.appendChild(e); } return e; }
export function raceCountdown(text) {
  const e = ensure('raceCd');
  if (text == null) { e.className = ''; e.textContent = ''; return; }
  e.textContent = text; e.className = ''; void e.offsetWidth; e.className = 'on' + (/GO/.test(text) ? ' go' : '');
}
export function racePenalty(text) {
  const e = ensure('racePen'); e.textContent = text; e.className = ''; void e.offsetWidth; e.className = 'on';
}

// ---------- teksten in index.html per parcours ----------
export function applyCourseTexts(c) {
  const q = s => document.querySelector(s);
  const set = (s, t) => { const e = q(s); if (e && t != null) e.textContent = t; };
  set('#lvl', c.name);
  set('#pause .card p', c.pause);
  set('#win .card h2', c.win?.title);
  set('#boardP .card p', 'Snelste tijd van ' + c.board + ' (' + c.name + '). 🌀 = met portalen, 🧒 = kinderversie.');
  set('#mapB', '🗺 Parcours kiezen');
  set('#winMapB', '🗺 Parcours kiezen');
  set('#overMapB', '🗺 Parcours kiezen');
  const ib = q('#introB'); if (ib) ib.hidden = !c.intro;
}
