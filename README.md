# ObrasMais — App de Orçamento de Obras

Conversão de uma planilha Excel de 43 MB em uma aplicação web moderna para orçamento de obras civis. Substitui lógica VBA complexa por uma interface React responsiva com backend Node.js e banco PostgreSQL.

**Público-alvo:** Construtores, engenheiros, orçamentistas e autônomos da construção civil brasileira.

**Checkpoint git:** `8fa8c9e` — 16/03/2026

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
│   │   ├── insumos.js             # Insumos legados
│   │   ├── matching.js            # Fuzzy search SINAPI
│   │   ├── orcamentos.js          # Orçamentos + itens hierárquicos
│   │   └── sinapi.js              # Versões e stats SINAPI
│   ├── scripts/
│   │   └── importarSinapi.js      # Importador da base SINAPI completa
│   └── server.js                  # Entry point (porta 3001)
│
└── frontend/src/
    ├── lib/api.ts                 # Axios client + todos os tipos + APIs
    ├── types/sinapi.ts            # Tipos SINAPI
    ├── types/cub.ts               # Tipos CUB
    ├── components/AppShell.tsx    # Layout global
    └── pages/
        ├── OrcamentosPage.tsx     # Lista de orçamentos
        ├── OrcamentoPage.tsx      # Detalhe do orçamento
        ├── Clientes.tsx           # CRUD de clientes
        ├── Sinapi.tsx             # Busca na base SINAPI
        └── CalculadoraCubPage.tsx # Calculadora paramétrica CUB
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
- Lista de orçamentos com badge de itens reais (apenas nível 3)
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
| Composições SINAPI | `/api/composicoes` | GET (busca, grupos, detalhe) |
| Versões SINAPI | `/api/sinapi` | GET versoes, versao/ativa, estados, stats |
| CUB | `/api/cub` | GET projetos, estados, valores; POST calcular, estimativas |
| BDI | `/api/bdi` | POST calcular, salvar; GET referencias |
| Matching | `/api/matching` | POST sugerir |

---

## Estado das Páginas

| Rota | Estado |
|---|---|
| `/orcamentos` | ✅ Funcional completo |
| `/orcamentos/:id` | ✅ Funcional completo |
| `/clientes` | ✅ Funcional completo |
| `/sinapi` | ✅ Funcional completo |
| `/calculadora` | ✅ Funcional completo |
| `/cronograma` | 🔵 Placeholder |
| `/dashboard` | 🔵 Placeholder |
| `/relatorios` | 🔵 Placeholder |

---

## Próximas Etapas (Fase 3)

- [ ] Cronograma Gantt
- [ ] Curva S automática
- [ ] Dashboard com gráficos (recharts instalado)
- [ ] Exportação PDF do orçamento (react-pdf instalado)

---

## Regras de Desenvolvimento

- Nunca usar `any` no TypeScript
- Nunca usar `localStorage` ou `sessionStorage`
- Nunca instalar bibliotecas de componentes UI (MUI, Ant Design, etc.)
- Sempre rodar `npx prisma migrate dev` após alterar `schema.prisma`
- Sempre rodar `npm run build` para confirmar 0 erros TypeScript antes de commitar
- CSS: Tailwind + CSS-in-JS local (`const PAGE_CSS`) — sem arquivos CSS separados por componente

---

*Última atualização: 16/03/2026*
