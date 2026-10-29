import hmac
import os

from dotenv import load_dotenv
from fastapi import Header, HTTPException

load_dotenv()

API_TOKEN = os.getenv("API_TOKEN", "")


async def require_api_token(
    authorization: str | None = Header(default=None),
) -> None:
    """校验 Authorization: Bearer <API_TOKEN>；未配置令牌时拒绝所有请求。"""
    if not API_TOKEN:
        raise HTTPException(status_code=503, detail="服务未配置访问令牌")

    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not hmac.compare_digest(token, API_TOKEN):
        raise HTTPException(status_code=401, detail="未授权")
