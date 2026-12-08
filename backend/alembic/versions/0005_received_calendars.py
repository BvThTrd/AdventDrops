"""received calendars

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-05 14:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "received_calendars",
        sa.Column("invite_id", sa.Integer(), nullable=False),
        sa.Column("calendar_id", sa.Integer(), nullable=False),
        sa.Column("opened_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["calendar_id"],
            ["calendars.id"],
            name=op.f("fk_received_calendars_calendar_id_calendars"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["invite_id"],
            ["invite_codes.id"],
            name=op.f("fk_received_calendars_invite_id_invite_codes"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("invite_id", "calendar_id", name=op.f("pk_received_calendars")),
    )
    op.create_index(
        op.f("ix_received_calendars_calendar_id"),
        "received_calendars",
        ["calendar_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_received_calendars_calendar_id"), table_name="received_calendars")
    op.drop_table("received_calendars")
