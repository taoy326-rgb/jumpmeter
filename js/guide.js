'use strict';
function cameraSession(ui,openStream,loadModel){
  let active=null;
  function stop(text='相机已关闭'){
    const job=active;
    active=null;
    if(job){
      clearTimeout(job.timer);clearTimeout(job.modelTimeout);
      job.stream?.getTracks().forEach(t=>t.stop());
      job.model?.close();
    }
    ui.preview.srcObject=null; ui.preview.hidden=true;
    ui.start.disabled=false;ui.lens.disabled=false;ui.stop.hidden=true;
    ui.stats.textContent='';ui.state.textContent=text;
    ui.advice.textContent='可重新开启取景，或用原生相机拍摄。';
  }
  async function start(){
    if(active)return;
    const job=active={};
    ui.start.disabled=ui.lens.disabled=true;ui.stop.hidden=false;
    ui.state.textContent='等待相机授权…';ui.advice.textContent='';
    try{
      const stream=await openStream({audio:false,video:{facingMode:{ideal:ui.lens.value},width:{ideal:1280},frameRate:{ideal:60}}});
      if(active!==job){stream.getTracks().forEach(t=>t.stop());return;}
      job.stream=stream;
      const track=stream.getVideoTracks()[0];
      track.addEventListener('ended',()=>{if(job===active)stop('相机已断开');},{once:true});
      ui.preview.srcObject=stream;ui.preview.hidden=false;
      await ui.preview.play();
      if(active!==job)return;
      ui.state.textContent='预览中 · 正在加载人体识别模型';
      const offline=()=>{if(active===job)ui.state.textContent='仅预览 · 暂时无法加载模型，请检查网络';};
      job.modelTimeout=setTimeout(offline,30000);
      const model=await loadModel();
      clearTimeout(job.modelTimeout);
      if(active!==job){model.close();return;}
      job.model=model;
      const recent=[];
      let last=-1;
      const update=()=>{
        if(active!==job)return;
        try{
          const v=ui.preview;
          if(v.readyState>=2&&v.currentTime!==last){
            last=v.currentTime;
            const r=model.detectForVideo(v,performance.now());
            recent.push({lm:r.landmarks[0]});if(recent.length>10)recent.shift();
            const q=captureSamples(recent,'live',v.videoWidth,v.videoHeight);
            const rate=track.getSettings?.().frameRate;
            const tips=captureHints(q,rate,ui.kind.value==='box',!!rate,false);
            const view={side:'疑似侧面',unknown:'视角待确认',oblique:'疑似斜侧面',front_or_back:'疑似正面或背面'};
            ui.stats.textContent=v.videoWidth+' × '+v.videoHeight+' · '+(rate?Math.round(rate)+' fps 预览':'帧率未知')+' · '+view[q.view]+' · 识别 '+q.tracked+'/'+q.samples+' 帧';
            ui.state.textContent=q.samples<4?'正在检查取景…':q.tracked<3?'请站入画面':'正在检查头部和双脚';
            ui.advice.textContent=q.samples<4?'':tips.join(' ')||(q.view==='unknown'?'肩部或髋部不清晰，请检查视角。':'暂未发现明显遮挡，请试跳确认最高点仍在画面内。');
          }
        }catch{ui.state.textContent='仅预览 · 人体识别中断';return;}
        job.timer=setTimeout(update,200);
      };
      update();
    }catch(e){
      if(active!==job)return;
      if(job.stream&&!ui.preview.paused){ui.state.textContent='仅预览 · 人体模型加载失败';return;}
      stop(e.name==='NotAllowedError'?'未获得摄像头权限':'没有可用相机，请检查设备、权限和浏览器支持');
    }
  }
  return {start,stop};
}
if(typeof module!=='undefined')module.exports=cameraSession;
else {
  const ui=Object.fromEntries(['preview','state','start','stop','stats','advice','kind','lens'].map(id=>[id,document.getElementById(id)]));
  const cam=cameraSession(ui,c=>navigator.mediaDevices.getUserMedia(c),async()=>{
    const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
    const {FilesetResolver,PoseLandmarker}=await import(base+'/vision_bundle.mjs');
    const files=await FilesetResolver.forVisionTasks(base+'/wasm');
    return PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'VIDEO',numPoses:1});
  });
  ui.start.onclick=cam.start;ui.stop.onclick=()=>cam.stop();
  if(!navigator.mediaDevices?.getUserMedia){ui.start.disabled=true;ui.state.textContent='当前环境不支持相机，请使用 HTTPS 页面';}
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&ui.start.disabled&&!ui.stop.hidden)cam.stop();});
  window.addEventListener('pagehide',()=>cam.stop());
}
