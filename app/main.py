"""FastAPI 应用：/api/* 接口 + 托管前端静态文件。"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import api
from .config import settings
from .errors import register_exception_handlers
from .services import backgrounds

PREFIX = "[启动]"


def report_settings() -> None:
    """把关键配置打到启动日志里，部署后看一眼日志就能确认环境对不对。"""
    lines = [
        f"监听 {settings.bind_host}:{settings.bind_port}",
        "API Key：已配置"
        if settings.api_key
        else "API Key：未配置，AI 文案、AI 背景和照片去背景都不可用",
        "背景缓存：内存 + 磁盘"
        if backgrounds.store().writable
        else "背景缓存：仅内存（目录不可写）",
        "账号体系：已启用（PostgreSQL）"
        if settings.auth_enabled
        else "账号体系：未配置 DATABASE_URL，已关闭（AI 接口无需登录）",
        "前端：已构建" if (settings.web_dist / "index.html").is_file() else "前端：未构建，只提供 /api 接口",
    ]
    print("\n".join(f"{PREFIX} {line}" for line in lines), flush=True)


@asynccontextmanager
async def lifespan(_: FastAPI):
    report_settings()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="直播预告图生成器", lifespan=lifespan, docs_url=None, redoc_url=None)
    register_exception_handlers(app)

    # 开发时前端跑在 Vite 的 5173 端口，通过 /api 代理访问后端
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(api.router)

    # 前端构建产物由 build.sh 生成；运行过程中不再往磁盘写任何东西
    if (settings.web_dist / "index.html").is_file():
        app.mount("/", StaticFiles(directory=settings.web_dist, html=True), name="web")
    else:

        @app.get("/")
        async def frontend_not_built() -> JSONResponse:
            return JSONResponse(
                {
                    "message": "前端还没有构建。",
                    "dev": "cd web && npm install && npm run dev（开发模式，访问 http://localhost:5173）",
                    "build": "bash build.sh（构建前端，之后直接访问本地址）",
                }
            )

    return app


app = create_app()
