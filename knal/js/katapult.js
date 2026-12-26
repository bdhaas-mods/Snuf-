// katapult.js — het begin van elke vlucht: de grote houten katapult met elastieken in de tuin van Snuf, en de tuin zelf (hek, brievenbus, moestuin).
import * as THREE from 'three';
import { builder, Rig } from './artkit.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
/** toppen van de vork (voor = dichtbij) en het zitje in rust */
export const KAT = { V: [0.55, 3.15], A: [1.75, 3.42], Z: [-0.25, 2.12] };
const HOUT = 0xb9713a, HOUT2 = 0x8a4a28, LEER = 0x7a3b24, ELA = 0xff4d5e, KO = 0xffc94a;
let _kg = null, _tg = null;
export function createKatapult() {
  const { V, A, Z } = KAT, N = { achter: [null, 0, 0, 0], bandA: [null, A[0], A[1] - 0.12, -0.55], leer: [null, Z[0], Z[1], 0], bandV: [null, V[0], V[1] - 0.12, 0.55], paal: [null, 0, 0, 0] }, B = Rig.bones(N);
  if (!_kg) {
    const b = builder();
    b.tube(HOUT, [[1.12, 0, 0, 0.36], [1.10, 0.7, 0, 0.29], [1.12, 1.45, 0, 0.27]], { b: B.achter, g: 0.4, seg: 10 }); b.tube(HOUT2, [[1.12, 1.35, -0.05, 0.24], [1.42, 2.1, -0.4, 0.20], [A[0], A[1] + 0.22, -0.55, 0.17]], { b: B.achter, g: 0.4, seg: 9 });
    b.tube(HOUT, [[1.12, 1.3, 0.05, 0.25], [0.82, 2.0, 0.4, 0.21], [V[0], V[1] + 0.22, 0.55, 0.18]], { b: B.paal, g: 0.4, seg: 9 });
    for (const [x, y, z, r, w] of [[1.12, 1.18, 0, 0.33, 'achter'], [V[0] + 0.05, V[1] - 0.12, 0.55, 0.25, 'paal'], [A[0] - 0.03, A[1] - 0.12, -0.55, 0.24, 'achter']]) for (const d of [-0.09, 0.03, 0.15]) b.add(new THREE.TorusGeometry(r, 0.065, 6, 16), 0xf3dfb0, { b: B[w], p: [x, y + d, z], r: [Math.PI / 2, 0, 0], g: 0.2 });
    for (const [x, z, s] of [[0.55, 0.45, 0.34], [1.72, 0.4, 0.30], [1.15, 0.62, 0.36], [0.4, -0.2, 0.25]]) b.ell(0x9a8fc0, [x, 0.13, z], [s, s * 0.66, s * 0.8], { b: B.achter, g: 0.4 });
    for (const [k, z] of [['bandA', -0.55], ['bandV', 0.55]]) { const g = new THREE.BoxGeometry(1, 0.13, 0.10); g.translate(0.5, 0, 0); b.add(g, ELA, { b: B[k], p: [N[k][1], N[k][2], z], g: 0.5 }); }
    b.add(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), LEER, { b: B.leer, p: [Z[0], Z[1] + 0.12, 0], s: [0.62, 0.42, 0.55], g: 0.5 });
    _kg = b.build(); _kg.userData.soort = 'katapult';
  }
  const rig = new Rig(_kg, N), root = new THREE.Group(); root.add(rig.root); const n = rig.n;
  let pull = 0, ang = 0.8, ox = 0, oy = 0, vx = 0, vy = 0, los = true, tx = 0, ty = 0, axis = Math.PI / 2;
  const self = { root, rig, get axis() { return axis; }, get pull() { return pull; }, action: 'klaar', setAction() {},
    setPull(p, a = ang) { pull = clamp(p, 0, 1); ang = a; los = pull <= 0.001 && los; if (pull > 0.001) los = false; tx = -Math.cos(a) * 2.5 * pull; ty = Math.max(0.5 - Z[1], -Math.sin(a) * 1.9 * pull); },
    release() { if (!los) { los = true; vx = -ox * 26; vy = -oy * 26; } pull = 0; tx = ty = 0; },
    seat(out) { const sc = root.scale.x; return out.set(root.position.x + (Z[0] + ox) * sc, root.position.y + (Z[1] + oy - 0.16) * sc, root.position.z); },
    update(dt, t) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.02); q -= h; self.stap(h, t); } while (q > 1e-4); },
    stap(dt, t) {
      if (los) { vx += (-ox * 620 - vx * 9) * dt; vy += (-oy * 620 - vy * 9) * dt; ox = clamp(ox + vx * dt, -3, 1.6); oy = clamp(oy + vy * dt, -1.7, 1.2); } else { ox = damp(ox, tx, 45, dt); oy = damp(oy, ty, 45, dt); vx = vy = 0; }
      const tr = Math.sin(t * 62) * 0.016 * pull * pull; rig.rest(); n.leer.x = ox + tr; n.leer.y = oy + 0.02 * Math.sin(t * 2.4) * (1 - pull); axis = Math.PI / 2 + 0.30 * pull; n.leer.rz = (axis - Math.PI / 2) * 1.2 + clamp(-vy * 0.01, -0.3, 0.3);
      for (const [k, T, d] of [['bandV', V, 0.42], ['bandA', A, 0.30]]) { const x = Z[0] + n.leer.x + d - T[0], y = Z[1] + n.leer.y + 0.12 - (T[1] - 0.12), l = Math.hypot(x, y); n[k].rz = Math.atan2(y, x); n[k].sx = Math.max(0.05, l); n[k].sy = clamp(1.35 - l * 0.16, 0.62, 1.3); }
      n.paal.rz = -ox * 0.012; rig.apply();
    }, dispose() { root.parent?.remove(root); rig.dispose(); } };
  self.update(0.016, 0); return self;
}
/** de tuin achter de katapult: staat stil, dus één keer opgebouwd */
export function createTuin() {
  const N = { grond: [null, 0, 0, 0], vlag: [null, -3.35, 1.55, 0] }, B = Rig.bones(N);
  if (!_tg) {
    const b = builder(), z = -1.5, plank = (x, h, k) => { const g = new THREE.BoxGeometry(0.40, h, 0.10); g.translate(0, h / 2, 0); b.add(g, k, { b: 0, p: [x, 0, z], r: [0, 0, 0.03 * Math.sin(x * 7)], g: 0.3 }); b.add(new THREE.ConeGeometry(0.285, 0.26, 4).rotateY(Math.PI / 4), k, { b: 0, p: [x, h + 0.12, z], s: [1, 1, 0.3], g: 0.3 }); };
    for (let i = 0; i < 13; i++) { const x = -6.6 + i * 0.56; if (x > -4.4 && x < -3.0) continue; plank(x, 1.05 + 0.10 * Math.sin(i * 2.3), i % 2 ? 0xfff0d2 : 0xf3dcb4); } for (const y of [0.38, 0.82]) { const g = new THREE.BoxGeometry(2.4, 0.13, 0.07); b.add(g, 0xd9b98a, { b: 0, p: [-5.65, y, z - 0.08] }); const g2 = new THREE.BoxGeometry(3.4, 0.13, 0.07); b.add(g2, 0xd9b98a, { b: 0, p: [-1.45, y, z - 0.08] }); }
    b.tube(HOUT2, [[-3.75, 0, -1.2, 0.10], [-3.75, 1.3, -1.2, 0.09]], { b: 0 }); b.add(new THREE.BoxGeometry(0.85, 0.50, 0.45), 0xff4d5e, { b: 0, p: [-3.75, 1.50, -1.2], g: 0.6 }); b.add(new THREE.BoxGeometry(0.09, 0.42, 0.06), KO, { b: B.vlag, p: [-3.35, 1.72, -0.95] });
    for (const [x, h, k] of [[-2.55, 0.95, 0xff9a2e], [-2.05, 1.25, 0xff5fa8], [2.75, 0.80, 0xffd84a], [3.3, 1.05, 0xff5fa8]]) { b.tube(0x2f9a55, [[x, 0, -0.9, 0.06], [x + 0.05, h, -0.9, 0.05]], { b: 0, seg: 6 }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; b.ell(k, [x + 0.05 + Math.cos(a) * 0.17, h + Math.sin(a) * 0.17, -0.88], [0.12, 0.12, 0.05], { b: 0 }); } b.ell(0x7a3b24, [x + 0.05, h, -0.83], [0.11, 0.11, 0.05], { b: 0 }); }
    _tg = b.build(); _tg.userData.soort = 'tuin';
  }
  const rig = new Rig(_tg, N), root = new THREE.Group(); root.add(rig.root); return { root, rig, update(dt, t) { rig.rest(); rig.n.vlag.rz = 0.05 * Math.sin(t * 2); rig.apply(); }, dispose() { rig.dispose(); } };
}
