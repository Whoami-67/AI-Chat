# Redis 会话存储：一个会话两组 key（info hash + msg list）
# key 里带 user_id，天然把不同用户的会话隔离在各自的命名空间内
import json
import logging
import time
from typing import Annotated

from fastapi import Depends
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.messages.utils import count_tokens_approximately, trim_messages
from redis.asyncio import Redis

from .config import settings

LOGGER = logging.getLogger(__name__)

_redis_client: Redis | None = None


def get_redis() -> Redis:
    """全局复用同一个 Redis 客户端（内部自带连接池）；首次调用时才真正建连"""
    global _redis_client
    if _redis_client is None:
        _redis_client = Redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            # 通信协议版本
            protocol=2,
            max_connections=20,
        )
    return _redis_client


async def close_redis() -> None:
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


RedisDep = Annotated[Redis, Depends(get_redis)]


def _info_key(user_id: int, session_id: str) -> str:
    return f"chat:info:{user_id}:{session_id}"


def _msg_key(user_id: int, session_id: str) -> str:
    return f"chat:msg:{user_id}:{session_id}"


async def ensure_session(
    redis: Redis, user_id: int, session_id: str, title: str = "新对话"
) -> None:
    """首次发言时建会话信息；已存在则刷新 last_active，并给 info key 续期"""
    info_key = _info_key(user_id, session_id)
    now = str(time.time())
    if await redis.exists(info_key):
        await redis.hset(info_key, "last_active", now)
    else:
        fields = {
            "session_id": session_id,
            "user_id": str(user_id),
            "title": title,
            "create_time": now,
            "last_active": now,
        }
        for field, value in fields.items():
            await redis.hset(info_key, field, value)
    await redis.expire(info_key, settings.SESSION_EXPIRE_SECONDS)


async def _trim_stored_messages(redis: Redis, msg_key: str) -> None:
    """按上下文同样的 token 预算裁剪存储列表，只保留最近会作为上下文的部分"""
    raw = await redis.lrange(msg_key, 0, -1)
    messages = []
    for item in raw:
        try:
            msg = json.loads(item)
        except json.JSONDecodeError:
            continue
        role = msg.get("role")
        content = msg.get("content", "")
        if role == "user":
            messages.append(HumanMessage(content=content))
        elif role in ("ai", "assistant"):
            messages.append(AIMessage(content=content))
    kept = trim_messages(
        messages,
        max_tokens=settings.MAX_CONTEXT_TOKENS,
        strategy="last",
        token_counter=count_tokens_approximately,
        start_on="human",
    )
    # 单条消息本身超预算时 trim 结果为空，仍保留最新一条，避免整段会话被清空
    keep_count = len(kept) or 1
    if keep_count < len(raw):
        LOGGER.info("会话存储裁剪 key=%s 保留 %d/%d 条", msg_key, keep_count, len(raw))
        await redis.ltrim(msg_key, -keep_count, -1)


async def append_message(
    redis: Redis, user_id: int, session_id: str, role: str, content: str
) -> None:
    """向会话消息列表尾部追加一条消息，按上下文预算裁剪，并刷新两个 key 的过期时间"""
    payload = json.dumps(
        {"role": role, "content": content, "time": str(time.time())},
        ensure_ascii=False,
    )
    msg_key = _msg_key(user_id, session_id)
    await redis.rpush(msg_key, payload)
    await redis.expire(msg_key, settings.SESSION_EXPIRE_SECONDS)
    await _trim_stored_messages(redis, msg_key)

    info_key = _info_key(user_id, session_id)
    await redis.hset(info_key, "last_active", str(time.time()))
    await redis.expire(info_key, settings.SESSION_EXPIRE_SECONDS)


async def get_context_messages(
    redis: Redis, user_id: int, session_id: str, limit: int | None = None
) -> list[dict]:
    """读取会话历史拼成模型上下文；只保留 role/content，丢掉 time 等无用字段。
    存储侧已按 token 预算裁剪，这里默认读全量"""
    start = -limit if limit else 0
    raw = await redis.lrange(_msg_key(user_id, session_id), start, -1)
    messages: list[dict] = []
    for item in raw:
        try:
            msg = json.loads(item)
        except json.JSONDecodeError:
            continue
        messages.append(
            {"role": msg.get("role", ""), "content": msg.get("content", "")}
        )
    return messages


async def get_history(redis: Redis, user_id: int, session_id: str) -> list[dict]:
    """读取会话完整历史（含 time），供前端恢复对话"""
    raw = await redis.lrange(_msg_key(user_id, session_id), 0, -1)
    messages: list[dict] = []
    for item in raw:
        try:
            msg = json.loads(item)
        except json.JSONDecodeError:
            continue
        messages.append(
            {
                "role": msg.get("role", ""),
                "content": msg.get("content", ""),
                "time": msg.get("time", ""),
            }
        )
    return messages


async def list_store_sessions(redis: Redis, user_id: int) -> list[dict]:
    """列出当前用户的所有会话，按最后活跃时间倒序"""
    sessions: list[dict] = []
    async for key in redis.scan_iter(match=f"chat:info:{user_id}:*"):
        info = await redis.hgetall(key)
        if not info:
            continue
        sessions.append(
            {
                "session_id": info.get("session_id") or key.rsplit(":", 1)[-1],
                "title": info.get("title", "新对话"),
                "create_time": info.get("create_time", ""),
                "last_active": info.get("last_active", ""),
            }
        )
    sessions.sort(key=lambda s: float(s["last_active"] or 0), reverse=True)
    return sessions


async def delete_store_session(redis: Redis, user_id: int, session_id: str) -> None:
    """删除会话：info 与 msg 两个 key 一起删"""
    await redis.delete(_info_key(user_id, session_id), _msg_key(user_id, session_id))
