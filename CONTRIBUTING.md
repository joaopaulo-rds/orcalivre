# Como Contribuir com o OrçaLivre

Obrigado pelo interesse em contribuir com o **OrçaLivre**! Este projeto é gratuito e open-source, voltado para construtores, engenheiros civis, orçamentistas e autônomos da construção civil brasileira.

---

## Fluxo de Trabalho

1. Faça um **fork** do repositório ou crie uma branch a partir de `main`.
2. Use nomes descritivos de branch:
   - `feat/nome-da-funcionalidade`
   - `fix/descricao-do-bug`
   - `docs/assunto`
   - `refactor/escopo`
   - `chore/manutencao`
3. Escreva **commits convencionais**:
   - `feat: adicionar filtro por classificação na base própria`
   - `fix: corrigir cálculo de BDI quando área é zero`
   - `docs: atualizar instruções de docker compose`
   - `test: cobrir importação de pacote CUB inválido`
   - `ci: validar build de imagens Docker`
4. Abra um **Pull Request** direcionado para `main` descrevendo claramente o problema resolvido, o que foi alterado e como testar.

---

## Configuração do Ambiente Local

### Pré-requisitos
- **Node.js 20+** e npm
- **Docker** (opcional, para testar o modo Servidor / PostgreSQL)

### 1. Instalar dependências e gerar Prisma Clients

```bash
cd backend
npm ci
npm run prisma:generate
npm run db:sqlite:sql

cd ../frontend
npm ci
```

### 2. Executar em Modo Desktop (SQLite local — sem login, sem banco externo)

```bash
# Terminal 1 — Backend (porta 3001)
cd backend
APP_MODE=desktop npm run dev

# Terminal 2 — Frontend (porta 5173)
cd frontend
VITE_API_URL=http://localhost:3001/api npm run dev
```

No Windows PowerShell:

```powershell
# Terminal 1
cd backend
$env:APP_MODE="desktop"; npm run dev

# Terminal 2
cd frontend
$env:VITE_API_URL="http://localhost:3001/api"; npm run dev
```

### 3. Executar em Modo Servidor (PostgreSQL + JWT + Convites)

```bash
# Subir PostgreSQL + backend + frontend via Docker Compose
cp .env.docker.example .env
# Ajuste JWT_SECRET e POSTGRES_PASSWORD
docker compose up -d --build
docker compose exec backend node scripts/criarAdmin.js --senha=SuaSenhaForte
```

Ou rodando localmente contra uma instância PostgreSQL:

```bash
cd backend
cp .env.example .env
# Configure APP_MODE=server, DATABASE_URL e JWT_SECRET
npx prisma migrate deploy
node scripts/criarAdmin.js --senha=SuaSenhaForte
npm run dev
```

---

## Checklist Antes de Abrir um Pull Request

Execute as verificações abaixo e confirme que todas passam sem erros:

```bash
# Frontend (TypeScript + build de produção)
cd frontend
npm run lint
npm run build

# Backend (schema dual + testes automatizados)
cd ../backend
npm run prisma:generate
npm run db:sqlite:sql
npm test

# Conversores isolados SINAPI/CUB
cd ../importers
npm install --no-audit --no-fund
npm test
```

### Regras de Código e Segurança
- **Proibido** usar `any` no TypeScript.
- **Nunca** commite arquivos `.env`, bancos `.db`/`.sqlite`, PDFs reais do CUB (`backend/dados-cub/`), planilhas XLSX privadas ou pastas de build (`dist/`, `desktop/release/`).
- Ao alterar `backend/prisma/schema.prisma`, mantenha a compatibilidade dual **SQLite + PostgreSQL** (evite enums/recursos exclusivos de um único SGBD) e teste com `npm run prisma:generate` e `npm run db:sqlite:sql`.
- Ao adicionar novas rotas no backend, proteja com `autenticar` (e `isAdmin` para ações administrativas) e valide sempre `empresaId` para evitar vulnerabilidades de acesso indevido (IDOR).
- Mantenha a paleta visual unificada (`#0588A6` azul-petróleo).

---

## Contribuindo com Conversores (`/importers`)

Se a Caixa Econômica Federal alterar o layout da planilha oficial **SINAPI** ou algum Sinduscon alterar o PDF do Relatório 5 do **CUB**, as correções devem ser feitas de forma isolada em `importers/`:

1. Ajuste o conversor correspondente (`importers/lib/sinapiXlsxConverter.js` ou `importers/lib/cubPdfConverter.js`).
2. Mantenha compatibilidade com o schema aberto v1 (`orcalivre-sinapi` / `orcalivre-cub`).
3. Adicione/atualize fixtures e testes determinísticos em `importers/tests/converters.test.js`.
4. Consulte [importers/README.md](importers/README.md) para detalhes do formato.

---

## Licença

Ao enviar uma contribuição, você concorda que ela seja distribuída sob os mesmos termos da [Licença GNU AGPL v3](LICENSE) do projeto.
