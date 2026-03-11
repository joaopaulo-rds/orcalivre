// src/pages/AdminCub.tsx
// Administração dos dados CUB — importação e visualização do banco
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { cubApi } from '../lib/api';
import type { EstadoDisponivel, ImportarCubResultado } from '../types/cub';

// ─── Constantes ───────────────────────────────────────────────

const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
  'MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN',
  'RS','RO','RR','SC','SP','SE','TO',
];

const MESES = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

const inputCls =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 ' +
  'focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ' +
  'disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed';

// ─── Toast ────────────────────────────────────────────────────

interface ToastItem { id: number; msg: string; tipo: 'success' | 'error' | 'warning' }

function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const ref = useRef(0);
  const toast = useCallback((msg: string, tipo: ToastItem['tipo'] = 'success') => {
    const id = ++ref.current;
    setToasts(prev => [...prev, { id, msg, tipo }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);
  return { toasts, toast };
}

// ─── Helpers ──────────────────────────────────────────────────

function fmtPeriodo(isoDate: string): string {
  const d = new Date(isoDate);
  const mes = MESES[d.getUTCMonth()];
  return `${mes}/${d.getUTCFullYear()}`;
}

// ─── Tipos auxiliares ─────────────────────────────────────────

interface DivModal {
  detectado: { estado: string; desonerado: boolean; mes: number; ano: number };
  informado:  { estado: string; desonerado: boolean; mes: number; ano: number };
  mensagem:  string;
}

// ─── Seção 1a — Upload de PDF ─────────────────────────────────

interface FormUpload {
  estado:     string;
  mes:        number;
  ano:        number;
  desonerado: boolean;
}

interface SecaoUploadPDFProps {
  onImportado: (res: ImportarCubResultado) => void;
  toast: (msg: string, tipo?: ToastItem['tipo']) => void;
}

function SecaoUploadPDF({ onImportado, toast }: SecaoUploadPDFProps) {
  const anoAtual = new Date().getFullYear();

  const [form, setForm] = useState<FormUpload>({
    estado:     'GO',
    mes:        new Date().getMonth() + 1,
    ano:        anoAtual,
    desonerado: false,
  });
  const [arquivo,    setArquivo]    = useState<File | null>(null);
  const [importando, setImportando] = useState(false);
  const [divModal,   setDivModal]   = useState<DivModal | null>(null);

  function setField<K extends keyof FormUpload>(key: K, value: FormUpload[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handleImportar(forcarImportacao = false) {
    if (!arquivo) {
      toast('Selecione um arquivo PDF antes de importar.', 'error');
      return;
    }
    setImportando(true);
    try {
      const fd = new FormData();
      fd.append('arquivo',    arquivo);
      fd.append('estado',     form.estado);
      fd.append('mes',        String(form.mes));
      fd.append('ano',        String(form.ano));
      fd.append('desonerado', String(form.desonerado));
      if (forcarImportacao) fd.append('forcarImportacao', 'true');

      const res = await cubApi.uploadPdfCub(fd);
      const total = res.inseridos + res.atualizados;
      const nomeArquivo = res.arquivoSalvo
        ? res.arquivoSalvo.replace(/\\/g, '/').split('/').pop()
        : null;
      toast(
        `Importação concluída: ${res.inseridos} inseridos, ${res.atualizados} atualizados.` +
        (nomeArquivo ? ` Arquivo salvo como: ${nomeArquivo}` : ''),
        total > 0 ? 'success' : 'error',
      );
      if (total > 0) {
        setArquivo(null);
        onImportado(res);
      }
    } catch (e) {
      const err = e as { response?: { status?: number; data?: Record<string, unknown> } };
      if (err.response?.status === 409 && err.response.data?.divergencia === true) {
        setDivModal({
          detectado: err.response.data.detectado as DivModal['detectado'],
          informado:  err.response.data.informado  as DivModal['informado'],
          mensagem:   err.response.data.mensagem   as string,
        });
      } else {
        toast(e instanceof Error ? e.message : 'Erro ao importar PDF.', 'error');
      }
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="px-6 py-5 space-y-5">
      {/* File picker */}
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">Arquivo PDF (Relatório 5)</label>
        <label
          className={[
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors',
            arquivo
              ? 'border-blue-400 bg-blue-50'
              : 'border-gray-300 bg-gray-50 hover:border-blue-400 hover:bg-blue-50',
            importando ? 'pointer-events-none opacity-60' : '',
          ].join(' ')}
        >
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            disabled={importando}
            onChange={e => setArquivo(e.target.files?.[0] ?? null)}
          />
          {arquivo ? (
            <>
              <svg className="h-8 w-8 text-blue-500" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
              </svg>
              <span className="text-sm font-medium text-blue-700">{arquivo.name}</span>
              <span className="text-xs text-blue-500">{(arquivo.size / 1024).toFixed(0)} KB — clique para trocar</span>
            </>
          ) : (
            <>
              <svg className="h-8 w-8 text-gray-400" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
              <span className="text-sm font-medium text-gray-700">Clique para selecionar o PDF</span>
              <span className="text-xs text-gray-400">Relatório 5 — máx. 20 MB</span>
            </>
          )}
        </label>
      </div>

      {/* Grade de metadados */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Estado (UF)</label>
          <select value={form.estado} onChange={e => setField('estado', e.target.value)} disabled={importando} className={inputCls}>
            {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Mês</label>
          <select value={form.mes} onChange={e => setField('mes', parseInt(e.target.value, 10))} disabled={importando} className={inputCls}>
            {MESES.map((nome, i) => <option key={i + 1} value={i + 1}>{nome}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Ano</label>
          <input type="number" min={2020} max={2099} value={form.ano} onChange={e => setField('ano', parseInt(e.target.value, 10))} disabled={importando} className={inputCls} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Modalidade</label>
          <div className="flex rounded-lg border border-gray-200 p-1 bg-gray-50 gap-1 h-[38px]">
            {[{ value: false, label: 'Sem des.' }, { value: true, label: 'Com des.' }].map(op => (
              <button
                key={String(op.value)}
                type="button"
                disabled={importando}
                onClick={() => setField('desonerado', op.value)}
                className={[
                  'flex-1 rounded-md text-xs font-medium transition-all duration-150',
                  form.desonerado === op.value
                    ? 'bg-white text-blue-700 shadow-sm border border-blue-200'
                    : 'text-gray-500 hover:text-gray-700',
                ].join(' ')}
              >
                {op.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Botão importar */}
      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => handleImportar()}
          disabled={importando || !arquivo}
          className={[
            'flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white',
            'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-blue-400',
            importando || !arquivo
              ? 'bg-blue-300 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 active:scale-95',
          ].join(' ')}
        >
          {importando ? (
            <>
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Importando…
            </>
          ) : (
            <>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
              Importar PDF
            </>
          )}
        </button>
        <p className="text-xs text-gray-400">
          Estado: <strong>{form.estado}</strong> · {MESES[form.mes - 1]}/{form.ano} ·{' '}
          {form.desonerado ? 'Com desoneração' : 'Sem desoneração'}
        </p>
      </div>

      {/* Modal de divergência entre PDF e metadados informados */}
      {divModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
                <svg className="h-5 w-5 text-amber-600" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">Divergência detectada no PDF</h3>
                <p className="mt-1 text-sm text-gray-600">{divModal.mensagem}</p>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 text-sm divide-y divide-gray-200">
              <div className="flex gap-4 px-4 py-2.5">
                <span className="w-28 text-gray-500">PDF contém</span>
                <span className="font-medium text-gray-800">
                  {divModal.detectado.estado} / {divModal.detectado.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                </span>
              </div>
              <div className="flex gap-4 px-4 py-2.5">
                <span className="w-28 text-gray-500">Selecionado</span>
                <span className="font-medium text-gray-800">
                  {divModal.informado.estado} / {divModal.informado.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                </span>
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDivModal(null)}
                className="flex-1 rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => { setDivModal(null); void handleImportar(true); }}
                className="flex-1 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 active:scale-95 transition-all"
              >
                Importar mesmo assim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Seção 1b — Importação por texto ──────────────────────────

// (SecaoImportacao — componente abaixo, sem alterações)

// ─── Seção 1 — Formulário de importação ───────────────────────

interface FormImportacao {
  conteudo:   string;
  estado:     string;
  mes:        number;
  ano:        number;
  desonerado: boolean;
}

interface SecaoImportacaoProps {
  onImportado: (res: ImportarCubResultado) => void;
  toast: (msg: string, tipo?: ToastItem['tipo']) => void;
  /** Quando true, omite o card wrapper (já está dentro de outro card) */
  inCard?: boolean;
}

function SecaoImportacao({ onImportado, toast, inCard = false }: SecaoImportacaoProps) {
  const anoAtual = new Date().getFullYear();

  const [form, setForm] = useState<FormImportacao>({
    conteudo:   '',
    estado:     'GO',
    mes:        new Date().getMonth() + 1,
    ano:        anoAtual,
    desonerado: false,
  });
  const [importando, setImportando] = useState(false);

  function setField<K extends keyof FormImportacao>(key: K, value: FormImportacao[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handleImportar() {
    if (!form.conteudo.trim()) {
      toast('Cole o conteúdo do Relatório 5 no campo de texto.', 'error');
      return;
    }
    setImportando(true);
    try {
      const res = await cubApi.importarRelatorioCub({
        conteudo:   form.conteudo,
        estado:     form.estado,
        mes:        form.mes,
        ano:        form.ano,
        desonerado: form.desonerado,
      });
      const total = res.inseridos + res.atualizados;
      toast(
        `Importação concluída: ${res.inseridos} inseridos, ${res.atualizados} atualizados, ${res.ignorados} ignorados.`,
        total > 0 ? 'success' : 'error',
      );
      if (total > 0) {
        setForm(prev => ({ ...prev, conteudo: '' }));
        onImportado(res);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao importar relatório.', 'error');
    } finally {
      setImportando(false);
    }
  }

  const inner = (
    <div className="px-6 py-5 space-y-5">
        {/* Textarea */}
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">
            Conteúdo do Relatório 5
          </label>
          <textarea
            rows={8}
            placeholder={"Cole aqui o texto copiado do Relatório 5 (cub.org.br)…\n\nExemplo:\nEstado: Goiás\nItem R1-B\n  Materiais    1.234,56\n  ..."}
            value={form.conteudo}
            onChange={e => setField('conteudo', e.target.value)}
            disabled={importando}
            className={`${inputCls} resize-y font-mono text-xs leading-relaxed`}
          />
          <p className="text-xs text-gray-400">
            {form.conteudo.trim() ? `${form.conteudo.trim().split('\n').length} linhas` : 'Campo obrigatório'}
          </p>
        </div>

        {/* Grade de metadados */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {/* Estado */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Estado (UF)</label>
            <select
              value={form.estado}
              onChange={e => setField('estado', e.target.value)}
              disabled={importando}
              className={inputCls}
            >
              {UFS.map(uf => (
                <option key={uf} value={uf}>{uf}</option>
              ))}
            </select>
          </div>

          {/* Mês */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Mês</label>
            <select
              value={form.mes}
              onChange={e => setField('mes', parseInt(e.target.value, 10))}
              disabled={importando}
              className={inputCls}
            >
              {MESES.map((nome, i) => (
                <option key={i + 1} value={i + 1}>{nome}</option>
              ))}
            </select>
          </div>

          {/* Ano */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Ano</label>
            <input
              type="number"
              min={2020}
              max={2099}
              value={form.ano}
              onChange={e => setField('ano', parseInt(e.target.value, 10))}
              disabled={importando}
              className={inputCls}
            />
          </div>

          {/* Modalidade */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Modalidade</label>
            <div className="flex rounded-lg border border-gray-200 p-1 bg-gray-50 gap-1 h-[38px]">
              {[
                { value: false, label: 'Sem des.' },
                { value: true,  label: 'Com des.' },
              ].map(op => (
                <button
                  key={String(op.value)}
                  type="button"
                  disabled={importando}
                  onClick={() => setField('desonerado', op.value)}
                  className={[
                    'flex-1 rounded-md text-xs font-medium transition-all duration-150',
                    form.desonerado === op.value
                      ? 'bg-white text-blue-700 shadow-sm border border-blue-200'
                      : 'text-gray-500 hover:text-gray-700',
                  ].join(' ')}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Botão importar */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleImportar}
            disabled={importando || !form.conteudo.trim()}
            className={[
              'flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white',
              'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-blue-400',
              importando || !form.conteudo.trim()
                ? 'bg-blue-300 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 active:scale-95',
            ].join(' ')}
          >
            {importando ? (
              <>
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Importando…
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                Importar Relatório
              </>
            )}
          </button>
          <p className="text-xs text-gray-400">
            Estado: <strong>{form.estado}</strong> · {MESES[form.mes - 1]}/{form.ano} ·{' '}
            {form.desonerado ? 'Com desoneração' : 'Sem desoneração'}
          </p>
        </div>
      </div>
  );

  return inCard ? inner : (
    <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-gray-100 px-6 py-4">
        <h2 className="text-base font-semibold text-gray-800">Upload de Relatório CUB</h2>
        <p className="mt-0.5 text-xs text-gray-500">
          Cole o texto do Relatório 5 do{' '}
          <span className="font-medium text-gray-700">cub.org.br</span>{' '}
          e configure os metadados antes de importar.
        </p>
      </div>
      {inner}
    </div>
  );
}

// ─── Seção 2 — Tabela de dados disponíveis ────────────────────

interface SecaoDadosProps {
  dados:      EstadoDisponivel[];
  carregando: boolean;
  toast:      (msg: string, tipo?: ToastItem['tipo']) => void;
  onExcluido: () => void;
}

function SecaoDados({ dados, carregando, toast, onExcluido }: SecaoDadosProps) {
  const [deleteTarget, setDeleteTarget] = useState<EstadoDisponivel | null>(null);
  const [deletando,    setDeletando]    = useState(false);

  async function handleVerPdf(row: EstadoDisponivel) {
    const d   = new Date(row.mesReferencia);
    const mes = d.getUTCMonth() + 1;
    const ano = d.getUTCFullYear();
    const url = cubApi.cubPdfUrl(row.estado, mes, ano, row.desonerado);
    try {
      const resp = await fetch(url);
      if (resp.status === 404) {
        toast('PDF não disponível. Este registro foi importado sem arquivo associado.', 'warning');
        return;
      }
      if (!resp.ok) {
        toast('Erro ao acessar o arquivo PDF.', 'error');
        return;
      }
      window.open(url, '_blank');
    } catch {
      toast('Erro ao acessar o arquivo PDF.', 'error');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeletando(true);
    try {
      const d   = new Date(deleteTarget.mesReferencia);
      const mes = d.getUTCMonth() + 1;
      const ano = d.getUTCFullYear();
      await cubApi.deletarRegistrosCub(deleteTarget.estado, mes, ano, deleteTarget.desonerado);
      toast(`Registros de ${deleteTarget.estado} excluídos com sucesso.`, 'success');
      setDeleteTarget(null);
      onExcluido();
    } catch {
      toast('Erro ao excluir os registros.', 'error');
    } finally {
      setDeletando(false);
    }
  }

  return (
    <>
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Dados Disponíveis no Banco</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {dados.length > 0
                ? `${dados.length} combinação${dados.length !== 1 ? 'ões' : ''} de estado/período/modalidade`
                : 'Nenhum dado importado ainda'}
            </p>
          </div>
          {carregando && (
            <svg className="h-4 w-4 animate-spin text-blue-500" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
          )}
        </div>

        {dados.length === 0 && !carregando ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-gray-400 italic">
              Nenhum dado CUB importado. Use o formulário acima para importar o primeiro relatório.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500">
                  <th className="py-3 pl-6 pr-4 text-left font-semibold uppercase tracking-wide">Estado</th>
                  <th className="py-3 px-4 text-left font-semibold uppercase tracking-wide">Período</th>
                  <th className="py-3 px-4 text-left font-semibold uppercase tracking-wide">Modalidade</th>
                  <th className="py-3 px-4 text-right font-semibold uppercase tracking-wide">Projetos</th>
                  <th className="py-3 pl-4 pr-6 text-right font-semibold uppercase tracking-wide">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {dados.map((d, i) => (
                  <tr key={i} className="hover:bg-gray-50 transition-colors">
                    <td className="py-3 pl-6 pr-4">
                      <span className="inline-flex items-center justify-center w-9 h-7 rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700">
                        {d.estado}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-700">{fmtPeriodo(d.mesReferencia)}</td>
                    <td className="py-3 px-4">
                      <span
                        className={[
                          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                          d.desonerado
                            ? 'bg-violet-100 text-violet-700'
                            : 'bg-gray-100 text-gray-600',
                        ].join(' ')}
                      >
                        {d.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-gray-800 font-medium">
                      {d.totalProjetos}
                    </td>
                    <td className="py-3 pl-4 pr-6">
                      <div className="flex items-center justify-end gap-1">
                        {/* Ver PDF */}
                        <button
                          type="button"
                          title="Ver PDF"
                          onClick={() => handleVerPdf(d)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                        </button>
                        {/* Excluir */}
                        <button
                          type="button"
                          title="Excluir registros"
                          onClick={() => setDeleteTarget(d)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de confirmação de exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 flex h-10 w-10 items-center justify-center rounded-full bg-red-100">
                <svg className="h-5 w-5 text-red-600" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">Confirmar exclusão</h3>
                <p className="mt-1 text-sm text-gray-600">
                  Tem certeza que deseja excluir os dados de{' '}
                  <strong>{deleteTarget.estado}</strong> /{' '}
                  {fmtPeriodo(deleteTarget.mesReferencia)} /{' '}
                  {deleteTarget.desonerado ? 'Com desoneração' : 'Sem desoneração'}?{' '}
                  Esta ação não pode ser desfeita.
                </p>
              </div>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deletando}
                className="flex-1 rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deletando}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 active:scale-95 transition-all"
              >
                {deletando ? 'Excluindo…' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Componente principal ─────────────────────────────────────

type Aba = 'upload' | 'texto';

export default function AdminCub() {
  const [dados,      setDados]      = useState<EstadoDisponivel[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [abaAtiva,   setAbaAtiva]   = useState<Aba>('upload');
  const { toasts, toast }           = useToast();

  const carregarDados = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await cubApi.getEstadosDisponiveis();
      setDados(res);
    } catch {
      // falha silenciosa — tabela mostra vazia
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregarDados(); }, [carregarDados]);

  function handleImportado() {
    carregarDados();
  }

  return (
    <div className="min-h-full bg-gray-50 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-8">

        {/* Cabeçalho */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Administração CUB</h1>
          <p className="mt-1 text-sm text-gray-500">
            Importe relatórios e gerencie os dados de referência da Calculadora Paramétrica.
          </p>
        </div>

        {/* Card com abas de importação */}
        <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          {/* Cabeçalho do card */}
          <div className="border-b border-gray-100 px-6 py-4">
            <h2 className="text-base font-semibold text-gray-800">Importar Relatório CUB</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Importe o Relatório 5 do{' '}
              <span className="font-medium text-gray-700">cub.org.br</span>{' '}
              via upload de PDF ou colando o texto diretamente.
            </p>
          </div>

          {/* Abas */}
          <div className="flex border-b border-gray-100 px-6">
            {([
              { id: 'upload' as Aba, label: 'Upload de PDF' },
              { id: 'texto'  as Aba, label: 'Colar texto'   },
            ]).map(aba => (
              <button
                key={aba.id}
                type="button"
                onClick={() => setAbaAtiva(aba.id)}
                className={[
                  'mr-6 py-3 text-sm font-medium border-b-2 transition-colors duration-150 -mb-px',
                  abaAtiva === aba.id
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700',
                ].join(' ')}
              >
                {aba.label}
              </button>
            ))}
          </div>

          {/* Conteúdo da aba */}
          {abaAtiva === 'upload' && (
            <SecaoUploadPDF onImportado={handleImportado} toast={toast} />
          )}
          {abaAtiva === 'texto' && (
            <SecaoImportacao onImportado={handleImportado} toast={toast} inCard />
          )}
        </div>

        {/* Seção 2 */}
        <SecaoDados dados={dados} carregando={carregando} toast={toast} onExcluido={carregarDados} />

      </div>

      {/* Toast container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map(t => (
          <div
            key={t.id}
            className={[
              'flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg',
              t.tipo === 'success' ? 'bg-green-600 text-white' :
              t.tipo === 'warning' ? 'bg-amber-500 text-white' :
              'bg-red-600 text-white',
            ].join(' ')}
          >
            {t.tipo === 'success' ? (
              <svg className="h-4 w-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : t.tipo === 'warning' ? (
              <svg className="h-4 w-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            ) : (
              <svg className="h-4 w-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
