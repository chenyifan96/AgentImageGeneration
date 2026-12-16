#!/usr/bin/env bash
# 启动直播预告图生成器。
#
#   本地：直接运行 ./start.sh。第一次会自动调用 build.sh 准备环境，然后访问 http://127.0.0.1:8000
#   线上（字节 FaaS 这类 Serverless 平台）：
#       构建命令填  bash build.sh
#       启动命令填  ./start.sh
#   运行阶段的代码目录是只读的，这里不会再安装或构建任何东西，只负责把服务跑起来。
set -euo pipefail
cd "$(dirname "$0")"

PYTHON=".venv/bin/python"
DEPS="import fastapi, uvicorn, httpx, PIL, numpy, multipart, pydantic_settings"

# 当前目录能不能写入。用真正建一个文件来试，而不是只看权限位：
# 只读文件系统上，权限位可能仍然显示可写。
can_write() {
  (umask 077; : > .write-check) 2>/dev/null || return 1
  [ -f .write-check ] || return 1
  rm -f .write-check
}

# 找一个装好了依赖的 Python：优先用 .venv，其次是系统 Python（构建命令把依赖装进系统环境的情况）
find_python() {
  local candidate
  for candidate in "$PYTHON" python3.12 python3 python; do
    if { [ -x "$candidate" ] || command -v "$candidate" >/dev/null 2>&1; } && deps_ok "$candidate"; then
      PYTHON="$candidate"
      return 0
    fi
  done
  return 1
}

deps_ok() { "$1" -c "$DEPS" >/dev/null 2>&1; }

if can_write; then
  # ---------- 本地：缺什么补什么 ----------
  bash build.sh --if-needed

  if [ -z "${DASHSCOPE_TOKEN_PLAN_API_KEY:-}" ] && [ -z "${DASHSCOPE_API_KEY:-}" ] && [ ! -f .env ]; then
    echo
    echo "提示：还没有配置阿里云百炼的 API Key，AI 文案、AI 背景和照片去背景会不可用。"
    echo "      可以 export DASHSCOPE_TOKEN_PLAN_API_KEY=sk-xxx，或参考 .env.example 创建 .env。"
    echo
  fi
else
  # ---------- 线上：目录只读，依赖和前端必须已经在构建阶段准备好 ----------
  export PYTHONDONTWRITEBYTECODE=1
  # 平台按端口把请求转发进来，只监听 127.0.0.1 的话外部访问不到
  export APP_HOST="${APP_HOST:-0.0.0.0}"

  if ! find_python; then
    {
      echo "!! 依赖没有装好，而当前目录只读，无法在这里安装。"
      echo "   请把平台的“构建命令”设置为：bash build.sh"
    } >&2
    exit 1
  fi
  if [ ! -f web/dist/index.html ]; then
    {
      echo "!! 前端没有构建产物（web/dist/index.html 不存在）。"
      echo "   请把平台的“构建命令”设置为：bash build.sh"
    } >&2
    exit 1
  fi
fi

exec "$PYTHON" main.py
