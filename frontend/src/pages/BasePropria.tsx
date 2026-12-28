import { Fragment, useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { basePropiaApi, sinapiApi, goinfraApi } from '../lib/api';

// ─── Tipos ───────────────────────────────────────────────────────────────────

interface Insumo {
  id: string;
  codigo?: string;
  descricao: string;
  unidade: string;
  coeficiente: number;
  precoUnitario: number;
  tipo: string;
  usouFallbackSP?: boolean;
}

interface Composicao {
  id: string;
  codigo?: string;
  descricao: string;
  unidade: string;
  precoUnitario: number;
  observacoes?: string;
  criadoEm: string;
  updatedAt: string;
  insumos: Insumo[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtMoeda(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function calcularTotalComposicao(insumos: Insumo[]): number {
  return insumos.reduce((acc, ins) => acc + ins.coeficiente * ins.precoUnitario, 0);
}

// ─── CSS ──────────────────────────────────────────────────────────────────────

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  color: 'var(--text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
};

// ─── Modal: Buscar Insumo/Composição Oficial (SINAPI ou GOINFRA) ────────────

interface ModalBuscarInsumoOficialProps {
  onClose: () => void;
  onSelecionado: (insumo: {
    codigo: string; descricao: string; unidade: string;
    precoUnitario: number; tipo: string;
  }) => void;
}

function ModalBuscarInsumoOficial({ onClose, onSelecionado }: ModalBuscarInsumoOficialProps) {
  const [base, setBase] = useState<'SINAPI' | 'GOINFRA'>('SINAPI');
  const [busca, setBusca] = useState('');
  const [naoContem, setNaoContem] = useState('');
  const [uf, setUf] = useState('GO');
  const [desonerado, setDesonerado] = useState(false);
  const [tipoInsumoGoinfra, setTipoInsumoGoinfra] = useState<'TODOS' | 'MATERIAL' | 'MAO_DE_OBRA'>('TODOS');
  const [tipoBusca, setTipoBusca] = useState<'insumos' | 'composicoes'>('insumos');
  const [resultados, setResultados] = useState<Array<{
    id: string; codigo: string; codigoSinapi?: string; descricao: string;
    unidade: string; precoUnitario?: number; tipo?: string; usouFallbackSP?: boolean;
  }>>([]);
  const [buscando, setBuscando] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

  function trocarBase(novaBase: 'SINAPI' | 'GOINFRA') {
    if (novaBase === base) return;
    setBase(novaBase);
    setResultados([]);
    setTotal(0);
    setTotalPages(1);
    setPage(1);
  }

  function trocarTipoBusca(novoTipo: 'insumos' | 'composicoes') {
    if (novoTipo === tipoBusca) return;
    setTipoBusca(novoTipo);
    setResultados([]);
    setTotal(0);
    setTotalPages(1);
    setPage(1);
  }

  async function handleBuscar(novaPagina = 1) {
    if (!busca.trim()) return;
    setBuscando(true);
    try {
      if (base === 'SINAPI') {
        if (tipoBusca === 'insumos') {
          const res = await sinapiApi.buscarInsumos({
            busca,
            naoContem: naoContem.trim() || undefined,
            uf,
            page: novaPagina,
            limit: 15,
          });
          setResultados((res.data || []).map(i => ({
            id: i.id,
            codigo: i.codigo ?? '',
            codigoSinapi: i.codigo ?? '',
            descricao: i.descricao,
            unidade: i.unidade ?? '',
            precoUnitario: i.precoUnitario ? Number(i.precoUnitario) : undefined,
            tipo: 'MATERIAL',
            usouFallbackSP: false,
          })));
          setTotal(res.meta?.total || 0);
          setTotalPages(res.meta?.totalPages || 1);
        } else {
          const res = await sinapiApi.buscarComposicoes({
            busca,
            naoContem: naoContem.trim() || undefined,
            uf,
            page: novaPagina,
            limit: 15,
          });
          setResultados((res.data || []).map(c => ({
            id: c.id,
            codigo: c.codigoSinapi ?? '',
            codigoSinapi: c.codigoSinapi ?? '',
            descricao: c.descricao,
            unidade: c.unidade ?? '',
            precoUnitario: c.precoUnitario ? Number(c.precoUnitario) : undefined,
            tipo: 'MAO_DE_OBRA',
            usouFallbackSP: c.usouFallbackSP ?? false,
          })));
          setTotal(res.meta?.total || 0);
          setTotalPages(res.meta?.totalPages || 1);
        }
      } else {
        if (tipoBusca === 'insumos') {
          const res = await goinfraApi.buscarInsumos({
            busca,
            naoContem: naoContem.trim() || undefined,
            tipo: tipoInsumoGoinfra,
            desonerado,
            page: novaPagina,
            limit: 15,
          });
          setResultados((res.data || []).map(i => ({
            id: i.id,
            codigo: i.codigo,
            descricao: i.descricao,
            unidade: i.unidade,
            precoUnitario: i.precoUnitario != null ? Number(i.precoUnitario) : undefined,
            tipo: i.tipo === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL',
          })));
          setTotal(res.meta?.total || 0);
          setTotalPages(res.meta?.totalPages || 1);
        } else {
          const res = await goinfraApi.buscarComposicoes({
            busca,
            naoContem: naoContem.trim() || undefined,
            desonerado,
            page: novaPagina,
            limit: 15,
          });
          setResultados((res.data || []).map(c => ({
            id: c.id,
            codigo: c.codigo,
            descricao: c.descricao,
            unidade: c.unidade,
            precoUnitario: c.precoUnitario != null ? Number(c.precoUnitario) : undefined,
            tipo: 'MAO_DE_OBRA',
          })));
          setTotal(res.meta?.total || 0);
          setTotalPages(res.meta?.totalPages || 1);
        }
      }
      setPage(novaPagina);
    } catch {
      setResultados([]);
    } finally {
      setBuscando(false);
    }
  }

  function handleSelecionar(item: typeof resultados[0]) {
    onSelecionado({
      codigo: item.codigo || item.codigoSinapi || '',
      descricao: item.descricao,
      unidade: item.unidade,
      precoUnitario: item.precoUnitario ? Number(item.precoUnitario) : 0,
      tipo: item.tipo || (tipoBusca === 'insumos' ? 'MATERIAL' : 'MAO_DE_OBRA'),
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '74vw', maxWidth: 960, height: '80vh', background: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0', flexShrink: 0 }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>🔍</div>
          <div style={{ flex: 1, color: '#fff', fontWeight: 700, fontSize: 16 }}>
            Buscar Insumo ou Composição ({base})
          </div>
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>

        {/* Barra de busca */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Seletor de Base: SINAPI | GOINFRA */}
            <div style={{ display: 'flex', background: 'var(--bg-subtle)', borderRadius: 8, padding: 2, border: '1px solid var(--border-color)' }}>
              {(['SINAPI', 'GOINFRA'] as const).map(b => (
                <button key={b} type="button" onClick={() => trocarBase(b)} style={{
                  padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, cursor: 'pointer',
                  background: base === b ? '#025a6e' : 'transparent',
                  color: base === b ? '#fff' : 'var(--text-muted)', fontWeight: 700,
                }}>{b}</button>
              ))}
            </div>

            {/* Tipo de busca */}
            <div style={{ display: 'flex', background: 'var(--bg-subtle)', borderRadius: 8, padding: 2, border: '1px solid var(--border-color)' }}>
              <button type="button" onClick={() => trocarTipoBusca('insumos')} style={{
                padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 13, cursor: 'pointer',
                background: tipoBusca === 'insumos' ? '#0588A6' : 'transparent',
                color: tipoBusca === 'insumos' ? '#fff' : 'var(--text-muted)', fontWeight: 500,
              }}>Insumos</button>
              <button type="button" onClick={() => trocarTipoBusca('composicoes')} style={{
                padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 13, cursor: 'pointer',
                background: tipoBusca === 'composicoes' ? '#0588A6' : 'transparent',
                color: tipoBusca === 'composicoes' ? '#fff' : 'var(--text-muted)', fontWeight: 500,
              }}>Composições</button>
            </div>

            {base === 'SINAPI' ? (
              <select value={uf} onChange={e => setUf(e.target.value)}
                style={{ padding: '6px 10px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--input-text)' }}>
                {UFS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            ) : (
              <>
                <select value={desonerado ? 'true' : 'false'} onChange={e => setDesonerado(e.target.value === 'true')}
                  style={{ padding: '6px 10px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--input-text)' }}>
                  <option value="false">Sem desoneração</option>
                  <option value="true">Com desoneração</option>
                </select>
                {tipoBusca === 'insumos' && (
                  <select value={tipoInsumoGoinfra} onChange={e => setTipoInsumoGoinfra(e.target.value as 'TODOS' | 'MATERIAL' | 'MAO_DE_OBRA')}
                    style={{ padding: '6px 10px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--input-text)' }}>
                    <option value="TODOS">Todos</option>
                    <option value="MATERIAL">Materiais</option>
                    <option value="MAO_DE_OBRA">Mão de Obra</option>
                  </select>
                )}
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input style={{ flex: 1, minWidth: 200, padding: '7px 12px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--input-text)' }}
              placeholder={`Buscar insumo ou composição na base ${base}...`}
              value={busca}
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleBuscar(1)}
              autoFocus />
            <input style={{ width: 170, padding: '7px 10px', border: '1px solid var(--red-border)', borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--input-text)' }}
              placeholder="Não contém..."
              value={naoContem}
              onChange={e => setNaoContem(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleBuscar(1)} />
            <button type="button" onClick={() => handleBuscar(1)} disabled={buscando || !busca.trim()}
              style={{ padding: '7px 16px', borderRadius: 8, background: '#0588A6', color: '#fff', border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {buscando ? '...' : 'Buscar'}
            </button>
          </div>
        </div>

        {/* Total */}
        {total > 0 && (
          <div style={{ padding: '6px 20px', fontSize: 12, color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
            {total} resultado{total !== 1 ? 's' : ''} encontrado{total !== 1 ? 's' : ''}
          </div>
        )}

        {/* Resultados */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {!buscando && resultados.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-faint)' }}>
              {busca ? 'Nenhum resultado encontrado' : `Digite um termo para pesquisar em ${base}`}
            </div>
          )}
          {resultados.map(item => (
            <div key={item.id} style={{ padding: '10px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-brand)', fontWeight: 600 }}>{item.codigo}</span>
                  {item.usouFallbackSP && (
                    <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--amber-bg)', color: 'var(--amber-text)', padding: '1px 5px', borderRadius: 3 }}>ref. SP</span>
                  )}
                  {base === 'GOINFRA' && tipoBusca === 'insumos' && item.tipo && (
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 3,
                      background: item.tipo === 'MAO_DE_OBRA' ? 'var(--amber-bg)' : 'var(--blue-bg)',
                      color: item.tipo === 'MAO_DE_OBRA' ? 'var(--amber-text)' : 'var(--blue-text)',
                    }}>
                      {item.tipo === 'MAO_DE_OBRA' ? 'MO' : 'MAT'}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>{item.descricao}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                  {item.unidade}
                  {item.precoUnitario ? ` · R$ ${Number(item.precoUnitario).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}
                </div>
              </div>
              <button type="button" onClick={() => handleSelecionar(item)}
                style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid #0588A6', background: '#0588A6', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                + Usar
              </button>
            </div>
          ))}
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: '10px 0', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
            <button type="button" onClick={() => handleBuscar(page - 1)} disabled={page === 1 || buscando}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}>← Anterior</button>
            <span style={{ fontSize: 13, color: 'var(--text-muted)', padding: '5px 12px' }}>{page} / {totalPages}</span>
            <button type="button" onClick={() => handleBuscar(page + 1)} disabled={page === totalPages || buscando}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}>Próxima →</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Modal: Nova / Editar Composição ─────────────────────────────────────────

interface ModalComposicaoProps {
  composicao?: Composicao;
  onClose: () => void;
  onSalvo: () => void;
}

function ModalComposicao({ composicao, onClose, onSalvo }: ModalComposicaoProps) {
  const [descricao, setDescricao] = useState(composicao?.descricao || '');
  const [unidade, setUnidade] = useState(composicao?.unidade || '');
  const [insumos, setInsumos] = useState<Insumo[]>(composicao?.insumos || []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [novoInsumo, setNovoInsumo] = useState({
    descricao: '', unidade: '', coeficiente: '1', precoUnitario: '', tipo: 'MATERIAL',
  });
  const [adicionandoInsumo, setAdicionandoInsumo] = useState(false);
  const [modalBuscarSinapi, setModalBuscarSinapi] = useState(false);

  const editando = !!composicao;
  const totalInsumos = insumos.reduce((acc, ins) => acc + ins.coeficiente * ins.precoUnitario, 0);

  function handleAdicionarInsumo() {
    if (!novoInsumo.descricao.trim() || !novoInsumo.unidade.trim()) return;
    const ins: Insumo = {
      id: `temp-${Date.now()}`,
      descricao: novoInsumo.descricao.trim(),
      unidade: novoInsumo.unidade.trim(),
      coeficiente: parseFloat(novoInsumo.coeficiente) || 1,
      precoUnitario: parseFloat(novoInsumo.precoUnitario) || 0,
      tipo: novoInsumo.tipo,
    };
    setInsumos(prev => [...prev, ins]);
    setNovoInsumo({ descricao: '', unidade: '', coeficiente: '1', precoUnitario: '', tipo: 'MATERIAL' });
    setAdicionandoInsumo(false);
  }

  function handleRemoverInsumo(id: string) {
    setInsumos(prev => prev.filter(i => i.id !== id));
  }

  async function handleSubmit() {
    if (!descricao.trim() || !unidade.trim()) {
      setError('Descrição e unidade são obrigatórios');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (editando) {
        await basePropiaApi.atualizar(composicao.id, {
          descricao: descricao.trim(),
          unidade: unidade.trim(),
          precoUnitario: 0,
        });
        const insumosOriginais = composicao.insumos || [];
        const idsAtuais = insumos.filter(i => !i.id.startsWith('temp-')).map(i => i.id);
        for (const ins of insumosOriginais) {
          if (!idsAtuais.includes(ins.id)) {
            await basePropiaApi.removerInsumo(composicao.id, ins.id);
          }
        }
        // Atualizar insumos existentes que foram modificados
        const insumosOriginaisMap = Object.fromEntries(
          insumosOriginais.map(i => [i.id, i])
        );
        for (const ins of insumos.filter(i => !i.id.startsWith('temp-'))) {
          const original = insumosOriginaisMap[ins.id];
          if (original && (
            original.coeficiente !== ins.coeficiente ||
            original.precoUnitario !== ins.precoUnitario ||
            original.descricao !== ins.descricao ||
            original.unidade !== ins.unidade ||
            original.tipo !== ins.tipo
          )) {
            await basePropiaApi.editarInsumo(composicao.id, ins.id, {
              codigo: ins.codigo,
              descricao: ins.descricao,
              unidade: ins.unidade,
              coeficiente: ins.coeficiente,
              precoUnitario: ins.precoUnitario,
              tipo: ins.tipo,
            });
          }
        }
        for (const ins of insumos.filter(i => i.id.startsWith('temp-'))) {
          await basePropiaApi.adicionarInsumo(composicao.id, {
            codigo: ins.codigo,
            descricao: ins.descricao,
            unidade: ins.unidade,
            coeficiente: ins.coeficiente,
            precoUnitario: ins.precoUnitario,
            tipo: ins.tipo,
          });
        }
      } else {
        await basePropiaApi.criar({
          descricao: descricao.trim(),
          unidade: unidade.trim(),
          precoUnitario: 0,
          insumos: insumos.map(ins => ({
            codigo: ins.codigo,
            descricao: ins.descricao,
            unidade: ins.unidade,
            coeficiente: ins.coeficiente,
            precoUnitario: ins.precoUnitario,
            tipo: ins.tipo,
          })),
        });
      }
      onSalvo();
      onClose();
    } catch {
      setError('Erro ao salvar composição');
    } finally {
      setLoading(false);
    }
  }

  const tipoBadge = (tipo: string) => ({
    background: tipo === 'MATERIAL' ? 'var(--blue-bg)' : tipo === 'MAO_DE_OBRA' ? 'var(--green-bg)' : 'var(--amber-bg)',
    color: tipo === 'MATERIAL' ? 'var(--blue-text)' : tipo === 'MAO_DE_OBRA' ? 'var(--green-text)' : 'var(--amber-text)',
  });
  const tipoLabel = (tipo: string) => tipo === 'MATERIAL' ? 'MAT' : tipo === 'MAO_DE_OBRA' ? 'MO' : 'EQP';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '80vw', maxWidth: 1100, maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0', flexShrink: 0 }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>🧱</div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>
              {editando ? `Editar — ${composicao.codigo}` : 'Nova Composição'}
            </div>
          </div>
          {insumos.length > 0 && (
            <span style={{ fontSize: 15, fontWeight: 700, color: '#a7f3d0' }}>{fmtMoeda(totalInsumos)}</span>
          )}
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', marginLeft: 8 }}>✕</button>
        </div>

        {/* Campos principais */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
            <div>
              <label style={labelStyle}>DESCRIÇÃO *</label>
              <input className="form-input" value={descricao} onChange={e => setDescricao(e.target.value)}
                placeholder="Descrição da composição" style={{ marginTop: 4, width: '100%' }} autoFocus={!editando} />
            </div>
            <div>
              <label style={labelStyle}>UNIDADE *</label>
              <input className="form-input" value={unidade} onChange={e => setUnidade(e.target.value)}
                placeholder="M², UN" style={{ marginTop: 4, width: '100%' }} />
            </div>
          </div>
        </div>

        {/* Cabeçalho da seção de insumos */}
        <div style={{ padding: '10px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, background: 'var(--bg-subtle)' }}>
          <span style={{ ...labelStyle, fontSize: 11 }}>INSUMOS {insumos.length > 0 && `(${insumos.length})`}</span>
          {!adicionandoInsumo && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setModalBuscarSinapi(true)}>🔍 Buscar SINAPI/GOINFRA</button>
              <button className="btn btn-outline btn-sm" onClick={() => setAdicionandoInsumo(true)}>+ Manual</button>
            </div>
          )}
        </div>

        {/* Tabela de insumos — com scroll */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {insumos.length === 0 && !adicionandoInsumo && (
            <div style={{ padding: '32px 24px', textAlign: 'center', color: 'var(--text-faint)', fontSize: 13, fontStyle: 'italic' }}>
              Nenhum insumo adicionado
            </div>
          )}
          {insumos.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-subtle)' }}>
                  {['TIPO', 'DESCRIÇÃO', 'UN', 'COEF.', 'R$/UN', 'TOTAL', ''].map(col => (
                    <th key={col} style={{ padding: '8px 12px', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: col === 'TOTAL' || col === 'R$/UN' ? 'right' : 'left', borderBottom: '1px solid var(--border-color)' }}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {insumos.map(ins => (
                  <tr key={ins.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3, ...tipoBadge(ins.tipo) }}>
                        {tipoLabel(ins.tipo)}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: 13, color: 'var(--text-primary)' }}>{ins.descricao}</td>
                    <td style={{ padding: '10px 12px', fontSize: 12, color: 'var(--text-muted)' }}>{ins.unidade}</td>
                    <td style={{ padding: '6px 12px' }}>
                      <input
                        type="number"
                        value={ins.coeficiente}
                        onChange={e => setInsumos(prev => prev.map(item =>
                          item.id === ins.id ? { ...item, coeficiente: parseFloat(e.target.value) || 0 } : item
                        ))}
                        style={{ width: 70, padding: '3px 6px', border: '1px solid var(--input-border)', borderRadius: 6, fontSize: 12, textAlign: 'right', background: 'var(--input-bg)', color: 'var(--input-text)' }}
                      />
                    </td>
                    <td style={{ padding: '6px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                        <input
                          type="number"
                          value={ins.precoUnitario}
                          onChange={e => setInsumos(prev => prev.map(item =>
                            item.id === ins.id ? { ...item, precoUnitario: parseFloat(e.target.value) || 0 } : item
                          ))}
                          style={{ width: 90, padding: '3px 6px', border: '1px solid var(--input-border)', borderRadius: 6, fontSize: 12, textAlign: 'right', background: 'var(--input-bg)', color: 'var(--input-text)' }}
                        />
                        {ins.usouFallbackSP && (
                          <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--amber-bg)', color: 'var(--amber-text)', padding: '1px 5px', borderRadius: 3, whiteSpace: 'nowrap' }}>
                            ref. SP
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: 12, fontWeight: 600, color: 'var(--green-text)', textAlign: 'right' }}>{fmtMoeda(ins.coeficiente * ins.precoUnitario)}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <button onClick={() => handleRemoverInsumo(ins.id)}
                        style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 16, padding: '0 4px' }}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Formulário inline de novo insumo */}
          {adicionandoInsumo && (
            <div style={{ background: 'var(--green-bg)', borderTop: '1px solid var(--green-border)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 80px 80px 110px', gap: 8, alignItems: 'end' }}>
                <div>
                  <label style={labelStyle}>TIPO</label>
                  <select className="form-select" value={novoInsumo.tipo} onChange={e => setNovoInsumo(p => ({ ...p, tipo: e.target.value }))}
                    style={{ marginTop: 3, width: '100%' }}>
                    <option value="MATERIAL">Material</option>
                    <option value="MAO_DE_OBRA">Mão de Obra</option>
                    <option value="EQUIPAMENTO">Equipamento</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>DESCRIÇÃO *</label>
                  <input className="form-input" value={novoInsumo.descricao} onChange={e => setNovoInsumo(p => ({ ...p, descricao: e.target.value }))}
                    placeholder="Descrição do insumo" style={{ marginTop: 3, width: '100%' }} autoFocus />
                </div>
                <div>
                  <label style={labelStyle}>UN *</label>
                  <input className="form-input" value={novoInsumo.unidade} onChange={e => setNovoInsumo(p => ({ ...p, unidade: e.target.value }))}
                    placeholder="UN" style={{ marginTop: 3, width: '100%' }} />
                </div>
                <div>
                  <label style={labelStyle}>COEF.</label>
                  <input className="form-input" type="number" value={novoInsumo.coeficiente} onChange={e => setNovoInsumo(p => ({ ...p, coeficiente: e.target.value }))}
                    style={{ marginTop: 3, width: '100%' }} />
                </div>
                <div>
                  <label style={labelStyle}>R$/UN</label>
                  <input className="form-input" type="number" value={novoInsumo.precoUnitario} onChange={e => setNovoInsumo(p => ({ ...p, precoUnitario: e.target.value }))}
                    placeholder="0,00" style={{ marginTop: 3, width: '100%' }} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setAdicionandoInsumo(false)}>Cancelar</button>
                <button className="btn btn-primary btn-sm" onClick={handleAdicionarInsumo}
                  disabled={!novoInsumo.descricao.trim() || !novoInsumo.unidade.trim()}>
                  + Adicionar
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, background: 'var(--bg-surface)', borderRadius: '0 0 12px 12px' }}>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {insumos.length > 0
              ? <>Total: <strong style={{ color: 'var(--green-text)', fontSize: 15 }}>{fmtMoeda(totalInsumos)}</strong></>
              : <span style={{ color: 'var(--text-faint)' }}>Sem insumos</span>
            }
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {error && <span style={{ fontSize: 12, color: 'var(--red-text)', alignSelf: 'center' }}>{error}</span>}
            <button className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancelar</button>
            <button className="btn btn-primary" onClick={handleSubmit} disabled={!descricao.trim() || !unidade.trim() || loading}>
              {loading ? 'Salvando...' : editando ? '✓ Salvar' : '+ Criar'}
            </button>
          </div>
        </div>
      </div>

      {modalBuscarSinapi && (
        <ModalBuscarInsumoOficial
          onClose={() => setModalBuscarSinapi(false)}
          onSelecionado={(insumo) => {
            setInsumos(prev => [...prev, {
              id: `temp-${Date.now()}`,
              codigo: insumo.codigo,
              descricao: insumo.descricao,
              unidade: insumo.unidade,
              coeficiente: 1,
              precoUnitario: insumo.precoUnitario,
              tipo: insumo.tipo,
            }]);
          }}
        />
      )}
    </div>
  );
}

// ─── Modal: Importar composição oficial (SINAPI ou GOINFRA) ──────────────────

interface ModalImportarComposicaoOficialProps {
  onClose: () => void;
  onImportado: () => void;
}

function ModalImportarComposicaoOficial({ onClose, onImportado }: ModalImportarComposicaoOficialProps) {
  const [base, setBase] = useState<'SINAPI' | 'GOINFRA'>('SINAPI');
  const [busca, setBusca] = useState('');
  const [uf, setUf] = useState('GO');
  const [desonerado, setDesonerado] = useState(false);
  const [resultados, setResultados] = useState<Array<{ id: string; codigo: string; descricao: string; unidade: string; precoUnitario?: number }>>([]);
  const [buscando, setBuscando] = useState(false);
  const [importando, setImportando] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResultados, setTotalResultados] = useState(0);

  function trocarBase(novaBase: 'SINAPI' | 'GOINFRA') {
    if (novaBase === base) return;
    setBase(novaBase);
    setResultados([]);
    setTotalResultados(0);
    setTotalPages(1);
    setPage(1);
  }

  async function handleBuscar(novaPagina = 1) {
    if (!busca.trim()) return;
    setBuscando(true);
    try {
      if (base === 'SINAPI') {
        const res = await sinapiApi.buscarComposicoes({ busca, uf, limit: 20, page: novaPagina });
        setResultados((res.data || []).map((c: { id: string; codigoSinapi: string; descricao: string; unidade: string; precoUnitario?: string | number | null }) => ({
          id: c.id,
          codigo: c.codigoSinapi,
          descricao: c.descricao,
          unidade: c.unidade,
          precoUnitario: c.precoUnitario != null ? Number(c.precoUnitario) : undefined,
        })));
        setPage(novaPagina);
        setTotalPages(res.meta?.totalPages || 1);
        setTotalResultados(res.meta?.total || 0);
      } else {
        const res = await goinfraApi.buscarComposicoes({ busca, desonerado, limit: 20, page: novaPagina });
        setResultados((res.data || []).map((c) => ({
          id: c.id,
          codigo: c.codigo,
          descricao: c.descricao,
          unidade: c.unidade,
          precoUnitario: c.precoUnitario != null ? Number(c.precoUnitario) : undefined,
        })));
        setPage(novaPagina);
        setTotalPages(res.meta?.totalPages || 1);
        setTotalResultados(res.meta?.total || 0);
      }
    } catch {
      setResultados([]);
    } finally {
      setBuscando(false);
    }
  }

  async function handleImportar(item: { id: string; codigo: string; descricao: string; unidade: string; precoUnitario?: number }) {
    setImportando(item.id);
    try {
      let insumos: Array<{
        codigo: string;
        descricao: string;
        unidade: string;
        coeficiente: number;
        precoUnitario: number;
        tipo: string;
      }> = [];

      if (base === 'SINAPI') {
        const detalhe = await sinapiApi.detalheComposicao(item.codigo, uf);
        insumos = (detalhe.itens || []).map((it: { itemTipo: string; itemCodigo: string; itemDescricao?: string; unidade?: string; coeficiente: string | number; precoUnitario?: string | number | null }) => ({
          codigo: it.itemCodigo,
          descricao: it.itemDescricao || it.itemCodigo,
          unidade: it.unidade || 'UN',
          coeficiente: parseFloat(String(it.coeficiente)) || 1,
          precoUnitario: it.precoUnitario ? parseFloat(String(it.precoUnitario)) : 0,
          tipo: it.itemTipo === 'COMPOSICAO' ? 'MAO_DE_OBRA' : 'MATERIAL',
        }));
      } else {
        const detalhe = await goinfraApi.detalheComposicao(item.codigo, desonerado);
        insumos = (detalhe.itens || []).map((it) => ({
          codigo: it.itemCodigo,
          descricao: it.itemDescricao || it.itemCodigo,
          unidade: it.unidade || 'UN',
          coeficiente: Number(it.coeficiente) || 1,
          precoUnitario: Number(it.precoUnitario) || 0,
          tipo: it.itemTipo === 'MAO_DE_OBRA' ? 'MAO_DE_OBRA' : 'MATERIAL',
        }));
      }

      await basePropiaApi.criar({
        descricao: item.descricao,
        unidade: item.unidade,
        precoUnitario: 0,
        insumos,
      });
      onImportado();
    } catch {
      // silencioso
    } finally {
      setImportando(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}
        style={{ width: '70vw', maxWidth: 1000, maxHeight: '85vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0' }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>📥</div>
          <div style={{ flex: 1, color: '#fff', fontWeight: 700, fontSize: 16 }}>Importar Composição Oficial ({base})</div>
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', background: 'var(--bg-subtle)', borderRadius: 8, padding: 2, border: '1px solid var(--border-color)' }}>
            {(['SINAPI', 'GOINFRA'] as const).map(b => (
              <button key={b} type="button" onClick={() => trocarBase(b)} style={{
                padding: '6px 12px', borderRadius: 6, border: 'none', fontSize: 12, cursor: 'pointer',
                background: base === b ? '#025a6e' : 'transparent',
                color: base === b ? '#fff' : 'var(--text-muted)', fontWeight: 700,
              }}>{b}</button>
            ))}
          </div>
          {base === 'SINAPI' ? (
            <select
              value={uf}
              onChange={e => setUf(e.target.value)}
              style={{ padding: '8px 12px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 14, background: 'var(--input-bg)', color: 'var(--input-text)' }}
            >
              {['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'].map(u => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          ) : (
            <select
              value={desonerado ? 'true' : 'false'}
              onChange={e => setDesonerado(e.target.value === 'true')}
              style={{ padding: '8px 12px', border: '1px solid var(--input-border)', borderRadius: 8, fontSize: 14, background: 'var(--input-bg)', color: 'var(--input-text)' }}
            >
              <option value="false">Sem desoneração</option>
              <option value="true">Com desoneração</option>
            </select>
          )}
          <input className="form-input" value={busca} onChange={e => setBusca(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleBuscar()}
            placeholder={`Buscar composição na base ${base}...`} style={{ flex: 1, minWidth: 200 }} autoFocus />
          <button className="btn btn-primary" onClick={() => handleBuscar()} disabled={buscando}>
            {buscando ? '...' : '🔍 Buscar'}
          </button>
        </div>
        {totalResultados > 0 && (
          <div style={{ padding: '6px 24px', fontSize: 12, color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
            {totalResultados} resultado{totalResultados !== 1 ? 's' : ''} encontrado{totalResultados !== 1 ? 's' : ''}
          </div>
        )}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {resultados.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-faint)' }}>
              {buscando ? 'Buscando...' : `Digite um termo para pesquisar na base ${base}`}
            </div>
          )}
          {resultados.map(item => (
            <div key={item.id} style={{ padding: '12px 24px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: 'var(--text-brand)', fontFamily: 'monospace', fontWeight: 600 }}>{item.codigo}</div>
                <div style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>{item.descricao}</div>
                <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>
                  {item.unidade}{item.precoUnitario ? ` · ${fmtMoeda(Number(item.precoUnitario))}` : ''}
                </div>
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => handleImportar(item)}
                disabled={importando === item.id} style={{ whiteSpace: 'nowrap' }}>
                {importando === item.id ? '...' : '+ Importar'}
              </button>
            </div>
          ))}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: '12px 0', borderTop: '1px solid var(--border-color)' }}>
              <button className="btn btn-ghost btn-sm" onClick={() => handleBuscar(page - 1)} disabled={page === 1 || buscando}>← Anterior</button>
              <span style={{ fontSize: 13, color: 'var(--text-muted)', padding: '6px 12px' }}>{page} / {totalPages}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => handleBuscar(page + 1)} disabled={page === totalPages || buscando}>Próxima →</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Página Principal ─────────────────────────────────────────────────────────

export default function BasePropria() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busca, setBusca] = useState('');
  const [buscaDebounced, setBuscaDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [modalNovaComposicao, setModalNovaComposicao] = useState(false);
  const [editandoComposicao, setEditandoComposicao] = useState<Composicao | null>(null);
  const [expandida, setExpandida] = useState<string | null>(null);
  const [modalImportar, setModalImportar] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState<Composicao | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);
  function handleBuscaChange(v: string) {
    setBusca(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setBuscaDebounced(v);
      setPage(1);
    }, 400);
  }

  const { data, isLoading } = useQuery({
    queryKey: ['base-propria', buscaDebounced, page],
    queryFn: () => basePropiaApi.listar({ busca: buscaDebounced, page, limit: 20 }),
  });

  const mutExcluir = useMutation({
    mutationFn: (id: string) => basePropiaApi.excluir(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['base-propria'] }),
  });

  function invalidar() {
    queryClient.invalidateQueries({ queryKey: ['base-propria'] });
  }

  const composicoes: Composicao[] = data?.composicoes || [];
  const total: number = data?.total || 0;
  const totalPages: number = data?.totalPages || 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', background: 'var(--bg-app)' }}>
      <style>{PAGE_CSS}</style>

      {/* Topbar */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Dados</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Base Própria</div>
          {data && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)', background: 'var(--bg-subtle)', padding: '2px 10px', borderRadius: 20, whiteSpace: 'nowrap', border: '1px solid var(--border-color)' }}>
              {total} composição{total !== 1 ? 'ões' : ''}
            </span>
          )}
        </div>
        <div className="topbar-actions">
          <button className="btn btn-outline btn-sm" onClick={() => setModalImportar(true)}>📥 Importar oficial</button>
          <button className="btn btn-primary btn-sm" onClick={() => setModalNovaComposicao(true)}>+ Nova Composição</button>
        </div>
      </div>

      {/* Barra de busca */}
      <div style={{ padding: '12px 24px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-surface)', flexShrink: 0, display: 'flex', gap: 12 }}>
        <input
          className="form-input"
          value={busca}
          onChange={e => handleBuscaChange(e.target.value)}
          placeholder="Buscar por descrição ou código..."
          style={{ maxWidth: 420 }}
        />
      </div>

      {/* Área com scroll */}
      <div style={{ flex: 1, overflowY: 'auto' }}>

        {/* Estado vazio */}
        {!isLoading && composicoes.length === 0 && (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-faint)' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🧱</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              {buscaDebounced ? 'Nenhuma composição encontrada' : 'Nenhuma composição cadastrada'}
            </div>
            <div style={{ fontSize: 14, marginBottom: 24 }}>
              {buscaDebounced ? 'Tente outros termos de busca' : 'Crie uma composição própria ou importe do SINAPI / GOINFRA'}
            </div>
            {!buscaDebounced && (
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                <button className="btn btn-outline" onClick={() => setModalImportar(true)}>📥 Importar oficial</button>
                <button className="btn btn-primary" onClick={() => setModalNovaComposicao(true)}>+ Nova Composição</button>
              </div>
            )}
          </div>
        )}

        {/* Tabela */}
        {composicoes.length > 0 && (
          <div style={{ margin: '16px 24px', background: 'var(--bg-surface)', borderRadius: 12, border: '1px solid var(--border-color)', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  {['CÓDIGO', 'DESCRIÇÃO', 'UN', 'INSUMOS', 'PREÇO UNIT.', 'AÇÕES'].map(col => (
                    <th key={col} style={{
                      padding: '10px 16px', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
                      textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: col === 'PREÇO UNIT.' ? 'right' : col === 'AÇÕES' ? 'center' : 'left',
                      background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)', position: 'sticky', top: 0, zIndex: 10,
                    }}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {composicoes.map(comp => {
                  const totalInsumos = calcularTotalComposicao(comp.insumos);
                  const precoFinal = comp.precoUnitario > 0 ? comp.precoUnitario : totalInsumos;
                  const aberta = expandida === comp.id;

                  return (
                    <Fragment key={comp.id}>
                      {/* Linha principal da composição */}
                      <tr
                        onClick={() => setExpandida(aberta ? null : comp.id)}
                        style={{ cursor: 'pointer', background: aberta ? 'var(--row-cap-bg)' : 'var(--bg-surface)', borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.15s' }}
                        onMouseEnter={e => { if (!aberta) (e.currentTarget as HTMLTableRowElement).style.background = 'var(--bg-subtle)' }}
                        onMouseLeave={e => { if (!aberta) (e.currentTarget as HTMLTableRowElement).style.background = 'var(--bg-surface)' }}
                      >
                        <td style={{ padding: '12px 16px', fontSize: 12, fontFamily: 'monospace', color: 'var(--text-brand)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-faint)', transition: 'transform 0.2s', transform: aberta ? 'rotate(90deg)' : 'none', display: 'inline-block' }}>▶</span>
                            {comp.codigo || '—'}
                          </div>
                        </td>
                        <td style={{ padding: '12px 16px', color: 'var(--text-primary)', fontSize: 13 }}>
                          <div style={{ fontWeight: 500 }}>{comp.descricao}</div>
                          {comp.observacoes && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>{comp.observacoes}</div>}
                          <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--green-bg)', color: 'var(--green-text)', padding: '1px 6px', borderRadius: 3, marginTop: 3, display: 'inline-block' }}>PRÓPRIA</span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)', textAlign: 'left' }}>{comp.unidade}</td>
                        <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)', textAlign: 'left' }}>
                          {comp.insumos.length} insumo{comp.insumos.length !== 1 ? 's' : ''}
                        </td>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--green-text)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {fmtMoeda(precoFinal)}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'center', whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                          <button className="btn btn-ghost btn-sm" onClick={() => setEditandoComposicao(comp)} title="Editar" style={{ padding: '3px 7px' }}>✏️</button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmarExclusao(comp)} title="Excluir" style={{ padding: '3px 7px', color: '#ef4444' }}>🗑</button>
                        </td>
                      </tr>

                      {/* Linha expandida com insumos */}
                      {aberta && (
                        <tr>
                          <td colSpan={6} style={{ padding: 0, background: 'var(--row-cap-bg)', borderBottom: '2px solid var(--row-cap-border)' }}>
                            {comp.insumos.length === 0 ? (
                              <div style={{ padding: '12px 48px', fontSize: 13, color: 'var(--text-faint)', fontStyle: 'italic' }}>
                                Nenhum insumo — clique em ✏️ para adicionar
                              </div>
                            ) : (
                              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                  <tr style={{ background: 'var(--row-cap-bg)' }}>
                                    {['TIPO', 'CÓDIGO', 'DESCRIÇÃO', 'UN', 'COEF.', 'R$/UN', 'TOTAL'].map(col => (
                                      <th key={col} style={{ padding: '6px 12px', fontSize: 10, fontWeight: 700, color: 'var(--text-brand)', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'left' }}>{col}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {comp.insumos.map(ins => (
                                    <tr key={ins.id} style={{ borderBottom: '1px solid var(--row-cap-border)' }}>
                                      <td style={{ padding: '8px 12px' }}>
                                        <span style={{
                                          fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3,
                                          background: ins.tipo === 'MATERIAL' ? 'var(--blue-bg)' : ins.tipo === 'MAO_DE_OBRA' ? 'var(--green-bg)' : 'var(--amber-bg)',
                                          color: ins.tipo === 'MATERIAL' ? 'var(--blue-text)' : ins.tipo === 'MAO_DE_OBRA' ? 'var(--green-text)' : 'var(--amber-text)',
                                        }}>
                                          {ins.tipo === 'MATERIAL' ? 'MAT' : ins.tipo === 'MAO_DE_OBRA' ? 'MO' : 'EQP'}
                                        </span>
                                      </td>
                                      <td style={{ padding: '8px 12px', fontSize: 11, fontFamily: 'monospace', color: 'var(--text-brand)' }}>{ins.codigo || '—'}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-primary)' }}>{ins.descricao}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-muted)' }}>{ins.unidade}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-secondary)' }}>× {ins.coeficiente}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-secondary)' }}>{fmtMoeda(ins.precoUnitario)}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, fontWeight: 600, color: 'var(--green-text)' }}>{fmtMoeda(ins.coeficiente * ins.precoUnitario)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginação */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, margin: '16px 0 24px' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Anterior</button>
            <span style={{ fontSize: 13, color: 'var(--text-muted)', padding: '6px 12px' }}>{page} / {totalPages}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>Próxima →</button>
          </div>
        )}
      </div>

      {/* Modais */}
      {modalNovaComposicao && (
        <ModalComposicao onClose={() => setModalNovaComposicao(false)} onSalvo={invalidar} />
      )}
      {editandoComposicao && (
        <ModalComposicao composicao={editandoComposicao} onClose={() => setEditandoComposicao(null)} onSalvo={invalidar} />
      )}
      {modalImportar && (
        <ModalImportarComposicaoOficial onClose={() => setModalImportar(false)} onImportado={invalidar} />
      )}
      {confirmarExclusao && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setConfirmarExclusao(null)} />
          <div className="relative rounded-xl shadow-2xl p-6" style={{ width: 400, background: 'var(--bg-surface)', border: '1px solid var(--border-color)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8, color: 'var(--text-primary)' }}>Excluir composição?</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 20 }}>
              A composição <strong>"{confirmarExclusao.descricao}"</strong> e todos os seus insumos serão excluídos permanentemente.
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setConfirmarExclusao(null)}>Cancelar</button>
              <button className="btn btn-danger" onClick={() => { mutExcluir.mutate(confirmarExclusao.id); setConfirmarExclusao(null); }}>
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PAGE_CSS = `
  .topbar { display:flex; align-items:center; justify-content:space-between; padding:0 24px; height:56px; border-bottom:1px solid var(--border-color); background:var(--bg-surface); position:sticky; top:0; z-index:10; }
  .topbar-left { display:flex; align-items:center; gap:10px; }
  .topbar-title { font-size:18px; font-weight:700; color:var(--text-primary); }
  .topbar-actions { display:flex; gap:8px; }
  .btn { display:inline-flex; align-items:center; gap:6px; padding:8px 16px; border-radius:8px; font-size:14px; font-weight:500; cursor:pointer; border:none; transition:all 0.15s; }
  .btn:disabled { opacity:0.5; cursor:not-allowed; }
  .btn-primary { background:#0588A6; color:#fff; }
  .btn-primary:hover:not(:disabled) { background:#037a96; }
  .btn-outline { background:var(--bg-surface); color:var(--text-secondary); border:1px solid var(--border-strong); }
  .btn-outline:hover:not(:disabled) { background:var(--bg-hover); }
  .btn-ghost { background:transparent; color:var(--text-secondary); }
  .btn-ghost:hover:not(:disabled) { background:var(--bg-hover); }
  .btn-danger { background:#ef4444; color:#fff; }
  .btn-danger:hover:not(:disabled) { background:#dc2626; }
  .btn-sm { padding:5px 10px; font-size:13px; }
  .form-input { padding:8px 12px; border:1px solid var(--input-border); border-radius:8px; font-size:14px; outline:none; width:100%; box-sizing:border-box; background:var(--input-bg); color:var(--input-text); }
  .form-input:focus { border-color:#0588A6; box-shadow:0 0 0 2px rgba(5,136,166,0.18); }
  .form-select { padding:8px 12px; border:1px solid var(--input-border); border-radius:8px; font-size:14px; outline:none; width:100%; box-sizing:border-box; background:var(--input-bg); color:var(--input-text); }
  .form-select:focus { border-color:#0588A6; }
  input[type=number]::-webkit-inner-spin-button,
  input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  input[type=number] { -moz-appearance: textfield; }
`;
