// JumpMeter · 双重检验、画面骨架和时间轴绘制
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- double check: landing-posture correction + hip-rise method ----------
// Both need pose data (run auto analysis) and a pixel→cm scale, taken from the user's height.
const lmAt = idx => { const p = series && series.find(q => q.idx === idx); return p && p.lm ? p : null; };

function crossCheck(t, tkIdx = takeoffIdx, ldIdx = landingIdx, jump = jumps[sel]) {
  if (!series) return { reason: 'pose' };
  const stature = parseFloat($('stature').value);
  // cm per unit from the hip parabola (gravity). The scale belongs to the camera set-up, so a manually added jump can
  // borrow it from any auto-detected jump in the same video.
  const scaleJ = jump && jump.scale > 0 ? jump : jumps.find(x => x.scale > 0);
  const gScale = scaleJ ? scaleJ.scale * 100 : null;
  if (!(stature > 0) && !gScale) return { reason: 'stature' };
  // hips not usable (upper body out of frame) → only the gravity scale and the toe method make sense
  const footOnly = (scaleJ && scaleJ.signal === 'foot') || (viewInfo && viewInfo.signal === 'foot');
  const box = isBoxMode();
  if (footOnly) {
    if (!gScale) return { reason: 'frames' };
    if (box) return { hipRise: null, corrected: null, dCm: null, toeCm: null, scaleSrc: '重力自动标定（脚部轨迹）', cmPerUnit: gScale, footOnly: true,
                      boxCm: jump && jump.box ? jump.box.boxLift * gScale : null };
    const toeOnly = jump && jump.toeLift != null ? jump.toeLift * gScale : null;
    return { hipRise: null, corrected: null, dCm: null, toeCm: toeOnly, scaleSrc: '重力自动标定（脚部轨迹）', cmPerUnit: gScale, footOnly: true };
  }
  const take = lmAt(tkIdx), land = lmAt(ldIdx);
  if (!take || !land) return { reason: 'frames' };
  const H = video.videoHeight;
  // Scale: standing floor-to-nose distance ≈ 92% of stature. Use pre-takeoff frames with feet on the ground.
  const pre = series.filter(p => p.lm && p.idx < tkIdx);
  if (pre.length < 3) return { reason: 'frames' };
  const ground = median(pre.map(p => p.foot));
  const leg = median(pre.map(p => p.foot - p.hip));
  const standing = pre.filter(p => Math.abs(p.foot - ground) < 0.05 * leg);
  const noseToFloor = median((standing.length >= 3 ? standing : pre).map(p => p.foot - p.lm[0].y));
  if (stature > 0 && !(noseToFloor > 0)) return { reason: 'frames' };
  // cm per normalized-y unit: from the user's height if given, otherwise calibrated by gravity from the hip parabola
  const cmPerUnit = stature > 0 ? stature * 0.92 / noseToFloor : gScale;
  const scaleSrc = stature > 0 ? '身高换算' : '重力自动标定';
  // box mode: the legs tuck hard to clear the box, so the toe height says nothing about the jump
  const toeCm = !box && jump && jump.toeLift != null ? jump.toeLift * cmPerUnit : null;

  // 1) Hip-rise method: hip height at takeoff (last contact) → highest hip point in the air.
  const air = series.filter(p => p.hip != null && p.idx > tkIdx && p.idx < ldIdx);
  if (!air.length) return { reason: 'frames' };
  const hipPeak = Math.min(...air.map(p => p.hip));
  const hipRise = (take.hip - hipPeak) * cmPerUnit;
  if (box) return { hipRise, corrected: null, dCm: null, toeCm: null, scaleSrc, cmPerUnit, frontal: !!(viewInfo && viewInfo.frontal),
                    boxCm: jump && jump.box ? jump.box.boxLift * cmPerUnit : null, statureScale: stature > 0 };

  // 2) Landing-posture correction: if the hips are lower at landing than at takeoff (bent knees / tucked legs),
  //    the body fell an extra d cm, which stretches the flight time. Solve t = √(2h/g) + √(2(h+d)/g) for h.
  const d = (land.hip - take.hip) * cmPerUnit / 100;      // metres, positive = landed lower
  let corrected = null;
  const f = h => Math.sqrt(2 * h / G) + Math.sqrt(2 * Math.max(0, h + d) / G) - t;
  let lo = Math.max(0, -d), hi = 3;
  if (f(lo) <= 0 && f(hi) >= 0) {
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; f(m) > 0 ? hi = m : lo = m; }
    corrected = (lo + hi) / 2 * 100;
  }
  // sanity: a real bent-knee landing changes the result by a few cm. A huge correction means the landing frame or the
  // hip position is wrong (crouching / bending over at the end of the clip), so fall back to the raw flight-time value.
  const rawCm = G * t * t / 8 * 100;
  if (corrected != null && (Math.abs(corrected - rawCm) > 12 || Math.abs(d * 100) > 25)) corrected = null;
  // front/rear view: hip height differences are mostly perspective (the jumper drifts toward/away from the
  // camera), so don't correct the flight time with them, and treat the other methods as reference only
  const frontal = !!(viewInfo && viewInfo.frontal);
  if (frontal) corrected = null;
  return { hipRise, corrected, dCm: d * 100, toeCm, scaleSrc, cmPerUnit, frontal };
}

function renderCheck(raw, cc) {
  const el = $('check');
  if (!cc || cc.reason) {
    const why = { pose: '先运行"自动识别"', stature: '填写身高（或运行自动识别）', frames: '起跳前和腾空阶段需要识别到人体' }[cc && cc.reason];
    ccState = { level: 'none', text: '双重检验未完成' };
    el.innerHTML = ccWrap('未进行', `${why}后，会用髋部升高法再测一次，并修正落地姿势带来的误差。`);
    return;
  }
  const ref = cc.corrected ?? raw;
  const other = cc.hipRise != null ? cc.hipRise : cc.toeCm;
  const diff = other != null ? other - ref : 0;
  const tol = Math.max(3, 0.15 * ref);
  let html = `滞空时间法（原始）：${raw.toFixed(1)} cm<br>` +
    (cc.footOnly ? `<span style="font-size:12px">画面里髋部不完整，只用脚部轨迹：落地姿势修正和髋部升高法不可用</span><br>` :
    (cc.corrected != null
      ? `落地姿势修正后：${cc.corrected.toFixed(1)} cm（落地时髋部比起跳时${cc.dCm >= 0 ? '低' : '高'} ${Math.abs(cc.dCm).toFixed(1)} cm）<br>`
      : (cc.frontal ? `落地姿势修正：正面/背面拍摄，不修正<br>` : `落地姿势修正：数据异常，未修正<br>`)) +
    (cc.hipRise != null ? `髋部升高法：${cc.hipRise.toFixed(1)} cm<br>` : '')) +
    (cc.toeCm != null ? `脚尖腾空高度法：${cc.toeCm.toFixed(1)} cm（不依赖起跳/落地帧）<br>` : '') +
    `<span style="font-size:12px">比例尺来源：${cc.scaleSrc}</span><br>`;
  const verdict = cc.frontal ? '<span style="color:var(--warn)">仅供参考</span>' : other == null ? '<span style="color:var(--warn)">无对照方法</span>'
    : Math.abs(diff) <= tol ? `<span style="color:var(--ok)">✓ 一致，相差 ${Math.abs(diff).toFixed(1)} cm</span>`
    : `<span style="color:var(--warn)">⚠ 相差 ${Math.abs(diff).toFixed(1)} cm</span>`;
  if (cc.frontal) {
    html += `<span style="color:var(--warn)">看起来是正面或背面拍摄：人往镜头方向前后移动会产生透视误差，髋部升高法、脚尖法和落地姿势修正都不可靠，结果以滞空时间法为准，其它方法只作参考。侧面拍摄能做真正的双重检验。</span>`;
  } else if (other == null) {
    html += `<span style="color:var(--warn)">没有可用于对照的第二种方法。</span>`;
  } else if (Math.abs(diff) <= tol) {
    html += `<span style="color:var(--ok)">✓ 两种方法相差 ${Math.abs(diff).toFixed(1)} cm，结果可信。</span>`;
  } else {
    html += `<span style="color:var(--warn)">⚠ 两种方法相差 ${Math.abs(diff).toFixed(1)} cm，结果可能不准。` +
      `请检查：起跳/落地帧是否标对、身高是否填对、机位是否正对且固定、全身是否始终在画面内。</span>`;
  }
  if (!cc.frontal && cc.dCm != null && Math.abs(cc.dCm) > 8) html += `<br><span style="color:var(--warn)">提示：落地时屈膝明显，下次落地尽量双腿伸直，结果会更准。</span>`;
  ccState = cc.frontal ? { level: 'warn', text: '双重检验仅供参考' } : other == null ? { level: 'warn', text: '双重检验无对照' }
    : Math.abs(diff) <= tol ? { level: 'ok', text: '双重检验一致' } : { level: 'warn', text: `双重检验相差 ${Math.abs(diff).toFixed(1)} cm` };
  el.innerHTML = ccWrap(verdict, html);
}
// box mode: ascent-time method (main) vs hip rise
function renderBoxCheck(b, cc) {
  const el = $('check');
  {
    const parts = [`重心上升时间法（结果）：<b>${b.h.toFixed(1)} cm</b>（全身重心从离地到最高点 ${(b.tUp * 1000).toFixed(0)} ms，h = g·t²/2，不需要比例尺；要求侧面拍摄，人在空中离镜头远近基本不变）`];
    if (b.asc != null && b.method === 'com') parts.push(`髋部上升时间法：${b.asc.toFixed(1)} cm（空中摆臂、收腿时髋部比重心更早到顶，通常偏低）`);
    if (cc && cc.hipRise != null) parts.push(`髋部升高法：${cc.hipRise.toFixed(1)} cm（比例尺：${cc.scaleSrc}，受透视影响）`);
    if (b.tuck != null) {
      const ok = b.tuck >= -10 && b.tuck <= 60;
      parts.push(`箱高检查：箱子 ${b.boxCm} cm，重心升高 ${b.h.toFixed(0)} cm → 空中要把脚收起约 ${Math.max(0, b.tuck).toFixed(0)} cm。` +
        (ok ? '<span style="color:var(--ok)">✓ 合理（跳箱时收腿，所以箱高不等于跳跃高度）</span>' : '<span style="color:var(--warn)">⚠ 收腿量不太合理，请逐帧核对起跳帧和帧率</span>'));
    }
    if (b.badAngle) parts.push(`<span style="color:var(--warn)">⚠ 起跳到落箱，离镜头的距离变了约 ${((b.depth - 1) * 100).toFixed(0)}%。画面会被透视拉偏，最高点看起来提前，结果明显偏低，只能作参考。侧面拍摄（手机和跳跃方向垂直）时这个变化接近 0，结果才准。</span>`);
    parts.push('<span style="font-size:12px">跳箱时落在箱子上，滞空时间被截短，所以只用上升这一半；箱子高度只用来检查，不参与计算。</span>');
    const okT = !b.badAngle && (b.tuck == null || (b.tuck >= -10 && b.tuck <= 60));
    ccState = okT ? { level: 'ok', text: b.tuck == null ? '重心上升时间法' : '箱高检查合理' } : { level: 'warn', text: b.badAngle ? '拍摄角度导致偏低' : '箱高检查不合理' };
    el.innerHTML = ccWrap(okT ? '<span style="color:var(--ok)">✓</span>' : '<span style="color:var(--warn)">⚠ 请复核</span>', parts.join('<br>'));
    return;
  }
  if (!cc || cc.reason || cc.hipRise == null) {
    const why = !cc || cc.reason === 'pose' ? '先运行"自动识别"后，' : cc.reason === 'stature' ? '填写身高或运行自动识别后，' : cc.footOnly ? '画面里髋部不完整，' : '起跳前和腾空阶段需要识别到人体，';
    ccState = { level: 'none', text: '双重检验未完成' };
    el.innerHTML = ccWrap('未进行', `${why}才能用髋部升高法再测一次。`);
    return;
  }
  const ref = b.asc, diff = cc.hipRise - ref, tol = Math.max(3, 0.15 * ref), agree = Math.abs(diff) <= tol;
  let html = `上升时间法：${ref.toFixed(1)} cm（起跳到最高点 ${(b.tUp * 1000).toFixed(0)} ms，h = g·t²/2，不需要比例尺）<br>` +
    `髋部升高法：${cc.hipRise.toFixed(1)} cm（起跳帧髋部 → 空中最高髋部）<br>` +
    (b.combined ? `结果取两者平均：<b>${b.h.toFixed(1)} cm</b><br>` : `结果按上升时间法：<b>${b.h.toFixed(1)} cm</b><br>`) +
    (cc.boxCm != null && cc.boxCm > 3 && !cc.frontal ? `箱子高度（估算）：约 ${cc.boxCm.toFixed(0)} cm<br>` : '') +
    `<span style="font-size:12px">比例尺来源：${cc.scaleSrc}${cc.statureScale ? '' : '。没填身高时两种方法用的是同一条抛物线，检验偏弱；填写身高后会更独立'}</span><br>`;
  const verdict = cc.frontal ? '<span style="color:var(--warn)">仅供参考</span>'
    : agree ? `<span style="color:var(--ok)">✓ 一致，相差 ${Math.abs(diff).toFixed(1)} cm</span>` : `<span style="color:var(--warn)">⚠ 相差 ${Math.abs(diff).toFixed(1)} cm</span>`;
  if (cc.frontal) html += '<span style="color:var(--warn)">看起来是正面或背面拍摄，髋部升高法受透视影响，只作参考。跳箱请从侧面拍。</span>';
  else if (agree) html += `<span style="color:var(--ok)">✓ 两种方法相差 ${Math.abs(diff).toFixed(1)} cm，结果可信。</span>`;
  else html += `<span style="color:var(--warn)">⚠ 两种方法相差 ${Math.abs(diff).toFixed(1)} cm，请逐帧检查起跳帧（跳箱模式对起跳帧更敏感），并确认身高填对、机位固定、全身和箱子都在画面里。</span>`;
  html += '<br><span style="font-size:12px">跳箱时落在箱子上，滞空时间被缩短，所以不用滞空时间法。</span>';
  ccState = cc.frontal ? { level: 'warn', text: '双重检验仅供参考' } : agree ? { level: 'ok', text: '双重检验一致' } : { level: 'warn', text: `双重检验相差 ${Math.abs(diff).toFixed(1)} cm` };
  el.innerHTML = ccWrap(verdict, html);
}
// the dual check is long: keep it folded, one line with the verdict; remember whether the user opened it
let ccOpen = false, ccState = null;
function ccWrap(verdict, body) {
  return `<details class="cc"${ccOpen ? ' open' : ''} ontoggle="ccOpen=this.open"><summary><b>双重检验</b><span class="cc-v">${verdict}</span></summary><div class="cc-body">${body}</div></details>`;
}

// ---------- drawing ----------
const EDGES = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[27,31],[28,30],[30,32],[28,32]];
function render() {
  if (!video.duration) return;
  const i = curIdx();
  let tag = '';
  if (i === takeoffIdx) tag = '  ← 起跳帧'; else if (i === landingIdx) tag = '  ← 落地帧'; else if (i === apexIdx) tag = '  ← 最高点';
  else if (takeoffIdx != null && landingIdx != null && i > takeoffIdx && i < landingIdx) tag = '  （空中）';
  $('frameInfo').textContent = `第 ${i} / ${totalFrames() - 1} 帧 · ${video.currentTime.toFixed(3)} s${tag}`;
  updateReadout(i);
  octx.clearRect(0, 0, overlay.width, overlay.height);
  const s = series && series.find(p => p.idx === i);
  if (s && s.lm) {
    const W = overlay.width, H = overlay.height;
    octx.lineWidth = Math.max(2, W / 300); octx.strokeStyle = '#ffffff'; octx.fillStyle = '#d4f564';
    for (const [a, b] of EDGES) { octx.beginPath(); octx.moveTo(s.lm[a].x * W, s.lm[a].y * H); octx.lineTo(s.lm[b].x * W, s.lm[b].y * H); octx.stroke(); }
    for (const p of s.lm) { octx.beginPath(); octx.arc(p.x * W, p.y * H, octx.lineWidth * 1.5, 0, 7); octx.fill(); }
  }
  if (i === apexIdx) drawApex(s);
  drawTimeline();
}

// apex frame: hip level at take-off (dashed) vs now, an arrow between them, and the jump height
function drawApex(s) {
  const W = overlay.width, H = overlay.height, fs = Math.max(14, Math.round(Math.min(W, H) / 26));
  const j = sel >= 0 ? jumps[sel] : null, h = j ? jumpHeight(j) : null;
  const hipY = p => p && p.lm ? (p.lm[23].y + p.lm[24].y) / 2 * H : null, hipX = p => (p.lm[23].x + p.lm[24].x) / 2 * W;
  const yA = s && s.lm ? hipY(s) : null, yT = hipY(lmAt(takeoffIdx));
  octx.save();
  let ax = W * 0.06, labelY = fs * 1.6;
  if (yA != null) {
    const cx = hipX(s), x0 = Math.max(0, cx - W * 0.22), x1 = Math.min(W, cx + W * 0.22);
    octx.lineWidth = Math.max(2, W / 400);
    if (yT != null && yT - yA > 4) {
      octx.strokeStyle = 'rgba(255,255,255,.75)'; octx.setLineDash([10, 8]);
      octx.beginPath(); octx.moveTo(x0, yT); octx.lineTo(x1, yT); octx.stroke(); octx.setLineDash([]);
      ax = Math.min(W - fs, x1 + fs * 0.6);
      octx.strokeStyle = '#ffb547'; octx.fillStyle = '#ffb547';
      octx.beginPath(); octx.moveTo(ax, yT); octx.lineTo(ax, yA); octx.stroke();
      const hd = fs * 0.45;
      octx.beginPath(); octx.moveTo(ax, yA); octx.lineTo(ax - hd, yA + hd * 1.4); octx.lineTo(ax + hd, yA + hd * 1.4); octx.closePath(); octx.fill();
      const sf = Math.round(fs * 0.7); octx.font = `500 ${sf}px sans-serif`;
      const sw = octx.measureText('起跳时髋部').width;
      octx.fillStyle = 'rgba(0,0,0,.6)'; octx.fillRect(x0, yT + sf * 0.3, sw + sf * 0.6, sf * 1.35);
      octx.fillStyle = '#fff'; octx.fillText('起跳时髋部', x0 + sf * 0.3, yT + sf * 1.3);
    }
    octx.strokeStyle = '#ffb547'; octx.beginPath(); octx.moveTo(x0, yA); octx.lineTo(x1, yA); octx.stroke();
    labelY = Math.max(fs * 1.3, yA - fs * 0.6);
  }
  const text = h != null ? `最高点 · ${h.toFixed(1)} cm` : '最高点';
  octx.font = `700 ${fs}px sans-serif`;
  const tw = octx.measureText(text).width, px = fs * 0.5;
  let lx = yA != null ? Math.min(W - tw - 2 * px - 4, Math.max(4, ax - tw - 2 * px - fs * 0.4)) : W * 0.04;
  if (yA != null && lx < 4) lx = 4;
  octx.fillStyle = 'rgba(0,0,0,.65)'; octx.fillRect(lx, labelY - fs * 1.05, tw + 2 * px, fs * 1.4);
  octx.fillStyle = '#ffb547'; octx.fillText(text, lx + px, labelY);
  octx.restore();
}

function drawTimeline() {
  // short strip until there is a curve to show
  // beside a portrait video the curve gets the column's height
  const want = series && series.length ? ($('cardVideo').classList.contains('portrait') && tl.clientWidth ? Math.max(200, Math.min(1400, Math.round(1600 * $('stage').clientHeight / tl.clientWidth / 20) * 20)) : 200) : 80;
  if (tl.height !== want) { tl.height = want; tl.style.aspectRatio = `1600 / ${want}`; }
  const W = tl.width, H = tl.height;
  tctx.clearRect(0, 0, W, H);
  const N = totalFrames();
  if (!N) { tctx.fillStyle = 'rgba(255,255,255,.6)'; tctx.font = '30px sans-serif'; tctx.fillText('脚部高度曲线：运行 AI 自动识别后显示，点击可跳转到对应帧', 32, H / 2 + 10); return; }
  const x = idx => (idx + 0.5) / N * W;
  if (rangeSel) {
    tctx.fillStyle = 'rgba(0,0,0,.45)';
    tctx.fillRect(0, 0, x(rangeSel[0]) - W / N / 2, H); tctx.fillRect(x(rangeSel[1]) + W / N / 2, 0, W, H);
  }
  jumps.forEach((j, i) => {
    if (i === sel || j.takeoff == null || j.landing == null) return;
    tctx.fillStyle = 'rgba(255,255,255,.03)';
    tctx.fillRect(x(j.takeoff), 0, x(j.landing) - x(j.takeoff), H);
    tctx.fillStyle = 'rgba(255,255,255,.55)'; tctx.font = '600 22px sans-serif';
    tctx.fillText(`#${i + 1}`, (x(j.takeoff) + x(j.landing)) / 2 - 14, H - 12);
  });
  if (takeoffIdx != null && landingIdx != null) {
    tctx.fillStyle = 'rgba(212,245,100,.10)';
    tctx.fillRect(x(takeoffIdx), 0, x(landingIdx) - x(takeoffIdx), H);
    if (sel >= 0) { tctx.fillStyle = '#d4f564'; tctx.font = '700 22px sans-serif'; tctx.fillText(`#${sel + 1}`, (x(takeoffIdx) + x(landingIdx)) / 2 - 14, H - 12); }
  }
  if (series && series.length) {
    const vals = series.filter(p => p.foot != null).map(p => p.foot);
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.1 || 0.01;
    const y = v => (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * (H - 10) + 5;  // image y grows downward → higher foot = smaller y = top
    tctx.strokeStyle = '#d4f564'; tctx.lineWidth = 3.5; tctx.beginPath();
    let started = false;
    for (const p of series) { if (p.foot == null) { started = false; continue; } started ? tctx.lineTo(x(p.idx), y(p.foot)) : tctx.moveTo(x(p.idx), y(p.foot)); started = true; }
    tctx.stroke();
  } else {
    tctx.fillStyle = 'rgba(255,255,255,.6)'; tctx.font = '30px sans-serif';
    tctx.fillText('脚部高度曲线：运行 AI 自动识别后显示，点击可跳转到对应帧', 32, H / 2 + 10);
  }
  const mark = (idx, color, label) => {
    if (idx == null) return;
    tctx.strokeStyle = color; tctx.lineWidth = 2; tctx.beginPath(); tctx.moveTo(x(idx), 0); tctx.lineTo(x(idx), H); tctx.stroke();
    tctx.fillStyle = color; tctx.font = '600 20px sans-serif'; tctx.fillText(label, x(idx) + 6, 24);
  };
  mark(takeoffIdx, '#d4f564', '起跳'); mark(landingIdx, '#ffffff', '落地');
  if (apexIdx != null) {   // apex: dashed orange line, label one row lower so it doesn't collide with 起跳 / 落地
    tctx.strokeStyle = '#ffb547'; tctx.lineWidth = 2; tctx.setLineDash([6, 4]);
    tctx.beginPath(); tctx.moveTo(x(apexIdx), 30); tctx.lineTo(x(apexIdx), H); tctx.stroke(); tctx.setLineDash([]);
    tctx.fillStyle = '#ffb547'; tctx.font = '600 20px sans-serif'; tctx.fillText('最高点', x(apexIdx) + 6, 50);
  }
  if (video.duration) { tctx.strokeStyle = 'rgba(255,255,255,.5)'; tctx.lineWidth = 1; tctx.setLineDash([4, 3]); const cx = x(curIdx()); tctx.beginPath(); tctx.moveTo(cx, 0); tctx.lineTo(cx, H); tctx.stroke(); tctx.setLineDash([]); }
}
tl.addEventListener('click', e => {
  const r = tl.getBoundingClientRect();
  video.pause(); seekTo(Math.floor((e.clientX - r.left) / r.width * totalFrames()));
});

