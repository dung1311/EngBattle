import uuid
from uuid6 import uuid7
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy import String, Boolean

from .base import Base, TimestampMixin

class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True
    )

    username: Mapped[str | None] = mapped_column(
        String(50),
        unique=True,
        nullable=True,
        index=True
    )

    hashed_password: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True, # Google OAuth don't have password
    )

    full_name: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    google_id: Mapped[str | None] = mapped_column(
        String(100),
        unique=True,
        index=True,
        nullable=True
    )

    avatar_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )

    @property
    def avatar_initials(self) -> str:
        if not self.full_name:
            if self.username:
                return self.username[:2].upper()
            if self.email:
                return self.email[:2].upper()
            return "U"
        parts = self.full_name.split()
        if not parts:
            return "U"
        if len(parts) == 1:
            return parts[0][:2].upper()

        return (parts[0][0] + parts[-1][0]).upper()
