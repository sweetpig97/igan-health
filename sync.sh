#!/bin/bash
# 从源文件重新生成发布包 index.html
set -e
cp ../igan-wechat/igan.html ./index.html
echo "✅ index.html 已更新 ($(wc -c < index.html) bytes)"