"""AI 文案：把课程信息交给文本模型，返回结构化的海报文案。"""

import json
import re

from ..config import settings
from ..errors import ServiceError
from ..schemas import CopyDraft, CourseInfo
from . import qwen

SYSTEM_PROMPT = """你是一名直播课程的海报文案策划。根据用户提供的课程信息，写出海报上的宣传文案。

规则：
1. 只能基于给定的信息进行提炼和改写，不得虚构讲师资历、头衔、数据、效果承诺，也不得编造课程里没有的内容。
2. 直播时间由海报单独展示，不要写进任何文案。
3. 只输出一个 JSON 对象，不要输出解释、Markdown 代码块或多余文字。格式：
{"headline": "主标题", "subtitle": "副标题", "highlights": ["亮点1", "亮点2", "亮点3"]}
4. headline：海报主标题，10 到 16 个汉字，不加书名号、引号、序号和句末标点，突出这门课最核心的价值。
5. subtitle：一句话副标题，15 到 30 个汉字，说明听这场直播能收获什么。
6. highlights：3 到 4 条课程亮点，每条 6 到 10 个汉字，以动词开头，每条只讲一个收获，不带序号和句末标点。
7. 语言面向职场人群，要具体、有信息量，避免空洞的口号和夸张的营销词。"""

# 版面有限，超出后海报会自动缩小字号，这里做硬性截断
MAX_HEADLINE = 24
MAX_SUBTITLE = 48
MAX_HIGHLIGHT = 24
MAX_HIGHLIGHTS = 4

_QUOTES = "“”\"‘’'「」『』《》〈〉[]【】"
_TAIL_PUNCT = "。，、；：！？.,;:!?)） "
_LEADING_NUM = re.compile(r"^\s*(?:\d+[.、．)）]|[(（]\d+[)）]|[①②③④⑤⑥⑦⑧⑨⑩]|[-*•·]|[一二三四五六七八九十]、)\s*")


def clean_text(value: object, limit: int) -> str:
    """去掉模型可能带上的引号、序号和句末标点，并限制长度。"""
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    text = text.strip(_QUOTES).strip()
    text = _LEADING_NUM.sub("", text)
    text = text.strip(_QUOTES).rstrip(_TAIL_PUNCT).strip()
    return text[:limit]


def parse_copy(content: str) -> CopyDraft:
    """解析模型返回的 JSON；容忍代码块包裹和字段名的小差异。"""
    text = content.strip()
    fenced = re.search(r"```(?:json)?\s*(.+?)```", text, flags=re.S)
    if fenced:
        text = fenced.group(1)
    data: object = None
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        braces = re.search(r"\{.*\}", text, flags=re.S)
        if braces:
            try:
                data = json.loads(braces.group(0))
            except json.JSONDecodeError:
                data = None
    if not isinstance(data, dict):
        raise ServiceError("bad_copy", "模型返回的文案格式不正确，请重新生成", 502, detail=content[:500])

    headline = clean_text(data.get("headline") or data.get("title"), MAX_HEADLINE)
    subtitle = clean_text(data.get("subtitle"), MAX_SUBTITLE)
    raw_highlights = data.get("highlights")
    if isinstance(raw_highlights, str):
        raw_highlights = [part for part in re.split(r"[\n;；|]", raw_highlights) if part.strip()]
    highlights: list[str] = []
    for item in raw_highlights if isinstance(raw_highlights, list) else []:
        cleaned = clean_text(item, MAX_HIGHLIGHT)
        if cleaned and cleaned not in highlights:
            highlights.append(cleaned)

    if not headline:
        raise ServiceError("bad_copy", "模型没有给出主标题，请重新生成", 502, detail=content[:500])
    return CopyDraft(headline=headline, subtitle=subtitle, highlights=highlights[:MAX_HIGHLIGHTS])


def build_user_prompt(info: CourseInfo) -> str:
    lines = []
    if info.courseTitle.strip():
        lines.append(f"【课程标题】{info.courseTitle.strip()}")
    if info.courseContent.strip():
        lines.append(f"【课程内容】{info.courseContent.strip()}")
    lecturer = " / ".join(
        part for part in (info.lecturerName.strip(), info.lecturerTitle.strip()) if part
    )
    if info.lecturerBio.strip():
        lecturer = " / ".join(part for part in (lecturer, info.lecturerBio.strip()) if part)
    if lecturer:
        lines.append(f"【讲师】{lecturer}")
    if info.extraRequest.strip():
        lines.append(f"【补充要求】{info.extraRequest.strip()}")
    lines.append("请根据以上信息输出海报文案的 JSON。")
    return "\n".join(lines)


async def generate_copy(info: CourseInfo) -> CopyDraft:
    payload = {
        "model": settings.text_model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_user_prompt(info)},
        ],
        "response_format": {"type": "json_object"},
        # 文案是短任务，关掉思考模式更快也更省
        "enable_thinking": False,
        "temperature": 0.8,
        "max_tokens": 800,
    }
    data = await qwen.post(settings.text_model, settings.chat_url, payload)
    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ServiceError("bad_copy", "模型没有返回内容，请重新生成", 502, detail=data) from exc
    return parse_copy(content)
