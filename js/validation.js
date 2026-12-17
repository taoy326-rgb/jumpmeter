'use strict';
(()=>{
  const C=JMCompare, $=id=>document.getElementById(id);
  let groups=[],dirty=false;
  const make=(tag,text,cls)=>{
    const e=document.createElement(tag);
    if(text!=null)e.textContent=text;
    if(cls)e.className=cls;
    return e;
  };
  const inputOK=()=>{
    const bad=document.querySelector('input:invalid');
    if(bad)bad.reportValidity();
    return !bad;
  };
  const button=(name,action)=>{const b=make('button',name); b.onclick=()=>{if(inputOK())action();}; return b;};
  function table(root,cols){
    const wrap=make('div',null,'scroll'),t=make('table'),head=t.createTHead().insertRow();
    for(const c of cols) head.append(make('th',c));
    const body=t.createTBody(); wrap.append(t);root.append(wrap);
    return values=>{
      const row=body.insertRow();
      for(const x of values)row.insertCell().append(x??'—');
      return row;
    };
  }
  const fmt=n=>n==null?'—':n.toFixed(2);
  function stats(){
    $('summary').replaceChildren();
    for(const g of C.summarize(groups)){
      const card=make('section');
      card.append(make('h2',C.modes[g.mode]+' · '+protocolLabel(g.protocol)+' · '+C.methods[g.method]),make('small',g.version));
      const counts=make('p');
      counts.append(make('strong','有效配对 '+g.paired+' / '+g.references+' 次参考'),
        '　待核对 '+g.pending+'　未计入 '+g.excluded+'　漏检 '+g.missed+'　多检 '+g.extra);
      card.append(counts);
      if(g.statistics.length){
        const add=table(card,['来源','配对数','平均偏差 (cm)','平均绝对误差 (cm)','均方根误差 (cm)','最大绝对误差 (cm)']);
        for(const s of g.statistics)add([C.inputs[s.source],s.n,fmt(s.bias),fmt(s.mae),fmt(s.rmse),fmt(s.max)]);
        if(g.statistics.some(s=>s.n<3))card.append(make('small','部分分组不足 3 对，仅供逐跳核查。'));
      }else card.append(make('p','填入已计入成绩的参考高度后，这里会显示误差。'));
      $('summary').append(card);
    }
    $('state').textContent=dirty?'有未保存的更改，请保存对照 JSON。':'保存对照 JSON 可继续编辑。';
  }
  function changed(){dirty=true;stats();}
  function draw(){
    $('groups').replaceChildren();
    $('intro').hidden=!!groups.length;$('tools').hidden=!groups.length;
    for(const group of groups){
      const section=make('section'),bar=make('div',null,'bar'),heading=make('div');
      heading.append(make('h2',group.name),make('small',C.modes[group.mode]+' · '+protocolLabel(group.protocol)+' · '+group.fps+' fps · '+group.version));
      const label=make('label','参考方法'),method=make('select');
      for(const [key,name] of Object.entries(C.methods)){
        if(group.mode==='box_jump'&&key!=='impulse')continue;
        const option=make('option',name);option.value=key;method.append(option);
      }
      method.value=group.method;
      method.onchange=()=>{
        if(group.rows.some(j=>j.ref!==null)&&!confirm('将已填的参考值全部归到所选方法下？')){method.value=group.method;return;}
        group.method=method.value;changed();
      };
      label.append(method);
      bar.append(heading,label,button('移除',()=>{
        if(!confirm('从当前对照中移除这份报告和已填参考值？'))return;
        groups=groups.filter(g=>g!==group);dirty=groups.length>0;draw();
      }));
      section.append(bar);
      const add=table(section,['跳次','起跳 → 落地帧','来源','判定','成绩 (cm)','试跳编号','参考 (cm)','误差 (cm)','多检']);
      for(const [i,j] of group.rows.entries()){
        const missed=j.status==='missed',name=group.name+' 行 '+(i+1);
        const input=(title,type)=>{
          const field=make('input');field.type=type;field.setAttribute('aria-label',name+' '+title);return field;
        };
        const trial=input('试跳编号','text');trial.maxLength=100;trial.placeholder='选填';trial.value=j.trial;
        trial.oninput=()=>{j.trial=trial.value;changed();};
        const ref=input('参考高度（厘米）','number');ref.min='0.01';ref.max='500';ref.step='any';ref.placeholder='厘米';
        ref.value=j.ref??'';ref.disabled=j.extra;
        const diff=make('span',fmt(C.delta(j)),'error');
        ref.oninput=()=>{
          j.ref=ref.validity.valid&&C.validHeight(ref.valueAsNumber)?ref.valueAsNumber:null;
          diff.textContent=fmt(C.delta(j));changed();
        };
        let extra;
        if(missed){
          extra=button('删除',()=>{
            if((j.ref!=null||j.trial)&&!confirm('删除这条漏检记录？'))return;
            group.rows.splice(i,1);dirty=true;draw();
          });
        }else{
          extra=input('标记为多检','checkbox');extra.checked=j.extra;
          extra.onchange=()=>{
            if(extra.checked && ref.value && !confirm('标为多检会清空本行参考值，继续吗？')){extra.checked=false;return;}
            j.extra=extra.checked;ref.disabled=j.extra;
            if(j.extra){ref.value='';j.ref=null;}
            diff.textContent=fmt(C.delta(j));changed();
          };
        }
        add([j.index??'—',missed?'—':j.tk+' → '+j.ld,C.inputs[j.source],C.states[j.status],j.value?.toFixed(1),trial,ref,diff,extra]);
      }
      section.append(button('＋ 添加漏检试跳',()=>{group.rows.push(C.missed());dirty=true;draw();}));
      $('groups').append(section);
    }
    stats();
  }
  $('load').onclick=()=>{if(inputOK())$('files').click();};
  $('files').onchange=async()=>{
    const files=Array.from($('files').files),errors=[];
    $('groups').inert=true;
    $('files').value='';$('load').disabled=true;
    try{
      for(const f of files){
        try{
          if(f.size>64*1024*1024)throw Error('单个报告须小于 64 MB。');
          const data=JSON.parse((await f.text()).replace(/^\uFEFF/,''));
          groups=C.merge(groups,C.readFile(data));
        }catch(err){errors.push(f.name+'　'+(err instanceof SyntaxError?'JSON 格式不正确。':err.message));}
      }
      $('message').textContent=errors.join('\n');draw();
    }finally{$('load').disabled=false;$('groups').inert=false;}
  };
  function download(json){
    const bad=document.querySelector('input:invalid');
    if(bad){bad.reportValidity();return;}
    const text=json?JSON.stringify({format:'jumpmeter-pairs-v1',groups},null,2):'\uFEFF'+C.csv(groups);
    const a=make('a');
    a.download='JumpMeter-pairs-'+new Date().toISOString().slice(0,10)+(json?'.json':'.csv');
    a.href=URL.createObjectURL(new Blob([text],{type:json?'application/json':'text/csv;charset=utf-8'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    if(json){dirty=false;stats();$('state').textContent='已请求下载，请在下载列表确认文件已保存。';}
  }
  $('save').onclick=()=>download(true);$('export').onclick=()=>download(false);
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true;}});
})();
