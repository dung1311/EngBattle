"""normalize_exam_difficulty

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-10-30 22:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e6f7a8b9c0d1'
down_revision: Union[str, Sequence[str], None] = 'd5e6f7a8b9c0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Convert CEFR exam difficulty values to easy, medium or hard, add a difficulty check constraint
    and drop the exams.target_band column.

    Raises:
        sqlalchemy.exc.IntegrityError: If an exam difficulty value cannot be mapped.
    """
    op.execute(
        """
        UPDATE exams
        SET difficulty = CASE
            WHEN lower(difficulty) IN ('a1', 'a2', 'b1', 'easy') THEN 'easy'
            WHEN lower(difficulty) IN ('b2', 'medium') THEN 'medium'
            WHEN lower(difficulty) IN ('c1', 'c2', 'hard') THEN 'hard'
            ELSE difficulty
        END
        """
    )
    op.create_check_constraint(
        "ck_exam_difficulty_level",
        "exams",
        "difficulty IN ('easy', 'medium', 'hard')",
    )
    op.drop_column("exams", "target_band")


def downgrade() -> None:
    """Restore the exams.target_band column from difficulty and drop the difficulty check constraint."""
    op.add_column(
        "exams",
        sa.Column("target_band", sa.String(length=20), nullable=False, server_default="6.0 - 6.5"),
    )
    op.execute(
        """
        UPDATE exams
        SET target_band = CASE difficulty
            WHEN 'easy' THEN '5.0 - 5.5'
            WHEN 'hard' THEN '7.0 - 7.5+'
            ELSE '6.0 - 6.5'
        END
        """
    )
    op.alter_column("exams", "target_band", server_default=None)
    op.drop_constraint("ck_exam_difficulty_level", "exams", type_="check")
