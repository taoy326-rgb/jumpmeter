# JumpMeter 原型 · 文件地图

双击 `index.html` 即可在本地打开（file://），需要整个文件夹一起（index.html + css/ + js/）。

**上传**：「开始测量」卡片的上传区左边是「电脑上传」（选择 / 拖入 / 粘贴），右边是「手机扫码上传」的二维码，直接双击 index.html 两个都能用（手机扫码需要电脑能上网）。手机上传页 `phone.html` 要放在网上（地址写在 js/phone.js 的 PHONE_PAGE）。
脚本都是普通 `<script defer>`（不是 module），按下面顺序加载、共享全局变量；本地双击打开不会被浏览器拦。
注意：先加载的文件在顶层不能直接引用后加载文件里的函数（比如 `addEventListener('x', render)` 要写成 `() => render()`）。

| 文件 | 内容 | 改什么时看它 |
|---|---|---|
| index.html | 页面结构（HTML） | 加/挪按钮、卡片 |
| css/style.css | 全部样式（深色玻璃主题） | 颜色、字号、布局 |
| js/core.js | 全局状态、APP_VERSION、载入视频、视频尺寸 | 版本号、上传/粘贴/拖入 |
| js/transcode.js | 浏览器内转码（ffmpeg.wasm）、视频载入后的初始化 | HEVC 等格式问题 |
| js/fps.js | 自动识别帧率 | 帧率不对 |
| js/controls.js | 逐帧控制、分析区间、多跳列表、标记起跳/落地、最高点 jumpApex()、跳箱模式 boxCalc() / 模式切换、compute() | 播放控件、起跳记录列表 |
| js/history.js | 历史记录（IndexedDB） | 历史面板 |
| js/report.js | 单跳分析、可信度、导出 JSON/CSV/AI | 导出内容、可疑判断 |
| js/view.js | 双重检验、骨架和时间轴绘制 | 结果校验、画面叠加 |
| js/pose.js | MediaPipe 姿态识别、后台 Worker、粗扫 + 逐帧分析流程 | 自动识别流程、长视频 |
| js/phone.js | 上传区右边的「手机扫码上传」：二维码、WebRTC 接收视频、自动载入、低帧率提醒；顶部 PHONE_PAGE / PEER_OPTS 是部署设置 | 扫码上传 |
| js/qrcode.js | 二维码生成库（qrcode-generator 2.0.4，MIT，Kazuhiko Arase） | 一般不用改 |
| phone.html | 手机上传页（放在网上）：iPhone/安卓指引、读出帧率/帧数/编码、WebRTC 带进度发送原文件 | 手机端界面 |
| js/peerjs.min.js | PeerJS 1.5.5（MIT），WebRTC 点对点连接库，电脑页和手机页都用 | 一般不用改 |
| js/detect.js | 起跳/落地检测（髋部抛物线拟合；跳箱模式的落箱识别） | 识别算法 |

单文件旧版备份：`backup/index-single-file-latest.html`（拆分前最后一版，可直接双击使用）。

18.2.0：js/lab.js 和 css/lab.css 实现本组分析、挑战和成绩卡。tests/lab.cjs 用至少 153 帧的 60 fps 测试视频验证流程，命令为 node tests/lab.cjs 视频路径 [desktop]。
