// JumpMeter · 逐帧控制、分析区间、多跳列表、标记
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- manual stepping & marking ----------
const step = n => { video.pause(); seekTo(curIdx() + n); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('prev10').onclick = () => step(-10); $('next10').onclick = () => step(10);
$('play').onclick = () => video.paused ? video.play() : video.pause();
// precise controls: frame scrubber, big frame readout, explicit play / pause state
let scrubbing = false;
$('scrub').addEventListener('input', () => { scrubbing = true; video.pause(); seekTo(+$('scrub').value).then(render); });
$('scrub').addEventListener('change', () => { scrubbing = false; });
const syncPlay = () => { const p = !video.paused && !video.ended; $('playIcon').textContent = p ? '❚❚' : '▶'; $('playText').textContent = p ? '暂停' : '播放'; };
video.addEventListener('play', syncPlay); video.addEventListener('pause', syncPlay); video.addEventListener('ended', syncPlay);
// ---------- analysis range: null = whole video (long videos are scanned quickly first to find the jumps) ----------
var rangeSel = null;
function updateRangeUI() {
  const N = Math.max(0, totalFrames() - 1), a = $('rgFrom'), b = $('rgTo'), on = !!video.duration;
  a.disabled = b.disabled = !on; $('rgReset').disabled = !on || !rangeSel;
  a.max = b.max = N;
  const [p, q] = rangeSel || [0, N];
  a.value = p; b.value = q;
  $('rgFill').style.left = (N ? p / N * 100 : 0) + '%'; $('rgFill').style.right = (N ? 100 - q / N * 100 : 0) + '%';
  $('rgFill').style.opacity = rangeSel ? 1 : .35;
  const F = fps();
  $('rgVal').textContent = !on ? '整段' : rangeSel ? `${(p / F).toFixed(2)}–${(q / F).toFixed(2)} s（${q - p + 1} 帧）` : '整段（自动找起跳）';
}
const onRange = which => () => {
  const N = Math.max(0, totalFrames() - 1);
  let p = +$('rgFrom').value, q = +$('rgTo').value;
  if (p > q) { if (which === 'from') p = q; else q = p; }
  rangeSel = (p <= 0 && q >= N) ? null : [p, q];
  updateRangeUI(); drawTimeline();
  video.pause(); seekTo(which === 'from' ? p : q).then(render);      // show where the edge is
};
$('rgFrom').addEventListener('input', onRange('from'));
$('rgTo').addEventListener('input', onRange('to'));
$('rgReset').onclick = () => { rangeSel = null; updateRangeUI(); drawTimeline(); };
function updateReadout(i) {
  updateRangeUI();
  const N = Math.max(0, totalFrames() - 1), sc = $('scrub');
  sc.disabled = !video.duration; sc.max = N;
  if (!scrubbing) sc.value = i;
  sc.style.setProperty('--p', (N ? i / N * 100 : 0) + '%');
  $('roFrame').textContent = i; $('roTotal').textContent = N; $('roTime').textContent = video.currentTime.toFixed(3) + ' s';
  $('roTag').textContent = i === takeoffIdx ? '起跳帧' : i === landingIdx ? (isBoxMode() ? '落箱帧' : '落地帧') : i === apexIdx ? '最高点'
    : (takeoffIdx != null && landingIdx != null && i > takeoffIdx && i < landingIdx) ? '空中' : '';
}
$('copyAI').onclick = async () => {
  if (!hasResults()) return;
  const text = aiPrompt();
  try { await navigator.clipboard.writeText(text); exportStatus('已复制，粘贴给 AI 即可。记得补上性别、年龄、体重和运动项目。'); }
  catch { downloadText(exportBase() + '_AI评价.txt', text, 'text/plain;charset=utf-8'); exportStatus('浏览器不允许直接复制，已改为下载文本文件，打开后全选复制给 AI。'); }
};
$('exportJSON').onclick = () => {
  // with no result but pose data, still export the trajectory + the reason, so failures can be diagnosed
  const diag = !(jumps.some(j => j.takeoff != null && j.landing != null) || (takeoffIdx != null && landingIdx != null));
  if (diag && !(series && series.length)) { hasResults(); return; }
  const rep = buildReport(true);
  if (diag) rep.no_result_reason = $('autoNote').textContent;
  downloadText(exportBase() + (diag ? '_诊断' : '') + '.json', JSON.stringify(rep, null, 2), 'application/json');
  exportStatus(diag ? '没有结果，已导出诊断用 JSON（包含逐帧轨迹和原因），可以发给开发者排查。' : '已导出 JSON（包含每一跳的详细数据和逐帧轨迹）。');
};
$('exportCSV').onclick = () => {
  if (!hasResults()) return;
  const rep = buildReport(false);
  const cols = [['跳次', j => j.index], ['跳跃高度_cm', j => j.jump_height_cm], ['滞空时间_ms', j => j.flight_time_ms],
    ['起跳帧', j => j.takeoff_frame], ['最高点帧', j => j.apex_frame], ['落地帧', j => j.landing_frame], ['起跳时间_s', j => j.takeoff_time_s],
    ['滞空法原始_cm', j => j.methods_cm.flight_time_raw], ['落地姿势修正_cm', j => j.methods_cm.landing_posture_corrected],
    ['髋部升高法_cm', j => j.methods_cm.hip_rise], ['脚尖腾空高度法_cm', j => j.methods_cm.toe_apex_height],
    ['交叉验证一致', j => j.cross_check ? (j.cross_check.agrees ? '是' : '否') : ''],
    ['下蹲深度_cm', j => j.phases?.countermovement_depth_cm], ['落地缓冲深度_cm', j => j.phases?.landing_absorption_depth_cm],
    ['起跳膝角_度', j => j.posture?.takeoff ? r1((j.posture.takeoff.knee_angle_deg.left + j.posture.takeoff.knee_angle_deg.right) / 2) : ''],
    ['落地膝角_度', j => j.posture?.landing_contact ? r1((j.posture.landing_contact.knee_angle_deg.left + j.posture.landing_contact.knee_angle_deg.right) / 2) : ''],
    ['计时方式', j => j.timing_method], ['帧率', () => rep.video.fps], ['视频', () => rep.video.file]];
  if (rep.mode === 'box_jump') cols.splice(1, 0, ['测量模式', () => '跳箱'], ['上升时间_ms', j => j.box_jump?.ascent_time_ms],
    ['上升时间法_cm', j => j.methods_cm.ascent_time], ['箱高估算_cm', j => j.box_jump?.box_height_cm_est]);
  const esc = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = '\ufeff' + [cols.map(c => c[0]).join(','), ...rep.jumps.map(j => cols.map(c => esc(c[1](j))).join(','))].join('\r\n');
  downloadText(exportBase() + '.csv', csv, 'text/csv;charset=utf-8');
  exportStatus('已导出 CSV，可以直接用 Excel / WPS 打开。');
};
$('addJump').onclick = () => {
  jumps.push({ takeoff: null, landing: null });
  sel = jumps.length - 1; takeoffIdx = landingIdx = null; compute(); render();
  $('autoNote').textContent = `已新增第 ${jumps.length} 跳：跳到对应位置，分别点「设为起跳帧」和「设为落地帧」。`;
};
$('delJump').onclick = () => {
  if (sel < 0) return;
  jumps.splice(sel, 1);
  if (jumps.length) selectJump(Math.min(sel, jumps.length - 1));
  else { sel = -1; takeoffIdx = landingIdx = null; compute(); render(); }
};
// jump to the current jump's takeoff / landing frame, so both moments can be checked frame by frame
function goMark(which) {
  const idx = which === 'landing' ? landingIdx : which === 'apex' ? apexIdx : takeoffIdx;
  if (idx == null) return;
  video.pause(); seekTo(idx).then(render);
}
$('goTakeoff').onclick = () => goMark('takeoff');
$('goLanding').onclick = () => goMark('landing');
$('goApex').onclick = () => goMark('apex');
// ---------- apex (highest point) of a jump ----------
// Auto marks: vertex of the free-flight parabola from detectFlight() (sub-frame). Marks edited by hand or added
// manually: refit a parabola to the hip (foot in foot mode) over the airborne frames between the marks; if that fails,
// take the highest tracked point; without pose data, the middle of the flight (rise and fall take equally long).
var apexIdx = null, apexInfo = null;     // apex of the jump being viewed: { idx, t, src }
function jumpApex(j, tk = j && j.takeoff, ld = j && j.landing) {
  if (tk == null || ld == null || ld - tk < 2) return null;
  const F = fps(), inside = v => v > (tk + 0.5) / F && v < (ld - 0.5) / F;
  let t = null, src = 'mid';
  if (j && j.auto && j.auto.takeoff === tk && j.auto.landing === ld && j.apexT != null && inside(j.apexT)) { t = j.apexT; src = 'parabola'; }
  else if (series) {
    const footMode = (j && j.signal === 'foot') || (viewInfo && viewInfo.signal === 'foot');
    const P = series.filter(p => p.idx > tk && p.idx < ld).map(p => ({ t: p.idx / F, y: footMode ? p.foot : p.hip })).filter(p => p.y != null);
    if (P.length >= 5) {
      const f = fitParabola(P);
      if (f && f.a > 0 && inside(f.t0 - f.b / (2 * f.a))) { t = f.t0 - f.b / (2 * f.a); src = 'fit'; }
    }
    if (t == null && P.length) { const top = P.reduce((m, p) => p.y < m.y ? p : m); t = top.t; src = 'highest'; }
  }
  if (t == null) t = (tk + ld) / 2 / F;
  const idx = Math.max(tk + 1, Math.min(ld - 1, Math.round(t * F)));
  return { idx, t, src };
}
const APEX_SRC = { parabola: '抛物线顶点，精确到帧以内', fit: '按你标的帧重新拟合抛物线', highest: '腾空期间身体最高的一帧', mid: '起跳和落地的正中间' };
$('resetAuto').onclick = () => {
  const j = jumps[sel];
  if (!j || !j.auto) return;
  takeoffIdx = j.auto.takeoff; landingIdx = j.auto.landing; compute(); drawTimeline(); render();
};
function updateJumpNav() {
  const j = sel >= 0 ? jumps[sel] : null;
  $('jnTitle').textContent = j ? `第 ${sel + 1} 跳` : '当前跳';
  $('goTakeoffIdx').textContent = takeoffIdx ?? '—'; $('goLandingIdx').textContent = landingIdx ?? '—';
  $('goTakeoff').disabled = takeoffIdx == null; $('goLanding').disabled = landingIdx == null;
  $('goApexIdx').textContent = apexIdx ?? '—'; $('goApex').disabled = apexIdx == null;
  $('goApex').title = apexInfo ? `跳到最高点：第 ${apexIdx} 帧，${(apexInfo.t).toFixed(3)} s（${APEX_SRC[apexInfo.src]}）· 快捷键 H` : '跳到最高点那一帧 (H)';
  const manual = j && j.auto && (takeoffIdx !== j.auto.takeoff || landingIdx !== j.auto.landing);
  const st = $('markState');
  st.className = 'jn-state' + (manual ? ' manual' : '');
  st.textContent = !j ? '' : manual ? `手动修正（自动识别为 ${j.auto.takeoff} → ${j.auto.landing}），高度已按你标的帧重算` : j.auto ? '自动识别的帧' : '手动标记';
  $('resetAuto').hidden = !manual;
}
// measuring mode: 原地纵跳 / 跳箱. Switching re-runs the detection on the pose data already analysed (no re-scan).
function setModeUI() {
  const box = isBoxMode();
  document.body.classList.toggle('box-mode', box);
  $('modeNote').innerHTML = box ? '从<b>地面</b>起跳、落在<b>箱子</b>上。按起跳到最高点的髋部上升计算，和原地纵跳的高度可以直接比较。' : '原地起跳、落回地面，按滞空时间计算。';
  $('markLanding').firstChild.textContent = box ? '设为落箱帧 ' : '设为落地帧 ';
  $('goLanding').firstChild.textContent = box ? '看落箱帧' : '看落地帧';
  $('markLanding').querySelector('small').textContent = box ? '把当前帧设为落箱：第一帧脚碰到箱面' : '把当前帧设为落地：第一帧脚尖碰到地面';
}
function applyMode() {
  setModeUI();
  try { localStorage.setItem('jm-mode', isBoxMode() ? 'box' : 'cmj'); } catch {}
  if (series && series.length && jumps.some(j => j.auto)) { jumps = []; sel = -1; takeoffIdx = landingIdx = null; detectFlight(); }
  else { compute(); }
  if (video.duration) render();
}
try { if (localStorage.getItem('jm-mode') === 'box') $('boxMode').checked = true; } catch {}
$('modeCmj').addEventListener('change', () => applyMode());
try { const bh = localStorage.getItem('jm-boxh'); if (bh) $('boxH').value = bh; } catch {}
$('boxH').addEventListener('input', () => { try { localStorage.setItem('jm-boxh', $('boxH').value); } catch {} compute(); });
$('boxMode').addEventListener('change', () => applyMode());
setModeUI();
$('markTakeoff').onclick = () => { takeoffIdx = curIdx(); compute(); drawTimeline(); render(); };
$('markLanding').onclick = () => { landingIdx = curIdx(); compute(); drawTimeline(); render(); };
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || !video.src) return;
  const k = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') { step(e.shiftKey ? -10 : -1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { step(e.shiftKey ? 10 : 1); e.preventDefault(); }
  else if (k === 't') $('markTakeoff').click();
  else if (k === 'l') $('markLanding').click();
  else if (k === 'h') goMark('apex');
  else if (e.key === ' ') { $('play').click(); e.preventDefault(); }
});

function compute() {
  if (sel >= 0 && jumps[sel]) { jumps[sel].takeoff = takeoffIdx; jumps[sel].landing = landingIdx; }
  apexInfo = jumpApex(sel >= 0 ? jumps[sel] : null, takeoffIdx, landingIdx); apexIdx = apexInfo ? apexInfo.idx : null;
  renderJumps(); updateJumpNav(); scheduleHistorySave();
  const kind = isBoxMode() ? '跳箱 · 弹跳高度' : '垂直弹跳高度';
  $('heroLabel').textContent = sel >= 0 && jumps.length > 1 ? `第 ${sel + 1} 跳 · ${kind}` : kind;
  $('check').innerHTML = ''; $('heroStatus').innerHTML = ''; ccState = null;
  if (takeoffIdx == null || landingIdx == null) {
    $('height').className = 'empty'; $('height').innerHTML = '0.0<small>cm</small>';
    $('detail').innerHTML = `起跳帧：${takeoffIdx ?? '未标记'}<br>落地帧：${landingIdx ?? '未标记'}`;
    return;
  }
  if (isBoxMode()) { if (!computeBox()) return; } else {
  const frames = landingIdx - takeoffIdx - 1;          // airborne frames
  const ft = flightTime(takeoffIdx, landingIdx, jumps[sel]);
  const t = ft.t;
  if (t <= 0) { $('height').className = 'empty'; $('height').innerHTML = '<small>落地帧要在起跳帧之后</small>'; return; }
  const h = G * t * t / 8 * 100;
  const err = (G * t / 4) * (1 / fps()) * 100;   // dh/dt · Δt, one-frame uncertainty
  const cc = crossCheck(t);
  const main = !ft.sub && cc && cc.corrected != null ? cc.corrected : h;
  $('height').className = ''; $('height').innerHTML = `${main.toFixed(1)}<small>cm</small>`;
  $('detail').innerHTML =
    `起跳帧 ${takeoffIdx} → 落地帧 ${landingIdx}（空中 ${frames} 帧）<br>` +
    `滞空时间 ${(t * 1000).toFixed(0)} ms @ ${fps()} fps<br>` +
    (ft.sub ? (jumps[sel]?.timing === 'foot' ? `按脚部速度插值，精确到帧以内` : `髋部抛物线拟合，精确到帧以内`) : `单帧误差约 ±${err.toFixed(1)} cm`);
  renderCheck(h, cc);
  }
  if (series && sel >= 0 && jumps[sel]) {
    const a = analyseJump(jumps[sel], sel);
    const cf = a.confidence;
    if (cf) {
      const col = cf.level === '高' ? 'var(--good, #4ade80)' : cf.level === '中' ? 'var(--warn)' : '#f87171';
      $('check').innerHTML += `<div style="margin-top:6px">结果可信度：<b style="color:${col}">${cf.level}</b>${cf.reasons.length ? '（' + cf.reasons.join('；') + '）' : ''}${cf.level === '低' ? '<br>建议逐帧检查起跳和落地帧。' : ''}</div>`;
    }
    const lines = [...(a.problems || []).map(x => '⚠ 可疑：' + x), ...(a.warnings || []).map(x => '⚠ ' + x)];
    if (lines.length) $('check').innerHTML += `<div style="color:var(--warn);margin-top:6px">${lines.join('<br>')}${a.suspect ? '<br>这一跳不计入最好成绩和平均值。' : ''}</div>`;
  }
  renderHeroStatus();
}
// one line next to the big number: where the marks come from, how much to trust them, and whether it still needs a look
function renderHeroStatus() {
  const j = sel >= 0 ? jumps[sel] : null;
  const manual = j && j.auto && (takeoffIdx !== j.auto.takeoff || landingIdx !== j.auto.landing);
  const src = !j || !j.auto ? '手动标记' : manual ? '手动修正' : '自动识别';
  const a = series && j ? analyseJump(j, sel) : null;
  const cf = a && a.confidence ? a.confidence.level : null;
  const pills = [`<span class="hs-pill">${src}</span>`];
  if (cf) pills.push(`<span class="hs-pill ${cf === '高' ? 'ok' : 'warn'}">可信度${cf}</span>`);
  if (ccState) pills.push(`<span class="hs-pill ${ccState.level === 'ok' ? 'ok' : 'warn'}">${ccState.text}</span>`);
  const done = (cf === '高' && ccState && ccState.level === 'ok') || manual;
  const sus = a && a.suspect;
  const noBoxH = isBoxMode() && !(parseFloat($('boxH').value) > 0);
  if (noBoxH) pills.push('<span class="hs-tag warn">未填箱子高度 · 结果可能偏低</span>');
  else pills.push(sus ? '<span class="hs-tag bad">可疑 · 不计入成绩</span>' : done ? `<span class="hs-tag ok">${manual ? '已人工确认' : '结果可靠'}</span>` : '<span class="hs-tag warn">待复核：请逐帧核对起跳 / 落地帧</span>');
  $('heroStatus').innerHTML = pills.join('');
}

// Flight time for a pair of marks. Marks are "last frame on the ground" and "first frame back on the ground", so the
// airborne frames are takeoff+1 … landing−1. The real moments fall somewhere inside the two marked frames (on average
// half a frame each), so the unbiased estimate is (landing − takeoff − 1) frames. If the marks are still the ones the
// parabola fit produced, use its sub-frame flight time instead.
function flightTime(tk, ld, j) {
  if (j && j.flightT && j.auto && j.auto.takeoff === tk && j.auto.landing === ld) return { t: j.flightT, sub: true };
  return { t: (ld - tk - 1) / fps(), sub: false };
}

// ---------- box jump (跳箱模式) ----------
// Landing is on the box, higher than take-off, so the flight time is cut short and g·t²/8 would read far too low.
// The rise only depends on take-off → apex: after toe-off the body is in free fall, so the rise h and the time to the
// apex t_up are tied by h = g·t_up²/2 (needs no scale). Take-off = sub-frame toe-off from the foot speed (auto marks)
// or the middle of the frame after the last ground frame (edited marks); apex = vertex of the hip parabola (jumpApex()).
// One frame of take-off error moves h by g·t_up/fps (≈ 6 cm at 50 fps), twice the flight-time method → film fast.
// hip-to-lowest-foot distance in leg lengths (hip→knee→ankle) in one frame: a ratio inside a single frame, so the
// distance from the camera cancels out. Tells how bent the legs are at take-off vs on touching the box.
function legRatio(idx) {
  for (const k of [idx, idx - 1, idx + 1]) {
    const p = lmAt(k); if (!p) continue;
    const W = video.videoWidth || 1, H = video.videoHeight || 1, L = p.lm, P = i => [L[i].x * W, L[i].y * H];
    const d = (a, b) => Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]);
    const legPx = (d(23, 25) + d(25, 27) + d(24, 26) + d(26, 28)) / 2;
    const hipY = (P(23)[1] + P(24)[1]) / 2, footY = Math.max(...[29, 30, 31, 32].map(i => P(i)[1]));
    if (legPx > 0) return (footY - hipY) / legPx;
  }
  return null;
}
function boxCalc(j, tk = j && j.takeoff, ld = j && j.landing) {
  if (tk == null || ld == null || ld <= tk + 1) return null;
  const F = fps(), ap = jumpApex(j, tk, ld);
  const autoMarks = !!(j && j.auto && j.auto.takeoff === tk && j.auto.landing === ld);
  const subT = autoMarks && j.box && j.box.tTake != null;
  const tT = subT ? j.box.tTake / F : (tk + 0.5) / F;
  // (A) ascent time to the apex of the hip curve. Needs the camera side-on: when the jumper moves toward/away from the
  // camera the image apex shifts (jump box/1.mov, low rear camera, ~60 % farther away by the box: 33 cm vs ~70 cm).
  let asc = null, tUp = null;
  if (ap && ap.src !== 'mid') { tUp = ap.t - tT; if (tUp > 0) asc = G * tUp * tUp / 2 * 100; else tUp = null; }
  const cc = series ? crossCheck(null, tk, ld, j) : null;
  const hip = cc && !cc.reason && cc.hipRise != null && !cc.frontal ? cc.hipRise : null;
  // (B) box height + timing (when the box height is entered). At the moment the feet touch the box the body has risen
  // r = box height − (leg-ratio at take-off − leg-ratio at contact) × leg length, after a free flight of Δt seconds:
  // r = v0·Δt − g·Δt²/2 → v0 → h = v0²/(2g). Uses only times and one-frame ratios, so camera angle and distance don't
  // matter, and it is not very sensitive to the contact frame (contact is close to the apex).
  const Bcm = parseFloat($('boxH') && $('boxH').value);
  let bh = null;
  if (Bcm > 0) {
    const st = parseFloat($('stature').value), legM = 0.49 * (st > 0 ? st : 172) / 100;
    const rT = legRatio(tk), rC = legRatio(ld);
    const dPost = rT != null && rC != null ? Math.max(-0.4, Math.min(0.8, (rT - rC) * legM)) : 0;
    const r = Bcm / 100 - dPost, h = dt => { const v0 = (r + G * dt * dt / 2) / dt; return v0 * v0 / (2 * G) * 100; };
    const dt = (ld - 0.5) / F - tT;
    if (dt > 0.08 && r > 0) bh = { h: h(dt), r: r * 100, dPost: dPost * 100, dt, posture: rT != null && rC != null, err: Math.max(Math.abs(h(dt + 1 / F) - h(dt)), dt - 1 / F > 0.05 ? Math.abs(h(dt - 1 / F) - h(dt)) : 0) };
  }
  if (bh) return { h: bh.h, method: 'boxh', bh, asc, hip, combined: false, cc, tUp, subTake: subT, apex: ap, err: bh.err };
  if (asc == null) return null;
  // without the box height: mean of the ascent-time and hip-rise methods when they agree, else ascent time alone
  const agree = hip != null && Math.abs(hip - asc) <= Math.max(3, 0.15 * asc);
  return { h: agree ? (asc + hip) / 2 : asc, method: agree ? 'mean' : 'ascent', asc, hip, combined: agree, cc, tUp, subTake: subT, apex: ap, err: G * tUp / F * 100 * (agree ? 0.5 : 1) };
}
function computeBox() {
  const j = sel >= 0 ? jumps[sel] : null, b = boxCalc(j, takeoffIdx, landingIdx);
  if (!b) { $('height').className = 'empty'; $('height').innerHTML = landingIdx <= takeoffIdx + 1 ? '<small>落箱帧要在起跳帧之后</small>' : '<small>跳箱模式需要姿态数据：请先运行一键识别（或填写箱子高度）</small>'; return false; }
  const cc = b.cc || crossCheck(null);
  $('height').className = ''; $('height').innerHTML = `${b.h.toFixed(1)}<small>cm</small>`;
  const boxCm = cc && !cc.reason && cc.boxCm != null ? cc.boxCm : null;
  // no box height: the hip-curve methods depend on the camera angle and read far too low on oblique / low footage
  // (jump box/2.mov: 37.8 cm vs 54.2 cm with the 75 cm box entered)
  $('detail').innerHTML = (b.method !== 'boxh' ? '<span style="color:var(--warn)"><b>还没填箱子高度</b>：现在是按髋部曲线估算的，斜着或贴地拍时会明显偏低。请在左侧「箱子高度」填上（如 75），结果会自动更新。</span><br>' : '') +
    (b.method === 'boxh'
      ? `起跳帧 ${takeoffIdx} → 落箱帧 ${landingIdx}，用时 ${(b.bh.dt * 1000).toFixed(0)} ms @ ${fps()} fps<br>` +
        `箱高法：箱子 ${parseFloat($('boxH').value)} cm，落箱时身体已升高约 ${b.bh.r.toFixed(0)} cm（落箱时腿比起跳时${b.bh.dPost >= 0 ? '弯' : '直'} ${Math.abs(b.bh.dPost).toFixed(0)} cm）<br>起跳或落箱帧差 1 帧约 ±${Math.max(0.5, b.err).toFixed(1)} cm`
      : `起跳帧 ${takeoffIdx} → 最高点 ${b.apex.idx} → 落箱帧 ${landingIdx}<br>` +
        `上升时间 ${(b.tUp * 1000).toFixed(0)} ms @ ${fps()} fps · ` + (b.combined ? '取上升时间法和髋部升高法的平均<br>' : '按上升时间法 h = g·t²/2<br>') +
        (b.subTake && b.apex.src === 'parabola' ? '起跳按脚部速度插值、最高点按抛物线顶点，精确到帧以内' : `起跳帧差 1 帧约 ±${b.err.toFixed(1)} cm`) +
        '') +
    (boxCm != null && !cc.frontal ? (j && j.box && j.box.onBox === false ? '<br>这一跳落回了地面（没识别到箱子）' : `<br>箱子高度约 ${boxCm.toFixed(0)} cm（估算）`) : '');
  renderBoxCheck(b, cc);
  return true;
}

// ---------- multiple jumps ----------
function jumpHeight(j) {
  if (j.takeoff == null || j.landing == null || j.landing <= j.takeoff) return null;
  if (isBoxMode()) { const b = boxCalc(j); return b ? b.h : null; }
  const { t, sub } = flightTime(j.takeoff, j.landing, j);
  if (t <= 0) return null;
  if (sub) return G * t * t / 8 * 100;          // parabola contact times already ignore tucked legs
  const cc = series ? crossCheck(t, j.takeoff, j.landing, j) : null;
  return cc && cc.corrected != null ? cc.corrected : G * t * t / 8 * 100;
}
function selectJump(i) {
  sel = i; takeoffIdx = jumps[i].takeoff; landingIdx = jumps[i].landing;
  compute(); video.pause();
  seekTo(takeoffIdx ?? curIdx()).then(render);
}
function renderJumps() {
  const box = $('jumpList');
  if (!box) return;
  $('jumpCount').textContent = jumps.length ? `共 ${jumps.length} 次` : '';
  if (!jumps.length) {
    box.innerHTML = '<div class="jl-empty">运行 AI 自动识别后，视频里的每一次起跳都会列在这里，点击即可查看。也可以手动标记后点「新增一跳」。</div>';
    return;
  }
  const hs = jumps.map(jumpHeight);
  const an = series ? jumps.map(analyseJump) : [];
  const valid = hs.filter((h, i) => h != null && !an[i]?.suspect);
  const best = valid.length ? Math.max(...valid) : null;
  box.innerHTML = jumps.map((j, i) => {
    const h = hs[i], sus = an[i]?.suspect;
    const isBest = h != null && !sus && h === best && valid.length > 1;
    const t = j.takeoff != null ? (j.takeoff / fps()).toFixed(2) + ' s' : '未标记';
    const manual = j.auto && (j.takeoff !== j.auto.takeoff || j.landing !== j.auto.landing);
    const ap = jumpApex(j);
    return `<div class="jl-item${i === sel ? ' on' : ''}" data-i="${i}" role="button" tabindex="0">
      <span class="jl-no">${i + 1}</span>
      <span class="jl-meta">第 ${i + 1} 跳${isBest ? '<em>最高</em>' : ''}${sus ? '<em style="background:var(--warn)">可疑</em>' : ''}<small>${sus ? an[i].problems[0] : '起跳于 ' + t + (an[i]?.confidence ? ' · 可信度' + an[i].confidence.level : '')}</small></span>
      <span class="jl-h">${h != null ? h.toFixed(1) + '<small>cm</small>' : '—'}</span>
      <span class="jl-frames">
        <button data-go="takeoff" ${j.takeoff == null ? 'disabled' : ''}>起跳帧<b>${j.takeoff ?? '—'}</b></button>
        <button data-go="apex" ${ap ? '' : 'disabled'}>最高点<b>${ap ? ap.idx : '—'}</b></button>
        <button data-go="landing" ${j.landing == null ? 'disabled' : ''}>${isBoxMode() ? '落箱帧' : '落地帧'}<b>${j.landing ?? '—'}</b></button>
        ${manual ? '<span class="jl-tag">手动修正</span>' : (!j.auto ? '<span class="jl-tag" style="color:var(--dim)">手动标记</span>' : '')}
      </span>
    </div>`;
  }).join('');
  box.querySelectorAll('.jl-item').forEach(b => b.onclick = () => selectJump(+b.dataset.i));
  box.querySelectorAll('.jl-frames button').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const i = +b.closest('.jl-item').dataset.i;
    if (i !== sel) selectJump(i);
    goMark(b.dataset.go);
  });
  updateJumpScrollHint();
}
// the list scrolls inside its card: say so, and fade the bottom edge while more rows are hidden
function updateJumpScrollHint() {
  const box = $('jumpList');
  if (!box || !jumps.length) return;
  const more = box.scrollHeight > box.clientHeight + 4, atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
  box.classList.toggle('more', more && !atEnd);
  $('jumpCount').innerHTML = `共 <b>${jumps.length}</b> 次` + (more ? ' · 向下滚动查看全部 ↓' : '');
}
$('jumpList').addEventListener('scroll', updateJumpScrollHint);
window.addEventListener('resize', updateJumpScrollHint);

