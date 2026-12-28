'use strict';
// Pure calculations shared by the session UI and JSON report.
function setMetrics(rows){
  const heights=rows.filter(r=>r.valid!==false&&r.eligible===true&&Number.isFinite(r.jump_height_cm)&&r.jump_height_cm>0).map(r=>r.jump_height_cm);
  const n=heights.length;
  const mean=heights.reduce((sum,v)=>sum+v,0)/n;
  const sd=n>=3?Math.sqrt(heights.reduce((sum,v)=>sum+(v-mean)**2,0)/(n-1)):null;
  return {n,sample_sd_cm:sd===null?null:+sd.toFixed(2),cv_percent:sd===null?null:+(100*sd/mean).toFixed(1)};
}
function readDuel(hash){
  if(typeof hash!=='string'||hash.length>72)return null;
  const match=/^#jm1:([A-Z]+):(standing|approach|drop|repeat):(both|left|right):(fixed|swing):([1-9][0-9]{0,3})$/.exec(hash);
  if(!match||Number(match[5])>2500)return null;
  const [,type,start,leg,arms,value]=match;
  const validate=typeof module==='undefined'?validProtocol:require('./protocol.js').validProtocol;
  const p=validate({type,start,leg,arms,definition:'flight'},'vertical_jump');
  return p?{p,cm:Number(value)/10}:null;
}
if(typeof module!=='undefined')module.exports={setMetrics,readDuel};
if(typeof document!=='undefined')(()=>{
  const art=new Image();
  art.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="420" height="520" viewBox="0 0 420 520">
<defs>
  <pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#d6fa68"/></pattern>
  <g id="ath" fill="#101915">
    <!-- Rear hand, forearm and shoulder -->
    <path d="M188 173Q178 178 156 150L116 103Q109 96 108 85L91 38L81 29L77 18L78 13L84 23L80 7Q81 4 84 8L91 21L88 4Q90 1 92 6L98 21L100 9Q102 7 103 12L104 28L110 20Q115 17 113 23L108 38Q110 50 123 67L132 87L163 113L189 130Z"/>
    <!-- Rear leg, sock and running shoe -->
    <path d="M183 239Q172 274 167 299L160 335Q157 350 151 355Q141 367 135 392L110 456L94 464L107 477L135 468Q145 443 167 409Q189 383 198 361L205 338L229 287Z"/>
    <path d="M115 449L133 459L138 474L135 481L117 482L89 503Q71 514 58 506L56 500Q60 494 76 488L98 458Z"/>
    <!-- Forward thigh, lifted knee and trailing foot -->
    <path d="M216 252Q245 234 286 227L318 223Q340 221 343 241L346 260Q351 277 344 312L339 370L347 382L327 385Q316 379 316 362L312 325Q300 303 306 268L272 295Q246 314 216 318L200 288Z"/>
    <path d="M315 360L338 367Q340 378 354 383L377 399Q383 406 376 413Q365 416 343 403L326 395L309 390Q304 378 315 360Z"/>
    <!-- Head in profile -->
    <path d="M181 92L175 79L179 74L179 68L187 61L193 62L200 58L216 61L224 69L224 76L228 83L235 89L230 92L230 98L226 100L225 108Q223 112 211 111L212 126L180 133L187 110Z"/>
    <!-- Vest and split shorts -->
    <path d="M188 107L201 128L212 117Q227 108 241 121L260 154L246 184Q238 215 241 232L250 240L236 255L184 246L166 254L173 224Q156 200 153 173L149 153Q157 133 174 120Z"/>
    <path d="M173 239Q205 231 240 236L277 225L289 256L298 279L244 318L229 309L218 326L157 302L163 273Z"/>
    <!-- Near arm -->
    <path d="M213 127Q221 114 240 110L285 79L312 35L315 21L323 10L325 13L323 23L338 7Q343 5 341 10L332 24L347 13Q351 12 350 16L335 31L349 25Q353 25 350 29L336 40L347 38Q349 41 344 43L326 50L309 95Q302 106 289 113L254 148Q233 173 216 158Z"/>
  </g>
</defs>
<g stroke="#15271b" opacity=".26" fill="none"><circle cx="219" cy="243" r="175"/><circle cx="219" cy="243" r="141" stroke-dasharray="2 8"/><path d="M14 243H408M219 17V482" stroke-dasharray="3 6"/><path d="M384 61V484M377 61H391M377 484H391M375 243H393"/></g>
<g stroke="#193122" stroke-width="2" opacity=".45"><path d="M11 383L109 225M19 402L152 188M69 492L134 387M252 445L295 375M247 478L303 387M294 434L305 416"/></g>
<use href="#ath" transform="translate(-72 93)" opacity=".09"/><use href="#ath" transform="translate(-37 48)" opacity=".16"/><use href="#ath"/>
<g fill="#405046"><path d="M181 79L188 69L207 63L214 65L198 71ZM227 117L242 115L274 91L262 108L232 131L218 151ZM303 80L316 45L322 48L308 83L292 99Z"/>
<path d="M176 123L178 153L191 196L180 181L160 154ZM188 215L236 186L202 217L226 213L175 233ZM186 245L218 245L166 283ZM215 315L196 302L240 266L220 295Z"/>
<path d="M272 298L309 263L314 272L309 287L307 271ZM321 282L336 246L341 265L328 327ZM168 362L194 348L167 390L151 407ZM103 476L82 495L114 482Z"/></g>
<path fill="url(#dots)" d="M158 161L185 203L204 216L175 224ZM229 253L272 230L276 242L217 283ZM330 258L339 274L325 331ZM176 362L148 406L155 370Z"/>
<g stroke="#dcff60" stroke-width="3" fill="none"><path d="M156 150L178 222L170 236L215 232M211 121L205 141Q204 171 235 165L253 154M160 295L212 316L226 294L242 310L294 273M315 344L338 349M111 436L136 447M62 502Q78 504 102 486L135 473M310 385L330 391L375 411"/></g>
<path d="M199 106L209 118L190 111L187 90Z" fill="#536044"/>
<g fill="#d6fa68" font-family="Arial,sans-serif" font-weight="900" font-style="italic" font-size="28" transform="rotate(-14 210 185)"><text x="195" y="194">01</text></g>
<g stroke="#141c12" fill="none" stroke-width="2"><path d="M366 61H263M362 484H158" stroke-dasharray="4 7"/><path d="M376 71L384 61L392 71M376 474L384 484L392 474"/></g></svg>`);
  document.documentElement.style.setProperty('--jm-art','url("'+art.src+'")');
  const fixed=n=>n.toFixed(1);
  const sim=()=>{
    const t=+$('simTime').value/1000,h=x=>100*G*x*x/8;
    $('simHeight').textContent=fixed(h(t))+' cm';
    $('simMS').textContent=Math.round(t*1000)+' ms';
    $('simErr').textContent='60 fps 多算一帧　+'+fixed(h(t+1/60)-h(t))+' cm';
    $('simTime').style.setProperty('--fill',((t-.2)/.75)*100+'%');
  };
  $('simTime').oninput=sim;sim();

  const panel=$('jmSet'),target=$('jmTarget'),dlg=document.createElement('dialog');
  dlg.id='jmDialog';dlg.setAttribute('aria-labelledby','jmTitle');document.body.append(dlg);
  let duel=null,lastRows=[],blobUrl=null;
  const esc=escHtml;
  const good=r=>!!(r?.valid&&r.eligible&&Number.isFinite(r.jump_height_cm)&&r.jump_height_cm>0);
  const title=p=>protocolLabel(p);
  function banner(){
    target.hidden=!duel;
    if(!duel){target.replaceChildren();return}
    target.innerHTML='<span>好友挑战　<b>'+fixed(duel.cm)+' cm</b>　'+esc(title(duel.p))+'</span><button>退出挑战</button>';
    target.querySelector('button').onclick=()=>{duel=null;banner();renderSet(lastRows)};
  }
  function compare(r,p){
    if(!duel)return '';
    if(protocolKey(p)!==protocolKey(duel.p))return '<p>挑战项目不同，暂不比较。请核对测量设置。</p>';
    if(!good(r))return '<p>这一跳未计入挑战。</p>';
    const d=Math.round((r.jump_height_cm-duel.cm)*10)/10;
    const close=Number.isFinite(r.one_frame_uncertainty_cm)&&Math.abs(d)<=r.one_frame_uncertainty_cm;
    const delta=d===0?'读数相同':(d>0?'高于目标 ':'低于目标 ')+fixed(Math.abs(d))+' cm';
    return '<p class="jmCompare">挑战目标 '+fixed(duel.cm)+' cm · '+delta+'</p>'+
      (close?'<p>差值不超过单帧影响，建议先核对起落帧，再比较。</p>':'');
  }
  const contact=$('jmContact');
  function updateContact(r,p){
    contact.hidden=!r?.valid||!['DJ','POGO'].includes(p.type);
    if(contact.hidden)return;
    const m=r.reactive;
    $('jmClear').hidden=!m;
    $('jmTiming').textContent=m?'首次触地 #'+m.first_contact_frame+' · 触地约 '+m.contact_ms+' ms（'+m.min_ms+' – '+m.max_ms+' ms）'+
      (m.coarse?'。帧间范围过宽，请用更高帧率复测。':m.rsi_m_s==null?(p.type==='DJ'&&!r.rebound_confirmed?'。请确认这次反弹，再查看 RSI。':'。仅有效跳次计算 RSI，请检查成绩提示。'):' · RSI '+m.rsi_m_s.toFixed(2)+' m/s'):'未标记 · 暂不计算 RSI';
  }
  $('jmSeek').onclick=()=>{
    if(runningJob||transcoding||contact.hidden)return;
    const r=lastRows[sel];
    const frame=r.reactive?.first_contact_frame??Math.max(0,Math.floor(motionIndex(motionTime(r.takeoff_frame)-.3)));
    pauseReview();cancelStep();seekTo(frame).then(render);
    $('stage').scrollIntoView({block:'center'});
  };

  $('jmMark').onclick=()=>{
    if(runningJob||transcoding||contact.hidden)return;
    pauseReview();
    const j=jumps[sel],frame=curIdx();
    if(video.seeking||pendingFrame!=null){$('jmTiming').textContent='画面定位中，请稍后再标记。';return}
    if(!j||frame<1||frame>j.takeoff){
      $('jmTiming').textContent='请选择起跳前的首次触地帧，前一帧必须可见且脚未触地。';return
    }
    if(jumps.some(other=>other!==j&&other.takeoff!=null&&other.landing!=null&&other.landing>frame&&other.takeoff<j.takeoff)){
      $('jmTiming').textContent='触地区间与另一跳的腾空时间重叠，请核对两跳的帧号。';return
    }
    j.touchdown={frame,takeoff:j.takeoff,landing:j.landing,key:protocolKey(currentProtocol())};
    compute();
  };
  $('jmClear').onclick=()=>{if(!contact.hidden&&jumps[sel]){delete jumps[sel].touchdown;compute()}};
  function renderSet(rows){
    lastRows=rows;
    const r=rows[sel],p=currentProtocol();
    updateContact(r,p);
    panel.hidden=!r?.valid;
    if(panel.hidden){panel.replaceChildren();return}
    const ok=good(r),box=p.type==='BOX',a=r.phases,w=r.contact_window,stats=setMetrics(rows);
    const peak=rows.reduce((n,j)=>good(j)?Math.max(n,j.jump_height_cm):n,1);
    const bars=rows.map((j,i)=>`<button data-jump="${i}" aria-pressed="${i===sel}" aria-label="第 ${i+1} 跳 ${good(j)?fixed(j.jump_height_cm)+' 厘米':'未计入'}"><small>${good(j)?fixed(j.jump_height_cm):'—'}</small><i style="height:${good(j)?Math.max(3,42*j.jump_height_cm/peak):2}px"></i>${i+1}</button>`).join('');
    const entries=[];
    const add=(label,n,unit,d=1)=>{if(Number.isFinite(n))entries.push('<div><small>'+label+'</small><b>'+n.toFixed(d)+' '+unit+'</b></div>')};
    if(ok&&!box)add('等高起跳速度估算',r.equal_height_takeoff_speed_m_s,'m/s',2);
    if(r.reactive){
      add('触地时间估算',r.reactive.contact_ms,'ms');
      add('反应力量指数 RSI',r.reactive.rsi_m_s,'m/s',2);
    }
    if(ok&&box)add('上升时间',r.box_jump?.ascent_time_ms,'ms',0);
    add('单帧影响约',r.one_frame_uncertainty_cm,'cm');
    if(ok&&!box&&['CMJ','CMJA'].includes(p.type)){
      add('髋部下沉估算',a?.countermovement_depth_cm,'cm');
      if(a?.lowest_point_to_takeoff_s>0)add('髋最低至起跳',1000*a.lowest_point_to_takeoff_s,'ms',0);
    }
    if(ok&&!box)add('落地膝屈曲变化',r.knee_flexion_change_deg,'°',0);
    const marks=[['takeoff','起跳',r.takeoff_frame],['apex','估计顶点',r.apex_frame],['landing',box?'落箱':'落地',r.landing_frame]];
    const expanded=panel.querySelector('details')?.open;
    panel.innerHTML=`<div class="jmHeading">本组分析 <small>${stats.n} / ${rows.length} 计入</small></div>
      ${compare(r,p)}
      ${rows.length>1?'<div class="jmBars">'+bars+'</div>':''}
      ${stats.cv_percent!=null?'<p>组内变异系数 '+fixed(stats.cv_percent)+'% · 标准差 '+stats.sample_sd_cm.toFixed(2)+' cm</p>':''}
      <div class="jmMetrics">${entries.join('')}</div>
      <div class="jmFrames">${marks.map(([key,name,n])=>`<button data-mark="${key}" ${n==null?'disabled':''}>${name}<b>${n==null?'—':'#'+n}</b></button>`).join('')}</div>
      <details ${expanded?'open':''}><summary>如何理解这些估算？</summary>
      ${w?'<p>按当前起落帧，等高腾空法的帧间范围为 '+fixed(w.min_cm)+' – '+fixed(w.max_cm)+' cm。这里只考虑接触发生在相邻帧之间，未包含姿态及选帧偏差，也不是统计置信区间。</p>':''}
      <p>${box?'按上升时间估算重心升高，箱高不等于弹跳高度。':'起跳速度按 gT/2 推算，假设离地与落地时重心等高。屈膝落地可能高估速度。姿态修正后高度可能超出上述范围。膝屈曲变化为二维估算，正值表示落地时屈膝更多。'}</p>
      ${['DJ','POGO'].includes(p.type)?'<p>在视频下方标记起跳前首次触地，计算 RSI = 高度（米）÷ 触地时间（秒）。触地时间按两端相邻帧的中点估算。帧间范围的半宽超过估值的 20% 时不显示 RSI，这是本软件的保守筛选规则。</p>':''}
      <p>至少 3 个有效跳次才计算样本标准差和变异系数（标准差 ÷ 均值）。请确保动作和用力要求一致。</p></details>
      ${ok?'<button id="jmCard">生成成绩卡　↗</button>':'<p>参考值不参与组内统计和挑战。点击上方帧号复核。</p>'}`;
    const active=panel.querySelector('[aria-pressed=true]');
    if(active)active.parentNode.scrollLeft=active.offsetLeft-active.parentNode.clientWidth/2+active.offsetWidth/2;
  }
  panel.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||runningJob||transcoding)return;
    if(b.dataset.jump!=null)selectJump(+b.dataset.jump);
    if(b.dataset.mark){pauseReview();goMark(b.dataset.mark);$('stage').scrollIntoView({block:'center'})}
    if(b.id==='jmCard')card(lastRows[sel],currentProtocol());
  };
  window.jumpLab={render:renderSet};

  function show(name,content){
    pauseReview();
    dlg.innerHTML=`<div class="jmHeading"><h2 id="jmTitle">${name}</h2><button aria-label="关闭" id="jmClose">×</button></div>${content}<p role="status" id="jmMessage"></p>`;
    $('jmClose').onclick=()=>dlg.close();
    if(!dlg.open)dlg.showModal();
    dlg.scrollTop=0;
  }
  dlg.onclose=()=>{if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=null};
  function link(p,cm){
    const prefix=location.protocol==='file:'||['127.0.0.1','localhost','[::1]'].includes(location.hostname)?'https://taoy326-rgb.github.io/jumpmeter/':location.origin+location.pathname;
    return prefix+'#jm1:'+ [p.type,p.start,p.leg,p.arms,Math.round(cm*10)].join(':');
  }
  function challengeForm(p,cm){
    const url=link(p,cm);
    return `<div class="jmShare"><p>目标 ${fixed(cm)} cm · ${esc(title(p))}</p><input aria-label="挑战链接" readonly value="${esc(url)}"><button id="jmCopy">复制挑战链接</button>${navigator.share?'<button id="jmSend">发送邀请</button>':''}</div>
    <p>链接仅含目标和动作规则。双方各自在本机测量，不上传原片或身份资料，成绩由双方自行核对。</p>`;
  }
  function bindShare(){
    const field=dlg.querySelector('.jmShare input');
    $('jmCopy').onclick=async()=>{
      try{await navigator.clipboard.writeText(field.value);$('jmMessage').textContent='挑战链接已复制'}
      catch{field.focus();field.select();$('jmMessage').textContent='请手动复制选中的链接。'}
    };
    if($('jmSend'))$('jmSend').onclick=()=>navigator.share({title:'RIMUP 跃场 · 好友挑战',url:field.value}).catch(e=>{if(e.name!=='AbortError')$('jmMessage').textContent='请改用复制链接。'});
  }
  function invite(){
    show('发起好友挑战',`<form id="jmForm"><label>双脚原地纵跳<select id="jmType">${['CMJ','CMJA','SJ'].map(k=>'<option value="'+k+'">'+protocols[k][0]+'</option>').join('')}</select></label><p id="jmRule"></p><label>目标高度（cm）<input id="jmCM" type="number" required min="1" max="250" step="0.1" value="50" inputmode="decimal"></label><button class="jmPrimary">生成邀请</button></form>`);
    const type=$('jmType');
    type.onchange=()=>{$('jmRule').textContent=protocols[type.value][2]};type.onchange();
    $('jmForm').onsubmit=e=>{
      e.preventDefault();
      const p=protocolValue(type.value,'fixed','standing','both'),cm=$('jmCM').valueAsNumber;
      if(!Number.isFinite(cm)||cm<1||cm>250)return;
      show('邀请已生成',challengeForm(p,cm)+(!currentFile?'<button id="jmJoin" class="jmPrimary">我也参加</button>':''));bindShare();
      if($('jmJoin'))$('jmJoin').onclick=()=>accept({p,cm});
    };
  }
  document.querySelectorAll('[data-duel]').forEach(b=>b.onclick=invite);
  function receive(){
    if(!location.hash.startsWith('#jm1:'))return;
    const incoming=readDuel(location.hash);
    try{history.replaceState(null,'',location.pathname+location.search)}catch{}
    if(!incoming){show('邀请无效','<p>目标或动作规则不完整，请让好友重新生成链接。</p>');return}
    const {p,cm}=incoming;
    show('收到好友挑战',`<div class="jmGoal">${fixed(cm)} cm</div><b>${esc(title(p))}</b><p>${esc(protocols[p.type][2])}</p><p>好友自设目标，未经验证。仅同项目、同动作的有效成绩可比较。</p><button class="jmPrimary" id="jmAccept">接受挑战</button>`);
    $('jmAccept').onclick=()=>accept(incoming);
  }
  function accept(incoming){
      const p=incoming.p;
      if(currentFile||runningJob||transcoding){$('jmMessage').textContent='请在新标签页打开邀请，保留当前测量。';return}
      $('modeCmj').checked=true;
      $('testType').value=p.type;$('testArms').value=p.arms;$('testLeg').value=p.leg;
      if(['standing','approach'].includes(p.start))$('testStart').value=p.start;
      setModeUI();
      document.querySelector('#mobileRoot [data-mode=vertical_jump]').click();
      duel=incoming;banner();dlg.close();window.rimPages?.measure();
  }
  addEventListener('hashchange',receive);receive();

  async function card(r,p){
    if(!good(r))return;
    const h=r.jump_height_cm,box=p.type==='BOX',share=!box&&h>=.1&&h<=250;
    show('我的成绩卡',`<canvas id="jmPrint" width="1080" height="1350"></canvas>
      <div class="jmFiles"><a download="RIMUP-${fixed(h)}cm.png" hidden>保存图片</a><button id="jmNative" hidden>分享图片</button></div>
      ${share?challengeForm(p,h):'<p>匿名成绩卡不包含视频及个人资料。</p>'}`);
    if(share)bindShare();
    const c=$('jmPrint'),ctx=c.getContext('2d'),a=dlg.querySelector('a'),btn=$('jmNative');
    const arena=document.documentElement.dataset.kit==='arena';
    const ink=arena?'#12110f':'#101915',lime=arena?'#ff713a':'#d6fa68';
    const fill=(x,y,w,d,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,d)};
    function text(s,x,y,size,color=ink,weight=700,max=950){
      ctx.fillStyle=color;ctx.font=weight+' '+size+'px Arial, sans-serif';ctx.fillText(s,x,y,max);
    }
    let photo=null;
    if(arena&&/^https?:$/.test(location.protocol)){
      const image=new Image();image.src='css/arena.webp';
      try{await image.decode();photo=image}catch{}
      if(!c.isConnected||!dlg.open)return;
    }
    fill(0,0,1080,1350,photo?ink:lime);
    const fg=photo?'#fff5e5':ink;
    if(photo){
      ctx.drawImage(photo,0,167,1208,805);
      const shade=ctx.createLinearGradient(0,0,760,0);
      shade.addColorStop(0,'#0e0c0bf7');shade.addColorStop(.48,'#0e0c0bca');shade.addColorStop(1,'#0e0c0b00');
      fill(0,166,1080,807,shade);
    }else if(art.naturalWidth)ctx.drawImage(art,508,265,546,676);
    fill(60,67,46,46,photo?lime:ink);text('↗',62,103,42,photo?ink:lime);
    text('RIMUP  跃场',124,106,54,fg);text('下一跳，刷新自己',745,103,32,fg);
    fill(60,154,960,3,photo?lime:ink);
    text(title(p),60,246,40,fg,700,490);
    text('第 '+r.index+' 跳   /   '+(box?'上升时间法':'视频估算'),60,426,30,fg);
    text(fixed(h),42,637,211,photo?lime:ink,900,480);text('cm',65,720,68,fg);
    text(new Date().toLocaleDateString('zh-CN'),65,893,34,fg);
    fill(0,972,1080,378,ink);
    const time=box?r.box_jump?.ascent_time_ms:r.flight_time_ms;
    [[box?'上升时间':'腾空时间',Number.isFinite(time)?Math.round(time)+' ms':'—'],
      ['单帧影响约',Number.isFinite(r.one_frame_uncertainty_cm)?fixed(r.one_frame_uncertainty_cm)+' cm':'—'],
      ['帧标记',r.takeoff_frame+' → '+r.landing_frame]].forEach(([label,value],i)=>{
      text(label,62+326*i,1063,30,'#bec9c3');text(value,62+326*i,1149,52,lime,700,288);
    });
    fill(60,1210,960,2,'#506052');
    text('个人训练记录   /   视频估算，未经独立验证',60,1290,32,'#fff',500);
    c.toBlob(blob=>{
      if(!dlg.open||!c.isConnected)return;
      if(!blob){$('jmMessage').textContent='图片生成失败，请重试。';return}
      blobUrl=URL.createObjectURL(blob);a.href=blobUrl;a.hidden=false;
      const f=new File([blob],a.download,{type:blob.type});
      if(navigator.canShare?.({files:[f]})){
        btn.hidden=false;
        btn.onclick=()=>navigator.share({files:[f]}).catch(e=>{if(e.name!=='AbortError')$('jmMessage').textContent='请先保存图片。'});
      }
    },'image/png');
  }
})();

