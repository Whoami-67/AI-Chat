import json
from collections import defaultdict
from collections.abc import Iterator

from dotenv import load_dotenv
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from agent import chat_with_agent_stream
from auth import require_api_token

load_dotenv()

router = APIRouter(prefix="/api")

# 进程内的会话历史（重启后清空），key 为 session_id
_sessions: dict[str, list[dict]] = defaultdict(list)
MAX_HISTORY = 40


class ChatRequest(BaseModel):
    # 兼容两种前端：React 前端发字符串 + session_id，Streamlit 前端发完整消息列表
    message: str | list[dict]
    session_id: str | None = None


def _sse(data: str) -> str:
    return f"data: {data}\n\n"


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/chat", dependencies=[Depends(require_api_token)])
async def generate_response(request: ChatRequest):
    if isinstance(request.message, list):
        # 前端自带完整历史
        history = list(request.message)
        if request.session_id:
            _sessions[request.session_id] = history
    else:
        # 前端只发最新一条，历史由后端维护
        session_id = request.session_id or "default"
        history = _sessions[session_id]
        history.append({"role": "user", "content": request.message})
        del history[:-MAX_HISTORY]

    def event_stream() -> Iterator[str]:
        answer: list[str] = []
        try:
            for chunk in chat_with_agent_stream(history):
                if not chunk:
                    continue
                answer.append(chunk)
                yield _sse(
                    json.dumps({"type": "chunk", "content": chunk}, ensure_ascii=False)
                )
        except Exception as e:
            yield _sse(json.dumps({"type": "error", "message": str(e)}, ensure_ascii=False))
        finally:
            if answer:
                history.append({"role": "ai", "content": "".join(answer)})

        yield _sse("[DONE]")

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
