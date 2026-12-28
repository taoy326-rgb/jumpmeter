// JumpMeter · 历史记录（IndexedDB）
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- history: every measured session is kept in this browser (IndexedDB), video not stored ----------
let histId = null, histThumb = null, histTimer = null, histCache = [];
const HIST_DB = (typeof RimAccount==='undefined'?'jumpmeter':RimAccount.dbName), HIST_STORE = 'history';
function histDB() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no indexedDB'));
    const rq = indexedDB.open(HIST_DB, 2);
    rq.onupgradeneeded = event => {
      for(const name of [HIST_STORE,'athletes'])if(!rq.result.objectStoreNames.contains(name))rq.result.createObjectStore(name,{keyPath:'id'});
      if(!event.oldVersion&&typeof RimAccount!=='undefined'&&RimAccount.user){
        const {id,name}=RimAccount.user;
        rq.transaction.objectStore('athletes').add({id,name,goals:{},metrics:[],workouts:[]});
      }
    };
    rq.onblocked=()=>historyMessage('请关闭其他旧版 JumpMeter 标签页后重试。');
    rq.onsuccess = () => {rq.result.onversionchange=()=>rq.result.close();res(rq.result)}; rq.onerror = () => rej(rq.error);
  });
}
async function histTx(mode, fn) {
  const db = await histDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(HIST_STORE, mode), st = tx.objectStore(HIST_STORE);
    tx.onabort = () => { db.close(); rej(tx.error || new Error('本地存储操作未完成。')); };
    let out;
    tx.oncomplete = () => { db.close(); res(out && 'result' in out ? out.result : undefined); };
    try { out = fn(st); } catch (e) { tx.abort(); rej(e); }
  });
}
const histAll = () => histTx('readonly', st => st.getAll());
// Check the owner in the same transaction as the write. A stale tab must
// not reassign records transferred to another athlete.
const histPut = rec => histTx('readwrite',st=>{
  const get=st.get(rec.id);
  get.onsuccess=()=>{
    if(get.result&&(get.result.owner||'')!==rec.owner){st.transaction.abort();return}
    if(get.result)rec.created_at=get.result.created_at;
    try{st.put(rec)}catch{st.transaction.abort()}
  };
});
const histDel = id => histTx('readwrite', st => st.delete(id));
const histClearAll = (id) => histTx('readwrite',st=>{
  st.openCursor().onsuccess=e=>{const c=e.target.result;if(c){if((c.value.owner||'')===id)c.delete();c.continue();}};
});

function histSnapshotThumb() {
  try {
    if (!video.videoWidth) return null;
    const w = 192, hgt = Math.round(w * video.videoHeight / video.videoWidth);
    const c = document.createElement('canvas'); c.width = w; c.height = Math.min(hgt, 256);
    c.getContext('2d').drawImage(reviewImage(), 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}
let histPending=null,saveRevision=0,readRevision=0;
function saveNotice(message,failed=false){
  const el=$('jmSave');
  if(!el)return;
  el.hidden=!message;el.textContent=message;el.dataset.error=String(failed);
  if(failed){
    const retry=document.createElement('button');
    retry.textContent='重试保存';
    retry.onclick=()=>{scheduleHistorySave();flushHistorySave()};
    el.append(' ',retry);
  }
}
function scheduleHistorySave() {
  saveRevision++;
  saveNotice(currentFile&&jumps.some(j=>j.takeoff!=null&&j.landing>j.takeoff)?'正在保存到本机…':'');
  clearTimeout(histTimer);
  histTimer = setTimeout(flushHistorySave, 450);
}
function flushHistorySave() {
  if (histTimer==null) return histPending;
  clearTimeout(histTimer);histTimer=null;
  return saveHistory(saveRevision);
}
async function saveHistory(revision=saveRevision) {
  if (!currentFile || !jumps.some(j => j.takeoff != null && j.landing != null && j.landing > j.takeoff)) return histPending;
  try {
    const rep = buildReport(false);
    if (!rep.jumps.length) return;
    const now = new Date().toISOString();
    if (!histId) histId = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (!histThumb) histThumb = histSnapshotThumb();
    const manual = jumps.map((j, i) => (!j.auto || j.takeoff !== j.auto.takeoff || j.landing !== j.auto.landing) ? i + 1 : null).filter(Boolean);
    const old = allRecords.find(r => r.id === histId);
    const rec = { id: histId, owner:window.roster?.clip||'', body:window.roster?.snapshot, created_at: old ? old.created_at : now, updated_at: now, file: rep.video.file, fps: rep.video.fps,
                  fps_source: typeof fpsSource !== 'undefined' ? fpsSource : null, thumb: histThumb, manual_jumps: manual,
                  summary: rep.summary, jumps: rep.jumps, report: rep };
    // Snapshot immediately, before any await can change the active clip.
    const previous=histPending;
    const job=(async()=>{
      if(previous)await previous;
      await histPut(rec);
      if(revision===saveRevision&&histId===rec.id)saveNotice('✓ 已保存到本机');
      await refreshHistory();
    })().catch(e=>{
      console.warn('history save failed',e);
      if(revision===saveRevision&&histId===rec.id)saveNotice('保存失败，请重试或导出 JSON。',true);
      historyMessage('本地保存失败，请在结果区导出 JSON。');
    });
    histPending=job;
    await job;
    if(histPending===job)histPending=null;
  } catch(e){
    console.warn('history snapshot failed',e);
    if(revision===saveRevision)saveNotice('无法生成记录，请核对标记。',true);
  }
}
const fmtDate = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const escHtml = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Normalize in memory only. Older sessions remain untouched in IndexedDB.
function historyForDisplay(rec) {
  const rows = rec.jumps ?? rec.report?.jumps;
  if (!Array.isArray(rows)) return rec;
  const protocol=validProtocol(rec.report?.protocol,rec.report?.mode);
  const jumps = rows.map(row=>scoreJump(protocol?.type==='DJ'&&row.rebound_confirmed!==true
    ? {...row,suspect:true,problems:row.problems?.length?row.problems:['尚未确认触地后的反弹']} : row));
  const summary = summarizeJumps(jumps);
  return { ...rec, jumps, summary, report: { ...rec.report, jumps, summary } };
}
let allRecords=[];
async function refreshHistory() {
  const read=++readRevision;
  try { const records=await histAll();if(read!==readRevision)return;allRecords = records.map(historyForDisplay).sort((a, b) => a.created_at < b.created_at ? 1 : -1); }
  catch { if(read!==readRevision)return;allRecords = []; $('historyNote').textContent = '这个浏览器不支持本地存储（IndexedDB），历史记录无法保存。'; }
  histCache=allRecords.filter(r=>(r.owner||'')===(window.roster?.active||''));
  window.roster?.paint();
  window.rimCourt?.refresh();
  $('historyCount').textContent = histCache.length || '';
  window.mobileUI?.refresh();
  if (!$('historyPanel').hidden) renderHistory();
}
function histTrendSVG(recs) {
  const pts = recs.filter(r => r.summary && r.summary.best_jump_cm != null).slice().reverse();
  if (pts.length < 2) return '';
  const W = 540, H = 150, L = 34, Rr = 12, T = 14, B = 24;
  const ys = pts.map(r => r.summary.best_jump_cm);
  let lo = Math.min(...ys), hi = Math.max(...ys); const pad = Math.max(2, (hi - lo) * .2); lo = Math.floor(lo - pad); hi = Math.ceil(hi + pad);
  const x = i => L + (W - L - Rr) * (pts.length === 1 ? .5 : i / (pts.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const line = pts.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(ys[i]).toFixed(1)}`).join('');
  const area = line + `L${x(pts.length - 1).toFixed(1)},${H - B}L${x(0).toFixed(1)},${H - B}Z`;
  const grid = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.07)"/>
    <text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="rgba(255,255,255,.65)">${Math.round(v)}</text>`).join('');
  const bestI = ys.indexOf(Math.max(...ys));
  const dots = pts.map((r, i) => `<circle cx="${x(i)}" cy="${y(ys[i])}" r="${i === bestI ? 4.5 : 3}" fill="${i === bestI ? 'var(--accent)' : '#151515'}" stroke="var(--accent)" stroke-width="1.5"><title>${fmtDate(r.created_at)} · ${ys[i]} cm</title></circle>`).join('');
  const lab = (i, anchor) => `<text x="${x(i)}" y="${H - 6}" text-anchor="${anchor}" font-size="10" fill="rgba(255,255,255,.65)">${fmtDate(pts[i].created_at).slice(5, 10)}</text>`;
  return `<div class="label" style="margin-bottom:6px">最好成绩趋势（cm）</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="每次测试最好成绩的变化">
    <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4f564" stop-opacity=".18"/><stop offset="1" stop-color="#d4f564" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#hg)"/><path d="${line}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>${dots}
    ${lab(0, 'start')}${lab(pts.length - 1, 'end')}</svg>`;
}
const historyTabs = {vertical_jump:'histVertical',box_jump:'histBox',unknown:'histUnknown'};
const historyNames = {vertical_jump:'纵跳',box_jump:'跳箱',unknown:'旧记录'};
let historyFilter = null;
function historyModeOf(rec) {
  const value = rec.report?.mode;
  return Object.hasOwn(historyTabs,value) ? value : 'unknown';
}
function historyMessage(text) {
  if($('athletes')?.open&&$('aError'))$('aError').textContent=text;
  $('historyStatus').hidden = !text;
  $('historyStatus').textContent = text;
}
function readHistoryBackup(data) {
  const check = ok => { if (!ok) throw Error('文件格式不符。请选择历史记录中“导出全部 JSON”得到的备份。'); };
  check(Array.isArray(data) && data.length && data.length<=10000);
  return data.map(r=>{
    check(typeof r?.id==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(r.id) &&
      typeof r.created_at==='string' && Number.isFinite(Date.parse(r.created_at)) &&
      typeof r.file==='string' && Number.isFinite(r.fps) && r.fps>0 && r.fps<=10000 &&
      Array.isArray(r.jumps) && r.jumps.length && r.jumps.length<=10000 &&
      (!r.manual_jumps || (Array.isArray(r.manual_jumps) && r.manual_jumps.every(Number.isSafeInteger))));
    const seen=new Set();
    for (const j of r.jumps) {
      check(Number.isSafeInteger(j?.index) && j.index>0 && !seen.has(j.index) &&
        Number.isSafeInteger(j.takeoff_frame) && j.takeoff_frame>=0 &&
        Number.isSafeInteger(j.landing_frame) && j.landing_frame>j.takeoff_frame &&
        [j.raw_estimate_cm,j.jump_height_cm].every(v=>v==null||Number.isFinite(v)) &&
        [j.problems,j.warnings].every(v=>v==null || (Array.isArray(v)&&v.every(x=>typeof x==='string'))));
      seen.add(j.index);
    }
    // Rebuild the rollups. Never reuse embedded markup, thumbnails or remote URLs.
    const report={...r.report};
    delete report.trajectory; delete report.scan;
    return historyForDisplay({id:r.id,created_at:new Date(r.created_at).toISOString(),updated_at:r.updated_at,
      file:r.file,fps:r.fps,fps_source:r.fps_source,thumb:null,manual_jumps:r.manual_jumps||[],jumps:r.jumps,report});
  });
}
function addHistoryRows(st,records,counts) {
  // Check keys and insert within one read/write transaction, including duplicates in one backup.
  const rq=st.getAllKeys();
  rq.onsuccess=()=>{
    const keys=new Set(rq.result);
    for (const row of records) {
      if (keys.has(row.id)) { counts.skipped++; continue; }
      st.add(row); keys.add(row.id); counts.added++;
    }
  };
}
$('historyRestore').onclick=()=>$('historyFile').click();
$('historyFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if (!file) return;
  $('historyRestore').disabled=true;
  try {
    if (file.size>64*1024*1024) throw Error('备份过大，请选择 64 MB 以内的文件。');
    const owner=window.roster?.active||'';
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
    if(data?.format==='jm-athlete-v1')return await window.roster.restore(data);
    if($('athletes')?.open)throw Error('请选择个人备份。旧版记录请从历史记录页恢复。');
    const records=readHistoryBackup(data).map(r=>({...r,owner}));
    const counts={added:0,skipped:0};
    await histTx('readwrite',st=>addHistoryRows(st,records,counts));
    historyFilter=historyModeOf(records[0]);
    await refreshHistory();
    historyMessage('已恢复 '+counts.added+' 次测试，跳过 '+counts.skipped+' 条重复记录。');
  } catch (err) {
    historyMessage(err instanceof SyntaxError?'无法读取 JSON，未写入记录。':(err.message||'无法恢复，请检查文件和存储空间。'));
  } finally { $('historyRestore').disabled=false; }
};
for(const [mode,id] of Object.entries(historyTabs)) $(id).onclick=()=>{historyFilter=mode;renderHistory();};
$('histProtocol').onchange=()=>{window.mobileUI?.chooseGroup($('histProtocol').value);renderHistory();};
function renderHistory(preferred='') {
  const available = histCache.map(historyModeOf);
  const current=isBoxMode()?'box_jump':'vertical_jump';
  if (!historyFilter || (historyFilter==='unknown' && !available.includes('unknown')))
    historyFilter=available.includes(current)?current:(available[0]||current);
  for (const [mode,id] of Object.entries(historyTabs)){
    const count=available.filter(x=>x===mode).length;
    $(id).hidden=mode==='unknown'&&!count;
    $(id).textContent=historyNames[mode]+' '+count;
    $(id).setAttribute('aria-pressed',String(mode===historyFilter));
  }
  const {rows:recs,p,mean}=groupRecords(histCache.filter(r=>historyModeOf(r)===historyFilter),$('histProtocol'),preferred||protocolKey(currentProtocol()));
  $('histBasis').textContent=p?definitionNames[p.definition]+' · 按计入跳次计算均值':recs.length?'未分类历史汇总 · 动作可能不同，不计入专项排名。':'';

  const bests = recs.map(r => r.summary?.best_jump_cm).filter(v => v != null);

  const stat = (lab, v, unit = 'cm') => `<div class="hist-stat"><span class="label">${lab}</span><span class="num">${v ?? '—'}${v != null && unit ? `<small>${unit}</small>` : ''}</span></div>`;
  $('historyStats').innerHTML = stat('测试次数', recs.length, '次') + stat(p?'专项最佳':'历史最高', bests.length ? Math.max(...bests) : null) + stat('平均高度', mean);
  $('historyTrend').innerHTML = histTrendSVG(recs);
  if (!recs.length) { $('historyList').innerHTML = '<div class="hist-empty">还没有记录。上传视频并识别出起跳后，结果会自动保存在这里。</div>'; return; }
  $('historyList').innerHTML = recs.map(r => {
    const s = r.summary || {}, js = r.jumps || [];
    const refs = js.filter(j => j.reference_height_cm != null);
    const singleRef = !s.jumps_included && refs.length === 1 ? refs[0] : null;
    const refText = j => `<span class="reference">${referenceLabel(j)}<br>${j.reference_height_cm.toFixed(1)} cm</span>`;
    const rows = js.map(j => `<tr><td>第 ${j.index} 跳${(r.manual_jumps || []).includes(j.index) ? ' · 手动' : ''}
      ${j.eligible ? '' : `<br><small>未计入 · ${escHtml(j.exclusion_reason)}</small>`}</td>
      <td>${j.takeoff_frame} → ${j.landing_frame}</td><td class="h">${j.eligible ? j.jump_height_cm + ' cm' : j.reference_height_cm != null ? refText(j) : '—'}</td></tr>`).join('');
    return `<details class="hist-item${r.id === histId ? ' current' : ''}" data-id="${r.id}">
      <summary>${r.thumb ? `<img class="hist-thumb" src="${r.thumb}" alt="">` : '<span class="hist-thumb"></span>'}
        <span class="hist-meta">${fmtDate(r.created_at)}${r.id === histId ? '<em style="color:var(--accent)">当前</em>' : ''}${(r.manual_jumps || []).length ? '<em title="有跳次的起跳/落地帧是手动标记或修正的">含手动帧</em>' : ''}
          <small>${escHtml(r.file || '未命名视频')} · 计入 ${s.jumps_included}/${js.length} 跳 · ${s.jumps_included ? `平均 ${s.mean_jump_cm} · 中位 ${s.median_jump_cm} cm` : refs.length ? `${refs.length} 跳有参考值` : '暂无可用估算'} · ${r.fps} fps</small></span>
        <span class="hist-best">${s.best_jump_cm != null ? s.best_jump_cm + '<small>cm</small>' : singleRef ? refText(singleRef) : refs.length ? '<small>查看参考值</small>' : '—'}</span></summary>
      <div class="hist-body"><table class="hist-jumps"><tr><th>跳次</th><th>起跳 → 落地帧</th><th>高度</th></tr>${rows}</table>
        <div class="hist-actions"><button class="ghost" data-act="json">导出这次 JSON</button><button class="ghost" data-act="move">更改归属</button><button class="ghost danger" data-act="del">删除</button></div></div>
    </details>`;
  }).join('');
  $('historyList').querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const id = b.closest('.hist-item').dataset.id, rec = histCache.find(r => r.id === id);
    if (!rec) return;
    if(b.dataset.act==='move')return window.roster.move(rec);
    if (b.dataset.act === 'json') {
      downloadText(`${(rec.file || 'jump').replace(/\.[^.]+$/, '')}_${rec.created_at.slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify(rec.report, null, 2), 'application/json');
    } else if (b.dataset.act === 'del') {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = '再点一次确认删除'; setTimeout(() => { b.dataset.armed = ''; b.textContent = '删除'; }, 3000); return; }
      await flushHistorySave();
      await histDel(id); if (id === histId) {histId = null;saveNotice('当前记录已删除。');} await refreshHistory(); renderHistory();
    }
  });
}
function openHistory(open,mode=null,group='') {
  $('historyPanel').hidden = $('historyMask').hidden = !open;
  if (open) {
    $('histProtocol').value='';
    historyFilter=mode||(currentFile?(isBoxMode()?'box_jump':'vertical_jump'):null);
    renderHistory(group);
    const pending=flushHistorySave();
    if (pending) {
      const lock=flag=>{ for(const id of ['historyExportJSON','historyExportCSV','historyClear']) $(id).disabled=flag; };
      lock(true); pending.finally(()=>lock(false));
    }
  }
}
$('historyBtn').onclick = () => openHistory(true);
$('historyClose').onclick = $('historyMask').onclick = () => openHistory(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('historyPanel').hidden) openHistory(false); });
$('historyExportJSON').onclick = () => {
  if (!histCache.length) return;
  downloadText(`JumpMeter_历史记录_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(histCache.map(r => ({ ...r, thumb: undefined })), null, 2), 'application/json');
};
$('historyExportCSV').onclick = () => {
  if (!histCache.length) return;
  const q = v => { if(typeof v==='string' && /^\s*[=+@-]/.test(v)) v="'"+v; v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['测试时间', '视频', '帧率', '跳次', '起跳帧', '落地帧', '跳跃高度_cm', '手动帧', '可疑', '本次最佳_cm', '本次平均_cm', '计入统计', '未计入原因', '原始估算_cm', '可信度', '动作', '参考高度_cm', '参考类型','专项','测量定义'];
  const rows = [];
  histCache.slice().reverse().forEach(r => (r.jumps || []).forEach(j => rows.push([fmtDate(r.created_at), r.file, r.fps, j.index, j.takeoff_frame, j.landing_frame,
    j.jump_height_cm, (r.manual_jumps || []).includes(j.index) ? '是' : '', j.suspect ? '是' : '', r.summary?.best_jump_cm, r.summary?.mean_jump_cm,
    j.eligible ? '是' : '否', j.exclusion_reason, j.raw_estimate_cm, j.confidence?.level, historyNames[historyModeOf(r)], j.reference_height_cm, referenceLabel(j),protocolLabel(validProtocol(r.report?.protocol,r.report?.mode)),definitionNames[validProtocol(r.report?.protocol,r.report?.mode)?.definition]||'未确认'])));
  downloadText(`JumpMeter_历史记录_${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
};
$('historyClear').onclick = async () => {
  const b = $('historyClear');
  const owner=window.roster?.active||'';
  if (b.dataset.armed !== '1'||b.dataset.owner!==owner) { b.dataset.owner=owner; b.dataset.armed = '1'; b.textContent = '再点一次确认清空'; setTimeout(() => { b.dataset.armed = ''; b.textContent = '清空本人记录'; }, 3000); return; }
  b.dataset.armed = ''; b.textContent = '清空本人记录';
  await flushHistorySave(); await histClearAll(owner); if(owner===(window.roster?.clip||'')){histId = null;saveNotice('');} await refreshHistory(); renderHistory();
};
document.addEventListener('visibilitychange',()=>{ if(document.hidden)flushHistorySave(); });
document.addEventListener('DOMContentLoaded', ()=>window.roster?window.roster.init():refreshHistory(), { once: true });

