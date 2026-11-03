import uuid
from datetime import date, datetime, timezone
from typing import TYPE_CHECKING
from uuid6 import uuid7
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy import String, Boolean, Date, DateTime, Integer, false, text, true

from .base import Base, TimestampMixin

if TYPE_CHECKING:
    from .payment import PaymentOrder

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

    display_name: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    gender: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True
    )

    birth_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True
    )

    hashed_password: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True, # Google OAuth don't have password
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
        default=True,
        server_default=true(),
        nullable=False
    )

    is_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
        nullable=False
    )

    role: Mapped[str] = mapped_column(
        String(20),
        default="user",
        nullable=False
    )

    tier: Mapped[str] = mapped_column(
        String(20),
        default="free",
        nullable=False
    )

    tier_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    token_version: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default=text("0"),
        nullable=False
    )

    payments: Mapped[list["PaymentOrder"]] = relationship(
        "PaymentOrder",
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="PaymentOrder.created_at.desc()"
    )

    @property
    def is_admin(self) -> bool:
        """Whether the user has the admin role, which bypasses every usage quota."""
        return self.role == "admin"

    @property
    def has_permanent_pro(self) -> bool:
        """Whether the user holds the PRO tier without an expiry date."""
        return self.tier == "pro" and self.tier_expires_at is None

    @property
    def is_pro(self) -> bool:
        if self.is_admin:
            return True
        if self.tier == "pro":
            if self.tier_expires_at is None:
                return True
            return self.tier_expires_at > datetime.now(timezone.utc)
        return False

    @property
    def avatar_initials(self) -> str:
        name = self.display_name or self.email
        if not name:
            return "U"
        parts = name.split()
        if len(parts) >= 2:
            return (parts[0][0] + parts[-1][0]).upper()
        return name[:2].upper()

