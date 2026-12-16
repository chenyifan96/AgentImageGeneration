"""接口的请求与响应结构。"""

from pydantic import BaseModel, Field


class CourseInfo(BaseModel):
    """用户填写的课程信息，AI 文案的输入。"""

    courseTitle: str = ""
    courseContent: str = Field(default="", max_length=2000)
    lecturerName: str = Field(default="", max_length=40)
    lecturerTitle: str = Field(default="", max_length=60)
    lecturerBio: str = Field(default="", max_length=400)
    extraRequest: str = Field(default="", max_length=300)


class CopyDraft(BaseModel):
    """AI 生成的海报文案。"""

    headline: str
    subtitle: str
    highlights: list[str]


class BackgroundRequest(BaseModel):
    styleId: str
    # true 表示不使用缓存、重新生成一张
    refresh: bool = False


class BackgroundResult(BaseModel):
    url: str
    index: int
    generated: bool


class BackgroundStyle(BaseModel):
    id: str
    name: str
    accent: str
    count: int
    latestUrl: str | None = None


class BackgroundStyles(BaseModel):
    available: bool
    styles: list[BackgroundStyle]
