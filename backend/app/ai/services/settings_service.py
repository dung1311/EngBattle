import logging
from datetime import datetime, timezone
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm.attributes import flag_modified

from app.core.crypto import decrypt_secret, encrypt_secret
from app.models.setting import SystemSetting
from app.core.redis import redis_client
from ..config import (
    DEFAULT_ACTION_MODELS,
    DEFAULT_MODEL_PRICING,
    DEFAULT_TEMPERATURE_EVAL,
    DEFAULT_TEMPERATURE_GEN,
    DEFAULT_COOLDOWN_SECONDS,
    DEFAULT_THINKING_LEVELS,
    AI_SETTINGS_DB_KEY,
    GEMINI_CONFIG_VERSION_KEY,
)
from ..key_pool import gemini_key_pool, get_config_version
from ..client import gemini_client
from ..schemas import AdminAISettingsResponse, AIModelPrice, UpdateAdminAISettingsPayload

logger = logging.getLogger("engbattle.ai.settings_service")


def decrypt_api_keys(encrypted_keys: list[str]) -> list[str]:
    """
    Decrypt stored Gemini API keys.

    Parameters:
        encrypted_keys: Fernet tokens stored in the AI settings record.

    Returns:
        Plaintext API keys in the same order.

    Raises:
        SecretDecryptionError: When a key cannot be decrypted.
    """
    return [decrypt_secret(token) for token in encrypted_keys]


def resolve_thinking_levels(settings: dict) -> dict[str, str]:
    """
    Return the thinking level of every AI action type from stored AI settings.

    Parameters:
        settings: Raw AI settings dictionary.

    Returns:
        Thinking level per action type; action types missing from the settings use DEFAULT_THINKING_LEVELS.
    """
    return {**DEFAULT_THINKING_LEVELS, **settings.get("thinking_levels", {})}


def resolve_action_models(settings: dict) -> dict[str, str]:
    """
    Return the Gemini model of every AI action type from stored AI settings.

    Parameters:
        settings: Raw AI settings dictionary.

    Returns:
        Model ID per action type; action types missing from the settings use DEFAULT_ACTION_MODELS.
    """
    return {**DEFAULT_ACTION_MODELS, **settings.get("models", {})}


def resolve_model_pricing(settings: dict) -> dict[str, AIModelPrice]:
    """
    Return the per-million-token USD prices of every priced Gemini model from stored AI settings.

    Parameters:
        settings: Raw AI settings dictionary.

    Returns:
        Price per model ID; the stored pricing table, or DEFAULT_MODEL_PRICING when none is stored.
    """
    raw = settings.get("model_pricing") or DEFAULT_MODEL_PRICING
    return {model: AIModelPrice.model_validate(price) for model, price in raw.items()}


class AISettingsService:
    """Service to persist, retrieve, and synchronize AI model & API keys in the database."""

    @staticmethod
    async def get_raw_settings(db: AsyncSession) -> dict:
        """Fetch raw AI settings dictionary from the database."""
        stmt = select(SystemSetting).where(SystemSetting.key == AI_SETTINGS_DB_KEY)
        res = await db.execute(stmt)
        setting = res.scalars().first()

        if not setting or not isinstance(setting.value, dict):
            # Default structure if not yet initialized in DB
            default_data = {
                "models": dict(DEFAULT_ACTION_MODELS),
                "model_pricing": DEFAULT_MODEL_PRICING,
                "api_keys": [],
                "temperature_eval": DEFAULT_TEMPERATURE_EVAL,
                "temperature_gen": DEFAULT_TEMPERATURE_GEN,
                "cooldown_seconds": DEFAULT_COOLDOWN_SECONDS,
                "thinking_levels": dict(DEFAULT_THINKING_LEVELS),
                "updated_at": None,
            }
            return default_data

        return setting.value

    @staticmethod
    async def sync_key_pool_from_db(db: AsyncSession) -> None:
        """
        Synchronize the runtime GeminiKeyPool and GeminiClient with the DB settings.

        Parameters:
            db: Active database session.
        """
        version = await get_config_version()
        settings = await AISettingsService.get_raw_settings(db)
        keys = decrypt_api_keys(settings.get("api_keys", []))
        models = resolve_action_models(settings)
        cooldown = int(settings.get("cooldown_seconds", DEFAULT_COOLDOWN_SECONDS))

        gemini_key_pool.default_cooldown = cooldown
        gemini_key_pool.set_keys(keys, version=version)
        gemini_client.models = models
        gemini_client.thinking_levels = resolve_thinking_levels(settings)
        logger.info(
            "AI KeyPool synchronized from DB: %d keys loaded, models=%s, cooldown=%ds, version=%d",
            len(keys),
            models,
            cooldown,
            version,
        )

    @staticmethod
    async def get_admin_settings_view(db: AsyncSession) -> AdminAISettingsResponse:
        """Get sanitized AI settings view for Admin UI with masked keys."""
        settings = await AISettingsService.get_raw_settings(db)
        keys = decrypt_api_keys(settings.get("api_keys", []))

        # Mask keys
        masked = []
        for key in keys:
            if len(key) <= 8:
                masked.append("*" * len(key))
            else:
                masked.append(f"{key[:6]}***{key[-4:]}")

        return AdminAISettingsResponse(
            models=resolve_action_models(settings),
            model_pricing=resolve_model_pricing(settings),
            key_count=len(keys),
            api_keys_masked=masked,
            temperature_eval=float(settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL)),
            temperature_gen=float(settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
            cooldown_seconds=int(settings.get("cooldown_seconds", DEFAULT_COOLDOWN_SECONDS)),
            thinking_levels=resolve_thinking_levels(settings),
            updated_at=settings.get("updated_at"),
        )

    @staticmethod
    async def update_settings(
        db: AsyncSession,
        payload: UpdateAdminAISettingsPayload,
    ) -> AdminAISettingsResponse:
        """
        Update AI settings in database and immediately apply them to the active runtime key pool and client.

        Parameters:
            db: Database session.
            payload: Fields to update; omitted fields keep their stored value.

        Returns:
            The updated admin settings view.

        Raises:
            HTTPException: 422 when a model ID is empty or an action type uses a model without a price.
        """
        stmt = select(SystemSetting).where(SystemSetting.key == AI_SETTINGS_DB_KEY)
        res = await db.execute(stmt)
        setting = res.scalars().first()

        current_data = dict(setting.value) if (setting and isinstance(setting.value, dict)) else {}

        now_str = datetime.now(timezone.utc).isoformat()

        current_data.pop("model_name", None)
        if payload.models is not None:
            requested_models = {action: model.strip() for action, model in payload.models.items()}
            if any(not model for model in requested_models.values()):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Tên model của mỗi tác vụ không được để trống.",
                )
            current_data["models"] = {**resolve_action_models(current_data), **requested_models}
        else:
            current_data.setdefault("models", dict(DEFAULT_ACTION_MODELS))

        if payload.model_pricing is not None:
            current_data["model_pricing"] = {
                model.strip(): price.model_dump() for model, price in payload.model_pricing.items() if model.strip()
            }
        else:
            current_data.setdefault("model_pricing", DEFAULT_MODEL_PRICING)

        unpriced = sorted(set(current_data["models"].values()) - set(current_data["model_pricing"]))
        if unpriced:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Chưa có đơn giá cho model: {', '.join(unpriced)}. Hãy thêm vào bảng giá trước.",
            )

        if payload.api_keys is not None:
            # Clean and deduplicate keys
            plain_keys = list(dict.fromkeys([k.strip() for k in payload.api_keys if k and k.strip()]))
            current_data["api_keys"] = [encrypt_secret(k) for k in plain_keys]
        else:
            current_data.setdefault("api_keys", [])
            plain_keys = decrypt_api_keys(current_data["api_keys"])

        if payload.temperature_eval is not None:
            current_data["temperature_eval"] = float(payload.temperature_eval)
        else:
            current_data.setdefault("temperature_eval", DEFAULT_TEMPERATURE_EVAL)

        if payload.temperature_gen is not None:
            current_data["temperature_gen"] = float(payload.temperature_gen)
        else:
            current_data.setdefault("temperature_gen", DEFAULT_TEMPERATURE_GEN)

        if payload.cooldown_seconds is not None:
            current_data["cooldown_seconds"] = max(5, int(payload.cooldown_seconds))
        else:
            current_data.setdefault("cooldown_seconds", DEFAULT_COOLDOWN_SECONDS)

        if payload.thinking_levels is not None:
            current_data["thinking_levels"] = {**resolve_thinking_levels(current_data), **payload.thinking_levels}
        else:
            current_data.setdefault("thinking_levels", dict(DEFAULT_THINKING_LEVELS))

        current_data["updated_at"] = now_str

        if setting:
            setting.value = current_data
            flag_modified(setting, "value")
        else:
            setting = SystemSetting(
                key=AI_SETTINGS_DB_KEY,
                value=current_data,
                description="Google Gemini models per task, model pricing, multi-key pool, and hyperparameters",
            )
            db.add(setting)

        await db.commit()

        new_version = await redis_client.incr(GEMINI_CONFIG_VERSION_KEY)

        # Apply immediately to runtime
        gemini_key_pool.default_cooldown = current_data["cooldown_seconds"]
        gemini_key_pool.set_keys(plain_keys, version=new_version)
        gemini_client.models = resolve_action_models(current_data)
        gemini_client.thinking_levels = resolve_thinking_levels(current_data)

        return await AISettingsService.get_admin_settings_view(db)

    @staticmethod
    async def delete_key_by_index(
        db: AsyncSession,
        key_index: int,
    ) -> AdminAISettingsResponse:
        """Delete an API key at the specified 0-based index and sync the runtime pool."""
        stmt = select(SystemSetting).where(SystemSetting.key == AI_SETTINGS_DB_KEY)
        res = await db.execute(stmt)
        setting = res.scalars().first()

        if not setting or not isinstance(setting.value, dict):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Cấu hình AI chưa tồn tại.",
            )

        current_data = dict(setting.value)
        api_keys = list(current_data.get("api_keys", []))

        if key_index < 0 or key_index >= len(api_keys):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Chỉ mục key không hợp lệ (hệ thống đang có {len(api_keys)} keys).",
            )

        api_keys.pop(key_index)
        current_data["api_keys"] = api_keys
        current_data["updated_at"] = datetime.now(timezone.utc).isoformat()
        setting.value = current_data
        flag_modified(setting, "value")

        await db.commit()

        new_version = await redis_client.incr(GEMINI_CONFIG_VERSION_KEY)

        gemini_key_pool.set_keys(decrypt_api_keys(api_keys), version=new_version)
        return await AISettingsService.get_admin_settings_view(db)
