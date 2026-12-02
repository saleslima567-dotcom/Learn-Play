"""Keep issued certificates and preserve assessment history."""
from alembic import op
import sqlalchemy as sa

revision = '20261201_learning_records'
down_revision = '20261130_password_reset'
branch_labels = None
depends_on = None


def upgrade():
    # Existing Render deployments can already have these tables from init_db.py.
    op.create_table(
        'issued_certificate',
        sa.Column('enrollment_id', sa.String(36), sa.ForeignKey('enrollment.id', ondelete='CASCADE'),
                  primary_key=True),
        sa.Column('holder_name', sa.String(100), nullable=False),
        sa.Column('course_title', sa.String(140), nullable=False),
        sa.Column('issued_at', sa.DateTime(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.execute(sa.text(
        'INSERT INTO issued_certificate (enrollment_id, holder_name, course_title, issued_at) '
        'SELECT enrollment_id, holder_name, course_title, issued_at FROM shared_certificate '
        'WHERE enrollment_id NOT IN (SELECT enrollment_id FROM issued_certificate)'
    ))
    op.create_table(
        'assessment_revision',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('assessment_id', sa.String(36), sa.ForeignKey('assessment.id', ondelete='CASCADE'), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('title', sa.String(140), nullable=False),
        sa.Column('passing_score', sa.Integer(), nullable=False),
        sa.Column('max_attempts', sa.Integer(), nullable=False),
        sa.Column('questions', sa.JSON(), nullable=False),
        sa.UniqueConstraint('assessment_id', 'version', name='uq_assessment_revision_version'),
        if_not_exists=True,
    )
    op.create_table(
        'assessment_revision_attempt',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('revision_id', sa.String(36), sa.ForeignKey('assessment_revision.id', ondelete='CASCADE'),
                  nullable=False),
        sa.Column('student_id', sa.String(36), sa.ForeignKey('user.id', ondelete='CASCADE'), nullable=False),
        sa.Column('attempt_number', sa.Integer(), nullable=False),
        sa.Column('score', sa.Integer(), nullable=False),
        sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('revision_id', 'student_id', 'attempt_number', name='uq_assessment_revision_attempt'),
        if_not_exists=True,
    )


def downgrade():
    op.drop_table('assessment_revision_attempt')
    op.drop_table('assessment_revision')
    op.drop_table('issued_certificate')
