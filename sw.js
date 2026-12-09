/* 工作台 PWA 离线缓存：静态资源缓存优先、导航离线回退首页；API 一律走网络 */
const CACHE = 'wb-workbench-v7';
const ASSETS = [
  './', './index.html', './styles.css', './app.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './vendor/cloud-sdk.global.js', './peer-client.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
// 收到页面要求立即接管（新版本激活后无需手动刷新）
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 同步接口 / 云数据库 REST / 证书都不缓存，必须实时走网络，否则云端数据被旧缓存污染
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.cloud/') || url.pathname === '/ca.crt') return;

  // 页面导航：网络优先（2.5 秒超时），失败/超时回退已缓存首页（保证离线秒开）
  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match('./index.html').then(cached => {
        const net = fetch(req).then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        });
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500));
        return Promise.race([net, timeout]).catch(() => cached || caches.match('./index.html'));
      })
    );
    return;
  }

  // 静态资源：缓存优先，命中即返回；否则联网取并回填
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
