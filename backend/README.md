# LearnPlay API · implementação original em Flask

**[Abrir a versão pública no Cloudflare](https://learnplay-original.saleslima567.workers.dev/)**. A publicação atual usa Workers e D1. As instruções abaixo são específicas do backend Flask deste repositório.

Flask REST API em `backend/learnplay/app.py`; sessão de servidor persistida no banco. `init_db.py` inicializa o esquema e os dados de demonstração uma vez antes do Gunicorn; `wsgi.py` chama essa inicialização quando executado diretamente no modo local. PostgreSQL é o padrão do Compose/Render; SQLite é usado na execução local/testes.

`python -m pip install -r requirements.txt`
`python wsgi.py` (na pasta backend)
`python -m pytest -q`

O checkout de demonstração processa Pix, crédito e débito simulados localmente, sem credenciais de pagamento. O worker registra notificações demonstrativas de eventos de curso como `sent_demo`. A API web envia os e-mails transacionais de cadastro e recuperação via Brevo.

A implementação do banco de dados do LearnPlay teve apoio de inteligência artificial.

## Esquema versionado

Em um banco vazio, execute `python -m alembic upgrade head` a partir de `backend/`, com `DATABASE_URL` apontando para esse banco. Para adotar a versão inicial em um banco já preenchido, primeiro valide um backup restaurável. Compare o esquema com `python check_baseline.py`. Quando a comparação confirmar a correspondência, registre a versão inicial com `python -m alembic stamp 20261129_baseline`. O stamp registra a versão sem recriar as tabelas.

Na implantação em Flask, `init_db.py` inicializa o esquema. Em bases existentes, ele acrescenta a coluna `revision` a `assessment` e `assessment_attempt` e aplica a versão 1 aos registros anteriores. A revisão `20261203_assessment_revision` aplica a mesma mudança pelo Alembic. A CI valida as migrações, a correspondência do esquema e os testes da API em PostgreSQL 17. A suíte aceita `LEARNPLAY_TEST_DATABASE_URL` para um banco descartável e local chamado `learnplay_test`.


## E-mails no backend Flask (implantação anterior no Render)

Configure o envio pela API HTTPS da Brevo. Verifique um remetente em **Senders, Domains & Dedicated IPs** na Brevo e deixe o rastreamento de cliques desativado para os e-mails de autenticação. Em **Environment** no serviço LearnPlay original, cadastre:

| Variável | Valor |
| --- | --- |
| `BREVO_API_KEY` | Chave da API criada na Brevo |
| `PASSWORD_RESET_FROM_EMAIL` | E-mail remetente verificado |
| `PUBLIC_APP_ORIGIN` | Origem HTTPS da instância Flask em configuração, sem barra final |

Em **Criar conta**, a pessoa informa o e-mail e recebe um link válido por 60 minutos. A conta só é criada quando ela abre esse link e define o nome e a senha. O link anterior só é substituído quando o provedor aceita o novo envio. Se o reenvio falhar, o link anterior continua válido até o prazo original. Sem um provedor configurado, a API recusa pedidos de envio para cadastro. As contas existentes mantêm o acesso e a recuperação de senha. Na mesma aba, após sair da conta, a interface reconhece o e-mail da sessão recém-encerrada e oferece os atalhos para entrar ou recuperar a senha. Em sessões novas, a resposta pública é genérica.

O botão **Esqueci minha senha** fica visível no login. Até o envio ser configurado, a tela informa que a recuperação está indisponível. A configuração é lida na inicialização do serviço. Após o deploy, confira a entrega e o login com a nova senha usando uma conta própria. Em caso de erro transitório de rede ou resposta HTTP 500, 502, 503 ou 504 do provedor, o serviço tenta enviar a recuperação mais uma vez com o mesmo link. O aviso da tela é genérico para endereços existentes e inexistentes. O token bruto fica no link enviado e na memória durante a operação. O banco guarda o hash. Os dois fluxos têm respostas genéricas, limites de solicitações e tokens de uso único. Em produção, não inclua tokens em logs nem publique a chave da Brevo.

No cadastro, o filtro multilíngue é aplicado ao nome, à parte do e-mail antes do `@` e à senha. A redefinição verifica a nova senha. Os valores originais seguem para os fluxos normais de autenticação, sem transformação pelo filtro. Contas já existentes continuam podendo entrar com as credenciais atuais.


## Certificados e projetos do aluno

Concluídas as aulas, a API permite emitir o certificado e revisar o nome completo. A emissão registra os dados do documento para consultas posteriores. A página HTML permite impressão ou salvamento em PDF A4 pelo navegador. O link público de verificação só é gerado quando solicitado pelo aluno e pode ser desativado sem apagar o certificado.

O link de **Meu projeto** fica na ficha privada do aluno e serve para reabrir o trabalho. É um registro opcional, independente da emissão do certificado.

## Catálogo, avaliações e indisponibilidade do banco

- **Catálogo:** `GET /api/v1/courses` retorna `items` e `next_cursor`. Envie o cursor no parâmetro `cursor` para buscar a próxima página. Um cursor vazio no resultado indica o fim da listagem.
- **Avaliações:** a edição de questões ou das regras de correção abre uma nova versão. O limite de tentativas vale para a versão atual e os resultados anteriores permanecem no banco. O painel de autoria fornece o gabarito apenas ao professor responsável e ao administrador.
- **Indisponibilidade:** a API retorna HTTP 503 em JSON em caso de falha operacional ou timeout de conexão com o banco. `/api/v1/health/live` verifica o processo, e `/api/v1/health/ready` consulta o banco.
