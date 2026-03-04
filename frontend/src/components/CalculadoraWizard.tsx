/**
 * CalculadoraWizard.tsx
 * Wizard de Estimativa Paramétrica — Design Dark Cockpit
 * Framer Motion · 4 Passos · Conecta ao POST /api/calculadoras/estimar
 */

import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import MatchingReview from "./MatchingReview";
import { orcamentosApi } from "../lib/api";
import type { Orcamento } from "../lib/api";

// ─── TYPES ────────────────────────────────────────────────────────────────────

type TipoObra = "CASA" | "EDIFICIO" | "GALPAO" | "REFORMA" | null;
type Padrao = "SIMPLES" | "MEDIO" | "ALTO";
type Terreno = "PLANO" | "ACLIVE" | "DECLIVE";

interface WizardState {
  tipo: TipoObra;
  // CASA / EDIFICIO
  pavimentos: number;
  dormitorios: number;
  banheiros: number;
  temJantar: boolean;
  temGourmet: boolean;
  temJogos: boolean;
  temEscritorio: boolean;
  temCinema: boolean;
  temCloset: boolean;
  // EDIFICIO específico
  aptosPorPavimento: number;
  areaApto: number;
  temSubsolo: boolean;
  quantidadeSubsolos: number;
  estrutura: string;
  fundacaoEdificio: string;
  // GALPÃO
  comprimento: number;
  largura: number;
  peDireito: number;
  larguraMezanino: number;
  comprimentoMezanino: number;
  tipoCoberta: string;
  tipoCobertaMaterial: string;
  tipoPilar: string;
  tipoPiso: string;
  ponteRolante: string;
  tipoFechamento: string;
  fundacaoGalpao: string;
  // REFORMA
  areaConstruidaM2: number;
  reforma_revestimentos: boolean;
  reforma_hidraulica: boolean;
  reforma_eletrica: boolean;
  reforma_esquadrias: boolean;
  reforma_fachada: boolean;
  reforma_telhado: boolean;
  areaFachada: number;
  areaCobertura: number;
  // COMUNS
  padrao: Padrao;
  terreno: Terreno;
  // Área total informada pelo usuário (Bug #15 — não mais auto-gerada pelo backend)
  areaTotalM2: number;
}

interface EstimativaItem {
  grupo: string;
  descricao: string;
  unidade: string;
  quantidade: number;
}

interface EstimativaResult {
  tipo: string;
  areaTotalM2?: number;
  areaPrincipalM2?: number;
  areaMezaninoM2?: number;
  areaConstruidaM2?: number;
  composicao?: EstimativaItem[];
  itens?: EstimativaItem[];
  totalItens: number;
  geradoEm: string;
}

interface CalculadoraWizardProps {
  orcamentoId?: string;
  onClose: () => void;
  onItensGerados?: (itens: EstimativaItem[], resultado: EstimativaResult) => void;
}

// ─── CONSTANTES DE UI ─────────────────────────────────────────────────────────

const TIPOS = [
  {
    value: "CASA" as TipoObra,
    label: "Casa",
    sub: "Residencial",
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10">
        <path d="M6 22L24 6l18 16v22H30V30H18v10H6V22z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <rect x="20" y="30" width="8" height="10" rx="1" stroke="currentColor" strokeWidth="1.5"/>
      </svg>
    ),
  },
  {
    value: "EDIFICIO" as TipoObra,
    label: "Edifício",
    sub: "Multifamiliar",
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10">
        <rect x="8" y="4" width="32" height="40" rx="2" stroke="currentColor" strokeWidth="2"/>
        <rect x="13" y="9" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="22" y="9" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="30" y="9" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="13" y="18" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="22" y="18" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="30" y="18" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="13" y="27" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="30" y="27" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="20" y="34" width="8" height="10" rx="1" stroke="currentColor" strokeWidth="1.5"/>
      </svg>
    ),
  },
  {
    value: "GALPAO" as TipoObra,
    label: "Galpão",
    sub: "Industrial",
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10">
        <path d="M4 20L24 8l20 12v20H4V20z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <line x1="4" y1="20" x2="44" y2="20" stroke="currentColor" strokeWidth="1.5"/>
        <line x1="14" y1="20" x2="14" y2="40" stroke="currentColor" strokeWidth="1.5"/>
        <line x1="34" y1="20" x2="34" y2="40" stroke="currentColor" strokeWidth="1.5"/>
        <rect x="18" y="28" width="12" height="12" rx="1" stroke="currentColor" strokeWidth="1.5"/>
      </svg>
    ),
  },
  {
    value: "REFORMA" as TipoObra,
    label: "Reforma",
    sub: "Construção existente",
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10">
        <path d="M28 8l12 12-20 20-12-12L28 8z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M8 40l4-4 4 4-4 4-4-4z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
        <line x1="32" y1="4" x2="44" y2="16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    ),
  },
];

// ─── MOTION VARIANTS ──────────────────────────────────────────────────────────

const slideVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? 80 : -80,
    opacity: 0,
    filter: "blur(4px)",
  }),
  center: {
    x: 0,
    opacity: 1,
    filter: "blur(0px)",
    transition: { type: "spring", stiffness: 380, damping: 36 },
  },
  exit: (dir: number) => ({
    x: dir > 0 ? -80 : 80,
    opacity: 0,
    filter: "blur(4px)",
    transition: { duration: 0.18 },
  }),
};

// ─── INITIAL STATE ────────────────────────────────────────────────────────────

const INITIAL: WizardState = {
  tipo: null,
  pavimentos: 1,
  dormitorios: 3,
  banheiros: 2,
  temJantar: true,
  temGourmet: false,
  temJogos: false,
  temEscritorio: false,
  temCinema: false,
  temCloset: false,
  aptosPorPavimento: 2,
  areaApto: 70,
  temSubsolo: false,
  quantidadeSubsolos: 0,
  estrutura: "CONC. ARMADO",
  fundacaoEdificio: "SAPATA",
  comprimento: 30,
  largura: 15,
  peDireito: 6,
  larguraMezanino: 0,
  comprimentoMezanino: 0,
  tipoCoberta: "FINK TRELIÇADO",
  tipoCobertaMaterial: "TELHA METÁLICA 0,50",
  tipoPilar: "PILAR TRELIÇADO",
  tipoPiso: "PISO POLIDO 15CM",
  ponteRolante: "NÃO",
  tipoFechamento: "TOTAL EM ALVENARIA",
  fundacaoGalpao: "SAPATA",
  areaConstruidaM2: 100,
  reforma_revestimentos: true,
  reforma_hidraulica: false,
  reforma_eletrica: false,
  reforma_esquadrias: false,
  reforma_fachada: false,
  reforma_telhado: false,
  areaFachada: 0,
  areaCobertura: 0,
  padrao: "SIMPLES",
  terreno: "PLANO",
  areaTotalM2: 0,
};

// ─── SUB-COMPONENTS ───────────────────────────────────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label style={{ color: "#9ca3af", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>
      {children}
    </label>
  );
}

function NumInput({
  label, value, onChange, min = 0, max = 9999, step = 1, unit = ""
}: {
  label: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number; unit?: string;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          style={{
            flex: 1,
            background: "rgba(139,92,246,0.08)",
            border: "1px solid rgba(139,92,246,0.25)",
            borderRadius: 8,
            color: "#f3f4f6",
            padding: "10px 14px",
            fontSize: 15,
            fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
            outline: "none",
            transition: "border-color 0.2s",
          }}
          onFocus={e => (e.target.style.borderColor = "rgba(139,92,246,0.8)")}
          onBlur={e => (e.target.style.borderColor = "rgba(139,92,246,0.25)")}
        />
        {unit && <span style={{ color: "#6b7280", fontSize: 13, whiteSpace: "nowrap" }}>{unit}</span>}
      </div>
    </div>
  );
}

function SelectInput({
  label, value, onChange, options,
}: {
  label: string; value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{
          width: "100%",
          background: "rgba(139,92,246,0.08)",
          border: "1px solid rgba(139,92,246,0.25)",
          borderRadius: 8,
          color: "#f3f4f6",
          padding: "10px 14px",
          fontSize: 14,
          outline: "none",
          cursor: "pointer",
          appearance: "none",
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%238b5cf6' stroke-width='1.5' fill='none'/%3E%3C/svg%3E")`,
          backgroundRepeat: "no-repeat",
          backgroundPosition: "right 14px center",
        }}
      >
        {options.map(o => <option key={o.value} value={o.value} style={{ background: "#1a1025" }}>{o.label}</option>)}
      </select>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div
      onClick={() => onChange(!value)}
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 14px",
        background: value ? "rgba(139,92,246,0.15)" : "rgba(255,255,255,0.03)",
        border: `1px solid ${value ? "rgba(139,92,246,0.5)" : "rgba(255,255,255,0.07)"}`,
        borderRadius: 8,
        cursor: "pointer",
        transition: "all 0.2s",
        userSelect: "none",
      }}
    >
      <span style={{ color: value ? "#c4b5fd" : "#9ca3af", fontSize: 13 }}>{label}</span>
      <div style={{
        width: 36, height: 20, borderRadius: 10,
        background: value ? "#7c3aed" : "rgba(255,255,255,0.1)",
        position: "relative", transition: "background 0.2s",
        flexShrink: 0,
      }}>
        <div style={{
          position: "absolute", top: 3, left: value ? 19 : 3,
          width: 14, height: 14, borderRadius: "50%",
          background: value ? "#fff" : "#6b7280",
          transition: "left 0.2s, background 0.2s",
          boxShadow: value ? "0 0 6px rgba(139,92,246,0.8)" : "none",
        }} />
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, marginTop: 4 }}>
      <div style={{ flex: 1, height: 1, background: "linear-gradient(to right, rgba(139,92,246,0.4), transparent)" }} />
      <span style={{ color: "#8b5cf6", fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase", whiteSpace: "nowrap" }}>{children}</span>
      <div style={{ flex: 1, height: 1, background: "linear-gradient(to left, rgba(139,92,246,0.4), transparent)" }} />
    </div>
  );
}

// ─── PASSO 1: TIPO ────────────────────────────────────────────────────────────

function Step1Tipo({ state, setState }: { state: WizardState; setState: (s: Partial<WizardState>) => void }) {
  return (
    <div>
      <p style={{ color: "#6b7280", fontSize: 13, textAlign: "center", marginBottom: 32 }}>
        Selecione o tipo de obra para iniciar a estimativa paramétrica
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {TIPOS.map(tipo => {
          const selected = state.tipo === tipo.value;
          return (
            <motion.button
              key={tipo.value}
              onClick={() => setState({ tipo: tipo.value })}
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.97 }}
              style={{
                display: "flex", flexDirection: "column", alignItems: "center",
                gap: 12, padding: "28px 20px",
                background: selected
                  ? "linear-gradient(135deg, rgba(139,92,246,0.25), rgba(109,40,217,0.15))"
                  : "rgba(255,255,255,0.03)",
                border: `1.5px solid ${selected ? "#7c3aed" : "rgba(255,255,255,0.07)"}`,
                borderRadius: 16,
                cursor: "pointer",
                transition: "background 0.2s, border-color 0.2s",
                position: "relative",
                overflow: "hidden",
              }}
            >
              {selected && (
                <motion.div
                  layoutId="tipo-glow"
                  style={{
                    position: "absolute", inset: 0,
                    background: "radial-gradient(ellipse at 50% 0%, rgba(139,92,246,0.18) 0%, transparent 70%)",
                    pointerEvents: "none",
                  }}
                />
              )}
              <div style={{ color: selected ? "#a78bfa" : "#6b7280", transition: "color 0.2s" }}>
                {tipo.icon}
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ color: selected ? "#e9d5ff" : "#d1d5db", fontSize: 15, fontWeight: 600, letterSpacing: "0.02em" }}>
                  {tipo.label}
                </div>
                <div style={{ color: selected ? "#8b5cf6" : "#6b7280", fontSize: 11, marginTop: 3, letterSpacing: "0.06em" }}>
                  {tipo.sub}
                </div>
              </div>
              {selected && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  style={{
                    position: "absolute", top: 10, right: 10,
                    width: 20, height: 20, borderRadius: "50%",
                    background: "#7c3aed",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                    <path d="M1 4l3 3 5-6" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </motion.div>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

// ─── PASSO 2: DIMENSÕES ────────────────────────────────────────────────────────

function Step2Dimensoes({ state, setState }: { state: WizardState; setState: (s: Partial<WizardState>) => void }) {
  if (state.tipo === "CASA") return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SectionTitle>Configuração Básica</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <SelectInput
          label="Pavimentos"
          value={String(state.pavimentos)}
          onChange={v => setState({ pavimentos: parseInt(v) })}
          options={[1, 2, 3].map(n => ({ value: String(n), label: `${n} Pavimento${n > 1 ? "s" : ""}` }))}
        />
        <SelectInput
          label="Dormitórios"
          value={String(state.dormitorios)}
          onChange={v => setState({ dormitorios: parseInt(v) })}
          options={[1,2,3,4,5,6].map(n => ({ value: String(n), label: `${n} Dorm.` }))}
        />
        <SelectInput
          label="Banheiros"
          value={String(state.banheiros)}
          onChange={v => setState({ banheiros: parseInt(v) })}
          options={[1,2,3,4,5].map(n => ({ value: String(n), label: `${n} Banh.` }))}
        />
      </div>
      <SectionTitle>Cômodos Opcionais</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[
          { key: "temJantar" as const, label: "Sala de Jantar" },
          { key: "temGourmet" as const, label: "Área Gourmet" },
          { key: "temJogos" as const, label: "Sala de Jogos" },
          { key: "temEscritorio" as const, label: "Escritório" },
          { key: "temCinema" as const, label: "Home Theater" },
          { key: "temCloset" as const, label: "Closet" },
        ].map(item => (
          <Toggle key={item.key} label={item.label} value={state[item.key]} onChange={v => setState({ [item.key]: v })} />
        ))}
      </div>
      <SectionTitle>Área Total</SectionTitle>
      <NumInput
        label="Área Total da Construção (m²)"
        value={state.areaTotalM2}
        onChange={v => setState({ areaTotalM2: v })}
        min={1} step={0.5} unit="m²"
      />
      <div style={{ color: "#6b7280", fontSize: 11, marginTop: -8 }}>
        Informe a área construída total prevista para a obra.
      </div>
    </div>
  );

  if (state.tipo === "EDIFICIO") return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SectionTitle>Configuração do Edifício</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <SelectInput
          label="Pavimentos"
          value={String(state.pavimentos)}
          onChange={v => setState({ pavimentos: parseInt(v) })}
          options={Array.from({length: 20}, (_,i) => ({ value: String(i+1), label: `${i+1} Pav.` }))}
        />
        <SelectInput
          label="Aptos por Pavimento"
          value={String(state.aptosPorPavimento)}
          onChange={v => setState({ aptosPorPavimento: parseInt(v) })}
          options={[1,2,3,4,6,8].map(n => ({ value: String(n), label: `${n} Aptos` }))}
        />
        <NumInput label="Área por Apto" value={state.areaApto} onChange={v => setState({ areaApto: v })} min={20} max={500} unit="m²" />
        <SelectInput
          label="Subsolo / Garagem"
          value={state.temSubsolo ? String(state.quantidadeSubsolos) : "0"}
          onChange={v => setState({ temSubsolo: v !== "0", quantidadeSubsolos: parseInt(v) })}
          options={[
            { value: "0", label: "Sem subsolo" },
            { value: "1", label: "1 Sub-Solo" },
            { value: "2", label: "2 Sub-Solos" },
            { value: "3", label: "3 Sub-Solos" },
          ]}
        />
      </div>
      <SectionTitle>Estrutura e Fundação</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <SelectInput
          label="Tipo de Estrutura"
          value={state.estrutura}
          onChange={v => setState({ estrutura: v })}
          options={[
            { value: "CONC. ARMADO", label: "Concreto Armado" },
            { value: "METALICA", label: "Estrutura Metálica" },
          ]}
        />
        <SelectInput
          label="Fundação"
          value={state.fundacaoEdificio}
          onChange={v => setState({ fundacaoEdificio: v })}
          options={[
            { value: "SAPATA", label: "Sapata" },
            { value: "SAPATA CORRIDA", label: "Sapata Corrida" },
            { value: "BLOCO SOBRE ESTACAS", label: "Estacas" },
            { value: "RADIER", label: "Radier" },
          ]}
        />
      </div>
      <SectionTitle>Área Total</SectionTitle>
      <NumInput
        label="Área Total da Construção (m²)"
        value={state.areaTotalM2}
        onChange={v => setState({ areaTotalM2: v })}
        min={1} step={1} unit="m²"
      />
      <div style={{ color: "#6b7280", fontSize: 11, marginTop: -8 }}>
        Sugestão: {state.pavimentos * state.aptosPorPavimento * state.areaApto} m²
        ({state.pavimentos} pav. × {state.aptosPorPavimento} aptos × {state.areaApto} m²)
      </div>
    </div>
  );

  if (state.tipo === "GALPAO") return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SectionTitle>Dimensões Principais</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
        <NumInput label="Comprimento" value={state.comprimento} onChange={v => setState({ comprimento: v, areaTotalM2: v * state.largura })} min={5} max={500} unit="m" />
        <NumInput label="Largura" value={state.largura} onChange={v => setState({ largura: v, areaTotalM2: state.comprimento * v })} min={5} max={200} unit="m" />
        <NumInput label="Pé-Direito" value={state.peDireito} onChange={v => setState({ peDireito: v })} min={3} max={25} step={0.5} unit="m" />
      </div>

      {/* Preview de área em tempo real */}
      <motion.div
        animate={{ opacity: 1 }}
        style={{
          background: "linear-gradient(135deg, rgba(139,92,246,0.12), rgba(109,40,217,0.06))",
          border: "1px solid rgba(139,92,246,0.3)",
          borderRadius: 12, padding: "14px 18px",
          display: "flex", justifyContent: "space-around", alignItems: "center",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ color: "#8b5cf6", fontSize: 11, letterSpacing: "0.08em", marginBottom: 4 }}>ÁREA PRINCIPAL</div>
          <div style={{ color: "#e9d5ff", fontSize: 22, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>
            {(state.comprimento * state.largura).toLocaleString("pt-BR")}
          </div>
          <div style={{ color: "#6b7280", fontSize: 11 }}>m²</div>
        </div>
        <div style={{ width: 1, height: 40, background: "rgba(139,92,246,0.3)" }} />
        <div style={{ textAlign: "center" }}>
          <div style={{ color: "#8b5cf6", fontSize: 11, letterSpacing: "0.08em", marginBottom: 4 }}>VOLUME</div>
          <div style={{ color: "#e9d5ff", fontSize: 22, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>
            {(state.comprimento * state.largura * state.peDireito).toLocaleString("pt-BR")}
          </div>
          <div style={{ color: "#6b7280", fontSize: 11 }}>m³</div>
        </div>
      </motion.div>

      <SectionTitle>Mezanino (opcional)</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <NumInput label="Comprimento Mezanino" value={state.comprimentoMezanino} onChange={v => setState({ comprimentoMezanino: v })} min={0} unit="m" />
        <NumInput label="Largura Mezanino" value={state.larguraMezanino} onChange={v => setState({ larguraMezanino: v })} min={0} unit="m" />
      </div>
    </div>
  );

  // REFORMA
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SectionTitle>Área da Edificação</SectionTitle>
      <NumInput label="Área Construída Total" value={state.areaConstruidaM2} onChange={v => setState({ areaConstruidaM2: v })} min={10} max={10000} unit="m²" />
      <SectionTitle>Serviços a Reformar</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[
          { key: "reforma_revestimentos" as const, label: "Revestimentos & Pintura" },
          { key: "reforma_hidraulica" as const, label: "Instalações Hidráulicas" },
          { key: "reforma_eletrica" as const, label: "Instalações Elétricas" },
          { key: "reforma_esquadrias" as const, label: "Portas e Janelas" },
          { key: "reforma_fachada" as const, label: "Fachada" },
          { key: "reforma_telhado" as const, label: "Cobertura/Telhado" },
        ].map(item => (
          <Toggle key={item.key} label={item.label} value={state[item.key]} onChange={v => setState({ [item.key]: v })} />
        ))}
      </div>
      {state.reforma_fachada && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
          <NumInput label="Área de Fachada" value={state.areaFachada} onChange={v => setState({ areaFachada: v })} min={0} unit="m²" />
        </motion.div>
      )}
      {state.reforma_telhado && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
          <NumInput label="Área de Cobertura" value={state.areaCobertura} onChange={v => setState({ areaCobertura: v })} min={0} unit="m²" />
        </motion.div>
      )}
    </div>
  );
}

// ─── PASSO 3: CONFIGURAÇÕES EXTRAS ───────────────────────────────────────────

function Step3Config({ state, setState }: { state: WizardState; setState: (s: Partial<WizardState>) => void }) {
  const padroes = [
    { value: "SIMPLES" as Padrao, label: "Simples", desc: "Acabamento econômico", color: "#6b7280" },
    { value: "MEDIO" as Padrao, label: "Médio", desc: "Bom padrão", color: "#3b82f6" },
    { value: "ALTO" as Padrao, label: "Alto", desc: "Luxo e sofisticação", color: "#8b5cf6" },
  ];
  const terrenos = [
    { value: "PLANO" as Terreno, label: "Plano", icon: "⬜" },
    { value: "ACLIVE" as Terreno, label: "Aclive", icon: "📈" },
    { value: "DECLIVE" as Terreno, label: "Declive", icon: "📉" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <SectionTitle>Padrão de Acabamento</SectionTitle>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
          {padroes.map(p => (
            <motion.button
              key={p.value}
              onClick={() => setState({ padrao: p.value })}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              style={{
                padding: "18px 12px",
                background: state.padrao === p.value ? `rgba(${p.value === "ALTO" ? "139,92,246" : p.value === "MEDIO" ? "59,130,246" : "107,114,128"},0.18)` : "rgba(255,255,255,0.03)",
                border: `1.5px solid ${state.padrao === p.value ? p.color : "rgba(255,255,255,0.07)"}`,
                borderRadius: 12, cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                transition: "all 0.2s",
              }}
            >
              <div style={{ width: 32, height: 6, borderRadius: 3, background: p.color, opacity: state.padrao === p.value ? 1 : 0.3 }} />
              <span style={{ color: state.padrao === p.value ? "#f3f4f6" : "#9ca3af", fontWeight: 600, fontSize: 13 }}>{p.label}</span>
              <span style={{ color: "#6b7280", fontSize: 11 }}>{p.desc}</span>
            </motion.button>
          ))}
        </div>
      </div>

      <div>
        <SectionTitle>Tipo de Terreno</SectionTitle>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
          {terrenos.map(t => (
            <motion.button
              key={t.value}
              onClick={() => setState({ terreno: t.value })}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              style={{
                padding: "16px 12px",
                background: state.terreno === t.value ? "rgba(139,92,246,0.15)" : "rgba(255,255,255,0.03)",
                border: `1.5px solid ${state.terreno === t.value ? "#7c3aed" : "rgba(255,255,255,0.07)"}`,
                borderRadius: 12, cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                transition: "all 0.2s",
              }}
            >
              <span style={{ fontSize: 20 }}>{t.icon}</span>
              <span style={{ color: state.terreno === t.value ? "#c4b5fd" : "#9ca3af", fontSize: 13, fontWeight: 500 }}>{t.label}</span>
              {state.terreno !== "PLANO" && t.value !== "PLANO" && state.terreno === t.value && (
                <span style={{ color: "#f59e0b", fontSize: 10, letterSpacing: "0.05em" }}>+5% FUNDAÇÃO</span>
              )}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Configs extras por tipo */}
      {state.tipo === "GALPAO" && (
        <div>
          <SectionTitle>Especificações do Galpão</SectionTitle>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <SelectInput
              label="Tipo de Tesoura"
              value={state.tipoCoberta}
              onChange={v => setState({ tipoCoberta: v })}
              options={[
                { value: "FINK TRELIÇADO", label: "Fink Treliçado" },
                { value: "ARCO TRELIÇADO", label: "Arco Treliçado" },
                { value: "1 ÁGUA TRELIÇADO", label: "1 Água Treliçado" },
              ]}
            />
            <SelectInput
              label="Material da Cobertura"
              value={state.tipoCobertaMaterial}
              onChange={v => setState({ tipoCobertaMaterial: v })}
              options={[
                { value: "TELHA METÁLICA 0,50", label: "Telha Metálica 0,50" },
                { value: "TERMOACUSTICA EPS 30MM", label: "Termoacústica EPS 30mm" },
                { value: "FIBROCIMENTO 8MM", label: "Fibrocimento 8mm" },
                { value: "FIBROCIMENTO 6MM", label: "Fibrocimento 6mm" },
              ]}
            />
            <SelectInput
              label="Tipo de Pilar"
              value={state.tipoPilar}
              onChange={v => setState({ tipoPilar: v })}
              options={[
                { value: "PILAR TRELIÇADO", label: "Treliçado" },
                { value: "PILAR PERFIL DE AÇO", label: "Perfil de Aço" },
                { value: "PILAR DE CONCRETO", label: "Concreto" },
              ]}
            />
            <SelectInput
              label="Tipo de Piso"
              value={state.tipoPiso}
              onChange={v => setState({ tipoPiso: v })}
              options={[
                { value: "PISO POLIDO 12CM", label: "Polido 12cm" },
                { value: "PISO POLIDO 15CM", label: "Polido 15cm" },
                { value: "PISO POLIDO 20CM", label: "Polido 20cm" },
                { value: "PISO POLIDO 22CM", label: "Polido 22cm" },
                { value: "PISO POLIDO 16CM REFORÇADO", label: "Polido 16cm Reforçado" },
              ]}
            />
            <SelectInput
              label="Ponte Rolante"
              value={state.ponteRolante}
              onChange={v => setState({ ponteRolante: v })}
              options={["NÃO", "5 TON", "10 TON", "15 TON", "20 TON", "25 TON"].map(v => ({ value: v, label: v }))}
            />
            <SelectInput
              label="Fechamento Lateral"
              value={state.tipoFechamento}
              onChange={v => setState({ tipoFechamento: v })}
              options={[
                { value: "TOTAL EM ALVENARIA", label: "Total Alvenaria" },
                { value: "2,5M ALV. REST. METÁLICO", label: "2,5m Alv. + Metálico" },
                { value: "TOTAL METÁLICO", label: "Total Metálico" },
                { value: "SEM FECHAMENTO", label: "Sem Fechamento" },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── PASSO 4: RESUMO ──────────────────────────────────────────────────────────

function Step4Resumo({
  state, resultado, loading, error, onGerar, withMatching = false,
}: {
  state: WizardState;
  resultado: EstimativaResult | null;
  loading: boolean;
  error: string | null;
  onGerar: () => void;
  withMatching?: boolean;
}) {
  const tipoInfo = TIPOS.find(t => t.value === state.tipo);
  const area = resultado?.areaTotalM2 ?? resultado?.areaPrincipalM2 ?? resultado?.areaConstruidaM2 ?? 0;
  const itens = resultado?.composicao ?? resultado?.itens ?? [];
  const grupos = [...new Set(itens.map(i => i.grupo))];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header do resumo */}
      <div style={{
        background: "linear-gradient(135deg, rgba(139,92,246,0.15), rgba(109,40,217,0.08))",
        border: "1px solid rgba(139,92,246,0.3)",
        borderRadius: 14, padding: "20px 22px",
        display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        <div>
          <div style={{ color: "#6b7280", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>
            {tipoInfo?.sub}
          </div>
          <div style={{ color: "#e9d5ff", fontSize: 20, fontWeight: 700 }}>{tipoInfo?.label}</div>
          <div style={{ color: "#8b5cf6", fontSize: 12, marginTop: 4 }}>
            Padrão {state.padrao} · Terreno {state.terreno}
          </div>
        </div>
        {area > 0 && (
          <div style={{ textAlign: "right" }}>
            <div style={{ color: "#6b7280", fontSize: 11, letterSpacing: "0.08em", marginBottom: 4 }}>ÁREA TOTAL</div>
            <div style={{
              color: "#a78bfa", fontSize: 32, fontWeight: 800,
              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
              textShadow: "0 0 20px rgba(139,92,246,0.5)",
            }}>
              {area.toLocaleString("pt-BR")}
            </div>
            <div style={{ color: "#6b7280", fontSize: 12 }}>m²</div>
          </div>
        )}
      </div>

      {/* Parâmetros selecionados */}
      <div>
        <SectionTitle>Parâmetros Definidos</SectionTitle>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {state.tipo === "CASA" && [
            ["Pavimentos", state.pavimentos],
            ["Dormitórios", state.dormitorios],
            ["Banheiros", state.banheiros],
            state.temJantar && ["Sala de Jantar", "✓"],
            state.temGourmet && ["Área Gourmet", "✓"],
            state.temCinema && ["Home Theater", "✓"],
            ["Área Total", `${state.areaTotalM2} m²`],
          ].filter((x): x is (string | number)[] => Boolean(x)).map(([k, v]) => (
            <div key={String(k)} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "8px 12px", background: "rgba(255,255,255,0.02)",
              borderRadius: 8, fontSize: 12,
            }}>
              <span style={{ color: "#9ca3af" }}>{k}</span>
              <span style={{ color: "#d1d5db", fontWeight: 500 }}>{v}</span>
            </div>
          ))}
          {state.tipo === "GALPAO" && [
            ["Dimensões", `${state.comprimento}m × ${state.largura}m`],
            ["Área Total", `${state.areaTotalM2.toLocaleString("pt-BR")} m²`],
            ["Pé-Direito", `${state.peDireito}m`],
            state.larguraMezanino > 0 && ["Mezanino", `${state.comprimentoMezanino}×${state.larguraMezanino}m`],
            ["Cobertura", state.tipoCoberta],
            state.ponteRolante !== "NÃO" && ["Ponte Rolante", state.ponteRolante],
          ].filter((x): x is string[] => Boolean(x)).map(([k, v]) => (
            <div key={String(k)} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "8px 12px", background: "rgba(255,255,255,0.02)",
              borderRadius: 8, fontSize: 12, gridColumn: String(k) === "Cobertura" ? "span 2" : "auto",
            }}>
              <span style={{ color: "#9ca3af" }}>{k}</span>
              <span style={{ color: "#d1d5db", fontWeight: 500 }}>{v}</span>
            </div>
          ))}
          {state.tipo === "EDIFICIO" && [
            ["Pavimentos", state.pavimentos],
            ["Aptos/Pavimento", state.aptosPorPavimento],
            ["Área por Apto", `${state.areaApto} m²`],
            ["Área Total", `${state.areaTotalM2} m²`],
            ["Estrutura", state.estrutura],
            state.temSubsolo && ["Sub-Solos", state.quantidadeSubsolos],
          ].filter((x): x is (string | number)[] => Boolean(x)).map(([k, v]) => (
            <div key={String(k)} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "8px 12px", background: "rgba(255,255,255,0.02)",
              borderRadius: 8, fontSize: 12,
            }}>
              <span style={{ color: "#9ca3af" }}>{k}</span>
              <span style={{ color: "#d1d5db", fontWeight: 500 }}>{v}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Preview dos grupos de itens */}
      {resultado && itens.length > 0 && (
        <div>
          <SectionTitle>Grupos a Serem Gerados ({itens.length} itens)</SectionTitle>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {grupos.map((grupo, idx) => {
              const count = itens.filter(i => i.grupo === grupo).length;
              return (
                <motion.div
                  key={grupo}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    padding: "10px 14px",
                    background: "rgba(255,255,255,0.02)",
                    border: "1px solid rgba(255,255,255,0.04)",
                    borderRadius: 8,
                  }}
                >
                  <span style={{ color: "#9ca3af", fontSize: 12 }}>{grupo}</span>
                  <span style={{
                    background: "rgba(139,92,246,0.2)", color: "#a78bfa",
                    fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 99,
                  }}>{count} itens</span>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          style={{
            background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
            borderRadius: 10, padding: "12px 16px", color: "#f87171", fontSize: 13,
          }}
        >
          ⚠ {error}
        </motion.div>
      )}

      {/* Botão gerar */}
      <motion.button
        onClick={onGerar}
        disabled={loading}
        whileHover={!loading ? { scale: 1.02, boxShadow: "0 8px 30px rgba(139,92,246,0.4)" } : {}}
        whileTap={!loading ? { scale: 0.98 } : {}}
        style={{
          width: "100%", padding: "16px",
          background: loading ? "rgba(139,92,246,0.2)" : "linear-gradient(135deg, #7c3aed, #4f46e5)",
          border: "none", borderRadius: 12, cursor: loading ? "not-allowed" : "pointer",
          color: "#fff", fontSize: 15, fontWeight: 700, letterSpacing: "0.04em",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          boxShadow: loading ? "none" : "0 4px 20px rgba(124,58,237,0.3)",
          transition: "background 0.2s",
        }}
      >
        {loading ? (
          <>
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
              style={{
                width: 18, height: 18, borderRadius: "50%",
                border: "2px solid rgba(255,255,255,0.3)",
                borderTopColor: "white",
              }}
            />
            Calculando estimativa…
          </>
        ) : resultado ? (
          <>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M3 9h12M9 3v12" stroke="white" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            {withMatching
              ? `Parear e Salvar ${itens.length} Itens →`
              : `Inserir ${itens.length} Itens no Orçamento`}
          </>
        ) : (
          <>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M9 2a7 7 0 100 14A7 7 0 009 2z" stroke="white" strokeWidth="1.5"/>
              <path d="M6 9l2 2 4-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Gerar Estimativa Paramétrica
          </>
        )}
      </motion.button>
    </div>
  );
}

// ─── INSERT MODAL ─────────────────────────────────────────────────────────────
// Exibido após gerar estimativa: seleciona o orçamento de destino e insere itens

type InsertFase = 'selecionando' | 'inserindo' | 'concluido' | 'erro';

function InsertModal({
  orcamentos,
  loadingOrcamentos,
  fase,
  totalItens,
  erroMsg,
  onConfirm,
  onClose,
}: {
  orcamentos: Orcamento[];
  loadingOrcamentos: boolean;
  fase: InsertFase;
  totalItens: number;
  erroMsg: string | null;
  onConfirm: (id: string) => void;
  onClose: () => void;
}) {
  const [selecionado, setSelecionado] = useState<string | null>(null);

  const tituloFase: Record<InsertFase, string> = {
    selecionando: `Inserir ${totalItens} itens`,
    inserindo:    `Inserindo ${totalItens} itens…`,
    concluido:    'Itens inseridos com sucesso!',
    erro:         'Falha ao inserir itens',
  };
  const subtituloFase: Record<InsertFase, string> = {
    selecionando: 'SELECIONAR ORÇAMENTO',
    inserindo:    'AGUARDE',
    concluido:    'CONCLUÍDO',
    erro:         'ERRO',
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 2000,
        background: 'rgba(0,0,0,0.82)',
        backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
      onClick={fase === 'selecionando' ? onClose : undefined}
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 340, damping: 30 }}
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 480,
          background: 'linear-gradient(160deg, #0f0a1a 0%, #0d0d18 100%)',
          border: '1px solid rgba(139,92,246,0.3)',
          borderRadius: 20,
          overflow: 'hidden',
          boxShadow: '0 25px 80px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.05)',
        }}
      >
        {/* Cabeçalho */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: 'linear-gradient(180deg, rgba(139,92,246,0.1) 0%, transparent 100%)',
        }}>
          <div>
            <div style={{ color: '#6b7280', fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 4 }}>
              {subtituloFase[fase]}
            </div>
            <div style={{ color: '#f3f4f6', fontSize: 16, fontWeight: 700 }}>
              {tituloFase[fase]}
            </div>
          </div>
          {fase === 'selecionando' && (
            <button onClick={onClose} style={{
              background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 8, width: 32, height: 32, color: '#6b7280',
              cursor: 'pointer', fontSize: 16,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>✕</button>
          )}
        </div>

        {/* Corpo */}
        <div style={{ padding: '20px 24px', minHeight: 160 }}>

          {/* Selecionando orçamento */}
          {fase === 'selecionando' && (
            loadingOrcamentos ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 0', gap: 12, color: '#8b5cf6' }}>
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                  style={{ width: 20, height: 20, borderRadius: '50%', border: '2px solid rgba(139,92,246,0.3)', borderTopColor: '#8b5cf6' }}
                />
                Carregando orçamentos…
              </div>
            ) : orcamentos.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0', color: '#6b7280', fontSize: 13 }}>
                <div style={{ fontSize: 28, marginBottom: 12 }}>📋</div>
                Nenhum orçamento disponível.<br />
                Crie um orçamento antes de inserir itens.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                {orcamentos.map(orc => (
                  <div
                    key={orc.id}
                    onClick={() => setSelecionado(orc.id)}
                    style={{
                      padding: '12px 16px', borderRadius: 10, cursor: 'pointer',
                      border: `1.5px solid ${selecionado === orc.id ? '#7c3aed' : 'rgba(255,255,255,0.07)'}`,
                      background: selecionado === orc.id ? 'rgba(139,92,246,0.15)' : 'rgba(255,255,255,0.02)',
                      transition: 'all 0.15s',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ color: selecionado === orc.id ? '#e9d5ff' : '#d1d5db', fontWeight: 600, fontSize: 14 }}>
                        {orc.nome}
                      </div>
                      {orc.cliente && (
                        <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{orc.cliente.nome}</div>
                      )}
                    </div>
                    <span style={{
                      fontSize: 10, fontWeight: 600, padding: '3px 8px', borderRadius: 99,
                      background: orc.status === 'APROVADO' ? 'rgba(34,197,94,0.15)' : 'rgba(245,158,11,0.15)',
                      color:      orc.status === 'APROVADO' ? '#4ade80' : '#fbbf24',
                    }}>
                      {orc.status === 'RASCUNHO' ? 'Rascunho' : orc.status === 'APROVADO' ? 'Aprovado' : orc.status}
                    </span>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Inserindo */}
          {fase === 'inserindo' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0', gap: 16 }}>
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                style={{ width: 40, height: 40, borderRadius: '50%', border: '3px solid rgba(139,92,246,0.2)', borderTopColor: '#8b5cf6' }}
              />
              <div style={{ color: '#9ca3af', fontSize: 13 }}>
                Inserindo {totalItens} itens no orçamento…
              </div>
              {/* Barra de progresso indeterminada */}
              <div style={{ width: '100%', height: 4, background: 'rgba(139,92,246,0.12)', borderRadius: 99, overflow: 'hidden' }}>
                <motion.div
                  animate={{ x: ['-100%', '110%'] }}
                  transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ width: '50%', height: '100%', background: 'linear-gradient(90deg, transparent, #8b5cf6, transparent)', borderRadius: 99 }}
                />
              </div>
            </div>
          )}

          {/* Concluído */}
          {fase === 'concluido' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0', gap: 12 }}>
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(34,197,94,0.12)', border: '2px solid rgba(34,197,94,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <svg width="22" height="18" viewBox="0 0 22 18" fill="none">
                  <path d="M2 9l6 6L20 2" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </motion.div>
              <div style={{ color: '#4ade80', fontWeight: 600, fontSize: 14 }}>{totalItens} itens inseridos!</div>
              <div style={{ color: '#6b7280', fontSize: 12 }}>Redirecionando para o orçamento…</div>
            </div>
          )}

          {/* Erro */}
          {fase === 'erro' && (
            <div style={{ padding: '8px 0' }}>
              <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: '12px 16px', color: '#f87171', fontSize: 13 }}>
                ⚠ {erroMsg}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé — só na fase de seleção com lista carregada */}
        {fase === 'selecionando' && !loadingOrcamentos && orcamentos.length > 0 && (
          <div style={{ padding: '16px 24px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: 10 }}>
            <button
              onClick={onClose}
              style={{ padding: '11px 20px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, color: '#9ca3af', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}
            >
              Cancelar
            </button>
            <button
              onClick={() => selecionado && onConfirm(selecionado)}
              disabled={!selecionado}
              style={{
                flex: 1, padding: '11px 20px',
                background: selecionado ? 'linear-gradient(135deg, #7c3aed, #4f46e5)' : 'rgba(255,255,255,0.04)',
                border: '1px solid transparent', borderRadius: 10,
                color: selecionado ? '#fff' : '#4b5563',
                cursor: selecionado ? 'pointer' : 'not-allowed',
                fontSize: 14, fontWeight: 600,
                boxShadow: selecionado ? '0 4px 15px rgba(124,58,237,0.25)' : 'none',
                transition: 'all 0.2s',
              }}
            >
              Inserir no Orçamento →
            </button>
          </div>
        )}

        {/* Rodapé — fase de erro */}
        {fase === 'erro' && (
          <div style={{ padding: '16px 24px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <button
              onClick={onClose}
              style={{ width: '100%', padding: '11px 20px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, color: '#9ca3af', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}
            >
              Fechar
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

export default function CalculadoraWizard({ orcamentoId, onClose, onItensGerados }: CalculadoraWizardProps) {
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [state, setStateRaw] = useState<WizardState>(INITIAL);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<EstimativaResult | null>(null);
  const [reviewItens, setReviewItens] = useState<EstimativaItem[] | null>(null);

  // ── Estado do modal de inserção ──────────────────────────
  const [showInsertModal, setShowInsertModal]       = useState(false);
  const [orcamentos, setOrcamentos]                 = useState<Orcamento[]>([]);
  const [loadingOrcamentos, setLoadingOrcamentos]   = useState(false);
  const [insertFase, setInsertFase]                 = useState<InsertFase>('selecionando');
  const [insertErro, setInsertErro]                 = useState<string | null>(null);

  const setState = useCallback((patch: Partial<WizardState>) => {
    setStateRaw(prev => ({ ...prev, ...patch }));
  }, []);

  // ── Abre o modal buscando lista de orçamentos disponíveis ─
  const handleAbrirModalInsert = useCallback(async () => {
    setInsertFase('selecionando');
    setInsertErro(null);
    setLoadingOrcamentos(true);
    setShowInsertModal(true);
    try {
      const res = await orcamentosApi.listar();
      setOrcamentos(res.data);
    } catch {
      setInsertErro('Erro ao carregar lista de orçamentos');
    } finally {
      setLoadingOrcamentos(false);
    }
  }, []);

  // ── Insere itens no orçamento selecionado via endpoint /lote ─
  const handleInserirNoOrcamento = useCallback(async (orcId: string) => {
    const itens = resultado?.composicao ?? resultado?.itens ?? [];
    const grupos = [...new Set(itens.map(i => i.grupo))];

    // Estrutura hierárquica: capítulo (n1) → grupo (n2) → itens (n3)
    const lote: Parameters<typeof orcamentosApi.adicionarItenslote>[1] = [];
    grupos.forEach((grupo, gi) => {
      const capId = `cap-${gi}`;
      const grpId = `grp-${gi}`;
      lote.push({ tempId: capId, nivel: 1, descricao: grupo });
      lote.push({ tempId: grpId, parentTempId: capId, nivel: 2, descricao: grupo });
      itens
        .filter(i => i.grupo === grupo)
        .forEach(item => {
          lote.push({
            parentTempId: grpId,
            nivel:       3,
            descricao:   item.descricao,
            unidade:     item.unidade  || undefined,
            quantidade:  item.quantidade || undefined,
          });
        });
    });

    setInsertFase('inserindo');
    try {
      await orcamentosApi.adicionarItenslote(orcId, lote);
      setInsertFase('concluido');
      // Redireciona após breve exibição do estado de sucesso
      setTimeout(() => {
        onClose();
        navigate(`/orcamentos/${orcId}`);
      }, 1000);
    } catch (e: unknown) {
      setInsertFase('erro');
      setInsertErro(e instanceof Error ? e.message : 'Erro ao inserir itens no orçamento');
    }
  }, [resultado, navigate, onClose]);

  const canAdvance = [
    step === 0 && state.tipo !== null,
    step === 1 && (
      state.tipo === "REFORMA" ||
      (state.tipo === "GALPAO" && state.comprimento > 0 && state.largura > 0) ||
      ((state.tipo === "CASA" || state.tipo === "EDIFICIO") && state.areaTotalM2 > 0)
    ),
    step === 2,
    step === 3,
  ][step] ?? false;

  const goto = (next: number) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
  };

  const buildParams = () => {
    switch (state.tipo) {
      case "CASA":
        return {
          pavimentos: state.pavimentos,
          dormitorios: state.dormitorios,
          banheiros: state.banheiros,
          temJantar: state.temJantar,
          temGourmet: state.temGourmet,
          temJogos: state.temJogos,
          temEscritorio: state.temEscritorio,
          temCinema: state.temCinema,
          temCloset: state.temCloset,
          padrao: state.padrao,
          terreno: state.terreno,
          areaTotalM2: state.areaTotalM2,
        };
      case "EDIFICIO":
        return {
          pavimentos: state.pavimentos,
          aptosPorPavimento: state.aptosPorPavimento,
          areaApto: state.areaApto,
          temSubsolo: state.temSubsolo,
          quantidadeSubsolos: state.quantidadeSubsolos,
          estrutura: state.estrutura,
          fundacao: state.fundacaoEdificio,
          padrao: state.padrao,
          terreno: state.terreno,
          areaTotalM2: state.areaTotalM2,
        };
      case "GALPAO":
        return {
          comprimento: state.comprimento,
          largura: state.largura,
          peDireito: state.peDireito,
          larguraMezanino: state.larguraMezanino,
          comprimentoMezanino: state.comprimentoMezanino,
          tipoCoberta: state.tipoCoberta,
          tipoCobertaMaterial: state.tipoCobertaMaterial,
          tipoPilar: state.tipoPilar,
          tipoPiso: state.tipoPiso,
          ponteRolante: state.ponteRolante,
          tipoFechamento: state.tipoFechamento,
          fundacao: state.fundacaoGalpao,
          terreno: state.terreno,
          areaTotalM2: state.areaTotalM2,
        };
      case "REFORMA":
        return {
          areaConstruidaM2: state.areaConstruidaM2,
          reforma_revestimentos: state.reforma_revestimentos,
          reforma_hidraulica: state.reforma_hidraulica,
          reforma_eletrica: state.reforma_eletrica,
          reforma_esquadrias: state.reforma_esquadrias,
          reforma_fachada: state.reforma_fachada,
          reforma_telhado: state.reforma_telhado,
          areaFachada: state.areaFachada,
          areaCobertura: state.areaCobertura,
          padrao: state.padrao,
        };
      default:
        return {};
    }
  };

  const handleGerar = async () => {
    if (resultado) {
      const itens = resultado.composicao ?? resultado.itens ?? [];
      if (orcamentoId) {
        // Com orcamentoId → abre MatchingReview para parear e salvar
        setReviewItens(itens);
      } else {
        // Sem orcamentoId → abre modal para selecionar orçamento de destino
        await handleAbrirModalInsert();
      }
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/calculadoras/estimar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: state.tipo, params: buildParams(), orcamentoId }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error ?? json.errors?.join(", "));
      setResultado(json.data);
    } catch (e: any) {
      setError(e.message ?? "Erro ao conectar com o servidor.");
    } finally {
      setLoading(false);
    }
  };

  const STEPS = [
    { label: "Tipo", short: "01" },
    { label: "Dimensões", short: "02" },
    { label: "Configurações", short: "03" },
    { label: "Confirmar", short: "04" },
  ];

  // ── MatchingReview substitui o wizard quando itens prontos ──
  if (reviewItens && orcamentoId) {
    return (
      <MatchingReview
        orcamentoId={orcamentoId}
        itens={reviewItens}
        onConfirmed={() => {
          onItensGerados?.(reviewItens, resultado!);
          onClose();
        }}
        onBack={() => setReviewItens(null)}
      />
    );
  }

  return (
    <>
    {/* WIZARD PRINCIPAL */}
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      style={{
        position: "fixed", inset: 0,
        background: "rgba(0,0,0,0.75)",
        backdropFilter: "blur(8px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 1000, padding: 20,
      }}
    >
      {/* MODAL */}
      <motion.div
        initial={{ scale: 0.92, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.92, opacity: 0, y: 20 }}
        transition={{ type: "spring", stiffness: 340, damping: 30 }}
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 560,
          maxHeight: "90vh",
          background: "linear-gradient(160deg, #0f0a1a 0%, #0d0d18 100%)",
          border: "1px solid rgba(139,92,246,0.2)",
          borderRadius: 20,
          overflow: "hidden",
          display: "flex", flexDirection: "column",
          boxShadow: "0 25px 80px rgba(0,0,0,0.7), 0 0 0 1px rgba(139,92,246,0.1), inset 0 1px 0 rgba(255,255,255,0.05)",
        }}
      >
        {/* TOP BAR */}
        <div style={{
          padding: "20px 24px 0",
          background: "linear-gradient(180deg, rgba(139,92,246,0.08) 0%, transparent 100%)",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
            <div>
              <div style={{ color: "#6b7280", fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 4 }}>
                ESTIMATIVA PARAMÉTRICA
              </div>
              <h2 style={{ color: "#f3f4f6", fontSize: 18, fontWeight: 700, margin: 0 }}>
                {STEPS[step].label}
              </h2>
            </div>
            <button
              onClick={onClose}
              style={{
                background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 8, width: 32, height: 32,
                color: "#6b7280", cursor: "pointer", fontSize: 16,
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "all 0.15s",
              }}
              onMouseEnter={e => { (e.target as HTMLElement).style.color = "#f3f4f6"; (e.target as HTMLElement).style.background = "rgba(255,255,255,0.1)"; }}
              onMouseLeave={e => { (e.target as HTMLElement).style.color = "#6b7280"; (e.target as HTMLElement).style.background = "rgba(255,255,255,0.05)"; }}
            >
              ✕
            </button>
          </div>

          {/* STEP INDICATORS */}
          <div style={{ display: "flex", gap: 6, paddingBottom: 20 }}>
            {STEPS.map((s, i) => (
              <div key={s.label} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{
                  height: 3, borderRadius: 99,
                  background: i < step
                    ? "#7c3aed"
                    : i === step
                    ? "linear-gradient(to right, #7c3aed, #4f46e5)"
                    : "rgba(255,255,255,0.07)",
                  transition: "background 0.3s",
                  position: "relative", overflow: "hidden",
                }}>
                  {i === step && (
                    <motion.div
                      initial={{ x: "-100%" }}
                      animate={{ x: "0%" }}
                      transition={{ duration: 0.4, ease: "easeOut" }}
                      style={{ position: "absolute", inset: 0, background: "linear-gradient(to right, #7c3aed, #a78bfa)" }}
                    />
                  )}
                </div>
                <span style={{
                  fontSize: 10, letterSpacing: "0.08em",
                  color: i <= step ? "#8b5cf6" : "#4b5563",
                  transition: "color 0.3s",
                }}>{s.short}</span>
              </div>
            ))}
          </div>
        </div>

        {/* CONTENT */}
        <div style={{ flex: 1, overflow: "auto", padding: "24px 24px" }}>
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              {step === 0 && <Step1Tipo state={state} setState={setState} />}
              {step === 1 && <Step2Dimensoes state={state} setState={setState} />}
              {step === 2 && <Step3Config state={state} setState={setState} />}
              {step === 3 && (
                <Step4Resumo
                  state={state}
                  resultado={resultado}
                  loading={loading}
                  error={error}
                  onGerar={handleGerar}
                  withMatching={!!orcamentoId}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* FOOTER NAV */}
        {step < 3 && (
          <div style={{
            padding: "16px 24px",
            borderTop: "1px solid rgba(255,255,255,0.05)",
            display: "flex", gap: 10,
            background: "rgba(0,0,0,0.2)",
          }}>
            {step > 0 && (
              <motion.button
                whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
                onClick={() => goto(step - 1)}
                style={{
                  padding: "12px 20px",
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 10, color: "#9ca3af", cursor: "pointer",
                  fontSize: 14, fontWeight: 500,
                }}
              >
                ← Voltar
              </motion.button>
            )}
            <motion.button
              whileHover={canAdvance ? { scale: 1.02, boxShadow: "0 6px 20px rgba(139,92,246,0.35)" } : {}}
              whileTap={canAdvance ? { scale: 0.97 } : {}}
              onClick={() => canAdvance && goto(step + 1)}
              disabled={!canAdvance}
              style={{
                flex: 1, padding: "12px 20px",
                background: canAdvance
                  ? "linear-gradient(135deg, #7c3aed, #4f46e5)"
                  : "rgba(255,255,255,0.04)",
                border: `1px solid ${canAdvance ? "transparent" : "rgba(255,255,255,0.06)"}`,
                borderRadius: 10,
                color: canAdvance ? "#fff" : "#4b5563",
                cursor: canAdvance ? "pointer" : "not-allowed",
                fontSize: 14, fontWeight: 600,
                boxShadow: canAdvance ? "0 4px 15px rgba(124,58,237,0.25)" : "none",
                transition: "all 0.2s",
              }}
            >
              {step === 2 ? "Revisar e Confirmar →" : "Próximo →"}
            </motion.button>
          </div>
        )}
      </motion.div>
    </motion.div>

    {/* MODAL DE SELEÇÃO DE ORÇAMENTO */}
    {showInsertModal && (
      <InsertModal
        orcamentos={orcamentos}
        loadingOrcamentos={loadingOrcamentos}
        fase={insertFase}
        totalItens={(resultado?.composicao ?? resultado?.itens ?? []).length}
        erroMsg={insertErro}
        onConfirm={handleInserirNoOrcamento}
        onClose={() => setShowInsertModal(false)}
      />
    )}
    </>
  );
}
