'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3100;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC = path.resolve(process.env.PUBLIC_DIR || path.join(__dirname, 'public'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };
const MAX_PLAYERS = 16;
const MAX_SOCKETS = 48;
const MAX_BUFFERED = 1024 * 1024;
const HELLO_TIMEOUT = 10000;
const SHIRTS = [[0.96, 0.52, 0.12], [0.2, 0.6, 0.95], [0.3, 0.85, 0.35], [0.9, 0.2, 0.3], [0.95, 0.85, 0.2], [0.7, 0.35, 0.9], [0.95, 0.95, 0.95], [0.2, 0.85, 0.8]];
const MAX_FRAME = 64 * 1024;
const DAY_SECONDS = 1800;

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (urlPath.includes('\0')) {
    res.writeHead(400).end();
    return;
  }
  const file = path.normalize(path.join(PUBLIC, urlPath === '/' ? 'index.html' : urlPath));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const startedAt = Date.now();
const clockNow = () => (9 + ((Date.now() - startedAt) / 1000) * (24 / DAY_SECONDS)) % 24;

const clients = new Map();
let nextId = 1;

function frame(payload, opcode = 1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([head, data]);
}

function send(c, msg) {
  if (c.closed) return;
  if (c.socket.writableLength > MAX_BUFFERED) { drop(c); return; }
  try { c.socket.write(frame(typeof msg === 'string' ? msg : JSON.stringify(msg))); } catch { drop(c); }
}
function broadcast(msg, except) {
  const s = JSON.stringify(msg);
  for (const c of clients.values()) if (c !== except && c.joined) send(c, s);
}

function drop(c) {
  if (c.closed) return;
  c.closed = true;
  clearTimeout(c.helloTimer);
  clients.delete(c.id);
  try { c.socket.end(frame(Buffer.alloc(0), 8)); } catch {}
  setTimeout(() => { try { c.socket.destroy(); } catch {} }, 1000).unref();
  if (c.joined) broadcast({ t: 'leave', id: c.id, name: c.name });
}

const clean = (s, max) => String(s == null ? '' : s).replace(/[^\x20-\x7e]/g, '').trim().slice(0, max);
const num = (v, lim = 1e6) => (Number.isFinite(+v) ? Math.max(-lim, Math.min(lim, +v)) : 0);
const colorOk = (c) => Array.isArray(c) && c.length === 3 && c.every((v) => Number.isFinite(+v) && v >= 0 && v <= 1);

function sanitizeLook(l) {
  const def = { shirt: [0.96, 0.52, 0.12], pants: [0.12, 0.16, 0.32], skin: [0.85, 0.65, 0.48], style: 0, hair: 1 };
  if (!l || typeof l !== 'object') return def;
  return {
    shirt: colorOk(l.shirt) ? l.shirt.map(Number) : def.shirt,
    pants: colorOk(l.pants) ? l.pants.map(Number) : def.pants,
    skin: colorOk(l.skin) ? l.skin.map(Number) : def.skin,
    style: Math.max(0, Math.min(3, Math.floor(num(l.style)))),
    hair: Math.max(0, Math.min(4, Math.floor(num(l.hair)))),
  };
}

const VEH_TYPES = new Set(['compact', 'sedan', 'sports', 'van', 'taxi', 'police', 'bike', 'prop', 'airliner', 'jet', 'tank']);
const WEAPON_IDS = new Set(['fists', 'bat', 'knife', 'pistol', 'smg', 'shotgun', 'rifle', 'rocket', 'sniper']);
function sanitizeState(s) {
  if (!s || typeof s !== 'object') return null;
  const out = {
    x: num(s.x), y: num(s.y), z: num(s.z), h: num(s.h, 100), vx: num(s.vx, 500), vz: num(s.vz, 500), vy: num(s.vy, 500),
    st: ['walk', 'down', 'swim'].includes(s.st) ? s.st : 'walk', anim: num(s.anim, 1e7), spin: num(s.spin, 1e4),
    w: WEAPON_IDS.has(s.w) ? s.w : 'fists', aim: !!s.aim, fire: !!s.fire, chute: !!s.chute, fly: !!s.fly, big: !!s.big, nude: !!s.nude, fem: !!s.fem, pee: !!s.pee, wb: !!s.wb, wbf: !!s.wbf, pose: ['charge', 'jump', 'slam', 'land'].includes(s.pose) ? s.pose : '', air: !!s.air, hp: num(s.hp, 1000), atk: clean(s.atk, 8),
    v: null,
  };
  if (s.v && typeof s.v === 'object' && VEH_TYPES.has(s.v.type)) {
    out.v = { type: s.v.type, x: num(s.v.x), y: num(s.v.y), z: num(s.v.z), h: num(s.v.h, 100), p: num(s.v.p, 10), r: num(s.v.r, 10), spd: num(s.v.spd, 500), color: colorOk(s.v.color) ? s.v.color.map(Number) : [0.6, 0.6, 0.6], siren: !!s.v.siren, dead: !!s.v.dead, tur: num(s.v.tur, 10) };
  }
  return out;
}

function onMessage(c, text) {
  const now = Date.now();
  if (now - c.windowAt > 1000) { c.windowAt = now; c.count = 0; }
  if (++c.count > 120) return;
  let m;
  try { m = JSON.parse(text); } catch { return; }
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
  if (!c.joined) {
    if (m.t !== 'hello') return;
    const joined = [...clients.values()].filter((o) => o.joined).length;
    if (joined >= MAX_PLAYERS) { send(c, { t: 'full' }); drop(c); return; }
    c.joined = true;
    clearTimeout(c.helloTimer);
    c.name = clean(m.name, 16).toUpperCase() || `PLAYER ${c.id}`;
    c.look = sanitizeLook(m.look);
    c.look.shirt = SHIRTS[(c.id - 1) % SHIRTS.length];
    const players = [...clients.values()].filter((o) => o !== c && o.joined).map((o) => ({ id: o.id, name: o.name, look: o.look, s: o.state }));
    send(c, { t: 'welcome', id: c.id, name: c.name, look: c.look, clock: clockNow(), players });
    broadcast({ t: 'join', id: c.id, name: c.name, look: c.look }, c);
    return;
  }
  switch (m.t) {
    case 's': {
      const st = sanitizeState(m.s);
      if (!st) return;
      c.state = st;
      broadcast({ t: 's', id: c.id, s: st }, c);
      break;
    }
    case 'hit': {
      const target = clients.get(Math.floor(num(m.to)));
      if (!target || target === c || !target.joined) return;
      send(target, { t: 'hit', from: c.id, kind: m.kind === 'veh' ? 'veh' : 'human', dmg: Math.max(0, Math.min(2000, num(m.dmg))), vx: num(m.vx, 100), vz: num(m.vz, 100), power: Math.max(0, Math.min(30, num(m.power))), what: clean(m.what, 12), sman: !!m.sman });
      break;
    }
    case 'fx': {
      const kind = ['tracer', 'rocket', 'boom', 'shot', 'laser', 'spin', 'heat'].includes(m.kind) ? m.kind : null;
      if (!kind) return;
      if (kind === 'spin' || kind === 'heat') { const at = (c.bigFxAt || (c.bigFxAt = {})); if (now - (at[kind] || 0) < 5000) return; at[kind] = now; }
      const vec = (v) => (Array.isArray(v) && v.length >= 3 ? v.slice(0, 3).map((x) => num(x)) : null);
      const a = vec(m.a), b = vec(m.b);
      if (!a) return;
      broadcast({ t: 'fx', id: c.id, kind, a, b, w: clean(m.w, 10) }, c);
      break;
    }
    case 'chat': {
      const text2 = clean(m.text, 120);
      if (text2) broadcast({ t: 'chat', id: c.id, name: c.name, text: text2 });
      break;
    }
    case 'died': {
      const by = clients.get(Math.floor(num(m.by)));
      broadcast({ t: 'kill', victim: c.name, killer: by && by !== c ? by.name : null, how: clean(m.how, 12) });
      break;
    }
    default:
      break;
  }
}

server.on('upgrade', (req, socket) => {
  let pathname = '';
  try { pathname = new URL(req.url, 'http://x').pathname; } catch {}
  const key = req.headers['sec-websocket-key'];
  if (pathname !== '/ws' || String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return;
  }
  if (clients.size >= MAX_SOCKETS) {
    socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n');
    return;
  }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const c = { id: nextId++, socket, buf: Buffer.alloc(0), frags: [], joined: false, closed: false, name: '', look: null, state: null, windowAt: Date.now(), count: 0, alive: true };
  clients.set(c.id, c);
  c.helloTimer = setTimeout(() => { if (!c.joined) drop(c); }, HELLO_TIMEOUT);
  socket.on('data', (chunk) => {
    if (c.closed) return;
    c.buf = Buffer.concat([c.buf, chunk]);
    if (c.buf.length > MAX_FRAME * 2) { drop(c); return; }
    while (c.buf.length >= 2) {
      const b0 = c.buf[0], b1 = c.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (c.buf.length < 10) return; const big = c.buf.readBigUInt64BE(2); if (big > BigInt(MAX_FRAME)) { drop(c); return; } len = Number(big); off = 10; }
      if (len > MAX_FRAME || !masked || (op >= 8 && (len > 125 || !fin))) { drop(c); return; }
      if (c.buf.length < off + 4 + len) return;
      const mask = c.buf.subarray(off, off + 4);
      const data = Buffer.from(c.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      c.buf = c.buf.subarray(off + 4 + len);
      if (op === 8) { drop(c); return; }
      if (op === 9) { if (socket.writableLength > MAX_BUFFERED) { drop(c); return; } try { socket.write(frame(data, 10)); } catch {} continue; }
      if (op === 10) { c.alive = true; continue; }
      if (op === 0 || op === 1 || op === 2) {
        c.frags.push(data);
        if (c.frags.reduce((s, d) => s + d.length, 0) > MAX_FRAME) { drop(c); return; }
        if (!fin) continue;
        const msg = Buffer.concat(c.frags).toString('utf8');
        c.frags = [];
        c.alive = true;
        onMessage(c, msg);
        if (c.closed) return;
      }
    }
  });
  socket.on('close', () => drop(c));
  socket.on('error', () => drop(c));
});

setInterval(() => {
  for (const c of clients.values()) {
    if (!c.alive) { drop(c); continue; }
    c.alive = false;
    try { c.socket.write(frame(Buffer.alloc(0), 9)); } catch { drop(c); }
  }
}, 15000).unref();
setInterval(() => broadcast({ t: 'clock', clock: clockNow() }), 5000).unref();

server.listen(PORT, HOST, () => {
  console.log(`Pixel City is running: open http://localhost:${PORT}`);
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${PORT}`);
  if (lan.length) console.log(`Friends on your network can join at: ${lan.join('  ')}`);
});
