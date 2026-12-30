"""账号体系：PostgreSQL 存用户，PBKDF2 存密码，HMAC 签名令牌做登录态。

连接串走 DATABASE_URL 环境变量；没配置时认证整体关闭，前端直接进主界面，
AI 接口也不做登录校验。令牌是无状态的（服务端不存会话），到期时间由
AUTH_TOKEN_DAYS 控制，注销就是前端删掉令牌。
"""

import base64
import hashlib
import hmac
import re
import secrets
import time

import asyncpg
from fastapi import Request

from .config import settings
from .errors import ServiceError

_ITERATIONS = 120_000
_USERNAME_RE = re.compile(r"^[\w一-鿿.-]{2,20}$")

_pool: asyncpg.Pool | None = None


def auth_enabled() -> bool:
    return bool(settings.database_url)


def _secret() -> bytes:
    """令牌签名密钥。生产环境应显式配置 AUTH_SECRET；
    没配置时从 API Key 派生一个稳定密钥，保证本地重启后登录态不丢。"""
    if settings.auth_secret:
        return settings.auth_secret.encode()
    seed = f"poster-auth|{settings.api_key or 'local'}"
    return hashlib.sha256(seed.encode()).digest()


# ---------- 密码：PBKDF2-SHA256，不存明文 ----------


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), _ITERATIONS)
    return f"pbkdf2${_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iterations, salt, expected = stored.split("$")
        if scheme != "pbkdf2":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(iterations))
        return hmac.compare_digest(digest.hex(), expected)
    except (ValueError, TypeError):
        return False


# ---------- 登录令牌：b64(username).expires.signature ----------
# 用户名先进 Base64：HTTP 头只允许 ASCII，中文用户名裸放进头里会被弄坏


def _encode_name(username: str) -> str:
    return base64.urlsafe_b64encode(username.encode()).decode()


def create_token(username: str) -> str:
    expires = int(time.time()) + settings.auth_token_days * 86400
    payload = f"{_encode_name(username)}.{expires}"
    signature = hmac.new(_secret(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def verify_token(token: str) -> str | None:
    try:
        name_part, expires, signature = token.split(".")
        username = base64.urlsafe_b64decode(name_part.encode()).decode()
        if not username or int(expires) < time.time():
            return None
        expected = hmac.new(_secret(), f"{name_part}.{expires}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            return None
        return username
    except (ValueError, TypeError):
        return None


# ---------- 数据库 ----------


async def pool() -> asyncpg.Pool:
    """懒初始化连接池；首次连接时顺手建表。

    池子调得很小（min 0 / max 3）：FaaS 冷启动和并发都有限，够用就好。
    """
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(settings.database_url, min_size=0, max_size=3)
        async with _pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    username TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                )
                """
            )
    return _pool


def validate_username(username: str) -> None:
    if not _USERNAME_RE.match(username):
        raise ServiceError(
            "bad_username", "用户名需要 2–20 位，可用中文、字母、数字、下划线、点、短横线", 400
        )


def validate_password(password: str) -> None:
    if len(password) < 6:
        raise ServiceError("bad_password", "密码至少 6 位", 400)


async def register_user(username: str, password: str) -> None:
    validate_username(username)
    validate_password(password)
    conn = await pool()
    try:
        async with conn.acquire() as connection:
            await connection.execute(
                "INSERT INTO users (username, password_hash) VALUES ($1, $2)",
                username,
                hash_password(password),
            )
    except asyncpg.UniqueViolationError:
        raise ServiceError("username_taken", "这个用户名已经被注册了，换一个试试", 409) from None


async def verify_credentials(username: str, password: str) -> None:
    conn = await pool()
    async with conn.acquire() as connection:
        row = await connection.fetchrow("SELECT password_hash FROM users WHERE username = $1", username)
    # 用户不存在和密码错误给同一个提示，不泄露账号是否存在
    if row is None or not verify_password(password, row["password_hash"]):
        raise ServiceError("bad_credentials", "用户名或密码不对", 401)


async def user_from_request(request: Request) -> str:
    """FastAPI 依赖：从 Authorization: Bearer 里解析登录态。

    认证关闭时直接放行（返回占位用户名），AI 接口的行为和没有账号体系时一致。
    """
    if not auth_enabled():
        return "local"
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise ServiceError("unauthorized", "请先登录", 401)
    username = verify_token(header.removeprefix("Bearer ").strip())
    if username is None:
        raise ServiceError("token_expired", "登录已过期，请重新登录", 401)
    return username
