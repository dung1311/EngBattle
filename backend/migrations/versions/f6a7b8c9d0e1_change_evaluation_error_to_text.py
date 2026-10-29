"""change_evaluation_error_to_text

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-10-29 23:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f6a7b8c9d0e1'
down_revision: Union[str, Sequence[str], None] = 'e5f6a7b8c9d0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Alter rooms.evaluation_error column type from String(500) to Text."""
    op.alter_column(
        'rooms',
        'evaluation_error',
        existing_type=sa.String(length=500),
        type_=sa.Text(),
        existing_nullable=True,
    )


def downgrade() -> None:
    """Revert rooms.evaluation_error column type from Text to String(500)."""
    op.alter_column(
        'rooms',
        'evaluation_error',
        existing_type=sa.Text(),
        type_=sa.String(length=500),
        existing_nullable=True,
    )

