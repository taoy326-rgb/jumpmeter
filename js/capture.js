'use strict';
// Capture guidance is advisory. A sample of the clip cannot establish the
// reliability of every take-off. Per-jump scoring is handled by scoreJump().
let captureReview = null, runningJob = null;
function paintCapture() {
  const section = $('capture');
  section.hidden = !currentFile || !video.videoWidth || !video.duration;
  if (section.hidden) return;
  const q = captureReview;
  const hints = captureHints(q,fps(),isBoxMode(),!!fpsSource,mediaClock?.fallback);
  const view = {unknown:'视角待确认',side:'疑似侧面',front_or_back:'疑似正面或背面',oblique:'疑似斜侧面'};
  const info = q ? [`识别人像 ${q.tracked}/${q.samples} 帧`, view[q.view],
    q.feet_fraction != null ? `双脚可见 ${Math.round(q.feet_fraction*100)}%` : ''].filter(Boolean).join(' · ') :
    '可在分析前抽查视角和双脚入镜情况。首次检查需联网加载模型。';
  $('captureInfo').innerHTML = `<p>${info}</p>` + hints.map(t=>`<p class="advice">${t}</p>`).join('');
  $('checkFrame').textContent = q ? '重新检查' : '检查画面';
}
function resetCapture() {
  captureReview = null;
  $('captureStatus').textContent = '';
  $('capture').hidden = true;
}
function reviewPose(frames,source) {
  captureReview = captureSamples(frames,source,video.videoWidth||1,video.videoHeight||1);
  $('captureStatus').textContent = '';
  paintCapture();
}
function startJob(type) {
  cancelStep();
  if(drawingPlane)stopPicking();
  const controller = new AbortController();
  const ids = ['file','modeCmj','testType','reboundCheck','testLeg','testStart','testArms','boxMode','boxH','auto','fps','estFps','confirmFps','applySlow','resetSlow','stature','replaceClip','setupToggle',
    'play','markTakeoff','markLanding','addJump','delJump','prev','prev10','next','next10','checkFrame','resetAuto'];
  const saved = ids.map(id=>[$(id),$(id).disabled]);
  runningJob = {controller,type,saved};
  saved.forEach(([el])=>el.disabled=true);
  $('cancelJob').hidden = false;
  $('cancelJob').textContent = type==='check' ? '停止检查' : '停止分析';
  document.body.classList.add('analysing');
  for (const id of ['rangeWrap','jumpList','jumpNav','reviewTools','lensPanel','planePanel','scrub','upPhone','timeline']) $(id).inert=true;
  pauseReview();
  return controller.signal;
}
function endJob() {
  for (const [el,disabled] of runningJob.saved) el.disabled = disabled;
  const finishedType=runningJob.type;runningJob=null;
  $('cancelJob').hidden=true;
  document.body.classList.remove('analysing');
  for (const id of ['rangeWrap','jumpList','jumpNav','reviewTools','lensPanel','planePanel','scrub','upPhone','timeline']) $(id).inert=false;
  $('delJump').disabled=sel<0;
  if(finishedType==='analyse')window.mobileUI?.finished();
}
$('cancelJob').onclick = () => {
  if (!runningJob) return;
  runningJob.controller.abort();
  $('cancelJob').textContent = '正在停止…';
};
function waitForJob(promise, signal, ms) {
  return new Promise((resolve,reject) => {
    const abort = () => finish(reject,new DOMException('已停止','AbortError'));
    const finish = (fn,x) => {clearTimeout(timer); signal.removeEventListener('abort',abort); fn(x);};
    const timer = setTimeout(()=>finish(reject,new Error('处理超时，请检查网络或更换视频')),ms);
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve(promise).then(v=>finish(resolve,v),err=>finish(reject,err));
    if (signal.aborted) abort();
  });
}
$('checkFrame').onclick = async () => {
  if (!currentFile || !video.videoWidth || runningJob || !totalFrames()) return;
  const status=$('captureStatus'), previous=curIdx(), note=$('autoNote').textContent;
  const signal=startJob('check');
  const [a,b] = rangeSel || [0,totalFrames()-1];
  const n=Math.min(16,b-a+1);
  const frames=[];
  try {
    status.textContent='正在准备抽样…';
    const model=await waitForJob(getLandmarker('lite',2,signal),signal,90000);
    landmarkerUsed=true;
    for (let k=0;k<n;k++) {
      const idx = a+Math.round(k*(b-a)/Math.max(1,n-1));
      status.textContent=`检查中 · ${k+1} / ${n}`;
      await waitForJob(seekTo(idx),signal,5000);
      signal.throwIfAborted();
      tsBase+=100;
      const r=model.detectForVideo(video,tsBase);
      frames.push({idx,lm:pickPoseMain(r.landmarks)});
    }
    reviewPose(frames,'preview');
  } catch(e) {
    status.textContent=signal.aborted?'已停止检查。':'暂时无法抽查，请确认网络与视频解码正常。仍可手动标记。';
  } finally {
    $('autoNote').textContent=note;
    if (!signal.aborted) runningJob.controller.abort();
    endJob(); seekTo(previous).then(render);
  }
};
