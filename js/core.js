// JumpMeter · 页面基础：全局状态、载入视频、视频尺寸
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
const $ = id => document.getElementById(id);
const video = $('video'), overlay = $('overlay'), octx = overlay.getContext('2d');
const tl = $('timeline'), tctx = tl.getContext('2d');
const G = 9.80665;

let takeoffIdx = null, landingIdx = null;
let jumps = [], sel = -1;   // all detected / added jumps: [{takeoff, landing}], sel = index being viewed
let series = null;        // [{idx, foot, hip, lm}] from pose analysis
const APP_VERSION = '18.7.2（RIMUP 跃场）';
const BOX_SCALE_LIMIT = 1.25; // ratio of projected leg lengths, not a calibrated distance
console.info('[JumpMeter] version', APP_VERSION);
let landmarker = null, landmarkerUsed = false, tsBase = 0, autoRunAfterLoad = false;   // VIDEO mode needs strictly increasing timestamps

// 跳箱模式: the jumper lands on a raised box, so flight time (which assumes landing at take-off height) can't be used.
// Ascending time to the centre of mass apex, with hip fallback. See boxCalc().
const isBoxMode = () => !!($('boxMode') && $('boxMode').checked);
const fps = () => Math.max(1, parseFloat($('fps').value) || 30);
const totalFrames = () => mediaClock?.frames ?? Math.round((video.duration || 0) * playbackFps());
const frameIndexAt = t => Math.max(0, Math.min(totalFrames() - 1, Math.floor(mediaIndexAt(t) + 1e-6)));
// Mobile review uses the exact frames fed to the pose detector. Never store them in reports.
const reviewFrames = new WeakMap();
let reviewIndex = 0, reviewTick = null, reviewSurface = null;
function pairedReview() {
  if (runningJob || !document.body.classList.contains('mobileUI')) return null;
  const frames = reviewFrames.get(series);
  return frames && frames.length === totalFrames() ? frames : null;
}
const curIdx = () => pairedReview() ? reviewIndex : frameIndexAt(video.currentTime);
function pauseReview() {
  if (reviewTick != null) {
    cancelAnimationFrame(reviewTick);
    reviewTick = null;
    syncPlay();
  }
  video.pause();
}
function reviewImage() {
  const pixels = pairedReview()?.[reviewIndex];
  if (!pixels) return video;
  if (!reviewSurface) reviewSurface = document.createElement('canvas');
  if (reviewSurface.width !== pixels.width || reviewSurface.height !== pixels.height) {
    reviewSurface.width = pixels.width; reviewSurface.height = pixels.height;
  }
  const ctx = reviewSurface.getContext('2d');
  ctx.putImageData(pixels,0,0);
  return reviewSurface;
}
function playReview() {
  if (reviewTick != null) { pauseReview(); return; }
  video.pause();
  if (reviewIndex >= totalFrames()-1) reviewIndex = 0;
  let then = performance.now(), t = mediaTimeAt(reviewIndex);
  const advance = now => {
    if (!pairedReview() || document.hidden) { pauseReview(); return; }
    t += (now-then) * (Number($('reviewRate').value)||1) / 1000;
    then = now;
    const next = frameIndexAt(t);
    if (next !== reviewIndex) { reviewIndex = next; render(); }
    if (t >= mediaTimeAt(totalFrames())) { pauseReview(); return; }
    reviewTick = requestAnimationFrame(advance);
  };
  reviewTick = requestAnimationFrame(advance);
  syncPlay(); render();
}

function seekTo(idx) {
  cancelStep();
  idx = Math.max(0, Math.min(totalFrames() - 1, idx));
  if (pairedReview()) {
    pauseReview();
    reviewIndex = idx;
    render();
    return Promise.resolve();
  }
  return new Promise(res => {
    const t = mediaTimeAt(idx + 0.5);             // middle of the frame avoids boundary ambiguity
    // currentTime updates before the decoded frame. A queued seeked event
    // from the preceding scrub may also arrive while this seek is pending.
    const same = Math.abs(video.currentTime - t) < 1e-4;
    if (same && !video.seeking && video.readyState >= 2) return res();
    const ready = () => {
      if (video.seeking || video.readyState < 2) return;
      finish();
    };
    const finish = () => {
      for (const event of ['seeked','loadeddata','canplay']) video.removeEventListener(event,ready);
      for (const event of ['emptied','error']) video.removeEventListener(event,finish);
      res();
    };
    for (const event of ['seeked','loadeddata','canplay']) video.addEventListener(event,ready);
    for (const event of ['emptied','error']) video.addEventListener(event,finish);
    if (!same || !video.seeking) video.currentTime = t;
  });
}

let objectUrl = null;
let clipOriginal = null;
let currentFile = null, isTranscoded = false, transcoding = false, usingDataUrl = false;
// Normal pages get a blob: URL. Some sandboxed previews (e.g. Claude's artifact preview) replace blob URLs with a scheme
// the <video> element can't open, so fall back to a data: URL there (uses more memory, but works).
function setVideoSource(f) {
  if (objectUrl) { try { URL.revokeObjectURL(objectUrl); } catch {} objectUrl = null; }
  let u = null;
  try { u = URL.createObjectURL(f); } catch {}
  if (u && u.startsWith('blob:')) { objectUrl = u; usingDataUrl = false; video.src = u; return; }
  useDataUrl(f);
}
function useDataUrl(f) {
  usingDataUrl = true;
  $('autoNote').textContent = '视频载入中…';
  const r = new FileReader();
  r.onload = () => { if (currentFile === f) video.src = r.result; };
  r.onerror = () => videoProblem('读取文件失败。', '读取文件失败');
  r.readAsDataURL(f);
}
function loadFile(f, transcoded = false) {
  if (!f || transcoding || runningJob) return;
  const isVideo = (f.type || '').startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(f.name || '');
  if (!isVideo) { flashDrop(`「${f.name || '剪贴板内容'}」不是视频文件`, true); return; }
  pauseReview(); video.style.opacity = ""; reviewIndex = 0; reviewSurface = null;
  flushHistorySave();
  if (!transcoded) { histId = null; histThumb = null; window.roster?.bindClip(true); }
  if (!transcoded) clipOriginal=f;
  currentFile = f; isTranscoded = transcoded;

  resetLens();clearPlane();$('planePanel').open=false;
  inspectionPin=null; $('footPanel').open=false;
  $('footLens').getContext('2d').clearRect(0,0,800,400);
  $('lensInfo').textContent='点击视频可固定位置';
  resetCapture(); viewInfo = null;
  $('reviewRate').value='1'; $('seekNumber').value='';
  $('focusJump').checked=true;
  resetSegmentUI();
  mediaClock = null; fpsSource = null; fpsRequest++; $('confirmFps').hidden = true;
  $('fps').value = 30;
  showFps('正在读取视频时间信息…');
  $('auto').disabled = $('estFps').disabled = $('zoomVid').disabled = true;
  setSetup(false);
  setVideoSource(f);
  clearTimeout(flashTimer); $('fileName').style.color = '';
  $('fileName').textContent = f.name || '粘贴的视频';
  $('stage').classList.add('loaded');
  takeoffIdx = landingIdx = null; series = null; scanDebug = null; jumps = []; sel = -1; renderJumps();
  if (!transcoded) rangeSel = null;
  $('autoNote').textContent = ''; $('fpsNote').textContent = '';
  if(!transcoded){window.rimPages?.onFile();window.mobileUI?.loaded();}
  compute();
}
const fileNameDefault = $('fileName').innerHTML;
let flashTimer = null;
function flashDrop(msg, bad) {
  const el = $('fileName');
  const restore = video.src ? el.textContent : null;
  el.textContent = msg; el.style.color = bad ? 'var(--warn)' : '';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.style.color = ''; restore != null ? el.textContent = restore : el.innerHTML = fileNameDefault; }, 3000);
}
const pickVideo = list => [...(list || [])].find(f => (f.type || '').startsWith('video/')) || (list && list[0]);
$('file').addEventListener('change', e => { loadFile(e.target.files[0]); e.target.value = ''; });

// Paste a video file (copied in Finder / Explorer) anywhere on the page with Ctrl/Cmd+V
document.addEventListener('paste', e => {
  const files = e.clipboardData && e.clipboardData.files;
  let f = pickVideo(files);
  if (!f && e.clipboardData) {
    for (const it of e.clipboardData.items) if (it.kind === 'file') { f = it.getAsFile(); if (f) break; }
  }
  if (f) { e.preventDefault(); loadFile(f); }
  else if (!(e.target.tagName === 'INPUT')) flashDrop('剪贴板里没有视频文件：请在文件管理器里复制视频文件本身', true);
});

// Drag & drop onto the whole window
let dragDepth = 0;
const dropEl = document.querySelector('.drop');
window.addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; document.body.classList.add('dragging'); } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
window.addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  loadFile(pickVideo(e.dataTransfer.files));
});

const CODEC_HELP = '这通常是 iPhone 默认的 HEVC（H.265）格式，Chrome / Edge 在不少电脑上解不了。解决办法：① iPhone 设置 → 相机 → 格式 → 选「兼容性最佳」后重拍；② 或用剪映、HandBrake 等把视频转成 H.264 编码的 MP4；③ Mac 上可以试试用 Safari 打开本页。';
// Size the video box to the video's own aspect ratio (landscape, portrait, square…) so the whole frame is visible
// and the skeleton overlay lines up pixel-for-pixel with the picture.
function sizeStage() {
  const st = $('stage');
  if (!video.videoWidth || !st.classList.contains('loaded')) {
    ['width', 'height', 'aspect-ratio', 'margin-left', 'margin-right', 'max-width'].forEach(k => st.style.removeProperty(k));
    return;
  }
  const ratio = video.videoWidth / video.videoHeight;
  const portrait = ratio < 0.95;
  $('cardVideo').classList.toggle('portrait', portrait);
  const body = $('vidBody');
  const availW = body.clientWidth;
  const phone = document.body.classList.contains('mobileUI');
  const viewport = phone ? (window.visualViewport?.height || window.innerHeight) : window.innerHeight;
  const normal = viewport * (portrait ? 0.57 : 0.55);
  const maxH = Math.round(vidZoom ? viewport * .78 : phone ? Math.max(165, Math.min(normal, viewport - 335)) : Math.max(270, normal));
  let w = availW, h = w / ratio;
  if (h > maxH) { h = maxH; w = h * ratio; }
  Object.assign(st.style, { width: Math.round(w) + 'px', height: Math.round(h) + 'px', aspectRatio: 'auto',
                            maxWidth: '100%', marginLeft: 'auto', marginRight: 'auto' });
  Object.assign(video.style, { width: '100%', height: '100%', maxHeight: 'none', objectFit: 'contain' });
}
window.addEventListener('resize', sizeStage);
let vidZoom = false;
$('zoomVid').onclick = () => {
  vidZoom = !vidZoom; document.body.classList.toggle('zoomed', vidZoom); $('zoomVid').textContent = vidZoom ? '适应窗口' : '放大视频';
  sizeStage(); if (typeof render === 'function') render();
};
function videoProblem(msg, reason) {
  $('auto').disabled = true; $('estFps').disabled = true;
  $('stage').classList.remove('loaded'); sizeStage();
  // Real decode failure: convert to H.264 inside the browser once, then reload. (Videos that decode, e.g. HDR, never get here.)
  if (currentFile && !isTranscoded && !transcoding) {
    video.removeAttribute('src'); video.load();      // release the copy the failed <video> was holding
    transcode(currentFile, reason); return;
  }
  $('autoNote').innerHTML = `<b>视频无法解码：</b>${msg}`;
  $('fileName').style.color = 'var(--warn)';
}

