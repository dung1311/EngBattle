"""writing_grading_results

Revision ID: a3b4c5d6e7f8
Revises: f2a3b4c5d6e7
Create Date: 2026-11-03 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'a3b4c5d6e7f8'
down_revision: Union[str, Sequence[str], None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add grading statuses and result columns to writing attempts and answers."""
    op.drop_constraint('ck_writing_attempt_status', 'writing_attempts', type_='check')
    op.create_check_constraint(
        'ck_writing_attempt_status',
        'writing_attempts',
        "status IN ('in_progress', 'submitted', 'grading', 'graded', 'failed', 'expired', 'abandoned')",
    )
    op.add_column('writing_attempts', sa.Column('overall_score', sa.Numeric(5, 1), nullable=True))
    op.add_column('writing_attempts', sa.Column('feedback_level', sa.String(length=10), nullable=True))
    op.add_column(
        'writing_attempts',
        sa.Column('evaluation_attempts', sa.Integer(), nullable=False, server_default='0'),
    )
    op.add_column('writing_attempts', sa.Column('evaluation_error', sa.Text(), nullable=True))
    op.add_column('writing_attempts', sa.Column('graded_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('writing_answers', sa.Column('score', sa.Numeric(4, 1), nullable=True))
    op.add_column('writing_answers', sa.Column('max_score', sa.Numeric(4, 1), nullable=True))
    op.add_column('writing_answers', sa.Column('ai_result', postgresql.JSONB(astext_type=sa.Text()), nullable=True))


def downgrade() -> None:
    """Remove grading result columns and restore the previous attempt statuses."""
    op.drop_column('writing_answers', 'ai_result')
    op.drop_column('writing_answers', 'max_score')
    op.drop_column('writing_answers', 'score')
    op.drop_column('writing_attempts', 'graded_at')
    op.drop_column('writing_attempts', 'evaluation_error')
    op.drop_column('writing_attempts', 'evaluation_attempts')
    op.drop_column('writing_attempts', 'feedback_level')
    op.drop_column('writing_attempts', 'overall_score')
    op.execute(
        "UPDATE writing_attempts SET status = 'submitted' WHERE status IN ('grading', 'graded', 'failed')"
    )
    op.drop_constraint('ck_writing_attempt_status', 'writing_attempts', type_='check')
    op.create_check_constraint(
        'ck_writing_attempt_status',
        'writing_attempts',
        "status IN ('in_progress', 'submitted', 'expired', 'abandoned')",
    )
