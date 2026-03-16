# CLAUDE.md — ObrasMais · App de Orçamento de Obras

> Este arquivo contém todas as instruções, contexto e regras para o desenvolvimento
> do webapp ObrasMais. Leia **completamente** antes de escrever qualquer código.

---

## 1. VISÃO GERAL DO PROJETO

**ObrasMais** é a conversão de uma planilha Excel de 43MB em um Web App moderno para orçamento de obras civis.

**Público-alvo:** Construtores, engenheiros, orçamentistas e autônomos da construção civil brasileira.

**Problema resolvido:** Substituir uma planilha Excel complexa com VBA por uma aplicação web acessível, rápida e colaborativa, mantendo toda a lógica de negócio e integrações com bases de preços (SINAPI/TCPO).

**Estado atual:** Fase 1 em andamento. Backend funcional, frontend com bugs críticos identificados. Ver seção de bugs conhecidos.

---

## 2. STACK TECNOLÓGICA

```
orcamentos-app/
├── backend/     → Node.js + Express + Prisma ORM
└── frontend/    → React + TypeScript + Vite + Tailwind CSS
```

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + TypeScript + Vite |
| Estilização | Tailwind CSS (sem bibliotecas UI como MUI ou Ant Design) |
| Backend | Node.js + Express |
| ORM | Prisma |
| Banco de Dados | PostgreSQL via Supabase |
| Supabase URL | `postgresql://postgres...@aws-0-sa-east-1.pooler.supabase.com:5432/postgres` |
| Servidor local | `http://localhost:3001` |
| Frontend dev | `http://localhost:5173` |
| API client | Axios (configurado em `frontend/src/lib/api.ts`) |

---

## 3. ESTRUTURA DE PASTAS

```
orcamentos-app/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma         ← Schema completo do banco
│   ├── src/
│   │   ├── lib/prisma.js         ← Singleton do cliente Prisma
│   │   ├── routes/
│   │   │   ├── clientes.js       ← CRUD completo
│   │   │   ├── insumos.js        ← Busca SINAPI/TCPO
│   │   │   ├── orcamentos.js     ← Gestão de orçamentos
│   │   │   ├── bdi.js            ← Cálculo BDI (fórmula TCU)
│   │   │   ├── cronograma.js     ← Cronograma (Fase 3)
│   │   │   └── matching.js       ← Matching automático SINAPI (Fase 2)
│   │   ├── services/
│   │   │   └── matchingPrecos.js ← Algoritmo fuzzy search SINAPI
│   │   ├── scripts/
│   │   │   ├── importarInsumos.js   ← Importador da aba INSUMO do Excel
│   │   │   └── seedInsumosTeste.js  ← Seed de 43 insumos de teste
│   │   └── server.js             ← Entry point Express
│   ├── docs/
│   │   └── fase2_matching.md
│   ├── .env.example
│   └── package.json
│
└── frontend/
    └── src/
        ├── lib/
        │   └── api.ts            ← Cliente Axios + tipos TypeScript
        ├── components/
        │   └── ItensOrcamentoTable.tsx ← CRIADO, ainda não integrado ao wizard
        └── pages/
            └── Clientes.tsx      ← Tela completa de clientes
```

---

## 4. DOMÍNIO DE NEGÓCIO (CONCEITOS ESSENCIAIS)

Estes termos são fundamentais. Use-os corretamente em nomes de variáveis, funções e comentários.

| Termo | Definição |
|---|---|
| **Orçamento** | Documento com conjunto de capítulos e itens com custo estimado total de uma obra |
| **Capítulo** | Agrupamento de itens dentro do orçamento (ex: Fundação, Estrutura, Acabamento) |
| **Item / Insumo** | Serviço ou material com: código SINAPI, descrição, unidade, quantidade, preço unitário, total |
| **BDI** | Benefícios e Despesas Indiretas — percentual (8% a 35%) sobre o custo direto, calculado pela fórmula TCU |
| **Leis Sociais** | Encargos trabalhistas sobre mão de obra: ISD, ISE, ICD, CSD, CCD, CSE |
| **SINAPI** | Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil (base de ~87k itens) |
| **TCPO** | Tabela de Composições e Preços para Orçamentos (alternativa ao SINAPI) |
| **Composição de custo** | Custo de mão de obra + material para executar 1 unidade de um serviço |
| **Calculadora Paramétrica** | Wizard de 4 etapas para estimar orçamento por tipo de obra (Casa, Prédio, Galpão, Reforma) |
| **Curva S** | Gráfico de progresso financeiro acumulado da obra ao longo do tempo |
| **Desonerado / Não Desonerado** | Modalidades de tributação da mão de obra que geram preços diferentes na base SINAPI |
| **Cronograma** | Planilha de tarefas com duração, predecessoras, início e término (estilo MS Project) |

---

## 5. MAPEAMENTO EXCEL → WEB APP

A planilha original tinha as seguintes abas que mapeiam para as rotas e tabelas do sistema:

| Aba Excel | Equivalente Web |
|---|---|
| `ORÇ. BS` | Página `/orcamentos/:id` — tabela principal do orçamento |
| `Clientes` | Página `/clientes` — CRUD de clientes |
| `INSUMO` | Tabela `insumos` no banco + página `/sinapi` |
| `MS project` | Página `/cronograma` — Gantt |
| `DADOS CURVA S` | Página `/dashboard` — gráficos |
| `ISD/ISE/ICD/CSD/CCD/CSE` | Tabelas de leis sociais, usadas no cálculo de BDI |
| `PLAN` | Dados de planejamento/cronograma interno |
| `PROP` | Tabela de composições de custo por tipo de obra |
| Formulários VBA (frmMain, frmCadastro) | Páginas React + modais |
| Módulo `IA_modulo` + form `IA_pergunta` | Integração OpenAI (Fase 4) |
| Módulo `Imprimir_exportar_PDF` | Exportação PDF via react-pdf (Fase 3) |
| Módulo `UpdateSinapi` | Cron job de sincronização SINAPI (Fase 4) |
| Módulo `AUTO_SAVE` | Auto-save com debounce no frontend |

---

## 6. ENDPOINTS DA API

### Clientes
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/clientes` | Lista com busca e paginação |
| GET | `/api/clientes/:id` | Detalhe + orçamentos do cliente |
| POST | `/api/clientes` | Criar cliente |
| PUT | `/api/clientes/:id` | Atualizar cliente |
| DELETE | `/api/clientes/:id` | Excluir (bloqueado se tem orçamentos) |

### Insumos / SINAPI
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/insumos?busca=&estado=&fonte=` | Busca com filtros (fuzzy search ativo) |

### Orçamentos
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/orcamentos` | Lista orçamentos |
| GET | `/api/orcamentos/:id` | Orçamento completo com capítulos e itens |
| POST | `/api/orcamentos` | Criar orçamento |
| PUT | `/api/orcamentos/:id` | Atualizar orçamento |
| POST | `/api/orcamentos/:id/itens` | Adicionar item (vínculo SINAPI) |
| DELETE | `/api/orcamentos/:id/itens/:itemId` | Remover item |

### BDI
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/bdi/calcular` | Calcula BDI pela fórmula TCU |
| GET | `/api/bdi/referencias` | Valores de referência TCU |
| POST | `/api/bdi/salvar` | Salva configuração no banco |

### Matching Automático (Fase 2)
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/matching/sugerir` | Sugestão automática de insumo SINAPI por fuzzy search |

---

## 7. BUGS CONHECIDOS — RESOLVA ANTES DE NOVAS FEATURES

> **ATENÇÃO:** O app tem 21 bugs documentados. Ao receber tarefa que toque em código
> existente, verifique se o bug desta área está na lista abaixo e corrija junto.

### 🔴 CRÍTICOS (bloqueiam o uso principal)

1. **Vínculo SINAPI** — `+Vincular` mostra toast de sucesso mas NÃO insere o insumo no capítulo. O estado do orçamento não é atualizado após confirmação no painel lateral.
2. **Calculadora Paramétrica** — `+ Inserir X Itens no Orçamento` redireciona para `/orcamentos` sem inserir os itens. Falta persistência dos itens gerados antes do redirect.
3. **Rota /orcamentos** — É um placeholder vazio, sem lista de orçamentos, sem sidebar, sem forma de criar ou selecionar. O botão "Ver Orçamentos →" gera loop infinito.
4. **Edição de Cliente** — Formulário "Editar dados" abre com todos os campos vazios. Não busca nem injeta os dados existentes via props ou API.

### 🟠 GRAVES (UX/navegação quebrada)

5. **Layout inconsistente** — `/clientes` e `/calculadora` usam navbar horizontal sem sidebar. Apenas `/orcamentos/:id` tem o sidebar correto. Solução: migrar tudo para um `AppShell` único.
6. **Navbar de Clientes não navega** — Links "Dashboard", "Orçamentos", "Cronograma", "Calculadora" na navbar horizontal de `/clientes` não executam navegação.
7. **Menu contextual do cliente** — Opção "Ver orçamentos" no menu `⋯` não faz nada.
8. **Edição inline de capítulo** — Duplo-clique para renomear: input não recebe foco, Ctrl+A seleciona a página toda. Adicionar `autoFocus` e `e.preventDefault()`.
9. **Painel SINAPI fecha ao clicar** — Clicar na área do orçamento para selecionar linha fecha o painel SINAPI. O fluxo correto exige selecionar linha COM o painel aberto.
10. **Exportação PDF** — Botão "⇓ PDF" não gera arquivo, não abre modal, sem feedback.

### 🟡 MÉDIOS (UX degradada)

11. **Busca de clientes não é real-time** — Só filtra ao clicar "Buscar". Implementar `useDebounce`.
12. **Dropdown cortado no rodapé** — Menu `⋯` próximo ao fim da tela fica oculto. Aplicar `top: auto; bottom: 100%` com lógica de flip.
13. **Barra de totais cortada** — "TOTAL COM BDI" cortado à direita. Ícone TanStack DevTools 🌴 sobrepõe conteúdo — remover do build.
14. **Novo capítulo sem nome** — Cria "NOVO CAPÍTULO" imediatamente sem prompt. Deveria abrir já em modo de edição do nome.
15. **Calculadora sem área total** — Wizard não pede m² total ao usuário. A área "113 m²" aparece autogerada sem controle do usuário.
16. **Breadcrumb duplicado** — Topbar exibe "Orçamentos › CASA 01 › CASA 01".
17. **Badge "Aprovado" redundante** — Badge e botão "Aprovar" aparecem simultaneamente. Sem toggle de "desaprovar".

### 🔵 NÃO IMPLEMENTADOS (placeholders/404)

18. `/sinapi` — rota 404, item do sidebar sem handler
19. `/relatorios` — rota 404, item do sidebar sem handler
20. `/cronograma` — placeholder vazio
21. `/dashboard` — placeholder vazio

---

## 8. O QUE ESTÁ FUNCIONANDO (NÃO QUEBRAR)

- ✅ Estrutura visual de `/orcamentos/:id` (topbar, infobar, tabela, rodapé)
- ✅ Edição do BDI (%) com toast de confirmação
- ✅ Busca na Base SINAPI retorna resultados corretamente
- ✅ Criação de capítulo (linha criada corretamente)
- ✅ Renumeração de capítulos (↺ Renumerar)
- ✅ Exclusão de capítulo (botão X no hover)
- ✅ Collapse/expand de capítulo (▼/▶)
- ✅ UI do wizard da Calculadora Paramétrica (4 etapas + barra de progresso)
- ✅ Lista de clientes com dados corretos
- ✅ Algoritmo fuzzy search do matching SINAPI (backend)
- ✅ 43 insumos de teste no banco

---

## 9. ROADMAP DAS FASES

### ✅ Fase 1 (atual — em correção)
- [x] Schema PostgreSQL + Prisma
- [x] API REST: Clientes, Insumos, BDI
- [x] Importador de insumos da planilha Excel
- [x] Tela de Clientes (React)
- [x] Backend do matching SINAPI (fuzzy search)
- [ ] **Corrigir os 21 bugs documentados** ← PRIORIDADE ATUAL
- [ ] Rota `/orcamentos` com lista real
- [ ] Exportação PDF (react-pdf)

### 🔜 Fase 2
- [ ] Integrar `ItensOrcamentoTable.tsx` no wizard (arquivo criado, não integrado)
- [ ] Importar base SINAPI real (~87k itens)
- [ ] Calculadoras paramétricas completas: Casa, Prédio Residencial, Galpão, Reforma
- [ ] Cálculo completo de BDI + Leis Sociais (ISD/ISE/ICD/CSD/CCD/CSE)

### 🔜 Fase 3
- [ ] Cronograma Gantt (react-gantt-task)
- [ ] Curva S automática
- [ ] Dashboard com gráficos reais

### 🔜 Fase 4
- [ ] Integração IA (OpenAI) — replica `IA_modulo` / `IA_pergunta` do Excel
- [ ] Sincronização automática SINAPI (cron job) — replica `UpdateSinapi`
- [ ] Autenticação multi-usuário (JWT)

---

## 10. PADRÕES DE CÓDIGO

### Geral
- **Idioma dos comentários:** Português brasileiro
- **Idioma dos nomes de variáveis/funções:** camelCase em inglês (ex: `fetchOrcamentos`)
- **Idioma de mensagens para o usuário:** Português brasileiro
- TypeScript tipado — **proibido usar `any`** salvo casos extremos documentados
- `async/await` obrigatório — proibido encadear `.then()`
- Tratar todos os erros com `try/catch` e exibir feedback via toast

### Componentes React
- Um componente por arquivo
- PascalCase nos nomes de arquivos e componentes
- Hooks customizados em `src/hooks/` com prefixo `use`
- Sem `<form>` HTML nativo — usar handlers `onClick`/`onChange` diretamente
- **Proibido** usar `localStorage` ou `sessionStorage`

### Estilização
- Tailwind CSS puro — **proibido instalar** MUI, Ant Design, Chakra UI ou similares
- Dark mode apenas quando implementado de forma consistente em todo o app

### Backend
- Validar inputs em todas as rotas antes de tocar no banco
- Respostas de erro com estrutura consistente: `{ error: string, details?: any }`
- Nunca expor stack traces em produção

---

## 11. REGRAS ABSOLUTAS (NUNCA FAÇA)

- ❌ Não alterar `schema.prisma` sem rodar `npx prisma migrate dev`
- ❌ Não commitar arquivos `.env` ou credenciais
- ❌ Não criar mock data hardcoded em arquivos de produção
- ❌ Não instalar bibliotecas de componentes UI (MUI, Ant Design, etc.)
- ❌ Não remover funcionalidades que já estão funcionando (lista na seção 8)
- ❌ Não usar `any` no TypeScript
- ❌ Não deixar o TanStack DevTools (ícone 🌴) visível em build de produção
- ❌ Não criar novas rotas sem registrá-las no sidebar de navegação
- ❌ Não alterar arquivos de configuração (vite.config, tsconfig, prisma) sem avisar

---

## 12. COMANDOS ESSENCIAIS

```bash
# BACKEND
cd backend
npm install
cp .env.example .env          # configurar credenciais Supabase
npx prisma migrate dev         # aplicar migrations
npx prisma studio              # visualizar banco no browser
npm run dev                    # → http://localhost:3001

# FRONTEND
cd frontend
npm install
echo 'VITE_API_URL=http://localhost:3001/api' > .env
npm run dev                    # → http://localhost:5173
npm run build                  # build de produção
npm run lint                   # verificar erros de lint

# IMPORTAR INSUMOS DO EXCEL
cd backend
npm run import:insumos -- --arquivo=../../planilha.xlsx --estado=SP
```

---

## 13. CONTEXTO DE NEGÓCIO ADICIONAL

### Fluxo principal do orçamentista
1. Cadastra o cliente em `/clientes`
2. Cria um novo orçamento vinculado ao cliente
3. Adiciona capítulos (Fundação, Estrutura, Acabamento, etc.)
4. Busca insumos na base SINAPI e vincula ao capítulo com quantidade
5. Configura o BDI (%) e leis sociais
6. Revisa totais e exporta PDF para o cliente

### Fluxo da Calculadora Paramétrica
1. Seleciona tipo de obra: Casa, Prédio Residencial, Galpão ou Reforma
2. Informa dimensões (Comprimento, Largura, Pé-direito, **Área total em m²**)
3. Seleciona serviços por aba (Demolições, Hidráulica, Elétrica, etc.)
4. Visualiza resumo com gráfico pizza (Material vs Mão de Obra)
5. Clica "+ Inserir X Itens" → itens inseridos no orçamento selecionado

### Interface visual de referência (baseada no Excel original)
- Barra superior com ícones de ação rápida (PDF, Busca, WhatsApp, Gráficos)
- Menu lateral esquerdo com categorias de obra
- Grade principal estilo planilha com cabeçalhos fixos
- Painel lateral direito com resumo financeiro (BDI, Leis Sociais) e gráfico circular
- Sidebar de navegação presente em **todas** as rotas autenticadas

---

## 14. ESTADO ATUAL DA TELA SINAPI

### Implementado e funcionando:
- Tela /sinapi completa com busca de composições e insumos
- Filtro por estado (27 UFs) e modalidade (desonerado/não desonerado)
- Campo "não contém" funcionando via API (filtro no backend)
- Modal de detalhamento analítico com badge ref. SP no custo total
- Paginação sticky no rodapé
- Sugestões rápidas na tela inicial
- Badge "ref. SP" funcionando no modal

### Bugs pendentes na tela /sinapi:
- BUG A: Cabeçalho da tabela não é sticky — o overflow:auto no div container da tabela bloqueia o position:sticky dos th. O overflow deve estar apenas no div pai da página (flex-1 overflow-auto), não no div imediato da tabela.
- BUG B: Badge "ref. SP" não aparece na listagem principal — o fallback SP está sendo buscado mas os itens atualizados não estão refletindo na tela (possível problema de mutação de array ou re-render).

---

*Última atualização: 24/02/2026 — Fase 1 em andamento*
