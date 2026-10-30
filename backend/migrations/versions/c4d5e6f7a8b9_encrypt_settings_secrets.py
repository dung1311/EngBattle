"""encrypt_settings_secrets

Revision ID: c4d5e6f7a8b9
Revises: b3c4d5e6f7a8
Create Date: 2026-10-30 18:00:00.000000

"""
import json
from typing import Callable, Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.core.crypto import decrypt_secret, encrypt_secret


revision: str = 'c4d5e6f7a8b9'
down_revision: Union[str, Sequence[str], None] = 'b3c4d5e6f7a8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

AI_SETTINGS_KEY = "ai_settings"
VIETQR_SETTINGS_KEY = "vietqr_payment_settings"
VIETQR_SECRET_FIELDS = ("client_id", "api_key")


def _transform_secrets(transform: Callable[[str], str]) -> None:
    """
    Apply a transformation to every stored Gemini API key and VietQR credential.

    Parameters:
        transform: Function mapping a stored secret string to its new stored form.
    """
    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT key, value FROM system_settings WHERE key IN (:ai, :vietqr)"),
        {"ai": AI_SETTINGS_KEY, "vietqr": VIETQR_SETTINGS_KEY},
    ).mappings().all()

    for row in rows:
        value = dict(row["value"])
        if row["key"] == AI_SETTINGS_KEY:
            value["api_keys"] = [transform(k) for k in value.get("api_keys", [])]
        else:
            for field in VIETQR_SECRET_FIELDS:
                value[field] = transform(value.get(field) or "")
        bind.execute(
            sa.text("UPDATE system_settings SET value = CAST(:value AS JSONB) WHERE key = :key"),
            {"value": json.dumps(value), "key": row["key"]},
        )


def upgrade() -> None:
    """Encrypt plaintext Gemini API keys and VietQR credentials with SETTINGS_ENCRYPTION_KEY."""
    _transform_secrets(encrypt_secret)


def downgrade() -> None:
    """Decrypt Gemini API keys and VietQR credentials back to plaintext."""
    _transform_secrets(decrypt_secret)
