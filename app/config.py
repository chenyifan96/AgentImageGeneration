"""运行配置。

每一项都可以用环境变量或项目根目录的 .env 覆盖，变量名见各字段的 validation_alias。
"""

import os
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent

LOCAL_HOST = "127.0.0.1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    # 阿里云百炼 API Key：优先读 DASHSCOPE_TOKEN_PLAN_API_KEY，其次 DASHSCOPE_API_KEY
    api_key: str = Field(
        default="",
        validation_alias=AliasChoices("DASHSCOPE_TOKEN_PLAN_API_KEY", "DASHSCOPE_API_KEY"),
    )
    base_url: str = Field(
        default="https://token-plan.maas.qianwenaiapi.com", validation_alias="QWEN_BASE_URL"
    )
    text_model: str = Field(default="qwen3.8-max", validation_alias="QWEN_TEXT_MODEL")
    image_model: str = Field(
        default="qwen-image-3.0-pro", validation_alias="QWEN_IMAGE_MODEL"
    )
    host: str = Field(default=LOCAL_HOST, validation_alias="APP_HOST")
    port: int = Field(default=8000, validation_alias="APP_PORT")
    # 等待阿里云模型接口的最长秒数。默认 50 秒，比部署平台的 60 秒请求超时短一点：
    # 模型太慢时由这里先超时，使用者能看到明确的提示，而不是被平台直接断开连接。
    upstream_timeout: float = Field(default=50.0, validation_alias="QWEN_TIMEOUT")
    data_dir: Path = Field(default=BASE_DIR / "data", validation_alias="APP_DATA_DIR")
    web_dist: Path = Field(
        default=BASE_DIR / "web" / "dist", validation_alias="APP_WEB_DIST"
    )

    @property
    def chat_url(self) -> str:
        """文本模型：OpenAI 兼容的对话接口。"""
        return f"{self.base_url.rstrip('/')}/compatible-mode/v1/chat/completions"

    @property
    def image_url(self) -> str:
        """图像模型：DashScope 原生同步接口。

        图像生成与编辑在这个地址上只有原生接口可用，OpenAI 兼容的 images/generations 会报错。
        """
        return (
            f"{self.base_url.rstrip('/')}/api/v1/services/aigc/multimodal-generation/generation"
        )

    @property
    def backgrounds_dir(self) -> Path:
        return self.data_dir / "backgrounds"

    @property
    def faas_port(self) -> int | None:
        """字节 FaaS 平台会通过 _FAAS_RUNTIME_PORT 告诉服务该监听哪个端口；不在平台上时为 None。"""
        value = os.environ.get("_FAAS_RUNTIME_PORT", "").strip()
        return int(value) if value.isdigit() else None

    @property
    def bind_host(self) -> str:
        """实际监听地址。

        本地默认只监听 127.0.0.1，外面访问不到；平台下发端口时必须监听 0.0.0.0，
        否则平台转发不到这个进程。显式配置过 APP_HOST 时以配置为准。
        """
        if self.faas_port is None or self.host != LOCAL_HOST:
            return self.host
        return "0.0.0.0"

    @property
    def bind_port(self) -> int:
        return self.faas_port or self.port


settings = Settings()
