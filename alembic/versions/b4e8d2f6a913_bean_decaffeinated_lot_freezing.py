"""add bean.decaffeinated and bean_lot freshness/freezing columns

``bean.decaffeinated`` is NOT NULL with a ``false`` default, which also backfills existing
rows. The new ``bean_lot`` columns are all nullable and start NULL on existing lots.

Revision ID: b4e8d2f6a913
Revises: a7c3e9d1b582
Create Date: 2026-12-09 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b4e8d2f6a913'
down_revision: Union[str, Sequence[str], None] = 'a7c3e9d1b582'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('bean', sa.Column('decaffeinated', sa.Boolean(), nullable=False, server_default=sa.text('false')))

    op.add_column('bean_lot', sa.Column('best_bean_date', sa.Date(), nullable=True))
    op.add_column('bean_lot', sa.Column('bag_open_date', sa.Date(), nullable=True))
    op.add_column('bean_lot', sa.Column('freeze_date', sa.Date(), nullable=True))
    op.add_column('bean_lot', sa.Column('unfreeze_date', sa.Date(), nullable=True))
    op.add_column('bean_lot', sa.Column('freezing_storage_type', sa.Text(), nullable=True))
    op.add_column('bean_lot', sa.Column('frozen_notes', sa.Text(), nullable=True))
    op.create_check_constraint(
        'ck_bean_lot_freezing_storage_type',
        'bean_lot',
        "freezing_storage_type IN ('unknown', 'coffee_bag', 'coffee_jar', 'zip_lock', 'vacuum_sealed', 'tube')",
    )
    op.create_check_constraint('ck_bean_lot_unfreeze_after_freeze', 'bean_lot', 'unfreeze_date >= freeze_date')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint('ck_bean_lot_unfreeze_after_freeze', 'bean_lot', type_='check')
    op.drop_constraint('ck_bean_lot_freezing_storage_type', 'bean_lot', type_='check')
    op.drop_column('bean_lot', 'frozen_notes')
    op.drop_column('bean_lot', 'freezing_storage_type')
    op.drop_column('bean_lot', 'unfreeze_date')
    op.drop_column('bean_lot', 'freeze_date')
    op.drop_column('bean_lot', 'bag_open_date')
    op.drop_column('bean_lot', 'best_bean_date')

    op.drop_column('bean', 'decaffeinated')
