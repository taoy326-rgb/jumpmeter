// JumpMeter · 历史记录（IndexedDB）
// 普通脚本（非 module），按 index.html 里的顺序加载，共享全局作用域；双击本地打开也能用。
'use strict';
// ---------- history: every measured session is kept in this browser (IndexedDB), video not stored ----------
let histId = null, histThumb = null, histTimer = null, histCache = [];
const HIST_DB = 'jumpmeter', HIST_STORE = 'history';
function histDB() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no indexedDB'));
    const rq = indexedDB.open(HIST_DB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(HIST_STORE, { keyPath: 'id' });
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
}
async function histTx(mode, fn) {
  const db = await histDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(HIST_STORE, mode), st = tx.objectStore(HIST_STORE);
    const out = fn(st);
    tx.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    tx.onerror = () => rej(tx.error);
  });
}
const histAll = () => histTx('readonly', st => st.getAll());
const histPut = rec => histTx('readwrite', st => st.put(rec));
const histDel = id => histTx('readwrite', st => st.delete(id));
const histClearAll = () => histTx('readwrite', st => st.clear());

function histSnapshotThumb() {
  try {
    if (!video.videoWidth) return null;
    const w = 192, hgt = Math.round(w * video.videoHeight / video.videoWidth);
    const c = document.createElement('canvas'); c.width = w; c.height = Math.min(hgt, 256);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}
function scheduleHistorySave() {
  clearTimeout(histTimer);
  histTimer = setTimeout(saveHistory, 1200);
}
async function saveHistory() {
  if (!currentFile || !jumps.some(j => j.takeoff != null && j.landing != null && j.landing > j.takeoff)) return;
  try {
    const rep = buildReport(false);
    if (!rep.jumps.length) return;
    const now = new Date().toISOString();
    if (!histId) histId = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (!histThumb) histThumb = histSnapshotThumb();
    const manual = jumps.map((j, i) => (!j.auto || j.takeoff !== j.auto.takeoff || j.landing !== j.auto.landing) ? i + 1 : null).filter(Boolean);
    const old = histCache.find(r => r.id === histId);
    const rec = { id: histId, created_at: old ? old.created_at : now, updated_at: now, file: rep.video.file, fps: rep.video.fps,
                  fps_source: typeof fpsSource !== 'undefined' ? fpsSource : null, thumb: histThumb, manual_jumps: manual,
                  summary: rep.summary, jumps: rep.jumps, report: rep };
    await histPut(rec);
    await refreshHistory();
  } catch (e) { console.warn('history save failed', e); }
}
const fmtDate = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const escHtml = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function refreshHistory() {
  try { histCache = (await histAll()).sort((a, b) => a.created_at < b.created_at ? 1 : -1); }
  catch { histCache = []; $('historyNote').textContent = '这个浏览器不支持本地存储（IndexedDB），历史记录无法保存。'; }
  $('historyCount').textContent = histCache.length || '';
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
function renderHistory() {
  const recs = histCache;
  const bests = recs.map(r => r.summary?.best_jump_cm).filter(v => v != null);
  const last = recs.find(r => r.summary?.best_jump_cm != null);
  const stat = (lab, v, unit = 'cm') => `<div class="hist-stat"><span class="label">${lab}</span><span class="num">${v ?? '—'}${v != null && unit ? `<small>${unit}</small>` : ''}</span></div>`;
  $('historyStats').innerHTML = stat('测试次数', recs.length, '次') + stat('历史最佳', bests.length ? Math.max(...bests) : null) + stat('最近一次', last ? last.summary.best_jump_cm : null);
  $('historyTrend').innerHTML = histTrendSVG(recs);
  if (!recs.length) { $('historyList').innerHTML = '<div class="hist-empty">还没有记录。上传视频并识别出起跳后，结果会自动保存在这里。</div>'; return; }
  $('historyList').innerHTML = recs.map(r => {
    const s = r.summary || {}, js = r.jumps || [];
    const rows = js.map(j => `<tr><td>第 ${j.index} 跳${(r.manual_jumps || []).includes(j.index) ? ' · 手动' : ''}${j.suspect ? ' · 可疑' : ''}</td><td>${j.takeoff_frame} → ${j.landing_frame}</td><td class="h">${j.jump_height_cm ?? '—'} cm</td></tr>`).join('');
    return `<details class="hist-item${r.id === histId ? ' current' : ''}" data-id="${r.id}">
      <summary>${r.thumb ? `<img class="hist-thumb" src="${r.thumb}" alt="">` : '<span class="hist-thumb"></span>'}
        <span class="hist-meta">${fmtDate(r.created_at)}${r.id === histId ? '<em style="color:var(--accent)">当前</em>' : ''}${(r.manual_jumps || []).length ? '<em title="有跳次的起跳/落地帧是手动标记或修正的">含手动帧</em>' : ''}
          <small>${escHtml(r.file || '未命名视频')} · ${js.length} 跳 · 平均 ${s.mean_jump_cm ?? '—'} · 中位 ${s.median_jump_cm ?? '—'} cm · ${r.fps} fps</small></span>
        <span class="hist-best">${s.best_jump_cm ?? '—'}<small>cm</small></span></summary>
      <div class="hist-body"><table class="hist-jumps"><tr><th>跳次</th><th>起跳 → 落地帧</th><th>高度</th></tr>${rows}</table>
        <div class="hist-actions"><button class="ghost" data-act="json">导出这次 JSON</button><button class="ghost danger" data-act="del">删除</button></div></div>
    </details>`;
  }).join('');
  $('historyList').querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const id = b.closest('.hist-item').dataset.id, rec = histCache.find(r => r.id === id);
    if (!rec) return;
    if (b.dataset.act === 'json') {
      downloadText(`${(rec.file || 'jump').replace(/\.[^.]+$/, '')}_${rec.created_at.slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify(rec.report, null, 2), 'application/json');
    } else if (b.dataset.act === 'del') {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = '再点一次确认删除'; setTimeout(() => { b.dataset.armed = ''; b.textContent = '删除'; }, 3000); return; }
      await histDel(id); if (id === histId) histId = null; await refreshHistory(); renderHistory();
    }
  });
}
function openHistory(open) {
  $('historyPanel').hidden = $('historyMask').hidden = !open;
  if (open) renderHistory();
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
  const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['测试时间', '视频', '帧率', '跳次', '起跳帧', '落地帧', '跳跃高度_cm', '手动帧', '可疑', '本次最佳_cm', '本次平均_cm'];
  const rows = [];
  histCache.slice().reverse().forEach(r => (r.jumps || []).forEach(j => rows.push([fmtDate(r.created_at), r.file, r.fps, j.index, j.takeoff_frame, j.landing_frame,
    j.jump_height_cm, (r.manual_jumps || []).includes(j.index) ? '是' : '', j.suspect ? '是' : '', r.summary?.best_jump_cm, r.summary?.mean_jump_cm])));
  downloadText(`JumpMeter_历史记录_${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
};
$('historyClear').onclick = async () => {
  const b = $('historyClear');
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = '再点一次确认清空'; setTimeout(() => { b.dataset.armed = ''; b.textContent = '清空全部'; }, 3000); return; }
  b.dataset.armed = ''; b.textContent = '清空全部';
  await histClearAll(); histId = null; await refreshHistory(); renderHistory();
};
refreshHistory();

