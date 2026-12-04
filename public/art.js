(function () {
  'use strict';

  const { Builder } = window.PixelEngine;
  const CHUNK = 200;
  const T1 = [1, 1, 1, 2], T2 = [1, 1, 1, 3], T3 = [1, 1, 1, 4], T2E = [1, 1, 1, 5], T3E = [1, 1, 1, 6];
  const glow = (c) => [c[0], c[1], c[2], 1];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const shade = (c, k) => [clamp(c[0] * k, 0, 1), clamp(c[1] * k, 0, 1), clamp(c[2] * k, 0, 1)];
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  const GROUND = {
    downtown: [0.5, 0.5, 0.53], midtown: [0.47, 0.48, 0.48], suburb: [0.38, 0.62, 0.3], industrial: [0.42, 0.4, 0.37],
    docks: [0.45, 0.45, 0.47], park: [0.36, 0.64, 0.28], airport: [0.42, 0.62, 0.32], beach: [0.92, 0.82, 0.58],
    quay: [0.5, 0.5, 0.52], wild: [0.33, 0.55, 0.27], river: [0.33, 0.55, 0.27], sea: [0.92, 0.82, 0.58],
    mountain: [0.3, 0.52, 0.26], base: [0.46, 0.48, 0.44],
  };
  const ASPHALT = [0.2, 0.2, 0.23], HWY = [0.17, 0.17, 0.2], SIDE = [0.66, 0.66, 0.68], LINE = [0.95, 0.85, 0.25], WLINE = [0.92, 0.92, 0.92];
  const WATER = [0.16, 0.42, 0.7];

  function buildWorldChunks(W) {
    const R = rng(99);
    const chunks = new Map();
    const get = (x, z) => {
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      const key = cx * 1000 + cz;
      if (!chunks.has(key)) chunks.set(key, { cx, cz, x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK, b: new Builder() });
      return chunks.get(key).b;
    };
    const jit = (c, a) => c.map((v) => clamp(v + (R() - 0.5) * 2 * a, 0, 1));
    const [r0, r1] = W.RIVER;

    for (const c of W.cells) {
      if (c.district === 'sea' || c.z0 >= W.NORTH_Z) continue;
      const b = get((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2);
      const clipZ = (z0, z1) => {
        const out = [];
        if (z1 <= r0 || z0 >= r1) out.push([z0, z1]);
        else { if (z0 < r0) out.push([z0, r0]); if (z1 > r1) out.push([r1, z1]); }
        return out;
      };
      const x1 = Math.min(c.x1, W.SEA_X);
      const gcol = c.roads ? ASPHALT : GROUND[c.district];
      for (const [z0, z1] of clipZ(c.z0, c.z1)) b.flat(c.x0, z0, x1, z1, 0, gcol);
      if (c.roads && c.district !== 'airport' && c.district !== 'park') {
        for (const [z0, z1] of clipZ(c.slab.z0, c.slab.z1)) {
          if (z1 - z0 < 1) continue;
          b.box(c.slab.x0, 0, z0, Math.min(c.slab.x1, W.SEA_X), 0.15, z1, SIDE);
        }
        const lc = c.district === 'suburb' ? jit(GROUND.suburb, 0.02) : GROUND[c.district];
        for (const [z0, z1] of clipZ(c.lot.z0, c.lot.z1)) if (z1 - z0 > 1 && c.lot.x1 > c.lot.x0) b.flat(c.lot.x0, z0, c.lot.x1, z1, 0.16, lc);
      } else if (c.roads) {
        for (const [z0, z1] of clipZ(c.slab.z0, c.slab.z1)) if (z1 - z0 > 1) b.box(c.slab.x0, 0, z0, c.slab.x1, 0.15, z1, GROUND[c.district]);
      }
    }
    for (const e of W.edges) {
      if (e.north) { drapeRoad(W, e, get); continue; }
      const b = get((e.ax + e.bx) / 2, (e.az + e.bz) / 2);
      const rw = e.rw;
      const col = e.hwy ? HWY : ASPHALT;
      if (e.ax === e.bx) {
        const z0 = Math.min(e.az, e.bz) - rw, z1 = Math.max(e.az, e.bz) + rw;
        b.flat(e.ax - rw, z0, e.ax + rw, z1, 0.02, col);
        for (let z = z0 + rw + 4; z < z1 - rw - 4; z += 10) {
          if (e.hwy) { b.flat(e.ax - 0.2, z, e.ax + 0.2, z + 5, 0.04, LINE); b.flat(e.ax - 5.2, z, e.ax - 4.8, z + 4, 0.04, WLINE); b.flat(e.ax + 4.8, z, e.ax + 5.2, z + 4, 0.04, WLINE); }
          else b.flat(e.ax - 0.15, z, e.ax + 0.15, z + 5, 0.04, LINE);
        }
        if (e.bridge) {
          const zz0 = Math.max(Math.min(e.az, e.bz), r0 - 4), zz1 = Math.min(Math.max(e.az, e.bz), r1 + 4);
          b.box(e.ax - rw - 1, -1.2, zz0, e.ax + rw + 1, 0.01, zz1, [0.55, 0.55, 0.58]);
          for (const z of [r0 + 20, r1 - 20]) b.box(e.ax - 2, -4, z - 2, e.ax + 2, -1.2, z + 2, [0.5, 0.5, 0.52]);
        }
      } else {
        const x0 = Math.min(e.ax, e.bx) - rw, x1 = Math.max(e.ax, e.bx) + rw;
        b.flat(x0, e.az - rw, x1, e.az + rw, 0.02, col);
        for (let x = x0 + rw + 4; x < x1 - rw - 4; x += 10) {
          if (e.hwy) { b.flat(x, e.az - 0.2, x + 5, e.az + 0.2, 0.04, LINE); b.flat(x, e.az - 5.2, x + 4, e.az - 4.8, 0.04, WLINE); b.flat(x, e.az + 4.8, x + 4, e.az + 5.2, 0.04, WLINE); }
          else b.flat(x, e.az - 0.15, x + 5, e.az + 0.15, 0.04, LINE);
        }
      }
      if (!e.hwy && !e.bridge) {
        const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
        const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len;
        const rx = dz, rz = -dx;
        for (const s of [1, -1]) {
          const px = mx + rx * s * (rw + 1.2), pz = mz + rz * s * (rw + 1.2);
          const bb = get(px, pz);
          bb.cbox(px, 3.6, pz, 0.25, 7.2, 0.25, [0.3, 0.3, 0.34], true);
          const ax = px - rx * s * 1.2, az = pz - rz * s * 1.2;
          bb.cbox(ax, 7.1, az, Math.abs(rx) * 2.4 + 0.3, 0.2, Math.abs(rz) * 2.4 + 0.3, [0.3, 0.3, 0.34]);
          bb.cbox(px - rx * s * 2.2, 6.9, pz - rz * s * 2.2, 0.8, 0.22, 0.8, glow([1, 0.9, 0.62]));
          const gx = px - rx * s * 3.2, gz = pz - rz * s * 3.2;
          bb.flat(gx - 3.5, gz - 3.5, gx + 3.5, gz + 3.5, 0.03, [0.3, 0.27, 0.19, 1]);
        }
      }
    }

    for (const r of W.rails) get((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2).box(r.x0, 0, r.z0, r.x1, r.h, r.z1, [0.85, 0.85, 0.88]);

    for (const rw of [...W.places.runways, W.places.runwayBase]) {
      for (let x = rw.x0; x < rw.x1; x += 100) get(x + 50, (rw.z0 + rw.z1) / 2).flat(x, rw.z0, Math.min(x + 100, rw.x1), rw.z1, 0.03, rw === W.places.runwayBase ? [0.26, 0.27, 0.27] : [0.22, 0.22, 0.25]);
      for (let x = rw.x0 + 20; x < rw.x1 - 20; x += 30) get(x, rw.z0).flat(x, (rw.z0 + rw.z1) / 2 - 0.5, x + 15, (rw.z0 + rw.z1) / 2 + 0.5, 0.05, WLINE);
      for (const x of [rw.x0 + 4, rw.x1 - 14]) for (let z = rw.z0 + 4; z < rw.z1 - 4; z += 6) get(x, z).flat(x, z, x + 10, z + 3, 0.05, WLINE);
      for (let x = rw.x0; x <= rw.x1; x += 20) for (const z of [rw.z0 - 1, rw.z1 + 1]) get(x, z).cbox(x, 0.2, z, 0.5, 0.4, 0.5, glow(rw === W.places.runwayBase ? [1, 0.35, 0.2] : [0.3, 0.6, 1]));
    }
    {
      const ap = { x0: 650, x1: 960, z0: 2650, z1: 2760 };
      get(805, 2705).flat(ap.x0, ap.z0, ap.x1, ap.z1, 0.025, [0.38, 0.39, 0.41]);
      for (const x of [360, 820]) for (let z = 2760; z < 2900; z += 20) get(x, z + 10).flat(x - 6, z, x + 6, z + 20, 0.025, [0.3, 0.3, 0.33]);
    }
    buildTerrain(W, get);

    const scratch = new Builder();
    for (const bl of W.buildings) {
      const b = get((bl.x0 + bl.x1) / 2, (bl.z0 + bl.z1) / 2);
      if (bl.h0 != null) { scratch.d.length = 0; buildBuilding(scratch, { ...bl, h: bl.h0 }, R); buildStump(b, bl); }
      else buildBuilding(b, bl, R);
    }
    for (const p of W.props) {
      const b = get(p.x, p.z), start = b.d.length;
      if (p.cutH != null) { scratch.d.length = 0; buildProp(scratch, p, R); buildPropStump(b, p); }
      else buildProp(b, p, R);
      if (p.y) for (let k = start + 1; k < b.d.length; k += 10) b.d[k] += p.y;
    }
    for (const r of W.ramps) {
      const b = get((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
      const hAt = (x, z) => { const t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0); return r.h * (r.dir > 0 ? t : 1 - t); };
      const v = [[r.x0, 0, r.z0], [r.x1, 0, r.z0], [r.x1, 0, r.z1], [r.x0, 0, r.z1]];
      b.hexa([...v, ...v.map(([x, , z]) => [x, Math.max(0.02, hAt(x, z)), z])], [0.95, 0.75, 0.15], true);
      const n = 4;
      for (let k = 0; k < n; k++) {
        const t0 = (k + 0.3) / n, t1 = (k + 0.7) / n;
        if (r.axis === 'x') {
          const xa = r.x0 + (r.x1 - r.x0) * t0, xb = r.x0 + (r.x1 - r.x0) * t1;
          b.quad([xa, hAt(xa, 0) + 0.03, r.z0 + 1], [xb, hAt(xb, 0) + 0.03, r.z0 + 1], [xb, hAt(xb, 0) + 0.03, r.z1 - 1], [xa, hAt(xa, 0) + 0.03, r.z1 - 1], [0.1, 0.1, 0.12]);
        } else {
          const za = r.z0 + (r.z1 - r.z0) * t0, zb = r.z0 + (r.z1 - r.z0) * t1;
          b.quad([r.x0 + 1, hAt(0, za) + 0.03, za], [r.x0 + 1, hAt(0, zb) + 0.03, zb], [r.x1 - 1, hAt(0, zb) + 0.03, zb], [r.x1 - 1, hAt(0, za) + 0.03, za], [0.1, 0.1, 0.12]);
        }
      }
    }

    const wb = get(1600, 820);
    wb.disc(W.POND.x, 0.06, W.POND.z, W.POND.rx, W.POND.rz, 20, WATER);
    for (let x = -400; x < W.SEA_X; x += 200) {
      const b = get(x + 100, 1600);
      b.flat(x, r0, Math.min(x + 200, W.SEA_X), r1, -0.6, WATER);
      b.quad([x, -0.6, r0], [Math.min(x + 200, W.SEA_X), -0.6, r0], [Math.min(x + 200, W.SEA_X), 0.02, r0], [x, 0.02, r0], [0.55, 0.55, 0.56]);
      b.quad([x, -0.6, r1], [Math.min(x + 200, W.SEA_X), -0.6, r1], [Math.min(x + 200, W.SEA_X), 0.02, r1], [x, 0.02, r1], [0.55, 0.55, 0.56]);
    }
    for (let z = -600; z < W.terrain.z1 + 1200; z += 200) {
      const b = get(W.SEA_X + 100, z + 100);
      b.flat(W.SEA_X, z, W.SEA_X + 2200, z + 200, -0.6, WATER);
      if (z >= 0 && z < W.terrain.z1) b.quad([W.SEA_X, -0.6, z], [W.SEA_X, -0.6, z + 200], [W.SEA_X, 0.02, z + 200], [W.SEA_X, 0.02, z], z < W.QUAY_Z ? [0.5, 0.5, 0.52] : [0.85, 0.75, 0.52]);
    }
    const T = W.terrain;
    for (const [x0, z0, x1, z1] of [[-1400, -1400, 0, W.NORTH_Z], [-1400, W.NORTH_Z, T.x0, T.z1 + 1200], [0, -1400, W.SEA_X, 0], [T.x0, T.z1, W.SEA_X, T.z1 + 1200]]) {
      for (let x = x0; x < x1; x += 400) for (let z = z0; z < z1; z += 400) {
        const b = get(x + 200, z + 200);
        b.flat(x, z, Math.min(x + 400, x1), Math.min(z + 400, z1), -0.01, x === x0 || z === z0 ? GROUND.wild : jit(GROUND.wild, 0.02));
      }
    }
    for (let k = 0; k < 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      const x = 1600 + Math.cos(a) * 2900, z = 1600 + Math.sin(a) * 2900;
      if (x > W.SEA_X || (z > W.NORTH_Z - 150 && x > -900)) continue;
      const r = 260 + R() * 200, h = 220 + R() * 260;
      const b = get(x, z);
      b.frustum(x, -5, z, r, 0, h, 7, () => jit([0.38, 0.45, 0.4], 0.04), R() * 3);
      b.frustum(x, -5 + h * 0.65, z, r * 0.36, 0, h * 0.35 + 1, 7, [0.95, 0.96, 1], R() * 3);
    }

    for (let k = 0; k < 9; k++) {
      const x = T.x0 + 200 + k * 420 + R() * 120, z = T.z1 + 260 + R() * 300;
      const r = 300 + R() * 160, h = 300 + R() * 220;
      const b = get(x, z);
      b.frustum(x, -5, z, r, 0, h, 7, () => jit([0.42, 0.44, 0.42], 0.04), R() * 3);
      b.frustum(x, -5 + h * 0.6, z, r * 0.4, 0, h * 0.4 + 1, 7, [0.95, 0.96, 1], R() * 3);
    }

    return [...chunks.values()];
  }

  function drapeRoad(W, e, get) {
    const rw = e.rw;
    const alongZ = e.ax === e.bx;
    const a0 = alongZ ? Math.min(e.az, e.bz) - rw : Math.min(e.ax, e.bx) - rw, a1 = alongZ ? Math.max(e.az, e.bz) + rw : Math.max(e.ax, e.bx) + rw;
    const c = alongZ ? e.ax : e.az;
    const P = (along, across, lift) => {
      const x = alongZ ? c + across : along, z = alongZ ? along : c + across;
      return [x, W.groundAt(x, z) + lift, z];
    };
    const STEP = 6;
    for (let t = a0; t < a1 - 0.01; t += STEP) {
      const t2 = Math.min(a1, t + STEP);
      const b = get(alongZ ? c : (t + t2) / 2, alongZ ? (t + t2) / 2 : c);
      for (const [u0, u1, col, lift] of [[-rw - 1.5, -rw, [0.42, 0.38, 0.3], 0.05], [rw, rw + 1.5, [0.42, 0.38, 0.3], 0.05], [-rw, 0, ASPHALT, 0.08], [0, rw, ASPHALT, 0.08]]) {
        b.quad(P(t, u0, lift), P(t2, u0, lift), P(t2, u1, lift), P(t, u1, lift), col);
      }
      if (Math.floor((t - a0) / STEP) % 2 === 0 && t > a0 + rw && t2 < a1 - rw) b.quad(P(t, -0.15, 0.11), P(t2, -0.15, 0.11), P(t2, 0.15, 0.11), P(t, 0.15, 0.11), LINE);
    }
    const len = a1 - a0;
    for (let t = a0 + 25; t < a1 - 10; t += 50) {
      for (const sgn of [-1, 1]) {
        const [x, y, z] = P(t, sgn * (rw + 2), 0);
        get(x, z).cbox(x, y + 0.5, z, 0.25, 1, 0.25, [0.9, 0.9, 0.9], true);
        get(x, z).cbox(x, y + 0.9, z, 0.3, 0.15, 0.3, glow([1, 0.4, 0.15]));
      }
    }
    return len;
  }

  function buildTerrain(W, get) {
    const T = W.terrain, H = T.H;
    const hash = (i, j) => { let h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return (h >>> 8) / 16777216; };
    const B = W.BASE;
    const vtx = (i, j) => [T.x0 + i * T.ts, H[i + j * T.nx], T.z0 + j * T.ts];
    for (let j = 0; j < T.nz - 1; j++) for (let i = 0; i < T.nx - 1; i++) {
      const p00 = vtx(i, j), p10 = vtx(i + 1, j), p11 = vtx(i + 1, j + 1), p01 = vtx(i, j + 1);
      const cx = p00[0] + T.ts / 2, cz = p00[2] + T.ts / 2;
      const b = get(cx, cz);
      for (const [a, bb, c] of [[p00, p10, p11], [p00, p11, p01]]) {
        const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const slope = Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1);
        const h = (a[1] + bb[1] + c[1]) / 3;
        const n = hash(i * 2 + (a === p00 && c === p01 ? 1 : 0), j);
        let col;
        if (cx > B.x0 - 4 && cx < B.x1 + 4 && cz > B.z0 - 4 && cz < B.z1 + 4) col = [0.45 + n * 0.03, 0.47 + n * 0.03, 0.43];
        else if (cx > W.SEA_X - 70 && h < 3) col = [0.88 - n * 0.05, 0.79 - n * 0.05, 0.56];
        else if (h > 215 + n * 40) col = [0.93 + n * 0.04, 0.94 + n * 0.04, 0.98];
        else if (slope < 0.72 || h > 160 + n * 30) col = [0.47 + n * 0.06, 0.44 + n * 0.05, 0.41 + n * 0.04];
        else { const k = clamp(1 - h / 260, 0.6, 1); col = [(0.26 + n * 0.05) * k + 0.05, (0.5 + n * 0.06) * k, (0.22 + n * 0.04) * k + 0.04]; }
        b.tri(a, bb, c, col);
      }
    }
  }

  const SEAM = glow([1, 0.42, 0.08]), CHAR = [0.11, 0.1, 0.09];
  function buildStump(b, bl) {
    const { x0, x1, z0, z1, h } = bl;
    if (h <= 0.05) { b.box(x0, 0, z0, x1, 0.12, z1, CHAR); return; }
    b.box(x0, 0, z0, x1, h, z1, bl.color);
    if (h > 3.5) for (let y = 2.4; y < h - 1; y += 4.2) b.box(x0 - 0.1, y, z0 - 0.1, x1 + 0.1, Math.min(y + 1.4, h - 0.3), z1 + 0.1, [0.12, 0.15, 0.22]);
    b.box(x0 + 0.05, h, z0 + 0.05, x1 - 0.05, h + 0.08, z1 - 0.05, CHAR);
    b.box(x0 - 0.06, h - 0.18, z0 - 0.06, x1 + 0.06, h + 0.02, z1 + 0.06, SEAM);
  }
  function buildPropStump(b, p) {
    const s = p.s || 1, h = p.cutH, r = p.kind === 'crane' ? 0.8 : 0.5 * s;
    if (p.kind === 'crane') { for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { b.cbox(p.x + dx, h / 2, p.z + dz, 0.8, h, 0.8, [0.95, 0.7, 0.1], true); b.cbox(p.x + dx, h, p.z + dz, 0.9, 0.12, 0.9, SEAM); } return; }
    b.cbox(p.x, h / 2, p.z, r, h, r, [0.42, 0.28, 0.16], true);
    b.cbox(p.x, h, p.z, r * 1.05, 0.1, r * 1.05, SEAM);
  }
  function buildBuilding(b, bl, R) {
    const { x0, x1, z0, z1, h } = bl;
    const col = bl.color;
    const lit = () => (R() < 0.62 ? glow(R() < 0.8 ? [1, 0.86, 0.55] : [0.6, 0.85, 1]) : [0.12, 0.15, 0.22]);
    switch (bl.kind) {
      case 'tower': {
        const top = bl.setback ? h * (1 - bl.setback) : h;
        b.box(x0, 0, z0, x1, top, z1, col);
        for (let y = 4; y < top - 2; y += 4.2) b.box(x0 - 0.12, y, z0 - 0.12, x1 + 0.12, y + 1.6, z1 + 0.12, lit, true);
        if (bl.setback) {
          const ix = (x1 - x0) * 0.18, iz = (z1 - z0) * 0.18;
          b.box(x0 + ix, top, z0 + iz, x1 - ix, h, z1 - iz, shade(col, 1.08));
          for (let y = top + 3; y < h - 2; y += 4.2) b.box(x0 + ix - 0.12, y, z0 + iz - 0.12, x1 - ix + 0.12, y + 1.6, z1 - iz + 0.12, lit, true);
        }
        b.box(x0 + 1, h, z0 + 1, x1 - 1, h + 1.2, z1 - 1, shade(col, 0.7));
        if (h > 90) b.cbox((x0 + x1) / 2, h + 6, (z0 + z1) / 2, 0.4, 10, 0.4, [0.7, 0.7, 0.75], true), b.cbox((x0 + x1) / 2, h + 11.3, (z0 + z1) / 2, 0.8, 0.8, 0.8, glow([1, 0.2, 0.2]));
        break;
      }
      case 'shop': {
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 - 0.1, 0.6, z0 - 0.1, x1 + 0.1, 2.8, z1 + 0.1, () => (R() < 0.5 ? glow([1, 0.9, 0.7]) : [0.15, 0.2, 0.28]), true);
        if (bl.windows) for (let y = 4.2; y < h - 1.5; y += 3.4) b.box(x0 - 0.1, y, z0 - 0.1, x1 + 0.1, y + 1.3, z1 + 0.1, lit, true);
        if (bl.awning) b.box(x0 - 1.2, 3, z0 - 1.2, x1 + 1.2, 3.3, z1 + 1.2, [[0.85, 0.2, 0.2], [0.2, 0.55, 0.3], [0.2, 0.35, 0.75], [0.9, 0.6, 0.15]][Math.floor(R() * 4)]);
        b.box(x0, h, z0, x1, h + 0.6, z1, shade(col, 0.75));
        break;
      }
      case 'house': {
        b.box(x0, 0, z0, x1, h, z1, col);
        const roof = bl.roof, along = x1 - x0 > z1 - z0;
        const rh = 2.4;
        if (along) {
          const zm = (z0 + z1) / 2;
          b.quad([x0 - 0.5, h, z0 - 0.5], [x1 + 0.5, h, z0 - 0.5], [x1 + 0.5, h + rh, zm], [x0 - 0.5, h + rh, zm], roof, [(x0 + x1) / 2, h, zm]);
          b.quad([x0 - 0.5, h, z1 + 0.5], [x1 + 0.5, h, z1 + 0.5], [x1 + 0.5, h + rh, zm], [x0 - 0.5, h + rh, zm], roof, [(x0 + x1) / 2, h, zm]);
          b.tri([x0 - 0.5, h, z0 - 0.5], [x0 - 0.5, h, z1 + 0.5], [x0 - 0.5, h + rh, zm], col, [(x0 + x1) / 2, h, zm]);
          b.tri([x1 + 0.5, h, z0 - 0.5], [x1 + 0.5, h, z1 + 0.5], [x1 + 0.5, h + rh, zm], col, [(x0 + x1) / 2, h, zm]);
        } else {
          const xm = (x0 + x1) / 2;
          b.quad([x0 - 0.5, h, z0 - 0.5], [x0 - 0.5, h, z1 + 0.5], [xm, h + rh, z1 + 0.5], [xm, h + rh, z0 - 0.5], roof, [xm, h, (z0 + z1) / 2]);
          b.quad([x1 + 0.5, h, z0 - 0.5], [x1 + 0.5, h, z1 + 0.5], [xm, h + rh, z1 + 0.5], [xm, h + rh, z0 - 0.5], roof, [xm, h, (z0 + z1) / 2]);
          b.tri([x0 - 0.5, h, z0 - 0.5], [x1 + 0.5, h, z0 - 0.5], [xm, h + rh, z0 - 0.5], col, [xm, h, (z0 + z1) / 2]);
          b.tri([x0 - 0.5, h, z1 + 0.5], [x1 + 0.5, h, z1 + 0.5], [xm, h + rh, z1 + 0.5], col, [xm, h, (z0 + z1) / 2]);
        }
        b.box(x0 - 0.08, 1.2, z0 - 0.08, x1 + 0.08, 2.3, z1 + 0.08, () => (R() < 0.55 ? glow([1, 0.85, 0.5]) : [0.2, 0.28, 0.38]), true);
        break;
      }
      case 'warehouse': {
        b.box(x0, 0, z0, x1, h, z1, col);
        const n = Math.max(2, Math.round((x1 - x0) / 10));
        for (let k = 0; k < n; k++) {
          const xa = x0 + ((x1 - x0) * k) / n, xb = x0 + ((x1 - x0) * (k + 1)) / n;
          b.quad([xa, h, z0], [xb, h, z0], [xb, h + 2.2, z1], [xa, h + 2.2, z1], bl.roof || [0.5, 0.52, 0.55], [(xa + xb) / 2, h - 5, (z0 + z1) / 2]);
          b.quad([xb, h, z0], [xb, h + 2.2, z1], [xb, h, z1], [xb, h, z0], shade(col, 0.9), [(xa + xb) / 2, h - 5, (z0 + z1) / 2]);
        }
        b.box(x0 + (x1 - x0) * 0.3, 0, z0 - 0.1, x0 + (x1 - x0) * 0.7, h * 0.55, z0 + 0.1, [0.35, 0.35, 0.38], true);
        break;
      }
      case 'container':
        for (let y = 0; y < h - 0.1; y += 2.6) b.box(x0, y, z0, x1, y + 2.5, z1, shade(bl.color, 0.9 + R() * 0.2));
        break;
      case 'hangar':
        b.box(x0, 0, z0, x1, h * 0.65, z1, col);
        b.quad([x0, h * 0.65, z0], [x1, h * 0.65, z0], [x1, h, (z0 + z1) / 2], [x0, h, (z0 + z1) / 2], [0.55, 0.57, 0.6], [(x0 + x1) / 2, 0, (z0 + z1) / 2]);
        b.quad([x0, h * 0.65, z1], [x1, h * 0.65, z1], [x1, h, (z0 + z1) / 2], [x0, h, (z0 + z1) / 2], [0.55, 0.57, 0.6], [(x0 + x1) / 2, 0, (z0 + z1) / 2]);
        b.box(x0 + 6, 0, z1 - 0.1, x1 - 6, h * 0.55, z1 + 0.1, [0.25, 0.25, 0.28], true);
        break;
      case 'hospital':
        b.box(x0, 0, z0, x1, h, z1, col);
        for (let y = 4; y < h - 2; y += 4) b.box(x0 - 0.1, y, z0 - 0.1, x1 + 0.1, y + 1.5, z1 + 0.1, lit, true);
        b.cbox((x0 + x1) / 2, h + 3, z0 + 1, 6, 1.8, 0.6, glow([1, 0.15, 0.15]));
        b.cbox((x0 + x1) / 2, h + 3, z0 + 1, 1.8, 6, 0.6, glow([1, 0.15, 0.15]));
        break;
      case 'police':
        b.box(x0, 0, z0, x1, h, z1, col);
        for (let y = 4; y < h - 2; y += 4) b.box(x0 - 0.1, y, z0 - 0.1, x1 + 0.1, y + 1.5, z1 + 0.1, lit, true);
        b.cbox((x0 + x1) / 2 - 3, h + 0.8, z0 + 2, 5, 1.6, 1.2, glow([1, 0.15, 0.2]));
        b.cbox((x0 + x1) / 2 + 3, h + 0.8, z0 + 2, 5, 1.6, 1.2, glow([0.2, 0.35, 1]));
        b.box(x0 - 0.2, h - 2.5, z0 - 0.2, x1 + 0.2, h - 0.8, z0 + 0.2, glow([0.9, 0.95, 1]), true);
        break;
      case 'depot':
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 - 0.2, h - 1.6, z0 - 0.2, x1 + 0.2, h - 0.4, z0 + 0.2, glow([1, 0.95, 0.4]), true);
        b.box(x0 + 4, 0, z0 - 0.1, x1 - 4, 3.6, z0 + 0.1, [0.3, 0.25, 0.15], true);
        break;
      case 'garageWall':
      case 'garageBack':
        b.box(x0, 0, z0, x1, h, z1, col);
        break;
      case 'terminal': {
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 - 0.15, 1, z0 - 0.15, x1 + 0.15, h - 2, z1 + 0.15, () => (R() < 0.6 ? glow([0.7, 0.88, 1]) : [0.25, 0.4, 0.55]), true);
        b.box(x0 - 3, h, z0 - 3, x1 + 3, h + 1, z1 + 3, [0.6, 0.62, 0.66]);
        b.cbox((x0 + x1) / 2, h + 2.4, z0 - 0.5, 40, 2.2, 0.6, glow([0.3, 0.7, 1]));
        for (let x = x0 + 20; x < x1 - 10; x += 45) b.box(x, 3, z1, x + 4, 5, z1 + 18, [0.7, 0.72, 0.75]);
        break;
      }
      case 'fence': {
        const alongX = x1 - x0 > z1 - z0;
        const len = alongX ? x1 - x0 : z1 - z0;
        for (let t = 0; t <= len; t += 4) {
          const px = alongX ? x0 + t : (x0 + x1) / 2, pz = alongX ? (z0 + z1) / 2 : z0 + t;
          b.cbox(px, h / 2, pz, 0.2, h, 0.2, [0.4, 0.42, 0.4], true);
        }
        if (alongX) { for (const y of [0.4, 1.6, 2.8]) b.box(x0, y, (z0 + z1) / 2 - 0.05, x1, y + 0.12, (z0 + z1) / 2 + 0.05, col); b.box(x0, h - 0.2, (z0 + z1) / 2 - 0.3, x1, h, (z0 + z1) / 2 + 0.3, [0.3, 0.3, 0.3]); }
        else { for (const y of [0.4, 1.6, 2.8]) b.box((x0 + x1) / 2 - 0.05, y, z0, (x0 + x1) / 2 + 0.05, y + 0.12, z1, col); b.box((x0 + x1) / 2 - 0.3, h - 0.2, z0, (x0 + x1) / 2 + 0.3, h, z1, [0.3, 0.3, 0.3]); }
        break;
      }
      case 'booth':
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 - 0.1, 1.2, z0 - 0.1, x1 + 0.1, 2.3, z1 + 0.1, glow([0.9, 0.95, 1]), true);
        b.box(x0 - 0.4, h, z0 - 0.4, x1 + 0.4, h + 0.3, z1 + 0.4, [0.8, 0.15, 0.15]);
        b.box(x0 - 20, 1, z1 + 0.5, x0, 1.25, z1 + 0.8, [0.95, 0.2, 0.2]);
        break;
      case 'barracks':
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 - 0.1, 2, z0 - 0.1, x1 + 0.1, 3.2, z1 + 0.1, () => (R() < 0.4 ? glow([1, 0.9, 0.6]) : [0.2, 0.22, 0.2]), true);
        b.box(x0 - 0.5, h, z0 - 0.5, x1 + 0.5, h + 0.5, z1 + 0.5, shade(col, 0.7));
        break;
      case 'watchtower': {
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) b.box(x0 + dx * (x1 - x0 - 0.4), 0, z0 + dz * (z1 - z0 - 0.4), x0 + dx * (x1 - x0 - 0.4) + 0.4, h - 3, z0 + dz * (z1 - z0 - 0.4) + 0.4, [0.35, 0.3, 0.22]);
        b.box(x0 - 0.5, h - 3, z0 - 0.5, x1 + 0.5, h - 2.6, z1 + 0.5, [0.35, 0.3, 0.22]);
        b.box(x0 - 0.5, h - 2.6, z0 - 0.5, x1 + 0.5, h - 1.6, z1 + 0.5, col);
        b.box(x0 - 0.8, h - 0.4, z0 - 0.8, x1 + 0.8, h, z1 + 0.8, shade(col, 0.7));
        b.cbox(x1, h - 0.9, z1, 0.5, 0.5, 0.5, glow([1, 0.95, 0.7]));
        break;
      }
      case 'bunker':
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 + 2, h * 0.5, z0 - 0.1, x1 - 2, h * 0.75, z0 + 0.1, [0.05, 0.05, 0.05], true);
        break;
      case 'lookout': {
        const y = bl.y, hh = h - y;
        b.box(x0, y - 4, z0, x1, y + 0.6, z1, [0.45, 0.42, 0.38]);
        for (const [px, pz] of [[x0 + 0.5, z0 + 0.5], [x1 - 0.5, z0 + 0.5], [x0 + 0.5, z1 - 0.5], [x1 - 0.5, z1 - 0.5]]) b.cbox(px, y + hh / 2, pz, 0.4, hh, 0.4, col, true);
        b.box(x0 - 1, y + hh - 0.4, z0 - 1, x1 + 1, y + hh, z1 + 1, shade(col, 0.8));
        b.box(x0, y + 0.6, z0, x1, y + 1.6, z0 + 0.2, col);
        break;
      }
      case 'chimney':
        b.box(x0, 0, z0, x1, h, z1, col);
        b.box(x0 - 0.2, h - 3, z0 - 0.2, x1 + 0.2, h - 2, z1 + 0.2, [0.9, 0.9, 0.9]);
        break;
      default:
        b.box(x0, 0, z0, x1, h, z1, col);
    }
  }

  function buildProp(b, p, R) {
    const { x, z, s } = p;
    const jit = (c, a) => c.map((v) => clamp(v + (R() - 0.5) * 2 * a, 0, 1));
    switch (p.kind) {
      case 'tree': {
        b.cbox(x, 1.2 * s, z, 0.5 * s, 2.4 * s, 0.5 * s, [0.42, 0.28, 0.16], true);
        const c = jit([0.3, 0.6, 0.25], 0.06);
        b.cbox(x, 3.4 * s, z, 3.2 * s, 2.6 * s, 3.2 * s, c);
        b.cbox(x + 0.5 * s, 4.9 * s, z - 0.4 * s, 2 * s, 1.4 * s, 2 * s, shade(c, 1.1));
        break;
      }
      case 'pine': {
        b.cbox(x, 0.9 * s, z, 0.6 * s, 1.8 * s, 0.6 * s, [0.42, 0.28, 0.16], true);
        const c = jit([0.15, 0.45, 0.26], 0.04);
        b.frustum(x, 1.4 * s, z, 2.6 * s, 0, 4 * s, 6, c, R() * 3);
        b.frustum(x, 3.4 * s, z, 1.9 * s, 0, 3.4 * s, 6, shade(c, 1.1), R() * 3);
        break;
      }
      case 'palm': {
        for (let k = 0; k < 5; k++) b.cbox(x + k * 0.12 * s, (0.8 + k * 1.4) * s, z, 0.45 * s, 1.4 * s, 0.45 * s, [0.55, 0.42, 0.25], true);
        const tx = x + 0.6 * s, ty = 7.4 * s;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          b.quad([tx, ty, z], [tx + Math.cos(a + 0.25) * 1.2 * s, ty + 0.4, z + Math.sin(a + 0.25) * 1.2 * s], [tx + Math.cos(a) * 3.8 * s, ty - 1.4 * s, z + Math.sin(a) * 3.8 * s], [tx + Math.cos(a - 0.25) * 1.2 * s, ty + 0.4, z + Math.sin(a - 0.25) * 1.2 * s], [0.2, 0.6, 0.25]);
        }
        break;
      }
      case 'umbrella':
        b.cbox(x, 1.2, z, 0.12, 2.4, 0.12, [0.9, 0.9, 0.9], true);
        b.frustum(x, 2.2, z, 1.8, 0, 0.8, 8, p.color);
        b.flat(x - 1, z + 1.2, x + 1, z + 2.8, 0.05, [0.95, 0.95, 0.95]);
        break;
      case 'crane':
        for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) b.cbox(x + dx, 8, z + dz, 0.8, 16, 0.8, [0.95, 0.7, 0.1], true);
        b.cbox(x, 17, z, 10, 2, 10, [0.95, 0.7, 0.1]);
        b.cbox(x + 12, 19.5, z, 46, 1.5, 2, [0.95, 0.7, 0.1]);
        b.cbox(x - 2, 21, z, 5, 3, 4, [0.85, 0.85, 0.85]);
        b.cbox(x + 30, 12, z, 0.15, 13, 0.15, [0.2, 0.2, 0.2], true);
        break;
      case 'plane': {
        const y = p.h || 0;
        b.cbox(x, y + 2.2, z, 3, 3, 22, [0.92, 0.93, 0.96]);
        b.cbox(x, y + 2.4, z + 1, 24, 0.5, 4, [0.85, 0.86, 0.9]);
        b.cbox(x, y + 5, z - 9.5, 0.5, 5, 3, [0.85, 0.2, 0.2]);
        b.cbox(x, y + 2.6, z - 9.5, 8, 0.4, 2.4, [0.85, 0.86, 0.9]);
        b.cbox(x, y + 2.8, z + 10.6, 2.4, 1.6, 1.2, [0.15, 0.2, 0.3]);
        if (!y) for (const dx of [-3, 3]) b.cbox(x + dx, 0.5, z + 1, 0.4, 1, 0.8, [0.1, 0.1, 0.1]);
        break;
      }
      default:
        break;
    }
  }

  function buildCar(spec, type) {
    const b = new Builder();
    const L = spec.len, Wd = spec.wid, H = spec.hgt;
    const hl = L / 2, hw = Wd / 2;
    const glass = [0.12, 0.16, 0.24];
    const tyre = [0.08, 0.08, 0.09];
    const bodyTop = type === 'van' ? H : H * 0.55;
    b.box(-hw, 0.35, -hl, hw, bodyTop, hl, T1, false);
    if (type === 'van') {
      b.box(-hw + 0.05, H * 0.55, hl - 1.2, hw - 0.05, H - 0.25, hl + 0.02, glass);
      b.box(-hw - 0.02, H * 0.6, hl - 1.6, hw + 0.02, H - 0.35, hl - 0.6, glass);
    } else {
      const cabF = type === 'sports' ? 0.15 : 0.25, cabB = type === 'compact' ? -0.38 : -0.3;
      const zf = L * cabF, zb = L * cabB;
      b.hexa([[-hw + 0.05, bodyTop, zb], [hw - 0.05, bodyTop, zb], [hw - 0.05, bodyTop, zf], [-hw + 0.05, bodyTop, zf],
        [-hw + 0.22, H, zb + 0.35], [hw - 0.22, H, zb + 0.35], [hw - 0.22, H, zf - 0.45], [-hw + 0.22, H, zf - 0.45]], glass, true);
      b.box(-hw + 0.24, H - 0.02, zb + 0.4, hw - 0.24, H + 0.05, zf - 0.5, T1);
    }
    b.box(-hw + 0.15, 0.55, hl - 0.02, -hw + 0.55, 0.8, hl + 0.06, glow([1, 0.97, 0.78]));
    b.box(hw - 0.55, 0.55, hl - 0.02, hw - 0.15, 0.8, hl + 0.06, glow([1, 0.97, 0.78]));
    b.box(-hw + 0.15, 0.6, -hl - 0.06, -hw + 0.6, 0.8, -hl + 0.02, glow([1, 0.1, 0.12]));
    b.box(hw - 0.6, 0.6, -hl - 0.06, hw - 0.15, 0.8, -hl + 0.02, glow([1, 0.1, 0.12]));
    b.box(-hw + 0.1, 0.2, hl - 0.1, hw - 0.1, 0.45, hl + 0.1, [0.15, 0.15, 0.17]);
    b.box(-hw + 0.1, 0.2, -hl - 0.1, hw - 0.1, 0.45, -hl + 0.1, [0.15, 0.15, 0.17]);
    const wz = L * 0.32;
    for (const [x, zz] of [[-hw, wz], [hw, wz], [-hw, -wz], [hw, -wz]]) b.cylX(x, 0.36, zz, 0.36, 0.3, 8, tyre, [0.6, 0.6, 0.65]);
    if (type === 'taxi') b.cbox(0, H + 0.22, -0.2, 0.9, 0.3, 0.4, glow([1, 0.95, 0.4]));
    if (type === 'police') {
      b.box(-hw + 0.02, 0.4, -L * 0.2, hw - 0.02, bodyTop - 0.05, L * 0.2, [0.95, 0.95, 0.97]);
      b.cbox(-0.35, H + 0.18, -0.3, 0.6, 0.22, 0.35, T2E);
      b.cbox(0.35, H + 0.18, -0.3, 0.6, 0.22, 0.35, T3E);
    }
    if (type === 'sports') b.box(-hw + 0.1, H * 0.62, -hl + 0.05, hw - 0.1, H * 0.7, -hl + 0.45, [0.1, 0.1, 0.12]);
    return b;
  }

  function buildTank(spec) {
    const b = new Builder();
    const hl = spec.len / 2, hw = spec.wid / 2;
    const track = [0.1, 0.1, 0.11], wheel = [0.22, 0.23, 0.2], dark = [0.13, 0.14, 0.12];
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -hw : hw - 0.75, x1 = s < 0 ? -hw + 0.75 : hw;
      b.box(x0, 0.08, -hl + 0.3, x1, 1.0, hl - 0.3, track);
      b.hexa([[x0, 0.25, hl - 0.3], [x1, 0.25, hl - 0.3], [x1, 0.95, hl - 0.3], [x0, 0.95, hl - 0.3], [x0, 0.45, hl + 0.05], [x1, 0.45, hl + 0.05], [x1, 0.85, hl + 0.05], [x0, 0.85, hl + 0.05]], track, true);
      for (let k = 0; k < 6; k++) b.cylX(s * (hw + 0.02), 0.45, -hl + 0.9 + k * ((spec.len - 1.8) / 5), 0.38, 0.08, 8, wheel, [0.4, 0.42, 0.36]);
      b.box(x0 - 0.04, 1.0, -hl + 0.1, x1 + 0.04, 1.1, hl - 0.1, T1);
    }
    b.box(-hw + 0.7, 0.45, -hl + 0.35, hw - 0.7, 1.55, hl - 1.4, T1);
    b.hexa([[-hw + 0.7, 0.45, hl - 1.4], [hw - 0.7, 0.45, hl - 1.4], [hw - 0.7, 1.55, hl - 1.4], [-hw + 0.7, 1.55, hl - 1.4],
      [-hw + 0.7, 0.6, hl - 0.25], [hw - 0.7, 0.6, hl - 0.25], [hw - 0.7, 1.15, hl - 0.25], [-hw + 0.7, 1.15, hl - 0.25]], T1, true);
    b.box(-hw + 0.75, 1.1, hl - 0.8, -hw + 1.1, 1.3, hl - 0.4, glow([1, 0.95, 0.75]));
    b.box(hw - 1.1, 1.1, hl - 0.8, hw - 0.75, 1.3, hl - 0.4, glow([1, 0.95, 0.75]));
    b.box(-hw + 1.0, 1.2, -hl + 0.3, hw - 1.0, 1.5, -hl + 0.38, dark);
    b.box(-0.9, 1.55, -hl + 0.6, 0.9, 1.65, -hl + 1.6, dark);
    return b;
  }
  function buildTankTurret() {
    const b = new Builder();
    const dark = [0.13, 0.14, 0.12];
    b.hexa([[-1.35, 0, -1.7], [1.35, 0, -1.7], [1.35, 0, 1.25], [-1.35, 0, 1.25], [-1.15, 0.85, -1.55], [1.15, 0.85, -1.55], [1.05, 0.8, 1.0], [-1.05, 0.8, 1.0]], T1, true);
    b.box(-0.45, 0.2, 1.1, 0.45, 0.7, 1.6, [0.27, 0.31, 0.2]);
    b.box(-0.13, 0.35, 1.5, 0.13, 0.6, 5.3, dark);
    b.box(-0.18, 0.31, 4.6, 0.18, 0.64, 5.35, dark);
    b.cbox(0.5, 0.92, -0.5, 0.7, 0.16, 0.7, [0.25, 0.29, 0.19]);
    b.cbox(-0.55, 1.05, -0.6, 0.12, 0.3, 0.12, dark);
    b.box(-0.6, 1.1, -0.6, -0.5, 1.18, 0.4, dark);
    b.box(-1.25, 0.1, -1.9, 1.25, 0.7, -1.7, dark);
    return b;
  }

  function buildAircraft(type) {
    const b = new Builder();
    const glass = [0.12, 0.16, 0.24], tyre = [0.08, 0.08, 0.09], strut = [0.5, 0.5, 0.55], dark = [0.2, 0.2, 0.22];
    const wingPair = (y0, y1, rootX, rootZ0, rootZ1, tipX, tipZ0, tipZ1, col) => {
      for (const s of [1, -1]) {
        b.hexa([[s * rootX, y0, rootZ0], [s * tipX, y0, tipZ0], [s * tipX, y0, tipZ1], [s * rootX, y0, rootZ1],
          [s * rootX, y1, rootZ0], [s * tipX, y1, tipZ0], [s * tipX, y1, tipZ1], [s * rootX, y1, rootZ1]], col);
      }
    };
    if (type === 'prop') {
      b.box(-0.6, 0.9, -2.6, 0.6, 2.2, 3.2, T1, false);
      b.hexa([[-0.45, 1.3, -4.3], [0.45, 1.3, -4.3], [0.6, 0.9, -2.6], [-0.6, 0.9, -2.6], [-0.3, 2.0, -4.3], [0.3, 2.0, -4.3], [0.6, 2.2, -2.6], [-0.6, 2.2, -2.6]], T1);
      b.box(-0.55, 1.0, 3.2, 0.55, 2.0, 4.0, [0.3, 0.3, 0.33], false);
      b.cbox(0, 1.5, 4.12, 0.3, 0.3, 0.3, [0.85, 0.85, 0.85]);
      b.cbox(0, 1.5, 4.2, 2.6, 0.18, 0.06, dark); b.cbox(0, 1.5, 4.2, 0.18, 2.6, 0.06, dark);
      b.hexa([[-0.55, 2.2, 0.2], [0.55, 2.2, 0.2], [0.55, 2.2, 2.6], [-0.55, 2.2, 2.6], [-0.5, 2.75, 0.6], [0.5, 2.75, 0.6], [0.5, 2.75, 2.0], [-0.5, 2.75, 2.0]], glass, true);
      b.box(-5.5, 2.7, 0.4, 5.5, 2.92, 2.2, T1, false);
      b.box(-5.5, 2.69, 0.4, -4.7, 2.93, 2.2, [0.9, 0.2, 0.2], false); b.box(4.7, 2.69, 0.4, 5.5, 2.93, 2.2, [0.9, 0.2, 0.2], false);
      for (const s of [1, -1]) b.hexa([[s * 0.6, 1.2, 1.4], [s * 0.7, 1.2, 1.7], [s * 0.7, 1.2, 1.7], [s * 0.6, 1.2, 1.4], [s * 2.6, 2.7, 1.0], [s * 2.7, 2.7, 1.3], [s * 2.7, 2.7, 1.3], [s * 2.6, 2.7, 1.0]], strut);
      b.box(-1.8, 1.65, -4.4, 1.8, 1.8, -3.5, T1, false);
      b.hexa([[-0.06, 1.9, -4.4], [0.06, 1.9, -4.4], [0.06, 1.9, -3.4], [-0.06, 1.9, -3.4], [-0.06, 3.3, -4.5], [0.06, 3.3, -4.5], [0.06, 3.3, -4.0], [-0.06, 3.3, -4.0]], T1);
      b.box(-0.62, 1.4, -2.4, 0.62, 1.6, 3.0, [0.95, 0.95, 0.97], false);
      for (const x of [-1.1, 1.1]) { b.cbox(x, 0.6, 1.2, 0.12, 0.7, 0.12, strut); b.cylX(x, 0.35, 1.2, 0.35, 0.22, 8, tyre, strut); }
      b.cylX(0, 0.3, 3.4, 0.3, 0.18, 8, tyre, strut); b.cbox(0, 0.7, 3.4, 0.1, 0.6, 0.1, strut);
      b.cbox(5.4, 2.8, 1.3, 0.15, 0.15, 0.3, glow([0.2, 1, 0.3])); b.cbox(-5.4, 2.8, 1.3, 0.15, 0.15, 0.3, glow([1, 0.15, 0.15]));
    } else if (type === 'airliner') {
      const white = [0.93, 0.94, 0.96];
      b.box(-1.9, 1.8, -12, 1.9, 5.6, 11, white, false);
      b.hexa([[-1.9, 1.8, 11], [1.9, 1.8, 11], [1.2, 2.6, 15], [-1.2, 2.6, 15], [-1.9, 5.6, 11], [1.9, 5.6, 11], [1.2, 4.4, 15], [-1.2, 4.4, 15]], white);
      b.hexa([[-1.9, 1.8, -12], [1.9, 1.8, -12], [0.6, 4.2, -16], [-0.6, 4.2, -16], [-1.9, 5.6, -12], [1.9, 5.6, -12], [0.6, 5.4, -16], [-0.6, 5.4, -16]], white);
      b.box(-1.25, 3.9, 13.6, 1.25, 4.35, 14.6, glass);
      b.box(-1.95, 4.2, -11, 1.95, 4.6, 10.5, () => glow([1, 0.9, 0.6]), false);
      b.box(-1.96, 2.6, -12, 1.96, 3.1, 11, T1, false);
      wingPair(2.3, 2.75, 1.9, -3.5, 3.5, 14, -9, -6, [0.82, 0.84, 0.88]);
      for (const x of [-7, 7]) { b.box(x - 0.8, 0.9, -1.5, x + 0.8, 2.5, 3.5, [0.7, 0.72, 0.76], false); b.box(x - 0.6, 1.1, 3.5, x + 0.6, 2.3, 3.6, dark); }
      b.hexa([[-0.25, 5.6, -15.5], [0.25, 5.6, -15.5], [0.25, 5.6, -10], [-0.25, 5.6, -10], [-0.25, 12, -16.5], [0.25, 12, -16.5], [0.25, 12, -14], [-0.25, 12, -14]], T1);
      wingPair(5.0, 5.3, 0.6, -16, -12.5, 6, -17, -15.5, [0.82, 0.84, 0.88]);
      for (const [x, z] of [[0, 11], [-3, -1], [3, -1]]) { b.cbox(x, 1.1, z, 0.25, 1.4, 0.25, strut); b.cylX(x, 0.55, z, 0.55, 0.5, 8, tyre, strut); }
      b.cbox(14, 2.6, -7.5, 0.2, 0.2, 0.4, glow([0.2, 1, 0.3])); b.cbox(-14, 2.6, -7.5, 0.2, 0.2, 0.4, glow([1, 0.15, 0.15]));
    } else {
      b.box(-0.8, 1.2, -6, 0.8, 2.4, 4.5, T1, false);
      b.hexa([[-0.8, 1.2, 4.5], [0.8, 1.2, 4.5], [0.05, 1.75, 7.6], [-0.05, 1.75, 7.6], [-0.8, 2.4, 4.5], [0.8, 2.4, 4.5], [0.05, 1.85, 7.6], [-0.05, 1.85, 7.6]], T1);
      b.hexa([[-0.6, 2.4, 1.2], [0.6, 2.4, 1.2], [0.6, 2.4, 4.4], [-0.6, 2.4, 4.4], [-0.4, 3.0, 1.8], [0.4, 3.0, 1.8], [0.3, 2.6, 4.6], [-0.3, 2.6, 4.6]], [0.3, 0.45, 0.55], true);
      wingPair(1.6, 1.85, 0.8, -4.5, 2.5, 5.2, -4.4, -2.8, T1);
      wingPair(1.7, 1.85, 0.8, -6.6, -4.8, 2.8, -6.6, -6.0, T1);
      for (const s of [1, -1]) {
        b.hexa([[s * 0.7, 2.4, -6.2], [s * 0.9, 2.4, -6.2], [s * 0.9, 2.4, -3.8], [s * 0.7, 2.4, -3.8], [s * 1.3, 4.4, -6.6], [s * 1.5, 4.4, -6.6], [s * 1.5, 4.4, -5.6], [s * 1.3, 4.4, -5.6]], T1);
        b.box(s > 0 ? 0.8 : -1.3, 1.3, 0.5, s > 0 ? 1.3 : -0.8, 2.1, 3.2, dark, false);
        b.cbox(s * 3.4, 1.35, 0.2, 0.28, 0.28, 2.6, [0.92, 0.92, 0.9]);
        b.cbox(s * 3.4, 1.35, 1.55, 0.18, 0.18, 0.2, [0.85, 0.2, 0.15]);
      }
      b.box(-0.7, 1.3, -6.15, 0.7, 2.3, -6.0, glow([1, 0.55, 0.15]));
      b.box(-0.82, 1.6, -5, 0.82, 1.8, 4, [0.3, 0.32, 0.3], false);
      for (const [x, z] of [[0, 4.5], [-1.2, -1.5], [1.2, -1.5]]) { b.cbox(x, 0.75, z, 0.14, 0.9, 0.14, strut); b.cylX(x, 0.32, z, 0.32, 0.22, 8, tyre, strut); }
      b.cbox(5.2, 1.75, -3.6, 0.15, 0.15, 0.3, glow([0.2, 1, 0.3])); b.cbox(-5.2, 1.75, -3.6, 0.15, 0.15, 0.3, glow([1, 0.15, 0.15]));
    }
    return b;
  }

  function buildParachute() {
    const b = new Builder();
    const cols = [[0.95, 0.38, 0.12], [0.98, 0.96, 0.92]], under = [[0.72, 0.28, 0.1], [0.78, 0.76, 0.72]];
    const N = 9, R = 6.2, cy = 1.6, spread = 1.05, chordF = 1.5, chordB = -1.6, thick = 0.45;
    const arc = (a, r) => [Math.sin(a) * r, cy + Math.cos(a) * r];
    const ends = [];
    for (let k = 0; k < N; k++) {
      const a0 = -spread + (2 * spread * k) / N, a1 = -spread + (2 * spread * (k + 1)) / N;
      const [x0, y0] = arc(a0, R), [x1, y1] = arc(a1, R), [ix0, iy0] = arc(a0, R - thick), [ix1, iy1] = arc(a1, R - thick);
      const zf = (a) => chordF - Math.abs(a) * 0.35, zb = (a) => chordB + Math.abs(a) * 0.25;
      const v = [[ix0, iy0, zb(a0)], [ix1, iy1, zb(a1)], [ix1, iy1, zf(a1)], [ix0, iy0, zf(a0)], [x0, y0, zb(a0)], [x1, y1, zb(a1)], [x1, y1, zf(a1)], [x0, y0, zf(a0)]];
      b.hexa(v, cols[k % 2]);
      b.quad(v[0], v[1], v[2], v[3], under[k % 2], [0, 20, 0]);
      if (k % 2 === 0) ends.push(v[0], v[3]);
      if (k === N - 1) ends.push(v[1], v[2]);
    }
    const line = (p, q, w = 0.022, col = [0.25, 0.25, 0.27]) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz) || 1;
      let ax = -dy / l, ay = dx / l; const al = Math.hypot(ax, ay) || 1; ax = (ax / al) * w; ay = (ay / al) * w;
      b.quad([p[0] - ax, p[1] - ay, p[2]], [p[0] + ax, p[1] + ay, p[2]], [q[0] + ax, q[1] + ay, q[2]], [q[0] - ax, q[1] - ay, q[2]], col, [p[0], p[1], p[2] + 5]);
      b.quad([p[0], p[1], p[2] - w], [p[0], p[1], p[2] + w], [q[0], q[1], q[2] + w], [q[0], q[1], q[2] - w], col, [p[0] + 5, p[1], p[2]]);
    };
    const hands = [[0.3, 2.2, 0.05], [-0.3, 2.2, 0.05]], harness = [[0.24, 1.5, 0], [-0.24, 1.5, 0]];
    for (const e of ends) {
      const side = e[0] >= 0 ? 0 : 1;
      line(e, e[2] < 0 ? hands[side] : harness[side]);
    }
    for (const side of [0, 1]) line(harness[side], hands[side], 0.05, [0.15, 0.15, 0.17]);
    b.box(-0.27, 1.35, -0.17, 0.27, 1.62, -0.13, [0.15, 0.15, 0.17], false);
    return b;
  }

  function buildHeadlightBeams(spec, type) {
    const b = new Builder();
    const hl = spec.len / 2, bike = type === 'bike';
    const lamps = bike ? [0] : [-(spec.wid / 2 - 0.35), spec.wid / 2 - 0.35];
    const y0 = bike ? 0.98 : 0.68, reach = bike ? 18 : 24;
    const segs = 6;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const za = hl + 0.6 + t0 * reach, zb = hl + 0.6 + t1 * reach;
      const wa = (bike ? 0.5 : spec.wid * 0.45) + t0 * (bike ? 5 : 7), wb = (bike ? 0.5 : spec.wid * 0.45) + t1 * (bike ? 5 : 7);
      const i = 0.3 * (1 - t0) * (1 - t0) + 0.02;
      const col = glow([i, i * 0.92, i * 0.7]);
      b.quad([-wa, 0.17, za], [wa, 0.17, za], [wb, 0.17, zb], [-wb, 0.17, zb], col);
    }
    for (const x of lamps) {
      const len = bike ? 9 : 12, w0 = 0.12, w1 = 1.6, drop = 0.55;
      const n0 = [[x - w0, y0 - w0, hl], [x + w0, y0 - w0, hl], [x + w0, y0 + w0, hl], [x - w0, y0 + w0, hl]];
      const n1 = [[x - w1, y0 - drop - w1 * 0.6, hl + len], [x + w1, y0 - drop - w1 * 0.6, hl + len], [x + w1, y0 - drop + w1 * 0.6, hl + len], [x - w1, y0 - drop + w1 * 0.6, hl + len]];
      const col = glow([0.05, 0.047, 0.036]);
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; b.quad(n0[k], n0[k2], n1[k2], n1[k], col); }
      b.cbox(x, y0, hl + 0.05, 0.5, 0.35, 0.05, glow([0.35, 0.33, 0.25]));
    }
    return b;
  }

  function buildBike(withRider) {
    const b = new Builder();
    const tyre = [0.08, 0.08, 0.09], chrome = [0.62, 0.62, 0.68], suit = [0.15, 0.15, 0.2];
    b.cylX(0, 0.42, 0.75, 0.42, 0.2, 8, tyre, chrome);
    b.cylX(0, 0.42, -0.75, 0.42, 0.24, 8, tyre, chrome);
    b.cbox(0, 0.68, 0, 0.32, 0.36, 1.2, [0.2, 0.2, 0.22]);
    b.cbox(0, 0.95, 0.25, 0.5, 0.32, 0.65, T1);
    b.cbox(0, 1.1, 0.7, 0.45, 0.4, 0.3, T1);
    b.cbox(0, 0.98, 0.9, 0.22, 0.14, 0.06, glow([1, 0.97, 0.75]));
    b.cbox(0, 0.98, -0.4, 0.4, 0.14, 0.6, [0.1, 0.1, 0.12]);
    b.cbox(0, 1.0, -0.95, 0.2, 0.12, 0.06, glow([1, 0.1, 0.12]));
    b.cbox(0.24, 0.55, -0.5, 0.12, 0.12, 0.7, chrome);
    if (withRider) {
      b.cbox(0.19, 0.95, -0.15, 0.16, 0.3, 0.6, T2);
      b.cbox(-0.19, 0.95, -0.15, 0.16, 0.3, 0.6, T2);
      b.hexa([[-0.24, 1.1, -0.45], [0.24, 1.1, -0.45], [0.24, 1.1, -0.1], [-0.24, 1.1, -0.1], [-0.23, 1.6, -0.15], [0.23, 1.6, -0.15], [0.23, 1.6, 0.18], [-0.23, 1.6, 0.18]], T1);
      b.cbox(0.28, 1.38, 0.35, 0.11, 0.11, 0.5, T1);
      b.cbox(-0.28, 1.38, 0.35, 0.11, 0.11, 0.5, T1);
      b.cbox(0, 1.82, 0.08, 0.36, 0.34, 0.4, suit);
      b.cbox(0, 1.82, 0.28, 0.28, 0.12, 0.04, [0.3, 0.6, 0.9]);
    }
    return b;
  }

  const HAIR_COLORS = [[0.1, 0.08, 0.07], [0.36, 0.22, 0.12], [0.86, 0.7, 0.4], [0.62, 0.62, 0.64], [0.62, 0.26, 0.1]];
  const HEAD_STYLES = 6;
  function buildHead(style, hc) {
    const b = new Builder();
    const dark = [0.06, 0.06, 0.07];
    b.box(-0.07, 1.6, -0.07, 0.07, 1.7, 0.07, T3, false);
    b.box(-0.15, 1.68, -0.15, 0.15, 1.98, 0.15, T3, false);
    for (const s of [1, -1]) {
      b.box(s > 0 ? 0.15 : -0.175, 1.78, -0.03, s > 0 ? 0.175 : -0.15, 1.87, 0.04, T3, false);
      const x0 = s > 0 ? 0.035 : -0.095, x1 = s > 0 ? 0.095 : -0.035;
      b.box(x0, 1.83, 0.15, x1, 1.875, 0.157, [0.95, 0.95, 0.95], false);
      b.box(s > 0 ? 0.05 : -0.08, 1.832, 0.157, s > 0 ? 0.08 : -0.05, 1.872, 0.162, dark, false);
      b.box(x0 - 0.005, 1.89, 0.15, x1 + 0.005, 1.91, 0.158, hc, false);
    }
    b.box(-0.028, 1.77, 0.15, 0.028, 1.835, 0.195, T3, false);
    b.box(-0.045, 1.725, 0.15, 0.045, 1.745, 0.156, [0.58, 0.26, 0.22], false);
    const shortHair = () => {
      b.box(-0.162, 1.93, -0.165, 0.162, 2.03, 0.13, hc, false);
      b.box(-0.163, 1.78, -0.168, 0.163, 1.97, -0.13, hc, false);
      for (const s of [1, -1]) b.box(s > 0 ? 0.148 : -0.168, 1.86, -0.15, s > 0 ? 0.168 : -0.148, 1.97, 0.06, hc, false);
      b.box(-0.162, 1.96, 0.12, 0.162, 2.02, 0.165, hc, false);
    };
    if (style === 0) shortHair();
    else if (style === 1) {
      shortHair();
      b.box(-0.17, 1.6, -0.19, 0.17, 1.98, -0.13, hc, false);
      for (const s of [1, -1]) b.box(s > 0 ? 0.15 : -0.18, 1.66, -0.16, s > 0 ? 0.18 : -0.15, 1.92, 0.02, hc, false);
    } else if (style === 2) {
      b.box(-0.152, 1.955, -0.152, 0.152, 1.99, 0.14, hc, false);
      b.box(-0.153, 1.8, -0.156, 0.153, 1.96, -0.148, hc, false);
    } else if (style === 3) {
      shortHair();
      b.box(-0.168, 1.95, -0.168, 0.168, 2.07, 0.165, T1, false);
      b.box(-0.13, 1.95, 0.15, 0.13, 1.98, 0.31, T1, false);
      b.cbox(0, 2.08, 0, 0.05, 0.02, 0.05, T1);
    } else if (style === 4) {
      shortHair();
      b.box(-0.172, 1.94, -0.172, 0.172, 1.99, 0.172, dark, false);
      b.box(-0.185, 1.99, -0.19, 0.185, 2.09, 0.19, [0.1, 0.13, 0.3], false);
      b.box(-0.14, 1.94, 0.16, 0.14, 1.965, 0.29, dark, false);
      b.box(-0.03, 2.0, 0.19, 0.03, 2.05, 0.196, glow([1, 0.82, 0.3]), false);
    } else {
      b.box(-0.185, 1.9, -0.19, 0.185, 2.06, 0.185, [0.32, 0.38, 0.24], false);
      b.box(-0.2, 1.89, -0.2, 0.2, 1.93, 0.21, [0.28, 0.33, 0.21], false);
      b.box(-0.17, 2.06, -0.17, 0.17, 2.09, 0.16, [0.3, 0.36, 0.22], false);
    }
    return b;
  }

  function buildHumanParts() {
    const torso = new Builder();
    torso.hexa([[-0.2, 0.95, -0.12], [0.2, 0.95, -0.12], [0.2, 0.95, 0.12], [-0.2, 0.95, 0.12], [-0.26, 1.52, -0.14], [0.26, 1.52, -0.14], [0.26, 1.52, 0.14], [-0.26, 1.52, 0.14]], T1);
    torso.box(-0.3, 1.47, -0.135, 0.3, 1.62, 0.135, T1, false);
    torso.box(-0.12, 1.58, -0.11, 0.12, 1.645, 0.11, T1, false);
    torso.box(-0.205, 0.82, -0.125, 0.205, 0.97, 0.125, T2, false);
    torso.box(-0.21, 0.92, -0.13, 0.21, 0.985, 0.13, [0.12, 0.1, 0.08], false);
    torso.box(-0.03, 0.925, 0.13, 0.03, 0.98, 0.136, [0.75, 0.7, 0.45], false);
    torso.box(-0.012, 1.0, 0.12, 0.012, 1.56, 0.14, [0.15, 0.15, 0.17], false);
    const heads = [];
    for (let st = 0; st < HEAD_STYLES; st++) heads.push(HAIR_COLORS.map((hc) => buildHead(st, hc)));
    const upperArm = new Builder();
    upperArm.box(-0.075, -0.34, -0.075, 0.075, 0.05, 0.075, T1, false);
    const foreArm = new Builder();
    foreArm.box(-0.06, -0.28, -0.06, 0.06, 0.01, 0.06, T3, false);
    foreArm.box(-0.066, -0.37, -0.05, 0.066, -0.27, 0.075, T3, false);
    foreArm.box(-0.07, -0.33, 0.06, -0.02, -0.29, 0.1, T3, false);
    const thigh = new Builder();
    thigh.box(-0.095, -0.47, -0.1, 0.095, 0.03, 0.1, T2, false);
    const shin = new Builder();
    shin.box(-0.085, -0.37, -0.09, 0.085, 0.01, 0.09, T2, false);
    shin.box(-0.095, -0.45, -0.11, 0.095, -0.36, 0.19, [0.1, 0.1, 0.12], false);
    shin.box(-0.097, -0.46, -0.112, 0.097, -0.44, 0.195, [0.75, 0.73, 0.7], false);
    return { torso, heads, upperArm, foreArm, thigh, shin };
  }

  function buildMarkers() {
    const col = new Builder();
    col.frustum(0, 0, 0, 1.6, 1.6, 0.3, 10, T1);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      col.cbox(Math.cos(a) * 1.6, 1.6, Math.sin(a) * 1.6, 0.18, 3.2, 0.18, T2E);
    }
    col.cbox(0, 3.6, 0, 0.9, 0.9, 0.9, T2E);
    const ring = new Builder();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, a2 = ((k + 1) / 12) * Math.PI * 2;
      const r = 7;
      const p0 = [Math.cos(a) * r, 7 + Math.sin(a) * r, 0], p1 = [Math.cos(a2) * r, 7 + Math.sin(a2) * r, 0];
      ring.hexa([[p0[0], p0[1], -0.4], [p1[0], p1[1], -0.4], [p1[0] * 0.88, 7 + (p1[1] - 7) * 0.88, -0.4], [p0[0] * 0.88, 7 + (p0[1] - 7) * 0.88, -0.4],
        [p0[0], p0[1], 0.4], [p1[0], p1[1], 0.4], [p1[0] * 0.88, 7 + (p1[1] - 7) * 0.88, 0.4], [p0[0] * 0.88, 7 + (p0[1] - 7) * 0.88, 0.4]], T2E);
    }
    const pkg = new Builder();
    pkg.cbox(0, 0, 0, 0.9, 0.9, 0.9, T2E);
    pkg.cbox(0, 0, 0, 1.0, 0.25, 1.0, [0.95, 0.95, 0.95, 1]);
    return { col, ring, pkg };
  }

  function buildWeapons() {
    const mk = (fn) => { const b = new Builder(); fn(b); return b; };
    const metal = [0.22, 0.22, 0.25], dark = [0.08, 0.08, 0.1], wood = [0.5, 0.32, 0.17], steel = [0.75, 0.77, 0.8], olive = [0.3, 0.38, 0.2];
    return {
      pistol: mk((b) => { b.box(-0.04, -0.9, 0, 0.04, -0.6, 0.09, metal, false); b.box(-0.035, -0.69, -0.13, 0.035, -0.6, 0, dark, false); }),
      smg: mk((b) => { b.box(-0.045, -1.02, 0, 0.045, -0.52, 0.12, dark, false); b.box(-0.035, -0.8, -0.2, 0.035, -0.71, 0, metal, false); b.box(-0.03, -0.66, -0.12, 0.03, -0.58, 0, dark, false); }),
      shotgun: mk((b) => { b.box(-0.035, -1.45, 0.03, 0.035, -0.55, 0.1, metal, false); b.box(-0.04, -1.1, -0.04, 0.04, -0.88, 0.04, wood, false); b.box(-0.045, -0.6, -0.08, 0.045, -0.22, 0.11, wood, false); }),
      rifle: mk((b) => { b.box(-0.04, -1.42, 0.02, 0.04, -0.45, 0.12, dark, false); b.box(-0.035, -0.95, -0.2, 0.035, -0.86, 0.02, metal, false); b.box(-0.04, -0.5, -0.06, 0.04, -0.2, 0.1, olive, false); b.box(-0.02, -0.85, 0.12, 0.02, -0.7, 0.17, metal, false); }),
      sniper: mk((b) => { b.box(-0.018, -1.85, 0.05, 0.018, -0.9, 0.09, [0.08, 0.08, 0.1], false); b.box(-0.04, -0.98, 0.0, 0.04, -0.42, 0.13, [0.25, 0.27, 0.24], false); b.box(-0.045, -0.45, -0.07, 0.045, -0.12, 0.12, [0.35, 0.24, 0.14], false); b.box(-0.035, -0.95, 0.14, 0.035, -0.6, 0.21, [0.06, 0.06, 0.07], false); b.box(-0.03, -0.965, 0.15, 0.03, -0.95, 0.2, glow([0.4, 0.8, 1]), false); b.box(-0.012, -0.8, 0.13, 0.012, -0.76, 0.15, [0.06, 0.06, 0.07], false); }),
      rocket: mk((b) => { b.box(-0.1, -1.35, 0.06, 0.1, -0.05, 0.26, olive, false); b.box(-0.12, -1.4, 0.04, 0.12, -1.28, 0.28, dark, false); b.box(-0.03, -0.72, -0.12, 0.03, -0.62, 0.06, dark, false); }),
      bat: mk((b) => { b.box(-0.03, -0.85, -0.03, 0.03, -0.55, 0.03, wood, false); b.box(-0.055, -1.5, -0.055, 0.055, -0.85, 0.055, wood, false); }),
      knife: mk((b) => { b.box(-0.025, -0.72, -0.025, 0.025, -0.58, 0.025, dark, false); b.box(-0.008, -0.98, -0.005, 0.008, -0.72, 0.06, steel, false); }),
      shell: mk((b) => { b.cbox(0, 0, 0, 0.16, 0.16, 0.55, olive); b.cbox(0, 0, 0.32, 0.1, 0.1, 0.12, [0.85, 0.2, 0.15]); b.cbox(0, 0, -0.33, 0.12, 0.12, 0.1, [1, 0.6, 0.1, 1]); }),
    };
  }

  window.PixelArt = { CHUNK, buildWorldChunks, buildTank, buildTankTurret, buildBuilding, buildProp, rng, buildCar, buildBike, buildAircraft, buildParachute, buildHeadlightBeams, buildHumanParts, buildMarkers, buildWeapons };
})();
