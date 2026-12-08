# LearnPlay original no Cloudflare: migração verificada em D1
Projeto de migração isolado. Não substituir a produção do Render com esta versão.

## Pronto para desenvolvimento
- Esquema D1 das 21 tabelas da cópia PostgreSQL, sem dados de produção no Git.
- Worker entrega os assets compilados do frontend e implementa saúde e catálogo público (listagem, filtro, paginação e detalhe). O gabarito e as aulas em rascunho não saem pelo catálogo.
- Login scrypt compatível com o formato legado, sessão rotativa, CSRF, limites de solicitação e favoritos funcionam em testes isolados. A verificação cara de senha é isolada num Durable Object SQLite privado, separado da CPU do Worker público. A confirmação de quotas e tempo da invocação ainda precisa de uma execução remota no plano Free com dados fictícios.
- Cadastro e redefinição usam códigos de uso único no corpo do e-mail. A URL enviada não carrega o código e pode ser rastreada sem transmitir a credencial no endereço. O Brevo entregou um teste aprovado e o código foi consumido com sucesso no Worker remoto. As rotas exigem remetente e segredo configurados para a origem HTTPS exata; o ambiente de teste também exige destinatário explícito.
- Matrícula grátis ou pendente, checkout simulado (Pix, crédito, débito), QR PNG não pagável, comprovante PDF, retomada e conclusão de aulas passaram no ambiente local. O renderizador privado gera documentos só depois da autorização do usuário no Worker. Eventos de matrícula e conclusão entram na outbox uma vez; não há envio de notificações habilitado.
- A avaliação corrige sem expor gabarito, limita tentativas concorrentes e separa revisões. O certificado original em HTML conserva o código da emissão e usa impressão para PDF, com link público revogável. A entrega de projeto só aceita URL HTTPS e não a visita.
- Professor pode editar os próprios cursos, aulas e avaliações, e a área administrativa exige perfil de admin. Mudanças de acesso revogam sessões; a exclusão de aluno e registros vinculados é atômica. A aplicação dessas operações no teste usou exclusivamente contas fictícias.
- O ensaio privado de importação compara o conteúdo das 21 tabelas e verifica chaves estrangeiras após todas as migrações. Por padrão, deixa sessões, tokens temporários e contadores fora da migração; perfis e demais dados da plataforma permanecem.
- O exemplo não contém identificador de banco verdadeiro, não configura domínio e mantém as URLs públicas desligadas.

## Testes locais
Instale as dependências bloqueadas em frontend/package-lock.json, compile o frontend e rode:
```
npm --prefix cloudflare ci
npm --prefix frontend ci
npm --prefix frontend run build
node --test cloudflare/tests/*.test.mjs
wrangler d1 migrations apply learnplay-d1-staging --local --config cloudflare/wrangler.example.jsonc
wrangler deploy --dry-run --config cloudflare/wrangler.example.jsonc
```

## Condições para liberar
1. Medir CPU e latência do login usando o Worker e o verificador Durable Object no plano Free, com conta fictícia. Se exceder a franquia ou o tempo, não reduzir o custo do hash nem liberar o login até ajustar o desenho. Configurar o segredo do Brevo no ambiente certo e confirmar a entrega com um destinatário aprovado. Os links não carregam mais tokens de autenticação. A moderação usa os dicionários da mesma versão da biblioteca usada no Flask, com o filtro WebAssembly executado no Durable Object privado e testes de regressão; não equivale a um classificador de contexto. Não copiar sessões, chaves de reset ou tokens antigos para um ambiente de teste público.
2. Repetir testes de aluno, professor e administrador com D1 remoto e dados fictícios, incluindo concorrência e CPU dos documentos no plano gratuito. Verificar que a outbox mantém semântica compatível antes de habilitar qualquer envio. Não misturar dados de teste aos de produção.
3. Repetir o ensaio privado com o snapshot final antes de importar. Aplicar a migração de esquema inicial, importar em ordem das chaves estrangeiras, conferir os resultados, e só então aplicar as demais migrações para evitar disparar eventos históricos. O ensaio usa SQLite em memória e não envia nada ao Cloudflare. Em caso de requisição de login após o corte, usar autenticação normal; não restaurar sessões e tokens antigos.
4. Manter a API antiga em serviço enquanto viável. Na troca, registrar o último snapshot disponível, controlar gravações concorrentes, validar contagens e jornadas, e definir reversão antes de direcionar usuários. Não desligar nem apagar a origem como efeito da publicação.

O teste de integração opcional usa Miniflare do mesmo Wrangler do dry-run: `node cloudflare/tests/runtime-smoke.mjs caminho/do/dry-run/deployed-worker.js`. Se o Miniflare não estiver resolvível via Node, informe o caminho absoluto do módulo em `MINIFLARE_MODULE`. O banco do teste é isolado e só usa dados fictícios.

O ensaio de importação lê o JSON lógico do backup por stdin, compara os registros e não divulga valores: `node cloudflare/scripts/rehearse-import.mjs`. Não passe o conteúdo do backup na linha de comando nem grave a versão descriptografada no repositório.

Para produzir SQL para um D1 novo sem copiar sessões e limiares temporários, use o mesmo pipeline privado com `--emit-import-sql`. Use um arquivo de acesso restrito durante a importação e apague-o a seguir. `verify-remote-restore.mjs` compara todo o conteúdo projetado com os resultados de consultas remotas sem imprimir valores privados.
