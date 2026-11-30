"""Password reset tokens."""
from alembic import op
import sqlalchemy as sa

revision = '20261130_password_reset'
down_revision = '20261129_baseline'
branch_labels = None
depends_on = None


def upgrade():
    # init_db.py also creates new tables on deployments with the legacy bootstrap.
    op.create_table(
        'password_reset',
        sa.Column('token_digest', sa.String(64), primary_key=True),
        sa.Column('user_id', sa.String(36), sa.ForeignKey('user.id', ondelete='CASCADE'), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.create_index('ix_password_reset_user_id', 'password_reset', ['user_id'], if_not_exists=True)
    op.create_index('ix_password_reset_expires_at', 'password_reset', ['expires_at'], if_not_exists=True)


def downgrade():
    op.drop_table('password_reset')
