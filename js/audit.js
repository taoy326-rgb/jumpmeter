'use strict';
// Bounds conditional on the marked contact frames. These are not confidence intervals.
function contactWindow(tk,ld) {
  if(!Number.isInteger(tk)||!Number.isInteger(ld)||ld<=tk+1) return null;
  const min=Math.max(0,timeSpan(tk+1,ld-1)), max=timeSpan(tk,ld);
  const h=t=>r1(G*t*t*100/8);
  return {min_ms:r1(min*1000,2),max_ms:r1(max*1000,2),midpoint_cm:h((min+max)/2),
          min_cm:h(min),max_cm:h(max)};
}
function measurementNotes(row) {
  const panel=$('auditNotes'),lines=[];
  const window=row?.contact_window;
  if(window){
    if(window.fallback) lines.push('非侧面脚部插值易受透视影响，改用接触区间中点。原插值 '+window.interpolated_cm+' cm，仅供对比。');
    lines.push('固定起落帧，仅改变帧内接触时刻，滞空法范围 '+window.min_cm+'–'+window.max_cm+' cm。未包含姿势、机位或错帧误差。');
  }
  if(lensProfile&&row?.valid)lines.push('已启用实验性广角校正，仅用于重心与平面核查。主成绩不变。');
  const com=row?.com_check;
  if(com)lines.push(com.available
    ? '重心上升估算 '+com.height_cm+' cm · 比滞空法'+(com.minus_flight_cm>=0?'多 ':'少 ')+Math.abs(com.minus_flight_cm)+' cm。采用 '+com.used+'/'+com.air_frames+' 帧，仅供交叉核查。'+(com.check_contacts?'差异较大，请检查起落帧和落地姿态。':'')
    : '未作重心核查，'+com.reason+'。');
  const box=row?.box_jump;
  if(box){
    lines.push(box.camera_distance_change!=null?'起跳与落箱后腿长投影比 '+box.camera_distance_change+'×，受姿势与距离共同影响。':'没有足够的落箱后画面核查透视。');
    const p=box.plane_check;
    if(p)lines.push(p.available?'平面投影上升 '+p.projected_rise_cm+' cm · 拟合加速度 '+p.gravity_m_s2+' m/s²，仅供排查。':'平面核查不可用，'+p.reason+'。');
  }
  panel.hidden=!lines.length;
  $('auditText').textContent=lines.join('\n');
}
// Independent trajectory check only. A 2D projection cannot recover depth.
function robustApex(points,start,end){
  const span=end-start;
  if(points.length<7||!(span>0))return null;
  let keep=points;
  for(let k=0;k<2;k++){
    const f=fitParabola(keep);
    if(!f)return null;
    const dev=keep.map(p=>p.y-f.f(p.t)),center=median(dev);
    const cut=Math.max(.0015,4.5*median(dev.map(d=>Math.abs(d-center))));
    const next=points.filter(p=>Math.abs(p.y-f.f(p.t)-center)<=cut);
    if(next.length<7||next.length<.75*points.length)return null;
    if(next.length===keep.length && next.every((p,i)=>p===keep[i]))break;
    keep=next;
  }
  const f=fitParabola(keep);
  if(!f||!(f.a>0))return null;
  const apex=f.t0-f.b/(2*f.a),rise=f.a*(apex-start)**2;
  if(!(apex>start && apex<end)||rise<.01||f.sigma>rise*.12)return null;
  const times=[start,...keep.map(p=>p.t),end];
  if(times.some((t,i)=>i>0 && t-times[i-1]>.24*span))return null;
  if(keep.filter(p=>p.t<apex).length<2 || keep.filter(p=>p.t>apex).length<2)return null;
  return {apex,points:keep,n:keep.length,resid:f.sigma/rise};
}
function comCheck(j,ft) {
  if(!series?.length)return null;
  const skip=reason=>({available:false,reason});
  const a=j.takeoff,b=j.landing;
  if(viewInfo?.frontal)return skip('非侧面视角');
  const points=[];
  for (const p of frameSlice(series,a+1,b)) {
    if(p.idx<=a||p.idx>=b||p.partialPose||p.lm?.length!==33)continue;
    const good=i=>{const v=p.lm[i];return v && v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1&&(v.visibility??1)>=.35;};
    // Don't change segment weights frame by frame when a body part disappears.
    if(!COM_SEG.every(([,left,right])=>left.every(good)&&right.every(good)))continue;
    const y=bodyCom(lensProfile?p.lm.map(lensPoint):p.lm);
    if(Number.isFinite(y))points.push({t:motionTime(p.idx),y});
  }
  if(points.length<7||points.length<.70*(b-a-1))return skip('完整人体关键点不足');
  const start=ft.sub&&Number.isFinite(j.contactStart)?j.contactStart:motionTime(a+.5);
  const f=robustApex(points,start,motionTime(b-.5));
  if(!f)return skip('轨迹缺失或拟合不稳定');
  const h=G*50*(f.apex-start)**2,ref=G*12.5*ft.t**2;
  return {available:true,reference_only:true,height_cm:r1(h),apex_frame:Math.round(motionIndex(f.apex)),
    time_to_apex_ms:r1(1000*(f.apex-start)),used:f.n,air_frames:b-a-1,residual_fraction:r1(f.resid,4),
    minus_flight_cm:r1(h-ref),check_contacts:Math.abs(h-ref)>Math.max(3,.15*ref)};
}
