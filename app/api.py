"""HTTP 接口。"""

from fastapi import APIRouter, Depends, UploadFile
from fastapi.responses import Response

from . import auth
from .config import settings
from .errors import ServiceError
from .schemas import (
    AuthSession,
    BackgroundRequest,
    BackgroundResult,
    BackgroundStyles,
    CopyDraft,
    CourseInfo,
    Credentials,
)
from .services import backgrounds, copywriting, matting

router = APIRouter(prefix="/api")


@router.get("/health")
async def health() -> dict:
    """前端启动时用它判断 AI 功能是否可用，以及当前配置的模型。"""
    return {
        "status": "ok",
        "aiEnabled": bool(settings.api_key),
        "textModel": settings.text_model,
        "imageModel": settings.image_model,
        # 背景缓存位置：disk 或 memory。部署后可以用它确认只读目录下的退化是否正常
        "backgroundCache": backgrounds.cache_mode(),
        # 账号体系是否启用：false 时前端不展示登录页
        "authEnabled": settings.auth_enabled,
    }


@router.post("/auth/register", response_model=AuthSession)
async def auth_register(body: Credentials) -> AuthSession:
    if not auth.auth_enabled():
        raise ServiceError("auth_disabled", "未配置数据库（DATABASE_URL），账号功能不可用", 400)
    username = body.username.strip()
    await auth.register_user(username, body.password)
    return AuthSession(token=auth.create_token(username), username=username)


@router.post("/auth/login", response_model=AuthSession)
async def auth_login(body: Credentials) -> AuthSession:
    if not auth.auth_enabled():
        raise ServiceError("auth_disabled", "未配置数据库（DATABASE_URL），账号功能不可用", 400)
    username = body.username.strip()
    await auth.verify_credentials(username, body.password)
    return AuthSession(token=auth.create_token(username), username=username)


@router.get("/auth/me")
async def auth_me(username: str = Depends(auth.user_from_request)) -> dict:
    """用令牌换取用户名；令牌无效时由依赖抛 401。"""
    return {"username": username}


# 账号体系启用时，这三个要花钱/耗资源的接口必须登录；未启用时依赖直接放行
@router.post("/copy", response_model=CopyDraft, dependencies=[Depends(auth.user_from_request)])
async def generate_copy(info: CourseInfo) -> CopyDraft:
    if not (info.courseTitle.strip() or info.courseContent.strip()):
        raise ServiceError("empty_input", "请先填写课程标题或课程内容，再生成文案", 400)
    return await copywriting.generate_copy(info)


@router.get("/background/styles", response_model=BackgroundStyles)
async def background_styles() -> BackgroundStyles:
    return backgrounds.list_styles()


@router.post(
    "/background/generate",
    response_model=BackgroundResult,
    dependencies=[Depends(auth.user_from_request)],
)
async def background_generate(request: BackgroundRequest) -> BackgroundResult:
    return await backgrounds.get_or_generate(request.styleId, request.refresh)


@router.post("/matte", dependencies=[Depends(auth.user_from_request)])
async def matte(file: UploadFile) -> Response:
    """上传讲师照片，返回去掉背景的 WebP 图片。"""
    result = await matting.cut_out(await file.read())
    return Response(content=result, media_type="image/webp", headers={"Cache-Control": "no-store"})
