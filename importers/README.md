# OrçaLivre — Conversores Oficiais (`/importers`)

Esta pasta isola os conversores responsáveis por transformar arquivos externos (planilhas XLSX da Caixa para **SINAPI** e PDFs/TXTs do Relatório 5 da CBIC/Sinduscon para **CUB**) nos **formatos abertos intermediários v1** do OrçaLivre.

Assim, o aplicativo principal (`frontend/` + `backend/`) não depende exclusivamente do layout bruto desses órgãos: se a Caixa ou algum Sinduscon mudar o formato de publicação, basta ajustar os scripts aqui e gerar um novo pacote para publicação no GitHub Releases.

---

## Como executar

Os scripts tentam usar `importers/node_modules` e, se não existir, fazem fallback automático para `backend/node_modules`. Para rodar de forma isolada, execute `npm install` dentro de `importers/`.

### Converter SINAPI (XLSX Caixa → `.json.gz`)

```bash
node importers/sinapi-to-package.js --arquivo=SINAPI_Referencia_2026_01.xlsx --mes=1 --ano=2026 --saida=orcalivre-sinapi-2026-01.json.gz
```

Opções:
- `--arquivo` / `--entrada`: caminho da planilha oficial `.xlsx`.
- `--mes` / `--ano`: referência (opcional se estiver no nome do arquivo, ex.: `2026_01`).
- `--saida`: caminho do pacote gerado (padrão: `orcalivre-sinapi-AAAA-MM.json.gz`).
- `--sem-gzip`: gera JSON sem compactação.

> **Garantia de integridade:** apenas as abas `ISD`/`ICD` (insumos) e `CSD`/`CCD` (composições) são lidas. As abas `ISE`/`CSE` (sem encargos) são ignoradas e **nunca** sobrescrevem os preços de `ISD`/`CSD`.

### Baixar e Converter SINAPI Direto da Caixa (`sinapi-downloader.js`)

Baixa automaticamente o `.zip` oficial (`SINAPI-AAAA-MM-formato-xlsx.zip`) da Caixa Econômica Federal com headers de navegador, gerenciamento de cookies, proteção anti-loop, cache local validado, extração segura contra Zip Slip e execução das **4 Travas Fail-Closed**:

```bash
# Busca automaticamente a competência mais recente (mês atual ou anterior)
node importers/sinapi-downloader.js --mais-recente

# Competência específica com verificação de salto anômalo (Trava 4)
node importers/sinapi-downloader.js --mes=11 --ano=2026 --base-anterior=orcalivre-sinapi-2026-10.json.gz
```

Principais opções:
- `--mais-recente` / `--tentar-meses=2`: testa mês atual e volta meses anteriores em caso de HTTP 404.
- `--mes=MM --ano=AAAA`: baixa uma competência específica.
- `--out-dir=DIR` / `--saida=CAMINHO`: onde salvar o `.json.gz`.
- `--cache-dir=DIR` / `--sem-cache`: gerencia reaproveitamento de ZIPs já baixados.
- `--ja-publicados=2026-11,2026-10` / `--forcar`: evita reprocessar competências já publicadas nas Releases.
- `--base-anterior=CAMINHO` / `--limite-salto=0.30`: habilita a Trava 4 (pacote vs. pacote, limite padrão ±30%).
- `--timeout=60000`: timeout por requisição em ms.
- `--relatorio=CAMINHO.json`: grava resumo estruturado de sucesso ou falha.

No GitHub Actions, o workflow **`.github/workflows/atualizar-sinapi-mensal.yml`** executa esse script nos dias **12 e 22** de cada mês (ou manualmente via `workflow_dispatch`, com opção `dry_run=true`), publicando novos pacotes na Release fixa `dados-sinapi` (`--latest=false`). Em caso de bloqueio HTTP/WAF da Caixa ou falha nas travas, nada é publicado e uma Issue com a label `alerta-sinapi` é aberta/comentada automaticamente.

**Plano B garantido:** mesmo se a Caixa bloquear IPs de nuvem, `node importers/sinapi-downloader.js --mais-recente` continua disponível localmente e o upload manual de `.zip`/`.xlsx` em **Administração → Importar SINAPI** permanece intacto.

### Converter CUB (PDF/TXT Relatório 5 → `cub.json`)

```bash
# Diretório inteiro (varre recursivamente .pdf e .txt)
node importers/cub-to-package.js --entrada=backend/dados-cub --saida=cub.json

# Arquivo único (com overrides opcionais)
node importers/cub-to-package.js --arquivo=relatorio5.pdf --estado=GO --mes=1 --ano=2026 --desonerado=false --saida=cub.json
```

Opções:
- `--entrada` / `--arquivo`: pasta ou arquivo `.pdf`/`.txt`.
- `--estado`, `--mes`, `--ano`, `--desonerado`, `--fonte`: overrides (aplicados apenas quando há 1 arquivo de entrada).
- `--saida`: caminho do arquivo gerado (padrão: `cub.json`).
- `--gzip`: salva compactado em `.json.gz`.

---

## Testes

```bash
cd importers
npm test
```

Os testes usam `node:test` e validam:
- Os 4 PDFs reais em `backend/dados-cub/` (`DF` e `GO`, com e sem desoneração) sem overrides.
- Um fixture `.xlsx` no layout oficial da Caixa (10 linhas de cabeçalho, `ISD`, `ICD`, `ISE`, `CSD`, `CCD`, `CSE`, `Analítico` e fórmula `HYPERLINK`), garantindo que `ISE`/`CSE` não sobrescrevem `ISD`/`CSD`.
- Serialização/descompactação `.json.gz` e validação de schema (casos positivos e negativos).

---

## Formatos Abertos v1

### Pacote SINAPI (`orcalivre-sinapi` v1)

```json
{
  "format": "orcalivre-sinapi",
  "schemaVersion": 1,
  "geradoEm": "2026-01-15T12:00:00.000Z",
  "origem": "SINAPI Caixa",
  "referencia": { "mes": 1, "ano": 2026 },
  "ufs": ["AC", "AL", "...", "TO"],
  "insumos": [
    {
      "codigo": "00000370",
      "descricao": "AREIA MEDIA",
      "unidade": "M3",
      "classificacao": "MATERIAL",
      "origemPreco": "CR",
      "precos": {
        "naoDesonerado": { "SP": 98.4, "GO": 102.1 },
        "desonerado": { "SP": 98.4, "GO": 102.1 }
      }
    }
  ],
  "composicoes": [
    {
      "codigoSinapi": "88316",
      "descricao": "SERVENTE COM ENCARGOS COMPLEMENTARES",
      "unidade": "H",
      "classificacao": "SEDI",
      "precos": {
        "naoDesonerado": { "SP": 24.5, "GO": 22.1 },
        "desonerado": { "SP": 22.0, "GO": 19.8 }
      },
      "itens": [
        {
          "itemCodigo": "00006111",
          "itemTipo": "INSUMO",
          "itemDescricao": "SERVENTE",
          "unidade": "H",
          "coeficiente": 1.0
        }
      ]
    }
  ]
}
```

### Pacote CUB (`orcalivre-cub` v1)

```json
{
  "format": "orcalivre-cub",
  "schemaVersion": 1,
  "geradoEm": "2026-01-15T12:00:00.000Z",
  "origem": "CBIC / Sinduscon",
  "tabelas": [
    {
      "estado": "GO",
      "mes": 1,
      "ano": 2026,
      "desonerado": false,
      "fonte": "CBIC",
      "valores": [
        {
          "codigo": "R1-B",
          "materiais": 1034.14,
          "maoDeObra": 1049.4,
          "despesasAdministrativas": 121.02,
          "equipamentos": 4.17,
          "cubTotal": 2208.73
        }
      ]
    }
  ]
}
```

---

## Fluxo de Distribuição (GitHub Releases)

1. Gere os pacotes atualizados com `sinapi-to-package.js` e `cub-to-package.js`.
2. Publique os arquivos `orcalivre-sinapi-AAAA-MM.json.gz` e `orcalivre-cub-AAAA-MM.json` como assets em uma Release no GitHub.
3. No OrçaLivre, acesse **Administração → Importar SINAPI** (aba *Pacote OrçaLivre*) ou **Administração → Admin CUB** (aba *Pacote CUB*) para importar em segundos.
