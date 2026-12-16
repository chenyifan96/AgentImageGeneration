"""FastAPI 应用：/api/* 接口 + 托管前端静态文件。"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import api
from .config import settings
from .errors import register_exception_handlers


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.backgrounds_dir.mkdir(parents=True, exist_ok=True)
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

    settings.backgrounds_dir.mkdir(parents=True, exist_ok=True)
    app.mount(
        "/api/backgrounds",
        StaticFiles(directory=settings.backgrounds_dir),
        name="backgrounds",
    )

    if settings.web_dist.is_dir():
        app.mount("/", StaticFiles(directory=settings.web_dist, html=True), name="web")
    else:

        @app.get("/")
        async def frontend_not_built() -> JSONResponse:
            return JSONResponse(
                {
                    "message": "前端还没有构建。",
                    "dev": "cd web && npm install && npm run dev（开发模式，访问 http://localhost:5173）",
                    "build": "cd web && npm install && npm run build（之后直接访问本地址）",
                }
            )

    return app


app = create_app()
