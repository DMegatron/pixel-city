(function () {
  'use strict';

  const PAL = ['body', 'head', 'Larm', 'Lfore', 'Lhand', 'Rarm', 'Rfore', 'Rhand', 'Lthigh', 'Lshin', 'Lfoot', 'Rthigh', 'Rshin', 'Rfoot'];
  const PI = Object.fromEntries(PAL.map((n, i) => [n, i]));

  function boneGroup(name) {
    const n = name || '';
    for (const side of ['Left', 'Right']) {
      const s = side[0];
      if (new RegExp(side + 'Hand').test(n)) return PI[s + 'hand'];
      if (new RegExp(side + 'ForeArm').test(n)) return PI[s + 'fore'];
      if (new RegExp(side + 'Arm').test(n)) return PI[s + 'arm'];
      if (new RegExp(side + 'UpLeg').test(n)) return PI[s + 'thigh'];
      if (new RegExp(side + 'Leg').test(n)) return PI[s + 'shin'];
      if (new RegExp(side + '(Foot|Toe)').test(n)) return PI[s + 'foot'];
    }
    if (/Neck|Head/.test(n)) return PI.head;
    return PI.body;
  }

  const m4 = {
    ident: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    trs(t, q, s) {
      const [x, y, z, w] = q || [0, 0, 0, 1], [sx, sy, sz] = s || [1, 1, 1], [tx, ty, tz] = t || [0, 0, 0];
      const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
      return [(1 - 2 * (yy + zz)) * sx, (2 * (xy + wz)) * sx, (2 * (xz - wy)) * sx, 0, (2 * (xy - wz)) * sy, (1 - 2 * (xx + zz)) * sy, (2 * (yz + wx)) * sy, 0, (2 * (xz + wy)) * sz, (2 * (yz - wx)) * sz, (1 - 2 * (xx + yy)) * sz, 0, tx, ty, tz, 1];
    },
    p(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]; },
    n(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]]; },
  };

  async function decodeImage(bytes, mime) {
    const bmp = await createImageBitmap(new Blob([bytes], { type: mime || 'image/png' }));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
    return { w: c.width, h: c.height, d: ctx.getImageData(0, 0, c.width, c.height).data };
  }
  function sample(img, u, v) {
    if (!img) return [1, 1, 1];
    u = u - Math.floor(u); v = v - Math.floor(v);
    const x = Math.min(img.w - 1, Math.floor(u * img.w)), y = Math.min(img.h - 1, Math.floor(v * img.h)), i = (y * img.w + x) * 4;
    const lin = (c) => Math.pow(c / 255, 1.0);
    return [lin(img.d[i]), lin(img.d[i + 1]), lin(img.d[i + 2])];
  }

  async function load(url, targetHeight) {
    const buf = await (await fetch(url)).arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB');
    let off = 12, J = null, binOff = 0;
    while (off < buf.byteLength) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      if (type === 0x4e4f534a) J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
      else if (type === 0x004e4942) binOff = off + 8;
      off += 8 + len;
    }
    const COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    const CT = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array };
    const acc = (i) => {
      const a = J.accessors[i], bv = J.bufferViews[a.bufferView], n = COMP[a.type], C = CT[a.componentType], es = C.BYTES_PER_ELEMENT;
      const start = binOff + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * es, out = new Float32Array(a.count * n);
      const view = new DataView(buf);
      const rd = { 5126: (o) => view.getFloat32(o, true), 5123: (o) => view.getUint16(o, true), 5125: (o) => view.getUint32(o, true), 5121: (o) => view.getUint8(o), 5122: (o) => view.getInt16(o, true), 5120: (o) => view.getInt8(o) }[a.componentType];
      const norm = a.normalized ? ({ 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType] || 1) : 1;
      for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = rd(start + k * stride + c * es) / norm;
      return out;
    };
    const imgs = await Promise.all((J.images || []).map((im) => { const bv = J.bufferViews[im.bufferView]; return decodeImage(new Uint8Array(buf, binOff + (bv.byteOffset || 0), bv.byteLength), im.mimeType); }));
    const texImg = (t) => (t && J.textures[t.index] ? imgs[J.textures[t.index].source] : null);

    const G = new Array(J.nodes.length);
    const visit = (ni, parent) => {
      const nd = J.nodes[ni];
      const local = nd.matrix ? nd.matrix.slice() : m4.trs(nd.translation, nd.rotation, nd.scale);
      G[ni] = m4.mul(parent, local);
      for (const c of nd.children || []) visit(c, G[ni]);
    };
    for (const r of J.scenes[J.scene || 0].nodes) visit(r, m4.ident());

    const skin = J.skins && J.skins[0];
    const ibm = skin && skin.inverseBindMatrices != null ? acc(skin.inverseBindMatrices) : null;
    const jointMat = skin ? skin.joints.map((jn, k) => m4.mul(G[jn], ibm ? Array.from(ibm.slice(k * 16, k * 16 + 16)) : m4.ident())) : [];
    const jointPal = skin ? skin.joints.map((jn) => boneGroup(J.nodes[jn].name)) : [];

    const P = [], N = [], Ccol = [], E = [], JI = [], WW = [], IDX = [], RAWP = [], RAWN = [], PRIM = [], EYE = [];
    let base = 0, eyeZ = 0, eyeN = 0, primId = 0;
    for (let ni = 0; ni < J.nodes.length; ni++) {
      const nd = J.nodes[ni];
      if (nd.mesh == null) continue;
      for (const pr of J.meshes[nd.mesh].primitives) {
        const pos = acc(pr.attributes.POSITION), nor = pr.attributes.NORMAL != null ? acc(pr.attributes.NORMAL) : null, uv = pr.attributes.TEXCOORD_0 != null ? acc(pr.attributes.TEXCOORD_0) : null;
        const jj = pr.attributes.JOINTS_0 != null && skin ? acc(pr.attributes.JOINTS_0) : null, ww = pr.attributes.WEIGHTS_0 != null && skin ? acc(pr.attributes.WEIGHTS_0) : null;
        const mat = J.materials[pr.material] || {}, pbr = mat.pbrMetallicRoughness || {}, bcf = pbr.baseColorFactor || [1, 1, 1, 1];
        const bImg = texImg(pbr.baseColorTexture), eImg = texImg(mat.emissiveTexture), ef = mat.emissiveFactor || [0, 0, 0];
        const isEye = /eye/i.test(mat.name || '');
        const cnt = pos.length / 3;
        for (let k = 0; k < cnt; k++) {
          const v = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]], nn = nor ? [nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]] : [0, 1, 0];
          let bp = [0, 0, 0], bn = [0, 0, 0];
          const pal = new Map();
          if (jj) {
            for (let c = 0; c < 4; c++) {
              const w = ww[k * 4 + c]; if (w <= 0) continue;
              const jIdx = jj[k * 4 + c], M = jointMat[jIdx];
              const pp = m4.p(M, v), pn = m4.n(M, nn);
              bp = [bp[0] + pp[0] * w, bp[1] + pp[1] * w, bp[2] + pp[2] * w]; bn = [bn[0] + pn[0] * w, bn[1] + pn[1] * w, bn[2] + pn[2] * w];
              const g = jointPal[jIdx]; pal.set(g, (pal.get(g) || 0) + w);
            }
          } else { bp = m4.p(G[ni], v); bn = m4.n(G[ni], nn); pal.set(0, 1); }
          const ln = Math.hypot(bn[0], bn[1], bn[2]) || 1;
          P.push(bp[0], bp[1], bp[2]); N.push(bn[0] / ln, bn[1] / ln, bn[2] / ln);
          RAWP.push(v[0], v[1], v[2]); RAWN.push(nn[0], nn[1], nn[2]); PRIM.push(primId); EYE.push(isEye ? 1 : 0);
          const t = uv ? [uv[k * 2], uv[k * 2 + 1]] : [0, 0];
          const tc = bImg ? sample(bImg, t[0], t[1]) : [1, 1, 1];
          Ccol.push(tc[0] * bcf[0], tc[1] * bcf[1], tc[2] * bcf[2]);
          const ec = eImg ? sample(eImg, t[0], t[1]) : [1, 1, 1];
          E.push(Math.min(1, Math.max(ec[0] * ef[0], ec[1] * ef[1], ec[2] * ef[2]) * (eImg ? 1 : 0)));
          const top = [...pal.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
          const sum = top.reduce((s, e) => s + e[1], 0) || 1;
          for (let c = 0; c < 4; c++) { JI.push(top[c] ? top[c][0] : 0); WW.push(top[c] ? top[c][1] / sum : 0); }
          if (isEye) { eyeZ += bp[2]; eyeN++; }
        }
        if (pr.indices != null) { const ix = acc(pr.indices); for (let k = 0; k < ix.length; k++) IDX.push(base + ix[k]); }
        else for (let k = 0; k < cnt; k++) IDX.push(base + k);
        base += cnt; primId++;
      }
    }
    let rawMode = false;
    if (skin) {
      let jmin = Infinity, jmax = -Infinity; for (const jn of skin.joints) { jmin = Math.min(jmin, G[jn][13]); jmax = Math.max(jmax, G[jn][13]); }
      let pmin = Infinity, pmax = -Infinity; for (let k = 1; k < P.length; k += 3) { pmin = Math.min(pmin, P[k]); pmax = Math.max(pmax, P[k]); }
      const ratio = (pmax - pmin) / Math.max(1e-9, jmax - jmin);
      rawMode = ratio > 20 || ratio < 0.05;
    }
    if (rawMode) {
      const nv = P.length / 3, primExt = new Map();
      for (let k = 0; k < nv; k++) { const id = PRIM[k], e = primExt.get(id) || 0; primExt.set(id, Math.max(e, Math.abs(RAWP[k * 3]), Math.abs(RAWP[k * 3 + 1]), Math.abs(RAWP[k * 3 + 2]))); }
      const big = Math.max(...primExt.values()), keep = new Set([...primExt].filter(([, e]) => e > big * 0.01).map(([id]) => id));
      const dom = (k) => JI[k * 4];
      const cen = (pred) => { const c = [0, 0, 0]; let n2 = 0; for (let k = 0; k < nv; k++) if (keep.has(PRIM[k]) && pred(k)) { c[0] += RAWP[k * 3]; c[1] += RAWP[k * 3 + 1]; c[2] += RAWP[k * 3 + 2]; n2++; } return n2 ? c.map((v) => v / n2) : null; };
      const head = cen((k) => dom(k) === PI.head), feet = cen((k) => dom(k) === PI.Lfoot || dom(k) === PI.Rfoot), lh = cen((k) => dom(k) === PI.Lhand || dom(k) === PI.Lfore), rh = cen((k) => dom(k) === PI.Rhand || dom(k) === PI.Rfore), eyes = cen((k) => EYE[k] === 1);
      const d = [0, 1, 2].map((a) => head[a] - feet[a]), up = d.map(Math.abs).indexOf(Math.max(...d.map(Math.abs))), upS = Math.sign(d[up]);
      const rest = [0, 1, 2].filter((a) => a !== up), sd = rest.map((a) => lh[a] - rh[a]), side = rest[Math.abs(sd[0]) > Math.abs(sd[1]) ? 0 : 1], sideS = Math.sign(lh[side] - rh[side]);
      const fwd = rest.find((a) => a !== side), fwdS = eyes ? Math.sign(eyes[fwd] - head[fwd]) || 1 : 1;
      const map = (x) => [x[side] * sideS, x[up] * upS, x[fwd] * fwdS];
      const P2 = [], N2 = [], C2 = [], E2 = [], J2 = [], W2 = [], remap = new Int32Array(nv).fill(-1);
      let nn = 0;
      for (let k = 0; k < nv; k++) {
        if (!keep.has(PRIM[k])) continue;
        remap[k] = nn++;
        const q = map([RAWP[k * 3], RAWP[k * 3 + 1], RAWP[k * 3 + 2]]), n3 = map([RAWN[k * 3], RAWN[k * 3 + 1], RAWN[k * 3 + 2]]), l3 = Math.hypot(n3[0], n3[1], n3[2]) || 1;
        P2.push(q[0], q[1], q[2]); N2.push(n3[0] / l3, n3[1] / l3, n3[2] / l3); C2.push(Ccol[k * 3], Ccol[k * 3 + 1], Ccol[k * 3 + 2]); E2.push(E[k]);
        for (let c = 0; c < 4; c++) { J2.push(JI[k * 4 + c]); W2.push(WW[k * 4 + c]); }
      }
      const I2 = []; for (let t = 0; t < IDX.length; t += 3) { const a = remap[IDX[t]], b = remap[IDX[t + 1]], c = remap[IDX[t + 2]]; if (a >= 0 && b >= 0 && c >= 0) I2.push(a, b, c); }
      P.length = 0; P.push(...P2); N.length = 0; N.push(...N2); Ccol.length = 0; Ccol.push(...C2); E.length = 0; E.push(...E2); JI.length = 0; JI.push(...J2); WW.length = 0; WW.push(...W2); IDX.length = 0; IDX.push(...I2);
      base = nn; eyeN = 0;
    }
    const PIV_RAW = {};
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < P.length; k += 3) { minX = Math.min(minX, P[k]); maxX = Math.max(maxX, P[k]); minY = Math.min(minY, P[k + 1]); maxY = Math.max(maxY, P[k + 1]); minZ = Math.min(minZ, P[k + 2]); maxZ = Math.max(maxZ, P[k + 2]); }
    const sc = targetHeight / (maxY - minY), cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const flip = eyeN && eyeZ / eyeN < cz ? -1 : 1;
    const fixP = (x, y, z) => [(x - cx) * sc * flip, (y - minY) * sc, (z - cz) * sc * flip];
    for (let k = 0; k < P.length; k += 3) { const q = fixP(P[k], P[k + 1], P[k + 2]); P[k] = q[0]; P[k + 1] = q[1]; P[k + 2] = q[2]; N[k] *= flip; N[k + 2] *= flip; }
    const jpos = (re) => { if (!skin) return [0, 0, 0]; const k = skin.joints.findIndex((jn) => re.test(J.nodes[jn].name || '')); if (k < 0) return [0, 0, 0]; const g = G[skin.joints[k]]; return fixP(g[12], g[13], g[14]); };
    const boundary = (A, B) => {
      const c = [0, 0, 0]; let n2 = 0;
      for (let k = 0; k < P.length / 3; k++) {
        let wa = 0, wb = 0; for (let q = 0; q < 4; q++) { if (JI[k * 4 + q] === A) wa += WW[k * 4 + q]; if (JI[k * 4 + q] === B) wb += WW[k * 4 + q]; }
        if (wa > 0.12 && wb > 0.12) { c[0] += P[k * 3]; c[1] += P[k * 3 + 1]; c[2] += P[k * 3 + 2]; n2++; }
      }
      if (n2) return c.map((v) => v / n2);
      let best = null, bd = Infinity; const cb = [0, 0, 0]; let nb = 0;
      for (let k = 0; k < P.length / 3; k++) if (JI[k * 4] === B) { cb[0] += P[k * 3]; cb[1] += P[k * 3 + 1]; cb[2] += P[k * 3 + 2]; nb++; }
      if (!nb) return [0, 0, 0]; cb[0] /= nb; cb[1] /= nb; cb[2] /= nb;
      for (let k = 0; k < P.length / 3; k++) if (JI[k * 4] === A) { const dd = Math.hypot(P[k * 3] - cb[0], P[k * 3 + 1] - cb[1], P[k * 3 + 2] - cb[2]); if (dd < bd) { bd = dd; best = [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]; } }
      return best || cb;
    };
    const farthest = (A, from) => { let best = from, bd = -1; for (let k = 0; k < P.length / 3; k++) if (JI[k * 4] === A) { const dd = Math.hypot(P[k * 3] - from[0], P[k * 3 + 1] - from[1], P[k * 3 + 2] - from[2]); if (dd > bd) { bd = dd; best = [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]; } } return best; };
    const derived = () => {
      const o = {};
      for (const s of ['L', 'R']) {
        o[s + 'sh'] = boundary(PI.body, PI[s + 'arm']); o[s + 'el'] = boundary(PI[s + 'arm'], PI[s + 'fore']); o[s + 'wr'] = boundary(PI[s + 'fore'], PI[s + 'hand']); o[s + 'tip'] = farthest(PI[s + 'hand'], o[s + 'wr']);
        o[s + 'hip'] = boundary(PI.body, PI[s + 'thigh']); o[s + 'kn'] = boundary(PI[s + 'thigh'], PI[s + 'shin']); o[s + 'an'] = boundary(PI[s + 'shin'], PI[s + 'foot']);
      }
      o.neck = boundary(PI.body, PI.head); o.head = o.neck.slice(); o.head[1] += 0.06 * targetHeight;
      return o;
    };
    if (rawMode) {
      const dv0 = derived();
      for (const key in dv0) PIV_RAW[key] = dv0[key];
    }
    const piv = rawMode ? PIV_RAW : {
      Lsh: jpos(/LeftArm(_\d+)?$/), Lel: jpos(/LeftForeArm(_\d+)?$/), Lwr: jpos(/LeftHand(_\d+)?$/), Ltip: jpos(/LeftHandMiddle4/),
      Rsh: jpos(/RightArm(_\d+)?$/), Rel: jpos(/RightForeArm(_\d+)?$/), Rwr: jpos(/RightHand(_\d+)?$/), Rtip: jpos(/RightHandMiddle4/),
      Lhip: jpos(/LeftUpLeg(_\d+)?$/), Lkn: jpos(/LeftLeg(_\d+)?$/), Lan: jpos(/LeftFoot(_\d+)?$/),
      Rhip: jpos(/RightUpLeg(_\d+)?$/), Rkn: jpos(/RightLeg(_\d+)?$/), Ran: jpos(/RightFoot(_\d+)?$/),
      neck: jpos(/Neck(_\d+)?$/), head: jpos(/Head(_\d+)?$/),
    };
    if (IDX.length && base > 65535) throw new Error('too many vertices for 16-bit indices');
    return {
      rawMode,
      pos: new Float32Array(P), nrm: new Float32Array(N), col: new Float32Array(Ccol), emi: new Float32Array(E), ji: new Float32Array(JI), w: new Float32Array(WW), idx: new Uint16Array(IDX),
      piv, height: targetHeight, verts: base, tris: IDX.length / 3, palette: PAL, credit: (J.asset && J.asset.extras) || null, flip,
    };
  }

  const VS = `
    attribute vec3 aP; attribute vec3 aN; attribute vec3 aC; attribute float aE; attribute vec4 aJ; attribute vec4 aW;
    uniform mat4 uVP; uniform mat4 uM; uniform mat4 uB[14]; uniform vec3 uLight; uniform vec3 uTint; uniform float uGlow;
    varying vec3 vC; varying float vE; varying float vL; varying float vD;
    void main() {
      mat4 S = uB[int(aJ.x + 0.5)] * aW.x + uB[int(aJ.y + 0.5)] * aW.y + uB[int(aJ.z + 0.5)] * aW.z + uB[int(aJ.w + 0.5)] * aW.w;
      vec4 w = uM * (S * vec4(aP, 1.0));
      gl_Position = uVP * w;
      vec3 n = normalize((uM * (S * vec4(aN, 0.0))).xyz);
      vL = max(dot(n, uLight), 0.0);
      vC = aC * uTint; vE = min(1.0, aE + uGlow); vD = gl_Position.w;
    }`;
  const FS = `
    precision mediump float;
    varying vec3 vC; varying float vE; varying float vL; varying float vD;
    uniform vec3 uFog; uniform vec2 uFogRange; uniform float uLevels; uniform float uSun; uniform float uAmb; uniform float uNight;
    float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
    float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    void main() {
      vec3 lit = vC * (uAmb + uSun * vL) + vC * 0.12;
      vec3 glow = vC * (0.9 + 0.5 * uNight);
      vec3 c = mix(lit, glow, vE * 0.8);
      float f = clamp((vD - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
      c = mix(c, uFog, f * f);
      c += (bayer4(gl_FragCoord.xy) - 0.5) / uLevels;
      c = floor(c * uLevels + 0.5) / uLevels;
      gl_FragColor = vec4(c, 1.0);
    }`;

  function createSkinned(gl, model) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const A = {}, U = {};
    for (const a of ['aP', 'aN', 'aC', 'aE', 'aJ', 'aW']) A[a] = gl.getAttribLocation(prog, a);
    for (const u of ['uVP', 'uM', 'uB', 'uLight', 'uFog', 'uFogRange', 'uLevels', 'uSun', 'uAmb', 'uNight', 'uTint', 'uGlow']) U[u] = gl.getUniformLocation(prog, u);
    const mk = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
    const B = { aP: [mk(model.pos), 3], aN: [mk(model.nrm), 3], aC: [mk(model.col), 3], aE: [mk(model.emi), 1], aJ: [mk(model.ji), 4], aW: [mk(model.w), 4] };
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.idx, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    const pal = new Float32Array(16 * 14);
    return {
      draw(vp, M, bones, env, opts = {}) {
        gl.useProgram(prog);
        for (const a in B) { if (A[a] < 0) continue; gl.enableVertexAttribArray(A[a]); gl.bindBuffer(gl.ARRAY_BUFFER, B[a][0]); gl.vertexAttribPointer(A[a], B[a][1], gl.FLOAT, false, 0, 0); }
        for (let i = 0; i < 14; i++) pal.set(bones[i], i * 16);
        gl.uniformMatrix4fv(U.uB, false, pal);
        gl.uniformMatrix4fv(U.uVP, false, vp); gl.uniformMatrix4fv(U.uM, false, M);
        gl.uniform3fv(U.uLight, env.light); gl.uniform3fv(U.uFog, env.sky); gl.uniform2f(U.uFogRange, env.fog[0], env.fog[1]);
        gl.uniform1f(U.uLevels, opts.levels || 40); gl.uniform1f(U.uSun, env.sun); gl.uniform1f(U.uAmb, env.amb); gl.uniform1f(U.uNight, env.night);
        gl.uniform3fv(U.uTint, opts.tint || [1, 1, 1]); gl.uniform1f(U.uGlow, opts.glow || 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
        gl.drawElements(gl.TRIANGLES, model.idx.length, gl.UNSIGNED_SHORT, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
        for (const a of ['aE', 'aJ', 'aW']) if (A[a] >= 0) gl.disableVertexAttribArray(A[a]);
      },
    };
  }

  function poseBones(model, M4, pose) {
    const piv = model.piv, I = M4.trs(0, 0, 0);
    const T = (p) => M4.trs(p[0], p[1], p[2]), Ti = (p) => M4.trs(-p[0], -p[1], -p[2]);
    const tp = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
    const Rx = (a) => M4.trs(0, 0, 0, 0, a, 0), Rz = (a) => M4.trs(0, 0, 0, 0, 0, a);
    const Rax = (p, q, t) => {
      let x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const c = Math.cos(t), s = Math.sin(t), k = 1 - c;
      return new Float32Array([k * x * x + c, k * x * y + s * z, k * x * z - s * y, 0, k * x * y - s * z, k * y * y + c, k * y * z + s * x, 0, k * x * z + s * y, k * y * z - s * x, k * z * z + c, 0, 0, 0, 0, 1]);
    };
    if (!model.down) {
      model.down = {};
      for (const s of ['L', 'R']) {
        const sh = piv[s + 'sh'], wr = piv[s + 'wr'];
        let best = 0, by = Infinity;
        for (let k = -40; k <= 40; k++) { const a = (k / 40) * Math.PI; const q = tp(M4.mul(T(sh), M4.mul(Rz(a), Ti(sh))), wr); const dx = q[0] - sh[0]; const score = q[1] + Math.abs(dx) * 0.3; if (score < by) { by = score; best = a; } }
        model.down[s] = best;
      }
    }
    const out = new Array(14).fill(I);
    const bd = pose.body || [0, 0, 0], hc = [(piv.Lhip[0] + piv.Rhip[0]) / 2, (piv.Lhip[1] + piv.Rhip[1]) / 2, (piv.Lhip[2] + piv.Rhip[2]) / 2];
    const C = M4.mul(T(hc), M4.mul(M4.trs(0, 0, 0, bd[0] || 0, bd[1] || 0, bd[2] || 0), Ti(hc)));
    out[0] = C;
    out[1] = M4.mul(C, pose.head ? M4.mul(T(piv.neck), M4.mul(M4.trs(0, 0, 0, pose.head[0] || 0, pose.head[1] || 0, 0), Ti(piv.neck))) : I);
    for (const s of ['L', 'R']) {
      const a = pose[s + 'arm'] || [0, 0, 0], sh = piv[s + 'sh'], el = piv[s + 'el'];
      const D = Rz(model.down[s] + (a[1] || 0));
      const Rup = M4.mul(M4.trs(0, 0, 0, a[3] || 0, a[0] || 0, 0), D);
      const Up = M4.mul(T(sh), M4.mul(Rup, Ti(sh)));
      const elP = tp(Up, el);
      const Rfo = M4.mul(M4.trs(0, 0, 0, a[3] || 0, a[0] || 0, 0), M4.mul(Rz(a[1] || 0), M4.mul(Rx(a[2] || 0), M4.mul(Rz(model.down[s]), Rax(piv[s + 'wr'], el, a[4] || 0)))));
      const Fo = M4.mul(T(elP), M4.mul(Rfo, Ti(el)));
      out[PI[s + 'arm']] = M4.mul(C, Up); out[PI[s + 'fore']] = M4.mul(C, Fo); out[PI[s + 'hand']] = out[PI[s + 'fore']];
      const l = pose[s + 'leg'] || [0, 0, 0], hip = piv[s + 'hip'], kn = piv[s + 'kn'], an = piv[s + 'an'];
      const Th = M4.mul(T(hip), M4.mul(Rx(l[0]), Ti(hip)));
      const knP = tp(Th, kn);
      const Sh = M4.mul(T(knP), M4.mul(Rx(l[0] + l[1]), Ti(kn)));
      const anP = tp(Sh, an);
      const Ft = M4.mul(T(anP), M4.mul(Rx(l[0] + l[1] + (l[2] || 0)), Ti(an)));
      out[PI[s + 'thigh']] = Th; out[PI[s + 'shin']] = Sh; out[PI[s + 'foot']] = Ft;
    }
    return out;
  }

  window.PixelWaybig = { load, createSkinned, poseBones, PAL };
})();
