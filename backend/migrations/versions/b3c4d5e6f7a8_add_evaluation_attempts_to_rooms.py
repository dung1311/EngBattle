"""add_evaluation_attempts_to_rooms

Revision ID: b3c4d5e6f7a8
Revises: a2b3c4d5e6f7
Create Date: 2026-10-30 15:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'b3c4d5e6f7a8'
down_revision: Union[str, Sequence[str], None] = 'a2b3c4d5e6f7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add evaluation_attempts column to rooms."""
    op.add_column(
        'rooms',
        sa.Column(
            'evaluation_attempts',
            sa.Integer(),
            server_default=sa.text('0'),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Drop evaluation_attempts column from rooms."""
    op.drop_column('rooms', 'evaluation_attempts')
