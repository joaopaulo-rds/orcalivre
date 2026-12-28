// src/components/orcamento/ModalCalculadoraBDI.tsx
// Calculadora interativa de BDI — Fórmula Oficial Acórdão TCU 2622/2013

import { useState, useEffect, useMemo } from 'react';
import {
  PERFIS_BDI_TCU,
  calcularBdiTcu,
  formatarFormulaBdiTcu,
  formatarPctBr,
  getCprbPercentual,
  parseBdiDetalhes,
  type BdiDetalhesTcu,
  type PerfilBdiKey,
} from '../../lib/bdi';

interface ModalCalculadoraBDIProps {
  open: boolean;
  onClose: () => void;
  orcamento: {
    bdiPercentual?: number | null;
    bdiDetalhesJson?: string | null;
    desonerado?: boolean;
    totalSemBdi?: number | null;
  };
  onAplicar: (bdiPercentual: number, bdiDetalhesJson: string) => void;
  salvando?: boolean;
}

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ModalCalculadoraBDI({
  open,
  onClose,
  orcamento,
  onAplicar,
  salvando = false,
}: ModalCalculadoraBDIProps) {
  const [perfil, setPerfil] = useState<PerfilBdiKey>('construcao_edificios');
  const [ac, setAc] = useState('4');
  const [s, setS] = useState('0.4');
  const [g, setG] = useState('0.4');
  const [r, setR] = useState('1.27');
  const [df, setDf] = useState('1.23');
  const [l, setL] = useState('7.4');
  const [pis, setPis] = useState('0.65');
  const [cofins, setCofins] = useState('3');
  const [iss, setIss] = useState('3');
  const [cprbAtivo, setCprbAtivo] = useState(Boolean(orcamento.desonerado));

  useEffect(() => {
    if (!open) return;
    const salvo = parseBdiDetalhes(orcamento.bdiDetalhesJson);
    if (salvo) {
      setPerfil(salvo.perfil || 'personalizado');
      setAc(String(salvo.ac));
      setS(String(salvo.s));
      setG(String(salvo.g));
      setR(String(salvo.r));
      setDf(String(salvo.df));
      setL(String(salvo.l));
      setPis(String(salvo.pis));
      setCofins(String(salvo.cofins));
      setIss(String(salvo.iss));
      setCprbAtivo(getCprbPercentual(salvo.cprb) > 0);
    } else {
      const preset = PERFIS_BDI_TCU.construcao_edificios;
      setPerfil('construcao_edificios');
      setAc(String(preset.ac));
      setS(String(preset.s));
      setG(String(preset.g));
      setR(String(preset.r));
      setDf(String(preset.df));
      setL(String(preset.l));
      setPis(String(preset.pis));
      setCofins(String(preset.cofins));
      setIss(String(preset.iss));
      setCprbAtivo(Boolean(orcamento.desonerado));
    }
  }, [open, orcamento.bdiDetalhesJson, orcamento.desonerado]);

  function aplicarPreset(key: Exclude<PerfilBdiKey, 'personalizado'>) {
    const preset = PERFIS_BDI_TCU[key];
    setPerfil(key);
    setAc(String(preset.ac));
    setS(String(preset.s));
    setG(String(preset.g));
    setR(String(preset.r));
    setDf(String(preset.df));
    setL(String(preset.l));
    setPis(String(preset.pis));
    setCofins(String(preset.cofins));
    setIss(String(preset.iss));
  }

  const parseNum = (v: string) => {
    const n = parseFloat(v.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const valores = useMemo(() => ({
    ac: parseNum(ac),
    s: parseNum(s),
    g: parseNum(g),
    r: parseNum(r),
    df: parseNum(df),
    l: parseNum(l),
    pis: parseNum(pis),
    cofins: parseNum(cofins),
    iss: parseNum(iss),
    cprb: cprbAtivo ? 4.5 : 0,
  }), [ac, s, g, r, df, l, pis, cofins, iss, cprbAtivo]);

  const calculo = useMemo(() => calcularBdiTcu(valores), [valores]);
  const formula = useMemo(
    () => formatarFormulaBdiTcu({ ...valores, tributos: calculo.tributos }),
    [valores, calculo.tributos],
  );

  const faixas =
    perfil !== 'personalizado'
      ? PERFIS_BDI_TCU[perfil].faixas
      : PERFIS_BDI_TCU.construcao_edificios.faixas;

  const totalSemBdi = Number(orcamento.totalSemBdi ?? 0);
  const bdiArredondado = parseFloat(calculo.bdi.toFixed(2));
  const totalComBdiPreview = totalSemBdi * (1 + bdiArredondado / 100);

  function handleAplicar() {
    if (calculo.erro) return;
    const detalhes: BdiDetalhesTcu = {
      perfil,
      ac: valores.ac,
      s: valores.s,
      r: valores.r,
      g: valores.g,
      df: valores.df,
      l: valores.l,
      pis: valores.pis,
      cofins: valores.cofins,
      iss: valores.iss,
      cprb: valores.cprb,
      tributos: calculo.tributos,
      bdi: bdiArredondado,
      formula,
    };
    onAplicar(bdiArredondado, JSON.stringify(detalhes));
  }

  if (!open) return null;

  const marcarPersonalizado = () => setPerfil('personalizado');

  const inputStyle: React.CSSProperties = {
    width: '100%',
    border: '1px solid var(--input-border)',
    borderRadius: 7,
    padding: '7px 26px 7px 10px',
    fontSize: 13,
    fontFamily: "'DM Mono', monospace",
    color: 'var(--input-text)',
    background: 'var(--input-bg)',
    outline: 'none',
  };

  const renderCampo = (
    label: string,
    sigla: string,
    valor: string,
    setValor: (v: string) => void,
    dica?: string,
  ) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
        <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
          {label} <span style={{ color: 'var(--text-brand)', fontFamily: "'DM Mono', monospace" }}>({sigla})</span>
        </label>
        {dica && (
          <span style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{dica}</span>
        )}
      </div>
      <div style={{ position: 'relative' }}>
        <input
          type="number"
          min="0"
          step="0.01"
          value={valor}
          onChange={e => {
            setValor(e.target.value);
            marcarPersonalizado();
          }}
          style={inputStyle}
        />
        <span style={{ position: 'absolute', right: 9, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
          %
        </span>
      </div>
    </div>
  );

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
    >
      <div
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'var(--overlay-bg)', backdropFilter: 'blur(3px)' }}
      />
      <div
        onClick={e => e.stopPropagation()}
        style={{
          position: 'relative', background: 'var(--bg-surface)', borderRadius: 14,
          border: '1px solid var(--border-color)',
          width: '100%', maxWidth: 680, maxHeight: '92vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          boxShadow: 'var(--shadow-modal)',
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        {/* Cabeçalho gradiente azul-petróleo */}
        <div
          style={{
            background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            color: '#ffffff',
            flexShrink: 0,
          }}
        >
          <div style={{
            width: 34, height: 34, borderRadius: 9,
            background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14, fontWeight: 800,
          }}>
            %
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Calculadora de BDI — Metodologia TCU</div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.82)' }}>
              Acórdão TCU 2622/2013 · Detalhamento aplicado aos relatórios
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.85)', fontSize: 19, cursor: 'pointer', lineHeight: 1 }}
          >
            ✕
          </button>
        </div>

        {/* Corpo */}
        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Seletor rápido de perfil */}
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 8 }}>
              Perfil de Referência TCU
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {([
                { key: 'construcao_edificios', label: 'Construção de Edifícios' },
                { key: 'goinfra_obras_civis', label: 'GOINFRA (Obras Civis)' },
                { key: 'reforma', label: 'Reforma' },
                { key: 'fornecimento_materiais', label: 'Fornecimento' },
                { key: 'personalizado', label: 'Personalizado' },
              ] as Array<{ key: PerfilBdiKey; label: string }>).map(opt => {
                const ativo = perfil === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      if (opt.key === 'personalizado') setPerfil('personalizado');
                      else aplicarPreset(opt.key);
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: `1.5px solid ${ativo ? '#0588A6' : 'var(--border-strong)'}`,
                      background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-elevated)',
                      color: ativo ? 'var(--text-brand-strong)' : 'var(--text-secondary)',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {perfil !== 'personalizado' && (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.45 }}>
                {PERFIS_BDI_TCU[perfil].descricao}
              </div>
            )}
          </div>

          {/* Parcelas indiretas */}
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 8 }}>
              Custos Indiretos, Financeiros e Lucro
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {renderCampo(
                'Administração Central',
                'AC',
                ac,
                setAc,
                `TCU: ${faixas.ac.min.toFixed(2).replace('.', ',')}–${faixas.ac.max.toFixed(2).replace('.', ',')}%`,
              )}
              {renderCampo(
                'Risco',
                'R',
                r,
                setR,
                `TCU: ${faixas.r.min.toFixed(2).replace('.', ',')}–${faixas.r.max.toFixed(2).replace('.', ',')}%`,
              )}
              {renderCampo(
                'Seguro',
                'S',
                s,
                setS,
                `S+G TCU: ${faixas.sg.min.toFixed(2).replace('.', ',')}–${faixas.sg.max.toFixed(2).replace('.', ',')}%`,
              )}
              {renderCampo(
                'Garantia',
                'G',
                g,
                setG,
                `S+G atual: ${(valores.s + valores.g).toFixed(2).replace('.', ',')}%`,
              )}
              {renderCampo(
                'Despesas Financeiras',
                'DF',
                df,
                setDf,
                `TCU: ${faixas.df.min.toFixed(2).replace('.', ',')}–${faixas.df.max.toFixed(2).replace('.', ',')}%`,
              )}
              {renderCampo(
                'Lucro',
                'L',
                l,
                setL,
                `TCU: ${faixas.l.min.toFixed(2).replace('.', ',')}–${faixas.l.max.toFixed(2).replace('.', ',')}%`,
              )}
            </div>
          </div>

          {/* Tributos */}
          <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-color)', borderRadius: 10, padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                Tributos sobre Faturamento (I)
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-brand-strong)', fontFamily: "'DM Mono', monospace" }}>
                Total I = {formatarPctBr(calculo.tributos)}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 12 }}>
              {renderCampo('PIS', 'PIS', pis, setPis)}
              {renderCampo('COFINS', 'COFINS', cofins, setCofins)}
              {renderCampo('ISS', 'ISS', iss, setIss)}
            </div>

            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer',
              fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500,
              padding: '6px 10px', borderRadius: 8,
              background: cprbAtivo ? 'var(--bg-brand-soft)' : 'var(--bg-elevated)',
              border: `1px solid ${cprbAtivo ? 'var(--info-border)' : 'var(--border-strong)'}`,
            }}>
              <input
                type="checkbox"
                checked={cprbAtivo}
                onChange={e => setCprbAtivo(e.target.checked)}
                style={{ accentColor: '#0588A6', width: 15, height: 15 }}
              />
              <span>
                Incluir <strong>CPRB 4,50%</strong> (Desoneração da Folha)
                {orcamento.desonerado && (
                  <span style={{ marginLeft: 6, fontSize: 10.5, color: 'var(--text-brand-strong)', fontWeight: 600 }}>
                    • orçamento desonerado
                  </span>
                )}
              </span>
            </label>
          </div>

          {/* Resultado em tempo real */}
          <div style={{
            borderRadius: 10,
            border: `1.5px solid ${calculo.erro ? 'var(--red-border)' : 'var(--info-border)'}`,
            background: calculo.erro ? 'var(--red-bg)' : 'var(--info-bg)',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}>
            {calculo.erro ? (
              <div style={{ color: 'var(--red-text)', fontSize: 13, fontWeight: 600 }}>
                ⚠ {calculo.erro}
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--info-text)' }}>
                      BDI Calculado (Acórdão TCU 2622/2013)
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Faixa de referência: {formatarPctBr(faixas.bdi.min)} a {formatarPctBr(faixas.bdi.max)}
                    </div>
                  </div>
                  <div style={{
                    fontSize: 28, fontWeight: 800, color: 'var(--info-text)',
                    fontFamily: "'DM Mono', monospace", letterSpacing: '-0.02em', whiteSpace: 'nowrap',
                  }}>
                    {formatarPctBr(bdiArredondado)}
                  </div>
                </div>

                <div style={{
                  fontSize: 10.5, fontFamily: "'DM Mono', monospace",
                  color: 'var(--text-secondary)', background: 'var(--bg-surface)',
                  border: '1px solid var(--info-border)', borderRadius: 6,
                  padding: '6px 10px', overflowX: 'auto', whiteSpace: 'nowrap',
                }}>
                  {formula}
                </div>

                {totalSemBdi > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', paddingTop: 2 }}>
                    <span>Custo direto: <strong>{fmtMoeda(totalSemBdi)}</strong></span>
                    <span>Total com BDI: <strong style={{ color: 'var(--info-text)' }}>{fmtMoeda(totalComBdiPreview)}</strong></span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Rodapé */}
        <div style={{
          padding: '12px 22px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-subtle)',
          display: 'flex', justifyContent: 'flex-end', gap: 10, flexShrink: 0,
        }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={salvando}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleAplicar}
            disabled={Boolean(calculo.erro) || salvando}
            className="btn btn-primary"
            style={{ background: '#0588A6' }}
          >
            {salvando ? 'Aplicando...' : 'Aplicar ao Orçamento'}
          </button>
        </div>
      </div>
    </div>
  );
}
