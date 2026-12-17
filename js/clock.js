// Media time indexes the decoder. Motion time measures the athlete. A uniformly
// slowed export changes only the conversion between those two clocks.
'use strict';
let mediaClock = null, slowSegment = null;
// Segment bounds are frame starts [from,to). The source's presentation clock
// always remains unchanged so that seeking and frame review still use the file.
function setSlowSegment(from,to,factor){
  if(!mediaClock||!Number.isInteger(from)||!Number.isInteger(to)||from<0||
     to>totalFrames()||from>=to||!(factor>1&&factor<=32)||!Number.isFinite(factor))return false;
  const start=mediaTimeAt(from),end=mediaTimeAt(to);
  if(!(end>start))return false;
  slowSegment={from,to,factor,start,end};
  return true;
}
function segmentTime(t,inverse=false){
  const {start,end,factor}=slowSegment;
  const length=(end-start)/(inverse?factor:1);
  return t+Math.min(length,Math.max(0,t-start))*((inverse?factor:1/factor)-1);
}
const playbackFps = () => mediaClock?.rate || fps();
const motionFactor = () => mediaClock && (fpsSource === 'manual' || fpsSource === 'physics')
  ? mediaClock.rate / fps() : 1;

function mediaTimeAt(i) {
  const times = mediaClock?.times;
  if (!times) return i / playbackFps();
  const n = times.length - 1;
  const k = Math.max(0, Math.min(n - 1, Math.floor(i)));
  return times[k] + (i - k) * (times[k + 1] - times[k]);
}
function mediaIndexAt(t) {
  const times = mediaClock?.times;
  if (!times) return t * playbackFps();
  let lo = 0, hi = times.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - times[lo]) / (times[lo+1] - times[lo]);
}
const motionTime = i => slowSegment ? segmentTime(mediaTimeAt(i)) : mediaTimeAt(i) * motionFactor();
const motionIndex = t => mediaIndexAt(slowSegment ? segmentTime(t,true) : t / motionFactor());
const timeSpan = (a,b) => motionTime(b) - motionTime(a);
const mediaSpan = (a,b) => mediaTimeAt(b) - mediaTimeAt(a);
const sampleInterval = i => timeSpan(i, i+1);
const variableTiming = () => !!slowSegment || !!mediaClock?.variable && !!mediaClock?.times;
function clockInfo() {
  return { playback_fps: r1(playbackFps(),6), motion_fps: slowSegment ? null : fps(), slow_segment: slowSegment ? {...slowSegment}:null, fps_source: fpsSource || 'unknown',
    time_basis: mediaClock?.times ? 'presentation_timestamps' : 'uniform_fps',
    motion_seconds_per_media_second: slowSegment ? null : r1(motionFactor(),8), variable: !!mediaClock?.variable,
    frame_count: totalFrames(), fallback_reason: mediaClock?.fallback || null };
}

// Expand only well-formed, bounded stts/ctts tables. The final entry is the
// exclusive end, so even the last frame has a seekable midpoint.
function presentationTimes(dv, stts, ctts, timescale, frames, ticks) {
  if (!Number.isSafeInteger(frames) || frames < 2 || frames > 2000000 ||
      !Number.isSafeInteger(ticks) || ticks <= 0 || !(timescale > 0)) return null;
  const times = new Float64Array(frames+1);
  function expand(table, decode) {
    if (table.start+8 > table.end || table.end > dv.byteLength) return false;
    const n = dv.getUint32(table.start+4);
    if (n > frames || table.start + 8 + 8*n > table.end) return false;
    let index = 0, time = 0;
    for (let e=0;e<n;e++) {
      const offset = table.start+8+8*e;
      const count = dv.getUint32(offset);
      // Match mp4Index, including camera files with signed v0 offsets.
      const value = decode ? dv.getUint32(offset+4) : dv.getInt32(offset+4);
      if (!count || index+count > frames || (decode && !value)) return false;
      for (let k=0;k<count;k++,index++) {
        if (decode) { times[index] = time; time += value; }
        else times[index] += value;
      }
    }
    return index === frames && (!decode || time === ticks);
  }
  if (!expand(stts,true) || (ctts && !expand(ctts,false))) return null;
  if (ctts) times.subarray(0,frames).sort();
  const first = times[0];
  times[frames] = first + ticks;
  let min = Infinity, max = 0;
  for (let i=0;i<frames;i++) {
    const duration = times[i+1]-times[i];
    if (duration <= 0 || duration*1e6 < timescale) return null;
    min = Math.min(min,duration); max = Math.max(max,duration);
    times[i] = (times[i]-first)/timescale;
  }
  times[frames] = ticks/timescale;
  return {times, variable: max-min > 1 && max-min > 0.001 * ticks/frames};
}
function installClock(r, duration) {
  slowSegment=null;
  if (!r || !Number.isFinite(r.fps) || r.fps <= 0) { mediaClock = null; return; }
  const mismatch = r.times && duration > 0 && Math.abs(r.times.at(-1)-duration) > Math.max(2/r.fps,0.05);
  const fallback = mismatch ? '文件时长与显示时间表不符' : r.fallback;
  const times = fallback ? null : r.times;
  mediaClock = { rate:r.fps, frames:times ? times.length-1 : fallback ? null : r.frames,
    times, variable:!!r.variable, fallback:fallback || null };
}

