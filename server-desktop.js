'use strict';
/* 工作台内置同步服务：静态文件 + 共享状态 API + 局域网 HTTPS（PWA 离线必需）。
   HTTP(8787) 保持兼容并用于证书引导；HTTPS(8443) 承载 PWA，Service Worker 仅在安全上下文注册。 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { ensureCerts, CA_CRT, SRV_KEY, SRV_CRT } = require('./certs');
const cloudSync = require('./cloud-sync');
const peerRegistry = require('./peer-registry');
const p2pSync = require('./p2p-sync');

/* 按网卡名与私网段评分排序：真实 WLAN/以太网优先，虚拟网卡（172 段/VMware）降权。
   证书 SAN 用简单全量列表（certs.js 内部），对外展示与地址选择用此评分版。 */
function lanIPs() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family !== 'IPv4' || n.internal) continue;
      const ip = n.address;
      if (/^127\./.test(ip) || /^169\.254\./.test(ip)) continue;
      const label = String(name || '').toLowerCase();
      let score = 0;
      if (/(wi-?fi|wlan|以太网|ethernet|^eth|^en\d|无线网络连接)/.test(label)) score += 4;
      if (/(virtualbox|vmware|hyper-v|docker|vethernet|虚拟|loopback|tunnel|tap)/.test(label)) score -= 6;
      if (/^192\.168\./.test(ip) || /^10\./.test(ip)) score += 3;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) score -= 3;
      out.push({ ip, score });
    }
  }
  const seen = new Set();
  return out.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip))
    .map(x => x.ip).filter(ip => !seen.has(ip) && seen.add(ip));
}

const ROOT = __dirname;
const DEFAULT_PORT = 8787;
const DEFAULT_HTTPS_PORT = 8443;
const DATA_FILE = path.join(ROOT, 'data', 'workbench-state.json');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function clientIP(req) {
  let ip = String((req.socket && req.socket.remoteAddress) || '');
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip;
}
function readState() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const s = JSON.parse(raw);
    return (s && typeof s === 'object' && !Array.isArray(s)) ? s : { empty: true };
  } catch (e) { return { empty: true }; }
}
function writeState(obj) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
    return true;
  } catch (e) { return false; }
}
function json(res, code, obj, extra = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store'
  }, extra));
  res.end(body);
}
function serveStatic(req, res, urlPath, rootDir) {
  const base = rootDir || ROOT;
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  rel = rel.replace(/\\/g, '/');
  const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(base, safe);
  if (!file.startsWith(base)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) file = path.join(base, 'index.html');
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404'); return; }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(buf);
    });
  });
}

/* 共享请求处理器：HTTP 与 HTTPS 复用同一套 API / 静态资源。
   ctx = { portRef, httpsPortRef, secure } */
function makeHandler(ctx) {
  return (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const p = u.pathname;
    if (req.method === 'OPTIONS') { json(res, 204, {}); return; }

    // 证书下载：供手机安装本地 CA（Android 凭据安装 / iOS 描述文件信任）
    if (p === '/ca.crt' || p === '/api/cert') {
      try {
        const buf = fs.readFileSync(CA_CRT);
        res.writeHead(200, {
          'Content-Type': 'application/x-x509-ca-cert',
          'Content-Disposition': 'attachment; filename="workbench-ca.crt"',
          'Cache-Control': 'no-store'
        });
        res.end(buf);
      } catch (e) { res.writeHead(404); res.end('cert unavailable'); }
      return;
    }
    // iOS 用描述文件安装根证书（比直接打开 .crt 可靠）；未签名 profile 可安装，但需在设置里二次信任
    if (p === '/ca.mobileconfig' || p === '/apple.mobileconfig') {
      try {
        const pem = fs.readFileSync(CA_CRT, 'utf8');
        const b64 = pem.replace(/-----BEGIN CERTIFICATE-----/, '').replace(/-----END CERTIFICATE-----/, '').replace(/\s+/g, '');
        const uuidA = crypto.randomUUID(), uuidB = crypto.randomUUID();
        const profile = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array><dict>
<key>PayloadContent</key><data>${b64}</data>
<key>PayloadType</key><string>com.apple.security.root</string>
<key>PayloadIdentifier</key><string>workbench.ca.root</string>
<key>PayloadUUID</key><string>${uuidA}</string>
<key>PayloadVersion</key><integer>1</integer>
</dict></array>
<key>PayloadType</key><string>Configuration</string>
<key>PayloadIdentifier</key><string>workbench.offline.profile</string>
<key>PayloadUUID</key><string>${uuidB}</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadDisplayName</key><string>工作台离线证书</string>
<key>PayloadDescription</key><string>信任工作台局域网证书，用于手机离线运行</string>
</dict></plist>`;
        res.writeHead(200, {
          'Content-Type': 'application/x-apple-aspen-config',
          'Content-Disposition': 'attachment; filename="workbench-ca.mobileconfig"',
          'Cache-Control': 'no-store'
        });
        res.end(profile);
      } catch (e) { res.writeHead(404); res.end('profile unavailable'); }
      return;
    }

    if (p === '/api/ping') {
      json(res, 200, {
        ok: true, port: ctx.portRef.port, ips: lanIPs(), clientIp: clientIP(req),
        httpsPort: ctx.httpsPortRef.port || null,
        httpsAvailable: !!ctx.httpsPortRef.port,
        secure: !!ctx.secure, time: Date.now()
      }); return;
    }
    if (p === '/api/whoami') {
      json(res, 200, {
        ok: true, clientIp: clientIP(req), port: ctx.portRef.port, ips: lanIPs(),
        httpsPort: ctx.httpsPortRef.port || null, httpsAvailable: !!ctx.httpsPortRef.port,
        secure: !!ctx.secure, userAgent: req.headers['user-agent'] || '', time: Date.now()
      }); return;
    }
    if (p === '/api/info') {
      json(res, 200, {
        ok: true, port: ctx.portRef.port, ips: lanIPs(), httpsPort: ctx.httpsPortRef.port || null,
        httpsAvailable: !!ctx.httpsPortRef.port, dataFile: DATA_FILE,
        stateExists: !readState().empty, time: Date.now()
      }); return;
    }
    if (p === '/api/cloud-status') {
      json(res, 200, { ok: true, cloud: cloudSync.getStatus(), time: Date.now() }); return;
    }
    if (p === '/api/p2p-status') {
      json(res, 200, { ok: true, p2p: p2pSync.getStatus(), time: Date.now() }); return;
    }
    // 设备发现 / 握手：互相记住设备特征与网络地址，mesh 扩散
    if (p === '/api/hello') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 200000) req.destroy(); });
      req.on('end', () => {
        let info = {};
        try { info = JSON.parse(body || '{}'); } catch (e) {}
        const result = peerRegistry.hello(info, clientIP(req));
        json(res, 200, result);
      });
      return;
    }
    if (p === '/api/peers') {
      json(res, 200, peerRegistry.listPeers()); return;
    }
    if (p === '/api/device/name' && req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 1000) req.destroy(); });
      req.on('end', () => {
        let obj = {}; try { obj = JSON.parse(body || '{}'); } catch (e) {}
        const self = peerRegistry.setSelfName(obj.name);
        json(res, 200, { ok: true, device: self });
      });
      return;
    }
    if (p === '/api/state' && req.method === 'GET') {
      json(res, 200, readState()); return;
    }
    if (p === '/api/state' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => {
        body += chunk;
        if (body.length > 20 * 1024 * 1024) req.destroy();
      });
      req.on('end', () => {
        let obj;
        try { obj = JSON.parse(body); } catch (e) { json(res, 400, { ok: false, error: 'invalid json' }); return; }
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { json(res, 400, { ok: false, error: 'bad payload' }); return; }
        const ok = writeState(obj);
        if (ok) cloudSync.schedulePush(); // 本地有改动 → 去抖推送到云端
        json(res, ok ? 200 : 500, { ok, time: Date.now() });
      });
      return;
    }
    if (p === '/api/qr.png') {
      const text = u.searchParams.get('url') || '';
      let QR;
      try { QR = require('qrcode'); } catch (e) { QR = null; }
      if (!QR || !text) { res.writeHead(400); res.end('qr unavailable'); return; }
      QR.toBuffer(text, { width: 320, margin: 1, color: { dark: '#1e293b', light: '#ffffff' } })
        .then(buf => { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }); res.end(buf); })
        .catch(() => { res.writeHead(500); res.end('qr error'); });
      return;
    }
    // 手机版入口：手机连同一 WiFi 打开 http://电脑IP:8787/m 即得响应式界面，
    // 同源直连 /api/state 自动同步，不依赖云端、不受 HTTPS 混合内容限制。
    if (p === '/m' || p.startsWith('/m/')) {
      const sub = p.replace(/^\/m\/?/, '');
      const mobileRoot = path.join(ROOT, 'edgeone-pages');
      serveStatic(req, res, sub ? '/' + sub : '/index.html', mobileRoot);
      return;
    }
    serveStatic(req, res, p);
  };
}

function listenWithRetry(server, port, onPort, cb, onFail) {
  let p = port, tries = 0;
  const attempt = () => {
    const onError = err => {
      if (err && err.code === 'EADDRINUSE' && tries < 20) {
        tries++; p = port + tries;
        try { server.close(); } catch (e) {}
        attempt();
      } else if (onFail) onFail(err);
      else if (cb) cb(null, null);
    };
    server.once('error', onError);
    try {
      server.listen(p, '0.0.0.0', () => {
        server.removeListener('error', onError);
        onPort(p);
        if (cb) cb(p, lanIPs());
      });
    } catch (e) { onError(e); }
  };
  attempt();
}

/* HTTP 服务：桌面壳与局域网引导，端口默认 8787 */
function createServer(options = {}) {
  const port = Number(options.port || process.env.WB_PORT || DEFAULT_PORT);
  const ctx = options.ctx || { portRef: {}, httpsPortRef: {}, secure: false };
  const portRef = ctx.portRef;
  const server = http.createServer(makeHandler(ctx));
  const api = {
    server, port, ctx,
    get boundPort() { return portRef.port || port; },
    start(cb, onFail) {
      listenWithRetry(server, port, p => { portRef.port = p; }, cb, onFail);
    },
    stop() { try { server.close(); } catch (e) {} },
    readState, writeState, lanIPs
  };
  return api;
}

/* HTTPS 服务：PWA / Service Worker 必需，端口默认 8443 */
function createHttpsServer(options = {}) {
  const port = Number(options.port || process.env.WB_HTTPS_PORT || DEFAULT_HTTPS_PORT);
  const ctx = options.ctx || { portRef: {}, httpsPortRef: {}, secure: true };
  const httpsPortRef = ctx.httpsPortRef;
  let server = null;
  const api = {
    server: null, port, ctx,
    get boundPort() { return httpsPortRef.port || port; },
    start(cb, onFail) {
      let cert;
      try {
        const r = ensureCerts();
        if (!r.ok) throw new Error('cert generation failed');
        cert = { key: fs.readFileSync(SRV_KEY), cert: fs.readFileSync(SRV_CRT) };
      } catch (e) {
        if (onFail) onFail(e); else console.warn('HTTPS 未启用：', e.message);
        if (cb) cb(null, null);
        return;
      }
      server = https.createServer(cert, makeHandler(ctx));
      api.server = server;
      listenWithRetry(server, port, p => { httpsPortRef.port = p; }, cb, onFail);
    },
    stop() { try { if (server) server.close(); } catch (e) {} },
    readState, writeState, lanIPs
  };
  return api;
}

const sharedCtx = { portRef: {}, httpsPortRef: {}, secure: false };

/* 云同步自启动（无论被桌面壳还是直接 node 调用都生效）：
   本地文件为主存储；启动即从云端拉一次，之后定时轮询。写入由 POST /api/state 触发推送。 */
const cloudReady = cloudSync.init({ readState, writeState });
if (cloudReady) {
  cloudSync.pullOnce().then(() => cloudSync.startPolling()).catch(() => cloudSync.startPolling());
}
// 局域网 P2P：自动发现设备、互记特征、按时间戳直连同步（云端为跨网段兜底）
p2pSync.init({ readState, writeState, getPort: () => sharedCtx.portRef.port || DEFAULT_PORT });
p2pSync.start();

module.exports = {
  createServer, createHttpsServer, sharedCtx, lanIPs, readState, writeState,
  cloudSync, p2pSync, peerRegistry, DEFAULT_PORT, DEFAULT_HTTPS_PORT, DATA_FILE
};

if (require.main === module) {
  const ctx = { portRef: {}, httpsPortRef: {}, secure: false };
  const httpSrv = createServer({ ctx });
  const httpsSrv = createHttpsServer({ ctx });
  httpSrv.start((port, ips) => {
    console.log('工作台同步服务已启动');
    console.log('本机: http://127.0.0.1:' + port);
    console.log('局域网: ' + ips.map(ip => 'http://' + ip + ':' + port).join('  |  '));
    console.log('数据文件: ' + DATA_FILE);
  }, e => console.error('HTTP 启动失败', e));
  httpsSrv.start((port, ips) => {
    if (!port) { console.warn('HTTPS 服务未启动，手机端无法离线运行'); return; }
    console.log('HTTPS(离线 PWA): ' + ips.map(ip => 'https://' + ip + ':' + port).join('  |  '));
    console.log('手机安装引导: 打开上方 https 地址（首次需信任证书）');
  }, e => console.warn('HTTPS 启动失败：', e.message));
}
