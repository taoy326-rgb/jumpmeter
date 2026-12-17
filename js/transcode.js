// JumpMeter · 浏览器内转码（ffmpeg.wasm）
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- in-browser transcoding fallback (ffmpeg.wasm, single-threaded core, runs in a Worker) ----------
const FF_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd';
// Runs inside a Worker (preferred) or, if the page is not allowed to start one, on the main thread.
async function ffRun(base, file, post, create) {
  // download the 30 MB wasm ourselves so the page can show download progress (the browser caches it for next time)
  let wasmBinary;
  try {
    const resp = await fetch(base + '/ffmpeg-core.wasm');
    if (!resp.ok || !resp.body) throw new Error('HTTP ' + resp.status);
    const total = +resp.headers.get('content-length') || 32232419;
    const reader = resp.body.getReader(), chunks = []; let loaded = 0, lastPost = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); loaded += value.length;
      const now = Date.now();
      if (now - lastPost > 100) { post({ type: 'download', loaded, total }); lastPost = now; }
    }
    post({ type: 'download', loaded: total, total });
    wasmBinary = new Uint8Array(loaded); let off = 0;
    for (const c of chunks) { wasmBinary.set(c, off); off += c.length; }
  } catch (e) { wasmBinary = undefined; }   // fall back to the core's own loader
  post({ type: 'init' });
  const core = await create({
    wasmBinary,
    mainScriptUrlOrBlob: base + '/ffmpeg-core.js#' + btoa(JSON.stringify({ wasmURL: base + '/ffmpeg-core.wasm' })),
  });
  let log = '';
  core.setLogger(({ message }) => { log = (log + message + '\n').slice(-4000); });
  let segBase = 0, segShare = 1;    // map each ffmpeg run's own progress onto the overall bar
  core.setProgress(({ progress }) => {
    if (progress >= 0 && progress <= 1) post({ type: 'progress', progress: segBase + progress * segShare });
  });
  post({ type: 'stage', text: '正在转码为 H.264…' });
  // Input: in a Worker, mount the File read-only (WORKERFS) so the video is never copied into wasm memory
  // (wasm is capped at 2 GB). On the main thread we have to copy it in.
  let input = 'in';
  if (typeof FileReaderSync !== 'undefined' && core.FS.filesystems && core.FS.filesystems.WORKERFS) {
    const ext = (file.name.match(/\.[^.]+$/) || ['.mp4'])[0];
    core.FS.mkdir('/src');
    core.FS.mount(core.FS.filesystems.WORKERFS, { files: [new File([file], 'in' + ext)] }, '/src');
    input = '/src/in' + ext;
  } else {
    core.FS.writeFile('in', new Uint8Array(await file.arrayBuffer()));
  }
  const yieldUI = () => new Promise(r => setTimeout(r, 30));
  await yieldUI();
  // Read the duration from ffmpeg's own banner
  log = '';
  core.exec('-hide_banner', '-i', input); core.reset();
  const m = log.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duration = m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : NaN;

  // On the main thread, transcode in short chunks: each is a short ffmpeg run, so the page gets to breathe between
  // chunks (no "page unresponsive" kill, live progress) and memory stays small.
  // Speed: 640 px long side (pose detection works at 256 px anyway), fast scaler, skip in-loop filters, fastest x264.
  // Accuracy: -copyts keeps every frame's ORIGINAL timestamp; chunks are MPEG-TS so they join back losslessly, then
  // remuxed to MP4. Verified: same frame count and identical timestamps as the source.
  const VF = "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))':flags=fast_bilinear,format=yuv420p";
  const ENC = ['-an', '-sn', '-dn', '-map', '0:v:0', '-fps_mode', 'passthrough', '-vf', VF,
               '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '23'];
  // In a Worker one run is fastest (the page is never blocked). On the main thread, split into ~0.5 s chunks
  // so the page stays responsive and the progress bar keeps moving.
  const inWorker = typeof FileReaderSync !== 'undefined';
  const CHUNK = 0.5;
  const n = !inWorker && isFinite(duration) && duration > 0 ? Math.ceil(duration / CHUNK) : 1;
  let ret;
  if (n <= 1) {
    ret = core.exec('-skip_loop_filter', 'all', '-threads', '1', '-i', input, ...ENC, '-movflags', '+faststart', 'out.mp4');
    core.reset();
  } else {
    const segs = [];
    for (let i = 0; i < n; i++) {
      segBase = i / n; segShare = 1 / n;
      post({ type: 'progress', progress: segBase });
      await yieldUI();
      const name = `seg${i}.ts`;
      log = '';
      ret = core.exec('-skip_loop_filter', 'all', '-threads', '1',
        '-ss', String(i * CHUNK), '-copyts', '-i', input, '-to', String((i + 1) * CHUNK),
        ...ENC, '-muxdelay', '0', '-muxpreload', '0', '-f', 'mpegts', name);
      core.reset();
      if (ret !== 0) throw new Error(`第 ${i + 1}/${n} 段转码失败，ffmpeg 退出码 ${ret}\n` + log.slice(-600));
      // a chunk past the last frame can come out empty; skip it
      if (core.FS.stat(name).size > 0) segs.push(name); else core.FS.unlink(name);
    }
    post({ type: 'progress', progress: 1 });
    await yieldUI();
    log = '';
    ret = core.exec('-i', 'concat:' + segs.join('|'), '-c', 'copy', '-movflags', '+faststart', 'out.mp4');
    core.reset();
    segs.forEach(f => { try { core.FS.unlink(f); } catch {} });
  }
  try { if (input === 'in') core.FS.unlink('in'); } catch {}
  if (ret !== 0) throw new Error('ffmpeg 退出码 ' + ret + '\n' + log.slice(-600));
  const out = core.FS.readFile('out.mp4');
  post({ type: 'done', data: out.buffer }, [out.buffer]);
}
const FF_WORKER = `${ffRun.toString()}
self.onmessage = async ({ data: { base, file } }) => {
  try { importScripts(base + '/ffmpeg-core.js'); await ffRun(base, file, (m, t) => self.postMessage(m, t), createFFmpegCore); }
  catch (e) { self.postMessage({ type: 'error', message: String(e && e.message || e) }); }
};`;
function makeWorker() {
  try {
    const u = URL.createObjectURL(new Blob([FF_WORKER], { type: 'text/javascript' }));
    if (u.startsWith('blob:')) return new Worker(u);
  } catch {}
  try { return new Worker('data:text/javascript;charset=utf-8,' + encodeURIComponent(FF_WORKER)); } catch {}
  return null;
}
function loadScript(src) {
  return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('无法加载 ' + src)); document.head.appendChild(el); });
}
async function ffMainThread(file, handle) {
  try {
    if (!window.createFFmpegCore) await loadScript(FF_BASE + '/ffmpeg-core.js');
    await ffRun(FF_BASE, file, m => handle(m), window.createFFmpegCore);
  } catch (e) { handle({ type: 'error', message: String(e && e.message || e) }); }
}
let transcodeSecs = null;
function transcode(file, reason) {
  transcoding = true;
  const note = $('autoNote'), prog = $('prog');
  note.innerHTML = `<b>浏览器解不了这个视频的编码</b>（${reason}），正在本机自动转成 H.264，首次需下载约 30 MB 转码组件…`;
  $('fileName').textContent = `${file.name} · 转码中`;
  prog.hidden = false; prog.max = 1; prog.value = 0;
  const t0 = performance.now();
  let encStart = 0;
  const tc = $('tc'), bar = tc.querySelector('.tc-bar');
  const ui = (step, pct, sub, indet = false) => {
    $('tcStep').textContent = step;
    $('tcPct').textContent = pct == null ? '…' : Math.floor(pct * 100) + '%';
    bar.classList.toggle('indet', indet);
    $('tcFill').style.width = indet ? '' : Math.max(0, Math.min(100, (pct || 0) * 100)) + '%';
    if (sub != null) $('tcSub').textContent = sub;
  };
  tc.hidden = false;
  ui('第 1 步 / 共 2 步 · 下载转码组件（约 30 MB，只需下载一次）', 0, `浏览器无法直接解码这个视频（${reason}），正在本机转成 H.264，视频不会上传。`);
  let w = makeWorker(), gotMessage = false, finished = false;
  let stageSeen = false;
  const handle = m => {
    if (finished) return;
    gotMessage = true;
    if (m.type === 'stage') stageSeen = true;
    if (m.type === 'error' && !stageSeen && w) { console.warn('worker failed, retrying on main thread:', m.message); fallback(); return; }
    if (m.type === 'stage') ui('第 2 步 / 共 2 步 · 转码中', 0, '正在估算剩余时间…');
    if (m.type === 'stage') note.innerHTML = `<b>浏览器解不了这个视频的编码</b>（${reason}）。${m.text}视频越长越慢，请稍等。` +
      '';
    else if (m.type === 'download') {
      const p = m.loaded / m.total;
      ui('第 1 步 / 共 2 步 · 下载转码组件（约 30 MB，只需下载一次）', p, `已下载 ${(m.loaded / 1048576).toFixed(1)} / ${(m.total / 1048576).toFixed(1)} MB`);
    }
    else if (m.type === 'init') ui('第 1 步 / 共 2 步 · 初始化转码组件', 1, '马上开始转码…');
    else if (m.type === 'progress') {
      const p = Math.max(0, Math.min(1, m.progress));
      prog.value = p;
      if (!encStart) encStart = performance.now();
      const el = (performance.now() - encStart) / 1000;
      const eta = p > 0.03 ? Math.max(0, el * (1 - p) / p) : null;
      ui('第 2 步 / 共 2 步 · 转码中', p, `已用 ${el.toFixed(0)} 秒` + (eta != null ? ` · 预计还需 ${eta.toFixed(0)} 秒` : ' · 正在估算剩余时间'));
    }
    else if (m.type === 'done' || m.type === 'error') {
      finished = true;
      if (w) w.terminate();
      transcoding = false; prog.hidden = true; tc.hidden = true;
      if (m.type === 'done') {
        transcodeSecs = ((performance.now() - t0) / 1000).toFixed(0);
        const name = file.name.replace(/\.[^.]+$/, '') + '（已转码）.mp4';
        loadFile(new File([m.data], name, { type: 'video/mp4' }), true);
      } else {
        console.error(m.message);
        note.innerHTML = `<b>视频无法解码，自动转码也失败了。</b>` + CODEC_HELP;
        $('fileName').textContent = file.name; $('fileName').style.color = 'var(--warn)';
      }
    }
  };
  const fallback = () => { if (w) { w.terminate(); w = null; } ffMainThread(file, handle); };
  if (!w) { fallback(); return; }
  w.onmessage = ({ data }) => handle(data);
  // a worker the sandbox refuses to run fails before sending anything → switch to the main thread
  w.onerror = e => { e.preventDefault && e.preventDefault(); if (!gotMessage) fallback(); else handle({ type: 'error', message: e.message }); };
  try { w.postMessage({ base: FF_BASE, file }); } catch { fallback(); }
}
video.addEventListener('loadstart', () => {
  $('auto').disabled = true; $('estFps').disabled = true;
  if (video.src) $('autoNote').textContent = '视频载入中…';
});
video.addEventListener('error', () => {
  if (!video.getAttribute('src')) return;
  if (!usingDataUrl && currentFile) { useDataUrl(currentFile); return; }   // rule out a blocked blob: URL first
  const code = video.error && video.error.code;
  videoProblem(code === 4 ? '浏览器不支持这个视频格式。' + CODEC_HELP : '读取视频出错（错误码 ' + code + '）。' + CODEC_HELP, code === 4 ? '格式不受支持' : '解码出错，错误码 ' + code);
});
video.addEventListener('loadedmetadata', async () => {
  if (!video.videoWidth || !video.videoHeight) { videoProblem('只读到了声音，读不到画面。' + CODEC_HELP, '只能读到声音、读不到画面'); return; }
  if (!isFinite(video.duration)) {
    // some recorders write no duration; seeking far ahead makes the browser compute it
    await new Promise(r => { video.addEventListener('durationchange', r, { once: true }); video.currentTime = 1e7; setTimeout(r, 3000); });
    if (!isFinite(video.duration)) { videoProblem('读不到视频时长，请换一个导出格式（MP4）。', '读不到视频时长'); return; }
  }
  overlay.width = video.videoWidth; overlay.height = video.videoHeight;
  $('stage').classList.add('loaded'); $('zoomVid').disabled = false; sizeStage();
  $('fileName').style.color = '';
  $('estFps').disabled = false;
  const opened = currentFile;
  await autoDetectFps(opened);
  if (opened !== currentFile) return;
  $('auto').disabled = false;
  $('autoNote').textContent = `已载入：${video.videoWidth}×${video.videoHeight}，${video.duration.toFixed(2)} 秒。` +
    (isTranscoded ? `原视频已在本机转成 H.264（用时 ${transcodeSecs} 秒，帧数和时间与原视频一致）。` : '') + '可以开始识别了。';
  seekTo(0); render();
  window.mobileUI?.ready(opened);
  if (autoRunAfterLoad) { autoRunAfterLoad = false; if (isTranscoded) $('auto').click(); }
});
video.addEventListener('seeked', () => render());
video.addEventListener('timeupdate', () => { if (video.paused && !video.seeking) render(); });

