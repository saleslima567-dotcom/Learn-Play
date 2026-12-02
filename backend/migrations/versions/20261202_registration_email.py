"""Add expiring email proofs for student registration."""
from alembic import op
import sqlalchemy as sa

revision = '20261202_registration_email'
down_revision = '20261202_issued_certificates'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'registration_email',
        sa.Column('email', sa.String(254), primary_key=True),
        sa.Column('token_digest', sa.String(64), nullable=False, unique=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.create_index('ix_registration_email_expires_at', 'registration_email', ['expires_at'], if_not_exists=True)


def downgrade():
    op.drop_table('registration_email')
