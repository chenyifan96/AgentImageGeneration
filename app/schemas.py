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
    # JPEG 图片的 data URL。图片直接放在响应里，不依赖某一台服务器上的文件
    image: str
    generated: bool


class BackgroundStyle(BaseModel):
    id: str
    name: str
    accent: str


class BackgroundStyles(BaseModel):
    available: bool
    styles: list[BackgroundStyle]


class Credentials(BaseModel):
    """注册和登录共用的表单。"""

    username: str = Field(min_length=1, max_length=20)
    password: str = Field(min_length=1, max_length=72)


class AuthSession(BaseModel):
    """登录/注册成功后下发：签名令牌 + 用户名。"""

    token: str
    username: str
