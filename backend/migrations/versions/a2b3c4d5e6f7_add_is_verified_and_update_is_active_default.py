"""add_is_verified_and_update_is_active_default

Revision ID: a2b3c4d5e6f7
Revises: f6a7b8c9d0e1
Create Date: 2026-10-30 11:40:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'a2b3c4d5e6f7'
down_revision: Union[str, Sequence[str], None] = 'f6a7b8c9d0e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add is_verified column and backfill from is_active."""
    op.add_column(
        'users',
        sa.Column(
            'is_verified',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
    )
    op.alter_column(
        'users',
        'is_active',
        server_default=sa.true(),
    )
    op.execute("UPDATE users SET is_verified = TRUE WHERE is_active = TRUE")


def downgrade() -> None:
    """Drop is_verified column and revert is_active default."""
    op.alter_column(
        'users',
        'is_active',
        server_default=sa.false(),
    )
    op.drop_column('users', 'is_verified')

