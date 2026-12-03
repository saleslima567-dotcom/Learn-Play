"""Keep attempt limits separate across assessment revisions."""
from alembic import context, op
import sqlalchemy as sa

revision = '20261203_assessment_revision'
down_revision = '20261202_registration_email'
branch_labels = None
depends_on = None


def upgrade():
    inspector = None if context.is_offline_mode() else sa.inspect(op.get_bind())
    for table in ('assessment', 'assessment_attempt'):
        if inspector is None or not any(col['name'] == 'revision' for col in inspector.get_columns(table)):
            op.add_column(table, sa.Column('revision', sa.Integer(), server_default='1', nullable=False))


def downgrade():
    for table in ('assessment_attempt', 'assessment'):
        op.drop_column(table, 'revision')
