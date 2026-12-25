// src/components/calculadora/EtapaDimensoes.tsx
// Etapa 3 do wizard da Calculadora CUB — dimensões, estado e parâmetros do cálculo
import React, { useEffect, useState } from 'react';
import type { ProjetoPadrao, EstadoDisponivel, CalculadoraInput } from '../../types/cub';
import { calcularAreaEquivalente, FATORES_EQUIVALENCIA } from '../../hooks/useCub';

// ─── Constantes ───────────────────────────────────────────────

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

// ─── Helpers ──────────────────────────────────────────────────

function estadosUnicos(lista: EstadoDisponivel[]): string[] {
  return [...new Set(lista.map(e => e.estado))].sort();
}

function anosUnicos(lista: EstadoDisponivel[]): number[] {
  const anos = lista.map(e => new Date(e.mesReferencia).getUTCFullYear());
  return [...new Set(anos)].sort((a, b) => b - a); // mais recente primeiro
}

function mesAtual(): number {
  return new Date().getMonth() + 1; // 1–12
}

// ─── Componente de campo com label ────────────────────────────

interface CampoProps {
  label:    string;
  htmlFor:  string;
  children: React.ReactNode;
  dica?:    string; // tooltip
}

function Campo({ label, htmlFor, children, dica }: CampoProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <label htmlFor={htmlFor} className="text-sm font-medium text-gray-700 dark:text-slate-300">
          {label}
        </label>
        {dica && (
          <span className="group relative inline-flex cursor-help">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gray-200 dark:bg-slate-700 text-[10px] text-gray-500 dark:text-slate-300">
              ?
            </span>
            {/* Tooltip */}
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 w-64 -translate-x-1/2 rounded-lg bg-gray-800 dark:bg-slate-700 px-3 py-2 text-xs leading-relaxed text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
              {dica}
              <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-gray-800 dark:border-t-slate-700" />
            </span>
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

// ─── Helper de formatação ─────────────────────────────────────

function fmtN(v: number, decimais = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  }).format(v);
}

// ─── Estilos comuns ───────────────────────────────────────────

const inputCls =
  'w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-gray-800 dark:text-slate-100 ' +
  'focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 ' +
  'disabled:cursor-not-allowed disabled:bg-gray-50 dark:disabled:bg-slate-800 disabled:text-gray-400';

// ─── Componente principal ─────────────────────────────────────

interface Props {
  projetoSelecionado: ProjetoPadrao;
  estadosDisponiveis: EstadoDisponivel[];
  loading:            boolean;
  onCalcular:         (input: CalculadoraInput) => void;
}

interface FormState {
  area:       string;
  estado:     string;
  mes:        number;
  ano:        number;
  desonerado: boolean;
  bdi:        string;
}

export default function EtapaDimensoes({
  projetoSelecionado,
  estadosDisponiveis,
  loading,
  onCalcular,
}: Props) {
  const estados = estadosUnicos(estadosDisponiveis);
  const anos    = anosUnicos(estadosDisponiveis);

  const [form, setForm] = useState<FormState>({
    area:       '',
    estado:     estados[0] ?? '',
    mes:        mesAtual(),
    ano:        anos[0] ?? new Date().getFullYear(),
    desonerado: false,
    bdi:        '25',
  });

  const [erros, setErros] = useState<Partial<Record<keyof FormState, string>>>({});

  // Área equivalente calculada automaticamente a partir da área construída e do projeto
  const areaNum          = parseFloat(form.area);
  const areaEquivCalc    = !isNaN(areaNum) && areaNum > 0
    ? calcularAreaEquivalente(areaNum, projetoSelecionado.codigo)
    : null;
  const fatorEquivalencia = FATORES_EQUIVALENCIA[projetoSelecionado.codigo] ?? 1.0;

  // Atualiza estado padrão quando estadosDisponiveis carrega pela primeira vez
  useEffect(() => {
    if (estados.length > 0 && !form.estado) {
      setForm(prev => ({ ...prev, estado: estados[0] }));
    }
  }, [estados.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
    if (erros[key]) setErros(prev => ({ ...prev, [key]: undefined }));
  }

  function validar(): boolean {
    const novosErros: Partial<Record<keyof FormState, string>> = {};

    const areaNumVal = parseFloat(form.area);
    if (!form.area || isNaN(areaNumVal) || areaNumVal < 1) {
      novosErros.area = 'Informe a área construída (mínimo 1 m²)';
    }

    if (!form.estado) {
      novosErros.estado = 'Selecione um estado';
    }

    const bdiNum = parseFloat(form.bdi);
    if (isNaN(bdiNum) || bdiNum < 0 || bdiNum > 100) {
      novosErros.bdi = 'BDI deve estar entre 0 e 100';
    }

    setErros(novosErros);
    return Object.keys(novosErros).length === 0;
  }

  function handleCalcular() {
    if (!validar()) return;

    const areaConstruida = parseFloat(form.area);

    onCalcular({
      sigla:           projetoSelecionado.codigo,
      estado:          form.estado,
      area:            areaConstruida,
      areaEquivalente: areaEquivCalc ?? areaConstruida,
      bdi:             parseFloat(form.bdi),
      desonerado:      form.desonerado,
      mes:             form.mes,
      ano:             form.ano,
    });
  }

  return (
    <div className="space-y-6">

      {/* Resumo do projeto selecionado */}
      <div className="flex items-center gap-3 rounded-lg border border-brand-200 dark:border-brand-700/60 bg-brand-50 dark:bg-brand-900/30 px-4 py-3">
        <span className="font-mono text-lg font-bold text-brand-700 dark:text-brand-300">
          {projetoSelecionado.codigo}
        </span>
        <span className="text-sm text-brand-600 dark:text-brand-200">{projetoSelecionado.nome}</span>
      </div>

      {/* Grade de campos */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">

        {/* Área construída */}
        <Campo htmlFor="area" label="Área construída (m²)">
          <input
            id="area"
            type="number"
            min={1}
            step="0.01"
            placeholder="Ex: 200"
            value={form.area}
            onChange={e => setField('area', e.target.value)}
            className={`${inputCls} ${erros.area ? 'border-red-400 focus:border-red-400 focus:ring-red-400' : ''}`}
          />
          {erros.area && <p className="text-xs text-red-500">{erros.area}</p>}
        </Campo>

        {/* Área equivalente — calculada automaticamente */}
        <Campo
          htmlFor="areaEquivalente"
          label="Área equivalente (m²)"
          dica="Calculada automaticamente: Área Construída × Fator de Equivalência do projeto-padrão ABNT."
        >
          <div
            id="areaEquivalente"
            className="w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 px-3 py-2 text-sm text-gray-500 dark:text-slate-300 cursor-default select-none"
            aria-readonly="true"
          >
            {areaEquivCalc !== null ? fmtN(areaEquivCalc) : '—'}
          </div>
          <p className="text-xs text-gray-500 dark:text-slate-400">
            Fator de equivalência {projetoSelecionado.codigo}:{' '}
            {fmtN(fatorEquivalencia, 4).replace('.', ',')}
          </p>
        </Campo>

        {/* Estado */}
        <Campo htmlFor="estado" label="Estado (UF)">
          <select
            id="estado"
            value={form.estado}
            onChange={e => setField('estado', e.target.value)}
            className={`${inputCls} ${erros.estado ? 'border-red-400 focus:border-red-400 focus:ring-red-400' : ''}`}
          >
            {estados.length === 0 && (
              <option value="">Nenhum estado disponível</option>
            )}
            {estados.map(uf => (
              <option key={uf} value={uf}>{uf}</option>
            ))}
          </select>
          {erros.estado && <p className="text-xs text-red-500">{erros.estado}</p>}
        </Campo>

        {/* Mês */}
        <Campo htmlFor="mes" label="Mês de referência">
          <select
            id="mes"
            value={form.mes}
            onChange={e => setField('mes', parseInt(e.target.value, 10))}
            className={inputCls}
          >
            {MESES.map((nome, i) => (
              <option key={i + 1} value={i + 1}>{nome}</option>
            ))}
          </select>
        </Campo>

        {/* Ano */}
        <Campo htmlFor="ano" label="Ano de referência">
          <select
            id="ano"
            value={form.ano}
            onChange={e => setField('ano', parseInt(e.target.value, 10))}
            className={inputCls}
          >
            {anos.map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </Campo>

        {/* BDI */}
        <Campo htmlFor="bdi" label="BDI (%)">
          <input
            id="bdi"
            type="number"
            min={0}
            max={100}
            step="0.5"
            value={form.bdi}
            onChange={e => setField('bdi', e.target.value)}
            className={`${inputCls} ${erros.bdi ? 'border-red-400 focus:border-red-400 focus:ring-red-400' : ''}`}
          />
          {erros.bdi && <p className="text-xs text-red-500">{erros.bdi}</p>}
        </Campo>

      </div>

      {/* Modalidade de tributação */}
      <Campo htmlFor="desonerado" label="Modalidade de tributação da mão de obra">
        <div className="flex rounded-lg border border-gray-200 dark:border-slate-700 p-1 bg-gray-50 dark:bg-slate-800/70 w-fit gap-1">
          {[
            { value: false, label: 'Sem desoneração' },
            { value: true,  label: 'Com desoneração' },
          ].map(op => (
            <button
              key={String(op.value)}
              type="button"
              onClick={() => setField('desonerado', op.value)}
              className={[
                'rounded-md px-4 py-1.5 text-sm font-medium transition-all duration-150',
                form.desonerado === op.value
                  ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm border border-brand-200 dark:border-brand-700/60'
                  : 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200',
              ].join(' ')}
            >
              {op.label}
            </button>
          ))}
        </div>
      </Campo>

      {/* Botão calcular */}
      <div className="pt-2">
        <button
          type="button"
          onClick={handleCalcular}
          disabled={loading}
          className={[
            'flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white',
            'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:ring-offset-2',
            loading
              ? 'cursor-not-allowed bg-brand-300'
              : 'bg-brand-600 hover:bg-brand-700 active:scale-95',
          ].join(' ')}
        >
          {loading ? (
            <>
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Calculando…
            </>
          ) : (
            <>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              Calcular estimativa
            </>
          )}
        </button>
      </div>

    </div>
  );
}
