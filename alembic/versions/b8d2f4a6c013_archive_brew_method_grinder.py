"""add is_active to brew_method and grinder

Lets a method or grinder be archived: it stays on the brews and recipes that used it, but can no
longer be picked for new ones. Existing rows start active.

Revision ID: b8d2f4a6c013
Revises: a3c5e7f9b126
Create Date: 2026-12-19 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b8d2f4a6c013'
down_revision: Union[str, Sequence[str], None] = 'a3c5e7f9b126'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('brew_method', sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('true')))
    op.add_column('grinder', sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('true')))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('grinder', 'is_active')
    op.drop_column('brew_method', 'is_active')
