# Histórico de Alterações (Changelog) — OrçaLivre

Todas as novidades, melhorias e correções de cada versão do **OrçaLivre** são registradas neste arquivo.

> **Dica:** para baixar a versão mais recente para Windows, acesse a [página de Releases](https://github.com/joaopaulo-rds/orcalivre/releases/latest) ou use o botão **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop.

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
