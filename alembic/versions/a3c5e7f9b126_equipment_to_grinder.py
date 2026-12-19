"""replace equipment with grinder

The grinder is the only gear brews and recipes reference, so the generic ``equipment`` table
becomes ``grinder``. Non-grinder rows are deleted (any ``grinder_id`` pointing at one is nulled
by the ``ON DELETE SET NULL`` FKs), then the table is renamed in place: ids are kept and the FKs
follow the rename. Downgrade restores the table and its ``type`` column with every row set to
``'grinder'``; the deleted rows cannot be restored.

Revision ID: a3c5e7f9b126
Revises: f2a7d5c9e814
Create Date: 2026-12-19 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'a3c5e7f9b126'
down_revision: Union[str, Sequence[str], None] = 'f2a7d5c9e814'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("DELETE FROM equipment WHERE type <> 'grinder'")
    op.drop_constraint('ck_equipment_type', 'equipment', type_='check')
    op.drop_column('equipment', 'type')
    op.rename_table('equipment', 'grinder')
    op.execute('ALTER TABLE grinder RENAME CONSTRAINT equipment_pkey TO grinder_pkey')
    op.execute('ALTER SEQUENCE equipment_id_seq RENAME TO grinder_id_seq')


def downgrade() -> None:
    """Downgrade schema."""
    op.execute('ALTER SEQUENCE grinder_id_seq RENAME TO equipment_id_seq')
    op.execute('ALTER TABLE grinder RENAME CONSTRAINT grinder_pkey TO equipment_pkey')
    op.rename_table('grinder', 'equipment')
    op.add_column('equipment', sa.Column('type', sa.Text(), nullable=False, server_default=sa.text("'grinder'")))
    op.alter_column('equipment', 'type', server_default=None)
    op.create_check_constraint(
        'ck_equipment_type', 'equipment', "type IN ('grinder', 'espresso_machine', 'kettle', 'other')"
    )
