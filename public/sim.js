(function () {
  'use strict';

  const SPECS = {
    compact: { name: 'Bumble', len: 3.8, wid: 1.75, hgt: 1.45, accel: 15, brake: 30, rev: 8, maxF: 38, steer: 2.3, grip: 8, hp: 700, mass: 1.0 },
    sedan: { name: 'Cruiser', len: 4.6, wid: 1.85, hgt: 1.45, accel: 17, brake: 32, rev: 9, maxF: 46, steer: 2.1, grip: 8.5, hp: 800, mass: 1.2 },
    sports: { name: 'Vortex', len: 4.4, wid: 1.9, hgt: 1.2, accel: 27, brake: 40, rev: 10, maxF: 64, steer: 2.3, grip: 10, hp: 650, mass: 1.1 },
    van: { name: 'Mule', len: 5.4, wid: 2.1, hgt: 2.4, accel: 11, brake: 26, rev: 7, maxF: 33, steer: 1.8, grip: 7, hp: 1100, mass: 1.8 },
    taxi: { name: 'Cabbie', len: 4.6, wid: 1.85, hgt: 1.45, accel: 18, brake: 32, rev: 9, maxF: 47, steer: 2.15, grip: 8.5, hp: 800, mass: 1.2 },
    police: { name: 'Patrol', len: 4.8, wid: 1.9, hgt: 1.5, accel: 24, brake: 40, rev: 10, maxF: 58, steer: 2.3, grip: 10, hp: 1000, mass: 1.4 },
    bike: { name: 'Zipper', len: 2.1, wid: 0.8, hgt: 1.1, accel: 22, brake: 34, rev: 5, maxF: 52, steer: 2.8, grip: 11, hp: 350, mass: 0.5 },
    prop: { name: 'Skylark', air: true, len: 8.4, wid: 1.6, span: 11, hgt: 2.8, maxF: 60, thrust: 9, vstall: 21, roll: 2.2, maxBank: 1.0, pitchRate: 1.1, turn: 0.85, taxi: 0.9, hp: 700, mass: 1.3 },
    airliner: { name: 'Jumbo', air: true, len: 30, wid: 4, span: 28, hgt: 8, maxF: 82, thrust: 6.5, vstall: 34, roll: 0.9, maxBank: 0.75, pitchRate: 0.55, turn: 0.45, taxi: 0.45, hp: 3000, mass: 8 },
    tank: { name: 'Bulwark', tank: true, armor: 0.1, len: 7.2, wid: 3.4, hgt: 2.5, accel: 8, brake: 22, rev: 5, maxF: 17, steer: 1.25, grip: 16, hp: 6000, mass: 6 },
    jet: { name: 'Hornet', air: true, armed: true, len: 14, wid: 2.4, span: 10, hgt: 3.6, maxF: 140, thrust: 24, vstall: 32, roll: 3.4, maxBank: 1.3, pitchRate: 1.6, turn: 1.25, taxi: 0.8, hp: 1300, mass: 2.5 },
  };
  const GRAVITY = 24;
  const SWIM_Y = -0.6;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function makeVehicle(type, x, z, h, color) {
    const spec = SPECS[type] || SPECS.sedan;
    return {
      kind: 'vehicle', type, spec, x, y: 0, z, h, vx: 0, vz: 0, vy: 0, vf: 0, vl: 0, steer: 0, roll: 0, pitch: 0,
      grounded: true, air: 0, lastAir: 0, climb: 0, health: spec.hp, color, driver: null, ai: null,
      sinking: 0, burning: 0, dead: false, impact: 0, rampId: -1, launchRamp: -1,
    };
  }

  function circles(v) {
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const r = v.spec.wid / 2;
    const n = v.spec.len > 12 ? Math.ceil(v.spec.len / 5) : v.spec.len > 4.5 ? 3 : 2;
    const out = [];
    for (let k = 0; k < n; k++) {
      const off = n === 1 ? 0 : (k / (n - 1) - 0.5) * (v.spec.len - v.spec.wid);
      out.push({ x: v.x + fx * off, z: v.z + fz * off, r });
    }
    return out;
  }

  const tmpSolids = [];
  function pushOutOfSolids(W, obj, cx, cz, r, minY) {
    let best = null;
    for (const s of W.query(cx - r, cz - r, cx + r, cz + r, tmpSolids)) {
      if (s.h < minY) continue;
      const px = clamp(cx, s.x0, s.x1), pz = clamp(cz, s.z0, s.z1);
      let dx = cx - px, dz = cz - pz;
      let d = Math.hypot(dx, dz);
      let pen;
      if (d < 1e-6) {
        const opts = [[cx - s.x0, -1, 0], [s.x1 - cx, 1, 0], [cz - s.z0, 0, -1], [s.z1 - cz, 0, 1]];
        opts.sort((a, b) => a[0] - b[0]);
        dx = opts[0][1]; dz = opts[0][2]; d = 1; pen = opts[0][0] + r;
      } else {
        if (d >= r) continue;
        pen = r - d;
      }
      const nx = dx / d, nz = dz / d;
      obj.x += nx * pen; obj.z += nz * pen;
      cx += nx * pen; cz += nz * pen;
      if (!best || pen > best.pen) best = { nx, nz, pen };
    }
    return best;
  }

  function stepAircraft(v, input, dt, W) {
    const S = v.spec;
    v.impact = 0;
    if (v.thr == null) { v.thr = 0; v.spd = 0; v.fp = 0; }
    if (v.dead || v.sinking > 0) {
      v.thr = 0;
      if (v.sinking > 0) {
        v.sinking += dt; v.spd *= Math.exp(-2 * dt);
        v.vx *= Math.exp(-2 * dt); v.vz *= Math.exp(-2 * dt);
        v.x += v.vx * dt; v.z += v.vz * dt; v.y = Math.max(-7, v.y - dt * 1.4);
        return;
      }
      const gh = W.isWater(v.x, v.z) ? -0.6 : W.groundAt(v.x, v.z);
      if (v.y > gh + 0.05) { v.vy -= GRAVITY * dt; v.y = Math.max(gh, v.y + v.vy * dt); }
      else { v.y = gh; v.vy = 0; v.vx *= Math.exp(-3 * dt); v.vz *= Math.exp(-3 * dt); }
      v.x += v.vx * dt; v.z += v.vz * dt;
      return;
    }
    let crash = false;
    if (input.up) v.thr = Math.min(1, v.thr + dt * 0.55);
    if (input.down) v.thr = Math.max(0, v.thr - dt * 0.8);
    const drag = S.thrust / (S.maxF * S.maxF);
    const acc = S.thrust * v.thr - drag * v.spd * Math.abs(v.spd);
    const steer = clamp(input.steer || 0, -1, 1), pitchIn = clamp(input.pitch || 0, -1, 1);
    const stall = clamp(1 - v.spd / S.vstall, 0, 1);
    if (v.grounded) {
      const maxRev = Math.min(5.5, S.maxF * 0.08);
      if (input.down && !input.up && v.thr === 0 && v.spd <= 0.3) v.spd = Math.max(-maxRev, v.spd - 3 * dt);
      else if (v.spd < 0) v.spd = Math.min(0, v.spd + (input.up ? 10 : 4) * dt);
      else {
        const roll = (input.hand ? 16 : 1.2) + (v.thr === 0 ? 1.5 : 0);
        v.spd = Math.max(0, v.spd + (acc - (v.spd > 0.05 ? roll : 0)) * dt);
        if (v.spd < 0.1 && v.thr === 0) v.spd = 0;
      }
      v.h += steer * S.taxi * clamp(Math.abs(v.spd) / 6, 0.3, 1) * (v.spd > S.vstall * 0.6 ? 0.35 : 1) * Math.sign(v.spd || 1) * dt;
      v.roll = lerp(v.roll, 0, Math.min(1, dt * 6));
      v.fp = lerp(v.fp, 0, Math.min(1, dt * 6));
      if (pitchIn > 0 && v.spd >= S.vstall) { v.grounded = false; v.fp = 0.12; v.y += 0.3; v.air = 0; }
    } else {
      v.spd = Math.max(0, v.spd + (acc - GRAVITY * 0.5 * Math.sin(v.fp)) * dt);
      const want = -steer * S.maxBank;
      v.roll += clamp(want - v.roll, -S.roll * dt, S.roll * dt);
      v.fp = clamp(v.fp + (pitchIn * S.pitchRate * (1 - stall * 0.7) - stall * 1.3) * dt, -1.3, 1.3);
      v.h -= Math.sin(v.roll) * S.turn * clamp(v.spd / S.vstall, 0.3, 1.3) * dt;
      v.air = (v.air || 0) + dt;
    }
    v.outside = !v.grounded && (v.x < -350 || v.x > W.SEA_X + 1000 || v.z < -350 || v.z > (W.ZMAX || W.SIZE) + 350);
    if (v.outside) {
      const home = Math.atan2(1500 - v.x, 2400 - v.z);
      v.h += clamp(wrapAngle(home - v.h), -1, 1) * 0.9 * dt;
    }
    const cp = Math.cos(v.fp), fx = Math.sin(v.h), fz = Math.cos(v.h);
    v.vx = fx * cp * v.spd; v.vz = fz * cp * v.spd;
    v.vy = v.grounded ? 0 : Math.sin(v.fp) * v.spd - stall * 14;
    const ox = v.x, oz = v.z;
    v.x = clamp(v.x + v.vx * dt, -500, W.SEA_X + 1200);
    v.z = clamp(v.z + v.vz * dt, -500, (W.ZMAX || W.SIZE) + 500);
    v.y = Math.min(900, v.y + v.vy * dt);
    v.vf = v.spd; v.vl = 0;
    const water = W.isWater(v.x, v.z);
    const gh = water ? -0.6 : W.groundAt(v.x, v.z);
    if (v.grounded) {
      if (water) { v.sinking = 0.001; v.y = -0.6; }
      else if (gh - v.y > 1.2) { if (v.spd > 9) crash = true; else { v.x = ox; v.z = oz; v.spd = 0; } }
      else if (v.y - gh > 3 && v.spd > 4) { v.grounded = false; v.fp = -0.05; }
      else v.y = gh;
    } else if (v.y <= gh + 0.15 && (v.air || 0) > 0.3) {
      if (water) { v.sinking = 0.001; v.y = -0.6; v.impact = Math.max(0, -v.vy); }
      else if (v.vy > -7 && Math.abs(v.roll) < 0.45 && v.fp > -0.35) {
        v.grounded = true; v.y = gh; v.fp = 0; v.landed = true; v.lastAir = v.air || 0; v.air = 0;
      } else crash = true;
    }
    if (!crash && v.sinking === 0) {
      const lx = Math.cos(v.h), lz = -Math.sin(v.h), sy = Math.sin(v.roll) * S.span / 2;
      const probes = circles(v).map((c) => [c.x, c.z, v.y + 0.6]);
      probes.push([v.x + lx * S.span / 2, v.z + lz * S.span / 2, v.y + 1.2 + sy], [v.x - lx * S.span / 2, v.z - lz * S.span / 2, v.y + 1.2 - sy]);
      for (const [px, pz, py] of probes) {
        const hit = W.blocked(px, pz, S.wid / 2, py) || (!v.grounded && !W.isWater(px, pz) && W.groundAt(px, pz) > py - 0.3);
        if (!hit) continue;
        if (v.grounded && v.spd < 9) { v.x = ox; v.z = oz; v.spd = 0; v.impact = 2; }
        else crash = true;
        break;
      }
    }
    v.pitch = -v.fp;
    if (crash) { v.crashed = true; v.impact = 99; }
  }

  function stepVehicle(v, input, dt, W) {
    const S = v.spec;
    if (S.air) { stepAircraft(v, input, dt, W); return; }
    v.impact = 0;
    if (v.dead) {
      if (v.grounded || v.sinking > 0) { v.vx *= Math.exp(-3 * dt); v.vz *= Math.exp(-3 * dt); }
      v.x += v.vx * dt; v.z += v.vz * dt;
      for (const c of circles(v)) {
        const hit = pushOutOfSolids(W, v, c.x, c.z, c.r, v.y + 0.4);
        if (hit) {
          const vn = v.vx * hit.nx + v.vz * hit.nz;
          if (vn < 0) { v.vx -= hit.nx * vn * 1.3; v.vz -= hit.nz * vn * 1.3; v.vx *= 0.6; v.vz *= 0.6; v.impact = Math.max(v.impact, -vn); }
        }
      }
      v.x = clamp(v.x, 2, W.SIZE + 400); v.z = clamp(v.z, 2, (W.ZMAX || W.SIZE) - 2);
      const gh = W.groundAt(v.x, v.z);
      if (v.sinking > 0) { v.y = Math.max(-2.6, v.y - dt * 0.9); return; }
      if (v.grounded && gh < v.y - 0.15) { v.grounded = false; v.vy = 0; }
      if (!v.grounded) {
        v.vy = (v.vy || 0) - GRAVITY * dt;
        v.y += v.vy * dt;
        v.pitch = lerp(v.pitch || 0, 0, Math.min(1, dt * 2));
        if (v.y <= gh) {
          if (v.vy < -8) v.impact = Math.max(v.impact, -v.vy - 4);
          v.y = gh; v.vy = 0; v.grounded = true; v.landed = true; v.pitch = 0; v.vx *= 0.35; v.vz *= 0.35;
        }
      } else v.y = gh;
      if (W.isWater(v.x, v.z) && v.y < 0.5) { v.sinking = dt; v.grounded = true; }
      return;
    }
    const fx = Math.sin(v.h), fz = Math.cos(v.h), lx = Math.cos(v.h), lz = -Math.sin(v.h);
    let vf = v.vx * fx + v.vz * fz;
    let vl = v.vx * lx + v.vz * lz;
    const drive = v.grounded && v.sinking === 0;
    const up = drive && input.up, down = drive && input.down, hand = drive && input.hand;

    if (drive) {
      const maxF = S.maxF * (input.topSpeed || 1);
      if (up) vf += S.accel * dt * Math.max(0, 1 - vf / maxF);
      if (down) vf -= (vf > 0.5 ? S.brake : S.rev) * dt;
      if (!up && !down) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 3.5 * dt);
      if (vf < -S.rev * 1.5) vf = -S.rev * 1.5;
      const target = clamp(input.steer || 0, -1, 1);
      v.steer += (target - v.steer) * Math.min(1, dt * 8);
      const speedK = clamp(Math.abs(vf) / 6, 0, 1) * (1 - 0.4 * clamp(Math.abs(vf) / S.maxF, 0, 1));
      v.h += v.steer * S.steer * speedK * Math.sign(vf || 1) * dt * (hand ? 1.4 : 1);
      vl *= Math.exp(-(hand ? 1.8 : S.grip) * dt);
      if (hand) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 8 * dt);
    } else {
      v.steer *= Math.exp(-2 * dt);
      if (input.steer) v.h += clamp(input.steer, -1, 1) * 0.6 * dt;
    }
    const nfx = Math.sin(v.h), nfz = Math.cos(v.h), nlx = Math.cos(v.h), nlz = -Math.sin(v.h);
    v.vx = nfx * vf + nlx * vl;
    v.vz = nfz * vf + nlz * vl;
    v.vf = vf; v.vl = vl;

    const ox = v.x, oz = v.z;
    v.x += v.vx * dt;
    v.z += v.vz * dt;

    for (const c of circles(v)) {
      const hit = pushOutOfSolids(W, v, c.x, c.z, c.r, v.y + 0.4);
      if (hit) {
        const vn = v.vx * hit.nx + v.vz * hit.nz;
        if (vn < 0) {
          v.vx -= hit.nx * vn * 1.35; v.vz -= hit.nz * vn * 1.35;
          v.vx *= 0.92; v.vz *= 0.92;
          v.impact = Math.max(v.impact, -vn);
        }
      }
    }
    v.x = clamp(v.x, 2, W.SIZE + 400); v.z = clamp(v.z, 2, (W.ZMAX || W.SIZE) - 2);

    const gh = W.groundAt(v.x, v.z);
    if (v.grounded && v.sinking === 0) {
      if (gh - v.y > 0.8) {
        v.x = ox; v.z = oz;
        v.impact = Math.max(v.impact, Math.hypot(v.vx, v.vz));
        v.vx *= -0.3; v.vz *= -0.3;
      } else if (gh < v.y - 0.15) {
        v.grounded = false;
        v.vy = Math.max(0, v.climb);
        v.air = 0;
        v.launchRamp = v.rampId;
      } else {
        v.climb = dt > 0 ? (gh - v.y) / dt : 0;
        v.y = gh;
        v.pitch = lerp(v.pitch, Math.atan2(-v.climb, Math.max(1, Math.abs(vf))) * Math.sign(vf || 1), Math.min(1, dt * 12));
      }
      v.rampId = gh > 0.05 ? rampAt(W, v.x, v.z) : -1;
    }
    if (!v.grounded && v.sinking === 0) {
      v.vy -= GRAVITY * dt;
      v.y += v.vy * dt;
      v.air += dt;
      v.pitch = lerp(v.pitch, clamp(-v.vy * 0.03, -0.5, 0.5), Math.min(1, dt * 3));
      if (v.y <= gh) {
        if (v.vy < -14) v.impact = Math.max(v.impact, -v.vy - 8);
        v.y = gh; v.vy = 0; v.grounded = true; v.climb = 0;
        v.lastAir = v.air; v.landed = true; v.air = 0;
      }
    }

    if (W.isWater(v.x, v.z) && v.y < 0.5) {
      v.sinking += dt;
      v.vx *= Math.exp(-2.5 * dt); v.vz *= Math.exp(-2.5 * dt);
      v.y = Math.max(-2.6, v.y - dt * 0.9);
      v.grounded = true;
    } else if (v.sinking > 0 && !W.isWater(v.x, v.z)) {
      v.sinking = 0;
    }

    const lean = v.type === 'bike' ? -v.steer * clamp(Math.abs(vf) / 25, 0, 1) * 0.45 : -vl * 0.02 - v.steer * Math.abs(vf) * 0.0015;
    v.roll = lerp(v.roll, clamp(lean, -0.5, 0.5), Math.min(1, dt * 8));
    if (v.impact > 4) v.health -= (v.impact - 4) * 9;
  }

  function rampAt(W, x, z) {
    for (const r of W.ramps) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.id;
    return -1;
  }

  function collideVehicles(list, onHit) {
    for (let a = 0; a < list.length; a++) {
      const A = list[a];
      for (let b = a + 1; b < list.length; b++) {
        const B = list[b];
        const reach = (A.spec.len + B.spec.len) / 2 + 0.5;
        if (Math.abs(A.x - B.x) > reach || Math.abs(A.z - B.z) > reach) continue;
        if (A.y > B.y + B.spec.hgt * 0.6 || B.y > A.y + A.spec.hgt * 0.6) continue;
        let hit = null;
        for (const ca of circles(A)) for (const cb of circles(B)) {
          const dx = ca.x - cb.x, dz = ca.z - cb.z, d = Math.hypot(dx, dz), r = ca.r + cb.r;
          if (d < r && d > 1e-4 && (!hit || r - d > hit.pen)) hit = { nx: dx / d, nz: dz / d, pen: r - d };
        }
        if (!hit) continue;
        const ma = A.spec.mass, mb = B.spec.mass;
        const ka = mb / (ma + mb), kb = ma / (ma + mb);
        A.x += hit.nx * hit.pen * ka; A.z += hit.nz * hit.pen * ka;
        B.x -= hit.nx * hit.pen * kb; B.z -= hit.nz * hit.pen * kb;
        const rel = (A.vx - B.vx) * hit.nx + (A.vz - B.vz) * hit.nz;
        if (rel < 0) {
          const j = (-(1.3) * rel) / (1 / ma + 1 / mb);
          A.vx += (j / ma) * hit.nx; A.vz += (j / ma) * hit.nz;
          B.vx -= (j / mb) * hit.nx; B.vz -= (j / mb) * hit.nz;
          const dmg = Math.max(0, -rel - 3) * 7;
          A.health -= dmg * ka * 2; B.health -= dmg * kb * 2;
          if (onHit) onHit(A, B, -rel);
        }
      }
    }
  }

  function makeHuman(x, z, h, look) {
    return { kind: 'human', x, y: 0, z, h, vx: 0, vz: 0, vy: 0, grounded: true, hp: 100, look, anim: 0, state: 'walk', down: 0, ai: null, inWater: 0 };
  }

  function stepHuman(p, input, dt, W) {
    if (p.state === 'down') {
      p.vy -= GRAVITY * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
      p.spin = (p.spin || 0) + (p.spinRate || 0) * dt;
      const gh = W.isWater(p.x, p.z) ? SWIM_Y : W.groundAt(p.x, p.z);
      if (p.y <= gh) { p.y = gh; p.vy = 0; p.vx *= Math.exp(-6 * dt); p.vz *= Math.exp(-6 * dt); p.spinRate = 0; }
      const wall = pushOutOfSolids(W, p, p.x, p.z, 0.4, p.y + 0.3);
      if (wall) {
        const vn = p.vx * wall.nx + p.vz * wall.nz;
        if (vn < 0) { p.vx -= wall.nx * vn * 1.3; p.vz -= wall.nz * vn * 1.3; p.vx *= 0.7; p.vz *= 0.7; p.wallHit = Math.max(p.wallHit || 0, -vn); }
      }
      p.down -= dt;
      p.fallT = (p.fallT || 0) + dt;
      return;
    }
    const k = 1 - Math.exp(-dt * (p.grounded ? (p.swim ? 4 : 14) : 2));
    p.vx = lerp(p.vx, input.vx || 0, k);
    p.vz = lerp(p.vz, input.vz || 0, k);
    if (input.jump && p.grounded && !p.swim) { p.vy = 6.5; p.grounded = false; }
    p.x += p.vx * dt; p.z += p.vz * dt;
    pushOutOfSolids(W, p, p.x, p.z, 0.38, p.y + 0.5);
    p.x = clamp(p.x, 2, W.SIZE + 300); p.z = clamp(p.z, 2, (W.ZMAX || W.SIZE) - 2);
    const gh = W.groundAt(p.x, p.z);
    const wet = W.isWater(p.x, p.z);
    if (wet && (p.grounded || p.y < 0.3)) {
      if (!p.swim) p.splash = true;
      p.swim = true;
      p.grounded = true;
      p.vy = 0;
      p.y = lerp(p.y, SWIM_Y, Math.min(1, dt * 5));
    } else if (!p.grounded || p.y > gh + 0.05) {
      p.swim = false;
      p.vy -= GRAVITY * dt;
      p.y += p.vy * dt;
      p.grounded = false;
      if (p.y <= gh) { p.y = gh; p.vy = 0; p.grounded = true; }
    } else {
      p.swim = false;
      p.y = gh;
    }
    const sp = Math.hypot(p.vx, p.vz);
    if (sp > 0.2) p.h = Math.atan2(p.vx, p.vz);
    p.anim += sp * dt * 1.6;
    p.inWater = W.isWater(p.x, p.z) ? p.inWater + dt : 0;
  }

  function knockDown(p, vx, vz, power) {
    if (p.state !== 'down') p.fallT = 0;
    p.state = 'down';
    p.down = p.dead ? 1e9 : 5;
    p.vx = vx; p.vz = vz;
    p.vy = Math.min(9, 2 + power * 0.25);
    p.grounded = false;
    p.spin = 0;
    p.spinRate = (Math.random() < 0.5 ? -1 : 1) * (4 + power * 0.3);
  }

  function edgeDir(W, from, to) {
    const A = W.nodes[from], B = W.nodes[to];
    const dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz) || 1;
    return { A, B, dx: dx / len, dz: dz / len, rx: dz / len, rz: -dx / len, len };
  }

  function chooseNext(W, from, to, R) {
    const opts = W.nodes[to].adj.filter((n) => n !== from);
    if (!opts.length) return from;
    const d = edgeDir(W, from, to);
    const straight = opts.find((n) => { const e = edgeDir(W, to, n); return e.dx * d.dx + e.dz * d.dz > 0.9; });
    if (straight != null && R() < 0.5) return straight;
    return opts[Math.floor(R() * opts.length)];
  }

  function trafficInput(v, W, obstacles, R, dt) {
    const ai = v.ai;
    let d = edgeDir(W, ai.from, ai.to);
    const e = W.edgeBetween(ai.from, ai.to);
    const lane = e ? e.rw * 0.5 : 3.5;
    if (ai.next == null) ai.next = chooseNext(W, ai.from, ai.to, R);
    let t = (v.x - d.A.x) * d.dx + (v.z - d.A.z) * d.dz;
    if (d.len - t < (e ? e.rw : 7) + 1) {
      ai.from = ai.to; ai.to = ai.next; ai.next = chooseNext(W, ai.from, ai.to, R);
      d = edgeDir(W, ai.from, ai.to);
      t = (v.x - d.A.x) * d.dx + (v.z - d.A.z) * d.dz;
    }
    const e2 = W.edgeBetween(ai.from, ai.to);
    const lane2 = e2 ? e2.rw * 0.5 : lane;
    const speed = Math.max(0, v.vf);
    const look = 6 + speed * 0.45;
    let tx, tz;
    if (t + look <= d.len - lane2) {
      tx = d.A.x + d.dx * (t + look) + d.rx * lane2;
      tz = d.A.z + d.dz * (t + look) + d.rz * lane2;
    } else {
      const n = edgeDir(W, ai.to, ai.next);
      const en = W.edgeBetween(ai.to, ai.next);
      const ln = en ? en.rw * 0.5 : lane2;
      const over = Math.max(ln + 2, t + look - d.len);
      tx = n.A.x + n.dx * over + n.rx * ln;
      tz = n.A.z + n.dz * over + n.rz * ln;
    }
    const err = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.h);
    let target = ai.cruise * (e2 && e2.hwy ? 1.5 : 1);
    const remain = d.len - t;
    const nd = edgeDir(W, ai.to, ai.next);
    if (remain < 35 && nd.dx * d.dx + nd.dz * d.dz < 0.7) target = Math.min(target, 7);
    if (Math.abs(err) > 0.7) target = Math.min(target, 6);
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    for (const o of obstacles) {
      if (o === v) continue;
      const rx = o.x - v.x, rz = o.z - v.z;
      const ahead = rx * fx + rz * fz;
      if (ahead <= 0 || ahead > 20) continue;
      const side = rx * fz - rz * fx;
      if (Math.abs(side) < 2.3) target = Math.min(target, Math.max(0, (ahead - 6) * 0.7));
    }
    ai.blocked = target < 1 && speed < 0.5 ? (ai.blocked || 0) + dt : 0;
    const input = { steer: clamp(err * 2.6, -1, 1), up: false, down: false, hand: false };
    if (v.vf < target - 0.4) input.up = true;
    else if (v.vf > target + 1.2) input.down = v.vf > 0.3;
    return input;
  }

  function policeInput(v, W, target, dt) {
    const ai = v.ai;
    const dx = target.x - v.x, dz = target.z - v.z;
    const dist = Math.hypot(dx, dz);
    ai.repath = (ai.repath || 0) - dt;
    ai.losT = (ai.losT || 0) - dt;
    if (ai.losT <= 0) { ai.los = dist < 90 && W.lineOfSight(v.x, v.z, target.x, target.z); ai.losT = 0.25; }
    let tx, tz;
    if (ai.los) {
      const lead = Math.min(1.2, dist / 30);
      tx = target.x + (target.vx || 0) * lead; tz = target.z + (target.vz || 0) * lead;
    } else {
      if (ai.repath <= 0 || !ai.path) {
        const fx = Math.sin(v.h), fz = Math.cos(v.h);
        const ne = W.nearestEdge(v.x, v.z);
        let start = W.nearestNode(v.x, v.z);
        if (ne) {
          const A = W.nodes[ne.edge.a], B = W.nodes[ne.edge.b];
          const da = (A.x - v.x) * fx + (A.z - v.z) * fz, db = (B.x - v.x) * fx + (B.z - v.z) * fz;
          start = da > db ? A : B;
        }
        const goal = W.nearestNode(target.x, target.z);
        ai.path = start && goal ? W.path(start.id, goal.id) : null;
        ai.k = 0;
        ai.repath = 1.5;
      }
      if (ai.path && ai.path.length) {
        let n = W.nodes[ai.path[Math.min(ai.k, ai.path.length - 1)]];
        while (ai.k < ai.path.length - 1 && Math.hypot(n.x - v.x, n.z - v.z) < 14) { ai.k++; n = W.nodes[ai.path[ai.k]]; }
        tx = n.x; tz = n.z;
        const nn = ai.path[ai.k + 1] != null ? W.nodes[ai.path[ai.k + 1]] : null;
        if (nn) {
          const ax = n.x - v.x, az = n.z - v.z, al = Math.hypot(ax, az) || 1;
          const bx = nn.x - n.x, bz = nn.z - n.z, bl = Math.hypot(bx, bz) || 1;
          const turn = (ax * bx + az * bz) / (al * bl);
          ai.corner = turn < 0.7 ? al : -1;
        } else ai.corner = -1;
      } else { tx = target.x; tz = target.z; ai.corner = -1; }
    }
    const err = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.h);
    const input = { steer: clamp(err * 2.8, -1, 1), up: true, down: false, hand: false };
    let want = v.spec.maxF;
    if (Math.abs(err) > 0.6) want = 13;
    if (!ai.los && ai.corner >= 0) want = Math.min(want, Math.sqrt(11 * 11 + 2 * 26 * Math.max(0, ai.corner - 16)));
    if (target.onFoot) want = Math.min(want, Math.sqrt(2 * v.spec.brake * 0.7 * Math.max(0, dist - (target.stopAt || 10))));
    if (v.vf > want + 1) { input.up = false; input.down = v.vf > 0.3; }
    if (ai.reverse > 0) {
      ai.reverse -= dt;
      input.up = false; input.down = true; input.steer = -input.steer;
      return input;
    }
    if (want > 2 && Math.abs(v.vf) < 1) ai.stuck = (ai.stuck || 0) + dt; else ai.stuck = 0;
    if (ai.stuck > 1.2) { ai.stuck = 0; ai.reverse = 1.0; ai.path = null; }
    return input;
  }

  function pedWalk(p, W, dt, R) {
    const ai = p.ai;
    let d = edgeDir(W, ai.from, ai.to);
    const e = W.edgeBetween(ai.from, ai.to);
    const off = (e ? e.rw : 7) + 2;
    let t = (p.x - d.A.x) * d.dx + (p.z - d.A.z) * d.dz;
    if (t > d.len - off + 0.5) {
      const nxt = chooseNext(W, ai.from, ai.to, R);
      ai.from = ai.to; ai.to = nxt;
      d = edgeDir(W, ai.from, ai.to);
      t = (p.x - d.A.x) * d.dx + (p.z - d.A.z) * d.dz;
    }
    const e2 = W.edgeBetween(ai.from, ai.to);
    const off2 = (e2 ? e2.rw : 7) + 2;
    const tt = clamp(t + 3, off2, d.len);
    const tx = d.A.x + d.dx * tt + d.rx * off2, tz = d.A.z + d.dz * tt + d.rz * off2;
    const dx = tx - p.x, dz = tz - p.z, dl = Math.hypot(dx, dz) || 1;
    const sp = ai.panic > 0 ? 5.5 : ai.speed;
    if (ai.panic > 0) ai.panic -= dt;
    return { vx: (dx / dl) * sp + (ai.dodgeX || 0), vz: (dz / dl) * sp + (ai.dodgeZ || 0), jump: false };
  }

  const api = { SPECS, GRAVITY, SWIM_Y, makeVehicle, stepVehicle, collideVehicles, circles, makeHuman, stepHuman, knockDown, chooseNext, edgeDir, trafficInput, policeInput, pedWalk, wrapAngle, clamp, lerp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.PixelSim = api;
})();
