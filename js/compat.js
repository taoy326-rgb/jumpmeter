'use strict';
// Check API availability only. Never request a camera, network connection or permission here.
function browserChecks(host,media){
  const check=(name,present,yes,no)=>({name,available:!!present,detail:present?yes:no});
  return [
    check('视频播放',!!media.canPlayType?.('video/mp4; codecs="avc1.42E01E"'),'浏览器声明支持 H.264','建议使用新版 Chrome 或 Edge'),
    check('后台解码',host.VideoDecoder&&host.Worker&&host.OffscreenCanvas,'可尝试后台识别','将尝试前台逐帧分析，请保持页面可见'),
    check('逐帧回调',media.requestVideoFrameCallback,'可辅助估计帧率','优先用原片时间表，也可手填拍摄帧率'),
    check('模型运行环境',host.WebAssembly,'可尝试加载模型，首次需要联网','仍可手动标记起落帧'),
    check('历史记录',host.indexedDB,'可尝试本地存储，重要数据请导出','请在结果页导出 JSON 备份'),
    check('相机预览',host.navigator?.mediaDevices?.getUserMedia,'开启取景时才请求权限','可用原生相机拍摄，再导入检查'),
    check('手机传输',host.RTCPeerConnection&&host.Peer,'支持连接组件，需另行验证网络','请直接导入电脑上的视频')
  ];
}
function renderChecks(){
  const list=$('compatList');
  list.replaceChildren();
  let db;
  try{db=window.indexedDB;}catch{}
  const host={indexedDB:db};
  for(const k of ['VideoDecoder','Worker','OffscreenCanvas','WebAssembly','navigator','RTCPeerConnection','Peer'])host[k]=window[k];
  for(const row of browserChecks(host,video)){
    const item=document.createElement('p'),label=document.createElement('b');
    label.style.color=row.available?'var(--accent)':'var(--warn)';
    label.textContent=row.name+(row.available?' · 可用':' · 未检测到');
    item.append(label,document.createElement('br'),row.detail);list.append(item);
  }
}
$('compat').addEventListener('toggle',()=>{if($('compat').open)renderChecks();});
