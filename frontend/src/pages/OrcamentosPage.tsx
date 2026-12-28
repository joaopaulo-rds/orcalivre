// src/pages/OrcamentosPage.tsx
// ============================================================
// Lista de orçamentos — renderizada dentro do AppShell.
// Sidebar e CSS base são fornecidos pelo AppShell.
// ============================================================

import { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pdf } from '@react-pdf/renderer';
import { orcamentosApi, clientesApi, cubApi } from '../lib/api';
import type { Orcamento, StatusOrcamento, TipoObra, EstimativaCub, EstimativaParametrosCub, Cliente } from '../lib/api';
import EstimativaCubPDF from '../components/calculadora/EstimativaCubPDF';
import StatusOrcamentoBadge, { STATUS_LIST } from '../components/orcamento/StatusOrcamentoBadge';
import ModalImportarOrcamento from '../components/orcamento/ModalImportarOrcamento';
import BannerOnboardingSinapi from '../components/BannerOnboardingSinapi';
import { baixarBlobArquivo, gerarNomeFallbackOrcaLivre } from '../lib/orcamentoArquivo';
import { useEmpresaPerfil } from '../hooks/useEmpresaPerfil';
import type { ProjetoPadrao, CalculadoraResultado, CalculadoraInput } from '../types/cub';

// ─── Constantes ────────────────────────────────────────────

const ESTADOS_BR = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA',
  'MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN',
  'RO','RR','RS','SC','SE','SP','TO',
];

const TIPOS_OBRA: Array<{ value: TipoObra; label: string }> = [
  { value: 'NAO_DEFINIDO', label: 'Não definido' },
  { value: 'CASA',         label: 'Casa'         },
  { value: 'EDIFICIO',     label: 'Edifício'     },
  { value: 'GALPAO',       label: 'Galpão'       },
  { value: 'REFORMA',      label: 'Reforma'      },
];

const TIPO_LABEL: Record<TipoObra, string> = {
  CASA:        'Casa',
  EDIFICIO:    'Edifício',
  GALPAO:      'Galpão',
  REFORMA:     'Reforma',
  NAO_DEFINIDO:'—',
};

// ─── Formatadores ──────────────────────────────────────────

function fmtBRL(v: number | null): string {
  if (v === null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
}

function fmtN(v: number, decimais = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  }).format(v);
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

// ─── Toast ─────────────────────────────────────────────────

type ToastType = 'success' | 'error' | 'info';
interface ToastMsg { id: number; msg: string; type: ToastType }

function useToast() {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const add = useCallback((msg: string, type: ToastType = 'info') => {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 12000);
  }, []);
  return { toasts, add };
}

// ─── Modal "Novo Orçamento" ────────────────────────────────

function NovoOrcamentoModal({
  open, onClose, onCriado,
}: {
  open: boolean;
  onClose: () => void;
  onCriado: (id: string) => void;
}) {
  const [nome, setNome] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [estado, setEstado] = useState('GO');
  const [desonerado, setDesonerado] = useState(false);
  const [tipoPCI, setTipoPCI] = useState(true);
  const [enderecoObra, setEnderecoObra] = useState('');
  const [areaM2, setAreaM2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: clientesData } = useQuery({
    queryKey: ['clientes', 'dropdown'],
    queryFn: () => clientesApi.listar(),
    staleTime: 60_000,
  });
  const clientes = clientesData?.data ?? [];

  const ESTADOS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

  async function handleSubmit() {
    if (!nome.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const orc = await orcamentosApi.criar({
        nome: nome.trim(),
        tipoObra: 'NAO_DEFINIDO',
        clienteId: clienteId || null,
        estado: estado || null,
        desonerado,
        tipoPCI,
        enderecoObra: enderecoObra.trim() || null,
        areaM2: areaM2 ? Number(areaM2) : null,
      } as Parameters<typeof orcamentosApi.criar>[0] & { tipoPCI?: boolean; enderecoObra?: string | null; areaM2?: number | null });
      onCriado(orc.id);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Erro ao criar orçamento.');
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">

        {/* Header */}
        <div
          className="text-white px-6 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center text-base font-bold">
              +
            </div>
            <h2 className="font-bold text-sm tracking-wide">Novo Orçamento</h2>
          </div>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white transition-colors text-lg leading-none"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">

          {/* Nome */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
              Nome do Orçamento <span className="text-red-500">*</span>
            </label>
            <input
              autoFocus
              type="text"
              value={nome}
              onChange={e => setNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              placeholder="Ex: Casa Residencial — João Silva"
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
            />
          </div>

          {/* Cliente */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
              Cliente
            </label>
            <select
              value={clienteId}
              onChange={e => setClienteId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 bg-white"
            >
              <option value="">— Sem cliente —</option>
              {clientes.map(c => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
              Endereço da Obra
            </label>
            <input
              type="text"
              value={enderecoObra}
              onChange={e => setEnderecoObra(e.target.value)}
              placeholder="Ex: Rua das Flores, 123 — Goiânia/GO"
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
            />
          </div>

          {/* Tipo de Orçamento */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
              Tipo de Orçamento
            </label>
            <div className="grid grid-cols-2 gap-3">
              {[
                { value: true,  label: 'PCI Caixa', desc: '20 capítulos fixos', icon: '🏦' },
                { value: false, label: 'Livre',     desc: 'Capítulos personalizados', icon: '📋' },
              ].map(opt => (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => setTipoPCI(opt.value)}
                  className={`p-3 rounded-lg border-2 text-left transition-all ${
                    tipoPCI === opt.value
                      ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-lg mb-1">{opt.icon}</div>
                  <div className={`text-sm font-semibold ${tipoPCI === opt.value ? 'text-cyan-700 dark:text-cyan-300' : 'text-slate-700 dark:text-slate-200'}`}>
                    {opt.label}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
            {tipoPCI && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2">
                ℹ Os 20 capítulos da planilha PCI da Caixa serão criados automaticamente.
              </p>
            )}
          </div>

          {/* Estado + Desonerado */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
                Estado (UF)
              </label>
              <select
                value={estado}
                onChange={e => setEstado(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 bg-white"
              >
                {ESTADOS.map(uf => (
                  <option key={uf} value={uf}>{uf}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
                Tabela SINAPI
              </label>
              <button
                type="button"
                onClick={() => setDesonerado(v => !v)}
                className={`w-full h-10 rounded-lg border-2 text-sm font-medium transition-all flex items-center justify-between px-3 ${
                  desonerado
                    ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <span>{desonerado ? 'Com desoneração' : 'Sem desoneração'}</span>
                <div className={`w-8 h-4 rounded-full relative transition-colors ${desonerado ? 'bg-cyan-500' : 'bg-slate-200 dark:bg-slate-600'}`}>
                  <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-all ${desonerado ? 'left-4' : 'left-0.5'}`} />
                </div>
              </button>
              <p className="text-xs text-slate-400 mt-1">
                {desonerado ? 'INSS sobre faturamento' : 'INSS sobre folha'}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">
              Área Total da Obra (m²)
            </label>
            <div className="relative">
              <input
                type="number"
                min="0"
                step="0.01"
                value={areaM2}
                onChange={e => setAreaM2(e.target.value)}
                placeholder="Ex: 120"
                className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent pr-12"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-medium">m²</span>
            </div>
          </div>

          {/* Erro */}
          {error && (
            <div className="bg-[var(--red-bg)] border border-[var(--red-border)] rounded-lg px-3 py-2.5 text-sm text-[var(--red-text)]">
              ⚠ {error}
            </div>
          )}

          {/* Botões */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!nome.trim() || loading}
              className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-[#0588A6] hover:bg-[#025a6e] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {loading ? 'Criando…' : '+ Criar Orçamento'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Modal de edição de orçamento existente ───────────────────────────────────

interface EditarOrcamentoModalProps {
  orcamento: Orcamento;
  clientes: Cliente[];
  onClose: () => void;
  onSalvo: () => void;
}

function EditarOrcamentoModal({ orcamento, clientes, onClose, onSalvo }: EditarOrcamentoModalProps) {
  const [nome, setNome] = useState(orcamento.nome || '');
  const [clienteId, setClienteId] = useState(orcamento.clienteId || '');
  const [enderecoObra, setEnderecoObra] = useState((orcamento as Orcamento & { enderecoObra?: string | null }).enderecoObra || '');
  const [areaM2, setAreaM2] = useState((orcamento as Orcamento & { areaM2?: number | null }).areaM2 ? String((orcamento as Orcamento & { areaM2?: number | null }).areaM2) : '');
  const [estado, setEstado] = useState(orcamento.estado || 'GO');
  const [desonerado, setDesonerado] = useState(orcamento.desonerado ?? false);
  const [validadeDias, setValidadeDias] = useState(String(orcamento.validadeDias ?? 30));
  const [prazoExecucao, setPrazoExecucao] = useState(orcamento.prazoExecucao || '');
  const [condicoesPagamento, setCondicoesPagamento] = useState(orcamento.condicoesPagamento || '');
  const [observacoes, setObservacoes] = useState(orcamento.observacoes || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

  async function handleSubmit() {
    if (!nome.trim()) { setError('Nome do orçamento é obrigatório'); return; }
    setLoading(true);
    setError('');
    try {
      const valDiasNum = parseInt(validadeDias, 10);
      await orcamentosApi.atualizar(orcamento.id, {
        nome: nome.trim(),
        clienteId: clienteId || null,
        enderecoObra: enderecoObra.trim() || null,
        areaM2: areaM2 ? parseFloat(areaM2) : null,
        estado,
        desonerado,
        validadeDias: Number.isFinite(valDiasNum) && valDiasNum > 0 ? valDiasNum : 30,
        prazoExecucao: prazoExecucao.trim() || null,
        condicoesPagamento: condicoesPagamento.trim() || null,
        observacoes: observacoes.trim() || null,
      } as unknown as Partial<Orcamento>);
      onSalvo();
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro ao salvar';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}
        style={{ width: '520px', maxHeight: '90vh', overflowY: 'auto' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 34, height: 34, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#fff' }}>✏️</div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Editar Orçamento</div>
            <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>{(orcamento as Orcamento & { numeroOrcamento?: string }).numeroOrcamento}</div>
          </div>
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>

        {/* Corpo */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Nome */}
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              NOME DO ORÇAMENTO *
            </label>
            <input
              className="field-input"
              value={nome}
              onChange={e => setNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              placeholder="Ex: Casa Residencial — João Silva"
              style={{ marginTop: 6, width: '100%' }}
              autoFocus
            />
          </div>

          {/* Cliente */}
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              CLIENTE
            </label>
            <select
              className="field-input"
              value={clienteId}
              onChange={e => setClienteId(e.target.value)}
              style={{ marginTop: 6, width: '100%' }}
            >
              <option value="">— Sem cliente —</option>
              {clientes.map(c => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>

          {/* Endereço */}
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              ENDEREÇO DA OBRA
            </label>
            <input
              className="field-input"
              value={enderecoObra}
              onChange={e => setEnderecoObra(e.target.value)}
              placeholder="Ex: Rua das Flores, 123 — Goiânia/GO"
              style={{ marginTop: 6, width: '100%' }}
            />
          </div>

          {/* Estado + Desonerado */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                ESTADO (UF)
              </label>
              <select
                className="field-input"
                value={estado}
                onChange={e => setEstado(e.target.value)}
                style={{ marginTop: 6, width: '100%' }}
              >
                {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                TABELA SINAPI
              </label>
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setDesonerado(!desonerado)}
                  style={{
                    width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
                    background: desonerado ? '#0588A6' : 'var(--border-strong)', position: 'relative', transition: 'background 0.2s'
                  }}
                >
                  <div style={{
                    width: 18, height: 18, borderRadius: '50%', background: '#fff',
                    position: 'absolute', top: 3, left: desonerado ? 23 : 3, transition: 'left 0.2s'
                  }} />
                </button>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{desonerado ? 'Com desoneração' : 'Sem desoneração'}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                {desonerado ? 'Contrib. previdenciária sobre receita' : 'INSS sobre folha'}
              </div>
            </div>
          </div>

          {/* Área m² */}
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              ÁREA TOTAL DA OBRA (M²)
            </label>
            <div style={{ position: 'relative', marginTop: 6 }}>
              <input
                className="field-input"
                type="number"
                value={areaM2}
                onChange={e => setAreaM2(e.target.value)}
                placeholder="Ex: 120"
                style={{ width: '100%', paddingRight: 36 }}
              />
              <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: 13 }}>m²</span>
            </div>
          </div>

          {/* Proposta e Observações */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-brand)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Proposta e Observações (Relatórios)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Validade (dias)
                </label>
                <input
                  className="field-input"
                  type="number"
                  min="1"
                  max="3650"
                  value={validadeDias}
                  onChange={e => setValidadeDias(e.target.value)}
                  style={{ marginTop: 5, width: '100%' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Prazo de execução
                </label>
                <input
                  className="field-input"
                  type="text"
                  value={prazoExecucao}
                  onChange={e => setPrazoExecucao(e.target.value)}
                  placeholder="Ex: 6 meses"
                  style={{ marginTop: 5, width: '100%' }}
                />
              </div>
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Condições de pagamento
              </label>
              <input
                className="field-input"
                type="text"
                value={condicoesPagamento}
                onChange={e => setCondicoesPagamento(e.target.value)}
                placeholder="Ex: 30% entrada + medições quinzenais"
                style={{ marginTop: 5, width: '100%' }}
              />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Observações (1 tópico por linha)
              </label>
              <textarea
                className="field-input"
                rows={3}
                value={observacoes}
                onChange={e => setObservacoes(e.target.value)}
                placeholder="Deixe em branco para usar as notas técnicas padrão..."
                style={{ marginTop: 5, width: '100%', resize: 'vertical' }}
              />
            </div>
          </div>

          {/* Erro */}
          {error && (
            <div style={{ background: 'var(--red-bg)', border: '1px solid var(--red-border)', borderRadius: 8, padding: '10px 14px', color: 'var(--red-text)', fontSize: 13 }}>
              {error}
            </div>
          )}

          {/* Botões */}
          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 4 }}>
            <button className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancelar</button>
            <button
              className="btn btn-primary"
              onClick={handleSubmit}
              disabled={!nome.trim() || loading}
            >
              {loading ? 'Salvando...' : '✓ Salvar alterações'}
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Helpers para reconstrução do PDF a partir de EstimativaCub ──────────────

const MESES_ABBR = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function buildResultado(est: EstimativaCub): CalculadoraResultado | null {
  const p = est.parametros;
  if (!p) return null;
  return {
    materiais:      p.materiais,
    maoDeObra:      p.maoDeObra,
    despesasAdm:    p.despesasAdm,
    equipamentos:   p.equipamentos,
    subtotal:       p.subtotal,
    bdiValor:       p.bdiValor,
    total:          est.total,
    cubUtilizado:   est.cubUtilizado,
    areaEquivalente: p.areaEquivalente,
  };
}

function buildInput(est: EstimativaCub): CalculadoraInput | null {
  const p = est.parametros;
  if (!p || est.mesReferencia === null || est.anoReferencia === null) return null;
  return {
    sigla:           est.projetoPadraoSigla ?? '',
    estado:          est.estado,
    area:            est.areaConstruida,
    areaEquivalente: p.areaEquivalente,
    bdi:             p.bdi,
    desonerado:      p.desonerado,
    mes:             p.mes,
    ano:             p.ano,
  };
}

function buildProjeto(est: EstimativaCub): ProjetoPadrao | null {
  if (!est.projetoPadraoSigla) return null;
  return {
    id:       '',
    codigo:   est.projetoPadraoSigla,
    nome:     est.parametros?.projetoPadraoNome ?? est.projetoPadraoNome ?? est.projetoPadraoSigla,
    tipo:     'RESIDENCIAL',
    padrao:   null,
    descricao: null,
  };
}

function buildCliente(est: EstimativaCub): Cliente | null {
  const p = est.parametros;
  if (!p?.clienteNome) return null;
  return {
    id:        est.clienteId ?? '',
    nome:      p.clienteNome,
    endereco:  p.clienteEndereco ?? undefined,
    cnpjCpf:   p.clienteCnpjCpf  ?? undefined,
    tipoObra:  'NAO_DEFINIDO',
    createdAt: '',
    updatedAt: '',
  };
}

// ─── Seção de Estimativas Paramétricas CUB ────────────────────────────────────

interface SecaoEstimativasProps {
  clienteId: string;
  addToast:  (msg: string, type: ToastType) => void;
}

function SecaoEstimativasCub({ clienteId, addToast }: SecaoEstimativasProps) {
  const qc = useQueryClient();
  const { empresa: empresaPerfil } = useEmpresaPerfil();
  const [deletandoId,  setDeletandoId]  = useState<string | null>(null);
  const [confirmId,    setConfirmId]    = useState<string | null>(null);
  const [pdfGerandoId, setPdfGerandoId] = useState<string | null>(null);

  const { data: estimativas = [], isLoading } = useQuery({
    queryKey: ['cub-estimativas', clienteId],
    queryFn:  () => cubApi.listarEstimativasCub(clienteId),
    staleTime: 30_000,
  });

  async function handleDownloadPdf(est: EstimativaCub) {
    const resultado = buildResultado(est);
    const input     = buildInput(est);
    const projeto   = buildProjeto(est);
    if (!resultado || !input || !projeto) return;
    const cliente = buildCliente(est);
    const nomeArq = `estimativa_cub_${est.projetoPadraoSigla ?? 'CUB'}_${est.estado}.pdf`;
    setPdfGerandoId(est.id);
    try {
      const blob = await pdf(
        <EstimativaCubPDF
          resultado={resultado}
          projetoSelecionado={projeto}
          input={input}
          cliente={cliente}
          empresa={empresaPerfil}
        />
      ).toBlob();
      const url  = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href     = url;
      link.download = nomeArq;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      addToast(e instanceof Error ? e.message : 'Erro ao gerar PDF', 'error');
    } finally {
      setPdfGerandoId(null);
    }
  }

  async function handleExcluir(id: string) {
    setDeletandoId(id);
    try {
      await cubApi.deletarEstimativaCub(id);
      qc.invalidateQueries({ queryKey: ['cub-estimativas', clienteId] });
      addToast('Estimativa excluída', 'success');
    } catch (e: unknown) {
      addToast(e instanceof Error ? e.message : 'Erro ao excluir', 'error');
    } finally {
      setDeletandoId(null);
      setConfirmId(null);
    }
  }

  return (
    <>
      <style>{CUB_CSS}</style>
      <div className="cub-section">
        <div className="cub-header">
          <h2 className="cub-title">Estimativas Paramétricas (CUB)</h2>
          {isLoading && <span className="cub-loading">carregando…</span>}
        </div>

        {!isLoading && estimativas.length === 0 && (
          <div className="cub-empty">
            Nenhuma estimativa paramétrica salva para este cliente.
          </div>
        )}

        {estimativas.length > 0 && (
          <div className="orc-table-wrap">
            <table className="orc-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th style={{ minWidth: 160 }}>Projeto-padrão</th>
                  <th className="right">Área</th>
                  <th className="right">CUB (R$/m²)</th>
                  <th className="right">Total estimado</th>
                  <th style={{ whiteSpace: 'nowrap', minWidth: 120 }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {estimativas.map(est => {
                  const periodo = (est.mesReferencia !== null && est.anoReferencia !== null)
                    ? `${MESES_ABBR[est.mesReferencia - 1]}/${est.anoReferencia}`
                    : '—';
                  const pdfOk = buildResultado(est) !== null && buildInput(est) !== null && buildProjeto(est) !== null;

                  return (
                    <tr key={est.id} className="cub-row">
                      <td className="cub-td">
                        {new Date(est.criadoEm).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="cub-td">
                        <div className="cub-projeto-wrap">
                          <span className="cub-sigla">{est.projetoPadraoSigla ?? '—'}</span>
                          {est.projetoPadraoNome && (
                            <span className="cub-nome-projeto">{est.projetoPadraoNome}</span>
                          )}
                          <span className="cub-estado-periodo">{est.estado} / {periodo}</span>
                        </div>
                      </td>
                      <td className="cub-td right">
                        <span className="cub-area">
                          {fmtN(est.areaConstruida)} m²
                          {est.areaEquivalente !== null && (
                            <> → {fmtN(est.areaEquivalente)} m²</>
                          )}
                        </span>
                      </td>
                      <td className="cub-td right cub-mono">{fmtBRL(est.cubUtilizado)}</td>
                      <td className="cub-td right">
                        <div className="cub-total-wrap">
                          <span className="cub-mono cub-total">{fmtBRL(est.total)}</span>
                          {est.bdi !== null && (
                            <span className="cub-bdi-sub">BDI {fmtN(est.bdi, 1)}%</span>
                          )}
                        </div>
                      </td>
                      <td className="cub-td">
                        <div className="cub-actions">
                          <button
                            type="button"
                            disabled={!pdfOk || pdfGerandoId === est.id}
                            className="cub-btn cub-btn-pdf"
                            title={pdfOk ? 'Baixar PDF' : 'Dados incompletos'}
                            onClick={() => handleDownloadPdf(est)}
                          >
                            {pdfGerandoId === est.id ? '…' : '⬇ PDF'}
                          </button>
                          <button
                            type="button"
                            className="cub-btn cub-btn-del"
                            disabled={deletandoId === est.id}
                            onClick={() => setConfirmId(est.id)}
                            title="Excluir estimativa"
                          >
                            {deletandoId === est.id ? '…' : 'Excluir'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de confirmação de exclusão */}
      {confirmId !== null && (
        <div className="modal-overlay" onClick={() => setConfirmId(null)}>
          <div className="modal-box" style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header" style={{ background: '#7f1d1d' }}>
              <h2 className="modal-title">Confirmar exclusão</h2>
              <button className="modal-close-btn" onClick={() => setConfirmId(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                Esta estimativa será excluída permanentemente. Esta ação não pode ser desfeita.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setConfirmId(null)}
                disabled={deletandoId !== null}>
                Cancelar
              </button>
              <button
                className="btn"
                style={{ background: '#dc2626', color: 'white' }}
                onClick={() => handleExcluir(confirmId)}
                disabled={deletandoId !== null}
              >
                {deletandoId !== null ? 'Excluindo…' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Menu de ações por orçamento ───────────────────────────

function MenuAcoesOrcamento({
  onDuplicar,
  onExportar,
  onRenomear,
  onEditarInfo,
  onExcluir,
  onAbrirMedicoes,
}: {
  onDuplicar: () => void;
  onExportar: () => void;
  onRenomear: () => void;
  onEditarInfo: () => void;
  onExcluir: () => void;
  onAbrirMedicoes?: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function handleClick(e: MouseEvent) {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) setAberto(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [aberto]);

  function handleOpen(e: React.MouseEvent) {
    e.stopPropagation();
    if (aberto) { setAberto(false); return; }
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuHeight = onAbrirMedicoes ? 235 : 200;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < menuHeight ? rect.top - menuHeight - 4 : rect.bottom + 4;
    setPos({ top, right: window.innerWidth - rect.right });
    setAberto(true);
  }

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button ref={btnRef} onClick={handleOpen} className="orc-menu-btn" title="Ações">
        ☰
      </button>
      {aberto && (
        <div
          ref={menuRef}
          style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 1000 }}
          className="orc-menu-dropdown"
        >
          {onAbrirMedicoes && (
            <button className="orc-menu-item" onClick={e => { e.stopPropagation(); setAberto(false); onAbrirMedicoes(); }}>
              <span>▦</span> Medições da obra
            </button>
          )}
          <button className="orc-menu-item" onClick={e => { e.stopPropagation(); setAberto(false); onRenomear(); }}>
            <span>✏</span> Renomear
          </button>
          <button className="orc-menu-item" onClick={e => { e.stopPropagation(); setAberto(false); onEditarInfo(); }}>
            <span>✏️</span> Editar info
          </button>
          <button className="orc-menu-item" onClick={e => { e.stopPropagation(); setAberto(false); onDuplicar(); }}>
            <span>⧉</span> Duplicar
          </button>
          <button className="orc-menu-item" onClick={e => { e.stopPropagation(); setAberto(false); onExportar(); }}>
            <span>↓</span> Exportar (.orcalivre)
          </button>
          <div style={{ height: 1, background: 'var(--border-color)', margin: '4px 0' }} />
          <button className="orc-menu-item orc-menu-danger" onClick={e => { e.stopPropagation(); setAberto(false); onExcluir(); }}>
            <span>✕</span> Excluir
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Skeleton de loading ───────────────────────────────────

function TableSkeleton() {
  return (
    <div className="skeleton-wrap">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="skeleton-row">
          <div className="skel" style={{ width: '30%' }} />
          <div className="skel" style={{ width: '18%' }} />
          <div className="skel" style={{ width: '10%' }} />
          <div className="skel" style={{ width: '12%' }} />
          <div className="skel" style={{ width: '14%' }} />
          <div className="skel" style={{ width: '10%' }} />
        </div>
      ))}
    </div>
  );
}

// ─── Página principal ──────────────────────────────────────

export default function OrcamentosPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toasts, add: addToast } = useToast();
  const [showModal, setShowModal] = useState(false);
  const [showImportarModal, setShowImportarModal] = useState(false);
  const qc = useQueryClient();
  const [renomearOrc, setRenomearOrc] = useState<{ id: string; nome: string } | null>(null);
  const [novoNome, setNovoNome] = useState('');
  const [editarInfoOrc, setEditarInfoOrc] = useState<Orcamento | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState<{ id: string; nome: string } | null>(null);
  const [processando, setProcessando] = useState(false);

  const { data: clientesData } = useQuery({
    queryKey: ['clientes', 'dropdown'],
    queryFn: () => clientesApi.listar(),
    staleTime: 60_000,
  });
  const clientes = clientesData?.data ?? [];

  async function handleDuplicar(orc: Orcamento) {
    setProcessando(true);
    addToast(`Duplicando "${orc.nome}"…`, 'info');
    try {
      const novoOrc = await orcamentosApi.duplicar(orc.id);
      addToast(`"${novoOrc.nome}" criado com sucesso!`, 'success');
      qc.invalidateQueries({ queryKey: ['orcamentos'] });
    } catch (err) {
      console.error('Erro ao duplicar:', err);
      addToast(err instanceof Error ? err.message : 'Erro ao duplicar orçamento', 'error');
    } finally {
      setProcessando(false);
    }
  }

  async function handleExportar(orc: Orcamento) {
    setProcessando(true);
    try {
      const { blob, filename } = await orcamentosApi.exportarArquivo(orc.id);
      baixarBlobArquivo(blob, filename || gerarNomeFallbackOrcaLivre(orc.nome, orc.numeroOrcamento));
      addToast(`"${orc.nome}" exportado em .orcalivre`, 'success');
    } catch (err) {
      console.error('Erro ao exportar:', err);
      addToast(err instanceof Error ? err.message : 'Erro ao exportar orçamento', 'error');
    } finally {
      setProcessando(false);
    }
  }

  async function handleRenomear() {
    if (!renomearOrc || !novoNome.trim()) return;
    setProcessando(true);
    try {
      await orcamentosApi.atualizar(renomearOrc.id, { nome: novoNome.trim() });
      qc.invalidateQueries({ queryKey: ['orcamentos'] });
      addToast('Orçamento renomeado', 'success');
      setRenomearOrc(null);
      setNovoNome('');
    } catch {
      addToast('Erro ao renomear', 'error');
    } finally {
      setProcessando(false);
    }
  }

  async function handleExcluir() {
    if (!confirmarExclusao) return;
    setProcessando(true);
    try {
      await orcamentosApi.excluir(confirmarExclusao.id);
      qc.invalidateQueries({ queryKey: ['orcamentos'] });
      addToast('Orçamento excluído', 'info');
      setConfirmarExclusao(null);
    } catch {
      addToast('Erro ao excluir orçamento', 'error');
    } finally {
      setProcessando(false);
    }
  }

  // Filtro por cliente (vindo de /clientes → "Ver orçamentos")
  const filtroClienteId   = searchParams.get('clienteId')   ?? undefined;
  const filtroClienteNome = searchParams.get('clienteNome') ?? undefined;

  // Filtro por status
  const [filtroStatus, setFiltroStatus] = useState<'' | StatusOrcamento>('');
  const [atualizandoStatusId, setAtualizandoStatusId] = useState<string | null>(null);

  // Busca com debounce de 400ms
  const [buscaInput, setBuscaInput] = useState('');
  const [buscaDebounced, setBuscaDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setBuscaDebounced(buscaInput.trim()), 400);
    return () => clearTimeout(t);
  }, [buscaInput]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['orcamentos', filtroClienteId, buscaDebounced, filtroStatus],
    queryFn:  () => orcamentosApi.listar({
      ...(filtroClienteId  && { clienteId: filtroClienteId }),
      ...(buscaDebounced   && { busca: buscaDebounced }),
      ...(filtroStatus     && { status: filtroStatus }),
    }),
    staleTime: 0,
  });

  const orcamentos: Orcamento[] = data?.data ?? [];
  const contadores = data?.contadoresStatus ?? {
    TODOS: orcamentos.length,
    RASCUNHO: 0,
    ENVIADO: 0,
    APROVADO: 0,
    EM_OBRA: 0,
    RECUSADO: 0,
  };

  async function handleAlterarStatus(orc: Orcamento, novoStatus: StatusOrcamento) {
    setAtualizandoStatusId(orc.id);
    try {
      await orcamentosApi.atualizar(orc.id, { status: novoStatus });
      qc.invalidateQueries({ queryKey: ['orcamentos'] });
      addToast(`Status atualizado para ${STATUS_LIST.find(s => s.value === novoStatus)?.label ?? novoStatus}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Erro ao atualizar status', 'error');
    } finally {
      setAtualizandoStatusId(null);
    }
  }

  const handleRowClick = useCallback((id: string) => {
    navigate(`/orcamentos/${id}`);
  }, [navigate]);

  const handleModalSuccess = useCallback((id: string) => {
    setShowModal(false);
    navigate(`/orcamentos/${id}`);
  }, [navigate]);

  return (
    <>
      <style>{PAGE_CSS}</style>

      {/* Topbar — position:sticky herdado do AppShell CSS */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Orçamentos</div>
          {/* Banner de filtro por cliente */}
          {filtroClienteNome && (
            <div className="orc-filter-tag">
              <span>Cliente: <strong>{filtroClienteNome}</strong></span>
              <button
                className="orc-filter-clear"
                onClick={() => setSearchParams({})}
                title="Limpar filtro"
              >
                ✕
              </button>
            </div>
          )}
        </div>
        <div className="topbar-actions">
          <button className="btn btn-outline" onClick={() => setShowImportarModal(true)}>
            ↑ Importar Orçamento
          </button>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            + Novo Orçamento
          </button>
        </div>
      </div>

      {/* Conteúdo — sem overflow próprio, scroll via AppShell .main */}
      <div className="orc-content">

        <BannerOnboardingSinapi style={{ marginBottom: 16 }} />

        {/* Campo de busca + Filtro de Status */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
          <input
            type="text"
            value={buscaInput}
            onChange={e => setBuscaInput(e.target.value)}
            placeholder="Buscar por Nº, nome ou cliente..."
            className="orc-search-input"
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className={`status-pill${filtroStatus === '' ? ' ativo' : ''}`}
              onClick={() => setFiltroStatus('')}
            >
              <span>Todos</span>
              <span className="status-pill-count">{contadores.TODOS}</span>
            </button>
            {STATUS_LIST.map(st => {
              const ativo = filtroStatus === st.value;
              const qtd = contadores[st.value] ?? 0;
              return (
                <button
                  key={st.value}
                  type="button"
                  className={`status-pill${ativo ? ' ativo' : ''}`}
                  onClick={() => setFiltroStatus(st.value)}
                  style={ativo ? { background: st.bg, borderColor: st.border, color: st.color } : undefined}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: st.dot, flexShrink: 0 }} />
                  <span>{st.label}</span>
                  <span className="status-pill-count" style={ativo ? { background: 'rgba(255,255,255,0.7)', color: st.color } : undefined}>
                    {qtd}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {isLoading && <TableSkeleton />}

        {isError && (
          <div className="orc-empty">
            <div className="orc-empty-icon">⚠️</div>
            <div className="orc-empty-title">Erro ao carregar orçamentos</div>
            <div className="orc-empty-sub">Verifique a conexão com o servidor</div>
            <button className="btn btn-outline" onClick={() => refetch()}>
              Tentar novamente
            </button>
          </div>
        )}

        {!isLoading && !isError && orcamentos.length === 0 && (
          <div className="orc-empty">
            <div className="orc-empty-icon">📋</div>
            <div className="orc-empty-title">
              {filtroStatus ? 'Nenhum orçamento com este status' : 'Nenhum orçamento ainda'}
            </div>
            <div className="orc-empty-sub">
              {filtroStatus
                ? 'Tente selecionar outro status ou limpe o filtro para ver todos'
                : 'Crie o primeiro orçamento para começar a estimar sua obra'}
            </div>
            {filtroStatus ? (
              <button className="btn btn-outline" onClick={() => setFiltroStatus('')}>
                Mostrar todos os status
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button className="btn btn-outline" onClick={() => setShowImportarModal(true)}>
                  ↑ Importar Orçamento (.orcalivre)
                </button>
                <button className="btn btn-primary" onClick={() => setShowModal(true)}>
                  + Criar primeiro orçamento
                </button>
              </div>
            )}
          </div>
        )}

        {!isLoading && !isError && orcamentos.length > 0 && (
          <div className="orc-table-wrap">
            <table className="orc-table">
              <thead>
                <tr>
                  <th style={{ width: 110, whiteSpace: 'nowrap' }}>Nº Orça.</th>
                  <th>Nome</th>
                  <th>Cliente</th>
                  <th style={{ width: 130, whiteSpace: 'nowrap' }}>Status</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Data Mod.</th>
                  <th className="right">Total com BDI</th>
                  <th style={{ width: 48 }}></th>
                </tr>
              </thead>
              <tbody>
                {orcamentos.map(orc => (
                  <tr key={orc.id} className="orc-row" onClick={() => handleRowClick(orc.id)}>
                    <td>
                      <div className="orc-td">
                        <span className="orc-numero">{orc.numeroOrcamento ?? '—'}</span>
                      </div>
                    </td>
                    <td>
                      <div className="orc-td">
                        <span className="orc-nome">{orc.nome}</span>
                        {orc._count && orc._count.itens > 0 && (
                          <span className="orc-itens-badge">{orc._count.itens} itens</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="orc-td orc-cliente">
                        {orc.cliente?.nome ?? <span className="orc-empty-cell">—</span>}
                      </div>
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <div className="orc-td">
                        <StatusOrcamentoBadge
                          status={orc.status}
                          onChange={(novoStatus) => handleAlterarStatus(orc, novoStatus)}
                          disabled={atualizandoStatusId === orc.id}
                          size="sm"
                        />
                      </div>
                    </td>
                    <td>
                      <div className="orc-td orc-data">{fmtDate(orc.updatedAt)}</div>
                    </td>
                    <td>
                      <div className="orc-td orc-total right">{fmtBRL(orc.totalComBdi)}</div>
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <div className="orc-td" style={{ justifyContent: 'center' }}>
                        <MenuAcoesOrcamento
                          onAbrirMedicoes={
                            orc.status === 'APROVADO' || orc.status === 'EM_OBRA'
                              ? () => navigate(`/medicoes?orcamentoId=${orc.id}`)
                              : undefined
                          }
                          onDuplicar={() => handleDuplicar(orc)}
                          onExportar={() => handleExportar(orc)}
                          onRenomear={() => { setRenomearOrc({ id: orc.id, nome: orc.nome }); setNovoNome(orc.nome); }}
                          onEditarInfo={() => setEditarInfoOrc(orc)}
                          onExcluir={() => setConfirmarExclusao({ id: orc.id, nome: orc.nome })}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Estimativas Paramétricas CUB — só quando filtrando por cliente */}
      {filtroClienteId && (
        <SecaoEstimativasCub
          clienteId={filtroClienteId}
          addToast={addToast}
        />
      )}

      {/* Modal Renomear */}
      {renomearOrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setRenomearOrc(null)} />
          <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            <div
              className="text-white px-6 py-4 flex items-center justify-between"
              style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center">✏</div>
                <h2 className="font-bold text-sm">Renomear Orçamento</h2>
              </div>
              <button onClick={() => setRenomearOrc(null)} className="text-white/80 hover:text-white text-lg leading-none">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Novo nome</label>
                <input
                  autoFocus type="text" value={novoNome}
                  onChange={e => setNovoNome(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleRenomear()}
                  className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
              <div className="flex gap-3">
                <button onClick={() => setRenomearOrc(null)} className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">Cancelar</button>
                <button onClick={handleRenomear} disabled={!novoNome.trim() || processando} className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-[#0588A6] hover:bg-[#025a6e] disabled:opacity-50 rounded-lg transition-colors">
                  {processando ? 'Salvando…' : 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar Info */}
      {editarInfoOrc && (
        <EditarOrcamentoModal
          orcamento={editarInfoOrc}
          clientes={clientes}
          onClose={() => setEditarInfoOrc(null)}
          onSalvo={() => { qc.invalidateQueries({ queryKey: ['orcamentos'] }); }}
        />
      )}

      {/* Modal Confirmar Exclusão */}
      {confirmarExclusao && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setConfirmarExclusao(null)} />
          <div className="relative bg-white dark:bg-slate-900 dark:border dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
            <div className="bg-red-900 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-red-500 rounded-lg flex items-center justify-center">✕</div>
                <h2 className="font-bold text-sm">Confirmar exclusão</h2>
              </div>
              <button onClick={() => setConfirmarExclusao(null)} className="text-red-300 hover:text-white text-lg leading-none">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">Tem certeza que deseja excluir o orçamento:</p>
              <div className="bg-slate-50 dark:bg-slate-800 rounded-lg px-4 py-3">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-100">{confirmarExclusao.nome}</p>
              </div>
              <p className="text-xs text-slate-400">Esta ação não pode ser desfeita. Todos os capítulos e itens serão excluídos permanentemente.</p>
              <div className="flex gap-3">
                <button onClick={() => setConfirmarExclusao(null)} className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">Cancelar</button>
                <button onClick={handleExcluir} disabled={processando} className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors">
                  {processando ? 'Excluindo…' : 'Sim, excluir'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal criação */}
      <NovoOrcamentoModal
        open={showModal}
        onClose={() => setShowModal(false)}
        onCriado={handleModalSuccess}
      />

      {/* Modal importação (.orcalivre) */}
      <ModalImportarOrcamento
        open={showImportarModal}
        onClose={() => setShowImportarModal(false)}
        onImportado={(resultado) => {
          setShowImportarModal(false);
          qc.invalidateQueries({ queryKey: ['orcamentos'] });
          qc.invalidateQueries({ queryKey: ['clientes'] });
          qc.invalidateQueries({ queryKey: ['base-propria'] });
          addToast(`"${resultado.orcamento.nome}" importado com sucesso!`, 'success');
          navigate(`/orcamentos/${resultado.orcamento.id}`);
        }}
      />

      {/* Toast */}
      <div style={{ position: 'fixed', top: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8, pointerEvents: 'none', alignItems: 'center' }}>
        {toasts.map(t => (
          <div key={t.id} style={{
            display: 'flex', alignItems: 'center', gap: 12,
            padding: '14px 24px', borderRadius: 12,
            fontSize: 14, fontWeight: 600, color: 'white',
            boxShadow: '0 8px 32px rgba(0,0,0,.25)',
            minWidth: 320, maxWidth: 480,
            background: t.type === 'success' ? '#16a34a' : t.type === 'error' ? '#dc2626' : '#0588A6',
            pointerEvents: 'auto',
            whiteSpace: 'nowrap',
          }}>
            <span style={{ fontSize: 18, flexShrink: 0 }}>
              {t.type === 'success' ? '✓' : t.type === 'error' ? '✕' : 'ℹ'}
            </span>
            {t.msg}
          </div>
        ))}
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════
// CSS específico desta página (sidebar/topbar/btn vêm do AppShell)
// ═══════════════════════════════════════════════════════════
const PAGE_CSS = `
  /* ── Área de conteúdo ── */
  .orc-content { padding:24px; }

  /* ── Tag de filtro por cliente (na topbar) ── */
  .orc-filter-tag { display:inline-flex; align-items:center; gap:6px; padding:3px 10px; border-radius:20px; font-size:12px; background:var(--bg-brand-soft); color:var(--text-brand-strong); border:1px solid var(--info-border); white-space:nowrap; }
  .orc-filter-clear { background:none; border:none; cursor:pointer; color:var(--text-brand); font-size:12px; padding:0 2px; line-height:1; border-radius:3px; }
  .orc-filter-clear:hover { color:var(--text-primary); }

  /* ── Tabela de orçamentos ── */
  .orc-table-wrap { background:var(--bg-surface); border-radius:12px; border:1px solid var(--border-color); overflow-x:auto; box-shadow:var(--shadow-card); }
  .orc-table { width:100%; border-collapse:collapse; font-size:13px; }
  .orc-table thead { background:var(--table-head-bg); }
  .orc-table th { padding:10px 16px; text-align:left; font-size:10px; font-weight:600; color:var(--table-head-text); text-transform:uppercase; letter-spacing:.8px; white-space:nowrap; border-bottom:2px solid var(--brand-700); }
  .orc-table th.right { text-align:right; }
  .orc-row { border-bottom:1px solid var(--border-subtle); cursor:pointer; transition:background .1s; }
  .orc-row:hover { background:var(--bg-brand-soft); }
  .orc-row:last-child { border-bottom:none; }
  .orc-td { padding:12px 16px; display:flex; align-items:center; gap:8px; }
  .orc-td.right { justify-content:flex-end; }
  .orc-nome { font-weight:600; color:var(--text-primary); }
  .orc-itens-badge { font-size:10px; font-weight:600; padding:2px 6px; border-radius:4px; background:var(--bg-brand-soft); color:var(--text-brand); }
  .orc-cliente { color:var(--text-secondary); }
  .orc-tipo    { color:var(--text-muted); font-size:12px; }
  .orc-data    { color:var(--text-muted); font-family:'DM Mono',monospace; font-size:12px; }
  .orc-total   { font-family:'DM Mono',monospace; font-weight:600; color:var(--text-primary); }
  .orc-empty-cell { color:var(--text-faint); }

  /* ── Estado vazio / erro ── */
  .orc-empty { display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:400px; gap:12px; text-align:center; }
  .orc-empty-icon  { font-size:48px; }
  .orc-empty-title { font-size:18px; font-weight:700; color:var(--text-primary); }
  .orc-empty-sub   { font-size:13px; color:var(--text-muted); margin-bottom:8px; }

  /* ── Modal ── */
  .modal-overlay { position:fixed; inset:0; z-index:200; background:var(--overlay-bg); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:20px; }
  .modal-box { background:var(--bg-surface); border:1px solid var(--border-color); border-radius:16px; width:100%; max-width:460px; box-shadow:var(--shadow-modal); display:flex; flex-direction:column; overflow:hidden; }
  .modal-header { background:linear-gradient(135deg,#025a6e 0%,#0588A6 100%); padding:20px 24px; display:flex; align-items:flex-start; justify-content:space-between; }
  .modal-supra  { font-size:10px; font-weight:600; color:var(--brand-300); letter-spacing:1px; text-transform:uppercase; margin-bottom:4px; }
  .modal-title  { font-size:18px; font-weight:700; color:white; }
  .modal-close-btn { width:30px; height:30px; border-radius:8px; border:none; background:rgba(255,255,255,.1); color:white; cursor:pointer; font-size:14px; display:flex; align-items:center; justify-content:center; transition:background .1s; flex-shrink:0; }
  .modal-close-btn:hover { background:rgba(255,255,255,.2); }
  .modal-body   { padding:24px; display:flex; flex-direction:column; gap:16px; }
  .modal-footer { padding:16px 24px; border-top:1px solid var(--border-color); display:flex; justify-content:flex-end; gap:8px; background:var(--bg-subtle); }
  .field-group  { display:flex; flex-direction:column; gap:6px; }
  .field-label  { font-size:12px; font-weight:600; color:var(--text-secondary); text-transform:uppercase; letter-spacing:.5px; }
  .required-star { color:var(--red-text); }
  .field-input  { padding:9px 12px; border:1.5px solid var(--input-border); border-radius:8px; font-size:13px; font-family:'DM Sans',sans-serif; outline:none; transition:border-color .15s; color:var(--input-text); background:var(--input-bg); }
  .field-input:focus { border-color:var(--brand-400); box-shadow:0 0 0 3px rgba(5,136,166,.12); }
  .field-input-error { border-color:var(--red-600); }
  .field-input-error:focus { box-shadow:0 0 0 3px rgba(220,38,38,.12); }
  .field-error  { font-size:12px; color:var(--red-text); }
  .orc-menu-btn { padding:4px 10px; border-radius:6px; border:1px solid var(--border-color); background:var(--bg-subtle); cursor:pointer; font-size:13px; color:var(--text-muted); transition:all .1s; font-family:'DM Sans',sans-serif; }
  .orc-menu-btn:hover { background:var(--bg-hover); border-color:var(--border-strong); color:var(--text-primary); }
  .orc-menu-dropdown { position:absolute; right:0; top:calc(100% + 4px); background:var(--bg-elevated); border:1px solid var(--border-strong); border-radius:10px; box-shadow:var(--shadow-modal); z-index:100; min-width:160px; padding:4px; }
  .orc-menu-item { width:100%; display:flex; align-items:center; gap:8px; padding:8px 12px; border:none; background:transparent; cursor:pointer; font-size:13px; color:var(--text-secondary); border-radius:7px; transition:background .1s; font-family:'DM Sans',sans-serif; text-align:left; }
  .orc-menu-item:hover { background:var(--bg-hover); color:var(--text-primary); }
  .orc-menu-danger { color:var(--red-text); }
  .orc-menu-danger:hover { background:var(--red-bg); }
  .orc-search-input { width:100%; max-width:480px; padding:9px 14px; border:1px solid var(--input-border); border-radius:8px; font-size:13px; color:var(--input-text); background:var(--input-bg); outline:none; font-family:'DM Sans',sans-serif; transition:border-color .15s, box-shadow .15s; }
  .orc-search-input:focus { border-color:var(--brand-400); box-shadow:0 0 0 3px rgba(5,136,166,.12); }
  .status-pill { display:inline-flex; align-items:center; gap:6px; padding:5px 11px; border-radius:999px; border:1px solid var(--border-color); background:var(--bg-surface); color:var(--text-secondary); font-size:12px; font-weight:600; cursor:pointer; font-family:'DM Sans',sans-serif; transition:all .12s; white-space:nowrap; }
  .status-pill:hover { border-color:var(--border-strong); background:var(--bg-hover); }
  .status-pill.ativo { border-color:var(--info-border); background:var(--bg-brand-soft); color:var(--text-brand-strong); }
  .status-pill-count { font-size:10.5px; font-weight:700; padding:1px 6px; border-radius:999px; background:var(--bg-subtle); color:var(--text-muted); font-family:'DM Mono',monospace; }
  .status-pill.ativo .status-pill-count { background:rgba(5,136,166,.18); color:var(--text-brand-strong); }
  .orc-numero { font-family:'DM Mono',monospace; font-size:12px; font-weight:600; color:var(--text-brand); background:var(--bg-brand-soft); padding:2px 7px; border-radius:5px; white-space:nowrap; letter-spacing:.02em; }
  .toast-container { position:fixed; bottom:24px; right:24px; z-index:9999; display:flex; flex-direction:column; gap:8px; pointer-events:none; }
  .toast { display:flex; align-items:center; gap:10px; padding:12px 16px; border-radius:10px; font-size:13px; font-weight:500; color:white; box-shadow:0 4px 16px rgba(0,0,0,.2); pointer-events:auto; animation:toast-in .2s ease; min-width:260px; max-width:380px; }
  .toast-success { background:#16a34a; }
  .toast-error   { background:#dc2626; }
  .toast-info    { background:#0588A6; }
  .toast-icon    { font-size:14px; flex-shrink:0; }
  @keyframes toast-in { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
`;

const CUB_CSS = `
  /* ── Seção CUB ── */
  .cub-section { padding:0 24px 32px; }
  .cub-header  { display:flex; align-items:center; gap:12px; padding:24px 0 12px; border-top:1px solid var(--border-color); margin-top:8px; }
  .cub-title   { font-size:16px; font-weight:700; color:var(--text-primary); }
  .cub-loading { font-size:12px; color:var(--text-muted); }
  .cub-empty   { padding:20px 0; font-size:13px; color:var(--text-muted); font-style:italic; }

  /* ── Linhas da tabela CUB (herda orc-table-wrap / orc-table) ── */
  .cub-row { border-bottom:1px solid var(--border-subtle); }
  .cub-row:last-child { border-bottom:none; }
  .cub-td  { padding:10px 16px; font-size:13px; color:var(--text-secondary); vertical-align:middle; }
  .cub-td.right { text-align:right; }

  /* ── Célula Projeto-padrão ── */
  .cub-projeto-wrap   { display:flex; flex-direction:column; gap:2px; }
  .cub-sigla          { font-weight:700; font-size:13px; color:var(--text-brand-strong); }
  .cub-nome-projeto   { font-size:11px; color:var(--text-muted); }
  .cub-estado-periodo { font-size:11px; color:var(--text-faint); }

  /* ── Área construída → equivalente ── */
  .cub-area { font-family:'DM Mono',monospace; white-space:nowrap; }

  /* ── Total + BDI ── */
  .cub-total-wrap { display:flex; flex-direction:column; align-items:flex-end; gap:2px; }
  .cub-mono  { font-family:'DM Mono',monospace; }
  .cub-total { font-weight:700; color:var(--text-primary); }
  .cub-bdi-sub { font-size:11px; color:var(--text-muted); }

  /* ── Botões de ação ── */
  .cub-actions { display:flex; align-items:center; gap:6px; }
  .cub-btn { padding:4px 10px; border-radius:6px; border:none; font-size:11px; font-weight:600; cursor:pointer; transition:opacity .15s; white-space:nowrap; }
  .cub-btn:disabled { opacity:.4; cursor:not-allowed; }
  .cub-btn-pdf { background:var(--bg-brand-soft); color:var(--text-brand-strong); border:1px solid var(--info-border); }
  .cub-btn-pdf:hover:not(:disabled) { background:var(--bg-brand-soft-hover); }
  .cub-btn-del { background:var(--red-bg); color:var(--red-text); border:1px solid var(--red-border); }
  .cub-btn-del:hover:not(:disabled) { filter:brightness(0.95); }
`;
