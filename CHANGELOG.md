# Histórico de Alterações (Changelog) — OrçaLivre

Todas as novidades, melhorias e correções de cada versão do **OrçaLivre** são registradas neste arquivo.

> **Dica:** para baixar a versão mais recente para Windows, acesse a [página de Releases](https://github.com/joaopaulo-rds/orcalivre/releases/latest) ou use o botão **Baixar e instalar nova versão** em **Minha Conta** no aplicativo Desktop.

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
