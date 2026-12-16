#!/usr/bin/env bash
# 构建脚本：把运行所需的东西都准备好，本身不启动服务。
#
#   本地：不用单独执行，./start.sh 第一次运行时会自动调用它。
#   线上（字节 FaaS 这类 Serverless 平台）：把平台的“构建命令”填成
#
#       bash build.sh
#
#   平台在构建阶段执行它，把 Python 依赖装进 .venv、把前端打包到 web/dist。
#   运行阶段的代码目录是只读的，所以这些都必须在构建阶段做完。
#
# 用法：
#   bash build.sh              确保 .venv、依赖、前端都是最新的
#   bash build.sh --if-needed  只补上缺少的部分（本地启动时用）
#
# 可选环境变量：
#   SKIP_WEB_BUILD=1  不构建前端，直接使用仓库里已有的 web/dist
set -euo pipefail
cd "$(dirname "$0")"

PYTHON=".venv/bin/python"
DEPS="import fastapi, uvicorn, httpx, PIL, numpy, multipart, pydantic_settings"

log() { echo "==> $*"; }

has_venv() { [ -x "$PYTHON" ]; }
web_built() { [ -f web/dist/index.html ]; }

deps_ok() { "$1" -c "$DEPS" >/dev/null 2>&1; }

create_venv() {
  log "创建 Python 虚拟环境（.venv）"
  if command -v uv >/dev/null 2>&1; then
    local base
    base="$(command -v python3.12 || command -v python3 || true)"
    if [ -n "$base" ]; then
      # 优先用系统里已有的 Python，不让 uv 另外下载一份：下载的文件在用户目录下，不一定能带到运行环境
      UV_PYTHON_DOWNLOADS=never uv venv --python "$base" .venv
    else
      # PATH 上没有 Python，只能让 uv 自己找或下载一个
      uv venv --python 3.12 .venv
    fi
  else
    { python3.12 -m venv .venv || python3 -m venv .venv; } 2>/dev/null || {
      echo "!! 无法创建虚拟环境：请先安装带 venv 模块的 Python 3.12。" >&2
      exit 1
    }
  fi
}

install_deps() {
  log "安装后端依赖"
  if command -v uv >/dev/null 2>&1; then
    # 把包完整复制进 .venv，而不是链接到 uv 的缓存目录：缓存目录不一定能带到运行环境
    UV_LINK_MODE=copy uv pip install --python "$PYTHON" -r requirements.txt
  else
    "$PYTHON" -m pip install -r requirements.txt
  fi
}

# Node.js 不可用或构建失败时的出路：用仓库里已经提交的 web/dist；没有就只能报错
use_committed_web() {
  if web_built; then
    log "使用仓库里已有的 web/dist"
    return 0
  fi
  {
    echo "!! 前端无法构建：$1"
    echo "   解决办法二选一："
    echo "   1) 给构建环境提供 Node.js 20.19（或 22.12）以上版本，然后重新部署；"
    echo "   2) 在本地构建后把产物提交进仓库，重新部署："
    echo "      cd web && npm ci && npm run build && cd .. && git add -f web/dist"
  } >&2
  exit 1
}

build_web() {
  if [ "${SKIP_WEB_BUILD:-}" = "1" ]; then
    use_committed_web "构建命令里设置了 SKIP_WEB_BUILD=1"
    return 0
  fi
  if ! command -v npm >/dev/null 2>&1; then
    use_committed_web "构建环境里没有 Node.js"
    return 0
  fi
  log "构建前端（Node.js $(node --version)）"
  if (cd web && npm ci --no-audit --no-fund && npm run build); then
    return 0
  fi
  use_committed_web "npm 构建失败，原因见上面的输出"
}

CHANGED=0
if [ "${1:-}" = "--if-needed" ]; then
  # 本地启动：缺什么补什么，什么都不缺就不输出任何内容
  if ! has_venv; then create_venv; CHANGED=1; fi
  if ! deps_ok "$PYTHON"; then install_deps; CHANGED=1; fi
  if ! web_built; then build_web; CHANGED=1; fi
else
  # 线上构建：每一步都确认一遍
  if ! has_venv; then create_venv; fi
  install_deps
  build_web
  CHANGED=1
fi

if [ "$CHANGED" = 1 ]; then log "构建完成"; fi
