"""change_to_match_duration_minutes

Revision ID: b2c3d4e5f6a7
Revises: 0da8cca6b414
Create Date: 2026-10-26 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b2c3d4e5f6a7'
down_revision: Union[str, Sequence[str], None] = '0da8cca6b414'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('rooms', sa.Column('match_duration_minutes', sa.Integer(), nullable=False, server_default='15'))
    op.drop_column('rooms', 'time_per_sentence_sec')


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column('rooms', sa.Column('time_per_sentence_sec', sa.Integer(), nullable=False, server_default='120'))
    op.drop_column('rooms', 'match_duration_minutes')
