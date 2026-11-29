"""Compare an existing database against the schema before stamping the baseline."""
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext

from learnplay.app import app, db


def main():
    with app.app_context(), db.engine.connect() as connection:
        context = MigrationContext.configure(connection)
        differences = compare_metadata(context, db.metadata)
        for difference in differences:
            print(difference)
        if differences:
            raise SystemExit('O esquema tem diferenças. Revise antes de marcar a versão inicial.')
        print('O esquema corresponde ao modelo atual.')


if __name__ == '__main__':
    main()
