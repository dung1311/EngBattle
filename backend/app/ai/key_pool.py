import time
import logging
from typing import Optional
from .config import DEFAULT_COOLDOWN_SECONDS

logger = logging.getLogger("engbattle.ai.key_pool")


class AINoKeyConfiguredException(Exception):
    """Raised when no API keys have been configured in the system."""
    pass


class AIQuotaExceededException(Exception):
    """Raised when all configured API keys have exhausted their quotas or are in cooldown."""
    pass


class GeminiKeyPool:
    """
    Manages a pool of Google Gemini API keys with round-robin rotation,
    automatic cooldown tracking upon encountering 429 RateLimit/ResourceExhausted,
    and failover to healthy keys.
    """

    def __init__(self, keys: Optional[list[str]] = None, default_cooldown: int = DEFAULT_COOLDOWN_SECONDS):
        self._keys: list[str] = [k.strip() for k in (keys or []) if k and k.strip()]
        self._cooldowns: dict[str, float] = {}  # key -> timestamp until cooled down
        self._current_index: int = 0
        self.default_cooldown: int = default_cooldown

    def set_keys(self, keys: list[str]) -> None:
        """Update the active list of keys from Admin settings."""
        valid_keys = [k.strip() for k in keys if k and k.strip()]
        self._keys = valid_keys
        # Clean up cooldowns for removed keys
        self._cooldowns = {k: exp for k, exp in self._cooldowns.items() if k in self._keys}
        self._current_index = 0
        logger.info("GeminiKeyPool updated with %d keys.", len(self._keys))

    @property
    def key_count(self) -> int:
        return len(self._keys)

    def get_masked_keys(self) -> list[str]:
        """Return masked representation of configured keys for safe display in Admin UI."""
        masked = []
        for key in self._keys:
            if len(key) <= 8:
                masked.append("*" * len(key))
            else:
                prefix = key[:6]
                suffix = key[-4:]
                masked.append(f"{prefix}***{suffix}")
        return masked

    def get_active_key(self) -> str:
        """
        Get the next healthy API key using round-robin.
        Throws AINoKeyConfiguredException if no keys are configured.
        Throws AIQuotaExceededException if all keys are currently cooling down.
        """
        if not self._keys:
            raise AINoKeyConfiguredException("No API key configured in the system.")

        now = time.time()
        # Clean up expired cooldowns
        for key, exp in list(self._cooldowns.items()):
            if now >= exp:
                del self._cooldowns[key]

        total_keys = len(self._keys)
        # Check starting from current_index
        for step in range(total_keys):
            idx = (self._current_index + step) % total_keys
            candidate_key = self._keys[idx]
            if candidate_key not in self._cooldowns:
                self._current_index = (idx + 1) % total_keys
                return candidate_key

        # If we reach here, all keys are currently in cooldown
        min_wait = min(self._cooldowns.values()) - now
        logger.warning(
            "All %d Gemini API keys are in cooldown. Next key available in ~%.1fs.",
            total_keys,
            max(1.0, min_wait),
        )
        raise AIQuotaExceededException(
            "All AI API keys are currently exhausted or cooling down."
        )

    def mark_key_rate_limited(self, key: str, cooldown_seconds: Optional[int] = None) -> None:
        """Mark a specific key as rate-limited/quota-exhausted and put it on cooldown."""
        cd = cooldown_seconds if cooldown_seconds is not None else self.default_cooldown
        now = time.time()
        self._cooldowns[key] = now + cd
        logger.warning(
            "Key %s marked on cooldown for %ds due to quota/rate limit.",
            key[:6] + "..." if len(key) >= 6 else "***",
            cd,
        )


gemini_key_pool = GeminiKeyPool()
