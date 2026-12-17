'use strict';
// Bounds conditional on the marked contact frames. These are not confidence intervals.
function contactWindow(tk,ld) {
  if(!Number.isInteger(tk)||!Number.isInteger(ld)||ld<=tk+1) return null;
  const min=Math.max(0,timeSpan(tk+1,ld-1)), max=timeSpan(tk,ld);
  const h=t=>r1(G*t*t*100/8);
  return {min_ms:r1(min*1000,2),max_ms:r1(max*1000,2),midpoint_cm:h((min+max)/2),
          min_cm:h(min),max_cm:h(max)};
}
// Replay actual manual edits: moving either mark disables automatic subframe timing.
function frameReview(j,ft) {
  const a=j.takeoff,b=j.landing,n=totalFrames();
  if (!(ft.t>0) || a<0 || b>=n || b<=a+1) return null;
  const gaps=[sampleInterval(a),sampleInterval(b-1)];
  const local=[];
  for(let k=Math.max(0,a-4);k<Math.min(n-1,b+4);k++){
    if(k!==a&&k!==b-1&&Math.min(Math.abs(k-a),Math.abs(k-b+1))<=4)local.push(sampleInterval(k));
  }
  const typical=local.length>=4?median(local):null;
  const changes = {};
  for (const [key,tk,ld] of [['takeoff_early',a-1,b],['takeoff_late',a+1,b],
                             ['landing_early',a,b-1],['landing_late',a,b+1]]) {
    if (tk<0 || ld>=n || ld<=tk+1) { changes[key]=null; continue; }
    const t=flightTime(tk,ld,j).t;
    changes[key]=t>0 ? r1(G*100*t*t/8) : null;
  }
  return {nearby_median_ms:typical?r1(typical*1000,2):null,
          long_interval:!!typical&&Math.max(...gaps)>1.8*typical,
          takeoff_gap_ms:r1(gaps[0]*1000,2),landing_gap_ms:r1(gaps[1]*1000,2),
          coarse:Math.max(...gaps)>.050000001,subframe:!!ft.sub,edited_height_cm:changes};
}
function frameReviewHTML(row) {
  const v=row.frame_review;
  if (!v) return '';
  const e=v.edited_height_cm;
  const h=x=>x==null?'不可选':x.toFixed(1)+' cm';
  const values=Object.values(e).filter(Number.isFinite);
  if (!values.length) return '';
  const gap=v.long_interval?'<div style="color:var(--warn)">接触附近帧间隔偏长，邻近中位数 '+v.nearby_median_ms+' ms，请核对时间轴</div>':'';
  const caution=row.pixel_review?.takeoff?.same_pixels||row.pixel_review?.landing?.same_pixels;
  return gap+(caution?'<div style="color:var(--warn)">起落附近有相同画面，请复核原片</div>':'')+`<details class="cc"><summary>改动一帧后 · ${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)} cm</summary>
    <div class="cc-body">离地附近每帧 ${v.takeoff_gap_ms} ms，落地附近 ${v.landing_gap_ms} ms<br>
    起跳提前一帧 ${h(e.takeoff_early)}，推迟一帧 ${h(e.takeoff_late)}<br>
    落地提前一帧 ${h(e.landing_early)}，推迟一帧 ${h(e.landing_late)}<br>
    ${pixelNote(row.pixel_review)}<br>
    每次只改一个标记，按修改后的计时方式重算。此范围不代表真实误差。<br>
    计算的是离地后重心上升高度，假设离地与落地时重心等高。</div></details>`;
}
function measurementNotes(row) {
  const panel=$('auditNotes'),lines=[];
  const window=row?.contact_window;
  if(row?.pixel_review)lines.push(pixelNote(row.pixel_review));
  if(window){
    if(window.fallback) lines.push('非侧面脚部插值易受透视影响，改用接触区间中点。原插值 '+window.interpolated_cm+' cm，仅供对比。');
    lines.push('固定起落帧，仅改变帧内接触时刻，滞空法范围 '+window.min_cm+'–'+window.max_cm+' cm。未包含姿势、机位或错帧误差。');
  }
  if(lensProfile&&row?.valid)lines.push('已启用实验性广角校正，仅用于重心与平面核查。主成绩不变。');
  const com=row?.com_check;
  if(com)lines.push(com.available
    ? '重心上升估算 '+com.height_cm+' cm · 比滞空法'+(com.minus_flight_cm>=0?'多 ':'少 ')+Math.abs(com.minus_flight_cm)+' cm。采用 '+com.used+'/'+com.air_frames+' 帧，仅供交叉核查。'+(com.check_contacts?'差异较大，请检查起落帧和落地姿态。':'')
    : '未作重心核查，'+com.reason+'。');
  if(com?.leave_one_out_span_cm!=null)lines.push('轮流去掉一个轨迹点后，重心估算最大与最小值相差 '+com.leave_one_out_span_cm+' cm。');
  if(row?.knee_flexion_change_deg!=null)lines.push('落地比离地'+(row.knee_flexion_change_deg>=0?'多':'少')+'屈膝 '+Math.abs(row.knee_flexion_change_deg)+'°（可见侧平均）。请复核姿势，未据此修正成绩。');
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
  return {apex,f:f.f,points:keep,n:keep.length,resid:f.sigma/rise};
}
function comCheck(j,ft) {
  if(!series?.length)return null;
  const skip=reason=>({available:false,reason});
  const a=j.takeoff,b=j.landing;
  if(viewInfo?.frontal)return skip('非侧面视角');
  const points=[];
  for (const p of frameSlice(series,a+1,b)) {
    if(p.motion?.same)continue;
    if(p.idx<=a||p.idx>=b||p.partialPose||p.lm?.length!==33)continue;
    const good=i=>{const v=p.lm[i];return v && v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1&&(v.visibility??1)>=.35;};
    // Don't change segment weights frame by frame when a body part disappears.
    if(!COM_SEG.every(([,left,right])=>left.every(good)&&right.every(good)))continue;
    const y=bodyCom(lensProfile?p.lm.map(lensPoint):p.lm);
    if(Number.isFinite(y))points.push({t:motionTime(p.idx),y});
  }
  if(points.length<7||points.length<.70*(b-a-1))return skip('完整人体关键点不足');
  const start=ft.sub&&Number.isFinite(j.contactStart)?j.contactStart:motionTime(a+.5);
  const f=robustApex(points,start,start+ft.t);
  if(!f)return skip('轨迹缺失或拟合不稳定');
  const h=G*50*(f.apex-start)**2,ref=G*12.5*ft.t**2;
  // Vary the fitted sample by removing one point at a time. The resulting
  // span is a sensitivity diagnostic, never a calibrated confidence interval.
  const heights=[];
  if(f.n>=9){
    const step=Math.max(1,Math.ceil(f.n/12));
    for(let k=0;k<f.n;k+=step){
      const alt=robustApex(f.points.filter((_,i)=>i!==k),start,start+ft.t);
      if(alt)heights.push(G*50*(alt.apex-start)**2);
    }
  }
  const span=heights.length>=5?r1(Math.max(...heights)-Math.min(...heights)):null;
  return {available:true,reference_only:true,standing:standingRise(j,start,f),leave_one_out_span_cm:span,height_cm:r1(h),apex_frame:Math.round(motionIndex(f.apex)),
    time_to_apex_ms:r1(1000*(f.apex-start)),used:f.n,air_frames:b-a-1,residual_fraction:r1(f.resid,4),
    minus_flight_cm:r1(h-ref),check_contacts:Math.abs(h-ref)>Math.max(3,.15*ref)};
}

// Local contact check. Positive d means motion away from the floor, with
// landing read backwards. Offsets use motion timestamps, including VFR.
function imageContact(anchor,dir){
  const edge=k=>anchor+dir*k;
  const pair=k=>{
    const n=Math.max(edge(k),edge(k+1)), m=frameAt(series,n)?.motion;
    return m?.from===n-1?m:null;
  };
  const m=pair(0);
  if(!m)return null;
  const dt=k=>Math.abs(timeSpan(edge(k),edge(k+1)));
  function estimate(side){
    const p=frameAt(series,anchor);
    if(!solePoint(p,side))return null;
    const key=p.lm[29+side].y>p.lm[31+side].y?side:side+2;
    const shifts=[-1,0,1,2].map(k=>pair(k)?.dy?.[key]);
    if(!shifts.every(Number.isFinite)||Math.abs(shifts[0])>1)return null;
    const [d,u,v]=shifts.slice(1).map(x=>-dir*x);
    if(d<1||u<3||v<2||dt(0)>.034||dt(1)>.034||dt(2)>.034)return null;
    const speed=u/dt(1),ratio=v/dt(2)/speed;
    if(ratio<.6||ratio>1.4)return null;
    const t=motionTime(edge(1))-dir*d/speed;
    if(!(dir*(t-motionTime(anchor))>0 && dir*(motionTime(edge(1))-t)>0))return null;
    return {point:key<2?'heel':'toe',time_s:r1(t,6)};
  }
  const left=estimate(0),right=estimate(1);
  const t=left&&right?(dir===1?Math.max:Math.min)(left.time_s,right.time_s):null;
  return {same_pixels:m.same,dy_px:m.dy,preview_height:m.height,left,right,time_s:t};
}
function pixelReview(j){
  if(!series?.length||j.landing<=j.takeoff+1)return null;
  const a=imageContact(j.takeoff,1),b=imageContact(j.landing,-1);
  const pairs=frameSlice(series,j.takeoff+1,j.landing+1).filter(p=>p.motion?.from===p.idx-1);
  if(!pairs.length)return null;
  const t=a?.time_s!=null&&b?.time_s!=null?b.time_s-a.time_s:null;
  return {reference_only:true,takeoff:a,landing:b,checked_pairs:pairs.length,
    identical_pairs:pairs.filter(p=>p.motion.same).length,
    flight_height_cm:t>0?r1(G*12.5*t*t):null};
}
function pixelNote(p){
  if(!p)return '没有可用的相邻画面，未作像素复核。';
  const repeat=[p.takeoff?.same_pixels?'起跳':'',p.landing?.same_pixels?'落地':''].filter(Boolean);
  const msg=repeat.length?repeat.join('、')+'前后画面相同，建议核对原片。':'';
  return msg+'检查 '+p.checked_pairs+' 对相邻画面，缩小后相同 '+p.identical_pairs+' 对。'+
    (p.flight_height_cm==null?'鞋部位移证据不足，不作帧间推算。':'鞋部位移推算 '+p.flight_height_cm+' cm，仅供对照。');
}

// A separate spatial estimate. Never add it to flight height or include it in ranking.
function standingRise(j,start,fit){
  const skip=reason=>({available:false,reason});
  const stature=Number($('stature').value);
  if(!(stature>=80&&stature<=250))return skip('请填写身高以估算画面比例');
  const first=Math.max(0,Math.floor(motionIndex(start-3)));
  const required=new Set([0,...COM_SEG.flatMap(([,a,b])=>a.concat(b))]);
  let run=[];
  const span=key=>Math.max(...run.map(x=>x[key]))-Math.min(...run.map(x=>x[key]));
  // Scan backwards for a contiguous 200 ms upright, still interval.
  for(let i=j.takeoff-1;i>=first;i--){
    const p=lmAt(i),valid=p&&!p.partialPose&&p.lm.length===33&&[...required].every(k=>{
      const q=p.lm[k];return q&&q.x>.01&&q.x<.99&&q.y>.01&&q.y<.99&&(q.visibility??1)>=.45;
    });
    if(!valid){run=[];continue;}
    const lm=lensProfile?p.lm.map(lensPoint):p.lm;
    const floor=Math.max(...[29,30,31,32].map(k=>lm[k].y)),size=floor-lm[0].y;
    const straight=[0,1].every(k=>jointAngle(lm,23+k,25+k,27+k)>=160&&jointAngle(lm,11+k,23+k,25+k)>=155);
    if(!straight||size<.25||Math.abs(lm[29].y-lm[31].y)>.055*size||
        Math.abs(lm[30].y-lm[32].y)>.055*size){run=[];continue;}
    if(run.length&&timeSpan(i,i+1)>.06)run=[];
    run.push({i,floor,size,y:bodyCom(lm),x:(lm[23].x+lm[24].x)/2});
    while(run.length>1&&timeSpan(i,run[1].i)>=.2)run.shift();
    if(run.length<5||timeSpan(i,run[0].i)<.2||span('y')>.017*size||
       span('floor')>.014*size||span('size')>.025*size||span('x')*video.videoWidth/video.videoHeight>.025*size)continue;
    const scale=.92*stature/median(run.map(q=>q.size));
    const base=median(run.map(q=>q.y)),apex=fit.f(fit.apex),off=fit.f(start);
    const total=(base-apex)*scale,pre=(base-off)*scale,air=(off-apex)*scale;
    if(!(total>0&&air>0&&Math.abs(pre)<.25*stature))return skip('站姿与起跳画面比例不一致');
    return {available:true,reference_only:true,from_frame:i,to_frame:run[0].i,
      scale:'nose_to_floor_0.92_stature',standing_to_apex_cm:r1(total),
      standing_to_takeoff_cm:r1(pre),takeoff_to_apex_cm:r1(air)};
  }
  return skip('请在起跳前保持全身直立静止约一秒');
}

function compareHeights(row){
  const com=row.com_check,foot=row.pixel_review,base=row.methods_cm.flight_time_raw;
  const values=[base,com?.available?com.height_cm:null,foot?.flight_height_cm].filter(Number.isFinite);
  const spread=values.length<2?null:Math.max(...values)-Math.min(...values);
  const flags=[];
  if(row.timing_inferred)flags.push('慢放倍率待确认');
  if(row.frame_review?.coarse||row.frame_review?.long_interval)flags.push('接触时刻采样稀疏');
  if(foot?.takeoff?.same_pixels||foot?.landing?.same_pixels)flags.push('接触两侧画面相同');
  if(com?.leave_one_out_span_cm>3)flags.push('重心轨迹对个别帧敏感');
  if(spread!=null&&spread>Math.max(3,base*.15))flags.push('不同算法分歧较大');
  return {reference_only:true,methods:values.length,spread_cm:r1(spread),flags,
    status:flags.length?'review':spread==null?'single':'consistent'};
}
function comparisonHTML(row){
  const c=row.method_review;
  if(!c)return '';
  const com=row.com_check,s=com?.standing;
  const cm=v=>Number.isFinite(v)?v.toFixed(1)+' cm':'—';
  const label={single:'仅一种可用方法',consistent:'未发现明显分歧',review:'建议复核'}[c.status];
  const hint=c.flags.length?c.flags.join(' · ')+'<br>':'';
  const stand=s?.available?
    '站立至最高点 <b>'+cm(s.standing_to_apex_cm)+'</b><br>离地前净位移 '+cm(s.standing_to_takeoff_cm)+' · 离地后位移 '+cm(s.takeoff_to_apex_cm)+
    '<br>站姿取第 '+s.from_frame+'–'+s.to_frame+' 帧，鼻尖至地面按身高的 92% 近似换算。仅供参考，不参与排名。':
    '站立位移暂不可用 · '+(s?.reason||com?.reason||'请先分析全身画面');
  return `<details class="cc"><summary>高度对照 · ${label}</summary><div class="cc-body">${hint}
    腾空时间法 ${cm(row.methods_cm.flight_time_raw)}<br>
    重心上升时间法 ${cm(com?.height_cm)}<br>
    鞋部位移推算 ${cm(row.pixel_review?.flight_height_cm)}<br>
    ${c.spread_cm==null?'暂无可比较结果':'以上估算相差 '+cm(c.spread_cm)}。共用视频和计时，结果接近也可能有共同偏差。<br>
    ${stand}</div></details>`;
}
