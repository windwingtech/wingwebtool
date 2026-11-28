/* SVG 编辑器宿主逻辑：初始化 svgedit 7.4.2，并提供上传 / 下载 SVG、导出 PNG。 */
import Editor from './Editor.js'

const statusEl = document.getElementById('integration-status')
const fileInput = document.getElementById('integration-file')
const btnOpen = document.querySelector('[data-open]')
const btnSave = document.querySelector('[data-save]')
const btnPng = document.querySelector('[data-png]')
const scaleSelect = document.getElementById('integration-scale')

function setStatus (message, isError) {
  statusEl.textContent = message
  statusEl.className = isError ? 'is-error' : ''
}

let svgEditor = null

/* 容器若仍处于隐藏状态（0×0），svgedit 会算出 NaN 尺寸；等容器有实际大小后再初始化 */
function whenContainerSized (callback) {
  const container = document.getElementById('container')
  if (container.clientWidth > 20 && container.clientHeight > 20) {
    callback()
    return
  }
  if (typeof ResizeObserver !== 'function') {
    setTimeout(function () { whenContainerSized(callback) }, 120)
    return
  }
  const observer = new ResizeObserver(function () {
    if (container.clientWidth > 20 && container.clientHeight > 20) {
      observer.disconnect()
      callback()
    }
  })
  observer.observe(container)
}

function setButtonsEnabled (enabled) {
  ;[btnOpen, btnSave, btnPng].forEach((button) => {
    button.disabled = !enabled
  })
}

function fileName (suffix) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  return 'drawing-' + stamp + suffix
}

function download (blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  setTimeout(function () {
    URL.revokeObjectURL(url)
    link.remove()
  }, 1000)
}

function currentSvgString () {
  return svgEditor.svgCanvas.getSvgString()
}

function currentResolution () {
  try {
    const size = svgEditor.svgCanvas.getResolution()
    return { w: size.w || 640, h: size.h || 480 }
  } catch (error) {
    return { w: 640, h: 480 }
  }
}

function svgToPngBlob (svgText, scale) {
  return new Promise(function (resolve, reject) {
    const image = new Image()
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)

    image.onload = function () {
      try {
        const size = currentResolution()
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(size.w * scale))
        canvas.height = Math.max(1, Math.round(size.h * scale))
        const context = canvas.getContext('2d')
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        canvas.toBlob(function (png) {
          URL.revokeObjectURL(url)
          if (png) resolve(png)
          else reject(new Error('导出失败：画布内容为空。'))
        }, 'image/png')
      } catch (error) {
        URL.revokeObjectURL(url)
        reject(error)
      }
    }
    image.onerror = function () {
      URL.revokeObjectURL(url)
      reject(new Error('无法解析当前 SVG 内容，请确认画布中存在图形。'))
    }
    image.src = url
  })
}

btnOpen.addEventListener('click', function () {
  fileInput.click()
})

fileInput.addEventListener('change', function () {
  const file = fileInput.files && fileInput.files[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = function () {
    if (!svgEditor) return
    try {
      svgEditor.loadFromString(String(reader.result))
      setStatus('已导入：' + file.name)
    } catch (error) {
      setStatus('导入失败：' + (error && error.message ? error.message : error), true)
    }
  }
  reader.onerror = function () {
    setStatus('读取文件失败，请重试。', true)
  }
  reader.readAsText(file, 'utf-8')
  fileInput.value = ''
})

btnSave.addEventListener('click', function () {
  if (!svgEditor) return
  try {
    download(new Blob([currentSvgString()], { type: 'image/svg+xml;charset=utf-8' }), fileName('.svg'))
    setStatus('已下载 SVG')
  } catch (error) {
    setStatus('下载失败：' + (error && error.message ? error.message : error), true)
  }
})

btnPng.addEventListener('click', function () {
  if (!svgEditor) return
  const scale = Number(scaleSelect.value) || 1
  setStatus('正在导出 PNG…')
  svgToPngBlob(currentSvgString(), scale).then(function (png) {
    download(png, fileName('@' + scale + 'x.png'))
    setStatus('已导出 PNG（' + scale + '×）')
  }).catch(function (error) {
    setStatus('导出失败：' + (error && error.message ? error.message : error), true)
  })
})

setButtonsEnabled(false)
setStatus('正在加载 SVG-Edit 7.4.2…')

whenContainerSized(function () {
  svgEditor = new Editor(document.getElementById('container'))
  svgEditor.setConfig({
    allowInitialUserOverride: true,
    /* 不加载 ext-storage / ext-opensave：storage 会弹出覆盖全屏的“记住存储偏好”对话框并拦截点击，
       opensave 的导入导出与本页顶部工具条重复，统一由本页处理 */
    noDefaultExtensions: true,
    extensions: [
      'ext-connector',
      'ext-eyedropper',
      'ext-grid',
      'ext-markers',
      'ext-panning',
      'ext-shapes',
      'ext-polystar',
      'ext-layer_view'
    ],
    userExtensions: [],
    no_save_warning: true,
    initTool: 'select',
    dimensions: [640, 480]
  })
  svgEditor.init()
  svgEditor.ready(function () {
    setButtonsEnabled(true)
    setStatus('就绪：可绘制图形，或上传已有 SVG 继续编辑。')
  })
})