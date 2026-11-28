# WingWebTool

> [简体中文](README.md)

WingWebTool is a **local-first, plugin-based web toolbox**: a single FastAPI service serves the main page, scans the plugin folders and proxies AI requests, while every tool is just a plain static HTML/CSS/JS page. Drop a plugin into `plugins/<group>/<plugin>/`, refresh the page, and it shows up — no database, no account, no build step.

It ships with 7 groups and 61 plugins covering calculators, developer utilities, image processing, text processing and color tools. The main page offers instant search, multi-select group filters, dark / light themes and a Simplified Chinese / English UI.

![WingWebTool screenshot](wingwebtool.png)

---

## Features

- 🧩 **Plug-and-play plugins** — the `plugins/` folder is scanned at runtime; add or remove a plugin folder and just refresh the page, no code change and no restart.
- 🔍 **Instant search and group filters** — matches name, description and group as you type; group chips support multi-select; press `/` to focus the search box and `Esc` to clear it.
- 🌗 **Dark / light themes** — dark by default, switchable from the top bar; the theme is rendered into the HTML server-side, so there is no flash and it follows links and plugin pages.
- 🌐 **Chinese / English UI** — Simplified Chinese by default with English built in; drop one more JSON file into `lang/` to add any language.
- 🪟 **New-tab mode** — plugins can open in a new tab of the same window instead of navigating away, while the main page keeps its theme and filters.
- 🤖 **Unified AI proxy** — AI plugins talk to a local backend that forwards to Ollama or any OpenAI-compatible endpoint, avoiding CORS and keeping the API key out of page requests.
- 📦 **Zero-build plugins** — a plugin is an ordinary static page; its JS/CSS/fonts/icons all live inside its own folder and work offline.
- 💾 **Fully local** — no database and no cloud; the plugin list is read from disk on every request, so edits apply immediately.
- 🚀 **One-command packaging** — `python build.py` runs PyInstaller (single file or folder mode); plugins and language files stay next to the executable and remain editable.

---

## Tech Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Backend | Python ≥ 3.10 | Plugin scanning, page rendering, AI proxy |
| Web framework | [FastAPI](https://fastapi.tiangolo.com/) ≥ 0.115 | Routing, middleware, SSE streaming |
| ASGI server | [uvicorn](https://www.uvicorn.org/) ≥ 0.30 | Listens on `0.0.0.0:8902` by default |
| Frontend | Vanilla HTML / CSS / JavaScript | No bundler, no framework, served as static files |
| Packaging | [PyInstaller](https://pyinstaller.org/) ≥ 6.22 | `build.py` supports onefile and folder modes |

---

## Prerequisites

To run from source you need:

- **Python** ≥ 3.10 (the code uses `X | None` and `dataclass(slots=True)`; the dev environment is 3.13)
- Any modern browser (Chrome / Edge / Firefox / Safari)
- Optional: a local [Ollama](https://ollama.com/) install or any OpenAI-compatible endpoint for the AI plugins

> Only the AI plugins need network access or a local model server; the other 61 tools run entirely in the browser.

---

## Download

```powershell
git clone https://github.com/windwingtech/wingwebtool.git
cd wingwebtool
```

---

## Quick Start

```powershell
# 1. Create and activate a virtual environment (optional but recommended)
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install dependencies
pip install -r requirements.txt

# 3. Start the service (from the project root)
python -m app.main
```

Then open **<http://127.0.0.1:8902>**; the API docs live at **<http://127.0.0.1:8902/api/docs>**.

> The default bind address is `0.0.0.0:8902`, which also makes it reachable from other devices on the LAN. To keep it local only, change `host` in [main.py](app/main.py) to `127.0.0.1`, or run
> `python -m uvicorn app.main:app --host 127.0.0.1 --port 8902`.

---

## Project Structure

```
wingwebtool/
├── app/
│   ├── main.py            # FastAPI entry: static hosting, theme/i18n injection, plugin catalog API
│   ├── registry.py        # Plugin discovery: plugins/<group>/<plugin>/ and manifest.json
│   ├── i18n.py            # i18n: lang/*.json scanning, fallback and string injection
│   └── ai_proxy.py        # AI proxy: Ollama / OpenAI-compatible upstream normalized to SSE
├── static/
│   ├── index.html         # Main page
│   ├── app.js             # Search, filters, theme, language, window mode
│   ├── styles.css         # Dark / light theme styles
│   ├── plugin-theme.js    # Theme sync script for plugin pages (each plugin keeps its own copy)
│   └── favicon.svg
├── lang/
│   ├── zh-CN.json         # Simplified Chinese (default)
│   └── en-US.json         # English
├── plugins/
│   └── <group>/<plugin>/  # index.html + manifest.json + local assets per plugin
├── build.py               # One-command PyInstaller packaging
├── build-onefile.spec     # Single-file build spec
├── build-folder.spec      # Folder build spec
└── requirements.txt
```

> In source mode `static/`, `plugins/` and `lang/` resolve relative to the **project root**; in a packaged build they resolve relative to the **executable's directory**, so plugins and language files can still be added or edited after release.

---

## Plugin Specification

Plugins need no registration and no central index — the backend scans the folders on every plugin-list request, so the directory layout is the only contract.

### Directory layout

```
plugins/
└── Dev Tools/                 # First-level folder = group name
    └── Base64 Tool/           # Plugin folder = unique id, also part of the URL
        ├── index.html         # Required: plugin entry page
        ├── manifest.json      # Required: plugin metadata
        ├── icon.png           # Optional: icon referenced by manifest.icon
        └── assets/            # Optional: the plugin's own JS / CSS / images / fonts
```

- Anything under `plugins/<group>/<plugin>/` counts as a plugin, served at `/plugins/<group>/<plugin>/index.html`.
- Folders missing `index.html` or `manifest.json` are skipped with a warning in the server console; other plugins are unaffected.
- Folders starting with `.` are ignored, which is handy for drafts.

### manifest.json

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | Yes | Card title, also searched; falls back to the folder name when empty |
| `description` | string | Yes | Card description, also matched by search |
| `icon` | string | No | Relative path to an icon inside the plugin folder (png / jpg / jpeg / svg, …); a missing or out-of-folder path falls back to a placeholder icon |
| `disabled` | boolean | No | `true` hides the plugin from the main page (the strings `"true"` / `"1"` / `"yes"` are accepted too); a group whose plugins are all disabled is hidden as well |

Example:

```json
{
  "name": "Base64 Tool",
  "description": "Base64 encode/decode for text and images, including URL-safe alphabets, file conversion and one-click copy.",
  "icon": "icon.png",
  "disabled": false
}
```

### Plugin page conventions

1. **Fully self-contained** — keep the plugin's JS / CSS / images / fonts inside its own folder; do not reference other plugin folders or external CDNs, so it keeps working offline.
2. **Do not manage theme state** — the server writes the resolved theme straight into `<html data-theme="dark|light">` from the `?theme=` parameter or the cookie; style with `html[data-theme]` selectors.
3. **Back link** — add `<a class="back" href="/" target="_self">← Back to toolbox</a>`; the server rewrites its `href` to carry the current theme parameter.
4. **Theme sync script** — copy [static/plugin-theme.js](static/plugin-theme.js) into the plugin folder (e.g. `assets/plugin-theme.js`) and include it; it keeps `data-theme` and the back link in sync on theme changes, `storage` events and bfcache restores.
5. **UI language** — plugin pages keep their own language; the main page's i18n is not injected into plugins.

### Minimal template

`plugins/My Group/My Plugin/index.html`:

```html
<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My Plugin</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <a class="back" href="/" target="_self">← Back to toolbox</a>

  <main>
    <h1>My Plugin</h1>
    <!-- plugin content -->
  </main>

  <script src="assets/plugin-theme.js"></script>
</body>
</html>
```

`plugins/My Group/My Plugin/manifest.json`:

```json
{
  "name": "My Plugin",
  "description": "One line describing what this plugin does.",
  "icon": "icon.png"
}
```

Refresh the main page and the card appears — no service restart needed.

---

## Plugin List

There are currently **61 plugins in 7 groups**.

> The "Folder" column is `plugins/<group>/<folder>/`; some display names differ slightly from their folder names.

### Calculators (6)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Unit Converter | 单位换算 | Length and storage-capacity conversion plus base conversion between arbitrary radixes. |
| Mortgage Calculator | 房贷计算器 | Monthly payment, interest and term estimates for commercial, provident-fund and combined loans. |
| Compound Interest Calculator | 投资复利计算器 | Project long-term compound returns from principal and annual rate. |
| Exchange Rate Converter | 在线汇率换算器 | Convert between currencies using live rates. |
| Calculator | 在线计算器 | Standard arithmetic plus a scientific calculator (trigonometry, logs, powers). |
| BMI Calculator | BMI 计算器 | BMI from height and weight with a healthy-range reference. |

### Dev Tools (21)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Encoding Converter | 编码转换 | HTML entity, URL and Unicode encode/decode with batch input and multiple escape styles. |
| Variable Naming Assistant | 程序员变量名助手 | Generate readable developer-style variable names from context in several naming conventions. |
| Code Minify & Obfuscate | 代码压缩与混淆 | Minify/beautify CSS, HTML and JS, obfuscate JavaScript, convert HTML to JS. |
| Code to Image | 代码转图片 | Syntax-highlighted code screenshots and Markdown-to-image export. |
| Hash Encryption | 哈希加密 | MD5 and SHA-1 / 256 / 384 / 512 hashing with case options and batch input. |
| Timestamp Converter | 时间戳转换 | Two-way timestamp ↔ date conversion, seconds/milliseconds and timezone reference. |
| Network Log Monitor | 网络请求日志监控 | Parse and live-monitor application request logs (WindAct log format). |
| Token Calculator | 在线 Token 计算器 | Count tokens in real time to estimate model context usage and cost. |
| Regular Expressions | 正则表达式 | Regex test and replace, structure visualization, common-pattern cheat sheet and AI explanation. |
| ASCII Table | ASCII 表 | All 128 ASCII characters with search, favorites and text ↔ ASCII conversion. |
| Base64 Tool | Base64 工具 | Base64 encode/decode for text and images, including URL-safe alphabets. |
| Crontab Generator | Crontab 在线生成器 | Build Cron expressions visually with a field-by-field explanation. |
| CSS Generator | CSS 生成器 | Generate CSS3 property, button and gradient code, plus px ↔ rem conversion. |
| HTML Table Generator | HTML 表格生成器 | Add/remove rows and columns, style the table and export HTML. |
| HTML/CSS/JS Playground | HTML-CSS-JS 在线工具 | Write HTML / CSS / JS online and see the result live. |
| HTTP Status Codes | HTTP 状态码查询 | Filter and search HTTP status codes with meanings and common causes. |
| JavaScript Runner | JavaScript 运行器 | Run JS snippets in the browser; capture console output, return value, errors and timing. |
| JSON / XML / YAML / TOML Tools | JSON 与 XML 工具 | Parse, format and compare JSON; format XML and apply XSLT; convert between JSON, YAML and TOML. |
| LaTeX Formula Editor | Latex 数学公式编辑器 | Edit LaTeX formulas with live KaTeX rendering and a syntax reference. |
| SQL Tools | SQL 工具 | Run and test SQL online, format and minify statements. |
| User-Agent Parser | User-Agent 解析工具 | Parse OS, browser and device details from a User-Agent string. |

### Generators (4)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Test Data Generator | 测试数据在线生成 | Generate random text, numbers, dates and other test data. |
| QR / Barcode Generator | 二维码生成 | QR codes and 10 barcode symbologies with error-correction level, colors, PNG / SVG export and QR image decoding. |
| Random Generator | 随机生成器 | UUIDs, passwords, strings, numbers and MAC addresses with custom length and charset. |
| Chart Generator | 在线图表生成器 | Create and export bar, line, pie and other charts online. |

### Utilities (9)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Map Viewer | 地图查看 | Browse world and China maps with zoom, pan and landmarks. |
| Timer & Stopwatch | 计时工具 | Stopwatch and countdown with lap timing and sound alerts. |
| US Tax-Free Address Generator | 美国免税州地址生成器 | Generate addresses in the five US tax-free states (AK / DE / MT / NH / OR). |
| Date Tools | 日期工具 | Today's date info, date differences, month offsets and business-day counts. |
| Lucky Wheel | 幸运大转盘 | Customizable prize wheel for campaigns and annual events. |
| Personality Test | 性格测试 | MBTI (16 types) and SBTI quizzes with type descriptions. |
| Sudoku | 在线数独游戏 | Play Sudoku online with multiple difficulty levels. |
| Excel Toolbox | Excel 工具箱 | Split/merge sheets, split/join columns, group, dedupe, mask, match two tables, name cards, sign-in sheets and sheet-to-HTML export. |
| IP Lookup | IP  地址查询 | IP geolocation, ISP and timezone with a map view via free public APIs (no key required). |

### Image Tools (10)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Card Generator | 卡片生成器 | Turn text or images into cards, plus an online placeholder-image generator. |
| Image Editor | 图片编辑器 | Resize, crop, color-adjust, rounded corners/shadow, watermark and a drawing board. |
| Image Converter | 图片格式转换 | Convert between WebP / PNG / JPG / BMP / ICO; AVIF and HEIC to PNG / JPG. |
| Image Merge | 图片合并拼接 | Stitch multiple images horizontally or vertically with spacing, alignment and output options. |
| Image to A4/A3/A5 | 图片转A4、A3、A5 | Lay images out on ISO 216 paper sizes and export. |
| GIF Frame Splitter | 在线 GIF 图片拆帧工具 | Explode a GIF into individual frames, decoded locally in the browser. |
| Image Compressor | 在线图片压缩 – PNG - JPEG - WebP | Batch-compress PNG / JPEG / WebP stills with adjustable quality and size. |
| Image to Text (OCR) | 在线图片转文字工具 | Extract editable text from images with multi-language and batch support. |
| Markdown to Image/Video | Markdown 转图视频 | Render Markdown / HTML with CSS templates and export PNG, WebP or an auto-scrolling video. |
| SVG Tools | SVG 工具 | Preview, visually edit and export SVG to PNG. |

### Text Tools (8)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Chinese to Pinyin | 汉字转拼音 | Pinyin with or without tone marks, plus initials. |
| Text Splitter | 文本拆分 | Split text by custom row/column delimiters, import files and recombine the output. |
| Text Tools | 文本处理 | Find and replace, diff two texts, extract emails and remove duplicate lines. |
| Text Converter | 文本转换 | Letter case conversion, Simplified ↔ Traditional Chinese and RMB amounts in words. |
| Word Count | 字数统计 | Character, Chinese-character, word, line and paragraph counts in real time. |
| Emoji Picker | Emoji 选择器 | Browse 1300+ emoji by category, search by Chinese/English name or tag, skin-tone variants and batch copy. |
| Markdown Diagrams | Markdown 图表 | Markdown mind maps and Mermaid flowcharts / sequence diagrams. |
| Markdown Editor | Markdown 在线编辑器 | Live-preview Markdown editing with .md import, GFM and math, plus HTML view and copy. |

### Color Tools (3)

| Plugin | Folder | Description |
|--------|--------|-------------|
| Palette Generator | 调色板 | Generate and randomize color schemes, lock colors and export palettes. |
| Color Picker | 颜色选择器 | Color wheel, page eyedropper, image sampling and channel sliders with HEX / RGB / HSL output. |
| Color Converter | 颜色转换器 | Convert between RGB / HEX / HSV / CMYK plus base conversion. |

---

## Themes & i18n

### Themes

- Dark by default and switchable from the top bar; the choice is stored in both the `toolbox-theme` cookie and `localStorage`.
- `?theme=light` / `?theme=dark` force a theme; the server writes it into `<html data-theme="...">`, so there is no flash on first paint.
- When a plugin is launched, the main page appends `theme` to the plugin URL, keeping the plugin page and its "back to toolbox" link on the same theme.

### Language files

Language files live in `lang/` at the project root (next to the executable when packaged). **The file name is the language code**, e.g. `zh-CN.json` or `en-US.json`. The default is `zh-CN`.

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

| Field | Description |
|-------|-------------|
| `name` | The language's own name, shown in the language dropdown; falls back to the language code |
| `strings` | Main-page strings grouped by area; placeholders such as `{total}` are replaced at runtime |
| `groups` | Optional map from the Chinese group folder names under `plugins/` to other languages |

### Switching and extending

- Use the language dropdown in the top bar, or `?lang=en-US` directly; the choice is stored in the `toolbox-lang` cookie.
- To add a language, copy `lang/zh-CN.json` to `lang/ja-JP.json`, translate it and refresh — the dropdown picks it up automatically.
- Missing keys fall back to `zh-CN`, so partial translations are fine; if the folder or a file is broken, the UI renders in the default Chinese.
- Language files are re-read on every page request, so editing strings or adding a language needs **no service restart**.

---

## HTTP API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Main page, rendered server-side with theme and language |
| GET | `/api/plugins` | Plugin catalog (groups + plugins, `disabled` filtered out), sent with `no-store` |
| POST | `/api/ai/chat` | AI chat; SSE stream of `{"delta"}` / `{"done"}` / `{"error"}` |
| POST | `/api/ai/models` | List upstream models (Ollama `/api/tags` or OpenAI `/v1/models`) |
| GET | `/api/docs` | Swagger / OpenAPI docs |
| GET | `/static/*` | Main-page static assets |
| GET | `/plugins/*` | Plugin static assets |

---

## Packaging & Release

```powershell
# Packaging dependencies are already listed in requirements.txt
pip install -r requirements.txt

# One-command build
python build.py
```

- [build.py](build.py) uses `SPEC_MODE = "onefile"` by default ([build-onefile.spec](build-onefile.spec)) to produce a single executable; switch it to `"folder"` to use [build-folder.spec](build-folder.spec) for a directory build.
- Output goes to `dist/`, and `static/`, `plugins/` and `lang/` are copied next to the executable.
- After release you can still add or remove plugins in `plugins/` and languages in `lang/` — **no rebuild required**.

---

## FAQ

**Q: I added a plugin but it does not show up.**
A: Check the two-level layout `plugins/<group>/<plugin>/index.html` plus `manifest.json`, then refresh the main page. The catalog is scanned live, so a restart is usually unnecessary; if it still does not appear, look for warnings in the server console (missing files and JSON parse errors are logged).

**Q: The card shows the placeholder icon.**
A: `icon` in `manifest.json` must be a relative path **inside the plugin folder** pointing to an existing file, e.g. `"icon": "icon.png"` or `"icon": "assets/icon.svg"`; missing or out-of-folder paths fall back to the placeholder.

**Q: Port 8902 is already in use.**
A: Start on another port: `python -m uvicorn app.main:app --port 8910`.

**Q: Switching or adding a language does nothing.**
A: Language files must be in `lang/` at the project root (next to the exe when packaged), the file name is the language code (e.g. `ja-JP.json`), and the JSON must parse. Refresh the page — no restart needed.

**Q: Do I need to rebuild after editing a plugin?**
A: No. `plugins/`, `lang/` and `static/` are read from the executable's directory as plain files — edit and refresh.

**Q: Can a plugin load assets from a CDN or another plugin folder?**
A: It is not recommended. The spec requires plugins to be self-contained; external references break offline use, add CORS issues and couple upgrades. Every plugin in this repo keeps its dependencies inside its own folder.
