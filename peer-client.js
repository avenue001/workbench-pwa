/* 手机端设备身份与握手（仅局域网同源可达时生效）。
   公网 PWA 无同源后端，跳过；数据仍通过云同步。 */
(function () {
  'use strict';
  function getDevice() {
    try {
      var d = JSON.parse(localStorage.getItem('wb-device-profile') || 'null');
      if (d && d.id) return d;
    } catch (e) {}
    var bytes = new Uint8Array(8);
    try { crypto.getRandomValues(bytes); } catch (e) { for (var i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256); }
    var id = 'dev_' + Array.from(bytes).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    d = { id: id, name: '手机-' + (navigator.platform || 'mobile').slice(0, 10), type: 'mobile' };
    try { localStorage.setItem('wb-device-profile', JSON.stringify(d)); } catch (e) {}
    return d;
  }
  var self = getDevice();
  window.WB_DEVICE = self;

  async function handshake() {
    // 只在同源服务可达时握手（局域网打开）；公网静态站的 /api/hello 返回非 JSON 会被 catch
    try {
      var r = await fetch('/api/hello', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: self.id, name: self.name, type: self.type,
          stateAt: (typeof state !== 'undefined' && state.updatedAt) || 0, address: '', peers: {} })
      });
      if (!r.ok) return;
      var j = await r.json();
      if (j && j.ok && j.device) window.WB_PEERS = j.peers || {};
    } catch (e) {}
  }
  window.WB_HANDSHAKE = handshake;
  window.addEventListener('load', function () { setTimeout(handshake, 800); });
  setInterval(handshake, 30000);
})();
