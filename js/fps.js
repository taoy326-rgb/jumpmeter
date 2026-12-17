// JumpMeter · 自动识别帧率
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- automatic frame-rate detection ----------
// 1) Read the real frame timing from the MP4 / MOV container (video track: mdhd timescale + stts sample durations).
//    This is exact, and works for original slow-motion files (an iPhone 240 fps .MOV stores 240 frames per second).
// 2) If the container can't be read (WebM etc.), watch real frame timestamps while the video plays for a moment.
// 3) Slow-motion clips that were exported "already slowed down" look like 30 fps files; detectFlight() catches those
//    with physics (see slowFactor) because a slowed-down jump falls far slower than gravity allows.
async function mp4FrameRate(file) {
  const read = async (o, n) => new DataView(await file.slice(o, Math.min(file.size, o + n)).arrayBuffer());
  const typeAt = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  let off = 0, moov = null, rootHead = 8;
  for (let guard = 0; off + 8 <= file.size && guard < 10000; guard++) {
    const h = await read(off, 16);
    let size = h.getUint32(0); const type = typeAt(h, 4);
    const header = size === 1 ? 16 : 8;
    if (size === 1) size = Number(h.getBigUint64(8)); else if (size === 0) size = file.size - off;
    if (size < 8) return null;
    if (type === 'moov') { moov = { off, size }; rootHead = header; break; }
    off += size;
  }
  if (!moov || moov.size > 80e6) return null;
  const dv = await read(moov.off, moov.size);
  const boxes = (start, end) => {
    const out = [];
    for (let o = start; o + 8 <= end;) {
      let size = dv.getUint32(o), hl = 8;
      if (size === 1) { size = Number(dv.getBigUint64(o + 8)); hl = 16; } else if (size === 0) size = end - o;
      if (size < 8) break;
      out.push({ type: typeAt(dv, o + 4), start: o + hl, end: Math.min(end, o + size) });
      o += size;
    }
    return out;
  };
  const find = (list, t) => list.find(b => b.type === t);
  for (const trak of boxes(rootHead, dv.byteLength).filter(b => b.type === 'trak')) {
    const mdia = find(boxes(trak.start, trak.end), 'mdia'); if (!mdia) continue;
    const mk = boxes(mdia.start, mdia.end);
    const hdlr = find(mk, 'hdlr'); if (!hdlr || typeAt(dv, hdlr.start + 8) !== 'vide') continue;
    const mdhd = find(mk, 'mdhd'); if (!mdhd) continue;
    const timescale = dv.getUint8(mdhd.start) === 1 ? dv.getUint32(mdhd.start + 20) : dv.getUint32(mdhd.start + 12);
    const minf = find(mk, 'minf'); const stbl = minf && find(boxes(minf.start, minf.end), 'stbl');
    const stts = stbl && find(boxes(stbl.start, stbl.end), 'stts');
    if (!stts || !timescale) continue;
    const n = dv.getUint32(stts.start + 4);
    let frames = 0, ticks = 0, modeDelta = 0, modeCount = 0;
    for (let i = 0; i < n && stts.start + 8 + i * 8 + 8 <= stts.end; i++) {
      const count = dv.getUint32(stts.start + 8 + i * 8), delta = dv.getUint32(stts.start + 12 + i * 8);
      frames += count; ticks += count * delta;
      if (count > modeCount && delta > 0) { modeCount = count; modeDelta = delta; }
    }
    if (!frames || !ticks) continue;
    const avg = frames * timescale / ticks;
    if (avg < 1 || avg > 1000) continue;
    const ctts = find(boxes(stbl.start,stbl.end),'ctts');
    const edts = find(boxes(trak.start,trak.end),'edts');
    const edit = edts && find(boxes(edts.start,edts.end),'elst');
    const multipleEdits = edit && dv.getUint32(edit.start+4) > 1;
    const table = multipleEdits ? null : presentationTimes(dv,stts,ctts,timescale,frames,ticks);
    const variable = table?.variable ?? (modeDelta > 0 && Math.abs(timescale/modeDelta-avg)/avg >= 0.03);
    return {fps: +avg.toFixed(6), frames, variable, times:table?.times,
      fallback: multipleEdits ? '视频含多段时间编辑' : !table ? '逐帧时间表不完整' : null};
  }
  return null;
}
function snapFps(f, tol = 0.004) {
  const std = [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60, 90, 100, 120000 / 1001, 120, 240000 / 1001, 240, 480, 960];
  const best = std.reduce((b, s) => Math.abs(f - s) / s < Math.abs(f - b) / b ? s : b, std[0]);
  return Math.abs(f - best) / best < tol ? +best.toFixed(3) : +f.toFixed(3);
}
async function playbackFrameRate() {
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return null;
  const times = [];
  await seekTo(0);
  const wasMuted = video.muted; video.muted = true; video.playbackRate = 1;
  await new Promise(resolve => {
    let doneAlready = false;
    const done = () => { if (doneAlready) return; doneAlready = true; clearTimeout(timer); video.pause(); resolve(); };
    const timer = setTimeout(done, 4000);
    const cb = (_, meta) => { if (doneAlready) return; times.push(meta.mediaTime); (times.length < 40 && !video.ended) ? video.requestVideoFrameCallback(cb) : done(); };
    video.requestVideoFrameCallback(cb);
    video.play().catch(done);
  });
  video.muted = wasMuted; video.playbackRate=Number($('reviewRate').value)||1;
  const d = [];
  for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 0) d.push(x); }
  if (d.length < 5) return null;
  d.sort((a, b) => a - b);
  return { fps: snapFps(1 / d[0], 0.03) };   // timestamps here are only ms-precise, so snap more loosely     // smallest gap = one source frame (playback may skip frames, never adds)
}
let fpsSource = null, fpsRequest = 0;
function showFps(text) { $('confirmFps').hidden = fpsSource !== 'physics'; const el = $('fpsStatus'); if (el) el.innerHTML = text; }
function refreshTiming() {
  // Reject stale sub-frame times on a rate change. Retain any deliberate frame
  // overrides as manual marks if the automatic pass cannot reproduce them.
  if (series?.length && jumps.some(j => j.auto)) {
    const manual = jumps.filter(j => !j.auto || j.auto.takeoff !== j.takeoff || j.auto.landing !== j.landing);
    const target = jumps[sel]?.takeoff;
    const prior = jumps.map(({takeoff,landing})=>({takeoff,landing}));
    jumps = []; sel = -1; takeoffIdx = landingIdx = null;
    detectFlight();
    if(!jumps.length){
      jumps=prior;
      $('autoNote').textContent='新计时下未能重新识别，已保留原帧号作为手动标记，请复核。';
    } else for (const j of manual) {
      const i = jumps.findIndex(a => a.auto && Math.abs(a.takeoff - (j.auto?.takeoff ?? j.takeoff)) <= 2);
      if (i >= 0 && j.auto) Object.assign(jumps[i], {takeoff:j.takeoff, landing:j.landing});
      else jumps.push({takeoff:j.takeoff,landing:j.landing});
    }
    const idx = jumps.findIndex(j => j.takeoff === target);
    if(jumps.length)selectJump(idx>=0?idx:Math.max(0,sel));
  }
  compute(); drawTimeline(); render(); paintCapture();
}
async function autoDetectFps(file) {
  const ticket = ++fpsRequest;
  const active = () => ticket === fpsRequest && file === currentFile;
  showFps('正在识别帧率…');
  let r = null, src = '';
  try { r = await mp4FrameRate(file); src = '从视频文件读取'; } catch (e) { console.warn('container parse failed', e); }
  if (!active()) return;
  if (!r) { try { r = await playbackFrameRate(); src = '播放时测得'; } catch {} }
  if (!active()) return;
  resetSegmentUI();
  installClock(r,video.duration);
  if (mediaClock) {
    $('fps').value = r.fps; fpsSource = src;
    const note = mediaClock.fallback ? ' · ' + mediaClock.fallback + '，按平均帧率估算'
      : mediaClock.times ? (r.variable ? ' · 可变帧率，按逐帧时间戳计时' : ' · 已读取逐帧时间戳') : ' · ' + src;
    showFps(`帧率 <b>${+r.fps.toFixed(3)} fps</b>${note}`);
  } else {
    fpsSource = null;
    showFps('<span style="color:var(--warn)">没有读到帧率，请在「手动设置」里填写。</span>');
  }
  if (!series?.length) seekTo(0);
  refreshTiming();
}
$('estFps').onclick = () => { if (currentFile) autoDetectFps(currentFile); };
$('confirmFps').onclick = setCaptureRate;
function setCaptureRate() {
  if(runningJob||transcoding)return;
  resetSegmentUI();
  const f = Number($('fps').value);
  if (!(f >= 1 && f <= 1000)) {
    $('fps').value = mediaClock?.rate || 30;
    $('fpsNote').textContent = '请填写 1 至 1000 之间的有效帧率。已恢复视频帧率。';
  } else $('fpsNote').textContent = '';
  fpsRequest++; fpsSource = 'manual';
  showFps(`手动拍摄帧率 <b>${fps()} fps</b> · 播放 ${+playbackFps().toFixed(3)} fps`);
  refreshTiming();
}
function resetSegmentUI(){
  slowSegment=null;
  for(const id of ['slowFrom','slowTo','slowBy'])$(id).value='';
  $('slowStatus').textContent='';
}
$('applySlow').onclick=()=>{
  if(runningJob||transcoding)return;
  const note=$('slowStatus');
  if(!mediaClock){note.textContent='请先载入有帧率信息的视频。';return;}
  const args=['slowFrom','slowTo','slowBy'].map(id=>$(id).valueAsNumber);
  if(!setSlowSegment(...args)){
    note.textContent='未更改计时。帧范围为 0 至 '+totalFrames()+'，结束帧需大于开始帧，倍率需大于 1 且不超过 32。';return;
  }
  fpsRequest++;pauseReview();fpsSource='segment';$('fps').value=mediaClock.rate;
  const {from,to,factor}=slowSegment;
  note.textContent='已按文件时间还原慢放段，其余部分保持原速。';
  showFps('第 '+from+' 至 '+(to-1)+' 帧按 '+factor+' 倍慢放还原 · 播放 '+r1(mediaClock.rate,3)+' fps');
  refreshTiming();
};
$('resetSlow').onclick=()=>{
  if(!mediaClock||runningJob||transcoding)return;
  resetSegmentUI();fpsRequest++;pauseReview();fpsSource='manual';$('fps').value=mediaClock.rate;
  showFps('按文件时间计时 · '+r1(mediaClock.rate,3)+' fps');refreshTiming();
};
$('fps').addEventListener('change', setCaptureRate);
$('stature').addEventListener('input', () => compute());

