"""多语言支持：扫描 lang/<语言代码>.json，按语言代码提供界面文案。"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

from app.registry import PROJECT_ROOT

logger = logging.getLogger(__name__)

LANG_ROOT = PROJECT_ROOT / "lang"
DEFAULT_LOCALE = "zh-CN"


def _read_locale_file(path: Path) -> dict[str, Any] | None:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        logger.warning("语言文件读取失败 %s: %s", path, exc)
        return None
    if not isinstance(payload, dict):
        logger.warning("语言文件必须是 JSON 对象: %s", path)
        return None
    return payload


def load_locales(root: Path = LANG_ROOT) -> dict[str, dict[str, Any]]:
    """读取语言目录：每次请求重新扫描，新增语言文件后刷新页面即可生效。"""
    if not root.is_dir():
        logger.warning("语言目录不存在: %s", root)
        return {}

    locales: dict[str, dict[str, Any]] = {}
    for path in sorted(root.glob("*.json")):
        payload = _read_locale_file(path)
        if payload is not None:
            locales[path.stem] = payload
    return locales


def resolve_locale(requested: str | None, locales: dict[str, dict[str, Any]]) -> str:
    """把外部传入的语言标识对齐到已存在的语言，无法识别时回退默认语言。"""
    if requested:
        for code in locales:
            if code.lower() == requested.strip().lower():
                return code
    if DEFAULT_LOCALE in locales:
        return DEFAULT_LOCALE
    return next(iter(sorted(locales)), DEFAULT_LOCALE)


def locale_options(locales: dict[str, dict[str, Any]]) -> list[dict[str, str]]:
    """语言下拉框选项：语言代码 + 该语言的自称。"""
    options = []
    for code in sorted(locales, key=lambda item: (item != DEFAULT_LOCALE, item.lower())):
        name = locales[code].get("name")
        options.append(
            {
                "code": code,
                "name": name.strip() if isinstance(name, str) and name.strip() else code,
            }
        )
    return options


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    merged = dict(base)
    for key, value in override.items():
        current = merged.get(key)
        if isinstance(current, dict) and isinstance(value, dict):
            merged[key] = _deep_merge(current, value)
        else:
            merged[key] = value
    return merged


def messages_for(code: str, locales: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """选中语言里缺失的条目回退到默认语言，保证界面不会出现空文案。"""
    merged = _deep_merge({}, locales.get(DEFAULT_LOCALE, {}))
    if code != DEFAULT_LOCALE:
        merged = _deep_merge(merged, locales.get(code, {}))
    return merged


def translate(messages: dict[str, Any], key: str) -> str | None:
    """按点号路径取文案，缺失或类型不对时返回 None。"""
    node: Any = messages
    for part in key.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node if isinstance(node, str) else None
