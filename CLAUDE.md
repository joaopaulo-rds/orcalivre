# CLAUDE.md — OrçaLivre · App de Orçamento de Obras

> Este arquivo contém todas as instruções, contexto e regras para o desenvolvimento
> do webapp OrçaLivre. Leia **completamente** antes de escrever qualquer código.

---

## 1. VISÃO GERAL DO PROJETO

**OrçaLivre** é a conversão de uma planilha Excel de 43MB em um Web App moderno para orçamento de obras civis.

**Público-alvo:** Construtores, engenheiros, orçamentistas e autônomos da construção civil brasileira.

**Problema resolvido:** Substituir uma planilha Excel complexa com VBA por uma aplicação web acessível, rápida e colaborativa, mantendo toda a lógica de negócio e integrações com bases de preços (SINAPI/TCPO).

**Checkpoint atual:** `382b0f6` — 04/04/2026 — Visual: paleta de cores atualizada para azul-petróleo.

---

## 2. STACK TECNOLÓGICA

```
orcalivre/
├── backend/     → Node.js + Express + Prisma ORM (SQLite + PostgreSQL via APP_MODE)
├── frontend/    → React + TypeScript + Vite + Tailwind CSS
├── desktop/     → Empacotamento Electron (.exe Windows)
└── importers/   → Conversores isolados SINAPI/CUB → pacotes abertos v1
```

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + TypeScript + Vite 5 |
| Estilização | Tailwind CSS + CSS-in-JS (const CSS inline por página) |
| Backend | Node.js + Express 4 |
| ORM | Prisma 5 |
| Banco de Dados | PostgreSQL via Supabase |
| HTTP Client | Axios (configurado em `frontend/src/lib/api.ts`) |
| Estado assíncrono | React Query v5 (`@tanstack/react-query`) |
| Animações | framer-motion |
| Gráficos | recharts |
| Autenticação | jsonwebtoken + bcryptjs |
| Upload de arquivos | multer |
| Servidor local backend | `http://localhost:3001` |
| Servidor local frontend | `http://localhost:5173` |

---

## 3. ESTRUTURA DE PASTAS

```
orcalivre/
├── backend/
│   ├── lib/
│   │   └── prisma.js                  ← Singleton do cliente Prisma
│   ├── prisma/
│   │   ├── schema.prisma              ← Schema completo do banco
│   │   └── migrations/
│   │       └── 20260313000000_adicionar_sinapi_completo/
│   ├── routes/
│   │   ├── auth.js                    ← Autenticação JWT, convites, gestão de empresas
│   │   ├── bdi.js                     ← Cálculo BDI (fórmula TCU)
│   │   ├── calculadoras.js            ← Calculadoras paramétricas
│   │   ├── clientes.js                ← CRUD completo (filtrado por empresaId)
│   │   ├── composicoes.js             ← Busca de composições SINAPI (enriquece analítico com precoUnitario)
│   │   ├── cronograma.js              ← Cronograma (Fase 3)
│   │   ├── cub.js                     ← Calculadora CUB
│   │   ├── dashboard.js               ← Dashboard consolidado (financeiro, MvMO, Curva ABC, Composições Abertas)
│   │   ├── insumos.js                 ← Busca insumos SINAPI/TCPO legados
│   │   ├── matching.js                ← Matching automático SINAPI (fuzzy)
│   │   ├── orcamentos.js              ← Gestão completa de orçamentos + geração de numeroOrcamento + atualizar preços SINAPI
│   │   ├── sinapi.js                  ← Versões SINAPI e estatísticas
│   │   └── sinapiImport.js            ← Upload e importação de XLSX via SSE (requer isAdmin)
│   ├── scripts/
│   │   ├── criarAdmin.js              ← Cria usuário administrador inicial
│   │   ├── importarSinapi.js          ← Importador base SINAPI completa (CLI)
│   │   ├── numerarOrcamentosExistentes.js ← Migração: atribui numeroOrcamento a orçamentos antigos
│   │   └── seedInsumosTeste.js        ← Seed de 43 insumos de teste
│   ├── services/
│   │   └── matchingPrecos.js          ← Algoritmo fuzzy search SINAPI
│   └── server.js                      ← Entry point Express
│
└── frontend/
    └── src/
        ├── lib/
        │   ├── api.ts                 ← Cliente Axios + todos os tipos + todos os objetos de API + interceptor JWT
        │   └── auth.ts                ← Funções de token JWT no frontend (salvarToken, obterToken, removerToken)
        ├── types/
        │   ├── sinapi.ts              ← Tipos SINAPI (Composicao, Insumo, VersaoSinapi, etc.)
        │   └── cub.ts                 ← Tipos CUB (ProjetoPadrao, CalculadoraResultado, etc.)
        ├── hooks/
        │   ├── useCub.ts
        │   ├── useMatching.ts
        │   ├── useOrcamento.ts
        │   └── useRelatorioCache.ts   ← Cache localStorage para relatórios (invalidado por updatedAt)
        ├── components/
        │   ├── AppShell.tsx           ← Layout global: sidebar + topbar + CSS base
        │   ├── CalculadoraWizard.tsx
        │   ├── ItensOrcamentoTable.tsx
        │   ├── MatchingReview.tsx
        │   ├── OrcamentoPDF.tsx
        │   └── calculadora/
        │       ├── EstimativaCubPDF.tsx
        │       ├── EtapaCliente.tsx
        │       ├── EtapaDimensoes.tsx
        │       ├── EtapaProjetoPadrao.tsx
        │       ├── EtapaResultado.tsx
        │       └── EtapaTipoObra.tsx
        └── pages/
            ├── AdminConvitesPage.tsx  ← Gerenciar convites e empresas (somente admin)
            ├── AdminCub.tsx           ← Admin de dados CUB
            ├── AdminSinapiImport.tsx  ← Importar base SINAPI via upload XLSX (somente admin)
            ├── CalculadoraCubPage.tsx ← Calculadora paramétrica CUB (funcional)
            ├── CadastroPage.tsx       ← Cadastro via link de convite
            ├── Clientes.tsx           ← CRUD de clientes (funcional)
            ├── Cronograma.tsx         ← ✅ Funcional completo — Gantt + Curva S
            ├── Dashboard.tsx          ← ✅ Funcional completo — Dashboard executivo com seletor de orçamento
            ├── DashboardPage.tsx      ← Placeholder (não utilizado)
            ├── LoginPage.tsx          ← Tela de login com JWT
            ├── MinhaContaPage.tsx     ← Editar perfil (nome/email) e alterar senha
            ├── NovoOrcamentoPage.tsx
            ├── OrcamentoPage.tsx      ← Detalhe do orçamento (reformulada)
            ├── OrcamentosPage.tsx     ← Lista de orçamentos + ações (reformulada)
            ├── Relatorios.tsx         ← ✅ Funcional completo — 6 blocos de relatório
            └── Sinapi.tsx             ← Tela de busca SINAPI (funcional)
```

---

## 4. DOMÍNIO DE NEGÓCIO (CONCEITOS ESSENCIAIS)

| Termo | Definição |
|---|---|
| **Orçamento** | Documento com capítulos e itens com custo estimado total de uma obra |
| **Capítulo** | Agrupamento de itens (nível 1). Ex: Fundação, Estrutura, Acabamento |
| **Grupo** | Nível intermediário (nível 2) — criado automaticamente, oculto na tabela principal |
| **Item / Insumo** | Serviço ou material (nível 3) com código SINAPI, unidade, quantidade, preço unit., total |
| **BDI** | Benefícios e Despesas Indiretas — percentual (8% a 35%) calculado pela fórmula TCU |
| **Leis Sociais** | Encargos trabalhistas sobre mão de obra: ISD, ISE, ICD, CSD, CCD, CSE |
| **SINAPI** | Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil (~87k itens) |
| **TCPO** | Tabela de Composições e Preços para Orçamentos |
| **Composição de custo** | Custo de mão de obra + material para 1 unidade de serviço |
| **Calculadora CUB** | Estimativa paramétrica por tipo de obra usando índices CUB/m² |
| **Desonerado / Não Desonerado** | Modalidades de tributação da mão de obra com preços diferentes no SINAPI |
| **Curva S** | Gráfico de progresso financeiro acumulado da obra ao longo do tempo |
| **Cronograma** | Planilha de tarefas com duração, predecessoras, início e término (estilo MS Project) |
| **Nº Orçamento** | Código sequencial anual no formato `AAAA-NNNN` (ex: `2026-0001`). Nunca reutilizado. |

### Hierarquia de itens do orçamento

```
Capítulo (nível 1)
  └── Grupo de serviços (nível 2) — criado/gerenciado automaticamente, oculto na UI
        └── Item / Composição (nível 3) — visível na tabela, tem preço e quantidade
```

> **IMPORTANTE:** O nível 2 é criado automaticamente pelo backend ao inserir um item nível 3 em um capítulo (nível 1). A UI nunca exibe linhas de nível 2.

---

## 5. ENDPOINTS DA API

### Clientes `/api/clientes`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/clientes` | Lista com busca multi-palavra e paginação |
| GET | `/api/clientes/:id` | Detalhe + orçamentos do cliente |
| POST | `/api/clientes` | Criar cliente |
| PUT | `/api/clientes/:id` | Atualizar cliente |
| DELETE | `/api/clientes/:id` | Excluir (bloqueado se tem orçamentos) |

### Insumos legados `/api/insumos`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/insumos` | Busca multi-palavra com filtros (busca, estado, fonte, naoContem) |
| GET | `/api/insumos/:id` | Detalhe do insumo |

### Composições SINAPI `/api/composicoes`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/composicoes` | Busca paginada (busca, uf, desonerado, grupo, naoContem, page, limit) |
| GET | `/api/composicoes/grupos` | Lista grupos/classificações únicos |
| GET | `/api/composicoes/:codigo` | Detalhe completo com preços por UF e itens analíticos (inclui `precoUnitario` por insumo) |

### Auth `/api/auth`
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/auth/login` | Autentica empresa, retorna JWT |
| POST | `/api/auth/cadastro` | Cadastro via token de convite |
| POST | `/api/auth/convite/criar` | Admin cria convite (requer isAdmin) |
| GET | `/api/auth/convites` | Lista convites (requer isAdmin) |
| GET | `/api/auth/empresas` | Lista empresas cadastradas (requer isAdmin) |
| PUT | `/api/auth/empresas/:id/status` | Bloquear/reativar empresa (requer isAdmin) |
| GET | `/api/auth/me` | Retorna dados da empresa logada |
| PUT | `/api/auth/me` | Atualiza nome e email, retorna novo JWT |
| PUT | `/api/auth/senha` | Altera senha com verificação da atual |

### SINAPI — Versões e Importação `/api/sinapi`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/sinapi/versoes` | Lista versões importadas |
| GET | `/api/sinapi/versao/ativa` | Retorna `{ mesReferencia, anoReferencia, ... }` da versão ativa |
| GET | `/api/sinapi/estados` | Lista 27 UFs disponíveis |
| GET | `/api/sinapi/stats` | Estatísticas (total insumos, composições, preços) |
| PUT | `/api/sinapi/versoes/:id/ativar` | Ativa uma versão específica |
| POST | `/api/sinapi/importar` | Upload de XLSX com progresso via SSE (requer isAdmin) |

### Orçamentos `/api/orcamentos`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/orcamentos` | Lista com _count de itens nível 3 reais e `numeroOrcamento` |
| GET | `/api/orcamentos/:id` | Detalhe + árvore completa + itens planos |
| POST | `/api/orcamentos` | Criar orçamento (aceita enderecoObra, areaM2; gera numeroOrcamento + salva versão SINAPI ativa) |
| PUT | `/api/orcamentos/:id` | Atualizar orçamento |
| DELETE | `/api/orcamentos/:id` | Excluir orçamento (cascata) |
| GET | `/api/orcamentos/:id/arvore` | Árvore hierárquica leve |
| GET | `/api/orcamentos/:id/resumo` | Resumo financeiro por capítulo |
| POST | `/api/orcamentos/:id/renumerar` | Renumerar códigos dos capítulos |
| POST | `/api/orcamentos/:id/itens` | Adicionar item (auto-cria grupo nível 2 se necessário) |
| PUT | `/api/orcamentos/:id/itens/:itemId` | Editar item (spread condicional — não zera campos não enviados) |
| DELETE | `/api/orcamentos/:id/itens/:itemId` | Excluir item recursivamente |
| POST | `/api/orcamentos/:id/itens/reordenar` | Reordenar itens em lote |
| POST | `/api/orcamentos/:id/itens/lote` | Adicionar N itens com hierarquia (tempId/parentTempId) |
| POST | `/api/orcamentos/:id/itens/:itemId/vincular-insumo` | Vincular insumo SINAPI ao item |
| PUT | `/api/orcamentos/:id/itens/:itemId/mover` | Mover item entre capítulos |
| POST | `/api/orcamentos/:id/atualizar-precos-sinapi` | Preview de mudanças de preço (ou `?confirmar=true` para aplicar) |

### BDI `/api/bdi`
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/bdi/calcular` | Calcula BDI pela fórmula TCU |
| GET | `/api/bdi/referencias` | Valores de referência TCU |
| POST | `/api/bdi/salvar` | Salva configuração no banco |

### CUB `/api/cub`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/cub/projetos-padrao` | Lista tipos de projeto CUB |
| GET | `/api/cub/estados` | Estados disponíveis |
| GET | `/api/cub/valores` | Valores CUB/m² por estado e tipo |
| POST | `/api/cub/calcular` | Calcula orçamento paramétrico |
| POST | `/api/cub/importar` | Importa relatório PDF CUB |
| POST | `/api/cub/estimativas` | Salva estimativa CUB |
| GET | `/api/cub/estimativas/:clienteId` | Lista estimativas de um cliente |
| DELETE | `/api/cub/estimativas/:id` | Exclui estimativa |

### Matching `/api/matching`
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/matching/sugerir` | Sugestão automática de insumo SINAPI por fuzzy search |

### Cronograma `/api/cronograma`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/cronograma/:orcamentoId` | Lista tarefas ordenadas por ordem (limpa predecessoras inválidas automaticamente) |
| POST | `/api/cronograma/gerar/:orcamentoId` | Gera cronograma automático a partir do orçamento + SINAPI (body: dataInicio, jornadaHoras) |
| POST | `/api/cronograma/` | Cria tarefa manual |
| PUT | `/api/cronograma/:id` | Atualiza tarefa (converte datas YYYY-MM-DD → ISO) |
| DELETE | `/api/cronograma/:id` | Exclui tarefa |
| GET | `/api/cronograma/:orcamentoId/curva-s` | Retorna dados da Curva S semanal (planejado vs realizado) |

### Dashboard `/api/dashboard`
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/dashboard/:orcamentoId` | Dados consolidados: `orcamento`, `financeiro` (sem/com BDI, custo/m²), `materialVsMaoDeObra` por capítulo, `curvaMateriais` (ABC com resumo A/B/C), `composicoesAbertas` por capítulo. Resolve insumos recursivamente via Prisma. |

---

## 6. ESTADO ATUAL DAS PÁGINAS

| Rota | Arquivo | Estado |
|---|---|---|
| `/login` | `LoginPage.tsx` | ✅ Funcional — email/senha, JWT, toggle de senha, erro 403 para bloqueados |
| `/cadastro` | `CadastroPage.tsx` | ✅ Funcional — cadastro via token de convite de 7 dias |
| `/minha-conta` | `MinhaContaPage.tsx` | ✅ Funcional — editar nome/email, alterar senha com validação |
| `/admin/convites` | `AdminConvitesPage.tsx` | ✅ Funcional — criar convites, listar empresas, bloquear/reativar |
| `/admin/sinapi-import` | `AdminSinapiImport.tsx` | ✅ Funcional — drag-and-drop XLSX, progresso SSE, lista de versões |
| `/orcamentos` | `OrcamentosPage.tsx` | ✅ Funcional — lista, filtros, menu de ações, Nº ORÇA., busca inteligente |
| `/orcamentos/:id` | `OrcamentoPage.tsx` | ✅ Funcional — tabela hierárquica, painel SINAPI, BDI editável, botão atualizar preços SINAPI |
| `/clientes` | `Clientes.tsx` | ✅ Funcional — CRUD completo, busca, paginação |
| `/sinapi` | `Sinapi.tsx` | ✅ Funcional — busca composições e insumos, filtros UF/modalidade/"não contém", modal analítico, paginação |
| `/calculadora` | `CalculadoraCubPage.tsx` | ✅ Funcional — wizard CUB, estimativas vinculadas ao cliente, exportação PDF |
| `/relatorios` | `Relatorios.tsx` | ✅ Funcional completo — 6 blocos de relatório, cache, PDF, Excel |
| `/cronograma` | `Cronograma.tsx` | ✅ Funcional completo — geração automática, predecessoras, equipe, reagendamento, Curva S |
| `/dashboard` | `Dashboard.tsx` | ✅ Funcional completo — seletor de orçamento, 4 cards financeiros, 3 cards Curva ABC, tabela Material × Mão de Obra, tabela Curva ABC dos Materiais (layout card 2 linhas), tabela Composições Abertas com accordion multinível |

---

## 7. O QUE ESTÁ FUNCIONANDO (NÃO QUEBRAR)

- ✅ AppShell com sidebar navegável (--sidebar-w: 180px) e topbar
- ✅ CRUD de clientes com busca multi-palavra
- ✅ Lista de orçamentos com badge de itens (conta apenas nível 3 via groupBy)
- ✅ Coluna Nº ORÇA. na lista de orçamentos (formato `AAAA-NNNN`, sequencial por ano)
- ✅ Busca inteligente na lista de orçamentos (número, nome ou cliente)
- ✅ Menu de ações por orçamento: Renomear, Trocar cliente, Duplicar, Excluir
- ✅ Duplicação de orçamento com hierarquia preservada (nível 1 → 2 → 3) e nomes incrementais
- ✅ Tabela do orçamento: hierarquia visível, nível 2 oculto, collapse/expand, % por capítulo
- ✅ Nº ORÇA. exibido na segunda barra do detalhe do orçamento (em roxo)
- ✅ Datas "Criado" e "Mod." na segunda barra do detalhe do orçamento
- ✅ Coluna "Base" por item: badge SINAPI/TCPO/Editado/Manual
- ✅ Menu de ações por item (☰): Editar, Mover, Excluir
- ✅ Painel SINAPI lateral com busca, botão 👁 (detalhamento) e + Adicionar
- ✅ Modal analítico de composição com preços por UF
- ✅ Infobar: Referência SINAPI, Total sem BDI, BDI editável, Total com BDI, Custo/m²
- ✅ Barra do cliente com endereço e área m²
- ✅ Tela /sinapi com busca avançada, filtros, paginação e modal analítico
- ✅ Calculadora CUB com wizard 5 etapas e estimativas por cliente
- ✅ Sistema de toast autossuficiente (inline styles, 12s, topo-centro)
- ✅ Backend: auto-criação de grupo nível 2 ao inserir item
- ✅ Backend: PUT de item com spread condicional (não zera campos)
- ✅ Backend: busca multi-palavra (AND de ORs) em clientes, insumos e composições
- ✅ Backend: geração automática de `numeroOrcamento` ao criar e duplicar orçamentos
- ✅ Relatório Analítico — tabela completa capítulos/itens, exportação PDF e Excel
- ✅ Resumo por Capítulo — tabela com barras de participação proporcional
- ✅ Curva ABC do Orçamento — itens ordenados por valor, classificação A/B/C com badges
- ✅ Curva ABC dos Materiais — busca recursiva nas subcomposições, agrupamento por insumo
- ✅ Material vs Mão de Obra — distribuição proporcional por capítulo com gráfico empilhado
- ✅ Composições Abertas — accordion 3 níveis, bolinhas coloridas por tipo, subcomposições expansíveis
- ✅ Cache de relatórios com invalidação automática por `updatedAt` (`useRelatorioCache`)
- ✅ Dashboard executivo: seletor de orçamento, 4 cards financeiros (Total sem BDI, BDI, Total com BDI, Custo/m²)
- ✅ Dashboard: 3 cards Curva ABC (classe A/B/C com quantidade e % do custo)
- ✅ Dashboard: tabela Material × Mão de Obra por capítulo (barras proporcionais coloridas)
- ✅ Dashboard: tabela Curva ABC dos Materiais (layout 2 linhas por item: código+descrição e métricas)
- ✅ Dashboard: accordion Composições Abertas multinível (capítulo → item → insumos SINAPI)
- ✅ Backend: `dashboard.js` — rota `GET /api/dashboard/:orcamentoId` com resolução recursiva de insumos via Prisma
- ✅ Cronograma: geração automática a partir do orçamento (POST /api/cronograma/gerar/:id)
- ✅ Cronograma: cálculo de duração com MO recursiva (subcomposições SINAPI incluídas)
- ✅ Cronograma: hierarquia capítulos (nível 1) + composições (nível 2) com collapse independente na tabela e no Gantt
- ✅ Cronograma: numeração hierárquica (1, 1.1, 1.2, 2, 2.1...) calculada no frontend
- ✅ Cronograma: modal de equipe com ➖ ➕, recálculo de duração e formato original+extra no botão
- ✅ Cronograma: filtro de MO (exclui EPI, Ferramentas — só pessoas)
- ✅ Cronograma: predecessoras com modal de busca, tipos TI/II/TT/IT, defasagem em dias, recálculo em cascata
- ✅ Cronograma: reagendamento da obra via botão ✏️ no card Início da Obra (desloca todas as datas)
- ✅ Cronograma: cards de resumo no topo (Início, Término, Duração, Tarefas, Pico de Equipe, Progresso)
- ✅ Cronograma: Curva S semanal (planejado vs realizado) com recharts, valores do orçamento, 3 cards de desvio
- ✅ Cronograma: salvamento persistente no banco com conversão de datas YYYY-MM-DD → ISO completo
- ✅ Backend: limpeza automática de predecessoras inválidas no GET /api/cronograma/:orcamentoId
- ✅ Sistema de autenticação JWT com login e logout
- ✅ Cadastro via convite com link único de 7 dias
- ✅ Separação de dados por empresa (cada empresa vê apenas seus orçamentos e clientes)
- ✅ Proteção de rotas — quem não está logado é redirecionado para /login
- ✅ Proteção de rotas admin — só isAdmin acessa /admin/*
- ✅ Sidebar dinâmica — menus admin (CUB, Convites, Importar SINAPI) só aparecem para administrador
- ✅ Perfil do usuário na sidebar com nome e email reais (decodificados do JWT)
- ✅ Página "Minha Conta" — editar nome, email e alterar senha
- ✅ Bloquear/reativar acesso de empresas pelo painel admin
- ✅ Upload de XLSX SINAPI com progresso em tempo real via SSE (insumos 0–30%, composições 30–70%, analítico 70–100%)
- ✅ Lista de versões SINAPI importadas na tela de importação (badges verde/cinza, data, totais)
- ✅ Versão SINAPI travada por orçamento (mesReferenceSinapi/anoReferenceSinapi gravados ao criar)
- ✅ Botão "Atualizar preços SINAPI" no orçamento com modal de preview e confirmação
- ✅ Token JWT enviado automaticamente em todas as requisições via interceptor Axios
- ✅ Modal "Editar info" no menu de orçamentos — substitui "Trocar cliente", abre preenchido com dados atuais (nome, cliente, endereço, tipo, estado, desonerado, área m²)
- ✅ Badge "ref. SP" na listagem da Base SINAPI — backend busca fallback SP em lote para composições sem preço na UF selecionada
- ✅ Painel SINAPI não fecha ao clicar dentro do modal (stopPropagation no container)
- ✅ Segurança: rotas dashboard, cronograma, BDI e CUB protegidas com autenticar + verificação de empresaId
- ✅ handleMoverItem em OrcamentoPage.tsx corrigido para usar api.put (Axios com JWT) em vez de fetch nativo
- ✅ Base Própria — página /base-propria com tabela de composições por empresa
- ✅ Base Própria — código automático formato BP-XXXX (tabela ContadorBasePropria, nunca reutiliza)
- ✅ Base Própria — modal de criação/edição com insumos inline (tabela editável de coef. e preço)
- ✅ Base Própria — importação do SINAPI com detalhamento completo (insumos + fallback SP)
- ✅ Base Própria — preço unitário calculado automaticamente pela soma dos insumos
- ✅ Base Própria — busca com debounce e paginação
- ✅ Modal "Editar item" no orçamento — abre com insumos carregados; item SINAPI é convertido para Base Própria (novo código BP-XXXX); item PRÓPRIA sincroniza com Base Própria
- ✅ Preço unitário na tabela do orçamento não é mais editável diretamente — edição centralizada no modal ✏️
- ✅ OrcamentoPage migrada para AppShellLayout — sidebar correta e consistente com todas as outras páginas
- ✅ Modal Base Própria no orçamento — busca e adiciona composições BP diretamente no capítulo selecionado, atualiza tabela imediatamente
- ✅ Modal de detalhamento analítico para composições da Base Própria (👁) — visual padronizado igual ao modal SINAPI
- ✅ Modal "Editar item" no orçamento — converte SINAPI → Base Própria (novo código BP-XXXX); item PRÓPRIA sincroniza com Base Própria
- ✅ Buscar insumos/composições SINAPI ao criar composição na Base Própria — botão "🔍 Buscar no SINAPI" no modal de criação/edição
- ✅ Rate limiting no login — máximo 10 tentativas por 15 minutos (`express-rate-limit`)
- ✅ Rota `PUT /sinapi/versoes/:id/ativar` protegida com `autenticar` + `isAdmin`
- ✅ Upload SINAPI limitado a 50 MB
- ✅ Paleta de cores atualizada — cor principal alterada de roxo (`#7c3aed`) para azul-petróleo (`#0588A6`) em todos os 25 arquivos do frontend

---

## 8. REGRAS DE NEGÓCIO IMPORTANTES

### Hierarquia de criação de itens
`POST /orcamentos/:id/itens` com `nivel: 3` e `parentId` de um nível 1 → backend automaticamente busca ou cria um grupo nível 2 e associa o item a ele.

### Busca multi-palavra
Split por espaço + `AND` de `OR`s. Ex.: "escavacao mecanica" → `AND [OR[codigo~'escavacao', desc~'escavacao'], OR[codigo~'mecanica', desc~'mecanica']]`.

### Versão SINAPI ativa
A infobar do orçamento busca `sinapiApi.versaoAtiva()` e exibe o mês/ano de referência. Todos os preços são relativos à versão ativa no banco.

### Custo por m²
Bloco "Custo/m²" na infobar só aparece quando `orc.areaM2` está preenchido. Campo cadastrado no modal de criação de orçamento.

### Fallback de preço por UF
Quando uma composição não tem preço para a UF solicitada, usa o preço de SP como fallback. A resposta inclui `precoFallbackSP: true` e `usouFallbackSP: true`.

### Badge "ref. SP"
Na tela /sinapi e nos modais analíticos, quando o preço usa fallback de SP, aparece um badge "ref. SP" ao lado do valor.

### Numeração de orçamentos
Campo `numeroOrcamento` gerado pelo backend no formato `AAAA-NNNN`. Controlado pela tabela `ContadorOrcamento`. Sequência anual, nunca reutiliza números de orçamentos excluídos. Gerado automaticamente tanto na criação quanto na duplicação.

### Cache de relatórios
`useRelatorioCache<T>(tipo, orcamentoId, updatedAt)` — salva dados no `localStorage`. Chave inclui versão do cache (ex: `composicoes-abertas-v3`) para invalidação ao alterar lógica. Cache é invalidado automaticamente quando `updatedAt` do orçamento muda.

---

## 9. BUGS CONHECIDOS

### 🟡 Pendentes

1. **Exportação PDF** — Botão "⇓ PDF" sem feedback.
2. **LocalStorage e JWT** — `useRelatorioCache` usa `localStorage` para cache de relatórios (exceção documentada às regras gerais). O token JWT é armazenado em `localStorage` via `auth.ts` (chave `orcalivre_token`) — aceito por decisão de design para MVP.

### ✅ Resolvidos (histórico)

- ~~**BUG A (Sinapi.tsx):** Cabeçalho da tabela não é sticky~~ — `sticky top-0 z-10` nos `th` já funcionava corretamente; investigação confirmou que não havia bloqueio real.
- ~~**BUG B (Sinapi.tsx):** Badge "ref. SP" não aparecia na listagem~~ — corrigido em `composicoes.js`: backend agora busca preços SP em lote como fallback e retorna `usouFallbackSP: true` / `precoFallbackSP`.
- ~~**Breadcrumb duplicado**~~ — corrigido.
- ~~**Painel SINAPI fecha**~~ — corrigido: `onClick={e => e.stopPropagation()}` adicionado ao container do modal SINAPI em `OrcamentoPage.tsx`.
- ~~**Bug fallback SP no detalhamento analítico** (`GET /composicoes/:codigo`)~~ — corrigido: backend usa `codigo` para insumos e `codigoSinapi` para subcomposições corretamente; Sets `insumoFallbackSPSet` e `subCompFallbackSPSet` marcam `usouFallbackSP: true` apenas quando há preço real em SP.
- ~~**Rota PUT /sinapi/versoes/:id/ativar sem autenticação**~~ — corrigido: adicionado `autenticar` + verificação `isAdmin`.
- ~~**Rate limiting ausente no login**~~ — corrigido: `express-rate-limit` instalado, máximo 10 tentativas por 15 minutos.
- ~~**Limite de upload excessivo**~~ — corrigido: reduzido de 500 MB para 50 MB.

### 🔵 Não implementados (placeholders)
- Exportação PDF do orçamento completo — descartado; relatórios analíticos já cobrem essa necessidade via PDF por capítulos.

---

## 10. ROADMAP

### ✅ Fase 1 (concluída)
- [x] Schema PostgreSQL + Prisma
- [x] API REST: Clientes, Insumos, BDI, Orçamentos, Matching
- [x] Tela de Clientes (CRUD completo)
- [x] Tela de Orçamentos (lista + ações completas)
- [x] Tela do Orçamento (tabela hierárquica, painel SINAPI, BDI)
- [x] AppShell com sidebar navegável

### ✅ Fase 2 (concluída)
- [x] Calculadora paramétrica CUB (wizard 5 etapas, estimativas por cliente)
- [x] Base SINAPI completa importada (~87k itens)
- [x] Tela /sinapi com busca avançada e detalhamento analítico
- [x] Infobar do orçamento com versão SINAPI, BDI, custo/m²
- [x] Duplicação de orçamentos com hierarquia preservada
- [x] Menu de ações por orçamento (Renomear, Trocar cliente, Duplicar, Excluir)

### ✅ Fase 2.5 (concluída)
- [x] Numeração automática de orçamentos (`numeroOrcamento`, formato `AAAA-NNNN`)
- [x] Tabela `ContadorOrcamento` no banco para controle de sequência anual
- [x] Coluna Nº ORÇA. na lista de orçamentos com busca inteligente
- [x] Nº ORÇA. e datas na segunda barra do detalhe do orçamento
- [x] Página de Relatórios completa — 6 blocos funcionais:
  - [x] Relatório Analítico (PDF + Excel)
  - [x] Resumo por Capítulo
  - [x] Curva ABC do Orçamento
  - [x] Curva ABC dos Materiais (resolução recursiva de subcomposições)
  - [x] Material vs Mão de Obra (gráfico empilhado por capítulo)
  - [x] Composições Abertas (accordion 3 níveis, bolinhas coloridas, impressão forçada expandida)
- [x] Hook `useRelatorioCache` com invalidação por `updatedAt`
- [x] Backend: `composicoes.js` enriquece analítico com `precoUnitario` por insumo

### ✅ Fase 3 (concluída)
- [x] Cronograma Gantt automático (geração a partir do orçamento SINAPI)
- [x] Predecessoras com tipos TI/II/TT/IT e defasagem
- [x] Curva S automática semanal (planejado vs realizado)
- [x] Dashboard com gráficos reais (recharts)

### 🔄 Fase 4 (em andamento)
- [x] Autenticação multi-usuário (JWT) com convites
- [x] Separação de dados por empresa
- [x] Importação manual SINAPI via upload XLSX com progresso SSE
- [x] Versão SINAPI por orçamento + botão de atualização de preços
- [x] Base Própria — composições e insumos personalizados por empresa (/base-propria)
- [ ] reCAPTCHA no login/cadastro (implementar quando publicar)
- [ ] Sincronização automática SINAPI (cron job — implementar quando publicar)
- [ ] Integração IA (OpenAI)

---

## 11. PADRÕES DE CÓDIGO

### Geral
- **Idioma dos comentários:** Português brasileiro
- **Idioma dos nomes de variáveis/funções:** camelCase em inglês
- TypeScript tipado — **proibido usar `any`** salvo casos extremos documentados
- `async/await` obrigatório — proibido encadear `.then()`
- Tratar todos os erros com `try/catch` e exibir feedback via toast

### Componentes React
- Um componente por arquivo
- PascalCase nos nomes de arquivos e componentes
- Hooks customizados em `src/hooks/` com prefixo `use`
- **Proibido** usar `localStorage` ou `sessionStorage` diretamente — exceções documentadas: `useRelatorioCache` (cache de relatórios) e `auth.ts` (token JWT com chave `orcalivre_token`)
- CSS inline via `style={{}}` ou via `const PAGE_CSS = \`...\`` + `<style>{PAGE_CSS}</style>`

### Estilização
- Tailwind CSS puro — **proibido instalar** MUI, Ant Design, Chakra UI ou similares
- Dark mode apenas quando implementado de forma consistente em todo o app

### Backend
- Validar inputs em todas as rotas antes de tocar no banco
- Respostas de erro: `{ error: string, details?: any }`
- Nunca expor stack traces em produção

---

## 12. REGRAS ABSOLUTAS (NUNCA FAÇA)

- ❌ Não alterar `schema.prisma` sem rodar `npx prisma migrate dev`
- ❌ Não commitar arquivos `.env` ou credenciais
- ❌ Não criar mock data hardcoded em arquivos de produção
- ❌ Não instalar bibliotecas de componentes UI (MUI, Ant Design, etc.)
- ❌ Não remover funcionalidades que já estão funcionando (lista na seção 7)
- ❌ Não usar `any` no TypeScript
- ❌ Não criar novas rotas sem registrá-las no sidebar (`AppShell.tsx`) e no router (`main.tsx`)
- ❌ Não alterar arquivos de configuração (vite.config, tsconfig, prisma) sem avisar

---

## 13. COMANDOS ESSENCIAIS

```bash
# BACKEND
cd backend
npm install
cp .env.example .env          # configurar DATABASE_URL e JWT_SECRET
npx prisma migrate dev         # aplicar migrations
npx prisma studio              # visualizar banco no browser
node scripts/criarAdmin.js    # criar usuário admin inicial (primeira vez)
npm run dev                    # → http://localhost:3001

# FRONTEND
cd frontend
npm install
echo 'VITE_API_URL=http://localhost:3001/api' > .env
npm run dev                    # → http://localhost:5173
npm run build                  # build de produção (deve ter 0 erros TS)
npm run lint                   # verificar erros de lint

# IMPORTAR BASE SINAPI COMPLETA
cd backend
node scripts/importarSinapi.js --arquivo=../../sinapi.xlsx --estado=SP --mes=1 --ano=2026

# NUMERAR ORÇAMENTOS EXISTENTES (migração única)
cd backend
node scripts/numerarOrcamentosExistentes.js

# SEED DE INSUMOS DE TESTE (43 itens)
cd backend
node scripts/seedInsumosTeste.js
```

---

## 14. VARIÁVEIS DE AMBIENTE

**Backend `.env`:**
```
DATABASE_URL=postgresql://orcalivre:suasenha@localhost:5432/orcalivre?schema=public
PORT=3001
JWT_SECRET=seu_segredo_aqui
```

**Frontend `.env`:**
```
VITE_API_URL=http://localhost:3001/api
```

---

*Última atualização: 04/04/2026 — Checkpoint git: `382b0f6`*
