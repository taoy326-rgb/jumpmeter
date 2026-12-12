# JumpMeter · 垂直弹跳测量

用一段视频测出垂直弹跳高度，全部在浏览器里完成。

- 在线使用：https://taoy326-rgb.github.io/jumpmeter/
- 也可以下载后直接双击 `index.html` 使用。
- 「开始测量」里可以选：**电脑上传**（选择 / 拖入 / 粘贴）或 **手机扫码上传**。
- 手机扫码上传：手机打开 `phone.html`，通过 WebRTC 点对点把原视频直接发到电脑网页（加密），不经过云存储，也不压缩。iPhone 请先在「照片」里「存储到文件」，再在上传页「选取文件」，否则会被转码掉帧。

文件说明见 [FILES.md](FILES.md)。第三方库：qrcode-generator（MIT）、PeerJS（MIT）、MediaPipe Tasks Vision（Apache-2.0，CDN 加载）。
