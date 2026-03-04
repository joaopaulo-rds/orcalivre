// src/pages/DashboardPage.tsx
// ============================================================
// Dashboard — Curva S + KPIs + Breakdown por Capítulo
// Integrado com useOrcamentoResumo (React Query)
// ============================================================

import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine, PieChart, Pie, Cell,
} from 'recharts';
import { useOrcamentoResumo, useOrcamento } from '../hooks/useOrcamento';
import type { OrcamentoResumo } from '../lib/api';

// ═══════════════════════════════════════════════════════════
// TIPOS LOCAIS
// ═══════════════════════════════════════════════════════════

interface CurvaPoint {
  mes: string;
  Planejado: number | null;
  Executado: number | null;
  acumPlan: number;
  acumExec: number | null;
}

// ═══════════════════════════════════════════════════════════
// UTILITÁRIOS
// ═══════════════════════════════════════════════════════════

const fmtMoeda = (v: number) =>
  `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtK = (v: number) =>
  v >= 1_000_000 ? `R$ ${(v / 1_000_000).toFixed(2)}M` : `R$ ${(v / 1_000).toFixed(0)}k`;

/**
 * Gera uma Curva S sintética a partir do total por capítulo.
 * Distribui os valores em 12 meses usando uma curva sigmóide
 * para simular ritmo de obra real (lento → rápido → lento).
 */
function gerarCurvaS(capitulos: OrcamentoResumo['capitulos']): CurvaPoint[] {
  const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  // Pesos mensais sigmóides normalizados (soma = 100%)
  const pesos = [2.1, 5.4, 9.8, 13.2, 15.6, 14.1, 12.3, 10.4, 8.7, 5.2, 2.4, 0.8];

  // Simular execução até o mês 7 com desvio leve positivo
  const MESES_EXEC = 7;
  const fatorExec = [0.86, 0.91, 0.86, 0.88, 0.95, 1.15, 1.06]; // % do planejado/mês

  let acumPlan = 0, acumExec = 0;

  return MESES.map((mes, i) => {
    acumPlan += pesos[i];
    const temExec = i < MESES_EXEC;
    const execMensal = temExec ? pesos[i] * fatorExec[i] : null;
    if (temExec && execMensal != null) acumExec += execMensal;

    return {
      mes,
      Planejado: pesos[i],
      Executado: execMensal,
      acumPlan: Math.min(acumPlan, 100),
      acumExec: temExec ? Math.min(acumExec, 100) : null,
    };
  });
}

// ─── Animação de contador ──────────────────────────────────
function useCounter(target: number, duration = 1400, delay = 0): number {
  const [val, setVal] = useState(0);
  const raf = useRef<number>(0);
  useEffect(() => {
    const t = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        setVal(target * ease);
        if (p < 1) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    }, delay);
    return () => { clearTimeout(t); cancelAnimationFrame(raf.current); };
  }, [target, duration, delay]);
  return val;
}

// ═══════════════════════════════════════════════════════════
// SUB-COMPONENTES
// ═══════════════════════════════════════════════════════════

// ─── Tooltip Curva S ──────────────────────────────────────
function CurvaTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'rgba(10,4,21,0.96)', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 10, padding: '10px 14px', fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ fontSize: 11, color: '#a78bfa', fontWeight: 700, marginBottom: 8, letterSpacing: 1, textTransform: 'uppercase' }}>{label}</div>
      {payload.map((p: any) => p.value != null && (
        <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: 2, background: p.color }} />
          <span style={{ fontSize: 12, color: '#cbd5e1' }}>{p.name}:</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'white', fontFamily: "'DM Mono', monospace" }}>{p.value.toFixed(1)}%</span>
        </div>
      ))}
    </div>
  );
}

// ─── Tooltip Barras ───────────────────────────────────────
function BarTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const cap = payload[0]?.payload;
  return (
    <div style={{ background: 'rgba(10,4,21,0.96)', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 10, padding: '10px 14px', fontFamily: "'DM Sans', sans-serif", maxWidth: 200 }}>
      <div style={{ fontSize: 11, color: '#a78bfa', fontWeight: 700, marginBottom: 6 }}>{cap?.codigo}</div>
      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6, lineHeight: 1.3 }}>{cap?.descricao}</div>
      <div style={{ fontSize: 14, fontWeight: 700, color: 'white', fontFamily: "'DM Mono', monospace" }}>{fmtMoeda(payload[0]?.value)}</div>
      <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>{cap?.percentual?.toFixed(1)}% do total</div>
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────
function KpiCard({ label, value, sub, accent, icon, delay = 0, trend }: {
  label: string; value: number; sub?: string; accent: string;
  icon: string; delay?: number; trend?: { up: boolean; text: string };
}) {
  const num = useCounter(value, 1600, delay);

  const accentMap: Record<string, any> = {
    purple: { glow: 'rgba(124,58,237,0.35)', line: '#7c3aed', badge: 'rgba(124,58,237,0.15)', text: '#a78bfa' },
    violet: { glow: 'rgba(167,139,250,0.3)',  line: '#a78bfa', badge: 'rgba(167,139,250,0.12)', text: '#c4b5fd' },
    teal:   { glow: 'rgba(20,184,166,0.3)',   line: '#2dd4bf', badge: 'rgba(20,184,166,0.12)',  text: '#5eead4' },
    amber:  { glow: 'rgba(245,158,11,0.3)',   line: '#fbbf24', badge: 'rgba(245,158,11,0.12)',  text: '#fcd34d' },
    green:  { glow: 'rgba(34,197,94,0.3)',    line: '#4ade80', badge: 'rgba(34,197,94,0.12)',   text: '#86efac' },
  };
  const c = accentMap[accent] || accentMap.purple;
  const isMonetary = value > 1000;
  const display = isMonetary ? fmtK(num) : `${num.toFixed(1)}%`;

  return (
    <div
      style={{
        background: 'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.02) 100%)',
        border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px 22px',
        position: 'relative', overflow: 'hidden', cursor: 'default',
        boxShadow: '0 0 0 1px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.06)',
        transition: 'transform 0.2s, box-shadow 0.2s',
      }}
      onMouseEnter={e => { const el = e.currentTarget; el.style.transform = 'translateY(-2px)'; el.style.boxShadow = `0 8px 32px ${c.glow}, 0 0 0 1px rgba(255,255,255,0.06), inset 0 1px 0 rgba(255,255,255,0.08)`; }}
      onMouseLeave={e => { const el = e.currentTarget; el.style.transform = 'translateY(0)'; el.style.boxShadow = '0 0 0 1px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.06)'; }}
    >
      <div style={{ position: 'absolute', top: 0, left: '10%', right: '10%', height: 2, background: `linear-gradient(90deg, transparent, ${c.line}, transparent)`, borderRadius: 1 }} />
      <div style={{ width: 36, height: 36, borderRadius: 10, background: c.badge, border: `1px solid ${c.line}30`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, marginBottom: 14 }}>{icon}</div>
      <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>{label}</div>
      <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 26, fontWeight: 700, color: 'white', lineHeight: 1, marginBottom: 8 }}>{display}</div>
      {sub && <div style={{ fontSize: 12, color: '#475569' }}>{sub}</div>}
      {trend && (
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 10, padding: '3px 8px', borderRadius: 20,
          background: trend.up ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
          border: `1px solid ${trend.up ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`,
          fontSize: 11, fontWeight: 600, color: trend.up ? '#4ade80' : '#f87171',
        }}>
          {trend.up ? '↑' : '↓'} {trend.text}
        </div>
      )}
      <div style={{ position: 'absolute', bottom: -40, right: -20, width: 120, height: 120, background: `radial-gradient(circle, ${c.glow} 0%, transparent 70%)`, pointerEvents: 'none' }} />
    </div>
  );
}

// ─── Section wrapper ──────────────────────────────────────
function Section({ title, subtitle, children, action }: {
  title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ padding: '16px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.02)' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0' }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>{subtitle}</div>}
        </div>
        {action}
      </div>
      <div style={{ padding: '20px 22px' }}>{children}</div>
    </div>
  );
}

// ─── Skeleton ────────────────────────────────────────────
function DashSkeleton() {
  const skel = (w: string | number, h = 14) => (
    <div style={{ width: w, height: h, borderRadius: 6, background: 'linear-gradient(90deg,rgba(255,255,255,0.04) 25%,rgba(255,255,255,0.08) 50%,rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.4s infinite' }} />
  );
  return (
    <div style={{ padding: '28px 32px' }}>
      <style>{`@keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
      <div style={{ marginBottom: 28 }}>{skel('40%', 28)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 14, marginBottom: 24 }}>
        {[...Array(5)].map((_,i) => <div key={i} style={{ height: 120, borderRadius: 16, background: 'rgba(255,255,255,0.03)' }} />)}
      </div>
      <div style={{ height: 360, borderRadius: 16, background: 'rgba(255,255,255,0.025)' }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// PÁGINA PRINCIPAL
// ═══════════════════════════════════════════════════════════
export default function DashboardPage() {
  const { id: orcamentoId = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [curvaMode, setCurvaMode] = useState<'acumulado' | 'mensal'>('acumulado');
  const [entered, setEntered] = useState(false);

  // ─── Data fetching ─────────────────────────────────────
  const { data: orc,    isLoading: loadOrc }    = useOrcamento(orcamentoId);
  const { data: resumo, isLoading: loadResumo, isError } = useOrcamentoResumo(orcamentoId);

  const isLoading = loadOrc || loadResumo;

  useEffect(() => { if (!isLoading) setTimeout(() => setEntered(true), 80); }, [isLoading]);

  // ─── Derivações ────────────────────────────────────────
  const totais     = resumo?.totais;
  const capitulos  = resumo?.capitulos ?? [];
  const curvaData  = gerarCurvaS(capitulos);
  const ultimoExec = curvaData.filter(d => d.acumExec !== null).at(-1);
  const mesAtual   = curvaData.findIndex(d => d.Executado === null);
  const desvio     = ultimoExec ? ((ultimoExec.acumExec ?? 0) - ultimoExec.acumPlan).toFixed(1) : '0';
  const emDia      = Number(desvio) >= -2;

  const MIX_DATA = [
    { name: 'Material',    value: 68.4, color: '#7c3aed' },
    { name: 'Mão de Obra', value: 24.1, color: '#a78bfa' },
    { name: 'Equipamento', value: 7.5,  color: '#4c1d95' },
  ];

  if (isLoading) return (
    <div style={{ minHeight: '100vh', background: '#080312', fontFamily: "'DM Sans', sans-serif" }}>
      <DashSkeleton />
    </div>
  );

  if (isError || !totais) return (
    <div style={{ minHeight: '100vh', background: '#080312', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ textAlign: 'center', color: 'white' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Erro ao carregar dashboard</div>
        <button onClick={() => navigate(`/orcamentos/${orcamentoId}`)} style={{ padding: '10px 20px', background: '#5b21b6', color: 'white', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif" }}>
          ← Voltar ao orçamento
        </button>
      </div>
    </div>
  );

  const anim = (delay: number) => ({
    opacity: entered ? 1 : 0,
    transform: entered ? 'translateY(0)' : 'translateY(20px)',
    transition: `all 0.6s ${delay}s`,
  });

  return (
    <div style={{ minHeight: '100vh', background: '#080312', fontFamily: "'DM Sans', sans-serif", color: 'white', position: 'relative', overflow: 'hidden' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&family=DM+Mono:wght@400;500;700&display=swap');
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 5px; } ::-webkit-scrollbar-track { background: transparent; } ::-webkit-scrollbar-thumb { background: #334155; border-radius: 3px; }
        @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
      `}</style>

      {/* Grid de engenharia */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0, backgroundImage: 'linear-gradient(rgba(124,58,237,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(124,58,237,0.04) 1px,transparent 1px)', backgroundSize: '40px 40px' }} />
      <div style={{ position: 'fixed', top: -200, right: -200, width: 600, height: 600, background: 'radial-gradient(circle,rgba(91,33,182,0.12) 0%,transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />
      <div style={{ position: 'fixed', bottom: -200, left: -100, width: 500, height: 500, background: 'radial-gradient(circle,rgba(124,58,237,0.08) 0%,transparent 70%)', pointerEvents: 'none', zIndex: 0 }} />

      <div style={{ position: 'relative', zIndex: 1, display: 'flex' }}>

        {/* Sidebar */}
        <nav style={{ width: 220, minHeight: '100vh', flexShrink: 0, background: 'linear-gradient(170deg,#1e0a4e 0%,#2d1569 60%,#3d1f82 100%)', display: 'flex', flexDirection: 'column', borderRight: '1px solid rgba(255,255,255,0.06)', position: 'sticky', top: 0, height: '100vh', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 80% 10%,rgba(167,139,250,0.15) 0%,transparent 60%)', pointerEvents: 'none' }} />
          <div style={{ padding: '20px 20px 16px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(255,255,255,0.08)', position: 'relative' }}>
            <div style={{ width: 36, height: 36, background: 'linear-gradient(135deg,#a78bfa,#5b21b6)', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, boxShadow: '0 4px 12px rgba(124,58,237,0.4)' }}>🏗</div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'white', letterSpacing: -0.3 }}>ObrasMais</div>
              <div style={{ fontSize: 10, color: '#c4b5fd' }}>v1.0 · Dashboard</div>
            </div>
          </div>
          <div style={{ flex: 1, padding: 8, position: 'relative', overflowY: 'auto' }}>
            <div style={{ padding: '12px 12px 6px', fontSize: 10, fontWeight: 700, color: '#7c3aed', letterSpacing: 1, textTransform: 'uppercase' }}>Principal</div>
            {[
              { icon: '◎', label: 'Dashboard', active: true, route: '' },
              { icon: '◈', label: 'Clientes',  route: '/clientes' },
              { icon: '◆', label: 'Orçamentos', route: `/orcamentos/${orcamentoId}` },
              { icon: '◉', label: 'Cronograma', route: '/cronograma' },
            ].map(item => (
              <div key={item.label}
                onClick={() => item.route && navigate(item.route)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', marginBottom: 2, background: item.active ? 'rgba(167,139,250,0.2)' : 'transparent', color: item.active ? 'white' : 'rgba(255,255,255,0.55)', transition: 'all 0.15s' }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: item.active ? '#a78bfa' : 'rgba(255,255,255,0.2)', boxShadow: item.active ? '0 0 8px #a78bfa' : 'none' }} />
                <span style={{ fontSize: 12 }}>{item.icon}</span>
                {item.label}
              </div>
            ))}
          </div>
          <div style={{ padding: '12px 12px 16px', borderTop: '1px solid rgba(255,255,255,0.08)', position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 8 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#3d1f82)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>EN</div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'white' }}>Eng. Nakamura</div>
                <div style={{ fontSize: 11, color: '#c4b5fd' }}>Engenheiro Civil</div>
              </div>
            </div>
          </div>
        </nav>

        {/* Conteúdo */}
        <div style={{ flex: 1, padding: '28px 32px', minWidth: 0, overflowY: 'auto', maxHeight: '100vh' }}>

          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28, ...anim(0) }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 6 }}>Orçamentos / Dashboard</div>
              <h1 style={{ fontSize: 26, fontWeight: 800, color: 'white', margin: 0, letterSpacing: -0.5 }}>{orc?.nome ?? 'Carregando...'}</h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: '#64748b' }}>{orc?.cliente?.nome ?? '—'} · {orc?.estado ?? 'BR'}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 20, background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.25)', fontSize: 11, fontWeight: 600, color: '#fbbf24' }}>
                  <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#fbbf24', display: 'inline-block' }} />
                  {orc?.status}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 20, background: emDia ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${emDia ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`, fontSize: 11, fontWeight: 600, color: emDia ? '#4ade80' : '#f87171' }}>
                  {emDia ? '▲' : '▼'} Execução {emDia ? 'adiantada' : 'atrasada'} {Math.abs(Number(desvio))}%
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <button onClick={() => navigate(`/orcamentos/${orcamentoId}`)} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#94a3b8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif" }}>
                ← Orçamento
              </button>
              <button style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#5b21b6,#7c3aed)', color: 'white', fontSize: 13, fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 16px rgba(124,58,237,0.35)', fontFamily: "'DM Sans', sans-serif" }}>
                ⇓ Relatório PDF
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 14, marginBottom: 24, ...anim(0.1) }}>
            <KpiCard label="Total do Orçamento"  value={totais.comBdi}    icon="💰" accent="purple" delay={0}
              sub={`Sem BDI: ${fmtK(totais.semBdi)}`} trend={{ up: true, text: 'dentro do previsto' }} />
            <KpiCard label="BDI / Lucro Previsto" value={totais.valorBdi}  icon="📈" accent="green"  delay={120}
              sub={`Margem: ${((totais.valorBdi / totais.comBdi) * 100).toFixed(1)}%`} trend={{ up: true, text: `${totais.bdi.toFixed(2)}% BDI` }} />
            <KpiCard label="Material / Fornec."  value={totais.semBdi * 0.684} icon="🧱" accent="violet" delay={240}
              sub="68.4% do custo direto" />
            <KpiCard label="Mão de Obra"          value={totais.semBdi * 0.241} icon="👷" accent="teal" delay={360}
              sub="24.1% do custo direto" />
            <KpiCard label="% Executado"          value={ultimoExec?.acumExec ?? 0} icon="⚡" accent="amber" delay={480}
              sub={`Mês ${mesAtual} de 12`} trend={{ up: emDia, text: `${Math.abs(Number(desvio))}% vs plano` }} />
          </div>

          {/* Curva S + Pie */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 20, marginBottom: 20, ...anim(0.25) }}>
            <Section
              title="Curva S — Avanço Físico"
              subtitle="Comparativo Planejado × Executado (% acumulado)"
              action={
                <div style={{ display: 'flex', gap: 4, background: 'rgba(0,0,0,0.3)', padding: 3, borderRadius: 8 }}>
                  {(['acumulado', 'mensal'] as const).map(mode => (
                    <button key={mode} onClick={() => setCurvaMode(mode)} style={{ padding: '5px 14px', borderRadius: 7, border: curvaMode === mode ? '1px solid rgba(124,58,237,0.5)' : '1px solid transparent', background: curvaMode === mode ? 'rgba(124,58,237,0.3)' : 'transparent', color: curvaMode === mode ? '#c4b5fd' : '#475569', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif", textTransform: 'capitalize' }}>
                      {mode === 'acumulado' ? 'Acumulado' : 'Mensal'}
                    </button>
                  ))}
                </div>
              }
            >
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={curvaData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gPlan" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#7c3aed" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gExec" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#2dd4bf" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#2dd4bf" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="4 4" />
                  <XAxis dataKey="mes" tick={{ fill: '#475569', fontSize: 11, fontFamily: "'DM Mono', monospace" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#475569', fontSize: 11, fontFamily: "'DM Mono', monospace" }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
                  <Tooltip content={<CurvaTooltip />} />
                  <Legend formatter={v => <span style={{ fontSize: 12, color: '#94a3b8', fontFamily: "'DM Sans', sans-serif" }}>{v}</span>} wrapperStyle={{ paddingTop: 12 }} />
                  {mesAtual > 0 && (
                    <ReferenceLine x={curvaData[mesAtual - 1]?.mes} stroke="rgba(251,191,36,0.5)" strokeDasharray="6 3" label={{ value: 'Hoje', fill: '#fbbf24', fontSize: 10, dy: -8 }} />
                  )}
                  <Area type="monotone" dataKey={curvaMode === 'acumulado' ? 'acumPlan' : 'Planejado'} name="Planejado" stroke="#7c3aed" strokeWidth={2.5} fill="url(#gPlan)" dot={false} activeDot={{ r: 5, fill: '#7c3aed', strokeWidth: 0 }} />
                  <Area type="monotone" dataKey={curvaMode === 'acumulado' ? 'acumExec' : 'Executado'} name="Executado" stroke="#2dd4bf" strokeWidth={2.5} fill="url(#gExec)" dot={false} activeDot={{ r: 5, fill: '#2dd4bf', strokeWidth: 0 }} connectNulls={false} />
                </AreaChart>
              </ResponsiveContainer>

              <div style={{ display: 'flex', gap: 20, marginTop: 16, paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.06)', flexWrap: 'wrap' }}>
                {[
                  { label: 'Planejado acum.', value: `${ultimoExec?.acumPlan.toFixed(1)}%`, color: '#7c3aed' },
                  { label: 'Executado acum.', value: `${(ultimoExec?.acumExec ?? 0).toFixed(1)}%`, color: '#2dd4bf' },
                  { label: 'Desvio',          value: `${desvio}%`, color: emDia ? '#4ade80' : '#f87171' },
                  { label: 'Meses restantes', value: `${12 - mesAtual}`, color: '#fbbf24' },
                ].map(m => (
                  <div key={m.label}>
                    <div style={{ fontSize: 10, color: '#475569', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 }}>{m.label}</div>
                    <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 18, fontWeight: 700, color: m.color }}>{m.value}</div>
                  </div>
                ))}
              </div>
            </Section>

            {/* Composição de Custos */}
            <Section title="Composição de Custos" subtitle="% sobre custo direto">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <ResponsiveContainer width="100%" height={190}>
                  <PieChart>
                    <defs>
                      {MIX_DATA.map((d, i) => (
                        <radialGradient key={i} id={`pie${i}`} cx="50%" cy="50%" r="50%">
                          <stop offset="0%" stopColor={d.color} stopOpacity={1} />
                          <stop offset="100%" stopColor={d.color} stopOpacity={0.7} />
                        </radialGradient>
                      ))}
                    </defs>
                    <Pie data={MIX_DATA} cx="50%" cy="50%" innerRadius={52} outerRadius={80} paddingAngle={4} dataKey="value" startAngle={90} endAngle={-270}>
                      {MIX_DATA.map((d, i) => <Cell key={i} fill={`url(#pie${i})`} stroke="rgba(0,0,0,0.3)" strokeWidth={1} />)}
                    </Pie>
                    <Tooltip formatter={v => [`${v}%`, '']} contentStyle={{ background: 'rgba(10,4,21,0.95)', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 10, fontFamily: "'DM Sans', sans-serif" }} itemStyle={{ color: 'white' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {MIX_DATA.map(d => (
                    <div key={d.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 10, height: 10, borderRadius: 2, background: d.color }} />
                        <span style={{ fontSize: 12, color: '#94a3b8' }}>{d.name}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 60, height: 4, background: 'rgba(255,255,255,0.06)', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${d.value}%`, background: d.color, borderRadius: 2 }} />
                        </div>
                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 700, color: 'white', minWidth: 36, textAlign: 'right' }}>{d.value}%</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 16, paddingTop: 16, width: '100%', borderTop: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                  <div style={{ fontSize: 10, color: '#475569', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8 }}>Total Custo Direto</div>
                  <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 20, fontWeight: 800, color: '#a78bfa', marginTop: 4 }}>{fmtMoeda(totais.semBdi)}</div>
                </div>
              </div>
            </Section>
          </div>

          {/* Barras + BDI */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20, ...anim(0.4) }}>
            <Section title="Custo por Capítulo" subtitle="Valor absoluto em R$ — ordenado por participação">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={[...capitulos].sort((a,b) => b.total - a.total)} margin={{ top: 0, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="barG" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor="#a78bfa" />
                      <stop offset="100%" stopColor="#5b21b6" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="4 4" horizontal vertical={false} />
                  <XAxis dataKey="codigo" tick={{ fill: '#475569', fontSize: 10, fontFamily: "'DM Mono', monospace" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#475569', fontSize: 10, fontFamily: "'DM Mono', monospace" }} axisLine={false} tickLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                  <Tooltip content={<BarTooltip />} cursor={{ fill: 'rgba(124,58,237,0.08)' }} />
                  <Bar dataKey="total" fill="url(#barG)" radius={[5, 5, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </Section>

            <Section title="Composição do BDI" subtitle="Benefícios e Despesas Indiretas — Referência TCU">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {[
                  { label: 'Adm. Central',    valor: 3.50, color: '#7c3aed' },
                  { label: 'Seguros + Riscos', valor: 1.83, color: '#a78bfa' },
                  { label: 'Garantia',         valor: 0.00, color: '#6d28d9' },
                  { label: 'Desp. Financ.',    valor: 1.23, color: '#8b5cf6' },
                  { label: 'Lucro',            valor: 7.40, color: '#4ade80' },
                  { label: 'BDI TOTAL',        valor: totais.bdi, color: '#fbbf24', highlight: true },
                ].map(item => (
                  <div key={item.label} style={{ padding: '12px 14px', borderRadius: 10, background: item.highlight ? 'rgba(251,191,36,0.08)' : 'rgba(255,255,255,0.03)', border: `1px solid ${item.highlight ? 'rgba(251,191,36,0.2)' : 'rgba(255,255,255,0.06)'}` }}>
                    <div style={{ fontSize: 10, color: '#475569', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>{item.label}</div>
                    <div style={{ fontFamily: "'DM Mono', monospace", fontSize: item.highlight ? 22 : 18, fontWeight: 700, color: item.color }}>{item.valor.toFixed(2)}%</div>
                    {!item.highlight && <div style={{ marginTop: 8, height: 3, background: 'rgba(255,255,255,0.06)', borderRadius: 2, overflow: 'hidden' }}><div style={{ height: '100%', width: `${(item.valor / totais.bdi) * 100}%`, background: item.color, borderRadius: 2 }} /></div>}
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, background: 'rgba(124,58,237,0.08)', border: '1px solid rgba(124,58,237,0.2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>Valor total do BDI:</span>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 14, fontWeight: 700, color: '#a78bfa' }}>{fmtMoeda(totais.valorBdi)}</span>
                </div>
              </div>
            </Section>
          </div>

          {/* Tabela de capítulos */}
          <div style={{ ...anim(0.55) }}>
            <Section title="Breakdown por Capítulo" subtitle="Participação de cada capítulo no custo total da obra">
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr>
                      {['Cód.', 'Capítulo', 'Valor', '% Total', 'Distribuição'].map(h => (
                        <th key={h} style={{ padding: '10px 14px', textAlign: h === 'Valor' || h === '% Total' ? 'right' : 'left', fontSize: 10, fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.8, borderBottom: '1px solid rgba(255,255,255,0.06)', whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...capitulos].sort((a, b) => b.total - a.total).map((cap, i) => (
                      <tr key={cap.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', transition: 'background 0.1s' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(124,58,237,0.06)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td style={{ padding: '11px 14px' }}>
                          <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, fontWeight: 600, color: '#7c3aed', background: 'rgba(124,58,237,0.12)', padding: '2px 7px', borderRadius: 4 }}>{cap.codigo}</span>
                        </td>
                        <td style={{ padding: '11px 14px', color: '#cbd5e1', fontWeight: 500, maxWidth: 220 }}>
                          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cap.descricao}</div>
                        </td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 700, color: 'white', whiteSpace: 'nowrap' }}>{fmtMoeda(cap.total)}</td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', fontFamily: "'DM Mono', monospace", fontSize: 12, color: '#94a3b8' }}>{cap.percentual.toFixed(2)}%</td>
                        <td style={{ padding: '11px 24px 11px 14px', minWidth: 160 }}>
                          <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${cap.percentual}%`, background: 'linear-gradient(90deg,#5b21b6,#a78bfa)', borderRadius: 3 }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2} style={{ padding: '12px 14px', fontWeight: 700, color: '#64748b', fontSize: 12 }}>TOTAL GERAL (sem BDI)</td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: "'DM Mono', monospace", fontWeight: 800, color: '#a78bfa', fontSize: 14 }}>{fmtMoeda(totais.semBdi)}</td>
                      <td colSpan={2} style={{ padding: '12px 14px', textAlign: 'right', fontFamily: "'DM Mono', monospace", color: '#64748b' }}>100.00%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Section>
          </div>

        </div>
      </div>
    </div>
  );
}
