// src/pages/Relatorios.tsx
// ============================================================
// Página de relatórios — somente leitura.
// Lista orçamentos com busca e exibe os 6 relatórios modulares.
// ============================================================

import { Fragment, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { orcamentosApi, sinapiApi, goinfraApi, cronogramaApi, medicoesApi } from '../lib/api';
import type {
  Orcamento,
  OrcamentoDetalhe,
  CronogramaTarefa,
  MedicaoResumoItem,
  MedicaoDetalheResponse,
} from '../lib/api';
import type { VersaoSinapi } from '../types/sinapi';
import type { VersaoGoinfra } from '../types/goinfra';
import { formatarReferenciasBases } from '../lib/baseOrigem';
import { useEmpresaPerfil, perfilProfissionalIncompleto } from '../hooks/useEmpresaPerfil';
import { fmtBRL, fmtData } from '../components/relatorios/relatorioUtils';
import { gerarExcel } from '../components/relatorios/relatorioExcel';
import { PAGE_CSS, RELATORIO_CSS } from '../components/relatorios/relatorioStyles';
import RelatorioAnaliticoView from '../components/relatorios/RelatorioAnaliticoView';
import ResumoPorCapituloView from '../components/relatorios/ResumoPorCapituloView';
import CurvaAbcView from '../components/relatorios/CurvaAbcView';
import CurvaAbcMateriaisView from '../components/relatorios/CurvaAbcMateriaisView';
import MaterialVsMaoDeObraView from '../components/relatorios/MaterialVsMaoDeObraView';
import ComposicoesAbertasView from '../components/relatorios/ComposicoesAbertasView';
import CronogramaFisicoFinanceiroView from '../components/relatorios/CronogramaFisicoFinanceiroView';
import BoletimMedicaoView from '../components/medicoes/BoletimMedicaoView';
import { exportarPdfPagina, montarNomePdfOrcamento, PDF_SUFIXOS } from '../lib/pdfPrint';

// ─── Componente principal ───────────────────────────────────

export default function RelatoriosPage() {
  const navigate = useNavigate();
  const { empresa: empresaPerfil, isLoading: isLoadingPerfil } = useEmpresaPerfil();

  // ── Busca com debounce ────────────────────────────────────
  const [buscaInput, setBuscaInput]         = useState('');
  const [buscaDebounced, setBuscaDebounced] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setBuscaDebounced(buscaInput.trim()), 400);
    return () => clearTimeout(t);
  }, [buscaInput]);

  // ── Estado: lista vs relatório aberto ────────────────────
  const [relatorioAberto, setRelatorioAberto] = useState<{ orcamento: Orcamento; tipo: string; autoPrint?: boolean } | null>(null);
  const [detalheRel, setDetalheRel]           = useState<OrcamentoDetalhe | null>(null);
  const [modalOutrosRels, setModalOutrosRels] = useState<Orcamento | null>(null);
  const [versaoSinapiRel, setVersaoSinapiRel] = useState<VersaoSinapi | null>(null);
  const [versaoGoinfraRel, setVersaoGoinfraRel] = useState<VersaoGoinfra | null>(null);
  const [tarefasCronoRel, setTarefasCronoRel] = useState<CronogramaTarefa[]>([]);
  const [medicoesRel, setMedicoesRel]         = useState<MedicaoResumoItem[]>([]);
  const [medicaoDetalheRel, setMedicaoDetalheRel] = useState<MedicaoDetalheResponse | null>(null);
  const [loadingMedicaoTroca, setLoadingMedicaoTroca] = useState(false);
  const [loadingRel, setLoadingRel]           = useState(false);
  const [erroRel, setErroRel]                 = useState<string | null>(null);
  const [excelLoading, setExcelLoading]       = useState<string | null>(null); // id do orçamento sendo exportado
  const [toast, setToast]                     = useState<{ msg: string; tipo: 'ok' | 'erro' } | null>(null);

  // ── Dados da lista ────────────────────────────────────────
  const { data, isLoading, isError } = useQuery({
    queryKey: ['relatorios-orcamentos', buscaDebounced],
    queryFn: () => orcamentosApi.listar({ busca: buscaDebounced || undefined }),
    staleTime: 30_000,
  });

  const orcamentos: Orcamento[] = data?.data ?? [];

  // ── Abrir relatório ───────────────────────────────────────
  async function verRelatorio(orc: Orcamento, tipo = 'analitico', autoPrint = false) {
    setRelatorioAberto({ orcamento: orc, tipo, autoPrint });
    setDetalheRel(null);
    setTarefasCronoRel([]);
    setMedicoesRel([]);
    setMedicaoDetalheRel(null);
    setErroRel(null);
    setLoadingRel(true);
    try {
      const [detalhe, versao, versaoGo, tarefasCrono, listaMedicoes] = await Promise.all([
        orcamentosApi.buscarPorId(orc.id),
        sinapiApi.versaoAtiva().catch(() => null),
        goinfraApi.versaoAtiva().catch(() => null),
        tipo === 'cronograma-fisico-financeiro'
          ? cronogramaApi.listar(orc.id).catch(() => [] as CronogramaTarefa[])
          : Promise.resolve([] as CronogramaTarefa[]),
        tipo === 'boletim-medicao'
          ? medicoesApi.listarPorOrcamento(orc.id).catch(() => null)
          : Promise.resolve(null),
      ]);
      setDetalheRel(detalhe);
      setVersaoSinapiRel(versao);
      setVersaoGoinfraRel(versaoGo);
      setTarefasCronoRel(tarefasCrono);
      if (tipo === 'boletim-medicao' && listaMedicoes && listaMedicoes.medicoes.length > 0) {
        setMedicoesRel(listaMedicoes.medicoes);
        const ultima = listaMedicoes.medicoes[listaMedicoes.medicoes.length - 1];
        const detMed = await medicoesApi.buscarPorId(ultima.id);
        setMedicaoDetalheRel(detMed);
      }
    } catch {
      setErroRel('Não foi possível carregar os dados do relatório.');
    } finally {
      setLoadingRel(false);
    }
  }

  async function trocarMedicaoRelatorio(novaMedicaoId: string) {
    setLoadingMedicaoTroca(true);
    try {
      const detMed = await medicoesApi.buscarPorId(novaMedicaoId);
      setMedicaoDetalheRel(detMed);
    } catch {
      mostrarToast('Erro ao carregar a medição selecionada.', 'erro');
    } finally {
      setLoadingMedicaoTroca(false);
    }
  }

  useEffect(() => {
    if (relatorioAberto?.autoPrint && detalheRel && !loadingRel) {
      setRelatorioAberto(prev => (prev ? { ...prev, autoPrint: false } : null));
      const t = setTimeout(() => {
        void exportarPdfPagina({
          nomeArquivo: montarNomePdfOrcamento(detalheRel, PDF_SUFIXOS.orcamentoAnalitico),
          formato: 'A4',
          orientacao: 'portrait',
        }).then((res) => {
          if (res.ok && res.filePath) {
            mostrarToast('PDF salvo com sucesso!', 'ok');
          } else if (!res.ok && !res.canceled && res.error) {
            mostrarToast(res.error, 'erro');
          }
        });
      }, 300);
      return () => clearTimeout(t);
    }
  }, [relatorioAberto?.autoPrint, detalheRel, loadingRel]);

  function abrirRelatorio(orc: Orcamento, tipo: string) {
    setModalOutrosRels(null);
    verRelatorio(orc, tipo);
  }

  function mostrarToast(msg: string, tipo: 'ok' | 'erro') {
    setToast({ msg, tipo });
    setTimeout(() => setToast(null), 5000);
  }

  function voltarParaLista() {
    setRelatorioAberto(null);
    setDetalheRel(null);
    setErroRel(null);
  }

  async function exportarExcel(orc: Orcamento) {
    if (excelLoading) return;
    setExcelLoading(orc.id);
    try {
      const [detalhe, versao, versaoGo] = await Promise.all([
        orcamentosApi.buscarPorId(orc.id),
        sinapiApi.versaoAtiva().catch(() => null),
        goinfraApi.versaoAtiva().catch(() => null),
      ]);
      const refs = formatarReferenciasBases({
        orc: detalhe,
        versaoSinapi: versao ? { mes: versao.mesReferencia, ano: versao.anoReferencia } : null,
        versaoGoinfra: versaoGo
          ? {
              mes: versaoGo.mesReferencia,
              ano: versaoGo.anoReferencia,
              tabelaSemDeson: versaoGo.tabelaSemDeson,
              tabelaComDeson: versaoGo.tabelaComDeson,
            }
          : null,
      });
      gerarExcel(detalhe, refs.texto, empresaPerfil);
      mostrarToast('Arquivo Excel gerado com sucesso!', 'ok');
    } catch {
      mostrarToast('Erro ao gerar o arquivo Excel. Tente novamente.', 'erro');
    } finally {
      setExcelLoading(null);
    }
  }

  // ── Toast inline — compartilhado entre todos os estados ──
  const toastEl = toast ? (
    <div style={{
      position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, padding: '10px 20px', borderRadius: 8,
      background: toast.tipo === 'ok' ? '#16a34a' : '#dc2626',
      color: 'white', fontSize: 13, fontWeight: 600,
      fontFamily: "'DM Sans', sans-serif",
      boxShadow: '0 4px 16px rgba(0,0,0,.2)',
      pointerEvents: 'none',
    }}>
      {toast.tipo === 'ok' ? '✓ ' : '✕ '}{toast.msg}
    </div>
  ) : null;

  // ─────────────────────────────────────────────────────────
  // ESTADO: relatório aberto
  // ─────────────────────────────────────────────────────────
  if (relatorioAberto) {
    // Loading
    if (loadingRel || (!detalheRel && !erroRel)) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{RELATORIO_CSS}</style>
          <div className="rpt-action-bar no-print">
            <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
              ← Voltar
            </button>
            <div className="rpt-action-center">
              <span className="rpt-action-title">{relatorioAberto.orcamento.nome}</span>
            </div>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--text-muted)', fontSize: 14, background: 'var(--bg-app)' }}>
            <div style={{
              width: 20, height: 20, border: '2px solid var(--brand-300)',
              borderTopColor: 'var(--brand-600)', borderRadius: '50%',
              animation: 'spin 0.7s linear infinite',
            }} />
            Carregando relatório...
          </div>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      );
    }

    // Erro
    if (erroRel) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{RELATORIO_CSS}</style>
          <div className="rpt-action-bar no-print">
            <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
              ← Voltar
            </button>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, background: 'var(--bg-app)' }}>
            <div style={{ fontSize: 32 }}>⚠</div>
            <div style={{ color: 'var(--red-text)', fontSize: 14 }}>{erroRel}</div>
            <button className="btn btn-ghost btn-sm" onClick={() => verRelatorio(relatorioAberto.orcamento, relatorioAberto.tipo)}>
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }

    // Relatório completo — switch por tipo
    const versaoFormatada = versaoSinapiRel
      ? { mes: versaoSinapiRel.mesReferencia ?? 0, ano: versaoSinapiRel.anoReferencia ?? 0 }
      : null;
    const versaoGoinfraFormatada = versaoGoinfraRel
      ? {
          mes: versaoGoinfraRel.mesReferencia,
          ano: versaoGoinfraRel.anoReferencia,
          tabelaSemDeson: versaoGoinfraRel.tabelaSemDeson,
          tabelaComDeson: versaoGoinfraRel.tabelaComDeson,
        }
      : null;

    const tipoLabels: Record<string, string> = {
      'resumo-capitulo':                'Resumo por Capítulo',
      'curva-abc':                      'Curva ABC do Orçamento',
      'curva-abc-materiais':            'Curva ABC dos Materiais',
      'material-mao-obra':              'Material vs Mão de Obra',
      'composicoes-abertas':            'Composições Abertas',
      'cronograma-fisico-financeiro':   'Cronograma Físico-Financeiro',
      'boletim-medicao':                'Boletim de Medição',
    };

    if (relatorioAberto.tipo === 'resumo-capitulo') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <ResumoPorCapituloView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onRecalcular={() => verRelatorio(relatorioAberto.orcamento, relatorioAberto.tipo)}
            onNotificar={mostrarToast}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'curva-abc') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <CurvaAbcView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onRecalcular={() => verRelatorio(relatorioAberto.orcamento, relatorioAberto.tipo)}
            onNotificar={mostrarToast}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'curva-abc-materiais') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <CurvaAbcMateriaisView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onNotificar={mostrarToast}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'material-mao-obra') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <MaterialVsMaoDeObraView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onNotificar={mostrarToast}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'composicoes-abertas') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <ComposicoesAbertasView
            orc={detalheRel!}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
            excelLoading={!!excelLoading}
            onNotificar={mostrarToast}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'cronograma-fisico-financeiro') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <CronogramaFisicoFinanceiroView
            orc={detalheRel!}
            tarefas={tarefasCronoRel}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onIrParaCronograma={() => navigate(`/cronograma?orcamentoId=${detalheRel!.id}`)}
            onNotificar={mostrarToast}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo === 'boletim-medicao') {
      if (!medicaoDetalheRel) {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
            <style>{RELATORIO_CSS}</style>
            <div className="rpt-action-bar no-print">
              <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
                ← Voltar
              </button>
              <div className="rpt-action-center">
                <span className="rpt-action-title">Boletim de Medição</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{relatorioAberto.orcamento.nome}</span>
              </div>
            </div>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--bg-app)' }}>
              <div style={{ maxWidth: 460, background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 12, padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <div style={{ fontSize: 34 }}>📏</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>Nenhuma medição registrada</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Este orçamento ainda não possui medições cadastradas. Crie a 1ª Medição na tela de Medições para emitir o boletim oficial.
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate(`/medicoes?orcamentoId=${relatorioAberto.orcamento.id}`)}
                >
                  Ir para Medições →
                </button>
              </div>
            </div>
          </div>
        );
      }

      const seletorMedicao = medicoesRel.length > 1 ? (
        <select
          value={medicaoDetalheRel.medicao.id}
          disabled={loadingMedicaoTroca}
          onChange={e => trocarMedicaoRelatorio(e.target.value)}
          style={{
            padding: '4px 8px',
            borderRadius: 6,
            border: '1px solid var(--input-border)',
            fontSize: 12,
            color: 'var(--input-text)',
            background: 'var(--input-bg)',
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          {medicoesRel.map(m => (
            <option key={m.id} value={m.id}>
              {`${m.numero}ª Medição — ${m.status === 'FECHADA' ? 'Fechada' : 'Aberta'}`}
            </option>
          ))}
        </select>
      ) : undefined;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{PAGE_CSS}</style>
          {toastEl}
          <BoletimMedicaoView
            detalhe={medicaoDetalheRel}
            versaoSinapi={versaoFormatada}
            versaoGoinfra={versaoGoinfraFormatada}
            empresa={empresaPerfil}
            onVoltar={voltarParaLista}
            onNotificar={mostrarToast}
            seletorExtra={seletorMedicao}
          />
        </div>
      );
    }

    if (relatorioAberto.tipo !== 'analitico') {
      const tipoLabel = tipoLabels[relatorioAberto.tipo] ?? relatorioAberto.tipo;
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
          <style>{RELATORIO_CSS}</style>
          <div className="rpt-action-bar no-print">
            <button className="btn btn-ghost btn-sm" onClick={voltarParaLista} style={{ padding: '4px 10px' }}>
              ← Voltar
            </button>
            <div className="rpt-action-center">
              <span className="rpt-action-title">{relatorioAberto.orcamento.nome}</span>
              {relatorioAberto.orcamento.numeroOrcamento && (
                <span className="rpt-action-numero">{relatorioAberto.orcamento.numeroOrcamento}</span>
              )}
            </div>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, fontSize: 14, background: 'var(--bg-app)' }}>
            <div style={{ fontSize: 40 }}>🚧</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-secondary)' }}>{tipoLabel}</div>
            <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>Relatório em construção</div>
          </div>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
        <style>{PAGE_CSS}</style>
        {toastEl}
        <RelatorioAnaliticoView
          orc={detalheRel!}
          versaoSinapi={versaoFormatada}
          versaoGoinfra={versaoGoinfraFormatada}
          empresa={empresaPerfil}
          onVoltar={voltarParaLista}
          onExportarExcel={() => exportarExcel(relatorioAberto.orcamento)}
          excelLoading={!!excelLoading}
          onNotificar={mostrarToast}
        />
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────
  // ESTADO: lista de orçamentos
  // ─────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{PAGE_CSS}</style>
      {toastEl}

      {/* ── Modal: Outros Relatórios ── */}
      {modalOutrosRels && (
        <div className="modal-overlay" onClick={() => setModalOutrosRels(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-header-info">
                <div className="modal-header-titulo">Relatórios Disponíveis</div>
                <div className="modal-header-nome">
                  <span>{modalOutrosRels.nome}</span>
                  {modalOutrosRels.numeroOrcamento && (
                    <span className="rel-numero">{modalOutrosRels.numeroOrcamento}</span>
                  )}
                </div>
              </div>
              <button className="modal-close" onClick={() => setModalOutrosRels(null)}>✕</button>
            </div>
            <div className="modal-body">
              {([
                { icon: '📋', nome: 'Resumo por Capítulo',      desc: 'Visão geral dos capítulos com valores e participação percentual', tipo: 'resumo-capitulo' },
                { icon: '📊', nome: 'Curva ABC do Orçamento',   desc: 'Itens ordenados por valor com classificação A, B e C',            tipo: 'curva-abc' },
                { icon: '📦', nome: 'Curva ABC dos Materiais',  desc: 'Ranking dos insumos de material por impacto no custo',            tipo: 'curva-abc-materiais' },
                { icon: '⚖️', nome: 'Material vs Mão de Obra', desc: 'Separação de custos por categoria por capítulo',                  tipo: 'material-mao-obra' },
                { icon: '🔍', nome: 'Composições Abertas',          desc: 'Detalhamento analítico completo de cada item',                                     tipo: 'composicoes-abertas' },
                { icon: '📅', nome: 'Cronograma Físico-Financeiro', desc: 'Desembolso mensal por capítulo, totais acumulados e Curva S (A4 / A3 / A2 retrato)',        tipo: 'cronograma-fisico-financeiro' },
                { icon: '📏', nome: 'Boletim de Medição',           desc: 'Previsto × realizado, acumulado anterior, valor a receber e saldo (A4 paisagem)', tipo: 'boletim-medicao' },
              ] as { icon: string; nome: string; desc: string; tipo: string }[]).map(rel => (
                <div key={rel.tipo} className="modal-card">
                  <span className="modal-card-icon">{rel.icon}</span>
                  <div className="modal-card-info">
                    <div className="modal-card-nome">{rel.nome}</div>
                    <div className="modal-card-desc">{rel.desc}</div>
                  </div>
                  <button
                    className="modal-btn-gerar"
                    onClick={() => abrirRelatorio(modalOutrosRels, rel.tipo)}
                  >
                    Gerar →
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Relatórios</div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {!isLoading && `${orcamentos.length} orçamento${orcamentos.length !== 1 ? 's' : ''}`}
        </div>
      </div>

      {/* ── Aviso sutil para personalizar perfil (somente tela) ── */}
      {!isLoadingPerfil && perfilProfissionalIncompleto(empresaPerfil) && (
        <div className="rel-perfil-banner no-print">
          <span>
            Personalize os relatórios com sua logo, CNPJ/CPF e CREA/CAU em <strong>Minha Conta</strong>.
          </span>
          <button
            type="button"
            className="rel-perfil-banner-link"
            onClick={() => navigate('/minha-conta')}
          >
            Ir para Minha Conta
          </button>
        </div>
      )}

      {/* ── Barra de busca ── */}
      <div style={{
        background: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border-color)',
        padding: '12px 24px',
        flexShrink: 0,
      }}>
        <input
          type="text"
          className="rel-search-input"
          placeholder="Buscar por Nº, nome ou cliente..."
          value={buscaInput}
          onChange={e => setBuscaInput(e.target.value)}
        />
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 24px 24px', background: 'var(--bg-app)' }}>

        {/* Loading skeleton */}
        {isLoading && (
          <div className="skeleton-wrap" style={{ paddingTop: 24 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="skeleton-row" key={i}>
                <div className="skel" style={{ width: 90 }} />
                <div className="skel" style={{ flex: 1 }} />
                <div className="skel" style={{ width: 120 }} />
                <div className="skel" style={{ width: 80 }} />
                <div className="skel" style={{ width: 100 }} />
              </div>
            ))}
          </div>
        )}

        {/* Erro */}
        {isError && (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--red-text)', fontSize: 14 }}>
            Erro ao carregar orçamentos. Verifique se o servidor está rodando.
          </div>
        )}

        {/* Vazio */}
        {!isLoading && !isError && orcamentos.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 300, gap: 12 }}>
            <div style={{ fontSize: 40 }}>◻</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-secondary)' }}>
              {buscaDebounced ? 'Nenhum orçamento encontrado' : 'Nenhum orçamento cadastrado'}
            </div>
          </div>
        )}

        {/* Tabela */}
        {!isLoading && !isError && orcamentos.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 13, background: 'var(--bg-surface)', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-color)' }}>
            <thead>
              <tr style={{ background: 'var(--bg-subtle)', borderBottom: '2px solid var(--border-color)' }}>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap', width: 110 }}>
                  Nº Orça.
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Nome
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Cliente
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                  Data Mod.
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                  Total com BDI
                </th>
              </tr>
            </thead>
            <tbody>
              {orcamentos.map(orc => (
                <Fragment key={orc.id}>
                  {/* Linha de dados */}
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '11px 12px' }}>
                      <span className="rel-numero">{orc.numeroOrcamento ?? '—'}</span>
                    </td>
                    <td style={{ padding: '11px 12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {orc.nome}
                    </td>
                    <td style={{ padding: '11px 12px', color: 'var(--text-secondary)' }}>
                      {orc.cliente?.nome ?? <span style={{ color: 'var(--text-faint)' }}>—</span>}
                    </td>
                    <td style={{ padding: '11px 12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {fmtData(orc.updatedAt)}
                    </td>
                    <td style={{
                      padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap',
                      fontFamily: "'DM Mono', monospace", fontWeight: 600,
                      color: (orc.totalComBdi ?? orc.totalSemBdi) ? 'var(--text-primary)' : 'var(--text-faint)',
                    }}>
                      {fmtBRL(orc.totalComBdi ?? orc.totalSemBdi)}
                    </td>
                  </tr>

                  {/* Faixa de ações */}
                  <tr>
                    <td colSpan={5} style={{ padding: 0 }}>
                      <div className="rel-acoes-faixa">
                        <button className="rel-btn-acao" onClick={() => verRelatorio(orc, 'analitico')}>
                          👁 Ver Relatório
                        </button>
                        <button
                          className="rel-btn-acao"
                          onClick={() => exportarExcel(orc)}
                          disabled={!!excelLoading}
                          style={{ opacity: excelLoading === orc.id ? 0.6 : 1, cursor: excelLoading ? 'wait' : 'pointer' }}
                        >
                          {excelLoading === orc.id ? '⏳ Gerando...' : '📊 Exportar Excel'}
                        </button>
                        <button className="rel-btn-acao" onClick={() => verRelatorio(orc, 'analitico', true)}>
                          📄 Exportar PDF
                        </button>
                        <button className="rel-btn-acao outros" onClick={() => setModalOutrosRels(orc)}>
                          📋 Outros Relatórios
                        </button>
                      </div>
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
