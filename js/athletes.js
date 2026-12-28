'use strict';
window.roster=(()=>{
  const guest={id:'',name:'游客',goals:{},metrics:[]};
  let people=[],active='',clip='',snapshot=null,days=30,ready=false;
  const get=id=>people.find(a=>a.id===id)||guest;
  const me=()=>get(active),e=escHtml;
  const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
  const box=document.createElement('dialog');
  box.id='athletes';document.body.appendChild(box);
  function show(title,html){
    box.innerHTML='<header><strong>'+title+'</strong><button id="aClose" aria-label="关闭">×</button></header><div class="aBody">'+html+'</div><p role="alert" id="aError"></p>';
    $('aClose').onclick=()=>box.close();
    if(!box.open)box.showModal();
    box.scrollTop=0;
  }
  function guard(fn){return async ev=>{
    ev?.preventDefault();
    try{await fn(ev);}catch(err){
      const msg=err.message||'未能保存，请先导出备份';
      if(box.open)$('aError').textContent=msg;else alert(msg);
    }
  }}
  async function tx(fn){
    const db=await histDB();
    return new Promise((resolve,reject)=>{
      const t=db.transaction(['athletes',HIST_STORE],'readwrite');
      t.oncomplete=()=>{db.close();resolve()};
      t.onabort=()=>{db.close();reject(t.error||Error('本地写入失败'))};
      try{fn(t.objectStore('athletes'),t.objectStore(HIST_STORE))}catch(err){t.abort();reject(err)}
    });
  }
  async function reload(){
    let req;await tx(s=>{req=s.getAll()});people=req.result;
  }
  async function init(){
    try{
      await reload();
      try{active=get(localStorage.getItem(RimAccount.pref('jm-active'))??RimAccount.user?.id).id;guest.height=Number(localStorage.getItem(RimAccount.pref('jm-stature')))||null;}catch{}
      ready=true;
    }catch{guest.name='游客 · 存储不可用'}
    if(!currentFile)bindClip();
    await refreshHistory();
  }
  function bindClip(loading=false){
    clip=active;
    const a=get(clip);
    snapshot={height:a.height||null,weight:a.weight||null,span:a.span||null,reach:a.reach||null};
    if(!loading||currentFile||!$('stature').value)$('stature').value=a.height||'';
    snapshot.height=Number($('stature').value)||null;
    paint();
  }
  function age(a){
    if(!a.birth)return '';
    const d=new Date(),b=new Date(a.birth+'T00:00:00');
    return (d.getFullYear()-b.getFullYear()-Number(d.getMonth()<b.getMonth()||d.getMonth()===b.getMonth()&&d.getDate()<b.getDate()))+' 岁';
  }
  const info=a=>[a.sport,age(a),a.height&&a.height+' cm',a.weight&&a.weight+' kg'].filter(Boolean).join(' · ')||'仅保存在这台设备的浏览器中';
  function paint(){
    const a=me();
    document.querySelectorAll('.athleteSwitch').forEach(x=>x.textContent=a.name+' ▾');
    $('clipOwner').textContent='测试运动员 · '+get(clip).name+' ▾';
    if($('myName')){$('myName').textContent=a.name;$('myDetails').textContent=info(a)}
    if($('mResume'))$('mResume').textContent='返回测量 · '+get(clip).name;
    if(!currentFile)$('personalResult').textContent='';
  }
  async function switchTo(id){
    await flushHistorySave();
    active=get(id).id;
    try{localStorage.setItem(RimAccount.pref('jm-active'),active)}catch{}
    if(!currentFile)bindClip();
    histCache=[];$('histProtocol').value='';$('mProtocol').value='';
    await refreshHistory();box.close();
  }
  function menu(){
    const a=me();
    show('运动员档案',`<div class="aSplit"><section>
    ${[guest,...people].map(p=>`<button class="aPerson" data-person="${p.id}" aria-pressed="${active===p.id}"><b>${e(Array.from(p.name)[0])}</b><span>${e(p.name)}<small>${e(info(p))}</small></span>${p.id===active?'✓':'›'}</button>`).join('')}
    <button id="aNew" class="lime">＋ 添加运动员</button></section>
    <section><h3>${e(a.name)}</h3><p>${e(info(a))}</p>
    ${currentFile?`<p>当前视频归属 · ${e(get(clip).name)}。切换档案只影响下一段视频。</p><button id="aMove">更改当前视频归属</button>`:''}
    ${active?'<button id="aEdit">编辑资料</button><button id="aData">训练数据与目标</button><button id="aBackup">导出个人备份</button>':''}
    <button id="aImport">恢复个人备份</button>
    ${active?'<button class="danger" id="aRemove">删除档案</button>':''}
    <p>同一账号内的档案不单独设密码。游客模式下的档案对本机使用者可见。个人备份包含资料和成绩，不含视频和缩略图。</p></section></div>`);
    box.querySelectorAll('[data-person]').forEach(btn=>btn.onclick=guard(()=>switchTo(btn.dataset.person)));
    $('aNew').onclick=()=>edit(null);
    $('aImport').onclick=()=>$('historyFile').click();
    if(currentFile)$('aMove').onclick=()=>move(null);
    if(active){
      $('aEdit').onclick=()=>edit(a);$('aData').onclick=()=>insights();
      $('aBackup').onclick=guard(async()=>{
        await flushHistorySave();await refreshHistory();
        if(active!==a.id)throw Error('档案已切换，请重试');
        downloadText('JumpMeter-'+a.id.slice(0,8)+'.json',JSON.stringify({format:'jm-athlete-v1',profile:a,records:histCache.map(r=>({...r,thumb:undefined}))}),'application/json');
      });
      $('aRemove').onclick=()=>remove(a);
    }
  }
  const fields={name:['昵称','text',24],birth:['出生日期','date'],sex:['性别',['男','女','其他']],sport:['运动项目','text',32],height:['身高 cm',80,250],weight:['体重 kg',10,400],span:['臂展 cm',50,300],reach:['站立摸高 cm',50,360],foot:['惯用起跳脚',['左脚','右脚','双脚']]};
  function clean(obj){
    const out={};
    for(const [key,[label,min,max]] of Object.entries(fields)){
      const v=obj[key];
      if(v==null||v===''){if(key==='name')throw Error('请填写昵称');continue}
      if(typeof min==='number'){
        if(!Number.isFinite(+v)||+v<min||+v>max)throw Error(label+'超出范围');
        out[key]=+v;
      }else{
        if(typeof v!=='string'||!v.trim()||v.length>(max||16)||Array.isArray(min)&&!min.includes(v))throw Error('请检查'+label);
        if(key==='birth'&&(!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v+'T00:00:00')>new Date()||v<'1900-01-01'||new Date(v).toISOString().slice(0,10)!==v))throw Error('请检查出生日期');
        out[key]=v.trim();
      }
    }
    return out;
  }
  function edit(a){
    show(a?'编辑资料':'新建运动员',`<form id="aForm"><p>只需填写昵称。身高用于新视频的标定，历史成绩保持不变。</p><div class="aFields">${Object.entries(fields).map(([k,[label,min,max]])=>{
      const val=a?.[k]??'';
      return '<label>'+label+(k==='name'?' *':'')+(Array.isArray(min)?'<select name="'+k+'"><option value="">未填写</option>'+min.map(x=>'<option '+(x===val?'selected':'')+'>'+x+'</option>').join('')+'</select>':`<input name="${k}" value="${e(val)}" ${k==='name'?'required':''} ${typeof min==='number'?'type="number" step="0.1" min="'+min+'" max="'+max+'"':'type="'+min+'" maxlength="'+(max||10)+'"'}>`)+'</label>';
    }).join('')}</div><button class="lime">保存并使用</button></form>`);
    $('aForm').onsubmit=guard(async ev=>{
      const data=clean(Object.fromEntries(new FormData(ev.target)));
      if([guest,...people].some(p=>p.id!==a?.id&&p.name===data.name))throw Error('昵称已存在，请换一个昵称');
      const metrics=[...(a?.metrics||[])];
      if(['height','weight','span','reach'].some(k=>a?.[k]!==data[k]))metrics.push({at:new Date().toISOString(),height:data.height,weight:data.weight,span:data.span,reach:data.reach});
      const p={...data,id:a?.id||uid(),goals:a?.goals||{},metrics,workouts:a?.workouts||[]};
      await tx(s=>s.put(p));await reload();await switchTo(p.id);
    });
  }
  function remove(a){
    show('删除运动员',`<p>将永久删除 ${e(a.name)} 的资料、目标和全部 ${histCache.length} 次测试。建议先返回导出个人备份。输入昵称确认。</p><input id="aVerify" autocomplete="off"><button class="danger" id="aDelete">永久删除</button>`);
    $('aDelete').onclick=guard(async()=>{
      if($('aVerify').value!==a.name)throw Error('昵称不匹配');
      await flushHistorySave();
      await tx((s,h)=>{s.delete(a.id);h.openCursor().onsuccess=ev=>{const c=ev.target.result;if(c){if(c.value.owner===a.id)c.delete();c.continue()}}});
      if(currentFile&&clip===a.id){clearTimeout(histTimer);histTimer=null;currentFile=null;location.reload();return}
      await reload();await switchTo('');
    });
  }
  function move(rec){
    const old=rec?.owner||(!rec?clip:'');
    show('更改归属',`<p>这次测试会从 ${e(get(old).name)} 的记录中移出。保留测量时的身体数据和成绩。</p><select id="aDest">${[guest,...people].filter(a=>a.id!==old).map(a=>`<option value="${a.id}">${e(a.name)}</option>`).join('')}</select><button class="lime" id="aConfirm">确认转移</button>`);
    if(!$('aDest').options.length){$('aConfirm').textContent='先创建运动员';$('aConfirm').onclick=()=>edit(null);return}
    $('aConfirm').onclick=guard(async()=>{
      const dest=$('aDest').value;
      await flushHistorySave();
      const id=rec?.id||histId;
      if(id)await tx((s,h)=>{h.get(id).onsuccess=ev=>{const r=ev.target.result;if(r&&(r.owner||'')===old)h.put({...r,owner:dest});}});
      if(!rec||id===histId)clip=dest;
      await switchTo(dest);if(currentFile)compute();
    });
  }
  const goal=p=>me().goals[protocolKey(p)]||0;
  const recent=(rs,d)=>rs.filter(r=>!d||Date.parse(r.created_at)>=Date.now()-86400000*d);
  const scores=rs=>rs.flatMap(r=>r.jumps.filter(j=>j.eligible&&Number.isFinite(j.jump_height_cm)).map(j=>j.jump_height_cm));
  const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
  const best=xs=>xs.reduce((a,b)=>Math.max(a,b),0);
  const keyOf=r=>protocolKey(validProtocol(r.report?.protocol,r.report?.mode));
  function result(rows){
    const p=currentProtocol(),key=protocolKey(p),a=get(clip),v=rows[sel]?.jump_height_cm;
    const prev=allRecords.filter(r=>(r.owner||'')===clip&&r.id!==histId&&keyOf(r)===key&&r.summary?.jumps_included);
    const top=best(scores(prev)),target=a.goals[key],avg=mean(scores(recent(prev,30)));
    const diff=x=>(v>x?'+':'')+(v-x).toFixed(1);
    const labels=[a.name];
    if(rows[sel]?.eligible&&Number.isFinite(v)){
      if(top&&v>top&&v===best(rows.filter(j=>j.eligible).map(j=>j.jump_height_cm)))labels.push('刷新专项最佳');
      if(top)labels.push('较上次最佳 '+diff(prev[0].summary.best_jump_cm)+' cm','较此前最佳 '+diff(top)+' cm');
      if(avg)labels.push('较近 30 天均值 '+diff(avg)+' cm');
      if(target)labels.push(v>=target?'已达目标':'距目标 '+(target-v).toFixed(1)+' cm');

    }
    $('personalResult').textContent=labels.join(' · ');
  }
  function plot(points,label){
    if(!points.length)return '<p>'+label+' · 暂无数据</p>';
    const values=points.flatMap(x=>x.slice(1)).filter(Number.isFinite);
    const min=values.reduce((a,b)=>Math.min(a,b),Infinity)-1,max=best(values)+1;
    const x=i=>12+300*i/Math.max(1,points.length-1),y=v=>10+78*(max-v)/(max-min);
    return '<h4>'+label+'</h4><svg viewBox="0 0 324 110" role="img" aria-label="'+label+'"><path d="M12 10H312M12 49H312M12 88H312" stroke="#394036"/>'+
    ['#d4f564','#81c9ff'].map((color,i)=>{
      const dots=points.map(([at,...vs],n)=>Number.isFinite(vs[i])?[x(n),y(vs[i]),at,vs[i]]:null).filter(Boolean);
      return '<polyline fill="none" stroke="'+color+'" stroke-width="2" points="'+dots.map(d=>d[0]+','+d[1]).join(' ')+'"/>'+dots.map(([u,v,t,h])=>`<circle cx="${u}" cy="${v}" r="3" fill="${color}"><title>${fmtDate(t)} · ${h}</title></circle>`).join('');
    }).join('')+`<text x="8" y="105">${fmtDate(points[0][0]).slice(0,10)}</text><text x="316" text-anchor="end" y="105">${fmtDate(points.at(-1)[0]).slice(0,10)}</text></svg>`;
  }
  function chart(el,p,records){
    const a=me(),set=recent(records,days),xs=p?scores(set):[],top=best(xs);
    const pts=p?set.filter(r=>r.summary.jumps_included).reverse().map(r=>[r.created_at,r.summary.best_jump_cm,r.summary.mean_jump_cm]):[];
    const metrics=a.metrics.filter(m=>!days||Date.parse(m.at)>=Date.now()-days*86400000);
    const groups=new Map();
    for(const r of recent(histCache,days)){
      const pr=validProtocol(r.report?.protocol,r.report?.mode);
      if(!pr||!r.summary.jumps_included)continue;
      const k=protocolLabel(pr);groups.set(k,Math.max(groups.get(k)||0,r.summary.best_jump_cm));
    }
    el.innerHTML=`<section class="aChart"><nav>${[7,30,90,365,0].map(d=>`<button data-days="${d}" aria-pressed="${days===d}">${d===365?'一年':d?d+' 天':'全部'}</button>`).join('')}</nav>
      <p>${protocolLabel(p)} · ${xs.length} 次有效跳跃</p>
      <strong>${top?top.toFixed(1):'—'} <small>最佳 cm</small>　${mean(xs)?.toFixed(1)||'—'} <small>平均 cm</small></strong>
      ${plot(pts,'每次测试 · 最佳与平均 (cm)')}<p>🟢 最佳　🔵 平均　按测试顺序排列</p>
      <h4>各专项最佳 · cm</h4>${Array.from(groups,([k,v])=>`<p>${k}　<b>${v}</b></p><progress max="${best([...groups.values()])}" value="${v}"></progress>`).join('')||'<p>暂无计入成绩</p>'}
      ${plot(metrics.filter(m=>m.weight).map(m=>[m.at,m.weight]),'体重变化 (kg)')}
      <details><summary>身体数据记录 · ${metrics.length}</summary>${metrics.slice().reverse().map(m=>`<p>${fmtDate(m.at)}<br>身高 ${m.height||'—'} cm · 体重 ${m.weight||'—'} kg<br>臂展 ${m.span||'—'} cm · 摸高 ${m.reach||'—'} cm</p>`).join('')}</details></section>`;
    el.querySelectorAll('[data-days]').forEach(btn=>btn.onclick=()=>{days=+btn.dataset.days;chart(el,p,records)});
  }
  function insights(){
    const base=currentProtocol(),opts=new Map([[protocolKey(base),base]]);
    for(const r of histCache){const p=validProtocol(r.report?.protocol,r.report?.mode);if(p)opts.set(protocolKey(p),p)}
    show('训练数据 · '+e(me().name),`<label>专项<select id="aKey">${Array.from(opts,([k,p])=>`<option value="${k}">${protocolLabel(p)}</option>`).join('')}</select></label>
      ${active?'<form id="aGoal"><label>目标高度 cm<input type="number" min="1" max="250" step=".1" id="aValue" placeholder="留空清除"></label><button class="lime">保存目标</button></form>':'<button id="aCreate" class="lime">创建档案以保存目标</button>'}
      <p id="aProgress"></p><div id="aPlot"></div>`);
    const select=$('aKey');
    if(document.body.classList.contains('mobileUI')&&opts.has($('mProtocol').value))select.value=$('mProtocol').value;
    function update(){
      const p=opts.get(select.value),rs=histCache.filter(r=>keyOf(r)===select.value),v=best(scores(rs)),g=goal(p);
      if(active)$('aValue').value=g||'';
      $('aProgress').textContent=g?'目标 '+g+' cm · '+(v>=g?'已达到':v?'还差 '+(g-v).toFixed(1)+' cm':'等待有效成绩'):'';
      chart($('aPlot'),p,rs);
    }
    select.onchange=update;update();
    if(active)$('aGoal').onsubmit=guard(async()=>{
      const p=me(),k=select.value,g=+$('aValue').value;
      const goals={...p.goals};if(g)goals[k]=g;else delete goals[k];
      await tx(s=>s.put({...p,goals}));p.goals=goals;update();window.mobileUI?.refresh();
      $('aError').textContent='目标已保存';
      if(currentFile)result(jumps.map(analyseJump));
    });
    else $('aCreate').onclick=()=>edit(null);
  }
  async function restore(data){
    const p=data.profile;
    if(typeof p?.id!=='string'||!/^[a-f0-9]{32}$/.test(p.id)||!Array.isArray(data.records)||!Array.isArray(p.metrics))throw Error('无效的个人备份');
    const metrics=p.metrics.map(m=>{
      if(!Number.isFinite(Date.parse(m.at)))throw Error('身体记录日期无效');
      const {height,weight,span,reach}=clean({...m,name:'x'});
      return {at:new Date(m.at).toISOString(),height,weight,span,reach};
    });
    const goals={};
    for(const [k,v] of Object.entries(p.goals||{})){
      const [type,start,leg,arms,definition]=k.split('/');
      if(!validProtocol({type,start,leg,arms,definition},type==='BOX'?'box_jump':'vertical_jump')||!Number.isFinite(v)||v<1||v>250)throw Error('目标数据无效');
      goals[k]=v;
    }
    const a={...clean(p),id:p.id,metrics,goals,workouts:RimLeague.log(p.workouts)};
    const records=data.records.length?readHistoryBackup(data.records).map((r,i)=>{
      const {height,weight,span,reach}=clean({...data.records[i].body,name:'x'});
      return {...r,owner:a.id,body:{height,weight,span,reach}};
    }):[];
    if(people.some(x=>x.id!==a.id&&x.name===a.name))a.name=a.name.slice(0,16)+' · '+a.id.slice(0,4);
    const counts={added:0,skipped:0};
    await tx((s,h)=>{
      if(!people.some(x=>x.id===a.id))s.add(a);
      addHistoryRows(h,records,counts);
    });
    await reload();await switchTo(a.id);
    alert('已恢复至 '+me().name+'，新增 '+counts.added+' 次，跳过 '+counts.skipped+' 条重复记录。已存在的档案设置保持不变。');
  }
  box.addEventListener('keydown',ev=>ev.stopPropagation());
  document.addEventListener('click',ev=>{
    if(ev.target.closest('[data-roster],[data-insights]')){
      if(!ready){alert('本地档案尚未就绪，请检查浏览器存储权限。');return}
      if(runningJob||transcoding){alert('请等待本次分析结束');return}
      pauseReview();if(ev.target.closest('[data-roster]'))menu();else insights();
    }
  });
  async function workout(owner,x,remove=false){
    if(!ready||!owner||active!==owner)throw Error('请先选择个人档案');
    const p=me(),item=RimLeague.entry(x);
    let saved;
    await tx(store=>{
      const req=store.get(owner);
      req.onsuccess=()=>{
        const row=req.result;
        if(!row)return;
        const prior=row.workouts||[];
        if(!remove&&prior.length>=10000)return;
        saved=remove?prior.filter(w=>w.id!==item.id):[item,...prior];
        store.put({...row,workouts:saved});
      };
    });
    if(!saved)throw Error('档案已变更或记录已满，请刷新并检查备份。');
    p.workouts=saved;
  }
  return {init,bindClip,paint,move,restore,goal,result,chart,workout,get workouts(){return me().workouts||[]},get displayName(){return me().name},get active(){return active},get clip(){return clip},get snapshot(){return snapshot}};
})();
