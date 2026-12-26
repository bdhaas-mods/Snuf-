// admin.js — het admin-menu: aan alle knoppen draaien terwijl je speelt, valsspelen om iets te testen, en de instellingen kopiëren.
// Alles geldt alleen op deze telefoon. Je echte voortgang wordt bewaard zodra je iets cadeau neemt, en kan altijd terug.
import { KLEDING } from './kleding.js';
import { REGEL, STD, zetRegel, bewaarRegel, wisRegel, anders, isUit } from './regel.js';
import * as B from './balance.js';
const KOPIE = 'knal_save_echt', GEBRUIKT = 'knal_admin';
// [sleutel, naam, uitleg, laagste, hoogste, stap, soort]
const X = 'x', S = 's';
const TABS = {
  Flight: [['tempo', 'Game speed', 'How fast everything runs', 0.5, 1.6, 0.05, X], ['launch', 'Launch power', 'Next launch', 0.4, 3, 0.1, X], ['top', 'Top speed', 'Next launch', 0.4, 3, 0.1, X], ['stuiter', 'Bounce height', 'Next launch', 0.5, 2, 0.05, X], ['verlies', 'Speed loss', 'Lower = you fly longer. Next launch', 0, 3, 0.1, X], ['zoom', 'Camera distance', 'Higher = see more', 0.7, 1.8, 0.05, X], ['knal', 'Blast zoom-out', 'How far the screen jumps back at a blast. 0 = off', 0, 3, 0.1, X]],
  Helpers: [['hulp', 'How many helpers', '0 = none at all', 0, 6, 0.1, X], ['band', 'Helper power', 'How much speed they give', 0.2, 3, 0.1, X], ['lont', 'Rocket Snail fuse', 'Seconds until he explodes', 1.3, 5, 0.1, S], ['worm', 'Worm jump', 'How high he leaps out', 0.5, 2.2, 0.05, X], 'LIJST'],
  World: [['lucht', 'Things high in the sky', 'Clouds, jellies, balloons, cash', 0, 3, 0.1, X], ['vliegers', 'Flyers', 'Just above the road', 0.2, 3, 0.1, X], ['volk', 'Runners', 'How crowded the road is', 0.3, 1.8, 0.1, X], ['helm', 'Spike helmets', '0 = none', 0, 8, 0.25, X]],
  Shrooms: [['zwamV', 'Speed needed', 'To break the skin. Next launch', 0.1, 2, 0.05, X], ['zwamT', 'Toughness', 'How fast you slow down inside. Next launch', 0, 3, 0.1, X], ['kaats', 'Bounce inside', 'Off the floor of the tunnel', 0, 1.8, 0.1, X], ['muur', 'Spore wall', 'Speed of the cloud. 0 = off', 0, 2, 0.05, X]],
  Cash: [['geld', 'Cash you earn', '', 0, 20, 0.25, X], ['prijs', 'Shop prices', '', 0.05, 3, 0.05, X]],
  Cheats: ['CHEATS'],
  Reset: ['RESET'],
};
const CSS = `#admin{position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;background:#1d1240;color:#fff;font:600 14px/1.25 system-ui,sans-serif;padding:calc(8px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) 0 calc(12px + env(safe-area-inset-left));-webkit-user-select:none;user-select:none}
#admin[hidden]{display:none}#admin *{box-sizing:border-box}#admin button::before,#admin button::after{content:none}#admin button{font:inherit;color:inherit;border:0;border-radius:10px;min-height:44px;padding:0 14px;background:#4a35a0;touch-action:manipulation}
#admin button:active{filter:brightness(1.25)}#admin .a-kop{display:flex;gap:6px;align-items:center;overflow-x:auto;flex:none;padding-bottom:8px}#admin .a-kop button{flex:none}#admin .a-kop .aan{background:#ffd84a;color:#1d1240}#admin .a-kop .dicht{margin-left:auto;background:#35b85a}
#admin .a-lijf{flex:1;overflow-y:auto;padding-bottom:calc(14px + env(safe-area-inset-bottom));-webkit-overflow-scrolling:touch}
#admin .a-rij{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid #ffffff1f}#admin .a-rij .n{flex:1;min-width:0}#admin .a-rij small{display:block;font-weight:400;opacity:.72}#admin .a-rij .w{min-width:58px;text-align:center;font-size:17px;font-variant-numeric:tabular-nums}#admin .a-rij.anders .w{color:#ffd84a}#admin .a-rij .st{min-width:52px;font-size:22px}#admin .a-rij .nul{min-width:52px;background:none;text-decoration:underline;opacity:.85;padding:0 4px}#admin .a-rij:not(.anders) .nul{visibility:hidden}
#admin h3{font-size:15px;margin:14px 0 6px;color:#ffd84a}#admin .a-knopjes{display:flex;flex-wrap:wrap;gap:8px}#admin .a-knopjes .uit{background:#33285e;opacity:.6;text-decoration:line-through}#admin .a-knopjes .aan{background:#ffd84a;color:#1d1240}#admin .a-rood{background:#b5304a}#admin p{margin:8px 0;font-weight:400;opacity:.85;max-width:60ch}
#admin textarea{width:100%;height:74px;border-radius:10px;border:2px solid #ffffff40;background:#120a2c;color:#fff;font:13px/1.4 ui-monospace,monospace;padding:8px;-webkit-user-select:text;user-select:text}`;
const lees = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, zet = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch (e) { return false; } };

export function createAdmin({ meta, ui, sfx, pas, omhoog }) {
  let el = null, tab = 'Flight', veld = ''; ui.on('reset', () => zet(KOPIE, null));      // alles gewist: dan ook de kopie van je oude voortgang
  const zeg = (t) => { ui.toast(t); const n = document.querySelector('#ui .toasts').lastChild, b = el.querySelector('.toasts'); b.textContent = ''; b.append(n); };      // het admin-menu ligt over #ui heen
  const naam = (id) => (B.HELPERS.find((h) => h.id === id) || {}).naam || id;
  const toon = (v, s) => s === S ? v.toFixed(1) + ' s' : '×' + (Math.round(v * 100) / 100);
  const rij = ([k, n, u, , , , s]) => `<div class="a-rij${REGEL[k] !== STD[k] ? ' anders' : ''}" data-k="${k}"><div class="n">${n}${u ? `<small>${u}</small>` : ''}</div><button class="nul" data-a="nul:${k}">reset</button><button class="st" data-a="min:${k}" aria-label="${n} lower">−</button><div class="w">${toon(REGEL[k], s)}</div><button class="st" data-a="plus:${k}" aria-label="${n} higher">+</button></div>`;
  const knopje = (a, t, c = '') => `<button data-a="${a}" class="${c}">${t}</button>`;
  const lijst = () => `<h3>Tap a helper to switch it on or off</h3><div class="a-knopjes">${B.HELPERS.map((h) => knopje('uit:' + h.id, h.naam, isUit(h.id) ? 'uit' : '')).join('')}</div><h3>Only send this one, to test it</h3><div class="a-knopjes">${knopje('alleen:', 'All of them', REGEL.alleen ? '' : 'aan')}${B.HELPERS.map((h) => knopje('alleen:' + h.id, h.naam, REGEL.alleen === h.id ? 'aan' : '')).join('')}</div>`;
  const cheats = () => `<h3>Start in level (next launch)</h3><div class="a-knopjes">${[1, 2, 3, 4, 5].map((n) => knopje('begin:' + n, 'Level ' + n, Math.max(1, REGEL.begin) === n ? 'aan' : '')).join('')}</div>
    <h3>While flying</h3><div class="a-knopjes">${knopje('god', 'Never slow down: ' + (REGEL.god ? 'on' : 'off'), REGEL.god ? 'aan' : '')}</div>
    <h3>The moon: how often did you hit it?</h3><div class="a-knopjes">${[[0, 'Never'], [5, '5 times'], [9, '9 times'], [10, '10: lava'], [15, '15 times'], [19, '19 times'], [20, '20: red'], [21, '21: gone']].map(([n, t]) => knopje('maan:' + n, t, meta.state.totaal.maan === n ? 'aan' : '')).join('')}${knopje('omhoog', 'Shoot me up now')}</div>
    <h3>Give me</h3><div class="a-knopjes">${knopje('geef:100000', '+100,000 cash')}${knopje('geef:10000000', '+10 million')}${knopje('geef:1000000000', '+1 billion')}${knopje('ei', '+5 eggs')}${knopje('kleren', 'All clothes')}${knopje('hulp', 'All helpers')}${knopje('half', 'Half the upgrades')}${knopje('max', 'All upgrades')}${knopje('open', 'All shrooms eaten through')}</div>
    <h3>Take away</h3><div class="a-knopjes">${knopje('dicht', 'Close all shrooms')}${knopje('kaal', 'No upgrades')}${knopje('blut', 'No cash')}</div>
    <h3>My real progress</h3>${lees(KOPIE) ? `<p>Your real progress is stored safely. Put it back when you are done testing.</p><div class="a-knopjes">${knopje('echt', 'Put my real progress back', 'aan')}</div>` : '<p>Your progress is copied first as soon as you use Give me or Take away. You can always put it back here.</p>'}
    <h3>Share your settings</h3><p>Copy this text and send it to Claude, so these settings can become the real game. You can also paste a text here.</p><textarea spellcheck="false" aria-label="Settings text"></textarea><div class="a-knopjes" style="margin-top:8px">${knopje('kopie', 'Copy')}${knopje('plak', 'Use this text')}${knopje('alles', 'All settings back to normal', 'a-rood')}</div>`;
  let zeker = false;
  const reset = () => zeker ? `<h3>Are you sure?</h3><p>Cash, upgrades, helpers, eggs, shrooms, goals and your record are gone, and all admin settings go back to normal. This can't be undone.</p><div class="a-knopjes">${knopje('resetnee', 'No, keep it')}${knopje('resetja', 'Yes, reset everything', 'a-rood')}</div>`
    : `<h3>Start all over</h3><p>As if you just installed the game: progress and admin settings both go back to zero.</p><div class="a-knopjes">${knopje('resetvraag', 'Reset everything', 'a-rood')}</div><h3>Only the settings</h3><p>Your cash, upgrades and shrooms stay as they are.</p><div class="a-knopjes">${knopje('alles', 'All settings back to normal')}</div>`;
  function teken() {
    const L = el.querySelector('.a-lijf'), y = L.scrollTop, k = el.querySelector('.a-kop'), kx = k.scrollLeft;
    k.innerHTML = Object.keys(TABS).map((t) => knopje('tab:' + t, t, t === tab ? 'aan' : '')).join('') + knopje('klaar', 'Done', 'dicht'); k.scrollLeft = kx;
    L.innerHTML = TABS[tab].map((r) => r === 'LIJST' ? lijst() : r === 'CHEATS' ? cheats() : r === 'RESET' ? reset() : rij(r)).join(''); L.scrollTop = y;
    const t = L.querySelector('textarea'); if (t) { t.value = veld || JSON.stringify(anders()); t.oninput = () => { veld = t.value; }; }
  }
  const bewaarEcht = () => { if (!lees(KOPIE)) zet(KOPIE, JSON.stringify(meta.state)); };
  const cheat = (f) => { bewaarEcht(); f(meta.state); meta.load(JSON.parse(JSON.stringify(meta.state))); meta.save(); };
  const reg = (k) => Object.values(TABS).flat().find((r) => r[0] === k);
  const stap = (k, d) => { const r = reg(k), v = Math.round((REGEL[k] + d * r[5]) / r[5]) * r[5]; zetRegel(k, Math.round(Math.max(r[3], Math.min(r[4], v)) * 100) / 100); };
  const DOE = {
    resetvraag() { zeker = true; }, resetnee() { zeker = false; }, resetja() { wisRegel(); zet(KOPIE, null); meta.reset(); location.reload(); return true; },
    tab(t) { zeker = false; tab = t; veld = ''; el.querySelector('.a-lijf').scrollTop = 0; }, klaar: () => sluit(), nul(k) { zetRegel(k, STD[k]); }, min(k) { stap(k, -1); }, plus(k) { stap(k, 1); },
    uit(id) { const l = REGEL.uit ? REGEL.uit.split(',') : [], i = l.indexOf(id); i < 0 ? l.push(id) : l.splice(i, 1); zetRegel('uit', l.join(',')); if (REGEL.alleen === id) zetRegel('alleen', ''); },
    alleen(id) { zetRegel('alleen', id); if (id && isUit(id)) zetRegel('uit', REGEL.uit.split(',').filter((x) => x !== id).join(',')); },
    begin(n) { if (+n > 1) bewaarEcht(); zetRegel('begin', +n > 1 ? +n : 0); }, god() { zetRegel('god', REGEL.god ? 0 : 1); },
    maan(n) { cheat((s) => { s.totaal.maan = +n; }); zeg('Counts from your next launch.'); }, omhoog() { if (omhoog()) { zeg('Hold on!'); sluit(); } else zeg('Launch first.'); return true; },
    geef(n) { cheat((s) => { s.munten += +n; }); }, ei() { cheat((s) => { s.eieren += 5; }); }, kleren() { cheat((s) => { s.kast = KLEDING.map((k) => k.id); }); zeg('The whole wardrobe is open!'); }, hulp() { cheat((s) => { for (const h of B.HELPERS) s.hulp[h.id] = Math.max(1, s.hulp[h.id]); }); },
    half() { cheat((s) => { for (const u of B.UPGRADES) s.upgrades[u.id] = Math.ceil(u.max / 2); }); }, max() { cheat((s) => { for (const u of B.UPGRADES) s.upgrades[u.id] = u.max; for (const h of B.HELPERS) s.hulp[h.id] = B.HELPER_MAX; }); },
    open() { bewaarEcht(); B.GATES.forEach((g, i) => meta.setPoortHp(i, 0)); meta.save(); }, dicht() { bewaarEcht(); B.GATES.forEach((g, i) => meta.setPoortHp(i, null)); meta.save(); },
    kaal() { cheat((s) => { for (const u of B.UPGRADES) s.upgrades[u.id] = 0; for (const h of B.HELPERS) s.hulp[h.id] = h.start; }); }, blut() { cheat((s) => { s.munten = 0; }); },
    echt() { const r = lees(KOPIE); if (!r) return; try { meta.load(JSON.parse(r)); meta.save(); zet(KOPIE, null); zetRegel('begin', 0); zeg('Your real progress is back!'); } catch (e) {} },
    kopie() { const t = el.querySelector('textarea'); t.focus(); t.select(); const ok = () => zeg('Copied!'); const oud = () => { try { if (document.execCommand('copy')) ok(); } catch (e) {} }; if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(ok, oud); else oud(); return true; },
    plak() { let r; try { r = JSON.parse(el.querySelector('textarea').value); } catch (e) {} if (!r || typeof r !== 'object') { zeg('That text is not right.'); return true; } wisRegel(); for (const k in r) { const q = reg(k); zetRegel(k, q && typeof r[k] === 'number' ? Math.max(q[3], Math.min(q[4], r[k])) : r[k]); } veld = ''; zeg('Settings used!'); },
    alles() { wisRegel(); veld = ''; zeg('Everything is back to normal.'); },
  };
  function maak() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    el = document.createElement('div'); el.id = 'admin'; el.hidden = true; el.innerHTML = '<div class="a-kop"></div><div class="a-lijf"></div><div class="toasts" style="pointer-events:none"></div>'; document.body.appendChild(el);
    for (const e of ['pointerdown', 'pointerup', 'pointermove']) el.addEventListener(e, (x) => x.stopPropagation());
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; const [a, ...x] = b.dataset.a.split(':'); if (sfx) sfx.play('klik'); const hou = DOE[a](x.join(':')); bewaarRegel(); if (!hou && !el.hidden) teken(); });
    addEventListener('snufterug', (e) => { if (!el.hidden) { e.preventDefault(); sluit(); } });
  }
  function open() { if (!el) maak(); zet(GEBRUIKT, '1'); ui.admin = true; veld = ''; zeker = false; el.hidden = false; teken(); }
  function sluit() { el.hidden = true; bewaarRegel(); pas(); if (ui.scherm === 'pauze') return; ui.show(ui.scherm || 'titel'); }
  return { open, sluit, gebruikt: () => !!lees(GEBRUIKT) };
}
