'use strict';
/* ============ 基础工具 ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const dateStr = d => { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const parseDate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const fmtDate = s => { if (!s) return '未设日期'; const d = parseDate(s); return `${d.getMonth() + 1}月${d.getDate()}日 ${weekNames[d.getDay()]}`; };
const empty = (icon, text) => `<div class="empty"><svg><use href="#${icon}"/></svg>${text}</div>`;
const STORE_KEY = 'my-workbench-v1';

/* 工作日在线时长：以每天 07:00 为分界，面板开着就累计，次日 07:00 重新开始 */
const ACTIVE_KEY = 'wb-active-time-v1';
const WORKDAY_START_HOUR = 7;
let activeState = {};
try { activeState = JSON.parse(localStorage.getItem(ACTIVE_KEY) || '{}') || {}; } catch (e) { activeState = {}; }
let _activeLast = Date.now(), _activeSaved = Date.now();
function workdayKey(d = new Date()) {
  const x = new Date(d.getTime());
  if (x.getHours() < WORKDAY_START_HOUR) x.setDate(x.getDate() - 1); // 7 点前算作前一天的工作日
  return dateStr(x);
}
function saveActiveState() { try { localStorage.setItem(ACTIVE_KEY, JSON.stringify(activeState)); } catch (e) {} }
function activeTick() {
  const now = Date.now();
  const diff = (now - _activeLast) / 1000;
  _activeLast = now;
  if (diff <= 0 || diff > 120) return; // 间隔过大：面板被关闭/冻结过，这段时间不计入
  const key = workdayKey();
  activeState[key] = (activeState[key] || 0) + diff;
  if (now - _activeSaved > 10000) { saveActiveState(); _activeSaved = now; }
}
function activeMinutes(key = workdayKey()) { return Math.round((activeState[key] || 0) / 60); }
// 显示用：保留一位小数，避免刚打开时长时间显示 0.0h
function activeMinutesPrecise(key = workdayKey()) { return Math.round((activeState[key] || 0) / 6) / 10; }

const TYPE_META = {
  file:   { label: '文件', icon: 'i-folder', color: '#d97706', bg: '#fffbeb' },
  link:   { label: '网页', icon: 'i-link', color: '#0284c7', bg: '#f0f9ff' },
  app:    { label: '应用', icon: 'i-app', color: '#7c3aed', bg: '#f5f3ff' },
  ai:     { label: 'AI 平台', icon: 'i-bot', color: '#db2777', bg: '#fdf2f8' },
  cloud:  { label: '云文档', icon: 'i-cloud', color: '#0e7490', bg: '#ecfeff' },
  folder: { label: '目录', icon: 'i-folder', color: '#4f46e5', bg: '#eef2ff' }
};
const PRIO = { high: { t: '高', c: '#ef4444' }, medium: { t: '中', c: '#f59e0b' }, low: { t: '低', c: '#10b981' } };
const PLAN_TYPE_META = {
  work:  { label: '工作', c: '#4f46e5' },
  life:  { label: '生活', c: '#10b981' },
  study: { label: '学习', c: '#0ea5e9' },
  other: { label: '其他', c: '#8b5cf6' }
};
const planTypeLabel = t => (PLAN_TYPE_META[t] || PLAN_TYPE_META.work).label;
const CD_COLORS = ['#4f46e5', '#0ea5e9', '#f59e0b', '#ec4899', '#10b981', '#8b5cf6'];

const AI_SEED = [
  ['DeepSeek', 'https://chat.deepseek.com', '深度求索对话助手'],
  ['豆包', 'https://www.doubao.com', '字节跳动 AI 助手'],
  ['Kimi', 'https://kimi.moonshot.cn', '长文本对话助手'],
  ['ChatGPT', 'https://chatgpt.com', 'OpenAI 官方入口'],
  ['Claude', 'https://claude.ai', 'Anthropic 官方入口'],
  ['Gemini', 'https://gemini.google.com', 'Google AI 助手'],
  ['通义千问', 'https://tongyi.aliyun.com', '阿里大模型入口'],
  ['文心一言', 'https://yiyan.baidu.com', '百度大模型入口']
];

function defaultState() {
  const work = 25;
  return {
    version: 2,
    settings: { name: '', work, short: 5, long: 15, interval: 4, sound: true, theme: 'light' },
    resources: AI_SEED.map((r, i) => ({ id: uid() + i, type: 'ai', name: r[0], url: r[1], desc: r[2], tags: ['AI'], pinned: i < 3, parentId: '', createdAt: Date.now() - i * 1000 })),
    goals: [], plans: [], countdowns: [], activity: [],
    focus: { sessions: [], runtime: { mode: 'work', remaining: work * 60, total: work * 60, count: 0, taskId: null, running: false } }
  };
}

function normalizeSubtask(s) {
  return {
    id: s.id || uid(), title: s.title || '', desc: s.desc || '',
    date: s.date || '', start: s.start || '', endDate: s.endDate || s.date || '', end: s.end || '',
    status: ['todo', 'doing', 'paused', 'done'].includes(s.status) ? s.status : 'todo',
    completedAt: s.status === 'done' ? (s.completedAt || Date.now()) : null,
    createdAt: s.createdAt || Date.now()
  };
}
function normalizePlan(p) {
  const { done, doneAt, ...rest } = p;
  return {
    ...rest,
    subtasks: Array.isArray(p.subtasks) ? p.subtasks.map(normalizeSubtask) : [],
    status: p.status || (done ? 'done' : 'todo'),
    estimate: Number(p.estimate) || 0,
    start: p.start || '',
    end: p.end || '',
    endDate: p.endDate || p.date || '',
    category: PLAN_TYPE_META[p.category] ? p.category : 'work',
    completedAt: p.completedAt || (done ? (doneAt || Date.now()) : null)
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    const d = JSON.parse(raw);
    const base = defaultState();
    return {
      ...base, ...d,
      settings: { ...base.settings, ...(d.settings || {}) },
      focus: { ...base.focus, ...(d.focus || {}), runtime: { ...base.focus.runtime, ...((d.focus || {}).runtime || {}), running: false } },
      resources: Array.isArray(d.resources) ? d.resources.map(r => ({ ...r, parentId: r.parentId || '' })) : base.resources,
      goals: Array.isArray(d.goals) ? d.goals : [],
      plans: Array.isArray(d.plans) ? d.plans.map(normalizePlan) : [],
      countdowns: Array.isArray(d.countdowns) ? d.countdowns : [],
      activity: Array.isArray(d.activity) ? d.activity.slice(0, 30) : []
    };
  } catch (e) { return defaultState(); }
}
let state = loadState();

/* ===== 云端同步（公网 PWA 专用）=====
   手机版与桌面端不直连局域网 IP，而是共用云端 workbench_state 表，DHCP 变化无关。
   LWW 统一按 state.updatedAt（业务时间戳），与桌面 cloud-sync.js 一致。 */
var CLOUD = {
  enabled: false, client: null, slot: 'main', lastCloudT: 0, pulling: false,
  init: function () {
    try {
      if (!window.WorkBuddyCloud || !window.WorkBuddyCloud.createWorkBuddyCloud) return false;
      CLOUD.client = window.WorkBuddyCloud.createWorkBuddyCloud({
        endpoint: 'https://my-workbench-pwa-67135.app.workbuddy.host',
        publishableKey: 'wbpk_QsDa2BbfTYEkuWSsaYatbg_eFDXD4uiBTuxZ3zsdMWIwZuFvAIylEtL'
      });
      CLOUD.enabled = true;
      return true;
    } catch (e) { CLOUD.enabled = false; return false; }
  },
  pull: async function () {
    if (!CLOUD.enabled || !CLOUD.client || CLOUD.pulling) return false;
    CLOUD.pulling = true;
    try {
      var res = await CLOUD.client.database.from('workbench_state')
        .select('state,updated_by').eq('slot', CLOUD.slot).maybeSingle();
      if (res.error) throw res.error;
      var d = res.data;
      if (!d || !d.state) {
        SYNC.available = true; SYNC.connected = true;
        CLOUD.pulling = false;
        return false;
      }
      var remote = d.state, remoteT = Number(remote.updatedAt) || 0;
      // 电脑在 state 里广播了局域网入口；无条件缓存（即使版本号未变），供设置页显示真实 IP / 一键直连
      try { cacheRemoteLan(remote); } catch (e) {}
      var localT = Number(state.updatedAt) || 0;
      if (remoteT > localT) {
        if (SYNC.pendingPush) backupConflict(state, remoteT);
        state = loadStateFrom(remote);
        lastActivitySnap = activitySnap();
        try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
        setPendingPush(false);
        SYNC.available = true; SYNC.connected = true; SYNC.lastSync = Date.now();
        renderAll(); updateSyncBadge();
        CLOUD.pulling = false;
        return true;
      }
      SYNC.available = true; SYNC.connected = true; SYNC.lastSync = Date.now();
      CLOUD.pulling = false;
      return false;
    } catch (e) {
      SYNC.available = false; SYNC.connected = false;
      CLOUD.pulling = false;
      return false;
    }
  },
  push: async function () {
    if (!CLOUD.enabled || !CLOUD.client) return false;
    try {
      var payload = {
        slot: CLOUD.slot,
        state: JSON.parse(JSON.stringify(state)),
        updated_by: 'mobile',
        updated_at: new Date().toISOString()
      };
      var res = await CLOUD.client.database.from('workbench_state').upsert(payload, { onConflict: 'slot' });
      if (res.error) throw res.error;
      setPendingPush(false);
      SYNC.available = true; SYNC.connected = true; SYNC.lastSync = Date.now();
      updateSyncBadge();
      return true;
    } catch (e) {
      SYNC.available = false; SYNC.connected = false;
      return false;
    }
  }
};
try { CLOUD.init(); } catch (e) {}

/* 密码库只在桌面端可用；凭证不进入 state，不参与任何同步 */
const vaultState = { exists: false, unlocked: false, items: [], reveal: {}, search: '' };

/* ============ 跨端同步层 ============
   数据中心 = 桌面壳内置服务上的 data/workbench-state.json。
   手机/电脑都通过同源 /api/state 读写；last-write-wins（按 updatedAt）。
   以 file:// 直接打开且无桌面壳时，降级为纯本地 localStorage。 */
const SYNC = {
  available: false, desktop: !!(window.WorkbenchAPI && window.WorkbenchAPI.isDesktop),
  deviceId: '', connected: false, lastSync: 0, lastTry: 0, timer: null, retryTimer: null, pushing: false,
  pendingPush: false, customOrigin: '',
  lanUrls: [], serverIPs: [], peerIP: '', installPrompt: null, shareUrlOverride: '',
  secure: location.protocol === 'https:', httpsPort: 0, httpsAvailable: false,
  origin: (location.protocol === 'http:' || location.protocol === 'https:') ? location.origin : 'http://127.0.0.1:8787'
};
try {
  SYNC.deviceId = localStorage.getItem('wb-device-id') || (() => { const id = uid(); localStorage.setItem('wb-device-id', id); return id; })();
  SYNC.customOrigin = localStorage.getItem('wb-sync-origin') || '';
  if (SYNC.customOrigin) SYNC.origin = SYNC.customOrigin;
  SYNC.pendingPush = localStorage.getItem('wb-pending-push') === '1';
  SYNC.lanUrls = JSON.parse(localStorage.getItem('wb-lan-urls') || '[]');
  SYNC.peerIP = localStorage.getItem('wb-peer-ip') || '';
  SYNC.shareUrlOverride = localStorage.getItem('wb-share-url') || '';
} catch (e) { SYNC.deviceId = uid(); }
function setPendingPush(v) {
  SYNC.pendingPush = !!v;
  try { localStorage.setItem('wb-pending-push', v ? '1' : '0'); } catch (e) {}
}
/* ---- 局域网地址：电脑 IP 自动探测 / 手机 IP 由同步服务回显 ---- */
function hostOf(url) { try { return new URL(String(url)).hostname; } catch (e) { return ''; } }
function portOf(url, fallback = 8787) { try { return new URL(String(url)).port || fallback; } catch (e) { return fallback; } }
function sameSubnet(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const x = String(a).split('.'), y = String(b).split('.');
  if (x.length !== 4 || y.length !== 4) return false;
  return x.slice(0, 3).join('.') === y.slice(0, 3).join('.');
}
/* IP 质量评分：真实网卡（WLAN/以太网、192.168/10 段）优先，虚拟网卡（172 段/VMware 等）降权。
   主地址必须按此排序取第一项，不能按字母序，否则 172.x 会排在 192.168.x 前面。 */
function ipScore(ip) {
  if (!ip) return -99;
  let s = 0;
  if (/^192\.168\./.test(ip) || /^10\./.test(ip)) s += 6;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) s -= 4; // 172.26.x 多为虚拟网卡
  if (/^169\.254\./.test(ip)) s -= 20;
  return s;
}
function cacheLanUrls(urls, ips) {
  let list = [...new Set((Array.isArray(urls) ? urls : []).filter(Boolean))];
  const orderIps = Array.isArray(ips) && ips.length ? ips : SYNC.serverIPs.slice();
  const rank = u => {
    const host = hostOf(u);
    const idx = orderIps.indexOf(host);
    const sub = sameSubnet(host, SYNC.peerIP) ? 1 : 0;
    // HTTPS 优先（PWA 离线必需）；其次同网段；再按服务端排序与 IP 质量
    return [ /^https:/.test(u) ? 0 : 1, -sub, idx === -1 ? 9999 : idx, -ipScore(host), host ];
  };
  list.sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    for (let i = 0; i < 4; i++) { if (ra[i] !== rb[i]) return ra[i] - rb[i]; }
    return String(ra[4]).localeCompare(String(rb[4]));
  });
  SYNC.lanUrls = list;
  try { localStorage.setItem('wb-lan-urls', JSON.stringify(list)); } catch (e) {}
  return list;
}
function cacheSyncNet(data) {
  if (!data || typeof data !== 'object') return;
  if (data.clientIp) {
    SYNC.peerIP = String(data.clientIp);
    try { localStorage.setItem('wb-peer-ip', SYNC.peerIP); } catch (e) {}
  }
  if (typeof data.httpsPort === 'number' && data.httpsPort) SYNC.httpsPort = data.httpsPort;
  if (typeof data.httpsAvailable === 'boolean') SYNC.httpsAvailable = data.httpsAvailable;
  else if (data.httpsPort) SYNC.httpsAvailable = true;
  if (typeof data.secure === 'boolean') SYNC.secure = data.secure || location.protocol === 'https:';
  if (Array.isArray(data.ips) && data.ips.length) {
    SYNC.serverIPs = data.ips.slice();
    const port = data.port || portOf(SYNC.origin);
    // 同时缓存 http 与 https 两种地址，HTTPS 优先排序更靠前（PWA 离线必需）
    const httpUrls = data.ips.map(ip => 'http://' + ip + ':' + port);
    const httpsUrls = data.httpsPort ? data.ips.map(ip => 'https://' + ip + ':' + data.httpsPort) : [];
    cacheLanUrls([...httpsUrls, ...httpUrls], data.ips);
  }
}
/* 判断当前是否为「局域网 HTTP 访问且 HTTPS 可用但尚未在安全上下文」——需要引导装证书 */
function needsCertGuide() {
  return !SYNC.secure && SYNC.httpsAvailable && SYNC.httpsPort &&
    (location.protocol === 'http:') && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
}
function secureOrigin() {
  if (!SYNC.httpsPort || !SYNC.serverIPs.length) return '';
  const host = location.protocol === 'https:' ? location.hostname : (SYNC.serverIPs[0] || location.hostname);
  return 'https://' + host + ':' + SYNC.httpsPort;
}

/* ---- PWA 离线状态诊断 ----
   SW 能否注册完全取决于 window.isSecureContext（https 或 localhost，且证书被信任）。
   用户「忽略证书警告继续访问」时 isSecureContext 仍为 false，SW 静默注册失败。
   安卓无法信任自签 CA，故局域网 HTTPS 上离线不可用；统一引导到在线版（真实 HTTPS）。 */
const ONLINE_PWA_URL = 'https://my-workbench-pwa-67135.app.workbuddy.host/?sharecode=OQDSVNG2LC';
const PWA = {
  secure: (typeof window.isSecureContext === 'boolean') ? window.isSecureContext : /^https:$/.test(location.protocol),
  supported: 'serviceWorker' in navigator,
  registered: false, controlled: false, caches: 0, error: '', checked: false,
  get ready() { return this.secure && this.supported && this.registered && this.controlled && this.caches > 0; }
};
async function refreshPwaStatus() {
  PWA.secure = (typeof window.isSecureContext === 'boolean') ? window.isSecureContext : /^https:$/.test(location.protocol);
  PWA.supported = 'serviceWorker' in navigator;
  if (PWA.supported && PWA.secure) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      PWA.registered = !!reg;
      PWA.controlled = !!(navigator.serviceWorker.controller || (reg && reg.active));
    } catch (e) { PWA.registered = false; PWA.controlled = false; }
    try {
      if (window.caches && caches.keys) {
        const names = (await caches.keys()).filter(n => n.indexOf('wb-workbench') === 0);
        let n = 0;
        for (const name of names) { const c = await caches.open(name); n += (await c.keys()).length; }
        PWA.caches = n;
      }
    } catch (e) { PWA.caches = 0; }
  } else { PWA.registered = false; PWA.controlled = false; PWA.caches = 0; }
  PWA.checked = true;
  updatePwaBanner();
  return PWA;
}
/* 离线状态横幅：非安全上下文时醒目提示，避免用户误以为已可用 */
function updatePwaBanner() {
  const b = $('#pwa-banner');
  if (!b) return;
  const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  if (PWA.ready || !isPhone || (location.protocol !== 'http:' && location.protocol !== 'https:')) {
    b.hidden = true; return;
  }
  b.hidden = false;
  let msg;
  if (!PWA.secure) msg = '当前自签证书在手机上无法信任，离线不可用。点此打开在线版（支持离线）→';
  else if (!PWA.registered) msg = '离线缓存正在初始化，若持续显示请点此重试。';
  else if (!PWA.caches) msg = '离线资源未就绪，点此重试。';
  else msg = '即将完成离线就绪，点此查看状态。';
  b.innerHTML = `<span class="pwa-banner-dot"></span><span>${esc(msg)}</span>`;
}
async function refreshNetworkInfo() {
  const api = window.WorkbenchAPI;
  if (api && api.getLanUrls) {
    try { const r = await api.getLanUrls(); if (r && r.urls && r.urls.length) cacheLanUrls(r.urls); } catch (e) {}
  }
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch(SYNC.origin + '/api/whoami', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(to);
    if (r.ok) cacheSyncNet(await r.json());
  } catch (e) {
    try {
      const r = await fetch(SYNC.origin + '/api/info', { cache: 'no-store' });
      if (r.ok) cacheSyncNet(await r.json());
    } catch (e2) {}
  }
  renderSyncSettings();
}

function save() {
  state.updatedAt = Date.now();
  state.updatedBy = SYNC.deviceId;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('本地存储不可用，数据仅保留在当前页面', 'err'); }
  if (!SYNC.available || !SYNC.connected) { setPendingPush(true); updateSyncBadge(); }
  pushRemoteSoon();
}
/* ---- 最近操作：按状态差异自动记录 ---- */
let lastActivitySnap = null;
function activitySnap() {
  const pick = (arr, fn) => Object.fromEntries((arr || []).map(x => [x.id, fn(x)]));
  return {
    plans: pick(state.plans, p => ({ t: p.title, s: p.status })),
    resources: pick(state.resources, r => ({ t: r.name })),
    goals: pick(state.goals, g => ({ t: g.title, c: g.current })),
    countdowns: pick(state.countdowns, c => ({ t: c.title })),
    sessions: (state.focus.sessions || []).length
  };
}
function pushActivity(kind, text) {
  if (!Array.isArray(state.activity)) state.activity = [];
  state.activity.unshift({ id: uid(), at: Date.now(), kind, text });
  if (state.activity.length > 30) state.activity.length = 30;
}
function diffActivity(prev, cur) {
  const found = [];
  const walk = (group, label, key) => {
    const a = prev[group] || {}, b = cur[group] || {};
    Object.keys(b).forEach(id => {
      if (!a[id]) found.push(['add', `新增${label}「${b[id].t}」`]);
      else if (key && JSON.stringify(a[id][key]) !== JSON.stringify(b[id][key])) {
        if (key === 's') {
          const word = { done: '完成', paused: '暂停', todo: '恢复' }[b[id].s] || '更新';
          found.push([b[id].s, `${word}${label}「${b[id].t}」`]);
        } else found.push(['update', `更新${label}「${b[id].t}」`]);
      }
    });
    Object.keys(a).forEach(id => { if (!b[id]) found.push(['del', `删除${label}「${a[id].t}」`]); });
  };
  walk('plans', '任务', 's');
  walk('resources', '资源');
  walk('goals', '目标', 'c');
  walk('countdowns', '倒计时');
  if ((cur.sessions || 0) > (prev.sessions || 0)) found.push(['focus', '完成一轮专注']);
  found.slice(-3).reverse().forEach(([kind, text]) => pushActivity(kind, text));
}
function commit() {
  const snap = activitySnap();
  if (lastActivitySnap) diffActivity(lastActivitySnap, snap);
  lastActivitySnap = snap;
  save(); renderAll();
}
lastActivitySnap = activitySnap();

function startRetryLoop() {
  if (SYNC.retryTimer) return;
  SYNC.retryTimer = setInterval(() => {
    if (document.hidden || SYNC.available) return;
    probeSync({ force: true });
  }, 8000);
}
function stopRetryLoop() {
  if (SYNC.retryTimer) { clearInterval(SYNC.retryTimer); SYNC.retryTimer = null; }
}
function backupConflict(local, remoteT) {
  try { localStorage.setItem('wb-offline-backup', JSON.stringify({ at: Date.now(), remoteT, state: local })); } catch (e) {}
  SYNC.conflictBackup = true;
}
/* 同步通道决策（无云服也能局域网自动同步的关键）：
   - 手机以 http://电脑IP:8787 打开（局域网 HTTP 页面）：同源直连 /api/state，完全不依赖云
   - 公网 HTTPS PWA：浏览器禁止 HTTPS 页面访问局域网 HTTP，只能走云；云失败时尽力再试自定义地址
   - 判断依据：协议为 http + 主机为私有网段（非 loopback），或用户手动指定了同步地址 */
function isLanHttpPage() {
  if (location.protocol !== 'http:') return false;
  const h = location.hostname;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return false;
  return /^192\.168\./.test(h) || /^10\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}
function cloudFirst() { return CLOUD.enabled && !isLanHttpPage(); }
/* 从云端 state 读取电脑广播的局域网入口（settings.lanEndpoint / lanIps），
   缓存成本地局域网地址列表，供设置页显示真实电脑 IP 与"一键局域网直连"。 */
function cacheRemoteLan(remote) {
  if (!remote || !remote.settings) return false;
  const ep = remote.settings.lanEndpoint || '';
  const ips = Array.isArray(remote.settings.lanIps) ? remote.settings.lanIps : [];
  const urls = [];
  if (/^https?:\/\//.test(ep)) urls.push(ep);
  ips.forEach(ip => { if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) urls.push('http://' + ip + ':8787'); });
  if (!urls.length) return false;
  const before = (SYNC.lanUrls || []).join('|');
  cacheLanUrls(urls, ips);
  return before !== (SYNC.lanUrls || []).join('|');
}
/* 电脑的局域网直连入口（可能是云端广播来的，也可能是本地探测的） */
function lanEntryUrl() {
  const list = (SYNC.lanUrls || []).filter(u => /^http:/.test(u));
  const u = list.find(x => /\/m\/?$/.test(x)) || list[0] ||
    (SYNC.serverIPs.length ? 'http://' + SYNC.serverIPs[0] + ':' + portOf(SYNC.origin) + '/m' : '');
  return u ? u.replace(/\/+$/, '') : '';
}

async function probeSync(opts = {}) {
  // 局域网 HTTP 页面：同源直连优先，云服停/断网都不影响
  if (isLanHttpPage()) return await probeLan(opts);
  // 公网静态版：走云端；云失败且设了自定义局域网地址时，尽力再试局域网
  if (CLOUD.enabled) {
    const ok = await CLOUD.pull();
    if (SYNC.pendingPush) await CLOUD.push();
    if (!SYNC.timer) startSyncLoop();
    updateSyncBadge();
    if (ok || SYNC.connected) return true;
    if (SYNC.customOrigin) return await probeLan(opts);
    return false;
  }
  return await probeLan(opts);
}
async function probeLan(opts = {}) {
  if (!SYNC.desktop && !SYNC.customOrigin && (location.protocol === 'file:' || location.protocol === '')) {
    SYNC.available = false; startRetryLoop(); updateSyncBadge(); return false;
  }
  const now = Date.now();
  if (!opts.force && now - SYNC.lastTry < 3000) return SYNC.available;
  SYNC.lastTry = now;
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch(SYNC.origin + '/api/ping', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(to);
    if (!r.ok) throw new Error('ping');
    try { cacheSyncNet(await r.json()); } catch (e) {}
    const wasAvailable = SYNC.available;
    SYNC.available = true; SYNC.connected = true; SYNC.lastSync = Date.now();
    stopRetryLoop();
    await pullRemote();
    if (SYNC.pendingPush && !SYNC.pushing) await pushRemote();
    if (!SYNC.timer) startSyncLoop();
    if (!wasAvailable && SYNC.available) toast('已连接同步服务，数据自动同步中', 'ok');
    updateSyncBadge();
    return true;
  } catch (e) {
    SYNC.available = false; SYNC.connected = false;
    startRetryLoop(); updateSyncBadge();
    return false;
  }
}
function setSyncOrigin(raw) {
  let origin;
  try { origin = new URL(String(raw || '').trim()).origin; } catch (e) { origin = ''; }
  if (!/^http:\/\/|^https:\/\//.test(origin)) { toast('地址格式不正确，示例：http://192.168.1.10:8787', 'err'); return false; }
  SYNC.customOrigin = origin; SYNC.origin = origin;
  try { localStorage.setItem('wb-sync-origin', origin); } catch (e) {}
  SYNC.available = false; SYNC.connected = false; SYNC.lastTry = 0;
  if (SYNC.timer) { clearInterval(SYNC.timer); SYNC.timer = null; }
  probeSync({ force: true }).then(ok => {
    refreshNetworkInfo();
    renderSyncSettings();
    toast(ok ? '同步地址已更新并连接' : '地址已保存；联网后将自动重试', ok ? 'ok' : 'err');
  });
  return true;
}
async function pullRemote() {
  if (cloudFirst()) { await CLOUD.pull(); return; }
  if (!SYNC.available || SYNC.pushing) return;
  try {
    const r = await fetch(SYNC.origin + '/api/state', { cache: 'no-store' });
    const remote = await r.json();
    if (!remote || remote.empty || remote.updatedBy === undefined) return;
    const remoteT = Number(remote.updatedAt) || 0;
    const localT = Number(state.updatedAt) || 0;
    if (remoteT > localT) {
      if (SYNC.pendingPush) {
        backupConflict(state, remoteT);
        toast('电脑端有更新，已采用最新数据；本地离线改动已备份', 'err');
      }
      const running = state.focus && state.focus.runtime && state.focus.runtime.running;
      state = loadStateFrom(remote);
      lastActivitySnap = activitySnap();
      if (running && state.focus) state.focus.runtime.running = true;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
      setPendingPush(false);
      SYNC.lastSync = Date.now(); SYNC.connected = true;
      renderAll();
      updateSyncBadge();
    } else if (SYNC.pendingPush || (remoteT < localT && localT > 0)) {
      pushRemote();
    } else {
      SYNC.connected = true; SYNC.lastSync = Date.now();
    }
  } catch (e) {
    SYNC.connected = false; SYNC.available = false;
    startRetryLoop(); updateSyncBadge();
  }
}
let pushTimer = null;
function pushRemoteSoon() {
  if (cloudFirst()) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { CLOUD.push(); }, 280);
    return;
  }
  if (!SYNC.available) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushRemote, 280);
}
async function pushRemote() {
  if (cloudFirst()) { await CLOUD.push(); return; }
  if (!SYNC.available || SYNC.pushing) return;
  SYNC.pushing = true;
  try {
    const r = await fetch(SYNC.origin + '/api/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state), cache: 'no-store'
    });
    if (!r.ok) throw new Error('push failed');
    setPendingPush(false);
    SYNC.connected = true; SYNC.lastSync = Date.now(); updateSyncBadge();
  } catch (e) {
    SYNC.connected = false; SYNC.available = false;
    startRetryLoop(); updateSyncBadge();
  }
  finally { SYNC.pushing = false; }
}
function startSyncLoop() {
  if (SYNC.timer) clearInterval(SYNC.timer);
  SYNC.timer = setInterval(() => { pullRemote(); }, 3000);
}
function loadStateFrom(d) {
  const base = defaultState();
  return {
    ...base, ...d,
    settings: { ...base.settings, ...(d.settings || {}) },
    focus: { ...base.focus, ...(d.focus || {}), runtime: { ...base.focus.runtime, ...((d.focus || {}).runtime || {}), running: false } },
    resources: Array.isArray(d.resources) ? d.resources.map(r => ({ ...r, parentId: r.parentId || '' })) : base.resources,
    goals: Array.isArray(d.goals) ? d.goals : [],
    plans: Array.isArray(d.plans) ? d.plans.map(normalizePlan) : [],
    countdowns: Array.isArray(d.countdowns) ? d.countdowns : [],
    activity: Array.isArray(d.activity) ? d.activity.slice(0, 30) : []
  };
}
function updateSyncBadge() {
  const b = $('#sync-badge'); if (!b) return;
  const on = SYNC.connected && SYNC.available;
  b.className = 'sync-badge ' + (on ? 'on' : 'off');
  const pending = SYNC.pendingPush && !on;
  const label = on ? '已同步' : (pending ? '待同步' : (SYNC.desktop ? '同步离线' : '本地模式'));
  b.innerHTML = `<span class="sync-dot"></span>${label}`;
  const net = (SYNC.peerIP ? `本机 ${SYNC.peerIP} · ` : '') + '电脑 ' + (hostOf(SYNC.origin) || '自动获取中');
  b.title = on ? `手机 / 电脑数据实时同步中（${net}）` : (pending ? '有离线改动待同步，连接局域网后自动上传' : `数据保存在本机（${net}），连接局域网后自动同步`);
}

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toast-wrap').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, 2600);
}

/* ============ 弹窗 ============ */
let modalSubmit = null;
let modalSubtasks = [];
let subtaskSelectMode = false;
function openModal(title, body, onSubmit, label = '保存', cls = '') {
  const tw = $('#toast-wrap'); if (tw) tw.innerHTML = ''; // 避免残留提示遮住弹窗内容
  $('#modal').className = 'modal' + (cls ? ' ' + cls : '');
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = body;
  $('#modal-foot').innerHTML = `<button class="btn ghost" data-modal-close>取消</button><button class="btn primary" id="modal-submit">${esc(label)}</button>`;
  modalSubmit = onSubmit;
  $('#modal-backdrop').classList.add('show');
  applyModalGeometry(cls);
  setTimeout(() => { const f = $('#modal-body input'); if (f) f.focus(); }, 40);
}
let detailGoalId = null, detailReturn = false;
function closeModal() { $('#modal-backdrop').classList.remove('show'); modalSubmit = null; detailGoalId = null; }
function openInfoModal(title, body, foot = '', cls = '') {
  const tw = $('#toast-wrap'); if (tw) tw.innerHTML = '';
  $('#modal').className = 'modal' + (cls ? ' ' + cls : '');
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = body;
  $('#modal-foot').innerHTML = foot + '<button class="btn ghost" data-modal-close>关闭</button>';
  modalSubmit = null;
  $('#modal-backdrop').classList.add('show');
  applyModalGeometry(cls);
}
/* ---- 弹窗：拖动 / 八向缩放 / 最大化，几何信息本地持久化 ---- */
const MODAL_GEOM_KEY = 'wb-modal-geometry';
let modalGeom = {};
try { modalGeom = JSON.parse(localStorage.getItem(MODAL_GEOM_KEY) || '{}') || {}; } catch (e) { modalGeom = {}; }
let modalKey = 'default', modalMax = false, modalPrevRect = null, modalMove = null;
function saveModalGeom() {
  if (!modalMax && $('#modal')?.classList.contains('modal-floating')) {
    const m = $('#modal');
    modalGeom[modalKey] = { left: parseFloat(m.style.left) || 0, top: parseFloat(m.style.top) || 0, width: m.offsetWidth, height: m.offsetHeight, max: false };
  } else if (modalMax && modalPrevRect) {
    modalGeom[modalKey] = { ...modalPrevRect, max: true };
  }
  try { localStorage.setItem(MODAL_GEOM_KEY, JSON.stringify(modalGeom)); } catch (e) {}
}
function setModalZoomIcon() {
  const use = $('#modal-zoom use'); if (use) use.setAttribute('href', modalMax ? '#i-restore' : '#i-max');
  $('#modal-zoom')?.setAttribute('title', modalMax ? '还原窗口（双击标题栏）' : '最大化窗口（双击标题栏）');
}
function applyModalGeometry(cls) {
  modalKey = cls || 'default';
  const m = $('#modal'); if (!m) return;
  m.classList.remove('modal-floating');
  m.style.left = m.style.top = m.style.width = m.style.height = '';
  modalMax = false; modalPrevRect = null; modalMove = null;
  const g = modalGeom[modalKey];
  if (g && window.innerWidth >= 700) {
    modalPrevRect = { left: g.left || 0, top: g.top || 0, width: g.width || 600, height: g.height || 480 };
    m.classList.add('modal-floating');
    if (g.max) {
      modalMax = true;
      m.style.left = '10px'; m.style.top = '10px';
      m.style.width = (window.innerWidth - 20) + 'px'; m.style.height = (window.innerHeight - 20) + 'px';
    } else {
      m.style.left = modalPrevRect.left + 'px'; m.style.top = modalPrevRect.top + 'px';
      m.style.width = modalPrevRect.width + 'px'; m.style.height = modalPrevRect.height + 'px';
    }
  }
  setModalZoomIcon();
}
function floatingModalRect() {
  const m = $('#modal'); if (!m) return null;
  if (m.classList.contains('modal-floating')) return m.getBoundingClientRect();
  const r = m.getBoundingClientRect();
  m.classList.add('modal-floating');
  m.style.left = r.left + 'px'; m.style.top = r.top + 'px';
  m.style.width = r.width + 'px'; m.style.height = r.height + 'px';
  return r;
}
function toggleModalZoom() {
  const m = $('#modal'); if (!m || !$('#modal-backdrop').classList.contains('show')) return;
  if (modalMax) {
    const g = modalGeom[modalKey] || modalPrevRect || { left: 60, top: 40, width: 720, height: 520 };
    m.style.left = (g.left || 60) + 'px'; m.style.top = (g.top || 40) + 'px';
    m.style.width = (g.width || 720) + 'px'; m.style.height = (g.height || 520) + 'px';
    modalMax = false;
  } else {
    const r = floatingModalRect();
    modalPrevRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    m.style.left = '10px'; m.style.top = '10px';
    m.style.width = (window.innerWidth - 20) + 'px'; m.style.height = (window.innerHeight - 20) + 'px';
    modalMax = true;
  }
  m.classList.add('modal-floating');
  setModalZoomIcon(); saveModalGeom();
}
$('#modal-head')?.addEventListener('mousedown', e => {
  if (e.target.closest('button') || window.innerWidth < 700 || modalMax) return;
  const r = floatingModalRect(); if (!r) return;
  modalMove = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
  e.preventDefault();
});
document.addEventListener('mousemove', e => {
  if (!modalMove) return;
  const m = $('#modal'); if (!m) return;
  const x = Math.max(0, Math.min(window.innerWidth - m.offsetWidth, modalMove.left + e.clientX - modalMove.x));
  const y = Math.max(0, Math.min(window.innerHeight - m.offsetHeight, modalMove.top + e.clientY - modalMove.y));
  m.style.left = x + 'px'; m.style.top = y + 'px';
});
document.addEventListener('mouseup', () => { if (modalMove) { modalMove = null; saveModalGeom(); } });
document.querySelectorAll('.modal-resize').forEach(h => {
  h.addEventListener('mousedown', e => {
    if (window.innerWidth < 700 || modalMax) return;
    e.preventDefault(); e.stopPropagation();
    const m = $('#modal'), r = floatingModalRect(); if (!r) return;
    const dir = h.dataset.resize;
    const start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, width: r.width, height: r.height };
    const move = ev => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      let { left, top, width, height } = start;
      if (dir.includes('e')) width = Math.min(window.innerWidth - left - 8, Math.max(360, start.width + dx));
      if (dir.includes('s')) height = Math.min(window.innerHeight - top - 8, Math.max(260, start.height + dy));
      if (dir.includes('w')) { width = Math.min(start.left + start.width - 8, Math.max(360, start.width - dx)); left = start.left + start.width - width; }
      if (dir.includes('n')) { height = Math.min(start.top + start.height - 8, Math.max(260, start.height - dy)); top = start.top + start.height - height; }
      m.style.left = Math.max(0, left) + 'px'; m.style.top = Math.max(0, top) + 'px';
      m.style.width = width + 'px'; m.style.height = height + 'px';
    };
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); saveModalGeom(); };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  });
});
$('#modal-zoom')?.addEventListener('click', toggleModalZoom);
$('#modal-head')?.addEventListener('dblclick', e => { if (!e.target.closest('button')) toggleModalZoom(); });

function readForm() {
  const o = {};
  $$('#modal-body [name]').forEach(el => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
  return o;
}
const fInput = (label, name, value, type = 'text', extra = '') => `<div class="form-row"><label>${label}</label><input type="${type}" name="${name}" value="${esc(value)}" ${extra}></div>`;

/* ============ 视图切换 ============ */
const VIEW_META = {
  dashboard: ['工作台', '今天也把重要的事做好'],
  resources: ['资源中心', '文件、网页、应用、AI 平台，统一收纳'],
  goals: ['目标管理', '看清方向，也看清进度'],
  plans: ['计划任务', '把目标拆成今天能做完的事'],
  countdowns: ['倒计时', '每一个期待都有具体日期'],
  focus: ['专注空间', '一次只做一件事'],
  vault: ['密码库', '本地加密，代填登录仍需你确认'],
  settings: ['设置与备份', '数据保存在本机浏览器，可随时导出']
};
/* ---- 视图导航历史：ESC 返回上一个操作页面 ---- */
let viewHistory = [];
const NAV_HISTORY_MAX = 40;
function activeViewName() { const v = $('.view.active'); return v ? v.id.replace(/^view-/, '') : 'dashboard'; }
function pushNavState() {
  const s = { view: activeViewName(), planMode };
  const last = viewHistory[viewHistory.length - 1];
  if (!last || last.view !== s.view || last.planMode !== s.planMode) viewHistory.push(s);
  if (viewHistory.length > NAV_HISTORY_MAX) viewHistory.shift();
}
function switchView(name, opts = {}) {
  if (!VIEW_META[name]) return;
  if (!opts.skipHistory && activeViewName() !== name) pushNavState();
  document.body.classList.toggle('dash-fit', name === 'dashboard');
  document.body.classList.toggle('analytics-fit', name === 'plans' && planMode === 'analytics');
  document.body.classList.toggle('cal-fit', name === 'plans' && planMode === 'calendar');
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === name));
  $$('.mnav').forEach(n => n.classList.toggle('active', n.dataset.view === name));
  $('#page-title').textContent = VIEW_META[name][0];
  $('#page-sub').textContent = VIEW_META[name][1];
  $('#sidebar').classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'settings') refreshNetworkInfo();
}

/* ============ 资源中心 ============ */
let resFilter = { type: 'all', q: '', folderId: '' };
let resView = (() => { try { return localStorage.getItem('wb-res-view') || 'grid'; } catch (e) { return 'grid'; } })();
const iconFetching = new Set();
function resFolder(id) { return state.resources.find(r => r.type === 'folder' && r.id === id); }
function folderChain(id) {
  const out = []; let cur = id, guard = 0;
  while (cur && guard++ < 20) { const f = resFolder(cur); if (!f) break; out.unshift(f); cur = f.parentId || ''; }
  return out;
}
function isFolderDescendant(id, ancestorId) {
  let cur = id, guard = 0;
  while (cur && guard++ < 20) { if (cur === ancestorId) return true; const f = resFolder(cur); cur = f ? (f.parentId || '') : ''; }
  return false;
}
function folderOptions(selected, excludeId) {
  const opts = ['<option value="">（根目录）</option>'];
  state.resources.filter(r => r.type === 'folder' && r.id !== excludeId).forEach(f => {
    const depth = folderChain(f.parentId || '').length;
    let cyc = false;
    if (excludeId && isFolderDescendant(f.id, excludeId)) cyc = true;
    if (!cyc) opts.push(`<option value="${f.id}" ${selected === f.id ? 'selected' : ''}>${'　'.repeat(depth)}${esc(f.name)}</option>`);
  });
  return opts.join('');
}
function renderBreadcrumb() {
  const chain = folderChain(resFilter.folderId);
  $('#res-breadcrumb').innerHTML = `<button class="crumb ${resFilter.folderId ? '' : 'active'}" data-act="go-folder" data-id="">全部资源</button>`
    + chain.map(f => `<svg class="crumb-sep"><use href="#i-chevron"/></svg><button class="crumb ${f.id === resFilter.folderId ? 'active' : ''}" data-act="go-folder" data-id="${f.id}">${esc(f.name)}</button>`).join('');
}
function renderResources() {
  if (!$('#res-breadcrumb')) return;
  renderBreadcrumb();
  const gridEl = $('#resource-grid');
  gridEl.className = 'resource-grid' + (resView === 'list' ? ' list-view' : '');
  $$('[data-res-view]').forEach(b => b.classList.toggle('active', b.dataset.resView === resView));
  const q = resFilter.q.toLowerCase().trim();
  const inScope = r => q ? true : ((r.parentId || '') === resFilter.folderId);
  let list = state.resources.filter(r => r.type !== 'folder' && inScope(r));
  if (resFilter.type !== 'all') list = list.filter(r => r.type === resFilter.type);
  if (q) list = list.filter(r => (r.name + ' ' + (r.desc || '') + ' ' + (r.tags || []).join(' ')).toLowerCase().includes(q));
  list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0));
  const subFolders = (!q && resFilter.type === 'all')
    ? state.resources.filter(r => r.type === 'folder' && (r.parentId || '') === resFilter.folderId)
    : [];
  const folderCards = subFolders.map(f => {
    const count = state.resources.filter(r => r.type !== 'folder' && (r.parentId || '') === f.id).length
      + state.resources.filter(r => r.type === 'folder' && (r.parentId || '') === f.id).length;
    return `<div class="res-card folder-card" data-act="open-folder" data-id="${f.id}">
      <div class="res-card-top"><div class="res-icon lg" style="background:#eef2ff;color:#4f46e5"><svg><use href="#i-folder"/></svg></div><div class="res-title">${esc(f.name)}</div><span class="res-type">目录</span></div>
      <div class="res-desc">${count} 项内容 · ${esc(f.desc || '点击右侧按钮进入目录')}</div>
      <div class="res-foot">
        <button class="icon-btn" data-act="edit-folder" data-id="${f.id}" title="编辑目录"><svg><use href="#i-edit"/></svg></button>
        <button class="icon-btn" data-act="del-folder" data-id="${f.id}" title="删除目录"><svg><use href="#i-trash"/></svg></button>
        <button class="res-open" data-act="open-folder" data-id="${f.id}">进入 <svg><use href="#i-chevron"/></svg></button>
      </div>
    </div>`;
  }).join('');
  const cards = list.map(r => {
    const m = TYPE_META[r.type] || TYPE_META.link;
    const folderName = resFolder(r.parentId || '')?.name || '';
    const rt = parseResourceTarget(r.url);
    return `<div class="res-card" data-act="open" data-id="${r.id}" role="button" tabindex="0" title="点击打开：${esc(r.name)}">
      ${r.pinned ? '<span class="pin-mark" title="已置顶"><svg><use href="#i-pin"/></svg></span>' : ''}
      <div class="res-card-top">${resourceIconHtml(r)}<div class="res-title">${esc(r.name)}</div><span class="res-type">${m.label}</span></div>
      <div class="res-desc">${esc(r.desc || '暂无描述')}</div>
      <div class="res-tags">${folderName ? `<span class="tag folder-tag">${esc(folderName)}</span>` : ''}${(r.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      <div class="res-foot">
        <button class="icon-btn" data-act="pin" data-id="${r.id}" title="置顶"><svg><use href="#i-pin"/></svg></button>
        ${r.type === 'file' || r.type === 'app' || r.type === 'cloud' ? `<button class="icon-btn" data-act="copy" data-id="${r.id}" title="复制路径"><svg><use href="#i-copy"/></svg></button>` : ''}
        ${rt.kind === 'web' ? `<button class="icon-btn" data-act="vault-login" data-id="${r.id}" title="代填登录"><svg><use href="#i-key"/></svg></button>` : ''}
        <button class="icon-btn" data-act="edit" data-id="${r.id}" title="编辑"><svg><use href="#i-edit"/></svg></button>
        <button class="icon-btn" data-act="del" data-id="${r.id}" title="删除"><svg><use href="#i-trash"/></svg></button>
        <button class="res-open" data-act="open" data-id="${r.id}">打开 <svg><use href="#i-external"/></svg></button>
      </div>
    </div>`;
  }).join('');
  const emptyHtml = empty('i-layers', q ? '没找到匹配的资源' : (resFilter.folderId ? '这个目录还是空的，点上方「添加资源」放点东西进来' : '这里还没有资源，点右上角添加一个吧'));
  $('#resource-grid').innerHTML = (folderCards || cards) ? folderCards + cards : `<div style="grid-column:1/-1">${emptyHtml}</div>`;
  $('#nav-res-count').textContent = state.resources.filter(r => r.type !== 'folder').length;
}
function folderModal(item, parentId) {
  const f = item || { name: '', desc: '', parentId: parentId || '' };
  openModal(item ? '编辑目录' : '新建目录', `
    <div class="form-row"><label>目录名称</label><input type="text" name="name" value="${esc(f.name)}" placeholder="例如：办公网" required></div>
    <div class="form-row"><label>上级目录</label><select name="parentId">${folderOptions(f.parentId || '', item?.id)}</select></div>
    <div class="form-row"><label>说明（可选）</label><input type="text" name="desc" value="${esc(f.desc || '')}" placeholder="这个目录放什么"></div>
    <div class="form-hint">目录可以多级嵌套：先建一级目录，再建子目录时选择它为上级即可。</div>
  `, () => {
    const v = readForm();
    if (!v.name) { toast('请填写目录名称', 'err'); return false; }
    const obj = { id: item ? item.id : uid(), type: 'folder', name: v.name, url: '', desc: v.desc, tags: [], pinned: false, parentId: v.parentId || '', createdAt: item ? item.createdAt : Date.now() };
    if (item) state.resources = state.resources.map(x => x.id === item.id ? obj : x);
    else state.resources.push(obj);
    commit(); toast(item ? '目录已更新' : '目录已创建', 'ok');
  });
}
function deleteFolder(id) {
  const f = resFolder(id); if (!f) return;
  const childCount = state.resources.filter(r => (r.parentId || '') === id).length;
  if (!window.confirm(`确定删除目录「${f.name}」吗？${childCount ? `\n目录内 ${childCount} 项内容会移到「${resFolder(f.parentId || '')?.name || '根目录'}」，不会被删除。` : ''}`)) return;
  state.resources = state.resources.filter(r => r.id !== id);
  state.resources.forEach(r => { if ((r.parentId || '') === id) r.parentId = f.parentId || ''; });
  if (isFolderDescendant(resFilter.folderId, id)) resFilter.folderId = f.parentId || '';
  commit(); toast('目录已删除', 'ok');
}
function resBaseName(p) { return String(p || '').replace(/\\/g, '/').split('/').filter(Boolean).pop() || '未命名'; }
function guessResType(p) {
  const s = String(p || '').toLowerCase();
  if (/\.(exe|msi|bat|cmd|lnk|app|dmg)$/.test(s)) return 'app';
  if (/^https?:\/\//i.test(s)) return 'cloud';
  return 'file';
}
/* ---- 浏览器书签导入（Chrome / Edge / Firefox 导出的 Netscape 书签文件） ---- */
let bookmarkDraft = null;
function bookmarkDecode(s) {
  const t = document.createElement('textarea');
  t.innerHTML = String(s ?? '').replace(/<br\s*\/?>/gi, ' ');
  return t.value;
}
function bookmarkText(s) {
  return bookmarkDecode(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function bookmarkAttr(attrs, name) {
  const m = new RegExp("\\b" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(attrs || '');
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : '';
}
function bookmarkKind(url) {
  const s = String(url || '').toLowerCase();
  if (/^file:/i.test(s)) return 'file';
  if (/(docs\.qq\.com|doc\.weixin\.qq\.com|feishu\.cn|larksuite\.com|shimo\.im|yuque\.com|notion\.so|kdocs\.cn|wps\.cn)/.test(s)) return 'cloud';
  return 'link';
}
function normalizeBookmarkUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    return u.protocol + '//' + u.host.toLowerCase() + u.pathname.replace(/\/$/, '') + u.search;
  } catch (e) {
    return String(url || '').trim().toLowerCase().replace(/\/$/, '');
  }
}
function parseBookmarkHtml(html) {
  const raw = String(html || '');
  if (!/<DL\b/i.test(raw) || !/<A\b/i.test(raw)) throw new Error('未识别到书签数据，请选择浏览器导出的 HTML 书签文件');
  const root = { type: 'folder', name: '全部书签', children: [] };
  const stack = [root];
  const re = /<DL\b[^>]*>|<\/DL\s*>|<DT\b[^>]*>\s*<H3\b([^>]*)>([\s\S]*?)<\/H3\s*>|<DT\b[^>]*>\s*<A\b([^>]*)>([\s\S]*?)<\/A\s*>|<DD\b[^>]*>([\s\S]*?)(?=<DT\b|<\/DL\s*>|<DL\b|$)/gi;
  let m, pendingFolder = null, toolbar = null, last = null, depth = 0, guard = 0;
  while ((m = re.exec(raw))) {
    if (++guard > 200000) break;
    const tok = m[0];
    if (/^<DL\b/i.test(tok)) {
      depth++;
      if (pendingFolder) { stack.push(pendingFolder); pendingFolder = null; }
      else if (depth > 1) stack.push({ type: 'folder', name: '', children: [], virtual: true });
      continue;
    }
    if (/^<\/DL/i.test(tok)) {
      depth = Math.max(0, depth - 1);
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (m[1] !== undefined) {
      const name = bookmarkText(m[2]) || '未命名目录';
      const personal = /PERSONAL_TOOLBAR_FOLDER\s*=\s*["']?true/i.test(m[1])
        || /^(书签栏|书签工具栏|bookmarks?\s*bar|bookmarks?\s*toolbar|favorites?\s*bar)$/i.test(name);
      const folder = { type: 'folder', name, children: [], personal };
      stack[stack.length - 1].children.push(folder);
      if (personal && !toolbar) toolbar = folder;
      pendingFolder = folder; last = folder;
      continue;
    }
    if (m[3] !== undefined) {
      let url = bookmarkDecode(bookmarkAttr(m[3], 'HREF')).trim();
      if (!url) continue;
      if (/^www\./i.test(url)) url = 'https://' + url;
      if (!/^(https?:|file:|ftp:)/i.test(url)) continue;
      const item = { type: bookmarkKind(url), name: bookmarkText(m[4]) || url, url, desc: '', tags: ['书签'] };
      stack[stack.length - 1].children.push(item);
      pendingFolder = null; last = item;
      continue;
    }
    if (m[5] !== undefined) {
      const text = bookmarkText(m[5]);
      if (last && text) last.desc = text.slice(0, 240);
    }
  }
  if (!root.children.length && !toolbar) throw new Error('书签文件里没有可导入的链接');
  return { root, toolbar };
}
function countBookmarks(node) {
  const out = { folders: 0, links: 0 };
  (node?.children || []).forEach(n => {
    if (n.type === 'folder') { out.folders++; const c = countBookmarks(n); out.folders += c.folders; out.links += c.links; }
    else out.links++;
  });
  return out;
}
function setBookmarkScopeState(parsed) {
  const sel = $('#bm-scope'), opt = sel?.querySelector('option[value="toolbar"]'), wrap = $('#bm-wrap-toolbar');
  if (opt) opt.disabled = !parsed?.toolbar;
  if (wrap) wrap.disabled = !parsed?.toolbar;
  if (sel && sel.dataset.touched !== '1') sel.value = parsed?.toolbar ? 'toolbar' : 'all';
  else if (sel && !parsed?.toolbar && sel.value === 'toolbar') sel.value = 'all';
}
function ensureBookmarkFolder(name, parentId) {
  const clean = String(name || '未命名目录').trim().slice(0, 60) || '未命名目录';
  const found = state.resources.find(r => r.type === 'folder' && (r.parentId || '') === (parentId || '') && r.name.toLowerCase() === clean.toLowerCase());
  if (found) return { id: found.id, created: false };
  const id = uid();
  state.resources.push({ id, type: 'folder', name: clean, url: '', desc: '从浏览器书签导入', tags: ['书签'], pinned: false, parentId: parentId || '', createdAt: Date.now() });
  return { id, created: true };
}
function importBookmarkDraft(parsed, opts) {
  const source = opts.scope === 'toolbar' ? (parsed.toolbar || parsed.root) : parsed.root;
  let parentId = opts.parentId || '';
  if (parentId && !resFolder(parentId)) parentId = '';
  const stats = { links: 0, folders: 0, skipped: 0 };
  if (opts.wrapToolbar && opts.scope === 'toolbar' && parsed.toolbar) {
    const f = ensureBookmarkFolder(parsed.toolbar.name || '书签栏', parentId);
    if (f.created) stats.folders++;
    parentId = f.id;
  }
  const seen = new Set(state.resources.filter(r => r.url).map(r => normalizeBookmarkUrl(r.url)));
  const addNodes = (nodes, pid) => {
    (nodes || []).forEach(n => {
      if (n.type === 'folder') {
        if (!opts.keepTree) { addNodes(n.children, pid); return; }
        const f = ensureBookmarkFolder(n.name, pid);
        if (f.created) stats.folders++;
        addNodes(n.children, f.id);
        return;
      }
      const key = normalizeBookmarkUrl(n.url);
      if (key && seen.has(key)) { stats.skipped++; return; }
      if (key) seen.add(key);
      state.resources.push({
        id: uid(), type: n.type || 'link', name: n.name, url: n.url, desc: n.desc || '',
        tags: ['书签'], pinned: false, parentId: pid || '', createdAt: Date.now() + stats.links
      });
      stats.links++;
    });
  };
  addNodes(source.children, parentId);
  if (!stats.links && !stats.folders) { toast('没有新书签可导入（可能全部重复）', 'err'); return false; }
  resFilter.folderId = parentId;
  resFilter.type = 'all'; resFilter.q = '';
  commit(); switchView('resources');
  toast(`已导入 ${stats.links} 个链接${stats.folders ? `、${stats.folders} 个目录` : ''}${stats.skipped ? `，跳过 ${stats.skipped} 个重复` : ''}`, 'ok');
  return true;
}
function refreshBookmarkPreview() {
  const box = $('#bm-preview'), text = $('#bm-html')?.value || '';
  if (!box) return;
  if (!text.trim()) {
    bookmarkDraft = null; box.textContent = '尚未读取书签，可选择文件或粘贴 HTML。'; setBookmarkScopeState(null); return;
  }
  try {
    const parsed = parseBookmarkHtml(text);
    bookmarkDraft = parsed;
    const target = parsed.toolbar || parsed.root;
    const c = countBookmarks(target);
    setBookmarkScopeState(parsed);
    box.innerHTML = `识别到 <b>${c.links}</b> 个链接、<b>${c.folders}</b> 个目录。${parsed.toolbar ? `检测到书签栏「${esc(parsed.toolbar.name)}」，` : ''}重复链接会自动跳过。`;
  } catch (e) {
    bookmarkDraft = null; setBookmarkScopeState(null);
    box.innerHTML = `<span style="color:#ef4444">${esc(e.message || '解析失败')}</span>`;
  }
}
function openBookmarkImportModal() {
  const api = window.WorkbenchAPI;
  openModal('导入浏览器书签', `
    <div class="res-pick-row">
      ${api?.isDesktop
        ? '<button type="button" class="btn ghost small" id="bm-pick-file"><svg><use href="#i-upload"/></svg>选择书签 HTML</button>'
        : '<label class="btn ghost small">选择书签 HTML<input type="file" id="bm-file" accept=".html,.htm,text/html" hidden></label>'}
      <span class="bm-file-name" id="bm-file-name">Chrome / Edge / Firefox 导出文件</span>
    </div>
    <div class="form-row"><label>或粘贴书签 HTML</label><textarea name="html" id="bm-html" rows="3" placeholder="把书签导出的 HTML 内容粘贴到这里"></textarea></div>
    <div class="form-grid">
      <div class="form-row"><label>导入到</label><select name="parentId">${folderOptions(resFilter.folderId)}</select></div>
      <div class="form-row"><label>导入范围</label><select name="scope" id="bm-scope"><option value="toolbar">仅书签栏</option><option value="all">全部书签</option></select></div>
    </div>
    <div class="bm-opts">
      <label><input type="checkbox" name="keepTree" checked> 保留目录层级</label>
      <label><input type="checkbox" id="bm-wrap-toolbar" name="wrapToolbar" checked> 为书签栏建子目录</label>
    </div>
    <div class="form-hint bm-preview" id="bm-preview">尚未读取书签</div>
  `, () => {
    const f = readForm();
    const text = $('#bm-html')?.value || '';
    if (!text.trim()) { toast('请先选择书签文件或粘贴 HTML', 'err'); return false; }
    let parsed;
    try { parsed = parseBookmarkHtml(text); } catch (e) { toast(e.message || '书签解析失败', 'err'); return false; }
    return importBookmarkDraft(parsed, f);
  }, '开始导入', 'import-modal');
  setTimeout(() => $('#bm-html')?.focus(), 50);
  $('#bm-scope')?.addEventListener('change', e => { e.target.dataset.touched = '1'; });
  let timer = null;
  $('#bm-html')?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refreshBookmarkPreview, 160); });
  const setText = (text, label) => {
    const ta = $('#bm-html'); if (ta) ta.value = text || '';
    const name = $('#bm-file-name'); if (name && label) name.textContent = label;
    refreshBookmarkPreview();
  };
  $('#bm-pick-file')?.addEventListener('click', async () => {
    const res = await api.pickFile({ title: '选择书签 HTML', filters: [{ name: '书签文件', extensions: ['html', 'htm'] }], properties: ['openFile'] });
    if (!res || !res.ok || !res.paths?.[0]) return;
    const file = await api.readFile(res.paths[0]);
    if (!file?.ok) { toast('读取书签文件失败', 'err'); return; }
    setText(file.content, resBaseName(res.paths[0]));
  });
  $('#bm-file')?.addEventListener('change', async e => {
    const file = e.target.files?.[0]; if (!file) return;
    setText(await file.text(), file.name);
  });
  refreshBookmarkPreview();
}
function stripWrappingQuotes(s) { return String(s ?? '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, ''); }
function normalizeLocalPath(raw) {
  let s = stripWrappingQuotes(raw);
  if (/^file:\/\//i.test(s)) {
    s = decodeURIComponent(s.replace(/^file:\/\//i, ''));
    s = s.replace(/^\/([a-zA-Z]:)/, '$1');
  }
  return s.replace(/\//g, pathSep());
}
function localIconPath(r) {
  const raw = stripWrappingQuotes(r?.url);
  if (!raw || /^(https?:|ftp:)/i.test(raw)) return '';
  return normalizeLocalPath(raw);
}
function iconHash(s) {
  let h = 0;
  for (const ch of Array.from(String(s || ''))) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}
function autoIconMeta(r) {
  const name = String(r?.name || '').trim();
  const fallback = (TYPE_META[r?.type]?.label || '资源').slice(0, 1);
  const first = Array.from(name)[0] || fallback;
  const glyph = /[a-z]/i.test(first) ? first.toUpperCase() : first;
  const hue = iconHash(name + '|' + (r?.type || '')) % 360;
  return { glyph, bg: `hsl(${hue} 78% 94%)`, color: `hsl(${hue} 62% 34%)` };
}
function ensureResourceIcon(r) {
  const api = window.WorkbenchAPI;
  if (!api?.isDesktop || !api.getFileIcon || iconFetching.has(r.id) || r.iconData) return;
  const p = localIconPath(r); if (!p) return;
  iconFetching.add(r.id);
  api.getFileIcon(p).then(res => {
    if (res?.ok && res.data) { r.iconData = res.data; save(); renderResources(); }
  }).catch(() => {}).finally(() => iconFetching.delete(r.id));
}
function resourceIconHtml(r, small = false) {
  const cls = 'res-icon' + (small ? '' : ' lg');
  const useFile = (r.iconMode || 'auto') === 'file';
  if (useFile && r.iconData) return `<img class="${cls} res-thumb" src="${esc(r.iconData)}" alt="">`;
  if (useFile) ensureResourceIcon(r);
  const a = autoIconMeta(r);
  return `<div class="${cls} res-auto" style="background:${a.bg};color:${a.color}" title="${esc(r.name)}"><span class="res-glyph">${esc(a.glyph)}</span></div>`;
}
function resourceModal(item, presetParent) {
  const api = window.WorkbenchAPI;
  const r = item || { type: 'link', name: '', url: '', desc: '', tags: [], pinned: false, parentId: presetParent || resFilter.folderId || '', iconMode: 'auto', iconData: '' };
  const cloudHint = r.type === 'cloud';
  const iconMode = r.iconMode || 'auto';
  openModal(item ? '编辑资源' : '添加资源', `
    <div class="form-grid">
      <div class="form-row"><label>类型</label><select name="type">${Object.entries(TYPE_META).filter(([k]) => k !== 'folder').map(([k, v]) => `<option value="${k}" ${r.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      ${fInput('名称', 'name', r.name, 'text', 'placeholder="给它起个好记的名字" required')}
    </div>
    <div class="form-row"><label>所在目录</label><select name="parentId">${folderOptions(r.parentId || '', item?.id)}</select></div>
    <div class="form-row"><label>网址或本地路径</label>
      <div class="url-combo">
        <input type="text" name="url" value="${esc(r.url)}" placeholder="${cloudHint ? '粘贴云文档分享链接' : 'https://... 或 C://资料//文件.xlsx'}" id="res-url-input">
      </div>
    </div>
    <div class="form-row"><label>图标</label>
      <div class="icon-combo">
        <select name="iconMode" id="res-icon-mode">
          <option value="auto" ${iconMode === 'auto' ? 'selected' : ''}>自动生成（按名称）</option>
          <option value="file" ${iconMode === 'file' ? 'selected' : ''}>使用文件自带图标</option>
        </select>
        ${api?.isDesktop ? '<button type="button" class="btn ghost small" id="res-extract-icon">提取图标</button>' : ''}
        <span class="icon-preview" id="res-icon-preview">${r.iconData ? `<img src="${esc(r.iconData)}" alt="">` : '<span>未提取</span>'}</span>
        <input type="hidden" name="iconData" id="res-icon-data" value="${esc(r.iconData || '')}">
      </div>
    </div>
    ${(api && api.isDesktop) ? `<div class="res-pick-row">
      <button type="button" class="btn ghost small" id="pick-files-btn" title="可一次选择多个文件">选择文件</button>
      <button type="button" class="btn ghost small" id="pick-folder-btn">选择文件夹</button>
      <button type="button" class="btn ghost small" id="pick-cloud-btn">云文档链接</button>
    </div>` : ''}
    <div class="form-hint" id="url-hint">${(window.WorkbenchAPI && window.WorkbenchAPI.isDesktop) ? '文件可多选并批量加入目录；文件夹会作为目录入口打开；云文档填分享链接。' : '支持 http(s) 网址、file:/// 本地网页、云文档链接，以及 Windows 路径。'}</div>
    ${fInput('标签（用逗号分隔）', 'tags', (r.tags || []).join(', '), 'text', 'placeholder="工作, 常用"')}
    <div class="form-row"><label>描述</label><textarea name="desc" placeholder="简单说明这个资源的用途">${esc(r.desc || '')}</textarea></div>
    <div class="form-row"><label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="pinned" ${r.pinned ? 'checked' : ''}> 置顶显示</label></div>
  `, () => {
    const f = readForm();
    if (!f.name) { toast('请填写名称', 'err'); return false; }
    const obj = { id: item ? item.id : uid(), type: f.type, name: f.name, url: f.url, desc: f.desc, tags: f.tags ? f.tags.split(/[,，]/).map(s => s.trim()).filter(Boolean) : [], pinned: f.pinned, parentId: f.parentId || '', iconMode: f.iconMode || 'auto', iconData: f.iconData || '', createdAt: item ? item.createdAt : Date.now() };
    if (item) state.resources = state.resources.map(x => x.id === item.id ? obj : x); else state.resources.push(obj);
    commit(); toast(item ? '资源已更新' : '资源已添加', 'ok');
  });
  const extractIcon = async () => {
    if (!api?.isDesktop || !api.getFileIcon) { toast('请在桌面端使用文件图标提取', 'err'); return; }
    const path = normalizeLocalPath($('#res-url-input')?.value || $('[name=url]')?.value || '');
    if (!path) { toast('请先填写本地文件路径', 'err'); return; }
    const res = await api.getFileIcon(path);
    if (!res?.ok) { toast(res?.error || '提取失败，将使用自动生成图标', 'err'); return; }
    const data = $('#res-icon-data'), preview = $('#res-icon-preview');
    if (data) { data.value = res.data; data.dataset.path = path; }
    if (preview) preview.innerHTML = `<img src="${esc(res.data)}" alt="">`;
    const sel = $('#res-icon-mode'); if (sel) sel.value = 'file';
    toast('已提取文件图标', 'ok');
  };
  const initIconData = $('#res-icon-data'); if (initIconData && r.iconData) initIconData.dataset.path = stripWrappingQuotes(r.url);
  const clearIconIfPathChanged = () => {
    const data = $('#res-icon-data'), url = $('#res-url-input');
    if (!data?.value || !url) return;
    if (stripWrappingQuotes(url.value) !== (data.dataset.path || '')) { data.value = ''; const p = $('#res-icon-preview'); if (p) p.innerHTML = '<span>未提取</span>'; }
  };
  $('#res-extract-icon')?.addEventListener('click', extractIcon);
  $('#res-icon-mode')?.addEventListener('change', e => {
    if (e.target.value !== 'file') return;
    const data = $('#res-icon-data');
    if (!data?.value) extractIcon();
  });
  $('#res-url-input')?.addEventListener('input', clearIconIfPathChanged);
  $('#pick-files-btn')?.addEventListener('click', async () => {
    const res = await api.pickFile({ properties: ['openFile', 'multiSelections'] });
    if (!res || !res.ok || !res.paths || !res.paths.length) return;
    if (res.paths.length > 1) {
      const f = readForm();
      const tags = f.tags ? f.tags.split(/[,，]/).map(s => s.trim()).filter(Boolean) : [];
      res.paths.forEach((p, i) => state.resources.push({
        id: uid(), type: guessResType(p), name: resBaseName(p), url: p, desc: f.desc || '',
        tags, pinned: false, parentId: f.parentId || resFilter.folderId || '', createdAt: Date.now() + i
      }));
      commit(); closeModal(); toast(`已添加 ${res.paths.length} 个文件`, 'ok');
      return;
    }
    const p = res.paths[0];
    $('#res-url-input').value = p;
    clearIconIfPathChanged();
    const nameEl = $('[name=name]'); if (nameEl && !nameEl.value) nameEl.value = resBaseName(p);
    const typeSel = $('[name=type]'); if (typeSel) typeSel.value = guessResType(p);
  });
  $('#pick-folder-btn')?.addEventListener('click', async () => {
    const res = await api.pickFolder();
    if (!res || !res.ok || !res.paths || !res.paths[0]) return;
    const p = res.paths[0];
    $('#res-url-input').value = p;
    clearIconIfPathChanged();
    const nameEl = $('[name=name]'); if (nameEl && !nameEl.value) nameEl.value = resBaseName(p);
    const typeSel = $('[name=type]'); if (typeSel) typeSel.value = 'file';
    toast('已选择文件夹，保存后点击可打开', 'ok');
  });
  $('#pick-cloud-btn')?.addEventListener('click', () => {
    const typeSel = $('[name=type]'); if (typeSel) typeSel.value = 'cloud';
    const hint = $('#url-hint'); if (hint) hint.textContent = '粘贴腾讯文档 / 飞书文档 / 石墨等分享链接，点击时在浏览器打开。';
    $('#res-url-input')?.focus();
  });
}
function parseResourceTarget(raw) {
  const u = stripWrappingQuotes(raw);
  if (!u) return { kind: 'empty', url: '' };
  if (/^file:\/\//i.test(u)) return { kind: 'local', url: u.replace(/\\/g, '/') };
  if (/^[a-zA-Z]:[\\/]/.test(u)) return { kind: 'local', url: 'file:///' + u.replace(/\\/g, '/') };
  if (/^\\\\/.test(u)) return { kind: 'local', url: 'file:///' + u.replace(/\\/g, '/') };
  if (/^https?:\/\//i.test(u)) return { kind: 'web', url: u };
  if (/^\/\//.test(u)) return { kind: 'web', url: 'https:' + u };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) return { kind: 'web', url: u };
  if (/^[a-z0-9.-]+\.[a-z]{2,}([/:?#]|$)/i.test(u)) return { kind: 'web', url: 'https://' + u };
  return { kind: 'local', url: 'file:///' + u.replace(/\\/g, '/') };
}
function showLocalOpenFallback(target) {
  const display = target.replace(/^file:\/\/\//i, '');
  openModal('打开本地文件', `
    <p class="muted">当前页面处于在线预览环境，浏览器安全策略禁止从在线页面直接跳转到本地文件。复制下方路径，粘贴到资源管理器地址栏或「运行」框即可打开：</p>
    <div class="path-box" id="local-path">${esc(display)}</div>
    <div class="form-hint">也可以直接双击工作台的 index.html 打开，此时本地页面会在新标签页正常打开。</div>
  `, () => {}, '关闭');
  $('#modal-foot').innerHTML = `<button class="btn ghost" id="copy-local-path"><svg><use href="#i-copy"/></svg>复制路径</button><button class="btn ghost" id="retry-local">仍要尝试</button><button class="btn primary" data-modal-close>关闭</button>`;
  modalSubmit = null;
  $('#copy-local-path').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(display); toast('路径已复制', 'ok'); }
    catch (e) { const r = document.createRange(); r.selectNodeContents($('#local-path')); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy'); toast('路径已复制', 'ok'); }
  });
  $('#retry-local').addEventListener('click', () => { window.open(target, '_blank'); toast('已再次尝试打开', 'ok'); });
}
function openResource(id) {
  const r = state.resources.find(x => x.id === id); if (!r) return;
  const t = parseResourceTarget(r.url);
  if (t.kind === 'empty') { toast('该资源未填写路径', 'err'); return; }
  const api = window.WorkbenchAPI;
  if (api && api.isDesktop) {
    if (t.kind === 'web') {
      api.openExternal(t.url).then(res => toast(res && res.ok ? '已在浏览器打开' : '打开失败', res && res.ok ? 'ok' : 'err'));
    } else {
      const p = normalizeLocalPath(t.url);
      api.openPath(p).then(res => {
        if (res && res.ok) { toast('已打开本地文件', 'ok'); return; }
        api.revealPath(p).then(r2 => {
          if (r2 && r2.ok) toast('已打开所在文件夹', 'ok');
          else toast(`打开失败：${String(res?.error || r2?.error || '路径不存在').slice(0, 80)}`, 'err');
        });
      }).catch(e => toast(`打开失败：${String(e).slice(0, 80)}`, 'err'));
    }
    return;
  }
  if (t.kind === 'web') { window.open(t.url, '_blank', 'noopener'); return; }
  let opened = null;
  try { opened = window.open(t.url, '_blank'); } catch (e) { /* 浏览器可能拦截 */ }
  if (!opened) showLocalOpenFallback(t.url);
}
function pathSep() { return (navigator.platform || '').toLowerCase().includes('win') ? '\\' : '/'; }

/* ============ 本地密码库（桌面端，凭证不进同步） ============ */
const vaultApi = () => (window.WorkbenchAPI?.isDesktop && window.WorkbenchAPI.vaultStatus) ? window.WorkbenchAPI : null;
function vaultHost(raw) { try { return new URL(String(raw || '')).hostname.toLowerCase(); } catch (e) { return ''; } }
function credentialMatches(c, url) {
  const host = vaultHost(url); if (!host) return false;
  const own = vaultHost(c.url);
  const aliases = String(c.aliases || '').split(/[,，\s]+/).map(x => x.toLowerCase()).filter(Boolean);
  return (own && (host === own || host.endsWith('.' + own))) || aliases.some(a => host === a || host.endsWith('.' + a));
}
async function refreshVault() {
  const api = vaultApi();
  if (!api) { renderVault(); return; }
  try {
    const st = await api.vaultStatus();
    vaultState.exists = !!st?.exists;
    vaultState.unlocked = !!st?.unlocked;
    const list = vaultState.unlocked ? await api.vaultList() : { items: [] };
    vaultState.items = Array.isArray(list?.items) ? list.items : [];
  } catch (e) { vaultState.items = []; }
  renderVault();
}
function renderVault() {
  const body = $('#vault-body'), head = $('#vault-head-actions'); if (!body || !head) return;
  const countEl = $('#nav-vault-count'); if (countEl) countEl.textContent = vaultState.unlocked ? String(vaultState.items.length) : '';
  const api = vaultApi();
  if (!api) {
    head.innerHTML = '';
    body.innerHTML = `<div class="card vault-card"><h3>仅桌面端可用</h3><p class="muted">密码库依赖本地加密文件与代填窗口，请从「启动工作台.bat」打开后使用。网页版不会保存或传输任何账号密码。</p></div>`;
    return;
  }
  if (!vaultState.exists) {
    head.innerHTML = '';
    body.innerHTML = `<div class="card vault-card vault-empty">
      <div class="vault-badge"><svg><use href="#i-lock"/></svg></div>
      <h3>第一次使用，先设置主密码</h3>
      <p class="muted">凭证会用主密码派生密钥加密后保存在本机 data/vault.json，不进入工作台同步、不写日志。主密码忘记后无法恢复。</p>
      <button class="btn primary" data-vault-act="unlock">设置主密码并创建密码库</button>
    </div>`;
    return;
  }
  if (!vaultState.unlocked) {
    head.innerHTML = '';
    body.innerHTML = `<div class="card vault-card vault-empty">
      <div class="vault-badge"><svg><use href="#i-lock"/></svg></div>
      <h3>密码库已锁定</h3>
      <p class="muted">输入主密码后在本次会话内解密使用；关闭工作台会自动锁定。</p>
      <button class="btn primary" data-vault-act="unlock">解锁密码库</button>
    </div>`;
    return;
  }
  head.innerHTML = `<button class="btn ghost small" data-vault-act="add"><svg><use href="#i-plus"/></svg>添加凭证</button><button class="btn ghost small" data-vault-act="lock"><svg><use href="#i-lock"/></svg>锁定</button>`;
  const q = vaultState.search.toLowerCase().trim();
  const list = vaultState.items.filter(c => !q || [c.site, c.url, c.username, c.aliases].join(' ').toLowerCase().includes(q));
  body.innerHTML = `<div class="vault-toolbar"><input id="vault-search" type="search" value="${esc(vaultState.search)}" placeholder="搜索站点 / 账号 / 域名"></div>
    ${list.length ? `<div class="vault-list">${list.map(c => {
      const shown = !!vaultState.reveal[c.id];
      return `<div class="vault-item" data-id="${c.id}">
        <div class="vault-item-head"><div class="vault-site"><svg><use href="#i-key"/></svg><strong>${esc(c.site)}</strong></div><span class="vault-host">${esc(vaultHost(c.url) || c.url || '未填网址')}</span></div>
        <div class="vault-fields">
          <div><label>账号</label><span>${esc(c.username)}</span></div>
          <div><label>密码</label><span>${shown ? esc(c.password) : '••••••••'}</span></div>
        </div>
        ${c.note ? `<div class="vault-note">${esc(c.note)}</div>` : ''}
        <div class="vault-ops">
          <button class="btn ghost small" data-vault-act="copy-user" data-id="${c.id}"><svg><use href="#i-copy"/></svg>复制账号</button>
          <button class="btn ghost small" data-vault-act="copy-pass" data-id="${c.id}"><svg><use href="#i-copy"/></svg>复制密码</button>
          <button class="btn ghost small" data-vault-act="reveal" data-id="${c.id}"><svg><use href="#${shown ? 'i-eye-off' : 'i-eye'}"/></svg>${shown ? '隐藏' : '显示'}</button>
          <button class="btn primary small" data-vault-act="login-item" data-id="${c.id}"><svg><use href="#i-external"/></svg>代填登录</button>
          <button class="icon-btn" data-vault-act="edit" data-id="${c.id}" title="编辑"><svg><use href="#i-edit"/></svg></button>
          <button class="icon-btn" data-vault-act="delete" data-id="${c.id}" title="删除"><svg><use href="#i-trash"/></svg></button>
        </div>
      </div>`;
    }).join('')}</div>` : `<div class="empty"><svg><use href="#i-key"/></svg>${q ? '没有匹配的凭证' : '还没有凭证，点「添加凭证」保存第一个账号'}</div>`}`;
}
function vaultUnlockFlow() {
  const api = vaultApi(); if (!api) { toast('请在桌面端使用密码库', 'err'); return Promise.resolve(false); }
  const setup = !vaultState.exists;
  return new Promise(resolve => {
    let done = false;
    const finish = ok => { if (!done) { done = true; resolve(ok); } };
    openModal(setup ? '设置主密码' : '解锁密码库', `
      <div class="form-row"><label>主密码</label><input type="password" id="vault-master" autocomplete="current-password" placeholder="至少 6 位"></div>
      ${setup ? '<div class="form-row"><label>确认主密码</label><input type="password" id="vault-master2" autocomplete="new-password" placeholder="再输入一次"></div>' : ''}
      <div class="form-hint">${setup ? '主密码只用于派生加密密钥，不会明文保存；忘记后无法恢复凭证。' : '解密后仅在当前会话内存中保留，关闭工作台自动锁定。'}</div>
    `, null, setup ? '创建并解锁' : '解锁', 'vault-modal');
    const closeBtn = $('#modal-foot [data-modal-close]'); if (closeBtn) closeBtn.addEventListener('click', () => finish(false));
    const submit = $('#modal-submit');
    if (submit) submit.addEventListener('click', async () => {
      const m = $('#vault-master')?.value || '';
      if (m.length < 6) { toast('主密码至少 6 位', 'err'); return; }
      if (setup && m !== ($('#vault-master2')?.value || '')) { toast('两次输入不一致', 'err'); return; }
      const r = setup ? await api.vaultInit(m) : await api.vaultUnlock(m);
      if (!r?.ok) { toast(r?.error || '操作失败', 'err'); return; }
      closeModal(); await refreshVault(); toast(setup ? '密码库已创建' : '密码库已解锁', 'ok'); finish(true);
    });
  });
}
function vaultCredentialModal(item) {
  const api = vaultApi(); if (!api) return;
  const c = item || { site: '', url: '', username: '', password: '', aliases: '', note: '' };
  openModal(item ? '编辑凭证' : '添加凭证', `
    <div class="form-grid two">
      <div class="form-row"><label>站点名称</label><input type="text" name="site" value="${esc(c.site)}" placeholder="例如：某办公网" required></div>
      <div class="form-row"><label>登录网址</label><input type="url" name="url" value="${esc(c.url)}" placeholder="https://example.com/login"></div>
      <div class="form-row"><label>账号</label><input type="text" name="username" value="${esc(c.username)}" required></div>
      <div class="form-row"><label>密码</label><input type="password" name="password" value="${esc(c.password)}" required></div>
    </div>
    <div class="form-row"><label>备用域名 / 别名</label><input type="text" name="aliases" value="${esc(c.aliases)}" placeholder="多个用逗号分隔，例如 passport.example.com, example.cn"></div>
    <div class="form-row"><label>备注</label><input type="text" name="note" value="${esc(c.note)}" placeholder="可选"></div>
    <div class="form-hint">凭证仅保存在本机加密文件中，不会进入同步数据，也不会写入日志。</div>
  `, null, '保存', 'vault-modal');
  const submit = $('#modal-submit');
  if (submit) submit.addEventListener('click', async () => {
    const f = readForm();
    if (!f.site || !f.username || !f.password) { toast('名称、账号、密码必填', 'err'); return; }
    if (f.url && !/^https?:\/\//i.test(f.url)) f.url = 'https://' + f.url;
    const payload = { id: item?.id || '', site: f.site, url: f.url, username: f.username, password: f.password, aliases: f.aliases, note: f.note };
    const r = await api.vaultSave(payload);
    if (!r?.ok) { toast(r?.error || '保存失败', 'err'); return; }
    closeModal(); await refreshVault(); toast('凭证已保存', 'ok');
  });
}
function vaultDeleteFlow(id) {
  openInfoModal('删除凭证', '删除后不可恢复，确定继续？', `<button class="btn danger" data-vault-act="confirm-delete" data-id="${esc(id)}">确认删除</button>`);
}
async function vaultLoginWith(item, url) {
  const api = vaultApi(); if (!api) { toast('请在桌面端使用代填登录', 'err'); return; }
  if (!vaultState.unlocked) { const ok = await vaultUnlockFlow(); if (!ok) return; }
  const target = url || item.url;
  const t = parseResourceTarget(target);
  if (t.kind !== 'web') { toast('仅网页链接支持代填登录', 'err'); return; }
  const r = await api.vaultOpenLogin({ url: t.url, username: item.username, password: item.password });
  toast(r?.ok ? '已代填，请人工确认后点击登录' : (r?.error || '代填失败'), r?.ok ? 'ok' : 'err');
}
async function vaultLoginForResource(id) {
  const r = state.resources.find(x => x.id === id); if (!r) return;
  const t = parseResourceTarget(r.url);
  if (t.kind !== 'web') { toast('仅网页资源支持代填登录', 'err'); return; }
  const api = vaultApi(); if (!api) { toast('请在桌面端使用代填登录', 'err'); return; }
  if (!vaultState.unlocked) { const ok = await vaultUnlockFlow(); if (!ok) return; }
  const match = vaultState.items.find(c => credentialMatches(c, t.url));
  if (!match) { toast('未找到匹配凭证，请先添加', 'err'); vaultCredentialModal({ url: t.url, site: r.name }); return; }
  await vaultLoginWith(match, t.url);
}

/* ============ 目标管理 ============ */
function goalPct(g) { return Math.min(100, Math.round(((g.current || 0) / (g.target || 1)) * 100)); }
function goalColor(p) { return p >= 100 ? '#10b981' : p >= 60 ? '#4f46e5' : p >= 30 ? '#e6950c' : '#e5484d'; }
function goalBar(g) { const p = goalPct(g); return `<div class="progress-line"><span style="width:${p}%;background:${goalColor(p)}"></span></div>`; }
/* ---- 目标自动分解：按剩余量平均生成关联任务 ---- */
function decomposeForm() {
  const sel = `<select name="decomposeUnit"><option value="daily">按天</option><option value="weekly">按周</option><option value="monthly">按月</option></select>`;
  return `<div class="form-grid"><div class="form-row"><label>分解周期</label>${sel}</div>${fInput('任务数', 'decomposeCount', 4, 'number', 'min="1" max="24"')}</div><span class="form-hint">按剩余量平均分配到各阶段任务，任务完成会自动累加目标进度，任务本身可手动修改。</span>`;
}
function createDecomposedTasks(g, unit, count) {
  const remaining = Math.max(0, (Number(g.target) || 0) - (Number(g.current) || 0));
  const n = Math.max(1, Math.min(24, Number(count) || 4));
  const per = Math.max(1, Math.round(remaining / n * 10) / 10);
  const today = dateStr(), d = parseDate(today);
  const rule = { type: unit || 'daily', every: 1, weekday: d.getDay(), monthDay: d.getDate(), month: d.getMonth(), unit: 'day' };
  for (let i = 0; i < n; i++) {
    const ds = i === 0 ? today : nextOccurrence(today, rule, i);
    const value = i === n - 1 ? Math.max(0, Math.round((remaining - per * (n - 1)) * 10) / 10) : per;
    state.plans.push({
      id: uid(), title: `${g.title} · ${i + 1}/${n}`, date: ds, endDate: ds,
      start: '', end: '', priority: 'medium', category: 'work', estimate: 0, goalId: g.id, goalValue: value,
      status: 'todo', completedAt: null, createdAt: Date.now() + i,
      repeatRule: { type: 'none' }, seriesId: null, note: '由目标自动分解生成，可手动修改'
    });
  }
  return n;
}
function decomposeGoal(id) {
  const g = state.goals.find(x => x.id === id); if (!g) return;
  if ((Number(g.target) || 0) - (Number(g.current) || 0) <= 0) { toast('目标已达成，无需分解', 'err'); return; }
  openModal('自动分解 · ' + g.title, decomposeForm(), () => {
    const f = readForm();
    const n = createDecomposedTasks(g, f.decomposeUnit, f.decomposeCount);
    commit(); toast(`已生成 ${n} 条任务`, 'ok');
  }, '生成任务');
}
function renderGoals() {
  const active = state.goals.filter(g => goalPct(g) < 100).length;
  const done = state.goals.filter(g => goalPct(g) >= 100).length;
  const avg = state.goals.length ? Math.round(state.goals.reduce((s, g) => s + goalPct(g), 0) / state.goals.length) : 0;
  $('#goal-stats').innerHTML = `
    <div class="goal-stat"><strong>${state.goals.length}</strong><span>全部目标</span></div>
    <div class="goal-stat"><strong style="color:var(--primary)">${active}</strong><span>进行中</span></div>
    <div class="goal-stat"><strong style="color:var(--success)">${done}</strong><span>已达成</span></div>
    <div class="goal-stat"><strong style="color:var(--warn)">${avg}%</strong><span>平均进度</span></div>`;
  const sorted = [...state.goals].sort((a, b) => goalPct(a) - goalPct(b));
  $('#goal-grid').innerHTML = sorted.length ? sorted.map(g => {
    const p = goalPct(g), isDone = p >= 100;
    return `<div class="goal-card" data-act="goal-detail" data-id="${g.id}" title="点击查看任务明细与甘特图">
      <div class="goal-card-top"><h4>${esc(g.title)}</h4>${g.category ? `<span class="goal-cat">${esc(g.category)}</span>` : ''}
        <button class="icon-btn" data-act="decompose" data-id="${g.id}" title="自动分解为任务"><svg><use href="#i-plus"/></svg></button>
        <button class="icon-btn" data-act="edit" data-id="${g.id}" title="编辑"><svg><use href="#i-edit"/></svg></button>
        <button class="icon-btn" data-act="del" data-id="${g.id}" title="删除"><svg><use href="#i-trash"/></svg></button></div>
      <div class="goal-nums"><strong>${g.current || 0}<em> / ${g.target}${esc(g.unit || '')}</em></strong><span>${g.deadline ? '截止 ' + fmtDate(g.deadline) : '无截止日'}</span></div>
      <div class="goal-bar"><span class="${isDone ? 'done' : ''}" style="width:${p}%;background:${goalColor(p)}"></span></div>
      ${g.note ? `<div class="muted" style="font-size:12px;margin-bottom:8px">${esc(g.note)}</div>` : ''}
      <div class="goal-foot"><span>完成度 <b style="color:${goalColor(p)}">${p}%</b></span>
        ${isDone ? '<span style="color:var(--success);font-weight:600">已达成 ✓</span>' : `<button class="increment" data-act="decompose" data-id="${g.id}">自动分解</button><button class="increment" data-act="inc" data-id="${g.id}">+ 更新进度</button>`}
      </div>
    </div>`;
  }).join('') : empty('i-target', '还没有目标，先定一个看得见终点的目标吧');
}
/* ---- 目标明细：任务清单 + 时间甘特图 ---- */
function goalGantt(tasks, goal) {
  const rows = tasks.filter(p => p.date || p.endDate).map(p => {
    const s = p.date || p.endDate, e = p.endDate || p.date;
    return { p, s, e: e < s ? s : e };
  }).sort((a, b) => a.s.localeCompare(b.s) || a.e.localeCompare(b.e));
  if (!rows.length) return '<div class="empty" style="padding:18px 0">还没有带日期的关联任务，先分解或添加一条</div>';
  const min = rows.map(r => r.s).sort()[0];
  const max = [...rows.map(r => r.e), ...(goal.deadline ? [goal.deadline] : [])].sort().pop();
  const span = Math.max(1, Math.min(120, Math.round((parseDate(max) - parseDate(min)) / 86400000) + 1));
  const W = 760, L = 142, R = 14, T = 28, RH = 26, B = 26, H = T + rows.length * RH + B;
  const cv = n => (getComputedStyle(document.documentElement).getPropertyValue(n) || '').trim();
  const C = { line: cv('--border') || '#cbd5e1', muted: cv('--muted') || '#64748b', text: cv('--text-2') || '#475569' };
  const iw = W - L - R, dayW = iw / span;
  const idx = d => Math.max(0, Math.min(span - 1, Math.round((parseDate(d) - parseDate(min)) / 86400000)));
  const x = d => L + idx(d) * dayW;
  const step = span <= 21 ? 1 : span <= 56 ? 7 : 14;
  let grid = '';
  for (let i = 0; i < span; i += step) {
    const gx = L + i * dayW;
    grid += `<line x1="${gx.toFixed(1)}" y1="${T - 5}" x2="${gx.toFixed(1)}" y2="${H - B + 5}" stroke="${C.line}" stroke-dasharray="2 3"/>`;
    grid += `<text x="${(gx + 2).toFixed(1)}" y="${H - 8}" font-size="9" fill="${C.muted}">${addDays(min, i).slice(5)}</text>`;
  }
  const today = dateStr();
  const marker = (d, color, text) => d && d >= min && d <= max
    ? `<line x1="${x(d).toFixed(1)}" y1="${T - 8}" x2="${x(d).toFixed(1)}" y2="${H - B + 5}" stroke="${color}" stroke-width="1.5" stroke-dasharray="${text === '截止' ? '4 3' : 'none'}"/><text x="${(x(d) + 3).toFixed(1)}" y="${T - 10}" font-size="9" fill="${color}">${text}</text>` : '';
  const bars = rows.map((r, i) => {
    const y = T + i * RH + 6, bx = x(r.s), bw = Math.max(4, (idx(r.e) - idx(r.s) + 1) * dayW - 2);
    const c = STATUS_META[r.p.status]?.c || '#4f46e5';
    const label = r.p.title.length > 11 ? r.p.title.slice(0, 11) + '…' : r.p.title;
    return `<g data-act="gantt-task" data-id="${r.p.id}" style="cursor:pointer">
      <title>${esc(r.p.title)}｜${r.s} → ${r.e}｜${STATUS_META[r.p.status]?.t || ''}</title>
      <rect x="0" y="${y - 5}" width="${W}" height="${RH - 2}" fill="transparent"/>
      <text x="${L - 8}" y="${y + 9}" text-anchor="end" font-size="10" fill="${C.text}">${esc(label)}</text>
      <rect x="${bx.toFixed(1)}" y="${y}" width="${Math.min(bw, L + iw - bx).toFixed(1)}" height="13" rx="4" fill="${c}" opacity="0.9"/>
      <text x="${(bx + 5).toFixed(1)}" y="${y + 10}" font-size="9" fill="#fff">${r.s.slice(5)}→${r.e.slice(5)}</text>
    </g>`;
  }).join('');
  return `<div class="gantt-wrap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMin meet" style="stroke:none">${grid}${marker(today, '#4f46e5', '今天')}${marker(goal.deadline, '#e5484d', '截止')}${bars}<text x="2" y="${T + 8}" font-size="9" fill="${C.muted}">任务</text></svg></div>`;
}
function paintGoalDetail() {
  const g = state.goals.find(x => x.id === detailGoalId); if (!g) return;
  const tasks = state.plans.filter(p => p.goalId === g.id).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start || '').localeCompare(b.start || ''));
  const p = goalPct(g), doneN = tasks.filter(t => t.status === 'done').length;
  const body = `<div class="detail-summary">
      <div><span>当前进度</span><strong style="color:${goalColor(p)}">${g.current || 0} / ${g.target}${esc(g.unit || '')} · ${p}%</strong></div>
      <div><span>关联任务</span><strong>${tasks.length} 条 · 已完成 ${doneN}</strong></div>
      <div><span>截止日期</span><strong>${g.deadline ? fmtDate(g.deadline) : '未设置'}</strong></div>
    </div>
    <div class="detail-section-title">任务时间线 <small>点色条可编辑任务</small></div>
    ${goalGantt(tasks, g)}
    <div class="detail-section-title">任务明细</div>
    <div class="task-list detail-task-list">${tasks.length ? tasks.map(t => taskItem(t, true, false, `<span>· 贡献 +${t.goalValue || 0}</span>`)).join('') : empty('i-check-square', '还没有关联任务')}</div>`;
  const foot = `<button class="btn ghost" data-act="goal-decompose" data-id="${g.id}">重新分解</button><button class="btn primary" data-act="goal-add-task" data-id="${g.id}">+ 添加关联任务</button>`;
  openInfoModal('目标明细 · ' + g.title, body, foot, 'detail-modal');
}
function goalDetail(id) { detailGoalId = id; detailReturn = false; paintGoalDetail(); }
function goalModal(item) {
  const g = item || { title: '', category: '', target: 100, current: 0, unit: '', deadline: '', note: '' };
  openModal(item ? '编辑目标' : '新建目标', `
    ${fInput('目标名称', 'title', g.title, 'text', 'placeholder="例如：完成 50 篇文章" required')}
    <div class="form-grid">
      ${fInput('分类', 'category', g.category, 'text', 'placeholder="工作 / 成长 / 健康"')}
      ${fInput('截止日期', 'deadline', g.deadline, 'date')}
      ${fInput('目标值', 'target', g.target, 'number', 'min="1" required')}
      ${fInput('当前值', 'current', g.current, 'number', 'min="0"')}
    </div>
    ${fInput('单位', 'unit', g.unit, 'text', 'placeholder="篇 / 元 / 次 / %"')}
    <div class="form-row"><label>备注</label><textarea name="note" placeholder="为什么这个目标重要？">${esc(g.note || '')}</textarea></div>
    <div class="form-row"><label class="check-line"><input type="checkbox" name="doDecompose"> 自动分解为可执行的任务</label></div>
    ${decomposeForm()}
  `, () => {
    const f = readForm();
    if (!f.title || !(Number(f.target) > 0)) { toast('请填写名称和目标值', 'err'); return false; }
    const obj = { id: item ? item.id : uid(), title: f.title, category: f.category, target: Number(f.target), current: Math.max(0, Number(f.current) || 0), unit: f.unit, deadline: f.deadline, note: f.note };
    if (item) state.goals = state.goals.map(x => x.id === item.id ? obj : x); else state.goals.push(obj);
    let extra = '';
    if (f.doDecompose && Number(obj.target) > Number(obj.current || 0)) {
      extra = `，已分解 ${createDecomposedTasks(obj, f.decomposeUnit, f.decomposeCount)} 条任务`;
    }
    commit(); toast((item ? '目标已更新' : '目标已创建') + extra, 'ok');
  });
}
function incrementGoal(id) {
  const g = state.goals.find(x => x.id === id); if (!g) return;
  openModal('更新进度 · ' + g.title, `
    ${fInput('本次增加', 'amount', Math.max(1, Math.round(g.target / 10)), 'number', 'min="1"')}
    <div class="form-hint">当前 ${g.current} / ${g.target}${esc(g.unit || '')}</div>
    ${fInput('或直接设为', 'current', g.current, 'number', 'min="0"')}
  `, () => {
    const f = readForm();
    const val = Number(f.current);
    g.current = Number.isFinite(val) && f.current !== '' ? Math.max(0, val) : g.current + (Number(f.amount) || 1);
    commit(); toast('进度已更新', 'ok');
  }, '更新');
}

/* ============ 计划任务 · 日历 / 列表 / 分析 ============ */
let planMode = 'calendar', todoRange = 'today';
/* 任务类型过滤：周一至周五 8:30-16:30 默认只看「工作」类型，其余时间/周末默认全部；手动选择按当天记住，隔天回归默认 */
const TYPE_FILTER_KEY = 'wb-type-filter-v1';
function isWorkHoursNow() {
  const now = new Date(), day = now.getDay();
  if (day < 1 || day > 5) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins >= 8 * 60 + 30 && mins <= 16 * 60 + 30;
}
function typeFilterOptions() { return [['all', '全部'], ...Object.entries(PLAN_TYPE_META).map(([k, v]) => [k, v.label])]; }
function storedTypeFilter() {
  try {
    const s = JSON.parse(localStorage.getItem(TYPE_FILTER_KEY) || 'null');
    if (s && s.date === dateStr() && (s.value === 'all' || PLAN_TYPE_META[s.value])) return s.value;
  } catch (e) {}
  return null;
}
let typeFilter = storedTypeFilter() || (isWorkHoursNow() ? 'work' : 'all');
function matchTypeFilter(p) { return typeFilter === 'all' || (p.category || 'work') === typeFilter; }
function renderTypeFilterChips() {
  const el = $('#type-filter'); if (!el) return;
  el.innerHTML = typeFilterOptions().map(([k, l]) => `<button class="type-chip ${typeFilter === k ? 'active' : ''}" data-act="type-filter" data-value="${k}">${l}</button>`).join('');
}
/* 首页类型过滤：自定义下拉，避免原生 select 弹层在部分容器里被裁切/空白 */
function renderDashTypeSelect() {
  const label = $('#dash-type-label'), menu = $('#dash-type-menu');
  if (!label || !menu) return;
  const cur = typeFilterOptions().find(([k]) => k === typeFilter);
  label.textContent = cur ? cur[1] : '全部';
  menu.innerHTML = typeFilterOptions().map(([k, l]) => `<button type="button" class="type-select-item ${typeFilter === k ? 'active' : ''}" data-act="type-filter" data-value="${k}">${l}</button>`).join('');
}
function closeDashTypeMenu() { $('#dash-type-menu')?.classList.remove('open'); }
function setTypeFilter(v) {
  typeFilter = v;
  closeDashTypeMenu();
  try { localStorage.setItem(TYPE_FILTER_KEY, JSON.stringify({ date: dateStr(), value: v })); } catch (e) {}
  renderTypeFilterChips(); renderDashboard(); renderPlans();
}
function setPlanMode(mode, opts = {}) {
  if (!['calendar', 'analytics', 'todo'].includes(mode)) return;
  if (!opts.skipHistory && activeViewName() === 'plans' && planMode !== mode) pushNavState();
  planMode = mode;
  renderPlans();
}
function goBackPage() {
  while (viewHistory.length) {
    const prev = viewHistory.pop();
    if (!prev || !VIEW_META[prev.view]) continue;
    if (prev.view !== activeViewName()) switchView(prev.view, { skipHistory: true });
    if (prev.view === 'plans' && prev.planMode !== planMode) setPlanMode(prev.planMode, { skipHistory: true });
    return true;
  }
  return false;
}
let calCursor = new Date(), calSelected = dateStr(), calExpanded = new Set(), calView = 'week';
/* 周视图顶部跨天/全天条：默认折叠成一行，避免挤占当日时间轴；'0'=展开 */
let wkAlldayFolded = (() => { try { return localStorage.getItem('wb-wk-allday-folded') !== '0'; } catch (e) { return true; } })();
const STATUS_META = { todo: { t: '待办', c: '#4f46e5' }, doing: { t: '进行中', c: '#0aa7cf' }, paused: { t: '暂停', c: '#f59e0b' }, done: { t: '完成', c: '#10b981' } };
/* 跨天任务：在 [date, endDate] 区间内的每一天都显示 */
function taskEnd(p) { return (p?.endDate && p.endDate >= p.date) ? p.endDate : (p?.date || ''); }
function taskOnDate(p, ds) { return !!p?.date && ds >= p.date && ds <= taskEnd(p); }

/* ---- 完成评价：计划截止时刻 vs 实际完成时刻 ---- */
/* 计划截止：优先结束日期+结束时间；无结束时间则用 开始时间+估时；都没有则按结束当天 18:00 */
function plannedDueAt(p) {
  if (!p || !p.date) return null;
  const day = taskEnd(p);
  let end = p.end || '';
  if (!end && p.start && p.estimate) end = clockPlus(p.start, p.estimate);
  if (!/^\d{1,2}:\d{2}$/.test(end)) end = '18:00';
  const [hh, mm] = end.split(':').map(Number);
  const d = parseDate(day);
  if (isNaN(d.getTime())) return null;
  d.setHours(hh, mm, 0, 0);
  return d.getTime();
}
function fmtDur(m) {
  m = Math.abs(Math.round(m));
  if (m < 60) return m + ' 分钟';
  if (m < 1440) return (m / 60).toFixed(1) + ' 小时';
  return (m / 1440).toFixed(1) + ' 天';
}
function completionVerdict(p) {
  if (!p || p.status !== 'done' || !p.completedAt) return null;
  const due = plannedDueAt(p);
  if (due === null) return null;
  const diff = Math.round((p.completedAt - due) / 60000); // 分钟：负=提前
  let key, label, color;
  if (diff <= -30) { key = 'early'; label = '提前 ' + fmtDur(diff); color = 'var(--success)'; }
  else if (diff <= 30) { key = 'ontime'; label = '准时完成'; color = 'var(--primary)'; }
  else if (diff < 1440) { key = 'late'; label = '延期 ' + fmtDur(diff); color = 'var(--warn)'; }
  else { key = 'overdue'; label = '逾期 ' + Math.round(diff / 1440) + ' 天'; color = 'var(--danger)'; }
  return { key, label, color, diff };
}

/* 待办紧要程度：优先级 + 逾期天数 → 四档颜色（红/橙/黄/蓝） */
const URGENCY = {
  critical: { label: '紧急', color: '#ef4444', rank: 4 },
  urgent:   { label: '较急', color: '#f97316', rank: 3 },
  warn:     { label: '留意', color: '#f59e0b', rank: 2 },
  normal:   { label: '常规', color: '#6366f1', rank: 1 }
};
function taskUrgency(p) {
  if (!p || p.status === 'done') return null;
  const today = parseDate(dateStr());
  const due = taskEnd(p) ? parseDate(taskEnd(p)) : today;
  const days = Math.round((today - due) / 86400000); // >0 逾期天数，<0 未到期
  const pw = { high: 3, medium: 2, low: 1 }[p.priority] || 2;
  let level;
  if (days >= 3 || (days >= 1 && pw === 3)) level = 'critical';
  else if (days >= 1 || (days === 0 && pw === 3)) level = 'urgent';
  else if (days === 0 && pw >= 2) level = 'warn';
  else level = 'normal';
  const u = URGENCY[level];
  const tag = days > 0 ? `逾期 ${days} 天` : days === 0 ? u.label : `${-days} 天后`;
  return { level, ...u, days, tag, score: u.rank * 10 + Math.min(days > 0 ? days : 0, 9) };
}

function weekRange(d = new Date()) {
  const day = d.getDay(), off = day === 0 ? -6 : 1 - day;
  const mon = new Date(d); mon.setDate(d.getDate() + off);
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  return [dateStr(mon), dateStr(sun), mon];
}
function tasksForRange(range) {
  const today = dateStr();
  const [ms, es] = weekRange();
  return state.plans.filter(p => {
    if (range === 'today') return taskOnDate(p, today) && p.status !== 'done';
    if (range === 'week') return !!p.date && p.date <= es && taskEnd(p) >= ms && p.status !== 'done';
    if (range === 'done') return p.status === 'done';
    return true;
  });
}
/* 任务完成 / 撤销时同步关联目标进度 */
function applyGoalDelta(p, sign) {
  if (!p?.goalId || !p.goalValue) return;
  const g = state.goals.find(x => x.id === p.goalId); if (!g) return;
  const val = (Number(g.current) || 0) + sign * (Number(p.goalValue) || 0);
  g.current = Math.max(0, Math.min(Number(g.target) || Infinity, val));
}
/* 无限重复：完成当前实例后自动生成下一周期 */
function rollForever(p) {
  const rule = p?.repeatRule;
  if (!rule || !rule.forever || rule.type === 'none') return;
  const base = p.date || dateStr();
  const nextDate = nextOccurrence(base, rule, 1);
  if (state.plans.some(x => x.seriesId === p.seriesId && x.date === nextDate)) return;
  const span = taskEnd(p) && p.date ? Math.max(0, Math.round((parseDate(taskEnd(p)) - parseDate(p.date)) / 86400000)) : 0;
  state.plans.push({ ...p, id: uid(), date: nextDate, endDate: addDays(nextDate, span), status: 'todo', completedAt: null, createdAt: Date.now(), subtasks: cloneSubtasks(p.subtasks, p.date, nextDate) });
}
function setTaskStatus(id, status) {
  const p = state.plans.find(x => x.id === id); if (!p) return;
  const prev = p.status;
  p.status = status;
  p.completedAt = status === 'done' ? Date.now() : null;
  if (prev === 'done' && status !== 'done') applyGoalDelta(p, -1);
  if (prev !== 'done' && status === 'done') { applyGoalDelta(p, 1); rollForever(p); }
  commit();
  let msg = status === 'doing' ? '已开始，加油' : status === 'paused' ? '任务已暂停' : '任务已恢复';
  if (status === 'done') {
    const v = completionVerdict(p);
    const t = p.completedAt ? new Date(p.completedAt).toTimeString().slice(0, 5) : '';
    msg = v ? `${t} 完成 · ${v.label}` : (t ? `${t} 完成，漂亮` : '完成一项，漂亮');
  }
  toast(msg, 'ok');
}
/* ---- 子任务：进度统计、重复实例日期平移 ---- */
function subtaskStats(p) {
  const list = Array.isArray(p?.subtasks) ? p.subtasks : [];
  const done = list.filter(s => s.status === 'done').length;
  return { total: list.length, done, pct: list.length ? Math.round(done / list.length * 100) : 0 };
}
function subtaskText(p) {
  const s = subtaskStats(p);
  return s.total ? `子任务 ${s.done}/${s.total}` : '';
}
function cloneSubtasks(list, fromDate, toDate, oldList) {
  if (!Array.isArray(list) || !list.length) return [];
  const delta = (fromDate && toDate) ? Math.round((parseDate(toDate) - parseDate(fromDate)) / 86400000) : 0;
  return list.map((s, i) => {
    const old = Array.isArray(oldList) ? oldList[i] : null;
    return {
      ...s, id: old?.id || uid(),
      date: s.date ? addDays(s.date, delta) : '',
      endDate: (s.endDate || s.date) ? addDays(s.endDate || s.date, delta) : '',
      status: old ? (['todo', 'doing', 'paused', 'done'].includes(old.status) ? old.status : 'todo') : 'todo',
      completedAt: old?.completedAt || null,
      createdAt: old?.createdAt || Date.now()
    };
  });
}
function taskItem(p, showDate = true, showUrgency = false, extraMeta = '') {
  const pr = PRIO[p.priority] || PRIO.medium;
  const ug = showUrgency ? taskUrgency(p) : null;
  const nextAct = p.status === 'doing' ? 'pause' : 'doing';
  const nextIcon = nextAct === 'pause' ? 'i-pause' : 'i-play';
  const nextTitle = p.status === 'doing' ? '暂停任务' : p.status === 'paused' ? '恢复并进行中' : '标记进行中';
  return `<div class="task-item ${p.status === 'done' ? 'done' : ''} ${p.status === 'paused' ? 'paused' : ''} ${p.status === 'doing' ? 'doing' : ''} ${ug ? 'urgency-' + ug.level : ''}" data-id="${p.id}">
    <button class="task-check" data-act="toggle" data-id="${p.id}" title="${p.status === 'done' ? '恢复为待办' : '标记完成'}"><svg><use href="#i-check-square"/></svg></button>
    <div class="task-body"><div class="task-title">${ug && ug.days >= 1 ? `<span class="urgency-badge" style="background:${ug.color}">${esc(ug.tag)}</span>` : ''}${esc(p.title)}</div>
      <div class="task-meta"><span class="prio-dot" style="background:${pr.c}"></span><span style="color:${pr.c}">${pr.t}优先级</span>
      <span class="plan-type-tag" style="color:${(PLAN_TYPE_META[p.category] || PLAN_TYPE_META.work).c}">· ${planTypeLabel(p.category)}</span>
      ${ug ? `<span class="urgency-label" style="color:${ug.color}">· ${ug.tag}</span>` : ''}
      ${p.status === 'doing' ? '<span style="color:#0aa7cf;font-weight:600">· 进行中</span>' : ''}
      ${p.status === 'paused' ? '<span style="color:var(--warn)">· 已暂停</span>' : ''}
      ${(p.start || p.end) ? `<span>· ${p.endDate && p.date && p.endDate !== p.date ? esc(p.date) + '→' + esc(p.endDate) + ' ' : ''}${esc(p.start || '')}${p.end ? '–' + esc(p.end) : ''}</span>` : ''}
      ${(!p.start && !p.end && p.endDate && p.date && p.endDate !== p.date) ? `<span>· ${esc(p.date)}→${esc(p.endDate)}</span>` : ''}
      ${p.repeatRule && p.repeatRule.type !== 'none' ? `<span class="repeat-tag" title="${esc(repeatSummary(p.repeatRule))}">· ${esc(repeatSummary(p.repeatRule))}</span>` : ''}
      ${p.status === 'done' && p.completedAt ? (() => { const v = completionVerdict(p); const t = new Date(p.completedAt).toTimeString().slice(0, 5); return `<span class="done-verdict" style="color:${v ? v.color : 'var(--muted)'}">· ${t} 完成${v ? ' · ' + v.label : ''}</span>`; })() : ''}
      ${p.estimate ? `<span>· ${p.estimate} 分钟</span>` : ''}
      ${subtaskStats(p).total ? `<span class="subtask-progress-mini" title="子任务 ${subtaskStats(p).done}/${subtaskStats(p).total} 完成"><span style="width:${subtaskStats(p).pct}%"></span></span><span>· ${subtaskText(p)}</span>` : ''}
      ${showDate ? `<span>· ${fmtDate(p.date)}</span>` : ''}${p.goalId ? '<span>· 关联目标</span>' : ''}${extraMeta}</div></div>
    <div class="task-actions">
      ${p.status !== 'done' ? `<button class="icon-btn" data-act="${nextAct}" data-id="${p.id}" title="${nextTitle}"><svg><use href="#${nextIcon}"/></svg></button>` : ''}
      <button class="icon-btn" data-act="edit" data-id="${p.id}" title="编辑"><svg><use href="#i-edit"/></svg></button>
      <button class="icon-btn" data-act="del" data-id="${p.id}" title="删除"><svg><use href="#i-trash"/></svg></button>
    </div></div>`;
}
/* ---- 待办清单：默认当日未完成，逾期按紧要程度分色 ---- */
function renderTodoList() {
  const today = dateStr();
  const undone = state.plans.filter(p => p.status !== 'done' && matchTypeFilter(p));
  const overdue = undone.filter(p => taskEnd(p) && taskEnd(p) < today);
  const todayList = undone.filter(p => taskOnDate(p, today) || !p.date);
  let list;
  if (todoRange === 'today') list = undone.filter(p => !p.date || taskEnd(p) < today || taskOnDate(p, today)); // 当日 + 跨天 + 逾期
  else if (todoRange === 'overdue') list = overdue;
  else if (todoRange === 'week') list = tasksForRange('week').filter(matchTypeFilter);
  else if (todoRange === 'done') list = state.plans.filter(p => p.status === 'done' && matchTypeFilter(p));
  else list = undone;
  if (todoRange === 'done') list = list.slice().sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  else if (todoRange === 'week') list = list.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start || '99:99').localeCompare(b.start || '99:99'));
  else list = list.map(p => ({ p, ug: taskUrgency(p) }))
    .sort((a, b) => (b.ug?.score || 0) - (a.ug?.score || 0) || (a.p.date || '').localeCompare(b.p.date || '') || (a.p.start || '99:99').localeCompare(b.p.start || '99:99'))
    .map(x => x.p);

  // 顶部概要条
  const todayDone = state.plans.filter(p => (taskOnDate(p, today) || !p.date) && p.status === 'done' && matchTypeFilter(p)).length;
  const urgentN = list.filter(p => { const l = taskUrgency(p)?.level; return l === 'critical' || l === 'urgent'; }).length;
  $('#todo-summary').innerHTML = `
    <div class="todo-stat"><span class="todo-stat-num">${todayList.length}</span><span class="todo-stat-label">今日待办</span></div>
    <div class="todo-stat"><span class="todo-stat-num" style="color:var(--danger)">${overdue.length}</span><span class="todo-stat-label">逾期未完成</span></div>
    <div class="todo-stat"><span class="todo-stat-num" style="color:var(--success)">${todayDone}</span><span class="todo-stat-label">今日已完成</span></div>
    <div class="todo-stat"><span class="todo-stat-num" style="color:${urgentN ? 'var(--warn)' : 'var(--text-2)'}">${urgentN}</span><span class="todo-stat-label">需优先处理</span></div>`;

  const groups = { critical: '紧急处理', urgent: '尽快处理', warn: '今日留意', normal: '常规安排' };
  let html = '';
  if (!list.length) {
    html = empty('i-check-square', todoRange === 'overdue' ? '没有逾期任务，节奏很稳' : todoRange === 'today' ? '今天的待办都清空了' : todoRange === 'done' ? '还没有已完成的任务' : '目前没有待办任务');
  } else if (todoRange === 'overdue') {
    html = list.map(p => taskItem(p, true, true)).join('');
  } else if (todoRange === 'done') {
    html = list.map(p => taskItem(p, true)).join('');
  } else if (todoRange === 'week') {
    let last = '';
    list.forEach(p => {
      const key = p.date || '未设日期';
      if (key !== last) { last = key; html += `<div class="todo-group-title level-normal">${key === dateStr() ? '今天 · ' : ''}${fmtDate(key)} <span>${list.filter(x => (x.date || '未设日期') === key).length}</span></div>`; }
      html += taskItem(p, false, true);
    });
  } else {
    let lastLevel = '';
    list.forEach(p => {
      const lv = taskUrgency(p)?.level || 'normal';
      if (lv !== lastLevel) { lastLevel = lv; html += `<div class="todo-group-title level-${lv}">${groups[lv]} <span>${list.filter(x => (taskUrgency(x)?.level || 'normal') === lv).length}</span></div>`; }
      html += taskItem(p, todoRange !== 'today', true);
    });
  }
  $('#todo-list').innerHTML = html;
}
function calChip(p) {
  return `<div class="cal-chip ${p.status}" data-act="chip" data-id="${p.id}" draggable="true" title="${esc(p.title)}｜拖动可改期"><span class="chip-dot" style="background:${STATUS_META[p.status]?.c || '#4f46e5'}"></span><span class="chip-text">${p.start ? `<b>${esc(p.start)}${p.end ? '–' + esc(p.end) : ''}</b> ` : ''}${p.status === 'doing' ? '▶ ' : p.status === 'paused' ? '⏸ ' : p.status === 'done' ? '✓ ' : ''}${esc(p.title)}${p.repeatRule && p.repeatRule.type !== 'none' ? '<i class="chip-repeat">↻</i>' : ''}</span><span class="chip-ops">${p.status !== 'done' ? `<button data-act="toggle" data-id="${p.id}" title="完成" draggable="false">✓</button><button data-act="${p.status === 'doing' ? 'pause' : 'doing'}" data-id="${p.id}" title="${p.status === 'doing' ? '暂停' : '进行中'}" draggable="false">${p.status === 'doing' ? 'Ⅱ' : '▶'}</button>` : ''}<button data-act="del" data-id="${p.id}" title="删除" draggable="false">✕</button></span></div>`;
}
function renderCalendar() {
  $$('.cal-view-tab').forEach(b => b.classList.toggle('active', b.dataset.calView === calView));
  $('#cal-month').style.display = calView === 'month' ? '' : 'none';
  $('#cal-week').style.display = calView === 'week' ? '' : 'none';
  if (calView === 'week') renderWeek(); else renderMonth();
}
function renderMonth() {
  const y = calCursor.getFullYear(), m = calCursor.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const start = new Date(y, m, 1 - offset);
  const today = dateStr();
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const ds = dateStr(d);
    const list = state.plans.filter(p => taskOnDate(p, ds)).sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99') || (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0));
    const mins = list.filter(p => p.status !== 'done').reduce((s, p) => s + (p.estimate || 0), 0);
    const load = Math.min(100, Math.round(mins / 480 * 100));
    const level = load > 85 ? 'heavy' : load > 50 ? 'medium' : load > 0 ? 'light' : '';
    const expanded = calExpanded.has(ds), shown = expanded ? list : list.slice(0, 3);
    const chips = shown.map(calChip).join('');
    cells += `<div class="cal-cell ${d.getMonth() === m ? '' : 'outside'} ${ds === today ? 'today' : ''} ${ds === calSelected ? 'selected' : ''} ${level ? 'has-load' : ''} ${expanded ? 'expanded' : ''}" data-date="${ds}">
      <div class="cal-cell-head"><span class="cal-daynum">${d.getDate() === 1 ? `${d.getMonth() + 1}月1日` : d.getDate()}</span><button class="cal-add" data-act="cal-add" data-date="${ds}" title="添加待办">+</button></div>
      <div class="cal-chips">${chips}${list.length > 3 ? `<button class="cal-more" data-act="cal-more" data-date="${ds}">${expanded ? '收起 ▲' : '+' + (list.length - 3) + ' 项 ▼'}</button>` : ''}</div>
      ${mins ? `<div class="cal-load" title="预计负荷 ${mins} 分钟"><span class="${level}" style="width:${Math.max(8, load)}%"></span></div>` : ''}
    </div>`;
  }
  $('#cal-grid').innerHTML = `<div class="cal-weekdays">${['一', '二', '三', '四', '五', '六', '日'].map(w => `<span>周${w}</span>`).join('')}</div><div class="cal-cells">${cells}</div>`;
  $('#cal-title').textContent = `${y} 年 ${m + 1} 月`;
}

/* ---- 周视图（时间轴，参照飞书日历） ---- */
const WK_START = 7, WK_END = 23, WK_HOUR = 48;
function weekDates() {
  const d = new Date(calCursor.getFullYear(), calCursor.getMonth(), calCursor.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return dateStr(x); });
}
function wkMinutes(t) { const [h, m] = String(t || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function wkClock(min) { min = ((min % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
function wkDuration(p) { return Math.max(30, durationMin(p.start, p.end, p.date, p.endDate) || p.estimate || 30); }
function wkBlockDuration(p) { return Math.max(30, durationMin(p.start, p.end, p.date, p.endDate) || p.estimate || 30); }
function renderWeek() {
  if (taskTipEl) taskTipEl.classList.remove('show');
  const dates = weekDates(), a = parseDate(dates[0]), b = parseDate(dates[6]), today = dateStr();
  $('#cal-title').textContent = `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日 - ${b.getMonth() + 1}月${b.getDate()}日`;
  const height = (WK_END - WK_START) * WK_HOUR;
  const now = new Date(), nowTop = ((now.getHours() * 60 + now.getMinutes() - WK_START * 60) / 60) * WK_HOUR;
  const gutter = Array.from({ length: WK_END - WK_START + 1 }, (_, i) => `<span class="wk-hour" style="top:${i * WK_HOUR}px">${pad(WK_START + i)}:00</span>`).join('');
  const head = dates.map((ds, i) => { const d = parseDate(ds); return `<div class="wk-head-cell ${ds === today ? 'today' : ''}"><span>周${['一','二','三','四','五','六','日'][i]}</span><b>${d.getDate()}</b></div>`; }).join('');
  const allDayPlans = state.plans.filter(p => {
    const last = p.endDate || p.date;
    return last >= dates[0] && p.date <= dates[6] && (last > p.date || !p.start);
  }).sort((x, y) => x.date.localeCompare(y.date));
  const allDayRows = allDayPlans.map(p => {
    const last = p.endDate || p.date;
    const s = Math.max(0, dates.findIndex(d => d >= p.date));
    const idx = dates.findIndex(d => d > last);
    const e = Math.min(6, idx < 0 ? 6 : idx - 1);
    if (s > 6 || e < s) return '';
    const color = STATUS_META[p.status]?.c || '#4f46e5';
    const range = last > p.date ? `${p.date.slice(5).replace('-', '/')}–${last.slice(5).replace('-', '/')}` : fmtDate(p.date);
    return `<div class="wk-allday-row"><div class="wk-allday-bar ${p.status}" data-act="chip" data-id="${p.id}" style="grid-column:${s + 1}/${e + 2};--wk-color:${color}"><i></i><b>${esc(p.title)}</b><span>${range}</span><span class="wk-allday-ops"><button data-act="toggle" data-id="${p.id}" title="${p.status === 'done' ? '恢复为待办' : '标记完成'}" draggable="false">${p.status === 'done' ? '↺' : '✓'}</button><button data-act="edit" data-id="${p.id}" title="编辑" draggable="false">✎</button><button data-act="del" data-id="${p.id}" title="删除" draggable="false">✕</button></span></div></div>`;
  }).filter(Boolean).join('');
  // 跨天/全天条默认折叠为一行摘要，避免挤占当日时间轴
  const allDayN = allDayPlans.length;
  const foldBar = allDayN ? `<div class="wk-allday-fold ${wkAlldayFolded ? 'folded' : ''}" data-act="wk-allday-toggle"><span class="wk-fold-ico">${wkAlldayFolded ? '▸' : '▾'}</span><span class="wk-fold-text">跨天 / 全天 <b>${allDayN}</b> 项</span>${wkAlldayFolded ? `<span class="wk-fold-names">${allDayPlans.slice(0, 3).map(p => esc(p.title)).join('、')}${allDayN > 3 ? '…' : ''}</span>` : ''}<span class="wk-fold-tip">${wkAlldayFolded ? '点击展开' : '点击收起'}</span></div>` : '';
  const allDay = (foldBar + (wkAlldayFolded || !allDayN ? '' : allDayRows)) || '<div class="wk-allday-empty"></div>';
  const cols = dates.map(ds => {
    const list = state.plans.filter(p => taskOnDate(p, ds) && p.start && !(p.endDate && p.endDate > p.date))
      .map(p => { const s = wkMinutes(p.start); return { p, s, e: Math.min(WK_END * 60, s + wkBlockDuration(p)), untimed: false }; })
      .filter(x => x.s < WK_END * 60).sort((a, b2) => a.s - b2.s);
    const laneEnds = [];
    list.forEach(x => { let lane = 0; while (laneEnds[lane] && laneEnds[lane] > x.s) lane++; x.lane = lane; laneEnds[lane] = x.e; });
    const lanes = Math.max(1, ...list.map(x => x.lane + 1));
    const blocks = list.map(x => {
      const p = x.p, color = STATUS_META[p.status]?.c || '#4f46e5';
      const top = Math.max(0, (x.s - WK_START * 60) / 60 * WK_HOUR);
      const rawH = (Math.min(x.e, WK_END * 60) - x.s) / 60 * WK_HOUR - 2;
      // 短任务至少 38px，保证标题两行可读；时间行在空间不足时隐藏，明细走悬停卡
      const h = Math.max(38, rawH);
      const compact = rawH < 38;
      const time = x.untimed ? '未设时间' : esc(p.start || '') + (p.end ? '–' + esc(p.end) : '');
      return `<div class="wk-task ${p.status} ${x.untimed ? 'untimed' : ''} ${ds !== p.date ? 'cross' : ''} ${compact ? 'compact' : ''}" data-act="chip" data-id="${p.id}" draggable="true" style="top:${top}px;height:${h}px;left:calc(${x.lane * 100 / lanes}% + 2px);width:calc(${100 / lanes}% - 4px);--wk-color:${color}">
        <span class="wk-task-time">${time}</span><b>${p.status === 'done' ? '✓ ' : p.status === 'doing' ? '▶ ' : p.status === 'paused' ? '⏸ ' : ''}${esc(p.title)}</b>
        <span class="wk-task-ops"><button data-act="toggle" data-id="${p.id}" title="完成" draggable="false">✓</button><button data-act="edit" data-id="${p.id}" title="编辑" draggable="false">✎</button><button data-act="del" data-id="${p.id}" title="删除" draggable="false">✕</button></span>
      </div>`;
    }).join('');
    return `<div class="wk-col ${ds === today ? 'today' : ''}" data-date="${ds}" style="height:${height}px">${blocks}</div>`;
  }).join('');
  $('#week-grid').innerHTML = `<div class="week-head"><div class="wk-gutter-head">GMT+8</div>${head}</div>
    <div class="week-allday"><div class="wk-allday-label">全天 / 跨天</div><div class="wk-allday-rows">${allDay || '<div class="wk-allday-empty"></div>'}</div></div>
    <div class="week-scroll"><div class="week-body"><div class="wk-gutter" style="height:${height}px">${gutter}</div><div class="week-cols">${cols}</div>${dates.includes(today) ? `<div class="wk-now" style="top:${nowTop}px"><i></i></div>` : ''}</div></div>`;
}
function weekTimeFromPointer(e, col) {
  const r = col.getBoundingClientRect();
  const y = Math.max(0, e.clientY - r.top);
  const min = WK_START * 60 + Math.round(y / WK_HOUR * 60 / 15) * 15;
  return wkClock(Math.max(WK_START * 60, Math.min(WK_END * 60 - 15, min)));
}
/* ---- 任务悬停明细卡：周视图任务块 / 全天跨天条 ---- */
let taskTipEl = null;
function ensureTaskTip() {
  if (!taskTipEl) { taskTipEl = document.createElement('div'); taskTipEl.className = 'task-hover-card'; document.body.appendChild(taskTipEl); }
  return taskTipEl;
}
function taskTipHTML(p) {
  const c = STATUS_META[p.status]?.c || '#4f46e5';
  const st = STATUS_META[p.status]?.t || p.status;
  const dur = durationMin(p.start, p.end, p.date, p.endDate) || p.estimate || 0;
  const pri = ({ high: '高', medium: '中', low: '低' })[p.priority] || '中';
  const goal = state.goals.find(g => g.id === p.goalId);
  const dateLine = p.endDate && p.endDate !== p.date ? `${p.date} → ${p.endDate}` : p.date;
  const timeLine = (p.start || '未设时间') + (p.end ? '–' + p.end : '');
  const rows = [['时间', dateLine + '  ' + timeLine], ['时长', dur ? dur + ' 分钟' : '未设置'], ['类型', planTypeLabel(p.category)], ['状态', st], ['优先级', pri]];
  if (p.repeatRule && p.repeatRule.type !== 'none') rows.push(['重复', p.repeatRule.type]);
  if (subtaskStats(p).total) rows.push(['子任务', `${subtaskStats(p).done}/${subtaskStats(p).total}（${subtaskStats(p).pct}%）`]);
  if (goal) rows.push(['目标', goal.title]);
  if (p.note) rows.push(['备注', p.note]);
  return `<div class="thc-head" style="--c:${c}"><i></i><span>${esc(p.title)}</span></div>`
    + rows.map(([k, v]) => `<div class="thc-row"><span>${k}</span><b>${esc(String(v))}</b></div>`).join('')
    + `<div class="thc-foot">单击编辑 · 拖动可改期改时间</div>`;
}
function positionTaskTip(e) {
  if (!taskTipEl) return;
  const pad = 16, w = taskTipEl.offsetWidth, h = taskTipEl.offsetHeight;
  let x = e.clientX + pad, y = e.clientY + pad;
  if (x + w > window.innerWidth - 10) x = e.clientX - w - pad;
  if (y + h > window.innerHeight - 10) y = e.clientY - h - pad;
  taskTipEl.style.left = Math.max(8, x) + 'px';
  taskTipEl.style.top = Math.max(8, y) + 'px';
}
document.addEventListener('mouseover', e => {
  const el = e.target.closest('.wk-task,.wk-allday-bar');
  if (!el || !el.dataset.id) return;
  const p = state.plans.find(x => x.id === el.dataset.id);
  if (!p) return;
  const tip = ensureTaskTip();
  tip.innerHTML = taskTipHTML(p);
  tip.classList.add('show');
  positionTaskTip(e);
});
document.addEventListener('mousemove', e => {
  if (taskTipEl && taskTipEl.classList.contains('show')) positionTaskTip(e);
});
document.addEventListener('mouseout', e => {
  const el = e.target.closest('.wk-task,.wk-allday-bar');
  if (!el || !taskTipEl) return;
  if (el.contains(e.relatedTarget)) return;
  taskTipEl.classList.remove('show');
});
document.addEventListener('dragstart', e => {
  if (e.target.closest('.wk-task,.wk-allday-bar')) taskTipEl?.classList.remove('show');
});
function movePlanTo(p, date, start) {
  const dur = wkDuration(p), total = wkMinutes(start) + dur, days = Math.floor(total / 1440);
  p.date = date; p.start = start; p.endDate = days ? addDays(date, days) : date;
  if (p.end) p.end = wkClock(total); else p.estimate = dur;
}

/* ---- 日历内快速创建 / 拖拽改期 ---- */
function timeFromPointer(e, cell) {
  const r = cell.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  let half = Math.round((8 + 12 * ratio) * 2);
  half = Math.max(16, Math.min(40, half));
  return pad(Math.floor(half / 2)) + ':' + (half % 2 ? '30' : '00');
}
function removeQuickBox() { const b = $('.cal-quick-box'); if (b) b.remove(); }
function openQuickCreate(cell, date, time) {
  removeQuickBox();
  calSelected = date;
  renderCalendar();
  const target = $(`.cal-cell[data-date="${date}"]`, $('#cal-grid'));
  if (!target) return;
  const box = document.createElement('div');
  box.className = 'cal-quick-box';
  box.dataset.date = date; box.dataset.time = time;
  box.innerHTML = `<div class="cal-quick-head"><span class="cal-quick-time">${esc(time)} · ${esc(fmtDate(date))}</span><button data-act="quick-cancel" title="关闭">✕</button></div>
    <input class="cal-quick-input" type="text" placeholder="输入任务标题，回车创建">
    <div class="cal-quick-foot"><button class="text-btn" data-act="quick-detail">详细设置</button><span>Enter 创建 · Esc 取消</span></div>`;
  target.appendChild(box);
  $('.cal-quick-input', box).focus();
}
function quickCreate() {
  const box = $('.cal-quick-box'); if (!box) return;
  const input = $('.cal-quick-input', box), title = input.value.trim();
  if (!title) { input.focus(); return; }
  const date = box.dataset.date, start = box.dataset.time;
  state.plans.push({ id: uid(), title, date, start, priority: 'medium', category: 'work', estimate: 30, goalId: '', note: '', status: 'todo', completedAt: null, createdAt: Date.now() });
  removeQuickBox(); commit(); toast('已添加到 ' + fmtDate(date) + ' ' + start, 'ok');
}
function quickDetail() {
  const box = $('.cal-quick-box'); if (!box) return;
  const title = $('.cal-quick-input', box).value.trim();
  const date = box.dataset.date, start = box.dataset.time;
  removeQuickBox();
  planModal(null, date);
  setTimeout(() => { const t = $('[name=title]'); if (t) t.value = title; const s = $('[name=start]'); if (s) s.value = start; }, 60);
}
let dragTaskId = null;
function clearDragState() {
  dragTaskId = null;
  $$('.cal-cell.dragover,.wk-col.dragover').forEach(c => c.classList.remove('dragover'));
  $$('.cal-chip.dragging,.wk-task.dragging').forEach(c => c.classList.remove('dragging'));
}
document.addEventListener('dragstart', e => {
  const chip = e.target.closest('.cal-chip,.wk-task'); if (!chip) return;
  dragTaskId = chip.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragTaskId);
  chip.classList.add('dragging');
});
document.addEventListener('dragover', e => {
  const target = e.target.closest('.wk-col,.cal-cell');
  if (!target || !dragTaskId) return;
  e.preventDefault();
  $$('.cal-cell.dragover,.wk-col.dragover').forEach(c => { if (c !== target) c.classList.remove('dragover'); });
  target.classList.add('dragover');
});
document.addEventListener('dragleave', e => { const target = e.target.closest('.wk-col,.cal-cell'); if (target) target.classList.remove('dragover'); });
document.addEventListener('drop', e => {
  const target = e.target.closest('.wk-col,.cal-cell');
  if (!target || !dragTaskId) return;
  e.preventDefault();
  const p = state.plans.find(x => x.id === dragTaskId);
  if (p) {
    if (target.classList.contains('wk-col')) {
      const start = weekTimeFromPointer(e, target);
      movePlanTo(p, target.dataset.date, start);
      commit(); toast('已调整到 ' + fmtDate(p.date) + ' ' + p.start, 'ok');
    } else if (p.date !== target.dataset.date) {
      p.date = target.dataset.date;
      if (p.endDate && p.endDate < p.date) p.endDate = p.date;
      commit(); toast('已改期到 ' + fmtDate(p.date), 'ok');
    }
  }
  clearDragState();
});
document.addEventListener('dragend', clearDragState);

/* ---- 图形分析（纯 SVG，无依赖） ---- */
function svgBars(labels, series, opts = {}) {
  const W = 640, H = 190, pad = { l: 34, r: 12, t: 14, b: 28 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const max = Math.max(1, ...series.flatMap(s => s.data));
  const step = iw / labels.length, bw = Math.min(30, step * 0.62);
  const colors = opts.colors || ['#10b981', '#4f46e5', '#f59e0b'];
  let bars = '';
  labels.forEach((label, i) => {
    let acc = 0;
    series.forEach((s, si) => {
      const v = s.data[i] || 0;
      const h = v / max * ih;
      const x = pad.l + i * step + (step - bw) / 2;
      const y = pad.t + ih - acc - h;
      if (v > 0) bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${colors[si % colors.length]}"><title>${esc(label)} ${esc(s.name)} ${v}</title></rect>`;
      acc += h;
    });
    bars += `<text x="${(pad.l + i * step + step / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#94a3b8">${esc(label)}</text>`;
  });
  const grid = [0, .5, 1].map(p => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + ih * p}" y2="${pad.t + ih * p}" stroke="#e8edf5" stroke-dasharray="3 3"/><text x="${pad.l - 7}" y="${pad.t + ih * p + 3}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(max * (1 - p))}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${grid}${bars}</svg><div class="chart-legend">${series.map((s, i) => `<span><i style="background:${colors[i % colors.length]}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}
function svgLine(values, labels) {
  const W = 640, H = 170, pad = { l: 30, r: 12, t: 12, b: 26 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => ({ x: pad.l + i * iw / (values.length - 1), y: pad.t + ih - v / max * ih }));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = line + ` L${pts[pts.length - 1].x.toFixed(1)},${pad.t + ih} L${pts[0].x.toFixed(1)},${pad.t + ih} Z`;
  const dots = pts.map((p, i) => values[i] ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="#4f46e5"><title>${esc(labels[i])} 完成 ${values[i]} 项</title></circle>` : '').join('');
  const grid = [0, .5, 1].map(p => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + ih * p}" y2="${pad.t + ih * p}" stroke="#e8edf5" stroke-dasharray="3 3"/><text x="${pad.l - 6}" y="${pad.t + ih * p + 3}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(max * (1 - p))}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f46e5" stop-opacity=".22"/><stop offset="1" stop-color="#4f46e5" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#areaGrad)"/><path d="${line}" fill="none" stroke="#4f46e5" stroke-width="2.5" stroke-linejoin="round"/>${dots}${labels.map((l, i) => i % 2 === 0 ? `<text x="${pts[i].x.toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10" fill="#94a3b8">${esc(l)}</text>` : '').join('')}</svg>`;
}
function svgDonut(done, total) {
  const pct = total ? Math.round(done / total * 100) : 0, C = 2 * Math.PI * 52;
  return `<div class="donut-wrap"><svg viewBox="0 0 140 140"><circle cx="70" cy="70" r="52" fill="none" stroke="#eef2f7" stroke-width="13"/><circle cx="70" cy="70" r="52" fill="none" stroke="#10b981" stroke-width="13" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}" transform="rotate(-90 70 70)"/></svg><div class="donut-num"><strong>${pct}%</strong><span>完成率</span></div></div>
  <div class="donut-meta"><div><b>${done}</b><span>已完成</span></div><div><b>${total - done - state.plans.filter(p => p.status === 'paused').length}</b><span>进行中</span></div><div><b>${state.plans.filter(p => p.status === 'paused').length}</b><span>已暂停</span></div></div>`;
}
function renderAnalytics() {
  const [ms, es, mon] = weekRange();
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return dateStr(d); });
  const labels = days.map(d => { const dt = parseDate(d); return weekNames[dt.getDay()].replace('周', ''); });
  const byStatus = s => days.map(d => state.plans.filter(p => taskOnDate(p, d) && p.status === s).length);
  const doneVals = days.map(d => state.plans.filter(p => p.completedAt && dateStr(new Date(p.completedAt)) === d).length);
  const trendDays = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return dateStr(d); });
  const trendVals = trendDays.map(d => state.plans.filter(p => p.completedAt && dateStr(new Date(p.completedAt)) === d).length);
  const trendLabels = trendDays.map(d => { const dt = parseDate(d); return `${dt.getMonth() + 1}/${dt.getDate()}`; });
  const focusVals = days.map(d => Math.round(state.focus.sessions.filter(s => s.date === d).reduce((a, s) => a + (s.minutes || 0), 0) / 60 * 10) / 10);
  const totalEstimate = days.reduce((a, d) => a + state.plans.filter(p => taskOnDate(p, d) && p.status !== 'done').reduce((x, p) => x + (p.estimate || 0), 0), 0);
  $('#analytics').innerHTML = `
    <div class="analytics-top">
      <div class="card analytics-kpi"><span>本周任务</span><strong>${days.reduce((a, d) => a + state.plans.filter(p => taskOnDate(p, d)).length, 0)}</strong><small>项安排</small></div>
      <div class="card analytics-kpi"><span>本周完成</span><strong style="color:var(--success)">${days.reduce((a, d) => a + state.plans.filter(p => p.completedAt && dateStr(new Date(p.completedAt)) === d).length, 0)}</strong><small>项成果</small></div>
      <div class="card analytics-kpi"><span>预计投入</span><strong style="color:var(--warn)">${Math.round(totalEstimate / 6) / 10}</strong><small>小时</small></div>
      <div class="card analytics-kpi"><span>本周专注</span><strong style="color:var(--purple)">${Math.round(focusVals.reduce((a, b) => a + b, 0) * 10) / 10}</strong><small>小时</small></div>
    </div>
    <div class="analytics-grid">
      <div class="card chart-card span-7"><div class="card-head"><div><h3>本周负荷分布</h3><p>按状态拆分的每日任务量</p></div></div>${svgBars(labels, [{ name: '已完成', data: byStatus('done') }, { name: '进行中', data: byStatus('todo') }, { name: '已暂停', data: byStatus('paused') }])}</div>
      <div class="card chart-card span-5"><div class="card-head"><div><h3>整体完成率</h3><p>全部任务的最终结果</p></div></div>${svgDonut(state.plans.filter(p => p.status === 'done').length, state.plans.length)}</div>
      <div class="card chart-card span-7"><div class="card-head"><div><h3>近 14 天成果趋势</h3><p>每日完成任务数</p></div></div>${svgLine(trendVals, trendLabels)}</div>
      <div class="card chart-card span-5"><div class="card-head"><div><h3>专注投入</h3><p>本周每日专注小时数</p></div></div>${svgBars(labels, [{ name: '小时', data: focusVals }], { colors: ['#8b5cf6'] })}</div>
      <div class="card chart-card span-12"><div class="card-head"><div><h3>目标进度</h3><p>距离达成还有多远</p></div></div>${state.goals.length ? state.goals.map(g => `<div class="dash-goal"><span class="dash-goal-name">${esc(g.title)}</span>${goalBar(g)}<span class="dash-goal-val">${goalPct(g)}%</span></div>`).join('') : empty('i-target', '还没有目标数据')}</div>
    </div>`;
}
function renderPlans() {
  if (planMode === 'calendar') renderCalendar();
  else if (planMode === 'analytics') renderAnalytics();
  else renderTodoList();
  $$('.plan-mode').forEach(b => b.classList.toggle('active', b.dataset.planMode === planMode));
  $('#calendar-view').style.display = planMode === 'calendar' ? '' : 'none';
  $('#todo-view').style.display = planMode === 'todo' ? '' : 'none';
  $('#analytics').style.display = planMode === 'analytics' ? '' : 'none';
  const plansActive = $('#view-plans').classList.contains('active');
  document.body.classList.toggle('analytics-fit', planMode === 'analytics' && plansActive);
  document.body.classList.toggle('cal-fit', planMode === 'calendar' && plansActive);
  $('#nav-plan-count').textContent = state.plans.filter(p => p.status !== 'done').length;
}
/* ---- 重复规则引擎 ---- */
const REPEAT = {
  none: '不重复', daily: '每天', weekday: '每个工作日', weekly: '每周', monthly: '每月', yearly: '每年', custom: '自定义'
};
function durationMin(start, end, d1, d2) {
  if (!start || !end) return null;
  const [sh, sm] = start.split(':').map(Number), [eh, em] = end.split(':').map(Number);
  if ([sh, sm, eh, em].some(n => !Number.isFinite(n))) return null;
  let dayDiff = 0;
  if (d1 && d2 && d2 >= d1) dayDiff = Math.round((parseDate(d2) - parseDate(d1)) / 86400000) || 0;
  let d = (eh * 60 + em) - (sh * 60 + sm) + dayDiff * 1440;
  if (dayDiff === 0 && d < 0) d += 1440; // 同日跨午夜按次日处理
  return d > 0 ? d : null;
}
function addDays(ds, n) { const d = parseDate(ds); d.setDate(d.getDate() + (Number(n) || 0)); return dateStr(d); }
function nextOccurrence(base, rule, i) {
  const d = parseDate(base);
  if (rule.type === 'daily') d.setDate(d.getDate() + i);
  else if (rule.type === 'weekday') {
    let added = 0;
    while (added < i) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) added++; }
  } else if (rule.type === 'weekly') { const wk = rule.weekday === undefined ? d.getDay() : rule.weekday; const cur = d.getDay(); const delta = (wk - cur + 7) % 7; d.setDate(d.getDate() + delta + (i - 1) * 7 + (delta === 0 ? 7 : 0)); }
  else if (rule.type === 'monthly') { const target = rule.monthDay || d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + i); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(target, last)); }
  else if (rule.type === 'yearly') { const md = rule.monthDay || d.getDate(), mm = rule.month === undefined ? d.getMonth() : rule.month; d.setMonth(0); d.setDate(1); d.setFullYear(d.getFullYear() + i); d.setMonth(mm); const last = new Date(d.getFullYear(), mm + 1, 0).getDate(); d.setDate(Math.min(md, last)); }
  else if (rule.type === 'custom') { const n = Math.max(1, Number(rule.every) || 1); const unit = rule.unit || 'day'; if (unit === 'day') d.setDate(d.getDate() + n * i); else if (unit === 'week') d.setDate(d.getDate() + n * 7 * i); else if (unit === 'month') { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n * i); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); } }
  return dateStr(d);
}
function buildRepeatDates(base, rule) {
  if (!rule || rule.type === 'none') return [base];
  const until = rule.until || '';
  const count = Math.max(1, Math.min(Number(rule.count) || 10, 120));
  const out = [base];
  const maxDate = until ? parseDate(until) : null;
  for (let i = 1; i < count; i++) {
    const ds = nextOccurrence(base, rule, i);
    if (maxDate && parseDate(ds) > maxDate) break;
    out.push(ds);
  }
  return out;
}
/* ---- 重复任务：范围操作 ---- */
const SCOPE_LABEL = { one: '仅本次', after: '本次及之后', all: '整个系列' };
function seriesTasks(plan) {
  if (!plan || !plan.seriesId) return [];
  return state.plans.filter(x => x.seriesId === plan.seriesId)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0) || (a.start || '').localeCompare(b.start || ''));
}
function seriesScopeIds(plan, scope) {
  if (!plan?.seriesId || scope === 'one') return [plan.id];
  const all = seriesTasks(plan);
  if (!all.length) return [plan.id];
  const idx = Math.max(0, all.findIndex(x => x.id === plan.id));
  if (scope === 'all') return all.map(x => x.id);
  return all.slice(idx).map(x => x.id);
}
function applyPlanEditScope(item, obj, scope) {
  if (!item?.seriesId) { state.plans = state.plans.map(x => x.id === item.id ? obj : x); return; }
  const list = seriesTasks(item);
  const idx = Math.max(0, list.findIndex(x => x.id === item.id));
  const span = Math.round((parseDate(obj.endDate) - parseDate(obj.date)) / 86400000) || 0;
  const base = scope === 'all' ? (idx === 0 ? obj.date : (list[0]?.date || obj.date)) : obj.date;

  if (scope === 'one') {
    state.plans = state.plans.map(x => x.id === item.id ? obj : x);
    return;
  }
  if (obj.repeatRule.forever) {
    // 无限重复：只更新内容，保留各条自己的周期日期，不增删
    const ids = new Set(seriesScopeIds(item, scope));
    state.plans = state.plans.map(x => ids.has(x.id) ? {
      ...x, ...obj, id: x.id, date: x.date, endDate: x.endDate,
      subtasks: cloneSubtasks(obj.subtasks, obj.date, x.date, x.subtasks),
      status: x.id === item.id ? obj.status : x.status,
      completedAt: x.id === item.id ? obj.completedAt : x.completedAt,
      createdAt: x.createdAt, seriesId: obj.seriesId
    } : x);
    return;
  }
  if (obj.repeatRule.type === 'none') {
    // 取消重复：本次及之后 / 整个系列都只保留一条独立任务
    const ignored = new Set(seriesScopeIds(item, scope));
    state.plans = state.plans.filter(x => !ignored.has(x.id));
    state.plans.push({ ...obj, seriesId: null });
    return;
  }
  const targets = scope === 'all' ? list : list.slice(idx);
  const allDates = buildRepeatDates(base, obj.repeatRule);
  const dates = scope === 'after' ? allDates.slice(0, targets.length) : allDates;
  const touched = new Set(targets.map(x => x.id));
  const updated = dates.map((ds, i) => {
    const old = targets[i];
    const date = ds, endDate = addDays(ds, span);
    if (old) {
      return {
        ...old, ...obj, id: old.id, date, endDate,
        subtasks: old.id === item.id ? obj.subtasks : cloneSubtasks(obj.subtasks, obj.date, date, old.subtasks),
        status: old.id === item.id ? obj.status : (old.status || 'todo'),
        completedAt: old.id === item.id ? obj.completedAt : (old.completedAt || null),
        createdAt: old.createdAt || Date.now() + i, seriesId: obj.seriesId
      };
    }
    return { ...obj, id: uid(), date, endDate, status: 'todo', completedAt: null, createdAt: Date.now() + i, subtasks: cloneSubtasks(obj.subtasks, obj.date, date) };
  });
  const updatedMap = new Map(updated.map(x => [x.id, x]));
  const seen = new Set();
  state.plans = state.plans.map(x => {
    if (!touched.has(x.id)) return x;
    seen.add(x.id);
    return updatedMap.get(x.id) || x;
  }).filter(x => !touched.has(x.id) || updatedMap.has(x.id));
  state.plans.push(...updated.filter(x => !seen.has(x.id)));
}
function confirmDeleteScope(plan, onConfirm) {
  const list = seriesTasks(plan);
  const idx = Math.max(0, list.findIndex(x => x.id === plan.id));
  openModal('删除重复任务', `
    <div class="form-row"><label>选择删除范围</label>
      <div class="scope-options">
        <label class="scope-option"><input type="radio" name="delScope" value="one" checked><span><b>仅本次</b><small>${esc(plan.date || dateStr())} 这一条</small></span></label>
        <label class="scope-option"><input type="radio" name="delScope" value="after"><span><b>本次及之后</b><small>从 ${esc(plan.date || dateStr())} 起共 ${Math.max(1, list.length - idx)} 条</small></span></label>
        <label class="scope-option"><input type="radio" name="delScope" value="all"><span><b>整个系列</b><small>共 ${list.length} 条</small></span></label>
      </div>
    </div>
  `, () => {
    const scope = $('#modal-body input[name="delScope"]:checked')?.value || 'one';
    onConfirm(scope);
  }, '删除');
  $('#modal-submit')?.classList.add('danger');
}
/* 统一删除入口：支持重复任务范围选择，onDone 供弹窗内删除后回调 */
function deleteEntry(id, onDone) {
  const plan = state.plans.find(x => x.id === id);
  const remove = scope => {
    const ids = new Set(plan?.seriesId ? seriesScopeIds(plan, scope || 'one') : [id]);
    state.plans.filter(x => ids.has(x.id) && x.status === 'done').forEach(x => applyGoalDelta(x, -1));
    state.resources = state.resources.filter(x => x.id !== id);
    state.goals = state.goals.filter(x => x.id !== id);
    state.plans = state.plans.filter(x => !ids.has(x.id));
    state.countdowns = state.countdowns.filter(x => x.id !== id);
    commit(); toast(plan?.seriesId ? `已删除${SCOPE_LABEL[scope || 'one']}` : '已删除', 'ok');
    if (onDone) onDone();
  };
  if (plan && plan.seriesId) { confirmDeleteScope(plan, remove); return; }
  const label = state.countdowns.some(x => x.id === id) ? '倒计时' : '内容';
  if (!window.confirm('确定删除这条' + label + '吗？')) return;
  remove('one');
}
function repeatSummary(rule) {
  if (!rule || rule.type === 'none') return '';
  const w = ['日','一','二','三','四','五','六'];
  let text = '重复';
  if (rule.type === 'daily') text = '每天';
  else if (rule.type === 'weekday') text = '每个工作日';
  else if (rule.type === 'weekly') text = '每周' + w[rule.weekday];
  else if (rule.type === 'monthly') text = '每月' + rule.monthDay + '日';
  else if (rule.type === 'yearly') text = '每年' + ((rule.month || 0) + 1) + '月' + rule.monthDay + '日';
  else if (rule.type === 'custom') text = '每' + rule.every + ({ day: '天', week: '周', month: '月' }[rule.unit] || '天');
  return text + (rule.forever ? ' · 无限' : '');
}
function quickAddTask(date, time) { planModal(null, date, time); }
function nowClock(d = new Date()) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function clockPlus(base, mins) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(base || '') || [null, '0', '0'];
  const total = (Number(m[1]) * 60 + Number(m[2]) + (Number(mins) || 0) + 1440) % 1440;
  return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
}
function splitSubtaskText(raw) {
  const parts = String(raw || '').split(/\s*[|｜]\s*/);
  const title = (parts.shift() || '').trim();
  return { title, desc: parts.join(' | ').trim() };
}
function subtaskRawText(s) { return [s.title, s.desc].filter(Boolean).join(' | '); }
function newSubtask(preset) {
  const date = preset?.date || dateStr();
  const start = preset?.start || nowClock();
  return {
    id: uid(), title: '', desc: '',
    date, start, endDate: preset?.endDate || date, end: preset?.end || clockPlus(start, 30),
    status: 'todo', completedAt: null, createdAt: Date.now()
  };
}
function subtaskRowHTML(s, i) {
  const st = STATUS_META[s.status] || STATUS_META.todo;
  const done = s.status === 'done', doing = s.status === 'doing', paused = s.status === 'paused';
  const sid = s.id;
  return `<div class="subtask-row ${done ? 'done' : ''} ${doing ? 'doing' : ''} ${paused ? 'paused' : ''}" data-sub-id="${sid}">
    <span class="subtask-drag" title="拖动排序" draggable="true">⠿</span>
    <input type="checkbox" class="subtask-select" data-sub-select="${sid}" title="选择以批量删除">
    <span class="subtask-index">${i + 1}</span>
    <input type="text" class="subtask-text" data-sub-field="text" data-sub-id="${sid}" value="${esc(subtaskRawText(s))}" placeholder="子任务内容，可用 | 写描述">
    <span class="subtask-datetime">
      <input type="date" data-sub-field="date" data-sub-id="${sid}" value="${esc(s.date || '')}" title="开始日期">
      <input type="time" data-sub-field="start" data-sub-id="${sid}" value="${esc(s.start || '')}" title="开始时间">
    </span>
    <span class="subtask-sep">→</span>
    <span class="subtask-datetime">
      <input type="date" data-sub-field="endDate" data-sub-id="${sid}" value="${esc(s.endDate || s.date || '')}" title="结束日期">
      <input type="time" data-sub-field="end" data-sub-id="${sid}" value="${esc(s.end || '')}" title="结束时间">
    </span>
    <span class="subtask-dot" style="background:${st.c}" title="${st.t}"></span>
    <span class="subtask-actions">
      <button type="button" class="icon-btn subtask-act subtask-done" data-sub-act="toggle" data-sub-id="${sid}" title="${done ? '恢复为待办' : '标记完成'}"><svg><use href="#i-check-square"/></svg></button>
      <button type="button" class="icon-btn subtask-act subtask-doing" data-sub-act="doing" data-sub-id="${sid}" title="标记进行中"><svg><use href="#i-play"/></svg></button>
      <button type="button" class="icon-btn subtask-act subtask-pause" data-sub-act="pause" data-sub-id="${sid}" title="${paused ? '恢复进行中' : '暂停子任务'}"><svg><use href="#${paused ? 'i-play' : 'i-pause'}"/></svg></button>
      <button type="button" class="icon-btn subtask-act subtask-del" data-sub-act="del" data-sub-id="${sid}" title="删除子任务"><svg><use href="#i-trash"/></svg></button>
    </span>
  </div>`;
}
function renderSubtasks(preset) {
  const list = $('#subtask-list'); if (!list) return;
  list.classList.toggle('batch-mode', subtaskSelectMode);
  list.innerHTML = modalSubtasks.map(subtaskRowHTML).join('') || `<div class="subtask-empty">还没有子任务。在下方空白行输入内容，回车即可添加。</div>`;
  const allWrap = $('#subtask-select-all-wrap'); if (allWrap) allWrap.hidden = !subtaskSelectMode;
  const batchBtn = $('[data-sub-act="batch-delete"]'); if (batchBtn) batchBtn.hidden = subtaskSelectMode;
  const delBtn = $('[data-sub-act="delete-selected"]'); if (delBtn) delBtn.hidden = !subtaskSelectMode;
  const cancelBtn = $('[data-sub-act="cancel-select"]'); if (cancelBtn) cancelBtn.hidden = !subtaskSelectMode;
  const st = { total: modalSubtasks.length, done: modalSubtasks.filter(s => s.status === 'done').length };
  st.pct = st.total ? Math.round(st.done / st.total * 100) : 0;
  const sum = $('#subtask-summary'), fill = $('#subtask-bar-fill');
  if (sum) sum.textContent = st.total ? `${st.done} / ${st.total} 完成 · ${st.pct}%` : '未分解';
  if (fill) fill.style.width = st.pct + '%';
  if (fill) fill.style.background = st.pct >= 100 ? '#10b981' : st.pct >= 50 ? '#4f46e5' : '#f59e0b';
}
function quickAddSubtask() {
  const input = $('#subtask-quick-input'); if (!input) return;
  const raw = input.value.trim();
  if (!raw) { toast('请输入子任务内容', 'err'); input.focus(); return; }
  collectSubtasks(false);
  let added = 0;
  raw.split(/\r?\n/).map(x => x.trim()).filter(Boolean).forEach(line => {
    const { title, desc } = splitSubtaskText(line);
    if (!title) return;
    const s = newSubtask(); s.title = title; s.desc = desc;
    modalSubtasks.push(s); added++;
  });
  input.value = '';
  renderSubtasks();
  input.focus();
  if (added) toast(`已加入 ${added} 条子任务`, 'ok');
}
function collectSubtasks(dropEmpty = true) {
  const list = $('#subtask-list');
  if (!list) return modalSubtasks;
  const rows = Array.from(list.querySelectorAll('.subtask-row'));
  modalSubtasks = rows.map(row => {
    const id = row.dataset.subId;
    const old = modalSubtasks.find(s => s.id === id) || newSubtask();
    const next = { ...old };
    row.querySelectorAll('[data-sub-field]').forEach(el => {
      const key = el.dataset.subField;
      const value = el.value.trim ? el.value.trim() : el.value;
      if (key === 'text') {
        const parts = splitSubtaskText(value);
        next.title = parts.title; next.desc = parts.desc;
      } else next[key] = value;
    });
    if (next.status === 'done' && !next.completedAt) next.completedAt = Date.now();
    if (next.status !== 'done') next.completedAt = null;
    return next;
  });
  return dropEmpty ? modalSubtasks.filter(s => s.title.trim()) : modalSubtasks;
}
function planModal(item, presetDate, presetTime) {
  const now = new Date();
  const nowTime = pad(now.getHours()) + ':' + pad(now.getMinutes());
  const p = item || { title: '', date: presetDate || dateStr(), endDate: presetDate || dateStr(), start: presetTime || nowTime, end: '', priority: 'medium', category: 'work', estimate: 30, goalId: '', note: '', goalValue: 1 };
  modalSubtasks = Array.isArray(p.subtasks) ? p.subtasks.map(s => ({ ...s })) : [];
  subtaskSelectMode = false;
  const rule = p.repeatRule || { type: 'none', count: 10, until: '' };
  const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([v, t]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  openModal(item ? '编辑任务' : '新建任务', `
    ${fInput('任务内容', 'title', p.title, 'text', 'placeholder="要做的具体事情" required')}
    <div class="form-grid four">
      ${fInput('开始日期', 'date', p.date || '', 'date', 'id="plan-date"')}
      ${fInput('结束日期', 'endDate', p.endDate || p.date || '', 'date', 'id="plan-end-date"')}
      ${fInput('开始时间', 'start', p.start || '', 'time', 'id="plan-start"')}
      ${fInput('结束时间', 'end', p.end || '', 'time', 'id="plan-end"')}
      <div class="form-row"><label>自动时长（分钟）</label><input type="number" name="estimate" id="plan-estimate" value="${p.estimate || 0}" min="0" step="5"><span class="form-hint" id="duration-hint">${durationMin(p.start, p.end, p.date, p.endDate) ? '按起止日期时间自动计算，可手动修改' : '填写起止时间后自动计算'}</span></div>
      <div class="form-row"><label>优先级</label>${sel('priority', Object.entries(PRIO).map(([k, v]) => [k, v.t + '优先级']), p.priority)}</div>
      <div class="form-row"><label>任务类型</label>${sel('category', Object.entries(PLAN_TYPE_META).map(([k, v]) => [k, v.label]), p.category || 'work')}</div>
      <div class="form-row"><label>状态</label>${sel('status', Object.entries(STATUS_META).map(([k, v]) => [k, v.t]), p.status || 'todo')}</div>
      <div class="form-row"><label>关联目标</label>${sel('goalId', [['','不关联'],...state.goals.map(g => [g.id, g.title])], p.goalId)}</div>
    </div>
    <div class="plan-inline">
      <div class="form-row"><label>重复规则</label>${sel('repeatType', Object.entries(REPEAT).map(([k, v]) => [k, v]), rule.type)}</div>
      <label class="check-line"><input type="checkbox" name="forever" id="plan-forever" ${rule.forever || !p.date ? 'checked' : ''}> 无限重复</label>
      <span class="form-hint" id="forever-hint">日期留空自动开启，完成后生成下一周期</span>
    </div>
    <div class="repeat-opts" id="repeat-opts">
      <div class="form-grid four">
        <div class="form-row repeat-only" data-show="custom" style="display:none"><label>重复间隔</label><span class="inline-2"><input type="number" name="repeatEvery" min="1" max="90" value="${rule.every || 2}">${sel('repeatUnit', [['day','天'],['week','周'],['month','月']], rule.unit || 'day')}</span></div>
        <div class="form-row repeat-only" data-show="weekly" style="display:none"><label>星期几</label>${sel('repeatWeekday', [0,1,2,3,4,5,6].map(d => [d, '周' + ['日','一','二','三','四','五','六'][d]]), rule.weekday !== undefined ? rule.weekday : parseDate(p.date || dateStr()).getDay())}</div>
        <div class="form-row repeat-only" data-show="monthly,yearly" style="display:none"><label>每月几号</label><input type="number" name="repeatMonthDay" min="1" max="31" value="${rule.monthDay || parseDate(p.date || dateStr()).getDate()}"></div>
        <div class="form-row repeat-only" data-show="yearly" style="display:none"><label>月份</label>${sel('repeatMonth', Array.from({length:12},(_,i)=>[i,(i+1)+'月']), rule.month !== undefined ? rule.month : parseDate(p.date || dateStr()).getMonth())}</div>
        <div class="form-row repeat-only finite-only" data-show="daily,weekday,weekly,monthly,yearly,custom" style="display:${rule.type === 'none' ? 'none' : ''}"><label>重复次数</label><input type="number" name="repeatCount" min="1" max="120" value="${rule.count || 10}"></div>
        <div class="form-row repeat-only finite-only" data-show="daily,weekday,weekly,monthly,yearly,custom" style="display:${rule.type === 'none' ? 'none' : ''}"><label>截止日期（可选）</label><input type="date" name="repeatUntil" value="${rule.until || ''}"></div>
      </div>
    </div>
    <div class="form-grid two">
      <div class="form-row"><label>目标贡献值</label><input type="number" name="goalValue" min="0" step="1" value="${p.goalValue ?? 1}"></div>
      <div class="form-row"><label>备注</label><textarea name="note" placeholder="补充说明">${esc(p.note || '')}</textarea></div>
    </div>
    <div class="subtask-section">
      <div class="subtask-head">
        <div class="subtask-head-top"><b>子任务分解</b><span id="subtask-summary"></span><span class="subtask-head-spacer"></span>
          <label id="subtask-select-all-wrap" hidden><input type="checkbox" id="subtask-select-all"> 全选</label>
          <button type="button" class="btn ghost small" data-sub-act="add"><svg><use href="#i-plus"/></svg>添加子任务</button>
          <button type="button" class="btn ghost small" data-sub-act="batch-delete">批量删除</button>
          <button type="button" class="btn danger small" data-sub-act="delete-selected" hidden>删除选中</button>
          <button type="button" class="btn ghost small" data-sub-act="cancel-select" hidden>取消</button>
        </div>
        <div class="progress-line subtask-bar"><span id="subtask-bar-fill"></span></div>
        <div id="subtask-list" class="subtask-list"></div>
        <div class="subtask-quick-add"><input id="subtask-quick-input" type="text" placeholder="输入子任务，回车添加（可用 | 写描述）"><span class="subtask-enter">↵</span></div>
      </div>
    </div>
    ${item && item.seriesId ? `<div class="form-row scope-row"><label>修改范围（${esc(repeatSummary(rule))}）</label><select name="editScope">${Object.entries(SCOPE_LABEL).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select><span class="form-hint">「本次及之后」重排后续；「整个系列」重排全部；改为「不重复」则合并为单条。</span></div>` : ''}
  `, () => {
    const f = readForm();
    if (!f.title) { toast('请填写任务内容', 'err'); return false; }
    const subs = collectSubtasks();
    const type = f.repeatType || 'none';
    const forever = type !== 'none' && !!f.forever;
    const newRule = type === 'none' ? { type: 'none' } : {
      type, forever, count: forever ? 0 : (Number(f.repeatCount) || 10), until: forever ? '' : (f.repeatUntil || ''),
      every: Number(f.repeatEvery) || 2, unit: f.repeatUnit || 'day',
      weekday: f.repeatWeekday !== undefined ? Number(f.repeatWeekday) : undefined,
      monthDay: Number(f.repeatMonthDay) || parseDate(f.date || dateStr()).getDate(),
      month: f.repeatMonth !== undefined ? Number(f.repeatMonth) : undefined
    };
    const obj = {
      ...(item || {}), id: item ? item.id : uid(), title: f.title, date: f.date || dateStr(),
      endDate: f.endDate || f.date || dateStr(),
      start: f.start || '', end: f.end || '', priority: f.priority,
      category: PLAN_TYPE_META[f.category] ? f.category : 'work',
      subtasks: subs,
      estimate: Number(f.estimate) || 0, status: f.status, goalId: f.goalId, note: f.note,
      goalValue: Number(f.goalValue) || 0,
      repeatRule: newRule, seriesId: type !== 'none' ? (item?.seriesId || uid()) : null,
      completedAt: f.status === 'done' ? (item?.completedAt || Date.now()) : null,
      createdAt: item ? item.createdAt : Date.now()
    };
    if (item) {
      if (item.status !== obj.status) {
        if (item.status === 'done') applyGoalDelta(item, -1);
        if (obj.status === 'done') applyGoalDelta(obj, 1);
      }
      const scope = f.editScope || 'one';
      applyPlanEditScope(item, obj, scope);
    } else {
      const dates = forever ? [obj.date] : buildRepeatDates(obj.date, newRule);
      const series = uid();
      const span = Math.round((parseDate(obj.endDate) - parseDate(obj.date)) / 86400000) || 0;
      const tasks = dates.map((ds, i) => ({
        ...obj, id: i === 0 ? obj.id : uid(), date: ds, endDate: addDays(ds, span),
        seriesId: newRule.type === 'none' ? null : series,
        subtasks: i === 0 ? obj.subtasks : cloneSubtasks(obj.subtasks, obj.date, ds),
        createdAt: Date.now() + i
      }));
      state.plans.push(...tasks);
    }
    commit();
    toast(item ? `任务已更新（${SCOPE_LABEL[f.editScope || 'one']}）` : (forever ? '已创建无限重复任务' : newRule.type === 'none' ? '任务已添加' : `已创建 ${buildRepeatDates(obj.date, newRule).length} 条重复任务`), 'ok');
  }, '保存', 'plan-modal');
  renderSubtasks();
  // 编辑已有任务时，弹窗底部提供删除入口（支持重复任务范围）
  if (item) {
    const foot = $('#modal-foot');
    if (foot) {
      const del = document.createElement('button');
      del.className = 'btn ghost danger-text';
      del.dataset.act = 'modal-del';
      del.dataset.id = item.id;
      del.textContent = '删除任务';
      foot.insertBefore(del, foot.firstChild);
    }
  }
  // 表单联动：起止时间 → 自动时长；重复类型 → 显示对应选项
  const body = $('#modal-body');
  const startEl = body.querySelector('#plan-start'), endEl = body.querySelector('#plan-end');
  const dateEl = body.querySelector('#plan-date'), endDateEl = body.querySelector('#plan-end-date');
  const estEl = body.querySelector('#plan-estimate'), hintEl = body.querySelector('#duration-hint');
  const calc = () => {
    const d = durationMin(startEl?.value, endEl?.value, dateEl?.value, endDateEl?.value);
    if (d && estEl && !estEl.dataset.manual) { estEl.value = d; hintEl.textContent = `按起止日期时间自动计算 ${d} 分钟`; }
  };
  [startEl, endEl, dateEl, endDateEl].forEach(el => el?.addEventListener('change', calc));
  estEl?.addEventListener('input', () => { estEl.dataset.manual = '1'; if (hintEl) hintEl.textContent = '手动设置的时长'; });
  const typeEl = body.querySelector('[name="repeatType"]');
  const foreverEl = body.querySelector('#plan-forever');
  const repeatOpts = body.querySelector('#repeat-opts');
  const paintRepeat = () => {
    const t = typeEl?.value || 'none';
    if (repeatOpts) repeatOpts.style.display = t === 'none' ? 'none' : '';
    const infinite = !!foreverEl?.checked && t !== 'none';
    body.querySelectorAll('.repeat-only').forEach(el => {
      const show = (el.dataset.show || '').split(',').includes(t);
      el.style.display = show ? '' : 'none';
    });
    if (infinite) body.querySelectorAll('.finite-only').forEach(el => { el.style.display = 'none'; });
    const hint = body.querySelector('#forever-hint');
    if (hint) hint.textContent = infinite ? '无限重复已开启：从今天起按规则一直循环，每次完成自动生成下一周期。' : '日期留空会自动开启；不选重复规则时仍按今天创建单条任务。';
  };
  typeEl?.addEventListener('change', paintRepeat);
  foreverEl?.addEventListener('change', paintRepeat);
  dateEl?.addEventListener('change', () => { if (foreverEl) foreverEl.checked = !dateEl.value; paintRepeat(); });
  paintRepeat();
  calc();
}
/* ============ 倒计时 ============ */
function cdInfo(c) {
  const target = parseDate(c.date).getTime();
  const diff = target - Date.now();
  const past = diff < 0;
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86400000);
  const hours = Math.floor((abs % 86400000) / 3600000);
  const minutes = Math.floor((abs % 3600000) / 60000);
  return { past, days, hours, minutes, totalHours: Math.floor(abs / 3600000) };
}
function renderCountdowns() {
  const list = [...state.countdowns].sort((a, b) => a.date.localeCompare(b.date));
  $('#countdown-grid').innerHTML = list.length ? list.map(c => {
    const i = cdInfo(c);
    const color = c.color || CD_COLORS[0];
    return `<div class="cd-card ${i.past ? 'cd-past' : ''}" style="--cd-color:${color}">
      <div class="cd-card-top"><span class="cd-emoji-big">${esc(c.emoji || '🎯')}</span>
        <div style="display:flex;gap:2px">
          <button class="icon-btn" data-act="edit" data-id="${c.id}" title="编辑"><svg><use href="#i-edit"/></svg></button>
          <button class="icon-btn" data-act="del" data-id="${c.id}" title="删除"><svg><use href="#i-trash"/></svg></button>
        </div></div>
      <h4>${esc(c.title)}</h4><div class="cd-date-line">${fmtDate(c.date)}</div>
      <div class="cd-big-number">${i.days}<small>天</small></div>
      <div class="cd-card-foot"><span>${i.past ? `已过去 ${i.totalHours} 小时` : `还有 ${i.hours} 小时 ${i.minutes} 分`}</span><span>${c.note ? esc(c.note) : ''}</span></div>
    </div>`;
  }).join('') : empty('i-hourglass', '添加一个期待的日子，让时间变得具体');
}
function countdownModal(item) {
  const c = item || { title: '', date: '', emoji: '🎯', note: '', color: CD_COLORS[0] };
  openModal(item ? '编辑倒计时' : '新建倒计时', `
    ${fInput('事件名称', 'title', c.title, 'text', 'placeholder="例如：项目上线 / 生日 / 考试" required')}
    <div class="form-grid">
      ${fInput('日期', 'date', c.date, 'date', 'required')}
      ${fInput('图标（emoji）', 'emoji', c.emoji, 'text', 'maxlength="4"')}
    </div>
    <div class="form-row"><label>颜色</label><select name="color">${CD_COLORS.map((col, i) => `<option value="${col}" ${c.color === col || (!item && i === 0) ? 'selected' : ''}>${['靛蓝', '天蓝', '橙色', '粉色', '绿色', '紫色'][i]}</option>`).join('')}</select></div>
    ${fInput('备注', 'note', c.note, 'text', 'placeholder="可选"')}
  `, () => {
    const f = readForm();
    if (!f.title || !f.date) { toast('请填写名称和日期', 'err'); return false; }
    const obj = { id: item ? item.id : uid(), title: f.title, date: f.date, emoji: f.emoji || '🎯', note: f.note, color: f.color };
    if (item) state.countdowns = state.countdowns.map(x => x.id === item.id ? obj : x); else state.countdowns.push(obj);
    commit(); toast(item ? '倒计时已更新' : '倒计时已创建', 'ok');
  });
}

/* ============ 专注计时器 ============ */
const RINGS = { big: 2 * Math.PI * 96, xl: 2 * Math.PI * 116, mini: 2 * Math.PI * 19 };
function focusTotal() { return state.settings[state.focus.runtime.mode] * 60; }
function setRing(el, c, ratio) { if (!el) return; el.style.strokeDasharray = c; el.style.strokeDashoffset = c * (1 - Math.max(0, Math.min(1, ratio))); }
function toggleFocus() {
  const r = state.focus.runtime;
  if (r.remaining <= 0) { r.total = focusTotal(); r.remaining = r.total; }
  r.running = !r.running;
  updateTimerUI();
  toast(r.running ? '开始专注，加油' : '已暂停', 'ok');
}
function advanceFocus(logged) {
  const r = state.focus.runtime;
  if (logged && r.mode === 'work') {
    state.focus.sessions.unshift({ id: uid(), date: dateStr(), minutes: state.settings.work, taskId: r.taskId, title: (state.plans.find(p => p.id === r.taskId) || {}).title || '', at: Date.now() });
    r.count++;
    beep();
  }
  r.mode = r.mode === 'work' ? (r.count % Math.max(2, state.settings.interval) === 0 ? 'long' : 'short') : 'work';
  r.total = focusTotal(); r.remaining = r.total; r.running = false;
  commit();
  if (logged) toast(r.mode === 'work' ? '休息结束，开始下一轮' : '完成一轮专注，休息一下', 'ok');
}
function setFocusMode(mode) {
  const r = state.focus.runtime;
  r.mode = mode; r.total = focusTotal(); r.remaining = r.total; r.running = false;
  commit();
}
function beep() {
  if (!state.settings.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.22, 0.44].forEach(t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 660;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
  } catch (e) { /* 忽略音频不可用 */ }
}
function focusTick() {
  const r = state.focus.runtime;
  if (!r.running) return;
  r.remaining--;
  if (r.remaining <= 0) { advanceFocus(true); return; }
  updateTimerUI();
}
function updateTimerUI() {
  const r = state.focus.runtime;
  const mm = Math.floor(r.remaining / 60), ss = r.remaining % 60;
  const time = pad(mm) + ':' + pad(ss);
  const ratio = r.total ? r.remaining / r.total : 1;
  const put = (sel, value) => { const el = $(sel); if (el) el.textContent = value; };
  put('#big-time', time); put('#focus-time', time); put('#mini-time', time);
  const bigBar = $('#big-bar'); if (bigBar) setRing(bigBar, RINGS.big, ratio);
  setRing($('#focus-bar'), RINGS.xl, ratio); setRing($('#mini-bar'), RINGS.mini, ratio);
  const modeName = { work: '专注', short: '短休息', long: '长休息' }[r.mode];
  const status = r.running ? '正在进行' : (r.remaining === r.total ? '准备就绪' : '已暂停');
  put('#big-label', status); put('#focus-state', status);
  put('#focus-mode-pill', modeName + ' ' + state.settings[r.mode] + ' 分钟');
  $('#mini-label').textContent = modeName + ' ' + state.settings[r.mode] + ' 分钟';
  $('#mini-sub').textContent = r.running ? '进行中 · ' + time : (r.remaining === r.total ? '准备开始' : '已暂停 · ' + time);
  const icon = r.running ? 'i-pause' : 'i-play';
  const label = r.running ? '暂停' : (r.remaining === r.total ? '开始专注' : '继续');
  const bigToggle = $('#big-toggle'); if (bigToggle) bigToggle.innerHTML = `<svg><use href="#${icon}"/></svg><span>${label}</span>`;
  $('#focus-toggle').innerHTML = `<svg><use href="#${icon}"/></svg><span>${label}</span>`;
  $('#mini-play').innerHTML = `<svg><use href="#${icon === 'i-play' ? 'i-play' : 'i-pause'}"/></svg>`;
  $$('.mode').forEach(b => b.classList.toggle('active', b.dataset.mode === r.mode));
  const task = state.plans.find(p => p.id === r.taskId && p.status !== 'done');
  $('#focus-task-text').textContent = task ? '当前任务：' + task.title : '当前未绑定任务';
}
function pickFocusTask() {
  const list = state.plans.filter(p => p.status !== 'done');
  openModal('选择专注任务', list.length ? list.map(p => `<div class="search-item" data-task="${p.id}" style="border:1px solid var(--border);margin-bottom:6px"><svg><use href="#i-check-square"/></svg>${esc(p.title)}<small>${fmtDate(p.date)}</small></div>`).join('') + '<div class="search-item" data-task="" style="margin-top:8px"><svg><use href="#i-close"/></svg>不绑定任务</div>' : '<div class="empty">暂无待办任务，先去计划任务添加一条</div>', () => { closeModal(); }, '关闭');
  $('#modal-foot').querySelector('#modal-submit').style.display = 'none';
}
function renderFocus() {
  const today = dateStr();
  const sessions = state.focus.sessions.filter(s => s.date === today);
  const mins = sessions.reduce((s, x) => s + (x.minutes || 0), 0);
  $('#focus-stats').innerHTML = `
    <div class="focus-stat"><strong>${mins}</strong><span>专注分钟</span></div>
    <div class="focus-stat"><strong>${sessions.length}</strong><span>完成番茄</span></div>
    <div class="focus-stat"><strong>${state.focus.runtime.count}</strong><span>累计轮次</span></div>`;
  $('#focus-log').innerHTML = sessions.length ? sessions.slice(0, 12).map(s => `<div class="log-item"><svg><use href="#i-flame"/></svg><span>${esc(s.title || (s.minutes + ' 分钟专注'))}</span><time>${s.minutes} 分钟</time></div>`).join('') : empty('i-timer', '还没有记录，完成一轮专注试试');
  updateTimerUI();
}

/* ============ 工作台首屏 ============ */
/* ============ 工作状态健康度 ============ */
const WORKDAY_MINUTES = 144; // 每日可用工作时间 2.4 小时
const HEALTH_WEIGHT = { task: 40, goal: 15, focus: 25, rhythm: 20 };
const HEALTH_DAYS = [7, 14, 30];
let healthDays = (() => { try { const n = Number(localStorage.getItem('wb-health-days')); return HEALTH_DAYS.includes(n) ? n : 7; } catch (e) { return 7; } })();
function changeHealthDays(d) {
  const i = HEALTH_DAYS.indexOf(healthDays), next = HEALTH_DAYS[Math.max(0, Math.min(HEALTH_DAYS.length - 1, i + d))];
  if (next === healthDays) return;
  healthDays = next;
  try { localStorage.setItem('wb-health-days', String(next)); } catch (e) {}
  renderHealth();
}
function taskLoadMinutes(p) {
  const n = Number(p.estimate);
  return n > 0 ? n : 30; // 未估时的任务按 30 分钟计
}
function workHealth() {
  const today = dateStr();
  const todayTasks = state.plans.filter(p => taskOnDate(p, today) || !p.date);
  const doneList = todayTasks.filter(p => p.status === 'done');
  const done = doneList.length;
  const plannedMin = todayTasks.reduce((s, p) => s + taskLoadMinutes(p), 0);
  const doneMin = doneList.reduce((s, p) => s + taskLoadMinutes(p), 0);
  // 任务执行：2.4 小时达标占主，兼顾计划内完成率与条数完成率
  const capacityRate = Math.min(1, doneMin / WORKDAY_MINUTES);
  const loadRate = plannedMin ? Math.min(1, doneMin / plannedMin) : 0;
  const countRate = todayTasks.length ? done / todayTasks.length : 0;
  const taskScore = todayTasks.length ? Math.round(100 * (0.45 * capacityRate + 0.35 * loadRate + 0.20 * countRate)) : null;

  const goals = state.goals || [];
  const goalScore = goals.length ? Math.round(goals.reduce((s, g) => s + goalPct(g), 0) / goals.length) : null;

  // 投入工时 = 面板在线时长（每日 07:00 起算，面板开着就计时，次日 07:00 重置）
  // 不再用专注记录/完成任务估时替代——那会算出与实际在岗不符的虚高值
  const mins = activeMinutesPrecise();
  const focusScore = mins > 0 ? Math.min(100, Math.round(mins / WORKDAY_MINUTES * 100)) : null;

  // 逾期判定：必须是结束日期也已过才算；跨天任务仍在进行中（endDate 在今天及以后）不算逾期
  const overdue = state.plans.filter(p => p.status !== 'done' && p.date && taskEnd(p) < today).length;
  const undone = state.plans.filter(p => p.status !== 'done').length;
  const overdueRate = undone ? overdue / undone : (overdue ? 1 : 0);
  const rhythmScore = state.plans.length ? Math.max(0, Math.round(100 - Math.min(50, overdueRate * 50))) : null;

  // 完成评价：今日已完成任务里，按计划准时/提前完成的占比
  const graded = doneList.map(p => completionVerdict(p)).filter(Boolean);
  const onTime = graded.filter(v => v.key === 'early' || v.key === 'ontime').length;
  const punctualRate = graded.length ? Math.round(onTime / graded.length * 100) : null;
  const earlyN = graded.filter(v => v.key === 'early').length;
  const lateN = graded.filter(v => v.key === 'late' || v.key === 'overdue').length;

  const scores = { task: taskScore, goal: goalScore, focus: focusScore, rhythm: rhythmScore };
  const meta = [
    ['task', '任务执行', 'var(--primary)'],
    ['goal', '目标推进', 'var(--purple)'],
    ['focus', '专注投入', 'var(--cyan)'],
    ['rhythm', '节奏把控', 'var(--success)']
  ].map(([key, label, color]) => ({ key, label, color, score: scores[key] }));
  const usable = meta.filter(d => d.score !== null);
  const tw = usable.reduce((s, d) => s + HEALTH_WEIGHT[d.key], 0);
  const score = tw ? Math.round(usable.reduce((s, d) => s + d.score * HEALTH_WEIGHT[d.key], 0) / tw) : null;
  return { score, meta, done, total: todayTasks.length, overdue, mins, plannedMin, doneMin, punctualRate, graded: graded.length, earlyN, lateN };
}
function healthGrade(score, h) {
  const hours = h ? (h.mins / 60).toFixed(1) : '0';
  const overload = h ? h.overdue : 0;
  const punct = h && h.graded ? ` · 完成 ${h.graded} 项中 ${h.punctualRate}% 按时` : '';
  const late = h && h.lateN ? ` · ${h.lateN} 项延期交付` : '';
  if (score === null) return { t: '待激活', c: 'var(--muted)', tip: '添加任务、目标或完成专注后自动评估' };
  if (score >= 85) return { t: '状态优秀', c: 'var(--success)', tip: (h && h.mins >= WORKDAY_MINUTES ? `今日投入 ${hours} 小时，已超过 2.4 小时基准` : '节奏很好，保持当前推进速度') + punct };
  if (score >= 70) return { t: '状态良好', c: 'var(--primary)', tip: (overload ? `今日投入 ${hours} 小时，先清理 ${overload} 项逾期` : `今日投入 ${hours} 小时，继续稳住节奏`) + punct };
  if (score >= 50) return { t: '略有压力', c: 'var(--warn)', tip: (overload ? `已投入 ${hours} 小时，仍有 ${overload} 项逾期待清` : `已投入 ${hours} 小时，再推进一项就到 2.4 小时`) + punct + late };
  return { t: '需要关注', c: 'var(--danger)', tip: (overload ? `今日投入 ${hours} 小时，先完成一件小任务再清逾期` : '节奏偏松，先完成一件小任务') + punct + late };
}
function healthTrend(days = healthDays) {
  const base = parseDate(dateStr()), out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base); d.setDate(d.getDate() - i);
    const ds = dateStr(d);
    const doneList = state.plans.filter(p => planDoneOn(p, ds));
    const n = doneList.length;
    const onlineM = activeMinutesPrecise(ds);
    const mins = onlineM > 0 ? onlineM : doneList.reduce((s, p) => s + taskLoadMinutes(p), 0);
    const total = state.plans.filter(p => taskOnDate(p, ds)).length;
    const label = days <= 7 ? weekNames[d.getDay()].replace('周', '') : `${d.getMonth() + 1}/${d.getDate()}`;
    out.push({ ds, n, total, mins, rate: total ? Math.min(100, Math.round(n / total * 100)) : 0, label });
  }
  return out;
}
function healthTipHTML(t) {
  const hours = t.mins >= 60 ? (t.mins / 60).toFixed(1) + 'h' : (t.mins || 0) + '分钟';
  return `<b>${esc(t.ds)}</b><br>工作事项 <b>${t.total}</b> 项 · 完成 <b>${t.n}</b> 项<br>完成率 <b style="color:var(--warn)">${t.rate}%</b><br>投入工时 <b>${hours}</b> / 2.4h`;
}
function renderHealth() {
  const box = $('#dash-health'); if (!box) return;
  const h = workHealth(), g = healthGrade(h.score, h);
  const verdict = $('#health-verdict'); if (verdict) verdict.textContent = `${g.t} · ${g.tip}`;
  const C = 2 * Math.PI * 38;
  const off = C * (1 - (h.score || 0) / 100);
  const trend = healthTrend(), max = Math.max(1, ...trend.map(t => t.n));
  const tipAttr = t => `data-health-tip data-ds="${t.ds}" data-total="${t.total}" data-n="${t.n}" data-rate="${t.rate}" data-mins="${t.mins}"`;
  const ratePts = trend.map((t, i) => `${((i + .5) / trend.length * 700).toFixed(1)},${(100 - Math.max(0, Math.min(100, t.rate))).toFixed(1)}`).join(' ');
  const rateDots = trend.map((t, i) => `<circle cx="${((i + .5) / trend.length * 700).toFixed(1)}" cy="${(100 - Math.max(0, Math.min(100, t.rate))).toFixed(1)}" r="2.6" ${tipAttr(t)}/>`).join('');
  box.innerHTML = `
    <div class="health-top">
      <div class="health-dial">
        <svg viewBox="0 0 92 92" class="health-ring"><circle class="hr-bg" cx="46" cy="46" r="38"/><circle class="hr-val" cx="46" cy="46" r="38" style="stroke:${g.c};stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${off.toFixed(1)}"/></svg>
        <div class="health-dial-num"><b style="color:${g.c}">${h.score === null ? '--' : h.score}</b><span>健康度</span></div>
      </div>
      <div class="health-side">
        <div class="health-grade" style="color:${g.c}">${g.t}</div>
        <div class="health-tip">${esc(g.tip)}</div>
        <div class="health-mini">今日 <b>${h.done}/${h.total}</b> · 逾期 <b>${h.overdue}</b> · 投入 <b>${(h.mins / 60).toFixed(1)}h</b>/2.4h${h.graded ? `<br>交付 <b>${h.graded}</b> 项 · 按时 <b style="color:${h.punctualRate >= 70 ? 'var(--success)' : 'var(--warn)'}">${h.punctualRate}%</b>${h.lateN ? ` · 延期 <b style="color:var(--warn)">${h.lateN}</b>` : ''}` : ''}</div>
      </div>
    </div>
    <div class="health-dims">
      ${h.meta.map(d => {
        const dimTip = {
          task: '按完成任务估时 / 每日 2.4 小时基准 + 计划完成率计算',
          goal: '目标整体进度，已降低权重避免掩盖当日执行',
          focus: '面板在线时长：每日 07:00 起算，开着工作台就累计，次日 07:00 重新计算；满 2.4 小时为 100',
          rhythm: '按逾期任务占未完成任务的比重扣分'
        }[d.key];
        return `<div class="health-dim ${d.key === 'focus' ? 'health-dim-link' : ''}" ${d.key === 'focus' ? 'data-health-focus' : ''} title="${dimTip}"><span class="hd-label">${d.label}</span><div class="hd-track"><i style="width:${d.score || 0}%;background:${d.color}"></i></div><b class="hd-num">${d.score === null ? '—' : d.score}</b></div>`;
      }).join('')}
    </div>
    <div class="health-trend">
      <div class="health-trend-head">
        <span>近 ${healthDays} 天工作饱和度</span>
        <span class="health-zoom"><button type="button" data-health-zoom="-1" title="查看更少周期" ${healthDays === HEALTH_DAYS[0] ? 'disabled' : ''}>−</button><i class="health-rate-key"></i>完成率<button type="button" data-health-zoom="1" title="查看更多周期" ${healthDays === HEALTH_DAYS[HEALTH_DAYS.length - 1] ? 'disabled' : ''}>＋</button></span>
      </div>
      <div class="health-bars">
        <svg class="health-rate-line" viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${ratePts}"/>${rateDots}</svg>
        ${trend.map(t => `<div class="health-bar-col" ${tipAttr(t)}><div class="health-bar-track"><i style="height:${t.n ? Math.max(8, Math.round(t.n / max * 88)) : 4}%;${t.n ? '' : 'opacity:.35'}"></i></div><span class="hb-day">${t.label}</span></div>`).join('')}
      </div>
    </div>`;
}

function renderDashboard() {
  const now = new Date(), h = now.getHours();
  const name = state.settings.name;
  $('#hero-greet').textContent = (h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好') + (name ? '，' + name : '') + '，今天从哪里开始？';
  $('#hero-tip').textContent = ['把注意力留给真正重要的事。', '先做最难的那件事，剩下的一天都会轻松。', '进度来自每一次小小的开始。', '别追求完美，先完成再说。'][now.getDate() % 4];
  $('#hero-date').textContent = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekNames[now.getDay()]}`;

  const todayStrVal = dateStr();
  const todayTasks = state.plans.filter(p => (taskOnDate(p, todayStrVal) || !p.date) && matchTypeFilter(p));
  renderTypeFilterChips();
  renderDashTypeSelect();
  const doneTasks = todayTasks.filter(p => p.status === 'done').length;
  const pct = todayTasks.length ? Math.round(doneTasks / todayTasks.length * 100) : 0;
  const mins = state.focus.sessions.filter(s => s.date === todayStrVal).reduce((s, x) => s + x.minutes, 0);
  const nextCd = state.countdowns.filter(c => c.date >= todayStrVal).sort((a, b) => a.date.localeCompare(b.date))[0];
  $('#stat-grid').innerHTML = `
    <div class="stat"><div class="stat-ico" style="background:var(--primary-soft);color:var(--primary)"><svg><use href="#i-check-square"/></svg></div><div><div class="stat-num">${todayTasks.length - doneTasks}</div><div class="stat-label">今日待办任务</div></div></div>
    <div class="stat"><div class="stat-ico" style="background:#ecfdf5;color:var(--success)"><svg><use href="#i-target"/></svg></div><div><div class="stat-num">${state.goals.filter(g => goalPct(g) < 100).length}</div><div class="stat-label">进行中的目标</div></div></div>
    <div class="stat"><div class="stat-ico" style="background:#fff7ed;color:var(--warn)"><svg><use href="#i-hourglass"/></svg></div><div><div class="stat-num">${nextCd ? cdInfo(nextCd).days : '—'}</div><div class="stat-label">${nextCd ? '天后 · ' + esc(nextCd.title) : '暂无倒计时'}</div></div></div>
    <div class="stat"><div class="stat-ico" style="background:#f5f3ff;color:var(--purple)"><svg><use href="#i-timer"/></svg></div><div><div class="stat-num">${mins}</div><div class="stat-label">今日专注分钟</div></div></div>`;

  $('#today-progress-text').textContent = `${doneTasks} / ${todayTasks.length} 已完成 · ${pct}%`;
  $('#today-progress-bar').style.width = pct + '%';
  const dashTasks = todayTasks.filter(p => p.status !== 'done');
  $('#dash-tasks').innerHTML = dashTasks.length ? dashTasks.map(p => taskItem(p, false)).join('') : empty('i-check-square', '今天没有未完成任务，点上方按钮添加一条');

  const cds = [...state.countdowns].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2);
  $('#dash-countdowns').innerHTML = cds.length ? cds.map(c => {
    const i = cdInfo(c);
    return `<div class="dash-cd"><span class="cd-emoji">${esc(c.emoji || '🎯')}</span><div class="cd-name">${esc(c.title)}<div class="cd-date">${fmtDate(c.date)}</div></div><div class="cd-days ${i.past ? 'past' : ''}">${i.days}<small>天</small></div></div>`;
  }).join('') : empty('i-hourglass', '还没有倒计时');

  const res = [...state.resources].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 4);
  $('#dash-resources').innerHTML = res.length ? res.map(r => {
    const m = TYPE_META[r.type] || TYPE_META.link;
    const act = r.type === 'folder' ? `data-act="dash-folder" data-id="${r.id}"` : `data-open="${r.id}"`;
    return `<div class="quick-res" ${act}><div class="res-icon" style="background:${m.bg};color:${m.color}"><svg><use href="#${m.icon}"/></svg></div><span>${esc(r.name)}</span></div>`;
  }).join('') : empty('i-layers', '收藏常用的链接和工具');

  const goals = [...state.goals].sort((a, b) => goalPct(a) - goalPct(b)).slice(0, 3);
  $('#dash-goals').innerHTML = goals.length ? goals.map(g => `<div class="dash-goal"><span class="dash-goal-name">${esc(g.title)}</span>${goalBar(g)}<span class="dash-goal-val">${goalPct(g)}%</span></div>`).join('') : empty('i-target', '还没有目标');

  renderHealth();
}

/* ============ 记录导出 / AI 日志 ============ */
function downloadText(content, filename, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob(['\ufeff' + content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportCSV() {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const head = ['开始日期', '结束日期', '开始时间', '结束时间', '任务', '类型', '状态', '优先级', '预计分钟', '关联目标', '完成时间', '备注', '创建时间'];
  const goalName = id => (state.goals.find(g => g.id === id) || {}).title || '';
  const rows = state.plans.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .map(p => [p.date, p.endDate || p.date || '', p.start || '', p.end || '', p.title, planTypeLabel(p.category), STATUS_META[p.status]?.t || p.status, PRIO[p.priority]?.t || p.priority, p.estimate || 0, goalName(p.goalId), p.completedAt ? new Date(p.completedAt).toLocaleString('zh-CN') : '', p.note || '', p.createdAt ? new Date(p.createdAt).toLocaleString('zh-CN') : '']);
  downloadText([head, ...rows].map(r => r.map(q).join(',')).join('\r\n'), `任务记录-${dateStr()}.csv`, 'text/csv;charset=utf-8');
  toast('CSV 已导出', 'ok');
}
/* 日志：汇总「今日完成的工作任务」+「今日工作任务（当日排期，含各状态）」+「明日工作计划」 */
function isWorkPlan(p) { return (p.category || 'work') === 'work'; }
function planDoneOn(p, ds) {
  if (p.status !== 'done') return false;
  return p.completedAt ? dateStr(new Date(p.completedAt)) === ds : (p.date || '') === ds;
}
function logLine(p, withDate, withStatus) {
  const prefix = [];
  if (withStatus) prefix.push('[' + (STATUS_META[p.status]?.t || p.status || '待办') + ']');
  if (withDate && p.date) prefix.push(p.endDate && p.endDate !== p.date ? p.date + '→' + p.endDate : p.date);
  if (p.start) prefix.push(p.start + (p.end ? '–' + p.end : ''));
  const extras = [];
  if (!isWorkPlan(p)) extras.push(planTypeLabel(p.category));
  if (p.estimate) extras.push(`预计 ${p.estimate} 分钟`);
  if (p.goalId) {
    const g = state.goals.find(x => x.id === p.goalId);
    if (g) extras.push('目标：' + g.title);
  }
  if (p.note) extras.push(p.note);
  return `- ${prefix.join(' ')}${prefix.length ? ' ' : ''}${p.title}${extras.length ? '（' + extras.join('｜') + '）' : ''}`;
}
function logData(includeOther = false) {
  const today = dateStr(), tomorrow = addDays(today, 1);
  const scoped = state.plans.filter(p => includeOther || isWorkPlan(p));
  const done = scoped.filter(p => planDoneOn(p, today))
    .sort((a, b) => (a.start || '').localeCompare(b.start || '') || (a.completedAt || 0) - (b.completedAt || 0));
  // 今日工作任务：当天排期的工作任务（含未完成/进行中/暂停/已完成），跨天任务也算
  const todayTasks = scoped.filter(p => taskOnDate(p, today))
    .sort((a, b) => (a.start || '').localeCompare(b.start || '') || (a.date || '').localeCompare(b.date || ''));
  const next = scoped.filter(p => p.status !== 'done' && taskOnDate(p, tomorrow))
    .sort((a, b) => (a.start || '').localeCompare(b.start || '') || (a.date || '').localeCompare(b.date || ''));
  return { today, tomorrow, done, todayTasks, next, includeOther };
}
function buildLog(type = 'log', includeOther = false) {
  const d = logData(includeOther);
  const raw = [
    `# 工作日志 · ${d.today}`,
    `> 生成时间：${new Date().toLocaleString('zh-CN')}`,
    '',
    '## 今日完成的工作任务',
    ...(d.done.length ? d.done.map(p => logLine(p, false)) : ['- 暂无已完成的工作任务']),
    '',
    '## 今日工作任务（当日排期·含各状态）',
    ...(d.todayTasks.length ? d.todayTasks.map(p => logLine(p, false, true)) : ['- 暂无今日排期的工作任务']),
    '',
    '## 明日工作计划',
    ...(d.next.length ? d.next.map(p => logLine(p, true)) : ['- 暂无明日工作计划']),
    ''
  ].join('\n');
  if (type === 'ai') {
    return `你是我的工作效率教练。请基于下面的今日完成、今日工作任务与明日计划，生成一份简洁的工作复盘：\n1. 用中文，先用不超过 100 字总结今天的成果；\n2. 对比今日排期与今日完成，指出完成率与未完成/进行中的任务，提炼 3 条亮点和 2 条改进点，必须引用原始记录里的具体任务；\n3. 按优先级给出明日 3 条建议，每条注明预计耗时；\n4. 不要编造原始数据中没有的事实。\n\n=== 原始数据开始 ===\n${raw}\n=== 原始数据结束 ===`;
  }
  return raw;
}
function exportLog() {
  downloadText(buildLog(), `工作日志-${dateStr()}.md`, 'text/markdown;charset=utf-8');
  toast('今日工作日志已导出', 'ok');
}
function openAILogModal() {
  openModal('生成 AI 日志', `
    <div class="form-row"><label>输出格式</label><select id="log-type"><option value="log">Markdown 工作日志</option><option value="ai">AI 分析提示词（带原始数据）</option></select></div>
    <label class="check-line"><input type="checkbox" id="log-all-types"> 包含生活 / 学习 / 其他类型任务</label>
    <div class="form-hint">汇总「今天完成的工作任务」「今日工作任务（当日排期·含各状态）」和「明天的工作计划」三部分。</div>
    <textarea class="log-preview" id="log-preview" readonly></textarea>
  `, () => {}, '关闭');
  $('#modal-foot').innerHTML = `<button class="btn ghost" id="log-download"><svg><use href="#i-download"/></svg>下载 .md</button><button class="btn primary" id="log-copy"><svg><use href="#i-copy"/></svg>复制内容</button><button class="btn ghost" data-modal-close>关闭</button>`;
  modalSubmit = null;
  const refresh = () => { $('#log-preview').value = buildLog($('#log-type').value, $('#log-all-types').checked); };
  $('#log-type').addEventListener('change', refresh);
  $('#log-all-types').addEventListener('change', refresh);
  refresh();
  $('#log-copy').addEventListener('click', async () => {
    const text = $('#log-preview').value;
    try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板', 'ok'); }
    catch (e) { $('#log-preview').select(); document.execCommand('copy'); toast('已复制到剪贴板', 'ok'); }
  });
  $('#log-download').addEventListener('click', () => downloadText($('#log-preview').value, `AI日志-${dateStr()}.md`, 'text/markdown;charset=utf-8'));
}

/* ============ 设置 ============ */
function renderSettings() {
  $('#setting-name').value = state.settings.name || '';
  $('#setting-work').value = state.settings.work;
  $('#setting-short').value = state.settings.short;
  $('#setting-long').value = state.settings.long;
  $('#setting-interval').value = state.settings.interval;
  $('#setting-sound').checked = !!state.settings.sound;
  document.documentElement.dataset.theme = state.settings.theme === 'dark' ? 'dark' : 'light';
  $('#theme-btn use').setAttribute('href', state.settings.theme === 'dark' ? '#i-sun' : '#i-moon');
  $('#data-summary').innerHTML = `资源 <b>${state.resources.length}</b> 条 · 目标 <b>${state.goals.length}</b> 个 · 任务 <b>${state.plans.length}</b> 条 · 倒计时 <b>${state.countdowns.length}</b> 个 · 专注记录 <b>${state.focus.sessions.length}</b> 条`;
  renderSyncSettings();
}
function renderSyncSettings() {
  const desc = $('#sync-desc'), info = $('#sync-info');
  if (!desc || !info) return;
  const originInput = $('#sync-origin-input');
  if (originInput && document.activeElement !== originInput) originInput.value = SYNC.origin;
  const editingUrl = $('#sync-url-text') && document.activeElement === $('#sync-url-text');
  const draftUrl = editingUrl ? $('#sync-url-text').value : '';
  const ct = $('#sync-conflict-tip');
  if (ct) { let has = false; try { has = !!localStorage.getItem('wb-offline-backup'); } catch (e) {} ct.hidden = !has; }

  // 优先显示云端广播来的电脑局域网入口（真实 IP），而非云端域名；公网 PWA 无法自选局域网直连通道
  const lanEntry = lanEntryUrl();
  const urlsRaw = SYNC.lanUrls.length ? SYNC.lanUrls.slice() : (/^https?:/.test(SYNC.origin) ? [SYNC.origin] : []);
  const urls = lanEntry && !urlsRaw.some(u => hostOf(u) === hostOf(lanEntry)) ? [lanEntry, ...urlsRaw] : urlsRaw;
  const autoPrimary = lanEntry || urls[0] || SYNC.origin;
  const primary = SYNC.shareUrlOverride || autoPrimary;
  const pcIp = hostOf(primary) || SYNC.serverIPs[0] || '自动获取中';
  const peer = SYNC.desktop ? (pcIp === '自动获取中' ? '本机' : pcIp) : (SYNC.peerIP || '获取中…');
  const port = portOf(primary);
  const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const qrSrc = /^https?:/.test(primary) ? primary + '/api/qr.png?url=' + encodeURIComponent(primary) : '';
  const netLine = `<div class="sync-net-line"><span>电脑 IP：<b>${esc(pcIp)}</b></span><span>${SYNC.desktop ? '本机' : '手机'} IP：<b>${esc(peer)}</b></span><span>安全连接：<b>${SYNC.secure ? '已启用' : (SYNC.httpsAvailable ? '待开启' : '不可用')}</b></span></div>`;
  const so = secureOrigin() || primary;
  const row = (ok, label, hint) => `<div class="pwa-diag-row ${ok ? 'ok' : 'no'}"><span class="pwa-diag-ico">${ok ? '✓' : '✗'}</span><span class="pwa-diag-label">${esc(label)}</span><span class="pwa-diag-hint">${esc(hint)}</span></div>`;
  const pwaDiag = `
    <div class="pwa-diag ${PWA.ready ? 'ready' : 'pending'}">
      <div class="pwa-diag-head"><strong>📴 离线运行状态</strong><span class="pwa-diag-badge">${PWA.ready ? '离线就绪' : '尚未就绪'}</span></div>
      ${row(PWA.secure, '安全上下文（证书已信任）', PWA.secure ? '已启用 HTTPS' : '未信任 · 必须安装并信任证书')}
      ${row(PWA.supported, '浏览器支持离线缓存', PWA.supported ? 'Service Worker 可用' : '浏览器不支持')}
      ${row(PWA.registered, '离线缓存已注册', PWA.registered ? '已注册' : '未注册')}
      ${row(PWA.caches > 0, '离线资源已缓存', PWA.caches ? (PWA.caches + ' 个资源') : '0 个资源')}
      ${row(PWA.controlled, '页面已受离线控制', PWA.controlled ? '已控制' : '未控制 · 请先关闭页面再从主屏幕打开')}
      <div class="pwa-diag-actions">
        <button type="button" class="btn ghost small" id="pwa-recheck">重新检测</button>
        ${PWA.ready ? '' : `<button type="button" class="btn primary small" id="pwa-retry">重试离线初始化</button>`}
      </div>
    </div>`;
  const certGuide = needsCertGuide() ? `
    ${pwaDiag}
    <div class="sync-cert-guide">
      <strong>📲 手机离线使用：第 1 步必须「信任证书」</strong>
      <p>只下载证书、或在警告页点「继续访问」都<b>不算</b>信任，离线不会生效。请严格按下面操作：</p>
      <ol>
        <li><b>iPhone（推荐）</b>：用 Safari 打开下方「安装证书(iPhone)」→ 点「允许」→ 安装描述文件；再到 <b>设置 → 通用 → 关于 → 证书信任设置 → 开启「Workbench」</b>。</li>
        <li><b>安卓</b>：点「安装证书(安卓)」下载 → 设置 → 安全 → 加密与凭据 → 从存储设备安装 → 选 <b>CA 证书</b> → 凭据用途选「VPN 和应用」。</li>
        <li>装好后<b>必须关闭本页</b>，重新用 Safari/Chrome 打开下面的 HTTPS 地址（不要点「继续访问」）。确认上方「安全上下文」变 ✓ 即成功。</li>
        <li>最后用浏览器的「分享 → 添加到主屏幕 / 菜单 → 安装应用」添加，才能独立窗口打开、断网可用。</li>
      </ol>
      <div class="sync-cert-actions">
        <a class="btn ghost small" href="${esc(so)}/ca.mobileconfig">安装证书(iPhone)</a>
        <a class="btn ghost small" href="${esc(so)}/ca.crt" download="workbench-ca.crt">安装证书(安卓)</a>
        <button type="button" class="btn primary small" id="sync-open-secure">打开离线版</button>
      </div>
    </div>` : (PWA.secure ? pwaDiag + `<div class="sync-secure-ok">🔒 已通过 HTTPS 安全连接${PWA.ready ? '，离线就绪' : '，正在准备离线缓存'}</div>` : '');
  const qrBlock = qrSrc ? `
    <div class="sync-qr-wrap"><img id="sync-qr" src="${esc(qrSrc)}" alt="扫码在手机打开"><div>
      <strong>手机扫码打开 / 安装</strong>
      <span>扫码后自动记住电脑地址 ${esc(pcIp)}:${port}，回到同一 WiFi 即自动同步；首次按下方提示装证书即可离线</span>
      <div class="sync-qr-actions">
        <button type="button" class="btn ${SYNC.installPrompt ? 'primary' : 'ghost'} small" id="sync-install-btn">${SYNC.installPrompt ? '安装应用' : '安装说明'}</button>
        <a class="btn ghost small" href="${esc(qrSrc)}" download="工作台安装二维码.png">保存二维码</a>
      </div>
    </div></div>` : '';
  // 公网 HTTPS 页面无法直接读取局域网 HTTP；提供一键跳转到电脑局域网入口，云服停掉也能同步
  const lanDirectBlock = (!isLanHttpPage() && lanEntry) ? `
    <div class="sync-lan-direct">
      <strong>⚡ 局域网直连（云服停掉也能同步）</strong>
      <p>当前是公网页面，浏览器不允许直接读取局域网数据。点下方按钮切到电脑局域网地址，即可绕过云端、与电脑直接同步。</p>
      <div class="sync-lan-direct-actions">
        <a class="btn primary small" href="${esc(lanEntry)}">打开局域网版 ${esc(hostOf(lanEntry))}</a>
        <button type="button" class="btn ghost small" id="sync-lan-copy">复制地址</button>
      </div>
    </div>` : '';

  if (!SYNC.available) {
    desc.textContent = SYNC.pendingPush
      ? '当前离线，改动已保存在本机；连上同一 WiFi 后会自动上传并与电脑合并。'
      : '在桌面壳中运行时自动开启局域网同步；直接用浏览器打开时数据仅保存在本机。';
    info.innerHTML = netLine + certGuide + `<div class="sync-off-tip">${SYNC.pendingPush ? '离线待同步 · 已有改动保存在本机' : '当前为本地模式 · 数据存于此浏览器'}<br><span>可在下方修改同步地址；桌面端可双击「启动工作台.bat」开启同步服务</span></div>` + lanDirectBlock + qrBlock;
    return;
  }
  desc.textContent = isPhone
    ? `已获取本机 IP ${peer}，正通过电脑 ${pcIp}:${port} 自动同步；数据无需账号，连上同一 WiFi 即可。`
    : `已自动获取电脑 IP ${pcIp}，手机扫码后与电脑实时共用同一份数据（无需注册账号）。`;
    const shownUrl = editingUrl ? draftUrl : primary;
    info.innerHTML = netLine + certGuide + `
    <div class="sync-url-row">
      <input id="sync-url-text" value="${esc(shownUrl)}" spellcheck="false" autocomplete="off" aria-label="手机扫码访问地址">
      <button type="button" class="btn ghost small" id="sync-url-refresh" title="重新获取当前电脑 IP">刷新 IP</button>
      <button type="button" class="btn ghost small" id="sync-url-copy">复制</button>
      <button type="button" class="btn primary small" id="sync-url-save">保存地址</button>
    </div>
    ${SYNC.shareUrlOverride ? `<div class="sync-manual-tip">已手动指定地址 · <button type="button" class="text-btn" id="sync-url-reset">恢复自动获取</button></div>` : ''}
    ${lanDirectBlock}
    ${qrBlock}
    ${urls.length > 1 ? `<div class="sync-other">其他地址：${urls.slice(1).filter(u => u !== primary).map(u => `<span>${esc(u)}</span>`).join('') || '<span>—</span>'}</div>` : ''}
    <div class="sync-status-line"><span class="sync-dot ${SYNC.connected ? 'on' : ''}"></span>${SYNC.pendingPush ? '待同步改动，正在上传…' : (SYNC.connected ? '同步正常 · 最近同步 ' + new Date(SYNC.lastSync).toLocaleTimeString('zh-CN') : '同步连接中断，将自动重连')}</div>`;
}
function saveSettings() {
  const s = state.settings;
  s.name = $('#setting-name').value.trim();
  s.work = Math.max(1, Math.min(180, Number($('#setting-work').value) || 25));
  s.short = Math.max(1, Math.min(60, Number($('#setting-short').value) || 5));
  s.long = Math.max(1, Math.min(120, Number($('#setting-long').value) || 15));
  s.interval = Math.max(2, Math.min(12, Number($('#setting-interval').value) || 4));
  s.sound = $('#setting-sound').checked;
  if (!state.focus.runtime.running) { state.focus.runtime.total = s[state.focus.runtime.mode] * 60; state.focus.runtime.remaining = state.focus.runtime.total; }
  commit(); toast('设置已保存', 'ok');
}

/* ============ 全局搜索 ============ */
function doSearch(q) {
  q = q.trim().toLowerCase();
  const box = $('#search-results');
  if (!q) { box.classList.remove('show'); box.innerHTML = ''; return; }
  const items = [];
  state.resources.forEach(r => { if ((r.name + ' ' + (r.desc || '')).toLowerCase().includes(q)) items.push({ view: 'resources', icon: (TYPE_META[r.type] || TYPE_META.link).icon, label: r.name, sub: (TYPE_META[r.type] || TYPE_META.link).label }); });
  state.plans.forEach(p => { if (p.title.toLowerCase().includes(q)) items.push({ view: 'plans', icon: 'i-check-square', label: p.title, sub: '任务' }); });
  state.goals.forEach(g => { if (g.title.toLowerCase().includes(q)) items.push({ view: 'goals', icon: 'i-target', label: g.title, sub: '目标' }); });
  state.countdowns.forEach(c => { if (c.title.toLowerCase().includes(q)) items.push({ view: 'countdowns', icon: 'i-hourglass', label: c.title, sub: '倒计时' }); });
  box.innerHTML = items.length ? items.slice(0, 9).map((it, i) => `<div class="search-item" data-search-i="${i}"><svg><use href="#${it.icon}"/></svg><span>${esc(it.label)}</span><small>${it.sub}</small></div>`).join('') : '<div class="search-empty">没有找到相关内容</div>';
  box.classList.add('show');
  box._items = items.slice(0, 9);
}

/* ============ 渲染总入口 ============ */
function renderAll() {
  renderDashboard(); renderResources(); renderGoals(); renderPlans(); renderCountdowns(); renderFocus(); renderVault(); renderSettings();
}

/* ============ 事件绑定 ============ */
/* ---- 右键快捷操作 ---- */
let quickMenu = null;
function closeQuickMenu() { if (quickMenu) { quickMenu.remove(); quickMenu = null; } }
function showQuickMenu(x, y) {
  closeQuickMenu();
  const now = new Date(), m = document.createElement('div');
  m.className = 'quick-menu';
  m.innerHTML = `<button data-quick="task">＋ 添加任务<span>现在 ${pad(now.getHours())}:${pad(now.getMinutes())}</span></button>
    <button data-quick="resource">🔗 添加资源</button><button data-quick="focus">▶ 开始专注</button>`;
  document.body.appendChild(m); quickMenu = m;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
  m.addEventListener('click', e => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    const q = b.dataset.quick; closeQuickMenu();
    if (q === 'task') quickAddTask();
    else if (q === 'resource') resourceModal(null);
    else switchView('focus');
  });
}
document.addEventListener('contextmenu', e => {
  if (e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
  e.preventDefault(); showQuickMenu(e.clientX, e.clientY);
});
document.addEventListener('click', e => { if (quickMenu && !e.target.closest('.quick-menu')) closeQuickMenu(); });

let healthTipTimer = null;
function showHealthTip(el, clientX, clientY) {
  const tip = $('#health-tip'); if (!tip || !el) return;
  tip.innerHTML = healthTipHTML({ ds: el.dataset.ds, total: Number(el.dataset.total), n: Number(el.dataset.n), rate: Number(el.dataset.rate), mins: Number(el.dataset.mins) || 0 });
  tip.hidden = false;
  const box = tip.getBoundingClientRect();
  let x = clientX + 12, y = clientY - box.height - 10;
  if (x + box.width > window.innerWidth - 8) x = clientX - box.width - 12;
  if (y < 8) y = clientY + 16;
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
}
function hideHealthTip() { const tip = $('#health-tip'); if (tip) tip.hidden = true; }
document.addEventListener('mousemove', e => {
  if (e.target.closest?.('[data-health-tip]')) { clearTimeout(healthTipTimer); showHealthTip(e.target.closest('[data-health-tip]'), e.clientX, e.clientY); }
  else hideHealthTip();
});
document.addEventListener('dblclick', e => {
  const taskCard = e.target.closest?.('.dash-col-tasks');
  if (taskCard && !e.target.closest('button,input,select,textarea,a,[data-action],[data-view-jump],[data-act],.task-item')) {
    const now = new Date();
    planModal(null, dateStr(), pad(now.getHours()) + ':' + pad(now.getMinutes()));
    return;
  }
  const card = e.target.closest?.('.dash-col-activity');
  if (!card || e.target.closest('button,input,select,a')) return;
  setPlanMode('calendar', { skipHistory: true }); switchView('plans');
});

document.addEventListener('click', e => {
  if (e.target.closest('#sync-backup-export')) {
    let backup = null;
    try { backup = JSON.parse(localStorage.getItem('wb-offline-backup') || 'null'); } catch (x) {}
    if (backup) downloadText(JSON.stringify(backup.state || backup, null, 2), `工作台离线备份-${new Date(backup.at || Date.now()).toISOString().slice(0, 10)}.json`, 'application/json;charset=utf-8');
    else toast('没有可导出的离线备份', 'err');
    return;
  }
  const nav = e.target.closest('.nav-item');
  if (nav) { switchView(nav.dataset.view); return; }
  const jump = e.target.closest('[data-view-jump]');
  if (jump) { switchView(jump.dataset.viewJump); return; }
  if (e.target.closest('[data-health-focus]')) { setPlanMode('calendar', { skipHistory: true }); switchView('plans'); return; }
  const zoom = e.target.closest('[data-health-zoom]');
  if (zoom) { changeHealthDays(Number(zoom.dataset.healthZoom)); return; }
  const act = e.target.closest('[data-action]');
  if (act) {
    const a = act.dataset.action;
    if (a === 'add-resource') resourceModal(null, resFilter.folderId);
    if (a === 'add-folder') folderModal(null, resFilter.folderId);
    if (a === 'import-bookmarks') openBookmarkImportModal();
    if (a === 'quick-add-resource') { switchView('resources'); resourceModal(null, resFilter.folderId); }
    if (a === 'add-goal') goalModal(null);
    if (a === 'add-plan' || a === 'quick-add-plan') planModal(null, dateStr(), pad(new Date().getHours()) + ':' + pad(new Date().getMinutes()));
    if (a === 'vault-login') { vaultLoginForResource(act.dataset.id); return; }
    if (a === 'add-countdown') countdownModal(null);
    if (a === 'go-focus') switchView('focus');
    if (a === 'focus-settings') switchView('settings');
    return;
  }
  const vaultAct = e.target.closest('[data-vault-act]');
  if (vaultAct) {
    const va = vaultAct.dataset.vaultAct, vid = vaultAct.dataset.id;
    const api = vaultApi();
    if (va === 'unlock') vaultUnlockFlow();
    else if (va === 'lock') api?.vaultLock().then(() => { vaultState.items = []; vaultState.reveal = {}; renderVault(); toast('密码库已锁定', 'ok'); });
    else if (va === 'add') vaultCredentialModal(null);
    else if (va === 'edit') { const c = vaultState.items.find(x => x.id === vid); if (c) vaultCredentialModal(c); }
    else if (va === 'delete') vaultDeleteFlow(vid);
    else if (va === 'confirm-delete') {
      closeModal();
      api?.vaultDelete(vid).then(r => { toast(r?.ok ? '凭证已删除' : (r?.error || '删除失败'), r?.ok ? 'ok' : 'err'); refreshVault(); });
    }
    else if (va === 'reveal') { vaultState.reveal[vid] = !vaultState.reveal[vid]; renderVault(); }
    else if (va === 'copy-user' || va === 'copy-pass') {
      const c = vaultState.items.find(x => x.id === vid); if (!c) return;
      api?.vaultCopy(va === 'copy-user' ? c.username : c.password).then(r => toast(r?.ok ? (va === 'copy-user' ? '账号已复制' : '密码已复制') : '复制失败', r?.ok ? 'ok' : 'err'));
    }
    else if (va === 'login-item') { const c = vaultState.items.find(x => x.id === vid); if (c) vaultLoginWith(c); }
    return;
  }
  const subAct = e.target.closest('[data-sub-act]');
  if (subAct) {
    const sid = subAct.dataset.subId, actSub = subAct.dataset.subAct;
    collectSubtasks(false);
    if (actSub === 'add') {
      const s = newSubtask(); modalSubtasks.push(s); renderSubtasks();
      const row = $(`.subtask-row[data-sub-id="${s.id}"] input[data-sub-field="text"]`); if (row) row.focus();
      return;
    }
    if (actSub === 'batch-delete') { subtaskSelectMode = true; renderSubtasks(); return; }
    if (actSub === 'cancel-select') { subtaskSelectMode = false; renderSubtasks(); return; }
    if (actSub === 'delete-selected') {
      const ids = Array.from(document.querySelectorAll('.subtask-select:checked')).map(c => c.dataset.subSelect);
      modalSubtasks = modalSubtasks.filter(s => !ids.includes(s.id));
      subtaskSelectMode = false;
      renderSubtasks();
      toast(ids.length ? `已删除 ${ids.length} 条子任务` : '请先选择要删除的子任务', ids.length ? 'ok' : 'err');
      return;
    }
    const idx = modalSubtasks.findIndex(s => s.id === sid);
    if (idx < 0) return;
    const s = modalSubtasks[idx];
    if (actSub === 'del') modalSubtasks.splice(idx, 1);
    if (actSub === 'toggle') {
      s.status = s.status === 'done' ? 'todo' : 'done';
      s.completedAt = s.status === 'done' ? Date.now() : null;
    }
    if (actSub === 'doing') { s.status = 'doing'; s.completedAt = null; }
    if (actSub === 'pause') {
      s.status = s.status === 'paused' ? 'doing' : 'paused';
      s.completedAt = null;
    }
    renderSubtasks(); return;
  }
  if (e.target.closest('[data-modal-close]') || e.target.id === 'modal-backdrop') {
    const did = detailGoalId, back = detailReturn; closeModal();
    if (back && did) { detailGoalId = did; detailReturn = false; setTimeout(paintGoalDetail, 0); }
    return;
  }
  if (e.target.closest('#modal-submit') && modalSubmit) {
    const did = detailGoalId, back = detailReturn;
    if (modalSubmit() !== false) {
      closeModal();
      if (back && did) { detailGoalId = did; detailReturn = false; setTimeout(paintGoalDetail, 0); }
    }
    return;
  }
  const modalDel = e.target.closest('[data-act="modal-del"]');
  if (modalDel) {
    const did = detailGoalId, back = detailReturn;
    closeModal();
    deleteEntry(modalDel.dataset.id, () => {
      if (back && did) { detailGoalId = did; detailReturn = false; setTimeout(paintGoalDetail, 0); }
    });
    return;
  }
  const taskPick = e.target.closest('[data-task]');
  if (taskPick) { state.focus.runtime.taskId = taskPick.dataset.task || null; commit(); closeModal(); toast('已更新专注任务', 'ok'); return; }

  const quick = e.target.closest('[data-open]');
  if (quick) { openResource(quick.dataset.open); return; }
  const si = e.target.closest('[data-search-i]');
  if (si && $('#search-results')._items) { switchView($('#search-results')._items[Number(si.dataset.searchI)].view); $('#search-results').classList.remove('show'); $('#global-search').value = ''; return; }

  const viewBtn = e.target.closest('[data-res-view]');
  if (viewBtn) {
    resView = viewBtn.dataset.resView === 'list' ? 'list' : 'grid';
    try { localStorage.setItem('wb-res-view', resView); } catch (err) {}
    renderResources(); return;
  }
  const tab = e.target.closest('.tab');
  if (tab) {
    if (tab.dataset.type) { resFilter.type = tab.dataset.type; $$('#resource-tabs .tab').forEach(t => t.classList.toggle('active', t === tab)); renderResources(); }
    if (tab.dataset.todoRange) { todoRange = tab.dataset.todoRange; $$('#todo-tabs .tab').forEach(t => t.classList.toggle('active', t === tab)); renderTodoList(); }
    return;
  }
  const mode = e.target.closest('.mode');
  if (mode) { setFocusMode(mode.dataset.mode); return; }
  const pm = e.target.closest('.plan-mode');
  if (pm) { setPlanMode(pm.dataset.planMode); return; }

  const inQuick = e.target.closest('.cal-quick-box');
  if (inQuick && !e.target.closest('[data-act]')) return;
  const btn = e.target.closest('[data-act]');
  const cell = e.target.closest('.cal-cell');
  const wkCol = e.target.closest('.wk-col');
  if (!btn && wkCol) { calSelected = wkCol.dataset.date; planModal(null, wkCol.dataset.date, weekTimeFromPointer(e, wkCol)); return; }
  if (!btn && cell) { calSelected = cell.dataset.date; planModal(null, cell.dataset.date, timeFromPointer(e, cell)); return; }
  if (!btn) return;
  const id = btn.dataset.id, act2 = btn.dataset.act;
  if (detailGoalId && ['toggle', 'doing', 'pause', 'del'].includes(act2)) {
    setTimeout(() => { if (detailGoalId && $('#modal-backdrop').classList.contains('show')) paintGoalDetail(); }, 0);
  }
  if (act2 === 'quick-cancel') { removeQuickBox(); return; }
  if (act2 === 'quick-detail') { quickDetail(); return; }
  if (act2 === 'go-folder' || act2 === 'open-folder') {
    resFilter.folderId = id || ''; resFilter.q = '';
    const si = $('#resource-search'); if (si) si.value = '';
    renderResources(); return;
  }
  if (act2 === 'edit-folder') { const f = resFolder(id); if (f) folderModal(f); return; }
  if (act2 === 'del-folder') { deleteFolder(id); return; }
  if (act2 === 'dash-folder') {
    switchView('resources'); resFilter.folderId = id; resFilter.q = '';
    const si = $('#resource-search'); if (si) si.value = '';
    renderResources(); return;
  }
  const item = state.resources.find(x => x.id === id) || state.goals.find(x => x.id === id) || state.plans.find(x => x.id === id) || state.countdowns.find(x => x.id === id);
  if (act2 === 'open') openResource(id);
  else if (act2 === 'copy') { const r = state.resources.find(x => x.id === id); if (r) navigator.clipboard?.writeText(r.url).then(() => toast('路径已复制', 'ok')); }
  else if (act2 === 'pin') { const r = state.resources.find(x => x.id === id); if (r) { r.pinned = !r.pinned; commit(); } }
  else if (act2 === 'toggle') setTaskStatus(id, (state.plans.find(x => x.id === id)?.status === 'done') ? 'todo' : 'done');
  else if (act2 === 'doing') setTaskStatus(id, 'doing');
  else if (act2 === 'pause') setTaskStatus(id, 'paused');
  else if (act2 === 'cal-more') { const d = btn.dataset.date; if (calExpanded.has(d)) calExpanded.delete(d); else calExpanded.add(d); renderCalendar(); }
  else if (act2 === 'wk-allday-toggle') { wkAlldayFolded = !wkAlldayFolded; try { localStorage.setItem('wb-wk-allday-folded', wkAlldayFolded ? '1' : '0'); } catch (e) {} renderWeek(); }
  else if (act2 === 'type-filter') { setTypeFilter(btn.dataset.value); }
  else if (act2 === 'goal-detail') { goalDetail(id); }
  else if (act2 === 'goal-add-task' || act2 === 'goal-decompose') {
    if (detailGoalId) detailReturn = true;
    if (act2 === 'goal-decompose') decomposeGoal(id);
    else { const g = state.goals.find(x => x.id === id); planModal(null, dateStr()); setTimeout(() => { const s = $('[name=goalId]'); if (s && g) s.value = g.id; }, 50); }
  }
  else if (act2 === 'gantt-task') { const t = state.plans.find(x => x.id === id); if (t) { if (detailGoalId) detailReturn = true; planModal(t); } }
  else if (act2 === 'cal-add') { calSelected = btn.dataset.date; planModal(null, btn.dataset.date, '09:00'); }
  else if (act2 === 'chip') { calSelected = state.plans.find(x => x.id === id)?.date || calSelected; planModal(state.plans.find(x => x.id === id)); }
  else if (act2 === 'inc') incrementGoal(id);
  else if (act2 === 'decompose') decomposeGoal(id);
  else if (act2 === 'edit') {
    if (detailGoalId) detailReturn = true; // 从目标明细进入编辑，保存/删除后返回明细
    if (state.resources.some(x => x.id === id)) resourceModal(item);
    else if (state.goals.some(x => x.id === id)) goalModal(item);
    else if (state.plans.some(x => x.id === id)) planModal(item);
    else if (state.countdowns.some(x => x.id === id)) countdownModal(item);
  }
  else if (act2 === 'del') deleteEntry(id);
});

$('#resource-search').addEventListener('input', e => { resFilter.q = e.target.value; renderResources(); });
$('#dash-type-trigger')?.addEventListener('click', e => {
  e.stopPropagation();
  const menu = $('#dash-type-menu'); if (!menu) return;
  const willOpen = !menu.classList.contains('open');
  if (willOpen) {
    const r = e.currentTarget.getBoundingClientRect();
    menu.style.left = Math.min(r.left, window.innerWidth - 140) + 'px';
    menu.style.top = (r.bottom + 4) + 'px';
  }
  menu.classList.toggle('open', willOpen);
});
document.addEventListener('click', e => {
  if (!e.target.closest('#dash-type-filter')) closeDashTypeMenu();
});
$('[data-action="quick-add-plan"]')?.addEventListener('click', e => { e.stopPropagation(); quickAddTask(); });
function addTodoQuick() {
  const el = $('#todo-quick-input'); const title = el.value.trim();
  if (!title) { toast('先写点内容', 'err'); return; }
  const now = new Date(), t = pad(now.getHours()) + ':' + pad(now.getMinutes());
  state.plans.push({ id: uid(), title, date: dateStr(), endDate: dateStr(), start: t, priority: 'medium', category: 'work', estimate: 0, goalId: '', note: '', status: 'todo', completedAt: null, createdAt: Date.now() });
  el.value = ''; commit(); toast('待办已添加 ' + t, 'ok');
}
$('#todo-quick-btn').addEventListener('click', addTodoQuick);
$('#todo-quick-input').addEventListener('keydown', e => { if (e.key === 'Enter') addTodoQuick(); });
function calShift(delta) {
  if (calView === 'week') calCursor.setDate(calCursor.getDate() + delta * 7);
  else calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + delta, 1);
  calExpanded.clear(); renderCalendar();
}
$('#cal-prev').addEventListener('click', () => calShift(-1));
$('#cal-next').addEventListener('click', () => calShift(1));
$('#cal-today').addEventListener('click', () => { calCursor = new Date(); calSelected = dateStr(); calExpanded.clear(); renderCalendar(); });
$$('.cal-view-tab').forEach(b => b.addEventListener('click', () => { calView = b.dataset.calView; calExpanded.clear(); renderCalendar(); }));
$('#ai-log-btn').addEventListener('click', openAILogModal);
$('#ai-log-settings-btn').addEventListener('click', openAILogModal);
$('#export-csv-btn').addEventListener('click', exportCSV);
$('#export-log-btn').addEventListener('click', exportLog);
$('#big-toggle')?.addEventListener('click', toggleFocus);
$('#focus-toggle').addEventListener('click', toggleFocus);
$('#mini-play').addEventListener('click', toggleFocus);
$('#big-reset')?.addEventListener('click', () => { state.focus.runtime.running = false; state.focus.runtime.total = focusTotal(); state.focus.runtime.remaining = state.focus.runtime.total; commit(); });
$('#focus-reset').addEventListener('click', () => { state.focus.runtime.running = false; state.focus.runtime.total = focusTotal(); state.focus.runtime.remaining = state.focus.runtime.total; commit(); });
$('#big-skip')?.addEventListener('click', () => advanceFocus(false));
$('#focus-skip').addEventListener('click', () => advanceFocus(false));
$('#pick-focus-task').addEventListener('click', pickFocusTask);
$('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
$('#theme-btn').addEventListener('click', () => { state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark'; commit(); });
$('#save-settings').addEventListener('click', saveSettings);
$('#export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = '工作台备份-' + dateStr() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast('备份已导出', 'ok');
});
$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('bad');
      localStorage.setItem(STORE_KEY, JSON.stringify(d));
      state = loadState();
      lastActivitySnap = activitySnap();
      commit(); toast('备份已导入', 'ok');
    } catch (err) { toast('文件格式不正确', 'err'); }
    e.target.value = '';
  };
  reader.readAsText(file);
});
$('#clear-btn').addEventListener('click', () => {
  if (!window.confirm('确定清空所有数据吗？此操作不可恢复，建议先导出备份。')) return;
  localStorage.removeItem(STORE_KEY);
  state = defaultState(); commit(); toast('数据已清空', 'ok');
});
/* ---- 跨端同步 UI ---- */
$('#sync-badge').addEventListener('click', () => { switchView('settings'); setTimeout(() => $('#sync-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80); });
$('#sync-urls-btn').addEventListener('click', () => { switchView('settings'); setTimeout(() => $('#sync-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80); });
$('#sync-now-btn').addEventListener('click', async () => {
  if (!SYNC.available) await probeSync({ force: true });
  if (SYNC.connected) { await pushRemote(); await pullRemote(); }
  renderSyncSettings(); toast(SYNC.connected ? '同步完成' : '同步服务不可用，将在联网后自动重试', SYNC.connected ? 'ok' : 'err');
});
$('#sync-origin-save')?.addEventListener('click', () => setSyncOrigin($('#sync-origin-input')?.value));
$('#sync-origin-input')?.addEventListener('keydown', e => { if (e.key === 'Enter') setSyncOrigin(e.target.value); });
window.addEventListener('online', () => { probeSync({ force: true }); refreshNetworkInfo(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !SYNC.available) probeSync({ force: true }); });
async function installPWA() {
  if (SYNC.installPrompt) {
    try {
      await SYNC.installPrompt.prompt();
      const choice = await SYNC.installPrompt.userChoice;
      SYNC.installPrompt = null;
      renderSyncSettings();
      toast(choice && choice.outcome === 'accepted' ? '已添加到主屏幕' : '已取消安装', choice && choice.outcome === 'accepted' ? 'ok' : '');
    } catch (e) { toast('安装未成功，请按下方说明手动添加', 'err'); }
    return;
  }
  const tip = $('.sync-install-tip');
  if (tip) {
    tip.scrollIntoView({ behavior: 'smooth', block: 'center' });
    tip.classList.add('flash');
    setTimeout(() => tip.classList.remove('flash'), 1600);
  }
  toast('iPhone：分享 → 添加到主屏幕；安卓：菜单 → 安装应用');
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  SYNC.installPrompt = e;
  renderSyncSettings();
});
window.addEventListener('appinstalled', () => {
  SYNC.installPrompt = null;
  toast('工作台已安装到主屏幕', 'ok');
  renderSyncSettings();
});
document.addEventListener('click', async e => {
  const copy = e.target.closest('#sync-url-copy');
  if (copy) {
    const v = $('#sync-url-text') ? $('#sync-url-text').value : SYNC.origin;
    try { await navigator.clipboard.writeText(v); toast('地址已复制', 'ok'); } catch (err) { toast('复制失败，请手动选取', 'err'); }
  }
  const lanCopy = e.target.closest('#sync-lan-copy');
  if (lanCopy) {
    const u = lanEntryUrl();
    try { await navigator.clipboard.writeText(u); toast('局域网地址已复制', 'ok'); } catch (err) { toast('复制失败，请手动选取', 'err'); }
    return;
  }
  const refresh = e.target.closest('#sync-url-refresh');
  if (refresh) {
    refresh.disabled = true;
    await refreshNetworkInfo();
    toast('已重新获取当前电脑 IP', 'ok');
    return;
  }
  const save = e.target.closest('#sync-url-save');
  if (save) {
    const raw = ($('#sync-url-text')?.value || '').trim();
    let origin = '';
    try { origin = new URL(raw).origin; } catch (err) {}
    if (!/^https?:\/\//.test(origin)) { toast('地址格式不正确，示例：http://192.168.1.10:8787', 'err'); return; }
    SYNC.shareUrlOverride = origin;
    try { localStorage.setItem('wb-share-url', origin); } catch (err) {}
    renderSyncSettings();
    toast('访问地址已保存，二维码已更新', 'ok');
    return;
  }
  const reset = e.target.closest('#sync-url-reset');
  if (reset) {
    SYNC.shareUrlOverride = '';
    try { localStorage.removeItem('wb-share-url'); } catch (err) {}
    await refreshNetworkInfo();
    toast('已恢复自动获取电脑 IP', 'ok');
    return;
  }
  const openSecure = e.target.closest('#sync-open-secure');
  if (openSecure) {
    const target = secureOrigin();
    if (!target) { toast('未获取到 HTTPS 地址，请点「刷新 IP」', 'err'); return; }
    window.location.href = target;
    return;
  }
  const recheck = e.target.closest('#pwa-recheck');
  if (recheck) {
    await refreshPwaStatus(); renderSyncSettings();
    toast(PWA.ready ? '离线已就绪' : '仍有问题，请按上方步骤检查证书信任', PWA.ready ? 'ok' : 'err');
    return;
  }
  const retry = e.target.closest('#pwa-retry');
  if (retry) {
    retry.disabled = true;
    registerPWA(true);
    await new Promise(r => setTimeout(r, 1200));
    await refreshPwaStatus(); renderSyncSettings();
    toast(PWA.ready ? '离线初始化成功' : '初始化未完成，请确认已在 HTTPS 页面且证书已信任', PWA.ready ? 'ok' : 'err');
    return;
  }
  if (e.target.closest('#sync-install-btn')) installPWA();
});
document.addEventListener('click', e => {
  if (e.target.closest('#pwa-banner')) {
    // 非安全上下文（自签证书/HTTP）手机上无法离线，直接引导到在线版，避免用户困在证书步骤
    if (!PWA.secure && ONLINE_PWA_URL) {
      try { window.open(ONLINE_PWA_URL, '_blank', 'noopener,noreferrer'); }
      catch (err) { location.href = ONLINE_PWA_URL; }
      return;
    }
    switchView('settings');
    setTimeout(() => $('#sync-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target && e.target.id === 'sync-url-text') {
    e.preventDefault(); $('#sync-url-save')?.click();
  }
});

/* ---- 桌面壳窗口控制 ---- */
async function initDesktopChrome() {
  const api = window.WorkbenchAPI;
  if (!api || !api.isDesktop) return;
  const bar = $('#winbar'); if (bar) bar.hidden = false;
  let st = { alwaysOnTop: true, opacity: 100, clickThrough: false, maximized: false };
  try {
    const env = await api.getEnv();
    if (env && env.ok && env.port) SYNC.origin = 'http://127.0.0.1:' + env.port;
  } catch (e) {}
  try { const r = await api.getWinState(); if (r && r.ok) st = r; } catch (e) {}
  const ops = [100, 90, 80, 70, 60];
  const paint = () => {
    const topBtn = $('#wb-top-toggle'), thruBtn = $('#wb-through-toggle');
    if (topBtn) topBtn.classList.toggle('active', !!st.alwaysOnTop);
    if (thruBtn) thruBtn.classList.toggle('active', !!st.clickThrough);
  };
  paint();
  $('#wb-top-toggle')?.addEventListener('click', async () => { st.alwaysOnTop = !st.alwaysOnTop; await api.setAlwaysOnTop(st.alwaysOnTop); paint(); toast(st.alwaysOnTop ? '已临时置顶（可正常切换其他程序）' : '已取消置顶，可正常切换窗口', 'ok'); });
  $('#wb-through-toggle')?.addEventListener('click', async () => { st.clickThrough = !st.clickThrough; await api.setClickThrough(st.clickThrough); paint(); toast(st.clickThrough ? '鼠标已穿透（Ctrl+Alt+I 恢复）' : '已恢复鼠标交互', 'ok'); });
  $('#wb-opacity-cycle')?.addEventListener('click', async () => { const i = ops.indexOf(st.opacity); st.opacity = ops[(i + 1) % ops.length]; await api.setOpacity(st.opacity); toast('透明度 ' + st.opacity + '%', 'ok'); });
  $('#wb-hide')?.addEventListener('click', () => api.hideWindow());
  const paintFold = folded => {
    document.body.classList.toggle('win-folded', !!folded);
    const b = $('#wb-fold'); if (b) { b.textContent = folded ? '⌄' : '⌃'; b.classList.toggle('active', !!folded); b.title = folded ? '展开窗口（双击此栏 / Ctrl+Alt+F / Alt+F）' : '折叠到顶部（双击此栏 / Ctrl+Alt+F / Alt+F）'; }
  };
  const doFold = async () => { try { const r = await api.toggleFold(); if (r && r.ok) paintFold(r.folded); } catch (e) {} };
  $('#wb-fold')?.addEventListener('click', doFold);
  try { const f = await api.getFoldState(); if (f && f.ok) paintFold(f.folded); } catch (e) {}
  const paintMax = () => { const b = $('#wb-max'); if (b) b.classList.toggle('active', !!st.maximized); };
  paintMax();
  $('#wb-max')?.addEventListener('click', async () => { try { const r = await api.toggleMaximize(); if (r && r.ok) { st.maximized = r.maximized; paintMax(); } } catch (e) {} });
  // 顶部菜单栏：单击标题 / 双击菜单栏任意空白处折叠；双击左上角 ⠿ 或右侧工具区切换 Mac 式三色按钮
  $('.winbar-title')?.addEventListener('click', e => { if (e.detail > 1) return; doFold(); });
  $('#winbar')?.addEventListener('dblclick', e => {
    if (e.target.closest('button,.winbar-grip,.winbar-tools,[data-winbtn]')) return;
    doFold();
  });
  // 顶栏拖动：Electron 的 CSS drag 区会吞掉 dblclick，改用 IPC 拖动，双击/拖动可共存
  let barDrag = null;
  bar?.addEventListener('mousedown', e => {
    if (e.button !== 0 || st.maximized || e.target.closest('button,.winbar-tools')) return;
    barDrag = { x: e.screenX, y: e.screenY };
    api.winDragStart?.({ x: e.screenX, y: e.screenY });
  });
  document.addEventListener('mousemove', e => {
    if (!barDrag) return;
    api.winDragMove?.({ x: e.screenX, y: e.screenY });
  });
  document.addEventListener('mouseup', () => {
    if (!barDrag) return;
    barDrag = null;
    api.winDragEnd?.();
  });
  const toggleWinBtns = () => document.body.classList.toggle('win-btns-visible');
  $('.winbar-grip')?.addEventListener('dblclick', e => { e.stopPropagation(); toggleWinBtns(); });
  $('.winbar-tools')?.addEventListener('dblclick', e => {
    if (e.target.closest('button')) return;
    e.stopPropagation(); toggleWinBtns();
  });
  $$('[data-winbtn]').forEach(btn => btn.addEventListener('click', async e => {
    e.stopPropagation();
    const k = btn.dataset.winbtn;
    try {
      if (k === 'min') await api.minimizeWindow();
      else if (k === 'close') await api.closeWindow();
      else { const r = await api.toggleMaximize(); if (r && r.ok) { st.maximized = r.maximized; paintMax(); } }
    } catch (err) {}
  }));
  $('#wb-pet')?.addEventListener('click', () => api.enterPet());
  $('#wb-todo')?.addEventListener('click', () => api.enterTodoPanel && api.enterTodoPanel());
  if (api.onCommand) api.onCommand(async d => {
    if (d && d.type === 'fold-changed') { paintFold(d.folded); return; }
    if (!d || d.type !== 'todo-changed') return;
    await pullRemote();
    const p = state.plans.find(x => x.id === d.id);
    if (!p || !d.prevStatus || p.status !== d.status) return;
    let dirty = false;
    if (d.prevStatus === 'done' && p.status !== 'done') { applyGoalDelta(p, -1); dirty = true; }
    if (d.prevStatus !== 'done' && p.status === 'done') { applyGoalDelta(p, 1); rollForever(p); dirty = true; }
    if (dirty) {
      pushActivity(p.status === 'done' ? 'done' : 'update', `${p.status === 'done' ? '完成' : '恢复'}任务「${p.title}」`);
      commit();
    }
  });
}

/* ---- 手机端 ---- */
$$('.mnav').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
$('#mobile-fab')?.addEventListener('click', () => planModal(null));

/* ---- 子任务：字段联动、拖拽排序 ---- */
document.addEventListener('input', e => {
  const el = e.target.closest?.('[data-sub-field]'); if (!el) return;
  const s = modalSubtasks.find(x => x.id === el.dataset.subId); if (!s) return;
  s[el.dataset.subField] = el.value;
  if (el.dataset.subField === 'status') { s.completedAt = s.status === 'done' ? Date.now() : null; renderSubtasks(); }
});
/* 子任务状态改用快捷按钮：对号=完成/恢复，暂停=进行中/暂停，删除=移除 */
let subtaskDragId = null;
document.addEventListener('dragstart', e => {
  const row = e.target.closest?.('.subtask-row'); if (!row) return;
  subtaskDragId = row.dataset.subId;
  if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', subtaskDragId); }
});
document.addEventListener('dragover', e => { if (subtaskDragId && e.target.closest?.('.subtask-row')) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (!subtaskDragId) return;
  const row = e.target.closest?.('.subtask-row'); if (!row) return;
  e.preventDefault();
  if (collectSubtasks(false).length !== modalSubtasks.length) renderSubtasks();
  const from = modalSubtasks.findIndex(s => s.id === subtaskDragId), to = modalSubtasks.findIndex(s => s.id === row.dataset.subId);
  if (from >= 0 && to >= 0 && from !== to) { modalSubtasks.splice(to, 0, modalSubtasks.splice(from, 1)[0]); renderSubtasks(); }
  subtaskDragId = null;
});
document.addEventListener('dragend', () => { subtaskDragId = null; });

let vaultSearchTimer = null;
document.addEventListener('input', e => {
  if (e.target.id !== 'vault-search') return;
  const v = e.target.value; clearTimeout(vaultSearchTimer);
  vaultSearchTimer = setTimeout(() => {
    vaultState.search = v; renderVault();
    const el = $('#vault-search'); if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (x) {} }
  }, 220);
});
$('#global-search').addEventListener('input', e => doSearch(e.target.value));
$('#global-search').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = ''; doSearch(''); } });
document.addEventListener('change', e => {
  if (e.target.id !== 'subtask-select-all') return;
  const on = !!e.target.checked;
  $$('.subtask-select').forEach(c => { c.checked = on; });
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'subtask-quick-input' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault(); quickAddSubtask(); return;
  }
  if (e.target.classList?.contains('cal-quick-input')) {
    if (e.key === 'Enter') { e.preventDefault(); quickCreate(); return; }
    if (e.key === 'Escape') { e.preventDefault(); removeQuickBox(); return; }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#global-search').focus(); }
  if (e.key === 'Escape') {
    const modalEl = $('#modal-backdrop'), sideEl = $('#sidebar'), searchEl = $('#global-search');
    if (modalEl?.classList.contains('show')) { closeModal(); }
    else if (sideEl?.classList.contains('open')) { sideEl.classList.remove('open'); }
    else if ($('.cal-quick-box')) { removeQuickBox(); }
    else if (searchEl?.value) { searchEl.value = ''; doSearch(''); }
    else if (goBackPage()) { e.preventDefault(); }
    else { doSearch(''); }
  }
});

/* ============ 启动 ============ */
function tickClock() {
  const now = new Date();
  $('#clock-time').textContent = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  $('#clock-date').textContent = `${now.getMonth() + 1}月${now.getDate()}日 ${weekNames[now.getDay()]}`;
}
document.body.classList.add('dash-fit'); renderAll(); tickClock(); refreshVault();
/* 工作时间段自动切换默认过滤：仅当当天未手动选择、且当前在首页时生效 */
setInterval(() => {
  if (storedTypeFilter()) return;
  if (!$('#view-dashboard')?.classList.contains('active')) return;
  const want = isWorkHoursNow() ? 'work' : 'all';
  if (want !== typeFilter) { typeFilter = want; renderDashTypeSelect(); renderDashboard(); }
}, 60000);
setInterval(tickClock, 1000);
setInterval(focusTick, 1000);
setInterval(activeTick, 1000);
setInterval(() => { if ($('#view-dashboard')?.classList.contains('active')) renderHealth(); }, 30000);
setInterval(() => { renderCountdowns(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { activeTick(); saveActiveState(); }
  else { _activeLast = Date.now(); }
});
window.addEventListener('beforeunload', () => { activeTick(); saveActiveState(); });
// 桌面壳初始化（拿实际端口）后再连同步，避免端口递增时连错
Promise.resolve(initDesktopChrome()).catch(() => {}).then(async () => {
  if (isLanHttpPage()) {
    // 局域网 HTTP 页面：同源直连电脑同步服务，云服停/断网都能自动同步
    SYNC.available = false;
    await probeSync({ force: true });
    updateSyncBadge(); renderSyncSettings();
    return;
  }
  if (CLOUD.enabled) {
    // 公网 PWA：先走云端；云失败会自动降级探测局域网
    await probeSync({ force: true });
    updateSyncBadge(); renderSyncSettings();
    return;
  }
  await refreshNetworkInfo();
  await probeSync({ force: true });
  await refreshNetworkInfo();
  updateSyncBadge(); renderSyncSettings();
});
setInterval(() => { if (SYNC.connected) renderSyncSettings(); }, 15000);
// PWA：仅安全上下文注册离线缓存；桌面 file:// 壳跳过
function registerPWA(force) {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    refreshPwaStatus(); return;
  }
  navigator.serviceWorker.register('./sw.js' + (force ? '?retry=' + Date.now() : ''))
    .then(reg => {
      PWA.registered = true;
      if (navigator.serviceWorker.controller) PWA.controlled = true;
      if (reg && reg.waiting && !navigator.serviceWorker.controller) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      refreshPwaStatus();
    })
    .catch(err => { PWA.error = String(err && err.message || err); refreshPwaStatus(); });
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { refreshPwaStatus().then(renderSyncSettings); });
  registerPWA();
  window.addEventListener('load', () => refreshPwaStatus(), { once: true });
}
setTimeout(() => refreshPwaStatus(), 2500);
