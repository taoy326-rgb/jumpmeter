'use strict';
// Independent navigation and dashboard. The video, analysis jobs and history
// remain mounted once, so changing layouts does not reload a clip.
(()=>{
  const body=document.body, wrap=document.querySelector('.wrap'), desk=document.querySelector('.desk');
  const icons={
    home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
    data:'M4 20V13M10 20V9M16 20V4M22 20V11',
    measure:'M4 9V5h4m8 0h4v4m0 6v4h-4m-8 0H4v-4 M12 16V8m-4 4 4-4 4 4',
    records:'M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h4',
    me:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0',
    album:'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h.1',
    camera:'M3 6h12v12H3zM15 10l6-3v10l-6-3',
    arrow:'M5 12h14m-6-6 6 6-6 6',
    jump:'M4 20l5-15h4L8 20zM12 20l5-15h4l-5 15z'
  };
  const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`;
  const tabs={home:'首页',data:'数据',measure:'测量',records:'记录',me:'我的'};
  const el=document.createElement('section');el.id='mobileRoot';wrap.insertBefore(el,desk);
  const nav=document.createElement('nav');nav.id='mobileNav';nav.setAttribute('aria-label','主导航');body.append(nav);
  nav.innerHTML=Object.entries(tabs).map(([k,v])=>`<button data-page="${k}"><span>${icon(k)}</span>${v}</button>`).join('');
  el.innerHTML=`
    <div class="mBar"><button data-page="home">${icon('jump')}JumpMeter</button><span><i></i>本机分析</span></div>
    <section id="mDashboard">
      <div class="mModes"><button data-mode="vertical_jump">原地纵跳</button><button data-mode="box_jump">跳箱</button></div>
      <div id="mSummary"></div>
      <div id="mActions">
        <button data-action="pick">${icon('album')}相册导入</button>
        <button data-action="camera">${icon('camera')}拍摄视频</button>
      </div>
      <button class="mResume" id="mResume" data-page="measure" hidden>返回当前测量 ${icon('arrow')}</button>
      <div id="mList"></div>
    </section>
    <section id="mMeasure">
      <div class="mHeading"><h2>测量 <small style="font-size:11px;color:#a8adab">${APP_VERSION.split('（')[0]}</small></h2><button id="mPick" data-action="pick">选视频</button><button data-action="camera">录像</button></div>
      <div id="mScore" role="status" hidden></div>
    </section>
    <section id="mProfile">
      <h2>我的</h2>
      <form id="mForm" class="mBlock">
        <h3>训练设置</h3>
        <label>身高（cm）<input id="mStature" type="number" inputmode="decimal" min="80" max="250" step=".1" placeholder="选填"></label>
        <label>原地纵跳目标（cm）<input id="mGoal" type="number" inputmode="decimal" min="1" max="200" step=".1" placeholder="选填"></label>
        <p>目标只与已计入的原地纵跳成绩比较。身高用于动作核查。</p>
        <button class="mPrimary">保存设置</button><p role="status" id="mSaved"></p>
      </form>
      <section class="mBlock"><h3>本机数据</h3><p>训练记录保存在当前浏览器，包含缩略图，不保存整段视频。换设备、地址或浏览器前请备份。</p>
        <button data-page="records">记录与备份 →</button></section>
      <section class="mBlock"><h3>JumpMeter 17.4</h3>
        <p id="mOffline">联网打开 HTTPS 站点后，可从浏览器菜单添加到主屏幕。自动识别和转码可能需要联网。</p>
        <button id="mDesktop">切到电脑版</button></section>
    </section>
    <p id="mNotice" role="status"></p>`;
  const read=k=>{try{return localStorage.getItem(k)}catch{return null}};
  const save=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}};
  function field(id,key){
    $(id).value=read(key)||'';
    if(!$(id).checkValidity())$(id).value='';
    return $(id).value;
  }
  let goal=Number(field('mGoal','jm-goal')),enabled=false,page='home',mode=isBoxMode()?'box_jump':'vertical_jump',pending=null;
  field('mStature','jm-stature');
  $('mForm').onsubmit=e=>{
    e.preventDefault();
    const ok=save('jm-goal',$('mGoal').value)&&save('jm-stature',$('mStature').value);
    goal=Number($('mGoal').value);
    if($('stature').value!==$('mStature').value){$('stature').value=$('mStature').value;if(currentFile)compute();}
    $('mSaved').textContent=ok?'设置已保存':'浏览器未允许保存，仅本次有效。';
  };
  $('mForm').oninput=()=>$('mSaved').textContent='';
  const motion=`<svg class="mFlight" aria-hidden="true" viewBox="0 0 200 245" fill="none">
    <defs><pattern id="mGrid" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0V26" stroke="#dafa75" stroke-opacity=".16"/></pattern></defs>
    <path d="M0 0H200V245H0z" fill="url(#mGrid)"/>
    <path d="M5 244Q60 97 119 90T210 195" stroke="#d7fc66" stroke-dasharray="4 5" opacity=".55"/>
    <path d="M175 45v160m-4-156 4-4 4 4m-4 156h-8m8-40h-5m5-40h-8m8-40h-5" stroke="#e0fc86" opacity=".55"/>
    <g stroke="#d7fc66" stroke-width="2" stroke-linecap="round" opacity=".48"><path d="M34 180l29-58M48 191l16-32M21 161l15-30"/></g>
    <g transform="translate(98 121) rotate(10) scale(.97) translate(-388 -134)"><use href="#aerial"/></g>
    <ellipse cx="93" cy="229" rx="50" ry="3" fill="#000" opacity=".42"/></svg>`;
  const cm=v=>v==null?'—':v.toFixed(1);
  function refresh(){
    if(!enabled||!['home','data'].includes(page))return;
    const records=histCache.filter(r=>historyModeOf(r)===mode);
    const good=records.filter(r=>Number.isFinite(r.summary?.best_jump_cm));
    const best=good.reduce((a,r)=>Math.max(a,r.summary.best_jump_cm),0)||null;
    const count=records.reduce((a,r)=>a+(r.summary?.jumps_included||0),0);
    const target=mode==='vertical_jump'?goal:0;
    const name=historyNames[mode];
    el.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    const metrics=`<div class="mMetrics">${[['测试次数',records.length],['有效跳次',count],['最近有效',cm(good[0]?.summary.best_jump_cm)]].map(([k,v])=>`<div><small>${k}</small><strong>${v}${k==='最近有效'&&good.length?'<small> cm</small>':''}</strong></div>`).join('')}</div>`;
    const targetText=target?(best>=target?'已达到目标':best?'距目标 '+cm(target-best)+' cm':'目标 '+cm(target)+' cm'):'设置纵跳目标';
    $('mSummary').innerHTML=`<section class="mHero">${motion}<div class="mHeroText">
      <small>${name}　/　${best?'个人最佳':'开始训练'}</small>
      ${best?`<h2>${cm(best)}<em> cm</em></h2>`:`<h2>${records.length?'等待有效<br>成绩':'测一测<br>你的弹跳'}</h2>`}
      ${mode==='vertical_jump'?`<button data-page="me">${targetText} ↗</button>`:'<p>侧面拍摄，箱面入镜</p>'}
      ${target&&best?`<progress aria-label="目标完成度" max="${target}" value="${Math.min(target,best)}"></progress>`:''}
      </div></section>${metrics}`;
    $('mResume').hidden=!currentFile;
    const trend=page==='data'?`<div class="mBlock">${histTrendSVG(records)||'<h3>最佳成绩趋势</h3><p>同一动作有两次有效测试后显示趋势。</p>'}<p>仅统计已计入的成绩。参考值单独保留。</p></div>`:'';
    const list=records.slice(0,page==='home'?3:20).map(r=>{
      const ref=r.jumps.find(j=>j.reference_height_cm!=null);
      const value=r.summary.best_jump_cm;
      const right=value!=null?cm(value)+' cm':ref?(r.jumps.length>1?'查看参考值':referenceLabel(ref)+' '+cm(ref.reference_height_cm)+' cm'):'待复核';
      return `<button class="mRow" data-record="${escHtml(r.id)}"><span>${fmtDate(r.created_at)}<small>${name} · 计入 ${r.summary.jumps_included}/${r.jumps.length} 跳</small></span><b class="${value==null?'mWarn':''}">${right}</b></button>`;
    }).join('');
    $('mList').innerHTML=trend+`<div class="mHeading"><h3>最近测试</h3><button data-page="records">全部记录 →</button></div>`+(list||`<div class="mFirst">${icon('measure')}<span>还没有${name}记录<small>拍到全身和双脚，建议使用 60 fps 以上</small></span></div>`)+
    '<a class="mGuide" href="guide.html" target="_blank" rel="noopener">拍摄前检查取景 ↗</a>';
  }
  function go(next){
    if(!enabled||!Object.hasOwn(tabs,next))return;
    if(runningJob||transcoding){if(next!=='measure')return;}
    if(next!=='measure'){pauseReview();autoFile=null;}
    page=body.dataset.screen=next;
    $('mNotice').textContent='';
    if(next==='measure'&&currentFile&&!$('chartPanel').open)$('timelineInfo').textContent='展开查看时间轴';
    nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===next?'page':'false'));
    if(next==='records'){
      openHistory(true);historyFilter=mode;renderHistory();
    }else{
      if(!$('historyPanel').hidden)openHistory(false);
      if(next!=='measure')flushHistorySave();
    }
    if(next==='measure'){
      sizeStage();
      if(video.duration)render();
      if(currentFile)mode=isBoxMode()?'box_jump':'vertical_jump';
    }
    refresh();wrap.scrollTop=0;window.scrollTo(0,0);
  }
  function layout(on){
    if(runningJob||transcoding)return;
    if(!$('historyPanel').hidden)openHistory(false);
    if (enabled!==on && currentFile) {
      const pos=curIdx();
      pauseReview();
      if (on) reviewIndex=pos;
      else if (pairedReview()) video.currentTime=mediaTimeAt(pos+.5);
    }
    enabled=on;body.classList.toggle('mobileUI',on);
    if(on){
      if(!currentFile&&$('mStature').value&&!$('stature').value)$('stature').value=$('mStature').value;
      $('chartPanel').open=false;
      $('timelineInfo').textContent=currentFile?'展开查看时间轴':'等待载入视频';
      go(currentFile?'measure':'home');
    }else{
      delete body.dataset.screen;$('chartPanel').open=true;
      sizeStage();if(video.duration)render();window.scrollTo(0,0);
    }
  }
  function applyModeChoice(){
    if((mode==='box_jump')!==isBoxMode())$(mode==='box_jump'?'boxMode':'modeCmj').click();
  }
  function action(e){
    const b=e.target.closest('button');if(!b||runningJob||transcoding)return;
    if(b.dataset.page){if(b.dataset.page==='measure'&&!currentFile)applyModeChoice();go(b.dataset.page);}
    if(b.dataset.mode){mode=b.dataset.mode;refresh();}
    if(b.dataset.record){
      go('records');
      const row=Array.from($('historyList').querySelectorAll('details')).find(r=>r.dataset.id===b.dataset.record);
      if(row){row.open=true;row.scrollIntoView({block:'center'});}
    }
    if(b.dataset.action==='pick')$('file').click();
    if(b.dataset.action==='camera')window.mobileCamera?.open();
  }
  el.onclick=nav.onclick=action;
  $('historyClose').addEventListener('click',()=>{if(enabled)go('home');});
  document.addEventListener('keydown',e=>{if(enabled&&page==='records'&&e.key==='Escape')go('home');});
  $('file').addEventListener('change',e=>{
    if(enabled&&e.target.files[0]){
      const f=e.target.files[0];
      if(!f.size||(!f.type.startsWith('video/')&&!/\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(f.name))){
        e.stopImmediatePropagation();e.target.value='';
        $('mNotice').textContent='文件为空或格式不支持，请重新选择视频。';return;
      }
      pending=f;
    }
  },true);
  // Switch the mode only after the old clip's pending history has been saved.
  function loaded(){
    window.mobileCamera?.changed(currentFile);
    if(!enabled)return;
    if(currentFile!==autoFile)autoFile=null;
    if(pending===currentFile){
      pending=null; $('boxMode').checked=mode==='box_jump';$('modeCmj').checked=!isBoxMode();setModeUI();
    }
    go('measure');
  }
  function sync(rows){
    if(!enabled)return;
    if(page==='measure')mode=isBoxMode()?'box_jump':'vertical_jump';
    const r=rows[sel],v=r?.jump_height_cm??r?.reference_height_cm;
    $('mScore').hidden=v==null;
    $('mScore').className=r?.eligible?'':'mWarn';
    $('mScore').textContent=v==null?'':`第 ${sel+1} 跳 · ${r.eligible?'已计入':referenceLabel(r)+' · 未计入'}　${cm(v)} cm`;
  }
  $('mDesktop').onclick=()=>{save('jm-layout','desktop');layout(false);};
  $('useMobile').onclick=()=>{save('jm-layout','mobile');layout(true);sync(jumps.map(analyseJump));};
  window.mobileUI={loaded,refresh,sync,go,
    record(f,run){pending=f;autoFile=run?f:null;loadFile(f);},
    ready(f){if(enabled&&page==='measure'&&f===autoFile){autoFile=null;$('auto').click();}},
    finished(){if(enabled&&page==='measure'&&jumps.length)$('result').scrollIntoView({block:'start'});}
  };
  // Keep the workspace scrollable above the fixed tab bar, even with Safari's toolbar expanded.
  const inset=document.createElement('style');
  inset.textContent=`
    body.mobileUI[data-screen=measure]{padding-bottom:0}
    .mobileUI[data-screen=measure] .wrap{box-sizing:border-box;height:calc(100dvh - 96px - env(safe-area-inset-bottom));overflow-y:auto;overscroll-behavior:contain;scroll-padding-block:16px}
    .mobileUI[data-screen=measure] .toolbar{scroll-margin-block:16px}
  `;
  document.head.append(inset);
  let autoFile=null;
  const preferred=new URLSearchParams(location.search).get('ui')||read('jm-layout');
  layout(preferred==='mobile'||(preferred!=='desktop'&&matchMedia('(max-width: 820px), (pointer: coarse) and (max-width: 1100px)').matches));
  if('serviceWorker' in navigator&&window.isSecureContext&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
      $('mOffline').textContent='已缓存测量页面。可添加到主屏幕，离线手动标帧。自动识别和转码仍可能需要联网。';
    }).catch(()=>{$('mOffline').textContent='离线缓存未就绪，请联网使用。';});
  }
})();
