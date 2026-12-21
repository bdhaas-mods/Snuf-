// lod.js — kleine LOD-hulpjes (perf v34).
//
// clusterDecimate(geo, cell, opts) -> BufferGeometry
//   Snelle vertex-clustering (O(n)): alle vertices in dezelfde rastercel (grootte `cell`, in de eenheden van de geometrie)
//   met (ongeveer) dezelfde kleur, normaal-richting en (optioneel) hetzelfde bot worden één vertex; driehoeken die daardoor
//   instorten verdwijnen. Bedoeld voor verre versies van poppetjes/wezentjes (een paar pixels hoog op een telefoon):
//   kleurgrenzen, harde kanten (normaal-octant) en botten blijven gescheiden, posities en normalen worden gemiddeld,
//   overige attributen (kleur, aMat, skinIndex/skinWeight, uv…) worden gemiddeld (of van de eerste vertex genomen bij
//   integer-attributen). Werkt op geïndexeerde en niet-geïndexeerde geometrie; het resultaat is altijd geïndexeerd.
//   opts: { colorQ = 10 (kleurstappen per kanaal in de sleutel; 0 = kleur niet in de sleutel),
//           normalBins = 6 (6 = dominante as, 27 = fijner, 0 = niet splitsen), keyAttrs = ['skinIndex'] }
import * as THREE from 'three';

export function clusterDecimate(src, cell, opts = {}) {
  const colorQ = opts.colorQ ?? 10, nb = opts.normalBins ?? 6;
  const P = src.attributes.position, N = src.attributes.normal, C = src.attributes.color;
  const n = P.count, inv = 1 / cell;
  const keyAttrs = (opts.keyAttrs || ['skinIndex']).map(k => src.attributes[k]).filter(Boolean);
  const map = new Map(), remap = new Int32Array(n);
  let nc = 0;
  for (let i = 0; i < n; i++) {
    let key = Math.floor(P.getX(i) * inv) + ',' + Math.floor(P.getY(i) * inv) + ',' + Math.floor(P.getZ(i) * inv);
    if (C && colorQ > 0) key += '|' + Math.round(C.getX(i) * colorQ) + ',' + Math.round(C.getY(i) * colorQ) + ',' + Math.round(C.getZ(i) * colorQ);
    if (N && nb === 27) { const x = N.getX(i), y = N.getY(i), z = N.getZ(i); key += '|' + (x > 0.5 ? 2 : x < -0.5 ? 0 : 1) + (y > 0.5 ? 2 : y < -0.5 ? 0 : 1) + (z > 0.5 ? 2 : z < -0.5 ? 0 : 1); }
    else if (N && nb === 6) { const x = N.getX(i), y = N.getY(i), z = N.getZ(i), ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); key += '|' + (ax >= ay && ax >= az ? (x > 0 ? 'a' : 'b') : ay >= az ? (y > 0 ? 'c' : 'd') : (z > 0 ? 'e' : 'f')); }
    for (const a of keyAttrs) key += '|' + a.getX(i);
    let c = map.get(key);
    if (c === undefined) { c = nc++; map.set(key, c); }
    remap[i] = c;
  }
  // attributen middelen per cluster
  const cnt = new Float32Array(nc);
  for (let i = 0; i < n; i++) cnt[remap[i]]++;
  const out = new THREE.BufferGeometry();
  for (const name in src.attributes) {
    const A = src.attributes[name], isz = A.itemSize, arr = A.array;
    const isInt = !(arr instanceof Float32Array);
    const dst = new arr.constructor(nc * isz);
    if (isInt) {
      const set = new Uint8Array(nc);
      for (let i = 0; i < n; i++) { const c = remap[i]; if (set[c]) continue; set[c] = 1; for (let k = 0; k < isz; k++) dst[c * isz + k] = A.getComponent ? A.getComponent(i, k) : arr[i * isz + k]; }
    } else {
      for (let i = 0; i < n; i++) { const c = remap[i]; for (let k = 0; k < isz; k++) dst[c * isz + k] += A.getComponent ? A.getComponent(i, k) : arr[i * isz + k]; }
      for (let c = 0; c < nc; c++) { const w = 1 / cnt[c]; for (let k = 0; k < isz; k++) dst[c * isz + k] *= w; }
      if (name === 'normal') for (let c = 0; c < nc; c++) { const x = dst[c * 3], y = dst[c * 3 + 1], z = dst[c * 3 + 2], l = Math.hypot(x, y, z) || 1; dst[c * 3] = x / l; dst[c * 3 + 1] = y / l; dst[c * 3 + 2] = z / l; }
    }
    out.setAttribute(name, new THREE.BufferAttribute(dst, isz, A.normalized));
  }
  // driehoeken
  const I = src.index, tri = I ? I.count : n, idx = [];
  const seen = new Set();
  for (let t = 0; t < tri; t += 3) {
    const a = remap[I ? I.getX(t) : t], b = remap[I ? I.getX(t + 1) : t + 1], c = remap[I ? I.getX(t + 2) : t + 2];
    if (a === b || b === c || a === c) continue;
    // dubbele driehoeken (zelfde drie clusters, zelfde winding) overslaan
    const lo = Math.min(a, b, c), k = a === lo ? a + ',' + b + ',' + c : b === lo ? b + ',' + c + ',' + a : c + ',' + a + ',' + b;
    if (seen.has(k)) continue; seen.add(k);
    idx.push(a, b, c);
  }
  out.setIndex(nc > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

// telt driehoeken (handig in tests)
export const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---------------------------------------------------------------------------------------------------------------
// Instantie-culling voor STATISCHE InstancedMeshes (dorps-/bosplanten): three.js test alleen de bol om ALLE instanties
// samen, dus een varen-mesh over het hele dorp wordt altijd volledig getekend. InstanceCuller pakt per frame alleen de
// instanties binnen het (iets ruimere) beeld en binnen de mist-afstand in (zelfde draw call, minder driehoeken).
// Herberekent alleen als de camera ~0.75 m bewoog of ~3° draaide (marge in de bol-test vangt die vertraging op).
// Schrijft iemand anders in de instanceMatrix (dynamische mesh), dan schakelt de culler zichzelf blijvend uit.
// ---------------------------------------------------------------------------------------------------------------
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _cv = new THREE.Vector3(), _cd = new THREE.Vector3();
export class InstanceCuller {
  constructor(im) {
    this.im = im; this.n = im.count; this.off = false;
    const g = im.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    this.mat = im.instanceMatrix.array.slice(0, this.n * 16);
    this.col = im.instanceColor ? im.instanceColor.array.slice(0, this.n * 3) : null;
    this.sph = new Float32Array(this.n * 4);
    const c = g.boundingSphere.center, r = g.boundingSphere.radius, m = new THREE.Matrix4(), v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      m.fromArray(this.mat, i * 16); v.copy(c).applyMatrix4(m);
      this.sph[i * 4] = v.x; this.sph[i * 4 + 1] = v.y; this.sph[i * 4 + 2] = v.z; this.sph[i * 4 + 3] = r * m.getMaxScaleOnAxis();
    }
    this.ver = -1; this.lastP = new THREE.Vector3(1e9, 0, 0); this.lastD = new THREE.Vector3(); this.lastFar = 0;
    // kleine planten: tussen fade[0] en fade[1] meter krimpen ze weg in de grond (geen ploppen), daarna niet meer tekenen
    this.fade = null; this.fadeK = 1;
  }
  // camera: na alle camera-aanpassingen van deze frame; maxDist: mist/far
  // portals: optioneel [[Plane×4], …] — alleen instanties die door minstens één opening (raam) te zien zijn
  update(camera, maxDist, force = false, fadeK = 1, portals = null) {
    const im = this.im;
    if (this.off) return;
    if (this.ver >= 0 && im.instanceMatrix.version !== this.ver) { this.disable(); return; }   // iemand anders schrijft erin
    camera.getWorldPosition(_cv); camera.getWorldDirection(_cd);
    if (!force && this.ver >= 0 && _cv.distanceToSquared(this.lastP) < 0.5625 && _cd.dot(this.lastD) > 0.9986 && Math.abs(maxDist - this.lastFar) < 4 && Math.abs(fadeK - this.fadeK) < 0.05) return;
    this.lastP.copy(_cv); this.lastD.copy(_cd); this.lastFar = maxDist; this.fadeK = fadeK;
    const F0 = this.fade ? this.fade[0] * fadeK : 1e9, F1 = this.fade ? this.fade[1] * fadeK : 1e9;
    if (F1 < maxDist) maxDist = F1;
    camera.updateMatrixWorld();
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    const S = this.sph, M = this.mat, dst = im.instanceMatrix.array, C = this.col, dc = C ? im.instanceColor.array : null;
    const pl = _fr.planes, md2 = maxDist * maxDist;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const x = S[i * 4], y = S[i * 4 + 1], z = S[i * 4 + 2], dx = x - _cv.x, dy = y - _cv.y, dz = z - _cv.z, d2 = dx * dx + dy * dy + dz * dz;
      const r = S[i * 4 + 3];
      if (d2 > md2 + r * r + 2 * maxDist * r) continue;
      const rr = -(r + 0.75 + Math.sqrt(d2) * 0.06);
      let vis = true;
      for (let p = 0; p < 6; p++) { const P = pl[p]; if (P.normal.x * x + P.normal.y * y + P.normal.z * z + P.constant < rr) { vis = false; break; } }
      if (!vis) continue;
      if (portals) {
        let ok = false;
        for (let q = 0; q < portals.length && !ok; q++) { const ps = portals[q]; ok = true; for (let p = 0; p < ps.length; p++) { const P = ps[p]; if (P.normal.x * x + P.normal.y * y + P.normal.z * z + P.constant < -r - 0.5) { ok = false; break; } } }
        if (!ok) continue;
      }
      const d = Math.sqrt(d2), f = d > F0 ? (F1 - d) / (F1 - F0) : 1;
      if (f <= 0.02) continue;
      if (f < 1) { const e = f * f * (3 - 2 * f); for (let j = 0; j < 16; j++) dst[k * 16 + j] = j < 12 ? M[i * 16 + j] * e : M[i * 16 + j]; }
      else for (let j = 0; j < 16; j++) dst[k * 16 + j] = M[i * 16 + j];   // altijd kopiëren: plek k kan vorige keer een ander exemplaar hebben gehad
      if (C) { dc[k * 3] = C[i * 3]; dc[k * 3 + 1] = C[i * 3 + 1]; dc[k * 3 + 2] = C[i * 3 + 2]; }
      k++;
    }
    im.count = k;
    im.layers.set(k ? 0 : 31);   // niets over: ook geen (lege) draw call — layer 31 = verborgen (zie main.js perfCull)
    im.instanceMatrix.needsUpdate = true; if (C) im.instanceColor.needsUpdate = true;
    this.ver = im.instanceMatrix.version;
  }
  disable() {   // alles terugzetten zoals het was
    if (this.off) return; this.off = true;
    const im = this.im;
    if (this.ver >= 0 && im.instanceMatrix.version === this.ver) {
      im.instanceMatrix.array.set(this.mat); if (this.col) im.instanceColor.array.set(this.col);
      im.instanceMatrix.needsUpdate = true; if (this.col) im.instanceColor.needsUpdate = true;
    }
    im.count = this.n; im.layers.set(0);
  }
}
// verzamel cullers onder de gegeven wortels (alleen statische, frustum-gecullde meshes met genoeg werk per instantie)
export function collectInstanceCullers(roots, { minCount = 6, minTris = 24, fadeFor = null } = {}) {
  const out = [];
  for (const r of roots) r?.traverse(o => {
    if (!o.isInstancedMesh || !o.frustumCulled || o.count < minCount || o.userData.noInstCull) return;
    const g = o.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (tris < minTris) return;
    const c = new InstanceCuller(o); if (fadeFor) c.fade = fadeFor(o, g.boundingSphere.radius) || null;
    out.push(c);
  });
  return out;
}
