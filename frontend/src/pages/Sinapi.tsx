// src/pages/Sinapi.tsx
// ============================================================
// Página de consulta à base SINAPI/TCPO.
// Consome GET /api/insumos?busca=&estado=&fonte=&page=&limit=
// Renderizada dentro do AppShell (sidebar inclusa via main.tsx).
// ============================================================

import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { insumosApi } from '../lib/api';
import type { Insumo } from '../lib/api';

// ─── Lista de UFs brasileiras ──────────────────────────────
const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO',
  'MA','MT','MS','MG','PA','PB','PR','PE','PI',
  'RJ','RN','RS','RO','RR','SC','SP','SE','TO',
];

const LIMIT = 20;

// ─── Formatação ────────────────────────────────────────────
function fmtBRL(v: number | null | undefined): string {
  if (v == null) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ─── Componente principal ───────────────────────────────────
export default function SinapiPage() {
  const [busca, setBusca]         = useState('');
  const [buscaAtiva, setBuscaAtiva] = useState('');
  const [estado, setEstado]       = useState('');
  const [fonte, setFonte]         = useState('');
  const [page, setPage]           = useState(1);

  // Debounce de 400ms para busca em tempo real
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setBuscaAtiva(busca.trim());
      setPage(1);
    }, 400);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [busca]);

  // Resetar página ao mudar filtros de select
  useEffect(() => { setPage(1); }, [estado, fonte]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['sinapi', buscaAtiva, estado, fonte, page],
    queryFn: () => insumosApi.buscar({
      busca: buscaAtiva || undefined,
      estado: estado || undefined,
      fonte: fonte || undefined,
      page,
      limit: LIMIT,
    }),
    // Não busca se não houver nenhum filtro ativo
    enabled: !!(buscaAtiva || estado || fonte),
  });

  const insumos    = data?.data ?? [];
  const meta       = data?.meta;
  const totalPages = meta?.totalPages ?? 1;
  const total      = meta?.total ?? 0;
  const semFiltro  = !buscaAtiva && !estado && !fonte;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'DM Sans', sans-serif" }}>

      {/* ── Topbar ── */}
      <div className="topbar">
        <div className="topbar-left">
          <div className="topbar-breadcrumb">
            <span>Ferramentas</span>
            <span>›</span>
          </div>
          <div className="topbar-title">Base SINAPI / TCPO</div>
        </div>
        {meta && (
          <div style={{ fontSize: 12, color: 'var(--slate-500)' }}>
            {total.toLocaleString('pt-BR')} resultado{total !== 1 ? 's' : ''}
          </div>
        )}
      </div>

      {/* ── Filtros ── */}
      <div style={{
        background: 'white',
        borderBottom: '1px solid var(--slate-200)',
        padding: '14px 24px',
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        flexShrink: 0,
      }}>
        {/* Campo de busca */}
        <div style={{ flex: 1, position: 'relative' }}>
          <span style={{
            position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
            color: 'var(--slate-400)', fontSize: 14, pointerEvents: 'none',
          }}>🔍</span>
          <input
            type="text"
            placeholder="Buscar por descrição ou código SINAPI..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            style={{
              width: '100%',
              paddingLeft: 36, paddingRight: 12, paddingTop: 9, paddingBottom: 9,
              border: '1.5px solid var(--slate-200)',
              borderRadius: 8,
              fontSize: 14,
              fontFamily: 'inherit',
              color: 'var(--slate-800)',
              outline: 'none',
              transition: 'border-color .15s',
            }}
            onFocus={e => (e.target.style.borderColor = 'var(--purple-400)')}
            onBlur={e => (e.target.style.borderColor = 'var(--slate-200)')}
          />
        </div>

        {/* Select Estado */}
        <select
          value={estado}
          onChange={e => setEstado(e.target.value)}
          style={selectStyle}
        >
          <option value="">Todos os estados</option>
          {UFS.map(uf => (
            <option key={uf} value={uf}>{uf}</option>
          ))}
        </select>

        {/* Select Fonte */}
        <select
          value={fonte}
          onChange={e => setFonte(e.target.value)}
          style={selectStyle}
        >
          <option value="">SINAPI + TCPO</option>
          <option value="SINAPI">Apenas SINAPI</option>
          <option value="TCPO">Apenas TCPO</option>
        </select>

        {/* Limpar filtros */}
        {(buscaAtiva || estado || fonte) && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { setBusca(''); setBuscaAtiva(''); setEstado(''); setFonte(''); setPage(1); }}
          >
            ✕ Limpar
          </button>
        )}
      </div>

      {/* ── Conteúdo ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 24px 24px' }}>

        {/* Estado inicial — sem filtro */}
        {semFiltro && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 360, gap: 12 }}>
            <div style={{ fontSize: 48 }}>⬡</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--slate-700)' }}>Base SINAPI / TCPO</div>
            <div style={{ fontSize: 14, color: 'var(--slate-500)', textAlign: 'center', maxWidth: 380 }}>
              Use o campo de busca acima para pesquisar insumos por descrição ou código.
              Filtre por estado (UF) e fonte para resultados mais precisos.
            </div>
          </div>
        )}

        {/* Loading */}
        {!semFiltro && isLoading && (
          <div className="skeleton-wrap" style={{ paddingTop: 24 }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="skeleton-row" key={i}>
                <div className="skel" style={{ width: 80 }} />
                <div className="skel" style={{ flex: 1 }} />
                <div className="skel" style={{ width: 40 }} />
                <div className="skel" style={{ width: 90 }} />
                <div className="skel" style={{ width: 40 }} />
                <div className="skel" style={{ width: 55 }} />
              </div>
            ))}
          </div>
        )}

        {/* Erro */}
        {!semFiltro && isError && (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--red-600)', fontSize: 14 }}>
            Erro ao carregar dados. Verifique se o servidor está rodando.
          </div>
        )}

        {/* Resultados */}
        {!semFiltro && !isLoading && !isError && (
          <>
            {insumos.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 280, gap: 10 }}>
                <div style={{ fontSize: 36 }}>🔍</div>
                <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--slate-600)' }}>Nenhum insumo encontrado</div>
                <div style={{ fontSize: 13, color: 'var(--slate-500)' }}>Tente outros termos ou remova os filtros.</div>
              </div>
            ) : (
              <>
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--slate-50)', borderBottom: '1px solid var(--slate-200)' }}>
                      {(['Código', 'Descrição', 'UN', 'Preço Unit. (Desonerado)', 'Estado', 'Fonte'] as const).map(col => (
                        <th key={col} style={{
                          padding: '10px 12px', textAlign: col === 'Preço Unit. (Desonerado)' ? 'right' : 'left',
                          fontWeight: 600, fontSize: 11, color: 'var(--slate-500)',
                          letterSpacing: '0.05em', textTransform: 'uppercase',
                          whiteSpace: 'nowrap',
                        }}>
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {insumos.map((ins: Insumo) => (
                      <tr
                        key={ins.id}
                        style={{ borderBottom: '1px solid var(--slate-100)', transition: 'background .1s' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--slate-50)')}
                        onMouseLeave={e => (e.currentTarget.style.background = '')}
                      >
                        <td style={{ padding: '10px 12px', color: 'var(--purple-600)', fontWeight: 600, whiteSpace: 'nowrap', fontFamily: "'DM Mono', monospace" }}>
                          {ins.codigo || '—'}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--slate-700)', maxWidth: 420 }}>
                          {ins.descricao}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--slate-500)', whiteSpace: 'nowrap' }}>
                          {ins.unidade || '—'}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: "'DM Mono', monospace", color: ins.precoDesonerado ? 'var(--slate-800)' : 'var(--slate-400)', whiteSpace: 'nowrap' }}>
                          {fmtBRL(ins.precoDesonerado)}
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--slate-500)', whiteSpace: 'nowrap' }}>
                          {ins.estado || '—'}
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center',
                            padding: '2px 8px', borderRadius: 20,
                            fontSize: 11, fontWeight: 600,
                            background: ins.fonte === 'SINAPI' ? 'var(--blue-100)' : 'var(--amber-100)',
                            color: ins.fonte === 'SINAPI' ? 'var(--blue-600)' : 'var(--amber-600)',
                          }}>
                            {ins.fonte}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Paginação */}
                {totalPages > 1 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, padding: '0 4px' }}>
                    <div style={{ fontSize: 12, color: 'var(--slate-500)' }}>
                      Página {page} de {totalPages} · {total.toLocaleString('pt-BR')} resultados
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn btn-outline btn-sm"
                        disabled={page <= 1}
                        onClick={() => setPage(p => Math.max(1, p - 1))}
                      >
                        ← Anterior
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        disabled={page >= totalPages}
                        onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                      >
                        Próxima →
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Estilo compartilhado dos selects ──────────────────────
const selectStyle: React.CSSProperties = {
  padding: '9px 32px 9px 12px',
  border: '1.5px solid var(--slate-200)',
  borderRadius: 8,
  fontSize: 13,
  fontFamily: "'DM Sans', sans-serif",
  color: 'var(--slate-700)',
  background: 'white',
  outline: 'none',
  cursor: 'pointer',
  appearance: 'none',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2394a3b8' stroke-width='1.5' fill='none'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 10px center',
  minWidth: 140,
};
