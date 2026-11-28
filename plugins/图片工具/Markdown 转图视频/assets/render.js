(function (global) {
  'use strict';

  const MDT = global.MDT = global.MDT || {};

  const SHELL = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style id="mdt-reset">
  /* 透明区域显示棋盘格，避免某些浏览器把透明 iframe 渲染成白底 */
  html {
    background-color: var(--mdt-checker-base, #1c2530);
    background-image:
      linear-gradient(45deg, var(--mdt-checker-tile, rgba(127, 127, 127, .09)) 25%, transparent 25%, transparent 75%, var(--mdt-checker-tile, rgba(127, 127, 127, .09)) 75%),
      linear-gradient(45deg, var(--mdt-checker-tile, rgba(127, 127, 127, .09)) 25%, transparent 25%, transparent 75%, var(--mdt-checker-tile, rgba(127, 127, 127, .09)) 75%);
    background-size: 20px 20px;
    background-position: 0 0, 10px 10px;
  }
  body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
  #mdt-capture { box-sizing: border-box; margin: 0; }
  #mdt-capture > p {
    margin-top: var(--mdt-para-gap, .65em);
    margin-bottom: var(--mdt-para-gap, .65em);
  }
  img { max-width: 100%; }
</style>
<style id="mdt-tpl"></style>
<style id="mdt-user"></style>
</head>
<body><div id="mdt-capture"></div></body>
</html>`;

  function buildRelativeHints(root) {
    const hints = [];
    const nodes = root.querySelectorAll('[src], [href]');
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (el.tagName === 'A') continue;
      const value = el.getAttribute('src') || el.getAttribute('href') || '';
      if (!value) continue;
      if (/^(https?:|data:|blob:|#|\/)/i.test(value)) continue;
      if (hints.indexOf(value) === -1) hints.push(value);
      if (hints.length >= 5) break;
    }
    return hints;
  }

  function parseSource(mode, source) {
    const text = source || '';

    if (mode === 'markdown') {
      let html = '';
      try {
        html = marked.parse(text, { gfm: true, breaks: false, async: false });
      } catch (err) {
        html = '<p>Markdown 解析失败：' + String(err && err.message ? err.message : err) + '</p>';
      }
      const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
      const holder = document.createElement('div');
      holder.innerHTML = clean;
      return { html: clean, css: '', links: [], hints: buildRelativeHints(holder) };
    }

    // HTML 模式：完整文档与片段统一用 DOMParser 归一化
    const dom = new DOMParser().parseFromString(text, 'text/html');
    const hintRoot = dom.body || dom.documentElement;

    const cssParts = [];
    dom.querySelectorAll('style').forEach((node) => {
      cssParts.push(node.textContent || '');
      node.remove();
    });

    const links = [];
    dom.querySelectorAll('link[rel~="stylesheet"]').forEach((node) => {
      const href = node.getAttribute('href');
      if (href) links.push(href);
      node.remove();
    });

    dom.querySelectorAll('script, base, meta[http-equiv="refresh"]').forEach((node) => node.remove());

    const hints = buildRelativeHints(hintRoot);
    const rawCss = cssParts.join('\n');
    const relativeInCss = [];
    rawCss.replace(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi, (all, url) => {
      if (url && !/^(https?:|data:|blob:|#|\/)/i.test(url) && relativeInCss.indexOf(url) === -1) {
        relativeInCss.push(url);
      }
      return all;
    });
    relativeInCss.slice(0, 5).forEach((url) => {
      if (hints.indexOf(url) === -1) hints.push(url);
    });

    const css = rawCss.replace(/@import[^;]+;/gi, '');
    const bodyHtml = DOMPurify.sanitize(dom.body ? dom.body.innerHTML : text, {
      ADD_ATTR: ['target']
    });

    return { html: bodyHtml, css: css, links: links, hints: hints };
  }

  // 将代码按逻辑行拆成块级 .mdt-line（保留自动换行，不产生横向滚动条），每行前置真实行号节点
  function splitCodeLines(codeEl, metrics) {
    const doc = codeEl.ownerDocument;
    const lines = [[]];

    function walk(node, wrappers) {
      if (node.nodeType === 3) {
        const parts = String(node.nodeValue).split('\n');
        for (let i = 0; i < parts.length; i += 1) {
          if (i > 0) lines.push([]);
          if (parts[i]) lines[lines.length - 1].push({ text: parts[i], wrappers: wrappers });
        }
        return;
      }
      if (node.nodeType !== 1) return;
      // 元素可能跨越多行：只记录结构信息，落行时按行克隆，保持高亮样式连续
      const next = wrappers.concat([node.cloneNode(false)]);
      const kids = Array.prototype.slice.call(node.childNodes);
      for (let i = 0; i < kids.length; i += 1) walk(kids[i], next);
    }

    const top = Array.prototype.slice.call(codeEl.childNodes);
    for (let i = 0; i < top.length; i += 1) walk(top[i], []);

    // 末尾换行产生的空行不计
    while (lines.length && !lines[lines.length - 1].length) lines.pop();
    if (!lines.length) lines.push([]);

    codeEl.textContent = '';
    lines.forEach(function (fragments, index) {
      const lineEl = doc.createElement('span');
      lineEl.className = 'mdt-line';
      // 块级行本身用 pre 的字号/行高（充当 strut），复刻普通模式的基线
      if (metrics && metrics.preFontSize) lineEl.style.fontSize = metrics.preFontSize;
      if (metrics && metrics.preLineHeight) lineEl.style.lineHeight = metrics.preLineHeight;
      const num = doc.createElement('span');
      num.className = 'mdt-ln';
      if (metrics && metrics.codeFontSize) num.style.fontSize = metrics.codeFontSize;
      num.textContent = String(index + 1);
      num.setAttribute('aria-hidden', 'true');
      lineEl.appendChild(num);
      // 文字包一层，用 code 的字号/行高，内联盒尺寸与普通模式完全一致
      const txt = doc.createElement('span');
      txt.className = 'mdt-txt';
      if (metrics && metrics.codeFontSize) txt.style.fontSize = metrics.codeFontSize;
      if (metrics && metrics.codeLineHeight) txt.style.lineHeight = metrics.codeLineHeight;
      lineEl.appendChild(txt);
      if (!fragments.length) {
        // 空行用零宽字符占位，撑出与普通模式一致的整行高度
        txt.appendChild(doc.createTextNode('\u200b'));
      }
      fragments.forEach(function (frag) {
        let host = txt;
        frag.wrappers.forEach(function (wrapper) {
          const clone = wrapper.cloneNode(false);
          host.appendChild(clone);
          host = clone;
        });
        host.appendChild(doc.createTextNode(frag.text));
      });
      codeEl.appendChild(lineEl);
    });
  }

  // 代码块装饰：语法高亮 + 可选行号。预览与导出走同一 render 路径，因此两边一致。
  function decorateCodeBlocks(root, params) {
    if (!root) return;
    const hljs = global.hljs;
    const showNum = !!(params && params.codeLineNumbers);
    const pres = root.querySelectorAll('pre');
    for (let i = 0; i < pres.length; i += 1) {
      const pre = pres[i];
      const code = pre.querySelector('code');
      if (!code) continue;
      // 语法高亮：用户 HTML 已自带 hljs 结果则跳过
      if (hljs && typeof hljs.highlightElement === 'function' && !code.classList.contains('hljs')) {
        try { hljs.highlightElement(code); } catch (e) { /* 高亮失败不阻塞渲染 */ }
      }
      pre.classList.toggle('mdt-linenum', showNum);
      if (showNum && !code.querySelector('.mdt-line')) {
        // 普通模式下每行高度由 pre 的 strut 与 code 行高的较大者决定，这里逐项复刻
        let metrics = null;
        try {
          const view = root.ownerDocument.defaultView;
          const preCS = view.getComputedStyle(pre);
          const codeCS = view.getComputedStyle(code);
          metrics = {
            preFontSize: preCS.fontSize,
            preLineHeight: preCS.lineHeight,
            codeFontSize: codeCS.fontSize,
            codeLineHeight: codeCS.lineHeight
          };
        } catch (e) { /* 取不到就用样式表默认值 */ }
        splitCodeLines(code, metrics);
      }
    }
  }

  function colorWithAlpha(color, opacityPercent) {
    const percent = Math.max(0, Math.min(100, Number(opacityPercent)));
    if (!(percent < 100)) return color;

    let hex = String(color || '').trim();
    if (/^#([0-9a-f]{3})$/i.test(hex)) {
      hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    }
    if (!/^#([0-9a-f]{6})$/i.test(hex)) return color;

    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + (percent / 100) + ')';
  }

  function applyCaptureStyle(el, params) {
    const p = params;
    el.style.cssText = '';
    el.style.boxSizing = 'border-box';
    el.style.width = p.width + 'px';
    el.style.padding = p.padding + 'px';
    el.style.borderRadius = p.radius + 'px';
    el.style.backgroundColor = colorWithAlpha(p.background, p.bgOpacity);
    el.style.border = p.borderWidth > 0
      ? p.borderWidth + 'px solid ' + p.borderColor
      : 'none';
    el.style.boxShadow = p.shadow === 'strong'
      ? '0 18px 60px rgba(0, 0, 0, .45)'
      : (p.shadow === 'soft' ? '0 10px 34px rgba(0, 0, 0, .26)' : 'none');
    el.style.fontSize = p.fontSize + 'px';
    el.style.lineHeight = String(p.lineHeight);
    el.style.fontFamily = MDT.fontStacks[p.fontFamily] || p.fontFamily || MDT.fontStacks.system;
    if (p.letterSpacing > 0) {
      el.style.letterSpacing = p.letterSpacing + 'px';
    }
    el.style.setProperty('--mdt-para-gap', (p.paragraphSpacing == null ? 0.65 : p.paragraphSpacing) + 'em');
    if (p.heightMode === 'fixed') {
      el.style.height = p.height + 'px';
      el.style.overflow = 'hidden';
    } else {
      el.style.height = 'auto';
      el.style.overflow = 'visible';
    }
  }

  function waitForAssets(doc) {
    const jobs = [];
    try {
      if (doc.fonts && doc.fonts.ready) jobs.push(doc.fonts.ready.catch(() => null));
    } catch (err) { /* 忽略字体接口差异 */ }

    const images = Array.prototype.slice.call(doc.images || []);
    images.forEach((img) => {
      if (img.complete) return;
      jobs.push(new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve(null);
        };
        img.addEventListener('load', finish, { once: true });
        img.addEventListener('error', finish, { once: true });
        setTimeout(finish, 3000);
      }));
    });

    return Promise.all(jobs);
  }

  MDT.createRenderer = function (options) {
    const frame = options.frame;
    let ready = false;

    function doc() {
      return frame.contentDocument || (frame.contentWindow && frame.contentWindow.document) || null;
    }

    function ensureShell() {
      const d = doc();
      if (!d) return null;
      if (ready && d.getElementById('mdt-capture')) return d;
      d.open();
      d.write(SHELL);
      d.close();
      ready = true;
      return d;
    }

    function getCaptureRoot() {
      const d = ensureShell();
      return d ? d.getElementById('mdt-capture') : null;
    }

    function getCaptureEl() {
      const d = ensureShell();
      if (!d) return null;
      const root = d.getElementById('mdt-capture');
      const selector = options.getSelector ? String(options.getSelector() || '').trim() : '';
      if (selector) {
        try {
          const found = d.querySelector(selector);
          if (found) return found;
        } catch (err) { /* 非法选择器时回退整块 */ }
      }
      return root;
    }

    function render(state) {
      const d = ensureShell();
      if (!d) return null;

      const tplStyle = d.getElementById('mdt-tpl');
      const userStyle = d.getElementById('mdt-user');
      const root = d.getElementById('mdt-capture');
      const template = state.activeTemplate;
      const parsed = parseSource(state.mode, state.source);

      // 棋盘格底色跟随工具箱主题，深/浅色下都协调
      const hostStyle = getComputedStyle(document.documentElement);
      d.documentElement.style.setProperty(
        '--mdt-checker-base',
        hostStyle.getPropertyValue('--panel-2').trim() || '#1c2530'
      );

      tplStyle.textContent = template ? template.css : '';

      let userCss = '';
      if (parsed.links && parsed.links.length) {
        userCss += parsed.links
          .filter((href) => /^https?:/i.test(href))
          .map((href) => '@import url("' + href.replace(/"/g, '%22') + '");')
          .join('\n');
      }
      if (parsed.css) {
        userCss += (userCss ? '\n' : '') + parsed.css;
      }
      userStyle.textContent = userCss;

      root.className = 'mdt-capture';
      applyCaptureStyle(root, state.params);
      root.innerHTML = parsed.html;
      decorateCodeBlocks(root, state.params);

      root.scrollTop = 0;

      const rect = root.getBoundingClientRect();
      return {
        width: Math.ceil(rect.width),
        height: Math.ceil(rect.height),
        contentHeight: Math.max(Math.ceil(rect.height), root.scrollHeight),
        hints: parsed.hints
      };
    }

    return {
      render: render,
      doc: ensureShell,
      getCaptureEl: getCaptureEl,
      getCaptureRoot: getCaptureRoot,
      waitForAssets: function () {
        const d = ensureShell();
        return d ? waitForAssets(d) : Promise.resolve();
      },
      parseSource: parseSource
    };
  };

  MDT.parseSource = parseSource;
  MDT.applyCaptureStyle = applyCaptureStyle;
  MDT.colorWithAlpha = colorWithAlpha;
  MDT.waitForAssets = waitForAssets;
})(window);
