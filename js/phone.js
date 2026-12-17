// JumpMeter · 上传区里的「手机扫码上传」（电脑这一侧）
// 和「电脑上传」（选择 / 拖入 / 粘贴，见 core.js）并排放在「开始测量」卡片里。直接双击 index.html 就能用，不用运行任何程序。
// 原理：手机扫码打开放在网上的上传页（phone.html，地址见 PHONE_PAGE），通过 WebRTC 点对点直接把原视频文件发给这个网页。
// 信令（双方互相找到对方）用 PeerJS 的免费公共服务器；视频本身走 Wi-Fi 点对点（加密），不经过任何云存储，也不转码。
// 协议（DataChannel，serialization: 'raw'）：手机 → {t:'meta',name,size,type} → 若干 ArrayBuffer 块 → {t:'end'}；
//                                             电脑 → {t:'ready'} / {t:'progress',got} / {t:'done',size} / {t:'busy'}
'use strict';
// ↓ 手机上传页的网址（部署后改这里）。二维码 = PHONE_PAGE + '#' + 本页的连接码。
const PHONE_PAGE = window.JM_PHONE_PAGE || (location.protocol==='https:'?new URL('phone.html',location.href).href:'https://taoy326-rgb.github.io/jumpmeter/phone.html');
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
let phoneSaveURL=null;
function phoneStatus(text, idle) {
  if(phoneSaveURL){URL.revokeObjectURL(phoneSaveURL);phoneSaveURL=null;}
  $('stopPhone').hidden=!phoneRx; $('renewPhone').disabled=!!phoneRx;
  const el = $('phoneStatus');
  el.hidden = !text; el.textContent = text || ''; el.classList.toggle('idle', !!idle);
}
const IOS_TIP = `<div class="ph-ios">可直接从相册选择，核对帧率后发送。手机页由二维码指向的站点提供，本机更新不会自动更新站点。</div>`;

function phoneRenderOff(msg) {
  $('upPhone').classList.add('off'); $('upQr').classList.remove('on'); $('upQr').innerHTML = PHONE_ICON;
  $('upPhoneSub').innerHTML = msg;
  $('phoneHelpBody').innerHTML = `<p>手机扫码需要电脑能上网（用来让手机和电脑互相找到对方，必要时加密流量会经中继转发）。</p>${IOS_TIP}`;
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
    <p class="note">视频经加密通道传输，必要时使用中继，网页不主动转码。关掉或刷新本页后二维码会变，需要重新扫。</p>`;
}

function phoneStart() {
  $('phoneActions').hidden=false;
  clearTimeout(phoneRetryTimer);phoneRetryTimer=null;phoneId=null;
  if (typeof Peer === 'undefined') { phoneRenderOff('手机上传组件没加载成功，请刷新页面'); return; }
  if (phonePeer) { const old=phonePeer;phonePeer=null;try { old.destroy(); } catch {} }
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
  let rx=null;
  function reply(t,data={}){
    try{conn.send(JSON.stringify({t,...data}));}catch{}
  }
  function clear(){
    if(!rx)return;
    rx.sink.close();
    if(phoneRx===rx)phoneRx=null;
    rx=null;
  }
  function failed(reason){
    if(!rx)return;
    clear();reply('error',{msg:reason});
    phoneStatus(reason==='timeout'?'接收超时。请重新连接手机再发送。':'传输中断，未载入不完整的文件。',true);
  }
  const blocked=()=>runningJob||transcoding||phoneRx||!$('phoneToast').hidden;
  conn.on('open',()=>reply(blocked()?'busy':'ready'));
  conn.on('data',data=>{
    if(typeof data==='string'){
      let m;try{m=JSON.parse(data);}catch{return;}
      if(!m)return;
      if(m.t==='hello'&&!blocked())phoneStatus('手机已连接，等待选择视频…');
      if(m.t==='meta'){
        if(rx)return failed('duplicate');
        if(blocked())return reply('busy');
        let sink;
        try{sink=JMTransfer.receive(m.size,()=>failed('timeout'));}catch{return reply('error',{msg:'size'});}
        rx=phoneRx={sink,verify:m.verify==='crc32',conn,name:String(m.name||'video.mp4'),size:m.size,type:String(m.type||''),got:0,lastAck:0,t0:Date.now(),abort:()=>failed('cancel')};
        phoneStatus('正在接收 '+rx.name+' · 0%');
      }else if(m.t==='end'&&rx){
        try{
          if(rx.verify && !Number.isInteger(m.crc32))return failed('checksum');
          const parts=rx.sink.finish(m.crc32);
          const type=rx.type.startsWith('video/')?rx.type:/\.mov$/i.test(rx.name)?'video/quicktime':'video/mp4';
          const f=new File(parts,rx.name,{type});
          clear();reply('done',{size:f.size,crc32:m.crc32});
          if(currentFile||runningJob||transcoding)phoneOffer(f);else phoneLoad(f);
        }catch(e){failed(e.message==='checksum'?'checksum':'size');}
      }else if(m.t==='cancel'&&rx){clear();phoneStatus('手机已停止发送。',true);}
      return;
    }
    if(!rx)return;
    if(!(data instanceof ArrayBuffer||ArrayBuffer.isView(data)))return failed('data');
    try{rx.got=rx.sink.append(data);}catch{return failed('size');}
    if(rx.got-rx.lastAck>=1048576||rx.got===rx.size){
      rx.lastAck=rx.got;reply('progress',{got:rx.got});
      const sec=(Date.now()-rx.t0)/1000;
      phoneStatus('接收中 '+Math.floor(100*rx.got/rx.size)+'% · '+mbP(rx.got)+' / '+mbP(rx.size)+(sec>1?' · '+(rx.got/1048576/sec).toFixed(1)+' MB/s':''));
    }
  });
  conn.on('close',()=>failed('closed'));conn.on('error',()=>failed('error'));
}
$('renewPhone').onclick=()=>{if(!phoneRx){phoneId=null;qrZoomClose();phoneStart();}};
$('stopPhone').onclick=()=>phoneRx?.abort();
function phoneOffer(f) {
  qrZoomClose();
  phoneStatus(`收到手机视频「${f.name}」`, true);
  const t = $('phoneToast');
  t.innerHTML = `<span>📱 收到手机视频「${escapeHtmlP(f.name)}」</span><button class="cta" id="phoneToastGo">载入分析</button><button class="ghost" id="phoneToastNo">忽略</button>`;
  t.hidden = false;
  $('phoneToastGo').onclick = () => { if(runningJob||transcoding){$('phoneToastGo').textContent='任务结束后再点';return;} t.hidden = true; t.replaceChildren(); phoneLoad(f); };
  $('phoneToastNo').onclick = () => { t.hidden = true; t.replaceChildren(); };
}
async function phoneLoad(f) {
  qrZoomClose();
  loadFile(f);
  phoneStatus(`已载入手机视频「${f.name}」 · 可以继续扫码传下一段`, true);
  // Phone videos only live in this page's memory: offer to keep a copy on the computer (byte-identical original).
  const a = document.createElement('a');
  a.href = phoneSaveURL = URL.createObjectURL(f); a.download = f.name; a.className = 'up-save'; a.textContent = '保存这段视频到电脑';
  $('phoneStatus').append(' · ', a);
  $('phoneNote').hidden = true;
  // Frame-rate sanity check: a converted copy from the phone usually has ≤30 fps.
  let r = null; try { r = await mp4FrameRate(f); } catch {}
  if (f===currentFile && r && r.fps < 50) {
    $('phoneNote').textContent = '文件帧率约 '+Math.round(r.fps)+' fps。若低于拍摄设置，请检查慢动作回放或系统转码。低帧率本身不能证明发生了压缩。';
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
// Start public signalling only when the phone option is requested.
$('phoneHelpBody').innerHTML = IOS_TIP;
