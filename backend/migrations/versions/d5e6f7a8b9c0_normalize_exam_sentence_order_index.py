"""normalize_exam_sentence_order_index

Revision ID: d5e6f7a8b9c0
Revises: c4d5e6f7a8b9
Create Date: 2026-10-30 20:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd5e6f7a8b9c0'
down_revision: Union[str, Sequence[str], None] = 'c4d5e6f7a8b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Renumber exam sentences to contiguous 1-based order_index values, shift stored result sentence
    indexes of previously 0-based exams, and add unique and positive constraints on order_index.
    """
    bind = op.get_bind()

    zero_based_exam_ids = [
        row[0]
        for row in bind.execute(
            sa.text("SELECT exam_id FROM exam_sentences GROUP BY exam_id HAVING MIN(order_index) = 0")
        )
    ]

    bind.execute(sa.text("""
        UPDATE exam_sentences AS s
        SET order_index = ranked.position
        FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY exam_id ORDER BY order_index, id) AS position
            FROM exam_sentences
        ) AS ranked
        WHERE s.id = ranked.id AND s.order_index <> ranked.position
    """))

    if zero_based_exam_ids:
        results = bind.execute(
            sa.text("""
                SELECT br.id, br.sentence_evaluations
                FROM battle_results br
                JOIN rooms r ON r.id = br.room_id
                WHERE r.exam_id = ANY(:exam_ids)
            """),
            {"exam_ids": zero_based_exam_ids},
        ).mappings().all()
        for result in results:
            evaluations = [
                {**item, "sentence_index": item["sentence_index"] + 1}
                if isinstance(item, dict) and isinstance(item.get("sentence_index"), int)
                else item
                for item in (result["sentence_evaluations"] or [])
            ]
            bind.execute(
                sa.text("UPDATE battle_results SET sentence_evaluations = CAST(:evaluations AS JSONB) WHERE id = :id"),
                {"evaluations": json.dumps(evaluations), "id": result["id"]},
            )

    op.create_unique_constraint("uq_exam_sentence_order", "exam_sentences", ["exam_id", "order_index"])
    op.create_check_constraint("ck_exam_sentence_order_index_positive", "exam_sentences", "order_index >= 1")


def downgrade() -> None:
    """Drop order_index constraints; renumbered data is kept 1-based."""
    op.drop_constraint("ck_exam_sentence_order_index_positive", "exam_sentences", type_="check")
    op.drop_constraint("uq_exam_sentence_order", "exam_sentences", type_="unique")
