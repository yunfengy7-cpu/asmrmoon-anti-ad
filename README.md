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

1. **拆遮罩。** 用 `MutationObserver` 盯着后来才插入的节点，去掉铺满屏幕、几乎透明，或者 z-index 高到离谱的定位层。`.audio-player-overlay` 整棵子树会跳过。页脚小横幅不够大，会留下。AList 用 Hope UI 把本地设置、抽屉和菜单传送到 `body` 上：遮罩和内容容器是 `position: fixed` 铺满视口的，内容容器背景透明，遮罩在打开动画里透明度也接近 0。这些节点带 `hope-modal__*`、`hope-drawer__*`、`local-settings-*` 一类类名，z-index 在一千多，脚本会留着。冒用这些类名、但 z-index 仍到 `999999` 以上的层，还会被拆掉。
2. **拦住脚本触发的跨站跳转。** 在支持 Navigation API 的浏览器里，取消不是你发起的跨站 `location` 变化。站内打开文件夹、刷新、浏览器后退，以及你真正点中的外链，都放行。
3. **拦住打到站外的弹窗。** 本站地址的 `window.open` 放行。顶栏「manage panel」用 `window.open(url, "_self")` 打开 `/@login`（未登录）或 `/@manage`（已登录）。「Continue with Google」用 `window.open` 打开本站 `/api/auth/sso`，再由服务器跳到 Google。站外地址仍然要和你刚点的那个链接一致，`about:blank` 的 popunder 继续拦住。点页脚小广告本身，仍然由那个广告框自己处理。

广告如果过一会儿又插回来，观察器会再拆一次。兜底扫描只看 `body` 下、`#root` 以外的节点，大约两秒一次，不会把整棵播放器树重新量一遍。

## 安装

这个仓库是私有的。没登录 GitHub 时，`raw.githubusercontent.com` 上的脚本地址会返回 404，管理器打不开安装页，自动更新也拉不到文件。请从拉取请求或分支里的 `asmrmoon-anti-ad.user.js` 下载到本地再安装，不要依赖匿名 raw 链接。

当前修复在分支 `cursor/asmrmoon-anti-ad-userscript-0996`，版本 **1.0.1**。能访问仓库时，文件在：

[asmrmoon-anti-ad.user.js](https://github.com/yunfengy7-cpu/asmrmoon-anti-ad/blob/cursor/asmrmoon-anti-ad-userscript-0996/asmrmoon-anti-ad.user.js)

先装一个用户脚本管理器：

- Chrome / Edge / Brave：[Tampermonkey](https://www.tampermonkey.net/)
- Firefox：Tampermonkey、Violentmonkey 或 Greasemonkey 都可以
- iOS Safari：Userscripts 或 Tampermonkey for iOS

### 从本地文件安装

1. 打开上面的文件页（需要能访问这个私有仓库），下载或另存为 `asmrmoon-anti-ad.user.js`。拉取请求的 Files 页也可以拿到同一份。
2. 打开 Tampermonkey 仪表盘 → 「实用工具」→ 「从文件导入」，选中这个文件。也可以新建脚本，把文件内容全部贴进去，保存。
3. 如果管理器里已经有 1.0.0，先停用或删掉旧脚本，再启用 1.0.1。页面上先跑到旧脚本时，新脚本会直接退出，登录和设置仍会坏。
4. 确认脚本是启用状态，然后刷新 asmrmoon.com。

Violentmonkey：点管理面板里的「+」，或者把文件拖进管理面板。Greasemonkey：从附加组件页面「从文件安装」。

iOS 上用 Userscripts 时，在应用里替换已有脚本的内容，或删掉旧的再添加新文件，然后在 Safari 里刷新站点。

合并进 `main` 之后，已登录 GitHub 的人可以从仓库文件页更新。匿名访问 `raw.githubusercontent.com` 仍然会 404，自动更新地址在仓库公开之前不可用。

## 匹配范围

脚本只在这些地址运行，`http` 和 `https`、裸域和子域都包括：

- `http://asmrmoon.com/*`
- `https://asmrmoon.com/*`
- `http://*.asmrmoon.com/*`
- `https://*.asmrmoon.com/*`

例如 `https://www.asmrmoon.com/` 也会生效。其他网站不会注入。

运行时机是 `document-start`，好在页面自己的广告脚本之前套上钩子。`@grant` 必须是 `none`，脚本才和页面共用一个 `window`。不要改成别的授权，否则 `window.open` 和跳转拦截会套到沙箱上，页面里的广告脚本碰不到。

## 不会动什么

- 文件夹、文件、菜单这些站内操作。
- 登录：顶栏按钮打开 `/@login`，密码表单提交，以及「Continue with Google」弹出的本站 SSO 窗口。已登录后同一个按钮打开 `/@manage`。
- 本地设置：文件夹工具栏打开的 Hope 对话框，包括里面的选项卡。
- 播放器：展开、收起、迷你条、进度和评论抽屉。
- 你亲手点的链接，包括 README 里写明的推广外链（`target="_blank"` 的也一样）。
- 页脚里体积正常的横幅。点那块横幅本身，仍可能打开广告，这是在点广告，不是被整页偷点。

## 限制

- 跨站 `location` 拦截依赖 [Navigation API](https://developer.mozilla.org/docs/Web/API/Navigation_API)（当前的 Chrome、Edge 以及对应的 Tampermonkey 有）。Firefox 和 iOS Safari 若还没有这个 API，脚本直接改 `location` 的那一种跳转可能拦不住；遮罩拆除、可疑点击监听器丢弃、以及 `window.open` 拦截仍然有效。登录和本地设置走的是本站 `window.open` 和 Hope 对话框，不依赖 Navigation API。
- 广告脚本如果写得完全看不出 `location` / `window.open`，又在捕获阶段对每一次点击 `preventDefault`，这一下点击可能没有反应，需要再点一次。跳转本身仍会被 Navigation API 取消。
- 挡的是「看不见的整页遮罩」和「没点那个链接却被送去站外」。本站自己的 `window.open`（登录、管理面板、Google 登录的 SSO 地址）会放行。点在可见小广告上的打开，不在拦截范围内。
- 广告域名和插入方式以后如果换成另一套，启发式需要跟着改。拆遮罩看的是定位、尺寸、透明度和 z-index，站点对话框另按 Hope / AList 的类名留下。不是写死某一个广告域名。
- 管不到已经弹开的广告标签，也管不到浏览器里别的扩展。

## 开发说明

逻辑都在 `asmrmoon-anti-ad.user.js`。改完版本号，并确认文件开头的 `==UserScript==` 头还在，管理器才能认出这是用户脚本。
