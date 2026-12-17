/* Ridgeback Run — an original 3D mountain-descent driving game. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  // ---------- Seeded random ----------
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  // ---------- Config ----------
  const STAGES = [
    { name: 'Tarn Shore',     end: 0.22, sky: 0x9ec4d8, fog: 0xb7d2de, ground: 0x5d7a58, light: 0xffffff },
    { name: 'Pinewood Bends', end: 0.50, sky: 0x6e8fa0, fog: 0x8aa3ab, ground: 0x2f5a3c, light: 0xf2e8d0 },
    { name: 'Cinder Ridge',   end: 0.78, sky: 0xd99a6c, fog: 0xd7a883, ground: 0x7a5f4a, light: 0xffc896 },
    { name: 'Harbour Lights', end: 1.01, sky: 0x2a3556, fog: 0x3b4468, ground: 0x3d5a5e, light: 0xa9b8ff },
  ];
  const CARS = [
    { id: 'ember', name: 'Ember',  color: 0xe4572e, accel: 15, top: 62, grip: 5.2, steer: 1.0 },
    { id: 'gale',  name: 'Gale',   color: 0x2e86ab, accel: 18, top: 70, grip: 4.2, steer: 0.9 },
    { id: 'moss',  name: 'Moss',   color: 0x7cb518, accel: 13, top: 58, grip: 6.4, steer: 1.1 },
  ];
  const ROAD_HALF = 4.6, BARRIER = 5.3, TRACK_LEN_TARGET = 9000;

  const state = { mode: 'race', carIdx: 0, running: false, muted: false };

  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 0.3, 700);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 0.85); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(-60, 90, 40); scene.add(sun);
  scene.fog = new THREE.Fog(0xb7d2de, 60, 360);
  scene.background = new THREE.Color(0x9ec4d8);
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();

  // ---------- Track ----------
  let pts = [], tang = [], right = [], cum = [], N = 0, totalLen = 0, curv = [];
  const trackGroup = new THREE.Group(); scene.add(trackGroup);
  let ground;

  function buildTrack() {
    const r = rng(20261217);
    const ctrl = [];
    let x = 0, z = 0, y = 380, h = 0;
    const step = 60;
    const n = Math.round(TRACK_LEN_TARGET / step);
    let turn = 0;
    for (let i = 0; i < n; i++) {
      ctrl.push(new THREE.Vector3(x, y, z));
      // meander: smoothly varying turn rate with occasional hairpins
      const target = (r() - 0.5) * 0.9 + (i % 17 === 8 ? (r() < 0.5 ? -1 : 1) * 0.9 : 0);
      turn += (target - turn) * 0.45;
      h += turn * 0.8;
      x += Math.sin(h) * step; z -= Math.cos(h) * step;
      y -= 4.2 + Math.sin(i * 0.31) * 1.6; // long descent
    }
    const curve = new THREE.CatmullRomCurve3(ctrl, false, 'catmullrom', 0.5);
    N = 3000;
    pts = curve.getSpacedPoints(N - 1);
    N = pts.length;
    tang = []; right = []; cum = [0]; curv = [];
    for (let i = 0; i < N; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
      const t = new THREE.Vector3().subVectors(b, a).normalize();
      tang.push(t);
      right.push(new THREE.Vector3(-t.z, 0, t.x).normalize());
      if (i) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    }
    totalLen = cum[N - 1];
    for (let i = 0; i < N; i++) {
      const a = tang[Math.max(0, i - 6)], b = tang[Math.min(N - 1, i + 6)];
      curv.push(Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)));
    }
    makeRoadMeshes();
  }

  function ribbon(inner, outer, yOff, color, repeatTex) {
    const pos = [], col = [], idx = [], uv = [];
    const c = new THREE.Color(color);
    for (let i = 0; i < N; i++) {
      const p = pts[i], r = right[i];
      pos.push(p.x + r.x * inner, p.y + yOff, p.z + r.z * inner);
      pos.push(p.x + r.x * outer, p.y + yOff, p.z + r.z * outer);
      const shade = 0.92 + 0.08 * Math.sin(i * 0.5);
      col.push(c.r * shade, c.g * shade, c.b * shade, c.r * shade, c.g * shade, c.b * shade);
      uv.push(0, cum[i] / 6, 1, cum[i] / 6);
      if (i < N - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  function stripeTexture() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#3a3d44'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#e8e4d0'; g.fillRect(2, 0, 3, 64); g.fillRect(59, 0, 3, 64);
    g.fillStyle = '#f0c24b'; g.fillRect(30, 0, 4, 34);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }

  let treeMesh, postMesh, roofMesh, pillarMesh, signMesh;
  function makeRoadMeshes() {
    const road = new THREE.Mesh(ribbon(-ROAD_HALF, ROAD_HALF, 0, 0xffffff), new THREE.MeshLambertMaterial({ map: stripeTexture() }));
    trackGroup.add(road);
    const vc = (c) => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, color: c });
    // Shoulders slope down away from road
    for (const s of [-1, 1]) {
      const inner = s * ROAD_HALF, outer = s * 30;
      const pos = [], idx = [], col = [];
      for (let i = 0; i < N; i++) {
        const p = pts[i], r = right[i];
        pos.push(p.x + r.x * inner, p.y - 0.05, p.z + r.z * inner);
        pos.push(p.x + r.x * outer, p.y - 5 - (i % 7) * 0.15, p.z + r.z * outer);
        col.push(1, 1, 1, 0.8, 0.8, 0.8);
        if (i < N - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, color: 0x5d7a58 }));
      m.userData.shoulder = true; trackGroup.add(m); shoulderMats.push(m.material);
    }
    // Guard posts
    const posts = Math.floor(N / 8) * 2;
    postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), new THREE.MeshLambertMaterial({ color: 0xd8d4c8 }), posts);
    const m4 = new THREE.Matrix4(); let k = 0;
    for (let i = 0; i < N - 8 && k < posts; i += 8) for (const s of [-1, 1]) {
      const p = pts[i], r = right[i];
      m4.makeTranslation(p.x + r.x * s * (ROAD_HALF + 1.6), p.y + 0.45, p.z + r.z * s * (ROAD_HALF + 1.6));
      postMesh.setMatrixAt(k++, m4);
    }
    postMesh.count = k; postMesh.frustumCulled = false; trackGroup.add(postMesh);

    // Trees
    const r = rng(77); const T = 1400;
    treeMesh = new THREE.InstancedMesh(new THREE.ConeBufferGeometry(2.2, 8, 6), new THREE.MeshLambertMaterial({ color: 0x24472f }), T);
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(); k = 0;
    for (let n = 0; n < T; n++) {
      const i = Math.floor(r() * (N - 1)), s = r() < 0.5 ? -1 : 1, d = 9 + r() * 20;
      const p = pts[i], rr = right[i];
      const h = 0.7 + r() * 1.1;
      ps.set(p.x + rr.x * s * d, p.y - 1.5 - (d - 6) * 0.18 + 4 * h, p.z + rr.z * s * d);
      sc.set(h, h, h); m4.compose(ps, q, sc); treeMesh.setMatrixAt(k++, m4);
    }
    treeMesh.count = k; treeMesh.frustumCulled = false; trackGroup.add(treeMesh);

    // Tunnel on Cinder Ridge
    const tA = Math.floor(N * 0.58), tB = Math.floor(N * 0.64);
    const roofs = Math.floor((tB - tA) / 3);
    roofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 4, 0.8, 3.6), new THREE.MeshLambertMaterial({ color: 0x6b625a }), roofs + 1);
    pillarMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 6, 3.6), new THREE.MeshLambertMaterial({ color: 0x594f47 }), (roofs + 1) * 2);
    let a = 0, b = 0;
    for (let i = tA; i < tB; i += 3) {
      const p = pts[i], t = tang[i], rr = right[i];
      q.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(t.x, 0, t.z).normalize());
      sc.set(1, 1, 1);
      ps.set(p.x, p.y + 6.2, p.z); m4.compose(ps, q, sc); roofMesh.setMatrixAt(a++, m4);
      for (const s of [-1, 1]) { ps.set(p.x + rr.x * s * (ROAD_HALF + 1.6), p.y + 3, p.z + rr.z * s * (ROAD_HALF + 1.6)); m4.compose(ps, q, sc); pillarMesh.setMatrixAt(b++, m4); }
    }
    roofMesh.count = a; pillarMesh.count = b; roofMesh.frustumCulled = pillarMesh.frustumCulled = false; trackGroup.add(roofMesh); trackGroup.add(pillarMesh);
    state.tunnel = [tA, tB];

    // Start / finish arch
    const arch = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 3, 0.8, 0.8), new THREE.MeshLambertMaterial({ color: 0xf2f0e6 }));
    arch.position.set(pts[20].x, pts[20].y + 6.5, pts[20].z); arch.rotation.y = Math.atan2(-tang[20].x, -tang[20].z) + Math.PI / 2 * 0; trackGroup.add(arch);
    const end = arch.clone(); end.position.set(pts[N - 30].x, pts[N - 30].y + 6.5, pts[N - 30].z); end.rotation.y = arch.rotation.y; trackGroup.add(end);

    ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ color: 0x3d5a5e }));
    ground.rotation.x = -Math.PI / 2; scene.add(ground);
    shoulderMats.push(ground.material);
  }
  const shoulderMats = [];

  // ---------- Cars ----------
  function makeCar(color) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 4.2), new THREE.MeshLambertMaterial({ color }));
    body.position.y = 0.55; g.add(body);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 1.2), new THREE.MeshLambertMaterial({ color }));
    nose.position.set(0, 0.5, -1.9); g.add(nose);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.9), new THREE.MeshLambertMaterial({ color: 0x1b2430 }));
    cab.position.set(0, 1.0, 0.25); g.add(cab);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.5), new THREE.MeshLambertMaterial({ color: 0x15181d }));
    wing.position.set(0, 1.15, 2.05); g.add(wing);
    const wm = new THREE.MeshLambertMaterial({ color: 0x111111 }), wg = new THREE.CylinderGeometry(0.4, 0.4, 0.35, 12);
    g.wheels = [];
    for (const [x, z] of [[-1, -1.35], [1, -1.35], [-1, 1.35], [1, 1.35]]) {
      const w = new THREE.Mesh(wg, wm); w.rotation.z = Math.PI / 2; w.position.set(x * 0.98, 0.4, z); g.add(w); g.wheels.push(w);
    }
    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
    tl.position.set(0, 0.7, 2.12); g.add(tl);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0xfff4c2 }));
    hl.position.set(0, 0.58, -2.52); g.add(hl);
    return g;
  }

  // ---------- Simulation state ----------
  const player = { mesh: null, pos: new THREE.Vector3(), heading: 0, vf: 0, vl: 0, idx: 20, steer: 0, off: 0, yawVis: 0, lap: 0 };
  let rivals = [], time = 0, started = false, countdown = 0, finished = false, bestTime = 0, hits = 0;
  const input = { gas: 0, brake: 0, steer: 0, hand: 0 };

  function nearestIdx(p, from) {
    let best = from, bd = 1e9;
    const lo = Math.max(0, from - 25), hi = Math.min(N - 1, from + 60);
    for (let i = lo; i <= hi; i++) {
      const dx = pts[i].x - p.x, dz = pts[i].z - p.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function startRun() {
    for (const o of [player.mesh, ...rivals.map((r) => r.mesh)]) if (o) scene.remove(o);
    const car = CARS[state.carIdx];
    player.mesh = makeCar(car.color); scene.add(player.mesh);
    const i0 = 22, p = pts[i0], t = tang[i0];
    player.pos.set(p.x, p.y, p.z); player.heading = Math.atan2(t.x, -t.z);
    player.vf = 0; player.vl = 0; player.idx = i0; player.steer = 0; player.yawVis = 0;
    rivals = [];
    if (state.mode === 'race') {
      const cols = [0xf2c14e, 0xb5179e, 0xf1f1f1, 0x2ec4b6];
      for (let k = 0; k < 4; k++) {
        const m = makeCar(cols[k]); scene.add(m);
        rivals.push({ mesh: m, s: cum[i0] - 8 - k * 7, v: 0, lane: (k % 2 ? 1 : -1) * (1.2 + (k >> 1) * 1.1), skill: 0.88 + k * 0.035, top: 0 });
      }
    }
    time = 0; countdown = 3.2; started = false; finished = false; hits = 0;
    try { bestTime = parseFloat(localStorage.getItem('rr_best_' + state.mode + '_' + car.id)) || 0; } catch (e) { bestTime = 0; }
    state.running = true;
    $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); $('result').classList.add('hidden');
    audioStart();
  }

  function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); }

  function stageAt(frac) { for (let i = 0; i < STAGES.length; i++) if (frac < STAGES[i].end) return i; return STAGES.length - 1; }

  // ---------- Update ----------
  const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
  let stageBlend = { sky: new THREE.Color(0x9ec4d8), fog: new THREE.Color(0xb7d2de), gr: new THREE.Color(0x5d7a58), li: new THREE.Color(0xffffff) };

  function updateEnv(frac, dt) {
    const f = Math.min(frac, 0.999) * STAGES.length * 0 + frac;
    // blend toward the stage colours using stage midpoints
    let a = 0; for (; a < STAGES.length - 1; a++) if (f < STAGES[a].end) break;
    const prevEnd = a ? STAGES[a - 1].end : 0, span = Math.min(STAGES[a].end, 1) - prevEnd;
    const local = (f - prevEnd) / span;
    const nxt = STAGES[Math.min(a + 1, STAGES.length - 1)], cur = STAGES[a];
    const w = Math.max(0, (local - 0.7) / 0.3);
    const mix = (key, out) => { tmpC.setHex(cur[key]); tmpC2.setHex(nxt[key]); out.copy(tmpC).lerp(tmpC2, w); };
    mix('sky', stageBlend.sky); mix('fog', stageBlend.fog); mix('ground', stageBlend.gr); mix('light', stageBlend.li);
    scene.background.copy(stageBlend.sky); scene.fog.color.copy(stageBlend.fog);
    for (const m of shoulderMats) m.color.copy(stageBlend.gr);
    sun.color.copy(stageBlend.li); hemi.color.copy(stageBlend.sky);
    const night = a === 3 ? 0.55 : 0.9; hemi.intensity = night; sun.intensity = a === 3 ? 0.5 : 0.9;
  }

  function step(dt) {
    const car = CARS[state.carIdx];
    if (countdown > 0) { countdown -= dt; const c = Math.ceil(countdown - 0.2); $('big').textContent = c > 0 ? c : 'Go'; if (countdown <= 0.2 && !started) { started = true; } if (countdown <= -0.6) $('big').textContent = ''; }
    if (!started && countdown > 0) { /* hold */ }
    const live = started && !finished;
    if (countdown <= 0) { $('big').textContent = ''; }
    if (live) time += dt;

    // controls
    const gas = live ? input.gas : 0, brake = live ? input.brake : 0, hand = live ? input.hand : 0;
    const targetSteer = input.steer;
    player.steer += (targetSteer - player.steer) * Math.min(1, dt * 8);

    const f = new THREE.Vector3(Math.sin(player.heading), 0, -Math.cos(player.heading));
    const rt = new THREE.Vector3(-f.z, 0, f.x);
    const i = player.idx, t = tang[i];
    const slope = t.y; // negative = downhill
    // Longitudinal
    const off = Math.abs(player.off) > ROAD_HALF + 0.3;
    const drag = 0.0016 * player.vf * Math.abs(player.vf) + (off ? 0.9 * player.vf * 0.06 : 0.08 + 0.015 * Math.abs(player.vf) * 0.2);
    let a = 0;
    if (gas) a += car.accel * (1 - Math.min(1, Math.abs(player.vf) / car.top) ** 2);
    if (brake) a -= (player.vf > 0.5 ? 34 : 9) * (player.vf > 0 ? 1 : 1);
    a += -slope * 9.8 * 0.55;
    a -= drag;
    player.vf += a * dt;
    if (!brake && !gas && Math.abs(player.vf) < 0.4) player.vf = 0;
    if (brake && player.vf < -14) player.vf = -14;
    // Steering
    const speedAbs = Math.abs(player.vf);
    const authority = car.steer * Math.min(1, speedAbs / 7) / (1 + speedAbs / 38);
    const yaw = player.steer * authority * 1.45 * (player.vf >= 0 ? 1 : -1) * (hand ? 1.35 : 1);
    player.heading += yaw * dt;
    // Lateral slip: rotating heading while velocity lags creates sliding
    const grip = hand ? car.grip * 0.28 : car.grip;
    // convert lateral component from last frame into new heading frame
    player.vl = player.vl * Math.cos(yaw * dt) - player.vf * Math.sin(yaw * dt) * 0.55;
    player.vl *= Math.exp(-grip * dt);
    player.vl = Math.max(-18, Math.min(18, player.vl));
    if (hand) player.vf *= Math.exp(-0.35 * dt);
    // integrate
    player.pos.x += (f.x * player.vf + rt.x * player.vl) * dt;
    player.pos.z += (f.z * player.vf + rt.z * player.vl) * dt;
    // track relative
    player.idx = nearestIdx(player.pos, player.idx);
    const p = pts[player.idx], r = right[player.idx];
    player.off = (player.pos.x - p.x) * r.x + (player.pos.z - p.z) * r.z;
    // barrier
    if (Math.abs(player.off) > BARRIER) {
      const s = Math.sign(player.off);
      player.pos.x -= r.x * (player.off - s * BARRIER); player.pos.z -= r.z * (player.off - s * BARRIER);
      player.off = s * BARRIER;
      const impact = Math.abs(player.vl) + Math.abs(player.vf) * 0.3;
      if (impact > 3) { hits++; shake = Math.min(1, impact / 15); thump(Math.min(1, impact / 15)); }
      player.vf *= 0.82; player.vl = -player.vl * 0.25 - s * 1.5;
      // nudge heading along road
      const th = Math.atan2(tang[player.idx].x, -tang[player.idx].z);
      let d = th - player.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      player.heading += d * 0.25;
    }
    // height
    const y = p.y + ((player.pos.x - p.x) * tang[player.idx].x + (player.pos.z - p.z) * tang[player.idx].z) * tang[player.idx].y / Math.max(0.2, Math.hypot(tang[player.idx].x, tang[player.idx].z));
    player.pos.y += ((y + 0.02) - player.pos.y) * Math.min(1, dt * 20);
    const inTunnelNow = player.idx > state.tunnel[0] && player.idx < state.tunnel[1];

    // mesh
    const m = player.mesh;
    m.position.copy(player.pos);
    const slip = Math.atan2(player.vl, Math.max(2, Math.abs(player.vf)));
    m.rotation.set(0, -(player.heading) + Math.PI + 0, 0);
    m.rotation.y = -player.heading + 0; // forward is -Z in model
    player.yawVis += ((player.steer * 0.12 * Math.min(1, speedAbs / 20)) - player.yawVis) * Math.min(1, dt * 6);
    m.rotation.z = -player.yawVis; m.rotation.x = Math.atan(-slope) * 0.9;
    m.rotation.order = 'YXZ';
    for (let k = 0; k < 4; k++) m.wheels[k].rotation.x -= player.vf * dt / 0.4 * (k < 2 ? 1 : 1);
    m.wheels[0].rotation.y = m.wheels[1].rotation.y = -player.steer * 0.4;

    // rivals
    let ahead = 0;
    for (const rv of rivals) {
      let idx = 0; // find via cum
      let lo = 0, hi = N - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < rv.s) lo = mid + 1; else hi = mid; } idx = lo;
      const cv = curv[Math.min(N - 1, idx + 20)] * 1.0;
      const want = (live ? CARS[1].top * 0.78 * rv.skill : 0) * (1 - Math.min(0.55, cv * 4.2));
      rv.v += (want - rv.v) * Math.min(1, dt * 1.1);
      rv.s += rv.v * dt;
      const q = pts[idx], rr = right[idx], tt = tang[idx];
      rv.mesh.position.set(q.x + rr.x * rv.lane, q.y + 0.02, q.z + rr.z * rv.lane);
      rv.mesh.rotation.order = 'YXZ';
      rv.mesh.rotation.y = -Math.atan2(tt.x, -tt.z) * 1; rv.mesh.rotation.x = Math.atan(-tt.y) * 0.9;
      rv.mesh.rotation.y = -Math.atan2(tt.x, -tt.z);
      for (const w of rv.mesh.wheels) w.rotation.x -= rv.v * dt / 0.4;
      if (rv.s > cum[player.idx]) ahead++;
    }

    // camera
    const speedK = Math.min(1, speedAbs / 60);
    const camDist = 8.2 + speedK * 2.2, camH = 3.0 + speedK * 0.4;
    const hd = player.heading - slip * 0.6;
    const cx = player.pos.x - Math.sin(hd) * camDist, cz = player.pos.z + Math.cos(hd) * camDist;
    const cy = player.pos.y + camH;
    camera.position.x += (cx - camera.position.x) * Math.min(1, dt * 7);
    camera.position.z += (cz - camera.position.z) * Math.min(1, dt * 7);
    camera.position.y += (cy - camera.position.y) * Math.min(1, dt * 5);
    if (shake > 0.01) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.6; shake *= 0.88; }
    camera.lookAt(player.pos.x + Math.sin(player.heading) * 8, player.pos.y + 1.2, player.pos.z - Math.cos(player.heading) * 8);
    const fovTarget = 64 + speedK * 16; camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();

    ground.position.set(player.pos.x, player.pos.y - 75, player.pos.z);

    // env + HUD
    const frac = Math.max(0, Math.min(1, (cum[player.idx] - cum[20]) / (cum[N - 30] - cum[20])));
    updateEnv(frac, dt);
    $('spd').textContent = Math.round(Math.abs(player.vf) * 3.6);
    $('time').textContent = fmt(time);
    $('bar').style.width = (frac * 100).toFixed(1) + '%';
    const si = stageAt(frac); $('stage').textContent = STAGES[si].name;
    $('km').textContent = (frac * totalLen / 1000).toFixed(1) + ' / ' + (totalLen / 1000).toFixed(1) + ' km';
    $('pos').textContent = state.mode === 'race' ? ('P' + (ahead + 1) + ' of ' + (rivals.length + 1)) : (state.mode === 'trial' ? (bestTime ? 'Best ' + fmt(bestTime) : 'No best yet') : 'Free drive');
    audioUpdate(Math.abs(player.vf) / car.top, gas, inTunnelNow, Math.abs(player.vl));

    // finish
    if (!finished && player.idx >= N - 30) {
      finished = true; $('hud').classList.add('hidden');
      let place = ahead + 1, newBest = false;
      if (state.mode !== 'free') {
        if (!bestTime || time < bestTime) { newBest = true; try { localStorage.setItem('rr_best_' + state.mode + '_' + car.id, String(time)); } catch (e) {} }
      }
      $('rtitle').textContent = state.mode === 'race' ? ['Winner', 'Second place', 'Third place', 'Fourth place', 'Fifth place'][place - 1] : 'Descent complete';
      $('rtime').textContent = fmt(time);
      $('rnote').textContent = (newBest ? 'New best for this car. ' : '') + (hits ? hits + ' barrier hit' + (hits > 1 ? 's' : '') + '.' : 'Clean run, no barrier hits.');
      $('result').classList.remove('hidden');
      state.running = false;
    }
  }
  let shake = 0;

  // ---------- Input ----------
  const keys = {};
  function readKeys() {
    input.gas = (keys.KeyW || keys.ArrowUp || touch.gas) ? 1 : 0;
    input.brake = (keys.KeyS || keys.ArrowDown || touch.brake) ? 1 : 0;
    input.hand = (keys.Space || touch.hand) ? 1 : 0;
    let s = 0; if (keys.KeyA || keys.ArrowLeft) s -= 1; if (keys.KeyD || keys.ArrowRight) s += 1;
    s += touch.steer;
    // gamepad
    const gp = (navigator.getGamepads && navigator.getGamepads()[0]);
    if (gp) {
      if (Math.abs(gp.axes[0]) > 0.12) s += gp.axes[0];
      if (gp.buttons[7] && gp.buttons[7].value > 0.05) input.gas = Math.max(input.gas, gp.buttons[7].value);
      if (gp.buttons[6] && gp.buttons[6].value > 0.05) input.brake = Math.max(input.brake, gp.buttons[6].value);
      if (gp.buttons[0] && gp.buttons[0].pressed) input.hand = 1;
    }
    input.steer = Math.max(-1, Math.min(1, s));
  }
  const touch = { gas: false, brake: false, hand: false, steer: 0 };
  window.addEventListener('keydown', (e) => { keys[e.code] = true; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.code === 'Escape' && state.running) toMenu(); });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  function bindHold(id, fn) {
    const el = $(id);
    const on = (e) => { e.preventDefault(); fn(true); el.classList.add('down'); };
    const off = (e) => { e.preventDefault(); fn(false); el.classList.remove('down'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindHold('bGas', (v) => touch.gas = v); bindHold('bBrake', (v) => touch.brake = v); bindHold('bHand', (v) => touch.hand = v);
  // Steering wheel strip: drag position -> steer
  (function () {
    const el = $('steer'), knob = $('knob'); let active = null;
    const set = (e) => { const r = el.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 2 - 1; const v = Math.max(-1, Math.min(1, x * 1.15)); touch.steer = Math.abs(v) < 0.06 ? 0 : v; knob.style.transform = 'translateX(' + (v * (r.width / 2 - 28)) + 'px)'; };
    el.addEventListener('pointerdown', (e) => { active = e.pointerId; el.setPointerCapture(active); set(e); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === active) set(e); });
    const end = (e) => { if (e.pointerId === active) { active = null; touch.steer = 0; knob.style.transform = 'translateX(0)'; } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  })();

  // ---------- Audio ----------
  let ac, eng, engGain, noise, noiseGain, master;
  function audioStart() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = state.muted ? 0 : 0.5; master.connect(ac.destination);
      eng = ac.createOscillator(); eng.type = 'sawtooth'; engGain = ac.createGain(); engGain.gain.value = 0.0;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; eng.connect(lp); lp.connect(engGain); engGain.connect(master); eng.start();
      const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noise = ac.createBufferSource(); noise.buffer = buf; noise.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; noiseGain = ac.createGain(); noiseGain.gain.value = 0;
      noise.connect(bp); bp.connect(noiseGain); noiseGain.connect(master); noise.start();
    } catch (e) { ac = null; }
  }
  function audioUpdate(sp, gas, tunnel, slide) {
    if (!ac) return;
    const gear = Math.min(5, Math.floor(sp * 6)), within = (sp * 6) - gear;
    eng.frequency.setTargetAtTime(48 + (within * 0.9 + 0.1) * 120 + gear * 8, ac.currentTime, 0.05);
    engGain.gain.setTargetAtTime(0.08 + (gas ? 0.1 : 0.03) + sp * 0.04, ac.currentTime, 0.08);
    noiseGain.gain.setTargetAtTime(Math.min(0.2, sp * 0.06 + Math.min(1, slide / 6) * 0.14), ac.currentTime, 0.1);
  }
  function thump(k) {
    if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 90; g.gain.value = 0.25 * k;
    o.connect(g); g.connect(master); o.start(); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.25); o.stop(ac.currentTime + 0.3);
  }

  // ---------- Menu wiring ----------
  function toMenu() { state.running = false; $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); $('result').classList.add('hidden'); if (engGain) engGain.gain.value = 0; if (noiseGain) noiseGain.gain.value = 0; }
  function pick(groupSel, attr, cb) {
    document.querySelectorAll(groupSel + ' button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll(groupSel + ' button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); cb(b.dataset[attr]);
    }));
  }
  pick('#modes', 'v', (v) => state.mode = v);
  pick('#cars', 'v', (v) => { state.carIdx = +v; renderStats(); });
  function renderStats() {
    const c = CARS[state.carIdx];
    $('stats').innerHTML = ['Pull', 'Top speed', 'Grip'].map((n, k) => {
      const v = [c.accel / 18, c.top / 70, c.grip / 6.4][k];
      return '<div class="row"><span>' + n + '</span><i><b style="width:' + Math.round(v * 100) + '%"></b></i></div>';
    }).join('');
  }
  renderStats();
  $('go').addEventListener('click', startRun);
  $('again').addEventListener('click', startRun);
  $('home').addEventListener('click', toMenu);
  $('pause').addEventListener('click', toMenu);
  $('mute').addEventListener('click', () => { state.muted = !state.muted; $('mute').textContent = state.muted ? 'Sound off' : 'Sound on'; if (master) master.gain.value = state.muted ? 0 : 0.5; });

  // ---------- Main loop ----------
  buildTrack();
  if (location.search.indexOf('debug') >= 0) window.__rr = { player, pts, get N() { return N; } };
  // Menu backdrop: park camera above start
  function menuCam(t) {
    const p = pts[60], tt = tang[60];
    camera.position.set(p.x + Math.cos(t * 0.15) * 18, p.y + 9, p.z + Math.sin(t * 0.15) * 18);
    camera.lookAt(p.x, p.y + 1, p.z);
    ground.position.set(p.x, p.y - 75, p.z);
    updateEnv(0, 0);
  }
  let last = performance.now(), acc = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    readKeys();
    if (state.running) step(dt); else menuCam(now / 1000);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => { if (document.hidden && state.running) toMenu(); });
})();
