"""AI 背景：用图像模型按预设风格生成海报底图，按风格缓存复用，避免重复等待和计费。"""

import asyncio
import io
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from ..config import settings
from ..errors import ServiceError
from ..schemas import BackgroundResult, BackgroundStyle, BackgroundStyles
from . import qwen

POSTER_SIZE = "1080*1920"
POSTER_PX = (1080, 1920)
NEGATIVE_PROMPT = "文字, 字母, 数字, 人脸, 人像, 人物, 二维码, logo, 水印, 杂乱纹理, 高对比花纹"

_LEAD = "竖版直播海报背景底图，9:16 竖构图。"
_TAIL = (
    "画面上方 60% 区域干净留白、简洁，装饰元素集中在四角与底部边缘，中部不要有醒目的物体。"
    "画面中不要出现任何文字。"
)


@dataclass(frozen=True)
class Style:
    id: str
    name: str
    accent: str  # 强调色，前端用它给按钮和文字配色
    prompt: str  # 画面描述，不含构图和留白要求


# 五种风格都偏深色，这样白色文字在任何一张背景上都可读
STYLES: list[Style] = [
    Style(
        "biz-blue", "商务蓝", "#FFB020",
        "深蓝色商务科技风渐变背景，从深海军蓝过渡到亮蓝，柔和光晕、抽象几何线条与细密光点，大气简洁",
    ),
    Style(
        "tech-purple", "科技紫", "#22D3EE",
        "深紫色科技感渐变背景，从深紫过渡到蓝紫，发光粒子、抽象光线与几何网格，现代有未来感",
    ),
    Style(
        "warm-orange", "活力橙", "#FFE066",
        "深橙色暖调渐变背景，从深红棕过渡到亮橙，柔和光斑与流动的抽象曲线，热情有活力",
    ),
    Style(
        "festive-red", "喜庆红", "#FFD166",
        "深红色喜庆风格渐变背景，从暗红过渡到正红，金色光晕、飘带与抽象烟花线条，热烈隆重",
    ),
    Style(
        "fresh-teal", "清新青绿", "#A7F3D0",
        "深青绿色渐变背景，从墨绿过渡到青蓝，柔和光晕与抽象叶片光影，清新自然",
    ),
]
STYLES_BY_ID = {style.id: style for style in STYLES}

# 同一风格同时只生成一张
_locks: dict[str, asyncio.Lock] = {style.id: asyncio.Lock() for style in STYLES}


def _style_dir(style_id: str) -> Path:
    return settings.backgrounds_dir / style_id


def _cached(style_id: str) -> list[Path]:
    directory = _style_dir(style_id)
    if not directory.is_dir():
        return []
    return sorted(p for p in directory.glob("*.jpg"))


def _url(style_id: str, path: Path) -> str:
    return f"/api/backgrounds/{style_id}/{path.name}"


async def list_styles() -> BackgroundStyles:
    styles = []
    for style in STYLES:
        cached = _cached(style.id)
        styles.append(
            BackgroundStyle(
                id=style.id,
                name=style.name,
                accent=style.accent,
                count=len(cached),
                latestUrl=_url(style.id, cached[-1]) if cached else None,
            )
        )
    return BackgroundStyles(available=bool(settings.api_key), styles=styles)


async def get_or_generate(style_id: str, refresh: bool) -> BackgroundResult:
    style = STYLES_BY_ID.get(style_id)
    if style is None:
        raise ServiceError("unknown_style", f"未知的背景风格：{style_id}", 400)

    async with _locks[style_id]:
        cached = _cached(style_id)
        if cached and not refresh:
            return BackgroundResult(
                url=_url(style_id, cached[-1]), index=len(cached), generated=False
            )

        raw = await qwen.generate_image(
            [{"text": _LEAD + style.prompt + "。" + _TAIL}], POSTER_SIZE, NEGATIVE_PROMPT
        )
        try:
            image = Image.open(io.BytesIO(raw)).convert("RGB")
        except Exception as exc:  # noqa: BLE001 - PIL 抛出的异常类型很多
            raise ServiceError("bad_image", "模型返回的图片无法打开，请重试", 502) from exc
        if image.size != POSTER_PX:
            image = image.resize(POSTER_PX, Image.Resampling.LANCZOS)

        directory = _style_dir(style_id)
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{len(cached) + 1:03d}.jpg"
        image.save(path, "JPEG", quality=92)
        return BackgroundResult(
            url=_url(style_id, path), index=len(cached) + 1, generated=True
        )
