'use strict';
function captureSamples(frames, source, width, height) {
  const median=values=>values.length?[...values].sort((a,b)=>a-b)[values.length>>1]:null;
  const r1=(v,d)=>v==null?null:+v.toFixed(d);
  const good = frames.filter(p => p.lm?.length >= 33);
  const result = {source, samples:frames.length, tracked:good.length, view:'unknown',
    subject_fraction:null, feet_fraction:null, head_fraction:null};
  if (good.length < 3) return result;
  const inside = p => p && (p.visibility ?? 1) >= .45 && p.x > .01 && p.x < .99 && p.y > .01 && p.y < .99;
  const ankleOK = (l,k) => inside(l[k]) && (inside(l[k+2]) || inside(l[k+4]));
  const sizes = [], ratios = [];
  let feet = 0, heads = 0;
  for (const {lm:l} of good) {
    if (ankleOK(l,27) && ankleOK(l,28)) feet++;
    if (inside(l[0]) || (inside(l[7]) && inside(l[8]))) heads++;
    const pts = l.filter(inside);
    if (pts.length >= 12) sizes.push(Math.max(...pts.map(p=>p.y))-Math.min(...pts.map(p=>p.y)));
    if (![11,12,23,24].every(k=>inside(l[k]))) continue;
    const torso = Math.abs(l[23].y+l[24].y-l[11].y-l[12].y)/2;
    if (torso>.04) ratios.push(Math.abs(l[11].x-l[12].x)*width/(torso*height));
  }
  const ratio = ratios.length>=3 ? median(ratios) : null;
  result.view = ratio == null ? 'unknown' : ratio > .55 ? 'front_or_back' : ratio < .32 ? 'side' : 'oblique';
  result.subject_fraction = r1(median(sizes),3);
  result.feet_fraction = r1(feet/good.length,3);
  result.head_fraction = r1(heads/good.length,3);
  return result;
}
function captureHints(review, rate, box, known, fallback) {
  const tips = [];
  if (!known) tips.push('请先确认拍摄帧率。');
  else if (rate < 20) tips.push('帧率过低，难以定位接触瞬间。建议以 60 fps 或更高帧率重拍。');
  else if (rate < (box ? 60 : 50)) tips.push('低帧率会放大单帧偏差，建议以 60 fps 或更高帧率拍摄。');
  if (fallback) tips.push('视频时间表不完整，请优先使用未剪辑的原片。');
  if (!review) return tips;
  if (review.tracked < 3 || review.tracked < review.samples*.35) {
    tips.push('多处未识别到人体。请框选跳跃片段，再检查画面和光线。');
    return tips;
  }
  if (review.view==='front_or_back' || (box && review.view==='oblique')) tips.push(box
    ? '跳箱建议从运动方向的正侧面拍摄，避免朝镜头靠近或远离。' : '建议从正侧面拍摄，便于核对身体姿态。');
  if (review.feet_fraction < .8) tips.push('双脚跟踪不稳定。请拍到完整鞋底和接触面，保留画面下边缘。');
  if (review.head_fraction < .7) tips.push('头部可能出画或被遮挡，请给最高点留出空间。');
  if (review.subject_fraction != null && review.subject_fraction < .30) tips.push('人物在画面中偏小，建议适当靠近并保持全身入镜。');
  return tips;
}
