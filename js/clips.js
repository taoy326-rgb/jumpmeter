'use strict';
// Dedicated decoder so exporting never seeks the measurement player.
(()=>{
  const dlg=document.createElement('dialog');
  dlg.id='clipDialog';
  $('exportClips').textContent='生成高光 · 导出测量视频';
  dlg.setAttribute('aria-label','高光工作室');
  dlg.innerHTML=`<style>
    body:has(#clipDialog[open]){overflow:hidden}
    #clipDialog[open]{inset:0;width:100%;height:100dvh;max-width:none;max-height:none;box-sizing:border-box;border:0;border-radius:0;background:#101215;color:white;padding: max(16px,env(safe-area-inset-top)) 5vw max(26px,env(safe-area-inset-bottom));overscroll-behavior:contain}
    #clipDialog .hlWrap{max-width:980px;margin:auto}
    #clipDialog .hlBrand{font:italic 900 13px Arial;letter-spacing:2px;color:#daff48}
    #clipDialog .hlLayout{display:grid;grid-template-columns:1fr 1fr;gap:4vw;align-items:start;margin-top:18px}
    #clipDialog .hlStage{background:radial-gradient(#252933,#08090b);border-radius:18px;padding:12px;position:sticky;top:0}
    #clipDialog #clipCanvas,#clipDialog #clipPreview{height:62dvh;max-height:none;background:none;width:100%;object-fit:contain}
    #clipDialog .hlPicks{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 16px}
    #clipDialog .hlPicks button{flex:1;border:1px solid #41444b;background:#1c1e22;font-size:13px;white-space:nowrap;padding:8px}
    #clipDialog .hlPicks [aria-pressed=true]{color:#dcff58;border-color:#dcff58;background:#262e1e}
    #clipDialog #clipNick{width:100%;font-size:16px;height:44px;background:#1d2026;color:white;border:1px solid #41444b;border-radius:10px;padding:0 12px;box-sizing:border-box;margin:8px 0}
    #clipDialog #clipScrub{width:100%;margin:8px 0}
    #clipDialog #clipList{max-height:18dvh}
    #clipDialog #clipList label:has(:checked){box-shadow:inset 3px 0 #dcff58}
    #clipDialog .hlStage p{text-align:center;flex:1}
    #clipDialog #clipClose{position:sticky;top:0;z-index:1}
    #clipDialog .hlNote{display:flex;gap:6px;align-items:center}
    #clipDialog .hlNote button{font-size:20px;min-width:44px}
    #clipDialog #clipRun{height:52px}
    @media(max-width:740px){#clipDialog .hlLayout{display:block}#clipDialog .hlStage{position:static;margin-bottom:16px}#clipDialog #clipCanvas,#clipDialog #clipPreview{height:38dvh}#clipDialog .hlLayout{margin-top:10px}#clipDialog #clipRun{margin-top:16px}}
  </style><div class="hlWrap"><div class="clipTop"><div><div class="hlBrand">RIMUP / HIGHLIGHTS</div><h2>高光工作室</h2></div><button id="clipClose" aria-label="关闭">×</button></div>
    <div class="hlLayout"><div class="hlStage">
    <canvas hidden id="clipCanvas"></canvas><video hidden controls playsinline id="clipPreview"></video>
    <div id="hlDraft"><input id="clipScrub" type="range" aria-label="预览帧"><div class="hlNote"><button id="hlPrev" aria-label="预览上一跳">‹</button><p id="clipCaption"></p><button id="hlNext" aria-label="预览下一跳">›</button></div></div>
    </div><div><div id="clipOptions">
      <b>画面风格</b>
      <div class="hlPicks" id="hlThemes"><button data-theme-id="neon">荧光</button><button data-theme-id="game">比赛日</button><button data-theme-id="lab">体测实验室</button><button data-theme-id="clean">极简</button><button data-theme-id="classic">测量版</button></div>
      <b id="hlRatioTitle">画面比例</b><div class="hlPicks" id="hlRatios"><button data-ratio="9:16">9:16</button><button data-ratio="1:1">1:1</button><button data-ratio="16:9">16:9</button><button data-ratio="original">原比例</button></div>
      <label id="hlName">出镜昵称<input id="clipNick" maxlength="18" autocomplete="off" placeholder="选填，默认匿名"></label>
      <div class="clipTop"><b>选择跳次</b><button id="clipAll">全选</button></div>
      <div id="clipList"></div>
      <p>每跳前后各保留 0.5 秒。原声可能包含现场对话，分享前请试听。</p>
      <b>声音</b><div class="clipGrid">
      <label><input checked type="checkbox" id="clipOriginal"> 保留原声</label>
      <label><input checked type="checkbox" id="clipBeeps"> 04B 精密棘轮</label></div>
      <p>女声仅播报起跳、落地。间隔不足 0.60 秒时，起跳改用机械提示，避免两句重叠。</p>
      <div class="hlPicks"><button type="button" id="clipListen">▶ 试听本跳</button></div>
      <p id="audioHint" role="status"></p>
      <b>画面信息</b><div class="clipGrid">
      <label><input checked type="checkbox" id="clipData"> 高度与计时</label>
      <label><input checked type="checkbox" id="clipMarks"> 标记关键帧</label>
      <label><input type="checkbox" id="clipPose"> 骨架叠加</label></div>
    </div>
    <p id="clipStatus" role="status"></p>
    <button id="clipRun" class="primary">生成视频</button>
    <div id="clipDone" hidden><a id="clipDownload" class="primary">保存视频</a><button id="clipShare">系统分享</button><button id="clipAgain">返回编辑</button><button id="clipCopy">复制配文</button></div></div></div></div>`;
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
    $('hlDraft').hidden=false;
    update();
  }
  function update(){
    const n=selected().length;
    if(dlg.open)draft();
    $('clipRun').disabled=!n||!mime;
    $('clipAll').textContent=n===rows.length?'取消全选':'全选';
    $('clipRun').textContent='生成视频 · '+n+' 跳';
    note(!mime?'此浏览器不支持画布视频录制，请换用支持 MediaRecorder 的浏览器。':!rows.length?'先标记起跳和落地帧。':!n?'请选择至少一跳。':'本机生成 '+(mime.includes('mp4')?'MP4':'WebM')+'，请保持页面在前台。'+(!series?.length?'没有姿态数据，骨架不可用。':''));
  }
  $('clipOptions').onchange=()=>{stopListen();update()};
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
    $('clipNick').value='';
    best=rows.filter(r=>r.eligible && Number.isFinite(height(r))).sort((a,b)=>height(b)-height(a));
    if(best.length<2)best=[];
    dlg.showModal();reset();dlg.scrollTop=0;
    if(rows.length)draftVideo.src=video.currentSrc||video.src;
  };
  $('clipAgain').onclick=reset;
  $('clipShare').onclick=async()=>{try{await navigator.share({files:[file]})}catch(err){if(err.name!=='AbortError')note('分享不可用，请选择保存视频。')}};
  $('clipClose').onclick=()=>{if(busy)abort='已取消生成';else dlg.close()};
  dlg.oncancel=ev=>{if(busy){ev.preventDefault();abort='已取消生成'}};
  dlg.onclose=()=>{
    stopListen();
    draftVideo.removeAttribute('src');draftVideo.load();draftRow=null;requested=null;
    $('clipNick').value='';reset();
  };
  dlg.onkeydown=ev=>ev.stopPropagation();
  document.addEventListener('visibilitychange',()=>{if(busy&&document.hidden)abort='页面已进入后台，请回到前台重新生成。'});
  function events(r){
    const labels=[[r.takeoff_frame,'起跳']];
    if(r.apex_frame!=null)labels.push([r.apex_frame,r.apex_method?.startsWith('middle')?'最高点估算 · 腾空中点':'最高点估算']);
    labels.push([r.landing_frame,isBoxMode()?'落箱':'落地']);
    return labels;
  }
  let requested=null;
  let theme='lab',ratio='9:16',best=[],draftRow=null;
  const draftVideo=document.createElement('video'),scrub=$('clipScrub');
  draftVideo.muted=true;draftVideo.playsInline=true;draftVideo.preload='auto';
  const palettes={
    neon:['#0b100f','#dbff46','NEON'],
    game:['#101d46','#ff8544','GAME DAY'],
    lab:['#080c0e','#cbff55','PERFORMANCE LAB'],
    clean:['#121212','#ffffff','CLEAN']
  };
  const name=()=>$('clipNick').value.trim();
  const top=r=>best.length && best[0]===r;
  function sizeCanvas(v){
    const a=v.videoWidth,b=v.videoHeight;
    if(theme==='classic'||ratio==='original'){
      const scale=Math.min(1,1280/Math.max(a,b));
      canvas.width=2*Math.round(a*scale/2);
      canvas.height=2*Math.round(b*scale/2);
      if(theme==='classic')canvas.height+=4*Math.round(Math.min(canvas.width*.05,canvas.height*.057));
    }else{
      [canvas.width,canvas.height]=({'9:16':[720,1280],'16:9':[1280,720],'1:1':[1080,1080]})[ratio];
    }
  }
  function setDraftFrame(row){
      scrub.min=frameIndexAt(Math.max(0,row.media_takeoff_s-.5));
      scrub.max=Math.min(totalFrames()-1,frameIndexAt(row.media_landing_s+.5));
      scrub.value=row.apex_frame??Math.round((row.takeoff_frame+row.landing_frame)/2);
  }
  function draft(){
    if(busy||!dlg.open||file)return;
    const classic=theme==='classic';
    for(const id of ['hlName','hlRatios','hlRatioTitle'])$(id).hidden=classic;
    for(const b of dlg.querySelectorAll('[data-theme-id]'))b.setAttribute('aria-pressed',b.dataset.themeId===theme);
    for(const b of dlg.querySelectorAll('[data-ratio]'))b.setAttribute('aria-pressed',b.dataset.ratio===ratio);
    const picks=selected();
    const row=picks.includes(draftRow)?draftRow:picks[0];
    if(hearing && hearing.row!==row)stopListen();
    if(!hearing)showSound(row);
    $('hlPrev').hidden=$('hlNext').hidden=picks.length<2;
    canvas.hidden=scrub.hidden=!row;
    $('clipCaption').textContent=row?'正在读取画面…':'选择跳次后预览';
    if(!row){draftRow=null;return}
    if(row!==draftRow){
      draftRow=row;
      setDraftFrame(row);
    }
    if(!draftVideo.videoWidth)return;
    const i=+scrub.value,target=Math.min(draftVideo.duration-.001,mediaTimeAt(i+.5));
    if(Math.abs(target-draftVideo.currentTime)>.001 && requested!==target){
      requested=target;draftVideo.currentTime=target;return;
    }
    if(draftVideo.seeking||draftVideo.readyState<2)return;
    requested=null;
    if(Math.abs(mediaIndexAt(draftVideo.currentTime)-(i+.5))>.51){
      canvas.hidden=true;$('clipCaption').textContent='无法定位预览帧，请拖动重试';return;
    }
    sizeCanvas(draftVideo);
    paint(draftVideo,row,mediaTimeAt(i)+1e-6,$('clipMarks').checked&&events(row).find(m=>m[0]===i));
    $('clipCaption').textContent='第 '+row.index+' 跳 · '+i+' 帧 · 拖动预览';
  }
  function cycle(delta){
    const list=selected(),next=list[(list.indexOf(draftRow)+delta+list.length)%list.length];
    if(!next)return;
    draftRow=next;
    setDraftFrame(next);
    draft();
  }
  $('hlPrev').onclick=()=>cycle(-1);
  $('hlNext').onclick=()=>cycle(1);
  draftVideo.onloadedmetadata=draftVideo.onseeked=draftVideo.onloadeddata=draft;
  draftVideo.onerror=()=>{if(!busy&&dlg.open)$('clipCaption').textContent='预览加载失败，可尝试直接生成'};
  $('hlThemes').onclick=e=>{if(e.target.dataset.themeId){theme=e.target.dataset.themeId;draft()}};
  $('hlRatios').onclick=e=>{if(e.target.dataset.ratio){ratio=e.target.dataset.ratio;draft()}};
  scrub.oninput=$('clipNick').oninput=draft;
  $('clipCopy').onclick=async()=>{
    const lines=selected().map(r=>'第 '+r.index+' 跳'+($('clipData').checked?' · '+score(r):''));
    const caption=[protocolLabel(currentProtocol()),...lines,'#RIMUP #跳跃训练'].join('\n');
    try{await navigator.clipboard.writeText(caption);note('配文已复制')}catch{note(caption)}
  };
  function highlight(row,frame,t,mark){
    const w=canvas.width,h=canvas.height,u=Math.min(w,h)/720;
    const [base,accent,title]=palettes[theme],clean=theme==='clean',game=theme==='game';
    const pad=40*u, data=$('clipData').checked,marks=$('clipMarks').checked;
    const label=(s,x,y,sz,color='#fff',max=w-pad*2,right=false,italic=false)=>{
      ctx.fillStyle=color;ctx.textAlign=right?'right':'left';ctx.textBaseline='middle';
      ctx.font=(italic?'italic ':'')+(theme==='lab'?'600 ':'900 ')+sz*u+'px '+(theme==='lab'?'monospace':'Arial, sans-serif');
      ctx.fillText(s,x,y,max);
    };
    const rect=(x,y,b,d,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,b,d)};
    const y=h*.81, end=w-pad;
    if(!clean){
      rect(0,0,w,6*u,accent);
      if(game)for(let i=0;i<5;i++)rect(pad+13*i*u,h*.086,8*u,6*u,accent);

    }
    label('RIMUP',pad,h*.052,37,accent,w*.26,false,true);
    label(name()||title,end,h*.052,27,'#fff',w*.53,true,game);
    const detail=protocolLabel(currentProtocol());
    label(detail+'   /   第 '+row.index+' 跳',pad,y,24,accent,w*.62);
    if(data&&top(row)&&(theme!=="lab"||frame>=row.landing_frame))label('本组最佳',end,y,24,accent,w*.27,true);
    if(data){
      if(theme==='lab' && frame<row.landing_frame){
        const elapsed=Math.max(0,Math.min(1,(t-mediaTimeAt(row.takeoff_frame))/Math.max(.001,mediaTimeAt(row.landing_frame)-mediaTimeAt(row.takeoff_frame))));
        label('— cm',pad,h*.895,58,'white',w*.49);
        label((isBoxMode()?'至落箱 ':'腾空 ')+Math.round(row.flight_time_ms*elapsed)+' ms',end,h*.89,30,accent,w*.4,true);
      }else{
      const valid=Number.isFinite(height(row));
      const value=valid?height(row).toFixed(1)+' cm':'待复核';
      if(game){
        ctx.save();ctx.translate(pad-6*u,h*.90);ctx.transform(1,0,-.2,1,0,0);
        rect(0,-h*.049,w*.51,h*.098,'#233d7b');ctx.restore();
      }
      const anim=Math.max(0,Math.min(1,(t-row.media_takeoff_s)/.16));
      label(value,pad,h*.897,(clean?67:81)+5*anim,row.eligible?'#fff':'#ffcf86',w*.49,false,!clean);
      label((isBoxMode()?'至落箱 ':'腾空 ')+row.flight_time_ms+' ms',end,h*.885,28,'#fff',w*.35,true);
      if(!row.eligible)label(valid?referenceLabel(row):'请核对标记',end,h*.935,23,'#ffcf86',w*.38,true);
      }
    }
    if(marks){
      const list=events(row);
      const cue=mark||list.filter(m=>t>=mediaTimeAt(m[0])&&t-mediaTimeAt(m[0])<.18).at(-1);
      const text=cue?.[1]||(frame<row.takeoff_frame?'准备':frame>=row.landing_frame?'完成':'腾空');
      if(theme==='lab' && !isBoxMode() && h>w){
        const a=mediaTimeAt(row.takeoff_frame),b=mediaTimeAt(row.landing_frame);
        const p=Math.max(0,Math.min(1,(t-a)/Math.max(.001,b-a)));
        const x=q=>w*(.47+.46*q),y=q=>h*(.764-.047*4*q*(1-q));
        rect(0,h*.709,w,h*.067,base);
        label(text,pad,h*.741,25,accent,w*.23);
        label('估算轨迹',w*.425,h*.741,17,'#adb7bb',w*.19,true);
        for(const [limit,color] of [[1,'#4a5456'],[p,accent]]){
          ctx.beginPath();ctx.moveTo(x(0),y(0));
          for(let j=1;j<=56;j++)ctx.lineTo(x(limit*j/56),y(limit*j/56));
          ctx.lineWidth=3*u;ctx.strokeStyle=color;ctx.stroke();
        }
        for(const q of [0,.5,1,p]){
          ctx.fillStyle=q<=p?accent:'#869191';ctx.beginPath();ctx.arc(x(q),y(q),(q===p?6:3)*u,0,Math.PI*2);ctx.fill();
        }
        return;
      }
      const right=w*.56;
      rect(0,h*.709,w,h*.058,base);
      label(text,pad,h*.738,24,accent,w*.46);
      const progress=i=>Math.max(0,Math.min(1,(mediaTimeAt(i)-row.media_takeoff_s)/(row.media_landing_s-row.media_takeoff_s)));
      const x=i=>right+(end-right)*progress(i);
      rect(right,h*.738,end-right,3*u,'#647079');
      rect(right,h*.738,x(frame)-right,3*u,accent);
      for(const [i] of list){
        ctx.fillStyle=i<=frame?accent:'#899095';ctx.beginPath();ctx.arc(x(i),h*.738,cue?.[0]===i?9*u:5*u,0,Math.PI*2);ctx.fill();
      }
    }
  }
  function paint(source,row,t,mark){
    const w=canvas.width,h=canvas.height,u=Math.round(Math.min(w*.05,h*.057)),bar=2*u;
    const frame=mark?mark[0]:frameIndexAt(t);
    const classic=theme==='classic';
    const [bg,lime]=palettes[theme]||['#101511','#d4f564'];
    ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    ctx.save();
    if(!classic){
      const bottom=$('clipMarks').checked ? .709 : .768;
      const scale=Math.min(w/source.videoWidth,h*(bottom-.105)/source.videoHeight);
      const dw=scale*source.videoWidth,dh=scale*source.videoHeight;
      ctx.translate((w-dw)/2,(h*(.105+bottom)-dh)/2);
      ctx.scale(dw/w,dh/(h-2*bar));
      ctx.translate(0,-bar);
    }
    ctx.drawImage(source,0,bar,w,h-2*bar);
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
    if(classic)text('RIMUP   /   第 '+row.index+' 跳',u*.6,u,.76,lime);
    if(classic&&$('clipData').checked)text(score(row),w-u*.6,u,.91,row.eligible?'white':'#ffd187',true);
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
    ctx.restore();
    if(!classic)return highlight(row,frame,t,mark);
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
  const hz=48000;
  const aac={codec:'mp4a.40.2',numberOfChannels:2,sampleRate:hz,bitrate:160000};
  // Approved 04B mix, mono PCM16 at 24 kHz. Keep the 125 ms ratchet lead.
  // Embedded so local files and offline exports never rely on speech services.
  let samples04;
  function load04(){
    if(samples04)return samples04;
    samples04=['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4//8/xAAIQArADAALAAhABIA/v/s/9n/zP/C/8D/w//N/93/7v8EABUAJAAvAC8ALAAfAAwA9v/c/8D/qf+W/4j/gv+D/4v/mv+v/8j/4//8/xQAKgA8AEcASgBJAEEANgAlABMAAADv/+L/2//X/9n/4P/r//v/DAAdAC0AOgBBAEcARAA9ADMAJAAVAAYA+f/v/+j/6f/o/+3/9/8BAAsAGQAmAC4ANAA4ADcANAAvACcAHQATAAgA/v/0/+v/4//c/9X/z//M/8n/xv/F/8T/xv/J/83/1P/c/+b/8P/6/wMACwAQABIAEQAMAAEA+f/s/9z/0P/F/73/uv+7/8L/0P/h//f/DQAkADoATQBZAF0AWwBQAD4AJwAMAPH/1v+//63/pf+i/6r/t//M/+X/AAAcADYATQBdAGgAawBpAGAAUwBDADIAIgATAAcA/v/8//v//v8DAAoAEQAXABwAHwAhAB0AGQASAAwAAwD8//j/9P/z//T/9f/3//n//P/9//3//f/5//b/8v/t/+n/5v/k/+L/5P/l/+j/6P/o/+n/6P/n/+P/3//a/9n/1//X/9r/3f/k/+r/8//6////AwAFAAMAAgD8//b/7v/o/+P/3//h/+X/7f/6/wkAGwAsADwASQBQAFQATgBDADMAHAAFAOv/1f/E/7j/tP+5/8b/2//2/xMANABRAGkAewCGAIYAfQBqAE8AMAANAOr/yf+v/5r/jv+N/5b/pv++/9r/+f8XADQASQBZAF0AWgBNADgAHQD//+L/xf+s/5n/jf+L/4//mf+o/7v/zv/i//L/AAAJAA8AEQAPAAwABwAFAAQAAgAEAAgADQARABUAGAAZABUAEAAIAP3/8v/n/97/1f/Q/9H/1//e/+r/9/8IABgAKAA3AEAASABNAE4ATABHAD8AOQAwACkAIgAaABYAEgAOAAsACQAGAAQAAAD9//n/9P/x//D/7//x//T/+v8BAAkAEQAZACEAJgAoACgAJAAdABMABgD5/+r/3P/P/8P/u/+4/7T/s/+2/7n/wP/E/8v/0f/V/9n/3f/h/+X/6v/v//X//P8CAAgAEAAYAB8AJAAnACkAKAAlACAAGgASAAkAAQD6//T/8P/t/+//8//4////BwARABsAIgAqADAAMgAzADEALAApACQAHwAZABUAEwASABIAFQAYABsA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LAAtAC4ALwAtAC0ALgAtACsAKAAlACMAIgAhAB0AGAAVABAADwAMAAkABAAAAP3/+v/4//f/9P/x/+7/7P/s/+r/6P/m/+X/5P/l/+T/4//j/+T/5f/l/+X/5v/n/+n/6f/r/+3/7//y//P/8v/1//j/+//+//7//v///wIABQAHAAcABwAIAAoADAAOABAAEQARABIAEwAVABYAFwAYABgAGQAaABsAGwAcABwAHQAcABsAGwAbABsAGQAXABUAFQAVABMAEAAOAAwACgAIAAYAAwABAP//+//3//P/8f/v/+z/6f/l/+L/4f/e/9z/2f/X/9b/1f/U/9L/0f/S/9P/0//U/9b/2P/a/9v/3f/g/+T/6P/r/+7/8v/2//v///8DAAcADAAQABUAGQAcACAAIgAmACkALQAvAC8ALwAvADEAMwAyADAALQAqACgAJgAjACAAHAAXABIADgAKAAcAAwD+//n/9P/w/+3/6v/m/+L/3//d/9z/2//Z/9j/2P/Y/9n/2v/b/9z/3v/g/+L/5v/p/+z/7//y//X/+f/+/wEABAAGAAkADAAOABEAEwAVABYAFwAZABoAGgAaABkAGAAYABcAFQATABEADgAMAAoABwAEAAIA///8//n/9//1//P/8P/u/+z/6//r/+r/6f/p/+n/6v/r/+z/7f/u//D/8v/z//X/+P/7//3///8CAAUACAAKAAwADgAQABIAFQAWABcAGAAZABoAGwAbABsAGwAaABkAGAAXABUAFAARAA8ADQALAAkABwAEAAEA///+//z/+f/3//X/8//y//H/7//u/+3/7P/s/+v/7P/s/+v/6//r/+z/7f/u/+7/7//x//L/9P/2//f/+P/6//v//f/+////AAABAAMABAAFAAYABwAIAAkACgALAAsACwAMAAwADAANAA0ADgAOAA0ADQANAA4ADQAMAAsACgAKAAoACAAGAAUABAADAAMAAQAAAP7//v/8//v/+//5//j/9v/2//X/9v/1//T/8//y//P/9P/0//P/8//z//T/9f/1//b/9v/4//n/+f/7//z//f/+//7///8AAAEAAQAAAAAAAQADAAQABAADAAMABAAFAAUABQAFAAQABAAFAAUABQAFAAUABAAEAAUABQAFAAQAAwACAAIAAgACAAEAAAAAAAAAAAAAAAAA///+//7//v/+//7//f/9//3//v///////v/+//7///8AAAAAAAAAAAAAAQABAAEAAQABAAEAAQACAAMAAwACAAIAAgACAAIAAQABAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQABAAAAAAAAAAEAAgABAAEAAQABAAEAAQAAAP////////////////////8AAP/////////////+////////////////////AAAAAAAAAAAAAAAAAQACAAIAAgACAAIAAgADAAMABAADAAMAAwAEAAQABAADAAIAAwACAAIAAwACAAIAAQABAAEAAgABAAEAAQABAAEAAAABAP///v/+//7//v/+//7//v/9//3//f/+//3//f/9//z//f/9//7//f/+//3//v////7////+/////////wAA//8AAAAAAAABAAEAAQABAAIAAQABAAIAAgABAAEAAQABAAEAAgABAAEAAQAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAD/////AAAAAAAA////////AAAAAP//AAAAAP//AAABAAAAAAAAAAAAAAAAAAAAAAAAAP//////////AAAAAAAAAAAAAAAA/////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAEAAQAAAAEAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'].map(encoded=>{
      const bytes=atob(encoded);
      return Float32Array.from({length:bytes.length/2},(_,i)=>{
        const v=bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1);
        return (v>=32768?v-65536:v)/32768;
      });
    });
    return samples04;
  }
  function timer(row,start,length){
    const out=new Float32Array(length);
    if(!$('clipBeeps').checked)return out;
    const [up,down]=load04();
    const a=mediaTimeAt(row.takeoff_frame)-start,b=mediaTimeAt(row.landing_frame)-start;
    function place(pcm,time,speed){
      const pos=Math.round((time-.125/speed)*hz);
      const n=Math.floor(pcm.length*2/speed);
      for(let j=Math.max(0,-pos);j<n&&j+pos<length;j++){
        const f=j*speed/2,i=Math.floor(f),k=j+pos;
        const fade=Math.min(1,j/144,(n-j)/240,k/96,(length-k)/240);
        out[k]+=fade*(pcm[i]+((pcm[i+1]||0)-pcm[i])*(f-i));
      }
    }
    // The first 120 ms contains the ratchet only. Keep both event clocks fixed.
    place(b-a<.60-1e-6 ? up.subarray(0,2880) : up,a,1);
    place(down,b,1);
    return out;
  }
  let hearing=null;
  const listen=$('clipListen'),hint=$('audioHint');
  function showSound(row){
    const original=$('clipOriginal').checked,cues=$('clipBeeps').checked;
    listen.disabled=!row||!(original||cues);
    const mode=!cues?'':mediaTimeAt(row.landing_frame)-mediaTimeAt(row.takeoff_frame)<.60-1e-6?'机械起跳 · 落地报点':'双报点';
    hint.textContent=!row?'请先选择跳次':!original&&!cues?'将导出静音视频':'第 '+row.index+' 跳 · '+[original?'原声':'',mode].filter(Boolean).join(' + ');
  }
  function stopListen(){
    const old=hearing;
    hearing=null;
    if(old)old.ac.close().catch(()=>{});
    listen.textContent='▶ 试听本跳';
    showSound(draftRow);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&hearing)stopListen()});
  listen.onclick=async()=>{
    if(hearing){stopListen();return}
    const row=draftRow;
    if(!row||busy)return;
    let ac;
    const orig=$('clipOriginal').checked,cues=$('clipBeeps').checked;
    try{
      ac=new (window.AudioContext||window.webkitAudioContext)();
      hearing={ac,row};
      listen.textContent='■ 停止试听';
      const start=Math.max(0,row.media_takeoff_s-.5);
      const end=Math.min(video.duration,mediaTimeAt(row.landing_frame+1)+.5);
      const len=Math.round((end-start)*hz);
      if(!(len>0&&len<=hz*30))throw Error('所选区间过长或无效，无法试听');
      await ac.resume();
      if(hearing?.ac!==ac)return;
      let src;
      if(orig){
        const input=clipOriginal||currentFile;
        if(!input||input.size>128*1024*1024||video.duration>120)throw Error('长视频请关闭原声试听提示，或生成后试听完整混音');
        hint.textContent='正在读取原声…';
        const decoder=new OfflineAudioContext(2,1,hz);
        src=await decoder.decodeAudioData(await input.arrayBuffer()).catch(()=>null);
        if(hearing?.ac!==ac)return;
        if(!src&&!cues)throw Error('未能读取原声，请检查原片音轨');
      }
      const fx=timer(row,start,len),buf=ac.createBuffer(2,len,hz);
      for(let c=0;c<2;c++){
        const raw=src?.getChannelData(Math.min(c,src.numberOfChannels-1)),out=buf.getChannelData(c);
        const offset=Math.round(start*hz);
        for(let j=0;j<len;j++)out[j]=mixSample(raw?.[offset+j]||0,fx[j]);
      }
      const node=ac.createBufferSource();node.buffer=buf;node.connect(ac.destination);
      node.onended=()=>{if(hearing?.ac===ac)stopListen()};
      hint.textContent=orig&&!src?'原声无法读取，仅播放提示音':'正在试听第 '+row.index+' 跳';
      node.start();
    }catch(e){
      if(ac&&hearing?.ac!==ac)return;
      stopListen();hint.textContent=e.message||'试听失败，请重试';
    }
  };
  function mixSample(sample,fx){
    return Math.max(-1,Math.min(1,sample+.85*fx*(1-Math.abs(sample))));
  }
  async function audioTrack(v,list,rate,source){
    let failure,desc,videoFrames=0,pos=0;
    const frames=[],enc=new AudioEncoder({error:e=>failure=e,output(chunk,meta){
      desc??=meta.decoderConfig?.description;
      const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
      frames.push({data,ts:chunk.timestamp});
    }});
    try{
      enc.configure(aac);
      for(const row of list){
        const start=Math.max(0,row.media_takeoff_s-.5);
        const end=Math.min(v.duration,mediaTimeAt(row.landing_frame+1)+.5);
        videoFrames+=Math.max(1,Math.round((end-start)*rate));
        // Round cumulative boundaries so the last jump stays aligned even in long sets.
        const len=Math.round(videoFrames*hz/rate)-pos;
        const fx=timer(row,start,len),base=Math.round(start*hz);
        for(let i=0;i<len;i+=1024){
          if(abort||failure)throw failure||Error(abort);
          const n=Math.min(len-i,1024),pcm=new Float32Array(n*2);
          for(let c=0;c<2;c++){
            const ch=source?.getChannelData(Math.min(c,source.numberOfChannels-1));
            for(let j=0;j<n;j++){
              const sample=ch?.[base+i+j]||0;
              pcm[c*n+j]=mixSample(sample,fx[i+j]);
            }
          }
          const block=new AudioData({format:'f32-planar',sampleRate:hz,numberOfChannels:2,
            numberOfFrames:n,timestamp:Math.round(pos*1e6/hz),data:pcm});
          try{enc.encode(block)}finally{block.close()}
          pos+=n;
          if(enc.encodeQueueSize>40)await until(()=>failure||enc.encodeQueueSize<20);
        }
      }
      await enc.flush();
      if(failure)throw failure;
      if(!frames.length)throw Error('音频编码没有输出');
      return {frames,desc:new Uint8Array(desc||[0x11,0x90]),delay:Math.max(0,Math.round(-frames[0].ts*hz/1e6))};
    }finally{if(enc.state!=='closed')enc.close()}
  }
  // Separate contiguous AVC and optional AAC chunks.
  function packVideo(samples,config,w,h,rate,sound){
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
    const mvhd=full('mvhd',clock,int(65536),word(256),zeros(10),identity,zeros(24),int(sound?3:2));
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
    const videoBytes=new Blob(samples.map(s=>s.data));
    const tracks=[box('trak',tkhd,box('mdia',mdhd,hdlr,minf))],payload=[videoBytes];
    if(sound){
      const {frames,desc,delay}=sound,count=frames.length;
      const descriptor=(tag,body)=>new Blob([bytes(tag,body.size),body]);
      const dec=descriptor(4,new Blob([bytes(0x40,0x15,0,8,0),int(320000),int(aac.bitrate),
        descriptor(5,new Blob([desc]))]));
      const esds=full('esds',descriptor(3,new Blob([word(2),bytes(0),dec,bytes(6,1,2)])));
      const mp4a=box('mp4a',zeros(6),word(1),zeros(8),word(2),word(16),zeros(4),int(hz<<16),esds);
      const table=box('stbl',full('stsd',int(1),mp4a),full('stts',int(1),int(count),int(1024)),
        full('stsc',int(1),int(1),int(count),int(1)),
        full('stsz',int(0),int(count),new Blob(frames.map(f=>int(f.data.length)))),
        full('stco',int(1),int(ftyp.size+8+videoBytes.size)));
      const audioHeader=box('tkhd',int(7),zeros(8),int(2),int(0),int(n*1000),zeros(12),word(256),word(0),identity,zeros(8));
      const edit=box('edts',full('elst',int(1),int(n*1000),int(delay),int(65536)));
      tracks.push(box('trak',audioHeader,edit,box('mdia',
        full('mdhd',zeros(8),int(hz),int(count*1024),word(0x55c4),word(0)),
        full('hdlr',int(0),str('soun'),zeros(12),str('Audio'),bytes(0)),
        box('minf',full('smhd',zeros(4)),dinf,table))));
      payload.push(new Blob(frames.map(f=>f.data)));
    }
    return [ftyp,box('mdat',...payload),box('moov',mvhd,...tracks)];
  }

  async function encodeClips(v,list,seek,config,sound){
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
      return packVideo(samples,description,canvas.width,canvas.height,rate,sound);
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
    stopListen();busy=true;abort='';$('hlDraft').hidden=true;dlg.scrollTop=0;
    $('clipClose').textContent='取消';$('clipOptions').hidden=$('clipRun').hidden=true;
    note('准备画面…');
    const v=document.createElement('video');
    v.playsInline=true;v.muted=true;v.preload='auto';v.src=src;
    v.style.cssText='position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
    dlg.appendChild(v);
    let stream,rec,stopped=false,ac,mix,buffer,liveSource,warning='',sound;
    const original=$('clipOriginal').checked,beeps=$('clipBeeps').checked,withAudio=original||beeps;
    const input=clipOriginal||currentFile;
    try{
      if(withAudio){
        ac=new (window.AudioContext||window.webkitAudioContext)();
        ac.resume().catch(()=>{});
      }
      await until(()=>v.readyState>=2);
      sizeCanvas(v);canvas.hidden=false;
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
      if(original){
        note('正在读取原片声音…');
        if(input.size<=128*1024*1024 && v.duration<=120){
          try{
            const decoder=new OfflineAudioContext(2,1,hz);
            buffer=await decoder.decodeAudioData(await input.arrayBuffer());
          }catch{
            if(!isTranscoded&&(v.audioTracks?.length||v.webkitAudioDecodedByteCount>0||v.mozHasAudio))offline=false;
            else warning='原片无音轨或原声解码失败，成片未确认保留原声。';
          }
        }else offline=false;
      }
      if(abort)throw Error(abort);
      if(offline&&(buffer||beeps)){
        try{
          if(!window.AudioEncoder||!window.AudioData||!(await AudioEncoder.isConfigSupported(aac)).supported)offline=false;
          else sound=await audioTrack(v,list,config.framerate,buffer);
        }catch(e){
          if(abort)throw e;
          console.warn('AAC unavailable, switching to live recording',e);offline=false;
        }
      }
      if(offline){
        chunks=await encodeClips(v,list,seek,config,sound);
        if(currentFile==null||src!==(video.currentSrc||video.src))throw Error('原片已更换，请重新选择。');
      }else{
        stream=canvas.captureStream();
        if(!window.MediaRecorder)throw Error('此浏览器不支持带声录制，请更换浏览器或关闭声音');
        if(withAudio){
          if(ac.state!=='running')await Promise.race([ac.resume(),wait(3000)]);
          if(ac.state!=='running')throw Error('无法启动音频，请重新点击生成');
          const destination=ac.createMediaStreamDestination();
          stream.addTrack(destination.stream.getAudioTracks()[0]);
          mix=ac.createGain();
          // Reserve headroom for simultaneous speech, transients and field audio.
          mix.gain.value=beeps ? .68 : 1;
          mix.connect(destination);
          if(original&&!buffer){
            if(isTranscoded)throw Error('转码原片过大或无法解码原声，请先裁剪原片或关闭原声');
            liveSource=ac.createMediaElementSource(v);liveSource.connect(mix);v.muted=false;
          }
          mime=['video/mp4;codecs=avc1.42E028,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
          if(!mime)throw Error('浏览器不支持带声导出');
        }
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
          else if(rec.state==='paused')rec.resume();
          const annotate=$('clipMarks').checked;
          const cues=annotate?events(r):[];
          const stop=end;
            if(v.currentTime<stop&&!v.ended){
              const playing=v.play();let started=false;
              playing.then(()=>started=true,()=>abort='浏览器阻止播放，请重新生成。');
              await until(()=>started);
              const playingAudio=[];
              if(mix){
                const start=v.currentTime,duration=Math.max(.001,end-start);
                const add=(decoded,offset)=>{
                  const node=ac.createBufferSource();node.buffer=decoded;node.connect(mix);
                  node.start(ac.currentTime,offset,duration);playingAudio.push(node);
                };
                if(buffer)add(buffer,start);
                if(beeps){
                  const fx=ac.createBuffer(1,Math.ceil(duration*hz),hz);
                  fx.copyToChannel(timer(r,start,fx.length),0);add(fx,0);
                }
              }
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
                for(const node of playingAudio)node.stop();
                if(n+1<list.length&&rec.state==='recording')rec.pause();
              }
              v.pause();
            }
          if(currentFile==null||src!==(video.currentSrc||video.src))throw Error('原片已更换，请重新选择。');
        }
        rec.stop();await until(()=>stopped);
        if(!chunks.length)throw Error('浏览器没有生成视频，请更换浏览器。');
      }
      const mp4=offline||mime.includes('mp4'),ext=mp4?'mp4':'webm';
      file=new File(chunks,'RIMUP-'+theme+'-'+Date.now()+'.'+ext,{type:'video/'+ext});
      url=URL.createObjectURL(file);preview.src=url;preview.hidden=false;dlg.scrollTop=0;
      $('clipDownload').href=url;$('clipDownload').download=file.name;
      $('clipShare').hidden=true;
      try{$('clipShare').hidden=!navigator.canShare?.({files:[file]})}catch{}
      $('clipDone').hidden=false;
      note('已生成 '+list.length+' 跳 · '+ext.toUpperCase()+' · '+(file.size<1048576?Math.ceil(file.size/1024)+' KB':(file.size/1048576).toFixed(1)+' MB')+'。'+warning+((sound||mix)?'请试听后保存。':'无声视频。'));
    }catch(err){reset();note(err.message||'视频生成失败，请重试。')}
    finally{
      if(rec&&rec.state!=='inactive')rec.stop();
      liveSource?.disconnect();ac?.close().catch(()=>{});
      stream?.getTracks().forEach(t=>t.stop());
      v.pause();v.removeAttribute('src');v.load();v.remove();
      canvas.hidden=true;busy=false;if(!file)draft();$('clipClose').textContent='×';
    }
  };
})();
