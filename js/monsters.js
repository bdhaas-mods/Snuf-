// monsters.js — "gekke wezenmonstertjes" for Snuf en de Reuzenvogel.
// Five silly magical-jungle creatures built from primitives, with googly eyes that
// follow the player, idle animations, readable telegraphs and squashy death poofs.
//
// API (see CONTRACT.md):
//   MONSTER_TYPES, createMonster(scene, type, spawn, patrol?) -> Monster
//   Monster = { type, pos, radius, height, alive, removed, root, stompable, update(dt,t,ctx), kill(dir?) }
//   ctx = { playerPos, playerAlive, groundHeight(x,z), sparkles, onHitPlayer(monster, dir, dmg), sfx(name) }

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MONSTER_TYPES = ['blob', 'spikeroll', 'bat', 'shroomy', 'spitter'];

const PI = Math.PI, TAU = PI * 2;
const PLAYER_H = 1.1;          // Snuf height
const PLAYER_R = 0.35;         // Snuf radius for contact
const HIT_COOLDOWN = 1.0;
const DEATH_TIME = 0.65;

// ---------------------------------------------------------------------------
// Shared caches (geometries + materials are shared between instances)
// ---------------------------------------------------------------------------
const _geo = new Map();
const _mat = new Map();
function G(key, make) { let g = _geo.get(key); if (!g) { g = make(); _geo.set(key, g); } return g; }
function M(key, make) { let m = _mat.get(key); if (!m) { m = make(); _mat.set(key, m); } return m; }

// Night-friendly standard material: a bit of self-glow so creatures read in the dark.
function toon(color, glow = 0.22, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.55, metalness: 0.0, ...extra });
}
function basic(color, extra = {}) { return new THREE.MeshBasicMaterial({ color, ...extra }); }

// ---------------------------------------------------------------------------
// Static-part merging (performance): parts that never move relative to each other
// are baked once per monster type into ONE geometry with per-vertex colour + emissive,
// drawn with one shared vertex-colour material → far fewer draw calls per monster.
//   toon(c, glow)  → colour c, emissive c*glow   (same lighting model: MeshStandard, roughness .55)
//   basic(c)       → colour 0, emissive c         (unlit look)
//   flatShading    → face normals baked into the geometry
// ---------------------------------------------------------------------------
function vcMat(side = THREE.FrontSide) {
  return M('vc' + side, () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.0, side });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aEmis;\nvarying vec3 vEmis;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = aEmis;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEmis;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmis;');
    };
    m.customProgramCacheKey = () => 'monVC' + side;
    return m;
  });
}
const _mInv = new THREE.Matrix4(), _mRel = new THREE.Matrix4(), _cA = new THREE.Color(), _cE = new THREE.Color();
/**
 * Replace `meshes` (descendants of `parent`) by one merged mesh under `parent`.
 * The merged geometry is cached under `key` (identical for every monster of a type).
 */
function mergeParts(parent, key, meshes, { side = THREE.FrontSide, shadow = false } = {}) {
  parent.updateMatrixWorld(true);
  const geo = G(key, () => {
    _mInv.copy(parent.matrixWorld).invert();
    const parts = [];
    for (const o of meshes) {
      const mat = o.material;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      _mRel.multiplyMatrices(_mInv, o.matrixWorld);
      g.applyMatrix4(_mRel);
      if (mat.flatShading || !g.attributes.normal) g.computeVertexNormals();   // non-indexed → face normals
      const n = g.attributes.position.count, ca = new Float32Array(n * 3), ea = new Float32Array(n * 3);
      if (mat.isMeshBasicMaterial) { _cA.setRGB(0, 0, 0); _cE.copy(mat.color); }
      else { _cA.copy(mat.color); if (mat.emissive) _cE.copy(mat.emissive).multiplyScalar(mat.emissiveIntensity ?? 1); else _cE.setRGB(0, 0, 0); }
      for (let i = 0; i < n; i++) { ca.set([_cA.r, _cA.g, _cA.b], i * 3); ea.set([_cE.r, _cE.g, _cE.b], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      g.setAttribute('aEmis', new THREE.BufferAttribute(ea, 3));
      parts.push(g);
    }
    const out = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    out.computeBoundingSphere();
    return out;
  });
  for (const o of meshes) o.parent && o.parent.remove(o);
  const mesh = new THREE.Mesh(geo, vcMat(side));
  mesh.castShadow = shadow;
  parent.add(mesh);
  return mesh;
}

// Beyond this distance from the player a monster is hidden and its update skipped
// (fog makes it ~invisible there anyway; saves ~10 draw calls per monster).
const CULL_DIST = 72;
function farCulled(m, ctx) {
  const pp = ctx && ctx.playerPos;
  if (!pp || !m.alive) { m.root.visible = true; return false; }
  const dx = pp.x - m.pos.x, dz = pp.z - m.pos.z, d2 = dx * dx + dz * dz;
  const lim = m.root.visible ? CULL_DIST + 4 : CULL_DIST;   // small hysteresis
  const far = d2 > lim * lim;
  m.root.visible = !far;
  return far;
}

// Temp objects (no per-frame allocations)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

const SPARK_COLORS = {
  blob: [0x5fd8ff, 0xff6ad5, 0xffffff, 0x3ff0d0],
  spikeroll: [0xffb03a, 0xff6a3a, 0xfff3a0, 0xff6ad5],
  bat: [0xb18cff, 0x7a4cff, 0xff6ad5, 0xffffff],
  shroomy: [0xff4d6d, 0xfff3a0, 0xffffff, 0xff9ad5],
  spitter: [0xc8ff7a, 0x3ff0d0, 0xfff3a0, 0x7aff9a],
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function lerpAngle(a, b, t) {
  let d = ((b - a + PI) % TAU + TAU) % TAU - PI;
  return a + d * t;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function rand(a, b) { return a + Math.random() * (b - a); }
function safeGround(ctx, x, z) {
  if (!ctx || typeof ctx.groundHeight !== 'function') return 0;
  const h = ctx.groundHeight(x, z);
  return (h === null || h === undefined || Number.isNaN(h)) ? null : h;
}
// Player above a pit, or standing on something well above the terrain (e.g. moving leaf platforms):
// swooping/charging monsters must not start an attack then (knocking Snuf off feels unfair).
function playerUnsafe(ctx) {
  const pp = ctx && ctx.playerPos;
  if (!pp || !ctx || typeof ctx.groundHeight !== 'function') return false;
  const g = ctx.groundHeight(pp.x, pp.z);
  return g === null || g === undefined || Number.isNaN(g) || pp.y > g + 1.5;
}
function sfx(ctx, name) { if (ctx && typeof ctx.sfx === 'function') { try { ctx.sfx(name); } catch (e) { /* ignore */ } } }
function burst(ctx, pos, n, colors) {
  if (ctx && ctx.sparkles && typeof ctx.sparkles.burst === 'function') ctx.sparkles.burst(pos, n, colors);
}
function distXZ(ax, az, bx, bz) { const dx = bx - ax, dz = bz - az; return Math.sqrt(dx * dx + dz * dz); }

// "!" sprite texture (shared)
let _alertTex = null;
function alertTexture() {
  if (_alertTex) return _alertTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffe14d'; g.strokeStyle = '#3a1060'; g.lineWidth = 6;
  g.beginPath(); g.arc(32, 32, 27, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = '#3a1060'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('!', 32, 35);
  _alertTex = new THREE.CanvasTexture(c);
  _alertTex.colorSpace = THREE.SRGBColorSpace;
  return _alertTex;
}
function makeAlertSprite() {
  const mat = M('alert', () => new THREE.SpriteMaterial({ map: alertTexture(), depthTest: false, transparent: true }));
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(0.45); s.visible = false; s.renderOrder = 10;
  return s;
}

// ---------------------------------------------------------------------------
// Googly eyes
// ---------------------------------------------------------------------------
function makeEye(parent, x, y, z, r, angry = false) {
  const eye = new THREE.Group();
  eye.position.set(x, y, z);
  eye.scale.setScalar(r);
  const white = new THREE.Mesh(G('eye', () => new THREE.SphereGeometry(1, 12, 9)),
    M('eyeWhite', () => toon(0xffffff, 0.45, { roughness: 0.25 })));
  eye.add(white);
  // pupil + highlight baked into one mesh (highlight rides along with the pupil)
  const pupil = new THREE.Mesh(G(angry ? 'pupilHL_a' : 'pupilHL', () => {
    const tmp = new THREE.Group();
    const p = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 7), basic(angry ? 0x2a0010 : 0x120818));
    const hl = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), basic(0xffffff));
    hl.scale.setScalar(0.3); hl.position.set(0.35, 0.4, 0.8);
    tmp.add(p, hl);
    const merged = mergeParts(tmp, '__tmp_pupil_' + angry, [p, hl]);
    _geo.delete('__tmp_pupil_' + angry);
    return merged.geometry;
  }), vcMat());
  pupil.scale.set(0.5, 0.5, 0.35);
  pupil.position.z = 0.72;
  eye.add(pupil);
  parent.add(eye);
  return { eye, pupil, r, x: 0, y: 0, vx: 0, vy: 0 };
}

// Track player with a springy (googly) pupil. eyeY = world-ish height of eyes above feet.
function updateEyes(m, ctx, dt, t, eyeY) {
  const eyes = m.eyes; if (!eyes.length) return;
  let tx, ty;
  const pp = ctx && ctx.playerPos;
  const yaw = m.root.rotation.y;
  if (pp) {
    const wx = pp.x - m.pos.x, wz = pp.z - m.pos.z, wy = (pp.y + 0.75) - (m.pos.y + eyeY);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = wx * c - wz * s, lz = wx * s + wz * c;
    const len = Math.sqrt(lx * lx + wy * wy + lz * lz) + 1e-5;
    if (len > 25) { tx = Math.sin(t * 0.7 + m.seed) * 0.4; ty = Math.sin(t * 0.5 + m.seed * 2) * 0.2; }
    else { tx = lx / len; ty = wy / len; if (lz < 0) tx = tx >= 0 ? 0.9 : -0.9; }
  } else { tx = Math.sin(t + m.seed) * 0.4; ty = 0; }
  const L = Math.sqrt(tx * tx + ty * ty), MAXR = 0.55;
  if (L > MAXR) { tx *= MAXR / L; ty *= MAXR / L; }
  // blink
  m.blinkT -= dt;
  let blink = 1;
  if (m.blinkT < 0) { blink = Math.abs(m.blinkT / 0.07 - 1); if (m.blinkT < -0.14) m.blinkT = rand(2, 5); blink = Math.max(0.1, Math.min(1, blink)); }
  const k = 140, damp = 9;
  for (let i = 0; i < eyes.length; i++) {
    const e = eyes[i];
    e.vx += ((tx - e.x) * k - e.vx * damp) * dt;
    e.vy += ((ty - e.y) * k - e.vy * damp) * dt;
    e.x += e.vx * dt; e.y += e.vy * dt;
    const px = clamp(e.x, -0.62, 0.62), py = clamp(e.y, -0.62, 0.62);
    const pz = Math.sqrt(Math.max(0.05, 1 - px * px - py * py)) * 0.72;
    e.pupil.position.set(px * 0.72, py * 0.72, pz);
    e.eye.scale.y = e.r * blink;
  }
}
function jiggleEyes(m, amount) { for (const e of m.eyes) { e.vx += rand(-amount, amount); e.vy += rand(-amount, amount); } }

// ---------------------------------------------------------------------------
// Base monster
// ---------------------------------------------------------------------------
function baseMonster(scene, type, spawn) {
  const root = new THREE.Group();
  root.name = 'monster_' + type;
  root.position.copy(spawn);
  const body = new THREE.Group();        // squash/stretch pivot at feet
  root.add(body);
  scene.add(root);
  const m = {
    type, root, body, scene,
    pos: root.position,                  // feet position (live reference)
    spawn: spawn.clone(),
    radius: 0.5, height: 1, stompable: true,
    alive: true, removed: false,
    eyes: [], seed: Math.random() * 100, blinkT: rand(1, 4),
    hitCd: 0, dying: -1, deathDir: new THREE.Vector3(), hitDir: new THREE.Vector3(),
    lastCtx: null, groundY: spawn.y,
    extras: [],                          // world-space objects to remove on cleanup
  };
  return m;
}

// Contact damage with per-monster cooldown.
function contact(m, ctx, extraR = 0) {
  if (!ctx || !ctx.playerPos || ctx.playerAlive === false || m.hitCd > 0) return false;
  const pp = ctx.playerPos;
  const dx = pp.x - m.pos.x, dz = pp.z - m.pos.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > m.radius + PLAYER_R + extraR) return false;
  if (pp.y > m.pos.y + m.height || pp.y + PLAYER_H < m.pos.y) return false;
  m.hitCd = HIT_COOLDOWN;
  if (d > 1e-4) m.hitDir.set(dx / d, 0, dz / d); else m.hitDir.set(0, 0, 1);
  if (typeof ctx.onHitPlayer === 'function') ctx.onHitPlayer(m, m.hitDir, 1);
  return true;
}

function faceToward(m, x, z, rate, dt) {
  const target = Math.atan2(x - m.pos.x, z - m.pos.z);
  m.root.rotation.y = lerpAngle(m.root.rotation.y, target, 1 - Math.exp(-rate * dt));
}

// Death: immediate alive=false, squash -> spin+shrink -> poof, then remove root.
function makeKill(m) {
  return function kill(dir) {
    if (!m.alive) return;
    m.alive = false;
    m.dying = 0;
    if (dir) { m.deathDir.copy(dir); m.deathDir.y = 0; if (m.deathDir.lengthSq() > 1e-6) m.deathDir.normalize(); }
    const ctx = m.lastCtx;
    _v1.copy(m.pos); _v1.y += m.height * 0.5;
    burst(ctx, _v1, 26, SPARK_COLORS[m.type]);
    sfx(ctx, 'monsterDie');
    jiggleEyes(m, 30);
    if (m.onKill) m.onKill();
  };
}

function updateDeath(m, dt) {
  m.dying += dt;
  const t = m.dying;
  const r = m.root;
  // slide a bit in hit direction
  r.position.x += m.deathDir.x * dt * 2.5 * Math.max(0, 1 - t * 2);
  r.position.z += m.deathDir.z * dt * 2.5 * Math.max(0, 1 - t * 2);
  if (t < 0.15) {
    const k = smooth(t / 0.15);
    r.scale.set(1 + 0.6 * k, 1 - 0.7 * k, 1 + 0.6 * k);
  } else {
    const k = smooth((t - 0.15) / (DEATH_TIME - 0.15));
    const s = (1 - k);
    r.scale.set(1.6 * s + 0.01, (0.3 + 1.0 * Math.sin(k * PI)) * s + 0.01, 1.6 * s + 0.01);
    r.rotation.y += dt * 18;
    r.position.y += dt * 1.2;
  }
  if (t >= DEATH_TIME) {
    _v1.copy(m.pos); _v1.y += 0.3;
    burst(m.lastCtx, _v1, 14, SPARK_COLORS[m.type]);
    cleanup(m);
  }
}

function cleanup(m) {
  if (m.removed) return;
  m.scene.remove(m.root);
  for (const o of m.extras) { if (o.parent) o.parent.remove(o); }
  // per-instance materials only (shared ones stay cached)
  if (m.ownMats) for (const mat of m.ownMats) mat.dispose();
  m.removed = true;
}

// Only the big main mesh casts a shadow (keeps shadow-pass draw calls low on phones).
function enableShadows(mesh) { mesh.castShadow = true; }

// ===========================================================================
// BLOB — wobbly translucent jelly with glowing core, hops toward player
// ===========================================================================
function createBlob(scene, spawn) {
  const m = baseMonster(scene, 'blob', spawn);
  m.radius = 0.5; m.height = 0.85; m.stompable = true;
  const jelly = new THREE.Mesh(G('blobBody', () => new THREE.SphereGeometry(0.5, 16, 12)),
    M('blobBody', () => new THREE.MeshStandardMaterial({
      color: 0x4fe0ff, emissive: 0x1fa0d0, emissiveIntensity: 0.55, roughness: 0.15,
      transparent: true, opacity: 0.72 })));
  jelly.position.y = 0.42; jelly.scale.set(1, 0.85, 1);
  const core = new THREE.Mesh(G('blobCore', () => new THREE.IcosahedronGeometry(0.17, 1)),
    M('blobCore', () => basic(0xff6ad5)));
  core.position.set(0, 0.36, -0.02);
  const coreHalo = new THREE.Mesh(G('blobCore'), M('blobHalo', () => basic(0xff9ae6, { transparent: true, opacity: 0.35, depthWrite: false })));
  coreHalo.scale.setScalar(1.7); core.add(coreHalo);
  // antenna sprout with glowing bulb
  const stalk = new THREE.Group(); stalk.position.set(0.05, 0.86, 0); stalk.rotation.z = -0.3;
  const stalkM = new THREE.Mesh(G('blobStalk', () => new THREE.CylinderGeometry(0.015, 0.025, 0.22, 5, 1, true)), M('blobStalk', () => toon(0x3ff0d0, 0.4)));
  const bulb = new THREE.Mesh(G('blobBulb', () => new THREE.SphereGeometry(0.055, 8, 6)), M('blobBulb', () => basic(0xfff3a0)));
  bulb.position.set(0.0, 0.12, 0); stalk.add(stalkM, bulb);
  // mouth: open grin
  const mouth = new THREE.Mesh(G('blobMouth', () => new THREE.TorusGeometry(0.11, 0.025, 6, 12, PI)), M('dark', () => basic(0x1a0628)));
  mouth.position.set(0, 0.36, 0.44); mouth.rotation.z = PI; mouth.rotation.x = -0.25;
  const tongue = new THREE.Mesh(G('blobTongue', () => new THREE.SphereGeometry(0.05, 8, 6)), M('tongue', () => toon(0xff5a8a, 0.4)));
  tongue.position.set(0.03, 0.3, 0.43); tongue.scale.set(1, 0.6, 0.6);
  m.body.add(jelly, core, stalk, mouth, tongue);
  m.eyes.push(makeEye(m.body, -0.16, 0.58, 0.36, 0.12), makeEye(m.body, 0.17, 0.6, 0.35, 0.14));
  mergeParts(stalk, 'blobStalkM', [stalkM, bulb]);
  mergeParts(m.body, 'blobFaceM', [mouth, tongue]);
  enableShadows(jelly);
  m.core = core; m.stalk = stalk;

  m.state = 'idle'; m.st = 0; m.hopDir = new THREE.Vector3(); m.hopFrom = 0;
  m.kill = makeKill(m);

  m.update = function (dt, t, ctx) {
    m.lastCtx = ctx;
    if (m.removed) return;
    if (!m.alive) { updateDeath(m, dt); return; }
    m.hitCd = Math.max(0, m.hitCd - dt);
    const pp = ctx.playerPos;
    const dP = pp ? distXZ(m.pos.x, m.pos.z, pp.x, pp.z) : 99;
    const gHere = safeGround(ctx, m.pos.x, m.pos.z);
    if (gHere !== null) m.groundY = gHere;
    m.st += dt;
    let sx = 1, sy = 1;
    const w = t * 5 + m.seed;
    switch (m.state) {
      case 'idle': {
        sy = 1 + 0.06 * Math.sin(w); sx = 1 - 0.05 * Math.sin(w);
        m.pos.y = m.groundY;
        if (pp && dP < 10 && ctx.playerAlive !== false && m.st > 0.35) { m.state = 'crouch'; m.st = 0; }
        else if (m.st > 3) { m.state = 'crouch'; m.st = 0; } // lazy random hop in place
        if (pp) faceToward(m, pp.x, pp.z, 3, dt);
        break;
      }
      case 'crouch': { // telegraph: squash down
        const k = smooth(m.st / 0.28);
        sy = 1 - 0.32 * k; sx = 1 + 0.25 * k;
        m.pos.y = m.groundY;
        if (pp) faceToward(m, pp.x, pp.z, 6, dt);
        if (m.st >= 0.28) {
          m.state = 'air'; m.st = 0; m.hopFrom = m.groundY;
          if (pp && dP < 10 && dP > 0.3) m.hopDir.set(pp.x - m.pos.x, 0, pp.z - m.pos.z).normalize();
          else m.hopDir.set(0, 0, 0);
          jiggleEyes(m, 6);
          if (dP < 12) sfx(ctx, 'bounce');
        }
        break;
      }
      case 'air': {
        const T = 0.5, p = clamp(m.st / T, 0, 1);
        const step = 3.0 * dt;
        const nx = m.pos.x + m.hopDir.x * step, nz = m.pos.z + m.hopDir.z * step;
        const gN = safeGround(ctx, m.pos.x + m.hopDir.x * 0.7, m.pos.z + m.hopDir.z * 0.7);
        if (gN !== null && Math.abs(gN - m.groundY) < 1.5) { m.pos.x = nx; m.pos.z = nz; }
        else m.hopDir.set(0, 0, 0);
        const g2 = safeGround(ctx, m.pos.x, m.pos.z); if (g2 !== null) m.groundY = g2;
        const base = m.hopFrom + (m.groundY - m.hopFrom) * p;
        m.pos.y = base + 4 * 0.75 * p * (1 - p);
        sy = 1.18 - 0.2 * p; sx = 0.88 + 0.1 * p;
        if (m.st >= T) { m.state = 'land'; m.st = 0; m.pos.y = m.groundY; jiggleEyes(m, 10); }
        break;
      }
      case 'land': {
        const k = Math.sin(clamp(m.st / 0.3, 0, 1) * PI);
        sy = 1 - 0.35 * k + 0.08 * Math.sin(m.st * 30) * (1 - m.st / 0.3);
        sx = 1 + 0.3 * k;
        m.pos.y = m.groundY;
        if (m.st >= 0.3) { m.state = 'idle'; m.st = 0; }
        break;
      }
    }
    m.body.scale.set(sx, sy, sx);
    m.core.rotation.y += dt * 2; m.core.rotation.x += dt * 1.3;
    const cp = 1 + 0.15 * Math.sin(t * 6 + m.seed);
    m.core.scale.setScalar(cp);
    m.stalk.rotation.z = -0.3 + Math.sin(t * 4 + m.seed) * 0.25;
    updateEyes(m, ctx, dt, t, 0.55);
    contact(m, ctx);
  };
  return m;
}

// ===========================================================================
// SPIKEROLL — spiky rolling armadillo ball (NOT stompable)
// ===========================================================================
function spikeGeometry() {
  const parts = [];
  const N = 26, R = 0.4;
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), n = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), phi = i * 2.39996;
    n.set(Math.cos(phi) * r, y, Math.sin(phi) * r);
    const c = new THREE.ConeGeometry(0.07, 0.2, 5, 1, true);   // base is hidden inside the shell
    c.translate(0, R + 0.07, 0);
    q.setFromUnitVectors(up, n);
    c.applyQuaternion(q);
    parts.push(c);
  }
  const g = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  return g;
}
function createSpikeroll(scene, spawn, patrol) {
  const m = baseMonster(scene, 'spikeroll', spawn);
  m.radius = 0.58; m.height = 1.05; m.stompable = false;
  const roller = new THREE.Group(); roller.position.y = 0.48; m.body.add(roller);
  const shell = new THREE.Mesh(G('spkShell', () => new THREE.IcosahedronGeometry(0.42, 2)), M('spkShell', () => toon(0xff7a3a, 0.25, { flatShading: true })));
  const bands = new THREE.Mesh(G('spkBand', () => new THREE.TorusGeometry(0.425, 0.035, 6, 20)), M('spkBand', () => toon(0x7a2a7a, 0.3)));
  bands.rotation.y = PI / 2;
  const band2 = new THREE.Mesh(G('spkBand'), M('spkBand'));
  band2.rotation.y = PI / 2; band2.rotation.x = 0.6;
  const band3 = new THREE.Mesh(G('spkBand'), M('spkBand'));
  band3.rotation.y = PI / 2; band3.rotation.x = -0.6;
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0xfff08a, emissive: 0xffb02a, emissiveIntensity: 0.9, roughness: 0.4, flatShading: true });
  m.ownMats = [spikeMat];
  const spikes = new THREE.Mesh(G('spkSpikes', spikeGeometry), spikeMat);
  roller.add(shell, bands, band2, band3, spikes);
  const shellM = mergeParts(roller, 'spkRollerM', [shell, bands, band2, band3], { shadow: true });
  // face that does NOT roll (pokes out front)
  const face = new THREE.Group(); face.position.set(0, 0.5, 0.5); m.body.add(face);
  const snout = new THREE.Mesh(G('spkSnout', () => new THREE.SphereGeometry(0.16, 12, 8)), M('spkSnout', () => toon(0xffc9a0, 0.3)));
  snout.scale.set(1.1, 0.8, 1); snout.position.set(0, -0.06, 0.06);
  const nose = new THREE.Mesh(G('spkNose', () => new THREE.SphereGeometry(0.06, 8, 6)), M('spkNose', () => toon(0xff3a7a, 0.6)));
  nose.position.set(0, -0.02, 0.21);
  const mouth = new THREE.Mesh(G('spkMouth', () => new THREE.TorusGeometry(0.06, 0.015, 5, 10, PI)), M('dark', () => basic(0x1a0628)));
  mouth.position.set(0, -0.12, 0.18); mouth.rotation.z = PI;
  face.add(snout, nose, mouth);
  m.eyes.push(makeEye(face, -0.12, 0.1, 0.08, 0.1, true), makeEye(face, 0.12, 0.1, 0.08, 0.1, true));
  // angry brows
  const browG = G('brow', () => new THREE.BoxGeometry(0.16, 0.035, 0.04));
  const browL = new THREE.Mesh(browG, M('dark')); browL.position.set(-0.12, 0.22, 0.12); browL.rotation.z = -0.4;
  const browR = new THREE.Mesh(browG, M('dark')); browR.position.set(0.12, 0.22, 0.12); browR.rotation.z = 0.4;
  face.add(browL, browR);
  mergeParts(face, 'spkFaceM', [snout, nose, mouth, browL, browR]);
  // little feet that patter underneath
  const footG = G('spkFoot', () => new THREE.SphereGeometry(0.08, 8, 6));
  const footM = M('spkFoot', () => toon(0x7a2a7a, 0.3));
  m.feet = [];
  for (let i = 0; i < 2; i++) { const f = new THREE.Mesh(footG, footM); f.scale.set(1, 0.6, 1.3); f.position.set(i ? 0.2 : -0.2, 0.05, 0.05); m.body.add(f); m.feet.push(f); }
  m.roller = roller; m.shellMesh = shellM; m.face = face; m.spikeMat = spikeMat;

  // patrol endpoints
  m.a = new THREE.Vector3(); m.b = new THREE.Vector3();
  if (patrol && patrol.length >= 2) { m.a.copy(patrol[0]); m.b.copy(patrol[1]); }
  else { m.a.copy(spawn).x -= 3.5; m.b.copy(spawn).x += 3.5; }
  m.target = m.b; m.state = 'roll'; m.st = 0; m.speed = 0; m.rage = 0;
  m.kill = makeKill(m);

  m.update = function (dt, t, ctx) {
    m.lastCtx = ctx;
    if (m.removed) return;
    if (!m.alive) { updateDeath(m, dt); return; }
    m.hitCd = Math.max(0, m.hitCd - dt);
    m.st += dt;
    const pp = ctx.playerPos;
    const dP = pp ? distXZ(m.pos.x, m.pos.z, pp.x, pp.z) : 99;
    m.rage += ((dP < 6 ? 1 : 0) - m.rage) * Math.min(1, dt * 3);
    let shake = 0;
    if (m.state === 'roll') {
      const tx = m.target.x - m.pos.x, tz = m.target.z - m.pos.z;
      const d = Math.sqrt(tx * tx + tz * tz);
      const want = 2.4 + 1.8 * m.rage;
      m.speed += (want - m.speed) * Math.min(1, dt * 3);
      if (d < 0.25) { m.state = 'pause'; m.st = 0; }
      else {
        const ux = tx / d, uz = tz / d;
        const step = Math.min(d, m.speed * dt);
        const gA = safeGround(ctx, m.pos.x + ux * 0.8, m.pos.z + uz * 0.8);
        if (gA === null || Math.abs(gA - m.groundY) > 1.2) { m.state = 'pause'; m.st = 0; }
        else {
          m.pos.x += ux * step; m.pos.z += uz * step;
          m.roller.rotation.x += step / 0.48;
          faceToward(m, m.target.x, m.target.z, 8, dt);
        }
      }
    } else { // pause at end: telegraph by shaking + bright spikes, then turn around
      m.speed = 0;
      shake = Math.sin(m.st * 50) * 0.04 * (m.st > 0.3 ? 1 : 0);
      if (m.st > 0.8) { m.target = (m.target === m.b) ? m.a : m.b; m.state = 'roll'; m.st = 0; }
      else if (m.st > 0.3) faceToward(m, m.target === m.b ? m.a.x : m.b.x, m.target === m.b ? m.a.z : m.b.z, 6, dt);
    }
    const g = safeGround(ctx, m.pos.x, m.pos.z);
    if (g !== null) m.groundY = g;
    m.pos.y = m.groundY + Math.abs(Math.sin(m.roller.rotation.x * 2)) * 0.03;
    m.body.position.x = shake;
    m.roller.rotation.z = shake * 3;
    m.spikeMat.emissiveIntensity = 0.7 + 0.5 * m.rage + 0.3 * Math.sin(t * 6 + m.seed) + (m.state === 'pause' ? 0.6 : 0);
    m.face.position.y = 0.5 + Math.sin(t * 8) * 0.015 + (m.state === 'pause' ? 0.04 : 0);
    // feet patter
    const ph = m.roller.rotation.x * 2;
    m.feet[0].position.z = 0.05 + Math.sin(ph) * 0.12; m.feet[0].position.y = 0.05 + Math.max(0, Math.cos(ph)) * 0.05;
    m.feet[1].position.z = 0.05 - Math.sin(ph) * 0.12; m.feet[1].position.y = 0.05 + Math.max(0, -Math.cos(ph)) * 0.05;
    updateEyes(m, ctx, dt, t, 0.6);
    contact(m, ctx);
  };
  return m;
}

// ===========================================================================
// BAT — fluffy purple bat that circles and swoops
// ===========================================================================
function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.1);
  s.quadraticCurveTo(0.3, 0.32, 0.62, 0.18);
  s.lineTo(0.58, -0.05);
  s.quadraticCurveTo(0.5, -0.02, 0.45, -0.14);
  s.quadraticCurveTo(0.36, -0.08, 0.28, -0.18);
  s.quadraticCurveTo(0.18, -0.1, 0.08, -0.16);
  s.lineTo(0, -0.08);
  const g = new THREE.ShapeGeometry(s, 6);
  g.rotateX(-PI / 2);     // lie flat in XZ, wing extends +X
  return g;
}
function fluffGeometry() {
  const parts = [];
  for (let i = 0; i < 14; i++) {
    const y = 1 - (i + 0.5) / 14 * 2, r = Math.sqrt(1 - y * y), phi = i * 2.39996;
    const c = new THREE.IcosahedronGeometry(0.09, 0);
    c.translate(Math.cos(phi) * r * 0.27, y * 0.25, Math.sin(phi) * r * 0.27);
    parts.push(c);
  }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}
function createBat(scene, spawn) {
  const m = baseMonster(scene, 'bat', spawn);
  m.radius = 0.45; m.height = 0.75; m.stompable = true;
  const furM = M('batFur', () => toon(0x8a5cff, 0.3, { flatShading: true }));
  const core = new THREE.Group(); core.position.y = 0.38; m.body.add(core);
  const torso = new THREE.Mesh(G('batBody', () => new THREE.SphereGeometry(0.3, 14, 10)), furM);
  const fluff = new THREE.Mesh(G('batFluff', fluffGeometry), M('batFluff', () => toon(0xb18cff, 0.35, { flatShading: true })));
  const belly = new THREE.Mesh(G('batBelly', () => new THREE.SphereGeometry(0.2, 10, 8)), M('batBelly', () => toon(0xffb0e8, 0.35)));
  belly.position.set(0, -0.06, 0.15); belly.scale.set(1, 1, 0.6);
  core.add(torso, fluff, belly);
  // ears
  const earG = G('batEar', () => new THREE.ConeGeometry(0.1, 0.28, 6));
  const earIn = G('batEarIn', () => new THREE.ConeGeometry(0.055, 0.18, 5));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(earG, furM); ear.position.set(0.15 * sx, 0.3, 0); ear.rotation.z = -0.35 * sx;
    const inner = new THREE.Mesh(earIn, M('batEarIn', () => toon(0xff6ad5, 0.7))); inner.position.set(0, -0.02, 0.04); ear.add(inner);
    core.add(ear);
  }
  // fangs + mouth
  const mouth = new THREE.Mesh(G('batMouth', () => new THREE.TorusGeometry(0.07, 0.018, 5, 10, PI)), M('dark', () => basic(0x1a0628)));
  mouth.position.set(0, -0.04, 0.29); mouth.rotation.z = PI;
  const fangG = G('fang', () => new THREE.ConeGeometry(0.022, 0.07, 4));
  const fangM = M('fang', () => toon(0xffffff, 0.5));
  for (const sx of [-1, 1]) { const f = new THREE.Mesh(fangG, fangM); f.rotation.x = PI; f.position.set(0.04 * sx, -0.1, 0.28); core.add(f); }
  core.add(mouth);
  // wings
  const wingG = G('batWing', wingGeometry);
  const wingM = M('batWing', () => toon(0x7a4cff, 0.55, { side: THREE.DoubleSide }));
  const boneM = M('batBone', () => toon(0xff6ad5, 0.8));
  m.wings = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(0.2 * sx, 0.05, -0.02); pivot.scale.x = sx;
    const w = new THREE.Mesh(wingG, wingM); w.scale.set(1.35, 1, 1.6); pivot.add(w);
    const bone = new THREE.Mesh(G('batBoneG', () => new THREE.CylinderGeometry(0.015, 0.015, 0.75, 4).rotateZ(PI / 2).translate(0.37, 0, -0.1).rotateY(0.25)), boneM);
    pivot.add(bone);
    core.add(pivot); m.wings.push(pivot);
  }
  // tiny feet
  const footG = G('batFoot', () => new THREE.SphereGeometry(0.045, 6, 4));
  for (const sx of [-1, 1]) { const f = new THREE.Mesh(footG, M('batBelly')); f.position.set(0.08 * sx, -0.3, 0); core.add(f); }
  m.eyes.push(makeEye(core, -0.11, 0.08, 0.24, 0.1), makeEye(core, 0.11, 0.08, 0.24, 0.1));
  // everything rigid on the body → one mesh; each wing (+ bone) → one mesh
  const rigid = [];
  core.traverse((o) => { if (o.isMesh && !m.wings.includes(o.parent) && !m.eyes.some((e) => e.eye === o.parent || e.pupil === o)) rigid.push(o); });
  mergeParts(core, 'batBodyM', rigid, { shadow: true });
  m.wings.forEach((pv) => mergeParts(pv, 'batWingM', pv.children.filter((o) => o.isMesh), { side: THREE.DoubleSide }));
  m.core = core;

  m.hover = 2.5; m.ang = Math.random() * TAU; m.circleR = 2.6;
  m.state = 'circle'; m.st = 0; m.cd = rand(0.5, 1.5);
  m.from = new THREE.Vector3(); m.to = new THREE.Vector3(); m.prev = new THREE.Vector3().copy(spawn);
  const g0 = spawn.y; m.groundY = g0;
  m.pos.y = g0 + m.hover;
  m.kill = makeKill(m);

  function circlePoint(out, ctx) {
    const x = m.spawn.x + Math.cos(m.ang) * m.circleR, z = m.spawn.z + Math.sin(m.ang) * m.circleR;
    const g = safeGround(ctx, x, z);
    out.set(x, (g === null ? m.groundY : g) + m.hover + Math.sin(m.ang * 3) * 0.25, z);
    return out;
  }

  m.update = function (dt, t, ctx) {
    m.lastCtx = ctx;
    if (m.removed) return;
    if (!m.alive) { m.wings[0].rotation.z = -0.8; m.wings[1].rotation.z = 0.8; updateDeath(m, dt); return; }
    m.hitCd = Math.max(0, m.hitCd - dt);
    m.st += dt; m.cd -= dt;
    const pp = ctx.playerPos;
    const gH = safeGround(ctx, m.pos.x, m.pos.z); if (gH !== null) m.groundY = gH;
    let flap = 11;
    m.prev.copy(m.pos);
    if (m.state === 'circle') {
      m.ang += dt * 0.9;
      circlePoint(_v1, ctx);
      m.pos.lerp(_v1, 1 - Math.exp(-3 * dt));
      if (pp && ctx.playerAlive !== false && m.cd <= 0 && !playerUnsafe(ctx) && m.pos.distanceTo(pp) < 8.5 && distXZ(m.spawn.x, m.spawn.z, pp.x, pp.z) < 8 + m.circleR) {
        m.state = 'windup'; m.st = 0; jiggleEyes(m, 15);
      }
    } else if (m.state === 'windup') {   // telegraph: rise, shiver, fast flaps, look at player
      flap = 22;
      m.pos.y += dt * 0.9;
      m.pos.x += Math.sin(m.st * 60) * 0.01;
      if (m.st > 0.55 && pp && !playerUnsafe(ctx)) {
        m.state = 'dive'; m.st = 0;
        m.from.copy(m.pos);
        _v2.set(pp.x - m.pos.x, 0, pp.z - m.pos.z); const L = _v2.length() || 1; _v2.multiplyScalar(1 / L);
        m.to.set(pp.x + _v2.x * 1.8, pp.y + 0.35, pp.z + _v2.z * 1.8);
        sfx(ctx, 'whoosh');
      } else if (m.st > 0.55) { m.state = 'circle'; m.st = 0; }
    } else if (m.state === 'dive') {
      flap = 4; // wings tucked
      const T = 0.75, p = clamp(m.st / T, 0, 1);
      const e = p * p * (3 - 2 * p);
      m.pos.lerpVectors(m.from, m.to, e);
      m.pos.y -= Math.sin(p * PI) * 0.4; // dips below line → swoop arc
      const gN = safeGround(ctx, m.pos.x, m.pos.z);
      if (gN !== null && m.pos.y < gN + 0.15) m.pos.y = gN + 0.15;
      if (m.st >= T) { m.state = 'return'; m.st = 0; m.from.copy(m.pos); }
    } else { // return
      const T = 1.3, p = clamp(m.st / T, 0, 1);
      m.ang += dt * 0.9;
      circlePoint(_v1, ctx);
      m.pos.lerpVectors(m.from, _v1, smooth(p));
      if (p >= 1) { m.state = 'circle'; m.st = 0; m.cd = rand(1.8, 3); }
    }
    // face along motion (or at player when winding up)
    _v3.subVectors(m.pos, m.prev);
    if (m.state === 'windup' && pp) faceToward(m, pp.x, pp.z, 8, dt);
    else if (_v3.x * _v3.x + _v3.z * _v3.z > 1e-6) faceToward(m, m.pos.x + _v3.x, m.pos.z + _v3.z, 6, dt);
    // wings
    const fa = Math.sin(t * flap + m.seed) * (m.state === 'dive' ? 0.3 : 0.75);
    const tuck = m.state === 'dive' ? 0.9 : 0;
    m.wings[0].rotation.z = -(fa + tuck);   // left pivot is mirrored (scale.x = -1)
    m.wings[1].rotation.z = fa + tuck;
    m.core.position.y = 0.38 - Math.sin(t * flap + m.seed) * 0.06;
    m.core.rotation.x = m.state === 'dive' ? 0.5 : Math.sin(t * 2) * 0.08;
    m.core.rotation.z = Math.sin(t * 1.3 + m.seed) * 0.1;
    updateEyes(m, ctx, dt, t, 0.45);
    contact(m, ctx);
  };
  return m;
}

// ===========================================================================
// SHROOMY — walking mushroom with angry brows; charges when it sees you
// ===========================================================================
function spotsGeometry() {
  const parts = [];
  const pts = [[0, 1.0, 0.0, 0.11], [0.6, 0.7, 0.2, 0.08], [-0.5, 0.75, 0.35, 0.09], [0.2, 0.6, 0.75, 0.085], [-0.3, 0.55, -0.7, 0.1],
    [0.55, 0.5, -0.55, 0.08], [-0.8, 0.45, -0.1, 0.075], [0.85, 0.4, 0.3, 0.07], [-0.45, 0.4, 0.75, 0.07], [0.1, 0.75, -0.45, 0.08]];
  const n = new THREE.Vector3();
  for (const [x, y, z, r] of pts) {
    n.set(x, y, z).normalize();
    const s = new THREE.SphereGeometry(r, 7, 5);
    s.scale(1, 0.4, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    s.applyQuaternion(q);
    s.translate(n.x * 0.55, n.y * 0.55 * 0.72, n.z * 0.55);
    parts.push(s);
  }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}
function createShroomy(scene, spawn) {
  const m = baseMonster(scene, 'shroomy', spawn);
  m.radius = 0.45; m.height = 1.2; m.stompable = true;
  const upper = new THREE.Group(); upper.position.y = 0.22; m.body.add(upper); // everything above legs
  const stem = new THREE.Mesh(G('shStem', () => new THREE.CylinderGeometry(0.22, 0.27, 0.62, 12)), M('shStem', () => toon(0xffe2c0, 0.4)));
  stem.position.y = 0.31;
  const cap = new THREE.Mesh(G('shCap', () => new THREE.SphereGeometry(0.55, 16, 8, 0, TAU, 0, PI / 2).scale(1, 0.72, 1)), M('shCap', () => toon(0xff3d6e, 0.3)));
  cap.position.y = 0.58;
  const under = new THREE.Mesh(G('shUnder', () => new THREE.CircleGeometry(0.55, 16).rotateX(PI / 2)), M('shUnder', () => toon(0xffc0a0, 0.3, { side: THREE.DoubleSide })));
  under.position.y = 0.58;
  const spots = new THREE.Mesh(G('shSpots', spotsGeometry), M('shSpots', () => basic(0xfff7c0)));
  spots.position.y = 0.58;
  const capGroup = new THREE.Group(); capGroup.add(cap, under, spots);
  upper.add(stem, capGroup);
  // face on the stem
  const face = new THREE.Group(); face.position.set(0, 0.3, 0.2); upper.add(face);
  m.eyes.push(makeEye(face, -0.095, 0.04, 0.03, 0.095, true), makeEye(face, 0.095, 0.04, 0.03, 0.095, true));
  const browG = G('shBrow', () => new THREE.BoxGeometry(0.13, 0.035, 0.035));
  m.browL = new THREE.Mesh(browG, M('dark', () => basic(0x1a0628))); m.browL.position.set(-0.09, 0.13, 0.08);
  m.browR = new THREE.Mesh(browG, M('dark')); m.browR.position.set(0.09, 0.13, 0.08);
  const mouth = new THREE.Mesh(G('shMouth', () => new THREE.TorusGeometry(0.055, 0.016, 5, 10, PI)), M('dark'));
  mouth.position.set(0, -0.1, 0.06);
  face.add(m.browL, m.browR, mouth);
  // legs
  const legG = G('shLeg', () => new THREE.CylinderGeometry(0.045, 0.05, 0.2, 6).translate(0, -0.1, 0));
  const footG = G('shFoot', () => new THREE.SphereGeometry(0.075, 8, 6).scale(1, 0.6, 1.4));
  const legM = M('shLeg', () => toon(0xe8d6c0, 0.25));
  const footM = M('shFoot', () => toon(0x7a4cff, 0.45));
  m.legs = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0.12 * sx, 0.24, 0);
    const leg = new THREE.Mesh(legG, legM); hip.add(leg);
    const foot = new THREE.Mesh(footG, footM); foot.position.set(0, -0.2, 0.03); hip.add(foot);
    m.body.add(hip); m.legs.push(hip);
    mergeParts(hip, 'shLegM', [leg, foot]);
  }
  // dizzy stars
  const stars = new THREE.Group(); stars.position.y = 1.3; stars.visible = false;
  const starG = G('star', () => new THREE.OctahedronGeometry(0.06, 0));
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(starG, M('star', () => basic(0xfff3a0))); s.position.set(Math.cos(i * TAU / 3) * 0.3, 0, Math.sin(i * TAU / 3) * 0.3); stars.add(s); }
  m.body.add(stars);
  mergeParts(stars, 'shStarsM', stars.children.slice());
  m.alert = makeAlertSprite(); m.alert.position.y = 1.6; m.root.add(m.alert);
  // cap (+ underside + spots) → one mesh; stem + mouth → one mesh (brows/eyes stay animated)
  mergeParts(capGroup, 'shCapM', [cap, under, spots], { shadow: true });
  mergeParts(upper, 'shStemM', [stem, mouth]);
  m.upper = upper; m.capGroup = capGroup; m.stars = stars;

  m.state = 'wander'; m.st = 0; m.wanderT = 0; m.dirYaw = Math.random() * TAU; m.walkPh = 0;
  m.chargeDir = new THREE.Vector3(); m.chargeDist = 0; m.hitDuringCharge = false;
  m.kill = makeKill(m);
  m.onKill = () => { m.alert.visible = false; m.stars.visible = false; };

  m.update = function (dt, t, ctx) {
    m.lastCtx = ctx;
    if (m.removed) return;
    if (!m.alive) { updateDeath(m, dt); return; }
    m.hitCd = Math.max(0, m.hitCd - dt);
    m.st += dt;
    const pp = ctx.playerPos;
    const dP = pp ? distXZ(m.pos.x, m.pos.z, pp.x, pp.z) : 99;
    let speed = 0, lean = 0, tip = 0, brow = 0.35;
    switch (m.state) {
      case 'wander': {
        m.wanderT -= dt;
        if (m.wanderT <= 0) {
          m.wanderT = rand(1.5, 3.5);
          // drift back toward spawn if too far
          const hx = m.spawn.x - m.pos.x, hz = m.spawn.z - m.pos.z;
          m.dirYaw = (hx * hx + hz * hz > 16) ? Math.atan2(hx, hz) + rand(-0.4, 0.4) : Math.random() * TAU;
          m.pauseWalk = Math.random() < 0.3;
        }
        speed = m.pauseWalk ? 0 : 0.9;
        m.root.rotation.y = lerpAngle(m.root.rotation.y, m.dirYaw, 1 - Math.exp(-4 * dt));
        if (pp && ctx.playerAlive !== false && dP < 9 && Math.abs(pp.y - m.pos.y) < 3 && m.st > 0.8 && !playerUnsafe(ctx)) {
          m.state = 'notice'; m.st = 0; m.alert.visible = true; jiggleEyes(m, 20); sfx(ctx, 'click');
        }
        break;
      }
      case 'notice': { // telegraph: "!" pops, little hop, face player, scrape foot
        brow = 0.65;
        if (pp) faceToward(m, pp.x, pp.z, 10, dt);
        const k = m.st / 0.75;
        m.alert.scale.setScalar(0.45 * (1 + 0.4 * Math.sin(Math.min(1, k * 3) * PI)));
        m.body.position.y = Math.max(0, Math.sin(Math.min(1, m.st / 0.25) * PI)) * 0.25;
        m.legs[1].rotation.x = Math.sin(m.st * 25) * 0.5 * (k > 0.4 ? 1 : 0);
        lean = -0.15;
        if (m.st > 0.75 && playerUnsafe(ctx)) { m.alert.visible = false; m.state = 'wander'; m.st = 0; m.wanderT = 0; }   // wait instead
        else if (m.st > 0.75) {
          m.alert.visible = false; m.state = 'charge'; m.st = 0; m.chargeDist = 0; m.hitDuringCharge = false;
          const y = m.root.rotation.y; m.chargeDir.set(Math.sin(y), 0, Math.cos(y));
          sfx(ctx, 'whoosh');
        }
        break;
      }
      case 'charge': {
        brow = 0.7; speed = 6; lean = 0.35;
        if (m.hitCd > HIT_COOLDOWN - 0.05) m.hitDuringCharge = true;
        if (m.chargeDist > 10 || m.st > 2.0 || m.hitDuringCharge) {
          m.state = m.hitDuringCharge ? 'recover' : 'stumble'; m.st = 0;
          if (!m.hitDuringCharge) jiggleEyes(m, 25);
        }
        break;
      }
      case 'stumble': { // tripped: face-plant, dizzy stars
        const k = m.st;
        tip = k < 0.25 ? smooth(k / 0.25) * 1.25 : (k < 1.4 ? 1.25 : 1.25 * (1 - smooth((k - 1.4) / 0.35)));
        m.stars.visible = k > 0.2 && k < 1.6;
        m.stars.rotation.y += dt * 6;
        speed = k < 0.25 ? 3 * (1 - k / 0.25) : 0;
        brow = 0.1;
        if (k > 1.8) { m.state = 'recover'; m.st = 0; m.stars.visible = false; }
        break;
      }
      case 'recover': {
        if (m.st > 1.4) { m.state = 'wander'; m.st = 0; m.wanderT = 0; }
        break;
      }
    }
    // movement (with pit / cliff checks)
    if (speed > 0) {
      let ux, uz;
      if (m.state === 'charge' || m.state === 'stumble') { ux = m.chargeDir.x; uz = m.chargeDir.z; }
      else { const y = m.root.rotation.y; ux = Math.sin(y); uz = Math.cos(y); }
      const gA = safeGround(ctx, m.pos.x + ux * 0.7, m.pos.z + uz * 0.7);
      if (gA === null || Math.abs(gA - m.groundY) > 0.9) {
        if (m.state === 'charge') { m.state = 'stumble'; m.st = 0; } // teeter at edge
        else { m.dirYaw += PI; m.wanderT = rand(1.5, 3); }
      } else {
        m.pos.x += ux * speed * dt; m.pos.z += uz * speed * dt;
        if (m.state === 'charge') m.chargeDist += speed * dt;
      }
    }
    const g = safeGround(ctx, m.pos.x, m.pos.z); if (g !== null) m.groundY = g;
    m.pos.y = m.groundY;
    // walk cycle
    m.walkPh += dt * (speed > 0 ? 4 + speed * 2.2 : 0);
    const sw = speed > 0 ? Math.min(1, speed / 2) * 0.7 : 0;
    if (m.state !== 'notice') { m.legs[0].rotation.x = Math.sin(m.walkPh) * sw; m.legs[1].rotation.x = -Math.sin(m.walkPh) * sw; }
    if (m.state !== 'notice') m.body.position.y = speed > 0 ? Math.abs(Math.sin(m.walkPh)) * 0.06 : 0;
    const idle = Math.sin(t * 2.5 + m.seed);
    m.upper.rotation.x += ((lean + tip) - m.upper.rotation.x) * Math.min(1, dt * 10);
    m.upper.rotation.z = Math.sin(m.walkPh) * sw * 0.12 + idle * 0.03;
    m.capGroup.rotation.z = Math.sin(t * 3 + m.seed) * 0.05;
    m.capGroup.scale.y = 1 + idle * 0.04;
    m.browL.rotation.z = -brow; m.browR.rotation.z = brow;
    m.browL.position.y = m.browR.position.y = 0.16 - brow * 0.04;
    updateEyes(m, ctx, dt, t, 0.55);
    contact(m, ctx, m.state === 'charge' ? 0.05 : 0);
  };
  return m;
}

// ===========================================================================
// SPITTER — stationary carnivorous plant that spits glowing seeds
// ===========================================================================
const SEED_G = 9.0;       // gravity for seeds (m/s²)
const SEED_SPEED = 9.0;
function createSpitter(scene, spawn) {
  const m = baseMonster(scene, 'spitter', spawn);
  m.radius = 0.5; m.height = 1.35; m.stompable = true;
  // base leaves (merged)
  const leaves = new THREE.Mesh(G('spLeaves', () => {
    const parts = [];
    for (let i = 0; i < 6; i++) {
      const l = new THREE.SphereGeometry(0.32, 8, 5); l.scale(0.45, 0.08, 1); l.translate(0, 0.05, 0.3);
      l.rotateX(-0.25); l.rotateY(i * TAU / 6 + 0.3); parts.push(l);
    }
    const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
  }), M('spLeaf', () => toon(0x2fbf7a, 0.3, { flatShading: true })));
  m.body.add(leaves);
  // stem: 3 segments chained for a bendy sway
  const segG = G('spSeg', () => new THREE.CylinderGeometry(0.07, 0.09, 0.36, 7, 1, true).translate(0, 0.18, 0));
  const segM = M('spSeg', () => toon(0x3fd08a, 0.3));
  let parent = m.body; m.segs = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Group(); s.position.y = i === 0 ? 0.05 : 0.34;
    const segMesh = new THREE.Mesh(segG, segM); s.add(segMesh);
    if (i === 1) { // little side leaf (merged with its segment)
      const lf = new THREE.Mesh(G('spSideLeaf', () => new THREE.SphereGeometry(0.15, 7, 5).scale(1, 0.12, 0.5).translate(0.15, 0, 0)), M('spLeaf'));
      lf.position.y = 0.2; lf.rotation.z = 0.5; s.add(lf);
      mergeParts(s, 'spSegLeafM', [segMesh, lf]);
    }
    parent.add(s); parent = s; m.segs.push(s);
  }
  // head
  const head = new THREE.Group(); head.position.y = 0.36; parent.add(head);
  const headMesh = new THREE.Mesh(G('spHead', () => new THREE.SphereGeometry(0.3, 14, 10)), M('spHead', () => toon(0xc84dff, 0.3)));
  headMesh.scale.set(1, 0.9, 1.05); headMesh.position.y = 0.18;
  const spotsM = new THREE.Mesh(G('spDots', () => {
    const parts = [];
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4, y = 0.1 + (i % 3) * 0.12;
      const s = new THREE.SphereGeometry(0.04, 6, 4);
      s.translate(Math.cos(a) * 0.29 * Math.cos(y), 0.18 + Math.sin(y) * 0.25, Math.sin(a) * 0.29 * Math.cos(y) - 0.04);
      parts.push(s);
    }
    const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
  }), M('spDotsM', () => basic(0x3ff0d0)));
  // lips ring + glowing throat
  const lips = new THREE.Mesh(G('spLips', () => new THREE.TorusGeometry(0.15, 0.06, 8, 16)), M('spLips', () => toon(0xff6ad5, 0.5)));
  lips.position.set(0, 0.15, 0.29);
  const throatMat = new THREE.MeshBasicMaterial({ color: 0xc8ff7a });
  m.ownMats = [throatMat];
  const throat = new THREE.Mesh(G('spThroat', () => new THREE.CircleGeometry(0.14, 14)), throatMat);
  throat.position.set(0, 0.15, 0.3);
  const toothG = G('spTooth', () => new THREE.ConeGeometry(0.03, 0.08, 4));
  const toothM = M('fang', () => toon(0xffffff, 0.5));
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + PI / 6;
    const tt = new THREE.Mesh(toothG, toothM);
    tt.position.set(Math.cos(a) * 0.15, 0.15 + Math.sin(a) * 0.15, 0.33);
    tt.rotation.z = a + PI / 2; tt.rotation.x = 0.2;
    head.add(tt);
  }
  // leafy crown petals
  const petalG = G('spPetal', () => new THREE.SphereGeometry(0.12, 7, 5).scale(0.6, 0.15, 1.3).translate(0, 0, -0.18));
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(petalG, M('spPetal', () => toon(0xff9a3a, 0.4)));
    p.position.set(0, 0.2, -0.15); p.rotation.y = PI + (i - 2) * 0.45; p.rotation.x = 0.6;
    head.add(p);
  }
  head.add(headMesh, spotsM, lips, throat);
  // eyes on little stalks
  const stalkG = G('spStalk', () => new THREE.CylinderGeometry(0.02, 0.025, 0.18, 5).translate(0, 0.09, 0));
  for (const sx of [-1, 1]) {
    const st = new THREE.Mesh(stalkG, segM); st.position.set(0.12 * sx, 0.38, 0.05); st.rotation.z = -0.35 * sx;
    head.add(st);
  }
  m.eyes.push(makeEye(head, -0.19, 0.56, 0.06, 0.09), makeEye(head, 0.19, 0.56, 0.06, 0.09));
  // head, dots, lips, teeth, petals, eye stalks → one mesh (throat keeps its animated material)
  const headParts = head.children.filter((o) => o.isMesh && o !== throat);
  mergeParts(head, 'spHeadM', headParts, { shadow: true });
  m.head = head; m.throatMat = throatMat;

  // projectile pool (world space)
  m.seeds = [];
  const seedG = G('seed', () => new THREE.IcosahedronGeometry(0.11, 1));
  const seedM = M('seed', () => basic(0xd8ff7a));
  const haloG = G('seedHalo', () => new THREE.SphereGeometry(0.2, 10, 8));
  const haloM = M('seedHalo', () => basic(0x7aff9a, { transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(seedG, seedM);
    s.add(new THREE.Mesh(haloG, haloM));
    s.visible = false; scene.add(s); m.extras.push(s);
    m.seeds.push({ mesh: s, vel: new THREE.Vector3(), life: 0, active: false });
  }
  m.state = 'idle'; m.st = 0; m.cd = rand(0.5, 1.5); m.inflate = 0;
  m.groundY = spawn.y;
  m.kill = makeKill(m);
  m.onKill = () => { for (const s of m.seeds) { s.active = false; s.mesh.visible = false; } };

  function fire(ctx) {
    const pp = ctx.playerPos; if (!pp) return;
    let seed = null; for (const s of m.seeds) if (!s.active) { seed = s; break; }
    if (!seed) return;
    m.root.updateMatrixWorld(true);
    m.head.localToWorld(_v1.set(0, 0.15, 0.4));
    // arc: horizontal speed = SEED_SPEED, solve vertical speed to reach player chest
    const dx = pp.x - _v1.x, dz = pp.z - _v1.z, dy = (pp.y + 0.55) - _v1.y;
    const d = Math.sqrt(dx * dx + dz * dz) || 0.001;
    const T = Math.max(0.25, d / SEED_SPEED);
    seed.vel.set(dx / T, (dy + 0.5 * SEED_G * T * T) / T, dz / T);
    seed.mesh.position.copy(_v1);
    seed.mesh.visible = true; seed.active = true; seed.life = 0;
    sfx(ctx, 'spit');
    burst(ctx, _v1, 6, SPARK_COLORS.spitter);
  }
  function popSeed(seed, ctx, n) {
    seed.active = false; seed.mesh.visible = false;
    burst(ctx, seed.mesh.position, n, SPARK_COLORS.spitter);
  }
  function updateSeeds(dt, t, ctx) {
    const pp = ctx.playerPos;
    for (const s of m.seeds) {
      if (!s.active) continue;
      s.life += dt;
      s.vel.y -= SEED_G * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += dt * 10; s.mesh.rotation.y += dt * 7;
      const p = s.mesh.position;
      s.mesh.scale.setScalar(1 + 0.15 * Math.sin(t * 25));
      if (pp && ctx.playerAlive !== false) {
        const dx = pp.x - p.x, dy = (pp.y + 0.55) - p.y, dz = pp.z - p.z;
        if (dx * dx + dz * dz < 0.5 * 0.5 && Math.abs(dy) < 0.7) {
          _v2.set(s.vel.x, 0, s.vel.z); if (_v2.lengthSq() < 1e-6) _v2.set(0, 0, 1); _v2.normalize();
          m.hitDir.copy(_v2);
          if (typeof ctx.onHitPlayer === 'function') ctx.onHitPlayer(m, m.hitDir, 1);
          popSeed(s, ctx, 14); continue;
        }
      }
      const g = safeGround(ctx, p.x, p.z);
      if ((g !== null && p.y < g + 0.08) || s.life > 4 || p.y < -30) {
        if (g !== null && p.y < g + 0.08) p.y = g + 0.1;
        popSeed(s, ctx, 12);
      }
    }
  }

  m.update = function (dt, t, ctx) {
    m.lastCtx = ctx;
    if (m.removed) return;
    if (!m.alive) { updateDeath(m, dt); return; }
    m.hitCd = Math.max(0, m.hitCd - dt);
    m.st += dt; m.cd -= dt;
    const pp = ctx.playerPos;
    const dP = pp ? distXZ(m.pos.x, m.pos.z, pp.x, pp.z) : 99;
    const g = safeGround(ctx, m.pos.x, m.pos.z); if (g !== null) m.groundY = g;
    m.pos.y = m.groundY;
    const inRange = pp && ctx.playerAlive !== false && dP < 12 && Math.abs(pp.y - m.pos.y) < 6;
    let sway = 1, inflateT = 0;
    if (m.state === 'idle') {
      if (inRange) faceToward(m, pp.x, pp.z, 3, dt);
      if (inRange && m.cd <= 0) { m.state = 'inflate'; m.st = 0; jiggleEyes(m, 8); }
    } else if (m.state === 'inflate') { // telegraph: aim, puff up, throat glows bright
      if (pp) faceToward(m, pp.x, pp.z, 8, dt);
      sway = 0.3;
      inflateT = smooth(m.st / 0.75);
      if (m.st >= 0.75) { fire(ctx); m.state = 'recoil'; m.st = 0; }
    } else { // recoil
      sway = 0.5;
      inflateT = Math.max(0, 1 - m.st / 0.12);
      if (m.st > 0.45) { m.state = 'idle'; m.st = 0; m.cd = rand(1.3, 2.0); }
    }
    m.inflate += (inflateT - m.inflate) * Math.min(1, dt * 18);
    const recoilK = m.state === 'recoil' ? Math.sin(clamp(m.st / 0.45, 0, 1) * PI) : 0;
    // sway stem segments
    const s1 = Math.sin(t * 1.6 + m.seed) * 0.12 * sway, s2 = Math.sin(t * 1.6 + m.seed - 0.7) * 0.12 * sway;
    m.segs[0].rotation.z = s1; m.segs[1].rotation.z = s2; m.segs[2].rotation.z = -s1 * 0.8;
    m.segs[0].rotation.x = -0.1 - recoilK * 0.25 + m.inflate * 0.1;
    m.segs[1].rotation.x = 0.05 - recoilK * 0.2;
    m.segs[2].rotation.x = 0.15 + m.inflate * 0.15 - recoilK * 0.15;
    const puff = 1 + m.inflate * 0.35;
    m.head.scale.set(puff, puff * (1 - recoilK * 0.15), puff * (1 + recoilK * 0.3));
    m.head.rotation.z = Math.sin(t * 2.3 + m.seed) * 0.08 * sway + (m.state === 'inflate' ? Math.sin(m.st * 45) * 0.05 * m.inflate : 0);
    m.throatMat.color.setRGB(0.6 + m.inflate * 0.4, 0.9 + m.inflate * 0.1, 0.3 + m.inflate * 0.6);
    updateEyes(m, ctx, dt, t, 1.3);
    contact(m, ctx);
    updateSeeds(dt, t, ctx);
  };
  return m;
}

// ===========================================================================
// Factory
// ===========================================================================
export function createMonster(scene, type, spawn, patrol) {
  const sp = spawn ? (spawn.isVector3 ? spawn : new THREE.Vector3(spawn.x || 0, spawn.y || 0, spawn.z || 0)) : new THREE.Vector3();
  let m;
  switch (type) {
    case 'blob': m = createBlob(scene, sp); break;
    case 'spikeroll': m = createSpikeroll(scene, sp, patrol); break;
    case 'bat': m = createBat(scene, sp); break;
    case 'shroomy': m = createShroomy(scene, sp); break;
    case 'spitter': m = createSpitter(scene, sp); break;
    default: console.warn('[monsters] unknown type', type, '→ blob'); m = createBlob(scene, sp);
  }
  m.root.rotation.y = Math.random() * TAU;
  const baseUpdate = m.update;
  // guard against missing ctx fields; far-away monsters are hidden and not simulated
  m.update = function (dt, t, ctx) {
    ctx = ctx || {};
    if (!m.removed && farCulled(m, ctx)) { m.lastCtx = ctx; return; }
    baseUpdate(Math.min(dt, 0.1), t, ctx);
  };
  return m;
}
