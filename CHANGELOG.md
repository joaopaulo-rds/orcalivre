# Histórico de Alterações (Changelog) — OrçaLivre

Todas as novidades, melhorias e correções de cada versão do **OrçaLivre** são registradas neste arquivo.

> **Dica:** para baixar a versão mais recente para Windows, acesse a [página de Releases](https://github.com/joaopaulo-rds/orcalivre/releases/latest) ou use o botão **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop.

---

## [1.5.0] - 2026-12-31

### ✨ Novidades
- **Base e Dashboard de Índices Econômicos (`INCC-M`, `INCC-DI`, `IPCA`, `IGP-M`) (Etapas 19–20):**
  - Nova tabela dual `indices_economicos` (com auto-migração SQLite idempotente) e coletor oficial direto da API pública do **Banco Central (SGS)** — códigos verificados `7456` (`INCC-M`), `192` (`INCC-DI`), `433` (`IPCA`) e `189` (`IGP-M`), com janelamento desde `2008`, retentativa e proteção offline.
  - Nova tela **Dados → Índices Econômicos** (`/indices`) com **4 abas**: *Panorama & Evolução* (Base 100 / 12 meses), *Comparativo com o CUB Estadual*, *Matriz Mês × Ano & Sazonalidade* e *Calculadora de Reajuste de Orçamentos/Contratos* (valor livre ou puxando direto de um orçamento salvo, com memória de cálculo copiável), além de exportação **Excel (`.xlsx`)**, impressão **PDF clean/white-label** e suporte completo ao **Modo Dark**.
  - Resumo de registros de índices incluído no **Backup Local** (`/api/backup/info`).
- **Servidor MCP Atualizado para 23 Ferramentas (14 de Leitura):** novas tools `consultar_indices_economicos` e `calcular_reajuste_indice` para consultar séries históricas e reajustar orçamentos/contratos diretamente via conversa com IA.
- **Automação Mensal do SINAPI (Etapa 21):**
  - Novo downloader oficial em Node.js (`importers/sinapi-downloader.js`) com suporte a `--mes`/`--ano` e `--mais-recente`, cache local, validação de integridade do ZIP e conversão com as **4 Travas Fail-Closed** (limite `maxPreco` da Trava 3 calibrado para equipamentos pesados acima de R$ 1 milhão).
  - Novo workflow `.github/workflows/atualizar-sinapi-mensal.yml` (agendamento nos dias 12 e 22 + `workflow_dispatch`) com aborto seguro e alerta automático via Issue (`alerta-sinapi`) quando a Caixa bloqueia IPs de nuvem (`HTTP 403`), mantendo o plano B local/CLI e o upload manual na interface sempre disponíveis.
- **Percentual Atribuído de SP (`%AS`) nas Composições SINAPI (Etapa 22):**
  - Leitura dinâmica da subcoluna `%AS` nas abas `CSD`/`CCD` (convertendo frações `0..1` da Caixa para `0..100%`) e coluna opcional `pctAtribuidoSp` em `ComposicaoPreco` — **100% retrocompatível** com pacotes `.json.gz` antigos sem `%AS`.
  - Selo discreto `% atrib. SP` com tooltip explicativo na consulta SINAPI e no modal de detalhamento.
- **Comparativo Rápido entre Estados (27 UFs) no SINAPI (Etapa 22):**
  - Novos endpoints `GET /api/composicoes/:codigo/comparativo-uf` e `GET /api/insumos/:codigo/comparativo-uf` com menor preço, maior preço, média nacional, amplitude e desvios percentuais.
  - Aba **`Comparativo por Estado (27 UFs)`** no modal de composições (e abertura direta ao clicar em insumos), com 3 cards resumo, gráfico de barras Recharts destacando a UF selecionada e tabela ordenada com as 27 UFs.
- **Aviso Oficial dos 8 Itens Excluídos do CUB — ABNT NBR 12.721:2006 (Item 8.3.5) (Etapa 22):**
  - Quadro estruturado e compatível com Modo Dark na Etapa 5 da Calculadora CUB e nota técnica compacta/clean no PDF exportado (`EstimativaCubPDF`).

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.5.0.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização, com auto-migração idempotente das novas tabelas e colunas no SQLite.

---

## [1.4.1] - 2026-12-28

### 🔒 Licenciamento
- **Alteração de Licença para GNU AGPL v3 (`AGPL-3.0-only`):** o OrçaLivre passa a ser distribuído sob a **GNU Affero General Public License v3.0**, garantindo que o aplicativo permaneça gratuito e de código aberto para engenheiros, arquitetos, orçamentistas e construtoras, e exigindo que quaisquer modificações distribuídas ou hospedadas como serviço em rede (SaaS) mantenham o código-fonte aberto sob a mesma licença.

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.4.1.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Os pacotes oficiais **SINAPI** (`orcalivre-sinapi-2026-11.json.gz`) e **GOINFRA Obras Civis** (`orcalivre-goinfra-2026-08.json.gz`) estão anexados diretamente nesta Release para importação em **1 clique** pelo aplicativo.
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.4.0] - 2026-12-27

### ✨ Novidades
- **Base Oficial GOINFRA (Obras Civis — Goiás) Totalmente Integrada (Etapas 16–18):**
  - **Banco de Dados Dual Isolado:** 4 novas tabelas (`goinfra_atualizacoes`, `goinfra_insumos`, `goinfra_composicoes`, `goinfra_composicao_itens`) + colunas multi-base (`baseOrigem` em `orcamento_itens` e `mesReferenceGoinfra` / `anoReferenceGoinfra` em `orcamentos`) com auto-migração SQLite idempotente para upgrades seguros.
  - **Conversor `.xls` com 5 Travas de Integridade Fail-Closed (`importers/goinfra-to-package.js`):** validação real de cabeçalhos, coerência de data-base, volume mínimo, prova real matemática Sintético × Analítico e consistência Sem/Com Desoneração (`T349`/`T348`).
  - **Pacote Oficial `orcalivre-goinfra-2026-08.json.gz`:** anexado diretamente nesta Release para importação em **1 clique** via **Administração → Importar GOINFRA** (`1.955` composições, `1.860` insumos e `9.391` itens analíticos).
  - **Novas Telas `Base GOINFRA` (`/goinfra`) e `Importar GOINFRA` (`/admin/goinfra-import`):** busca inteligente multi-palavra com `"Não contém"`, filtro por grupo, alternância Sem/Com desoneração, modal analítico `(B) Mão de Obra` e `(C) Materiais`, download 1-clique das Releases do GitHub e upload múltiplo drag-and-drop dos `.xls` da GOINFRA.
- **Orçamentos Multi-Base (`SINAPI + GOINFRA + Base Própria`):** misture livremente serviços de diferentes bases no mesmo orçamento (mesmo com códigos numéricos iguais), com badge visual `GOINFRA`, atualização independente de preços (`atualizar-precos-sinapi` / `atualizar-precos-goinfra`) e conversão segura para `BP-XXXX` ao editar itens oficiais.
- **Motor Unificado de Explosão Recursiva:** `Dashboard`, `Central de Relatórios` (PDFs/Excel/Planilha de Cotação), `Boletim de Medição` e `Cronograma Automático` (extraindo horas reais da seção `(B) Mãos-de-obra`) agora consolidam itens SINAPI, GOINFRA e Base Própria juntos sem colisão.
- **Base Própria Multi-Base:** seletor **`SINAPI` | `GOINFRA`** no buscador de insumos e no modal de importação de composição oficial.
- **Compartilhamento `.orcalivre` Multi-Base (Retrocompatível):** preserva `baseOrigem` em cada item e `mesReferenceGoinfra` / `anoReferenceGoinfra` no orçamento, mantendo inferência automática para arquivos `.orcalivre` antigos.
- **Servidor MCP Atualizado com GOINFRA (21 Ferramentas — 12 de Leitura):** novas tools `buscar_goinfra` e `detalhar_composicao_goinfra`, suporte a `baseOrigem: "GOINFRA"` em `adicionar_itens_em_lote`, referências GOINFRA auto-resolvidas em `criar_composicao_base_propria`, `baseOrigem` em `obter_orcamento` / `obter_curva_abc_e_resumo` e perfil `goinfra_obras_civis` no BDI TCU.
- **Perfil `GOINFRA (Obras Civis)` na Calculadora de BDI:** referência pré-pronta baseada no Acórdão TCU 2622/2013 (`22,53%` sem desoneração / `28,70%` com CPRB `4,50%`).

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.4.0.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Para carregar a tabela **GOINFRA Obras Civis (Agosto/2026 — T349/T348)**, basta abrir **Administração → Importar GOINFRA** e clicar em baixar (o pacote `orcalivre-goinfra-2026-08.json.gz` desta Release é detectado automaticamente!).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.3.2] - 2026-12-26

### ✨ Novidades
- **Numeração Automática de Páginas (`Página X de Y`):** todos os PDFs gerados no Desktop agora incluem rodapé discreto com identificação do relatório e paginação `Página X de Y` (margem inferior dedicada de `12 mm`).
- **Cronograma WBS + Gráfico de Gantt Unificados (Padrão MS Project):** a impressão própria do **`Cronograma`** foi reestruturada para exibir a planilha WBS e as barras econômicas de Gantt **lado a lado na mesma linha**, com cabeçalho de meses calendário repetido automaticamente em quebras de página (ex.: 120 tarefas em **1 única folha A1 Retrato**).
- **Dashboard Executivo Empilhado + Seletor `Top 30` / `Todos`:** no PDF do **`Dashboard`**, as seções agora são empilhadas em **100% da largura** (sem colunas espremidas), com nova opção para imprimir **Top 30 materiais** (padrão compacto) ou lista completa — reduzindo um orçamento grande de **188 para 2 páginas em A3**.

### 🛠️ Melhorias e Correções
- **Fim Definitivo da Borda e Fundo Preto (`#0b1120`) no Electron:** antes de `printToPDF` (e `Ctrl+P`), a cor de fundo nativa da janela é alternada temporariamente para `#ffffff` e restaurada no bloco `finally`, garantindo **0% de borda escura** mesmo ao imprimir diretamente do Modo Dark.
- **Preenchimento de 100% em `A4 / A3 / A2 / A1`:** removida a propriedade legada `marginType` de `margins` no Electron 33+, ativado `preferCSSPageSize: true` e eliminados `max-width` fixos e regras `@page` conflitantes dos componentes para aproveitar integralmente toda a largura da folha sem encolhimento centralizado.
- **Reset Real do Tema React & Tipografia Nítida:** `ThemeProvider` agora expõe override síncrono de impressão (`setPrintLightOverride` / `isPrinting`) com desativação automática de animações Recharts (`isAnimationActive={!isPrinting}`), eliminando **células pretas nos heatmaps**, **tooltips flutuantes presos** e gráficos incompletos. Tipografia de impressão padronizada em `DM Sans` (`font-variant-numeric: tabular-nums`, `font-synthesis-weight: none`), acabando com o *faux-bold* borrado de `DM Mono`.
- **`Cronograma Físico-Financeiro` Sem Corte de Meses:** `<colgroup>` proporcional e escala por tamanho de papel garantem todos os meses visíveis na largura total (ex.: 12 meses + Curva S + Notas Técnicas + 2 assinaturas em **1 única folha A2 Retrato**).
- **`Histórico CUB & Materiais` Clean e Completo:** cabeçalho white-label consistente, todas as **15 colunas** da Matriz Mês × Ano visíveis sem corte e sem células pretas, e *Material × Mão de Obra* com 2 gráficos e tabela de ciclos em 1 folha A4.
- **`Curva ABC dos Materiais` Compacta e Econômica:** coluna `QTD TOTAL` formatada com **2 casas decimais**, larguras percentuais ampliadas (sem quebra de valores nem corte no cabeçalho `CL.`) e cards/badges neutros econômicos de tinta (reduzindo de **23 para 10 páginas** em A4).

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.3.2.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.3.1] - 2026-12-26

### ✨ Novidades
- **Exportação Nativa de PDFs Vetoriais no Desktop (`A4 / A3 / A2 / A1` sempre Retrato):** novo IPC Electron `exportarPdfPagina` usando dimensões ISO exatas em polegadas (funciona mesmo sem driver de plotter instalado no Windows) e fallback automático via `@page` dinâmico no modo Servidor/navegador.
- **Nomes Automáticos Padronizados para PDFs:** diálogo de salvar já preenchido com `<Cliente>-<Relatorio>.pdf` (ex.: `JoaoPaulo-OrcamentoAnalitico.pdf`, `JoaoPaulo-MaterialxMaodeObra.pdf`, `JoaoPaulo-Cronograma.pdf`, `JoaoPaulo-Dashboard.pdf`, `JoaoPaulo-BoletimMedicao1.pdf` e `HistoricoCUB-GO-InflacaoMesAno.pdf`), evitando sobrescritas.
- **Impressão Própria e Econômica do `Cronograma` (`/cronograma`):** novos botões **`Expandir tudo`** / **`Recolher tudo`** e modal **`PDF / Imprimir`** que gera o próprio Cronograma (Planilha WBS + Gráfico de Gantt econômico em tinta, com opção de incluir Curva S desligada por padrão) em folhas **`A4`, `A3`, `A2` e `A1` (Retrato)**.
- **Impressão / PDF do `Dashboard` (`/dashboard`):** novo botão e modal **`PDF / Imprimir`** com folhas **`A4`, `A3` e `A2` (Retrato)**, cabeçalho white-label e opção de incluir a seção *Composições Abertas*.
- **`Cronograma Físico-Financeiro` em `A4 / A3 / A2` (Retrato):** seletor de tamanho de papel na barra superior com escala proporcional para caber confortavelmente em 1 folha.

### 🛠️ Melhorias e Correções
- **Fim da Borda Preta Grossa e Margens Mínimas Brancas em Todos os PDFs:** reset completo dos tokens de cor em `@media print` (incluindo remoção temporária da classe `html.dark` durante exportação/impressão e `Ctrl+P`), fundo 100% branco, zero `box-shadow` e margens de `6mm`.
- **Reorganização da Barra Lateral e Breadcrumbs:** grupos reorganizados em **`FERRAMENTAS`** (*Orç. Paramétrico*, *Orçamentos*, *Cronograma*, *Medições*, *Relatórios*, *Dashboard*), **`DADOS`** (*Clientes*, *Base SINAPI*, *Base Própria*, *Histórico CUB*) e **`ADMINISTRAÇÃO`**, com breadcrumbs alinhados e legíveis no Modo Dark.
- **Performance do `Admin CUB`:** endpoint `GET /api/cub/estados-disponiveis?paginado=true` retrocompatível e tabela *Dados Disponíveis no Banco* paginada (25 itens/página) com filtros por **Estado (UF)**, **Ano** e **Modalidade**, eliminando o travamento com 6.548+ registros.
- **Alinhamento Centralizado e Contraste Dark Mode:** páginas `Importar SINAPI`, `Backup Local`, `Minha Conta` e `Admin Convites` centralizadas em `max-w-5xl` (`1024px`) e correções finais de contraste em modais, breadcrumbs e variáveis fixas (`var(--slate-*)`, `var(--brand-*)`, `var(--red-600)`) em `AppShell`, `OrcamentoPage`, `OrcamentosPage`, `Cronograma` e `MedicoesPage`.

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.3.1.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.3.0] - 2026-12-25

### ✨ Novidades
- **Integração com IAs via Servidor MCP Local (`mcp-server/`):** conecte **Claude Desktop**, **Antigravity**, **Cursor** ou **VS Code** diretamente ao OrçaLivre — 100% local, gratuito e sem precisar instalar Node.js no Windows (o Desktop executa o próprio `OrçaLivre.exe` com `ELECTRON_RUN_AS_NODE=1`).
- **19 Ferramentas de Alto Nível Validadas:**
  - **10 ferramentas de leitura/análise:** `listar_clientes`, `listar_orcamentos`, `obter_orcamento`, `buscar_sinapi`, `detalhar_composicao_sinapi`, `listar_base_propria`, `detalhar_base_propria`, `obter_curva_abc_e_resumo`, `consultar_historico_cub` e `consultar_historico_insumos_cub`.
  - **9 ferramentas de criação/edição validada:** `criar_cliente`, `criar_orcamento`, `adicionar_capitulo`, `adicionar_itens_em_lote`, `atualizar_item_orcamento`, `remover_item_orcamento` (somente item individual nível 3), `atualizar_bdi_orcamento` (simples ou TCU), `criar_composicao_base_propria` e `gerar_cronograma_automatico`.
- **Live Sync em Tempo Real (Sem F5):** escrita feita via MCP grava sinal atômico `.mcp-sync.json`, o backend Desktop (SQLite em **WAL Mode**) transmite via SSE (`/api/config/eventos-sync`) e a interface atualiza automaticamente com toast discreto.
- **Configuração 1-Clique em `Minha Conta → Integração com IAs (MCP)`:**
  - Botão **`Configurar automaticamente no Claude Desktop`** (mescla apenas `mcpServers.orcalivre` e cria backup `.bak`).
  - Botão **`Copiar configuração MCP`** para Antigravity, Cursor e VS Code.
  - Botão **`Testar conexão MCP`** (executa handshake JSON-RPC real).
  - Alternador entre escrita validada e **Modo somente leitura** (`ORCALIVRE_MCP_READONLY=true`).
- **Travas de Segurança:** zero SQL cru, proibição absoluta de exclusões destrutivas (excluir orçamento, cliente, medição ou restaurar backup) e validação contra códigos SINAPI inventados.

### 💡 Exemplos Prontos para Testar na sua IA
- *"Crie um orçamento para o cliente João Silva, casa térrea de 120 m² em GO, estrutura PCI Caixa, sem desoneração e BDI TCU padrão."*
- *"Pesquise na base SINAPI serviços de fundação em estaca escavada e alvenaria de bloco cerâmico 9×19×19, e adicione com as quantidades X e Y nos capítulos certos."*
- *"Monte uma composição própria na minha Base Própria para muro de arrimo usando esses insumos do SINAPI e insira no orçamento."*
- *"Gere o cronograma automático começando em 01/03/2027 e me diga qual é o mês de maior desembolso."*
- *"Analise a Curva ABC de Materiais deste orçamento e me diga os 5 insumos que mais pesam no custo, comparando com a inflação deles no Histórico CUB."*

### 🛠️ Melhorias Técnicas
- Extraída camada de domínio compartilhada em `backend/services/` (`bdiService`, `clientesService`, `sinapiService`, `basePropriaService`, `orcamentosService`, `cronogramaService`, `analiseOrcamentoService`, `cubHistoricoService`) reutilizada pelo Express e pelo servidor MCP.
- SQLite configurado com `PRAGMA journal_mode = WAL`, `busy_timeout = 5000`, `synchronous = NORMAL` e retry ampliado para acesso concorrente seguro.
- CI/CD atualizado para testar `mcp-server/` e empacotá-lo no instalador Windows `.exe`.

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.3.0.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.2.1] - 2026-12-25

### 🛠️ Melhorias e Correções
- **Modo Dark padronizado no `Histórico CUB & Materiais`:** fundo raiz corrigido para seguir o tema (`--bg-app`), todas as 6 abas (Evolução Histórica, Inflação & Mês×Ano, Material × Mão de Obra, Materiais & Insumos, Ranking Estadual e Reajuste pelo CUB), barra de filtros, dropdowns, KPIs, tabelas, tooltips e modais migrados para os tokens semânticos oficiais do OrçaLivre (`--bg-surface`, `--bg-subtle`, `--bg-elevated`, `--border-color`, `--text-*`).
- **Série e textos de gráficos mais legíveis no Modo Dark:** paleta dinâmica `getCoresSeries(isDark)` evitando tons escuros sobre fundo dark (4ª cor ajustada para `#36adc6`), rótulos de Material/Mão de Obra mais luminosos e traços vazios em heatmaps mais nítidos.
- **Reforço global de contraste em alertas e erros:** tokens `--red-bg` (`#3b1116`), `--red-text` (`#fecaca`) e `--red-border` (`#991b1b`), além de `--green-*`, `--amber-*` e `--info-*` calibrados no Modo Dark para leitura confortável em todas as mensagens de erro, validação e aviso.
- **Varredura geral de textos ilegíveis e cores fixas em todas as páginas:**
  - **Medições (`MedicoesPage`):** estados vazios, carregando, botão Excluir e modal de confirmação migrados para tokens de tema.
  - **Orçamentos e Editor (`OrcamentosPage` / `OrcamentoPage`):** alertas de erro, separador de menu, modal de exclusão CUB, rodapé de edição de item, estado vazio, botão *Atualizar preços SINAPI* e badge `PRÓPRIA` padronizados.
  - **Cronograma (`Cronograma`):** modais de *Reagendar Obra* e *Predecessoras* (caixas informativas, labels, inputs, resultados de busca e chips) adaptados ao Modo Dark.
  - **Dashboard (`Dashboard`):** cor de descrição das subcomposições abertas corrigida para `var(--text-primary)` (evitando texto escuro sobre fundo dark).
  - **Demais telas:** correções de contraste em `BasePropria`, `ModalImportarOrcamento`, `AdminConvitesPage`, `AdminCub`, `CalculadoraCubPage`, etapas da Calculadora CUB, `Sinapi` e `Clientes`.
- **Folha A4 dos relatórios intacta:** pré-visualização e impressão/PDF continuam 100% em fundo branco e texto escuro.

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.2.1.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.2.0] - 2026-12-23

### ✨ Novidades
- **Boletim de Medição de Obra (Previsto × Realizado):** nova tela **Medições** na barra lateral com criação de medições sequenciais (`1ª`, `2ª`, `3ª`...), 4 KPIs no topo (*Orçado*, *Acumulado Anterior*, *Medido Agora* e *Saldo*), planilha hierárquica com cálculo automático entre quantidade e `%`, fechamento imutável para histórico e exportação em **PDF clean** (com bloco de 2 assinaturas) e **Excel (`.xlsx`)**.
- **Dashboard Interativo Histórico CUB & Materiais (2008–Atual):** nova tela **Histórico CUB** com 6 abas completas:
  1. **Evolução Histórica:** comparação multi-estado ou multi-projeto em `R$/m²` ou **Índice Base 100**.
  2. **Inflação & Matriz Mês×Ano:** gráfico anual e tabela heatmap de valores ou variações mensais.
  3. **Material × Mão de Obra:** curvas sobrepostas, spread bicolor e detecção automática de **viradas e ciclos históricos**.
  4. **Materiais & Insumos (29 itens):** evolução de preços, ranking de inflação e comparativo estadual do Lote Básico ABNT NBR 12721.
  5. **Ranking Estadual:** slider temporal (`2008 → atual`) comparando estados e Média Brasil.
  6. **Reajuste pelo CUB:** calculadora prática com memória de cálculo copiável/imprimível.
  - Exportação **Excel (`.xlsx`)** e **PDF/Impressão** em todas as abas.
- **Base Histórica CUB & 29 Insumos em 1 Clique:** sincronização direta com a release `dados-cub` (22 UFs, `2008–Atual`, com atualizações incrementais mensais automáticas via GitHub Actions), protegida por **6 travas matemáticas de integridade** no CUB e **4 travas** no SINAPI.
- **Modo Dark Completo:** temas **Claro**, **Escuro** e **Seguir o Windows** em todas as telas, modais e gráficos (alternador rápido na barra lateral e seletor completo em *Minha Conta*), sincronizado com a barra de título nativa do Windows e mantendo sempre a folha A4 dos relatórios **100% branca** para impressão/PDF.

### 🛠️ Melhorias e Correções
- **Auto-migração SQLite automática:** ao atualizar da `v1.0.0` ou `v1.1.0` para a `v1.2.0`, as novas tabelas (`medicoes`, `medicao_itens`, `cub_insumos`, `cub_insumo_precos`) e a coluna `possuiComposicao` são criadas automaticamente preservando 100% dos dados locais.
- **Janela e Splash nativas:** sincronização da tela de Splash e do fundo inicial da janela Electron com o tema escolhido (evita flash branco ao abrir no modo escuro).

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.2.0.exe`** abaixo (ou clique em **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop).
- Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente durante a atualização.

---

## [1.1.0] - 2026-12-21

### ✨ Novidades
- **Nova Identidade Visual:** nova logo oficial (*Casa + `$`*), ícone multi-resolução do Windows (barra de tarefas, barra de título e instalador), barra lateral limpa somente com texto em fonte maior e padronização visual **azul-petróleo** em todas as telas e modais.
- **Perfil Profissional e Relatórios White-Label Clean:** cadastro de logo da empresa, CNPJ/CPF, CREA/CAU/CRT, responsável técnico e contato em **Minha Conta** (com pré-visualização ao vivo). Todos os 6 relatórios, o PDF do CUB e o Excel agora saem em visual limpo e profissional, sem marca do app e com **bloco de 2 assinaturas**.
- **Editor de Orçamento Pro:** Calculadora de **BDI no padrão TCU**, observações/validade/condições de pagamento editáveis, reordenação de capítulos e itens (`↑/↓`) e controle de status do orçamento.
- **Exportações Avançadas:** Excel dedicado por tipo de relatório (incluindo **Planilha de Cotação**) e **Cronograma Físico-Financeiro** em PDF e Excel.
- **Compartilhamento de Orçamento Editável (`.orcalivre`):** exporte e importe orçamentos completos entre computadores.
- **Automação SINAPI & CUB:** download direto de pacotes oficiais das Releases do GitHub, upload direto do `.zip` da Caixa (sem PowerShell) e exportação de pacotes.
- **Desktop Confiável:** **Backup Automático Rotativo** ao fechar o app (com restauração em 1 clique) e aviso discreto + atualização 1-clique em **Minha Conta**.

### 🛠️ Melhorias e Correções
- Auto-migração SQLite idempotente para bancos existentes da `v1.0.0` sem perda de dados.
- Correção de largura na tela de **Clientes**, eliminação do erro `404` falso quando nenhuma tabela SINAPI foi importada e correção de avisos de `key` no React.

### 📥 Como instalar ou atualizar
- Baixe e execute **`OrcaLivre-Setup-1.1.0.exe`** abaixo. Seus dados locais em `%APPDATA%\OrcaLivre\` são preservados automaticamente.

---

## [1.0.0] - 2026-12-20

### 🚀 Lançamento Inicial
- **Modo Desktop Windows (Electron + SQLite):** instalador `.exe` 100% local e offline, sem necessidade de login ou servidor.
- **Modo Servidor / Docker (PostgreSQL + JWT):** arquitetura multi-tenant pronta para equipe em nuvem ou rede local.
- **Orçamentos por Capítulos:** integração completa com a base **SINAPI (Caixa)** e **Base Própria** de composições e insumos.
- **Calculadora Paramétrica CUB (ABNT NBR 12721):** estimativa rápida por área, estado e projeto-padrão com geração de PDF.
- **Cronograma Físico-Financeiro** (Gantt e Curva S), **Cadastro de Clientes**, **6 Relatórios Profissionais** e **Backup Local**.
- **Conversores `/importers`:** ferramentas isoladas para conversão de planilhas SINAPI e relatórios CUB.

### 📥 Como instalar
- Baixe e execute **`OrcaLivre-Setup-1.0.0.exe`** abaixo.
