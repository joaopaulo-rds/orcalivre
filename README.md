# ObrasMais — App de Orçamento de Obras

Conversão de uma planilha Excel de 43 MB em uma aplicação web moderna para orçamento de obras civis. Substitui lógica VBA complexa por uma interface React responsiva com backend Node.js e banco PostgreSQL.

**Público-alvo:** Construtores, engenheiros, orçamentistas e autônomos da construção civil brasileira.

---

## 1. Stack Tecnológica

### Frontend
| Pacote | Versão | Função |
|---|---|---|
| react | ^18.3.1 | UI framework |
| react-dom | ^18.3.1 | Renderização DOM |
| react-router-dom | ^6.24.1 | Roteamento SPA |
| @tanstack/react-query | ^5.51.1 | Cache e estado de servidor |
| @tanstack/react-query-devtools | ^5.51.1 | DevTools (dev only) |
| axios | ^1.7.2 | Cliente HTTP |
| @react-pdf/renderer | ^4.3.2 | Geração de PDF no browser |
| recharts | ^2.12.7 | Gráficos (pizza, barras) |
| framer-motion | ^11.3.8 | Animações |
| lucide-react | ^0.408.0 | Ícones SVG |
| react-hook-form | ^7.52.1 | Formulários |
| @hookform/resolvers | ^3.9.0 | Validação com Zod |
| zod | ^3.23.8 | Schema validation |
| typescript | ^5.5.3 | Tipagem estática |
| vite | ^5.3.4 | Build tool / dev server |
| tailwindcss | ^3.4.6 | Estilização utilitária |

### Backend
| Pacote | Versão | Função |
|---|---|---|
| express | ^4.19.2 | Framework HTTP |
| @prisma/client | ^5.14.0 | ORM / cliente do banco |
| prisma | ^5.14.0 | CLI de migrations (devDependency) |
| cors | ^2.8.5 | Middleware CORS |
| helmet | ^7.1.0 | Headers de segurança |
| morgan | ^1.10.0 | Logger de requisições |
| multer | ^2.1.1 | Upload de arquivos (PDF) |
| pdf-parse | ^1.1.4 | Extração de texto de PDF |
| xlsx | ^0.18.5 | Leitura de planilhas Excel |
| express-validator | ^7.1.0 | Validação de inputs |
| dotenv | ^16.4.5 | Variáveis de ambiente |
| nodemon | ^3.1.4 | Hot-reload em dev (devDependency) |
| jest | ^29.7.0 | Testes unitários (devDependency) |

**Banco de Dados:** PostgreSQL via Supabase (pooler PgBouncer, `aws-0-sa-east-1`)

---

## 2. Estrutura de Pastas

```
MEU_APP_ORCAMENTO/
│
├── backend/
│   ├── server.js                        # Entry point Express: rotas, middlewares, error handler
│   ├── lib/
│   │   └── prisma.js                    # Singleton Prisma com retry automático (3x, P2024/ECONNRESET)
│   ├── prisma/
│   │   ├── schema.prisma                # Schema completo do banco (10 models, 4 enums)
│   │   └── migrations/                  # Histórico de migrations SQL
│   │       ├── 20260223010921_add_matching_fields/
│   │       ├── 20260304015909_add_cub_models/
│   │       └── 20260304020000_fix_cub_valor_unique_key/
│   ├── routes/
│   │   ├── clientes.js                  # CRUD completo de clientes com busca e paginação
│   │   ├── insumos.js                   # Busca de insumos SINAPI/TCPO com fuzzy search
│   │   ├── orcamentos.js                # CRUD orçamentos + itens hierárquicos (3 níveis)
│   │   ├── bdi.js                       # Cálculo BDI pela fórmula TCU + salvar config
│   │   ├── cub.js                       # Calculadora CUB: projetos-padrão, valores, importação PDF, estimativas
│   │   ├── calculadoras.js              # Calculadoras paramétricas legacy (Galpão, Casa, Reforma)
│   │   ├── matching.js                  # Matching automático SINAPI por fuzzy search
│   │   └── cronograma.js                # CRUD tarefas do cronograma por orçamento
│   ├── src/
│   │   ├── services/
│   │   │   └── cubParser.js             # Parser de PDF CUB: extrai valores do Relatório 5 CBIC
│   │   └── scripts/
│   │       ├── importarCub.js           # Script: importa valores CUB de múltiplos PDFs
│   │       └── seedProjetosPadrao.js    # Script: seed dos 19 projetos-padrão ABNT no banco
│   ├── services/
│   │   └── matchingPrecos.js            # Algoritmo fuzzy search para matching SINAPI
│   ├── scripts/
│   │   ├── importarInsumos.js           # Importa insumos da aba INSUMO do Excel
│   │   └── seedInsumosTeste.js          # Seed de 43 insumos de teste
│   ├── tests/
│   │   └── calculadoras.test.js         # Testes unitários das calculadoras (Jest)
│   ├── docs/
│   │   └── fase2_matching.md            # Documentação do algoritmo de matching
│   ├── dados-cub/                       # PDFs CUB por estado (ex: dados-cub/DF/relatorio5.pdf)
│   ├── .env                             # Variáveis de ambiente (não versionado)
│   ├── .env.example                     # Modelo das variáveis necessárias
│   ├── .gitignore                       # Ignora dados-cub/
│   └── package.json
│
└── frontend/
    ├── index.html                       # Entry point HTML (Vite)
    ├── vite.config.ts                   # Config Vite: proxy /api → localhost:3001
    ├── tailwind.config.js               # Config Tailwind
    ├── tsconfig.json                    # TypeScript: target ES2022, exclui src/api e src/examples
    ├── src/
    │   ├── main.tsx                     # Root: BrowserRouter, QueryClientProvider, todas as rotas
    │   ├── index.css                    # Estilos globais + import Tailwind
    │   ├── vite-env.d.ts                # Tipos para import.meta.env
    │   ├── lib/
    │   │   └── api.ts                   # Cliente Axios + todas as funções de API + interfaces TypeScript
    │   ├── hooks/
    │   │   ├── useCub.ts                # Hook + FATORES_EQUIVALENCIA + calcularAreaEquivalente()
    │   │   ├── useOrcamento.ts          # Hook React Query para orçamento individual
    │   │   └── useMatching.ts           # Hook para matching automático SINAPI
    │   ├── types/
    │   │   └── cub.ts                   # Tipos TypeScript para a Calculadora CUB
    │   ├── pages/
    │   │   ├── OrcamentosPage.tsx       # Lista de orçamentos por cliente + tabela de estimativas CUB
    │   │   ├── OrcamentoPage.tsx        # Editor de orçamento individual (capítulos, itens, BDI)
    │   │   ├── NovoOrcamentoPage.tsx    # Formulário de criação de orçamento
    │   │   ├── Clientes.tsx             # CRUD completo de clientes
    │   │   ├── CalculadoraCubPage.tsx   # Calculadora paramétrica CUB (wizard 5 etapas)
    │   │   ├── AdminCub.tsx             # Admin: upload de PDFs CUB, importação, gestão
    │   │   ├── Dashboard.tsx            # Placeholder — futuro dashboard com gráficos
    │   │   ├── DashboardPage.tsx        # Variante do dashboard (legacy)
    │   │   ├── Cronograma.tsx           # Placeholder — futuro Gantt
    │   │   ├── Sinapi.tsx               # Placeholder — futura busca SINAPI
    │   │   └── Relatorios.tsx           # Placeholder — futuros relatórios PDF
    │   └── components/
    │       ├── AppShell.tsx             # Layout principal: sidebar + área de conteúdo
    │       ├── CalculadoraWizard.tsx    # Calculadora paramétrica legacy (Galpão, Casa, Reforma)
    │       ├── ItensOrcamentoTable.tsx  # Tabela de itens (criada, ainda não integrada ao wizard)
    │       ├── MatchingReview.tsx       # UI de revisão do matching automático SINAPI
    │       ├── OrcamentoPDF.tsx         # Template PDF para orçamento (@react-pdf/renderer)
    │       └── calculadora/             # Componentes do wizard CUB (5 etapas)
    │           ├── EtapaTipoObra.tsx    # Etapa 1: seleção do tipo de obra
    │           ├── EtapaProjetoPadrao.tsx # Etapa 2: seleção do projeto-padrão ABNT
    │           ├── EtapaDimensoes.tsx   # Etapa 3: área construída + área equivalente automática
    │           ├── EtapaCliente.tsx     # Etapa 4: vínculo com cliente
    │           ├── EtapaResultado.tsx   # Etapa 5: resultado com BDI e download PDF
    │           └── EstimativaCubPDF.tsx # Template PDF da estimativa CUB
    └── .env                             # VITE_API_URL (não versionado)
```

---

## 3. Schema do Banco de Dados

### Enums

```
TipoObra:         GALPAO | CASA | REFORMA | EDIFICIO | NAO_DEFINIDO
StatusOrcamento:  RASCUNHO | APROVADO | ENVIADO | ARQUIVADO
FonteInsumo:      SINAPI | TCPO | MANUAL | COMPOSICAO
TipoEncargo:      HORISTA | MENSALISTA | CONTRATADO
```

### Models

#### `Cliente` (`clientes`)
| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| nome | String | Nome completo |
| endereco | String? | Endereço |
| email | String? | E-mail |
| telefone | String? | Telefone fixo |
| celular | String? | Celular |
| tipoObra | TipoObra | Tipo de obra preferencial |
| cnpjCpf | String? | CNPJ ou CPF |
| createdAt / updatedAt | DateTime | Timestamps |
| orcamentos | Orcamento[] | Orçamentos deste cliente |

#### `Insumo` (`insumos`)
| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| codigo | String unique | Código SINAPI/TCPO |
| descricao | String | Descrição do insumo |
| unidade | String? | Unidade (m², m³, un, h...) |
| precoDesonerado | Decimal(12,4)? | Preço com desoneração |
| precoNaoDesonerado | Decimal(12,4)? | Preço sem desoneração |
| fonte | FonteInsumo | SINAPI, TCPO, MANUAL ou COMPOSICAO |
| estado | String? | UF de referência |
| dataReferencia | DateTime? | Data do preço |
| categoria | String? | Categoria do insumo |

#### `Orcamento` (`orcamentos`)
| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| clienteId | String? | FK → Cliente |
| nome | String | Nome do orçamento |
| tipoObra | TipoObra | Tipo de obra |
| estado | String? | UF da obra |
| desonerado | Boolean | Modalidade de preço |
| bdiPercentual | Decimal(6,4)? | BDI em % |
| totalSemBdi | Decimal(14,2)? | Total direto |
| totalComBdi | Decimal(14,2)? | Total com BDI |
| status | StatusOrcamento | RASCUNHO, APROVADO, ENVIADO, ARQUIVADO |
| observacoes | String? | Notas internas |

#### `OrcamentoItem` (`orcamento_itens`)
Estrutura hierárquica: Capítulo (nível 1) → Grupo (nível 2) → Item (nível 3)

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| orcamentoId | String | FK → Orcamento (cascade delete) |
| parentId | String? | FK → OrcamentoItem pai |
| nivel | Int | 1=Capítulo, 2=Grupo, 3=Item |
| ordem | Int | Posição na lista |
| codigo | String? | Código do item |
| descricao | String | Descrição |
| unidade | String? | Unidade de medida |
| quantidade | Decimal(14,4)? | Quantidade |
| precoUnitario | Decimal(14,4)? | Preço unitário |
| total | Decimal(14,2)? | quantidade × precoUnitario |
| insumoId | String? | FK → Insumo SINAPI vinculado |
| confiancaMatch | String? | ALTA / MEDIA / BAIXA / MANUAL |
| scoreMatch | Decimal(5,4)? | Score fuzzy (0.0 a 1.0) |
| pareadoAuto | Boolean | Pareado automaticamente? |
| origemWizard | Boolean | Veio da calculadora paramétrica? |

#### `ParametroCalculo` (`parametros_calculo`)
Inputs da calculadora paramétrica vinculados a um orçamento (relação 1:1).

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| orcamentoId | String unique | FK → Orcamento |
| tipoObra | TipoObra | Tipo de obra calculada |
| areaTotal | Decimal(10,2)? | Área total em m² |
| peDirecto | Decimal(6,2)? | Pé-direito (galpão) |
| tipoCobertura | String? | Tipo de cobertura (galpão) |
| tipoPiso | String? | Tipo de piso (galpão) |
| numPavimentos | Int? | Número de pavimentos |
| padrao | String? | SIMPLES / NORMAL / ALTO |
| servicosSelecionados | Json? | Array de serviços (reforma) |
| custoEstimadoM2 | Decimal(10,2)? | Custo estimado por m² |
| jsonParams | Json? | Parâmetros extras livres |

#### `EncargoSocial` (`encargos_sociais`)
Replica as 6 abas da planilha (ISD, ISE, ICD, CSD, CCD, CSE).

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| nome | String | Nome do encargo |
| percentual | Decimal(6,4) | Percentual |
| tipo | TipoEncargo | HORISTA, MENSALISTA ou CONTRATADO |
| desonerado | Boolean | Modalidade de desoneração |
| grupo | String? | INSS, FGTS, RAT, TERCEIROS... |

#### `ConfigBDI` (`config_bdi`)
| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| nome | String | Nome da configuração |
| administracaoCentral | Decimal(6,4) | AC (%) |
| seguroRisco | Decimal(6,4) | S + R (%) |
| garantia | Decimal(6,4) | G (%) |
| despesasFinanceiras | Decimal(6,4) | DF (%) |
| lucro | Decimal(6,4) | L (%) |
| bdiCalculado | Decimal(6,4) | Resultado: `[(1+AC+S+R+G)/(1-DF-L)]-1` |

#### `CronogramaTarefa` (`cronograma_tarefas`)
| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| orcamentoId | String | FK → Orcamento (cascade delete) |
| nome | String | Nome da tarefa |
| duracaoDias | Int? | Duração em dias |
| predecessoras | String? | IDs predecessores (separados por vírgula) |
| inicio | DateTime? | Data de início |
| termino | DateTime? | Data de término |
| percentualConcluido | Decimal(5,2) | Progresso (0 a 100) |
| ordem | Int | Posição na lista |

#### `CubProjetoPadrao` (`cub_projetos_padrao`)
19 projetos fixos da ABNT NBR 12721:2006 (R1-B, R1-N, R1-A, R8-N, PP-4N, GI, CSL-16, etc.)

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| codigo | String unique | Sigla do projeto (ex: R8-N) |
| nome | String | Descrição completa |
| categoria | String | RESIDENCIAL / COMERCIAL / GALPAO / POPULAR |
| padrao | String? | BAIXO / NORMAL / ALTO |
| numPavimentos | Int? | 1, 4, 8 ou 16 pavimentos |
| areaProjeto | Decimal(10,2)? | Área equivalente de projeto da NBR (m²) |
| descricao | String? | Descrição textual da norma |
| ativo | Boolean | Exibido na calculadora? |

#### `CubValor` (`cub_valores`)
Valores mensais do CUB por estado, projeto-padrão e modalidade (Relatório 5 CBIC).

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| estado | String | UF (SP, RJ, DF, SC...) |
| mesReferencia | DateTime | Primeiro dia do mês (UTC) |
| projetoPadraoId | String | FK → CubProjetoPadrao |
| desonerado | Boolean | Com ou sem desoneração |
| materiais | Decimal(10,2) | Custo materiais (R$/m²) |
| maoDeObra | Decimal(10,2) | Custo mão de obra (R$/m²) |
| despesasAdministrativas | Decimal(10,2) | Despesas admin (R$/m²) |
| equipamentos | Decimal(10,2) | Equipamentos (R$/m²) |
| cubTotal | Decimal(10,2) | Soma das 4 composições (R$/m²) |
| fonte | String | "CBIC" (padrão) |
| **Unique** | | (estado, mesReferencia, projetoPadraoId, desonerado) |

#### `CalculadoraResultado` (`calculadora_resultados`)
Histórico de estimativas geradas pela Calculadora CUB.

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| clienteId | String? | UUID do cliente (sem FK Prisma) |
| tipoObra | TipoObra | Tipo de obra |
| estado | String | UF utilizada |
| projetoPadraoId | String? | FK → CubProjetoPadrao |
| areaM2 | Decimal(10,2) | Área construída informada |
| cubUnitario | Decimal(10,2) | CUB de referência (R$/m²) |
| fatorCorrecao | Decimal(6,4) | Fator de equivalência da NBR (padrão 1,0) |
| valorEstimado | Decimal(14,2) | Total = areaM2 × cubUnitario × fator |
| orcamentoId | String? unique | UUID do orçamento gerado (sem FK Prisma) |
| parametros | Json? | BDI, nome do cliente, área equivalente, decomposição de custos |
| createdAt | DateTime | Data da estimativa |

#### `SinapiAtualizacao` (`sinapi_atualizacoes`)
Log de sincronizações da base SINAPI.

| Campo | Tipo | Descrição |
|---|---|---|
| id | String UUID | PK |
| estado | String | UF atualizada |
| dataReferencia | DateTime | Competência dos preços |
| totalInsumos | Int? | Quantidade importada |
| status | String | SUCESSO / ERRO / PROCESSANDO |
| log | String? | Mensagem de detalhes |

---

## 4. Endpoints da API

### Health Check
| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Status do servidor + timestamp |

### Clientes — `/api/clientes`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| GET | `/` | `?busca=`, `?tipoObra=`, `?page=1`, `?limit=20` | Lista clientes com busca e paginação |
| GET | `/:id` | `id` UUID | Busca cliente + orçamentos vinculados |
| POST | `/` | `{ nome, endereco?, email?, telefone?, celular?, tipoObra?, cnpjCpf? }` | Cria cliente |
| PUT | `/:id` | `id` + mesmos campos do POST | Atualiza cliente |
| DELETE | `/:id` | `id` UUID | Remove cliente (bloqueado se tem orçamentos) |

### Insumos — `/api/insumos`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| GET | `/` | `?busca=`, `?estado=`, `?fonte=`, `?page=`, `?limit=` | Busca insumos (fuzzy search ativo) |
| GET | `/:id` | `id` UUID | Detalhe de um insumo |

### Orçamentos — `/api/orcamentos`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| GET | `/` | `?clienteId=`, `?status=`, `?page=`, `?limit=` | Lista orçamentos |
| GET | `/:id` | `id` UUID | Orçamento completo |
| GET | `/:id/arvore` | `id` UUID | Itens em árvore hierárquica |
| GET | `/:id/resumo` | `id` UUID | Totais, BDI, capítulos |
| POST | `/` | `{ nome, clienteId?, tipoObra?, estado?, desonerado?, bdiPercentual? }` | Cria orçamento |
| PUT | `/:id` | `id` + campos do orçamento | Atualiza orçamento |
| DELETE | `/:id` | `id` UUID | Remove orçamento (cascade em itens) |
| POST | `/:id/itens` | `{ nivel, descricao, parentId?, ordem?, codigo?, unidade?, quantidade?, precoUnitario? }` | Adiciona item |
| PUT | `/:id/itens/:itemId` | campos do item | Atualiza item |
| DELETE | `/:id/itens/:itemId` | — | Remove item |
| POST | `/:id/itens/:itemId/vincular-insumo` | `{ insumoId, quantidade }` | Vincula insumo SINAPI ao item |
| POST | `/:id/itens/reordenar` | `{ itens: [{ id, ordem }] }` | Reordena itens |
| POST | `/:id/renumerar` | — | Renumera capítulos automaticamente |
| POST | `/:id/itens/lote` | `{ itens: [...] }` | Insere múltiplos itens de uma vez |

### BDI — `/api/bdi`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| POST | `/calcular` | `{ ac, sr, g, df, l }` | Calcula BDI pela fórmula TCU |
| GET | `/referencias` | — | Valores de referência TCU por tipo de obra |
| POST | `/salvar` | `{ nome, ac, sr, g, df, l }` | Salva configuração de BDI no banco |

### CUB — `/api/cub`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| GET | `/projetos-padrao` | — | Lista 19 projetos-padrão ABNT ativos |
| GET | `/estados-disponiveis` | — | Estados com dados CUB + períodos disponíveis |
| GET | `/valores` | `?estado=`, `?ano=`, `?mes=`, `?desonerado=` | Valores CUB de um estado/período |
| GET | `/valor/:sigla` | `sigla`, `?estado=`, `?ano=`, `?mes=`, `?desonerado=` | Valor CUB de uma sigla específica |
| POST | `/calcular` | `{ sigla, estado, mes, ano, desonerado, areaM2, bdi }` | Calcula estimativa com BDI |
| POST | `/salvar-resultado` | `{ tipoObra, estado, sigla, areaM2, cubUnitario, fatorCorrecao, valorEstimado, clienteId?, orcamentoId?, parametros? }` | Salva estimativa gerada |
| GET | `/estimativas` | `?clienteId=` UUID | Lista estimativas de um cliente |
| DELETE | `/estimativas/:id` | `id` UUID | Remove estimativa |
| POST | `/importar` | `{ estado, dados: [...] }` | Importa valores CUB de JSON |
| POST | `/upload-pdf` | `multipart/form-data: arquivo (PDF), estado` | Upload e importação do Relatório 5 CBIC |
| GET | `/arquivo-pdf` | `?estado=`, `?ano=`, `?mes=` | Verifica/serve o PDF armazenado |
| DELETE | `/registros` | `?estado=`, `?ano=`, `?mes=` | Remove todos os registros de um estado/período |

### Matching — `/api/matching`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| POST | `/parear` | `{ orcamentoId, estado?, forcar? }` | Matching automático fuzzy para um orçamento |
| POST | `/busca-livre` | `{ texto, estado?, limite? }` | Busca livre de insumo por texto |
| POST | `/pareiar-manual` | `{ itemId, insumoId }` | Vincula manualmente um insumo a um item |
| POST | `/salvar-orcamento` | `{ orcamentoId, itens }` | Salva resultado do matching no orçamento |
| GET | `/stats/:orcamentoId` | `orcamentoId` UUID | Estatísticas de matching de um orçamento |

### Calculadoras Legacy — `/api/calculadoras`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| GET | `/config` | — | Configurações das calculadoras disponíveis |
| POST | `/estimar` | `{ tipoObra, area, ... }` | Estimativa paramétrica (Galpão/Casa/Reforma) |
| POST | `/inserir-no-orcamento` | `{ orcamentoId, itens }` | Insere itens estimados no orçamento |

### Cronograma — `/api/cronograma`
| Método | Rota | Parâmetros | Descrição |
|---|---|---|---|
| GET | `/:orcamentoId` | `orcamentoId` UUID | Lista tarefas de um orçamento |
| POST | `/` | `{ orcamentoId, nome, duracaoDias?, inicio?, termino?, predecessoras? }` | Cria tarefa |
| PUT | `/:id` | `id` + campos da tarefa | Atualiza tarefa |
| DELETE | `/:id` | `id` UUID | Remove tarefa |

---

## 5. Páginas do Frontend

| URL | Componente | Descrição |
|---|---|---|
| `/` | — | Redireciona para `/orcamentos` |
| `/orcamentos` | `OrcamentosPage` | Lista de orçamentos do cliente selecionado + tabela de estimativas CUB |
| `/orcamentos/novo` | `NovoOrcamentoPage` | Formulário de criação de orçamento |
| `/orcamentos/:id` | `OrcamentoPage` | Editor completo do orçamento (layout próprio, sem AppShell) |
| `/clientes` | `Clientes` | CRUD de clientes: lista, criar, editar, excluir |
| `/calculadora` | `CalculadoraCubPage` | Calculadora paramétrica CUB — wizard 5 etapas |
| `/calculadora/legacy` | `CalculadoraWizard` | Calculadora paramétrica legada (Galpão/Casa/Reforma) |
| `/dashboard` | `Dashboard` | Placeholder — futuro dashboard com gráficos |
| `/cronograma` | `Cronograma` | Placeholder — futuro Gantt |
| `/sinapi` | `Sinapi` | Placeholder — futura busca na base SINAPI |
| `/relatorios` | `Relatorios` | Placeholder — futuros relatórios PDF |
| `/admin/cub` | `AdminCub` | Upload e importação de PDFs CUB, gestão de dados por estado |

---

## 6. Componentes

| Arquivo | Descrição |
|---|---|
| `AppShell.tsx` | Layout global: sidebar esquerda com 3 grupos de navegação (Principal, Ferramentas, Admin) |
| `CalculadoraWizard.tsx` | Wizard legado para estimativa de Galpão, Casa e Reforma (4 etapas) |
| `ItensOrcamentoTable.tsx` | Tabela de itens do orçamento (criada, não integrada ao wizard ainda) |
| `MatchingReview.tsx` | Painel de revisão do matching automático SINAPI com aprovação por item |
| `OrcamentoPDF.tsx` | Template @react-pdf/renderer para exportar orçamento em PDF |
| `calculadora/EtapaTipoObra.tsx` | Etapa 1 do wizard CUB: selecionar tipo de obra |
| `calculadora/EtapaProjetoPadrao.tsx` | Etapa 2: selecionar projeto-padrão ABNT (lista os 19 da NBR) |
| `calculadora/EtapaDimensoes.tsx` | Etapa 3: informar área construída; área equivalente calculada automaticamente via `FATORES_EQUIVALENCIA` |
| `calculadora/EtapaCliente.tsx` | Etapa 4: vincular estimativa a um cliente cadastrado |
| `calculadora/EtapaResultado.tsx` | Etapa 5: resultado com decomposição (materiais, mão de obra, BDI) e download PDF |
| `calculadora/EstimativaCubPDF.tsx` | Template PDF da estimativa CUB (@react-pdf/renderer) |

---

## 7. Estado Atual das Funcionalidades

### Funcionando completamente
- Estrutura visual do editor de orçamento (`/orcamentos/:id`): topbar, infobar, tabela hierárquica, rodapé de totais
- Edição do BDI (%) com recálculo e toast de confirmação
- Busca na base SINAPI retorna resultados (fuzzy search ativo no backend)
- Criação, renomeação, reordenação e exclusão de capítulos
- Renumeração automática de capítulos (Renumerar)
- Collapse/expand de capítulo
- Lista de clientes com dados corretos, busca e paginação
- CRUD completo de clientes (criar, editar, excluir)
- Calculadora CUB: wizard 5 etapas funciona de ponta a ponta
- Área equivalente calculada automaticamente por projeto-padrão (dicionário `FATORES_EQUIVALENCIA`)
- Estimativas CUB salvas com vínculo ao cliente (`clienteId`)
- Tabela de estimativas CUB na página de orçamentos do cliente (download PDF individual e exclusão)
- Upload e importação de PDFs do Relatório 5 CBIC na tela Admin CUB
- Detecção correta de desoneração no PDF (regex `Encargos Sociais Desonerados`)
- Reconexão automática do Prisma (retry 3x para erros P2024/ECONNRESET)
- CORS aceita qualquer `localhost:*` em dev + `FRONTEND_URL` em produção

### Parcialmente implementado
- Vínculo SINAPI no editor de orçamento: painel abre e busca funciona, mas o item vinculado não atualiza o estado após confirmação
- Calculadora paramétrica legacy: gera itens estimados mas não persiste ao redirecionar
- Exportação PDF do orçamento: botão existe mas não gera arquivo
- Edição inline de capítulo: duplo-clique funciona mas input não recebe foco automaticamente

### Placeholders (não implementados)
- `/dashboard` — exibe tela vazia
- `/cronograma` — exibe tela vazia
- `/sinapi` — exibe tela vazia
- `/relatorios` — exibe tela vazia
- Curva S automática
- Autenticação (sem login, sem JWT)
- Sincronização automática SINAPI (cron job)
- Integração IA (OpenAI)

---

## 8. Histórico de Commits

| Hash | Data | Mensagem |
|---|---|---|
| `06416c0` | 2026-03-11 | fase 2 - estimativas CUB vinculadas ao cliente, correcoes visuais tabela e area equivalente automatica |
| `83e3c6f` | 2026-03-04 | fase 2 - calculadora parametrica CUB concluida |
| `d674a71` | 2026-03-03 | checkpoint antes da fase 2 - calculadora CUB |

---

## 9. Configurações Importantes

### Portas
| Serviço | Porta padrão |
|---|---|
| Backend (Express) | 3001 |
| Frontend (Vite dev) | 5173 (ou 5174+ se ocupada) |

### Variáveis de ambiente

**`backend/.env`** (baseado em `.env.example`):
```env
DATABASE_URL="postgresql://usuario:senha@host:5432/banco?schema=public"
PORT=3001
NODE_ENV=development
FRONTEND_URL=http://localhost:5173
```

> Para Supabase com PgBouncer, adicionar `?pgbouncer=true&connection_limit=1` na `DATABASE_URL`.

**`frontend/.env`**:
```env
VITE_API_URL=http://localhost:3001/api
```

### Comandos

```bash
# ─── Backend ────────────────────────────────────────────────
cd backend
npm install
cp .env.example .env          # configurar credenciais
npx prisma db push            # sincronizar schema (sem TTY, não cria migration)
npx prisma migrate dev        # criar migration (requer terminal interativo)
npx prisma studio             # visualizar banco no browser
npm run dev                   # → http://localhost:3001
npm test                      # rodar testes Jest

# ─── Seed / Importação ──────────────────────────────────────
node src/scripts/seedProjetosPadrao.js   # inserir 19 projetos-padrão ABNT
node scripts/seedInsumosTeste.js         # inserir 43 insumos de teste
npm run import:insumos -- --arquivo=../../planilha.xlsx --estado=SP

# ─── Frontend ───────────────────────────────────────────────
cd frontend
npm install
echo 'VITE_API_URL=http://localhost:3001/api' > .env
npm run dev                   # → http://localhost:5173
npm run build                 # build de produção
npm run lint                  # verificar erros TypeScript
```

---

*Última atualização: 2026-03-11 — Fase 2 em andamento*
