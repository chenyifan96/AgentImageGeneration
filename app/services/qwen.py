"""阿里云百炼（通义千问）接口封装：鉴权、超时、错误翻译。"""

import base64
from typing import Any

import httpx

from ..config import settings
from ..errors import ServiceError

# 图像生成单张十几秒。超时时间跟着配置走（默认 50 秒，略短于部署平台的 60 秒请求超时）
_TIMEOUT = httpx.Timeout(settings.upstream_timeout, connect=15.0)

_KNOWN_MESSAGES = {
    "AllocationQuota.FreeTierOnly": (
        "百炼账号额度不足：免费额度已用完，请在控制台充值，或关闭“仅使用免费额度”模式"
    ),
    "insufficient_quota": "百炼账号额度不足：请检查余额或 Token Plan 是否用完",
    "InvalidApiKey": "API Key 无效，请检查环境变量 DASHSCOPE_TOKEN_PLAN_API_KEY",
    "invalid_api_key": "API Key 无效，请检查环境变量 DASHSCOPE_TOKEN_PLAN_API_KEY",
    "model_not_found": "模型不存在或当前账号无权访问，请检查模型名配置",
}


def _upstream_error(resp: httpx.Response, model: str) -> ServiceError:
    """把上游错误体翻译成给使用者看的中文说明。"""
    code, message, status = "", "", resp.status_code
    try:
        body: Any = resp.json()
    except ValueError:
        body = None
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict):  # OpenAI 兼容接口的错误结构
            code = str(err.get("code") or err.get("type") or "")
            message = str(err.get("message") or "")
        else:  # DashScope 原生接口的错误结构
            code = str(body.get("code") or "")
            message = str(body.get("message") or "")

    lowered = code.lower()
    if status == 429 or "throttle" in lowered or "rate" in lowered:
        text = "调用过于频繁（图像模型每分钟限 5 次），请稍等几秒再试"
    elif "model not exist" in message.lower():
        text = _KNOWN_MESSAGES["model_not_found"]
    else:
        text = _KNOWN_MESSAGES.get(code) or f"模型服务返回错误：{message or code or resp.text[:200]}"

    out_status = status if status in (401, 403, 429) else 502
    return ServiceError(
        f"upstream_{code or status}", f"{text}（模型：{model}）", out_status, detail=body
    )


async def post(model: str, url: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not settings.api_key:
        raise ServiceError(
            "missing_api_key",
            "尚未配置 API Key：请设置环境变量 DASHSCOPE_TOKEN_PLAN_API_KEY 后重启服务",
            503,
        )
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {settings.api_key}"},
                json=payload,
            )
    except httpx.TimeoutException as exc:
        raise ServiceError("upstream_timeout", "模型服务响应超时，请稍后重试", 504, detail=str(exc)) from exc
    except httpx.RequestError as exc:
        raise ServiceError(
            "upstream_unreachable",
            f"无法连接模型服务，请检查网络（{settings.base_url}）",
            502,
            detail=str(exc),
        ) from exc
    if resp.status_code != 200:
        raise _upstream_error(resp, model)
    try:
        return resp.json()
    except ValueError as exc:
        raise ServiceError("upstream_bad_response", "模型服务返回了无法解析的内容", 502) from exc


async def generate_image(
    content: list[dict[str, str]], size: str, negative_prompt: str | None = None
) -> bytes:
    """调用图像模型（文生图或图像编辑），返回 PNG 字节。

    content 是消息内容数组：只放 {"text": ...} 是文生图，再加上 {"image": data_url} 是图像编辑。
    size 用星号分隔，如 "1080*1920"。
    """
    parameters: dict[str, Any] = {
        "size": size,
        "response_format": "b64_json",
        "prompt_extend": False,
        "n": 1,
    }
    if negative_prompt:
        parameters["negative_prompt"] = negative_prompt
    data = await post(
        settings.image_model,
        settings.image_url,
        {
            "model": settings.image_model,
            "input": {"messages": [{"role": "user", "content": content}]},
            "parameters": parameters,
        },
    )
    try:
        item = data["output"]["choices"][0]["message"]["content"][0]
        image = item["image"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ServiceError("empty_image", "模型没有返回图片，请重试", 502, detail=data) from exc

    if image.startswith("http"):
        # 服务端没有按 b64_json 返回时，退化为下载临时链接
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(image)
        except httpx.RequestError as exc:
            raise ServiceError("image_download_failed", "下载生成结果失败，请重试", 502, detail=str(exc)) from exc
        if resp.status_code != 200:
            raise ServiceError("image_download_failed", "下载生成结果失败，请重试", 502)
        return resp.content
    b64 = image.split(",", 1)[1] if image.startswith("data:") else image
    try:
        return base64.b64decode(b64)
    except ValueError as exc:
        raise ServiceError("empty_image", "模型返回的图片数据无法解码，请重试", 502) from exc
