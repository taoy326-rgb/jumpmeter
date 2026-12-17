'use strict';
// One radial division coefficient. Normalise by half the image diagonal.
// The centre is fixed. Two lines fit the coefficient, a third is held out.
function radialPoint(p,k,W,H){
  const dx=p.x-.5,dy=p.y-.5;
  const rr=4*((dx*W)**2+(dy*H)**2)/(W*W+H*H);
  const s=1/(1+k*Math.min(1,rr));
  return {x:.5+dx*s,y:.5+dy*s};
}
function lensFit(points,W,H){
  if(!(W>0&&H>0)||points.length!==9||points.some(p=>!(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)))return null;
  const scale=Math.hypot(W,H);
  const lines=[0,3,6].map(i=>points.slice(i,i+3));
  function distance(line,k,check=false){
    const [a,b,c]=line.map(p=>radialPoint(p,k,W,H));
    const dx=(c.x-a.x)*W,dy=(c.y-a.y)*H,L=Math.hypot(dx,dy);
    const x=(b.x-a.x)*W,y=(b.y-a.y)*H;
    const t=(dx*x+dy*y)/(L*L);
    if(check&&(L<scale*.24 || !(t>.2&&t<.8) || Math.abs((a.x-.5)*W*dy-(a.y-.5)*H*dx)<.07*scale*L))return Infinity;
    return Math.abs(dx*y-dy*x)/L;
  }
  if(lines.some(l=>!Number.isFinite(distance(l,0,true))))return null;
  const residual=k=>Math.hypot(distance(lines[0],k),distance(lines[1],k))/Math.SQRT2;
  let k=0,best=residual(0);
  for(let n=-350;n<=350;n++){
    const e=residual(n/1000);
    if(e<best){k=n/1000;best=e;}
  }
  const check=distance(lines[2],k),base=distance(lines[2],0);
  if(Math.abs(k)>=.35||residual(0)<scale*.001||best>residual(0)*.45||
     check>=base*.65||Math.max(best,check)>scale*.004)return null;
  return {k,width:W,height:H,model:'division_half_diagonal',training_px:r1(best,2),
    test_before_px:r1(base,2),test_after_px:r1(check,2),points:points.slice()};
}
let lensProfile=null,lensFrame=null,lensDraft=[],lensResult=null;
const lensPoint=p=>lensProfile?radialPoint(p,lensProfile.k,lensProfile.width,lensProfile.height):p;
function resetLens(){
  $('lensApplied').textContent='未启用';
  lensProfile=lensFrame=lensResult=null;lensDraft=[];
  $('lensPanel').open=false;$('lensBoard').hidden=true;
  $('lensBoard').width=1;$('lensApply').disabled=$('lensUndo').disabled=true;
  $('lensState').textContent='未启用';
}
function showLens(){
  const canvas=$('lensBoard'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  ctx.drawImage(lensFrame.image,0,0);
  for(let i=0;i<lensDraft.length;i++){
    const p=lensDraft[i],x=p.x*w,y=p.y*h;
    ctx.strokeStyle=ctx.fillStyle=['#cfff57','#00e5ff','#ffb547'][Math.floor(i/3)];
    ctx.lineWidth=Math.max(2,w/550);
    if(i%3){const last=lensDraft[i-1];ctx.beginPath();ctx.moveTo(last.x*w,last.y*h);ctx.lineTo(x,y);ctx.stroke();}
    ctx.beginPath();ctx.arc(x,y,Math.max(4,w/140),0,Math.PI*2);ctx.fill();
  }
  const n=lensDraft.length;
  lensResult=n===9?lensFit(lensDraft,video.videoWidth,video.videoHeight):null;
  $('lensUndo').disabled=!n;$('lensApply').disabled=!lensResult;
  $('lensState').textContent=n<9?'第 '+(1+Math.floor(n/3))+' 条 · 请选择'+['起点','中间点','终点'][n%3]:
    lensResult?'验证线偏差 '+lensResult.test_before_px+' → '+lensResult.test_after_px+' 像素。确认后应用于核查。':'没有检测到一致的弯曲。请选择更长的边缘直线，或保持关闭。';
}
$('lensFreeze').onclick=()=>{
  if(video.readyState<2||video.seeking||!video.videoWidth||runningJob)return;
  pauseReview();
  const c=$('lensBoard'),s=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
  const snap=document.createElement('canvas');
  c.width=snap.width=Math.round(video.videoWidth*s);c.height=snap.height=Math.round(video.videoHeight*s);
  snap.getContext('2d').drawImage(reviewImage(),0,0,c.width,c.height);
  lensFrame={image:snap,idx:curIdx()};lensDraft=[];c.hidden=false;showLens();
};
$('lensBoard').onclick=e=>{
  if(!lensFrame||lensDraft.length===9||runningJob)return;
  const b=$('lensBoard').getBoundingClientRect();
  lensDraft.push({x:(e.clientX-b.left)/b.width,y:(e.clientY-b.top)/b.height});showLens();
};
$('lensUndo').onclick=()=>{if(lensFrame){lensDraft.pop();showLens();}};
$('lensApply').onclick=()=>{
  if(!lensResult||!lensFrame)return;
  lensProfile={...lensResult,frame:lensFrame.idx};$('lensApply').disabled=true;
  $('lensApplied').textContent='已启用 · k = '+lensProfile.k+' · 仅供核查';
  compute();render();
};
$('lensClear').onclick=()=>{resetLens();$('lensPanel').open=true;compute();render();};
