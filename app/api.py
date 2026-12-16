"""HTTP 接口。"""

from fastapi import APIRouter, UploadFile
from fastapi.responses import Response

from .config import settings
from .errors import ServiceError
from .schemas import (
    BackgroundRequest,
    BackgroundResult,
    BackgroundStyles,
    CopyDraft,
    CourseInfo,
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
    }


@router.post("/copy", response_model=CopyDraft)
async def generate_copy(info: CourseInfo) -> CopyDraft:
    if not (info.courseTitle.strip() or info.courseContent.strip()):
        raise ServiceError("empty_input", "请先填写课程标题或课程内容，再生成文案", 400)
    return await copywriting.generate_copy(info)


@router.get("/background/styles", response_model=BackgroundStyles)
async def background_styles() -> BackgroundStyles:
    return backgrounds.list_styles()


@router.post("/background/generate", response_model=BackgroundResult)
async def background_generate(request: BackgroundRequest) -> BackgroundResult:
    return await backgrounds.get_or_generate(request.styleId, request.refresh)


@router.post("/matte")
async def matte(file: UploadFile) -> Response:
    """上传讲师照片，返回去掉背景的 WebP 图片。"""
    result = await matting.cut_out(await file.read())
    return Response(content=result, media_type="image/webp", headers={"Cache-Control": "no-store"})
