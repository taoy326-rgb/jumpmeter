'use strict';
// Per-side cues are advisory. Use local ground samples for each contact separately.
function solePoint(p,side){
  if(!p?.lm||p.partialPose)return null;
  const pair=[p.lm[29+side],p.lm[31+side]];
  if(!pair.every(v=>v && (v.visibility??p.visFoot??1)>=.45 && v.x>0 && v.x<1 && v.y>0 && v.y<.997))return null;
  return {x:(pair[0].x+pair[1].x)/2,y:Math.max(...pair.map(v=>v.y)),width:Math.abs(pair[0].x-pair[1].x)};
}
function footCue(samples,anchor,side,direction,rate,height) {
  // Traverse into the air, reversing time at landing. Require two adjacent elevated samples.
  const radius=Math.min(12,Math.max(2,Math.round(.05*rate)));
  const y=k=>solePoint(samples.get(anchor+direction*k),side)?.y;
  const before=[];
  for(let k=-radius*3;k<-radius;k++)if(y(k)!=null)before.push(y(k));
  if(before.length<Math.max(3,radius))return null;
  const ground=median(before),mad=median(before.map(v=>Math.abs(v-ground)));
  const threshold=Math.max(3/height,.004,4*mad);
  if(threshold>.024)return null;
  const hits=[];
  for(let k=-radius;k<=radius;k++){
    const a=y(k),b=y(k+1),c=y(k+2);
    if(a==null||b==null||c==null)continue;
    if(Math.abs(a-ground)<=threshold && ground-b>threshold && ground-c>threshold && c<b)
      hits.push(anchor+direction*k);
  }
  return hits.length===1?hits[0]:null;
}
function contactCues(j){
  if(!series?.length || j.landing<=j.takeoff+2)return null;
  const r=Math.ceil(.2*fps())+10, samples=new Map();
  for(const edge of [j.takeoff,j.landing])for(const p of frameSlice(series,edge-r,edge+r+1))samples.set(p.idx,p);
  const result={};
  for(const [key,idx,dir] of [['takeoff',j.takeoff,1],['landing',j.landing,-1]]){
    const [left,right]=[0,1].map(side=>footCue(samples,idx,side,dir,fps(),video.videoHeight));
    result[key]={left,right,combined:left==null||right==null?null:(dir===1?Math.max(left,right):Math.min(left,right))};
  }
  return result;
}
let inspectionPin=null;
function footCrop(W,H,target,zoom){
  const w=Math.min(W,H*2,Math.max(Math.min(W,H)/zoom,2.4*W*(target.width||0)));
  const h=w/2;
  return [Math.max(0,Math.min(W-w,target.x*W-w/2)),Math.max(0,Math.min(H-h,target.y*H-h/2)),w,h];
}
function drawFootLens(){
  if(!$('footPanel').open||!video.videoWidth)return;
  const i=curIdx(),p=lmAt(i), canvas=$('footLens'),ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if(!pairedReview() && (video.readyState<2||video.seeking)){$('lensInfo').textContent='正在定位…';return;}
  const tracked=solePoint(p,Number($('footSide').value));
  const target=inspectionPin||tracked;
  if(!target){$('lensInfo').textContent='无法定位这只脚，请点击上方画面中的鞋底。';return;}
  const rect=footCrop(video.videoWidth,video.videoHeight,target,Number($('footZoom').value)||3);
  const src=reviewImage();
  const sx=src===video?1:src.width/video.videoWidth,sy=src===video?1:src.height/video.videoHeight;
  ctx.drawImage(src,rect[0]*sx,rect[1]*sy,rect[2]*sx,rect[3]*sy,0,0,canvas.width,canvas.height);
  $('lensInfo').textContent='第 '+i+' 帧 · '+(inspectionPin?'固定位置':'跟踪'+($('footSide').value==='1'?'右脚':'左脚'));
}
$('stage').addEventListener('click',e=>{
  if(e.defaultPrevented||drawingPlane||!$('footPanel').open||runningJob||!video.duration||e.target.closest('button'))return;
  const r=video.getBoundingClientRect();
  if(!r.width||!r.height)return;
  pauseReview();
  inspectionPin={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
  drawFootLens();
});
$('footSide').onchange=$('followFoot').onclick=()=>{inspectionPin=null;drawFootLens();};
$('footZoom').onchange=drawFootLens;
$('footPanel').addEventListener('toggle',drawFootLens);
video.addEventListener('seeked',drawFootLens);
video.addEventListener('loadeddata',drawFootLens);
function updateCues(row){
  const q=row?.foot_candidates;
  const label=(name,c)=>name+'　左 '+(c.left??'—')+' / 右 '+(c.right??'—')+'　建议查看 '+(c.combined??'—');
  $('footHints').textContent=q?[label('起跳',q.takeoff),label(isBoxMode()?'落箱':'落地',q.landing)].join('\n'):'暂无自动候选，可在上方视频点选要放大的位置。';
}
