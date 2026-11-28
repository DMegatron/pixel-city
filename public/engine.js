(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const VS = `
    attribute vec3 aP; attribute vec3 aN; attribute vec4 aC;
    uniform mat4 uVP; uniform mat4 uM; uniform vec3 uLight;
    uniform vec3 uT1; uniform vec3 uT2; uniform vec3 uT3;
    varying vec3 vC; varying float vE; varying float vL; varying float vD;
    void main() {
      vec4 w = uM * vec4(aP, 1.0);
      gl_Position = uVP * w;
      vec3 n = normalize((uM * vec4(aN, 0.0)).xyz);
      vL = max(dot(n, uLight), 0.0);
      float a = aC.a;
      vec3 base = aC.rgb;
      vE = 0.0;
      if (a > 5.5) { base = uT3; vE = 1.0; }
      else if (a > 4.5) { base = uT2; vE = 1.0; }
      else if (a > 3.5) { base = uT3; }
      else if (a > 2.5) { base = uT2; }
      else if (a > 1.5) { base = uT1; }
      else if (a > 0.5) { vE = 1.0; }
      vC = base;
      vD = gl_Position.w;
    }`;
  const FS = `
    precision mediump float;
    varying vec3 vC; varying float vE; varying float vL; varying float vD;
    uniform vec3 uFog; uniform vec2 uFogRange; uniform float uLevels;
    uniform float uSun; uniform float uAmb; uniform float uNight;
    float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
    float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    void main() {
      vec3 lit = vC * (uAmb + uSun * vL);
      vec3 glow = vC * (0.62 + 0.7 * uNight);
      vec3 c = mix(lit, glow, vE);
      float f = clamp((vD - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
      c = mix(c, uFog, f * f * (1.0 - vE * 0.5 * uNight));
      c += (bayer4(gl_FragCoord.xy) - 0.5) / uLevels;
      c = floor(c * uLevels + 0.5) / uLevels;
      gl_FragColor = vec4(c, 1.0);
    }`;

  const M4 = {
    persp(fovy, aspect, n, f) {
      const t = 1 / Math.tan(fovy / 2);
      const nf = 1 / (n - f);
      return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
    },
    lookAt(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1,
      ]);
    },
    mul(a, b, o = new Float32Array(16)) {
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    trs(x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
      const r00 = cy * cr + sy * sp * sr, r01 = -cy * sr + sy * sp * cr, r02 = sy * cp;
      const r10 = cp * sr, r11 = cp * cr, r12 = -sp;
      const r20 = -sy * cr + cy * sp * sr, r21 = sy * sr + cy * sp * cr, r22 = cy * cp;
      return new Float32Array([r00 * s, r10 * s, r20 * s, 0, r01 * s, r11 * s, r21 * s, 0, r02 * s, r12 * s, r22 * s, 0, x, y, z, 1]);
    },
  };

  class Builder {
    constructor() { this.d = []; }
    tri(a, b, c, col, center) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      let flip;
      if (center) {
        const mx = (a[0] + b[0] + c[0]) / 3 - center[0], my = (a[1] + b[1] + c[1]) / 3 - center[1], mz = (a[2] + b[2] + c[2]) / 3 - center[2];
        flip = nx * mx + ny * my + nz * mz < 0;
      } else flip = ny < 0;
      if (flip) { nx = -nx; ny = -ny; nz = -nz; }
      const e = col[3] || 0;
      for (const p of [a, b, c]) this.d.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], e);
    }
    quad(a, b, c, d, col, center) { this.tri(a, b, c, col, center); this.tri(a, c, d, col, center); }
    hexa(v, col, skipBottom) {
      const center = [0, 1, 2].map((k) => v.reduce((s, p) => s + p[k], 0) / 8);
      const faces = [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
      if (!skipBottom) faces.push([0, 1, 2, 3]);
      for (const f of faces) this.quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], typeof col === 'function' ? col() : col, center);
    }
    box(x0, y0, z0, x1, y1, z1, col, skipBottom = true) {
      this.hexa([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], col, skipBottom);
    }
    cbox(cx, cy, cz, sx, sy, sz, col, skipBottom = false) {
      this.box(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, col, skipBottom);
    }
    flat(x0, z0, x1, z1, y, col) { this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], col); }
    cylX(cx, cy, cz, r, w, n, col, capCol) {
      const center = [cx, cy, cz];
      const ring = (x) => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 + Math.PI / n; return [x, cy + Math.cos(a) * r, cz + Math.sin(a) * r]; });
      const L = ring(cx - w / 2), R = ring(cx + w / 2);
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        this.quad(L[k], L[k2], R[k2], R[k], col, center);
        this.tri([cx - w / 2, cy, cz], L[k], L[k2], capCol, center);
        this.tri([cx + w / 2, cy, cz], R[k], R[k2], capCol, center);
      }
    }
    frustum(cx, y0, cz, r1, r2, h, n, col, off = 0) {
      const pick = () => (typeof col === 'function' ? col() : col);
      const ring = (r, y) => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 + off; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; });
      const B = ring(r1, y0), U = ring(r2, y0 + h);
      const center = [cx, y0 + h * (r2 > 0 ? 0.5 : 0.3), cz];
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        if (r2 > 0) {
          this.quad(B[k], B[k2], U[k2], U[k], pick(), center);
          this.tri([cx, y0 + h, cz], U[k], U[k2], pick(), center);
        } else this.tri(B[k], B[k2], [cx, y0 + h, cz], pick(), center);
      }
    }
    disc(cx, y, cz, rx, rz, n, col) {
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
        this.tri([cx, y, cz], [cx + Math.cos(a0) * rx, y, cz + Math.sin(a0) * rz], [cx + Math.cos(a1) * rx, y, cz + Math.sin(a1) * rz], col);
      }
    }
  }

  const FONT = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
    4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
    9: '111101111001110', ':': '000010000010000', '.': '000000000000010', '/': '001001010100100', '-': '000000111000000',
    '!': '010010010000010', '?': '110001010000010', '+': '000010111010000', ' ': '000000000000000', '(': '010100100100010',
    ')': '010001001001010', "'": '010010000000000', '#': '101111101111101', '%': '101001010100101', '>': '100010001010100',
    '<': '001010100010001', '_': '000000000000111', ',': '000000000010100', '=': '000111000111000', '*': '000101010101000',
    $: '011110010011110', '&': '010101010101011',
  };
  const OUTLINE = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

  function createText(ctx) {
    const width = (str, s) => Math.max(0, String(str).length * 4 * s - s);
    const glyphs = (str, x0, y, s, ox, oy) => {
      for (let k = 0; k < str.length; k++) {
        const g = FONT[str[k]] || FONT['?'];
        for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === '1') ctx.fillRect(x0 + k * 4 * s + q * s + ox, y + r * s + oy, s, s);
      }
    };
    const draw = (str, x, y, s, col, align = 'left', outline = '#05050c') => {
      str = String(str).toUpperCase();
      const x0 = Math.round(align === 'center' ? x - width(str, s) / 2 : align === 'right' ? x - width(str, s) : x);
      y = Math.round(y);
      if (outline) {
        const o = Math.max(1, Math.round(s / 2));
        ctx.fillStyle = outline;
        for (const [dx, dy] of OUTLINE) glyphs(str, x0, y, s, dx * o, dy * o);
        glyphs(str, x0, y, s, o + 1, o + 1);
      }
      ctx.fillStyle = col;
      glyphs(str, x0, y, s, 0, 0);
    };
    return { width, draw };
  }

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', { antialias: false, depth: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const loc = {};
    for (const a of ['aP', 'aN', 'aC']) { loc[a] = gl.getAttribLocation(prog, a); gl.enableVertexAttribArray(loc[a]); }
    for (const u of ['uVP', 'uM', 'uLight', 'uT1', 'uT2', 'uT3', 'uFog', 'uFogRange', 'uLevels', 'uSun', 'uAmb', 'uNight']) loc[u] = gl.getUniformLocation(prog, u);
    gl.uniform1f(loc.uLevels, 10);
    gl.enable(gl.DEPTH_TEST);

    const upload = (b, usage = gl.STATIC_DRAW, buf = gl.createBuffer()) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.d), usage);
      return { buf, count: b.d.length / 10 };
    };
    let tints = '';
    const setTints = (t1, t2, t3) => {
      const key = `${t1}|${t2}|${t3}`;
      if (key === tints) return;
      tints = key;
      gl.uniform3fv(loc.uT1, t1); gl.uniform3fv(loc.uT2, t2); gl.uniform3fv(loc.uT3, t3);
    };
    const WHITE = [1, 1, 1];
    const draw = (mesh, model, t1 = WHITE, t2 = WHITE, t3 = WHITE) => {
      if (!mesh || !mesh.count) return;
      setTints(t1, t2, t3);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
      gl.vertexAttribPointer(loc.aP, 3, gl.FLOAT, false, 40, 0);
      gl.vertexAttribPointer(loc.aN, 3, gl.FLOAT, false, 40, 12);
      gl.vertexAttribPointer(loc.aC, 4, gl.FLOAT, false, 40, 24);
      gl.uniformMatrix4fv(loc.uM, false, model);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    };
    const frame = (w, h, vp, env) => {
      gl.viewport(0, 0, w, h);
      gl.clearColor(env.sky[0], env.sky[1], env.sky[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(loc.uVP, false, vp);
      gl.uniform3fv(loc.uFog, env.sky);
      gl.uniform2f(loc.uFogRange, env.fog[0], env.fog[1]);
      gl.uniform3fv(loc.uLight, env.light);
      gl.uniform1f(loc.uSun, env.sun);
      gl.uniform1f(loc.uAmb, env.amb);
      gl.uniform1f(loc.uNight, env.night);
    };
    const drawAdd = (meshModels) => {
      if (!meshModels.length) return;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
      for (const [mesh, model] of meshModels) draw(mesh, model);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthMask(true); gl.disable(gl.BLEND);
    };
    const setLevels = (n) => gl.uniform1f(loc.uLevels, n);
    const drawBlend = (meshModels, alpha) => {
      if (!meshModels.length) return;
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, alpha); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
      for (const [mesh, model] of meshModels) draw(mesh, model);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthMask(true); gl.disable(gl.BLEND);
    };
    const setFog = (c) => gl.uniform3fv(loc.uFog, c);
    const useMain = () => { gl.useProgram(prog); for (const a of ['aP', 'aN', 'aC']) gl.enableVertexAttribArray(loc[a]); };
    return { gl, upload, draw, drawAdd, drawBlend, frame, setLevels, setFog, useMain, deleteMesh: (m) => m && gl.deleteBuffer(m.buf) };
  }

  window.PixelEngine = { M4, Builder, createRenderer, createText, clamp };
})();
