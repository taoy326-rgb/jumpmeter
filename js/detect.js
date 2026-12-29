// JumpMeter · 起跳/落地检测：髋部抛物线拟合
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- hip-trajectory parabola fit ----------
// In the air the body's centre of mass is in free fall, so the hip follows y(t) = a·t² + b·t + c exactly (up to
// landmark noise). The free-flight phase is the longest stretch of frames that fits one parabola whose curvature
// matches gravity; where the fit breaks down is push-off (before) and impact (after).
function fitParabola(P) {
  const n = P.length, t0 = P.reduce((s, p) => s + p.t, 0) / n;
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
  for (const p of P) {
    const x = p.t - t0, x2 = x * x;
    s0++; s1 += x; s2 += x2; s3 += x2 * x; s4 += x2 * x2; y0 += p.y; y1 += x * p.y; y2 += x2 * p.y;
  }
  const det3 = (m) => m[0]*(m[4]*m[8]-m[5]*m[7]) - m[1]*(m[3]*m[8]-m[5]*m[6]) + m[2]*(m[3]*m[7]-m[4]*m[6]);
  const M = [s4, s3, s2, s3, s2, s1, s2, s1, s0], D = det3(M);
  if (!D) return null;
  const a = det3([y2, s3, s2, y1, s2, s1, y0, s1, s0]) / D;
  const b = det3([s4, y2, s2, s3, y1, s1, s2, y0, s0]) / D;
  const c = det3([s4, s3, y2, s3, s2, y1, s2, s1, y0]) / D;
  const f = t => a * (t - t0) ** 2 + b * (t - t0) + c;
  const sigma = Math.sqrt(P.reduce((s, p) => s + (p.y - f(p.t)) ** 2, 0) / Math.max(1, n - 3));
  return { a, b, c, t0, f, sigma };
}

// H: [{idx, t, y}] hip samples (y in normalized image units, down = +), seed: [i0, i1] indices into H around the apex.
// Returns { i0, i1, fit } = the free-flight stretch, or null.

function growFlight(H, seed, leg, minI, maxI, allow = () => true) {
  let [i0, i1] = seed;
  let fit = fitParabola(H.slice(i0, i1 + 1));
  if (!fit) return null;
  const tol = () => Math.max(3 * fit.sigma, 0.012 * leg);
  const ok = k => allow(k) && Math.abs(H[k].y - fit.f(H[k].t)) <= tol();
  for (let changed = true; changed;) {
    changed = false;
    if (i0 - 1 >= minI && H[i0].idx - H[i0 - 1].idx <= 2 && ok(i0 - 1)) { i0--; changed = true; }
    if (i1 + 1 <= maxI && H[i1 + 1].idx - H[i1].idx <= 2 && ok(i1 + 1)) { i1++; changed = true; }
    if (changed) fit = fitParabola(H.slice(i0, i1 + 1)) || fit;
  }
  return { i0, i1, fit };
}
// value at percentile q of `vals` within ±half frames of each sample (samples sorted by idx); keep(j, k) filters
// half = frames on each side, or [back, forward] for an asymmetric window (box-jump mode looks only backwards)
function rollingPct(idxs, vals, half, q, keep = null) {
  const [hb, hf] = Array.isArray(half) ? half : [half, half];
  const out = new Array(idxs.length);
  let lo = 0, hi = 0;
  for (let k = 0; k < idxs.length; k++) {
    while (idxs[lo] < idxs[k] - hb) lo++;
    if (hi < k) hi = k;
    while (hi + 1 < idxs.length && idxs[hi + 1] <= idxs[k] + hf) hi++;
    const w = [];
    for (let j = lo; j <= hi; j++) if (vals[j] != null && (!keep || keep(j, k))) w.push(vals[j]);
    w.sort((a, b) => a - b);
    out[k] = w.length ? w[Math.min(w.length - 1, Math.floor(w.length * q))] : null;
  }
  return out;
}
var viewInfo = null;     // { signal: 'hip' | 'foot', hipFrac, frontal } of the last analysis

// Keep one anatomical side throughout a retry. Switching feet can fabricate a contact.
function supportTrack(input, side) {
  const track = [];
  for (const p of input) {
    if (!p.lm || !(p.visHip >= .5 && p.hip > .02 && p.hip < .98)) continue;
    const foot = (side===2 ? [27,28,31,32] : [27+side,29+side,31+side]).map(i => p.lm[i]);
    if (!foot.every(q => q && q.visibility >= .6 && q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1)) continue;
    track.push({...p, foot:Math.max(foot.at(-2).y,foot.at(-1).y), visFoot:Math.min(...foot.map(q=>q.visibility))});
  }
  return track;
}

function coveredFlight(track, a, b, tick, F) {
  const start=tick(a), end=tick(b);
  const window=track.filter(p=>p.idx>=a-2 && p.idx<=b+2);
  const times=window.map(p=>tick(p.idx));
  // A swinging leg alone is insufficient. Require concurrent hip and foot clearance
  // relative to BOTH contacts, allowing the landing to be farther from the camera.
  const mid=window.filter(p=>Math.abs(tick(p.idx)-(start+end)/2)<=(end-start)*.16);
  const edges=[a,b].map(i=>window.filter(p=>Math.abs(p.idx-i)<=1));
  if (mid.length<2 || edges.some(e=>e.length<2)) return false;
  const size=median(window.map(p=>p.foot-p.hip));
  if (!(size>.08)) return false;
  for (const key of ['hip','foot']) {
    const lift=Math.min(...edges.map(e=>median(e.map(p=>p[key]))))-median(mid.map(p=>p[key]));
    if (lift<size*(key==='hip' ? .05 : .08)) return false;
  }
  if (!times.length || times[0]>=start || times.at(-1)<=end) return false;
  return times.every((t,i)=> !i || (t>times[i-1] && t-times[i-1]<=Math.max(1.1,.05*F)));
}

function detectFlight() {
  detectTrack(series);
  if (jumps.length || isBoxMode() || detectFlight.retried || !series) return;
  const strong=series.filter(p=>p.foot!=null && (p.visFoot??1)>=.5).length;
  const tracks=[2,0,1].map(side=>({side,track:supportTrack(series,side)}))
    .filter(t=>t.track.length>=Math.max(10,strong+1)).sort((a,b)=>(b.side===2)-(a.side===2) || b.track.length-a.track.length);
  const note=$('autoNote').textContent, originalView=viewInfo;
  for (const {track,side} of tracks) {
    detectTrack(track,side);
    if (jumps.length) return;
  }
  viewInfo=originalView;
  $('autoNote').textContent=note;
}

function detectTrack(track, side=null) {
  const F = fps(), box = isBoxMode();
  // Foot refinement uses nominal frame units for its calibrated 10/20 ms offsets.
  // On irregular clips convert each sample to elapsed time in those units.
  const irregular = variableTiming();
  const tick = idx => irregular ? motionTime(idx) * F : idx;
  const fromTick = t => irregular ? motionIndex(t/F) : t;
  // feet are required; hips are optional (camera on the floor often cuts the upper body off)
  // feet must be clearly seen and inside the picture (DJI test: walking up to the camera with the feet cut off
  // gave visibility ≈ 0.3 and ankle x < 0, and produced a fake "jump")
  const inFrame = p => !p.lm || (side==null || side===2 ? [27, 28] : [27+side]).every(i => !p.lm[i] || (p.lm[i].x > -0.02 && p.lm[i].x < 1.02 && p.lm[i].y < 1.02));
  // box mode: box jumps are filmed close and low, often in gym lighting; the feet's visibility then sits at 0.3–0.5 through
  // the take-off (jump box/1.mov: 0.15–0.45) and the 0.5 gate threw the whole take-off away. In-frame check still applies.
  const visMin = box ? 0.25 : 0.5;
  const pts = track.filter(p => p.foot != null && (p.visFoot ?? p.vis ?? 1) >= visMin && inFrame(p));
  if (pts.length < 10) { $('autoNote').textContent = '没有稳定识别到双脚，请确认双脚始终在画面里。'; return; }
  const idxs = pts.map(p => p.idx);
  const sm = pts.map((p, k) => ({ idx: p.idx, v: median(pts.slice(Math.max(0, k - 1), k + 2).map(q => q.foot)) }));
  const smv = sm.map(p => p.v);
  const hipOK = p => p.hip != null && (p.visHip ?? p.vis ?? 1) >= 0.5 && p.hip > 0.02 && p.hip < 0.98;
  const hipFrac = pts.filter(hipOK).length / pts.length;
  const signal = hipFrac >= 0.8 ? 'hip' : 'foot';
  // body size in image units: hip-to-foot if hips are visible, otherwise 2 × shin (knee-to-ankle)
  const shin = median(pts.filter(p => p.lm).map(p => Math.abs((p.lm[27].y + p.lm[28].y) / 2 - (p.lm[25].y + p.lm[26].y) / 2)));
  let leg = signal === 'hip' ? median(pts.filter(hipOK).map(p => p.foot - p.hip)) : 2 * shin;
  if (!(leg > 0.02)) leg = 0.3;
  const thr = 0.06 * leg;
  // LOCAL baselines (±1.5 s): the person may drift towards / away from the camera, so the floor line moves in the image
  // box-jump mode: the jumper lands on a box, so everything after take-off sits higher than the floor. Baselines look
  // only backwards (last 1.2 s), so the floor and standing height are always those of the take-off side.
  const half = box ? [Math.round(1.2 * F), 0] : Math.round(0.6 * F);   // ±0.6 s: follows camera drift / walking, still long enough to span one flight
  const groundL = rollingPct(idxs, smv, half, 0.8);
  // unbiased local floor: median of the foot values near the ground line
  const floorL = rollingPct(idxs, pts.map(p => p.foot), half, 0.5, (j, k) => pts[j].foot >= groundL[k] - thr);
  const onFloor = k => smv[k] >= floorL[k] - 0.03 * leg;
  const offFloor = k => smv[k] < floorL[k] - 0.02 * leg;          // gate for growing the free-flight parabola
  // side vs front/back view: ankles are far apart sideways only when the camera looks from the front or back
  const W = video.videoWidth || 1, Hh = video.videoHeight || 1;
  const spread = median(pts.filter(p => p.lm).map(p => Math.abs(p.lm[27].x - p.lm[28].x) * W)) / ((shin || 0.1) * Hh);
  viewInfo = { signal, hipFrac: +hipFrac.toFixed(2), frontal: spread > 0.3 };

  // ---- the signal that follows a free-flight parabola: hips if visible, else the lowest foot point
  const S = pts.map(p => ({ idx: p.idx, t: motionTime(p.idx), y: signal === 'hip' ? (hipOK(p) ? p.hip : null) : p.foot }));
  // seeds
  let isSeed;
  if (signal === 'hip') {
    const standL = rollingPct(idxs, pts.map(p => (hipOK(p) ? p.hip : null)), half, 0.2, (j, k) => smv[j] >= groundL[k] - thr * 0.35);
    const Hs = S.map((p, k) => p.y == null ? null : median(S.slice(Math.max(0, k - 1), k + 2).filter(q => q.y != null).map(q => q.y)));
    isSeed = k => Hs[k] != null && standL[k] != null && Hs[k] < standL[k] - 0.05 * leg && offFloor(k);
  } else {
    isSeed = k => smv[k] < groundL[k] - thr;
  }
  const seeds = []; let st0 = null;
  for (let k = 0; k <= S.length; k++) {
    const up = k < S.length && isSeed(k);
    if (up && st0 == null) st0 = k;
    if (!up && st0 != null) {
      const last = seeds[seeds.length - 1];
      if (last && S[st0].idx - S[last[1]].idx <= Math.max(2, Math.round(0.05 * F))) last[1] = k - 1; else seeds.push([st0, k - 1]);
      st0 = null;
    }
  }
  // front/rear view: moving toward/away from the camera bends the image-space parabola (perspective), so the
  // gravity-derived leg length runs high (DJI rear-view test: 1.37–1.57 m on real jumps) → wider window there
  // box mode: after landing the hips stay high (standing on the box), so a seed runs on long after the flight. Keep it
  // only up to the first apex (the hip's first clear turn downward, > 4 % of leg); the parabola is then grown from there.
  if (box) {
    const Hy = S.map(p => p.y);
    for (const sd of seeds) {
      let best = Infinity, bk = sd[0];
      for (let k = sd[0]; k <= sd[1] && S[k].idx - S[sd[0]].idx <= 1.0 * F; k++) {
        if (Hy[k] == null) continue;
        if (Hy[k] < best) { best = Hy[k]; bk = k; }
        else if (Hy[k] > best + 0.04 * leg) break;     // 0.1 missed jump box/2.mov: the hips only sink ~9 % of leg on landing
      }
      sd[1] = Math.max(Math.min(sd[1], sd[0] + 2), Math.min(sd[1], bk + 1));
    }
  }
  const legRange = viewInfo.frontal ? (signal === 'hip' ? [0.45, 1.85] : [0.35, 2.0]) : (signal === 'hip' ? [0.45, 1.4] : [0.35, 1.6]);
  const found = [], slowLegs = []; let rejected = 0, prevEnd = -1;
  // fit only on samples that have a value (hip may be missing on some frames)
  seeds.forEach((seed, n) => {
    if (seed[1] - seed[0] + 1 < 3 || seed[0] <= prevEnd) return;
    const maxI = n < seeds.length - 1 ? seeds[n + 1][0] - 1 : S.length - 1;
    const valid = k => S[k].y != null;
    const sub = []; for (let k = seed[0]; k <= seed[1]; k++) if (valid(k)) sub.push(k);
    if (sub.length < 3) { rejected++; return; }
    // work on a compacted index space of valid samples
    const map = []; for (let k = prevEnd + 1; k <= maxI; k++) if (valid(k)) map.push(k);
    const Hc = map.map(k => S[k]);
    const s0 = map.indexOf(sub[0]), s1 = map.indexOf(sub[sub.length - 1]);
    const g = growFlight(Hc, [s0, s1], leg, 0, Hc.length - 1, c => offFloor(map[c]));
    if (!g) { rejected++; return; }
    const i0 = map[g.i0], i1 = map[g.i1];
    const scale = g.fit.a > 0 ? G / (2 * g.fit.a) : NaN;            // metres per normalized-y unit
    const legM = leg * scale, dur = S[i1].t - S[i0].t;
    // apex: the feet must really be off the floor there
    let apexK = i0, best = Infinity;
    for (let k = i0; k <= i1; k++) { const y = g.fit.f(S[k].t); if (y < best) { best = y; apexK = k; } }
    const near = []; for (let k = 0; k < pts.length; k++) if (Math.abs(pts[k].idx - S[apexK].idx) <= Math.max(2, Math.round(0.03 * F))) near.push(k);
    const floorApex = median(near.map(k => floorL[k]).filter(v => v != null));
    const apexLift = near.length ? median(near.map(k => floorApex - pts[k].foot)) : 0;
    if (apexLift < 0.06 * leg) { rejected++; return; }
    if (legM >= legRange[1] && legM < 0.9 * 40 * 40 && dur >= 0.12) slowLegs.push(legM);
    if (!(legM > legRange[0] && legM < legRange[1]) || dur < 0.12) { rejected++; return; }
    prevEnd = i1;
    // contact frames from the feet: last frame on the floor before the apex, first one after
    const margin = Math.max(3, Math.round(0.1 * F));
    let kT = null, kL = null;
    for (let k = apexK; k >= 0 && pts[k].idx >= S[i0].idx - margin; k--) if (onFloor(k)) { kT = k; break; }
    // box mode: the feet come to rest on the box, higher than the floor. Box top = where the foot stops moving
    // after the apex (range < 3 % of leg length over 0.1 s), median over the next 0.25 s.
    let boxTop = null, kStop = null;
    if (box) {
      const n = Math.max(3, Math.round(0.1 * F)), footMinAir = Math.min(...smv.slice(i0, i1 + 1));
      for (let k = apexK; k + n < pts.length && pts[k].idx <= S[apexK].idx + 1.0 * F; k++) {
        const w = smv.slice(k, k + n + 1);
        // …and it has just come down fast (an impact), so a slow foot near the top of the flight doesn't count
        const kb = Math.max(apexK, k - n);
        if (smv[k] > footMinAir + 0.05 * leg && smv[k] - smv[kb] > 0.05 * leg && Math.max(...w) - Math.min(...w) < 0.03 * leg) { kStop = k; break; }
      }
      if (kStop != null) {
        boxTop = median(pts.filter(p => p.idx >= pts[kStop].idx && p.idx <= pts[kStop].idx + 0.25 * F).map(p => p.foot));
        if (boxTop >= floorApex - 0.03 * leg) boxTop = null;            // came back down to the floor: a normal landing
      }
      if (boxTop == null) for (let k = apexK; k < pts.length && pts[k].idx <= S[i1].idx + margin; k++) if (onFloor(k)) { kL = k; break; }
    } else
    for (let k = apexK; k < pts.length && pts[k].idx <= S[i1].idx + margin; k++) if (onFloor(k)) { kL = k; break; }
    let footFlightT = null;                                  // sub-frame flight time from the foot, if available
    // null = the feet weren't seen well enough around that contact (e.g. at the bottom edge, close to the camera)
    const gapOK = (x, y) => x != null && x >= 0 && x < S.length && Math.abs(S[x].idx - S[y].idx) <= margin;
    let footTake = kT != null ? pts[kT].idx : gapOK(i0 - 1, i0) ? S[i0 - 1].idx : null;
    let footLand = kL != null ? pts[kL].idx : boxTop != null ? pts[kStop].idx : gapOK(i1 + 1 < S.length ? i1 + 1 : null, i1) ? S[i1 + 1].idx : null;
    // refine with foot speed: in the first/last airborne frames the foot moves at ≥ half its take-off/landing
    // speed, while on the ground it only creeps (heel raise, perspective, landmark jitter). Start mid-ascent /
    // mid-descent, where the foot is surely in the air, and walk outwards while it keeps moving fast.
    // (DJI rear view: the plain floor-level test put take-off up to 6 frames early because the lowest foot
    // point drifts up before toe-off.) Speeds are taken over ~20 ms so high frame rates aren't swamped by jitter.
    const refine = (P, aI, useT, useL, kTi, kLi, landFloor = null) => {
      const w = Math.max(1, Math.round(F / 50));
      // mid-height on each side, measured against that side's own floor (the jumper may drift toward/away from
      // the camera, so the floor line before take-off and after landing can sit at different image heights)
      const span = Math.max(3, Math.round(0.2 * F)), footMin = Math.min(...P.slice(i0Pt(), i1Pt() + 1).map(p => p.foot));
      function i0Pt() { let k = aI; while (k > 0 && P[k].idx > S[i0].idx) k--; return k; }
      function i1Pt() { let k = aI; while (k < P.length - 1 && P[k].idx < S[i1].idx) k++; return k; }
      const sideFloor = (a, b) => median(P.filter(p => p.idx >= a && p.idx <= b).map(p => p.foot));
      const fT = kTi != null ? sideFloor(P[kTi].idx - span, P[kTi].idx) : floorApex;
      const fL = landFloor != null ? landFloor : kLi != null ? sideFloor(P[kLi].idx, P[kLi].idx + span) : floorApex;
      const lo = S[i0].idx - 2 * margin, hi = S[i1].idx + 2 * margin;   // the hip fit can stop a few frames short
      // airborne segment next to each contact: foot between 15 % and 50 % of its lift above that side's floor.
      // Its least-squares slope is the foot speed just after take-off / before landing (≈ 0.85 v0), robust to
      // jitter; contact = where the smoothed speed drops below half of it, walking out from the segment.
      const segment = (from, dir, floor) => {
        const lift = floor - footMin, top = floor - 0.5 * lift, bot = floor - 0.15 * lift, seg = [];
        for (let k = from; k >= 0 && k < P.length && P[k].idx >= lo && P[k].idx <= hi; k += dir) {
          if (P[k].foot > bot) break;
          if (P[k].foot >= top) seg.push(k);
        }
        if (seg.length < 2) return null;
        const xs = seg.map(k => tick(P[k].idx)), ys = seg.map(k => P[k].foot), mx = xs.reduce((a, b) => a + b) / xs.length,
              my = ys.reduce((a, b) => a + b) / ys.length;
        const sl = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
        return { edge: seg[seg.length - 1], speed: Math.abs(sl) };
      };
      const sT = useT ? segment(aI, -1, fT ?? floorApex) : null, sL = useL ? segment(aI, +1, fL ?? floorApex) : null;
      // smoothed speed (central differences over ±w, averaged over 3 neighbours) and the sub-frame time where it
      // crosses half the in-flight speed, so one jittery landmark can't move the contact by a frame. Real feet
      // ramp up at toe-off and ramp down on a toe-first landing, so the half-speed crossing sits ~20 ms inside the
      // flight; the +0.01 s (take-off) / −0.02 s (landing seed) shifts were calibrated on the DJI test video (manual marks) and leave the ideal-step
      // simulations unchanged. Jitter test (σ = 0.002 added to the DJI landmarks): height spread 2–3.5 → 0.7–2 cm.
      const thT = sT ? 0.5 * sT.speed : 0, thL = sL ? 0.5 * sL.speed : 0, rampT = 0.01 * F, rampF = 0.02 * F;
      const vel = k => {
        let sum = 0, c = 0;
        for (let j = k - w; j <= k + w; j += w) {
          if (j - w < 0 || j + w >= P.length) continue;
          const dt = tick(P[j + w].idx) - tick(P[j - w].idx); if (!(dt > 0) || dt > 4 * w) continue;
          sum += (P[j + w].foot - P[j - w].foot) / dt; c++;
        }
        return c ? sum / c : NaN;                                   // + = moving down, per frame
      };
      let vTake = null, vLand = null, tTake = null, tLand = null;
      if (sT && thT > 0) {
        let k = sT.edge; while (k > 0 && P[k].idx > lo && -vel(k) >= thT) k--;
        const a = -vel(k), b = -vel(k + 1);
        if (P[k].idx > lo && a < thT && b > a) { tTake = fromTick(tick(P[k].idx) + (thT - a) / (b - a) * (tick(P[k+1].idx) - tick(P[k].idx)) + rampT); vTake = Math.floor(tTake); }
      }
      if (sL && thL > 0) {
        let q = sL.edge; while (q < P.length - 1 && P[q].idx < hi && vel(q) >= thL) q++;
        const a = vel(q - 1), b = vel(q);
        if (P[q].idx < hi && b < thL && a > b) vLand = Math.ceil(fromTick(tick(P[q-1].idx) + (a - thL) / (a - b) * (tick(P[q].idx) - tick(P[q-1].idx)) - rampF));
      }
      // landing is an impact: the foot's downward speed collapses within one frame. Snap to the frame with the
      // sharpest deceleration (most negative 2nd difference) next to the speed estimate. On rear views the foot
      // keeps sliding down in the image after contact (it comes toward the camera), which made the plain speed
      // threshold call contact late (DJI jump 3: 1522 instead of 1520).
      if (vLand != null) {
        const d2at = k => {
          if (k-w < 0 || k+w >= P.length) return null;
          const l = P[k-w], mid = P[k], r = P[k+w];
          if (!irregular) return r.foot - 2*mid.foot + l.foot;
          const a = tick(mid.idx)-tick(l.idx), b = tick(r.idx)-tick(mid.idx);
          return 2*((r.foot-mid.foot)/b - (mid.foot-l.foot)/a)/(a+b);
        };
        const iL = P.findIndex(p => p.idx >= vLand);
        let best = Infinity, bk = null, bi = -1;
        for (let k = iL - 2 * w; iL >= 0 && k <= iL + w; k++) {
          if (k - w < 0 || k + w >= P.length || P[k + w].idx - P[k - w].idx > 4 * w) continue;
          const d2 = d2at(k);
          if (d2 < best) { best = d2; bk = P[k].idx; bi = k; }
        }
        if (bk != null && best < 0) {
          vLand = bk;
          // sub-frame: vertex of the deceleration peak; contact lies between frame L−1 and L (centre L − 0.5)
          const dm = d2at(bi - 1), dp = d2at(bi + 1), den = dm != null && dp != null ? dm - 2 * best + dp : 0;
          const off = den > 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (dm - dp) / den)) : 0;
          tLand = bk - 0.5 + off;
          if (irregular && dm != null && dp != null) {
            const a = tick(bk)-tick(P[bi-1].idx), b = tick(P[bi+1].idx)-tick(bk);
            const left = (dm-best)/a, right = (dp-best)/b;
            const offset = left+right > 0 ? (b*left-a*right)/(2*(left+right)) : 0;
            tLand = Math.max(bk-1,Math.min(bk,fromTick(tick(bk-0.5)+offset)));
          }
        }
      }
      return { vTake, vLand, tTake, tLand };
    };
    let { vTake, vLand, tTake, tLand } = refine(pts, apexK, kT != null, kL != null || boxTop != null, kT, kL, boxTop);
    // a contact whose feet failed the visibility gate (e.g. right at the bottom edge, close to the camera):
    // retry that side on every tracked foot point, against the floor level seen at the apex
    let looseSide = false;
    if (kT == null || (kL == null && boxTop == null)) {
      const PL = series.filter(p => p.foot != null && p.foot < 1 && (p.visFoot ?? p.vis ?? 1) >= 0.1);
      const aL = PL.findIndex(p => p.idx >= pts[apexK].idx);
      if (aL > 0) {
        const r2 = refine(PL, aL, kT == null, kL == null && boxTop == null, null, null);
        if (kT == null && r2.vTake != null) { vTake = r2.vTake; tTake = r2.tTake; looseSide = true; }
        if (kL == null && boxTop == null && r2.vLand != null) { vLand = r2.vLand; tLand = r2.tLand; looseSide = true; }
      }
    }
    // box mode below 40 fps: take-off from where the foot leaves the floor line. The speed-threshold refinement above
    // averages over ±2 frames, which at 25 fps (0.2 s) reaches back into the push-off and put take-off a frame early
    // (jump box/1.mov: 43 vs 44 by eye, ≈ 10 cm). Last frame on the floor = kT; sub-frame toe-off = where the line
    // through the first two airborne frames meets that side's floor, kept inside [kT, kT + 1]. At ≥ 50 fps both agree
    // (jump box/2.mov: 58.10 vs 58.07) and the speed method is kept: it copes better with the heel lifting before
    // toe-off, which this floor-line test reads as an early take-off (first test video, jump 1: 545 vs 546).
    if (box && F < 40 && kT != null && kT + 2 < pts.length && pts[kT + 1].idx - pts[kT].idx === 1 && pts[kT + 2].idx - pts[kT + 1].idx === 1) {
      const fT = median(pts.filter((p, k) => k <= kT && p.idx >= pts[kT].idx - 0.2 * F && onFloor(k)).map(p => p.foot));
      const a1 = pts[kT + 1], a2 = pts[kT + 2], dv = a1.foot - a2.foot;
      if (fT != null && dv > 0) {
        tTake = Math.max(pts[kT].idx, Math.min(a1.idx, fromTick(tick(a1.idx) - (fT - a1.foot) / dv * (tick(a2.idx)-tick(a1.idx)))));
        vTake = pts[kT].idx;
      }
    }
    // box mode: contact with the box = first frame after the foot's highest point that has come at least halfway back
    // down to the box top (the feet often clear the box by only a few cm)
    if (box && boxTop != null) {
      let kp = apexK; for (let k = apexK; k <= kStop; k++) if (pts[k].foot < pts[kp].foot) kp = k;
      const thrL = boxTop - 0.5 * (boxTop - pts[kp].foot);
      for (let k = kp; k <= kStop + 2 && k < pts.length; k++) if (pts[k].foot >= thrL) { vLand = pts[k].idx; break; }
      tLand = null;
    }
    {
      if (vTake != null && (vLand ?? footLand ?? Infinity) > vTake + 2) footTake = vTake;
      if (vLand != null && vLand > (vTake ?? footTake ?? -Infinity) + 2) footLand = vLand;
      if (vTake != null && vLand != null && tTake != null && tLand != null && tLand > tTake) footFlightT = timeSpan(tTake,tLand);
    }
    // sub-frame contact times from the parabola: hip mode → hip reaches floor − (hip-to-toe length in the air);
    // foot mode → the foot parabola itself reaches the floor
    let yC = null;
    if (box) { /* tucked legs and a raised landing: the hip-to-toe contact geometry doesn't apply */ }
    else if (signal === 'hip') {
      const air = pts.filter((p, k) => p.idx >= S[i0].idx && p.idx <= S[i1].idx && hipOK(p) && smv[k] < floorL[k] - thr);
      const flightLeg = air.length >= 3 ? median(air.map(p => p.foot - p.hip)) : null;
      if (flightLeg > 0) yC = floorApex - flightLeg;
    } else yC = floorApex;
    let takeoff = footTake, landing = footLand, flightT = null, timing = 'frames', contactStart = null;
    if (yC != null) {
      const { a: A, b: B, c: C, t0: T0c } = g.fit, disc = B * B - 4 * A * (C - yC);
      if (disc > 0) {
        const r = Math.sqrt(disc), tA = T0c + (-B - r) / (2 * A), tB = T0c + (-B + r) / (2 * A);
        const fT = Math.floor(motionIndex(tA) + 1e-9), fL = Math.ceil(motionIndex(tB) - 1e-9);
        // trust the sub-frame times only if they agree with what the feet show (±max(2 frames, 0.04 s)). Not used
        // on its own: the hip-to-toe length changes between push-off and flight (video 2: 41 frames vs 28 real)
        const tolF = Math.max(2, Math.round(0.04 * F));
        if (footTake != null && footLand != null && Math.abs(fT - footTake) <= tolF && Math.abs(fL - footLand) <= tolF && tB > tA) {
          takeoff = fT; landing = fL; flightT = tB - tA; contactStart=tA; timing = 'parabola';
        }
      }
    }
    if (box) { flightT = null; timing = tTake != null && takeoff === footTake ? 'foot' : 'frames'; }
    else if (flightT == null && footFlightT > 0 && takeoff === footTake && landing === footLand) { flightT = footFlightT; contactStart=motionTime(tTake); timing = 'foot'; }
    if (takeoff == null || landing == null) { rejected++; return; }   // a contact we couldn't time at all
    const toeLift = apexLift;
    const prevJ = found[found.length - 1];
    if (prevJ && takeoff < prevJ.landing) return;
    // a real flight is < 1 s (1 s ≈ 1.2 m) and the feet are tracked through most of it
    const seen = pts.filter(p => p.idx > takeoff && p.idx < landing).length;
    if (timeSpan(takeoff,landing) > 1.0 || seen < 0.6 * (landing - takeoff - 1)) { rejected++; return; }
    const nFit = g.i1 - g.i0 + 1;
    // apex = vertex of the free-flight parabola (sub-frame). With sub-frame contact times the midpoint of the
    // flight is the same moment by symmetry; keep the vertex unless it falls outside the flight.
    let apexT = g.fit.a > 0 ? g.fit.t0 - g.fit.b / (2 * g.fit.a) : null;
    if (!(apexT > motionTime(takeoff+0.5) && apexT < motionTime(landing-0.5))) apexT = null;
    const bx = box ? { tTake: timing === 'foot' ? tTake : null, boxLift: boxTop != null ? floorApex - boxTop : 0, onBox: boxTop != null } : null;
    if (side!=null && (signal!=='hip' || !coveredFlight(pts,takeoff,landing,tick,F))) return;
    const source = ['left','right','toes'][side];
    found.push({ takeoff, landing, contactStart, scale, toeLift, flightT, timing, apexT, auto: { takeoff, landing, source, model:series.recoveryModel }, method: 'parabola', signal, box: bx,
                 fit: { frames: nFit, resid_rel: g.fit.sigma / leg, leg_m: legM, sub_frame: timing === 'parabola' || timing === 'foot', timing, loose_foot: looseSide,
                        contact_gap_frames: [footTake != null ? footTake - takeoff : null, footLand != null ? footLand - landing : null] } });
  });
  // slowed-down export: the body falls k² times too slowly → recover k, fix the frame rate, analyse again
  if (side==null && !series.recoveryModel && !found.length && slowLegs.length && !detectFlight.retried && fpsSource !== 'manual' && !slowSegment) {
    const k = Math.pow(2, Math.round(Math.log2(Math.sqrt(median(slowLegs) / 0.9))));
    if (k >= 2 && k <= 32) {
      const nominal = fps(), real = snapFps(nominal * k);
      if (!mediaClock) installClock({fps:nominal}, video.duration);
      $('fps').value = real; fpsSource = 'physics';
      showFps(`帧率 <b>${real} fps</b> · 轨迹推测可能放慢约 ${k} 倍，文件为 ${nominal} fps。请在手动设置中核对并填写拍摄帧率`);
      detectFlight.retried = true;
      try { detectFlight(); } finally { detectFlight.retried = false; }
      return;
    }
  }
  if (!found.length) {
    $('autoNote').textContent = F < 20 ? `当前按 ${F} fps 计时，未能自动定位。请核对慢动作倍率，或手动标出起落帧查看参考值。`
      : '没找到明显的腾空阶段，请手动标记。' + (box ? '（当前是跳箱模式：起跳要从地面开始，起跳前双脚要在画面里）' : '');
    return;
  }
  jumps = found;
  const rows = jumps.map(analyseJump);
  const stats = summarizeJumps(rows);
  const firstRef = rows.findIndex(row => row.reference_height_cm != null);
  selectJump(stats.best_jump_index == null ? Math.max(0,firstRef) : stats.best_jump_index - 1);
  $('autoNote').innerHTML = (box ? '<b>跳箱模式</b> · ' : '') + `识别到 ${jumps.length} 次起跳。` +
    (stats.jumps_included ? (jumps.length > 1 ? '已打开本次最佳，可在列表切换。' : '已自动标记。') : firstRef >= 0 ? '已显示参考值，本次没有计入成绩的跳次。' : '请检查帧率和起落帧。') +
    (found[0].auto.model==='heavy' ? '（Heavy 模型补检，请复核起落帧）' :
      side===2 ? '（双脚尖补检，请复核起落帧）' : side!=null ? '（单侧足部补检，请复核起落帧）' : '') +
    (rejected ? `（已忽略 ${rejected} 个不像真正腾空的动作）` : '') +
    (signal === 'foot' ? '（画面里髋部不完整，本次用脚部轨迹计算）' : '') +
    (viewInfo.frontal ? '（建议从正侧面拍摄）' : '');
}

compute(); drawTimeline();
