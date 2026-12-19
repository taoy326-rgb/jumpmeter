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
    <div class="mBar"><button data-page="home">${icon('jump')}JumpMeter</button><button class="athleteSwitch" data-roster>游客 ▾</button></div>
    <section id="mDashboard">
      <div class="mModes"><button data-mode="vertical_jump">纵跳</button><button data-mode="box_jump">跳箱</button></div>
      <label class="protocolFilter" hidden>专项筛选<select id="mProtocol"></select></label>
      <div id="mSummary"></div><div id="mAnalytics"></div>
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
      <section class="mBlock"><h3 id="myName">游客</h3><p id="myDetails"></p><button class="mPrimary" data-roster>运动员档案与切换</button><button data-insights>专项目标与训练趋势 →</button></section>
      <section class="mBlock"><h3>本机数据</h3><p>训练记录保存在当前浏览器，包含缩略图，不保存整段视频。换设备、地址或浏览器前请备份。</p>
        <button data-page="records">记录与备份 →</button></section>
      <section class="mBlock"><h3>JumpMeter 18.1.5</h3>
        <p id="mOffline">联网打开 HTTPS 站点后，可从浏览器菜单添加到主屏幕。自动识别和转码可能需要联网。</p>
        <button id="mDesktop">切到电脑版</button></section>
    </section>
    <p id="mNotice" role="status"></p>`;
  let enabled=false,page='home',mode=isBoxMode()?'box_jump':'vertical_jump',pending=null;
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
    const {rows:records,p,mean}=groupRecords(histCache.filter(r=>historyModeOf(r)===mode),$('mProtocol'),protocolKey(currentProtocol()));
    const good=p?records.filter(r=>Number.isFinite(r.summary?.best_jump_cm)):[];
    const best=good.reduce((a,r)=>Math.max(a,r.summary.best_jump_cm),0)||null;
    const count=records.reduce((a,r)=>a+(r.summary?.jumps_included||0),0);
    const target=roster.goal(p||currentProtocol());
    const name=historyNames[mode];
    el.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    const last30=good.filter(r=>Date.parse(r.created_at)>=Date.now()-30*86400000).flatMap(r=>r.jumps.filter(j=>j.eligible).map(j=>j.jump_height_cm));
    const recentAvg=last30.length?last30.reduce((s,n)=>s+n,0)/last30.length:null;
    const metrics=`<div class="mMetrics">${[['测试次数',records.length],['有效跳次',count],['平均高度',cm(p?mean:null)]].map(([k,v])=>`<div><small>${k}</small><strong>${v}${k==='平均高度'&&good.length?'<small> cm</small>':''}</strong></div>`).join('')}</div>`;
    const targetText=target?(best>=target?'已达到目标':best?'距目标 '+cm(target-best)+' cm':'目标 '+cm(target)+' cm'):'设置纵跳目标';
    $('mSummary').innerHTML=`<section class="mHero">${motion}<div class="mHeroText">
      <small>${name}　/　${best?'专项最佳':records.length&&!p?'未分类':'开始训练'}</small>
      ${best?`<h2>${cm(best)}<em> cm</em></h2>`:`<h2>${records.length&&!p?'仅供回看':records.length?'等待有效<br>成绩':'测一测<br>你的弹跳'}</h2>`}
      ${p||!records.length?`<button data-insights>${targetText} ↗</button>`:'<p>仅同专项比较</p>'}
      ${target&&best?`<progress aria-label="目标完成度" max="${target}" value="${Math.min(target,best)}"></progress>`:''}
      </div></section>${metrics}${good.length?`<p class="note">最近最佳 ${cm(good[0].summary.best_jump_cm)} cm　·　近 30 天均值 ${cm(recentAvg)} cm</p>`:''}`;
    $('mResume').hidden=!currentFile;
    $('mAnalytics').hidden=page!=='data';
    if(page==='data')roster.chart($('mAnalytics'),p,records);
    const trend=page==='home'&&p&&good.length>=2?histTrendSVG(good.slice(0,6)):'';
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
      openHistory(true,mode,$('mProtocol').value);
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
    if(page==='measure'){mode=isBoxMode()?'box_jump':'vertical_jump';$('mProtocol').value=protocolKey(currentProtocol());}
    const r=rows[sel],v=r?.jump_height_cm??r?.reference_height_cm;
    $('mScore').hidden=v==null;
    $('mScore').className=r?.eligible?'':'mWarn';
    $('mScore').textContent=v==null?'':`第 ${sel+1} 跳 · ${r.eligible?'已计入':referenceLabel(r)+' · 未计入'}　${cm(v)} cm`;
  }
  function chooseLayout(on){
    if(runningJob||transcoding)return;
    const url=new URL(location.href);
    url.searchParams.set('ui',on?'mobile':'desktop');
    try{history.replaceState(history.state,'',url.href)}catch{}
    layout(on);
    if(on)sync(jumps.map(analyseJump));
  }
  $('mDesktop').onclick=()=>chooseLayout(false);
  $('useMobile').onclick=()=>chooseLayout(true);
  $('mProtocol').onchange=refresh;
  window.mobileUI={loaded,refresh,sync,go,chooseGroup(key){$('mProtocol').value=key;},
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
  // An explicit link overrides detection only for this URL. Window size alone
  // cannot distinguish a phone from a narrow desktop browser pane.
  function mobileLayout(){
    const ui=new URLSearchParams(location.search).get('ui');
    if(ui==='desktop'||ui==='mobile')return ui==='mobile';
    const ua=navigator.userAgent;
    if(navigator.userAgentData?.mobile||/iPhone|iPod|Android.+Mobile|Windows Phone|Opera Mini/i.test(ua))return true;
    const touch=navigator.maxTouchPoints>0;
    const tablet=/iPad|Android|Tablet|Silk\//i.test(ua)||(/Macintosh|MacIntel/.test(ua)&&touch&&navigator.maxTouchPoints>1);
    if(tablet)return true;
    if(/Windows NT|CrOS|Macintosh|X11/i.test(ua))return false;
    return touch&&matchMedia('(pointer: coarse) and (hover: none)').matches&&Math.min(screen.width,screen.height)<=1100;
  }
  layout(mobileLayout());
  if('serviceWorker' in navigator&&window.isSecureContext&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
      $('mOffline').textContent='已缓存测量页面。可添加到主屏幕，离线手动标帧。自动识别和转码仍可能需要联网。';
    }).catch(()=>{$('mOffline').textContent='离线缓存未就绪，请联网使用。';});
  }
})();
