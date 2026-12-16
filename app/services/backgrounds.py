"""AI 背景：用图像模型按预设风格生成海报底图。

生成的图片直接随接口返回，由前端记在浏览器里复用。服务端不保存任何必需的状态：
内存里留一张、磁盘可写时再落盘一份，都只是为了少生成几次，
所以部署在代码目录只读、实例随时会被回收的 Serverless 平台上也能正常工作。
"""

import asyncio
import base64
import io
import tempfile
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from ..config import settings
from ..errors import ServiceError
from ..schemas import BackgroundResult, BackgroundStyle, BackgroundStyles
from . import qwen

POSTER_SIZE = "1080*1920"
POSTER_PX = (1080, 1920)
JPEG_QUALITY = 92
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


def _file_number(path: Path) -> int:
    try:
        return int(path.stem)
    except ValueError:
        return 0


class BackgroundStore:
    """每种风格最近生成的一张背景。

    始终有一份在内存里；目录可写时再往磁盘写一份，服务重启后还能接着用。
    目录只读或不存在都没关系，探测失败就只在内存里缓存。
    """

    def __init__(self, directory: Path | None) -> None:
        self._directory = directory
        self._latest: dict[str, bytes] = {}
        self._next_index: dict[str, int] = {}
        self._writable = False
        if directory is not None:
            self._load_disk()

    @property
    def writable(self) -> bool:
        return self._writable

    def _load_disk(self) -> None:
        directory = self._directory
        assert directory is not None
        for style in STYLES:
            try:
                files = sorted((directory / style.id).glob("*.jpg"))
                data = files[-1].read_bytes() if files else b""
            except OSError:
                continue
            if data:
                self._latest[style.id] = data
                self._next_index[style.id] = _file_number(files[-1]) + 1

        # 真正写一次再删掉才知道能不能写：只读文件系统上，只看权限位可能仍然显示可写
        try:
            directory.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=directory) as probe:
                probe.write(b"ok")
        except OSError:
            return
        self._writable = True

    def latest(self, style_id: str) -> bytes | None:
        return self._latest.get(style_id)

    def add(self, style_id: str, data: bytes) -> None:
        self._latest[style_id] = data
        index = self._next_index.get(style_id, 1)
        self._next_index[style_id] = index + 1
        if not self._writable:
            return
        try:
            style_dir = self._directory / style_id
            style_dir.mkdir(parents=True, exist_ok=True)
            (style_dir / f"{index:03d}.jpg").write_bytes(data)
        except OSError:
            # 写不进去就只留在内存里，不影响使用
            self._writable = False


_store: BackgroundStore | None = None


def store() -> BackgroundStore:
    """整个进程共用的一份缓存，第一次用到时创建。"""
    global _store
    if _store is None:
        _store = BackgroundStore(settings.backgrounds_dir)
    return _store


def cache_mode() -> str:
    """"disk" 表示内存和磁盘都有缓存，"memory" 表示只在内存里（目录不可写时）。"""
    return "disk" if store().writable else "memory"


def _data_url(data: bytes) -> str:
    return "data:image/jpeg;base64," + base64.b64encode(data).decode("ascii")


def list_styles() -> BackgroundStyles:
    return BackgroundStyles(
        available=bool(settings.api_key),
        styles=[
            BackgroundStyle(id=style.id, name=style.name, accent=style.accent)
            for style in STYLES
        ],
    )


async def get_or_generate(style_id: str, refresh: bool) -> BackgroundResult:
    style = STYLES_BY_ID.get(style_id)
    if style is None:
        raise ServiceError("unknown_style", f"未知的背景风格：{style_id}", 400)

    cache = store()
    async with _locks[style_id]:
        cached = cache.latest(style_id)
        if cached is not None and not refresh:
            return BackgroundResult(image=_data_url(cached), generated=False)

        raw = await qwen.generate_image(
            [{"text": _LEAD + style.prompt + "。" + _TAIL}], POSTER_SIZE, NEGATIVE_PROMPT
        )
        try:
            image = Image.open(io.BytesIO(raw)).convert("RGB")
        except Exception as exc:  # noqa: BLE001 - PIL 抛出的异常类型很多
            raise ServiceError("bad_image", "模型返回的图片无法打开，请重试", 502) from exc
        if image.size != POSTER_PX:
            image = image.resize(POSTER_PX, Image.Resampling.LANCZOS)

        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=JPEG_QUALITY)
        data = buffer.getvalue()
        cache.add(style_id, data)
        return BackgroundResult(image=_data_url(data), generated=True)
