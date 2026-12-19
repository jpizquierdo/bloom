"""rename brew category filter to pourover, add moka

"filter" names a roast type, not a brewing family: the category becomes ``pourover``. ``moka``
is added for moka pots. Downgrade maps ``pourover`` back to ``filter`` and refuses to run while a
method uses ``moka``, which the old constraint cannot hold.

Revision ID: f2a7d5c9e814
Revises: e8b3f1a6c927
Create Date: 2026-12-19 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'f2a7d5c9e814'
down_revision: Union[str, Sequence[str], None] = 'e8b3f1a6c927'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_constraint('ck_brew_method_category', 'brew_method', type_='check')
    op.execute("UPDATE brew_method SET category = 'pourover' WHERE category = 'filter'")
    op.create_check_constraint(
        'ck_brew_method_category', 'brew_method', "category IN ('espresso', 'pourover', 'immersion', 'moka')"
    )


def downgrade() -> None:
    """Downgrade schema."""
    moka = op.get_bind().execute(sa.text("SELECT name FROM brew_method WHERE category = 'moka'")).scalars().all()
    if moka:
        raise RuntimeError(
            f"Cannot downgrade: brew methods {moka} use the 'moka' category. Recategorize or delete them first."
        )
    op.drop_constraint('ck_brew_method_category', 'brew_method', type_='check')
    op.execute("UPDATE brew_method SET category = 'filter' WHERE category = 'pourover'")
    op.create_check_constraint(
        'ck_brew_method_category', 'brew_method', "category IN ('espresso', 'filter', 'immersion')"
    )
