"""seed_ai_models_and_pricing

Revision ID: b0c1d2e3f4a5
Revises: a9b0c1d2e3f4
Create Date: 2026-11-03 23:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b0c1d2e3f4a5'
down_revision: Union[str, Sequence[str], None] = 'a9b0c1d2e3f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_MODEL = "gemini-3.5-flash-lite"
ACTION_TYPES = (
    "evaluation",
    "exam_generation",
    "writing_guide_generation",
    "writing_grading",
    "writing_rewrite",
    "writing_draft_feedback",
)
MODEL_PRICING = {
    "gemini-3.5-flash-lite": {"input_per_1m_usd": 0.30, "cached_input_per_1m_usd": 0.03, "output_per_1m_usd": 2.50},
    "gemini-3.6-flash": {"input_per_1m_usd": 0.75, "cached_input_per_1m_usd": 0.075, "output_per_1m_usd": 3.75},
    "gemini-3.8-flash": {"input_per_1m_usd": 0.75, "cached_input_per_1m_usd": 0.075, "output_per_1m_usd": 3.75},
    "gemini-4-argon": {"input_per_1m_usd": 2.00, "cached_input_per_1m_usd": 0.10, "output_per_1m_usd": 10.00},
}


def upgrade() -> None:
    """Replace the single AI model name with a model per action type and add the model pricing table."""
    conn = op.get_bind()
    row = conn.execute(sa.text("SELECT value FROM system_settings WHERE key = 'ai_settings'")).first()
    if row is None:
        return
    value = dict(row[0])
    model = value.pop("model_name", None) or DEFAULT_MODEL
    value.setdefault("models", {action: model for action in ACTION_TYPES})
    pricing = value.setdefault("model_pricing", dict(MODEL_PRICING))
    for action_model in set(value["models"].values()):
        if action_model not in pricing:
            raise RuntimeError(
                f"AI model {action_model!r} has no price; add it to MODEL_PRICING in this migration before upgrading."
            )
    conn.execute(
        sa.text("UPDATE system_settings SET value = CAST(:value AS jsonb) WHERE key = 'ai_settings'"),
        {"value": json.dumps(value)},
    )


def downgrade() -> None:
    """Restore the single AI model name from the grading model and remove per-action models and pricing."""
    conn = op.get_bind()
    row = conn.execute(sa.text("SELECT value FROM system_settings WHERE key = 'ai_settings'")).first()
    if row is None:
        return
    value = dict(row[0])
    models = value.pop("models", {})
    value.pop("model_pricing", None)
    value["model_name"] = models.get("writing_grading", DEFAULT_MODEL)
    conn.execute(
        sa.text("UPDATE system_settings SET value = CAST(:value AS jsonb) WHERE key = 'ai_settings'"),
        {"value": json.dumps(value)},
    )
