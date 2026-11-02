"""writing_prompt_guides_by_level

Revision ID: e1f2a3b4c5d6
Revises: d0e1f2a3b4c5
Create Date: 2026-11-02 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'e1f2a3b4c5d6'
down_revision: Union[str, Sequence[str], None] = 'd0e1f2a3b4c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create writing_prompt_guides, drop per-prompt hints, sample answer and difficulty, and unpublish all prompts and tests."""
    op.create_table(
        'writing_prompt_guides',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            'prompt_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_prompts.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column('target_level', sa.String(length=10), nullable=False),
        sa.Column('outline', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('vocabulary', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('structures', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('sample_answer', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.UniqueConstraint('prompt_id', 'target_level', name='uq_writing_prompt_guide_level'),
    )
    op.create_index(op.f('ix_writing_prompt_guides_prompt_id'), 'writing_prompt_guides', ['prompt_id'], unique=False)

    op.execute("UPDATE writing_tests SET is_published = FALSE")
    op.execute("UPDATE writing_prompts SET is_published = FALSE")
    op.drop_index(op.f('ix_writing_prompts_difficulty'), table_name='writing_prompts')
    op.drop_constraint('ck_writing_prompt_difficulty', 'writing_prompts', type_='check')
    op.drop_column('writing_prompts', 'difficulty')
    op.drop_column('writing_prompts', 'static_hints')
    op.drop_column('writing_prompts', 'sample_answer')


def downgrade() -> None:
    """Restore per-prompt hints, sample answer and difficulty columns and drop writing_prompt_guides."""
    op.add_column('writing_prompts', sa.Column('sample_answer', sa.Text(), nullable=True))
    op.add_column('writing_prompts', sa.Column('static_hints', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column(
        'writing_prompts',
        sa.Column('difficulty', sa.String(length=20), nullable=False, server_default='medium'),
    )
    op.alter_column('writing_prompts', 'difficulty', server_default=None)
    op.create_check_constraint(
        'ck_writing_prompt_difficulty', 'writing_prompts', "difficulty IN ('easy', 'medium', 'hard')"
    )
    op.create_index(op.f('ix_writing_prompts_difficulty'), 'writing_prompts', ['difficulty'], unique=False)
    op.drop_index(op.f('ix_writing_prompt_guides_prompt_id'), table_name='writing_prompt_guides')
    op.drop_table('writing_prompt_guides')
