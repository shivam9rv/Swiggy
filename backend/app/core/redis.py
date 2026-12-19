import json
from typing import Any

import redis

from app.core.config import settings

_client: redis.Redis | None = None


def get_redis() -> redis.Redis:
    global _client
    if _client is None:
        _client = redis.Redis.from_url(settings.redis_url, decode_responses=True)
    return _client


def cache_get(key: str) -> Any | None:
    raw = get_redis().get(key)
    if raw is None:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw


def cache_set(key: str, value: Any, ttl: int = 60) -> None:
    get_redis().setex(key, ttl, json.dumps(value, default=str))


def cache_delete_prefix(prefix: str) -> None:
    client = get_redis()
    for key in client.scan_iter(f"{prefix}*"):
        client.delete(key)
