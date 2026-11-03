"""ai_api_log_token_usage

Revision ID: c5d6e7f8a9b0
Revises: b4c5d6e7f8a9
Create Date: 2026-11-03 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c5d6e7f8a9b0'
down_revision: Union[str, Sequence[str], None] = 'b4c5d6e7f8a9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add model, owner and token usage columns to ai_api_logs."""
    op.add_column('ai_api_logs', sa.Column('model', sa.String(length=100), nullable=True))
    op.add_column(
        'ai_api_logs',
        sa.Column(
            'user_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('users.id', ondelete='SET NULL'),
            nullable=True,
        ),
    )
    op.add_column('ai_api_logs', sa.Column('user_tier', sa.String(length=20), nullable=True))
    op.add_column('ai_api_logs', sa.Column('prompt_tokens', sa.Integer(), nullable=True))
    op.add_column('ai_api_logs', sa.Column('output_tokens', sa.Integer(), nullable=True))
    op.add_column('ai_api_logs', sa.Column('thoughts_tokens', sa.Integer(), nullable=True))
    op.add_column('ai_api_logs', sa.Column('cached_tokens', sa.Integer(), nullable=True))
    op.add_column('ai_api_logs', sa.Column('total_tokens', sa.Integer(), nullable=True))
    op.create_index(op.f('ix_ai_api_logs_user_id'), 'ai_api_logs', ['user_id'], unique=False)


def downgrade() -> None:
    """Drop model, owner and token usage columns from ai_api_logs."""
    op.drop_index(op.f('ix_ai_api_logs_user_id'), table_name='ai_api_logs')
    for column in ('total_tokens', 'cached_tokens', 'thoughts_tokens', 'output_tokens', 'prompt_tokens', 'user_tier', 'user_id', 'model'):
        op.drop_column('ai_api_logs', column)
