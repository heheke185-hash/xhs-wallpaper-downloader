#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/helper"

# 前置检查：确认 Python 3.10 及以上版本可用
if ! command -v python3 &>/dev/null; then
  echo "未找到 Python 3。请先安装 Python 3.10 或更高版本，可从 https://www.python.org 下载，或通过 Homebrew 执行 brew install python3 安装。"
  exit 1
fi
PY_OK=$(python3 -c 'import sys; print(sys.version_info >= (3, 10))')
if [ "$PY_OK" != "True" ]; then
  echo "当前 Python 3 版本过低，需要 3.10 或以上版本。请升级后再运行本脚本，可从 https://www.python.org 下载新版本，或通过 Homebrew 执行 brew install python3 升级。"
  exit 1
fi

echo "第一步 创建 Python 运行环境"
python3 -m venv .venv
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements.txt -q

echo "第二步 下载 AI 修复引擎"
if [ ! -f bin/realesrgan-ncnn-vulkan ]; then
  mkdir -p bin
  ZIP="$(mktemp -t realesrgan).zip"
  curl -L -o "$ZIP" \
    "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip"
  unzip -o -q "$ZIP" -d bin
  rm -f "$ZIP"
  chmod +x bin/realesrgan-ncnn-vulkan
  xattr -dr com.apple.quarantine bin 2>/dev/null || true
fi

echo "第三步 配置开机自启"
PLIST="$HOME/Library/LaunchAgents/com.xhs.wallpaper.helper.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.xhs.wallpaper.helper</string>
  <key>ProgramArguments</key><array>
    <string>$(pwd)/.venv/bin/python</string>
    <string>$(pwd)/server.py</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/xhs-wallpaper-helper.log</string>
  <key>StandardErrorPath</key><string>/tmp/xhs-wallpaper-helper.log</string>
</dict></plist>
EOF
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"

sleep 2
if curl -s http://127.0.0.1:23987/health | grep -q '"ok"'; then
  echo "安装完成，小助手已在后台运行"
else
  echo "安装完成，但小助手未能启动，日志见 /tmp/xhs-wallpaper-helper.log"
  exit 1
fi
