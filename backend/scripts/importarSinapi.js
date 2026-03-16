/**
 * Script de importação da base SINAPI completa
 * Uso: node scripts/importarSinapi.js --arquivo=CAMINHO_DO_XLSX --mes=1 --ano=2026
 *
 * Lê as abas ISD, ICD, ISE, CSD, CCD, CSE e Analítico do arquivo oficial da Caixa
 * e importa todos os dados no banco PostgreSQL via Prisma.
 */

const { PrismaClient } = require('@prisma/client')
const XLSX = require('xlsx')
const path = require('path')

const prisma = new PrismaClient()

// Ordem exata das 27 UFs nas colunas do Excel
const UFS_INSUMOS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']

// Nas abas de composição, cada UF ocupa 2 colunas (Custo + %AS), a partir da coluna índice 4
// AC=4, AL=6, AM=8, AP=10, BA=12, CE=14, DF=16, ES=18, GO=20, MA=22, MG=24, MS=26, MT=28
// PA=30, PB=32, PE=34, PI=36, PR=38, RJ=40, RN=42, RO=44, RR=46, RS=48, SC=50, SE=52, SP=54, TO=56
const UFS_COMPOSICOES = UFS_INSUMOS // mesma ordem, só muda o índice de coluna

// Tamanho do lote para upserts em batch
const BATCH_SIZE = 500

// -----------------------------------------------------------------
// Utilitários
// -----------------------------------------------------------------

function parseArgs() {
  const args = {}
  process.argv.slice(2).forEach(arg => {
    const [key, value] = arg.replace('--', '').split('=')
    args[key] = value
  })
  return args
}

function log(msg) {
  const ts = new Date().toLocaleTimeString('pt-BR')
  console.log(`[${ts}] ${msg}`)
}

function lerAbas(workbook, nomeAba) {
  const ws = workbook.Sheets[nomeAba]
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo`)
  // Converter para array de arrays, incluindo células vazias
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })
}

/**
 * Lê abas de composições (CSD, CCD, CSE) corrigindo a coluna B.
 * Nas abas de composição, o código SINAPI está em fórmula HYPERLINK:
 *   HYPERLINK("...",104658)  →  v:0 (valor calculado incorreto pela lib)
 * A função extrai o código real do último argumento da fórmula.
 * Suporta workbooks lidos com { dense: true } e no modo normal.
 */
function lerAbasComposicao(workbook, nomeAba) {
  const ws = workbook.Sheets[nomeAba]
  if (!ws) throw new Error(`Aba "${nomeAba}" não encontrada no arquivo`)

  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })

  // Corrigir coluna B (índice 1): extrair código da fórmula HYPERLINK
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1')

  for (let r = range.s.r; r <= range.e.r; r++) {
    const cellRef = XLSX.utils.encode_cell({ r, c: 1 }) // coluna B
    const cell = ws[cellRef]
    if (cell && cell.f) {
      // Fórmula: HYPERLINK("...",104658) — o código é o último argumento numérico
      const match = cell.f.match(/,(\d+)\)$/)
      if (match) {
        rows[r][1] = parseInt(match[1], 10)
      }
    }
  }

  return rows
}

// Converte valor do Excel para número float ou null
function toFloat(val) {
  if (val === null || val === undefined || val === '' || val === '-') return null
  const num = parseFloat(String(val).replace(',', '.'))
  return isNaN(num) ? null : num
}

// -----------------------------------------------------------------
// 1. Importar INSUMOS (abas ISD, ICD, ISE)
// -----------------------------------------------------------------

async function importarInsumos(workbook, mes, ano) {
  log('Iniciando importação de INSUMOS...')

  // Mapa: codigoSinapi -> id do insumo já criado (para reaproveitar na ICD/ISE)
  const insumoIdMap = {}

  const configs = [
    { aba: 'ISD', desonerado: false, label: 'SEM desoneração' },
    { aba: 'ICD', desonerado: true,  label: 'COM desoneração' },
    { aba: 'ISE', desonerado: null,  label: 'SEM encargos' },
  ]

  for (const cfg of configs) {
    log(`  Lendo aba ${cfg.aba} (${cfg.label})...`)
    const rows = lerAbas(workbook, cfg.aba)
    // Dados começam na linha 11 (índice 10)
    const dados = rows.slice(10).filter(r => r[0] !== null && r[1] !== null)
    log(`  ${dados.length} insumos encontrados na aba ${cfg.aba}`)

    let criados = 0
    let precosSalvos = 0

    for (let i = 0; i < dados.length; i += BATCH_SIZE) {
      const lote = dados.slice(i, i + BATCH_SIZE)

      for (const row of lote) {
        const classificacao = row[0] ? String(row[0]).trim() : null
        const codigoSinapi  = String(row[1]).trim()
        const descricao     = row[2] ? String(row[2]).trim() : ''
        const unidade       = row[3] ? String(row[3]).trim() : ''
        const origemPreco   = row[4] ? String(row[4]).trim() : null

        // Criar ou buscar o insumo (apenas na primeira aba ISD)
        let insumoId = insumoIdMap[codigoSinapi]

        if (!insumoId) {
          const insumo = await prisma.insumo.upsert({
            where: { codigo: codigoSinapi },
            update: {
              descricao,
              unidade,
              classificacao,
              origemPreco,
              mesReferencia: mes,
              anoReferencia: ano,
              ativo: true,
              fonte: 'SINAPI',
            },
            create: {
              codigo: codigoSinapi,
              descricao,
              unidade,
              classificacao,
              origemPreco,
              mesReferencia: mes,
              anoReferencia: ano,
              ativo: true,
              fonte: 'SINAPI',
            },
          })
          insumoIdMap[codigoSinapi] = insumo.id
          insumoId = insumo.id
          criados++
        }

        // Inserir preços por UF
        // Colunas 5 a 31 = AC a TO (índices 5..31)
        for (let j = 0; j < UFS_INSUMOS.length; j++) {
          const uf    = UFS_INSUMOS[j]
          const preco = toFloat(row[5 + j])
          if (preco === null) continue

          await prisma.insumoPreco.upsert({
            where: {
              insumoId_uf_desonerado: {
                insumoId,
                uf,
                desonerado: cfg.desonerado ?? false,
              }
            },
            update:  { precoUnitario: preco },
            create:  { insumoId, uf, desonerado: cfg.desonerado ?? false, precoUnitario: preco },
          })
          precosSalvos++
        }
      }

      const progresso = Math.min(i + BATCH_SIZE, dados.length)
      log(`  [${cfg.aba}] ${progresso}/${dados.length} processados...`)
    }

    log(`  [${cfg.aba}] Concluído — ${criados} insumos, ${precosSalvos} preços`)
  }

  log(`Insumos: ${Object.keys(insumoIdMap).length} insumos no total`)
  return Object.keys(insumoIdMap).length
}

// -----------------------------------------------------------------
// 2. Importar COMPOSIÇÕES (abas CSD, CCD, CSE)
// -----------------------------------------------------------------

async function importarComposicoes(workbook, mes, ano) {
  log('Iniciando importação de COMPOSIÇÕES...')

  // Mapa: codigoSinapi -> id da composição já criada
  const composicaoIdMap = {}

  const configs = [
    { aba: 'CSD', desonerado: false, label: 'SEM desoneração' },
    { aba: 'CCD', desonerado: true,  label: 'COM desoneração' },
    { aba: 'CSE', desonerado: null,  label: 'SEM encargos' },
  ]

  for (const cfg of configs) {
    log(`  Lendo aba ${cfg.aba} (${cfg.label})...`)
    const rows = lerAbasComposicao(workbook, cfg.aba)
    const dados = rows.slice(10).filter(r => r[0] !== null && r[1] !== null && r[1] !== 0)
    log(`  ${dados.length} composições encontradas na aba ${cfg.aba}`)

    let criadas = 0
    let precosSalvos = 0

    for (let i = 0; i < dados.length; i += BATCH_SIZE) {
      const lote = dados.slice(i, i + BATCH_SIZE)

      for (const row of lote) {
        const grupo        = row[0] ? String(row[0]).trim() : null
        const codigoSinapi = String(row[1]).trim()
        const descricao    = row[2] ? String(row[2]).trim() : ''
        const unidade      = row[3] ? String(row[3]).trim() : ''

        let composicaoId = composicaoIdMap[codigoSinapi]

        if (!composicaoId) {
          const comp = await prisma.composicao.upsert({
            where: {
              codigoSinapi_mesReferencia_anoReferencia: {
                codigoSinapi,
                mesReferencia: mes,
                anoReferencia: ano,
              }
            },
            update:  { descricao, unidade, classificacao: grupo, ativo: true },
            create:  { codigoSinapi, descricao, unidade, classificacao: grupo, mesReferencia: mes, anoReferencia: ano, ativo: true },
          })
          composicaoIdMap[codigoSinapi] = comp.id
          composicaoId = comp.id
          criadas++
        }

        // Preços por UF — colunas pares a partir do índice 4
        // AC=col4, AL=col6, AM=col8, ... TO=col56
        for (let j = 0; j < UFS_COMPOSICOES.length; j++) {
          const uf    = UFS_COMPOSICOES[j]
          const colIdx = 4 + (j * 2) // apenas a coluna Custo (R$), ignora %AS
          const preco = toFloat(row[colIdx])
          if (preco === null || preco === 0) continue

          await prisma.composicaoPreco.upsert({
            where: {
              composicaoId_uf_desonerado: {
                composicaoId,
                uf,
                desonerado: cfg.desonerado ?? false,
              }
            },
            update:  { precoUnitario: preco },
            create:  { composicaoId, uf, desonerado: cfg.desonerado ?? false, precoUnitario: preco },
          })
          precosSalvos++
        }
      }

      const progresso = Math.min(i + BATCH_SIZE, dados.length)
      log(`  [${cfg.aba}] ${progresso}/${dados.length} processados...`)
    }

    log(`  [${cfg.aba}] Concluído — ${criadas} composições novas, ${precosSalvos} preços`)
  }

  log(`Composições: ${Object.keys(composicaoIdMap).length} composições no total`)
  return Object.keys(composicaoIdMap).length
}

// -----------------------------------------------------------------
// 3. Importar ANALÍTICO (detalhamento das composições)
// -----------------------------------------------------------------

async function importarAnalitico(workbook) {
  log('Iniciando importação do ANALÍTICO...')

  const rows = lerAbas(workbook, 'Analítico')
  // Dados começam na linha 11 (índice 10)
  const dados = rows.slice(10).filter(r => r[0] !== null)
  log(`  ${dados.length} linhas no Analítico`)

  // Buscar todas as composições do banco para montar mapa código -> id
  log('  Carregando mapa de composições do banco...')
  const todasComposicoes = await prisma.composicao.findMany({
    select: { id: true, codigoSinapi: true }
  })
  const composicaoIdMap = {}
  todasComposicoes.forEach(c => { composicaoIdMap[c.codigoSinapi] = c.id })
  log(`  ${todasComposicoes.length} composições carregadas`)

  let composicaoAtualId = null
  let itensInseridos = 0
  let composicoesProcessadas = 0

  // Limpar analítico existente antes de reimportar
  log('  Limpando analítico anterior...')
  await prisma.composicaoInsumo.deleteMany({})

  const buffer = []

  for (const row of dados) {
    const grupo        = row[0] ? String(row[0]).trim() : null
    const codigoComp   = row[1] !== null ? String(row[1]).trim() : null
    const tipoItem     = row[2] ? String(row[2]).trim() : null
    const codigoItem   = row[3] !== null ? String(row[3]).trim() : null
    const descricao    = row[4] ? String(row[4]).trim() : ''
    const unidade      = row[5] ? String(row[5]).trim() : ''
    const coeficiente  = toFloat(row[6])
    // const situacao  = row[7] — não armazenamos, mas poderia ser útil

    // Linha de cabeçalho da composição (tipoItem é null, coeficiente é null)
    if (!tipoItem && codigoComp) {
      composicaoAtualId = composicaoIdMap[codigoComp] || null
      composicoesProcessadas++
      continue
    }

    // Linha de item filho
    if (tipoItem && codigoItem && coeficiente !== null && composicaoAtualId) {
      buffer.push({
        composicaoId: composicaoAtualId,
        itemCodigo:   codigoItem,
        itemTipo:     tipoItem,
        itemDescricao: descricao,
        unidade,
        coeficiente,
      })

      // Flush do buffer a cada BATCH_SIZE
      if (buffer.length >= BATCH_SIZE) {
        await prisma.composicaoInsumo.createMany({ data: buffer, skipDuplicates: true })
        itensInseridos += buffer.length
        buffer.length = 0
        log(`  Analítico: ${itensInseridos} itens inseridos...`)
      }
    }
  }

  // Flush final
  if (buffer.length > 0) {
    await prisma.composicaoInsumo.createMany({ data: buffer, skipDuplicates: true })
    itensInseridos += buffer.length
  }

  log(`Analítico: ${composicoesProcessadas} composições processadas, ${itensInseridos} itens inseridos`)
  return itensInseridos
}

// -----------------------------------------------------------------
// MAIN
// -----------------------------------------------------------------

async function main() {
  const args = parseArgs()

  if (!args.arquivo) {
    console.error('Uso: node scripts/importarSinapi.js --arquivo=CAMINHO.xlsx --mes=1 --ano=2026')
    process.exit(1)
  }

  const mes = parseInt(args.mes || '1')
  const ano = parseInt(args.ano || '2026')
  const caminhoArquivo = path.resolve(args.arquivo)

  log(`Iniciando importação SINAPI ${mes}/${ano}`)
  log(`Arquivo: ${caminhoArquivo}`)

  // Verificar se arquivo existe
  const fs = require('fs')
  if (!fs.existsSync(caminhoArquivo)) {
    console.error(`Arquivo não encontrado: ${caminhoArquivo}`)
    process.exit(1)
  }

  // Registrar versão no banco
  log('Registrando versão no banco...')
  const versaoExistente = await prisma.sinapiAtualizacao.findFirst({
    where: { estado: 'NACIONAL', mesReferencia: mes, anoReferencia: ano }
  })
  if (versaoExistente) {
    await prisma.sinapiAtualizacao.update({
      where: { id: versaoExistente.id },
      data: { status: 'PROCESSANDO', ativa: false }
    })
  } else {
    await prisma.sinapiAtualizacao.create({
      data: {
        estado: 'NACIONAL',
        dataReferencia: new Date(ano, mes - 1, 1),
        status: 'PROCESSANDO',
        mesReferencia: mes,
        anoReferencia: ano,
        ativa: false,
      }
    })
  }

  // Carregar workbook
  log('Carregando arquivo Excel (pode demorar alguns segundos)...')
  const workbook = XLSX.readFile(caminhoArquivo)
  log(`Abas disponíveis: ${workbook.SheetNames.join(', ')}`)

  const inicio = Date.now()

  try {
    // Importar insumos
    const totalInsumos = await importarInsumos(workbook, mes, ano)

    // Importar composições
    const totalComposicoes = await importarComposicoes(workbook, mes, ano)

    // Importar analítico
    const totalAnalitico = await importarAnalitico(workbook)

    // Desativar versões anteriores
    log('Desativando versões anteriores...')
    await prisma.sinapiAtualizacao.updateMany({
      where: {
        AND: [
          { estado: 'NACIONAL' },
          { NOT: { mesReferencia: mes, anoReferencia: ano } }
        ]
      },
      data: { ativa: false }
    })

    // Marcar versão atual como ativa
    await prisma.sinapiAtualizacao.updateMany({
      where: { estado: 'NACIONAL', mesReferencia: mes, anoReferencia: ano },
      data: {
        status: 'SUCESSO',
        ativa: true,
        totalInsumos,
        totalComposicoes,
        observacoes: `Importado em ${new Date().toLocaleString('pt-BR')}. Analítico: ${totalAnalitico} itens.`,
      }
    })

    const duracao = Math.round((Date.now() - inicio) / 1000)
    const minutos = Math.floor(duracao / 60)
    const segundos = duracao % 60

    log('='.repeat(60))
    log(`IMPORTAÇÃO CONCLUÍDA com sucesso!`)
    log(`Insumos:     ${totalInsumos.toLocaleString('pt-BR')}`)
    log(`Composições: ${totalComposicoes.toLocaleString('pt-BR')}`)
    log(`Analítico:   ${totalAnalitico.toLocaleString('pt-BR')} itens`)
    log(`Duração:     ${minutos}m ${segundos}s`)
    log('='.repeat(60))

  } catch (err) {
    console.error('ERRO durante importação:', err)
    await prisma.sinapiAtualizacao.updateMany({
      where: { estado: 'NACIONAL', mesReferencia: mes, anoReferencia: ano },
      data: { status: 'ERRO', observacoes: String(err.message) }
    })
    process.exit(1)
  } finally {
    await prisma.$disconnect()
  }
}

main()
