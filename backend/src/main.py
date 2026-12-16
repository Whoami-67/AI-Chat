# FastAPI 应用入口（包内）
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import create_db_and_tables
from .routers import auth, chat
from .session_store import close_redis

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
LOGGER = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # 启动时自动建表；create_all 是幂等的
    await create_db_and_tables()
    LOGGER.info("应用启动完成，数据库表已就绪")
    try:
        yield
    finally:
        await close_redis()
        LOGGER.info("应用已关闭，Redis 连接已释放")


app = FastAPI(title="AI Chat API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    # 认证走 Authorization: Bearer，不依赖 Cookie，因此无需 credentials
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(chat.router)


@app.get("/")
async def health():
    return {"status": "OK"}
