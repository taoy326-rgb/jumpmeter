'use strict';
// One protocol per clip. Only canonical values can become comparison keys.
const protocols = {
  FREE:['自由纵跳',null,'选择实际起跳方式，起跳和落地应在同一高度。'],
  CMJ:['CMJ · 叉腰反向跳','fixed','双手叉腰，从站立快速下蹲并立即起跳。'],
  CMJA:['CMJA · 摆臂反向跳','swing','从站立快速下蹲，配合摆臂起跳。'],
  SJ:['SJ · 静蹲跳','fixed','双手叉腰，保持静蹲后直接起跳，避免再次下蹲。'],
  DJ:['DJ · 下落反弹跳',null,'从台上迈下，只保留触地后反弹至再次落地的跳次。请删除初次下落误检。'],
  POGO:['POGO · 连续弹跳',null,'连续小幅弹跳，逐次核对起落帧。短腾空可能漏检，可手动补跳。'],
  BOX:['跳箱',null,'']
};
const armNames={fixed:'叉腰',swing:'摆臂'};
const startNames={standing:'原地',approach:'助跑',drop:'下落反弹',repeat:'连续'};
const legNames={both:'双脚',left:'左脚',right:'右脚'};
const definitionNames={flight:'腾空时间法',ascent:'上升时间法'};
function protocolValue(type,arms,start,leg){
  if(typeof type!=='string'||!Object.hasOwn(protocols,type))return null;
  const required=protocols[type][1];
  const origin=type==='DJ'?'drop':type==='POGO'?'repeat':type==='FREE'||type==='BOX'?null:'standing';
  return {type,arms:required||arms,start:origin||start,leg,definition:type==='BOX'?'ascent':'flight'};
}
function currentProtocol(){
  return protocolValue(isBoxMode()?'BOX':($('testType').value||'FREE'),($('testArms').value||'swing'),($('testStart').value||'standing'),($('testLeg').value||'both'));
}
function protocolLabel(p){
  return p?[p.type==='FREE'?'自由纵跳':p.type==='BOX'?'跳箱':p.type,startNames[p.start],legNames[p.leg],armNames[p.arms]].join(' · '):'未分类';
}
function validProtocol(p,mode){
  if(!p||!['vertical_jump','box_jump'].includes(mode)||(p.type==='BOX')!==(mode==='box_jump'))return null;
  const clean=protocolValue(p.type,p.arms,p.start,p.leg);
  if(!clean||(!['standing','approach'].includes(p.start)&&!['DJ','POGO'].includes(p.type)))return null;
  if(!Object.keys(armNames).includes(p.arms)||!Object.keys(legNames).includes(p.leg))return null;
  return Object.keys(clean).every(k=>clean[k]===p[k])?clean:null;
}
function protocolKey(p){return p?[p.type,p.start,p.leg,p.arms,p.definition].join('/'):'legacy';}
function groupRecords(records,select,preferred){
  const groups=new Map();
  for(const r of records){
    const p=validProtocol(r.report?.protocol,r.report?.mode),key=protocolKey(p);
    if(!groups.has(key))groups.set(key,{p,rows:[]});
    groups.get(key).rows.push(r);
  }
  const keys=Array.from(groups.keys()).sort((a,b)=>Number(a==='legacy')-Number(b==='legacy'));
  const key=[select.value,preferred,...keys].find(k=>groups.has(k));
  select.replaceChildren(...keys.map(k=>{
    const g=groups.get(k);
    const opt=document.createElement('option');opt.value=k;
    opt.textContent=protocolLabel(g.p)+' ('+g.rows.length+')';return opt;
  }));
  select.parentElement.hidden=!keys.length;
  if(key)select.value=key;
  const {p,rows}=groups.get(key)||{p:null,rows:[]};
  let sum=0,n=0;
  for(const r of rows)for(const j of r.jumps||[])if(j.eligible&&Number.isFinite(j.jump_height_cm)){sum+=j.jump_height_cm;n++;}
  return {rows,p,mean:n?Math.round(sum/n*10)/10:null};
}
function updateProtocol(){
  const p=currentProtocol();
  $('testType').parentElement.hidden=p.type==='BOX';
  $('testArms').value=p.arms;
  $('testArms').disabled=!!protocols[p.type][1];
  $('testStart').parentElement.hidden=['DJ','POGO'].includes(p.type);
  $('testStart').disabled=!['FREE','BOX'].includes(p.type);
  if(!$('testStart').parentElement.hidden)$('testStart').value=p.start;
  $('testHint').textContent=protocols[p.type][2]+'本视频所有跳次共用此设置。';
}
if(typeof document!=='undefined' && document.getElementById('testType')){
$('reboundCheck').onclick=()=>{
  const j=jumps[sel];
  if(!j||currentProtocol().type!=='DJ'||runningJob||transcoding)return;
  const pair=j.takeoff+'/'+j.landing;
  j.reboundPair=j.reboundPair===pair?null:pair;
  compute();
};
for(const id of ['testType','testArms','testStart','testLeg']){
  $(id).onchange=()=>{
    updateProtocol();
    if(currentFile)compute();
  };
}
}

if(typeof module!=='undefined')module.exports={validProtocol,protocolKey,protocolLabel,protocolValue};
