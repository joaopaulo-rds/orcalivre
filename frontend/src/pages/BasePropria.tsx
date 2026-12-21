import { Fragment, useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { basePropiaApi, sinapiApi } from '../lib/api';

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
  color: '#475569',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
};

// ─── Modal: Buscar Insumo no SINAPI ──────────────────────────────────────────

interface ModalBuscarInsumoSinapiProps {
  onClose: () => void;
  onSelecionado: (insumo: {
    codigo: string; descricao: string; unidade: string;
    precoUnitario: number; tipo: string;
  }) => void;
}

function ModalBuscarInsumoSinapi({ onClose, onSelecionado }: ModalBuscarInsumoSinapiProps) {
  const [busca, setBusca] = useState('');
  const [uf, setUf] = useState('GO');
  const [tipoBusca, setTipoBusca] = useState<'insumos' | 'composicoes'>('insumos');
  const [resultados, setResultados] = useState<Array<{
    id: string; codigo: string; codigoSinapi?: string; descricao: string;
    unidade: string; precoUnitario?: number; usouFallbackSP?: boolean;
  }>>([]);
  const [buscando, setBuscando] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

  async function handleBuscar(novaPagina = 1) {
    if (!busca.trim()) return;
    setBuscando(true);
    try {
      if (tipoBusca === 'insumos') {
        const res = await sinapiApi.buscarInsumos({ busca, uf, page: novaPagina, limit: 15 });
        setResultados((res.data || []).map(i => ({
          id: i.id,
          codigo: i.codigo ?? '',
          codigoSinapi: i.codigo ?? '',
          descricao: i.descricao,
          unidade: i.unidade ?? '',
          precoUnitario: i.precoUnitario ? Number(i.precoUnitario) : undefined,
          usouFallbackSP: false,
        })));
        setTotal(res.meta?.total || 0);
        setTotalPages(res.meta?.totalPages || 1);
      } else {
        const res = await sinapiApi.buscarComposicoes({ busca, uf, page: novaPagina, limit: 15 });
        setResultados((res.data || []).map(c => ({
          id: c.id,
          codigo: c.codigoSinapi ?? '',
          codigoSinapi: c.codigoSinapi ?? '',
          descricao: c.descricao,
          unidade: c.unidade ?? '',
          precoUnitario: c.precoUnitario ? Number(c.precoUnitario) : undefined,
          usouFallbackSP: c.usouFallbackSP ?? false,
        })));
        setTotal(res.meta?.total || 0);
        setTotalPages(res.meta?.totalPages || 1);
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
      tipo: tipoBusca === 'insumos' ? 'MATERIAL' : 'MAO_DE_OBRA',
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '70vw', maxWidth: 900, height: '80vh' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0', flexShrink: 0 }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>🔍</div>
          <div style={{ flex: 1, color: '#fff', fontWeight: 700, fontSize: 16 }}>Buscar no SINAPI</div>
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>

        {/* Barra de busca */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
          {/* Tipo de busca */}
          <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 8, padding: 2 }}>
            <button onClick={() => setTipoBusca('insumos')} style={{
              padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 13, cursor: 'pointer',
              background: tipoBusca === 'insumos' ? '#0588A6' : 'transparent',
              color: tipoBusca === 'insumos' ? '#fff' : '#64748b', fontWeight: 500,
            }}>Insumos</button>
            <button onClick={() => setTipoBusca('composicoes')} style={{
              padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 13, cursor: 'pointer',
              background: tipoBusca === 'composicoes' ? '#0588A6' : 'transparent',
              color: tipoBusca === 'composicoes' ? '#fff' : '#64748b', fontWeight: 500,
            }}>Composições</button>
          </div>
          {/* UF */}
          <select value={uf} onChange={e => setUf(e.target.value)}
            style={{ padding: '7px 10px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13, background: '#fff' }}>
            {UFS.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
          {/* Campo de busca */}
          <input style={{ flex: 1, minWidth: 200, padding: '7px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13 }}
            placeholder="Buscar insumo ou composição no SINAPI..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleBuscar(1)}
            autoFocus />
          <button onClick={() => handleBuscar(1)} disabled={buscando || !busca.trim()}
            style={{ padding: '7px 16px', borderRadius: 8, background: '#0588A6', color: '#fff', border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            {buscando ? '...' : 'Buscar'}
          </button>
        </div>

        {/* Total */}
        {total > 0 && (
          <div style={{ padding: '6px 20px', fontSize: 12, color: '#64748b', borderBottom: '1px solid #f1f5f9', flexShrink: 0 }}>
            {total} resultado{total !== 1 ? 's' : ''} encontrado{total !== 1 ? 's' : ''}
          </div>
        )}

        {/* Resultados */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {!buscando && resultados.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>
              {busca ? 'Nenhum resultado encontrado' : 'Digite um termo e pressione Buscar'}
            </div>
          )}
          {resultados.map(item => (
            <div key={item.id} style={{ padding: '10px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, fontFamily: 'monospace', color: '#0588A6', fontWeight: 600 }}>{item.codigo}</span>
                  {item.usouFallbackSP && (
                    <span style={{ fontSize: 10, fontWeight: 700, background: '#fef3c7', color: '#92400e', padding: '1px 5px', borderRadius: 3 }}>ref. SP</span>
                  )}
                </div>
                <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>{item.descricao}</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>
                  {item.unidade}
                  {item.precoUnitario ? ` · R$ ${Number(item.precoUnitario).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}
                </div>
              </div>
              <button onClick={() => handleSelecionar(item)}
                style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid #0588A6', background: '#0588A6', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                + Usar
              </button>
            </div>
          ))}
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: '10px 0', borderTop: '1px solid #e2e8f0', flexShrink: 0 }}>
            <button onClick={() => handleBuscar(page - 1)} disabled={page === 1 || buscando}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', fontSize: 13 }}>← Anterior</button>
            <span style={{ fontSize: 13, color: '#64748b', padding: '5px 12px' }}>{page} / {totalPages}</span>
            <button onClick={() => handleBuscar(page + 1)} disabled={page === totalPages || buscando}
              style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', fontSize: 13 }}>Próxima →</button>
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
    background: tipo === 'MATERIAL' ? '#dbeafe' : tipo === 'MAO_DE_OBRA' ? '#dcfce7' : '#fef3c7',
    color: tipo === 'MATERIAL' ? '#1d4ed8' : tipo === 'MAO_DE_OBRA' ? '#166534' : '#92400e',
  });
  const tipoLabel = (tipo: string) => tipo === 'MATERIAL' ? 'MAT' : tipo === 'MAO_DE_OBRA' ? 'MO' : 'EQP';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}
        style={{ width: '80vw', maxWidth: 1100, maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>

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
        <div style={{ padding: '16px 24px', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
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
        <div style={{ padding: '10px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, background: '#f8fafc' }}>
          <span style={{ ...labelStyle, fontSize: 11 }}>INSUMOS {insumos.length > 0 && `(${insumos.length})`}</span>
          {!adicionandoInsumo && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setModalBuscarSinapi(true)}>🔍 Buscar no SINAPI</button>
              <button className="btn btn-outline btn-sm" onClick={() => setAdicionandoInsumo(true)}>+ Manual</button>
            </div>
          )}
        </div>

        {/* Tabela de insumos — com scroll */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {insumos.length === 0 && !adicionandoInsumo && (
            <div style={{ padding: '32px 24px', textAlign: 'center', color: '#94a3b8', fontSize: 13, fontStyle: 'italic' }}>
              Nenhum insumo adicionado
            </div>
          )}
          {insumos.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  {['TIPO', 'DESCRIÇÃO', 'UN', 'COEF.', 'R$/UN', 'TOTAL', ''].map(col => (
                    <th key={col} style={{ padding: '8px 12px', fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: col === 'TOTAL' || col === 'R$/UN' ? 'right' : 'left', borderBottom: '1px solid #e2e8f0' }}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {insumos.map(ins => (
                  <tr key={ins.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3, ...tipoBadge(ins.tipo) }}>
                        {tipoLabel(ins.tipo)}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: 13, color: '#1e293b' }}>{ins.descricao}</td>
                    <td style={{ padding: '10px 12px', fontSize: 12, color: '#64748b' }}>{ins.unidade}</td>
                    <td style={{ padding: '6px 12px' }}>
                      <input
                        type="number"
                        value={ins.coeficiente}
                        onChange={e => setInsumos(prev => prev.map(item =>
                          item.id === ins.id ? { ...item, coeficiente: parseFloat(e.target.value) || 0 } : item
                        ))}
                        style={{ width: 70, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 12, textAlign: 'right' }}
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
                          style={{ width: 90, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 12, textAlign: 'right' }}
                        />
                        {ins.usouFallbackSP && (
                          <span style={{ fontSize: 10, fontWeight: 700, background: '#fef3c7', color: '#92400e', padding: '1px 5px', borderRadius: 3, whiteSpace: 'nowrap' }}>
                            ref. SP
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: 12, fontWeight: 600, color: '#059669', textAlign: 'right' }}>{fmtMoeda(ins.coeficiente * ins.precoUnitario)}</td>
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
            <div style={{ background: '#f0fdf4', borderTop: '1px solid #bbf7d0', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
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
        <div style={{ padding: '14px 24px', borderTop: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, background: '#fff' }}>
          <div style={{ fontSize: 13, color: '#475569' }}>
            {insumos.length > 0
              ? <>Total: <strong style={{ color: '#059669', fontSize: 15 }}>{fmtMoeda(totalInsumos)}</strong></>
              : <span style={{ color: '#94a3b8' }}>Sem insumos</span>
            }
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {error && <span style={{ fontSize: 12, color: '#dc2626', alignSelf: 'center' }}>{error}</span>}
            <button className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancelar</button>
            <button className="btn btn-primary" onClick={handleSubmit} disabled={!descricao.trim() || !unidade.trim() || loading}>
              {loading ? 'Salvando...' : editando ? '✓ Salvar' : '+ Criar'}
            </button>
          </div>
        </div>
      </div>

      {modalBuscarSinapi && (
        <ModalBuscarInsumoSinapi
          onClose={() => setModalBuscarSinapi(false)}
          onSelecionado={(insumo) => {
            setInsumos(prev => [...prev, {
              id: `temp-${Date.now()}`,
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

// ─── Modal: Importar do SINAPI ────────────────────────────────────────────────

interface ModalImportarSinapiProps {
  onClose: () => void;
  onImportado: () => void;
}

function ModalImportarSinapi({ onClose, onImportado }: ModalImportarSinapiProps) {
  const [busca, setBusca] = useState('');
  const [uf, setUf] = useState('GO');
  const [resultados, setResultados] = useState<Array<{ id: string; codigo: string; descricao: string; unidade: string; precoUnitario?: number }>>([]);
  const [buscando, setBuscando] = useState(false);
  const [importando, setImportando] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResultados, setTotalResultados] = useState(0);

  async function handleBuscar(novaPagina = 1) {
    if (!busca.trim()) return;
    setBuscando(true);
    try {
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
    } catch {
      setResultados([]);
    } finally {
      setBuscando(false);
    }
  }

  async function handleImportar(item: { id: string; codigo: string; descricao: string; unidade: string; precoUnitario?: number }) {
    setImportando(item.id);
    try {
      // Buscar detalhamento completo da composição SINAPI
      const detalhe = await sinapiApi.detalheComposicao(item.codigo, uf);

      // Montar insumos a partir dos itens analíticos
      const insumos = (detalhe.itens || []).map((it: { itemTipo: string; itemCodigo: string; itemDescricao?: string; unidade?: string; coeficiente: string | number; precoUnitario?: string | number | null; usouFallbackSP?: boolean }) => ({
        codigo: it.itemCodigo,
        descricao: it.itemDescricao || it.itemCodigo,
        unidade: it.unidade || 'UN',
        coeficiente: parseFloat(String(it.coeficiente)) || 1,
        precoUnitario: it.precoUnitario ? parseFloat(String(it.precoUnitario)) : 0,
        tipo: it.itemTipo === 'COMPOSICAO' ? 'MAO_DE_OBRA' : 'MATERIAL',
        usouFallbackSP: it.usouFallbackSP ?? false,
      }));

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
      <div className="relative bg-white rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}
        style={{ width: '70vw', maxWidth: 1000, maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: '12px 12px 0 0' }}>
          <div style={{ width: 32, height: 32, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>📥</div>
          <div style={{ flex: 1, color: '#fff', fontWeight: 700, fontSize: 16 }}>Importar do SINAPI</div>
          <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.8)', background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: 8 }}>
          <select
            value={uf}
            onChange={e => setUf(e.target.value)}
            style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14, background: '#fff' }}
          >
            {['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'].map(u => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
          <input className="form-input" value={busca} onChange={e => setBusca(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleBuscar()}
            placeholder="Buscar composição no SINAPI..." style={{ flex: 1 }} autoFocus />
          <button className="btn btn-primary" onClick={() => handleBuscar()} disabled={buscando}>
            {buscando ? '...' : '🔍 Buscar'}
          </button>
        </div>
        {totalResultados > 0 && (
          <div style={{ padding: '6px 24px', fontSize: 12, color: '#64748b', borderBottom: '1px solid #f1f5f9' }}>
            {totalResultados} resultado{totalResultados !== 1 ? 's' : ''} encontrado{totalResultados !== 1 ? 's' : ''}
          </div>
        )}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {resultados.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>
              {buscando ? 'Buscando...' : 'Digite um termo e pressione Buscar'}
            </div>
          )}
          {resultados.map(item => (
            <div key={item.id} style={{ padding: '12px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: '#0588A6', fontFamily: 'monospace', fontWeight: 600 }}>{item.codigo}</div>
                <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>{item.descricao}</div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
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
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: '12px 0', borderTop: '1px solid #e2e8f0' }}>
              <button className="btn btn-ghost btn-sm" onClick={() => handleBuscar(page - 1)} disabled={page === 1 || buscando}>← Anterior</button>
              <span style={{ fontSize: 13, color: '#64748b', padding: '6px 12px' }}>{page} / {totalPages}</span>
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <style>{PAGE_CSS}</style>

      {/* Topbar */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Base Própria</div>
          {data && (
            <span style={{ fontSize: 12, color: '#64748b', background: '#f1f5f9', padding: '2px 10px', borderRadius: 20, whiteSpace: 'nowrap' }}>
              {total} composição{total !== 1 ? 'ões' : ''}
            </span>
          )}
        </div>
        <div className="topbar-actions">
          <button className="btn btn-outline btn-sm" onClick={() => setModalImportar(true)}>📥 Importar do SINAPI</button>
          <button className="btn btn-primary btn-sm" onClick={() => setModalNovaComposicao(true)}>+ Nova Composição</button>
        </div>
      </div>

      {/* Barra de busca */}
      <div style={{ padding: '12px 24px', borderBottom: '1px solid #e2e8f0', background: '#fff', flexShrink: 0, display: 'flex', gap: 12 }}>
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
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#94a3b8' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🧱</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: '#475569', marginBottom: 8 }}>
              {buscaDebounced ? 'Nenhuma composição encontrada' : 'Nenhuma composição cadastrada'}
            </div>
            <div style={{ fontSize: 14, marginBottom: 24 }}>
              {buscaDebounced ? 'Tente outros termos de busca' : 'Crie uma composição própria ou importe do SINAPI'}
            </div>
            {!buscaDebounced && (
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                <button className="btn btn-outline" onClick={() => setModalImportar(true)}>📥 Importar do SINAPI</button>
                <button className="btn btn-primary" onClick={() => setModalNovaComposicao(true)}>+ Nova Composição</button>
              </div>
            )}
          </div>
        )}

        {/* Tabela */}
        {composicoes.length > 0 && (
          <div style={{ margin: '16px 24px', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  {['CÓDIGO', 'DESCRIÇÃO', 'UN', 'INSUMOS', 'PREÇO UNIT.', 'AÇÕES'].map(col => (
                    <th key={col} style={{
                      padding: '10px 16px', fontSize: 11, fontWeight: 700, color: '#64748b',
                      textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: col === 'PREÇO UNIT.' ? 'right' : col === 'AÇÕES' ? 'center' : 'left',
                      background: '#f8fafc', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, zIndex: 10,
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
                        style={{ cursor: 'pointer', background: aberta ? '#e8f7fa' : '#fff', borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                        onMouseEnter={e => { if (!aberta) (e.currentTarget as HTMLTableRowElement).style.background = '#f8fafc' }}
                        onMouseLeave={e => { if (!aberta) (e.currentTarget as HTMLTableRowElement).style.background = '#fff' }}
                      >
                        <td style={{ padding: '12px 16px', fontSize: 12, fontFamily: 'monospace', color: '#0588A6', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 10, color: '#94a3b8', transition: 'transform 0.2s', transform: aberta ? 'rotate(90deg)' : 'none', display: 'inline-block' }}>▶</span>
                            {comp.codigo || '—'}
                          </div>
                        </td>
                        <td style={{ padding: '12px 16px', color: '#1e293b', fontSize: 13 }}>
                          <div style={{ fontWeight: 500 }}>{comp.descricao}</div>
                          {comp.observacoes && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{comp.observacoes}</div>}
                          <span style={{ fontSize: 10, fontWeight: 700, background: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: 3, marginTop: 3, display: 'inline-block' }}>PRÓPRIA</span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 12, color: '#64748b', textAlign: 'left' }}>{comp.unidade}</td>
                        <td style={{ padding: '12px 16px', fontSize: 12, color: '#64748b', textAlign: 'left' }}>
                          {comp.insumos.length} insumo{comp.insumos.length !== 1 ? 's' : ''}
                        </td>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: '#059669', textAlign: 'right', whiteSpace: 'nowrap' }}>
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
                          <td colSpan={6} style={{ padding: 0, background: '#e8f7fa', borderBottom: '2px solid #d0eef4' }}>
                            {comp.insumos.length === 0 ? (
                              <div style={{ padding: '12px 48px', fontSize: 13, color: '#94a3b8', fontStyle: 'italic' }}>
                                Nenhum insumo — clique em ✏️ para adicionar
                              </div>
                            ) : (
                              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                  <tr style={{ background: '#e8f7fa' }}>
                                    {['TIPO', 'CÓDIGO', 'DESCRIÇÃO', 'UN', 'COEF.', 'R$/UN', 'TOTAL'].map(col => (
                                      <th key={col} style={{ padding: '6px 12px', fontSize: 10, fontWeight: 700, color: '#0588A6', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'left' }}>{col}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {comp.insumos.map(ins => (
                                    <tr key={ins.id} style={{ borderBottom: '1px solid #d0eef4' }}>
                                      <td style={{ padding: '8px 12px' }}>
                                        <span style={{
                                          fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3,
                                          background: ins.tipo === 'MATERIAL' ? '#dbeafe' : ins.tipo === 'MAO_DE_OBRA' ? '#dcfce7' : '#fef3c7',
                                          color: ins.tipo === 'MATERIAL' ? '#1d4ed8' : ins.tipo === 'MAO_DE_OBRA' ? '#166534' : '#92400e',
                                        }}>
                                          {ins.tipo === 'MATERIAL' ? 'MAT' : ins.tipo === 'MAO_DE_OBRA' ? 'MO' : 'EQP'}
                                        </span>
                                      </td>
                                      <td style={{ padding: '8px 12px', fontSize: 11, fontFamily: 'monospace', color: '#0588A6' }}>{ins.codigo || '—'}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, color: '#334155' }}>{ins.descricao}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 11, color: '#64748b' }}>{ins.unidade}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, color: '#475569' }}>× {ins.coeficiente}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, color: '#475569' }}>{fmtMoeda(ins.precoUnitario)}</td>
                                      <td style={{ padding: '8px 12px', fontSize: 12, fontWeight: 600, color: '#059669' }}>{fmtMoeda(ins.coeficiente * ins.precoUnitario)}</td>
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
            <span style={{ fontSize: 13, color: '#64748b', padding: '6px 12px' }}>{page} / {totalPages}</span>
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
        <ModalImportarSinapi onClose={() => setModalImportar(false)} onImportado={invalidar} />
      )}
      {confirmarExclusao && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setConfirmarExclusao(null)} />
          <div className="relative bg-white rounded-xl shadow-2xl p-6" style={{ width: 400 }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Excluir composição?</div>
            <div style={{ fontSize: 14, color: '#475569', marginBottom: 20 }}>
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
  .topbar { display:flex; align-items:center; justify-content:space-between; padding:0 24px; height:56px; border-bottom:1px solid #e2e8f0; background:#fff; position:sticky; top:0; z-index:10; }
  .topbar-left { display:flex; align-items:center; gap:10px; }
  .topbar-title { font-size:18px; font-weight:700; color:#1e293b; }
  .topbar-actions { display:flex; gap:8px; }
  .btn { display:inline-flex; align-items:center; gap:6px; padding:8px 16px; border-radius:8px; font-size:14px; font-weight:500; cursor:pointer; border:none; transition:all 0.15s; }
  .btn:disabled { opacity:0.5; cursor:not-allowed; }
  .btn-primary { background:#0588A6; color:#fff; }
  .btn-primary:hover:not(:disabled) { background:#037a96; }
  .btn-outline { background:#fff; color:#374151; border:1px solid #d1d5db; }
  .btn-outline:hover:not(:disabled) { background:#f9fafb; }
  .btn-ghost { background:transparent; color:#374151; }
  .btn-ghost:hover:not(:disabled) { background:#f1f5f9; }
  .btn-danger { background:#ef4444; color:#fff; }
  .btn-danger:hover:not(:disabled) { background:#dc2626; }
  .btn-sm { padding:5px 10px; font-size:13px; }
  .form-input { padding:8px 12px; border:1px solid #d1d5db; border-radius:8px; font-size:14px; outline:none; width:100%; box-sizing:border-box; }
  .form-input:focus { border-color:#0588A6; box-shadow:0 0 0 2px rgba(5,136,166,0.1); }
  .form-select { padding:8px 12px; border:1px solid #d1d5db; border-radius:8px; font-size:14px; outline:none; width:100%; box-sizing:border-box; background:#fff; }
  .form-select:focus { border-color:#0588A6; }
  input[type=number]::-webkit-inner-spin-button,
  input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  input[type=number] { -moz-appearance: textfield; }
`;
