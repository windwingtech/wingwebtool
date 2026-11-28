/* 二维码工坊 - 纯前端二维码生成器 */
(function () {
  'use strict';

  const root = document.getElementById('rn-qr-tool');
  if (!root || root.dataset.initialized) return;
  root.dataset.initialized = '1';
  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => Array.prototype.slice.call(root.querySelectorAll(sel));

  const LIB = window.RunoobQRCode;
  const FINDER = 7;

  /* ------------------------------------------------------------------ *
   * 状态
   * ------------------------------------------------------------------ */
  const state = {
    type: 'text',
    payload: '',
    qr: null,
    logo: null,
    history: [],
  };

  const CONTENT_IDS = [
    'rnqr-text-content',
    'rnqr-wifi-ssid', 'rnqr-wifi-pass', 'rnqr-wifi-enc', 'rnqr-wifi-hidden',
    'rnqr-v-name', 'rnqr-v-title', 'rnqr-v-org', 'rnqr-v-tel', 'rnqr-v-email', 'rnqr-v-url', 'rnqr-v-addr', 'rnqr-v-note',
    'rnqr-e-to', 'rnqr-e-subject', 'rnqr-e-body',
    'rnqr-s-tel', 'rnqr-s-body',
    'rnqr-t-tel',
    'rnqr-g-lat', 'rnqr-g-lng',
    'rnqr-ev-title', 'rnqr-ev-start', 'rnqr-ev-end', 'rnqr-ev-loc', 'rnqr-ev-allday', 'rnqr-ev-desc',
  ];

  const TYPE_LABELS = {
    text: '文本', wifi: 'WiFi', vcard: '名片', email: '邮件',
    sms: '短信', tel: '电话', geo: '定位', event: '日程',
  };

  const SWATCHES = [
    ['#111827', '#ffffff'], ['#6366f1', '#ffffff'], ['#0ea5e9', '#ffffff'],
    ['#10b981', '#ffffff'], ['#f59e0b', '#ffffff'], ['#ef4444', '#ffffff'],
    ['#ec4899', '#ffffff'], ['#8b5cf6', '#ffffff'], ['#0f766e', '#f0fdfa'],
    ['#1e3a8a', '#eff6ff'], ['#7c2d12', '#fff7ed'], ['#ffffff', '#111827'],
  ];

  const canvas = $('#rnqr-qrCanvas');
  const ctx = canvas.getContext('2d');
  const qrCard = $('#rnqr-qrCard');
  const qrEmpty = $('#rnqr-qrEmpty');
  const toastEl = $('#rnqr-toast');
  const dlPngBtn = $('#rnqr-dlPng');
  const dlSvgBtn = $('#rnqr-dlSvg');
  const copyImgBtn = $('#rnqr-copyImg');

  /* ------------------------------------------------------------------ *
   * 配置读取
   * ------------------------------------------------------------------ */
  function readOptions() {
    return {
      margin: +$('#rnqr-opt-margin').value,
      dot: $('#rnqr-opt-dot').value,
      eye: $('#rnqr-opt-eye').value,
      fg: $('#rnqr-opt-fg').value,
      fg2: $('#rnqr-opt-fg2').value,
      bg: $('#rnqr-opt-bg').value,
      ec: state.logo ? 'H' : $('#rnqr-opt-ec').value,
      grad: $('#rnqr-opt-grad').checked,
      gradDir: $('#rnqr-opt-grad-dir').value,
      logoSize: +$('#rnqr-opt-logo-size').value,
      logo: state.logo,
    };
  }

  /* ------------------------------------------------------------------ *
   * 内容构建
   * ------------------------------------------------------------------ */
  function esc(v) {
    return String(v || '').replace(/([\\;,:"])/g, '\\$1');
  }

  function escText(v) { return String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([;,])/g, '\\$1'); }

  function localToIcs(value, allDay) {
    if (!value) return '';
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) return '';
    const date = `${m[1]}${m[2]}${m[3]}`;
    return allDay ? date : `${date}T${m[4]}${m[5]}00`;
  }

  function buildPayload() {
    switch (state.type) {
      case 'text':
        return $('#rnqr-text-content').value.trim();

      case 'wifi': {
        const ssid = $('#rnqr-wifi-ssid').value.trim();
        if (!ssid) return '';
        const enc = $('#rnqr-wifi-enc').value;
        let out = `WIFI:T:${enc};S:${esc(ssid)};`;
        if (enc !== 'nopass' && $('#rnqr-wifi-pass').value) out += `P:${esc($('#rnqr-wifi-pass').value)};`;
        if ($('#rnqr-wifi-hidden').checked) out += 'H:true;';
        return out + ';';
      }

      case 'vcard': {
        const name = $('#rnqr-v-name').value.trim();
        const org = $('#rnqr-v-org').value.trim();
        if (!name && !org) return '';
        const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${escText(name)};;;;`, `FN:${escText(name)}`];
        const add = (key, val) => { if (val) lines.push(`${key}:${escText(val)}`); };
        add('ORG', org);
        add('TITLE', $('#rnqr-v-title').value.trim());
        add('TEL;TYPE=CELL', $('#rnqr-v-tel').value.trim());
        add('EMAIL', $('#rnqr-v-email').value.trim());
        add('URL', $('#rnqr-v-url').value.trim());
        if ($('#rnqr-v-addr').value.trim()) lines.push('ADR;TYPE=WORK:;;' + escText($('#rnqr-v-addr').value.trim()) + ';;;;');
        add('NOTE', $('#rnqr-v-note').value.trim());
        lines.push('END:VCARD');
        return lines.join('\r\n');
      }

      case 'email': {
        const to = $('#rnqr-e-to').value.trim();
        const subject = $('#rnqr-e-subject').value.trim();
        const body = $('#rnqr-e-body').value.trim();
        if (!to && !subject && !body) return '';
        const params = [];
        if (subject) params.push('subject=' + encodeURIComponent(subject));
        if (body) params.push('body=' + encodeURIComponent(body));
        return 'mailto:' + to + (params.length ? '?' + params.join('&') : '');
      }

      case 'sms': {
        const tel = $('#rnqr-s-tel').value.trim();
        if (!tel) return '';
        return `SMSTO:${tel}:${$('#rnqr-s-body').value.trim()}`;
      }

      case 'tel': {
        const tel = $('#rnqr-t-tel').value.trim();
        return tel ? 'tel:' + tel : '';
      }

      case 'geo': {
        const lat = $('#rnqr-g-lat').value.trim();
        const lng = $('#rnqr-g-lng').value.trim();
        if (!lat || !lng) return '';
        if (!Number.isFinite(+lat) || !Number.isFinite(+lng) || Math.abs(+lat)>90 || Math.abs(+lng)>180) throw new Error('请输入有效经纬度：纬度 ±90，经度 ±180');
        return `geo:${lat},${lng}`;
      }

      case 'event': {
        const title = $('#rnqr-ev-title').value.trim();
        const start = $('#rnqr-ev-start').value;
        const end = $('#rnqr-ev-end').value;
        if (!title || !start) return '';
        if (end && end <= start) throw new Error('结束时间必须晚于开始时间');
        const allDay = $('#rnqr-ev-allday').checked;
        const lines = ['BEGIN:VEVENT'];
        if (title) lines.push('SUMMARY:' + escText(title));
        if (start) lines.push((allDay ? 'DTSTART;VALUE=DATE:' : 'DTSTART:') + localToIcs(start, allDay));
        if (end) lines.push((allDay ? 'DTEND;VALUE=DATE:' : 'DTEND:') + localToIcs(end, allDay));
        const loc = $('#rnqr-ev-loc').value.trim();
        if (loc) lines.push('LOCATION:' + escText(loc));
        const desc = $('#rnqr-ev-desc').value.trim();
        if (desc) lines.push('DESCRIPTION:' + escText(desc));
        lines.push('END:VEVENT');
        return lines.join('\r\n');
      }
    }
    return '';
  }

  /* ------------------------------------------------------------------ *
   * 几何辅助
   * ------------------------------------------------------------------ */
  function isFinder(row, col, n) {
    return (row < FINDER && col < FINDER) ||
      (row < FINDER && col >= n - FINDER) ||
      (row >= n - FINDER && col < FINDER);
  }

  function on(get, row, col, n) {
    if (row < 0 || col < 0 || row >= n || col >= n) return false;
    return !!get(row, col);
  }

  function onDot(get, row, col, n) {
    return on(get, row, col, n) && !isFinder(row, col, n);
  }

  function radiusFor(style, cell) {
    if (style === 'square') return 0;
    if (style === 'smooth') return cell / 2;
    return cell * 0.34;
  }

  function roundPath(x, y, w, h, radii) {
    const [tl, tr, br, bl] = radii;
    const f = (v) => v.toFixed(2);
    let d = `M${f(x + tl)},${f(y)}`;
    d += `L${f(x + w - tr)},${f(y)}`;
    if (tr) d += `A${f(tr)},${f(tr)} 0 0 1 ${f(x + w)},${f(y + tr)}`;
    else d += `L${f(x + w)},${f(y)}`;
    d += `L${f(x + w)},${f(y + h - br)}`;
    if (br) d += `A${f(br)},${f(br)} 0 0 1 ${f(x + w - br)},${f(y + h)}`;
    else d += `L${f(x + w)},${f(y + h)}`;
    d += `L${f(x + bl)},${f(y + h)}`;
    if (bl) d += `A${f(bl)},${f(bl)} 0 0 1 ${f(x)},${f(y + h - bl)}`;
    else d += `L${f(x)},${f(y + h)}`;
    d += `L${f(x)},${f(y + tl)}`;
    if (tl) d += `A${f(tl)},${f(tl)} 0 0 1 ${f(x + tl)},${f(y)}`;
    else d += `L${f(x)},${f(y)}`;
    return d + 'Z';
  }

  function eyeRadius(style, cell) {
    if (style === 'circle') return { outer: 3.5 * cell, gap: 2.5 * cell, core: 1.5 * cell };
    if (style === 'rounded') return { outer: 1.9 * cell, gap: 1.3 * cell, core: 0.9 * cell };
    return { outer: 0, gap: 0, core: 0 };
  }

  function eyeSpots(n, margin, cell) {
    const off = margin * cell;
    return [
      [off, off],
      [off + (n - FINDER) * cell, off],
      [off, off + (n - FINDER) * cell],
    ];
  }

  function fgPaint(c, size, o) {
    if (!o.grad) return o.fg;
    const g = c.createLinearGradient(0, 0,
      o.gradDir === 'vertical' ? 0 : size,
      o.gradDir === 'horizontal' ? 0 : size);
    g.addColorStop(0, o.fg);
    g.addColorStop(1, o.fg2);
    return g;
  }

  function fillShape(c, x, y, size, r, color) {
    c.fillStyle = color;
    if (r <= 0) {
      c.fillRect(x, y, size, size);
      return;
    }
    if (r >= size / 2) {
      c.beginPath();
      c.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      c.fill();
      return;
    }
    c.fill(new Path2D(roundPath(x, y, size, size, [r, r, r, r])));
  }

  /* ------------------------------------------------------------------ *
   * SVG 渲染
   * ------------------------------------------------------------------ */
  let gradSeq = 0;

  function buildSvg(qr, size, o) {
    const n = qr.modules.size;
    const get = (r, col) => qr.modules.get(r, col);
    const total = n + o.margin * 2;
    const cell = size / total;
    const off = o.margin * cell;
    const radius = radiusFor(o.dot, cell);

    let defs = '';
    let paint = o.fg;
    if (o.grad) {
      const id = 'qgrad' + (++gradSeq);
      const x2 = o.gradDir === 'vertical' ? 0 : 1;
      const y2 = o.gradDir === 'horizontal' ? 0 : 1;
      defs = `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">` +
        `<stop offset="0" stop-color="${o.fg}"/><stop offset="1" stop-color="${o.fg2}"/></linearGradient>`;
      paint = `url(#${id})`;
    }

    let body = '';
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (!on(get, row, col, n) || isFinder(row, col, n)) continue;
        const x = off + col * cell;
        const y = off + row * cell;
        if (o.dot === 'dots') {
          body += `<circle cx="${(x + cell / 2).toFixed(2)}" cy="${(y + cell / 2).toFixed(2)}" r="${(cell * 0.45).toFixed(2)}"/>`;
        } else if (o.dot === 'square') {
          body += `<rect x="${(x - 0.25).toFixed(2)}" y="${(y - 0.25).toFixed(2)}" width="${(cell + 0.5).toFixed(2)}" height="${(cell + 0.5).toFixed(2)}"/>`;
        } else {
          const radii = [
            !onDot(get, row - 1, col, n) && !onDot(get, row, col - 1, n) ? radius : 0,
            !onDot(get, row - 1, col, n) && !onDot(get, row, col + 1, n) ? radius : 0,
            !onDot(get, row + 1, col, n) && !onDot(get, row, col + 1, n) ? radius : 0,
            !onDot(get, row + 1, col, n) && !onDot(get, row, col - 1, n) ? radius : 0,
          ];
          body += `<path d="${roundPath(x, y, cell, cell, radii)}"/>`;
        }
      }
    }

    const geo = eyeRadius(o.eye, cell);
    const shape = (sx, sy, s, r, fill) => {
      if (r >= s / 2) return `<circle cx="${(sx + s / 2).toFixed(2)}" cy="${(sy + s / 2).toFixed(2)}" r="${(s / 2).toFixed(2)}" fill="${fill}"/>`;
      if (r > 0) return `<rect x="${sx.toFixed(2)}" y="${sy.toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" rx="${r.toFixed(2)}" fill="${fill}"/>`;
      return `<rect x="${sx.toFixed(2)}" y="${sy.toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" fill="${fill}"/>`;
    };

    let eyes = '';
    eyeSpots(n, o.margin, cell).forEach(([x, y]) => {
      eyes += shape(x, y, FINDER * cell, geo.outer, paint);
      eyes += shape(x + cell, y + cell, 5 * cell, geo.gap, o.bg);
      eyes += shape(x + 2 * cell, y + 2 * cell, 3 * cell, geo.core, paint);
    });

    let logo = '';
    if (o.logo && o.logo.src) {
      const box = size * (o.logoSize / 100);
      const cx = size / 2;
      const cy = size / 2;
      const plate = box * 1.2;
      const pr = plate * 0.22;
      const scale = Math.min(box / o.logo.width, box / o.logo.height);
      const w = o.logo.width * scale;
      const h = o.logo.height * scale;
      logo = `<rect x="${(cx - plate / 2).toFixed(2)}" y="${(cy - plate / 2).toFixed(2)}" width="${plate.toFixed(2)}" height="${plate.toFixed(2)}" rx="${pr.toFixed(2)}" fill="${o.bg}"/>` +
        `<image x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" href="${o.logo.src}"/>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      `<defs>${defs}</defs>` +
      `<rect width="${size}" height="${size}" fill="${o.bg}"/>` +
      `<g fill="${paint}">${body}</g>` +
      eyes + logo + '</svg>';
  }

  /* ------------------------------------------------------------------ *
   * 渲染流程
   * ------------------------------------------------------------------ */
  let renderTimer = null;
  let historyTimer = null;

  function scheduleRender() {
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(() => render(false), 90);
  }

  function scheduleHistory() {
    if (historyTimer) clearTimeout(historyTimer);
    historyTimer = setTimeout(() => render(true), 1400);
  }

  function render(addHistory) {
    let payload;
    try { payload = buildPayload(); } catch(e) { state.qr = null; qrEmpty.hidden = false; qrEmpty.textContent = e.message; ctx.clearRect(0, 0, canvas.width, canvas.height); setStats(null); setDisabled(true); return; }
    state.payload = payload;

    if (!payload) {
      state.qr = null;
      qrEmpty.hidden = false;
      qrEmpty.textContent = '请填写内容以生成二维码';
      canvas.width = 320;
      canvas.height = 320;
      canvas.style.width = '320px';
      canvas.style.height = '320px';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, 320, 320);
      setStats(null);
      setDisabled(true);
      qrCard.style.background = '#fff';
      return;
    }

    let qr;
    try {
      qr = LIB.create(payload, { errorCorrectionLevel: readOptions().ec });
    } catch (err) {
      state.qr = null;
      qrEmpty.hidden = false;
      qrEmpty.textContent = '内容过长，请缩短后重试';
      setStats(null);
      setDisabled(true);
      return;
    }

    state.qr = qr;
    qrEmpty.hidden = true;
    setDisabled(false);

    const o = readOptions();
    const display = Math.max(180, Math.min(+$('#rnqr-opt-size').value, 460));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(display * dpr);
    canvas.height = Math.round(display * dpr);
    canvas.style.width = display + 'px';
    canvas.style.height = display + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, display, display);
    drawQR(ctx, display, qr, o);

    qrCard.style.background = o.bg;
    setStats(qr, o);
    if (addHistory) pushHistory();
  }

  // 在已设置好缩放与尺寸的上下文上绘制（不重置画布尺寸）
  function drawQR(c, size, qr, o) {
    const n = qr.modules.size;
    const get = (r, col) => qr.modules.get(r, col);
    const total = n + o.margin * 2;
    const cell = size / total;
    const off = o.margin * cell;

    c.clearRect(0, 0, size, size);
    c.fillStyle = o.bg;
    c.fillRect(0, 0, size, size);

    const paint = fgPaint(c, size, o);
    const radius = radiusFor(o.dot, cell);

    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (!on(get, row, col, n) || isFinder(row, col, n)) continue;
        const x = off + col * cell;
        const y = off + row * cell;

        if (o.dot === 'dots') {
          c.fillStyle = paint;
          c.beginPath();
          c.arc(x + cell / 2, y + cell / 2, cell * 0.45, 0, Math.PI * 2);
          c.fill();
        } else if (o.dot === 'square') {
          c.fillStyle = paint;
          c.fillRect(x - 0.25, y - 0.25, cell + 0.5, cell + 0.5);
        } else {
          const radii = [
            !onDot(get, row - 1, col, n) && !onDot(get, row, col - 1, n) ? radius : 0,
            !onDot(get, row - 1, col, n) && !onDot(get, row, col + 1, n) ? radius : 0,
            !onDot(get, row + 1, col, n) && !onDot(get, row, col + 1, n) ? radius : 0,
            !onDot(get, row + 1, col, n) && !onDot(get, row, col - 1, n) ? radius : 0,
          ];
          c.fillStyle = paint;
          c.fill(new Path2D(roundPath(x, y, cell, cell, radii)));
        }
      }
    }

    const geo = eyeRadius(o.eye, cell);
    eyeSpots(n, o.margin, cell).forEach(([x, y]) => {
      fillShape(c, x, y, FINDER * cell, geo.outer, paint);
      fillShape(c, x + cell, y + cell, 5 * cell, geo.gap, o.bg);
      fillShape(c, x + 2 * cell, y + 2 * cell, 3 * cell, geo.core, paint);
    });

    if (o.logo && o.logo.width) {
      const box = size * (o.logoSize / 100);
      const cx = size / 2;
      const cy = size / 2;
      const plate = box * 1.2;
      const pr = plate * 0.22;
      c.fillStyle = o.bg;
      c.fill(new Path2D(roundPath(cx - plate / 2, cy - plate / 2, plate, plate, [pr, pr, pr, pr])));
      const scale = Math.min(box / o.logo.width, box / o.logo.height);
      const w = o.logo.width * scale;
      const h = o.logo.height * scale;
      c.drawImage(o.logo, cx - w / 2, cy - h / 2, w, h);
    }
  }

  function offscreen(size, qr, o) {
    const tmp = document.createElement('canvas');
    tmp.width = size;
    tmp.height = size;
    const c = tmp.getContext('2d');
    drawQR(c, size, qr, o);
    return tmp;
  }

  function setStats(qr, o) {
    if (!qr) {
      ['#rnqr-statVersion', '#rnqr-statModules', '#rnqr-statEc', '#rnqr-statChars'].forEach((s) => { $(s).textContent = '—'; });
      return;
    }
    $('#rnqr-statVersion').textContent = 'V' + qr.version;
    $('#rnqr-statModules').textContent = qr.modules.size + '×' + qr.modules.size;
    $('#rnqr-statEc').textContent = o ? o.ec : $('#rnqr-opt-ec').value;
    $('#rnqr-statChars').textContent = String(state.payload.length);
  }

  function setDisabled(disabled) {
    [dlPngBtn, dlSvgBtn, copyImgBtn].forEach((b) => { b.disabled = disabled; });
  }

  /* ------------------------------------------------------------------ *
   * 导出
   * ------------------------------------------------------------------ */
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function stamp() {
    const d = new Date();
    const p = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }

  function exportPng() {
    render(false);
    if (!state.qr) return;
    const target = +$('#rnqr-pngSize').value;
    const tmp = offscreen(target, state.qr, readOptions());
    tmp.toBlob((blob) => {
      if (!blob) { toast('导出失败，请重试', true); return; }
      pushHistory();
      download(blob, `qrcode-${stamp()}.png`);
      toast(`已导出 ${target}px PNG`);
    }, 'image/png');
  }

  function exportSvg() {
    render(false);
    if (!state.qr) return;
    pushHistory();
    const svg = buildSvg(state.qr, 1024, readOptions());
    download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `qrcode-${stamp()}.svg`);
    toast('已导出 SVG 矢量图');
  }

  function copyImage() {
    render(false);
    if (!state.qr) return;
    if (!navigator.clipboard || !window.ClipboardItem) {
      toast('当前浏览器不支持复制图片，请使用下载', true);
      return;
    }
    const target = 1024;
    const tmp = offscreen(target, state.qr, readOptions());
    tmp.toBlob((blob) => {
      if (!blob) { toast('复制失败，请下载图片', true); return; }
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        .then(() => toast('二维码已复制到剪贴板'))
        .catch(() => toast('复制失败，请使用下载', true));
    }, 'image/png');
  }

  /* ------------------------------------------------------------------ *
   * 历史记录
   * ------------------------------------------------------------------ */
  const HISTORY_KEY = 'qr-workshop-history';

  function loadHistory() { state.history = []; renderHistory(); }

  function saveHistory() {}

  function snapshotFields() {
    const out = {};
    CONTENT_IDS.forEach((id) => {
      const el = root.querySelector('#' + id);
      if (!el) return;
      out[id] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return out;
  }

  function pushHistory() {
    const o = readOptions();
    const entry = {
      type: state.type,
      payload: state.payload,
      fields: snapshotFields(),
      styles: {
        dot: o.dot, eye: o.eye, fg: o.fg, bg: o.bg, fg2: o.fg2,
        grad: o.grad, gradDir: o.gradDir, margin: o.margin,
      },
    };
    state.history = state.history.filter((h) => !(h.type === entry.type && h.payload === entry.payload));
    state.history.unshift(entry);
    state.history = state.history.slice(0, 10);
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    const wrap = $('#rnqr-historyWrap');
    const list = $('#rnqr-historyList');
    wrap.hidden = false;
    list.textContent = '';
    $('#rnqr-historyEmpty').hidden = state.history.length > 0;
    $('#rnqr-historyCount').textContent = state.history.length;
    $('#rnqr-clearHistory').disabled = !state.history.length;
    if (!state.history.length) return;

    state.history.forEach((entry) => {
      const li = document.createElement('li');
      li.title = '点击恢复此记录'; li.tabIndex = 0; li.setAttribute('role', 'button'); li.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); restoreHistory(entry); } });

      const mini = document.createElement('canvas');
      mini.width = 60;
      mini.height = 60;
      drawThumb(mini, entry);

      const meta = document.createElement('div');
      meta.className = 'rnqr-h-meta';
      const t = document.createElement('div');
      t.className = 'rnqr-h-type';
      t.textContent = TYPE_LABELS[entry.type] || entry.type;
      const s = document.createElement('div');
      s.className = 'rnqr-h-text';
      s.textContent = entry.payload.replace(/\s+/g, ' ').slice(0, 64);
      meta.appendChild(t);
      meta.appendChild(s);

      li.appendChild(mini);
      li.appendChild(meta);
      li.addEventListener('click', () => restoreHistory(entry));
      list.appendChild(li);
    });
  }

  function drawThumb(mini, entry) {
    let qr;
    try {
      qr = LIB.create(entry.payload, { errorCorrectionLevel: 'M' });
    } catch (e) {
      return;
    }
    const c = mini.getContext('2d');
    const n = qr.modules.size;
    const margin = 2;
    const cell = 60 / (n + margin * 2);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 60, 60);
    const fg = entry.styles && entry.styles.fg ? entry.styles.fg : '#111827';
    c.fillStyle = fg === '#ffffff' ? '#111827' : fg;
    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        if (qr.modules.get(r, col)) c.fillRect((margin + col) * cell, (margin + r) * cell, cell + 0.4, cell + 0.4);
      }
    }
  }

  function restoreHistory(entry) {
    state.logo = null; $('#rnqr-opt-logo').value = '';
    state.type = entry.type;
    $$('.rnqr-tab').forEach((t) => t.classList.toggle('rnqr-active', t.dataset.type === entry.type));
    $$('.rnqr-form').forEach((f) => f.classList.toggle('rnqr-active', f.dataset.form === entry.type));

    Object.keys(entry.fields || {}).forEach((id) => {
      const el = root.querySelector('#' + id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!entry.fields[id];
      else el.value = entry.fields[id];
    });

    const s = entry.styles || {};
    $('#rnqr-opt-dot').value = s.dot || 'rounded';
    $('#rnqr-opt-eye').value = s.eye || 'rounded';
    $('#rnqr-opt-grad').checked = !!s.grad;
    $('#rnqr-opt-grad-dir').value = s.gradDir || 'diagonal';
    $('.rnqr-grad-only').classList.toggle('rnqr-show', !!s.grad);
    syncColor('rnqr-opt-fg', 'rnqr-opt-fg-hex', s.fg);
    syncColor('rnqr-opt-bg', 'rnqr-opt-bg-hex', s.bg);
    syncColor('rnqr-opt-fg2', 'rnqr-opt-fg2-hex', s.fg2);
    const m = $('#rnqr-opt-margin');
    m.value = s.margin == null ? 4 : s.margin;
    $('#rnqr-marginVal').textContent = m.value;
    updateRangeFill(m);
    updateTextCounter();
    render(false);
    toast('已恢复历史记录');
  }

  function clearHistory() {
    clearTimeout(historyTimer);
    state.history = [];
    saveHistory();
    renderHistory();
    toast('已清空历史记录');
  }

  /* ------------------------------------------------------------------ *
   * UI 辅助
   * ------------------------------------------------------------------ */
  function toast(msg, isError) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('rnqr-err', !!isError);
    toastEl.classList.add('rnqr-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove('rnqr-show'), 2400);
  }

  function updateRangeFill(input) {
    const min = +input.min || 0;
    const max = +input.max || 100;
    input.style.setProperty('--p', (((+input.value - min) / (max - min)) * 100) + '%');
  }

  function syncColor(colorId, hexId, value) {
    if (!value || !/^#[0-9a-fA-F]{6}$/.test(value)) return;
    root.querySelector('#' + colorId).value = value;
    root.querySelector('#' + hexId).value = value.toLowerCase();
  }

  function bindColor(colorId, hexId) {
    const color = root.querySelector('#' + colorId);
    const hex = root.querySelector('#' + hexId);
    color.addEventListener('input', () => {
      hex.value = color.value;
      scheduleRender();
    });
    hex.addEventListener('input', () => {
      const v = hex.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        color.value = v;
        scheduleRender();
      }
    });
    hex.addEventListener('blur', () => {
      if (!/^#[0-9a-fA-F]{6}$/.test(hex.value.trim())) hex.value = color.value;
    });
  }

  function updateTextCounter() {
    $('#rnqr-text-counter').textContent = $('#rnqr-text-content').value.length + ' 字符';
  }

  /* ------------------------------------------------------------------ *
   * 事件
   * ------------------------------------------------------------------ */
  function bindEvents() {
    $('#rnqr-typeTabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.rnqr-tab');
      if (!tab) return;
      state.type = tab.dataset.type;
      $$('.rnqr-tab').forEach((t) => t.classList.toggle('rnqr-active', t === tab));
      $$('.rnqr-form').forEach((f) => f.classList.toggle('rnqr-active', f.dataset.form === state.type));
      render(false);
    });

    CONTENT_IDS.forEach((id) => {
      const el = root.querySelector('#' + id);
      if (!el) return;
      const evt = (el.tagName === 'SELECT' || el.type === 'checkbox') ? 'change' : 'input';
      el.addEventListener(evt, () => {
        if (id === 'rnqr-text-content') updateTextCounter();
        scheduleRender();

      });
    });

    const slider = (id, labelId) => {
      const el = root.querySelector('#' + id);
      el.addEventListener('input', () => {
        root.querySelector('#' + labelId).textContent = el.value;
        updateRangeFill(el);
        scheduleRender();
      });
    };
    slider('rnqr-opt-size', 'rnqr-sizeVal');
    slider('rnqr-opt-margin', 'rnqr-marginVal');
    slider('rnqr-opt-logo-size', 'rnqr-logoVal');

    ['#rnqr-opt-ec', '#rnqr-opt-dot', '#rnqr-opt-eye', '#rnqr-opt-grad-dir'].forEach((sel) => {
      $(sel).addEventListener('change', () => { scheduleRender(); });
    });

    $('#rnqr-opt-grad').addEventListener('change', (e) => {
      $('.rnqr-grad-only').classList.toggle('rnqr-show', e.target.checked);
      scheduleRender();

    });

    bindColor('rnqr-opt-fg', 'rnqr-opt-fg-hex');
    bindColor('rnqr-opt-bg', 'rnqr-opt-bg-hex');
    bindColor('rnqr-opt-fg2', 'rnqr-opt-fg2-hex');

    const sw = $('#rnqr-swatches');
    SWATCHES.forEach(([fg, bg]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rnqr-swatch';
      b.title = `${fg} / ${bg}`;
      b.style.background = `linear-gradient(135deg, ${fg} 0 55%, ${bg} 55% 100%)`;
      b.addEventListener('click', () => {
        if (bg === '#111827') {
          syncColor('rnqr-opt-fg', 'rnqr-opt-fg-hex', '#ffffff');
          syncColor('rnqr-opt-bg', 'rnqr-opt-bg-hex', bg);
        } else {
          syncColor('rnqr-opt-fg', 'rnqr-opt-fg-hex', fg);
          syncColor('rnqr-opt-bg', 'rnqr-opt-bg-hex', bg);
        }
        scheduleRender();

      });
      sw.appendChild(b);
    });

    $('#rnqr-opt-logo').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) {
        state.logo = null;
        scheduleRender();
        return;
      }
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
        toast('请选择 5MB 以内的 PNG、JPEG 或 WebP 图片', true);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          state.logo = img;
          if ($('#rnqr-opt-ec').value !== 'H') {
            $('#rnqr-opt-ec').value = 'H';
            toast('已切换到 H 级容错，请在导出后扫码确认识别效果');
          }
          scheduleRender();
  
        };
        img.onerror = () => toast('图片加载失败', true);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    $('#rnqr-geoBtn').addEventListener('click', () => {
      if (!navigator.geolocation) {
        toast('当前浏览器不支持定位', true);
        return;
      }
      toast('正在获取位置…');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          $('#rnqr-g-lat').value = pos.coords.latitude.toFixed(6);
          $('#rnqr-g-lng').value = pos.coords.longitude.toFixed(6);
          render(false);
          toast('已填入当前位置');
        },
        () => toast('获取定位失败，请手动填写', true),
        { timeout: 8000 }
      );
    });

    dlPngBtn.addEventListener('click', exportPng);
    dlSvgBtn.addEventListener('click', exportSvg);
    copyImgBtn.addEventListener('click', copyImage);
    $('#rnqr-clearHistory').addEventListener('click', clearHistory);



    root.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!dlPngBtn.disabled) exportPng();
      }
    });

    window.addEventListener('resize', () => {
      clearTimeout(render._rz);
      render._rz = setTimeout(() => render(false), 160);
    });
  }

  /* ------------------------------------------------------------------ *
   * 初始化
   * ------------------------------------------------------------------ */

  function initDefaults() {
    $$('input[type="range"]').forEach(updateRangeFill);
    const pad = (v) => String(v).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const now = new Date();
    $('#rnqr-ev-start').value = fmt(new Date(now.getTime() + 3600000));
    $('#rnqr-ev-end').value = fmt(new Date(now.getTime() + 7200000));
    updateTextCounter();
  }

  function init() {

    initDefaults();
    if (!LIB || !LIB.create) { qrEmpty.textContent = '二维码组件加载失败，请刷新页面'; setDisabled(true); return; }
    bindEvents();
    root.addEventListener('input', scheduleHistory);
    root.addEventListener('change', scheduleHistory);
    $('#rnqr-removeLogo').addEventListener('click', () => { state.logo = null; $('#rnqr-opt-logo').value = ''; render(false); });
    loadHistory();
    render(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
