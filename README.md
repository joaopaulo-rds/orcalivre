# ObrasMais — App de Orçamento de Obras

Conversão de uma planilha Excel de 43 MB em uma aplicação web moderna para orçamento de obras civis. Substitui lógica VBA complexa por uma interface React responsiva com backend Node.js e banco PostgreSQL.

**Público-alvo:** Construtores, engenheiros, orçamentistas e autônomos da construção civil brasileira.

**Checkpoint git:** `be3b319` — 24/03/2026

---

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + TypeScript + Vite 5 + Tailwind CSS |
| Estado assíncrono | React Query v5 |
| Backend | Node.js + Express 4 |
| ORM | Prisma 5 |
| Banco de dados | PostgreSQL (Supabase) |
| HTTP Client | Axios |

---

## Estrutura do Projeto

```
MEU_APP_ORCAMENTO/
├── backend/
│   ├── lib/prisma.js              # Singleton Prisma
│   ├── prisma/schema.prisma       # Schema do banco
│   ├── routes/
│   │   ├── bdi.js                 # Fórmula TCU para BDI
│   │   ├── calculadoras.js        # Calculadoras paramétricas
│   │   ├── clientes.js            # CRUD de clientes
│   │   ├── composicoes.js         # Base SINAPI — composições
│   │   ├── cronograma.js          # Cronograma (fase 3)
│   │   ├── cub.js                 # Calculadora CUB
│   │   ├── dashboard.js           # Dashboard consolidado (financeiro + MvMO + Curva ABC + Composições)
│   │   ├── insumos.js             # Insumos legados
│   │   ├── matching.js            # Fuzzy search SINAPI
│   │   ├── orcamentos.js          # Orçamentos + itens hierárquicos + numeroOrcamento
│   │   └── sinapi.js              # Versões e stats SINAPI
│   ├── scripts/
│   │   ├── importarSinapi.js      # Importador da base SINAPI completa
│   │   └── numerarOrcamentosExistentes.js  # Migração de numeração
│   └── server.js                  # Entry point (porta 3001)
│
└── frontend/src/
    ├── lib/api.ts                 # Axios client + todos os tipos + APIs
    ├── types/sinapi.ts            # Tipos SINAPI
    ├── types/cub.ts               # Tipos CUB
    ├── hooks/useRelatorioCache.ts # Cache localStorage para relatórios
    ├── components/AppShell.tsx    # Layout global
    └── pages/
        ├── OrcamentosPage.tsx     # Lista de orçamentos
        ├── OrcamentoPage.tsx      # Detalhe do orçamento
        ├── Clientes.tsx           # CRUD de clientes
        ├── Sinapi.tsx             # Busca na base SINAPI
        ├── CalculadoraCubPage.tsx # Calculadora paramétrica CUB
        ├── Relatorios.tsx         # 6 blocos de relatório
        ├── Cronograma.tsx         # Gantt + Curva S
        └── Dashboard.tsx          # Dashboard executivo por orçamento
```

---

## Como Rodar

### Pré-requisitos
- Node.js 18+
- Conta no Supabase (PostgreSQL)

### Backend

```bash
cd backend
npm install
cp .env.example .env
# Editar .env com a DATABASE_URL do Supabase
npx prisma migrate dev
npm run dev
# → http://localhost:3001
```

### Frontend

```bash
cd frontend
npm install
echo 'VITE_API_URL=http://localhost:3001/api' > .env
npm run dev
# → http://localhost:5173
```

### Importar Base SINAPI

```bash
cd backend
node scripts/importarSinapi.js --arquivo=../../sinapi.xlsx --estado=SP --mes=1 --ano=2026
```

---

## Funcionalidades Implementadas

### Orçamentos
- Lista de orçamentos com coluna **Nº ORÇA.** (formato `AAAA-NNNN`, sequencial por ano)
- Busca inteligente por número, nome ou cliente
- Numeração automática gerada pelo backend ao criar e duplicar orçamentos
- Menu de ações por orçamento: **Renomear**, **Trocar cliente**, **Duplicar** (com hierarquia preservada), **Excluir**
- Duplicação inteligente: copia capítulos → grupos → itens preservando hierarquia; nomes incrementais (cópia, cópia 2…)
- Campos extras: **Endereço da obra** e **Área m²** por orçamento

### Tabela do Orçamento
- Hierarquia 3 níveis: Capítulo → Grupo (oculto) → Item
- Collapse/expand por capítulo
- Percentual do total por capítulo (badge roxo)
- Coluna "Base": badge SINAPI / TCPO / Editado / Manual
- Menu de ações por item (☰): Editar, Mover entre capítulos, Excluir
- Botão 👁 por item: abre modal analítico da composição
- Nº ORÇA. e datas (Criado / Mod.) exibidos na segunda barra

### Painel SINAPI
- Busca de composições com filtros: UF, desonerado/não, "não contém"
- Botão 👁 para detalhamento analítico de qualquer composição
- + Adicionar: insere composição diretamente no capítulo selecionado

### Infobar do Orçamento
- Referência SINAPI (mês/ano da versão ativa no banco)
- Total sem BDI
- BDI (%) editável inline
- Total com BDI
- Custo/m² (quando área cadastrada)

### Base SINAPI — Tela /sinapi
- Busca por texto com múltiplas palavras
- Filtro por estado (27 UFs)
- Filtro por modalidade (desonerado / não desonerado)
- Campo "não contém" para refinar resultados
- Sugestões rápidas na tela inicial
- Modal de detalhamento analítico com preços por UF e itens (mão de obra + material)
- Badge "ref. SP" quando preço usa fallback de São Paulo
- Paginação sticky no rodapé

### Calculadora CUB
- Wizard 5 etapas: Tipo de Obra → Dimensões → Projeto Padrão → Cliente → Resultado
- Estimativas salvas por cliente
- Exportação de estimativa em PDF

### Clientes
- CRUD completo com busca multi-palavra
- Paginação
- Visualização de orçamentos por cliente

### Dashboard Executivo
- Seletor de orçamento na barra superior (busca por nome ou número)
- **4 cards financeiros**: Total sem BDI, Valor do BDI, Total com BDI, Custo/m² (quando área cadastrada)
- **3 cards Curva ABC**: Classe A / B / C com quantidade de insumos e % do custo total de materiais
- **Tabela Material × Mão de Obra** por capítulo com barras proporcionais coloridas (verde=material, azul=MO)
- **Tabela Curva ABC dos Materiais** — layout 2 linhas por item (código + descrição na linha 1; rank, classe, qtd, preço, valor, % e %acum na linha 2)
- **Accordion Composições Abertas** multinível: capítulo → item → insumos SINAPI (expandível, bolinhas por tipo)
- Backend: `GET /api/dashboard/:orcamentoId` resolve insumos recursivamente via Prisma (mesma lógica dos Relatórios, sem chamadas HTTP adicionais)
- React Query com `staleTime: 0` — dados sempre atualizados ao entrar na página

### Cronograma Gantt
- Geração automática a partir das composições do orçamento SINAPI
- Cálculo de duração com mão de obra recursiva (inclui subcomposições)
- Hierarquia: capítulos como grupos, composições como tarefas filhas
- Numeração hierárquica (1, 1.1, 1.2, 2, 2.1...)
- Collapse independente na tabela e no Gantt (setas ▶/▼)
- Cards de resumo: Início, Término, Duração Total, Total de Tarefas, Pico de Equipe, Progresso Geral
- Modal de equipe com ajuste individual por função (➖ ➕) e recálculo automático de duração
- Filtro inteligente de mão de obra (exclui EPI e Ferramentas — só pessoas)
- Predecessoras: modal com busca, 4 tipos (TI/II/TT/IT), defasagem em dias, recálculo em cascata
- Reagendamento da obra: botão ✏️ no card Início da Obra desloca todas as datas automaticamente
- Curva S semanal: gráfico planejado vs realizado com valores do orçamento, 3 cards de desvio

### Relatórios (6 blocos)
- **Lista de orçamentos** com busca inteligente e 3 botões por linha (Analítico, PDF, Outros)
- **Modal "Outros Relatórios"** com 5 opções de relatório
- **Relatório Analítico** — tabela completa com todos os capítulos e itens; exportação PDF e Excel (2 abas)
- **Resumo por Capítulo** — tabela com barras de participação proporcional por capítulo
- **Curva ABC do Orçamento** — itens ordenados por valor decrescente, classificação A/B/C com badges coloridos
- **Curva ABC dos Materiais** — resolução recursiva de subcomposições SINAPI, agrupamento por insumo, classificação ABC
- **Material vs Mão de Obra** — distribuição proporcional por capítulo com gráfico de barras empilhadas
- **Composições Abertas** — accordion expansível em 3 níveis (capítulo → item → insumos), subcomposições com ▶/▼, bolinhas coloridas por tipo (verde=material, azul=mão de obra, laranja=equipamento), impressão forçada totalmente expandida
- Cache automático por relatório com invalidação por `updatedAt` do orçamento

---

## Hierarquia de Itens

```
Nível 1 — Capítulo      (ex: "01 - FUNDAÇÃO")
  └── Nível 2 — Grupo   (criado automaticamente, invisível na UI)
        └── Nível 3 — Item  (código SINAPI, unidade, qtd, preço)
```

O backend cria automaticamente o grupo nível 2 ao inserir um item nível 3 em um capítulo nível 1.

---

## API — Endpoints Principais

| Grupo | Base | Métodos |
|---|---|---|
| Clientes | `/api/clientes` | GET, POST, PUT, DELETE |
| Orçamentos | `/api/orcamentos` | GET, POST, PUT, DELETE + sub-rotas de itens |
| Itens | `/api/orcamentos/:id/itens` | POST, PUT, DELETE, reordenar, lote, vincular, mover |
| Composições SINAPI | `/api/composicoes` | GET (busca, grupos, detalhe com precoUnitario) |
| Versões SINAPI | `/api/sinapi` | GET versoes, versao/ativa, estados, stats |
| CUB | `/api/cub` | GET projetos, estados, valores; POST calcular, estimativas |
| BDI | `/api/bdi` | POST calcular, salvar; GET referencias |
| Matching | `/api/matching` | POST sugerir |
| Cronograma | `/api/cronograma` | GET listar, POST gerar/criar, PUT atualizar, DELETE excluir, GET curva-s |
| Dashboard | `/api/dashboard` | GET `/:orcamentoId` — financeiro, MvMO, Curva ABC materiais, Composições Abertas |

---

## Estado das Páginas

| Rota | Estado |
|---|---|
| `/orcamentos` | ✅ Funcional completo |
| `/orcamentos/:id` | ✅ Funcional completo |
| `/clientes` | ✅ Funcional completo |
| `/sinapi` | ✅ Funcional completo |
| `/calculadora` | ✅ Funcional completo |
| `/relatorios` | ✅ Funcional completo — 6 blocos |
| `/cronograma` | ✅ Funcional completo |
| `/dashboard` | ✅ Funcional completo |

---

## Próximas Etapas (Fase 4)

- [ ] Integração IA (OpenAI)
- [ ] Sincronização automática SINAPI (cron job)
- [ ] Autenticação multi-usuário (JWT)

---

## Regras de Desenvolvimento

- Nunca usar `any` no TypeScript
- Nunca usar `localStorage` ou `sessionStorage` diretamente (usar `useRelatorioCache` para cache de relatórios)
- Nunca instalar bibliotecas de componentes UI (MUI, Ant Design, etc.)
- Sempre rodar `npx prisma migrate dev` após alterar `schema.prisma`
- Sempre rodar `npm run build` para confirmar 0 erros TypeScript antes de commitar
- CSS: Tailwind + CSS-in-JS local (`const PAGE_CSS`) — sem arquivos CSS separados por componente

---

*Última atualização: 24/03/2026*
