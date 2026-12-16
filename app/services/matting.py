"""讲师照片去背景。

图像模型不直接输出透明通道，所以分两步：先让它把照片背景换成纯绿色、人物保持原样，
再按"离纯绿有多远"算出每个像素的透明度。第二步只是颜色计算，不依赖任何本地模型。
"""

import base64
import io
import math

import numpy as np
from PIL import Image, ImageOps

from ..errors import ServiceError
from . import qwen

PROMPT = (
    "把这张照片的背景替换成纯正的亮绿色（颜色 #00FF00）纯色背景，背景必须完全均匀，"
    "没有阴影、渐变、纹理和图案。只保留照片里的这个人，头发、衣服等所有细节都要完整保留。"
    "人物本身保持原样不变：不改变五官、表情、发型、姿势、衣着，人物在画面中的位置与大小也不变。"
)
NEGATIVE_PROMPT = "渐变背景, 阴影, 纹理, 棋盘格, 图案, 改变人物, 文字"

# 与纯绿的差距：小于 _T0 判为背景，大于 _T1 判为人物，中间是柔和的边缘
_T0, _T1 = 110.0, 220.0

_MAX_UPLOAD = 15 * 1024 * 1024
_INPUT_LONG_SIDE = 1280
_MIN_SIDE, _MAX_SIDE = 512, 2048
_MIN_AREA, _MAX_AREA = 512 * 512, 2048 * 2048


def fit_size(width: int, height: int) -> str:
    """把输出尺寸约束到接口允许的范围，并取整到 8 的倍数。"""
    scale = 1.0
    short = min(width, height)
    if short < _MIN_SIDE:
        scale = _MIN_SIDE / short
    area = width * height * scale * scale
    if area < _MIN_AREA:
        scale *= math.sqrt(_MIN_AREA / area)
    elif area > _MAX_AREA:
        scale *= math.sqrt(_MAX_AREA / area)
    long = max(width, height) * scale
    if long > _MAX_SIDE:
        scale *= _MAX_SIDE / long
    w = max(_MIN_SIDE, min(_MAX_SIDE, round(width * scale / 8) * 8))
    h = max(_MIN_SIDE, min(_MAX_SIDE, round(height * scale / 8) * 8))
    return f"{w}*{h}"


def key_out(image: Image.Image) -> Image.Image:
    """按颜色去掉纯绿背景，返回裁掉四周透明区域的 RGBA 图。"""
    rgb = np.asarray(image.convert("RGB"), dtype=np.float32)
    height = rgb.shape[0]
    # 取顶部和上半部左右两侧的像素估计背景色；人物一般在画面中下部，不会碰到这些位置
    border = np.concatenate(
        [
            rgb[:3].reshape(-1, 3),
            rgb[: height // 2, :3].reshape(-1, 3),
            rgb[: height // 2, -3:].reshape(-1, 3),
        ]
    )
    key = np.median(border, axis=0)
    key_excess = key[1] - max(key[0], key[2])
    if key_excess < 150:
        raise ServiceError(
            "matte_failed",
            "抠图失败：模型没有按要求输出纯色背景，请重试，或改用原图",
            502,
            detail={"keyColor": [round(float(v), 1) for v in key]},
        )

    # "绿度"：绿色通道比另外两个通道高出多少。纯绿背景最高，人物最低
    excess = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
    distance = (key_excess - excess) / key_excess * 255.0
    alpha = np.clip((distance - _T0) / (_T1 - _T0), 0.0, 1.0)
    coverage = float((alpha > 0.02).mean())
    if coverage < 0.02:
        raise ServiceError("matte_failed", "抠图失败：没有识别到人物，请换一张照片或改用原图", 502)

    # 边缘像素里混着背景的绿色：先按透明度把它减掉，再限制绿色不超过另外两个通道
    a3 = alpha[..., None]
    unmixed = np.clip((rgb - (1.0 - a3) * key) / np.maximum(a3, 0.05), 0, 255)
    soft = alpha < 0.999
    out = np.where(soft[..., None], unmixed, rgb)
    cap = np.maximum(out[..., 0], out[..., 2]) + 2
    out[..., 1] = np.where(soft, np.minimum(out[..., 1], cap), out[..., 1])
    out[alpha <= 0.02] = 0

    result = Image.fromarray(
        np.dstack([out, alpha * 255.0]).round().astype(np.uint8), "RGBA"
    )
    box = result.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    return result.crop(box) if box else result


async def cut_out(data: bytes) -> bytes:
    """输入上传的原始照片字节，输出去掉背景的 WebP 字节。"""
    if len(data) > _MAX_UPLOAD:
        raise ServiceError("file_too_large", "照片不能超过 15MB", 413)
    try:
        photo = Image.open(io.BytesIO(data))
        photo = ImageOps.exif_transpose(photo).convert("RGB")
    except Exception as exc:  # noqa: BLE001 - PIL 抛出的异常类型很多
        raise ServiceError("bad_image", "无法识别这张图片，请换 JPG 或 PNG 格式", 400) from exc

    photo.thumbnail((_INPUT_LONG_SIDE, _INPUT_LONG_SIDE), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    photo.save(buffer, "JPEG", quality=92)
    data_url = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()

    raw = await qwen.generate_image(
        [{"image": data_url}, {"text": PROMPT}],
        fit_size(*photo.size),
        NEGATIVE_PROMPT,
    )
    try:
        rendered = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        raise ServiceError("bad_image", "模型返回的图片无法打开，请重试", 502) from exc

    result = key_out(rendered)
    output = io.BytesIO()
    result.save(output, "WEBP", quality=92, method=4)
    return output.getvalue()
