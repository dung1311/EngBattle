"""create_writing_topics_and_prompts

Revision ID: c9d0e1f2a3b4
Revises: b8c9d0e1f2a3
Create Date: 2026-11-02 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c9d0e1f2a3b4'
down_revision: Union[str, Sequence[str], None] = 'b8c9d0e1f2a3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create writing_topics and writing_prompts tables."""
    op.create_table(
        'writing_topics',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('exam_type', sa.String(length=20), nullable=False),
        sa.Column('slug', sa.String(length=50), nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("exam_type IN ('ielts', 'toeic')", name='ck_writing_topic_exam_type'),
        sa.UniqueConstraint('exam_type', 'slug', name='uq_writing_topic_exam_type_slug'),
    )
    op.create_index(op.f('ix_writing_topics_exam_type'), 'writing_topics', ['exam_type'], unique=False)

    op.create_table(
        'writing_prompts',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('exam_type', sa.String(length=20), nullable=False),
        sa.Column('task_type', sa.String(length=30), nullable=False),
        sa.Column(
            'topic_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_topics.id', ondelete='RESTRICT'),
            nullable=False,
        ),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('difficulty', sa.String(length=20), nullable=False),
        sa.Column('prompt_text', sa.Text(), nullable=False),
        sa.Column('image_url', sa.String(length=500), nullable=True),
        sa.Column('required_words', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('static_hints', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('sample_answer', sa.Text(), nullable=True),
        sa.Column('is_published', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'created_by_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('users.id', ondelete='SET NULL'),
            nullable=True,
        ),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("exam_type IN ('ielts', 'toeic')", name='ck_writing_prompt_exam_type'),
        sa.CheckConstraint(
            "task_type IN ('ielts_task1', 'ielts_task2', 'toeic_picture_sentence', 'toeic_email', 'toeic_opinion')",
            name='ck_writing_prompt_task_type',
        ),
        sa.CheckConstraint("difficulty IN ('easy', 'medium', 'hard')", name='ck_writing_prompt_difficulty'),
    )
    op.create_index(op.f('ix_writing_prompts_exam_type'), 'writing_prompts', ['exam_type'], unique=False)
    op.create_index(op.f('ix_writing_prompts_task_type'), 'writing_prompts', ['task_type'], unique=False)
    op.create_index(op.f('ix_writing_prompts_topic_id'), 'writing_prompts', ['topic_id'], unique=False)
    op.create_index(op.f('ix_writing_prompts_difficulty'), 'writing_prompts', ['difficulty'], unique=False)
    op.create_index(op.f('ix_writing_prompts_is_published'), 'writing_prompts', ['is_published'], unique=False)
    op.create_index(op.f('ix_writing_prompts_deleted_at'), 'writing_prompts', ['deleted_at'], unique=False)


def downgrade() -> None:
    """Drop writing_prompts and writing_topics tables."""
    op.drop_index(op.f('ix_writing_prompts_deleted_at'), table_name='writing_prompts')
    op.drop_index(op.f('ix_writing_prompts_is_published'), table_name='writing_prompts')
    op.drop_index(op.f('ix_writing_prompts_difficulty'), table_name='writing_prompts')
    op.drop_index(op.f('ix_writing_prompts_topic_id'), table_name='writing_prompts')
    op.drop_index(op.f('ix_writing_prompts_task_type'), table_name='writing_prompts')
    op.drop_index(op.f('ix_writing_prompts_exam_type'), table_name='writing_prompts')
    op.drop_table('writing_prompts')
    op.drop_index(op.f('ix_writing_topics_exam_type'), table_name='writing_topics')
    op.drop_table('writing_topics')
