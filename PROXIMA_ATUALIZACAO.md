# Plano Mestre da Próxima Atualização — OrçaLivre (`v1.1.0` + `v1.2.0`)

> **Como usar este arquivo em uma nova conversa:**
> Para executar uma etapa, abra uma nova conversa e diga:
> *"Leia o `RELATORIO_APP.md` e o `PROXIMA_ATUALIZACAO.md` e execute a Etapa X."*
>
> **Regra de progresso:** Ao concluir cada etapa, a IA deve marcar os checkboxes `- [x]` correspondentes neste arquivo, validar build/testes conforme os critérios de aceite da etapa e deixar o aplicativo 100% funcional antes de encerrar.
>
> **Versão atual publicada:** `v1.0.0` · **Repositório:** `https://github.com/joaopaulo-rds/orcalivre`

---

## Painel Geral das Etapas

### Release `v1.1.0` (7 Etapas Sequenciais)
- [x] **Etapa 1** — Identidade Visual: Nova Logo Oficial (Opção D), Ícone do Windows, Sidebar e Padronização Visual + Polimentos Iniciais
- [x] **Etapa 2** — Banco de Dados Dual (`v1.1.0` + Auto-Migração SQLite), Perfil Profissional ("Minha Conta") e Relatórios White-Label Clean
- [x] **Etapa 3** — Editor de Orçamento Pro: Calculadora BDI (TCU), Observações/Validade Editáveis, Reordenação (`↑/↓`) e Status do Orçamento
- [x] **Etapa 4** — Exportações Avançadas: Excel Dedicado por Relatório (com Planilha de Cotação) e Cronograma Físico-Financeiro (PDF e Excel)
- [x] **Etapa 5** — Compartilhamento de Orçamento Editável (Exportar e Importar arquivo `.orcalivre`)
- [x] **Etapa 6** — Automação SINAPI & CUB (Zero PowerShell: GitHub Releases, Upload `.zip` da Caixa e Exportação de Pacotes)
- [ ] **Etapa 7** — Desktop Confiável (Backup Automático Rotativo + Aviso de Nova Versão), Atualização de CI/CD e Publicação da `v1.1.0` *(implementada e empacotada; aguardando validação local do `.exe` e autorização para merge/tag/push)*

### Release Futura `v1.2.0` (2 Etapas Planejadas)
- [ ] **Etapa 8 (`v1.2.0`)** — Módulo Boletim de Medição de Obra (Previsto × Realizado)
- [ ] **Etapa 9 (`v1.2.0`)** — Modo Dark Completo (`Claro` / `Escuro` / `Seguir o Windows`) com Preservação da Folha A4 Branca nos Relatórios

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
- [ ] **Validação final completa (pré-release `v1.1.0`):**
  - [x] Rodar `npm test` em `backend/` e `importers/`.
  - [x] Rodar `npx tsc --noEmit` e `npm run build` em `frontend/` (0 erros).
  - [ ] Gerar e testar localmente o instalador `OrcaLivre-Setup-1.1.0.exe` no Windows: *(gerado em `desktop/release/OrcaLivre-Setup-1.1.0.exe`; aguardando teste manual abaixo)*
    - Verificar **ícone Opção D** na barra de tarefas, barra de título, atalho da Área de Trabalho, Menu Iniciar e instalador.
    - Testar abertura sobre um `orcalivre.db` antigo da `v1.0.0` (upgrade real sem perda de dados).
    - Testar fluxo completo: Perfil em Minha Conta → Orçamento com BDI TCU + Observações + Reordenação + Status → Exportar/Importar `.orcalivre` → Relatórios White-Label (PDF A4 + Excel com Cotação) → Cronograma Físico-Financeiro → Download SINAPI do GitHub → Backup Automático ao fechar.
  - [ ] Fazer merge das branches na `main`, criar tag `v1.1.0` e fazer `git push origin main --tags` para o GitHub Actions gerar e anexar `OrcaLivre-Setup-1.1.0.exe` na Release!

---

## ETAPA 8 (Futura — `v1.2.0`) — Módulo Boletim de Medição de Obra (Previsto × Realizado)

> **Escopo separado para `v1.2.0`:** Módulo novo de maior porte (2 novas tabelas no banco, nova tela na barra lateral e novo relatório oficial). Implementar somente após estabilizar e publicar a `v1.1.0`.

### 8.1 Banco de Dados Dual (`schema.prisma` + `schema.sqlite.prisma` + `sqliteMigrator.js`)
- [ ] **Model `Medicao`:** `id`, `orcamentoId`, `empresaId`, `numero` (sequencial por orçamento: `1`, `2`, `3`...), `descricao` (ex.: `"1ª Medição — Fundação"`), `dataInicio`, `dataFim`, `status` (`"ABERTA"` | `"FECHADA"`), `observacoes`, `valorTotalMedido`, `createdAt`, `updatedAt`.
- [ ] **Model `MedicaoItem`:** `id`, `medicaoId`, `orcamentoItemId`, `quantidadeMedida`, `percentualMedido`, `valorMedido` (com constraint/validação para não ultrapassar 100% ou alertar aditivo se exceder o orçado).

### 8.2 Backend (`backend/routes/medicoes.js`)
- [ ] CRUD completo protegido por `autenticar` + `empresaId`:
  - `GET /api/medicoes/orcamento/:orcamentoId` (lista medições do orçamento + resumo acumulado)
  - `POST /api/medicoes` (cria nova medição `ABERTA` bloqueando se já existir outra medição aberta no mesmo orçamento)
  - `GET /api/medicoes/:id` (retorna árvore do orçamento cruzada com acumulado anterior, medição atual e saldo restante)
  - `PUT /api/medicoes/:id/itens` (salva lançamentos em lote enquanto `status === 'ABERTA'`)
  - `POST /api/medicoes/:id/fechar` (trava a medição como `FECHADA` para histórico imutável e atualiza `% concluído` correspondente no Cronograma, se desejado)
  - `DELETE /api/medicoes/:id` (permitido apenas para a última medição se estiver `ABERTA`)

### 8.3 Frontend (`frontend/src/pages/MedicoesPage.tsx` + Sidebar + Relatórios)
- [ ] **Sidebar (`AppShell.tsx`):** novo item **`Medições`** (`/medicoes`) na seção `Principal`, logo abaixo de `Cronograma` (+ atalho direto em orçamentos com status `Aprovado` ou `Em Obra`).
- [ ] **Tela de Medições:**
  - Seletor de orçamento + lista de medições (`1ª Medição`, `2ª Medição`...) + botão **`+ Nova Medição`** (modal com período e descrição).
  - **4 KPIs no topo:** `Valor Total Orçado` · `Acumulado Anterior` · `Medido nesta Medição` · `Saldo a Executar`.
  - **Planilha hierárquica (Capítulos → Itens):** colunas `Item | Qtd. Orçada | Acumulado Anterior (%) | Medido Agora (Qtd.) | Medido Agora (%) | Valor a Receber (R$) | Saldo` — digitar quantidade calcula `%` e digitar `%` calcula quantidade automaticamente!
  - Botões **`Salvar rascunho`**, **`Fechar Medição`**, **`PDF (Boletim de Medição)`** (usando `RelatorioCabecalhoClean` + `RelatorioAssinaturas` em 2 colunas) e **`Excel (.xlsx)`**.

---

## ETAPA 9 (Futura — `v1.2.0`) — Modo Dark Completo (`Claro` / `Escuro` / `Seguir o Windows`) 🌙

> **Objetivo:** Oferecer tema escuro nativo e confortável em todas as telas do OrçaLivre (incluindo a tela de Medições da Etapa 8), mantendo a paleta azul-petróleo da marca e garantindo que a folha A4 dos relatórios continue **sempre branca como papel** na pré-visualização e na impressão/PDF.

### 9.1 Infraestrutura de Temas (`frontend/tailwind.config.js` + `ThemeProvider` + `AppShell.tsx`)
- [ ] Ativar `darkMode: 'class'` em `frontend/tailwind.config.js`.
- [ ] Criar `frontend/src/lib/theme.tsx` (`ThemeProvider` + hook `useTheme`) suportando 3 modos: **`light`** (*Claro*), **`dark`** (*Escuro*) e **`system`** (*Seguir o Windows* via `window.matchMedia('(prefers-color-scheme: dark)')`), persistindo a escolha em `localStorage` (`orcalivre_theme`) e aplicando a classe `dark` em `document.documentElement` antes da primeira pintura (script inline leve em `frontend/index.html` para evitar flash branco ao abrir no modo escuro).
- [ ] Criar tokens semânticos de cor no `:root` e em `html.dark` em `AppShell.tsx` (`--bg-app`, `--bg-surface`, `--bg-subtle`, `--bg-hover`, `--border-color`, `--text-primary`, `--text-secondary`, `--text-muted`, `--input-bg`) para que todos os blocos `const CSS` alternem automaticamente.

### 9.2 Sincronização com Electron (`desktop/main.js` + `desktop/preload.js`)
- [ ] Expor `setNativeTheme(mode: 'light' | 'dark' | 'system')` via `desktop/preload.js` chamando `nativeTheme.themeSource = mode` em `desktop/main.js`, para que a barra de título/menus nativos do Windows e o fundo inicial da janela acompanhem o tema escolhido (e salvar também em `desktop-settings.json` para a tela de Splash respeitar o tema já na abertura).

### 9.3 Controles na Interface
- [ ] **Barra Lateral (`AppShell.tsx`):** botão discreto no rodapé da sidebar (acima do bloco da empresa) para alternar rapidamente entre **Claro** e **Escuro** em 1 clique.
- [ ] **Página `Minha Conta` (`MinhaContaPage.tsx`):** card **`Aparência`** com seletor completo de 3 opções: **`Claro`** · **`Escuro`** · **`Seguir o Windows`**.

### 9.4 Varredura de Telas, Modais, Gráficos e Regra de Ouro dos Relatórios
- [ ] Adaptar **todas** as páginas e modais (`Dashboard`, `OrcamentosPage`, `OrcamentoPage`, `Clientes`, `Cronograma`, `CalculadoraCubPage`, `Sinapi`, `BasePropria`, `Relatorios` [somente a casca/listagem], `AdminCub`, `AdminSinapiImport`, `BackupPage`, `MinhaContaPage`, `MedicoesPage`, `LoginPage`, `CadastroPage`), eliminando cores claras fixas (`bg-white`, `#ffffff`, `#f8fafc`, `#0f172a`) onde devem usar tokens semânticos / classes `dark:*`.
- [ ] **Inputs, Selects, Tabelas e Modais:** garantir contraste adequado (texto claro em fundo escuro `#0f172a` / `#1e293b`, bordas `#334155`, foco em `#36adc6`) e `<option>` de selects legíveis no Windows.
- [ ] **Gráficos e Gantt (`Cronograma.tsx` + `Dashboard.tsx`):** adaptar cores de grade, eixos, legendas e tooltips do **Recharts** (Curva S) e das barras/colunas do Gantt para leitura confortável no modo escuro.
- [ ] **REGRA DE OURO — Folha A4 dos Relatórios sempre branca:** isolar o container da folha imprimível dos relatórios (`RelatorioAnaliticoView`, `ResumoPorCapituloView`, `CurvaAbcView`, `CurvaAbcMateriaisView`, `MaterialVsMaoDeObraView`, `ComposicoesAbertasView`, `CronogramaFisicoFinanceiroView` e `BoletimMedicaoView`) em uma classe fixa clara (`.relatorio-papel-a4`), garantindo que a pré-visualização e o `@media print` permaneçam **100% fundo branco e texto escuro** mesmo com o app no Modo Dark.

### Critérios de Aceite da Etapa 9
- Alternar entre `Claro`, `Escuro` e `Seguir o Windows` funciona instantaneamente em todas as 15+ páginas sem recarregar, sem flash branco ao reabrir e sem nenhum texto/input/select ilegível.
- A folha A4 dos relatórios continua 100% branca e fiel à impressão mesmo no Modo Dark.
- `npx tsc --noEmit` e `npm run build` sem erros; bump para `v1.2.0` ao concluir Etapas 8 e 9.
