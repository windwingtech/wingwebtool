# 听风网页工具箱 WingWebTool

> [English](README.en-US.md)

听风网页工具箱是一个**本地优先的插件式 Web 工具箱**：一个 FastAPI 服务负责托管主界面、扫描插件目录并提供统一的 AI 转发，其余全部是个纯静态 HTML/CSS/JS 小工具。把插件放进 `plugins/<分组>/<插件>/`，刷新页面就会出现在主界面上——没有数据库、没有账号、没有构建步骤。

内置 7 个分组、61 个插件，涵盖计算换算、开发调试、图片处理、文本处理、颜色配色等场景；主界面支持实时搜索、分组多选筛选、深 / 浅主题与简体中文 / 英文切换。

![WingWebTool 界面截图](wingwebtool.png)

---

## 功能特性

- 🧩 **插件即插即用**：运行时扫描 `plugins/` 目录，新增或删除插件目录后刷新页面即可，无需改代码、无需重启服务。
- 🔍 **实时搜索与分组筛选**：按名称、描述、分组即时匹配；分组标签支持多选；按 `/` 快速聚焦搜索框，`Esc` 清空。
- 🌗 **深 / 浅主题**：默认深色，可在顶栏切换；主题由服务端直接写入 HTML，首屏不闪、可随链接与插件页同步。
- 🌐 **中英双语**：默认简体中文，内置英文；`lang/` 目录放一个新 JSON 即可扩展任意语言。
- 🪟 **独立窗口模式**：开启后启动插件会在同窗口的新标签页打开，否则在当前页跳转；主界面主题与筛选状态不丢。
- 🤖 **AI 统一代理**：AI 类插件统一走本地后端转发到 Ollama 或任意 OpenAI 兼容接口，避免跨域并让 API Key 不暴露在页面请求里。
- 📦 **零构建插件**：插件就是普通静态页面，外部 JS/CSS/字体/图标全部落在插件目录内，离线可用。
- 💾 **完全本地运行**：无数据库、无云服务；插件列表实时从磁盘读取，随改随生效。
- 🚀 **一键打包**：`python build.py` 调用 PyInstaller 生成单文件或目录版，插件与语言文件仍放在可执行文件同级、可直接增删。

---

## 技术栈

| 层 | 技术 | 说明 |
|----|------|------|
| 后端 | Python ≥ 3.10 | 插件扫描、页面渲染、AI 转发 |
| Web 框架 | [FastAPI](https://fastapi.tiangolo.com/) ≥ 0.115 | 路由、中间件、SSE 流式响应 |
| ASGI 服务器 | [uvicorn](https://www.uvicorn.org/) ≥ 0.30 | 默认监听 `0.0.0.0:8902` |
| 前端 | 原生 HTML / CSS / JavaScript | 无打包器、无框架，直接静态托管 |
| 打包 | [PyInstaller](https://pyinstaller.org/) ≥ 6.22 | `build.py` 支持单文件 / 目录两种模式 |

---

## 环境要求

从源码运行需要：

- **Python** ≥ 3.10（代码使用 `X | None`、`dataclass(slots=True)`；开发环境为 3.13）
- 任意现代浏览器（Chrome / Edge / Firefox / Safari）
- 可选：本地 [Ollama](https://ollama.com/) 或任意 OpenAI 兼容接口，用于 AI 类插件

> 只有 AI 类插件需要联网或本地模型服务，其余 61 个工具全部在浏览器本地完成。

---

## 下载项目

```powershell
git clone https://github.com/windwingtech/wingwebtool.git
cd wingwebtool
```

---

## 快速开始

```powershell
# 1. 创建并激活虚拟环境（可选，推荐）
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. 安装依赖
pip install -r requirements.txt

# 3. 启动服务（项目根目录执行）
python -m app.main
```

启动后浏览器打开 **<http://127.0.0.1:8902>**，接口文档在 **<http://127.0.0.1:8902/api/docs>**。

> 默认监听 `0.0.0.0:8902`，同一局域网内的设备也能访问；若只想本机可用，把 [main.py](app/main.py) 里的 `host` 改成 `127.0.0.1`，或直接用
> `python -m uvicorn app.main:app --host 127.0.0.1 --port 8902` 启动。

---

## 目录结构

```
wingwebtool/
├── app/
│   ├── main.py            # FastAPI 入口：静态托管、主题/语言注入、插件目录 API
│   ├── registry.py        # 插件扫描：plugins/<分组>/<插件>/ 与 manifest.json
│   ├── i18n.py            # 多语言：lang/*.json 扫描、缺省回退与文案注入
│   └── ai_proxy.py        # AI 代理：Ollama / OpenAI 兼容接口归一化为 SSE
├── static/
│   ├── index.html         # 主界面
│   ├── app.js             # 搜索、筛选、主题、语言、窗口模式
│   ├── styles.css         # 深 / 浅主题样式
│   ├── plugin-theme.js    # 插件页主题同步脚本（各插件目录内各存一份）
│   └── favicon.svg
├── lang/
│   ├── zh-CN.json         # 简体中文（默认）
│   └── en-US.json         # 英文
├── plugins/
│   └── <分组>/<插件>/      # 每个插件：index.html + manifest.json + 本地资源
├── build.py               # PyInstaller 一键打包脚本
├── build-onefile.spec     # 单文件打包配置
├── build-folder.spec      # 目录打包配置
└── requirements.txt
```

> 源码运行时，`static/`、`plugins/`、`lang/` 都相对**项目根目录**解析；打包运行时则相对**可执行文件所在目录**解析，因此发布后仍可直接增删插件与语言文件。

---

## 插件规范

插件不需要注册，也不需要一个中心清单文件——后端每次请求插件列表时实时扫描目录，目录结构本身就是唯一的约定。

### 目录约定

```
plugins/
└── 开发工具/                  # 一级目录 = 分组名
    └── Base64 工具/           # 插件目录 = 唯一标识，也是 URL 路径的一部分
        ├── index.html         # 必需：插件入口页
        ├── manifest.json      # 必需：插件元数据
        ├── icon.png           # 可选：manifest.icon 指向的图标
        └── assets/            # 可选：插件自己的 JS / CSS / 图片 / 字体
```

- 置入 `plugins/<分组>/<插件>/` 即视为一个插件，访问地址为 `/plugins/<分组>/<插件>/index.html`。
- 缺少 `index.html` 或 `manifest.json` 的目录会被跳过，并在服务端终端打印一条警告，不会影响其它插件。
- 以 `.` 开头的目录会被忽略，可用于存放草稿。

### manifest.json

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `name` | string | 是 | 卡片标题，也参与搜索；留空时回退为目录名 |
| `description` | string | 是 | 卡片描述，同时参与搜索匹配 |
| `icon` | string | 否 | 插件目录内图标的相对路径（png / jpg / jpeg / svg 等）；文件不存在或路径越界时自动回退为占位图标 |
| `disabled` | boolean | 否 | `true` 表示不在主界面展示（也接受字符串 `"true"` / `"1"` / `"yes"`）；某分组下插件全部禁用时，该分组也一并隐藏 |

示例：

```json
{
  "name": "Base64 工具",
  "description": "文本与图片的 Base64 编解码，支持 URL 安全字符集、文件转码与一键复制。",
  "icon": "icon.png",
  "disabled": false
}
```

### 插件页面约定

1. **完全自包含**：插件的 JS / CSS / 图片 / 字体全部放在自己的目录内，不引用其它插件目录，也不依赖外网 CDN —— 断网也能用。
2. **不处理主题存储**：服务端会按 URL 参数 `?theme=` 或 Cookie 把结果直接写进 `<html data-theme="dark|light">`，插件只需基于 `html[data-theme]` 写样式即可。
3. **返回入口**：建议放置 `<a class="back" href="/" target="_self">← 返回工具箱</a>`，服务端会自动把 `href` 改写成带当前主题参数的地址。
4. **主题同步脚本**：把 [static/plugin-theme.js](static/plugin-theme.js) 复制一份到插件目录（例如 `assets/plugin-theme.js`）并在页面中引用，它负责在主题变化、`storage` 事件与 bfcache 恢复时同步 `data-theme` 与返回链接。
5. **界面语言**：插件页面的文案语言保持插件自身原样，主界面的多语言不注入插件内部。

### 最小模板

`plugins/我的分组/我的插件/index.html`：

```html
<!doctype html>
<html lang="zh-CN" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>我的插件</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <a class="back" href="/" target="_self">← 返回工具箱</a>

  <main>
    <h1>我的插件</h1>
    <!-- 插件内容 -->
  </main>

  <script src="assets/plugin-theme.js"></script>
</body>
</html>
```

`plugins/我的分组/我的插件/manifest.json`：

```json
{
  "name": "我的插件",
  "description": "一句话说明这个插件做什么。",
  "icon": "icon.png"
}
```

写完刷新主界面即可看到卡片，无需重启服务。

---

## 插件列表

当前共 **61 个插件 / 7 个分组**。

> 表格中的「目录」列即 `plugins/<分组>/<目录>/`，因为部分插件的展示名与目录名并不完全一致。

### 计算换算（6）

| 插件 | 目录 | 说明 |
|------|------|------|
| 单位换算 | 单位换算 | 长度、存储容量单位换算与任意进制转换。 |
| 房贷计算器 | 房贷计算器 | 商业贷款、公积金与组合贷款的月供、利息与期限测算。 |
| 投资复利计算器 | 投资复利计算器 | 输入本金与年化利率，测算长期复利收益。 |
| 在线汇率换算器 | 在线汇率换算器 | 按实时汇率换算多种货币。 |
| 在线计算器 | 在线计算器 | 标准四则运算与科学计算（三角函数、对数、幂运算）。 |
| BMI 计算器 | BMI 计算器 | 按身高体重计算 BMI 并给出健康区间参考。 |

### 开发工具（21）

| 插件 | 目录 | 说明 |
|------|------|------|
| 编码转换 | 编码转换 | HTML 实体、URL、Unicode 编解码，支持批量与多种转义风格。 |
| 程序员变量名助手 | 程序员变量名助手 | 按上下文生成清晰可读的变量名，支持多种命名风格。 |
| 代码压缩与混淆 | 代码压缩与混淆 | CSS / HTML / JS 压缩与解压、JavaScript 混淆、HTML 转 JS。 |
| 代码转图片 | 代码转图片 | 代码高亮截图与 Markdown 转图片导出。 |
| 哈希加密 | 哈希加密 | MD5 与 SHA-1 / 256 / 384 / 512 计算，支持大小写与批量。 |
| 时间戳转换 | 时间戳转换 | 时间戳与日期双向转换、秒 / 毫秒互转与常用时区对照。 |
| 网络请求日志监控 | 网络请求日志监控 | 解析并实时监控应用网络请求日志文件（适配 WindAct 日志格式）。 |
| 在线 Token 计算器 | 在线 Token 计算器 | 实时统计文本 Token 数量，用于估算模型上下文与费用。 |
| 正则表达式 | 正则表达式 | 正则测试与替换、结构可视化、常用表达式速查及 AI 解释。 |
| ASCII 表 | ASCII 表 | 128 个标准 ASCII 字符速查、搜索收藏与文本互转。 |
| Base64 工具 | Base64 工具 | 文本与图片 Base64 编解码，支持 URL 安全字符集。 |
| Crontab 在线生成器 | Crontab 在线生成器 | 可视化生成 Cron 表达式，并解释各字段含义。 |
| CSS 生成器 | CSS 生成器 | CSS3 属性、按钮样式、渐变背景代码生成与 Px / Rem 换算。 |
| HTML 表格生成器 | HTML 表格生成器 | 可视化增删行列与样式，导出 HTML 表格代码。 |
| HTML/CSS/JS 在线工具 | HTML-CSS-JS 在线工具 | 在线编写 HTML / CSS / JS 并实时预览运行效果。 |
| HTTP 状态码查询 | HTTP 状态码查询 | 按类别筛选与关键词搜索 HTTP 状态码含义及常见原因。 |
| JavaScript 运行器 | JavaScript 运行器 | 浏览器内运行 JS 片段，捕获 console、返回值、异常与耗时。 |
| JSON / XML / YAML / TOML 工具 | JSON 与 XML 工具 | JSON 解析美化对比、XML 格式化与 XSLT、JSON / YAML / TOML 互转。 |
| Latex 数学公式编辑器 | Latex 数学公式编辑器 | LaTeX 公式编辑与 KaTeX 实时渲染，内置语法速查。 |
| SQL 工具 | SQL 工具 | SQL 在线执行测试与语句格式化压缩。 |
| User-Agent 解析工具 | User-Agent 解析工具 | 解析 UA 字符串中的系统、浏览器与设备信息。 |

### 生成器（4）

| 插件 | 目录 | 说明 |
|------|------|------|
| 测试数据在线生成 | 测试数据在线生成 | 生成文本、数字、日期等随机测试数据。 |
| 二维码 / 条形码生成 | 二维码生成 | 生成二维码与 10 种一维码，支持纠错等级、配色与 PNG / SVG 下载，可识别二维码图片。 |
| 随机生成器 | 随机生成器 | 生成 UUID、密码、字符串、数字与 MAC 地址，可自定义长度与字符集。 |
| 在线图表生成器 | 在线图表生成器 | 柱状图、折线图、饼图等图表在线生成与导出。 |

### 实用工具（9）

| 插件 | 目录 | 说明 |
|------|------|------|
| 地图查看 | 地图查看 | 世界地图与中国地图在线查看，支持缩放、平移与地标浏览。 |
| 计时工具 | 计时工具 | 秒表与倒计时，支持分段计时与声音提示。 |
| 美国免税州地址生成器 | 美国免税州地址生成器 | 生成美国五大免税州（AK / DE / MT / NH / OR）地址。 |
| 日期工具 | 日期工具 | 今日日期信息、日期差值、月份推算与工作日天数计算。 |
| 幸运大转盘 | 幸运大转盘 | 自定义奖项的抽奖转盘，适用于活动与年会。 |
| 性格测试 | 性格测试 | MBTI 十六型人格与 SBTI 倾向测试及类型解读。 |
| 在线数独游戏 | 在线数独游戏 | 多难度数独题库，在线作答。 |
| Excel 工具箱 | Excel 工具箱 | 表格拆分合并、拆列合列、分类汇总、去重查重、脱敏、两表匹配、桌牌签到表与工作表转 HTML。 |
| IP 地址查询 | IP  地址查询 | 查询 IP 归属地、运营商与时区并地图定位（公共接口，无需 API Key）。 |

### 图片工具（10）

| 插件 | 目录 | 说明 |
|------|------|------|
| 卡片生成器 | 卡片生成器 | 文字 / 图片转卡片，附在线占位图生成。 |
| 图片编辑器 | 图片编辑器 | 尺寸调整、裁剪、调色、圆角阴影、水印与涂鸦画板。 |
| 图片格式转换 | 图片格式转换 | WebP / PNG / JPG / BMP / ICO 互转，AVIF、HEIC 转 PNG / JPG。 |
| 图片合并拼接 | 图片合并拼接 | 多图横向 / 纵向拼接，可设间距、对齐与输出格式。 |
| 图片转 A4、A3、A5 | 图片转A4、A3、A5 | 按 ISO 216 纸张尺寸排版图片并导出。 |
| 在线 GIF 图片拆帧工具 | 在线 GIF 图片拆帧工具 | 把 GIF 分解为逐帧图片，浏览器本地解码。 |
| 在线图片压缩 | 在线图片压缩 – PNG - JPEG - WebP | 批量压缩 PNG / JPEG / WebP 静态图，可调质量与尺寸。 |
| 在线图片转文字工具 | 在线图片转文字工具 | OCR 识别图片文字，支持多语言与批量处理。 |
| Markdown 转图视频 | Markdown 转图视频 | Markdown / HTML 渲染套模板，导出 PNG、WebP 或自动滚动视频。 |
| SVG 工具 | SVG 工具 | SVG 在线预览、可视化编辑与转 PNG 导出。 |

### 文本工具（8）

| 插件 | 目录 | 说明 |
|------|------|------|
| 汉字转拼音 | 汉字转拼音 | 带 / 不带声调拼音与拼音首字母提取。 |
| 文本拆分 | 文本拆分 | 按自定义行列分隔符拆分文本，支持文件导入与重新组合输出。 |
| 文本处理 | 文本处理 | 查找替换、两段文本差异比对、邮箱提取与重复行删除。 |
| 文本转换 | 文本转换 | 字母大小写转换、简繁互转与人民币金额大写转换。 |
| 字数统计 | 字数统计 | 统计字符、汉字、单词、行数与段落数，实时更新。 |
| Emoji 选择器 | Emoji 选择器 | 1300+ 表情按分类浏览，支持中英文名检索、肤色变体与批量复制。 |
| Markdown 图表 | Markdown 图表 | Markdown 思维导图与 Mermaid 流程图 / 时序图绘制。 |
| Markdown 在线编辑器 | Markdown 在线编辑器 | 实时预览编辑，支持导入 .md、GFM 与数学公式，可查看并复制 HTML。 |

### 颜色工具（3）

| 插件 | 目录 | 说明 |
|------|------|------|
| 调色板 | 调色板 | 配色方案生成、随机配色、锁定与导出。 |
| 颜色选择器 | 颜色选择器 | 调色盘、页面元素吸色、图片取色与通道滑块，输出 HEX / RGB / HSL。 |
| 颜色转换器 | 颜色转换器 | RGB / HEX / HSV / CMYK 互转与进制换算。 |

---

## 主题与多语言

### 主题

- 默认深色，可在顶栏按钮切换；主题状态同时写入 Cookie `toolbox-theme` 与 `localStorage`。
- 支持 `?theme=light` / `?theme=dark` 直接指定；服务端会把它写进 `<html data-theme="...">`，首屏不闪。
- 打开插件时，主界面会把 `theme` 参数带到插件 URL，插件页与「返回工具箱」链接因此保持同一主题。

### 语言文件

语言文件放在项目根目录（打包后为可执行文件同级）的 `lang/` 下，**文件名即语言代码**，例如 `zh-CN.json`、`en-US.json`。默认语言为 `zh-CN`。

```json
{
  "name": "English",
  "strings": {
    "page": { "title": "Web Toolbox" },
    "brand": { "title": "Web Toolbox", "subtitle": "Local plugin collection · ready to use" },
    "status": { "total": "{total} tools", "filtered": "{visible} of {total} tools" }
  },
  "groups": {
    "开发工具": "Dev Tools",
    "图片工具": "Image Tools"
  }
}
```

| 字段 | 说明 |
|------|------|
| `name` | 该语言的自称，显示在语言下拉框中；缺省时显示语言代码 |
| `strings` | 主界面文案，按模块分组；`{total}` 这类占位符会被运行时数值替换 |
| `groups` | 可选，把 `plugins/` 下的中文分组名映射为其它语言 |

### 切换与扩展

- 顶栏的语言下拉框即时切换；也可直接用 `?lang=en-US` 指定，选择结果会写入 Cookie `toolbox-lang`。
- 新增语言：复制 `lang/zh-CN.json` 为 `lang/ja-JP.json`，翻译后刷新页面，下拉框中自动出现该语言。
- 缺失的键会自动回退到 `zh-CN` 的文案，因此可以只翻译一部分；语言文件损坏或目录缺失时界面按默认中文渲染。
- 语言文件在每次页面请求时重新读取，修改文案或新增语言**无需重启服务**。

---

## HTTP 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/` | 主界面，服务端按主题与语言渲染 |
| GET | `/api/plugins` | 插件目录（分组 + 插件列表，已过滤 `disabled`），`no-store` 不缓存 |
| POST | `/api/ai/chat` | AI 对话，SSE 流式返回 `{"delta"}` / `{"done"}` / `{"error"}` |
| POST | `/api/ai/models` | 拉取上游可用模型列表（Ollama `/api/tags` 或 OpenAI `/v1/models`） |
| GET | `/api/docs` | Swagger / OpenAPI 文档 |
| GET | `/static/*` | 主界面静态资源 |
| GET | `/plugins/*` | 插件静态资源 |

---

## 打包发布

```powershell
# 安装打包依赖（已在 requirements.txt 中）
pip install -r requirements.txt

# 一键打包
python build.py
```

- [build.py](build.py) 默认使用 `SPEC_MODE = "onefile"`（[build-onefile.spec](build-onefile.spec)），输出单个可执行文件；改成 `"folder"` 则使用 [build-folder.spec](build-folder.spec) 输出目录版。
- 产物位于 `dist/`，其中 `static/`、`plugins/`、`lang/` 会一并复制到可执行文件同级目录。
- 发布后仍可直接在 `plugins/` 增删插件、在 `lang/` 增删语言文件，**不需要重新打包**。

---

## 常见问题

**Q：新增插件后主界面没有出现？**
A：确认目录结构是 `plugins/<分组>/<插件>/index.html` 与 `manifest.json` 两级，然后刷新主界面。插件列表是实时扫描的，一般无需重启服务；若仍不显示，查看服务端终端里的告警（缺少文件或 JSON 解析失败都会打印）。

**Q：插件卡片显示的是占位图标？**
A：`manifest.json` 里的 `icon` 必须是**插件目录内**的相对路径且文件真实存在，例如 `"icon": "icon.png"` 或 `"icon": "assets/icon.svg"`；不存在或越界时会自动回退占位图标。

**Q：端口 8902 被占用？**
A：换端口启动即可：`python -m uvicorn app.main:app --port 8910`。

**Q：切换语言没生效 / 新语言不出现？**
A：语言文件必须在项目根（打包后为 exe 同级）的 `lang/` 目录下，文件名即语言代码（如 `ja-JP.json`），JSON 需能正常解析。刷新页面即可，无需重启。

**Q：打包后插件改了要重新打包吗？**
A：不需要。`plugins/`、`lang/`、`static/` 都在可执行文件同级目录中按文件读取，直接改文件、刷新页面即可生效。

**Q：插件能引用外网 CDN 或其它插件目录的资源吗？**
A：不建议。插件规范要求自包含，外部资源会带来离线不可用、跨域与升级耦合问题；仓库中的插件都已把依赖本地化到自己目录内。
