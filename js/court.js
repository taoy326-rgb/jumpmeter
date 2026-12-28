'use strict';
(()=>{
const L=RimLeague,root=document.documentElement,esc=escHtml,api=document.querySelector('meta[name=rimup-rooms]').content==='api';
const dialog=document.createElement('dialog');
dialog.id='ruDialog';dialog.setAttribute('aria-labelledby','ruTitle');document.body.append(dialog);
dialog.addEventListener('keydown',e=>e.stopPropagation());
const note=msg=>{if($('ruStatus'))$('ruStatus').textContent=msg};
const cm=n=>n.toFixed(1);
const controls=(id,label,primary=false)=>'<button type="button" id="'+id+'" class="'+(primary?'ruCta':'')+'">'+label+'</button>';
function show(title,html){
  pauseReview();
  dialog.innerHTML='<div class="ruHead"><div><small>RIMUP　/　跃场</small><h2 id="ruTitle">'+title+'</h2></div><button aria-label="关闭" id="ruClose">×</button></div><div class="ruBody">'+html+'<p role="status" id="ruStatus"></p></div>';
  $('ruClose').onclick=()=>dialog.close();
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
// Keep both images mounted. Only their opacity changes during a theme transition.
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let paused=false,timer;
try{paused=localStorage.getItem('rimup.pause')==='1'}catch{}
function theme(flight){
  root.dataset.kit=flight?'flight':'arena';
  document.querySelector('#intro .ruTheme').textContent='主场　/　'+(flight?'荧光':'烈焰')+'　⇄';
  document.querySelector('.ruEdition span').textContent=flight?'02':'01';
}
function controlsState(){
  document.querySelectorAll('.ruPause').forEach(b=>{
    b.hidden=motion.matches;
    b.textContent=paused?'▶':'Ⅱ';
    b.title=paused?'继续轮播':'暂停轮播';
    b.setAttribute('aria-label',b.title);
  });
}
function schedule(){
  clearTimeout(timer);
  if(paused||motion.matches||document.hidden)return;
  timer=setTimeout(()=>{
    const cover=document.querySelector(document.body.dataset.view?'.jmPoster':document.body.classList.contains('mobileUI')?'.mHero':'.jmPoster');
    const rect=cover?.getBoundingClientRect();
    if(rect?.height&&rect.bottom>0&&rect.top<innerHeight&&!document.querySelector('dialog[open]')&&
       (!document.body.classList.contains('mobileUI')||document.body.dataset.screen==='home')){
      theme(root.dataset.kit!=='flight');
    }
    schedule();
  },6000);
}
try{theme(localStorage.getItem('rimup.theme')==='flight')}catch{theme(false)}
const restart=()=>{controlsState();schedule()};
motion.addEventListener('change',restart);
document.addEventListener('visibilitychange',schedule);
window.addEventListener('pageshow',schedule);
window.addEventListener('pagehide',()=>clearTimeout(timer));
const projects=[
  ['垂直爆发力',[
    ['FREE','FREE','自由纵跳','按实际动作设置起跳脚和手臂动作，起落地面应等高。'],
    ['CMJ','CMJ','叉腰反向跳',protocols.CMJ[2]],
    ['SJ','SJ','静蹲跳',protocols.SJ[2]],
    ['CMJA','CMJA','摆臂反向跳',protocols.CMJA[2]]]],
  ['反应力量 · RSI',[
    ['DJ','DJ','下落反弹跳','从台上迈下，触地后立即反弹。核对反弹起落帧，标记首次触地并确认反弹，查看 RSI。'],
    ['POGO','POGO','连续弹跳','逐跳标记起跳前的首次触地，查看触地时间和单跳 RSI。']]],
  ['专项跳跃',[
    ['RUN','RUN','助跑跳','助跑后起跳，落回同一高度。可在测量设置中选择左脚或右脚。'],
    ['BOX','BOX','跳箱','从地面起跳，落到箱子上。侧面固定拍摄，用上升时间估算高度。']]]
];
const centers=document.querySelectorAll('.ruTests');
const cards=projects.flatMap(g=>g[1]);
function selection(p){
  const id=p.type==='FREE'&&p.start==='approach'?'RUN':p.type;
  const item=cards.find(x=>x[0]===id);
  for(const center of centers){
    center.querySelectorAll('[data-test]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.test===id)));
    center.querySelector('output').textContent=item[2]+'　·　'+item[3];
  }
  controlsState();
}
function apply(p){
  $('boxMode').checked=p.type==='BOX';
  $('modeCmj').checked=p.type!=='BOX';
  if(p.type!=='BOX')$('testType').value=p.type;
  $('testStart').value=p.start==='approach'?'approach':'standing';
  $('testArms').value=p.arms;
  $('testLeg').value=p.leg;
  setModeUI();
  try{localStorage.setItem('jm-mode',isBoxMode()?'box':'cmj')}catch{}
  $('cardSetup').dispatchEvent(new Event('change',{bubbles:true}));
}
for(const center of centers){
  center.innerHTML='<div class="ruTestTitle"><strong>测试中心</strong><span>SELECT TEST</span></div><div class="ruGrid">'+projects.map(([name,items])=>
    '<div class="ruGroup"><h3>'+name+'</h3><div>'+items.map(([id,code,title])=>
    '<button type="button" data-test="'+id+'"><b>'+code+'</b><span>'+title+'</span></button>').join('')+'</div></div>').join('')+'</div><output aria-live="polite"></output>';
  center.onclick=e=>{
    const b=e.target.closest('[data-test]');
    if(!b||runningJob||transcoding)return;
    const id=b.dataset.test,run=id==='RUN';
    const p=protocolValue(run?'FREE':id,'swing',run?'approach':'standing','both');
    if(document.body.classList.contains('mobileUI'))window.mobileUI.prepare(p);
    else if(!currentFile)apply(p);
  };
}
restart();
function selected(){
  const displayed=window.rimPages?.selected();
  if(displayed)return displayed;
  if(document.body.classList.contains('mobileUI')){
    const plan=window.mobileUI.plan();
    if(plan)return plan;
    const id=$('mProtocol').value;
    const p=histCache.find(r=>protocolKey(r.report?.protocol)===id)?.report?.protocol;
    if(p)return p;
    if(document.querySelector('#mobileRoot [data-mode=box_jump][aria-pressed=true]'))return protocolValue('BOX','swing','standing','both');
    if(isBoxMode())return protocolValue('FREE','swing','standing','both');
  }
  return currentProtocol();
}
let session=null;
function refresh(){
  const p=currentProtocol(),s=L.stats(histCache,p),w=L.weeks(roster.workouts);
  window.rimPages?.refresh();
  // A deep-linked room can open before the active athlete's records have loaded.
  if(session?.board&&dialog.open&&$('ruRows')&&!$('ruName')&&
     L.stats(histCache,session.board.p).sessions.some(x=>L.score(Math.round(x.cm*10))))renderRoom(session);
  selection(document.body.classList.contains("mobileUI")&&window.mobileUI.plan()||p);
  $('ruPB').textContent=s.pb?cm(s.pb)+' cm':'查看趋势';
  $('ruPB').parentElement.title=protocolLabel(p);
  $('ruLoad').textContent=w.n?w.current+' AU':'记录训练';
}
window.rimCourt={refresh,selection,apply,projects};
$('cardSetup').addEventListener('change',refresh);refresh();
function trend(){
  const ps=new Map();
  const add=p=>{if(p)ps.set(protocolKey(p),p)};
  add(selected());
  histCache.forEach(r=>add(validProtocol(r.report?.protocol,r.report?.mode)));
  show('专项趋势','<p>'+esc(roster.displayName)+' · 仅统计同条件下计入成绩的跳次。</p><select id="ruProtocol" aria-label="测试专项">'+[...ps].map(([k,p])=>'<option value="'+esc(k)+'">'+esc(protocolLabel(p))+'</option>').join('')+'</select><div id="ruAnalysis"></div>'+controls('ruGoal','设置目标与查看完整数据　↗'));
  const render=()=>{
    const p=ps.get($('ruProtocol').value),{sessions,baseline,pb}=L.stats(histCache,p),recent=sessions[0];
    if(!recent){$('ruAnalysis').innerHTML='<p>还没有本专项的有效测试。导入一段视频，核对起跳帧和落地帧后再来。</p>';return}
    const delta=recent.cm-baseline;
    $('ruAnalysis').innerHTML='<p>最近一次最佳</p><b class="ruBig">'+cm(recent.cm)+' <small>cm</small></b><p>个人最佳 '+cm(pb)+' cm　·　'+sessions.length+' 次测试</p>'+
      (baseline===null?'<p>再积累 '+(4-sessions.length)+' 次同条件有效测试，就能与个人基线比较。</p>':
      '<p>此前 '+Math.min(sessions.length-1,5)+' 次测试最佳值的中位数为 '+cm(baseline)+' cm。最近一次相差 '+(delta>0?'+':'')+cm(delta)+' cm。小幅变化也可能来自标帧误差。</p>')+
      '<h3>最近测试</h3>'+sessions.slice(0,8).map(s=>'<div class="ruRow"><span>'+esc(fmtDate(s.at))+'<small>'+s.n+' 跳计入</small></span><b>'+cm(s.cm)+' cm</b></div>').join('');
  };
  $('ruProtocol').onchange=render;render();
  $('ruGoal').onclick=()=>{dialog.close();document.querySelector('header [data-insights]').click();if($('aKey')&&[...$('aKey').options].some(o=>o.value===$('ruProtocol').value)){$('aKey').value=$('ruProtocol').value;$('aKey').dispatchEvent(new Event('change'))}};
}
function training(){
  const owner=roster.active;
  if(!owner){
    show('训练日志','<p>先创建或选择运动员。训练日志将保存在这台设备的个人档案里，并随个人备份导出。</p>'+controls('ruRoster','选择运动员',true));
    $('ruRoster').onclick=()=>{dialog.close();document.querySelector('header [data-roster]').click()};return;
  }
  const logs=roster.workouts.slice().sort((a,b)=>b.date.localeCompare(a.date));
  const w=L.weeks(logs),max=Math.max(1,...w.totals);
  show('训练日志','<p>'+esc(roster.displayName)+'　/　近 7 天 · '+w.n+' 次训练</p><b class="ruBig">'+w.current+' <small>AU</small></b>'+
    '<div class="ruWeek">'+w.days.map((d,i)=>'<span>'+w.totals[i]+'<i style="height:'+Math.round(76*w.totals[i]/max)+'px"></i>'+d.slice(5).replace('-','/')+'</span>').join('')+'</div>'+
    '<p>前 7 天合计 '+w.previous+' AU。每次负荷 = 训练分钟数 × 整节训练的主观强度（0–10）。仅反映已记录的训练量。</p>'+
    '<form id="ruForm"><div class="ruPair"><label>训练项目<select name="sport">'+L.sports.map(s=>'<option>'+s+'</option>').join('')+'</select></label><label>训练日期<input type="date" name="date" required max="'+L.day()+'" value="'+L.day()+'"></label></div>'+
    '<label>时长（分钟）<input name="minutes" type="number" inputmode="numeric" min="1" max="720" required placeholder="例如 45"></label>'+
    '<label>主观强度　<output id="ruEffort">5 / 10</output><input id="ruRange" name="rpe" type="range" value="5" min="0" max="10" step="1">0 休息　·　5 较难　·　10 最大努力</label>'+
    '<button class="ruCta">保存到个人档案</button></form><h3>最近训练</h3>'+
    logs.slice(0,12).map((x,i)=>'<div class="ruRow"><span>'+x.sport+'　'+x.minutes*x.rpe+' AU<small>'+x.date+' · '+x.minutes+' 分钟 × '+x.rpe+'</small></span><button class="ruMini" data-remove="'+i+'">移除</button></div>').join(''));
  $('ruRange').oninput=e=>$('ruEffort').textContent=e.target.value+' / 10';
  async function save(btn,item,remove){
    btn.disabled=true;
    try{await roster.workout(owner,item,remove);refresh();if(dialog.open&&dialog.contains(btn)){training();note(remove?'已移除':'已保存')}}catch(e){note(e.message);btn.disabled=false}
  }
  $('ruForm').onsubmit=e=>{
    e.preventDefault();const x=Object.fromEntries(new FormData(e.target));
    save(e.target.querySelector('button'),{...x,minutes:+x.minutes,rpe:+x.rpe,id:L.uid()},false);
  };
  dialog.querySelectorAll('[data-remove]').forEach(btn=>btn.onclick=()=>{
    if(!btn.dataset.confirm){btn.dataset.confirm='yes';btn.textContent='再次确认';return}
    save(btn,logs[+btn.dataset.remove],true);
  });
}
// Room data never contains a video, local record id, or athlete identity.
function labels(){
  document.querySelectorAll('.ruTeamLabel').forEach(b=>b.textContent=session?'返回比赛':b.tagName==='B'?'创建房间':'队内赛');
  $('ruReturn').hidden=!session;
}
const back=document.createElement('button');
back.id='ruReturn';back.dataset.court='team';back.textContent='队内赛　↗';back.hidden=true;
$('cardVideo').insertAdjacentElement('afterbegin',back);
function cleanup(s){
  if(session!==s)return;
  session=null;clearInterval(s.timer);clearTimeout(s.timeout);clearTimeout(s.expire);s.peer?.destroy();labels();
}
function failed(s,msg){
  if(s!==session)return;
  cleanup(s);
  if(dialog.open&&$('ruRoom')){
    show('连接已结束','<p>'+esc(msg)+'</p>'+controls('ruRetry','重试',true)+(s.p?controls('ruRelay','新建接力榜 · 不用直连'):'')+controls('ruSolo','改用好友目标链接'));
    if($('ruRelay'))$('ruRelay').onclick=()=>relay(L.room(s.p));
    $('ruRetry').onclick=()=>start(s.join,s.p);
    $('ruSolo').onclick=()=>{dialog.close();document.querySelector('#intro [data-duel]').click()};
  }
}
async function request(op,body){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
    const res=await fetch('/api/'+op,{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'},signal:controller.signal,credentials:'omit'});
    if(res.status===204)return null;
    const data=await res.json();
    if(!res.ok)throw Object.assign(Error(data.error||'服务不可用'),{status:res.status});
    return data;
  }finally{clearTimeout(timer)}
}
function receive(s,data){
  if(session!==s||!data)return;
  const p=L.protocol(data.p);
  if(!p||(s.p&&protocolKey(p)!==protocolKey(s.p))||!Array.isArray(data.rows)||data.rows.length>64||!Number.isSafeInteger(data.version)||data.version<0||
      !data.rows.every(r=>L.cleanName(r?.name)&&L.score(r.mm)))return;
  if(s.board&&data.version<=s.board.version)return;
  s.p=p;s.board=data;clearTimeout(s.timeout);
  if(dialog.open&&$('ruRoom')){if(!$('ruRows'))renderRoom(s);else draw(s)}
}
function draw(s){
  const rows=s.board.rows;
  let rank=0;
  $('ruRows').innerHTML=rows.length?rows.map((r,i)=>{
    if(!i||r.mm!==rows[i-1].mm)rank=i+1;
    return '<div class="ruRow"><span>'+String(rank).padStart(2,'0')+'　'+esc(r.name)+'</span><b>'+cm(r.mm/10)+' cm</b></div>';
  }).join(''):'<p>还没有成绩，来投第一跳。</p>';
}
function initPeer(s){
  const peer=s.peer=new Peer('rimup-'+(s.join?L.uid():s.id),{...PEER_OPTS,debug:0});
  const peers=new Set();
  const broadcast=()=>{const data=s.host.snapshot();receive(s,data);for(const c of peers)if(c.open)c.send(data)};
  s.broadcast=broadcast;
  peer.on('error',e=>{
    if(!s.join&&e.type==='peer-unavailable')return;
    failed(s,'无法连上房间。请检查网络，并确认房主页面仍在前台。');
  });
  peer.on('disconnected',()=>failed(s,'联机服务中断，请重新连接。'));
  peer.on('connection',c=>{
    if(s.join||peers.size>=11||c.serialization!=='json'){c.close();return}
    peers.add(c);const drop=()=>peers.delete(c);
    c.on('close',drop);c.on('error',drop);
    setTimeout(()=>{if(!c.open){drop();c.close()}},15000);
    c.on('open',()=>c.send(s.host.snapshot()));
    let last=0;
    c.on('data',m=>{
      if(Date.now()-last<700||!peers.has(c))return;
      last=Date.now();
      const err=s.host.put(c.peer.slice(6),m);
      c.send({ack:err});if(!err)broadcast();
    });
  });
  peer.on('open',()=>{
    if(session!==s)return;
    if(!s.join){s.host=L.room(s.p);broadcast();return}
    const c=s.conn=peer.connect('rimup-'+s.id,{serialization:'json',reliable:true});
    c.on('data',m=>{
      if(typeof m?.ack==='string'&&m.ack.length<100){if(session===s&&$('ruRows'))note(m.ack||'已提交，每人保留最高成绩。');return}
      receive(s,m);
    });
    c.on('close',()=>failed(s,'房主已离开或房间已满。'));c.on('error',()=>failed(s,'连接失败，请重新打开邀请。'));
  });
}
async function start(join,p){
  if(session)return;
  const s=session={join,id:join||L.uid(),p,player:L.uid(),name:'',board:null};
  s.timeout=setTimeout(()=>failed(s,'连接超时，请检查网络或请房主重新邀请。'),16000);
  s.expire=setTimeout(()=>failed(s,'本场比赛已结束。'),7200000);
  labels();renderRoom(s);
  try{
    if(!api){initPeer(s);return}
    const data=join?await request('board',{id:join}):await request('create',{p});
    if(session!==s)return;
    if(!join){s.id=data.id;s.owner=data.owner}
    receive(s,data);
    s.timer=setInterval(async()=>{
      if(s.busy||document.hidden||!dialog.open||!$('ruRows'))return;
      s.busy=true;
      try{receive(s,await request('board',{id:s.id,version:s.board?.version}));if(s.lost){note('连接已恢复');s.lost=false}}
      catch(e){if(e.status===404)failed(s,e.message);else if(session===s&&$('ruRows')){s.lost=true;note('暂时离线，正在重试…')}}
      finally{s.busy=false}
    },3000);
  }catch(e){failed(s,e.status?e.message:'连接失败，请检查网络后重试。')}
}
function relay(host){
  const board=host.snapshot();
  const s=session={relay:true,host,board,p:board.p,player:L.uid(),name:''};
  s.broadcast=()=>{s.board=host.snapshot();renderRoom(s);$('ruShare').open=true;note('已更新，请把新链接发给下一位队友。')};
  labels();renderRoom(s);
}
function renderRoom(s){
  if(!s.board){
    show('正在连接','<p id="ruRoom">正在连接比赛房间…</p>'+controls('ruCancel','取消连接'));
    $('ruCancel').onclick=()=>{cleanup(s);dialog.close()};return;
  }
  const url=location.origin+location.pathname+(s.relay?L.relayLink(s.board):'#court-'+(api?'s':'p')+'-'+s.id);
  const p=s.p,scores=L.stats(histCache,p).sessions.filter(x=>L.score(Math.round(x.cm*10)));
  show(s.relay?'接力榜':'队内赛','<p id="ruRoom">'+esc(protocolLabel(p))+'<br>'+(s.relay?'最多 12 人。链接包含所有参赛昵称和分数，持链接者可查看、修改和转发。按顺序接力，旧链接不会同步，分支不会合并。':api?'最多 64 人 · 创建后 2 小时结束':'点对点 · 最多 12 人 · 房主须保持页面在线')+'</p>'+
    '<details id="ruShare"><summary>邀请队友　·　链接与二维码</summary><div class="ruCode">'+qrSvg(url,'ruQR')+'</div><input id="ruURL" aria-label="邀请网址" readonly value="'+esc(url)+'">'+controls('ruCopy','复制邀请链接')+(navigator.share?controls('ruNative','分享给队友'):'')+'</details>'+
    '<h3>本场排名</h3><div id="ruRows"></div><p>同分并列。只展示每人最高值，均由参与者自行提交，未经裁判核验。</p>'+
    (scores.length?'<label>参赛昵称<input id="ruName" maxlength="16" autocomplete="off" value="'+esc(s.name)+'" placeholder="1–16 个字，不必使用真名"></label>'+
      '<label>选择测试（仅当前档案的同专项有效成绩）<select id="ruScore">'+scores.slice(0,100).map((x,i)=>'<option value="'+i+'">'+cm(x.cm)+' cm　·　'+esc(fmtDate(x.at))+'</option>').join('')+'</select></label>'+
      controls('ruSend',s.relay?'加入接力榜并生成新链接':'提交昵称和所选成绩',true):'<p>本档案还没有本项目的有效成绩。</p>')+
    controls('ruMeasure','按比赛条件测一跳',!scores.length)+controls('ruLeave',s.relay?'退出接力榜':s.join?'离开比赛':'结束比赛'));
  draw(s);
  if($('ruNative'))$('ruNative').onclick=()=>navigator.share({title:'RIMUP 跃场',url}).catch(e=>{if(e.name!=='AbortError')note('请改用复制邀请链接')});
  $('ruCopy').onclick=async()=>{
    const field=$('ruURL');
    try{await navigator.clipboard.writeText(field.value);$('ruCopy').textContent='已复制'}catch{field.focus();field.select();note('请手动复制链接')}
  };
  const owner=roster.active;
  if($('ruSend'))$('ruSend').onclick=async e=>{
    const btn=e.target,name=$('ruName').value.trim(),item=scores[+$('ruScore').value];
    if(!L.cleanName(name)){note('昵称限 1–16 个文字、数字、空格、横线或下划线。');return}
    if(owner!==roster.active||!L.stats(histCache,p).sessions.some(x=>x.at===item.at&&x.cm===item.cm)){note('成绩已变动，重新打开比赛查看。');return}
    const row={name,mm:Math.round(item.cm*10),p};
    s.name=name;btn.disabled=true;
    try{
      if(api&&!s.relay)receive(s,await request('score',{id:s.id,player:s.player,row}));
      else if(s.join){
        if(!s.conn?.open)throw Error('连接已断开');
        note('等待房主确认…');s.conn.send(row);return;
      }else{
        const err=s.host.put(s.player,row);if(err)throw Error(err);s.broadcast();
      }
      if(dialog.contains(btn))note('已提交，每人保留最高成绩。');
    }catch(e){if(dialog.contains(btn))note(e.message||'提交失败')}
    finally{setTimeout(()=>btn.disabled=false,800)}
  };
  $('ruMeasure').onclick=()=>{
    if(currentFile&&protocolKey(currentProtocol())!==protocolKey(p)){note('已有其他项目的视频，请先结束当前测试或另开页面加入。');return}
    if(!currentFile){
      $('modeCmj').checked=true;$('testType').value=p.type;$('testArms').value=p.arms;$('testLeg').value=p.leg;
      if(['standing','approach'].includes(p.start))$('testStart').value=p.start;
      setModeUI();document.querySelector('#mobileRoot [data-mode=vertical_jump]').click();
      try{localStorage.setItem('jm-mode',isBoxMode()?'box':'cmj')}catch{}
      $('cardSetup').dispatchEvent(new Event('change',{bubbles:true}));
    }
    dialog.close();
    if(window.rimPages)window.rimPages.measure();
    else if(document.body.classList.contains('mobileUI'))mobileUI.go('measure');
    else if(!currentFile)$('file').click();
    else $('cardVideo').scrollIntoView({block:'start'});
  };
  $('ruLeave').onclick=async e=>{
    if(!s.join&&!s.relay&&e.target.dataset.arm!=='1'){e.target.dataset.arm='1';e.target.textContent='确认结束全队比赛';return}
    try{if(api&&s.owner)await request('end',{id:s.id,owner:s.owner})}
    catch(err){if(err.status!==404){note('无法结束，请稍后重试。');return}}
    cleanup(s);dialog.close();
    if(location.hash.startsWith('#court-'))history.replaceState(null,'',location.pathname+location.search);
  };
}
function team(){
  if(session){renderRoom(session);return}
  if(location.hash.startsWith('#court-r-')){
    const host=L.relayRoom(location.hash);
    if(host){relay(host);return}
    history.replaceState(null,'',location.pathname+location.search);
    show('链接无效','<p>接力榜不完整，请向队友索取最新链接。</p>');return;
  }
  const invite=/^#court-([ps])-([a-f0-9]{32})$/.exec(location.hash);
  if(invite&&api!==(invite[1]==='s')){show('无法加入','<p>此链接与本站运行模式不兼容，请使用房主发来的完整链接。</p>');return}
  if(location.protocol==='file:'){show('队内赛','<p>联网比赛需要从网站打开。</p><a href="https://taoy326-rgb.github.io/jumpmeter/">前往线上首页</a>');return}
  const ps=new Map();
  const add=p=>{const clean=L.protocol(p);if(clean)ps.set(protocolKey(clean),clean)};
  add(selected());
  histCache.forEach(r=>add(r.report?.protocol));
  for(const t of ['FREE','CMJ','CMJA','SJ','DJ','POGO'])add(protocolValue(t,'swing','standing','both'));
  show(invite?'队友邀请你加入':'队内赛',(!invite?'<label>本场比赛条件<select id="ruGame">'+[...ps].map(([k,p])=>'<option value="'+esc(k)+'">'+esc(protocolLabel(p))+'</option>').join('')+'</select></label>':'')+
    '<p>'+(api?'房间保留两小时，最多 64 人。':'最多 12 人，房主需保持页面在线，最长两小时。通过 PeerJS 建立直连，网络地址可能对连接方可见。')+
    '只向信任的队友分享链接。持链接者可查看排名，离开后已提交的成绩保留到比赛结束。</p><p>只有主动提交后，参赛昵称和成绩才会进入榜单。视频、运动员资料和训练日志留在本机。</p>'+
    controls('ruStart',invite?'加入房间':'创建实时房间',true)+(!invite?controls('ruRelay','接力榜　·　无需同时在线')+'<p>接力榜按顺序转发含昵称与成绩的链接，每次提交生成新链接。</p>':''));
  if(!invite)$('ruRelay').onclick=()=>relay(L.room(ps.get($('ruGame').value)));
  $('ruStart').onclick=()=>start(invite?.[2]||null,invite?null:ps.get($('ruGame').value));
}
document.addEventListener('click',e=>{
  if(e.target.closest('.ruPause')){
    paused=!paused;
    try{localStorage.setItem('rimup.pause',paused?'1':'0')}catch{}
    restart();
  }
  if(e.target.closest('.ruTheme')){
    schedule();
    theme(root.dataset.kit!=='flight');try{localStorage.setItem('rimup.theme',root.dataset.kit)}catch{}
  }
  const b=e.target.closest('[data-court]');
  if(!b||runningJob||transcoding)return;
  ({load:training,trend,team})[b.dataset.court]?.();
});
const incoming=()=>{if(location.hash.startsWith('#court-')&&!currentFile&&!runningJob&&!transcoding)team()};
window.addEventListener('hashchange',incoming);
window.addEventListener('pagehide',()=>{if(session)cleanup(session)});
incoming();
})();
