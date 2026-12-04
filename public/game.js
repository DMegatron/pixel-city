(() => {
  'use strict';

  const { M4, createRenderer, createText } = window.PixelEngine;
  const A = window.PixelArt;
  const Sim = window.PixelSim;
  const W = window.PixelWorld.generate();
  const { clamp, lerp, wrapAngle } = Sim;
  const $ = (id) => document.getElementById(id);
  const R = Math.random;
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  const STEP = 1 / 60;
  const TARGET_LOW_W = 440;
  const RES_W = { classic: 0, sharp: 640, ultra: 960 };
  let resMode = 'sharp';
  try { const r = localStorage.getItem('pixelcity_res'); if (r && r in RES_W) resMode = r; } catch {}
  const MODEL_Q = { classic: 1, detailed: 2, realistic: 3 };
  let modelMode = 'classic';
  try { const m = localStorage.getItem('pixelcity_model'); if (m && m in MODEL_Q) modelMode = m; } catch {}
  let genderMode = 'male';
  try { const gm = localStorage.getItem('pixelcity_gender'); if (gm === 'male' || gm === 'female') genderMode = gm; } catch {}
  let GW = 440, GH = 248;
  const N_TRAFFIC = 26, N_PARKED = 12, N_PEDS = 40;
  const COPS_FOR = [0, 1, 2, 3, 4, 6];

  const glc = $('gl'), hud = $('hud'), hctx = hud.getContext('2d');
  const rd = createRenderer(glc);
  if (!rd) { $('error').style.display = 'flex'; $('error').textContent = 'WebGL is turned off in this browser, so the game cannot draw.'; return; }
  const text = createText(hctx);

  let chunks = A.buildWorldChunks(W).map((c) => { const mesh = rd.upload(c.b); c.b = null; return { ...c, mesh }; });
  const vehMesh = {};
  const vehHalves = {};
  function splitHalves(d, spec) {
    const halves = [[], []];
    const V = (i) => d.slice(i, i + 10);
    for (let i = 0; i < d.length; i += 30) {
      const tri = [V(i), V(i + 10), V(i + 20)];
      for (let side = 0; side < 2; side++) {
        const sgn = side === 0 ? 1 : -1, poly = [];
        for (let k = 0; k < 3; k++) {
          const a = tri[k], b = tri[(k + 1) % 3], da = sgn * a[2], db = sgn * b[2];
          if (da >= 0) poly.push(a);
          if ((da >= 0) !== (db >= 0)) { const t = da / (da - db), v = a.slice(); for (let c = 0; c < 3; c++) v[c] = a[c] + (b[c] - a[c]) * t; poly.push(v); }
        }
        for (let k = 1; k + 1 < poly.length; k++) halves[side].push(...poly[0], ...poly[k], ...poly[k + 1]);
      }
    }
    const w = spec.wid / 2 * 0.92, y0 = 0.3, y1 = spec.hgt * 0.88;
    for (let side = 0; side < 2; side++) {
      const nz = side === 0 ? -1 : 1, z = nz * 0.01, col = [0.12, 0.1, 0.1, 0];
      const P = (x, y) => [x, y, z, 0, 0, nz, ...col];
      halves[side].push(...P(-w, y0), ...P(w, y0), ...P(w, y1), ...P(-w, y0), ...P(w, y1), ...P(-w, y1));
    }
    return halves;
  }
  for (const [type, spec] of Object.entries(Sim.SPECS)) {
    const vb = spec.air ? A.buildAircraft(type) : type === 'bike' ? A.buildBike(false) : spec.tank ? A.buildTank(spec) : A.buildCar(spec, type);
    vehMesh[type] = rd.upload(vb);
    vehHalves[type] = splitHalves(vb.d, spec).map((d) => rd.upload({ d }));
  }
  const cutCap = (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 0.44, 0.06, 0.27, [0.55, 0.04, 0.04]); b.cbox(0, 0.01, 0, 0.3, 0.06, 0.16, [0.75, 0.12, 0.1]); return rd.upload(b); })();
  const ragCap = (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 0.2, 0.05, 0.19, [0.45, 0.03, 0.04]); b.cbox(0.04, 0.03, -0.03, 0.09, 0.07, 0.08, [0.62, 0.06, 0.06]); b.cbox(-0.05, 0.025, 0.05, 0.07, 0.05, 0.06, [0.5, 0.04, 0.05]); b.cbox(0.01, 0.08, 0.01, 0.05, 0.16, 0.05, [0.88, 0.84, 0.76]); b.cbox(-0.02, 0.05, -0.04, 0.04, 0.08, 0.035, [0.8, 0.76, 0.68]); return rd.upload(b); })();
  const holeMesh = (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 1.6, 1.6, 0.05, [0.5, 0.03, 0.04]); b.cbox(0.12, -0.18, 0.02, 1.1, 1.2, 0.05, [0.32, 0.02, 0.03]); b.cbox(0, 0, 0.04, 0.85, 0.85, 0.05, [0.07, 0.01, 0.01]); return rd.upload(b); })();
  const goreMesh = [
    (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 1, 0.75, 0.85, [0.55, 0.05, 0.05]); b.cbox(0.1, 0.4, 0, 0.85, 0.12, 0.8, [1, 1, 1, 2]); b.cbox(-0.25, -0.1, 0.3, 0.4, 0.4, 0.4, [0.7, 0.1, 0.08]); return rd.upload(b); })(),
    (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 0.9, 0.8, 0.9, [0.5, 0.04, 0.05]); b.cbox(0, 0.42, 0, 0.9, 0.1, 0.9, [1, 1, 1, 4]); b.cbox(0.2, -0.1, -0.3, 0.35, 0.5, 0.35, [0.85, 0.8, 0.72]); return rd.upload(b); })(),
    (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 0.32, 1.5, 0.32, [0.88, 0.84, 0.76]); b.cbox(0, 0.75, 0, 0.45, 0.25, 0.45, [0.86, 0.82, 0.74]); b.cbox(0, -0.7, 0, 0.42, 0.25, 0.42, [0.6, 0.06, 0.06]); return rd.upload(b); })(),
    (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 1, 0.3, 0.8, [0.85, 0.8, 0.72]); b.cbox(0, 0.16, 0, 0.95, 0.1, 0.75, [1, 1, 1, 4]); b.cbox(0.1, -0.15, 0.1, 0.6, 0.12, 0.5, [0.6, 0.06, 0.06]); return rd.upload(b); })(),
    (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 0.9, 0.55, 0.8, [0.82, 0.55, 0.55]); b.cbox(0.15, 0.2, 0.1, 0.5, 0.3, 0.45, [0.9, 0.65, 0.65]); return rd.upload(b); })(),
  ];
  const stumpCap = (() => { const b = new window.PixelEngine.Builder(); b.cbox(0, 0, 0, 0.17, 0.05, 0.17, [0.55, 0.04, 0.04]); b.cbox(0, 0.012, 0, 0.09, 0.05, 0.09, [0.85, 0.8, 0.72]); return rd.upload(b); })();
  const chuteMesh = rd.upload(A.buildParachute());
  const turretMesh = rd.upload(A.buildTankTurret());
  const TURRET_AT = [0, 1.55, -0.4];
  const TANK_COLOR = [0.33, 0.38, 0.22];
  const beamMesh = {};
  for (const [type, spec] of Object.entries(Sim.SPECS)) if (!spec.air) beamMesh[type] = rd.upload(A.buildHeadlightBeams(spec, type));
  const bikeRider = rd.upload(A.buildBike(true));
  const shadowMesh = {};
  for (const [type, spec] of Object.entries(Sim.SPECS)) {
    const b = new window.PixelEngine.Builder();
    b.flat(-spec.wid / 2 - 0.1, -spec.len / 2 - 0.1, spec.wid / 2 + 0.1, spec.len / 2 + 0.1, 0.05, [0.06, 0.07, 0.08]);
    if (spec.air) b.flat(-spec.span / 2, -spec.len * 0.12, spec.span / 2, spec.len * 0.12, 0.06, [0.06, 0.07, 0.08]);
    shadowMesh[type] = rd.upload(b);
  }
  const hp = A.buildHumanParts();
  const human = { torso: rd.upload(hp.torso), heads: hp.heads.map((row) => row.map((b) => rd.upload(b))), upperArm: rd.upload(hp.upperArm), foreArm: rd.upload(hp.foreArm), thigh: rd.upload(hp.thigh), shin: rd.upload(hp.shin) };
  const mk = A.buildMarkers();
  const marker = { col: rd.upload(mk.col), ring: rd.upload(mk.ring), pkg: rd.upload(mk.pkg) };
  const fxBuf = rd.gl.createBuffer();
  const wMesh = Object.fromEntries(Object.entries(A.buildWeapons()).map(([k, b]) => [k, rd.upload(b)]));

  const CAR_COLORS = [[0.85, 0.15, 0.15], [0.15, 0.35, 0.8], [0.93, 0.93, 0.95], [0.1, 0.1, 0.12], [0.2, 0.6, 0.3], [0.95, 0.75, 0.1], [0.6, 0.6, 0.65], [0.5, 0.2, 0.6], [0.95, 0.45, 0.1], [0.4, 0.75, 0.9]];
  const SHIRTS = [[0.85, 0.2, 0.2], [0.2, 0.45, 0.85], [0.95, 0.95, 0.95], [0.2, 0.65, 0.35], [0.95, 0.75, 0.2], [0.55, 0.3, 0.7], [0.15, 0.15, 0.18], [0.95, 0.5, 0.65]];
  const PANTS = [[0.15, 0.2, 0.4], [0.2, 0.2, 0.22], [0.45, 0.35, 0.25], [0.3, 0.3, 0.33], [0.6, 0.55, 0.45]];
  const SKINS = [[0.96, 0.8, 0.66], [0.85, 0.65, 0.48], [0.65, 0.45, 0.3], [0.45, 0.3, 0.2], [0.98, 0.86, 0.74]];
  const PLAYER_LOOK = { shirt: [0.96, 0.52, 0.12], pants: [0.12, 0.16, 0.32], skin: [0.85, 0.65, 0.48], style: 0, hair: 1 };
  const COP_LOOK = { shirt: [0.12, 0.18, 0.42], pants: [0.08, 0.1, 0.2], skin: [0.85, 0.65, 0.48], style: 4, hair: 0 };
  const SOLDIER_LOOK = { shirt: [0.3, 0.36, 0.22], pants: [0.24, 0.28, 0.18], skin: [0.85, 0.65, 0.48], style: 5, hair: 0 };
  const AIR_COLORS = { prop: [[0.95, 0.85, 0.2], [0.9, 0.3, 0.25], [0.25, 0.55, 0.9], [0.95, 0.95, 0.97]], airliner: [[0.12, 0.35, 0.75], [0.8, 0.15, 0.2]], jet: [[0.45, 0.5, 0.54], [0.38, 0.42, 0.36]] };
  const WEAPONS = [
    { id: 'fists', name: 'FISTS', melee: true, dmg: 15, range: 1.7, rate: 0.35 },
    { id: 'bat', name: 'BAT', melee: true, dmg: 38, range: 2.1, rate: 0.55 },
    { id: 'knife', name: 'KNIFE', melee: true, dmg: 55, range: 1.8, rate: 0.42 },
    { id: 'pistol', name: 'PISTOL', dmg: 26, range: 70, rate: 0.26, spread: 0.018, clip: 12, maxAmmo: 240, reload: 1.1 },
    { id: 'smg', name: 'SMG', dmg: 13, range: 55, rate: 0.075, spread: 0.05, clip: 30, maxAmmo: 600, reload: 1.3, auto: true },
    { id: 'shotgun', name: 'SHOTGUN', dmg: 15, pellets: 8, range: 30, rate: 0.85, spread: 0.11, clip: 6, maxAmmo: 90, reload: 1.6 },
    { id: 'rifle', name: 'RIFLE', dmg: 30, range: 130, rate: 0.11, spread: 0.014, clip: 30, maxAmmo: 360, reload: 1.5, auto: true },
    { id: 'rocket', name: 'ROCKET', dmg: 0, range: 220, rate: 1.1, spread: 0.004, clip: 1, maxAmmo: 20, reload: 1.4, projectile: true },
    { id: 'sniper', name: 'SNIPER', dmg: 160, range: 420, rate: 1.25, spread: 0.0012, hipSpread: 0.045, clip: 5, maxAmmo: 60, reload: 2.2, scope: true },
  ];
  const WBY = Object.fromEntries(WEAPONS.map((w, i) => [w.id, { ...w, slot: i + 1 }]));
  const LONG_GUNS = new Set(['smg', 'shotgun', 'rifle', 'rocket', 'sniper']);
  const scoped = () => !player.vehicle && player.aiming && !player.human.swim && player.human.state !== 'down' && !!(WBY[player.cur] || {}).scope;
  const randomLook = () => ({ shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SKINS), style: pick([0, 0, 1, 1, 2, 3]), hair: pick([0, 0, 1, 1, 2, 3, 4]) });

  let save = { money: 500, packages: [], stunts: [], jobs: 0, raceBest: null, raceWins: 0, weapons: {} };
  try {
    const raw = JSON.parse(localStorage.getItem('pixelcity') || '{}');
    if (raw && typeof raw === 'object') {
      if (Number.isFinite(+raw.money)) save.money = Math.max(0, Math.round(+raw.money));
      if (Array.isArray(raw.packages)) save.packages = raw.packages.filter(Number.isInteger);
      if (Array.isArray(raw.stunts)) save.stunts = raw.stunts.filter(Number.isInteger);
      if (Number.isFinite(+raw.jobs)) save.jobs = +raw.jobs;
      if (Number.isFinite(+raw.raceBest)) save.raceBest = +raw.raceBest;
      if (Number.isFinite(+raw.raceWins)) save.raceWins = +raw.raceWins;
      if (raw.weapons && typeof raw.weapons === 'object') {
        for (const [id, st] of Object.entries(raw.weapons)) {
          if (!Object.hasOwn(WBY, id)) continue;
          const w = WBY[id];
          if (!w || !st || typeof st !== 'object') continue;
          save.weapons[id] = { clip: clamp(Math.floor(+st.clip) || 0, 0, w.clip || 0), ammo: clamp(Math.floor(+st.ammo) || 0, 0, w.maxAmmo || 0) };
        }
      }
    }
  } catch {}
  const writeSave = () => { try { localStorage.setItem('pixelcity', JSON.stringify(save)); } catch {} };
  const pkgSet = new Set(save.packages), stuntSet = new Set(save.stunts);

  const P = W.places;
  const player = {
    human: Sim.makeHuman(P.spawn.x, P.spawn.z, Math.PI / 2, PLAYER_LOOK),
    vehicle: null, lastCar: null, hp: 100, hurtAt: -99, wanted: 0, evade: 0, lastCrime: -99, seen: false, punch: 0, bust: 0,
    weapons: { fists: { clip: 0, ammo: 0 }, ...save.weapons }, cur: 'fists', attack: null, kick: null, fireCd: 0, reload: 0, aiming: false, target: null,
    cheats: { ammo: false, health: false, nobust: false, god: false, nolaw: false }, lights: 'auto',
    hero: { on: false, fly: false, fast: false, laser: false, laserNet: new Map(), laserNetT: 0, laserFxT: 0, zapT: 0 },
  };
  let vehicles = [];
  let peds = [];
  let fx = [];
  let rockets = [];
  let bullets = [];
  let looseChutes = [];
  const net = { ws: null, id: 0, ready: false, everReady: false, started: false, sendT: 0, remotes: new Map(), chat: [], name: '', lastHitBy: 0, lastHitAt: -99, lastUpd: 0 };
  const NET_SHIRTS = [[0.96, 0.52, 0.12], [0.2, 0.6, 0.95], [0.3, 0.85, 0.35], [0.9, 0.2, 0.3], [0.95, 0.85, 0.2], [0.7, 0.35, 0.9], [0.95, 0.95, 0.95], [0.2, 0.85, 0.8]];
  const liveRemote = (r) => r.snaps.length && performance.now() - r.snaps[r.snaps.length - 1].t < 3000;
  const remoteHumans = () => { const out = []; for (const r of net.remotes.values()) if (r.human && !r.veh && liveRemote(r)) out.push(r.human); return out; };
  const remoteVehicles = () => { const out = []; for (const r of net.remotes.values()) if (r.veh && liveRemote(r)) out.push(r.veh); return out; };
  const r2 = (a) => a && a.map((v) => Math.round(v * 100) / 100);
  function netSend(m) { if (net.ready && net.ws && net.ws.readyState === 1) { try { net.ws.send(JSON.stringify(m)); } catch {} } }
  function netHit(id, kind, dmg, vx = 0, vz = 0, power = 0, what = '') { netSend({ t: 'hit', to: id, kind, dmg: Math.round(dmg), vx: Math.round(vx * 10) / 10, vz: Math.round(vz * 10) / 10, power: Math.round(power * 10) / 10, what, sman: !!player.hero.on }); }
  function netFx(kind, a, b, w) { netSend({ t: 'fx', kind, a: r2(a), b: r2(b), w }); }
  let fireHeld = false;
  let typed = '';
  let weaponShow = 0;
  let cheatOpen = false;
  let spawnOn = true;
  let mission = null;
  let waypoint = null;
  let gps = null;
  let seq = null;
  const DAY_SECONDS = 1800;
  let clock = 9;
  let simTime = 0;
  let paused = true;
  let mapOpen = false;
  let msgs = [];
  let lastZone = '';
  let zoneShow = { text: '', until: 0 };
  let money = save.money;

  const cam = { yaw: 0, pitch: 0.32, dist: 6.5, far: false, dragAt: -99, x: 0, y: 0, z: 0, init: false };

  const edgeGrid = new Map();
  for (const e of W.edges) {
    const k = Math.floor((e.ax + e.bx) / 400) * 100 + Math.floor((e.az + e.bz) / 400);
    if (!edgeGrid.has(k)) edgeGrid.set(k, []);
    edgeGrid.get(k).push(e);
  }
  function edgesNear(x, z, r) {
    const out = [];
    for (let gx = Math.floor((x - r) / 200); gx <= Math.floor((x + r) / 200); gx++) for (let gz = Math.floor((z - r) / 200); gz <= Math.floor((z + r) / 200); gz++) {
      const l = edgeGrid.get(gx * 100 + gz);
      if (l) out.push(...l);
    }
    return out;
  }

  const ppos = () => (player.vehicle ? player.vehicle : player.human);

  function say(text, col = '#fff', secs = 2.5, size = 2, y = 0.3) {
    msgs = msgs.filter((m) => m.y !== y);
    msgs.push({ text, col, until: uiTime + secs, size, y });
  }

  function addVehicle(type, x, z, h, role, driver) {
    const color = type === 'taxi' ? [0.98, 0.82, 0.1] : type === 'police' ? [0.08, 0.1, 0.2] : type === 'tank' ? TANK_COLOR : pick(CAR_COLORS);
    const v = Sim.makeVehicle(type, x, z, h, color);
    v.y = W.groundAt(x, z);
    v.role = role; v.driver = driver; v.siren = false; v.officerOut = false;
    vehicles.push(v);
    return v;
  }
  function laneSpot(e, fwd, t, off) {
    const from = fwd ? e.a : e.b, to = fwd ? e.b : e.a;
    const d = Sim.edgeDir(W, from, to);
    return { from, to, x: d.A.x + d.dx * t + d.rx * off, z: d.A.z + d.dz * t + d.rz * off, h: Math.atan2(d.dx, d.dz) };
  }
  const freeSpot = (x, z, r) => !vehicles.some((v) => Math.abs(v.x - x) < r && Math.abs(v.z - z) < r) && !W.blocked(x, z, 1.2);

  function trafficType(x, z) {
    const d = W.district(x, z);
    const r = R();
    if (d === 'docks' || d === 'industrial') return r < 0.45 ? 'van' : r < 0.7 ? 'sedan' : r < 0.9 ? 'compact' : 'bike';
    if (d === 'downtown' || d === 'midtown') return r < 0.25 ? 'taxi' : r < 0.5 ? 'sedan' : r < 0.7 ? 'compact' : r < 0.8 ? 'sports' : r < 0.9 ? 'bike' : 'van';
    return r < 0.35 ? 'compact' : r < 0.65 ? 'sedan' : r < 0.75 ? 'sports' : r < 0.88 ? 'van' : 'bike';
  }

  function spawnTraffic(px, pz, minD, maxD) {
    const near = edgesNear(px, pz, maxD);
    for (let k = 0; k < 10; k++) {
      const e = pick(near);
      if (!e) return;
      const s = laneSpot(e, R() < 0.5, 15 + R() * 70, e.rw * 0.5);
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d < minD || d > maxD || !freeSpot(s.x, s.z, 12)) continue;
      const v = addVehicle(trafficType(s.x, s.z), s.x, s.z, s.h, 'traffic', 'npc');
      v.ai = { kind: 'traffic', from: s.from, to: s.to, next: null, cruise: 10 + R() * 5 };
      const sp = v.ai.cruise * 0.8;
      v.vx = Math.sin(s.h) * sp; v.vz = Math.cos(s.h) * sp;
      return v;
    }
  }
  function spawnParked(px, pz) {
    if (R() < 0.4) {
      const spots = W.parking.filter((p) => { const d = Math.hypot(p.x - px, p.z - pz); return d > 70 && d < 220; });
      const s = pick(spots);
      if (s && freeSpot(s.x, s.z, 5)) return addVehicle(trafficType(s.x, s.z), s.x, s.z, s.h, 'parked', null);
    }
    const near = edgesNear(px, pz, 220).filter((e) => !e.hwy && !e.bridge);
    for (let k = 0; k < 8; k++) {
      const e = pick(near);
      if (!e) return;
      const s = laneSpot(e, R() < 0.5, 22 + R() * 56, e.rw - 1.05);
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d < 70 || d > 220 || !freeSpot(s.x, s.z, 6)) continue;
      return addVehicle(trafficType(s.x, s.z), s.x, s.z, s.h, 'parked', null);
    }
  }
  function spawnPed(px, pz, minD, maxD) {
    const near = edgesNear(px, pz, maxD).filter((e) => !e.hwy && !e.bridge && !e.north);
    for (let k = 0; k < 8; k++) {
      const e = pick(near);
      if (!e) return;
      const s = laneSpot(e, R() < 0.5, 12 + R() * 76, e.rw + 2);
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d < minD || d > maxD || W.blocked(s.x, s.z, 0.5) || W.isWater(s.x, s.z)) continue;
      const p = Sim.makeHuman(s.x, s.z, s.h, randomLook());
      p.role = 'ped';
      p.ai = { from: s.from, to: s.to, speed: 1.1 + R() * 0.6, panic: 0 };
      p.temper = rollTemper(s.x, s.z);
      p.weapon = p.temper === 'gun' ? 'pistol' : p.temper === 'knife' || p.temper === 'bat' ? p.temper : null;
      p.anim = R() * 10;
      peds.push(p);
      return p;
    }
  }

  function crime(min = 1, why = '') {
    if (player.cheats.nolaw) return;
    if (simTime - player.lastCrime < 1.2 && player.wanted >= min) return;
    const before = player.wanted;
    player.wanted = Math.min(5, Math.max(player.wanted + 1, min));
    player.lastCrime = simTime;
    player.evade = 0;
    if (player.wanted > before) sfx('alarm');
    if (why) say(why, '#ff5a5a', 1.6, 1, 0.62);
  }

  function nearestCopDist() {
    let best = Infinity, who = null;
    const p = ppos();
    for (const v of vehicles) if (v.driver === 'cop' && !v.dead) { const d = dist2(v, p); if (d < best) { best = d; who = v; } }
    for (const o of peds) if (o.role === 'officer' && o.state !== 'down') { const d = dist2(o, p); if (d < best) { best = d; who = o; } }
    return { d: best, who };
  }

  function spawnCop(px, pz) {
    const near = edgesNear(px, pz, 260);
    for (let k = 0; k < 12; k++) {
      const e = pick(near);
      if (!e) return;
      const s = laneSpot(e, R() < 0.5, 20 + R() * 60, e.rw * 0.5);
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d < 120 || d > 250 || !freeSpot(s.x, s.z, 10)) continue;
      const v = addVehicle('police', s.x, s.z, s.h, 'police', 'cop');
      v.ai = { kind: 'police' };
      v.siren = true;
      return v;
    }
  }

  let tankSpawnAt = 0, tankSlot = 0;
  function spawnTank(px, pz) {
    if (simTime < tankSpawnAt) return;
    const near = edgesNear(px, pz, 320);
    for (let k = 0; k < 16; k++) {
      const e = pick(near);
      if (!e) return;
      const s = laneSpot(e, R() < 0.5, 20 + R() * 60, 0);
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d < 120 || d > 240 || !freeSpot(s.x, s.z, 14) || W.blocked(s.x, s.z, 3)) continue;
      const v = addVehicle('tank', s.x, s.z, s.h, 'army', 'army');
      v.ai = { kind: 'army' }; v.tur = 0; v.gunAt = simTime + 4 + R() * 2; v.slot = tankSlot++;
      tankSpawnAt = simTime + 7;
      if (!vehicles.some((o) => o !== v && o.driver === 'army' && !o.dead)) say('THE ARMY IS DEPLOYING TANKS!', '#ff5a5a', 3, 1, 0.55);
      return v;
    }
  }
  const SHELL_SP = 120;
  function tankMuzzle(v) {
    const yaw = v.h + (v.tur || 0), fx = Math.sin(yaw), fz = Math.cos(yaw);
    const px = v.x + Math.sin(v.h) * TURRET_AT[2], pz = v.z + Math.cos(v.h) * TURRET_AT[2];
    return { x: px + fx * 5.4, y: v.y + TURRET_AT[1] + 0.48, z: pz + fz * 5.4, fx, fz };
  }
  function tankElev() { return clamp(-(cam.pitch - 0.32) * 1.2, -0.12, 0.3); }
  function tankFire(v, byPlayer, ty) {
    const m = tankMuzzle(v);
    const hd = byPlayer ? Math.cos(tankElev()) : 1, el = byPlayer ? Math.sin(tankElev()) : ty;
    rockets.push({ x: m.x, y: m.y, z: m.z, vx: m.fx * hd * SHELL_SP, vy: el * SHELL_SP, vz: m.fz * hd * SHELL_SP, life: 4, byPlayer, src: v, armed: true, shell: true });
    if (byPlayer) netFx('rocket', [m.x, m.y, m.z], [m.fx * hd * SHELL_SP, el * SHELL_SP, m.fz * hd * SHELL_SP]);
    for (let k = 0; k < 14; k++) fx.push({ x: m.x + m.fx * 0.5, y: m.y, z: m.z + m.fz * 0.5, vx: m.fx * (3 + R() * 6) + (R() - 0.5) * 3, vy: R() * 2, vz: m.fz * (3 + R() * 6) + (R() - 0.5) * 3, life: 0.5 + R() * 0.6, max: 1.1, col: R() < 0.4 ? [1, 0.75, 0.3, 1] : [0.5, 0.5, 0.5], size: 0.5 + R() * 0.6, grav: 0 });
    v.vx -= m.fx * 0.9; v.vz -= m.fz * 0.9;
    const d = Math.hypot(v.x - ppos().x, v.z - ppos().z);
    sfx('cannon', Math.max(0.2, 1 - d / 300));
    if (d < 60) cam.shake = Math.max(cam.shake || 0, byPlayer ? 0.35 : 0.5 * (1 - d / 60));
    if (byPlayer) { alertPeds(v.x, v.z, 120); if (copWitness(v.x, v.z, 120)) crime(1, 'TANK FIRE'); }
  }
  function tankAI(v, dt) {
    const T = ppos();
    if (player.wanted < 4 || seq) return { hand: true };
    const dx = T.x - v.x, dz = T.z - v.z, d = Math.hypot(dx, dz) || 1;
    const input = Sim.policeInput(v, W, { x: T.x, z: T.z, vx: T.vx, vz: T.vz, onFoot: true, stopAt: 34 + (v.slot % 3) * 10 }, dt);
    input.topSpeed = 1;
    const ts = Math.max(timeScale(), 0.05), fl = d / SHELL_SP;
    const tx = T.x + ((T.vx || 0) / ts) * fl, tz = T.z + ((T.vz || 0) / ts) * fl;
    const want = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.h), err = wrapAngle(want - (v.tur || 0));
    v.tur = wrapAngle((v.tur || 0) + clamp(err, -0.9 * dt, 0.9 * dt));
    v.losT = (v.losT || 0) - dt;
    if (v.losT <= 0) { v.losT = 0.3; v.los = d < 260 && W.lineOfSight(v.x, v.z, T.x, T.z, 2.2); }
    if (Math.abs(err) < 0.05 && v.los && simTime >= v.gunAt && !player.cheats.nolaw) {
      v.gunAt = simTime + 3.5 + R() * 2.5;
      const m = tankMuzzle(v), hz = Math.hypot(tx - m.x, tz - m.z) || 1;
      tankFire(v, false, clamp(((T.y || 0) + 1 - m.y) / hz, -0.25, 0.25));
    }
    return input;
  }
  let tankSpot = null;
  function manageParkedTank(px, pz) {
    if (!tankSpot) {
      const B = W.BASE;
      for (let r = 0; r < 400 && !tankSpot; r += 6) for (let a = 0; a < 6.28; a += 0.4) {
        const x = (B.x0 + B.x1) / 2 + Math.cos(a) * r, z = (B.z0 + B.z1) / 2 + Math.sin(a) * r;
        if (x < B.x0 + 15 || x > B.x1 - 15 || z < B.z0 + 15 || z > B.z1 - 15 || W.isWater(x, z) || W.blocked(x, z, 6)) continue;
        tankSpot = { x, z, h: 0, v: null }; break;
      }
      if (!tankSpot) return;
    }
    const s = tankSpot, v = s.v;
    if (v && (v === player.vehicle || v === player.lastCar)) return;
    if (v && vehicles.includes(v) && !v.dead && v.sinking === 0) return;
    if (Math.hypot(s.x - px, s.z - pz) < 200) return;
    if (v) vehicles = vehicles.filter((o) => o !== v);
    s.v = addVehicle('tank', s.x, s.z, s.h, 'fort', null);
    s.v.tur = 0; s.v.home = s;
  }

  function spawnAircraft(spot) {
    const v = addVehicle(spot.type, spot.x, spot.z, spot.h, 'aircraft', null);
    v.color = pick(AIR_COLORS[spot.type]);
    v.home = spot;
    v.missiles = v.spec.armed ? 8 : 0;
    spot.v = v;
    return v;
  }
  function manageAircraft(px, pz) {
    for (const spot of P.aircraft) {
      const v = spot.v;
      const homeD = Math.hypot(spot.x - px, spot.z - pz);
      if (v && v === player.vehicle) continue;
      if (v && vehicles.includes(v) && !v.dead && v.sinking === 0) {
        const away = Math.hypot(v.x - spot.x, v.z - spot.z);
        if (away > 60 && v.grounded && !v.driver && Math.hypot(v.x - px, v.z - pz) > 500 && homeD > 350) {
          Object.assign(v, { x: spot.x, z: spot.z, h: spot.h, y: W.groundAt(spot.x, spot.z), vx: 0, vz: 0, vy: 0, spd: 0, thr: 0, fp: 0, roll: 0, pitch: 0, health: v.spec.hp, burning: 0, missiles: v.spec.armed ? 8 : 0 });
          snap(v);
        }
        continue;
      }
      if (v && vehicles.includes(v) && Math.hypot(v.x - px, v.z - pz) < 250) continue;
      if (homeD < 160) continue;
      if (v) vehicles = vehicles.filter((o) => o !== v);
      spawnAircraft(spot);
    }
  }
  function planeInput() {
    const v = player.vehicle;
    return {
      up: !!keys.KeyW, down: !!keys.KeyS, hand: !!keys.KeyS && v.thr === 0,
      steer: ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0),
      pitch: ((keys.Space || keys.ArrowUp) ? 1 : 0) - ((keys.ShiftLeft || keys.ShiftRight || keys.ArrowDown) ? 1 : 0),
    };
  }
  function bailOut() {
    const v = player.vehicle;
    const h = player.human;
    const lx = Math.cos(v.h), lz = -Math.sin(v.h);
    h.x = clamp(v.x + lx * (v.spec.span / 2 + 2), 2, W.SIZE + 300); h.z = clamp(v.z + lz * (v.spec.span / 2 + 2), 2, W.ZMAX - 2); h.y = v.y - 1;
    h.vx = v.vx * 0.25; h.vz = v.vz * 0.25; h.vy = 2;
    h.state = 'walk'; h.grounded = false; h.swim = false; h.chute = true; h.h = v.h;
    v.driver = null;
    v.thr = 0;
    player.vehicle = null;
    snap(h);
    cam.init = false;
    say('BAILED OUT', '#ffd23f', 2, 1, 0.62);
  }
  function cutAway() {
    const h = player.human;
    if (!h.chute) return;
    h.chute = false;
    looseChutes.push({ x: h.x, y: h.y, z: h.z, h: h.h, vx: h.vx * 0.6 + (R() - 0.5) * 2, vz: h.vz * 0.6 + (R() - 0.5) * 2, t: 0, spin: (R() - 0.5) * 0.8 });
    say('PARACHUTE CUT AWAY  -  F TO OPEN A NEW ONE', '#ffd23f', 2.2, 1, 0.62);
    sfx('swish');
  }
  function canDeploy() {
    const h = player.human;
    return !player.vehicle && !h.chute && !h.fly && !player.hero.leap && !h.grounded && !h.swim && h.state !== 'down' && h.y - (W.isWater(h.x, h.z) ? -0.6 : W.groundAt(h.x, h.z)) > 15;
  }
  function deployChute() {
    if (!canDeploy()) return;
    player.human.chute = true;
    say('PARACHUTE OPEN', '#ffd23f', 1.5, 1, 0.62);
    sfx('thump', 8);
  }
  function stepLooseChutes(dt) {
    for (let i = looseChutes.length - 1; i >= 0; i--) {
      const c = looseChutes[i];
      snap(c);
      c.t += dt;
      c.x += c.vx * dt; c.z += c.vz * dt; c.y -= 3 * dt; c.h += c.spin * dt;
      c.vx *= Math.exp(-0.3 * dt); c.vz *= Math.exp(-0.3 * dt);
      if (c.t > 14 || c.y < W.groundAt(c.x, c.z) - 6) looseChutes.splice(i, 1);
    }
  }

  function netStart() {
    if (net.started || !/^https?:$/.test(location.protocol)) return;
    net.started = true;
    netConnect();
  }
  function netConnect() {
    let ws;
    try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); } catch { return; }
    net.ws = ws;
    ws.onopen = () => { try { ws.send(JSON.stringify({ t: 'hello', name: net.name, look: { shirt: PLAYER_LOOK.shirt, pants: PLAYER_LOOK.pants, skin: PLAYER_LOOK.skin, style: PLAYER_LOOK.style, hair: PLAYER_LOOK.hair } })); } catch {} };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } netMsg(m); };
    ws.onclose = () => {
      const was = net.ready;
      net.ready = false; net.remotes.clear();
      updateMpInfo();
      if (was) say('DISCONNECTED FROM THE SERVER, RETRYING...', '#ff5a5a', 3, 1, 0.15);
      if (net.everReady) setTimeout(netConnect, 3000);
    };
    ws.onerror = () => {};
  }
  function addRemote(id, name, look, st) {
    const r = { id, name, look: { style: 0, hair: 1, ...look }, snaps: [], lastAtk: '', veh: null };
    r.human = { remote: id, kind: 'human', x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, anim: 0, state: 'walk', grounded: true, look: r.look, hp: 100, role: 'remote' };
    net.remotes.set(id, r);
    if (st) r.snaps.push({ t: performance.now(), s: st });
    return r;
  }
  function netMsg(m) {
    switch (m.t) {
      case 'welcome': {
        net.id = m.id; net.ready = true; net.everReady = true;
        PLAYER_LOOK.shirt = m.look && Array.isArray(m.look.shirt) ? m.look.shirt : NET_SHIRTS[(m.id - 1) % NET_SHIRTS.length];
        net.name = m.name;
        if (Number.isFinite(m.clock)) clock = m.clock;
        net.remotes.clear();
        for (const pl of m.players || []) addRemote(pl.id, pl.name, pl.look, pl.s);
        say(`ONLINE AS ${m.name}  -  ${net.remotes.size} OTHER PLAYER${net.remotes.size === 1 ? '' : 'S'}`, '#29d8ff', 3, 1, 0.15);
        updateMpInfo();
        break;
      }
      case 'join': addRemote(m.id, m.name, m.look); say(`${m.name} JOINED`, '#29d8ff', 2.5, 1, 0.15); sfx('beep'); break;
      case 'leave': net.remotes.delete(m.id); say(`${m.name} LEFT`, '#c9c6e3', 2.5, 1, 0.15); break;
      case 's': {
        const r = net.remotes.get(m.id);
        if (!r || !m.s) break;
        r.snaps.push({ t: performance.now(), s: m.s });
        if (r.snaps.length > 30) r.snaps.splice(0, r.snaps.length - 30);
        if (m.s.atk && m.s.atk !== r.lastAtk && m.s.atk !== 'shoot') r.human.atkAnim = { kind: m.s.atk, t: 0.34, max: 0.34 };
        r.lastAtk = m.s.atk || '';
        break;
      }
      case 'hit': {
        if (seq || paused) break;
        net.lastHitBy = m.from; net.lastHitAt = simTime;
        const h = player.human;
        if (m.kind === 'veh' || player.vehicle) {
          const v = player.vehicle;
          if (v && (!player.cheats.god || m.sman)) { v.health -= m.dmg; if (v.health <= 0 && !v.burning) v.burning = 0.001; }
          if (v) sparks(v.x, v.y + 1, v.z, [1, 0.8, 0.3, 1], 4);
        } else if (heroShield() && SHIELD_BLOCKS.has(m.what)) {
          const r = net.remotes.get(m.from), src = r && (r.veh || r.human);
          blockFx(src ? [src.x, src.y + 1.4, src.z] : null);
          break;
        } else {
          hurtHuman(h, m.dmg, m.vx || 0, m.vz || 0, m.power || 0, false, m.what, !!m.sman);
          sparks(h.x, h.y + 1.2, h.z, [0.75, 0.1, 0.1], 4);
        }
        sfx('punch');
        break;
      }
      case 'fx': {
        const r = net.remotes.get(m.id);
        const a = m.a, b = m.b;
        if (!a) break;
        const d = Math.hypot(a[0] - ppos().x, a[2] - ppos().z);
        if (m.kind === 'tracer' && b) { fxBullet(a, b, m.w, m.w === 'jet' ? [1, 0.8, 0.3, 1] : null); if (d < 260) sfx(GUN_SOUNDS[m.w] ? m.w : m.w === 'jet' ? 'cannon' : 'pistol', Math.max(0.08, 1 - d / 260)); if (r) r.human.firing = 1; }
        else if (m.kind === 'laser' && b) { laserBeams.push({ a, b, h: Math.atan2(b[0] - a[0], b[2] - a[2]), until: simTime + 0.15, slicer: m.w === 'slicer' }); if (d < 140 && R() < 0.5) sfx(m.w === 'slicer' ? 'zapslice' : 'zap', Math.max(0.1, 1 - d / 140)); }
        else if (m.kind === 'heat') addHeatZone(a[0], a[2]);
        else if (m.kind === 'spin' && b) startSpin(a[0], a[2], a[1], b[0], false);
        else if (m.kind === 'rocket' && b) rockets.push({ x: a[0], y: a[1], z: a[2], vx: b[0], vy: b[1], vz: b[2], life: 6, cosmetic: true, from: m.id });
        else if (m.kind === 'boom') {
          for (let i = rockets.length - 1; i >= 0; i--) if (rockets[i].cosmetic && rockets[i].from === m.id && Math.hypot(rockets[i].x - a[0], rockets[i].y - a[1], rockets[i].z - a[2]) < 25) { rockets.splice(i, 1); break; }
          if (d < 600) blastFx(a[0], a[1], a[2]);
        }
        break;
      }
      case 'chat': net.chat.push({ name: m.name, text: m.text, at: simTime, mine: m.id === net.id }); if (net.chat.length > 30) net.chat.shift(); if (m.id !== net.id) sfx('beep'); break;
      case 'kill': say(m.killer ? `${m.killer} KILLED ${m.victim}` : `${m.victim} DIED`, '#ff8c9c', 4, 1, 0.08); break;
      case 'clock': if (Number.isFinite(m.clock)) clock = m.clock; break;
      case 'full': say('THE SERVER IS FULL', '#ff5a5a', 4, 1, 0.15); break;
      default: break;
    }
  }
  function netUpdateRemotes() {
    if (!net.remotes.size) return;
    const now = performance.now(), rt = now - 120, dtr = Math.min(0.2, (now - (net.lastUpd || now)) / 1000);
    net.lastUpd = now;
    for (const r of net.remotes.values()) {
      const S = r.snaps;
      if (!S.length) continue;
      while (S.length > 2 && S[1].t < rt - 500) S.shift();
      let a = S[S.length - 1], b = a, k = 1;
      if (rt <= S[0].t) { a = b = S[0]; k = 0; }
      else for (let i = S.length - 1; i > 0; i--) if (S[i - 1].t <= rt) { a = S[i - 1]; b = S[i]; k = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1.3) : 1; break; }
      const A = a.s, B = b.s;
      if (Math.hypot(B.x - A.x, B.z - A.z) > 60) k = 1;
      const L = (p, q) => p + (q - p) * k, LA = (p, q) => p + wrapAngle(q - p) * k;
      const hm = r.human;
      Object.assign(hm, { x: L(A.x, B.x), y: L(A.y, B.y), z: L(A.z, B.z), h: LA(A.h, B.h), vx: B.vx, vz: B.vz, vy: B.vy, anim: L(A.anim, B.anim), state: B.st === 'down' ? 'down' : 'walk', swim: B.st === 'swim', grounded: !B.air, chute: B.chute, fly: !!B.fly, heroPose: B.pose || null, poseK: 1, big: !!B.big, nude: !!B.nude, fem: !!B.fem, pee: !!B.pee, wb: !!B.wb, fireRemote: !!B.wbf, netProxy: true, spin: B.spin, weapon: B.w, hp: B.hp, dead: B.hp <= 0 });
      hm.firing = B.aim || B.fire ? 1 : Math.max(0, (hm.firing || 0) - dtr * 3);
      if (hm.atkAnim) { hm.atkAnim.t -= dtr; if (hm.atkAnim.t <= 0) hm.atkAnim = null; }
      if (B.v && Sim.SPECS[B.v.type]) {
        const V = B.v, P = A.v && A.v.type === V.type ? A.v : V;
        if (!r.veh || r.veh.type !== V.type) r.veh = { remote: r.id, type: V.type, spec: Sim.SPECS[V.type], driver: 'remote', health: 1e9, burning: 0, sinking: 0, grounded: true };
        r.veh.tur = Number.isFinite(V.tur) ? V.tur : 0;
        Object.assign(r.veh, { x: L(P.x, V.x), y: L(P.y, V.y), z: L(P.z, V.z), h: LA(P.h, V.h), pitch: L(P.p, V.p), roll: L(P.r, V.r), vf: V.spd, spd: V.spd, fp: -V.p, color: V.color, siren: V.siren, dead: V.dead, vx: Math.sin(V.h) * V.spd, vz: Math.cos(V.h) * V.spd });
      } else r.veh = null;
    }
  }
  function netSendState(dt) {
    if (!net.ready) return;
    net.sendT -= dt;
    if (net.sendT > 0) return;
    net.sendT = 1 / 15;
    const h = player.human, v = player.vehicle;
    const q = (x) => Math.round(x * 100) / 100;
    netSend({ t: 's', s: {
      x: q(h.x), y: q(h.y), z: q(h.z), h: q(h.h), vx: q(h.vx), vz: q(h.vz), vy: q(h.vy || 0), st: h.state === 'down' ? 'down' : h.swim ? 'swim' : 'walk', anim: q(h.anim), spin: q(h.spin || 0),
      w: player.cur, aim: !!player.aiming, fire: !!(fireHeld && !WBY[player.cur].melee) || !!(player.attack && player.attack.kind === 'shoot'), chute: !!h.chute, fly: !!h.fly, pose: h.heroPose || '', big: !!player.hero.on, nude: !!player.nude, fem: genderMode === 'female', pee: !!player.peeing, wb: !!player.waybig, wbf: !!(player.waybig && player.wbFire), air: !h.grounded && !h.swim, hp: Math.round(player.hp), atk: player.attack ? player.attack.kind : '',
      v: v ? { type: v.type, x: q(v.x), y: q(v.y), z: q(v.z), h: q(v.h), p: q(v.pitch || 0), r: q(v.roll || 0), spd: q(v.vf || 0), color: v.color, siren: !!v.siren, dead: !!v.dead, tur: q(v.tur || 0) } : null,
    } });
  }
  function drawRemotes(vp, env) {
    for (const r of net.remotes.values()) {
      if (!liveRemote(r)) continue;
      const v = r.veh, hm = r.human;
      if (v) {
        if (Math.hypot(v.x - cam.x, v.z - cam.z) > (v.spec.air ? 900 + env.boost : 420)) continue;
        const gy = W.isWater(v.x, v.z) ? -0.55 : W.groundAt(v.x, v.z), agl = v.y - gy, range = v.spec.air ? 120 : 45;
        if (agl < range) rd.draw(shadowMesh[v.type], M4.trs(v.x, gy + (agl > 0.3 ? 0.13 : v.y - gy), v.z, v.h, 0, 0, clamp(1 - agl / (range * 1.4), 0.3, 1)));
        const mesh = v.type === 'bike' ? bikeRider : vehMesh[v.type];
        const t2 = v.type === 'bike' ? r.look.pants || [0.2, 0.2, 0.25] : [0.3, 0.05, 0.05], t3 = v.type === 'bike' ? r.look.skin || [0.85, 0.65, 0.48] : [0.05, 0.08, 0.3];
        rd.draw(mesh, M4.trs(v.x, v.y, v.z, v.h, v.pitch, v.roll), v.dead ? DARK : v.color, t2, t3);
        if (v.spec.tank) rd.draw(turretMesh, M4.mul(M4.trs(v.x, v.y, v.z, v.h, v.pitch, v.roll), M4.trs(TURRET_AT[0], TURRET_AT[1], TURRET_AT[2], v.tur || 0)), v.dead ? DARK : v.color, t2, t3);
        if (beamMesh[v.type] && !v.dead && env.night > 0.35 && Math.abs(v.x - cam.x) < 180 && Math.abs(v.z - cam.z) < 180) deferredBeams.push([beamMesh[v.type], M4.trs(v.x, v.y, v.z, v.h, v.pitch, v.roll)]);
      } else {
        if (hm.wb) { if (Math.abs(hm.x - cam.x) < 2000 && Math.abs(hm.z - cam.z) < 2000) drawWaybigFor(hm, vp, env, false); continue; }
        if (Math.abs(hm.x - cam.x) > 220 || Math.abs(hm.z - cam.z) > 220) continue;
        drawHuman(hm, hm.nude && r.look ? { ...r.look, shirt: r.look.skin, pants: r.look.skin } : r.look, vp, hm.weapon && hm.weapon !== 'fists' ? hm.weapon : null);
        if (hm.chute) rd.draw(chuteMesh, M4.trs(hm.x, hm.y, hm.z, hm.h));
      }
    }
  }
  function drawNetHud(vp, pad) {
    if (!net.ready && !net.remotes.size) return;
    for (const r of net.remotes.values()) {
      if (!liveRemote(r)) continue;
      const v = r.veh, o = v || r.human;
      const y = v ? v.y + v.spec.hgt + 1.4 : r.human.y + (r.human.wb ? WB_H + 3 : 2.5);
      const d = Math.hypot(o.x - cam.x, y - cam.y, o.z - cam.z);
      if (d > (r.human && r.human.wb ? 1500 : 400)) continue;
      const px = vp[0] * o.x + vp[4] * y + vp[8] * o.z + vp[12], py = vp[1] * o.x + vp[5] * y + vp[9] * o.z + vp[13], pw = vp[3] * o.x + vp[7] * y + vp[11] * o.z + vp[15];
      if (pw < 0.1) continue;
      const sx = Math.round((px / pw * 0.5 + 0.5) * LW), sy = Math.round((1 - (py / pw * 0.5 + 0.5)) * LH);
      if (sx < -40 || sx > LW + 40 || sy < -10 || sy > LH + 10) continue;
      const col = `rgb(${(r.look.shirt || [1, 1, 1]).map((c) => Math.round(80 + c * 175)).join(',')})`;
      text.draw(r.name, sx, sy - 8, 1, col, 'center');
      if (!v) { hctx.fillStyle = '#05050c'; hctx.fillRect(sx - 11, sy, 22, 3); hctx.fillStyle = '#ff3b5c'; hctx.fillRect(sx - 10, sy + 1, Math.round(20 * clamp(r.human.hp / 100, 0, 1)), 1); }
    }
    if (net.ready) text.draw(`ONLINE ${net.remotes.size + 1}`, pad, pad + (player.vehicle ? 30 : 15), 1, '#29d8ff');
    const MS = Math.min(84, Math.round(LH * 0.34));
    const shown = net.chat.filter((c) => chatOpen || simTime - c.at < 12).slice(-6);
    shown.forEach((c, i) => {
      const y = LH - MS - 16 - (shown.length - 1 - i) * 9;
      text.draw(`${c.name}: ${c.text}`, pad, y, 1, c.mine ? '#ffd23f' : '#fff');
    });
  }

  const laserBuf = rd.gl.createBuffer();
  let laserBeams = [];
  function heroToggle() {
    const H = player.hero;
    if (player.waybig && !H.on) return 'NOT WHILE YOU ARE WAY BIG';
    H.on = !H.on;
    if (!H.on) { releaseGrab(); releaseCarry(); H.fly = false; H.laser = false; H.fast = false; H.ultra = false; H.supersonic = false; H.superJump = false; H.leap = null; H.slomo = false; H.slowLvl = 0; H.charging = false; H.jumping = false; H.slam = false; player.human.fly = false; player.human.heroPose = null; }
    return H.on ? 'HERO MODE ON  -  HOLD G JUMP  X SPEED  Z LASER  T SLOW-MO' : 'HERO MODE OFF';
  }
  function heroCanAct() { const h = player.human; return player.hero.on && !player.vehicle && !seq && h.state !== 'down'; }
  function stepFlight(dt) {
    const H = player.hero, h = player.human;
    const f = [Math.sin(cam.yaw), Math.cos(cam.yaw)], rt = [-Math.cos(cam.yaw), Math.sin(cam.yaw)];
    const fy = clamp(-(cam.pitch - 0.32) * 1.6, -0.95, 0.95), fc = Math.sqrt(1 - fy * fy);
    let mx = 0, my = 0, mz = 0;
    if (keys.KeyW || keys.ArrowUp) { mx += f[0] * fc; my += fy; mz += f[1] * fc; }
    if (keys.KeyS || keys.ArrowDown) { mx -= f[0] * fc; my -= fy; mz -= f[1] * fc; }
    if (keys.KeyD || keys.ArrowRight) { mx += rt[0]; mz += rt[1]; }
    if (keys.KeyA || keys.ArrowLeft) { mx -= rt[0]; mz -= rt[1]; }
    if (keys.Space) my += 1;
    if (keys.ShiftLeft || keys.ShiftRight) my -= 1;
    const l = Math.hypot(mx, my, mz), sp = H.ultra ? 450 : H.fast ? 80 : 22;
    const tx = l ? (mx / l) * sp : 0, ty = l ? (my / l) * sp : 0, tz = l ? (mz / l) * sp : 0;
    const k = Math.min(1, dt * (H.ultra ? 1.6 : H.fast ? 2.5 : 4));
    h.vx += (tx - h.vx) * k; h.vy = (h.vy || 0) + (ty - (h.vy || 0)) * k; h.vz += (tz - h.vz) * k;
    let nx = h.x + h.vx * dt, nz = h.z + h.vz * dt, ny = Math.min(900, h.y + h.vy * dt);
    if (W.blocked(nx, nz, 0.4, ny + 0.6)) {
      if (!W.blocked(nx, h.z, 0.4, ny + 0.6)) { nz = h.z; h.vz = 0; }
      else if (!W.blocked(h.x, nz, 0.4, ny + 0.6)) { nx = h.x; h.vx = 0; }
      else { nx = h.x; nz = h.z; h.vx = h.vz = 0; }
    }
    nx = clamp(nx, 2, W.SIZE + 300); nz = clamp(nz, 2, W.ZMAX - 2);
    const wet = W.isWater(nx, nz), gh = wet ? -0.6 : W.groundAt(nx, nz);
    h.x = nx; h.z = nz; h.y = ny;
    if (h.y <= gh + 0.02) {
      h.y = gh;
      if (h.vy < 0.5) {
        const impact = -h.vy;
        H.fly = false; h.fly = false; h.vy = 0; h.grounded = !wet;
        if (wet) { h.swim = true; h.y = Sim.SWIM_Y; }
        if (!heroLand(impact, wet)) sfx('thump', 10);
      }
    }
    h.h = cam.yaw;
  }
  const flyFwd = (p) => p.vx * Math.sin(p.h) + p.vz * Math.cos(p.h);
  const flySide = (p) => p.vx * Math.cos(p.h) - p.vz * Math.sin(p.h);
  const flyPitch = (p) => { if (!p.fly) return 0; const f = flyFwd(p); return f >= 0 ? clamp(f / 12, 0, 1) * 1.35 : clamp(f / 12, -1, 0) * 0.22; };
  const flyRoll = (p) => (p.fly ? -clamp(flySide(p) / 12, -1, 1) * 0.3 * (1 - clamp(flyFwd(p) / 12, 0, 1) * 0.6) : 0);
  const HERO_SCALE = 1.15;
  const heroScale = (p) => ((p === player.human ? player.hero.on : p.big) ? HERO_SCALE : 1);
  function eyeOf(q, p) {
    const fx = Math.sin(q.h), fz = Math.cos(q.h), pt = flyPitch(p), S = heroScale(p), ey = 1.84 * S, ef = 0.18 * S;
    return [q.x + fx * (Math.sin(pt) * ey + ef * Math.cos(pt)), q.y + Math.cos(pt) * ey - Math.sin(pt) * ef, q.z + fz * (Math.sin(pt) * ey + ef * Math.cos(pt))];
  }
  function laserAimDir() {
    const a = (cam.pitch - 0.32) * 1.2 + (player.hero.aimOff || 0);
    return [Math.sin(cam.yaw) * Math.cos(a), -Math.sin(a), Math.cos(cam.yaw) * Math.cos(a)];
  }
  function laserTrace() {
    const h = player.human, e = eyeOf(h, h), d = laserAimDir();
    return { e, d, hit: rayHit(e[0], e[1], e[2], d[0], d[1], d[2], 320, h) };
  }
  const VAPOR_TIME = 5;
  function vapExpose(t, dt) {
    if (t.vapAt == null || uiTime - t.vapAt > 1) t.vapT = 0;
    t.vapAt = uiTime; t.vapT = (t.vapT || 0) + dt;
    const k = t.vapT / VAPOR_TIME, y = t.y + (t.spec ? t.spec.hgt * 0.5 : 1);
    if (R() < dt * (6 + 40 * k)) fx.push({ x: t.x + (R() - 0.5) * (t.spec ? t.spec.wid : 0.6), y: y + (R() - 0.5), z: t.z + (R() - 0.5) * (t.spec ? t.spec.wid : 0.6), vx: (R() - 0.5) * 0.8, vy: 1 + R() * 2, vz: (R() - 0.5) * 0.8, life: 0.8, max: 0.8, col: R() < 0.6 ? [1, 0.45 + R() * 0.3, 0.1, 1] : [0.2, 0.18, 0.17], size: 0.14 + R() * 0.1, grav: 0 });
    return t.vapT >= VAPOR_TIME;
  }
  function charCol(c, k) { const e = [0.07, 0.05, 0.04]; return [c[0] + (e[0] - c[0]) * k, c[1] + (e[1] - c[1]) * k, c[2] + (e[2] - c[2]) * k]; }
  function charLook(look, k) { const o = {}; for (const key in look) o[key] = Array.isArray(look[key]) && look[key].length === 3 && typeof look[key][0] === 'number' ? charCol(look[key], k) : look[key]; return o; }
  const charK = (t) => Math.max(t.heatK || 0, t.vapT && t.vapAt != null && uiTime - t.vapAt <= 1 ? clamp(t.vapT / VAPOR_TIME, 0, 1) : 0);
  function vaporize(t, kind) {
    const isV = kind === 'vehicle', cx = t.x, cz = t.z, gy = W.isWater(cx, cz) ? -0.6 : W.groundAt(cx, cz), hgt = isV ? t.spec.hgt : 1.8, wid = isV ? Math.max(t.spec.wid, 1.5) : 0.7, len = isV ? t.spec.len : 0.7;
    const fx0 = Math.sin(t.h || 0), fz0 = Math.cos(t.h || 0);
    const N = isV ? 160 : 70;
    for (let k = 0; k < N; k++) {
      const a = (R() - 0.5) * len, b = (R() - 0.5) * wid, x = cx + fx0 * a + fz0 * b, z = cz + fz0 * a - fx0 * b, y = t.y + R() * hgt;
      const ember = R() < 0.45;
      fx.push({ x, y, z, vx: (R() - 0.5) * 2.5, vy: ember ? 2 + R() * 4 : 0.6 + R() * 1.6, vz: (R() - 0.5) * 2.5, life: ember ? 0.8 + R() * 0.8 : 1.6 + R() * 1.4, max: 3, col: ember ? (R() < 0.5 ? [1, 0.55, 0.15, 1] : [1, 0.9, 0.5, 1]) : [0.16 + R() * 0.08, 0.15, 0.14], size: ember ? 0.12 + R() * 0.1 : 0.25 + R() * 0.35, grav: 0 });
    }
    for (let k = 0; k < (isV ? 26 : 10); k++) fx.push({ x: cx + (R() - 0.5) * len, y: gy + 0.06, z: cz + (R() - 0.5) * wid, vx: 0, vy: 0, vz: 0, life: 6 + R() * 4, max: 10, col: [0.09, 0.08, 0.075], size: 0.35 + R() * 0.4, grav: 0, still: true });
    for (let k = 0; k < (isV ? 40 : 22); k++) { const a = R() * Math.PI * 2, e = (R() - 0.3) * 1.2, sp = 6 + R() * 8; fx.push({ x: cx, y: t.y + hgt * 0.5, z: cz, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp, vz: Math.sin(a) * Math.cos(e) * sp, life: 0.18 + R() * 0.15, max: 0.33, col: R() < 0.5 ? [1, 1, 0.85, 1] : [1, 0.7, 0.25, 1], size: 0.16 + R() * 0.12, grav: 0 }); }
    sfx('vaporize'); cam.shake = Math.max(cam.shake || 0, isV ? 0.3 : 0.15);
    if (isV) {
      killOccupant(t);
      if (player.hero.carry && player.hero.carry.v === t) releaseCarry();
      if (player.lastCar === t) player.lastCar = null;
      const i = vehicles.indexOf(t); if (i >= 0) vehicles.splice(i, 1);
      if (!t.dead) crime(t.role === 'police' ? Math.max(3, player.wanted) : 1, 'VAPORIZED A VEHICLE');
    } else {
      if (!t.dead) { t.hp = 0; hurtHuman(t, 9999, 0, 0, 2, true); }
      if (player.kick && player.kick.target === t) player.kick = null;
      const i = peds.indexOf(t); if (i >= 0) peds.splice(i, 1);
    }
    t.vaporized = true;
  }
  function stepLaser(dt) {
    const H = player.hero, h = player.human;
    H.laser = heroCanAct() && !h.swim && !grabbing() && H.laserMode !== 'flare' && H.laserMode !== 'spin' && !H.spinCut && !!(keys.KeyZ || (mouse.laser && WBY[player.cur].melee));
    laserBeams = laserBeams.filter((b) => (b.until || 0) > simTime);
    if (H.laser) {
      if (!h.fly) h.h = cam.yaw;
      const { e, d: ld, hit } = laserTrace();
      const dx = ld[0], dz = ld[2], dl = 1;
      const end = [hit.x, hit.y, hit.z];
      H.beamEnd = end;
      const slicer = H.laserMode === 'slicer';
      if (slicer && (hit.kind === 'human' || hit.kind === 'vehicle')) {
        const t = hit.ref, key = t.remote ? (hit.kind === 'human' ? t.remote : -t.remote) : t;
        H.sliceExp = H.sliceExp || new Map();
        const ex = (H.sliceExp.get(key) || 0) + dt;
        H.sliceExp.set(key, ex);
        if (ex >= (hit.kind === 'human' ? 0.1 : 0.35)) {
          H.sliceExp.delete(key);
          if (hit.kind === 'human') sliceHuman(t, dx, dz); else sliceVehicle(t, dx, dz);
        }
      } else if (hit.kind === 'human') {
        const t = hit.ref;
        if (!t.remote && vapExpose(t, dt)) { vaporize(t, 'human'); }
        else if (t.remote) {
          H.laserKillAt = H.laserKillAt || new Map();
          if (!(H.laserKillAt.get(t.remote) > uiTime)) { H.laserKillAt.set(t.remote, uiTime + 0.3); netHit(t.remote, 'human', 2000, dx * 3, dz * 3, 3, 'laser'); }
        }
        else if (!t.dead) { t.hp = 0; hurtHuman(t, 9999, dx * 3, dz * 3, 3, true, 'laser'); if (t.ai) t.ai.panic = 6; }
      } else if (hit.kind === 'vehicle') {
        const v = hit.ref;
        if (!v.remote && v !== player.vehicle && vapExpose(v, dt)) vaporize(v, 'vehicle');
        else if (v.remote) H.laserNet.set(-v.remote, (H.laserNet.get(-v.remote) || 0) + 700 * dt);
        else if (!(player.cheats.god && v === player.vehicle)) { v.health -= 700 * dt; v.lastHitByPlayer = simTime; if (v.health <= 0 && !v.burning) v.burning = 0.001; if (v.driver === 'cop') crime(Math.max(2, player.wanted), 'SHOT AT POLICE'); }
      }
      if (R() < dt * 40) fx.push({ x: hit.x, y: hit.y, z: hit.z, vx: (R() - 0.5) * 5, vy: R() * 4, vz: (R() - 0.5) * 5, life: 0.3, max: 0.3, col: R() < 0.5 ? [1, 0.25, 0.1, 1] : [1, 0.8, 0.3, 1], size: 0.18, grav: 1 });
      if (hit.kind && hit.kind !== 'human' && R() < dt * 12) fx.push({ x: hit.x, y: hit.y + 0.1, z: hit.z, vx: 0, vy: 1.2, vz: 0, life: 0.9, max: 0.9, col: [0.25, 0.25, 0.27], size: 0.4, grav: 0 });
      H.laserFxT -= dt; if (H.laserFxT <= 0) { H.laserFxT = 0.1; netFx('laser', e, end, slicer ? 'slicer' : 'burn'); }
      if (!stepLaser.alerted || simTime - stepLaser.alerted > 1) { stepLaser.alerted = simTime; alertPeds(h.x, h.z, 60); if (copWitness(h.x, h.z, 60)) crime(1, 'LASER EYES'); }
    }
    H.laserNetT -= dt;
    if (H.laserNetT <= 0 && H.laserNet.size) {
      H.laserNetT = 0.25;
      for (const [id, dmg] of H.laserNet) netHit(Math.abs(id), id < 0 ? 'veh' : 'human', dmg, 0, 0, 3, 'laser');
      H.laserNet.clear();
    }
  }
  let trailPts = [];
  function drawLasers() {
    const H = player.hero, h = player.human, now = performance.now();
    const beams = laserBeams.slice();
    if (H.laser && H.beamEnd && !player.vehicle) { const q = ip(h); beams.push({ a: eyeOf(q, h), b: H.beamEnd, h: q.h, slicer: H.laserMode === 'slicer' }); }
    if (H.spinCut && !player.vehicle) { const S = H.spinCut, q = ip(h), e = eyeOf(q, h); for (let k = 0; k < 4; k++) { const a = S.a0 + Math.min(1, S.t / SPIN_T) * Math.PI * 2 - k * 0.035; beams.push({ a: e, b: [S.cx + Math.sin(a) * SPIN_R, S.cy, S.cz + Math.cos(a) * SPIN_R], h: a, slicer: true }); } }
    if (grabbing() && H.burnBeamEnd) { const q = ip(h), t = grabbing(), tq = ip(t); beams.push({ a: eyeOf(q, h), b: [tq.x, tq.y + NECK_Y + 0.2, tq.z], h: q.h, slicer: false }); }
    if (H.supersonic) trailPts = [];
    else if (H.on && H.fast && !player.vehicle && !seq && Math.hypot(h.vx, h.vz, h.fly ? h.vy || 0 : 0) > 14) {
      const q = ip(h), pt = flyPitch(h);
      trailPts.push({ p: [q.x + Math.sin(q.h) * Math.sin(pt) * 0.9, q.y + Math.cos(pt) * 0.9, q.z + Math.cos(q.h) * Math.sin(pt) * 0.9], t: now });
    }
    trailPts = trailPts.filter((tp) => now - tp.t < 240);
    if (!beams.length && trailPts.length < 2) return;
    const b = new window.PixelEngine.Builder();
    const quadBeam = (a, c, w, col) => {
      const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
      let px = -dz / l, pz = dx / l; const pl = Math.hypot(px, pz) || 1; px = (px / pl) * w; pz = (pz / pl) * w;
      b.quad([a[0] - px, a[1], a[2] - pz], [a[0] + px, a[1], a[2] + pz], [c[0] + px, c[1], c[2] + pz], [c[0] - px, c[1], c[2] - pz], col);
      b.quad([a[0], a[1] - w, a[2]], [a[0], a[1] + w, a[2]], [c[0], c[1] + w, c[2]], [c[0], c[1] - w, c[2]], col);
    };
    for (let i = 1; i < trailPts.length; i++) {
      const f = 1 - (now - trailPts[i].t) / 240;
      quadBeam(trailPts[i - 1].p, trailPts[i].p, 0.12 + 0.25 * f, [0.25 * f, 0.4 * f, 0.85 * f, 1]);
    }
    for (const lb of beams) {
      const lx = Math.cos(lb.h) * 0.06, lz = -Math.sin(lb.h) * 0.06;
      for (const s2 of [1, -1]) {
        const a = [lb.a[0] + lx * s2, lb.a[1], lb.a[2] + lz * s2];
        if (lb.slicer) { quadBeam(a, lb.b, 0.045, [0.1, 0.75, 1, 1]); quadBeam(a, lb.b, 0.014, [0.9, 1, 1, 1]); }
        else { quadBeam(a, lb.b, 0.11, [1, 0.06, 0.03, 1]); quadBeam(a, lb.b, 0.03, [0.85, 0.45, 0.4, 1]); }
      }
      b.cbox(lb.b[0], lb.b[1], lb.b[2], lb.slicer ? 0.25 : 0.5, lb.slicer ? 0.25 : 0.5, lb.slicer ? 0.25 : 0.5, lb.slicer ? [0.6, 0.95, 1, 1] : [1, 0.35, 0.15, 1]);
    }
    rd.upload(b, rd.gl.DYNAMIC_DRAW, laserBuf);
    rd.drawAdd([[{ buf: laserBuf, count: b.d.length / 10 }, M4.trs(0, 0, 0)]]);
  }
  const SLOW_SCALES = [1, 0.5, 0.25, 0.1, 0];
  const SLOW_NAMES = ['NORMAL TIME', 'SLOW-MO X0.5', 'SLOW-MO X0.25', 'SLOW-MO X0.1', 'TIME STOPPED'];
  const timeScale = () => (player.hero.on ? SLOW_SCALES[player.hero.slowLvl || 0] : 1);
  const CHARGE_MAX = 1.5;
  const jumpHeight = (c) => 3 + 117 * clamp(c / CHARGE_MAX, 0, 1);
  function heroGDown() {
    const H = player.hero, h = player.human;
    if (!heroCanAct()) return;
    if (H.fly || H.jumping || (!h.grounded && !h.swim)) { startSlam(); return; }
    H.charging = true; H.charge = 0;
  }
  function heroGUp() {
    const H = player.hero, h = player.human;
    if (!H.charging) return;
    H.charging = false;
    if (!heroCanAct() || (!h.grounded && !h.swim)) return;
    const height = jumpHeight(H.charge), wasSwim = h.swim, gx = h.x, gy = h.y, gz = h.z;
    h.vy = Math.sqrt(2 * Sim.GRAVITY * height); h.grounded = false; h.swim = false; h.y += 0.05;
    if (wasSwim) h.y = Math.max(h.y, 0.45);
    H.jumping = true; H.jumpFrom = h.y;
    sfx('thump', 20);
    shockwave(clamp(H.charge / CHARGE_MAX, 0, 1), gx, gy, gz, wasSwim);
  }
  function startSlam() {
    const H = player.hero, h = player.human;
    H.fly = false; h.fly = false; H.jumping = false; H.charging = false; H.slam = true;
    h.chute = false; h.vy = -95; h.vx *= 0.15; h.vz *= 0.15; h.grounded = false;
    sfx('swish');
  }
  function slamImpact() {
    const H = player.hero, h = player.human;
    H.slam = false; H.landT = 0.7;
    h.vx = h.vz = 0;
    shockwave(1, h.x, h.y, h.z, h.swim);
  }
  function shockwave(P, x, y, z, water) {
    P = clamp(P, 0.08, 1);
    cam.shake = Math.max(cam.shake || 0, 0.9 * P);
    if (water) { for (let k = 0; k < Math.round(8 + 32 * P); k++) fx.push({ x, y: -0.4, z, vx: (R() - 0.5) * 14 * P, vy: (4 + R() * 9) * Math.sqrt(P), vz: (R() - 0.5) * 14 * P, life: 1, max: 1, col: [0.8, 0.9, 1], size: 0.5, grav: 1 }); sfx('splash'); return; }
    const RAD = 3 + 12 * P;
    sfx('boom', P); sfx('crash', 15 + 45 * P);
    const ring = Math.round(16 + 32 * P);
    for (let k = 0; k < ring; k++) { const a = (k / ring) * Math.PI * 2, sp = (5 + 7 * P) + R() * 6 * P; fx.push({ x: x + Math.cos(a), y: y + 0.3, z: z + Math.sin(a), vx: Math.cos(a) * sp, vy: 0.5 + R(), vz: Math.sin(a) * sp, life: 0.5 + 0.3 * P, max: 0.8, col: [0.62, 0.6, 0.55], size: 0.4 + 0.3 * P, grav: 0 }); }
    for (let k = 0; k < Math.round(4 + 16 * P); k++) fx.push({ x, y: y + 0.3, z, vx: (R() - 0.5) * 8 * P, vy: (5 + R() * 8) * P, vz: (R() - 0.5) * 8 * P, life: 1, max: 1, col: [0.45, 0.4, 0.33], size: 0.35, grav: 1 });
    if (P > 0.3) netFx('boom', [x, y + 0.3, z]);
    let hurt = false;
    for (const p of [...peds, ...remoteHumans()]) {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > RAD || Math.abs(p.y - y) > 6) continue;
      const k = (1 - d / RAD) * P;
      hurtHuman(p, (25 + 125 * k) * Math.max(0.3, P), (dx / (d || 1)) * 22 * k, (dz / (d || 1)) * 22 * k, 6 + 16 * k, true, 'slam');
      if (!p.remote) p.vy = Math.max(p.vy, 4 + 6 * k);
      if (!p.remote) hurt = true;
    }
    for (const v of [...vehicles, ...remoteVehicles()]) {
      if (v.dead || v.held) continue;
      const dx = v.x - x, dz = v.z - z, d = Math.hypot(dx, dz);
      if (d > RAD + 2 || Math.abs(v.y - y) > 6) continue;
      const k = (1 - Math.min(1, d / (RAD + 2))) * P;
      if (v.remote) { netHit(v.remote, 'veh', 500 * k, 0, 0, 0, 'slam'); continue; }
      if (v.spec.air && !v.grounded) continue;
      const m = Math.sqrt(v.spec.mass);
      v.vx += (dx / (d || 1)) * 16 * k / m; v.vz += (dz / (d || 1)) * 16 * k / m;
      if (!v.spec.air) { v.vy = 4 + 7 * k; v.grounded = false; v.launchRamp = -1; }
      v.health -= 500 * k; v.lastHitByPlayer = simTime;
      if (v.health <= 0 && !v.burning) v.burning = 0.001;
      if (v.driver === 'npc' && v.ai) v.ai.cruise = 20;
      hurt = true;
    }
    alertPeds(x, z, 30 + 50 * P);
    if (hurt || copWitness(x, z, 60)) crime(1, 'GROUND SLAM');
  }
  const LAND_MIN = 12;
  function heroLand(speed, wet) {
    const H = player.hero, h = player.human;
    if (!H.on || H.slam || speed < LAND_MIN) return false;
    const P = clamp((speed - LAND_MIN) / 50, 0.12, 1);
    if (!wet) { H.landT = 0.35 + 0.35 * P; h.vx *= 1 - P; h.vz *= 1 - P; }
    shockwave(P, h.x, wet ? -0.4 : h.y, h.z, wet);
    return true;
  }
  let cracks = [];
  const crackBuf = rd.gl.createBuffer();
  const CRACK_MAX = 14, CRACK_LIFE = 25;
  function makeCrackSet(x, z) {
    const branches = [], N = 7 + Math.floor(R() * 3), a0 = R() * Math.PI * 2;
    const grow = (sx, sz, ang, d0, len, w0, depth) => {
      const pts = [{ x: sx, z: sz, d: d0 }];
      let cx = sx, cz = sz, d = d0, a = ang;
      while (d - d0 < len) {
        const seg = 0.5 + R() * 0.8; a += (R() - 0.5) * 0.9;
        cx += Math.sin(a) * seg; cz += Math.cos(a) * seg; d += seg;
        pts.push({ x: cx, z: cz, d });
        if (depth < 2 && R() < 0.18) grow(cx, cz, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6), d, (len - (d - d0)) * (0.35 + R() * 0.3), w0 * 0.6, depth + 1);
      }
      branches.push({ pts, w0, d0, end: d });
    };
    for (let k = 0; k < N; k++) grow(x, z, a0 + (k / N) * Math.PI * 2 + (R() - 0.5) * 0.5, 0.4, CRACK_MAX * (0.55 + R() * 0.45), 0.2 + R() * 0.08, 0);
    return { x, z, branches, R: 0, age: 0, active: true, hitPeds: new Set(), hitCars: new Set() };
  }
  function stepCracks(dt, pdt) {
    const H = player.hero, h = player.human;
    const over = H.on && H.charging && H.charge >= CHARGE_MAX && h.grounded && !h.swim && !W.isWater(h.x, h.z) && !player.vehicle;
    let cur = cracks.find((c) => c.active);
    if (over) {
      if (!cur) { cur = makeCrackSet(h.x, h.z); cracks.push(cur); if (cracks.length > 6) cracks.shift(); H.over = 0; sfx('crash', 35); }
      H.over = (H.over || 0) + pdt;
      const prevR = cur.R;
      cur.R = CRACK_MAX * (1 - Math.exp(-H.over / 1.6));
      cam.shake = Math.max(cam.shake || 0, 0.08 + 0.14 * Math.min(1, H.over / 2.5));
      if (!stepCracks.t || uiTime - stepCracks.t > 0.11) { stepCracks.t = uiTime; sfx('crunch', 0.5 + 0.5 * Math.min(1, H.over / 2)); }
      if (!stepCracks.t2 || uiTime - stepCracks.t2 > 0.7) { stepCracks.t2 = uiTime; sfx('crash', 10 + 20 * Math.min(1, H.over / 2)); }
      for (const b of cur.branches) {
        if (b.d0 > cur.R || R() > pdt * 9) continue;
        const tip = Math.min(cur.R, b.end); let q = b.pts[b.pts.length - 1];
        for (let i = 1; i < b.pts.length; i++) if (b.pts[i].d >= tip) { const a = b.pts[i - 1], c = b.pts[i], k = (tip - a.d) / ((c.d - a.d) || 1); q = { x: a.x + (c.x - a.x) * k, z: a.z + (c.z - a.z) * k }; break; }
        const gy = W.groundAt(q.x, q.z);
        fx.push({ x: q.x, y: gy + 0.1, z: q.z, vx: (R() - 0.5) * 2, vy: 2 + R() * 4, vz: (R() - 0.5) * 2, life: 0.8, max: 0.8, col: R() < 0.5 ? [0.42, 0.38, 0.33] : [0.3, 0.27, 0.24], size: 0.12 + R() * 0.16, grav: 1 });
        if (R() < 0.4) fx.push({ x: q.x, y: gy + 0.2, z: q.z, vx: (R() - 0.5) * 0.6, vy: 0.6 + R(), vz: (R() - 0.5) * 0.6, life: 1.2, max: 1.2, col: [0.62, 0.58, 0.52], size: 0.4 + R() * 0.3, grav: 0 });
      }
      for (const p of peds) {
        if (p.held || cur.hitPeds.has(p)) continue;
        const d = Math.hypot(p.x - cur.x, p.z - cur.z);
        if (d > cur.R || d < 0.8 || Math.abs(p.y - h.y) > 3) continue;
        cur.hitPeds.add(p);
        if (p.state !== 'down') { Sim.knockDown(p, ((p.x - cur.x) / d) * 2, ((p.z - cur.z) / d) * 2, 3); p.vy = 2.5; if (!p.dead) p.down = 2 + R() * 1.5; }
        if (p.ai) p.ai.panic = 6;
      }
      for (const v of vehicles) {
        if (v.held || cur.hitCars.has(v) || !v.grounded || (v.spec.air && v.spec.mass > 3)) continue;
        const d = Math.hypot(v.x - cur.x, v.z - cur.z);
        if (d > cur.R + 1) continue;
        cur.hitCars.add(v);
        v.vy = 2.5 + R() * 1.5; v.grounded = false; v.launchRamp = -1; v.health -= 40;
        if (v.driver === 'npc' && v.ai) v.ai.cruise = 20;
      }
      if (prevR < 4 && cur.R >= 4) alertPeds(cur.x, cur.z, 60);
    } else if (cur) cur.active = false;
    for (const c of cracks) c.age += c.active ? 0 : dt;
    cracks = cracks.filter((c) => c.age < CRACK_LIFE);
  }
  function drawCracks() {
    if (!cracks.length) return;
    const b = new window.PixelEngine.Builder(), DARK = [0.07, 0.06, 0.05], RIM = [0.24, 0.21, 0.18];
    for (const c of cracks) {
      const fade = clamp((CRACK_LIFE - c.age) / 5, 0, 1);
      if (Math.abs(c.x - cam.x) > 220 || Math.abs(c.z - cam.z) > 220) continue;
      const cr = Math.min(1.6, c.R * 0.25) * fade, cy = W.groundAt(c.x, c.z) + 0.03;
      if (cr > 0.05) { b.disc(c.x, cy + 0.005, c.z, cr * 1.35, cr * 1.35, 14, RIM); b.disc(c.x, cy + 0.01, c.z, cr, cr, 14, DARK); }
      for (const br of c.branches) {
        if (br.d0 >= c.R) continue;
        for (let i = 1; i < br.pts.length; i++) {
          const a = br.pts[i - 1]; let e = br.pts[i];
          if (a.d >= c.R) break;
          if (e.d > c.R) { const k = (c.R - a.d) / ((e.d - a.d) || 1); e = { x: a.x + (e.x - a.x) * k, z: a.z + (e.z - a.z) * k, d: c.R }; }
          const taper = (d) => Math.max(0.03, br.w0 * (1 - (d - br.d0) / ((br.end - br.d0) * 1.15)) * fade);
          const dx = e.x - a.x, dz = e.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
          const wa = taper(a.d), we = taper(e.d), ya = W.groundAt(a.x, a.z) + 0.035, ye = W.groundAt(e.x, e.z) + 0.035;
          b.quad([a.x + nx * wa * 1.5, ya - 0.005, a.z + nz * wa * 1.5], [e.x + nx * we * 1.5, ye - 0.005, e.z + nz * we * 1.5], [e.x - nx * we * 1.5, ye - 0.005, e.z - nz * we * 1.5], [a.x - nx * wa * 1.5, ya - 0.005, a.z - nz * wa * 1.5], RIM);
          b.quad([a.x + nx * wa, ya, a.z + nz * wa], [e.x + nx * we, ye, e.z + nz * we], [e.x - nx * we, ye, e.z - nz * we], [a.x - nx * wa, ya, a.z - nz * wa], DARK);
        }
      }
    }
    if (!b.d.length) return;
    const gl = rd.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, crackBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.d), gl.DYNAMIC_DRAW);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -8);
    rd.draw({ buf: crackBuf, count: b.d.length / 10 }, M4.trs(0, 0, 0));
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  const WB = { model: null, skin: null, loading: false, err: null, waiters: [] };
  const WB_H = 36.576;
  const wbBuf = rd.gl.createBuffer();
  function ensureWaybig(cb) {
    if (WB.skin) { if (cb) cb(); return; }
    if (cb) WB.waiters.push(cb);
    if (WB.loading || WB.err || !window.PixelWaybig) return;
    WB.loading = true;
    window.PixelWaybig.load('models/waybig.glb', WB_H).then((m) => {
      WB.model = m; WB.skin = window.PixelWaybig.createSkinned(rd.gl, m); rd.useMain(); WB.loading = false;
      const w = WB.waiters.splice(0); for (const f of w) f();
    }).catch((e) => { WB.err = e; WB.loading = false; say('WAY BIG MODEL FAILED TO LOAD', '#ff5a5a', 3, 1, 0.62); console.error(e); });
  }
  function toggleWaybig() {
    if (player.waybig) { player.waybig = false; player.wbFire = false; player.aiming = false; player.wbFlash = uiTime; sfx('cheat'); return 'BACK TO NORMAL'; }
    if (player.vehicle) exitVehicle();
    if (player.hero.on) heroToggle();
    const go = () => { player.waybig = true; player.wbFlash = uiTime; const h = player.human; h.wbPhase = 0; h.state = 'walk'; h.fly = false; h.chute = false; h.swim = false; h.vy = 0; h.y = W.groundAt(h.x, h.z); sfx('flare'); cam.shake = Math.max(cam.shake || 0, 0.8); say('WAY BIG!', '#7dff5c', 2.5, 2, 0.4); };
    if (WB.skin) { go(); return 'TO\'KUSTAR!'; }
    ensureWaybig(go);
    return 'TRANSFORMING... (LOADING WAY BIG)';
  }
  const WB_IDX = { Lshin: 9, Rshin: 12 };
  const wbStepLen = (sp) => 9.5 + clamp(sp - 12, 0, 14) * 0.4;
  function wbAnim(h, dt, me) {
    const A = h.wbA || (h.wbA = { sp: 0, turn: 0, lastH: h.h, aim: 0, fire: 0, lx: h.x, lz: h.z, lt: uiTime });
    let sp = me ? Math.hypot(h.vx, h.vz) : A.sp;
    if (!me) { if (dt > 0) { const m = Math.hypot(h.x - A.lx, h.z - A.lz) / dt; if (m < 80) sp = m; } A.lx = h.x; A.lz = h.z; }
    A.sp += (sp - A.sp) * Math.min(1, dt * (me ? 8 : 5));
    if (!me) h.wbPhase = (h.wbPhase || 0) + (A.sp * dt / wbStepLen(A.sp)) * Math.PI;
    const dh = wrapAngle(h.h - A.lastH); A.lastH = h.h;
    A.turn += ((dt > 0 ? dh / dt : 0) - A.turn) * Math.min(1, dt * 5);
    const fire = me ? player.wbFire : h.fireRemote, aim = me ? player.aiming || player.wbFire : h.fireRemote;
    A.fire += ((fire ? 1 : 0) - A.fire) * Math.min(1, dt * 9); A.aim += ((aim ? 1 : 0) - A.aim) * Math.min(1, dt * 9);
    return A;
  }
  function wbPose(h, me) {
    const A = h.wbA || { sp: 0, turn: 0, aim: 0, fire: 0 }, sp = A.sp, ph = h.wbPhase || 0;
    const w0 = clamp(sp / 9, 0, 1), walk = w0 * w0 * (3 - 2 * w0), run = clamp((sp - 13) / 12, 0, 1);
    const pv = WB.model.piv, Leff = Math.hypot(pv.Lhip[1] - pv.Lan[1], pv.Lhip[2] - pv.Lan[2]), S = wbStepLen(sp);
    const leg = (phi) => {
      const x = (((phi - Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / Math.PI, stance = x < 1, u = stance ? x : x - 1;
      const f = stance ? S / 2 - S * u : -S / 2 + S * (1 - Math.cos(Math.PI * u)) / 2;
      const swingK = stance ? 0 : Math.pow(Math.sin(Math.PI * u), 1.2);
      const knee = (0.05 + (0.75 + 0.75 * run) * swingK) * walk;
      const thigh = (-Math.asin(clamp(f / Leff, -0.95, 0.95)) - knee * 0.45 * swingK) * walk;
      const push = stance ? Math.pow(Math.max(0, (u - 0.7) / 0.3), 2) : Math.max(0, 1 - u / 0.25) ;
      const ankle = stance ? -(thigh + knee) * (1 - push * 0.5) + 0.45 * push * walk : (-0.3 * swingK + 0.3 * push) * walk - (thigh + knee) * (1 - swingK) * 0.5;
      return [thigh, knee, ankle];
    };
    const L = leg(ph), Rl = leg(ph + Math.PI);
    const breathe = Math.sin(uiTime * 1.3) * 0.025;
    const armAmp = (0.26 + 0.2 * run) * walk, ap = ph - 0.25;
    const arm = (sg, phi) => { const sw = armAmp * Math.sin(phi) * sg, fwd = Math.max(0, -sw); return [sw + breathe * 0.6, sg > 0 ? 0.14 : -0.14, -0.06 - (0.04 + 0.22 * run) * walk - fwd * 0.12, 0, sg * 0.9]; };
    let La = arm(1, ap), Ra = arm(-1, ap);
    const twist = 0.07 * Math.sin(ph) * walk * (1 - A.aim), lean = (0.035 + 0.1 * run) * walk + breathe * 0.4, sway = 0.035 * Math.cos(ph) * walk * (1 - run * 0.5);
    const body = [twist * (1 - A.aim), lean * (1 - A.aim * 0.7), sway];
    const look = me && !A.aim ? clamp(wrapAngle(cam.yaw - h.h), -0.5, 0.5) * 0.6 : 0;
    let head = [-twist * 0.85 + look, -lean * 0.7 + Math.sin(ph * 2) * 0.015 * walk];
    if (A.aim > 0.001) {
      const el = me ? Math.asin(clamp(camRay().dy, -0.9, 0.9)) : 0, pitch = -Math.PI / 2 - el;
      const mixA = (a, b, k) => a.map((v, i) => v + ((b[i] ?? 0) - v) * k);
      const aimR = [pitch, 0.1, 0, 0], fireL = [pitch, -0.42, 0, 0], fireR = [pitch, 0.42, 0, 0];
      const kF = A.fire;
      Ra = mixA(mixA(Ra, aimR, A.aim), fireR, kF);
      La = mixA(La, fireL, kF);
      head = mixA(head, [0, -el * (0.5 + 0.1 * kF)], A.aim);
    }
    return { Lleg: L, Rleg: Rl, Larm: La, Rarm: Ra, head, body };
  }
  function wbBase(h, q, bones) {
    const piv = WB.model.piv;
    const ank = (bi, key) => { const B = bones[bi], p = piv[key]; return B[1] * p[0] + B[5] * p[1] + B[9] * p[2] + B[13]; };
    const rest = Math.min(piv.Lan[1], piv.Ran[1]), low = Math.min(ank(WB_IDX.Lshin, 'Lan'), ank(WB_IDX.Rshin, 'Ran'));
    const A = h.wbA || { sp: 0, turn: 0 };
    const roll = clamp(-A.turn * A.sp * 0.006, -0.1, 0.1);
    return M4.trs(q.x, q.y + (rest - low), q.z, q.h, 0, roll);
  }
  function wbBones(h, me) { return window.PixelWaybig.poseBones(WB.model, M4, wbPose(h, me)); }
  function wbWorld(h, q, bones, pivKey, boneIdx) {
    const p = WB.model.piv[pivKey], B = bones[boneIdx], M = wbBase(h, q, bones);
    const lp = [B[0] * p[0] + B[4] * p[1] + B[8] * p[2] + B[12], B[1] * p[0] + B[5] * p[1] + B[9] * p[2] + B[13], B[2] * p[0] + B[6] * p[1] + B[10] * p[2] + B[14]];
    return [M[0] * lp[0] + M[4] * lp[1] + M[8] * lp[2] + M[12], M[1] * lp[0] + M[5] * lp[1] + M[9] * lp[2] + M[13], M[2] * lp[0] + M[6] * lp[1] + M[10] * lp[2] + M[14]];
  }
  function wbFootstep(h, side, strength) {
    const q = h, c = Math.cos(q.h), s2 = Math.sin(q.h), pv = WB.model.piv[side === 'L' ? 'Lan' : 'Ran'], fwd = (Math.random() * 0.4 + 0.3) * 6 * strength;
    const fx = q.x + pv[0] * c + (pv[2] + fwd) * s2, fz = q.z - pv[0] * s2 + (pv[2] + fwd) * c, gy = W.groundAt(fx, fz);
    const dCam = Math.hypot(cam.x - fx, cam.z - fz);
    cam.shake = Math.max(cam.shake || 0, clamp(0.55 * strength * (1 - dCam / 260), 0, 0.6));
    sfx('thump', 60 * strength); if (strength > 0.4) sfx('boom', 0.35 * strength);
    for (let k = 0; k < Math.round(10 + 20 * strength); k++) { const a = Math.random() * Math.PI * 2, sp = 4 + 8 * strength * Math.random(); fx_push(fx + Math.cos(a) * 2.5, gy + 0.3, fz + Math.sin(a) * 2.5, Math.cos(a) * sp, 0.5 + Math.random() * 2, Math.sin(a) * sp, [0.58, 0.55, 0.5], 0.6 + 0.6 * Math.random(), 0.9); }
    let hit = false;
    for (const p of [...peds]) {
      if (p.held) continue;
      const d = Math.hypot(p.x - fx, p.z - fz);
      if (d < 4.2 && Math.abs(p.y - gy) < 4) { if (!p.dead) { p.hp = 0; hurtHuman(p, 9999, 0, 0, 2, true, 'stomp'); } bloodBurst(p.x, p.y + 0.3, p.z, 16); p.y = gy; p.vy = 0; p.vx = p.vz = 0; p.squashed = true; hit = true; }
      else if (d < 16 * strength + 6 && p.state !== 'down') { Sim.knockDown(p, ((p.x - fx) / (d || 1)) * 3, ((p.z - fz) / (d || 1)) * 3, 3); if (!p.dead) p.down = 1.6; if (p.ai) p.ai.panic = 8; }
    }
    for (const v of vehicles) {
      if (v.held || v === player.vehicle) continue;
      const d = Math.hypot(v.x - fx, v.z - fz);
      if (d < 5.2 && Math.abs(v.y - gy) < 4) { if (!v.dead) { killOccupant(v); v.dead = true; v.health = -999; v.burning = 0; sfx('crash', 60); } v.crush = 1; hit = true; }
      else if (d < 14 && v.grounded && !(v.spec.air && v.spec.mass > 3)) { v.vy = 1.5 + 3 * strength; v.grounded = false; v.launchRamp = -1; if (v.driver === 'npc' && v.ai) v.ai.cruise = 22; }
    }
    alertPeds(fx, fz, 220);
    if (hit) crime(2, 'GIANT RAMPAGE');
  }
  function fx_push(x, y, z, vx, vy, vz, col, size, life) { fx.push({ x, y, z, vx, vy, vz, life, max: life, col, size, grav: 0 }); }
  function stepWaybig(dt) {
    const h = player.human;
    const f = [Math.sin(cam.yaw), Math.cos(cam.yaw)], r = [-Math.cos(cam.yaw), Math.sin(cam.yaw)];
    let mx = 0, mz = 0;
    if (keys.KeyW || keys.ArrowUp) { mx += f[0]; mz += f[1]; }
    if (keys.KeyS || keys.ArrowDown) { mx -= f[0]; mz -= f[1]; }
    if (keys.KeyD || keys.ArrowRight) { mx += r[0]; mz += r[1]; }
    if (keys.KeyA || keys.ArrowLeft) { mx -= r[0]; mz -= r[1]; }
    const l = Math.hypot(mx, mz), run = keys.ShiftLeft || keys.ShiftRight, sp = player.wbFire ? 3 : player.aiming ? 6 : run ? 26 : 12;
    const k = 1 - Math.exp(-dt * 2.5);
    h.vx += ((l ? (mx / l) * sp : 0) - h.vx) * k; h.vz += ((l ? (mz / l) * sp : 0) - h.vz) * k;
    const sub = Math.max(1, Math.ceil(Math.hypot(h.vx, h.vz) * dt / 1.5));
    for (let i = 0; i < sub; i++) {
      let nx = h.x + (h.vx * dt) / sub, nz = h.z + (h.vz * dt) / sub;
      const gy0 = W.groundAt(h.x, h.z), tall = gy0 + 11;
      if (W.blocked(nx, nz, 3.2, tall)) { if (!W.blocked(nx, h.z, 3.2, tall)) { nz = h.z; h.vz = 0; } else if (!W.blocked(h.x, nz, 3.2, tall)) { nx = h.x; h.vx = 0; } else { nx = h.x; nz = h.z; h.vx = h.vz = 0; } }
      h.x = clamp(nx, 4, W.SIZE + 300); h.z = clamp(nz, 4, W.ZMAX - 4);
    }
    const gy = W.isWater(h.x, h.z) ? -1.2 : W.groundAt(h.x, h.z);
    h.y += (gy - h.y) * Math.min(1, dt * 10); h.vy = 0; h.grounded = true; h.swim = false; h.fly = false; h.state = 'walk';
    const spd = Math.hypot(h.vx, h.vz);
    if (player.wbFire || player.aiming) h.h += wrapAngle(cam.yaw - h.h) * Math.min(1, dt * 8);
    else if (spd > 0.5) h.h += wrapAngle(Math.atan2(h.vx, h.vz) - h.h) * Math.min(1, dt * 4);
    const A = wbAnim(h, dt, true), prev = h.wbPhase || 0;
    h.wbPhase = prev + (A.sp * dt / wbStepLen(A.sp)) * Math.PI;
    const si = (x) => Math.floor((x - Math.PI / 2) / Math.PI), i1 = si(h.wbPhase);
    if (A.sp > 1 && si(prev) !== i1) wbFootstep(h, ((i1 % 2) + 2) % 2 ? 'R' : 'L', clamp(A.sp / 26, 0.35, 1));
    for (const p of peds) {
      if (p.held || p.state === 'down' || (p.wbCd || 0) > simTime) continue;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (d < 3.5 && spd > 2) { p.wbCd = simTime + 1; Sim.knockDown(p, ((p.x - h.x) / (d || 1)) * 9 + h.vx, ((p.z - h.z) / (d || 1)) * 9 + h.vz, 10); p.vy = 6; if (!p.dead) { p.hp -= 60; if (p.hp <= 0) killPed(p); } }
    }
    for (const v of vehicles) {
      if (v.held || (v.wbCd || 0) > simTime || v.sinking > 0 || (v.spec.air && v.spec.mass > 3)) continue;
      const d = Math.hypot(v.x - h.x, v.z - h.z);
      if (d < 4.5 + v.spec.len * 0.3 && spd > 2) { v.wbCd = simTime + 1; const nx = (v.x - h.x) / (d || 1), nz = (v.z - h.z) / (d || 1); v.vx = nx * 12 + h.vx * 1.8; v.vz = nz * 12 + h.vz * 1.8; v.vy = 7 + spd * 0.3; v.grounded = false; v.launchRamp = -1; v.health -= 250 + spd * 20; v.lastHitByPlayer = simTime; if (v.health <= 0 && !v.burning) v.burning = 0.001; sfx('crash', 50); }
    }
  }
  function stepCosmic(dt) {
    if (!player.waybig || !WB.model) { player.wbBeam = null; return; }
    if (!player.wbFire) { player.wbBeam = null; return; }
    const h = player.human, bones = wbBones(h, true);
    const a = wbWorld(h, h, bones, 'Ltip', 4), b = wbWorld(h, h, bones, 'Rtip', 7), o = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const r = camRay(), hit = rayHit(r.ox + r.dx * 5, r.oy + r.dy * 5, r.oz + r.dz * 5, r.dx, r.dy, r.dz, 2500, h);
    const t = hit.kind ? [hit.x, hit.y, hit.z] : [r.ox + r.dx * 2000, r.oy + r.dy * 2000, r.oz + r.dz * 2000];
    if (!hit.kind) { const gyT = W.groundAt(t[0], t[2]); if (t[1] < gyT) t[1] = gyT; }
    player.wbBeam = { a: o, b: t, t: uiTime };
    const seg = (p) => { const sx = t[0] - o[0], sy = t[1] - o[1], sz = t[2] - o[2], L2 = sx * sx + sy * sy + sz * sz || 1; const u = clamp(((p[0] - o[0]) * sx + (p[1] - o[1]) * sy + (p[2] - o[2]) * sz) / L2, 0, 1); return Math.hypot(p[0] - (o[0] + sx * u), p[1] - (o[1] + sy * u), p[2] - (o[2] + sz * u)); };
    if (dt <= 0) return;
    for (const p of [...peds]) {
      if (p.held) continue;
      const d = seg([p.x, p.y + 1, p.z]), di = Math.hypot(p.x - t[0], p.y - t[1], p.z - t[2]);
      if (d < 3.2 || di < 9) { if (d < 1.8 || di < 5) vaporize(p, 'human'); else { if (!p.dead) { p.hp = 0; hurtHuman(p, 9999, 0, 0, 8, true, 'cosmic'); } const nx = (p.x - t[0]) / (di || 1), nz = (p.z - t[2]) / (di || 1); Sim.knockDown(p, nx * 20, nz * 20, 12); p.vy = 9; } }
    }
    for (const v of vehicles) {
      if (v.held || v === player.vehicle) continue;
      const d = seg([v.x, v.y + 1, v.z]), di = Math.hypot(v.x - t[0], v.z - t[2]);
      if ((d < 4.5 || di < 11) && !v.dead) { killOccupant(v); v.lastHitByPlayer = simTime; v.health = -999; explode(v); }
    }
    for (const rp of remoteHumans()) if ((rp.cosmicCd || 0) < simTime && (seg([rp.x, rp.y + 1, rp.z]) < 3.2 || Math.hypot(rp.x - t[0], rp.z - t[2]) < 9)) { rp.cosmicCd = simTime + 0.3; netHit(rp.remote, 'human', 2000, 0, 0, 10, 'cosmic'); }
    for (const rv of remoteVehicles()) if ((rv.cosmicCd || 0) < simTime && (seg([rv.x, rv.y + 1, rv.z]) < 4.5 || Math.hypot(rv.x - t[0], rv.z - t[2]) < 11)) { rv.cosmicCd = simTime + 0.3; netHit(rv.remote, 'veh', 99999, 0, 0, 0, 'cosmic'); }
    player.wbBlastT = (player.wbBlastT || 0) - dt;
    if (player.wbBlastT <= 0 && (hit.kind || W.groundAt(t[0], t[2]) >= t[1] - 1)) { player.wbBlastT = 0.18; blast(t[0], t[1] + 0.5, t[2], true, null); cam.shake = Math.max(cam.shake || 0, 0.3); }
    if (R() < dt * 4) crime(3, 'COSMIC RAY');
  }
  function drawWaybigFor(h, vp, env, me) {
    if (!WB.skin) { ensureWaybig(); return; }
    const q = me ? ip(h) : h;
    if (!me) { const A0 = h.wbA, dtR = A0 ? clamp(uiTime - A0.lt, 0, 0.1) : 0; wbAnim(h, dtR, false).lt = uiTime; }
    const bones = window.PixelWaybig.poseBones(WB.model, M4, wbPose(h, me)), base = wbBase(h, q, bones);
    WB.skin.draw(vp, base, bones, env, { levels: 40 });
    rd.useMain();
    const beam = me ? player.wbBeam : h.fireRemote ? (() => { const bb = bones, aa = wbWorld(h, q, bb, 'Ltip', 4), cc = wbWorld(h, q, bb, 'Rtip', 7), o = [(aa[0] + cc[0]) / 2, (aa[1] + cc[1]) / 2, (aa[2] + cc[2]) / 2]; return { a: o, b: [o[0] + Math.sin(q.h) * 400, o[1] - 20, o[2] + Math.cos(q.h) * 400] }; })() : null;
    if (beam) drawCosmicBeam(beam.a, beam.b, env);
  }
  function drawCosmicBeam(a, b, env) {
    const bld = new window.PixelEngine.Builder(), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, d = [dx / L, dy / L, dz / L];
    let ux = -d[2], uz = d[0], ul = Math.hypot(ux, uz); if (ul < 0.1) { ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
    const u = [ux, 0, uz], w = [d[1] * uz, d[2] * ux - d[0] * uz, -d[1] * ux];
    const fl = 0.85 + 0.15 * Math.sin(uiTime * 50);
    const tube = (r, col) => { const SEG = 14; for (let j = 0; j < SEG; j++) { const a0 = (j / SEG) * Math.PI * 2, a1 = ((j + 1) / SEG) * Math.PI * 2; const P = (base, an) => [base[0] + (u[0] * Math.cos(an) + w[0] * Math.sin(an)) * r, base[1] + (u[1] * Math.cos(an) + w[1] * Math.sin(an)) * r, base[2] + (u[2] * Math.cos(an) + w[2] * Math.sin(an)) * r]; bld.quad(P(a, a0), P(a, a1), P(b, a1), P(b, a0), col); } };
    tube(0.9 * fl, [1, 1, 1, 1]); tube(2.4 * fl, [0.25, 0.55, 0.9, 1]); tube(4.2 * fl, [0.08, 0.2, 0.45, 1]);
    const ball = (c, r, col) => { const U = 16, V = 10; for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const P = (ii, jj) => { const th = (ii / U) * Math.PI * 2, ph = (jj / V) * Math.PI; return [c[0] + Math.sin(ph) * Math.cos(th) * r, c[1] + Math.cos(ph) * r, c[2] + Math.sin(ph) * Math.sin(th) * r]; }; bld.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), col); } };
    ball(a, 2.8 * fl, [0.6, 0.85, 1, 1]); ball(b, 7 * fl, [0.5, 0.75, 1, 1]); ball(b, 3.5, [1, 1, 1, 1]);
    rd.upload(bld, rd.gl.DYNAMIC_DRAW, wbBuf);
    rd.setLevels(48); rd.setFog([0, 0, 0]);
    rd.drawAdd([[{ buf: wbBuf, count: bld.d.length / 10 }, M4.trs(0, 0, 0)]]);
    rd.setFog(env.sky); rd.setLevels(10);
  }
  const pee = [], puddles = [];
  const peeBuf = rd.gl.createBuffer();
  // const PEE_COL = [0.96, 0.86, 0.26];
  const PEE_COL = [0.88, 0.88, 0.86];
  function peeAllowed() {
    const h = player.human;
    return !!keys.KeyU && !player.vehicle && !seq && h.state !== 'down' && !h.swim && genderMode !== 'female' && !cheatOpen;
  }
  const PEE_CONE = Math.cos(Math.PI / 3);
  const peeRootW = (h) => [h.x + Math.sin(h.h) * 0.13, h.y + 0.845, h.z + Math.cos(h.h) * 0.13];
  function peeAimTarget(h) {
    const tip = h.peeTip ? h.peeTip : peeRootW(h);
    const tr = laserTrace(), hit = tr.hit, far = !hit.kind || Math.hypot(hit.x - tip[0], hit.z - tip[2]) > 60;
    const t = far ? [tr.e[0] + tr.d[0] * 60, tr.e[1] + tr.d[1] * 60, tr.e[2] + tr.d[2] * 60] : [hit.x, hit.y, hit.z];
    const dx = t[0] - tip[0], dz = t[2] - tip[2], dh = Math.hypot(dx, dz);
    if (dh < 0.5 || (dx * Math.sin(h.h) + dz * Math.cos(h.h)) / dh < PEE_CONE) return null;
    return t;
  }
  function emitPee(h, strong, dt, cosmetic) {
    const tip = h.peeTip, dir = h.peeDir;
    if (!tip || !dir) return;
    let d = dir;
    if (strong && !cosmetic) {
      const t = peeAimTarget(h);
      if (t) {
        const dx = t[0] - tip[0], dy = t[1] - tip[1], dz = t[2] - tip[2], dh = Math.hypot(dx, dz) || 1, tf = dh / 34;
        const vy = (dy + 0.5 * Sim.GRAVITY * tf * tf) / Math.max(0.05, tf);
        d = [(dx / dh) * 34, clamp(vy, -30, 30), (dz / dh) * 34];
      } else d = dir;
    }
    const dl = Math.hypot(d[0], d[1], d[2]) || 1; d = [d[0] / dl, d[1] / dl, d[2] / dl];
    const sp = strong ? 34 : 3.6, n = Math.max(1, Math.round((strong ? 520 : 170) * dt)), spread = strong ? 0.025 : 0.06;
    for (let i = 0; i < n; i++) {
      const f = i / n, jx = (R() - 0.5) * spread, jy = (R() - 0.5) * spread, jz = (R() - 0.5) * spread, s2 = sp * (0.92 + R() * 0.16);
      pee.push({ x: tip[0] + d[0] * sp * dt * f, y: tip[1] + d[1] * sp * dt * f, z: tip[2] + d[2] * sp * dt * f, vx: (d[0] + jx) * s2 + h.vx * 0.9, vy: (d[1] + jy) * s2 + (h.fly ? h.vy || 0 : 0), vz: (d[2] + jz) * s2 + h.vz * 0.9, t: 0, strong, cosmetic, src: h });
    }
    if (pee.length > 2200) pee.splice(0, pee.length - 2200);
  }
  function addPuddle(x, z, k) {
    let best = null; for (const q of puddles) if (Math.hypot(q.x - x, q.z - z) < q.r + 0.4 && (!best || q.t > best.t)) best = q;
    if (best) { best.r = Math.min(best.strong ? 3.2 : 1.4, best.r + 0.012 * k); best.t = simTime; return; }
    puddles.push({ x, z, r: 0.25, t: simTime, born: simTime, strong: k > 1 });
    if (puddles.length > 40) puddles.shift();
  }
  function stepPee(dt, pdt) {
    const H = player.hero, h = player.human, want = peeAllowed();
    if (keys.KeyU && genderMode === 'female' && !stepPee.warned) { stepPee.warned = true; say('PEE: MALE MODEL ONLY', '#ffd23f', 1.2, 1, 0.62); }
    if (!keys.KeyU) stepPee.warned = false;
    player.peeing = want;
    const strong = H.on;
    if (player.peeing && pdt > 0) emitPee(h, strong, pdt, false);
    for (const rp of remoteHumans()) if (rp.pee && pdt > 0) emitPee(rp, !!rp.big, pdt, true);
    if (dt <= 0) return;
    const G = Sim.GRAVITY;
    for (let i = pee.length - 1; i >= 0; i--) {
      const q = pee[i];
      q.t += dt; q.vy -= G * dt;
      if (q.strong) { const dr = Math.exp(-dt * 0.35); q.vx *= dr; q.vz *= dr; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const wet = W.isWater(q.x, q.z), gy = wet ? -0.55 : W.groundAt(q.x, q.z);
      let dead = q.t > 4;
      if (!dead && W.blocked(q.x, q.z, 0.05, q.y)) { dead = true; if (R() < 0.3) fx.push({ x: q.x, y: q.y, z: q.z, vx: (R() - 0.5) * 2, vy: R() * 1.5, vz: (R() - 0.5) * 2, life: 0.3, max: 0.3, col: PEE_COL, size: 0.05, grav: 1 }); }
      if (!dead && q.y <= gy) {
        dead = true;
        if (R() < (q.strong ? 0.12 : 0.25)) fx.push({ x: q.x, y: gy + 0.02, z: q.z, vx: (R() - 0.5) * (q.strong ? 3 : 1), vy: R() * (q.strong ? 2.5 : 1), vz: (R() - 0.5) * (q.strong ? 3 : 1), life: 0.35, max: 0.35, col: PEE_COL, size: q.strong ? 0.07 : 0.04, grav: 1 });
        if (!wet && R() < 0.2) addPuddle(q.x, q.z, q.strong ? 2 : 1);
      }
      if (!dead && !q.cosmetic) {
        for (const p of peds) {
          if (p.held || Math.abs(p.x - q.x) > 0.45 || Math.abs(p.z - q.z) > 0.45 || q.y < p.y || q.y > p.y + (p.state === 'down' ? 0.6 : 1.9)) continue;
          dead = true; p.peeHits = (p.peeHits || 0) + 1; p.peeAt = simTime;
          if (p.ai) p.ai.panic = 8;
          if (q.strong) {
            const sp2 = Math.hypot(q.vx, q.vz) || 1, nx = q.vx / sp2, nz = q.vz / sp2;
            if (p.state !== 'down' && p.peeHits > 6) { Sim.knockDown(p, nx * 7, nz * 7, 5); if (!p.dead) p.down = 2.5; p.peeHits = 0; }
            else if (p.state === 'down') { p.vx += nx * 0.35; p.vz += nz * 0.35; }
            if (!p.dead && R() < 0.05) { p.hp -= 1; if (p.hp <= 0) killPed(p); }
          }
          break;
        }
        if (!dead && q.strong) for (const v of vehicles) {
          if (v.held || Math.abs(v.x - q.x) > v.spec.len || Math.abs(v.z - q.z) > v.spec.len || q.y < v.y || q.y > v.y + v.spec.hgt + 0.2) continue;
          if (!Sim.circles(v).some((c) => Math.hypot(c.x - q.x, c.z - q.z) < c.r)) continue;
          dead = true;
          const m = v.spec.mass; v.vx += q.vx * 0.0045 / m; v.vz += q.vz * 0.0045 / m;
          if (v.burning > 0 && !v.dead) { v.douse = (v.douse || 0) + 1; if (v.douse > 90) { v.burning = 0; v.health = Math.max(v.health, 1); v.douse = 0; fx.push({ x: v.x, y: v.y + 1.5, z: v.z, vx: 0, vy: 2, vz: 0, life: 1.2, max: 1.2, col: [0.85, 0.85, 0.88], size: 1, grav: 0 }); sfx('splash'); } }
          if (v.driver === 'npc' && v.ai) v.ai.cruise = 14;
          break;
        }
        if (!dead && q.strong) for (const rp of remoteHumans()) {
          if (Math.abs(rp.x - q.x) > 0.5 || Math.abs(rp.z - q.z) > 0.5 || q.y < rp.y || q.y > rp.y + 1.9) continue;
          dead = true; rp.hoseHits = (rp.hoseHits || 0) + 1;
          if (rp.hoseHits > 8 && !((rp.hoseAt || 0) > simTime)) { rp.hoseAt = simTime + 0.6; rp.hoseHits = 0; const sp2 = Math.hypot(q.vx, q.vz) || 1; netHit(rp.remote, 'human', 2, (q.vx / sp2) * 7, (q.vz / sp2) * 7, 6, 'hose'); }
          break;
        }
      }
      if (dead) pee.splice(i, 1);
    }
    for (let i = puddles.length - 1; i >= 0; i--) if (simTime - puddles[i].t > 30) puddles.splice(i, 1);
  }
  function drawPee(env) {
    const b = new window.PixelEngine.Builder();
    for (const q of pee) { const s = q.strong ? 0.085 : 0.045; b.cbox(q.x, q.y, q.z, s, s, s, PEE_COL); }
    if (b.d.length) { rd.upload(b, rd.gl.DYNAMIC_DRAW, peeBuf); rd.draw({ buf: peeBuf, count: b.d.length / 10 }, M4.trs(0, 0, 0)); }
    if (!puddles.length) return;
    const pb = new window.PixelEngine.Builder();
    for (const q of puddles) {
      const age = simTime - q.t, f = clamp(1 - (age - 20) / 10, 0, 1), r = q.r * (0.6 + 0.4 * f); if (f <= 0) continue;
      const gy = W.groundAt(q.x, q.z) + 0.04;
      for (let k = 0; k < 14; k++) { const a0 = (k / 14) * Math.PI * 2, a1 = ((k + 1) / 14) * Math.PI * 2, wob = (a) => r * (0.85 + 0.15 * Math.sin(a * 3 + q.born)); pb.tri([q.x, gy, q.z], [q.x + Math.cos(a0) * wob(a0), gy, q.z + Math.sin(a0) * wob(a0)], [q.x + Math.cos(a1) * wob(a1), gy, q.z + Math.sin(a1) * wob(a1)], [0.95, 0.85, 0.3, 1]); }
    }
    if (!pb.d.length) return;
    rd.upload(pb, rd.gl.DYNAMIC_DRAW, peeBuf);
    rd.drawBlend([[{ buf: peeBuf, count: pb.d.length / 10 }, M4.trs(0, 0, 0)]], 0.4);
  }
  const SPIN_R = 2000, SPIN_T = 1.6;
  const PROP_H = { tree: 6, pine: 7.5, palm: 8.5, crane: 22, umbrella: 2.6 };
  const topPieces = [];
  let solidIdx = null;
  function solidsOf(o) {
    if (!solidIdx) {
      solidIdx = new Map();
      const add = (k, so) => { if (!solidIdx.has(k)) solidIdx.set(k, []); solidIdx.get(k).push(so); };
      for (const so of W.solids) { add(`${so.x0}|${so.z0}|${so.x1}|${so.z1}`, so); if (so.ref) add(so.ref, so); }
    }
    return o.kind && o.x0 == null ? solidIdx.get(o) || [] : solidIdx.get(`${o.x0}|${o.z0}|${o.x1}|${o.z1}`) || [];
  }
  const chunkKeyAt = (x, z) => Math.floor(x / A.CHUNK) * 1000 + Math.floor(z / A.CHUNK);
  function rebuildChunks(dirty) {
    const fresh = new Map(A.buildWorldChunks(W).map((c) => [c.cx * 1000 + c.cz, c]));
    for (const c of chunks) {
      const k = c.cx * 1000 + c.cz;
      if (!dirty.has(k) || !fresh.has(k)) continue;
      rd.deleteMesh(c.mesh); c.mesh = rd.upload(fresh.get(k).b);
    }
  }
  function topMesh(src, cutY, px, pz, cap) {
    const d = src.d, out = [];
    for (let i = 0; i < d.length; i += 30) {
      if (Math.max(d[i + 1], d[i + 11], d[i + 21]) <= cutY + 0.02) continue;
      for (let k = 0; k < 3; k++) { const o = i + k * 10; out.push(d[o] - px, Math.max(d[o + 1], cutY) - cutY, d[o + 2] - pz, d[o + 3], d[o + 4], d[o + 5], d[o + 6], d[o + 7], d[o + 8], d[o + 9]); }
    }
    if (!out.length) return null;
    const cb = new window.PixelEngine.Builder();
    cb.box(cap[0], -0.06, cap[1], cap[2], 0.04, cap[3], [1, 0.42, 0.08, 1]);
    out.push(...cb.d);
    return rd.upload({ d: out });
  }
  function triggerSpin() {
    const H = player.hero, h = player.human;
    if (!heroCanAct() || H.spinCut || H.flareCharge != null) return;
    if ((H.spinReadyAt || 0) > uiTime) { say('SPIN LASER RECHARGING', '#ff4dd2', 1, 1, 0.62); sfx('empty'); return; }
    const e = eyeOf(h, h), cy = e[1] - 1.1;
    H.spinReadyAt = uiTime + 6;
    H.spinCut = startSpin(h.x, h.z, cy, h.h, true);
    netFx('spin', [h.x, cy, h.z], [h.h, 0, 0]);
    alertPeds(h.x, h.z, SPIN_R);
    crime(5, 'SPIN LASER');
    sfx('zapslice'); cam.shake = Math.max(cam.shake || 0, 0.6);
  }
  function startSpin(cx, cz, cy, a0, mine) {
    const list = [], dirty = new Set(), rg = A.rng(7), TAU = Math.PI * 2;
    const relOf = (x, z) => (((Math.atan2(x - cx, z - cz) - a0) % TAU) + TAU) % TAU;
    for (const bl of W.buildings) {
      if (cy >= bl.h || cy < 0.4 || cy <= (bl.y || 0) + 0.3) continue;
      if (Math.hypot(clamp(cx, bl.x0, bl.x1) - cx, clamp(cz, bl.z0, bl.z1) - cz) > SPIN_R) continue;
      const bx = (bl.x0 + bl.x1) / 2, bz = (bl.z0 + bl.z1) / 2, dist = Math.hypot(bx - cx, bz - cz);
      let mesh = null;
      if (dist < 700) { const sb = new window.PixelEngine.Builder(); A.buildBuilding(sb, bl, rg); mesh = topMesh(sb, cy, bx, bz, [bl.x0 - bx, bl.z0 - bz, bl.x1 - bx, bl.z1 - bz]); }
      const topH = bl.h - cy;
      if (bl.h0 == null) bl.h0 = bl.h;
      bl.h = cy; bl.regrowAt = uiTime + REGROW_SECS; cutObjs.add(bl);
      for (const so of solidsOf(bl)) { if (so.h0 == null) so.h0 = so.h; so.h = Math.min(so.h, cy); }
      dirty.add(chunkKeyAt(bx, bz));
      if (mesh) { const P = { mesh, x: bx, z: bz, y: cy, cy, t: -1, tilt: 0, yaw: 0, ox: 0, oz: 0, topH, size: Math.max(bl.x1 - bl.x0, bl.z1 - bl.z0) }; topPieces.push(P); list.push({ rel: relOf(bx, bz), kind: 'top', P }); }
    }
    for (const p of W.props) {
      const ph = PROP_H[p.kind]; if (!ph) continue;
      const base = p.y || 0, top = base + ph * (p.kind === 'crane' || p.kind === 'umbrella' ? 1 : p.s || 1), cur = p.cutH != null ? base + p.cutH : top;
      if (cy <= base + 0.3 || cy >= cur || Math.hypot(p.x - cx, p.z - cz) > SPIN_R) continue;
      const dist = Math.hypot(p.x - cx, p.z - cz);
      let mesh = null;
      if (dist < 350 && p.cutH == null) { const sb = new window.PixelEngine.Builder(); A.buildProp(sb, p, rg); if (base) for (let k = 1; k < sb.d.length; k += 10) sb.d[k] += base; mesh = topMesh(sb, cy, p.x, p.z, [-0.5, -0.5, 0.5, 0.5]); }
      p.cutH = cy - base; p.regrowAt = uiTime + REGROW_SECS; cutObjs.add(p);
      for (const so of solidsOf(p)) { if (so.h0 == null) so.h0 = so.h; so.h = Math.min(so.h, cy); }
      dirty.add(chunkKeyAt(p.x, p.z));
      if (mesh) { const P = { mesh, x: p.x, z: p.z, y: cy, cy, t: -1, tilt: 0, yaw: 0, ox: 0, oz: 0, topH: top - cy, size: 2 }; topPieces.push(P); list.push({ rel: relOf(p.x, p.z), kind: 'top', P }); }
    }
    if (mine) {
      const cuts = (o, top) => cy > o.y + 0.2 && cy < top && Math.hypot(o.x - cx, o.z - cz) < SPIN_R;
      for (const v of [...vehicles, ...remoteVehicles()]) if (!v.held && v !== player.vehicle && cuts(v, v.y + v.spec.hgt)) list.push({ rel: relOf(v.x, v.z), kind: 'veh', v });
      for (const q of [...peds, ...remoteHumans()]) if (!q.held && cuts(q, q.y + (q.state === 'down' ? 0.6 : 1.95))) list.push({ rel: relOf(q.x, q.z), kind: 'ped', p: q });
    }
    list.sort((a, b) => a.rel - b.rel);
    if (dirty.size) rebuildChunks(dirty);
    const S = { t: 0, cx, cz, cy, a0, list, idx: 0, mine };
    if (!mine) { for (const it of list) spinHit(S, it); S.idx = list.length; }
    return S;
  }
  function spinHit(S, it) {
    const a = S.a0 + it.rel, tx = Math.cos(a), tz = -Math.sin(a);
    if (it.kind === 'top') { const P = it.P; P.t = 0; P.yaw = Math.atan2(tx, tz) + (R() - 0.5) * 0.6; }
    else if (it.kind === 'veh') { if (it.v.remote || vehicles.includes(it.v)) sliceVehicle(it.v, tx, tz); }
    else if (it.kind === 'ped') { if ((it.p.remote || peds.includes(it.p)) && !it.p.held) sliceHuman(it.p, tx, tz); }
  }
  const REGROW_SECS = 600, cutObjs = new Set();
  let regrowCheckAt = 0;
  function pushOut(o, x0, z0, x1, z1, top, pad) {
    if (!o || o.x < x0 - pad || o.x > x1 + pad || o.z < z0 - pad || o.z > z1 + pad || (o.y || 0) > top) return;
    const opts = [[x0 - pad - 0.6 - o.x, 0], [x1 + pad + 0.6 - o.x, 0], [0, z0 - pad - 0.6 - o.z], [0, z1 + pad + 0.6 - o.z]];
    opts.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]));
    for (const [dx, dz] of opts) {
      const nx = o.x + dx, nz = o.z + dz;
      if (!W.blocked(nx, nz, pad, W.groundAt(nx, nz) + 0.5)) { o.x = nx; o.z = nz; o.y = Math.max(W.groundAt(nx, nz), 0); o.vy = 0; if (o.prevX != null) { o.prevX = nx; o.prevZ = nz; } return; }
    }
    o.x += opts[0][0]; o.z += opts[0][1]; o.y = W.groundAt(o.x, o.z);
  }
  function regrowWorld() {
    if (uiTime < regrowCheckAt || !cutObjs.size) return;
    regrowCheckAt = uiTime + 1;
    const due = [...cutObjs].filter((o) => o.regrowAt <= uiTime);
    if (!due.length) return;
    const dirty = new Set();
    let near = false;
    for (const o of due) {
      cutObjs.delete(o);
      for (const so of solidsOf(o)) if (so.h0 != null) { so.h = so.h0; so.h0 = null; }
      if (o.x0 != null) {
        const top = (o.h = o.h0);
        o.h0 = null;
        const movers = [player.vehicle || player.human, ...peds, ...vehicles.filter((v) => !v.spec.air || v.grounded)];
        for (const m of movers) pushOut(m, o.x0, o.z0, o.x1, o.z1, top, m.spec ? m.spec.wid / 2 + 0.3 : 0.45);
        const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
        dirty.add(chunkKeyAt(cx, cz));
        if (Math.hypot(cx - cam.x, cz - cam.z) < 300) {
          near = true;
          for (let k = 0; k < 14; k++) fx.push({ x: o.x0 + R() * (o.x1 - o.x0), y: (o.y || 0) + R() * 3, z: o.z0 + R() * (o.z1 - o.z0), vx: (R() - 0.5) * 4, vy: 1 + R() * 3, vz: (R() - 0.5) * 4, life: 1.5 + R(), max: 2.5, col: [0.62, 0.6, 0.56], size: 1 + R(), grav: 0 });
        }
      } else {
        o.cutH = null;
        dirty.add(chunkKeyAt(o.x, o.z));
      }
    }
    if (dirty.size) rebuildChunks(dirty);
    if (near) { sfx('crash', 20); say('THE CITY HAS REBUILT ITSELF', '#9fe8a0', 2, 1, 0.62); }
  }
  function stepSpin(dt, pdt) {
    regrowWorld();
    const H = player.hero, S = H.spinCut;
    if (S) {
      S.t += pdt;
      const ang = Math.min(1, S.t / SPIN_T) * Math.PI * 2;
      if (!player.vehicle) { player.human.h = S.a0 + ang; player.human.vx *= 0.8; player.human.vz *= 0.8; }
      while (S.idx < S.list.length && S.list[S.idx].rel <= ang) spinHit(S, S.list[S.idx++]);
      if (R() < pdt * 20) sfx('zapslice', 0.5);
      if (S.t >= SPIN_T) H.spinCut = null;
    }
    for (let i = topPieces.length - 1; i >= 0; i--) {
      const P = topPieces[i];
      if (P.t < 0) continue;
      P.t += dt;
      const fx0 = Math.sin(P.yaw), fz0 = Math.cos(P.yaw);
      if (!P.landed) {
        if (P.t < 0.3) { P.ox += fx0 * 3 * dt; P.oz += fz0 * 3 * dt; }
        else P.tilt = Math.min(1.5, P.tilt + (0.3 + 3 * (P.t - 0.3) * (P.t - 0.3)) * dt);
        P.y = P.cy * (1 - P.tilt / 1.5);
        if (P.tilt >= 1.5) {
          P.landed = P.t;
          const L = Math.min(P.topH, 120), n = Math.min(60, 10 + L);
          for (let k = 0; k < n; k++) { const s2 = R() * L; fx.push({ x: P.x + P.ox + fx0 * s2 + (R() - 0.5) * P.size, y: W.groundAt(P.x, P.z) + R() * 2, z: P.z + P.oz + fz0 * s2 + (R() - 0.5) * P.size, vx: (R() - 0.5) * 6, vy: 1 + R() * 4, vz: (R() - 0.5) * 6, life: 1.4 + R() * 1.6, max: 3, col: [0.55, 0.52, 0.48], size: 1 + R() * 1.6, grav: 0 }); }
          const dc = Math.hypot(P.x - cam.x, P.z - cam.z);
          if (dc < 250) { cam.shake = Math.max(cam.shake || 0, 0.6 * (1 - dc / 250) * Math.min(1, P.topH / 20)); if (R() < 0.35) sfx('crash', 30 * (1 - dc / 250)); }
        }
      } else if (P.t - P.landed > 2.5) {
        P.y -= dt * (2 + P.topH * 0.08);
        if (P.t - P.landed > 6) { rd.deleteMesh(P.mesh); topPieces.splice(i, 1); }
      }
    }
  }
  const FLARE_R = 2000, FLARE_SPEED = 620, HEAT_SECS = 120;
  const flares = [];
  const flareBuf = rd.gl.createBuffer();
  function triggerFlare() {
    const H = player.hero;
    if (!heroCanAct() || H.flareCharge != null) return;
    if ((H.flareReadyAt || 0) > uiTime) { say('SOLAR FLARE RECHARGING', '#ff7a2e', 1, 1, 0.62); sfx('empty'); return; }
    H.flareCharge = 0; sfx('flarecharge');
  }
  function releaseFlare() {
    const H = player.hero, h = player.human, c = bodyCenter(h);
    flares.push({ x: c[0], y: c[1], z: c[2], r: 0, age: 0, hit: new Set() });
    H.flareReadyAt = uiTime + 4; H.flareFlash = uiTime;
    sfx('flare'); cam.shake = Math.max(cam.shake || 0, 1.4);
    alertPeds(h.x, h.z, FLARE_R);
    crime(5, 'SOLAR FLARE');
    addHeatZone(h.x, h.z);
    netFx('heat', [h.x, h.y, h.z]);
    if (!player.cheats.god) {
      player.hp -= 50; player.hurtAt = simTime;
      say('THE FLARE BURNED 50 HEALTH', '#ff7a2e', 2, 1, 0.7);
      if (player.hp <= 0) { player.hp = 0; wasted('WASTED'); }
    }
  }
  const heatZones = [];
  function addHeatZone(x, z) { heatZones.push({ x, z, r: FLARE_R, until: uiTime + HEAT_SECS }); if (heatZones.length > 6) heatZones.shift(); }
  function inHeat(x, z) { for (const Z of heatZones) if (Math.hypot(x - Z.x, z - Z.z) < Z.r) return Z; return null; }
  function flame(x, y, z, n, spread) {
    for (let k = 0; k < n; k++) fx.push({ x: x + (R() - 0.5) * spread, y: y + R() * 1.6, z: z + (R() - 0.5) * spread, vx: (R() - 0.5) * 0.8, vy: 1.5 + R() * 2.5, vz: (R() - 0.5) * 0.8, life: 0.35 + R() * 0.35, max: 0.7, col: R() < 0.5 ? [1, 0.45 + R() * 0.3, 0.08, 1] : [1, 0.85, 0.3, 1], size: 0.25 + R() * 0.3, grav: 0 });
  }
  function stepHeat(dt) {
    for (let i = heatZones.length - 1; i >= 0; i--) if (uiTime > heatZones[i].until) { heatZones.splice(i, 1); if (!heatZones.length) say('THE HEAT ZONE HAS COOLED', '#ffd23f', 2.5, 1, 0.62); }
    for (const p of peds) {
      if (!p.onFire && !(p.heatK >= 1) && !p.held && heatZones.length && inHeat(p.x, p.z)) { p.onFire = { t: 0 }; if (p.ai) p.ai.panic = 9; if (p.hostile) calmDown(p); }
      const F = p.onFire;
      if (!F) continue;
      F.t += dt;
      p.heatK = Math.min(1, F.t / 2.6);
      if (R() < dt * (p.dead ? 10 : 30)) flame(p.x, p.y + (p.state === 'down' ? 0 : 0.4), p.z, 2, p.state === 'down' ? 1.4 : 0.6);
      if (!p.dead && F.t > 2.2) { p.hp = 0; hurtHuman(p, 9999, 0, 0, 2, false, 'fire'); }
      if (F.t > 7) { p.onFire = null; p.heatK = 1; }
    }
    for (const v of vehicles) {
      if (v.held || v.melt >= 1 || !heatZones.length || v.y > 400 || !inHeat(v.x, v.z)) continue;
      if (player.cheats.god && v === player.vehicle) continue;
      v.melt = Math.min(1, (v.melt || 0) + dt / 3);
      v.heatK = Math.min(1, v.melt * 1.3);
      if (R() < dt * 20) flame(v.x, v.y + v.spec.hgt * 0.6, v.z, 2, v.spec.wid);
      if (R() < dt * 8) fx.push({ x: v.x + (R() - 0.5) * v.spec.wid, y: v.y + 0.4, z: v.z + (R() - 0.5) * v.spec.len * 0.8, vx: 0, vy: -1, vz: 0, life: 0.6, max: 0.6, col: [1, 0.55, 0.1, 1], size: 0.22, grav: 1 });
      if (v.melt >= 1) {
        if (v === player.vehicle) exitVehicle(); else killOccupant(v);
        v.dead = true; v.health = -999; v.burning = 0; v.siren = false; v.vx *= 0.2; v.vz *= 0.2;
        for (let k = 0; k < 18; k++) fx.push({ x: v.x + (R() - 0.5) * v.spec.wid * 1.4, y: W.groundAt(v.x, v.z) + 0.05, z: v.z + (R() - 0.5) * v.spec.len, vx: 0, vy: 0, vz: 0, life: 8 + R() * 6, max: 14, col: R() < 0.4 ? [0.9, 0.35, 0.05, 1] : [0.1, 0.09, 0.08], size: 0.5 + R() * 0.5, grav: 0, still: true });
        sfx('vaporize');
      }
    }
    const h = player.human;
    const hot = heatZones.length && !player.vehicle && !seq && inHeat(h.x, h.z);
    if (!hot) player.heatSafe = false;
    else if (!player.hero.on && !player.waybig && !player.cheats.god && !player.heatSafe) {
      damagePlayer(14 * dt);
      if (R() < dt * 30) flame(h.x, h.y + 0.4, h.z, 2, 0.6);
      if (!(stepHeat.warn > uiTime)) { stepHeat.warn = uiTime + 3; say('YOU ARE BURNING! GET OUT OF THE HEAT ZONE', '#ff5a1a', 2, 1, 0.55); }
    }
  }
  function stepFlares(dt, pdt) {
    const H = player.hero, h = player.human;
    if (H.flareCharge != null) {
      if (!heroCanAct()) H.flareCharge = null;
      else {
        H.flareCharge += pdt;
        const c = bodyCenter(h), k = H.flareCharge / 0.55;
        for (let i = 0; i < 6; i++) { const a = R() * Math.PI * 2, b = (R() - 0.5) * Math.PI, rr = 2.5 - k * 1.8; fx.push({ x: c[0] + Math.cos(a) * Math.cos(b) * rr, y: c[1] + Math.sin(b) * rr, z: c[2] + Math.sin(a) * Math.cos(b) * rr, vx: -Math.cos(a) * Math.cos(b) * 4, vy: -Math.sin(b) * 4, vz: -Math.sin(a) * Math.cos(b) * 4, life: 0.25, max: 0.25, col: R() < 0.5 ? [1, 0.2, 0.05, 1] : [1, 0.55, 0.15, 1], size: 0.15, grav: 0 }); }
        cam.shake = Math.max(cam.shake || 0, 0.15 * k);
        if (H.flareCharge >= 0.55) { H.flareCharge = null; releaseFlare(); }
      }
    }
    for (let i = flares.length - 1; i >= 0; i--) {
      const w = flares[i];
      w.age += dt;
      if (w.r < FLARE_R) {
        w.r = Math.min(FLARE_R, w.r + FLARE_SPEED * dt);
        const d3 = (o, oy) => Math.hypot(o.x - w.x, (oy ?? o.y) - w.y, o.z - w.z);
        for (const p of [...peds]) {
          if (w.hit.has(p)) continue;
          const d = d3(p, p.y + 1);
          if (d > w.r) continue;
          w.hit.add(p);
          if (p.held) { hurtHeld(p, 9999, 'flare'); continue; }
          if (d < 40) { vaporize(p, 'human'); continue; }
          const k = 1 - d / FLARE_R, nx = (p.x - w.x) / (d || 1), nz = (p.z - w.z) / (d || 1);
          if (!p.dead) { p.hp = 0; hurtHuman(p, 9999, nx * 10, nz * 10, 10, true, 'flare'); }
          Sim.knockDown(p, nx * (8 + 40 * k), nz * (8 + 40 * k), 10); p.vy = 5 + 12 * k;
          if (R() < 0.5) bloodBurst(p.x, p.y + 1, p.z, 6);
        }
        for (const v of [...vehicles]) {
          if (w.hit.has(v) || v.held) continue;
          const d = d3(v, v.y + 1);
          if (d > w.r) continue;
          w.hit.add(v);
          if (d < 40) { vaporize(v, 'vehicle'); continue; }
          const k = 1 - d / FLARE_R, nx = (v.x - w.x) / (d || 1), nz = (v.z - w.z) / (d || 1);
          if (!v.dead) { killOccupant(v); v.lastHitByPlayer = simTime; v.health = -999; explode(v); }
          const m = Math.sqrt(v.spec.mass); v.vx += nx * (6 + 30 * k) / m; v.vz += nz * (6 + 30 * k) / m;
          if (!v.spec.air) { v.vy = 3 + 10 * k; v.grounded = false; }
        }
        for (const rp of remoteHumans()) { const key = 'h' + rp.remote; if (w.hit.has(key) || d3(rp, rp.y + 1) > w.r) continue; w.hit.add(key); netHit(rp.remote, 'human', 2000, 0, 0, 10, 'flare'); }
        for (const rv of remoteVehicles()) { const key = 'v' + rv.remote; if (w.hit.has(key) || d3(rv) > w.r) continue; w.hit.add(key); netHit(rv.remote, 'veh', 99999, 0, 0, 0, 'flare'); }
      }
      if (w.r >= FLARE_R && w.age > FLARE_R / FLARE_SPEED + 0.8) flares.splice(i, 1);
    }
  }
  function drawFlares(env) {
    const H = player.hero;
    if (!flares.length && H.flareCharge == null) return;
    let b = new window.PixelEngine.Builder();
    const eye = [cam.x, cam.y, cam.z];
    const sphere = (cx, cy, cz, r, colf, U, V) => {
      const P = (i, j) => { const th = (i / U) * Math.PI * 2, ph = (j / V) * Math.PI; return [cx + Math.sin(ph) * Math.cos(th) * r, cy + Math.cos(ph) * r, cz + Math.sin(ph) * Math.sin(th) * r]; };
      for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
        const A = P(i, j), B2 = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1);
        const mx = (A[0] + C[0]) / 2, my = (A[1] + C[1]) / 2, mz = (A[2] + C[2]) / 2;
        const nx = (mx - cx) / r, ny = (my - cy) / r, nz = (mz - cz) / r, vx = eye[0] - mx, vy = eye[1] - my, vz = eye[2] - mz, vl = Math.hypot(vx, vy, vz) || 1;
        const facing = Math.abs((nx * vx + ny * vy + nz * vz) / vl);
        const col = colf(facing, j / V);
        if (col[0] + col[1] + col[2] > 0.004) b.quad(A, B2, C, D, [col[0], col[1], col[2], 1]);
      }
    };
    const flushShells = [];
    for (const w of flares) {
      const grow = w.r / FLARE_R, fadeOut = w.r >= FLARE_R ? Math.max(0, 1 - (w.age - FLARE_R / FLARE_SPEED) / 0.8) : 1;
      const I = (1 - 0.45 * grow) * fadeOut;
      const sb = b; b = new window.PixelEngine.Builder();
      sphere(w.x, w.y, w.z, Math.max(1, w.r), (f) => { const rim = Math.pow(1 - f, 2.2), fl = 0.92 + 0.12 * Math.sin(w.age * 30 + f * 9); return [Math.min(1.6, (1.5 + 0.3 * rim) * fl), Math.min(1, (0.05 + 0.5 * rim) * fl), Math.min(1, (0.03 + 0.12 * rim) * fl)]; }, 40, 24);
      flushShells.push([b, 0.55 * I]); b = sb;
      const gy0 = W.groundAt(w.x, w.z), dy = w.y - gy0, rg = w.r > Math.abs(dy) ? Math.sqrt(w.r * w.r - dy * dy) : 0;
      if (rg > 2) {
        const SEG = 96, GY = (x, z) => (W.isWater(x, z) ? -0.4 : W.groundAt(x, z)) + 0.35;
        const ring = new window.PixelEngine.Builder(), band = Math.min(30, rg * 0.4), r0 = Math.max(0, rg - band);
        for (let j = 0; j < SEG; j++) {
          const a0 = (j / SEG) * Math.PI * 2, a1 = ((j + 1) / SEG) * Math.PI * 2;
          const P = (a, r) => { const x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r; return [x, GY(x, z), z]; };
          ring.quad(P(a0, r0), P(a1, r0), P(a1, rg), P(a0, rg), [1.6, 0.18, 0.06, 1]);
        }
        flushShells.push([ring, 0.78 * fadeOut]);
        const disk = new window.PixelEngine.Builder(), steps = Math.max(1, Math.ceil(r0 / 70));
        for (let k = 0; k < steps; k++) {
          const ra = (k / steps) * r0, rb = ((k + 1) / steps) * r0;
          for (let j = 0; j < 48; j++) {
            const a0 = (j / 48) * Math.PI * 2, a1 = ((j + 1) / 48) * Math.PI * 2;
            const P = (a, r) => { const x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r; return [x, GY(x, z) - 0.05, z]; };
            disk.quad(P(a0, ra), P(a1, ra), P(a1, rb), P(a0, rb), [0.95, 0.07, 0.03, 1]);
          }
        }
        if (r0 > 1) flushShells.push([disk, 0.55 * fadeOut]);
      }
      if (w.age < 0.9) { const core = Math.min(w.r, 35) * (1 - w.age / 0.9 * 0.4), ci = 1 - w.age / 0.9; sphere(w.x, w.y, w.z, Math.max(0.5, core), (f) => { const v = ci * (0.35 + 0.65 * f); return [v, v * 0.55, v * 0.25]; }, 24, 14); }
    }
    if (H.flareCharge != null) { const k = H.flareCharge / 0.55, c = bodyCenter(player.human); sphere(c[0], c[1], c[2], 0.6 + 1.6 * k, (f) => { const v = (0.2 + 0.6 * k) * (0.3 + 0.7 * (1 - f)); return [v, v * 0.2, v * 0.06]; }, 20, 12); }
    rd.setLevels(48);
    for (const [sbld, alpha] of flushShells) {
      if (!sbld.d.length || alpha <= 0.003) continue;
      rd.setFog([0.75, 0.06, 0.03]);
      rd.upload(sbld, rd.gl.DYNAMIC_DRAW, flareBuf);
      rd.drawBlend([[{ buf: flareBuf, count: sbld.d.length / 10 }, M4.trs(0, 0, 0)]], alpha);
    }
    if (b.d.length) {
      rd.setFog([0, 0, 0]);
      rd.upload(b, rd.gl.DYNAMIC_DRAW, flareBuf);
      rd.drawAdd([[{ buf: flareBuf, count: b.d.length / 10 }, M4.trs(0, 0, 0)]]);
    }
    rd.setFog(env.sky); rd.setLevels(10);
  }
  const MACH = 343;
  const shockRings = [];
  const coneBuf = rd.gl.createBuffer();
  function bodyCenter(p) {
    const fp = flyPitch(p), S = heroScale(p), k = 0.95 * S;
    return [p.x + Math.sin(p.h) * Math.sin(fp) * k, p.y + Math.cos(fp) * k, p.z + Math.cos(p.h) * Math.sin(fp) * k];
  }
  function drawVaporCone() {
    const H = player.hero, h = player.human;
    const b = new window.PixelEngine.Builder();
    const now = uiTime;
    const basis = (d) => { let ux = -d[2], uy = 0, uz = d[0]; let l = Math.hypot(ux, uz); if (l < 0.1) { ux = 1; uz = 0; l = 1; } ux /= l; uz /= l; return [[ux, uy, uz], [d[1] * uz - d[2] * uy, d[2] * ux - d[0] * uz, d[0] * uy - d[1] * ux]]; };
    const K = H.coneK || 0;
    if (H.on && !player.vehicle && K > 0.02) {
      const q = ip(h), vy = h.fly ? h.vy || 0 : 0, sp = Math.hypot(h.vx, vy, h.vz) || 1, d = [h.vx / sp, vy / sp, h.vz / sp];
      const c = bodyCenter({ ...h, x: q.x, y: q.y, z: q.z, h: q.h }), [u, w] = basis(d), S = heroScale(h);
      const SEG = 36, RINGS = 7;
      const eye = [cam.x, cam.y, cam.z];
      for (const [len, rad, bright, r0] of [[2.6 * S, 1.9 * S, 1, 0.55 * S], [2.1 * S, 1.45 * S, 0.5, 0.4 * S]]) {
        const pts = [];
        for (let i = 0; i <= RINGS; i++) {
          const t = i / RINGS, along = 0.9 * S - t * len, r = r0 + (rad - r0) * Math.pow(t, 0.75);
          const row = [];
          for (let j = 0; j <= SEG; j++) {
            const a = (j / SEG) * Math.PI * 2, wob = 1 + 0.07 * Math.sin(a * 5 + now * 23 + i) + 0.05 * Math.sin(a * 11 - now * 31);
            const ca = Math.cos(a) * r * wob, sa = Math.sin(a) * r * wob;
            row.push([c[0] + d[0] * along + u[0] * ca + w[0] * sa, c[1] + d[1] * along + u[1] * ca + w[1] * sa, c[2] + d[2] * along + u[2] * ca + w[2] * sa]);
          }
          pts.push(row);
        }
        for (let i = 0; i < RINGS; i++) {
          const t0 = i / RINGS, t1 = (i + 1) / RINGS;
          const fade = (t) => Math.min(1, 0.35 + t / 0.3) * Math.pow(1 - t, 0.9);
          for (let j = 0; j < SEG; j++) {
            const A = pts[i][j], B = pts[i][j + 1], C = pts[i + 1][j + 1], D = pts[i + 1][j];
            const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
            let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
            const nl = Math.hypot(nx, ny, nz) || 1, mx = (A[0] + C[0]) / 2, my = (A[1] + C[1]) / 2, mz = (A[2] + C[2]) / 2;
            const vx2 = eye[0] - mx, vy2 = eye[1] - my, vz2 = eye[2] - mz, vl = Math.hypot(vx2, vy2, vz2) || 1;
            const facing = Math.abs((nx * vx2 + ny * vy2 + nz * vz2) / (nl * vl));
            const rim = 0.22 + Math.pow(1 - facing, 2.2) * 1.5;
            const fl = 0.88 + 0.24 * Math.sin(j * 1.7 + now * 40 + i * 2.3);
            const v = 0.75 * K * bright * fl * rim * (fade(t0) + fade(t1)) * 0.5;
            b.quad(A, B, C, D, [v * 0.95, v, v * 1.06, 1]);
          }
        }
      }
    }
    for (let k = shockRings.length - 1; k >= 0; k--) {
      const R0 = shockRings[k], age = now - R0.t0, life = 0.45;
      if (age > life || age < 0) { if (age > life) shockRings.splice(k, 1); continue; }
      const f = age / life, rad = 1.5 + 16 * Math.pow(f, 0.6), thick = 0.35 + 1.2 * f, v = 0.95 * (1 - f) * (1 - f), [u, w] = basis(R0.d), SEG = 48;
      const P = (a, r) => [R0.x + u[0] * Math.cos(a) * r + w[0] * Math.sin(a) * r, R0.y + u[1] * Math.cos(a) * r + w[1] * Math.sin(a) * r, R0.z + u[2] * Math.cos(a) * r + w[2] * Math.sin(a) * r];
      for (let j = 0; j < SEG; j++) {
        const a0 = (j / SEG) * Math.PI * 2, a1 = ((j + 1) / SEG) * Math.PI * 2;
        b.quad(P(a0, rad - thick), P(a1, rad - thick), P(a1, rad), P(a0, rad), [v * 0.9, v * 0.95, v, 1]);
        b.quad(P(a0, rad), P(a1, rad), P(a1, rad + thick * 0.6), P(a0, rad + thick * 0.6), [v * 0.45, v * 0.48, v * 0.5, 1]);
      }
    }
    if (!b.d.length) return;
    rd.upload(b, rd.gl.DYNAMIC_DRAW, coneBuf);
    rd.setLevels(48);
    rd.drawAdd([[{ buf: coneBuf, count: b.d.length / 10 }, M4.trs(0, 0, 0)]]);
    rd.setLevels(10);
  }
  function sonicBoom(h, vx, vy, vz) {
    const H = player.hero, sp = Math.hypot(vx, vy, vz) || 1, dx = vx / sp, dy = vy / sp, dz = vz / sp;
    H.boomAt = uiTime; H.boomFlash = uiTime;
    sfx('sonicboom'); cam.shake = Math.max(cam.shake || 0, 0.9);
    const c = bodyCenter(h);
    shockRings.push({ x: c[0] - dx * 1.2, y: c[1] - dy * 1.2, z: c[2] - dz * 1.2, d: [dx, dy, dz], t0: uiTime });
    if (shockRings.length > 6) shockRings.shift();
    H.coneSpike = 1;
    boomCarpet(h, 1);
    alertPeds(h.x, h.z, 150);
  }
  function boomCarpet(h, strength, from) {
    const gy = W.isWater(h.x, h.z) ? -0.6 : W.groundAt(h.x, h.z), agl = Math.max(0, h.y - gy);
    if (agl > 90) return false;
    const P = clamp((1 - agl / 90) * strength, 0.1, 1), RAD = 8 + 26 * P;
    const ax = from ? from.x : h.x, az = from ? from.z : h.z;
    let hit = false;
    for (const p of peds) {
      if (p.held || (p.boomCd || 0) > simTime) continue;
      const d = segDist2D(ax, az, h.x, h.z, p.x, p.z);
      const sx = h.x - ax, sz = h.z - az, L2 = sx * sx + sz * sz, tt = L2 > 1e-6 ? clamp(((p.x - ax) * sx + (p.z - az) * sz) / L2, 0, 1) : 1;
      const dx = p.x - (ax + sx * tt), dz = p.z - (az + sz * tt);
      if (d > RAD || Math.abs(p.y - gy) > 6) continue;
      p.boomCd = simTime + 0.8;
      const k = (1 - d / RAD) * P;
      if (p.state !== 'down') { Sim.knockDown(p, (dx / (d || 1)) * (3 + 10 * k), (dz / (d || 1)) * (3 + 10 * k), 4 + 10 * k); if (!p.dead) p.down = 2 + 2 * k; }
      if (!p.dead) { p.hp -= 8 + 40 * k; if (p.hp <= 0) killPed(p); }
      if (p.ai) p.ai.panic = 8;
      hit = true;
    }
    for (const v of vehicles) {
      if (v.held || v === player.vehicle || !v.grounded || (v.boomCd || 0) > simTime || (v.spec.air && v.spec.mass > 3)) continue;
      const d = segDist2D(ax, az, h.x, h.z, v.x, v.z);
      if (d > RAD + 2) continue;
      v.boomCd = simTime + 0.8;
      const k = (1 - d / (RAD + 2)) * P;
      v.vy = 1.5 + 4 * k; v.grounded = false; v.launchRamp = -1; v.health -= 30 + 120 * k;
      if (v.health <= 0 && !v.burning) v.burning = 0.001;
      if (v.driver === 'npc' && v.ai) v.ai.cruise = 20;
      hit = true;
    }
    if (!from || R() < 0.25) for (let k = 0; k < Math.round(6 + 14 * P); k++) { const a = R() * Math.PI * 2, s2 = 4 + 8 * P; fx.push({ x: h.x + Math.cos(a) * 2, y: gy + 0.2, z: h.z + Math.sin(a) * 2, vx: Math.cos(a) * s2, vy: 0.5 + R(), vz: Math.sin(a) * s2, life: 0.7, max: 0.7, col: [0.62, 0.6, 0.55], size: 0.4 + 0.3 * P, grav: 0 }); }
    if (hit && copWitness(h.x, h.z, 80)) crime(1, 'SONIC BOOM');
    return hit;
  }
  function stepSonic(dt) {
    const H = player.hero, h = player.human;
    if (!H.on || player.vehicle || dt <= 0) { if (dt > 0) { H.supersonic = false; H.mach = 0; H.coneK = 0; } return; }
    const vy = h.fly ? h.vy || 0 : 0, sp = Math.hypot(h.vx, vy, h.vz);
    H.mach = sp / MACH;
    if (sp >= MACH && !H.supersonic) { H.supersonic = true; if (!(uiTime - (H.boomAt || -9) < 1)) sonicBoom(h, h.vx, vy, h.vz); }
    else if (sp < MACH * 0.94) H.supersonic = false;
    const m = H.mach, target = m < 0.9 ? 0 : m < 1 ? (m - 0.9) / 0.1 : 0.55 + 0.45 * Math.max(0, 1 - (m - 1) / 0.25);
    H.coneSpike = Math.max(0, (H.coneSpike || 0) - dt * 2.2);
    H.coneK = Math.max(target, H.coneSpike) * (H.supersonic || m > 0.9 ? 1 : 0);
    if (H.supersonic) {
      const from = H.carpetFrom && Math.hypot(h.x - H.carpetFrom.x, h.z - H.carpetFrom.z) < 40 ? H.carpetFrom : null;
      if (boomCarpet(h, 0.6, from) && (!stepSonic.rumble || uiTime - stepSonic.rumble > 0.5)) { stepSonic.rumble = uiTime; sfx('thump', 40); }
      H.carpetFrom = { x: h.x, z: h.z };
    } else H.carpetFrom = null;
  }
  function stepHeroPowers(dt) {
    const H = player.hero, h = player.human;
    if (!H.on) { H.charging = false; H.jumping = false; H.slam = false; H.slomo = false; H.slowLvl = 0; h.heroPose = null; H.aimOff = 0; return; }
    if (H.charging) { H.charge = Math.min(CHARGE_MAX, H.charge + dt); if (!heroCanAct() || (!h.grounded && !h.swim)) H.charging = false; }
    if (player.vehicle || seq || h.state === 'down') { H.jumping = false; H.slam = false; }
    if (H.landT > 0) H.landT -= dt;
    const moving = H.fly && Math.hypot(h.vx, h.vz) > 3 && flyFwd(h) > -Math.abs(flySide(h)) * 0.5 - 1;
    H.aimOff = (H.aimOff || 0) + ((moving ? 0.5 : 0) - (H.aimOff || 0)) * Math.min(1, dt * 5);
    h.heroPose = H.charging || H.flareCharge != null ? 'charge' : H.slam ? 'slam' : H.jumping || H.leap ? 'jump' : H.landT > 0 ? 'land' : null;
    h.poseK = H.charging ? H.charge / CHARGE_MAX : 1;
  }

  let pieces = [];
  function bloodBurst(x, y, z, n = 26) {
    for (let k = 0; k < n; k++) fx.push({ x, y, z, vx: (R() - 0.5) * 6, vy: R() * 5, vz: (R() - 0.5) * 6, life: 0.7 + R() * 0.5, max: 1.2, col: [0.6 + R() * 0.2, 0.02, 0.03], size: 0.16 + R() * 0.12, grav: 1 });
  }
  function sliceHuman(t, dx, dz) {
    if (t.remote) { netHit(t.remote, 'human', 999, dx * 6, dz * 6, 10, 'slice'); bloodBurst(t.x, t.y + 1, t.z); return; }
    if (!peds.includes(t)) return;
    if (!t.dead) crime(t.role === 'officer' ? Math.max(3, player.wanted) : Math.max(2, player.wanted), t.role === 'officer' ? 'OFFICER DOWN' : 'MURDER');
    peds = peds.filter((p) => p !== t);
    const down = t.state === 'down';
    const ax = down ? bodyAxis(t) : null;
    const at = (s2, hy) => (down ? [t.x + ax[0] * s2, t.y + 0.3, t.z + ax[1] * s2] : [t.x, t.y + hy, t.z]);
    const pitch0 = down ? -Math.PI / 2 : 0, spin0 = t.spin || 0;
    const kick = 2.5 + R() * 2;
    const base = { look: t.look, h: t.h, pitch: pitch0, roll: down ? spin0 : 0, life: 45, kind: 'human', headless: !!t.headless, lost: { ...(t.lost || {}) }, lostLow: { ...(t.lostLow || {}) }, rag: { ...(t.rag || {}) }, holes: [...(t.holes || [])] };
    const up = at(1.25, 1.25), lo = at(0.5, 0.5);
    pieces.push({ ...base, part: 'upper', lc: 1.25, r: 0.32, x: up[0], y: up[1], z: up[2], vx: t.vx * 0.5 + dx * kick, vy: down ? 2 : 3 + R() * 2, vz: t.vz * 0.5 + dz * kick, wp: (R() < 0.5 ? -1 : 1) * (2 + R() * 3), wr: (R() - 0.5) * 3 });
    pieces.push({ ...base, part: 'lower', lc: 0.5, r: 0.3, x: lo[0], y: lo[1], z: lo[2], vx: t.vx * 0.3 + dx * 0.5, vy: down ? 0.5 : 0.8, vz: t.vz * 0.3 + dz * 0.5, wp: (R() < 0.5 ? -1 : 1) * (1 + R() * 2), wr: (R() - 0.5) * 2 });
    bloodBurst(t.x, down ? t.y + 0.4 : t.y + 0.9, t.z, 34);
    sfx('punch'); sfx('swish');
    trimPieces();
  }
  function sliceVehicle(v, dx, dz) {
    if (v.remote) { netHit(v.remote, 'veh', 99999, 0, 0, 0, 'slice'); return; }
    if (v === player.vehicle || !vehicles.includes(v) || !vehHalves[v.type]) return;
    crime(v.driver === 'cop' ? Math.max(3, player.wanted) : v.driver === 'npc' ? Math.max(2, player.wanted) : 1, 'VEHICLE SLICED');
    vehicles = vehicles.filter((o) => o !== v);
    if (player.lastCar === v) player.lastCar = null;
    const fx2 = Math.sin(v.h), fz2 = Math.cos(v.h), off = v.spec.len / 4, cy = v.y + v.spec.hgt / 2;
    const base = { kind: 'veh', vType: v.type, color: v.dead ? DARK : v.color, h: v.h, pitch: v.pitch || 0, roll: v.roll || 0, life: 60, lcy: v.spec.hgt / 2, r: v.spec.hgt * 0.4 };
    const sep = 3 + R() * 2;
    pieces.push({ ...base, part: 'front', lcz: off, x: v.x + fx2 * off, y: cy, z: v.z + fz2 * off, vx: v.vx + fx2 * sep + dx * 2, vy: 3 + R() * 2, vz: v.vz + fz2 * sep + dz * 2, wp: 0.8 + R() * 0.8, wr: (R() - 0.5) * 1.5 });
    pieces.push({ ...base, part: 'back', lcz: -off, x: v.x - fx2 * off, y: cy, z: v.z - fz2 * off, vx: v.vx - fx2 * sep + dx * 2, vy: 2 + R() * 2, vz: v.vz - fz2 * sep + dz * 2, wp: -(0.8 + R() * 0.8), wr: (R() - 0.5) * 1.5 });
    for (let k = 0; k < 30; k++) { const t2 = (R() - 0.5) * v.spec.wid; fx.push({ x: v.x + fz2 * t2, y: cy + (R() - 0.5) * v.spec.hgt, z: v.z - fx2 * t2, vx: (R() - 0.5) * 6, vy: R() * 5, vz: (R() - 0.5) * 6, life: 0.5, max: 0.5, col: [1, 0.85, 0.4, 1], size: 0.18, grav: 1 }); }
    if (v.driver === 'npc' || v.driver === 'cop') bloodBurst(v.x, cy, v.z, 14);
    sfx('crash', 60); sfx('swish');
    trimPieces();
  }
  function stepPieces(dt) {
    for (let i = pieces.length - 1; i >= 0; i--) {
      const pc = pieces[i];
      pc.life -= dt;
      if (pc.life <= 0) { pieces.splice(i, 1); continue; }
      pc.vy -= Sim.GRAVITY * dt;
      pc.x += pc.vx * dt; pc.y += pc.vy * dt; pc.z += pc.vz * dt;
      pc.pitch += pc.wp * dt; pc.roll += pc.wr * dt;
      const wet = W.isWater(pc.x, pc.z), gh = wet ? -1.5 : W.groundAt(pc.x, pc.z);
      if (pc.y - pc.r <= gh) {
        pc.y = gh + pc.r;
        if (pc.vy < 0) pc.vy = -pc.vy * 0.25;
        if (Math.abs(pc.vy) < 1) pc.vy = 0;
        pc.vx *= Math.exp(-6 * dt); pc.vz *= Math.exp(-6 * dt);
        pc.wp *= Math.exp(-6 * dt); pc.wr *= Math.exp(-6 * dt);
        const want = pc.kind === 'human' ? Math.sign(Math.sin(pc.pitch) || 1) * Math.PI / 2 : clamp(wrapAngle(pc.pitch), -0.5, 0.5);
        pc.pitch += wrapAngle(want - pc.pitch) * Math.min(1, dt * 3);
        pc.roll += wrapAngle(0 - pc.roll) * Math.min(1, dt * (pc.kind === 'human' ? 1 : 3));
      }
    }
  }
  function drawHoles(base, holes) {
    for (const ho of holes) rd.draw(holeMesh, M4.mul(base, M4.trs(ho.x, ho.y, torsoZ(ho.y) * ho.side, ho.side < 0 ? Math.PI : 0, 0, 0, ho.r)));
  }
  function drawPieces() {
    for (const p0 of pieces) {
      if (Math.abs(p0.x - cam.x) > 220 || Math.abs(p0.z - cam.z) > 220) continue;
      const q = ip(p0), M = M4.trs(q.x, q.y, q.z, q.h, q.pitch, q.roll);
      if (p0.kind === 'gore') { if (Math.abs(p0.x - cam.x) < 120 && Math.abs(p0.z - cam.z) < 120) { const lk = p0.look; rd.draw(goreMesh[p0.g], M4.mul(M, M4.trs(0, 0, 0, 0, 0, 0, p0.s)), lk.shirt, lk.pants, lk.skin); } continue; }
      if (p0.kind === 'human') {
        const lk = p0.look, t1 = lk.shirt, t2 = lk.pants, t3 = lk.skin;
        const headMesh = (human.heads[lk.style || 0] || human.heads[0])[lk.hair || 0] || human.heads[0][0], lost = p0.lost || {};
        if (p0.part === 'head') {
          rd.draw(headMesh, M4.mul(M, M4.trs(0, -1.8, 0)), t1, t2, t3);
          rd.draw(stumpCap, M4.mul(M, M4.trs(0, -0.17, 0, 0, Math.PI)));
          continue;
        }
        const capM = p0.rag ? ragCap : stumpCap;
        if (p0.low) {
          const leg = p0.part.endsWith('Leg'), L = M4.mul(M, M4.trs(0, leg ? 0.23 : 0.16, 0));
          rd.draw(leg ? human.shin : human.foreArm, L, t1, t2, t3);
          rd.draw(capM, M4.mul(L, M4.trs(0, 0.02, 0)));
          continue;
        }
        if (p0.part === 'rArm' || p0.part === 'lArm') {
          const U = M4.mul(M, M4.trs(0, 0.33, 0));
          rd.draw(human.upperArm, U, t1, t2, t3); if (p0.upperOnly) rd.draw(capM, M4.mul(U, M4.trs(0, -0.3, 0, 0, Math.PI))); else rd.draw(human.foreArm, M4.mul(U, M4.trs(0, -0.32, 0, 0, -0.25)), t1, t2, t3);
          rd.draw(capM, M4.mul(U, M4.trs(0, 0.05, 0)));
          continue;
        }
        if (p0.part === 'rLeg' || p0.part === 'lLeg') {
          const T = M4.mul(M, M4.trs(0, 0.45, 0));
          rd.draw(human.thigh, T, t1, t2, t3); if (p0.upperOnly) rd.draw(capM, M4.mul(T, M4.trs(0, -0.44, 0, 0, Math.PI))); else rd.draw(human.shin, M4.mul(T, M4.trs(0, -0.46, 0, 0, 0.15)), t1, t2, t3);
          rd.draw(capM, M4.mul(T, M4.trs(0, 0.03, 0)));
          continue;
        }
        const base = M4.mul(M, M4.trs(0, -p0.lc, 0));
        if (p0.part === 'upper') {
          const pr = p0.rag || {}, pl = p0.lostLow || {};
          rd.draw(human.torso, base, t1, t2, t3);
          if (p0.holes) drawHoles(base, p0.holes);
          if (p0.headless) rd.draw(pr.head ? ragCap : cutCap, M4.mul(base, M4.trs(0, 1.62, 0)));
          else rd.draw(headMesh, base, t1, t2, t3);
          for (const [sx, k] of [[0.33, 'rArm'], [-0.33, 'lArm']]) {
            if (lost[k]) { rd.draw(pr[k] ? ragCap : stumpCap, M4.mul(base, M4.trs(sx, 1.6, 0, 0, 0, sx > 0 ? -1.3 : 1.3))); continue; }
            const U = M4.mul(base, M4.trs(sx, 1.58, 0, 0, 0.15)); rd.draw(human.upperArm, U, t1, t2, t3);
            if (pl[k]) rd.draw(pr[k] ? ragCap : stumpCap, M4.mul(U, M4.trs(0, -0.3, 0, 0, Math.PI))); else rd.draw(human.foreArm, M4.mul(U, M4.trs(0, -0.32, 0, 0, -0.3)), t1, t2, t3);
          }
          if (p0.gib) for (const sx of [0.11, -0.11]) rd.draw(stumpCap, M4.mul(base, M4.trs(sx, 0.83, 0, 0, Math.PI)));
          else rd.draw(cutCap, M4.mul(base, M4.trs(0, 0.83, 0)));
        } else {
          for (const [sx, k] of [[0.11, 'rLeg'], [-0.11, 'lLeg']]) {
            if (lost[k]) continue;
            const T = M4.mul(base, M4.trs(sx, 0.92, 0, 0, 0)); rd.draw(human.thigh, T, t1, t2, t3);
            if (p0.lostLow && p0.lostLow[k]) rd.draw(p0.rag && p0.rag[k] ? ragCap : stumpCap, M4.mul(T, M4.trs(0, -0.44, 0, 0, Math.PI))); else rd.draw(human.shin, M4.mul(T, M4.trs(0, -0.46, 0, 0, 0.1)), t1, t2, t3);
          }
          rd.draw(cutCap, M4.mul(base, M4.trs(0, 0.93, 0)));
        }
      } else {
        const base = M4.mul(M, M4.trs(0, -p0.lcy, -p0.lcz));
        rd.draw(vehHalves[p0.vType][p0.part === 'front' ? 0 : 1], base, p0.color, [0.3, 0.05, 0.05], [0.05, 0.08, 0.3]);
      }
    }
  }

  const LIMBS = ['rArm', 'lArm', 'rLeg', 'lLeg'];
  const LIMB_SEVER = { head: 50, rArm: 40, lArm: 40, rLeg: 55, lLeg: 55 };
  const ZONE_DMG = { head: 2.5, torso: 1, rArm: 0.6, lArm: 0.6, rLeg: 0.7, lLeg: 0.7 };
  const CUT_POWER = { knife: 0.85, pistol: 1, smg: 1, shotgun: 1.5, rifle: 1.3, sniper: 3, bullet: 1, car: 1, boom: 2, jet: 3, hero: 9, bat: 0.55, stomp: 1.3 };
  const CLEAN_CUT = new Set(['knife', 'car', 'slice', '']);
  const SHRED = new Set(['sniper', 'shotgun', 'boom', 'hero', 'jet']);
  const HEAD_POP = new Set(['pistol', 'smg', 'rifle', 'sniper', 'shotgun', 'bullet', 'jet', 'boom', 'bat', 'stomp', 'hero']);
  const WOUND = {
    pistol: { r: 0.05, exit: 0.35, er: 0.08 }, bullet: { r: 0.05, exit: 0.35, er: 0.08 }, smg: { r: 0.045, exit: 0.25, er: 0.07 },
    rifle: { r: 0.055, exit: 1, er: 0.1 }, sniper: { r: 0.07, exit: 1, er: 0.17, blow: 1 }, shotgun: { r: 0.045, exit: 0, er: 0.2 },
    knife: { r: 0.045, exit: 0, stab: 1 }, hero: { r: 0.16, exit: 1, er: 0.21, blow: 1 }, jet: { r: 0.15, exit: 1, er: 0.2, blow: 1 },
  };
  const LOW_JOINT = { rArm: [0.33, 1.26, 0], lArm: [-0.33, 1.26, 0], rLeg: [0.11, 0.46, 0], lLeg: [-0.11, 0.46, 0] };
  const LIMB_JOINT = { head: [0, 1.62, 0], rArm: [0.33, 1.58, 0], lArm: [-0.33, 1.58, 0], rLeg: [0.11, 0.92, 0], lLeg: [-0.11, 0.92, 0] };
  const crouchOf = (p) => p.crouchK || 0;
  const xfPoint = (M, v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
  function bodyMatrix(p) {
    if (p.state === 'down') return M4.trs(p.x, p.y + 0.3, p.z, p.h, -Math.PI / 2, p.spin || 0);
    return M4.trs(p.x, p.y - crouchOf(p) * 0.42, p.z, p.h, 0, 0);
  }
  function hitZone(p, x, y, z, dx = 0, dz = 0) {
    const ox = x - p.x, oz = z - p.z;
    if (p.state === 'down') {
      const a = p.h + (p.spin || 0), s = -ox * Math.sin(a) - oz * Math.cos(a), lat = ox * Math.cos(a) - oz * Math.sin(a);
      if (s > 1.5) return 'head';
      if (s < 0.9) return lat >= 0 ? 'rLeg' : 'lLeg';
      return Math.abs(lat) > 0.2 ? (lat >= 0 ? 'rArm' : 'lArm') : 'torso';
    }
    const c = Math.cos(p.h), s = Math.sin(p.h), lat = ox * c - oz * s, hy = y - p.y + crouchOf(p) * 0.42;
    const side = dx * c - dz * s, sideOn = Math.abs(side) > 0.7 * (Math.hypot(dx, dz) || 1);
    if (hy > 1.62) return Math.abs(lat) < 0.24 ? 'head' : lat >= 0 ? 'rArm' : 'lArm';
    if (hy < 0.9) return lat >= 0 ? 'rLeg' : 'lLeg';
    if (Math.abs(lat) > 0.22) return lat >= 0 ? 'rArm' : 'lArm';
    if (sideOn && R() < 0.55) return side < 0 ? 'rArm' : 'lArm';
    return 'torso';
  }
  const hasLimb = (p, part) => !(p.lost && p.lost[part]) && !(part === 'head' && p.headless);
  const hasHand = (p, part) => hasLimb(p, part) && !(p.lostLow && p.lostLow[part]);
  const canPunch = (p) => hasHand(p, 'rArm') || hasHand(p, 'lArm');
  const toLocal = (M, v) => { const d0 = v[0] - M[12], d1 = v[1] - M[13], d2 = v[2] - M[14]; return [M[0] * d0 + M[1] * d1 + M[2] * d2, M[4] * d0 + M[5] * d1 + M[6] * d2, M[8] * d0 + M[9] * d1 + M[10] * d2]; };
  const torsoZ = (y) => (y > 1.47 ? 0.137 : 0.121 + clamp((y - 0.95) / 0.57, 0, 1) * 0.02) + 0.006;
  function limbLow(p, part, y) {
    if (part === 'head' || y == null || p.state === 'down') return R() < 0.5;
    const hy = y - p.y + crouchOf(p) * 0.42;
    return part.endsWith('Arm') ? hy < 1.27 : hy < 0.47;
  }
  function trimPieces(max = 260) {
    let over = pieces.length - max;
    if (over <= 0) return;
    for (let i = 0; i < pieces.length && over > 0;) { if (pieces[i].kind === 'gore') { pieces.splice(i, 1); over--; } else i++; }
    if (over > 0) pieces.splice(0, over);
  }
  function goreChunks(look, x, y, z, n, vx = 0, vz = 0, kinds = [0, 1, 2], sp = 4) {
    if (Math.abs(x - cam.x) > 160 || Math.abs(z - cam.z) > 160) return;
    for (let k = 0; k < n; k++) {
      const sz = 0.08 + R() * 0.09;
      pieces.push({ kind: 'gore', g: pick(kinds), s: sz, look, h: R() * 6.28, pitch: R() * 6.28, roll: R() * 6.28, life: 25 + R() * 10, r: sz * 0.4, x: x + (R() - 0.5) * 0.2, y, z: z + (R() - 0.5) * 0.2, vx: vx + (R() - 0.5) * sp, vy: 2 + R() * sp, vz: vz + (R() - 0.5) * sp, wp: (R() - 0.5) * 14, wr: (R() - 0.5) * 14 });
    }
    trimPieces();
  }
  function popHead(p, J, dx = 0, dz = 0) {
    headGoreFx(J);
    goreChunks(p.look, J[0], J[1], J[2], 8, dx * 3, dz * 3, [3, 3, 4, 1, 2], 6);
  }
  function addHoleLocal(p, x, y, side, r) {
    const hs = p.holes || (p.holes = []);
    const w = 0.2 + clamp((y - 0.95) / 0.57, 0, 1) * 0.06 - r * 0.5;
    hs.push({ x: clamp(x, -w, w), y: clamp(y, 0.96 + r * 0.5, 1.6 - r * 0.5), side, r });
    if (hs.length > 16) hs.shift();
    p.bleed = Math.min((p.bleed || 0) + 0.06 + r * 1.6, 4); p.bleedT = Math.max(p.bleedT || 0, 5 + R() * 3);
  }
  function addWound(p, what, pt, dir, close) {
    const Wd = WOUND[what];
    if (!Wd || !pt || !p || p.remote || p === player.human) return;
    const M = bodyMatrix(p), L = toLocal(M, pt);
    const dl = dir ? Math.hypot(dir[0], dir[1] || 0, dir[2]) || 1 : 1;
    const dzl = dir ? (M[8] * dir[0] + M[9] * (dir[1] || 0) + M[10] * dir[2]) / dl : -Math.sign(L[2] || 1);
    const dxl = dir ? (M[0] * dir[0] + M[1] * (dir[1] || 0) + M[2] * dir[2]) / dl : 0;
    const side = dzl > 0 ? -1 : 1, big = what === 'shotgun' && close;
    addHoleLocal(p, L[0], L[1], side, big ? 0.075 : Wd.r);
    const exit = big || R() < Wd.exit;
    if (exit && !(big && p.blowAt === simTime)) {
      const ex = L[0] + dxl * 0.25 + (R() - 0.5) * 0.04, ey = L[1] + (R() - 0.5) * 0.06, er = big ? Wd.er : Wd.er * (0.8 + R() * 0.4);
      addHoleLocal(p, ex, ey, -side, er);
      const E = xfPoint(M, [ex, ey, torsoZ(ey) * -side]), ox = M[8] * -side, oz = M[10] * -side, sp = 3 + er * 30;
      for (let k = 0; k < 14 + er * 120; k++) fx.push({ x: E[0], y: E[1], z: E[2], vx: ox * sp * (0.4 + R()) + (R() - 0.5) * 2, vy: (R() - 0.3) * 3, vz: oz * sp * (0.4 + R()) + (R() - 0.5) * 2, life: 0.6 + R() * 0.5, max: 1.1, col: [0.5 + R() * 0.3, 0.02, 0.03], size: 0.1 + R() * 0.12, grav: 1 });
      if ((Wd.blow || big) && p.blowAt !== simTime) { p.blowAt = simTime; goreChunks(p.look, E[0], E[1], E[2], big ? 6 : 4, ox * 5, oz * 5, [0, 1, 2], 4); }
    }
  }
  function limbPiece(p, part, J, vx, vy, vz, low = false, rag = false) {
    const r = part === 'head' ? 0.2 : part.endsWith('Leg') ? 0.1 : 0.08;
    pieces.push({ kind: 'human', part, low, rag, look: p.look, h: p.h, pitch: p.state === 'down' ? -Math.PI / 2 : 0, roll: 0, life: 45, r, x: J[0], y: J[1], z: J[2], vx, vy, vz, wp: (R() < 0.5 ? -1 : 1) * (3 + R() * 5), wr: (R() - 0.5) * 6 });
  }
  function severLimb(p, part, dx = 0, dz = 0, how = '', low = false) {
    if (!p || p.remote || p === player.human || !hasLimb(p, part)) return false;
    const hadLow = !!(p.lostLow && p.lostLow[part]);
    if (part === 'head' || hadLow) low = false;
    const blow = !CLEAN_CUT.has(how);
    const lost = p.lost || (p.lost = {});
    if (low) (p.lostLow || (p.lostLow = {}))[part] = true; else lost[part] = true;
    (p.rag || (p.rag = {}))[part] = blow;
    const J = xfPoint(bodyMatrix(p), low ? LOW_JOINT[part] : LIMB_JOINT[part]);
    const dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
    const kick = how === 'boom' || how === 'hero' ? 6 + R() * 6 : how === 'car' ? 5 + R() * 3 : blow ? 3 + R() * 3 : 1.5 + R() * 2.5;
    const vx = ux * kick + (R() - 0.5) * 2, vz = uz * kick + (R() - 0.5) * 2, vy = (how === 'boom' || how === 'hero' ? 5 : 2) + R() * 3;
    if (part === 'head') {
      p.headless = true;
      if (blow || how === 'pop') popHead(p, [J[0], J[1] + 0.2, J[2]], ux, uz);
      else limbPiece(p, 'head', [J[0], J[1] + 0.2, J[2]], vx, vy + 1, vz);
      if (!p.dead) { p.hp = 0; killPed(p); }
    } else if (blow && (SHRED.has(how) || how === 'bat' || R() < 0.5)) {
      goreChunks(p.look, J[0], J[1], J[2], low ? 4 : 6, ux * 3, uz * 3, part.endsWith('Arm') ? [0, 1, 2, 1] : [0, 2, 0, 1], 4.5);
      if (!low && !hadLow && R() < 0.4) limbPiece(p, part, J, vx, vy, vz, true, true);
    } else { limbPiece(p, part, J, vx, vy, vz, low, blow); if (hadLow) pieces[pieces.length - 1].upperOnly = true; }
    p.bleed = (p.bleed || 0) + (part === 'head' ? 2 : low ? 0.6 : 1);
    p.bleedT = Math.max(p.bleedT || 0, 5 + R() * 4);
    bloodBurst(J[0], J[1], J[2], how === 'pop' ? 8 : blow ? 30 : 22);
    if (part.endsWith('Leg') && !p.dead) {
      p.legless = true;
      if (p.state !== 'down') Sim.knockDown(p, ux * 1.5, uz * 1.5, 3);
      p.down = 1e6;
    }
    if (part === 'rArm' || !canPunch(p)) { p.disarmed = true; p.npcAtk = null; }
    if (p.ai) p.ai.panic = 8;
    sfx('crunch'); sfx('punch');
    if (blow) sfx('splash');
    trimPieces();
    return true;
  }
  function gibHuman(p, dx, dz) {
    if (!peds.includes(p)) return;
    for (const part of LIMBS) severLimb(p, part, dx + (R() - 0.5) * 6, dz + (R() - 0.5) * 6, 'boom');
    severLimb(p, 'head', dx, dz, R() < 0.5 ? 'pop' : 'boom');
    peds = peds.filter((o) => o !== p);
    const M = bodyMatrix(p), C = xfPoint(M, [0, 1.25, 0]);
    for (let k = 0; k < 4; k++) addHoleLocal(p, (R() - 0.5) * 0.3, 1.05 + R() * 0.4, R() < 0.5 ? 1 : -1, 0.08 + R() * 0.08);
    pieces.push({ kind: 'human', part: 'upper', lc: 1.25, r: 0.32, look: p.look, h: p.h, pitch: p.state === 'down' ? -Math.PI / 2 : 0, roll: 0, life: 45, headless: true, gib: true, lost: { ...p.lost }, lostLow: { ...(p.lostLow || {}) }, rag: { ...(p.rag || {}) }, holes: [...p.holes], x: C[0], y: C[1], z: C[2], vx: dx * 0.8, vy: 4 + R() * 3, vz: dz * 0.8, wp: (R() < 0.5 ? -1 : 1) * (3 + R() * 3), wr: (R() - 0.5) * 4 });
    goreChunks(p.look, C[0], C[1], C[2], 10, dx * 0.6, dz * 0.6, [0, 1, 2, 0, 1], 7);
    bloodBurst(C[0], C[1], C[2], 40);
  }
  function stepBleeding(p, dt) {
    if (!p.bleed || !(p.bleedT > 0)) return;
    p.bleedT -= dt;
    if (p.legless && !p.dead && p.bleedT < 1) p.bleedT = 1;
    if (!p.dead) { p.hp -= p.bleed * 3.5 * dt; if (p.hp <= 0) killPed(p); }
    if (Math.abs(p.x - cam.x) > 90 || Math.abs(p.z - cam.z) > 90 || R() > dt * 26) return;
    const parts = [...['head', ...LIMBS].filter((k) => p.lost && p.lost[k]), ...LIMBS.filter((k) => p.lostLow && p.lostLow[k] && !(p.lost && p.lost[k])).map((k) => 'low' + k)], nh = p.holes ? p.holes.length : 0;
    const M = bodyMatrix(p), k = clamp(p.bleedT / 4, 0.3, 1);
    if (nh && (!parts.length || R() < 0.5)) {
      const ho = pick(p.holes), J = xfPoint(M, [ho.x, ho.y, torsoZ(ho.y) * ho.side]), sp = (0.8 + ho.r * 10) * k;
      fx.push({ x: J[0], y: J[1], z: J[2], vx: M[8] * ho.side * sp + (R() - 0.5) * 0.4, vy: 0.3 + R() * 0.6, vz: M[10] * ho.side * sp + (R() - 0.5) * 0.4, life: 0.6, max: 0.6, col: [0.5 + R() * 0.2, 0.02, 0.03], size: 0.08 + ho.r * 0.8, grav: 1 });
      return;
    }
    const part0 = pick(parts);
    if (!part0) return;
    const part = part0.startsWith('low') ? part0.slice(3) : part0, J = xfPoint(M, part0.startsWith('low') ? LOW_JOINT[part] : LIMB_JOINT[part]);
    const ox = J[0] - xfPoint(M, [0, 1.2, 0])[0], oz = J[2] - xfPoint(M, [0, 1.2, 0])[2], ol = Math.hypot(ox, oz) || 1;
    fx.push({ x: J[0], y: J[1], z: J[2], vx: (ox / ol) * 1.6 * k + (R() - 0.5) * 0.6, vy: (part === 'head' ? 3.5 : 1.5) * k + R(), vz: (oz / ol) * 1.6 * k + (R() - 0.5) * 0.6, life: 0.7, max: 0.7, col: [0.55 + R() * 0.2, 0.02, 0.03], size: 0.12 + R() * 0.08, grav: 1 });
  }

  function grabbing() { return player.hero.grab && player.hero.grab.p; }
  function grabMode() { return player.hero.on && player.hero.capsGrab && !player.vehicle; }
  function grabTarget() {
    const t = laserTrace().hit;
    if (!t.ref || t.ref.remote || t.t > 30) return null;
    if (t.kind === 'human' && peds.includes(t.ref)) return t.ref;
    if (t.kind === 'vehicle' && vehicles.includes(t.ref) && t.ref !== player.vehicle && !t.ref.sinking) return t.ref;
    return null;
  }
  function carrying() { return player.hero.carry && player.hero.carry.v; }
  function carryPoint(v) {
    const h = player.human, S = heroScale(h);
    return { x: h.x, y: h.y + 2.45 * S + v.spec.hgt * 0.15, z: h.z };
  }
  function startCarry(v) {
    const H = player.hero, h = player.human;
    if (v.driver === 'npc' || v.driver === 'cop') { if (v.ai) v.ai = null; v.siren = false; }
    v.held = true; v.grounded = false; v.vx = v.vz = v.vy = 0; v.spd = 0; v.thr = 0;
    H.carry = { v, yank: 0, from: { x: v.x, y: v.y, z: v.z, h: v.h }, crushT: -1 };
    crime(v.driver === 'cop' ? Math.max(2, player.wanted) : 1, v.driver === 'cop' ? 'ASSAULTING AN OFFICER' : 'VANDALISM');
    sfx('crash', 25);
  }
  function killOccupant(v) {
    if (v.driver === 'npc' || v.driver === 'cop' || v.driver === 'army') {
      crime(v.driver !== 'npc' ? Math.max(3, player.wanted) : Math.max(2, player.wanted), v.driver === 'army' ? 'SOLDIER DOWN' : v.driver === 'cop' ? 'OFFICER DOWN' : 'MURDER');
      bloodBurst(v.x, v.y + 1, v.z, 18);
      v.driver = null; v.ai = null; v.siren = false;
    }
  }
  function startCrush() {
    const c = player.hero.carry;
    if (!c || c.crushT >= 0 || c.v.crush >= 1 || c.yank < 1) return;
    c.crushT = 0; sfx('crash', 50);
  }
  function releaseCarry(vx = 0, vy = 0, vz = 0, thrown = false) {
    const c = player.hero.carry;
    if (!c) return;
    player.hero.carry = null;
    const v = c.v;
    v.held = false; v.grounded = false; v.vx = vx; v.vz = vz; v.vy = vy; v.spd = Math.hypot(vx, vz);
    v.thrown = thrown ? 4 : 0; v.lastHitByPlayer = simTime; v.landed = false;
    if (v.spec.air) { v.fp = 0; v.roll = 0; }
  }
  function throwCarry() {
    const c = player.hero.carry;
    if (!c || c.yank < 1) return;
    const v = c.v, aim = laserTrace().hit;
    const dx = aim.x - v.x, dy = aim.y - v.y, dz = aim.z - v.z, d = Math.hypot(dx, dz) || 1, sp = 32, tf = d / sp;
    const vy = clamp((dy + 0.5 * Sim.GRAVITY * tf * tf) / Math.max(0.05, tf), -30, 35);
    releaseCarry((dx / d) * sp, vy, (dz / d) * sp, true);
    v.rammedAt = simTime;
    sfx('swish'); sfx('thump', 30);
  }
  function stepCarry(dt) {
    const H = player.hero, h = player.human, c = H.carry;
    if (!c) return;
    const v = c.v;
    if (!vehicles.includes(v) || !H.on || !H.capsGrab || player.vehicle || seq || h.state === 'down') { releaseCarry(); return; }
    c.yank = Math.min(1, c.yank + dt / 0.3);
    const k = c.yank * c.yank * (3 - 2 * c.yank), cp = carryPoint(v);
    v.x = c.from.x + (cp.x - c.from.x) * k; v.y = c.from.y + (cp.y - c.from.y) * k; v.z = c.from.z + (cp.z - c.from.z) * k;
    v.h = c.from.h + wrapAngle(h.h + Math.PI / 2 - c.from.h) * k; v.pitch = 0; v.roll = 0;
    v.vx = h.vx; v.vz = h.vz; v.vy = 0; v.grounded = false;
    if (c.crushT >= 0 && (v.crush || 0) < 1) {
      c.crushT += dt;
      v.crush = Math.min(1, c.crushT / 0.7);
      if (R() < dt * 14) sfx('crunch', 0.6);
      if (R() < dt * 30) sparks(v.x + (R() - 0.5) * v.spec.wid, v.y + (R() - 0.5) * v.spec.hgt, v.z + (R() - 0.5) * v.spec.wid, [1, 0.8, 0.3, 1], 2);
      if (v.crush >= 1) { killOccupant(v); v.dead = true; v.health = -999; v.burning = 0; v.siren = false; sfx('crash', 60); cam.shake = Math.max(cam.shake || 0, 0.25); }
    }
  }
  const RAM_MIN = 6;
  function segDist2D(ax, az, bx, bz, px, pz) {
    const sx = bx - ax, sz = bz - az, L2 = sx * sx + sz * sz;
    const t = L2 > 1e-6 ? clamp(((px - ax) * sx + (pz - az) * sz) / L2, 0, 1) : 1;
    return Math.hypot(px - (ax + sx * t), pz - (az + sz * t));
  }
  function stepHeroRam() {
    const H = player.hero, h = player.human, last = stepHeroRam.last;
    stepHeroRam.last = { x: h.x, y: h.y, z: h.z };
    if (!H.on || player.vehicle || seq || h.state === 'down' || !last) return;
    const mx = h.x - last.x, mz = h.z - last.z;
    if (Math.hypot(mx, mz) > 12) return;
    const speed = Math.hypot(h.vx, h.vz, h.fly ? h.vy || 0 : 0);
    if (speed < RAM_MIN) return;
    const hd = Math.hypot(h.vx, h.vz) || 1, dx = h.vx / hd, dz = h.vz / hd, S = heroScale(h);
    const climb = h.fly ? clamp((h.vy || 0) / Math.max(1, speed), -1, 1) : 0;
    let hitAny = false;
    for (const p of [...peds, ...remoteHumans()]) {
      if (p.held || p === grabbing() || (p.ramCd || 0) > simTime) continue;
      if (Math.abs(p.y - h.y) > 1.8 * S) continue;
      if (segDist2D(last.x, last.z, h.x, h.z, p.x, p.z) > 0.4 * S + 0.35) continue;
      p.ramCd = simTime + 0.6;
      const sx = p.x - h.x, sz = p.z - h.z, sd = Math.hypot(sx, sz) || 1, side = (sx / sd) * -dz + (sz / sd) * dx;
      const tv = Math.min(70, speed * 1.2 + 3), lift = clamp(3 + speed * 0.35 + climb * speed * 0.5, 2, 28);
      const vx = dx * tv + -dz * side * speed * 0.25, vz = dz * tv + dx * side * speed * 0.25, dmg = speed * 3.2;
      if (p.remote) { netHit(p.remote, 'human', dmg, vx, vz, Math.min(30, speed), 'ram'); hitAny = true; continue; }
      if (player.kick && player.kick.target === p) player.kick = null;
      Sim.knockDown(p, vx, vz, speed);
      p.vy = lift; p.spinRate = (R() < 0.5 ? -1 : 1) * (5 + speed * 0.4);
      if (!p.dead) { p.hp -= dmg; if (p.hp <= 0) killPed(p); }
      if (p.ai) p.ai.panic = 6;
      if (speed > 25) bloodBurst(p.x, p.y + 1, p.z, 10);
      crime(p.role === 'officer' ? Math.max(2, player.wanted) : 1, p.role === 'officer' ? 'ASSAULTING AN OFFICER' : 'ASSAULT');
      sfx('punch'); sfx('thump', speed);
      hitAny = true;
    }
    for (const v of [...vehicles, ...remoteVehicles()]) {
      if (v.held || v === player.vehicle || (v.ramCd || 0) > simTime || v.sinking > 0) continue;
      if (v.spec.air && !v.grounded) continue;
      if (h.y > v.y + v.spec.hgt + 0.2 || h.y + 2 * S < v.y) continue;
      if (Math.abs(v.x - h.x) > v.spec.len + 3 || Math.abs(v.z - h.z) > v.spec.len + 3) continue;
      const cs = v.remote ? [{ x: v.x, z: v.z, r: v.spec.wid / 2 }] : Sim.circles(v);
      if (!cs.some((c) => segDist2D(last.x, last.z, h.x, h.z, c.x, c.z) < c.r + 0.4 * S)) continue;
      v.ramCd = simTime + 0.5;
      const dmg = speed * speed * 0.4;
      if (v.remote) { netHit(v.remote, 'veh', dmg, 0, 0, 0, 'ram'); hitAny = true; continue; }
      const m = v.spec.mass, tv = Math.min(140, speed * 0.95 / Math.sqrt(m));
      v.vx = dx * tv; v.vz = dz * tv;
      if (!v.spec.air) { v.vy = clamp((2 + speed * 0.22 + climb * speed * 0.4) / Math.sqrt(m), 0, 22); v.grounded = false; v.launchRamp = -1; }
      v.rammedAt = simTime;
      if (!(player.cheats.god && v === player.vehicle)) v.health -= dmg;
      v.lastHitByPlayer = simTime;
      if (speed >= 30) v.thrown = 4;
      if (v.health <= 0 && !v.burning) v.burning = 0.001;
      if (v.driver === 'npc' && v.ai) v.ai.cruise = 20;
      if (v.driver === 'cop') crime(Math.max(2, player.wanted), 'ASSAULTING AN OFFICER'); else crime(1, 'VANDALISM');
      sparks(h.x + dx * 0.6, h.y + 1, h.z + dz * 0.6, [1, 0.8, 0.3, 1], 8);
      sfx('crash', Math.min(60, 10 + speed)); cam.shake = Math.max(cam.shake || 0, Math.min(0.6, speed * 0.008));
      hitAny = true;
    }
    if (hitAny) alertPeds(h.x, h.z, 40);
  }
  function stepThrownVehicles() {
    for (const v of vehicles) {
      if (!v.thrown || v.held) continue;
      v.thrown -= 1 / 60;
      if (v.grounded || v.impact > 5 || v.sinking > 0 || v.thrown <= 0) {
        const fast = Math.hypot(v.vx, v.vz) > 6 || v.impact > 5;
        v.thrown = 0;
        if (!v.dead && fast) { killOccupant(v); v.lastHitByPlayer = simTime; v.health = -999; explode(v); }
        else if (fast) { sfx('crash', 50); sparks(v.x, v.y + 0.5, v.z, [1, 0.8, 0.3, 1], 12); }
      }
    }
  }
  const NECK_Y = 1.64;
  function handPoint() {
    const h = player.human, S = heroScale(h), fx = Math.sin(h.h), fz = Math.cos(h.h), lx = Math.cos(h.h), lz = -Math.sin(h.h);
    const a = -2.05, L = 0.64, pt = flyPitch(h);
    const by = (1.58 - L * Math.cos(a)) * S, bz = (-L * Math.sin(a)) * S, hs = shoulderX() * S;
    const hy = by * Math.cos(pt) - bz * Math.sin(pt), hf = by * Math.sin(pt) + bz * Math.cos(pt);
    return { x: h.x + lx * hs + fx * hf, y: h.y + hy, z: h.z + lz * hs + fz * hf };
  }
  function holdPoint() {
    const h = player.human, hp = handPoint(), fx = Math.sin(h.h), fz = Math.cos(h.h);
    return { x: hp.x + fx * 0.09, y: hp.y - NECK_Y, z: hp.z + fz * 0.09 };
  }
  function startGrab() {
    const H = player.hero, h = player.human;
    if (!heroCanAct() || grabbing()) return;
    const t = grabTarget();
    if (!t) { sfx('swish'); return; }
    if (t.kind === 'vehicle') { if (!carrying()) startCarry(t); return; }
    if (carrying()) return;
    if (player.kick && player.kick.target === t) player.kick = null;
    t.held = true; t.state = 'walk'; t.grounded = false; t.vx = t.vz = t.vy = 0; t.chokeT = 0; t.burnT = t.burnT || 0;
    if (t.ai) t.ai.panic = 8;
    H.grab = { p: t, yank: 0, from: { x: t.x, y: t.y, z: t.z }, choke: false, sw: [0, 0], swv: [0, 0] };
    h.h = Math.atan2(t.x - h.x, t.z - h.z);
    if (!t.dead) crime(t.role === 'officer' ? Math.max(2, player.wanted) : 1, t.role === 'officer' ? 'ASSAULTING AN OFFICER' : 'ASSAULT');
    sfx('punch');
  }
  function releaseGrab(vx = 0, vy = 0, vz = 0, thrown = false) {
    const H = player.hero, t = grabbing();
    if (!t) return;
    H.grab = null;
    t.held = false; t.swP = 0; t.swR = 0;
    Sim.knockDown(t, vx, vz, 2);
    t.vx = vx; t.vz = vz; t.vy = vy; t.fallT = 0.2;
    t.down = t.dead ? 1e9 : 4;
    t.thrown = thrown ? 3 : 0; t.prevSp = Math.hypot(vx, vy, vz);
    t.spinRate = thrown ? (R() < 0.5 ? -1 : 1) * (4 + R() * 4) : 0;
  }
  function throwGrab() {
    const t = grabbing();
    if (!t) return;
    const h = player.human, aim0 = laserTrace().hit;
    h.h = Math.atan2(aim0.x - h.x, aim0.z - h.z);
    const hp = holdPoint(), aim = aim0;
    let dx = aim.x - hp.x, dy = aim.y - (hp.y + 1.2), dz = aim.z - hp.z;
    const d = Math.hypot(dx, dz) || 1, sp = 38;
    const tFly = d / sp;
    const vy = clamp((dy + 0.5 * Sim.GRAVITY * tFly * tFly) / Math.max(0.05, tFly), -40, 40);
    releaseGrab((dx / d) * sp, vy, (dz / d) * sp, true);
    sfx('swish'); sfx('thump', 20);
  }
  function hurtHeld(t, dmg, why) {
    if (t.dead) return;
    t.hp -= dmg;
    if (t.hp <= 0) { t.dead = true; t.deadAt = simTime; crime(t.role === 'officer' ? Math.max(2, player.wanted) : Math.max(2, player.wanted), t.role === 'officer' ? 'OFFICER DOWN' : 'MURDER'); }
  }
  function stepGrab(dt) {
    const H = player.hero, h = player.human, g = H.grab;
    if (!g) return;
    const t = g.p;
    if (!peds.includes(t) || !H.on || !H.capsGrab || player.vehicle || seq || h.state === 'down') { releaseGrab(); return; }
    g.yank = Math.min(1, g.yank + dt / 0.22);
    const hp = holdPoint(), k = g.yank * g.yank * (3 - 2 * g.yank);
    t.x = g.from.x + (hp.x - g.from.x) * k; t.y = g.from.y + (hp.y - g.from.y) * k; t.z = g.from.z + (hp.z - g.from.z) * k;
    t.h = h.h + Math.PI; t.vx = h.vx; t.vz = h.vz; t.vy = 0; t.state = 'walk'; t.grounded = false; t.swim = false;
    {
      let tx = -h.vx * 0.03, tz = -h.vz * 0.03; const tl = Math.hypot(tx, tz); if (tl > 1.25) { tx *= 1.25 / tl; tz *= 1.25 / tl; }
      g.swv[0] += ((tx - g.sw[0]) * 28 - g.swv[0] * 3.2) * dt; g.swv[1] += ((tz - g.sw[1]) * 28 - g.swv[1] * 3.2) * dt;
      g.sw[0] += g.swv[0] * dt; g.sw[1] += g.swv[1] * dt;
      const vf = [Math.sin(t.h), Math.cos(t.h)], vl = [Math.cos(t.h), -Math.sin(t.h)];
      t.swP = -(g.sw[0] * vf[0] + g.sw[1] * vf[1]); t.swR = g.sw[0] * vl[0] + g.sw[1] * vl[1];
    }
    if (g.choke && !t.dead && !t.neckSnapped) {
      g.chokeT = (g.chokeT || 0) + dt;
      if (g.chokeT >= 1) {
        t.neckSnapped = true; t.snapT = 0; hurtHeld(t, 9999, 'snap'); g.choke = false;
        sfx('snap'); cam.shake = Math.max(cam.shake || 0, 0.2);
      } else if (R() < dt * 5) sfx('punch', 0.4);
    }
    if (t.neckSnapped) t.snapT = Math.min(1, (t.snapT || 0) + dt * 9);
    t.burning = H.on && keys.KeyZ && g.yank >= 1 && !t.headless;
    if (t.burning) {
      t.burnT = (t.burnT || 0) + dt;
      hurtHeld(t, 130 * dt, 'burn');
      const head = [t.x, t.y + NECK_Y + 0.2, t.z];
      if (t.burnT > 5) { explodeHead(t, head); H.burnBeamEnd = null; return; }
      if (R() < dt * 50) fx.push({ x: head[0] + (R() - 0.5) * 0.3, y: head[1] + (R() - 0.3) * 0.3, z: head[2] + (R() - 0.5) * 0.3, vx: (R() - 0.5), vy: 1.5 + R() * 2, vz: (R() - 0.5), life: 0.5, max: 0.5, col: R() < 0.6 ? [1, 0.45 + R() * 0.4, 0.1, 1] : [0.3, 0.3, 0.32], size: 0.18, grav: 0 });
      H.burnBeamEnd = head;
      H.laserFxT -= dt; if (H.laserFxT <= 0) { H.laserFxT = 0.1; netFx('laser', eyeOf(h, h), head, 'burn'); }
    } else H.burnBeamEnd = null;
  }
  function explodeHead(t, head) {
    t.headless = true; t.burning = false;
    if (!t.dead) hurtHeld(t, 9999, 'burn');
    headGoreFx(head);
  }
  function headGoreFx(head) {
    for (let k = 0; k < 90; k++) { const a = R() * Math.PI * 2, e = R() * 1.2 - 0.2, sp = 4 + R() * 9; fx.push({ x: head[0], y: head[1], z: head[2], vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 2, vz: Math.sin(a) * Math.cos(e) * sp, life: 0.8 + R() * 0.8, max: 1.6, col: [0.55 + R() * 0.3, 0.02, 0.03], size: 0.14 + R() * 0.16, grav: 1 }); }
    for (let k = 0; k < 14; k++) fx.push({ x: head[0], y: head[1], z: head[2], vx: (R() - 0.5) * 9, vy: 3 + R() * 6, vz: (R() - 0.5) * 9, life: 1.4, max: 1.4, col: [0.4, 0.03, 0.04], size: 0.28, grav: 1 });
    for (let k = 0; k < 10; k++) fx.push({ x: head[0], y: head[1], z: head[2], vx: (R() - 0.5) * 2, vy: 1 + R() * 2, vz: (R() - 0.5) * 2, life: 1.2, max: 1.2, col: [0.3, 0.3, 0.32], size: 0.5, grav: 0 });
    sfx('crash', 60); sfx('punch'); sfx('splash');
    cam.shake = Math.max(cam.shake || 0, 0.35);
  }
  function splashFx(x, z, power) {
    const n = Math.round(10 + Math.min(40, power * 1.2));
    for (let k = 0; k < n; k++) fx.push({ x: x + (R() - 0.5) * 1.5, y: -0.4, z: z + (R() - 0.5) * 1.5, vx: (R() - 0.5) * (3 + power * 0.15), vy: 3 + R() * (3 + power * 0.25), vz: (R() - 0.5) * (3 + power * 0.15), life: 0.9, max: 0.9, col: [0.8, 0.9, 1], size: 0.3 + R() * 0.3, grav: 1 });
    sfx('splash');
  }
  function hurtPedBy(o, dmg) { if (!o.dead) { o.hp -= dmg; if (o.hp <= 0) killPed(o); } if (o.ai) o.ai.panic = 6; }
  function stepThrown(dt) {
    if (dt <= 0) return;
    const h = player.human, hero = player.hero.on;
    for (const p of peds) {
      if (p.held) { p.prevH = 0; p.prevVy = 0; continue; }
      if (p.thrown > 0) p.thrown -= dt;
      const wet = W.isWater(p.x, p.z);
      if (wet && !p.wetFx && p.y < 0.2) { const sp = Math.hypot(p.vx, p.vy, p.vz); if (sp > 5) splashFx(p.x, p.z, sp); }
      p.wetFx = wet && p.y < 0.2;
      if (p.state !== 'down') { p.prevH = 0; p.prevVy = 0; continue; }
      const hs = Math.hypot(p.vx, p.vz), sp3 = Math.hypot(hs, p.vy);
      const wallHit = p.wallHit || 0; p.wallHit = 0;
      if (wallHit > 8) {
        hurtPedBy(p, 20 + wallHit * 2.5); sfx('thump', Math.min(40, wallHit)); bloodBurst(p.x, p.y + 0.6, p.z, Math.round(4 + wallHit * 0.3)); p.thrown = 0;
        if (wallHit > 15) cam.shake = Math.max(cam.shake || 0, 0.12);
      } else if ((p.prevVy || 0) < -16 && p.vy === 0 && !wet) {
        hurtPedBy(p, (-p.prevVy - 16) * 4); sfx('thump', 20); if (p.prevVy < -25) bloodBurst(p.x, p.y + 0.2, p.z, 8);
      }
      p.prevH = hs; p.prevVy = p.vy;
      if (sp3 < 7) continue;
      for (const o of peds) {
        if (o === p || o.held || (o.impCd || 0) > simTime) continue;
        if (Math.abs(o.x - p.x) > 0.9 || Math.abs(o.z - p.z) > 0.9 || Math.abs(o.y - p.y) > 1.6) continue;
        o.impCd = simTime + 0.4;
        Sim.knockDown(o, p.vx * 0.6, p.vz * 0.6, sp3 * 0.6); o.vy = Math.max(o.vy, 2 + sp3 * 0.1);
        hurtPedBy(o, 12 + sp3 * 1.5);
        p.vx *= 0.6; p.vz *= 0.6;
        sfx('thump', Math.min(40, sp3)); if (sp3 > 20) bloodBurst(o.x, o.y + 1, o.z, 6);
      }
      if (!player.vehicle && !hero && h.state !== 'down' && (h.impCd || 0) <= simTime && !(simTime - (p.meleeBy || -9) < 0.8) && Math.abs(h.x - p.x) < 0.9 && Math.abs(h.z - p.z) < 0.9 && Math.abs(h.y - p.y) < 1.6) {
        h.impCd = simTime + 0.6; damagePlayer(10 + sp3 * 1.2); Sim.knockDown(h, p.vx * 0.5, p.vz * 0.5, sp3 * 0.5); h.down = 1.3; p.vx *= 0.6; p.vz *= 0.6; sfx('thump', 30);
      }
      for (const v of vehicles) {
        if (v.held || v.sinking > 0 || Math.abs(v.x - p.x) > v.spec.len || Math.abs(v.z - p.z) > v.spec.len) continue;
        if (p.y > v.y + v.spec.hgt + 0.1 || p.y + 1.6 < v.y) continue;
        if (p.impV === v && (p.impVT || 0) > simTime) continue;
        let hit = null;
        for (const c of Sim.circles(v)) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < c.r + 0.35 && (!hit || d - c.r < hit.d)) hit = { nx: dx / (d || 1), nz: dz / (d || 1), pen: c.r + 0.35 - d, d: d - c.r }; }
        if (hit) bodyHitsVehicle(p, v, hit);
      }
    }
  }
  function bodyHitsVehicle(p, v, hit) {
    if (p.impV === v && (p.impVT || 0) > simTime) return false;
    const rvx = p.vx - v.vx, rvz = p.vz - v.vz, rn = rvx * hit.nx + rvz * hit.nz, rs = Math.hypot(rvx, rvz, p.vy - (v.vy || 0));
    if (rs < 6) return false;
    p.impV = v; p.impVT = simTime + 0.5;
    p.x += hit.nx * hit.pen; p.z += hit.nz * hit.pen;
    if (rn < 0) { p.vx -= hit.nx * rn * 1.35; p.vz -= hit.nz * rn * 1.35; }
    p.vx = p.vx * 0.5 + v.vx * 0.5; p.vz = p.vz * 0.5 + v.vz * 0.5; p.vy = Math.max(p.vy, 2);
    const m = v.spec.mass, share = 0.09 / (m + 0.09);
    v.vx += rvx * share; v.vz += rvz * share;
    if (!(player.cheats.god && v === player.vehicle)) v.health -= rs * rs * 0.08;
    if (v.health <= 0 && !v.burning) v.burning = 0.001;
    hurtPedBy(p, 15 + rs * 1.8);
    if (v.driver === 'npc' && v.ai) v.ai.cruise = 20;
    if (v === player.vehicle) cam.shake = Math.max(cam.shake || 0, Math.min(0.4, rs * 0.01));
    sfx('crash', Math.min(50, 8 + rs)); sparks(p.x, p.y + 0.8, p.z, [0.9, 0.9, 0.85, 1], 4); if (rs > 18) bloodBurst(p.x, p.y + 0.8, p.z, 6);
    return true;
  }
  function stepVehicleImpacts() {
    for (const v of vehicles) {
      const wet = W.isWater(v.x, v.z);
      if (wet && !v.wetFx && v.y < 0.8) { const sp = Math.hypot(v.vx, v.vz, v.vy || 0); if (sp > 4) splashFx(v.x, v.z, sp * 1.5); }
      v.wetFx = wet && v.y < 0.8;
      if (v.held || v.grounded || (v.vy || 0) > -4 || v.spec.air) continue;
      for (const b of vehicles) {
        if (b === v || b.held || b.spec.air && !b.grounded) continue;
        if (Math.abs(b.x - v.x) > (b.spec.len + v.spec.len) / 2 || Math.abs(b.z - v.z) > (b.spec.len + v.spec.len) / 2) continue;
        const top = b.y + b.spec.hgt * (1 - 0.55 * (b.crush || 0));
        if (v.y > top + 0.3 || v.y < b.y + b.spec.hgt * 0.35) continue;
        if (!Sim.circles(v).some((ca) => Sim.circles(b).some((cb) => Math.hypot(ca.x - cb.x, ca.z - cb.z) < (ca.r + cb.r) * 0.8))) continue;
        const fall = -v.vy, m = v.spec.mass;
        b.crush = Math.min(0.6, (b.crush || 0) + fall * 0.025 * m);
        if (!(player.cheats.god && b === player.vehicle)) b.health -= fall * fall * 3 * m;
        v.health -= fall * fall * 1.5;
        if (b.health <= 0 && !b.burning) b.burning = 0.001;
        if (v.health <= 0 && !v.burning) v.burning = 0.001;
        if (b.driver === 'npc' || b.driver === 'cop') { if (fall > 14) { killOccupant(b); } else if (b.ai) b.ai.cruise = 20; }
        if (b === player.vehicle) { cam.shake = Math.max(cam.shake || 0, 0.5); if (!player.cheats.god) damagePlayer(fall); }
        v.y = b.y + b.spec.hgt * (1 - 0.55 * b.crush); v.vy = Math.min(6, fall * 0.3);
        const ox = v.x - b.x, oz = v.z - b.z, ol = Math.hypot(ox, oz) || 1;
        v.vx += (ox / ol) * 2.5 + (R() - 0.5) * 2; v.vz += (oz / ol) * 2.5 + (R() - 0.5) * 2;
        v.lastHitByPlayer = b.lastHitByPlayer = v.lastHitByPlayer || b.lastHitByPlayer;
        sfx('crash', Math.min(60, 20 + fall)); sparks(v.x, v.y, v.z, [1, 0.8, 0.3, 1], 12); cam.shake = Math.max(cam.shake || 0, Math.min(0.35, fall * 0.012));
        break;
      }
    }
  }

  function heroPunchVehicle(h) {
    const fx = Math.sin(h.h), fz = Math.cos(h.h);
    let best = null, bd = 4.5;
    for (const v of [...vehicles, ...remoteVehicles()]) {
      if (v === player.vehicle || v.dead) continue;
      for (const c of (v.remote ? [{ x: v.x, z: v.z, r: v.spec.wid / 2 }] : Sim.circles(v))) {
        const dx = c.x - h.x, dz = c.z - h.z, d = Math.hypot(dx, dz) - c.r;
        if (d < bd && (dx * fx + dz * fz) > 0 && Math.abs(v.y - h.y) < 3) { bd = d; best = v; }
      }
    }
    if (!best) return false;
    if (best.remote) netHit(best.remote, 'veh', 250, 0, 0, 0, 'punch');
    else {
      const k = best.spec.air ? 6 : 26 / Math.sqrt(best.spec.mass);
      best.vx += fx * k; best.vz += fz * k;
      if (!best.spec.air) { best.vy = 7 + R() * 3; best.grounded = false; best.launchRamp = -1; }
      best.health -= 250; best.lastHitByPlayer = simTime;
      if (best.health <= 0 && !best.burning) best.burning = 0.001;
      if (best.ai && best.driver === 'npc') best.ai.cruise = 20;
      crime(best.driver === 'cop' ? Math.max(2, player.wanted) : 1, best.driver === 'cop' ? 'HIT A POLICE CAR' : 'VANDALISM');
    }
    sfx('crash', 40);
    sparks(h.x + fx * 1.5, h.y + 1, h.z + fz * 1.5, [1, 0.8, 0.3, 1], 10);
    return true;
  }

  function noseRay(v) {
    const cp = Math.cos(v.fp || 0), fx = Math.sin(v.h) * cp, fy = Math.sin(v.fp || 0), fz = Math.cos(v.h) * cp;
    const n = v.spec.len / 2 + 1;
    return { ox: v.x + fx * n, oy: v.y + 1.8 + fy * n, oz: v.z + fz * n, fx, fy, fz };
  }
  function missileLock(v) {
    const { ox, oy, oz, fx, fy, fz } = noseRay(v);
    let best = null, bs = Infinity;
    for (const o of [...vehicles, ...remoteVehicles()]) {
      if (o === v || o.dead) continue;
      const dx = o.x - ox, dy = o.y + 1 - oy, dz = o.z - oz, d = Math.hypot(dx, dy, dz);
      if (d < 20 || d > 700) continue;
      const cos = (dx * fx + dy * fy + dz * fz) / d;
      if (cos < 0.9) continue;
      const sc = d * (2 - cos);
      if (sc < bs) { bs = sc; best = o; }
    }
    return best;
  }
  function jetGun() {
    const v = player.vehicle;
    if (!v || !v.spec.armed || v.dead || player.fireCd > 0 || seq) return;
    player.fireCd = 0.07;
    const { ox, oy, oz, fx, fy, fz } = noseRay(v);
    for (const side of [-1, 1]) {
      const lx = Math.cos(v.h) * side * 1.1, lz = -Math.sin(v.h) * side * 1.1;
      let dx = fx + (R() - 0.5) * 0.02, dy = fy + (R() - 0.5) * 0.02, dz = fz + (R() - 0.5) * 0.02;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      if (side > 0 && net.ready) { const end = rayHit(ox + lx, oy - 0.4, oz + lz, dx, dy, dz, 450, v); netFx('tracer', [ox + lx, oy - 0.4, oz + lz], [end.x, end.y, end.z], 'jet'); }
      shootBullet('jet', ox + lx, oy - 0.4, oz + lz, dx, dy, dz, 450, { ign: v, col: [1, 0.8, 0.3, 1], sp: BULLET_SP.jet + Math.max(0, v.spd || Math.hypot(v.vx, v.vz)) / Math.max(timeScale(), 0.05) });
    }
    sfx('cannon');
    alertPeds(v.x, v.z, 80);
    if (copWitness(v.x, v.z, 80)) crime(1, 'SHOTS FIRED');
  }
  function jetHit(hit, dx, dz) {
    if (hit.kind === 'human') { if (!hit.ref.remote && !peds.includes(hit.ref)) return; hurtHuman(hit.ref, 45, dx * 8, dz * 8, 9, true, 'jet'); sparks(hit.x, hit.y, hit.z, hit.ref.remote && hit.ref.big ? [1, 0.9, 0.5, 1] : [0.75, 0.1, 0.1], 3); }
    else if (hit.kind === 'vehicle') {
      const o = hit.ref;
      if (o.remote) { netHit(o.remote, 'veh', 70, 0, 0, 0, 'jet'); sparks(hit.x, hit.y, hit.z, [1, 0.8, 0.3, 1]); return; }
      o.health -= 70; o.lastHitByPlayer = simTime;
      if (o.health <= 0 && !o.burning) o.burning = 0.001;
      if (o.driver === 'cop') crime(Math.max(2, player.wanted), 'SHOT AT POLICE');
      sparks(hit.x, hit.y, hit.z, [1, 0.8, 0.3, 1]);
    } else if (hit.kind) sparks(hit.x, hit.y, hit.z, [0.8, 0.8, 0.75], 4);
  }
  function jetMissile() {
    const v = player.vehicle;
    if (!v || !v.spec.armed || v.dead || seq || (v.missileCd || 0) > uiTime) return;
    if (v.missiles <= 0 && !player.cheats.ammo) { say('NO MISSILES: LAND AT FORT GRANITE TO REARM', '#ff5a5a', 2, 1, 0.62); sfx('empty'); return; }
    v.missileCd = uiTime + 0.7;
    if (!player.cheats.ammo) v.missiles--;
    const { ox, oy, oz, fx, fy, fz } = noseRay(v);
    const side = v.missiles % 2 ? 1 : -1, lx = Math.cos(v.h) * side * 3.4, lz = -Math.sin(v.h) * side * 3.4;
    const sp = 85 + (v.spd || 0);
    rockets.push({ x: ox + lx - fx * 4, y: oy - 0.6, z: oz + lz - fz * 4, vx: fx * sp, vy: fy * sp, vz: fz * sp, life: 6, byPlayer: true, src: v, target: missileLock(v), sp });
    netFx('rocket', [ox + lx - fx * 4, oy - 0.6, oz + lz - fz * 4], [fx * sp, fy * sp, fz * sp]);
    sfx('rocket');
  }

  function toTraffic(v) {
    const ne = W.nearestEdge(v.x, v.z);
    if (!ne) return;
    const e = ne.edge;
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const fwd = (e.bx - e.ax) * fx + (e.bz - e.az) * fz >= 0;
    v.ai = { kind: 'traffic', from: fwd ? e.a : e.b, to: fwd ? e.b : e.a, next: null, cruise: 12 };
  }

  function enterVehicle() {
    const h = player.human;
    let best = null, bd = Infinity;
    for (const v of vehicles) {
      if (v.dead || v.sinking > 0 || Math.abs(v.y - h.y) > 1.5) continue;
      const d = dist2(v, h);
      if (d < Math.max(3.4, v.spec.len / 2 + 1.6) && d < bd) { bd = d; best = v; }
    }
    if (!best) return false;
    const v = best;
    if (v.driver === 'npc' || v.driver === 'cop' || v.driver === 'army') {
      const lx = Math.cos(v.h), lz = -Math.sin(v.h), army = v.driver === 'army';
      const ped = Sim.makeHuman(v.x + lx * (army ? 2.6 : 1.8), v.z + lz * (army ? 2.6 : 1.8), v.h, army ? SOLDIER_LOOK : v.driver === 'cop' ? COP_LOOK : randomLook());
      ped.role = v.driver === 'cop' || army ? 'officer' : 'ped';
      if (army) { ped.soldier = true; ped.hp = 140; }
      const ne = W.nearestEdge(ped.x, ped.z);
      ped.ai = ne ? { from: ne.edge.a, to: ne.edge.b, speed: 1.4, panic: 6 } : { speed: 1.4, panic: 6 };
      Sim.knockDown(ped, lx * 3, lz * 3, 2);
      ped.down = 1.2;
      peds.push(ped);
      const copNear = nearestCopDist().d < 70;
      if (army) { v.gunAt = uiTime + 1; crime(5, 'STOLE AN ARMY TANK'); }
      else if (v.role === 'police') crime(2, 'STOLE A POLICE CAR');
      else if (copNear) crime(1, 'CARJACKING');
      sfx('punch');
    }
    v.driver = 'player';
    v.landed = false;
    v.role = 'free';
    v.ai = null;
    v.siren = false;
    player.vehicle = v;
    player.lastCar = v;
    cam.init = false;
    return true;
  }

  function exitVehicle() {
    const v = player.vehicle;
    if (!v) return;
    if (v.spec.air) v.thr = 0;
    const lx = Math.cos(v.h), lz = -Math.sin(v.h), fx = Math.sin(v.h), fz = Math.cos(v.h);
    const half = v.spec.wid / 2 + 0.7;
    const spots = [[lx * half, lz * half], [-lx * half, -lz * half], [-fx * (v.spec.len / 2 + 0.8), -fz * (v.spec.len / 2 + 0.8)], [fx * (v.spec.len / 2 + 0.8), fz * (v.spec.len / 2 + 0.8)]];
    const ok = ([dx, dz]) => !W.blocked(v.x + dx, v.z + dz, 0.45, v.y);
    const spot = spots.find((s) => ok(s) && !W.isWater(v.x + s[0], v.z + s[1])) || spots.find(ok) || spots[0];
    const h = player.human;
    h.x = v.x + spot[0]; h.z = v.z + spot[1]; h.y = v.y; h.vx = v.vx * 0.3; h.vz = v.vz * 0.3; h.vy = 0;
    h.state = 'walk'; h.h = v.h; h.grounded = false;
    v.driver = null;
    player.vehicle = null;
    snap(h);
    cam.init = false;
  }

  const SHIELD_BLOCKS = new Set(['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'jet', 'cannon', 'boom', 'rocket', 'bullet']);
  const heroShield = () => player.hero.on && !player.vehicle && !seq && player.human.state !== 'down';
  function blockFx(from, at) {
    const h = player.human, S = heroScale(h);
    let p = at;
    if (!p) { const hy = h.y + (0.9 + R() * 0.7) * S; if (from) { const dx = from[0] - h.x, dz = from[2] - h.z, d = Math.hypot(dx, dz) || 1; p = [h.x + (dx / d) * 0.32 * S, hy, h.z + (dz / d) * 0.32 * S]; } else p = [h.x, hy, h.z]; }
    sparks(p[0], p[1], p[2], [1, 0.9, 0.5, 1], 6);
    if (from) {
      const ix = p[0] - from[0], iy = p[1] - from[1], iz = p[2] - from[2], il = Math.hypot(ix, iy, iz) || 1;
      const rx = -ix / il + (R() - 0.5) * 1.4, ry = Math.abs(iy / il) + R() * 0.8, rz = -iz / il + (R() - 0.5) * 1.4, rl = Math.hypot(rx, ry, rz) || 1, L = 4 + R() * 6;
      tracer(p[0], p[1], p[2], p[0] + (rx / rl) * L, p[1] + (ry / rl) * L, p[2] + (rz / rl) * L, [1, 0.95, 0.6, 1]);
    }
    if (!blockFx.t || uiTime - blockFx.t > 0.05) { blockFx.t = uiTime; sfx('ricochet'); }
    player.blocked = (player.blocked || 0) + 1;
  }
  function damagePlayer(d, force = false) {
    if (seq) return;
    if (player.waybig) d *= 0.05;
    if (player.cheats.health && !force) return;
    if (force && player.cheats.health) player.godBrokenUntil = uiTime + 10;
    player.hp -= d;
    player.hurtAt = simTime;
    if (force && player.cheats.health && player.hp <= 0) { player.hp = 0; wasted('WASTED'); }
  }

  function killPed(p) {
    if (p.dead) return;
    p.dead = true;
    p.deadAt = simTime;
    if (p.state !== 'down') Sim.knockDown(p, 0, 0, 2);
    p.down = 1e9;
  }

  function hurtHuman(p, dmg, vx, vz, power, byPlayer, what = '', force = false, hit = null) {
    if (p.remote) { if (byPlayer && dmg > 0) netHit(p.remote, 'human', dmg, vx, vz, power, what); return; }
    if (p === player.human) {
      if (heroShield() && SHIELD_BLOCKS.has(what)) { if (what === 'boom') blockFx(null); return; }
      damagePlayer(dmg, force);
      if (hit && hit.stagger && power <= 6 && p.state !== 'down') { player.stagger = 0.3; cam.shake = Math.max(cam.shake || 0, 0.08); return; }
      if (power > 4 && p.state !== 'down' && !p.swim && !p.fly && !player.waybig) { Sim.knockDown(p, vx, vz, power); p.down = 1.3; clearArrest(); }
      return;
    }
    const wasDead = p.dead, raw = dmg, zone = hit && hit.zone;
    if (zone) dmg *= hit.blunt ? (zone === 'head' ? 1.25 : 1) : ZONE_DMG[zone] || 1;
    const wasUp = p.state !== 'down' && !p.swim;
    p.hp -= dmg;
    if (zone && zone !== 'torso' && CUT_POWER[what]) {
      const ld = p.limbD || (p.limbD = {});
      ld[zone] = (ld[zone] || 0) + raw * CUT_POWER[what];
      const lethalHead = zone === 'head' && p.hp <= 0 && !wasDead && HEAD_POP.has(what);
      if (ld[zone] >= LIMB_SEVER[zone] || lethalHead) {
        const low = zone !== 'head' && !(p.lostLow && p.lostLow[zone]) && (hit.low != null ? hit.low : limbLow(p, zone, hit.pt && hit.pt[1]));
        if (severLimb(p, zone, vx, vz, zone === 'head' && what !== 'knife' && what !== 'car' ? 'pop' : what, low) && low) ld[zone] = 0;
      }
    } else if (zone === 'torso' && hit.pt && WOUND[what]) addWound(p, what, hit.pt, hit.dir, hit.close);
    const stagger = hit && hit.stagger && p.hp > 0 && !p.legless && p.state !== 'down' && !p.swim;
    if (stagger) {
      p.stagger = 0.5; p.npcAtk = null; p.guardT = 0;
      p.vx += vx * 0.6; p.vz += vz * 0.6;
      p.atkAnim = { kind: 'stagger', t: 0.5, max: 0.5 };
    } else if (wasUp) Sim.knockDown(p, vx, vz, power);
    else { p.vx += vx * 0.3; p.vz += vz * 0.3; }
    if (!p.dead && !stagger) p.down = Math.max(p.down, p.legless ? 1e6 : hit && hit.downT ? hit.downT : 4);
    if (p.hp <= 0) killPed(p);
    if (p.ai) p.ai.panic = 6;
    if (byPlayer && !p.dead) provoke(p);
    if (byPlayer && !wasDead) {
      if (p.role === 'officer') crime(Math.max(2, player.wanted + (p.dead ? 1 : 0)), p.dead ? 'OFFICER DOWN' : 'ASSAULTING AN OFFICER');
      else crime(p.dead ? Math.max(2, player.wanted) : 1, p.dead ? 'MURDER' : 'ASSAULT');
    }
    if (byPlayer && !wasDead) rallyFriends(p);
  }

  function alertPeds(x, z, r) {
    for (const p of peds) if (p.role !== 'officer' && p.ai && Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) p.ai.panic = 6;
  }
  function copWitness(x, z, r) {
    for (const v of vehicles) if (v.driver === 'cop' && !v.dead && Math.hypot(v.x - x, v.z - z) < r && W.lineOfSight(v.x, v.z, x, z)) return true;
    for (const o of peds) if (o.role === 'officer' && o.state !== 'down' && Math.hypot(o.x - x, o.z - z) < r && W.lineOfSight(o.x, o.z, x, z)) return true;
    return false;
  }

  function rollTemper(x, z) {
    const d = W.district(x, z), rough = d === 'docks' || d === 'industrial', r = R();
    if (r < (rough ? 0.1 : 0.05)) return 'gun';
    if (r < (rough ? 0.19 : 0.1)) return 'knife';
    if (r < (rough ? 0.28 : 0.15)) return 'bat';
    if (r < (rough ? 0.52 : 0.34)) return 'fists';
    return null;
  }
  const npcWeapon = (p) => (p.disarmed || !hasHand(p, 'rArm') ? (canPunch(p) ? 'fists' : null) : p.weapon || 'fists');
  function provoke(p) {
    if (!p || p.remote || p.role !== 'ped' || !p.temper || p.dead || p.hostile || p.legless || !canPunch(p)) return;
    p.hostile = { t: 0, lost: 0, los: true, losT: 0, strafe: R() < 0.5 ? 1 : -1, strafeT: 1 + R() * 2, circ: (R() - 0.5) * 2 };
    p.atkCd = 0.4 + R() * 0.5;
    if (p.ai) p.ai.panic = 0;
    if (dist2(p, ppos()) < 40) say(p.temper === 'gun' ? 'HE PULLED A GUN!' : 'THEY FIGHT BACK!', '#ff8c1a', 1.2, 1, 0.55);
  }
  function rallyFriends(victim) {
    for (const o of peds) if (o !== victim && o.temper && !o.hostile && o.role === 'ped' && o.state !== 'down' && dist2(o, victim) < 12 && R() < 0.35) provoke(o);
  }
  function provokeArmed(x, z, r) {
    for (const o of peds) if (o.temper === 'gun' && !o.hostile && o.role === 'ped' && o.state !== 'down' && Math.abs(o.x - x) < r && Math.abs(o.z - z) < r && R() < 0.3) provoke(o);
  }
  const NPC_COMBO = { fists: ['jab', 'cross', 'hook'], bat: ['batR', 'batL', 'batSmash'], knife: ['slashR', 'slashL', 'stab'] };
  const NPC_HIT = {
    jab: { dmg: 6, pow: 3 }, cross: { dmg: 7, pow: 3 }, hook: { dmg: 9, pow: 4 }, kick: { dmg: 9, pow: 2 },
    batR: { dmg: 14, pow: 5 }, batL: { dmg: 14, pow: 5 }, batSmash: { dmg: 20, pow: 9 },
    slashR: { dmg: 12, pow: 3 }, slashL: { dmg: 12, pow: 3 }, stab: { dmg: 18, pow: 4 },
  };
  function calmDown(p) { p.hostile = null; p.npcAtk = null; p.guardT = 0; p.faceH = null; if (p.ai) p.ai.panic = 3; }
  function fleeFight(p) { p.hostile = null; p.npcAtk = null; p.temper = null; p.guardT = 0; p.faceH = null; if (p.ai) p.ai.panic = 12; }

  function turnTo(p, want, rate, dt) {
    const d = wrapAngle(want - p.h), m = rate * dt;
    p.h += Math.abs(d) <= m ? d : Math.sign(d) * m;
  }
  function trackAim(o, dt) {
    const t = ppos();
    if (!o.aim || Math.hypot(o.aim.x - t.x, o.aim.z - t.z) > 40) { o.aim = { x: t.x, z: t.z }; return; }
    const k = 1 - Math.exp(-dt * 3.5);
    o.aim.x += (t.x - o.aim.x) * k; o.aim.z += (t.z - o.aim.z) * k;
  }
  function npcShot(o, kind, dmgFoot, dmgCar, maxD) {
    const t = ppos();
    const d = Math.hypot(t.x - o.x, t.z - o.z, (t.y || 0) - o.y);
    if (d > maxD || !W.lineOfSight(o.x, o.z, t.x, t.z, 1.4)) return false;
    o.faceH = Math.atan2(t.x - o.x, t.z - o.z);
    if (Math.abs(wrapAngle(o.faceH - o.h)) > 0.4) return false;
    o.firing = 0.25;
    const steady = o.crouchK > 0.5 ? 0.06 : 0;
    const A = o.aim || { x: t.x, z: t.z }, err = Math.hypot(A.x - t.x, A.z - t.z), floor = err < 2 ? 0.12 : 0.02;
    const hitChance = player.vehicle ? clamp(0.5 - err * 0.1, floor, 0.5) : clamp(0.55 + steady - d * 0.008 - err * 0.14, floor, 0.55);
    const hit = R() < hitChance;
    const mx = o.x + Math.sin(o.h) * 0.5, my = o.y + 1.45 - crouchOf(o) * 0.42, mz = o.z + Math.cos(o.h) * 0.5;
    const sp = BULLET_SP[kind] || 240, ts = Math.max(timeScale(), 0.05), S = heroScale(player.human), down = !player.vehicle && player.human.state === 'down';
    let tx, ty, tz;
    if (hit) {
      const fl = d / sp;
      tx = t.x + ((t.vx || 0) / ts) * fl; tz = t.z + ((t.vz || 0) / ts) * fl;
      ty = (t.y || 0) + (player.vehicle ? 0.9 : down ? 0.3 : (0.9 + R() * 0.7) * S);
    } else {
      const al = Math.hypot(A.x - mx, A.z - mz) || 1, ux = (A.x - mx) / al, uz = (A.z - mz) / al, fl = d / sp;
      const px = t.x + ((t.vx || 0) / ts) * fl, pz = t.z + ((t.vz || 0) / ts) * fl;
      let side = (R() < 0.5 ? -1 : 1) * (0.9 + R() * 1.4);
      const lat = (A.x - uz * side - px) * -uz + (A.z + ux * side - pz) * ux;
      if (Math.abs(lat) < 1) side += (lat >= 0 ? 1 : -1) * (1 - Math.abs(lat)) + (lat >= 0 ? 0.2 : -0.2);
      tx = A.x - uz * side; tz = A.z + ux * side; ty = (t.y || 0) + 0.4 + R() * 1.6 * S;
    }
    const ddx = tx - mx, ddy = ty - my, ddz = tz - mz, dl = Math.hypot(ddx, ddy, ddz) || 1;
    sfx(kind, Math.max(0.15, 1 - d / 40));
    const cop = o.role === 'officer';
    shootBullet('npc', mx, my, mz, ddx / dl, ddy / dl, ddz / dl, maxD + 15, {
      wid: kind, dmgFoot, dmgCar, wdmg: (WBY[kind] || WBY.pistol).dmg, col: [1, 0.95, 0.6, 1],
      ign: (q) => q === o || (cop && q.role === 'officer') || (!!q.spec && q !== player.vehicle && Math.hypot(q.x - o.x, q.z - o.z) < 3.2),
    });
    return true;
  }

  function startNpcAttack(p, kind) {
    const dur = kind === 'batSmash' ? 0.7 : kind.startsWith('bat') ? 0.55 : kind === 'stab' ? 0.5 : kind === 'kick' ? 0.5 : 0.42;
    p.npcAtk = { kind, t: 0, max: dur, hit: dur * 0.5, done: false };
    p.atkAnim = { kind, t: dur, max: dur };
  }
  function stepNpcAttack(p, dt) {
    const A = p.npcAtk;
    if (!A) return;
    A.t += dt;
    if (!A.done && A.t >= A.hit) {
      A.done = true;
      const T = player.vehicle || player.human, dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
      const reach = A.kind.startsWith('bat') ? 2.2 : 1.75, face = (Math.sin(p.h) * ux + Math.cos(p.h) * uz);
      const H = NPC_HIT[A.kind] || NPC_HIT.jab;
      if (player.vehicle) {
        const v = player.vehicle;
        if (d < v.spec.len / 2 + 1.6 && Math.hypot(v.vx, v.vz) < 3) { if (!player.cheats.god) v.health -= H.dmg; sfx('thump', 12); sparks(p.x + ux, p.y + 1.1, p.z + uz, [1, 0.8, 0.3, 1], 3); }
      } else if (d < reach && face > 0.35 && Math.abs(T.y - p.y) < 1.5 && !seq && !player.waybig) {
        const h = player.human, guarding = player.guard && facingDot(h, p) > 0.2 && h.state !== 'down';
        if (guarding) {
          damagePlayer(H.dmg * 0.12);
          sparks(h.x - ux * 0.3, h.y + 1.3, h.z - uz * 0.3, [1, 0.9, 0.5, 1], 5); sfx('thump', 14);
          p.stagger = 0.55; p.npcAtk = null; p.atkAnim = { kind: 'stagger', t: 0.55, max: 0.55 }; p.vx -= ux * 2.5; p.vz -= uz * 2.5;
          say('BLOCKED! COUNTER NOW', '#7dff5c', 0.8, 1, 0.55);
          return;
        }
        hurtHuman(h, H.dmg, ux * H.pow * 0.7, uz * H.pow * 0.7, H.pow, false, 'melee', false, { stagger: H.pow <= 5 });
        if (A.kind.startsWith('slash') || A.kind === 'stab') bloodBurst(h.x - ux * 0.2, h.y + 1.1, h.z - uz * 0.2, 6);
        sfx(A.kind.startsWith('bat') ? 'whack' : 'punch');
      } else sfx('swish', 0.5);
    }
    if (A.t >= A.max) p.npcAtk = null;
  }

  function fighterInput(p, dt) {
    const F = p.hostile, T = ppos(), dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    F.t += dt;
    F.losT -= dt;
    if (F.losT <= 0) { F.losT = 0.4; F.los = d < 70 && W.lineOfSight(p.x, p.z, T.x, T.z, 1.4); }
    F.lost = F.los ? 0 : F.lost + dt;
    if (seq || F.lost > 8 || d > 85 || (player.vehicle && Math.hypot(player.vehicle.vx, player.vehicle.vz) > 12 && d > 30)) { calmDown(p); return null; }
    const wpn = npcWeapon(p);
    if (!wpn) { fleeFight(p); return null; }
    if (p.hp < 28 && wpn !== 'pistol' && !F.brave) { if (R() < 0.6) { fleeFight(p); return null; } F.brave = true; }
    p.faceH = Math.atan2(dx, dz);
    if (p.npcAtk) { const k = p.npcAtk.t < p.npcAtk.hit ? 1.2 : 0; return { vx: ux * k, vz: uz * k }; }
    F.strafeT -= dt;
    if (F.strafeT <= 0) { F.strafe = -F.strafe; F.strafeT = 1.2 + R() * 2; }
    const px = -uz * F.strafe, pz = ux * F.strafe;
    if (wpn === 'pistol') {
      p.shootCd = (p.shootCd == null ? 0.5 + R() * 0.6 : p.shootCd) - dt;
      if (p.shootCd <= 0 && npcShot(p, 'pistol', 7, 14, 42)) p.shootCd = 0.75 + R() * 0.9;
      else if (p.shootCd <= 0) p.shootCd = 0.3;
      if (d > 20) return { vx: ux * 5.2 + px, vz: uz * 5.2 + pz };
      if (d < 7) return { vx: -ux * 3.6 + px * 1.5, vz: -uz * 3.6 + pz * 1.5 };
      return { vx: px * 2.4, vz: pz * 2.4 };
    }
    p.atkCd = (p.atkCd || 0) - dt;
    if (p.guardT > 0) p.guardT -= dt;
    if (player.vehicle) {
      const v = player.vehicle, slow = Math.hypot(v.vx, v.vz) < 3, rr = v.spec.len / 2 + 1.2;
      if (slow && d < rr + 0.3 && p.atkCd <= 0) { startNpcAttack(p, wpn === 'bat' ? 'batSmash' : wpn === 'knife' ? 'stab' : 'cross'); p.atkCd = 0.9 + R() * 0.6; }
      return d > rr ? { vx: ux * 5.4, vz: uz * 5.4 } : { vx: 0, vz: 0 };
    }
    const reach = wpn === 'bat' ? 1.9 : 1.45, foe = player.human;
    if (d > reach) {
      const sp = d > 6 ? 5.3 : 3.4, c = d > 3 ? F.circ * 0.8 : 0;
      return { vx: ux * sp - uz * c, vz: uz * sp + ux * c };
    }
    if (foe.state === 'down' && p.atkCd <= 0) { startNpcAttack(p, 'kick'); p.atkCd = 0.9 + R() * 0.7; return { vx: 0, vz: 0 }; }
    const foeAtk = player.attack && player.attack.hit != null && !player.attack.done && facingDot(foe, p) > 0.4;
    if (foeAtk && F.sawAtk !== player.attack) { F.sawAtk = player.attack; F.guardAt = R() < (p.temper === 'fists' ? 0.5 : 0.35) ? F.t + 0.04 + R() * 0.04 : null; }
    if (foeAtk && F.guardAt != null && F.t >= F.guardAt && !(p.guardT > 0)) { p.guardT = 0.45; F.guardAt = null; }
    if (p.atkCd <= 0 && !(p.guardT > 0)) {
      const list = NPC_COMBO[wpn] || NPC_COMBO.fists;
      F.ci = F.ci == null ? 0 : (F.ci + 1) % list.length;
      startNpcAttack(p, list[F.ci]);
      p.atkCd = F.ci === list.length - 1 ? 1.1 + R() * 0.8 : 0.45 + R() * 0.35;
      return { vx: ux * 1.2, vz: uz * 1.2 };
    }
    const back = d < 0.9 ? -1.5 : 0;
    return { vx: px * 1.3 + ux * back, vz: pz * 1.3 + uz * back };
  }

  function clearArrest() { const A = player.arrest; if (A && A.cop) A.cop.cuffing = false; player.arrest = null; }
  function startArrest(o, why) {
    if (player.cheats.nobust || player.arrest || seq || player.vehicle || player.waybig || player.human.state === 'down' || player.human.swim || o.state === 'down' || o.dead) return;
    player.arrest = { cop: o, t: 0, need: 2.6, free: 0 };
    o.cuffing = true;
    player.aiming = false; player.guard = false; player.attack = null; player.kick = null; player.lunge = null;
    say(why || 'YOU ARE UNDER ARREST!', '#5ab4ff', 1.6, 1, 0.62);
    sfx('punch', 0.6);
  }
  function struggle() {
    const A = player.arrest;
    if (!A || uiTime - (A.lastPress || -9) < 0.09) return;
    A.lastPress = uiTime;
    A.free += 0.17;
    sfx('punch', 0.35);
    cam.shake = Math.max(cam.shake || 0, 0.05);
    if (A.free >= 1) breakFree();
  }
  function breakFree() {
    const A = player.arrest, o = A.cop, h = player.human;
    player.arrest = null; o.cuffing = false;
    const bx = -Math.sin(h.h), bz = -Math.cos(h.h);
    Sim.knockDown(o, bx * 4.5, bz * 4.5, 6); o.down = 2.2;
    o.grabCd = simTime + 4;
    crime(2, 'RESISTING ARREST');
    say('BROKE FREE!', '#7dff5c', 1.4, 2, 0.42);
    sfx('thump', 20);
  }
  function stepArrest(dt) {
    const A = player.arrest;
    if (!A) return;
    const o = A.cop, h = player.human;
    if (seq || player.vehicle || !peds.includes(o) || o.dead || o.held || o.state === 'down' || h.state === 'down' || player.wanted <= 0 || player.cheats.nobust || h.swim) {
      if (o) o.cuffing = false;
      player.arrest = null;
      return;
    }
    const bx = h.x - Math.sin(h.h) * 0.62, bz = h.z - Math.cos(h.h) * 0.62, k = Math.min(1, dt * 10);
    o.x += (bx - o.x) * k; o.z += (bz - o.z) * k; o.h = h.h; o.faceH = h.h; o.vx = 0; o.vz = 0;
    h.vx = 0; h.vz = 0;
    A.t += dt;
    A.free = Math.max(0, A.free - dt * 0.3);
    if (A.t >= A.need) { o.cuffing = false; player.arrest = null; wasted('BUSTED'); }
  }

  const coverTmp = [];
  let copSlot = 0;
  function losFine(ax, az, bx, bz, y = 1.2) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 1.1);
    for (let k = 1; k < n; k++) { const t = k / n; if (W.blocked(ax + (bx - ax) * t, az + (bz - az) * t, 0.05, y)) return false; }
    return true;
  }
  function coverSpotOk(x, z, y) { return !W.isWater(x, z) && !W.blocked(x, z, 0.42, y + 0.5) && Math.abs(W.groundAt(x, z) - y) < 1.2; }
  function findCover(o, T) {
    const ring = o.soldier ? 22 : 16, cands = [];
    const mates = peds.filter((q) => q !== o && q.role === 'officer' && !q.dead && q.state !== 'down');
    const claimed = mates.filter((q) => q.tac && q.tac.spot).map((q) => q.tac.spot);
    const score = (c) => {
      const pd = Math.hypot(c.x - T.x, c.z - T.z), od = Math.hypot(c.x - o.x, c.z - o.z);
      if (pd < 7 || pd > 48 || od > 48) return Infinity;
      let sc = Math.abs(pd - ring) * 1.1 + od * 0.55 + (c.pen || 0);
      const bear = Math.atan2(c.x - T.x, c.z - T.z);
      for (const s of claimed) {
        if (Math.hypot(s.x - c.x, s.z - c.z) < 4) sc += 45;
        if (Math.abs(wrapAngle(Math.atan2(s.x - T.x, s.z - T.z) - bear)) < 0.45) sc += 12;
      }
      for (const m of mates) if (Math.hypot(m.x - c.x, m.z - c.z) < 2.5) sc += 18;
      if (o.badSpots) for (const bs of o.badSpots) if (Math.hypot(bs.x - c.x, bs.z - c.z) < 2) sc += 200;
      return sc;
    };
    for (const v of vehicles) {
      if (v === player.vehicle || v.held || v.sinking > 0 || v.spec.air || Math.abs(v.x - o.x) > 48 || Math.abs(v.z - o.z) > 48) continue;
      if (Math.hypot(v.vx, v.vz) > 1.5) continue;
      const ax = v.x - T.x, az = v.z - T.z, al = Math.hypot(ax, az) || 1, ux = ax / al, uz = az / al;
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      const ext = Math.abs(ux * fx + uz * fz) * v.spec.len / 2 + Math.abs(ux * fz - uz * fx) * v.spec.wid / 2;
      const c = { x: v.x + ux * (ext + 0.55), z: v.z + uz * (ext + 0.55), kind: 'car', ref: v, vx0: v.x, vz0: v.z, pen: v.dead ? 2 : 0 };
      c.sc = score(c);
      if (c.sc < Infinity) cands.push(c);
    }
    for (const s of W.query(o.x - 38, o.z - 38, o.x + 38, o.z + 38, coverTmp)) {
      if (s.prop || s.h < 1.8 || s.x1 - s.x0 < 2.5 || s.z1 - s.z0 < 2.5) continue;
      for (const [cx, cz, sx, sz] of [[s.x0, s.z0, -1, -1], [s.x1, s.z0, 1, -1], [s.x0, s.z1, -1, 1], [s.x1, s.z1, 1, 1]]) {
        const peek = { x: cx + sx * 0.75, z: cz + sz * 0.75 };
        for (const c of [{ x: cx - sx * 0.7, z: cz + sz * 0.75, peek }, { x: cx + sx * 0.75, z: cz - sz * 0.7, peek }]) {
          c.kind = 'wall';
          c.sc = score(c);
          if (c.sc < Infinity) cands.push(c);
        }
      }
    }
    cands.sort((a, b) => a.sc - b.sc);
    let tries = 0;
    for (const c of cands) {
      if (tries++ > 14) break;
      if (!coverSpotOk(c.x, c.z, o.y)) continue;
      if (c.kind === 'wall') {
        if (losFine(T.x, T.z, c.x, c.z)) continue;
        if (!coverSpotOk(c.peek.x, c.peek.z, o.y) || !losFine(T.x, T.z, c.peek.x, c.peek.z)) continue;
      }
      return c;
    }
    const slot = o.tac ? o.tac.slot : 0, base = Math.atan2(o.x - T.x, o.z - T.z);
    for (let k = 0; k < 6; k++) {
      const b = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5 + ((slot % 3) - 1) * 0.35, r = ring - 3 + R() * 4;
      const c = { x: T.x + Math.sin(b) * r, z: T.z + Math.cos(b) * r, kind: 'open' };
      if (coverSpotOk(c.x, c.z, o.y) && score(c) < Infinity) return c;
    }
    return { x: o.x, z: o.z, kind: 'open' };
  }
  function coverValid(o, S, T) {
    const pd = Math.hypot(S.x - T.x, S.z - T.z);
    if (pd < 6 || pd > 52) return false;
    if (S.kind === 'car') {
      const v = S.ref;
      if (!vehicles.includes(v) || v.sinking > 0 || Math.hypot(v.x - S.vx0, v.z - S.vz0) > 1.2) return false;
      return (S.x - v.x) * (v.x - T.x) + (S.z - v.z) * (v.z - T.z) > 0;
    }
    if (S.kind === 'wall') return !losFine(T.x, T.z, S.x, S.z);
    return true;
  }
  function copTactics(o, dt, T, d, dx, dz) {
    const tac = o.tac || (o.tac = { mode: 'find', t: 0, spot: null, check: 0, cycles: 0, strafe: R() < 0.5 ? 1 : -1, slot: copSlot++ });
    tac.t -= dt; tac.check -= dt;
    o.crouch = 0; o.canShoot = false;
    o.faceH = Math.atan2(dx, dz);
    if (d < 1.25 && !player.vehicle && !(o.grabCd > simTime) && player.human.state !== 'down' && !(player.attack && player.attack.hit != null) && Math.abs(T.y - o.y) < 2) { startArrest(o); return { vx: 0, vz: 0 }; }
    if (tac.mode === 'find' || !tac.spot || (tac.check <= 0 && !coverValid(o, tac.spot, T))) {
      tac.spot = findCover(o, T); tac.mode = 'move'; tac.cycles = 0; tac.lastSd = null; tac.moveT = 0;
    }
    if (tac.check <= 0) tac.check = 0.6;
    const S = tac.spot, sx = S.x - o.x, sz = S.z - o.z, sd = Math.hypot(sx, sz);
    if (tac.mode === 'move') {
      o.canShoot = (S.kind === 'open' && sd < 8) || d < 30;
      if (tac.lastSd == null || sd < tac.lastSd - 0.5) { tac.lastSd = sd; tac.moveT = 0; }
      tac.moveT = (tac.moveT || 0) + dt;
      if (tac.moveT > 1.5) { (o.badSpots || (o.badSpots = [])).push({ x: S.x, z: S.z }); if (o.badSpots.length > 6) o.badSpots.shift(); tac.mode = 'find'; tac.lastSd = null; tac.moveT = 0; return { vx: 0, vz: 0 }; }
      if (sd < 0.55) { tac.mode = 'cover'; tac.t = S.kind === 'open' ? 0.2 : 0.5 + R() * 1.0; }
      else { o.faceH = null; const sp = S.kind === 'open' && sd < 8 ? 3.2 : 5.6; return { vx: (sx / sd) * sp, vz: (sz / sd) * sp }; }
    }
    if (tac.mode === 'cover') {
      o.crouch = 1;
      if (tac.t <= 0) { tac.mode = 'peek'; tac.t = 1.1 + R() * 1.3; }
      return sd > 0.2 ? { vx: (sx / sd) * 1.5, vz: (sz / sd) * 1.5 } : { vx: 0, vz: 0 };
    }
    o.canShoot = true;
    if (tac.t <= 0) {
      tac.cycles++;
      if (tac.cycles >= 2 + (tac.slot % 2) || Math.hypot(S.x - T.x, S.z - T.z) > (o.soldier ? 34 : 28)) tac.mode = 'find';
      else { tac.mode = 'cover'; tac.t = 0.8 + R() * 1.4; }
    }
    if (S.kind === 'wall') {
      const px = S.peek.x - o.x, pz = S.peek.z - o.z, pd = Math.hypot(px, pz);
      return pd > 0.2 ? { vx: (px / pd) * 2.6, vz: (pz / pd) * 2.6 } : { vx: 0, vz: 0 };
    }
    if (S.kind === 'open') {
      o.crouch = tac.slot % 2 ? 1 : 0;
      if (o.crouch) return { vx: 0, vz: 0 };
      const ux = dx / (d || 1), uz = dz / (d || 1);
      if (R() < dt * 0.6) tac.strafe = -tac.strafe;
      return { vx: -uz * tac.strafe * 2.2, vz: ux * tac.strafe * 2.2 };
    }
    return sd > 0.2 ? { vx: (sx / sd) * 1.5, vz: (sz / sd) * 1.5 } : { vx: 0, vz: 0 };
  }
  function officerInput(o, dt) {
    o.crouch = 0; o.canShoot = false;
    if (player.wanted <= 0 || seq) { o.tac = null; o.faceH = null; return { vx: 0, vz: 0 }; }
    const T = ppos(), dx = T.x - o.x, dz = T.z - o.z, d = Math.hypot(dx, dz) || 1;
    if (o.cuffing) return { vx: 0, vz: 0 };
    if (o.soldier || player.wanted >= 2) return copTactics(o, dt, T, d, dx, dz);
    o.tac = null;
    const sp = o.ai && o.ai.speed != null ? o.ai.speed : 5.7;
    if (player.vehicle) {
      const pv = player.vehicle;
      if (pv.spec.air || Math.hypot(pv.vx, pv.vz) > 2) return d < 30 ? { vx: (dx / d) * 3, vz: (dz / d) * 3 } : { vx: 0, vz: 0 };
      const lx = Math.cos(pv.h), lz = -Math.sin(pv.h), off = pv.spec.wid / 2 + 0.75;
      const side = (o.x - pv.x) * lx + (o.z - pv.z) * lz >= 0 ? 1 : -1;
      const ex = pv.x + lx * off * side, ez = pv.z + lz * off * side, ddx = ex - o.x, ddz = ez - o.z, dd = Math.hypot(ddx, ddz) || 1;
      if (!o.shouted && d < 20) { o.shouted = true; say('POLICE! STEP OUT OF THE VEHICLE!', '#5ab4ff', 1.8, 1, 0.62); }
      if (dd < 0.9 && !player.cheats.nobust && !seq) {
        exitVehicle();
        const h = player.human;
        h.x = ex + lx * side * 0.6; h.z = ez + lz * side * 0.6; h.h = Math.atan2(-lx * side, -lz * side); snap(h);
        startArrest(o, 'DRAGGED OUT OF THE CAR!');
        return { vx: 0, vz: 0 };
      }
      return { vx: (ddx / dd) * sp, vz: (ddz / dd) * sp };
    }
    if (!o.shouted && d < 18) { o.shouted = true; say(pick(['POLICE! FREEZE!', 'STOP! YOU ARE UNDER ARREST!', 'HANDS WHERE I CAN SEE THEM!']), '#5ab4ff', 1.8, 1, 0.62); }
    if (d > 1.1) return { vx: (dx / d) * sp, vz: (dz / d) * sp };
    if (!(o.grabCd > simTime) && player.human.state !== 'down' && Math.abs(T.y - o.y) < 2) startArrest(o);
    return { vx: 0, vz: 0 };
  }

  const BODY_LEN = 1.7;
  function bodyAxis(p) {
    const a = p.h + (p.spin || 0);
    return [-Math.sin(a), -Math.cos(a)];
  }
  function bodyPoint(p, x, z) {
    if (p.state !== 'down') return { x: p.x, z: p.z };
    const [bx, bz] = bodyAxis(p);
    const s = x == null ? BODY_LEN / 2 : clamp((x - p.x) * bx + (z - p.z) * bz, 0, BODY_LEN);
    return { x: p.x + bx * s, z: p.z + bz * s };
  }

  function meleeTarget(range) {
    const h = player.human;
    const fx = Math.sin(h.h), fz = Math.cos(h.h);
    let best = null, bd = Infinity;
    for (const p of [...peds, ...remoteHumans()]) {
      const down = p.state === 'down';
      const q = bodyPoint(p, h.x, h.z);
      const dx = q.x - h.x, dz = q.z - h.z, d = Math.hypot(dx, dz);
      const reach = down ? range + 0.6 : range;
      const facing = (down && d < 1) || (dx * fx + dz * fz) / (d || 1) > 0.2;
      if (d < reach && d < bd && facing && Math.abs(p.y - h.y) < 1.5) { bd = d; best = p; }
    }
    return best;
  }

  function attack() {
    if (player.waybig) return;
    if (player.vehicle && player.vehicle.spec.tank) { const v = player.vehicle; if (!seq && !v.dead && !((v.gunAt || 0) > uiTime)) { v.gunAt = uiTime + 2.2; tankFire(v, true); } return; }
    if (player.vehicle && player.vehicle.spec.armed) { jetGun(); return; }
    const h = player.human;
    if (player.arrest) { struggle(); return; }
    if (seq || player.vehicle || h.state === 'down' || h.swim) return;
    const w = WBY[player.cur] || WBY.fists;
    if (w.melee) melee(w); else fire(w);
  }

  const MOVES = {
    jab: { t: 0.26, hit: 0.09, dmg: 0.75, pow: 2.5, zone: 'head', blunt: true },
    cross: { t: 0.3, hit: 0.11, dmg: 1, pow: 3, zone: 'head', blunt: true },
    hook: { t: 0.36, hit: 0.15, dmg: 1.35, pow: 4, zone: 'head', blunt: true },
    upper: { t: 0.5, hit: 0.22, dmg: 2.1, pow: 7, launch: 6.5, zone: 'head', blunt: true, finisher: true },
    flykick: { t: 0.62, hit: 0.24, dmg: 2.3, pow: 13, zone: 'torso', blunt: true, finisher: true, reach: 2.4 },
    jumpkick: { t: 0.5, hit: 0.18, dmg: 1.8, pow: 9, zone: 'head', blunt: true, finisher: true, reach: 2.2 },
    spinkick: { t: 0.56, hit: 0.3, dmg: 1.7, pow: 8, zone: 'head', blunt: true, finisher: true, arc: true, reach: 2.2 },
    shove: { t: 0.36, hit: 0.13, dmg: 0.3, pow: 7, zone: 'torso', blunt: true, finisher: true, reach: 2.0 },
    batR: { t: 0.42, hit: 0.17, dmg: 1, pow: 5, zone: 'head', blunt: true },
    batL: { t: 0.42, hit: 0.17, dmg: 1, pow: 5, zone: 'limb', blunt: true },
    batSmash: { t: 0.62, hit: 0.3, dmg: 1.8, pow: 9, zone: 'head', blunt: true, finisher: true },
    batSpin: { t: 0.6, hit: 0.3, dmg: 1.3, pow: 8, zone: 'limb', blunt: true, finisher: true, arc: true, reach: 2.5 },
    batRush: { t: 0.6, hit: 0.24, dmg: 1.6, pow: 10, zone: 'torso', blunt: true, finisher: true, reach: 2.5 },
    slashR: { t: 0.28, hit: 0.1, dmg: 0.7, pow: 2, zone: 'limb' },
    slashL: { t: 0.28, hit: 0.1, dmg: 0.7, pow: 2, zone: 'limb' },
    stab: { t: 0.44, hit: 0.19, dmg: 1.5, pow: 4, zone: 'torso', finisher: true },
    knifeSpin: { t: 0.5, hit: 0.25, dmg: 0.9, pow: 4, zone: 'limb', finisher: true, arc: true, reach: 2.1 },
    knifeRush: { t: 0.5, hit: 0.2, dmg: 1.6, pow: 6, zone: 'torso', finisher: true, reach: 2.4 },
  };
  const COMBOS = { fists: ['jab', 'cross', 'hook', 'upper'], bat: ['batR', 'batL', 'batSmash'], knife: ['slashR', 'slashL', 'stab'] };
  const MOVE_NAMES = { upper: 'UPPERCUT', flykick: 'FLYING KICK', jumpkick: 'JUMP KICK', spinkick: 'SPIN KICK', shove: 'SHOVE', batSmash: 'OVERHEAD SMASH', batSpin: 'SPIN SWING', batRush: 'CHARGING SWING', stab: 'STAB', knifeSpin: 'SPIN SLASH', knifeRush: 'LUNGE STAB', stomp: 'STOMP', smashDown: 'GROUND SMASH', stabDown: 'GROUND STAB' };
  const facingDot = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1; return (Math.sin(a.h) * dx + Math.cos(a.h) * dz) / d; };

  function pickMove(w) {
    const h = player.human, sprint = (keys.ShiftLeft || keys.ShiftRight) && Math.hypot(h.vx, h.vz) > 4.5;
    const air = !h.grounded && !h.swim, back = (keys.KeyS || keys.ArrowDown) && !(keys.KeyW || keys.ArrowUp);
    if (player.guard) return 'shove';
    if (air) return w.id === 'fists' ? 'jumpkick' : w.id === 'bat' ? 'batSmash' : 'stab';
    if (sprint) return w.id === 'fists' ? 'flykick' : w.id === 'bat' ? 'batRush' : 'knifeRush';
    if (back) return w.id === 'fists' ? 'spinkick' : w.id === 'bat' ? 'batSpin' : 'knifeSpin';
    const list = COMBOS[w.id] || COMBOS.fists, c = player.combo;
    const i = c && c.w === w.id && uiTime < c.until ? (c.i + 1) % list.length : 0;
    player.combo = { w: w.id, i, until: 0 };
    return list[i];
  }

  function melee(w) {
    if (player.fireCd > 0) return;
    const h = player.human;
    const superman = player.hero.on;
    const t = meleeTarget(w.range + 0.5);
    if (t && t.state === 'down' && !superman) { groundAttack(w, t); return; }
    if (superman) {
      player.fireCd = w.rate;
      player.attack = { kind: w.id === 'fists' ? 'cross' : w.id === 'bat' ? 'batR' : 'slashR', t: 0.32, max: 0.32, done: true };
      player.punch = 0.35;
      if (!t) { if (!(w.id === 'fists' && heroPunchVehicle(h))) sfx('swish'); return; }
      const aimAt = bodyPoint(t, h.x, h.z);
      h.h = Math.atan2(aimAt.x - h.x, aimAt.z - h.z);
      const fx = Math.sin(h.h), fz = Math.cos(h.h);
      if (!t.remote && w.id === 'knife' && R() < 0.5) { sliceHuman(t, Math.cos(h.h), -Math.sin(h.h)); sfx('swish'); return; }
      const hz = t.remote ? null : w.id === 'knife' ? (R() < 0.4 ? 'head' : pick(LIMBS)) : (() => { const r0 = R(); return r0 < 0.35 ? 'head' : r0 < 0.7 ? 'torso' : pick(LIMBS); })();
      hurtHuman(t, w.dmg * 8, fx * 26, fz * 26, 30, true, w.id === 'knife' ? 'knife' : 'hero', false, hz ? { zone: hz, pt: [t.x - fx * 0.25, t.y + 1.25, t.z - fz * 0.25], dir: [fx, 0, fz], low: R() < 0.3 } : null); if (!t.remote) t.vy = 9; sfx('crash', 30); sparks(t.x, t.y + 1.2, t.z, [1, 0.9, 0.6, 1], 6);
      return;
    }
    const kind = pickMove(w), M = MOVES[kind];
    player.fireCd = M.t * (M.finisher ? 0.95 : 0.8);
    if (t) { const a = bodyPoint(t, h.x, h.z); h.h = Math.atan2(a.x - h.x, a.z - h.z); }
    else if (!player.aiming) { const fy = cam.yaw; if (Math.hypot(h.vx, h.vz) < 0.5) h.h = fy; }
    player.attack = { kind, t: M.t, max: M.t, hit: M.hit, done: false, w: w.id, target: t };
    player.punch = M.t;
    if (kind === 'flykick' || kind === 'batRush' || kind === 'knifeRush') {
      const fx = Math.sin(h.h), fz = Math.cos(h.h), sp = kind === 'flykick' ? 10 : 8.5;
      h.vx = fx * sp; h.vz = fz * sp;
      if (kind === 'flykick' && h.grounded) { h.vy = 5.2; h.grounded = false; }
      player.lunge = { t: M.t * 0.8, fx, fz, sp };
    }
    if (kind === 'spinkick' || kind === 'batSpin' || kind === 'knifeSpin') sfx('swish');
    if (MOVE_NAMES[kind]) say(MOVE_NAMES[kind], '#ffd23f', 0.7, 1, 0.55);
  }

  function arcTargets(reach) {
    const h = player.human, out = [];
    for (const p of [...peds, ...remoteHumans()]) {
      if (p.held || p.state === 'down') continue;
      if (Math.hypot(p.x - h.x, p.z - h.z) < reach && Math.abs(p.y - h.y) < 1.5) out.push(p);
    }
    return out;
  }

  function resolveMelee(a) {
    a.done = true;
    const h = player.human, M = MOVES[a.kind], w = WBY[a.w] || WBY.fists;
    const reach = M.reach || w.range + 0.4;
    let targets;
    if (M.arc) targets = arcTargets(reach);
    else {
      const t0 = a.target, ok = t0 && (peds.includes(t0) || t0.remote) && t0.state !== 'down' && Math.hypot(t0.x - h.x, t0.z - h.z) < reach + 0.5;
      const t = ok ? t0 : meleeTarget(reach);
      targets = t && t.state !== 'down' ? [t] : [];
    }
    if (!targets.length) { sfx('swish'); return; }
    for (const t of targets) {
      const dx = t.x - h.x, dz = t.z - h.z, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
      if (!M.arc) h.h = Math.atan2(dx, dz);
      const hy = t.y + 1.3;
      if (!t.remote && t.guardT > 0 && facingDot(t, h) > 0.3 && !M.finisher) {
        t.guardT = 0; t.atkCd = Math.min(t.atkCd || 0, 0.15);
        sparks(t.x - ux * 0.3, hy, t.z - uz * 0.3, [1, 0.9, 0.5, 1], 4); sfx('thump', 10);
        say('BLOCKED', '#ff8c9c', 0.6, 1, 0.55);
        continue;
      }
      let zone = M.zone;
      if (zone === 'limb') zone = R() < 0.18 ? 'head' : R() < 0.75 ? (R() < 0.5 ? 'rArm' : 'lArm') : (R() < 0.5 ? 'rLeg' : 'lLeg');
      const what = w.id === 'bat' ? 'bat' : w.id, pt = [t.x - ux * 0.25, t.y + 1.2 + (R() - 0.5) * 0.3, t.z - uz * 0.25];
      const knock = M.finisher || (t.guardT > 0);
      if (!t.remote) t.meleeBy = simTime;
      player.lunge = null;
      hurtHuman(t, w.dmg * M.dmg, ux * M.pow * 0.55, uz * M.pow * 0.55, M.pow, true, what, false, { zone, blunt: M.blunt, stagger: !knock, downT: 2.5, pt, dir: [ux, 0, uz], low: zone !== 'head' && zone !== 'torso' ? R() < (w.id === 'knife' ? 0.45 : 0.6) : null });
      if (M.launch && !t.remote && t.state === 'down') t.vy = M.launch;
      if (a.kind === 'shove' && !t.remote && t.state !== 'down') { t.vx += ux * 6; t.vz += uz * 6; }
      if (M.blunt) sparks(t.x - ux * 0.25, hy, t.z - uz * 0.25, [0.75, 0.1, 0.1], 3); else bloodBurst(t.x - ux * 0.2, hy - 0.2, t.z - uz * 0.2, 8);
      sfx(w.id === 'bat' ? 'whack' : 'punch');
      if (M.finisher) cam.shake = Math.max(cam.shake || 0, 0.1);
    }
    if (!M.arc && player.combo) player.combo.until = uiTime + 0.75;
  }

  function stepMelee(dt) {
    const a = player.attack, h = player.human;
    if (player.lunge) {
      const L = player.lunge;
      L.t -= dt;
      if (L.t <= 0 || h.state === 'down' || player.vehicle) player.lunge = null;
      else { h.vx = L.fx * L.sp; h.vz = L.fz * L.sp; }
    }
    if (!a || a.done || a.kind === 'shoot' || a.hit == null) return;
    if (player.vehicle || h.state === 'down' || h.swim || seq) { player.attack = null; return; }
    if (a.max - a.t >= a.hit) resolveMelee(a);
  }

  function groundAttack(w, t) {
    const h = player.human;
    const aimAt = bodyPoint(t, h.x, h.z);
    h.h = Math.atan2(aimAt.x - h.x, aimAt.z - h.z);
    const fx = Math.sin(h.h), fz = Math.cos(h.h);
    let move = w.id === 'bat' ? 'smashDown' : w.id === 'knife' ? 'stabDown' : player.groundAlt ? 'stomp' : 'kick';
    player.groundAlt = !player.groundAlt;
    const dur = move === 'kick' ? 0.38 : move === 'stomp' ? 0.42 : 0.5;
    player.fireCd = Math.max(w.rate, dur + 0.02);
    player.attack = { kind: move, t: dur, max: dur };
    player.punch = 0.35;
    const gap = Math.hypot(aimAt.x - h.x, aimAt.z - h.z) - (move === 'kick' ? 0.8 : 0.55);
    player.kick = { target: t, at: dur * 0.45, lunge: Math.max(0, gap), fx, fz, move, w: w.id };
    if (MOVE_NAMES[move]) say(MOVE_NAMES[move], '#ffd23f', 0.7, 1, 0.55);
  }

  function stepKick(dt) {
    const k = player.kick, h = player.human;
    if (!k) return;
    if (player.vehicle || h.state === 'down' || h.swim || seq) { player.kick = null; return; }
    if (k.lunge > 0) {
      const step = Math.min(k.lunge, 9 * dt);
      const nx = h.x + k.fx * step, nz = h.z + k.fz * step;
      if (W.blocked(nx, nz, 0.38, h.y + 0.5)) k.lunge = 0;
      else { h.x = nx; h.z = nz; k.lunge -= step; }
    }
    k.at -= dt;
    if (k.at > 0) return;
    player.kick = null;
    const t = k.target;
    if (!(peds.includes(t) || t.remote) || t.state !== 'down') return;
    const q = bodyPoint(t, h.x, h.z);
    if (Math.hypot(q.x - h.x, q.z - h.z) > 1.6 || Math.abs(t.y - h.y) > 1.5) { sfx('swish'); return; }
    const hero = player.hero.on, move = k.move || 'kick';
    const dmg = hero ? 160 : move === 'stomp' ? 30 : move === 'smashDown' ? 48 : move === 'stabDown' ? 62 : 22;
    const zone = t.remote ? null : hitZone(t, q.x, t.y + 0.3, q.z);
    const what = hero ? 'hero' : move === 'stabDown' ? 'knife' : move === 'smashDown' ? 'bat' : move === 'stomp' ? 'stomp' : 'fists';
    hurtHuman(t, dmg, k.fx * (hero ? 14 : 2), k.fz * (hero ? 14 : 2), 2, true, what, false, zone ? { zone, blunt: what !== 'knife', pt: [q.x, t.y + 0.3, q.z], dir: [k.fx * 0.3, -1, k.fz * 0.3] } : null);
    if (move === 'kick') { t.vx += k.fx * 1.4; t.vz += k.fz * 1.4; t.vy = 2.6; t.spinRate = (R() < 0.5 ? -1 : 1) * (1.5 + R() * 1.5); }
    else if (!t.remote) { t.vy = move === 'stomp' ? 0.8 : 1.2; }
    if (move === 'stomp' || move === 'smashDown') cam.shake = Math.max(cam.shake || 0, 0.08);
    if (what === 'knife') bloodBurst(q.x, t.y + 0.35, q.z, 10); else sparks(q.x, t.y + 0.35, q.z, [0.75, 0.1, 0.1], 5);
    sfx(move === 'smashDown' ? 'whack' : 'punch');
  }

  const camRay = () => {
    const dx = cam.look[0] - cam.x, dy = cam.look[1] - cam.y, dz = cam.look[2] - cam.z, l = Math.hypot(dx, dy, dz) || 1;
    return { ox: cam.x, oy: cam.y, oz: cam.z, dx: dx / l, dy: dy / l, dz: dz / l };
  };

  function rayHit(ox, oy, oz, dx, dy, dz, maxD, ignore, t0 = 0.6) {
    let best = { t: maxD, kind: null, ref: null };
    const ign = typeof ignore === 'function' ? ignore : null;
    for (let t = t0; t < maxD; t += 0.7) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (y < -0.7 || (y < W.groundAt(x, z) - 0.02 && !W.isWater(x, z))) { best = { t, kind: 'ground', ref: null }; break; }
      if (W.blocked(x, z, 0.02, y)) { best = { t, kind: 'wall', ref: null }; break; }
    }
    const hl = Math.hypot(dx, dz) || 1e-6;
    const people = [...peds, ...(player.vehicle ? [] : [player.human]), ...remoteHumans()];
    for (const p of people) {
      if (p === ignore || p.held || Math.abs(p.x - ox) > maxD + 2.5 || Math.abs(p.z - oz) > maxD + 2.5 || (ign && ign(p))) continue;
      const down = p.state === 'down';
      const [bx, bz] = down ? bodyAxis(p) : [0, 0];
      for (let s = 0; s <= (down ? BODY_LEN : 0); s += 0.34) {
        const px = p.x + bx * s, pz = p.z + bz * s;
        const tc = ((px - ox) * dx + (pz - oz) * dz) / (hl * hl);
        if (tc < 0 || tc > best.t) continue;
        const hx = ox + dx * tc, hz = oz + dz * tc, hy = oy + dy * tc;
        if (Math.hypot(hx - px, hz - pz) > (down ? 0.4 : 0.45)) continue;
        if (hy < p.y - 0.2 || hy > p.y + (down ? 0.8 : 2.05 - crouchOf(p) * 0.42)) continue;
        best = { t: tc, kind: 'human', ref: p };
      }
    }
    for (const v of [...vehicles, ...remoteVehicles()]) {
      if (v === ignore || v.held || (ign && ign(v)) || Math.abs(v.x - ox) > maxD + 5 || Math.abs(v.z - oz) > maxD + 5) continue;
      for (const c of Sim.circles(v)) {
        const rx = c.x - ox, rz = c.z - oz;
        const tc = (rx * dx + rz * dz) / (hl * hl);
        if (tc < 0 || tc > best.t) continue;
        const hx = ox + dx * tc, hz = oz + dz * tc, hy = oy + dy * tc;
        if (Math.hypot(hx - c.x, hz - c.z) > c.r + 0.15 || hy < v.y - 0.1 || hy > v.y + v.spec.hgt + 0.2) continue;
        best = { t: tc, kind: 'vehicle', ref: v };
      }
    }
    best.x = ox + dx * best.t; best.y = oy + dy * best.t; best.z = oz + dz * best.t;
    return best;
  }

  const BULLET_SP = { pistol: 240, smg: 220, shotgun: 190, rifle: 330, sniper: 520, jet: 600 };
  function shootBullet(kind, ox, oy, oz, dx, dy, dz, range, extra) {
    if (bullets.length > 600) bullets.splice(0, bullets.length - 600);
    const b = { kind, x: ox, y: oy, z: oz, ox, oy, oz, dx, dy, dz, sp: BULLET_SP[(extra && extra.wid) || kind] || 260, left: range, trav: 0, col: [1, 0.9, 0.45, 1] };
    if (extra) Object.assign(b, extra);
    bullets.push(b);
    return b;
  }
  function fxBullet(a, e, wid, col) {
    const dx = e[0] - a[0], dy = e[1] - a[1], dz = e[2] - a[2], l = Math.hypot(dx, dy, dz);
    if (l < 0.3) return;
    shootBullet('fx', a[0], a[1], a[2], dx / l, dy / l, dz / l, l, { wid, col: col || [1, 0.9, 0.45, 1] });
  }
  function bulletImpact(b, hit) {
    if (b.kind === 'gun') return gunHit(b.w, hit, b.dx, b.dz, b.trav + hit.t);
    if (b.kind === 'jet') return jetHit(hit, b.dx, b.dz);
    const r = hit.ref;
    if (hit.kind === 'human') {
      if (r === player.human) {
        if (heroShield()) { blockFx([b.ox, b.oy, b.oz], [hit.x, hit.y, hit.z]); return; }
        damagePlayer(b.dmgFoot); sparks(hit.x, hit.y, hit.z, [0.75, 0.1, 0.1], 3); return;
      }
      sparks(hit.x, hit.y, hit.z, [0.75, 0.1, 0.1], 3);
      if (r.remote) return;
      hurtHuman(r, b.wdmg, b.dx * b.wdmg * 0.25, b.dz * b.wdmg * 0.25, 3 + b.wdmg * 0.15, false, b.wid, false, { zone: hitZone(r, hit.x, hit.y, hit.z, b.dx, b.dz), close: b.trav + hit.t < 8, pt: [hit.x, hit.y, hit.z], dir: [b.dx, b.dy || 0, b.dz] });
    } else if (hit.kind === 'vehicle') {
      if (r === player.vehicle && !player.cheats.god) r.health -= b.dmgCar * (r.spec.armor || 1);
      sparks(hit.x, hit.y, hit.z, [1, 0.8, 0.3, 1], 3);
    } else if (hit.kind) sparks(hit.x, hit.y, hit.z, [0.8, 0.8, 0.75], 3);
  }
  function stepBullets(dt) {
    if (!(dt > 0)) return;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i], seg = Math.min(b.sp * dt, b.left);
      if (b.kind !== 'fx') {
        const g = 0.6 + 0.7 * Math.max(0, Math.ceil((b.trav - 0.6) / 0.7));
        const hit = rayHit(b.x, b.y, b.z, b.dx, b.dy, b.dz, seg, b.ign, g - b.trav);
        if (b.kind === 'npc' && !b.whiz) {
          const T = player.vehicle || player.human, cy = (T.y || 0) + 1.2;
          const tc = clamp((T.x - b.x) * b.dx + (cy - b.y) * b.dy + (T.z - b.z) * b.dz, 0, hit.t);
          if (Math.hypot(b.x + b.dx * tc - T.x, b.y + b.dy * tc - cy, b.z + b.dz * tc - T.z) < 2) { b.whiz = true; if (hit.ref !== T) sfx('swish', 0.7); }
        }
        if (hit.kind) { bullets.splice(i, 1); bulletImpact(b, hit); continue; }
      }
      b.x += b.dx * seg; b.y += b.dy * seg; b.z += b.dz * seg; b.trav += seg; b.left -= seg;
      if (b.left <= 1e-3) bullets.splice(i, 1);
    }
  }
  function drawBullets(bld) {
    for (const b of bullets) {
      const L = Math.min(b.trav + 0.4, b.kind === 'jet' || b.wid === 'jet' ? 3.6 : 2.4);
      for (let k = 0; k < 8; k++) {
        const q = (k / 7) * L, sz = 0.17 - k * 0.014;
        bld.cbox(b.x - b.dx * q, b.y - b.dy * q, b.z - b.dz * q, sz, sz, sz, k === 0 ? [1, 1, 0.85, 1] : b.col);
      }
    }
  }

  function tracer(ax, ay, az, bx, by, bz, col = [1, 0.9, 0.45, 1]) {
    const n = Math.min(14, Math.max(3, Math.round(Math.hypot(bx - ax, by - ay, bz - az) / 3)));
    for (let k = 1; k <= n; k++) {
      const q = k / n;
      fx.push({ x: lerp(ax, bx, q), y: lerp(ay, by, q), z: lerp(az, bz, q), vx: 0, vy: 0, vz: 0, life: 0.06, max: 0.06, col, size: 0.12, grav: 0, still: true });
    }
  }
  function sparks(x, y, z, col, n = 5) {
    for (let k = 0; k < n; k++) fx.push({ x, y, z, vx: (R() - 0.5) * 5, vy: R() * 4, vz: (R() - 0.5) * 5, life: 0.25, max: 0.25, col, size: 0.14, grav: 1 });
  }

  function autoTarget(w) {
    const h = player.human;
    const fx = Math.sin(h.h), fz = Math.cos(h.h);
    let best = null, score = Infinity;
    for (const p of [...peds, ...remoteHumans()]) {
      if (p.dead) continue;
      const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
      if (d > Math.min(w.range, 45) || d < 0.5) continue;
      const cos = (dx * fx + dz * fz) / d;
      if (cos < 0.82) continue;
      const sc = d * (2 - cos) * (p.role === 'officer' ? 0.8 : 1);
      if (sc < score && W.lineOfSight(h.x, h.z, p.x, p.z, 1.4)) { score = sc; best = p; }
    }
    return best;
  }

  function aimDirection(w, ox, oy, oz) {
    if (player.aiming) {
      const r = camRay();
      const skip = scoped() ? 0.3 : cam.dist + 0.8;
      const hit = rayHit(r.ox + r.dx * skip, r.oy + r.dy * skip, r.oz + r.dz * skip, r.dx, r.dy, r.dz, w.range, player.human);
      const tx = hit.x - ox, ty = hit.y - oy, tz = hit.z - oz, l = Math.hypot(tx, ty, tz) || 1;
      return [tx / l, ty / l, tz / l];
    }
    const t = autoTarget(w);
    player.target = t;
    if (t) {
      const ty = t.state === 'down' ? t.y + 0.3 : t.y + 1.2;
      const c = { ...bodyPoint(t) };
      if (t.state !== 'down') { const fl = Math.hypot(c.x - ox, c.z - oz) / (BULLET_SP[w.id] || 260); c.x += (t.vx || 0) * fl; c.z += (t.vz || 0) * fl; }
      const dx = c.x - ox, dy = ty - oy, dz = c.z - oz, l = Math.hypot(dx, dy, dz) || 1;
      return [dx / l, dy / l, dz / l];
    }
    const h = player.human;
    return [Math.sin(h.h), -0.02, Math.cos(h.h)];
  }

  function startReload() {
    const w = WBY[player.cur], st = player.weapons[player.cur];
    if (!w || w.melee || !st || player.reload > 0) return;
    if (st.clip >= w.clip || (st.ammo <= 0 && !player.cheats.ammo)) return;
    player.reload = w.reload;
    sfx('reload');
  }

  function fire(w) {
    const st = player.weapons[w.id];
    if (!st || player.reload > 0 || player.fireCd > 0) return;
    if (st.clip <= 0) {
      if (st.ammo <= 0 && !player.cheats.ammo) { if (!fire.emptyAt || simTime - fire.emptyAt > 0.6) { fire.emptyAt = simTime; sfx('empty'); say('OUT OF AMMO', '#ff5a5a', 1, 1, 0.62); } }
      else startReload();
      return;
    }
    player.fireCd = w.rate;
    if (!player.cheats.ammo) st.clip--;
    const h = player.human;
    const ox = h.x + Math.sin(h.h) * 0.6, oy = h.y + 1.45, oz = h.z + Math.cos(h.h) * 0.6;
    const [ax, ay, az] = aimDirection(w, ox, oy, oz);
    h.h = Math.atan2(ax, az);
    player.attack = { kind: 'shoot', t: 0.12, max: 0.12 };
    fx.push({ x: ox + ax * 0.5, y: oy + ay * 0.5, z: oz + az * 0.5, vx: 0, vy: 0, vz: 0, life: 0.05, max: 0.05, col: [1, 0.85, 0.3, 1], size: 0.4, grav: 0, still: true });
    if (w.projectile) {
      rockets.push({ x: ox, y: oy, z: oz, vx: ax * 55, vy: ay * 55, vz: az * 55, life: 4, byPlayer: true });
      netFx('rocket', [ox, oy, oz], [ax * 55, ay * 55, az * 55]);
    } else {
      for (let k = 0; k < (w.pellets || 1); k++) {
        const spr = w.hipSpread && !player.aiming ? w.hipSpread : w.spread;
        let dx = ax + (R() - 0.5) * 2 * spr, dy = ay + (R() - 0.5) * 2 * spr, dz = az + (R() - 0.5) * 2 * spr;
        const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        if (k === 0 && net.ready) { const end = rayHit(ox, oy, oz, dx, dy, dz, w.range, player.human); netFx('tracer', [ox, oy, oz], [end.x, end.y, end.z], w.id); }
        shootBullet('gun', ox, oy, oz, dx, dy, dz, w.range, { w, wid: w.id, ign: (q) => q === player.human || q === player.vehicle });
      }
    }
    sfx(w.id);
    if (w.scope) { if (player.aiming) cam.pitch = clamp(cam.pitch - 0.035, -0.5, 0.65); }
    alertPeds(h.x, h.z, w.scope ? 90 : 50);
    provokeArmed(h.x, h.z, 30);
    if (copWitness(h.x, h.z, 50)) crime(1, 'SHOTS FIRED');
    if (st.clip <= 0) startReload();
  }

  function gunHit(w, hit, dx, dz, dist) {
    if (hit.kind === 'human') {
      if (hit.ref !== player.human && !peds.includes(hit.ref) && !hit.ref.remote) return;
      const zr = hit.ref.remote ? null : { zone: hitZone(hit.ref, hit.x, hit.y, hit.z, dx, dz), close: dist < 8, pt: [hit.x, hit.y, hit.z], dir: [dx, 0, dz] };
      hurtHuman(hit.ref, w.dmg, dx * w.dmg * 0.25, dz * w.dmg * 0.25, 3 + w.dmg * 0.15, true, w.id, false, zr);
      if (zr && zr.zone === 'head') sparks(hit.x, hit.y, hit.z, [0.75, 0.1, 0.1], 6);
      if (hit.ref.remote && hit.ref.big) { sparks(hit.x, hit.y, hit.z, [1, 0.9, 0.5, 1], 5); sfx('ricochet', 0.6); } else sparks(hit.x, hit.y, hit.z, [0.75, 0.1, 0.1], 3);
    } else if (hit.kind === 'vehicle') {
      const v = hit.ref;
      if (v.remote) { netHit(v.remote, 'veh', w.dmg * 2.2, 0, 0, 0, w.id); sparks(hit.x, hit.y, hit.z, [1, 0.8, 0.3, 1]); return; }
      if (!(player.cheats.god && v === player.vehicle)) v.health -= w.dmg * 2.2 * (v.spec.armor || 1);
      v.lastHitByPlayer = simTime;
      if (v.health <= 0 && !v.burning) v.burning = 0.001;
      if (v.driver === 'cop') crime(Math.max(2, player.wanted), 'SHOT AT POLICE');
      if (v.driver === 'npc' && v.ai) v.ai.cruise = 20;
      sparks(hit.x, hit.y, hit.z, [1, 0.8, 0.3, 1]);
    } else if (hit.kind) sparks(hit.x, hit.y, hit.z, [0.8, 0.8, 0.75]);
  }

  function heroBodyHit(rx, ry, rz, seg) {
    const h = player.human, S = heroScale(h);
    let px = h.x, pz = h.z, py = h.y;
    if (seg) {
      const sx = h.x - seg.x, sy = h.y - seg.y, sz = h.z - seg.z, L2 = sx * sx + sy * sy + sz * sz;
      const t = L2 > 1e-6 ? clamp(((rx - seg.x) * sx + (ry - 1 * S - seg.y) * sy + (rz - seg.z) * sz) / L2, 0, 1) : 1;
      px = seg.x + sx * t; py = seg.y + sy * t; pz = seg.z + sz * t;
    }
    return Math.hypot(rx - px, rz - pz) < 0.5 * S && ry > py - 0.1 && ry < py + 2 * S;
  }
  function stepRockets(dt) {
    const hh = player.human, seg = stepRockets.last;
    stepRockets.last = { x: hh.x, y: hh.y, z: hh.z };
    const shield = heroShield();
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.life -= dt;
      if (r.cosmetic) {
        r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
        if (R() < 0.7) fx.push({ x: r.x, y: r.y, z: r.z, vx: 0, vy: 0.4, vz: 0, life: 0.5, max: 0.5, col: [0.6, 0.6, 0.62], size: 0.3, grav: 0 });
        if (shield && heroBodyHit(r.x, r.y, r.z, seg)) { rockets.splice(i, 1); blastFx(r.x, r.y, r.z); cam.shake = Math.max(cam.shake || 0, 0.4); continue; }
        if (r.life <= 0 || r.y < W.groundAt(r.x, r.z) - 1) rockets.splice(i, 1);
        continue;
      }
      const steps = 4;
      let boom = r.life <= 0;
      for (let s = 0; s < steps && !boom; s++) {
        if (s === 0 && r.target && !r.target.dead && (vehicles.includes(r.target) || (r.target.remote && net.remotes.has(r.target.remote) && net.remotes.get(r.target.remote).veh === r.target))) {
          const t = r.target, dx = t.x - r.x, dy = t.y + 1 - r.y, dz = t.z - r.z, d = Math.hypot(dx, dy, dz) || 1;
          const k = Math.min(1, dt * 4);
          let nx = r.vx / r.sp + (dx / d - r.vx / r.sp) * k, ny = r.vy / r.sp + (dy / d - r.vy / r.sp) * k, nz = r.vz / r.sp + (dz / d - r.vz / r.sp) * k;
          const nl = Math.hypot(nx, ny, nz) || 1;
          r.vx = (nx / nl) * r.sp; r.vy = (ny / nl) * r.sp; r.vz = (nz / nl) * r.sp;
        }
        r.x += (r.vx * dt) / steps; r.y += (r.vy * dt) / steps; r.z += (r.vz * dt) / steps;
        if (r.y <= W.groundAt(r.x, r.z) || r.y < -0.6 || W.blocked(r.x, r.z, 0.15, r.y)) boom = true;
        const reach = (v) => (v.spec.air ? v.spec.span / 2 : 3);
        for (const v of [...vehicles, ...remoteVehicles()]) if (!boom && v !== r.src && Math.abs(v.x - r.x) < reach(v) && Math.abs(v.z - r.z) < reach(v) && r.y < v.y + v.spec.hgt + 0.3 && r.y > v.y - 0.5 && (v.spec.air ? Math.hypot(v.x - r.x, v.z - r.z) < reach(v) : Sim.circles(v).some((c) => Math.hypot(c.x - r.x, c.z - r.z) < c.r + 0.2))) boom = true;
        for (const p of [...peds, ...remoteHumans()]) if (!boom && Math.abs(p.x - r.x) < 0.7 && Math.abs(p.z - r.z) < 0.7 && r.y > p.y && r.y < p.y + (p.state === 'down' ? 0.8 : 2)) boom = true;
        if (!boom && shield && r.byPlayer && r.armed && heroBodyHit(r.x, r.y, r.z, seg)) { boom = true; cam.shake = Math.max(cam.shake || 0, 0.4); }
        if (!boom && !r.byPlayer && !player.vehicle && heroBodyHit(r.x, r.y, r.z, seg)) boom = true;
      }
      if (r.byPlayer && !r.armed && !heroBodyHit(r.x, r.y, r.z, null)) r.armed = true;
      if (R() < 0.7) fx.push({ x: r.x, y: r.y, z: r.z, vx: 0, vy: 0.4, vz: 0, life: 0.5, max: 0.5, col: [0.6, 0.6, 0.62], size: 0.3, grav: 0 });
      if (boom) { rockets.splice(i, 1); blast(r.x, Math.max(r.y, 0.3), r.z, r.byPlayer, null); }
    }
  }

  function officerShoot(o, dt) {
    if ((player.wanted < 2 && !o.soldier) || player.wanted < 1 || o.dead || o.held || o.state === 'down' || seq || o.cuffing || o.canShoot === false || !hasHand(o, 'rArm')) return;
    o.shootCd = (o.shootCd == null ? 0.6 + R() : o.shootCd) - dt;
    if (o.shootCd > 0) return;
    o.shootCd = o.soldier ? 0.35 + R() * 0.4 : 0.8 + R() * 0.7;
    if (!npcShot(o, o.soldier ? 'rifle' : 'pistol', o.soldier ? 9 : 7, o.soldier ? 30 : 18, o.soldier ? 60 : 45)) o.shootCd = 0.15;
  }

  function blastFx(x, y, z, vol = 1) {
    sfx('boom', vol);
    for (let k = 0; k < 46; k++) {
      const a = R() * Math.PI * 2, s = 3 + R() * 10;
      fx.push({ x, y, z, vx: Math.cos(a) * s, vy: 4 + R() * 9, vz: Math.sin(a) * s, life: 0.6 + R() * 0.9, max: 1.5, col: R() < 0.6 ? [1, 0.55 + R() * 0.3, 0.1, 1] : [0.25, 0.25, 0.28], size: 0.6 + R() * 0.9, grav: 1 });
    }
  }
  function blast(x, y, z, byPlayer, src) {
    blastFx(x, y, z);
    if (byPlayer || (src && src === player.vehicle)) netFx('boom', [x, y, z]);
    let hurt = false;
    const chain = [];
    for (const o of [...vehicles, ...remoteVehicles()]) {
      if (o === src || o.dead) continue;
      const d = Math.hypot(o.x - x, o.z - z, (o.y + 1 - y) * (o.spec.air ? 0.6 : 0.4));
      if (d < (o.spec.air ? 12 : 10)) {
        const rr = o.spec.air ? 12 : 10;
        if (o.remote) { if (byPlayer) netHit(o.remote, 'veh', 1300 * (1 - d / rr), 0, 0, 0, 'boom'); continue; }
        if (!(player.cheats.god && o === player.vehicle)) o.health -= 1300 * (1 - d / rr);
        const k = Math.max(0, (rr - 1 - d) * 1.2);
        o.vx += ((o.x - x) / (d || 1)) * k; o.vz += ((o.z - z) / (d || 1)) * k;
        if (byPlayer) o.lastHitByPlayer = simTime;
        if (o.health <= -200) chain.push(o);
        else if (o.health <= 0) o.burning = Math.max(o.burning, 3.5);
        hurt = true;
      }
    }
    const hs = [...peds, ...(player.vehicle ? [] : [player.human]), ...remoteHumans()];
    for (const p of hs) {
      const d = Math.hypot(p.x - x, p.z - z, (p.y + 1 - y) * 0.5);
      if (d < 8) {
        const k = 1 - d / 8;
        hurtHuman(p, 130 * k, ((p.x - x) / (d || 1)) * 9 * k, ((p.z - z) / (d || 1)) * 9 * k, 14 * k + 2, byPlayer && p !== player.human, 'boom');
        if (!p.remote && p !== player.human && peds.includes(p)) {
          const ux = (p.x - x) / (d || 1), uz = (p.z - z) / (d || 1), aliveAfterHit = !p.dead;
          if (d < 2.2) gibHuman(p, ux * 9, uz * 9);
          else if (d < 5.5) { const n = 1 + (R() < (5.5 - d) / 3.3 ? 1 : 0); for (let i = 0; i < n; i++) { const opts = LIMBS.filter((q) => hasLimb(p, q)); if (opts.length) severLimb(p, pick(opts), ux * 8, uz * 8, 'boom', R() < 0.35); } if (peds.includes(p)) { const M = bodyMatrix(p), sd = -Math.sign(M[8] * ux + M[10] * uz) || 1; for (let i = 0; i < 2 + R() * 3; i++) addHoleLocal(p, (R() - 0.5) * 0.3, 1 + R() * 0.5, sd, 0.05 + R() * 0.07); if (d < 3.5 && R() < 0.5) severLimb(p, 'head', ux * 8, uz * 8, 'boom'); } }
          if (byPlayer && aliveAfterHit && p.dead) crime(p.role === 'officer' ? Math.max(2, player.wanted + 1) : Math.max(2, player.wanted), p.role === 'officer' ? 'OFFICER DOWN' : 'MURDER');
        }
        if (!p.remote) hurt = true;
      }
    }
    alertPeds(x, z, 60);
    if (byPlayer && (hurt || copWitness(x, z, 60))) crime(1, 'EXPLOSION');
    pendingBlasts.push(...chain);
  }

  const pendingBlasts = [];
  function explode(v) {
    if (v.dead) return;
    v.dead = true;
    v.health = -999;
    v.siren = false;
    blast(v.x, v.y + 1, v.z, !!(v.lastHitByPlayer && simTime - v.lastHitByPlayer < 8 && player.vehicle !== v), v);
    if (player.vehicle === v) { if (!player.cheats.health) { player.hp = 0; wasted('WASTED'); } else exitVehicle(); }
  }

  function wasted(kind) {
    if (seq) return;
    if (kind === 'WASTED') netSend({ t: 'died', by: simTime - net.lastHitAt < 10 ? net.lastHitBy : 0 });
    seq = { kind, t: 3.2 };
    sfx(kind === 'BUSTED' ? 'busted' : 'wasted');
    if (mission) failMission(kind === 'BUSTED' ? 'BUSTED' : 'WASTED');
  }

  function respawn() {
    const busted = seq.kind === 'BUSTED';
    const at = busted ? P.police : P.hospital;
    const fee = busted ? 500 : 300;
    const paid = Math.min(money, fee);
    money -= paid;
    if (player.vehicle) { player.vehicle.driver = null; player.vehicle.thr = 0; player.vehicle = null; }
    Object.assign(player.human, Sim.makeHuman(at.x, at.z, Math.PI / 2, PLAYER_LOOK));
    player.hp = 100; player.godBrokenUntil = 0; player.waybig = false; player.wbFire = false;
    player.wanted = 0;
    player.bust = 0;
    player.reload = 0; player.fireCd = 0; player.aiming = false; player.kick = null; rockets = []; bullets = []; looseChutes = [];
    player.arrest = null; player.attack = null; player.lunge = null; player.combo = null; player.guard = false; player.stagger = 0;
    if (player.hero.carry) releaseCarry();
    player.hero.fly = false; player.hero.laser = false; player.hero.grab = null;
    if (!player.cheats.god) {
      player.weapons = { fists: { clip: 0, ammo: 0 } };
      player.cur = 'fists';
      say(busted ? 'THE POLICE TOOK YOUR WEAPONS' : 'YOU LOST YOUR WEAPONS', '#ff8c9c', 3, 1, 0.7);
    }
    vehicles = vehicles.filter((v) => v.driver !== 'cop');
    peds = peds.filter((p) => p.role !== 'officer');
    for (const p of peds) if (p.hostile) calmDown(p);
    say(busted ? `BAIL PAID: $${paid}` : `HOSPITAL BILL: $${paid}`, '#ffd23f', 3, 1, 0.62);
    seq = null;
    snap(player.human);
    cam.init = false;
    player.heatSafe = !!inHeat(player.human.x, player.human.z);
  }

  function restrictedArea(dt) {
    const p = ppos();
    const inside = W.inBase(p.x, p.z) && (p.y || 0) < 250;
    const near = !inside && W.inBase(p.x, p.z, 70) && (p.y || 0) < 250;
    if (near && !(restrictedArea.warned > simTime)) { restrictedArea.warned = simTime + 8; say('RESTRICTED AREA AHEAD: FORT GRANITE', '#ff8c1a', 2.5, 1, 0.62); }
    if (inside && !player.cheats.nolaw) {
      if (player.wanted < 4) crime(4, 'RESTRICTED AREA! TRESPASSING ON FORT GRANITE');
      player.evade = 0;
      restrictedArea.t = (restrictedArea.t || 0) - dt;
      const soldiers = peds.filter((o) => o.soldier && !o.dead).length;
      if (restrictedArea.t <= 0 && soldiers < 7) {
        restrictedArea.t = 1.2;
        const B = W.BASE;
        for (let k = 0; k < 16; k++) {
          const a = R() * Math.PI * 2, d = 30 + R() * 50;
          const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
          if (x < B.x0 + 4 || x > B.x1 - 4 || z < B.z0 + 4 || z > B.z1 - 4 || W.blocked(x, z, 0.6)) continue;
          const o = Sim.makeHuman(x, z, Math.atan2(p.x - x, p.z - z), SOLDIER_LOOK);
          o.role = 'officer'; o.soldier = true; o.hp = 140;
          o.ai = { speed: 5.4 };
          peds.push(o);
          break;
        }
      }
    }
  }

  function startCourier(fromJob) {
    const pos = ppos();
    const cands = W.roadNodes.filter((n) => { const d = Math.hypot(n.x - pos.x, n.z - pos.z); return d > 650 && d < 1500 && n.adj.length >= 2 && n.z <= W.RING.z1; });
    const n = pick(cands);
    const start = W.nearestNode(pos.x, pos.z);
    const path = W.path(start.id, n.id);
    const len = (path ? path.length : 12) * 100;
    const dest = [[9, 9], [-9, 9], [9, -9], [-9, -9], [0, 0]].map(([dx, dz]) => ({ x: n.x + dx, z: n.z + dz })).find((p) => !W.isWater(p.x, p.z)) || { x: n.x, z: n.z };
    mission = { type: 'courier', dest, timeLeft: Math.round(len / 15 + 22), reward: Math.round((300 + len * 0.45) / 10) * 10, fromJob, offFoot: 0 };
    say('COURIER JOB: DELIVER THE PARCEL', '#ffd23f', 3, 2, 0.3);
    sfx('beep');
  }

  function startRace() {
    const start = W.nearestNode(P.raceStart.x, P.raceStart.z);
    let route = [start.id], prev = -1, cur = start.id;
    const seen = new Set([cur]);
    for (let k = 0; k < 26; k++) {
      const opts = W.nodes[cur].adj.filter((m) => m !== prev && !seen.has(m) && W.nodes[m].z <= W.RING.z1);
      if (!opts.length) break;
      const nx = pick(opts);
      prev = cur; cur = nx; seen.add(cur); route.push(cur);
    }
    const cps = [];
    for (let k = 2; k < route.length; k += 2) {
      const n = W.nodes[route[k]], pn = W.nodes[route[k - 1]];
      cps.push({ x: n.x, z: n.z, h: Math.atan2(n.x - pn.x, n.z - pn.z) });
    }
    if (cps.length < 4) { say('RACE ROUTE BLOCKED, TRY AGAIN', '#ff5a5a'); return; }
    mission = { type: 'race', cps, idx: 0, time: 0, limit: Math.round(((route.length - 1) * 100) / 24 + 20) };
    say(`STREET RACE: ${cps.length} CHECKPOINTS`, '#29d8ff', 3, 2, 0.3);
    sfx('beep');
  }

  function passMission(textLine, reward) {
    money += reward;
    say(textLine, '#7dff5c', 3.5, 2, 0.3);
    say(`+$${reward}`, '#7dff5c', 3, 3, 0.42);
    sfx('pass');
    mission = null;
  }
  function failMission(why) {
    say(`MISSION FAILED: ${why}`, '#ff5a5a', 3, 2, 0.3);
    sfx('fail');
    mission = null;
  }

  function updateMission(dt) {
    const v = player.vehicle;
    const pos = ppos();
    if (!mission) {
      for (const j of P.jobs) {
        if (Math.hypot(j.x - pos.x, j.z - pos.z) < 5) {
          if (j.cool > simTime) continue;
          j.cool = simTime + 6;
          if (!v) say('GET A VEHICLE FOR COURIER JOBS', '#ffd23f', 2.5, 1, 0.62);
          else startCourier(j);
        }
      }
      if (Math.hypot(P.raceStart.x - pos.x, P.raceStart.z - pos.z) < 8 && !(P.raceStart.cool > simTime)) {
        P.raceStart.cool = simTime + 6;
        if (!v || v.spec.air) say('GET A CAR OR BIKE TO RACE', '#29d8ff', 2.5, 1, 0.62);
        else startRace();
      }
      return;
    }
    if (mission.type === 'courier') {
      mission.timeLeft -= dt;
      mission.offFoot = v ? 0 : mission.offFoot + dt;
      if (v && (!v.spec.air || v.grounded) && Math.hypot(mission.dest.x - v.x, mission.dest.z - v.z) < 10) { save.jobs++; passMission('PARCEL DELIVERED!', mission.reward); return; }
      if (mission.timeLeft <= 0) failMission('OUT OF TIME');
      else if (mission.offFoot > 20) failMission('LEFT THE VEHICLE');
    } else if (mission.type === 'race') {
      mission.time += dt;
      const cp = mission.cps[mission.idx];
      if (v && Math.hypot(cp.x - v.x, cp.z - v.z) < 10) {
        mission.idx++;
        sfx('beep');
        if (mission.idx >= mission.cps.length) {
          const best = save.raceBest == null || mission.time < save.raceBest;
          if (best) save.raceBest = mission.time;
          const reward = save.raceWins === 0 ? 1500 : 400;
          save.raceWins++;
          passMission(best ? `RACE WON! NEW BEST ${fmt(mission.time)}` : `RACE WON IN ${fmt(mission.time)}`, reward);
          return;
        }
      }
      if (mission.time > mission.limit) failMission('TOO SLOW');
      else if (!v) failMission('LEFT THE VEHICLE');
    }
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const keys = {};
  const mouse = { down: false, x: 0, y: 0 };

  function footInput(dt) {
    const h = player.human;
    if (player.arrest) return { vx: 0, vz: 0, jump: false };
    const f = [Math.sin(cam.yaw), Math.cos(cam.yaw)], r = [-Math.cos(cam.yaw), Math.sin(cam.yaw)];
    let mx = 0, mz = 0;
    if (keys.KeyW || keys.ArrowUp) { mx += f[0]; mz += f[1]; }
    if (keys.KeyS || keys.ArrowDown) { mx -= f[0]; mz -= f[1]; }
    if (keys.KeyD || keys.ArrowRight) { mx += r[0]; mz += r[1]; }
    if (keys.KeyA || keys.ArrowLeft) { mx -= r[0]; mz -= r[1]; }
    const l = Math.hypot(mx, mz);
    const H = player.hero;
    const speed = H.on ? (H.ultra ? 360 : H.fast ? 38 : keys.ShiftLeft || keys.ShiftRight ? 10 : 4) : keys.ShiftLeft || keys.ShiftRight ? 6.6 : 3.1;
    const sprint = keys.ShiftLeft || keys.ShiftRight;
    const sp = h.swim ? (sprint ? 3.4 : 2.2) : player.aiming ? 2.4 : player.guard ? 2.0 : player.stagger > 0 ? 1.2 : speed;
    if (H.on && H.superJump) {
      const pressed = !!keys.Space;
      if (H.leap && (h.grounded || h.swim || h.state === 'down') && h.vy <= 0) H.leap = null;
      if (pressed && !H.spaceHeld && (h.grounded || h.swim) && h.state !== 'down' && !H.charging) {
        if (h.swim) { h.swim = false; h.y = Math.max(h.y, 0.45); }
        const height = H.ultra ? 120 : H.fast ? 60 : 30, fwd = H.ultra ? 60 : H.fast ? 25 : 10;
        const dx = l ? mx / l : Math.sin(h.h), dz = l ? mz / l : Math.cos(h.h);
        h.vy = Math.sqrt(2 * Sim.GRAVITY * height); h.grounded = false; h.y += 0.05;
        h.vx = dx * fwd; h.vz = dz * fwd; H.leap = { vx: dx * fwd, vz: dz * fwd, from: h.y };
        sfx('thump', 30); sfx('swish'); shockwave(0.18, h.x, h.y - 0.05, h.z, false);
      }
      H.spaceHeld = pressed;
      if (H.leap) { const st = Math.min(sp, 12) * 0.5; return { vx: H.leap.vx + (l ? (mx / l) * st : 0), vz: H.leap.vz + (l ? (mz / l) * st : 0), jump: false }; }
      return { vx: l ? (mx / l) * sp : 0, vz: l ? (mz / l) * sp : 0, jump: false };
    }
    return { vx: l ? (mx / l) * sp : 0, vz: l ? (mz / l) * sp : 0, jump: !!keys.Space && !h.swim };
  }
  function carInput() {
    return {
      up: !!(keys.KeyW || keys.ArrowUp), down: !!(keys.KeyS || keys.ArrowDown), hand: !!keys.Space,
      steer: ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0),
    };
  }

  let renderAlpha = 1;
  let uiTime = 0;
  function snap(o) { o.ox = o.x; o.oy = o.y; o.oz = o.z; o.oh = o.h; o.op = o.pitch || 0; o.or = o.roll || 0; }
  function ip(o) {
    if (o.ox == null || Math.abs(o.x - o.ox) + Math.abs(o.z - o.oz) + Math.abs(o.y - o.oy) > 30) return o;
    const a = renderAlpha;
    return { x: lerp(o.ox, o.x, a), y: lerp(o.oy, o.y, a), z: lerp(o.oz, o.z, a), h: o.oh + wrapAngle(o.h - o.oh) * a, pitch: lerp(o.op, o.pitch || 0, a), roll: lerp(o.or, o.roll || 0, a) };
  }

  function stepWorld(dt, pdt = dt) {
    for (const v of vehicles) snap(v);
    for (const p of peds) snap(p);
    for (const r of rockets) snap(r);
    for (const pc of pieces) snap(pc);
    snap(player.human);
    simTime += dt;
    uiTime += pdt;
    netUpdateRemotes();
    netSendState(pdt);
    clock = (clock + dt * (24 / DAY_SECONDS)) % 24;
    const pos = ppos();
    const px = pos.x, pz = pos.z;

    if (player.punch > 0) player.punch -= pdt;
    if (player.fireCd > 0) player.fireCd -= pdt;
    if (player.attack) { player.attack.t -= pdt; if (player.attack.t <= 0) player.attack = null; }
    stepKick(pdt);
    stepMelee(pdt);
    stepArrest(dt);
    if (player.stagger > 0) player.stagger -= pdt;
    {
      const hh = player.human, wcur = WBY[player.cur];
      player.guard = !!((mouse.guard && !player.hero.on) || keys.KeyB) && wcur && wcur.melee && !player.vehicle && !hh.swim && hh.state !== 'down' && !player.arrest && !seq && !player.waybig;
    }
    stepLaser(pdt);
    stepHeroPowers(pdt);
    stepCracks(dt, pdt);
    stepNude(pdt);
    stepBust(pdt);
    stepSonic(pdt);
    stepFlares(dt, pdt);
    stepHeat(dt);
    stepPee(dt, pdt);
    stepCosmic(dt);
    if (player.hero.fly && (player.vehicle || player.human.state === 'down' || seq)) { player.hero.fly = false; player.human.fly = false; }
    if (player.reload > 0) {
      player.reload -= pdt;
      if (player.reload <= 0) {
        const w = WBY[player.cur], st = player.weapons[player.cur];
        if (w && st && !w.melee) {
          const take = player.cheats.ammo ? w.clip - st.clip : Math.min(w.clip - st.clip, st.ammo);
          st.clip += take;
          if (!player.cheats.ammo) st.ammo -= take;
        }
        player.reload = 0;
      }
    }
    if (!player.waybig && (player.vehicle || player.human.swim || player.human.state === 'down' || WBY[player.cur].melee)) player.aiming = player.aiming && !player.vehicle && !player.human.swim && player.human.state !== 'down' && !WBY[player.cur].melee;
    if (fireHeld && !seq && !player.arrest && (player.vehicle ? player.vehicle.spec.armed : WBY[player.cur].auto)) attack();
    if (player.cheats.health && !(player.godBrokenUntil > uiTime)) player.hp = 100;
    stepRockets(dt);
    stepBullets(dt);
    stepLooseChutes(dt);
    stepPieces(dt);
    stepThrown(dt);
    if (dt > 0) stepVehicleImpacts();
    while (pendingBlasts.length) explode(pendingBlasts.shift());
    if (!seq) {
      const h = player.human;
      if (player.vehicle) {
        const pv = player.vehicle;
        Sim.stepVehicle(pv, pv.spec.air ? planeInput() : carInput(), pdt, W);
        if (pv.spec.tank) { const e = wrapAngle(cam.yaw - pv.h - (pv.tur || 0)); pv.tur = wrapAngle((pv.tur || 0) + clamp(e, -1.6 * pdt, 1.6 * pdt)); }
        if (player.cheats.god) { pv.health = pv.spec.hp; pv.burning = 0; }
        if (pv.crashed && !pv.dead) {
          if (player.cheats.god) {
            const gy = W.groundAt(pv.x, pv.z);
            Object.assign(pv, { crashed: false, grounded: true, y: Math.max(gy, pv.y), spd: 0, thr: 0, fp: 0, roll: 0, pitch: 0, vx: 0, vz: 0, vy: 0 });
            if (pv.y > gy + 1) { pv.y = gy; }
            sfx('crash', 40);
          } else { pv.health = -999; explode(pv); }
        }
        if (pv.spec.armed && pv.grounded && pv.spd < 2 && W.inBase(pv.x, pv.z) && pv.missiles < 8) { pv.missiles = 8; say('MISSILES REARMED', '#7dff5c', 2, 1, 0.62); }
        if (pv.spec.air && pv.outside && !(stepWorld.edgeSaid > simTime)) { stepWorld.edgeSaid = simTime + 4; say('EDGE OF THE MAP, TURNING BACK', '#ffd23f', 2, 1, 0.62); }
        h.x = player.vehicle.x; h.z = player.vehicle.z; h.y = player.vehicle.y;
      } else if (h.state === 'down') {
        Sim.stepHuman(h, {}, pdt, W);
        if (h.down <= 0) h.state = 'walk';
      } else {
        const wasAir = !h.grounded && !h.swim, vyIn = h.vy;
        const H = player.hero, wasSlam = H.slam, wasFly = H.fly;
        if (player.waybig) { stepWaybig(pdt); }
        else if (H.ultra) {
          const fin = H.fly ? null : H.slam || H.charging ? {} : footInput(pdt);
          const vEst = Math.max(Math.hypot(h.vx, h.vz, H.fly ? h.vy || 0 : 0), H.fly ? 450 : fin && (fin.vx || fin.vz) ? 360 : 0);
          const nSub = clamp(Math.ceil((vEst * pdt) / 0.5), 1, 24);
          const startFly = H.fly;
          for (let i = 0; i < nSub; i++) { if (startFly) { stepFlight(pdt / nSub); if (!H.fly) break; } else Sim.stepHuman(h, fin, pdt / nSub, W); }
        } else if (H.fly) stepFlight(pdt);
        else Sim.stepHuman(h, H.slam || H.charging ? {} : footInput(pdt), pdt, W);
        if (H.jumping && h.vy <= 0) { H.jumping = false; if (!h.grounded && !h.swim) { H.fly = true; h.fly = true; h.vy = 0; h.vx *= 0.3; h.vz *= 0.3; } }
        if (H.slam && (h.grounded || h.swim)) slamImpact();
        if (h.chute) { if (h.grounded || h.swim) { h.chute = false; sfx('thump', 6); } else if (h.vy < -5.5) { h.vy += Sim.GRAVITY * pdt; h.vy = Math.min(-5.5, h.vy + (-5.5 - h.vy) * Math.min(1, pdt * 4)); } }
        else if (wasAir && (h.grounded || h.swim) && player.hero.on && !wasSlam && !wasFly && vyIn < -LAND_MIN) heroLand(-vyIn, h.swim);
        else if (wasAir && h.grounded && !h.swim && vyIn < -16 && !W.isWater(h.x, h.z) && !player.hero.on) {
          const dmg = (-vyIn - 16) * 5.5;
          damagePlayer(dmg); sfx('thump', 30);
          if (dmg > 25 && h.state !== 'down') { Sim.knockDown(h, h.vx * 0.3, h.vz * 0.3, 2); h.down = 1.6; }
        }
        if (player.aiming) h.h = cam.yaw;
        if (h.splash) { h.splash = false; sfx('splash'); for (let k = 0; k < 10; k++) fx.push({ x: h.x, y: -0.4, z: h.z, vx: (R() - 0.5) * 4, vy: 2 + R() * 3, vz: (R() - 0.5) * 4, life: 0.6, max: 0.6, col: [0.8, 0.9, 1], size: 0.3, grav: 1 }); }
        if (h.swim && Math.hypot(h.vx, h.vz) > 1 && R() < dt * 6) fx.push({ x: h.x + (R() - 0.5), y: -0.5, z: h.z + (R() - 0.5), vx: 0, vy: 0.8, vz: 0, life: 0.4, max: 0.4, col: [0.85, 0.93, 1], size: 0.25, grav: 1 });
      }
    }

    stepSpin(dt, pdt);
    const nearV = vehicles.filter((v) => !v.held && Math.abs(v.x - px) < 360 && Math.abs(v.z - pz) < 360);
    for (const v of vehicles) {
      if (v === player.vehicle || v.held) continue;
      const far = Math.abs(v.x - px) > 360 || Math.abs(v.z - pz) > 360;
      if (far && !(v.spec.air && !v.grounded) && !(v.driver === 'army' && !v.dead)) continue;
      let input = {};
      if (v.spec.air && !v.grounded && !v.driver) input = { pitch: -0.5, steer: 0.3 };
      else if (!v.dead && v.driver === 'npc' && v.ai) {
        const obs = [];
        for (const o of nearV) if (o !== v && Math.abs(o.x - v.x) < 22 && Math.abs(o.z - v.z) < 22) obs.push(o);
        for (const o of peds) if (o.state !== 'down' && Math.abs(o.x - v.x) < 22 && Math.abs(o.z - v.z) < 22) obs.push(o);
        if (!player.vehicle && player.human.state !== 'down') obs.push(player.human);
        input = Sim.trafficInput(v, W, obs, R, dt);
        if (v.ai.blocked > 3 && !v.honked && player.vehicle && dist2(player.vehicle, v) < 14) { v.honked = true; sfx('horn', 0.5); }
        if (v.ai.blocked < 0.1) v.honked = false;
      } else if (!v.dead && v.driver === 'army' && v.ai) {
        input = tankAI(v, dt);
      } else if (!v.dead && v.driver === 'cop' && v.ai) {
        if (player.wanted > 0) {
          if (v.ai.kind !== 'police') v.ai = { kind: 'police' };
          v.siren = true;
          const t = ppos();
          const stopAt = player.wanted >= 2 ? 15 + ((v.copIdx == null ? (v.copIdx = copSlot++) : v.copIdx) % 3) * 4 : 10;
          input = Sim.policeInput(v, W, { x: t.x, z: t.z, vx: t.vx, vz: t.vz, onFoot: !player.vehicle || (player.wanted === 1 && Math.hypot(t.vx || 0, t.vz || 0) < 2), stopAt }, dt);
          input.topSpeed = player.wanted >= 3 ? 1.05 : 0.95;
        } else {
          if (v.ai.kind !== 'traffic') toTraffic(v);
          v.siren = false;
          if (v.ai) input = Sim.trafficInput(v, W, nearV.filter((o) => o !== v && dist2(o, v) < 22), R, dt);
        }
      }
      Sim.stepVehicle(v, input, dt, W);
      if (v.crashed && !v.dead) { v.health = -999; explode(v); }
    }

    Sim.collideVehicles(nearV, (a, b, rel) => {
      const mine = a === player.vehicle ? b : b === player.vehicle ? a : null;
      if (mine) {
        mine.lastHitByPlayer = simTime;
        if (rel > 5) sfx('crash', rel);
        if (mine.driver === 'cop' && rel > 4) crime(1, 'HIT A POLICE CAR');
        if (mine.ai && mine.driver === 'npc' && rel > 6) mine.ai.cruise = Math.min(20, mine.ai.cruise + 4);
      }
    });

    for (const v of nearV) {
      if (v === player.vehicle && v.impact > 6) sfx('crash', v.impact);
      if ((v.dead || v.sinking > 0) && v.role === 'traffic') v.role = 'wreck';
      if (!v.dead && v.health <= 0) {
        if (!v.burning) v.burning = 0.001;
        v.burning += dt;
        if (v.driver === 'npc' || v.driver === 'cop') {
          const lx = Math.cos(v.h), lz = -Math.sin(v.h);
          const ped = Sim.makeHuman(v.x + lx * 2, v.z + lz * 2, v.h, v.driver === 'cop' ? COP_LOOK : randomLook());
          ped.role = v.driver === 'cop' ? 'officer' : 'ped';
          ped.ai = { speed: 1.4, panic: 8 };
          const ne = W.nearestEdge(ped.x, ped.z);
          if (ne) { ped.ai.from = ne.edge.a; ped.ai.to = ne.edge.b; }
          peds.push(ped);
          v.driver = null; v.ai = null; v.siren = false;
        }
        if (v.burning > 4.5) explode(v);
      }
      if (v.sinking > 0 && !v.splashed) { v.splashed = true; sfx('splash'); for (let k = 0; k < 18; k++) fx.push({ x: v.x, y: 0, z: v.z, vx: (R() - 0.5) * 6, vy: 3 + R() * 4, vz: (R() - 0.5) * 6, life: 0.8, max: 0.8, col: [0.8, 0.9, 1], size: 0.4, grav: 1 }); }
      if (v === player.vehicle && v.sinking > 2.4) { if (player.cheats.health) exitVehicle(); else { player.hp = 0; wasted('WASTED'); } }
      if (v.sinking > 0 && v.driver && v.driver !== 'player') { v.driver = null; v.ai = null; }
      if (v === player.vehicle && v.landed) {
        v.landed = false;
        if (v.lastAir > 0.9 && v.launchRamp >= 0) {
          if (!stuntSet.has(v.launchRamp)) { stuntSet.add(v.launchRamp); save.stunts = [...stuntSet]; money += 500; say(`UNIQUE STUNT ${stuntSet.size}/${W.ramps.length}! +$500`, '#ff6bd6', 3, 2, 0.42); sfx('pass'); }
          else { money += 50; say(`STUNT! ${v.lastAir.toFixed(1)}S AIR +$50`, '#ff6bd6', 2, 1, 0.42); }
        }
      }
    }

    const humans = [...(player.vehicle ? peds : [...peds, player.human]), ...remoteHumans()];
    for (const v of nearV) {
      if (v.dead && Math.hypot(v.vx, v.vz) < 1) continue;
      const speed = dt > 0 || v === player.vehicle ? Math.hypot(v.vx, v.vz, v.grounded ? 0 : Math.min(0, v.vy || 0)) : 0;
      const cs = Sim.circles(v);
      for (const p of humans) {
        if (p.held || Math.abs(p.x - v.x) > 5 || Math.abs(p.z - v.z) > 5 || p.y > v.y + v.spec.hgt + 0.2 || p.y + 1.8 < v.y) continue;
        for (const c of cs) {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), r = c.r + 0.35;
          if (d >= r) continue;
          const nx = dx / (d || 1), nz = dz / (d || 1);
          if (p.remote) {
            if (v === player.vehicle && speed > 4.5 && p.state !== 'down' && !(p.hitCd > simTime)) { p.hitCd = simTime + 1; netHit(p.remote, 'human', speed * 3.2, v.vx * 0.7 + nx * 3, v.vz * 0.7 + nz * 3, speed, 'car'); sfx('thump', speed); }
            break;
          }
          if (p === player.human && player.waybig) break;
          if (p === player.human && player.hero.on && v.rammedAt && simTime - v.rammedAt < 1.5) { p.x += nx * (r - d); p.z += nz * (r - d); break; }
          if (speed > 4.5 && p.state !== 'down') {
            Sim.knockDown(p, v.vx * 0.7 + nx * 3, v.vz * 0.7 + nz * 3, speed);
            p.impV = v; p.impVT = simTime + 0.7;
            sfx('thump', speed);
            if (p === player.human) { damagePlayer(speed * 2.2); p.down = 1.4; }
            else {
              p.hp -= speed * 3.2;
              if (p.hp <= 0) killPed(p);
              if (v === player.vehicle) crime(p.role === 'officer' ? Math.max(2, player.wanted) : 1, p.role === 'officer' ? 'HIT AN OFFICER' : 'HIT A PEDESTRIAN');
              if (speed > 20) {
                const n = speed > 32 ? 2 : 1;
                for (let k = 0; k < n; k++) if (R() < 0.55) { const opts = [...LIMBS, ...(speed > 32 ? ['head'] : [])].filter((q) => hasLimb(p, q)); if (opts.length) severLimb(p, pick(opts), v.vx, v.vz, 'car'); }
              }
              if (v === player.vehicle && !p.dead) provoke(p);
            }
            if (p.ai) p.ai.panic = 6;
          } else {
            if (p.state === 'down' && p !== player.human && Math.hypot(p.vx - v.vx, p.vz - v.vz, p.vy) >= 6 && p.y + 1.6 >= v.y && p.y <= v.y + v.spec.hgt + 0.1) bodyHitsVehicle(p, v, { nx, nz, pen: r - d });
            else { p.x += nx * (r - d); p.z += nz * (r - d); }
          }
          break;
        }
      }
    }

    for (const p of peds) {
      if (Math.abs(p.x - px) > 260 || Math.abs(p.z - pz) > 260) continue;
      if (p.held) continue;
      stepBleeding(p, dt);
      if (p.atkAnim) { p.atkAnim.t -= dt; if (p.atkAnim.t <= 0) p.atkAnim = null; }
      p.crouchK = (p.crouchK || 0) + ((p.crouch && p.state !== 'down' ? 1 : 0) - (p.crouchK || 0)) * Math.min(1, dt * 8);
      if (p.state === 'down') {
        p.crouch = 0; p.npcAtk = null; p.guardT = 0;
        if (p.cuffing) p.cuffing = false;
        if (p.legless && !p.dead && p.fallT > 1.2) {
          const T = ppos(), ax = p.x - T.x, az = p.z - T.z, al = Math.hypot(ax, az) || 1;
          const want = Math.atan2(-ax / al, -az / al);
          p.spin = 0; p.spinRate = 0;
          p.h += wrapAngle(want - p.h) * Math.min(1, dt * 1.5);
          const cs = 0.55 * (0.6 + 0.4 * Math.max(0, Math.sin(simTime * 4 + p.x)));
          p.vx = -Math.sin(p.h) * cs; p.vz = -Math.cos(p.h) * cs; p.crawl = true;
        }
        Sim.stepHuman(p, {}, dt, W);
        if (p.dead) { if (p.down < 1e8) p.down = 1e9; p.crawl = false; }
        else if (p.legless) p.down = 1e6;
        else if (p.down <= 0 && p.hostile) { p.state = 'walk'; p.atkCd = 0.6; }
        else if (p.down <= 0 && p.role !== 'officer' && R() < 0.3) { p.state = 'walk'; p.ai.panic = 6; }
        else if (p.down <= 0) { p.state = 'walk'; }
        continue;
      }
      if (p.legless && !p.dead) { Sim.knockDown(p, 0, 0, 1); p.down = 1e6; continue; }
      let input;
      p.faceH = null;
      if (p.stagger > 0) { p.stagger -= dt; input = { vx: p.vx * 0.4, vz: p.vz * 0.4 }; }
      else if (p.role === 'officer') input = officerInput(p, dt);
      else if (p.hostile && !p.dead && (input = fighterInput(p, dt))) { /* fighting */ }
      else if (p.ai && p.ai.from != null) {
        if (player.wanted >= 3 && dist2(p, ppos()) < 30) p.ai.panic = Math.max(p.ai.panic, 1);
        const pv = player.vehicle;
        if (pv && Math.hypot(pv.vx, pv.vz) > 8) {
          const rx = p.x - pv.x, rz = p.z - pv.z;
          const fx = Math.sin(pv.h), fz = Math.cos(pv.h);
          const ahead = rx * fx + rz * fz, side = rx * fz - rz * fx;
          if (ahead > 0 && ahead < 14 && Math.abs(side) < 3) {
            p.ai.panic = 3;
            const s = side >= 0 ? 1 : -1;
            p.ai.dodgeX = fz * s * 5; p.ai.dodgeZ = -fx * s * 5;
          }
        }
        input = Sim.pedWalk(p, W, dt, R);
        if (p.ai.dodgeX) { p.ai.dodgeX *= Math.exp(-4 * dt); p.ai.dodgeZ *= Math.exp(-4 * dt); if (Math.abs(p.ai.dodgeX) + Math.abs(p.ai.dodgeZ) < 0.1) p.ai.dodgeX = p.ai.dodgeZ = 0; }
      } else input = { vx: 0, vz: 0 };
      if (p.role === 'officer' && player.wanted >= 2 && (input.vx || input.vz)) {
        for (const o of peds) {
          if (o === p || o.role !== 'officer' || o.state === 'down') continue;
          const ox = p.x - o.x, oz = p.z - o.z, od = Math.hypot(ox, oz);
          if (od < 1.8 && od > 1e-3) { input.vx += (ox / od) * (1.8 - od) * 3; input.vz += (oz / od) * (1.8 - od) * 3; }
        }
      }
      const h0 = p.h;
      Sim.stepHuman(p, input, dt, W);
      if (p.faceH != null) { p.h = h0; turnTo(p, p.faceH, 10, dt); }
      if (p.role === 'officer' || p.temper === 'gun') trackAim(p, dt);
      if (p.firing > 0) p.firing -= dt;
      if (p.npcAtk) stepNpcAttack(p, dt);
      if (p.role === 'officer') officerShoot(p, dt);
      if (!player.vehicle && player.human.state !== 'down') {
        const h = player.human, dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.7 && d > 1e-3 && !p.cuffing) { h.x += (dx / d) * (0.7 - d) * 0.5; h.z += (dz / d) * (0.7 - d) * 0.5; p.x -= (dx / d) * (0.7 - d) * 0.5; p.z -= (dz / d) * (0.7 - d) * 0.5; }
      }
    }
    if (!player.vehicle) player.bust = 0;

    if (player.vehicle && player.wanted > 0 && !seq) {
      const pv = player.vehicle;
      const copClose = vehicles.some((v) => v.driver === 'cop' && !v.dead && dist2(v, pv) < 7.5);
      if (copClose && Math.hypot(pv.vx, pv.vz) < 1.5 && !player.cheats.nobust) { player.bust += dt; if (player.bust > 2.6) wasted('BUSTED'); }
      else player.bust = Math.max(0, player.bust - dt);
    }

    if (player.hp <= 0 && !seq) wasted('WASTED');
    if (simTime - player.hurtAt > 8 && player.hp < 100) player.hp = Math.min(100, player.hp + dt * 2);

    if (player.wanted > 0) {
      if (!stepWorld.losT || simTime > stepWorld.losT) {
        stepWorld.losT = simTime + 0.3;
        const p = ppos();
        player.seen = false;
        for (const v of vehicles) {
          if (v.driver !== 'cop' || v.dead) continue;
          const d = dist2(v, p);
          if (d < 95 && W.lineOfSight(v.x, v.z, p.x, p.z)) { player.seen = true; break; }
        }
        if (!player.seen) for (const o of peds) if (o.role === 'officer' && o.state !== 'down' && dist2(o, p) < 60 && W.lineOfSight(o.x, o.z, p.x, p.z)) { player.seen = true; break; }
      }
      if (player.seen) player.evade = 0;
      else {
        player.evade += dt;
        if (player.evade > 7 + player.wanted * 3) { player.wanted = 0; player.evade = 0; player.bust = 0; say('YOU LOST THE COPS', '#7dff5c', 2.5, 1, 0.62); }
      }
      const pvx = player.vehicle, pullOver = pvx && player.wanted === 1 && !pvx.spec.air && Math.hypot(pvx.vx, pvx.vz) < 2;
      if (!pvx || pullOver) {
        const reach = player.wanted >= 2 ? 42 : pullOver ? 22 : 26;
        for (const v of vehicles) {
          if (v.driver !== 'cop' || v.dead || v.officerOut) continue;
          if (dist2(v, ppos()) < reach && Math.hypot(v.vx, v.vz) < 3) {
            v.officerOut = true;
            const lx = Math.cos(v.h), lz = -Math.sin(v.h);
            const crew = player.wanted >= 3 ? 2 : 1;
            for (let k = 0; k < crew; k++) {
              const sd = k ? -1 : 1;
              const o = Sim.makeHuman(v.x + lx * 1.6 * sd, v.z + lz * 1.6 * sd, v.h, COP_LOOK);
              o.role = 'officer';
              o.ai = { speed: 5.7 };
              peds.push(o);
            }
          }
        }
      }
    }

    stepGrab(pdt);
    stepCarry(pdt);
    stepHeroRam();
    stepThrownVehicles();
    if (!seq) restrictedArea(dt);
    if (!seq) updateMission(dt);
    if (!seq) for (const pk of P.packages) {
      if (pkgSet.has(pk.id)) continue;
      const pos2 = ppos();
      if (Math.abs(pk.x - pos2.x) < 3.5 && Math.abs(pk.z - pos2.z) < 3.5 && Math.abs(pos2.y - 0) < 3) {
        pkgSet.add(pk.id); save.packages = [...pkgSet];
        money += 250;
        say(`HIDDEN PACKAGE ${pkgSet.size}/${P.packages.length} +$250`, '#7dff5c', 3, 1, 0.62);
        sfx('cash');
      }
    }
    if (!player.vehicle && !seq) for (const wp of P.weapons) {
      if (wp.next > simTime) continue;
      const h = player.human;
      if (Math.abs(wp.x - h.x) < 1.8 && Math.abs(wp.z - h.z) < 1.8 && Math.abs(h.y - (wp.y || 0)) < 1.5) {
        wp.next = simTime + 60;
        giveWeapon(wp.kind, WBY[wp.kind].melee ? 0 : WBY[wp.kind].clip * 3, true);
        say(`PICKED UP ${WBY[wp.kind].name}`, '#ffd23f', 2, 1, 0.62);
        sfx('cash');
      }
    }
    if (player.vehicle && !seq) {
      const v = player.vehicle;
      for (const sh of P.paint) {
        const dd = Math.hypot(sh.x - v.x, sh.z - v.z);
        if (dd > 12) sh.armed = true;
        if (dd < 7 && Math.hypot(v.vx, v.vz) < 4) {
          if (sh.armed === false) continue;
          sh.armed = false;
          const cost = player.wanted > 0 ? 200 : 100;
          if (money < cost) { say(`PAINT JOB COSTS $${cost}`, '#ff5a5a', 2.5, 1, 0.62); continue; }
          money -= cost;
          const had = player.wanted > 0;
          player.wanted = 0; player.evade = 0; player.bust = 0;
          v.color = pick(CAR_COLORS.filter((c) => c !== v.color));
          v.health = v.spec.hp; v.burning = 0;
          for (const c of vehicles) if (c.driver === 'cop') c.siren = false;
          say(had ? `FRESH PAINT, STARS CLEARED -$${cost}` : `FRESH PAINT + REPAIR -$${cost}`, '#ff6bd6', 3, 1, 0.62);
          sfx('cash');
        }
      }
    }

    if (seq) { seq.t -= dt; if (seq.t <= 0) respawn(); }

    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      if (f.life <= 0) { fx.splice(i, 1); continue; }
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      f.vy -= (f.grav ? 14 : -0.5) * dt;
      const fg = f.grav ? W.groundAt(f.x, f.z) : 0;
      if (f.y < fg) { f.y = fg; f.vy *= -0.3; f.vx *= 0.7; f.vz *= 0.7; }
    }
    for (const v of nearV) {
      const ratio = v.health / v.spec.hp;
      if (v.dead || (ratio < 0.35 && R() < dt * (ratio < 0.15 ? 30 : 10))) {
        if (!v.dead || R() < dt * 4) fx.push({ x: v.x + (R() - 0.5), y: v.y + 1.2, z: v.z + (R() - 0.5), vx: (R() - 0.5), vy: 1.5 + R(), vz: (R() - 0.5), life: 1.4, max: 1.4, col: [0.3, 0.3, 0.32], size: 0.6, grav: 0 });
      }
      if (v.burning > 0 && !v.dead && R() < dt * 30) fx.push({ x: v.x + (R() - 0.5) * 1.5, y: v.y + 1, z: v.z + (R() - 0.5) * 1.5, vx: 0, vy: 2 + R() * 2, vz: 0, life: 0.6, max: 0.6, col: [1, 0.5 + R() * 0.4, 0.1, 1], size: 0.5, grav: 0 });
    }
    const pv2 = player.vehicle;
    if (pv2 && pv2.spec.air && !pv2.dead && !pv2.grounded && (pv2.spd || 0) > 55 && R() < dt * 40) fx.push({ x: pv2.x - Math.sin(pv2.h) * pv2.spec.len * 0.5, y: pv2.y + 1.8, z: pv2.z - Math.cos(pv2.h) * pv2.spec.len * 0.5, vx: 0, vy: 0, vz: 0, life: 0.6, max: 0.6, col: [0.88, 0.88, 0.9], size: 0.45, grav: 0 });
    if (fx.length > 320) fx.splice(0, fx.length - 320);
  }

  function manage() {
    const pos = ppos();
    const px = pos.x, pz = pos.z;
    vehicles = vehicles.filter((v) => {
      if (v === player.vehicle || v === player.lastCar || v.held || (v.cheat && !v.dead)) return true;
      if (v.home) return !(v.dead || v.sinking > 0) || Math.hypot(v.x - px, v.z - pz) < 250;
      const d = Math.hypot(v.x - px, v.z - pz);
      if (v.role === 'traffic') return d < 330 && !(v.ai && v.ai.blocked > 25 && d > 80);
      if (v.driver === 'cop') return player.wanted > 0 ? d < 420 : d < 260;
      if (v.driver === 'army') return player.wanted >= 4 ? d < 520 : d < 260;
      return d < (v.dead ? 200 : 300);
    });
    peds = peds.filter((p) => {
      const d = Math.hypot(p.x - px, p.z - pz);
      if (p.role === 'officer') return d < (player.wanted > 0 ? 160 : 90);
      if (p.held) return true;
      if (p.dead && simTime - p.deadAt > 25) return false;
      return d < (p.state === 'down' ? 120 : 200);
    });
    const nT = spawnOn ? vehicles.filter((v) => v.role === 'traffic').length : N_TRAFFIC;
    for (let k = nT; k < N_TRAFFIC && k < nT + 3; k++) spawnTraffic(px, pz, vehicles.length < 6 ? 50 : 130, 270);
    const nP = spawnOn ? vehicles.filter((v) => v.role === 'parked').length : N_PARKED;
    for (let k = nP; k < N_PARKED && k < nP + 2; k++) spawnParked(px, pz);
    const nPed = spawnOn ? peds.filter((p) => p.role === 'ped').length : N_PEDS;
    for (let k = nPed; k < N_PEDS && k < nPed + 4; k++) spawnPed(px, pz, peds.length < 10 ? 25 : 70, 160);
    const cops = vehicles.filter((v) => v.driver === 'cop' && !v.dead).length;
    if (spawnOn && cops < COPS_FOR[player.wanted]) spawnCop(px, pz);
    const tanks = vehicles.filter((v) => v.driver === 'army' && !v.dead).length;
    if (spawnOn && player.wanted >= 5 && tanks < 3) spawnTank(px, pz);
    manageParkedTank(px, pz);
    manageAircraft(px, pz);
    if (mission && mission.type === 'courier' || waypoint) {
      const tgt = mission && mission.type === 'courier' ? mission.dest : mission && mission.type === 'race' ? mission.cps[mission.idx] : waypoint;
      if (tgt) {
        const a = W.nearestNode(px, pz), b = W.nearestNode(tgt.x, tgt.z);
        const path = a && b ? W.path(a.id, b.id) : null;
        gps = path ? [{ x: px, z: pz }, ...path.map((id) => W.nodes[id]), tgt] : null;
      }
    } else if (mission && mission.type === 'race') {
      const tgt = mission.cps[mission.idx];
      gps = [{ x: px, z: pz }, tgt];
    } else gps = null;
    const zone = W.nameAt(px, pz);
    if (zone && zone !== lastZone) { lastZone = zone; zoneShow = { text: zone, until: uiTime + 3 }; }
    save.money = money;
    save.weapons = Object.fromEntries(Object.entries(player.weapons).filter(([id]) => id !== 'fists'));
    writeSave();
  }

  let LW = 440, LH = 248, scale = 3;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    scale = Math.max(2, Math.round(Math.max(w, h) / TARGET_LOW_W));
    LW = Math.ceil(w / scale); LH = Math.ceil(h / scale);
    hud.width = LW; hud.height = LH; hud.style.width = `${LW * scale}px`; hud.style.height = `${LH * scale}px`;
    if (!RES_W[resMode]) { GW = LW; GH = LH; glc.style.width = hud.style.width; glc.style.height = hud.style.height; }
    else {
      const dpr = window.devicePixelRatio || 1, dw = w * dpr, dh = h * dpr;
      const sd = Math.max(1, Math.round(Math.max(dw, dh) / RES_W[resMode]));
      GW = Math.ceil(dw / sd); GH = Math.ceil(dh / sd);
      glc.style.width = `${(GW * sd) / dpr}px`; glc.style.height = `${(GH * sd) / dpr}px`;
    }
    glc.width = GW; glc.height = GH;
    hctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  function envNow() {
    const t = clock;
    const sa = ((t - 6) / 12) * Math.PI;
    const sy = Math.sin(sa);
    const day = clamp(sy * 2.2 + 0.25, 0, 1);
    const dusk = clamp(1 - Math.abs(sy) * 3.2, 0, 1) * (t > 4 && t < 20 ? 1 : 0);
    const DAY = [0.55, 0.78, 0.96], NIGHT = [0.04, 0.05, 0.13], DUSK = [0.98, 0.55, 0.38];
    let sky = DAY.map((c, k) => lerp(NIGHT[k], c, day));
    sky = sky.map((c, k) => lerp(c, DUSK[k], dusk * 0.55));
    const lx = Math.cos(sa) * 0.7, ly = Math.max(0.25, sy), lz = 0.4;
    const ll = Math.hypot(lx, ly, lz);
    const pv = player.vehicle, agl = pv && pv.spec.air ? clamp(pv.y - W.groundAt(pv.x, pv.z), 0, 600) : clamp(player.human.y, 0, 300) * 0.5;
    return { sky, fog: [lerp(130, 220, day) + agl * 1.2, lerp(480, 720, day) + agl * 1.8], boost: agl * 1.8, light: [lx / ll, ly / ll, lz / ll], sun: 0.08 + day * 0.68, amb: 0.27 + day * 0.35, night: 1 - day };
  }

  function updateCamera(dt) {
    const v = player.vehicle;
    const tr = v || player.human, t = { ...ip(tr), vx: tr.vx, vz: tr.vz, vf: tr.vf, chute: !v && tr.chute };
    const air = v && v.spec.air;
    const wbOn = !v && player.waybig;
    const headY = wbOn ? t.y + (player.aiming || player.wbFire ? 31 : 27) : (v ? t.y + (air ? v.spec.hgt * 0.55 : 1.2) : t.y + 1.6);
    if (!cam.init) { cam.yaw = t.h; cam.init = true; }
    const dragging = simTime - cam.dragAt < 1.5;
    if (v) {
      if (!dragging) cam.yaw += wrapAngle(t.h - cam.yaw) * Math.min(1, dt * (v.vf < -2 ? 0.5 : 4));
      const want = air ? (cam.far ? 30 : 17) + v.spec.len * 0.7 + clamp(v.spd || 0, 0, 120) * 0.04 : (cam.far ? 13 : 8) + v.spec.len * 0.4 + clamp(Math.abs(v.vf), 0, 50) * 0.04;
      cam.dist = lerp(cam.dist, want, Math.min(1, dt * 3));
      if (air && !dragging) cam.yaw += wrapAngle(t.h - cam.yaw) * Math.min(1, dt * 3);
    } else {
      const moving = Math.hypot(t.vx, t.vz) > 0.5;
      if (moving && !dragging && !(keys.KeyS || keys.ArrowDown)) cam.yaw += wrapAngle(t.h - cam.yaw) * Math.min(1, dt * 1.6);
      cam.dist = lerp(cam.dist, wbOn ? (player.aiming || player.wbFire ? 30 : cam.far ? 115 : 80) : scoped() ? 0.2 : player.aiming ? 3.2 : t.chute ? (cam.far ? 18 : 13) : player.hero.fly ? (player.hero.fast ? 11 : 8) : cam.far ? 9 : 5.5, Math.min(1, dt * (player.aiming ? 10 : 3)));
    }
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    let ex = t.x - fx * cam.dist * cp, ez = t.z - fz * cam.dist * cp, ey = headY + cam.dist * sp - (air ? Math.sin(v.fp || 0) * cam.dist * 0.5 : 0);
    const steps = 14;
    for (let k = 1; k <= steps; k++) {
      const q = k / steps;
      const x = lerp(t.x, ex, q), z = lerp(t.z, ez, q), y = lerp(headY, ey, q);
      if (W.blocked(x, z, 0.35, y)) { const q2 = Math.max(0.15, (k - 1.5) / steps); ex = lerp(t.x, ex, q2); ez = lerp(t.z, ez, q2); ey = lerp(headY, ey, q2); break; }
    }
    if (wbOn) {
      const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw), side = player.aiming || player.wbFire ? 11 : 13;
      ex += rx * side; ez += rz * side; if (player.aiming || player.wbFire) ey = Math.max(ey, headY + 4);
    } else if (player.aiming && !v) {
      const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
      if (!W.blocked(ex + rx * 0.9, ez + rz * 0.9, 0.3, ey)) { ex += rx * 0.9; ez += rz * 0.9; }
      ey = headY + 0.35;
      if (scoped()) { const fwd = W.blocked(t.x + fx * 0.15, t.z + fz * 0.15, 0.12, headY) ? 0 : 0.15; ex = t.x + fx * fwd; ez = t.z + fz * fwd; ey = headY + 0.02; }
    }
    if (cam.shake > 0) { const s2 = cam.shake * cam.shake; ex += (R() - 0.5) * s2 * 1.4; ey += (R() - 0.5) * s2 * 1.4; ez += (R() - 0.5) * s2 * 1.4; cam.shake = Math.max(0, cam.shake - dt * 1.6); }
    cam.x = ex; cam.y = Math.max(ey, W.groundAt(ex, ez) + 0.5, W.isWater(ex, ez) ? -0.2 : -9); cam.z = ez;
    if (player.aiming && !v) {
      const ap = (cam.pitch - 0.32) * 1.2;
      cam.look = [cam.x + fx * Math.cos(ap) * 30, cam.y - Math.sin(ap) * 30, cam.z + fz * Math.cos(ap) * 30];
    } else if (wbOn) {
      const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
      cam.look = [t.x + rx * 13 + fx * 2, headY, t.z + rz * 13 + fz * 2];
    } else cam.look = [t.x + fx * 2, headY, t.z + fz * 2];
  }

  const easeK = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const strikeK = (q, peak = 0.38) => (q < peak ? easeK(q / peak) : 1 - easeK((q - peak) / (1 - peak)));
  const POSE_KINDS = new Set([...Object.keys(MOVES), 'stomp', 'smashDown', 'stabDown', 'stagger']);
  function guardPose(P) { P.rArm = -1.15; P.rElb = -1.95; P.lArm = -1.25; P.lElb = -1.95; P.rRoll = 0.12; P.lRoll = -0.12; }
  function meleePose(P, kind, q) {
    const e = strikeK(q), back = 1 - easeK((q - 0.75) / 0.25);
    switch (kind) {
      case 'jab': guardPose(P); P.lArm = -1.25 - 0.35 * e; P.lElb = -1.95 * (1 - e); P.lRoll = -0.12 * (1 - e); P.yaw = 0.2 * e; P.pitch = 0.05 * e; break;
      case 'cross': guardPose(P); P.rArm = -1.15 - 0.45 * e; P.rElb = -1.95 * (1 - e); P.rRoll = 0.12 * (1 - e); P.yaw = -0.42 * e; P.pitch = 0.08 * e; P.rLeg = 0.2 * e; P.lLeg = -0.25 * e; break;
      case 'hook': guardPose(P); P.rArm = -1.35; P.rElb = -1.55; P.rRoll = 0.15 + 1.0 * Math.max(e, q < 0.38 ? 0 : back * 0.6); P.yaw = (0.4 - 1.05 * easeK(q / 0.45)) * back; P.pitch = 0.06 * e; break;
      case 'upper': {
        guardPose(P);
        const c = easeK(q / 0.3), r = easeK((q - 0.3) / 0.22);
        P.y = (-0.17 * c + 0.22 * r) * back; P.rLeg = P.lLeg = -0.4 * c * (1 - r); P.rKnee = P.lKnee = 0.7 * c * (1 - r);
        P.rArm = (0.25 * c - 3.0 * r) * back - 1.15 * (1 - back); P.rElb = -1.55 + 0.8 * r; P.rRoll = 0.1; P.pitch = -0.14 * r * back; P.yaw = -0.3 * r * back;
        break;
      }
      case 'flykick': {
        const k = easeK(q / 0.2) * back;
        P.rLeg = P.lLeg = -1.5 * k; P.rKnee = P.lKnee = 0.12; P.rArm = P.lArm = 0.75 * k; P.rElb = P.lElb = -0.3; P.pitch = -0.45 * k; P.rRoll = 0.4 * k; P.lRoll = -0.4 * k;
        break;
      }
      case 'jumpkick': P.rLeg = -1.75 * e; P.rKnee = 1.4 * (1 - e) + 0.05; P.lLeg = 0.35; P.lKnee = 1.5; P.rArm = P.lArm = -0.5; P.rElb = P.lElb = -0.5; P.rRoll = 0.9; P.lRoll = -0.9; P.pitch = -0.2 * e; break;
      case 'spinkick': P.yaw = -Math.PI * 2 * easeK(q / 0.85); P.rLeg = -0.25 * e; P.rLegRoll = 1.45 * e; P.rKnee = 0.1; P.lKnee = 0.35; P.lLeg = 0.1; P.rArm = P.lArm = -0.3; P.rRoll = 1.1; P.lRoll = -1.1; P.rElb = P.lElb = -0.3; P.pitch = -0.15 * e; break;
      case 'shove': P.rArm = P.lArm = -1.45; P.rElb = P.lElb = -1.7 * (1 - e); P.rRoll = -0.2; P.lRoll = 0.2; P.pitch = 0.16 * e; P.rLeg = -0.3 * e; break;
      case 'batR': case 'batRush': P.rArm = -1.45; P.lArm = -1.4; P.rElb = -0.35; P.lElb = -0.55; P.lRoll = 0.35; P.yaw = (1.1 - 2.2 * easeK(q / 0.55)) * back; P.pitch = kind === 'batRush' ? 0.15 : 0.05; break;
      case 'batL': P.rArm = -1.45; P.lArm = -1.4; P.rElb = -0.35; P.lElb = -0.55; P.lRoll = 0.35; P.yaw = (-1.1 + 2.1 * easeK(q / 0.55)) * back; break;
      case 'batSmash': case 'smashDown': {
        const up = easeK(q / 0.38), chop = easeK((q - 0.38) / 0.16);
        P.rArm = P.lArm = (-1.4 - 1.6 * up + 2.3 * chop) * back - 1.0 * (1 - back); P.rElb = -0.45; P.lElb = -0.6; P.lRoll = 0.3;
        P.pitch = (-0.12 * up + (kind === 'smashDown' ? 0.5 : 0.3) * chop) * back;
        if (kind === 'smashDown') { P.y = -0.12 * chop * back; P.rKnee = P.lKnee = 0.5 * chop * back; P.rLeg = P.lLeg = -0.25 * chop * back; }
        break;
      }
      case 'batSpin': case 'knifeSpin': P.yaw = -Math.PI * 2 * easeK(q / 0.85); P.rArm = -1.5; P.rElb = -0.2; P.rRoll = kind === 'knifeSpin' ? 1.2 : 0.3; P.lArm = kind === 'knifeSpin' ? -0.4 : -1.45; P.lRoll = kind === 'knifeSpin' ? -0.9 : 0.35; P.lElb = -0.5; break;
      case 'slashR': guardPose(P); P.rArm = -1.35; P.rElb = -0.25; P.rRoll = (0.95 - 1.5 * easeK(q / 0.5)) * back + 0.12 * (1 - back); P.yaw = (0.3 - 0.75 * easeK(q / 0.5)) * back; break;
      case 'slashL': guardPose(P); P.rArm = -1.25; P.rElb = -0.3; P.rRoll = (-0.55 + 1.5 * easeK(q / 0.5)) * back + 0.12 * (1 - back); P.yaw = (-0.45 + 0.75 * easeK(q / 0.5)) * back; break;
      case 'stab': case 'knifeRush': {
        guardPose(P);
        const pull = easeK(q / 0.32), th = easeK((q - 0.32) / 0.14);
        P.rArm = (-0.5 * pull * (1 - th) - 1.6 * th) * back - 1.15 * (1 - back); P.rElb = -1.9 * pull * (1 - th) - 0.05 * th; P.rRoll = 0;
        P.yaw = (0.25 * pull - 0.55 * th) * back; P.pitch = (kind === 'knifeRush' ? 0.22 : 0.12) * th * back;
        break;
      }
      case 'stabDown': {
        const c = easeK(q / 0.3), dn = easeK((q - 0.3) / 0.16);
        P.y = -0.38 * c * back; P.rLeg = -0.9 * c * back; P.lLeg = -0.45 * c * back; P.rKnee = 1.6 * c * back; P.lKnee = 1.3 * c * back;
        P.rArm = (-2.6 * c + 1.9 * dn) * back; P.rElb = -0.3; P.lArm = -0.6; P.lElb = -0.8; P.pitch = 0.4 * c * back;
        break;
      }
      case 'stomp': {
        const lift = q < 0.45 ? easeK(q / 0.45) : 1 - easeK((q - 0.45) / 0.14);
        P.rLeg = -0.95 * lift; P.rKnee = 1.6 * lift; P.lKnee = 0.15; P.pitch = 0.08; P.rArm = 0.3; P.lArm = 0.3; P.rRoll = 0.45; P.lRoll = -0.45; P.rElb = P.lElb = -0.4;
        break;
      }
      case 'stagger': {
        const s = Math.sin(clamp(q, 0, 1) * Math.PI);
        P.pitch = -0.35 * s; P.y = -0.05 * s; P.rArm = P.lArm = -0.55 * s; P.rRoll = 0.75 * s; P.lRoll = -0.75 * s; P.rElb = P.lElb = -0.6; P.rLeg = -0.3 * s; P.lLeg = 0.25 * s;
        break;
      }
    }
  }
  function actionPose(p, me, atk) {
    const P = { y: 0, yaw: 0, pitch: 0, crouch: 0 };
    let any = false;
    if (atk && POSE_KINDS.has(atk.kind)) { meleePose(P, atk.kind, clamp(1 - atk.t / atk.max, 0, 1)); any = true; }
    else if (me && player.arrest) { P.rArm = P.lArm = 0.55; P.rElb = P.lElb = -1.5; P.rRoll = -0.35; P.lRoll = 0.35; P.pitch = 0.12; any = true; }
    else if (me && player.stagger > 0) { meleePose(P, 'stagger', 1 - player.stagger / 0.3); any = true; }
    else if (me ? player.guard : p.guardT > 0) { guardPose(P); any = true; }
    else if (p.cuffing) { P.rArm = P.lArm = -0.95; P.rElb = P.lElb = -0.9; P.rRoll = -0.25; P.lRoll = 0.25; any = true; }
    const ck = p.crouchK || 0;
    if (ck > 0.02) { P.crouch = ck; P.y -= 0.42 * ck; any = true; }
    return any ? P : null;
  }
  function drawHuman(p, look, vp, weapon) {
    let base;
    const swim = p.swim && p.state !== 'down';
    const down = p.state === 'down';
    const q = ip(p);
    const flying = p.fly && !down && !swim;
    const fpitch = flying ? flyPitch(p) : 0;
    const hp2 = !flying && !down && !swim ? p.heroPose : null;
    const S = heroScale(p);
    const me = p === player.human;
    const atk = me ? player.attack : p.atkAnim;
    const AP = !down && !swim && !flying && !p.held && !hp2 ? actionPose(p, me, atk) : null;
    if (p.held) base = M4.mul(M4.trs(q.x, q.y + NECK_Y * S, q.z, q.h, p.swP || 0, p.swR || 0, S), M4.trs(0, -NECK_Y, 0));
    else if (flying) base = M4.trs(q.x, q.y, q.z, q.h, fpitch, flyRoll(p), S);
    else if (hp2 === 'land') base = M4.trs(q.x, q.y - 0.42 * S, q.z, q.h, 0, 0, S);
    else if (hp2 === 'charge') base = M4.trs(q.x, q.y - 0.3 * (p.poseK || 0) * S, q.z, q.h, 0, 0, S);
    else if (down) {
      const f0 = clamp((p.fallT == null ? 9 : p.fallT) / 0.55, 0, 1), f = f0 * f0 * (3 - 2 * f0);
      base = M4.trs(q.x, q.y + 0.3 * f * S, q.z, q.h, -Math.PI / 2 * f, (p.spin || 0) * f, S);
    }
    else if (swim) base = M4.trs(q.x, q.y - 0.25, q.z, q.h, 1.3, 0, S);
    else if (AP) base = M4.trs(q.x, q.y + AP.y * S, q.z, q.h + AP.yaw, AP.pitch, 0, S);
    else base = M4.trs(q.x, q.y, q.z, q.h, 0, 0, S);
    const sp = Math.hypot(p.vx, p.vz);
    const ph = p.anim * 3.2, amp = Math.min(0.8, sp * 0.22);
    const swing = down ? 0.3 : Math.sin(ph) * amp;
    const t1 = look.shirt, t2 = look.pants, t3 = look.skin;
    let rArm = swing, lArm = -swing, rLeg = -swing, lLeg = swing;
    let rElb = -0.18 - amp * 0.55, lElb = rElb;
    let rKnee = amp * 1.25 * Math.max(0, Math.sin(ph + 1.3)), lKnee = amp * 1.25 * Math.max(0, Math.sin(ph + Math.PI + 1.3));
    let lRoll = 0, rLegRoll = 0, rRollA = 0;
    const gun = weapon && !WBY[weapon].melee;
    if (swim) {
      const st = p.anim * 2.4;
      rArm = -1.6 + Math.sin(st) * 1.4; lArm = -1.6 + Math.sin(st + Math.PI) * 1.4;
      rLeg = Math.sin(st * 2) * 0.35; lLeg = -rLeg;
      rElb = lElb = -0.2; rKnee = 0.25 + Math.max(0, Math.sin(st * 2)) * 0.4; lKnee = 0.25 + Math.max(0, -Math.sin(st * 2)) * 0.4;
    } else if (down) {
      rElb = -0.5; lElb = -0.3; rKnee = 0.5; lKnee = 0.2;
      if (p.crawl && !p.dead) { const c = simTime * 4 + p.x; rArm = -2.7 + Math.sin(c) * 0.55; lArm = -2.7 - Math.sin(c) * 0.55; rElb = -0.4 - Math.max(0, Math.cos(c)) * 0.6; lElb = -0.4 - Math.max(0, -Math.cos(c)) * 0.6; }
    } else if (p.held) {
      const st = p.dead ? 0 : Math.sin(simTime * 13 + p.x);
      rArm = lArm = p.dead ? 0.1 : -2.75; rElb = lElb = p.dead ? -0.1 : -0.9;
      rLeg = p.dead ? 0.05 : 0.45 * st; lLeg = p.dead ? 0.1 : -0.45 * st; rKnee = p.dead ? 0.1 : 0.4 + 0.3 * st; lKnee = p.dead ? 0.15 : 0.4 - 0.3 * st;
    } else if (flying) {
      const k = Math.max(0, fpitch) / 1.35, back = fpitch < 0 ? -fpitch / 0.22 : 0;
      rArm = lArm = -0.45 - k * 2.45; rElb = lElb = -0.25 * (1 - k);
      rLeg = lLeg = 0.04 * k - 0.25 * back; rKnee = lKnee = 0.12 * (1 - k) + 0.04 + 0.2 * back;
    } else if (hp2 === 'charge') {
      const k = p.poseK || 0;
      rLeg = lLeg = -0.9 * k; rKnee = lKnee = 1.5 * k; rArm = lArm = 0.6 * k; rElb = lElb = -0.4 * k;
    } else if (hp2 === 'jump') {
      rArm = -2.95; lArm = -0.15; rElb = 0; lElb = -0.2; rLeg = lLeg = 0.05; rKnee = lKnee = 0.08;
    } else if (hp2 === 'slam') {
      rArm = lArm = -2.6; rElb = lElb = -0.3; rLeg = -0.35; lLeg = 0.1; rKnee = 0.7; lKnee = 0.3;
    } else if (hp2 === 'land') {
      rLeg = -1.45; rKnee = 1.5; lLeg = 0.55; lKnee = 1.9; rArm = -0.35; rElb = -0.1; lArm = 0.25; lElb = -0.9;
    } else {
      if (!p.grounded && !p.swim) {
        if (p.chute) { rArm = lArm = -2.8; rElb = lElb = -0.4; rLeg = -0.2; lLeg = 0.1; rKnee = lKnee = 0.3; }
        else { rArm = -0.9; lArm = -0.7; rElb = lElb = -0.5; rLeg = -0.5; lLeg = 0.2; rKnee = 0.9; lKnee = 0.5; }
      } else if (sp < 0.3) {
        const br = Math.sin(simTime * 2 + p.x) * 0.03;
        rArm = 0.05 + br; lArm = 0.05 - br; rElb = lElb = -0.12;
      }
      if (gun && (me ? player.aiming || (atk && atk.kind === 'shoot') || fireHeld : p.firing > 0 || (p.role === 'officer' && player.wanted >= 2) || p.soldier || (p.hostile && weapon === 'pistol'))) {
        rArm = -1.5; rElb = 0;
        if (LONG_GUNS.has(weapon)) { lArm = -1.3; lElb = -0.45; }
      } else if (gun) { rArm = -0.3; rElb = -0.55; }
      if (atk) {
        const q = 1 - atk.t / atk.max;
        if (atk.kind === 'punch') { const e = Math.sin(q * Math.PI); rArm = -1.55 * e; rElb = -1.4 * (1 - e); lArm = -0.7; lElb = -1.5; }
        else if (atk.kind === 'swing') { rArm = -2.6 + q * 3; rElb = -0.35; lArm = -1.2 + q; lElb = -0.6; }
        else if (atk.kind === 'kick') {
          rLeg = q < 0.3 ? 0.7 * (q / 0.3) : 0.7 - 1.85 * Math.sin(((q - 0.3) / 0.7) * Math.PI);
          rKnee = q < 0.3 ? 1.3 * (q / 0.3) : 1.3 * (1 - Math.sin(Math.min(1, (q - 0.3) / 0.45) * Math.PI / 2));
          lKnee = 0.15;
          if (!gun) { rArm = 0.45; lArm = -0.35; rElb = lElb = -0.6; }
        }
      }
      if (AP) {
        if (AP.rArm != null) rArm = AP.rArm; if (AP.lArm != null) lArm = AP.lArm;
        if (AP.rElb != null) rElb = AP.rElb; if (AP.lElb != null) lElb = AP.lElb;
        if (AP.rLeg != null) rLeg = AP.rLeg; if (AP.lLeg != null) lLeg = AP.lLeg;
        if (AP.rKnee != null) rKnee = AP.rKnee; if (AP.lKnee != null) lKnee = AP.lKnee;
        if (AP.rRoll != null) rRollA = AP.rRoll; if (AP.lRoll != null) lRoll = AP.lRoll;
        if (AP.rLegRoll != null) rLegRoll = AP.rLegRoll;
        if (AP.crouch > 0) { const k = AP.crouch; rLeg = lerp(rLeg, -1.45, k); rKnee = lerp(rKnee, 1.5, k); lLeg = lerp(lLeg, 0.2, k); lKnee = lerp(lKnee, 1.75, k); }
      }
    }
    const pNude = isNudeH(p), pFem = isFemH(p);
    const hs = me ? hdSet(player.nude) : p.netProxy ? hdSetFor(look, pFem, pNude) : null;
    const head = hs ? hs.head : (human.heads[look.style || 0] || human.heads[0])[look.hair || 0] || human.heads[0][0];
    rd.draw(hs ? hs.torso : pNude ? nudeMesh.torso : human.torso, base, t1, t2, t3);
    if (p.holes && !hs) drawHoles(base, p.holes);
    if (p.headless) rd.draw(p.rag && p.rag.head ? ragCap : cutCap, M4.mul(base, M4.trs(0, 1.62, 0)));
    else if (p.neckSnapped) { const k = p.snapT || 1; rd.draw(head, M4.mul(base, M4.mul(M4.trs(0, 1.62, 0, 0, 0.55 * k, 1.25 * k), M4.trs(0, -1.62, 0))), t1, t2, t3); }
    else if (p.burnT > 0) { const c = clamp(1 - p.burnT / 0.8, 0.12, 1); rd.draw(head, base, t1, t2, t3.map((v) => v * c)); }
    else rd.draw(head, base, t1, t2, t3);
    const lowLost = p.lostLow || {}, rag = p.rag || {};
    const limb = (ux, uy, a, upper, lowerMesh, offY, bend, roll = 0, uz = 0, sc = 1, part = null) => {
      const U = M4.mul(base, M4.trs(ux, uy, uz, 0, a, roll));
      rd.draw(upper, sc === 1 ? U : M4.mul(U, stretchY(sc)), t1, t2, t3);
      const Lm = M4.mul(U, M4.trs(0, offY * sc, 0, 0, bend));
      if (part && lowLost[part]) { rd.draw(rag[part] ? ragCap : stumpCap, M4.mul(U, M4.trs(0, offY * sc + 0.02, 0, 0, Math.PI))); return { U, Lm, cut: true }; }
      rd.draw(lowerMesh, sc === 1 ? Lm : M4.mul(Lm, stretchY(sc)), t1, t2, t3);
      return { U, Lm };
    };
    if (me && grabbing()) { rArm = -2.05; rElb = player.hero.grab.choke ? -0.25 + Math.sin(simTime * 30) * 0.06 : 0; }
    if (me && carrying()) { const c = player.hero.carry, sq = c.crushT >= 0 && (c.v.crush || 0) < 1 ? Math.sin(simTime * 40) * 0.12 : 0; rArm = lArm = -2.95; rElb = lElb = -0.35 + sq; }
    const dims = hs ? hs.dims : CLASSIC_DIMS, SX = dims.sx, HX = dims.hx;
    if (me || p.netProxy) p.legPose = { rLeg, lLeg, rKnee, lKnee, hx: HX, tr: dims.thighR, sr: dims.shinR };
    const peeing = (me && player.peeing) || (p.netProxy && p.pee), SXp = (hs ? hs.dims : CLASSIC_DIMS).sx;
    let rRoll = rRollA, rSh = null, hold = null;
    p.peeHoldNow = null;
    if (peeing && !down && !swim) {
      if (pNude && !pFem) {
        const G0 = hs && hs.grip ? hs.grip : CLASSIC_GRIP;
        const aim = p.peeAim || peeAimWant(p), qa = (v) => Math.round(v / 0.025) * 0.025;
        hold = peeHold(SXp, hs && hs.nudeSeg ? 0.124 : 0.15, qa(aim.e), qa(aim.yaw), G0);
        p.peeHoldNow = hold; rSh = hold;
      } else rSh = peeArm(SXp, [0.02, 0.82, 0.17]);
      rArm = rSh.arm; rElb = rSh.elb; rRoll = rSh.roll;
    }
    const foreR = hold ? (hs && hs.foreArmRBare ? hs.foreArmRBare : nudeMesh.foreBare) : hs ? hs.foreArmR : human.foreArm;
    const lost = p.lost || {};
    const stump = (x, y, roll, pitch = 0, part = null) => rd.draw(part && rag[part] ? ragCap : stumpCap, M4.mul(base, M4.trs(x, y, 0, 0, pitch, roll)));
    const rA0 = lost.rArm ? (stump(SX - 0.04, 1.5, -Math.PI / 2, 0, 'rArm'), null) : rSh ? limb(SX + PEE_SH[0], 1.58 + PEE_SH[1], rArm, hs ? hs.upperArm : human.upperArm, foreR, -0.32, rElb, rRoll, PEE_SH[2], rSh.sc)
      : limb(SX, 1.58, rArm, hs ? hs.upperArm : human.upperArm, foreR, -0.32, rElb, rRoll, 0, 1, 'rArm');
    const rA = rA0 && !rA0.cut ? rA0 : null;
    if (hold) rd.draw(hs && hs.gripR ? hs.gripR : nudeMesh.grip, M4.mul(base, hold.H), t1, t2, t3);
    if (peeing) { const T = pNude ? null : M4.mul(base, M4.trs(0, 0.84, 0.16)); if (T) { p.peeTip = [T[12], T[13], T[14]]; p.peeDir = [base[8] - base[4] * 0.6, base[9] - base[5] * 0.6, base[10] - base[6] * 0.6]; } }
    if (lost.lArm) stump(-SX + 0.04, 1.5, Math.PI / 2, 0, 'lArm'); else limb(-SX, 1.58, lArm, hs ? hs.upperArm : human.upperArm, hs ? hs.foreArmL : human.foreArm, -0.32, lElb, lRoll, 0, 1, 'lArm');
    if (lost.rLeg) stump(HX, 0.84, 0, Math.PI, 'rLeg'); else limb(HX, 0.92, rLeg, hs ? hs.thigh : human.thigh, hs ? hs.shin : human.shin, -0.46, rKnee, rLegRoll, 0, 1, 'rLeg');
    if (lost.lLeg) stump(-HX, 0.84, 0, Math.PI, 'lLeg'); else limb(-HX, 0.92, lLeg, hs ? hs.thigh : human.thigh, hs ? hs.shin : human.shin, -0.46, lKnee, 0, 0, 1, 'lLeg');
    if ((me || p.netProxy) && hs && hs.bustR) {
      const B = p.bustPh, k = pNude ? 1 : 0.55, bp = dims.bust;
      for (const sd of [1, -1]) {
        const o = B ? B[sd > 0 ? 'R' : 'L'] : null, ox = o ? o.x * k : 0, oy = o ? o.y * k : 0, oz = o ? o.z * k : 0;
        rd.draw(sd > 0 ? hs.bustR : hs.bustL, M4.mul(base, M4.trs(sd * bp[0] + ox, bp[1] + oy, bp[2] + oz, 0, -oy * 5, sd * ox * 3)));
      }
    }
    if (pNude && (me || p.netProxy)) drawNude(base, look, hs, p);
    if (weapon && weapon !== 'fists' && wMesh[weapon] && !swim && rA) rd.draw(wMesh[weapon], M4.mul(rA.Lm, M4.trs(0, 0.32, 0)));
  }

  function pedWeapon(p) {
    if (p.soldier) return 'rifle';
    if (p.role === 'officer') return player.wanted >= 2 ? 'pistol' : null;
    if (p.dead || p.disarmed) return null;
    if (p.weapon === 'bat') return 'bat';
    return p.hostile ? p.weapon : null;
  }
  const CLASSIC_DIMS = { sx: 0.33, hx: 0.11, thighR: 0.095, shinR: 0.085 };
  const playerDims = () => { const hs = hdSet(player.nude); return hs ? hs.dims : CLASSIC_DIMS; };
  const isNudeH = (p) => (p === player.human ? !!player.nude : !!(p.netProxy && p.nude));
  const isFemH = (p) => (p === player.human ? genderMode === 'female' : !!(p.netProxy && p.fem));
  const shoulderX = () => playerDims().sx;
  const hdCache = new Map();
  function hdSet(nude) { return hdSetFor(PLAYER_LOOK, genderMode === 'female', nude); }
  function hdSetFor(L, female, nude) {
    const q = MODEL_Q[modelMode] || 1;
    if ((q < 2 && !female) || !window.PixelHD || !L) return null;
    const key = `${q}|${nude ? 1 : 0}|${female ? 'f' : 'm'}|${L.shirt}|${L.pants}|${L.skin}|${L.hair}`;
    let set = hdCache.get(key);
    if (!set) {
      const parts = window.PixelHD.build(q, L, !!nude, female);
      set = { q, dims: parts.dims, grip: parts.grip };
      for (const k in parts) if (parts[k] && parts[k].d) set[k] = rd.upload(parts[k]);
      hdCache.set(key, set);
      if (hdCache.size > 10) { const [k0, old] = hdCache.entries().next().value; for (const k in old) if (old[k] && old[k].buf) rd.deleteMesh(old[k]); hdCache.delete(k0); }
    }
    return set;
  }

  const NUDE_SEG = 0.105, NUDE_ROOT = [0, 0.845, 0.155];
  const nudeMesh = (() => {
    const T3 = [1, 1, 1, 4], mk = (f) => { const b = new window.PixelEngine.Builder(); f(b); return rd.upload(b); };
    return {
      torso: mk((b) => {
        const T1 = [1, 1, 1, 2], T2 = [1, 1, 1, 3];
        b.hexa([[-0.2, 0.95, -0.12], [0.2, 0.95, -0.12], [0.2, 0.95, 0.12], [-0.2, 0.95, 0.12], [-0.26, 1.52, -0.14], [0.26, 1.52, -0.14], [0.26, 1.52, 0.14], [-0.26, 1.52, 0.14]], T1);
        b.box(-0.3, 1.47, -0.135, 0.3, 1.62, 0.135, T1, false);
        b.box(-0.12, 1.58, -0.11, 0.12, 1.645, 0.11, T1, false);
        b.box(-0.205, 0.82, -0.125, 0.205, 0.97, 0.125, T2, false);
      }),
      hair: mk((b) => { b.cbox(0, 0, 0, 0.17, 0.07, 0.03, [0.13, 0.09, 0.06]); }),
      balls: mk((b) => { b.cbox(-0.042, -0.045, 0, 0.08, 0.09, 0.08, T3); b.cbox(0.042, -0.055, 0, 0.08, 0.09, 0.08, T3); }),
      seg: mk((b) => { b.cbox(0, -NUDE_SEG / 2, 0, 0.066, NUDE_SEG + 0.006, 0.066, T3); }),
      glans: mk((b) => { b.cbox(0, -0.045, 0, 0.08, 0.09, 0.08, [0.9, 0.47, 0.53]); b.cbox(0, -0.094, 0, 0.05, 0.012, 0.05, [0.78, 0.36, 0.42]); }),
      foreBare: mk((b) => { b.box(-0.06, -0.28, -0.06, 0.06, 0.01, 0.06, T3, false); }),
      grip: mk((b) => {
        const h = 0.037, w = 0.026, L = 0.048;
        b.box(h, -h - w, -L, h + w, h + w, L, T3, false);
        b.box(-h - w, -h - w, -L + 0.006, -h, h, L - 0.006, T3, false);
        b.box(-h, -h - w, -L + 0.004, h, -h, L - 0.004, T3, false);
        b.box(-h + 0.01, h, 0.012, h, h + 0.022, L + 0.01, T3, false);
      }),
    };
  })();
  const CLASSIC_GRIP = { hole: 0.037, wrist: [0.05, 0.07, 0], fe: 0.28 };
  let nudeRootCur = NUDE_ROOT[2];
  function nudeChainPts(a, b, rz = 0) {
    let M = M4.trs(NUDE_ROOT[0], NUDE_ROOT[1], nudeRootCur + rz, 0, a * 0.4, b * 0.4);
    const pts = [[M[12], M[13], M[14]]];
    for (let i = 0; i < 3; i++) { M = M4.mul(M, M4.trs(0, -NUDE_SEG, 0, 0, a * 0.3, b * 0.3)); pts.push([M[12], M[13], M[14]]); }
    const T = M4.mul(M, M4.trs(0, -0.085, 0)); pts.push([T[12], T[13], T[14]]);
    return pts;
  }
  function legCapsules(lp) {
    const caps = [];
    for (const [sd, leg, knee] of [[1, lp.rLeg, lp.rKnee], [-1, lp.lLeg, lp.lKnee]]) {
      const U = M4.trs(sd * lp.hx, 0.92, 0, 0, leg), T0 = M4.mul(U, M4.trs(0, -0.07, 0)), K = M4.mul(U, M4.trs(0, -0.46, 0)), L = M4.mul(K, M4.trs(0, 0, 0, 0, knee)), A = M4.mul(L, M4.trs(0, -0.37, 0));
      caps.push({ a: [T0[12], T0[13], T0[14]], b: [K[12], K[13], K[14]], r: lp.tr }, { a: [K[12], K[13], K[14]], b: [A[12], A[13], A[14]], r: lp.sr });
    }
    return caps;
  }
  function segPointDist(p, a, b) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = clamp((ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / ((ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]) || 1), 0, 1);
    return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
  }
  function nudePen(a, b, caps, rz = 0) {
    const pts = nudeChainPts(a, b, rz);
    let worst = -1;
    for (let i = 1; i < pts.length; i++) {
      const r = i === pts.length - 1 ? 0.04 : 0.034;
      const mid = [(pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2, (pts[i][2] + pts[i - 1][2]) / 2];
      for (const c of caps) for (const q of i > 1 ? [pts[i], mid] : [pts[i]]) worst = Math.max(worst, r + c.r - segPointDist(q, c.a, c.b));
    }
    return worst;
  }
  function collideNude(n, h) {
    const lp = h.legPose;
    if (!lp) return 0;
    nudeRootCur = h.nudeRootZ || NUDE_ROOT[2];
    const caps = legCapsules(lp), e = 0.01;
    n.rz = (n.rz || 0) * 0.85;
    let p0 = nudePen(n.a, n.b, caps, n.rz), it = 0;
    n.lastPen = nudePen(n.a, n.b, caps, 0);
    while (p0 > 0 && it++ < 14) {
      const ga = (nudePen(n.a + e, n.b, caps, n.rz) - p0) / e, gb = (nudePen(n.a, n.b + e, caps, n.rz) - p0) / e, gr = (nudePen(n.a, n.b, caps, n.rz + 0.003) - p0) / 0.003 * 0.05, g2 = ga * ga + gb * gb + gr * gr;
      if (g2 < 1e-6) break;
      const st = Math.min(0.5, (p0 + 0.001) / g2);
      n.a -= ga * st; n.b -= gb * st; n.rz = clamp(n.rz - gr * st * 0.05, 0, 0.012);
      const vn = (n.av * ga + n.bv * gb) / ((ga * ga + gb * gb) || 1);
      if (vn > 0) { n.av -= 1.3 * vn * ga; n.bv -= 1.3 * vn * gb; }
      p0 = nudePen(n.a, n.b, caps, n.rz);
    }
    n.pen = Math.max(0, p0);
    return n.pen;
  }
  const physChars = () => [player.human, ...remoteHumans()];
  function stepBust(dt) {
    if (dt <= 0) return;
    for (const h of physChars()) if (isFemH(h)) stepBustFor(h, dt);
  }
  function stepBustFor(h, dt) {
    const B = h.bustPh || (h.bustPh = { R: { x: 0, vx: 0, y: 0, vy: 0, z: 0, vz: 0 }, L: { x: 0, vx: 0, y: 0, vy: 0, z: 0, vz: 0 }, pvx: h.vx, pvy: h.vy || 0, pvz: h.vz, t: 0, peakY: 0 });
    const vy = h.grounded || h.swim ? 0 : h.vy || 0;
    const ax = (h.vx - B.pvx) / dt, ay = (vy - B.pvy) / dt, az = (h.vz - B.pvz) / dt; B.pvx = h.vx; B.pvy = vy; B.pvz = h.vz;
    const fx = Math.sin(h.h), fz = Math.cos(h.h), fa = ax * fx + az * fz, sa = ax * fz - az * fx;
    const sp = Math.hypot(h.vx, h.vz); B.t += dt * (4 + Math.min(14, sp * 1.4));
    const moving = h.grounded && h.state !== 'down' ? Math.min(1, sp / 5) : 0;
    for (const [key, sd, kk] of [['R', 1, 1], ['L', -1, 0.93]]) {
      const o = B[key];
      const fy = -clamp(ay, -400, 400) + moving * 16 * Math.sin(B.t * 2 + (sd > 0 ? 0 : 0.35)), fzz = -clamp(fa, -60, 60) * 0.6, fxx = -clamp(sa, -60, 60) * 0.5 + moving * 5 * sd * Math.cos(B.t);
      o.vy += (fy - o.y * 260 * kk - o.vy * 7) * dt; o.y += o.vy * dt;
      o.vz += (fzz - o.z * 300 * kk - o.vz * 8) * dt; o.z += o.vz * dt;
      o.vx += (fxx - o.x * 280 * kk - o.vx * 8) * dt; o.x += o.vx * dt;
      if (Math.abs(o.y) > 0.04) { o.y = Math.sign(o.y) * 0.04; o.vy *= -0.3; }
      o.z = clamp(o.z, -0.026, 0.026); o.x = clamp(o.x, -0.02, 0.02);
    }
    B.peakY = Math.max(B.peakY * Math.exp(-dt * 2), Math.abs(B.R.y));
  }
  function stepNude(dt) {
    if (dt <= 0) return;
    for (const h of physChars()) if (isNudeH(h) && !isFemH(h)) stepNudeFor(h, dt);
  }
  function peeAimWant(h) {
    const strong = h === player.human ? player.hero.on : !!h.big, rest = { yaw: 0, e: strong ? 0.1 : -0.75 };
    if (h !== player.human) return rest;
    const t = peeAimTarget(h); if (!t) return rest;
    const o = h.peeTip || peeRootW(h);
    let dx = t[0] - o[0], dy = t[1] - o[1], dz = t[2] - o[2];
    if (strong) { const dh = Math.hypot(dx, dz) || 1, tf = dh / 34; dy = clamp((dy + 0.5 * Sim.GRAVITY * tf * tf) / Math.max(0.05, tf), -30, 30) * dh / 34; }
    const c = Math.cos(h.h), s2 = Math.sin(h.h), lx = dx * c - dz * s2, lz = dx * s2 + dz * c;
    return { yaw: clamp(Math.atan2(lx, lz), -0.9, 0.9), e: clamp(Math.atan2(dy, Math.hypot(lx, lz)), -0.9, 1.1) };
  }
  function stepPeeAim(h, dt) {
    const want = peeAimWant(h), a = h.peeAim || (h.peeAim = { yaw: want.yaw, e: want.e }), k = Math.min(1, dt * 14);
    a.yaw += (want.yaw - a.yaw) * k; a.e += (want.e - a.e) * k;
  }
  function stepNudeFor(h, dt) {
    if ((h === player.human && player.peeing) || (h.netProxy && h.pee)) {
      const n = h.nudeSw || (h.nudeSw = { a: 0, av: 0, b: 0, bv: 0, pvx: h.vx, pvz: h.vz, t: 0 });
      stepPeeAim(h, dt);
      const hd = h.peeHoldNow, ta = hd ? -(Math.PI / 2 + hd.e) / 0.7 : -1.06;
      n.a += (ta - n.a) * Math.min(1, dt * 12); n.b += (0 - n.b) * Math.min(1, dt * 12); n.av = 0; n.bv = 0; n.pvx = h.vx; n.pvz = h.vz;
      return;
    }
    const n = h.nudeSw || (h.nudeSw = { a: 0, av: 0, b: 0, bv: 0, pvx: h.vx, pvz: h.vz, t: 0 });
    const ax = (h.vx - n.pvx) / dt, az = (h.vz - n.pvz) / dt; n.pvx = h.vx; n.pvz = h.vz;
    const fx = Math.sin(h.h), fz = Math.cos(h.h), fa = ax * fx + az * fz, sa = ax * fz - az * fx;
    const sp = Math.hypot(h.vx, h.vz); n.t += dt * (4 + Math.min(14, sp * 1.4));
    const walk = h.grounded && h.state !== 'down' ? Math.sin(n.t) * Math.min(1, sp / 5) * 0.32 : 0;
    const ta = clamp(walk - clamp(fa * 0.018, -1.2, 1.2) - flyPitch(h) * 0.95, -1.6, 1.6);
    const tb = clamp(-sa * 0.018 + (h.grounded ? Math.cos(n.t) * Math.min(1, sp / 5) * 0.12 : 0), -1, 1);
    n.av += ((ta - n.a) * 70 - n.av * 5) * dt; n.a += n.av * dt;
    n.bv += ((tb - n.b) * 70 - n.bv * 5) * dt; n.b += n.bv * dt;
    n.a = clamp(n.a, -2.2, 2.2); n.b = clamp(n.b, -1.4, 1.4);
    collideNude(n, h);
  }
  const peeIK = new Map();
  function peeGrip(a, b, rootZ) {
    const R = M4.trs(NUDE_ROOT[0], NUDE_ROOT[1], rootZ, 0, a * 0.4, b * 0.4);
    return [R[4] * -PEE_GRIP + R[12], R[5] * -PEE_GRIP + R[13], R[6] * -PEE_GRIP + R[14]];
  }
  const PEE_GRIP = 0.07, PEE_PALM = 0.36, PEE_SH = [-0.025, -0.045, 0.03];
  const stretchY = (k) => [1, 0, 0, 0, 0, k, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function peeHand(SX, p) {
    const L = M4.mul(M4.trs(SX + PEE_SH[0], 1.58 + PEE_SH[1], PEE_SH[2], 0, p[0], p[2]), M4.trs(0, -0.32 * p[3], 0, 0, p[1]));
    const k = -PEE_PALM * p[3]; return [L[4] * k + L[12], L[5] * k + L[13], L[6] * k + L[14]];
  }
  function peeArm(SX, tgt) {
    const key = SX.toFixed(3) + ',' + tgt.map((v) => v.toFixed(3)).join(',');
    let r = peeIK.get(key); if (r) return r;
    const dist = (p) => { const q = peeHand(SX, p); return Math.hypot(q[0] - tgt[0], q[1] - tgt[1], q[2] - tgt[2]); };
    const err = (p) => dist(p) + (p[3] - 1) * 0.05 + Math.max(0, p[1] + 0.12) * 0.05;
    const lo = [-1.6, -2.3, -1.2, 1], hi = [0.4, 0, 0.3, 1.13];
    let p = [-0.3, -0.5, -0.35, 1], e = err(p), st = 0.3;
    for (let it = 0; it < 160 && st > 1e-4; it++) {
      let imp = false;
      for (let k = 0; k < 4; k++) for (const sg of [1, -1]) { const q = p.slice(); q[k] = clamp(q[k] + sg * st * (k === 3 ? 0.2 : 1), lo[k], hi[k]); const eq = err(q); if (eq < e) { p = q; e = eq; imp = true; } }
      if (!imp) st *= 0.5;
    }
    r = { arm: p[0], elb: p[1], roll: p[2], sc: p[3], err: dist(p) };
    if (peeIK.size > 300) peeIK.clear();
    peeIK.set(key, r); return r;
  }
  const PEE_MID = 0.17, peeHoldCache = new Map();
  function shaftFrame(D, rootZ) {
    const Y = [-D[0], -D[1], -D[2]], X = v3.norm(v3.cross([0, 1, 0], D)), Z = v3.cross(X, Y);
    return new Float32Array([X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, NUDE_ROOT[0], NUDE_ROOT[1], rootZ, 1]);
  }
  const v3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
  function holdArm(SX, W, fe, up, p0) {
    const sh = [SX + PEE_SH[0], 1.58 + PEE_SH[1], PEE_SH[2]];
    const fk = (p) => { const L = M4.mul(M4.trs(sh[0], sh[1], sh[2], 0, p[0], p[2]), M4.trs(0, -0.32 * p[3], 0, 0, p[1])); const k = -fe * p[3]; return { L, w: [L[4] * k + L[12], L[5] * k + L[13], L[6] * k + L[14]] }; };
    const dist = (p) => { const w = fk(p).w; return Math.hypot(w[0] - W[0], w[1] - W[1], w[2] - W[2]); };
    const err = (p) => { const f = fk(p), L = f.L, w = f.w, ly = Math.hypot(L[4], L[5], L[6]) || 1; return Math.hypot(w[0] - W[0], w[1] - W[1], w[2] - W[2]) + 0.03 * (1 - (L[4] * up[0] + L[5] * up[1] + L[6] * up[2]) / ly) + (p[3] - 1) * 0.04; };
    const lo = [-1.8, -2.3, -1.3, 1], hi = [0.5, 0, 0.4, 1.08];
    let p = p0 ? p0.slice() : [-0.3, -0.5, -0.35, 1], e = err(p), st = 0.25;
    for (let it = 0; it < 200 && st > 1e-4; it++) {
      let imp = false;
      for (let k = 0; k < 4; k++) for (const sg of [1, -1]) { const q = p.slice(); q[k] = clamp(q[k] + sg * st * (k === 3 ? 0.2 : 1), lo[k], hi[k]); const eq = err(q); if (eq < e) { p = q; e = eq; imp = true; } }
      if (!imp) st *= 0.5;
    }
    return { p, d: dist(p), L: fk(p).L };
  }
  function peeHold(SX, rootZ, eDes, yaw, G0) {
    const key = SX.toFixed(3) + ',' + rootZ + ',' + eDes.toFixed(3) + ',' + yaw.toFixed(3) + ',' + G0.fe;
    let r = peeHoldCache.get(key); if (r) return r;
    const sh = [SX + PEE_SH[0], 1.58 + PEE_SH[1], PEE_SH[2]], R0 = [0, NUDE_ROOT[1], rootZ];
    let best = null, p0 = null;
    const tryAt = (e, mid) => {
      const D = [Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e)], G = v3.add(R0, D, mid);
      let to = v3.sub(sh, G); let up = v3.norm(v3.add(to, D, -v3.dot(to, D))), sol = null;
      for (let it = 0; it < 4; it++) {
        const x = v3.cross(up, D), W = v3.add(v3.add(G, x, G0.wrist[0]), up, G0.wrist[1]);
        sol = holdArm(SX, W, G0.fe, up, p0 || (sol && sol.p));
        const L = sol.L, fy = [L[4], L[5], L[6]];
        up = v3.norm(v3.add(fy, D, -v3.dot(fy, D)));
      }
      const x = v3.cross(up, D), W = v3.add(v3.add(G, x, G0.wrist[0]), up, G0.wrist[1]); sol = holdArm(SX, W, G0.fe, up, sol.p);
      p0 = sol.p;
      return { e, eDes, yaw, mid, arm: sol.p[0], elb: sol.p[1], roll: sol.p[2], sc: sol.p[3], err: sol.d, H: [x[0], x[1], x[2], 0, up[0], up[1], up[2], 0, D[0], D[1], D[2], 0, G[0], G[1], G[2], 1], G, D };
    };
    outer: for (let e = eDes; e <= 1.35; e += 0.05) {
      for (const mid of [PEE_MID]) {
        const cand = tryAt(e, mid);
        if (!best || cand.err < best.err) best = cand;
        if (cand.err < 0.008) { best = cand; break outer; }
      }
    }
    if (peeHoldCache.size > 300) peeHoldCache.clear();
    peeHoldCache.set(key, best); return best;
  }
  function drawNude(base, look, hs, ph) {
    if (hs && hs.dims && hs.dims.female) { if (hs.nudeHair) rd.draw(hs.nudeHair, M4.mul(base, M4.trs(0, 0.882, hs.q > 1 ? 0.116 : 0.132))); return; }
    const n = ph.nudeSw || { a: 0, b: 0 }, sk = look.skin || [0.85, 0.65, 0.48];
    const dark = sk.map((v) => v * 0.74), sac = sk.map((v) => v * 0.68), W1 = [1, 1, 1];
    const P = hs && hs.nudeSeg ? { hair: hs.nudeHair, balls: hs.nudeBalls, seg: hs.nudeSeg, glans: hs.nudeGlans } : nudeMesh;
    const rootZ = hs && hs.nudeSeg ? 0.124 : 0.15;
    ph.nudeRootZ = rootZ;
    rd.draw(P.seg, M4.mul(base, M4.trs(0, NUDE_ROOT[1] + 0.035, rootZ - 0.012)), W1, W1, dark);
    rd.draw(P.hair, M4.mul(base, M4.trs(0, 0.88, hs && hs.nudeSeg ? 0.117 : 0.138)));
    rd.draw(P.balls, M4.mul(base, M4.trs(0, 0.83, 0.115, 0, n.a * 0.35, n.b * 0.35)), W1, W1, sac);
    const held = ph.peeHoldNow;
    let M = held ? M4.mul(base, shaftFrame(held.D, rootZ)) : M4.mul(base, M4.trs(NUDE_ROOT[0], NUDE_ROOT[1], rootZ + (n.rz || 0), 0, n.a * 0.4, n.b * 0.4));
    for (let i = 0; i < 3; i++) { rd.draw(P.seg, M, W1, W1, dark); M = M4.mul(M, held ? M4.trs(0, -NUDE_SEG, 0) : M4.trs(0, -NUDE_SEG, 0, 0, n.a * 0.3, n.b * 0.3)); }
    rd.draw(P.glans, M);
    const T = M4.mul(M, M4.trs(0, -0.095, 0)); ph.peeTip = [T[12], T[13], T[14]]; const dl = Math.hypot(M[4], M[5], M[6]) || 1; ph.peeDir = [-M[4] / dl, -M[5] / dl, -M[6] / dl];
  }

  const DARK = [0.12, 0.12, 0.12];
  let deferredBeams = [];
  function render(now, dt) {
    netUpdateRemotes();
    const env = envNow();
    updateCamera(dt);
    cam.fov = lerp(cam.fov || 62, scoped() ? 13 : 62 + (player.vehicle ? clamp(Math.abs(player.vehicle.vf), 0, 60) * 0.25 : 0), Math.min(1, dt * 14 || 1));
    const fov = cam.fov;
    const proj = M4.persp((fov * Math.PI) / 180, GW / GH, scoped() ? 0.08 : 0.5, 3200);
    const view = M4.lookAt([cam.x, cam.y, cam.z], cam.look, [0, 1, 0]);
    const vp = M4.mul(proj, view);
    rd.frame(GW, GH, vp, env);

    const fx0 = cam.look[0] - cam.x, fz0 = cam.look[2] - cam.z, fl = Math.hypot(fx0, fz0) || 1;
    const cfx = fx0 / fl, cfz = fz0 / fl;
    const I = M4.trs(0, 0, 0);
    const drawDist = lerp(560, 900, 1 - env.night) + env.boost;
    for (const c of chunks) {
      const dx = c.x - cam.x, dz = c.z - cam.z, d = Math.hypot(dx, dz);
      const big = c.cx < 0 || c.cz < 0 || c.cx > 15 || c.cz > 27;
      if (!big && d > drawDist + 150) continue;
      if (d > 220 && (dx * cfx + dz * cfz) / d < -0.35) continue;
      rd.draw(c.mesh, I);
    }
    for (const P of topPieces) {
      if (Math.abs(P.x - cam.x) > drawDist + 150 || Math.abs(P.z - cam.z) > drawDist + 150) continue;
      rd.draw(P.mesh, P.t < 0 ? M4.trs(P.x, P.y, P.z) : M4.mul(M4.trs(P.x + P.ox, P.y, P.z + P.oz, P.yaw, P.tilt), M4.trs(0, 0, 0, -P.yaw)));
    }

    const flash = Math.floor(now / 180) % 2 === 0;
    const RED = flash ? [1, 0.12, 0.12] : [0.25, 0.03, 0.03], BLUE = flash ? [0.1, 0.12, 0.3] : [0.2, 0.35, 1];
    for (const v of vehicles) {
      const d = Math.hypot(v.x - cam.x, v.z - cam.z);
      if (d > (v.spec.air ? 900 + env.boost : 420)) continue;
      const q = ip(v);
      {
        const gy = W.isWater(q.x, q.z) ? -0.55 : W.groundAt(q.x, q.z), agl = q.y - gy;
        const range = v.spec.air ? 120 : 45;
        if (agl < range) rd.draw(shadowMesh[v.type], M4.trs(q.x, gy + (agl > 0.3 ? 0.13 : q.y - gy), q.z, q.h, 0, 0, clamp(1 - agl / (range * 1.4), 0.3, 1)));
      }
      const mesh = v.type === 'bike' && v.driver ? bikeRider : vehMesh[v.type];
      const ck = charK(v), col = ck > 0 ? charCol(v.dead ? DARK : v.color, ck) : v.dead ? DARK : v.color;
      const look = v.driver === 'player' ? PLAYER_LOOK : v.driver === 'cop' ? COP_LOOK : { shirt: [0.3, 0.3, 0.35], pants: [0.2, 0.2, 0.25] };
      const t2 = v.type === 'bike' ? look.pants : v.siren ? RED : [0.3, 0.05, 0.05];
      const t3 = v.type === 'bike' ? [0.85, 0.65, 0.48] : v.siren ? BLUE : [0.05, 0.08, 0.3];
      let VM = M4.trs(q.x, q.y, q.z, q.h, q.pitch, q.roll);
      if (v.melt > 0) { const m = v.melt, sx = 1 + 0.14 * m, sy = 1 - 0.62 * m, sz = 1 + 0.06 * m; VM = M4.mul(VM, new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1])); }
      if (v.crush > 0) { const c = v.crush, sx = 1 - 0.3 * c, sy = 1 - 0.55 * c, sz = 1 - 0.38 * c; VM = M4.mul(VM, new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1])); }
      rd.draw(mesh, VM, col, t2, t3);
      if (v.spec.tank) rd.draw(turretMesh, M4.mul(VM, M4.trs(TURRET_AT[0], TURRET_AT[1], TURRET_AT[2], v.tur || 0)), col, t2, t3);
    }
    {
      const night = env.night > 0.35;
      const beams = [];
      for (const v of vehicles) {
        if (!beamMesh[v.type] || v.dead || v.sinking > 0 || !v.driver) continue;
        if (v === player.vehicle ? !(player.lights === 'on' || (player.lights === 'auto' && night)) : !night) continue;
        if (Math.abs(v.x - cam.x) > 180 || Math.abs(v.z - cam.z) > 180) continue;
        const q = ip(v);
        beams.push([beamMesh[v.type], M4.trs(q.x, q.y, q.z, q.h, q.pitch, q.roll)]);
      }
      deferredBeams = beams;
    }
    for (const p of peds) if (Math.abs(p.x - cam.x) < 160 && Math.abs(p.z - cam.z) < 160) drawHuman(p, charK(p) > 0 ? charLook(p.look, charK(p)) : p.look, vp, pedWeapon(p));
    drawRemotes(vp, env);
    drawPieces();
    if (player.waybig && WB.skin && !player.vehicle) drawWaybigFor(player.human, vp, env, true);
    else if (!player.vehicle && !scoped()) {
      const q = MODEL_Q[modelMode] || 1;
      if (q > 1) rd.setLevels(q === 3 ? 48 : 24);
      else rd.setLevels(10);
      drawHuman(player.human, player.nude ? { ...PLAYER_LOOK, shirt: PLAYER_LOOK.skin, pants: PLAYER_LOOK.skin } : PLAYER_LOOK, vp, player.cur);
      if (q > 1) rd.setLevels(10);
    }
    if (!player.vehicle && player.human.chute) { const q = ip(player.human); rd.draw(chuteMesh, M4.trs(q.x, q.y, q.z, q.h)); }
    for (const c of looseChutes) { const q = ip(c); rd.draw(chuteMesh, M4.trs(q.x, q.y, q.z, q.h, Math.min(0.9, c.t * 0.25), 0.2)); }
    for (const wp of P.weapons) {
      if (wp.next > simTime || Math.abs(wp.x - cam.x) > 140 || Math.abs(wp.z - cam.z) > 140) continue;
      rd.draw(wMesh[wp.kind], M4.trs(wp.x, (wp.y || 0) + 1.9 + Math.sin(now / 300) * 0.15, wp.z, now / 500, -Math.PI / 2));
      rd.draw(marker.col, M4.trs(wp.x, (wp.y || 0) + 0.05, wp.z, now / 900, 0, 0, 0.45), [0.15, 0.12, 0.05], [1, 0.6, 0.15]);
    }
    for (const r0 of rockets) { const r = { ...r0, ...ip(r0) }; rd.draw(wMesh.shell, M4.trs(r.x, r.y, r.z, Math.atan2(r.vx, r.vz), -Math.atan2(r.vy, Math.hypot(r.vx, r.vz)))); }

    const bob = Math.sin(now / 300) * 0.3;
    const YEL = [1, 0.85, 0.2], CYAN = [0.2, 0.9, 1], PINK = [1, 0.35, 0.8];
    if (!mission) {
      for (const j of P.jobs) if (dist2(j, cam) < 400) rd.draw(marker.col, M4.trs(j.x, 0.16, j.z, now / 900), [0.2, 0.18, 0.05], YEL);
      if (dist2(P.raceStart, cam) < 500) rd.draw(marker.col, M4.trs(P.raceStart.x, 0.05, P.raceStart.z, now / 900, 0, 0, 1.6), [0.05, 0.15, 0.2], CYAN);
    }
    for (const sh of P.paint) if (dist2(sh, cam) < 400) rd.draw(marker.col, M4.trs(sh.x, 0.05, sh.z, now / 900, 0, 0, 1.5), [0.2, 0.05, 0.15], PINK);
    if (mission && mission.type === 'courier') rd.draw(marker.col, M4.trs(mission.dest.x, W.groundAt(mission.dest.x, mission.dest.z) + 0.05, mission.dest.z, now / 600, 0, 0, 2.6), [0.2, 0.18, 0.05], YEL);
    if (mission && mission.type === 'race') {
      const cp = mission.cps[mission.idx];
      rd.draw(marker.ring, M4.trs(cp.x, W.groundAt(cp.x, cp.z), cp.z, cp.h), CYAN, CYAN, CYAN);
      const nx = mission.cps[mission.idx + 1];
      if (nx) rd.draw(marker.ring, M4.trs(nx.x, W.groundAt(nx.x, nx.z), nx.z, nx.h, 0, 0, 0.8), [1, 1, 1], [0.9, 0.9, 0.95], [1, 1, 1]);
    }
    for (const pk of P.packages) {
      if (pkgSet.has(pk.id) || Math.abs(pk.x - cam.x) > 140 || Math.abs(pk.z - cam.z) > 140) continue;
      rd.draw(marker.pkg, M4.trs(pk.x, 1.2 + bob, pk.z, now / 400, 0.4, 0), [1, 1, 1], [0.3, 1, 0.4], [1, 1, 1]);
    }
    drawCracks();
    rd.drawAdd(deferredBeams);
    drawLasers();
    const pvT = player.vehicle && player.vehicle.spec.tank && !player.vehicle.dead ? player.vehicle : null;
    if (fx.length || bullets.length || pvT || heatZones.length) {
      const b = new window.PixelEngine.Builder();
      drawBullets(b);
      for (const Z of heatZones) {
        const N = 360, gl0 = 0.5 + 0.5 * Math.sin(now / 160);
        for (let k = 0; k < N; k++) {
          const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2, x0 = Z.x + Math.cos(a0) * Z.r, z0 = Z.z + Math.sin(a0) * Z.r, x1 = Z.x + Math.cos(a1) * Z.r, z1 = Z.z + Math.sin(a1) * Z.r;
          if (Math.hypot(x0 - cam.x, z0 - cam.z) > 700) continue;
          const y0 = W.groundAt(x0, z0), y1 = W.groundAt(x1, z1);
          b.quad([x0, y0, z0], [x1, y1, z1], [x1, y1 + 6, z1], [x0, y0 + 6, z0], [1, 0.3 + 0.2 * gl0, 0.05, 1]);
        }
      }
      if (pvT) { const m = tankMuzzle(pvT), el = tankElev(), hd = Math.cos(el); const hit = rayHit(m.x, m.y, m.z, m.fx * hd, Math.sin(el), m.fz * hd, 300, pvT, 0); const k = 0.5 + 0.25 * Math.sin(now / 90); b.cbox(hit.x, hit.y + 0.3, hit.z, k, k, k, [1, 0.2, 0.1, 1]); }
      for (const f of fx) {
        const s = f.size * (0.5 + (f.life / f.max) * 0.6) * (f.grav ? 1 : 1.6 - f.life / f.max);
        b.cbox(f.x, f.y, f.z, f.still ? f.size : s, f.still ? f.size : s, f.still ? f.size : s, f.col);
      }
      rd.gl.bindBuffer(rd.gl.ARRAY_BUFFER, fxBuf);
      rd.gl.bufferData(rd.gl.ARRAY_BUFFER, new Float32Array(b.d), rd.gl.DYNAMIC_DRAW);
      rd.draw({ buf: fxBuf, count: b.d.length / 10 }, I);
    }
    drawPee(env);
    drawVaporCone();
    drawFlares(env);
    return { vp, env };
  }

  const MAP_W = 3200, MAP_H = W.ZMAX;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = MAP_W / 10; mapCanvas.height = MAP_H / 10;
  (() => {
    const c = mapCanvas.getContext('2d');
    const MC = { downtown: '#5d5f69', midtown: '#5a5c60', suburb: '#4f7a45', industrial: '#5a5650', docks: '#56585c', park: '#4c8a3f', airport: '#5a7f48', beach: '#d9c48c', quay: '#60626a', wild: '#3f6a37', river: '#3f6a37', sea: '#2b6aa8', base: '#5c6050', mountain: '#3f6a37' };
    c.fillStyle = '#3f6a37'; c.fillRect(0, 0, MAP_W / 10, MAP_H / 10);
    const Y = (z) => MAP_H / 10 - z / 10;
    const X = (x) => MAP_W / 10 - x / 10;
    for (const cell of W.cells) { c.fillStyle = MC[cell.district] || '#444'; c.fillRect(X(cell.x1), Y(cell.z1), 10, 10); }
    for (let py = 0; py < (MAP_H - W.NORTH_Z) / 10; py++) for (let px = 0; px < MAP_W / 10; px++) {
      const x = MAP_W - px * 10 - 5, z = MAP_H - py * 10 - 5;
      if (x >= W.SEA_X || W.inBase(x, z)) continue;
      const h = W.groundAt(x, z), e = (W.groundAt(x + 10, z) - W.groundAt(x - 10, z)) * 0.012;
      const col = h > 215 ? [235, 238, 245] : h > 150 ? [120, 112, 104] : h > 70 ? [86, 98, 70] : [63, 106, 55];
      c.fillStyle = `rgb(${col.map((v) => Math.round(clamp(v * (1 + e), 0, 255))).join(',')})`;
      c.fillRect(px, py, 1, 1);
    }
    c.fillStyle = '#2b6aa8';
    c.fillRect(X(W.SEA_X), Y(W.RIVER[1]), W.SEA_X / 10, (W.RIVER[1] - W.RIVER[0]) / 10);
    c.fillRect(0, 0, X(W.SEA_X), MAP_H / 10);
    c.beginPath(); c.ellipse(X(W.POND.x), Y(W.POND.z), W.POND.rx / 10, W.POND.rz / 10, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#3b3d44';
    for (const b of W.buildings) c.fillRect(X(b.x1), Y(b.z1), Math.max(1, (b.x1 - b.x0) / 10), Math.max(1, (b.z1 - b.z0) / 10));
    c.fillStyle = '#26272c';
    for (const rw of [...P.runways, P.runwayBase]) c.fillRect(X(rw.x1), Y(rw.z1), (rw.x1 - rw.x0) / 10, (rw.z1 - rw.z0) / 10);
    const B = W.BASE; c.strokeStyle = '#ff5a5a'; c.lineWidth = 1; c.strokeRect(X(B.x1) + 0.5, Y(B.z1) + 0.5, (B.x1 - B.x0) / 10 - 1, (B.z1 - B.z0) / 10 - 1);
    for (const e of W.edges) {
      c.fillStyle = e.hwy ? '#e8c25a' : '#c9c9d2';
      const w = e.hwy ? 2 : 1;
      if (e.ax === e.bx) c.fillRect(X(e.ax) - w / 2, Y(Math.max(e.az, e.bz)), w, 10 + (w > 1 ? 1 : 0));
      else c.fillRect(X(Math.max(e.ax, e.bx)), Y(e.az) - w / 2, 10 + (w > 1 ? 1 : 0), w);
    }
  })();

  function blips() {
    const out = [];
    for (const r of net.remotes.values()) if (liveRemote(r)) { const o = r.veh || r.human; out.push({ x: o.x, z: o.z, col: '#29d8ff', size: 2, edge: true }); }
    const flash = Math.floor(simTime * 4) % 2;
    for (const v of vehicles) if (v.driver === 'cop' && !v.dead && player.wanted > 0) out.push({ x: v.x, z: v.z, col: flash ? '#ff3b5c' : '#3b6bff', size: 2 });
    for (const o of peds) if (o.role === 'officer' && player.wanted > 0) out.push({ x: o.x, z: o.z, col: '#3b6bff', size: 1 });
    if (!mission) {
      for (const j of P.jobs) out.push({ x: j.x, z: j.z, col: '#ffd23f', size: 2, glyph: '$', far: true });
      out.push({ x: P.raceStart.x, z: P.raceStart.z, col: '#29d8ff', size: 2, glyph: 'R', far: true });
    }
    for (const sh of P.paint) out.push({ x: sh.x, z: sh.z, col: '#ff6bd6', size: 2, glyph: 'P', far: true });
    out.push({ x: P.hospital.x, z: P.hospital.z, col: '#7dff5c', size: 2, glyph: '+', far: true });
    out.push({ x: P.police.x, z: P.police.z, col: '#5a8cff', size: 2, glyph: '*', far: true });
    out.push({ x: 760, z: 2660, col: '#29d8ff', size: 2, glyph: 'A', far: true });
    out.push({ x: W.BASE.gate, z: W.BASE.z0 + 40, col: '#ff5a5a', size: 2, glyph: 'X', far: true });
    if (mission && mission.type === 'courier') out.push({ x: mission.dest.x, z: mission.dest.z, col: '#ffd23f', size: 3, edge: true });
    if (mission && mission.type === 'race') out.push({ x: mission.cps[mission.idx].x, z: mission.cps[mission.idx].z, col: '#29d8ff', size: 3, edge: true });
    if (waypoint) out.push({ x: waypoint.x, z: waypoint.z, col: '#d67dff', size: 3, edge: true });
    return out;
  }

  function drawMinimap() {
    const MS = Math.min(84, Math.round(LH * 0.34));
    const x0 = 6, y0 = LH - MS - 6;
    const pos = ppos();
    const k = 0.32;
    hctx.fillStyle = '#05050c';
    hctx.fillRect(x0 - 2, y0 - 2, MS + 4, MS + 4);
    hctx.save();
    hctx.beginPath(); hctx.rect(x0, y0, MS, MS); hctx.clip();
    hctx.translate(x0 + MS / 2, y0 + MS / 2);
    hctx.rotate(cam.yaw);
    hctx.imageSmoothingEnabled = false;
    hctx.drawImage(mapCanvas, -((MAP_W - pos.x) / 10) * k * 10, -((MAP_H - pos.z) / 10) * k * 10, MAP_W * k, MAP_H * k);
    if (gps && gps.length > 1) {
      hctx.strokeStyle = mission ? (mission.type === 'race' ? '#29d8ff' : '#ffd23f') : '#d67dff';
      hctx.lineWidth = 2;
      hctx.beginPath();
      gps.forEach((p, i) => { const sx = -(p.x - pos.x) * k, sy = -(p.z - pos.z) * k; if (i) hctx.lineTo(sx, sy); else hctx.moveTo(sx, sy); });
      hctx.stroke();
    }
    hctx.restore();
    const rot = (dx, dz) => {
      const sx = -dx * k, sy = -dz * k, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
      return [sx * c - sy * s, sx * s + sy * c];
    };
    for (const b of blips()) {
      let [sx, sy] = rot(b.x - pos.x, b.z - pos.z);
      const lim = MS / 2 - 3;
      if (Math.abs(sx) > lim || Math.abs(sy) > lim) {
        if (!b.edge && !b.far) continue;
        if (b.far && !b.edge) continue;
        const m = lim / Math.max(Math.abs(sx), Math.abs(sy));
        sx *= m; sy *= m;
      }
      const cx = Math.round(x0 + MS / 2 + sx), cy = Math.round(y0 + MS / 2 + sy);
      if (b.glyph) { text.draw(b.glyph, cx, cy - 2, 1, b.col, 'center'); continue; }
      hctx.fillStyle = '#05050c'; hctx.fillRect(cx - b.size + 0 - 1, cy - b.size - 1, b.size * 2 + 2, b.size * 2 + 2);
      hctx.fillStyle = b.col; hctx.fillRect(cx - b.size, cy - b.size, b.size * 2, b.size * 2);
    }
    const t = player.vehicle || player.human;
    const cx = x0 + MS / 2, cy = y0 + MS / 2;
    const [fx0, fy0] = rot(Math.sin(t.h), Math.cos(t.h));
    const fl = Math.hypot(fx0, fy0) || 1, ux = fx0 / fl, uy = fy0 / fl;
    const pts = [[ux * 4, uy * 4], [-ux * 3 - uy * 3, -uy * 3 + ux * 3], [-ux * 3 + uy * 3, -uy * 3 - ux * 3]].map(([a, b]) => [cx + a, cy + b]);
    hctx.fillStyle = '#fff';
    hctx.beginPath(); hctx.moveTo(pts[0][0], pts[0][1]); hctx.lineTo(pts[1][0], pts[1][1]); hctx.lineTo(pts[2][0], pts[2][1]); hctx.fill();
    text.draw('N', ...(() => { const [sx, sy] = rot(0, MS / 2 / k - 6); return [x0 + MS / 2 + sx, y0 + MS / 2 + sy - 2]; })(), 1, '#ff5a5a', 'center');
  }

  function drawFlightHud(v, vp, pad) {
    const agl = Math.max(0, v.y - (W.isWater(v.x, v.z) ? -0.6 : W.groundAt(v.x, v.z)));
    const x = LW - pad, y = LH - pad - 58;
    text.draw(`ALT ${Math.round(v.y)}M`, x, y, 1, '#fff', 'right');
    text.draw(`THR ${Math.round((v.thr || 0) * 100)}%`, x, y + 9, 1, '#c9c6e3', 'right');
    hctx.fillStyle = '#05050c'; hctx.fillRect(x - 41, y + 17, 42, 5);
    hctx.fillStyle = v.thr > 0.85 ? '#ff8c1a' : '#7dff5c'; hctx.fillRect(x - 40, y + 18, Math.round(40 * (v.thr || 0)), 3);
    if (v.spec.armed) text.draw(`GUNS  MSL ${player.cheats.ammo ? 'INF' : v.missiles}`, x, y + 25, 1, '#ffd23f', 'right');
    const flash = Math.floor(simTime * 4) % 2;
    if (!v.grounded) {
      if ((v.spd || 0) < v.spec.vstall + 2) text.draw('STALL - SPEED UP', LW / 2, LH * 0.7, 2, flash ? '#ff3b5c' : '#fff', 'center');
      else if (agl < 60 && v.vy < -12) text.draw('PULL UP', LW / 2, LH * 0.7, 2, flash ? '#ff3b5c' : '#fff', 'center');
    } else if ((v.spd || 0) < -0.1) {
      text.draw('REVERSE', LW / 2, LH - 46, 1, '#ffd23f', 'center');
    } else if ((v.spd || 0) < 1 && (v.thr || 0) === 0) {
      text.draw('W THROTTLE  -  S REVERSE  -  SPACE PULL UP  -  A D BANK', LW / 2, LH - 46, 1, '#c9c6e3', 'center');
    }
    if (v.spec.armed) {
      const t = missileLock(v);
      if (t) {
        const px = vp[0] * t.x + vp[4] * (t.y + 1) + vp[8] * t.z + vp[12], py = vp[1] * t.x + vp[5] * (t.y + 1) + vp[9] * t.z + vp[13], pw = vp[3] * t.x + vp[7] * (t.y + 1) + vp[11] * t.z + vp[15];
        if (pw > 0.1) {
          const sx = Math.round((px / pw * 0.5 + 0.5) * LW), sy = Math.round((1 - (py / pw * 0.5 + 0.5)) * LH);
          hctx.strokeStyle = flash ? '#ff3b5c' : '#ffd23f'; hctx.lineWidth = 1;
          hctx.strokeRect(sx - 8.5, sy - 8.5, 17, 17);
          text.draw('LOCK', sx, sy + 11, 1, '#ff3b5c', 'center');
        }
      }
      const r = noseRay(v), aim = rayHit(r.ox, r.oy, r.oz, r.fx, r.fy, r.fz, 450, v);
      const px = vp[0] * aim.x + vp[4] * aim.y + vp[8] * aim.z + vp[12], py = vp[1] * aim.x + vp[5] * aim.y + vp[9] * aim.z + vp[13], pw = vp[3] * aim.x + vp[7] * aim.y + vp[11] * aim.z + vp[15];
      if (pw > 0.1) {
        const cx = Math.round((px / pw * 0.5 + 0.5) * LW), cy = Math.round((1 - (py / pw * 0.5 + 0.5)) * LH);
        hctx.fillStyle = '#05050c'; hctx.fillRect(cx - 5, cy - 1, 11, 3); hctx.fillRect(cx - 1, cy - 5, 3, 11);
        hctx.fillStyle = aim.kind === 'vehicle' || aim.kind === 'human' ? '#ff3b5c' : '#7dff5c';
        hctx.fillRect(cx - 4, cy, 3, 1); hctx.fillRect(cx + 2, cy, 3, 1); hctx.fillRect(cx, cy - 4, 1, 3); hctx.fillRect(cx, cy + 2, 1, 3);
      }
    }
  }

  function navInfo() {
    const v = player.vehicle;
    if (!v || v.dead || seq || !gps || gps.length < 2) return null;
    const pos = { x: v.x, z: v.z };
    const dest = gps[gps.length - 1];
    const toDest = dist2(dest, pos);
    if (toDest < 40) return { kind: 'arrive', dist: toDest };
    if (v.spec.air || gps.length === 2) return { kind: 'bearing', ang: wrapAngle(Math.atan2(dest.x - pos.x, dest.z - pos.z) - v.h), dist: toDest };
    const nodes = gps.slice(1, -1);
    let onSeg = -1, onT = 0, bestOff = 30;
    for (let k = 0; k + 1 < nodes.length && k < 8; k++) {
      const a = nodes[k], b = nodes[k + 1];
      const sx = b.x - a.x, sz = b.z - a.z, L = Math.hypot(sx, sz) || 1;
      const t = ((pos.x - a.x) * sx + (pos.z - a.z) * sz) / L;
      const tc = clamp(t, 0, L);
      const off = Math.hypot(pos.x - (a.x + (sx / L) * tc), pos.z - (a.z + (sz / L) * tc));
      if (off < bestOff) { bestOff = off; onSeg = k; onT = t; }
    }
    if (onSeg >= 0) nodes.splice(0, onT > 0 ? onSeg + 1 : onSeg);
    if (!nodes.length) return { kind: 'straight', dist: toDest };
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const n0 = nodes[0], d0 = dist2(n0, pos);
    if (d0 > 20 && ((n0.x - pos.x) * fx + (n0.z - pos.z) * fz) / d0 < -0.3) return { kind: 'around', dist: d0 };
    let acc = d0;
    for (let i = 0; i < nodes.length; i++) {
      const p = nodes[i];
      const prev = i === 0 ? (d0 > 12 ? pos : null) : nodes[i - 1];
      const inx = prev ? p.x - prev.x : fx, inz = prev ? p.z - prev.z : fz;
      const next = i + 1 < nodes.length ? nodes[i + 1] : dist2(dest, p) > 40 ? dest : null;
      if (i > 0) acc += dist2(p, nodes[i - 1]);
      if (!next) break;
      const ox = next.x - p.x, oz = next.z - p.z;
      const ang = Math.atan2(inx * oz - inz * ox, inx * ox + inz * oz);
      if (Math.abs(ang) > 2.6) return { kind: 'uturn', dist: acc };
      if (Math.abs(ang) > 0.45) return { kind: ang < 0 ? 'left' : 'right', dist: acc };
    }
    return { kind: 'straight', dist: toDest };
  }

  const NAV_SHAPES = {
    straight: [[[6, 15], [6, 6], [3, 6], [8, 1], [13, 6], [10, 6], [10, 15]]],
    right: [[[3, 15], [3, 7], [10, 7], [10, 3], [15, 9], [10, 15], [10, 11], [7, 11], [7, 15]]],
    uturn: [[[2, 15], [2, 4], [4, 2], [10, 2], [12, 4], [12, 9], [15, 9], [10, 15], [5, 9], [8, 9], [8, 6], [6, 6], [6, 15]]],
    arrive: [[[3, 15], [3, 1], [14, 4], [6, 8], [6, 15]]],
  };
  function navIcon(kind, x, y, col, ang = 0) {
    const shape = kind === 'left' ? NAV_SHAPES.right.map((poly) => poly.map(([a, b]) => [16 - a, b])) : kind === 'bearing' || kind === 'around' ? NAV_SHAPES.straight : NAV_SHAPES[kind] || NAV_SHAPES.straight;
    const rot = kind === 'bearing' ? -ang : kind === 'around' ? Math.PI : 0;
    const c = Math.cos(rot), s = Math.sin(rot);
    const tr = ([a, b]) => [x + 8 + (a - 8) * c - (b - 8) * s, y + 8 + (a - 8) * s + (b - 8) * c];
    for (const [fill, grow] of [['#05050c', 1.25], [col, 1]]) {
      hctx.fillStyle = fill;
      for (const poly of shape) {
        hctx.beginPath();
        poly.forEach((p, i) => { const [px, py] = tr([8 + (p[0] - 8) * grow, 8 + (p[1] - 8) * grow]); if (i) hctx.lineTo(px, py); else hctx.moveTo(px, py); });
        hctx.closePath(); hctx.fill();
      }
    }
  }
  const fmtDist = (d) => (d >= 1000 ? `${(d / 1000).toFixed(1)}KM` : `${Math.max(10, Math.round(d / 10) * 10)}M`);
  function drawNav(y) {
    const nav = navInfo();
    if (!nav) return;
    const LABEL = { left: 'TURN LEFT', right: 'TURN RIGHT', uturn: 'U-TURN', around: 'TURN AROUND', straight: 'STRAIGHT ON', arrive: 'ARRIVING', bearing: 'HEAD THIS WAY' };
    const base = mission ? (mission.type === 'race' ? '#29d8ff' : '#ffd23f') : '#d67dff';
    const soon = (nav.kind === 'left' || nav.kind === 'right' || nav.kind === 'uturn') && nav.dist < 60;
    const col = soon && Math.floor(simTime * 4) % 2 ? '#fff' : base;
    const label = LABEL[nav.kind], dist = nav.kind === 'arrive' ? '' : fmtDist(nav.dist);
    const w = Math.max(text.width(label, 1), text.width(dist, 2)) + 30;
    const x = Math.round(LW / 2 - w / 2);
    hctx.fillStyle = 'rgba(5,5,12,0.62)'; hctx.fillRect(x, y, w, 22);
    hctx.fillStyle = base; hctx.fillRect(x, y, 2, 22);
    navIcon(nav.kind, x + 5, y + 3, col, nav.ang);
    text.draw(label, x + 26, y + 3, 1, col);
    if (dist) text.draw(dist, x + 26, y + 10, 2, '#fff');
  }

  function drawFullMap() {
    hctx.fillStyle = 'rgba(5,5,12,0.85)';
    hctx.fillRect(0, 0, LW, LH);
    const k = Math.min((LW - 20) / MAP_W, (LH - 30) / MAP_H);
    const mw = MAP_W * k, mh = MAP_H * k;
    const x0 = Math.round((LW - mw) / 2), y0 = 18;
    hctx.imageSmoothingEnabled = false;
    hctx.drawImage(mapCanvas, x0, y0, mw, mh);
    const toS = (x, z) => [x0 + (MAP_W - x) * k, y0 + (MAP_H - z) * k];
    if (gps && gps.length > 1) {
      hctx.strokeStyle = mission ? '#ffd23f' : '#d67dff';
      hctx.lineWidth = 1;
      hctx.beginPath();
      gps.forEach((p, i) => { const [sx, sy] = toS(p.x, p.z); if (i) hctx.lineTo(sx, sy); else hctx.moveTo(sx, sy); });
      hctx.stroke();
    }
    for (const b of blips()) {
      const [sx, sy] = toS(b.x, b.z);
      if (b.glyph) text.draw(b.glyph, sx, sy - 2, 1, b.col, 'center');
      else { hctx.fillStyle = b.col; hctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 3, 3); }
    }
    for (const pk of P.packages) if (pkgSet.has(pk.id)) { const [sx, sy] = toS(pk.x, pk.z); hctx.fillStyle = '#7dff5c'; hctx.fillRect(Math.round(sx), Math.round(sy), 1, 1); }
    const pos = ppos();
    const [px, py] = toS(pos.x, pos.z);
    if (Math.floor(simTime * 3) % 2) { hctx.fillStyle = '#fff'; hctx.fillRect(Math.round(px) - 2, Math.round(py) - 2, 5, 5); }
    hctx.fillStyle = '#ff3b5c'; hctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 3, 3);
    text.draw('PIXEL CITY  -  CLICK TO SET A WAYPOINT  -  M TO CLOSE', LW / 2, 6, 1, '#fff', 'center');
    text.draw('$ JOB  R RACE  P PAINT  + HOSPITAL  * POLICE  A AIRPORT  X ARMY BASE', LW / 2, LH - 9, 1, '#c9c6e3', 'center');
    drawFullMap.rect = { x0, y0, k, mw, mh };
  }

  function star(x, y, filled, col) {
    const rows = ['00100', '01110', '11111', '01110', '01010'];
    rows.forEach((r, j) => { for (let i = 0; i < 5; i++) if (r[i] === '1') { hctx.fillStyle = '#05050c'; hctx.fillRect(x + i - 1, y + j - 1, 3, 3); } });
    rows.forEach((r, j) => { for (let i = 0; i < 5; i++) if (r[i] === '1') { hctx.fillStyle = filled ? col : '#3a3a48'; hctx.fillRect(x + i, y + j, 1, 1); } });
  }

  function drawHud(vp) {
    hctx.clearRect(0, 0, LW, LH);
    if (player.hero.on && player.hero.slomo) { hctx.fillStyle = timeScale() === 0 ? 'rgba(60, 60, 80, 0.28)' : `rgba(40, 70, 150, ${(0.2 * (1 - timeScale())).toFixed(3)})`; hctx.fillRect(0, 0, LW, LH); hctx.strokeStyle = 'rgba(120, 170, 255, 0.35)'; hctx.lineWidth = 3; hctx.strokeRect(1.5, 1.5, LW - 3, LH - 3); }
    const pad = 6;
    if (player.wbFlash && uiTime - player.wbFlash < 0.8) { hctx.fillStyle = `rgba(110,255,90,${(0.7 * (1 - (uiTime - player.wbFlash) / 0.8)).toFixed(3)})`; hctx.fillRect(0, 0, LW, LH); }
    if (player.waybig) { text.draw('WAY BIG', 6, 46, 1, '#7dff5c'); text.draw('LMB COSMIC RAY   RMB AIM   SHIFT RUN', LW / 2, LH - 22, 1, '#c9c6e3', 'center'); }
    if (player.nude && genderMode !== 'female' && !player.vehicle && !seq && !player.waybig) text.draw(player.peeing ? (player.hero.on ? 'FIRE HOSE!' : 'PEEING...') : 'HOLD U: PEE', LW / 2, LH - (player.hero.on ? 60 : 22), 1, '#ffd23f', 'center');
    const hh = Math.floor(clock), mm = Math.floor((clock % 1) * 60);
    text.draw(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, LW - pad, pad, 2, '#fff', 'right');
    text.draw(`$${money.toLocaleString('en-US')}`, LW - pad, pad + 14, 2, '#7dff5c', 'right');
    const flash = !player.seen && player.wanted > 0 && Math.floor(simTime * 3) % 2;
    for (let s = 0; s < 5; s++) star(LW - pad - 5 - (4 - s) * 8, pad + 29, s < player.wanted && !flash, '#ffd23f');
    text.draw(`PKG ${pkgSet.size}/${P.packages.length}  STUNT ${stuntSet.size}/${W.ramps.length}`, LW - pad, pad + 38, 1, '#c9c6e3', 'right');
    const cw = WBY[player.cur], cst = player.weapons[player.cur] || { clip: 0, ammo: 0 };
    const wy = pad + 48;
    text.draw(cw.name, LW - pad, wy, 2, '#fff', 'right');
    if (!cw.melee) text.draw(player.reload > 0 ? 'RELOADING' : `${cst.clip} / ${player.cheats.ammo ? 'INF' : cst.ammo}`, LW - pad, wy + 13, 1, player.reload > 0 ? '#ffd23f' : cst.clip === 0 ? '#ff5a5a' : '#c9c6e3', 'right');
    const badges = player.cheats.god ? ['GOD MODE'] : [player.cheats.health && 'INVINCIBLE', player.cheats.ammo && 'INF AMMO', player.cheats.nobust && 'NO BUST'].filter(Boolean);
    if (player.cheats.nolaw) badges.push('NO WANTED');
    badges.forEach((b, i) => text.draw(b, LW - pad, wy + 22 + i * 8, 1, '#ff6bd6', 'right'));
    if (uiTime < weaponShow) {
      const owned = WEAPONS.filter((w) => player.weapons[w.id]);
      const labels = owned.map((w) => `${WBY[w.id].slot} ${w.name}`);
      const total = labels.reduce((s2, l) => s2 + text.width(l, 1) + 8, -8);
      let x = Math.round(LW / 2 - total / 2);
      const y = LH - 50;
      hctx.fillStyle = 'rgba(5,5,12,0.6)'; hctx.fillRect(x - 4, y - 3, total + 8, 11);
      owned.forEach((w, i) => { text.draw(labels[i], x, y, 1, w.id === player.cur ? '#ffd23f' : '#8f8ba8'); x += text.width(labels[i], 1) + 8; });
    }
    if (!player.vehicle && !seq) {
      if (scoped()) {
        const cx = LW / 2, cy = LH / 2, r = Math.round(Math.min(LW, LH) * 0.46);
        hctx.fillStyle = '#020204';
        hctx.beginPath(); hctx.rect(0, 0, LW, LH); hctx.arc(cx, cy, r, 0, Math.PI * 2, true); hctx.fill();
        hctx.strokeStyle = '#3a3a44'; hctx.lineWidth = 2; hctx.beginPath(); hctx.arc(cx, cy, r, 0, Math.PI * 2); hctx.stroke();
        hctx.fillStyle = '#05050c';
        hctx.fillRect(Math.round(cx - r), Math.round(cy), r - 6, 1); hctx.fillRect(Math.round(cx + 6), Math.round(cy), r - 6, 1);
        hctx.fillRect(Math.round(cx), Math.round(cy - r), 1, r - 6); hctx.fillRect(Math.round(cx), Math.round(cy + 6), 1, r - 6);
        for (let k = 1; k <= 4; k++) { hctx.fillRect(Math.round(cx - 2), Math.round(cy + k * 8), 5, 1); hctx.fillRect(Math.round(cx + k * 8), Math.round(cy - 2), 1, 5); hctx.fillRect(Math.round(cx - k * 8), Math.round(cy - 2), 1, 5); }
        hctx.fillStyle = '#ff3b5c'; hctx.fillRect(Math.round(cx), Math.round(cy), 1, 1);
        const r2 = camRay(), hit = rayHit(r2.ox + r2.dx * 0.3, r2.oy + r2.dy * 0.3, r2.oz + r2.dz * 0.3, r2.dx, r2.dy, r2.dz, cw.range, player.human);
        text.draw(hit.kind ? `${Math.round(hit.t)}M` : '---', Math.round(cx + r * 0.55), Math.round(cy + r * 0.55), 1, hit.kind === 'human' ? '#ff3b5c' : '#c9c6e3');
      } else if (player.aiming || player.waybig) {
        const cx = Math.round(LW / 2), cy = Math.round(LH / 2);
        hctx.fillStyle = '#05050c';
        hctx.fillRect(cx - 6, cy - 1, 13, 3); hctx.fillRect(cx - 1, cy - 6, 3, 13);
        hctx.fillStyle = '#fff';
        hctx.fillRect(cx - 5, cy, 4, 1); hctx.fillRect(cx + 2, cy, 4, 1); hctx.fillRect(cx, cy - 5, 1, 4); hctx.fillRect(cx, cy + 2, 1, 4);
      } else if (!cw.melee && !player.human.swim && player.human.state !== 'down') {
        const toScreen = (wx, wy2, wz) => {
          const px = vp[0] * wx + vp[4] * wy2 + vp[8] * wz + vp[12], py = vp[1] * wx + vp[5] * wy2 + vp[9] * wz + vp[13], pw = vp[3] * wx + vp[7] * wy2 + vp[11] * wz + vp[15];
          return pw > 0.1 ? [Math.round((px / pw * 0.5 + 0.5) * LW), Math.round((1 - (py / pw * 0.5 + 0.5)) * LH)] : null;
        };
        const t = autoTarget(cw);
        if (t) {
          const c = bodyPoint(t);
          const sc = toScreen(c.x, t.state === 'down' ? t.y + 0.3 : t.y + 1.1, c.z);
          if (sc) {
            const [sx, sy] = sc;
            hctx.fillStyle = '#ff3b5c';
            for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hctx.fillRect(sx + ax * 6 - (ax > 0 ? 2 : 0), sy + ay * 8, 3, 1); hctx.fillRect(sx + ax * 6, sy + ay * 8 - (ay > 0 ? 2 : 0), 1, 3); }
          }
        }
        const h = player.human;
        const ox = h.x + Math.sin(h.h) * 0.6, oy = h.y + 1.45, oz = h.z + Math.cos(h.h) * 0.6;
        const [ax, ay, az] = aimDirection(cw, ox, oy, oz);
        const hit = rayHit(ox, oy, oz, ax, ay, az, Math.min(cw.range, 80), h);
        const sc = toScreen(hit.x, hit.y, hit.z);
        if (sc) {
          const [cx, cy] = sc;
          hctx.fillStyle = '#05050c';
          hctx.fillRect(cx - 5, cy - 1, 11, 3); hctx.fillRect(cx - 1, cy - 5, 3, 11);
          hctx.fillStyle = t || hit.kind === 'human' ? '#ff3b5c' : '#fff';
          hctx.fillRect(cx - 4, cy, 3, 1); hctx.fillRect(cx + 2, cy, 3, 1); hctx.fillRect(cx, cy - 4, 1, 3); hctx.fillRect(cx, cy + 2, 1, 3);
        }
      }
    }

    hctx.fillStyle = '#05050c'; hctx.fillRect(pad - 1, pad - 1, 52, 6);
    hctx.fillStyle = '#ff3b5c'; hctx.fillRect(pad, pad, Math.round(50 * clamp(player.hp / 100, 0, 1)), 4);
    text.draw('HEALTH', pad, pad + 6, 1, '#ff8c9c');
    if (player.vehicle) {
      const v = player.vehicle;
      const r = clamp(v.health / v.spec.hp, 0, 1);
      hctx.fillStyle = '#05050c'; hctx.fillRect(pad - 1, pad + 14, 52, 6);
      hctx.fillStyle = r > 0.35 ? '#ffd23f' : '#ff8c1a'; hctx.fillRect(pad, pad + 15, Math.round(50 * r), 4);
      text.draw(v.spec.name, pad, pad + 21, 1, '#ffd23f');
      text.draw(Math.round(Math.abs(v.vf) * 3.6), LW - pad - 18, LH - pad - 19, 3, '#fff', 'right');
      text.draw('KM/H', LW - pad, LH - pad - 5, 1, '#ffd23f', 'right');
      if (v.spec.air) drawFlightHud(v, vp, pad);
    }

    if (mission) {
      if (mission.type === 'courier') {
        const d = Math.round(dist2(mission.dest, ppos()));
        text.draw(`DELIVER  ${fmt(Math.max(0, mission.timeLeft))}  ${d}M  $${mission.reward}`, LW / 2, pad, 2, mission.timeLeft < 15 && Math.floor(simTime * 3) % 2 ? '#ff5a5a' : '#ffd23f', 'center');
      } else {
        text.draw(`RACE  CP ${mission.idx + 1}/${mission.cps.length}  ${fmt(mission.time)} / ${fmt(mission.limit)}`, LW / 2, pad, 2, '#29d8ff', 'center');
      }
    } else if (waypoint) {
      text.draw(`WAYPOINT ${Math.round(dist2(waypoint, ppos()))}M`, LW / 2, pad, 1, '#d67dff', 'center');
    }
    drawNav(mission ? pad + 15 : pad + 9);

    if (!player.vehicle && !seq) {
      const h = player.human;
      let near = null;
      for (const v of vehicles) if (!v.dead && v.sinking === 0 && dist2(v, h) < Math.max(3.4, v.spec.len / 2 + 1.6)) { near = v; break; }
      if (h.chute) text.draw('F  CUT AWAY PARACHUTE', LW / 2, LH - 34, 1, '#ffd23f', 'center');
      else if (canDeploy()) text.draw('F  OPEN PARACHUTE', LW / 2, LH - 34, 1, Math.floor(simTime * 4) % 2 ? '#ff3b5c' : '#fff', 'center');
      else if (near) text.draw(near.driver === 'npc' || near.driver === 'cop' ? `F  STEAL ${near.spec.name}` : `F  ENTER ${near.spec.name}`, LW / 2, LH - 34, 1, '#fff', 'center');
    } else if (player.vehicle && !seq) {
      const pv = player.vehicle;
      if (pv.spec.air && !pv.grounded) text.draw('F  BAIL OUT', LW / 2, LH - 34, 1, '#c9c6e3', 'center');
      else if (Math.abs(pv.vf) < 3) text.draw('F  GET OUT', LW / 2, LH - 34, 1, '#c9c6e3', 'center');
    }

    if (heatZones.length) {
      const pp = ppos(), Z = inHeat(pp.x, pp.z), left = Math.max(...heatZones.map((q) => q.until)) - uiTime;
      if (Z) { hctx.fillStyle = `rgba(255,90,20,${(0.1 + 0.04 * Math.sin(uiTime * 5)).toFixed(3)})`; hctx.fillRect(0, 0, LW, LH); }
      text.draw(`HEAT ZONE ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}${Z ? '  - YOU ARE INSIDE' : ''}`, LW / 2, 6, 1, '#ff7a2e', 'center');
    }
    if (player.arrest && !seq) {
      const A = player.arrest, bw = 110, bx = Math.round(LW / 2 - bw / 2), by = Math.round(LH * 0.7);
      hctx.fillStyle = '#05050c'; hctx.fillRect(bx - 1, by - 1, bw + 2, 12);
      hctx.fillStyle = '#5a8cff'; hctx.fillRect(bx, by, Math.round(bw * clamp(A.t / A.need, 0, 1)), 4);
      hctx.fillStyle = '#7dff5c'; hctx.fillRect(bx, by + 6, Math.round(bw * clamp(A.free, 0, 1)), 4);
      text.draw('BEING ARRESTED', LW / 2, by - 9, 1, '#5ab4ff', 'center');
      text.draw('MASH E / CLICK TO BREAK FREE', LW / 2, by + 14, 1, Math.floor(uiTime * 6) % 2 ? '#fff' : '#7dff5c', 'center');
    } else if (player.vehicle && player.bust > 0.2 && !seq) text.draw('BOXED IN BY POLICE', LW / 2, LH * 0.7, 1, '#5ab4ff', 'center');
    else if (player.vehicle && player.vehicle.spec.tank && !seq) { const rl = (player.vehicle.gunAt || 0) - uiTime; text.draw(rl > 0 ? `RELOADING ${rl.toFixed(1)}` : 'MAIN GUN READY  -  CLICK TO FIRE   MOUSE AIMS TURRET', LW / 2, LH - 12, 1, rl > 0 ? '#8f8ba8' : '#7dff5c', 'center'); }
    else if (!player.vehicle && !seq && !player.hero.on && !player.waybig && WBY[player.cur] && WBY[player.cur].melee && player.human.state !== 'down') {
      text.draw(player.guard ? 'GUARD UP  -  ATTACK TO SHOVE' : 'RMB/B GUARD   SHIFT+ATK RUSH   S+ATK SPIN   JUMP+ATK', LW / 2, LH - 12, 1, player.guard ? '#7dff5c' : '#8f8ba8', 'center');
    }
    for (const m of msgs) if (uiTime < m.until) text.draw(m.text, LW / 2, LH * m.y, m.size, m.col, 'center');
    msgs = msgs.filter((m) => uiTime < m.until);
    if (uiTime < zoneShow.until) text.draw(zoneShow.text, LW - pad, LH - (player.vehicle ? 44 : 14), 2, '#fff', 'right');

    drawNetHud(vp, pad);
    if (player.hero.on && !seq) {
      const H = player.hero;
      text.draw(`HERO${H.capsGrab ? '  GRAB' : ''}${H.superJump ? '  SUPERJUMP' : ''}${H.ultra ? '  ULTRASPEED' : H.fast ? '  SUPERSPEED' : ''}${H.slomo ? `  ${H.slowLvl === 4 ? 'TIME STOPPED' : `SLOW-MO X${timeScale()}`}` : ''}  ${H.laserMode === 'spin' ? ((H.spinReadyAt || 0) > uiTime ? 'SPIN RECHARGING' : 'SPIN LASER') : H.laserMode === 'flare' ? ((H.flareReadyAt || 0) > uiTime ? 'FLARE RECHARGING' : 'SOLAR FLARE') : H.laserMode === 'slicer' ? 'SLICER' : 'BURN'}`, pad, pad + (player.vehicle ? 38 : 23), 1, H.fast || H.slomo ? '#ff6bd6' : '#29d8ff');
      if (!player.vehicle && !mapOpen) {
        const airborne = H.fly || H.jumping || (!player.human.grounded && !player.human.swim);
        text.draw(`${airborne ? 'G SLAM' : 'HOLD G JUMP'}   X ${!H.fast ? 'SUPERSPEED' : !H.ultra ? 'ULTRASPEED' : 'NORMAL SPEED'}   ${H.laserMode === 'spin' ? 'Z/RMB SPIN LASER' : H.laserMode === 'flare' ? 'RMB SOLAR FLARE' : 'Z LASER'}   TAB ${H.laserMode === 'slicer' ? 'FLARE' : H.laserMode === 'flare' ? 'SPIN' : H.laserMode === 'spin' ? 'BURN' : 'SLICER'}   T ${['SLOW X0.5', 'SLOW X0.25', 'SLOW X0.1', 'STOP TIME', 'NORMAL TIME'][H.slowLvl || 0]}   . ${H.superJump ? 'JUMP' : 'SUPERJUMP'}`, LW / 2, LH - 22, 1, '#c9c6e3', 'center');
        if (H.capsGrab) {
          if (carrying()) text.draw(`CARRYING:  LMB THROW   ${(H.carry.v.crush || 0) >= 1 ? 'CRUSHED' : 'RMB CRUSH'}`, LW / 2, LH - 31, 1, '#ffd23f', 'center');
          else if (grabbing()) text.draw(`GRAB:  LMB THROW   ${grabbing().neckSnapped ? 'NECK SNAPPED' : H.grab.choke ? 'RMB STOP CHOKE' : 'RMB CHOKE'}   Z BURN HEAD`, LW / 2, LH - 31, 1, '#ffd23f', 'center');
          else {
            const t = grabTarget(), isV = t && t.kind === 'vehicle';
            text.draw(t ? (isV ? 'LMB PICK UP VEHICLE' : 'LMB GRAB BY THE NECK') : 'GRAB MODE: AIM AT SOMEONE OR A VEHICLE', LW / 2, LH - 31, 1, t ? '#ffd23f' : '#c9c6e3', 'center');
            if (t) {
              const ty = t.y + (isV ? t.spec.hgt / 2 : 1.2);
              const px = vp[0] * t.x + vp[4] * ty + vp[8] * t.z + vp[12], py = vp[1] * t.x + vp[5] * ty + vp[9] * t.z + vp[13], pw = vp[3] * t.x + vp[7] * ty + vp[11] * t.z + vp[15];
              if (pw > 0.1) { const sx = Math.round((px / pw * 0.5 + 0.5) * LW), sy = Math.round((1 - (py / pw * 0.5 + 0.5)) * LH); hctx.fillStyle = '#ffd23f'; const bw2 = isV ? 14 : 7, bh2 = isV ? 9 : 10; for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hctx.fillRect(sx + ax * bw2 - (ax > 0 ? 2 : 0), sy + ay * bh2, 3, 1); hctx.fillRect(sx + ax * bw2, sy + ay * bh2 - (ay > 0 ? 2 : 0), 1, 3); } }
            }
          }
        }
        if (H.mach > 0.25) text.draw(`MACH ${H.mach.toFixed(2)}`, LW / 2, LH - 50, 1, H.supersonic ? (Math.floor(simTime * 8) % 2 ? '#ff6bd6' : '#fff') : '#c9c6e3', 'center');
        if (H.flareFlash && uiTime - H.flareFlash < 0.7) { hctx.fillStyle = `rgba(255,40,10,${(0.6 * (1 - (uiTime - H.flareFlash) / 0.7)).toFixed(3)})`; hctx.fillRect(0, 0, LW, LH); }
        for (const w of flares) { const dc = Math.hypot(cam.x - w.x, cam.y - w.y, cam.z - w.z); if (Math.abs(dc - w.r) < 40 && w.r < FLARE_R) { hctx.fillStyle = `rgba(255,30,10,${(0.35 * (1 - Math.abs(dc - w.r) / 40)).toFixed(3)})`; hctx.fillRect(0, 0, LW, LH); } }
        if (H.boomFlash && uiTime - H.boomFlash < 0.2) { hctx.fillStyle = `rgba(255,255,255,${(0.55 * (1 - (uiTime - H.boomFlash) / 0.2)).toFixed(3)})`; hctx.fillRect(0, 0, LW, LH); }
        if (H.charging) {
          const k = H.charge / CHARGE_MAX, bw = 70, bx = Math.round(LW / 2 - bw / 2), by = LH - 40;
          hctx.fillStyle = '#05050c'; hctx.fillRect(bx - 1, by - 1, bw + 2, 6);
          hctx.fillStyle = k >= 1 ? (Math.floor(simTime * 8) % 2 ? '#fff' : '#ff3b5c') : '#29d8ff'; hctx.fillRect(bx, by, Math.round(bw * k), 4);
          text.draw(H.over > 0 && cracks.some((c) => c.active) ? 'GROUND CRACKING' : `JUMP ${Math.round(jumpHeight(H.charge))}M`, LW / 2, by - 9, 1, H.over > 0 && cracks.some((c) => c.active) ? (Math.floor(simTime * 10) % 2 ? '#ffd23f' : '#fff') : '#fff', 'center');
        }
        if (WBY[player.cur].melee || H.laser || H.capsGrab) {
          const end = H.laser && H.beamEnd ? H.beamEnd : (() => { const t = laserTrace().hit; return [t.x, t.y, t.z]; })();
          const px = vp[0] * end[0] + vp[4] * end[1] + vp[8] * end[2] + vp[12], py = vp[1] * end[0] + vp[5] * end[1] + vp[9] * end[2] + vp[13], pw = vp[3] * end[0] + vp[7] * end[1] + vp[11] * end[2] + vp[15];
          if (pw > 0.1) {
            const cx = Math.round((px / pw * 0.5 + 0.5) * LW), cy = Math.round((1 - (py / pw * 0.5 + 0.5)) * LH);
            hctx.fillStyle = '#05050c'; hctx.fillRect(cx - 5, cy - 1, 11, 3); hctx.fillRect(cx - 1, cy - 5, 3, 11);
            hctx.fillStyle = H.laser ? '#ff3b5c' : '#fff';
            hctx.fillRect(cx - 4, cy, 3, 1); hctx.fillRect(cx + 2, cy, 3, 1); hctx.fillRect(cx, cy - 4, 1, 3); hctx.fillRect(cx, cy + 2, 1, 3);
          }
        }
      }
    }
    drawMinimap();
    if (mapOpen) drawFullMap();
    if (seq) {
      hctx.fillStyle = `rgba(0,0,0,${clamp(1 - seq.t / 3.2, 0, 0.6)})`;
      hctx.fillRect(0, 0, LW, LH);
      text.draw(seq.kind, LW / 2, LH * 0.42, 6, seq.kind === 'BUSTED' ? '#5a8cff' : '#ff3b5c', 'center');
    }
  }

  const GUN_SOUNDS = {
    pistol: { cut: 4200, dur: 0.17, nv: 0.55, f0: 230, f1: 60, bd: 0.09, bv: 0.65, crack: 0.4 },
    smg: { cut: 5200, dur: 0.09, nv: 0.38, f0: 270, f1: 95, bd: 0.05, bv: 0.42, crack: 0.28 },
    shotgun: { cut: 2600, dur: 0.42, nv: 0.75, f0: 140, f1: 38, bd: 0.2, bv: 0.95, crack: 0.35, echo: 0.12 },
    rifle: { cut: 6200, dur: 0.15, nv: 0.48, f0: 205, f1: 55, bd: 0.08, bv: 0.5, crack: 0.55 },
    sniper: { cut: 7500, dur: 0.5, nv: 0.8, f0: 165, f1: 34, bd: 0.24, bv: 0.95, crack: 0.75, echo: 0.2 },
    cannon: { cut: 3200, dur: 0.08, nv: 0.42, f0: 125, f1: 48, bd: 0.07, bv: 0.6, crack: 0.2 },
  };
  function synthGun(ac, dest, noise, p, vol, t) {
    const out = ac.createGain(); out.gain.value = vol; out.connect(dest);
    const n = ac.createBufferSource(); n.buffer = noise;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(p.cut, t); lp.frequency.exponentialRampToValueAtTime(Math.max(180, p.cut * 0.12), t + p.dur);
    const ng = ac.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(p.nv, t + 0.002); ng.gain.exponentialRampToValueAtTime(0.0005, t + p.dur);
    n.connect(lp); lp.connect(ng); ng.connect(out);
    n.start(t, Math.random() * 0.5); n.stop(t + p.dur + 0.05);
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(p.f0, t); o.frequency.exponentialRampToValueAtTime(p.f1, t + p.bd);
    const og = ac.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(p.bv, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0005, t + p.bd);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + p.bd + 0.03);
    if (p.crack) {
      const c = ac.createBufferSource(); c.buffer = noise;
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2800;
      const cg = ac.createGain(); cg.gain.setValueAtTime(p.crack, t); cg.gain.exponentialRampToValueAtTime(0.0005, t + 0.025);
      c.connect(hp); hp.connect(cg); cg.connect(out); c.start(t, Math.random() * 0.5); c.stop(t + 0.04);
    }
    if (p.echo) {
      const d = ac.createDelay(1); d.delayTime.value = p.echo;
      const fb = ac.createGain(); fb.gain.setValueAtTime(0.38, t); fb.gain.setValueAtTime(0.38, t + 1); fb.gain.linearRampToValueAtTime(0, t + 1.6);
      const elp = ac.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 1300;
      ng.connect(d); og.connect(d); d.connect(elp); elp.connect(fb); fb.connect(d);
      const eg = ac.createGain(); eg.gain.value = 0.55; elp.connect(eg); eg.connect(out);
    }
  }
  function synthWhoosh(ac, dest, noise, vol, t) {
    const out = ac.createGain(); out.gain.value = vol; out.connect(dest);
    const n = ac.createBufferSource(); n.buffer = noise; n.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.35); bp.frequency.exponentialRampToValueAtTime(700, t + 0.75);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.7, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.85);
    synthGun(ac, out, noise, { cut: 1800, dur: 0.2, nv: 0.5, f0: 110, f1: 45, bd: 0.14, bv: 0.7 }, 1, t);
  }
  function synthClick(ac, dest, vol, t) {
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.02);
    const g = ac.createGain(); g.gain.setValueAtTime(0.12 * vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.03);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.04);
  }
  function synthZap(ac, dest, noise, slicer, vol, t) {
    const out = ac.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(vol, t + 0.01); out.gain.exponentialRampToValueAtTime(0.0005, t + 0.16); out.connect(dest);
    const o = ac.createOscillator(); o.type = slicer ? 'sine' : 'sawtooth'; o.frequency.value = slicer ? 1500 : 95;
    const f = ac.createBiquadFilter(); f.type = slicer ? 'bandpass' : 'lowpass'; f.frequency.value = slicer ? 1500 : 900;
    o.connect(f); f.connect(out); o.start(t); o.stop(t + 0.18);
    const n = ac.createBufferSource(); n.buffer = noise; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = slicer ? 6000 : 2600; bp.Q.value = 3;
    const ng = ac.createGain(); ng.gain.value = 0.35; n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t, Math.random() * 0.5); n.stop(t + 0.18);
  }
  function makeLaserHum(ac, dest, noise) {
    const g = ac.createGain(); g.gain.value = 0; g.connect(dest);
    const burn = ac.createGain(); burn.gain.value = 1; burn.connect(g);
    const slic = ac.createGain(); slic.gain.value = 0; slic.connect(g);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 3; lp.connect(burn);
    for (const [f, type] of [[82, 'sawtooth'], [123.5, 'sawtooth'], [164, 'square']]) { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; const og = ac.createGain(); og.gain.value = type === 'square' ? 0.12 : 0.3; o.connect(og); og.connect(lp); o.start(); }
    const lfo = ac.createOscillator(); lfo.frequency.value = 9; const lfoG = ac.createGain(); lfoG.gain.value = 380; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
    const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; const nbp = ac.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = 2600; nbp.Q.value = 2.5;
    const ng = ac.createGain(); ng.gain.value = 0.22; n.connect(nbp); nbp.connect(ng); ng.connect(burn); n.start();
    const s1 = ac.createOscillator(); s1.type = 'sine'; s1.frequency.value = 1450;
    const vib = ac.createOscillator(); vib.frequency.value = 31; const vibG = ac.createGain(); vibG.gain.value = 55; vib.connect(vibG); vibG.connect(s1.frequency); vib.start();
    const s2 = ac.createOscillator(); s2.type = 'triangle'; s2.frequency.value = 2180;
    const sg1 = ac.createGain(); sg1.gain.value = 0.35; const sg2 = ac.createGain(); sg2.gain.value = 0.15;
    s1.connect(sg1); sg1.connect(slic); s2.connect(sg2); sg2.connect(slic); s1.start(); s2.start();
    const n2 = ac.createBufferSource(); n2.buffer = noise; n2.loop = true; const hp2 = ac.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 6500;
    const n2g = ac.createGain(); n2g.gain.value = 0.12; n2.connect(hp2); hp2.connect(n2g); n2g.connect(slic); n2.start();
    return { g, burn, slic };
  }

  let audio = null;
  let muted = false;
  function initAudio() {
    if (audio) { if (audio.ac.state === 'suspended') audio.ac.resume(); return; }
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 700;
      const eg = ac.createGain(); eg.gain.value = 0;
      const o1 = ac.createOscillator(); o1.type = 'sawtooth';
      const o2 = ac.createOscillator(); o2.type = 'square';
      o1.connect(filter); o2.connect(filter); filter.connect(eg); eg.connect(master);
      o1.start(); o2.start();
      const so = ac.createOscillator(); so.type = 'square';
      const sg = ac.createGain(); sg.gain.value = 0;
      so.connect(sg); sg.connect(master); so.start();
      const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const nd = noise.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      const hornO = ac.createOscillator(); hornO.type = 'square'; hornO.frequency.value = 330;
      const hornG = ac.createGain(); hornG.gain.value = 0;
      hornO.connect(hornG); hornG.connect(master); hornO.start();
      audio = { ac, master, o1, o2, filter, eg, so, sg, noise, hornG };
      audio.laser = makeLaserHum(ac, master, noise);
      { const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2; const lfo = ac.createOscillator(); lfo.frequency.value = 7; const lg = ac.createGain(); lg.gain.value = 600; lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
        const g = ac.createGain(); g.gain.value = 0; n.connect(bp); bp.connect(g); g.connect(master); n.start(); audio.pee = { g, bp }; }
    } catch { audio = null; }
  }
  function updateAudio() {
    if (!audio) return;
    const t = audio.ac.currentTime;
    audio.master.gain.setTargetAtTime(muted || paused ? 0 : 0.9, t, 0.05);
    if (audio.pee) {
      const on = !paused && player.peeing, strong = player.hero.on;
      audio.pee.g.gain.setTargetAtTime(on ? (strong ? 0.22 : 0.06) : 0, t, on ? 0.03 : 0.08);
      audio.pee.bp.Q.setTargetAtTime(strong ? 0.5 : 1.4, t, 0.05);
    }
    if (audio.laser) {
      const H = player.hero, on = !paused && ((H.on && (H.laser || !!(grabbing() && H.burnBeamEnd))) || !!(player.waybig && player.wbFire));
      const slicer = H.laserMode === 'slicer' && !grabbing();
      audio.laser.g.gain.setTargetAtTime(on ? 0.11 : 0, t, on ? 0.015 : 0.05);
      audio.laser.burn.gain.setTargetAtTime(slicer ? 0 : 1, t, 0.02);
      audio.laser.slic.gain.setTargetAtTime(slicer ? 1 : 0, t, 0.02);
    }
    const v = player.vehicle;
    if (v && !v.dead) {
      const sp = clamp(Math.abs(v.vf) / v.spec.maxF, 0, 1);
      const g = Math.min(3, Math.floor(sp * 4)), rpm = sp * 4 - g;
      const pitch = v.type === 'bike' ? 1.7 : v.type === 'van' ? 0.75 : v.type === 'sports' ? 1.2 : v.type === 'jet' ? 1.9 : v.type === 'airliner' ? 0.8 : v.type === 'prop' ? 1.3 : 1;
      const f = v.spec.air ? (40 + (v.thr || 0) * 80 + sp * 30) * pitch : (45 + rpm * 70 + g * 12 + (keys.KeyW || keys.ArrowUp ? 8 : 0)) * pitch;
      audio.o1.frequency.setTargetAtTime(f, t, 0.05); audio.o2.frequency.setTargetAtTime(f / 2, t, 0.05);
      audio.filter.frequency.setTargetAtTime(450 + sp * 1300, t, 0.08);
      audio.eg.gain.setTargetAtTime(0.035 + (keys.KeyW || keys.ArrowUp ? 0.02 : 0), t, 0.1);
    } else audio.eg.gain.setTargetAtTime(0, t, 0.1);
    let sd = Infinity;
    const p = ppos();
    for (const c of vehicles) if (c.siren) sd = Math.min(sd, dist2(c, p));
    const sv = sd < 200 ? 0.05 * (1 - sd / 200) : 0;
    audio.sg.gain.setTargetAtTime(sv, t, 0.1);
    audio.so.frequency.setTargetAtTime(Math.floor(t * 2.2) % 2 ? 720 : 960, t, 0.01);
    audio.hornG.gain.setTargetAtTime(player.vehicle && keys.KeyH ? 0.06 : 0, t, 0.02);
  }
  function sfx(kind, amount = 10) {
    if (!audio || muted) return;
    const ac = audio.ac, t = ac.currentTime;
    const vol = amount <= 1 ? Math.max(0.05, amount) : 1;
    if (GUN_SOUNDS[kind]) { synthGun(ac, audio.master, audio.noise, GUN_SOUNDS[kind], vol * 0.55, t); return; }
    if (kind === 'rocket') { synthWhoosh(ac, audio.master, audio.noise, vol * 0.5, t); return; }
    if (kind === 'empty') { synthClick(ac, audio.master, vol, t); return; }
    if (kind === 'flarecharge') {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.55);
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(4000, t + 0.55);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.62);
      o.connect(f); f.connect(g); g.connect(audio.master); o.start(t); o.stop(t + 0.65);
      return;
    }
    if (kind === 'flare') {
      synthGun(ac, audio.master, audio.noise, { cut: 2200, dur: 1.4, nv: 1, f0: 70, f1: 18, bd: 1.1, bv: 1, crack: 1, echo: 0.3 }, 0.9, t);
      const n = ac.createBufferSource(); n.buffer = audio.noise; n.loop = true; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(60, t + 3.5);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.9, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.8);
      n.connect(lp); lp.connect(g); g.connect(audio.master); n.start(t); n.stop(t + 3.9);
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1600, t); o.frequency.exponentialRampToValueAtTime(40, t + 1.6);
      const og = ac.createGain(); og.gain.setValueAtTime(0.18, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 1.6); o.connect(og); og.connect(audio.master); o.start(t); o.stop(t + 1.65);
      return;
    }
    if (kind === 'sonicboom') {
      for (const [dt0, v0] of [[0, 1], [0.13, 0.85]]) synthGun(ac, audio.master, audio.noise, { cut: 3000, dur: 0.6, nv: 0.9, f0: 90, f1: 28, bd: 0.5, bv: 1, crack: 0.9, echo: 0.18 }, 0.75 * v0, t + dt0);
      const n = ac.createBufferSource(); n.buffer = audio.noise; n.loop = true; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(80, t + 2);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.7, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.2);
      n.connect(lp); lp.connect(g); g.connect(audio.master); n.start(t); n.stop(t + 2.3);
      return;
    }
    if (kind === 'vaporize') {
      const n = ac.createBufferSource(); n.buffer = audio.noise; n.loop = true;
      const hp = ac.createBiquadFilter(); hp.type = 'bandpass'; hp.Q.value = 0.8; hp.frequency.setValueAtTime(5000, t); hp.frequency.exponentialRampToValueAtTime(700, t + 0.9);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.45, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1);
      n.connect(hp); hp.connect(g); g.connect(audio.master); n.start(t); n.stop(t + 1.15);
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.6);
      const og = ac.createGain(); og.gain.setValueAtTime(0.12, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.6);
      o.connect(og); og.connect(audio.master); o.start(t); o.stop(t + 0.65);
      synthGun(ac, audio.master, audio.noise, { cut: 2500, dur: 0.25, nv: 0.4, f0: 120, f1: 40, bd: 0.2, bv: 0.6 }, 0.4, t);
      return;
    }
    if (kind === 'ricochet') {
      const o = ac.createOscillator(); o.type = 'sine'; const f0 = 2600 + Math.random() * 1600;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 0.32);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09 * vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.34);
      o.connect(g); g.connect(audio.master); o.start(t); o.stop(t + 0.36);
      synthGun(ac, audio.master, audio.noise, { cut: 8000, dur: 0.04, nv: 0.3, f0: 900, f1: 500, bd: 0.02, bv: 0.1, crack: 0.5 }, 0.35 * vol, t);
      return;
    }
    if (kind === 'snap') { synthGun(ac, audio.master, audio.noise, { cut: 9000, dur: 0.05, nv: 0.5, f0: 420, f1: 120, bd: 0.06, bv: 0.6, crack: 0.9 }, 0.5, t); return; }
    if (kind === 'crunch') {
      const n = ac.createBufferSource(); n.buffer = audio.noise; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500 + Math.random() * 700; bp.Q.value = 3;
      const o = ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(70 + Math.random() * 40, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
      const g = ac.createGain(); g.gain.setValueAtTime(0.3 * vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.22);
      const og = ac.createGain(); og.gain.value = 0.25; o.connect(og); og.connect(g); n.connect(bp); bp.connect(g); g.connect(audio.master);
      n.start(t, Math.random() * 0.5); n.stop(t + 0.25); o.start(t); o.stop(t + 0.25); return;
    }
    if (kind === 'zap' || kind === 'zapslice') { synthZap(ac, audio.master, audio.noise, kind === 'zapslice', vol * 0.25, t); return; }
    if (kind === 'thump' || kind === 'crash' || kind === 'punch' || kind === 'boom' || kind === 'splash') {
      const src = ac.createBufferSource(); src.buffer = audio.noise;
      const f = ac.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.value = kind === 'boom' ? 300 : kind === 'splash' ? 1800 : kind === 'punch' ? 900 : 500;
      const g = ac.createGain();
      const vol = kind === 'boom' ? 0.5 : kind === 'crash' ? clamp(amount / 60, 0.05, 0.35) : 0.18;
      const dur = kind === 'boom' ? 1.2 : kind === 'splash' ? 0.6 : 0.18;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(f); f.connect(g); g.connect(audio.master);
      src.start(t); src.stop(t + dur + 0.05);
      return;
    }
    const seqs = {
      cash: [[880, 0], [1175, 0.08], [1568, 0.16]], beep: [[660, 0], [990, 0.08]], pass: [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.36]],
      fail: [[300, 0], [220, 0.18]], alarm: [[880, 0], [660, 0.1], [880, 0.2]], wasted: [[220, 0], [165, 0.3], [110, 0.6]], busted: [[440, 0], [330, 0.25], [220, 0.5]], horn: [[330, 0], [415, 0.0]],
    };
    const seq2 = seqs[kind] || [[440, 0]];
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.connect(g); g.connect(audio.master);
    const end = seq2[seq2.length - 1][1] + (kind === 'wasted' || kind === 'busted' ? 0.6 : 0.15);
    seq2.forEach(([f, at]) => o.frequency.setValueAtTime(f, t + at));
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + end);
    o.start(t); o.stop(t + end + 0.02);
  }

  const overlay = $('overlay');
  function setPaused(p) {
    paused = p;
    if (p && typeof releaseInputs === 'function') releaseInputs();
    overlay.classList.toggle('hidden', !p);
    if (!p) $('help').classList.add('hidden');
    $('ovTitle').textContent = simTime > 0 ? 'PAUSED' : 'PIXEL CITY';
    $('ovStart').textContent = simTime > 0 ? 'Resume' : 'Play';
    if (!p) { initAudio(); net.name = ($('nameInput').value || '').trim().slice(0, 16) || net.name || 'PLAYER'; try { localStorage.setItem('pixelcity_name', net.name); } catch {} netStart(); }
    updateMpInfo();
  }
  function updateMpInfo() {
    const info = $('mpInfo');
    if (!info) return;
    const esc = (t) => String(t).replace(/[<>&"]/g, '');
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    const where = local ? 'the network address printed by <b>npm start</b>' : `<b>${esc(location.origin)}</b>`;
    if (!/^https?:$/.test(location.protocol)) info.textContent = 'Single player (start the game with npm start for multiplayer)';
    else if (net.ready) info.innerHTML = `<b>Online</b> as ${esc(net.name)} with ${net.remotes.size} other player${net.remotes.size === 1 ? '' : 's'} - friends join at ${where}`;
    else if (net.started && !net.everReady) info.textContent = 'Single player (no multiplayer server here)';
    else info.innerHTML = `Multiplayer: friends join at ${where}, or share it online with <b>npm run online</b>`;
  }
  updateMpInfo();
  try { $('nameInput').value = localStorage.getItem('pixelcity_name') || ''; } catch {}
  $('resSel').value = resMode;
  $('resSel').addEventListener('change', (e) => { const v = e.target.value; if (v in RES_W) { resMode = v; try { localStorage.setItem('pixelcity_res', v); } catch {} resize(); } });
  $('resSel').addEventListener('keydown', (e) => e.stopPropagation());
  $('modelSel').value = modelMode;
  $('modelSel').addEventListener('change', (e) => { const v = e.target.value; if (v in MODEL_Q) { modelMode = v; try { localStorage.setItem('pixelcity_model', v); } catch {} } });
  $('modelSel').addEventListener('keydown', (e) => e.stopPropagation());
  $('genderSel').value = genderMode;
  $('genderSel').addEventListener('change', (e) => { const v = e.target.value; if (v === 'male' || v === 'female') { genderMode = v; player.human.nudeSw = null; player.human.bustPh = null; try { localStorage.setItem('pixelcity_gender', v); } catch {} } });
  $('genderSel').addEventListener('keydown', (e) => e.stopPropagation());
  let chatOpen = false;
  const chatBox = $('chatBox'), chatInput = $('chatInput');
  function openChat(open) {
    chatOpen = open;
    chatBox.classList.toggle('hidden', !open);
    if (open) { for (const k in keys) keys[k] = false; fireHeld = false; chatInput.value = ''; if (document.pointerLockElement) { uiUnlock = true; document.exitPointerLock(); } setTimeout(() => chatInput.focus(), 0); }
    else chatInput.blur();
  }
  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.code === 'Enter') { const t = chatInput.value.trim(); if (t) { if (net.ready) netSend({ t: 'chat', text: t }); else say('NOT CONNECTED TO A SERVER', '#ff5a5a', 2, 1, 0.62); } openChat(false); }
    else if (e.code === 'Escape') { e.preventDefault(); openChat(false); }
  });
  $('nameInput').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Enter') setPaused(false); });
  const help = $('help');
  const openHelp = (on) => help.classList.toggle('hidden', !on);
  $('ovHelp').addEventListener('click', () => openHelp(true));
  $('helpClose').addEventListener('click', () => openHelp(false));
  help.addEventListener('click', (e) => { if (e.target === help) openHelp(false); });
  $('ovStart').addEventListener('click', () => setPaused(false));
  $('ovReset').addEventListener('click', () => { if (confirm('Erase your saved money, packages and stunts?')) { localStorage.removeItem('pixelcity'); location.reload(); } });

  function spawnCheatVehicle(type) {
    const spec = Sim.SPECS[type];
    const t = player.vehicle || player.human;
    const ax = Math.sin(t.h), az = Math.cos(t.h), lx = Math.cos(t.h), lz = -Math.sin(t.h);
    const ahead = (player.vehicle ? player.vehicle.spec.len / 2 : 0) + spec.len / 2 + 1.5;
    const side = spec.air ? spec.span / 2 + 2 : 3.2;
    const spots = [[ax * ahead, az * ahead], [lx * side, lz * side], [-lx * side, -lz * side], [-ax * ahead, -az * ahead], [ax * (ahead + 4), az * (ahead + 4)]];
    const free = ([dx, dz]) => {
      const x = t.x + dx, z = t.z + dz;
      if (W.isWater(x, z) || Math.abs(W.groundAt(x, z) - t.y) > 0.5) return false;
      for (const k of [-0.5, 0, 0.5]) if (W.blocked(x + ax * spec.len * k, z + az * spec.len * k, spec.wid / 2 + 0.2)) return false;
      if (spec.air) for (const sg of [-1, 1]) if (W.blocked(x + lx * sg * spec.span / 2, z + lz * sg * spec.span / 2, 0.6, 1.5) || W.isWater(x + lx * sg * spec.span / 2, z + lz * sg * spec.span / 2)) return false;
      return !vehicles.some((v) => !v.dead && Math.hypot(v.x - x, v.z - z) < (v.spec.len + spec.len) / 2 + 0.3)
        && (player.vehicle || Math.hypot(dx, dz) > spec.wid / 2 + 0.6);
    };
    const spot = spots.find(free);
    if (!spot) { sfx('fail'); return 'NO ROOM HERE, TRY SOMEWHERE OPEN'; }
    const v = addVehicle(type, t.x + spot[0], t.z + spot[1], t.h, 'free', null);
    v.y = W.groundAt(v.x, v.z);
    if (type === 'police') v.color = [0.08, 0.1, 0.2];
    if (spec.air) { v.color = pick(AIR_COLORS[type]); v.missiles = spec.armed ? 8 : 0; }
    for (const o of vehicles) o.cheat = false;
    v.cheat = true;
    player.lastCar = player.vehicle || v;
    for (let k = 0; k < 14; k++) fx.push({ x: v.x + (R() - 0.5) * spec.len, y: 0.4, z: v.z + (R() - 0.5) * spec.len, vx: 0, vy: 1.5 + R(), vz: 0, life: 0.6, max: 0.6, col: [1, 0.45, 0.85, 1], size: 0.3, grav: 0 });
    return `${spec.name.toUpperCase()} DELIVERED`;
  }

  function giveWeapon(id, ammo, select) {
    const w = WBY[id];
    if (!w) return;
    if (!player.weapons[id]) player.weapons[id] = { clip: w.melee ? 0 : w.clip, ammo: 0 };
    if (!w.melee) player.weapons[id].ammo = Math.min(w.maxAmmo, player.weapons[id].ammo + ammo);
    if (select) selectWeapon(id);
  }
  function selectWeapon(id) {
    if (!player.weapons[id] || player.cur === id) { weaponShow = uiTime + 1.5; return; }
    player.cur = id;
    player.reload = 0;
    player.fireCd = 0.15;
    weaponShow = uiTime + 1.5;
  }
  function cycleWeapon(dir) {
    const owned = WEAPONS.filter((w) => player.weapons[w.id]).map((w) => w.id);
    const i = owned.indexOf(player.cur);
    selectWeapon(owned[(i + dir + owned.length) % owned.length]);
  }
  function maxAmmo() {
    for (const [id, st] of Object.entries(player.weapons)) { const w = WBY[id]; if (!w.melee) { st.ammo = w.maxAmmo; st.clip = w.clip; } }
  }
  const toggle = (k, label) => { player.cheats[k] = !player.cheats[k]; return `${label} ${player.cheats[k] ? 'ON' : 'OFF'}`; };
  const CHEATS = {
    ARSENAL: () => { for (const w of WEAPONS) giveWeapon(w.id, 0, false); maxAmmo(); weaponShow = uiTime + 2; return 'ALL WEAPONS + FULL AMMO'; },
    LOADUP: () => { maxAmmo(); return 'MAX AMMO'; },
    BOTTOMLESS: () => toggle('ammo', 'INFINITE AMMO'),
    IRONSKIN: () => { player.hp = 100; return toggle('health', 'UNLIMITED HEALTH'); },
    SLIPPERY: () => { player.bust = 0; return toggle('nobust', "CAN'T BE BUSTED"); },
    LOSTCOPS: () => { player.wanted = 0; player.evade = 0; player.bust = 0; return 'WANTED LEVEL CLEARED'; },
    BIGBUCKS: () => { money += 100000; return '+$100,000'; },
    ZOOMZOOM: () => spawnCheatVehicle('sports'),
    TWOWHEELS: () => spawnCheatVehicle('bike'),
    TAXITIME: () => spawnCheatVehicle('taxi'),
    HAULER: () => spawnCheatVehicle('van'),
    LAWMAN: () => spawnCheatVehicle('police'),
    FLYBOY: () => spawnCheatVehicle('prop'),
    JUMBOJET: () => spawnCheatVehicle('airliner'),
    JETFUEL: () => spawnCheatVehicle('jet'),
    SMAN: () => heroToggle(),
    WAYBIG: () => toggleWaybig(),
    NUDE: () => { player.nude = !player.nude; player.human.nudeSw = null; return player.nude ? 'NUDE MODE ON' : 'NUDE MODE OFF'; },
    OUTLAW: () => { const on = toggle('nolaw', 'WANTED SYSTEM OFF:'); if (player.cheats.nolaw) { player.wanted = 0; player.evade = 0; player.bust = 0; peds = peds.filter((p) => !p.soldier); } return player.cheats.nolaw ? 'NO WANTED LEVEL, THE POLICE IGNORE YOU' : 'WANTED SYSTEM BACK ON'; },
    GODMODE: () => {
      const on = !player.cheats.god;
      player.cheats.god = player.cheats.ammo = player.cheats.health = player.cheats.nobust = on;
      if (on) { for (const w of WEAPONS) giveWeapon(w.id, 0, false); maxAmmo(); player.hp = 100; player.bust = 0; weaponShow = uiTime + 2; }
      return on ? 'GOD MODE ON' : 'GOD MODE OFF';
    },
  };
  const CODES = Object.keys(CHEATS);
  function runCheat(raw) {
    const code = String(raw || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!CHEATS[code]) return false;
    const label = CHEATS[code]();
    say(`CHEAT: ${label}`, '#ff6bd6', 3, 2, 0.22);
    sfx('cheat');
    return true;
  }
  let typedAt = 0;
  function typedLetter(ch) {
    const now = performance.now();
    if (now - typedAt > 1200) typed = '';
    typedAt = now;
    typed = (typed + ch).slice(-16);
    for (const c of CODES) if (typed.endsWith(c)) { typed = ''; if (c.includes('M') && mapOpen && now - (typedLetter.mapAt || 0) < 1500) mapOpen = false; runCheat(c); return 'done'; }
    for (const c of CODES) for (let L = 3; L < c.length; L++) if (typed.endsWith(c.slice(0, L))) return 'prefix';
    return null;
  }
  const cheatBox = $('cheatBox'), cheatInput = $('cheatInput');
  function openCheat(open) {
    cheatOpen = open;
    cheatBox.classList.toggle('hidden', !open);
    if (open) { for (const k in keys) keys[k] = false; fireHeld = false; cheatInput.value = ''; if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => cheatInput.focus(), 0); }
    else cheatInput.blur();
  }
  cheatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.code === 'Enter' || e.key === 'Enter' || e.keyCode === 13) { if (!runCheat(cheatInput.value)) { say('UNKNOWN CODE', '#ff5a5a', 1.5, 1, 0.22); sfx('fail'); } openCheat(false); }
    else if (e.code === 'Escape' || e.code === 'Backquote') { e.preventDefault(); openCheat(false); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') e.preventDefault();
    if (paused) {
      if (!help.classList.contains('hidden')) { if (e.code === 'Escape') openHelp(false); return; }
      if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); setPaused(false); }
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (cheatOpen || chatOpen) return;
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'Backquote' || e.code === 'Slash') { e.preventDefault(); openCheat(true); return; }
    if (/^Key[A-Z]$/.test(e.code) && typedLetter(e.code[3]) && !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) return;
    if (seq) return;
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) { selectWeapon(WEAPONS[+digit[1] - 1].id); return; }
    if (e.code === 'KeyQ') { cycleWeapon(1); return; }
    if ((e.code === 'KeyF' || e.code === 'Enter') && player.waybig) { /* too big for vehicles */ }
    else if ((e.code === 'KeyF' || e.code === 'Enter') && player.arrest) struggle();
    else if (e.code === 'KeyF' || e.code === 'Enter') {
      const pv = player.vehicle;
      if (pv) { if (pv.spec.air && !pv.grounded) bailOut(); else if (Math.abs(pv.vf) < 6) exitVehicle(); }
      else if (player.human.chute) cutAway();
      else if (canDeploy()) deployChute();
      else if (player.human.state !== 'down') enterVehicle();
    }
    else if (e.code === 'KeyE' && (!player.vehicle || player.vehicle.spec.armed)) { fireHeld = true; attack(); }
    else if (e.code === 'KeyR' && player.vehicle && player.vehicle.spec.armed) jetMissile();
    else if (e.code === 'KeyR' && !player.vehicle) startReload();
    else if (e.code === 'KeyM') { mapOpen = !mapOpen; typedLetter.mapAt = performance.now(); if (mapOpen && document.pointerLockElement) { uiUnlock = true; document.exitPointerLock(); } }
    else if (e.code === 'KeyC') cam.far = !cam.far;
    else if (e.code === 'KeyY') { e.preventDefault(); openChat(true); }
    else if (e.code === 'KeyG' && player.hero.on) heroGDown();
    else if (e.code === 'CapsLock') { syncCaps(e); }
    else if (e.code === 'KeyT' && player.hero.on) {
      const H = player.hero;
      H.slowLvl = ((H.slowLvl || 0) + 1) % SLOW_SCALES.length;
      H.slomo = H.slowLvl > 0;
      say(SLOW_NAMES[H.slowLvl], '#29d8ff', 1.5, 1, 0.62);
      sfx(H.slomo ? 'fail' : 'beep');
    }
    else if (e.code === 'Tab' && player.hero.on && !player.vehicle) {
      const H = player.hero;
      H.laserMode = H.laserMode === 'burn' || !H.laserMode ? 'slicer' : H.laserMode === 'slicer' ? 'flare' : H.laserMode === 'flare' ? 'spin' : 'burn';
      H.sliceExp = new Map();
      say(H.laserMode === 'spin' ? 'SPIN LASER: Z/RMB CUTS EVERYTHING WITHIN 2 KM' : H.laserMode === 'flare' ? 'SOLAR FLARE: RMB TO UNLEASH' : H.laserMode === 'slicer' ? 'LASER: SLICER' : 'LASER: BURN', H.laserMode === 'spin' ? '#ff4dd2' : H.laserMode === 'flare' ? '#ff7a2e' : H.laserMode === 'slicer' ? '#5cf2ff' : '#ff3b5c', 1.5, 1, 0.62);
      sfx('beep');
    }
    else if (e.code === 'KeyZ' && player.hero.on && !player.vehicle && player.hero.laserMode === 'flare' && !grabMode()) triggerFlare();
    else if (e.code === 'KeyZ' && player.hero.on && !player.vehicle && player.hero.laserMode === 'spin' && !grabMode()) triggerSpin();
    else if (e.code === 'Period' && player.hero.on) { const H = player.hero; H.superJump = !H.superJump; H.leap = null; say(H.superJump ? 'SUPER JUMP ON - SPACE TO LEAP' : 'SUPER JUMP OFF', H.superJump ? '#ff6bd6' : '#29d8ff', 1.5, 1, 0.62); sfx('beep'); }
    else if (e.code === 'KeyX' && player.hero.on) {
      const H = player.hero;
      if (!H.fast) { H.fast = true; H.ultra = false; } else if (!H.ultra) H.ultra = true; else { H.fast = false; H.ultra = false; }
      say(H.ultra ? 'ULTRASPEED - BREAK THE SOUND BARRIER' : H.fast ? 'SUPERSPEED' : 'NORMAL SPEED', H.ultra ? '#ff6bd6' : '#29d8ff', 1.5, 1, 0.62); sfx('beep');
    }
    else if (e.code === 'KeyV' && !player.vehicle) { player.aiming = !player.aiming && !WBY[player.cur].melee && !player.human.swim; if (player.aiming) cam.pitch = Math.min(cam.pitch, 0.65); else cam.pitch = Math.max(cam.pitch, 0.05); }
    else if (e.code === 'KeyL') {
      player.lights = { auto: 'on', on: 'off', off: 'auto' }[player.lights];
      say(`HEADLIGHTS: ${player.lights === 'auto' ? 'AUTO (ON AT NIGHT)' : player.lights.toUpperCase()}`, '#ffd23f', 1.6, 1, 0.62);
      sfx('beep');
    }
    else if (e.code === 'KeyN') muted = !muted;
    else if (e.code === 'Escape' || e.code === 'KeyP') setPaused(true);
    else if (e.code === 'KeyR' && player.vehicle && !player.vehicle.spec.air) {
      const v = player.vehicle;
      const ne = W.nearestEdge(v.x, v.z);
      if (ne && Math.hypot(v.vx, v.vz) < 4) {
        const e2 = ne.edge, dx = (e2.bx - e2.ax) / e2.len, dz = (e2.bz - e2.az) / e2.len;
        v.x = e2.ax + dx * e2.len * ne.t + dz * e2.rw * 0.5; v.z = e2.az + dz * e2.len * ne.t - dx * e2.rw * 0.5;
        v.h = Math.atan2(dx, dz); v.vx = v.vz = v.vy = 0; v.y = W.groundAt(v.x, v.z); v.grounded = true; v.sinking = 0;
        snap(v);
        cam.init = false;
      }
    }
  });
  function syncCaps(e) {
    const on = e.getModifierState ? e.getModifierState('CapsLock') : !player.hero.capsGrab;
    if (on === !!player.hero.capsGrab) return;
    player.hero.capsGrab = on;
    if (player.hero.on) { say(on ? 'GRAB MODE ON  -  LMB GRAB' : 'GRAB MODE OFF', '#ffd23f', 1.6, 1, 0.62); sfx('beep'); }
  }
  document.addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'KeyE') fireHeld = false; if (e.code === 'KeyG') heroGUp(); if (e.code === 'CapsLock') syncCaps(e); });
  const releaseInputs = () => { for (const k in keys) keys[k] = false; fireHeld = false; player.aiming = false; mouse.down = false; mouse.laser = false; mouse.guard = false; player.hero.charging = false; };
  window.addEventListener('blur', () => { releaseInputs(); if (!paused) setPaused(true); });
  let uiUnlock = false;
  let lockTried = false;
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && !paused && !mapOpen && !cheatOpen && !uiUnlock) setPaused(true);
    uiUnlock = false;
  });
  glc.addEventListener('mousedown', (e) => {
    if (paused || cheatOpen || chatOpen) return;
    if (mapOpen && drawFullMap.rect) {
      const { x0, y0, k, mw, mh } = drawFullMap.rect;
      const lx = e.clientX / scale, ly = e.clientY / scale;
      if (lx >= x0 && lx <= x0 + mw && ly >= y0 && ly <= y0 + mh) {
        const wx = MAP_W - (lx - x0) / k, wz = MAP_H - (ly - y0) / k;
        waypoint = waypoint && Math.hypot(waypoint.x - wx, waypoint.z - wz) < 60 ? null : { x: wx, z: wz };
        manage();
        return;
      }
      return;
    }
    if (!document.pointerLockElement && glc.requestPointerLock && !lockTried) {
      lockTried = true;
      try { const pr = glc.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch {}
      mouse.down = e.button === 0; mouse.x = e.clientX; mouse.y = e.clientY;
      return;
    }
    lockTried = false;
    if (e.button === 1 || (e.button === 0 && e.shiftKey && !document.pointerLockElement)) { mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; return; }
    if (player.waybig) { if (e.button === 0) { player.wbFire = true; fireHeld = true; if (!player.wbFireSnd || uiTime - player.wbFireSnd > 0.6) { player.wbFireSnd = uiTime; sfx('flarecharge'); } } else if (e.button === 2) { player.aiming = true; } return; }
    if (e.button === 0 && player.arrest) { struggle(); return; }
    if (e.button === 0 && grabMode()) { if (carrying()) throwCarry(); else if (grabbing()) throwGrab(); else startGrab(); }
    else if (e.button === 2 && grabMode()) {
      if (carrying()) startCrush();
      else if (grabbing() && !grabbing().neckSnapped) { const g2 = player.hero.grab; g2.choke = !g2.choke; g2.chokeT = 0; if (g2.choke) sfx('punch'); }
    }
    else if (e.button === 0) { fireHeld = true; attack(); }
    else if (e.button === 2 && player.vehicle && player.vehicle.spec.armed) jetMissile();
    else if (e.button === 2 && player.hero.on && !player.vehicle && player.hero.laserMode === 'flare') triggerFlare();
    else if (e.button === 2 && player.hero.on && !player.vehicle && player.hero.laserMode === 'spin') triggerSpin();
    else if (e.button === 2 && player.hero.on && !player.vehicle && WBY[player.cur].melee) mouse.laser = true;
    else if (e.button === 2 && !player.vehicle && WBY[player.cur].melee) mouse.guard = true;
    else if (e.button === 2) { player.aiming = !player.vehicle && !player.human.swim && !WBY[player.cur].melee; if (player.aiming) cam.pitch = Math.min(cam.pitch, 0.65); }
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) player.wbFire = false; if (e.button === 0 || e.button === 1) { fireHeld = false; mouse.down = false; } if (e.button === 2) { player.aiming = false; mouse.laser = false; mouse.guard = false; cam.pitch = Math.max(cam.pitch, 0.05); } });
  window.addEventListener('mousemove', (e) => {
    if (paused || mapOpen || cheatOpen) return;
    let dx = 0, dy = 0;
    if (document.pointerLockElement === glc) { dx = e.movementX; dy = e.movementY; }
    else if (mouse.down) { dx = e.clientX - mouse.x; dy = e.clientY - mouse.y; mouse.x = e.clientX; mouse.y = e.clientY; }
    else return;
    const sens = scoped() ? 0.21 : 1;
    cam.yaw -= dx * (player.aiming ? 0.0035 : 0.005) * sens;
    cam.pitch = clamp(cam.pitch + dy * 0.0035 * sens, player.aiming || (player.hero.on && !player.vehicle) ? -0.5 : 0.05, scoped() ? 1.3 : player.aiming ? 0.65 : 1.1);
    cam.dragAt = simTime;
  });
  glc.addEventListener('wheel', (e) => { if (!paused && !mapOpen) cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
  glc.addEventListener('contextmenu', (e) => e.preventDefault());

  document.querySelectorAll('#touch button').forEach((btn) => {
    const k = btn.dataset.k;
    const set = (v) => (e) => {
      e.preventDefault();
      if (paused) return;
      initAudio();
      if (k === 'act') { if (v) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); return; }
      if (k === 'punch') { fireHeld = v; if (v) attack(); btn.classList.toggle('down', v); return; }
      if (k === 'wpn') { if (v) cycleWeapon(1); return; }
      if (k === 'cht') { if (v) openCheat(true); return; }
      keys[k] = v;
      btn.classList.toggle('down', v);
    };
    btn.addEventListener('pointerdown', set(true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(ev, set(false));
  });

  for (let k = 0; k < 10; k++) spawnTraffic(player.human.x, player.human.z, 40, 220);
  for (let k = 0; k < 6; k++) spawnParked(player.human.x, player.human.z);
  for (let k = 0; k < 20; k++) spawnPed(player.human.x, player.human.z, 8, 120);
  {
    const s = P.spawn;
    for (const spot of P.aircraft) spawnAircraft(spot);
    const v = addVehicle('sports', s.x + 6, s.z - 6.2, Math.PI / 2, 'free', null);
    v.color = [0.95, 0.45, 0.1];
    player.lastCar = v;
  }
  setPaused(true);

  let last = performance.now(), acc = 0, manageT = 0;
  let fpsT = 0, fpsN = 0, fps = 0;
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    fpsN++; fpsT += dt; if (fpsT > 1) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
    if (!paused) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 8) { stepWorld(STEP * timeScale(), STEP); acc -= STEP; n++; }
      if (n >= 8) acc = 0;
      renderAlpha = clamp(acc / STEP, 0, 1);
      manageT -= dt;
      if (manageT <= 0) { manageT = 0.5; manage(); }
    }
    const { vp } = render(now, paused ? 0 : dt);
    drawHud(vp);
    updateAudio();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
