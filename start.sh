#!/usr/bin/env bash
# 一键启动直播预告图生成器。
# 首次运行会自动创建虚拟环境、安装依赖并构建前端；之后每次直接启动，访问 http://127.0.0.1:8000
set -euo pipefail
cd "$(dirname "$0")"

PYTHON=".venv/bin/python"

if [ ! -x "$PYTHON" ]; then
  echo "==> 创建 Python 虚拟环境"
  if command -v uv >/dev/null 2>&1; then
    uv venv --python 3.12 .venv
  else
    python3 -m venv .venv
  fi
fi

if ! "$PYTHON" -c "import fastapi, uvicorn, httpx, PIL, numpy, multipart, pydantic_settings" >/dev/null 2>&1; then
  echo "==> 安装后端依赖"
  if command -v uv >/dev/null 2>&1; then
    uv pip install --python "$PYTHON" -r requirements.txt
  else
    "$PYTHON" -m pip install -r requirements.txt
  fi
fi

if [ ! -f web/dist/index.html ]; then
  echo "==> 构建前端（需要 Node.js 20.19 或 22.12 以上）"
  (
    cd web
    npm install
    npm run build
  )
fi

if [ -z "${DASHSCOPE_TOKEN_PLAN_API_KEY:-}" ] && [ -z "${DASHSCOPE_API_KEY:-}" ] && [ ! -f .env ]; then
  echo
  echo "提示：还没有配置阿里云百炼的 API Key，AI 文案、AI 背景和照片去背景会不可用。"
  echo "      可以 export DASHSCOPE_TOKEN_PLAN_API_KEY=sk-xxx，或参考 .env.example 创建 .env。"
  echo
fi

exec "$PYTHON" main.py
