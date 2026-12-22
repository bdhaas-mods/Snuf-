// menu.js — titelscherm, schatkaart en de magische nacht-jungle achter het menu.
// Exporteert: createMenuScene, createMapCard, createTitle (zie CONTRACT.md).
// Sfeer (art direction): violet/indigo toverbos, donkere hoge bomen als lijst, een lila gloeiend pad
// naar een enorme draaiende spiraal-poort in de verte, turquoise glinsterend beekje met kleine
// watervalletjes over mossige stenen, gloeiende stippel-paddenstoelen op beide oevers, lichtbundels,
// neon-struiken, mist, kikkers en heel veel goud/roze vuurvliegjes.
import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/*  Kleine helpers                                                     */
/* ------------------------------------------------------------------ */

// Deterministische random (zodat het decor altijd even mooi is)
function makeRng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function glowDot(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.35)') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner); gr.addColorStop(0.25, mid); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Ribbon-mesh die een polyline over het terrein volgt (voor het lila pad)
function ribbonGeometry(points, width, heightFn, lift, segs = 120) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos = [], uv = [], idx = [];
  const p = new THREE.Vector3(), tg = new THREE.Vector3();
  const len = curve.getLength();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, p); curve.getTangentAt(u, tg);
    const sx = -tg.z, sz = tg.x; const sl = Math.hypot(sx, sz) || 1;
    const w = width;
    for (const side of [-1, 1]) {
      const x = p.x + (sx / sl) * side * w / 2, z = p.z + (sz / sl) * side * w / 2;
      pos.push(x, heightFn(x, z) + lift, z);
      uv.push(side < 0 ? 0 : 1, (u * len) / width);
    }
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/*  1. createMenuScene — 3D decor achter het menu                       */
/* ------------------------------------------------------------------ */

export function createMenuScene(renderer, env, opts = {}) {
  env = env || {};
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120a34);
  scene.fog = new THREE.FogExp2(0x2a1866, 0.026);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
  const rng = makeRng(7);
  const updaters = [];            // (dt,t) per frame
  const ownTextures = [];         // eigen canvas-textures om op te ruimen
  const has = (name) => typeof env[name] === 'function';
  const safe = (label, fn) => { try { return fn(); } catch (e) { console.warn('[menu] onderdeel mislukt:', label, e); return null; } };
  const addUpd = (obj) => { if (obj && typeof obj.update === 'function') updaters.push((dt, t) => obj.update(dt, t)); };

  /* --- Belangrijke plekken --------------------------------------- */
  const PORTAL = new THREE.Vector3(-0.6, 7.6, -50);
  const PORTAL_R = 6;

  /* --- Licht ------------------------------------------------------- */
  scene.add(new THREE.HemisphereLight(0x8a6aff, 0x1a0f3a, 1.0));
  scene.add(new THREE.AmbientLight(0x3a2470, 0.55));
  const moon = new THREE.DirectionalLight(0xc8b8ff, 0.9);
  moon.position.set(-10, 40, -40);
  scene.add(moon);
  const portalLight = new THREE.PointLight(0xd8b0ff, 40, 40, 1.4);
  portalLight.position.copy(PORTAL).add(new THREE.Vector3(0, -1, 4));
  scene.add(portalLight);
  const tealLight = new THREE.PointLight(0x3ff0d0, 12, 14, 1.5);
  tealLight.position.set(1.6, 1.6, -3);
  scene.add(tealLight);
  const pinkLight = new THREE.PointLight(0xff6ad5, 12, 12, 1.5);
  pinkLight.position.set(-2.2, 2.2, 3.5);
  scene.add(pinkLight);

  /* --- Hemel -------------------------------------------------------- */
  addUpd(safe('sky', () => has('createSky') ? env.createSky(scene) : null));

  /* --- Beekje met twee kleine cascades, stroomt naar de camera ------ */
  const C1 = -9.8, C2 = -20.6;                 // z van de watervalletjes
  const W0 = 0.25, STEP = 0.6;                 // waterhoogte voor, hoogte per cascade
  const waterLevel = (z) => W0 + STEP * smooth(C1 + 0.4, C1 - 0.4, z) + STEP * smooth(C2 + 0.4, C2 - 0.4, z);
  const streamXZ = [
    [4.2, -36], [3.2, -29], [2.6, -24], [2.4, C2 - 0.5], [2.3, C2 + 0.5], [1.2, -16], [2.0, -12], [2.1, C1 - 0.5],
    [2.0, C1 + 0.5], [0.9, -6], [1.7, -1.5], [1.0, 3], [1.4, 7], [1.0, 12],
  ];
  const streamPts = streamXZ.map(([x, z]) => new THREE.Vector3(x, waterLevel(z) + 0.02, z));

  const _seg = { d: 1e9, y: 0 };
  function streamInfo(x, z) {        // afstand (xz) tot de beek + waterhoogte daar
    _seg.d = 1e9; _seg.y = 0;
    for (let i = 0; i < streamPts.length - 1; i++) {
      const a = streamPts[i], b = streamPts[i + 1];
      const abx = b.x - a.x, abz = b.z - a.z;
      const L = abx * abx + abz * abz;
      let u = ((x - a.x) * abx + (z - a.z) * abz) / (L || 1);
      u = Math.min(1, Math.max(0, u));
      const d = Math.hypot(x - (a.x + abx * u), z - (a.z + abz * u));
      if (d < _seg.d) { _seg.d = d; _seg.y = a.y + (b.y - a.y) * u; }
    }
    return _seg;
  }

  // Terrein: trapjes die met de beek meegaan, heuvels opzij, heuvel onder de poort, bedding onder water
  function terrain(x, z) {
    let h = waterLevel(z) + 0.35;
    h += Math.sin(x * 0.45) * Math.cos(z * 0.3) * 0.22 + Math.sin(x * 1.1 + z * 0.7) * 0.08;
    h += 3.0 * smooth(7, 22, Math.abs(x + 0.5)) * smooth(-60, -40, z) + 4 * smooth(-58, -75, z);
    h -= 0.7 * Math.exp(-((x - PORTAL.x) ** 2 + (z - PORTAL.z) ** 2) / 60);   // kom waarin de poort staat
    const s = streamInfo(x, z);
    const k = smooth(1.9, 1.0, s.d);
    return h * (1 - k) + Math.min(h, s.y - 0.28) * k;
  }

  /* --- Grond -------------------------------------------------------- */
  safe('ground', () => {
    const geo = new THREE.PlaneGeometry(90, 90, 120, 120);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -30);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const cA = new THREE.Color('#1e1a52'), cB = new THREE.Color('#2e1f6a'), cM = new THREE.Color('#2f6a6a'), cT = new THREE.Color('#3ff0d0'), cL = new THREE.Color('#8a5ad8');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, terrain(x, z));
      tmp.copy(cA).lerp(cB, Math.sin(x * 0.4 + z * 0.2) * 0.5 + 0.5);
      tmp.lerp(cM, Math.max(0, Math.sin(x * 0.7) * Math.sin(z * 0.55 + 1.3)) * 0.4);
      const sd = streamInfo(x, z).d;
      if (sd < 3) tmp.lerp(cT, (1 - sd / 3) * 0.3);                                       // oplichtende oevers
      const pd = Math.hypot(x - PORTAL.x, z - PORTAL.z);
      if (pd < 18) tmp.lerp(cL, (1 - pd / 18) * 0.6);                                     // poortgloed op de grond
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
  });

  /* --- De beek ------------------------------------------------------ */
  const stream = safe('stream', () => has('createStream') ? env.createStream(scene, { points: streamPts, width: 2.4, depth: 0.25 }) : null);
  addUpd(stream);

  // Eigen glinsterlaag + cascade-gordijntjes + nevel (onafhankelijk van env)
  safe('cascades', () => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 64, 0);
    gr.addColorStop(0, 'rgba(63,240,208,0)'); gr.addColorStop(0.2, 'rgba(95,230,255,.8)');
    gr.addColorStop(0.5, 'rgba(220,255,255,.95)'); gr.addColorStop(0.8, 'rgba(95,230,255,.8)'); gr.addColorStop(1, 'rgba(63,240,208,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
    const r2 = makeRng(3);
    for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r2() * 0.6})`; g.fillRect(6 + r2() * 52, r2() * 128, 1 + r2() * 2, 8 + r2() * 24); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
    ownTextures.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.9 });
    const mistTex = glowDot('rgba(220,255,255,1)', 'rgba(140,240,255,0.35)'); ownTextures.push(mistTex);
    const N = 40;
    const spots = [];
    for (const cz of [C1, C2]) {
      const s = streamInfo(0, cz); let x = 0;
      // x van de beek bij deze z (zoek dichtstbijzijnde)
      let best = 1e9; for (let xx = -2; xx <= 5; xx += 0.05) { const d = streamInfo(xx, cz).d; if (d < best) { best = d; x = xx; } }
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.3, STEP + 0.3, 1, 3), mat);
      fall.position.set(x, waterLevel(cz) - 0.05, cz);
      fall.rotation.x = -0.25;
      scene.add(fall);
      spots.push({ x, z: cz + 0.6, y: waterLevel(cz + 0.8) });
      void s;
    }
    const mg = new THREE.BufferGeometry(); const mp = new Float32Array(N * spots.length * 3); const seeds = [];
    for (let i = 0; i < N * spots.length; i++) seeds.push([r2() * 6.28, r2(), r2(), spots[i % spots.length]]);
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    const mist = new THREE.Points(mg, new THREE.PointsMaterial({ map: mistTex, size: 0.3, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xbff8ff }));
    scene.add(mist);
    updaters.push((dt, t) => {
      tex.offset.y = (t * 1.8) % 1;
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i], sp = s[3]; const life = (t * (0.5 + s[1] * 0.6) + s[2]) % 1;
        mp[i * 3] = sp.x + Math.cos(s[0]) * (0.3 + life * 1.0);
        mp[i * 3 + 1] = sp.y + life * 0.8 - life * life * 0.7;
        mp[i * 3 + 2] = sp.z + Math.sin(s[0]) * 0.3 + life * 0.8;
      }
      mg.attributes.position.needsUpdate = true;
    });
  });

  // Glinsters op het water (twinkelende puntjes die meestromen)
  safe('waterGlints', () => {
    const N = 140;
    const geo = new THREE.BufferGeometry(); const p = new Float32Array(N * 3); const seeds = [];
    for (let i = 0; i < N; i++) seeds.push([rng(), (rng() - 0.5) * 1.8, rng() * 6.28]);
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const curve = new THREE.CatmullRomCurve3(streamPts);
    const tmp = new THREE.Vector3();
    const tex = glowDot('rgba(255,255,255,1)', 'rgba(160,255,250,.5)'); ownTextures.push(tex);
    const mat = new THREE.PointsMaterial({ map: tex, size: 0.14, color: 0xcffff8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    scene.add(new THREE.Points(geo, mat));
    updaters.push((dt, t) => {
      for (let i = 0; i < N; i++) {
        const s = seeds[i]; const u = (s[0] + t * 0.018) % 1;
        curve.getPointAt(u, tmp);
        p[i * 3] = tmp.x + s[1]; p[i * 3 + 1] = tmp.y + 0.06 + Math.max(0, Math.sin(t * 6 + s[2])) * 0.02; p[i * 3 + 2] = tmp.z;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 0.75 + Math.sin(t * 7) * 0.2;
    });
  });

  /* --- Lila gloeipad naar de poort ---------------------------------- */
  const pathPts = [[-2.6, 12], [-2.3, 6], [-3.2, 0], [-3.2, -6], [-2.0, -12], [-1.2, -19], [-1.8, -26], [-1.0, -34], [-0.7, -41], [-0.6, -46]]
    .map(([x, z]) => new THREE.Vector3(x, 0, z));
  safe('path', () => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 128, 0);
    gr.addColorStop(0, 'rgba(150,100,230,0)'); gr.addColorStop(0.18, 'rgba(160,110,235,.75)'); gr.addColorStop(0.5, 'rgba(205,165,255,.95)');
    gr.addColorStop(0.82, 'rgba(160,110,235,.75)'); gr.addColorStop(1, 'rgba(150,100,230,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
    const r2 = makeRng(5);
    for (let i = 0; i < 260; i++) {           // steentjes
      const x = 14 + r2() * 100, y = r2() * 256, r = 1 + r2() * 3.2;
      g.fillStyle = r2() < 0.5 ? 'rgba(70,40,130,.6)' : 'rgba(255,240,255,.55)';
      g.beginPath(); g.ellipse(x, y, r, r * 0.7, r2() * 3, 0, 6.28); g.fill();
    }
    const tex = new THREE.CanvasTexture(c); tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4; ownTextures.push(tex);
    const geo = ribbonGeometry(pathPts, 2.6, terrain, 0.06);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: 0xffffff, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 1;
    scene.add(mesh);
  });

  /* --- Spiraalpoort in de verte -------------------------------------- */
  safe('portal', () => {
    if (has('createSpiralPortal')) {
      const p = env.createSpiralPortal({ radius: PORTAL_R, color: 0xd8b0ff });
      if (p?.group) {
        p.group.position.copy(PORTAL).y -= PORTAL_R;   // env-poort: middelpunt ligt op hoogte = radius
        scene.add(p.group);
        addUpd(p);
        return;
      }
    }
    // Eigen versie: getekende spiraal (2 lagen tegengesteld draaiend) + gloed + ronddraaiende deeltjes
    const grp = new THREE.Group(); grp.position.copy(PORTAL); scene.add(grp);
    const makeSpiral = (arms, turns, seed) => {
      const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d'); const r2 = makeRng(seed);
      g.translate(S / 2, S / 2);
      g.lineCap = 'round';
      for (let a = 0; a < arms; a++) {
        for (let pass = 0; pass < 3; pass++) {
          g.beginPath();
          for (let i = 0; i <= 260; i++) {
            const k = i / 260, ang = a * (Math.PI * 2 / arms) + k * turns * Math.PI * 2;
            const r = 8 + k * (S * 0.46);
            const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
            i ? g.lineTo(x, y) : g.moveTo(x, y);
          }
          g.strokeStyle = pass === 0 ? 'rgba(170,110,255,.35)' : pass === 1 ? 'rgba(220,180,255,.6)' : 'rgba(255,250,255,.95)';
          g.lineWidth = pass === 0 ? 26 : pass === 1 ? 11 : 3.5;
          g.shadowColor = '#d8b0ff'; g.shadowBlur = pass === 0 ? 30 : 12;
          g.stroke();
        }
      }
      g.shadowBlur = 0;
      for (let i = 0; i < 260; i++) {           // sterrenstof
        const ang = r2() * 6.28, r = Math.pow(r2(), 0.7) * S * 0.48;
        g.fillStyle = `rgba(255,${200 + r2() * 55},255,${0.3 + r2() * 0.7})`;
        g.beginPath(); g.arc(Math.cos(ang) * r, Math.sin(ang) * r, 0.6 + r2() * 2.2, 0, 6.28); g.fill();
      }
      const fade = g.createRadialGradient(0, 0, S * 0.3, 0, 0, S * 0.5);   // zachte rand
      fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(-S / 2, -S / 2, S, S);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; ownTextures.push(tex);
      return tex;
    };
    const glowTex = glowDot('rgba(240,220,255,1)', 'rgba(170,110,255,0.45)'); ownTextures.push(glowTex);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(PORTAL_R * 4.2, PORTAL_R * 4.2),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75, fog: false }));
    glow.position.z = -0.3; grp.add(glow);
    const mk = (tex, size, op) => new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: op, fog: false }));
    const s1 = mk(makeSpiral(1, 3.2, 1), PORTAL_R * 2.3, 1); grp.add(s1);
    const s2 = mk(makeSpiral(3, 1.4, 2), PORTAL_R * 2.6, 0.55); s2.position.z = -0.1; grp.add(s2);
    const core = mk(glowTex, PORTAL_R * 0.9, 1); core.position.z = 0.1; grp.add(core);
    // deeltjes die naar binnen spiralen
    const N = 120; const geo = new THREE.BufferGeometry(); const pp = new Float32Array(N * 3); const seeds = [];
    for (let i = 0; i < N; i++) seeds.push([rng(), rng() * 6.28, 0.6 + rng() * 0.8]);
    geo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    const dotTex = glowDot(); ownTextures.push(dotTex);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: dotTex, size: 0.35, color: 0xf4e0ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    grp.add(pts);
    updaters.push((dt, t) => {
      s1.rotation.z = -t * 0.35; s2.rotation.z = -t * 0.18;
      const pulse = 1 + Math.sin(t * 1.4) * 0.04;
      s1.scale.setScalar(pulse); core.scale.setScalar(1 + Math.sin(t * 2.3) * 0.12);
      glow.material.opacity = 0.65 + Math.sin(t * 1.1) * 0.12;
      for (let i = 0; i < N; i++) {
        const s = seeds[i]; const k = 1 - ((s[0] + t * 0.08 * s[2]) % 1);
        const ang = s[1] - t * (0.6 + (1 - k) * 1.6) * s[2];
        const r = PORTAL_R * (0.08 + k * 1.15);
        pp[i * 3] = Math.cos(ang) * r; pp[i * 3 + 1] = Math.sin(ang) * r; pp[i * 3 + 2] = 0.3 + Math.sin(ang * 3) * 0.3;
      }
      geo.attributes.position.needsUpdate = true;
    });
  });
  updaters.push((dt, t) => { portalLight.intensity = 40 + Math.sin(t * 1.4) * 8; });

  /* --- Hoge donkere bomen als lijst ---------------------------------- */
  const treesSpec = [
    [-6.5, 2, 22, 1.5, 0x2a1f6a], [6.8, 0, 22, 1.5, 0x2a2470], [-8.5, -8, 24, 1.7, 0x3a1f7a], [8, -11, 24, 1.6, 0x24306a],
    [-5.5, -18, 22, 1.3, 0x2f2a80], [6.0, -22, 22, 1.3, 0x3a2a80], [-7, -28, 24, 1.4, 0x2a2a70], [6.5, -33, 26, 1.5, 0x34287a],
    [-4.5, -38, 22, 1.2, 0x302a7a], [4.5, -42, 22, 1.2, 0x2a2a6a], [-11, -16, 26, 2.0, 0x22205a], [12, -20, 26, 2.0, 0x22205a],
    [-10, 6, 20, 1.6, 0x22205a], [10.5, 5, 20, 1.6, 0x22205a],
  ];
  for (const [x, z, h, r, c] of treesSpec) safe('tree', () => {
    if (!has('createTree')) return;
    const tr = env.createTree({ height: h, trunkRadius: r, canopyColor: c });
    tr.position.set(x, terrain(x, z) - 0.1, z);
    tr.rotation.y = rng() * 6.28;
    scene.add(tr);
  });

  /* --- Mossige stenen (bij de cascades en in/naast de beek) --------- */
  const rocksSpec = [];
  for (const cz of [C1, C2]) for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    rocksSpec.push([2.1 + side * (1.35 + rng() * 0.9), cz + (rng() - 0.5) * 0.9, 0.45 + rng() * 0.45, i % 3 ? 0x2f5a6a : 0x3a3f7a]);
  }
  rocksSpec.push([0.0, -4.2, 0.4, 0x2f5a6a], [2.9, -1.4, 0.45, 0x34507a], [-0.2, 1.6, 0.4, 0x2f6a6a], [2.6, 4.6, 0.5, 0x3a4a7a], [-0.2, 6.2, 0.35, 0x2f5a6a], [0.6, -13.5, 0.45, 0x2f6a6a]);
  for (const [x, z, s, c] of rocksSpec) safe('rock', () => {
    if (!has('createRock')) return;
    const r = env.createRock({ size: s, color: c });
    r.position.set(x, terrain(x, z) + s * 0.2, z);
    r.rotation.set(rng() * 0.5, rng() * 6.28, rng() * 0.5);
    r.scale.y *= 0.7;
    scene.add(r);
  });

  /* --- Paddenstoel-groepjes op beide oevers ------------------------- */
  const PURPLE = 0xb05aff, PINK = 0xff6ad5, ORANGE = 0xff8a3c, CYAN = 0x5fd8ff;
  const mushSpec = [
    // voorgrond links (tussen pad en beek) + rechts
    [-1.2, 5.0, 1.8, 0.95, PURPLE], [-0.6, 6.4, 1.0, 0.55, PINK], [-1.9, 6.6, 0.7, 0.4, ORANGE], [-4.8, 4.2, 2.4, 1.3, PINK],
    [-5.4, 6.4, 1.2, 0.6, PURPLE],
    [3.4, 5.4, 2.1, 1.1, PINK], [4.4, 3.8, 1.3, 0.7, ORANGE], [2.9, 7.2, 0.8, 0.45, PURPLE], [4.6, 6.6, 1.0, 0.55, CYAN],
    // middenstuk
    [-0.6, -2.4, 1.3, 0.7, ORANGE], [3.8, -4.5, 1.6, 0.8, PURPLE], [4.6, -8.2, 2.4, 1.2, PINK], [-0.4, -8.6, 1.0, 0.5, PINK],
    [-5.6, -6, 2.8, 1.4, PURPLE], [-4.8, -13, 1.6, 0.8, ORANGE], [4.0, -15, 1.4, 0.7, CYAN], [0.3, -18, 1.1, 0.55, ORANGE],
    [-3.8, -23, 2.0, 1.0, PINK], [4.2, -26, 2.2, 1.1, PURPLE], [-2.6, -31, 1.4, 0.7, CYAN],
  ];
  for (const [x, z, h, r, c] of mushSpec) safe('mushroom', () => {
    if (!has('createMushroom')) return;
    const m = env.createMushroom({ height: h, capRadius: r, color: c, glow: 0.9, spots: true });
    m.position.set(x, terrain(x, z) - 0.05, z);
    m.rotation.set((rng() - 0.5) * 0.2, rng() * 6.28, (rng() - 0.5) * 0.2);
    scene.add(m);
  });

  /* --- Neon-struiken, varens, bloemen, kristallen ------------------- */
  const NEON = [0x4dff7a, 0xff9a2a, 0xff3a5a, 0xffe23a, 0x3ff0d0, 0xc86aff];
  const bushSpec = [[-4.6, -2, 1.2], [5.2, -1.5, 1.3], [-5.5, -10, 1.6], [5.6, -13.5, 1.5], [-3.4, -16.5, 1.2], [3.5, -19, 1.2],
    [-4.0, -27, 1.5], [3.3, -30, 1.4], [-5.8, 1.5, 1.2], [5.8, 2.5, 1.1], [-2.8, -36, 1.3], [2.4, -38, 1.3]];
  bushSpec.forEach(([x, z, s], i) => safe('bush', () => {
    const color = NEON[i % NEON.length];
    let b = null;
    if (has('createBush')) b = env.createBush({ size: s, color });
    else if (has('createFern')) b = env.createFern({ size: s * 1.1, color });
    if (!b) return;
    b.position.set(x, terrain(x, z), z); b.rotation.y = rng() * 6.28;
    scene.add(b);
  }));
  for (let i = 0; i < 22; i++) safe('fern', () => {
    if (!has('createFern')) return;
    let x, z, tries = 0;
    do { x = (rng() - 0.5) * 16; z = 8 - rng() * 40; tries++; }
    while ((streamInfo(x, z).d < 1.9 || Math.abs(x - pathX(z)) < 1.6) && tries < 30);
    const colors = [0x3a2a8a, 0x2a3a9a, 0x4a2aa0, 0x2f6a8a, 0x5a3ab0];
    const f = env.createFern({ size: 0.8 + rng() * 1.1, color: colors[i % colors.length] });
    f.position.set(x, terrain(x, z), z); f.rotation.y = rng() * 6.28;
    scene.add(f);
  });
  function pathX(z) {              // x van het pad bij z (lineair tussen de punten)
    for (let i = 0; i < pathPts.length - 1; i++) {
      const a = pathPts[i], b = pathPts[i + 1];
      if (z <= a.z && z >= b.z) return a.x + (b.x - a.x) * ((z - a.z) / (b.z - a.z));
    }
    return pathPts[pathPts.length - 1].x;
  }
  const flowerSpec = [[-5.2, -3.6, 1.2, PINK], [4.8, -6, 1.1, CYAN], [-1.0, -11, 0.9, 0xffe23a], [5, -17, 1.3, PURPLE], [-4.4, -20, 1.2, PINK], [-6, 3, 1.0, 0xffe23a]];
  for (const [x, z, s, c] of flowerSpec) safe('flower', () => {
    if (!has('createFlower')) return;
    const f = env.createFlower({ size: s, color: c });
    f.position.set(x, terrain(x, z), z); f.rotation.y = rng() * 6.28;
    scene.add(f);
  });
  const crystalSpec = [[-4.4, -8.5, 0.8, 0xb05aff], [-2.2, -40, 1.2, 0xd8b0ff], [1.6, -42, 1.0, 0xb05aff], [-0.5, -24, 0.6, 0x5fd8ff], [5.4, -10, 0.6, 0xff6ad5]];
  for (const [x, z, s, c] of crystalSpec) safe('crystal', () => {
    if (!has('createCrystal')) return;
    const cr = env.createCrystal({ size: s, color: c });
    cr.position.set(x, terrain(x, z), z); cr.rotation.y = rng() * 6.28;
    scene.add(cr);
  });

  /* --- Kikkers op stenen en aan de oever ---------------------------- */
  const frogs = [];
  const frogSpec = [[0.0, -4.2, 0.4, 0.5, 0x3fbf5a], [2.9, -1.4, 0.45, -0.9, 0x4ad0a0], [-0.2, 1.6, 0.4, 0.6, 0x7ad04a],
    [2.6, 4.6, 0.5, -0.5, 0x3fbfa0], [-0.6, -7.0, 0, 0.9, 0x6ae0c0], [0.6, -13.5, 0.45, 0.2, 0x5ac05a]];
  for (const [x, z, onRock, ry, c] of frogSpec) safe('frog', () => {
    if (!has('createFrog')) return;
    const y = terrain(x, z) + (onRock ? onRock * 0.85 : 0.02);
    const f = env.createFrog(scene, { position: new THREE.Vector3(x, y, z), rotationY: ry, color: c });
    if (f) { f.onCroak = () => opts.sfx?.('frog'); frogs.push(f); }
  });
  updaters.push((dt, t) => { for (const f of frogs) { try { f.update(dt, t); } catch (e) { /* stil */ } } });

  /* --- Gloeigras langs het pad (instanced, wiegt via shader) -------- */
  safe('grass', () => {
    const blade = new THREE.ConeGeometry(0.05, 0.7, 3, 1); blade.translate(0, 0.35, 0);
    const uRef = { u: null };
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = { value: 0 }; uRef.u = sh.uniforms.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
          transformed.x += sin(uTime * 1.6 + ph) * 0.16 * position.y;
          transformed.z += cos(uTime * 1.1 + ph) * 0.08 * position.y;
        #endif`);
    };
    const N = 1000;
    const im = new THREE.InstancedMesh(blade, mat, N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const cols = [new THREE.Color(0xb05aff), new THREE.Color(0x7a4cff), new THREE.Color(0x5fd8ff), new THREE.Color(0x3ff0d0), new THREE.Color(0xff6ad5)];
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < N * 3 && n < N; i++) {
      const x = (rng() - 0.5) * 20, z = 5 - rng() * 38;
      if (streamInfo(x, z).d < 1.5 || Math.abs(x - pathX(z)) < 1.0) continue;
      p.set(x, terrain(x, z) - 0.02, z);
      e.set((rng() - 0.5) * 0.4, rng() * 6.28, (rng() - 0.5) * 0.4); q.setFromEuler(e);
      const k = 0.5 + rng() * 0.8; s.set(k, k * (0.6 + rng() * 0.9), k);
      m.compose(p, q, s); im.setMatrixAt(n, m);
      c.copy(cols[(rng() * cols.length) | 0]).multiplyScalar(0.3 + rng() * 0.5);
      im.setColorAt(n, c); n++;
    }
    im.count = n;
    scene.add(im);
    updaters.push((dt, t) => { if (uRef.u) uRef.u.value = t; });
  });

  /* --- Hangende lianen met gloeibolletjes --------------------------- */
  safe('vines', () => {
    const vineMat = new THREE.MeshLambertMaterial({ color: 0x2a2a5a, emissive: 0x120a2a });
    const podMats = [new THREE.MeshBasicMaterial({ color: 0xe0b0ff }), new THREE.MeshBasicMaterial({ color: 0xff9af0 }), new THREE.MeshBasicMaterial({ color: 0x8affe8 })];
    const vines = [];
    const spots = [[-4.2, 10, 1], [4.6, 10, -2], [-3.6, 11, -9], [3.8, 11, -12], [-5.2, 9, 4.5], [5.0, 9.5, 3.5], [-2.5, 12, -20]];
    spots.forEach(([x, y, z], i) => {
      const len = 4 + rng() * 4;
      const pts = [];
      for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector3(Math.sin(k * 0.9 + i) * 0.25, -len * k / 6, Math.cos(k * 0.7) * 0.15));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.035, 4), vineMat));
      for (let k = 1; k <= 6; k++) {
        if (rng() < 0.3) continue;
        const pod = new THREE.Mesh(new THREE.SphereGeometry(0.06 + rng() * 0.06, 8, 6), podMats[(i + k) % 3]);
        pod.position.copy(pts[k]); g.add(pod);
      }
      g.position.set(x, y, z);
      scene.add(g); vines.push(g);
    });
    updaters.push((dt, t) => vines.forEach((v, i) => { v.rotation.z = Math.sin(t * 0.6 + i) * 0.05; v.rotation.x = Math.cos(t * 0.45 + i * 2) * 0.04; }));
  });

  /* --- Silhouet-lagen met bomen in de verte (diepte) ---------------- */
  safe('silhouettes', () => {
    function makeLayer(seed, col, glowCol, w, h) {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
      const g = c.getContext('2d'); const r = makeRng(seed);
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, 512);
      for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 400 + Math.sin(x * 0.01 + seed) * 25 + r() * 10);
      g.lineTo(1024, 512); g.fill();
      for (let i = 0; i < 34; i++) {           // hoge stammen met kruinen
        let x = r() * 1024; if (Math.abs(x - 512) < 90) x += 200;   // midden vrij voor de poort
        const hh = 200 + r() * 300, ww = 4 + r() * 10;
        g.fillRect(x - ww / 2, 512 - hh, ww, hh);
        g.beginPath(); g.ellipse(x, 512 - hh, 30 + r() * 50, 20 + r() * 30, 0, 0, 6.28); g.fill();
        for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x, 512 - hh * (0.4 + k * 0.15)); g.lineTo(x + (r() - 0.5) * 120, 512 - hh * (0.55 + k * 0.15)); g.lineWidth = 3; g.strokeStyle = col; g.stroke(); }
      }
      for (let i = 0; i < 140; i++) {          // gloeipuntjes
        g.fillStyle = glowCol[(r() * glowCol.length) | 0];
        g.globalAlpha = 0.3 + r() * 0.7;
        g.beginPath(); g.arc(r() * 1024, 150 + r() * 362, 0.8 + r() * 2, 0, 6.28); g.fill();
      }
      g.globalAlpha = 1;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; ownTextures.push(tex);
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    }
    const far = makeLayer(11, '#2a1a6a', ['#d8b0ff', '#ff6ad5', '#5fd8ff'], 220, 110);
    far.position.set(0, 18, -95); far.renderOrder = -2; scene.add(far);
    const near = makeLayer(29, '#1a1050', ['#ffd36a', '#ff6ad5', '#e0c0ff', '#3ff0d0'], 150, 75);
    near.position.set(0, 14, -68); near.renderOrder = -1; scene.add(near);
  });

  /* --- Lichtbundels (god rays) -------------------------------------- */
  safe('lightShafts', () => {
    if (has('createLightShafts')) {
      const ls = env.createLightShafts({ count: 7, area: 22, height: 30, color: 0x9a8aff });
      if (ls?.group) { ls.group.position.set(-0.5, 0.5, -30); scene.add(ls.group); addUpd(ls); return; }
    }
    const c = document.createElement('canvas'); c.width = 64; c.height = 256;
    const g = c.getContext('2d');
    const gx = g.createLinearGradient(0, 0, 64, 0);
    gx.addColorStop(0, 'rgba(150,170,255,0)'); gx.addColorStop(0.5, 'rgba(170,180,255,1)'); gx.addColorStop(1, 'rgba(150,170,255,0)');
    g.fillStyle = gx; g.fillRect(0, 0, 64, 256);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, 256);
    gy.addColorStop(0, 'rgba(0,0,0,1)'); gy.addColorStop(0.7, 'rgba(0,0,0,.5)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gy; g.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c); ownTextures.push(tex);
    const beams = [];
    for (const [x, z, w, rot, op, col] of [[-3, -30, 3.2, 0.06, 0.28, 0x8a9aff], [2.5, -34, 2.4, -0.05, 0.24, 0xb08aff], [-6, -22, 2.6, 0.08, 0.2, 0x6a8aff],
      [5.5, -24, 2.0, -0.06, 0.2, 0xc08aff], [0.5, -40, 3.0, 0.02, 0.26, 0x9ab0ff], [-1.5, -16, 1.6, 0.05, 0.14, 0xa08aff]]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, 30), new THREE.MeshBasicMaterial({ map: tex, color: col, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      b.position.set(x, 13, z); b.rotation.z = rot; b.userData.op = op;
      scene.add(b); beams.push(b);
    }
    updaters.push((dt, t) => beams.forEach((b, i) => { b.material.opacity = b.userData.op * (0.7 + 0.3 * Math.sin(t * 0.4 + i * 2)); }));
  });

  /* --- Lage mist ---------------------------------------------------- */
  safe('mist', () => {
    if (has('createMist')) {
      const m = env.createMist({ width: 22, depth: 44, color: 0xb89aff });
      if (m?.group) { m.group.position.set(-0.5, 0.7, -18); scene.add(m.group); addUpd(m); return; }
    }
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); const r2 = makeRng(9);
    for (let i = 0; i < 40; i++) {
      const x = 30 + r2() * 196, y = 30 + r2() * 196, r = 30 + r2() * 50;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(c); ownTextures.push(tex);
    const layers = [];
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: i % 2 ? 0xb89aff : 0x9ab8ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(22, 14), mat);
      pl.rotation.x = -Math.PI / 2;
      const z = -4 - i * 8;
      pl.position.set((i % 2 ? 2 : -2), waterLevel(z) + 0.9 + i * 0.15, z);
      scene.add(pl); layers.push(pl);
    }
    updaters.push((dt, t) => layers.forEach((l, i) => { l.position.x = (i % 2 ? 2 : -2) + Math.sin(t * 0.08 + i) * 2.5; l.material.opacity = 0.4 + Math.sin(t * 0.3 + i) * 0.12; }));
  });

  /* --- Zwevende sporen / roze+goud vuurvliegjes --------------------- */
  safe('spores', () => {
    const N = 240;
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3), col = new Float32Array(N * 3); const seeds = [];
    const palette = [new THREE.Color(0xff6ad5), new THREE.Color(0xd8b0ff), new THREE.Color(0xffd36a), new THREE.Color(0xffffff), new THREE.Color(0xb05aff)];
    for (let i = 0; i < N; i++) {
      seeds.push([(rng() - 0.5) * 18, 8 - rng() * 44, rng() * 9, 0.1 + rng() * 0.3, rng() * 6.28]);
      const c = palette[i % palette.length]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tex = glowDot(); ownTextures.push(tex);
    const mat = new THREE.PointsMaterial({ size: 0.17, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    scene.add(new THREE.Points(geo, mat));
    updaters.push((dt, t) => {
      for (let i = 0; i < N; i++) {
        const s = seeds[i];
        p[i * 3] = s[0] + Math.sin(t * 0.3 + s[4]) * 0.8;
        p[i * 3 + 1] = 0.3 + (s[2] + t * s[3]) % 9;
        p[i * 3 + 2] = s[1] + Math.cos(t * 0.25 + s[4]) * 0.8;
      }
      geo.attributes.position.needsUpdate = true;
    });
  });

  /* --- Vuurvliegjes + sterretjes uit env --------------------------- */
  const ff1 = safe('fireflies', () => has('createFireflies') ? env.createFireflies(scene, { count: 240, center: new THREE.Vector3(0, 0.4, -14), radius: 18, height: 6, size: 0.2 }) : null);
  addUpd(ff1);
  const ff2 = safe('fireflies2', () => has('createFireflies') ? env.createFireflies(scene, { count: 90, center: new THREE.Vector3(0.5, 0.3, 3), radius: 5, height: 3, size: 0.13 }) : null);
  addUpd(ff2);
  const sparkles = safe('sparkles', () => has('createSparkles') ? env.createSparkles(scene, { max: 300 }) : null);
  if (sparkles) {
    let next = 0.8;
    const bp = new THREE.Vector3();
    const burstSpots = [[-1.2, 2.3, 5.0], [3.4, 2.6, 5.4], [-4.8, 2.9, 4.2], [-5.6, 3.4, -6], [4.6, 2.9, -8.2], [2.1, 0.9, C1 + 0.6], [PORTAL.x, PORTAL.y, PORTAL.z + 1]];
    updaters.push((dt) => {
      next -= dt;
      if (next <= 0) {
        next = 0.5 + Math.random() * 1.1;
        const s = burstSpots[(Math.random() * burstSpots.length) | 0];
        bp.set(s[0], s[1], s[2]);
        try { sparkles.burst(bp, 10, [0xff6ad5, 0xd8b0ff, 0xfff3a0, 0x3ff0d0]); } catch (e) { /* stil */ }
      }
      try { sparkles.update(dt); } catch (e) { /* stil */ }
    });
  }

  /* --- Licht flikkert zacht ----------------------------------------- */
  updaters.push((dt, t) => {
    tealLight.intensity = 12 + Math.sin(t * 1.7) * 2.5 + Math.sin(t * 4.3) * 1;
    pinkLight.intensity = 12 + Math.sin(t * 1.3 + 1) * 2.5;
  });

  /* --- Camera: langzame filmische drift + reageert op de aanwijzer --- */
  const camBase = new THREE.Vector3(-0.6, 2.1, 10.5);
  const lookBase = new THREE.Vector3(-0.4, 3.6, -30);
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  const onPointer = (e) => {
    ptr.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    ptr.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });
  const _size = new THREE.Vector2();
  const _look = new THREE.Vector3();

  function update(dt, t) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    // beeldverhouding volgen (staand op telefoon: breder blikveld)
    renderer.getSize(_size);
    const aspect = _size.y > 0 ? _size.x / _size.y : 1;
    const fov = aspect < 1 ? THREE.MathUtils.clamp(52 / Math.pow(aspect, 0.5), 52, 76) : 52;
    if (Math.abs(camera.aspect - aspect) > 1e-3 || Math.abs(camera.fov - fov) > 0.01) {
      camera.aspect = aspect; camera.fov = fov; camera.updateProjectionMatrix();
    }
    const k = 1 - Math.exp(-dt * 2.2);
    ptr.sx += (ptr.x - ptr.sx) * k; ptr.sy += (ptr.y - ptr.sy) * k;
    camera.position.set(
      camBase.x + Math.sin(t * 0.07) * 0.9 + ptr.sx * 0.8,
      camBase.y + Math.sin(t * 0.11) * 0.2 - ptr.sy * 0.3,
      camBase.z + Math.sin(t * 0.05) * 1.2,
    );
    const lookY = aspect > 1 ? lookBase.y + 3.4 : lookBase.y;
    _look.set(lookBase.x + Math.sin(t * 0.09 + 1) * 1.2 + ptr.sx * 1.6, lookY + Math.sin(t * 0.13) * 0.4 - ptr.sy * 0.8, lookBase.z);
    camera.lookAt(_look);
    for (const u of updaters) u(dt, t);
  }
  update(0, 0);

  function dispose() {
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('pointerdown', onPointer);
    const seen = new Set();
    scene.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (seen.has(m)) continue; seen.add(m);
        for (const key of ['map', 'emissiveMap', 'alphaMap']) if (m[key] && !seen.has(m[key])) { seen.add(m[key]); m[key].dispose(); }
        m.dispose();
      }
    });
    ownTextures.forEach((tx) => tx.dispose());
    scene.clear();
    frogs.length = 0; updaters.length = 0;
  }

  return { scene, camera, update, dispose };
}

/* ------------------------------------------------------------------ */
/*  Gedeelde DOM-stijl (één keer injecteren, prefix sm-)                */
/* ------------------------------------------------------------------ */

const FONT = `'Baloo 2', 'Trebuchet MS', system-ui, sans-serif`;
function injectStyle() {
  if (document.getElementById('sm-style')) return;
  const st = document.createElement('style');
  st.id = 'sm-style';
  st.textContent = `
.sm-layer{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
  font-family:${FONT};color:#fff;pointer-events:none;z-index:10;overflow:hidden;
  padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
.sm-layer.sm-hidden{display:none}
.sm-layer *{box-sizing:border-box}
/* ---------- Titel ---------- */
.sm-title{background:linear-gradient(180deg,rgba(10,5,35,.6) 0%,rgba(10,5,35,0) 30%,rgba(10,5,35,0) 68%,rgba(10,5,35,.7) 100%);
  justify-content:space-between}
.sm-title-top{margin-top:calc(clamp(28px,8vh,90px) + env(safe-area-inset-top));display:flex;flex-direction:column;align-items:center;padding:0 14px;
  animation:sm-drop .9s cubic-bezier(.2,1.4,.4,1) both}
.sm-badge{font-size:clamp(12px,3.4vw,16px);letter-spacing:.2em;text-transform:uppercase;color:#f0dcff;
  text-shadow:0 0 10px #b05aff,0 1px 2px #000;margin-bottom:2px}
.sm-h1{margin:0;text-align:center;line-height:.9;font-weight:800;font-size:clamp(26px,min(14vw,15vh),108px);
  display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 5px 0 #2a0f5a) drop-shadow(0 0 22px rgba(216,176,255,.6))}
.sm-h1 .sm-row{display:flex;white-space:nowrap}
.sm-h1 .sm-small{font-size:.42em;color:#e8f8ff;margin:.1em 0 .02em;text-shadow:0 0 12px #5fd8ff;letter-spacing:.05em}
.sm-ch{display:inline-block;background:linear-gradient(180deg,#fff9c0 0%,#ffd35a 45%,#ff8a3c 100%);
  -webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-stroke:2px #4a1680;
  animation:sm-bob 2.4s ease-in-out infinite;transform-origin:50% 90%;padding:0 .01em}
.sm-row.sm-pink .sm-ch{background:linear-gradient(180deg,#ffe8ff 0%,#ff9ae6 45%,#b45aff 100%);-webkit-background-clip:text;background-clip:text}
.sm-ch.sm-sp{width:.28em}
.sm-sub{margin-top:12px;font-size:clamp(16px,4.6vw,24px);font-weight:600;color:#f0e8ff;text-align:center;
  text-shadow:0 2px 0 #2a0f5a,0 0 14px rgba(176,90,255,.9);animation:sm-fade 1.4s .5s both}
.sm-title-bottom{margin-bottom:calc(clamp(30px,8vh,80px) + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:14px;
  animation:sm-rise .9s .3s cubic-bezier(.2,1.3,.4,1) both}
.sm-btn{pointer-events:auto;cursor:pointer;border:0;outline:0;font-family:${FONT};font-weight:800;color:#3a0f4a;
  min-height:64px;padding:8px 46px 4px;border-radius:40px;font-size:clamp(28px,8vw,38px);letter-spacing:.02em;
  background:linear-gradient(180deg,#fff6a8 0%,#ffcf3a 50%,#ff9a2a 100%);
  box-shadow:0 6px 0 #b4501a,0 10px 18px rgba(0,0,0,.4),0 0 30px rgba(255,211,90,.8),inset 0 3px 0 rgba(255,255,255,.7);
  animation:sm-pulse 1.8s ease-in-out infinite;position:relative;display:inline-flex;align-items:center;gap:12px;
  transition:transform .1s;touch-action:manipulation}
.sm-btn:active{transform:translateY(4px) scale(.97)}
.sm-btn .sm-play{width:0;height:0;border-left:20px solid #3a0f4a;border-top:13px solid transparent;border-bottom:13px solid transparent;margin-top:-3px}
.sm-hint{font-size:14px;color:#e8dcff;opacity:.9;text-shadow:0 1px 4px #000;animation:sm-fade 2s 1.2s both}
.sm-ff{position:absolute;width:6px;height:6px;border-radius:50%;background:#fff3a0;
  box-shadow:0 0 8px 3px rgba(255,211,90,.8),0 0 18px 6px rgba(255,180,60,.3);animation:sm-float 7s ease-in-out infinite}
.sm-ff.sm-c{background:#f4e0ff;box-shadow:0 0 8px 3px rgba(216,176,255,.85),0 0 18px 6px rgba(176,90,255,.35)}
.sm-ff.sm-p{background:#ffd0f4;box-shadow:0 0 8px 3px rgba(255,106,213,.8),0 0 18px 6px rgba(255,106,213,.3)}
@media (max-height:520px){
  .sm-title-top{margin-top:calc(6px + env(safe-area-inset-top))}
  .sm-badge{font-size:11px;margin-bottom:0}
  .sm-sub{margin-top:4px;font-size:clamp(12px,4vh,18px)}
  .sm-title-bottom{margin-bottom:calc(8px + env(safe-area-inset-bottom));gap:4px}
  .sm-btn{min-height:min(56px,15vh);padding:4px 34px 2px;font-size:clamp(20px,8vh,32px)}
  .sm-hint{font-size:12px}
  .sm-card{height:calc(100vh - 16px);width:min(96vw,860px);padding:6px}
  .sm-card-head{font-size:clamp(14px,5vh,22px);top:-4px;padding:3px 18px 0}
  .sm-card-foot{padding:4px 4px 0}
  .sm-lvl b{font-size:clamp(14px,5vh,22px)}.sm-lvl span{font-size:11px}
  .sm-card .sm-btn{min-height:min(52px,14vh);font-size:clamp(20px,7vh,28px)}
  .sm-mapwrap{padding:6px}
}
@media (max-height:340px){.sm-badge,.sm-hint{display:none}.sm-h1 .sm-small{margin:0}}
@keyframes sm-bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-.07em) rotate(3deg)}}
@keyframes sm-pulse{0%,100%{box-shadow:0 6px 0 #b4501a,0 10px 18px rgba(0,0,0,.4),0 0 22px rgba(255,211,90,.6),inset 0 3px 0 rgba(255,255,255,.7)}
  50%{box-shadow:0 6px 0 #b4501a,0 10px 18px rgba(0,0,0,.4),0 0 44px rgba(255,211,90,1),0 0 70px rgba(255,106,213,.5),inset 0 3px 0 rgba(255,255,255,.7)}}
@keyframes sm-float{0%{transform:translate(0,0);opacity:0}15%{opacity:1}50%{transform:translate(var(--dx),var(--dy))}85%{opacity:1}100%{transform:translate(0,calc(var(--dy) * 2));opacity:0}}
@keyframes sm-drop{from{transform:translateY(-60px) scale(.8);opacity:0}to{transform:none;opacity:1}}
@keyframes sm-rise{from{transform:translateY(60px);opacity:0}to{transform:none;opacity:1}}
@keyframes sm-fade{from{opacity:0}to{opacity:1}}
/* ---------- Kaart ---------- */
.sm-mapwrap{background:radial-gradient(ellipse at 50% 50%,rgba(10,6,40,.2),rgba(10,6,40,.7));
  padding:max(14px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}
.sm-card{pointer-events:auto;position:relative;width:min(94vw,860px);height:min(88vh,560px);display:flex;flex-direction:column;
  border-radius:22px;padding:10px;background:linear-gradient(160deg,#6a3a1a,#3a1d0c);
  box-shadow:0 0 0 3px #2a1206,0 18px 40px rgba(0,0,0,.6),0 0 60px rgba(176,90,255,.5);animation:sm-cardin .7s cubic-bezier(.2,1.3,.4,1) both}
@media (orientation:portrait){.sm-card{height:min(86vh,860px);width:min(95vw,560px)}}
.sm-card-head{position:absolute;left:50%;top:-8px;transform:translateX(-50%);z-index:2;white-space:nowrap;
  font-weight:800;font-size:clamp(18px,5vw,26px);color:#fff4d0;padding:5px 26px 1px;border-radius:12px;
  background:linear-gradient(180deg,#a0302a,#6a1a18);box-shadow:0 4px 0 #3a0c0a,0 6px 12px rgba(0,0,0,.4);text-shadow:0 2px 0 #3a0c0a}
.sm-canvas-box{position:relative;flex:1;min-height:0;border-radius:14px;overflow:hidden}
.sm-canvas-box canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:manipulation;cursor:pointer}
.sm-card-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 4px 2px}
.sm-lvl{display:flex;flex-direction:column;line-height:1.05;min-width:0}
.sm-lvl b{font-size:clamp(17px,4.4vw,26px);color:#ffe9a8;text-shadow:0 2px 0 #2a1206;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sm-lvl span{font-size:13px;color:#e8c890}
.sm-card .sm-btn{min-height:58px;padding:6px 22px 2px;font-size:clamp(26px,7vw,32px);flex-shrink:0}
.sm-toast{position:absolute;left:50%;bottom:14px;transform:translate(-50%,20px);background:rgba(42,15,90,.92);color:#fff;
  padding:6px 16px 3px;border-radius:14px;font-size:16px;opacity:0;transition:all .25s;pointer-events:none;white-space:nowrap;
  box-shadow:0 0 16px rgba(176,90,255,.7)}
.sm-toast.sm-on{opacity:1;transform:translate(-50%,0)}
@keyframes sm-cardin{from{transform:scale(.6) rotate(-4deg);opacity:0}to{transform:none;opacity:1}}
`;
  document.head.appendChild(st);
}

function addCssFireflies(layer, n) {
  for (let i = 0; i < n; i++) {
    const d = document.createElement('div');
    d.className = 'sm-ff' + (i % 3 === 1 ? ' sm-c' : i % 3 === 2 ? ' sm-p' : '');
    d.style.left = (Math.random() * 100).toFixed(1) + '%';
    d.style.top = (Math.random() * 100).toFixed(1) + '%';
    d.style.setProperty('--dx', ((Math.random() - 0.5) * 80).toFixed(0) + 'px');
    d.style.setProperty('--dy', (-20 - Math.random() * 60).toFixed(0) + 'px');
    d.style.animationDuration = (5 + Math.random() * 6).toFixed(1) + 's';
    d.style.animationDelay = (-Math.random() * 8).toFixed(1) + 's';
    const s = 3 + Math.random() * 4; d.style.width = d.style.height = s.toFixed(1) + 'px';
    layer.appendChild(d);
  }
}

/* ------------------------------------------------------------------ */
/*  2. createTitle — titelscherm                                       */
/* ------------------------------------------------------------------ */

export function createTitle(container, { onStart } = {}) {
  injectStyle();
  const el = document.createElement('div');
  el.className = 'sm-layer sm-title sm-hidden';
  addCssFireflies(el, 22);

  const top = document.createElement('div'); top.className = 'sm-title-top';
  const badge = document.createElement('div'); badge.className = 'sm-badge'; badge.textContent = '✦ Een nacht vol magie ✦';
  const h1 = document.createElement('h1'); h1.className = 'sm-h1';
  let delay = 0;
  const row = (text, cls = '') => {
    const r = document.createElement('div'); r.className = 'sm-row ' + cls;
    for (const ch of text) {
      const s = document.createElement('span');
      s.className = 'sm-ch' + (ch === ' ' ? ' sm-sp' : '');
      s.textContent = ch === ' ' ? '\u00a0' : ch;
      s.style.animationDelay = (-(delay += 0.17)).toFixed(2) + 's';
      r.appendChild(s);
    }
    return r;
  };
  h1.appendChild(row('Snuf'));
  const en = document.createElement('div'); en.className = 'sm-row sm-small'; en.textContent = 'en de';
  h1.appendChild(en);
  h1.appendChild(row('Reuzenvogel', 'sm-pink'));
  const sub = document.createElement('div'); sub.className = 'sm-sub'; sub.textContent = 'Een magisch jungle-avontuur';
  top.append(badge, h1, sub);

  const bottom = document.createElement('div'); bottom.className = 'sm-title-bottom';
  const btn = document.createElement('button'); btn.className = 'sm-btn'; btn.type = 'button';
  btn.innerHTML = '<span class="sm-play"></span><span>Spelen</span>';
  btn.addEventListener('click', (e) => { e.stopPropagation(); onStart?.(); });
  const hint = document.createElement('div'); hint.className = 'sm-hint'; hint.textContent = '🎧 Zet je geluid aan voor de jungle!';
  bottom.append(btn, hint);

  el.append(top, bottom);
  container.appendChild(el);

  return {
    el,
    show() { el.classList.remove('sm-hidden'); },
    hide() { el.classList.add('sm-hidden'); },
  };
}

/* ------------------------------------------------------------------ */
/*  3. createMapCard — geïllustreerde schatkaart                       */
/* ------------------------------------------------------------------ */

const DEFAULT_LEVELS = [
  { name: 'Het Fluisterwoud', unlocked: true },
  { name: 'Kristalgrotten', unlocked: false },
  { name: 'Wolkenbrug', unlocked: false },
  { name: 'Vogelnest-top', unlocked: false },
  { name: 'Sterrenmeer', unlocked: false },
];

// Knooppunt-posities (genormaliseerd) voor staand en liggend formaat
const NODES_PORTRAIT = [[0.3, 0.86], [0.7, 0.67], [0.32, 0.5], [0.67, 0.32], [0.34, 0.14]];
const NODES_LANDSCAPE = [[0.1, 0.72], [0.3, 0.4], [0.5, 0.7], [0.7, 0.36], [0.89, 0.62]];

export function createMapCard(container, { onPlay, levels } = {}) {
  injectStyle();
  const lv = DEFAULT_LEVELS.map((d, i) => ({ ...d, ...(Array.isArray(levels) && levels[i] ? levels[i] : {}) }));

  const el = document.createElement('div');
  el.className = 'sm-layer sm-mapwrap sm-hidden';
  const card = document.createElement('div'); card.className = 'sm-card';
  const head = document.createElement('div'); head.className = 'sm-card-head'; head.textContent = 'Kaart van de Jungle';
  const box = document.createElement('div'); box.className = 'sm-canvas-box';
  const canvas = document.createElement('canvas'); box.appendChild(canvas);
  const toast = document.createElement('div'); toast.className = 'sm-toast'; box.appendChild(toast);
  const foot = document.createElement('div'); foot.className = 'sm-card-foot';
  const info = document.createElement('div'); info.className = 'sm-lvl';
  const btn = document.createElement('button'); btn.className = 'sm-btn'; btn.type = 'button';
  btn.innerHTML = '<span class="sm-play"></span><span>Speel</span>';
  foot.append(info, btn);
  card.append(head, box, foot);
  el.appendChild(card);
  container.appendChild(el);

  let selected = 0;   // index van gekozen level (standaard level 1)
  function setInfo() {
    info.innerHTML = '';
    const b = document.createElement('b'); b.textContent = `${selected + 1}. ${lv[selected].name}`;
    const s = document.createElement('span'); s.textContent = 'Zoek Pip bij de Reuzenboom!';
    info.append(b, s);
  }
  setInfo();
  btn.addEventListener('click', (e) => { e.stopPropagation(); onPlay?.(selected + 1); });

  const ctx = canvas.getContext('2d');
  const staticCanvas = document.createElement('canvas');
  const sctx = staticCanvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, nodes = [], route = [], raf = 0, shown = false, lastT = 0;
  const shakes = new Array(lv.length).fill(0);

  function layout() {
    const r = box.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    staticCanvas.width = canvas.width; staticCanvas.height = canvas.height;
    const src = W / H < 0.95 ? NODES_PORTRAIT : NODES_LANDSCAPE;
    nodes = lv.map((l, i) => ({ x: src[i % src.length][0] * W, y: src[i % src.length][1] * H }));
    // gladde route via Catmull-Rom
    route = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const p0 = nodes[Math.max(0, i - 1)], p1 = nodes[i], p2 = nodes[i + 1], p3 = nodes[Math.min(nodes.length - 1, i + 2)];
      for (let k = 0; k < 24; k++) {
        const t = k / 24, t2 = t * t, t3 = t2 * t;
        route.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
          seg: i,
        });
      }
    }
    route.push({ ...nodes[nodes.length - 1], seg: nodes.length - 2 });
    drawStatic();
    return true;
  }

  const unit = () => Math.min(W, H) / 100;   // schaal voor de tekeningetjes
  function nearRoute(x, y, d) {
    for (const p of route) if (Math.hypot(p.x - x, p.y - y) < d) return true;
    for (const n of nodes) if (Math.hypot(n.x - x, n.y - y) < d * 1.7) return true;
    return false;
  }

  /* ---- Tekenfuncties (statische laag) ---- */
  function tree(g, x, y, s, hue) {
    g.fillStyle = '#5a3a1a'; g.fillRect(x - s * 0.12, y - s * 0.5, s * 0.24, s * 0.55);
    const cols = [['#2f7a5a', '#1f5a44'], ['#2a6a8a', '#1a4a6a'], ['#5a4aa8', '#3a2f7a'], ['#3a8a5a', '#246040']][hue % 4];
    g.fillStyle = cols[1]; g.beginPath(); g.arc(x, y - s * 0.75, s * 0.5, 0, 6.28); g.fill();
    g.fillStyle = cols[0]; g.beginPath(); g.arc(x - s * 0.08, y - s * 0.82, s * 0.38, 0, 6.28); g.fill();
    g.strokeStyle = 'rgba(40,20,5,.55)'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.arc(x, y - s * 0.75, s * 0.5, 0, 6.28); g.stroke();
  }
  function palm(g, x, y, s) {
    g.strokeStyle = '#6a4220'; g.lineWidth = s * 0.12; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + s * 0.2, y - s * 0.6, x + s * 0.05, y - s * 1.1); g.stroke();
    g.fillStyle = '#2f8a6a';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.75;
      g.beginPath(); g.ellipse(x + s * 0.05 + Math.cos(a) * s * 0.35, y - s * 1.1 + Math.sin(a) * s * 0.2 + s * 0.08, s * 0.38, s * 0.1, a, 0, 6.28); g.fill();
    }
  }
  function mushroom(g, x, y, s, col) {
    g.fillStyle = '#f4ead0'; g.fillRect(x - s * 0.12, y - s * 0.55, s * 0.24, s * 0.55);
    g.fillStyle = col; g.beginPath(); g.ellipse(x, y - s * 0.55, s * 0.45, s * 0.32, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#fff8e0';
    g.beginPath(); g.arc(x - s * 0.18, y - s * 0.7, s * 0.07, 0, 6.28); g.arc(x + s * 0.15, y - s * 0.66, s * 0.06, 0, 6.28); g.fill();
    g.strokeStyle = 'rgba(40,20,5,.6)'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.ellipse(x, y - s * 0.55, s * 0.45, s * 0.32, 0, Math.PI, 0); g.closePath(); g.stroke();
  }
  function mountain(g, x, y, s) {
    g.fillStyle = '#7a6a8a'; g.beginPath(); g.moveTo(x - s, y); g.lineTo(x, y - s * 1.3); g.lineTo(x + s, y); g.fill();
    g.fillStyle = '#5a4a6a'; g.beginPath(); g.moveTo(x, y - s * 1.3); g.lineTo(x + s, y); g.lineTo(x + s * 0.15, y); g.fill();
    g.fillStyle = '#fbf6ff'; g.beginPath(); g.moveTo(x - s * 0.3, y - s * 0.9); g.lineTo(x, y - s * 1.3); g.lineTo(x + s * 0.3, y - s * 0.9);
    g.lineTo(x + s * 0.12, y - s * 0.98); g.lineTo(x, y - s * 0.86); g.lineTo(x - s * 0.14, y - s * 0.98); g.fill();
    g.strokeStyle = 'rgba(40,20,5,.6)'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.moveTo(x - s, y); g.lineTo(x, y - s * 1.3); g.lineTo(x + s, y); g.stroke();
  }
  function crystal(g, x, y, s) {
    const cs = ['#a07aff', '#7a4cff', '#c8a8ff'];
    for (let i = -1; i <= 1; i++) {
      g.fillStyle = cs[i + 1];
      g.beginPath(); g.moveTo(x + i * s * 0.28 - s * 0.14, y); g.lineTo(x + i * s * 0.32, y - s * (i ? 0.7 : 1.05)); g.lineTo(x + i * s * 0.28 + s * 0.14, y); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(40,10,70,.6)'; g.lineWidth = Math.max(1, s * 0.04); g.stroke();
    }
  }
  function cloud(g, x, y, s) {
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(x - s * 0.5, y, s * 0.35, 0, 6.28); g.arc(x, y - s * 0.2, s * 0.48, 0, 6.28); g.arc(x + s * 0.5, y, s * 0.36, 0, 6.28); g.fill();
    g.fillStyle = '#e4e8ff'; g.fillRect(x - s * 0.85, y, s * 1.7, s * 0.25);
    g.strokeStyle = 'rgba(70,70,140,.5)'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.arc(x, y - s * 0.2, s * 0.48, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }
  function star(g, x, y, r, col) {
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }

  function drawStatic() {
    const g = sctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const u = unit();
    const rr = makeRng(42);
    const portrait = W / H < 0.95;

    // perkament met gescheurde randen
    g.save();
    g.beginPath();
    const pad = 3, steps = 60;
    for (let i = 0; i <= steps; i++) g.lineTo(pad + (W - 2 * pad) * i / steps, pad + rr() * 5);
    for (let i = 0; i <= steps; i++) g.lineTo(W - pad - rr() * 5, pad + (H - 2 * pad) * i / steps);
    for (let i = steps; i >= 0; i--) g.lineTo(pad + (W - 2 * pad) * i / steps, H - pad - rr() * 5);
    for (let i = steps; i >= 0; i--) g.lineTo(pad + rr() * 5, pad + (H - 2 * pad) * i / steps);
    g.closePath();
    g.clip();
    const base = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.75);
    base.addColorStop(0, '#f6e6b8'); base.addColorStop(0.6, '#e8cf92'); base.addColorStop(1, '#a87a3a');
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {             // vlekjes
      g.fillStyle = `rgba(120,80,30,${0.04 + rr() * 0.08})`;
      g.beginPath(); g.arc(rr() * W, rr() * H, 1 + rr() * 6 * (rr() < 0.1 ? 3 : 1), 0, 6.28); g.fill();
    }
    g.strokeStyle = 'rgba(110,70,25,.18)'; g.lineWidth = 2;   // vouwlijnen
    g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
    edge.addColorStop(0, 'rgba(90,40,10,0)'); edge.addColorStop(1, 'rgba(90,40,10,.55)');
    g.fillStyle = edge; g.fillRect(0, 0, W, H);

    // ---- rivier ----
    g.lineCap = 'round'; g.lineJoin = 'round';
    const river = portrait
      ? [[-0.05, 0.58], [0.25, 0.62], [0.5, 0.78], [0.72, 0.84], [1.05, 0.95]]
      : [[0.15, -0.05], [0.2, 0.25], [0.18, 0.55], [0.3, 0.85], [0.42, 1.05]];
    const riverPath = () => {
      g.beginPath(); g.moveTo(river[0][0] * W, river[0][1] * H);
      for (let i = 1; i < river.length - 1; i++) {
        const mx = (river[i][0] + river[i + 1][0]) / 2 * W, my = (river[i][1] + river[i + 1][1]) / 2 * H;
        g.quadraticCurveTo(river[i][0] * W, river[i][1] * H, mx, my);
      }
      g.lineTo(river[river.length - 1][0] * W, river[river.length - 1][1] * H);
    };
    riverPath(); g.strokeStyle = '#3a6a9a'; g.lineWidth = u * 6.5; g.stroke();
    riverPath(); g.strokeStyle = '#7ad0ec'; g.lineWidth = u * 5; g.stroke();
    riverPath(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = u * 0.6; g.setLineDash([u * 2, u * 3]); g.stroke(); g.setLineDash([]);

    // ---- sterrenmeer (bij level 5) ----
    const n5 = nodes[4] || nodes[nodes.length - 1];
    const lakeX = n5.x + (portrait ? u * 22 : u * 1), lakeY = n5.y + (portrait ? u * 4 : u * 17);
    g.fillStyle = '#2a3a8a'; g.beginPath(); g.ellipse(lakeX, lakeY, u * 15, u * 7, 0, 0, 6.28); g.fill();
    g.fillStyle = '#3f5ab8'; g.beginPath(); g.ellipse(lakeX, lakeY - u * 0.6, u * 13, u * 5.6, 0, 0, 6.28); g.fill();
    for (let i = 0; i < 7; i++) star(g, lakeX + (rr() - 0.5) * u * 20, lakeY + (rr() - 0.5) * u * 7, u * (0.8 + rr() * 0.9), '#fff3a0');
    g.strokeStyle = 'rgba(40,20,5,.6)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(lakeX, lakeY, u * 15, u * 7, 0, 0, 6.28); g.stroke();

    // ---- bergen + nest bij level 4 ----
    const n4 = nodes[3];
    if (n4) {
      mountain(g, n4.x + u * 10, n4.y + u * 2, u * 9);
      mountain(g, n4.x - u * 7, n4.y + u * 4, u * 6.5);
      g.fillStyle = '#8a5a2a'; g.beginPath(); g.ellipse(n4.x + u * 10, n4.y - u * 9.5, u * 3.2, u * 1.3, 0, 0, 6.28); g.fill();
      g.strokeStyle = '#5a3a1a'; g.lineWidth = 1.2;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(n4.x + u * (7.5 + i), n4.y - u * 10); g.lineTo(n4.x + u * (8 + i), n4.y - u * 8.7); g.stroke(); }
    }
    // ---- kristallen bij level 2 ----
    const n2 = nodes[1];
    if (n2) { crystal(g, n2.x - u * 11, n2.y + u * 4, u * 6); crystal(g, n2.x + u * 10, n2.y - u * 2, u * 4.5); crystal(g, n2.x + u * 3, n2.y + u * 12, u * 3.5); }
    // ---- wolkenbrug bij level 3 ----
    const n3 = nodes[2];
    if (n3) {
      const bx = n3.x + (portrait ? u * 1 : u * 2), by = n3.y - u * 12;
      g.strokeStyle = '#7a4a20'; g.lineWidth = u * 0.8;
      g.beginPath(); g.moveTo(bx - u * 12, by); g.quadraticCurveTo(bx, by + u * 5, bx + u * 12, by); g.stroke();
      for (let i = -5; i <= 5; i++) {
        const t = (i + 5) / 10, px = bx - u * 12 + t * u * 24, py = by + 4 * t * (1 - t) * u * 2.5;
        g.fillStyle = '#a06a30'; g.fillRect(px - u * 0.9, py - u * 0.3, u * 1.8, u * 1.4);
      }
      cloud(g, bx - u * 13, by + u * 1, u * 6); cloud(g, bx + u * 13, by + u * 1, u * 6);
    }
    // ---- paddenstoelen rond level 1 ----
    const n1 = nodes[0];
    if (n1) {
      mushroom(g, n1.x - u * 12, n1.y + u * 2, u * 6, '#c050e0');
      mushroom(g, n1.x + u * 11, n1.y + u * 6, u * 4.5, '#ff6ab0');
      mushroom(g, n1.x + u * 15, n1.y - u * 1, u * 3, '#ff8a3c');
    }

    // ---- verspreide bomen (niet op de route) ----
    let placed = 0;
    for (let i = 0; i < 500 && placed < 48; i++) {
      const x = u * 4 + rr() * (W - u * 8), y = u * 8 + rr() * (H - u * 10);
      const s = u * (3.5 + rr() * 3.5);
      if (nearRoute(x, y - s * 0.4, s * 0.9 + u * 6)) continue;
      if (Math.hypot(x - lakeX, y - lakeY) < u * 17) continue;
      if (rr() < 0.25) palm(g, x, y, s); else tree(g, x, y, s, (rr() * 4) | 0);
      placed++;
    }

    // ---- kompasroos ----
    const cx = portrait ? W - u * 13 : W - u * 11, cy = portrait ? H - u * 11 : u * 13, cr = u * 8;
    g.save(); g.translate(cx, cy);
    g.strokeStyle = 'rgba(80,40,10,.8)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, cr, 0, 6.28); g.stroke();
    g.beginPath(); g.arc(0, 0, cr * 0.75, 0, 6.28); g.stroke();
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2);
      g.fillStyle = i % 2 ? '#7a3a1a' : '#c0402a';
      g.beginPath(); g.moveTo(0, -cr * 1.1); g.lineTo(cr * 0.2, 0); g.lineTo(-cr * 0.2, 0); g.fill();
    }
    g.fillStyle = '#5a2a10'; g.font = `700 ${Math.round(cr * 0.5)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('N', 0, -cr * 1.4);
    g.restore();

    g.fillStyle = 'rgba(90,45,15,.7)'; g.font = `italic 600 ${Math.round(Math.max(11, u * 3.4))}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('hier begint het avontuur…', portrait ? u * 4 : W * 0.55, H - u * 4);
    g.restore(); // clip
  }

  /* ---- Geanimeerde laag ---- */
  function drawPadlock(g, x, y, s) {
    g.strokeStyle = '#4a4a5a'; g.lineWidth = s * 0.22;
    g.beginPath(); g.arc(x, y - s * 0.25, s * 0.42, Math.PI, 0); g.stroke();
    g.fillStyle = '#d8a030'; g.strokeStyle = '#6a4010'; g.lineWidth = s * 0.1;
    g.beginPath();
    if (g.roundRect) g.roundRect(x - s * 0.62, y - s * 0.25, s * 1.24, s * 0.95, s * 0.18); else g.rect(x - s * 0.62, y - s * 0.25, s * 1.24, s * 0.95);
    g.fill(); g.stroke();
    g.fillStyle = '#4a2a08'; g.beginPath(); g.arc(x, y + s * 0.15, s * 0.14, 0, 6.28); g.fill(); g.fillRect(x - s * 0.05, y + s * 0.15, s * 0.1, s * 0.3);
  }
  // Klein Snuf-pionnetje: paddenstoelmannetje met rode hoed (witte stippen) + sprietje met geel lampje,
  // crème gezicht met grote sproetenneus, verschillende oogjes, teal hoodie met gele ster, regenboogsjaal.
  function drawSnuf(g, x, y, s, t) {
    const bob = Math.sin(t * 3) * s * 0.12;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(0, s * 1.2, s * 0.5, s * 0.15, 0, 0, 6.28); g.fill();
    g.translate(0, bob);
    const lw = Math.max(1, s * 0.07); g.lineWidth = lw; g.strokeStyle = '#2a1a30';
    // hoodie
    g.fillStyle = '#1ca88c'; g.beginPath(); g.ellipse(0, s * 0.66, s * 0.58, s * 0.48, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    star(g, 0, s * 0.46, s * 0.15, '#ffd83a');
    // regenboogsjaal
    ['#ff4a4a', '#ffa03a', '#ffe23a', '#4ad04a', '#4a9aff', '#a05aff'].forEach((c, i) => { g.fillStyle = c; g.fillRect(-s * 0.46 + i * s * 0.153, s * 0.12, s * 0.155, s * 0.17); });
    // wantjes: oranje + roze
    g.fillStyle = '#ff9a2a'; g.beginPath(); g.arc(-s * 0.72, s * 0.62, s * 0.13, 0, 6.28); g.fill(); g.stroke();
    g.fillStyle = '#ff7ad0'; g.beginPath(); g.arc(s * 0.72, s * 0.62, s * 0.13, 0, 6.28); g.fill(); g.stroke();
    // gezicht
    g.fillStyle = '#fff0d6'; g.beginPath(); g.arc(0, -s * 0.12, s * 0.42, 0, 6.28); g.fill(); g.stroke();
    // sprietje met gloeilampje
    const sw = Math.sin(t * 4) * s * 0.12;
    g.strokeStyle = '#3a1f5a'; g.lineWidth = lw;
    g.beginPath(); g.moveTo(0, -s * 0.95); g.quadraticCurveTo(sw * 0.5, -s * 1.15, sw, -s * 1.35); g.stroke();
    const glow = g.createRadialGradient(sw, -s * 1.38, 0, sw, -s * 1.38, s * 0.3);
    glow.addColorStop(0, 'rgba(255,240,120,1)'); glow.addColorStop(1, 'rgba(255,240,120,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(sw, -s * 1.38, s * 0.3, 0, 6.28); g.fill();
    g.fillStyle = '#ffe23a'; g.beginPath(); g.arc(sw, -s * 1.38, s * 0.1, 0, 6.28); g.fill();
    // rode paddenstoelhoed met witte stippen (vliegenzwam)
    const capG = g.createLinearGradient(0, -s * 1.0, 0, -s * 0.3);
    capG.addColorStop(0, '#ff4a3a'); capG.addColorStop(1, '#c0181a');
    g.fillStyle = capG; g.strokeStyle = '#2a1a30'; g.lineWidth = lw;
    g.beginPath(); g.moveTo(-s * 0.8, -s * 0.34);
    g.bezierCurveTo(-s * 0.8, -s * 1.1, s * 0.8, -s * 1.1, s * 0.8, -s * 0.34);
    g.quadraticCurveTo(0, -s * 0.5, -s * 0.8, -s * 0.34); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffffff';
    for (const [dx, dy, r] of [[-0.42, -0.58, 0.1], [0.05, -0.82, 0.12], [0.45, -0.6, 0.09], [-0.12, -0.55, 0.06]]) { g.beginPath(); g.arc(s * dx, s * dy, s * r, 0, 6.28); g.fill(); }
    // verschillende oogjes
    g.fillStyle = '#fff'; g.strokeStyle = '#2a1a30'; g.lineWidth = Math.max(1, s * 0.04);
    g.beginPath(); g.arc(-s * 0.17, -s * 0.2, s * 0.13, 0, 6.28); g.fill(); g.stroke();
    g.beginPath(); g.arc(s * 0.19, -s * 0.22, s * 0.09, 0, 6.28); g.fill(); g.stroke();
    g.fillStyle = '#1a1030'; g.beginPath(); g.arc(-s * 0.15, -s * 0.18, s * 0.065, 0, 6.28); g.arc(s * 0.2, -s * 0.21, s * 0.045, 0, 6.28); g.fill();
    // grote sproetenneus
    g.fillStyle = '#ffb08a'; g.strokeStyle = '#a0502a'; g.lineWidth = Math.max(1, s * 0.05);
    g.beginPath(); g.ellipse(s * 0.03, -s * 0.0, s * 0.27, s * 0.19, 0, 0, 6.28); g.fill(); g.stroke();
    g.fillStyle = '#c0603a';
    for (const [dx, dy] of [[-0.08, -0.04], [0.1, -0.06], [0.02, 0.05], [0.16, 0.04]]) { g.beginPath(); g.arc(s * dx, s * dy, s * 0.025, 0, 6.28); g.fill(); }
    // grijns
    g.strokeStyle = '#4a1a10'; g.lineWidth = Math.max(1, s * 0.06);
    g.beginPath(); g.arc(0, s * 0.02, s * 0.24, 0.45, Math.PI - 0.45); g.stroke();
    g.restore();
  }
  function drawBird(g, x, y, s, t) {
    const flap = Math.sin(t * 5);
    g.save(); g.translate(x + Math.sin(t * 0.7) * s * 0.6, y + Math.sin(t * 1.3) * s * 0.2);
    g.fillStyle = 'rgba(40,15,60,.85)';
    g.beginPath(); g.ellipse(0, 0, s * 0.6, s * 0.22, -0.1, 0, 6.28); g.fill();                          // lijf
    g.beginPath(); g.moveTo(s * 0.5, -s * 0.1); g.lineTo(s * 0.95, -s * 0.05); g.lineTo(s * 0.5, s * 0.08); g.fill();  // snavel
    for (const side of [-1, 1]) {                                                                        // vleugels
      g.beginPath(); g.moveTo(-s * 0.1, 0);
      g.quadraticCurveTo(-s * 0.3, -s * (0.9 * flap * side + 0.2), -s * 0.9, -s * (0.75 * flap * side));
      g.quadraticCurveTo(-s * 0.4, -s * 0.05 * side, s * 0.25, 0); g.fill();
    }
    g.beginPath(); g.moveTo(-s * 0.5, 0); g.lineTo(-s * 1.2, -s * 0.15); g.lineTo(-s * 1.1, s * 0.1); g.lineTo(-s * 1.25, s * 0.25); g.fill(); // staart
    g.fillStyle = '#ffe23a'; g.beginPath(); g.arc(s * 0.38, -s * 0.07, s * 0.05, 0, 6.28); g.fill();      // gloeiend oog
    g.restore();
  }

  function frame(now) {
    if (!shown) return;
    raf = requestAnimationFrame(frame);
    const t = now / 1000; const dt = Math.min(0.1, lastT ? t - lastT : 0); lastT = t;
    if (!W && !layout()) return;
    const g = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(staticCanvas, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const u = unit();

    // route: gestippeld; ontgrendeld deel in oranje
    g.lineCap = 'round'; g.lineJoin = 'round';
    const lastUnlocked = lv.reduce((a, l, i) => (l.unlocked ? i : a), 0);
    const strokePart = (from, to, col, w, dash) => {
      g.beginPath(); let started = false;
      for (const p of route) { if (p.seg < from || p.seg > to) continue; if (!started) { g.moveTo(p.x, p.y); started = true; } else g.lineTo(p.x, p.y); }
      if (!started) return;
      g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.lineDashOffset = -t * u * 4; g.stroke();
    };
    strokePart(0, nodes.length, 'rgba(255,248,220,.55)', u * 2.6, []);
    strokePart(0, nodes.length, '#7a3a1a', u * 1.3, [u * 2.2, u * 2]);
    strokePart(0, lastUnlocked, '#ff9a2a', u * 1.5, [u * 2.2, u * 2]);
    g.setLineDash([]);

    // knooppunten
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], L = lv[i];
      if (shakes[i] > 0) shakes[i] = Math.max(0, shakes[i] - dt * 2.5);
      const sx = Math.sin(t * 40) * shakes[i] * u * 1.5;
      const R = u * (L.unlocked ? 6 : 5);
      g.save(); g.translate(n.x + sx, n.y);
      if (L.unlocked) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + i);
        const hr = R * (2 + pulse * 0.8);
        const halo = g.createRadialGradient(0, 0, R * 0.5, 0, 0, hr);
        halo.addColorStop(0, 'rgba(255,230,110,.9)'); halo.addColorStop(0.5, 'rgba(255,140,220,.35)'); halo.addColorStop(1, 'rgba(255,140,220,0)');
        g.fillStyle = halo; g.beginPath(); g.arc(0, 0, hr, 0, 6.28); g.fill();
        g.strokeStyle = `rgba(255,255,255,${0.7 * (1 - pulse)})`; g.lineWidth = 2;
        g.beginPath(); g.arc(0, 0, R * (1.2 + pulse * 0.7), 0, 6.28); g.stroke();
      }
      g.fillStyle = 'rgba(40,20,5,.35)'; g.beginPath(); g.ellipse(0, R * 0.85, R, R * 0.35, 0, 0, 6.28); g.fill();
      const body = g.createLinearGradient(0, -R, 0, R);
      if (L.unlocked) { body.addColorStop(0, '#fff6a8'); body.addColorStop(1, '#ff9a2a'); } else { body.addColorStop(0, '#c8b8a0'); body.addColorStop(1, '#8a7a6a'); }
      g.fillStyle = body; g.beginPath(); g.arc(0, 0, R, 0, 6.28); g.fill();
      g.strokeStyle = L.unlocked ? '#8a3a10' : '#5a4a3a'; g.lineWidth = u * 0.7; g.stroke();
      if (L.unlocked) {
        g.fillStyle = '#5a1f0a'; g.font = `800 ${Math.round(R * 1.15)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(i + 1), 0, R * 0.08);
      } else drawPadlock(g, 0, -R * 0.1, R * 0.62);
      // naamlabel op lintje
      g.font = `700 ${Math.round(Math.max(11, u * 3.4))}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const label = L.unlocked ? L.name : `${i + 1}. ${L.name}`;
      const tw = g.measureText(label).width + u * 4, ly = R + u * 4.2, lh = Math.max(16, u * 5);
      g.fillStyle = L.unlocked ? '#a0302a' : 'rgba(90,60,40,.88)';
      g.beginPath(); g.moveTo(-tw / 2 - u * 1.5, ly - lh / 2); g.lineTo(tw / 2 + u * 1.5, ly - lh / 2); g.lineTo(tw / 2 + u * 0.2, ly);
      g.lineTo(tw / 2 + u * 1.5, ly + lh / 2); g.lineTo(-tw / 2 - u * 1.5, ly + lh / 2); g.lineTo(-tw / 2 - u * 0.2, ly); g.closePath(); g.fill();
      g.fillStyle = '#fff4d0'; g.fillText(label, 0, ly + 1);
      if (i === selected && L.unlocked) drawSnuf(g, R * 0.1, -R * 2.6, u * 5.2, t);
      g.restore();
    }

    // reuzenvogel-silhouet bij level 4
    const n4 = nodes[3];
    if (n4) drawBird(g, n4.x - u * 3, n4.y - u * 17, u * 7, t);

    // twinkelende sterretjes
    for (let i = 0; i < 9; i++) {
      const a = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
      const x = ((i * 0.618 + 0.1) % 1) * W, y = ((i * 0.37 + 0.05) % 1) * H;
      star(g, x, y, u * (0.6 + a * 1.1), `rgba(255,230,120,${0.25 + a * 0.6})`);
    }
  }

  // Tikken op de kaart
  let toastTimer = 0;
  function showToast(text) {
    toast.textContent = text; toast.classList.add('sm-on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('sm-on'), 1600);
  }
  canvas.addEventListener('pointerup', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const u = unit();
    let best = -1, bd = u * 11;
    for (let i = 0; i < nodes.length; i++) { const d = Math.hypot(nodes[i].x - x, nodes[i].y - y); if (d < bd) { bd = d; best = i; } }
    if (best < 0) return;
    if (lv[best].unlocked) { selected = best; setInfo(); onPlay?.(best + 1); }
    else { shakes[best] = 1; showToast(`🔒 Nog op slot! Speel eerst level ${best}.`); }
  });

  const relayout = () => { if (shown) layout(); };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(relayout) : null;
  if (ro) ro.observe(box); else window.addEventListener('resize', relayout);
  if (document.fonts?.ready) document.fonts.ready.then(() => { if (W) drawStatic(); });

  return {
    el,
    show() {
      el.classList.remove('sm-hidden');
      card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';   // intro-animatie opnieuw
      shown = true; lastT = 0; W = 0;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    },
    hide() { shown = false; cancelAnimationFrame(raf); el.classList.add('sm-hidden'); },
  };
}
