// JumpMeter · 单跳分析、导出 JSON / CSV / AI
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- export results (for records and for AI evaluation) ----------
const r1 = (x, d = 1) => (x == null || !isFinite(x)) ? null : +x.toFixed(d);
function jointAngle(lm, a, b, c) {                 // angle at b, in degrees, using real pixel proportions
  const W = video.videoWidth || 1, H = video.videoHeight || 1;
  const v1 = [(lm[a].x - lm[b].x) * W, (lm[a].y - lm[b].y) * H], v2 = [(lm[c].x - lm[b].x) * W, (lm[c].y - lm[b].y) * H];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}
function postureAt(idx) {
  const p = lmAt(idx);
  if (!p || p.partialPose) return null; // archived tracks can lack true shoulder and hip coordinates
  const lm = p.lm;
  const kneeL = jointAngle(lm, 23, 25, 27), kneeR = jointAngle(lm, 24, 26, 28);
  const hipL = jointAngle(lm, 11, 23, 25), hipR = jointAngle(lm, 12, 24, 26);
  const ankleL = jointAngle(lm, 25, 27, 31), ankleR = jointAngle(lm, 26, 28, 32);
  return {
    frame: idx, time_s: r1(motionTime(idx), 3),
    knee_angle_deg: { left: r1(kneeL), right: r1(kneeR), diff: r1(Math.abs(kneeL - kneeR)) },
    hip_angle_deg: { left: r1(hipL), right: r1(hipR) },
    ankle_angle_deg: { left: r1(ankleL), right: r1(ankleR) },
  };
}
// Ground contact is bounded by the frames either side of first and last
// contact. Use motion time throughout (also covers variable-rate footage).
function reactiveMetrics(j,row,protocol){
  const mark=j.touchdown;
  if(!mark||!['DJ','POGO'].includes(protocol.type)||mark.key!==protocolKey(protocol)||
     mark.takeoff!==j.takeoff||mark.landing!==j.landing)return null;
  const a=mark.frame,b=j.takeoff;
  if(!Number.isInteger(a)||a<1||a>b||j.landing>=totalFrames())return null;
  if(jumps.some(other=>other!==j&&other.takeoff!=null&&other.landing!=null&&other.landing>a&&other.takeoff<b))return null;
  const lo=timeSpan(a,b),hi=timeSpan(a-1,b+1),t=(lo+hi)/2;
  if(!Number.isFinite(t)||!(hi>lo&&lo>=0))return null;
  // Product guardrail on temporal resolution, not a validated clinical cutoff.
  const coarse=(hi-lo)/(2*t)>.200001;
  return {first_contact_frame:a,contact_ms:r1(t*1000),min_ms:r1(lo*1000),max_ms:r1(hi*1000),
    coarse,rsi_m_s:row.eligible&&!coarse?r1(row.jump_height_cm/100/t,3):null};
}
function analyseJump(j, i) {
  const F = fps();
  if (j.takeoff == null || j.landing == null || j.landing <= j.takeoff) return { index: i + 1, valid: false };
  const ft = flightTime(j.takeoff, j.landing, j);
  const box = isBoxMode(), bc = box ? boxCalc(j) : null;
  const rawCm = G * ft.t * ft.t / 8 * 100;
  const cc = series ? crossCheck(ft.t, j.takeoff, j.landing, j) : null;
  const ok = cc && !cc.reason;
  const out = {
    index: i + 1, valid: true,
    jump_height_cm: r1(box ? bc?.h : jumpHeight(j)),
    takeoff_frame: j.takeoff, landing_frame: j.landing,
    takeoff_time_s: r1(motionTime(j.takeoff), 3), landing_time_s: r1(motionTime(j.landing), 3),
    ...(ap => ap ? { apex_frame: ap.idx, apex_time_s: r1(ap.t, 3), apex_method: { parabola: 'flight-parabola vertex (sub-frame)', fit: 'parabola refit between edited marks', highest: 'highest tracked frame', mid: 'middle of the flight' }[ap.src] } : {})(jumpApex(j)),
    media_takeoff_s: r1(mediaTimeAt(j.takeoff),6), media_landing_s: r1(mediaTimeAt(j.landing),6),
    com_check: box?null:comCheck(j,ft),
    foot_candidates: contactCues(j),
    contact_window: !box && j.landing>j.takeoff+1 ? {...contactWindow(j.takeoff,j.landing),
      fallback:!!ft.fallback, interpolated_cm:ft.fallback?r1(G*ft.interpolated**2*100/8):null} : null,
    flight_time_ms: r1(ft.t * 1000, 0),
    timing_method: box ? (bc ? 'box jump: ' + (bc.subTake ? 'sub-frame take-off' : 'take-off mark') + ' to ' + (bc.method === 'com' ? 'whole-body CoM apex' : 'hip apex') : 'box jump: unavailable') : ft.sub ? (j.timing === 'foot' ? 'foot-speed interpolation (sub-frame)' : 'hip-parabola fit (sub-frame)') : ft.fallback ? 'contact midpoint (non-side view)' : 'frame marks',
    detection: j.method === 'parabola' ? 'auto (hip parabola)' : (j.auto ? 'auto' : 'manual / foot threshold'),
    edited_by_user: !!(j.auto && (j.auto.takeoff !== j.takeoff || j.auto.landing !== j.landing)),
    methods_cm: box ? {
      com_ascent_time: bc ? r1(bc.comAsc) : null,
      hip_ascent_time: bc ? r1(bc.asc) : null,
      hip_rise: ok ? r1(cc.hipRise) : null,
      result_rule: bc ? { com: 'whole-body centre of mass: toe-off → apex time, h = g·t²/2', ascent: 'hip: toe-off → apex time, h = g·t²/2' }[bc.method] : null,
    } : {
      flight_time_raw: r1(rawCm),
      landing_posture_corrected: ok ? r1(cc.corrected) : null,
      hip_rise: ok ? r1(cc.hipRise) : null,
      toe_apex_height: ok ? r1(cc.toeCm) : null,
    },
    scale_source: ok ? cc.scaleSrc : null,
    pixel_review: box ? null : pixelReview(j),
    timing_inferred: fpsSource==='physics',
    frame_review: box ? null : frameReview(j,ft),
    one_frame_uncertainty_cm: box ? (bc ? r1(bc.err) : null) : r1((G * ft.t / 4) * Math.max(sampleInterval(j.takeoff),sampleInterval(j.landing-1)) * 100),
  };
  if (box) out.box_jump = { plane_check:planeReview(j,bc), bad_angle: !!bc?.badAngle, box_height_cm_entered: parseFloat($('boxH').value) || null, implied_leg_tuck_cm: bc && bc.tuck != null ? r1(bc.tuck) : null, camera_distance_change: bc && bc.depth != null ? r1(bc.depth, 2) : null,
                            ascent_time_ms: bc && bc.tUp ? r1(bc.tUp * 1000, 0) : null, landed_on_box: j.box ? j.box.onBox : null,
                            box_height_cm_est: ok && cc.boxCm != null && !cc.frontal ? r1(cc.boxCm, 0) : null,
                            note: 'flight_time_ms is time to box contact. Only ascent can be scored. A same_time_vertical reference assumes level ground.' };
  if (ok) {
    // hip rise tracks the centre of mass; toe height is inflated whenever the legs tuck in the air → second choice
    const ref = box ? (bc ? bc.h : null) : cc.corrected ?? rawCm, other = box && bc ? bc.asc : cc.hipRise ?? cc.toeCm, diff = other - ref;
    if (ref != null && other != null) out.cross_check = { difference_cm: r1(diff), agrees: Math.abs(diff) <= Math.max(3, 0.15 * ref), reference_only: !!cc.frontal };
    out.landing_hip_lower_than_takeoff_cm = cc.dCm != null ? r1(cc.dCm) : null;
  }
  // movement phases from the hip trajectory (needs pose data and a scale)
  if (series && ok && cc.cmPerUnit && !cc.footOnly) {
    const s = cc.cmPerUnit;
    const before = series.filter(p => p.hip != null && p.idx < j.takeoff && p.idx >= j.takeoff - Math.round(1.5 * F));
    const after = series.filter(p => p.hip != null && p.idx > j.landing && p.idx <= j.landing + Math.round(1.0 * F));
    const early = series.filter(p => p.hip != null && p.idx < j.takeoff - Math.round(1.5 * F));
    const stand = median((early.length >= 5 ? early : series.filter(p => p.hip != null).slice(0, 10)).map(p => p.hip));
    const deep = before.reduce((b, p) => (!b || p.hip > b.hip) ? p : b, null);
    const absorb = box ? null : after.reduce((b, p) => (!b || p.hip > b.hip) ? p : b, null);
    out.phases = {
      countermovement_depth_cm: deep ? r1((deep.hip - stand) * s) : null,
      lowest_point_to_takeoff_s: deep ? r1(timeSpan(deep.idx,j.takeoff), 3) : null,
      landing_absorption_depth_cm: absorb ? r1((absorb.hip - stand) * s) : null,
      landing_to_lowest_point_s: absorb ? r1(timeSpan(j.landing,absorb.idx), 3) : null,
    };
    out.posture = {
      countermovement_lowest: deep ? postureAt(deep.idx) : null,
      takeoff: postureAt(j.takeoff),
      landing_contact: postureAt(j.landing),
      landing_lowest: absorb ? postureAt(absorb.idx) : null,
    };
  }
  if(!box && series && !viewInfo?.frontal){
    const a=postureAt(j.takeoff),b=postureAt(j.landing);
    const diffs=[];
    for(const [side,k] of [['left',0],['right',1]]){
      const clear=i=>[23,25,27].every(n=>(lmAt(i)?.lm[n+k]?.visibility??0)>=.65);
      if(clear(j.takeoff)&&clear(j.landing)&&Number.isFinite(a?.knee_angle_deg[side])&&Number.isFinite(b?.knee_angle_deg[side]))
        diffs.push(a.knee_angle_deg[side]-b.knee_angle_deg[side]);
    }
    if(diffs.length)out.knee_flexion_change_deg=r1(diffs.reduce((s,d)=>s+d,0)/diffs.length);
  }
  // problems = this probably isn't a real, complete jump → excluded from the summary
  // warnings = the jump is real but the numbers look physically odd → check frame rate / camera angle
  const problems = [], warnings = [];
  if (j.auto?.source || j.auto?.model==='heavy') {
    out.recovery = {model:j.auto.model || 'full', foot:j.auto.source || 'both'};
    if (!out.edited_by_user) problems.push((j.auto.source==='toes' ? '双脚尖补检' : j.auto.source ? '单侧足部补检' : 'Heavy 模型补检') + '，仅供参考，请逐帧核对起跳和落地。');
  }
  if(out.pixel_review?.takeoff?.same_pixels||out.pixel_review?.landing?.same_pixels)
    warnings.push('接触前后画面相同，请检查相邻帧和原视频时间轴');
  if (out.cross_check && !out.cross_check.agrees && Math.abs(out.cross_check.difference_cm) > Math.max(10, 0.3 * (out.jump_height_cm || 0))) {
    // the check methods are much weaker than flight timing (perspective, tucked legs, run-up jumps), so a
    // disagreement lowers confidence and warns, but doesn't throw the jump out
    if (box) { /* hips peak earlier than the centre of mass; the hip numbers are reference only */ }
    else if (out.cross_check.reference_only) warnings.push('正面/背面拍摄时透视会让髋部升高法和脚尖法失真，它们和滞空法不一致只作参考');
    else warnings.push('其他测量方法和滞空时间法相差较大，结果仅供参考，建议逐帧核对起跳和落地帧');
  }
  if (viewInfo && viewInfo.signal === 'foot') warnings.push('画面里髋部不完整，只能用脚部轨迹计算，动作分析和部分校验不可用');
  const angleFree = !!(box && bc && bc.depth!=null && !bc.badAngle);
  if (box && bc && !bc.badAngle && bc.tuck != null && (bc.tuck < -10 || bc.tuck > 60)) warnings.push(`按这个结果，落到 ${bc.boxCm} cm 的箱子上需要收腿 ${bc.tuck.toFixed(0)} cm，不太合理：请逐帧核对起跳帧、帧率和箱子高度`);
  if (viewInfo && viewInfo.frontal && !angleFree) warnings.push('看起来是正面或背面拍摄：人前后移动会影响高度，侧面拍摄最准');
  if (!box && ok && !cc.frontal && cc.dCm != null && Math.abs(cc.dCm) > 25) problems.push('落地时髋部比起跳时低太多，可能不是一次完整的起跳和落地');
  const lh = out.posture?.landing_contact?.hip_angle_deg;
  if (!box && !viewInfo?.frontal && lh && Math.min(lh.left, lh.right) < 60) problems.push('落地瞬间身体严重前屈（髋角过小）');
  if (!(viewInfo && viewInfo.frontal) && out.phases?.landing_absorption_depth_cm != null && out.phases.landing_absorption_depth_cm < -2) problems.push('落地后髋部反而高于站立高度');
  const ptk = out.phases?.lowest_point_to_takeoff_s;
  if (box && bc && F < 50 && bc.err >= 2) warnings.push(`帧率只有 ${F} fps：跳箱模式下起跳差 1 帧，高度大约差 ${bc.err.toFixed(0)} cm。请用 60 fps 以上拍（最好 120 / 240 fps 慢动作）`);
  const test=currentProtocol();
  if(test.type==='DJ'){
    out.rebound_confirmed=j.reboundPair===j.takeoff+'/'+j.landing;
    if(!out.rebound_confirmed)problems.push('请确认本跳为触地后的反弹，排除从台上下落的过程');
  }
  if (!['DJ','POGO'].includes(test.type) && ptk != null && ptk < 0.15) warnings.push('从下蹲最低点到起跳不到 0.15 秒，快得不正常，可能帧率不对或起跳帧有误');
  if ((out.jump_height_cm || 0) > 120) problems.push('估算超过 120 cm，请检查帧率和起落帧是否正确');
  else if ((out.jump_height_cm || 0) > 80) warnings.push('跳跃高度超过 80 cm，远超常人水平，请核对帧率和起跳/落地帧');
  const ck = out.posture?.countermovement_lowest?.knee_angle_deg, depth = out.phases?.countermovement_depth_cm;
  if (ck && depth != null && (ck.left + ck.right) / 2 > 160 && depth > 20)
    warnings.push('下蹲时髋部降了很多但膝盖几乎没弯，可能是正面拍摄或帧率不对');
  if(!box)out.method_review=compareHeights(out);
  out.suspect = problems.length > 0;
  out.problems = problems; out.warnings = warnings;
  out.confidence = jumpConfidence(j, out, angleFree ? bc : null);
  const scored=scoreJump(out);
  scored.equal_height_takeoff_speed_m_s=!box&&scored.eligible?r1(G*ft.t/2,3):null;
  scored.reactive=reactiveMetrics(j,scored,test);
  return scored;
}

// One decision for UI, current exports and old history. A valid pair of marks
// can identify a jump even when its height is not fit for comparison.
function scoreJump(row) {
  const raw = row.raw_estimate_cm ?? row.jump_height_cm;
  const box = row.box_jump;
  const badAngle = box && (box.bad_angle ?? (box.camera_distance_change > BOX_SCALE_LIMIT));
  let status = 'accepted', reason = '';
  if (badAngle) {
    status = 'retake';
    reason = '机位不合适，透视变化过大';
  } else if (!Number.isFinite(raw) || raw <= 0 || row.valid === false) {
    status = 'unavailable';
    reason = '没有可用的高度数据';
  } else if (row.suspect || row.problems?.length) {
    status = 'review';
    reason = row.problems?.[0] || '起落帧需要复核';
  } else if (row.timing_inferred) {
    status='review';
    reason='慢放倍率仅由轨迹推测，请确认拍摄帧率';
  } else if (row.frame_review?.coarse) {
    status = 'review';
    reason = '接触附近采样间隔超过 50 ms，请核对慢动作倍率或使用高帧率原片';
  } else if (row.confidence?.level === '低') {
    status = 'review';
    reason = '可信度低，请核对起落帧和拍摄帧率';
  }
  const eligible = status === 'accepted';
  // A reference is display-only. Never read it back into raw or an accepted score.
  // Raised landing with no measured apex: the clock can only give an equivalent
  // flat-ground flight, not the actual rise. Keep this distinct even on restore.
  let reference = null, kind = null;
  if (!eligible && row.valid !== false) {
    if (Number.isFinite(raw) && raw > 0) {
      reference = raw;
      kind = box ? 'box_ascent' : 'vertical';
    } else if (box && raw == null && row.landing_frame > row.takeoff_frame + 1 &&
               Number.isFinite(row.flight_time_ms) && row.flight_time_ms > 0) {
      const equivalent = r1(G * (row.flight_time_ms / 1000) ** 2 * 100 / 8);
      if (equivalent > 0) {
        reference = equivalent;
        kind = 'same_time_vertical';
        reason = '未识别到跳箱最高点，只能按相同腾空时间换算原地纵跳高度';
      }
    }
  }
  const result = { ...row, status, eligible, exclusion_reason: reason || null,
    reference_height_cm: reference, reference_kind: kind,
    raw_estimate_cm: Number.isFinite(raw) ? raw : null, jump_height_cm: eligible ? raw : null };
  if (badAngle) {
    // Older reports contain an unverified lower-bound claim in their warnings.
    result.warnings = [...(row.warnings || []).filter(s => !s.startsWith('拍摄角度：')),
      '拍摄角度：画面中的腿长变化过大，无法可靠估计高度。请固定相机从正侧面重拍。'];
    result.confidence = { ...row.confidence, level: '低', score: Math.min(1, row.confidence?.score ?? 1) };
    result.box_jump = { ...box, bad_angle: true, implied_leg_tuck_cm: null };
  }
  return result;
}

function referenceLabel(row) {
  if (row.reference_height_cm == null) return '';
  return row.reference_kind === 'same_time_vertical' ? '等时纵跳换算' : '仅供参考';
}

function summarizeJumps(rows) {
  const accepted = rows.filter(j => j.eligible);
  // Statistics use the midpoint of the two central values for an even count.
  // Keep the signal-processing median in the detector unchanged.
  const heights = accepted.map(j => j.jump_height_cm).sort((a, b) => a - b);
  const mid = Math.floor(heights.length / 2);
  const best = accepted.reduce((b, j) => (!b || j.jump_height_cm > b.jump_height_cm) ? j : b, null);
  return {
    ...(typeof setMetrics==='function'?{within_set:setMetrics(rows)}:{}),
    jumps_detected: rows.length,
    jumps_included: heights.length,
    jumps_excluded: rows.length - heights.length,
    suspect_jumps_excluded: rows.filter(j => j.suspect).length,
    best_jump_index: best?.index ?? null,
    best_jump_cm: best?.jump_height_cm ?? null,
    mean_jump_cm: heights.length ? r1(heights.reduce((sum, h) => sum + h, 0) / heights.length) : null,
    median_jump_cm: heights.length ? r1((heights[mid] + heights[Math.floor((heights.length - 1) / 2)]) / 2) : null,
    note: 'Only eligible jumps count. Never rank reference_height_cm or raw_estimate_cm. same_time_vertical is a flat-ground equivalent, not the height of a box jump.'
  };
}
// how much to trust one jump: 高 / 中 / 低, with the reasons that lowered it
function jumpConfidence(j, out, boxh = null) {
  let score = 3; const why = [];
  const down = (n, r) => { score -= n; why.push(r); };
  const fit = j.fit, F = fps();
  if (mediaClock?.fallback) down(2, '逐帧时间不可用，帧率仅供参考');
  if (currentFile && !fpsSource) down(2, '尚未确认拍摄帧率');
  if (out.suspect) { score = 0; why.push('有可疑问题'); }
  if (fit && !out.edited_by_user) {
    if (fit.frames < Math.max(5, 0.2 * F * (out.flight_time_ms / 1000))) down(1, '空中可用的帧太少');
    if (fit.resid_rel > 0.035) down(2, '轨迹抖动很大，抛物线拟合差');
    else if (fit.resid_rel > 0.02) down(1, '轨迹有抖动');
    const fr = viewInfo && viewInfo.frontal;
    const lr = j.signal === 'foot' ? [0.55, fr ? 1.8 : 1.35] : [0.65, fr ? 1.65 : 1.2];
    if (!boxh && (fit.leg_m < lr[0] || fit.leg_m > lr[1])) down(1, '按重力换算出的腿长不太合理（帧率或视角可能有问题）');
    if (fit.loose_foot) down(1, '起跳或落地瞬间脚部识别不清（太靠近画面边缘）');
    // DESIGN (Dec 2026): CMJ foot timing is interpolated, but does not earn the hip-fit confidence point.
    if (!out.box_jump && fit.timing === 'foot') down(1, out.contact_window?.fallback?'非侧面脚速插值未采用，改用接触区间中点':'按脚部速度插值，未用髋部拟合确定接触时间');
    else if (!fit.sub_frame) down(1, '起跳/落地只能精确到整帧');
  } else if (!j.auto) down(1, '手动标记，没有轨迹拟合可参考');
  if (j.signal === 'foot' || (viewInfo && viewInfo.signal === 'foot')) down(1, '只看到脚部');
  if (viewInfo && viewInfo.frontal && !boxh) down(1, '非侧面拍摄');
  if (out.cross_check && !out.cross_check.agrees && !out.cross_check.reference_only && !boxh) down(1, '两种方法结果不一致');
  if (F < 50 && !(boxh && boxh.err < 2)) down(1, `帧率只有 ${F} fps，单帧误差较大`);
  if (out.box_jump?.bad_angle) { score = Math.min(score, 1); why.push('画面中的腿长变化大，存在透视误差'); }
  const level = score >= 3 ? '高' : score >= 2 ? '中' : '低';
  return { level, score: Math.max(0, score), reasons: why, fit: fit || null };
}
function buildReport(includeTrajectory = true) {
  const F = fps(), stature = parseFloat($('stature').value);
  const list = jumps.length ? jumps : (takeoffIdx != null && landingIdx != null ? [{ takeoff: takeoffIdx, landing: landingIdx }] : []);
  const res = list.map(analyseJump).filter(x => x.valid);
  const report = {
    app: 'JumpMeter prototype', app_version: APP_VERSION, generated_at: new Date().toISOString(),
    video: { file: currentFile ? currentFile.name : null, width: video.videoWidth || null, height: video.videoHeight || null,
             duration_s: r1(video.duration, 2), fps: F, transcoded_in_browser: !!isTranscoded },
    timing: clockInfo(),
    lens_review:lensProfile,
    reference_plane:isBoxMode()&&plane?{frame:plane.frame,height_cm:plane.cm,corners:plane.corners}:null,
    capture_review: captureReview ? { ...captureReview, advice:captureHints(captureReview,F,isBoxMode(),!!fpsSource,mediaClock?.fallback) } : null,
    subject: { height_cm: stature > 0 ? stature : null },
    protocol: currentProtocol(),
    mode: isBoxMode() ? 'box_jump' : 'vertical_jump',
    method_notes: isBoxMode() ? 'Box jump mode: take-off from the floor, landing on a raised box, so flight time is not used. Jump height h = g·t_up²/2, t_up = time from toe-off to the whole-body CoM apex (hip fallback); checked against the hip rise (take-off frame → highest hip point) times the scale. Pose: MediaPipe Pose Landmarker. Joint angles are 2D, from the camera view.' : 'Jump height h = g·t²/8 from flight time. Takeoff mark = last frame on the ground, landing mark = first frame back on the ground. Pose: MediaPipe Pose Landmarker. Joint angles are 2D, from the camera view.',
    summary: summarizeJumps(res),
    jumps: res,
  };
  if (includeTrajectory && series) {
    // full per-frame trajectory (no downsampling) so the detection can be replayed offline
    const L = (p, i, a) => p.lm && p.lm[i] ? r1(p.lm[i][a], 4) : null;
    report.trajectory = {
      note: 'y values in normalized image units (0 = top, 1 = bottom of frame); smaller = higher. x likewise (0 = left). time_s is motion time, media_time_s is the playback timestamp. One row per analysed frame.',
      fps: F, frame_step: 1,
      columns: ['frame', 'time_s', 'hip_y', 'lowest_foot_y', 'vis_hip', 'vis_foot',
                'knee_l_y', 'knee_r_y', 'ankle_l_y', 'ankle_r_y', 'ankle_l_x', 'ankle_r_x', 'toe_l_y', 'toe_r_y', 'heel_l_y', 'heel_r_y', 'media_time_s'],
      frames: series.map(p => [p.idx, r1(motionTime(p.idx), 6), r1(p.hip, 4), r1(p.foot, 4), r1(p.visHip, 3), r1(p.visFoot, 3),
        L(p, 25, 'y'), L(p, 26, 'y'), L(p, 27, 'y'), L(p, 28, 'y'), L(p, 27, 'x'), L(p, 28, 'x'), L(p, 31, 'y'), L(p, 32, 'y'), L(p, 29, 'y'), L(p, 30, 'y'), r1(mediaTimeAt(p.idx),6)]),
    };
  }
  report.view = viewInfo;
  if (includeTrajectory && scanDebug) report.scan = scanDebug;
  return report;
}
function aiPrompt() {
  const rep = buildReport(false);
  const box = isBoxMode();
  return `请你作为专业的体能教练和运动生物力学专家，评价下面这份${protocolLabel(rep.protocol)}视频测试结果。专项由用户选择，请仅与同一动作、起跳脚、摆臂要求及测量定义的成绩对比。

受试者信息（请补充）：性别：___　年龄：___　体重：___ kg　运动项目 / 训练水平：___

只对 eligible 为 true 的跳次评价成绩。未计入的跳次请列出 reference_height_cm 并注明“仅供参考，不计入成绩”和原因。same_time_vertical 只代表相同腾空时间的原地纵跳换算值，不能当成跳箱高度。参考值和 raw_estimate_cm 均不得用于排名或作为下限。没有有效成绩时请给出复核或重拍方法，跳过评级及训练建议。
请从以下几个方面评价：
1. 弹跳水平：结合受试者信息，对照同人群的常模给出等级。
2. 动作技术：下蹲深度和节奏、起跳时髋膝踝伸展、${box ? '空中收腿和落箱姿势' : '落地缓冲'}、左右对称性。
3. 数据可信度：几种测量方法是否一致，有没有可能是拍摄或识别造成的误差。
4. 训练建议：给出 3–5 条具体、可执行的改进建议。

数据说明：${box ? '跳箱模式下落在箱子上，滞空时间被缩短，所以跳跃高度按起跳到最高点的上升时间计算（h = g·t²/2，相当于原地纵跳的重心升高），并用髋部升高法交叉验证；' : '跳跃高度按滞空时间计算（h = g·t²/8），并用髋部升高法、脚尖腾空高度法交叉验证；'}关节角度来自单机位二维姿态识别，仅供参考。

测试数据（JSON）：
\`\`\`json
${JSON.stringify(rep, null, 2)}
\`\`\``;
}
function downloadText(name, text, type) {
  const blob = new Blob([text], { type });
  let url = null;
  try { url = URL.createObjectURL(blob); } catch {}
  const a = document.createElement('a');
  a.download = name;
  if (url && url.startsWith('blob:')) { a.href = url; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); return; }
  // sandboxed previews break blob: links; fall back to a data: URL
  const r = new FileReader();
  r.onload = () => { a.href = r.result; document.body.appendChild(a); a.click(); a.remove(); };
  r.readAsDataURL(blob);
}
function exportBase() {
  const n = currentFile ? currentFile.name.replace(/\.[^.]+$/, '') : 'jump';
  return `${n}_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
}
function exportStatus(msg, ok = true) {
  const el = $('exportNote'); if (!el) return;
  el.textContent = msg; el.style.color = ok ? '' : 'var(--warn)';
}
function hasResults() {
  if (jumps.some(j => j.takeoff != null && j.landing != null) || (takeoffIdx != null && landingIdx != null)) return true;
  exportStatus('还没有结果：先运行自动识别，或手动标记起跳和落地。', false); return false;
}

