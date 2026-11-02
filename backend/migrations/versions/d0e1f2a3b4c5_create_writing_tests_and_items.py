"""create_writing_tests_and_items

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-11-02 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'd0e1f2a3b4c5'
down_revision: Union[str, Sequence[str], None] = 'c9d0e1f2a3b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create writing_tests and writing_test_items tables."""
    op.create_table(
        'writing_tests',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('exam_type', sa.String(length=20), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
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
        sa.CheckConstraint("exam_type IN ('ielts', 'toeic')", name='ck_writing_test_exam_type'),
    )
    op.create_index(op.f('ix_writing_tests_exam_type'), 'writing_tests', ['exam_type'], unique=False)
    op.create_index(op.f('ix_writing_tests_is_published'), 'writing_tests', ['is_published'], unique=False)
    op.create_index(op.f('ix_writing_tests_deleted_at'), 'writing_tests', ['deleted_at'], unique=False)

    op.create_table(
        'writing_test_items',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            'test_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_tests.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column(
            'prompt_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('writing_prompts.id', ondelete='RESTRICT'),
            nullable=False,
        ),
        sa.Column('order_index', sa.Integer(), nullable=False),
        sa.UniqueConstraint('test_id', 'order_index', name='uq_writing_test_item_order'),
        sa.UniqueConstraint('test_id', 'prompt_id', name='uq_writing_test_item_prompt'),
        sa.CheckConstraint('order_index >= 1', name='ck_writing_test_item_order_index_positive'),
    )
    op.create_index(op.f('ix_writing_test_items_test_id'), 'writing_test_items', ['test_id'], unique=False)
    op.create_index(op.f('ix_writing_test_items_prompt_id'), 'writing_test_items', ['prompt_id'], unique=False)


def downgrade() -> None:
    """Drop writing_test_items and writing_tests tables."""
    op.drop_index(op.f('ix_writing_test_items_prompt_id'), table_name='writing_test_items')
    op.drop_index(op.f('ix_writing_test_items_test_id'), table_name='writing_test_items')
    op.drop_table('writing_test_items')
    op.drop_index(op.f('ix_writing_tests_deleted_at'), table_name='writing_tests')
    op.drop_index(op.f('ix_writing_tests_is_published'), table_name='writing_tests')
    op.drop_index(op.f('ix_writing_tests_exam_type'), table_name='writing_tests')
    op.drop_table('writing_tests')
