// film.js — het toneel voor getekende filmpjes in het spel: plaatjes met licht en schaduw, trekpoppen, slagschaduwen, camera met diepte, gloed en tekst. Alles live op één canvas.
import { Pen, TEK, INK } from './p2.js';
export const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, k) => a + (b - a) * k, gok = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
/** vloeiend van 0 naar 1 tussen a en b */
export const sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
/** schiet een tikje door en veert terug */
export const veer = (a, b, x, k = 1.7) => { x = clamp((x - a) / (b - a)); return x <= 0 ? 0 : x >= 1 ? 1 : 1 + (k + 1) * (x - 1) ** 3 + k * (x - 1) ** 2; };
export const uit3 = (a, b, x) => 1 - (1 - clamp((x - a) / (b - a))) ** 3, in2 = (a, b, x) => clamp((x - a) / (b - a)) ** 2;
/** sleutelwaarden: baan(t, [[0, 1], [2, 5], …]) loopt vloeiend van punt naar punt */
export const baan = (t, k) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) return lerp(k[i - 1][1], k[i][1], sst(k[i - 1][0], k[i][0], t)); return k[k.length - 1][1]; };
const doek = (w, h) => { const q = document.createElement('canvas'); q.width = Math.max(1, Math.ceil(w)); q.height = Math.max(1, Math.ceil(h)); return q; };

export class Film {
  constructor(cv, VH = 9) { this.cv = cv; this.hoofd = this.c = cv.getContext('2d'); this.VH = VH; this.sc = doek(8, 8); this.sx = this.sc.getContext('2d'); this.sil = false; this.t = 0; this.pl = new Map(); this.wacht = []; this.gl = new Map(); }
  maat(w, h, d, houd) { this.cv.width = Math.round(w * d); this.cv.height = Math.round(h * d); this.S = this.cv.height / this.VH; this.vb = this.cv.width / this.S; this.sc.width = Math.ceil(this.cv.width / 2); this.sc.height = Math.ceil(this.cv.height / 2); if (!houd) { this.pl.clear(); this.vig = null; } }
  // ---------- plaatjes ----------
  /** f(P) → plaatje op maat. o.k = grootte waarop hij gebruikt wordt; o.rand = [kleur, dx, dy, sterkte] randlicht van die kant; o.voet = schaduw onderin (0..1); o.zij = [kleur, dx, dy, a] vormschaduw aan de andere kant */
  prent(f, o = {}) {
    const m = new Pen(null, true); f(m); let [x0, y0, x1, y1] = o.vak || m.b; x0 -= 0.05; y0 -= 0.05; x1 += 0.05; y1 += 0.05; if (o.breed) { x0 = Math.max(x0, -o.breed); x1 = Math.min(x1, o.breed); } const mx = o.max || 2700; const s = Math.min(this.S * (o.k || 1), mx / (x1 - x0), mx / (y1 - y0)), q = doek((x1 - x0) * s, (y1 - y0) * s), x = q.getContext('2d'); x.setTransform(s, 0, 0, -s, -x0 * s, y1 * s); f(new Pen(x, false)); x.setTransform(1, 0, 0, 1, 0, 0);
    const strook = (kl, dx, dy, a) => { const r = doek(q.width, q.height), y = r.getContext('2d'); const L = Math.hypot(dx, dy) || 1, i = o.inkt ?? 0.045, ix = dx / L * i, iy = dy / L * i; y.drawImage(q, -ix * s, iy * s); y.globalCompositeOperation = 'destination-out'; y.drawImage(q, -(dx + ix) * s, (dy + iy) * s); y.globalCompositeOperation = 'source-in'; y.fillStyle = kl; y.fillRect(0, 0, r.width, r.height); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = a; x.drawImage(r, 0, 0); x.globalAlpha = 1; };
    if (o.zij) strook(...o.zij); if (o.voet) { const g = x.createLinearGradient(0, q.height, 0, q.height * 0.35); g.addColorStop(0, `rgba(38,12,92,${o.voet})`); g.addColorStop(1, 'rgba(38,12,92,0)'); x.globalCompositeOperation = 'source-atop'; x.fillStyle = g; x.fillRect(0, 0, q.width, q.height); } if (o.rand) strook(...o.rand);
    return { q, x0, y0, x1, y1, s };
  }
  /** plaatje met een naam: pas getekend als het nodig is (of alvast, zie vooruit) */
  p(naam, f, o) { let r = this.pl.get(naam); if (!r) { r = this.prent(f, o); this.pl.set(naam, r); } return r; }
  zet(p, x = 0, y = 0, o = {}) {
    const c = this.c; c.save(); c.translate(x, y); if (o.rz) { c.translate(o.px || 0, o.py || 0); c.rotate(o.rz); c.translate(-(o.px || 0), -(o.py || 0)); } const s = o.s ?? 1; c.scale(s * (o.sx ?? 1), s * (o.sy ?? 1)); if (o.a !== undefined) c.globalAlpha *= o.a; this.plak(p); c.restore();
  }
  plak(p) { const c = this.c; let q = p.q; if (this.meet && !this.sil) { const m = c.getTransform(), r = Math.hypot(m.a, m.b) / p.s; if (r > (p.mr || 0)) p.mr = r; } if (this.sil) { if (!p.sil) { const k = 0.6, r = p.sil = doek(p.q.width * k, p.q.height * k), y = r.getContext('2d'); y.drawImage(p.q, 0, 0, r.width, r.height); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#1a0a4a'; y.fillRect(0, 0, r.width, r.height); } q = p.sil; } c.scale(1, -1); c.drawImage(q, p.x0, -p.y1, p.x1 - p.x0, p.y1 - p.y0); c.scale(1, -1); }
  // ---------- camera ----------
  cam(x, y, z = 1, rz = 0) { this.k = { x, y, z, rz }; this.zicht(1); }
  /** diepte: 1 = waar de poppetjes staan, 0 = oneindig ver, > 1 = vlak voor de lens */
  zicht(d = 1, ctx = this.hoofd, f = 1) { const { x, y, z, rz } = this.k, Z = this.S * (1 + (z - 1) * (d < 1 ? 0.25 + 0.75 * d : d)) * f, c = ctx, X = x * d, Y = this.VH / 2 + (y - this.VH / 2) * d; c.setTransform(1, 0, 0, 1, 0, 0); c.translate(this.cv.width * f / 2, this.cv.height * f / 2); c.rotate(rz * d); c.scale(Z, -Z); c.translate(-X, -Y); this.d = d; }
  /** slagschaduwen: teken() zet de poppetjes, elk via schaduwVan */
  schaduwen(teken, a = 0.42, kleur) { const y = this.sx; y.setTransform(1, 0, 0, 1, 0, 0); y.clearRect(0, 0, this.sc.width, this.sc.height); this.zicht(this.d, y, this.sc.width / this.cv.width); this.c = y; this.sil = true; teken(); this.sil = false; const c = this.c = this.hoofd; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a * 0.6; c.globalCompositeOperation = 'multiply'; c.imageSmoothingEnabled = true; const b = this.S * 0.035; for (const [i, j] of [[-b, 0], [b, b * 0.6]]) c.drawImage(this.sc, i, j, this.cv.width, this.cv.height);      // twee keer, iets verschoven: een zachte rand
 c.restore(); }
  /** leg wat f tekent plat op de grond (y = grond); kx = scheefte, ky = lengte */
  plat(y, kx, ky, f) { const c = this.c; c.save(); c.translate(0, y); c.transform(1, 0, kx, ky, 0, 0); c.translate(0, -y); f(); c.restore(); }
  // ---------- licht ----------
  gloed(x, y, r, kleur, a = 1, ry = r) { let g = this.gl.get(kleur); if (!g) { g = doek(128, 128); const q = g.getContext('2d'), v = q.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [s, b] of [[0, 1], [0.18, 0.72], [0.45, 0.28], [0.75, 0.07], [1, 0]]) v.addColorStop(s, `rgba(${kleur},${b})`); q.fillStyle = v; q.fillRect(0, 0, 128, 128); this.gl.set(kleur, g); } if (a <= 0.004) return; const c = this.c; c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.drawImage(g, x - r, y - ry, r * 2, ry * 2); c.restore(); }
  /** laag kleur over het hele beeld */
  tint(kleur, a = 1, soort = 'multiply') { const c = this.hoofd; if (a <= 0.003) return; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = soort; c.globalAlpha = a; c.fillStyle = kleur; c.fillRect(0, 0, this.cv.width, this.cv.height); c.restore(); }
  /** verloop van boven naar onder over het hele beeld: [[plek, kleur], …] */
  verloop(st, a = 1, soort = 'source-over', liggend = false) { const c = this.hoofd; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); const g = liggend ? c.createLinearGradient(0, 0, this.cv.width, 0) : c.createLinearGradient(0, 0, 0, this.cv.height); for (const [p, k] of st) g.addColorStop(p, k); c.globalAlpha = a; c.globalCompositeOperation = soort; c.fillStyle = g; c.fillRect(0, 0, this.cv.width, this.cv.height); c.restore(); }
  vignet(a = 0.6) { if (!this.vig) { const w = 256, h = Math.round(256 * this.cv.height / this.cv.width), q = this.vig = doek(w, h), x = q.getContext('2d'); x.scale(1, h / w); const g = x.createRadialGradient(w / 2, w / 2, w * 0.30, w / 2, w / 2, w * 0.74); g.addColorStop(0, 'rgba(14,4,44,0)'); g.addColorStop(0.55, 'rgba(14,4,44,.30)'); g.addColorStop(1, 'rgba(14,4,44,1)'); x.fillStyle = g; x.fillRect(0, 0, w, w); } const c = this.hoofd; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a; c.drawImage(this.vig, 0, 0, this.cv.width, this.cv.height); c.restore(); }
  // ---------- losse lijnen (armen, touw) ----------
  /** arm of been van a naar b met een buiging, in de stijl van de poppen */
  lid(ax, ay, bx, by, bocht, dik, kleur, donk, ink = 0.036) { const c = this.c, mx = (ax + bx) / 2 - (by - ay) * bocht, my = (ay + by) / 2 + (bx - ax) * bocht, l = (w, k, dx = 0, dy = 0) => { c.strokeStyle = k; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(ax + dx, ay + dy); c.quadraticCurveTo(mx + dx, my + dy, bx + dx, by + dy); c.stroke(); }; if (this.sil) return l(dik, '#1a0a4a'); l(dik + ink * 2.2, INK); l(dik, donk); l(dik * 0.62, kleur, -dik * 0.13, dik * 0.13); }
  touw(p, dik, kleur) { const c = this.c; c.strokeStyle = this.sil ? '#1a0a4a' : kleur; c.lineWidth = dik; c.lineCap = c.lineJoin = 'round'; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
  // ---------- tekst ----------
  letters(s, x, y, h, kleur = '#ffffff', o = {}) { const c = this.c; c.save(); c.translate(x, y); if (o.rz) c.rotate(o.rz); c.scale(o.s ?? 1, -(o.s ?? 1)); c.globalAlpha *= o.a ?? 1; c.font = `400 ${h}px Knal, Tekst, sans-serif`; c.textAlign = o.links ? 'left' : 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = h * 0.30; c.strokeStyle = 'rgba(16,6,44,.55)'; c.strokeText(s, h * 0.05, h * 0.16); c.strokeStyle = '#1d1240'; c.strokeText(s, 0, h * 0.05); c.fillStyle = kleur; c.fillText(s, 0, 0); c.restore(); }
  /** tekstballon met staartje naar (px, py); k = tijd sinds het begin, l = hoe lang hij blijft */
  ballon(vol, x, y, px, py, k, l = 9, h = 0.46) {
    const c = this.c; c.save(); c.font = `400 ${h}px Knal, Tekst, sans-serif`; const regels = vol.split('\n'), b = Math.max(...regels.map((r) => c.measureText(r.toUpperCase()).width)) / 2 + h * 0.78, H = regels.length * h * 1.12 + h * 0.75, q = veer(0, 0.26, k, 2.2) * (1 - in2(l - 0.14, l, k)); if (q <= 0.01) { c.restore(); return; } c.translate(x, y); c.scale(q, q); const dx = px - x, dy = py - y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, e = Math.max(0, L - 0.12);
    const vak = () => { c.beginPath(); c.roundRect(-b, -H / 2, b * 2, H, H * 0.42); }, n = 0.24, qx = -uy * n, qy = ux * n, m = H * 0.12, staart = () => { c.beginPath(); c.moveTo(ux * m + qx, uy * m + qy); c.quadraticCurveTo(ux * e * 0.6 + qx * 0.7, uy * e * 0.6 + qy * 0.7, ux * e, uy * e); c.quadraticCurveTo(ux * e * 0.6 - qx * 0.2, uy * e * 0.6 - qy * 0.2, ux * m - qx, uy * m - qy); c.closePath(); }, beide = (f) => { vak(); f(); staart(); f(); };
    c.lineJoin = 'round'; c.save(); c.translate(0.07, -0.12); c.globalAlpha *= 0.42; c.fillStyle = c.strokeStyle = '#10062c'; c.lineWidth = 0.16; vak(); c.stroke(); c.fill(); c.restore(); c.strokeStyle = '#1d1240'; c.lineWidth = 0.17; beide(() => c.stroke()); c.fillStyle = '#fffaf0'; beide(() => c.fill()); c.save(); c.beginPath(); c.roundRect(-b, -H / 2, b * 2, H, H * 0.42); c.clip(); c.fillStyle = '#e6d8f2'; c.fillRect(-b, -H / 2, b * 2, H * 0.17); c.restore();
    c.scale(1, -1); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#2a1648'; let nl = Math.ceil(k / 0.030); regels.forEach((r, i) => { const w = r.toUpperCase(), deel = w.slice(0, Math.max(0, nl)); nl -= w.length; const g = c.measureText(w).width; c.textAlign = 'left'; c.fillText(deel, -g / 2, (i - (regels.length - 1) / 2) * h * 1.12 + h * 0.05); }); c.restore();
  }
}

// ---------- trekpop: losse delen, elk aan een botje ----------
export class Pop {
  /** delen = [[botje, f(P)], …] van achter naar voren; draai = { botje: [x, y, ouder?] } het draaipunt; o = opties voor het plaatje */
  constructor(F, naam, delen, draai, o) { this.F = F; this.d = draai; this.D = []; for (const [b, f] of delen) { const l = this.D[this.D.length - 1]; if (l && l.b === b) l.f.push(f); else this.D.push({ b, f: [f] }); } this.D.forEach((q, i) => { q.p = F.prent((P) => { for (const f of q.f) f(P); }, o); }); }
  /** H = { botje: { x, y, r, sx, sy, weg } }; na[botje](c) tekent iets extra's in datzelfde botje; voor[i](c) vóór deel i */
  teken(H = {}, na = {}, voor = {}) { const c = this.F.c; this.D.forEach((q, i) => { if (voor[i]) voor[i](c); const h = H[q.b]; if (h && h.weg) return; c.save(); this.naar(q.b, H); this.F.plak(q.p); if (na[q.b]) na[q.b](c); c.restore(); }); }
  naar(b, H) { const d = this.d[b]; if (!d) return; if (d[2]) this.naar(d[2], H); const h = H[b]; if (!h) return; const c = this.F.c; c.translate(d[0] + (h.x || 0), d[1] + (h.y || 0)); if (h.r) c.rotate(h.r); if (h.sx || h.sy) c.scale(h.sx ?? 1, h.sy ?? 1); c.translate(-d[0], -d[1]); }
}
export { Pen, TEK, INK, doek };
