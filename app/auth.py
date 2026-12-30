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
from collections.abc import Awaitable, Callable
from typing import TypeVar

import asyncpg
from fastapi import Request

from .config import settings
from .errors import ServiceError

T = TypeVar("T")

# 远端数据库会掐掉空闲超过 5 分钟的连接，撞上这些错误说明拿到的是死连接
_CONNECTION_ERRORS = (
    asyncpg.exceptions.PostgresConnectionError,
    asyncpg.exceptions.InterfaceError,
    ConnectionError,
)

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
    """懒初始化连接池；首次连接时确认 users 表存在。

    远端数据库常常禁止运行时建表，所以表由管理员提前建好（SQL 见 README）；
    应用启动只做检查，缺表且当前账号无权建时给出明确的指引报错。
    池子调得很小（min 0 / max 3）：FaaS 冷启动和并发都有限，够用就好。
    空闲连接在 DB_POOL_RECYCLE（默认 240 秒）后被池子主动回收，
    抢在远端服务端 5 分钟掐线之前，正常情况下业务永远拿不到死连接。
    """
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(
            settings.database_url,
            min_size=0,
            max_size=3,
            max_inactive_connection_lifetime=settings.db_pool_recycle,
        )
        async with _pool.acquire() as conn:
            await _ensure_users_table(conn)
    return _pool


async def reset_pool() -> None:
    """丢弃整个连接池（里面的连接多半已被远端掐死），下次用时重建。"""
    global _pool
    if _pool is not None:
        try:
            await _pool.close()
        except Exception:
            pass  # 池子里的连接可能已经死了，关不掉就算了
        _pool = None


async def run_query(query: Callable[[asyncpg.Connection], Awaitable[T]]) -> T:
    """执行一次数据库操作。

    如果恰好拿到一条被远端掐死的空闲连接（连接池回收任务还没来得及清理），
    重置连接池后重试一次；第二次再失败就是真正的数据库故障，向上抛。
    """
    for attempt in (1, 2):
        p = await pool()
        try:
            async with p.acquire() as conn:
                return await query(conn)
        except _CONNECTION_ERRORS:
            if attempt == 2:
                raise
            await reset_pool()


async def _ensure_users_table(conn: asyncpg.Connection) -> None:
    exists = await conn.fetchval(
        "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'"
    )
    if exists:
        return
    try:
        await conn.execute(
            """
            CREATE TABLE users (
                id SERIAL PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
    except asyncpg.InsufficientPrivilegeError:
        raise ServiceError(
            "table_missing",
            "数据库里没有 users 表，且当前账号无权建表。请用管理员提前建表（建表语句见 README），建好后无需重启即可重试",
            500,
        ) from None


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
    password_hash = hash_password(password)

    async def insert(conn: asyncpg.Connection) -> None:
        await conn.execute(
            "INSERT INTO users (username, password_hash) VALUES ($1, $2)",
            username,
            password_hash,
        )

    try:
        await run_query(insert)
    except asyncpg.UniqueViolationError:
        raise ServiceError("username_taken", "这个用户名已经被注册了，换一个试试", 409) from None


async def verify_credentials(username: str, password: str) -> None:
    async def fetch(conn: asyncpg.Connection) -> asyncpg.Record | None:
        return await conn.fetchrow("SELECT password_hash FROM users WHERE username = $1", username)

    row = await run_query(fetch)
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
