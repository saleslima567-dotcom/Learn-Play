# LearnPlay API

Flask REST API em `backend/learnplay/app.py`; sessão de servidor persistida no banco. `init_db.py` inicializa o esquema e os dados de demonstração uma vez antes do Gunicorn; `wsgi.py` chama essa inicialização quando executado diretamente no modo local. PostgreSQL é o padrão do Compose/Render; SQLite é usado na execução local/testes.

`python -m pip install -r requirements.txt`
`python wsgi.py` (na pasta backend)
`python -m pytest -q`

O checkout de demonstração processa Pix, crédito e débito simulados localmente, sem credenciais de pagamento. Notificações são processadas pelo worker e registradas como `sent_demo`.

## Esquema versionado

Em um banco vazio, execute `python -m alembic upgrade head` a partir de `backend/`, com `DATABASE_URL` apontando para esse banco. Para adotar a versão inicial em um banco já preenchido, primeiro valide um backup restaurável. Compare o esquema com `python check_baseline.py`. Quando a comparação confirmar a correspondência, registre a versão inicial com `python -m alembic stamp 20261129_baseline`. O stamp registra a versão sem recriar as tabelas.

O deploy atual ainda carrega as tabelas com `init_db.py`. As revisões são executadas explicitamente. A CI verifica a migração inicial e os testes da API em PostgreSQL 17. A suíte aceita `LEARNPLAY_TEST_DATABASE_URL` para um banco descartável e local chamado `learnplay_test`.
