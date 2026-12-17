// JumpMeter · 逐帧控制、分析区间、多跳列表、标记
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- manual stepping & marking ----------
// Keep the last requested target while Safari is still completing the previous seek.
let pendingFrame = null, stepTimer = 0;
function cancelStep() {
  pendingFrame = null;
  clearTimeout(stepTimer);
}
function step(n) {
  if (!totalFrames() || runningJob || transcoding) return;
  if (pairedReview()) { scrubbing = false; seekTo(reviewIndex+n); return; }
  video.pause();
  const target = Math.max(0, Math.min(totalFrames()-1,(pendingFrame ?? curIdx()) + n));
  cancelStep();
  pendingFrame = target;
  const locate = retry => {
    const start = mediaTimeAt(target), end = Math.min(video.duration,mediaTimeAt(target+1));
    stepTimer = setTimeout(() => {
      if (pendingFrame !== target) return;
      if (!video.seeking && curIdx() === target) { cancelStep(); render(); return; }
      if (!retry) locate(true);
      else { cancelStep(); render(); playbackNotice('定位失败，请重新选择原视频。'); }
    }, 700);
    try { video.currentTime = start + (end-start)*(retry ? .65 : .5); }
    catch { cancelStep(); playbackNotice('暂时无法定位，请等视频载入。'); }
  };
  playbackNotice('');
  locate(false);
}
video.addEventListener('seeked', () => {
  if (pendingFrame === curIdx() && !video.seeking) cancelStep();
});
video.addEventListener('emptied',cancelStep);
function playbackNotice(text) {
  let note = $('playNotice');
  if (!note && text) {
    note = document.createElement('div');
    note.id = 'playNotice';
    note.setAttribute('role','status');
    note.className = 'note';
    $('play').closest('.toolbar').after(note);
  }
  if (note) { note.hidden = !text; note.textContent = text; }
}
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('prev10').onclick = () => step(-10); $('next10').onclick = () => step(10);
$('play').onclick = () => {
  if (!video.duration || runningJob || transcoding) return;
  cancelStep();
  if (pairedReview()) { playReview(); return; }
  if (!video.paused) { video.pause(); return; }
  playbackNotice('');
  video.playsInline = true;
  video.muted = true;
  if (video.ended || curIdx() === totalFrames()-1) video.currentTime = 0;
  // Stay within the tap's user activation, even when a seek is pending.
  video.play().catch(err => {
    syncPlay();
    if (err.name !== 'AbortError') playbackNotice('浏览器未能播放。请再点一次画面，或重新导入原视频。');
  });
};
// A second touch target, without stealing foot or plane calibration taps.
video.addEventListener('click', e => {
  if (document.body.classList.contains('mobileUI') && !e.defaultPrevented &&
      !drawingPlane && !$('footPanel').open && !runningJob && !transcoding) $('play').click();
});
// precise controls: frame scrubber, big frame readout, explicit play / pause state
let scrubbing = false;
$('scrub').addEventListener('input', () => { scrubbing = true; video.pause(); seekTo(+$('scrub').value).then(render); });
$('scrub').addEventListener('change', () => { scrubbing = false; });
const syncPlay = () => { const p = reviewTick != null || (!video.paused && !video.ended); $('playIcon').textContent = p ? '❚❚' : '▶'; $('playText').textContent = p ? '暂停' : '播放'; };
video.addEventListener('play', syncPlay); video.addEventListener('pause', syncPlay); video.addEventListener('ended', syncPlay);

// timeupdate may fire only four times per second. Prefer the presented frame's PTS.
// Keep a watchdog for browsers that expose video callbacks but stop delivering them.
let videoTick = null, screenTick = null, lastPresentation = 0, lastPainted = -1;
function stopReview() {
  if (videoTick != null) video.cancelVideoFrameCallback?.(videoTick);
  if (screenTick != null) cancelAnimationFrame(screenTick);
  videoTick = screenTick = null;
  lastPainted = -1;
}
function startReview() {
  stopReview();
  if (video.paused || video.ended) return;
  lastPresentation = 0;
  function paint(t) {
    if (video.seeking || runningJob || !Number.isFinite(t)) return;
    const i = frameIndexAt(t);
    if (lastPainted === i) return;
    lastPainted = i;
    render(t);
  }
  function presented(now,meta) {
    if (video.paused || video.ended) return;
    videoTick = video.requestVideoFrameCallback(presented);
    lastPresentation = now;
    paint(meta.mediaTime);
  }
  function fallback(now) {
    if (video.paused || video.ended) return;
    screenTick = requestAnimationFrame(fallback);
    if (!lastPresentation || now-lastPresentation > Math.max(80,1500/playbackFps()/video.playbackRate)) paint(video.currentTime);
  }
  if (typeof video.requestVideoFrameCallback === 'function') videoTick = video.requestVideoFrameCallback(presented);
  screenTick = requestAnimationFrame(fallback);
}
video.addEventListener('playing',startReview);
video.addEventListener('emptied',()=>{stopReview();playbackNotice('');});
for (const event of ['pause','ended']) video.addEventListener(event,()=>{
  if (!video.paused && !video.ended) return;
  stopReview();
  if (!video.seeking) render();
});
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
  $('rgVal').textContent = !on ? '整段' : rangeSel ? `${mediaTimeAt(p).toFixed(2)}–${mediaTimeAt(q+1).toFixed(2)} s（${q - p + 1} 帧）` : '整段（自动找起跳）';
}
const onRange = which => () => {
  const N = Math.max(0, totalFrames() - 1);
  let p = +$('rgFrom').value, q = +$('rgTo').value;
  if (p > q) { if (which === 'from') p = q; else q = p; }
  if (captureReview) resetCapture();
  rangeSel = (p <= 0 && q >= N) ? null : [p, q];
  updateRangeUI(); drawTimeline(); paintCapture();
  video.pause(); seekTo(which === 'from' ? p : q).then(render);      // show where the edge is
};
$('rgFrom').addEventListener('input', onRange('from'));
$('rgTo').addEventListener('input', onRange('to'));
$('rgReset').onclick = () => { rangeSel = null; resetCapture(); paintCapture(); updateRangeUI(); drawTimeline(); };
function updateReadout(i, displayTime = video.currentTime) {
  updateRangeUI();
  const N = Math.max(0, totalFrames() - 1), sc = $('scrub');
  sc.disabled = !video.duration; sc.max = N;
  if (!scrubbing) sc.value = i;
  sc.style.setProperty('--p', (N ? i / N * 100 : 0) + '%');
  $('roFrame').textContent = i; $('roTotal').textContent = N; $('roTime').textContent = displayTime.toFixed(3) + ' s';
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
  const cols = [['跳次', j => j.index], ['专项',()=>protocolLabel(rep.protocol)], ['测量定义',()=>definitionNames[rep.protocol.definition]], ['跳跃高度_cm', j => j.jump_height_cm], ['滞空时间_ms', j => j.flight_time_ms],
    ['计入统计', j => j.eligible ? '是' : '否'], ['未计入原因', j => j.exclusion_reason],
    ['原始估算_cm', j => j.raw_estimate_cm], ['可信度', j => j.confidence?.level],
    ['起跳帧', j => j.takeoff_frame], ['最高点帧', j => j.apex_frame], ['落地帧', j => j.landing_frame], ['起跳时间_s', j => j.takeoff_time_s],
    ['视频起跳位置_s', j => j.media_takeoff_s], ['视频落地位置_s', j => j.media_landing_s],
    ['计时依据', () => rep.timing.time_basis], ['播放帧率', () => rep.timing.playback_fps],
    ['滞空法原始_cm', j => j.methods_cm.flight_time_raw], ['落地姿势修正_cm', j => j.methods_cm.landing_posture_corrected],
    ['髋部升高法_cm', j => j.methods_cm.hip_rise], ['脚尖腾空高度法_cm', j => j.methods_cm.toe_apex_height],
    ['交叉验证一致', j => j.cross_check ? (j.cross_check.agrees ? '是' : '否') : ''],
    ['下蹲深度_cm', j => j.phases?.countermovement_depth_cm], ['落地缓冲深度_cm', j => j.phases?.landing_absorption_depth_cm],
    ['起跳膝角_度', j => j.posture?.takeoff ? r1((j.posture.takeoff.knee_angle_deg.left + j.posture.takeoff.knee_angle_deg.right) / 2) : ''],
    ['落地膝角_度', j => j.posture?.landing_contact ? r1((j.posture.landing_contact.knee_angle_deg.left + j.posture.landing_contact.knee_angle_deg.right) / 2) : ''],
    ['接触中点_cm',j=>j.contact_window?.midpoint_cm], ['未采用的脚速插值_cm',j=>j.contact_window?.interpolated_cm],
    ['纵跳重心参考_cm',j=>j.com_check?.height_cm],['重心减滞空_cm',j=>j.com_check?.minus_flight_cm],
    ['双脚起跳候选',j=>j.foot_candidates?.takeoff.combined],['双脚落地候选',j=>j.foot_candidates?.landing.combined],
    ['平面投影参考_cm',j=>j.box_jump?.plane_check?.projected_rise_cm],
    ['计时方式', j => j.timing_method], ['帧率', () => rep.video.fps], ['视频', () => rep.video.file],
    ['参考高度_cm', j => j.reference_height_cm], ['参考类型', referenceLabel]];
  if (rep.mode === 'box_jump') cols.splice(1, 0, ['测量模式', () => '跳箱'], ['上升时间_ms', j => j.box_jump?.ascent_time_ms],
    ['重心上升时间法_cm', j => j.methods_cm.com_ascent_time], ['髋部上升时间法_cm', j => j.methods_cm.hip_ascent_time],
    ['箱高估算_cm', j => j.box_jump?.box_height_cm_est]);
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
  scrubbing = false; video.pause(); seekTo(idx).then(render);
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
  const inside = v => v > motionTime(tk + 0.5) && v < motionTime(ld - 0.5);
  let t = null, src = 'mid';
  if (j && j.auto && j.auto.takeoff === tk && j.auto.landing === ld && j.apexT != null && inside(j.apexT)) { t = j.apexT; src = 'parabola'; }
  else if (series) {
    const footMode = (j && j.signal === 'foot') || (viewInfo && viewInfo.signal === 'foot');
    const P = frameSlice(series,tk+1,ld).map(p => ({ t: motionTime(p.idx), y: footMode ? p.foot : p.hip })).filter(p => p.y != null);
    if (P.length >= 5) {
      const f = fitParabola(P);
      if (f && f.a > 0 && inside(f.t0 - f.b / (2 * f.a))) { t = f.t0 - f.b / (2 * f.a); src = 'fit'; }
    }
    if (t == null && P.length) { const top = P.reduce((m, p) => p.y < m.y ? p : m); t = top.t; src = 'highest'; }
  }
  // With an elevated landing the midpoint does not locate an apex.
  if (t == null && isBoxMode()) return null;
  if (t == null) t = (motionTime(tk) + motionTime(ld)) / 2;
  const idx = Math.max(tk + 1, Math.min(ld - 1, Math.round(motionIndex(t))));
  return { idx, t, src };
}
const APEX_SRC = { parabola: '抛物线顶点，帧间估算', fit: '按你标的帧重新拟合抛物线', highest: '腾空期间身体最高的一帧', mid: '起跳和落地的正中间' };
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
  updateProtocol();
  const box = isBoxMode();
  document.body.classList.toggle('box-mode', box);
  $('modeNote').innerHTML = box ? '从<b>地面</b>起跳、落在<b>箱子</b>上。请从正侧面固定拍摄，镜头与髋部等高。优先按全身重心的上升时间估算。' : '按腾空时间估算，起跳和落地应等高。';
  $('markLanding').firstChild.textContent = box ? '设为落箱帧 ' : '设为落地帧 ';
  $('goLanding').firstChild.textContent = box ? '看落箱帧' : '看落地帧';
  $('markLanding').querySelector('small').textContent = box ? '把当前帧设为落箱：第一帧脚碰到箱面' : '把当前帧设为落地：第一帧脚尖碰到地面';
}
function applyMode() {
  if(drawingPlane)stopPicking();
  setModeUI();
  try { localStorage.setItem('jm-mode', isBoxMode() ? 'box' : 'cmj'); } catch {}
  if (series && series.length && jumps.some(j => j.auto)) { jumps = []; sel = -1; takeoffIdx = landingIdx = null; detectFlight(); }
  else { compute(); }
  if (!jumps.length) compute();
  paintCapture();
  if (video.duration) render();
}
try { if (localStorage.getItem('jm-mode') === 'box') $('boxMode').checked = true; } catch {}
$('modeCmj').addEventListener('change', () => applyMode());
try { const bh = localStorage.getItem('jm-boxh'); if (bh) $('boxH').value = bh; } catch {}
$('boxH').addEventListener('input', () => { try { localStorage.setItem('jm-boxh', $('boxH').value); } catch {} compute(); });
$('boxMode').addEventListener('change', () => applyMode());
setModeUI();
$('markTakeoff').onclick = () => { pauseReview(); takeoffIdx = curIdx(); compute(); drawTimeline(); render(); };
$('markLanding').onclick = () => { pauseReview(); landingIdx = curIdx(); compute(); drawTimeline(); render(); };
document.addEventListener('keydown', e => {
  if ($('athletes')?.open || (document.body.dataset.screen && document.body.dataset.screen!=='measure') || $('mCamera')?.open) return;
  if (runningJob || ['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName) || !video.src || !$('historyPanel').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && ['BUTTON','SUMMARY'].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') { step(e.shiftKey ? -10 : -1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { step(e.shiftKey ? 10 : 1); e.preventDefault(); }
  else if (k === 't') $('markTakeoff').click();
  else if (k === 'l') $('markLanding').click();
  else if (k === 'h') goMark('apex');
  else if (e.key === ' ') { $('play').click(); e.preventDefault(); }
});

function compute() {
  if (sel < 0 && !jumps.length && (takeoffIdx != null || landingIdx != null)) {
    jumps.push({takeoff:takeoffIdx,landing:landingIdx}); sel = 0;
  }
  if (sel >= 0 && jumps[sel]) { jumps[sel].takeoff = takeoffIdx; jumps[sel].landing = landingIdx; }
  apexInfo = jumpApex(sel >= 0 ? jumps[sel] : null, takeoffIdx, landingIdx); apexIdx = apexInfo ? apexInfo.idx : null;
  const rows = jumps.map(analyseJump);
  window.roster?.result(rows);
  measurementNotes(rows[sel]); updateCues(rows[sel]);
  syncDesk(rows); renderJumps(rows); updateJumpNav(); scheduleHistorySave();
  $('reboundCheck').hidden=currentProtocol().type!=='DJ'||!rows[sel]?.valid;
  $('reboundCheck').textContent=rows[sel]?.rebound_confirmed?'已确认反弹 · 撤销':'确认本跳为触地后的反弹';
  const kind = isBoxMode() ? '跳箱 · 弹跳高度' : '垂直弹跳高度';
  $('heroLabel').textContent = sel >= 0 && jumps.length > 1 ? `第 ${sel + 1} 跳 · ${kind}` : kind;
  $('check').innerHTML = ''; $('heroStatus').innerHTML = ''; ccState = null;
  if (takeoffIdx == null || landingIdx == null) {
    $('height').className = 'empty'; $('height').innerHTML = '—<small>cm</small>';
    $('detail').innerHTML = `起跳帧：${takeoffIdx ?? '未标记'}<br>落地帧：${landingIdx ?? '未标记'}`;
    return;
  }
  const row = rows[sel] || analyseJump({ takeoff: takeoffIdx, landing: landingIdx }, 0);
  if (!row.valid) {
    $('height').className = 'unscored';
    $('height').textContent = isBoxMode() ? '请检查落箱帧' : '请检查落地帧';
    $('detail').textContent = '结束帧需要晚于起跳帧。';
    return;
  }
  if (!row.eligible) {
    renderExcluded(row);
    return;
  }
  if (isBoxMode()) { if (!computeBox()) return; } else {
  const frames = landingIdx - takeoffIdx - 1;          // airborne frames
  const ft = flightTime(takeoffIdx, landingIdx, jumps[sel]);
  const t = ft.t;
  if (t <= 0) { $('height').className = 'empty'; $('height').innerHTML = '<small>落地帧要在起跳帧之后</small>'; return; }
  const h = G * t * t / 8 * 100;

  const cc = crossCheck(t);
  $('height').className = ''; $('height').innerHTML = `${row.jump_height_cm.toFixed(1)}<small>cm</small>`;
  $('detail').innerHTML =
    `起跳帧 ${takeoffIdx} → 落地帧 ${landingIdx}（空中 ${frames} 帧）<br>` +
    `滞空时间 ${(t * 1000).toFixed(0)} ms · ${slowSegment ? "分段计时" : fps()+" fps"}<br>` +
    (ft.sub ? (jumps[sel]?.timing === 'foot' ? `按脚部速度插值，帧间估算` : `髋部抛物线拟合，帧间估算`) : `按接触区间中点估算`) + comparisonHTML(row) + frameReviewHTML(row);
  renderCheck(h, cc);
  }
  if (series && sel >= 0 && jumps[sel]) {
    const a = row;
    const cf = a.confidence;
    if (cf) {
      const col = cf.level === '高' ? 'var(--good, #4ade80)' : cf.level === '中' ? 'var(--warn)' : '#f87171';
      $('check').innerHTML += `<div style="margin-top:6px">结果可信度：<b style="color:${col}">${cf.level}</b>${cf.reasons.length ? '（' + cf.reasons.join('；') + '）' : ''}${cf.level === '低' ? '<br>建议逐帧检查起跳和落地帧。' : ''}</div>`;
    }
    const lines = [...(a.problems || []).map(x => '⚠ 可疑：' + x), ...(a.warnings || []).map(x => '⚠ ' + x)];
    if (lines.length) $('check').innerHTML += `<div style="color:var(--warn);margin-top:6px">${lines.join('<br>')}${a.suspect ? '<br>这一跳不计入最好成绩和平均值。' : ''}</div>`;
  }
  renderHeroStatus(row);
}

function renderExcluded(row) {
  const retake = row.status === 'retake';
  const ref = row.reference_height_cm;
  const equivalent = row.reference_kind === 'same_time_vertical';
  const height = $('height');
  if (ref != null) {
    height.className = 'reference';
    height.innerHTML = `${ref.toFixed(1)}<small>cm</small>`;
    if (equivalent) $('heroLabel').textContent = `第 ${row.index} 跳 · 等时纵跳换算`;
  } else {
    height.className = 'unscored';
    height.textContent = '暂无可用估算';
  }
  const hint = equivalent ? '等时换算' : retake ? '建议重拍' : '待复核';
  $('heroStatus').innerHTML = (ref != null ? `<span class="hs-pill warn">仅供参考 · ${hint}</span>` : '') +
    '<span class="hs-tag bad">不计入成绩</span>';
  const tip = equivalent ? '此值不能代表跳箱时的实际弹跳高度。请运行自动识别，检查起跳到最高点的轨迹。'
    : retake ? '请从正侧面固定拍摄，镜头与髋部等高，确保全身和箱面始终入镜。'
    : ref == null ? '请重新标记，确保起跳和接触之间有腾空帧。'
    : row.suspect ? '请逐帧确认这两个标记属于同一次完整起跳。'
    : '可逐帧调整标记，高度会自动重算。';
  $('detail').innerHTML = `<b>${row.exclusion_reason}</b><br>${tip}` + comparisonHTML(row) + frameReviewHTML(row);
  const info = [`起跳帧 ${takeoffIdx} → ${isBoxMode() ? '落箱' : '落地'}帧 ${landingIdx} · ${slowSegment?"分段计时":fps()+" fps"}`];
  if (row.box_jump?.ascent_time_ms != null) info.push(`起跳至最高点 ${row.box_jump.ascent_time_ms} ms`);
  else if (row.flight_time_ms != null) info.push(`腾空时间 ${row.flight_time_ms} ms`);
  if (retake) info.push('画面里的腿长变化过大，最高点判断可能有偏差。');
  else info.push(...(row.confidence?.reasons || []), ...(row.warnings || []));
  $('check').innerHTML = `<details class="cc"><summary><b>查看测量详情</b></summary><div class="cc-body">${info.join('<br>')}</div></details>`;
}
// one line next to the big number: where the marks come from, how much to trust them, and whether it still needs a look
function renderHeroStatus(a) {
  const j = sel >= 0 ? jumps[sel] : null;
  const manual = j && j.auto && (takeoffIdx !== j.auto.takeoff || landingIdx !== j.auto.landing);
  const src = !j || !j.auto ? '手动标记' : manual ? '手动修正' : '自动识别';
  const cf = a && a.confidence ? a.confidence.level : null;
  const pills = [`<span class="hs-pill">${src}</span>`];
  if (cf) pills.push(`<span class="hs-pill ${cf === '高' ? 'ok' : 'warn'}">可信度${cf}</span>`);
  if (ccState) pills.push(`<span class="hs-pill ${ccState.level === 'ok' ? 'ok' : 'warn'}">${ccState.text}</span>`);
  pills.push('<span class="hs-tag ok">已计入成绩</span>');
  $('heroStatus').innerHTML = pills.join('');
}

// Flight time for a pair of marks. Marks are "last frame on the ground" and "first frame back on the ground", so the
// airborne frames are takeoff+1 … landing−1. The real moments fall somewhere inside the two marked frames (on average
// half a frame each), so the unbiased estimate is (landing − takeoff − 1) frames. If the marks are still the ones the
// parabola fit produced, use its sub-frame flight time instead.
function flightTime(tk, ld, j) {
  if (j && j.flightT && j.auto && j.auto.takeoff === tk && j.auto.landing === ld) {
    if (!isBoxMode() && viewInfo?.frontal && j.timing==='foot')
      return { t:timeSpan(tk+.5,ld-.5),sub:false,fallback:true,interpolated:j.flightT };
    return { t: j.flightT, sub: true };
  }
  return { t: timeSpan(tk + 0.5, ld - 0.5), sub: false };
}

// ---------- box jump (跳箱模式) ----------
// Landing is on the box, higher than take-off, so the flight time is cut short and g·t²/8 would read far too low.
// The rise only depends on take-off → apex: after toe-off the body is in free fall, so the rise h and the time to the
// apex t_up are tied by h = g·t_up²/2 (needs no scale). Take-off = sub-frame toe-off from the foot speed (auto marks)
// or the middle of the frame after the last ground frame (edited marks); apex = vertex of the hip parabola (jumpApex()).
// One frame of take-off error moves h by g·t_up/fps (≈ 6 cm at 50 fps), twice the flight-time method → film fast.
function boxCalc(j, tk = j && j.takeoff, ld = j && j.landing) {
  if (tk == null || ld == null || ld <= tk + 1) return null;
  const F = fps(), ap = jumpApex(j, tk, ld);
  const autoMarks = !!(j && j.auto && j.auto.takeoff === tk && j.auto.landing === ld);
  const subT = autoMarks && j.box && j.box.tTake != null;
  const tT = subT ? motionTime(j.box.tTake) : motionTime(tk + 0.5);
  // (A) ascent time to the apex of the hip curve. Needs the camera side-on: when the jumper moves toward/away from the
  // camera the image apex shifts (jump box/1.mov, low rear camera, ~60 % farther away by the box: 33 cm vs ~70 cm).
  let asc = null, tUp = null;
  if (ap && ap.src !== 'mid') { tUp = ap.t - tT; if (tUp > 0) asc = G * tUp * tUp / 2 * 100; else tUp = null; }
  const cc = series ? crossCheck(null, tk, ld, j) : null;
  const hip = cc && !cc.reason && cc.hipRise != null && !cc.frontal ? cc.hipRise : null;
  // (B) the same with the whole-body centre of mass instead of the hips. In the air the arms swing and the legs tuck,
  // so the hips peak earlier than the body as a whole; the centre of mass (segment-weighted landmarks, de Leva 1996)
  // is what follows the free-fall parabola. On the two real normal jumps with full landmarks it read 35.3 / 42.9 cm vs
  // flight time 42.4 / 40.0 (hips: 32.6 / 38.8).
  let comAsc = null, tCom = null;
  if (series) {
    const P = frameSlice(series,tk+1,ld).filter(p=>p.lm && !p.partialPose).map(p => ({ t: motionTime(p.idx), y: bodyCom(p.lm) })).filter(p => p.y != null);
    if (P.length >= 4) {
      const f = fitParabola(P);
      if (f && f.a > 0) { const tv = f.t0 - f.b / (2 * f.a); if (tv > tT && tv < motionTime(ld+1)) { tCom = tv - tT; comAsc = G * tCom * tCom / 2 * 100; } }
    }
  }
  const main = comAsc ?? asc;
  if (main == null) return null;
  const tMain = comAsc != null ? tCom : tUp;
  // box height (optional) is only a plausibility check: the feet rise by the box height, the body by h, so the legs
  // must have tucked by about (box − h) — a box jump onto 75 cm doesn't need a 75 cm jump.
  const Bcm = parseFloat($('boxH') && $('boxH').value);
  const tuck = Bcm > 0 ? Bcm - main : null;
  // camera distance change during the jump: leg length in pixels at take-off vs standing on the box afterwards. When the
  // jumper moves toward / away from the camera the image is distorted by perspective and the top of the jump seems to
  // come early (jump box/1.mov: legs 1917 → 1049 px, ×1.8, reads ~38 cm while landing straight-legged on 75 cm; jump
  // box/2.mov ×1.5). Side-on filming keeps this near 1.
  let depth = null;
  const lt = legPx(tk), after = series ? series.filter(p => p.idx >= ld + 0.2 * F && p.idx <= ld + 1.0 * F && p.lm).map(p => legPx(p.idx)).filter(v => v > 0) : [];
  if (lt > 0 && after.length >= 3) depth = Math.max(lt / median(after), median(after) / lt);
  const badAngle = depth != null && depth > BOX_SCALE_LIMIT;
  return { h: main, method: comAsc != null ? 'com' : 'ascent', asc, comAsc, hip, cc, tUp: tMain, tUpHip: tUp, subTake: subT, apex: ap,
           tuck, boxCm: Bcm > 0 ? Bcm : null, err: G * tMain * sampleInterval(tk) * 100, depth, badAngle };
}
// leg length (hip→knee→ankle, both legs averaged) in pixels on one frame
function legPx(idx) {
  const p = lmAt(idx); if (!p) return null;
  const W = video.videoWidth || 1, H = video.videoHeight || 1, L = p.lm;
  const d = (a, b) => Math.hypot((L[a].x - L[b].x) * W, (L[a].y - L[b].y) * H);
  return (d(23, 25) + d(25, 27) + d(24, 26) + d(26, 28)) / 2;
}
// whole-body centre of mass, image y in normalized units (de Leva 1996 segment masses / CoM positions)
const COM_SEG = [[0.0694, [7, 8], [7, 8], 0], [0.4346, [11, 12], [23, 24], 0.4486], [0.0271, [11], [13], 0.5772], [0.0271, [12], [14], 0.5772],
  [0.0162, [13], [15], 0.4574], [0.0162, [14], [16], 0.4574], [0.0061, [15], [17, 19], 0.79], [0.0061, [16], [18, 20], 0.79],
  [0.1416, [23], [25], 0.4095], [0.1416, [24], [26], 0.4095], [0.0433, [25], [27], 0.4459], [0.0433, [26], [28], 0.4459],
  [0.0137, [29], [31], 0.44], [0.0137, [30], [32], 0.44]];
function bodyCom(lm) {
  if (!lm || lm.length < 33) return null;
  const y = ix => ix.reduce((s, i) => s + lm[i].y, 0) / ix.length;
  let s = 0, m = 0;
  for (const [mass, a, b, f] of COM_SEG) { const ya = y(a), yb = y(b); s += mass * (ya + f * (yb - ya)); m += mass; }
  return s / m;
}
function computeBox() {
  const j = sel >= 0 ? jumps[sel] : null, b = boxCalc(j, takeoffIdx, landingIdx);
  if (!b) return false;
  const cc = b.cc || crossCheck(null);
  $('height').className = '';
  $('height').innerHTML = `${b.h.toFixed(1)}<small>cm</small>`;
  $('detail').innerHTML =
    `起跳帧 ${takeoffIdx} → 最高点 → 落箱帧 ${landingIdx}<br>` +
    `起跳到最高点 ${(b.tUp * 1000).toFixed(0)} ms · ${slowSegment?"分段计时":fps()+" fps"} · h = g·t²/2（${b.method === 'com' ? '按全身重心' : '按髋部'}）<br>` +
    `起跳帧差 1 帧约 ±${b.err.toFixed(1)} cm` +
    (b.tuck != null ? `<br>落到 ${b.boxCm} cm 的箱子上，空中收腿约 ${Math.max(0, b.tuck).toFixed(0)} cm` : '');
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
function renderJumps(an = jumps.map(analyseJump)) {
  const box = $('jumpList');
  if (!box) return;
  $('jumpCount').textContent = '';
  if (!jumps.length) {
    box.innerHTML = '<div class="jl-empty">运行 AI 自动识别后，视频里的每一次起跳都会列在这里，点击即可查看。也可以手动标记后点「新增一跳」。</div>';
    return;
  }
  const stats = summarizeJumps(an.filter(row => row.valid));
  box.dataset.included = stats.jumps_included;
  box.innerHTML = jumps.map((j, i) => {
    const row = an[i], h = row.jump_height_cm ?? row.reference_height_cm;
    const excluded = row.valid && !row.eligible;
    const isBest = row.index === stats.best_jump_index && jumps.length > 1;
    const t = j.takeoff != null ? mediaTimeAt(j.takeoff).toFixed(2) + ' s' : '未标记';
    const manual = j.auto && (j.takeoff !== j.auto.takeoff || j.landing !== j.auto.landing);
    const ap = jumpApex(j);
    return `<div class="jl-item${i === sel ? ' on' : ''}" data-i="${i}" role="button" tabindex="0">
      <span class="jl-no">${i + 1}</span>
      <span class="jl-meta">第 ${i + 1} 跳${isBest ? '<em>最高</em>' : ''}${excluded ? `<em style="background:var(--warn)">${referenceLabel(row) || '未计入'}</em>` : ''}<small>${excluded ? row.exclusion_reason : '起跳于 ' + t + (row.confidence ? ' · 可信度' + row.confidence.level : '')}</small></span>
      <span class="jl-h${excluded ? ' reference' : ''}">${h != null ? h.toFixed(1) + '<small>cm</small>' : '—'}</span>
      <span class="jl-frames">
        <button data-go="takeoff" ${j.takeoff == null ? 'disabled' : ''}>起跳帧<b>${j.takeoff ?? '—'}</b></button>
        <button data-go="apex" ${ap ? '' : 'disabled'}>最高点<b>${ap ? ap.idx : '—'}</b></button>
        <button data-go="landing" ${j.landing == null ? 'disabled' : ''}>${isBoxMode() ? '落箱帧' : '落地帧'}<b>${j.landing ?? '—'}</b></button>
        ${manual ? '<span class="jl-tag">手动修正</span>' : (!j.auto ? '<span class="jl-tag" style="color:var(--dim)">手动标记</span>' : '')}
      </span>
    </div>`;
  }).join('');
  const active = box.querySelector('.jl-item.on');
  if (active && (active.offsetTop < box.scrollTop || active.offsetTop + active.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = active.offsetTop;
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
  $('jumpCount').innerHTML = `计入 <b>${box.dataset.included}</b> / ${jumps.length} 跳` + (more && !atEnd ? ' · 下滑查看更多 ↓' : '');
}
$('jumpList').addEventListener('scroll', updateJumpScrollHint);
window.addEventListener('resize', updateJumpScrollHint);

