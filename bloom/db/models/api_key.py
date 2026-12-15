"""Personal API keys that let integrations act as their owner."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, Text, func
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from bloom.db.base import Base


class ApiKey(Base):
    """A named, scoped bearer credential owned by a user (decision 27).

    Only an HMAC of the secret is stored; ``prefix`` keeps its first characters in clear so
    people can tell their keys apart. Revoked keys are kept for the record.
    """

    __tablename__ = "api_key"
    __table_args__ = (
        CheckConstraint("btrim(name) <> ''", name="ck_api_key_name_not_blank"),
        CheckConstraint("cardinality(scopes) > 0 AND scopes <@ ARRAY['read', 'write']::text[]", name="ck_api_key_scopes"),
        Index("idx_api_key_user_id", "user_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    prefix: Mapped[str] = mapped_column(Text, nullable=False)
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    scopes: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    # NULL never expires.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
