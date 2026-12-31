# Plano Mestre da Próxima Atualização — OrçaLivre (`v1.1.0` + `v1.2.0`)

> **Como usar este arquivo em uma nova conversa:**
> Para executar uma etapa, abra uma nova conversa e diga:
> *"Leia o `RELATORIO_APP.md` e o `PROXIMA_ATUALIZACAO.md` e execute a Etapa X."*
>
> **Regra de progresso:** Ao concluir cada etapa, a IA deve marcar os checkboxes `- [x]` correspondentes neste arquivo, validar build/testes conforme os critérios de aceite da etapa e deixar o aplicativo 100% funcional antes de encerrar.
>
> **Versão atual concluída:** `v1.5.0` · **Bases Oficiais:** SINAPI + GOINFRA (`orcalivre-goinfra-2026-08.json.gz`) + CUB (`dados-cub`, 22 UFs, 2008–2026) + Índices BCB (`INCC-M`, `INCC-DI`, `IPCA`, `IGP-M`) · **Repositório:** `https://github.com/joaopaulo-rds/orcalivre`

---

## Painel Geral das Etapas

### Release `v1.1.0` (7 Etapas Sequenciais — Concluída ✅)
- [x] **Etapa 1** — Identidade Visual: Nova Logo Oficial (Opção D), Ícone do Windows, Sidebar e Padronização Visual + Polimentos Iniciais
- [x] **Etapa 2** — Banco de Dados Dual (`v1.1.0` + Auto-Migração SQLite), Perfil Profissional ("Minha Conta") e Relatórios White-Label Clean
- [x] **Etapa 3** — Editor de Orçamento Pro: Calculadora BDI (TCU), Observações/Validade Editáveis, Reordenação (`↑/↓`) e Status do Orçamento
- [x] **Etapa 4** — Exportações Avançadas: Excel Dedicado por Relatório (com Planilha de Cotação) e Cronograma Físico-Financeiro (PDF e Excel)
- [x] **Etapa 5** — Compartilhamento de Orçamento Editável (Exportar e Importar arquivo `.orcalivre`)
- [x] **Etapa 6** — Automação SINAPI & CUB (Zero PowerShell: GitHub Releases, Upload `.zip` da Caixa e Exportação de Pacotes)
- [x] **Etapa 7** — Desktop Confiável (Backup Automático Rotativo + Aviso de Nova Versão), Atualização de CI/CD e Publicação da `v1.1.0`

### Release `v1.2.0` (4 Etapas Sequenciais — Concluída ✅)
- [x] **Etapa 8 (`v1.2.0`)** — Módulo Boletim de Medição de Obra (Previsto × Realizado)
- [x] **Etapa 9 (`v1.2.0`)** — Base Histórica CUB & 29 Insumos (2008–2026+): Schema Dual, Coletores Oficiais, Travas de Integridade (CUB + SINAPI), Robô Mensal no GitHub Actions e Importação 1-Clique
- [x] **Etapa 10 (`v1.2.0`)** — Dashboard Interativo `Histórico CUB & Materiais` (`/cub-historico`): 6 Abas, Gráfico Especial Material × Mão de Obra (Viradas e Spread), Preços dos 29 Insumos, Ranking Estadual, Reajuste e Exportação Excel/PDF
- [x] **Etapa 11 (`v1.2.0`)** — Modo Dark Completo (`Claro` / `Escuro` / `Seguir o Windows`) cobrindo todo o app (incluindo Medições e Histórico CUB) + Publicação da `v1.2.0`

### Pós-Release `v1.2.0` — Base Nacional CUB & Releases (Concluída ✅)
- [x] **Manutenção Pós-`v1.2.0`** — Correção dos parsers CUB (`PB`/`PI`/`RJ`/`SC` e item `10` isolado em `BA`/`PE`/`SC`), coleta histórica nacional completa (22 UFs, `2008–2026`), publicação da Release `dados-cub`, criação do `CHANGELOG.md`, atualização das 4 Releases no GitHub e automação de notas de release no CI

### Atualização `v1.2.1` (1 Etapa — Concluída ✅)
- [x] **Etapa 12 (`v1.2.1`)** — Padronização do Modo Dark no `Histórico CUB` e Varredura Completa de Contraste / Textos Ilegíveis em Todas as Páginas

### Release `v1.3.0` (1 Etapa — Concluída ✅)
- [x] **Etapa 13 (`v1.3.0`)** — Integração com IAs via Servidor MCP Local (Criar e Analisar Orçamentos por Conversa + Live Sync em Tempo Real + Configuração 1-Clique + Documentação no GitHub)

### Atualização — `v1.3.1` (1 Etapa — Concluída ✅)
- [x] **Etapa 14 (`v1.3.1`)** — PDFs Sem Borda Preta e Margens Mínimas, Nomes Automáticos (`Cliente-Relatorio`), Folhas `A4/A3/A2/A1` (Retrato), Impressão Própria do `Cronograma` e do `Dashboard`, Reorganização da Barra Lateral (`FERRAMENTAS` e `DADOS`), Performance do `Admin CUB` e Alinhamento Centralizado das Páginas

### Atualização — `v1.3.2` (1 Etapa — Concluída ✅)
- [x] **Etapa 15 (`v1.3.2`)** — Reengenharia Profissional dos PDFs (Fim Definitivo do Fundo Preto do Electron, Aproveitamento 100% em A4/A3/A2/A1, Dashboard Empilhado, Cronograma WBS+Gantt Lado a Lado, Histórico CUB Sem Células Pretas/Cortes, Tipografia Nítida, Numeração `Página X de Y` e **Aprovação Visual Obrigatória em Artefato**)

### Release `v1.4.0` — Base Oficial GOINFRA (3 Etapas Sequenciais — Concluída ✅)
- [x] **Etapa 16 (`v1.4.0`)** — Base GOINFRA: Banco Dual Isolado (4 Tabelas + `baseOrigem`), Conversor `.xls` com Travas Fail-Closed, Importador 1-Clique e Páginas `Base GOINFRA` (`/goinfra`) + `Importar GOINFRA` (`/admin/goinfra-import`)
- [x] **Etapa 17 (`v1.4.0`)** — Orçamento Multi-Base (`SINAPI + GOINFRA + Base Própria`), Motor Unificado de Explosão (Dashboard, Relatórios/PDFs/Excel, Cronograma Automático) e Integração na `Base Própria`
- [x] **Etapa 18 (`v1.4.0`)** — `.orcalivre` Multi-Base, Servidor MCP com GOINFRA, Pacote Oficial `orcalivre-goinfra-2026-08.json.gz`, Documentação e Publicação da `v1.4.0`

### Release `v1.5.0` — Índices Econômicos (INCC/IPCA/IGP-M), Robô SINAPI & Melhorias Técnicas (4 Etapas Sequenciais — Concluída ✅)
- [x] **Etapa 19 (`v1.5.0`)** — Base de Índices Econômicos (`INCC-M`, `INCC-DI`, `IPCA` e `IGP-M`): Banco Dual (`indices_economicos`), Coletor Oficial BCB SGS, Motor Matemático (Base 100, YTD, 12M, Reajuste) e Rotas REST `/api/indices`
- [x] **Etapa 20 (`v1.5.0`)** — Dashboard `Índices Econômicos` (`/indices`): 4 Abas (Panorama, Comparativo com CUB Estadual, Matriz Mês×Ano & Sazonalidade, Calculadora de Reajuste de Orçamentos/Contratos), Excel/PDF White-Label, Modo Dark e Tools MCP
- [x] **Etapa 21 (`v1.5.0`)** — Automação Mensal do SINAPI: Downloader da Caixa em Node.js (`importers/sinapi-downloader.js`) + Robô no GitHub Actions (`atualizar-sinapi-mensal.yml`) com Travas Fail-Closed e Alerta por Issue
- [x] **Etapa 22 (`v1.5.0`)** — Melhorias Técnicas SINAPI & CUB (`%AS` Atribuído de SP, Comparativo de Preços entre 27 UFs e Aviso Oficial dos 8 Itens Excluídos do CUB NBR 12.721) + Documentação e Publicação da `v1.5.0`

---

## Regras Técnicas Obrigatórias para Todas as Etapas

1. **Arquitetura Dual Preservada (`APP_MODE=desktop` e `APP_MODE=server`):** toda alteração deve continuar funcionando tanto em Desktop (Electron + SQLite, sem login) quanto em Servidor/Docker (PostgreSQL + JWT multi-tenant).
2. **Schema Dual & Upgrade Seguro de Usuários da `v1.0.0`:** qualquer mudança no banco exige atualizar `backend/prisma/schema.prisma`, regenerar `schema.sqlite.prisma`, `schema.sqlite.sql`, `orcalivre-template.db`, criar migration PostgreSQL, rodar `npm run prisma:generate` e garantir **auto-migração idempotente no startup SQLite** (para que bancos `orcalivre.db` já existentes de quem instalou a `v1.0.0` recebam as novas colunas sem perder dados).
3. **Dependências e Empacotamento:** se instalar qualquer nova dependência em `backend/`, atualizar também `backend/package-lock.json` (pois `desktop/scripts/prepare.js` executa `npm ci --omit=dev`).
4. **Identidade Visual Única:**
   - **Interface do aplicativo:** paleta oficial azul-petróleo (`#024d5e` / `#025a6e` → `#0588A6`), cabeçalhos de modais em gradiente azul-petróleo (`#025a6e → #0588A6`) e botões primários em `#0588A6` (`brand-600`). Nunca usar `bg-slate-900`, `bg-blue-500/600`, `bg-yellow-400`, roxo ou índigo em controles primários.
   - **Relatórios e PDFs entregues ao cliente:** visual **100% clean / white-label** (fundo branco, cinzas neutros, sem logo/nome do aplicativo e sem blocos azuis pesados).
5. **Verificação Obrigatória ao Fim de Cada Etapa:**
   - Frontend: `npx tsc --noEmit` (0 erros TypeScript) e `npm run build`.
   - Backend: `npm test` (todos os testes passando, acrescentando testes para novas rotas/regras críticas).
   - Git: trabalhar em branch dedicada (ex.: `feat/v1.1.0-etapa-1-identidade-visual`) com commits semânticos (`feat:`, `fix:`, `chore:`).
6. **`CHANGELOG.md` obrigatório antes de novas tags:** antes de criar qualquer tag `vX.Y.Z`, registrar as novidades, melhorias e correções em `CHANGELOG.md` (seção `## [X.Y.Z] - AAAA-MM-DD`) para que `.github/workflows/release.yml` publique automaticamente notas completas no GitHub Releases e no aviso in-app de *Minha Conta*.

---

## ETAPA 1 — Identidade Visual: Nova Logo Oficial, Ícone do Windows, Sidebar e Padronização Visual

> **Objetivo:** Corrigir o ícone na barra de tarefas do Windows, aplicar a nova logo oficial em todo o aplicativo, limpar/ampliar a fonte da barra lateral, padronizar visualmente todas as telas/modais e eliminar pequenos polimentos técnicos da `v1.0.0`. (Nenhuma alteração de banco de dados nesta etapa.)

### 1.1 Nova Logo Oficial — "Casa + Selo `$`" (Opção D Aprovada)
- [x] **SVG Oficial (Fonte Única da Verdade):** usar exatamente a geometria e cores aprovadas abaixo como referência para `desktop/assets/icon.svg` e `frontend/public/favicon.svg` (e um componente reutilizável `frontend/src/components/OrcaLivreLogo.tsx` para sidebar, login e cadastro):
  ```xml
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
    <defs>
      <linearGradient id="ol-bg" x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#024d5e"/>
        <stop offset="100%" stop-color="#0588A6"/>
      </linearGradient>
    </defs>
    <rect width="256" height="256" rx="56" fill="url(#ol-bg)"/>
    <!-- Casa branca sólida deslocada levemente para cima-esquerda -->
    <path d="M112 52L42 110C38.5 113 40.5 118.5 45 118.5H60V182C60 188.6 65.4 194 72 194H152C158.6 194 164 188.6 164 182V118.5H179C183.5 118.5 185.5 113 182 110L112 52Z" fill="#ffffff"/>
    <rect x="97" y="138" width="30" height="56" rx="6" fill="#036980"/>
    <!-- Selo circular verde-esmeralda com $ no canto inferior direito -->
    <circle cx="176" cy="176" r="52" fill="#10b981" stroke="#036980" stroke-width="10"/>
    <text x="176" y="199" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-weight="900" font-size="68">$</text>
  </svg>
  ```
  - *Nota técnica:* ao rasterizar para PNG/ICO em `generateIcons.js`, desenhar o símbolo `$` como traço vetorial/bitmap nítido (para não depender de fonte instalada no sistema) e gerar um `icon.ico` **multi-resolução** contendo os tamanhos `16×16`, `24×24`, `32×32`, `48×48`, `64×64`, `128×128` e `256×256` (garantindo nitidez máxima na barra de tarefas, barra de título e Explorer do Windows).
- [x] **Atualizar `desktop/scripts/generateIcons.js` e regenerar assets:** rodar `npm run icons` em `desktop/` para sobrescrever `desktop/assets/icon.svg`, `desktop/assets/icon.png` (256×256) e `desktop/assets/icon.ico` (multi-resolução). Conferir também `desktop/scripts/prepare.js` (que hoje só roda `generateIcons.js` se `icon.ico` não existir).
- [x] **Corrigir o ícone na Barra de Tarefas do Windows e Executável (`.exe`):**
  - **`desktop/electron-builder.yml`:** corrigir `signAndEditExecutable: false` (habilitar a gravação do ícone no executável via `rcedit` / remover `signAndEditExecutable: false` garantindo que `win.icon: assets/icon.ico` seja embutido em `OrçaLivre.exe`, atalhos da Área de Trabalho/Menu Iniciar, instalador e desinstalador NSIS). *Se houver alguma restrição de cache/assinatura no Windows local ou no GitHub Actions, configurar `forceCodeSigning: false` sem desabilitar a edição de ícone do executável.*
  - **`desktop/main.js`:**
    - Chamar `app.setAppUserModelId('com.orcalivre.desktop')` logo após `app.setName('OrcaLivre')`.
    - Configurar `BrowserWindow({ icon })` apontando para `assets/icon.ico` no Windows (`process.platform === 'win32'`) com fallback para `assets/icon.png` em outras plataformas.
    - Na tela de Splash (`criarTelaSplash()`), substituir o emoji `🏗` pelo SVG inline da nova logo oficial.
- [x] **Varredura e substituição completa no Frontend:**
  - Substituir o emoji `🏗` e o ícone antigo da casinha sem `$` pelo componente `OrcaLivreLogo` (ou `favicon.svg`) em:
    - `frontend/public/favicon.svg` (e conferência em `frontend/index.html`)
    - `frontend/src/components/AppShell.tsx` (topo da sidebar)
    - `frontend/src/pages/LoginPage.tsx` e `frontend/src/pages/CadastroPage.tsx`
    - Revisar demais páginas (`OrcamentoPage.tsx`, `OrcamentosPage.tsx`, etc.) para garantir zero sobras de `🏗` usado como logo do aplicativo.

### 1.2 Barra Lateral (Sidebar) — Apenas Texto e Fonte Maior
- [x] **Arquivo:** `frontend/src/components/AppShell.tsx`
  - Remover todos os símbolos geométricos e emojis (`◎`, `◆`, `◈`, `◉`, `⬢`, `⬡`, `🧱`, `◻`, `⚙`, `✉`, `⬆`, `💾`) dos arrays `NAV_PRINCIPAL`, `NAV_FERRAMENTAS`, `NAV_ADMIN` e do item `Backup Local`.
  - Manter apenas o indicador sutil de item ativo (se desejado) e os **textos dos itens**.
  - Aproveitar o espaço horizontal liberado para **aumentar o tamanho da fonte** dos itens do menu (ex.: de ~12–13px para `14px` / `14.5px`, com `white-space: nowrap` e padding horizontal bem calibrado).
  - **Restrição obrigatória:** **não aumentar a largura horizontal** da sidebar nem das caixas dos botões (manter `--sidebar-w: 180px`), testando visualmente os itens mais longos (`Orç. Paramétrico`, `Importar SINAPI`, `Backup Local`) para garantir que nenhum quebre linha nem corte texto.
  - Exibir a versão dinamicamente (ex.: lida do `package.json` via Vite `define` ou constante sincronizada) em vez de `"v1.0"` hardcoded.

### 1.3 Padronização Visual de Páginas, Modais e Paleta (Azul-Petróleo)
- [x] **Página de Clientes (`frontend/src/pages/Clientes.tsx`):**
  - **Corrigir bug de largura:** adicionar `w-full` ao container `<div className="w-full max-w-7xl mx-auto px-6 py-6">` (hoje dentro de `flex flex-col` sem `w-full`, o que espreme a barra de busca e o card vazio fazendo o texto *"Comece adicionando o primeiro cliente ao sistema"* quase vazar das bordas).
  - **Substituir todos os controles `bg-slate-900` pela cor oficial azul-petróleo (`#0588A6` / hover `#025a6e`):** botões `+ Novo Cliente`, `Buscar`, `Tentar novamente`, `+ Adicionar Primeiro Cliente`, página ativa da paginação e botão `Criar Cliente` / `Salvar Alterações` no modal; trocar `hover:text-blue-600` do link de orçamentos para azul-petróleo.
  - **Padronizar `ClienteModal`:** trocar cabeçalho `bg-slate-900` + quadrado amarelo `bg-yellow-400` pelo cabeçalho padrão em **gradiente azul-petróleo (`#025a6e → #0588A6`)** com ícone discreto branco/translúcido.
  - **Alinhar cabeçalho da página** ao padrão `.topbar` (removendo o estilo isolado `"Sistema / Cadastros"`).
- [x] **Padronizar cabeçalhos de TODOS os modais do aplicativo em gradiente azul-petróleo (`#025a6e → #0588A6`):**
  - `frontend/src/pages/Clientes.tsx` (Novo / Editar Cliente)
  - `frontend/src/pages/OrcamentosPage.tsx` (Novo / Editar Orçamento)
  - `frontend/src/pages/OrcamentoPage.tsx` (Novo Capítulo, Buscar SINAPI, Editar Item e Atualizar Preços SINAPI — removendo também o badge azul `#2563eb`)
- [x] **Remover sobras de azul padrão (`#2563eb` / `#1d4ed8` / `bg-blue-500`) em elementos interativos:**
  - `frontend/src/components/calculadora/EtapaProjetoPadrao.tsx`: selo de seleção `bg-blue-500` → azul-petróleo (`#0588A6`).
  - `frontend/src/pages/OrcamentosPage.tsx`: sigla e botão PDF das estimativas CUB (`--blue-700`/`--blue-50`) → paleta azul-petróleo.
  - `frontend/src/components/calculadora/EstimativaCubPDF.tsx`: remover `blue700`/`blue600` (preparando também para o visual clean da Etapa 2).
- [x] **Padronizar cabeçalhos de página (`.topbar`) em todo o aplicativo:**
  - Unificar o topo das páginas que hoje usam cabeçalhos soltos (`Clientes`, `Base SINAPI`, `Orç. Paramétrico`, `Admin CUB`, `Importar SINAPI`, `Backup Local`, `Minha Conta`, `Admin Convites`) seguindo o mesmo padrão de altura, fundo branco, borda inferior e tipografia de `Dashboard`, `Orçamentos`, `Cronograma`, `Base Própria` e `Relatórios`.

### 1.4 Polimentos Rápidos da `v1.0.0` (Incluídos na Etapa 1)
- [x] **Evitar erro `404` falso no console quando o SINAPI está vazio:** ajustar `GET /api/sinapi/versao/ativa` em `backend/routes/sinapi.js` (e `backend/routes/insumos.js`, se duplicado) para retornar HTTP `200` com `{ ativa: null }` (ou `{ versao: null }`, preservando compatibilidade com os callers do frontend) quando nenhuma tabela SINAPI foi importada ainda.
- [x] **Corrigir avisos de React `key` no console de desenvolvimento:** revisar listas sem prop `key` em `frontend/src/pages/BasePropria.tsx` e nos subcomponentes em `frontend/src/components/relatorios/`.

### Critérios de Aceite da Etapa 1
- `npx tsc --noEmit` e `npm run build` no frontend sem erros; `npm test` no backend passando.
- Novo `desktop/assets/icon.ico` contém múltiplas resoluções (16 a 256px) com a Logo Opção D; nenhum emoji `🏗` restante como logo; sidebar só com texto e fonte maior dentro dos 180px sem quebrar linha; `Clientes.tsx` e todos os modais 100% na paleta azul-petróleo.

---

## ETAPA 2 — Banco de Dados Dual (`v1.1.0`), Perfil Profissional ("Minha Conta") e Relatórios White-Label Clean

> **Objetivo:** Atualizar o schema dual (SQLite + PostgreSQL) de uma única vez para toda a `v1.1.0` com auto-migração segura para bancos da `v1.0.0`, criar o cadastro completo de perfil profissional + logo em **Minha Conta**, e transformar todos os relatórios e PDFs em documentos **100% clean e white-label** com bloco profissional de 2 assinaturas.

### 2.1 Evolução do Schema Dual (Todas as Colunas da `v1.1.0`) + Auto-Migração SQLite
- [x] **Atualizar `backend/prisma/schema.prisma` (e sincronizar via `backend/scripts/prismaDual.js`):**
  - **Model `Empresa` (Perfil Profissional):**
    - `documento          String?` (CNPJ ou CPF)
    - `tipoDocumento      String?` (`"CNPJ"` | `"CPF"`)
    - `conselhoTipo       String?` (`"CREA"` | `"CAU"` | `"CRT"` | `null`)
    - `conselhoNumero     String?` (ex.: `"GO 12345/D"` ou `"A123456-7"`)
    - `responsavelTecnico String?` (nome do engenheiro/arquiteto responsável)
    - `telefone           String?` (telefone / WhatsApp comercial)
    - `emailComercial     String?` (e-mail exibido nos relatórios — nunca expor `local@orcalivre.app`)
    - `cidadeUf           String?` (ex.: `"Goiânia - GO"`)
    - `endereco           String?` (endereço comercial opcional)
    - `logoBase64         String?` (Data URL `data:image/...;base64,...`, salvo no banco para acompanhar automaticamente o **Backup Local** de 1 arquivo `.db`)
  - **Model `Orcamento` (já preparando para Etapas 3 e 5 sem precisar de outra migration):**
    - `bdiDetalhesJson    String?` (JSON serializado das parcelas TCU: `{ perfil, ac, s, r, g, df, l, tributos, cprb, formula }`)
    - `validadeDias       Int?     @default(30)`
    - `condicoesPagamento String?`
    - `prazoExecucao      String?`
    - *(Obs.: `observacoes` e `status` já existem no model `Orcamento`.)*
- [x] **Criar Migration PostgreSQL + Regenerar Artefatos SQLite:**
  - Criar migration SQL em `backend/prisma/migrations/` para o modo servidor/PostgreSQL.
  - Rodar `npm run prisma:generate` e `npm run db:sqlite:template` em `backend/` para atualizar `schema.sqlite.prisma`, `schema.sqlite.sql`, `orcalivre-template.db` e os dois Prisma Clients.
- [x] **Criar Auto-Migração Idempotente para SQLite (`backend/lib/sqliteMigrator.js`):**
  - Executada automaticamente na inicialização de `backend/server.js` quando `config.isSqlite()` for `true`, **antes** de `garantirEmpresaLocal()` ou qualquer rota rodar.
  - Consulta `PRAGMA table_info("empresas")` e `PRAGMA table_info("orcamentos")`; para cada coluna nova ausente, executa `ALTER TABLE ... ADD COLUMN ...` de forma segura e idempotente.
  - **Garante que usuários atualizando de `v1.0.0` → `v1.1.0` nunca percam seus dados nem tenham erro de coluna ausente no `orcalivre.db` antigo.**

### 2.2 Backend do Perfil Profissional (`backend/routes/auth.js` + `backend/server.js`)
- [x] Garantir que `GET /api/auth/me` e `PUT /api/auth/me` funcionem perfeitamente tanto no modo `desktop` (auto-empresa local) quanto no modo `server` (JWT).
- [x] Permitir ler e atualizar todos os novos campos do perfil profissional + `logoBase64`:
  - Validar `logoBase64`: aceitar `null`/vazio (para remover logo) ou Data URL válida (`data:image/png;base64,`, `data:image/jpeg;base64,`, `data:image/webp;base64,`) com tamanho máximo de ~600 KB.
  - Validar comprimento razoável dos textos e sanitizar valores vazios (`""` → `null`).
- [x] Atualizar `GET /api/config` em `backend/server.js` (ou expor um hook `useEmpresaPerfil` via React Query consultando `GET /api/auth/me`) para que Relatórios, Minha Conta e CUB PDF tenham sempre os dados atualizados do emissor em cache.

### 2.3 Página "Minha Conta" (`frontend/src/pages/MinhaContaPage.tsx`)
- [x] Expandir a tela **Minha Conta** com o formulário completo de **Perfil Profissional / Dados para Relatórios**:
  - **Upload da Logo:** área de upload (`PNG`, `JPG`, `WebP`) que redimensiona/comprime automaticamente no navegador via `<canvas>` (ex.: largura máxima 420px, mantendo transparência PNG quando aplicável) + prévia da imagem + botão **`Remover logo`**.
  - **Nome da Empresa / Profissional** (obrigatório).
  - **CNPJ ou CPF** (máscara automática que alterna conforme quantidade de dígitos: `000.000.000-00` ou `00.000.000/0000-00`).
  - **Registro Profissional:** seletor (`Não informar`, `CREA`, `CAU`, `CRT`) + campo de número/UF (ex.: `GO 12345/D`).
  - **Campos opcionais:** Responsável Técnico, Telefone/WhatsApp, E-mail comercial e Cidade/UF.
- [x] **Pré-visualização ao vivo do cabeçalho do relatório:** exibir, ao lado ou logo abaixo do formulário em **Minha Conta**, uma prévia fiel do cabeçalho clean de relatório atualizando em tempo real enquanto o usuário digita ou envia a logo.
- [x] No modo `server`, manter intacto o card de alteração de senha; no modo `desktop`, manter o card de atalho para **Gerenciar Backup Local**.

### 2.4 Relatórios 100% Clean & White-Label + Bloco de 2 Assinaturas
- [x] **Criar componentes reutilizáveis em `frontend/src/components/relatorios/`:**
  - **`RelatorioCabecalhoClean.tsx`:**
    - Fundo **100% branco**, sem gradiente, sem logo/nome `OrçaLivre` e sem cores do aplicativo.
    - **Bloco Superior (Emissor):** logo da empresa à esquerda (altura ~48–56px, proporcional; se não cadastrada, texto alinha à esquerda sem buraco) + **Nome da Empresa/Profissional** em destaque escuro (`#0f172a`) + linha secundária com os dados preenchidos separados por `·` (ex.: `CNPJ 12.345.678/0001-90 · CREA-GO 12345/D · (62) 99999-9999 · contato@empresa.com.br`). **Nunca exibir campos vazios nem `local@orcalivre.app`.**
    - **Divisória sutil** (`1px solid #e2e8f0`).
    - **Bloco Inferior (Orçamento):** mantém **100% das informações atuais** — Nome da Obra, tipo do relatório + data de emissão e os **5 metadados** (`Cliente`, `Área da Obra`, `Data de Emissão`, `Versão SINAPI`, `Nº do Orçamento`) em grade limpa com fundo branco/cinza bem leve (`#f8fafc`) e borda `#e2e8f0`.
  - **`RelatorioAssinaturas.tsx` (Opção A — 2 Colunas):**
    - **Local e Data acima das assinaturas** (ex.: `Goiânia - GO, 21 de dezembro de 2026`, usando `cidadeUf` se cadastrada + data de emissão).
    - **Coluna Esquerda — `RESPONSÁVEL TÉCNICO / CONTRATADA`** (linha de assinatura centralizada na coluna, seguida apenas das linhas preenchidas):
      1. Nome do **Responsável Técnico** em negrito (ou Nome da Empresa/Profissional se não houver responsável separado).
      2. **Registro Profissional** (ex.: `CREA-GO 12345/D` / `CAU A123456-7` / `CRT-01 98765`).
      3. **Razão Social / Nome + CNPJ ou CPF** (se PJ com responsável técnico separado, mostra razão social + CNPJ; se autônomo, mostra CPF).
      4. Telefone/WhatsApp · E-mail comercial (em fonte discreta cinza).
    - **Coluna Direita — `DE ACORDO — CLIENTE / CONTRATANTE`:**
      1. Nome / Razão Social do Cliente em negrito (puxado do cliente do orçamento).
      2. CPF / CNPJ do Cliente (se cadastrado).
- [x] **Limpeza total das cores azuis do app e textos internos nos 6 relatórios** (`relatorioStyles.ts`, `RelatorioAnaliticoView.tsx`, `ResumoPorCapituloView.tsx`, `CurvaAbcView.tsx`, `CurvaAbcMateriaisView.tsx`, `MaterialVsMaoDeObraView.tsx`, `ComposicoesAbertasView.tsx`):
  - **Tabelas e Faixas de Capítulo:** cabeçalho de tabela em cinza-ardósia/grafite suave (ou cinza claro `#f1f5f9` com borda `#cbd5e1` e texto `#0f172a` — econômico para impressão) e faixas de capítulo em `#f1f5f9` com texto `#0f172a` (sem azul-claro nem texto azul).
  - **Card `TOTAL GERAL DO ORÇAMENTO`:** trocar o bloco cheio azul-petróleo por fundo branco/cinza clarinho (`#f8fafc`), borda fina cinza-escuro (`#94a3b8` / `#334155`), detalhe lateral discreto em grafite e valor total em destaque `#0f172a` negrito.
  - **Card `RESUMO DO BDI APLICADO`:** remover tracinho azul, percentual azul e fundo azul-claro de `Total com BDI` → tons neutros (`#1e293b` e `#f1f5f9`); **remover a frase técnica interna** *"O detalhamento por parcela (AC, SG, R, DF, L e tributos) pode ser parametrizado futuramente."*
  - **Card `OBSERVAÇÕES`:** bolinhas e caixa de validade em cinza neutro sutil (`#f8fafc` + borda `#e2e8f0`).
  - **Rodapé da página:** remover `"Documento gerado pelo sistema OrçaLivre v1.0..."` e usar rodapé neutro do emissor (ex.: `Nome da Empresa · Orçamento 2026-0001 · Emitido em DD de mês de AAAA`).
  - **Corrigir typo da `v1.0.0`:** `"1 iten"` → `"1 item"` (função helper de pluralização em `relatorioUtils.ts`).
  - **Aviso discreto em tela (oculto no `@media print`):** quando o perfil ainda não tiver logo/documento/conselho, mostrar faixa leve no topo da página de Relatórios: *"Personalize os relatórios com sua logo, CNPJ/CPF e CREA/CAU em Minha Conta."* com link direto para `/minha-conta`.
- [x] **Aplicar também no PDF da Calculadora CUB e no Excel:**
  - `frontend/src/components/calculadora/EstimativaCubPDF.tsx`: aplicar cabeçalho clean white-label (logo, nome, CNPJ/CPF, CREA/CAU, sem azul do app e sem marca `OrçaLivre`), paleta neutra e bloco de assinatura.
  - `frontend/src/components/relatorios/relatorioExcel.ts`: incluir Nome da Empresa/Profissional, CNPJ/CPF e CREA/CAU no cabeçalho da aba `Resumo`.

### Critérios de Aceite da Etapa 2
- Upgrade testado em um `orcalivre.db` antigo (`v1.0.0`): `sqliteMigrator.js` adiciona as colunas faltantes sem erro e preserva dados existentes.
- Cadastro de logo + CNPJ/CPF + CREA/CAU/CRT em **Minha Conta** persiste no banco e atualiza todos os 6 relatórios, o PDF do CUB e o Excel.
- Impressão A4 (`window.print()`) sai 100% clean (sem azul do app, sem `"OrçaLivre"`, sem `"local@orcalivre.app"`, sem `"1 iten"`), com bloco de 2 assinaturas bem alinhado.

---

## ETAPA 3 — Editor de Orçamento Pro: Calculadora BDI (TCU), Observações/Validade, Reordenação (`↑/↓`) e Status

> **Objetivo:** Entregar 4 melhorias de alta produtividade diretamente no fluxo de criação e edição de orçamentos, reaproveitando os campos já preparados no banco na Etapa 2.

### 3.1 Calculadora Interativa de BDI (Fórmula Oficial TCU — Acórdão 2622/2013)
- [x] **Backend (`backend/routes/bdi.js` + `backend/routes/orcamentos.js`):**
  - Corrigir a fórmula oficial em `backend/routes/bdi.js` para incluir **Tributos (`I`)** conforme Acórdão TCU 2622/2013:
    $$\text{BDI} = \left[\frac{(1 + AC + S + R + G) \times (1 + DF) \times (1 + L)}{1 - I} - 1\right] \times 100$$
  - Atualizar `GET /api/bdi/referencias` com perfis oficiais: **Construção de Edifícios** (padrão), **Reforma / Obra Pequena**, **Fornecimento de Materiais/Equipamentos** e faixas min/médio/máx recomendadas pelo TCU para cada componente (`AC`, `S+G`, `R`, `DF`, `L`, `I`).
  - Em `PUT /api/orcamentos/:id`, aceitar e persistir `bdiDetalhesJson` junto com `bdiPercentual` (e limpar `bdiDetalhesJson = null` se o usuário digitar um BDI manual solto diretamente na Infobar, evitando divergência entre percentual e detalhamento).
- [x] **Frontend (`OrcamentoPage.tsx` + novo componente `ModalCalculadoraBDI.tsx`):**
  - Na barra financeira (Infobar) de `OrcamentoPage.tsx`, no bloco **`BDI (%)`**, manter o clique direto para edição rápida e adicionar um botão discreto **`Calcular TCU`** ao lado.
  - **Modal `ModalCalculadoraBDI` (cabeçalho gradiente azul-petróleo):**
    - Seletor rápido de perfis pré-prontos (`Construção de Edifícios`, `Reforma`, `Fornecimento`, `Personalizado`).
    - Campos numéricos com dica da faixa recomendada TCU ao lado: `AC` (Administração Central), `S` (Seguro), `G` (Garantia), `R` (Risco), `DF` (Despesas Financeiras), `L` (Lucro) e Tributos (`PIS`, `COFINS`, `ISS` + checkbox automático de **`CPRB 4,5%`** pré-marcado quando `orcamento.desonerado === true`).
    - Cálculo em tempo real mostrando a fórmula preenchida, o **BDI final (%)** em destaque e botão **`Aplicar ao Orçamento`** (salva `bdiPercentual` e `bdiDetalhesJson` e recalcula totais).
- [x] **Integração com Relatórios (`RelatorioAnaliticoView.tsx` e demais views que exibem BDI):**
  - Quando `orcamento.bdiDetalhesJson` existir, exibir no quadro **`RESUMO DO BDI APLICADO`** a tabela real com cada parcela (`AC`, `S+G`, `R`, `DF`, `L`, `Tributos` e o BDI final); quando for BDI digitado manualmente (`null`), exibir apenas Custo Direto, Percentual de BDI, Valor do BDI e Total com BDI.

### 3.2 Observações, Validade e Condições de Pagamento Editáveis por Orçamento
- [x] **Backend (`backend/routes/orcamentos.js`):**
  - Garantir que `POST /api/orcamentos` e `PUT /api/orcamentos/:id` aceitem e retornem `observacoes`, `validadeDias`, `condicoesPagamento` e `prazoExecucao`.
- [x] **Frontend (`OrcamentoPage.tsx` + `OrcamentosPage.tsx` + novo componente `ModalObservacoesOrcamento.tsx`):**
  - Adicionar botão **`Observações`** na `.topbar-actions` de `OrcamentoPage.tsx` (e também opção no modal "Editar informações" de `OrcamentosPage.tsx`).
  - **Modal `ModalObservacoesOrcamento` (cabeçalho gradiente azul-petróleo):**
    - **Validade da proposta (dias):** campo numérico (padrão `30`) com botões de atalho rápido `15`, `30`, `60`.
    - **Condições de pagamento (opcional):** campo de texto livre (ex.: *"30% entrada + medições quinzenais"*).
    - **Prazo estimado de execução (opcional):** campo de texto (ex.: *"6 meses"*), com botão opcional *"Puxar do cronograma"* quando o orçamento já tiver cronograma gerado.
    - **Observações / Notas da Proposta:** textarea multilinha (1 tópico por linha), iniciada com as notas técnicas padrão (SINAPI, BDI, INCC, quantitativos de projeto, exclusão de licenças) caso esteja vazia, com botão **`Restaurar padrão`**.
- [x] **Integração com Relatórios:**
  - O card `OBSERVAÇÕES` dos relatórios passa a renderizar as linhas reais de `orcamento.observacoes` (fallback para o texto padrão se `null`), exibe **Condições de Pagamento** e **Prazo de Execução** somente se preenchidos, e mostra `Validade desta proposta: {validadeDias} dias a partir da data de emissão.`

### 3.3 Reordenação de Capítulos e Itens na Planilha (`↑ / ↓`)
- [x] **Backend (`backend/routes/orcamentos.js`):**
  - Revisar e garantir que `POST /api/orcamentos/:id/itens/reordenar` suporte com segurança (validando pertencimento a `:id` e `empresaId`) tanto reordenação de **capítulos (nível 1)** quanto de **itens (nível 3)** dentro do mesmo capítulo/grupo, atualizando a coluna `ordem` em transação e, para capítulos, renumerando o prefixo numérico (`01`, `02`, `03`...) quando aplicável.
- [x] **Frontend (`OrcamentoPage.tsx`):**
  - Em cada **linha de Capítulo:** adicionar 2 botões discretos **`↑`** e **`↓`** (desabilitados no primeiro/último capítulo) para mover o capítulo inteiro junto com seus itens.
  - Em cada **linha de Item:** adicionar 2 botões discretos **`↑`** e **`↓`** na coluna de ações (desabilitados no primeiro/último item do capítulo) para reordenar instantaneamente sem atrapalhar a edição inline de quantidade ou descrição.

### 3.4 Gestão Visual de Status do Orçamento
- [x] **Status suportados (usando a coluna `Orcamento.status` já existente):**
  - `RASCUNHO` (*Rascunho* — cinza)
  - `ENVIADO` (*Enviado* — azul-petróleo claro)
  - `APROVADO` (*Aprovado* — verde)
  - `EM_OBRA` (*Em Obra* — âmbar)
  - `RECUSADO` (*Recusado* — vermelho suave)
- [x] **Backend (`backend/routes/orcamentos.js`):** validar `status` na whitelist acima em `PUT /api/orcamentos/:id` e permitir filtro opcional `?status=...` em `GET /api/orcamentos`.
- [x] **Frontend (`OrcamentosPage.tsx` + `OrcamentoPage.tsx`):**
  - Em `OrcamentosPage.tsx`: adicionar **barra de pílulas de filtro por status** com contadores (`Todos`, `Rascunho`, `Enviado`, `Aprovado`, `Em Obra`, `Recusado`) logo abaixo da busca + **badge clicável** em cada orçamento que abre dropdown para trocar o status em 1 clique (sem abrir modal).
  - Em `OrcamentoPage.tsx`: exibir a mesma **badge clicável de status** ao lado do número do orçamento (`2026-0001`) na `.topbar`.
  - **Regra:** status interno **nunca** é impresso nos relatórios entregues ao cliente.

### Critérios de Aceite da Etapa 3
- Fórmula TCU testada em Jest no backend (validando resultado exato com e sem CPRB).
- Cálculo de BDI TCU salvo no orçamento aparece detalhado nos relatórios; edição manual do BDI limpa o detalhamento sem deixar dados obsoletos.
- Observações, validade e condições aparecem corretamente nos relatórios; setas `↑/↓` persistem a nova ordem após recarregar a página; filtro e troca rápida de status funcionam sem recarregar.

---

## ETAPA 4 — Exportações Avançadas: Excel Próprio por Relatório (com Cotação) e Cronograma Físico-Financeiro (PDF/Excel)

> **Objetivo:** Fazer o botão `Excel` de cada um dos 6 relatórios exportar seus dados reais (incluindo uma Planilha de Cotação de Materiais pronta para fornecedores) e adicionar exportação completa de **Cronograma Físico-Financeiro (PDF A4 paisagem e Excel)**.

### 4.1 Excel Dedicado para Cada Um dos 6 Relatórios (`frontend/src/components/relatorios/relatorioExcel.ts`)
- [x] Refatorar `relatorioExcel.ts` e conectar o botão `Excel` de cada view em `Relatorios.tsx` para gerar o arquivo específico daquele relatório (com larguras de coluna, cabeçalho com dados da empresa de *Minha Conta* e formatação numérica BRL/percentual):
  1. **Orçamento Analítico:** abas `Resumo` + `Planilha Orçamentária` (já existente, enriquecida com empresa/CNPJ/CREA).
  2. **Resumo por Capítulo:** aba `Resumo por Capítulo` (Capítulo, Qtd. Itens, Total sem BDI, Total com BDI, `% Participação` + linha de Total Geral).
  3. **Curva ABC do Orçamento:** aba `Curva ABC Orçamento` (Posição, Código, Descrição, Unid., Qtd., Preço Unit., Total, `%`, `% Acumulado`, Classe `A/B/C`).
  4. **Curva ABC dos Materiais + Planilha de Cotação (2 abas):**
     - Aba 1 — `Curva ABC Materiais`: Código, Descrição do Material, Unid., Quantidade Total Consolidada da Obra, Preço Unit. Referência, Total, `%`, `% Acumulado`, Classe `A/B/C`.
     - Aba 2 — `Planilha de Cotação`: pronta para enviar a lojas/depósitos, contendo colunas `Item | Código | Material | Unid. | Qtd. Total | Preço Forn. 1 | Preço Forn. 2 | Preço Forn. 3 | Menor Preço (fórmula Excel =IF(COUNT(F..:H..)>0,MIN(F..:H..),"")) | Total Cotado (fórmula =E..*I..)` + linha de total geral no rodapé.
  5. **Material × Mão de Obra:** aba `Material vs Mão de Obra` (Capítulo, Material R$, Material %, Mão de Obra R$, Mão de Obra %, Equip./Outros R$, Total Capítulo).
  6. **Composições Abertas:** aba `Composições Abertas` (hierarquia legível Capítulo → Serviço → Insumo/Subcomposição com tipo, unidade, coeficiente, consumo total, preço unitário e valor total).

### 4.2 Cronograma Físico-Financeiro (PDF A4 Paisagem e Excel)
- [x] **Utilitário de cálculo mensal (`frontend/src/components/relatorios/cronogramaFisicoFinanceiro.ts`):**
  - Recebe o orçamento + lista de tarefas do cronograma (`GET /api/cronograma/:orcamentoId`).
  - Identifica o intervalo de meses calendário (`Mês 1 — Jan/2027`, `Mês 2 — Fev/2027`, ...) entre a menor `dataInicio` e a maior `dataFim`.
  - Distribui o valor financeiro (com BDI) de cada tarefa nível 2 proporcionalmente aos dias de execução que caem em cada mês, consolidando por **Capítulo (nível 1)** → calcula `% físico` e `R$ financeiro` por mês, mais linha **Total Mensal (`%` e `R$`)** e linha **Total Acumulado (`%` e `R$`)**.
  - Trata casos de borda: cronograma vazio ou tarefas sem datas válidas exibem aviso amigável sem quebrar a tela.
- [x] **View imprimível em A4 paisagem (`frontend/src/components/relatorios/CronogramaFisicoFinanceiroView.tsx`):**
  - Usa `@page { size: A4 landscape; margin: 10mm; }` para caber vários meses lado a lado com legibilidade.
  - Utiliza os mesmos `RelatorioCabecalhoClean` e `RelatorioAssinaturas` (Etapa 2) em paleta 100% clean/neutra.
  - Exibe: (1) Tabela Físico-Financeira mês a mês por capítulo com totais mensais e acumulados; (2) Gráfico compacto da Curva S (planejado × realizado) e resumo de prazos (início, término previsto, duração total em dias/meses).
- [x] **Exportação Excel do Cronograma (`exportarCronogramaExcel`):**
  - Gera `.xlsx` com **2 abas**: `Físico-Financeiro` (matriz capítulos × meses com `%` e `R$`, totais mensais e acumulados) e `Tarefas Detalhadas` (WBS, Descrição, Início, Fim, Duração, Horas MO, Equipe, Predecessoras, `% Concluído`, Valor).
- [x] **Onde fica na interface (2 pontos de acesso):**
  1. **Página `Cronograma` (`frontend/src/pages/Cronograma.tsx`):** adicionar botões **`PDF / Imprimir`** e **`Excel (.xlsx)`** na `.topbar` ao lado de `Gerar`, `Reagendar` e `Salvar` (desabilitados quando não há tarefas). Clicar em `PDF / Imprimir` abre a pré-visualização limpa do Cronograma Físico-Financeiro com botão de imprimir/voltar.
  2. **Central de Relatórios (`frontend/src/pages/Relatorios.tsx`):** adicionar o **7º card de relatório (`Cronograma Físico-Financeiro`)**, exibindo aviso amigável caso o orçamento selecionado ainda não tenha cronograma gerado (com atalho para `/cronograma`).

### Critérios de Aceite da Etapa 4
- Todos os 6 botões `Excel` de `/relatorios` baixam planilhas correspondentes ao respectivo relatório; aba `Planilha de Cotação` abre no Excel/LibreOffice com fórmulas `MIN` e total funcionando sem erro.
- Soma das parcelas mensais do Cronograma Físico-Financeiro fecha 100% com o valor total do orçamento (tolerância de arredondamento de centavos ajustada na última parcela).
- Impressão A4 paisagem do Cronograma sai limpa e white-label.

---

## ETAPA 5 — Compartilhamento de Orçamento Editável (`.orcalivre`)

> **Objetivo:** Permitir exportar qualquer orçamento individual em um arquivo leve, autossuficiente e editável (`.orcalivre`) e importá-lo em outra instalação do OrçaLivre preservando integralmente estrutura, valores, composições da Base Própria e cronograma.

### 5.1 Especificação do Formato `.orcalivre` (`backend/lib/orcamentoArquivo.js`)
- [x] Arquivo JSON UTF-8 com extensão **`.orcalivre`**, nome padrão `<nome-sanitizado>-<numero>.orcalivre`, estrutura validada:
  ```json
  {
    "formato": "orcalivre-orcamento",
    "versaoSchema": 1,
    "exportadoEm": "2026-12-21T18:00:00.000Z",
    "orcamento": {
      "nome": "...",
      "tipoObra": "CASA",
      "estado": "GO",
      "desonerado": false,
      "bdiPercentual": 15.0,
      "bdiDetalhesJson": null,
      "areaM2": 145,
      "enderecoObra": "...",
      "mesReferenceSinapi": 11,
      "anoReferenceSinapi": 2026,
      "observacoes": "...",
      "validadeDias": 30,
      "condicoesPagamento": "...",
      "prazoExecucao": "..."
    },
    "cliente": {
      "nome": "...",
      "cnpjCpf": "...",
      "email": "...",
      "telefone": "...",
      "celular": "...",
      "endereco": "...",
      "tipoObra": "CASA"
    },
    "itens": [ /* árvore completa níveis 1, 2 e 3 com refId local, parentRefId, ordem, codigo, origem, descricao, unidade, quantidade, precoUnitario, total */ ],
    "basePropria": [ /* snapshot completo de cada composição BP-* usada nos itens, incluindo array de insumos (codigo, tipo, descricao, unidade, coeficiente, precoUnitario) */ ],
    "cronograma": [ /* tarefas nível 1 e 2 com ordem, datas, duracao, horasMo, equipeJson, predecessoras, percentualConcluido */ ]
  }
  ```

### 5.2 Backend (`backend/routes/orcamentos.js` + `backend/lib/orcamentoArquivo.js`)
- [x] **`GET /api/orcamentos/:id/exportar-arquivo`:**
  - Protegido por `autenticar` + validação estrita de `empresaId`.
  - Coleta orçamento, cliente, todos os `OrcamentoItem` ordenados, todas as composições `BasePropiaComposicao` (com `BasePropriaInsumo`) referenciadas pelos itens `PROPRIA`/`BP-*` e todas as `CronogramaTarefa` vinculadas.
  - Responde com `Content-Type: application/json; charset=utf-8` e `Content-Disposition: attachment; filename="..."`.
- [x] **`POST /api/orcamentos/importar-arquivo`:**
  - Protegido por `autenticar` + `empresaId`; aceita payload JSON (ou upload multipart `.orcalivre` até 10 MB) + opções `{ modoCliente: 'criar' | 'vincular', clienteId?: string, nomeOrcamento?: string }`.
  - Valida rigorosamente `formato === 'orcalivre-orcamento'`, `versaoSchema === 1`, tipos numéricos e integridade das referências `parentRefId` (rejeitando arquivo corrompido com HTTP 400 e mensagem clara).
  - Executa tudo dentro de **`prisma.$transaction` atômica**:
    1. **Cliente:** se `modoCliente === 'vincular'`, valida que `clienteId` pertence à `empresaId`; se `'criar'`, cria novo registro em `Cliente` (ou permite detectar se já existe cliente com mesmo nome/CPF/CNPJ).
    2. **Número sequencial:** gera novo `numeroOrcamento` (`AAAA-NNNN`) via `ContadorOrcamento` local (nunca colide com orçamentos existentes).
    3. **Base Própria (`BP-XXXX`):** para cada composição em `basePropria`, gera novo código sequencial `BP-XXXX` via `ContadorBasePropria` da empresa de destino (sem sobrescrever nenhuma composição existente!), recria a composição com seus insumos e monta mapa `codigoAntigo -> codigoNovo`.
    4. **Itens do orçamento:** recria níveis 1 → 2 → 3 mantendo ordem, quantidades, preços unitários e totais exatos, remapeando `codigo` dos itens próprios pelo mapa `codigoAntigo -> codigoNovo`.
    5. **Cronograma:** recria as tarefas vinculadas ao novo `orcamentoId` preservando datas, durações, equipes, predecessoras e `% concluído`.
    6. Recalcula totais e retorna HTTP `201` com o orçamento criado + resumo da importação (`capitulos`, `itens`, `composicoesPropriasCriadas`, `tarefasCronograma`).

### 5.3 Frontend — Botões e Modal de Importação
- [x] **Botão de Importar (`frontend/src/pages/OrcamentosPage.tsx`):**
  - Botão secundário **`Importar Orçamento`** na barra superior (`.topbar`), **ao lado de `+ Novo Orçamento`** (e também no card de estado vazio quando ainda não houver orçamentos).
  - **Modal `ModalImportarOrcamento` (cabeçalho gradiente azul-petróleo):**
    - Área drag-and-drop / clique aceitando `.orcalivre`.
    - Lê e valida o arquivo localmente no navegador para exibir **pré-visualização imediata** antes de enviar: Nome da obra (editável), Cliente original, UF/Desoneração, Qtd. de capítulos e itens, Valor Total com BDI, Qtd. de composições da Base Própria incluídas e se possui Cronograma.
    - Escolha do cliente: rádio *"Criar cliente automaticamente (`Nome do Cliente`)"* ou *"Vincular a um cliente já cadastrado"* (select com clientes existentes).
    - Botão **`Importar Orçamento`** → redireciona direto para o orçamento importado (ou atualiza a lista com toast de sucesso).
- [x] **Botão de Exportar (2 locais):**
  1. **Página `Orçamentos` (`OrcamentosPage.tsx`):** nova opção **`Exportar (.orcalivre)`** no menu de ações (`⋯`) de cada orçamento (junto com Renomear, Editar info, Duplicar e Excluir).
  2. **Editor do Orçamento (`OrcamentoPage.tsx`):** botão discreto **`Exportar (.orcalivre)`** na `.topbar-actions`.
  - *(A página de **Relatórios** continua apenas com PDF e Excel.)*

### Critérios de Aceite da Etapa 5
- Teste automatizado de round-trip no backend: exportar orçamento com capítulos, itens SINAPI + itens Base Própria (`BP-*`) + cronograma → importar → verificar que totais, quantidades, preços, composições próprias (com novos códigos `BP-*` sem colisão) e tarefas do cronograma batem 100%.
- Arquivo inválido/corrompido retorna erro amigável sem criar registros parciais no banco.

---

## ETAPA 6 — Automação SINAPI & CUB (Zero PowerShell: GitHub Releases, `.zip` da Caixa e Exportação de Pacotes)

> **Objetivo:** Eliminar completamente o uso de terminal/PowerShell para atualizar bases SINAPI e CUB, permitindo baixar tabelas oficiais prontas em 1 clique direto das Releases do GitHub, subir o `.zip` direto da Caixa sem extrair e exportar pacotes padronizados localmente.

### 6.1 Baixar SINAPI e CUB das Releases do GitHub (`backend/routes/sinapiImport.js` e `backend/routes/cub.js`)
- [x] **Endpoint `GET /api/sinapi/releases-disponiveis`:**
  - Consulta a API pública gratuita do GitHub (`https://api.github.com/repos/joaopaulo-rds/orcalivre/releases`, com `User-Agent: OrcaLivre-App` e cache em memória de ~15 min para evitar rate-limit).
  - Filtra assets no padrão `orcalivre-sinapi-AAAA-MM.json.gz` (e opcionalmente `cub*.json` / `cub*.json.gz`), cruzando com as versões já importadas no banco.
  - Retorna lista ordenada da mais recente para a mais antiga: `{ nome, tag, mes, ano, tamanhoBytes, downloadUrl, jaImportada, publicadaEm }`.
  - Trata erros graciosamente (sem internet, timeout de 10s, rate-limit HTTP 403/429 → mensagem clara em português).
- [x] **Endpoint `POST /api/sinapi/importar-github` (SSE):**
  - Protegido por `autenticar` + `isAdmin` (em desktop o usuário local já é admin).
  - **Segurança contra SSRF:** validar `downloadUrl` estritamente contra o prefixo `https://github.com/joaopaulo-rds/orcalivre/releases/download/` (seguindo apenas redirects HTTPS legítimos do GitHub/objects.githubusercontent.com).
  - Baixa o `.json.gz` para `UPLOAD_TEMP_DIR`, valida com `validarPacoteSinapi`, executa `importarPacoteSinapi` (`backend/lib/sinapiPacoteImporter.js`) emitindo eventos SSE em tempo real (`baixando` → `validando` → `insumos` → `composicoes` → `analitico` → `concluido`) e apaga o arquivo temporário no `finally`.
- [x] **Fluxo equivalente para CUB (`backend/routes/cub.js`):**
  - Endpoints `GET /api/cub/releases-disponiveis` e `POST /api/cub/importar-github` reutilizando `cubPacoteImporter.js` e a mesma validação estrita de URL do GitHub.

### 6.2 Aceitar Upload Direto do `.zip` Oficial da Caixa
- [x] Instalar biblioteca leve de leitura ZIP em `backend/` (ex.: `adm-zip`, atualizando `package-lock.json`).
- [x] Em `backend/routes/sinapiImport.js`:
  - Permitir upload `.zip` (além de `.xlsx` e `.json.gz`), limite até 100 MB.
  - Abrir o `.zip` com proteção contra **Zip Slip** e limite de tamanho descomprimido; localizar automaticamente o arquivo `SINAPI_Referência_*.xlsx` (case/acento-insensitive) dentro do zip, extrair para a pasta temporária, sugerir/inferir `mes` e `ano` pelo nome do arquivo quando não informados, executar o importador XLSX normal e limpar todos os temporários ao final.
  - Se o layout das abas da Caixa mudar no futuro e o parser falhar, retornar mensagem clara orientando o usuário a usar o botão **`Baixar SINAPI mais recente`**.
- [x] Em `frontend/src/pages/AdminSinapiImport.tsx`: aceitar `.zip` na aba de planilha da Caixa, preenchendo automaticamente mês/ano como sugestão ao selecionar o arquivo.

### 6.3 Exportar Pacote Pronto Localmente (Download — Nunca Publica no GitHub)
- [x] **SINAPI (`GET /api/sinapi/versoes/:id/exportar-pacote`):**
  - Lê do banco todos os insumos, composições, preços por UF/desoneração e composições analíticas daquela versão SINAPI, monta o JSON no formato oficial (`pacoteSchema.js`), compacta com `zlib.gzipSync` e envia para download local como `orcalivre-sinapi-AAAA-MM.json.gz`.
- [x] **CUB (`GET /api/cub/exportar-pacote`):**
  - Exporta os valores CUB cadastrados no banco no formato `cub-AAAA-MM.json` para download local.
- [x] **Regra de controle:** o aplicativo **nunca** faz upload nem publica nada no GitHub; apenas baixa o pacote para a pasta Downloads do usuário para que somente o dono do repositório suba na Release do GitHub pelo navegador.
- [x] **UI:** botão **`Exportar pacote (.json.gz)`** em cada linha da tabela de versões em `AdminSinapiImport.tsx` e botão **`Exportar cub.json`** em `AdminCub.tsx`.

### 6.4 Experiência Visual + Onboarding de Primeiro Uso
- [x] **`AdminSinapiImport.tsx`:** card principal em destaque no topo com botão **`Baixar SINAPI mais recente`**, exibindo versão disponível no GitHub (ex.: `Novembro/2026 — 2,87 MB`) × versão instalada, lista de versões anteriores disponíveis se quiser escolher, e barra de progresso SSE em tempo real.
- [x] **`AdminCub.tsx`:** card compacto equivalente para baixar o pacote CUB mais recente da Release (quando disponível).
- [x] **Banner de Onboarding (Primeiro Uso):** quando `GET /api/sinapi/versao/ativa` retornar `ativa: null`, exibir banner amigável no topo de `OrcamentosPage.tsx` e `Sinapi.tsx` explicando que nenhuma tabela SINAPI foi baixada ainda, com botão direto para `/admin/sinapi-import` (ou iniciar o download em 1 clique).

### Critérios de Aceite da Etapa 6
- Teste unitário da validação anti-SSRF (bloqueia qualquer URL fora do repositório oficial) e da extração `.zip` segura.
- Fluxo completo de exportar `.json.gz` → reimportar funciona sem perda de registros em SQLite e PostgreSQL.
- Sem internet, a tela não quebra e exibe aviso amigável mantendo o upload manual funcionando.

---

## ETAPA 7 — Desktop Confiável (Backup Automático + Aviso de Nova Versão), CI/CD e Publicação da `v1.1.0`

> **Objetivo:** Blindar os dados locais do usuário Desktop com backup automático rotativo, avisar discretamente quando houver uma nova versão no GitHub, atualizar os workflows do GitHub Actions e realizar a bateria final de validação e empacotamento da **`v1.1.0`**.

### 7.1 Backup Automático Rotativo (Silencioso no Modo Desktop)
- [x] **Preferências locais (`desktop/main.js` + `desktop/preload.js`):**
  - Salvar configurações em `%APPDATA%\OrcaLivre\desktop-settings.json`:
    - `autoBackupEnabled`: `true` (padrão ligado)
    - `autoBackupRetention`: `5` (opções `5`, `10`, `15`)
    - `autoBackupDir`: padrão `%APPDATA%\OrcaLivre\backups-auto` (usuário pode escolher pasta personalizada, ex.: pasta sincronizada com Google Drive / OneDrive).
  - Expandir `desktop/preload.js` (`window.orcalivreDesktop`) de forma segura com IPC channels restritos:
    - `getDesktopSettings()` / `saveDesktopSettings(partial)`
    - `escolherPastaBackup()` (abre `dialog.showOpenDialog({ properties: ['openDirectory'] })`)
    - `abrirPasta(caminho)` (somente pasta de dados ou pasta de backup configurada)
    - `listarBackupsAutomaticos()`
    - `abrirUrlExterna(url)` (validada estritamente para `https://github.com/joaopaulo-rds/orcalivre/...`)
    - `baixarEInstalarAtualizacao(downloadUrl)` + listener `onUpdateDownloadProgress(cb)` (baixa o instalador oficial `OrcaLivre-Setup-*.exe` direto pelo Electron com barra de progresso, faz backup automático de segurança antes, abre o instalador e encerra o app para o NSIS substituir a versão antiga limpamente)
    - `getAppVersion()`
- [x] **Rotina de backup consistente ao encerrar (`desktop/main.js` + `backend/routes/backup.js`):**
  - Antes de encerrar o backend no `before-quit`, se `autoBackupEnabled === true` e o banco foi modificado desde o último backup automático:
    - Aciona endpoint local de snapshot consistente (ex.: `POST /api/backup/executar-automatico` usando `VACUUM INTO` do SQLite ou cópia segura após checkpoint WAL) gravando `orcalivre-auto-AAAA-MM-DD_HH-mm.db` na pasta configurada.
    - Aplica rotação automática removendo os arquivos `orcalivre-auto-*.db` mais antigos além do limite `autoBackupRetention`.
- [x] **Interface em `frontend/src/pages/BackupPage.tsx`:**
  - Novo card **`Backup Automático`** contendo:
    - Switch ligar/desligar (*"Fazer backup automático ao fechar o aplicativo"*).
    - Seletor de quantidade mantida (`Últimos 5`, `Últimos 10`, `Últimos 15`).
    - Exibição da pasta atual + botões **`Abrir pasta`** e **`Alterar pasta`** (com dica de apontar para OneDrive/Google Drive).
    - Tabela/lista dos últimos backups automáticos encontrados (data/hora, tamanho) com botão **`Restaurar este`** (com modal de confirmação de segurança).

### 7.2 Aviso Discreto de Nova Versão + Atualização 1-Clique (GitHub Releases)
- [x] **Backend (`GET /api/config/atualizacao` ou rota dedicada) / Frontend (`useAppUpdate`):**
  - Consulta silenciosamente em segundo plano `https://api.github.com/repos/joaopaulo-rds/orcalivre/releases/latest` (com cache de 24 horas em `localStorage`/memória e timeout curto de 6s).
  - Compara versão semântica (`versaoAtual` do `package.json` vs. `tag_name` da Release) e identifica o asset oficial do instalador Windows (`OrcaLivre-Setup-*.exe`) e seu `tamanhoBytes` / `downloadUrl`.
  - Se sem internet ou erro de rede: **silêncio total** (nunca exibir erro nem pop-up).
- [x] **Download + Execução Direta do Instalador no Modo Desktop (`desktop/main.js`):**
  - **Segurança obrigatória:** validar estritamente que `downloadUrl` começa com `https://github.com/joaopaulo-rds/orcalivre/releases/download/` e termina com `.exe` (seguindo apenas redirects HTTPS legítimos do GitHub/objects.githubusercontent.com).
  - Baixa o `OrcaLivre-Setup-X.Y.Z.exe` para a pasta temporária do sistema enviando progresso em tempo real (`percentual`, `bytesBaixados`, `totalBytes`) para a interface.
  - Ao concluir o download: executa o **backup automático de segurança** do `orcalivre.db`, abre o instalador baixado (`shell.openPath` / `spawn` desacoplado) e encerra o OrçaLivre de forma limpa para o instalador NSIS substituir a versão anterior preservando 100% dos dados em `%APPDATA%\OrcaLivre\`.
  - **Fallback seguro:** se o download falhar ou o usuário preferir baixar manualmente, manter link secundário **`Abrir página no navegador`**.
- [x] **Onde aparece na UI (sem pop-up intrusivo):**
  1. **Barra lateral (`AppShell.tsx`):** pílula clicável discreta logo abaixo de `v1.1 · Desktop` (ex.: `Nova versão v1.2 disponível`) que leva para **Minha Conta**.
  2. **Página `Minha Conta` (`MinhaContaPage.tsx`):** card discreto `Atualizações do OrçaLivre` mostrando versão instalada × versão mais recente, resumo das novidades, barra de progresso durante o download, botão principal **`Baixar e instalar nova versão`** (no Desktop) e link secundário **`Abrir no navegador`**.
  3. **Menu Electron `Ajuda → Sobre o OrçaLivre` (`desktop/main.js`):** exibe versão atual e atalho para verificar/abrir a página de Releases.

### 7.3 Atualização de CI/CD, Versões e Checklist de Publicação da `v1.1.0`
- [x] **Atualizar GitHub Actions (`.github/workflows/ci.yml` e `.github/workflows/release.yml`):**
  - Atualizar versões das actions (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, `softprops/action-gh-release`, etc.) para versões compatíveis com o runtime atual dos runners (eliminando avisos de depreciação do Node.js 20).
- [x] **Sincronizar versão dinamicamente:**
  - `backend/server.js` (`/health`): ler `version` diretamente de `backend/package.json` em vez de `'1.0.0'` hardcoded.
  - Atualizar `"version": "1.1.0"` em `frontend/package.json`, `backend/package.json` e `desktop/package.json`.
- [x] **Validação final completa (pré-release `v1.1.0`):**
  - [x] Rodar `npm test` em `backend/` e `importers/`.
  - [x] Rodar `npx tsc --noEmit` e `npm run build` em `frontend/` (0 erros).
  - [x] Gerar e testar localmente o instalador `OrcaLivre-Setup-1.1.0.exe` no Windows:
    - Verificar **ícone Opção D** na barra de tarefas, barra de título, atalho da Área de Trabalho, Menu Iniciar e instalador.
    - Testar abertura sobre um `orcalivre.db` antigo da `v1.0.0` (upgrade real sem perda de dados).
    - Testar fluxo completo: Perfil em Minha Conta → Orçamento com BDI TCU + Observações + Reordenação + Status → Exportar/Importar `.orcalivre` → Relatórios White-Label (PDF A4 + Excel com Cotação) → Cronograma Físico-Financeiro → Download SINAPI do GitHub → Backup Automático ao fechar.
  - [x] Fazer merge das branches na `main`, criar tag `v1.1.0` e fazer `git push origin main --tags` para o GitHub Actions gerar e anexar `OrcaLivre-Setup-1.1.0.exe` na Release!

---

## ETAPA 8 (Futura — `v1.2.0`) — Módulo Boletim de Medição de Obra (Previsto × Realizado)

> **Escopo separado para `v1.2.0`:** Módulo novo de maior porte (2 novas tabelas no banco, nova tela na barra lateral e novo relatório oficial). Implementar somente após estabilizar e publicar a `v1.1.0`.

### 8.1 Banco de Dados Dual (`schema.prisma` + `schema.sqlite.prisma` + `sqliteMigrator.js`)
- [x] **Model `Medicao`:** `id`, `orcamentoId`, `empresaId`, `numero` (sequencial por orçamento: `1`, `2`, `3`...), `descricao` (ex.: `"1ª Medição — Fundação"`), `dataInicio`, `dataFim`, `status` (`"ABERTA"` | `"FECHADA"`), `observacoes`, `valorTotalMedido`, `createdAt`, `updatedAt`.
- [x] **Model `MedicaoItem`:** `id`, `medicaoId`, `orcamentoItemId`, `quantidadeMedida`, `percentualMedido`, `valorMedido` (com constraint/validação para não ultrapassar 100% ou alertar aditivo se exceder o orçado).

### 8.2 Backend (`backend/routes/medicoes.js`)
- [x] CRUD completo protegido por `autenticar` + `empresaId`:
  - `GET /api/medicoes/orcamento/:orcamentoId` (lista medições do orçamento + resumo acumulado)
  - `POST /api/medicoes` (cria nova medição `ABERTA` bloqueando se já existir outra medição aberta no mesmo orçamento)
  - `GET /api/medicoes/:id` (retorna árvore do orçamento cruzada com acumulado anterior, medição atual e saldo restante)
  - `PUT /api/medicoes/:id/itens` (salva lançamentos em lote enquanto `status === 'ABERTA'`)
  - `POST /api/medicoes/:id/fechar` (trava a medição como `FECHADA` para histórico imutável e atualiza `% concluído` correspondente no Cronograma, se desejado)
  - `DELETE /api/medicoes/:id` (permitido apenas para a última medição se estiver `ABERTA`)

### 8.3 Frontend (`frontend/src/pages/MedicoesPage.tsx` + Sidebar + Relatórios)
- [x] **Sidebar (`AppShell.tsx`):** novo item **`Medições`** (`/medicoes`) na seção `Principal`, logo abaixo de `Cronograma` (+ atalho direto em orçamentos com status `Aprovado` ou `Em Obra`).
- [x] **Tela de Medições:**
  - Seletor de orçamento + lista de medições (`1ª Medição`, `2ª Medição`...) + botão **`+ Nova Medição`** (modal com período e descrição).
  - **4 KPIs no topo:** `Valor Total Orçado` · `Acumulado Anterior` · `Medido nesta Medição` · `Saldo a Executar`.
  - **Planilha hierárquica (Capítulos → Itens):** colunas `Item | Qtd. Orçada | Acumulado Anterior (%) | Medido Agora (Qtd.) | Medido Agora (%) | Valor a Receber (R$) | Saldo` — digitar quantidade calcula `%` e digitar `%` calcula quantidade automaticamente!
  - Botões **`Salvar rascunho`**, **`Fechar Medição`**, **`PDF (Boletim de Medição)`** (usando `RelatorioCabecalhoClean` + `RelatorioAssinaturas` em 2 colunas) e **`Excel (.xlsx)`**.

---

## ETAPA 9 (`v1.2.0`) — Base Histórica CUB & 29 Insumos (2008–2026+), Travas de Integridade (CUB + SINAPI) e Robô Mensal no GitHub Actions 📊

> **Objetivo:** Estruturar o banco de dados dual para armazenar 18+ anos de histórico mensal do CUB (com as **4 parcelas** — Materiais, Mão de Obra, Desp. Adm. e Equipamentos) e dos **29 insumos do Lote Básico ABNT NBR 12721:2006**, criar os coletores automatizados para `memoria.cub.org.br` (2008–Set/2015) e `www.cub.org.br/cub-m2-estadual/` (Out/2015–2026+), blindar tanto CUB quanto SINAPI com travas matemáticas contra mudança de layout, e configurar atualização mensal 100% automática e gratuita via GitHub Actions.

### 9.1 Banco de Dados Dual (`schema.prisma` + `schema.sqlite.prisma` + `sqliteMigrator.js`)
- [x] **Evolução em `CubValor` (reaproveitando a tabela existente — alimenta Calculadora CUB e Dashboard Histórico ao mesmo tempo):**
  - Adicionar coluna `possuiComposicao Boolean @default(true)` (para sinalizar meses antigos onde o portal só publica o total sem abertura das 4 parcelas, ex.: desonerado Nov/2013–Set/2015 no `memoria.cub.org.br`, evitando distorcer gráficos de composição).
  - Adicionar índices compostos de performance para consultas multi-ano (`< 10 ms` no SQLite):
    - `@@index([estado, projetoPadraoId, desonerado, mesReferencia])`
    - `@@index([mesReferencia, projetoPadraoId, desonerado])`
  - Aceitar **1 Sinduscon principal por UF** (ex.: `Sinduscon-MG` para `MG`, `Sinduscon-PR` para `PR`), mais `estado = "BR"` (**CUB Médio Brasil**) e suporte a importações complementares para `SP` e `RS`.
- [x] **Novas tabelas para os 29 Insumos do Lote Básico ABNT NBR 12721:2006:**
  - **Model `CubInsumo`** (catálogo fixo com seed automático em `backend/src/scripts/seedCubInsumos.js`, numerado de `1` a `29`):
    - `id`, `codigo Int @unique` (`1..29`), `nomeCurto String` (ex.: `"Cimento CP-32 II (50kg)"`, `"Aço CA-50 10mm"`, `"Pedreiro"`), `descricaoCompleta String`, `unidade String` (Cimento sempre padronizado em **`50 kg`**), `categoria String` (`"MATERIAL"` [itens 1–25] | `"MAO_DE_OBRA"` [26–27: Pedreiro, Servente] | `"DESPESA_ADMIN"` [28: Engenheiro] | `"EQUIPAMENTO"` [29: Locação betoneira 320 l]), `ativo Boolean @default(true)`.
    - **Lista exata dos 29 itens ABNT NBR 12721:2006:**
      1. Chapa compensado plastificado 18 mm 2,20×1,10 m (`m²`)
      2. Aço CA-50 ø 10 mm (`kg`)
      3. Concreto fck=25 MPa pré-dosado (`m³`)
      4. Cimento CP-32 II (`50 kg`)
      5. Areia média (`m³`)
      6. Brita nº 02 (`m³`)
      7. Bloco cerâmico vedação 9×19×19 cm (`un`)
      8. Bloco de concreto 19×19×39 cm (`un`)
      9. Telha fibrocimento ondulada 6 mm 2,44×1,10 m (`m²`)
      10. Porta interna semi-oca 0,60×2,10 m (`un`)
      11. Esquadria de correr alumínio 2,00×1,40 m (`m²`)
      12. Janela de correr ferro 1,20×1,20 m (`m²`)
      13. Fechadura porta interna tipo IV 55 mm (`un`)
      14. Placa cerâmica (azulejo) 30×40 cm PEI II (`m²`)
      15. Bancada de pia mármore branco 2,00×0,60 m (`un`)
      16. Placa de gesso liso 0,60×0,60 m (`m²`)
      17. Vidro liso transparente 4 mm (`m²`)
      18. Tinta látex PVA (`l`)
      19. Emulsão asfáltica impermeabilizante (`kg`)
      20. Fio de cobre antichama 750 V #2,5 mm² (`m`)
      21. Disjuntor tripolar 70 A (`un`)
      22. Bacia sanitária branca com caixa acoplada (`un`)
      23. Registro de pressão cromado ø 1/2" (`un`)
      24. Tubo de ferro galvanizado com costura ø 2 1/2" (`m`)
      25. Tubo de PVC-R rígido esgoto ø 150 mm (`m`)
      26. Pedreiro (`h`)
      27. Servente (`h`)
      28. Engenheiro (`h`)
      29. Locação de betoneira 320 l (`dia`)
  - **Model `CubInsumoPreco`:**
    - `id`, `estado String`, `mesReferencia DateTime`, `insumoId String` (FK `CubInsumo`), `modalidade String`, `precoMediano Decimal`, `fonte String @default("CBIC")`, `createdAt`, `updatedAt`.
    - **Otimização de armazenamento:** itens `1–25` (Materiais) e `29` (Betoneira) usam sempre `modalidade = "PADRAO"` (evita triplicar 26 itens — economiza ~65% de espaço); apenas `26–28` (`Pedreiro`, `Servente`, `Engenheiro`) gravam `modalidade` em `"SEM_ENCARGOS"` | `"COM_ENCARGOS"` | `"DESONERADO"`.
    - Chave única `@@unique([estado, mesReferencia, insumoId, modalidade])` + índices `@@index([estado, insumoId, modalidade, mesReferencia])` e `@@index([mesReferencia, insumoId, modalidade])`.
- [x] Atualizar `sqliteMigrator.js` (criar `cub_insumos`, `cub_insumo_precos`, adicionar `possuiComposicao` e índices em bancos `orcalivre.db` existentes de `v1.0.0`/`v1.1.0`), criar migration PostgreSQL, rodar `npm run prisma:generate` e `npm run db:sqlite:template`.

### 9.2 Coletores Automatizados (`importers/`) — 1 Sinduscon Principal por Estado
- [x] **Criar `importers/cub-historico-scraper.js`** (roda fora do app, com `--fonte=memoria|atual|todos`, `--tipo=cub|insumos|todos`, `--uf=GO|ALL`, `--ano-inicio`, `--ano-fim`, `--mes`, `--delay=400`, cache local de HTML/PDF e **checkpoint/retomada automática**):
  - **Mapa fixo de 1 Sinduscon principal por UF** (ex.: `MG -> Sinduscon-MG`, `PR -> Sinduscon-PR`, `GO -> Sinduscon-GO`, cobrindo as 22 UFs do portal antigo e 21 UFs do portal atual).
  - **Portal antigo (`http://memoria.cub.org.br/`, Jan/2008 – Set/2015 — HTML puro, sem CAPTCHA):**
    - `id=6` (*Composição CUB/m²*): extrai as **4 parcelas + Total** dos 19 projetos (sem desoneração).
    - `id=78` (*CUB Desonerado*, Nov/2013 – Set/2015): extrai o CUB Total desonerado (`possuiComposicao = false`).
    - `id=2` (*Preços medianos/médios*, `50kg Cimento`): extrai os 29 insumos (`Sem encargos` para todos + `Com encargos` apenas para itens `26–28`).
  - **Portal atual (`http://www.cub.org.br/cub-m2-estadual/<UF>/`, Out/2015 – 2026+ — POST com CSRF token → PDF, sem CAPTCHA):**
    - `composicao-cub-m2` (Relatório 5 PDF, `Sem desoneração` e `Com desoneração`): extrai as **4 parcelas + Total** dos 19 projetos reutilizando `importers/lib/cubPdfConverter.js`.
    - `precos-medianos` (PDF, `50kg Cimento`, `Sem encargos` + `Sem desoneração` + `Com desoneração`): novo parser dedicado **`importers/lib/cubInsumosPdfConverter.js`** para extrair os 29 insumos.
- [x] **Formatos de pacotes padronizados (`importers/lib/schema.js` + `backend/lib/pacoteSchema.js`):**
  - `orcalivre-cub` (v1 compatível, aceitando campo opcional `possuiComposicao`) → empacotado em `.json.gz`:
    - Completo: `orcalivre-cub-historico.json.gz` (~2–3 MB)
    - Incremental anual: `orcalivre-cub-AAAA.json.gz` (~100–200 KB)
  - Novo formato `orcalivre-cub-insumos` (v1) → empacotado em `.json.gz`:
    - Completo: `orcalivre-cub-insumos.json.gz` (~1,5–2,5 MB)
    - Incremental anual: `orcalivre-cub-insumos-AAAA.json.gz` (~100 KB)
  - Manifesto leve **`cub-manifest.json`** (~2 KB) listando `ultimaAtualizacao`, `ultimoMesGlobal`, `ultimoMesPorUf`, `pacotes` (`url`, `tamanhoBytes`, `sha256`, `tipo`: `historico` | `anual`, `ano`).

### 9.3 Travas de Integridade Fail-Closed (CUB + SINAPI) 🛡️
- [x] **Validador CUB (`importers/lib/cubValidador.js`) — 6 Travas Obrigatórias (na dúvida, bloqueia e NÃO publica):**
  1. **Resposta e Cabeçalho:** confirma MIME `application/pdf` (ou HTML válido no portal antigo) e valida que UF, Mês/Ano e Modalidade no conteúdo batem com a requisição.
  2. **Completude:** exige os projetos-padrão esperados no Relatório 5 (incluindo âncoras `R1-N`, `R8-N`, `PP-4-N`, `GI`) e os **29 insumos (1..29)** com unidades corretas (ex.: Cimento em `50 kg`, Pedreiro em `h`).
  3. **Lei Matemática das 4 Parcelas:** exige `|materiais + maoDeObra + despesasAdministrativas + equipamentos - cubTotal| <= 0.05` (detecta deslocamento/troca de colunas no PDF na hora!).
  4. **Faixas e Proporções Plausíveis:** rejeita valores `<= 0`, CUB fora de faixa razoável (`< 300` ou `> 20.000`) ou proporções absurdas (ex.: Equipamentos > Materiais).
  5. **Detector de Salto Anômalo (vs. mês anterior do histórico da mesma UF):** bloqueia automaticamente se **CUB Total** variar `> ±25%` em 1 mês ou se qualquer dos **29 insumos** variar `> ±60%` em 1 mês (pega erro de vírgula decimal ou mudança de unidade `50 kg -> 1 kg`).
  6. **Disjuntor Geral (Circuit Breaker):** se `> 30%` dos estados falharem na mesma execução (indício de mudança no site ou no layout dos PDFs), aborta toda a publicação mantendo intacta a Release `dados-cub` anterior.
- [x] **Travas de Integridade no Conversor/Importador SINAPI (`importers/lib/sinapiXlsxConverter.js` + `backend/routes/sinapiImport.js`) — 4 Travas Obrigatórias:**
  1. **Detecção e Validação Dinâmica do Cabeçalho (fim do `slice(10)` e coluna fixa cega):** localizar a linha real de cabeçalho nas abas `ISD`, `ICD`, `CSD`, `CCD` e validar explicitamente a posição de `Código`, `Descrição`, `Unidade` e todas as **27 UFs (`AC` a `TO`)** — se a Caixa deslocar qualquer linha ou coluna, **bloqueia na hora** com mensagem clara (*"Layout da planilha da Caixa mudou..."*).
  2. **Volume Mínimo Obrigatório:** exigir volume realista (ex.: `>= 3.000` insumos, `>= 5.000` composições, `>= 20.000` itens analíticos) + códigos-âncora clássicos (evita importar planilha truncada/mal lida).
  3. **Consistência Desonerado × Não Desonerado e Faixa de Preços:** verificar que `ISD/ICD` e `CSD/CCD` não vieram 100% idênticas por erro e que não há excesso de preços zerados ou fora de faixa.
  4. **Detector de Salto Anômalo vs. Versão Anterior no Banco:** se já houver versão SINAPI instalada, calcular a variação mediana de uma amostra; se saltar `> ±30%` em 1 mês, bloquear/alertar anomalia antes de gravar ou ativar.

### 9.4 Robô Mensal Automático no GitHub Actions + Alerta por Issue/E-mail
- [x] **Workflow `.github/workflows/atualizar-cub-mensal.yml`:**
  - Trigger: `schedule` nos dias **10 e 20 de cada mês** (ex.: `cron: '0 11 10,20 * *'`) + `workflow_dispatch` (botão manual **`Run workflow`** com opção de informar mês/ano específico).
  - Baixa os pacotes atuais da Release fixa **`dados-cub`**, coleta em `www.cub.org.br/cub-m2-estadual/` **somente os últimos 2 meses** (leva `< 1 min`), passa pelas **6 travas do `cubValidador.js`**, faz merge incremental preservando 100% do histórico 2008–2026 (e eventuais dados complementares de `SP`/`RS`/`BR`) e atualiza na Release **`dados-cub`** o `cub-manifest.json`, os pacotes completos e os pacotes incrementais do ano atual.
  - **Alerta Automático (Issue + E-mail do GitHub):** caso o disjuntor geral dispare ou ocorram falhas de parse/anomalia em múltiplos estados, **não publica nada** e cria/atualiza automaticamente (sem spam) uma **GitHub Issue** com label `alerta-cub` detalhando exatamente o que falhou e o link do log (o GitHub envia e-mail automático ao dono do repositório).

### 9.5 Importação Rápida 1-Clique no Backend e no App (`backend/lib/cubPacoteImporter.js` + `backend/routes/cub.js`)
- [x] **Otimizar `importarTabelasCub` + criar `importarPacoteCubInsumos`:** usar inserção/atualização em lotes (bulk/chunks em transação) para importar ~140k linhas de CUB + ~160k linhas de Insumos em poucos segundos no SQLite e PostgreSQL, com streaming de progresso via **SSE**.
- [x] **Novos endpoints em `backend/routes/cub.js`:**
  - `GET /api/cub/status-base-historica`: retorna quantos registros de CUB e de Insumos existem localmente, faixa de datas (ex.: `01/2008 a 12/2026`), total de UFs e consulta (com cache de 24h, silenciosa offline) o `cub-manifest.json` da Release **`dados-cub`** para informar se há meses novos disponíveis.
  - `POST /api/cub/sincronizar-github` (SSE, `autenticar` + `isAdmin`, URL validada estritamente contra `https://github.com/joaopaulo-rds/orcalivre/releases/download/dados-cub/`): se a base local ainda não tem histórico, baixa os pacotes completos (`~4 MB` total); se já tem histórico, baixa **somente os pacotes incrementais do ano atual (`~150 KB`)** e aplica `upsert` em `< 1s` sem apagar dados manuais.
- [x] **UI em `AdminCub.tsx`:** adicionar card **`Base Histórica CUB & 29 Insumos (2008–Atual)`** com status atual, aviso quando há meses novos disponíveis e botão 1-clique **`Baixar / Atualizar Base Histórica`**.

### Critérios de Aceite da Etapa 9
- Testes automatizados (`npm test` em `importers/` e `backend/`) cobrindo todas as **6 travas do CUB** (incluindo teste simulando PDF com colunas trocadas → rejeitado pela soma das 4 parcelas; cimento mudando para 1kg → rejeitado pelo salto/unidade) e todas as **4 travas do SINAPI** (planilha com coluna deslocada → rejeitada).
- Coleta validada em pelo menos 1 estado piloto (`--uf=GO`, 2008–2026) gerando pacotes `.json.gz` válidos e importando em segundos no SQLite; workflow `.github/workflows/atualizar-cub-mensal.yml` válido e pronto para rodar na Release `dados-cub`.

---

## ETAPA 10 (`v1.2.0`) — Dashboard Interativo `Histórico CUB & Materiais` (`/cub-historico`) 📈

> **Objetivo:** Criar uma página completa e interativa de inteligência de custos da construção civil brasileira (2008–2026+), com filtros dinâmicos, **6 abas de gráficos e tabelas**, destaque especial para a **Relação Material × Mão de Obra (com detecção automática de viradas)**, análise dos **29 insumos/materiais do Lote Básico** e exportação para Excel e PDF.

### 10.1 Backend Analítico (`backend/routes/cubHistorico.js` montado em `/api/cub-historico`)
- [x] Protegido por `autenticar`, utilizando consultas indexadas rápidas em `CubValor`, `CubProjetoPadrao`, `CubInsumo` e `CubInsumoPreco`:
  - `GET /api/cub-historico/filtros`: retorna UFs disponíveis com cobertura de datas, os 19 projetos-padrão e os 29 insumos agrupados por categoria.
  - `GET /api/cub-historico/serie`: recebe `estados[]` (até 5), `projetos[]` (até 5), `desonerado` (`true` | `false` | `ambos`), `anoInicio`, `anoFim`, `granularidade` (`mensal` | `anual`) → retorna séries mensais/anuais + KPIs calculados (`cubAtual`, `variacaoPeriodoPct`, `variacao12mPct`, `cagrAnualPct`, `maiorAltaMensal`, `maiorAltaAnual`) + variações mensais/anuais para a Matriz Mês×Ano.
  - `GET /api/cub-historico/material-vs-mao-obra`: recebe `estado`, `projeto`, `desonerado`, `anoInicio`, `anoFim` (filtrando registros com `possuiComposicao = true`) → retorna série temporal enriquecida com `materiais`, `maoDeObra`, `despAdm`, `equipamentos`, `pctMaterial`, `pctMaoObra`, `diffReais`, `diffPontosPercentuais`, `vantagemRelativaPct` (quanto % o maior supera o menor, positivo quando Material > MO e negativo quando MO > Material), `razaoMatMo`, lista automática de **`viradas`** (mês/ano exato de cada cruzamento) e tabela automática de **`ciclos`** (período contínuo, líder, duração em meses, vantagem média % e pico máximo %).
  - `GET /api/cub-historico/ranking`: recebe `mes`, `ano`, `projeto`, `desonerado` → retorna todos os estados ordenados do maior para o menor `R$/m²` + variação 12m + diferença `%` em relação à Média Brasil (`BR` ou média das UFs).
  - `GET /api/cub-historico/insumos/serie`: recebe `insumos[]` (até 5), `estados[]` (até 5), `modalidade` (`PADRAO` | `SEM_ENCARGOS` | `COM_ENCARGOS` | `DESONERADO`), `anoInicio`, `anoFim` → retorna séries em `R$` e em **Índice Base 100** + ranking de inflação de todos os 29 insumos no período (`precoInicial`, `precoFinal`, `variacaoPct`, `cagrAnualPct`).
  - `GET /api/cub-historico/insumos/ranking-estadual`: recebe `insumoCodigo`, `mes`, `ano`, `modalidade` → compara o preço daquele material/serviço (ex.: saco de cimento 50kg ou hora do pedreiro) entre todos os estados.
  - `POST /api/cub-historico/reajuste`: recebe `{ valorOriginal, estado, projeto, desonerado, mesOrigem, anoOrigem, mesDestino, anoDestino }` → retorna valor corrigido, fator multiplicador, variação `%` e os dois CUBs oficiais usados na memória de cálculo.

### 10.2 Frontend — Página `Histórico CUB` (`frontend/src/pages/HistoricoCubPage.tsx` + `frontend/src/components/cub-historico/`)
- [x] **Navegação (`AppShell.tsx` + `main.tsx`):** novo item **`Histórico CUB`** (`/cub-historico`) na barra lateral, seção `Ferramentas`, logo abaixo de `Orç. Paramétrico`.
- [x] **Onboarding / Faixa de Atualização no Topo:**
  - Se ainda não houver base histórica local: exibe card amigável com botão **`Baixar Histórico CUB & Materiais (2008–Atual)`** (dispara `POST /api/cub/sincronizar-github` com barra de progresso SSE ali mesmo).
  - Se já houver base e o `cub-manifest.json` indicar meses novos: exibe faixa discreta *"Novos dados do CUB disponíveis (até MM/AAAA) — **[Atualizar agora]**"*.
- [x] **Barra de Filtros Globais (fixa no topo da página, paleta azul-petróleo):**
  - **Estados:** multi-select (1 estado principal ou comparar até 5 estados + `Média Brasil`).
  - **Projeto-Padrão ABNT:** seletor dos 19 projetos (padrão `R1-N`), com modo opcional de comparar até 4 projetos do mesmo estado.
  - **Modalidade:** `Sem Desoneração` · `Com Desoneração` · `Comparar Ambas`.
  - **Período:** atalhos rápidos (`12m` · `5 anos` · `10 anos` · `Tudo: 2008–Atual`) + seletores `Ano Início` / `Ano Fim`.
  - Botões **`Exportar Excel (.xlsx)`** e **`Imprimir / PDF`** para os dados/tabela da aba ativa.
- [x] **4 Cards KPI Dinâmicos no Topo:**
  1. `CUB Atual (R$/m²)` (com mês/ano de referência e UF)
  2. `Variação no Período (%)` + subtítulo `Últimos 12 meses (%)`
  3. `Crescimento Médio Anual (CAGR %/ano)`
  4. `Maior Alta Anual / Mensal` no período filtrado
- [x] **6 Abas Interativas (componentes modulares em `frontend/src/components/cub-historico/` usando `Recharts`):**
  1. **Aba 1 — `Evolução Histórica` (`AbaEvolucaoCub.tsx`):**
     - Gráfico de Linhas/Área comparando múltiplos estados ou múltiplos projetos-padrão.
     - Alternadores: `Mensal` / `Média Anual` / `Dezembro` e **`R$/m²`** / **`Índice Base 100`** (para comparar ritmo de crescimento percentual).
  2. **Aba 2 — `Inflação & Tabela Mês×Ano` (`AbaInflacaoMatriz.tsx`):**
     - Gráfico de Barras da variação `%` acumulada em cada ano (`2008..2026+`), destacando picos históricos.
     - **Tabela Matriz Mês × Ano (Heatmap):** linhas = Anos, colunas = `Jan..Dez` + `Acum. Ano (%)` + `Dez (R$/m²)`, com toggle entre **Valor (`R$/m²`)** e **Variação Mensal (`%`)**.
  3. **Aba 3 — `Material × Mão de Obra` (`AbaMaterialVsMaoObra.tsx` — Gráficos Especiais):**
     - **4 Mini-KPIs da Relação:** `Líder Atual (+X%)` · `Média Histórica (Material % × MO %)` · `Maior Pico de Material sobre MO` · `Maior Pico de MO sobre Material`.
     - **Gráfico A — Curvas Sobrepostas com Viradas:** linha **Material** (`#0588A6`) vs. linha **Mão de Obra** (`#d97706`), alternável entre **`% do CUB`** e **`R$/m²`**, com linhas verticais (`ReferenceLine`) marcando automaticamente cada **mês de cruzamento ("Virada")** + opção de exibir também gráfico de áreas empilhadas das 4 parcelas (Material, MO, Desp. Adm., Equipamentos).
     - **Gráfico B — Predominância / Spread (Área Bicolor na Linha Zero):** área azul-petróleo acima de zero quando **Material > Mão de Obra** e área âmbar abaixo de zero quando **Mão de Obra > Material**, com seletor de métrica:
       - `Vantagem Relativa (%)` (*"quanto % um está maior que o outro"*)
       - `Diferença (p.p.)` (*pontos percentuais de participação no CUB*)
       - `Diferença (R$/m²)`
       - `Razão (Material ÷ MO)` (equilíbrio em `1,00x`)
     - **Tooltip completo por mês:** Material (`R$/m²` e `%`), Mão de Obra (`R$/m²` e `%`), quem lidera, quantos `%` maior, diferença em `p.p.` e em `R$/m²`.
     - **Tabela Automática de "Ciclos e Viradas Históricas":** lista cada ciclo contínuo (`Início → Fim | Líder | Duração em meses | Vantagem média % | Pico máximo % e mês`).
  4. **Aba 4 — `Materiais & Insumos (29 itens)` (`AbaInsumosCub.tsx`):**
     - Filtros próprios: Categoria (`Todos`, `Materiais`, `Mão de Obra`, `Desp. Adm.`, `Equipamento`), Seletor de Insumo(s) (1 insumo em `R$` comparando até 5 estados **OU** até 5 insumos juntos em **Índice Base 100**, ex.: `Aço CA-50 × Cimento 50kg × Areia × Pedreiro`) e Modalidade de Mão de Obra (`Sem encargos — salário-hora puro` | `Com encargos` | `Desonerado`).
     - **Gráfico de Evolução de Preço** + **Ranking de Inflação dos 29 Insumos** (barras horizontais + tabela ordenável: Preço Inicial, Preço Final, Variação Total `%` e CAGR `%`) + **Matriz Mês×Ano do Insumo** + **Ranking Estadual do Insumo** (ex.: saco de cimento ou hora de pedreiro por estado).
  5. **Aba 5 — `Ranking Estadual` (`AbaRankingEstadual.tsx`):**
     - **Slider temporal (2008 → atual)** + seletor de mês para ver o ranking dos estados mudar ao longo dos anos em gráfico de barras horizontais (`R$/m²`, diferença `%` vs. Média Brasil e variação 12 meses).
  6. **Aba 6 — `Reajuste pelo CUB` (`AbaReajusteCub.tsx`):**
     - Calculadora prática (*"Quanto custaria hoje uma obra orçada em MM/AAAA?"*): informa Valor Original, Estado, Projeto-Padrão, Modalidade, Mês/Ano Origem e Destino → exibe Valor Corrigido, Variação `%`, Fator e Memória de Cálculo copiável/imprimível.

### Critérios de Aceite da Etapa 10
- Todas as 6 abas respondem em `< 200 ms` com dados de 18 anos (2008–2026) no SQLite; filtros de multi-estado, multi-projeto e multi-insumo funcionam sem erros no console.
- A aba **Material × Mão de Obra** identifica e marca corretamente os pontos de virada e a tabela de ciclos bate 100% com a série numérica.
- Exportação Excel (`.xlsx`) e impressão funcionam em todas as abas; `npx tsc --noEmit`, `npm run build` e `npm test` passam com 0 erros.

---

## ETAPA 11 (`v1.2.0`) — Modo Dark Completo (`Claro` / `Escuro` / `Seguir o Windows`) e Publicação da `v1.2.0` 🌙

> **Objetivo:** Oferecer tema escuro nativo e confortável em **todas** as telas do OrçaLivre (incluindo **Medições** da Etapa 8 e **Histórico CUB & Materiais** da Etapa 10), mantendo a paleta azul-petróleo da marca, garantindo que a folha A4 dos relatórios continue **sempre branca como papel** na pré-visualização e na impressão/PDF, e concluindo a publicação da Release **`v1.2.0`**.

### 11.1 Infraestrutura de Temas (`frontend/tailwind.config.js` + `ThemeProvider` + `AppShell.tsx`)
- [x] Ativar `darkMode: 'class'` em `frontend/tailwind.config.js`.
- [x] Criar `frontend/src/lib/theme.tsx` (`ThemeProvider` + hook `useTheme`) suportando 3 modos: **`light`** (*Claro*), **`dark`** (*Escuro*) e **`system`** (*Seguir o Windows* via `window.matchMedia('(prefers-color-scheme: dark)')`), persistindo a escolha em `localStorage` (`orcalivre_theme`) e aplicando a classe `dark` em `document.documentElement` antes da primeira pintura (script inline leve em `frontend/index.html` para evitar flash branco ao abrir no modo escuro).
- [x] Criar tokens semânticos de cor no `:root` e em `html.dark` em `AppShell.tsx` (`--bg-app`, `--bg-surface`, `--bg-subtle`, `--bg-hover`, `--border-color`, `--text-primary`, `--text-secondary`, `--text-muted`, `--input-bg`) para que todos os blocos `const CSS` alternem automaticamente.

### 11.2 Sincronização com Electron (`desktop/main.js` + `desktop/preload.js`)
- [x] Expor `setNativeTheme(mode: 'light' | 'dark' | 'system')` via `desktop/preload.js` chamando `nativeTheme.themeSource = mode` em `desktop/main.js`, para que a barra de título/menus nativos do Windows e o fundo inicial da janela acompanhem o tema escolhido (e salvar também em `desktop-settings.json` para a tela de Splash respeitar o tema já na abertura).

### 11.3 Controles na Interface
- [x] **Barra Lateral (`AppShell.tsx`):** botão discreto no rodapé da sidebar (acima do bloco da empresa) para alternar rapidamente entre **Claro** e **Escuro** em 1 clique.
- [x] **Página `Minha Conta` (`MinhaContaPage.tsx`):** card **`Aparência`** com seletor completo de 3 opções: **`Claro`** · **`Escuro`** · **`Seguir o Windows`**.

### 11.4 Varredura de Telas, Modais, Gráficos e Regra de Ouro dos Relatórios
- [x] Adaptar **todas** as páginas e modais (`Dashboard`, `OrcamentosPage`, `OrcamentoPage`, `Clientes`, `Cronograma`, `CalculadoraCubPage`, `HistoricoCubPage`, `MedicoesPage`, `Sinapi`, `BasePropria`, `Relatorios` [somente a casca/listagem], `AdminCub`, `AdminSinapiImport`, `BackupPage`, `MinhaContaPage`, `LoginPage`, `CadastroPage`), eliminando cores claras fixas (`bg-white`, `#ffffff`, `#f8fafc`, `#0f172a`) onde devem usar tokens semânticos / classes `dark:*`.
- [x] **Inputs, Selects, Tabelas e Modais:** garantir contraste adequado (texto claro em fundo escuro `#0f172a` / `#1e293b`, bordas `#334155`, foco em `#36adc6`) e `<option>` de selects legíveis no Windows.
- [x] **Gráficos, Heatmaps e Gantt (`Cronograma.tsx`, `Dashboard.tsx` e `HistoricoCubPage.tsx`):** adaptar cores de grade, eixos, legendas, tooltips do **Recharts** (Curva S e gráficos do Histórico CUB/Insumos), heatmap da Matriz Mês×Ano e barras do Gantt para leitura confortável no modo escuro.
- [x] **REGRA DE OURO — Folha A4 dos Relatórios sempre branca:** isolar o container da folha imprimível dos relatórios (`RelatorioAnaliticoView`, `ResumoPorCapituloView`, `CurvaAbcView`, `CurvaAbcMateriaisView`, `MaterialVsMaoDeObraView`, `ComposicoesAbertasView`, `CronogramaFisicoFinanceiroView` e `BoletimMedicaoView`) em uma classe fixa clara (`.relatorio-papel-a4`), garantindo que a pré-visualização e o `@media print` permaneçam **100% fundo branco e texto escuro** mesmo com o app no Modo Dark.

### 11.5 Validação Final e Publicação da `v1.2.0`
- [x] Alternar entre `Claro`, `Escuro` e `Seguir o Windows` funciona instantaneamente em todas as telas sem recarregar, sem flash branco ao reabrir e sem nenhum texto/input/select ilegível; folha A4 dos relatórios sempre branca.
- [x] Rodar `npm test` (`backend/` e `importers/`), `npx tsc --noEmit` e `npm run build` (`frontend/`).
- [x] Atualizar versão para `1.2.0` em `frontend/package.json`, `backend/package.json` e `desktop/package.json`.
- [x] Testar instalador `OrcaLivre-Setup-1.2.0.exe` sobre um banco existente da `v1.1.0` (upgrade limpo com auto-migração das novas tabelas `medicoes`, `cub_insumos` e `cub_insumo_precos`), fazer merge na `main`, criar tag `v1.2.0` e `git push origin main --tags`.

---

## PÓS-RELEASE `v1.2.0` — Base Nacional CUB (`dados-cub`), Correções de Parsers e Automação de Releases

> **Objetivo:** Publicar a base histórica nacional completa (`2008–2026`) exigida pelo botão **Baixar Histórico CUB & Materiais (2008–Atual)** na `v1.2.0`, corrigir compatibilidade de parsers para todos os estados e automatizar notas claras em todas as Releases do GitHub.

### Correções nos Parsers CUB e Flag no Scraper (commit `202a700`)
- [x] **`importers/lib/cubPdfConverter.js`, `importers/lib/cubInsumosPdfConverter.js` e `backend/src/services/cubParser.js`:**
  - Suporte aos cabeçalhos regionais/compostos de `PB` (*Sinduscon-João Pessoa*), `PI` (*Sinduscon-Teresina*), `RJ` (*Sinduscon-Rio*) e `SC` (*Sinduscon Grande Florianópolis-SC*, incluindo a linha de vigência `CUB/m² dados de ..., para ser usado em ...`).
  - Suporte ao código de item isolado na linha (ex.: `'10'`) nos PDFs *"Relatório 1 - Preços médios"* (`BA`, `PE` e `SC`).
- [x] **`importers/cub-historico-scraper.js`:** adicionada flag opcional `--limite-disjuntor=<0..1>` (padrão mantido em `0.30` fail-closed para o robô mensal; `1` na carga inicial por UF mantendo as Travas 1–5 ativas por tabela).
- [x] **`importers/tests/etapa9Integridade.test.js`:** adicionados testes unitários cobrindo `PB`, `PI`, `RJ`, `SC` e item `10` isolado (`21/21` testes passando em `importers/`).
- [x] **Regra operacional registrada:** `www.cub.org.br` possui *race condition* no servidor em requisições POST simultâneas (mistura PDFs entre estados — ex.: `MG`/`MA`/`PA` receberam `MT`). **Toda coleta contra `www.cub.org.br` deve ser estritamente sequencial (1 requisição por vez).**

### Coleta Nacional Completa e Publicação da Release `dados-cub`
- [x] Coleta sequencial de `2008-01` a `2026-12` cobrindo **22 UFs** com dados (`6.548` tabelas CUB em `1,53 MB` + `3.670` tabelas dos 29 insumos em `263 KB`, 41 arquivos no total; `RO` não possui publicações na CBIC).
- [x] Reprocessamento das 2 falhas transitórias de rede (`MT 2025-12` e `PA 2010-02`) e auditoria completa de schema (`validarManifestoCub`, `validarPacoteCub`, `validarPacoteCubInsumos`) + `sha256` / `tamanhoBytes` nos 40 arquivos `.json.gz` (0 erros).
- [x] Publicação da Release fixa [`dados-cub`](https://github.com/joaopaulo-rds/orcalivre/releases/tag/dados-cub) com `--latest=false` (preservando `v1.2.0` como `Latest`) e verificação end-to-end ao vivo via `buscarManifestoCubGithub` + `baixarArquivoGithub` + validação SHA-256.

### `CHANGELOG.md`, Notas das Releases e Automação (commit `a7cc85d`)
- [x] Criado `CHANGELOG.md` na raiz do repositório documentando `v1.0.0`, `v1.1.0` e `v1.2.0` em português.
- [x] Atualizados os títulos e descrições das 4 Releases no GitHub (`v1.0.0`, `v1.1.0`, `v1.2.0` e guia didático 1-clique na `dados-cub` esclarecendo que o usuário **não precisa** baixar os 41 arquivos manualmente).
- [x] Atualizado `.github/workflows/release.yml` (`fetch-depth: 0` + extração automática da seção correspondente do `CHANGELOG.md` com fallback automático por commits via `body_path: release_notes.md`) e o texto padrão de criação em `.github/workflows/atualizar-cub-mensal.yml`.

---

## ETAPA 12 (`v1.2.1`) — Padronização do Modo Dark no `Histórico CUB` e Varredura Geral de Contraste 🌙🔧

> **Objetivo:** Alinhar 100% do Modo Dark da página **Histórico CUB & Materiais** (`/cub-historico`) ao padrão visual oficial das demais páginas do OrçaLivre, corrigir o banner de erro ilegível e eliminar todos os textos ilegíveis, cores fixas hardcoded e alertas de baixo contraste encontrados na varredura completa do aplicativo no Modo Dark.

### 12.1 Padronização Completa do Modo Dark em `Histórico CUB & Materiais`
- [x] **Corrigir fundo claro travado na página (`frontend/src/pages/HistoricoCubPage.tsx:311`):**
  - Substituir `bg-slate-100` (sem classe `dark:`) no container raiz (`<div className="flex flex-col flex-1 min-h-full bg-slate-100">`) por `bg-[var(--bg-app)]` (ou `bg-slate-100 dark:bg-[#0b1120]`), eliminando o fundo cinza-claro que ficava atrás dos cards escuros no Modo Dark.
- [x] **Alinhar superfícies, bordas e cards ao padrão oficial de tokens (`index.css`) em toda a página e nas 6 abas:**
  - Arquivos: `frontend/src/pages/HistoricoCubPage.tsx` e todos os subcomponentes em `frontend/src/components/cub-historico/` (`AbaEvolucaoCub.tsx`, `AbaInflacaoMatriz.tsx`, `AbaMaterialVsMaoObra.tsx`, `AbaInsumosCub.tsx`, `AbaRankingEstadual.tsx`, `AbaReajusteCub.tsx`).
  - Trocar as superfícies destoantes (`dark:bg-slate-900` `#0f172a` / `dark:border-slate-700`) pelos **tokens semânticos oficiais** usados nas outras páginas (`bg-[var(--bg-surface)]` `#111827`, `bg-[var(--bg-subtle)]` `#162032`, `bg-[var(--bg-elevated)]` `#1e293b`, `border-[var(--border-color)]` `#243044`, `text-[var(--text-primary)]`, `text-[var(--text-secondary)]`, `text-[var(--text-muted)]`), incluindo o card de onboarding, barra de filtros, dropdown de estados, KPIs, abas, tabelas e botões secundários.
- [x] **Corrigir banner de erro ilegível (`HistoricoCubPage.tsx:386` e `AbaReajusteCub.tsx:240`):**
  - Substituir `bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400` por estilo de alto contraste baseado nos tokens `--red-bg`, `--red-border` e `--red-text` (ou fundo escuro opaco + texto claro `#fecaca` / `dark:text-red-200` no Modo Dark), garantindo leitura imediata e nítida.
- [x] **Ajustar cor de série escura em gráficos (`frontend/src/components/cub-historico/cubHistoricoUtils.ts:25`):**
  - Na paleta `CORES_SERIES`, a 4ª cor (`#025a6e`) fica muito escura sobre fundo dark `#111827`; adaptar para uma tonalidade mais luminosa no Modo Dark (ex.: `#36adc6` / `#22d3ee`) mantendo contraste alto nas curvas multi-estado/multi-insumo.

### 12.2 Correção Global dos Tokens de Alerta/Erro no Modo Dark (`frontend/src/index.css`)
- [x] Reforçar o contraste dos tokens semânticos de alerta em `html.dark` (`--red-bg`, `--red-text`, `--red-border`, `--amber-*`, `--green-*`):
  - Elevar `--red-bg` para fundo mais legível (ex.: `rgba(153, 27, 27, 0.42)` ou `#3b1116`) e `--red-text` de `#f87171` para `#fecaca` (contraste WCAG AA/AAA garantido sobre fundo escuro).
  - Conferir que todos os banners/alertas de erro, sucesso e aviso do app usem contraste alto tanto no Claro quanto no Escuro.

### 12.3 Varredura Completa nas Demais Páginas — Correção de Textos Ilegíveis e Cores Hardcoded
- [x] **`frontend/src/pages/MedicoesPage.tsx` (textos pretos invisíveis no Modo Dark):**
  - `L676`: `"Nenhum orçamento cadastrado"` (`color: '#0f172a'`) → usar `var(--text-primary)` (e `L677` `#64748b` → `var(--text-muted)`).
  - `L693`: `"Nenhuma medição registrada para esta obra"` (`color: '#0f172a'`) → usar `var(--text-primary)`.
  - `L1059`: texto do modal de confirmação de exclusão (`color: '#334155'`) → usar `var(--text-secondary)`.
  - `L838`: botão Excluir (`color: '#dc2626'`) → usar `var(--red-text)`.
- [x] **`frontend/src/pages/OrcamentosPage.tsx` (modal ilegível e alerta claro vazando no Modo Dark):**
  - `L825`: texto do modal de confirmação de exclusão de estimativa CUB (`color: '#334155'`) → usar `var(--text-secondary)`.
  - `L570`: banner de erro com `background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626'` hardcoded → migrar para `var(--red-bg)`, `var(--red-border)` e `var(--red-text)`.
  - `L298`: alerta `dark:bg-red-950/40 dark:text-red-400` → reforçar contraste usando tokens `--red-*` (ou `dark:bg-red-950/80 dark:text-red-200`).
- [x] **`frontend/src/pages/OrcamentoPage.tsx` (textos escuros, badge claro e botão azul hardcoded):**
  - `L1300–1301`: rodapé do modal de edição de item (`borderTop: '1px solid #e2e8f0'`, `color: '#475569'`) → usar `var(--border-color)` e `var(--text-secondary)`.
  - `L1305`: erro inline (`color: '#dc2626'`) → usar `var(--red-text)`.
  - `L2224`: estado `"Orçamento vazio"` (`color: '#475569'`) → usar `var(--text-secondary)`.
  - `L2184–2185`: botão de preview de atualização SINAPI (`background: '#eff6ff', color: '#1d4ed8'`) → migrar para `var(--bg-brand-soft)` e `var(--text-brand-strong)`.
  - `L2265`: badge `PRÓPRIA` (`background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0'`) → migrar para `var(--green-bg)`, `var(--green-text)` e `var(--green-border)`.
- [x] **`frontend/src/pages/Cronograma.tsx` (blocos claros vazando nos modais em Modo Dark):**
  - `L1242` e `L1447`: caixas com `background: '#e8f7fa', border: '1px solid #d0eef4'` hardcoded → migrar para `var(--bg-brand-soft)` e `var(--info-border)`, revisando contraste dos textos internos.
- [x] **`frontend/src/pages/BasePropria.tsx` e `frontend/src/components/orcamento/ModalImportarOrcamento.tsx`:**
  - `BasePropria.tsx:513` e `ModalImportarOrcamento.tsx:387`: `color: '#dc2626'` hardcoded → usar `var(--red-text)`.
- [x] **Revisão de textos apagados (`dark:text-slate-500` / `dark:text-slate-600`) e alertas translúcidos de erro (`dark:bg-red-950/40 dark:text-red-400`) em páginas Tailwind:**
  - `frontend/src/pages/AdminConvitesPage.tsx` (`L37, L38, L208, L315, L359`): reforçar contraste de alertas/badges de erro (`dark:text-red-200` / `dark:text-red-300`) e textos apagados (`dark:text-slate-400`).
  - `frontend/src/pages/AdminCub.tsx` (`L170, L465, L613, L833, L1054`), `frontend/src/pages/CalculadoraCubPage.tsx` (`L76, L90`), `frontend/src/components/calculadora/` (`EtapaCliente.tsx`, `EtapaDimensoes.tsx`, `EtapaProjetoPadrao.tsx`, `EtapaResultado.tsx`) e `frontend/src/pages/Sinapi.tsx` (`L170, L171, L179, L331`): elevar textos de apoio/dicas/estados inativos de `dark:text-slate-500`/`dark:text-slate-600` para no mínimo `dark:text-slate-400` (`#94a3b8`) garantindo contraste confortável.
  - Conferência visual rápida em **todas as 17 telas + modais** no Modo Dark (e confirmar que `.relatorio-papel-a4` permanece 100% branco nos relatórios).

### 12.4 Critérios de Aceite e Publicação da `v1.2.1`
- [x] No Modo Dark, `HistoricoCubPage` tem exatamente o mesmo fundo (`#0b1120`), cards (`#111827`), bordas (`#243044`) e tipografia das demais páginas, e qualquer mensagem de erro fica perfeitamente nítida.
- [x] Nenhum texto preto/escuro hardcoded sobre fundo escuro em `MedicoesPage`, `OrcamentosPage`, `OrcamentoPage`, `Cronograma`, `BasePropria`, `AdminCub`, `AdminConvitesPage`, `CalculadoraCubPage` ou `Sinapi`.
- [x] `npx tsc --noEmit`, `npm run build` (`frontend/`) e `npm test` (`backend/` e `importers/`) com 0 erros; atualizar `CHANGELOG.md` (`[1.2.1]`), atualizar `"version": "1.2.1"` nos `package.json`, criar tag `v1.2.1` e publicar.

---

## ETAPA 13 (`v1.3.0`) — Integração com IAs via Servidor MCP Local (Criar Orçamentos por Conversa) 🤖

> **Objetivo:** Permitir que o usuário conecte o **OrçaLivre** à IA que já utiliza (**Claude Desktop, Antigravity, Cursor, VS Code Copilot, ChatGPT/clientes MCP**) com **custo R\$ 0 para o projeto** e **privacidade 100% local**, possibilitando criar orçamentos completos, pesquisar composições SINAPI/Base Própria, gerar cronogramas e analisar Curva ABC e Histórico CUB por conversa — vendo tudo atualizar **ao vivo na tela do OrçaLivre** sem precisar sair da página nem apertar F5.

### 13.1 Camada Compartilhada de Domínio + SQLite WAL (`backend/`)
- [x] **Habilitar SQLite WAL Mode (`backend/lib/prisma.js`):** no modo SQLite, garantir `PRAGMA journal_mode = WAL;` e `PRAGMA busy_timeout = 5000;` na inicialização, permitindo leitura e escrita concorrentes seguras quando o servidor MCP e a janela do OrçaLivre estiverem abertos ao mesmo tempo.
- [x] **Extrair / compartilhar serviços de domínio (`backend/services/`):** reutilizar a mesma lógica de negócio das rotas Express sem duplicar regras (criação de orçamento com numeração sequencial `AAAA-NNNN` e estrutura `PCI Caixa` / `Livre`, inserção de itens respeitando rigorosamente a árvore `Nível 1 Capítulo → Nível 2 Grupo → Nível 3 Item` + `recalcularTotais`, busca SINAPI com fallback SP, cálculo de BDI TCU, criação de composição `BP-XXXX`, geração automática de cronograma, Curva ABC e consultas de Histórico CUB/Insumos).

### 13.2 Servidor MCP Oficial (`mcp-server/` usando `@modelcontextprotocol/sdk`, transporte `stdio`)
- [x] **Execução sem precisar instalar Node.js no PC do usuário (Modo Desktop):**
  - Empacotar `mcp-server/` dentro de `extraResources` em `desktop/electron-builder.yml` e `desktop/scripts/prepare.js`.
  - No Windows/Desktop, o comando MCP gerado para os clientes de IA invoca o próprio `OrçaLivre.exe` com variável de ambiente `ELECTRON_RUN_AS_NODE=1` apontando para `resources/mcp-server/index.js` — **zero dependência de Node.js instalado no computador do usuário!**
  - **Modo Desktop (padrão):** detecta automaticamente `%APPDATA%\OrcaLivre\orcalivre.db` (ou `ORCALIVRE_DB_PATH`). Funciona mesmo quando o aplicativo OrçaLivre está fechado.
  - **Modo Servidor (opcional):** aceita `ORCALIVRE_API_URL` + `ORCALIVRE_API_TOKEN` para operar sobre uma instância Docker/PostgreSQL multi-tenant autenticada.
- [x] **Catálogo de Tools de Alto Nível (nunca SQL cru!) — 19 ferramentas validadas:**
  - **Leitura & Análise (sempre disponíveis):**
    - `listar_clientes` / `buscar_clientes`
    - `listar_orcamentos` (com filtro por cliente/status) e `obter_orcamento` (retorna metadados, BDI, capítulos, itens e totais)
    - `buscar_sinapi` (busca composições e insumos por palavras-chave, UF, desoneração e filtro "não contém")
    - `detalhar_composicao_sinapi` (composição analítica com fallback SP)
    - `listar_base_propria` / `detalhar_base_propria`
    - `obter_curva_abc_e_resumo` (Curva ABC do orçamento, Curva ABC dos materiais, Material × Mão de Obra)
    - `consultar_historico_cub` (evolução, composição Material × MO e ranking estadual)
    - `consultar_historico_insumos_cub` (série histórica e inflação dos 29 insumos do Lote Básico NBR 12721)
  - **Criação & Edição Validada (desativadas quando `ORCALIVRE_MCP_READONLY=true`):**
    - `criar_cliente`
    - `criar_orcamento` (`PCI Caixa` ou `Livre`, UF, desoneração, área m², endereço, BDI simples ou TCU)
    - `adicionar_capitulo`
    - `adicionar_itens_em_lote` *(essencial para a IA inserir dezenas de serviços em poucas chamadas, resolvendo automaticamente o preço oficial da UF/desoneração no SINAPI ou na Base Própria, criando/reaproveitando o grupo nível 2 e recalculando totais em transação)*
    - `atualizar_item_orcamento` (quantidade, descrição ou preço manual)
    - `remover_item_orcamento` (apenas item individual, com recálculo automático)
    - `atualizar_bdi_orcamento` (percentual simples ou fórmula TCU completa com `bdiDetalhesJson`)
    - `criar_composicao_base_propria` (com código `BP-XXXX` automático e lista de insumos/coeficientes)
    - `gerar_cronograma_automatico` (com data de início e jornada diária)
- [x] **Travas de Segurança e Regras Embutidas (MCP Instructions / Prompts):**
  - **Proibição de exclusões destrutivas em massa:** o servidor MCP **NUNCA** expõe `excluir_orcamento`, `excluir_cliente`, `excluir_medicao` nem `restaurar_backup`.
  - **Modo Somente Leitura (`ORCALIVRE_MCP_READONLY=true`):** bloqueia qualquer tool de escrita quando o usuário quiser usar a IA apenas para análises.
  - **Regras embutidas nas instruções/descriptions das tools:** orientam a IA a **sempre pesquisar códigos reais via `buscar_sinapi` ou `listar_base_propria` antes de chamar `adicionar_itens_em_lote`**, proibindo inventar códigos SINAPI ou preços fictícios sem avisar explicitamente o usuário (e marcando como `MANUAL` caso o usuário peça preço estimado).

### 13.3 Atualização Automática em Tempo Real na Tela (Live Sync — Sem Apertar F5!)
- [x] **Sinalização leve MCP → Backend → Frontend:**
  - Sempre que uma tool de escrita do MCP concluir uma operação no SQLite, grava um arquivo-sinal minúsculo `%APPDATA%\OrcaLivre\.mcp-sync.json` com `{ timestamp, entidade, orcamentoId, acao, resumo }`.
  - Em `backend/server.js` (modo Desktop): observar mudanças em `.mcp-sync.json` (com `fs.watch` + debounce de 150ms) e emitir eventos via **SSE** em `GET /api/config/eventos-sync`.
  - No Frontend (hook global `useMcpLiveSync` montado no `AppShell.tsx` / `OrcamentoPage.tsx`): escuta o `EventSource`, invalida automaticamente as queries do React Query afetadas (`['orcamentos']`, `['orcamento', id]`, `['clientes']`, `['base-propria']`, `['cronograma']`, `['dashboard']`) e exibe um toast discreto (*"Orçamento atualizado via IA (MCP)"*).
  - Manter também `refetchOnWindowFocus: true` nas queries principais como segunda camada caso o usuário esteja alternando entre janelas.

### 13.4 Tela de Configuração 1-Clique no OrçaLivre (`MinhaContaPage.tsx` + `desktop/preload.js`)
- [x] Novo card/seção **`Integração com IAs (MCP)`** em **Minha Conta** (no modo Desktop):
  - Explicação clara em português simples de como conectar ao **Claude Desktop**, **Antigravity**, **Cursor** e **VS Code**.
  - Switch **`Permitir que a IA crie e edite orçamentos`** vs **`Modo somente leitura (apenas consultas e análises)`** (salvo em `desktop-settings.json` e refletido automaticamente no JSON de configuração).
  - Visualizador do JSON pronto já preenchido com o caminho real do executável e do `mcp-server/index.js` no PC do usuário + botão **`Copiar configuração MCP`**.
  - Botão **`Configurar automaticamente no Claude Desktop`** (via IPC seguro em `desktop/main.js` + `preload.js`): lê/cria `%APPDATA%\Claude\claude_desktop_config.json`, faz backup `.bak` do arquivo anterior se existir e adiciona/atualiza apenas a chave `mcpServers.orcalivre` sem alterar nenhum outro servidor MCP configurado pelo usuário.
  - Botão **`Testar conexão MCP`** (executa um handshake rápido `initialize` + `tools/list` para confirmar que está 100% operacional).

### 13.5 Documentação no GitHub (`README.md`, `CHANGELOG.md` e Release `v1.3.0`)
- [x] **Nova seção no `README.md`:** *"🤖 Integração com IAs via MCP (Crie Orçamentos por Conversa)"*, explicando o funcionamento 100% local e gratuito, o passo a passo de configuração em 1 clique, as travas de segurança e **exemplos prontos de comandos em português para o usuário copiar e testar**:
  - *"Crie um orçamento para o cliente João Silva, casa térrea de 120 m² em GO, estrutura PCI Caixa, sem desoneração e BDI TCU padrão."*
  - *"Pesquise na base SINAPI serviços de fundação em estaca escavada e alvenaria de bloco cerâmico 9×19×19, e adicione com as quantidades X e Y nos capítulos certos."*
  - *"Monte uma composição própria na minha Base Própria para muro de arrimo usando esses insumos do SINAPI e insira no orçamento."*
  - *"Gere o cronograma automático começando em 01/03/2027 e me diga qual é o mês de maior desembolso."*
  - *"Analise a Curva ABC de Materiais deste orçamento e me diga os 5 insumos que mais pesam no custo, comparando com a inflação deles no Histórico CUB."*
- [x] **Atualizar `CHANGELOG.md` (`[1.3.0]`):** incluir descrição didática + os mesmos exemplos de uso para que `.github/workflows/release.yml` publique automaticamente essas notas completas na **Release `v1.3.0` do GitHub**.

### 13.6 Critérios de Aceite e Publicação da `v1.3.0`
- [x] Testes automatizados do `mcp-server/` validando handshake MCP (`tools/list`), fluxo completo de criar cliente → criar orçamento PCI → buscar SINAPI → `adicionar_itens_em_lote` → atualizar BDI TCU → gerar cronograma → consultar Curva ABC e Histórico CUB, além de validar que `ORCALIVRE_MCP_READONLY=true` bloqueia escritas e que nenhuma tool destrutiva de orçamento/cliente existe.
- [x] Teste real no Windows com o aplicativo aberto lado a lado: executar escrita via MCP e confirmar atualização **ao vivo** na tela do OrçaLivre sem recarregar manualmente.
- [x] `npx tsc --noEmit`, `npm run build`, `npm test` (`backend/`, `importers/` e `mcp-server/`) com 0 erros; empacotar e validar `OrcaLivre-Setup-1.3.0.exe` (incluindo botão `Configurar automaticamente no Claude Desktop`), atualizar `CHANGELOG.md` e `README.md`, atualizar `"version": "1.3.0"`, criar tag `v1.3.0` e publicar.

---

## ETAPA 14 (`v1.3.1`) — PDFs Sem Borda Preta, Nomes Automáticos, Folhas `A4/A3/A2/A1` (Retrato) e Impressão Própria do `Cronograma` 🖨️

> **Objetivo:** Eliminar a borda preta grossa gerada ao imprimir/salvar PDFs (especialmente a partir do Modo Dark), reduzir margens ao mínimo em branco para economizar tinta, sugerir nomes automáticos padronizados por cliente/relatório (evitando sobrescritas), suportar formatos grandes em **modo Retrato** (`A3`/`A2` no Cronograma Físico-Financeiro e `A4`/`A3`/`A2`/`A1` no Cronograma) e aprimorar a página `Cronograma` com `Expandir tudo` / `Recolher tudo` e impressão própria clean e econômica.

### 14.1 Fim da Borda Preta Grossa e Margens Mínimas Brancas em Todos os PDFs
- [x] **Reset completo de fundo/tokens em `@media print` (`frontend/src/index.css`, `relatorioStyles.ts`, `HistoricoCubPage.tsx`, `Cronograma.tsx`, `BoletimMedicaoView.tsx`):**
  - **Causa raiz identificada:** ao imprimir com o Modo Dark ativo (`html.dark`), containers externos (`.app`, `.main`, `.rpt-print-root`, `.rpt-scroll-container`) mantinham `background: var(--bg-app)` (`#0b1120` quase preto) enquanto `@media print` só limpava `html` e `body`, pintando uma moldura preta grossa ao redor da folha branca (além de deixar bordas escuras pesadas nos cards do *Histórico CUB* e inflar o tamanho do PDF).
  - Forçar em `@media print`:
    - Resetar **todas** as variáveis de tema (`--bg-app: #ffffff`, `--bg-surface: #ffffff`, `--bg-elevated: #ffffff`, `--bg-subtle: #f8fafc`, `--border-color: #e2e8f0`, `--border-strong: #cbd5e1`, `--text-primary: #0f172a`, `--text-secondary: #334155`, `--text-muted: #64748b`) dentro de `@media print` tanto para `:root` quanto para `html.dark`.
    - Forçar `background: #ffffff !important; background-color: #ffffff !important; box-shadow: none !important; border: none !important;` em `html`, `body`, `.app`, `.main`, `.rpt-print-root`, `.rpt-scroll-container` e `.rpt-wrap`.
    - No `HistoricoCubPage.tsx`, suavizar bordas de cards/tabelas em `@media print` para cinza bem leve (`#cbd5e1` / `#e2e8f0`, sem bordas pretas pesadas) e fundo 100% branco.
  - **Margens mínimas brancas:** reduzir `@page { margin: 6mm; }` (e remover paddings externos redundantes em `@media print`), garantindo máximo aproveitamento do papel e **zero tinta desperdiçada nas bordas**.

### 14.2 Nome Automático de PDF (`Cliente-NomeDoRelatorio.pdf`) + Exportação Nativa `A4/A3/A2/A1` no Electron
- [x] **Helper centralizado de nomenclatura (`frontend/src/lib/pdfPrint.ts`):**
  - Sanitizar nome do cliente (remover acentos, espaços extras e caracteres inválidos no Windows `/\:*?"<>|`, formato limpo em PascalCase sem espaços como nos exemplos aprovados) e montar `<Cliente>-<NomeDoRelatorio>` (fallback para `<NomeOrcamento>-<NomeDoRelatorio>` caso o orçamento não tenha cliente vinculado):
    - Orçamento Analítico: `JoaoPaulo-OrcamentoAnalitico`
    - Resumo por Capítulo: `JoaoPaulo-ResumoPorCapitulo`
    - Curva ABC do Orçamento: `JoaoPaulo-CurvaABC`
    - Curva ABC dos Materiais: `JoaoPaulo-CurvaABCMateriais`
    - Material × Mão de Obra: `JoaoPaulo-MaterialxMaodeObra`
    - Composições Abertas: `JoaoPaulo-ComposicoesAbertas`
    - Cronograma Físico-Financeiro: `JoaoPaulo-CronogramaFisicoFinanceiro`
    - Cronograma (WBS + Gantt): `JoaoPaulo-Cronograma`
    - Dashboard Executivo: `JoaoPaulo-Dashboard`
    - Boletim de Medição: `JoaoPaulo-BoletimMedicao1` (com nº da medição)
    - Histórico CUB (sem cliente): `HistoricoCUB-<UF>-<Aba>` (ex.: `HistoricoCUB-GO-InflacaoMesAno`, `HistoricoCUB-GO-MaterialxMaodeObra`)
- [x] **Exportação PDF nativa via Electron IPC (`desktop/main.js` + `desktop/preload.js`) + fallback navegador:**
  - Expor `exportarPdfPagina({ nomeArquivo, formato: 'A4' | 'A3' | 'A2' | 'A1', orientacao: 'portrait' | 'landscape' })` no `window.orcalivreDesktop`.
  - No `desktop/main.js`: usar `webContents.printToPDF()` com **dimensões ISO exatas em polegadas** no modo **Retrato (Portrait)** por padrão (`A4`: 8.27×11.69 in / 210×297 mm, `A3`: 11.69×16.54 in / 297×420 mm, `A2`: 16.54×23.39 in / 420×594 mm, `A1`: 23.39×33.11 in / 594×841 mm) e margens mínimas (~6 mm = `0.24` in), abrindo `dialog.showSaveDialog` **já preenchido com `<nomeArquivo>.pdf`** — permitindo gerar PDFs vetoriais verdadeiros em **`A3`, `A2` e `A1`** em qualquer PC Windows **mesmo sem driver de plotter instalado!**
  - **Fallback no navegador (Modo Servidor / `window.print()`):** atualizar temporariamente `document.title = nomeArquivo` e injetar `<style id="ol-dynamic-page-size">@page { size: <largura>mm <altura>mm; margin: 6mm; }</style>` antes de chamar `window.print()`, restaurando o título original no evento `afterprint`.
  - **Limpeza de tamanho do PDF:** garantir que a exportação não rasterize sombras ou fundos desnecessários (corrigindo também o caso de PDFs inflados como *Composições Abertas*).

### 14.3 Relatório `Cronograma Físico-Financeiro` — Seleção de Folha `A4`, `A3` e `A2` (Modo Retrato)
- [x] **Arquivo:** `frontend/src/components/relatorios/CronogramaFisicoFinanceiroView.tsx` (e barra superior de `Relatorios.tsx`):
  - Adicionar seletor discreto de tamanho de papel na barra superior do relatório: **`A4` (padrão) · `A3` · `A2`**, configurado em **modo Retrato (Portrait)** para que todos os capítulos e o cronograma inteiro caibam confortavelmente em **uma única folha** com excelente legibilidade.
  - Ajustar tipografia/padding/escala de tabela proporcionalmente ao tamanho escolhido (`A4`, `A3` ou `A2`) no `@media print` / `printToPDF` e garantir quebra limpa sem borda preta.

### 14.4 Página `Cronograma` (`/cronograma`) — `Expandir tudo` / `Recolher tudo` e Impressão Própria (`A4/A3/A2/A1` Retrato, Econômica)
- [x] **Botões `Expandir tudo` e `Recolher tudo` (`frontend/src/pages/Cronograma.tsx`):**
  - Adicionar os botões **`Expandir tudo`** e **`Recolher tudo`** (no mesmo padrão visual usado em *Composições Abertas*) na barra de controles da página `Cronograma`, atualizando simultaneamente `colapsadosTabela` e `colapsadosGantt` (limpa o `Set` para expandir tudo; preenche com todos os `idsGrupos` para recolher tudo).
- [x] **Corrigir o botão `PDF / Imprimir` em `Cronograma.tsx` (imprimir o PRÓPRIO Cronograma, não redirecionar para o Físico-Financeiro):**
  - Remover o redirecionamento do botão `PDF / Imprimir` para `CronogramaFisicoFinanceiroView` (o *Cronograma Físico-Financeiro* continua no seu lugar em **Relatórios**).
  - Ao clicar em **`PDF / Imprimir`** na página `Cronograma`, abrir um modal compacto de configuração (cabeçalho azul-petróleo padrão) com:
    - **Tamanho da folha (sempre em modo Retrato):** **`A4` · `A3` · `A2` · `A1`** (permitindo imprimir o cronograma inteiro em uma única folha grande com ótimo tamanho de leitura).
    - **Estado dos capítulos:** opção *"Expandir todos os capítulos na impressão"* (marcado por padrão) ou *"Manter como está na tela"*.
    - **Incluir Curva S abaixo do Cronograma:** checkbox opcional **desligado por padrão** (imprime **Planilha WBS + Gráfico de Gantt** por padrão).
    - Botões **`Salvar PDF`** (usando `exportarPdfPagina` com nome automático `<Cliente>-Cronograma.pdf`) e **`Imprimir`** (impressora física).
- [x] **Layout de Impressão Próprio do Cronograma — Modo Econômico de Tinta (Clean):**
  - Criar view/estilo de impressão dedicado (`frontend/src/components/cronograma/CronogramaPrintView.tsx` ou seção `@media print` limpa em `Cronograma.tsx`):
    - **Fundo 100% branco**, margens mínimas brancas (`6mm`), zero borda preta e cabeçalho white-label (`RelatorioCabecalhoClean` com logo, empresa, CNPJ/CPF e CREA/CAU + dados do orçamento/prazo).
    - **Planilha WBS econômica:** texto escuro (`#0f172a`), linhas divisórias bem finas cinza claro (`#cbd5e1`), faixas de capítulo em cinza muito suave (`#f1f5f9`, sem blocos coloridos pesados).
    - **Gráfico de Gantt econômico (nada de print colorido da tela!):** grade de datas bem leve (`#e2e8f0`), barras de capítulo em **contorno grafite fino / preenchimento quase branco ou cinza bem claro (`#e2e8f0`)** e barras de serviço em **cinza bem suave com borda fina (`#94a3b8` / `#475569`)** + indicação discreta do `% concluído`, garantindo altíssima legibilidade em impressora preto-e-branco ou colorida com **mínimo consumo de tinta**.
    - Quando o usuário marcar o checkbox opcional de **Curva S**, renderizar também em fundo branco limpo com linhas finas nítidas e sem áreas preenchidas pesadas.

### 14.5 Impressão / PDF da Página `Dashboard` (`/dashboard`) — `A4`, `A3` e `A2` (Sempre em Modo Retrato)
- [x] **Arquivo:** `frontend/src/pages/Dashboard.tsx`:
  - Adicionar botão **`PDF / Imprimir`** na barra superior (`.topbar`), habilitado quando um orçamento estiver selecionado.
  - Ao clicar, abrir modal compacto (cabeçalho azul-petróleo padrão) com:
    - **Tamanho da folha (sempre em modo Retrato / Portrait):** **`A4` · `A3` · `A2`**.
    - Checkbox opcional: *"Incluir seção Composições Abertas"* (permitindo imprimir o Dashboard compacto em 1 folha A3/A2 ou completo com composições).
    - Botões **`Salvar PDF`** (usando `exportarPdfPagina` com nome automático `<Cliente>-Dashboard.pdf` ou `<NomeOrcamento>-Dashboard.pdf`) e **`Imprimir`**.
  - **Estilo `@media print` clean e econômico:** fundo 100% branco, zero borda preta (mesmo se impresso a partir do Modo Dark), margens mínimas brancas (`6mm`), cabeçalho white-label (`RelatorioCabecalhoClean` com logo, empresa, CNPJ/CPF e CREA/CAU), KPIs, cards da Curva ABC, tabela Material × Mão de Obra e tabela Curva ABC dos Materiais em tons neutros econômicos de tinta.

### 14.6 Reorganização da Barra Lateral (`FERRAMENTAS` e `DADOS`) + Breadcrumbs
- [x] **Arquivo:** `frontend/src/components/AppShell.tsx`:
  - Renomear o 1º grupo de **`PRINCIPAL`** → **`FERRAMENTAS`**, com os itens exatamente nesta ordem:
    1. `Orç. Paramétrico` (`/calculadora`)
    2. `Orçamentos` (`/orcamentos`)
    3. `Cronograma` (`/cronograma`)
    4. `Medições` (`/medicoes`)
    5. `Relatórios` (`/relatorios`)
    6. `Dashboard` (`/dashboard`)
  - Renomear o 2º grupo de **`FERRAMENTAS`** → **`DADOS`**, com os itens exatamente nesta ordem:
    1. `Clientes` (`/clientes`)
    2. `Base SINAPI` (`/sinapi`)
    3. `Base Própria` (`/base-propria`)
    4. `Histórico CUB` (`/cub-historico`)
  - Manter o 3º grupo **`ADMINISTRAÇÃO`** inalterado (`Admin CUB`, `Convites` [servidor], `Importar SINAPI`, `Backup Local` [desktop]).
- [x] **Consistência de Breadcrumbs:** atualizar os breadcrumbs no topo de todas as páginas para refletirem exatamente os novos nomes de grupo (**`Ferramentas`** e **`Dados`**) no mesmo formato (`<div className="topbar-breadcrumb"><span>Grupo</span><span>›</span></div>` + `<div className="topbar-title">...</div>`), incluindo `OrcamentosPage.tsx` (`OrçaLivre` → `Ferramentas`) e `HistoricoCubPage.tsx` (padronizar `Ferramentas /` para `Dados ›` + `.topbar-title`).

### 14.7 Performance da Página `Admin CUB` — Eliminar Travamento em "Dados Disponíveis no Banco" ⚡
- [x] **Causa raiz corrigida:** `AdminCub.tsx:1068` (`SecaoDados`) renderizava todas as ~6.548 combinações de estado/período/modalidade de uma só vez no DOM (~160.000 elementos + ~19.600 SVGs), congelando a interface ao abrir e ao sair da página.
- [x] **Backend (`backend/routes/cub.js` — `GET /api/cub/estados-disponiveis`):**
  - Adicionar suporte opcional a paginação e filtros quando `?paginado=true` for enviado: `?paginado=true&estado=&ano=&desonerado=&page=1&limit=25`, retornando `{ itens, total, page, limit, totalPages, estadosDisponiveis, anosDisponiveis }`.
  - **Compatibilidade garantida:** quando chamado sem `?paginado=true`, manter o retorno atual em array para não quebrar `frontend/src/hooks/useCub.ts` (Calculadora CUB).
- [x] **Frontend (`frontend/src/pages/AdminCub.tsx` — `SecaoDados`):**
  - Exibir **25 linhas por página** com controles de paginação (`Anterior` / `Próxima`, número da página e indicador `Mostrando 1–25 de 6.548`).
  - Adicionar **3 filtros rápidos** acima da tabela: **Estado (UF)**, **Ano** (`2008` a `2026+`) e **Modalidade** (`Todas`, `Sem desoneração`, `Com desoneração`), resetando para página 1 ao filtrar.
  - Trocar `key={i}` por chave estável `${d.estado}-${d.mesReferencia}-${d.desonerado}`.

### 14.8 Padronização de Alinhamento Centralizado + Varredura Final de Contraste (Breadcrumbs, Modais e `var(--slate-*)`)
- [x] **Padrão escolhido: conteúdo centralizado (`margin: 0 auto` / `mx-auto`)** — já usado pela maioria das telas (`Admin CUB`, `Clientes`, `Histórico CUB`, `Orç. Paramétrico`, `Admin Convites`) e muito mais equilibrado em monitores widescreen (elimina o grande espaço vazio à direita visto em `Importar SINAPI`, `Backup Local` e `Minha Conta`).
- [x] **Centralizar e uniformizar largura máxima (`maxWidth: 1024` / `max-w-5xl`, `margin: '0 auto'`) nas telas que estavam coladas à esquerda:**
  - `frontend/src/pages/AdminSinapiImport.tsx` (`L374`: adicionar `margin: '0 auto'` e ajustar `maxWidth` de `860` para `1024`).
  - `frontend/src/pages/BackupPage.tsx` (`L233`: adicionar `margin: '0 auto'` e ajustar `maxWidth` de `820` para `1024`).
  - `frontend/src/pages/MinhaContaPage.tsx` (`L359`: adicionar `margin: '0 auto'` e ajustar `maxWidth` de `960` para `1024`, revisando cards internos como `L736` para alinhar visualmente).
  - `frontend/src/pages/AdminConvitesPage.tsx` (`L168`: ajustar `max-w-4xl` para `max-w-5xl` para ter exatamente a mesma largura de `Admin CUB`, `Importar SINAPI`, `Backup Local` e `Minha Conta`).
- [x] **Corrigir contraste do texto de breadcrumb no Modo Dark em TODAS as páginas (`frontend/src/components/AppShell.tsx:283` e `frontend/src/pages/OrcamentoPage.tsx:2617`):**
  - Confirmado na varredura: **14 das 15 páginas** (todas exceto `HistoricoCubPage`) colocam o texto do grupo dentro de `<span>` (`Administração`, `Principal`, `Ferramentas`, `OrçaLivre`, `Orçamentos`), e a regra `.topbar-breadcrumb span { color: var(--border-strong); }` está duplicada em **`AppShell.tsx:283`** e **`OrcamentoPage.tsx:2617`** — deixando todos os breadcrumbs quase invisíveis no Modo Dark (`#334155` sobre `#111827`).
  - Corrigir nos **dois arquivos** para que o texto do breadcrumb use `var(--text-muted)` (`#94a3b8` no dark — bem legível, ou `var(--text-secondary)` no hover quando clicável como em `OrcamentoPage`) e apenas o separador `›` (`span:last-child`) use tom mais sutil (`var(--text-faint)`).
- [x] **Corrigir contrastes restantes em Modais e textos com variáveis fixas (`var(--slate-*)` / `var(--red-600)` que não invertem no Modo Dark):**
  - **Modais:**
    - `frontend/src/pages/Cronograma.tsx` (Modal *Gerar Cronograma* `L1604` `var(--slate-500)` → `var(--text-secondary)`; `L1623` `var(--red-600)` → `var(--red-text)`).
    - `frontend/src/pages/OrcamentoPage.tsx` (Modal *Buscar SINAPI* `L277`: `text-slate-500` → adicionar `dark:text-slate-400`).
    - `frontend/src/pages/OrcamentosPage.tsx` (`L1468`: `.required-star { color: var(--red-600); }` → `var(--red-text)`).
  - **Textos quase invisíveis fora dos modais usando `var(--slate-*)` / `var(--brand-50)` fixos:**
    - `frontend/src/pages/OrcamentoPage.tsx` (`L2041–2075`, `L2163`: nome do cliente, datas `Criado:`/`Mod.:`, endereço e `Custo/m²` na Infobar usando `var(--slate-600/700/800)` → migrar para `var(--text-primary)` / `var(--text-secondary)` / `var(--border-color)`; e chips/botões `L1943–1945`, `L2130–2132`, `L2250`, `L2429` usando `var(--brand-50/100/700)` → migrar para `var(--bg-brand-soft)`, `var(--info-border)` e `var(--text-brand-strong)`).
    - `frontend/src/pages/Cronograma.tsx` (`L635, L638, L706–739, L949, L956, L994, L1010, L1118`: títulos de estado vazio `"Cronograma de Obra"`, trilhas de progresso, rótulos e erros usando `var(--slate-*)` / `var(--red-600)` / `var(--green-600)` → migrar para tokens semânticos `--text-*`, `--border-color`, `--red-text` e `--green-text`).
    - `frontend/src/pages/MedicoesPage.tsx` (`L1219–1222`: `background: var(--slate-50); color: var(--slate-800); border: 1px solid var(--slate-200);` → migrar para `var(--bg-subtle)`, `var(--text-primary)` e `var(--border-color)`).

### 14.9 Critérios de Aceite e Publicação da `v1.3.1`
- [x] Exportar PDF de qualquer relatório, `Cronograma`, `Dashboard`, `Medições` ou `Histórico CUB` (tanto no **Modo Dark** quanto no **Modo Claro**) gera PDF **100% fundo branco, zero borda preta e margens mínimas brancas**.
- [x] Todos os PDFs já abrem a janela de salvar com o nome padronizado (`JoaoPaulo-MaterialxMaodeObra.pdf`, `JoaoPaulo-ComposicoesAbertas.pdf`, `JoaoPaulo-Cronograma.pdf`, `JoaoPaulo-Dashboard.pdf`, `HistoricoCUB-GO-InflacaoMesAno.pdf`, etc.).
- [x] `Cronograma Físico-Financeiro` e `Dashboard` geram PDFs reais em **A4, A3 e A2 (sempre Retrato)**; página `Cronograma` possui **`Expandir tudo` / `Recolher tudo`** e gera PDF próprio (WBS + Gantt econômico de tinta, Curva S opcional desligada por padrão) em **A4, A3, A2 e A1 (sempre Retrato)** cabendo em 1 folha.
- [x] Barra lateral exibe exatamente os grupos **`FERRAMENTAS`** (`Orç. Paramétrico`, `Orçamentos`, `Cronograma`, `Medições`, `Relatórios`, `Dashboard`), **`DADOS`** (`Clientes`, `Base SINAPI`, `Base Própria`, `Histórico CUB`) e **`ADMINISTRAÇÃO`**, com breadcrumbs alinhados e legíveis no Modo Dark.
- [x] Página `Admin CUB` abre e troca para qualquer outra página **instantaneamente** mesmo com 6.548+ registros no banco (paginação 25/página + filtros UF/Ano/Modalidade funcionando sem quebrar a Calculadora CUB).
- [x] Todas as telas de administração e conta (`Admin CUB`, `Importar SINAPI`, `Backup Local`, `Minha Conta` e `Admin Convites`) estão centralizadas com a mesma largura (`max-w-5xl` / `1024px`), e nenhum modal ou barra de informações exibe texto quase invisível (`var(--slate-*)` / `var(--red-600)`) no Modo Dark.
- [x] `npx tsc --noEmit`, `npm run build` (`frontend/`) e `npm test` (`backend/`, `importers/`, `mcp-server/`) com 0 erros; atualizar `CHANGELOG.md` (`[1.3.1]`), atualizar `"version": "1.3.1"` nos `package.json`, criar tag `v1.3.1` e publicar.

---

## ETAPA 15 (`v1.3.2`) — Reengenharia Profissional de Impressão e PDFs + Aprovação Visual Obrigatória em Artefato 📄✨

> **Objetivo:** Corrigir definitivamente todos os problemas visuais encontrados nos PDFs gerados na `v1.3.1` (fundo/moldura preta `#0b1120` do Electron, conteúdo encolhido no centro de folhas A3/A2/A1, meses cortados no Físico-Financeiro, Dashboard esmagado em 188 páginas, Gantt separado da planilha WBS, células pretas e coluna cortada no Histórico CUB, números borrados por *faux-bold* e falta de numeração de páginas) — entregando PDFs com acabamento de software profissional de engenharia civil.
>
> **⚠️ REGRA DE BLOQUEIO OBRIGATÓRIA (GATE DE APROVAÇÃO VISUAL):** Nesta etapa, a IA **NÃO pode** concluir, atualizar versão para `1.3.2`, criar tag ou marcar a etapa como `[x]` antes de **gerar os PDFs reais no app rodando (a partir do Modo Dark), inspecioná-los visualmente e apresentá-los ao usuário em um artefato com pré-visualizações das páginas** para aprovação explícita!

### 15.1 Correção Definitiva do Motor PDF no Electron (`desktop/main.js` + `desktop/lib/desktopHelpers.js`)
- [x] **Eliminar 100% da borda/fundo preto (`#0b1120`) em TODOS os PDFs:**
  - **Causa raiz comprovada:** no Electron, `mainWindow.setBackgroundColor('#0b1120')` (no Modo Dark) pinta a cor de fundo da `BrowserWindow` sob todas as margens e áreas livres do PDF gerado por `printToPDF({ printBackground: true })`, ignorando CSS branco.
  - Em `desktop/main.js` (`desktop:exportar-pdf-pagina`): antes de chamar `printToPDF`, salvar o `backgroundColor` atual e forçar **`win.setBackgroundColor('#ffffff')`** (e aguardar repintura), restaurando a cor original no bloco `finally`.
- [x] **Corrigir `montarOpcoesPrintToPdf` (`desktop/lib/desktopHelpers.js`) para Electron 33+ e preenchimento real da folha:**
  - Remover a propriedade `marginType: 'custom'` de dentro do objeto `margins` (no Electron 33, `margins` aceita diretamente `{ top, bottom, left, right }` em polegadas; `marginType` é legado de outra API e gera comportamento inconsistente).
  - Garantir consistência entre `@page { size: Wmm Hmm; margin: ... }` (`preferCSSPageSize: true` ou `pageSize` ISO exato em polegadas + `margins` limpos de `~6–8 mm` lateral/topo e `~12 mm` rodapé para caber a numeração de página) **sem encolher o conteúdo no centro de folhas A3/A2/A1**.
  - **Ativar numeração automática discreta de páginas (`displayHeaderFooter: true`):**
    - `headerTemplate: '<div></div>'` (vazio para não sujar o topo).
    - `footerTemplate`: faixa minimalista em cinza claro (`font-size: 8px; color: #64748b; width: 100%; padding: 0 8mm; display: flex; justify-content: space-between;`) com o nome do documento/empresa à esquerda e **`Página <span class="pageNumber"></span> de <span class="totalPages"></span>`** à direita.

### 15.2 Reset Real do Tema no React + Tipografia Nítida + Largura 100% em `@media print`
- [x] **Sincronizar estado React do tema antes de imprimir (`frontend/src/lib/theme.tsx` + `frontend/src/lib/pdfPrint.ts`):**
  - **Causa raiz comprovada:** `pdfPrint.ts` removia `html.classList.remove('dark')`, mas o estado React `useTheme().isDark` continuava `true`, fazendo componentes JS/Recharts (`estiloHeatmapPct(pct, isDark)`, `getChartTheme(isDark)`) renderizarem células **PRETAS** (`#162032`) e cores de tema escuro dentro do PDF!
  - Expor mecanismo síncrono/temporário no `ThemeProvider` (ex.: `forcarModoClaroImpressao(true/false)` via evento/contexto) para que **todos** os componentes React (`useTheme()`) alternem de verdade para `isDark = false` antes do `printToPDF` e restaurem o tema original ao terminar.
- [x] **Preenchimento 100% da largura da folha (`A4`, `A3`, `A2`, `A1`) em TODOS os relatórios:**
  - Em `@media print` (`index.css`, `relatorioStyles.ts`, `CronogramaFisicoFinanceiroView.tsx`, `CronogramaPrintView.tsx`, `Dashboard.tsx`, `HistoricoCubPage.tsx`, `BoletimMedicaoView.tsx`): remover **todo** `max-width` fixo e `margin: 0 auto` dos containers raiz (`.rpt-wrap`, `.cff-wrap`, `.cpv-root`, `.dash-content`, `.hcub-container`), aplicando `width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important;`.
- [x] **Corrigir números borrados (*faux-bold*) em TODOS os PDFs:**
  - **Causa raiz comprovada:** `@import` de `DM Mono` só carrega os pesos `400;500`; ao aplicar `font-weight: 700` em valores monetários, o Chromium aplica negrito sintético borrado.
  - Carregar peso adequado ou usar `font-family: 'DM Sans', 'Segoe UI', sans-serif; font-variant-numeric: tabular-nums;` (ou `DM Mono` limitado a `font-weight: 500` / fonte monospace com peso `700` real) nos relatórios impressos para números 100% nítidos e alinhados.

### 15.3 Reengenharia Visual dos Relatórios que Ficaram Quebrados
- [x] **`Dashboard.pdf` (`frontend/src/pages/Dashboard.tsx` — saiu com 188 páginas e colunas sobrepostas!):**
  - Em `@media print`, **proibir layout de 2 colunas lado a lado** (`65% Material×MO` + `35% Curva ABC`): empilhar verticalmente em **1 única coluna `100%` largura**:
    1. Cabeçalho Clean White-Label (`RelatorioCabecalhoClean`).
    2. 4 KPIs financeiros em grade `4 colunas` sem `text-overflow: ellipsis` truncando valores (nunca cortar `R$ 423.161,...`!).
    3. 3 cards da Curva ABC em estilo clean (sem fundos coloridos pesados).
    4. Tabela **Material × Mão de Obra por Capítulo** ocupando **`100%` da largura** (todas as 6 colunas legíveis, zero corte).
    5. Tabela **Curva ABC dos Materiais** ocupando **`100%` da largura** com colunas limpas e sem sobreposição de números (no modal de impressão do Dashboard, adicionar opção: *Top 30 materiais* [padrão para caber compacto em 1–2 folhas] ou *Todos os materiais*).
    6. Checkbox *"Incluir Composições Abertas"* **desligado por padrão** no modal de impressão do Dashboard (evita explodir para centenas de páginas por acidente).
- [x] **`Cronograma.pdf` (`frontend/src/components/cronograma/CronogramaPrintView.tsx` — saiu em 12 páginas com Gantt separado e sem datas!):**
  - Reestruturar para o **padrão profissional MS Project (Tabela WBS + Gráfico de Gantt LADO A LADO na MESMA LINHA)**:
    - **Coluna esquerda (~42–48% da folha):** `Nº | Descrição da Atividade | Início | Fim | Dias | %` (aproveitando a largura extra em A3/A2/A1 para mostrar descrições completas sem `...` excessivo).
    - **Coluna direita (~52–58% da folha):** **Linha do tempo de Meses (`Dez/26 | Jan/27 | Fev/27 ...`) no `<thead>`** (repetido automaticamente em qualquer quebra de página via `thead { display: table-header-group }`) com as **barras econômicas do Gantt alinhadas horizontalmente na mesma linha de cada tarefa/capítulo**!
    - Escala proporcional por folha (`A4`, `A3`, `A2`, `A1` Retrato) aproveitando **100% da largura e altura da prancha** (em A2/A1 Retrato, uma obra de ~100 tarefas cabe em **1 única prancha técnica limpa e super legível**!).
    - Manter **visual econômico de tinta** (fundo 100% branco, linhas finas `#cbd5e1`, barras em contorno/cinza bem leve, zero bloco escuro).
- [x] **`CronogramaFisicoFinanceiro.pdf` (`frontend/src/components/relatorios/CronogramaFisicoFinanceiroView.tsx` — cortou do Mês 5 em diante!):**
  - Remover qualquer `max-width` e `overflow: hidden` no `@media print`; usar `width: 100%` com `table-layout: fixed` calculando largura proporcional para todas as colunas de meses (ex.: 12 meses em A4/A3/A2 cabendo **100% na largura sem cortar nenhum mês!**).
  - Compactar cabeçalho e rodapé/Curva S para que em **A3/A2 Retrato** o cronograma completo + Curva S + 2 assinaturas caibam harmoniosamente em **1 única página**!
- [x] **`HistoricoCUB.pdf` (`frontend/src/pages/HistoricoCubPage.tsx` e subcomponentes `Aba*.tsx` — células pretas, coluna cortada e tooltip preso!):**
  - Com o reset real de `isDark = false` (15.2), **acabam as células pretas** no Heatmap da Matriz Mês×Ano.
  - Ocultar tooltips flutuantes do Recharts no print: `.recharts-tooltip-wrapper { display: none !important; }`.
  - Na **Tabela Matriz Mês × Ano** (`AbaInflacaoMatriz.tsx` e `AbaInsumosCub.tsx`): usar `table-layout: fixed; width: 100%` com padding/fonte compactados em `@media print` para que todas as **15 colunas** (`Ano`, `Jan..Dez`, `Acum. Ano`, `Dez`) caibam confortavelmente sem cortar nada à direita.
  - Remover bordas pretas/escuras dos cards em `@media print` (usar borda sutil `#cbd5e1` e fundo 100% branco) e aplicar cabeçalho clean white-label consistente com os demais relatórios.
- [x] **`CurvaABCMateriais.pdf` (`frontend/src/components/relatorios/CurvaAbcMateriaisView.tsx` — 23 páginas, 4 casas decimais e cards coloridos):**
  - Formatar `QTD TOTAL` com **2 casas decimais** (padrão engenharia civil, em vez de `10.362,1212`).
  - Redimensionar larguras das colunas dando mais espaço para `DESCRIÇÃO (MATERIAL)` e compactando linhas no `@media print` para reduzir drasticamente o número de páginas (~6–8 páginas limpas em vez de 23).
  - Suavizar os 3 cards de resumo (`Classe A / B / C`) e os badges de classe no `@media print` para estilo clean econômico de tinta (bordas finas e tons neutros/sutis em vez de blocos coloridos pesados).

### 15.4 Gate Obrigatório de Revisão Visual em Artefato (Antes de Concluir a Etapa!)
- [x] **Geração de amostra real (com o app no Modo Dark ativo!):**
  - Gerar os PDFs reais no aplicativo (ou via teste Electron real) para pelo menos:
    1. `OrcamentoAnalitico.pdf` (A4)
    2. `CurvaABCMateriais.pdf` (A4)
    3. `Dashboard.pdf` (A3 ou A2 Retrato)
    4. `CronogramaFisicoFinanceiro.pdf` (A2 Retrato)
    5. `Cronograma.pdf` (WBS + Gantt lado a lado em A2 ou A1 Retrato)
    6. `HistoricoCUB-InflacaoMesAno.pdf` e `HistoricoCUB-MaterialxMaodeObra.pdf` (A4)
- [x] **Inspeção pela IA + Artefato para o Usuário:**
  - A IA deve abrir e verificar visualmente todas as páginas críticas desses PDFs (zero borda preta, zero texto/coluna cortada, zero sobreposição, zero célula preta, zero tooltip preso, numeração `Página X de Y` visível, aproveitamento real da folha).
  - Converter as páginas principais dos PDFs gerados para imagens `.png` dentro do diretório de artefatos e criar um **artefato de revisão visual (`revisao_pdfs_v132.md`)** com `UserFacing: true` e `RequestFeedback: true` exibindo todas as pré-visualizações em carrossel/galeria + resumo de nº de páginas e tamanho de cada PDF + links para abrir os PDFs gerados.
  - **PARAR E AGUARDAR A APROVAÇÃO DO USUÁRIO** antes de prosseguir para o item 15.5!

### 15.5 Fechamento e Publicação da `v1.3.2` (Somente Após Aprovação Visual do Usuário!)
- [x] Após aprovação explícita do usuário no artefato visual: rodar `npx tsc --noEmit`, `npm run build` (`frontend/`) e `npm test` (`backend/`, `desktop/`, `importers/`, `mcp-server/`) com 0 erros.
- [x] Atualizar `CHANGELOG.md` (`[1.3.2]`), atualizar `"version": "1.3.2"` em `frontend/package.json`, `backend/package.json` e `desktop/package.json`, marcar todos os itens da Etapa 15 como `[x]`, fazer merge na `main`, criar tag `v1.3.2` e publicar no GitHub Releases.

---

## ETAPA 16 (`v1.4.0`) — Base Oficial GOINFRA (Obras Civis): Banco Dual Isolado, Conversor `.xls`, Importador 1-Clique e Páginas `Base GOINFRA` / `Importar GOINFRA` 🏗️

> **Objetivo:** Criar toda a infraestrutura isolada da **Base Oficial GOINFRA (Agência Goiana de Infraestrutura e Transportes — Obras Civis)** sem interferir em nenhuma tabela ou query do SINAPI, incluindo banco dual (SQLite + PostgreSQL + auto-migração segura), conversor `.xls` validado nos arquivos reais de Agosto/2026 (`F:\Documents\00-goinfra-OrçaLivre`) com travas Fail-Closed, importação 1-clique via GitHub Releases ou upload múltiplo de `.xls` e as telas **`Base GOINFRA`** (idêntica em padrão visual e busca inteligente à `Base SINAPI`) e **`Importar GOINFRA`**.

### 16.1 Estrutura Real Verificada nos `.xls` Oficiais da GOINFRA (`F:\Documents\00-goinfra-OrçaLivre`, Agosto/2026)
- **Formato real:** arquivos `.xls` BIFF8 legíveis nativamente por `xlsx` (SheetJS), aba única `'Relatório'`, 100% consistentes entre Sintético e Analítico (`1.955` serviços nos dois arquivos, `0` órfãos; `1.350` materiais; `30` funções de Mão de Obra; `0` colisões de código entre MO e Materiais).
- **Metadados auto-detectáveis na linha `R4` de todos os `.xls`:**
  - Sem Desoneração: `TABELA DE CUSTOS DE OBRAS CIVIS - T349 - AGOSTO/2026 - SEM DESONERAÇÃO` + `Data Base: 01/08/2026`
  - Com Desoneração: `TABELA DE CUSTOS DE OBRAS CIVIS - T348 - AGOSTO/2026 - COM DESONERAÇÃO` + `Data Base: 01/08/2026`
- **Colunas reais mapeadas (com detecção dinâmica de cabeçalho para proteção contra mudanças futuras):**
  1. **`Custo Referencial de Serviços.xls`** (Sintético — 1.955 serviços, 26 grupos):
     - Cabeçalho: `Código Auxiliar` (`col 0`), `Serviço` (`col 2`), `Unidade` (`col 15`), `Material` (`col 17`), `Mão-de-obra` (`col 20`), `Total` (`col 23`).
     - Linhas de grupo: código curto (`1–4 dígitos`) + nome sem unidade; linhas de capítulo resumo (`020000` com `Unidade = "S/U"` e valores `0`) devem ser ignoradas como serviço.
     - **Atenção:** preservar **SEMPRE como `String`** para nunca perder zeros à esquerda (ex.: `"020100"`, `"020135"`).
  2. **`Material.xls`** (Insumos Materiais — 1.350 itens, 3 grupos):
     - Grupos: linhas tipo `"01 - MATERIAL BÁSICO"`.
     - Cabeçalho: `Código Auxiliar` (`col 0`), `Descrição do Material` (`col 2`), `Unidade` (`col 9`), `Custo Unitário` (`col 12`).
  3. **`Relatório de Composição do Serviço.xls`** (Analítico — 1.955 serviços, ~34.219 linhas):
     - Cabeçalho do serviço: `col 0` `"Serviço: 020135 - DESCRIÇÃO..."` e `col 16` `"Unidade: m2"`.
     - **Seção `(B) Mãos-de-obra`** (`col 3`): `Código Auxiliar` (`col 0`, ex. `"0004"`), `Descrição` (`col 3`, ex. `"PEDREIRO"`), `Eq. Salarial` (`col 6`, salário-hora puro), `Sal/Hora` (`col 8`, **já com encargos aplicados**: ex. `30.81` na T349 vs `28.98` na T348), `Encargos(%)` (`col 11`), `Consumo` (`col 14`, em horas!), `Custo Horário` (`col 19`). Rodapé: `(B) Total:` (`col 16`).
     - **Seção `(C) Materiais`** (`col 3`): `Código Auxiliar` (`col 0`, ex. `"1334"`), `Descrição` (`col 3`), `Unidade` (`col 9`), `Valor unitário` (`col 12`), `Consumo` (`col 15`), `Valor total` (`col 20`). Rodapé: `(C) Total:` (`col 16`).
     - Totais finais: `Custo direto total (A) + (B) + (C) + (D) + (E)` (`col 16`), `BDI: 0,00%`, `Preço unitário total` (`col 16`).
     - *(Suportar também opcionalmente `Mão de obra.xls` caso seja fornecido para complementar funções não referenciadas em serviços, e prever leitura de eventuais seções `(A)`/`(D)`/`(E)` se a GOINFRA passar a usá-las no futuro.)*

### 16.2 Banco de Dados Dual Isolado (`schema.prisma` + `schema.sqlite.prisma` + `sqliteMigrator.js`)
- [x] **4 Novas Tabelas 100% Isoladas do SINAPI (nunca misturar com `Insumo`/`Composicao`):**
  - **`GoinfraAtualizacao` (`goinfra_atualizacoes`):** `id`, `mesReferencia Int`, `anoReferencia Int`, `tabelaSemDeson String?` (ex. `"T349"`), `tabelaComDeson String?` (ex. `"T348"`), `dataBase DateTime`, `totalInsumos Int`, `totalComposicoes Int`, `ativa Boolean @default(false)`, `status String`, `observacoes String?`, `executadoEm DateTime @default(now())`.
  - **`GoinfraInsumo` (`goinfra_insumos`):** `id`, `codigo String` (String preservando zeros à esquerda!), `descricao String`, `unidade String`, `tipo String` (`"MATERIAL"` | `"MAO_DE_OBRA"`), `grupo String?`, `salarioBase Decimal?` (Eq. Salarial para MO), `encargosNaoDeson Decimal?`, `encargosDeson Decimal?`, `precoNaoDesonerado Decimal?`, `precoDesonerado Decimal?`, `mesReferencia Int`, `anoReferencia Int`, `ativo Boolean @default(true)`, `createdAt`, `updatedAt`. `@@unique([codigo, mesReferencia, anoReferencia])` + `@@index([codigo])` + `@@index([descricao])` + `@@index([tipo])`.
  - **`GoinfraComposicao` (`goinfra_composicoes`):** `id`, `codigo String` (6 dígitos preservando zero à esquerda!), `descricao String`, `unidade String`, `grupo String?`, `materialNaoDeson Decimal?`, `maoObraNaoDeson Decimal?`, `precoNaoDesonerado Decimal?`, `materialDeson Decimal?`, `maoObraDeson Decimal?`, `precoDesonerado Decimal?`, `mesReferencia Int`, `anoReferencia Int`, `ativo Boolean @default(true)`, `createdAt`, `updatedAt`. `@@unique([codigo, mesReferencia, anoReferencia])` + `@@index([codigo])` + `@@index([descricao])` + `@@index([grupo])`.
  - **`GoinfraComposicaoItem` (`goinfra_composicao_itens`):** `id`, `composicaoId String` (FK cascade `GoinfraComposicao`), `itemTipo String` (`"MAO_DE_OBRA"` | `"MATERIAL"` | `"COMPOSICAO"`), `itemCodigo String`, `itemDescricao String`, `unidade String`, `coeficiente Decimal` (`Consumo`), `salarioBase Decimal?`, `encargosNaoDeson Decimal?`, `encargosDeson Decimal?`, `precoUnitarioNaoDeson Decimal?`, `precoUnitarioDeson Decimal?`, `ordem Int @default(0)`. `@@index([composicaoId])` + `@@index([itemCodigo])`.
- [x] **Preparação do `Orcamento` e `OrcamentoItem` para Multi-Base (já criada nesta etapa para 1 única migration na `v1.4.0`):**
  - Em `OrcamentoItem`: adicionar `baseOrigem String?` (`"SINAPI"` | `"GOINFRA"` | `"PROPRIA"` | `"MANUAL"` | `"TCPO"`). **100% retrocompatível:** registros antigos com `baseOrigem = null` continuam sendo resolvidos pela regra anterior (`BP-*` → `PROPRIA`, demais com código → `SINAPI`).
  - Em `Orcamento`: adicionar `mesReferenceGoinfra Int?` e `anoReferenceGoinfra Int?` (completamente independentes de `mesReferenceSinapi` / `anoReferenceSinapi`).
- [x] Atualizar `backend/lib/sqliteMigrator.js` (criar as 4 tabelas `goinfra_*` + índices e adicionar `baseOrigem`, `mesReferenceGoinfra`, `anoReferenceGoinfra` de forma idempotente em bancos `orcalivre.db` existentes), gerar migration PostgreSQL, rodar `npm run prisma:generate` e `npm run db:sqlite:template`.

### 16.3 Conversor `.xls`, Schema de Pacote `orcalivre-goinfra` e 5 Travas Fail-Closed (`importers/`)
- [x] **Formato aberto `orcalivre-goinfra` (`importers/lib/schema.js` + `backend/lib/pacoteSchema.js`):**
  - `format: "orcalivre-goinfra"`, `schemaVersion: 1`, `referencia: { mes, ano, tabelaSemDeson, tabelaComDeson, uf: "GO" }`, `insumos: [...]`, `composicoes: [{ ..., itens: [...] }]`.
- [x] **Conversor `importers/lib/goinfraXlsConverter.js` + CLI `importers/goinfra-to-package.js`:**
  - Detecta automaticamente tipo de arquivo (`sintetico`, `analitico`, `material`, `mao_obra`), desoneração (`T349_S` vs `T348_C`) e data-base (`mes`/`ano`) a partir do conteúdo real do `.xls` (não depende do nome do arquivo!).
  - Aceita apenas os `.xls` Sem Desoneração, apenas Com Desoneração ou ambos (recomendado — unifica tudo no mesmo pacote `orcalivre-goinfra-AAAA-MM.json.gz`, ~300–500 KB).
  - **5 Travas de Integridade Fail-Closed (bloqueia importação/geração se falhar):**
    1. **Detecção e validação real dos cabeçalhos:** confirma colunas `Código Auxiliar`, `Serviço`/`Descrição`, `Unidade`, `Material`/`Mão-de-obra`/`Total` (Sintético), `(B) Mãos-de-obra`/`(C) Materiais`/`Consumo`/`Sal/Hora` (Analítico) e `Custo Unitário` (Material).
    2. **Coerência de data-base:** se o usuário enviar arquivos de meses/anos diferentes no mesmo lote, **bloqueia** com mensagem clara.
    3. **Volume mínimo obrigatório:** exige `>= 1.000` composições e `>= 800` insumos (evita planilha truncada ou layout quebrado).
    4. **Prova Real Matemática Sintético × Analítico:** valida para as composições que `Total(B) + Total(C) == Preço Unitário Total` (tolerância `±R$ 0,05`) **e** que os valores de Material, Mão de Obra e Total do Analítico batem com `Custo Referencial de Serviços.xls`.
    5. **Consistência Desonerado × Não Desonerado + Salto Anômalo:** quando ambas as tabelas (`T349_S` e `T348_C`) são enviadas, confirma que os preços de MO diferem entre si (evita subir o mesmo arquivo duas vezes por engano!); e ao importar sobre uma versão anterior no banco, alerta se a mediana variar `> ±30%`.

### 16.4 Backend `/api/goinfra/*` (`backend/routes/goinfra.js` + `backend/lib/goinfraPacoteImporter.js`)
- [x] **Consulta (autenticada, seguindo o mesmo padrão de `/api/composicoes`, `/api/insumos` e `/api/sinapi`):**
  - `GET /api/goinfra/versoes`, `GET /api/goinfra/versao/ativa` (retorna HTTP `200 { ativa: null }` quando vazia — nunca `404`!), `GET /api/goinfra/stats`, `GET /api/goinfra/grupos` (retorna os 26 grupos de serviços e 3 grupos de materiais).
  - `GET /api/goinfra/composicoes`: busca inteligente multi-palavra (usando `backend/lib/busca.js` sem acentos/case-insensitive), filtro `naoContem`, filtro `grupo`, modalidade `desonerado`, paginação (`page`, `limit`).
  - `GET /api/goinfra/composicoes/:codigo`: retorna composição completa com seus itens `(B) Mão de Obra` e `(C) Materiais`, preços unitários e subtotais na modalidade escolhida.
  - `GET /api/goinfra/insumos`: busca inteligente multi-palavra, `naoContem`, filtro `tipo` (`TODOS` | `MATERIAL` | `MAO_DE_OBRA`), `grupo`, `desonerado`, paginação.
- [x] **Administração e Automação Zero-PowerShell (`autenticar` + `isAdmin`):**
  - `GET /api/goinfra/releases-disponiveis`: consulta GitHub Releases filtrando assets `orcalivre-goinfra-AAAA-MM.json.gz`.
  - `POST /api/goinfra/importar-github` (SSE + validação estrita anti-SSRF no prefixo `https://github.com/joaopaulo-rds/orcalivre/releases/download/`).
  - `POST /api/goinfra/importar-pacote` (upload `.json.gz` / `.json` com progresso SSE).
  - `POST /api/goinfra/importar-xls` (upload múltiplo drag-and-drop dos `.xls` da GOINFRA com auto-detecção de tipo/tabela/data-base + progresso SSE).
  - `GET /api/goinfra/versoes/:id/exportar-pacote` (gera e baixa localmente `orcalivre-goinfra-AAAA-MM.json.gz` — nunca publica automaticamente no GitHub).
  - `PUT /api/goinfra/versoes/:id/ativar`.
- [x] Atualizar `GET /api/backup/info` (`backend/routes/backup.js`) para incluir contadores `composicoesGoinfra` e `insumosGoinfra` no card de resumo de `Backup Local`.

### 16.5 Frontend — Páginas `Base GOINFRA` (`/goinfra`) e `Importar GOINFRA` (`/admin/goinfra-import`)
- [x] **Sidebar (`AppShell.tsx`) + Rotas (`main.tsx`):**
  - Em **`DADOS`**: adicionar **`Base GOINFRA`** (`/goinfra`) logo abaixo de `Base SINAPI`.
  - Em **`ADMINISTRAÇÃO`**: adicionar **`Importar GOINFRA`** (`/admin/goinfra-import`) logo abaixo de `Importar SINAPI`.
- [x] **Página `Base GOINFRA` (`frontend/src/pages/Goinfra.tsx`) — Irmã gêmea visual e funcional da `Base SINAPI` (Claro + Modo Dark):**
  - Topbar padrão (`Dados › Base GOINFRA` + pílula `Ref. 08/2026 (T349/T348) · X ins. · Y comp.` + badge `Goiás (GO) · Sem/Com desoneração`).
  - Banner de onboarding (`BannerOnboardingGoinfra`) se a base ainda não estiver importada.
  - Filtros idênticos à `Base SINAPI`: abas **`Composições` | `Insumos`** (com filtro `Todos / Materiais / Mão de Obra`), seletor de **Grupo GOINFRA** (26 grupos de serviços / 3 de materiais), seletor de **Modalidade (`Sem desoneração` / `Com desoneração`)**, campo de **busca inteligente multi-palavra**, campo **`Não contém`** com borda vermelha sutil, chips de sugestões rápidas (`alvenaria`, `concreto`, `revestimento`, `demolição`, `elétrica`) e paginação.
  - Tabela de Composições exibindo `Código`, `Descrição`, `Unid.`, **`Material`**, **`Mão de Obra`** e **`Total`**.
  - **Modal de Detalhamento Analítico** (cabeçalho em gradiente azul-petróleo `#025a6e → #0588A6` idêntico ao `Sinapi.tsx`) com barra resumo e duas tabelas limpas: **`(B) Mão de Obra`** (Código, Função, Salário Base, Encargos %, Sal/Hora, Consumo em horas e Subtotal) e **`(C) Materiais`** (Código, Descrição, Unidade, Preço Unitário, Consumo e Subtotal).
- [x] **Página `Importar GOINFRA` (`frontend/src/pages/AdminGoinfraImport.tsx`) — Mesmo padrão centralizado (`max-w-5xl` / `1024px`) de `Importar SINAPI`:**
  - Card superior: **`Baixar GOINFRA mais recente`** direto das Releases do GitHub com barra de progresso SSE.
  - Abas locais: **`Pacote Local (.json.gz)`** e **`Planilhas GOINFRA (.xls)`** (permite arrastar os 4–8 arquivos `.xls` de uma vez, mostrando preview automático dos arquivos detectados — ex. `T349 Sem Desoneração: Sintético ✓ Analítico ✓ Material ✓` + `T348 Com Desoneração: Sintético ✓ Analítico ✓ Material ✓` — antes de importar!).
  - Tabela de versões GOINFRA importadas com status `Ativa`, botão ativar e botão **`Exportar pacote (.json.gz)`**.

### Critérios de Aceite da Etapa 16
- [x] Testes unitários em `importers/` convertendo os arquivos reais de `F:\Documents\00-goinfra-OrçaLivre` (`1.955` composições, `1.350` materiais + `30` MO, `0` erros na prova real Sintético × Analítico) e validando que todas as **5 travas Fail-Closed** bloqueiam planilhas adulteradas/inconsistentes.
- [x] Testes em `backend/` cobrindo importação `.json.gz`, busca multi-palavra + `naoContem` + `grupo`, detalhe analítico e isolamento total (nenhum dado SINAPI afetado).
- [x] `npx tsc --noEmit`, `npm run build` e `npm test` com 0 erros; `Base GOINFRA` e `Importar GOINFRA` 100% no padrão visual (Claro e Modo Dark).

---

## ETAPA 17 (`v1.4.0`) — Orçamento Multi-Base (`SINAPI + GOINFRA + Base Própria`), Motor Unificado (Dashboard, Relatórios, Cronograma) e Base Própria 🔗

> **Objetivo:** Integrar a base **GOINFRA** em todo o coração operacional do OrçaLivre para que o profissional possa **misturar itens SINAPI, GOINFRA e Base Própria livremente dentro de um mesmo orçamento** sem nenhum erro, colisão de códigos ou falha nos cálculos de Dashboard, Relatórios, Cronograma e Base Própria.

### 17.1 Editor de Orçamentos Multi-Base (`frontend/src/pages/OrcamentoPage.tsx` + `backend/routes/orcamentos.js`)
- [x] **Adicionar Serviços/Insumos GOINFRA no Orçamento:**
  - Na barra/ações de cada capítulo (e no modal de busca de serviços), oferecer acesso à busca **GOINFRA** ao lado de **SINAPI** e **Base Própria** (com a mesma busca inteligente: multi-palavra + `"Não contém"` + filtro de Grupo GOINFRA + visualização `👁` + botão `+ Adicionar`).
  - **Aviso discreto para UF ≠ `GO`:** se o orçamento estiver configurado para outro estado (ex.: `SP`, `MG`), exibir aviso informativo sutil dentro do modal de busca GOINFRA (*"A tabela GOINFRA utiliza preços referenciais do Estado de Goiás (GO)."*) sem bloquear o uso.
  - Ao inserir item GOINFRA via `POST /api/orcamentos/:id/itens`, salvar `codigo` oficial puro (**Opção A**, preservando zeros à esquerda, ex.: `"020135"`), **`baseOrigem: "GOINFRA"`** e gravar automaticamente `mesReferenceGoinfra` / `anoReferenceGoinfra` no `Orcamento` (se ainda não definidos).
- [x] **Identificação Visual Sem Ambíguidade (Badge `GOINFRA`) e Resolução por `(baseOrigem, codigo)`:**
  - Criar helper central `resolverBaseOrigemItem(item)` (`'GOINFRA' | 'PROPRIA' | 'SINAPI' | 'TCPO' | 'MANUAL'`) usado em **todo o frontend e backend** — **nunca mais** assumir `"!startsWith('BP-') => SINAPI"`!
  - Na coluna `BASE` da planilha do orçamento: exibir badge dedicada **`GOINFRA`** (cor distinta e harmoniosa no Claro e no Modo Dark, ex.: âmbar/dourado suave ou esmeralda-oliva) separada visualmente de `SINAPI` e `PRÓPRIA`.
  - **Visualização analítica (`👁`):** se `baseOrigem === 'GOINFRA'`, abre o modal analítico GOINFRA; se `SINAPI`, abre SINAPI; se `PROPRIA`, abre Base Própria.
  - **Edição de item GOINFRA (`ModalEditarItem`):** carrega os insumos reais `(B) Mão de Obra` e `(C) Materiais` da composição GOINFRA; ao salvar alterações, cria nova composição sequencial exclusiva **`BP-XXXX`** na Base Própria (usando `ContadorBasePropria` — **zero colisão** mesmo se editar um item SINAPI e um GOINFRA com o mesmo código numérico!) e atualiza o item do orçamento com `codigo: novaComp.codigo` e `baseOrigem: "PROPRIA"`.
- [x] **Atualização Independente de Preços (`🔄 Atualizar preços` — SINAPI e GOINFRA sem cruzar!):**
  - Em `backend/routes/orcamentos.js`:
    - Garantir que `atualizar-precos-sinapi` filtre **estritamente** itens com `baseOrigem === 'SINAPI'` (ou `null` legado que não seja `BP-*`), **NUNCA tocando em itens `GOINFRA`!**
    - Criar `POST /api/orcamentos/:id/atualizar-precos-goinfra` (com modo `preview: true` e `aplicar`, multiplicando corretamente pela `quantidade`) filtrando **estritamente** itens com `baseOrigem === 'GOINFRA'` e atualizando `mesReferenceGoinfra` / `anoReferenceGoinfra`.
  - No `OrcamentoPage.tsx`: exibir botão de atualização GOINFRA sempre que o orçamento tiver itens GOINFRA e houver uma versão GOINFRA ativa mais nova que a travada no orçamento (mantendo também a versão GOINFRA visível na Infobar quando o orçamento usar GOINFRA).

### 17.2 Motor Unificado de Explosão Recursiva (`backend/lib/composicaoResolver.js`)
- [x] Criar resolver dedicado **`backend/lib/goinfraResolver.js`** (carregamento em lote por `codigo` na versão ativa da GOINFRA com zero N+1) e unificar a orquestração em **`backend/lib/composicaoResolver.js`** despachando cada item do orçamento conforme `resolverBaseOrigemItem(item)`:
  - **`SINAPI`** → `sinapiResolver.js` (inalterado!)
  - **`GOINFRA`** → `goinfraResolver.js` (já conhece nativamente `itemTipo === 'MAO_DE_OBRA'` vs `'MATERIAL'`, com horas reais de `Consumo` na seção `(B)`!)
  - **`PROPRIA`** → `BasePropiaComposicao` / `BasePropriaInsumo`
  - **`MANUAL`** → fallback direto sem explosão
- [x] **Conectar o Motor Unificado em TODOS os módulos analíticos:**
  1. **Dashboard (`backend/services/analiseOrcamentoService.js` + `Dashboard.tsx`):** `Material × Mão de Obra`, `Curva ABC dos Materiais` e `Composições Abertas` passam a contabilizar corretamente itens SINAPI + GOINFRA + Base Própria juntos!
  2. **Central de Relatórios, PDFs e Excel (`Relatorios.tsx`, `RelatorioCabecalhoClean.tsx`, `relatorioExcel.ts` e todas as 7 views):**
     - Coluna **`BASE`** exibe **`GOINFRA`** corretamente em todos os relatórios e planilhas Excel (Orçamento Analítico, Curva ABC, Composições Abertas, Boletim de Medição).
     - No cabeçalho clean (`RelatorioCabecalhoClean`), exibir inteligentemente as referências usadas no orçamento: ex. `SINAPI 11/2026`, `GOINFRA 08/2026 (T349)` ou **`SINAPI 11/2026 · GOINFRA 08/2026`** quando o orçamento for misto!
     - `Curva ABC dos Materiais` + `Planilha de Cotação` somam materiais de composições SINAPI, GOINFRA e Base Própria sem misturar códigos diferentes (agrupando por `(baseOrigem, codigo)` ou descrição/unidade normalizada).
  3. **Cronograma Automático (`backend/routes/cronograma.js`):**
     - Ao gerar cronograma (`POST /api/cronograma/gerar/:orcamentoId`), itens `GOINFRA` têm suas horas de Mão de Obra extraídas diretamente da seção `(B) Mãos-de-obra` (`Consumo × quantidade` por função: Pedreiro, Servente, Carpinteiro, Eletricista...) gerando equipes e durações reais com precisão idêntica ou superior ao SINAPI!

### 17.3 Base Própria Multi-Base (`frontend/src/pages/BasePropria.tsx`)
- [x] No modal de criar/editar composição da **Base Própria**:
  - No buscador de insumos para montar uma composição própria, adicionar seletor **`SINAPI` | `GOINFRA`** para buscar insumos em qualquer uma das duas bases.
  - No modal **"Importar composição oficial"**, adicionar seletor **`SINAPI` | `GOINFRA`** para copiar uma composição analítica completa da GOINFRA (com seus insumos `(B)` e `(C)`) direto para a Base Própria (`BP-XXXX`)!

### Critérios de Aceite da Etapa 17
- [x] Teste automatizado de orçamento **misto** (contendo 1 item SINAPI, 1 item GOINFRA com o **mesmo número de código** que outro item SINAPI, e 1 item Base Própria):
  - `atualizar-precos-sinapi` altera APENAS o item SINAPI; `atualizar-precos-goinfra` altera APENAS o item GOINFRA.
  - Editar o item SINAPI e depois editar o item GOINFRA gera `BP-0001` e `BP-0002` sem colisão.
  - Dashboard, Relatórios (Material × MO, Curva ABC Materiais, Composições Abertas) e Cronograma Automático fecham 100% dos valores e horas de MO sem erros.
- [x] `npx tsc --noEmit`, `npm run build` e `npm test` com 0 erros.

---

## ETAPA 18 (`v1.4.0`) — `.orcalivre` Multi-Base, Servidor MCP com GOINFRA, Pacote Oficial e Publicação da `v1.4.0` 🚀

> **Objetivo:** Fechar 100% do ecossistema da base GOINFRA atualizando o compartilhamento `.orcalivre`, o Servidor MCP para IAs, o perfil de BDI, gerando o primeiro pacote oficial `orcalivre-goinfra-2026-08.json.gz` e publicando a **`v1.4.0`**.

### 18.1 Exportar e Importar `.orcalivre` Multi-Base (`backend/lib/orcamentoArquivo.js`)
- [x] Atualizar exportação e importação `.orcalivre` mantendo total retrocompatibilidade (`versaoSchema: 1` com campos opcionais):
  - Incluir `baseOrigem` em cada item exportado (ao importar arquivos antigos sem `baseOrigem`, inferir corretamente `BP-*` → `PROPRIA`, senão `SINAPI`).
  - Incluir `mesReferenceGoinfra` e `anoReferenceGoinfra` nos metadados do orçamento exportado/importado.
  - Garantir teste de round-trip com orçamento misto (`SINAPI + GOINFRA + PROPRIA + MANUAL`).

### 18.2 Servidor MCP para IAs com Suporte Completo à GOINFRA (`mcp-server/`)
- [x] **Novas tools de leitura:**
  - `buscar_goinfra` (busca composições ou insumos GOINFRA com multi-palavra, `naoContem`, `grupo` e `desonerado`).
  - `detalhar_composicao_goinfra` (retorna composição analítica completa `(B) Mão de Obra` e `(C) Materiais`).
- [x] **Atualizar tools existentes:**
  - `adicionar_itens_em_lote`: aceitar `baseOrigem: "SINAPI" | "GOINFRA" | "PROPRIA" | "MANUAL"` por item, buscando automaticamente o preço oficial da base correspondente (para `GOINFRA`, busca em `GoinfraComposicao` / `GoinfraInsumo` respeitando `desonerado` do orçamento e grava `mesReferenceGoinfra`/`anoReferenceGoinfra`!).
  - `obter_orcamento` e `obter_curva_abc_e_resumo`: incluir `baseOrigem` em cada item e refletir o motor unificado multi-base.
  - `criar_composicao_base_propria`: aceitar também insumos/referências da GOINFRA.
  - Atualizar instruções embutidas do servidor MCP orientando a IA a usar `buscar_goinfra` para obras em Goiás / quando o usuário pedir GOINFRA e **sempre informar `baseOrigem: "GOINFRA"`** (nunca misturando código GOINFRA como SINAPI!).
- [x] Adicionar testes automatizados no `mcp-server/` cobrindo orçamento misto (`SINAPI + GOINFRA`) via MCP.

### 18.3 Bônus Opcional — Perfil `GOINFRA (Obras Civis)` na Calculadora de BDI (`backend/routes/bdi.js` + `ModalCalculadoraBDI.tsx`)
- [x] Adicionar perfil pré-pronto de referência **GOINFRA Obras Civis** (Sem / Com Desoneração) junto aos perfis TCU na Calculadora de BDI, facilitando o uso em licitações e orçamentos de Goiás.

### 18.4 Geração do Pacote Oficial, Documentação e Publicação da `v1.4.0`
- [x] Gerar o primeiro pacote oficial **`orcalivre-goinfra-2026-08.json.gz`** a partir dos arquivos reais de Agosto/2026 (`T349_S` + `T348_C`) em `F:\Documents\00-goinfra-OrçaLivre`, validando 100% na importação limpa em SQLite.
- [x] Atualizar **`README.md`** (adicionando a base **GOINFRA** na visão geral, guia de atualização 1-clique e exemplos de prompts MCP usando GOINFRA + SINAPI juntos) e **`CHANGELOG.md`** (`## [1.4.0]`).
- [x] Rodar bateria completa de validação (`npm test` em `backend/`, `desktop/`, `importers/` e `mcp-server/`; `npx tsc --noEmit` e `npm run build` em `frontend/`).
- [x] Atualizar `"version": "1.4.0"` nos `package.json` (`frontend`, `backend`, `desktop`), fazer merge na `main`, criar tag `v1.4.0`, fazer push e anexar `orcalivre-goinfra-2026-08.json.gz` na Release do GitHub para ativar o download 1-clique no app!

---

## ETAPA 19 (`v1.5.0`) — Índices Econômicos (`INCC-M`, `INCC-DI`, `IPCA`, `IGP-M`): Banco Dual, Coletor BCB SGS e API REST

> **Objetivo:** Criar toda a base de dados e os cálculos econômicos dos 4 principais índices de inflação e reajuste da construção civil diretamente no backend em Node.js, consumindo a API pública e gratuita do Banco Central (SGS) sem depender de Python, Docker ou servidor pago.

### 19.1 Schema Dual & Auto-Migração SQLite
- [x] **Atualizar `backend/prisma/schema.prisma`** adicionando o model `IndiceEconomico` (`@@map("indices_economicos")`):
  - `id` (UUID `@id @default(uuid())`)
  - `sigla` (`String` — `"INCC-M"` | `"INCC-DI"` | `"IPCA"` | `"IGP-M"`)
  - `serieCodigo` (`Int` — `7456` | `192` | `433` | `189`)
  - `mesReferencia` (`DateTime` — primeiro dia do mês, ex.: `2026-08-01T00:00:00Z`)
  - `variacaoMensal` (`Decimal` — ex.: `0.54` para `0,54%`)
  - `numeroIndice` (`Decimal` — número-índice contínuo Base 100 encadeado)
  - `variacaoYtd` (`Decimal` — acumulado no ano calendário)
  - `variacao12m` (`Decimal?` — acumulado móvel nos últimos 12 meses)
  - `fonte` (`String` — `"BCB/FGV"` ou `"BCB/IBGE"`)
  - `createdAt` (`DateTime @default(now())`) e `updatedAt` (`DateTime @updatedAt`)
  - `@@unique([sigla, mesReferencia])` e `@@index([sigla, mesReferencia])`.
- [x] Atualizar `backend/lib/sqliteMigrator.js` (criação idempotente da tabela `indices_economicos` e seus índices para upgrade seguro de bancos `orcalivre.db` da `v1.4.0`), gerar migration PostgreSQL, rodar `npm run prisma:generate` e `npm run db:sqlite:template`.

### 19.2 Coletor Oficial do Banco Central & Motor Matemático (`backend/services/indicesEconomicosService.js`)
- [x] Consultar a API pública e gratuita do Banco Central (`https://api.bcb.gov.br/dados/serie/bcdata.sgs.{CODIGO}/dados?formato=json`) utilizando os códigos oficiais verificados:
  - **`7456` → `INCC-M`** (FGV — dia 21 a 20, muito usado em contratos na planta)
  - **`192` → `INCC-DI`** (FGV — mês civil)
  - **`433` → `IPCA`** (IBGE — inflação oficial do país)
  - **`189` → `IGP-M`** (FGV — contratos e reajustes)
  - *(Nota obrigatória: nunca inverter `192` e `7456` — alguns exemplos na internet, como o `autoINCC_API`, trazem esses dois códigos trocados.)*
- [x] **Janelamento e resiliência:** dividir automaticamente as consultas em janelas de até 10 anos a partir de `01/01/2008` (alinhado ao Histórico CUB 2008–Atual), com pausa curta entre chamadas, timeout de 15s, retentativa automática e tratamento amigável offline sem apagar dados já salvos no banco local.
- [x] **Cálculos econômicos consolidados:**
  - Número-índice contínuo Base 100 ($I_t = 100 \times \prod (1 + v_m)$).
  - Variação acumulada no ano calendário (YTD), variação móvel nos últimos 12 meses e aceleração/tendência (subindo vs. desacelerando).
  - Matriz Mês × Ano + média histórica por mês (sazonalidade).
  - **Motor de Reajuste Monetário:** recebe um valor + mês/ano inicial + mês/ano final (com suporte opcional a `orcamentoId` para ler valor e competência direto de um orçamento salvo) e calcula $Valor \times (I_{\text{fim}} / I_{\text{início}})$ comparando os 4 índices lado a lado.
- [x] **Trava de integridade:** validar estrutura e valores numéricos do payload JSON do BCB antes de gravar/atualizar dentro de transação.

### 19.3 Rotas REST (`backend/routes/indicesEconomicos.js` + `backend/server.js`)
- [x] Registrar `/api/indices` em `backend/server.js` (protegidas com `autenticar`, funcionando sem login no modo Desktop e com JWT no modo Servidor):
  - `GET /api/indices/status` — quantidade de meses salvos e última competência de cada índice.
  - `POST /api/indices/sincronizar` — baixa e atualiza os 4 índices em 1 clique direto do Banco Central.
  - `GET /api/indices/resumo` — KPIs atuais dos 4 índices (último mês, YTD, 12M, tendência).
  - `GET /api/indices/serie` — série histórica filtrada (com parâmetro opcional para sobrepor série do **CUB estadual** no mesmo período).
  - `GET /api/indices/matriz` — matriz Mês × Ano + estatísticas (média, recorde de alta/baixa, sazonalidade).
  - `POST /api/indices/reajuste` — calculadora de reajuste (valor livre ou `orcamentoId`) retornando o resultado detalhado nos 4 índices + memória de cálculo pronta para copiar.
- [x] Atualizar `GET /api/backup/info` (`backend/routes/backup.js`) para exibir a contagem de registros de índices econômicos no resumo do `Backup Local`.

### Critérios de Aceite da Etapa 19
- [x] Testes Jest no backend cobrindo cálculo matemático (Base 100, YTD, 12M, reajuste, sazonalidade), parsing/janelamento da resposta BCB (mockada), proteção contra falha/offline e auto-migração SQLite em banco da `v1.4.0`.
- [x] `npm test` em `backend/` passando com 0 erros.

---

## ETAPA 20 (`v1.5.0`) — Dashboard `Índices Econômicos` (`/indices`), Integração com CUB/Orçamentos e Servidor MCP

> **Objetivo:** Entregar uma interface intuitiva no mesmo padrão visual do `Histórico CUB` (Claro + Modo Dark + Excel/PDF white-label) e expor os índices econômicos para consulta e cálculo de reajuste pelas IAs via servidor MCP local.

### 20.1 Navegação, Rota e Cliente API
- [x] Registrar a rota `/indices` em `frontend/src/main.tsx`.
- [x] Adicionar o item **`Índices Econômicos`** em `NAV_DADOS` de `frontend/src/components/AppShell.tsx` (logo abaixo de `Histórico CUB`), validando visualmente que cabe em 1 linha dentro dos `180px` da barra lateral.
- [x] Criar tipos em `frontend/src/types/indicesEconomicos.ts` e cliente `indicesApi` em `frontend/src/lib/api.ts`.

### 20.2 Página `frontend/src/pages/IndicesEconomicosPage.tsx` (4 Abas + Modo Dark + Excel/PDF White-Label)
- [x] Topbar padrão + botão **"Atualizar Índices (Banco Central)"** (1 clique, exibindo a última data sincronizada) + banner de onboarding caso a tabela ainda esteja vazia.
- [x] **Aba 1 — Panorama & Evolução:** 4 cards KPI (`INCC-M`, `INCC-DI`, `IPCA`, `IGP-M`) exibindo taxa do último mês, acumulado no ano e acumulado 12M + gráfico interativo Recharts (modo Base 100 acumulado ou 12 meses, com filtros `2A` / `5A` / `10A` / `Desde 2008`).
- [x] **Aba 2 — Comparativo com o CUB Estadual:** seletor de UF + Projeto-Padrão (ex.: `GO / R1-N`) sobrepondo no mesmo gráfico a variação acumulada do **CUB local** contra **INCC-M**, **INCC-DI**, **IPCA** e **IGP-M** + cards de spread (pontos percentuais acima/abaixo da inflação).
- [x] **Aba 3 — Matriz Mês × Ano & Sazonalidade:** tabela calorimétrica (meses nas colunas, anos nas linhas + coluna de Acumulado Anual) + gráfico de barras com a média histórica de cada mês do ano.
- [x] **Aba 4 — Calculadora de Reajuste (Orçamentos & Contratos):** permite escolher entre **Valor livre** ou **Puxar de um Orçamento salvo** (preenche automaticamente valor total e competência); exibe os **4 resultados lado a lado** (`INCC-M`, `INCC-DI`, `IPCA`, `IGP-M`), fator multiplicador, diferença em R$, variação %, botão **"Copiar Memória de Cálculo"**, exportação **Excel (`.xlsx`)** e impressão **PDF 100% clean/white-label**.

### 20.3 Integração MCP (`mcp-server/index.js`)
- [x] Adicionar 2 ferramentas somente leitura ao servidor MCP local:
  - `consultar_indices_economicos` — consulta último valor, acumulado 12M e histórico de `INCC-M`, `INCC-DI`, `IPCA` e `IGP-M`.
  - `calcular_reajuste_indice` — reajusta um valor ou orçamento existente usando qualquer um dos 4 índices.
- [x] Adicionar testes automatizados em `mcp-server/tests/` cobrindo as 2 novas ferramentas.

### Critérios de Aceite da Etapa 20
- [x] `npx tsc --noEmit` e `npm run build` no frontend sem erros; `npm test` em `backend/` e `mcp-server/` passando.
- [x] Tela validada visualmente no Modo Claro, Modo Escuro e impressão PDF clean/white-label.

---

## ETAPA 21 (`v1.5.0`) — Automação Mensal do SINAPI (Downloader Caixa em Node.js + Robô GitHub Actions)

> **Objetivo:** Testar e automatizar o download mensal do `.zip` oficial da Caixa e a publicação do pacote `.json.gz` nas Releases do GitHub — no mesmo molde do robô de CUB (`atualizar-cub-mensal.yml`) — mantendo o upload manual sempre disponível como plano B.

### 21.1 Downloader SINAPI em Node.js (`importers/sinapi-downloader.js`)
- [x] Escrever script em **Node.js** (sem depender de Python) inspirado no `SINAPI-Easy-ETL`:
  - Montar URL oficial `https://www.caixa.gov.br/Downloads/sinapi-relatorios-mensais/SINAPI-AAAA-MM-formato-xlsx.zip`.
  - Enviar headers de navegador, gerenciar cookies/sessão, proteger contra loops de redirecionamento, reutilizar cache local e validar integridade do arquivo ZIP baixado.
  - Suportar `--mes=MM --ano=AAAA` e `--mais-recente` (testa mês atual e mês anterior).
  - Extrair `SINAPI_Referência_*.xlsx` (reaproveitando lógica de `backend/lib/sinapiZipExtractor.js`) e converter direto via `importers/lib/sinapiXlsxConverter.js` (passando por todas as 4 Travas Fail-Closed já existentes).

### 21.2 Workflow `.github/workflows/atualizar-sinapi-mensal.yml`
- [x] Agendamento mensal (`cron` nos dias **12 e 22**) + disparo manual `workflow_dispatch` (com inputs opcionais `mes` e `ano`).
- [x] Verificar antes se o asset `orcalivre-sinapi-AAAA-MM.json.gz` já foi publicado em alguma Release do repositório (evita reprocessamento duplicado).
- [x] Se o download e todas as travas passarem, publicar o `.json.gz` na Release de dados SINAPI (compatível com o botão **"Baixar SINAPI mais recente"** em `backend/routes/sinapiImport.js`).
- [x] Se a Caixa bloquear o IP do GitHub Actions (HTTP 403/timeout/loop) ou mudar o layout da planilha, abortar **sem publicar** arquivo corrompido e abrir/comentar automaticamente uma Issue com a label `alerta-sinapi` informando o motivo.
- [x] Plano B garantido: mesmo se a Caixa bloquear IPs de nuvem, `importers/sinapi-downloader.js` continua utilizável localmente em 1 comando e o upload manual na interface permanece intacto.

### Critérios de Aceite da Etapa 21
- [x] Testes unitários em `importers/tests/` cobrindo validação de ZIP, detecção de loop/erro HTTP e resolução de URL.
- [x] Teste prático real do workflow via `workflow_dispatch` registrando se a Caixa permite download direto do GitHub Actions.

> **Resultado dos testes reais (31/12/2026):**
> - **Execução local (`node importers/sinapi-downloader.js`):** download direto da Caixa (`SINAPI-2026-11-formato-xlsx.zip`, `15,39 MB`) e extração (`SINAPI_Referência_2026_11.xlsx`, `13,22 MB`) funcionaram normalmente. O teste real revelou 482 células legítimas de equipamentos pesados em `ISD`/`ICD` acima de R\$ 1.000.000 (ex.: Usina de Asfalto `44469` = R\$ 10.996.119,18); o limite `maxPreco` da Trava 3 foi ajustado para `50.000.000` em `importers/lib/sinapiValidador.js` e `backend/lib/sinapiValidador.js`. Após o ajuste, a conversão concluiu em `20,9s` gerando `orcalivre-sinapi-2026-11.json.gz` (`2,87 MB`, `5.038` insumos, `10.757` composições, `57.401` itens analíticos). O teste `--mais-recente --ja-publicados=2026-11` confirmou fallback `2026-12` (HTTP 404) → `2026-11` (skip por já estar publicado) com exit code `0`.
> - **Execução real via GitHub Actions (`workflow_dispatch`):** run [`53016752814`](https://github.com/joaopaulo-rds/orcalivre/actions/runs/53016752814) (`main`, `mes=11`, `ano=2026`, `forcar=true`, `dry_run=true`). O workflow detectou corretamente `2026-11` já publicado em `v1.4.1` e baixou a base anterior para a Trava 4; ao tentar baixar da Caixa a partir do runner Azure (`westus3`), **a Caixa bloqueou o IP de nuvem retornando `HTTP 403` (`BLOQUEADO_HTTP_403`)**. O workflow abortou de forma segura sem publicar arquivo inválido, respeitou `dry_run=true` e validou o fluxo de alerta. O **Plano B local** (`node importers/sinapi-downloader.js --mais-recente`) e o upload manual na interface permanecem 100% operacionais.
> - **CI em `main`:** run [`53016734668`](https://github.com/joaopaulo-rds/orcalivre/actions/runs/53016734668) verde em todos os 3 jobs (`Backend, Desktop Helpers & Importers`, `Frontend` e `Docker Compose Build`).

---

## ETAPA 22 (`v1.5.0`) — Melhorias Técnicas SINAPI & CUB (`%AS`, Comparativo 27 UFs e 8 Itens Excluídos do CUB) + Publicação da `v1.5.0`

> **Objetivo:** Adicionar 3 melhorias de alto valor técnico aproveitando dados que o OrçaLivre já coleta ou possui no banco, concluir a documentação e publicar a Release **`v1.5.0`**.

### 22.1 Percentual Atribuído de SP (`%AS`) nas Composições SINAPI
- [x] **Banco dual:** adicionar coluna opcional `pctAtribuidoSp Decimal?` em `ComposicaoPreco` (`backend/prisma/schema.prisma` + migration PostgreSQL + `backend/lib/sqliteMigrator.js` + `npm run prisma:generate` + `npm run db:sqlite:template`).
- [x] **Parsers em sincronia (100% retrocompatível com pacotes `.json.gz` antigos):** atualizar `importers/lib/` (`sinapiValidador.js`, `sinapiXlsxConverter.js`, `schema.js`) e os espelhos em `backend/lib/` (`sinapiValidador.js`, `sinapiPacoteImporter.js`, `pacoteSchema.js`) para detectar dinamicamente a subcoluna `%AS` abaixo de cada UF nas abas `CSD`/`CCD`, mantendo `pctAtribuidoSp` opcional (`null` quando ausente).
- [x] **Interface (`frontend/src/pages/Sinapi.tsx`):** no `ModalDetalhe`, quando `pctAtribuidoSp > 0`, exibir selo discreto (ex.: `35% atrib. SP`) com tooltip explicativo sobre o significado do `%AS` da Caixa.

### 22.2 Comparativo Rápido entre Estados (27 UFs) no SINAPI
- [x] **Backend (`backend/services/sinapiService.js`, `backend/routes/composicoes.js` e `backend/routes/insumos.js`):** criar endpoints `GET /api/composicoes/:codigo/comparativo-uf` e `GET /api/insumos/:codigo/comparativo-uf` retornando os preços das 27 UFs já salvos no banco local + menor preço (UF), maior preço (UF), média nacional e desvio percentual em relação à UF de referência.
- [x] **Frontend (`frontend/src/pages/Sinapi.tsx` — `ModalDetalhe`):** adicionar abas **`Detalhamento Analítico`** e **`Comparativo por Estado (27 UFs)`** com cards resumo (Menor / Média / Maior), gráfico de barras (Recharts) destacando a UF selecionada e tabela ordenada por preço.

### 22.3 Aviso Oficial dos 8 Itens Excluídos do CUB (ABNT NBR 12.721)
- [x] Criar `frontend/src/components/calculadora/itensExcluidosCub.ts` contendo a relação oficial do Item 8.3.5 da ABNT NBR 12.721:2006 (fundações especiais/submuramentos, elevadores, instalações especiais como ar-condicionado/incêndio/telefonia, obras complementares/urbanização/lazer, muros/terraplanagem, projetos/taxas/impostos, remuneração da construtora/BDI etc.).
- [x] Exibir quadro informativo (compatível com Modo Dark) na Etapa 5 (`frontend/src/components/calculadora/EtapaResultado.tsx`) e incluir nota técnica compacta/clean em `frontend/src/components/calculadora/EstimativaCubPDF.tsx`.

### 22.4 Documentação e Publicação da `v1.5.0`
- [x] Atualizar `README.md` (documentando Índices Econômicos INCC/IPCA/IGP-M, novas tools MCP, comparativo 27 UFs e `%AS`) e `CHANGELOG.md` (`## [1.5.0]`).
- [x] Rodar bateria completa de validação (`npm test` em `backend/`, `desktop/`, `importers/` e `mcp-server/`; `npx tsc --noEmit` e `npm run build` em `frontend/`).
- [x] Atualizar `"version": "1.5.0"` nos `package.json` (`frontend`, `backend`, `desktop`), fazer merge na `main`, criar e publicar a tag `v1.5.0`.

### Critérios de Aceite da Etapa 22
- [x] Testes automatizados cobrindo leitura de `%AS` (com retrocompatibilidade para pacotes antigos sem `%AS`), endpoints de comparativo entre UFs e auto-migração SQLite.
- [x] `npx tsc --noEmit`, `npm run build` e todos os `npm test` com 0 erros.
