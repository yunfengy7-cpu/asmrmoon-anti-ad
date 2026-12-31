# ASMR MOON 防误点广告

适用于 [asmrmoon.com](https://asmrmoon.com/) 与 [pawchive.pw](https://pawchive.pw/)（含子域名）的用户脚本，用于拦截全屏透明遮罩、误点跳转和广告弹窗，不影响站点正常使用。

## 功能

- **移除全屏广告遮罩与广告脚本**：自动清除覆盖页面的全屏透明或超高层级遮罩及动态插入的 Clickadu 脚本标签，不影响播放器、登录/管理界面、本地设置、抽屉菜单及页脚正常小横幅。
- **拦截跨站跳转与弹窗**：阻止非用户主动点击触发的跨站跳转、站外广告弹窗及动态 `<a>` / `<form>` 劫持，放行站内页面切换、登录（含 Google 登录）以及用户主动点击的外链。
- **过滤广告点击劫持**：屏蔽页面全局注册的广告点击事件监听，并防护隐藏 `iframe` 逃逸。
- **仅作用于指定站点**：匹配 `http(s)://asmrmoon.com/*`、`http(s)://*.asmrmoon.com/*`、`http(s)://pawchive.pw/*` 与 `http(s)://*.pawchive.pw/*`，不影响其他网站。

## 使用方法

### 1. 安装用户脚本管理器

根据浏览器选择并安装任一管理器：

- **Chrome / Edge / Brave**：[Tampermonkey](https://www.tampermonkey.net/)
- **Firefox**：Tampermonkey / Violentmonkey / Greasemonkey
- **iOS Safari**：Userscripts / Tampermonkey

### 2. 安装脚本

下载或复制本仓库中的 [`asmrmoon-anti-ad.user.js`](./asmrmoon-anti-ad.user.js)，按所用管理器导入：

- **Tampermonkey**：打开仪表盘 →「实用工具」→「从文件导入」选择脚本文件（或新建脚本，粘贴全部内容并保存）。
- **Violentmonkey**：打开管理面板，将脚本文件拖入面板，或点击「+」新建并粘贴保存。
- **Greasemonkey / iOS Userscripts**：通过「从文件安装」导入，或在应用内新建脚本粘贴保存。

### 3. 开始使用

确认脚本处于启用状态后，刷新 [asmrmoon.com](https://asmrmoon.com/) 即可自动生效。
