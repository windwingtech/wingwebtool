# -*- mode: python ; coding: utf-8 -*-
block_cipher = None

# 唯一程序启动入口，仅main.py
main_script = ['./app/main.py']
# 所有用到的py文件
pure_script  = [
      './app/registry.py',
      './app/i18n.py',
]
a = Analysis(
      scripts=main_script,
      pure=pure_script,
      pathex=['.'],
      binaries=[],
      datas=[],
      excludes=[],
      hiddenimports=[],
      hookspath=[],
      runtime_hooks=[],
      win_no_prefer_redirects=False,
      win_private_assemblies=False,
      cipher=block_cipher,
      noarchive=False,
      # debug_bootloader=False,  # Disable bootloader debugging
      # debug_imports=False    # Disable import debugging
)
pyz = PYZ(
      a.pure,
      a.zipped_data,
      cipher=block_cipher
)
exe = EXE(pyz,
      a.scripts,
      # a.binaries,
      # a.zipfiles,
      # a.datas,
      exclude_binaries=True,  # 减少二进制冗余
      name='wingwebtool-bin',
      debug=False,            # 关闭调试信息
      strip=False,             # Linux/macOS推荐开启，去除符号减小体积；Windows可设False
      upx=True,               # 启用UPX压缩，提前安装upx环境
      runtime_tmpdir=None,    # 禁止创建临时目录提示
      console=True,           # 保留终端控制台，需要后台/无窗口改为False
      icon=''
)

coll = COLLECT(
      exe,
      a.binaries,
      a.zipfiles,
      a.datas,
      strip=False,
      upx=True,
      upx_exclude=[],
      name='folder' # new folder in dist
)
