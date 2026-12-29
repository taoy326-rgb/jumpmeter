// JumpMeter · 姿态识别：MediaPipe、后台 Worker、粗扫 + 逐帧分析流程
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- automatic detection with MediaPipe Pose ----------
// coarse → fine: the quick scan of the whole video uses the small fast model, the frame-by-frame pass around each
// candidate jump uses the most accurate one (downloaded once, then served from the browser cache)
const POSE_MODELS = {
  lite:  { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',   name: '轻量模型', mb: 6 },
  full:  { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',   name: '标准模型', mb: 9 },
  heavy: { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task', name: '高精度模型', mb: 30 },
};
let landmarkerModel = null;
async function getLandmarker(model = 'full', poses = 1, signal) {
  signal?.throwIfAborted();
  const key = model + '/' + poses;
  if (landmarker && landmarkerModel === key) return landmarker;
  if (landmarker) { try { landmarker.close(); } catch {} landmarker = null; }
  const M = POSE_MODELS[model] || POSE_MODELS.full;
  $('autoNote').textContent = `加载姿态识别${M.name}（首次约 ${M.mb} MB，之后会缓存）…`;
  const { FilesetResolver, PoseLandmarker } = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs');
  const fileset = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
  signal?.throwIfAborted();
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: M.url, delegate },
    runningMode: 'VIDEO', numPoses: poses,
  });
  let instance;
  try { instance = await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch { signal?.throwIfAborted(); instance = await PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
  if (signal?.aborted) { instance.close(); signal.throwIfAborted(); }
  landmarker = instance;
  landmarkerModel = key;
  return landmarker;
}

const median = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

// Minimal MP4/MOV sample-table reader for WebCodecs: finds the first video track and returns its codec string,
// decoder description (avcC/hvcC payload), display matrix and every sample's {offset, size, cts, dts, key}.
// Reads only box headers and the moov box from the File, so it also works for multi-GB files with moov at the end.
async function mp4Index(file) {
  const rd = async (off, len) => new DataView(await file.slice(off, off + len).arrayBuffer());
  const str = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  let off = 0, moov = null;
  while (off + 8 <= file.size) {
    const h = await rd(off, 16);
    let len = h.getUint32(0); const type = str(h, 4); let hdr = 8;
    if (len === 1) { len = Number(h.getBigUint64(8)); hdr = 16; } else if (len === 0) len = file.size - off;
    if (len < 8) return null;
    if (type === 'moov') { moov = await rd(off, len); break; }
    off += len;
  }
  if (!moov) return null;
  // children of a container box: [type, start, end, headerSize]
  const kids = (dv, s, e) => { const out = []; let p = s;
    while (p + 8 <= e) { let l = dv.getUint32(p), h = 8; if (l === 1) { l = Number(dv.getBigUint64(p + 8)); h = 16; } else if (l === 0) l = e - p;
      if (l < 8 || p + l > e) break; out.push([str(dv, p + 4), p, p + l, h]); p += l; }
    return out; };
  const find = (dv, s, e, path) => { let cur = [null, s, e, 0];  // s = first byte after the parent's header
    for (const t of path) { const k = kids(dv, cur[1] + cur[3], cur[2]).find(b => b[0] === t); if (!k) return null; cur = k; }
    return cur; };
  const M = moov;
  for (const trak of kids(M, 8, M.byteLength).filter(b => b[0] === 'trak')) {
    const hdlr = find(M, trak[1] + trak[3], trak[2], ['mdia', 'hdlr']);
    if (!hdlr || str(M, hdlr[1] + 16) !== 'vide') continue;
    const tkhd = find(M, trak[1] + trak[3], trak[2], ['tkhd']);
    const tv = M.getUint8(tkhd[1] + 8);   // tkhd: matrix sits 36 (v0) / 48 (v1) bytes after version+flags
    const mBase = tkhd[1] + 12 + (tv === 1 ? 32 : 20) + 16;
    const matrix = []; for (let i = 0; i < 9; i++) matrix.push(M.getInt32(mBase + 4 * i));
    const mdhd = find(M, trak[1] + trak[3], trak[2], ['mdia', 'mdhd']);
    const mv = M.getUint8(mdhd[1] + 8), timescale = M.getUint32(mdhd[1] + (mv === 1 ? 28 : 20));
    const stbl = find(M, trak[1] + trak[3], trak[2], ['mdia', 'minf', 'stbl']);
    const box = t => kids(M, stbl[1] + 8, stbl[2]).find(b => b[0] === t);
    const stsd = box('stsd'); if (!stsd) continue;
    const ent = kids(M, stsd[1] + 16, stsd[2])[0]; if (!ent) continue;
    const etype = ent[0], codedWidth = M.getUint16(ent[1] + 32), codedHeight = M.getUint16(ent[1] + 34);
    const cfg = kids(M, ent[1] + 86, ent[2]).find(b => b[0] === 'avcC' || b[0] === 'hvcC');
    if (!cfg) return { unsupported: etype };
    const desc = new Uint8Array(M.buffer, M.byteOffset + cfg[1] + 8, cfg[2] - cfg[1] - 8).slice();
    const hex = n => n.toString(16).padStart(2, '0');
    let codec;
    if (cfg[0] === 'avcC') codec = etype + '.' + hex(desc[1]) + hex(desc[2]) + hex(desc[3]);
    else {
      const b1 = desc[1], space = ['', 'A', 'B', 'C'][b1 >> 6], tier = (b1 >> 5) & 1, prof = b1 & 31;
      let compat = (desc[2] << 24 | desc[3] << 16 | desc[4] << 8 | desc[5]) >>> 0, rev = 0;
      for (let i = 0; i < 32; i++) { rev = (rev << 1 | (compat & 1)) >>> 0; compat >>>= 1; }
      const cons = [6, 7, 8, 9, 10, 11].map(i => desc[i]); while (cons.length && cons[cons.length - 1] === 0) cons.pop();
      codec = `${etype}.${space}${prof}.${rev.toString(16)}.${tier ? 'H' : 'L'}${desc[12]}${cons.map(c => '.' + c.toString(16)).join('')}`;
    }
    // sample table
    const stsz = box('stsz'), stco = box('stco') || box('co64'), stsc = box('stsc'), stts = box('stts'), ctts = box('ctts'), stss = box('stss');
    const n = M.getUint32(stsz[1] + 16), fixed = M.getUint32(stsz[1] + 12);
    const size = i => fixed || M.getUint32(stsz[1] + 20 + 4 * i);
    const co64 = stco[0] === 'co64', nc = M.getUint32(stco[1] + 12);
    const chunkOff = i => co64 ? Number(M.getBigUint64(stco[1] + 16 + 8 * i)) : M.getUint32(stco[1] + 16 + 4 * i);
    const S = new Array(n);
    // offsets via stsc
    const ne = M.getUint32(stsc[1] + 12); let si = 0;
    for (let e = 0; e < ne; e++) {
      const first = M.getUint32(stsc[1] + 16 + 12 * e) - 1, per = M.getUint32(stsc[1] + 20 + 12 * e);
      const next = e + 1 < ne ? M.getUint32(stsc[1] + 16 + 12 * (e + 1)) - 1 : nc;
      for (let c = first; c < next && si < n; c++) { let o = chunkOff(c); for (let k = 0; k < per && si < n; k++) { const sz = size(si); S[si] = { offset: o, size: sz }; o += sz; si++; } }
    }
    let t = 0, i = 0; const nt = M.getUint32(stts[1] + 12);
    for (let e = 0; e < nt; e++) { const c = M.getUint32(stts[1] + 16 + 8 * e), d = M.getUint32(stts[1] + 20 + 8 * e); for (let k = 0; k < c && i < n; k++, i++) { S[i].dts = t; t += d; } }
    for (const s of S) s.cts = s.dts;
    if (ctts) { const v = M.getUint8(ctts[1] + 8), nn = M.getUint32(ctts[1] + 12); i = 0;
      for (let e = 0; e < nn; e++) { const c = M.getUint32(ctts[1] + 16 + 8 * e); const o = M.getInt32(ctts[1] + 20 + 8 * e); /* signed even in version 0: iPhone/DJI HEVC exports store negative offsets there; read unsigned they scrambled the frame order */ for (let k = 0; k < c && i < n; k++, i++) S[i].cts = S[i].dts + o; } }
    const key = new Set(); if (stss) { const nk = M.getUint32(stss[1] + 12); for (let k = 0; k < nk; k++) key.add(M.getUint32(stss[1] + 16 + 4 * k) - 1); }
    S.forEach((s, k) => s.key = stss ? key.has(k) : true);
    return { codec, codedWidth, codedHeight, description: desc, matrix, timescale, samples: S.filter(Boolean) };
  }
  return null;
}

// ---------- background pose analysis (Worker + WebCodecs) ----------
// Browsers stop decoding <video> in background tabs, so the seek-based loop has to pause there. This worker reads
// the MP4 itself, decodes it with WebCodecs and runs the pose model on each frame, which keeps going when the tab
// is hidden. Falls back to the seek loop when the format/codec isn't supported (WebM, very old browsers…).
// Limit the whole review sequence to 40 MiB, independent of input resolution.
function makePreview(count, w, h) {
  if (!count || !w || !h) return null;
  try {
    const scale = Math.min(1, 640/Math.max(w,h), Math.sqrt(40*1024*1024/(4*count*w*h)));
    const width = Math.max(1,Math.floor(w*scale)), height = Math.max(1,Math.floor(h*scale));
    const canvas = typeof document === 'undefined' ? new OffscreenCanvas(width,height) : document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    if (!ctx) return null;
    return source => {
      try {
        ctx.drawImage(source,0,0,width,height);
        return ctx.getImageData(0,0,width,height);
      } catch { return null; }
    };
  } catch { return null; }
}
// Local block matching on adjacent decoded frames. Keep only one image and
// export motion, never pixel samples. No matching across cuts in analysis ranges.
function pixelProbe(enabled,width,height,reuse) {
  if(!enabled)return ()=>null;
  const sample=reuse?null:makePreview(220,width,height);
  let prev=null;
  function match(a,b,k){
    const u=a.lm?.[k],v=b.lm?.[k];
    if(!u||!v||Math.min(u.visibility??0,v.visibility??0)<.65)return null;
    const {width:w,height:h}=b.im, p=a.im.data,q=b.im.data;
    const x=Math.round(u.x*w),y=Math.round(u.y*h);
    const dx=Math.round(v.x*w)-x,dy=Math.round(v.y*h)-y;
    if(x<4||y<4||x>=w-4||y>=h-4||x+dx<9||y+dy<9||x+dx>=w-9||y+dy>=h-9||
       Math.abs(dx)>w*.12||Math.abs(dy)>h*.14)return null;
    const luma=(d,i)=>(d[i]+2*d[i+1]+d[i+2])*.25;
    const patch=[];
    let lo=255,hi=0;
    for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
      const offset=4*((y+j)*w+x+i),z=luma(p,offset);
      lo=Math.min(lo,z);hi=Math.max(hi,z);patch.push([offset,z]);
    }
    if(hi-lo<30)return null;
    let best=Infinity,second=Infinity,shift=0;
    for(let j=dy-4;j<=dy+4;j++)for(let i=dx-4;i<=dx+4;i++){
      const off=4*(j*w+i);
      let cost=0;
      for(const [pos,z] of patch)cost+=Math.abs(z-luma(q,pos+off));
      if(cost<best){second=best;best=cost;shift=j;}
      else second=Math.min(second,cost);
    }
    if(best>81*15||second-best<81*1.5||Math.abs(shift-dy)===4)return null;
    return shift;
  }
  return (idx,source,lm,image)=>{
    const im=image||sample?.(source);
    if(!im){prev=null;return null;}
    const next={idx,im,lm},a=prev;
    // Worker transfers the review image to the UI, detaching its buffer.
    // Own exactly one previous pixel array for comparison on the next call.
    prev=reuse?{idx,lm,im:{width:im.width,height:im.height,data:im.data.slice()}}:next;
    if(!a||!a.im.data.length||!im.data.length||a.idx+1!==idx||a.im.width!==im.width||a.im.height!==im.height)return null;
    const p=a.im.data,q=im.data;
    let same=true;
    for(let i=0;i<p.length;i++)if(p[i]!==q[i]){same=false;break;}
    return {from:idx-1,same,height:im.height,dy:same?null:[29,30,31,32].map(k=>match(a,next,k))};
  };
}

async function poseRun(msg, post) {
  const { file, fps, t0, maxSide, visionBase, model } = msg;
  const numPoses = msg.numPoses || 1;
  const step = Math.max(1, msg.step || 1);
  // Up to 2 poses are detected; keep the jumper = the biggest body on screen. With one pose the model sometimes locks
  // onto a phantom (a rack, a far-away person: tiny body, hip and feet at the same height) while the real jumper is
  // half out of frame, and then a whole stretch of jumps is invisible (test video 3, 0:16–0:29).
  function pickPose(list) {
    let best = null, bestH = 0;
    for (const L of list || []) {
      if (!L || L.length < 33) continue;
      const ys = L.map(p => p.y), h = Math.max(...ys) - Math.min(...ys);
      const legOk = Math.max(L[29].y, L[30].y, L[31].y, L[32].y) - (L[23].y + L[24].y) / 2 > 0.03;
      const score = legOk ? h : h * 0.2;
      if (score > bestH) { bestH = score; best = L; }
    }
    return best;
  }
  if (typeof VideoDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined') return post({ type: 'unsupported', reason: 'no WebCodecs' });
  const ix = await mp4Index(file);
  if (!ix || !ix.samples || !ix.samples.length) return post({ type: 'unsupported', reason: ix && ix.unsupported ? 'codec ' + ix.unsupported : 'not mp4' });
  const config = { codec: ix.codec, codedWidth: ix.codedWidth, codedHeight: ix.codedHeight, description: ix.description };
  let sup = null; try { sup = await VideoDecoder.isConfigSupported(config); } catch {}
  if (!sup || !sup.supported) return post({ type: 'unsupported', reason: 'decoder ' + ix.codec });
  // display orientation from the track matrix (phones / action cams store portrait video rotated)
  const m = ix.matrix.map(v => v / 65536), [a, b, c, d] = [m[0], m[1], m[3], m[4]];
  const W = ix.codedWidth, H = ix.codedHeight;
  const xs = [0, a * W, c * H, a * W + c * H], ys = [0, b * W, d * H, b * W + d * H];
  const minX = Math.min(...xs), minY = Math.min(...ys), dW = Math.max(...xs) - minX, dH = Math.max(...ys) - minY;
  const s = Math.min(1, maxSide / Math.max(dW, dH));
  const canvas = new OffscreenCanvas(Math.round(dW * s), Math.round(dH * s)), ctx = canvas.getContext('2d');
  // presentation order = frame index (same as seeking the <video> to frame i)
  const us = cts => Math.round(cts * 1e6 / ix.timescale);
  const byCts = ix.samples.map(x => x.cts).sort((p, q) => p - q), rank = new Map();
  byCts.forEach((cts, i) => rank.set(us(cts), i));
  const N = byCts.length;
  if (rank.size !== N || (msg.sampleCount && msg.sampleCount !== N))
    return post({type:'unsupported',reason:'视频逐帧时间表不匹配'});
  // which frames to analyse: inside the ranges ([[a, b], …], inclusive), every `step`-th frame
  const ranges = (msg.ranges && msg.ranges.length ? msg.ranges : [[0, N - 1]]).map(([p, q]) => [Math.max(0, p), Math.min(N - 1, q)]).filter(([p, q]) => q >= p);
  const need = i => ranges.some(([p, q]) => i >= p && i <= q && (i - p) % step === 0);
  const first = ranges.length ? Math.min(...ranges.map(r => r[0])) : 0, last = ranges.length ? Math.max(...ranges.map(r => r[1])) : -1;
  let todo = 0; for (const [p, q] of ranges) todo += Math.floor((q - p) / step) + 1;
  post({ type: 'frames', n: N, todo, width: canvas.width, height: canvas.height, codec: ix.codec });
  // pose model (classic worker: the CommonJS bundle is loaded with importScripts)
  self.module = { exports: {} }; self.exports = self.module.exports;
  // CDNs serve .cjs as application/node, which importScripts refuses (strict MIME check) → fetch the text and run it
  const src = await (await fetch(visionBase + '/vision_bundle.cjs')).text();
  (0, eval)(src);
  const { FilesetResolver, PoseLandmarker } = self.module.exports;
  const fileset = await FilesetResolver.forVisionTasks(visionBase + '/wasm');
  const opts = delegate => ({ baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numPoses });
  let lmk; try { lmk = await PoseLandmarker.createFromOptions(fileset, opts('GPU')); } catch { lmk = await PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
  post({ type: 'ready' });
  // start decoding at the last key frame at or before the first wanted frame
  let ks = 0;
  for (let k = 0; k < ix.samples.length; k++) { if (ix.samples[k].key && rank.get(us(ix.samples[k].cts)) <= first) ks = k; if (rank.get(us(ix.samples[k].cts)) > first && ix.samples[k].key) break; }
  let next = rank.get(us(ix.samples[ks].cts)) || 0; const pending = new Map(); let decErr = null, wake = null;
  const ping = () => { if (wake) { const w = wake; wake = null; w(); } };
  const preview = makePreview(msg.previewCount,canvas.width,canvas.height);
  const probe=pixelProbe(msg.inspect,canvas.width,canvas.height,!!preview);
  const emit = (i, frame) => {
    let image = null, motion = null;
    if (!need(i)) { if (frame) frame.close(); return; }
    let lm = null;
    if (frame) {
      ctx.setTransform(a * s, b * s, c * s, d * s, -minX * s, -minY * s);
      ctx.drawImage(frame, 0, 0);
      frame.close();
      const bmp = canvas.transferToImageBitmap();
      if (preview) image = preview(bmp);
      let r;
      try { r = lmk.detectForVideo(bmp, t0 + (msg.usePts ? (byCts[i]-byCts[0]) * 1000 / ix.timescale : i * 1000 / fps));
        const L = pickPose(r.landmarks);
        if (L) lm = L.map(p => ({ x: p.x, y: p.y, visibility: p.visibility }));
        motion=probe(i,bmp,lm,image);
      } finally { bmp.close(); }
    }
    post({ type: 'pose', i, lm, image, motion });
  };
  const flushReady = force => {
    while (pending.has(next)) { emit(next, pending.get(next)); pending.delete(next); next++; }
    // a frame the decoder never delivered: don't hold the others hostage (and the decoder's frame pool)
    if (pending.size > 6 || (force && pending.size)) {
      const lo = Math.min(...pending.keys());
      while (next < lo) emit(next++, null);
      flushReady(false);
    }
  };
  const dec = new VideoDecoder({
    output: f => { const i = rank.get(f.timestamp); if (i == null || i < next) f.close(); else pending.set(i, f); flushReady(false); ping(); },
    error: e => { decErr = e; ping(); },
  });
  dec.configure(config);
  const readSample=sampleReader(file);
  for (let k = ks; k < ix.samples.length; k++) {      // decode order
    const smp = ix.samples[k];
    if (decErr) throw decErr;
    if (next > last) break;                          // everything wanted has been analysed
    const data = await readSample(smp);
    dec.decode(new EncodedVideoChunk({ type: smp.key ? 'key' : 'delta', timestamp: us(smp.cts), data }));
    while (dec.decodeQueueSize > 4 && !decErr) await new Promise(r => { wake = r; setTimeout(r, 30); });
  }
  if (next <= last) {
    await dec.flush();
    if (decErr) throw decErr;
    flushReady(true);
    while (next <= last) emit(next++, null);
  }
  try { dec.close(); } catch {}
  lmk.close();
  post({ type: 'done' });
}

const POSE_WORKER = `${sampleReader.toString()}
${mp4Index.toString()}
${makePreview.toString()}
${pixelProbe.toString()}
${poseRun.toString()}
self.onmessage = async ({ data }) => {
  try { await poseRun(data, m => self.postMessage(m, m.image ? [m.image.data.buffer] : [])); }
  catch (e) { self.postMessage({ type: 'error', message: String(e && e.message || e) }); }
};`;
function makePoseWorker() {
  try { const u = URL.createObjectURL(new Blob([POSE_WORKER], { type: 'text/javascript' })); if (u.startsWith('blob:')) { try { return new Worker(u); } finally { URL.revokeObjectURL(u); } } } catch {}
  try { return new Worker('data:text/javascript;charset=utf-8,' + encodeURIComponent(POSE_WORKER)); } catch {}
  return null;
}
// resolves true when the whole video was analysed in the worker, false → caller uses the seek loop instead
function analyseInWorker(file, t0, opts, onPose, onInfo) {
  return new Promise(resolve => {
    if (!file) return resolve({ ok: false, reason: '没有视频文件' });
    if (typeof VideoDecoder === 'undefined') return resolve({ ok: false, reason: window.isSecureContext ? '浏览器不支持 WebCodecs（请用最新版 Chrome 或 Edge）' : '页面不是安全环境（需要 https 或直接打开本地文件），浏览器禁用了 WebCodecs' });
    if (typeof OffscreenCanvas === 'undefined') return resolve({ ok: false, reason: '浏览器不支持 OffscreenCanvas' });
    const w = makePoseWorker(); if (!w) return resolve({ ok: false, reason: '无法创建后台线程' });
    let got = 0, timer = null, finished = false;
    const end = (ok, reason = '', code = '') => { if (finished) return; finished = true; opts.signal?.removeEventListener('abort',abort); clearTimeout(timer); try { w.terminate(); } catch {} resolve({ ok, reason, code, got }); };
    const abort = () => end(false,'已停止','aborted');
    if (opts.signal?.aborted) return abort();
    opts.signal?.addEventListener('abort',abort,{once:true});
    const arm = ms => { clearTimeout(timer); timer = setTimeout(() => { console.warn('[JumpMeter] pose worker timed out'); end(false, '后台线程长时间没有响应'); }, ms); };
    arm(120000);                                        // first model download can be slow
    w.onerror = e => { console.warn('[JumpMeter] pose worker failed', e.message || e); end(false, '后台线程出错：' + (e.message || '未知错误')); };
    w.onmessage = ({ data: m }) => {
      if(finished)return;
      if (m.type === 'pose') { got++; arm(30000); onPose(m.i, m.lm, m.image, m.motion); }
      else if (m.type === 'frames' || m.type === 'ready') { arm(120000); onInfo(m); }
      else if (m.type === 'done') end(true);
      else if (m.type === 'info') console.info('[JumpMeter] pose worker:', m.text);
      else if (m.type === 'unsupported' || m.type === 'error') {
        console.warn('[JumpMeter] pose worker:', m.type, m.reason || m.message, 'after', got, 'frames');
        const r = m.reason || m.message || '';
        end(false, /^decoder /.test(r) ? `这台电脑的浏览器不能在后台解码这种视频编码（${r.slice(8)}${/^(hvc1|hev1)/.test(r.slice(8)) ? '，即 HEVC/H.265' : ''}）`
          : r === 'not mp4' ? '不是 MP4/MOV 文件' : /^codec /.test(r) ? `不支持的视频编码（${r.slice(6)}）` : r === 'no WebCodecs' ? '后台线程里没有 WebCodecs' : '后台识别出错：' + r,
          /^decoder |^codec /.test(r) && !got ? 'codec' : '');
      }
    };
    w.postMessage({ file, inspect:opts.inspect, previewCount: opts.previewCount, fps: playbackFps(), usePts:!!mediaClock?.times, sampleCount:mediaClock?.frames, t0, maxSide: opts.maxSide || 1920, ranges: opts.ranges, step: opts.step || 1, numPoses: opts.numPoses || 1,
      visionBase: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21',
      model: (POSE_MODELS[opts.model] || POSE_MODELS.full).url });
  });
}

// long videos: a quick low-res pass (≈10 frames/s) finds stretches where the body rises clearly above its usual
// level; only those (with margins) get the full frame-by-frame analysis
// returns [[a, b], …] (each window also carries .score = biggest rise in leg lengths); never ends empty-handed while a
// person was seen: if nothing passes the normal threshold it retries lower, and finally keeps the strongest rise
function findJumpWindows(frames, F, N) {
  for (const thr of [0.12, 0.06]) {
    const w = scanWindows(frames, F, N, thr);
    if (w.length) return w;
  }
  return scanWindows(frames, F, N, 0, true);
}
function scanWindows(frames, F, N, thr, strongestOnly = false) {
  const P = frames.filter(f => f.lm).map(f => {
    const lm = f.lm;
    return { idx: f.idx, foot: Math.max(lm[29].y, lm[30].y, lm[31].y, lm[32].y), hip: (lm[23].y + lm[24].y) / 2,
             vh: Math.min(lm[23].visibility ?? 1, lm[24].visibility ?? 1), vf: Math.min(...[29, 30, 31, 32].map(k => lm[k].visibility ?? 1)) };
  });
  if (P.length < 5) return [];
  const legs = P.filter(p => p.vh >= 0.5 && p.vf >= 0.3).map(p => p.foot - p.hip).filter(v => v > 0);
  const leg = legs.length >= 5 ? median(legs) : 0.25;
  const hipMode = P.filter(p => p.vh >= 0.5).length >= 0.6 * P.length;
  let Q = P.filter(p => hipMode ? p.vh >= 0.5 : p.vf >= 0.3).map(p => ({ idx: p.idx, y: hipMode ? p.hip : p.foot }));
  if (Q.length < 5) Q = P.map(p => ({ idx: p.idx, y: hipMode ? p.hip : p.foot }));   // low visibility: use what we have
  const half = 2 * F, hits = [];
  let lo = 0, hi = 0, best = null;
  for (let k = 0; k < Q.length; k++) {
    while (Q[lo].idx < Q[k].idx - half) lo++;
    while (hi + 1 < Q.length && Q[hi + 1].idx <= Q[k].idx + half) hi++;
    const base = median(Q.slice(lo, hi + 1).map(q => q.y));
    const rise = (base - Q[k].y) / leg;
    if (!best || rise > best.rise) best = { idx: Q[k].idx, rise };
    if (!strongestOnly && rise > thr) hits.push({ idx: Q[k].idx, rise });   // clearly higher than usual → maybe in the air
  }
  if (strongestOnly && best) hits.push(best);
  const win = [];
  for (const { idx: i, rise } of hits) {
    // generous lead-in: the pose tracker needs a few seconds to settle into the same state as a full-video run
    const a = Math.max(0, i - Math.round(3 * F)), b = Math.min(N - 1, i + Math.round(1 * F));   // 3 s lead-in: the pose tracker needs it to match a full-clip run
    const L = win[win.length - 1];
    if (L && a <= L[1] + Math.round(0.5 * F)) { L[1] = Math.max(L[1], b); L.score = Math.max(L.score, rise); }
    else { const w = [a, b]; w.score = rise; win.push(w); }
  }
  return win;
}
// more candidate frames than the fine pass can take: keep the strongest windows that fit, in video order
function limitWindows(win, max) {
  const total = w => w.reduce((s, [p, q]) => s + q - p + 1, 0);
  if (total(win) <= max) return { kept: win, dropped: 0 };
  const kept = [];
  for (const w of [...win].sort((x, y) => (y.score || 0) - (x.score || 0)))
    if (!kept.length || total(kept) + w[1] - w[0] + 1 <= max) kept.push(w);
  if (total(kept) > max) {                               // one huge merged window: trim it around its middle
    const w = kept[0], mid = (w[0] + w[1]) >> 1, h = max >> 1;
    const t = [Math.max(w[0], mid - h), Math.min(w[1], mid + h)]; t.score = w.score; kept[0] = t;
  }
  kept.sort((x, y) => x[0] - y[0]);
  return { kept, dropped: win.length - kept.length };
}

// same choice as the worker's pickPose, for the main-thread fallback
function pickPoseMain(list) {
  let best = null, bestH = 0;
  for (const L of list || []) {
    if (!L || L.length < 33) continue;
    const ys = L.map(p => p.y), h = Math.max(...ys) - Math.min(...ys);
    const legOk = Math.max(L[29].y, L[30].y, L[31].y, L[32].y) - (L[23].y + L[24].y) / 2 > 0.03;
    const score = legOk ? h : h * 0.2;
    if (score > bestH) { bestH = score; best = L; }
  }
  return best;
}
// what the quick scan says about the footage: how big the person is, how sure the model is, side or front view
function scanQuality(frames) {
  const P = frames.filter(f => f.lm && f.lm.length >= 33);
  if (P.length < 5) return { text: '快速扫描几乎没识别到人' };
  const med = a => { const b = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
  const size = med(P.map(f => { const ys = f.lm.map(p => p.y); return Math.min(1, Math.max(...ys)) - Math.max(0, Math.min(...ys)); }));
  const vis = med(P.map(f => (f.lm[23].visibility + f.lm[24].visibility + f.lm[27].visibility + f.lm[28].visibility) / 4));
  // side view: the shoulders overlap (small left–right span) compared with the torso length
  const ratio = med(P.map(f => { const L = f.lm, torso = Math.abs((L[23].y + L[24].y) / 2 - (L[11].y + L[12].y) / 2);
    return torso > 0.02 ? Math.abs(L[11].x - L[12].x) / torso : null; }));
  const frontal = ratio != null && ratio > 0.45;
  const parts = [`人物约占画面高度 ${Math.round(100 * size)}%`, `关键点平均可信度 ${vis != null ? vis.toFixed(2) : '—'}`,
                 ratio == null ? '拍摄角度未知' : frontal ? '看起来是正面/背面拍摄（侧面拍更准）' : '侧面拍摄'];
  if (size < 0.3) parts.push('人有点小，靠近一点拍会更准');
  return { person_height_frac: size, keypoint_visibility: vis, shoulder_torso_ratio: ratio, frontal, text: parts.join('，') };
}
// model of the frame-by-frame pass. The detection thresholds were tuned and checked against ground truth with 'full';
// switch to 'heavy' only after it passes the same checks (testing/video1-ground-truth.json)
const FINE_MODEL = 'full';
var scanDebug = null;   // quick-pass data of the last analysis (exported in JSON)
$('auto').onclick = async () => {
  if (runningJob || transcoding || !currentFile) return;
  const originalFrame = curIdx(), signal = startJob('analyse');
  const prior = {scanDebug, jumps, sel, takeoffIdx, landingIdx, viewInfo, series, captureReview};
  let committed = false;
  const prog = $('prog'), title0 = document.title;
  let lmk = null, lmkModel = null;                    // main-thread model, only for the fallback
  try {
    const F = fps(), N = totalFrames(), MAX = 3000, AUTO_MAX = 15000;
    let syncing = false, lastSync = 0;
    const follow = i => {                             // video/timeline follow the analysis while visible
      const now = performance.now();
      if (!document.hidden && !syncing && now - lastSync > 120) {
        syncing = true; lastSync = now;
        seekTo(i).then(() => { syncing = false; render(); }, () => { syncing = false; });
      }
    };
    // one pass over frame ranges ([[a, b], …], inclusive), every `step`-th frame
    // numPoses: 2 only for the quick scan (finds the jumper when a phantom pose steals the single slot, video 3);
    // the fine pass keeps 1 pose: with 2, the tracker's smoothing loses the tight foot track (video1: fake jump, +20 cm)
    const pass = async (ranges, step, maxSide, label, model = 'full', poses = 1) => {
      signal.throwIfAborted();
      const out = [], todo = ranges.reduce((s, [p, q]) => s + Math.floor((q - p) / step) + 1, 0);
      prog.hidden = false; prog.max = todo; prog.value = 0;
      const previewCount = document.body.classList.contains('mobileUI') && N <= 360 &&
        step === 1 && (model === FINE_MODEL || model === 'heavy') ? N : 0;
      const inspect=step===1 && (model===FINE_MODEL || model==='heavy');
      const onPose = (i, lm, image, motion) => {
        out.push({ idx: i, lm, image, motion }); prog.value = out.length;
        if (out.length % 10 === 0) document.title = `${label} ${Math.round(100 * out.length / todo)}% · ` + title0;
        if (!previewCount) follow(i);
      };
      // 1) worker + WebCodecs: keeps running in the background
      $('autoNote').textContent = `${label}：准备后台识别…`;
      const t0 = tsBase;
      let res;
      try {
        res = await analyseInWorker(currentFile, t0, { ranges, step, maxSide, model, numPoses: poses, signal, previewCount, inspect }, onPose, m => {
          if (m.type === 'frames') $('autoNote').textContent = `${label}：加载${POSE_MODELS[model].name}（首次约 ${POSE_MODELS[model].mb} MB，之后会缓存）…`;
          if (m.type === 'ready') $('autoNote').textContent = `${label}…（后台模式：可以切到别的标签页，识别会继续）· 版本 ${APP_VERSION}`;
        });
      } finally { document.title = title0; }
      tsBase = Math.max(tsBase, t0 + mediaTimeAt(N) * 1000 + 1000);
      signal.throwIfAborted();
      if (res.ok) return { frames: out, mode: 'worker' };
      console.warn('[JumpMeter] background analysis unavailable:', res.reason);
      if (res.code === 'codec' && !prior.jumps.length && !isTranscoded && !transcoding && currentFile) return { transcode: res.reason };
      // 2) fallback: seek the <video> frame by frame (pauses while the tab is hidden)
      out.length = 0; prog.value = 0;
      if (!lmk || lmkModel !== model + '/' + poses) {
        if (landmarker && landmarkerUsed) { try { landmarker.close(); } catch {} landmarker = null; }
        lmk = await waitForJob(getLandmarker(model, poses,signal),signal,120000); lmkModel = model + '/' + poses; landmarkerUsed = true;
      }
      const note = `${label}…（前台模式：${res.reason || '后台识别不可用'}。切到别的标签页会暂停，切回来自动继续）· 版本 ${APP_VERSION}`;
      $('autoNote').textContent = note;
      const waitVisible = () => !document.hidden ? Promise.resolve() : new Promise(r => {
        $('autoNote').textContent = `页面在后台，识别已暂停（${Math.round(100 * out.length / todo)}%）。切回本页会自动继续。`;
        document.title = '⏸ 识别已暂停 · ' + title0;
        const detach = () => document.removeEventListener('visibilitychange', h);
        const h = () => { if (!document.hidden) { detach(); signal.removeEventListener('abort',detach); $('autoNote').textContent = note; r(); } };
        signal.addEventListener('abort',detach,{once:true});
        document.addEventListener('visibilitychange', h);
      });
      // Some mobile players report a target before decoding it, or never send
      // seeked for the already displayed first frame. Check readiness separately.
      let reader=video, spare=null;
      const pollFrame=async (el,test,ms)=>{
        const end=performance.now()+ms;
        do {
          signal.throwIfAborted();
          if(el.error)return false;
          if(test())return true;
          await new Promise(resolve=>setTimeout(resolve,12));
        }while(performance.now()<end);
        return false;
      };
      const atFrame=(el,i)=>!el.seeking && el.readyState>=2 && el.videoWidth>0 &&
        el.currentTime>=mediaTimeAt(i)-1e-7 && el.currentTime<mediaTimeAt(i+1);
      const locate=async (el,i,fraction,ms)=>{
        if(atFrame(el,i))return true;
        const a=mediaTimeAt(i),b=Math.min(el.duration,mediaTimeAt(i+1));
        if(!(b>a))return false;
        try{el.currentTime=a+(b-a)*fraction}catch{return false}
        return pollFrame(el,()=>atFrame(el,i),ms);
      };
      const seekReliable=async i=>{
        signal.throwIfAborted();
        if(document.hidden)await waitForJob(waitVisible(),signal,3600000);
        if(await locate(reader,i,.5,1200))return true;
        if(!spare){
          $('autoNote').textContent='正在切换到独立播放器读取画面…';
          spare=document.createElement('video');
          spare.preload='auto';spare.muted=true;spare.playsInline=true;
          spare.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
          spare.setAttribute('aria-hidden','true');
          document.body.appendChild(spare);
          spare.src=video.currentSrc||video.src;
          spare.load();
          if(await pollFrame(spare,()=>spare.readyState>=1,3500)){
            if(i===0)await pollFrame(spare,()=>atFrame(spare,0),800);
            if(await locate(spare,i,.5,2000)){
              reader=spare;
              $('autoNote').textContent=label+' · 独立播放器逐帧读取中';
              return true;
            }
          }
        }
        if(await locate(reader,i,.75,1600))return true;
        const other=reader===video?spare:video;
        if(await locate(other,i,.25,1600)){reader=other;return true}
        return false;
      };
      const list = []; for (const [p, q] of ranges) for (let i = p; i <= q; i += step) list.push(i);
      const preview = makePreview(previewCount,video.videoWidth,video.videoHeight);
      const probe=pixelProbe(inspect,video.videoWidth,video.videoHeight,!!preview);
      let lastTs = -Infinity;
      try {
        for (let n = 0; n < list.length; n++) {
          const i = list[n];
          const ready=await seekReliable(i);
          signal.throwIfAborted();
          if(document.hidden){n--;continue}
          if (!ready || !atFrame(reader,i)) {
            // Only a missing leading sample may be omitted. Keep its index and
            // never use the next decoded picture as a substitute for frame 0.
            if(i===0 && list.length>10 && step===1){
              out.push({idx:0,lm:null,image:null,motion:null,missing:true});
              continue;
            }
            signal.throwIfAborted();
            const reason='无法稳定读取第 '+(i+1)+' 帧';
            if (!prior.jumps.length && !isTranscoded && !transcoding && currentFile) return {transcode:reason};
            throw Error(reason+'，两种读帧方式均未返回目标画面。可框选起跳前后几秒重试');
          }
          signal.throwIfAborted();
          const ts = Math.max(tsBase + mediaTimeAt(i) * 1000, lastTs + 1); lastTs = ts;
          const r = lmk.detectForVideo(reader, ts);
          if (document.hidden) { n--; continue; }     // went to the background mid-frame: redo this frame
          const lm=pickPoseMain(r.landmarks),image=preview?.(reader);
          out.push({idx:i,lm,image,motion:probe(i,reader,lm,image)}); prog.value = out.length;
          if (n % 10 === 0) document.title = `${label} ${Math.round(100 * n / list.length)}% · ` + title0;
          if (n % 5 === 0) render();
        }
      } finally {
        if(spare){spare.pause();spare.removeAttribute('src');spare.load();spare.remove()}
        document.title = title0; tsBase = Math.max(tsBase, lastTs + 1000);
      }
      return { frames: out, mode: 'seek' };
    };
    const toTranscode = reason => {
      // the <video> can play it but WebCodecs can't: convert once to H.264 (in a worker too), then start again
      prog.hidden = true; autoRunAfterLoad = true;
      transcode(currentFile, reason + '；为了能在后台识别，先转成 H.264，转完会自动开始识别，期间可以切到别的页面');
    };

    // which frames get the full analysis
    let ranges, scope, quality = null; scanDebug = null;
    if (rangeSel) { ranges = [rangeSel]; scope = `只分析了框选的 ${mediaSpan(rangeSel[0],rangeSel[1]+1).toFixed(1)} 秒`; }
    else if (N <= 10 * F) { ranges = [[0, N - 1]]; scope = ''; }
    else {
      const c = await pass([[0, N - 1]], Math.max(1, Math.round(F / 10)), 640, '第 1 步：轻量模型快速扫一遍整段视频', 'lite', 2);
      if (c.transcode) return toTranscode(c.transcode);
      ranges = findJumpWindows(c.frames, F, N);
      console.info('[JumpMeter] scan windows', JSON.stringify(ranges));
      // keep the quick pass in the export, so a missed jump can be replayed offline
      const rr = (x, d = 4) => x == null || !isFinite(x) ? null : +x.toFixed(d);
      scanDebug = { step: Math.max(1, Math.round(F / 10)), windows: ranges.map(w => [w[0], w[1], rr(w.score, 3)]),
        columns: ['frame', 'hip_y', 'foot_y', 'vis_hip', 'vis_foot', 'ankle_l_x', 'ankle_r_x'],
        frames: c.frames.map(({ idx, lm }) => lm ? [idx, rr((lm[23].y + lm[24].y) / 2), rr(Math.max(lm[29].y, lm[30].y, lm[31].y, lm[32].y)),
          rr(Math.min(lm[23].visibility ?? 1, lm[24].visibility ?? 1), 3), rr(Math.min(...[29, 30, 31, 32].map(k => lm[k].visibility ?? 1)), 3),
          rr(lm[27].x), rr(lm[28].x)] : [idx, null, null, null, null, null, null]) };
      quality = scanQuality(c.frames);
      scanDebug.quality = quality;
      let dropped = 0;
      if (!ranges.length) {
        // the quick pass saw (almost) nobody at low resolution: analyse the video in full if it's not huge
        if (N > 2 * MAX) {
          prog.hidden = true;
          $('autoNote').textContent = '快速扫描没有在画面里识别到人。请拖动视频下方的“分析区间”，框出起跳前后几秒，再点自动识别。';
          return;
        }
        ranges = [[0, N - 1]];
        scope = '快速扫描没识别到人，改为对整段视频逐帧分析';
      } else {
        ({ kept: ranges, dropped } = limitWindows(ranges, AUTO_MAX));
        if (scanDebug) scanDebug.fine_ranges = ranges.map(w => [w[0], w[1]]);
        const secs = ranges.reduce((s, [p, q]) => s + mediaSpan(p,q+1), 0);
        scope = `视频较长，先快速扫描找到 ${ranges.length + dropped} 个疑似起跳的片段` +
          (dropped ? `，逐帧分析了最明显的 ${ranges.length} 个（共 ${secs.toFixed(1)} 秒）` : `（共 ${secs.toFixed(1)} 秒），只对这些片段逐帧分析`) +
          '；漏了的话可以拖动“分析区间”框选后再识别';
      }
      $('autoNote').textContent = `快速扫描完成，接着逐帧分析 ${ranges.length} 个片段…`;
    }
    const total = ranges.reduce((s, [p, q]) => s + q - p + 1, 0);
    if (rangeSel && total > 2 * MAX) {
      prog.hidden = true;
      $('autoNote').textContent = `框选的区间共 ${total} 帧（${(total / F).toFixed(0)} 秒），太长了。请缩短“分析区间”（建议 10 秒以内），或点「整段」让它自动找起跳。`;
      return;
    }
    let f = await pass(ranges, 1, 1920, ranges.length === 1 && !scope ? `${POSE_MODELS[FINE_MODEL].name}逐帧分析中` : `第 2 步：${POSE_MODELS[FINE_MODEL].name}逐帧分析`, FINE_MODEL);
    if (f.transcode) return toTranscode(f.transcode);
    // phantom check per window: a real standing body here has hip→lowest-foot ≈ 0.25–0.35 of the image height, a
    // phantom (rack, background object) ≈ 0.01–0.02. If the single-pose tracker locked onto one for much of a window,
    // redo just that window with 2 poses + pickPose (video 3, 0:21 and 1:02). Retry only: 2-pose tracking is noisier.
    const legOf = lm => Math.max(lm[29].y, lm[30].y, lm[31].y, lm[32].y) - (lm[23].y + lm[24].y) / 2;
    const retried = [];
    for (const [a, b] of ranges) {
      const fr = f.frames.filter(x => x.idx >= a && x.idx <= b && x.lm);
      if (fr.length < 10 || fr.filter(x => legOf(x.lm) < 0.08).length <= 0.3 * fr.length) continue;
      const r = await pass([[a, b]], 1, 1920, `第 2 步：第 ${a}–${b} 帧疑似跟错了对象，重新识别`, FINE_MODEL, 2);
      if (r.transcode || !r.frames) continue;
      const ok = r.frames.filter(x => x.lm), bad = ok.filter(x => legOf(x.lm) < 0.08).length;
      console.info('[JumpMeter] phantom retry', a, b, 'phantom frames before', fr.filter(x => legOf(x.lm) < 0.08).length, '/', fr.length, 'after', bad, '/', ok.length);
      if (ok.length >= 10 && bad < fr.filter(x => legOf(x.lm) < 0.08).length) {
        f.frames = f.frames.filter(x => x.idx < a || x.idx > b).concat(r.frames);
        retried.push([a, b]);
      }
    }
    if (scanDebug) scanDebug.phantom_retry = retried;
    signal.throwIfAborted();
    const buildSeries = frames => {
      const samples = [];
      for (const { idx: i, lm, motion } of frames.sort((p, q) => p.idx - q.idx)) {
        if (lm) {
          // foot = lowest point of heels / toes (largest image y); hip = mid-hip
          const foot = Math.max(lm[29].y, lm[30].y, lm[31].y, lm[32].y);
          const hip = (lm[23].y + lm[24].y) / 2;
          const visHip = Math.min(lm[23].visibility ?? 1, lm[24].visibility ?? 1);
          const visFoot = Math.min(...[29, 30, 31, 32].map(k => lm[k].visibility ?? 1));
          samples.push({ idx: i, motion, foot, hip, vis: Math.min(visHip, visFoot), visHip, visFoot, lm: lm.map(p => ({ x: p.x, y: p.y, visibility:p.visibility })) });
        } else samples.push({ idx: i, motion, foot: null, hip: null, lm: null });
      }
      return samples;
    };
    jumps=[]; sel=-1; takeoffIdx=landingIdx=null; viewInfo=null;
    reviewPose(f.frames, 'analysis');
    series=buildSeries(f.frames);
    prog.hidden = true;
    // always end with a visible outcome: a result, or why there is none
    const n = series.length, posed = series.filter(p => p.foot != null).length;
    const pending = '逐帧分析完成，正在计算…';
    $('autoNote').textContent = pending;
    console.info('[JumpMeter] frames', n, 'with pose', posed, 'fps', F, 'mode', f.mode);
    if (posed < Math.max(10, 0.2 * n)) {
      $('autoNote').textContent = `只有 ${posed} / ${n} 帧识别到了人体，无法自动判断。请确认人物完整、光线足够，或用逐帧按钮手动标记。`;
    } else {
      detectFlight();
      if ($('autoNote').textContent === pending)
        $('autoNote').textContent = `分析完成但没有得到结果（${posed} / ${n} 帧识别到人体）。请用逐帧按钮手动标记，或导出 JSON 发给开发者排查。`;
    }
    // A second model is optional. Never replace successful marks, splice two
    // trajectories, or infer a new slow-motion factor from an uncalibrated pass.
    const usable = samples => samples.filter(p=>p.lm && p.visFoot>=.5 && p.foot<1 && p.foot>0 &&
      [27,28].every(i=>p.lm[i].x>0 && p.lm[i].x<1 && p.lm[i].y<1)).length;
    const fullCount=usable(series);
    scanDebug={...(scanDebug||{}), full_usable:fullCount, fine_frames:n, selected_model:FINE_MODEL};
    if (!jumps.length && !isBoxMode() && n>=10 && n<=600 && fullCount<.65*n && !prior.jumps.length) {
      const message=$('autoNote').textContent;
      let retry=null;
      try {
        retry=await pass(ranges,1,1920,'脚部轨迹不完整，正在用 Heavy 模型复核','heavy');
      } catch (err) {
        signal.throwIfAborted();
        console.warn('[RIMUP] Heavy unavailable',err);
      }
      signal.throwIfAborted();
      prog.hidden=true;
      const candidate=retry?.frames ? buildSeries(retry.frames) : [];
      const count=usable(candidate);
      scanDebug.heavy_usable=retry?.frames ? count : null;
      if (candidate.length===n && count>=Math.max(10,fullCount+Math.ceil(.05*n)) &&
          candidate.every((p,i)=>p.idx===series[i].idx)) {
        f=retry; series=candidate; series.recoveryModel='heavy';
        scanDebug.selected_model='heavy';
        reviewPose(f.frames,'analysis');
        viewInfo=null;
        detectFlight();
      } else {
        $('autoNote').textContent=message+(retry?.frames ? ' 补检未改善足部追踪。' : ' 补检模型不可用，已保留首次分析。');
      }
    }
    committed = jumps.length > 0 || !prior.jumps.length;
    if (committed && f.frames.length===N && f.frames.every((p,i)=>p.idx===i && p.image)) {
      reviewFrames.set(series,f.frames.map(p=>p.image));
      reviewIndex = takeoffIdx ?? 0;
    }
    if (!jumps.length && committed) compute();
    if(f.frames.some(p=>p.missing))$('autoNote').insertAdjacentHTML('beforeend','<br>首帧未能解码，已保留原时间轴，从下一帧分析。');
    if (scope) $('autoNote').insertAdjacentHTML('beforeend', `<br><small>${scope}。</small>`);
    if (quality) $('autoNote').insertAdjacentHTML('beforeend', `<br><small>画面情况：${quality.text}</small>`);
    if (series && jumps.length) {
      const low = jumps.map((j, k) => ({ k, row: j.auto ? analyseJump(j, k) : null }))
        .filter(x => x.row?.status === 'review' && x.row.confidence.level === '低')
        .map(x => ({ k: x.k, c: x.row.confidence }));
      if (low.length) $('autoNote').insertAdjacentHTML('beforeend',
        `<br><b>第 ${low.map(x => x.k + 1).join('、')} 跳可信度低</b>（${[...new Set(low.flatMap(x => x.c.reasons))].slice(0, 3).join('；')}）：` +
        '请在「起跳记录」里点它的起跳帧 / 落地帧，逐帧核对，不对就用「设为起跳帧 / 设为落地帧」改正，高度会自动重算。');
    }
  } catch (err) {
    if (!signal.aborted) console.error(err);
    $('autoNote').textContent = signal.aborted ? '已停止分析，保留此前的标记。' : '自动识别失败：' + err.message + '。仍可以用逐帧按钮手动标记。';

  } finally {
    const cancelled = signal.aborted;
    if (!cancelled) runningJob.controller.abort();
    if (!committed && !transcoding) {
      scanDebug=prior.scanDebug;
      if (prior.jumps.length) {
        ({jumps,sel,takeoffIdx,landingIdx,viewInfo,series,captureReview}=prior);
        if (!cancelled) $('autoNote').insertAdjacentHTML('beforeend','<br>未得到新结果，已保留原有标记。');
        setSetup(true); paintCapture(); compute();
      }
      seekTo(originalFrame);
    }
    endJob(); prog.hidden = true; $('auto').disabled = transcoding; document.title = title0; render();
  }
};

