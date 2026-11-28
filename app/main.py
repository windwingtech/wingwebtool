"""听风网页工具箱：FastAPI 入口。"""

from __future__ import annotations

import html as html_lib
import json
import mimetypes
import re
import sys
from pathlib import Path
from urllib.parse import unquote

# Windows 注册表里 .svg 的 MIME 常被登记成 image/svg，浏览器会拒绝渲染 <img> 里的 SVG 图标
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/woff", ".woff")
mimetypes.add_type("font/ttf", ".ttf")
mimetypes.add_type("font/otf", ".otf")
mimetypes.add_type("text/javascript", ".cjs")

if __package__ in (None, ""):
    # 兼容在 app/ 目录下直接执行 python main.py
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import FastAPI, Request, Response
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.ai_proxy import router as ai_router
from app.i18n import (
    load_locales,
    locale_options,
    messages_for,
    resolve_locale,
    translate,
)
from app.registry import PLUGINS_ROOT, WEB_ROOT, get_catalog

app = FastAPI(
    title="听风网页工具箱",
    docs_url="/api/docs",
    redoc_url=None,
)
app.include_router(ai_router)

THEME_COOKIE = "toolbox-theme"
THEME_VALUES = ("dark", "light")
LANG_COOKIE = "toolbox-lang"


def resolve_theme(request: Request) -> str:
    """URL 参数优先，其次主题 Cookie，最后默认深色。"""
    param = request.query_params.get("theme")
    if param in THEME_VALUES:
        return param
    cookie = request.cookies.get(THEME_COOKIE)
    return cookie if cookie in THEME_VALUES else "dark"


def resolve_lang(request: Request, locales: dict) -> str:
    """URL 参数优先，其次语言 Cookie，最后默认语言。"""
    param = request.query_params.get("lang")
    if param:
        return resolve_locale(param, locales)
    return resolve_locale(request.cookies.get(LANG_COOKIE), locales)


def inject_theme(html: str, theme: str) -> str:
    """把主题直接写进 HTML，避免依赖前端脚本或本地存储。"""
    html = re.sub(
        r'<html([^>]*?)data-theme="(?:dark|light)"',
        rf'<html\1data-theme="{theme}"',
        html,
        count=1,
    )
    return html.replace(
        'href="/" target="_self"',
        f'href="/?theme={theme}" target="_self"',
    )


_I18N_TEXT_RE = re.compile(
    r'(<([a-zA-Z][\w:-]*)\b[^>]*\sdata-i18n="([^"]+)"[^>]*>)(.*?)(</\2>)',
    re.S,
)
_I18N_HTML_RE = re.compile(
    r'(<([a-zA-Z][\w:-]*)\b[^>]*\sdata-i18n-html="([^"]+)"[^>]*>)(.*?)(</\2>)',
    re.S,
)
_I18N_ATTR_RE = re.compile(r'\bdata-i18n-(placeholder|title|aria-label)="([^"]+)"')
_LANG_OPTIONS_RE = re.compile(
    r'(<select[^>]*\bdata-lang-options\b[^>]*>)(.*?)(</select>)',
    re.S | re.I,
)


def _text_repl(match: re.Match, strings: dict) -> str:
    text = translate(strings, match.group(3))
    if text is None:
        return match.group(0)
    return f"{match.group(1)}{html_lib.escape(text)}{match.group(5)}"


def _html_repl(match: re.Match, strings: dict) -> str:
    # 文案来自本地语言文件，允许内嵌 <code> 等简单标签
    text = translate(strings, match.group(3))
    if text is None:
        return match.group(0)
    return f"{match.group(1)}{text}{match.group(5)}"


def _attr_repl(match: re.Match, strings: dict) -> str:
    text = translate(strings, match.group(2))
    if text is None:
        return match.group(0)
    return f'{match.group(1)}="{html_lib.escape(text)}"'


def _options_repl(match: re.Match, options: list[dict[str, str]], lang: str) -> str:
    items = "".join(
        f'<option value="{html_lib.escape(item["code"])}"'
        f'{" selected" if item["code"] == lang else ""}>'
        f'{html_lib.escape(item["name"])}</option>'
        for item in options
    )
    return f"{match.group(1)}{items}{match.group(3)}"


def apply_locale(html: str, lang: str, options: list[dict[str, str]], messages: dict) -> str:
    """把语言写进 HTML：lang 属性、静态文案、语言下拉框与前端文案字典。"""
    html = re.sub(r'<html([^>]*?)lang="[^"]*"', rf'<html\1lang="{lang}"', html, count=1, flags=re.I)
    html = re.sub(
        r'<html([^>]*?)data-lang="[^"]*"', rf'<html\1data-lang="{lang}"', html, count=1, flags=re.I
    )

    strings = messages.get("strings")
    if not isinstance(strings, dict):
        strings = {}

    html = _I18N_TEXT_RE.sub(lambda match: _text_repl(match, strings), html)
    html = _I18N_HTML_RE.sub(lambda match: _html_repl(match, strings), html)
    html = _I18N_ATTR_RE.sub(lambda match: _attr_repl(match, strings), html)
    html = _LANG_OPTIONS_RE.sub(lambda match: _options_repl(match, options, lang), html)

    payload = {"lang": lang, "locales": options, "messages": messages}
    data = json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")
    script = f"  <script>window.__I18N__ = {data};</script>\n"
    return html.replace("</head>", f"{script}</head>", 1)


def read_html_file(path: Path) -> str | None:
    if not path.is_file() or path.suffix.lower() != ".html":
        return None
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return None


def html_response(html: str) -> HTMLResponse:
    response = HTMLResponse(html)
    response.headers["Cache-Control"] = "no-cache, must-revalidate"
    return response


@app.middleware("http")
async def localized_pages(request: Request, call_next):
    """HTML 服务端注入主题与语言，静态资源禁用强缓存。"""
    if request.method == "GET":
        path = request.url.path
        theme = resolve_theme(request)

        if path == "/":
            html = read_html_file(WEB_ROOT / "index.html")
            if html is not None:
                locales = load_locales()
                lang = resolve_lang(request, locales)
                html = apply_locale(
                    html,
                    lang,
                    locale_options(locales),
                    messages_for(lang, locales),
                )
                return html_response(inject_theme(html, theme))

        elif path.startswith("/plugins/") and path.lower().endswith(".html"):
            relative = unquote(path[len("/plugins/"):])
            target = (PLUGINS_ROOT / relative).resolve()
            if target.is_relative_to(PLUGINS_ROOT.resolve()):
                html = read_html_file(target)
                if html is not None:
                    return html_response(inject_theme(html, theme))

    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.startswith(("/static/", "/plugins/")):
        response.headers["Cache-Control"] = "no-cache, must-revalidate" # must-revalidate针对“已过期条目不得使用”
    return response


PLUGINS_ROOT.mkdir(parents=True, exist_ok=True)

app.mount("/static", StaticFiles(directory=WEB_ROOT), name="static")
app.mount("/plugins", StaticFiles(directory=PLUGINS_ROOT), name="plugins")


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(WEB_ROOT / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> FileResponse:
    return FileResponse(WEB_ROOT / "favicon.svg", media_type="image/svg+xml")


@app.get("/api/plugins")
def list_plugins(response: Response) -> dict[str, list[dict]]:
    """实时扫描 plugins/ 目录并返回插件目录。"""
    response.headers["Cache-Control"] = "no-store"
    return get_catalog()


if __name__ == "__main__":
    import uvicorn

    # 打包运行时直接传入 app 对象，避免依赖模块导入字符串。
    uvicorn.run(app, host="0.0.0.0", port=8902)
