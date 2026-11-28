#!/usr/bin/env python3
import os
import sys
import shutil
import fnmatch
import subprocess
from pathlib import Path
import datetime

# =============== 打包配置 ===============
# 文件和目录配置
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
SPEC_FILES = {
    "onefile": os.path.join(ROOT_DIR, "build-onefile.spec"),
    "folder": os.path.join(ROOT_DIR, "build-folder.spec"),
}
SPEC_MODE = "onefile"
WORK_PATH = os.path.join(ROOT_DIR, "build")
DIST_PATH = os.path.join(ROOT_DIR, "dist")
LOG_LEVEL = "INFO" # "WARN"

# 要单独复制的文件列表：字符串或元组（源路径，目标路径, 适配系统列表(默认所有系统)）
COPY_FILES = [
]
# 要单独复制的目录列表：字符串或元组（源路径，目标路径, 不存在时是否告警（默认告警））
COPY_DIRS = [
    "static",
    "plugins",
    "lang",
]
FILTER_DIRS = [
    "__pycache__",
]
FILTER_FILES = [
    "~*",
]
# ========================================

def parse_copy_rule(rule: str | tuple | list) -> tuple:
    """
    解析待复制文件或目录每一行3元组：（源路径、目标路径、是否需要复制）
    """
    if isinstance(rule, str):
        return (rule, rule, True)

    src_fn = rule[0]
    dst_fn = rule[1] if len(rule) > 1 else src_fn
    is_copy = True
    if len(rule) > 2:
        platforms = rule[2]
        if isinstance(platforms, str):
            platforms = (platforms,)
        if sys.platform not in platforms:
            is_copy = False
    return (src_fn, dst_fn, is_copy)

def __safe_copy_file(src_path: Path, dst_path: Path) -> bool:
    try:
        # 自动创建目标文件夹（不存在则创建，存在不报错）
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_path, dst_path)
        return True
    except Exception as e:
        print(f"❌ 复制文件: {src_path} -> {dst_path}, 错误: {e}")
        return False

def __custom_ignore(src, names):
    """
    自定义忽略规则：
    1. 过滤 FILTER_DIRS 中指定的目录名
    2. 过滤 FILTER_FILES 中指定通配符的文件
    """
    ignored = set()
    
    for name in names:
        # 检查是否是目录且在过滤列表中
        full_path = Path(src) / name
        if full_path.is_dir() and name in FILTER_DIRS:
            ignored.add(name)
        
        # 检查文件是否匹配过滤模式
        elif full_path.is_file():
            for pattern in FILTER_FILES:
                if fnmatch.fnmatch(name, pattern):
                    ignored.add(name)
                    break # 匹配到一个即可
                    
    return ignored

def __safe_copy_dir(src_path: Path, dst_path: Path) -> bool:
    """
    安全地复制目录（递归）。
    如果目标目录已存在，则先删除再复制，以确保内容完全同步。
    """
    try:
        if dst_path.exists():
            shutil.rmtree(dst_path)
        # 使用 ignore 参数传入自定义过滤函数
        shutil.copytree(
            src_path, 
            dst_path, 
            ignore=__custom_ignore
        )
        return True
    except Exception as e:
        print(f"❌ 复制目录: {src_path} -> {dst_path}, 错误: {e}")
        return False

def __safe_move_files(src_dir: Path, parent_dir: Path, remove_src: bool=True) -> bool:
    # 迭代将源目录中所有的文件和子目录都复制到目标目录下，可以删除源目录
    try:
        for item in os.listdir(src_dir):
            src_path = os.path.join(src_dir, item)
            dst_path = os.path.join(parent_dir, item)
            # 如果目标子目录或文件存在，则先删除
            if os.path.exists(dst_path):
                if os.path.isdir(dst_path):
                    shutil.rmtree(dst_path)
                else:
                    os.remove(dst_path)
            # 移动子目录或文件
            shutil.move(src_path, dst_path)
        # 删除已空的源目录
        if remove_src:
            os.rmdir(src_dir)
        return True
    except Exception as e:
        print(f"❌ 移动目录: {src_dir} -> {parent_dir}, 错误: {e}")
        return False

def build():
    # Execute PyInstaller packaging
    cmd = [sys.executable, "-m", "PyInstaller", SPEC_FILES[SPEC_MODE],
           "--workpath", WORK_PATH, "--distpath", DIST_PATH,
           "--log-level", LOG_LEVEL, "--noconfirm"]

    try:
        print(f"➡️ 开始打包可执行文件...")
        result = subprocess.run(cmd, check=True, capture_output=False, text=True)
        
        # 非单文件模式下，需要将 dist/folder/ 下的所有文件和子目录移动到 dist/ 下
        if SPEC_MODE == "folder":
            sub_folder = os.path.join(DIST_PATH, "folder")
            __safe_move_files(sub_folder, DIST_PATH)
    except subprocess.CalledProcessError as e:
        print(f"❌ Error: PyInstallerr打包失败: {e.stderr}")
        sys.exit(1)
    except FileNotFoundError:
        print("❌ Error: PyInstaller未找到, 请确认是否已安装，可执行`pip install pyinstaller`安装!")
        sys.exit(1)

    # 复制文件到`dist`目录下
    if COPY_FILES:
        print("➡️ 开始复制文件...")
        for file_name in COPY_FILES:
            src_fn, dst_fn, is_copy = parse_copy_rule(file_name)
            if not is_copy:
                continue

            src_path = Path(ROOT_DIR) / src_fn
            if not src_path.exists():
                print(f"  ❌ 文件不存在: {src_path}")
                continue
            dst_path = Path(DIST_PATH) / dst_fn
            __safe_copy_file(src_path, dst_path)
            print(f"  {src_path}")

    # 复制目录到`dist`目录下
    if COPY_DIRS:
        print("➡️ 开始复制目录...")
        for dir_name in COPY_DIRS:
            src_dn, dst_dn, is_copy = parse_copy_rule(dir_name)
            if not is_copy:
                continue

            src_path = Path(ROOT_DIR) / src_dn
            if not src_path.exists():
                print(f"  ❌ 目录不存在: {src_path}")
                continue
            dst_path = Path(DIST_PATH) / dst_dn
            __safe_copy_dir(src_path, dst_path)
            print(f"  {src_path}")

    print("✅ 程序打包完成，所有文件存放在 'dist' 目录下。")


if __name__ == "__main__":
    if len(sys.argv) == 1:
        build()
        exit(0)
    else:
        print("""Usage: pyinstaller-build.py [-h]

打包成可执行文件，所以目标文件存放在 'dist' 目录下。
""")
