'use strict';
const RimShowcase=(()=>{
 const {protocolKey:key,validProtocol:valid}=typeof module==='undefined'?{protocolKey,validProtocol}:require('./protocol.js');
 function seriesFor(records,p,metric,days=0,now=new Date()){
   if(!p||metric==='rsi'&&!['DJ','POGO'].includes(p.type))return [];
   const from=new Date(now.getFullYear(),now.getMonth(),now.getDate()-days+1);
   const result=[];
   records.forEach((r,index)=>{
     const at=Date.parse(r.created_at);
     if(!Number.isFinite(at)||days&&(at<+from||at>+now)||key(valid(r.report?.protocol,r.report?.mode))!==key(p))return;
     let best=0;
     for(const j of r.jumps||[]){
       if(j?.eligible!==true||j.valid===false||!Number.isFinite(j.jump_height_cm)||j.jump_height_cm<=0)continue;
       const value=metric==='rsi'?(j.reactive?.coarse?null:j.reactive?.rsi_m_s):j.jump_height_cm;
       if(Number.isFinite(value)&&value>best)best=value;
     }
     if(best)result.push({index,at,best});
   });
   return result.sort((a,b)=>a.at-b.at||b.index-a.index);
 }
 function rankRows(rows){
   let rank=0;
   return rows.slice().sort((a,b)=>b.mm-a.mm).map((r,i,all)=>{
     if(!i||r.mm!==all[i-1].mm)rank=i+1;
     return {...r,rank,gap:all[0].mm-r.mm};
   });
 }
 if(typeof module!=='undefined')return {seriesFor,rankRows};
 const themes={blue:['电光','css/player.webp','#548fff','#040c21'],orange:['烈焰','css/arena.webp','#ff7339','#180b07'],green:['荧光','css/flight.webp','#caff42','#0a130c']};
 let theme='blue',metric='height',days=0,owner,previous='',generation=0,blobURL='';
 function dispose(){
   generation++;
   if(blobURL){URL.revokeObjectURL(blobURL);blobURL=''}
 }
 function player(p,menu){
   const stats=RimLeague.stats(histCache,p),goal=p?roster.goal(p):0,ok=!!stats.pb;
   return '<div class="sxStudio"><div class="sxPrint"><canvas id="sxCanvas" width="1080" height="1350" role="img" aria-label="专项能力卡预览"></canvas></div>'+
    '<div class="pgPanel sxSettings"><div class="pgKicker">PLAYER EDITION　/　'+escHtml(roster.displayName)+'</div><h3>'+(ok?'我的专项成绩':'等待有效成绩')+'</h3>'+menu+
    (ok?'<div class="sxStats">'+[['个人最佳',stats.pb.toFixed(1)+' cm'],['最近最佳',stats.sessions[0].cm.toFixed(1)+' cm'],['有效测试',stats.sessions.length+' 次'],['有效跳次',stats.sessions.reduce((v,x)=>v+x.n,0)+' 跳']].map(([l,v])=>'<div>'+l+'<b>'+v+'</b></div>').join('')+'</div>':'<p>完成一次有效测试后即可保存成绩海报。参考值仍可在历史记录中查看。</p>')+
    (goal&&ok?'<div class="sxGoal"><span>目标 '+goal+' cm</span><b>'+(stats.pb>=goal?'已达成':'还差 '+(goal-stats.pb).toFixed(1)+' cm')+'</b><progress max="'+goal+'" value="'+Math.min(stats.pb,goal)+'"></progress></div>':'')+
    '<fieldset class="sxThemes"><legend>海报风格</legend>'+Object.entries(themes).map(([id,[label,,color]])=>'<button data-style-id="'+id+'" aria-pressed="'+(theme===id)+'" style="--swatch:'+color+'">'+label+'</button>').join('')+'</fieldset>'+
    (ok?'<label class="sxName"><input id="sxNamed" type="checkbox"> 在海报上显示档案昵称</label><a class="pgBtn primary" id="sxDownload" download="RIMUP-'+p.type+'-PB.png" aria-disabled="true">保存高清海报 ↓</a>':
    '<button class="pgBtn primary" data-to="tests">开始测试 ↗</button>')+
    '<p id="sxNotice" role="status">仅统计同一测试条件下的有效成绩。海报不包含原视频、生日或文件名。</p></div></div>';
 }
 async function paint(p){
   dispose();
   const canvas=$('sxCanvas'),turn=generation,link=$('sxDownload'),ctx=canvas.getContext('2d');
   if(link){link.removeAttribute('href');link.setAttribute('aria-disabled','true')}
   const [,src,accent,base]=themes[theme];
   const {sessions,pb}=RimLeague.stats(histCache,p),winner=sessions.find(s=>s.cm===pb),date=winner?RimLeague.day(new Date(winner.at)):'';
   const label=p?protocolLabel(p):'等待首次测量';
   const display=winner&&$('sxNamed').checked?roster.displayName:'RIMUP ATHLETE';
   canvas.setAttribute('aria-label',winner?label+' · 个人最佳 '+pb.toFixed(1)+' 厘米 · '+date:'完成有效测试后解锁成绩海报');
   function box(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
   function type(s,x,y,size,color='white',max=960,slant=false){
     ctx.fillStyle=color;ctx.font=(slant?'italic 1000 ':'bold ')+size+'px Arial, "Microsoft YaHei", sans-serif';ctx.fillText(s,x,y,max)
   }
   const photo=new Image();photo.src=src;
   try{await photo.decode()}catch{}
   if(turn!==generation)return;
   box(0,0,1080,1350,base);
   if(photo.naturalWidth){
     const scale=Math.max(1080/photo.width,1110/photo.height);
     const w=photo.width*scale,h=photo.height*scale;
     ctx.drawImage(photo,(1080-w)*(theme==='blue'?.5:.58),Math.min(0,(1110-h)*.22),w,h);
   }
   const shadow=ctx.createLinearGradient(0,0,0,1130);
   shadow.addColorStop(0,base+'a0');shadow.addColorStop(.44,base+'00');shadow.addColorStop(.85,base+'ed');shadow.addColorStop(1,base);
   box(0,0,1080,1190,shadow);
   const side=ctx.createLinearGradient(0,0,885,0);
   side.addColorStop(0,base+'ed');side.addColorStop(.72,base+'00');box(0,0,1080,1110,side);
   ctx.save();ctx.transform(1,0,-.32,1,0,0);
   for(let i=0;i<3;i++)box(97+i*27,63,17,47,accent);
   ctx.restore();
   type('RIMUP',166,112,68,'white',350,true);
   type('跃场   /   ATHLETE SERIES',614,103,30,'#ffffff',392);
   box(66,150,946,2,'#ffffff66');
   type('PERSONAL',58,265,76,accent,470,true);
   type('BEST',51,379,139,'#ffffff',450,true);
   type(p?p.type:'JUMP',64,449,43,'#ffffff',435,true);
   type(winner?pb.toFixed(1):'—',42,853,302,'#ffffff',755,true);
   type('CM',822,852,86,accent,197,true);
   type(label,66,940,43,'#ffffff',940);
   box(66,990,946,2,'#ffffff59');
   const metrics=[['最近最佳',winner?sessions[0].cm.toFixed(1)+' cm':'—'],['有效测试',winner?sessions.length+' 次':'—'],['最佳日期',winner?date:'—']];
   metrics.forEach(([a,b],i)=>{type(a,67+i*311,1061,32,'#c5cbda');type(b,67+i*311,1130,50,'white',304)});
   box(0,1190,1080,160,accent);
   type(display,64,1291,65,'#080e16',670,true);
   type('下一跳，刷新自己',746,1280,29,'#080e16',291);
   if(!link)return;
   const failed=()=>{if(turn===generation)$('sxNotice').textContent='图片保存失败，请在联网网页中重试。'};
   try{canvas.toBlob(blob=>{
    if(turn!==generation)return;
    if(!blob)return failed();
    blobURL=URL.createObjectURL(blob);link.href=blobURL;link.removeAttribute('aria-disabled');
   },'image/png')}catch{failed()}
 }
 function chart(p){
   if(previous!==key(p)||owner!==roster.active){
     if(owner!==roster.active)days=0;
     owner=roster.active;metric='height';previous=key(p);
   }
   return '<div class="pgPanel sxChart"><div class="sxChartHead"><h3>成绩走势</h3><div class="sxSwitch">'+
      (['DJ','POGO'].includes(p.type)?[['height','跳高'],['rsi','RSI']].map(([m,label])=>'<button data-metric="'+m+'" aria-pressed="'+(metric===m)+'">'+label+'</button>').join(''):'')+'</div></div>'+
      '<div class="sxWindow">'+[[7,'7 天'],[30,'30 天'],[90,'90 天'],[0,'全部']].map(([d,l])=>'<button data-days="'+d+'" aria-pressed="'+(days===d)+'">'+l+'</button>').join('')+'</div><div id="sxGraph"></div></div>';
 }
 function graph(p){
   const host=$('sxGraph'),points=seriesFor(histCache,p,metric,days),rsi=metric==='rsi';
   const precision=rsi?2:1,unit=rsi?'m/s':'cm',n=points.length;
   if(!n){
     host.innerHTML='<p class="sxNoData">'+(rsi?'这段时间还没有有效 RSI。请核对反弹跳次，并标记起跳前的首次触地。':'这段时间没有有效跳高记录。换个时间范围，或完成一次有效测试。')+'</p>';
     return;
   }
   const low=points.reduce((a,x)=>Math.min(a,x.best),Infinity);
   const peak=points.reduce((a,x)=>Math.max(a,x.best),0);
   const pad=Math.max((peak-low)*.2,rsi?.05:1),floor=Math.max(low-pad,0),ceiling=peak+pad;
   const x=i=>n===1?240:16+i*448/(n-1),y=v=>175-150*(v-floor)/(ceiling-floor);
   const path='M'+points.map((v,i)=>x(i).toFixed(1)+' '+y(v.best).toFixed(1)).join('L');
   const date=i=>RimLeague.day(new Date(points[i].at));
   host.innerHTML='<div class="sxLegend">区间最佳 <b>'+peak.toFixed(precision)+' '+unit+'</b>　·　'+n+' 次测试</div>'+
    '<div class="sxPlot"><svg viewBox="0 0 480 192" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="sxTint" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#aaff54" stop-opacity=".28"/><stop offset="1" stop-color="#aaff54" stop-opacity="0"/></linearGradient></defs>'+
    '<path d="M0 25H480M0 100H480M0 175H480" stroke="#fff2" stroke-dasharray="6 6"/><path fill="url(#sxTint)" d="'+path+' L'+x(n-1)+' 192 H'+x(0)+' Z"/>'+
    '<path class="sxTrace" d="'+path+'" fill="none" pathLength="1" stroke="#ceff5c" stroke-width="3" stroke-linejoin="round"/>'+
    (n<=32?points.map((v,i)=>'<circle cx="'+x(i)+'" cy="'+y(v.best)+'" r="4" fill="#ceff5c"/>').join(''):'')+
    '<path id="sxGuide" stroke="white" stroke-opacity=".55" stroke-dasharray="4 4"/><circle id="sxDot" r="8" fill="#121410" stroke="#fff" stroke-width="4"/></svg>'+
    '<span>'+ceiling.toFixed(precision)+'</span><span>'+floor.toFixed(precision)+'</span></div>'+
    '<div class="sxAxis"><b>'+date(0)+'</b><span>按测试次序</span><b>'+(n>1?date(n-1):'')+'</b></div>'+
    '<input type="range" id="sxRange" aria-label="逐次查看测试" min="0" max="'+(n-1)+'" value="'+(n-1)+'" '+(n===1?'disabled':'')+'>'+
    '<button class="pgLine" id="sxPoint"><span></span><b></b></button><p>每点取当次视频中最高的有效'+(rsi?' RSI':'跳高')+'。选择成绩可查看原记录。</p>';
   const range=$('sxRange'),point=$('sxPoint');
   const update=i=>{
     const a=points[i],stamp=fmtDate(new Date(a.at).toISOString()),value=a.best.toFixed(precision)+' '+unit;
     range.value=i;range.setAttribute('aria-valuetext',stamp+'，'+value);
     point.dataset.row=a.index;
     point.querySelector('span').textContent=stamp;
     point.querySelector('b').textContent=value+' ↗';
     $('sxDot').setAttribute('cx',x(i));$('sxDot').setAttribute('cy',y(a.best));
     $('sxGuide').setAttribute('d','M'+x(i)+' 0V192');
   };
   range.oninput=()=>update(+range.value);
   const plot=host.querySelector('.sxPlot svg');
   plot.onclick=e=>{
     const rect=plot.getBoundingClientRect();
     update(Math.max(0,Math.min(n-1,Math.round(((e.clientX-rect.left)*480/rect.width-16)/448*(n-1)))));
   };
   update(n-1);
 }
 function board(rows){
   if(!rows.length)return '<p>还没有成绩，和队友跳一场。</p>';
   return '<div class="sxBoard">'+rankRows(rows).map(r=>'<div class="sxRank medal'+Math.min(r.rank,4)+'"><em>'+String(r.rank).padStart(2,'0')+'</em><span>'+escHtml(r.name)+'<small>'+(r.gap?'距榜首 '+(r.gap/10).toFixed(1)+' cm':'本场领先')+'</small></span><b>'+(r.mm/10).toFixed(1)+' <small>cm</small></b></div>').join('')+'</div>';
 }
 function mount(p){
   if($('sxCanvas')){
     paint(p);
     document.querySelectorAll('[data-style-id]').forEach(b=>b.onclick=()=>{
       theme=b.dataset.styleId;
       for(const el of b.parentNode.querySelectorAll('button'))el.setAttribute('aria-pressed',el===b);
       paint(p);
     });
     if($('sxNamed'))$('sxNamed').onchange=()=>paint(p);
   }
   if($('sxGraph')){
     graph(p);
     document.querySelectorAll('#pages [data-metric],#pages [data-days]').forEach(b=>b.onclick=()=>{
       if(b.dataset.metric)metric=b.dataset.metric;else days=Number(b.dataset.days);
       for(const el of b.parentNode.querySelectorAll('button'))el.setAttribute('aria-pressed',el===b);
       graph(p);
     });
   }
 }
 return {dispose,player,chart,mount,board};
})();
if(typeof module!=='undefined')module.exports=RimShowcase;
