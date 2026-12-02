"""Persist the information printed on issued course certificates."""
from alembic import op
import sqlalchemy as sa

revision = '20261202_issued_certificates'
down_revision = '20261130_password_reset'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'issued_certificate',
        sa.Column('enrollment_id', sa.String(36), sa.ForeignKey('enrollment.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('holder_name', sa.String(100), nullable=False),
        sa.Column('course_title', sa.String(140), nullable=False),
        sa.Column('duration_minutes', sa.Integer(), nullable=False),
        sa.Column('issued_at', sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )


def downgrade():
    op.drop_table('issued_certificate')
