import asyncio
import logging
from typing import Annotated, TypedDict

from langchain_core.messages import (
    AIMessageChunk,
    AnyMessage,
    HumanMessage,
    SystemMessage,
)
from langchain_core.messages.utils import count_tokens_approximately, trim_messages
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.redis.aio import AsyncRedisSaver
from langgraph.graph import END, START, StateGraph, add_messages

from .config import settings

LOGGER = logging.getLogger(__name__)

SYSTEM_PROMPT = "你是一位聊天机器人"

model = ChatOpenAI(
    model=settings.MODEL,
    base_url=settings.BASE_URL,
    api_key=settings.API_KEY,
    streaming=True,
)


class AgentState(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]


def _trim_messages(messages):
    # 按 token 预算裁剪：保留最新的消息，超预算时从最早的历史开始丢
    return trim_messages(
        messages,
        max_tokens=settings.MAX_CONTEXT_TOKENS,
        # 保留末尾最新的消息、淘汰最早的历史
        strategy="last",
        # 粗略估算 token 数的函数
        token_counter=count_tokens_approximately,
        # 裁剪后保留下来的第一条必须是用户消息
        start_on="human",
        # 始终保留开头那条 SystemMessage 系统提示词，不参与淘汰（但它的 token 计入预算）
        include_system=True,
    )


async def _chat_node(state: AgentState):
    # 系统提示词只在调用模型时拼接，不写入图状态
    context = _trim_messages([SystemMessage(content=SYSTEM_PROMPT), *state["messages"]])
    LOGGER.info("调用模型：上下文消息 %d 条", len(context))
    response = await model.ainvoke(context)
    # 只返回本轮新增消息，add_messages reducer 会追加进历史状态
    return {"messages": [response]}


def _build_graph(checkpointer):
    builder = StateGraph(AgentState)
    builder.add_node("chat", _chat_node)
    builder.add_edge(START, "chat")
    builder.add_edge("chat", END)
    return builder.compile(checkpointer=checkpointer)


_graph = None
_checkpointer: AsyncRedisSaver | None = None
_init_lock = asyncio.Lock()


async def _get_graph():
    """懒加载 checkpointer 与编译后的图；重复调用复用同一个实例"""
    global _graph, _checkpointer
    if _graph is not None:
        return _graph
    async with _init_lock:
        if _graph is None:
            saver = AsyncRedisSaver(redis_url=settings.CHECKPOINT_REDIS_URL)
            try:
                # 幂等：在 Redis 里建索引与存储结构
                await saver.asetup()
            except Exception as exc:
                await saver.__aexit__(None, None, None)
                LOGGER.error(
                    "checkpointer 初始化失败（需要带 RediSearch/RedisJSON 模块的 Redis Stack）：%s",
                    exc,
                )
                raise
            _checkpointer = saver
            _graph = _build_graph(saver)
            LOGGER.info("LangGraph checkpointer 已就绪：%s", settings.CHECKPOINT_REDIS_URL)
    return _graph


async def close_checkpointer() -> None:
    global _graph, _checkpointer
    if _checkpointer is not None:
        await _checkpointer.__aexit__(None, None, None)
    _graph = None
    _checkpointer = None


async def delete_thread(thread_id: str) -> None:
    """删除某会话的图快照；checkpointer 尚未初始化时无需清理"""
    if _checkpointer is not None:
        await _checkpointer.adelete_thread(thread_id)


def thread_id_for(user_id: int, session_id: str) -> str:
    # 同一用户的同一会话对应同一个 thread_id，重启/换实例后都能恢复到旧快照
    return f"user-{user_id}-{session_id}"


async def stream_chat(user_text: str, thread_id: str):
    """只传本轮新消息，历史消息由 checkpointer + add_messages 自动接上"""
    graph = await _get_graph()
    config = {"configurable": {"thread_id": thread_id}}
    async for chunk, metadata in graph.astream(
        {"messages": [HumanMessage(content=user_text)]},
        config=config,
        stream_mode="messages",
    ):
        if metadata.get("langgraph_node") != "chat":
            continue
        if not isinstance(chunk, AIMessageChunk):
            continue
        content = chunk.content
        if isinstance(content, str):
            if content:
                yield content
        elif content:
            yield str(content)
