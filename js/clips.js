'use strict';
// Dedicated decoder so exporting never seeks the measurement player.
(()=>{
  const dlg=document.createElement('dialog');
  dlg.id='clipDialog';
  dlg.innerHTML=`<div class="clipTop"><h2>导出测量视频</h2><button id="clipClose" aria-label="关闭">×</button></div>
    <div id="clipOptions">
      <div class="clipTop"><b>选择跳次</b><button id="clipAll">全选</button></div>
      <div id="clipList"></div>
      <p>按起跳顺序合成一个无声视频，每跳保留前后各 0.5 秒。数据来自当前测量，原片保持不变。</p>
      <div class="clipGrid">
      <label><input checked type="checkbox" id="clipData"> 高度与计时</label>
      <label><input checked type="checkbox" id="clipMarks"> 标记关键帧</label>
      <label><input type="checkbox" id="clipPose"> 骨架叠加</label></div>
    </div>
    <canvas hidden id="clipCanvas"></canvas><video hidden controls playsinline id="clipPreview"></video>
    <p id="clipStatus" role="status"></p>
    <button id="clipRun" class="primary">生成视频</button>
    <div id="clipDone" hidden><a id="clipDownload" class="primary">保存视频</a><button id="clipShare">系统分享</button><button id="clipAgain">重新选择</button></div>`;
  document.body.append(dlg);
  const canvas=$('clipCanvas'),ctx=canvas.getContext('2d'),preview=$('clipPreview');
  const note=s=>$('clipStatus').textContent=s;
  let rows=[],busy=false,abort='',file=null,url=null,mime='';
  const selected=()=>Array.from($('clipList').querySelectorAll('input:checked'),x=>rows[+x.value]).sort((a,b)=>a.takeoff_frame-b.takeoff_frame);
  const height=r=>r.eligible?r.jump_height_cm:r.reference_height_cm;
  const score=r=>height(r)==null?'高度待复核':(r.eligible?'':referenceLabel(r)+' · ')+height(r).toFixed(1)+' cm';
  function reset(){
    preview.pause();preview.removeAttribute('src');preview.load();preview.hidden=true;
    if(url)URL.revokeObjectURL(url);
    $('clipDownload').removeAttribute('href');
    file=url=null;
    $('clipDone').hidden=true;canvas.hidden=true;
    $('clipOptions').hidden=$('clipRun').hidden=false;
    update();
  }
  function update(){
    const n=selected().length;
    $('clipRun').disabled=!n||!mime;
    $('clipAll').textContent=n===rows.length?'取消全选':'全选';
    $('clipRun').textContent='生成视频 · '+n+' 跳';
    note(!mime?'此浏览器不支持画布视频录制，请换用支持 MediaRecorder 的浏览器。':!rows.length?'先标记起跳和落地帧。':!n?'请选择至少一跳。':'本机生成 '+(mime.includes('mp4')?'MP4':'WebM')+'，请保持页面在前台。'+(!series?.length?'没有姿态数据，骨架不可用。':''));
  }
  $('clipOptions').onchange=update;
  $('clipAll').onclick=()=>{
    const all=selected().length===rows.length;
    for(const input of $('clipList').querySelectorAll('input'))input.checked=!all;
    update();
  };
  $('exportClips').onclick=()=>{
    if(busy||runningJob||transcoding)return;
    pauseReview();
    mime=canvas.captureStream&&window.MediaRecorder&&['video/mp4;codecs=avc1.42E028','video/mp4','video/webm;codecs=vp8','video/webm'].find(v=>MediaRecorder.isTypeSupported(v));
    if(!mime&&window.VideoEncoder&&window.VideoFrame)mime='video/mp4';
    rows=jumps.map(analyseJump).filter(r=>r.valid&&r.takeoff_frame>=0&&r.landing_frame<totalFrames());
    const chosen=rows.find(r=>r.index===sel+1)||rows[0];
    $('clipList').innerHTML=rows.map((r,i)=>`<label><input type="checkbox" value="${i}" ${r===chosen?'checked':''}><span>第 ${r.index} 跳<small>${r.media_takeoff_s.toFixed(2)} s · ${r.takeoff_frame} → ${r.landing_frame} 帧</small></span><b>${escHtml(score(r))}</b></label>`).join('');
    $('clipPose').disabled=!series?.length;
    if(!series?.length)$('clipPose').checked=false;
    reset();dlg.showModal();
  };
  $('clipAgain').onclick=reset;
  $('clipShare').onclick=async()=>{try{await navigator.share({files:[file]})}catch(err){if(err.name!=='AbortError')note('分享不可用，请选择保存视频。')}};
  $('clipClose').onclick=()=>{if(busy)abort='已取消生成';else dlg.close()};
  dlg.oncancel=ev=>{if(busy){ev.preventDefault();abort='已取消生成'}};
  dlg.onclose=reset;
  dlg.onkeydown=ev=>ev.stopPropagation();
  document.addEventListener('visibilitychange',()=>{if(busy&&document.hidden)abort='页面已进入后台，请回到前台重新生成。'});
  function events(r){
    const labels=[[r.takeoff_frame,'起跳']];
    if(r.apex_frame!=null)labels.push([r.apex_frame,r.apex_method?.startsWith('middle')?'最高点估算 · 腾空中点':'最高点估算']);
    labels.push([r.landing_frame,isBoxMode()?'落箱':'落地']);
    return labels;
  }
  function paint(source,row,t,mark){
    const w=canvas.width,h=canvas.height,u=Math.round(Math.min(w*.05,h*.057)),bar=2*u;
    const frame=mark?mark[0]:frameIndexAt(t);
    ctx.fillStyle='#101511';ctx.fillRect(0,0,w,h);
    ctx.drawImage(source,0,bar,w,h-2*bar);
    const lime='#d4f564';
    if($('clipPose').checked){
      const points=lmAt(frame)?.lm;
      if(points){
        ctx.save();ctx.beginPath();ctx.rect(0,bar,w,h-2*bar);ctx.clip();
        ctx.strokeStyle=lime;ctx.lineWidth=Math.max(2,u*.1);ctx.lineCap='round';
        for(const [a,b] of EDGES){
          const l=points[a],r=points[b];
          if(!l||!r||(l.visibility??1)<.5||(r.visibility??1)<.5)continue;
          ctx.beginPath();ctx.moveTo(l.x*w,bar+l.y*(h-2*bar));ctx.lineTo(r.x*w,bar+r.y*(h-2*bar));ctx.stroke();
        }
        ctx.restore();
      }
    }
    const text=(v,x,y,size,color,right=false,max=w*.47)=>{
      ctx.fillStyle=color;ctx.font='bold '+Math.round(size*u)+'px sans-serif';ctx.textBaseline='middle';ctx.textAlign=right?'right':'left';
      ctx.fillText(v,x,y,max);
    };
    text('JumpMeter   /   第 '+row.index+' 跳',u*.6,u,.76,lime);
    if($('clipData').checked)text(score(row),w-u*.6,u,.91,row.eligible?'white':'#ffd187',true);
    // Spatial cues use the exact frame only. Never reuse a stale skeleton.
    if(mark){
      const lm=lmAt(frame)?.lm;
      const apex=frame===row.apex_frame;
      const pts=(apex?[23,24]:[29,30,31,32]).map(i=>lm?.[i]).filter(p=>p&&p.visibility>=.65&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1);
      if(pts.length&&(!apex||pts.length===2)){
        const x=w*(apex?(pts[0].x+pts[1].x)/2:pts.reduce((a,b)=>a.y>b.y?a:b).x);
        const y=bar+(h-2*bar)*(apex?(pts[0].y+pts[1].y)/2:Math.max(...pts.map(p=>p.y)));
        ctx.save();ctx.beginPath();ctx.rect(0,bar,w,h-2*bar);ctx.clip();
        ctx.strokeStyle=apex?'#ffc152':lime;
        ctx.lineWidth=Math.max(2,u*.1);ctx.shadowColor='#111';ctx.shadowBlur=4;
        ctx.beginPath();ctx.arc(x,y,u*.65,0,2*Math.PI);ctx.stroke();
        ctx.setLineDash([u*.32,u*.25]);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();ctx.restore();
      }
    }
    const marks=events(row),on=$('clipMarks').checked;
    // Keep event captions legible without moving the video clock or pinning pose data.
    const cue=mark||marks.filter(m=>mediaTimeAt(m[0])<=t&&t-mediaTimeAt(m[0])<.16*source.playbackRate).at(-1);
    const label=cue?.[1]||(frame<row.takeoff_frame?'准备':frame>=row.landing_frame?'落地后':'腾空');
    text(on?label:protocolLabel(currentProtocol()),u*.6,h-u,.8,cue?lime:'white');
    if($('clipData').checked)text((isBoxMode()?'至落箱 ':'腾空 ')+row.flight_time_ms+' ms · 帧 '+frame,w-u*.6,h-u,.67,'white',true);
    if(on){
      const x=i=>u+(w-2*u)*(mediaTimeAt(i)-row.media_takeoff_s)/(row.media_landing_s-row.media_takeoff_s);
      ctx.fillStyle='#778272';ctx.fillRect(u,h-bar,w-2*u,u*.1);
      ctx.fillStyle=lime;ctx.fillRect(u,h-bar,Math.max(0,Math.min(w-2*u,x(frame)-u)),u*.1);
      for(const [i] of marks){ctx.beginPath();ctx.arc(x(i),h-bar,cue?.[0]===i?u*.27:u*.16,0,2*Math.PI);ctx.fill()}
    }
  }
  // One AVC track, one contiguous chunk. Baseline profile has no reordered frames.
  function packVideo(samples,config,w,h,rate){
    const bytes=(...a)=>new Uint8Array(a);
    const str=s=>bytes(...Array.from(s,c=>c.charCodeAt(0)));
    const zeros=n=>new Uint8Array(n);
    const word=n=>bytes(n>>8,n);
    const int=n=>bytes(n>>>24,n>>>16,n>>>8,n);
    const box=(name,...parts)=>new Blob([int(8+parts.reduce((n,p)=>n+(p.size??p.byteLength),0)),str(name),...parts]);
    const full=(name,...parts)=>box(name,int(0),...parts);
    const identity=new Blob([int(65536),zeros(12),int(65536),zeros(12),int(1<<30)]);
    const ftyp=box('ftyp',str('isom'),int(512),str('isomiso2avc1mp41'));
    const n=samples.length,clock=new Blob([zeros(8),int(Math.round(rate*1000)),int(n*1000)]);
    const mvhd=full('mvhd',clock,int(65536),word(256),zeros(10),identity,zeros(24),int(2));
    const tkhd=box('tkhd',int(7),zeros(8),int(1),int(0),int(n*1000),zeros(16),identity,int(w<<16),int(h<<16));
    const mdhd=full('mdhd',clock,word(0x55c4),word(0));
    const hdlr=full('hdlr',int(0),str('vide'),zeros(12),str('Video'),bytes(0));
    const dinf=box('dinf',full('dref',int(1),box('url ',int(1))));
    const avc=box('avc1',zeros(6),word(1),zeros(16),word(w),word(h),int(72<<16),int(72<<16),
      int(0),word(1),zeros(32),word(24),word(65535),box('avcC',config));
    const keys=samples.flatMap((s,i)=>s.type==='key'?[int(i+1)]:[]);
    const stbl=box('stbl',full('stsd',int(1),avc),full('stts',int(1),int(n),int(1000)),
      full('stss',int(keys.length),new Blob(keys)),full('stsc',int(1),int(1),int(n),int(1)),
      full('stsz',int(0),int(n),new Blob(samples.map(s=>int(s.data.length)))),full('stco',int(1),int(ftyp.size+8)));
    const minf=box('minf',box('vmhd',int(1),zeros(8)),dinf,stbl);
    const moov=box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,minf)));
    return [ftyp,box('mdat',new Blob(samples.map(s=>s.data))),moov];
  }

  async function encodeClips(v,list,seek,config){
    let description,error,k=0;
    const samples=[],rate=config.framerate;
    const encoder=new VideoEncoder({error:e=>error=e,output(chunk,meta){
      description??=meta.decoderConfig?.description;
      if(chunk.timestamp!==Math.round(samples.length*1e6/rate))error=Error('编码帧顺序异常。');
      const data=new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({data,type:chunk.type});
    }});
    try{
      encoder.configure(config);
      for(const [n,r] of list.entries()){
        const start=Math.max(0,r.media_takeoff_s-.5);
        const end=Math.min(v.duration,mediaTimeAt(r.landing_frame+1)+.5);
        const count=Math.max(1,Math.round((end-start)*rate));
        const marks=$('clipMarks').checked?events(r):[];
        for(let i=0;i<count;i++){
          if(error)throw error;
          if(abort)throw Error(abort);
          if(i%5===0)note('逐帧生成 '+(n+1)+' / '+list.length+' · '+Math.floor(i/count*100)+'%');
          const t=start+i/rate;
          // Keep the exact event image in its nearest output slot, even for 120/240 fps.
          const mark=marks.find(m=>Math.min(count-1,Math.round((mediaTimeAt(m[0])-start)*rate))===i);
          const index=mark?mark[0]:frameIndexAt(t+.000001);
          await seek(mediaTimeAt(index+.5));
          paint(v,r,mediaTimeAt(index)+.000001,mark);
          const f=new VideoFrame(canvas,{timestamp:Math.round(k*1e6/rate)});
          try{encoder.encode(f,{keyFrame:i%Math.ceil(rate*2)===0})}finally{f.close()}
          k++;
          await until(()=>error||encoder.encodeQueueSize<4);
        }
      }
      await encoder.flush();
      if(error)throw error;
      if(abort)throw Error(abort);
      if(!description||samples.length!==k)throw Error('编码帧不完整，请重试。');
      return packVideo(samples,description,canvas.width,canvas.height,rate);
    }finally{if(encoder.state!=='closed')encoder.close()}
  }

  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(test,timeout=9000){
    const start=performance.now();
    while(true){
      if(abort)throw Error(abort);
      if(test())return;
      if(performance.now()-start>timeout)throw Error('解码超时，请缩短视频或更换浏览器。');
      await wait(15);
    }
  }
  $('clipRun').onclick=async()=>{
    const list=selected(),src=video.currentSrc||video.src;
    if(busy||!list.length||!src)return;
    busy=true;abort='';
    $('clipClose').textContent='取消';$('clipOptions').hidden=$('clipRun').hidden=true;
    note('准备画面…');
    const v=document.createElement('video');
    v.playsInline=true;v.muted=true;v.preload='auto';v.src=src;
    v.style.cssText='position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
    dlg.appendChild(v);
    let stream,rec,stopped=false;
    try{
      await until(()=>v.readyState>=2);
      const scale=Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight));
      const w=2*Math.round(v.videoWidth*scale/2),h=2*Math.round(v.videoHeight*scale/2);
      const unit=Math.round(Math.min(w*.05,h*.057));
      canvas.width=w;canvas.height=h+4*unit;canvas.hidden=false;
      const seek=async t=>{
        v.pause();v.currentTime=Math.min(v.duration-.001,Math.max(0,t));
        await until(()=>!v.seeking&&v.readyState>=2);
      };
      const config={codec:'avc1.42E02A',width:canvas.width,height:canvas.height,
        framerate:Math.min(60,playbackFps()),bitrate:5000000,latencyMode:'realtime',avc:{format:'avc'}};
      let chunks,offline=false;
      if(window.VideoEncoder&&window.VideoFrame){
        try{offline=(await VideoEncoder.isConfigSupported(config)).supported}catch{}
      }
      if(offline){
        chunks=await encodeClips(v,list,seek,config);
        if(currentFile==null||src!==(video.currentSrc||video.src))throw Error('原片已更换，请重新选择。');
      }else{
        stream=canvas.captureStream();
        rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
        chunks=[];
        rec.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data)};
        rec.onerror=()=>abort='编码失败，请更换浏览器重试。';
        rec.onstop=()=>{stopped=true};
        for(const [n,r] of list.entries()){
          note('正在生成 '+(n+1)+' / '+list.length+' · 第 '+r.index+' 跳，请勿锁屏');
          const end=Math.min(v.duration,mediaTimeAt(r.landing_frame+1)+.5);
          await seek(r.media_takeoff_s-.5);
          paint(v,r,v.currentTime);
          if(!n)rec.start(1000);
          const annotate=$('clipMarks').checked;
          const cues=annotate?events(r):[];
          const stop=end;
            if(v.currentTime<stop&&!v.ended){
              const playing=v.play();let started=false;
              playing.then(()=>started=true,()=>abort='浏览器阻止播放，请重新生成。');
              await until(()=>started);
              let callback,raf,last=-1,lastUpdate=performance.now(),failure;
              // Timestamp the actual decoded image; currentTime can lead the displayed picture.
              function draw(t){
                if(t>=stop||t<=last||abort)return;
                last=t;lastUpdate=performance.now();
                const frame=frameIndexAt(t+.00001);
                try{paint(v,r,t+.00001,cues.find(m=>m[0]===frame))}
                catch(err){failure=err}
              }
              function decoded(_,meta){
                draw(meta.mediaTime);
                callback=v.requestVideoFrameCallback(decoded);
              }
              function fallback(){
                const frame=frameIndexAt(v.currentTime);
                draw(mediaTimeAt(frame));
                raf=requestAnimationFrame(fallback);
              }
              if(v.requestVideoFrameCallback)callback=v.requestVideoFrameCallback(decoded);
              else fallback();
              try{
                await until(()=>{
                  if(failure)throw failure;
                  if(v.ended||v.currentTime>=stop||v.duration-v.currentTime<.001)return true;
                  if(performance.now()-lastUpdate>6000)throw Error('视频播放中断，请重试。');
                  return false;
                },(stop+1)*1000+10000);
              }finally{
                if(callback!=null)v.cancelVideoFrameCallback(callback);
                if(raf!=null)cancelAnimationFrame(raf);
              }
              v.pause();
            }
          if(currentFile==null||src!==(video.currentSrc||video.src))throw Error('原片已更换，请重新选择。');
        }
        rec.stop();await until(()=>stopped);
        if(!chunks.length)throw Error('浏览器没有生成视频，请更换浏览器。');
      }
      const mp4=offline||mime.includes('mp4'),ext=mp4?'mp4':'webm';
      file=new File(chunks,'JumpMeter-'+Date.now()+'.'+ext,{type:'video/'+ext});
      url=URL.createObjectURL(file);preview.src=url;preview.hidden=false;
      $('clipDownload').href=url;$('clipDownload').download=file.name;
      $('clipShare').hidden=true;
      try{$('clipShare').hidden=!navigator.canShare?.({files:[file]})}catch{}
      $('clipDone').hidden=false;
      note('已生成 '+list.length+' 跳 · '+ext.toUpperCase()+' · '+(file.size<1048576?Math.ceil(file.size/1024)+' KB':(file.size/1048576).toFixed(1)+' MB')+'。请预览后保存。');
    }catch(err){reset();note(err.message||'视频生成失败，请重试。')}
    finally{
      if(rec?.state==='recording')rec.stop();
      stream?.getTracks().forEach(t=>t.stop());
      v.pause();v.removeAttribute('src');v.load();v.remove();
      canvas.hidden=true;busy=false;$('clipClose').textContent='×';
    }
  };
})();
