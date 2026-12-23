// src/pages/CalculadoraCubPage.tsx
// Calculadora Paramétrica CUB — wizard de 5 etapas
import React, { useState, useCallback, useRef } from 'react';
import { useCub } from '../hooks/useCub';
import { cubApi } from '../lib/api';
import EtapaCliente        from '../components/calculadora/EtapaCliente';
import EtapaTipoObra       from '../components/calculadora/EtapaTipoObra';
import EtapaProjetoPadrao  from '../components/calculadora/EtapaProjetoPadrao';
import EtapaDimensoes      from '../components/calculadora/EtapaDimensoes';
import EtapaResultado      from '../components/calculadora/EtapaResultado';
import type { Cliente }    from '../lib/api';
import type {
  ProjetoPadrao,
  CalculadoraInput,
  CalculadoraResultado,
} from '../types/cub';

// ─── Configuração das etapas ──────────────────────────────────

const ETAPAS = [
  { numero: 1, label: 'Cliente'       },
  { numero: 2, label: 'Tipo de obra'  },
  { numero: 3, label: 'Projeto-padrão'},
  { numero: 4, label: 'Dimensões'     },
  { numero: 5, label: 'Resultado'     },
] as const;

type NumEtapa = 1 | 2 | 3 | 4 | 5;

// ─── Toast simples ────────────────────────────────────────────

interface ToastItem { id: number; msg: string; tipo: 'success' | 'error' }

function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const ref = useRef(0);

  const toast = useCallback((msg: string, tipo: ToastItem['tipo'] = 'success') => {
    const id = ++ref.current;
    setToasts(prev => [...prev, { id, msg, tipo }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  }, []);

  return { toasts, toast };
}

// ─── Mapeamento tipoObra wizard → enum backend ─────────────────

const TIPO_OBRA_MAP: Record<string, string> = {
  CASA:      'CASA',
  EDIFICIO:  'EDIFICIO',
  GALPAO:    'GALPAO',
  POPULAR:   'CASA',
  COMERCIAL: 'NAO_DEFINIDO',
};

// ─── Sub-componente: barra de progresso ───────────────────────

function BarraProgresso({ etapaAtual }: { etapaAtual: number }) {
  return (
    <div className="flex items-center gap-0">
      {ETAPAS.map((etapa, idx) => {
        const concluida = etapaAtual > etapa.numero;
        const ativa     = etapaAtual === etapa.numero;

        return (
          <React.Fragment key={etapa.numero}>
            <div className="flex flex-col items-center gap-1.5 min-w-[64px]">
              <div
                className={[
                  'flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold border-2 transition-all duration-200',
                  concluida
                    ? 'bg-brand-600 border-brand-600 text-white'
                    : ativa
                      ? 'bg-white dark:bg-slate-900 border-brand-600 dark:border-brand-400 text-brand-600 dark:text-brand-400'
                      : 'bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-700 text-gray-400 dark:text-slate-500',
                ].join(' ')}
              >
                {concluida ? (
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  etapa.numero
                )}
              </div>
              <span
                className={[
                  'text-[10px] text-center leading-tight font-medium',
                  ativa ? 'text-brand-600 dark:text-brand-400' : concluida ? 'text-brand-500 dark:text-brand-400' : 'text-gray-400 dark:text-slate-500',
                ].join(' ')}
              >
                {etapa.label}
              </span>
            </div>

            {idx < ETAPAS.length - 1 && (
              <div className="flex-1 mb-5">
                <div
                  className={[
                    'h-0.5 w-full transition-all duration-300',
                    concluida ? 'bg-brand-600' : 'bg-gray-200 dark:bg-slate-700',
                  ].join(' ')}
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────

export default function CalculadoraCubPage() {
  const { projetosPadrao, estadosDisponiveis, calcular, loading, error } = useCub();
  const { toasts, toast } = useToast();

  const [etapa,              setEtapa]              = useState<NumEtapa>(1);
  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(null);
  const [tipoObra,           setTipoObra]           = useState<string | null>(null);
  const [siglasFiltradas,    setSiglasFiltradas]    = useState<string[]>([]);
  const [projetoSelecionado, setProjetoSelecionado] = useState<ProjetoPadrao | null>(null);
  const [inputCalculo,       setInputCalculo]       = useState<CalculadoraInput | null>(null);
  const [resultado,          setResultado]          = useState<CalculadoraResultado | null>(null);
  const [saving,             setSaving]             = useState(false);
  const [savedId,            setSavedId]            = useState<string | null>(null);

  // ── Handlers de avanço ────────────────────────────────────

  function handleSelecionarCliente(cliente: Cliente | null) {
    setClienteSelecionado(cliente);
    setEtapa(2);
  }

  function handleSelecionarTipo(tipo: string, siglas: string[]) {
    setTipoObra(tipo);
    setSiglasFiltradas(siglas);
    if (tipo !== tipoObra) setProjetoSelecionado(null);
    setEtapa(3);
  }

  function handleSelecionarProjeto(projeto: ProjetoPadrao) {
    setProjetoSelecionado(projeto);
    setEtapa(4);
  }

  async function handleCalcular(input: CalculadoraInput) {
    try {
      const res = await calcular(input);
      setInputCalculo(input);
      setResultado(res);
      setSavedId(null); // reseta estado de salvo para novo cálculo
      setEtapa(5);
    } catch {
      // erro já setado pelo hook
    }
  }

  async function handleSalvar() {
    if (!inputCalculo || !resultado || !projetoSelecionado || !tipoObra) return;
    setSaving(true);
    try {
      const res = await cubApi.salvarResultadoCub({
        tipoObra:      TIPO_OBRA_MAP[tipoObra] ?? 'NAO_DEFINIDO',
        estado:        inputCalculo.estado,
        sigla:         inputCalculo.sigla,
        areaM2:        inputCalculo.area,
        cubUnitario:   resultado.cubUtilizado,
        fatorCorrecao: 1,
        valorEstimado: resultado.total,
        clienteId:     clienteSelecionado?.id ?? null,
        parametros: {
          clienteNome:      clienteSelecionado?.nome     ?? null,
          clienteEndereco:  clienteSelecionado?.endereco ?? null,
          clienteCnpjCpf:   clienteSelecionado?.cnpjCpf  ?? null,
          projetoPadraoNome: projetoSelecionado.nome,
          bdi:             inputCalculo.bdi,
          desonerado:      inputCalculo.desonerado,
          mes:             inputCalculo.mes,
          ano:             inputCalculo.ano,
          areaEquivalente: resultado.areaEquivalente,
          materiais:       resultado.materiais,
          maoDeObra:       resultado.maoDeObra,
          despesasAdm:     resultado.despesasAdm,
          equipamentos:    resultado.equipamentos,
          subtotal:        resultado.subtotal,
          bdiValor:        resultado.bdiValor,
        },
      });
      setSavedId(res.id);
      toast('Estimativa salva com sucesso');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erro ao salvar estimativa';
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleNovoCalculo() {
    setEtapa(1);
    setClienteSelecionado(null);
    setTipoObra(null);
    setSiglasFiltradas([]);
    setProjetoSelecionado(null);
    setInputCalculo(null);
    setResultado(null);
    setSavedId(null);
  }

  // ── Handler voltar ────────────────────────────────────────

  function handleVoltar() {
    if      (etapa === 2) setEtapa(1);
    else if (etapa === 3) setEtapa(2);
    else if (etapa === 4) setEtapa(3);
    else if (etapa === 5) setEtapa(4);
  }

  // ── Renderização ──────────────────────────────────────────

  return (
    <div className="min-h-full bg-gray-50 dark:bg-slate-950 flex flex-col">
      {/* Topbar padrão */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Orç. Paramétrico</div>
        </div>
        <div className="topbar-actions">
          <span className="text-xs text-slate-500 dark:text-slate-400">ABNT NBR 12721 · CUB</span>
        </div>
      </div>

      <div className="w-full mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">

        {/* Barra de progresso */}
        <BarraProgresso etapaAtual={etapa} />

        {/* Mensagem de erro global */}
        {error && (
          <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Card de conteúdo da etapa */}
        <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm">

          {/* Título da etapa + botão voltar */}
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-800 px-6 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400">
                Etapa {etapa} de {ETAPAS.length}
              </p>
              <h2 className="text-base font-semibold text-gray-800 dark:text-slate-100">
                {ETAPAS[etapa - 1].label}
              </h2>
            </div>
            {etapa > 1 && etapa < 5 && (
              <button
                type="button"
                onClick={handleVoltar}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
                Voltar
              </button>
            )}
          </div>

          {/* Conteúdo da etapa */}
          <div className="px-6 py-6">

            {etapa === 1 && (
              <EtapaCliente
                clienteSelecionado={clienteSelecionado}
                onSelect={handleSelecionarCliente}
                onClear={() => setClienteSelecionado(null)}
              />
            )}

            {etapa === 2 && (
              <EtapaTipoObra
                selecionado={tipoObra ?? undefined}
                onSelect={handleSelecionarTipo}
              />
            )}

            {etapa === 3 && (
              <EtapaProjetoPadrao
                projetosPadrao={projetosPadrao}
                siglasFiltradas={siglasFiltradas}
                selecionado={projetoSelecionado}
                onSelect={handleSelecionarProjeto}
              />
            )}

            {etapa === 4 && projetoSelecionado && (
              <EtapaDimensoes
                projetoSelecionado={projetoSelecionado}
                estadosDisponiveis={estadosDisponiveis}
                loading={loading}
                onCalcular={handleCalcular}
              />
            )}

            {etapa === 5 && resultado && inputCalculo && projetoSelecionado && (
              <EtapaResultado
                resultado={resultado}
                projetoSelecionado={projetoSelecionado}
                input={inputCalculo}
                cliente={clienteSelecionado}
                onNovoCalculo={handleNovoCalculo}
                onSalvar={handleSalvar}
                saving={saving}
                savedId={savedId}
              />
            )}

          </div>
        </div>

      </div>

      {/* Toast container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        {toasts.map(t => (
          <div
            key={t.id}
            className={[
              'flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg',
              t.tipo === 'success'
                ? 'bg-green-600 text-white'
                : 'bg-red-600 text-white',
            ].join(' ')}
          >
            {t.tipo === 'success' ? (
              <svg className="h-4 w-4 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="h-4 w-4 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            )}
            {t.msg}
          </div>
        ))}
      </div>

    </div>
  );
}
