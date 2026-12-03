# Python / backend/init_db.py / Python 3.12 / LearnPlay one-time database initializer
import os

from sqlalchemy import inspect

from learnplay.app import app, db, seed_demo_data, revoke_insecure_demo_sessions, purge_stale_sessions


def upgrade_existing_assessments():
    # Render installations were initialized with create_all, including databases without an Alembic stamp.
    with db.engine.begin() as connection:
        inspector = inspect(connection)
        for table in ('assessment', 'assessment_attempt'):
            if not any(column['name'] == 'revision' for column in inspector.get_columns(table)):
                connection.execute(db.text(f'ALTER TABLE {table} ADD COLUMN revision INTEGER DEFAULT 1 NOT NULL'))


def initialize_database():
    with app.app_context():
        lock_connection = db.engine.connect()
        postgres = db.engine.dialect.name == 'postgresql'
        try:
            if postgres:
                lock_connection.execute(db.text('SELECT pg_advisory_lock(274991, 1)'))
                lock_connection.commit()
            db.create_all()
            upgrade_existing_assessments()
            if os.getenv('SEED_DEMO', 'true').lower() == 'true':
                seed_demo_data()
            revoke_insecure_demo_sessions()
            purge_stale_sessions()
        finally:
            if postgres:
                lock_connection.execute(db.text('SELECT pg_advisory_unlock(274991, 1)'))
                lock_connection.commit()
            lock_connection.close()


if __name__ == '__main__':
    initialize_database()
