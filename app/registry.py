"""插件发现：扫描 plugins/<分组>/<插件>/ 下的 index.html 与 manifest.json。"""

from __future__ import annotations

import json
import logging
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote

logger = logging.getLogger(__name__)


def _resolve_project_root() -> Path:
    """源码运行时为项目根目录，PyInstaller 打包后为可执行文件所在目录。"""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


PROJECT_ROOT = _resolve_project_root()
PLUGINS_ROOT = PROJECT_ROOT / "plugins"
WEB_ROOT = PROJECT_ROOT / "static"


@dataclass(frozen=True, slots=True)
class Plugin:
    """一个已发现的插件。"""

    group: str
    folder: str
    name: str
    description: str
    icon: str = ""
    disabled: bool = False

    @property
    def url(self) -> str:
        return f"/plugins/{quote(self.group, safe='')}/{quote(self.folder, safe='')}/index.html"

    @property
    def icon_url(self) -> str:
        if not self.icon:
            return ""
        return (
            f"/plugins/{quote(self.group, safe='')}/{quote(self.folder, safe='')}"
            f"/{quote(self.icon, safe='/')}"
        )

    @property
    def as_dict(self) -> dict[str, str]:
        return {
            "id": f"{self.group}/{self.folder}",
            "group": self.group,
            "name": self.name,
            "description": self.description,
            "url": self.url,
            "icon_url": self.icon_url,
        }


def _sub_directories(path: Path) -> list[Path]:
    try:
        children = [child for child in path.iterdir() if child.is_dir() and not child.name.startswith(".")]
    except OSError as exc:
        logger.warning("读取目录失败 %s: %s", path, exc)
        return []
    return sorted(children, key=lambda item: item.name)


def _read_manifest(path: Path) -> dict | None:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        logger.warning("插件清单读取失败 %s: %s", path, exc)
        return None
    if not isinstance(payload, dict):
        logger.warning("插件清单必须是 JSON 对象: %s", path)
        return None
    return payload


def _is_disabled(value: object) -> bool:
    """清单里的 disabled 字段：默认 false，只有明确为真时才禁用。"""
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"true", "1", "yes"}
    return False


def scan_plugins(root: Path = PLUGINS_ROOT) -> list[Plugin]:
    """扫描插件目录，忽略不符合约定的目录。"""
    if not root.is_dir():
        logger.warning("插件目录不存在: %s", root)
        return []

    plugins: list[Plugin] = []
    for group_dir in _sub_directories(root):
        for plugin_dir in _sub_directories(group_dir):
            index_file = plugin_dir / "index.html"
            manifest_file = plugin_dir / "manifest.json"

            if not index_file.is_file():
                if manifest_file.is_file():
                    logger.warning("插件缺少 index.html: %s", plugin_dir)
                continue
            if not manifest_file.is_file():
                logger.warning("插件缺少 manifest.json: %s", plugin_dir)
                continue

            manifest = _read_manifest(manifest_file)
            if manifest is None:
                continue

            raw_name = manifest.get("name")
            name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else plugin_dir.name

            raw_description = manifest.get("description")
            description = raw_description.strip() if isinstance(raw_description, str) else ""

            icon = ""
            raw_icon = manifest.get("icon")
            if isinstance(raw_icon, str) and raw_icon.strip():
                candidate = raw_icon.strip().lstrip("/")
                icon_path = (plugin_dir / candidate).resolve()
                if icon_path.is_file() and icon_path.is_relative_to(plugin_dir.resolve()):
                    icon = candidate

            plugins.append(
                Plugin(
                    group=group_dir.name,
                    folder=plugin_dir.name,
                    name=name,
                    description=description,
                    icon=icon,
                    disabled=_is_disabled(manifest.get("disabled")),
                )
            )
    return plugins


def get_catalog(root: Path = PLUGINS_ROOT) -> dict[str, list[dict]]:
    """返回前端需要的分组与插件数据；禁用的插件不展示，全部禁用的分组也不展示。"""
    plugins = [plugin for plugin in scan_plugins(root) if not plugin.disabled]

    groups = []
    for group_name in sorted({plugin.group for plugin in plugins}):
        groups.append(
            {
                "name": group_name,
                "count": sum(1 for plugin in plugins if plugin.group == group_name),
            }
        )

    return {
        "groups": groups,
        "plugins": [plugin.as_dict for plugin in plugins],
    }
