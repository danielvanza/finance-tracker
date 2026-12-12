"""The day a payment counts on when a person moved it to another financial month.

Revision ID: a6d3e8f1c2b9
Revises: c8a1f5d2e7b4
"""

import sqlalchemy as sa
from alembic import op

revision = "a6d3e8f1c2b9"
down_revision = "c8a1f5d2e7b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add the column, empty: every payment counts on its bank date."""
    with op.batch_alter_table("transactions") as batch:
        batch.add_column(sa.Column("counts_on", sa.Date(), nullable=True))


def downgrade() -> None:
    """Drop the column: every payment counts on its bank date again."""
    with op.batch_alter_table("transactions") as batch:
        batch.drop_column("counts_on")
