"""writing_answer_hint_count

Revision ID: b4c5d6e7f8a9
Revises: a3b4c5d6e7f8
Create Date: 2026-11-03 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4c5d6e7f8a9'
down_revision: Union[str, Sequence[str], None] = 'a3b4c5d6e7f8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add the draft feedback counter to writing answers."""
    op.add_column('writing_answers', sa.Column('hint_count', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    """Drop the draft feedback counter from writing answers."""
    op.drop_column('writing_answers', 'hint_count')
