"""add bean.sca_score and ean, and bloom_seconds on brew and recipe

All new columns are nullable and start NULL on existing rows.

Revision ID: d6a2f4b8c315
Revises: c5f9e3a7b214
Create Date: 2026-12-10 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'd6a2f4b8c315'
down_revision: Union[str, Sequence[str], None] = 'c5f9e3a7b214'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('bean', sa.Column('sca_score', sa.Numeric(5, 2), nullable=True))
    op.add_column('bean', sa.Column('ean', sa.Text(), nullable=True))
    op.create_check_constraint('ck_bean_sca_score_range', 'bean', 'sca_score BETWEEN 0 AND 100')
    op.create_check_constraint('ck_bean_ean_digits', 'bean', "ean ~ '^[0-9]{8,14}$'")

    for table in ('brew', 'recipe'):
        op.add_column(table, sa.Column('bloom_seconds', sa.Integer(), nullable=True))
        op.create_check_constraint(f'ck_{table}_bloom_positive', table, 'bloom_seconds > 0')
        op.create_check_constraint(f'ck_{table}_bloom_within_time', table, 'bloom_seconds <= brew_time_seconds')


def downgrade() -> None:
    """Downgrade schema."""
    for table in ('recipe', 'brew'):
        op.drop_constraint(f'ck_{table}_bloom_within_time', table, type_='check')
        op.drop_constraint(f'ck_{table}_bloom_positive', table, type_='check')
        op.drop_column(table, 'bloom_seconds')

    op.drop_constraint('ck_bean_ean_digits', 'bean', type_='check')
    op.drop_constraint('ck_bean_sca_score_range', 'bean', type_='check')
    op.drop_column('bean', 'ean')
    op.drop_column('bean', 'sca_score')
