// treehouse_vip.js — VIP-inrichting van "De Groene Kamer" (18+) / "De Toverkamer" (kinderen) in het Feeënboomhuis.
// Wordt vanuit treehouse.js (buildInside, club-blok) aangeroepen met de bouw-hulpjes van daar.
// 18+: VIP-podium met fluwelen koord, Kwakpagne-emmer, neon "VIP", portier, ober met dienblad, lounge-DJ, discobal,
//      lichtbundels, twee paaldans-podia met (volledig geklede, glitterende, cartoon-)kikkerdanseressen, juichende kikkers
//      die briefjes gooien ("geld regenen"), een glazen tafeltje waar kikkers lijntjes snuiven, en een pokertafel.
// Kinderen: géén drugs/paaldans/gokken: snoepfontein + limonadebar op het VIP-podium, goochelkikker, disco-dansers,
//      kwartettafel (die staat al in treehouse.js), confetti i.p.v. geld.
// Alles goedkoop: statische delen gaan in de samengevoegde club-meshes (cb/cg/ct), wezentjes = creatures.js (1 SkinnedMesh),
// bewegende kleine dingen (fiches, kaarten, briefjes, lijntjes) = InstancedMesh, glitter/neusgloed = één Points-object.
import * as THREE from 'three';

export function buildVip(h) {
  const { ROOMS, kids, CR, wrapC, G, cb, cg, ct, actors, disposers, colBox, colCyl, colliders, cboxL, M, cyl, sph, glowMat, makeTwinkles, twinkles, neonTex, cvs, R, sst, clamp, lerp, TX, F, TZ } = h;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
  const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const toLocal = v => v.set(v.x - TX, v.y - F, v.z - TZ);
  const K = ROOMS.club, SX = -1.35, SZ = 3.25;   // groter VIP: podium-inhoud verschoven t.o.v. het oude ontwerp
  const GOLD = 0xffc830, VELVET = kids ? 0xff3aa0 : 0xa0102a;
  let nCalls = 0;
  // creatures.js-kikker (val terug op niets als creatures.js ontbreekt: dan alleen decor)
  const frog = (o, base, talkAct = 'talk') => {
    if (!CR?.makeFrog) return null;
    try { const c = CR.makeFrog({ variant: o.variant || 'guest', scale: o.scale ?? 1.05, seed: o.seed, cloth: o.cloth, cards: !!o.cards }); const w = wrapC(c, base, talkAct); G.add(w.root); nCalls++; disposers.push(() => w.dispose()); return w; }
    catch (e) { console.warn('vip-kikker', e); return null; }
  };
  const place = (w, x, y, z, yaw) => { if (!w) return w; w.root.position.set(x, y, z); w.root.rotation.y = yaw; return w; };
  // bot-mesh (hoed/koptelefoon/zonnebril) aan het hoofd-bot van een creatures.js-wezen
  const onHead = (w, mesh, x, y, z) => { try { const b = w.cr.bones[w.cr.L.idx.head]; mesh.position.set(x, y, z); b.add(mesh); nCalls++; } catch { /* */ } };

  // ---------- één Points-systeem voor glitter, neusgloed, toverstof, hagelslag ----------
  const FX_N = 48, fxList = [];
  for (let i = 0; i < FX_N; i++) fxList.push({ x: 0, y: -50, z: 0, c: [0xffffff, 0xffd84a, 0xff9ad0, 0x9ae8ff][i % 4], s: 0.12, tw: 0.8 });
  const fx = makeTwinkles(fxList, { fogK: 0.3, maxPx: 90 }); G.add(fx); twinkles.push(fx); nCalls++;
  const fxP = fx.geometry.attributes.position, fxS = fx.geometry.attributes.size, fxC = fx.geometry.attributes.color;
  const fxSet = (i, x, y, z, s, col) => { fxP.setXYZ(i, x, y, z); if (s != null) { fxS.setX(i, s); fxS.needsUpdate = true; } if (col != null) { _c.set(col); fxC.setXYZ(i, _c.r, _c.g, _c.b); fxC.needsUpdate = true; } };
  const _c = new THREE.Color();
  actors.push({ area: 'club', update: () => { fxP.needsUpdate = true; } });

  // ---------- briefjes / confetti (InstancedMesh) ----------
  const NB = 44;
  const billTex = kids ? null : cvs(64, 32, (x, w, hh) => { x.fillStyle = '#6fd07a'; x.fillRect(0, 0, w, hh); x.strokeStyle = '#2a6a32'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, hh - 4); x.fillStyle = '#2a6a32'; x.beginPath(); x.arc(w / 2, hh / 2, 8, 0, TAU); x.fill(); x.fillStyle = '#d8ffd0'; x.font = '800 13px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('K', w / 2, hh / 2 + 1); });
  const bills = new THREE.InstancedMesh(new THREE.PlaneGeometry(kids ? 0.07 : 0.16, kids ? 0.07 : 0.08), new THREE.MeshBasicMaterial({ map: billTex, side: THREE.DoubleSide, color: 0xffffff }), NB);
  bills.frustumCulled = false; G.add(bills); nCalls++;
  const BP = []; const CONF = [0xff6ad5, 0xffd84a, 0x5fd8ff, 0x9aff6a, 0xb07aff];
  for (let i = 0; i < NB; i++) { BP.push({ life: 0, p: V3(), v: V3(), r: V3(R() * 6, R() * 6, R() * 6), w: V3(), rest: 0 }); if (kids) bills.setColorAt(i, _c.set(CONF[i % CONF.length])); bills.setMatrixAt(i, _m.makeScale(0, 0, 0)); }
  let bNext = 0;
  const emit = (x, y, z, vx, vy, vz, n, spread = 0.6) => {
    for (let k = 0; k < n; k++) {
      const b = BP[bNext]; bNext = (bNext + 1) % NB;
      b.life = 6 + R() * 2; b.rest = 0; b.p.set(x + (R() - 0.5) * spread, y + R() * 0.3, z + (R() - 0.5) * spread);
      b.v.set(vx + (R() - 0.5) * 0.8, vy + R() * 0.6, vz + (R() - 0.5) * 0.8); b.w.set((R() - 0.5) * 9, (R() - 0.5) * 9, (R() - 0.5) * 9);
    }
  };
  const rain = (x, z, n = 14) => emit(x, 3.6, z, 0, -0.3, 0, n, 1.6);
  actors.push({ area: 'club', update: (dt, t) => {
    for (let i = 0; i < NB; i++) {
      const b = BP[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.p.y > 0.02 && b.rest === 0) {
        b.v.y = Math.max(b.v.y - 3.0 * dt, -0.7);                 // fladderen: lage eindsnelheid
        b.v.x += Math.sin(t * 3 + i) * 0.9 * dt; b.v.z += Math.cos(t * 2.6 + i * 1.7) * 0.9 * dt; b.v.x *= 1 - dt * 0.6; b.v.z *= 1 - dt * 0.6;
        b.p.addScaledVector(b.v, dt); b.r.addScaledVector(b.w, dt);
        if (b.p.y <= 0.02) { b.p.y = 0.02; b.rest = 1; b.r.set(-Math.PI / 2, b.r.y, 0); }
      }
      const s = b.life < 1 ? b.life : 1;
      _m.compose(b.p, _q.setFromEuler(_e.set(b.r.x, b.r.y, b.r.z)), _s.set(s, s, s)); bills.setMatrixAt(i, _m);
      if (b.life <= 0) bills.setMatrixAt(i, _m.makeScale(0, 0, 0));
    }
    bills.instanceMatrix.needsUpdate = true;
  } });

  // ================= VIP-podium (achter links) =================
  const PL = { x0: K.x0 + 0.1, x1: -4.6, z0: 40.9, z1: K.z1 - 0.15, y: 0.35 };
  cb.add(new THREE.BoxGeometry(PL.x1 - PL.x0, PL.y, PL.z1 - PL.z0), kids ? 0x5a2a7a : 0x1a1214, M((PL.x0 + PL.x1) / 2, PL.y / 2, (PL.z0 + PL.z1) / 2));
  cb.add(new THREE.BoxGeometry(PL.x1 - PL.x0 - 0.3, 0.02, PL.z1 - PL.z0 - 0.3), kids ? 0x8a3ab0 : 0x2a0a14, M((PL.x0 + PL.x1) / 2, PL.y + 0.005, (PL.z0 + PL.z1) / 2));   // tapijt
  for (const [x0, z0, x1, z1] of [[PL.x0, PL.z0, PL.x1, PL.z0], [PL.x1, PL.z0, PL.x1, PL.z1]]) { const L = Math.hypot(x1 - x0, z1 - z0); cg.add(z0 === z1 ? new THREE.BoxGeometry(L, 0.06, 0.06) : new THREE.BoxGeometry(0.06, 0.06, L), GOLD, M((x0 + x1) / 2, PL.y, (z0 + z1) / 2)); }
  cb.add(new THREE.BoxGeometry(0.8, 0.17, 1.0), kids ? 0x6a3a8a : 0x2a1a1a, M(PL.x1 + 0.35, 0.085, 41.65));   // trapje bij de opening
  colliders.push(cboxL(PL.x0, -0.5, PL.z0, PL.x1, PL.y, PL.z1, 'vip'));
  colliders.push(cboxL(PL.x1 - 0.05, -0.5, 41.2, PL.x1 + 0.75, 0.17, 42.2, 'viptrap'));   // trapje: eerst 0.17, dan het podium op
  // fluwelen koord met messing paaltjes (opening bij de portier: oostkant z 40.7–42.1)
  const postsAt = [];
  for (let x = PL.x0 + 0.15; x <= PL.x1 + 0.01; x += (PL.x1 - PL.x0 - 0.15) / 5) postsAt.push([x, PL.z0 + 0.1]);
  for (let z = 42.4; z <= PL.z1 - 0.1; z += (PL.z1 - 0.15 - 42.4) / 5) postsAt.push([PL.x1 - 0.1, z]);
  for (const [x, z] of postsAt) { cb.add(cyl(0.04, 0.05, 0.9, 8), GOLD, M(x, PL.y + 0.45, z), 0.35); cb.add(sph(0.06, 8, 6), GOLD, M(x, PL.y + 0.92, z), 0.45); }
  const rope = (a, b) => { const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V3(a[0], PL.y + 0.8, a[1]), V3((a[0] + b[0]) / 2, PL.y + 0.55, (a[1] + b[1]) / 2), V3(b[0], PL.y + 0.8, b[1])), 8, 0.03, 5); cb.add(g, VELVET); };
  for (let i = 0; i < 5; i++) rope(postsAt[i], postsAt[i + 1]);
  for (let i = 6; i < postsAt.length - 1; i++) rope(postsAt[i], postsAt[i + 1]);
  colliders.push(cboxL(PL.x0, PL.y, PL.z0 - 0.05, PL.x1, PL.y + 0.75, PL.z0 + 0.2, 'vipkoord'), cboxL(PL.x1 - 0.2, PL.y, 42.35, PL.x1 + 0.05, PL.y + 0.75, PL.z1, 'vipkoord'));
  // neon "VIP" + gouden sterren op de muur
  const vip = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.0), new THREE.MeshBasicMaterial({ map: neonTex('★ VIP ★', kids ? '#ff8ad8' : '#ffd84a', 768, 256), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  vip.position.set(K.x0 + 0.06, 3.1, (PL.z0 + PL.z1) / 2); vip.rotation.y = Math.PI / 2; G.add(vip); nCalls++;
  for (let i = 0; i < 16; i++) ct.push({ x: K.x0 + 0.1, y: 2.4 + (i % 2) * 1.4, z: (PL.z0 + PL.z1) / 2 - 1.5 + i * 0.19, c: kids ? 0xff8ad8 : 0xffd84a, s: 0.25, tw: 0.6 });
  // portier bij de opening
  const bouncer = place(frog({ variant: 'guard', scale: 1.5, seed: 77 }, kids ? 'wave' : 'crossArms'), PL.x1 + 0.5, 0, 42.75, 2.0);
  if (bouncer) { colCyl(PL.x1 + 0.5, 42.75, 0.45, 1.6); actors.push({ area: 'club', update: (dt, t) => bouncer.update(dt, t, { act: kids && Math.sin(t * 0.4) > 0.6 ? 'wave' : (kids ? 'idle' : 'crossArms') }) }); }
  // bankstel in L-vorm op het podium
  const sofaCol = kids ? 0xff8ad0 : 0x3a0a1a;
  cb.add(new THREE.BoxGeometry(0.85, 0.38, 3.0), sofaCol, M(-9.10, PL.y + 0.19, 46.55)); cb.add(new THREE.BoxGeometry(0.25, 0.8, 3.0), sofaCol, M(-9.55, PL.y + 0.5, 46.55));
  cb.add(new THREE.BoxGeometry(2.6, 0.38, 0.85), sofaCol, M(-7.25, PL.y + 0.19, 48.50)); cb.add(new THREE.BoxGeometry(2.6, 0.8, 0.25), sofaCol, M(-7.25, PL.y + 0.5, 48.95));
  for (let i = 0; i < 12; i++) cb.add(sph(0.025, 5, 4), GOLD, M(i < 6 ? -9.41 : -8.45 + (i - 6) * 0.4, PL.y + 0.75, i < 6 ? 45.45 + i * 0.45 : 48.81), 0.3);
  colBox(-9.10, 46.55, 0.9, 3.0, PL.y + 0.45); colBox(-7.25, 48.50, 2.6, 0.9, PL.y + 0.45);

  const CT = V3(-7.3, 0, 46.6), TOP = PL.y + 0.42;
  if (!kids) {
    // ---- glazen tafeltje met lijntjes + Kwakpagne-emmer ----
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.03, 28), new THREE.MeshStandardMaterial({ color: 0xc8f0ff, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2, depthWrite: false }));
    glass.position.set(CT.x, TOP, CT.z); G.add(glass); nCalls++;
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3; cb.add(cyl(0.025, 0.025, 0.42, 6), GOLD, M(CT.x + Math.cos(a) * 0.45, PL.y + 0.21, CT.z + Math.sin(a) * 0.45), 0.3); }
    cb.add(new THREE.TorusGeometry(0.62, 0.02, 5, 32), GOLD, M(CT.x, TOP, CT.z, Math.PI / 2), 0.35);
    // emmer met drie flessen Kwakpagne (groen glas, gloeiend goudfolie)
    cb.add(new THREE.CylinderGeometry(0.15, 0.11, 0.24, 14, 1, true), 0xd8d8e0, M(CT.x, TOP + 0.13, CT.z), 0.2);
    for (let i = 0; i < 6; i++) cg.add(sph(0.05, 6, 4), 0xe8f8ff, M(CT.x + Math.cos(i) * 0.08, TOP + 0.22, CT.z + Math.sin(i) * 0.08));
    for (let i = 0; i < 3; i++) { const a = i * 2.1, bx = CT.x + Math.cos(a) * 0.06, bz = CT.z + Math.sin(a) * 0.06; cb.add(cyl(0.045, 0.045, 0.3, 10), 0x1a5a2a, M(bx, TOP + 0.26, bz, Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25), 0.1); cg.add(cyl(0.03, 0.045, 0.1, 10), GOLD, M(bx + Math.cos(a) * 0.05, TOP + 0.45, bz + Math.sin(a) * 0.05, Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25)); ct.push({ x: bx + Math.cos(a) * 0.06, y: TOP + 0.5, z: bz + Math.sin(a) * 0.06, c: 0xffd84a, s: 0.4, tw: 0.4 }); }
    for (let i = 0; i < 3; i++) { const a = 0.6 + i * 1.9; cg.add(new THREE.ConeGeometry(0.035, 0.07, 8), 0xfff0a0, M(CT.x + Math.cos(a) * 0.45, TOP + 0.08, CT.z + Math.sin(a) * 0.45, Math.PI)); cb.add(cyl(0.004, 0.004, 0.06, 3), 0xeeeeee, M(CT.x + Math.cos(a) * 0.45, TOP + 0.04, CT.z + Math.sin(a) * 0.45)); }
    colCyl(CT.x, CT.z, 0.65, TOP + 0.05);
    // drie kikkers rond het tafeltje
    const seats = [[-8.9, 46.4], [-7.55, 48.25], [-5.9, 47.15]];
    const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.014, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff }), 3); lines.frustumCulled = false; G.add(lines); nCalls++;
    const billR = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8), new THREE.MeshBasicMaterial({ color: 0x7ad08a })); billR.visible = false; G.add(billR); nCalls++;
    const cokers = seats.map(([x, z], i) => {
      const w = place(frog({ variant: i === 1 ? 'suit' : 'guest', seed: [140, 205, 333][i], scale: 1.0 }, 'sit', 'talk'), x, PL.y + 0.36, z, yawTo(V3(x, 0, z), CT));
      if (w) w.cr.seated = true;
      const d = V3(x - CT.x, 0, z - CT.z).normalize();
      return { w, d, lp: V3(CT.x + d.x * 0.32, TOP + 0.02, CT.z + d.z * 0.32), grow: 1, yaw: yawTo(V3(x, 0, z), CT) };
    });
    actors.push({ area: 'club', update: (dt, t, bt, gm) => {
      let snorter = -1;
      cokers.forEach((k, i) => {
        const c = (t + i * 4.3) % 13, w = k.w;
        // 0–0.8 voorover + briefje pakken · 0.8–2.2 snuiven · 2.2–3.4 hoofdschudden + neusgloed · 3.4–4.4 lachen · rest kletsen
        const lean = sst(0, 0.8, c) * (1 - sst(2.2, 2.7, c));
        if (c < 2.3) snorter = i;
        if (c > 0.8 && c < 2.2) k.grow = Math.max(0, 1 - (c - 0.8) / 1.4); else if (c > 6) k.grow = Math.min(1, k.grow + dt * 0.4);
        _m.compose(_p.set(k.lp.x, k.lp.y, k.lp.z), _q.setFromEuler(_e.set(0, k.yaw + Math.PI / 2, 0)), _s.set(Math.max(0.001, k.grow), 1, 1)); lines.setMatrixAt(i, _m);
        if (!w) return;
        const shake = c > 2.2 && c < 3.4 ? Math.sin(t * 34) * 0.22 * (1 - (c - 2.2) / 1.2) : 0;
        w.root.rotation.set(lean * 0.42, k.yaw + shake * 0.5, shake);
        w.update(dt, t, { act: c < 3.6 ? 'snort' : c < 4.4 ? 'laugh' : (Math.sin(t * 0.5 + i) > 0.2 ? 'talk' : 'sit') });
        // neusgloed na het snuiven (zoals bij Snuf)
        if (c > 2.0 && c < 4.6) { w.cr.getAnchor?.('mouth', _w); toLocal(_w); const g = Math.sin((c - 2.0) / 2.6 * Math.PI); fxSet(40 + i, _w.x, _w.y + 0.06, _w.z, 0.35 * g + 0.05, 0xff9ad0); }
        else fxSet(40 + i, 0, -50, 0);
        if (c > 2.2 && c < 2.3 && !k.puffed) { k.puffed = true; gm?.sparkles?.burst?.(_w.set(k.lp.x + TX, F + TOP + 0.3, k.lp.z + TZ), 10, [0xffffff, 0xf0f0ff]); } else if (c > 3) k.puffed = false;
      });
      lines.instanceMatrix.needsUpdate = true;
      // opgerold briefje bij wie er snuift: van het tafelblad naar de neus
      if (snorter >= 0 && cokers[snorter].w) {
        const k = cokers[snorter], c = (t + snorter * 4.3) % 13, u = clamp((c - 0.8) / 1.4, 0, 1);
        k.w.cr.getAnchor?.('mouth', _w); toLocal(_w);
        const lx = k.lp.x + k.d.z * 0.11 * (1 - 2 * u), lz = k.lp.z - k.d.x * 0.11 * (1 - 2 * u);   // langs de lijn
        billR.position.set(lerp(lx, _w.x, 0.45), lerp(TOP + 0.04, _w.y, 0.5), lerp(lz, _w.z, 0.45));
        billR.lookAt(_p.set(_w.x + TX, _w.y + F, _w.z + TZ)); billR.rotateX(Math.PI / 2); billR.visible = c > 0.5;
      } else billR.visible = false;
    } });
  } else {
    // ---- kinderversie: snoepfontein + limonadebar ----
    const fc = [0xff8ad0, 0xffd0f0, 0xff6ab0];
    cb.add(cyl(0.6, 0.66, 0.28, 24), 0xffffff, M(CT.x, PL.y + 0.14, CT.z), 0.15); cg.add(cyl(0.52, 0.52, 0.03, 24), fc[0], M(CT.x, PL.y + 0.29, CT.z));
    for (let i = 0; i < 3; i++) { const r = 0.42 - i * 0.12, y = PL.y + 0.45 + i * 0.32; cb.add(cyl(0.05, 0.06, 0.32, 8), 0xffe0a0, M(CT.x, y - 0.16, CT.z), 0.2); cg.add(new THREE.CylinderGeometry(r, r * 0.8, 0.08, 20), fc[i % 3], M(CT.x, y, CT.z)); cg.add(new THREE.CylinderGeometry(r * 0.98, r * 1.25, 0.28, 20, 1, true), fc[(i + 1) % 3], M(CT.x, y - 0.17, CT.z)); }
    cg.add(sph(0.12, 12, 8), 0xffd84a, M(CT.x, PL.y + 1.5, CT.z));
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; cb.add(sph(0.055, 8, 6), CONF[i % 5], M(CT.x + Math.cos(a) * 0.72, PL.y + 0.06, CT.z + Math.sin(a) * 0.72), 0.4); }
    colCyl(CT.x, CT.z, 0.7, 1.6);
    actors.push({ area: 'club', update: (dt, t) => { for (let i = 0; i < 14; i++) { const u = (t * 0.5 + i / 14) % 1, a = i * 2.4 + t * 0.3; fxSet(24 + i, CT.x + Math.cos(a) * (0.2 + u * 0.35), PL.y + 1.5 - u * 1.2, CT.z + Math.sin(a) * (0.2 + u * 0.35), 0.12, CONF[i % 5]); } } });
    // limonadebar langs de westmuur
    cb.add(new THREE.BoxGeometry(0.6, 1.0, 2.6), 0xffd0e8, M(-9.00, PL.y + 0.5, 45.95)); cg.add(new THREE.BoxGeometry(0.66, 0.05, 2.66), 0xffd84a, M(-9.00, PL.y + 1.02, 45.95));
    for (let i = 0; i < 4; i++) { cg.add(cyl(0.08, 0.07, 0.24, 12), [0xffe040, 0xff8ad0, 0x9aff6a, 0x5fd8ff][i], M(-8.95, PL.y + 1.17, 44.95 + i * 0.6)); ct.push({ x: -8.95, y: PL.y + 1.2, z: 44.95 + i * 0.6, c: [0xffe040, 0xff8ad0, 0x9aff6a, 0x5fd8ff][i], s: 0.4, tw: 0.3 }); }
    colBox(-9.00, 45.95, 0.65, 2.7, PL.y + 1.05);
    const bar = place(frog({ variant: 'guest', seed: 64, cloth: 0xff8ad0, scale: 1.0 }, 'idle', 'wave'), -9.5, PL.y, 45.95, Math.PI / 2);
    if (bar) actors.push({ area: 'club', update: (dt, t) => bar.update(dt, t, { act: Math.sin(t * 0.5) > 0.7 ? 'wave' : Math.sin(t * 0.23) > 0.2 ? 'sip' : 'idle' }) });
    const kid = place(frog({ variant: 'guest', seed: 101, scale: 0.85 }, 'sit', 'laugh'), -7.55, PL.y + 0.36, 48.25, Math.PI);
    if (kid) { kid.cr.seated = true; actors.push({ area: 'club', update: (dt, t) => kid.update(dt, t, { act: Math.sin(t * 0.7) > 0.5 ? 'laugh' : 'sit' }) }); }
  }

  // ================= twee podia (paaldans 18+ / goochelaar + disco kinderen) =================
  const STAGES = [V3(-3.4, 0, 39.0), V3(3.4, 0, 39.0)], SH = 0.32;
  const poles = [];
  for (const S of STAGES) {
    cb.add(cyl(1.1, 1.18, SH, 32), kids ? 0x5a2a8a : 0x120c10, M(S.x, SH / 2, S.z)); cg.add(new THREE.TorusGeometry(1.14, 0.035, 6, 40), kids ? 0xff8ad8 : GOLD, M(S.x, SH, S.z, Math.PI / 2));
    cg.add(new THREE.TorusGeometry(1.18, 0.03, 6, 40), kids ? 0x5fd8ff : 0xff3aa0, M(S.x, 0.06, S.z, Math.PI / 2));
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; ct.push({ x: S.x + Math.cos(a) * 1.16, y: 0.08, z: S.z + Math.sin(a) * 1.16, c: kids ? [0x5fd8ff, 0xff8ad8][i % 2] : [0xff3aa0, 0xffd84a][i % 2], s: 0.3, tw: 0.5 }); }
    colliders.push({ type: 'cyl', x: S.x + TX, z: S.z + TZ, r: 1.15, y0: F - 0.5, y1: F + SH, tag: 'podium' });
    if (!kids) { poles.push(new THREE.CylinderGeometry(0.035, 0.035, 5.0 - SH, 10).translate(S.x, SH + (5.0 - SH) / 2, S.z)); colliders.push({ type: 'cyl', x: S.x + TX, z: S.z + TZ, r: 0.45, y0: F - 0.5, y1: F + 4.9, tag: 'paal' }); }
    else for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = (i % 2) ? 0.7 : 0.35; cg.add(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 6), CONF[i % 5], M(S.x + Math.cos(a) * r, SH + 0.012, S.z + Math.sin(a) * r)); }   // discotegels
  }
  if (poles.length) { const pm = new THREE.Mesh(mergeGeos(poles), new THREE.MeshStandardMaterial({ color: 0xf0f0f8, metalness: 1, roughness: 0.15, emissive: 0x303038 })); G.add(pm); nCalls++; }
  const watchers = [];
  if (!kids) {
    // paaldanseressen: volwassen kikkers in glitterjurkjes (kralen + pailletten), cartoon & volledig gekleed
    STAGES.forEach((S, i) => {
      const w = frog({ variant: 'guest', seed: 32 + i * 96, cloth: i ? 0xffd84a : 0xff3aa0, scale: 1.12 }, 'dance', 'cheer');
      if (!w) return;
      const ph = i * 7.3, face = yawTo(S, V3(0, 0, 34.5));
      actors.push({ area: 'club', update: (dt, t, bt) => {
        const c = (t + ph) % 16;
        let a = face + Math.sin(t * 0.6 + i) * 0.4, r = 0.5, y = SH, tilt = 0, act = 'dance', yaw;
        if (c < 4) { a = face + Math.sin(c * 0.8) * 1.2; }                                                     // rondje paradeert
        else if (c < 7) { const u = (c - 4) / 3; a = face + u * TAU * 2.2; r = 0.33; y = SH + 0.35 * Math.sin(u * Math.PI); tilt = 0.45 * Math.sin(u * Math.PI); act = 'poleSpin'; }   // draaien om de paal
        else if (c < 10) { const u = (c - 7) / 3; a = face + TAU * 2.2 + u * TAU * 0.8; r = 0.3; y = SH + 1.5 * Math.sin(u * Math.PI); tilt = 0.3; act = 'poleClimb'; }            // omhoog klimmen en terug glijden
        else if (c < 13) { a = face + 0.3; act = 'polePose'; }                         // poseren + "haar-flip"
        const px = S.x + Math.sin(a) * r, pz = S.z + Math.cos(a) * r;
        yaw = c >= 4 && c < 10 ? Math.atan2(S.x - px, S.z - pz) + Math.PI / 2 : face;
        const flip = c >= 10 && c < 13 ? Math.max(0, Math.sin((c - 10) * Math.PI * 1.33)) : 0;
        w.root.position.set(px, y, pz); w.root.rotation.set(-flip * 0.35, yaw, tilt * (c < 10 ? -1 : 0) + Math.sin(t * 3 + i) * 0.06);
        w.update(dt, t, { act, beatPhase: bt.ph, bpm: bt.bpm });
        // glitter rond het jurkje
        for (let k = 0; k < 10; k++) { const aa = t * 2 + k * 0.63 + i, rr = 0.28 + 0.05 * Math.sin(t * 5 + k); fxSet(i * 12 + k, px + Math.cos(aa) * rr, y + 0.3 + (k % 5) * 0.12, pz + Math.sin(aa) * rr, 0.09 + 0.05 * Math.sin(t * 9 + k), i ? 0xffe680 : 0xff9ad0); }
        if (c > 12.9 && c < 13.0 && !w.rained) { w.rained = true; rain(S.x, S.z, 10); } else if (c < 12) w.rained = false;
      } });
      watchers.push(S);
    });
  } else {
    // goochelkikker met hoge hoed en konijntje
    const S = STAGES[0], mag = frog({ variant: 'suit', seed: 9, scale: 1.1 }, 'talk', 'talk');
    const hatG = new THREE.Group(); hatG.position.set(S.x + 0.45, SH, S.z - 0.2); G.add(hatG);
    const ht = mergeGeos([new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6).translate(0, 0.25, 0), new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16).translate(0, 0.52, 0), new THREE.CylinderGeometry(0.14, 0.14, 0.24, 16).translate(0, 0.66, 0)]);
    const hatM = new THREE.Mesh(ht, new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.5, emissive: 0x100818 })); hatG.add(hatM); nCalls++;
    const bun = new THREE.Mesh(mergeGeos([new THREE.SphereGeometry(0.09, 10, 8).scale(1, 0.9, 1), new THREE.SphereGeometry(0.03, 6, 4).translate(-0.04, 0.1, 0.02), new THREE.SphereGeometry(0.03, 6, 4).translate(0.04, 0.1, 0.02), new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6).translate(-0.035, 0.18, 0), new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6).translate(0.035, 0.18, 0)]), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x404040 }));
    hatG.add(bun); nCalls++;
    if (mag) {
      const face = yawTo(S, V3(0, 0, 34.5)); place(mag, S.x - 0.15, SH, S.z + 0.1, face);
      const topHat = new THREE.Mesh(mergeGeos([new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14), new THREE.CylinderGeometry(0.1, 0.1, 0.2, 14).translate(0, 0.11, 0)]), new THREE.MeshStandardMaterial({ color: 0x15151c, emissive: 0x080808 }));
      onHead(mag, topHat, 0, 0.42, 0.0);
      actors.push({ area: 'club', update: (dt, t) => {
        const c = t % 8, up = sst(3, 4.2, c) * (1 - sst(6.2, 7.4, c));
        mag.update(dt, t, { act: c < 2 ? 'talk' : c < 6.2 ? 'magic' : 'idle' });
        bun.position.set(0, 0.55 + up * 0.32, 0); bun.visible = up > 0.02;
        if (c > 3 && c < 4.6) for (let k = 0; k < 10; k++) { const a = k * 0.63 + t * 3, rr = 0.2 + (c - 3) * 0.4; fxSet(24 + k, hatG.position.x + Math.cos(a) * rr, SH + 0.8 + Math.sin(a * 2) * 0.2 + (c - 3) * 0.3, hatG.position.z + Math.sin(a) * rr, 0.14, CONF[k % 5]); }
        else for (let k = 0; k < 10; k++) fxSet(24 + k, 0, -50, 0);
        if (c > 4.5 && c < 4.55 && !mag.conf) { mag.conf = true; rain(S.x, S.z, 12); } else if (c > 5) mag.conf = false;
      } });
    }
    // disco-dansers (wezentjes + kikker) op het andere podium, zonder paal
    const S2 = STAGES[1], list = [];
    if (CR?.makeDancer) for (const [k, kind] of [[0, 'ladybug'], [1, 'snail']]) { try { const d = wrapC(CR.makeDancer({ kind, seed: 21 + k }), 'dance', 'dance'); G.add(d.root); nCalls++; disposers.push(() => d.dispose()); list.push(d); } catch (e) { console.warn(e); } }
    const fd = frog({ variant: 'guest', seed: 32, cloth: 0x5fd8ff, scale: 0.95 }, 'dance', 'dance'); if (fd) list.push(fd);
    actors.push({ area: 'club', update: (dt, t, bt) => list.forEach((d, k) => { const a = t * 0.5 + k * TAU / list.length; d.root.position.set(S2.x + Math.cos(a) * 0.55, SH, S2.z + Math.sin(a) * 0.55); d.root.rotation.y = -a + Math.sin(t * 2 + k) * 0.6; d.update(dt, t, { beatPhase: bt.ph, bpm: bt.bpm }); }) });
    watchers.push(...STAGES);
  }
  // publiek: twee kikkers bij de podia (juichen, klappen; 18+: briefjes gooien)
  const crowd = [[-1.5, 37.2, 0], [1.5, 37.2, 1]].map(([x, z, si]) => {
    const S = STAGES[si], w = place(frog({ variant: si ? 'player' : 'guest', seed: 260 + si * 37, scale: 1.0 }, 'clap', 'cheer'), x, 0, z, yawTo(V3(x, 0, z), S));
    if (w) colCyl(x, z, 0.35, 1.2);
    return { w, S, x, z, si };
  });
  actors.push({ area: 'club', update: (dt, t) => crowd.forEach(k => {
    if (!k.w) return; const c = (t + k.si * 2.4) % 5.5;
    k.w.update(dt, t, { act: c < 2.5 ? 'clap' : c < 4 ? 'cheer' : 'throw' });
    if (c > 4.0 && c < 4.05 && !k.threw) { k.threw = true; const dx = k.S.x - k.x, dz = k.S.z - k.z; if (kids) emit(k.x, 1.5, k.z, dx * 0.6, 2.2, dz * 0.6, 6, 0.2); else emit(k.x + dx * 0.15, 1.3, k.z + dz * 0.15, dx * 0.9, 2.4, dz * 0.9, 4, 0.15); } else if (c < 3.5) k.threw = false;
  }) });

  // ================= pokertafel (18+) — de kinderen houden de kwartettafel van treehouse.js =================
  if (!kids) {
    const PT = V3(5.6, 0, 44.6), TH = 0.74, RT = 0.95;
    cb.add(cyl(RT + 0.08, RT + 0.08, 0.1, 32), 0x2a120a, M(PT.x, TH - 0.03, PT.z)); cb.add(cyl(RT - 0.05, RT - 0.05, 0.02, 32), 0x0f6a34, M(PT.x, TH + 0.02, PT.z));
    cg.add(new THREE.TorusGeometry(RT + 0.02, 0.02, 5, 40), GOLD, M(PT.x, TH + 0.03, PT.z, Math.PI / 2)); cb.add(cyl(0.18, 0.32, TH - 0.06, 10), 0x2a120a, M(PT.x, (TH - 0.06) / 2, PT.z));
    cg.add(new THREE.CylinderGeometry(0.15, 0.55, 0.25, 16, 1, true), 0x9affb0, M(PT.x, 2.6, PT.z)); cb.add(cyl(0.01, 0.01, 2.3, 3), 0x222222, M(PT.x, 3.85, PT.z)); ct.push({ x: PT.x, y: 2.5, z: PT.z, c: 0xfff0c0, s: 1.6, tw: 0.05 });
    colCyl(PT.x, PT.z, RT + 0.1, TH + 0.05);
    const P4 = [0, 1, 2, 3].map(i => { const a = i * TAU / 4 + Math.PI / 4; return { a, d: V3(Math.sin(a), 0, Math.cos(a)) }; });
    const players = P4.map((p, i) => {
      const x = PT.x + p.d.x * 1.32, z = PT.z + p.d.z * 1.32;
      cb.add(new THREE.BoxGeometry(0.55, 0.32, 0.55), 0x3a0a14, M(x, 0.16, z, 0, p.a, 0)); cb.add(new THREE.BoxGeometry(0.55, 0.6, 0.12), 0x3a0a14, M(x + p.d.x * 0.25, 0.55, z + p.d.z * 0.25, 0, p.a, 0));
      colCyl(x, z, 0.35, 1.0);
      const w = place(frog({ variant: ['suit', 'player', 'guest', 'guest'][i], seed: [5, 55, 97, 171][i], scale: 0.98, cards: i > 0 }, 'sit', 'talk'), x, 0.32, z, p.a + Math.PI);
      if (w) w.cr.seated = true;
      if (w && i === 0) {   // zonnebril voor de baas aan tafel
        const sg = new THREE.Mesh(mergeGeos([new THREE.BoxGeometry(0.42, 0.08, 0.04), new THREE.BoxGeometry(0.16, 0.11, 0.03).translate(-0.12, -0.01, 0.015), new THREE.BoxGeometry(0.16, 0.11, 0.03).translate(0.12, -0.01, 0.015)]), new THREE.MeshStandardMaterial({ color: 0x050508, metalness: 0.6, roughness: 0.15 }));
        onHead(w, sg, 0, 0.27, 0.205);
      }
      return { w, ...p, x, z };
    });
    // fiches (4 kleuren) en kaarten: InstancedMesh, bewegen zacht naar hun doel
    const NC = 32, chips = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, emissive: 0x202020 }), NC);
    const CC = [0xff3a4a, 0x3a6aff, 0xffd84a, 0x1a1a1a]; chips.frustumCulled = false; G.add(chips); nCalls++;
    const chip = []; for (let j = 0; j < NC; j++) { chips.setColorAt(j, _c.set(CC[j % 4])); chip.push({ owner: j % 4, p: V3(PT.x, TH + 0.04, PT.z) }); }
    const cardMats = [new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x303030 }), new THREE.MeshStandardMaterial({ map: cvs(32, 44, (x, w, hh) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.fillStyle = '#d81e3a'; x.font = '800 26px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('♥', w / 2, hh / 2); }), emissive: 0x303030 }),
      new THREE.MeshStandardMaterial({ map: cvs(32, 44, (x, w, hh) => { x.fillStyle = '#a01428'; x.fillRect(0, 0, w, hh); x.strokeStyle = '#ffd84a'; x.lineWidth = 2; for (let k = -44; k < 44; k += 6) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 44, 44); x.stroke(); } }), emissive: 0x202020 })];
    const cards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.004, 0.14), [cardMats[0], cardMats[0], cardMats[1], cardMats[2], cardMats[0], cardMats[0]], 9); cards.frustumCulled = false; G.add(cards); nCalls++;
    const deck = V3(PT.x + P4[0].d.x * 0.5, TH + 0.04, PT.z + P4[0].d.z * 0.5);
    const card = []; for (let j = 0; j < 9; j++) card.push({ p: deck.clone(), flip: Math.PI, owner: -1 });
    let winner = 0, cycleN = -1, stage = 0;
    const stackPos = (o, k, out) => { if (o < 0) return out.set(PT.x + ((k & 1) ? 0.08 : -0.08), TH + 0.035 + (k >> 1) * 0.014, PT.z + 0.04); const p = P4[o]; return out.set(PT.x + p.d.x * 0.6 + p.d.z * 0.12 * ((k % 3) - 1), TH + 0.035 + Math.floor(k / 3) * 0.014, PT.z + p.d.z * 0.6 - p.d.x * 0.12 * ((k % 3) - 1)); };
    const _t = V3();
    actors.push({ area: 'club', update: (dt, t) => {
      const c = t % 16, n = Math.floor(t / 16);
      if (n !== cycleN) {   // nieuw spelletje: kaarten terug op de stapel, winnaar loten, wie blut is koopt in
        cycleN = n; winner = (n * 3 + 1) % 4;
        for (let o = 0; o < 4; o++) if (chip.filter(q => q.owner === o).length < 2) { const rich = [0, 1, 2, 3].sort((a, b) => chip.filter(q => q.owner === b).length - chip.filter(q => q.owner === a).length)[0]; let m = 3; for (const q of chip) if (q.owner === rich && m-- > 0) q.owner = o; }
        for (const k of card) { k.owner = -1; k.flip = Math.PI; }
        stage = 0;
      }
      // delen (1–3 s): 2 kaarten per speler
      for (let j = 0; j < 8; j++) if (c > 1 + j * 0.25) card[j].owner = j % 4;
      // inzetten (3–8 s): ieder om de beurt 2 fiches in de pot
      for (let o = 0; o < 4; o++) if (c > 3.2 + o * 1.2 && stage <= o) { stage = o + 1; let m = 2; for (const q of chip) if (q.owner === o && m-- > 0) q.owner = -1; }
      // onthullen (8.6+): kaarten open · pot naar de winnaar (9.3+)
      const show = c > 8.6;
      if (c > 9.3 && stage < 9) { stage = 9; for (const q of chip) if (q.owner === -1) q.owner = winner; rain(PT.x, PT.z, 12); }
      if (c > 13) for (const k of card) k.owner = -1;
      // kaarten
      for (let j = 0; j < 9; j++) {
        const k = card[j];
        if (k.owner >= 0) { const p = P4[k.owner], side = j < 4 ? -0.06 : 0.06; _t.set(PT.x + p.d.x * 0.45 + p.d.z * side, TH + 0.04, PT.z + p.d.z * 0.45 - p.d.x * side); } else _t.copy(deck).setY(TH + 0.04 + j * 0.004);
        const d = k.p.distanceTo(_t); k.p.lerp(_t, 1 - Math.exp(-dt * 7)); const arc = Math.min(0.25, d * 0.4);
        k.flip += ((show && k.owner >= 0 ? 0 : Math.PI) - k.flip) * (1 - Math.exp(-dt * 6));
        _m.compose(_p.set(k.p.x, k.p.y + arc, k.p.z), _q.setFromEuler(_e.set(0, k.owner >= 0 ? P4[k.owner].a : 0.3, k.flip)), _s.set(1, 1, 1)); cards.setMatrixAt(j, _m);
      }
      cards.instanceMatrix.needsUpdate = true;
      // fiches
      const cnt = [0, 0, 0, 0, 0];
      for (let j = 0; j < NC; j++) { const q = chip[j], k = cnt[q.owner + 1]++; stackPos(q.owner, k, _t); q.p.lerp(_t, 1 - Math.exp(-dt * 5)); _m.makeTranslation(q.p.x, q.p.y, q.p.z); chips.setMatrixAt(j, _m); }
      chips.instanceMatrix.needsUpdate = true;
      // spelers
      players.forEach((p, i) => {
        if (!p.w) return;
        let act = Math.sin(t * 0.7 + i * 2) > 0.5 ? 'talk' : 'sit';
        if (i === 0 && c < 1.2) act = 'shuffle';
        else if (i === 0 && c < 3) act = 'deal';
        else if (c > 3.2 + i * 1.2 && c < 4.2 + i * 1.2) act = 'playCard';
        else if (c > 4 && c < 8.4 && (i + n) % 4 === 2) act = c < 6 ? 'bet' : 'think';   // bluffen
        else if (c > 8.4 && c < 9.4 && i === winner) act = 'slam';
        else if (c > 9.4 && c < 12.5) act = i === winner ? 'cheer' : (i % 2 ? 'think' : 'croak');
        p.w.update(dt, t, { act });
      });
    } });
  }

  // ================= lounge-DJ, discobal, lichtbundels, ober =================
  {
    const DJ = V3(K.x1 - 0.85, 0, 47.4);
    cb.add(new THREE.BoxGeometry(0.8, 1.0, 1.7), 0x1a1a22, M(DJ.x, 0.5, DJ.z)); cb.add(new THREE.BoxGeometry(0.9, 0.05, 1.8), GOLD, M(DJ.x, 1.02, DJ.z), 0.3);
    for (let i = 0; i < 5; i++) cg.add(new THREE.BoxGeometry(0.02, 0.06, 1.5), [0xff3aa0, 0x5fd8ff, 0xffd84a, 0x9aff6a, 0xb07aff][i], M(DJ.x - 0.41, 0.2 + i * 0.16, DJ.z));
    for (const dz of [-0.45, 0.45]) { cb.add(cyl(0.2, 0.2, 0.03, 18), 0x0a0a0a, M(DJ.x, 1.05, DJ.z + dz)); cg.add(cyl(0.06, 0.06, 0.035, 10), kids ? 0xff8ad8 : 0x3aff7a, M(DJ.x, 1.06, DJ.z + dz)); }
    colBox(DJ.x, DJ.z, 0.85, 1.75, 1.05);
    const dj = place(frog({ variant: 'guest', seed: 64 + 32 * 3, cloth: 0x1a1a22, scale: 1.05 }, 'dance', 'dance'), K.x1 - 0.35, 0, DJ.z, -Math.PI / 2);
    if (dj) {
      const hp = new THREE.Mesh(mergeGeos([new THREE.TorusGeometry(0.3, 0.03, 6, 16, Math.PI), new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12).rotateZ(Math.PI / 2).translate(-0.3, 0, 0), new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12).rotateZ(Math.PI / 2).translate(0.3, 0, 0)]), new THREE.MeshStandardMaterial({ color: 0x22222a, emissive: kids ? 0x601040 : 0x0a4020 }));
      onHead(dj, hp, 0, 0.2, 0);
      actors.push({ area: 'club', update: (dt, t, bt) => dj.update(dt, t, { act: 'dance', beatPhase: bt.ph, bpm: bt.bpm }) });
    }
    // discobal + ronddraaiende lichtvlekjes
    const BC = V3(0, 4.25, 41.5);
    cb.add(cyl(0.008, 0.008, 0.75, 3), 0x888888, M(BC.x, 4.62, BC.z));
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 2), new THREE.MeshStandardMaterial({ color: 0xdadae8, metalness: 1, roughness: 0.18, flatShading: true, emissive: 0x404050 }));
    ball.position.copy(BC); G.add(ball); nCalls++;
    const spotsL = []; for (let i = 0; i < 90; i++) { const u = R() * 2 - 1, a = R() * TAU, r = 5 + R() * 3, y = BC.y + u * 4.2; spotsL.push({ x: Math.cos(a) * r * Math.sqrt(1 - u * u * 0.5), y: Math.max(0.05, Math.min(4.9, y)) - BC.y, z: Math.sin(a) * r * Math.sqrt(1 - u * u * 0.5), c: [0xffffff, 0xfff0c0, kids ? 0xff9ad0 : 0x9affc0][i % 3], s: 0.22, tw: 0.5 }); }
    const spots = makeTwinkles(spotsL, { fogK: 0.3, maxPx: 40 }); spots.position.copy(BC); G.add(spots); twinkles.push(spots); nCalls++;
    // lichtbundels (goud/groen; kinderen roze/blauw) op de podia en het VIP-hoekje
    const bm = [];
    const beam = (from, to, col) => { const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z); const g = new THREE.CylinderGeometry(0.06, 0.55, d, 12, 1, true); g.translate(0, -d / 2, 0); g.applyQuaternion(_q.setFromUnitVectors(V3(0, -1, 0), V3(to.x - from.x, to.y - from.y, to.z - from.z).normalize())); g.translate(from.x, from.y, from.z);
      const P = g.attributes.position, cc = new Float32Array(P.count * 3); _c.set(col); for (let i = 0; i < P.count; i++) { const k = 0.05 + 0.1 * clamp(1 - (from.y - P.getY(i)) / 4.5, 0, 1); cc.set([_c.r * k, _c.g * k, _c.b * k], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); bm.push(g); };
    const BCOL = kids ? [0xff8ad8, 0x5fd8ff] : [0xffd84a, 0x3aff7a];
    STAGES.forEach((S, i) => { beam(V3(S.x * 0.4, 4.85, 34.2), V3(S.x, SH, S.z), BCOL[i]); beam(V3(S.x * 1.6, 4.85, 41.5), V3(S.x, SH, S.z), BCOL[1 - i]); });
    const beams = new THREE.Mesh(mergeGeos(bm), glowMat({ additive: true, side: THREE.DoubleSide, fogK: 0.5 })); beams.renderOrder = 2; G.add(beams); nCalls++;
    actors.push({ area: 'club', update: (dt, t, bt) => { ball.rotation.y = t * 0.6; spots.rotation.y = t * 0.35; beams.material.opacity = 0.55 + 0.45 * bt.k; } });
    // ---- lichtshow: stroboscoop-lampen op de tel (sneller tijdens de "drop"), bewegende lasers, knipperende vloertegels ----
    // telefoon-vriendelijk: geen schermvullende flitsen, helderheid begrensd, hoogstens 6 flitsen per seconde
    const strobeL = []; for (let i = 0; i < 12; i++) strobeL.push({ x: -8 + (i % 6) * 3.2, y: 4.8, z: 36 + ((i / 6) | 0) * 7.5, c: kids ? CONF[i % 5] : (i % 3 ? 0xffffff : 0x8aff9a), s: 2.6, tw: 0 });
    const strobe = makeTwinkles(strobeL, { fogK: 0.3, maxPx: 180 }); G.add(strobe); twinkles.push(strobe); nCalls++;
    const lz = [];
    for (const [ox, oz, col] of [[-1.2, K.z1 - 0.6, kids ? 0xff6ad5 : 0x3aff6a], [1.2, K.z1 - 0.6, kids ? 0x5fd8ff : 0x3aff6a]]) {
      const gs = []; for (let i = 0; i < 6; i++) { const g = new THREE.CylinderGeometry(0.012, 0.03, 14, 4, 1, true); g.translate(0, -7, 0); g.rotateX(-Math.PI / 2 + 0.25 + i * 0.06); g.rotateY((i - 2.5) * 0.22); const P2 = g.attributes.position, cc = new Float32Array(P2.count * 3); _c.set(col); for (let k = 0; k < P2.count; k++) cc.set([_c.r * 0.9, _c.g * 0.9, _c.b * 0.9], k * 3); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); gs.push(g); }
      const piv = new THREE.Group(); piv.position.set(ox, 4.6, oz); G.add(piv);
      const m = new THREE.Mesh(mergeGeos(gs), glowMat({ additive: true, side: THREE.DoubleSide, fogK: 0.5 })); m.renderOrder = 3; piv.add(m); nCalls++; lz.push(piv);
    }
    const NT = 36, tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), NT);
    tiles.frustumCulled = false; G.add(tiles); nCalls++;
    for (let i = 0; i < NT; i++) { tiles.setMatrixAt(i, _m.makeTranslation(-1.75 + (i % 6) * 0.7, 0.02, 36.9 + ((i / 6) | 0) * 0.7)); tiles.setColorAt(i, _c.set(0x000000)); }
    const TC = kids ? CONF : [0x3aff6a, 0xffd84a, 0xff3aa0, 0x5fd8ff, 0xffffff];
    let lastBeat = -1;
    actors.push({ area: 'club', update: (dt, t, bt) => {
      const drop = !kids && (bt.n % 32) >= 24;                      // laatste 8 tellen van elke 32: "drop"
      let f = kids ? 0.35 * bt.k : 0.75 * bt.k * bt.k;
      if (drop) f = ((t * 6) % 1) < 0.35 ? 0.8 : 0.05;               // 6 Hz stroboscoop
      strobe.material.uniforms.uBright.value = Math.min(0.85, f + 0.03);
      for (let i = 0; i < 2; i++) { const L = lz[i]; L.rotation.y = Math.sin(t * (0.7 + i * 0.25) + i * 2) * 1.0 + (i ? 0.2 : -0.2); L.rotation.x = Math.sin(t * 0.5 + i) * 0.2; L.children[0].material.opacity = drop ? 1 : 0.55 + 0.4 * bt.k; }
      if (bt.n !== lastBeat) {                                       // nieuw patroon per tel
        lastBeat = bt.n; const pat = (bt.n >> 2) % 4;
        for (let i = 0; i < NT; i++) { const cx = i % 6, cz = (i / 6) | 0; const on = pat === 0 ? (cx + cz + bt.n) % 2 : pat === 1 ? (cz === bt.n % 6) : pat === 2 ? (Math.abs(cx - 2.5) + Math.abs(cz - 2.5) < 1 + (bt.n % 3)) : R() < 0.4; tiles.setColorAt(i, _c.set(on ? TC[(cx + bt.n) % TC.length] : 0x101010)); }
        tiles.instanceColor.needsUpdate = true;
      }
      tiles.material.opacity = 0.35 + 0.35 * bt.k;
      vip.material.opacity = drop ? (((t * 5) % 1) < 0.5 ? 1 : 0.35) : 0.65 + 0.35 * bt.k;
    } });
    // ober met dienblad (hupt een rondje door de zaal)
    const PATH = [V3(0, 0, 34.6), V3(-0.6, 0, 36.5), V3(-0.8, 0, 42.0), V3(1.6, 0, 42.4), V3(0.6, 0, 36.5)];
    const waiter = frog({ variant: 'guest', seed: 64, cloth: kids ? 0xffd84a : 0x111118, scale: 1.0 }, 'idle', 'wave');
    if (waiter) {
      const tray = new THREE.Mesh(mergeGeos([new THREE.CylinderGeometry(0.22, 0.22, 0.015, 16), ...[0, 2.1, 4.2].map(a => new THREE.CylinderGeometry(0.03, 0.02, 0.1, 8).translate(Math.cos(a) * 0.1, 0.06, Math.sin(a) * 0.1))]), new THREE.MeshStandardMaterial({ color: 0xe8e8f0, metalness: 0.7, roughness: 0.25, emissive: kids ? 0x402030 : 0x203020 }));
      tray.position.set(0.32, 0.85, 0.12); waiter.root.add(tray); nCalls++;
      let seg = 0, u = 0, pause = 0;
      actors.push({ area: 'club', update: (dt, t) => {
        const A = PATH[seg], B = PATH[(seg + 1) % PATH.length], L = A.distanceTo(B);
        if (pause > 0) pause -= dt; else { u += dt * 0.9 / L; if (u >= 1) { u = 0; seg = (seg + 1) % PATH.length; pause = seg % 2 ? 1.6 : 0; } }
        const hop = pause > 0 ? 0 : Math.abs(Math.sin(t * 7)) * 0.07;
        waiter.root.position.set(lerp(A.x, B.x, u), hop, lerp(A.z, B.z, u));
        const want = Math.atan2(B.x - A.x, B.z - A.z); waiter.root.rotation.y += Math.atan2(Math.sin(want - waiter.root.rotation.y), Math.cos(want - waiter.root.rotation.y)) * Math.min(1, dt * 6);
        waiter.update(dt, t, { act: 'carry' });
      } });
    }
  }

  // ================= gokautomaten "Kwak-Jackpot" (18+) / gratis fruitautomaat-speelgoed (kinderen) =================
  buildSlots();
  function buildSlots() {
    const N = 7, NAMES = kids ? ['Paddenstoel', 'Kikker', 'Vlieg', 'Neus', 'Bolletje', 'Kroon', 'Ster'] : ['paddenstoel', 'kikker', 'vlieg', 'neus', 'bolletje', 'gouden kroon', 'kater'];
    const WEIGHT = [6, 6, 5, 5, 4, 2, 4], WSUM = 32, CROWN = 5, KATER = 6;   // RTP ≈ 88% (2 gelijk ×2, 3 gelijk ×8, 3 kronen ×25)
    const pick = () => { let r = Math.random() * WSUM; for (let i = 0; i < N; i++) { r -= WEIGHT[i]; if (r < 0) return i; } return 0; };
    const payout = (res, bet) => {
      const [a, b, c] = res;
      if (a === b && b === c) return a === KATER ? 0 : a === CROWN ? 25 * bet : 8 * bet;
      for (const s of res) if (s !== KATER && res.filter(q => q === s).length === 2) return Math.floor(bet * 2);
      return 0;
    };
    // symbolen tekenen (zonder emoji-fonts: eigen vormpjes)
    const drawSym = (x, i, cx, cy, S) => {
      x.save(); x.translate(cx, cy); x.scale(S / 64, S / 64); x.lineWidth = 3; x.strokeStyle = '#2a1030';
      if (i === 0) { x.fillStyle = '#f4ecd8'; x.fillRect(-7, -2, 14, 22); x.fillStyle = '#e8303a'; x.beginPath(); x.arc(0, 0, 22, Math.PI, 0); x.fill(); x.fillStyle = '#fff'; for (const [a, b] of [[-11, -8], [4, -14], [12, -5]]) { x.beginPath(); x.arc(a, b, 4, 0, TAU); x.fill(); } }
      else if (i === 1) { x.fillStyle = '#4fcf5a'; x.beginPath(); x.ellipse(0, 6, 22, 15, 0, 0, TAU); x.fill(); for (const sd of [-1, 1]) { x.beginPath(); x.arc(sd * 11, -9, 8, 0, TAU); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(sd * 11, -9, 5, 0, TAU); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(sd * 11, -9, 2.5, 0, TAU); x.fill(); x.fillStyle = '#4fcf5a'; } x.strokeStyle = '#1a5a20'; x.beginPath(); x.arc(0, 6, 11, 0.2, Math.PI - 0.2); x.stroke(); }
      else if (i === 2) { x.fillStyle = 'rgba(200,240,255,0.85)'; for (const sd of [-1, 1]) { x.beginPath(); x.ellipse(sd * 12, -8, 12, 7, sd * 0.5, 0, TAU); x.fill(); } x.fillStyle = '#222'; x.beginPath(); x.ellipse(0, 4, 9, 13, 0, 0, TAU); x.fill(); x.fillStyle = '#c0202a'; for (const sd of [-1, 1]) { x.beginPath(); x.arc(sd * 4, -7, 3, 0, TAU); x.fill(); } }
      else if (i === 3) { x.fillStyle = '#ffb08a'; x.beginPath(); x.ellipse(0, 2, 16, 22, 0, 0, TAU); x.fill(); x.fillStyle = '#d8705a'; for (const sd of [-1, 1]) { x.beginPath(); x.arc(sd * 6, 16, 4, 0, TAU); x.fill(); } x.fillStyle = 'rgba(255,255,255,0.6)'; x.beginPath(); x.arc(-6, -8, 4, 0, TAU); x.fill(); }
      else if (i === 4) { const g = x.createRadialGradient(-5, -5, 2, 0, 0, 20); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#ff8ad8'); g.addColorStop(1, '#c02080'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 19, 0, TAU); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(-3, 2, 4, 0, TAU); x.arc(3, 2, 4, 0, TAU); x.fill(); x.beginPath(); x.moveTo(-7, 3); x.lineTo(0, 11); x.lineTo(7, 3); x.fill(); }
      else if (i === 5) { x.fillStyle = '#ffd030'; x.beginPath(); x.moveTo(-22, 14); x.lineTo(-22, -10); x.lineTo(-11, 2); x.lineTo(0, -16); x.lineTo(11, 2); x.lineTo(22, -10); x.lineTo(22, 14); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#e0304a'; x.beginPath(); x.arc(0, 6, 4, 0, TAU); x.fill(); x.fillStyle = '#30a0ff'; for (const sd of [-1, 1]) { x.beginPath(); x.arc(sd * 12, 7, 3, 0, TAU); x.fill(); } }
      else if (kids) { x.fillStyle = '#ffe040'; x.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 21, a = k / 10 * TAU - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill(); x.stroke(); }
      else { x.fillStyle = '#8a8a96'; x.beginPath(); x.arc(0, -2, 20, Math.PI, 0); x.fill(); x.fillStyle = '#d8d8e0'; x.fillRect(-8, -2, 16, 20); x.strokeStyle = '#111'; x.lineWidth = 3; for (const sd of [-1, 1]) { x.beginPath(); x.moveTo(sd * 9 - 4, -14); x.lineTo(sd * 9 + 4, -6); x.moveTo(sd * 9 + 4, -14); x.lineTo(sd * 9 - 4, -6); x.stroke(); } x.fillStyle = '#5a9a40'; x.beginPath(); x.arc(9, 10, 3, 0, TAU); x.fill(); }
      x.restore();
    };
    const strip = cvs(64, 64 * N, (x) => { for (let i = 0; i < N; i++) { x.fillStyle = i % 2 ? '#fff8ec' : '#fffdf6'; x.fillRect(0, i * 64, 64, 64); drawSym(x, i, 32, i * 64 + 32, 56); } });
    strip.wrapT = THREE.RepeatWrapping;
    // ---- de kasten (zuidmuur, rechts van de deur; voorkant kijkt naar binnen) ----
    const MX = [3.2, 4.9, 6.6, 8.3], MZ = 33.75, BODY = kids ? [0x8a3ad8, 0xff6ad5, 0x3aa8d8, 0xffa030] : [0x7a1020, 0x0f4a26, 0x7a1020, 0x0f4a26];
    const machines = MX.map((mx, i) => {
      cb.add(new THREE.BoxGeometry(1.0, 1.25, 0.7), BODY[i], M(mx, 0.625, MZ)); cb.add(new THREE.BoxGeometry(1.08, 0.06, 0.78), GOLD, M(mx, 1.26, MZ), 0.35);
      cb.add(new THREE.BoxGeometry(0.96, 0.5, 0.5), BODY[i], M(mx, 1.55, MZ - 0.08)); cb.add(new THREE.CylinderGeometry(0.48, 0.48, 0.5, 20, 1, false, 0, Math.PI), BODY[i], M(mx, 1.8, MZ - 0.08, Math.PI / 2, Math.PI / 2, 0, 1, 1, 0.6));
      cb.add(new THREE.BoxGeometry(0.9, 0.5, 0.04), 0x111118, M(mx, 1.0, MZ + 0.36));           // reel-venster
      cb.add(new THREE.BoxGeometry(0.98, 0.08, 0.3), GOLD, M(mx, 0.66, MZ + 0.42), 0.3);        // knoppenbord
      for (let k = 0; k < 3; k++) cg.add(cyl(0.035, 0.035, 0.03, 10), [0xff3a4a, 0xffd84a, 0x3aff6a][k], M(mx - 0.25 + k * 0.25, 0.71, MZ + 0.47));
      cg.add(new THREE.BoxGeometry(0.7, 0.18, 0.02), kids ? 0xfff0a0 : 0xffd84a, M(mx, 1.62, MZ + 0.18));                 // naambordje
      for (let k = 0; k < 14; k++) { const a = Math.PI * k / 13; ct.push({ x: mx - Math.cos(a) * 0.5, y: 1.8 + Math.sin(a) * 0.48, z: MZ + 0.2, c: [0xffd84a, 0xff3a4a, 0xffffff][k % 3], s: 0.22, tw: 0.95, ph: k * 0.9 }); }
      for (let k = 0; k < 8; k++) ct.push({ x: mx - 0.45 + k * 0.128, y: 1.3, z: MZ + 0.42, c: [0xffd84a, 0x3aff6a][k % 2], s: 0.16, tw: 0.95, ph: k * 1.3 });
      colBox(mx, MZ, 1.05, 0.75, 1.9);
      const reels = [0, 1, 2].map(r => { const t = strip.clone(); t.needsUpdate = true; t.repeat.set(1, 1.35 / N); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.4), new THREE.MeshBasicMaterial({ map: t })); m.position.set(mx - 0.28 + r * 0.28, 1.0, MZ + 0.385); G.add(m); nCalls++; return m; });
      const piv = new THREE.Group(); piv.position.set(mx + 0.55, 0.95, MZ + 0.05); G.add(piv);
      const lever = new THREE.Mesh(mergeGeos([new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8).translate(0, 0.25, 0), new THREE.SphereGeometry(0.07, 10, 8).translate(0, 0.52, 0)]), new THREE.MeshStandardMaterial({ color: 0xe0e0ea, metalness: 0.8, roughness: 0.2, emissive: 0x301010 }));
      piv.add(lever); nCalls++;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2a3a })); knob.position.set(0, 0.52, 0); piv.add(knob); nCalls++;
      return { mx, reels, piv, pos: [R() * N, R() * N, R() * N], anim: null, pull: 0 };
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 0.75), new THREE.MeshBasicMaterial({ map: neonTex(kids ? '★ Fruitautomaten ★' : '♛ Kwak-Jackpot ♛', kids ? '#ff9ad8' : '#ffd84a', 1024, 160), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sign.position.set((MX[0] + MX[3]) / 2, 2.85, 33.36); G.add(sign); nCalls++;
    const setReel = (m, r, p) => { m.pos[r] = p; m.reels[r].material.map.offset.y = (((N - p - 1.175) % N) + N) % N / N; };
    const ease = u => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); };
    // target zo dat het midden van het venster op symbool res[r] uitkomt (p = index → symbool in het midden)
    const plan = (from, sym, laps) => { const base = Math.floor(from) + N * laps; return base + ((sym - base) % N + N) % N; };
    const startAnim = (m, res, tease, t0) => { m.anim = { t0, res, from: m.pos.slice(), to: res.map((s, r) => plan(m.pos[r], s, 3 + r)), dur: [1.0, 1.45, 1.9 + (tease ? 1.0 : 0)] }; };
    const stepAnim = (m, t, onTick) => {
      const A = m.anim; if (!A) return true;
      let done = true;
      for (let r = 0; r < 3; r++) { const u = clamp((t - A.t0) / A.dur[r], 0, 1), p = A.from[r] + (A.to[r] - A.from[r]) * ease(u); if (onTick && Math.floor(p) !== Math.floor(m.pos[r])) onTick(r); setReel(m, r, p); if (u < 1) done = false; }
      if (done) m.anim = null;
      return done;
    };
    machines.forEach(m => [0, 1, 2].forEach(r => setReel(m, r, Math.round(m.pos[r]))));
    // ---- kikkergast die zelf speelt op de laatste kast ----
    const pm = machines[3], player = place(frog({ variant: kids ? 'guest' : 'player', seed: kids ? 101 : 311, scale: 1.0 }, 'idle', 'cheer'), pm.mx + 0.5, 0, MZ + 0.62, Math.PI);   // onder de hendel: hij springt en gaat eraan hangen
    const _lv = [0, 0, 0];
    let gT = 3;
    actors.push({ area: 'club', update: (dt, t, bt, gm) => {
      gT -= dt;
      if (gT <= 0 && !pm.anim) { gT = 6 + R() * 3; pm.pull = 1; const res = [pick(), pick(), pick()]; startAnim(pm, res, false, t + 0.35); pm.res = res; }
      pm.pull = Math.max(0, pm.pull - dt * 2.2); pm.piv.rotation.x = Math.sin(pm.pull * Math.PI) * 1.1;
      const was = !!pm.anim; if (pm.anim && t >= pm.anim.t0) stepAnim(pm, t);
      if (was && !pm.anim && pm.res) { const win = payout(pm.res, 3); pm.cheer = win ? 2.5 : 0; if (win) { emit(pm.mx, 1.7, MZ + 0.6, 0, 1.2, 1.2, kids ? 8 : Math.min(10, 3 + win), 0.3); } pm.res = null; }
      pm.cheer = Math.max(0, (pm.cheer || 0) - dt);
      if (player) { const an = pm.piv.rotation.x; _lv[0] = -0.05; _lv[1] = 0.95 + 0.52 * Math.cos(an); _lv[2] = 0.57 - 0.52 * Math.sin(an); player.cr.lever = _lv;
        player.update(dt, t, { act: (gT < 0.4 && !pm.anim) || pm.pull > 0.04 ? 'pull' : pm.anim ? 'watch' : pm.cheer > 0 ? 'cheer' : (Math.sin(t * 0.6) > 0.7 ? 'think' : 'idle') }); }
      // knipperende sirenes bij een jackpot (fx-punten 24–31, alleen 18+)
      if (!kids) for (let k = 0; k < 8; k++) { const on = jackT > 0 && ((t * 6 + k) | 0) % 2; fxSet(24 + k, on ? MX[k >> 1] + ((k & 1) ? 0.3 : -0.3) : 0, on ? 2.35 : -50, MZ, 0.6, k % 2 ? 0xff2a2a : 0xffd84a); }
      jackT = Math.max(0, jackT - dt);
      // spelers-machines na het paneel netjes op het resultaat zetten
      for (const m of machines) if (m !== pm && m.anim) stepAnim(m, t);
      for (const m of machines) if (m !== pm) { m.pull = Math.max(0, m.pull - dt * 2.2); m.piv.rotation.x = Math.sin(m.pull * Math.PI) * 1.1; }
      // GOKKEN-knop als Snuf voor een vrije kast staat
      const api = h.getApi?.(), p = api?.game?.player;
      if (p && api.state === 'play' && !api.game.th?.busy) {
        const lx = p.pos.x - TX, lz = p.pos.z - TZ, ly = p.pos.y - F;
        near = machines.findIndex(m => m !== pm && Math.abs(lx - m.mx) < 0.65 && lz > MZ + 0.3 && lz < MZ + 1.7 && Math.abs(ly) < 1);
        if (near >= 0) { btn.hidden = false; lastShow = performance.now(); }
      }
    } });
    let jackT = 0, near = -1, lastShow = 0;
    // ---- knop + paneel (DOM) ----
    const btn = document.createElement('button');
    btn.id = 'slotB'; btn.hidden = true; btn.textContent = kids ? 'SPELEN' : 'GOKKEN';
    btn.style.cssText = 'position:fixed;right:calc(222px + env(safe-area-inset-right));bottom:calc(40px + env(safe-area-inset-bottom));width:76px;height:76px;border-radius:50%;border:4px solid #1d1240;background:' + (kids ? '#ff9ad8' : '#ffd84a') + ';color:#1d1240;font:800 13px "Baloo 2",system-ui;z-index:26;box-shadow:0 5px 0 #0006;touch-action:manipulation';
    document.body.appendChild(btn);
    const hideIv = setInterval(() => { if (!btn.hidden && performance.now() - lastShow > 300) btn.hidden = true; }, 200);
    const P = document.createElement('div'); P.className = 'screen'; P.id = 'slotP'; P.hidden = true;
    P.innerHTML = `<div class="card" style="max-width:440px;padding:10px 14px;${kids ? 'background:linear-gradient(160deg,#5a2a8a,#ff6ad5)' : 'background:linear-gradient(160deg,#2a0810,#0f3a20);border:4px solid #ffd84a'}">
      <h2 style="margin:2px 0;color:${kids ? '#fff' : '#ffd84a'}">${kids ? 'Fruitautomaat ★' : '♛ Kwak-Jackpot ♛'}</h2>
      <p id="slotW" style="margin:2px 0;font-weight:800;color:#ffe9a0"></p>
      <canvas id="slotC" width="330" height="120" style="width:100%;max-width:330px;border-radius:12px;border:3px solid #1d1240;background:#111"></canvas>
      <p id="slotMsg" style="margin:4px 0;min-height:1.3em;font-weight:800"></p>
      <div id="slotBets" style="display:${kids ? 'none' : 'flex'};gap:6px;justify-content:center;margin:2px 0 6px"></div>
      <div style="display:flex;gap:6px"><button class="big" id="slotSpin" style="margin:2px 0;flex:2">${kids ? 'Draai! (gratis)' : 'Trek aan de hendel!'}</button>
      <button class="big alt" id="slotClose" style="margin:2px 0;flex:1">${kids ? 'Klaar' : 'Stoppen'}</button></div></div>`;
    document.body.appendChild(P);
    const $ = id => P.querySelector('#' + id), cv = $('slotC'), cx = cv.getContext('2d');
    let bet = 1, cur = null, spinning = false, raf = 0, reelP = [0, 0, 0], panelAnim = null;
    const BETS = [1, 3, 5];
    for (const b of BETS) { const e = document.createElement('button'); e.className = 'big alt'; e.textContent = 'inzet ' + b; e.dataset.b = b; e.style.cssText = 'width:auto;flex:1;margin:0;padding:6px 4px;font-size:15px'; e.onclick = () => { if (spinning) return; bet = b; api0()?.sfx('click'); renderTop(); }; $('slotBets').appendChild(e); }
    const api0 = () => h.getApi?.();
    const renderTop = () => {
      const a = api0();
      if (!kids) { $('slotW').textContent = 'Je hebt ' + (a?.wallet() ?? 0) + ' bolletjes · inzet ' + bet; P.querySelectorAll('#slotBets button').forEach(e => { e.style.outline = +e.dataset.b === bet ? '3px solid #ffd84a' : ''; }); }
      else $('slotW').textContent = 'Gratis draaien · win stickers!';
    };
    const drawReels = () => {
      cx.fillStyle = '#1a0a14'; cx.fillRect(0, 0, 330, 120);
      for (let r = 0; r < 3; r++) {
        const x0 = 12 + r * 106; cx.save(); cx.beginPath(); cx.rect(x0, 6, 96, 108); cx.clip();
        cx.fillStyle = '#fffaf0'; cx.fillRect(x0, 6, 96, 108);
        const p = reelP[r], base = Math.floor(p), f = p - base;
        for (let k = -2; k <= 2; k++) { const s = (((base + k) % N) + N) % N; drawSym(cx, s, x0 + 48, 60 + (f - k) * -74 + 0, 62); }
        const g = cx.createLinearGradient(0, 6, 0, 114); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.3, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)'); cx.fillStyle = g; cx.fillRect(x0, 6, 96, 108);
        cx.restore();
      }
      cx.strokeStyle = kids ? '#ff6ad5' : '#ff3a4a'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(6, 60); cx.lineTo(324, 60); cx.stroke();
    };
    const msg = (t, col = '#fff') => { $('slotMsg').textContent = t; $('slotMsg').style.color = col; };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = performance.now() / 1000;
      if (panelAnim) {
        const A = panelAnim; let done = true;
        for (let r = 0; r < 3; r++) { const u = clamp((t - A.t0) / A.dur[r], 0, 1), p = A.from[r] + (A.to[r] - A.from[r]) * ease(u); if (Math.floor(p) !== Math.floor(reelP[r]) && u < 1) api0()?.sfx('click'); reelP[r] = p; if (u < 1) done = false; if (r === 2 && A.tease && u > 0.4 && u < 1) msg('…kom op, kom op…!', '#ffd84a'); }
        if (done) { panelAnim = null; finish(A); }
      }
      drawReels();
    };
    const SAY = kids ? null : ['Kwak kwak… de pot is van jou, vriend. Geniet ervan.', 'JACKPOT! Kom eens hier, jij geluksneus.'];
    function finish(A) {
      spinning = false;
      const a = api0(), win = payout(A.res, bet), m = machines[cur];
      if (m) { startAnim(m, A.res, false, -1); m.anim = null; A.res.forEach((s, r) => setReel(m, r, s)); }
      if (kids) {
        const three = A.res[0] === A.res[1] && A.res[1] === A.res[2], two = !three && new Set(A.res).size === 2;
        if (three || two) { msg((three ? 'SUPER! ' : 'Yes! ') + 'Sticker: ' + NAMES[three ? A.res[0] : A.res.find(s => A.res.filter(q => q === s).length === 2)] + ' ★', '#fff6a0'); a?.sfx(three ? 'win' : 'fee'); rain(MX[cur], MZ + 0.8, three ? 16 : 8); }
        else { msg(['Boing! Nog een keer?', 'Wiebelwiebel… draai nog eens!', 'Pfrrt! Haha.'][(Math.random() * 3) | 0]); a?.sfx('bounce'); }
        return;
      }
      if (win > 0) {
        a?.pay(-win);
        const jack = A.res.every(s => s === CROWN);
        if (jack) { msg('♛ JACKPOT! +' + win + ' bolletjes ♛', '#ffd84a'); a?.sfx('win'); a?.sfx('checkpoint'); jackT = 6; rain(MX[cur], MZ + 0.8, 30); P.firstElementChild.animate([{ boxShadow: '0 0 0 0 #ff2a2a' }, { boxShadow: '0 0 40px 12px #ffd84a' }], { duration: 300, iterations: 10, direction: 'alternate' }); setTimeout(() => a?.say('Meneer Kwak', SAY[(Math.random() * 2) | 0], 3200), 400); }
        else { msg((win >= 8 * bet ? 'Drie op een rij! +' : 'Ka-ching! +') + win + ' bolletjes', '#9aff9a'); a?.sfx('orb'); a?.sfx(win >= 8 * bet ? 'checkpoint' : 'clink'); if (win >= 8 * bet) rain(MX[cur], MZ + 0.8, 10); }
      } else {
        const tease = A.tease;
        msg(A.res.every(s => s === KATER) ? 'Drie katers… au, mijn hoofd.' : tease ? 'Bijna…! Nog eentje?' : 'Niks. Het huis wint… deze keer.', '#ffb0b0');
        a?.sfx(tease ? 'hurt' : 'land');
      }
      renderTop();
    }
    const spin = (forced) => {
      if (spinning) return null;
      const a = api0(); if (!a) return null;
      if (!kids) { if (a.wallet() < bet) { msg('Te weinig bolletjes voor deze inzet.', '#ffb0b0'); a.sfx('click'); return null; } a.pay(bet); }
      const res = forced || [pick(), pick(), pick()];
      const tease = res[0] === res[1] && res[2] !== res[0] && (res[0] === CROWN || Math.random() < 0.5);
      const t = performance.now() / 1000;
      panelAnim = { t0: t, res, tease, from: reelP.slice(), to: res.map((s, r) => plan(reelP[r], s, 3 + r)), dur: [1.0, 1.45, 1.9 + (tease ? 1.0 : 0)] };
      spinning = true; msg(kids ? 'Draaien maar!' : 'Rollen…', '#fff'); a.sfx('whoosh'); renderTop();
      const m = machines[cur]; if (m) m.pull = 1;
      return res;
    };
    const open = i => {
      const a = api0(); if (!a || cur != null) return;
      cur = i; reelP = machines[i].pos.map(p => Math.round(p)); P.hidden = false; btn.hidden = true; a.pause(true); a.sfx('click');
      msg(kids ? 'Gratis! Draai en win stickers.' : 'Inzet kiezen, hendel trekken. Veel geluk, vriend.'); renderTop(); cancelAnimationFrame(raf); loop();
    };
    const close = () => {
      if (cur == null) return; if (spinning && panelAnim) { panelAnim.t0 = -99; } // direct afmaken
      cancelAnimationFrame(raf); if (spinning) { const A = panelAnim; panelAnim = null; reelP = A.to.slice(); finish(A); }
      P.hidden = true; const m = machines[cur]; if (m) reelP.forEach((p, r) => setReel(m, r, Math.round(p))); cur = null; api0()?.pause(false);
    };
    btn.onclick = () => { if (near >= 0) open(near); };
    $('slotSpin').onclick = () => spin();
    $('slotClose').onclick = () => { api0()?.sfx('click'); close(); };
    disposers.push(() => { clearInterval(hideIv); cancelAnimationFrame(raf); btn.remove(); P.remove(); });
    // test/debug-haakjes
    G.userData.slots = { open, close, spin, get spinning() { return spinning; }, setBet: b => { bet = b; renderTop(); },
      // directe spin zonder animatie (voor de rekensom-test): geeft { res, win, wallet }
      spinNow: (b, forced) => { const a = api0(); if (kids) { const res = forced || [pick(), pick(), pick()]; return { res, win: 0, wallet: a?.wallet() }; } if (!a || a.wallet() < b) return null; a.pay(b); const res = forced || [pick(), pick(), pick()]; const win = payout(res, b); if (win) a.pay(-win); return { res, win, wallet: a.wallet() }; },
      payout, machines, MX, MZ };
  }
  return { calls: nCalls };
}

function mergeGeos(list) {
  // eenvoudige samenvoeging (alle geometrieën non-indexed met dezelfde attributen)
  const gs = list.map(g => { const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose(); for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') n.deleteAttribute(k); return n; });
  const keys = Object.keys(gs[0].attributes).filter(k => gs.every(g => g.attributes[k]));
  const out = new THREE.BufferGeometry();
  for (const k of keys) {
    const size = gs[0].attributes[k].itemSize, total = gs.reduce((s, g) => s + g.attributes[k].count, 0), arr = new Float32Array(total * size);
    let o = 0; for (const g of gs) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  for (const g of gs) g.dispose();
  out.computeBoundingSphere();
  return out;
}
