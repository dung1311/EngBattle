"""exam_publish_and_source

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-10-31 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b8c9d0e1f2a3'
down_revision: Union[str, Sequence[str], None] = 'a7b8c9d0e1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Rename exams.is_active to is_published, publish existing exams and add the exams.source column."""
    op.alter_column('exams', 'is_active', new_column_name='is_published')
    op.execute("UPDATE exams SET is_published = TRUE")
    op.create_index(op.f('ix_exams_is_published'), 'exams', ['is_published'], unique=False)

    op.add_column('exams', sa.Column('source', sa.String(length=20), nullable=True))
    op.execute("UPDATE exams SET source = 'material' WHERE created_by_id IS NULL")
    op.execute(
        "UPDATE exams SET source = 'admin' "
        "FROM users WHERE exams.created_by_id = users.id AND users.role = 'admin'"
    )
    op.execute("UPDATE exams SET source = 'user' WHERE source IS NULL")
    op.alter_column('exams', 'source', nullable=False)
    op.create_check_constraint('ck_exam_source', 'exams', "source IN ('material', 'admin', 'user')")
    op.create_index(op.f('ix_exams_source'), 'exams', ['source'], unique=False)


def downgrade() -> None:
    """Drop exams.source and rename is_published back to is_active."""
    op.drop_index(op.f('ix_exams_source'), table_name='exams')
    op.drop_constraint('ck_exam_source', 'exams', type_='check')
    op.drop_column('exams', 'source')

    op.drop_index(op.f('ix_exams_is_published'), table_name='exams')
    op.alter_column('exams', 'is_published', new_column_name='is_active')
