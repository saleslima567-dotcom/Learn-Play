from alembic import context

from learnplay.app import app, db


with app.app_context():
    if context.is_offline_mode():
        context.configure(url=db.engine.url, target_metadata=db.metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
    else:
        with db.engine.connect() as connection:
            context.configure(connection=connection, target_metadata=db.metadata)
            with context.begin_transaction():
                context.run_migrations()
