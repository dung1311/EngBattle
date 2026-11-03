"""payment_order_transfer_and_rejection_seen

Revision ID: e7f8a9b0c1d2
Revises: d6e7f8a9b0c1
Create Date: 2026-11-03 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e7f8a9b0c1d2'
down_revision: Union[str, Sequence[str], None] = 'd6e7f8a9b0c1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add the transfer confirmation time and the rejection acknowledgement time to payment orders."""
    op.add_column('payment_orders', sa.Column('transfer_confirmed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('payment_orders', sa.Column('rejection_seen_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Drop the transfer confirmation time and the rejection acknowledgement time from payment orders."""
    op.drop_column('payment_orders', 'rejection_seen_at')
    op.drop_column('payment_orders', 'transfer_confirmed_at')
