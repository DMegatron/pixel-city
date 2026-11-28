(function () {
  'use strict';

  const HAIR_COLORS = [[0.1, 0.08, 0.07], [0.36, 0.22, 0.12], [0.86, 0.7, 0.4], [0.62, 0.62, 0.64], [0.62, 0.26, 0.1]];
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  function rot(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    return (v) => {
      let [x, y, z] = v;
      let y1 = y * cr - x * sr, x1 = y * sr + x * cr; x = x1; y = y1;
      let y2 = y * cp - z * sp, z2 = y * sp + z * cp; y = y2; z = z2;
      let x3 = x * cy + z * sy, z3 = -x * sy + z * cy;
      return [x3, y, z3];
    };
  }

  class Mesh {
    constructor() { this.d = []; }
    v(p, n, c) { this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], 0); }
    grid(P, N, C, skip) {
      const R = P.length - 1, U = P[0].length - 1;
      for (let j = 0; j < R; j++) for (let i = 0; i < U; i++) {
        const a = [j, i], b = [j, i + 1], c = [j + 1, i + 1], d = [j + 1, i];
        if (skip) { const m = [(P[j][i][0] + P[j + 1][i + 1][0]) / 2, (P[j][i][1] + P[j + 1][i + 1][1]) / 2, (P[j][i][2] + P[j + 1][i + 1][2]) / 2]; if (skip(m)) continue; }
        for (const [y, x] of [a, b, c, a, c, d]) this.v(P[y][x], N[y][x], C[y][x]);
      }
    }
  }

  function ellipsoid(m, c, r, col, o = {}) {
    const U = o.u || 16, V = o.v || Math.max(6, Math.round(U * 0.6)), R = o.rot ? rot(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0) : null;
    const v0 = o.v0 == null ? 0 : o.v0, v1 = o.v1 == null ? 1 : o.v1;
    const P = [], N = [], C = [];
    for (let j = 0; j <= V; j++) {
      const ph = Math.PI * (v0 + (v1 - v0) * (j / V)), pr = [], nr = [], cr = [];
      for (let i = 0; i <= U; i++) {
        const th = TAU * (i / U);
        const lx = Math.sin(ph) * Math.cos(th), ly = Math.cos(ph), lz = Math.sin(ph) * Math.sin(th);
        let p = [lx * r[0], ly * r[1], lz * r[2]], n = norm([lx / r[0], ly / r[1], lz / r[2]]);
        if (R) { p = R(p); n = R(n); }
        p = [p[0] + c[0], p[1] + c[1], p[2] + c[2]];
        pr.push(p); nr.push(n); cr.push(typeof col === 'function' ? col(p, n) : col);
      }
      P.push(pr); N.push(nr); C.push(cr);
    }
    m.grid(P, N, C, o.skip);
  }

  function catmull(rings, sub) {
    if (sub <= 1) return rings;
    const out = [], keys = Object.keys(rings[0]);
    for (let k = 0; k < rings.length - 1; k++) {
      const p0 = rings[Math.max(0, k - 1)], p1 = rings[k], p2 = rings[k + 1], p3 = rings[Math.min(rings.length - 1, k + 2)];
      for (let s = 0; s < sub; s++) {
        const t = s / sub, t2 = t * t, t3 = t2 * t, o = {};
        for (const key of keys) {
          const a = p0[key] ?? 0, b = p1[key] ?? 0, c = p2[key] ?? 0, d = p3[key] ?? 0;
          o[key] = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        }
        out.push(o);
      }
    }
    out.push(rings[rings.length - 1]);
    return out;
  }

  function loft(m, rings0, col, o = {}) {
    const U = o.u || 16, axis = o.axis || 'y', rings = catmull(rings0, o.sub || 1);
    const pos = (r, th) => {
      const s = Math.sin(th), cth = Math.cos(th), a = r.a * (cth >= 0 ? (r.aO ?? 1) : (r.aI ?? 1));
      const b = s >= 0 ? r.f : r.b;
      return axis === 'y' ? [(r.x || 0) + a * cth, r.t, (r.z || 0) + b * s] : [(r.x || 0) + a * cth, (r.y || 0) + b * s, r.t];
    };
    const P = rings.map((r) => { const row = []; for (let i = 0; i <= U; i++) { const th = TAU * (i / U); let p = pos(r, th); if (o.bump) { const d = o.bump(th, r.t, p); if (d) { const cx = Math.cos(th), sy = Math.sin(th); p = axis === 'y' ? [p[0] + cx * d, p[1], p[2] + sy * d] : [p[0] + cx * d, p[1] + sy * d, p[2]]; } } row.push(p); } return row; });
    const ctr = rings.map((r) => (axis === 'y' ? [r.x || 0, r.t, r.z || 0] : [r.x || 0, r.y || 0, r.t]));
    const N = P.map((row, j) => row.map((p, i) => {
      const jn = Math.min(P.length - 1, j + 1), jp = Math.max(0, j - 1), inx = (i + 1) % U, ipx = (i - 1 + U) % U;
      let n = cross(sub(P[jn][i], P[jp][i]), sub(P[j][inx], P[j][ipx]));
      const out = sub(p, ctr[j]);
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) n = Math.hypot(out[0], out[1], out[2]) > 1e-6 ? out : axis === 'y' ? [0, j === 0 ? -1 : 1, 0] : [0, 0, j === 0 ? -1 : 1];
      if (Math.hypot(out[0], out[1], out[2]) > 1e-6 && dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
      return norm(n);
    }));
    const C = P.map((row, j) => row.map((p, i) => (typeof col === 'function' ? col(p, N[j][i], j / (P.length - 1), (TAU * i) / U) : col)));
    m.grid(P, N, C, o.skip);
  }

  function fbox(m, x0, y0, z0, x1, y1, z1, col) {
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const F = [[0, 1, 2, 3, [0, 0, -1]], [5, 4, 7, 6, [0, 0, 1]], [4, 0, 3, 7, [-1, 0, 0]], [1, 5, 6, 2, [1, 0, 0]], [3, 2, 6, 7, [0, 1, 0]], [4, 5, 1, 0, [0, -1, 0]]];
    for (const [a, b, c, d, n] of F) for (const i of [a, b, c, a, c, d]) m.v(P[i], n, col);
  }
  function ftaper(m, y0, y1, w0, d0, w1, d1, col) {
    const B = [[-w0, y0, -d0], [w0, y0, -d0], [w0, y0, d0], [-w0, y0, d0]], T = [[-w1, y1, -d1], [w1, y1, -d1], [w1, y1, d1], [-w1, y1, d1]];
    for (let k = 0; k < 4; k++) {
      const a = B[k], b = B[(k + 1) % 4], c = T[(k + 1) % 4], d = T[k];
      let n = norm(cross(sub(b, a), sub(d, a))); const mid = [(a[0] + c[0]) / 2, 0, (a[2] + c[2]) / 2];
      if (dot(n, mid) < 0) n = [-n[0], -n[1], -n[2]];
      for (const p of [a, b, c, a, c, d]) m.v(p, n, col);
    }
  }
  function classicFemale(look, nude) {
    const skin = look.skin || [0.85, 0.65, 0.48], shirt = nude ? skin : look.shirt || [0.9, 0.5, 0.15], pants = nude ? skin : look.pants || [0.15, 0.18, 0.32];
    const hair = HAIR_COLORS[look.hair == null ? 2 : look.hair] || HAIR_COLORS[1], dark = [0.06, 0.06, 0.07];
    const torso = new Mesh();
    fbox(torso, -0.215, 0.82, -0.13, 0.215, 0.97, 0.13, pants);
    if (!nude) fbox(torso, -0.2, 0.93, -0.133, 0.2, 0.97, 0.133, mul(look.pants || pants, 0.75));
    ftaper(torso, 0.95, 1.2, 0.19, 0.115, 0.155, 0.105, shirt);
    ftaper(torso, 1.2, 1.5, 0.155, 0.105, 0.215, 0.12, shirt);
    fbox(torso, -0.245, 1.46, -0.12, 0.245, 1.58, 0.12, shirt);
    fbox(torso, -0.06, 1.56, -0.06, 0.06, 1.66, 0.06, skin);
    if (!nude) fbox(torso, -0.09, 1.5, 0.118, 0.09, 1.585, 0.124, skin);
    if (nude) { fbox(torso, -0.01, 1.05, 0.105, 0.01, 1.07, 0.112, mul(skin, 0.6)); }
    const head = new Mesh();
    fbox(head, -0.14, 1.68, -0.14, 0.14, 1.97, 0.14, skin);
    for (const s of [1, -1]) {
      const x0 = s > 0 ? 0.03 : -0.085, x1 = s > 0 ? 0.085 : -0.03;
      fbox(head, x0, 1.82, 0.14, x1, 1.865, 0.147, [0.95, 0.95, 0.95]);
      fbox(head, s > 0 ? 0.045 : -0.07, 1.822, 0.147, s > 0 ? 0.07 : -0.045, 1.862, 0.152, [0.25, 0.4, 0.55]);
      fbox(head, x0 - 0.01, 1.862, 0.14, x1 + 0.008, 1.875, 0.152, dark);
      fbox(head, x0, 1.89, 0.14, x1, 1.9, 0.147, hair);
    }
    fbox(head, -0.024, 1.77, 0.14, 0.024, 1.83, 0.18, skin);
    fbox(head, -0.04, 1.72, 0.14, 0.04, 1.745, 0.15, [0.78, 0.2, 0.25]);
    fbox(head, -0.152, 1.92, -0.155, 0.152, 2.02, 0.15, hair);
    fbox(head, -0.155, 1.52, -0.17, 0.155, 1.97, -0.12, hair);
    for (const s of [1, -1]) fbox(head, s > 0 ? 0.135 : -0.165, 1.6, -0.15, s > 0 ? 0.165 : -0.135, 1.95, 0.06, hair);
    fbox(head, -0.15, 1.9, 0.12, 0.15, 1.96, 0.16, hair);
    const upperArm = new Mesh();
    fbox(upperArm, -0.062, -0.12, -0.062, 0.062, 0.05, 0.062, shirt);
    fbox(upperArm, -0.055, -0.33, -0.055, 0.055, -0.12, 0.055, skin);
    const fa = () => { const m = new Mesh(); fbox(m, -0.05, -0.27, -0.05, 0.05, 0.01, 0.05, skin); fbox(m, -0.052, -0.355, -0.045, 0.052, -0.26, 0.062, skin); return m; };
    const thigh = new Mesh(); fbox(thigh, -0.092, -0.47, -0.1, 0.092, 0.03, 0.105, pants);
    const shin = new Mesh();
    fbox(shin, -0.078, -0.37, -0.085, 0.078, 0.01, 0.085, pants);
    if (nude) fbox(shin, -0.07, -0.46, -0.1, 0.07, -0.36, 0.16, skin);
    else { fbox(shin, -0.085, -0.45, -0.105, 0.085, -0.36, 0.18, [0.55, 0.12, 0.2]); fbox(shin, -0.087, -0.46, -0.107, 0.087, -0.44, 0.185, [0.75, 0.73, 0.7]); }
    const bust = (s) => { const m = new Mesh(); fbox(m, -0.068, -0.056, -0.05, 0.068, 0.056, 0.055, shirt); if (nude) fbox(m, s * 0.01 - 0.015, -0.002, 0.055, s * 0.01 + 0.015, 0.024, 0.062, mix(skin, [0.75, 0.42, 0.42], 0.6)); return m; };
    const out = { torso, head, upperArm, foreArmR: fa(), foreArmL: fa(), thigh, shin, bustR: bust(1), bustL: bust(-1), dims: { sx: 0.3, hx: 0.11, thighR: 0.095, shinR: 0.08, bust: [0.085, 1.405, 0.112], female: true } };
    if (nude) { const hm = new Mesh(); fbox(hm, -0.04, -0.02, -0.006, 0.04, 0.02, 0.006, [0.13, 0.09, 0.06]); out.nudeHair = hm; }
    return out;
  }

  function partsFor(q, look, nude, female) {
    if (female && q < 2) return classicFemale(look, nude);
    const HQ = q >= 3, U = HQ ? 24 : 10, SUB = HQ ? 3 : 1, EU = HQ ? 20 : 10;
    const skin = look.skin || [0.85, 0.65, 0.48], shirt = look.shirt || [0.9, 0.5, 0.15], pants = look.pants || [0.15, 0.18, 0.32];
    const hair = HAIR_COLORS[look.hair || 0] || HAIR_COLORS[1];
    const n3 = (p, k) => 1 + (hash(p[0] * 31, p[1] * 17, p[2] * 23) - 0.5) * k;
    const bounce = (n) => (n ? 1 + 0.42 * Math.max(0, -n[1]) + 0.08 * Math.max(0, n[2]) : 1);
    const skinC = (p, n) => mul(skin, n3(p, HQ ? 0.04 : 0.02) * bounce(n));
    const blush = (p, amt, n) => mul(mix(skin, [skin[0] * 1.02, skin[1] * 0.8, skin[2] * 0.76], amt), n3(p, 0.03) * bounce(n));
    const shirtC = (p) => mul(shirt, (1 + Math.sin(p[1] * 60 + p[0] * 20) * (HQ ? 0.025 : 0)) * n3(p, HQ ? 0.03 : 0));
    const denim = (p, th) => mul(pants, (HQ ? 1 + (hash(Math.floor(th * 40), 3, 7) - 0.5) * 0.09 : 1) * n3(p, HQ ? 0.04 : 0));
    const E0 = () => ({ u: EU });
    const SOLE = [0.88, 0.87, 0.83], SHOE = [0.12, 0.12, 0.14], SHOE2 = [0.22, 0.22, 0.26], BELT = [0.16, 0.1, 0.06], BUCKLE = [0.78, 0.72, 0.5];

    const torso = new Mesh();
    const TF = [
      { t: 0.80, a: 0.165, f: 0.104, b: 0.13 },
      { t: 0.86, a: 0.205, f: 0.114, b: 0.152 },
      { t: 0.93, a: 0.198, f: 0.11, b: 0.134 },
      { t: 1.0, a: 0.162, f: 0.1, b: 0.1 },
      { t: 1.08, a: 0.142, f: 0.094, b: 0.09 },
      { t: 1.18, a: 0.15, f: 0.098, b: 0.094 },
      { t: 1.28, a: 0.168, f: 0.106, b: 0.104 },
      { t: 1.38, a: 0.178, f: 0.11, b: 0.108 },
      { t: 1.46, a: 0.19, f: 0.106, b: 0.11 },
      { t: 1.53, a: 0.198, f: 0.094, b: 0.1 },
      { t: 1.575, a: 0.165, f: 0.075, b: 0.085 },
      { t: 1.605, a: 0.1, f: 0.062, b: 0.07 },
      { t: 1.632, a: 0.058, f: 0.055, b: 0.058 },
    ];
    const T0 = [
      { t: 0.80, a: 0.15, f: 0.1, b: 0.115 },
      { t: 0.86, a: 0.182, f: 0.112, b: 0.135 },
      { t: 0.93, a: 0.188, f: 0.115, b: 0.126 },
      { t: 1.0, a: 0.168, f: 0.11, b: 0.108 },
      { t: 1.1, a: 0.164, f: 0.112, b: 0.104 },
      { t: 1.22, a: 0.175, f: 0.12, b: 0.11 },
      { t: 1.32, a: 0.19, f: 0.135, b: 0.118 },
      { t: 1.42, a: 0.2, f: 0.138, b: 0.124 },
      { t: 1.5, a: 0.222, f: 0.12, b: 0.124 },
      { t: 1.55, a: 0.228, f: 0.1, b: 0.11 },
      { t: 1.585, a: 0.19, f: 0.082, b: 0.094 },
      { t: 1.612, a: 0.12, f: 0.07, b: 0.08 },
      { t: 1.635, a: 0.068, f: 0.064, b: 0.068 },
    ];
    const T = female ? TF : T0;
    const scoop = (p) => p[1] > (p[2] > 0 ? 1.475 + 4.5 * p[0] * p[0] : 1.575) && Math.abs(p[0]) < 0.13;
    loft(torso, T, (p, n, v, th) => {
      if (nude) {
        let c = skinC(p, n);
        if (HQ && Math.abs(p[0]) < 0.012 && p[1] > 1.05 && p[1] < 1.07 && p[2] > 0) c = mul(skin, 0.6);
        return c;
      }
      if (p[1] < 0.935) return denim(p, th);
      if (female) { if (p[1] < 0.975) return mul(pants, 0.8); return shirtC(p); }
      if (p[1] < 0.985) return Math.abs(p[0]) < 0.035 && p[2] > 0.09 ? BUCKLE : BELT;
      return shirtC(p);
    }, { u: U, sub: SUB });
    if (female && !nude) {
      ellipsoid(torso, [0, 1.4, 0.07], [0.1, 0.07, 0.07], shirtC, E0());
      loft(torso, [{ t: 1.6, a: 0.078, f: 0.07, b: 0.074 }, { t: 1.628, a: 0.072, f: 0.066, b: 0.07 }, { t: 1.642, a: 0.064, f: 0.06, b: 0.064 }], (p) => mul(shirt, 0.86), { u: U });
    }
    if (!nude && !female) {
      loft(torso, [{ t: 1.585, a: 0.1, f: 0.088, b: 0.095 }, { t: 1.62, a: 0.092, f: 0.084, b: 0.09 }, { t: 1.645, a: 0.08, f: 0.075, b: 0.08 }], (p) => mul(shirt, 0.86), { u: U });
      loft(torso, [{ t: 0.985, a: 0.192, f: 0.119, b: 0.116 }, { t: 1.01, a: 0.194, f: 0.121, b: 0.117 }], (p) => mul(shirt, 0.9), { u: U });
      if (HQ) {
        loft(torso, [{ t: 1.44, z: 0.133, a: 0.018, f: 0.004, b: 0.004 }, { t: 1.56, z: 0.112, a: 0.018, f: 0.004, b: 0.004 }], mul(shirt, 0.88), { u: 8 });
        for (const y of [1.475, 1.525]) ellipsoid(torso, [0, y, (y > 1.5 ? 0.122 : 0.133) + 0.006], [0.0075, 0.0075, 0.004], [0.92, 0.9, 0.85], { u: 8, v: 5 });
      }
      if (HQ) for (const s of [1, -1]) ellipsoid(torso, [s * 0.09, 0.9, 0.11], [0.045, 0.006, 0.012], mul(pants, 0.75), { u: 8, v: 5 });
    } else if (HQ && nude && !female) {
      for (const s of [1, -1]) ellipsoid(torso, [s * 0.095, 1.37, 0.135], [0.014, 0.014, 0.006], mul(blush([0, 0, 0], 0.7), 0.85), { u: 10, v: 6 });
    }
    if (female && !nude && HQ) for (const s of [1, -1]) ellipsoid(torso, [s * 0.08, 0.9, 0.105], [0.04, 0.005, 0.011], mul(pants, 0.75), { u: 8, v: 5 });

    const head = new Mesh();
    loft(head, [{ t: 1.6, a: 0.066, f: 0.064, b: 0.066 }, { t: 1.66, a: 0.062, f: 0.06, b: 0.064 }, { t: 1.72, a: 0.064, f: 0.062, b: 0.07 }], (p) => mul(skinC(p), p[1] < 1.66 ? 0.92 : 0.96), { u: U });
    const E = { u: EU };
    const g2 = (x, s) => Math.exp(-(x * x) / (2 * s * s));
    const dth = (th, c) => { let d = th - c; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
    const FRONT = Math.PI / 2;
    const faceBump = (th, y) => {
      const a = dth(th, FRONT);
      let d = 0;
      d += 0.026 * g2(a, 0.075) * g2(y - 1.79, 0.022) + 0.012 * g2(a, 0.05) * g2(y - 1.818, 0.02);
      d += 0.008 * g2(a, 0.09) * g2(y - 1.785, 0.012);
      for (const sd of [1, -1]) {
        d -= 0.014 * g2(a - sd * 0.42, 0.17) * g2(y - 1.836, 0.017);
        d += 0.009 * g2(a - sd * 0.45, 0.22) * g2(y - 1.866, 0.01);
        d += 0.01 * g2(a - sd * 0.82, 0.2) * g2(y - 1.8, 0.022);
        d -= 0.006 * g2(a - sd * 0.6, 0.18) * g2(y - 1.76, 0.02);
      }
      const LP = female ? 1.45 : 1;
      d += LP * (0.007 * g2(a, 0.2) * g2(y - 1.751, 0.0065) + 0.006 * g2(a, 0.18) * g2(y - 1.737, 0.007));
      d -= 0.004 * g2(a, 0.25) * g2(y - 1.744, 0.003);
      d += 0.007 * g2(a, 0.2) * g2(y - 1.703, 0.012);
      d -= 0.004 * g2(a, 0.2) * g2(y - 1.722, 0.006);
      return d;
    };
    const faceCol = (p, n, v, th) => {
      const a = dth(th, FRONT), y = p[1];
      let c = skinC(p, n);
      const lipT = Math.max(g2(a, 0.17) * g2(y - 1.751, 0.0055), g2(a, 0.15) * g2(y - 1.737, 0.0065));
      if (lipT > 0.25) c = mix(c, female ? [0.78, 0.3, 0.34] : [skin[0] * 0.93, skin[1] * 0.66, skin[2] * 0.66], clamp((lipT - 0.25) * 2.2, 0, 1));
      if (female) for (const sd of [1, -1]) c = mix(c, [c[0] * 1.02, c[1] * 0.84, c[2] * 0.84], 0.35 * g2(a - sd * 0.75, 0.2) * g2(y - 1.79, 0.018));
      for (const sd of [1, -1]) {
        c = mix(c, [c[0], c[1] * 0.86, c[2] * 0.84], 0.4 * g2(a - sd * 0.8, 0.22) * g2(y - 1.785, 0.02));
        c = mul(c, 1 - 0.14 * g2(a - sd * 0.42, 0.14) * g2(y - 1.836, 0.012));
      }

      return c;
    };
    const HEADR = [
      { t: 1.688, a: 0.018, f: 0.014, b: 0.018, z: 0.085 },
      { t: 1.698, a: female ? 0.04 : 0.048, f: 0.032, b: 0.043, z: 0.073 },
      { t: 1.715, a: female ? 0.068 : 0.084, f: 0.056, b: 0.076, z: 0.05 },
      { t: 1.742, a: female ? 0.088 : 0.098, f: 0.086, b: 0.098, z: 0.035 },
      { t: 1.77, a: female ? 0.098 : 0.104, f: 0.1, b: 0.112, z: 0.027 },
      { t: 1.8, a: 0.107, f: 0.114, b: 0.124, z: 0.02 },
      { t: 1.835, a: 0.113, f: 0.12, b: 0.138, z: 0.014 },
      { t: 1.865, a: 0.117, f: 0.123, b: 0.147, z: 0.008 },
      { t: 1.9, a: 0.118, f: 0.114, b: 0.15, z: 0.0 },
      { t: 1.94, a: 0.111, f: 0.093, b: 0.139, z: -0.01 },
      { t: 1.972, a: 0.088, f: 0.062, b: 0.11, z: -0.02 },
      { t: 1.995, a: 0.05, f: 0.03, b: 0.062, z: -0.025 },
      { t: 2.004, a: 0.008, f: 0.005, b: 0.01, z: -0.027 },
    ];
    loft(head, HEADR, faceCol, { u: HQ ? 72 : 28, sub: HQ ? 4 : 2, bump: faceBump });
    for (const s of [1, -1]) {
      ellipsoid(head, [s * 0.0175, 1.7795, 0.151], [0.006, 0.0035, 0.007], mul(skin, 0.3), { u: 8, v: 5 });
      const ex = s * 0.043, ez = 0.113;
      ellipsoid(head, [ex, 1.8355, ez], [0.0165, 0.0135, 0.016], HQ ? [0.92, 0.9, 0.87] : [0.16, 0.12, 0.1], E);
      if (HQ) {
        ellipsoid(head, [ex, 1.8355, ez + 0.0148], [0.0082, 0.0082, 0.0022], [0.3, 0.2, 0.12], { u: 12, v: 6 });
        ellipsoid(head, [ex, 1.8355, ez + 0.0163], [0.004, 0.004, 0.0012], [0.03, 0.03, 0.03], { u: 10, v: 5 });
        ellipsoid(head, [ex, 1.8462, ez + 0.004], [0.0195, 0.0072, 0.0145], skinC, { u: 14, v: 8, rot: [0, 0, s * 0.06] });
        ellipsoid(head, [ex, 1.8275, ez + 0.006], [0.018, 0.0045, 0.013], skinC, { u: 14, v: 8 });
        ellipsoid(head, [ex, 1.8402, ez + 0.0172], [female ? 0.0185 : 0.0165, female ? 0.0026 : 0.0013, 0.0028], female ? [0.05, 0.04, 0.04] : mul(hair, 0.55), { u: 10, v: 4 });
        if (female) ellipsoid(head, [ex + s * 0.016, 1.8425, ez + 0.012], [0.006, 0.0022, 0.004], [0.05, 0.04, 0.04], { u: 8, v: 4, rot: [0, 0, s * 0.5] });
      } else if (female) ellipsoid(head, [ex, 1.842, ez + 0.012], [0.019, 0.004, 0.006], [0.05, 0.04, 0.04], { u: 8, v: 4 });
      ellipsoid(head, [s * 0.047, female ? 1.875 : 1.869, 0.122], [female ? 0.028 : 0.03, female ? 0.0042 : 0.0065, 0.007], mul(hair, 0.9), { u: HQ ? 12 : 8, v: 5, rot: [s * 0.25, 0, s * (female ? 0.22 : 0.1)] });
      ellipsoid(head, [s * 0.116, 1.826, -0.005], [0.014, 0.034, 0.024], (p, n) => blush(p, 0.2, n), E);
      if (HQ) ellipsoid(head, [s * 0.127, 1.826, 0.0], [0.005, 0.021, 0.013], mul(skin, 0.72), { u: 10, v: 6 });
    }
    const hairSkip = (p) => (p[1] < 1.8) || (p[2] > 0.04 && p[1] < 1.915 + (HQ ? (hash(Math.floor(p[0] * 120), 1, 1) - 0.5) * 0.012 : 0) - 0.03 * Math.max(0, Math.abs(p[0]) - 0.06) / 0.06) || (Math.abs(p[0]) > 0.095 && p[2] > -0.03 && p[1] < 1.87);
    const hairCol = (p) => mul(hair, HQ ? 0.85 + hash(Math.floor(Math.atan2(p[0], p[2]) * 30), Math.floor(p[1] * 8), 2) * 0.3 : 1);
    ellipsoid(head, [0, 1.887, -0.016], [0.13, 0.134, 0.168], hairCol, { u: HQ ? 32 : 18, v: HQ ? 20 : 12, skip: hairSkip });
    if (female) {
      const hairLong = (p) => mul(hair, 0.82 + hash(Math.floor(Math.atan2(p[0], p[2]) * (HQ ? 40 : 14)), 5, 2) * 0.32);
      loft(head, [
        { t: 1.93, a: 0.135, f: 0.13, b: 0.172, z: -0.016 },
        { t: 1.85, a: 0.142, f: 0.13, b: 0.176, z: -0.02 },
        { t: 1.77, a: 0.14, f: 0.12, b: 0.168, z: -0.034 },
        { t: 1.69, a: 0.145, f: 0.1, b: 0.158, z: -0.05 },
        { t: 1.61, a: 0.155, f: 0.08, b: 0.148, z: -0.068 },
        { t: 1.5, a: 0.148, f: 0.06, b: 0.13, z: -0.09 },
      ], hairLong, { u: HQ ? 48 : 20, sub: HQ ? 3 : 1, skip: (p) => (p[2] > 0.035 && Math.abs(p[0]) < 0.122 && p[1] < 1.915) || (p[2] > -0.02 && Math.abs(p[0]) < 0.07 && p[1] < 1.72) || p[1] < 1.515 + hash(Math.floor(p[0] * 60), Math.floor(p[2] * 60), 4) * 0.05 });
    }
    ellipsoid(head, [0.015, 1.952, 0.075], [0.1, 0.035, 0.07], hairCol, { u: HQ ? 18 : 10, v: 8, rot: [0, -0.3, 0.08] });
    if (HQ) {
      for (let k = 0; k < 26; k++) {
        const a = (k / 26) * TAU, r = 0.05 + hash(k, 2, 3) * 0.07, x = Math.sin(a) * r, z = Math.cos(a) * r - 0.03;
        ellipsoid(head, [x * 0.95, 1.99 - r * 0.45, z], [0.032, 0.014, 0.048], hairCol, { u: 10, v: 6, rot: [a, -0.35, 0] });
      }
      for (const s of [1, -1]) ellipsoid(head, [s * 0.113, 1.855, 0.05], [0.01, 0.035, 0.018], hairCol, { u: 10, v: 6 });
    }

    const upperArm = new Mesh();
    const AS = female ? 0.86 : 1;
    const ringS = (rs) => rs.map((r) => ({ ...r, a: r.a * AS, f: r.f * AS, b: r.b * AS }));
    const loftA = (m, rs, c, o) => loft(m, ringS(rs), c, o);
    if (nude) {
      loftA(upperArm, [{ t: 0.02, a: 0.01, f: 0.01, b: 0.01 }, { t: 0.01, a: 0.04, f: 0.042, b: 0.042 }, { t: -0.015, a: 0.06, f: 0.062, b: 0.062 }, { t: -0.045, a: 0.066, f: 0.067, b: 0.067 }, { t: -0.15, a: 0.064, f: 0.072, b: 0.066 }, { t: -0.33, a: 0.054, f: 0.054, b: 0.056 }], skinC, { u: U, sub: SUB });
    } else {
      loftA(upperArm, [{ t: 0.02, a: 0.01, f: 0.01, b: 0.01 }, { t: 0.01, a: 0.04, f: 0.043, b: 0.043 }, { t: -0.015, a: 0.062, f: 0.064, b: 0.064 }, { t: -0.05, a: 0.069, f: 0.07, b: 0.07 }, { t: -0.12, a: 0.068, f: 0.07, b: 0.067 }, { t: -0.2, a: 0.07, f: 0.071, b: 0.07 }, { t: -0.205, a: 0.066, f: 0.067, b: 0.066 }], shirtC, { u: U, sub: SUB });
      loftA(upperArm, [{ t: -0.19, a: 0.064, f: 0.072, b: 0.066 }, { t: -0.26, a: 0.06, f: 0.064, b: 0.062 }, { t: -0.33, a: 0.054, f: 0.054, b: 0.056 }], skinC, { u: U, sub: SUB });
    }
    ellipsoid(upperArm, [0, -0.32, 0], [0.055 * AS, 0.055 * AS, 0.055 * AS], skinC, E);

    function foreArm(side, bare) {
      const m = new Mesh();
      loftA(m, [{ t: 0.02, a: 0.053, f: 0.055, b: 0.056 }, { t: -0.06, a: 0.055, f: 0.06, b: 0.058 }, { t: -0.16, a: 0.045, f: 0.048, b: 0.046 }, { t: -0.25, a: 0.033, f: 0.036, b: 0.033 }], skinC, { u: U, sub: SUB });
      if (bare) { ellipsoid(m, [0, -0.25, 0], [0.033, 0.014, 0.035], skinC, { u: U, v: HQ ? 8 : 5 }); return m; }
      const palmIn = -side;
      if (HQ) {
        loft(m, [{ t: -0.245, a: 0.026, f: 0.036, b: 0.034 }, { t: -0.27, a: 0.025, f: 0.044, b: 0.04 }, { t: -0.33, a: 0.022, f: 0.046, b: 0.042 }, { t: -0.345, a: 0.019, f: 0.044, b: 0.04 }], skinC, { u: 16, sub: 2 });
        const fingers = [[0.032, 0.074], [0.011, 0.082], [-0.011, 0.077], [-0.031, 0.062]];
        for (const [fz, len] of fingers) {
          let px = 0, py = -0.338, pz = fz, ang = 0;
          for (let k = 0; k < 3; k++) {
            const sl = len * [0.42, 0.33, 0.25][k] * (female ? 0.94 : 1), r = (0.0105 - k * 0.0012) * (female ? 0.86 : 1);
            ang += 0.22;
            const dx = palmIn * Math.sin(ang) * sl, dy = -Math.cos(ang) * sl;
            ellipsoid(m, [px + dx / 2, py + dy / 2, pz], [r, sl / 2 + r * 0.6, r], k === 0 ? (p, n) => blush(p, 0.18, n) : skinC, { u: 10, v: 7, rot: [0, 0, -palmIn * ang] });
            if (k === 2) ellipsoid(m, [px + dx * 0.8 - palmIn * 0.006, py + dy * 0.8, pz], [0.004, sl * 0.32, 0.0075], mix(skin, [0.95, 0.82, 0.78], 0.6), { u: 8, v: 5, rot: [0, 0, -palmIn * ang] });
            px += dx; py += dy;
          }
        }
        let tx = palmIn * 0.012, ty = -0.27, tz = 0.042, ta = 0.5;
        for (let k = 0; k < 2; k++) {
          const sl = [0.042, 0.034][k], r = 0.0125 - k * 0.0015;
          const dy = -Math.cos(ta) * sl, dz = Math.sin(ta) * sl;
          ellipsoid(m, [tx + palmIn * 0.004 * k, ty + dy / 2, tz + dz / 2], [r, sl / 2 + r * 0.5, r], skinC, { u: 10, v: 7, rot: [0, ta, 0] });
          ty += dy; tz += dz; ta -= 0.25;
        }
      } else {
        ellipsoid(m, [0, -0.32, 0], [0.024, 0.075, 0.045], skinC, { u: 10, v: 7 });
        ellipsoid(m, [palmIn * 0.01, -0.29, 0.045], [0.014, 0.035, 0.014], skinC, { u: 8, v: 6, rot: [0, 0.5, 0] });
      }
      return m;
    }

    function thigh() {
      const m = new Mesh();
      const C = nude ? skinC : (p, n, v, th) => (Math.abs(Math.cos(th)) > 0.985 && HQ ? mul(pants, 0.78) : denim(p, th));
      if (female) loft(m, [{ t: 0.06, a: 0.098, f: 0.1, b: 0.112 }, { t: -0.08, a: 0.094, f: 0.098, b: 0.104 }, { t: -0.22, a: 0.082, f: 0.086, b: 0.086 }, { t: -0.36, a: 0.068, f: 0.072, b: 0.07 }, { t: -0.46, a: 0.062, f: 0.066, b: 0.064 }], C, { u: U, sub: SUB });
      else loft(m, [{ t: 0.06, a: 0.092, f: 0.098, b: 0.104 }, { t: -0.08, a: 0.09, f: 0.1, b: 0.098 }, { t: -0.22, a: 0.084, f: 0.09, b: 0.088 }, { t: -0.36, a: 0.074, f: 0.08, b: 0.076 }, { t: -0.46, a: 0.068, f: 0.072, b: 0.07 }], C, { u: U, sub: SUB });
      ellipsoid(m, [0, -0.455, 0.008], female ? [0.064, 0.062, 0.068] : [0.07, 0.068, 0.074], nude ? skinC : (p) => denim(p, 0), E);
      return m;
    }

    function shin() {
      const m = new Mesh();
      const C = nude ? skinC : (p, n, v, th) => (Math.abs(Math.cos(th)) > 0.985 && HQ ? mul(pants, 0.78) : denim(p, th));
      const LS = female ? 0.9 : 1;
      if (nude) loft(m, [{ t: 0.02, a: 0.066 * LS, f: 0.068 * LS, b: 0.068 * LS }, { t: -0.1, a: 0.064 * LS, f: 0.058 * LS, b: 0.085 * LS }, { t: -0.24, a: 0.05 * LS, f: 0.048 * LS, b: 0.058 * LS }, { t: -0.37, a: 0.038 * LS, f: 0.04 * LS, b: 0.04 * LS }], C, { u: U, sub: SUB });
      else {
        loft(m, [{ t: 0.02, a: 0.07, f: 0.072, b: 0.072 }, { t: -0.1, a: 0.068, f: 0.066, b: 0.078 }, { t: -0.24, a: 0.064, f: 0.064, b: 0.068 }, { t: -0.34, a: 0.066, f: 0.068, b: 0.068 }], C, { u: U, sub: SUB });
        loft(m, [{ t: -0.33, a: 0.07, f: 0.072, b: 0.072 }, { t: -0.355, a: 0.071, f: 0.073, b: 0.073 }], (p) => mul(pants, 0.85), { u: U });
      }
      if (nude) {
        loft(m, [{ t: -0.12, y: -0.425, a: 0.03, f: 0.02, b: 0.03 }, { t: -0.09, y: -0.42, a: 0.042, f: 0.04, b: 0.035 }, { t: -0.02, y: -0.405, a: 0.046, f: 0.05, b: 0.05 }, { t: 0.06, y: -0.43, a: 0.05, f: 0.03, b: 0.028 }, { t: 0.13, y: -0.44, a: 0.054, f: 0.02, b: 0.02 }, { t: 0.16, y: -0.443, a: 0.05, f: 0.016, b: 0.017 }], skinC, { u: U, axis: 'z', sub: SUB });
        if (HQ) for (let k = 0; k < 5; k++) ellipsoid(m, [-0.036 + k * 0.018, -0.448, 0.17 + (k === 0 || k === 4 ? -0.008 : 0.004) - Math.abs(k - 1) * 0.004], [0.0085 + (k === 0 ? 0.003 : 0), 0.009, 0.016], skinC, { u: 8, v: 5 });
      } else {
        const shoeC = (p) => (p[1] < -0.437 ? SOLE : p[2] > 0.17 && p[1] < -0.41 ? SHOE2 : SHOE);
        loft(m, [
          { t: -0.125, y: -0.43, a: 0.04, f: 0.03, b: 0.03 },
          { t: -0.1, y: -0.41, a: 0.056, f: 0.065, b: 0.05 },
          { t: -0.03, y: -0.4, a: 0.062, f: 0.075, b: 0.06 },
          { t: 0.05, y: -0.418, a: 0.066, f: 0.052, b: 0.045 },
          { t: 0.13, y: -0.425, a: 0.066, f: 0.04, b: 0.038 },
          { t: 0.19, y: -0.43, a: 0.056, f: 0.03, b: 0.033 },
          { t: 0.215, y: -0.435, a: 0.03, f: 0.016, b: 0.026 },
        ], shoeC, { u: U, axis: 'z', sub: SUB });
        if (HQ) for (let k = 0; k < 4; k++) ellipsoid(m, [0, -0.362 - k * 0.0055 + (k > 1 ? -0.004 * (k - 1) : 0), 0.0 + k * 0.03], [0.034, 0.0045, 0.006], [0.92, 0.92, 0.9], { u: 8, v: 4 });
      }
      return m;
    }

    const out = { torso, head, upperArm, foreArmR: foreArm(1), foreArmL: foreArm(-1), thigh: thigh(), shin: shin() };
    out.dims = female ? { sx: 0.225, hx: 0.1, thighR: 0.1, shinR: 0.066, bust: [0.083, 1.415, 0.074], female: true } : { sx: 0.245, hx: 0.1, thighR: 0.095, shinR: 0.07 };
    if (female) {
      const mk = (s) => {
        const m = new Mesh(), col = nude ? skinC : shirtC;
        if (nude) {
          ellipsoid(m, [0, 0, 0], [0.089, 0.085, 0.082], col, { u: HQ ? 28 : 12, v: HQ ? 18 : 8, rot: [s * 0.18, -0.14, 0] });
          ellipsoid(m, [s * 0.005, -0.024, 0.017], [0.077, 0.058, 0.065], col, { u: HQ ? 22 : 10, v: HQ ? 14 : 7 });
        } else ellipsoid(m, [0, -0.005, 0], [0.095, 0.088, 0.084], col, { u: HQ ? 28 : 12, v: HQ ? 18 : 8, rot: [s * 0.12, -0.1, 0] });
        if (nude) {
          const nx = s * 0.015, ny = 0.009, nz = 0.08;
          ellipsoid(m, [nx, ny, nz], [0.022, 0.022, 0.007], mix(skin, [0.72, 0.42, 0.4], 0.55), { u: HQ ? 16 : 8, v: 6 });
          ellipsoid(m, [nx, ny, nz + 0.005], [0.0065, 0.0065, 0.0065], mix(skin, [0.68, 0.36, 0.36], 0.7), { u: 10, v: 6 });
        }
        return m;
      };
      out.bustR = mk(1); out.bustL = mk(-1);
      if (nude) { const hm = new Mesh(); ellipsoid(hm, [0, 0, 0], [0.034, 0.022, 0.005], (p) => mul(mix(hair, [0.2, 0.14, 0.1], 0.5), 0.9 + hash(p[0] * 90, p[1] * 90, 1) * 0.25), { u: HQ ? 14 : 8, v: 6 }); out.nudeHair = hm; }
      return out;
    }
    if (nude) {
      const sac = mul(skin, 0.68), dark = mul(skin, 0.74);
      const hairM = new Mesh(); ellipsoid(hairM, [0, 0, 0], [0.07, 0.034, 0.008], (p) => mul(mix(hair, [0.2, 0.14, 0.1], 0.5), 0.9 + hash(p[0] * 90, p[1] * 90, 1) * 0.25), { u: HQ ? 18 : 10, v: 8 });
      const balls = new Mesh(); for (const s of [1, -1]) ellipsoid(balls, [s * 0.04, -0.05 - (s > 0 ? 0 : 0.01), 0], [0.042, 0.05, 0.04], (p) => mul(sac, n3(p, HQ ? 0.06 : 0)), E);
      const seg = new Mesh(); loft(seg, [{ t: 0.004, a: 0.033, f: 0.033, b: 0.033 }, { t: -0.055, a: 0.034, f: 0.034, b: 0.034 }, { t: -0.109, a: 0.033, f: 0.033, b: 0.033 }], dark, { u: HQ ? 16 : 8 });
      const glans = new Mesh(); ellipsoid(glans, [0, -0.045, 0], [0.039, 0.05, 0.039], (p) => (p[1] > -0.01 ? mix(dark, [0.9, 0.47, 0.53], 0.5) : [0.9, 0.47, 0.53]), E);
      if (HQ) ellipsoid(glans, [0, -0.094, 0.0], [0.008, 0.004, 0.004], [0.6, 0.25, 0.3], { u: 8, v: 4 });
      const GR = 0.036, grip = new Mesh(), gu = HQ ? 10 : 6, gv = HQ ? 7 : 5;
      ellipsoid(grip, [GR + 0.021, 0.012, 0], [0.021, 0.05, 0.044], skinC, { u: HQ ? 18 : 10, v: HQ ? 12 : 7 });
      ellipsoid(grip, [GR + 0.024, 0.058, 0], [0.026, 0.022, 0.036], skinC, { u: HQ ? 14 : 8, v: HQ ? 8 : 5 });
      const RF = GR + 0.0105, segL = HQ ? [0.42, 0.33, 0.25] : [0.55, 0.45];
      for (const [fz, len] of [[0.031, 0.074], [0.011, 0.082], [-0.01, 0.077], [-0.029, 0.062]]) {
        let th = -0.6;
        for (let k = 0; k < segL.length; k++) {
          const sl = len * segL[k], r = 0.0105 - k * 0.0012, dth = sl / RF, mid = th - dth / 2;
          ellipsoid(grip, [RF * Math.cos(mid), RF * Math.sin(mid), fz], [r, sl / 2 + r * 0.6, r], k === 0 ? (p, n) => blush(p, 0.18, n) : skinC, { u: gu, v: gv, rot: [0, 0, -mid] });
          if (HQ && k === segL.length - 1) { const ex = Math.cos(mid) * (RF + r * 0.75), ey = Math.sin(mid) * (RF + r * 0.75); ellipsoid(grip, [ex, ey, fz], [0.0045, sl * 0.32, 0.0075], mix(skin, [0.95, 0.82, 0.78], 0.6), { u: 8, v: 5, rot: [0, 0, -mid] }); }
          th -= dth;
        }
      }
      const RT = GR + 0.0118;
      ellipsoid(grip, [GR + 0.016, 0.03, 0.036], [0.016, 0.03, 0.018], skinC, { u: gu, v: gv });
      let tth = 0.5;
      for (const [sl, r] of [[0.042, 0.0125], [0.034, 0.011]]) { const dth = sl / RT, mid = tth + dth / 2; ellipsoid(grip, [RT * Math.cos(mid), RT * Math.sin(mid), 0.046], [r, sl / 2 + r * 0.5, r], skinC, { u: gu, v: gv, rot: [0, 0, -mid] }); tth += dth; }
      Object.assign(out, { nudeHair: hairM, nudeBalls: balls, nudeSeg: seg, nudeGlans: glans, gripR: grip, foreArmRBare: foreArm(1, true), grip: { hole: GR, wrist: [GR + 0.022, 0.066, 0], fe: 0.25 } });
    }
    return out;
  }

  window.PixelHD = { build: partsFor, HAIR_COLORS };
})();
