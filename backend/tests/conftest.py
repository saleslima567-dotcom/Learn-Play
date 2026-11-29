import os

import pytest
from sqlalchemy.engine import make_url


@pytest.fixture
def database_uri(tmp_path):
    configured = os.getenv('LEARNPLAY_TEST_DATABASE_URL')
    if not configured:
        return f'sqlite:///{tmp_path / "learnplay_test.db"}'
    url = make_url(configured)
    if (url.get_backend_name() != 'postgresql' or url.host not in ('127.0.0.1', 'localhost', '::1')
            or url.database != 'learnplay_test'):
        pytest.fail('A suíte que remove tabelas exige PostgreSQL local no banco learnplay_test.')
    return configured
