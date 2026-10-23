"""replace_full_name_with_display_name_add_gender_birth_date

Revision ID: a1b2c3d4e5f6
Revises: e0a7e1ae2164
Create Date: 2026-10-23 10:56:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = 'e0a7e1ae2164'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    op.drop_column('users', 'full_name')
    op.add_column('users', sa.Column('display_name', sa.String(length=100), nullable=True))
    op.add_column('users', sa.Column('gender', sa.String(length=20), nullable=True))
    op.add_column('users', sa.Column('birth_date', sa.Date(), nullable=True))

def downgrade() -> None:
    op.drop_column('users', 'birth_date')
    op.drop_column('users', 'gender')
    op.drop_column('users', 'display_name')
    op.add_column('users', sa.Column('full_name', sa.VARCHAR(length=100), nullable=True))
