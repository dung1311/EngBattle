"""seed_ai_thinking_levels

Revision ID: f8a9b0c1d2e3
Revises: e7f8a9b0c1d2
Create Date: 2026-11-03 21:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f8a9b0c1d2e3'
down_revision: Union[str, Sequence[str], None] = 'e7f8a9b0c1d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

THINKING_LEVELS = {
    "evaluation": "minimal",
    "exam_generation": "minimal",
    "writing_guide_generation": "minimal",
    "writing_grading": "medium",
    "writing_rewrite": "minimal",
    "writing_draft_feedback": "minimal",
}


def upgrade() -> None:
    """Add per-action Gemini thinking levels to the stored AI settings when absent."""
    op.execute(
        sa.text(
            "UPDATE system_settings "
            "SET value = jsonb_set(value::jsonb, '{thinking_levels}', CAST(:levels AS jsonb)) "
            "WHERE key = 'ai_settings' AND NOT (value::jsonb ? 'thinking_levels')"
        ).bindparams(levels=json.dumps(THINKING_LEVELS))
    )


def downgrade() -> None:
    """Remove the per-action Gemini thinking levels from the stored AI settings."""
    op.execute(
        sa.text("UPDATE system_settings SET value = value::jsonb - 'thinking_levels' WHERE key = 'ai_settings'")
    )
