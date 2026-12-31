// src/components/calculadora/EtapaResultado.tsx
// Etapa 5 do wizard da Calculadora CUB — exibição dos resultados
import React from 'react';
import { PDFDownloadLink } from '@react-pdf/renderer';
import EstimativaCubPDF from './EstimativaCubPDF';
import { useEmpresaPerfil } from '../../hooks/useEmpresaPerfil';
import {
  ITENS_EXCLUIDOS_CUB,
  NORMA_CUB_REFERENCIA,
  NOTA_TECNICA_CUB_RODAPE,
} from './itensExcluidosCub';
import type { CalculadoraResultado, ProjetoPadrao, CalculadoraInput } from '../../types/cub';
import type { Cliente } from '../../lib/api';

// ─── Helpers ──────────────────────────────────────────────────

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  }).format(v);
}

function fmtN(v: number, decimais = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  }).format(v);
}

// ─── Sub-componentes ──────────────────────────────────────────

interface LinhaComposicaoProps {
  label:        string;
  valorM2:      number;  // R$/m² (CUB desse componente)
  valorTotal:   number;  // R$ total (valorM2 × areaEquivalente)
  pct:          number;  // % sobre o subtotal
}

function LinhaComposicao({ label, valorM2, valorTotal, pct }: LinhaComposicaoProps) {
  return (
    <tr className="border-t border-gray-100 dark:border-slate-800 text-sm">
      <td className="py-2.5 pl-4 pr-2 text-gray-600 dark:text-slate-300">{label}</td>
      <td className="py-2.5 px-2 text-right font-mono text-gray-500 dark:text-slate-400 text-xs whitespace-nowrap">
        {fmtBRL(valorM2)}/m²
      </td>
      <td className="py-2.5 pl-2 pr-2 text-right font-mono text-gray-800 dark:text-slate-100 whitespace-nowrap">
        {fmtBRL(valorTotal)}
      </td>
      <td className="py-2.5 pl-2 pr-4 text-right text-xs text-gray-500 dark:text-slate-400 w-14">
        {fmtN(pct, 1)}%
      </td>
    </tr>
  );
}

interface LinhaResumoProps {
  label: string;
  valor: number;
  cor?:  string;
  bold?: boolean;
}

function LinhaResumo({ label, valor, cor = 'text-gray-800 dark:text-slate-100', bold = false }: LinhaResumoProps) {
  return (
    <div
      className={[
        'flex items-center justify-between px-4 py-2.5 text-sm',
        bold ? 'font-semibold' : '',
      ].join(' ')}
    >
      <span className="text-gray-600 dark:text-slate-300">{label}</span>
      <span className={`font-mono ${cor}`}>{fmtBRL(valor)}</span>
    </div>
  );
}

interface BarraProps {
  materiais:    number;
  maoDeObra:   number;
  despesasAdm: number;
  equipamentos: number;
  subtotal:     number;
}

function BarraComposicao({ materiais, maoDeObra, despesasAdm, equipamentos, subtotal }: BarraProps) {
  if (subtotal === 0) return null;

  const segments = [
    { label: 'Materiais',    valor: materiais,    cor: 'bg-brand-600'   },
    { label: 'Mão de obra',  valor: maoDeObra,   cor: 'bg-cyan-500' },
    { label: 'Desp. adm.',   valor: despesasAdm,  cor: 'bg-amber-400'  },
    { label: 'Equipamentos', valor: equipamentos, cor: 'bg-emerald-400' },
  ].filter(s => s.valor > 0);

  return (
    <div className="space-y-2">
      {/* Barra empilhada */}
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-slate-800">
        {segments.map(s => (
          <div
            key={s.label}
            className={s.cor}
            style={{ width: `${(s.valor / subtotal) * 100}%` }}
          />
        ))}
      </div>
      {/* Legenda */}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {segments.map(s => (
          <span key={s.label} className="flex items-center gap-1 text-xs text-gray-500 dark:text-slate-400">
            <span className={`inline-block h-2.5 w-2.5 rounded-sm ${s.cor}`} />
            {s.label} ({fmtN((s.valor / subtotal) * 100, 1)}%)
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────

interface Props {
  resultado:          CalculadoraResultado;
  projetoSelecionado: ProjetoPadrao;
  input:              CalculadoraInput;
  cliente:            Cliente | null;
  onNovoCalculo:      () => void;
  onSalvar:           () => Promise<void>;
  saving:             boolean;
  savedId:            string | null;
}

export default function EtapaResultado({
  resultado,
  projetoSelecionado,
  input,
  cliente,
  onNovoCalculo,
  onSalvar,
  saving,
  savedId,
}: Props) {
  const { empresa: empresaPerfil } = useEmpresaPerfil();
  const {
    materiais, maoDeObra, despesasAdm, equipamentos,
    subtotal, bdiValor, total, cubUtilizado, areaEquivalente,
  } = resultado;

  const pctMateriais    = subtotal > 0 ? (materiais    / subtotal) * 100 : 0;
  const pctMaoDeObra    = subtotal > 0 ? (maoDeObra   / subtotal) * 100 : 0;
  const pctDespesasAdm  = subtotal > 0 ? (despesasAdm  / subtotal) * 100 : 0;
  const pctEquipamentos = subtotal > 0 ? (equipamentos / subtotal) * 100 : 0;

  const MESES_ABBR = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
                       'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const periodoRef = `${MESES_ABBR[input.mes - 1]}/${input.ano}`;

  const dataGeracao = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });

  const nomeArquivoPDF = cliente
    ? `estimativa_${cliente.nome.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`
    : `estimativa_cub_${projetoSelecionado.codigo}.pdf`;

  return (
    <div className="space-y-6">

      {/* Cabeçalho — cliente + projeto + dados da estimativa */}
      <div className="rounded-xl border border-brand-200 dark:border-brand-700/60 bg-brand-50 dark:bg-brand-900/25 px-4 py-4 space-y-3">
        {/* Bloco cliente */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-400 mb-0.5">
              Cliente
            </p>
            {cliente ? (
              <>
                <p className="text-sm font-bold text-brand-800 dark:text-brand-200">{cliente.nome}</p>
                {cliente.endereco && (
                  <p className="text-xs text-brand-600 dark:text-brand-300 mt-0.5">{cliente.endereco}</p>
                )}
              </>
            ) : (
              <p className="text-sm text-brand-600 dark:text-brand-300 italic">Estimativa avulsa (sem cliente)</p>
            )}
          </div>
          <div className="text-right flex-shrink-0">
            <p className="text-xs text-brand-400">Gerado em</p>
            <p className="text-xs font-medium text-brand-600 dark:text-brand-300">{dataGeracao}</p>
          </div>
        </div>

        <div className="border-t border-brand-200 dark:border-brand-700/50" />

        {/* Bloco parâmetros */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-400 mb-1">
            Parâmetros
          </p>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-mono text-sm font-bold text-brand-700 dark:text-brand-300">
              {projetoSelecionado.codigo}
            </span>
            <span className="text-sm text-brand-600 dark:text-brand-200">{projetoSelecionado.nome}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-500 dark:text-brand-300">
            <span>
              Área construída: <strong>{fmtN(input.area)} m²</strong>
              {' → '}
              Área equivalente: <strong>{fmtN(areaEquivalente)} m²</strong>
            </span>
            <span>Estado: <strong>{input.estado}</strong></span>
            <span>Referência: <strong>{periodoRef}</strong></span>
            <span>BDI: <strong>{fmtN(input.bdi, 1)}%</strong></span>
            <span>Tributação: <strong>{input.desonerado ? 'Desonerado' : 'Sem desoneração'}</strong></span>
          </div>
        </div>
      </div>

      {/* CUB de referência */}
      <div className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 px-4 py-3">
        <span className="text-sm text-gray-500 dark:text-slate-400">CUB/m² utilizado ({periodoRef})</span>
        <span className="font-mono text-base font-semibold text-gray-800 dark:text-slate-100">
          {fmtBRL(cubUtilizado)}<span className="text-xs font-normal text-gray-500 dark:text-slate-400">/m²</span>
        </span>
      </div>

      {/* Composição de custo */}
      <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 overflow-hidden">
        <div className="border-b border-gray-100 dark:border-slate-800 px-4 py-3">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-200">Composição do custo direto</h3>
        </div>

        {/* Tabela com R$/m² e R$ total por componente */}
        <table className="w-full">
          <thead>
            <tr className="text-xs text-gray-400 dark:text-slate-400 bg-gray-50 dark:bg-slate-800/80">
              <th className="py-2 pl-4 pr-2 text-left font-medium">Componente</th>
              <th className="py-2 px-2 text-right font-medium">CUB/m²</th>
              <th className="py-2 pl-2 pr-2 text-right font-medium">Total (R$)</th>
              <th className="py-2 pl-2 pr-4 text-right font-medium w-14">%</th>
            </tr>
          </thead>
          <tbody>
            <LinhaComposicao
              label="Materiais"
              valorM2={areaEquivalente > 0 ? materiais / areaEquivalente : 0}
              valorTotal={materiais}
              pct={pctMateriais}
            />
            <LinhaComposicao
              label="Mão de obra"
              valorM2={areaEquivalente > 0 ? maoDeObra / areaEquivalente : 0}
              valorTotal={maoDeObra}
              pct={pctMaoDeObra}
            />
            <LinhaComposicao
              label="Despesas adm."
              valorM2={areaEquivalente > 0 ? despesasAdm / areaEquivalente : 0}
              valorTotal={despesasAdm}
              pct={pctDespesasAdm}
            />
            <LinhaComposicao
              label="Equipamentos"
              valorM2={areaEquivalente > 0 ? equipamentos / areaEquivalente : 0}
              valorTotal={equipamentos}
              pct={pctEquipamentos}
            />
          </tbody>
        </table>

        <div className="border-t border-gray-200 dark:border-slate-700 px-4 py-3 space-y-3">
          <BarraComposicao
            materiais={materiais}
            maoDeObra={maoDeObra}
            despesasAdm={despesasAdm}
            equipamentos={equipamentos}
            subtotal={subtotal}
          />
        </div>
      </div>

      {/* Totais */}
      <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 overflow-hidden">
        <div className="border-b border-gray-100 dark:border-slate-800 px-4 py-3">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-200">Resumo financeiro</h3>
        </div>

        <div className="divide-y divide-gray-50 dark:divide-slate-800">
          <LinhaResumo label="Custo direto (sem BDI)" valor={subtotal} />
          <LinhaResumo
            label={`BDI (${fmtN(input.bdi, 1)}%)`}
            valor={bdiValor}
            cor="text-amber-600 dark:text-amber-400"
          />
        </div>

        {/* Total em destaque */}
        <div className="border-t-2 border-brand-200 dark:border-brand-700/60 bg-brand-50 dark:bg-brand-900/30 px-4 py-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-brand-800 dark:text-brand-200">Estimativa total com BDI</p>
            <p className="text-xs text-brand-500 dark:text-brand-300 mt-0.5">Área: {fmtN(input.area)} m²</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-xl font-extrabold text-brand-700 dark:text-brand-300">{fmtBRL(total)}</p>
            <p className="text-xs text-brand-500 dark:text-brand-300 mt-0.5">
              ≈ {fmtBRL(input.area > 0 ? total / input.area : 0)}/m²
            </p>
          </div>
        </div>
      </div>

      {/* Aviso oficial dos 8 itens excluídos do CUB (ABNT NBR 12.721:2006) */}
      <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <svg className="h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
            <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Itens NÃO incluídos no CUB
            </h3>
          </div>
          <span className="inline-flex items-center rounded-full border border-amber-300 dark:border-amber-700/70 bg-amber-100/80 dark:bg-amber-900/50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
            {NORMA_CUB_REFERENCIA}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ITENS_EXCLUIDOS_CUB.map((item) => (
            <div
              key={item.numero}
              className="flex items-start gap-2.5 rounded-lg border border-amber-200/70 dark:border-amber-800/40 bg-white/75 dark:bg-slate-900/50 px-3 py-2"
            >
              <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-amber-200/80 dark:bg-amber-800/70 text-[11px] font-bold text-amber-900 dark:text-amber-100">
                {item.numero}
              </span>
              <div className="text-xs leading-relaxed">
                <p className="font-semibold text-amber-950 dark:text-amber-100">{item.titulo}</p>
                <p className="text-amber-800/90 dark:text-amber-200/80">{item.descricao}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-amber-800/90 dark:text-amber-200/80 border-t border-amber-200/70 dark:border-amber-800/50 pt-2">
          {NOTA_TECNICA_CUB_RODAPE}
        </p>
      </div>

      {/* Ações */}
      <div className="flex flex-wrap gap-3 pt-1">

        {/* Salvar estimativa */}
        <button
          type="button"
          onClick={onSalvar}
          disabled={saving || savedId !== null}
          className={[
            'flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400',
            savedId !== null
              ? 'bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300 border border-green-300 dark:border-green-700 cursor-default'
              : saving
                ? 'bg-brand-300 text-white cursor-not-allowed'
                : 'bg-brand-600 text-white hover:bg-brand-700 active:scale-95',
          ].join(' ')}
        >
          {savedId !== null ? (
            <>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Estimativa salva
            </>
          ) : saving ? (
            <>
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Salvando…
            </>
          ) : (
            <>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
              Salvar estimativa
            </>
          )}
        </button>

        {/* Baixar PDF */}
        <PDFDownloadLink
          document={
            <EstimativaCubPDF
              resultado={resultado}
              projetoSelecionado={projetoSelecionado}
              input={input}
              cliente={cliente}
              empresa={empresaPerfil}
            />
          }
          fileName={nomeArquivoPDF}
          style={{ textDecoration: 'none' }}
          className="inline-flex"
        >
          {({ loading: pdfLoading }) => (
            <span
              aria-disabled={pdfLoading}
              className={[
                'flex items-center gap-2 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 hover:border-gray-400 dark:hover:border-slate-600 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400',
                pdfLoading ? 'opacity-60 cursor-not-allowed pointer-events-none' : 'cursor-pointer',
              ].join(' ')}
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              {pdfLoading ? 'Gerando PDF…' : 'Baixar PDF'}
            </span>
          )}
        </PDFDownloadLink>

        {/* Novo cálculo */}
        <button
          type="button"
          onClick={onNovoCalculo}
          className="flex items-center gap-2 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 hover:border-gray-400 dark:hover:border-slate-600 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Novo cálculo
        </button>

      </div>

    </div>
  );
}
