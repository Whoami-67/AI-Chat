import json
import logging
from collections.abc import AsyncIterator

import anyio
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from ..auth import CurrentUserDep
from ..schemas import ChatRequest
from ..session_store import (
    RedisDep,
    append_message,
    delete_store_session,
    ensure_session,
    get_history,
    list_store_sessions,
)
from ..config import settings

LOGGER = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.get("/sessions")
async def get_sessions(current_user: CurrentUserDep, redis: RedisDep):
    """当前登录用户的会话列表（按最后活跃时间倒序）"""
    return {"sessions": await list_store_sessions(redis, current_user.id)}


@router.get("/sessions/{session_id}/messages")
async def get_session_messages(
    session_id: str,
    current_user: CurrentUserDep,
    redis: RedisDep,
):
    """读取某会话的历史消息；key 含当前用户 id，访问他人会话只会得到空列表"""
    session_id = session_id.strip()[: settings.MAX_SESSION_ID_LEN]
    return {
        "session_id": session_id,
        "messages": await get_history(redis, current_user.id, session_id),
    }


@router.delete("/sessions/{session_id}")
async def remove_session(
    session_id: str,
    current_user: CurrentUserDep,
    redis: RedisDep,
):
    session_id = session_id.strip()[: settings.MAX_SESSION_ID_LEN]
    await delete_store_session(redis, current_user.id, session_id)
    try:
        from ..agent import delete_thread, thread_id_for

        await delete_thread(thread_id_for(current_user.id, session_id))
    except Exception:
        LOGGER.exception(
            "删除图快照失败 user_id=%s session_id=%s", current_user.id, session_id
        )
    LOGGER.info("删除会话 user_id=%s session_id=%s", current_user.id, session_id)
    return {"ok": True}


@router.post("")
async def generate_response(
    request: ChatRequest,
    current_user: CurrentUserDep,
    redis: RedisDep,
):
    """流式对话：历史存 Redis，key 含当前登录用户 id，彼此会话互相隔离"""
    user_id = current_user.id
    session_id = (request.session_id or "default").strip()[
        : settings.MAX_SESSION_ID_LEN
    ] or "default"
    user_text = request.message
    LOGGER.info("收到对话请求 user_id=%s session_id=%s", user_id, session_id)

    await ensure_session(redis, user_id, session_id)

    async def event_stream() -> AsyncIterator[str]:
        answer: list[str] = []
        try:
            # 延迟导入：模型相关环境变量缺失时不影响登录注册等其它接口启动
            from ..agent import stream_chat, thread_id_for

            # 历史消息由 LangGraph checkpointer(db0) 按 thread_id 恢复，只需传本轮新消息
            thread_id = thread_id_for(user_id, session_id)
            async for chunk in stream_chat(user_text, thread_id):
                if not chunk:
                    continue
                answer.append(chunk)
                yield _sse("chunk", {"content": chunk})
        except Exception as e:
            LOGGER.exception("对话生成失败 user_id=%s session_id=%s", user_id, session_id)
            yield _sse("error", {"message": str(e)})
            return
        finally:
            if answer:
                # 客户端断开时流任务会被取消，屏蔽取消确保半截回答能写进 Redis
                with anyio.CancelScope(shield=True):
                    await append_message(redis, user_id, session_id, "user", user_text)
                    await append_message(
                        redis, user_id, session_id, "assistant", "".join(answer)
                    )
                LOGGER.info(
                    "对话已保存 user_id=%s session_id=%s answer_len=%d",
                    user_id,
                    session_id,
                    len("".join(answer)),
                )

        yield _sse("done", {})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
