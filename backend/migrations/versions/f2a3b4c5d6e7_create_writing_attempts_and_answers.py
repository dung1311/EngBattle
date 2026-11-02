"""create_writing_attempts_and_answers

Revision ID: f2a3b4c5d6e7
Revises: e1f2a3b4c5d6
Create Date: 2026-11-02 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f2a3b4c5d6e7'
down_revision: Union[str, Sequence[str], None] = 'e1f2a3b4c5d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create writing_attempts and writing_answers tables."""
    op.create_table(
        'writing_attempts',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            'user_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('users.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column('mode', sa.String(length=20), nullable=False),
        sa.Column('exam_type', sa.String(length=20), nullable=False),
        sa.Column(
            'prompt_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_prompts.id', ondelete='SET NULL'),
            nullable=True,
        ),
        sa.Column(
            'test_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_tests.id', ondelete='SET NULL'),
            nullable=True,
        ),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('target_level', sa.String(length=10), nullable=True),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('deadline_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("mode IN ('practice', 'mock')", name='ck_writing_attempt_mode'),
        sa.CheckConstraint("exam_type IN ('ielts', 'toeic')", name='ck_writing_attempt_exam_type'),
        sa.CheckConstraint(
            "status IN ('in_progress', 'submitted', 'expired', 'abandoned')",
            name='ck_writing_attempt_status',
        ),
    )
    op.create_index(op.f('ix_writing_attempts_user_id'), 'writing_attempts', ['user_id'], unique=False)
    op.create_index(op.f('ix_writing_attempts_prompt_id'), 'writing_attempts', ['prompt_id'], unique=False)
    op.create_index(op.f('ix_writing_attempts_test_id'), 'writing_attempts', ['test_id'], unique=False)
    op.create_index(op.f('ix_writing_attempts_status'), 'writing_attempts', ['status'], unique=False)
    op.create_index(op.f('ix_writing_attempts_started_at'), 'writing_attempts', ['started_at'], unique=False)
    op.create_index(
        'uq_writing_attempt_active_practice',
        'writing_attempts',
        ['user_id', 'prompt_id'],
        unique=True,
        postgresql_where=sa.text("mode = 'practice' AND status = 'in_progress'"),
    )
    op.create_index(
        'uq_writing_attempt_active_mock',
        'writing_attempts',
        ['user_id'],
        unique=True,
        postgresql_where=sa.text("mode = 'mock' AND status = 'in_progress'"),
    )

    op.create_table(
        'writing_answers',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            'attempt_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_attempts.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column('order_index', sa.Integer(), nullable=False),
        sa.Column(
            'prompt_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_prompts.id', ondelete='SET NULL'),
            nullable=True,
        ),
        sa.Column('task_type', sa.String(length=30), nullable=False),
        sa.Column('prompt_snapshot', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('content', sa.Text(), nullable=False, server_default=''),
        sa.Column('word_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('saved_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.UniqueConstraint('attempt_id', 'order_index', name='uq_writing_answer_order'),
        sa.CheckConstraint('order_index >= 1', name='ck_writing_answer_order_index_positive'),
    )
    op.create_index(op.f('ix_writing_answers_attempt_id'), 'writing_answers', ['attempt_id'], unique=False)


def downgrade() -> None:
    """Drop writing_answers and writing_attempts tables."""
    op.drop_index(op.f('ix_writing_answers_attempt_id'), table_name='writing_answers')
    op.drop_table('writing_answers')
    op.drop_index('uq_writing_attempt_active_mock', table_name='writing_attempts')
    op.drop_index('uq_writing_attempt_active_practice', table_name='writing_attempts')
    op.drop_index(op.f('ix_writing_attempts_started_at'), table_name='writing_attempts')
    op.drop_index(op.f('ix_writing_attempts_status'), table_name='writing_attempts')
    op.drop_index(op.f('ix_writing_attempts_test_id'), table_name='writing_attempts')
    op.drop_index(op.f('ix_writing_attempts_prompt_id'), table_name='writing_attempts')
    op.drop_index(op.f('ix_writing_attempts_user_id'), table_name='writing_attempts')
    op.drop_table('writing_attempts')
