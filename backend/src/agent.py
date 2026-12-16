import logging

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_core.messages.utils import count_tokens_approximately, trim_messages
from langchain_openai import ChatOpenAI

from .config import settings

LOGGER = logging.getLogger(__name__)

SYSTEM_PROMPT = "你是一位聊天机器人"

model = ChatOpenAI(
    model=settings.MODEL,
    base_url=settings.BASE_URL,
    api_key=settings.API_KEY,
    streaming=True,
)


def _to_langchain_messages(messages: list[dict]):
    result = [SystemMessage(content=SYSTEM_PROMPT)]
    for msg in messages:
        role = msg.get("role")
        content = msg.get("content", "")
        if role == "user":
            result.append(HumanMessage(content=content))
        elif role in ("ai", "assistant"):
            result.append(AIMessage(content=content))
    return result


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


async def stream_chat(messages: list[dict]):
    context = _trim_messages(_to_langchain_messages(messages))
    LOGGER.info("调用模型：上下文消息 %d 条", len(context))
    async for chunk in model.astream(context):
        content = chunk.content
        if isinstance(content, str):
            if content:
                yield content
        elif content:
            yield str(content)
