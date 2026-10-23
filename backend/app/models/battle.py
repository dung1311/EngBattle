import uuid
from datetime import datetime
from uuid6 import uuid7
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy import Integer, Text, Float, DateTime, ForeignKey, UniqueConstraint, func
from .base import Base

class BattleSubmission(Base):
    __tablename__ = "battle_submissions"
    __table_args__ = (
        UniqueConstraint("room_id", "user_id", "sentence_index", name="uq_user_room_sentence"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    sentence_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("exam_sentences.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    sentence_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False
    )

    translated_text: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    time_spent_seconds: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False
    )

    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    room: Mapped["Room"] = relationship(
        "Room",
        back_populates="submissions"
    )
    user: Mapped["User"] = relationship(
        "User"
    )
    sentence: Mapped["ExamSentence"] = relationship(
        "ExamSentence"
    )

class BattleResult(Base):
    __tablename__ = "battle_results"
    __table_args__ = (
        UniqueConstraint("room_id", "user_id", name="uq_room_user_result"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    total_score: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False
    )

    accuracy_score: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False
    )

    grammar_score: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False
    )

    vocabulary_score: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False
    )

    naturalness_score: Mapped[float] = mapped_column(
        Float,
        default=0.0,
        nullable=False
    )

    ai_feedback: Mapped[dict | None] = mapped_column(
        JSONB,
        nullable=True
    )

    sentence_evaluations: Mapped[list | None] = mapped_column(
        JSONB,
        nullable=True
    )

    rank: Mapped[int] = mapped_column(
        Integer,
        default=1,
        nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    room: Mapped["Room"] = relationship(
        "Room",
        back_populates="results"
    )
    user: Mapped["User"] = relationship(
        "User"
    )
