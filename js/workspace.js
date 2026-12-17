'use strict';
// One copy of each input and media element is shared by the three workspace states.
let setupExpanded = false, showPose = true, lastPhase = '';
function setSetup(open) {
  setupExpanded = open;
  document.body.classList.toggle('show-setup', open);
  $('setupToggle').setAttribute('aria-expanded', String(open));
  $('setupToggle').textContent = open ? '收起设置' : '测量设置';
}
function syncDesk(rows) {
  const loaded = !!currentFile || !!video.duration;
  const phase = !loaded ? 'import' : rows.length || takeoffIdx != null || landingIdx != null ? 'results' : 'ready';
  if (phase !== lastPhase) {
    setSetup(false);
    lastPhase = phase;
  }
  document.body.dataset.phase = phase;
  document.body.classList.toggle('has-pose', !!series?.length);
  $('togglePose').hidden = !series?.length;
  $('setupTitle').textContent = phase === 'import' ? '开始测量' : phase === 'ready' ? '测量设置' : protocolLabel(currentProtocol());
  $('clipName').textContent = currentFile?.name || '';
  $('clipName').title = currentFile?.name || '';
  $('auto').textContent = phase === 'results' ? '重新分析' : '开始分析';
  const summary = summarizeJumps(rows.filter(r => r.valid));
  const metric = (name, n) => `<div><span>${name}</span><strong>${n == null ? '—' : n.toFixed(1) + '<small> cm</small>'}</strong></div>`;
  $('statsStrip').innerHTML = summary.jumps_included > 0 && rows.length > 1
    ? metric('本次最佳',summary.best_jump_cm) + metric('平均高度',summary.mean_jump_cm) +
      `<div><span>有效跳次</span><strong>${summary.jumps_included}<small> / ${rows.length}</small></strong></div>` : '';
  $('delJump').disabled = sel < 0;
  window.mobileUI?.sync(rows);
}
$('buildId').textContent = APP_VERSION.split('（')[0];
$('setupToggle').onclick = () => setSetup(!setupExpanded);
$('replaceClip').onclick = () => {
  setSetup(!setupExpanded);
  if (setupExpanded) $('cardSetup').scrollIntoView({block:'nearest'});
};
$('togglePose').onclick = () => {
  showPose = !showPose;
  $('togglePose').setAttribute('aria-pressed', String(showPose));
  render();
};
$('chartPanel').addEventListener('toggle', drawTimeline);
$('jumpList').addEventListener('keydown', e => {
  if (!e.target.classList.contains('jl-item') || !['Enter',' '].includes(e.key)) return;
  e.preventDefault(); e.stopPropagation(); selectJump(+e.target.dataset.i);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && vidZoom && $('historyPanel').hidden) $('zoomVid').click();
});

