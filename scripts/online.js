'use strict';

const { spawn } = require('child_process');
const path = require('path');

const PORT = Number(process.env.PORT) || 3100;
const BIN = process.env.CLOUDFLARED || 'cloudflared';
const children = [];

function stopAll(code = 0) {
  for (const c of children) { try { c.kill('SIGTERM'); } catch {} }
  setTimeout(() => process.exit(code), 300).unref();
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'inherit', 'inherit'] });
children.push(server);
server.on('exit', (code) => { console.error(`Game server stopped (code ${code}).`); stopAll(code || 1); });

const token = process.env.CLOUDFLARE_TUNNEL_TOKEN;
const proto = process.env.TUNNEL_PROTOCOL ? ['--protocol', process.env.TUNNEL_PROTOCOL] : [];
const args = token ? ['tunnel', '--no-autoupdate', ...proto, 'run', '--token', token] : ['tunnel', '--no-autoupdate', ...proto, '--url', `http://localhost:${PORT}`];
const tunnel = spawn(BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
children.push(tunnel);
let announced = false;
let warnedBlocked = false, connected = false;
const scan = (buf) => {
  const text = buf.toString();
  if (process.env.TUNNEL_VERBOSE) process.stderr.write(text);
  if (/Registered tunnel connection/.test(text) && !connected) { connected = true; if (announced && !token) console.log('Tunnel connected - the link above is live.\n'); }
  if (!warnedBlocked && /hard_fail=true|Allow outbound (QUIC|TCP)/.test(text)) {
    warnedBlocked = true;
    console.error('\nWarning: this network is blocking Cloudflare Tunnel (outbound port 7844, UDP and TCP).');
    console.error('The link will show "Cloudflare Tunnel error 530" until that is allowed. Try another network/hotspot,');
    console.error('or ask your network admin to allow outbound 7844. LAN play still works on the addresses above.\n');
  }
  const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (m && !announced) {
    announced = true;
    console.log('\n==============================================================');
    console.log(' Pixel City is online. Send this link to your friends:');
    console.log(`   ${m[0]}`);
    console.log(' (Ctrl+C stops the server and the tunnel)');
    console.log('==============================================================\n');
  }
  if (token && !announced && /Registered tunnel connection/.test(text)) {
    announced = true;
    console.log('\nCloudflare tunnel connected. Players join at the hostname you set up for this tunnel in Cloudflare.\n');
  }
};
tunnel.stdout.on('data', scan);
tunnel.stderr.on('data', scan);
tunnel.on('error', (e) => {
  if (e.code === 'ENOENT') {
    console.error('\ncloudflared is not installed, so the game is only reachable on your own network.');
    console.error('Install it (macOS: brew install cloudflared, others: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and run npm run online again.\n');
  } else console.error('Could not start cloudflared:', e.message);
});
tunnel.on('exit', (code) => { if (code) console.error(`cloudflared exited (code ${code}). The game still runs locally on port ${PORT}.`); });
