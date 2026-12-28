// src/pages/MedicoesPage.tsx
// Módulo Boletim de Medição de Obra (Previsto × Realizado) — Etapa 8 (v1.2.0)

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  orcamentosApi,
  medicoesApi,
  sinapiApi,
  type Orcamento,
  type MedicaoDetalheResponse,
  type MedicaoItemDetalhe,
} from '../lib/api';
import { useEmpresaPerfil } from '../hooks/useEmpresaPerfil';
import BoletimMedicaoView from '../components/medicoes/BoletimMedicaoView';
import { exportarBoletimMedicaoExcel } from '../components/medicoes/medicaoExcel';

// ─── Helpers locais ──────────────────────────────────────────────────────────

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function round4(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

function fmtBRL(v: number | null | undefined): string {
  if (v == null || Number.isNaN(Number(v))) return 'R$ 0,00';
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtPct(v: number, casas = 1): string {
  return `${v.toFixed(casas).replace('.', ',')}%`;
}

function fmtDataCurta(iso: string): string {
  const s = iso.slice(0, 10);
  const [ano, mes, dia] = s.split('-');
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano.slice(-2)}`;
}

function fmtInputQtd(v: number): string {
  if (!v) return '';
  return String(round4(v)).replace('.', ',');
}

function fmtInputPct(v: number): string {
  if (!v) return '';
  return String(round2(v)).replace('.', ',');
}

function parseInputNum(texto: string): number {
  const limpo = texto.trim().replace(/\s+/g, '');
  if (!limpo) return 0;
  // Se contém vírgula, assume formato pt-BR (ponto como milhar opcional, vírgula decimal)
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  const n = Number(normalizado);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function dataHojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function somarDiasIso(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

interface EdicaoItem {
  qtdText: string;
  pctText: string;
  qtdNum: number;
  pctNum: number;
}

interface ToastMsg {
  id: number;
  msg: string;
  tipo: 'success' | 'error' | 'info';
}

export default function MedicoesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { empresa: empresaPerfil } = useEmpresaPerfil();

  const orcIdUrl = searchParams.get('orcamentoId') || '';

  const [orcamentoId, setOrcamentoId] = useState<string>(orcIdUrl);
  const [medicaoId, setMedicaoId] = useState<string>('');
  const [capitulosFechados, setCapitulosFechados] = useState<Set<string>>(new Set());

  // Estado de edição em lote dos itens da medição aberta
  const [edicoes, setEdicoes] = useState<Record<string, EdicaoItem>>({});
  const [dirty, setDirty] = useState(false);
  const [observacoesDraft, setObservacoesDraft] = useState('');
  const [permitirAditivo, setPermitirAditivo] = useState(false);

  // Filtros da planilha
  const [buscaItem, setBuscaItem] = useState('');
  const [somenteMedidos, setSomenteMedidos] = useState(false);

  // Modais e pré-visualização PDF
  const [modalNovaOpen, setModalNovaOpen] = useState(false);
  const [modalFecharOpen, setModalFecharOpen] = useState(false);
  const [modalExcluirOpen, setModalExcluirOpen] = useState(false);
  const [previewPdf, setPreviewPdf] = useState(false);

  // Campos do modal Nova Medição
  const [novaDescricao, setNovaDescricao] = useState('');
  const [novaDataInicio, setNovaDataInicio] = useState(dataHojeIso());
  const [novaDataFim, setNovaDataFim] = useState(somarDiasIso(dataHojeIso(), 15));
  const [novaObs, setNovaObs] = useState('');

  // Opção do modal Fechar Medição
  const [sincronizarCronograma, setSincronizarCronograma] = useState(true);

  // Flags de ação e toasts
  const [salvando, setSalvando] = useState(false);
  const [criando, setCriando] = useState(false);
  const [fechando, setFechando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  function addToast(msg: string, tipo: 'success' | 'error' | 'info' = 'info') {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts(prev => [...prev, { id, msg, tipo }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3800);
  }

  // Lista de orçamentos
  const { data: orcResp, isLoading: loadingOrcs } = useQuery({
    queryKey: ['orcamentos'],
    queryFn: () => orcamentosApi.listar(),
  });
  const orcamentos: Orcamento[] = orcResp?.data ?? [];

  // Versão SINAPI ativa (para cabeçalho do PDF/Excel)
  const { data: versaoSinapiResp } = useQuery({
    queryKey: ['sinapi', 'versao-ativa'],
    queryFn: () => sinapiApi.versaoAtiva(),
    staleTime: 60_000,
  });
  const versaoSinapi =
    versaoSinapiResp &&
    versaoSinapiResp.mesReferencia != null &&
    versaoSinapiResp.anoReferencia != null
      ? { mes: versaoSinapiResp.mesReferencia, ano: versaoSinapiResp.anoReferencia }
      : null;

  // Seleciona orçamento inicial (URL > EM_OBRA > APROVADO > primeiro)
  useEffect(() => {
    if (orcamentos.length === 0) return;
    if (orcIdUrl && orcamentos.some(o => o.id === orcIdUrl)) {
      if (orcamentoId !== orcIdUrl) setOrcamentoId(orcIdUrl);
      return;
    }
    if (!orcamentoId || !orcamentos.some(o => o.id === orcamentoId)) {
      const preferido =
        orcamentos.find(o => o.status === 'EM_OBRA') ||
        orcamentos.find(o => o.status === 'APROVADO') ||
        orcamentos[0];
      setOrcamentoId(preferido.id);
    }
  }, [orcamentos, orcIdUrl, orcamentoId]);

  // Medições do orçamento selecionado
  const {
    data: listaResp,
    isLoading: loadingLista,
    refetch: refetchLista,
  } = useQuery({
    queryKey: ['medicoes', 'orcamento', orcamentoId],
    queryFn: () => medicoesApi.listarPorOrcamento(orcamentoId),
    enabled: Boolean(orcamentoId),
  });
  const medicoes = listaResp?.medicoes ?? [];
  const resumoOrc = listaResp?.resumo;

  // Seleciona automaticamente a medição aberta ou a última
  useEffect(() => {
    if (!orcamentoId || loadingLista) return;
    if (medicoes.length === 0) {
      if (medicaoId) setMedicaoId('');
      return;
    }
    if (!medicaoId || !medicoes.some(m => m.id === medicaoId)) {
      const aberta = medicoes.find(m => m.status === 'ABERTA');
      const alvo = aberta ?? medicoes[medicoes.length - 1];
      setMedicaoId(alvo.id);
    }
  }, [orcamentoId, loadingLista, medicoes, medicaoId]);

  // Detalhe da medição ativa
  const {
    data: detalhe,
    isLoading: loadingDetalhe,
    refetch: refetchDetalhe,
  } = useQuery({
    queryKey: ['medicoes', 'detalhe', medicaoId],
    queryFn: () => medicoesApi.buscarPorId(medicaoId),
    enabled: Boolean(medicaoId),
  });

  // Inicializa o mapa de edições quando carrega/troca de medição
  useEffect(() => {
    if (!detalhe) {
      setEdicoes({});
      setDirty(false);
      setObservacoesDraft('');
      setPermitirAditivo(false);
      return;
    }
    const novoMapa: Record<string, EdicaoItem> = {};
    for (const cap of detalhe.capitulos) {
      for (const it of cap.itens) {
        novoMapa[it.orcamentoItemId] = {
          qtdText: fmtInputQtd(it.quantidadeMedida),
          pctText: fmtInputPct(it.percentualMedido),
          qtdNum: it.quantidadeMedida,
          pctNum: it.percentualMedido,
        };
      }
    }
    setEdicoes(novoMapa);
    setDirty(false);
    setObservacoesDraft(detalhe.medicao.observacoes ?? '');
    setPermitirAditivo(detalhe.possuiAditivo);
    setCapitulosFechados(new Set());
  }, [detalhe]);

  function handleTrocarOrcamento(novoId: string) {
    setOrcamentoId(novoId);
    setMedicaoId('');
    setPreviewPdf(false);
    setBuscaItem('');
    setSomenteMedidos(false);
    const params = new URLSearchParams(searchParams);
    if (novoId) params.set('orcamentoId', novoId);
    else params.delete('orcamentoId');
    setSearchParams(params, { replace: true });
  }

  function handleAbrirModalNova() {
    const proximo = resumoOrc?.proximoNumero ?? 1;
    const hoje = dataHojeIso();
    setNovaDescricao(`${proximo}ª Medição`);
    setNovaDataInicio(hoje);
    setNovaDataFim(somarDiasIso(hoje, 15));
    setNovaObs('');
    setModalNovaOpen(true);
  }

  async function handleCriarMedicao() {
    if (!orcamentoId) return;
    if (!novaDataInicio || !novaDataFim) {
      addToast('Informe as datas de início e fim.', 'error');
      return;
    }
    if (novaDataFim < novaDataInicio) {
      addToast('A data final deve ser igual ou posterior à data inicial.', 'error');
      return;
    }

    setCriando(true);
    try {
      const criada = await medicoesApi.criar({
        orcamentoId,
        descricao: novaDescricao.trim() || undefined,
        dataInicio: novaDataInicio,
        dataFim: novaDataFim,
        observacoes: novaObs.trim() || null,
      });
      setModalNovaOpen(false);
      await refetchLista();
      setMedicaoId(criada.id);
      addToast(`${criada.numero}ª Medição criada com sucesso!`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Erro ao criar medição.', 'error');
    } finally {
      setCriando(false);
    }
  }

  function handleEditarQtd(it: MedicaoItemDetalhe, texto: string) {
    const qtdNum = parseInputNum(texto);
    const pctNum = it.quantidadeOrcada > 0 ? round4((qtdNum / it.quantidadeOrcada) * 100) : 0;
    setEdicoes(prev => ({
      ...prev,
      [it.orcamentoItemId]: {
        qtdText: texto,
        pctText: qtdNum > 0 ? String(round2(pctNum)).replace('.', ',') : '',
        qtdNum,
        pctNum,
      },
    }));
    setDirty(true);
  }

  function handleEditarPct(it: MedicaoItemDetalhe, texto: string) {
    const pctNum = parseInputNum(texto);
    const qtdNum = it.quantidadeOrcada > 0 ? round4((pctNum / 100) * it.quantidadeOrcada) : 0;
    setEdicoes(prev => ({
      ...prev,
      [it.orcamentoItemId]: {
        qtdText: qtdNum > 0 ? String(round4(qtdNum)).replace('.', ',') : '',
        pctText: texto,
        qtdNum,
        pctNum,
      },
    }));
    setDirty(true);
  }

  function handlePreencherSaldo100(it: MedicaoItemDetalhe) {
    const saldoQtd = round4(Math.max(0, it.quantidadeOrcada - it.acumuladoAnteriorQtd));
    const pctNum = it.quantidadeOrcada > 0 ? round4((saldoQtd / it.quantidadeOrcada) * 100) : 0;
    setEdicoes(prev => ({
      ...prev,
      [it.orcamentoItemId]: {
        qtdText: fmtInputQtd(saldoQtd),
        pctText: fmtInputPct(pctNum),
        qtdNum: saldoQtd,
        pctNum,
      },
    }));
    setDirty(true);
  }

  // Recalcula valores e totais em tempo real com base no estado local de edição
  const calculoVivo = useMemo(() => {
    if (!detalhe) return null;

    let medidoAtualSemBdi = 0;
    let medidoAtualValor = 0;
    let totalItensMedidos = 0;
    let temExcedente = false;
    let qtdExcedentes = 0;

    const capitulosCalculados = detalhe.capitulos.map(cap => {
      let capAtualSemBdi = 0;
      let capAtualValor = 0;

      const itens = cap.itens.map(it => {
        const ed = edicoes[it.orcamentoItemId];
        const qtdMedida = ed ? ed.qtdNum : it.quantidadeMedida;
        const pctMedido = ed ? ed.pctNum : it.percentualMedido;
        const valorMedidoSemBdi = round2(qtdMedida * it.precoUnitarioSemBdi);
        const valorMedido = round2(qtdMedida * it.precoUnitarioComBdi);
        const acumTotalQtd = round4(it.acumuladoAnteriorQtd + qtdMedida);
        const acumTotalPct = it.quantidadeOrcada > 0
          ? round4((acumTotalQtd / it.quantidadeOrcada) * 100)
          : 0;
        const acumTotalValor = round2(it.acumuladoAnteriorValor + valorMedido);
        const saldoQtd = round4(Math.max(0, it.quantidadeOrcada - acumTotalQtd));
        const saldoValor = round2(Math.max(0, it.valorOrcadoComBdi - acumTotalValor));
        const saldoPct = it.quantidadeOrcada > 0
          ? round4(Math.max(0, 100 - acumTotalPct))
          : 0;
        const excedeOrcado = it.quantidadeOrcada > 0 && acumTotalQtd > it.quantidadeOrcada + 1e-4;

        if (excedeOrcado) {
          temExcedente = true;
          qtdExcedentes++;
        }
        if (qtdMedida > 0) totalItensMedidos++;

        capAtualSemBdi += valorMedidoSemBdi;
        capAtualValor += valorMedido;

        return {
          ...it,
          quantidadeMedida: qtdMedida,
          percentualMedido: pctMedido,
          valorMedidoSemBdi,
          valorMedido,
          acumuladoTotalQtd: acumTotalQtd,
          acumuladoTotalPct: acumTotalPct,
          acumuladoTotalValor: acumTotalValor,
          saldoQtd,
          saldoValor,
          saldoPct,
          excedeOrcado,
        };
      });

      capAtualSemBdi = round2(capAtualSemBdi);
      capAtualValor = round2(capAtualValor);
      const capAcumTotalValor = round2(cap.acumuladoAnteriorValor + capAtualValor);
      const capSaldoValor = round2(Math.max(0, cap.valorOrcadoComBdi - capAcumTotalValor));

      medidoAtualSemBdi += capAtualSemBdi;
      medidoAtualValor += capAtualValor;

      return {
        ...cap,
        medidoAtualSemBdi: capAtualSemBdi,
        medidoAtualValor: capAtualValor,
        medidoAtualPct: cap.valorOrcadoComBdi > 0 ? round4((capAtualValor / cap.valorOrcadoComBdi) * 100) : 0,
        acumuladoTotalValor: capAcumTotalValor,
        acumuladoTotalPct: cap.valorOrcadoComBdi > 0 ? round4((capAcumTotalValor / cap.valorOrcadoComBdi) * 100) : 0,
        saldoValor: capSaldoValor,
        saldoPct: cap.valorOrcadoComBdi > 0 ? round4(Math.max(0, (capSaldoValor / cap.valorOrcadoComBdi) * 100)) : 0,
        itens,
      };
    });

    medidoAtualSemBdi = round2(medidoAtualSemBdi);
    medidoAtualValor = round2(medidoAtualValor);
    const totalOrc = detalhe.resumo.valorTotalOrcado;
    const antValor = detalhe.resumo.acumuladoAnteriorValor;
    const acumTotalValor = round2(antValor + medidoAtualValor);
    const saldoValor = round2(Math.max(0, totalOrc - acumTotalValor));

    return {
      resumo: {
        ...detalhe.resumo,
        medidoAtualSemBdi,
        medidoAtualBdiValor: round2(medidoAtualValor - medidoAtualSemBdi),
        medidoAtualValor,
        medidoAtualPct: totalOrc > 0 ? round4((medidoAtualValor / totalOrc) * 100) : 0,
        acumuladoTotalValor: acumTotalValor,
        acumuladoTotalPct: totalOrc > 0 ? round4((acumTotalValor / totalOrc) * 100) : 0,
        saldoValor,
        saldoPct: totalOrc > 0 ? round4(Math.max(0, (saldoValor / totalOrc) * 100)) : 0,
        totalItensMedidos,
      },
      capitulos: capitulosCalculados,
      temExcedente,
      qtdExcedentes,
    };
  }, [detalhe, edicoes]);

  // Filtro visual de capítulos e itens
  const capitulosFiltrados = useMemo(() => {
    if (!calculoVivo) return [];
    const termo = buscaItem.trim().toLowerCase();
    return calculoVivo.capitulos
      .map(cap => {
        const itens = cap.itens.filter(it => {
          if (somenteMedidos && it.quantidadeMedida <= 0) return false;
          if (termo) {
            const hay = `${it.codigo} ${it.descricao} ${cap.descricao}`.toLowerCase();
            if (!hay.includes(termo)) return false;
          }
          return true;
        });
        return { ...cap, itens };
      })
      .filter(cap => cap.itens.length > 0);
  }, [calculoVivo, buscaItem, somenteMedidos]);

  async function salvarRascunho(silencioso = false): Promise<MedicaoDetalheResponse | null> {
    if (!detalhe || detalhe.medicao.status !== 'ABERTA') return detalhe ?? null;

    if (calculoVivo?.temExcedente && !permitirAditivo) {
      addToast(
        'Há itens excedendo 100% do orçado. Ajuste os valores ou ative "Permitir aditivo".',
        'error',
      );
      return null;
    }

    const itensPayload: Array<{ orcamentoItemId: string; quantidadeMedida: number }> = [];
    for (const cap of detalhe.capitulos) {
      for (const it of cap.itens) {
        const ed = edicoes[it.orcamentoItemId];
        if (!ed) continue;
        // Envia itens alterados ou com quantidade > 0 para consistência
        if (ed.qtdNum !== it.quantidadeMedida || it.quantidadeMedida > 0 || ed.qtdNum > 0) {
          itensPayload.push({
            orcamentoItemId: it.orcamentoItemId,
            quantidadeMedida: ed.qtdNum,
          });
        }
      }
    }

    setSalvando(true);
    try {
      const atualizado = await medicoesApi.salvarItens(detalhe.medicao.id, {
        itens: itensPayload,
        permitirAditivo,
        observacoes: observacoesDraft.trim() || null,
      });
      queryClient.setQueryData(['medicoes', 'detalhe', detalhe.medicao.id], atualizado);
      await refetchLista();
      setDirty(false);
      if (!silencioso) {
        addToast('Rascunho da medição salvo com sucesso!', 'success');
      }
      return atualizado;
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Erro ao salvar rascunho.', 'error');
      return null;
    } finally {
      setSalvando(false);
    }
  }

  async function handleAbrirPreviewPdf() {
    if (!detalhe) return;
    if (detalhe.medicao.status === 'ABERTA' && dirty) {
      const salvo = await salvarRascunho(true);
      if (!salvo) return;
      addToast('Rascunho salvo antes de gerar o boletim.', 'info');
    }
    setPreviewPdf(true);
  }

  async function handleExportarExcel() {
    if (!detalhe || !calculoVivo) return;
    const sinapiStr = versaoSinapi
      ? `${String(versaoSinapi.mes).padStart(2, '0')}/${versaoSinapi.ano}`
      : '—';
    try {
      const payloadExport: MedicaoDetalheResponse = {
        ...detalhe,
        resumo: calculoVivo.resumo,
        capitulos: calculoVivo.capitulos,
        possuiAditivo: calculoVivo.temExcedente,
      };
      exportarBoletimMedicaoExcel(payloadExport, sinapiStr, empresaPerfil);
      addToast('Excel do Boletim de Medição gerado!', 'success');
    } catch {
      addToast('Erro ao gerar o Excel do Boletim de Medição.', 'error');
    }
  }

  async function handleConfirmarFechar() {
    if (!detalhe) return;
    setFechando(true);
    try {
      if (dirty) {
        const salvo = await salvarRascunho(true);
        if (!salvo) {
          setFechando(false);
          return;
        }
      }
      const res = await medicoesApi.fechar(detalhe.medicao.id, {
        sincronizarCronograma: detalhe.temCronograma ? sincronizarCronograma : false,
        observacoes: observacoesDraft.trim() || null,
      });
      setModalFecharOpen(false);
      await Promise.all([
        refetchLista(),
        refetchDetalhe(),
        queryClient.invalidateQueries({ queryKey: ['cronograma', orcamentoId] }),
      ]);
      const extraCrono =
        res.cronogramaSincronizado.tarefasAtualizadas > 0
          ? ` Cronograma atualizado (${res.cronogramaSincronizado.tarefasAtualizadas} tarefa(s)).`
          : '';
      addToast(`${detalhe.medicao.numero}ª Medição fechada!${extraCrono}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Erro ao fechar medição.', 'error');
    } finally {
      setFechando(false);
    }
  }

  async function handleConfirmarExcluir() {
    if (!detalhe) return;
    setExcluindo(true);
    try {
      await medicoesApi.excluir(detalhe.medicao.id);
      setModalExcluirOpen(false);
      setMedicaoId('');
      await refetchLista();
      addToast(`${detalhe.medicao.numero}ª Medição excluída.`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Erro ao excluir medição.', 'error');
    } finally {
      setExcluindo(false);
    }
  }

  function toggleCapitulo(capId: string) {
    setCapitulosFechados(prev => {
      const next = new Set(prev);
      if (next.has(capId)) next.delete(capId);
      else next.add(capId);
      return next;
    });
  }

  // Modo pré-visualização PDF (A4 paisagem clean white-label)
  if (previewPdf && detalhe) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
        <BoletimMedicaoView
          detalhe={detalhe}
          versaoSinapi={versaoSinapi}
          empresa={empresaPerfil}
          onVoltar={() => setPreviewPdf(false)}
          onNotificar={(msg, tipo) => addToast(msg, tipo === 'ok' ? 'success' : 'error')}
        />
      </div>
    );
  }

  const aberta = detalhe?.medicao.status === 'ABERTA';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{PAGE_CSS}</style>

      {/* Toasts */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.tipo}`}>
            <span className="toast-icon">{t.tipo === 'success' ? '✓' : t.tipo === 'error' ? '✕' : 'ℹ'}</span>
            <span>{t.msg}</span>
          </div>
        ))}
      </div>

      {/* Topbar */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Medições de Obra</div>
          <select
            className="med-select-orc"
            value={orcamentoId}
            onChange={e => handleTrocarOrcamento(e.target.value)}
            disabled={loadingOrcs || orcamentos.length === 0}
          >
            {orcamentos.length === 0 && <option value="">Nenhum orçamento disponível</option>}
            {orcamentos.map(o => (
              <option key={o.id} value={o.id}>
                {o.numeroOrcamento ? `${o.numeroOrcamento} — ` : ''}{o.nome}
                {o.status === 'EM_OBRA' ? ' [Em Obra]' : o.status === 'APROVADO' ? ' [Aprovado]' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="topbar-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={handleAbrirModalNova}
            disabled={!orcamentoId || Boolean(resumoOrc?.temMedicaoAberta)}
            title={
              resumoOrc?.temMedicaoAberta
                ? 'Feche a medição aberta antes de iniciar uma nova'
                : 'Criar uma nova medição para este orçamento'
            }
          >
            + Nova Medição
          </button>
        </div>
      </div>

      {/* Conteúdo principal */}
      <div className="med-body">
        {loadingOrcs ? (
          <div className="med-empty">Carregando orçamentos…</div>
        ) : orcamentos.length === 0 ? (
          <div className="med-empty-card">
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>Nenhum orçamento cadastrado</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Crie um orçamento com capítulos e itens para iniciar o controle de medições da obra.
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => navigate('/orcamentos')}>
              Ir para Orçamentos →
            </button>
          </div>
        ) : (
          <>
            {/* Faixa de Medições do Orçamento */}
            <div className="med-strip-wrap">
              {loadingLista ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Carregando medições…</div>
              ) : medicoes.length === 0 ? (
                <div className="med-empty-strip">
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Nenhuma medição registrada para esta obra
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Crie a 1ª Medição para lançar os serviços executados e emitir o Boletim em PDF ou Excel.
                    </div>
                  </div>
                  <button className="btn btn-primary btn-sm" onClick={handleAbrirModalNova}>
                    + Nova Medição
                  </button>
                </div>
              ) : (
                <div className="med-pills">
                  {medicoes.map(m => {
                    const ativa = m.id === medicaoId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`med-pill ${ativa ? 'active' : ''}`}
                        onClick={() => {
                          if (dirty && m.id !== medicaoId) {
                            const confirmar = window.confirm(
                              'Você tem alterações não salvas na medição atual. Trocar mesmo assim?',
                            );
                            if (!confirmar) return;
                          }
                          setMedicaoId(m.id);
                        }}
                      >
                        <div className="med-pill-top">
                          <span className="med-pill-num">{m.numero}ª Medição</span>
                          <span className={`med-pill-status ${m.status === 'ABERTA' ? 'aberta' : 'fechada'}`}>
                            {m.status === 'ABERTA' ? 'Aberta' : 'Fechada'}
                          </span>
                        </div>
                        <div className="med-pill-desc">{m.descricao}</div>
                        <div className="med-pill-meta">
                          <span>{fmtDataCurta(m.dataInicio)} – {fmtDataCurta(m.dataFim)}</span>
                          <span className="med-pill-val">{fmtBRL(m.valorTotalMedido)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Detalhe da Medição Selecionada */}
            {medicaoId && loadingDetalhe && (
              <div className="med-empty">Carregando planilha de medição…</div>
            )}

            {detalhe && calculoVivo && (
              <>
                {/* 4 KPIs */}
                <div className="med-kpis">
                  <div className="med-kpi">
                    <div className="med-kpi-label">Valor Total Orçado</div>
                    <div className="med-kpi-value">{fmtBRL(calculoVivo.resumo.valorTotalOrcado)}</div>
                    <div className="med-kpi-sub">
                      Custo direto {fmtBRL(calculoVivo.resumo.valorTotalOrcadoSemBdi)} · BDI {fmtPct(calculoVivo.resumo.bdiPercentual, 2)}
                    </div>
                  </div>
                  <div className="med-kpi">
                    <div className="med-kpi-label">Acumulado Anterior</div>
                    <div className="med-kpi-value">{fmtBRL(calculoVivo.resumo.acumuladoAnteriorValor)}</div>
                    <div className="med-kpi-sub">
                      {fmtPct(calculoVivo.resumo.acumuladoAnteriorPct, 2)} executado antes desta
                    </div>
                  </div>
                  <div className="med-kpi med-kpi-highlight">
                    <div className="med-kpi-label">Medido nesta Medição</div>
                    <div className="med-kpi-value brand">{fmtBRL(calculoVivo.resumo.medidoAtualValor)}</div>
                    <div className="med-kpi-sub">
                      {fmtPct(calculoVivo.resumo.medidoAtualPct, 2)} · {calculoVivo.resumo.totalItensMedidos} item(ns) medido(s)
                    </div>
                  </div>
                  <div className="med-kpi">
                    <div className="med-kpi-label">Saldo a Executar</div>
                    <div className="med-kpi-value">{fmtBRL(calculoVivo.resumo.saldoValor)}</div>
                    <div className="med-kpi-sub">
                      {fmtPct(calculoVivo.resumo.saldoPct, 2)} restante · Acum. {fmtPct(calculoVivo.resumo.acumuladoTotalPct, 2)}
                    </div>
                  </div>
                </div>

                {/* Barra de ferramentas da planilha */}
                <div className="med-toolbar">
                  <div className="med-toolbar-left">
                    <input
                      type="text"
                      className="med-search"
                      placeholder="Buscar código ou descrição…"
                      value={buscaItem}
                      onChange={e => setBuscaItem(e.target.value)}
                    />
                    <label className="med-check">
                      <input
                        type="checkbox"
                        checked={somenteMedidos}
                        onChange={e => setSomenteMedidos(e.target.checked)}
                      />
                      Somente itens medidos
                    </label>
                    {aberta && (
                      <label className="med-check">
                        <input
                          type="checkbox"
                          checked={permitirAditivo}
                          onChange={e => setPermitirAditivo(e.target.checked)}
                        />
                        Permitir aditivo (&gt; 100%)
                      </label>
                    )}
                    {dirty && aberta && (
                      <span className="med-dirty-badge">Alterações não salvas</span>
                    )}
                    {calculoVivo.temExcedente && (
                      <span className={permitirAditivo ? 'med-aditivo-ok' : 'med-aditivo-err'}>
                        {calculoVivo.qtdExcedentes} item(ns) acima de 100%
                      </span>
                    )}
                  </div>

                  <div className="med-toolbar-right">
                    {aberta ? (
                      <>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => salvarRascunho(false)}
                          disabled={salvando}
                        >
                          {salvando ? 'Salvando…' : 'Salvar rascunho'}
                        </button>
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => setModalFecharOpen(true)}
                          disabled={salvando || fechando}
                        >
                          Fechar Medição
                        </button>
                        {detalhe.ehUltima && (
                          <button
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--red-text)' }}
                            onClick={() => setModalExcluirOpen(true)}
                          >
                            Excluir
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="med-closed-badge">Histórico fechado (somente leitura)</span>
                    )}
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={handleAbrirPreviewPdf}
                      disabled={salvando}
                    >
                      PDF (Boletim)
                    </button>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={handleExportarExcel}
                    >
                      Excel (.xlsx)
                    </button>
                  </div>
                </div>

                {/* Planilha hierárquica */}
                <div className="med-table-card">
                  <div style={{ overflowX: 'auto' }}>
                    <table className="med-table">
                      <thead>
                        <tr>
                          <th style={{ minWidth: 280 }}>Item</th>
                          <th className="right" style={{ width: 96 }}>Qtd. Orçada</th>
                          <th className="right" style={{ width: 112 }}>Acum. Ant. (%)</th>
                          <th className="right" style={{ width: 132 }}>Medido Agora (Qtd.)</th>
                          <th className="right" style={{ width: 118 }}>Medido Agora (%)</th>
                          <th className="right" style={{ width: 130 }}>Valor a Receber (R$)</th>
                          <th className="right" style={{ width: 120 }}>Saldo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {capitulosFiltrados.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                              Nenhum item encontrado para o filtro aplicado.
                            </td>
                          </tr>
                        ) : (
                          capitulosFiltrados.map(cap => {
                            const fechado = capitulosFechados.has(cap.id);
                            return (
                              <CapituloRows
                                key={cap.id}
                                cap={cap}
                                fechado={fechado}
                                aberta={Boolean(aberta)}
                                permitirAditivo={permitirAditivo}
                                edicoes={edicoes}
                                onToggle={() => toggleCapitulo(cap.id)}
                                onEditarQtd={handleEditarQtd}
                                onEditarPct={handleEditarPct}
                                onPreencher100={handlePreencherSaldo100}
                              />
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Observações da medição */}
                <div className="med-obs-card">
                  <label className="med-obs-label">Observações desta medição</label>
                  <textarea
                    className="med-obs-textarea"
                    rows={2}
                    placeholder="Notas técnicas, ocorrências do período, critérios de aferição…"
                    value={observacoesDraft}
                    disabled={!aberta}
                    onChange={e => {
                      setObservacoesDraft(e.target.value);
                      setDirty(true);
                    }}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Modal: Nova Medição */}
      {modalNovaOpen && (
        <div className="med-modal-overlay" onClick={() => setModalNovaOpen(false)}>
          <div className="med-modal-box" onClick={e => e.stopPropagation()}>
            <div className="med-modal-header">
              <div>
                <div className="med-modal-title">Nova Medição</div>
                <div className="med-modal-sub">
                  {resumoOrc ? `${resumoOrc.proximoNumero}ª Medição do orçamento` : 'Registrar período de medição'}
                </div>
              </div>
              <button className="med-modal-close" onClick={() => setModalNovaOpen(false)}>✕</button>
            </div>
            <div className="med-modal-body">
              <div className="med-field">
                <label>Descrição</label>
                <input
                  type="text"
                  value={novaDescricao}
                  onChange={e => setNovaDescricao(e.target.value)}
                  placeholder="Ex.: 1ª Medição — Fundação e Baldrame"
                />
              </div>
              <div className="med-field-row">
                <div className="med-field">
                  <label>Data Início</label>
                  <input
                    type="date"
                    value={novaDataInicio}
                    onChange={e => setNovaDataInicio(e.target.value)}
                  />
                </div>
                <div className="med-field">
                  <label>Data Fim</label>
                  <input
                    type="date"
                    value={novaDataFim}
                    onChange={e => setNovaDataFim(e.target.value)}
                  />
                </div>
              </div>
              <div className="med-field">
                <label>Observações (opcional)</label>
                <textarea
                  rows={3}
                  value={novaObs}
                  onChange={e => setNovaObs(e.target.value)}
                  placeholder="Critérios de medição, observações de campo…"
                />
              </div>
            </div>
            <div className="med-modal-footer">
              <button className="btn btn-ghost btn-sm" onClick={() => setModalNovaOpen(false)}>
                Cancelar
              </button>
              <button className="btn btn-primary btn-sm" onClick={handleCriarMedicao} disabled={criando}>
                {criando ? 'Criando…' : 'Criar Medição'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Fechar Medição */}
      {modalFecharOpen && detalhe && calculoVivo && (
        <div className="med-modal-overlay" onClick={() => setModalFecharOpen(false)}>
          <div className="med-modal-box" onClick={e => e.stopPropagation()}>
            <div className="med-modal-header">
              <div>
                <div className="med-modal-title">Fechar {detalhe.medicao.numero}ª Medição</div>
                <div className="med-modal-sub">{detalhe.medicao.descricao}</div>
              </div>
              <button className="med-modal-close" onClick={() => setModalFecharOpen(false)}>✕</button>
            </div>
            <div className="med-modal-body">
              <div className="med-fechar-resumo">
                <div>
                  <span>Medido nesta medição</span>
                  <strong>{fmtBRL(calculoVivo.resumo.medidoAtualValor)} ({fmtPct(calculoVivo.resumo.medidoAtualPct, 2)})</strong>
                </div>
                <div>
                  <span>Novo acumulado total</span>
                  <strong>{fmtBRL(calculoVivo.resumo.acumuladoTotalValor)} ({fmtPct(calculoVivo.resumo.acumuladoTotalPct, 2)})</strong>
                </div>
                <div>
                  <span>Saldo após fechamento</span>
                  <strong>{fmtBRL(calculoVivo.resumo.saldoValor)}</strong>
                </div>
              </div>
              <div className="med-aviso-fechar">
                Após fechar, esta medição passa a ser um histórico imutável (somente leitura) e servirá de base de acumulado anterior para a próxima medição.
                {dirty && ' As alterações pendentes serão salvas automaticamente antes do fechamento.'}
              </div>
              {detalhe.temCronograma && (
                <label className="med-check" style={{ marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={sincronizarCronograma}
                    onChange={e => setSincronizarCronograma(e.target.checked)}
                  />
                  Atualizar % concluído no Cronograma automaticamente
                </label>
              )}
            </div>
            <div className="med-modal-footer">
              <button className="btn btn-ghost btn-sm" onClick={() => setModalFecharOpen(false)}>
                Cancelar
              </button>
              <button className="btn btn-primary btn-sm" onClick={handleConfirmarFechar} disabled={fechando}>
                {fechando ? 'Fechando…' : 'Confirmar Fechamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Excluir Medição Aberta */}
      {modalExcluirOpen && detalhe && (
        <div className="med-modal-overlay" onClick={() => setModalExcluirOpen(false)}>
          <div className="med-modal-box" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="med-modal-header">
              <div>
                <div className="med-modal-title">Excluir {detalhe.medicao.numero}ª Medição</div>
                <div className="med-modal-sub">Esta ação não pode ser desfeita</div>
              </div>
              <button className="med-modal-close" onClick={() => setModalExcluirOpen(false)}>✕</button>
            </div>
            <div className="med-modal-body">
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Tem certeza que deseja excluir a medição <strong>{detalhe.medicao.descricao}</strong> e todos os lançamentos salvos nela?
              </p>
            </div>
            <div className="med-modal-footer">
              <button className="btn btn-ghost btn-sm" onClick={() => setModalExcluirOpen(false)}>
                Cancelar
              </button>
              <button
                className="btn btn-sm"
                style={{ background: '#dc2626', color: 'white' }}
                onClick={handleConfirmarExcluir}
                disabled={excluindo}
              >
                {excluindo ? 'Excluindo…' : 'Excluir Medição'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Subcomponente de capítulo + itens ───────────────────────────────────────

function CapituloRows({
  cap,
  fechado,
  aberta,
  permitirAditivo,
  edicoes,
  onToggle,
  onEditarQtd,
  onEditarPct,
  onPreencher100,
}: {
  cap: MedicaoDetalheResponse['capitulos'][number];
  fechado: boolean;
  aberta: boolean;
  permitirAditivo: boolean;
  edicoes: Record<string, EdicaoItem>;
  onToggle: () => void;
  onEditarQtd: (it: MedicaoItemDetalhe, texto: string) => void;
  onEditarPct: (it: MedicaoItemDetalhe, texto: string) => void;
  onPreencher100: (it: MedicaoItemDetalhe) => void;
}) {
  return (
    <>
      <tr className="med-cap-row" onClick={onToggle}>
        <td colSpan={2}>
          <span className="med-cap-toggle">{fechado ? '▸' : '▾'}</span>
          <span className="med-cap-code">{cap.codigo}</span>
          <span className="med-cap-name">{cap.descricao}</span>
        </td>
        <td className="right med-mono">{fmtPct(cap.acumuladoAnteriorPct, 1)}</td>
        <td className="right med-mono" style={{ color: '#64748b' }}>—</td>
        <td className="right med-mono">{fmtPct(cap.medidoAtualPct, 1)}</td>
        <td className="right med-mono med-cap-val">{fmtBRL(cap.medidoAtualValor)}</td>
        <td className="right med-mono">{fmtBRL(cap.saldoValor)}</td>
      </tr>
      {!fechado &&
        cap.itens.map(it => {
          const ed = edicoes[it.orcamentoItemId];
          const saldoAntQtd = Math.max(0, it.quantidadeOrcada - it.acumuladoAnteriorQtd);
          const inputClass = it.excedeOrcado
            ? permitirAditivo
              ? 'med-input warn'
              : 'med-input err'
            : 'med-input';

          return (
            <tr key={it.orcamentoItemId} className="med-item-row">
              <td>
                <div className="med-item-main">
                  <span className="med-item-code">{it.codigo || '—'}</span>
                  <span className="med-item-desc">{it.descricao}</span>
                  {it.unidade && <span className="med-item-unid">{it.unidade}</span>}
                </div>
                {it.excedeOrcado && (
                  <div className="med-item-alert">
                    Aditivo (+{fmtPct(it.acumuladoTotalPct - 100, 1)} acima do orçado)
                  </div>
                )}
              </td>
              <td className="right med-mono">
                {it.quantidadeOrcada.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
              </td>
              <td className="right">
                <div className="med-mono">{fmtPct(it.acumuladoAnteriorPct, 1)}</div>
                <div className="med-sub">
                  {it.acumuladoAnteriorQtd.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} {it.unidade}
                </div>
              </td>
              <td className="right">
                {aberta ? (
                  <div className="med-input-group">
                    <input
                      type="text"
                      inputMode="decimal"
                      className={inputClass}
                      value={ed?.qtdText ?? ''}
                      placeholder="0"
                      disabled={it.quantidadeOrcada <= 0}
                      onChange={e => onEditarQtd(it, e.target.value)}
                    />
                  </div>
                ) : (
                  <span className="med-mono">
                    {it.quantidadeMedida.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                  </span>
                )}
              </td>
              <td className="right">
                {aberta ? (
                  <div className="med-input-group">
                    <input
                      type="text"
                      inputMode="decimal"
                      className={inputClass}
                      style={{ width: 68 }}
                      value={ed?.pctText ?? ''}
                      placeholder="0"
                      disabled={it.quantidadeOrcada <= 0}
                      onChange={e => onEditarPct(it, e.target.value)}
                    />
                    {saldoAntQtd > 0 && (
                      <button
                        type="button"
                        className="med-btn-100"
                        onClick={() => onPreencher100(it)}
                        title="Preencher com o saldo restante até 100%"
                      >
                        100%
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="med-mono">{fmtPct(it.percentualMedido, 1)}</span>
                )}
              </td>
              <td className="right med-mono" style={{ fontWeight: it.valorMedido > 0 ? 700 : 400, color: it.valorMedido > 0 ? 'var(--text-primary)' : 'var(--text-faint)' }}>
                {fmtBRL(it.valorMedido)}
              </td>
              <td className="right">
                <div className="med-mono">{fmtBRL(it.saldoValor)}</div>
                <div className="med-sub">{fmtPct(it.saldoPct, 1)}</div>
              </td>
            </tr>
          );
        })}
    </>
  );
}

// ─── Estilos da página (paleta azul-petróleo) ────────────────────────────────

const PAGE_CSS = `
  .med-select-orc {
    padding: 6px 10px;
    border: 1px solid var(--input-border);
    border-radius: 8px;
    background: var(--input-bg);
    color: var(--input-text);
    font-size: 13px;
    font-family: 'DM Sans', sans-serif;
    font-weight: 500;
    min-width: 240px;
    max-width: 420px;
    outline: none;
  }
  .med-select-orc:focus {
    border-color: var(--brand-400);
    box-shadow: 0 0 0 3px rgba(5,136,166,.12);
  }
  .med-body {
    flex: 1;
    padding: 18px 24px 32px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    overflow-y: auto;
  }
  .med-empty {
    padding: 40px;
    text-align: center;
    color: #64748b;
    font-size: 13.5px;
  }
  .med-empty-card {
    max-width: 480px;
    margin: 48px auto;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    padding: 32px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .med-strip-wrap {
    flex-shrink: 0;
  }
  .med-empty-strip {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    padding: 18px 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .med-pills {
    display: flex;
    gap: 10px;
    overflow-x: auto;
    padding-bottom: 4px;
  }
  .med-pill {
    flex-shrink: 0;
    min-width: 210px;
    max-width: 260px;
    background: var(--bg-surface);
    border: 1.5px solid var(--border-color);
    border-radius: 10px;
    padding: 10px 13px;
    text-align: left;
    cursor: pointer;
    font-family: inherit;
    transition: border-color .15s, box-shadow .15s, background .15s;
  }
  .med-pill:hover { border-color: var(--brand-300); }
  .med-pill.active {
    border-color: #0588A6;
    background: var(--info-bg);
    box-shadow: 0 2px 10px rgba(5,136,166,.12);
  }
  .med-pill-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 3px;
  }
  .med-pill-num {
    font-size: 12.5px;
    font-weight: 700;
    color: var(--text-primary);
  }
  .med-pill-status {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .04em;
    padding: 1px 7px;
    border-radius: 999px;
  }
  .med-pill-status.aberta {
    background: var(--amber-bg);
    color: var(--amber-text);
  }
  .med-pill-status.fechada {
    background: var(--green-bg);
    color: var(--green-text);
  }
  .med-pill-desc {
    font-size: 11.5px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: 6px;
  }
  .med-pill-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 11px;
    color: var(--text-muted);
  }
  .med-pill-val {
    font-family: 'DM Mono', monospace;
    font-weight: 600;
    color: var(--text-brand-strong);
  }
  .med-kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
  .med-kpi {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    padding: 14px 16px;
  }
  .med-kpi-highlight {
    border-color: var(--info-border);
    background: linear-gradient(180deg, var(--info-bg) 0%, var(--bg-surface) 100%);
  }
  .med-kpi-label {
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .05em;
    color: var(--text-muted);
    margin-bottom: 4px;
  }
  .med-kpi-value {
    font-family: 'DM Mono', monospace;
    font-size: 19px;
    font-weight: 700;
    color: var(--text-primary);
    line-height: 1.2;
  }
  .med-kpi-value.brand { color: var(--text-brand-strong); }
  .med-kpi-sub {
    font-size: 11.5px;
    color: var(--text-muted);
    margin-top: 4px;
  }
  .med-toolbar {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    padding: 10px 14px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .med-toolbar-left,
  .med-toolbar-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .med-search {
    padding: 6px 11px;
    border: 1px solid var(--input-border);
    border-radius: 7px;
    font-size: 12.5px;
    width: 220px;
    background: var(--input-bg);
    color: var(--input-text);
    outline: none;
    font-family: inherit;
  }
  .med-search:focus {
    border-color: #0588A6;
    box-shadow: 0 0 0 2px rgba(5,136,166,.12);
  }
  .med-check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-secondary);
    cursor: pointer;
    user-select: none;
  }
  .med-dirty-badge {
    font-size: 11px;
    font-weight: 700;
    color: var(--amber-text);
    background: var(--amber-bg);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .med-aditivo-ok {
    font-size: 11px;
    font-weight: 700;
    color: var(--amber-text);
    background: var(--amber-bg);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .med-aditivo-err {
    font-size: 11px;
    font-weight: 700;
    color: var(--red-text);
    background: var(--red-bg);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .med-closed-badge {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--green-text);
    background: var(--green-bg);
    padding: 4px 10px;
    border-radius: 999px;
  }
  .med-table-card {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    overflow: hidden;
  }
  .med-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
  }
  .med-table thead tr {
    background: var(--bg-subtle);
    border-bottom: 1.5px solid var(--border-strong);
  }
  .med-table thead th {
    padding: 10px 10px;
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-secondary);
    text-align: left;
    white-space: nowrap;
  }
  .med-table thead th.right,
  .med-table tbody td.right {
    text-align: right;
  }
  .med-cap-row {
    background: var(--row-cap-bg);
    cursor: pointer;
    border-top: 1px solid var(--row-cap-border);
    border-bottom: 1px solid var(--row-cap-border);
    transition: background .12s;
  }
  .med-cap-row:hover { background: var(--row-cap-hover); }
  .med-cap-row td {
    padding: 8px 10px;
    font-weight: 700;
    color: var(--text-brand-strong);
  }
  .med-cap-toggle {
    display: inline-block;
    width: 16px;
    color: var(--text-brand);
  }
  .med-cap-code {
    font-family: 'DM Mono', monospace;
    font-size: 11px;
    color: var(--text-brand);
    margin-right: 8px;
  }
  .med-cap-name { font-size: 12.5px; }
  .med-cap-val { color: var(--text-brand-strong); }
  .med-item-row td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: middle;
  }
  .med-item-row:hover td { background: var(--bg-hover); }
  .med-item-main {
    display: flex;
    align-items: baseline;
    gap: 7px;
    line-height: 1.35;
  }
  .med-item-code {
    font-family: 'DM Mono', monospace;
    font-size: 11px;
    color: var(--text-muted);
    flex-shrink: 0;
  }
  .med-item-desc { color: var(--text-primary); }
  .med-item-unid {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    padding: 1px 6px;
    border-radius: 4px;
    flex-shrink: 0;
  }
  .med-item-alert {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--amber-text);
    margin-top: 2px;
  }
  .med-mono {
    font-family: 'DM Mono', monospace;
    font-size: 12px;
    white-space: nowrap;
  }
  .med-sub {
    font-family: 'DM Mono', monospace;
    font-size: 10px;
    color: var(--text-faint);
    margin-top: 1px;
  }
  .med-input-group {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
  }
  .med-input {
    width: 96px;
    padding: 5px 8px;
    border: 1px solid var(--input-border);
    border-radius: 6px;
    text-align: right;
    font-family: 'DM Mono', monospace;
    font-size: 12px;
    color: var(--input-text);
    background: var(--input-bg);
    outline: none;
  }
  .med-input:focus {
    border-color: #0588A6;
    box-shadow: 0 0 0 2px rgba(5,136,166,.15);
  }
  .med-input.warn {
    border-color: #d97706;
    background: var(--amber-bg);
  }
  .med-input.err {
    border-color: #dc2626;
    background: var(--red-bg);
  }
  .med-btn-100 {
    padding: 4px 6px;
    font-size: 10px;
    font-weight: 700;
    color: var(--text-brand-strong);
    background: var(--bg-brand-soft);
    border: 1px solid var(--info-border);
    border-radius: 5px;
    cursor: pointer;
    font-family: inherit;
    white-space: nowrap;
  }
  .med-btn-100:hover { background: var(--bg-brand-soft-hover); }
  .med-obs-card {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .med-obs-label {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-muted);
  }
  .med-obs-textarea {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--input-border);
    border-radius: 7px;
    font-family: inherit;
    font-size: 12.5px;
    color: var(--input-text);
    background: var(--input-bg);
    resize: vertical;
    outline: none;
  }
  .med-obs-textarea:focus {
    border-color: #0588A6;
    box-shadow: 0 0 0 2px rgba(5,136,166,.12);
  }
  .med-obs-textarea:disabled {
    background: var(--input-disabled-bg);
    color: var(--input-disabled-text);
  }

  /* ── Modais ── */
  .med-modal-overlay {
    position: fixed;
    inset: 0;
    background: var(--overlay-bg);
    backdrop-filter: blur(2px);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .med-modal-box {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 14px;
    width: 100%;
    max-width: 500px;
    overflow: hidden;
    box-shadow: var(--shadow-modal);
  }
  .med-modal-header {
    background: linear-gradient(135deg, #025a6e 0%, #0588A6 100%);
    color: white;
    padding: 16px 20px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .med-modal-title { font-size: 15.5px; font-weight: 700; }
  .med-modal-sub { font-size: 12px; color: rgba(255,255,255,.82); margin-top: 2px; }
  .med-modal-close {
    background: none;
    border: none;
    color: rgba(255,255,255,.85);
    font-size: 18px;
    cursor: pointer;
    line-height: 1;
  }
  .med-modal-body {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .med-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
  }
  .med-field label {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-muted);
  }
  .med-field input,
  .med-field textarea {
    padding: 8px 10px;
    border: 1px solid var(--input-border);
    border-radius: 7px;
    font-family: inherit;
    font-size: 13px;
    color: var(--input-text);
    background: var(--input-bg);
    outline: none;
  }
  .med-field input:focus,
  .med-field textarea:focus {
    border-color: #0588A6;
    box-shadow: 0 0 0 2px rgba(5,136,166,.12);
  }
  .med-field-row {
    display: flex;
    gap: 12px;
  }
  .med-modal-footer {
    padding: 12px 20px;
    background: var(--bg-subtle);
    border-top: 1px solid var(--border-color);
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .med-fechar-resumo {
    background: var(--bg-subtle);
    border: 1px solid var(--border-color);
    border-radius: 8px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
  }
  .med-fechar-resumo > div {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    color: var(--text-secondary);
  }
  .med-fechar-resumo strong {
    font-family: 'DM Mono', monospace;
    color: var(--text-primary);
  }
  .med-aviso-fechar {
    background: var(--amber-bg);
    border: 1px solid var(--amber-border);
    color: var(--amber-text);
    border-radius: 8px;
    padding: 10px 12px;
    font-size: 12px;
    line-height: 1.45;
  }
`;
