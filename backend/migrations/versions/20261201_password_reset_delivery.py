"""Persist pending password-reset mail attempts."""
from alembic import op
import sqlalchemy as sa

revision = '20261201_password_reset_delivery'
down_revision = '20261201_learning_records'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'password_reset_delivery',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('user_id', sa.String(36), sa.ForeignKey('user.id', ondelete='CASCADE'), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('next_attempt_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        if_not_exists=True,
    )
    for column in ('user_id', 'next_attempt_at'):
        op.create_index(f'ix_password_reset_delivery_{column}', 'password_reset_delivery', [column], if_not_exists=True)


def downgrade():
    op.drop_table('password_reset_delivery')
