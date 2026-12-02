# LearnPlay API

Flask REST API em `backend/learnplay/app.py`; sessão de servidor persistida no banco. `init_db.py` inicializa o esquema e os dados de demonstração uma vez antes do Gunicorn; `wsgi.py` chama essa inicialização quando executado diretamente no modo local. PostgreSQL é o padrão do Compose/Render; SQLite é usado na execução local/testes.

`python -m pip install -r requirements.txt`
`python wsgi.py` (na pasta backend)
`python -m pytest -q`

O checkout de demonstração processa Pix, crédito e débito simulados localmente, sem credenciais de pagamento. Notificações são processadas pelo worker e registradas como `sent_demo`.

## Esquema versionado

Em um banco vazio, execute `python -m alembic upgrade head` a partir de `backend/`, com `DATABASE_URL` apontando para esse banco. Para adotar a versão inicial em um banco já preenchido, primeiro valide um backup restaurável. Compare o esquema com `python check_baseline.py`. Quando a comparação confirmar a correspondência, registre a versão inicial com `python -m alembic stamp 20261129_baseline`. O stamp registra a versão sem recriar as tabelas.

O deploy atual ainda carrega as tabelas com `init_db.py`. As revisões são executadas explicitamente. A CI verifica a migração inicial e os testes da API em PostgreSQL 17. A suíte aceita `LEARNPLAY_TEST_DATABASE_URL` para um banco descartável e local chamado `learnplay_test`.


## Recuperação de senha no Render

Configure o envio pela API HTTPS da Brevo. Verifique um remetente em **Senders, Domains & Dedicated IPs** na Brevo e deixe o rastreamento de cliques desativado para os e-mails de recuperação. Em **Environment** no serviço LearnPlay original, cadastre:

| Variável | Valor |
| --- | --- |
| `BREVO_API_KEY` | Chave da API criada na Brevo |
| `PASSWORD_RESET_FROM_EMAIL` | E-mail remetente verificado |
| `PUBLIC_APP_ORIGIN` | `https://learnplay-lzk9.onrender.com` |

O botão **Esqueci minha senha** fica visível no login. Até o envio ser configurado, a tela informa que a recuperação está indisponível. A configuração é lida na inicialização do serviço. Após o deploy, confira a entrega e o login com a nova senha usando uma conta própria. O aviso da tela é genérico para endereços existentes e inexistentes. O token bruto fica apenas no link enviado e na memória durante a operação. O banco guarda o hash. Em produção, não inclua tokens em logs nem publique a chave da Brevo.

Quando o Brevo falha temporariamente, o LearnPlay registra a tentativa e tenta reenviar o mesmo link enquanto ele estiver válido. O Gunicorn processa a fila durante o funcionamento do serviço.

No cadastro, o filtro multilíngue é aplicado ao nome, à parte do e-mail antes do `@` e à senha. A redefinição verifica a nova senha. Os valores originais seguem para os fluxos normais de autenticação, sem transformação pelo filtro. Contas já existentes continuam podendo entrar com as credenciais atuais.
