// ==UserScript==
// @name         ASMR MOON 防误点广告
// @namespace    https://github.com/yunfengy7-cpu/asmrmoon-anti-ad
// @version      1.0.3
// @description  阻止 asmrmoon.com 与 pawchive.pw 的全屏透明遮罩、脚本触发的跨站跳转和乱弹窗，保留正常导航、播放器与功能按钮。
// @author       ユリスキ
// @match        http://asmrmoon.com/*
// @match        https://asmrmoon.com/*
// @match        http://*.asmrmoon.com/*
// @match        https://*.asmrmoon.com/*
// @match        http://pawchive.pw/*
// @match        https://pawchive.pw/*
// @match        http://*.pawchive.pw/*
// @match        https://*.pawchive.pw/*
// @run-at       document-start
// @noframes
// @grant        none
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/yunfengy7-cpu/asmrmoon-anti-ad/main/asmrmoon-anti-ad.user.js
// @updateURL    https://raw.githubusercontent.com/yunfengy7-cpu/asmrmoon-anti-ad/main/asmrmoon-anti-ad.user.js
// @homepageURL  https://github.com/yunfengy7-cpu/asmrmoon-anti-ad
// @supportURL   https://github.com/yunfengy7-cpu/asmrmoon-anti-ad/issues
// ==/UserScript==

/*
 * 支持站点：asmrmoon.com（AList + polished-hook.com / clckd）、pawchive.pw（Kemono/HTMX + Clickadu data-clocid）。
 * 共同特点是页脚/头部插入第三方广告脚本，通过全屏层或在任意点击上调用
 * window.open / location / 动态 <a>.click() / <form>.submit() / 隐藏 iframe.contentWindow.open 跳转到广告地址。
 *
 * 必须 @grant none：这样脚本和页面共用同一个 window，钩子才能套住广告脚本。
 */
(function () {
  'use strict';

  if (window.__asmrmoonAntiAd) return;
  window.__asmrmoonAntiAd = 1;

  var CLICK_EVENTS = {
    click: 1,
    auxclick: 1,
    mousedown: 1,
    mouseup: 1,
    pointerdown: 1,
    pointerup: 1,
    touchstart: 1,
    touchend: 1,
  };

  // 最近一次真实点击点中的链接。用来区分“用户要打开的地址”和“广告脚本顺手打开的地址”。
  var intent = { t: 0, href: '' };
  // 刚刚拆过遮罩的时间。这段时间里出现的跨站跳转，即使用户手势触发，也多半是遮罩上的假链接。
  var strippedLayerAt = 0;

  function log(message, extra) {
    try {
      if (extra === undefined) console.debug('[asmrmoon-anti-ad] ' + message);
      else console.debug('[asmrmoon-anti-ad] ' + message, extra);
    } catch (e) {}
  }

  function hostnameOf(url) {
    try {
      return new URL(url, location.href).hostname;
    } catch (e) {
      return '';
    }
  }

  function getBaseDomain(host) {
    var parts = String(host || '').toLowerCase().split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    return parts.slice(-2).join('.');
  }

  var SITE_DOMAIN = getBaseDomain(location.hostname);

  function isSameSite(url) {
    try {
      var parsed = new URL(url, location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      var host = parsed.hostname.toLowerCase();
      return host === location.hostname.toLowerCase() || host === SITE_DOMAIN || host.endsWith('.' + SITE_DOMAIN);
    } catch (e) {
      return false;
    }
  }

  function isOffsiteHttpUrl(url) {
    try {
      var parsed = new URL(url, location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      return !isSameSite(parsed.href);
    } catch (e) {
      return false;
    }
  }

  function canonical(url) {
    var parsed = new URL(url, location.href);
    parsed.hash = '';
    return parsed.href;
  }

  function intentMatches(url) {
    if (!intent.href || Date.now() - intent.t > 2500) return false;
    if (strippedLayerAt && Date.now() - strippedLayerAt <= 1200) return false;
    try {
      return canonical(intent.href) === canonical(url);
    } catch (e) {
      return false;
    }
  }

  function rememberIntent(event) {
    if (!event || !event.isTrusted) return;
    var anchor = anchorFromEvent(event);
    intent = {
      t: Date.now(),
      href: anchor && anchor.href ? anchor.href : '',
    };
  }

  function anchorFromEvent(event) {
    var node = event.target;
    if (node && node.nodeType !== 1) node = node.parentElement;
    var path = event.composedPath ? event.composedPath() : null;
    if (path) {
      for (var i = 0; i < path.length; i++) {
        if (path[i] && path[i].tagName === 'A' && path[i].href) return path[i];
      }
    }
    while (node && node !== document.documentElement) {
      if (node.tagName === 'A' && node.href) return node;
      node = node.parentElement;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 遮罩：只处理 #root 之外、或 z-index 高到只有广告脚本才会用的全屏层。
  // ---------------------------------------------------------------------------

  function coversViewport(el) {
    var rect = el.getBoundingClientRect();
    var width = window.innerWidth || document.documentElement.clientWidth || 1;
    var height = window.innerHeight || document.documentElement.clientHeight || 1;
    return rect.width >= width * 0.72 && rect.height >= height * 0.72;
  }

  function backgroundAlpha(color) {
    if (!color || color === 'transparent') return 0;
    var match = String(color).match(/rgba?\(([^)]+)\)/i);
    if (!match) return 1;
    var parts = match[1].split(',');
    if (parts.length < 4) return 1;
    var alpha = parseFloat(parts[3]);
    return isNaN(alpha) ? 1 : alpha;
  }

  function isVisuallyTransparent(style) {
    var opacity = parseFloat(style.opacity);
    if (!isNaN(opacity) && opacity <= 0.05) return true;
    return backgroundAlpha(style.backgroundColor) <= 0.05;
  }

  function isThirdPartyLink(el) {
    var raw = el.tagName === 'IFRAME' ? el.src || el.getAttribute('src') || '' : el.href || '';
    if (!raw) return false;
    var host = hostnameOf(raw).toLowerCase();
    if (!host) return false;
    return host !== location.hostname.toLowerCase() && host !== SITE_DOMAIN && !host.endsWith('.' + SITE_DOMAIN);
  }

  function inlineLooksLikeLayer(el) {
    var style = el.getAttribute && el.getAttribute('style');
    if (!style) return false;
    var text = style.toLowerCase();
    if (!/position\s*:\s*(fixed|absolute)/.test(text)) return false;
    var covers = /inset\s*:\s*0/.test(text) ||
      (/top\s*:\s*0/.test(text) && /bottom\s*:\s*0/.test(text) && /left\s*:\s*0/.test(text) && /right\s*:\s*0/.test(text)) ||
      (/width\s*:\s*(100%|100vw)/.test(text) && /height\s*:\s*(100%|100vh)/.test(text));
    if (!covers) return false;
    var opacityMatch = text.match(/opacity\s*:\s*([0-9.]+)/);
    var opacity = opacityMatch ? parseFloat(opacityMatch[1]) : null;
    var tiny = opacity !== null && !isNaN(opacity) && opacity <= 0.05;
    var zMatch = text.match(/z-index\s*:\s*([0-9]+)/);
    var zIndex = zMatch ? parseInt(zMatch[1], 10) : 0;
    return tiny || zIndex >= 999999;
  }

  // Hope / AList 自己的浮层。类名来自站点打包后的 DOM（hope-modal、hope-drawer，以及本地设置和评论抽屉）。
  var SITE_CHROME = [
    '.hope-modal__overlay',
    '.hope-modal__content-container',
    '.hope-modal__content',
    '.hope-drawer__overlay',
    '.hope-drawer__content-container',
    '.hope-drawer__content',
    '.hope-menu__content',
    '.hope-popover__content',
    '.hope-select__content',
    '.local-settings-overlay',
    '.local-settings-modal',
    '.comment-drawer',
    '.comment-scrim',
  ].join(',');

  function isSiteChrome(el) {
    return !!(el.closest && el.closest(SITE_CHROME));
  }

  function isClickLayer(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el === document.body || el === document.documentElement || el.id === 'root') return false;
    // 播放器是传送到 body 上的，不在 #root 里。它自己会铺满视口而且背景透明，
    // 迷你条收起时尤其像一层遮罩，但类名是站点自己的，不能拆。
    if (el.closest && el.closest('.audio-player-overlay')) return false;
    // 本地设置、搜索、抽屉这些是 Hope UI 传送到 body 上的。遮罩和内容容器会
    // position:fixed 铺满视口，内容容器背景还是透明的，打开动画里遮罩透明度也接近 0。
    // 它们的 z-index 在一千多。广告脚本用的是接近 2147483647 的层级，那种仍要拆。
    if (isSiteChrome(el)) {
      var chromeStyle = getComputedStyle(el);
      var chromeZ = parseInt(chromeStyle.zIndex, 10);
      if (isNaN(chromeZ) || chromeZ < 999999) return false;
    }

    var inApp = el.closest && el.closest('#root');
    if (inApp && !inlineLooksLikeLayer(el)) {
      // 应用内部只认广告脚本那档极端层级，避免误伤对话框和播放器。
      var quick = getComputedStyle(el);
      var quickZ = parseInt(quick.zIndex, 10);
      if (!(quickZ >= 2147483000 && (quick.position === 'fixed' || quick.position === 'absolute'))) return false;
    }

    if (inlineLooksLikeLayer(el) && !(el.closest && el.closest('#ad-footer-container'))) return true;

    var style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') return false;

    var positioned = style.position === 'fixed' || style.position === 'absolute';
    if (!positioned) return false;
    var zIndex = parseInt(style.zIndex, 10);
    var extreme = !isNaN(zIndex) && zIndex >= 2147483000;
    var big = coversViewport(el);

    // 页脚 300×250 是写明的横幅，留着。只有它被放大成全屏层时才拆。
    if (el.closest && el.closest('#ad-footer-container') && !big) return false;

    if (inApp) return extreme && big;
    if (extreme && big) return true;
    if (big && !isNaN(zIndex) && zIndex >= 999999) return true;
    if (big && isVisuallyTransparent(style)) return true;
    if (big && (el.tagName === 'A' || el.tagName === 'IFRAME') && isThirdPartyLink(el)) return true;
    return false;
  }

  function findLayer(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!el) return null;
    // 点在应用内部时只看内联样式写明的全屏层，避免每次点击都计算播放器布局。
    if (el.closest && el.closest('#root')) {
      while (el && el.id !== 'root') {
        if (inlineLooksLikeLayer(el) || isClickLayer(el)) return el;
        el = el.parentElement;
      }
      return null;
    }
    while (el && el !== document.body && el !== document.documentElement) {
      if (isClickLayer(el)) return el;
      el = el.parentElement;
    }
    return null;
  }

  function neutralize(el) {
    if (!el || el === document.body || el === document.documentElement || el.id === 'root') return;
    if (el.__antiAdDone) return;
    el.__antiAdDone = true;
    strippedLayerAt = Date.now();
    log('移除点击遮罩', el);
    try {
      el.remove();
    } catch (e) {
      el.style.setProperty('display', 'none', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
    }
  }

  function shouldRemove(el) {
    if (!el || el.nodeType !== 1 || el.id === 'root') return false;
    // clckd 只是广告网络的站点标记，拆掉它不等于拆掉遮罩，不要记进“刚刚拆过层”的时间窗。
    if (el.tagName === 'META' && /^clckd$/i.test(el.getAttribute('name') || '')) {
      el.remove();
      return false;
    }
    if (el.tagName === 'SCRIPT' && el.hasAttribute && el.hasAttribute('data-clocid')) {
      log('移除 Clickadu 广告脚本标签', el.getAttribute('src') || '');
      el.remove();
      return false;
    }
    if (el.closest && el.closest('.audio-player-overlay')) return false;
    if (el.closest && el.closest('#ad-footer-container') && !coversViewport(el) && !inlineLooksLikeLayer(el)) return false;
    return isClickLayer(el);
  }

  function scanTree(root) {
    if (!root || root.nodeType !== 1 || root.id === 'root') return;
    if (shouldRemove(root)) {
      neutralize(root);
      return;
    }
    if (!root.querySelectorAll) return;
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      if (shouldRemove(all[i])) neutralize(all[i]);
    }
  }

  function sweep() {
    var body = document.body;
    if (!body) return;
    for (var i = 0; i < body.children.length; i++) {
      var child = body.children[i];
      if (child.id === 'root') continue;
      scanTree(child);
    }
    var app = document.getElementById('root');
    if (app) collectAppSuspects(app);
    var metas = document.querySelectorAll('meta[name="clckd" i]');
    for (var j = 0; j < metas.length; j++) metas[j].remove();
  }

  var pending = [];
  var frameQueued = false;

  function flushPending() {
    frameQueued = false;
    var batch = pending.splice(0, pending.length);
    for (var i = 0; i < batch.length; i++) {
      if (batch[i].isConnected) scanTree(batch[i]);
    }
  }

  function scheduleFlush() {
    if (frameQueued) return;
    frameQueued = true;
    var schedule = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    schedule(flushPending);
  }

  // #root 里的正常更新非常多。只有内联样式已经写明「铺满 + 固定定位」的节点才值得再看，
  // 这样播放器靠 class 排版时不会被每秒扫一遍。
  function collectAppSuspects(node) {
    if (!node || node.nodeType !== 1 || !node.querySelectorAll) return;
    if (node.id !== 'root' && inlineLooksLikeLayer(node)) pending.push(node);
    var found = node.querySelectorAll('[style*="fixed"], [style*="absolute"]');
    for (var i = 0; i < found.length; i++) {
      if (inlineLooksLikeLayer(found[i])) pending.push(found[i]);
    }
    if (pending.length) scheduleFlush();
  }

  function queueScan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.id === 'root' || (node.closest && node.closest('#root'))) {
      collectAppSuspects(node);
      return;
    }
    pending.push(node);
    scheduleFlush();
  }

  var activeObserver = null;

  function installShadowGuard() {
    var nativeAttach = Element.prototype.attachShadow;
    if (typeof nativeAttach !== 'function') return;
    Element.prototype.attachShadow = function (init) {
      var root = nativeAttach.call(this, init);
      try {
        if (root && activeObserver) {
          activeObserver.observe(root, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['style', 'class', 'href', 'src'],
          });
        }
        if (root) queueScan(root);
      } catch (e) {}
      return root;
    };
  }

  function startObserver() {
    if (!window.MutationObserver) {
      setInterval(sweep, 1500);
      return;
    }
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var mutation = mutations[i];
        if (mutation.type === 'childList') {
          for (var n = 0; n < mutation.addedNodes.length; n++) queueScan(mutation.addedNodes[n]);
          continue;
        }
        var target = mutation.target;
        if (!target || target.nodeType !== 1) continue;
        // 应用内部的 class/style 会一直变（播放器、列表）。只有像全屏广告的内联样式才继续看。
        if (target.closest && target.closest('#root') && !inlineLooksLikeLayer(target)) continue;
        queueScan(target);
      }
    });
    activeObserver = observer;
    installShadowGuard();
    // document-start 时 documentElement 可能还没有。先等它出现，接上之后立刻扫一遍已经插入的节点。
    var attached = false;
    function attach() {
      var root = document.documentElement;
      if (!root) return false;
      if (!attached) {
        observer.observe(root, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'href', 'src'],
        });
        attached = true;
      }
      sweep();
      return true;
    }
    if (!attach()) {
      var boot = new MutationObserver(function () {
        if (attach()) boot.disconnect();
      });
      boot.observe(document, { childList: true });
    }
    document.addEventListener('DOMContentLoaded', function () {
      attach();
    });
    // 属性变化很多，观察器只负责排队；整页兜底扫的是 body 的直接子节点，不进 #root。
    setInterval(sweep, 2000);
  }

  function onPossibleHijackClick(event) {
    if (!event.isTrusted) return;
    var layer = findLayer(event.target);
    if (!layer) {
      rememberIntent(event);
      return;
    }
    // 捕获阶段先拆掉遮罩，后面的广告监听器和默认跳转就点不中它了。
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    neutralize(layer);
    intent = { t: 0, href: '' };
  }

  // ---------------------------------------------------------------------------
  // 跳转：脚本改 location 去站外时取消；点在真实链接上的跨站导航保留。
  // ---------------------------------------------------------------------------

  function installNavigationGuard() {
    if (!window.navigation || !navigation.addEventListener) {
      log('当前浏览器没有 Navigation API，跨站 location 跳转只能靠遮罩拆除、window.open 和链接/表单拦截');
      return;
    }
    navigation.addEventListener('navigate', function (event) {
      var url = event.destination && event.destination.url;
      if (!url || !event.cancelable) return;
      if (event.navigationType === 'reload' || event.navigationType === 'traverse') return;
      if (isSameSite(url)) return;
      if (intentMatches(url)) return;
      event.preventDefault();
      log('拦截跨站跳转', url);
    });
  }

  function decoyWindow() {
    var fake = {
      closed: false,
      opener: null,
      frames: [],
      length: 0,
      focus: function () {},
      blur: function () {},
      close: function () { fake.closed = true; },
      postMessage: function () {},
      print: function () {},
    };
    fake.location = {
      href: 'about:blank',
      assign: function () {},
      replace: function () {},
    };
    fake.document = {
      body: {},
      documentElement: {},
      open: function () {},
      write: function () {},
      writeln: function () {},
      close: function () {},
      createElement: function () { return {}; },
    };
    fake.top = fake;
    fake.window = fake;
    return fake;
  }

  function shouldAllowOpen(url) {
    var raw = url == null ? '' : String(url);
    if (!raw || raw === 'about:blank') return false;
    try {
      // 本站 window.open 是正常界面：顶栏按钮用 "_self" 打开 /@login 和 /@manage，
      // Google 登录弹出本站 /api/auth/sso（再由服务器 302 到 Google）。
      // 站外地址必须和刚点的链接一致，about:blank 的 popunder 继续拦住。
      return isSameSite(raw) || intentMatches(raw);
    } catch (e) {
      return false;
    }
  }

  function shouldBlockAnchorNavigation(el) {
    if (!el || el.tagName !== 'A') return false;
    var href = el.href || (el.getAttribute && el.getAttribute('href')) || '';
    if (!href || !isOffsiteHttpUrl(href)) return false;
    if (intentMatches(href)) return false;
    var target = (el.target || (el.getAttribute && el.getAttribute('target')) || '').toLowerCase();
    // 允许非 _blank 的 download 链接，避免误伤直链下载
    if (el.hasAttribute && el.hasAttribute('download') && target !== '_blank') return false;
    return true;
  }

  function shouldBlockFormSubmit(form) {
    if (!form || form.tagName !== 'FORM') return false;
    var action = form.action || (form.getAttribute && form.getAttribute('action')) || '';
    if (!action || !isOffsiteHttpUrl(action)) return false;
    if (intentMatches(action)) return false;
    return true;
  }

  var guardedWindows = typeof WeakSet === 'function' ? new WeakSet() : null;

  function guardRealm(win) {
    if (!win) return;
    try {
      if (guardedWindows) {
        if (guardedWindows.has(win)) return;
        guardedWindows.add(win);
      } else if (win.__asmrmoonAntiAdRealm) {
        return;
      } else {
        win.__asmrmoonAntiAdRealm = 1;
      }
    } catch (e) {
      return;
    }

    try {
      var nativeOpen = win.open;
      if (typeof nativeOpen === 'function') {
        var wrappedOpen = function (url) {
          if (shouldAllowOpen(url)) return nativeOpen.apply(win, arguments);
          log('拦截 window.open', url == null ? '' : String(url));
          return decoyWindow();
        };
        try {
          Object.defineProperty(win, 'open', {
            configurable: true,
            enumerable: true,
            get: function () { return wrappedOpen; },
            set: function () {},
          });
        } catch (e) {
          win.open = wrappedOpen;
        }
      }
    } catch (e) {}

    try {
      var AnchorProto = win.HTMLAnchorElement && win.HTMLAnchorElement.prototype;
      if (AnchorProto && typeof AnchorProto.click === 'function') {
        var nativeAnchorClick = AnchorProto.click;
        AnchorProto.click = function () {
          if (shouldBlockAnchorNavigation(this)) {
            log('拦截动态 <a>.click()', this.href);
            return;
          }
          return nativeAnchorClick.apply(this, arguments);
        };
      }
    } catch (e) {}

    try {
      var EventTargetProto = win.EventTarget && win.EventTarget.prototype;
      if (EventTargetProto && typeof EventTargetProto.dispatchEvent === 'function') {
        var nativeDispatch = EventTargetProto.dispatchEvent;
        EventTargetProto.dispatchEvent = function (event) {
          if (event && !event.isTrusted && event.type === 'click' && shouldBlockAnchorNavigation(this)) {
            log('拦截伪造 click 事件跳转', this.href);
            return false;
          }
          return nativeDispatch.apply(this, arguments);
        };
      }
    } catch (e) {}

    try {
      var FormProto = win.HTMLFormElement && win.HTMLFormElement.prototype;
      if (FormProto && typeof FormProto.submit === 'function') {
        var nativeSubmit = FormProto.submit;
        FormProto.submit = function () {
          if (shouldBlockFormSubmit(this)) {
            log('拦截动态 <form>.submit()', this.action);
            return;
          }
          return nativeSubmit.apply(this, arguments);
        };
      }
      if (FormProto && typeof FormProto.requestSubmit === 'function') {
        var nativeRequestSubmit = FormProto.requestSubmit;
        FormProto.requestSubmit = function () {
          if (shouldBlockFormSubmit(this)) {
            log('拦截动态 <form>.requestSubmit()', this.action);
            return;
          }
          return nativeRequestSubmit.apply(this, arguments);
        };
      }
    } catch (e) {}
  }

  function installIframeGuard() {
    var proto = HTMLIFrameElement && HTMLIFrameElement.prototype;
    if (!proto) return;

    var cwDesc = Object.getOwnPropertyDescriptor(proto, 'contentWindow');
    if (cwDesc && cwDesc.get && cwDesc.configurable) {
      Object.defineProperty(proto, 'contentWindow', {
        configurable: true,
        enumerable: cwDesc.enumerable,
        get: function () {
          var cw = cwDesc.get.call(this);
          if (cw) guardRealm(cw);
          return cw;
        },
      });
    }

    var cdDesc = Object.getOwnPropertyDescriptor(proto, 'contentDocument');
    if (cdDesc && cdDesc.get && cdDesc.configurable) {
      Object.defineProperty(proto, 'contentDocument', {
        configurable: true,
        enumerable: cdDesc.enumerable,
        get: function () {
          var cd = cdDesc.get.call(this);
          try {
            if (cd && cd.defaultView) guardRealm(cd.defaultView);
          } catch (e) {}
          return cd;
        },
      });
    }
  }

  function installOpenGuard() {
    guardRealm(window);
    installIframeGuard();
  }

  // 读得懂、又明显是“一点就离开本站”的监听器直接不注册。
  // 这样它来不及 preventDefault，站内路由和真实链接还能继续工作。
  // 混淆过的脚本看不出源码，交给上面的 Navigation API / window.open / 链接与表单拦截兜底。
  function isAdHandler(fn) {
    if (typeof fn !== 'function') return false;
    var source = '';
    try {
      source = Function.prototype.toString.call(fn);
    } catch (e) {
      return false;
    }
    if (!source || source.indexOf('[native code]') !== -1) return false;
    if (source.length > 12000) return false;
    var opensPopup = /(window|top|self|globalThis)\s*(\.\s*open|\[\s*['"]open['"]\s*\])\s*\(/.test(source) ||
      /(^|[^\w$.])open\s*\(\s*['"]https?:/m.test(source) ||
      /contentWindow\s*\.\s*open/.test(source);
    var assignsLocation = /location\s*(\.\s*href|\[\s*['"]href['"]\s*\])?\s*=/.test(source) ||
      /location\s*\.\s*(assign|replace)\s*\(/.test(source);
    var createsLinkOrForm = /createElement\s*\(\s*['"](a|form)['"]\s*\)/i.test(source) &&
      /(\.click\s*\(|\.submit\s*\(|dispatchEvent\s*\()/.test(source);
    if (!opensPopup && !assignsLocation && !createsLinkOrForm) return false;
    var escapedDomain = SITE_DOMAIN.replace(/\./g, '\\.');
    var offsiteRe = new RegExp('https?:\\/\\/(?!([a-z0-9-]+\\.)*' + escapedDomain + '\\b)', 'i');
    var mentionsOffsite = offsiteRe.test(source);
    return opensPopup || createsLinkOrForm || mentionsOffsite;
  }

  function isGlobalTarget(target) {
    return target === window ||
      target === document ||
      target === document.documentElement ||
      (document.body && target === document.body);
  }

  function installListenerGuard() {
    var nativeAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (CLICK_EVENTS[type] && isGlobalTarget(this) && isAdHandler(listener)) {
        log('丢弃广告点击监听', type);
        return;
      }
      return nativeAdd.call(this, type, listener, options);
    };

    ['onclick', 'onmousedown', 'onmouseup', 'onpointerdown', 'onpointerup', 'ontouchend', 'onauxclick'].forEach(function (prop) {
      [Document.prototype, HTMLElement.prototype, Window.prototype].forEach(function (proto) {
        var desc;
        try {
          desc = Object.getOwnPropertyDescriptor(proto, prop);
        } catch (e) {
          return;
        }
        if (!desc || !desc.set || !desc.configurable || !desc.get) return;
        Object.defineProperty(proto, prop, {
          configurable: true,
          enumerable: desc.enumerable,
          get: desc.get,
          set: function (value) {
            if (isAdHandler(value)) {
              log('丢弃 on* 广告处理函数', prop);
              return;
            }
            return desc.set.call(this, value);
          },
        });
      });
    });
  }

  function onKeyboardIntent(event) {
    if (!event || !event.isTrusted) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    var anchor = anchorFromEvent(event);
    if (anchor && anchor.href) {
      intent = { t: Date.now(), href: anchor.href };
    }
  }

  function installClickGuard() {
    var options = { capture: true, passive: false };
    Object.keys(CLICK_EVENTS).forEach(function (type) {
      window.addEventListener(type, onPossibleHijackClick, options);
      document.addEventListener(type, onPossibleHijackClick, options);
    });
    window.addEventListener('keydown', onKeyboardIntent, { capture: true, passive: true });
    document.addEventListener('keydown', onKeyboardIntent, { capture: true, passive: true });
  }

  installListenerGuard();
  installOpenGuard();
  installNavigationGuard();
  installClickGuard();
  startObserver();
  log('已启用 v1.0.3');
})();
