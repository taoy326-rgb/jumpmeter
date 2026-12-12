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
  let off = 0, moov = null;
  for (let guard = 0; off + 8 <= file.size && guard < 10000; guard++) {
    const h = await read(off, 16);
    let size = h.getUint32(0); const type = typeAt(h, 4);
    if (size === 1) size = Number(h.getBigUint64(8)); else if (size === 0) size = file.size - off;
    if (size < 8) return null;
    if (type === 'moov') { moov = { off, size }; break; }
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
  for (const trak of boxes(8, dv.byteLength).filter(b => b.type === 'trak')) {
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
    const avg = frames * timescale / ticks, mode = modeDelta ? timescale / modeDelta : avg;
    // constant frame rate → the dominant frame duration is exact; variable (some Android phones) → use the average
    const fpsV = Math.abs(mode - avg) / avg < 0.03 ? mode : avg;
    return { fps: snapFps(fpsV), frames, variable: Math.abs(mode - avg) / avg >= 0.03 };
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
    const done = () => { video.pause(); resolve(); };
    const cb = (_, meta) => { times.push(meta.mediaTime); (times.length < 40 && !video.ended) ? video.requestVideoFrameCallback(cb) : done(); };
    video.requestVideoFrameCallback(cb);
    video.play().catch(done);
    setTimeout(done, 4000);
  });
  video.muted = wasMuted;
  const d = [];
  for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 0) d.push(x); }
  if (d.length < 5) return null;
  d.sort((a, b) => a - b);
  return { fps: snapFps(1 / d[0], 0.03) };   // timestamps here are only ms-precise, so snap more loosely     // smallest gap = one source frame (playback may skip frames, never adds)
}
let fpsSource = null;
function showFps(text) { const el = $('fpsStatus'); if (el) el.innerHTML = text; }
async function autoDetectFps(file) {
  showFps('正在识别帧率…');
  let r = null, src = '';
  try { r = await mp4FrameRate(file); src = '从视频文件读取'; } catch (e) { console.warn('container parse failed', e); }
  if (!r) { try { r = await playbackFrameRate(); src = '播放时测得'; } catch {} }
  if (r && r.fps > 0) {
    $('fps').value = r.fps; fpsSource = src;
    showFps(`帧率 <b>${+(+r.fps).toFixed(2)} fps</b> · ${src}${r.variable ? '（可变帧率，取平均）' : ''}`);
  } else {
    fpsSource = null;
    showFps('<span style="color:var(--warn)">没能自动识别帧率，请在「手动设置」里填写</span>');
  }
  seekTo(0); compute(); drawTimeline(); render();
}
$('estFps').onclick = () => { if (currentFile) autoDetectFps(currentFile); };
$('fps').addEventListener('change', () => { fpsSource = 'manual'; showFps(`帧率 <b>${fps()} fps</b> · 手动设置`); compute(); drawTimeline(); render(); });
$('stature').addEventListener('input', () => compute());

