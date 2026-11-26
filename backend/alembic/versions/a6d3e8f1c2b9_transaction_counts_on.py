"""The day a payment counts on when a person moved it to another financial month.

Revision ID: a6d3e8f1c2b9
Revises: c8a1f5d2e7b4
"""
from alembic import op
import sqlalchemy as sa

revision = "a6d3e8f1c2b9"
down_revision = "c8a1f5d2e7b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("transactions") as batch:
        batch.add_column(sa.Column("counts_on", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("transactions") as batch:
        batch.drop_column("counts_on")
