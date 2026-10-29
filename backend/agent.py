import os

from dotenv import load_dotenv
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

load_dotenv()

MODEL = os.getenv("MODEL")
BASE_URL = os.getenv("BASE_URL")
API_KEY = os.getenv("DASHSCOPE_API_KEY") or os.getenv("OPENAI_API_KEY")

if not MODEL:
    raise RuntimeError("缺少环境变量 MODEL，请在 .env 中配置")
if not API_KEY:
    raise RuntimeError("缺少 API Key，请设置 DASHSCOPE_API_KEY 或 OPENAI_API_KEY")

SYSTEM_PROMPT = "你是一个有用的企业ai助手。"

# DashScope 的 OpenAI 兼容接口，MODEL / BASE_URL 配置见 .env
model = ChatOpenAI(
    model=MODEL,
    base_url=BASE_URL or None,
    api_key=API_KEY,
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


def chat_with_agent_stream(messages: list[dict]):
    for chunk in model.stream(_to_langchain_messages(messages)):
        content = chunk.content
        if isinstance(content, str):
            if content:
                yield content
        elif content:
            yield str(content)


if __name__ == "__main__":
    for chunk in chat_with_agent_stream([{"role": "user", "content": "你好"}]):
        print(chunk, end="", flush=True)
