'use strict';
(()=>{
  const panel=document.createElement('dialog');
  panel.id='mCamera';panel.setAttribute('aria-labelledby','mCameraTitle');
  panel.innerHTML=`<div class="mHeading"><h2 id="mCameraTitle">拍摄视频</h2><button id="mDismiss">关闭</button></div>
    <p>固定手机，从侧面拍到全身和脚。页面录像不录音，最长 30 秒。高速拍摄建议用系统相机。</p>
    <video id="mLive" playsinline autoplay muted hidden></video>
    <p id="mCountdown" role="status"></p>
    <label>开始倒计时<select id="mDelay"><option value="3">3 秒</option><option value="5" selected>5 秒</option><option value="10">10 秒</option></select></label>
    <label>录完自动分析<input id="mRun" type="checkbox" checked></label>
    <button id="mStart" class="mPrimary">开启相机预览</button>
    <button id="mNative">使用系统相机</button>
    <input type="file" accept="video/*" capture="environment" id="mCapture" hidden>
    <p id="mCameraNote">录像中请保持页面在前台，切到后台会取消录像。拍完可在测量页另存。</p>`;
  document.body.append(panel);
  const save=document.createElement('a');save.hidden=true;save.className='mGuide';save.textContent='保存本次录像';
  $('mMeasure').append(save);
  const preview=$('mLive'),start=$('mStart'),status=$('mCountdown');
  let session=null,lastURL=null,recorded=null;
  const supported=!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
  function clean(){
    const q=session;session=null;
    if(q){
      clearInterval(q.timer);
      if(q.recorder?.state==='recording')try{q.recorder.stop();}catch{}
      q.stream?.getTracks().forEach(t=>t.stop());
    }
    preview.pause();preview.srcObject=null;preview.hidden=true;
    $('mDelay').disabled=$('mNative').disabled=$('mRun').disabled=false;
    start.textContent='开启相机预览';start.disabled=false;
  }
  function close(){clean();panel.close();}
  function fail(){clean();status.textContent='无法使用网页录像，请检查相机权限或改用系统相机。';}
  function open(){
    if(runningJob||transcoding)return;
    video.pause();
    if(!panel.showModal){$('mCapture').click();return;}
    start.hidden=!supported;$('mDelay').parentElement.hidden=!supported;
    status.textContent=supported?'':'当前浏览器请使用系统相机';
    panel.showModal();
  }
  $('mDismiss').onclick=close;
  panel.oncancel=clean;
  $('mNative').onclick=()=>{close();$('mCapture').click();};
  $('mCapture').onchange=e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(file)window.mobileUI.record(file,$('mRun').checked);
  };
  function clearSave(){
    if(lastURL)URL.revokeObjectURL(lastURL);
    lastURL=null;recorded=null;save.hidden=true;save.removeAttribute('href');
  }
  function finish(q){
    if(session!==q)return;
    const type=q.recorder.mimeType||q.parts[0]?.type||'video/webm';
    const ext=type.includes('mp4')?'mp4':'webm';
    const f=new File(q.parts,'JumpMeter-'+Date.now()+'.'+ext,{type});
    if(!f.size){fail();return;}
    close();clearSave();
    recorded=f;lastURL=URL.createObjectURL(f);save.href=lastURL;save.download=f.name;save.hidden=false;
    window.mobileUI.record(f,$('mRun').checked);
  }
  function stop(q){
    clearInterval(q.timer);start.disabled=true;status.textContent='正在准备视频…';
    if(q.recorder.state==='recording')q.recorder.stop();
  }
  function record(q){
    try{
      clearInterval(q.timer);
      const type=['video/mp4','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported?.(x));
      const r=q.recorder=new MediaRecorder(q.stream,type?{mimeType:type}:{});
      r.ondataavailable=e=>{if(e.data.size)q.parts.push(e.data);};
      r.onstop=()=>finish(q);
      r.onerror=()=>{if(session===q)fail();};
      r.start();
      start.textContent='结束录像';status.textContent='录像中 · 0 秒';
      const begin=Date.now();
      q.timer=setInterval(()=>{
        const s=Math.floor((Date.now()-begin)/1000);
        if(s>=30)stop(q);else status.textContent='录像中 · '+s+' 秒';
      },250);
    }catch{fail();}
  }
  start.onclick=async()=>{
    if(!session){
      const q=session={parts:[]};start.disabled=true;status.textContent='等待相机权限…';
      try{
        const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:60}}});
        if(session!==q){stream.getTracks().forEach(t=>t.stop());return;}
        q.stream=stream;preview.srcObject=stream;preview.hidden=false;await preview.play();
        if(session!==q)return;
        const track=stream.getVideoTracks()[0],fps=track.getSettings?.().frameRate;
        track.onended=()=>{if(session===q)fail();};
        status.textContent=fps?'预览约 '+Math.round(fps)+' fps':'预览已开启';
        start.disabled=false;start.textContent='开始倒计时';
      }catch{if(session===q)fail();}
      return;
    }
    const q=session;
    if(q.recorder){stop(q);return;}
    if(q.timer){clean();status.textContent='已取消';return;}
    $('mDelay').disabled=$('mNative').disabled=$('mRun').disabled=true;
    start.textContent='取消倒计时';
    let n=Number($('mDelay').value);status.textContent=n+' 秒后开始';
    q.timer=setInterval(()=>{if(--n<=0)record(q);else status.textContent=n+' 秒后开始';},1000);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&session)close();});
  window.addEventListener('pagehide',()=>{if(session)close();});
  window.mobileCamera={open,changed(f){if(recorded&&recorded!==f)clearSave();}};
})();
