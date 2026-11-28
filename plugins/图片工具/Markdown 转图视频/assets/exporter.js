(function (global) {
  'use strict';

  const MDT = global.MDT = global.MDT || {};

  const EASINGS = {
    linear: function (t) { return t; },
    easeInOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    easeOut: function (t) { return 1 - Math.pow(1 - t, 3); }
  };

  function even(value) {
    const n = Math.round(value);
    return n % 2 === 0 ? n : n + 1;
  }

  function tick(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms || 0); });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, mime, quality); });
  }

  /* 截图：heightMode 为 'full' 时临时解除固定高度，取完整内容 */
  async function captureCanvas(options) {
    const el = options.element;
    const full = !!options.fullHeight;
    const prevHeight = el.style.height;
    const prevOverflow = el.style.overflow;
    const prevFrameHeight = options.frame ? options.frame.style.height : '';
    let fullHeight = 0;

    try {
      if (full) {
        el.style.height = 'auto';
        el.style.overflow = 'visible';
      }
      await options.waitForAssets();

      const rect = el.getBoundingClientRect();
      const layoutHeight = Math.ceil(rect.height);
      // 完整内容模式才把 scrollHeight 计入输出高度；
      // 固定高度导出时严格按元素自身高度裁剪，超出内容直接裁掉，不留空白。
      fullHeight = full ? Math.max(layoutHeight, el.scrollHeight) : layoutHeight;
      if (full && options.frame) {
        options.frame.style.height = fullHeight + 'px';
        await tick(30);
      }

      // 渲染窗口要足够高，避免元素在克隆文档里被视口截断
      const docEl = el.ownerDocument ? el.ownerDocument.documentElement : null;
      const renderHeight = Math.max(fullHeight, el.scrollHeight, docEl ? docEl.scrollHeight : 0);

      const canvas = await html2canvas(el, {
        scale: options.scale || 1,
        backgroundColor: options.background || null,
        useCORS: true,
        allowTaint: true,
        logging: false,
        width: Math.ceil(rect.width),
        height: fullHeight,
        windowWidth: Math.ceil(rect.width),
        windowHeight: renderHeight
      });

      return {
        canvas: canvas,
        cssWidth: rect.width,
        cssHeight: fullHeight
      };
    } finally {
      if (full) {
        el.style.height = prevHeight;
        el.style.overflow = prevOverflow;
        if (options.frame) options.frame.style.height = prevFrameHeight;
      }
    }
  }

  async function exportImage(options) {
    // 不传 backgroundColor：整画布填色会盖住圆角，背景交给元素自身的 CSS 绘制，
    // 圆角外的区域保持透明，导出效果与预览一致。
    const result = await captureCanvas({
      element: options.element,
      frame: options.frame,
      waitForAssets: options.waitForAssets,
      scale: options.scale,
      background: null,
      fullHeight: false
    });

    const canvas = result.canvas;
    const mime = options.format === 'webp' ? 'image/webp' : 'image/png';
    const blob = await canvasToBlob(canvas, mime, options.quality);

    if (!blob) throw new Error('图片过大或浏览器拒绝编码，请降低导出倍率');
    if (options.format === 'webp' && blob.type !== 'image/webp') {
      throw new Error('当前浏览器不支持 WebP 导出，请改用 PNG');
    }

    return { blob: blob, width: canvas.width, height: canvas.height };
  }

  // 出入场特效：方向向量（-1 表示从负方向进入 / 向负方向退出）
  // center 走缩放而非平移，向量占位为 [0,0]，仅用于让 buildTimeline 识别为“有特效”
  const DIRECTIONS = {
    top: [0, -1],
    bottom: [0, 1],
    left: [-1, 0],
    right: [1, 0],
    topLeft: [-1, -1],
    topRight: [1, -1],
    bottomRight: [1, 1],
    bottomLeft: [-1, 1],
    center: [0, 0]
  };
  const SCALE_DIRS = { center: true };

  function clamp01(value) {
    return Math.max(0, Math.min(1, value));
  }

  /* 时间轴：入场动画 → 滚动 → 出场动画（特效秒数即动画时长） */
  function buildTimeline(options) {
    const dirIn = DIRECTIONS[options.inDir] ? options.inDir : '';
    const dirOut = DIRECTIONS[options.outDir] ? options.outDir : '';
    const aIn = dirIn ? Math.max(0, Math.min(30, Number(options.inDur) || 0)) : 0;
    const aOut = dirOut ? Math.max(0, Math.min(30, Number(options.outDur) || 0)) : 0;
    // 单页内容没有可滚动距离，滚动阶段时长为 0
    const scroll = options.maxOffset > 0 ? Math.max(0.1, Number(options.scrollDuration) || 5) : 0;
    let total = aIn + scroll + aOut;
    // 单页且没有任何特效时，保留原时长用于展示静态画面
    if (total < 0.2) total = Math.max(0.2, Number(options.scrollDuration) || 5);
    return { aIn: aIn, aOut: aOut, scroll: scroll, total: total, dirIn: dirIn, dirOut: dirOut };
  }

  function createDrawer(fullCanvas, frameCanvas, frameHeight, background, easing, timeline, viewport) {
    const ctx = frameCanvas.getContext('2d');
    const fullWidth = fullCanvas.width;
    const fullHeight = fullCanvas.height;
    const maxOffset = Math.max(0, fullHeight - frameHeight);
    const ease = EASINGS[easing] || EASINGS.linear;
    const fxEase = EASINGS.easeInOut;
    const tl = timeline || buildTimeline({ maxOffset: maxOffset, scrollDuration: 5 });
    const spanX = frameCanvas.width;
    const spanY = frameCanvas.height;
    // 圆角与边框按可视窗口绘制（与预览一致）：中段滚动时四边始终完整
    const vp = viewport || {};
    const scale = Number(vp.scale) > 0 ? Number(vp.scale) : 1;
    const radiusPx = Math.max(0, (Number(vp.radius) || 0) * scale);
    const borderPx = Math.max(0, (Number(vp.borderWidth) || 0) * scale);
    const borderColor = vp.borderColor || 'transparent';

    function framePath(x, y, w, h, r) {
      const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
      ctx.beginPath();
      if (radius <= 0) {
        ctx.rect(x, y, w, h);
      } else if (ctx.roundRect) {
        ctx.roundRect(x, y, w, h, radius);
      } else {
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.arcTo(x + w, y, x + w, y + radius, radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
        ctx.lineTo(x + radius, y + h);
        ctx.arcTo(x, y + h, x, y + h - radius, radius);
        ctx.lineTo(x, y + radius);
        ctx.arcTo(x, y, x + radius, y, radius);
        ctx.closePath();
      }
    }

    // 方向 → 当前帧的平移量与缩放（center 为纯缩放，以内容中心为锚点）
    function dirTransform(dir, k, isEntry) {
      if (SCALE_DIRS[dir]) {
        // 入场从 0 放大到 1，出场从 1 缩小到 0
        const sc = isEntry ? k : (1 - k);
        return { dx: 0, dy: 0, scale: sc };
      }
      const vec = DIRECTIONS[dir] || [0, 0];
      const f = isEntry ? (1 - k) : k; // 入场从满偏移回到 0，出场从 0 走到满偏移
      return { dx: vec[0] * spanX * f, dy: vec[1] * spanY * f, scale: 1 };
    }

    // 按时间进度解算当前内容偏移与位移
    function resolve(progress) {
      let spent = clamp01(progress) * tl.total;

      if (tl.aIn > 0 && spent < tl.aIn) {
        const k = fxEase(spent / tl.aIn);
        const t = dirTransform(tl.dirIn, k, true);
        return { phase: 'in', offset: 0, dx: t.dx, dy: t.dy, scale: t.scale };
      }
      spent -= tl.aIn;

      if (tl.scroll > 0 && spent < tl.scroll) {
        return { phase: 'scroll', offset: maxOffset * ease(spent / tl.scroll), dx: 0, dy: 0, scale: 1 };
      }
      spent -= tl.scroll;

      const k = tl.aOut > 0 ? fxEase(clamp01(spent / tl.aOut)) : 1;
      const t = dirTransform(tl.dirOut, k, false);
      return { phase: 'out', offset: maxOffset, dx: t.dx, dy: t.dy, scale: t.scale };
    }

    return function draw(progress) {
      const state = resolve(progress);
      ctx.clearRect(0, 0, frameCanvas.width, frameCanvas.height);

      // 入场只取第一页、出场只取最后一页参与位移，避免其它页提前露出
      const srcY = state.phase === 'in' ? 0 : Math.round(state.offset);
      const sourceHeight = Math.min(frameHeight, fullHeight - srcY);
      // 内容块基准矩形（无缩放时）：随 dx/dy 平移
      const baseW = frameCanvas.width;
      const baseH = Math.round(sourceHeight * frameCanvas.height / frameHeight);
      const fxScale = state.scale != null ? state.scale : 1;
      // center 方向以内容中心为锚点缩放；平移方向 fxScale 恒为 1，偏移为 0
      const destW = baseW * fxScale;
      const destH = baseH * fxScale;
      const destX = state.dx + (baseW - destW) / 2;
      const destY = state.dy + (baseH - destH) / 2;

      ctx.save();
      if (radiusPx > 0) {
        framePath(0, 0, spanX, spanY, radiusPx);
        ctx.clip();
      }
      // 只绘制内容切片（切片自身已带卡片背景与圆角），露出区域保持透明
      if (sourceHeight > 0 && destW > 0 && destH > 0) {
        ctx.drawImage(
          fullCanvas,
          0, srcY, fullWidth, sourceHeight,
          destX, destY, destW, destH
        );
      }
      // 边框跟随内容块一起平移/缩放（入场/出场时与文字、卡片块同步移动，未覆盖区域无内容、全透明）
      if (borderPx > 0 && fxScale > 0) {
        const bPx = borderPx * fxScale;
        framePath(
          destX + bPx / 2, destY + bPx / 2,
          destW - bPx, destH - bPx,
          Math.max(0, radiusPx - bPx / 2)
        );
        ctx.lineWidth = bPx;
        ctx.strokeStyle = borderColor;
        ctx.stroke();
      }
      ctx.restore();
    };
  }

  async function pickAvcConfig(width, height, fps, bitrate) {
    if (typeof VideoEncoder === 'undefined') return null;
    const candidates = ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
    for (let i = 0; i < candidates.length; i += 1) {
      const config = {
        codec: candidates[i],
        width: width,
        height: height,
        bitrate: bitrate,
        framerate: fps
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support && support.supported) return config;
      } catch (err) { /* 继续尝试下一个档位 */ }
    }
    return null;
  }

  async function encodeMp4(draw, frameCanvas, frameWidth, frameHeight, fps, duration, onProgress, isCancelled) {
    if (!global.Mp4Muxer) throw new Error('MP4 编码组件未加载');
    const bitrate = Math.min(20000000, Math.max(2000000, Math.round(frameWidth * frameHeight * fps * 0.12)));
    const config = await pickAvcConfig(frameWidth, frameHeight, fps, bitrate);
    if (!config) throw new Error('当前浏览器不支持 H.264 编码，请改用 WebM');

    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: frameWidth, height: frameHeight },
      fastStart: 'in-memory'
    });

    let encodeError = null;
    const encoder = new VideoEncoder({
      output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
      error: function (err) { encodeError = err; }
    });

    try {
      encoder.configure(config);
      const total = Math.max(1, Math.round(duration * fps));
      const gop = Math.max(1, Math.round(fps * 2));

      for (let i = 0; i < total; i += 1) {
        if (isCancelled && isCancelled()) throw new Error('已取消');
        draw(total === 1 ? 0 : i / (total - 1));

        const frame = new VideoFrame(frameCanvas, {
          timestamp: Math.round(i * 1000000 / fps),
          duration: Math.round(1000000 / fps)
        });
        encoder.encode(frame, { keyFrame: i % gop === 0 });
        frame.close();

        if (encoder.encodeQueueSize > 8) {
          await tick(8);
        }
        if (i % 3 === 0) {
          if (onProgress) onProgress((i + 1) / total, i + 1, total);
          await tick(0);
          if (encodeError) throw encodeError;
        }
      }

      await encoder.flush();
      if (encodeError) throw encodeError;
      muxer.finalize();
      return new Blob([muxer.target.buffer], { type: 'video/mp4' });
    } finally {
      try { encoder.close(); } catch (err) { /* 已关闭 */ }
    }
  }

  async function encodeWebm(draw, frameCanvas, fps, duration, onProgress, isCancelled) {
    if (typeof MediaRecorder === 'undefined' || !frameCanvas.captureStream) {
      throw new Error('当前浏览器不支持视频录制');
    }
    const mimes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    let mime = '';
    for (let i = 0; i < mimes.length; i += 1) {
      if (MediaRecorder.isTypeSupported(mimes[i])) { mime = mimes[i]; break; }
    }
    if (!mime) throw new Error('当前浏览器不支持 WebM 录制');

    const stream = frameCanvas.captureStream(fps);
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks = [];
    recorder.ondataavailable = function (event) {
      if (event.data && event.data.size) chunks.push(event.data);
    };

    const stopped = new Promise(function (resolve) {
      recorder.onstop = function () { resolve(); };
    });

    recorder.start(120);
    const startedAt = performance.now();
    const totalMs = duration * 1000;

    await new Promise(function (resolve) {
      function step() {
        if (isCancelled && isCancelled()) { resolve(); return; }
        const elapsed = performance.now() - startedAt;
        const t = Math.min(1, elapsed / totalMs);
        draw(t);
        if (onProgress) onProgress(t, Math.round(t * duration * fps), Math.round(duration * fps));
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          setTimeout(resolve, 160);
        }
      }
      draw(0);
      requestAnimationFrame(step);
    });

    recorder.stop();
    await stopped;
    if (isCancelled && isCancelled()) throw new Error('已取消');
    return new Blob(chunks, { type: 'video/webm' });
  }

  // MediaRecorder 录制会丢弃画布 Alpha，透明 WebM 改用 mediabunny + WebCodecs（VP9 alpha=keep）
  const MEDIABUNNY_BUNDLE = 'assets/vendor/mediabunny/mediabunny.min.mjs';
  let mediabunnyModule = null;

  function loadMediabunny() {
    if (mediabunnyModule) return Promise.resolve(mediabunnyModule);
    const url = new URL(MEDIABUNNY_BUNDLE, document.baseURI).href;
    return import(url).then(function (mod) {
      mediabunnyModule = mod;
      return mod;
    }).catch(function () {
      throw new Error('透明 WebM 编码组件加载失败，请检查插件文件是否完整');
    });
  }

  async function encodeWebmAlpha(draw, frameCanvas, options) {
    const Mb = await loadMediabunny();
    const fps = options.fps || 30;
    const duration = options.duration || 5;
    const total = Math.max(1, Math.round(duration * fps));
    const bitrate = Math.min(20000000, Math.max(1500000,
      Math.round(frameCanvas.width * frameCanvas.height * fps * 0.12)));

    const output = new Mb.Output({
      format: new Mb.WebMOutputFormat(),
      target: new Mb.BufferTarget()
    });
    const source = new Mb.CanvasSource(frameCanvas, {
      codec: 'vp9',
      bitrate: bitrate,
      alpha: 'keep'
    });
    output.addVideoTrack(source, { frameRate: fps });

    try {
      await output.start();
      const gop = Math.max(1, Math.round(fps * 2));
      for (let i = 0; i < total; i += 1) {
        if (options.isCancelled && options.isCancelled()) throw new Error('已取消');
        draw(total === 1 ? 0 : i / (total - 1));
        await source.add(i / fps, 1 / fps, { keyFrame: i % gop === 0 });
        if (options.onProgress) options.onProgress((i + 1) / total, i + 1, total);
      }
      await source.close();
      await output.finalize();
      const buffer = output.target.buffer;
      if (!buffer) throw new Error('透明 WebM 编码失败');
      return new Blob([buffer], { type: 'video/webm' });
    } catch (err) {
      try { if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel(); } catch (e) { /* 已结束 */ }
      throw err;
    }
  }

  // ffmpeg 主脚本与 worker 走本地 vendor（体积很小），core 首次使用时从 CDN 加载
  const FFMPEG_JS = 'assets/vendor/ffmpeg/ffmpeg.js';
  const FFMPEG_CORE_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';
  let ffmpegInstance = null;
  let ffmpegLoading = null;

  function loadScriptOnce(src) {
    const url = new URL(src, document.baseURI).href;
    return new Promise(function (resolve, reject) {
      const found = Array.prototype.find.call(document.scripts, function (item) {
        return item.src === url;
      });
      if (found) { resolve(); return; }
      const script = document.createElement('script');
      script.src = url;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('编码器脚本加载失败')); };
      document.head.appendChild(script);
    });
  }

  // 单线程 core 不需要 SharedArrayBuffer，用 blob URL 规避跨域限制
  function fetchBlobURL(url, mime) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('编码器下载失败（HTTP ' + res.status + '）');
      return res.blob();
    }).then(function (blob) {
      return URL.createObjectURL(new Blob([blob], { type: mime }));
    });
  }

  function ensureFFmpeg(onStatus) {
    if (ffmpegInstance) return Promise.resolve(ffmpegInstance);
    if (ffmpegLoading) return ffmpegLoading;
    if (onStatus) onStatus('正在加载 ffmpeg 编码器（约 30MB）…');
    ffmpegLoading = loadScriptOnce(FFMPEG_JS).then(function () {
      const api = global.FFmpegWASM;
      if (!api || !api.FFmpeg) throw new Error('ffmpeg 编码器加载失败');
      const ff = new api.FFmpeg();
      return Promise.all([
        fetchBlobURL(FFMPEG_CORE_BASE + '/ffmpeg-core.js', 'text/javascript'),
        fetchBlobURL(FFMPEG_CORE_BASE + '/ffmpeg-core.wasm', 'application/wasm')
      ]).then(function (urls) {
        return ff.load({ coreURL: urls[0], wasmURL: urls[1] });
      }).then(function () {
        ffmpegInstance = ff;
        ffmpegLoading = null;
        return ff;
      });
    }).catch(function (err) {
      ffmpegLoading = null;
      throw err;
    });
    return ffmpegLoading;
  }

  // 用 ffmpeg.wasm 编码 MOV ProRes 4444（支持 Alpha）
  async function encodeWithFFmpeg(draw, frameCanvas, options) {
    const total = Math.max(1, Math.round(options.duration * options.fps));
    const ff = await ensureFFmpeg(options.onStatus);
    const prefix = 'mdt' + Date.now().toString(36);
    const outName = prefix + '_out.mov';
    const written = [];

    try {
      for (let i = 0; i < total; i += 1) {
        if (options.isCancelled && options.isCancelled()) throw new Error('已取消');
        draw(total === 1 ? 0 : i / (total - 1));
        const blob = await canvasToBlob(frameCanvas, 'image/png');
        if (!blob) throw new Error('第 ' + (i + 1) + ' 帧生成失败');
        const name = prefix + '_' + String(i).padStart(5, '0') + '.png';
        await ff.writeFile(name, new Uint8Array(await blob.arrayBuffer()));
        written.push(name);
        if (options.onProgress) options.onProgress(0.72 * (i + 1) / total, i + 1, total);
        if (i % 2 === 0) await tick(0);
      }

      if (options.onStatus) options.onStatus('正在编码 ProRes 4444…');
      const onFfProgress = function (event) {
        if (!options.onProgress) return;
        const ratio = 0.72 + Math.min(1, Math.max(0, event.progress || 0)) * 0.28;
        options.onProgress(ratio, total, total);
      };
      ff.on('progress', onFfProgress);

      const args = ['-y', '-framerate', String(options.fps), '-i', prefix + '_%05d.png',
        '-threads', '1', '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le',
        '-vendor', 'apl0', outName];

      try {
        await ff.exec(args);
      } finally {
        ff.off('progress', onFfProgress);
      }

      const data = await ff.readFile(outName);
      if (!data || !data.length) throw new Error('编码未产出文件');
      if (options.onProgress) options.onProgress(1, total, total);
      return {
        blob: new Blob([data], { type: 'video/quicktime' }),
        ext: 'mov'
      };
    } finally {
      for (let i = 0; i < written.length; i += 1) {
        try { await ff.deleteFile(written[i]); } catch (err) { /* 文件不存在 */ }
      }
      try { await ff.deleteFile(outName); } catch (err) { /* 文件不存在 */ }
    }
  }

  async function exportVideo(options) {
    // 视频/序列帧的边框改由每帧按可视窗口重绘，先把元素自身边框去掉，避免重复
    const el = options.element;
    const prevBorder = el.style.border;
    el.style.border = '0';
    let full;
    try {
      full = await captureCanvas({
        element: options.element,
        frame: options.frame,
        waitForAssets: options.waitForAssets,
        scale: options.scale,
        background: null,
        fullHeight: true
      });
    } finally {
      el.style.border = prevBorder;
    }

    const fullCanvas = full.canvas;
    const frameWidth = even(fullCanvas.width);
    const frameHeight = even(Math.max(2, options.viewportHeight * options.scale));
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = frameWidth;
    frameCanvas.height = frameHeight;

    const timeline = buildTimeline({
      maxOffset: Math.max(0, fullCanvas.height - frameHeight),
      scrollDuration: options.duration,
      inDir: options.inDir,
      inDur: options.inDur,
      outDir: options.outDir,
      outDur: options.outDur
    });
    const draw = createDrawer(
      fullCanvas, frameCanvas, frameHeight, options.background, options.easing, timeline,
      {
        scale: options.scale,
        radius: options.radius,
        borderWidth: options.borderWidth,
        borderColor: options.borderColor
      }
    );
    // 编码时长改为时间轴总时长（含特效与停留）
    options = Object.assign({}, options, { duration: timeline.total });

    if (options.format === 'mov') {
      return encodeWithFFmpeg(draw, frameCanvas, options);
    }

    if (options.format === 'webm') {
      const blob = options.alpha
        ? await encodeWebmAlpha(draw, frameCanvas, options)
        : await encodeWebm(
          draw, frameCanvas, options.fps, options.duration, options.onProgress, options.isCancelled
        );
      return { blob: blob, ext: 'webm' };
    }

    let blob;
    try {
      blob = await encodeMp4(
        draw, frameCanvas, frameWidth, frameHeight, options.fps,
        options.duration, options.onProgress, options.isCancelled
      );
    } catch (err) {
      if (err && err.message === '已取消') throw err;
      if (options.onProgress) options.onProgress(0, 0, 0);
      blob = options.alpha
        ? await encodeWebmAlpha(draw, frameCanvas, options)
        : await encodeWebm(
          draw, frameCanvas, options.fps, options.duration, options.onProgress, options.isCancelled
        );
      return { blob: blob, ext: 'webm', fallback: true, reason: err && err.message };
    }
    return { blob: blob, ext: 'mp4' };
  }

  async function exportFramesZip(options) {
    const el = options.element;
    const prevBorder = el.style.border;
    el.style.border = '0';
    let full;
    try {
      full = await captureCanvas({
        element: options.element,
        frame: options.frame,
        waitForAssets: options.waitForAssets,
        scale: options.scale,
        background: null,
        fullHeight: true
      });
    } finally {
      el.style.border = prevBorder;
    }

    const fullCanvas = full.canvas;
    const frameWidth = even(fullCanvas.width);
    const frameHeight = even(Math.max(2, options.viewportHeight * options.scale));
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = frameWidth;
    frameCanvas.height = frameHeight;

    const timeline = buildTimeline({
      maxOffset: Math.max(0, fullCanvas.height - frameHeight),
      scrollDuration: options.duration,
      inDir: options.inDir,
      inDur: options.inDur,
      outDir: options.outDir,
      outDur: options.outDur
    });
    const draw = createDrawer(
      fullCanvas, frameCanvas, frameHeight, options.background, options.easing, timeline,
      {
        scale: options.scale,
        radius: options.radius,
        borderWidth: options.borderWidth,
        borderColor: options.borderColor
      }
    );

    const total = Math.max(1, Math.round(timeline.total * options.fps));
    const files = {};
    const width = String(total).length;

    for (let i = 0; i < total; i += 1) {
      if (options.isCancelled && options.isCancelled()) throw new Error('已取消');
      draw(total === 1 ? 0 : i / (total - 1));
      const blob = await canvasToBlob(frameCanvas, 'image/png');
      if (!blob) throw new Error('第 ' + (i + 1) + ' 帧生成失败');
      const name = 'frame_' + String(i + 1).padStart(Math.max(4, width), '0') + '.png';
      files[name] = new Uint8Array(await blob.arrayBuffer());
      if (options.onProgress) options.onProgress((i + 1) / total, i + 1, total);
      if (i % 2 === 0) await tick(0);
    }

    let zipped;
    try {
      zipped = await new Promise(function (resolve, reject) {
        fflate.zip(files, { level: 0 }, function (err, data) {
          if (err) reject(err); else resolve(data);
        });
      });
    } catch (err) {
      zipped = fflate.zipSync(files, { level: 0 });
    }

    return { blob: new Blob([zipped], { type: 'application/zip' }), frames: total };
  }

  MDT.captureCanvas = captureCanvas;
  MDT.exportImage = exportImage;
  MDT.buildTimeline = buildTimeline;
  MDT.exportVideo = exportVideo;
  MDT.exportFramesZip = exportFramesZip;
  MDT.downloadBlob = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };
})(window);
