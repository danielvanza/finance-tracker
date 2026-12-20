"""Who has finished or skipped the first-run tour.

Revision ID: e4c7a1b9d352
Revises: a6d3e8f1c2b9
"""

import sqlalchemy as sa
from alembic import op

revision = "e4c7a1b9d352"
down_revision = "a6d3e8f1c2b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create tour_seen."""
    op.create_table(
        "tour_seen",
        sa.Column("person", sa.String(), nullable=False),
        sa.Column("seen_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("person"),
    )


def downgrade() -> None:
    """Drop tour_seen."""
    op.drop_table("tour_seen")
