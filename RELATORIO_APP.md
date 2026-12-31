# Relatório Técnico e Funcional Completo — ObrasMais (`MEU_APP_ORCAMENTO`)

> **Propósito deste documento:** Guia completo de arquitetura, funcionalidades, páginas, rotas, banco de dados, complexidade e auditoria técnica do aplicativo **ObrasMais**. Foi elaborado para servir como **documento de referência definitiva (handoff)** para qualquer pessoa ou nova conversa de IA entender 100% do projeto sem precisar reler todos os arquivos do zero.
>
> **Data da auditoria original:** 20/12/2026 · **Último commit da auditoria original:** `382b0f6` (04/04/2026) · **Escopo original:** 100% leitura (histórico preservado abaixo).
>
> **Status Atualizado (31/12/2026):** aplicativo renomeado para **OrçaLivre**, versão atual **`v1.5.0`** ([github.com/joaopaulo-rds/orcalivre](https://github.com/joaopaulo-rds/orcalivre)), arquitetura dual Desktop (`Electron + SQLite WAL`) + Servidor (`Docker + PostgreSQL`) concluída, todas as **5 etapas iniciais + Etapas 1–22 (`v1.1.0` a `v1.5.0`)** finalizadas (incluindo **Índices Econômicos INCC-M/INCC-DI/IPCA/IGP-M via BCB SGS**, **automação mensal SINAPI**, **`%AS` atribuído de SP**, **comparativo 27 UFs**, **aviso dos 8 itens excluídos do CUB NBR 12.721**, **Base Oficial GOINFRA Obras Civis**, **orçamentos multi-base SINAPI + GOINFRA + Base Própria**, **Servidor MCP local com 23 tools + Live Sync** e **PDFs profissionais A4/A3/A2/A1**), pacote **`orcalivre-goinfra-2026-08.json.gz`**, base histórica **`dados-cub`** (22 UFs, `2008–2026`) e `CHANGELOG.md`/CI de Releases automatizado. Veja a **Seção 12** ao final para o resumo atualizado.

---

## 1. Visão Geral do Aplicativo

O **ObrasMais** é uma aplicação web **SaaS multi-tenant de orçamentação, planejamento e gestão de custos de obras civis**, nascida da conversão de uma planilha Excel de 43 MB com macros VBA em um sistema web moderno.

- **Público-alvo:** Construtores, engenheiros civis, orçamentistas e autônomos da construção civil brasileira.
- **Problema resolvido:** Substituir planilhas pesadas e frágeis por um sistema web centralizado integrado às principais referências oficiais do Brasil: **SINAPI** (Caixa Econômica Federal, ~87 mil registros entre insumos e composições por UF e desoneração), **CUB** (ABNT NBR 12721 / CBIC), **BDI** (fórmula TCU) e **Base Própria** da empresa.
- **Estado atual:** **~85% funcional para uso interno / MVP avançado**, porém **ainda não pronto para produção aberta** devido a vulnerabilidades de segurança/isolamento multi-tenant, alguns bugs funcionais pontuais, ausência de responsividade mobile e dívida técnica acumulada (código morto e componentes monolíticos).

### Raio-X em Números

| Métrica | Valor Real Medido |
|---|---|
| Arquivos de código fonte (`.js`, `.ts`, `.tsx`, `.prisma`, `.css`, `.sql`) | **87 arquivos** |
| Total de linhas de código (LOC) | **32.404 linhas** |
| Modelos no banco de dados (Prisma / PostgreSQL) | **22 tabelas (models)** + 4 enums |
| Grupos de rotas na API Backend | **14 arquivos** em `backend/routes/` |
| Arquivos de páginas no Frontend | **17 arquivos** em `frontend/src/pages/` (15 ativos, 1 semi-legado, 1 morto) |
| TypeScript (`npx tsc --noEmit` no frontend) | **0 erros** (compila limpo) |
| Testes automatizados (`npm test` no backend) | **Quebrado** (1 arquivo de smoke test com `require` incorreto; 0 testes reais) |

---

## 2. Arquitetura Técnica e Stack

```mermaid
flowchart LR
    User["Usuário (Browser)"] --> FE["Frontend\nReact 18 + TypeScript + Vite 5\nTailwind + React Query v5\nPorta 5173"]
    FE -- "Axios + JWT Bearer\n(VITE_API_URL)" --> BE["Backend\nNode.js + Express 4\nHelmet + CORS + Multer\nPorta 3001"]
    BE -- "Prisma ORM 5\n(retry P2024/ECONNRESET)" --> DB[("PostgreSQL\nSupabase")]
    BE -- "Leitura/Escrita PDFs\n(dados-cub/)" --> FS["Disco Local\n(PDFs CUB e uploads temp)"]
    FE -- "SSE Stream\n(POST /sinapi/importar)" --> BE
```

### Stack Completa

| Camada | Tecnologias |
|---|---|
| **Frontend** | React 18.3, TypeScript 5.5 (`strict: true`), Vite 5.3, Tailwind CSS 3.4 + CSS-in-JS inline (`const PAGE_CSS`) |
| **Estado e Dados** | `@tanstack/react-query` v5, Axios 1.7 (interceptor JWT), `react-hook-form` + `zod` (parcial) |
| **Visualização e Exportação** | `recharts` (Curva S e gráficos), `framer-motion` (animações), `lucide-react` (ícones), `@react-pdf/renderer` (PDF do CUB), `xlsx` / SheetJS (Excel), `window.print()` com `@media print` A4 (Relatórios) |
| **Backend** | Node.js, Express 4.19, `helmet`, `cors`, `morgan`, `express-validator`, `express-rate-limit` (só no login) |
| **Autenticação** | `jsonwebtoken` (JWT com validade de 7 dias, guardado em `localStorage` chave `obrasmais_token`) + `bcryptjs` |
| **Arquivos e Parsing** | `multer` (upload XLSX até 50 MB / PDF até 20 MB), `xlsx` (parser SINAPI), `pdf-parse` (parser Relatório 5 CUB) |
| **Banco de Dados** | PostgreSQL hospedado no **Supabase**, acessado via **Prisma ORM 5.14** |

### Estrutura de Pastas Principal

- [backend/server.js](backend/server.js): Entry point do Express (monta as 14 rotas em `/api/*`).
- [backend/lib/prisma.js](backend/lib/prisma.js): Singleton Prisma com retry automático (até 3x em erros de pool/conexão).
- [backend/prisma/schema.prisma](backend/prisma/schema.prisma): Schema oficial do PostgreSQL (7 migrations em `backend/prisma/migrations/`).
- `backend/routes/`: 14 módulos de rotas REST.
- `backend/services/` e `backend/src/services/`: `matchingPrecos.js` (fuzzy search legado) e `cubParser.js` (parser de PDF/TXT do CUB).
- `backend/scripts/` e `backend/src/scripts/`: scripts CLI de admin, importação SINAPI/CUB, seed e migração de dados.
- [frontend/src/main.tsx](frontend/src/main.tsx): Roteamento (`BrowserRouter`), `QueryClientProvider`, guards `RotaProtegida` e `RotaAdmin`.
- [frontend/src/components/AppShell.tsx](frontend/src/components/AppShell.tsx): Layout global com sidebar fixa (`180px`) e estilos globais injetados.
- [frontend/src/lib/api.ts](frontend/src/lib/api.ts) e [frontend/src/lib/auth.ts](frontend/src/lib/auth.ts): Cliente HTTP oficial, tipos e gerenciamento de JWT.

### Como Rodar Localmente

```bash
# Backend (porta 3001)
cd backend
npm install
# Configurar .env com DATABASE_URL, PORT=3001, JWT_SECRET, FRONTEND_URL
npx prisma migrate dev
node scripts/criarAdmin.js   # cria admin@obrasmais.com / admin123
npm run dev

# Frontend (porta 5173)
cd frontend
npm install
# .env com VITE_API_URL=http://localhost:3001/api
npm run dev
```

---

## 3. Modelo de Dados (PostgreSQL + Prisma)

O schema em [schema.prisma](backend/prisma/schema.prisma) possui **22 models** distribuídos em 7 domínios:

| Domínio | Models Prisma | Uso Atual |
|---|---|---|
| **Multi-tenant & Auth** | `Empresa`, `Convite` | Ativo. Cada `Empresa` é um tenant (usuário/empresa) com flag `isAdmin` e `ativo`. |
| **Clientes & Orçamentos** | `Cliente`, `Orcamento`, `OrcamentoItem`, `ContadorOrcamento` | Ativo. `OrcamentoItem` implementa árvore auto-referencial (`parentId`) em 3 níveis. |
| **Base SINAPI** | `Insumo`, `InsumoPreco`, `Composicao`, `ComposicaoPreco`, `ComposicaoInsumo`, `SinapiAtualizacao` | Ativo. Armazena preços por UF (27 estados) e modalidade (`desonerado: true/false`) + composição analítica. |
| **Base Própria** | `ContadorBasePropria`, `BasePropiaComposicao`, `BasePropriaInsumo` | Ativo. Composições personalizadas por empresa com código sequencial `BP-XXXX`. |
| **Cronograma** | `CronogramaTarefa` | Ativo. Tarefas vinculadas a `Orcamento` (nível 1 = capítulo, nível 2 = serviço), horas de MO, equipe JSON, predecessoras e datas. |
| **Calculadora CUB** | `CubProjetoPadrao`, `CubValor`, `CalculadoraResultado` | Ativo. 19 projetos-padrão ABNT NBR 12721, valores mensais por UF/modalidade e estimativas salvas. |
| **BDI / Legado** | `ConfigBDI`, `ParametroCalculo`, `EncargoSocial` | **Legado/Sem uso:** `ParametroCalculo` tem 0 referências; `EncargoSocial` só é gravado por script antigo; `ConfigBDI` só tem `POST /salvar` sem `GET` nem `empresaId`. |

### Regra de Ouro da Hierarquia de Orçamento

```text
Nível 1 — Capítulo          (ex: "01 - FUNDAÇÃO")
  └── Nível 2 — Grupo       (criado automaticamente pelo backend, OCULTO na interface)
        └── Nível 3 — Item  (serviço/composição com código SINAPI/BP, unid., qtd, preço unit., total)
```

> [!NOTE]
> Ao inserir um item nível 3 diretamente sob um capítulo nível 1, `POST /api/orcamentos/:id/itens` cria ou reaproveita automaticamente um grupo nível 2 (`"Grupo de serviços"`). A UI oculta o nível 2 para simplificar a visualização estilo planilha.

---

## 4. Funcionalidades Implementadas

### 4.1 Autenticação, Convites e Multi-Tenancy
- Login com email/senha (`POST /api/auth/login`), rate-limit de 10 tentativas a cada 15 minutos e JWT de 7 dias.
- Cadastro **exclusivo por convite**: admin gera link único com validade de 7 dias (`/cadastro?token=...`).
- Gestão de perfil próprio (`/minha-conta`): alteração de nome, email (emite novo JWT) e senha (exige senha atual).
- Painel administrativo (`/admin/convites`): criar convites, copiar link, acompanhar status (Ativo/Usado/Expirado), listar empresas cadastradas e bloquear/reativar acesso.
- Isolamento multi-tenant por `empresaId` em clientes, orçamentos, base própria, dashboard e partes do cronograma/CUB (com ressalvas importantes na Seção 8).

### 4.2 Gestão de Clientes
- CRUD completo com validação via `react-hook-form` + `zod` (nome, CPF/CNPJ, email, telefone, celular, endereço, tipo de obra).
- Busca multi-palavra (`AND` de `OR`s), paginação, contagem de orçamentos por cliente e bloqueio de exclusão se o cliente possuir orçamentos vinculados (HTTP 409).

### 4.3 Gestão de Orçamentos e Planilha Orçamentária
- **Numeração sequencial anual** automática (`AAAA-NNNN`, ex.: `2026-0001`) controlada pela tabela `ContadorOrcamento` (nunca reutiliza números excluídos).
- **Criação de orçamento** com suporte a estrutura pré-pronta **PCI Caixa** (20 capítulos padrão) ou **Livre**, UF, modalidade (desonerado / não desonerado), endereço da obra e área (m²).
- **Ações na listagem:** Renomear, Editar informações, Duplicar (copia hierarquia completa com nomes incrementais) e Excluir; exibição de estimativas CUB salvas quando filtrado por cliente.
- **Editor de Orçamento (`/orcamentos/:id`):**
  - Barra financeira (Infobar): versão SINAPI de referência, Total sem BDI, BDI (%) editável inline, Total com BDI, Custo/m² (quando área informada).
  - Tabela hierárquica com collapse/expand por capítulo, % de participação do capítulo, edição inline de quantidade e descrição, badges de origem (`SINAPI`, `PRÓPRIA`, `Editado`, `TCPO`, `Manual`).
  - **Painel/Modal SINAPI** para buscar composições (com filtro "não contém"), inspecionar detalhamento analítico (`👁`) com fallback automático para SP (`ref. SP`) e adicionar direto ao capítulo selecionado.
  - **Integração Base Própria:** adicionar composições `BP-XXXX`, abrir detalhamento analítico (`👁`), e **editar qualquer item** no modal (se o item for SINAPI, ao salvar é automaticamente convertido em uma nova composição `BP-XXXX` na Base Própria; se já for `BP-*`, sincroniza com a Base Própria).
  - **Mover item entre capítulos** e excluir com confirmação.
  - **Atualização de preços SINAPI:** quando existe uma versão SINAPI mais nova que a travada no orçamento (`mesReferenceSinapi`/`anoReferenceSinapi`), exibe botão `🔄 Atualizar preços SINAPI` com modal de preview antes de aplicar.

### 4.4 Base SINAPI e Importador Oficial (SSE)
- **Consulta pública/interna (`/sinapi`):** busca multi-palavra de composições e insumos, filtro por 27 UFs, modalidade (desonerado/não), exclusão por palavras ("não contém"), chips de sugestões rápidas, paginação e modal de composição analítica.
- **Importação via Upload Web (`/admin/sinapi-import`):** upload drag-and-drop da planilha oficial da Caixa (`SINAPI_Referência_*.xlsx`, até 50 MB) com streaming de progresso em tempo real via **Server-Sent Events (SSE)** em 3 fases: Insumos (`ISD`/`ICD`/`ISE`, 0–30%), Composições (`CSD`/`CCD`/`CSE`, 30–70%) e Analítico (70–100%). Inclui tabela de histórico de versões e ativação de versão.

### 4.5 Base Própria (`/base-propria`)
- Catálogo exclusivo por empresa de composições customizadas com código automático `BP-XXXX` (`ContadorBasePropria`).
- Criação/edição de composições com tabela inline de insumos (coeficiente × preço unitário = preço automático da composição).
- Busca de insumos/composições dentro do SINAPI para montar uma composição própria, ou importação completa de uma composição SINAPI com toda sua árvore analítica.

### 4.6 Calculadora Paramétrica CUB (`/calculadora` e `/admin/cub`)
- **Wizard em 5 etapas:** `1. Cliente` → `2. Tipo de Obra` → `3. Projeto-Padrão ABNT` (19 projetos NBR 12721) → `4. Dimensões e Área Equivalente` (fatores ABNT por ambiente + UF + mês/ano + desoneração + BDI) → `5. Resultado`.
- Decompõe o custo em 4 parcelas oficiais (Materiais, Mão de Obra, Despesas Administrativas, Equipamentos) + BDI.
- Salva estimativas vinculadas ao cliente e gera **PDF profissional** com `@react-pdf/renderer` (`EstimativaCubPDF.tsx`).
- **Admin CUB (`/admin/cub`):** importação de Relatório 5 CBIC/Sinduscon via **upload de PDF** (`pdf-parse` + `cubParser.js` com modal de divergência HTTP 409) ou **colagem de texto**, visualização de PDFs armazenados e exclusão de registros.

### 4.7 Central de Relatórios (`/relatorios`) — 6 Blocos + Excel + Impressão PDF
1. **Orçamento Analítico:** planilha completa por capítulos, resumo executivo, quadro de BDI e bloco de assinaturas.
2. **Resumo por Capítulo:** valores e barras proporcionais de participação.
3. **Curva ABC do Orçamento:** itens ordenados por valor com classificação A (até 80%), B (80–95%) e C (>95%).
4. **Curva ABC dos Materiais:** explosão recursiva de subcomposições SINAPI, separação de materiais (filtrando mão de obra por palavras-chave) e agrupamento ABC.
5. **Material vs Mão de Obra:** distribuição proporcional por capítulo com gráfico de barras empilhadas.
6. **Composições Abertas:** accordion multinível (Capítulo → Item → Insumos/Subcomposições) com ícones por tipo e expansão automática para impressão.
- **Cache inteligente** via `useRelatorioCache` (`localStorage` invalidado automaticamente quando `orcamento.updatedAt` muda).
- **Exportação:** impressão A4 via `window.print()` e exportação **Excel (.xlsx)** via SheetJS em 2 abas (`Resumo` e `Planilha Orçamentária`).

### 4.8 Dashboard Executivo (`/dashboard`)
- Seletor modal de orçamento, 4 KPIs financeiros (Sem BDI, BDI, Com BDI, Custo/m²), 3 cards de resumo da Curva ABC, tabela Material × Mão de Obra por capítulo, tabela Curva ABC dos Materiais (2 linhas por item) e accordion de Composições Abertas.
- Backend consolidado em `GET /api/dashboard/:orcamentoId` (resolve insumos recursivamente direto no PostgreSQL).

### 4.9 Cronograma Gantt e Curva S (`/cronograma`)
- **Geração automática** (`POST /api/cronograma/gerar/:orcamentoId`): explode recursivamente a mão de obra SINAPI de cada composição (excluindo EPIs e ferramentas), calcula horas totais de MO, monta equipe padrão por função e estima a duração em dias conforme a jornada diária.
- **Planilha WBS + Gantt visual** com collapse independente por capítulo, edição inline de datas/duração/% concluído.
- **Gestão de Equipe:** modal com ajuste `➖/➕` por função recalculando a duração automaticamente.
- **Predecessoras:** suporte aos 4 vínculos de engenharia (**TI, II, TT, IT**) com defasagem em dias e recálculo em cascata.
- **Reagendamento global da obra:** altera a data de início e desloca todas as tarefas automaticamente.
- **Curva S semanal** (Recharts `LineChart`): compara avanço financeiro planejado vs. realizado com 3 cards de desvio.

---

## 5. Mapa Completo das Páginas (17 Arquivos) e Rotas

Todas as rotas estão declaradas em [frontend/src/main.tsx](frontend/src/main.tsx).

| Rota | Arquivo em `frontend/src/pages/` | Proteção | Linhas | Status Real | Descrição Resumida |
|---|---|---|---|---|---|
| `/` | *(redirect → `/orcamentos`)* | Pública | — | Ativa | Redireciona para lista de orçamentos |
| `/login` | [LoginPage.tsx](frontend/src/pages/LoginPage.tsx) | Pública | 197 | ✅ Ativa | Login com email/senha, tratamento de conta bloqueada (403) |
| `/cadastro` | [CadastroPage.tsx](frontend/src/pages/CadastroPage.tsx) | Pública | 213 | ✅ Ativa | Cadastro de nova empresa via `?token=` de convite |
| `/dashboard` | [Dashboard.tsx](frontend/src/pages/Dashboard.tsx) | Logado | 1.324 | ✅ Ativa | Dashboard executivo por orçamento (KPIs, M×MO, ABC, Composições) |
| `/orcamentos` | [OrcamentosPage.tsx](frontend/src/pages/OrcamentosPage.tsx) | Logado | 1.443 | ✅ Ativa | Lista de orçamentos, busca, modais CRUD, duplicação, estimativas CUB |
| `/orcamentos/:id` | [OrcamentoPage.tsx](frontend/src/pages/OrcamentoPage.tsx) | Logado | 2.515 | ✅ Ativa | Editor principal do orçamento (tabela 3 níveis, 8 modais, SINAPI/BP, BDI) |
| `/orcamentos/novo` | [NovoOrcamentoPage.tsx](frontend/src/pages/NovoOrcamentoPage.tsx) | Logado | 378 | ⚠️ Semi-legada | Rota ainda existe, mas botão "+ Novo" usa modal; tema roxo escuro antigo sem `areaM2`/`enderecoObra` |
| `/clientes` | [Clientes.tsx](frontend/src/pages/Clientes.tsx) | Logado | 698 | ✅ Ativa | CRUD completo de clientes com busca, paginação e menu portal |
| `/cronograma` | [Cronograma.tsx](frontend/src/pages/Cronograma.tsx) | Logado | 1.668 | ✅ Ativa | Planilha WBS, Gantt, Curva S, 4 modais (gerar, equipe, predecessoras, reagendar) |
| `/calculadora` | [CalculadoraCubPage.tsx](frontend/src/pages/CalculadoraCubPage.tsx) | Logado | 354 | ✅ Ativa | Wizard CUB em 5 etapas (usa 6 subcomponentes em `components/calculadora/`) |
| `/calculadora/legacy` | *(inline → `CalculadoraWizard.tsx`)* | Logado | 1.605 | 🗄️ Legada/Oculta | Calculadora antiga (Casa/Galpão/Edifício/Reforma + MatchingReview), sem link na UI |
| `/sinapi` | [Sinapi.tsx](frontend/src/pages/Sinapi.tsx) | Logado | 648 | ✅ Ativa | Consulta de composições e insumos SINAPI por UF/desoneração + modal analítico |
| `/base-propria` | [BasePropria.tsx](frontend/src/pages/BasePropria.tsx) | Logado | 941 | ✅ Ativa | CRUD de composições próprias `BP-XXXX` + importação do SINAPI |
| `/relatorios` | [Relatorios.tsx](frontend/src/pages/Relatorios.tsx) | Logado | 4.672 | ✅ Ativa | Hub de 6 relatórios imprimíveis (A4) + exportação Excel |
| `/minha-conta` | [MinhaContaPage.tsx](frontend/src/pages/MinhaContaPage.tsx) | Logado | 278 | ✅ Ativa | Edição de dados da empresa e troca de senha |
| `/admin/cub` | [AdminCub.tsx](frontend/src/pages/AdminCub.tsx) | Admin | 833 | ✅ Ativa | Upload PDF / importação texto do CUB e gerenciamento de registros |
| `/admin/convites` | [AdminConvitesPage.tsx](frontend/src/pages/AdminConvitesPage.tsx) | Admin | 377 | ✅ Ativa | Geração de convites e bloqueio/reativação de empresas |
| `/admin/sinapi-import` | [AdminSinapiImport.tsx](frontend/src/pages/AdminSinapiImport.tsx) | Admin | 496 | ✅ Ativa | Importação XLSX SINAPI com progresso SSE e tabela de versões |
| *(sem rota)* | [DashboardPage.tsx](frontend/src/pages/DashboardPage.tsx) | — | 557 | ❌ Morta | Dashboard antigo com dados mockados ("Eng. Nakamura"); não importado em lugar nenhum |

---

## 6. Mapa Completo da API Backend (14 Grupos de Rotas)

| Prefixo | Arquivo | Endpoints | Proteção Atual |
|---|---|---|---|
| `/api/auth` | [auth.js](backend/routes/auth.js) | `POST /login`, `POST /cadastro`, `POST /convite/criar`, `GET /convites`, `GET /empresas`, `PUT /empresas/:id/status`, `GET/PUT /me`, `PUT /senha` | Público (login/cadastro), `autenticar` (me/senha), `isAdmin` (convites/empresas) |
| `/api/clientes` | [clientes.js](backend/routes/clientes.js) | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | ✅ `autenticar` + `empresaId` em todas |
| `/api/orcamentos` | [orcamentos.js](backend/routes/orcamentos.js) | CRUD + `/arvore`, `/resumo`, `/renumerar`, `/itens` (CRUD, `/reordenar`, `/lote`, `/mover`, `/vincular-insumo`), `/atualizar-precos-sinapi` | ⚠️ `autenticar` em todas, mas **falha IDOR** em sub-rotas de `:itemId` e `clienteId` |
| `/api/base-propria` | [basePropria.js](backend/routes/basePropria.js) | CRUD composições + `POST/PUT/DELETE /:id/insumos/:insumoId` | ⚠️ `autenticar` + `empresaId`, mas **falha IDOR** em `PUT/DELETE /:id/insumos/:insumoId` |
| `/api/composicoes` | [composicoes.js](backend/routes/composicoes.js) | `GET /`, `GET /grupos`, `GET /:codigo` | Pública (catálogo SINAPI) — **bug de crash no fallback SP** |
| `/api/insumos` | [insumos.js](backend/routes/insumos.js) | `GET /`, `GET /versao/ativa`, `GET /por-codigo/:codigo`, `GET /:codigo` | Pública (catálogo SINAPI) |
| `/api/sinapi` | [sinapi.js](backend/routes/sinapi.js) + [sinapiImport.js](backend/routes/sinapiImport.js) | `GET /versoes`, `/versao/ativa`, `/estados`, `/stats`; `PUT /versoes/:id/ativar`; `POST /importar` (SSE) | GETs públicos; `ativar` e `importar` exigem `isAdmin` |
| `/api/cub` | [cub.js](backend/routes/cub.js) | `GET /projetos-padrao`, `/valores`, `/valor/:sigla`, `/estados-disponiveis`, `/arquivo-pdf`; `POST /calcular`, `/salvar-resultado`; `GET/DELETE /estimativas`; `POST /importar`, `/upload-pdf`; `DELETE /registros` | 🔴 **CRÍTICO:** `importar`, `upload-pdf` e `DELETE /registros` **SEM AUTH E SEM ADMIN**; `DELETE /estimativas/:id` sem check de tenant |
| `/api/cronograma` | [cronograma.js](backend/routes/cronograma.js) | `GET /:orcamentoId`, `POST /gerar/:orcamentoId`, `GET /:orcamentoId/curva-s`, `POST /`, `PUT /:id`, `DELETE /:id` | 🔴 **CRÍTICO:** `POST /`, `PUT /:id` e `DELETE /:id` **SEM AUTH E SEM TENANT** |
| `/api/dashboard` | [dashboard.js](backend/routes/dashboard.js) | `GET /:orcamentoId` | ✅ `autenticar` + `empresaId` |
| `/api/bdi` | [bdi.js](backend/routes/bdi.js) | `POST /calcular`, `GET /referencias`, `POST /salvar` | `autenticar`, mas `ConfigBDI` é tabela global sem `empresaId` |
| `/api/calculadoras` | [calculadoras.js](backend/routes/calculadoras.js) | `GET /config`, `POST /estimar`, `POST /inserir-no-orcamento` | ⚠️ Legado sem auth; `inserir-no-orcamento` é **stub mockado** |
| `/api/matching` | [matching.js](backend/routes/matching.js) | `POST /parear`, `/busca-livre`, `/pareiar-manual`, `/salvar-orcamento`, `GET /stats/:orcamentoId` | ❌ Legado sem auth e **quebrado contra o schema atual** (`Number(uuid)`, `db.itemOrcamento`) |

---

## 7. Análise de Complexidade do Aplicativo

O **ObrasMais** não é um CRUD simples — é um **sistema de domínio especializado de engenharia civil de complexidade Média-Alta**, comparável em escopo funcional a versões iniciais de softwares comerciais como OrçaFascio ou AltoQi Visus.

| Dimensão | Nível | Justificativa Técnica |
|---|---|---|
| **Regras de Negócio / Domínio** | **Alta** | Explosão recursiva de composições SINAPI (múltiplos níveis com proteção contra ciclos), fallback interestadual (UF → SP), desoneração de encargos, fórmula TCU de BDI, norma ABNT NBR 12721 (CUB + áreas equivalentes), Curva ABC de orçamento e de materiais, geração automática de cronograma por horas de MO filtrando EPIs/ferramentas, dependências TI/II/TT/IT em cascata e Curva S semanal. |
| **Arquitetura de Frontend** | **Média-Alta (com alta dívida técnica)** | UI rica em planilhas, modais aninhados, gráficos, PDF e Excel, porém concentrada em arquivos monolíticos gigantes (`Relatorios.tsx` com 4.672 linhas, `OrcamentoPage.tsx` com 2.515 linhas, `Cronograma.tsx` com 1.668 linhas), com duplicação de lógica e CSS inline. |
| **Arquitetura de Backend** | **Média** | Express clássico em JavaScript puro (sem TypeScript), lógica de negócio concentrada diretamente nos arquivos de rota (pouca separação em camada de services), sem fila/background jobs (importação SINAPI roda dentro de uma requisição HTTP SSE de até 2h). |
| **Banco de Dados** | **Média-Alta** | 22 tabelas relacionais com volume expressivo (~87k+ itens SINAPI × 27 UFs × 2 modalidades), hierarquia recursiva e multi-tenancy por `empresaId`. |
| **Segurança & Qualidade** | **Baixa (precisa reforço urgente)** | Falhas sérias de autorização/IDOR no backend, 0 testes automatizados funcionando, ausência de responsividade mobile e código legado convivendo com código atual. |

---

## 8. Tudo que Chamou Atenção (Auditoria Completa)

### 🔴 8.1 Segurança e Isolamento Multi-Tenant (Bloqueadores para Produção)

> [!CAUTION]
> Os itens abaixo permitem que usuários não autenticados ou de outras empresas alterem ou apaguem dados no banco e no disco do servidor. **Devem ser corrigidos antes de qualquer publicação.**

1. **Rotas de escrita/exclusão totalmente SEM autenticação:**
   - [cronograma.js](backend/routes/cronograma.js#L330-L398): `POST /api/cronograma/`, `PUT /api/cronograma/:id` e `DELETE /api/cronograma/:id` não possuem `autenticar`, não verificam `empresaId` e ainda fazem *mass-assignment* espalhando `req.body` direto no Prisma.
   - [cub.js](backend/routes/cub.js#L399-L699): `POST /api/cub/importar`, `POST /api/cub/upload-pdf` (escreve arquivo de até 20 MB no disco) e `DELETE /api/cub/registros` (apaga registros do banco e arquivos do disco) **não exigem login nem `isAdmin`**.
   - [matching.js](backend/routes/matching.js) e [calculadoras.js](backend/routes/calculadoras.js): todas as rotas sem autenticação.
2. **Falhas de IDOR (vazamento/alteração entre empresas diferentes):**
   - [orcamentos.js](backend/routes/orcamentos.js#L479-L598): `PUT /:id/itens/:itemId`, `DELETE /:id/itens/:itemId`, `POST /:id/itens/reordenar` e `POST /:id/itens/:itemId/vincular-insumo` validam que `:id` pertence à empresa, mas **não validam que `:itemId` pertence a `:id`**. Além disso, `POST /` e `PUT /:id` não validam se o `clienteId` informado pertence à empresa logada.
   - [basePropria.js](backend/routes/basePropria.js#L202-L228): `PUT /:id/insumos/:insumoId` e `DELETE /:id/insumos/:insumoId` não verificam se `:insumoId` pertence à composição `:id`.
   - [cub.js](backend/routes/cub.js#L295-L384): `DELETE /estimativas/:id` apaga qualquer estimativa sem checar `empresaId`; `POST /salvar-resultado` aceita qualquer `clienteId`/`orcamentoId` sem checar propriedade.
3. **Path Traversal e vazamento de caminhos do servidor:**
   - [cub.js](backend/routes/cub.js#L634-L656): `GET /arquivo-pdf`, `POST /upload-pdf` e `DELETE /registros` montam caminhos de disco com `estado` e `ano` sem whitelist de UFs/inteiros. Em 404, `GET /arquivo-pdf` devolve `caminhosProcurados` expondo o filesystem do servidor.
4. **Bloqueio de empresa não revoga acesso imediato:**
   - O middleware `autenticar` em [auth.js](backend/routes/auth.js#L33-L47) só valida a assinatura do JWT sem consultar `empresa.ativo` no banco. Se o admin bloquear uma empresa, ela continua usando a API por até **7 dias**.
5. **Segurança no Frontend (`lib/api.ts` e `lib/auth.ts`):**
   - O interceptor de resposta em [api.ts](frontend/src/lib/api.ts#L17-L23) não trata `401`/`403` (não limpa token expirado nem redireciona para `/login`) e descarta o status HTTP ao rejeitar com `new Error(...)`.
   - `estaLogado()` em [auth.ts](frontend/src/lib/auth.ts#L19-L21) não verifica expiração (`exp`) do JWT.
   - `POST /api/auth/cadastro` não tem transação atômica ao marcar `convite.usado = true` (race condition) e não tem rate-limit.
   - [backend/.env.example](backend/.env.example) esquece de documentar `JWT_SECRET`, e [criarAdmin.js](backend/scripts/criarAdmin.js#L18) usa senha hardcoded `'admin123'`.

---

### 🟠 8.2 Bugs Funcionais e Crashes Encontrados no Código

#### Backend
1. **Crash em runtime no fallback SP da busca SINAPI** ([composicoes.js](backend/routes/composicoes.js#L78-L87)): consulta `prisma.composicaoPreco.findMany({ where: { codigoSinapi: { in: ... } } })`, mas a tabela `ComposicaoPreco` **não possui coluna `codigoSinapi`** (apenas `composicaoId`). Quebra sempre que `uf !== 'SP'` e houver composição sem preço local.
2. **Corrupção silenciosa de preços na importação SINAPI** ([sinapiImport.js](backend/routes/sinapiImport.js#L111) e [importarSinapi.js](backend/scripts/importarSinapi.js#L170)): as abas `ISE` e `CSE` (Sem Encargos) têm `desonerado: null`, que é convertido por `cfg.desonerado ?? false` para `false`, **sobrescrevendo os preços das abas `ISD` e `CSD` (Não Desonerado)** no banco!
3. **Crash em runtime em `vincular-insumo`** ([orcamentos.js](backend/routes/orcamentos.js#L584)): ordena `InsumoPreco` por `createdAt: 'desc'`, coluna que não existe no schema, e lê `precoReg.precoDesonerado` (campo inexistente em `InsumoPreco`).
4. **Predecessoras auto-geradas são apagadas ao abrir o cronograma** ([cronograma.js](backend/routes/cronograma.js#L253)): `POST /gerar` grava predecessoras no formato numérico antigo (`"1"`, `"0"`), mas `GET /:orcamentoId` (L151–158) as remove imediatamente por casarem com `RE_INVALIDA`.
5. **Preview de atualização SINAPI soma errado** ([orcamentos.js](backend/routes/orcamentos.js#L936-L937)): `totalAtual` e `totalNovo` somam os preços *unitários* sem multiplicar pela `quantidade` de cada item.
6. **`PUT /api/orcamentos/:id` retorna `totalComBdi` desatualizado** ([orcamentos.js](backend/routes/orcamentos.js#L337-L338)): devolve o objeto `orc` antes de `recalcularTotais` atualizar o banco.

#### Frontend
7. **Dados pessoais hardcoded em relatórios oficiais** ([Relatorios.tsx](frontend/src/pages/Relatorios.tsx#L1691)): **`"Eng. Nakamura · Engenheiro Civil"`** está chumbado no rodapé de **5 relatórios** (L1691, L1973, L2367, L2957, L3536), e o quadro de composição do BDI em `RelatorioView` (L1659–1668) mostra percentuais fixos (AC 4%, L 7,4%, etc.) ignorando o BDI real do orçamento.
8. **UF `'GO'` hardcoded ao editar item do orçamento** ([OrcamentoPage.tsx](frontend/src/pages/OrcamentoPage.tsx#L995)): `ModalEditarItem` chama `sinapiApi.detalheComposicao(item.codigo, 'GO')`, ignorando o estado e a desoneração reais do orçamento.
9. **Debounce quebrado na Base Própria** ([BasePropria.tsx](frontend/src/pages/BasePropria.tsx#L691-L699)): `debounceRef` é um objeto comum recriado a cada render (em vez de `useRef`), disparando uma busca para cada tecla digitada. Além disso, `ModalImportarSinapi` tem seletor de UF mas não envia `uf` na busca (L562).
10. **Bugs no Cronograma** ([Cronograma.tsx](frontend/src/pages/Cronograma.tsx)):
    - `+ Tarefa Manual` (L303) cria linha com `nivel: 1` (grupo não editável), impedindo o usuário até de digitar o nome da tarefa.
    - No modal de Equipe (L419–436), clicar em `Cancelar` **não reverte** as alterações de equipe/duração.
    - `salvar()` (L356–363) recarrega tarefas sem rodar `calcularNumeros()`, apagando a numeração `1.1, 1.2...` até recarregar a página.
11. **Bugs em Relatórios** ([Relatorios.tsx](frontend/src/pages/Relatorios.tsx)):
    - Botão `📄 Exportar PDF` na listagem (L4655) só abre a tela do relatório sem acionar `window.print()`.
    - Botão `📊 Excel` nos relatórios secundários (Curva ABC, Resumo, Material×MO, Composições Abertas) exporta sempre o Orçamento Analítico genérico, não os dados daquele relatório.
    - `CurvaAbcView` tem `colSpan={7}` desalinhado na linha de total (L2313).
    - Botão `← Cancelar` durante o carregamento deixa uma tela em branco (`status = 'idle'`).
    - `onRecalcular` não é passado para `ResumoPorCapituloView` e `CurvaAbcView`.
12. **Decodificação de JWT quebra acentos e Base64URL** ([main.tsx](frontend/src/main.tsx#L102), [AppShell.tsx](frontend/src/components/AppShell.tsx#L57), [MinhaContaPage.tsx](frontend/src/pages/MinhaContaPage.tsx#L7)): usam `JSON.parse(atob(...))`, que corrompe nomes com acento (ex.: `"Construções"`) e pode falhar quando o payload JWT contém `-` ou `_` (fazendo `RotaAdmin` expulsar o admin).
13. **Outros bugs menores de UI:**
    - [EtapaCliente.tsx](frontend/src/components/calculadora/EtapaCliente.tsx#L80-L91): botão **"Trocar"** cliente na Calculadora CUB não limpa o cliente selecionado no componente pai (não faz nada).
    - [Clientes.tsx](frontend/src/pages/Clientes.tsx#L565): botão de contagem `"X orçamentos"` na tabela não tem `onClick`.
    - [OrcamentosPage.tsx](frontend/src/pages/OrcamentosPage.tsx#L342): toggle `PCI Caixa / Livre` no modal "Editar info" não é enviado para a API.
    - [EtapaResultado.tsx](frontend/src/components/calculadora/EtapaResultado.tsx#L365): `<PDFDownloadLink>` (`<a>`) envolvendo `<button>` (HTML inválido) e divisão sem guarda contra `area === 0`.

---

### 🟡 8.3 Performance, Escalabilidade e Manutenibilidade

1. **Arquivos monolíticos:** [Relatorios.tsx](frontend/src/pages/Relatorios.tsx) tem **4.672 linhas** em um único arquivo, seguido de [OrcamentoPage.tsx](frontend/src/pages/OrcamentoPage.tsx) (**2.515 linhas**) e [Cronograma.tsx](frontend/src/pages/Cronograma.tsx) (**1.668 linhas**). Há forte duplicação de código entre `Dashboard.tsx` e `Relatorios.tsx` (explosão recursiva de composições SINAPI).
2. **Gargalos N+1 severos:**
   - **Importação SINAPI (`sinapiImport.js`):** faz centenas de milhares de `upsert` individuais sequenciais dentro de uma única requisição HTTP SSE (~2 horas de duração), sem lock de concorrência (dois uploads simultâneos corrompem o banco).
   - **Duplicação de orçamento (`OrcamentosPage.tsx`):** executada no frontend com `await` sequencial item por item (100+ requisições HTTP; se cair no meio, deixa orçamento pela metade). Deveria ser `POST /api/orcamentos/:id/duplicar` em transação no backend.
   - **Busca SINAPI (`Sinapi.tsx`):** dispara até 40 requisições extras por página para buscar fallback de SP item por item.
   - **Cronograma (`POST /gerar`) e Dashboard (`GET /:id`):** fazem múltiplas consultas recursivas repetidas sem memoização em memória para códigos SINAPI iguais.
   - **Salvar Cronograma (`Cronograma.tsx`):** faz um `PUT`/`POST` individual por tarefa em loop sequencial.
3. **Zero responsividade mobile:** `AppShell.tsx` fixa `--sidebar-w: 180px` sem `@media` queries nem drawer mobile; grids fixos de 4/3 colunas em `Dashboard.tsx` e tabelas sem `overflow-x-auto`.

---

### 🔵 8.4 Código Morto, Duplicatas e Inconsistências Visuais

1. **Arquivos órfãos/duplicados na raiz de `backend/`:** `bdi.js`, `orcamentos.js`, `routes_calculadoras.js`, `importarInsumos.js`, `schema.prisma` são cópias antigas não importadas em lugar nenhum (atenção: `backend/calculadoras.js` ainda é importado por `routes/calculadoras.js`).
2. **Arquivos mortos ou ocultos no `frontend/src/`:**
   - `src/api/api.ts` (cópia antiga de `src/lib/api.ts`, excluída no `tsconfig.json`).
   - `src/pages/DashboardPage.tsx` (antigo dashboard mockado, nunca importado).
   - `src/components/ItensOrcamentoTable.tsx` (710 linhas, 0 imports) e `src/components/OrcamentoPDF.tsx` (350 linhas, 0 imports).
   - `src/components/CalculadoraWizard.tsx` (1.605 linhas) + `MatchingReview.tsx` (792 linhas) + `examples/CalculadoraWizard.usage.ts` (só acessíveis na rota oculta `/calculadora/legacy`).
   - `NovoOrcamentoPage.tsx` (rota `/orcamentos/novo` sem botão na UI, visual roxo escuro antigo).
3. **Inconsistência na migração de paleta visual:** o último commit (`382b0f6`) mudou a cor principal de roxo (`#7c3aed`) para azul-petróleo (`#0588A6`), porém:
   - As variáveis CSS ainda se chamam `--purple-*` em `AppShell.tsx` e `OrcamentoPage.tsx`, e **`--purple-200` é usada mas não existe** no `:root`.
   - Ainda há sobras de roxo/índigo em `NovoOrcamentoPage.tsx`, `Cronograma.tsx`, `Dashboard.tsx`, `Relatorios.tsx`, `AdminSinapiImport.tsx`, `BasePropria.tsx`, `LoginPage.tsx`, `CadastroPage.tsx`, `OrcamentoPage.tsx` e `Sinapi.tsx`.
   - Os módulos do CUB (`CalculadoraCubPage.tsx`, `AdminCub.tsx` e `components/calculadora/*`) usam azul padrão do Tailwind (`blue-600`) em vez de azul-petróleo (`#0588A6`).
4. **Pequenas inconsistências:**
   - Typo no nome do model/API: `BasePropiaComposicao` e `basePropiaApi` (sem o segundo `r`).
   - `frontend/index.html` aponta para `/favicon.svg`, mas não existe pasta `frontend/public/`.
   - `AppShell.tsx` exibe `"v1.0 · Fase 1"` hardcoded na sidebar.
   - `npm test` no backend falha imediatamente (`tests/calculadoras.test.js` faz `require('./calculadoras')` em vez de `../calculadoras` e nem usa `describe`/`test` do Jest).
   - 10 ocorrências de `any` no TypeScript (`useOrcamento.ts`, `OrcamentoPage.tsx`, `Clientes.tsx`, `CalculadoraWizard.tsx`, `DashboardPage.tsx`), apesar da regra em `CLAUDE.md` proibir `any`.

---

## 9. Decisão Arquitetural Definida (Distribuição Gratuita / Open-Source)

O objetivo do projeto é ser **100% gratuito e open-source no GitHub**, voltado para construtores, engenheiros e autônomos — **sem custo de servidor para o autor** e **sem responsabilidade jurídica/LGPD** por armazenar dados de terceiros.

Por isso, ficou definido que o **ObrasMais** deixará de ser um SaaS hospedado centralmente e passará a operar em **arquitetura dual (1 único código → 2 modos)** controlada pela variável `APP_MODE`:

```text
                MESMO CÓDIGO (frontend/ + backend/)
                                 │
          ┌──────────────────────┴──────────────────────┐
          ▼                                             ▼
  MODO DESKTOP (Padrão — Alvo Principal)    MODO SERVIDOR / REDE INTERNA (Opcional)
  (Instalador .exe / .dmg via Electron)     (docker compose up -d para construtoras)
  • APP_MODE=desktop                        • APP_MODE=server
  • Banco: SQLite local (obrasmais.db)      • Banco: PostgreSQL (container)
  • Login: desativado (auto-empresa local)  • Login: ativado (JWT + Convites)
  • 100% offline, custo R$ 0, zero LGPD     • Multi-usuário na rede interna da empresa
  • Backup/Restaurar de 1 arquivo (.db)     • Dados centralizados no servidor da TI
```

### Decisões-Chave da Nova Arquitetura
1. **Desktop Local como experiência principal (Electron + SQLite):** o usuário baixa o instalador `.exe` no GitHub Releases, dá dois cliques e usa offline sem precisar instalar Node, Docker ou PostgreSQL.
2. **Reuso de >90% do código atual:** no modo `desktop`, o middleware `autenticar` injeta automaticamente uma empresa local padrão criada na primeira abertura, mantendo todas as rotas e regras de negócio intactas. No modo `server`, o JWT/multi-tenant funciona normalmente.
3. **Atualização desacoplada de SINAPI e CUB:** em vez de depender exclusivamente do parser bruto de planilhas da Caixa e PDFs dos Sinduscons dentro do app, adotar **formato intermediário padronizado** (pacotes leves `.json.gz`/`.sqlite` gerados por scripts conversores separados e publicados no GitHub Releases) + **cadastro/edição manual de CUB** como fallback.

---

## 10. Estado Atual do Git e Boas Práticas

Auditoria do repositório Git local realizada em 20/12/2026:

- ✅ **Git já está em uso localmente:** 22 commits bem organizados documentando da Fase 1 até a Fase 4 (`382b0f6`).
- ✅ **Histórico limpo de segredos:** nenhum arquivo `.env`, `.pdf`, `.xlsx` ou `.db` foi commitado no histórico do Git (apenas `backend/.env.example`).
- ⚠️ **O que falta implementar para publicação profissional no GitHub:**
  1. **Sem repositório remoto (`origin`) configurado** — tudo ainda está apenas local.
  2. **Branch única `master` e sem tags** — adotar padrão `main`, criar uma branch por etapa (`feat/etapa-1-...`, `feat/etapa-2-...`) com commits semânticos (`feat:`, `fix:`, `chore:`, `docs:`) e usar tags de versão (`v1.0.0`) para disparar releases.
  3. **`.gitignore` precisa ser ampliado** para ignorar `*.db`, `*.db-journal`, `*.sqlite`, `backend/dados-cub/`, `desktop/dist/`, `desktop/release/` e `.claude/settings.local.json`.
  4. **Arquivos open-source ausentes:** `LICENSE` (ex.: MIT ou GPLv3 com cláusula padrão de isenção de garantia), `CONTRIBUTING.md`, `SECURITY.md` e workflow de CI/CD em `.github/workflows/` (build/typecheck automático e empacotamento do `.exe` em tags).
  5. **Alteração pendente local:** `CLAUDE.md` possui modificação não commitada (`M CLAUDE.md`).

---

## 11. Roteiro Oficial em 5 Etapas (1 Etapa por Conversa)

Cada etapa abaixo foi planejada para ser executada de forma independente em uma nova conversa. **Ao iniciar uma nova conversa**, basta pedir: *"Leia o `RELATORIO_APP.md` e vamos executar a Etapa X."*

### Etapa 1 — Segurança, Limpeza e Correção dos Bugs Críticos
> **Objetivo:** Estabilizar 100% a base atual antes de mudar a arquitetura ou empacotar.
- [x] **Segurança (essencial para o modo Servidor/Docker):** proteger `POST/PUT/DELETE /api/cronograma` e `POST/DELETE /api/cub/(importar|upload-pdf|registros)` com `autenticar`/`isAdmin`; fechar IDORs em `orcamentos.js`, `basePropria.js` e `cub.js`; validar UFs contra path traversal em `cub.js`; checar `empresa.ativo` no middleware `autenticar`; adicionar tratamento de `401` no Axios e decodificador UTF-8/Base64URL para JWT; documentar `JWT_SECRET` em `backend/.env.example` e remover senha hardcoded `'admin123'` em `criarAdmin.js`.
- [x] **Bugs críticos do backend:** corrigir crash do fallback SP em `composicoes.js`; corrigir sobrescrita de `ISD`/`CSD` pelas abas `ISE`/`CSE` na importação SINAPI; corrigir `vincular-insumo`, cálculo do preview de `atualizar-precos-sinapi` (multiplicar por `quantidade`), retorno stale de `PUT /orcamentos/:id` e predecessoras auto-geradas no `cronograma.js`.
- [x] **Bugs críticos do frontend:** remover `"Eng. Nakamura · Engenheiro Civil"` e quadro de BDI hardcoded de `Relatorios.tsx`; corrigir `'GO'` hardcoded em `OrcamentoPage.tsx` (`ModalEditarItem`); corrigir debounce quebrado e filtro UF em `BasePropria.tsx`; corrigir `+ Tarefa Manual`, `Cancelar` de equipe e `numeroDisplay` em `Cronograma.tsx`; corrigir botão `"Trocar"` em `EtapaCliente.tsx`, botão de contagem em `Clientes.tsx` e bugs de exportação/cancelamento em `Relatorios.tsx`.
- [x] **Limpeza de código morto:** remover cópias órfãs da raiz do `backend/` (`bdi.js`, `orcamentos.js`, `routes_calculadoras.js`, `importarInsumos.js`, `schema.prisma`), `frontend/src/api/api.ts`, `DashboardPage.tsx`, `ItensOrcamentoTable.tsx`, `OrcamentoPDF.tsx`, e desativar/remover `routes/matching.js` e `CalculadoraWizard.tsx` se confirmados como obsoletos.

### Etapa 2 — Arquitetura Dual (SQLite + PostgreSQL + `APP_MODE`)
> **Objetivo:** Fazer o mesmo código rodar 100% local (SQLite sem login) e também em servidor (PostgreSQL com login).
- [x] Adaptar `schema.prisma` para compatibilidade SQLite + PostgreSQL (substituir `enum` nativo por `String` validada, remover anotações exclusivas do Postgres, criar script de geração do Prisma Client para `sqlite` e `postgresql`).
- [x] Criar helper de busca case-insensitive / sem acentos compatível com SQLite e PostgreSQL (substituindo `mode: 'insensitive'`).
- [x] Implementar `APP_MODE=desktop | server` no backend (auto-criação da empresa local + bypass transparente no `autenticar` quando `desktop`) e endpoint `GET /api/config` para o frontend saber o modo ativo (ocultar login, convites e menu admin de empresas no modo desktop).
- [x] Implementar funcionalidade de **Backup e Restauração** do banco local (`obrasmais.db`) pela interface no modo desktop.
- [x] Mover duplicação de orçamento para `POST /api/orcamentos/:id/duplicar` em transação no backend e eliminar principais N+1 (`Sinapi.tsx`, `Dashboard.tsx`, `cronograma.js`).

### Etapa 3 — Importação Desacoplada de SINAPI e CUB
> **Objetivo:** Evitar que mudanças da Caixa ou dos Sinduscons quebrem o aplicativo para os usuários finais.
- [x] Definir formato intermediário aberto e leve do ObrasMais (ex.: pacote `.json.gz` ou `.sqlite` normalizado para SINAPI e `cub.json` para CUB).
- [x] Criar endpoint e tela rápida de **importação de pacote pronto** (importação em segundos no SQLite/Postgres).
- [x] Isolar os scripts conversores oficiais (planilha Caixa XLSX → pacote ObrasMais; PDF Relatório 5 CBIC → `cub.json`) em pasta dedicada (`/importers`) com testes usando amostras reais.
- [x] Adicionar **edição/cadastro manual de valores CUB** por UF na interface como fallback definitivo caso algum Sinduscon mude o PDF.

### Etapa 4 — Empacotamento Desktop (Electron) + Opção Docker + Polimento
> **Objetivo:** Gerar o instalador `.exe` pronto para usuários finais e o `docker-compose.yml` para empresas.
- [x] Criar pasta `desktop/` com **Electron** + `electron-builder`: inicialização do banco SQLite em `%APPDATA%/ObrasMais/`, start automático do Express em `127.0.0.1` (porta livre), carregamento do `frontend/dist` e geração de instalador Windows (`.exe`).
- [x] Criar `Dockerfile` (backend + frontend Nginx) e `docker-compose.yml` na raiz para empresas rodarem em rede interna com PostgreSQL (`APP_MODE=server`).
- [x] Polimento visual e técnico: unificar paleta azul-petróleo (`#0588A6`) eliminando sobras roxas e `blue-600`, definir `--purple-200` (ou renomear variáveis para `--brand-*`), adicionar `frontend/public/favicon.svg`, atualizar `"v1.0 · Fase 1"` na sidebar, quebrar `Relatorios.tsx` em subcomponentes e consertar/criar testes automatizados básicos.

### Etapa 5 — Boas Práticas Git, Documentação e Publicação no GitHub
> **Objetivo:** Deixar o repositório profissional, seguro, fácil de contribuir e pronto para o público.
- [x] Atualizar `.gitignore` (SQLite `*.db`, `dados-cub/`, builds Electron, `.claude/settings.local.json`), revisar todo o repositório contra vazamento de dados pessoais/credenciais e padronizar branch principal para `main`.
- [x] Adotar fluxo de branches por feature/etapa (`feat/...`, `fix/...`), commits convencionais e tags semânticas (`v1.0.0`).
- [x] Criar arquivos essenciais de projeto Open-Source: `LICENSE` (MIT ou GPLv3), `CONTRIBUTING.md`, `SECURITY.md` e atualizar `README.md` com instruções claras para **Usuário Final (baixar `.exe`)**, **Construtora/TI (Docker)** e **Desenvolvedores**.
- [x] Configurar **GitHub Actions** (`.github/workflows/`) para validar TypeScript/testes em cada Pull Request e gerar/anexar o instalador `.exe` automaticamente no **GitHub Releases** a cada nova tag.
- [x] Conectar `git remote add origin <url-do-github>`, fazer o primeiro push e publicar a Release `v1.0.0`.

---

## 12. Evolução Pós-`v1.0.0` e Estado Atual (`v1.5.0` — 31/12/2026)

> Para o checklist detalhado de cada etapa e instruções operacionais de continuação, consulte [PROXIMA_ATUALIZACAO.md](PROXIMA_ATUALIZACAO.md) e [CHANGELOG.md](CHANGELOG.md).

### 12.1 Identidade e Releases Publicadas
- **`v1.5.0` (31/12/2026 — Etapas 19 a 22, *Latest*):** base dual e dashboard de **Índices Econômicos (`INCC-M`, `INCC-DI`, `IPCA`, `IGP-M`)** via API oficial do **Banco Central (SGS)** (4 abas, comparativo com CUB estadual, matriz mês×ano/sazonalidade, calculadora de reajuste de orçamentos/contratos, Excel/PDF white-label e Modo Dark); **Servidor MCP atualizado para 23 ferramentas (14 de leitura)** (`consultar_indices_economicos`, `calcular_reajuste_indice`); **automação mensal SINAPI** em Node.js (`importers/sinapi-downloader.js` + `.github/workflows/atualizar-sinapi-mensal.yml` com Travas Fail-Closed e alerta por Issue); leitura e selo do **`%AS` (Percentual Atribuído de SP)** nas composições SINAPI (retrocompatível); **comparativo rápido entre as 27 UFs** para composições e insumos (cards resumo, gráfico Recharts e tabela ordenada); e **aviso oficial dos 8 itens excluídos do CUB (ABNT NBR 12.721:2006 — Item 8.3.5)** na Etapa 5 e no PDF.
- **`v1.4.1` (28/12/2026):** alteração de licença para **GNU AGPL v3 (`AGPL-3.0-only`)** garantindo código aberto mesmo para serviços hospedados (SaaS), com pacotes SINAPI (`2026-11`) e GOINFRA (`2026-08`) anexados à Release.
- **`v1.4.0` (27/12/2026 — Etapas 16 a 18):** integração completa da **Base Oficial GOINFRA (Obras Civis — Goiás)** com 4 tabelas isoladas (`goinfra_*`) e auto-migração SQLite, conversor `.xls` com **5 travas Fail-Closed**, pacote oficial **`orcalivre-goinfra-2026-08.json.gz`** (`1.955` composições, `1.860` insumos, `9.391` itens analíticos, `T349`/`T348`) importável em 1 clique, telas `Base GOINFRA` (`/goinfra`) e `Importar GOINFRA` (`/admin/goinfra-import`), **orçamentos multi-base (`SINAPI + GOINFRA + Base Própria`)** com motor unificado de explosão (`Dashboard`, `Relatórios/PDFs/Excel`, `Medições`, `Cronograma Automático` e `Base Própria`), **`.orcalivre` multi-base retrocompatível**, **Servidor MCP atualizado para 21 tools (12 leitura)** com `buscar_goinfra`/`detalhar_composicao_goinfra` e `baseOrigem: "GOINFRA"`, e perfil **`GOINFRA (Obras Civis)`** na Calculadora de BDI.
- **`v1.3.2` (26/12/2026 — Etapa 15):** reengenharia profissional de impressão e PDFs — troca temporária de `backgroundColor` da janela Electron para `#ffffff` (`0,0%` de borda preta a partir do Modo Dark), `margins` sem `marginType` legado, `preferCSSPageSize: true` preenchendo 100% em `A4/A3/A2/A1`, rodapé automático **`Página X de Y`**, override real do tema React (`setPrintLightOverride` / `isPrinting` + `isAnimationActive={!isPrinting}` nos gráficos Recharts), tipografia nítida em `DM Sans` (`tabular-nums`), **Dashboard** empilhado com opção `Top 30` (`188 → 2 págs.` em A3), **Cronograma** padrão MS Project (WBS + Gantt lado a lado, `120 tarefas` em 1 folha A1), **Cronograma Físico-Financeiro** sem corte de meses (12 meses + Curva S + assinaturas em 1 folha A2), **Histórico CUB** com matriz de 15 colunas sem células pretas/tooltips e **Curva ABC dos Materiais** compacta (`23 → 10 págs.`, 2 casas decimais em `Qtd Total`, `CL.` alinhado). Aprovada visualmente via artefato com pré-visualizações reais.
- **`v1.3.1` (26/12/2026 — Etapa 14):** PDFs 100% fundo branco sem borda preta (reset completo de `@media print` + remoção temporária de `html.dark` inclusive no `Ctrl+P`) com margens mínimas (`6mm`), exportação vetorial nativa no Electron (`A4/A3/A2/A1` retrato via `webContents.printToPDF`) e nomes automáticos `<Cliente>-<Relatorio>.pdf`; impressão própria e econômica do **Cronograma** (`Expandir tudo`/`Recolher tudo`, WBS + Gantt, Curva S opcional, `A4/A3/A2/A1` retrato), **Dashboard** (`A4/A3/A2` retrato) e **Cronograma Físico-Financeiro** (`A4/A3/A2` retrato); reorganização da barra lateral em **`FERRAMENTAS`**, **`DADOS`** e **`ADMINISTRAÇÃO`** com breadcrumbs alinhados; paginação/filtros no **Admin CUB** (`GET /api/cub/estados-disponiveis?paginado=true`, 25 itens/página); alinhamento centralizado (`max-w-5xl` / `1024px`) e correções finais de contraste Dark Mode.
- **`v1.3.0` (25/12/2026 — Etapa 13):** integração com IAs via **Servidor MCP local** (`mcp-server/`, `@modelcontextprotocol/sdk`, transporte `stdio`), camada de domínio compartilhada em `backend/services/`, SQLite em **WAL Mode**, **19 tools validadas** (10 leitura + 9 escrita, zero SQL cru, zero exclusões destrutivas), **Live Sync em tempo real** (`.mcp-sync.json` → `GET /api/config/eventos-sync` SSE → `useMcpLiveSync`), card **Integração com IAs (MCP)** em *Minha Conta* com configuração 1-clique no Claude Desktop e teste de handshake real, empacotamento sem Node.js via `ELECTRON_RUN_AS_NODE=1` e documentação com exemplos prontos em português.
- **`v1.0.0` (20/12/2026 — Lançamento Inicial):** renomeação de *ObrasMais* para **OrçaLivre**, conclusão da arquitetura dual (`APP_MODE=desktop` com Electron/SQLite offline e `APP_MODE=server` com Docker/PostgreSQL/JWT), correções de segurança e bugs da auditoria, importação desacoplada SINAPI/CUB (`/importers`), CI/CD no GitHub Actions e publicação inicial.
- **`v1.1.0` (21/12/2026 — Etapas 1 a 7):** nova logo oficial (*Casa + `$`*) e ícone multi-resolução do Windows, barra lateral limpa em texto com paleta azul-petróleo unificada, perfil profissional (*Minha Conta*) e relatórios **white-label clean** com bloco de 2 assinaturas, Calculadora de **BDI TCU**, validade/observações/reordenação (`↑/↓`) e status no editor de orçamento, Excel dedicado por relatório (com **Planilha de Cotação**), Cronograma Físico-Financeiro (PDF/Excel), exportação/importação de orçamentos editáveis (`.orcalivre`), automação SINAPI/CUB (GitHub Releases + `.zip` da Caixa sem PowerShell), backup automático rotativo no Desktop e atualização 1-clique em *Minha Conta*.
- **`v1.2.1` (25/12/2026 — Etapa 12):** padronização completa do Modo Dark no **Histórico CUB & Materiais** (fundo, superfícies, bordas, tokens semânticos, série escura em gráficos e banners de erro), reforço global de contraste de alertas/erros em `index.css` (`--red-bg`, `--red-text`, `--red-border`, `--green-*`, `--amber-*`, `--info-*`) e varredura geral corrigindo textos ilegíveis e cores fixas hardcoded em `MedicoesPage`, `OrcamentosPage`, `OrcamentoPage`, `Cronograma`, `Dashboard`, `BasePropria`, `ModalImportarOrcamento`, `AdminConvitesPage`, `AdminCub`, `CalculadoraCubPage`, etapas da Calculadora CUB, `Sinapi` e `Clientes`.
- **`v1.2.0` (23/12/2026 — Etapas 8 a 11):**
  - **Boletim de Medição de Obra** (`/medicoes`): previsto × realizado com medições sequenciais, fechamento imutável, PDF clean (2 assinaturas) e Excel.
  - **Base Histórica CUB & 29 Insumos (2008–Atual):** schema dual (`cub_insumos`, `cub_insumo_precos`, `possuiComposicao` com auto-migração SQLite), coletores oficiais, **6 travas matemáticas no CUB + 4 travas no SINAPI**, robô mensal (`.github/workflows/atualizar-cub-mensal.yml`) e importação 1-clique via SSE.
  - **Dashboard Interativo `Histórico CUB & Materiais`** (`/cub-historico`): 6 abas (Evolução Histórica, Inflação & Matriz Mês×Ano, Material × Mão de Obra com viradas/ciclos, 29 Insumos, Ranking Estadual e Reajuste pelo CUB) + exportação Excel/PDF.
  - **Modo Dark Completo:** `Claro` / `Escuro` / `Seguir o Windows` sincronizado com o Electron (folha A4 `.relatorio-papel-a4` sempre branca para prévia e impressão).

### 12.2 Base Histórica Nacional `dados-cub` (publicada em 23/12/2026)
- Publicada na Release fixa [`dados-cub`](https://github.com/joaopaulo-rds/orcalivre/releases/tag/dados-cub) (`--latest=false`, preservando `v1.2.0` como `Latest`), consumida automaticamente em **1 clique** pelo app (`Ferramentas → Histórico CUB` ou `Administração → Admin CUB`).
- **Cobertura e volume:** `2008-01` a `2026-12` em **22 UFs** (`RO` sem publicações na CBIC) — **`6.548` tabelas CUB** (`1,53 MB`) + **`3.670` tabelas dos 29 insumos** (`263 KB`), 41 assets totais (`cub-manifest.json` + 2 pacotes históricos + 38 anuais incrementais), todos auditados com SHA-256 e validação de schema (`0` erros).
- **Correções de parsers (commit `202a700`):** suporte aos cabeçalhos de `PB`, `PI`, `RJ` e `SC` (incluindo linha de vigência de `SC`) e ao item `10` com código isolado na linha nos PDFs *"Preços médios"* (`BA`, `PE`, `SC`) em `importers/lib/cubPdfConverter.js`, `importers/lib/cubInsumosPdfConverter.js` e `backend/src/services/cubParser.js`; flag opcional `--limite-disjuntor` em `importers/cub-historico-scraper.js` (padrão `0.30`); testes unitários atualizados (`21/21` passando).
- **Atenção operacional:** o servidor `www.cub.org.br` possui *race condition* em requisições POST simultâneas (mistura PDFs entre estados); qualquer coleta contra esse portal deve ser **estritamente sequencial** (1 requisição por vez).

### 12.3 Documentação e Automação de Releases (commit `a7cc85d`)
- Criado [CHANGELOG.md](CHANGELOG.md) na raiz com as notas completas de `v1.0.0`, `v1.1.0` e `v1.2.0`.
- Atualizadas as **4 Releases no GitHub** (`v1.0.0`, `v1.1.0`, `v1.2.0` e guia didático 1-clique na `dados-cub` explicando que o usuário não precisa baixar os 41 arquivos manualmente).
- Workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) atualizado (`fetch-depth: 0`) para extrair automaticamente as notas do `CHANGELOG.md` (com fallback por commits agrupados caso a tag ainda não conste no changelog), alimentando também o aviso **Atualizações do OrçaLivre** em *Minha Conta*.

### 12.4 Manutenção de Git, CI/CD e Estabilidade Pós-`v1.3.0` (25/12/2026)
- Correção de sintaxe YAML em [`.github/workflows/atualizar-cub-mensal.yml`](.github/workflows/atualizar-cub-mensal.yml) (formatação das notas da Release `dados-cub` com `printf`, restaurando o agendamento mensal automático) e migração para `npm ci` em `importers/`.
- Versionamento de `importers/package-lock.json`, alinhando todos os 5 módulos do repositório (`backend`, `frontend`, `desktop`, `mcp-server` e `importers`) ao uso de lockfile e `npm ci`.
- Inicialização atômica do schema SQLite em [backend/lib/prisma.js](backend/lib/prisma.js) (`garantirSchemaSqlite` via `$transaction`, preservando **WAL Mode** e auto-migração idempotente), execução determinística (`--runInBand`) dos testes do backend e ordenação da etapa `mcp-server` antes dos testes de `desktop` (que executam handshake real com `mcp-server/index.js`) em [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
- Remoção do override legado `dev@obrasmais.local` em `.git/config` local, ajuste do exemplo de instalador em [README.md](README.md) (`OrcaLivre-Setup-x.y.z.exe`), remoção da marcação `*Latest*` duplicada da `v1.2.1` neste relatório e validação do CI verde na `main`, mantendo **`v1.3.0`** como Release `Latest` (e `dados-cub` preservada).

