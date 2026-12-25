# OrçaLivre

[![CI](https://github.com/joaopaulo-rds/orcalivre/actions/workflows/ci.yml/badge.svg)](https://github.com/joaopaulo-rds/orcalivre/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/joaopaulo-rds/orcalivre)](https://github.com/joaopaulo-rds/orcalivre/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-0588A6.svg)](LICENSE)

Sistema **gratuito e open-source** de orçamentação, planejamento e gestão de custos de obras civis para construtores, engenheiros, orçamentistas e autônomos da construção civil brasileira.

Integrado às referências oficiais brasileiras — **SINAPI** (Caixa), **CUB** (ABNT NBR 12721 / CBIC), **BDI** (fórmula TCU) e **Base Própria** da empresa — com **arquitetura dual** (um único código para **Desktop Offline** e **Servidor em Rede Interna**).

---

## Como Usar

### Opção 1 — Usuário Final (Windows Desktop — Recomendado)

Não precisa instalar Node.js, Docker ou PostgreSQL.

1. Acesse a página de [Releases](https://github.com/joaopaulo-rds/orcalivre/releases).
2. Baixe o instalador `OrcaLivre-Setup-x.y.z.exe` mais recente.
3. Execute o instalador e abra o **OrçaLivre**.
4. Pronto! O aplicativo roda **100% offline**, com banco SQLite local em `%APPDATA%\OrcaLivre\orcalivre.db` (sem necessidade de login) e tela integrada de **Backup e Restauração** em 1 clique.

> **Dica:** desinstalar ou atualizar o app **não apaga** seus dados locais (`deleteAppDataOnUninstall: false`). Mesmo assim, faça backups periódicos pela tela **Backup**.

---

### Opção 2 — Construtora / Equipe de TI (Servidor em Rede Interna com Docker)

Ideal para construtoras que desejam múltiplos usuários com login JWT, sistema de convites e isolamento multi-empresa na rede interna.

```bash
# 1. Clone o repositório
git clone https://github.com/joaopaulo-rds/orcalivre.git
cd orcalivre

# 2. Configure as variáveis de ambiente (troque POSTGRES_PASSWORD e JWT_SECRET)
cp .env.docker.example .env

# 3. Suba PostgreSQL + Backend + Frontend (Nginx)
docker compose up -d --build

# 4. Crie o primeiro usuário administrador
docker compose exec backend node scripts/criarAdmin.js --senha=SuaSenhaForte
```

Acesse em `http://localhost:8080` (ou `http://<ip-do-servidor>:8080` na rede interna).

> Consulte [SECURITY.md](SECURITY.md) para recomendações de senha, `JWT_SECRET`, HTTPS e backups do volume PostgreSQL.

---

### Opção 3 — Desenvolvedores (Ambiente Local)

**Pré-requisitos:** Node.js 20+ e npm.

#### Instalação e geração dos Prisma Clients (SQLite + PostgreSQL)

```bash
git clone https://github.com/joaopaulo-rds/orcalivre.git
cd orcalivre

cd backend
npm ci
npm run prisma:generate
npm run db:sqlite:sql

cd ../frontend
npm ci
```

#### Rodando em Modo Desktop (SQLite local, sem banco externo)

```bash
# Terminal 1 — Backend (http://127.0.0.1:3001)
cd backend
APP_MODE=desktop npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
VITE_API_URL=http://localhost:3001/api npm run dev
```

*(No Windows PowerShell, use `$env:APP_MODE="desktop"; npm run dev` e `$env:VITE_API_URL="http://localhost:3001/api"; npm run dev`.)*

#### Rodando em Modo Servidor (PostgreSQL + Login JWT)

```bash
cd backend
cp .env.example .env
# Configure APP_MODE=server, DATABASE_URL (PostgreSQL) e JWT_SECRET
npx prisma migrate deploy
node scripts/criarAdmin.js --senha=SuaSenhaForte
npm run dev
```

#### Testes e Verificação

```bash
# Backend (Jest + SQLite isolado)
cd backend
npm test

# Conversores SINAPI/CUB (node:test)
cd ../importers
npm install --no-audit --no-fund
npm test

# Frontend (TypeScript + Vite build)
cd ../frontend
npm run lint
npm run build
```

#### Empacotar o Instalador Windows (`.exe`)

```bash
cd desktop
npm ci
npm run dist:win
# O instalador será gerado em desktop/release/OrcaLivre-Setup-1.0.0.exe
```

---

## Atualização das Bases SINAPI e CUB

Para evitar que mudanças nos layouts da Caixa Econômica Federal ou dos Sinduscons quebrem o app, o **OrçaLivre** adota **formatos abertos intermediários v1** (`orcalivre-sinapi` e `orcalivre-cub`):

- **Importação rápida por pacote:** na interface, acesse **Administração → Importar SINAPI** (pacote `.json.gz`) ou **Administração → Admin CUB** (pacote `.json` / `.json.gz`).
- **Importação direta (fallback):** também é possível enviar a planilha oficial XLSX da Caixa (via SSE) ou PDF/TXT do Relatório 5 da CBIC.
- **Cadastro manual de CUB:** edite ou cadastre valores por UF/mês diretamente na interface caso algum Sinduscon mude o PDF.
- **Conversores isolados:** consulte [importers/README.md](importers/README.md) para gerar novos pacotes a partir de planilhas SINAPI e relatórios CUB.

---

## Funcionalidades Principais

- **Integração com IAs via MCP Local (1-Clique):** conecte **Claude Desktop**, **Antigravity**, **Cursor** ou **VS Code** diretamente ao OrçaLivre (100% local, gratuito e sem instalar Node.js no modo Desktop) para criar orçamentos, pesquisar SINAPI/Base Própria, gerar cronogramas e analisar Curva ABC e Histórico CUB — vendo tudo atualizar **ao vivo na tela** via Live Sync.
- **Orçamentos Hierárquicos (3 níveis):** Capítulo → Grupo (oculto na UI) → Item, numeração anual sequencial (`AAAA-NNNN`), estrutura **PCI Caixa** (20 capítulos) ou **Livre**, duplicação transacional, atualização de preços SINAPI com preview e cálculo de BDI (fórmula TCU).
- **Base SINAPI:** busca multi-palavra com filtro de exclusão ("não contém"), 27 UFs, desonerado / não desonerado, detalhamento analítico recursivo com fallback SP e importação rápida em lote.
- **Base Própria (`BP-XXXX`):** composições customizadas por empresa com cálculo automático pela soma dos insumos e conversão transparente de itens SINAPI editados.
- **Calculadora Paramétrica CUB (ABNT NBR 12721):** wizard em 5 etapas com 19 projetos-padrão, áreas equivalentes, decomposição em 4 parcelas + BDI, histórico por cliente e exportação em PDF (`@react-pdf/renderer`).
- **Dashboard Executivo:** KPIs financeiros, Curva ABC dos materiais, tabela Material × Mão de Obra por capítulo e accordion de Composições Abertas.
- **Cronograma Gantt e Curva S:** geração automática por horas de mão de obra (filtrando EPIs/ferramentas), edição inline, gestão de equipe com recálculo, predecessoras **TI/II/TT/IT** em cascata, reagendamento global e Curva S semanal.
- **Central de Relatórios (6 blocos + PDF + Excel):** Orçamento Analítico, Resumo por Capítulo, Curva ABC do Orçamento, Curva ABC dos Materiais, Material vs Mão de Obra e Composições Abertas, com cache inteligente e exportação `.xlsx` / impressão A4.
- **Backup e Restauração (Modo Desktop):** exportação e restauração segura do banco SQLite local pela interface.
- **Multi-Empresa e Autenticação (Modo Servidor):** login JWT com verificação de `empresa.ativo`, cadastro exclusivo por convite, gestão de perfil e painel admin para empresas e convites.

---

## 🤖 Integração com IAs via MCP (Crie Orçamentos por Conversa)

O **OrçaLivre v1.3.0** inclui um **servidor MCP oficial (`stdio`)** 100% local e gratuito. Você pode conectar a IA que já usa (**Claude Desktop**, **Antigravity**, **Cursor** ou **VS Code**) diretamente ao seu banco SQLite local — **sem custo de servidor, sem enviar seus dados para terceiros e sem precisar instalar Node.js no Windows**.

### Configuração em 1 Clique (Windows Desktop)

1. Abra o **OrçaLivre** e acesse **Minha Conta → Integração com IAs (MCP)**.
2. Escolha a permissão desejada:
   - **Permitir que a IA crie e edite orçamentos** (19 ferramentas: leitura + escrita validada).
   - **Modo somente leitura** (10 ferramentas: apenas consultas e análises).
3. Para o **Claude Desktop**, clique em **`Configurar automaticamente no Claude Desktop`** (o app preserva seus outros servidores MCP e cria um backup `.bak` do arquivo anterior) e reinicie o Claude Desktop.
4. Para **Antigravity**, **Cursor** ou **VS Code**, clique em **`Copiar configuração MCP`** e cole no arquivo de servidores MCP do seu editor.
5. Clique em **`Testar conexão MCP`** para validar o handshake local.

### Atualização em Tempo Real (Live Sync)

Com o OrçaLivre aberto ao lado da sua IA, qualquer alteração feita via MCP (criar orçamento, inserir itens em lote, atualizar BDI ou gerar cronograma) é refletida **ao vivo na tela** automaticamente via **SQLite WAL + SSE**, sem precisar apertar F5.

### Travas de Segurança

- **Zero SQL cru:** a IA só acessa ferramentas de alto nível validadas pelo backend.
- **Proibição de exclusões destrutivas:** não existem ferramentas para excluir orçamentos, clientes, medições ou restaurar backups.
- **Preços e códigos confiáveis:** as ferramentas orientam e validam que a IA pesquise códigos reais via `buscar_sinapi` ou `listar_base_propria` antes de inserir itens (ou use explicitamente `origem: "MANUAL"` avisando o usuário).
- **Modo somente leitura opcional:** ativável em 1 clique em **Minha Conta** (`ORCALIVRE_MCP_READONLY=true`).

### Exemplos Prontos para Testar

Copie e cole qualquer um dos comandos abaixo na sua IA conectada:

- *"Crie um orçamento para o cliente João Silva, casa térrea de 120 m² em GO, estrutura PCI Caixa, sem desoneração e BDI TCU padrão."*
- *"Pesquise na base SINAPI serviços de fundação em estaca escavada e alvenaria de bloco cerâmico 9×19×19, e adicione com as quantidades X e Y nos capítulos certos."*
- *"Monte uma composição própria na minha Base Própria para muro de arrimo usando esses insumos do SINAPI e insira no orçamento."*
- *"Gere o cronograma automático começando em 01/03/2027 e me diga qual é o mês de maior desembolso."*
- *"Analise a Curva ABC de Materiais deste orçamento e me diga os 5 insumos que mais pesam no custo, comparando com a inflação deles no Histórico CUB."*

> **Modo Servidor (Docker/PostgreSQL):** também é possível usar o `mcp-server/index.js` apontando para uma instância remota com `ORCALIVRE_API_URL` e `ORCALIVRE_API_TOKEN`.

---

## Estrutura do Projeto

```text
orcalivre/
├── .github/workflows/       # CI (typecheck, testes, docker compose build) e Release Windows (.exe)
├── backend/                 # API Node.js + Express 4 + Prisma 5 (SQLite + PostgreSQL)
│   ├── lib/                 # config (APP_MODE), prisma dual (WAL), busca, mcpSyncWatcher
│   ├── services/            # regras de negócio compartilhadas entre Express e MCP Server
│   ├── prisma/              # schema.prisma (fonte única) + migrations
│   ├── routes/              # 14 módulos de rotas REST
│   ├── scripts/             # prismaDual.js, criarAdmin.js e utilitários
├── mcp-server/              # Servidor MCP local (stdio) com 19 tools + Live Sync
│   ├── tests/               # Testes de integração (Jest + SQLite isolado)
│   └── Dockerfile           # Imagem de produção (APP_MODE=server)
├── frontend/                # SPA React 18 + TypeScript + Vite 5 + Tailwind CSS
│   ├── public/              # favicon.svg
│   ├── src/components/      # AppShell, relatórios modulares, wizard CUB
│   ├── src/lib/             # Cliente Axios, auth JWT, appConfig (desktop/server)
│   ├── src/pages/           # Páginas da aplicação
│   ├── Dockerfile           # Build multi-stage + Nginx proxy reverso
│   └── nginx.conf
├── desktop/                 # Empacotamento Electron + electron-builder (.exe Windows)
│   ├── assets/              # Ícones SVG/PNG/ICO
│   ├── scripts/             # prepare.js e generateIcons.js
│   ├── electron-builder.yml
│   ├── main.js
│   └── preload.js
├── importers/               # Conversores isolados (XLSX Caixa / PDF CBIC → pacotes abertos v1)
├── docker-compose.yml       # Orquestração PostgreSQL + Backend + Frontend
├── .env.docker.example      # Modelo de variáveis para Docker Compose
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

---

## Contribuição e Segurança

- Quer contribuir? Leia o guia em [CONTRIBUTING.md](CONTRIBUTING.md).
- Encontrou uma vulnerabilidade? Veja como reportar de forma privada em [SECURITY.md](SECURITY.md).

## Licença

Distribuído sob a [Licença MIT](LICENSE).
