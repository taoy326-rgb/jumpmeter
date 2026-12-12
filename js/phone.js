// JumpMeter · 上传区里的「手机扫码上传」（电脑这一侧）
// 和「电脑上传」（选择 / 拖入 / 粘贴，见 core.js）并排放在「开始测量」卡片里。直接双击 index.html 就能用，不用运行任何程序。
// 原理：手机扫码打开放在网上的上传页（phone.html，地址见 PHONE_PAGE），通过 WebRTC 点对点直接把原视频文件发给这个网页。
// 信令（双方互相找到对方）用 PeerJS 的免费公共服务器；视频本身走 Wi-Fi 点对点（加密），不经过任何云存储，也不转码。
// 协议（DataChannel，serialization: 'raw'）：手机 → {t:'meta',name,size,type} → 若干 ArrayBuffer 块 → {t:'end'}；
//                                             电脑 → {t:'ready'} / {t:'progress',got} / {t:'done',size} / {t:'busy'}
'use strict';
// ↓ 手机上传页的网址（部署后改这里）。二维码 = PHONE_PAGE + '#' + 本页的连接码。
const PHONE_PAGE = window.JM_PHONE_PAGE || 'https://taoy326-rgb.github.io/jumpmeter/phone.html';
// ↓ PeerJS 信令服务器，留空 = 用 PeerJS 免费公共服务器（0.peerjs.com）。以后可以换成自己的。
const PEER_OPTS = window.JM_PEER_OPTS || {};

let phonePeer = null, phoneId = null, phoneRx = null, phoneRetryTimer = null, phoneKeepTimer = null;
const PHONE_ICON = $('upQr').innerHTML;
const escapeHtmlP = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mbP = b => (b / 1048576).toFixed(1) + ' MB';

function qrSvg(text, cls) {
  try { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace('<svg ', `<svg class="${cls}" `); }
  catch (e) { console.warn(e); return ''; }
}
function phoneStatus(text, idle) {
  const el = $('phoneStatus');
  el.hidden = !text; el.textContent = text || ''; el.classList.toggle('idle', !!idle);
}
const IOS_TIP = `<div class="ph-ios"><b>iPhone 必看：</b>别直接从「照片图库」选，iPhone 会压缩转码、掉帧（60 fps 可能变 30 fps 以下）。
  先在「照片」里把视频 <b>分享 → 存储到文件</b>，再在上传页点「选择视频 → <b>选取文件</b>」。上传页会显示帧率，方便核对。</div>`;

function phoneRenderOff(msg) {
  $('upPhone').classList.add('off'); $('upQr').classList.remove('on'); $('upQr').innerHTML = PHONE_ICON;
  $('upPhoneSub').innerHTML = msg;
  $('phoneHelpBody').innerHTML = `<p>手机扫码需要电脑能上网（用来让手机和电脑互相找到对方，视频本身不经过网络服务器）。</p>${IOS_TIP}`;
  phoneStatus('');
}
function phoneRenderQR() {
  const url = PHONE_PAGE + '#' + phoneId;
  $('upPhone').classList.remove('off'); $('upQr').classList.add('on');
  $('upQr').innerHTML = qrSvg(url, 'qr');
  $('upPhoneSub').textContent = '用手机相机或微信扫码 · 点二维码放大';
  $('qrZoomCode').innerHTML = qrSvg(url, 'qr-big');
  if (!phoneRx) phoneStatus('等待手机上传…传完会自动载入');
  $('phoneHelpBody').innerHTML = `<ol>
      <li>用手机相机（或微信）扫二维码（点小二维码可以放大），打开上传页。</li>
      <li>选视频、点上传，传完这里会<b>自动载入</b>。</li>
      <li>手机和电脑最好连<b>同一个 Wi-Fi</b>，传得最快。</li>
    </ol>${IOS_TIP}
    <p class="note">视频从手机直接点对点传到这个网页（加密），不上传到任何云端，也不压缩。关掉或刷新本页后二维码会变，需要重新扫。</p>`;
}

function phoneStart() {
  clearTimeout(phoneRetryTimer);
  if (typeof Peer === 'undefined') { phoneRenderOff('手机上传组件没加载成功，请刷新页面'); return; }
  if (phonePeer) { try { phonePeer.destroy(); } catch {} }
  phoneRenderOff('正在准备二维码…');
  const id = 'jm-' + Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  const peer = new Peer(id, Object.assign({ debug: 1 }, PEER_OPTS));
  phonePeer = peer;
  peer.on('open', pid => { if (peer !== phonePeer) return; phoneId = pid; phoneRenderQR(); });
  peer.on('connection', conn => phoneAccept(conn));
  peer.on('disconnected', () => { if (peer === phonePeer && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch {} }, 1500); });
  // keep the QR code usable: the signaling socket can drop after the laptop sleeps or the network changes
  clearInterval(phoneKeepTimer);
  phoneKeepTimer = setInterval(() => {
    if (peer !== phonePeer) return clearInterval(phoneKeepTimer);
    if (peer.destroyed) { phoneId = null; phoneStart(); }
    else if (peer.disconnected) { try { peer.reconnect(); } catch {} }
  }, 10000);
  peer.on('error', err => {
    if (peer !== phonePeer) return;
    console.warn('[phone] peer error', err.type, err);
    if (['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id', 'browser-incompatible'].includes(err.type) && !phoneId) {
      phoneRenderOff(err.type === 'browser-incompatible' ? '这个浏览器不支持手机上传，请用 Chrome 或 Edge' : '连不上网络，暂时不能用手机上传，正在重试…（电脑上传不受影响）');
      phoneRetryTimer = setTimeout(phoneStart, 8000);
    }
  });
}

function phoneAccept(conn) {
  let rx = null, opened = false;
  if (!phoneRx) phoneStatus('手机正在连接…');
  const pc = conn.peerConnection;
  if (pc) pc.addEventListener('iceconnectionstatechange', () => {
    if (pc.iceConnectionState === 'failed' && !opened && !phoneRx)
      phoneStatus('手机连不上这台电脑（直连不通）。请确认手机和电脑连同一个 Wi-Fi（不是访客网络），并关掉电脑上的 VPN / 加速器 / 代理，然后刷新本页重新扫码。', true);
  });
  conn.on('open', () => { opened = true; if (phoneRx) conn.send(JSON.stringify({ t: 'busy' })); else conn.send(JSON.stringify({ t: 'ready' })); });
  conn.on('data', data => {
    if (typeof data === 'string') {
      let m; try { m = JSON.parse(data); } catch { return; }
      if (m.t === 'hello') phoneStatus('手机已连接，等待选择视频…');
      if (m.t === 'meta') {
        if (phoneRx && phoneRx.conn !== conn) { conn.send(JSON.stringify({ t: 'busy' })); return; }
        rx = phoneRx = { conn, name: String(m.name || 'video.mp4'), size: +m.size || 0, type: String(m.type || ''), parts: [], got: 0, lastAck: 0, t0: Date.now() };
        phoneStatus(`正在接收手机视频「${rx.name}」 0%`);
      } else if (m.t === 'end' && rx) {
        phoneFinish(rx);
      } else if (m.t === 'cancel' && rx) { phoneRx = rx = null; phoneStatus('手机取消了上传。等待手机上传…'); }
      return;
    }
    if (!rx) return;
    const buf = data instanceof ArrayBuffer ? data : (data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : null);
    if (!buf) return;
    rx.parts.push(buf); rx.got += buf.byteLength;
    if (rx.got - rx.lastAck >= 1048576 || rx.got === rx.size) {
      rx.lastAck = rx.got;
      conn.send(JSON.stringify({ t: 'progress', got: rx.got }));
      const s = (Date.now() - rx.t0) / 1000;
      phoneStatus(`正在接收手机视频「${rx.name}」 ${Math.floor(100 * rx.got / Math.max(1, rx.size))}% · ${mbP(rx.got)} / ${mbP(rx.size)}` + (s > 1 ? ` · ${(rx.got / 1048576 / s).toFixed(1)} MB/s` : ''));
    }
  });
  conn.on('close', () => { if (rx && phoneRx === rx) { phoneRx = null; phoneStatus('手机断开了，视频没有传完。请在手机上重新上传。', true); } });
}

async function phoneFinish(rx) {
  const conn = rx.conn;
  if (rx.got !== rx.size) {
    phoneRx = null; conn.send(JSON.stringify({ t: 'error', msg: 'size' }));
    phoneStatus(`视频没有传完整（${mbP(rx.got)} / ${mbP(rx.size)}），请在手机上重新上传。`, true); return;
  }
  const ext = (rx.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  const type = rx.type.startsWith('video/') ? rx.type : (ext === '.mov' ? 'video/quicktime' : 'video/mp4');
  const f = new File(rx.parts, rx.name, { type, lastModified: Date.now() });
  rx.parts = null; phoneRx = null;
  conn.send(JSON.stringify({ t: 'done', size: f.size }));
  if (!currentFile) phoneLoad(f); else phoneOffer(f);
}
function phoneOffer(f) {
  qrZoomClose();
  phoneStatus(`收到手机视频「${f.name}」`, true);
  const t = $('phoneToast');
  t.innerHTML = `<span>📱 收到手机视频「${escapeHtmlP(f.name)}」</span><button class="cta" id="phoneToastGo">载入分析</button><button class="ghost" id="phoneToastNo">稍后</button>`;
  t.hidden = false;
  $('phoneToastGo').onclick = () => { t.hidden = true; phoneLoad(f); };
  $('phoneToastNo').onclick = () => { t.hidden = true; };
}
async function phoneLoad(f) {
  qrZoomClose();
  loadFile(f);
  phoneStatus(`已载入手机视频「${f.name}」 · 可以继续扫码传下一段`, true);
  // Phone videos only live in this page's memory: offer to keep a copy on the computer (byte-identical original).
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name; a.className = 'up-save'; a.textContent = '保存这段视频到电脑';
  $('phoneStatus').append(' · ', a);
  $('phoneNote').hidden = true;
  // Frame-rate sanity check: a converted copy from the phone usually has ≤30 fps.
  let r = null; try { r = await mp4FrameRate(f); } catch {}
  if (r && r.fps < 50) {
    $('phoneNote').innerHTML = `这段手机视频只有 <b>${Math.round(r.fps)} fps</b>。如果拍摄时用的是 60 / 120 / 240 fps，说明手机传过来的是压缩副本，测量会不准：
      iPhone 请先「存储到文件」再用「选取文件」上传；安卓请从「文件」里选原视频。拍摄时就是 30 fps 的话可以忽略。`;
    $('phoneNote').hidden = false;
  }
}

// Clicking the small QR code opens a big one on top of the page; click outside it, the × button or Esc to close.
const qrZoomOpen = () => { $('qrZoom').hidden = false; };
const qrZoomClose = () => { $('qrZoom').hidden = true; };
const phoneTileClick = () => {
  if (phoneId) qrZoomOpen();
  else { if (!phoneRetryTimer) phoneStart(); $('phoneHelp').open = true; }
};
$('upPhone').onclick = phoneTileClick;
$('upPhone').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); phoneTileClick(); } };
$('qrZoom').onclick = e => { if (!e.target.closest('.qr-zoom-box')) qrZoomClose(); };
$('qrZoomX').onclick = qrZoomClose;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('qrZoom').hidden) qrZoomClose(); });
window.addEventListener('beforeunload', () => { try { phonePeer && phonePeer.destroy(); } catch {} });
phoneStart();
