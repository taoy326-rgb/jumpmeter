'use strict';
// Offline paired measurements. No raw estimate or box height may substitute
// for an accepted result. Preserve exclusions so that coverage stays visible.
const JMCompare = (() => {
  const protocolTools=typeof module!=='undefined'?require('./protocol.js'):{validProtocol,protocolKey,protocolLabel};
  const modes = {vertical_jump:'纵跳',box_jump:'跳箱'};
  const methods = {impulse:'测力台 · 起跳速度法',flight:'测力台 · 滞空时间法',video:'视频 · 人工逐帧滞空时间法'};
  const states = {accepted:'已计入',review:'待复核',retake:'需重拍',unavailable:'无高度',missed:'漏检'};
  const inputs = {auto:'自动识别',manual:'手动标记',unknown:'其他来源',missed:'漏检'};
  const validHeight = n=>Number.isFinite(n)&&n>0&&n<=500;
  const positive = n=>Number.isSafeInteger(n)&&n>0;
  function check(ok,msg='文件格式不正确，请从测量结果导出单次 JSON。'){
    if(!ok) throw Error(msg);
  }
  function readReport(r){
    check(r?.app==='JumpMeter prototype' && Object.hasOwn(modes,r.mode) && Array.isArray(r.jumps)
      && typeof r.app_version==='string' && typeof r.video?.file==='string');
    check(r.jumps.length<=10000 && validRate(r.video.fps));
    const seen=new Set();
    const rows=r.jumps.map(j=>{
      check(positive(j?.index)&&!seen.has(j.index)&&Number.isSafeInteger(j.takeoff_frame)&&
        j.takeoff_frame>=0&&Number.isSafeInteger(j.landing_frame)&&j.landing_frame>j.takeoff_frame);
      seen.add(j.index);
      check(Object.hasOwn(states,j.status)&&j.status!=='missed'&&j.eligible===(j.status==='accepted'),
        '请使用含成绩判定的新版单次 JSON。');
      const value=j.eligible?j.jump_height_cm:null;
      check(!j.eligible || validHeight(value),'成绩缺失或单位异常。');
      const source=j.edited_by_user?'manual':/^auto/.test(j.detection)?'auto':/^manual/.test(j.detection)?'manual':'unknown';
      return {index:j.index,tk:j.takeoff_frame,ld:j.landing_frame,value,source,status:j.status,
        trial:'',ref:null,extra:false};
    });
    return {name:r.video.file,version:r.app_version,fps:r.video.fps,mode:r.mode,protocol:protocolTools.validProtocol(r.protocol,r.mode),method:'impulse',rows};
  }
  function validRate(v){return Number.isFinite(v)&&v>0&&v<=10000;}
  function missed(){
    return {index:null,tk:null,ld:null,value:null,source:'missed',status:'missed',trial:'',ref:null,extra:false};
  }
  function key(g) {return JSON.stringify([g.name,g.version,g.mode,g.fps,protocolTools.protocolKey(g.protocol)]);}
  function readFile(data){
    if(data?.format!=='jumpmeter-pairs-v1') return [readReport(data)];
    check(Array.isArray(data.groups)&&data.groups.length>0);
    return data.groups.map(g=>{
      check(g && Array.isArray(g.rows)&&Object.hasOwn(methods,g.method)&&
        (g.mode==='vertical_jump'||g.method==='impulse'));
      const r=readReport({app:'JumpMeter prototype',app_version:g.version,video:{fps:g.fps,file:g.name},
        mode:g.mode,protocol:g.protocol,jumps:g.rows.filter(j=>j.status!=='missed').map(j=>({
          index:j.index,takeoff_frame:j.tk,landing_frame:j.ld,eligible:j.status==='accepted',status:j.status,
          jump_height_cm:j.value,detection:j.source}))});
      r.method=g.method;
      let i=0;
      r.rows=g.rows.map(j=>{
        const row=j.status==='missed'?missed():r.rows[i++];
        check(row.source===j.source && typeof j.trial==='string' && j.trial.length<=100 &&
          typeof j.extra==='boolean' && (j.ref===null||validHeight(j.ref)) &&
          (!j.extra||(!j.ref && j.status!=='missed')));
        return {...row,trial:j.trial,ref:j.ref,extra:j.extra};
      });
      return r;
    });
  }
  function merge(current,added){
    const ids=new Set(current.map(key));
    for(const group of added){
      check(!ids.has(key(group)),'相同文件名、版本、模式和帧率的报告已存在。请先移除重复报告或区分原始文件名。');
      ids.add(key(group));
    }
    return current.concat(added);
  }
  const delta=j=>!j.extra && j.status==='accepted' && validHeight(j.value)&&validHeight(j.ref)?j.value-j.ref:null;
  function summarize(groups){
    const blocks=new Map();
    for(const g of groups){
      const id=JSON.stringify([g.mode,g.method,g.version,protocolTools.protocolKey(g.protocol)]);
      if(!blocks.has(id)) blocks.set(id,{mode:g.mode,protocol:g.protocol,method:g.method,version:g.version,rows:[]});
      for (const row of g.rows) blocks.get(id).rows.push(row);
    }
    return [...blocks.values()].map(({mode,protocol,method,version,rows})=>{
      const references=rows.filter(j=>!j.extra && validHeight(j.ref)).length;
      const missed=rows.filter(j=>j.status==='missed').length;
      const extra=rows.filter(j=>j.extra).length;
      const excluded=rows.filter(j=>!j.extra&&j.status!=='missed'&&j.status!=='accepted').length;
      const pending=rows.length-extra-references;
      const statistics=Object.keys(inputs).filter(k=>k!=='missed').flatMap(source=>{
        const errs=rows.filter(j=>j.source===source).map(delta).filter(Number.isFinite);
        const n=errs.length;
        if(!n)return [];
        const avg=fn=>errs.reduce((s,e)=>s+fn(e),0)/n;
        return [{source,n,bias:avg(e=>e),mae:avg(Math.abs),rmse:Math.sqrt(avg(e=>e*e)),max:errs.reduce((m,x)=>Math.max(m,Math.abs(x)),0)}];
      });
      const paired=statistics.reduce((s,t)=>s+t.n,0);
      return {mode,protocol,method,version,references,paired,pending,missed,extra,excluded,statistics};
    });
  }
  function csv(groups){
    const q=value=>{
      let s=String(value??'');
      if(typeof value==='string' && /^[\s\u0000-\u001f]*[=+@\-]/.test(s)) s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    const lines=[['file','version','mode','fps','reference_method','trial_id','jump','takeoff_frame','landing_frame','source','status','extra','app_cm','reference_cm','error_cm','protocol']];
    for(const g of groups) for(const j of g.rows){
      const e=delta(j);
      lines.push([g.name,g.version,g.mode,g.fps,g.method,j.trial,j.index,j.tk,j.ld,j.source,j.status,j.extra,j.value,j.ref,e===null?null:+e.toFixed(6),protocolTools.protocolKey(g.protocol)]);
    }
    return lines.map(line=>line.map(q).join(',')).join('\r\n');
  }
  return {modes,methods,states,inputs,missed,readFile,merge,summarize,delta,csv,validHeight};
})();
if(typeof module!=='undefined') module.exports=JMCompare;
