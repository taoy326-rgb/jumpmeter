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
      <div class="hlPicks" id="hlThemes"><button data-theme-id="neon">荧光</button><button data-theme-id="game">比赛日</button><button data-theme-id="lab">实验室</button><button data-theme-id="clean">极简</button><button data-theme-id="classic">测量版</button></div>
      <b id="hlRatioTitle">画面比例</b><div class="hlPicks" id="hlRatios"><button data-ratio="9:16">9:16</button><button data-ratio="1:1">1:1</button><button data-ratio="16:9">16:9</button><button data-ratio="original">原比例</button></div>
      <label id="hlName">出镜昵称<input id="clipNick" maxlength="18" autocomplete="off" placeholder="选填，默认匿名"></label>
      <div class="clipTop"><b>选择跳次</b><button id="clipAll">全选</button></div>
      <div id="clipList"></div>
      <p>每跳前后各保留 0.5 秒。原声可能包含现场对话，分享前请试听。</p>
      <b>声音</b><div class="clipGrid">
      <label><input checked type="checkbox" id="clipOriginal"> 保留原声</label>
      <label><input checked type="checkbox" id="clipBeeps"> 计时音效</label></div>
      <p>起跳上扬音 · 腾空每 0.1 秒滴答 · 落地低音。只想保留现场声音可关闭计时音效。</p>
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
  let theme='neon',ratio='9:16',best=[],draftRow=null;
  const draftVideo=document.createElement('video'),scrub=$('clipScrub');
  draftVideo.muted=true;draftVideo.playsInline=true;draftVideo.preload='auto';
  const palettes={
    neon:['#0b100f','#dbff46','NEON'],
    game:['#101d46','#ff8544','GAME DAY'],
    lab:['#10161c','#83e3ff','PRO LAB'],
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
      if(theme==='lab')for(let i=0;i<=20;i++)rect(w-18*u,h*(.15+i*.028),i%5?6*u:14*u,2*u,accent);
    }
    label('RIMUP',pad,h*.052,37,accent,w*.26,false,true);
    label(name()||title,end,h*.052,27,'#fff',w*.53,true,game);
    const detail=protocolLabel(currentProtocol());
    label(detail+'   /   第 '+row.index+' 跳',pad,y,24,accent,w*.62);
    if(data&&top(row))label('本组最佳',end,y,24,accent,w*.27,true);
    if(data){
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
    if(marks){
      const list=events(row);
      const cue=mark||list.filter(m=>t>=mediaTimeAt(m[0])&&t-mediaTimeAt(m[0])<.18).at(-1);
      const text=cue?.[1]||(frame<row.takeoff_frame?'准备':frame>=row.landing_frame?'完成':'腾空');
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
  // Generate short non-musical timer cues in the source media clock.
  function timer(row,start,length){
    const out=new Float32Array(length);
    if(!$('clipBeeps').checked)return out;
    const a=mediaTimeAt(row.takeoff_frame)-start,b=mediaTimeAt(row.landing_frame)-start;
    function pulse(at,freq,end,duration,level){
      const offset=Math.round(at*hz),n=Math.round(duration*hz);
      for(let i=0;i<n&&offset+i<length;i++){
        const t=i/hz;
        if(offset+i>=0)out[offset+i]+=level*Math.min(1,i/90)*Math.pow(1-i/n,2)*
          Math.sin(2*Math.PI*t*(freq+(end-freq)*i/(2*n)));
      }
    }
    pulse(a,770,1510,Math.min(.093,b-a),.22);
    for(let i=1;a+i*.1<b-.04;i++)pulse(a+i*.1,i%2?1630:1250,950,.024,.12);
    pulse(b,580,230,.135,.26);
    return out;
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
              pcm[c*n+j]=Math.max(-1,Math.min(1,sample+fx[i+j]*(1-Math.abs(sample))));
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
    busy=true;abort='';$('hlDraft').hidden=true;dlg.scrollTop=0;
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
          mix=ac.createMediaStreamDestination();
          stream.addTrack(mix.stream.getAudioTracks()[0]);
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
