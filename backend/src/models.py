# 数据模型 —— 数据库表结构
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Integer, String
from sqlalchemy.orm import declarative_base

Base = declarative_base()


def utcnow() -> datetime:
    """带时区的 UTC 当前时间（SQLAlchemy 2.x 要求 timezone-aware）"""
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    email = Column(String(50), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    avatar = Column(
        String(255),
        default="https://api.dicebear.com/7.x/notionists/svg?seed=Annie",
        comment="头像URL",
    )
    create_time = Column(DateTime(timezone=True), default=utcnow)
