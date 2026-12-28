'use strict';
// Page navigation keeps the player, frame selection and analysis canvas mounted.
(()=>{
const body=document.body,one=s=>document.querySelector(s),esc=escHtml,L=RimLeague;
const projects=rimCourt.projects,cards=projects.flatMap(g=>g[1]),groups=['power','reactive','sport'];
const mobile=()=>body.classList.contains('mobileUI');
const names={login:'登录',register:'注册',category:'项目选择',source:'导入视频',trend:'成绩走势',player:'个人能力卡',home:'主场',tests:'测试中心',test:'测试指南',measure:'测量工作台',training:'训练日记',data:'数据中心',arena:'竞技场',records:'历史记录',me:'我的',lab:'腾空实验室'};
const icons={
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
 tests:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m4-3 4-4 4 4m-4-4v9',
 arena:'M6 4h12v6a6 6 0 0 1-12 0zM6 6H2q0 7 5 7M18 6h4q0 7-5 7M12 16v4m-5 1h10',
 training:'M3 6h18v15H3zM7 3v6M17 3v6M3 11h18M7 16l3 2 5-4',
 data:'M4 20v-6m5 6V9m5 11V4m5 16V8',me:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 1 1 16 0',
 back:'M20 12H4m7-7-7 7 7 7',next:'M4 12h16m-7-7 7 7-7 7',
 records:'M5 6a9 9 0 1 1-2 8M5 2v5H1m11 0v5l4 3'
};
const icon=k=>'<svg class="pgIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
const btn=(to,label,cls='')=>'<button class="pgBtn '+cls+'" data-to="'+to+'">'+label+icon('next')+'</button>';
const page=document.createElement('section'),bar=document.createElement('div');
page.id='pages';page.tabIndex=-1;bar.id='sessionBar';
one('.desk').before(bar);one('.desk').after(page);
const nav=document.createElement('nav');nav.id='topPages';nav.setAttribute('aria-label','主导航');
one('.brand').after(nav);
function navLinks(keys,phone){
 return keys.map(k=>'<button data-to="'+k+'">'+(phone?'<span>'+icon(k)+'</span>':'')+(phone?({tests:'测试',training:'训练',arena:'赛场',data:'数据'})[k]||names[k]:names[k])+'</button>').join('');
}
nav.innerHTML=navLinks(['home','tests','training','data','arena'],false);
$('mobileNav').innerHTML=navLinks(['home','training','tests','arena','data'],true);
const brand=one('.brand');
brand.setAttribute('role','link');brand.setAttribute('tabindex','0');brand.dataset.to='home';
brand.onkeydown=e=>{if(e.key==='Enter')go('home')};
one('.mBar button').dataset.to='home';
for(const parent of [one('.hdr-right'),one('.mBar')]){
 const b=document.createElement('button');b.className='pgProfile';b.setAttribute('aria-label','我的');b.dataset.to='me';b.innerHTML=icon('me')+'<span>我的</span>';parent.append(b);
}
RimAccount.header();
const launch=one('.launchRow');
launch.prepend(Object.assign(document.createElement('button'),{id:'pgStart'}));
$('pgStart').dataset.to='tests';
const calc=one('.jmCalc'),guide=one('#intro .guide');
const labAnchor=document.createComment('lab anchor');
calc.before(labAnchor);
let view='',project='FREE',group='',week=0,trendKey='',recordKey='',recordMode=null,recordId='',depth=Number.isSafeInteger(history.state?.rim)?history.state.rim:0;
const url=()=>new URL(location.href);
const rule=id=>protocolValue(id==='RUN'?'FREE':id,'swing',id==='RUN'?'approach':'standing','both');
const validId=id=>cards.some(c=>c[0]===id);
const head=(parent,kicker,title,aside='')=>'<div class="pgHead"><div><button class="pgBack" data-parent="'+parent+'">'+icon('back')+names[parent]+'</button><div class="pgKicker">'+kicker+'</div><h2>'+title+'</h2></div>'+aside+'</div>';
const empty=(title,text)=>'<div class="pgEmpty"><h3>'+title+'</h3><p>'+text+'</p>'+btn('tests','选择测试','primary')+'</div>';
// Original event pictograms. Coordinate arrays describe head, shoulders, hip, arms and legs.
const poses={
 FREE:[64,17,62,31,59,56,'43 44 30 32','79 18 85 5','41 66 35 84','72 67 61 82'],
 CMJ:[61,25,58,39,50,61,'41 47 53 58','71 46 54 59','71 73 63 96','64 76 54 94'],
 SJ:[64,32,61,46,40,70,'43 48 45 64','69 59 43 66','72 71 60 97','59 76 51 95'],
 CMJA:[62,23,62,37,56,60,'48 23 51 6','77 22 80 5','41 71 23 75','66 77 60 93'],
 DJ:[70,16,69,30,66,53,'54 41 65 51','82 42 68 51','53 64 51 84','75 68 73 85'],
 POGO:[61,12,60,26,59,50,'44 37 58 47','75 36 61 48','52 69 50 89','63 70 62 90'],
 RUN:[74,17,69,30,55,54,'51 33 36 46','82 43 95 28','34 73 15 77','79 58 74 78'],
 BOX:[60,16,58,30,47,51,'76 28 91 17','36 39 25 54','69 47 80 66','58 64 76 69']
};
function art(id){
 const [x,y,s,t,h,k,a,b,c,d]=poses[id];
 const figure='<circle cx="'+x+'" cy="'+y+'" r="7" stroke="none" fill="currentColor"/><path stroke-width="13" d="M'+s+' '+t+'L'+h+' '+k+'"/><path stroke-width="7" d="M'+s+' '+t+'L'+a+'M'+s+' '+t+'L'+b+'M'+h+' '+k+'L'+c+'l7 1M'+h+' '+k+'L'+d+'l7 1"/>';
 return '<svg class="pgArt" viewBox="0 0 120 110" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="60" cy="55" r="46" stroke-dasharray="2 4" opacity=".34"/><path d="M7 101H113'+(id==='BOX'?'M67 100V74H109V100':id==='DJ'?'M4 101V61H27V101':'')+'" stroke-width="2"/><g opacity=".12" transform="translate(-13 6)">'+figure+'</g>'+figure+'</svg>';
}
const court='<svg class="courtLines" aria-hidden="true" viewBox="0 0 260 200" stroke="currentColor" stroke-width="2" fill="none"><path d="M8 8h244v184H8zM8 83h80v92H8M8 62h22a116 116 0 0 1 121 130M28 8v23a161 161 0 0 1 161 161M30 106v42"/><circle cx="88" cy="129" r="36"/><circle cx="44" cy="129" r="9"/><circle cx="252" cy="8" r="51"/></svg>';
const wave='<svg class="courtLines" viewBox="0 0 260 170" fill="none" stroke="currentColor" aria-hidden="true">'+Array.from({length:13},(_,i)=>'<path stroke-width="2" d="M0 '+(125+i*5)+' Q60 '+(130-i*4)+' 100 '+(72+i*6)+'T170 '+(77+i*3)+' T260 '+(5+i*8)+'"/>').join('')+'</svg>';
function home(){
 $('pgStart').innerHTML=(currentFile?'继续测量':'开始测试')+icon('next');
 $('pgStart').dataset.to=currentFile?'measure':'tests';
 $('quickFilm').lastChild.textContent=currentFile?'更换视频':'直接导入';
 one('#intro .intro-copy p').textContent=currentFile?'视频和已标记的帧仍在工作台。':'选一项测试，或直接导入你的起跳视频。';
 return '<div class="pgStrip"><b>探索跃场</b><span>EXPLORE　/　01 — 03</span>'+btn('tests','全部测试')+'</div><div class="pgGate">'+
 '<button data-to="category" data-group="reactive">'+art('DJ')+'<small>01　/　REACTIVE</small><b>反应力量 <i>RSI</i></b><span>DJ · POGO　↗</span></button>'+
 '<button class="sxTile" data-to="player"><small>02　/　PLAYER CARD</small><b>我的能力卡</b><span>专项最佳 · 保存海报　↗</span></button>'+
 '<button data-to="arena">'+court+'<small>03　/　ARENA</small><b>竞技场</b><span>好友挑战 · 队内赛　↗</span></button></div>';
}
const groupTitles=['垂直爆发力','反应力量 · RSI','专项跳跃'];
function gateway(to,code,title,text,graphic,extra=''){
 return '<button class="sxGate" data-to="'+to+'" '+extra+'>'+graphic+'<small>'+code+'</small><strong>'+title+'</strong><span>'+text+'</span>'+icon('next')+'</button>';
}
function tests(){
 return head('home','01　/　SELECT A CATEGORY','你想测什么？',btn('lab','腾空实验室'))+
 '<div class="sxGates">'+
 gateway('category','01　/　POWER',groupTitles[0],'原地跳多高？',art('CMJA'),'data-group="power"')+
 gateway('category','02　/　REACTIVE',groupTitles[1],'触地后能多快弹起？',art('DJ'),'data-group="reactive"')+
 gateway('category','03　/　SPORT',groupTitles[2],'助跑跳、跳箱',art('RUN'),'data-group="sport"')+'</div>';
}
function category(){
 const i=groups.indexOf(group),items=projects[i][1];
 return head(history.state?.from==='home'?'home':'tests','02　/　SELECT A TEST',groupTitles[i])+
 '<div class="pgShelf sxShelf">'+items.map(([id,code,title])=>
 '<button data-to="test" data-sport="'+id+'" class="pgTest g'+i+'"><small>'+title+'</small>'+art(id)+'<strong>'+code+'</strong><span>'+({FREE:'自选动作',CMJ:'双手叉腰',CMJA:'配合摆臂',SJ:'静止后起跳',DJ:'下落后快速反弹',POGO:'连续短触地',BOX:'跳上高台',RUN:'带助跑起跳'})[id]+icon('next')+'</span></button>').join('')+'</div>';
}
function source(){
 const [,code,title]=cards.find(c=>c[0]===project);
 return head('test','04　/　'+code,title+' · 导入视频')+
 '<div class="sxSource"><div class="pgFeature '+(group==='reactive'?'lime':'')+'"><strong>'+code+'</strong>'+art(project)+'<span>RIMUP　/　VIDEO</span></div><div class="pgPanel"><h3>选择测试视频</h3><p>优先选用相机原片。视频在本机分析。</p>'+
 (currentFile?'<p>选择新视频会替换工作台中的视频。已保存记录仍可查看。</p>':'')+
 '<button class="pgBtn primary" data-pick>选择本机视频 '+icon('next')+'</button>'+
 (mobile()?'<button class="pgBtn" data-film>现场拍摄</button>':'')+
 (currentFile?'':'<button class="pgBtn" data-setup>'+(mobile()?'进入测量设置':'测量设置 / 扫码传片')+'</button>')+'</div></div>';
}
function detail(){
 const [id,code,title,hint]=cards.find(c=>c[0]===project);
 const reactive=['DJ','POGO'].includes(id),box=id==='BOX';
 const action={DJ:'从台上自然迈下，双脚着地后迅速向上反弹。排除从台面下落的那段。',POGO:'连续小幅弹跳，保持节奏。逐跳核对触地和起跳，漏检时手动补跳。'};
 const steps=['手机固定在正侧方，拍到全身及脚下地面。优先使用 60 fps 以上的原片。',action[id]||hint,
 reactive?'核对起跳、落地帧并标记首次触地。'+(id==='DJ'?'确认本跳为反弹。':'')+'RSI = 跳高（米）÷ 触地时间（秒）。':
 box?'检查起跳和落箱帧。落点更高，使用上升时间估算，箱高仅供检查。':'核对最后一帧脚尖仍着地的画面，以及落地时首次接触地面的画面。'];
 return head('category','03　/　'+code,title)+
 '<div class="pgSplit"><div class="pgFeature '+(reactive?'lime':'')+'"><strong>'+code+'</strong>'+art(id)+'<span>'+(reactive?'RSI　/　触地时间　/　跳高':box?'上升时间　/　跳高':'跳高　/　腾空时间')+'</span></div>'+
 '<div class="pgPanel"><h3>测试流程</h3><ol>'+steps.map((s,i)=>'<li><b>0'+(i+1)+'</b><p>'+s+'</p></li>').join('')+'</ol>'+
 '<div class="pgRow"><button class="pgBtn primary" data-to="source" data-sport="'+id+'">准备测量 '+icon('next')+'</button></div></div></div>';
}
function training(){
 const now=new Date();now.setDate(now.getDate()-week*7);
 const w=L.weeks(roster.workouts,now),max=Math.max(1,...w.totals);
 const entries=roster.workouts.filter(x=>w.days.includes(x.date)).sort((a,b)=>b.date.localeCompare(a.date));
 return head('home','TRAINING　/　'+esc(roster.displayName),'训练日记','<button class="pgBtn primary" data-court="load">＋ 记录训练</button>')+
 '<div class="pgSplit"><div class="pgPanel"><div class="pgRange"><button data-week="1" aria-label="前七天">‹</button><b>'+w.days[0]+' — '+w.days[6].slice(5)+'</b><button data-week="-1" aria-label="后七天" '+(!week?'disabled':'')+'>›</button></div>'+
 '<div class="pgNumber">'+w.current+'<small> AU</small></div><p>7 天训练负荷　·　前 7 天 '+w.previous+' AU</p>'+
 '<div class="pgBars">'+w.totals.map((x,i)=>'<div><b>'+x+'</b><i style="height:'+Math.round(110*x/max)+'px"></i>'+w.days[i].slice(5)+'</div>').join('')+'</div><p>每次负荷 = 时长（分钟）× 主观强度（0–10）。</p></div>'+
 '<div class="pgPanel"><h3>训练清单　/　'+entries.length+'</h3>'+(entries.length?entries.map(x=>'<div class="pgLine"><span>'+x.date.slice(5)+'　'+esc(x.sport)+'<small>'+x.minutes+' 分钟 · 强度 '+x.rpe+'</small></span><b>'+x.minutes*x.rpe+' AU</b></div>').join(''):'<p>'+(roster.active?'这七天没有训练记录。':'创建或选择运动员后，即可按个人档案保存训练。')+'</p>')+
 '<button class="pgBtn" data-court="load">管理训练日志 '+icon('next')+'</button></div></div>';
}
const cm=n=>Number.isFinite(n)?n.toFixed(1):'—';
function data(){
 return head('home','PERFORMANCE　/　'+esc(roster.displayName),'数据中心')+
 '<div class="sxGates">'+
 gateway('trend','01　/　PROGRESS','成绩走势','按项目查看跳高与 RSI',wave)+
 gateway('player','02　/　PLAYER CARD','个人能力卡','保存专项最佳海报','','data-photo')+
 gateway('records','03　/　ARCHIVE','历史记录',histCache.length+' 条记录 · 备份与恢复',court)+'</div>';
}
let displayed=null;
function results(){
 const protocols=new Map();
 for(const r of histCache){
   const p=validProtocol(r.report?.protocol,r.report?.mode);
   if(p)protocols.set(protocolKey(p),p);
 }
 if(!protocols.has(trendKey))trendKey=protocols.keys().next().value||'';
 displayed=protocols.get(trendKey);
 const p=displayed;
 const menu=p?'<select id="pgProtocol" aria-label="选择数据专项">'+[...protocols].map(([k,v])=>'<option value="'+esc(k)+'" '+(k===trendKey?'selected':'')+'>'+esc(protocolLabel(v))+'</option>').join('')+'</select>':'';
 if(view==='player')return head(['home','trend'].includes(history.state?.from)?history.state.from:'data','PLAYER CARD　/　RIMUP','个人能力卡')+RimShowcase.player(p,menu);
 const header=head('data','PROGRESS　/　'+esc(roster.displayName),'成绩走势');
 const tools='<div class="pgRow pgControls">'+menu+'<button class="pgBtn" data-insights>目标与身体数据</button><button class="pgBtn" data-court="trend">专项基线分析</button></div>';
 if(!p)return header+empty('还没有专项成绩','完成一次测试，或从历史记录中恢复备份。')+tools;
 const {pb,baseline,sessions}=L.stats(histCache,p),latest=sessions[0];
 return header+tools+'<div class="pgSplit">'+RimShowcase.chart(p)+
 '<div class="pgPanel"><h3>专项最佳</h3><div class="pgNumber">'+cm(pb)+'<small> cm</small></div><p>'+(latest?'最近一次最佳 '+cm(latest.cm)+' cm · '+sessions.length+' 次有效测试':'暂时没有计入的跳次')+'</p>'+
 '<p>'+(baseline===null?'累计 4 次同条件有效测试后显示个人基线。':'前 '+Math.min(5,sessions.length-1)+' 次最佳值的中位数为 '+cm(baseline)+' cm。')+'</p>'+
 btn('player','生成个人能力卡','primary')+'<h3>最近测试</h3>'+histCache.map((r,i)=>[r,i]).filter(([r])=>protocolKey(validProtocol(r.report?.protocol,r.report?.mode))===trendKey).slice(0,3).map(([r,i])=>'<button class="pgLine" data-row="'+i+'"><span>'+esc(fmtDate(r.created_at))+'</span><b>'+(r.summary?.best_jump_cm!=null?cm(r.summary.best_jump_cm)+' cm':'查看参考值')+' ↗</b></button>').join('')+'</div></div>';
}
function arena(){
 return head('home','COMPETE　/　RIMUP','竞技场')+'<div class="pgDuel"><div>'+court+'<small>01　/　HEAD TO HEAD</small><h3>好友挑战</h3><p>设定目标高度，发链接给好友。<br>同一动作，看看谁先过线。</p><button class="pgBtn primary" data-invite>发起挑战 '+icon('next')+'</button></div>'+
 '<div><small>02　/　TEAM PLAY</small><h3>队内赛</h3><p>和队友进入实时房间。<br>也可以发起接力榜，分开测试。</p><button class="pgBtn primary ruTeamLabel" data-court="team">'+($('ruReturn').hidden?'创建比赛':'返回比赛')+'</button></div></div>';
}
function profile(){
 return head('home','ATHLETE　/　PROFILE','我的')+RimAccount.panel()+'<div class="pgSplit"><div class="pgPanel"><h3>'+esc(roster.displayName)+'</h3><p>切换运动员，分别查看各自的成绩、目标和训练日志。</p><button class="pgBtn primary" data-roster>运动员档案 '+icon('next')+'</button></div>'+
 '<div class="pgPanel"><h3>本机数据</h3><p>只在当前浏览器保存记录和缩略图。视频留在本机，更换设备前请导出备份。</p><div class="pgRow">'+btn('records','记录与备份')+btn('lab','腾空实验室')+'<button data-layout class="pgBtn">切到'+(mobile()?'电脑版':'手机版')+'</button></div></div></div>';
}
function account(){
 const parent=history.state?.from==='me'?'me':'home';
 return head(parent,'MY RIMUP',names[view])+RimAccount.screen(view==='register');
}
function paintPage(){
 RimShowcase.dispose();
 const active=({test:'tests',measure:'tests',lab:'tests',records:'data',source:'tests',category:'tests',trend:'data',player:'data'})[view]||view;
 document.querySelectorAll('#mobileNav button,#topPages button').forEach(b=>b.setAttribute('aria-current',b.dataset.to===active?'page':'false'));
 $('pgResume').hidden=!currentFile||view==='measure'||view==='home';
 bar.hidden=view!=='measure';
 if(view==='measure'){
  bar.innerHTML='<button class="pgBack" data-parent="tests">'+icon('back')+'测试中心</button><b>'+esc(protocolLabel(currentProtocol()))+'</b>'+btn('tests','换项目');
 }
 page.hidden=view==='measure';
 if(view==='records'){
   page.innerHTML=head(history.state?.from==='trend'?'trend':'data','SESSION ARCHIVE','历史记录');
   return;
 }
 if(view==='lab'){
   page.innerHTML=head('tests','FLIGHT LAB','腾空实验室')+'<div class="pgSplit"></div>';
   page.lastChild.append(calc,guide);return;
 }
 page.innerHTML=({home,login:account,register:account,tests,category,source,test:detail,training,data,player:results,trend:results,arena,me:profile})[view]?.()||'';
 if(view==='trend'||view==='player')RimShowcase.mount(displayed);
 if(['me','login','register'].includes(view))RimAccount.mount();
}
const resume=document.createElement('button');
resume.id='pgResume';resume.className='pgBtn';resume.dataset.to='measure';resume.textContent='继续当前测量　↗';
bar.before(resume);
function refresh(){if(['training','data','trend','player','me','home'].includes(view))paintPage()}
function go(next,opt={}){
 if(!Object.hasOwn(names,next))next='home';
 if(RimAccount.user&&['login','register'].includes(next))next='me';
 if((runningJob||transcoding)&&next!=='measure')return;
 const old=view;
 if(old==='measure'&&next!=='measure'&&document.body.classList.contains('zoomed'))$('zoomVid').click();
 if(old==='lab'&&page.contains(calc)){labAnchor.after(calc);$('intro').append(guide)}
 if(next!=='measure'){pauseReview();if(old==='measure')flushHistorySave()}
 if(next==='test'||next==='source'){
   project=opt.test;
   if(!validId(project))next='tests';
 }
 group=groups.includes(opt.group)?opt.group:'';
 if(next==='category'&&!group)next='tests';
 if(next==='tests'&&group)next='category';
 if(next==='test'||next==='source')group=groups[projects.findIndex(([,items])=>items.some(c=>c[0]===project))];
 if(next==='training')week=Math.max(0,Math.min(520,Number.parseInt(opt.week,10)||0));
 view=body.dataset.view=next;
 const u=url();
 for(const k of ['view','test','group','week'])u.searchParams.delete(k);
 if(view!=='home')u.searchParams.set('view',view);
 if(view==='test'||view==='source')u.searchParams.set('test',project);
 if(view==='category'&&group)u.searchParams.set('group',group);
 if(week&&view==='training')u.searchParams.set('week',week);
 if(!opt.pop&&location.href!==u.href){
   const replace=opt.replace||!old;
   try{history[replace?'replaceState':'pushState']({rim:replace?depth:depth+1,from:replace?history.state?.from:old},'',u);if(!replace)depth++}catch{}
 }
 document.title='RIMUP 跃场 · '+(view==='test'?cards.find(x=>x[0]===project)[2]:view==='category'?groupTitles[groups.indexOf(group)]:names[view]);
 if(mobile())mobileUI.go(view==='measure'?'measure':'home');
 else if(!$('historyPanel').hidden)openHistory(false);
 if(view==='records'){
   openHistory(true,recordMode,recordKey);
   const target=[...$('historyList').querySelectorAll('details')].find(x=>x.dataset.id===recordId);
   if(target){target.open=true;requestAnimationFrame(()=>target.scrollIntoView({block:'center'}))}
   recordId=recordKey='';recordMode=null;
 }
 paintPage();
 if(view==='measure'){sizeStage();if(video.duration)window.requestAnimationFrame(()=>{if(view==='measure')render()})}
 window.scrollTo(0,0);one('.wrap').scrollTop=0;
 if(old&&old!==view&&!page.hidden&&view!=='home'){
   page.focus({preventScroll:true});
   if(!matchMedia('(prefers-reduced-motion:reduce)').matches)page.animate([{opacity:.45,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:230,easing:'ease-out'});
 }
}
function fromUrl(pop){
 const params=url().searchParams;
 go(params.get('view')||'home',{pop,group:params.get('group'),test:params.get('test'),week:params.get('week')});
}
function measure(){go('measure')}
function onFile(){
 if(view==='test'||view==='source')rimCourt.apply(rule(project));
 measure();
}
window.rimPages={measure,onFile,refresh,selected:()=>view==='trend'&&trendKey?histCache.find(r=>protocolKey(r.report?.protocol)===trendKey)?.report?.protocol:null,layout:()=>fromUrl(true)};
function back(parent){
 if(depth>0&&history.state?.from===parent)history.back();
 else if(parent==='category')go('category',{group});
 else if(parent==='test')go('test',{test:project});
 else go(parent);
}
function eventHandler(e){
 const b=e.target.closest('button,[data-to]');
 if(!b)return;
 const d=b.dataset;
 if(!('to' in d||'parent' in d||'filter' in d||'week' in d||'row' in d||
   'pick' in d||'film' in d||'setup' in d||'invite' in d||'layout' in d||
   b.id==='historyBtn'||b.id==='historyClose'||b.id==='jumpSettings'))return;
 if(b.id==='historyClose'&&view!=='records')return;
 e.preventDefault();e.stopPropagation();
 if(runningJob||transcoding)return;
 if(b.id==='historyBtn')return go('records');
 if(b.id==='historyClose')return back(history.state?.from==='trend'?'trend':'data');
 if(b.id==='jumpSettings')return measure();
 if(d.to)return go(d.to,{replace:['login','register'].includes(view)&&['login','register'].includes(d.to),test:d.sport,group:d.group||(d.to==='test'?group:'')});
 if(d.parent)return back(d.parent);
 if('filter' in d)return go('tests',{group:d.filter,replace:true});
 if(d.week)return go('training',{week:week+Number(d.week),replace:true});
 if(d.row){
  const r=histCache[Number(d.row)];if(!r)return;
  recordMode=historyModeOf(r);recordKey=trendKey;recordId=r.id;return go('records');
 }
 if('pick' in d)return $('file').click();
 if('film' in d)return window.mobileCamera.open();
 if('setup' in d&&!currentFile){rimCourt.apply(rule(project));return measure()}
 if('invite' in d)return one('#intro [data-duel]').click();
 if('layout' in d)return $(mobile()?'mDesktop':'useMobile').click();
}
document.addEventListener('click',eventHandler,true);
document.addEventListener('click',e=>{
 if(view==='trend'&&e.target.closest('[data-insights]')&&trendKey&&$('aKey')){
  const select=$('aKey');
  if([...select.options].some(o=>o.value===trendKey)){
    select.value=trendKey;select.dispatchEvent(new Event('change'));
  }
 }
});
$('cardSetup').addEventListener('change',()=>{if(view==='measure')paintPage()});
page.addEventListener('change',e=>{if(e.target.id==='pgProtocol'){trendKey=e.target.value;paintPage();$('pgProtocol').focus({preventScroll:true})}});
window.addEventListener('popstate',e=>{
 if(runningJob||transcoding){go('measure',{replace:true});return}
 if(location.hash.startsWith('#court-')||location.hash.startsWith('#jm1:'))return;
 for(const dialog of document.querySelectorAll('dialog[open]')){
   if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();
 }
 depth=e.state?.rim||0;fromUrl(true);
});
document.addEventListener('keydown',e=>{
 if(view==='records'&&e.key==='Escape'&&!document.querySelector('dialog[open]')){e.stopPropagation();go('data')}
},true);
fromUrl(false);
})();

