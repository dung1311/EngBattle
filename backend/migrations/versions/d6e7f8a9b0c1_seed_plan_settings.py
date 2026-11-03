"""seed_plan_settings

Revision ID: d6e7f8a9b0c1
Revises: c5d6e7f8a9b0
Create Date: 2026-11-03 16:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd6e7f8a9b0c1'
down_revision: Union[str, Sequence[str], None] = 'c5d6e7f8a9b0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PLAN_SETTINGS = {
    "free_match_daily_limit": 3,
    "room_free_max_players": 2,
    "room_pro_max_players": 4,
    "ai_exam_gen_free_daily_limit": 1,
    "ai_exam_gen_pro_daily_limit": 5,
    "writing_practice_free_daily_limit": 1,
    "writing_practice_pro_daily_limit": 10,
    "writing_mock_free_daily_limit": 1,
    "writing_mock_pro_daily_limit": 3,
    "writing_draft_feedback_free_limit": 3,
    "writing_draft_feedback_pro_limit": 10,
    "writing_draft_feedback_free_daily_limit": 5,
    "writing_draft_feedback_pro_daily_limit": 30,
    "plan_price_pro_1m": 49000,
    "plan_price_pro_6m": 249000,
    "plan_price_pro_1y": 399000,
}


def upgrade() -> None:
    """Insert the plan_settings system setting with the initial limits and prices."""
    op.execute(
        sa.text(
            "INSERT INTO system_settings (key, value, description) "
            "VALUES ('plan_settings', CAST(:value AS JSONB), 'Free/PRO usage limits and PRO plan prices') "
            "ON CONFLICT (key) DO NOTHING"
        ).bindparams(value=json.dumps(PLAN_SETTINGS))
    )


def downgrade() -> None:
    """Delete the plan_settings system setting."""
    op.execute(sa.text("DELETE FROM system_settings WHERE key = 'plan_settings'"))
