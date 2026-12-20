"""Notes on a month's plan, per category and for the month.

Revision ID: a2c5e8f1b374
Revises: e4c7a1b9d352
"""

import sqlalchemy as sa
from alembic import op

revision = "a2c5e8f1b374"
down_revision = "e4c7a1b9d352"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create plan_notes."""
    op.create_table(
        "plan_notes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["category_id"], ["categories.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("category_id", "month"),
    )
    op.create_index(
        "uq_plan_notes_month_note",
        "plan_notes",
        ["month"],
        unique=True,
        sqlite_where=sa.text("category_id IS NULL"),
    )


def downgrade() -> None:
    """Drop plan_notes."""
    op.drop_index("uq_plan_notes_month_note", table_name="plan_notes")
    op.drop_table("plan_notes")
