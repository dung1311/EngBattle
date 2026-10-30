import asyncio
import hashlib
import logging
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis import redis_client
from .config import DEFAULT_COOLDOWN_SECONDS, GEMINI_CONFIG_VERSION_KEY, GEMINI_KEY_COOLDOWN_PREFIX

logger = logging.getLogger("engbattle.ai.key_pool")


class AINoKeyConfiguredException(Exception):
    """Raised when no API keys have been configured in the system."""
    pass


class AIQuotaExceededException(Exception):
    """Raised when all configured API keys have exhausted their quotas or are in cooldown."""
    pass


async def get_config_version() -> int:
    """
    Return the Gemini config version stored in Redis, initializing it to 1 when absent.

    Returns:
        The current config version number.
    """
    version_str = await redis_client.get(GEMINI_CONFIG_VERSION_KEY)
    if version_str is None:
        await redis_client.set(GEMINI_CONFIG_VERSION_KEY, "1", nx=True)
        version_str = await redis_client.get(GEMINI_CONFIG_VERSION_KEY)
    return int(version_str)


class GeminiKeyPool:
    """Manages a pool of Google Gemini API keys with Redis-backed versioning and distributed cooldown."""

    def __init__(self, keys: Optional[list[str]] = None, default_cooldown: int = DEFAULT_COOLDOWN_SECONDS):
        self._keys: list[str] = [k.strip() for k in (keys or []) if k and k.strip()]
        self._current_index: int = 0
        self._local_version: int = 0
        self._sync_lock = asyncio.Lock()
        self.default_cooldown: int = default_cooldown

    @property
    def key_count(self) -> int:
        """Return the count of configured API keys."""
        return len(self._keys)

    @property
    def local_version(self) -> int:
        """Return the local synchronization version number."""
        return self._local_version

    @staticmethod
    def hash_key(key: str) -> str:
        """Return a SHA-256 digest prefix of the API key for Redis storage."""
        return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]

    def set_keys(self, keys: list[str], version: Optional[int] = None) -> None:
        """
        Update the active list of keys and local version.

        Parameters:
            keys: List of Gemini API keys.
            version: Optional synchronization version number.
        """
        valid_keys = [k.strip() for k in keys if k and k.strip()]
        self._keys = valid_keys
        if version is not None:
            self._local_version = version
        self._current_index = 0
        logger.info("GeminiKeyPool updated with %d keys (version %s).", len(self._keys), self._local_version)

    def get_masked_keys(self) -> list[str]:
        """Return masked representation of configured keys for admin display."""
        masked = []
        for key in self._keys:
            if len(key) <= 8:
                masked.append("*" * len(key))
            else:
                prefix = key[:6]
                suffix = key[-4:]
                masked.append(f"{prefix}***{suffix}")
        return masked

    async def ensure_synced(self, db: Optional[AsyncSession] = None) -> None:
        """
        Synchronize key pool from database if Redis config version differs from local version.

        Parameters:
            db: Optional active database session.
        """
        current_version_str = await redis_client.get(GEMINI_CONFIG_VERSION_KEY)

        needs_sync = False
        if current_version_str is None:
            needs_sync = True
        else:
            target_version = int(current_version_str)
            if target_version != self._local_version or len(self._keys) == 0:
                needs_sync = True

        if not needs_sync:
            return

        async with self._sync_lock:
            target_version = await get_config_version()
            if target_version == self._local_version and len(self._keys) > 0:
                return

            from app.ai.services.settings_service import AISettingsService
            if db is not None:
                await AISettingsService.sync_key_pool_from_db(db)
            else:
                from app.core.database import AsyncSessionLocal
                async with AsyncSessionLocal() as session:
                    await AISettingsService.sync_key_pool_from_db(session)

    async def get_active_key(self) -> str:
        """
        Get the next healthy API key using round-robin and distributed Redis cooldown status.

        Returns:
            The selected API key string.

        Raises:
            AINoKeyConfiguredException: When no keys are configured.
            AIQuotaExceededException: When all configured keys are in cooldown.
        """
        if not self._keys:
            raise AINoKeyConfiguredException("No API key configured in the system.")

        total_keys = len(self._keys)
        redis_keys = [f"{GEMINI_KEY_COOLDOWN_PREFIX}{self.hash_key(k)}" for k in self._keys]
        cooldown_statuses = await redis_client.mget(redis_keys)

        for step in range(total_keys):
            idx = (self._current_index + step) % total_keys
            if cooldown_statuses[idx] is None:
                self._current_index = (idx + 1) % total_keys
                return self._keys[idx]

        ttls = await asyncio.gather(*(redis_client.ttl(rk) for rk in redis_keys))
        min_wait = min((t for t in ttls if t > 0), default=0)
        logger.warning(
            "All %d Gemini API keys are in cooldown. Next key available in ~%ds.",
            total_keys,
            min_wait,
        )
        raise AIQuotaExceededException(
            f"All AI API keys are currently exhausted or cooling down. Retry in {min_wait}s."
        )

    async def mark_key_rate_limited(self, key: str, cooldown_seconds: Optional[int] = None) -> None:
        """
        Mark a specific key as rate-limited/quota-exhausted in Redis.

        Parameters:
            key: The API key to put on cooldown.
            cooldown_seconds: Duration of cooldown in seconds.
        """
        cd = cooldown_seconds if cooldown_seconds is not None else self.default_cooldown
        cd = max(1, int(cd))
        await redis_client.set(f"{GEMINI_KEY_COOLDOWN_PREFIX}{self.hash_key(key)}", "1", ex=cd)
        logger.warning(
            "Key %s marked on cooldown for %ds due to quota/rate limit.",
            key[:6] + "..." if len(key) >= 6 else "***",
            cd,
        )


gemini_key_pool = GeminiKeyPool()
