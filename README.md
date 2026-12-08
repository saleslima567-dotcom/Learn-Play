<div align="center">

# LearnPlay

**Aprender abre caminhos.**

Plataforma acadêmica de cursos online com aulas escritas, atividades por módulo e acompanhamento de progresso. O aluno pode praticar, retomar as aulas e emitir um certificado compartilhável. O professor pode escrever aulas e preparar avaliações pelo painel.

[![LearnPlay Quality](https://github.com/saleslima567-dotcom/Learn-Play/actions/workflows/quality.yml/badge.svg)](https://github.com/saleslima567-dotcom/Learn-Play/actions/workflows/quality.yml)
![Status](https://img.shields.io/badge/status-prot%C3%B3tipo%20acad%C3%AAmico-87283f?style=flat)
![Frontend](https://img.shields.io/badge/frontend-React%20%2B%20TypeScript-87283f?style=flat)
![Publicação](https://img.shields.io/badge/publica%C3%A7%C3%A3o-Cloudflare%20Workers%20%2B%20D1-222222?style=flat)

**[Acessar o LearnPlay](https://learnplay-original.saleslima567.workers.dev/)** · **[Arquitetura](./01_Passo_1_Arquitetura.md)** · **[Contrato da API](./contratos/openapi.yaml)**

</div>

---

## Sobre o projeto

O **LearnPlay** é um protótipo acadêmico de plataforma de aprendizagem online. A aplicação reúne o fluxo de quem procura um curso, acompanha aulas e conclui atividades com as ferramentas de quem cria conteúdos e administra a plataforma.

A versão pública tem uma **SPA em React** e uma **API REST no Cloudflare Workers**, com dados persistidos em **D1**. O backend Flask documentado neste repositório é a implementação original, também disponível para execução local. As duas implementações usam autorização por perfil e oferecem fluxos demonstrativos de matrícula e aprendizagem. A interface utiliza uma identidade em **vinho e grafite**, com alternância entre temas claro e escuro e ajustes de acessibilidade.

Os pagamentos são demonstrativos, e as aulas do catálogo usam materiais escritos. A confirmação de cadastro e a recuperação de senha usam envio transacional pelo Brevo.

A implementação do banco de dados do LearnPlay teve apoio de inteligência artificial.

### Publicação de 6 de dezembro de 2026

- O LearnPlay original passou a ser servido no Cloudflare Workers, com Cloudflare D1. Use o novo endereço público e entre novamente: as contas foram migradas, mas as sessões antigas não.
- Na versão pública, o e-mail de cadastro e recuperação traz um código de uso único para colar no formulário.

### Atualizações de 2 e 3 de dezembro de 2026

- A sala de aula passou a reunir **13 aulas, oito desafios práticos e 24 questões nos quatro cursos iniciais**. A aba **Atividades** dá acesso às revisões, e a última aula de cada módulo também oferece um atalho. [Mudanças na sala de aula](https://github.com/saleslima567-dotcom/Learn-Play/pull/45)
- A revisão da auditoria acrescentou edição de aulas e avaliações, tentativas por versão, respostas sincronizadas entre abas, paginação do catálogo e CPF fictício opcional no checkout. Também trouxe correções no reenvio de e-mails e na resposta da API quando o banco fica indisponível. [Correções da auditoria](https://github.com/saleslima567-dotcom/Learn-Play/pull/46)

### Confirmação de e-mail e recuperação de senha

Ao selecionar **Criar conta**, informe um e-mail ao qual você tenha acesso. Abra a página de confirmação e cole o código do e-mail para definir seu nome completo e sua senha. O código de cadastro expira em 60 minutos e funciona uma vez. Se o provedor recusar o reenvio, o código anterior continua válido até o fim do prazo original. A confirmação se aplica a novas contas. Para quem já tem conta, a tela de cadastro oferece atalhos para entrar ou recuperar a senha.

Quando o envio transacional está configurado, abra **Entrar → Esqueci minha senha** e informe o e-mail cadastrado. Abra a página de redefinição e cole o código do e-mail. O código funciona uma vez e expira em 30 minutos. Ao salvar, as sessões anteriores da conta são encerradas. Depois, entre com a senha nova. O serviço repete o envio uma vez quando o provedor apresenta uma falha transitória.

Na versão pública, a confirmação de cadastro e a recuperação de senha usam o mesmo remetente transacional do Brevo. As contas internas de demonstração com endereço `@learnplay.local` seguem o procedimento administrativo de credenciais.

## Funcionalidades

| Perfil | Recursos disponíveis |
| --- | --- |
| **Visitante** | Explorar o catálogo, buscar cursos por título, assunto ou aula e filtrar por objetivo e nível. Ver pré-requisitos, aulas, preço e docente de cada curso. |
| **Aluno** | Matricular-se, salvar favoritos, retomar aulas, acompanhar a conclusão, responder avaliações e emitir certificado. |
| **Professor** | Criar rascunhos, escrever e editar aulas, configurar questões com alternativas e publicar cursos. |
| **Administrador** | Consultar usuários, alterar perfis, suspender ou reativar contas e excluir contas de aluno com confirmação. |

### Aulas, prática e progresso

- **Meus cursos** mostra a última aula acessada, o percentual de conclusão e um gráfico de progresso das matrículas ativas. O aluno pode retomar o curso ou revisar aulas concluídas.
- **Aulas escritas em módulos** para Python, Git e GitHub, Design de interfaces e Comunicação e liderança. Cada aula do catálogo tem um objetivo, um exemplo explicado passo a passo, um erro comum e um exercício com critérios de conferência. A aula sobre componentes e estados inclui um protótipo de formulário que permite experimentar a validação e a confirmação.
- **Python do zero ao primeiro projeto** inclui exercícios com feedback, um resumo para baixar e o código do projeto de lista de tarefas (`tarefas.py`).
- **Atividades** reúne as revisões e práticas na sala de aula. Cada um dos oito módulos do catálogo inicial apresenta três questões na mesma página, com correção comentada, pontuação e atalhos para as aulas relacionadas. A revisão também pode ser aberta no fim da última aula do módulo. As respostas ficam no navegador e são sincronizadas entre abas. As avaliações dos professores têm correção na API e um limite de tentativas por versão.
- **Desafios práticos** fecham os módulos com um problema para resolver, critérios de conferência e uma solução comentada para comparar com o próprio trabalho.
- Nos cursos com projeto, o aluno que conclui as aulas pode guardar um link privado na seção **Meu projeto** e reabrir o trabalho depois. Esse registro é opcional.
- **Certificados** podem ser emitidos após concluir todas as aulas. Em **Meus cursos**, selecione **Ver conclusão**, confirme o nome completo e clique em **Emitir certificado**. O certificado usa a identidade visual do LearnPlay, mostra o código, a data de emissão e a carga horária quando registrada. O aluno pode corrigir o nome, imprimir ou salvar em PDF A4 e gerar ou desativar um link público de verificação.
- **Favoritos** exibe os cursos salvos em uma grade responsiva. As páginas **Ajuda** e **Sobre** explicam os recursos da plataforma, com perguntas por assunto e atalhos para recuperação de senha e Meus cursos.
- **Interface** responsiva, com temas claro e escuro, foco visível e respeito à preferência por movimento reduzido.

### Matrícula e pagamento simulado

1. Em cursos gratuitos, o aluno recebe acesso assim que se matricula. Em cursos pagos, a matrícula fica pendente até a confirmação da simulação.
2. No checkout, escolha **Pix** com QR Code de teste ou **cartão de crédito ou débito**. Você pode preencher um CPF fictício em qualquer método. No cartão, é possível preencher nome completo, número, validade e CVV com os dados fictícios de exemplo. Esses campos ficam no navegador.
3. Confira o curso, a forma escolhida e o valor no resumo. Ao confirmar, a plataforma libera as aulas e disponibiliza o **comprovante de pagamento simulado em PDF** na confirmação e em **Meus cursos**.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, HTML e CSS |
| **Componentes e visual** | Tailwind CSS 4, componentes shadcn/ui, Lucide React |
| **Interações** | Motion, Sonner |
| **Dados e formulários** | TanStack Query, React Hook Form, Zod |
| **Gráficos** | Recharts (carregado sob demanda no painel do aluno) |
| **API** | Cloudflare Workers na versão pública; Python 3.12, Flask e SQLAlchemy na implementação original |
| **QR Code e comprovante** | qrcode e pdf-lib na versão pública; qrcode e ReportLab na implementação original |
| **Persistência** | Cloudflare D1 na versão pública; PostgreSQL no Docker Compose/Render original; SQLite no ambiente local e de testes |
| **E-mails transacionais** | Brevo via API HTTPS para cadastro e recuperação de senha |
| **Infraestrutura e qualidade** | Cloudflare Workers e D1 na publicação; Docker, GitHub Actions e pytest no fluxo da versão original |

## Arquitetura da implementação original (Flask)

```mermaid
flowchart LR
    P["Visitante / Aluno / Professor / Admin"] --> UI["Frontend React + TypeScript"]
    UI -->|"HTTP /api/v1"| API["API REST Flask"]
    API <--> DB[("PostgreSQL / SQLite local")]
    Worker["Worker de notificações demonstrativas"] <--> DB
```

O frontend chama a API pelo prefixo `/api/v1`. No **Render**, o `Dockerfile` da raiz compila o frontend com Vite; o Flask entrega os arquivos estáticos e a API no mesmo serviço. No **Docker Compose**, o frontend Vite, a API, o PostgreSQL e o worker executam em serviços separados.

O código do protótipo mantém parte das regras e dos modelos concentrada em `backend/learnplay/app.py`. Os documentos de arquitetura descrevem também a **estrutura-alvo**, que não deve ser confundida com todos os componentes já implementados.

### Estrutura principal

```text
Learn-Play/
├── .github/workflows/quality.yml   # Build e testes automatizados
├── frontend/
│   ├── src/
│   │   ├── components/              # Páginas de catálogo e componentes de UI
│   │   ├── features/                # Catálogo, aula, progresso e checkout
│   │   ├── motion/                  # Comportamento de animações
│   │   ├── main.tsx                 # Aplicação React e navegação
│   │   ├── model.ts                 # Tipos de domínio compartilhados
│   │   ├── style.css                # Estilos base e responsividade
│   │   └── design-refresh.css       # Identidade visual vinho/grafite
│   └── package.json
├── backend/
│   ├── learnplay/app.py             # Modelos, regras e endpoints Flask
│   ├── learnplay/demo_payments.py   # QR Code e comprovantes PDF
│   ├── tests/test_api.py            # Testes da API
│   ├── init_db.py                   # Inicialização de dados e esquema
│   ├── worker.py                    # Outbox demonstrativa
│   └── wsgi.py
├── contratos/openapi.yaml          # Contrato da API
├── diagramas/                      # Diagramas Mermaid
├── adrs/                           # Registros de decisões arquiteturais
├── compose.yaml                    # Ambiente local com PostgreSQL
├── Dockerfile                      # Build de produção
└── render.yaml                     # Configuração do Render
```

## Como executar

### Opção 1 — Docker Compose

**Pré-requisito:** Docker com Docker Compose.

Na raiz do repositório:

```bash
git clone https://github.com/saleslima567-dotcom/Learn-Play.git
cd Learn-Play
cp .env.example .env
docker compose up --build
```

No Windows PowerShell, substitua `cp .env.example .env` por `Copy-Item .env.example .env`.

| Serviço | Endereço local |
| --- | --- |
| **Aplicação** | [http://localhost:5173](http://localhost:5173) |
| **Health check da API** | [http://localhost:5000/api/v1/health/ready](http://localhost:5000/api/v1/health/ready) |

Os valores de `.env.example` são **apenas para desenvolvimento local**. Troque as credenciais e os segredos antes de utilizar um ambiente compartilhado.

Para encerrar:

```bash
docker compose down
```

**Atenção:** `docker compose down -v` também remove os volumes locais, incluindo os dados do PostgreSQL usados pelo Compose.

### Opção 2 — Sem Docker

**Pré-requisitos:** Node.js 24+, Python 3.12+ e npm.

Inicie a API no primeiro terminal:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python wsgi.py
```

Em outro terminal, na raiz do repositório:

```bash
cd frontend
npm ci
npm run dev
```

Acesse [http://localhost:5173](http://localhost:5173). O Vite encaminha `/api` para `http://localhost:5000`. Sem Docker, a aplicação usa **SQLite local**.

### Contas de demonstração

Quando os dados de demonstração estão habilitados (`SEED_DEMO=true`), existem perfis de aluno, professor e administrador. Em ambiente local, a tela de login apresenta credenciais demonstrativas.

No Render, as senhas dos perfis de teste são configuradas pelas variáveis `DEMO_STUDENT_PASSWORD`, `DEMO_INSTRUCTOR_PASSWORD` e `DEMO_ADMIN_PASSWORD`. **Não publique senhas, arquivos `.env` ou segredos no repositório.**

## Testes e integração contínua

O GitHub Actions compila o frontend, executa os testes da API e audita dependências em pull requests e atualizações da branch `main`. Os testes da API cobrem confirmação de e-mail, recuperação de senha, emissão de certificado, acesso às aulas após pagamento simulado, comprovantes e isolamento de dados entre contas. Também verificam reenvio de cadastro com falha, paginação com títulos iguais, tentativas por versão e resposta JSON durante indisponibilidade do banco.

**Frontend:**

```bash
cd frontend
npm ci
npm run build
```

**Backend:**

```bash
cd backend
python -m pip install -r requirements.txt
python -m pytest -q
```

Veja o resultado das execuções em **[LearnPlay Quality](https://github.com/saleslima567-dotcom/Learn-Play/actions/workflows/quality.yml)**.

> O build e os testes existentes não substituem testes de interface em dispositivos reais, testes de carga ou avaliações de segurança completas.

## Demonstração e implantação

**[Abrir o LearnPlay no Cloudflare](https://learnplay-original.saleslima567.workers.dev/)**

A versão pública usa Cloudflare Workers, D1 e Brevo. Para editar e publicar a versão do Cloudflare pelo GitHub, consulte o [guia de publicação](cloudflare/BUILDS.md). A implantação anterior no Render usa `render.yaml` e o `Dockerfile` da raiz. O serviço compila React/Vite, executa a API Flask com Gunicorn e pode usar PostgreSQL gerenciado. Os e-mails de cadastro e recuperação são enviados pela API via Brevo. O worker da outbox demonstrativa é um processo separado.

Para criar outra implantação, conecte o repositório ao Render e configure as variáveis de ambiente exigidas pelo Blueprint. O nome técnico dos recursos no `render.yaml` pode diferir da marca **LearnPlay** exibida na interface.

## Limitações e próximos passos

**Demonstrativo atualmente:**

- **Pagamentos:** confirmação simulada; não há gateway ou cobrança real.
- **Material didático:** aulas escritas com exemplos e exercícios. A arquitetura documenta integração de mídia como evolução.
- **Notificações de eventos dos cursos:** o worker registra o processamento em uma outbox demonstrativa. Os e-mails de autenticação usam o Brevo.
- **Banco:** o repositório contém migrações Alembic verificadas em CI. A implantação original em Flask usa o inicializador de tabelas. Ele adiciona as colunas de revisão das avaliações em bancos existentes e inicializa as tentativas antigas na versão 1.
- **Produção:** disponibilidade, desempenho sob carga, backup e recuperação não foram validados para operação comercial.

**Possíveis evoluções:** mais testes automatizados de ponta a ponta, integrações reais de mídia e pagamento, melhoria contínua da acessibilidade e otimização do bundle de frontend.

## Documentação acadêmica e técnica

| Arquivo | Conteúdo |
| --- | --- |
| [Passo 1 — Arquitetura](./01_Passo_1_Arquitetura.md) | Contexto, requisitos e decisões iniciais |
| [Passo 2 — Documentação](./02_Passo_2_Documentacao.md) | Visões, componentes, contratos e decisões de arquitetura |
| [Passo 3 — Protótipo](./03_Passo_3_Prototipo.md) | Implementação e validação do protótipo acadêmico |
| [Contrato OpenAPI](./contratos/openapi.yaml) | Endpoints da API |
| [Diagramas](./diagramas) | Visões e fluxos em Mermaid |
| [ADRs](./adrs) | Registros de decisões arquiteturais |
| [Relatório de revisão](./RELATORIO_REVISAO_VALIDACAO.md) | Revisão e validação |
| [Matriz de rastreabilidade](./matriz_rastreabilidade.csv) | Relação entre requisitos e artefatos |

---

<div align="center">

**LearnPlay — aprender abre caminhos.**

*Protótipo acadêmico em evolução.*

</div>

## Segurança — revisão de hardening

- Limites de autenticação e criação de sessão por janela de 10 minutos, armazenados no banco compartilhado. Login também tem limite por conta. Não substitui proteção de borda contra DDoS; confirme a topologia de proxies antes de configurar `TRUST_PROXY_HOPS` (0 por padrão).
- Corpo JSON de até 128 KiB, validação de objeto, campos de autenticação e respostas de avaliação; respostas 400/413/422/429 conforme o caso.
- Cabeçalhos anti-clickjacking, CSP parcial (não é política XSS completa), HSTS quando configurado para produção e cache privado desabilitado para API.
- Em produção, senhas públicas de demonstração são recusadas e sessões de contas que ainda usam essas senhas são revogadas na inicialização. Contas e registros existentes não são excluídos. **Configure credenciais exclusivas por meio das variáveis protegidas do provedor.** Uma conta que ainda utiliza a senha pública pode ser recuperada ao definir seu segredo individual no Render (16 a 128 caracteres, exclusivo e não público) e executar o deploy. A rotina troca somente senhas padrão identificadas, preserva senhas personalizadas e revoga sessões antigas. Não coloque segredos em commits, logs ou documentação. A seed em produção requer três segredos exclusivos e fortes; o Blueprint desabilita a seed por padrão.
- Tentativas de avaliação são serializadas por matrícula com bloqueio de linha no PostgreSQL. SQLite é utilizado nos testes; não oferece a mesma garantia de concorrência.
- O workflow de segurança executa `pip-audit` e `npm audit --audit-level=high`. As versões utilizadas estão em `backend/requirements.txt` e `frontend/package-lock.json`.
- Pagamentos e certificados continuam demonstrativos: não utilizar como comprovação comercial ou certificação formal.

Pendências da implementação original em Flask: rotação das credenciais existentes, MFA, proteção anti-bot, auditoria de dependências transitivas, testes de concorrência PostgreSQL e avaliação de CSP completa em staging.
