# Publicação do LearnPlay original (Cloudflare Workers Builds)

Configure o Worker existente **learnplay-original**, não crie outro app e não altere o LearnPlay 5.0 ou o Render.

- Repositório: `saleslima567-dotcom/Learn-Play`. Branch de produção: `main`, somente depois de integrar e revisar este código.
- Diretório raiz do build: `cloudflare`. Desabilite os builds de prévia para que branches de desenvolvimento não usem os recursos de produção.
- Comando de build: `npm ci && npm --prefix ../frontend ci && VITE_PASSWORD_RECOVERY_MODE=code npm --prefix ../frontend run build && npm test`
- Comando de publicação: `npx --yes wrangler@4.171.0 deploy --config wrangler.jsonc`

A configuração aponta para o banco D1 existente. O deploy normal não aplica migrações D1. Não rode a importação inicial em produção.

Mantenha `BREVO_API_KEY` como segredo e `PASSWORD_RESET_FROM_EMAIL` na configuração de execução do Worker. O build não usa a chave do Brevo. `keep_vars` mantém as variáveis já definidas no painel. `PUBLIC_APP_ORIGIN` deve coincidir com a origem pública.

Antes do primeiro deploy, registre a versão ativa para reversão. Depois, confira a página inicial, `/api/v1/health/ready`, `/api/v1/auth/password-reset/availability` e o formulário `/redefinir-senha`. A entrega de e-mail deve ser verificada separadamente com uma conta de teste autorizada.
