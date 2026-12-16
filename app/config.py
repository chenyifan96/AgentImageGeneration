"""运行配置。

每一项都可以用环境变量或项目根目录的 .env 覆盖，变量名见各字段的 validation_alias。
"""

from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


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
    host: str = Field(default="127.0.0.1", validation_alias="APP_HOST")
    port: int = Field(default=8000, validation_alias="APP_PORT")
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


settings = Settings()
