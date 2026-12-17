'use strict';
// The four selected points describe one vertical plane, never a 3D reconstruction.
// Solve image -> rectangle, with the top edge at y=0 and the bottom at y=1.
function planeMap(corners){
  if(corners.length!==4 || corners.some(([x,y])=>!(x>=0&&x<=1&&y>=0&&y<=1)))return null;
  const [a,b,c,d]=corners;
  if(b[0]-a[0]<.08||c[0]-d[0]<.08||d[1]-a[1]<.08||c[1]-b[1]<.08)return null;
  const rows=[];
  for(let i=0;i<4;i++){
    const [x,y]=corners[i], [p,q]=corners[(i+1)%4], [m,n]=corners[(i+2)%4];
    if((p-x)*(n-q)-(q-y)*(m-p)<.01)return null;
    const u=+(i===1||i===2),v=+(i>1);
    rows.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]);
  }
  for(let i=0;i<8;i++){
    let k=i;
    for(let j=i+1;j<8;j++)if(Math.abs(rows[j][i])>Math.abs(rows[k][i]))k=j;
    [rows[k],rows[i]]=[rows[i],rows[k]];
    const pivot=rows[i][i];
    if(Math.abs(pivot)<1e-9)return null;
    rows[i]=rows[i].map(v=>v/pivot);
    for(let j=0;j<8;j++)if(j!==i){
      const f=rows[j][i];
      for(let l=i;l<=8;l++)rows[j][l]-=f*rows[i][l];
    }
  }
  const h=rows.map(row=>row[8]);
  const den=(x,y)=>h[6]*x+h[7]*y+1;
  const z=corners.map(([x,y])=>den(x,y));
  if(Math.min(...z)<=0||Math.max(...z)>3*Math.min(...z))return null;
  return ({x,y})=>{
    const div=den(x,y);
    if(!(div>0))return null;
    const u=(h[0]*x+h[1]*y+h[2])/div,v=(h[3]*x+h[4]*y+h[5])/div;
    return Number.isFinite(u)&&Number.isFinite(v)?{x:u,y:v}:null;
  };
}
let plane=null,marks=[],drawingPlane=false;
function planeReview(j,bc){
  if(!plane)return null;
  const fail=reason=>({available:false,reason});
  if(!bc||!series)return fail('缺少人体轨迹');
  if(bc.badAngle||bc.depth===null||viewInfo?.frontal)return fail('机位不合适或缺少落箱后画面，无法排除前后移动');
  const map=lensProfile?planeMap(plane.corners.map(([x,y])=>{const q=lensPoint({x,y});return [q.x,q.y];})):plane.map;
  if(!map)return fail('校正后的参照超出可用区域');
  const a=j.takeoff,b=j.landing,points=[];
  for(const p of frameSlice(series,a+1,b)){
    if(p.idx<=a||p.idx>=b||p.partialPose||p.lm?.length!==33)continue;
    const lm=p.lm.map(v=>map(lensPoint(v)));
    if(!COM_SEG.every(([,l,r])=>l.concat(r).every(i=>{
      const q=lm[i];
      return q && (p.lm[i].visibility??1)>=.35 && q.x>=-.05&&q.x<=1.05&&q.y>=-.05&&q.y<=1.05;
    })))continue;
    points.push({t:motionTime(p.idx),y:bodyCom(lm)});
  }
  if(points.length<.7*(b-a-1))return fail('人体超出标定区域或关键点不足');
  const start=motionTime(bc.subTake?j.box.tTake:a+.5);
  const f=robustApex(points,start,motionTime(b-.5));
  if(!f)return fail('上升或下降样本不足，无法核查顶点');
  const straight=fitParabola(f.points);
  const g=2*straight.a*plane.cm/100;
  if(!Number.isFinite(g)||Math.abs(g-G)>.25*G)return fail('拟合加速度异常，请检查参照高度、机位和帧率');
  return {available:true,reference_only:true,used:f.n,gravity_m_s2:r1(g,2),
    projected_rise_cm:r1(plane.cm*straight.a*(f.apex-start)**2),apex_frame:Math.round(motionIndex(f.apex))};
}
function planeStatus(text){
  $('planeHint').textContent=text;
  $('planeStart').textContent=drawingPlane?'取消选点':'开始选点';
  $('planeUndo').disabled=!drawingPlane||!marks.length;
  $('planeHeight').disabled=drawingPlane;
  $('stage').classList.toggle('picking',drawingPlane);
}
function clearPlane(){
  plane=null;marks=[];drawingPlane=false;
  $('planeHeight').value='';
  planeStatus('未标定');
}
function stopPicking(){
  marks=[];drawingPlane=false;
  planeStatus(plane?'已标定 · 参照高度 '+plane.cm+' cm':'未标定');
  if(plane)$('planeHeight').value=plane.cm;
  render();
}
function planePrompt(){
  planeStatus('请点击视频中矩形的'+['左上角','右上角','右下角','左下角'][marks.length]+'（'+(marks.length+1)+'/4）');
  render();
}
$('planeStart').onclick=()=>{
  if(drawingPlane)return stopPicking();
  const cm=Number($('planeHeight').value);
  if(!(cm>=10&&cm<=600))return planeStatus('请填写参照矩形的已知高度（10–600 cm）');
  if(!video.videoWidth||video.readyState<2||video.seeking)return planeStatus('等待视频画面载入后重试');
  video.pause();marks=[];drawingPlane=true;planePrompt();
};
$('planeUndo').onclick=()=>{if(drawingPlane){marks.pop();planePrompt();}};
$('planeReset').onclick=()=>{clearPlane();compute();render();};
$('planeHeight').oninput=()=>{if(plane){plane=null;planeStatus('参照高度已修改，请重新选点');compute();render();}};
$('stage').addEventListener('click',e=>{
  if(!drawingPlane||runningJob||!isBoxMode())return;
  const r=video.getBoundingClientRect();
  const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  if(!(x>=0&&x<=1&&y>=0&&y<=1))return;
  e.preventDefault();
  marks.push([x,y]);
  if(marks.length<4)return planePrompt();
  const map=planeMap(marks);
  if(!map){
    marks=[];planeStatus('选点无效或区域太小。请从左上角重新顺时针选取。');render();return;
  }
  plane={map,cm:Number($('planeHeight').value),corners:marks,frame:curIdx()};
  stopPicking();compute();
});
$('planePanel').addEventListener('toggle',()=>{if(!$('planePanel').open&&drawingPlane)stopPicking();else render();});
function drawPlane(){
  if(!isBoxMode()||!$('planePanel').open)return;
  const pts=drawingPlane?marks:plane?.corners;
  if(!pts?.length)return;
  const W=overlay.width,H=overlay.height,r=Math.max(5,W/90);
  octx.save();octx.strokeStyle='#d4fa62';octx.lineWidth=Math.max(2,r/4);
  octx.beginPath();pts.forEach(([x,y],i)=>i?octx.lineTo(x*W,y*H):octx.moveTo(x*W,y*H));
  if(pts.length===4)octx.closePath();
  octx.stroke();
  pts.forEach(([x,y],i)=>{
    octx.fillStyle='#d4fa62';octx.beginPath();octx.arc(x*W,y*H,r,0,Math.PI*2);octx.fill();
    octx.font='bold '+Math.round(r*1.3)+'px sans-serif';octx.textAlign='center';octx.textBaseline='middle';
    octx.fillStyle='#111';octx.fillText(String(i+1),x*W,y*H);
  });
  octx.restore();
}
