#!/bin/sh
set -eu

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) platform=darwin-arm64 ;;
  Linux-x86_64) platform=linux-x64 ;;
  Linux-aarch64) platform=linux-arm64 ;;
  *)
    echo "ssot 不支持 $(uname -s) $(uname -m)：只支持 macOS arm64、Linux x64 与 Linux arm64" >&2
    exit 1
    ;;
esac

bin="$HOME/.local/bin"
partial="$bin/.ssot.$$"
trap 'rm -f "$partial"' EXIT
mkdir -p "$bin"
curl -fL --retry 3 --progress-bar -o "$partial" "https://github.com/mouriya-s-lab/SSoT/releases/latest/download/ssot-$platform"
chmod 755 "$partial"
mv -f "$partial" "$bin/ssot"
"$bin/ssot" setup
