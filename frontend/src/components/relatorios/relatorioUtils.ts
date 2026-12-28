// src/components/relatorios/relatorioUtils.ts
import type React from 'react';
import { sinapiApi } from '../../lib/api';
import type { OrcamentoDetalhe, OrcamentoItemNode, FonteInsumo, EmpresaPerfil } from '../../lib/api';
import { decodificarJwt, obterToken } from '../../lib/auth';
import { obterEmpresaLocalCache } from '../../lib/appConfig';
import {
  resolverBaseOrigemItem,
  formatarLabelBase,
  corBadgeBaseLimpa,
  type BaseOrigem,
  type ItemOrigemLike,
} from '../../lib/baseOrigem';

export interface VersaoSinapiSimples {
  mes: number;
  ano: number;
}

export interface VersaoGoinfraSimples {
  mes: number;
  ano: number;
  tabelaSemDeson?: string | null;
  tabelaComDeson?: string | null;
}

export interface RelatorioProps {
  orc: OrcamentoDetalhe;
  versaoSinapi: VersaoSinapiSimples | null;
  versaoGoinfra?: VersaoGoinfraSimples | null;
  empresa?: EmpresaPerfil | null;
  onVoltar: () => void;
  onExportarExcel: () => void;
  excelLoading: boolean;
  onNotificar?: (msg: string, tipo: 'ok' | 'erro') => void;
}

export interface ResumoPorCapituloProps {
  orc: OrcamentoDetalhe;
  versaoSinapi: VersaoSinapiSimples | null;
  versaoGoinfra?: VersaoGoinfraSimples | null;
  empresa?: EmpresaPerfil | null;
  onVoltar: () => void;
  onExportarExcel: () => void;
  excelLoading: boolean;
  onRecalcular?: () => void;
  onNotificar?: (msg: string, tipo: 'ok' | 'erro') => void;
}

export interface CurvaAbcProps extends ResumoPorCapituloProps {
  tituloSecao?: string;
  subtituloSecao?: string;
  observacaoEspecifica?: string;
  filtrarItens?: (item: OrcamentoItemNode) => boolean;
}

export function getNomeResponsavel(): string {
  return decodificarJwt(obterToken())?.nome || obterEmpresaLocalCache()?.nome || 'Responsável Técnico';
}

export function pluralizar(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export function formatarRodapeClean(
  empresa: Partial<EmpresaPerfil> | null | undefined,
  orc: Pick<OrcamentoDetalhe, 'numeroOrcamento'>,
  dataIso: string,
): string {
  const nomeEmpresa = empresa?.nome?.trim();
  const partes = [
    nomeEmpresa || null,
    orc.numeroOrcamento ? `Orçamento ${orc.numeroOrcamento}` : null,
    `Emitido em ${fmtDataLonga(dataIso)}`,
  ].filter((p): p is string => Boolean(p));
  return partes.join(' · ');
}

// ─── Helpers ────────────────────────────────────────────────

// Coerção explícita para Number garante formatação correta mesmo
// quando a API retorna Decimal do Prisma serializado como string.
export function fmtBRL(v: number | null | undefined): string {
  if (v == null) return '—';
  const n = Number(v);
  if (isNaN(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

export function fmtDataLonga(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
}

export function fmtDataCache(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

// Retorna todos os itens nível 3 descendentes de um nó
export function getItensNivel3(node: OrcamentoItemNode): OrcamentoItemNode[] {
  if (node.nivel === 3) return [node];
  return node.filhos.flatMap(getItensNivel3);
}

export function subtotalCapitulo(cap: OrcamentoItemNode): number {
  // Number() explícito evita concatenação de string quando item.total é Decimal do Prisma
  return getItensNivel3(cap).reduce((acc, item) => acc + Number(item.total ?? 0), 0);
}

export function badgeFonte(fonte: FonteInsumo | undefined | null): string {
  if (!fonte) return 'MANUAL';
  if (fonte === 'COMPOSICAO') return 'SINAPI';
  return fonte;
}

export function corBadgeFonte(fonte: FonteInsumo | undefined | null): React.CSSProperties {
  const f = badgeFonte(fonte);
  if (f === 'SINAPI') return { background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1' };
  if (f === 'TCPO')   return { background: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1' };
  return { background: '#f8fafc', color: '#475569', border: '1px solid #e2e8f0' };
}

export function badgeOrigemItem(item: ItemOrigemLike | null | undefined): string {
  return formatarLabelBase(resolverBaseOrigemItem(item));
}

export function corBadgeOrigemItem(item: ItemOrigemLike | null | undefined): React.CSSProperties {
  return corBadgeBaseLimpa(resolverBaseOrigemItem(item));
}

export const PALAVRAS_MAO_DE_OBRA = [
  // Ofícios básicos
  'SERVENTE', 'PEDREIRO', 'CARPINTEIRO', 'ENCANADOR',
  'ELETRICISTA', 'PINTOR', 'ARMADOR',
  // Trabalhadores por regime / encargos
  'HORISTA', 'ENCARGOS COMPLEMENTARES',
  // Funções de operação e supervisão
  'OPERADOR', 'OFICIAL', 'AJUDANTE', 'MOTORISTA', 'VIGIA',
  'MESTRE', 'ENCARREGADO', 'TÉCNICO', 'ENGENHEIRO', 'TOPÓGRAFO', 'AUXILIAR',
  // Ofícios especializados
  'CALDEIREIRO', 'MONTADOR', 'SOLDADOR', 'SERRALHEIRO',
  'IMPERMEABILIZADOR', 'AZULEJISTA', 'GESSEIRO', 'MARMORISTA',
  'VIDRACEIRO', 'JARDINEIRO',
];

export function isDescricaoMaterial(desc: string): boolean {
  const upper = desc.toUpperCase();
  return !PALAVRAS_MAO_DE_OBRA.some(p => upper.includes(p));
}

// Insumo já resolvido com quantidade real (coeficientes acumulados × qtd do orçamento)
export interface InsumoResolvido {
  itemCodigo: string;
  itemDescricao: string;
  unidade: string;
  quantidade: number;    // quantidade real = produto de todos os coeficientes até este nível
  precoUnitario: number; // preço unitário do insumo na UF solicitada
}

/**
 * Busca recursiva de insumos dentro de uma composição SINAPI.
 * Desce em subcomposições (itemTipo === 'COMPOSICAO') até profundidade máxima 4.
 * O set `visitados` previne loops em referências cíclicas.
 * Cada ramo recebe uma cópia do set para não bloquear irmãos.
 */
export async function resolverInsumosRecursivo(
  codigo: string,
  quantidadeParent: number,
  uf: string,
  desonerado: boolean,
  profundidade = 0,
  visitados: Set<string> = new Set(),
): Promise<InsumoResolvido[]> {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  visitados.add(codigo);

  let comp;
  try {
    comp = await sinapiApi.detalheComposicao(codigo, uf || undefined, desonerado);
  } catch {
    return [];
  }

  const resultado: InsumoResolvido[] = [];

  for (const it of comp.itens ?? []) {
    const coef     = Number(it.coeficiente);
    const qtdFilho = coef * quantidadeParent;

    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        itemCodigo:    it.itemCodigo,
        itemDescricao: it.itemDescricao,
        unidade:       it.unidade,
        quantidade:    qtdFilho,
        precoUnitario: Number(it.precoUnitario ?? 0),
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      // Cópia do set para não bloquear ramos irmãos
      const filhos = await resolverInsumosRecursivo(
        it.itemCodigo,
        qtdFilho,
        uf,
        desonerado,
        profundidade + 1,
        new Set(visitados),
      );
      resultado.push(...filhos);
    }
  }

  return resultado;
}

export interface MaterialAgrupado {
  codigoInsumo: string;
  baseOrigem?: BaseOrigem;
  descricao: string;
  unidade: string;
  quantidadeTotal: number;
  custoTotal: number;
  precoUnitarioMedio: number; // custoTotal / quantidadeTotal (preço médio ponderado)
  percentual: number;
  percentualAcumulado: number;
  classe: 'A' | 'B' | 'C';
}

export interface CapituloDistribuicao {
  numero: string;
  nome: string;
  totalMaterial: number;
  totalMaoObra: number;
  totalEquipamento: number;
  totalNaoClassificado: number;
  total: number;
}

export interface DadosMmoCache {
  capitulos: CapituloDistribuicao[];
  totalMaterial: number;
  totalMaoObra: number;
  totalEquipamento: number;
  totalNaoClassificado: number;
  totalGeral: number;
}

export interface NodoHierarquia {
  codigo: string;
  descricao: string;
  unidade: string;
  coeficiente: number;
  quantidadeReal: number;
  precoUnitario: number;
  custoTotal: number;
  tipo: 'INSUMO' | 'COMPOSICAO';
  tipoClassificado: 'MATERIAL' | 'MAO_DE_OBRA';
  filhos: NodoHierarquia[];
}

export interface ItemAberto {
  itemId: string;
  codigo: string;
  baseOrigem?: BaseOrigem;
  descricao: string;
  unidade: string;
  quantidade: number;
  precoUnitario: number;
  totalOrcamento: number;
  hierarquia: NodoHierarquia[];
}

export interface CapituloAberto {
  numero: string;
  nome: string;
  itens: ItemAberto[];
  totalOrcamento: number;
}

export interface DadosAbertasCache {
  capitulos: CapituloAberto[];
}

/**
 * Busca o analítico de uma composição e retorna uma árvore hierárquica,
 * preservando subcomposições como nodos expansíveis (tipo === 'COMPOSICAO').
 */
export async function resolverHierarquia(
  codigo: string,
  quantidadeParent: number,
  uf: string,
  desonerado: boolean,
  profundidade = 0,
  visitados: Set<string> = new Set(),
): Promise<NodoHierarquia[]> {
  if (profundidade > 4 || visitados.has(codigo)) return [];
  visitados.add(codigo);

  let comp;
  try {
    comp = await sinapiApi.detalheComposicao(codigo, uf || undefined, desonerado);
  } catch {
    return [];
  }

  const resultado: NodoHierarquia[] = [];

  for (const it of comp.itens ?? []) {
    const coef       = Number(it.coeficiente);
    const qtdFilho   = coef * quantidadeParent;
    const preco      = Number(it.precoUnitario ?? 0);
    const descUpper  = it.itemDescricao.toUpperCase();
    const tipoClass: 'MATERIAL' | 'MAO_DE_OBRA' =
      PALAVRAS_MAO_DE_OBRA.some(p => descUpper.includes(p)) ? 'MAO_DE_OBRA' : 'MATERIAL';

    if (it.itemTipo === 'INSUMO') {
      resultado.push({
        codigo: it.itemCodigo, descricao: it.itemDescricao,
        unidade: it.unidade, coeficiente: coef, quantidadeReal: qtdFilho,
        precoUnitario: preco, custoTotal: qtdFilho * preco,
        tipo: 'INSUMO', tipoClassificado: tipoClass, filhos: [],
      });
    } else if (it.itemTipo === 'COMPOSICAO') {
      const filhos = await resolverHierarquia(
        it.itemCodigo, qtdFilho, uf, desonerado, profundidade + 1, new Set(visitados),
      );
      const custoFilhos = filhos.reduce((s, f) => s + f.custoTotal, 0);
      resultado.push({
        codigo: it.itemCodigo, descricao: it.itemDescricao,
        unidade: it.unidade, coeficiente: coef, quantidadeReal: qtdFilho,
        precoUnitario: preco, custoTotal: custoFilhos || qtdFilho * preco,
        tipo: 'COMPOSICAO', tipoClassificado: tipoClass, filhos,
      });
    }
  }

  return resultado;
}

export const TIPO_COR: Record<string, string> = {
  MATERIAL:    '#334155',
  MAO_DE_OBRA: '#64748b',
  EQUIPAMENTO: '#94a3b8',
};
