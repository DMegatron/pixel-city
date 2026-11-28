(function () {
  'use strict';

  const SIZE = 3200;
  const S = 100;
  const NN = 33;
  const RW = 7;
  const RW_HWY = 10;
  const SIDEWALK = 4;
  const RIVER = [1560, 1640];
  const SEA_X = 3000;
  const BEACH_X = 2920;
  const QUAY_Z = 1000;
  const BRIDGES = [100, 400, 800, 1200, 1700, 2200, 2600, 2900];
  const RING = { x0: 100, x1: 2900, z0: 100, z1: 3100 };
  const POND = { x: 1600, z: 820, rx: 70, rz: 45 };
  const ZMAX = 4800;
  const NNZ = ZMAX / S + 1;
  const NORTH_Z = 3200;
  const BASE = { x0: 200, x1: 1200, z0: 3260, z1: 3720, gate: 700 };
  const NROADS = [[1500, 3100, 1500, 4500], [2600, 3100, 2600, 4100], [1500, 4100, 2600, 4100], [400, 4500, 1500, 4500], [700, 3100, 700, 3400]];
  const TER = { x0: -600, x1: 3000, z0: NORTH_Z, ts: 12, nx: 301, nz: 189 };
  TER.z1 = TER.z0 + TER.ts * (TER.nz - 1);
  const REGIONS = [
    ['airport', 200, 1000, 2600, 3000],
    ['park', 1300, 1900, 500, 1100],
    ['downtown', 1100, 2300, 1700, 2500],
    ['docks', 2200, 2900, 100, 1000],
    ['industrial', 100, 900, 100, 700],
  ];
  const NAMES = {
    downtown: 'DOWNTOWN', midtown: 'MIDTOWN', suburb: 'MAPLE HILLS', industrial: 'IRONWORKS', docks: 'THE DOCKS',
    park: 'GREENWAY PARK', airport: 'PIXEL CITY AIRPORT', beach: 'SUNSET BEACH', quay: 'THE DOCKS', river: 'RIVER', sea: 'THE BAY', wild: 'OUTSKIRTS',
    mountain: 'PINE RIDGE', base: 'FORT GRANITE',
  };

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function regionAt(x, z) {
    for (const [name, x0, x1, z0, z1] of REGIONS) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return name;
    return null;
  }
  function strictInside(x, z, name) {
    const r = REGIONS.find((q) => q[0] === name);
    return x > r[1] + 1 && x < r[2] - 1 && z > r[3] + 1 && z < r[4] - 1;
  }
  function district(x, z) {
    if (x >= SEA_X) return 'sea';
    if (z > NORTH_Z) return inBase(x, z) ? 'base' : 'mountain';
    if (x >= BEACH_X) return z <= QUAY_Z ? 'quay' : 'beach';
    if (z > RIVER[0] && z < RIVER[1]) return 'river';
    if (x < RING.x0 - 40 || z < RING.z0 - 40 || z > RING.z1 + 40) return 'wild';
    const r = regionAt(x, z);
    if (r) return r;
    if (x <= 1100 || z >= 2600) return 'suburb';
    return 'midtown';
  }
  const inBase = (x, z, m = 0) => x > BASE.x0 - m && x < BASE.x1 + m && z > BASE.z0 - m && z < BASE.z1 + m;
  const onNorthRoad = (ax, az, bx, bz) => NROADS.some(([x0, z0, x1, z1]) => (ax === bx && x0 === x1 && ax === x0 && Math.min(az, bz) >= Math.min(z0, z1) && Math.max(az, bz) <= Math.max(z0, z1))
    || (az === bz && z0 === z1 && az === z0 && Math.min(ax, bx) >= Math.min(x0, x1) && Math.max(ax, bx) <= Math.max(x0, x1)));
  const rwOfBridge = (b) => (b === RING.x0 || b === RING.x1 ? RW_HWY : RW);
  function onBridge(x, z) {
    if (!(z > RIVER[0] - 1 && z < RIVER[1] + 1)) return false;
    return BRIDGES.some((b) => Math.abs(x - b) <= rwOfBridge(b) + 0.5);
  }
  function inPond(x, z) {
    const dx = (x - POND.x) / POND.rx, dz = (z - POND.z) / POND.rz;
    return dx * dx + dz * dz < 1;
  }
  function isWater(x, z) {
    if (x >= SEA_X) return true;
    if (z > RIVER[0] && z < RIVER[1] && x > -50 && !onBridge(x, z)) return true;
    return inPond(x, z);
  }

  const isRingLine = (ax, az, bx, bz) => (ax === bx && (ax === RING.x0 || ax === RING.x1)) || (az === bz && (az === RING.z0 || az === RING.z1));

  function edgeAllowed(ax, az, bx, bz) {
    if (Math.max(az, bz) > RING.z1) return onNorthRoad(ax, az, bx, bz);
    for (const [x, z] of [[ax, az], [bx, bz]]) {
      if (x < RING.x0 || x > RING.x1 || z < RING.z0 || z > RING.z1) return false;
      if (z > RIVER[0] && z < RIVER[1] && !(ax === bx && BRIDGES.includes(ax))) return false;
    }
    if (isRingLine(ax, az, bx, bz)) return true;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (strictInside(mx, mz, 'airport') || strictInside(mx, mz, 'park')) return false;
    const d = district(mx, mz);
    if (d === 'suburb' || d === 'industrial' || d === 'docks') {
      if (ax === bx && (ax / S) % 2 === 1) return false;
      if (az === bz && (az / S) % 2 === 1) return false;
    }
    return true;
  }

  function generate(seed = 20261126) {
    const R = rng(seed);
    const nodes = [];
    const nodeAt = (i, j) => (i >= 0 && j >= 0 && i < NN && j < NNZ ? nodes[i + j * NN] : null);
    for (let j = 0; j < NNZ; j++) for (let i = 0; i < NN; i++) nodes.push({ id: i + j * NN, i, j, x: i * S, z: j * S, adj: [], alive: false });

    const candidate = [];
    for (let j = 0; j < NNZ; j++) for (let i = 0; i < NN; i++) {
      if (i + 1 < NN && edgeAllowed(i * S, j * S, (i + 1) * S, j * S)) candidate.push([nodeAt(i, j), nodeAt(i + 1, j)]);
      if (j + 1 < NNZ && edgeAllowed(i * S, j * S, i * S, (j + 1) * S)) candidate.push([nodeAt(i, j), nodeAt(i, j + 1)]);
    }
    const tmpAdj = new Map();
    for (const [a, b] of candidate) {
      if (!tmpAdj.has(a.id)) tmpAdj.set(a.id, []);
      if (!tmpAdj.has(b.id)) tmpAdj.set(b.id, []);
      tmpAdj.get(a.id).push(b.id); tmpAdj.get(b.id).push(a.id);
    }
    const start = nodeAt(1, 1).id;
    const reach = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const n = queue.shift();
      for (const m of tmpAdj.get(n) || []) if (!reach.has(m)) { reach.add(m); queue.push(m); }
    }

    const edges = [];
    const edgeMap = new Map();
    const ekey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    for (const [a, b] of candidate) {
      if (!reach.has(a.id) || !reach.has(b.id)) continue;
      const hwy = isRingLine(a.x, a.z, b.x, b.z);
      const e = { id: edges.length, a: a.id, b: b.id, ax: a.x, az: a.z, bx: b.x, bz: b.z, rw: hwy ? RW_HWY : RW, hwy, len: S, bridge: a.x === b.x && (a.z === 1600 || b.z === 1600), north: Math.max(a.z, b.z) > RING.z1 };
      edges.push(e);
      edgeMap.set(ekey(a.id, b.id), e);
      a.adj.push(b.id); b.adj.push(a.id);
      a.alive = b.alive = true;
    }
    const edgeBetween = (a, b) => edgeMap.get(ekey(a, b)) || null;
    const roadNodes = nodes.filter((n) => n.alive);

    const cells = [];
    const buildings = [];
    const props = [];
    const ramps = [];
    const parking = [];

    const sideEdge = (i, j, side) => {
      const A = nodeAt(i, j);
      if (side === 's') return edgeBetween(A.id, nodeAt(i + 1, j).id);
      if (side === 'n') return edgeBetween(nodeAt(i, j + 1).id, nodeAt(i + 1, j + 1).id);
      if (side === 'w') return edgeBetween(A.id, nodeAt(i, j + 1).id);
      return edgeBetween(nodeAt(i + 1, j).id, nodeAt(i + 1, j + 1).id);
    };

    for (let j = 0; j < NNZ - 1; j++) for (let i = 0; i < NN - 1; i++) {
      const x0 = i * S, z0 = j * S, x1 = x0 + S, z1 = z0 + S;
      const d = district(x0 + S / 2, z0 + S / 2);
      const side = {};
      for (const sd of ['s', 'n', 'w', 'e']) { const e = sideEdge(i, j, sd); side[sd] = e ? e.rw : 0; }
      const slab = { x0: x0 + side.w, x1: x1 - side.e, z0: z0 + side.s, z1: z1 - side.n };
      const ins = (v) => (v ? v + SIDEWALK : 0);
      const lot = { x0: x0 + ins(side.w), x1: x1 - ins(side.e), z0: z0 + ins(side.s), z1: z1 - ins(side.n) };
      if (z0 < RIVER[1] && z1 > RIVER[0]) {
        if (z0 < RIVER[0]) { slab.z1 = Math.min(slab.z1, RIVER[0]); lot.z1 = Math.min(lot.z1, RIVER[0] - 3); }
        else { slab.z0 = Math.max(slab.z0, RIVER[1]); lot.z0 = Math.max(lot.z0, RIVER[1] + 3); }
      }
      cells.push({ i, j, x0, z0, x1, z1, district: d, side, slab, lot, roads: side.s || side.n || side.w || side.e });
    }

    const occ = new Map();
    const OC = 50;
    const okeys = (r) => { const out = []; for (let gx = Math.floor(r.x0 / OC); gx <= Math.floor(r.x1 / OC); gx++) for (let gz = Math.floor(r.z0 / OC); gz <= Math.floor(r.z1 / OC); gz++) out.push(gx * 1000 + gz); return out; };
    const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
    const occupy = (r) => { for (const k of okeys(r)) { if (!occ.has(k)) occ.set(k, []); occ.get(k).push(r); } };
    const isFree = (r) => okeys(r).every((k) => !(occ.get(k) || []).some((o) => hit(o, r)));
    const add = (b) => {
      if (!isFree(b)) return null;
      buildings.push(b);
      occupy(b);
      return b;
    };
    const shadeCol = (c, k) => c.map((v) => clamp(v * k, 0, 1));
    const pick = (arr) => arr[Math.floor(R() * arr.length)];
    const PAL = {
      downtown: [[0.55, 0.6, 0.7], [0.4, 0.45, 0.55], [0.7, 0.72, 0.75], [0.35, 0.4, 0.5], [0.6, 0.55, 0.5]],
      midtown: [[0.75, 0.55, 0.45], [0.7, 0.65, 0.55], [0.55, 0.6, 0.65], [0.8, 0.75, 0.6], [0.6, 0.45, 0.4], [0.5, 0.55, 0.45]],
      suburb: [[0.95, 0.9, 0.8], [0.85, 0.8, 0.95], [0.8, 0.9, 0.85], [0.95, 0.85, 0.7], [0.9, 0.95, 1]],
      industrial: [[0.6, 0.6, 0.55], [0.55, 0.5, 0.45], [0.5, 0.55, 0.6]],
      docks: [[0.55, 0.58, 0.6], [0.6, 0.5, 0.4]],
    };
    const ROOF = [[0.7, 0.3, 0.25], [0.35, 0.35, 0.4], [0.45, 0.3, 0.25], [0.3, 0.45, 0.6]];
    const splitRect = (r, n, axis) => {
      const out = [];
      const len = axis === 'x' ? r.x1 - r.x0 : r.z1 - r.z0;
      for (let k = 0; k < n; k++) {
        const a = (len * k) / n, b = (len * (k + 1)) / n;
        out.push(axis === 'x' ? { x0: r.x0 + a, x1: r.x0 + b, z0: r.z0, z1: r.z1 } : { x0: r.x0, x1: r.x1, z0: r.z0 + a, z1: r.z0 + b });
      }
      return out;
    };
    const inset = (r, m) => ({ x0: r.x0 + m, x1: r.x1 - m, z0: r.z0 + m, z1: r.z1 - m });
    const w = (r) => r.x1 - r.x0, dpt = (r) => r.z1 - r.z0;
    const tree = (x, z, kind = 'tree', s = 0.8 + R() * 0.6) => props.push({ kind, x, z, s, solid: true });

    const reserved = new Set();
    const cellAt = (i, j) => cells[i + j * (NN - 1)];

    function findCell(i0, j0, ok) {
      for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const c = cellAt(i0 + di, j0 + dj);
        if (c && !reserved.has(c) && ok(c)) return c;
      }
      return null;
    }
    const cityCell = (c) => c.side.s && (c.district === 'midtown' || c.district === 'downtown' || c.district === 'suburb' || c.district === 'industrial') && w(c.lot) > 50 && dpt(c.lot) > 50;

    const places = { paint: [], jobs: [], packages: [], stunts: [] };
    const ramp = (x, z, axis, dir, len = 13, wid = 9, h = 4.6) => {
      const r = axis === 'x'
        ? { x0: dir > 0 ? x : x - len, x1: dir > 0 ? x + len : x, z0: z - wid / 2, z1: z + wid / 2 }
        : { x0: x - wid / 2, x1: x + wid / 2, z0: dir > 0 ? z : z - len, z1: dir > 0 ? z + len : z };
      const rr = { ...r, axis, dir, h, id: ramps.length };
      ramps.push(rr);
      const run = 30;
      occupy(axis === 'x'
        ? { x0: r.x0 - (dir > 0 ? run : 2), x1: r.x1 + (dir > 0 ? 2 : run), z0: r.z0 - 2, z1: r.z1 + 2 }
        : { x0: r.x0 - 2, x1: r.x1 + 2, z0: r.z0 - (dir > 0 ? run : 2), z1: r.z1 + (dir > 0 ? 2 : run) });
      places.stunts.push({ id: rr.id, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
      return rr;
    };
    ramp(1360, 640, 'x', 1);
    ramp(1820, 1000, 'z', -1);
    ramp(450, 2975, 'x', 1);
    ramp(700, 2975, 'x', 1);
    ramp(950, 2975, 'x', -1);
    ramp(2950, 2300, 'z', 1, 13, 8);
    ramp(2958, 860, 'z', -1, 13, 8);
    ramp(540, 330, 'x', 1);


    function special(i, j, kind, color, h, extra) {
      const c = findCell(i, j, cityCell);
      reserved.add(c);
      const bx0 = c.lot.x0 + 12, bx1 = c.lot.x1 - 12;
      const b = add({ x0: bx0, x1: bx1, z0: c.lot.z0 + 6, z1: c.lot.z0 + 34, h, kind, color, ...extra });
      const cx = (c.x0 + c.x1) / 2;
      const sideRw = c.side.s;
      return { cell: c, building: b, walk: { x: cx, z: c.z0 + sideRw + 2, h: 0 }, road: { x: cx, z: c.z0 + sideRw / 2, h: Math.PI / 2 } };
    }

    const hosp = special(24, 20, 'hospital', [0.95, 0.95, 0.97], 22);
    places.hospital = { ...hosp.walk, door: hosp.walk };
    const pol = special(13, 13, 'police', [0.3, 0.4, 0.75], 16);
    places.police = { ...pol.walk };
    places.policeCars = [{ x: (pol.cell.x0 + pol.cell.x1) / 2 - 20, z: pol.cell.z0 + pol.cell.side.s / 2 + 2, h: Math.PI / 2 }];
    for (const [i, j] of [[6, 4], [20, 22], [26, 13]]) {
      const c = findCell(i, j, cityCell);
      reserved.add(c);
      const cx = (c.x0 + c.x1) / 2;
      add({ x0: cx - 14, x1: cx - 6, z0: c.lot.z0, z1: c.lot.z0 + 18, h: 7, kind: 'garageWall', color: [0.85, 0.5, 0.2] });
      add({ x0: cx + 6, x1: cx + 14, z0: c.lot.z0, z1: c.lot.z0 + 18, h: 7, kind: 'garageWall', color: [0.85, 0.5, 0.2] });
      add({ x0: cx - 14, x1: cx + 14, z0: c.lot.z0 + 18, z1: c.lot.z0 + 22, h: 7, kind: 'garageBack', color: [0.85, 0.5, 0.2] });
      places.paint.push({ x: cx, z: c.lot.z0 + 9, roof: { x0: cx - 14, x1: cx + 14, z0: c.lot.z0, z1: c.lot.z0 + 22, y: 7 }, entry: { x: cx, z: c.z0 + c.side.s / 2 } });
      for (let k = 0; k < 3; k++) {
        const px = c.lot.x0 + 4 + R() * 10, pz = c.lot.z0 + 30 + R() * (dpt(c.lot) - 34);
        add({ x0: px, x1: px + 8, z0: pz, z1: pz + 6, h: 4 + R() * 3, kind: 'block', color: pick(PAL.midtown) });
      }
    }
    for (const [i, j] of [[5, 21], [15, 6], [18, 19], [24, 27], [9, 12], [26, 23]]) {
      const c = findCell(i, j, (q) => cityCell(q) || (q.side.s && q.district === 'docks'));
      reserved.add(c);
      places.jobs.push({ x: (c.x0 + c.x1) / 2, z: c.z0 + c.side.s + 2 });
      const cx = (c.x0 + c.x1) / 2;
      add({ x0: cx - 10, x1: cx + 10, z0: c.lot.z0 + 2, z1: c.lot.z0 + 16, h: 6, kind: 'depot', color: [0.95, 0.75, 0.2] });
      lotFill(c, { x0: c.lot.x0, x1: c.lot.x1, z0: c.lot.z0 + 20, z1: c.lot.z1 });
    }
    const spawnCell = findCell(15, 14, cityCell);
    places.spawn = { x: (spawnCell.x0 + spawnCell.x1) / 2 + 18, z: spawnCell.z0 + spawnCell.side.s + 2, h: 0 };

    function lotFill(c, lot) {
      const d = c.district;
      if (w(lot) < 12 || dpt(lot) < 12) return;
      if (d === 'downtown') {
        const n = R() < 0.4 ? 1 : R() < 0.7 ? 2 : 3;
        const boost = clamp(1 - Math.hypot((lot.x0 + lot.x1) / 2 - 1700, (lot.z0 + lot.z1) / 2 - 2100) / 1100, 0.25, 1);
        for (const p of splitRect(lot, n, w(lot) > dpt(lot) ? 'x' : 'z')) {
          const r = inset(p, 3 + R() * 3);
          const h = 28 + (R() * 0.4 + R() * 0.6) * 140 * boost;
          const color = pick(PAL.downtown);
          add({ ...r, h, kind: 'tower', color, setback: R() < 0.5 ? 0.25 + R() * 0.35 : 0, windows: true });
        }
        if (R() < 0.5) tree(lot.x0 + 2, lot.z0 + 2), tree(lot.x1 - 2, lot.z0 + 2);
      } else if (d === 'midtown') {
        const along = w(lot) > dpt(lot) ? 'x' : 'z';
        const rows = R() < 0.5 ? 1 : 2;
        for (const half of splitRect(lot, rows, along === 'x' ? 'z' : 'x')) {
          const n = 2 + Math.floor(R() * 3);
          for (const p of splitRect(half, n, along)) {
            const r = inset(p, 1.5 + R() * 2);
            if (w(r) < 6 || dpt(r) < 6) continue;
            add({ ...r, h: 7 + R() * R() * 34, kind: 'shop', color: pick(PAL.midtown), windows: R() < 0.7, awning: R() < 0.5 });
          }
        }
      } else if (d === 'suburb') {
        const quads = splitRect(lot, 2, 'x').flatMap((h) => splitRect(h, 2, 'z'));
        for (const q of quads) {
          if (w(q) < 16 || dpt(q) < 16) continue;
          if (R() < 0.12) { tree((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2); continue; }
          const hw = 4.5 + R() * 2, hd = 4 + R() * 1.5;
          const cx = (q.x0 + q.x1) / 2 + (R() - 0.5) * 4, cz = (q.z0 + q.z1) / 2 + (R() - 0.5) * 4;
          add({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd, h: 3.6 + R() * 1.2, kind: 'house', color: pick(PAL.suburb), roof: pick(ROOF) });
          if (R() < 0.7) tree(q.x0 + 3 + R() * 3, q.z1 - 3 - R() * 3);
          if (R() < 0.35) parking.push({ x: cx + hw + 3.5, z: cz, h: R() < 0.5 ? 0 : Math.PI });
        }
      } else if (d === 'industrial' || d === 'docks') {
        const n = R() < 0.5 ? 1 : 2;
        for (const p of splitRect(lot, n, w(lot) > dpt(lot) ? 'x' : 'z')) {
          const r = inset(p, 5 + R() * 4);
          if (w(r) < 10 || dpt(r) < 10) continue;
          add({ ...r, h: 8 + R() * 8, kind: 'warehouse', color: pick(PAL[d]), roof: [0.5, 0.52, 0.55] });
        }
        if (d === 'industrial' && R() < 0.5) {
          const x = lot.x1 - 6, z = lot.z1 - 6;
          add({ x0: x - 4, x1: x + 4, z0: z - 4, z1: z + 4, h: 9, kind: 'tank', color: [0.75, 0.75, 0.72] });
        }
        if (d === 'industrial' && R() < 0.4) {
          const x = lot.x0 + 4, z = lot.z1 - 4;
          add({ x0: x - 1.5, x1: x + 1.5, z0: z - 1.5, z1: z + 1.5, h: 26, kind: 'chimney', color: [0.6, 0.3, 0.25] });
        }
      }
    }

    for (const c of cells) {
      if (reserved.has(c)) continue;
      const d = c.district;
      if (d === 'sea' || d === 'river' || d === 'airport' || d === 'park' || d === 'beach' || d === 'quay' || d === 'wild' || d === 'mountain' || d === 'base') continue;
      lotFill(c, c.lot);
    }

    for (const c of cells) {
      if (c.district !== 'park') continue;
      for (let k = 0; k < 7; k++) {
        const x = c.x0 + 6 + R() * (S - 12), z = c.z0 + 6 + R() * (S - 12);
        if (inPond(x, z) || Math.hypot(x - POND.x, z - POND.z) < 90) continue;
        tree(x, z, R() < 0.3 ? 'pine' : 'tree', 0.9 + R() * 0.8);
      }
    }
    for (let k = 0; k < 90; k++) {
      const x = BEACH_X + 6 + R() * (SEA_X - BEACH_X - 12), z = QUAY_Z + 30 + R() * (RING.z1 - QUAY_Z);
      if (z > RIVER[0] - 10 && z < RIVER[1] + 10) continue;
      if (R() < 0.5) tree(x, z, 'palm', 0.9 + R() * 0.4);
      else props.push({ kind: 'umbrella', x, z, s: 1, color: pick([[1, 0.3, 0.3], [0.2, 0.6, 1], [1, 0.85, 0.2]]) });
    }
    for (let z = 60; z < QUAY_Z - 20; z += 140) props.push({ kind: 'crane', x: 2965, z, s: 1 });
    for (let k = 0; k < 120; k++) {
      const x = BEACH_X + 8 + Math.floor(R() * 6) * 12, z = 40 + Math.floor(R() * 60) * 15;
      if (z > QUAY_Z - 10) continue;
      const stack = 1 + Math.floor(R() * 3);
      add({ x0: x, x1: x + 6, z0: z, z1: z + 12.5, h: 2.6 * stack, kind: 'container', color: pick([[0.8, 0.2, 0.15], [0.15, 0.4, 0.75], [0.2, 0.6, 0.3], [0.9, 0.6, 0.1], [0.5, 0.5, 0.55]]) });
    }
    for (let k = 0; k < 260; k++) {
      const edge = R() < 0.5;
      const x = edge ? (R() < 0.5 ? 20 + R() * 60 : RING.x0 - 30) : 20 + R() * (BEACH_X - 40);
      const z = edge ? 20 + R() * (SIZE - 40) : (R() < 0.5 ? 20 + R() * 55 : RING.z1 + 25 + R() * 50);
      if (isWater(x, z) || (z > RIVER[0] - 15 && z < RIVER[1] + 15)) continue;
      tree(x, z, 'pine', 1 + R() * 0.8);
    }

    places.runway = { x0: 300, x1: 920, z0: 2770, z1: 2830 };
    add({ x0: 260, x1: 330, z0: 2640, z1: 2700, h: 14, kind: 'hangar', color: [0.7, 0.72, 0.75] });
    add({ x0: 360, x1: 430, z0: 2640, z1: 2700, h: 14, kind: 'hangar', color: [0.7, 0.72, 0.75] });
    add({ x0: 480, x1: 550, z0: 2640, z1: 2700, h: 14, kind: 'hangar', color: [0.7, 0.72, 0.75] });
    add({ x0: 620, x1: 634, z0: 2650, z1: 2664, h: 30, kind: 'tower', color: [0.85, 0.85, 0.88], windows: true });
    places.raceStart = { x: 330, z: 2800, h: Math.PI / 2 };

    const hash = new Map();
    const HC = 25;
    const solids = [];
    for (const b of buildings) solids.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, h: b.h, ref: b });
    const rails = [];
    for (const bx of BRIDGES) {
      const rw = rwOfBridge(bx);
      for (const sgn of [-1, 1]) {
        const x0 = sgn < 0 ? bx - rw - 0.9 : bx + rw + 0.3;
        rails.push({ x0, x1: x0 + 0.6, z0: RIVER[0] - 3, z1: RIVER[1] + 3, h: 1.3, kind: 'rail' });
      }
    }
    for (const r of rails) solids.push({ ...r, ref: r });
    for (const p of props) {
      if (!p.solid) continue;
      const r = p.kind === 'palm' ? 0.35 : 0.45 * p.s;
      solids.push({ x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r, h: 6, ref: p, prop: true });
    }
    solids.forEach((s, k) => {
      s.k = k;
      for (let gx = Math.floor(s.x0 / HC); gx <= Math.floor(s.x1 / HC); gx++) for (let gz = Math.floor(s.z0 / HC); gz <= Math.floor(s.z1 / HC); gz++) {
        const key = gx * 100000 + gz;
        if (!hash.has(key)) hash.set(key, []);
        hash.get(key).push(s);
      }
    });
    let stamp = 1;
    let seen = new Uint32Array(solids.length);
    function query(x0, z0, x1, z1, out = []) {
      out.length = 0;
      stamp++;
      for (let gx = Math.floor(x0 / HC); gx <= Math.floor(x1 / HC); gx++) for (let gz = Math.floor(z0 / HC); gz <= Math.floor(z1 / HC); gz++) {
        const list = hash.get(gx * 100000 + gz);
        if (!list) continue;
        for (const s of list) if (seen[s.k] !== stamp) { seen[s.k] = stamp; out.push(s); }
      }
      return out;
    }
    const tmp = [];
    function blocked(x, z, r = 0.5, y = 0) {
      for (const s of query(x - r, z - r, x + r, z + r, tmp)) {
        if (y > s.h) continue;
        if (x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return true;
      }
      return false;
    }

    let pk = 0;
    for (let tries = 0; tries < 4000 && pk < 40; tries++) {
      const x = RING.x0 + R() * (BEACH_X + 60 - RING.x0), z = RING.z0 + R() * (RING.z1 - RING.z0);
      const dd = district(x, z);
      if (dd === 'sea' || dd === 'river' || isWater(x, z) || blocked(x, z, 2.5)) continue;
      if (places.packages.some((p) => Math.hypot(p.x - x, p.z - z) < 200)) continue;
      places.packages.push({ id: pk++, x, z });
    }

    places.weapons = [];
    const WEAPON_KINDS = ['pistol', 'bat', 'smg', 'shotgun', 'knife', 'rifle', 'pistol', 'rocket', 'smg', 'shotgun', 'bat', 'rifle', 'knife', 'rocket'];
    const near = { x: places.spawn.x + 14, z: places.spawn.z };
    if (!blocked(near.x, near.z, 1.5) && !isWater(near.x, near.z)) places.weapons.push({ id: 0, kind: 'pistol', x: near.x, z: near.z });
    for (let tries = 0; tries < 6000 && places.weapons.length < WEAPON_KINDS.length + 1; tries++) {
      const x = RING.x0 + R() * (BEACH_X + 60 - RING.x0), z = RING.z0 + R() * (RING.z1 - RING.z0);
      const dd = district(x, z);
      if (dd === 'sea' || dd === 'river' || isWater(x, z) || blocked(x, z, 2.5)) continue;
      if (places.weapons.some((p) => Math.hypot(p.x - x, p.z - z) < 180)) continue;
      if (places.packages.some((p) => Math.hypot(p.x - x, p.z - z) < 20)) continue;
      const id = places.weapons.length;
      places.weapons.push({ id, kind: WEAPON_KINDS[(id - 1 + WEAPON_KINDS.length) % WEAPON_KINDS.length], x, z });
    }

    const R2 = rng(seed ^ 0x5eed1);
    const addSolid = (sd) => {
      sd.k = solids.length;
      solids.push(sd);
      for (let gx = Math.floor(sd.x0 / HC); gx <= Math.floor(sd.x1 / HC); gx++) for (let gz = Math.floor(sd.z0 / HC); gz <= Math.floor(sd.z1 / HC); gz++) {
        const key = gx * 100000 + gz;
        if (!hash.has(key)) hash.set(key, []);
        hash.get(key).push(sd);
      }
    };
    const addB = (b) => {
      const r = add(b);
      if (r) addSolid({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, h: b.h, ref: b });
      return r;
    };

    places.runways = [places.runway, { x0: 240, x1: 980, z0: 2900, z1: 2950 }];
    addB({ x0: 660, x1: 860, z0: 2612, z1: 2642, h: 13, kind: 'terminal', color: [0.84, 0.86, 0.9] });
    addB({ x0: 880, x1: 960, z0: 2700, z1: 2706, h: 4, kind: 'block', color: [0.75, 0.75, 0.78] });

    const B = BASE;
    places.base = { ...B };
    places.runwayBase = { x0: 260, x1: 1140, z0: 3580, z1: 3630 };
    const FENCE = [0.55, 0.57, 0.55];
    for (const f of [
      { x0: B.x0, x1: B.gate - 12, z0: B.z0, z1: B.z0 + 0.4 }, { x0: B.gate + 12, x1: B.x1, z0: B.z0, z1: B.z0 + 0.4 },
      { x0: B.x0, x1: B.x1, z0: B.z1 - 0.4, z1: B.z1 }, { x0: B.x0, x1: B.x0 + 0.4, z0: B.z0, z1: B.z1 }, { x0: B.x1 - 0.4, x1: B.x1, z0: B.z0, z1: B.z1 },
    ]) { buildings.push({ ...f, h: 3.4, kind: 'fence', color: FENCE }); addSolid({ ...f, h: 3.4, ref: f }); }
    addB({ x0: B.gate + 13, x1: B.gate + 17, z0: B.z0 - 6, z1: B.z0 - 1, h: 3, kind: 'booth', color: [0.85, 0.85, 0.8] });
    const OLIVE = [0.42, 0.47, 0.34], TAN = [0.62, 0.58, 0.46];
    for (const x of [760, 880, 1000]) addB({ x0: x, x1: x + 80, z0: 3440, z1: 3500, h: 16, kind: 'hangar', color: OLIVE });
    addB({ x0: 260, x1: 360, z0: 3300, z1: 3328, h: 6, kind: 'barracks', color: TAN });
    addB({ x0: 260, x1: 360, z0: 3350, z1: 3378, h: 6, kind: 'barracks', color: TAN });
    addB({ x0: 420, x1: 520, z0: 3300, z1: 3340, h: 10, kind: 'barracks', color: [0.55, 0.55, 0.5] });
    addB({ x0: 600, x1: 614, z0: 3440, z1: 3454, h: 24, kind: 'tower', color: [0.75, 0.75, 0.7], windows: true });
    for (const [x, z] of [[1100, 3300], [1125, 3300], [1100, 3325]]) addB({ x0: x, x1: x + 12, z0: z, z1: z + 12, h: 8, kind: 'tank', color: [0.6, 0.62, 0.55] });
    for (const [x, z] of [[B.x0 + 6, B.z0 + 6], [B.x1 - 10, B.z0 + 6], [B.x0 + 6, B.z1 - 10], [B.x1 - 10, B.z1 - 10], [B.gate - 22, B.z0 + 4]]) {
      addB({ x0: x, x1: x + 4, z0: z, z1: z + 4, h: 11, kind: 'watchtower', color: OLIVE });
    }
    for (const [x, z] of [[560, 3330], [900, 3330], [640, 3660], [980, 3660]]) addB({ x0: x, x1: x + 14, z0: z, z1: z + 8, h: 2.6, kind: 'bunker', color: [0.5, 0.5, 0.45] });

    places.aircraft = [
      { type: 'prop', x: 300, z: 2925, h: Math.PI / 2 },
      { type: 'prop', x: 300, z: 2730, h: Math.PI / 2 },
      { type: 'prop', x: 430, z: 2730, h: Math.PI / 2 },
      { type: 'airliner', x: 800, z: 2700, h: 0 },
      { type: 'jet', x: 300, z: 3605, h: Math.PI / 2 },
      { type: 'jet', x: 800, z: 3535, h: Math.PI / 2 },
      { type: 'jet', x: 900, z: 3535, h: Math.PI / 2 },
    ];

    const segDist = (x, z, [x0, z0, x1, z1]) => {
      const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
      const t = clamp(((x - x0) * dx + (z - z0) * dz) / l2, 0, 1);
      return Math.hypot(x - (x0 + dx * t), z - (z0 + dz * t));
    };
    const roadDist = (x, z) => { let d = Infinity; for (const sg of NROADS) d = Math.min(d, segDist(x, z, sg)); return d; };
    const baseDist = (x, z) => Math.hypot(Math.max(B.x0 - x, 0, x - B.x1), Math.max(B.z0 - z, 0, z - B.z1));
    const hash2 = (i, j) => {
      let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + 1013904223) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const vnoise = (x, z) => {
      const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
      const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
      const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    function rawHeight(x, z) {
      const edge = ss(TER.x0, TER.x0 + 300, x) * (1 - ss(SEA_X - 260, SEA_X - 12, x)) * (1 - ss(TER.z1 - 300, TER.z1, z));
      const bd = baseDist(x, z);
      const low = (58 * ss(3350, 4600, z) + 16 * (vnoise(x / 480, z / 480) - 0.5) * ss(3400, 3900, z)) * ss(20, 220, bd);
      let ridge = 0, amp = 1, f = 1 / 520, tot = 0;
      for (let o = 0; o < 4; o++) {
        const n = 1 - Math.abs(vnoise(x * f + o * 17.3, z * f - o * 9.1) * 2 - 1);
        ridge += n * n * amp; tot += amp; amp *= 0.5; f *= 2.05;
      }
      ridge /= tot;
      const peakAmp = 330 * ss(3300, 3950, z) + 200 * ss(4500, 5100, z);
      const cd = Math.hypot(Math.max(B.x0 - 650 - x, 0, x - B.x1 - 650), Math.max(3545 - z, 0, z - 3665));
      const mask = ss(14, 85, roadDist(x, z)) * ss(30, 180, bd) * ss(20, 220, cd) * ss(NORTH_Z, NORTH_Z + 180, z);
      return Math.max(0, (Math.max(0, low) + Math.max(0, ridge - 0.22) * 1.3 * peakAmp * mask) * edge);
    }
    const HG = new Float32Array(TER.nx * TER.nz);
    for (let j = 0; j < TER.nz; j++) for (let i = 0; i < TER.nx; i++) HG[i + j * TER.nx] = rawHeight(TER.x0 + i * TER.ts, TER.z0 + j * TER.ts);
    function terrainAt(x, z) {
      const gx = (x - TER.x0) / TER.ts, gz = (z - TER.z0) / TER.ts;
      const i = clamp(Math.floor(gx), 0, TER.nx - 2), j = clamp(Math.floor(gz), 0, TER.nz - 2);
      const fx = clamp(gx - i, 0, 1), fz = clamp(gz - j, 0, 1);
      const k = i + j * TER.nx;
      const h00 = HG[k], h10 = HG[k + 1], h01 = HG[k + TER.nx], h11 = HG[k + TER.nx + 1];
      return fx >= fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h11 - h01) * fx + (h01 - h00) * fz;
    }

    let trees = 0;
    for (let k = 0; k < 9000 && trees < 1500; k++) {
      const x = TER.x0 + 40 + R2() * (SEA_X - 80 - TER.x0), z = NORTH_Z + 30 + R2() * (ZMAX + 250 - NORTH_Z);
      if (baseDist(x, z) < 30 || roadDist(x, z) < 13) continue;
      const y = terrainAt(x, z);
      if (y > 170 - R2() * 40) continue;
      if (Math.abs(terrainAt(x + 3, z) - y) + Math.abs(terrainAt(x, z + 3) - y) > 4.5) continue;
      const pr = { kind: 'pine', x, z, y, s: 1 + R2() * 1.1, solid: true };
      props.push(pr);
      addSolid({ x0: x - 0.45 * pr.s, x1: x + 0.45 * pr.s, z0: z - 0.45 * pr.s, z1: z + 0.45 * pr.s, h: y + 6, ref: pr, prop: true });
      trees++;
    }
    {
      const x = 400, z = 4530, y = terrainAt(x, z);
      const b = { x0: x - 7, x1: x + 7, z0: z, z1: z + 10, h: y + 7, y, kind: 'lookout', color: [0.55, 0.42, 0.3] };
      buildings.push(b);
      addSolid({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, h: b.h, ref: b });
    }
    for (const [x, z] of [[392, 4516], [612, 2668], [300, 3392]]) places.weapons.push({ id: places.weapons.length, kind: 'sniper', x, z, y: terrainAt(x, z) * (z > NORTH_Z ? 1 : 0) });
    seen = new Uint32Array(solids.length);

    function groundAt(x, z) {
      for (const r of ramps) {
        if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
        const t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
        return r.h * (r.dir > 0 ? t : 1 - t);
      }
      if (z > TER.z0 && x > TER.x0 && x < TER.x1 && z < TER.z1) return terrainAt(x, z);
      if (x < SEA_X && x >= 0 && z >= 0 && !(z > RIVER[0] && z < RIVER[1])) {
        const i = Math.floor(x / S), j = Math.floor(z / S);
        if (i < NN - 1 && j < NNZ - 1) {
          const c = cellAt(i, j);
          if (c && c.roads && x >= c.slab.x0 && x <= c.slab.x1 && z >= c.slab.z0 && z <= c.slab.z1) {
            if (c.district !== 'airport' && c.district !== 'park' && x >= c.lot.x0 && x <= c.lot.x1 && z >= c.lot.z0 && z <= c.lot.z1) return 0.16;
            return 0.15;
          }
        }
      }
      return 0;
    }

    function nearestNode(x, z) {
      const i0 = Math.round(x / S), j0 = Math.round(z / S);
      let best = null, bd = Infinity;
      for (let r = 0; r < 12 && !best; r++) {
        for (let dj = -r - 1; dj <= r + 1; dj++) for (let di = -r - 1; di <= r + 1; di++) {
          const n = nodeAt(i0 + di, j0 + dj);
          if (!n || !n.alive) continue;
          const dd = Math.hypot(n.x - x, n.z - z);
          if (dd < bd) { bd = dd; best = n; }
        }
      }
      return best;
    }
    function nearestEdge(x, z) {
      const n = nearestNode(x, z);
      if (!n) return null;
      let best = null, bd = Infinity;
      const cands = new Set();
      for (const id of [n.id, ...n.adj]) for (const m of nodes[id].adj) { const e = edgeBetween(id, m); if (e) cands.add(e); }
      for (const e of cands) {
        const dx = e.bx - e.ax, dz = e.bz - e.az;
        const t = clamp(((x - e.ax) * dx + (z - e.az) * dz) / (e.len * e.len), 0, 1);
        const dd = Math.hypot(x - (e.ax + dx * t), z - (e.az + dz * t));
        if (dd < bd) { bd = dd; best = { edge: e, t, dist: dd }; }
      }
      return best;
    }
    function path(fromId, toId) {
      if (fromId === toId) return [fromId];
      const prev = new Map([[fromId, -1]]);
      const q = [fromId];
      for (let h = 0; h < q.length; h++) {
        const n = q[h];
        if (n === toId) break;
        for (const m of nodes[n].adj) if (!prev.has(m)) { prev.set(m, n); q.push(m); }
      }
      if (!prev.has(toId)) return null;
      const out = [];
      for (let c = toId; c !== -1; c = prev.get(c)) out.push(c);
      return out.reverse();
    }
    function lineOfSight(ax, az, bx, bz, y = 1.5) {
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.ceil(len / 6);
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        if (blocked(ax + (bx - ax) * t, az + (bz - az) * t, 0.1, y)) return false;
      }
      return true;
    }

    return {
      SIZE, ZMAX, NORTH_Z, S, NN, NNZ, RW, RW_HWY, SIDEWALK, RIVER, SEA_X, BEACH_X, QUAY_Z, BRIDGES, RING, POND, NAMES, BASE, NROADS,
      terrain: { ...TER, H: HG }, terrainAt, inBase, addSolid,
      nodes, roadNodes, edges, edgeBetween, cells, buildings, props, ramps, parking, places, solids, rails,
      district, isWater, onBridge, groundAt, query, blocked, nearestNode, nearestEdge, path, lineOfSight,
      nameAt: (x, z) => NAMES[district(x, z)] || '',
    };
  }

  const api = { generate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.PixelWorld = api;
})();
