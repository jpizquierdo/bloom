"""add bean_lot.frozen_id and frozen_group_id

``frozen_id`` is a short code written on a frozen bag, unique across lots. Every lot with a
freeze date carries one, so existing frozen lots get a random code here. ``frozen_group_id``
links a bag with the portions frozen from it; it starts NULL.

Revision ID: c5f9e3a7b214
Revises: b4e8d2f6a913
Create Date: 2026-12-10 10:00:00.000000

"""
import secrets
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'c5f9e3a7b214'
down_revision: Union[str, Sequence[str], None] = 'b4e8d2f6a913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Copied rather than imported from bloom.domain.freezing, so this migration keeps working
# if the app's code generator changes later.
_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('bean_lot', sa.Column('frozen_id', sa.Text(), nullable=True))
    op.add_column('bean_lot', sa.Column('frozen_group_id', sa.Uuid(), nullable=True))
    op.create_index('uq_bean_lot_frozen_id', 'bean_lot', ['frozen_id'], unique=True)

    conn = op.get_bind()
    ids = conn.execute(sa.text("SELECT id FROM bean_lot WHERE freeze_date IS NOT NULL")).scalars().all()
    used: set[str] = set()
    for lot_id in ids:
        code = "".join(secrets.choice(_ALPHABET) for _ in range(6))
        while code in used:
            code = "".join(secrets.choice(_ALPHABET) for _ in range(6))
        used.add(code)
        conn.execute(sa.text("UPDATE bean_lot SET frozen_id = :code WHERE id = :id"), {"code": code, "id": lot_id})


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('uq_bean_lot_frozen_id', table_name='bean_lot')
    op.drop_column('bean_lot', 'frozen_group_id')
    op.drop_column('bean_lot', 'frozen_id')
