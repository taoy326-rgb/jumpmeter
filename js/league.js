'use strict';
// Shared contract for offline stats, host-managed WebRTC rooms and the HTTP service.
const RimLeague=(()=>{
  const {validProtocol:valid,protocolKey:key}=typeof module==='undefined'?{validProtocol,protocolKey}:require('./protocol.js');
  const sports=['篮球','力量','弹跳','跑步','球类','其他'];
  function day(d=new Date()){
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function entry(x){
    if(!x||typeof x.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(x.date)||day(new Date(x.date+'T12:00:00'))!==x.date||
       !sports.includes(x.sport)||!Number.isInteger(x.minutes)||x.minutes<1||x.minutes>720||!Number.isInteger(x.rpe)||x.rpe<0||x.rpe>10||
       typeof x.id!=='string'||!/^[a-f0-9]{32}$/.test(x.id))throw Error('请检查训练日期、时长和强度');
    return {id:x.id,date:x.date,sport:x.sport,minutes:x.minutes,rpe:x.rpe};
  }
  function log(xs){
    if(xs==null)return [];
    if(!Array.isArray(xs)||xs.length>10000||new Set(xs.map(x=>x?.id)).size!==xs.length)throw Error('训练记录过多或重复');
    return xs.map(entry);
  }
  function weeks(xs,now=new Date()){
    const days=Array.from({length:14},(_,i)=>day(new Date(now.getFullYear(),now.getMonth(),now.getDate()+i-13,12)));
    const totals=days.map(()=>0);let n=0;
    for(const x of xs){const i=days.indexOf(x.date);if(i>=0)totals[i]+=x.minutes*x.rpe;if(i>=7)n++}
    const sum=arr=>arr.reduce((a,b)=>a+b,0);
    return {days:days.slice(7),totals:totals.slice(7),current:sum(totals.slice(7)),previous:sum(totals.slice(0,7)),n};
  }
  function stats(rows,p){
    const sessions=[];
    if(p)for(const r of rows){
      if(key(valid(r.report?.protocol,r.report?.mode))!==key(p)||!Number.isFinite(Date.parse(r.created_at)))continue;
      const scores=(r.jumps||[]).filter(j=>j?.eligible===true&&j.valid!==false&&Number.isFinite(j.jump_height_cm)&&j.jump_height_cm>0);
      if(!scores.length)continue;
      const best=scores.reduce((a,b)=>a.jump_height_cm>=b.jump_height_cm?a:b);
      sessions.push({at:r.created_at,cm:best.jump_height_cm,n:scores.length});
    }
    sessions.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    const previous=sessions.slice(1,6).map(s=>s.cm).sort((a,b)=>a-b),n=previous.length;
    const baseline=n>=3?(previous[Math.floor((n-1)/2)]+previous[Math.floor(n/2)])/2:null;
    return {sessions,baseline,pb:sessions.reduce((m,s)=>Math.max(m,s.cm),0)||null};
  }
  const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  const token=x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x);
  const protocol=p=>valid(p,'vertical_jump');
  const cleanName=s=>typeof s==='string'&&/^[\p{L}\p{N}_ -]{1,16}$/u.test(s)&&s.trim()===s?s:null;
  const score=x=>Number.isInteger(x)&&x>0&&x<=2500;
  function room(raw,max=12){
    const p=protocol(raw);
    if(!p)throw Error('专项无效');
    const members=new Map();
    let version=0;
    function put(id,row){
      if(!token(id)||!cleanName(row?.name)||!score(row?.mm)||key(protocol(row?.p))!==key(p))return '请检查昵称、成绩和测试条件';
      const old=members.get(id);
      if(!old&&members.size>=max)return '房间已满';
      if(old&&old.name!==row.name)return '请沿用首次提交的昵称';
      if(!old&&[...members.values()].some(r=>r.name.toLowerCase()===row.name.toLowerCase()))return '昵称被占用，请换一个';
      if(!old||old.mm<row.mm){members.set(id,{name:row.name,mm:row.mm});version++}
      return '';
    }
    return {put,get version(){return version},snapshot:()=>({p,max,version,rows:[...members.values()].sort((a,b)=>b.mm-a.mm)})};
  }
  function relayLink({p,rows}){
    const bytes=new TextEncoder().encode(JSON.stringify([key(p),rows.map(r=>[r.name,r.mm])]));
    return '#court-r-'+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  function relayRoom(hash){
    if(typeof hash!=='string'||hash.length>1800||!/^#court-r-[\w-]+$/.test(hash))return null;
    try{
      const text=atob(hash.slice(9).replaceAll('-','+').replaceAll('_','/'));
      const [k,rows]=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(text,c=>c.charCodeAt(0))));
      const [type,start,leg,arms,definition]=k.split('/');
      const p=protocol({type,start,leg,arms,definition});
      if(!p||key(p)!==k||!Array.isArray(rows)||rows.length>12)return null;
      const board=room(p);
      for(const [name,mm] of rows)if(board.put(uid(),{name,mm,p}))return null;
      return board;
    }catch{return null}
  }
  return {sports,day,entry,log,weeks,stats,uid,token,protocol,cleanName,score,room,relayLink,relayRoom};
})();
if(typeof module!=='undefined')module.exports=RimLeague;
