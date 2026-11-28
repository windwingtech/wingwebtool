(function (global) {
  'use strict';

  const MDT = global.MDT;
  const $ = function (id) { return document.getElementById(id); };

  const STORE_TEMPLATES = 'mdt_templates_v1';
  const STORE_STATE = 'mdt_state_v1';
  const STORE_FONTS = 'mdt_fonts_v1';

  // 常用字体预设，value 直接存 CSS font-family，便于导出时一致
  const FONT_PRESETS = [
    { name: '等宽（JetBrains Mono / Consolas）', value: MDT.fontStacks.mono },
    { name: '系统默认（无衬线）', value: MDT.fontStacks.system },
    { name: '圆润（PingFang / 微软雅黑）', value: MDT.fontStacks.rounded },
    { name: '衬线（Georgia / 宋体）', value: MDT.fontStacks.serif },
    { name: '微软雅黑', value: '"Microsoft YaHei", "PingFang SC", sans-serif' },
    { name: '黑体', value: 'SimHei, "Heiti SC", sans-serif' },
    { name: '宋体', value: 'SimSun, "Songti SC", serif' },
    { name: '楷体', value: 'KaiTi, "Kaiti SC", serif' },
    { name: '仿宋', value: 'FangSong, "Fangsong SC", serif' },
    { name: '等线', value: 'DengXian, "Microsoft YaHei", sans-serif' },
    { name: '思源黑体 / Noto Sans', value: '"Noto Sans SC", "Source Han Sans SC", sans-serif' }
  ];

  let systemFonts = [];

  const sampleMd = $('sampleMd').textContent.replace(/^\n+|\n+$/g, '');
  const sampleHtml = $('sampleHtml').textContent.replace(/^\n+|\n+$/g, '');

  const state = {
    mode: 'markdown',
    docs: {
      markdown: { text: sampleMd, name: '未命名.md', handle: null, dirty: false },
      html: { text: sampleHtml, name: '未命名.html', handle: null, dirty: false }
    },
    params: Object.assign({}, MDT.defaultParams),
    templateId: 'builtin:hud',
    userTemplates: [],
    zoom: 1,
    scrollProgress: 0,
    export: { format: 'png', scale: 2, quality: 92 },
    layout: { left: null, mid: null, right: null },
    video: {
      duration: 5, fps: 30, scale: 2,
      easing: 'easeInOut', format: 'mp4',
      inDir: 'none', inDur: 1, outDir: 'none', outDur: 1
    }
  };

  let editor = null;
  let renderer = null;
  let suppressChange = false;
  let renderTimer = null;
  let saveTimer = null;
  let lastDims = { width: 0, height: 0, contentHeight: 0 };
  let lastHintKey = '';
  let cancelFlag = false;

  /* ------------------------------------------------------------------ */
  /* 通用                                                                 */
  /* ------------------------------------------------------------------ */

  function toast(message, kind) {
    const wrap = $('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : kind === 'ok' ? ' ok' : '');
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.animation = 'toastOut .2s forwards';
      setTimeout(function () { el.remove(); }, 220);
    }, kind === 'err' ? 4200 : 2400);
  }

  function currentDoc() { return state.docs[state.mode]; }

  function defaultName() {
    return state.mode === 'html' ? '未命名.html' : '未命名.md';
  }

  function uid() {
    return 'user:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function allTemplates() {
    return MDT.builtinTemplates.concat(state.userTemplates);
  }

  function currentTemplate() {
    return MDT.templateById(allTemplates(), state.templateId) || MDT.builtinTemplates[0];
  }

  function safeBaseName() {
    const name = currentDoc().name || defaultName();
    return name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'markdown';
  }

  /* ------------------------------------------------------------------ */
  /* 本地存储                                                             */
  /* ------------------------------------------------------------------ */

  function loadUserTemplates() {
    try {
      const raw = localStorage.getItem(STORE_TEMPLATES);
      if (!raw) return [];
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return list.filter(function (item) {
        return item && typeof item.name === 'string' && typeof item.css === 'string';
      }).map(function (item) {
        return {
          id: typeof item.id === 'string' && item.id ? item.id : uid(),
          name: item.name,
          css: item.css,
          params: item.params && typeof item.params === 'object' ? item.params : {},
          builtin: false
        };
      });
    } catch (err) {
      return [];
    }
  }

  function persistTemplates() {
    try {
      localStorage.setItem(STORE_TEMPLATES, JSON.stringify(state.userTemplates));
    } catch (err) {
      toast('模板保存失败：本地存储空间不足', 'err');
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_STATE);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;

      if (saved.params && typeof saved.params === 'object') {
        state.params = normalizeParams(Object.assign({}, MDT.defaultParams, saved.params));
      }
      if (typeof saved.templateId === 'string') state.templateId = saved.templateId;
      if (typeof saved.zoom === 'number' && saved.zoom >= 0.25 && saved.zoom <= 2) state.zoom = saved.zoom;
      if (saved.export) state.export = Object.assign(state.export, saved.export);
      if (saved.video) state.video = Object.assign(state.video, saved.video);
      delete state.video.height;
      delete state.video.bgMode;
      delete state.video.bgColor;
      if (['mp4', 'webm', 'mov', 'frames'].indexOf(state.video.format) === -1) state.video.format = 'mp4';
      const fxDirs = ['none', 'top', 'bottom', 'left', 'right',
        'topLeft', 'topRight', 'bottomRight', 'bottomLeft', 'center'];
      if (fxDirs.indexOf(state.video.inDir) === -1) state.video.inDir = 'none';
      if (fxDirs.indexOf(state.video.outDir) === -1) state.video.outDir = 'none';
      // 兼容旧数据：早期把秒数当“停留”，现在改为“特效动画时长”
      const savedVideo = saved.video || {};
      if (savedVideo.inDur == null && savedVideo.inHold != null) state.video.inDur = savedVideo.inHold;
      if (savedVideo.outDur == null && savedVideo.outHold != null) state.video.outDur = savedVideo.outHold;
      delete state.video.inHold;
      delete state.video.outHold;
      state.video.inDur = clampSeconds(state.video.inDur);
      state.video.outDur = clampSeconds(state.video.outDur);
      if (saved.layout && typeof saved.layout === 'object') {
        ['left', 'mid', 'right'].forEach(function (key) {
          const value = Number(saved.layout[key]);
          if (isFinite(value) && value > 0) state.layout[key] = value;
        });
      }
      if (saved.mode === 'html' || saved.mode === 'markdown') state.mode = saved.mode;

      if (saved.docs) {
        ['markdown', 'html'].forEach(function (mode) {
          const item = saved.docs[mode];
          if (item && typeof item.text === 'string') {
            state.docs[mode].text = item.text;
            if (typeof item.name === 'string' && item.name) state.docs[mode].name = item.name;
          }
        });
      }
    } catch (err) {
      /* 忽略损坏的本地状态 */
    }
  }

  function persistState() {
    const payload = {
      mode: state.mode,
      params: state.params,
      templateId: state.templateId,
      zoom: state.zoom,
      export: state.export,
      layout: state.layout,
      video: state.video,
      docs: {
        markdown: { text: state.docs.markdown.text.slice(0, 300000), name: state.docs.markdown.name },
        html: { text: state.docs.html.text.slice(0, 300000), name: state.docs.html.name }
      }
    };
    try {
      localStorage.setItem(STORE_STATE, JSON.stringify(payload));
    } catch (err) {
      /* 内容过大时放弃草稿同步 */
    }
  }

  function persistStateSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistState, 500);
  }

  /* ------------------------------------------------------------------ */
  /* 字体                                                                 */
  /* ------------------------------------------------------------------ */

  function loadStoredFonts() {
    try {
      const raw = localStorage.getItem(STORE_FONTS);
      if (!raw) return [];
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return list.filter(function (name) { return typeof name === 'string' && name; });
    } catch (err) {
      return [];
    }
  }

  function persistFonts() {
    try {
      localStorage.setItem(STORE_FONTS, JSON.stringify(systemFonts));
    } catch (err) {
      /* 忽略存储失败 */
    }
  }

  // 兼容旧数据：字体存的是 mono/system 等键，透明背景改为用 bgOpacity 表示
  function normalizeParams(p) {
    if (typeof p.fontFamily === 'string' && MDT.fontStacks[p.fontFamily]) {
      p.fontFamily = MDT.fontStacks[p.fontFamily];
    }
    if (p.transparent === true) p.bgOpacity = 0;
    else if (p.bgOpacity == null) p.bgOpacity = 100;
    delete p.transparent;
    if (p.letterSpacing == null) p.letterSpacing = 0;
    if (p.paragraphSpacing == null) p.paragraphSpacing = 0.65;
    if (typeof p.codeLineNumbers !== 'boolean') p.codeLineNumbers = false;
    return p;
  }

  function loadLocalFonts() {
    if (!window.queryLocalFonts) {
      toast('当前浏览器不支持读取系统字体，请使用 Chrome / Edge', 'err');
      return;
    }
    $('btnLoadFonts').disabled = true;
    $('btnLoadFonts').textContent = '读取中…';

    window.queryLocalFonts().then(function (fonts) {
      const names = [];
      const seen = {};
      (fonts || []).forEach(function (font) {
        const name = font && (font.fullName || font.family);
        if (!name || seen[name]) return;
        seen[name] = true;
        names.push(name);
      });
      names.sort(function (a, b) { return a.localeCompare(b, 'zh-CN'); });
      systemFonts = names;
      persistFonts();
      buildFontOptions();
      toast('已读取 ' + names.length + ' 款系统字体', 'ok');
    }).catch(function (err) {
      const name = err && err.name;
      if (name === 'NotAllowedError') toast('字体访问被拒绝，请允许权限后重试', 'err');
      else if (name === 'SecurityError') toast('需要 HTTPS 或 localhost 才能读取字体', 'err');
      else toast('读取字体失败：' + (err && err.message ? err.message : err), 'err');
    }).then(function () {
      $('btnLoadFonts').disabled = false;
      $('btnLoadFonts').textContent = '读取系统字体';
    });
  }

  function buildFontOptions() {
    const select = $('pFont');
    const current = MDT.fontStacks[state.params.fontFamily] || state.params.fontFamily || MDT.fontStacks.system;
    select.innerHTML = '';

    FONT_PRESETS.forEach(function (item) {
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.name;
      select.appendChild(opt);
    });

    if (systemFonts.length) {
      const group = document.createElement('optgroup');
      group.label = '系统字体';
      systemFonts.forEach(function (name) {
        const opt = document.createElement('option');
        opt.value = '"' + name.replace(/"/g, '') + '", sans-serif';
        opt.textContent = name;
        group.appendChild(opt);
      });
      select.appendChild(group);
    }

    // 模板可能保存了预设之外的字体，补一个选项避免显示为空
    const exists = Array.prototype.some.call(select.options, function (opt) {
      return opt.value === current;
    });
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = current;
      opt.textContent = current;
      select.appendChild(opt);
    }
    select.value = current;
  }

  /* ------------------------------------------------------------------ */
  /* 编辑器                                                               */
  /* ------------------------------------------------------------------ */

  function initEditor() {
    editor = CodeMirror.fromTextArea($('editor'), {
      mode: 'markdown',
      theme: 'mdt',
      lineNumbers: true,
      lineWrapping: true,
      tabSize: 2,
      indentUnit: 2,
      viewportMargin: 60
    });

    editor.on('change', function () {
      if (suppressChange) return;
      currentDoc().text = editor.getValue();
      currentDoc().dirty = true;
      updateFileUI();
      updateEditorStat();
      scheduleRender();
      persistStateSoon();
    });

    suppressChange = true;
    editor.setValue(currentDoc().text);
    suppressChange = false;
    currentDoc().dirty = false;
  }

  function switchMode(mode) {
    if (mode === state.mode) return;
    currentDoc().text = editor.getValue();
    state.mode = mode;

    const seg = $('modeSeg');
    Array.prototype.forEach.call(seg.children, function (btn) {
      btn.classList.toggle('is-active', btn.dataset.mode === mode);
    });

    suppressChange = true;
    editor.setOption('mode', mode === 'html' ? 'htmlmixed' : 'markdown');
    editor.setValue(currentDoc().text);
    suppressChange = false;

    updateFileUI();
    updateEditorStat();
    renderNow();
    persistStateSoon();
  }

  function updateFileUI() {
    $('fileName').textContent = currentDoc().name || defaultName();
    $('dirtyFlag').classList.toggle('is-on', !!currentDoc().dirty);
  }

  function updateEditorStat() {
    const text = editor ? editor.getValue() : '';
    const lines = text ? text.split('\n').length : 0;
    $('editorStat').textContent = text.length + ' 字符 · ' + lines + ' 行';
  }

  function markSaved() {
    currentDoc().dirty = false;
    updateFileUI();
    persistStateSoon();
  }

  /* ------------------------------------------------------------------ */
  /* 渲染与预览                                                           */
  /* ------------------------------------------------------------------ */

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(function () { renderNow(); }, 140);
  }

  function renderNow(forceNormal) {
    if (!renderer) return;
    // 预览阶段始终按完整内容渲染，由 layoutPreview 决定裁剪窗口；
    // 导出图片时 forceNormal 为 true，按用户选择的固定高度渲染。
    const params = Object.assign({}, state.params, {
      heightMode: forceNormal ? state.params.heightMode : 'auto'
    });

    let dims = null;
    try {
      dims = renderer.render({
        mode: state.mode,
        source: currentDoc().text,
        params: params,
        activeTemplate: currentTemplate()
      });
    } catch (err) {
      toast('渲染失败：' + (err && err.message ? err.message : err), 'err');
      return;
    }
    if (!dims) return;

    lastDims = dims;
    const prevW = $('frameBox').offsetWidth;
    const prevH = $('frameBox').offsetHeight;
    layoutPreview(dims, !!forceNormal);
    if (prevW !== $('frameBox').offsetWidth || prevH !== $('frameBox').offsetHeight) {
      centerStage();
    }
    updateStats(dims, !!forceNormal);
    refreshSelectorOptions();

    if (dims.hints && dims.hints.length) {
      const key = dims.hints.join('|');
      if (key !== lastHintKey) {
        lastHintKey = key;
        toast('检测到相对路径资源，导出时可能无法加载：' + dims.hints[0], 'err');
      }
    }
  }

  // 视频视口高度跟随样式里的高度：固定高度即视口高度，自动高度输出完整内容
  function videoViewportHeight(dims) {
    const d = dims || lastDims;
    if (state.params.heightMode === 'fixed') {
      return Math.min(d.height, Math.max(40, state.params.height));
    }
    return d.height;
  }

  // 预览窗口高度：固定高度按设定值裁剪，自动高度时等于内容高度
  function previewWindowHeight(dims) {
    if (state.params.heightMode === 'fixed') {
      return Math.min(dims.height, Math.max(40, state.params.height));
    }
    return dims.height;
  }

  function layoutPreview(dims, forceNormal) {
    const z = state.zoom;
    const windowHeight = forceNormal ? dims.height : previewWindowHeight(dims);
    const maxOffset = Math.max(0, dims.height - windowHeight);
    const scrollable = !forceNormal && maxOffset > 1;
    const offset = Math.round(maxOffset * (state.scrollProgress / 1000));

    const box = $('frameBox');
    box.style.width = Math.ceil(dims.width * z) + 'px';
    box.style.height = Math.ceil(windowHeight * z) + 'px';
    // 圆角按“可视窗口”绘制：内容比窗口高时，滚动到任意位置四周都有圆角，
    // 与固定高度导出的成品一致，而不是只在内容最底部才出现下圆角。
    box.style.borderRadius = Math.round((state.params.radius || 0) * z) + 'px';
    // 边框同样贴可视窗口，避免上下边框只在滚到内容两端时才出现
    box.style.setProperty('--frame-bw', (state.params.borderWidth > 0
      ? state.params.borderWidth * z
      : 0) + 'px');
    box.style.setProperty('--frame-bc', state.params.borderColor || 'transparent');

    const frame = $('frame');
    frame.style.width = dims.width + 'px';
    frame.style.height = dims.height + 'px';
    frame.style.transform = scrollable
      ? 'scale(' + z + ') translateY(' + (-offset) + 'px)'
      : 'scale(' + z + ')';

    $('zoomVal').textContent = Math.round(z * 100) + '%';
    $('viewportBar').hidden = !scrollable;
    $('scrollVal').textContent = Math.round((state.scrollProgress / 1000) * 100) + '%';
    $('scrollRange').value = String(state.scrollProgress);
  }

  function updateStats(dims, forceNormal) {
    const windowHeight = forceNormal ? dims.height : previewWindowHeight(dims);
    let text = dims.width + ' × ' + windowHeight + 'px';
    if (dims.height > windowHeight + 1) {
      text += '（内容高 ' + dims.height + 'px）';
    }
    $('sizeStat').textContent = text;
    $('renderStat').textContent = '模板：' + currentTemplate().name;

    const ex = state.export;
    const exportHeight = state.params.heightMode === 'fixed'
      ? Math.min(dims.height, state.params.height)
      : dims.height;
    $('exportHint').textContent = '导出尺寸：' + Math.round(dims.width * ex.scale) + ' × '
      + Math.round(exportHeight * ex.scale) + ' px';
    updateVideoHint(dims);
  }

  function updateVideoHint(dims) {
    const v = state.video;
    const d = dims || lastDims;
    const viewport = videoViewportHeight(d);
    const timeline = MDT.buildTimeline({
      maxOffset: Math.max(0, d.contentHeight - viewport),
      scrollDuration: v.duration,
      inDir: v.inDir, inDur: v.inDur,
      outDir: v.outDir, outDur: v.outDur
    });
    const frames = Math.max(1, Math.round(timeline.total * v.fps));
    const prefix = v.format === 'frames' ? 'PNG 序列帧' : '视频';
    $('videoHint').textContent = prefix + '：预计 ' + frames + ' 帧，输出 '
      + Math.round(d.width * v.scale) + ' × ' + Math.round(viewport * v.scale) + ' px，总时长 '
      + timeline.total.toFixed(1) + 's';
  }

  function clampSeconds(value) {
    const n = Number(value);
    if (!isFinite(n) || n < 0) return 0;
    return Math.min(30, n);
  }

  function changeZoom(delta) {
    state.zoom = Math.min(2, Math.max(0.25, Math.round((state.zoom + delta) * 100) / 100));
    layoutPreview(lastDims, false);
    persistStateSoon();
  }

  /* ------------------------------------------------------------------ */
  /* 参数绑定                                                             */
  /* ------------------------------------------------------------------ */

  // 生成元素在 #mdt-capture 内的唯一选择器（用于下拉候选项与截图定位）
  function uniqueSelectorOf(el, root) {
    if (!el || el === root) return '';
    if (el.id) {
      try { return '#' + CSS.escape(el.id); } catch (e) { return '#' + el.id; }
    }
    const parts = [];
    let node = el;
    while (node && node !== root && node.nodeType === 1) {
      const tag = node.tagName.toLowerCase();
      let index = 1;
      let sib = node.previousElementSibling;
      while (sib) {
        if (sib.tagName === node.tagName) index += 1;
        sib = sib.previousElementSibling;
      }
      parts.unshift(tag + ':nth-of-type(' + index + ')');
      node = node.parentElement;
    }
    return '#mdt-capture > ' + parts.join(' > ');
  }

  // 扫描预览内容，列出可作为截图目标的可读候选项
  function collectCaptureCandidates(doc) {
    const root = doc && doc.getElementById ? doc.getElementById('mdt-capture') : null;
    if (!root) return [];
    const types = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'blockquote', 'pre', 'img'];
    const counter = {};
    types.forEach(function (t) { counter[t] = 0; });
    const list = [];
    const selector = types.join(',') + ',[id]';
    let nodes;
    try { nodes = root.querySelectorAll(selector); } catch (e) { return []; }
    const seen = new Set();
    nodes.forEach(function (el) {
      if (el === root || seen.has(el)) return;
      seen.add(el);
      const tag = el.tagName.toLowerCase();
      let label;
      if (/^h[1-6]$/.test(tag)) {
        const text = (el.textContent || '').trim().replace(/\s+/g, ' ');
        label = '标题：' + (text ? text.slice(0, 18) : '(空)');
      } else if (types.indexOf(tag) >= 0) {
        counter[tag] += 1;
        const n = counter[tag];
        if (tag === 'table') label = '第 ' + n + ' 张表格';
        else if (tag === 'blockquote') label = '第 ' + n + ' 条引用';
        else if (tag === 'pre') label = '第 ' + n + ' 个代码块';
        else if (tag === 'img') {
          const alt = el.getAttribute('alt') || '';
          label = '第 ' + n + ' 张图片' + (alt ? '：' + alt.slice(0, 12) : '');
        } else label = tag + ' ' + n;
      } else if (el.id) {
        label = '#' + el.id;
      } else {
        return;
      }
      list.push({ value: uniqueSelectorOf(el, root), label: label });
    });
    return list.slice(0, 30);
  }

  // 归一化选择器：空 / 旧占位符 #mdt-capture 都视为整块
  function normalizeSelector(v) {
    const s = String(v == null ? '' : v).trim();
    return s === '#mdt-capture' ? '' : s;
  }

  // 根据预览内容重建「截图目标」下拉，并保持当前选择
  function refreshSelectorOptions() {
    const sel = $('pSelector');
    if (!sel) return;
    const current = normalizeSelector(state.params.selector);

    const opts = [{ value: '', label: '整块内容（默认）' }];
    try {
      const doc = renderer && renderer.doc ? renderer.doc() : null;
      collectCaptureCandidates(doc).forEach(function (c) { opts.push(c); });
    } catch (e) { /* 预览未就绪 */ }
    opts.push({ value: '__custom__', label: '自定义选择器…' });

    sel.innerHTML = '';
    let matched = '';
    opts.forEach(function (o) {
      const option = document.createElement('option');
      option.value = o.value;
      option.textContent = o.label;
      sel.appendChild(option);
      if (o.value && o.value === current) matched = o.value;
    });

    const custom = $('pSelectorCustom');
    if (matched) {
      sel.value = matched;
      custom.value = '';
      custom.classList.add('is-hidden');
    } else if (current) {
      // 当前选择器不在候选列表（自定义或内容已变化）→ 归入自定义
      sel.value = '__custom__';
      custom.value = current;
      custom.classList.remove('is-hidden');
    } else {
      sel.value = '';
      custom.value = '';
      custom.classList.add('is-hidden');
    }
  }

  function bindSelectorControl() {
    const sel = $('pSelector');
    const custom = $('pSelectorCustom');
    sel.addEventListener('change', function () {
      if (sel.value === '__custom__') {
        custom.classList.remove('is-hidden');
        custom.focus();
        state.params.selector = normalizeSelector(custom.value);
      } else {
        custom.classList.add('is-hidden');
        state.params.selector = normalizeSelector(sel.value);
      }
      scheduleRender();
      persistStateSoon();
    });
    custom.addEventListener('input', function () {
      state.params.selector = normalizeSelector(custom.value);
      scheduleRender();
      persistStateSoon();
    });
  }

  function syncParamInputs() {
    const p = state.params;
    $('pWidth').value = p.width;
    $('pPadding').value = p.padding;
    $('pHeightMode').value = p.heightMode;
    $('pHeight').value = p.height;
    $('pRadius').value = p.radius;
    $('pShadow').value = p.shadow;
    $('pBg').value = p.background;
    syncBgOpacity();
    $('pBorderW').value = p.borderWidth;
    $('pBorderColor').value = p.borderColor;
    $('pFontSize').value = p.fontSize;
    $('pLineHeight').value = p.lineHeight;
    $('pLetterSpacing').value = p.letterSpacing == null ? 0 : p.letterSpacing;
    $('pParaSpacing').value = p.paragraphSpacing == null ? 0.65 : p.paragraphSpacing;
    $('pCodeLineNum').checked = !!p.codeLineNumbers;
    buildFontOptions();
    refreshSelectorOptions();
  }

  function syncBgOpacity() {
    const p = state.params;
    const value = p.bgOpacity == null ? 100 : p.bgOpacity;
    $('pBgOpacity').value = String(value);
    $('pBgOpacityVal').textContent = Math.round(value) + '%';
  }

  function bindParam(id, key, kind) {
    const el = $(id);
    const handler = function () {
      let value;
      if (kind === 'number') value = Number(el.value);
      else if (kind === 'bool') value = el.checked;
      else value = el.value;

      if (kind === 'number' && !isFinite(value)) return;
      state.params[key] = value;
      scheduleRender();
      persistStateSoon();
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  }

  function bindParams() {
    bindParam('pWidth', 'width', 'number');
    bindParam('pPadding', 'padding', 'number');
    bindParam('pHeightMode', 'heightMode', 'text');
    bindParam('pHeight', 'height', 'number');
    bindParam('pRadius', 'radius', 'number');
    bindParam('pShadow', 'shadow', 'text');
    bindParam('pBg', 'background', 'text');
    bindParam('pBorderW', 'borderWidth', 'number');
    bindParam('pBorderColor', 'borderColor', 'text');
    bindParam('pFontSize', 'fontSize', 'number');
    bindParam('pLineHeight', 'lineHeight', 'number');
    bindParam('pLetterSpacing', 'letterSpacing', 'number');
    bindParam('pParaSpacing', 'paragraphSpacing', 'number');
    bindParam('pFont', 'fontFamily', 'text');
    bindParam('pCodeLineNum', 'codeLineNumbers', 'bool');
    bindSelectorControl();

    $('pBgOpacity').addEventListener('input', function () {
      state.params.bgOpacity = Number(this.value);
      $('pBgOpacityVal').textContent = Math.round(state.params.bgOpacity) + '%';
      scheduleRender();
      persistStateSoon();
    });

    $('btnLoadFonts').addEventListener('click', loadLocalFonts);
  }

  function bindExportSettings() {
    const ex = state.export;
    $('exFormat').value = ex.format;
    $('exScale').value = String(ex.scale);
    $('exQuality').value = String(ex.quality);
    $('exQualityVal').textContent = ex.quality + '%';
    $('qualityField').style.display = ex.format === 'webp' ? '' : 'none';

    $('exFormat').addEventListener('change', function () {
      ex.format = this.value;
      $('qualityField').style.display = ex.format === 'webp' ? '' : 'none';
      updateStats(lastDims);
      persistStateSoon();
    });
    $('exScale').addEventListener('change', function () {
      ex.scale = Number(this.value);
      updateStats(lastDims);
      persistStateSoon();
    });
    $('exQuality').addEventListener('input', function () {
      ex.quality = Number(this.value);
      $('exQualityVal').textContent = ex.quality + '%';
      persistStateSoon();
    });
  }

  function bindVideoSettings() {
    const v = state.video;
    $('vDuration').value = v.duration;
    $('vFps').value = String(v.fps);
    $('vScale').value = String(v.scale);
    $('vEasing').value = v.easing;
    $('vFormat').value = v.format;
    $('vInDir').value = v.inDir;
    $('vInDur').value = v.inDur;
    $('vOutDir').value = v.outDir;
    $('vOutDur').value = v.outDur;

    function read() {
      v.duration = Math.max(0.5, Number($('vDuration').value) || 5);
      v.fps = Number($('vFps').value) || 30;
      v.scale = Number($('vScale').value) || 2;
      v.easing = $('vEasing').value;
      v.format = $('vFormat').value;
      v.inDir = $('vInDir').value;
      v.inDur = clampSeconds($('vInDur').value);
      v.outDir = $('vOutDir').value;
      v.outDur = clampSeconds($('vOutDur').value);
      updateVideoHint(lastDims);
      persistStateSoon();
    }

    ['vDuration', 'vFps', 'vScale', 'vEasing', 'vFormat', 'vInDir', 'vInDur', 'vOutDir', 'vOutDur'].forEach(function (id) {
      $(id).addEventListener('change', read);
      $(id).addEventListener('input', read);
    });

    // 特效动画时长限制在 0–30 秒，输入越界时立即回填
    ['vInDur', 'vOutDur'].forEach(function (id) {
      const el = $(id);
      function clampField() { el.value = String(clampSeconds(el.value)); }
      el.addEventListener('input', function () {
        const n = Number(el.value);
        if (el.value !== '' && (n > 30 || n < 0)) clampField();
      });
      el.addEventListener('change', clampField);
      el.addEventListener('blur', clampField);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 模板                                                                 */
  /* ------------------------------------------------------------------ */

  function rebuildTemplateSelect() {
    const select = $('tplSelect');
    select.innerHTML = '';
    allTemplates().forEach(function (tpl) {
      const opt = document.createElement('option');
      opt.value = tpl.id;
      opt.textContent = tpl.name + (tpl.builtin ? '（内置）' : '');
      select.appendChild(opt);
    });
    select.value = state.templateId;
  }

  function applyTemplateById(id, resetParams) {
    const tpl = MDT.templateById(allTemplates(), id);
    if (!tpl) return;
    state.templateId = id;

    if (resetParams) {
      state.params = normalizeParams(Object.assign({}, MDT.defaultParams, tpl.params, {
        heightMode: 'auto',
        height: state.params.height,
        selector: state.params.selector
      }));
    } else {
      state.params = normalizeParams(Object.assign({}, MDT.defaultParams, tpl.params, {
        heightMode: state.params.heightMode,
        height: state.params.height,
        selector: state.params.selector
      }));
    }

    syncParamInputs();
    $('tplSelect').value = id;
    renderNow();
    persistStateSoon();
  }

  let tplEditor = null;
  let tplSelectedId = null;

  function ensureTplEditor() {
    if (tplEditor) return tplEditor;
    tplEditor = CodeMirror.fromTextArea($('tplCssEditor'), {
      mode: 'css',
      theme: 'mdt',
      lineNumbers: true,
      lineWrapping: true,
      tabSize: 2
    });
    return tplEditor;
  }

  function selectedTplInDialog() {
    return MDT.templateById(allTemplates(), tplSelectedId);
  }

  function renderTplList() {
    const wrap = $('tplItems');
    wrap.innerHTML = '';
    allTemplates().forEach(function (tpl) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tpl-item' + (tpl.id === tplSelectedId ? ' is-active' : '');
      const name = document.createElement('span');
      name.textContent = tpl.name;
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = tpl.builtin ? '内置' : '自定义';
      btn.appendChild(name);
      btn.appendChild(badge);
      btn.addEventListener('click', function () { selectTplInDialog(tpl.id); });
      wrap.appendChild(btn);
    });
  }

  function selectTplInDialog(id) {
    const tpl = MDT.templateById(allTemplates(), id);
    if (!tpl) return;
    tplSelectedId = id;
    ensureTplEditor();
    $('tplName').value = tpl.name;
    $('tplName').disabled = !!tpl.builtin;
    $('tplKind').textContent = tpl.builtin ? '内置模板' : '自定义模板';
    tplEditor.setOption('readOnly', tpl.builtin ? 'nocursor' : false);
    tplEditor.setValue(tpl.css);
    $('tplSave').disabled = !!tpl.builtin;
    $('tplDelete').disabled = !!tpl.builtin;
    renderTplList();
    setTimeout(function () { tplEditor.refresh(); }, 20);
  }

  function openTplDialog() {
    const dialog = $('tplDialog');
    if (!dialog.open) dialog.showModal();
    ensureTplEditor();
    tplSelectedId = state.templateId;
    renderTplList();
    selectTplInDialog(state.templateId);
    setTimeout(function () { tplEditor.refresh(); }, 40);
  }

  function newTemplateFrom(source, suffix) {
    const name = (source ? source.name : '我的模板') + (suffix || '');
    const tpl = {
      id: uid(),
      name: name,
      builtin: false,
      css: source ? source.css : (MDT.baseCss + '.mdt-capture {\n  --tpl-fg: #e6edf3;\n  --tpl-accent: #58a6ff;\n}\n'),
      params: Object.assign({}, source ? source.params : state.params)
    };
    state.userTemplates.push(tpl);
    persistTemplates();
    rebuildTemplateSelect();
    return tpl;
  }

  function bindTemplateDialog() {
    $('btnTplManage').addEventListener('click', openTplDialog);
    $('tplClose').addEventListener('click', function () { $('tplDialog').close(); });

    $('tplSelect').addEventListener('change', function () {
      applyTemplateById(this.value, false);
    });

    $('tplNew').addEventListener('click', function () {
      const tpl = newTemplateFrom(null, '');
      tplSelectedId = tpl.id;
      renderTplList();
      selectTplInDialog(tpl.id);
      toast('已新建模板，修改后点「保存模板」', 'ok');
    });

    $('tplDuplicate').addEventListener('click', function () {
      const source = selectedTplInDialog();
      if (!source) return;
      const tpl = newTemplateFrom(source, ' 副本');
      tplSelectedId = tpl.id;
      renderTplList();
      selectTplInDialog(tpl.id);
      toast('已复制为自定义模板', 'ok');
    });

    $('tplDelete').addEventListener('click', function () {
      const tpl = selectedTplInDialog();
      if (!tpl || tpl.builtin) return;
      if (!confirm('确定删除模板「' + tpl.name + '」？')) return;
      state.userTemplates = state.userTemplates.filter(function (item) { return item.id !== tpl.id; });
      persistTemplates();
      if (state.templateId === tpl.id) {
        state.templateId = MDT.builtinTemplates[0].id;
        applyTemplateById(state.templateId, false);
      }
      rebuildTemplateSelect();
      tplSelectedId = state.templateId;
      renderTplList();
      selectTplInDialog(tplSelectedId);
      toast('模板已删除', 'ok');
    });

    $('tplSave').addEventListener('click', function () {
      const tpl = selectedTplInDialog();
      if (!tpl || tpl.builtin) return;
      const name = $('tplName').value.trim();
      if (!name) { toast('请填写模板名称', 'err'); return; }
      tpl.name = name;
      tpl.css = tplEditor.getValue();
      tpl.params = Object.assign({}, state.params);
      persistTemplates();
      rebuildTemplateSelect();
      if (state.templateId === tpl.id) renderNow();
      renderTplList();
      selectTplInDialog(tpl.id);
      toast('模板已保存', 'ok');
    });

    $('tplApply').addEventListener('click', function () {
      const tpl = selectedTplInDialog();
      if (!tpl) return;
      applyTemplateById(tpl.id, false);
      $('tplDialog').close();
      toast('已应用模板：' + tpl.name, 'ok');
    });

    $('tplExport').addEventListener('click', function () {
      const payload = JSON.stringify({ version: 1, templates: state.userTemplates }, null, 2);
      MDT.downloadBlob(new Blob([payload], { type: 'application/json' }), 'mdt-templates.json');
    });

    $('tplImport').addEventListener('click', function () { $('tplFileInput').click(); });

    $('tplFileInput').addEventListener('change', function () {
      const file = this.files && this.files[0];
      this.value = '';
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function () {
        try {
          const data = JSON.parse(String(reader.result));
          const list = Array.isArray(data) ? data : (data && Array.isArray(data.templates) ? data.templates : []);
          let count = 0;
          list.forEach(function (item) {
            if (!item || typeof item.name !== 'string' || typeof item.css !== 'string') return;
            state.userTemplates.push({
              id: uid(),
              name: item.name,
              css: item.css,
              params: item.params && typeof item.params === 'object' ? item.params : {},
              builtin: false
            });
            count += 1;
          });
          if (!count) { toast('没有找到有效模板', 'err'); return; }
          persistTemplates();
          rebuildTemplateSelect();
          renderTplList();
          toast('已导入 ' + count + ' 个模板', 'ok');
        } catch (err) {
          toast('导入失败：JSON 格式不正确', 'err');
        }
      };
      reader.readAsText(file);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 文件读写                                                             */
  /* ------------------------------------------------------------------ */

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.md,.markdown,.txt,.html,.htm,text/markdown,text/html,text/plain';
  fileInput.hidden = true;
  document.body.appendChild(fileInput);

  function detectMode(name) {
    return /\.(html?|htm)$/i.test(name || '') ? 'html' : 'markdown';
  }

  function applyLoaded(text, name, handle, mode) {
    const target = mode || detectMode(name);
    currentDoc().text = editor.getValue();

    state.docs[target] = {
      text: text,
      name: name || (target === 'html' ? '未命名.html' : '未命名.md'),
      handle: handle || null,
      dirty: false
    };

    if (state.mode !== target) {
      state.mode = target;
      Array.prototype.forEach.call($('modeSeg').children, function (btn) {
        btn.classList.toggle('is-active', btn.dataset.mode === target);
      });
      suppressChange = true;
      editor.setOption('mode', target === 'html' ? 'htmlmixed' : 'markdown');
      editor.setValue(text);
      suppressChange = false;
    } else {
      suppressChange = true;
      editor.setValue(text);
      suppressChange = false;
    }

    updateFileUI();
    updateEditorStat();
    renderNow();
    persistStateSoon();
  }

  async function openDocument() {
    if (currentDoc().dirty && !confirm('当前内容有未保存的修改，确定继续打开其他文件？')) return;

    if (window.showOpenFilePicker) {
      try {
        const handles = await window.showOpenFilePicker({
          multiple: false,
          types: [{
            description: 'Markdown / HTML',
            accept: {
              'text/plain': ['.md', '.markdown', '.txt'],
              'text/html': ['.html', '.htm']
            }
          }]
        });
        const handle = handles[0];
        const file = await handle.getFile();
        applyLoaded(await file.text(), file.name, handle, detectMode(file.name));
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        toast('自动打开失败，改用文件选择器', 'err');
      }
    }
    fileInput.click();
  }

  fileInput.addEventListener('change', function () {
    const file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    const mode = detectMode(file.name);
    const reader = new FileReader();
    reader.onload = function () {
      applyLoaded(String(reader.result), file.name, null, mode);
      toast('已打开：' + file.name, 'ok');
    };
    reader.readAsText(file);
  });

  async function saveDocument(asNew) {
    const doc = currentDoc();
    const text = editor.getValue();
    const suggestedName = doc.name || defaultName();
    const type = state.mode === 'html' ? 'text/html' : 'text/markdown';
    const blob = new Blob([text], { type: type });

    if (doc.handle && !asNew) {
      try {
        const writable = await doc.handle.createWritable();
        await writable.write(blob);
        await writable.close();
        markSaved();
        toast('已保存：' + doc.name, 'ok');
        return;
      } catch (err) {
        toast('写回原文件失败，请另存为', 'err');
      }
    }

    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: suggestedName,
          types: [{
            description: state.mode === 'html' ? 'HTML 文件' : 'Markdown 文件',
            accept: state.mode === 'html'
              ? { 'text/html': ['.html', '.htm'] }
              : { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] }
          }]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();

        doc.handle = handle;
        doc.name = handle.name || suggestedName;
        markSaved();
        updateFileUI();
        toast('已保存：' + doc.name, 'ok');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        toast('保存对话框不可用，改为下载副本', 'err');
      }
    }

    MDT.downloadBlob(blob, suggestedName);
    markSaved();
    toast('已下载副本：' + suggestedName, 'ok');
  }

  function newDocument() {
    if (currentDoc().dirty && !confirm('当前内容有未保存的修改，确定新建？')) return;
    const doc = currentDoc();
    doc.text = '';
    doc.name = defaultName();
    doc.handle = null;
    doc.dirty = false;
    suppressChange = true;
    editor.setValue('');
    suppressChange = false;
    updateFileUI();
    updateEditorStat();
    renderNow();
    persistStateSoon();
    toast('已新建空白文档', 'ok');
  }

  function bindFileActions() {
    $('btnNew').addEventListener('click', newDocument);
    $('btnOpen').addEventListener('click', openDocument);
    $('btnSave').addEventListener('click', function () { saveDocument(false); });
    $('btnSaveAs').addEventListener('click', function () { saveDocument(true); });

    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveDocument(false);
      }
    });

    const pane = document.querySelector('.pane-editor');
    pane.addEventListener('dragover', function (event) {
      event.preventDefault();
    });
    pane.addEventListener('drop', function (event) {
      event.preventDefault();
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (!file) return;
      if (currentDoc().dirty && !confirm('当前内容有未保存的修改，确定载入拖入的文件？')) return;
      const mode = detectMode(file.name);
      const reader = new FileReader();
      reader.onload = function () {
        applyLoaded(String(reader.result), file.name, null, mode);
        toast('已载入：' + file.name, 'ok');
      };
      reader.readAsText(file);
    });

    window.addEventListener('beforeunload', function (event) {
      if (state.docs.markdown.dirty || state.docs.html.dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 导出                                                                 */
  /* ------------------------------------------------------------------ */

  function showBusy(text) {
    cancelFlag = false;
    $('busyText').textContent = text || '处理中…';
    $('busySub').textContent = '请保持当前标签页在前台';
    $('busyBar').style.width = '0%';
    $('busy').hidden = false;
  }

  function setBusyProgress(ratio, sub) {
    $('busyBar').style.width = Math.round(Math.max(0, Math.min(1, ratio)) * 100) + '%';
    if (typeof sub === 'string') $('busySub').textContent = sub;
  }

  function hideBusy() {
    $('busy').hidden = true;
  }

  // 视频/序列帧背景统一跟随「样式 → 背景」与背景不透明度
  function videoBackground() {
    return MDT.colorWithAlpha(state.params.background, state.params.bgOpacity);
  }

  async function exportImage() {
    if (!currentDoc().text.trim()) { toast('内容为空，无法导出', 'err'); return; }
    const ex = state.export;
    showBusy('正在渲染图片…');
    try {
      renderNow(true);
      const res = await MDT.exportImage({
        element: renderer.getCaptureEl(),
        frame: $('frame'),
        waitForAssets: renderer.waitForAssets,
        scale: ex.scale,
        format: ex.format,
        quality: ex.quality / 100,
        background: MDT.colorWithAlpha(state.params.background, state.params.bgOpacity)
      });
      MDT.downloadBlob(res.blob, safeBaseName() + '.' + (ex.format === 'webp' ? 'webp' : 'png'));
      toast('已导出 ' + res.width + ' × ' + res.height + ' 图片', 'ok');
    } catch (err) {
      toast('导出失败：' + (err && err.message ? err.message : err), 'err');
    } finally {
      hideBusy();
      renderNow();
    }
  }

  async function exportVideo() {
    if (!currentDoc().text.trim()) { toast('内容为空，无法导出', 'err'); return; }
    const v = state.video;
    if (v.format === 'frames') {
      await exportFrames();
      return;
    }

    // 仅 WebM / MOV / PNG 序列帧保留透明通道；不支持透明的格式（如 MP4）自动忽略半透明设置，按不透明背景导出
    const supportsAlpha = ['webm', 'mov', 'frames'].indexOf(v.format) !== -1;
    const wantsAlpha = supportsAlpha && state.params.bgOpacity < 100;
    const background = supportsAlpha
      ? videoBackground()
      : MDT.colorWithAlpha(state.params.background, 100);
    showBusy(wantsAlpha ? '正在准备透明视频编码…' : '正在渲染完整内容…');
    try {
      renderNow(true);
      const res = await MDT.exportVideo({
        element: renderer.getCaptureEl(),
        frame: $('frame'),
        waitForAssets: renderer.waitForAssets,
        scale: v.scale,
        viewportHeight: videoViewportHeight(),
        radius: state.params.radius,
        borderWidth: state.params.borderWidth,
        borderColor: state.params.borderColor,
        duration: v.duration,
        fps: v.fps,
        easing: v.easing,
        inDir: v.inDir,
        inDur: v.inDur,
        outDir: v.outDir,
        outDur: v.outDur,
        format: v.format,
        alpha: wantsAlpha,
        background: background,
        onStatus: function (text) { $('busySub').textContent = text; },
        onProgress: function (ratio, done, total) {
          setBusyProgress(ratio, '编码中 ' + done + ' / ' + total + ' 帧');
        },
        isCancelled: function () { return cancelFlag; }
      });
      MDT.downloadBlob(res.blob, safeBaseName() + '.' + res.ext);
      if (res.fallback) {
        toast('当前环境不支持 MP4 编码，已导出 WebM', 'err');
      } else if (res.ext === 'mov') {
        toast('已导出 MOV（ProRes 4444）：请用 QuickTime / VLC / 剪辑软件打开，Windows 自带播放器不支持 ProRes', 'ok');
      } else if (res.ext === 'webm' && wantsAlpha) {
        toast('已导出透明 WebM（VP9 Alpha），可在 Chrome / Edge 中直接预览透明效果', 'ok');
      } else {
        toast('视频已导出（' + res.ext.toUpperCase() + '）', 'ok');
      }
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      toast(message === '已取消' ? '已取消导出' : '视频导出失败：' + message, message === '已取消' ? '' : 'err');
    } finally {
      hideBusy();
      renderNow();
    }
  }

  async function exportFrames() {
    if (!currentDoc().text.trim()) { toast('内容为空，无法导出', 'err'); return; }
    const v = state.video;
    showBusy('正在渲染完整内容…');
    try {
      renderNow(true);
      const res = await MDT.exportFramesZip({
        element: renderer.getCaptureEl(),
        frame: $('frame'),
        waitForAssets: renderer.waitForAssets,
        scale: v.scale,
        viewportHeight: videoViewportHeight(),
        radius: state.params.radius,
        borderWidth: state.params.borderWidth,
        borderColor: state.params.borderColor,
        duration: v.duration,
        fps: v.fps,
        easing: v.easing,
        inDir: v.inDir,
        inDur: v.inDur,
        outDir: v.outDir,
        outDur: v.outDur,
        background: videoBackground(),
        onProgress: function (ratio, done, total) {
          setBusyProgress(ratio, '生成帧 ' + done + ' / ' + total);
        },
        isCancelled: function () { return cancelFlag; }
      });
      MDT.downloadBlob(res.blob, safeBaseName() + '-frames.zip');
      toast('已导出 ' + res.frames + ' 帧 PNG 序列', 'ok');
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      toast(message === '已取消' ? '已取消导出' : '序列帧导出失败：' + message, message === '已取消' ? '' : 'err');
    } finally {
      hideBusy();
      renderNow();
    }
  }

  function bindExportActions() {
    $('btnExportImage').addEventListener('click', exportImage);
    $('btnExportVideo').addEventListener('click', exportVideo);
    $('btnCancelBusy').addEventListener('click', function () {
      cancelFlag = true;
      $('busySub').textContent = '正在取消…';
    });
  }

  /* ------------------------------------------------------------------ */
  /* 其它界面交互                                                         */
  /* ------------------------------------------------------------------ */

  function bindChrome() {
    Array.prototype.forEach.call($('modeSeg').children, function (btn) {
      btn.addEventListener('click', function () { switchMode(btn.dataset.mode); });
    });

    Array.prototype.forEach.call($('sideTabs').children, function (btn) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call($('sideTabs').children, function (item) {
          item.classList.toggle('is-active', item === btn);
        });
        document.querySelectorAll('.side-pane').forEach(function (pane) {
          pane.classList.toggle('is-active', pane.dataset.pane === btn.dataset.tab);
        });
      });
    });

    $('btnResetParams').addEventListener('click', function () {
      applyTemplateById(state.templateId, true);
      toast('已恢复模板默认参数', 'ok');
    });

    $('zoomIn').addEventListener('click', function () { changeZoom(0.1); });
    $('zoomOut').addEventListener('click', function () { changeZoom(-0.1); });
    $('zoomReset').addEventListener('click', function () {
      state.zoom = 1;
      layoutPreview(lastDims, false);
      persistStateSoon();
    });

    $('scrollRange').addEventListener('input', function () {
      state.scrollProgress = Number(this.value);
      layoutPreview(lastDims, false);
    });

    $('themeBtn').addEventListener('click', function () {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('toolbox-theme', next); } catch (err) { /* 忽略 */ }
      const back = document.querySelector('a.back');
      if (back) back.setAttribute('href', '/?theme=' + next);
      renderNow();
    });
  }

  /* ------------------------------------------------------------------ */
  /* 三栏宽度拖动                                                         */
  /* ------------------------------------------------------------------ */

  function centerStage() {
    const stage = $('stage');
    if (!stage) return;
    stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
    stage.scrollTop = Math.max(0, (stage.scrollHeight - stage.clientHeight) / 2);
  }

  function initResizers() {
    const app = document.querySelector('.app');
    if (!app) return;
    const panes = app.querySelectorAll('.pane');
    if (panes.length < 3) return;
    const MIN = 240;
    const GUTTERS = 20;

    function applyLayout() {
      ['left', 'mid', 'right'].forEach(function (key) {
        if (state.layout[key]) app.style.setProperty('--col-' + key, state.layout[key] + 'px');
      });
    }

    function captureLayout() {
      if (state.layout.left && state.layout.mid && state.layout.right) return;
      const widths = [];
      Array.prototype.forEach.call(panes, function (pane) {
        widths.push(Math.round(pane.getBoundingClientRect().width));
      });
      state.layout = { left: widths[0], mid: widths[1], right: widths[2] };
      applyLayout();
    }

    applyLayout();

    Array.prototype.forEach.call(app.querySelectorAll('.resizer'), function (handle) {
      handle.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        captureLayout();

        const which = handle.dataset.resize;
        const startX = e.clientX;
        const startL = state.layout.left;
        const startM = state.layout.mid;
        const startR = state.layout.right;
        const sum = which === 'left' ? startL + startM : startM + startR;

        handle.classList.add('is-active');
        handle.setPointerCapture(e.pointerId);

        function onMove(ev) {
          const delta = ev.clientX - startX;
          const a = Math.max(MIN, Math.min(sum - MIN, (which === 'left' ? startL : startM) + delta));
          if (which === 'left') {
            state.layout.left = Math.round(a);
            state.layout.mid = Math.round(sum - a);
          } else {
            state.layout.mid = Math.round(a);
            state.layout.right = Math.round(sum - a);
          }
          applyLayout();
          centerStage();
        }

        function onUp() {
          handle.classList.remove('is-active');
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          persistStateSoon();
        }

        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });

      // 双击恢复默认比例
      handle.addEventListener('dblclick', function () {
        state.layout = { left: null, mid: null, right: null };
        ['left', 'mid', 'right'].forEach(function (key) {
          app.style.removeProperty('--col-' + key);
        });
        centerStage();
        persistStateSoon();
      });
    });

    function fitLayout() {
      if (!state.layout.left || !state.layout.mid || !state.layout.right) return;
      const avail = app.clientWidth - GUTTERS;
      let l = state.layout.left;
      let m = state.layout.mid;
      let r = state.layout.right;
      let over = l + m + r - avail;
      if (over <= 0) return;
      const cutM = Math.min(over, Math.max(0, m - MIN));
      m -= cutM;
      over -= cutM;
      if (over > 0) {
        const cutL = Math.min(over, Math.max(0, l - MIN));
        l -= cutL;
        over -= cutL;
      }
      if (over > 0) r = Math.max(MIN, r - over);
      state.layout = { left: l, mid: m, right: r };
      applyLayout();
      centerStage();
    }

    fitLayout();
    window.addEventListener('resize', fitLayout);
  }

  /* ------------------------------------------------------------------ */
  /* 启动                                                                 */
  /* ------------------------------------------------------------------ */

  function boot() {
    loadState();
    state.userTemplates = loadUserTemplates();
    systemFonts = loadStoredFonts();

    if (!MDT.templateById(allTemplates(), state.templateId)) {
      state.templateId = MDT.builtinTemplates[0].id;
    }

    renderer = MDT.createRenderer({
      frame: $('frame'),
      getSelector: function () { return state.params.selector; }
    });

    initEditor();
    rebuildTemplateSelect();
    syncParamInputs();
    bindParams();
    bindExportSettings();
    bindVideoSettings();
    bindTemplateDialog();
    bindFileActions();
    bindExportActions();
    bindChrome();
    bindFileUI();
    initResizers();

    updateFileUI();
    updateEditorStat();
    renderNow();
    persistStateSoon();
  }

  function bindFileUI() {
    const seg = $('modeSeg');
    Array.prototype.forEach.call(seg.children, function (btn) {
      btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
    });
    if (editor) editor.setOption('mode', state.mode === 'html' ? 'htmlmixed' : 'markdown');
    updateFileUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
