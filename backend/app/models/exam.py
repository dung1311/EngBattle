import uuid
from uuid6 import uuid7
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy import String, Boolean, Integer, Text, ForeignKey, UniqueConstraint, CheckConstraint
from app.core.constants import EXAM_TOPIC_MAX_LENGTH
from .base import Base, TimestampMixin

class Exam(Base, TimestampMixin):
    __tablename__ = "exams"
    __table_args__ = (
        CheckConstraint("difficulty IN ('easy', 'medium', 'hard')", name="ck_exam_difficulty_level"),
        CheckConstraint("source IN ('material', 'admin', 'user')", name="ck_exam_source"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    slug: Mapped[str | None] = mapped_column(
        String(100),
        unique=True,
        index=True,
        nullable=True
    )

    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        index=True
    )

    topic: Mapped[str] = mapped_column(
        String(EXAM_TOPIC_MAX_LENGTH),
        nullable=False,
        index=True
    )

    difficulty: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="medium",
        index=True
    )

    context_text: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    sentence_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=5
    )

    is_published: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
        index=True
    )

    source: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        index=True
    )

    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )

    # Relationships
    sentences: Mapped[list["ExamSentence"]] = relationship(
        "ExamSentence",
        back_populates="exam",
        cascade="all, delete-orphan",
        order_by="ExamSentence.order_index"
    )
    creator: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[created_by_id]
    )

class ExamSentence(Base):
    __tablename__ = "exam_sentences"
    __table_args__ = (
        UniqueConstraint("exam_id", "order_index", name="uq_exam_sentence_order"),
        CheckConstraint("order_index >= 1", name="ck_exam_sentence_order_index_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    exam_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("exams.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    order_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False
    )

    content_vi: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    reference_translations: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list
    )

    hint: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    key_vocabulary: Mapped[list[str] | None] = mapped_column(
        JSONB,
        nullable=True,
        default=list
    )

    # Relationships
    exam: Mapped["Exam"] = relationship(
        "Exam",
        back_populates="sentences"
    )
