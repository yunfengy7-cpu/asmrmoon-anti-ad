# ASMR MOON 防误点广告

Tampermonkey / Violentmonkey / Greasemonkey 用户脚本，用来挡住 [asmrmoon.com](https://asmrmoon.com/) 上「点页面任意位置就被带去广告」的行为。

正常的听音声、进文件夹、点菜单，以及你自己点下去的链接，都会留着。页脚那种看得清楚的小横幅、文首写明的推广图，也不是这个脚本要拆的对象。

## 这个站实际在做什么

页面本身是 AList。文件列表画在 `#root` 里。播放器会挂到 `body` 上，类名是 `.audio-player-overlay`（收起时铺满视口，但那是迷你条，不是广告）。

广告是另外插进去的：

- 页脚 `#ad-footer-container` 会加载第三方脚本（目前是 `polished-hook.com`）。同一套脚本既能放普通的 300×250 横幅，也能做出 `position: fixed`、铺满屏幕、`z-index: 2147483647` 的全屏层。
- 页面头部有一个 `clckd` 的 meta，是这类点击广告网络的站点标记，本身不会跳转。
- 横幅创意是广告服务器现选的。在部分网络环境下，创意加载不出来，但脚本结构还在：全屏层，或者在任意一次点击上调用 `window.open` / 改 `location`，把当前页送去广告。

脚本按这个结构做三件事：

1. **拆遮罩。** 用 `MutationObserver` 盯着后来才插入的节点，去掉铺满屏幕、几乎透明，或者 z-index 高到离谱的定位层。`.audio-player-overlay` 整棵子树会跳过。页脚小横幅不够大，会留下。
2. **拦住脚本触发的跨站跳转。** 在支持 Navigation API 的浏览器里，取消不是你发起的跨站 `location` 变化。站内打开文件夹、刷新、浏览器后退，以及你真正点中的外链，都放行。
3. **拦住对不上的弹窗。** `window.open` 只有在地址和你刚点的那个链接一致时才放行，用来挡 popunder。点页脚小广告本身，仍然由那个广告框自己处理。

广告如果过一会儿又插回来，观察器会再拆一次。兜底扫描只看 `body` 下、`#root` 以外的节点，大约两秒一次，不会把整棵播放器树重新量一遍。

## 安装

先装一个用户脚本管理器：

- Chrome / Edge / Brave：[Tampermonkey](https://www.tampermonkey.net/)
- Firefox：Tampermonkey、Violentmonkey 或 Greasemonkey 都可以

### 从本仓库的 raw 链接安装

脚本启用自动更新后，管理器会跟着 `main` 分支上的这份文件更新：

[https://raw.githubusercontent.com/yunfengy7-cpu/asmrmoon-anti-ad/main/asmrmoon-anti-ad.user.js](https://raw.githubusercontent.com/yunfengy7-cpu/asmrmoon-anti-ad/main/asmrmoon-anti-ad.user.js)

1. 装好 Tampermonkey（或其他管理器）。
2. 用浏览器打开上面的链接。
3. 管理器会打开安装页。确认名字是「ASMR MOON 防误点广告」，再点安装。
4. 回到 asmrmoon.com，刷新页面。

如果 `main` 上还没有这份文件（改动还在拉取请求里），可以先打开该分支的 raw 地址，或者用下面的本地文件安装。合并进 `main` 之后，再把脚本地址改成上面的链接，才能收到更新。

### 从本地文件安装

1. 下载本仓库里的 `asmrmoon-anti-ad.user.js`。
2. 打开 Tampermonkey 仪表盘 → 「实用工具」→ 「从文件导入」，选中这个文件。
3. 也可以新建脚本，把文件内容全部贴进去，保存。
4. 确认脚本是启用状态，然后刷新 asmrmoon.com。

Violentmonkey：点管理面板里的「+」，或者把文件拖进管理面板。Greasemonkey：从附加组件页面「从文件安装」。

## 匹配范围

脚本只在这些地址运行，`http` 和 `https`、裸域和子域都包括：

- `http://asmrmoon.com/*`
- `https://asmrmoon.com/*`
- `http://*.asmrmoon.com/*`
- `https://*.asmrmoon.com/*`

例如 `https://www.asmrmoon.com/` 也会生效。其他网站不会注入。

运行时机是 `document-start`，好在页面自己的广告脚本之前套上钩子。`@grant` 必须是 `none`，脚本才和页面共用一个 `window`。不要改成别的授权，否则 `window.open` 和跳转拦截会套到沙箱上，页面里的广告脚本碰不到。

## 不会动什么

- 文件夹、文件、登录、菜单这些站内操作。
- 播放器：展开、收起、迷你条、进度和评论抽屉。
- 你亲手点的链接，包括 README 里写明的推广外链（`target="_blank"` 的也一样）。
- 页脚里体积正常的横幅。点那块横幅本身，仍可能打开广告，这是在点广告，不是被整页偷点。

## 限制

- 跨站 `location` 拦截依赖 [Navigation API](https://developer.mozilla.org/docs/Web/API/Navigation_API)（当前的 Chrome、Edge 以及对应的 Tampermonkey 有）。Firefox 若还没打开这个 API，脚本直接改 `location` 的那一种跳转可能拦不住；遮罩拆除、可疑点击监听器丢弃、以及 `window.open` 拦截仍然有效。
- 广告脚本如果写得完全看不出 `location` / `window.open`，又在捕获阶段对每一次点击 `preventDefault`，这一下点击可能没有反应，需要再点一次。跳转本身仍会被 Navigation API 取消。
- 挡的是「看不见的整页遮罩」和「没点那个链接却被送去站外」。点在可见小广告上的打开，不在拦截范围内。
- 广告域名和插入方式以后如果换成另一套，启发式需要跟着改。拆遮罩看的是定位、尺寸、透明度和 z-index，不是写死某一个域名。
- 管不到已经弹开的广告标签，也管不到浏览器里别的扩展。

## 开发说明

逻辑都在 `asmrmoon-anti-ad.user.js`。改完版本号，并确认文件开头的 `==UserScript==` 头还在，管理器才能认出这是用户脚本。
