import logging
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import (
    CurrentUserDep,
    create_access_token,
    hash_password,
    verify_password,
)
from ..database import SessionDep
from ..models import User
from ..schemas import Token, UserLogin, UserOut, UserRegister

LOGGER = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])


async def _authenticate(session: AsyncSession, username: str, password: str) -> str:
    result = await session.execute(select(User).where(User.username == username))
    user = result.scalars().first()
    if not user or not verify_password(password, user.hashed_password):
        LOGGER.warning("登录失败：用户名或密码错误 username=%s", username)
        raise HTTPException(
            status_code=401,
            detail="用户名或密码错误",
            headers={"WWW-Authenticate": "Bearer"},
        )
    LOGGER.info("登录成功 user_id=%s username=%s", user.id, user.username)
    return create_access_token({"sub": str(user.id)})


@router.post("/register", response_model=UserOut)
async def register(data: UserRegister, session: SessionDep):
    """注册：用户名 / 邮箱查重 → bcrypt 哈希 → 入库"""
    result = await session.execute(
        select(User).where(
            (User.username == data.username) | (User.email == data.email)
        )
    )
    if result.scalars().first():
        LOGGER.warning("注册失败：用户名或邮箱已被占用 username=%s", data.username)
        raise HTTPException(status_code=400, detail="用户名或邮箱已被占用")

    user = User(
        username=data.username,
        email=data.email,
        hashed_password=hash_password(data.password),
        # 按用户名生成唯一头像，避免所有用户共用同一张默认图
        avatar=f"https://api.dicebear.com/7.x/notionists/svg?seed={quote(data.username)}",
    )
    session.add(user)
    try:
        await session.commit()
        await session.refresh(user)
    except Exception:
        await session.rollback()
        LOGGER.exception("注册写库失败 username=%s", data.username)
        raise
    LOGGER.info("用户注册成功 user_id=%s username=%s", user.id, user.username)
    return user


@router.post("/login", response_model=Token)
async def login(data: UserLogin, session: SessionDep):
    """登录：校验密码 → 签发 JWT"""
    token = await _authenticate(session, data.username, data.password)
    return Token(access_token=token)


@router.post("/token", response_model=Token)
async def login_for_access_token(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    session: SessionDep,
):
    """OAuth2 表单登录，供 /docs 的 Authorize 按钮使用"""
    token = await _authenticate(session, form_data.username, form_data.password)
    return Token(access_token=token)


@router.get("/me", response_model=UserOut)
async def me(current_user: CurrentUserDep):
    """返回当前登录用户"""
    return current_user
