"""User account model (role-based, soft-deletable)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, Integer, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from bloom.db.base import Base

if TYPE_CHECKING:
    from bloom.db.models.bean import Bean
    from bloom.db.models.recipe import Recipe


class User(Base):
    """An account with a role (``admin`` / ``user``); owns beans and brews.

    Users are never hard-deleted — ``is_active`` toggles access instead — so
    brew history is always preserved.
    """

    __tablename__ = "user"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'user')", name="ck_user_role"),
        CheckConstraint("btrim(username) <> ''", name="ck_user_username_not_blank"),
        Index("uq_user_username_lower", text("lower(username)"), unique=True),
        Index("uq_user_email_lower", text("lower(email)"), unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    # Login handle, unique case-insensitively. Set by an admin, or derived from the IdP's
    # claims when OIDC creates the account.
    username: Mapped[str] = mapped_column(Text, nullable=False)
    hashed_password: Mapped[str] = mapped_column(Text, nullable=False)
    # Bumped on every password change; a reset token issued before it is refused, which is
    # what makes a reset link single-use. Stamped from the app clock, the same one that
    # signs the tokens it is compared against — the server_default only backfills old rows.
    password_changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(UTC), server_default=func.now()
    )
    # The OIDC ``sub`` this account is linked to; set on its first SSO login.
    oidc_subject: Mapped[str | None] = mapped_column(Text, nullable=True, unique=True)
    role: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'user'"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    beans: Mapped[list[Bean]] = relationship(back_populates="owner")
    recipes: Mapped[list[Recipe]] = relationship(back_populates="owner")

    # Set per request by ``get_current_user``, never stored: an API key acts as its owner
    # without admin rights (decision 27).
    via_api_key = False

    @property
    def is_admin(self) -> bool:
        """True for an admin signed in with a session token (not an API key)."""
        return self.role == "admin" and not self.via_api_key
