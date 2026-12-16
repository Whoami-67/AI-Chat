# 应用配置 —— 优先读环境变量，其次读 backend/.env，最后使用默认值
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, ValidationError, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # JWT 签名密钥，不可硬编码明文弱口令
    SECRET_KEY: str = Field(min_length=32)
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7
    # 密码哈希（bcrypt）计算轮数，越高越安全、越慢
    BCRYPT_ROUNDS: int = 12

    # 大模型（OpenAI 兼容接口）：非敏感配置放这里，密钥 API_KEY 放 .env
    MODEL: str = "deepseek-flash"
    BASE_URL: str = "https://api.deepseek.com"
    # 密钥必须由 .env 提供；允许为空，缺失时由对话接口以 SSE error 返回
    API_KEY: str = ""

    # SQLite（异步驱动）
    DATABASE_URL: str = f"sqlite+aiosqlite:///{(BASE_DIR / 'ai.db').as_posix()}"
    SQL_ECHO: bool = False

    # Redis 业务会话层（给前端展示/恢复历史用），默认 db1，与 checkpointer 物理隔离
    REDIS_URL: str = "redis://127.0.0.1:6379/1"
    # LangGraph checkpointer（保存图运行快照，用于多轮对话断点恢复），默认 db0
    CHECKPOINT_REDIS_URL: str = "redis://127.0.0.1:6379/0"
    # 会话 7 天不活跃后自动过期
    SESSION_EXPIRE_SECONDS: int = 7 * 24 * 60 * 60
    # 每次发给大模型的历史消息 token 上限（滑动窗口，控制上下文长度与 token 成本）
    MAX_CONTEXT_TOKENS: int = 4000
    # session_id 最大长度，防止超长 key 撑爆 Redis
    MAX_SESSION_ID_LEN: int = 64

    # NoDecode：阻止 pydantic-settings 先按 JSON 解析，交给下面的校验器处理逗号分隔写法
    CORS_ORIGINS: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://localhost:4173",
    ]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _split_origins(cls, value):
        """支持 CORS_ORIGINS=http://a.com,http://b.com 的逗号分隔写法"""
        if not isinstance(value, str):
            return value
        value = value.strip()
        if value.startswith("["):
            return json.loads(value)
        return [item.strip() for item in value.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as exc:
        fields = ", ".join(str(err["loc"][0]).upper() for err in exc.errors())
        raise RuntimeError(
            f"配置缺失或非法：{fields}。请在 {BASE_DIR / '.env'} 中填写（参考 .env.example）"
        ) from exc


settings = get_settings()
