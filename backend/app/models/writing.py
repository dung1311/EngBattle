import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any
from uuid6 import uuid7
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)

from .base import Base, TimestampMixin

if TYPE_CHECKING:
    from .user import User


class WritingTopic(Base, TimestampMixin):
    """Admin-managed writing topic scoped to one exam type."""

    __tablename__ = "writing_topics"
    __table_args__ = (
        CheckConstraint("exam_type IN ('ielts', 'toeic')", name="ck_writing_topic_exam_type"),
        UniqueConstraint("exam_type", "slug", name="uq_writing_topic_exam_type_slug"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    exam_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        index=True
    )

    slug: Mapped[str] = mapped_column(
        String(50),
        nullable=False
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )


class WritingPrompt(Base, TimestampMixin):
    """Writing question of the prompt bank."""

    __tablename__ = "writing_prompts"
    __table_args__ = (
        CheckConstraint("exam_type IN ('ielts', 'toeic')", name="ck_writing_prompt_exam_type"),
        CheckConstraint(
            "task_type IN ('ielts_task1', 'ielts_task2', 'toeic_picture_sentence', 'toeic_email', 'toeic_opinion')",
            name="ck_writing_prompt_task_type",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    exam_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        index=True
    )

    task_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        index=True
    )

    topic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_topics.id", ondelete="RESTRICT"),
        nullable=False,
        index=True
    )

    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    prompt_text: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    image_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True
    )

    required_words: Mapped[list[str] | None] = mapped_column(
        JSONB,
        nullable=True
    )

    is_published: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
        index=True
    )

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        index=True
    )

    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )

    # Relationships
    topic: Mapped["WritingTopic"] = relationship(
        "WritingTopic",
        foreign_keys=[topic_id]
    )
    creator: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[created_by_id]
    )
    guides: Mapped[list["WritingPromptGuide"]] = relationship(
        "WritingPromptGuide",
        back_populates="prompt",
        cascade="all, delete-orphan"
    )


class WritingPromptGuide(Base, TimestampMixin):
    """Hints and sample answer of a writing prompt for one target level."""

    __tablename__ = "writing_prompt_guides"
    __table_args__ = (
        UniqueConstraint("prompt_id", "target_level", name="uq_writing_prompt_guide_level"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    prompt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_prompts.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    target_level: Mapped[str] = mapped_column(
        String(10),
        nullable=False
    )

    outline: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list
    )

    vocabulary: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list
    )

    structures: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list
    )

    sample_answer: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    # Relationships
    prompt: Mapped["WritingPrompt"] = relationship(
        "WritingPrompt",
        back_populates="guides"
    )


class WritingTest(Base, TimestampMixin):
    """Mock test composed of writing prompts in the fixed slot order of its exam type."""

    __tablename__ = "writing_tests"
    __table_args__ = (
        CheckConstraint("exam_type IN ('ielts', 'toeic')", name="ck_writing_test_exam_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    exam_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        index=True
    )

    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    is_published: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
        index=True
    )

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        index=True
    )

    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )

    # Relationships
    items: Mapped[list["WritingTestItem"]] = relationship(
        "WritingTestItem",
        back_populates="test",
        cascade="all, delete-orphan",
        order_by="WritingTestItem.order_index"
    )


class WritingTestItem(Base):
    """Prompt placed in one slot of a writing mock test."""

    __tablename__ = "writing_test_items"
    __table_args__ = (
        UniqueConstraint("test_id", "order_index", name="uq_writing_test_item_order"),
        UniqueConstraint("test_id", "prompt_id", name="uq_writing_test_item_prompt"),
        CheckConstraint("order_index >= 1", name="ck_writing_test_item_order_index_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    test_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_tests.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    prompt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_prompts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True
    )

    order_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False
    )

    # Relationships
    test: Mapped["WritingTest"] = relationship(
        "WritingTest",
        back_populates="items"
    )
    prompt: Mapped["WritingPrompt"] = relationship(
        "WritingPrompt",
        foreign_keys=[prompt_id]
    )


class WritingAttempt(Base, TimestampMixin):
    """One practice or mock test session of a learner."""

    __tablename__ = "writing_attempts"
    __table_args__ = (
        CheckConstraint("mode IN ('practice', 'mock')", name="ck_writing_attempt_mode"),
        CheckConstraint("exam_type IN ('ielts', 'toeic')", name="ck_writing_attempt_exam_type"),
        CheckConstraint(
            "status IN ('in_progress', 'submitted', 'grading', 'graded', 'failed', 'expired', 'abandoned')",
            name="ck_writing_attempt_status",
        ),
        Index(
            "uq_writing_attempt_active_practice",
            "user_id",
            "prompt_id",
            unique=True,
            postgresql_where=text("mode = 'practice' AND status = 'in_progress'"),
        ),
        Index(
            "uq_writing_attempt_active_mock",
            "user_id",
            unique=True,
            postgresql_where=text("mode = 'mock' AND status = 'in_progress'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    mode: Mapped[str] = mapped_column(
        String(20),
        nullable=False
    )

    exam_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False
    )

    prompt_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_prompts.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    test_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_tests.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    target_level: Mapped[str | None] = mapped_column(
        String(10),
        nullable=True
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        index=True
    )

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True
    )

    deadline_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    overall_score: Mapped[float | None] = mapped_column(
        Numeric(5, 1),
        nullable=True
    )

    feedback_level: Mapped[str | None] = mapped_column(
        String(10),
        nullable=True
    )

    evaluation_attempts: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    evaluation_error: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    graded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Relationships
    answers: Mapped[list["WritingAnswer"]] = relationship(
        "WritingAnswer",
        back_populates="attempt",
        cascade="all, delete-orphan",
        order_by="WritingAnswer.order_index"
    )


class WritingAnswer(Base, TimestampMixin):
    """Learner answer to one prompt of an attempt, holding a snapshot of the prompt content."""

    __tablename__ = "writing_answers"
    __table_args__ = (
        UniqueConstraint("attempt_id", "order_index", name="uq_writing_answer_order"),
        CheckConstraint("order_index >= 1", name="ck_writing_answer_order_index_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    order_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False
    )

    prompt_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("writing_prompts.id", ondelete="SET NULL"),
        nullable=True
    )

    task_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False
    )

    prompt_snapshot: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False
    )

    content: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=""
    )

    word_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    saved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    score: Mapped[float | None] = mapped_column(
        Numeric(4, 1),
        nullable=True
    )

    max_score: Mapped[float | None] = mapped_column(
        Numeric(4, 1),
        nullable=True
    )

    ai_result: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB,
        nullable=True
    )

    hint_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    draft_feedback_history: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default="[]"
    )

    # Relationships
    attempt: Mapped["WritingAttempt"] = relationship(
        "WritingAttempt",
        back_populates="answers"
    )
