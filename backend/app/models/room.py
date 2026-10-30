import uuid
from datetime import datetime
from uuid6 import uuid7
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy import String, Boolean, Integer, DateTime, ForeignKey, UniqueConstraint, func, Text
from typing import TYPE_CHECKING
from .base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.user import User
    from app.models.exam import Exam
    from app.models.battle import BattleSubmission, BattleResult

PARTICIPANT_BATTLE_STATUSES = ("in_battle", "submitted")

class Room(Base, TimestampMixin):
    __tablename__ = "rooms"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    room_code: Mapped[str] = mapped_column(
        String(6),
        unique=True,
        index=True,
        nullable=False
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )

    host_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    exam_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("exams.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    sentence_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=5
    )

    max_players: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=2
    )

    has_password: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )

    password_hash: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True
    )

    status: Mapped[str] = mapped_column(
        String(20),
        default="waiting",
        nullable=False,
        index=True
        # waiting, in_progress, evaluating, finished, cancelled
    )

    match_duration_minutes: Mapped[int] = mapped_column(
        Integer,
        default=15,
        nullable=False
    )

    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    evaluation_error: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    evaluation_attempts: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False
    )

    # Relationships
    host: Mapped["User"] = relationship(
        "User",
        foreign_keys=[host_id]
    )
    exam: Mapped["Exam | None"] = relationship(
        "Exam",
        foreign_keys=[exam_id]
    )
    participants: Mapped[list["RoomParticipant"]] = relationship(
        "RoomParticipant",
        back_populates="room",
        cascade="all, delete-orphan",
        order_by="RoomParticipant.joined_at"
    )
    submissions: Mapped[list["BattleSubmission"]] = relationship(
        "BattleSubmission",
        back_populates="room",
        cascade="all, delete-orphan"
    )
    results: Mapped[list["BattleResult"]] = relationship(
        "BattleResult",
        back_populates="room",
        cascade="all, delete-orphan"
    )

class RoomParticipant(Base):
    __tablename__ = "room_participants"
    __table_args__ = (
        UniqueConstraint("room_id", "user_id", name="uq_room_participant"),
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

    role: Mapped[str] = mapped_column(
        String(20),
        default="player",
        nullable=False
        # host, player, spectator
    )

    is_ready: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )

    current_sentence_index: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(20),
        default="joined",
        nullable=False
        # joined, ready, in_battle, submitted, left, kicked, blocked
    )

    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # Relationships
    room: Mapped["Room"] = relationship(
        "Room",
        back_populates="participants"
    )
    user: Mapped["User"] = relationship(
        "User"
    )
