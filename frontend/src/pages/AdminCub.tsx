// src/pages/AdminCub.tsx
// Administração dos dados CUB — importação e visualização do banco
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { cubApi } from '../lib/api';
import type {
  EstadoDisponivel,
  ImportarCubResultado,
  ImportarPacoteCubResultado,
  ProjetoPadrao,
  CubManualItemInput,
  ReleaseCubItem,
  StatusBaseHistoricaCub,
  SincronizacaoCubProgresso,
} from '../types/cub';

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
  'w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-gray-800 dark:text-slate-100 ' +
  'focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 ' +
  'disabled:bg-gray-50 dark:disabled:bg-slate-800 disabled:text-gray-400 disabled:cursor-not-allowed';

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

function parseNumeroFlex(raw: string): number {
  const limpo = raw.trim();
  if (!limpo) return 0;
  // Se contém vírgula, trata ponto como separador de milhar e vírgula como decimal
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  const num = Number(normalizado);
  return Number.isFinite(num) && num >= 0 ? num : NaN;
}

function fmtInputBRL(n: number): string {
  return n > 0 ? n.toFixed(2).replace('.', ',') : '';
}

function fmtBRL(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

interface LinhaManual {
  materiais: string;
  maoDeObra: string;
  despesasAdministrativas: string;
  equipamentos: string;
}

const LINHA_VAZIA: LinhaManual = {
  materiais: '',
  maoDeObra: '',
  despesasAdministrativas: '',
  equipamentos: '',
};

interface AlvoManual {
  estado: string;
  mes: number;
  ano: number;
  desonerado: boolean;
  seq: number;
}

// ─── Seção 0a — Importação de Pacote CUB (.json / .json.gz) ──

interface SecaoPacoteCubProps {
  onImportado: () => void;
  toast: (msg: string, tipo?: ToastItem['tipo']) => void;
}

function SecaoPacoteCub({ onImportado, toast }: SecaoPacoteCubProps) {
  const [arquivo, setArquivo]       = useState<File | null>(null);
  const [importando, setImportando] = useState(false);
  const [resumo, setResumo]         = useState<ImportarPacoteCubResultado | null>(null);

  async function handleImportar() {
    if (!arquivo) {
      toast('Selecione um arquivo .json ou .json.gz antes de importar.', 'error');
      return;
    }
    setImportando(true);
    setResumo(null);
    try {
      const res = await cubApi.importarPacoteCub(arquivo);
      setResumo(res);
      toast(
        `Pacote CUB importado: ${res.totalTabelas} tabela(s), ${res.inseridos} inseridos, ${res.atualizados} atualizados.`,
        res.inseridos + res.atualizados > 0 ? 'success' : 'warning',
      );
      setArquivo(null);
      onImportado();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao importar pacote CUB.', 'error');
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="px-6 py-5 space-y-5">
      <div className="rounded-xl border border-cyan-200 dark:border-cyan-800/60 bg-cyan-50 dark:bg-cyan-950/35 px-4 py-3 text-xs text-cyan-900 dark:text-cyan-200 leading-relaxed">
        <strong>Formato aberto recomendado:</strong> importe um arquivo{' '}
        <code className="font-mono font-semibold">cub.json</code> ou{' '}
        <code className="font-mono font-semibold">cub.json.gz</code> no padrão{' '}
        <code className="font-mono">orcalivre-cub</code> v1 com uma ou várias UFs e períodos de uma só vez.
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Pacote CUB (.json ou .json.gz)</label>
        <label
          className={[
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors',
            arquivo
              ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/35'
              : 'border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 hover:border-cyan-500 hover:bg-cyan-50 dark:hover:bg-cyan-950/30',
            importando ? 'pointer-events-none opacity-60' : '',
          ].join(' ')}
        >
          <input
            type="file"
            accept=".json,.gz,application/json,application/gzip"
            className="sr-only"
            disabled={importando}
            onChange={e => setArquivo(e.target.files?.[0] ?? null)}
          />
          {arquivo ? (
            <>
              <span className="text-2xl">📦</span>
              <span className="text-sm font-medium text-cyan-900 dark:text-cyan-200">{arquivo.name}</span>
              <span className="text-xs text-cyan-700 dark:text-cyan-300">{(arquivo.size / 1024).toFixed(1)} KB — clique para trocar</span>
            </>
          ) : (
            <>
              <span className="text-2xl">📦</span>
              <span className="text-sm font-medium text-gray-700 dark:text-slate-200">Clique para selecionar o pacote CUB</span>
              <span className="text-xs text-gray-500 dark:text-slate-400">Arquivos .json ou .json.gz — máx. 20 MB</span>
            </>
          )}
        </label>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleImportar}
          disabled={importando || !arquivo}
          className={[
            'flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-all',
            importando || !arquivo
              ? 'bg-cyan-300 cursor-not-allowed'
              : 'bg-cyan-700 hover:bg-cyan-800 active:scale-95',
          ].join(' ')}
        >
          {importando ? 'Importando…' : 'Importar Pacote CUB'}
        </button>
      </div>

      {resumo && (
        <div className="rounded-xl border border-green-200 dark:border-green-800/60 bg-green-50 dark:bg-green-950/35 p-4 space-y-2">
          <div className="text-sm font-semibold text-green-800 dark:text-green-300">
            Importação concluída — {resumo.inseridos} inseridos, {resumo.atualizados} atualizados
            {resumo.ignorados > 0 ? `, ${resumo.ignorados} ignorados` : ''}
          </div>
          <div className="divide-y divide-green-100 dark:divide-green-900/50 text-xs text-green-900 dark:text-green-200">
            {resumo.tabelas.map((t, i) => (
              <div key={i} className="flex items-center justify-between py-1">
                <span className="font-medium">
                  {t.estado} · {String(t.mes).padStart(2, '0')}/{t.ano} · {t.desonerado ? 'Com des.' : 'Sem des.'}
                </span>
                <span className="font-mono">
                  +{t.inseridos} / ↺{t.atualizados}
                  {t.ignorados > 0 ? ` / ign:${t.ignorados}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Seção 0b — Cadastro / Edição Manual de CUB ──────────────

interface SecaoManualProps {
  alvo: AlvoManual | null;
  onSalvo: () => void;
  toast: (msg: string, tipo?: ToastItem['tipo']) => void;
}

function SecaoManual({ alvo, onSalvo, toast }: SecaoManualProps) {
  const anoAtual = new Date().getFullYear();

  const [estado, setEstado]         = useState(alvo?.estado ?? 'GO');
  const [mes, setMes]               = useState(alvo?.mes ?? new Date().getMonth() + 1);
  const [ano, setAno]               = useState(alvo?.ano ?? anoAtual);
  const [desonerado, setDesonerado] = useState(alvo?.desonerado ?? false);

  const [projetos, setProjetos]     = useState<ProjetoPadrao[]>([]);
  const [linhas, setLinhas]         = useState<Record<string, LinhaManual>>({});
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando]     = useState(false);
  const [encontrados, setEncontrados] = useState(0);

  // Aplica alvo externo quando o usuário clica em "Editar manualmente" na tabela
  useEffect(() => {
    if (!alvo) return;
    setEstado(alvo.estado);
    setMes(alvo.mes);
    setAno(alvo.ano);
    setDesonerado(alvo.desonerado);
  }, [alvo]);

  // Carrega a lista fixa dos 19 projetos-padrão ABNT
  useEffect(() => {
    cubApi.getProjetosPadrao()
      .then(setProjetos)
      .catch(() => toast('Não foi possível carregar os projetos-padrão ABNT.', 'error'));
  }, [toast]);

  // Carrega valores existentes ao trocar UF/mês/ano/modalidade
  useEffect(() => {
    if (projetos.length === 0 || !ano || ano < 2000 || ano > 2100) return;
    let cancelado = false;
    setCarregando(true);
    cubApi.getCubValores(estado, ano, mes, desonerado)
      .then(valores => {
        if (cancelado) return;
        const mapa: Record<string, LinhaManual> = {};
        for (const p of projetos) mapa[p.codigo] = { ...LINHA_VAZIA };
        for (const v of valores) {
          const cod = v.projetoPadrao?.codigo;
          if (!cod) continue;
          mapa[cod] = {
            materiais: fmtInputBRL(v.materiais),
            maoDeObra: fmtInputBRL(v.maoDeObra),
            despesasAdministrativas: fmtInputBRL(v.despesasAdministrativas),
            equipamentos: fmtInputBRL(v.equipamentos),
          };
        }
        setLinhas(mapa);
        setEncontrados(valores.length);
      })
      .catch(() => {
        if (!cancelado) {
          const mapa: Record<string, LinhaManual> = {};
          for (const p of projetos) mapa[p.codigo] = { ...LINHA_VAZIA };
          setLinhas(mapa);
          setEncontrados(0);
        }
      })
      .finally(() => { if (!cancelado) setCarregando(false); });
    return () => { cancelado = true; };
  }, [estado, mes, ano, desonerado, projetos]);

  function atualizarCampo(codigo: string, campo: keyof LinhaManual, valor: string) {
    setLinhas(prev => ({
      ...prev,
      [codigo]: { ...(prev[codigo] ?? LINHA_VAZIA), [campo]: valor },
    }));
  }

  function calcularTotalLinha(l?: LinhaManual): number {
    if (!l) return 0;
    const mat = parseNumeroFlex(l.materiais);
    const mo  = parseNumeroFlex(l.maoDeObra);
    const da  = parseNumeroFlex(l.despesasAdministrativas);
    const eq  = parseNumeroFlex(l.equipamentos);
    if ([mat, mo, da, eq].some(Number.isNaN)) return NaN;
    return Math.round((mat + mo + da + eq) * 100) / 100;
  }

  async function handleSalvar() {
    const valoresParaSalvar: CubManualItemInput[] = [];
    for (const p of projetos) {
      const l = linhas[p.codigo] ?? LINHA_VAZIA;
      const mat = parseNumeroFlex(l.materiais);
      const mo  = parseNumeroFlex(l.maoDeObra);
      const da  = parseNumeroFlex(l.despesasAdministrativas);
      const eq  = parseNumeroFlex(l.equipamentos);
      if ([mat, mo, da, eq].some(Number.isNaN)) {
        toast(`Valor inválido no projeto ${p.codigo}. Use números decimais válidos.`, 'error');
        return;
      }
      const total = Math.round((mat + mo + da + eq) * 100) / 100;
      if (total <= 0) continue;
      valoresParaSalvar.push({
        codigo: p.codigo,
        materiais: mat,
        maoDeObra: mo,
        despesasAdministrativas: da,
        equipamentos: eq,
        cubTotal: total,
      });
    }

    if (valoresParaSalvar.length === 0) {
      toast('Preencha pelo menos um projeto-padrão com valor maior que zero.', 'warning');
      return;
    }

    setSalvando(true);
    try {
      const res = await cubApi.salvarCubManual({
        estado,
        mes,
        ano,
        desonerado,
        valores: valoresParaSalvar,
      });
      toast(
        `CUB manual salvo (${estado} ${String(mes).padStart(2, '0')}/${ano}): ${res.inseridos} inseridos, ${res.atualizados} atualizados.`,
        'success',
      );
      setEncontrados(prev => Math.max(prev, valoresParaSalvar.length));
      onSalvo();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar valores CUB manuais.', 'error');
    } finally {
      setSalvando(false);
    }
  }

  const totalPreenchidos = projetos.filter(p => {
    const t = calcularTotalLinha(linhas[p.codigo]);
    return Number.isFinite(t) && t > 0;
  }).length;

  return (
    <div className="px-6 py-5 space-y-5">
      <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
        <strong>Fallback manual definitivo:</strong> use esta grade para cadastrar ou corrigir valores CUB diretamente caso o PDF de algum Sinduscon mude de layout. Linhas vazias ou zeradas são ignoradas ao salvar.
      </div>

      {/* Filtros UF / Mês / Ano / Modalidade */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Estado (UF)</label>
          <select value={estado} onChange={e => setEstado(e.target.value)} disabled={salvando} className={inputCls}>
            {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Mês</label>
          <select value={mes} onChange={e => setMes(parseInt(e.target.value, 10))} disabled={salvando} className={inputCls}>
            {MESES.map((nome, i) => <option key={i + 1} value={i + 1}>{nome}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Ano</label>
          <input
            type="number"
            min={2000}
            max={2100}
            value={ano}
            onChange={e => setAno(parseInt(e.target.value, 10))}
            disabled={salvando}
            className={inputCls}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Modalidade</label>
          <div className="flex rounded-lg border border-gray-200 dark:border-slate-700 p-1 bg-gray-50 dark:bg-slate-800 gap-1 h-[38px]">
            {[{ value: false, label: 'Sem des.' }, { value: true, label: 'Com des.' }].map(op => (
              <button
                key={String(op.value)}
                type="button"
                disabled={salvando}
                onClick={() => setDesonerado(op.value)}
                className={[
                  'flex-1 rounded-md text-xs font-medium transition-all duration-150',
                  desonerado === op.value
                    ? 'bg-white dark:bg-slate-900 text-cyan-800 dark:text-cyan-300 shadow-sm border border-cyan-200 dark:border-cyan-700/60'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200',
                ].join(' ')}
              >
                {op.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-slate-400">
        <span>
          {carregando
            ? 'Carregando valores existentes…'
            : encontrados > 0
              ? `${encontrados} projeto(s) já cadastrado(s) para ${estado} ${String(mes).padStart(2, '0')}/${ano} (${desonerado ? 'com' : 'sem'} desoneração).`
              : `Nenhum valor cadastrado ainda para ${estado} ${String(mes).padStart(2, '0')}/${ano} (${desonerado ? 'com' : 'sem'} desoneração).`}
        </span>
        <span className="font-medium text-gray-700 dark:text-slate-200">{totalPreenchidos} / {projetos.length} preenchido(s)</span>
      </div>

      {/* Grade editável */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-slate-700">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-600 dark:text-slate-300">
              <th className="py-2.5 px-3 text-left font-semibold">Código</th>
              <th className="py-2.5 px-2 text-left font-semibold">Projeto-Padrão</th>
              <th className="py-2.5 px-2 text-right font-semibold">Materiais</th>
              <th className="py-2.5 px-2 text-right font-semibold">Mão de Obra</th>
              <th className="py-2.5 px-2 text-right font-semibold">Desp. Adm.</th>
              <th className="py-2.5 px-2 text-right font-semibold">Equipam.</th>
              <th className="py-2.5 px-3 text-right font-semibold">Total (R$/m²)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
            {projetos.map(p => {
              const l = linhas[p.codigo] ?? LINHA_VAZIA;
              const total = calcularTotalLinha(l);
              const invalido = Number.isNaN(total);
              return (
                <tr key={p.codigo} className="hover:bg-gray-50 dark:hover:bg-slate-800/50">
                  <td className="py-1.5 px-3 font-mono font-bold text-cyan-800 dark:text-cyan-400 whitespace-nowrap">{p.codigo}</td>
                  <td className="py-1.5 px-2 text-gray-600 dark:text-slate-300 max-w-[180px] truncate" title={p.nome}>{p.nome}</td>
                  {(['materiais', 'maoDeObra', 'despesasAdministrativas', 'equipamentos'] as Array<keyof LinhaManual>).map(campo => (
                    <td key={campo} className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={l[campo]}
                        disabled={salvando || carregando}
                        onChange={e => atualizarCampo(p.codigo, campo, e.target.value)}
                        className="w-24 rounded-md border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono text-xs text-gray-800 dark:text-slate-100 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                      />
                    </td>
                  ))}
                  <td className={`py-1.5 px-3 text-right font-mono font-semibold whitespace-nowrap ${invalido ? 'text-red-600 dark:text-red-300' : total > 0 ? 'text-gray-900 dark:text-slate-100' : 'text-gray-400 dark:text-slate-400'}`}>
                    {invalido ? 'Inválido' : fmtBRL(total)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={handleSalvar}
          disabled={salvando || carregando || totalPreenchidos === 0}
          className={[
            'flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-all',
            salvando || carregando || totalPreenchidos === 0
              ? 'bg-cyan-300 cursor-not-allowed'
              : 'bg-cyan-700 hover:bg-cyan-800 active:scale-95',
          ].join(' ')}
        >
          {salvando ? 'Salvando…' : `Salvar ${totalPreenchidos} valor(es) preenchido(s)`}
        </button>
      </div>
    </div>
  );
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
        <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Arquivo PDF (Relatório 5)</label>
        <label
          className={[
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors',
            arquivo
              ? 'border-brand-400 bg-brand-50 dark:bg-brand-900/30'
              : 'border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/25',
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
              <svg className="h-8 w-8 text-brand-500" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
              </svg>
              <span className="text-sm font-medium text-brand-700 dark:text-brand-300">{arquivo.name}</span>
              <span className="text-xs text-brand-500 dark:text-brand-400">{(arquivo.size / 1024).toFixed(0)} KB — clique para trocar</span>
            </>
          ) : (
            <>
              <svg className="h-8 w-8 text-gray-400" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
              <span className="text-sm font-medium text-gray-700 dark:text-slate-200">Clique para selecionar o PDF</span>
              <span className="text-xs text-gray-500 dark:text-slate-400">Relatório 5 — máx. 20 MB</span>
            </>
          )}
        </label>
      </div>

      {/* Grade de metadados */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Estado (UF)</label>
          <select value={form.estado} onChange={e => setField('estado', e.target.value)} disabled={importando} className={inputCls}>
            {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Mês</label>
          <select value={form.mes} onChange={e => setField('mes', parseInt(e.target.value, 10))} disabled={importando} className={inputCls}>
            {MESES.map((nome, i) => <option key={i + 1} value={i + 1}>{nome}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Ano</label>
          <input type="number" min={2020} max={2099} value={form.ano} onChange={e => setField('ano', parseInt(e.target.value, 10))} disabled={importando} className={inputCls} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Modalidade</label>
          <div className="flex rounded-lg border border-gray-200 dark:border-slate-700 p-1 bg-gray-50 dark:bg-slate-800 gap-1 h-[38px]">
            {[{ value: false, label: 'Sem des.' }, { value: true, label: 'Com des.' }].map(op => (
              <button
                key={String(op.value)}
                type="button"
                disabled={importando}
                onClick={() => setField('desonerado', op.value)}
                className={[
                  'flex-1 rounded-md text-xs font-medium transition-all duration-150',
                  form.desonerado === op.value
                    ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm border border-brand-200 dark:border-brand-700/60'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200',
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
            'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400',
            importando || !arquivo
              ? 'bg-brand-300 cursor-not-allowed'
              : 'bg-brand-600 hover:bg-brand-700 active:scale-95',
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
        <p className="text-xs text-gray-500 dark:text-slate-400">
          Estado: <strong>{form.estado}</strong> · {MESES[form.mes - 1]}/{form.ano} ·{' '}
          {form.desonerado ? 'Com desoneração' : 'Sem desoneração'}
        </p>
      </div>

      {/* Modal de divergência entre PDF e metadados informados */}
      {divModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-transparent dark:border-slate-700 shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950/60">
                <svg className="h-5 w-5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-slate-100">Divergência detectada no PDF</h3>
                <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">{divModal.mensagem}</p>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 text-sm divide-y divide-gray-200 dark:divide-slate-700">
              <div className="flex gap-4 px-4 py-2.5">
                <span className="w-28 text-gray-500 dark:text-slate-400">PDF contém</span>
                <span className="font-medium text-gray-800 dark:text-slate-100">
                  {divModal.detectado.estado} / {divModal.detectado.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                </span>
              </div>
              <div className="flex gap-4 px-4 py-2.5">
                <span className="w-28 text-gray-500 dark:text-slate-400">Selecionado</span>
                <span className="font-medium text-gray-800 dark:text-slate-100">
                  {divModal.informado.estado} / {divModal.informado.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                </span>
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDivModal(null)}
                className="flex-1 rounded-xl border border-gray-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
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
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">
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
          <p className="text-xs text-gray-500 dark:text-slate-400">
            {form.conteudo.trim() ? `${form.conteudo.trim().split('\n').length} linhas` : 'Campo obrigatório'}
          </p>
        </div>

        {/* Grade de metadados */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {/* Estado */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Estado (UF)</label>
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
            <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Mês</label>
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
            <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Ano</label>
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
            <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Modalidade</label>
            <div className="flex rounded-lg border border-gray-200 dark:border-slate-700 p-1 bg-gray-50 dark:bg-slate-800 gap-1 h-[38px]">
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
                      ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm border border-brand-200 dark:border-brand-700/60'
                      : 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200',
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
              'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400',
              importando || !form.conteudo.trim()
                ? 'bg-brand-300 cursor-not-allowed'
                : 'bg-brand-600 hover:bg-brand-700 active:scale-95',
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
    <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      <div className="border-b border-gray-100 dark:border-slate-800 px-6 py-4">
        <h2 className="text-base font-semibold text-gray-800 dark:text-slate-100">Upload de Relatório CUB</h2>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
          Cole o texto do Relatório 5 do{' '}
          <span className="font-medium text-gray-700 dark:text-slate-200">cub.org.br</span>{' '}
          e configure os metadados antes de importar.
        </p>
      </div>
      {inner}
    </div>
  );
}

// ─── Seção 2 — Tabela de dados disponíveis ────────────────────

interface SecaoDadosProps {
  dados:              EstadoDisponivel[];
  total:              number;
  page:               number;
  limit:              number;
  totalPages:         number;
  estadosDisponiveis: string[];
  anosDisponiveis:    number[];
  filtroEstado:       string;
  filtroAno:          number | '';
  filtroDesonerado:   '' | 'true' | 'false';
  onChangeFiltroEstado:     (v: string) => void;
  onChangeFiltroAno:        (v: number | '') => void;
  onChangeFiltroDesonerado: (v: '' | 'true' | 'false') => void;
  onLimparFiltros:          () => void;
  onChangePage:             (p: number) => void;
  carregando: boolean;
  toast:      (msg: string, tipo?: ToastItem['tipo']) => void;
  onExcluido: () => void;
  onEditar:   (row: EstadoDisponivel) => void;
  onExportar: () => void;
  exportando: boolean;
}

function SecaoDados({
  dados,
  total,
  page,
  limit,
  totalPages,
  estadosDisponiveis,
  anosDisponiveis,
  filtroEstado,
  filtroAno,
  filtroDesonerado,
  onChangeFiltroEstado,
  onChangeFiltroAno,
  onChangeFiltroDesonerado,
  onLimparFiltros,
  onChangePage,
  carregando,
  toast,
  onExcluido,
  onEditar,
  onExportar,
  exportando,
}: SecaoDadosProps) {
  const [deleteTarget, setDeleteTarget] = useState<EstadoDisponivel | null>(null);
  const [deletando,    setDeletando]    = useState(false);
  const temFiltroAtivo = Boolean(filtroEstado || filtroAno !== '' || filtroDesonerado);
  const inicioItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const fimItem = total === 0 ? 0 : Math.min(total, page * limit);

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
      <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-gray-800 dark:text-slate-100">Dados Disponíveis no Banco</h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
              {total > 0
                ? `${total.toLocaleString('pt-BR')} combinaç${total !== 1 ? 'ões' : 'ão'} de estado/período/modalidade`
                : temFiltroAtivo
                  ? 'Nenhuma combinação encontrada para os filtros selecionados'
                  : 'Nenhum dado importado ainda'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(total > 0 || temFiltroAtivo) && (
              <button
                type="button"
                onClick={onExportar}
                disabled={exportando}
                className="rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-slate-200 hover:border-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 hover:text-cyan-800 dark:hover:text-cyan-300 disabled:opacity-50 transition-colors"
              >
                {exportando ? 'Exportando…' : '↓ Exportar cub.json'}
              </button>
            )}
            {carregando && (
              <svg className="h-4 w-4 animate-spin text-brand-500" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
          </div>
        </div>

        {/* Filtros rápidos */}
        {(estadosDisponiveis.length > 0 || anosDisponiveis.length > 0 || temFiltroAtivo) && (
          <div className="flex flex-wrap items-end gap-3 border-b border-gray-100 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/40 px-6 py-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-cub-filtro-uf" className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Estado (UF)
              </label>
              <select
                id="admin-cub-filtro-uf"
                value={filtroEstado}
                onChange={e => onChangeFiltroEstado(e.target.value)}
                className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-gray-800 dark:text-slate-100 focus:border-brand-600 focus:outline-none min-w-[110px]"
              >
                <option value="">Todos</option>
                {estadosDisponiveis.map(uf => (
                  <option key={uf} value={uf}>{uf}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="admin-cub-filtro-ano" className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Ano
              </label>
              <select
                id="admin-cub-filtro-ano"
                value={filtroAno}
                onChange={e => onChangeFiltroAno(e.target.value ? Number(e.target.value) : '')}
                className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-gray-800 dark:text-slate-100 focus:border-brand-600 focus:outline-none min-w-[100px]"
              >
                <option value="">Todos</option>
                {anosDisponiveis.map(ano => (
                  <option key={ano} value={ano}>{ano}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="admin-cub-filtro-mod" className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Modalidade
              </label>
              <select
                id="admin-cub-filtro-mod"
                value={filtroDesonerado}
                onChange={e => onChangeFiltroDesonerado(e.target.value as '' | 'true' | 'false')}
                className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-gray-800 dark:text-slate-100 focus:border-brand-600 focus:outline-none min-w-[155px]"
              >
                <option value="">Todas</option>
                <option value="false">Sem desoneração</option>
                <option value="true">Com desoneração</option>
              </select>
            </div>

            {temFiltroAtivo && (
              <button
                type="button"
                onClick={onLimparFiltros}
                className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
              >
                Limpar filtros
              </button>
            )}
          </div>
        )}

        {dados.length === 0 && !carregando ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-gray-500 dark:text-slate-400 italic">
              {temFiltroAtivo
                ? 'Nenhum registro encontrado com os filtros aplicados.'
                : 'Nenhum dado CUB importado. Use o formulário acima para importar o primeiro relatório.'}
            </p>
          </div>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/70 text-xs text-gray-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-4 text-left font-semibold uppercase tracking-wide">Estado</th>
                  <th className="py-3 px-4 text-left font-semibold uppercase tracking-wide">Período</th>
                  <th className="py-3 px-4 text-left font-semibold uppercase tracking-wide">Modalidade</th>
                  <th className="py-3 px-4 text-right font-semibold uppercase tracking-wide">Projetos</th>
                  <th className="py-3 pl-4 pr-6 text-right font-semibold uppercase tracking-wide">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {dados.map(d => (
                  <tr key={`${d.estado}-${d.mesReferencia}-${d.desonerado}`} className="hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 pl-6 pr-4">
                      <span className="inline-flex items-center justify-center w-9 h-7 rounded-md bg-brand-50 dark:bg-brand-900/40 font-mono text-xs font-bold text-brand-700 dark:text-brand-300">
                        {d.estado}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-700 dark:text-slate-200">{fmtPeriodo(d.mesReferencia)}</td>
                    <td className="py-3 px-4">
                      <span
                        className={[
                          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                          d.desonerado
                            ? 'bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300'
                            : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {d.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-gray-800 dark:text-slate-100 font-medium">
                      {d.totalProjetos}
                    </td>
                    <td className="py-3 pl-4 pr-6">
                      <div className="flex items-center justify-end gap-1">
                        {/* Editar manualmente */}
                        <button
                          type="button"
                          title="Editar manualmente"
                          onClick={() => onEditar(d)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 hover:text-cyan-700 dark:hover:text-cyan-300 transition-colors"
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
                          </svg>
                        </button>
                        {/* Ver PDF */}
                        <button
                          type="button"
                          title="Ver PDF"
                          onClick={() => handleVerPdf(d)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-brand-50 dark:hover:bg-brand-900/40 hover:text-brand-600 dark:hover:text-brand-300 transition-colors"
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
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 dark:hover:bg-[#3b1116] hover:text-red-600 dark:hover:text-red-300 transition-colors"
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
          {total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/40 px-6 py-3 text-xs text-gray-600 dark:text-slate-300">
              <span>
                Mostrando <strong>{inicioItem.toLocaleString('pt-BR')}–{fimItem.toLocaleString('pt-BR')}</strong> de{' '}
                <strong>{total.toLocaleString('pt-BR')}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || carregando}
                  onClick={() => onChangePage(page - 1)}
                  className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  ← Anterior
                </button>
                <span className="font-mono font-semibold text-gray-700 dark:text-slate-200 px-1">
                  Página {page} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || carregando}
                  onClick={() => onChangePage(page + 1)}
                  className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Próxima →
                </button>
              </div>
            </div>
          )}
          </>
        )}
      </div>

      {/* Modal de confirmação de exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-transparent dark:border-slate-700 shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 flex h-10 w-10 items-center justify-center rounded-full bg-red-100 dark:bg-[#3b1116]">
                <svg className="h-5 w-5 text-red-600 dark:text-red-300" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-slate-100">Confirmar exclusão</h3>
                <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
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
                className="flex-1 rounded-xl border border-gray-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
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

function fmtTamanhoCub(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2).replace('.', ',')} MB`;
}

type Aba = 'pacote' | 'manual' | 'upload' | 'texto';

const PAGE_LIMIT_CUB = 25;

export default function AdminCub() {
  const [dados,      setDados]      = useState<EstadoDisponivel[]>([]);
  const [totalDados, setTotalDados] = useState(0);
  const [pageDados,  setPageDados]  = useState(1);
  const [totalPagesDados, setTotalPagesDados] = useState(1);
  const [estadosDisponiveis, setEstadosDisponiveis] = useState<string[]>([]);
  const [anosDisponiveis, setAnosDisponiveis] = useState<number[]>([]);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroAno, setFiltroAno] = useState<number | ''>('');
  const [filtroDesonerado, setFiltroDesonerado] = useState<'' | 'true' | 'false'>('');
  const [carregando, setCarregando] = useState(true);
  const [abaAtiva,   setAbaAtiva]   = useState<Aba>('pacote');
  const [alvoManual, setAlvoManual] = useState<AlvoManual | null>(null);
  const [exportando, setExportando] = useState(false);

  // Releases do GitHub (CUB)
  const [releases, setReleases] = useState<ReleaseCubItem[]>([]);
  const [carregandoReleases, setCarregandoReleases] = useState(false);
  const [erroReleases, setErroReleases] = useState<string | null>(null);
  const [baixandoUrl, setBaixandoUrl] = useState<string | null>(null);

  // Base Histórica CUB & 29 Insumos (2008–Atual)
  const [statusHistorico, setStatusHistorico] = useState<StatusBaseHistoricaCub | null>(null);
  const [verificandoHistorico, setVerificandoHistorico] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [progressoSync, setProgressoSync] = useState<SincronizacaoCubProgresso | null>(null);

  const { toasts, toast }           = useToast();

  const carregarDados = useCallback(async (opts?: {
    page?: number;
    estado?: string;
    ano?: number | '';
    desonerado?: '' | 'true' | 'false';
  }) => {
    setCarregando(true);
    try {
      const res = await cubApi.getEstadosDisponiveisPaginado({
        page: opts?.page ?? pageDados,
        limit: PAGE_LIMIT_CUB,
        estado: opts?.estado !== undefined ? opts.estado : filtroEstado,
        ano: opts?.ano !== undefined ? opts.ano : filtroAno,
        desonerado: opts?.desonerado !== undefined ? opts.desonerado : filtroDesonerado,
      });
      setDados(res.itens);
      setTotalDados(res.total);
      setPageDados(res.page);
      setTotalPagesDados(res.totalPages);
      setEstadosDisponiveis(res.estadosDisponiveis);
      setAnosDisponiveis(res.anosDisponiveis);
    } catch {
      // falha silenciosa — tabela mostra vazia
    } finally {
      setCarregando(false);
    }
  }, [pageDados, filtroEstado, filtroAno, filtroDesonerado]);

  const carregarStatusHistorico = useCallback(async (refresh = false) => {
    setVerificandoHistorico(true);
    try {
      const res = await cubApi.statusBaseHistorica(refresh);
      setStatusHistorico(res);
    } catch {
      // silencioso
    } finally {
      setVerificandoHistorico(false);
    }
  }, []);

  const carregarReleases = useCallback(async (refresh = false) => {
    setCarregandoReleases(true);
    setErroReleases(null);
    try {
      const res = await cubApi.releasesDisponiveis(refresh);
      setReleases(res.releases ?? []);
    } catch (e) {
      setReleases([]);
      setErroReleases(
        e instanceof Error
          ? e.message
          : 'Não foi possível consultar as Releases do GitHub no momento.'
      );
    } finally {
      setCarregandoReleases(false);
    }
  }, []);

  useEffect(() => {
    void carregarDados();
  }, [carregarDados]);

  useEffect(() => {
    carregarReleases(false);
    carregarStatusHistorico(false);
  }, [carregarReleases, carregarStatusHistorico]);

  async function handleSincronizarBaseHistorica(modo: 'auto' | 'completo' = 'auto') {
    setSincronizando(true);
    setProgressoSync({ etapa: 'iniciando', percentual: 1, mensagem: 'Iniciando sincronização...' });
    try {
      const res = await cubApi.sincronizarBaseHistorica({
        modo,
        onProgress: (p) => setProgressoSync(p),
      });
      toast(
        `Base histórica atualizada (${res.modo}): CUB +${res.cub.inseridos}/↺${res.cub.atualizados} · Insumos +${res.insumos.inseridos}/↺${res.insumos.atualizados}.`,
        'success'
      );
      await Promise.all([carregarDados(), carregarStatusHistorico(false)]);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao sincronizar base histórica CUB.', 'error');
    } finally {
      setSincronizando(false);
      setTimeout(() => setProgressoSync(null), 1500);
    }
  }

  async function handleBaixarRelease(rel: ReleaseCubItem) {
    setBaixandoUrl(rel.downloadUrl);
    try {
      const res = await cubApi.importarGithub(rel.downloadUrl);
      toast(
        `CUB atualizado via GitHub: ${res.totalTabelas} tabela(s), ${res.inseridos} inseridos, ${res.atualizados} atualizados.`,
        res.inseridos + res.atualizados > 0 ? 'success' : 'warning'
      );
      await carregarDados();
      await carregarReleases(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao baixar pacote CUB do GitHub.', 'error');
    } finally {
      setBaixandoUrl(null);
    }
  }

  function handleImportado() {
    carregarDados();
    carregarReleases(false);
  }

  function handleEditarLinha(row: EstadoDisponivel) {
    const d = new Date(row.mesReferencia);
    setAlvoManual({
      estado: row.estado,
      mes: d.getUTCMonth() + 1,
      ano: d.getUTCFullYear(),
      desonerado: row.desonerado,
      seq: Date.now(),
    });
    setAbaAtiva('manual');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleExportarPacote() {
    setExportando(true);
    try {
      const { blob, filename } = await cubApi.exportarPacoteCubArquivo();
      const nomeFallback = `cub-${new Date().toISOString().slice(0, 7)}.json`;
      const finalName = filename || nomeFallback;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = finalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast(`Pacote "${finalName}" exportado localmente com sucesso.`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao exportar pacote CUB.', 'error');
    } finally {
      setExportando(false);
    }
  }

  const releaseMaisRecente = releases[0] ?? null;

  return (
    <div className="min-h-full bg-gray-50 dark:bg-slate-950 flex flex-col">
      {/* Topbar padrão */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Administração</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Admin CUB</div>
        </div>
        <div className="topbar-actions">
          <span className="text-xs text-slate-500 dark:text-slate-400">GitHub Releases · Relatório 5 · Pacotes · Manual</span>
        </div>
      </div>

      <div className="w-full mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">

        {/* Card em destaque — Base Histórica CUB & 29 Insumos (2008–Atual) */}
        <div className="rounded-2xl border border-cyan-300 dark:border-cyan-800/60 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-white"
            style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
          >
            <div>
              <h2 className="text-sm font-bold">Base Histórica CUB & 29 Insumos (2008–Atual)</h2>
              <p className="text-xs text-white/80">
                Sincronização 1-clique com a Release oficial <code className="font-mono">dados-cub</code> (4 parcelas + Lote Básico ABNT NBR 12721)
              </p>
            </div>
            <button
              type="button"
              onClick={() => carregarStatusHistorico(true)}
              disabled={verificandoHistorico || sincronizando}
              className="rounded-lg border border-white/40 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-50 transition-colors"
            >
              {verificandoHistorico ? 'Verificando…' : '↺ Verificar'}
            </button>
          </div>
          <div className="px-6 py-4 space-y-3">
            {statusHistorico ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 px-3 py-2">
                    <div className="text-gray-500 dark:text-slate-400">Registros CUB</div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 text-sm">
                      {statusHistorico.local.totalCub.toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 px-3 py-2">
                    <div className="text-gray-500 dark:text-slate-400">Preços 29 Insumos</div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 text-sm">
                      {statusHistorico.local.totalInsumos.toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 px-3 py-2">
                    <div className="text-gray-500 dark:text-slate-400">Cobertura Local</div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 text-sm">
                      {statusHistorico.local.primeiroMes && statusHistorico.local.ultimoMes
                        ? `${statusHistorico.local.primeiroMes} → ${statusHistorico.local.ultimoMes}`
                        : 'Sem histórico'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 px-3 py-2">
                    <div className="text-gray-500 dark:text-slate-400">UFs / Disponível</div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 text-sm">
                      {statusHistorico.local.totalUfsCub} UFs
                      {statusHistorico.remoto.ultimoMesGlobal
                        ? ` · até ${statusHistorico.remoto.ultimoMesGlobal}`
                        : ''}
                    </div>
                  </div>
                </div>

                {statusHistorico.haAtualizacaoDisponivel && (
                  <div className="rounded-lg border border-cyan-200 dark:border-cyan-800/60 bg-cyan-50 dark:bg-cyan-950/35 px-3.5 py-2 text-xs text-cyan-900 dark:text-cyan-200">
                    <strong>Atualização disponível:</strong> dados oficiais até{' '}
                    <strong>{statusHistorico.remoto.ultimoMesGlobal}</strong>{' '}
                    ({statusHistorico.tipoSyncRecomendado === 'completo'
                      ? 'download completo da série histórica ~4 MB'
                      : 'atualização incremental rápida ~150 KB'}).
                  </div>
                )}

                {!statusHistorico.remoto.disponivel && statusHistorico.remoto.offline && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200">
                    Release <code className="font-mono">dados-cub</code> indisponível no momento ou sem internet. Os recursos locais e importação manual continuam funcionando normalmente.
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-gray-500 dark:text-slate-400">Carregando status da base histórica…</p>
            )}

            {progressoSync && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-gray-700 dark:text-slate-300">
                  <span>{progressoSync.mensagem}</span>
                  <span className="font-mono font-semibold">{progressoSync.percentual}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-slate-700">
                  <div
                    className="h-full bg-brand-600 transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(2, progressoSync.percentual))}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={sincronizando || !statusHistorico?.remoto.disponivel}
                onClick={() => handleSincronizarBaseHistorica('auto')}
                className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50 transition-colors"
              >
                {sincronizando
                  ? 'Sincronizando…'
                  : statusHistorico?.possuiHistorico
                    ? '↓ Atualizar Base Histórica'
                    : '↓ Baixar Base Histórica Completa'}
              </button>
              {statusHistorico?.possuiHistorico && statusHistorico?.remoto.disponivel && (
                <button
                  type="button"
                  disabled={sincronizando}
                  onClick={() => handleSincronizarBaseHistorica('completo')}
                  className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
                >
                  Rebaixar histórico completo
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Card compacto — Baixar CUB das Releases do GitHub */}
        <div className="rounded-2xl border border-cyan-300 dark:border-cyan-800/60 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-white"
            style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)' }}
          >
            <div>
              <h2 className="text-sm font-bold">Baixar CUB das Releases do GitHub</h2>
              <p className="text-xs text-white/80">Atualização automática em 1 clique quando um pacote oficial estiver publicado</p>
            </div>
            <button
              type="button"
              onClick={() => carregarReleases(true)}
              disabled={carregandoReleases || baixandoUrl !== null}
              className="rounded-lg border border-white/40 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-50 transition-colors"
            >
              {carregandoReleases ? 'Verificando…' : '↺ Verificar'}
            </button>
          </div>
          <div className="px-6 py-4">
            {carregandoReleases && releases.length === 0 && !erroReleases ? (
              <p className="text-xs text-gray-500 dark:text-slate-400">Consultando Releases do GitHub…</p>
            ) : erroReleases ? (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <strong>Modo offline ou indisponível:</strong> {erroReleases} Use as abas manuais abaixo normalmente.
              </div>
            ) : !releaseMaisRecente ? (
              <p className="text-xs text-gray-500 dark:text-slate-400">
                Nenhum pacote CUB publicado nas Releases do GitHub ainda. Use o importador de pacote, cadastro manual ou upload de PDF abaixo.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-gray-800 dark:text-slate-200">
                    <span className="font-bold text-cyan-900 dark:text-cyan-300">{releaseMaisRecente.nome}</span>
                    <span className="ml-2 text-xs text-gray-500 dark:text-slate-400">
                      {releaseMaisRecente.mes && releaseMaisRecente.ano
                        ? `${MESES[releaseMaisRecente.mes - 1]}/${releaseMaisRecente.ano} · `
                        : ''}
                      {fmtTamanhoCub(releaseMaisRecente.tamanhoBytes)} · {releaseMaisRecente.tag}
                    </span>
                    {releaseMaisRecente.jaImportada && (
                      <span className="ml-2 inline-flex rounded-full border border-green-200 dark:border-green-800/60 bg-green-50 dark:bg-green-950/40 px-2 py-0.5 text-[11px] font-semibold text-green-700 dark:text-green-300">
                        ✓ Já importada
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={baixandoUrl !== null}
                    onClick={() => handleBaixarRelease(releaseMaisRecente)}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50 transition-colors"
                  >
                    {baixandoUrl === releaseMaisRecente.downloadUrl
                      ? 'Baixando e importando…'
                      : '↓ Baixar CUB mais recente'}
                  </button>
                </div>

                {releases.length > 1 && (
                  <div className="divide-y divide-gray-100 dark:divide-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 px-3">
                    {releases.slice(1).map(rel => (
                      <div key={rel.downloadUrl} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                        <div>
                          <span className="font-semibold text-gray-800 dark:text-slate-100">{rel.nome}</span>
                          <span className="ml-2 text-gray-500 dark:text-slate-400">{fmtTamanhoCub(rel.tamanhoBytes)} · {rel.tag}</span>
                        </div>
                        <button
                          type="button"
                          disabled={baixandoUrl !== null}
                          onClick={() => handleBaixarRelease(rel)}
                          className="rounded-md border border-brand-600 dark:border-brand-500 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-900/30 disabled:opacity-50"
                        >
                          {baixandoUrl === rel.downloadUrl ? 'Baixando…' : 'Baixar'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Card com abas de importação */}
        <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          {/* Cabeçalho do card */}
          <div className="border-b border-gray-100 dark:border-slate-800 px-6 py-4">
            <h2 className="text-base font-semibold text-gray-800 dark:text-slate-100">Atualizar Valores CUB</h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
              Prefira o pacote aberto <code className="font-mono">cub.json</code> ou use o cadastro manual como fallback caso algum Sinduscon altere o PDF.
            </p>
          </div>

          {/* Abas */}
          <div className="flex flex-wrap border-b border-gray-100 dark:border-slate-800 px-6">
            {([
              { id: 'pacote' as Aba, label: 'Pacote CUB (.json)' },
              { id: 'manual' as Aba, label: 'Cadastro Manual'    },
              { id: 'upload' as Aba, label: 'Upload de PDF'      },
              { id: 'texto'  as Aba, label: 'Colar texto'        },
            ]).map(aba => (
              <button
                key={aba.id}
                type="button"
                onClick={() => setAbaAtiva(aba.id)}
                className={[
                  'mr-6 py-3 text-sm font-medium border-b-2 transition-colors duration-150 -mb-px',
                  abaAtiva === aba.id
                    ? 'border-cyan-700 dark:border-cyan-400 text-cyan-800 dark:text-cyan-300'
                    : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200',
                ].join(' ')}
              >
                {aba.label}
              </button>
            ))}
          </div>

          {/* Conteúdo da aba */}
          {abaAtiva === 'pacote' && (
            <SecaoPacoteCub onImportado={handleImportado} toast={toast} />
          )}
          {abaAtiva === 'manual' && (
            <SecaoManual alvo={alvoManual} onSalvo={handleImportado} toast={toast} />
          )}
          {abaAtiva === 'upload' && (
            <SecaoUploadPDF onImportado={handleImportado} toast={toast} />
          )}
          {abaAtiva === 'texto' && (
            <SecaoImportacao onImportado={handleImportado} toast={toast} inCard />
          )}
        </div>

        {/* Seção 2 */}
        <SecaoDados
          dados={dados}
          total={totalDados}
          page={pageDados}
          limit={PAGE_LIMIT_CUB}
          totalPages={totalPagesDados}
          estadosDisponiveis={estadosDisponiveis}
          anosDisponiveis={anosDisponiveis}
          filtroEstado={filtroEstado}
          filtroAno={filtroAno}
          filtroDesonerado={filtroDesonerado}
          onChangeFiltroEstado={v => {
            setFiltroEstado(v);
            setPageDados(1);
          }}
          onChangeFiltroAno={v => {
            setFiltroAno(v);
            setPageDados(1);
          }}
          onChangeFiltroDesonerado={v => {
            setFiltroDesonerado(v);
            setPageDados(1);
          }}
          onLimparFiltros={() => {
            setFiltroEstado('');
            setFiltroAno('');
            setFiltroDesonerado('');
            setPageDados(1);
          }}
          onChangePage={p => setPageDados(p)}
          carregando={carregando}
          toast={toast}
          onExcluido={() => { void carregarDados(); }}
          onEditar={handleEditarLinha}
          onExportar={handleExportarPacote}
          exportando={exportando}
        />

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
