// src/components/calculadora/EtapaProjetoPadrao.tsx
// Etapa 2 do wizard da Calculadora CUB — escolha do projeto-padrão ABNT
import React from 'react';
import type { ProjetoPadrao } from '../../types/cub';

// ─── Helpers de parsing ──────────────────────────────────────

/** Extrai número de dormitórios da descrição ABNT.
 *  Ex: "3 dorm. | ..." → 3  |  "Sem dorm. | ..." → null */
function parseDorm(descricao: string | null): number | null {
  if (!descricao) return null;
  const m = descricao.match(/^(\d+)\s+dorm\./);
  return m ? parseInt(m[1], 10) : null;
}

/** Extrai área real (m²) da descrição ABNT em formato BRL.
 *  Ex: "... | Área real 5.998,73 m² | ..." → 5998.73 */
function parseAreaReal(descricao: string | null): number | null {
  if (!descricao) return null;
  const m = descricao.match(/Área real ([\d.]+,\d+)/);
  if (!m) return null;
  return parseFloat(m[1].replace(/\./g, '').replace(',', '.'));
}

/** Formata m² com separador de milhar BR. Ex: 5998.73 → "5.998,73" */
function fmtM2(n: number | null | undefined): string {
  if (n == null) return '—';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n) + ' m²';
}

// ─── Agrupamento por variantes (Baixo / Normal / Alto) ───────

/** Retorna a chave de grupo removendo o sufixo de padrão.
 *  R8-N → "R8" | PP-4-B → "PP-4" | GI → "GI" | RP1Q → "RP1Q" */
function grupoKey(codigo: string): string {
  return codigo.replace(/-[A-Z]$/, '');
}

/** Retira o sufixo de padrão do nome para usar como título do grupo.
 *  "Residencial 8 pav. – Normal" → "Residencial 8 pav." */
function nomeBase(nome: string): string {
  return nome.replace(/\s*[–—-]\s*(Baixo|Normal|Alto)\s+padrão/i, '').trim();
}

interface Grupo {
  key:     string;
  label:   string;
  projetos: ProjetoPadrao[];
}

function agrupar(projetos: ProjetoPadrao[]): Grupo[] {
  const mapa = new Map<string, Grupo>();
  for (const p of projetos) {
    const key = grupoKey(p.codigo);
    if (!mapa.has(key)) {
      mapa.set(key, { key, label: nomeBase(p.nome), projetos: [] });
    }
    mapa.get(key)!.projetos.push(p);
  }
  return Array.from(mapa.values());
}

// ─── Badge de padrão ─────────────────────────────────────────

const BADGE_PADRAO: Record<string, string> = {
  BAIXO:  'bg-brand-50 text-brand-800 border border-brand-200 dark:bg-brand-900/40 dark:text-brand-200 dark:border-brand-700/60',
  NORMAL: 'bg-green-100 text-green-700 border border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-800/60',
  ALTO:   'bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
};

const LABEL_PADRAO: Record<string, string> = {
  BAIXO:  'Baixo',
  NORMAL: 'Normal',
  ALTO:   'Alto',
};

// ─── Componente de card individual ───────────────────────────

interface CardProps {
  projeto:    ProjetoPadrao;
  ativo:      boolean;
  onSelect:   (p: ProjetoPadrao) => void;
}

function CardProjeto({ projeto, ativo, onSelect }: CardProps) {
  const dorm     = projeto.dormitorios ?? parseDorm(projeto.descricao);
  const areaReal = projeto.areaReal   ?? parseAreaReal(projeto.descricao);

  const bordaAtiva: Record<string, string> = {
    BAIXO:  'border-brand-500 bg-brand-50 dark:bg-brand-900/30 shadow-md',
    NORMAL: 'border-green-500 bg-green-50 dark:bg-green-950/35 shadow-md',
    ALTO:   'border-amber-500 bg-amber-50 dark:bg-amber-950/35 shadow-md',
  };

  const bordaInativa = 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-brand-300 dark:hover:border-brand-500/60 hover:bg-brand-50/30 dark:hover:bg-slate-800 hover:shadow-sm';

  const bordaClasse = ativo
    ? (projeto.padrao ? bordaAtiva[projeto.padrao] ?? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 shadow-md' : 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 shadow-md')
    : bordaInativa;

  return (
    <button
      type="button"
      onClick={() => onSelect(projeto)}
      className={[
        'relative flex flex-col gap-2 rounded-xl border-2 p-4 text-left w-full',
        'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400',
        bordaClasse,
      ].join(' ')}
    >
      {/* Indicador de seleção */}
      {ativo && (
        <span className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#0588A6] text-white text-xs">
          ✓
        </span>
      )}

      {/* Sigla em destaque */}
      <span className="font-mono text-lg font-bold text-gray-800 dark:text-slate-100">{projeto.codigo}</span>

      {/* Badge padrão */}
      {projeto.padrao && BADGE_PADRAO[projeto.padrao] && (
        <span className={`self-start rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE_PADRAO[projeto.padrao]}`}>
          {LABEL_PADRAO[projeto.padrao]}
        </span>
      )}

      {/* Atributos */}
      <dl className="mt-1 grid grid-cols-1 gap-y-1 text-xs text-gray-600 dark:text-slate-300">
        {dorm != null && (
          <div className="flex items-center gap-1">
            <span className="text-gray-400">🛏</span>
            <span>{dorm} dormitório{dorm !== 1 ? 's' : ''}</span>
          </div>
        )}
        {areaReal != null && (
          <div className="flex items-center gap-1">
            <span className="text-gray-400">📐</span>
            <span>Área real: <strong>{fmtM2(areaReal)}</strong></span>
          </div>
        )}
        {projeto.areaEquivalente != null && (
          <div className="flex items-center gap-1">
            <span className="text-gray-400">📏</span>
            <span>Área equiv.: <strong>{fmtM2(projeto.areaEquivalente)}</strong></span>
          </div>
        )}
        {projeto.pavimentos != null && (
          <div className="flex items-center gap-1">
            <span className="text-gray-400">🏗</span>
            <span>{projeto.pavimentos} pavimento{projeto.pavimentos !== 1 ? 's' : ''}</span>
          </div>
        )}
      </dl>
    </button>
  );
}

// ─── Componente principal ─────────────────────────────────────

interface Props {
  projetosPadrao:   ProjetoPadrao[];
  siglasFiltradas:  string[];
  selecionado:      ProjetoPadrao | null;
  onSelect:         (projeto: ProjetoPadrao) => void;
}

export default function EtapaProjetoPadrao({
  projetosPadrao,
  siglasFiltradas,
  selecionado,
  onSelect,
}: Props) {
  const filtrados = projetosPadrao.filter(p => siglasFiltradas.includes(p.codigo));
  const grupos    = agrupar(filtrados);

  if (filtrados.length === 0) {
    return (
      <p className="text-sm text-gray-400 italic">
        Nenhum projeto-padrão disponível para o tipo selecionado.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-500 dark:text-slate-400">
        Selecione o projeto-padrão ABNT que melhor representa sua obra.
      </p>

      {grupos.map(grupo => (
        <div key={grupo.key} className="space-y-2">
          {/* Título do grupo — omitido quando é item único sem variantes */}
          {(grupo.projetos.length > 1 || grupos.length > 1) && (
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-slate-500">
              {grupo.label}
            </h3>
          )}

          {/* Cards lado a lado para facilitar comparação */}
          <div
            className={[
              'grid gap-3',
              grupo.projetos.length === 1 ? 'grid-cols-1 max-w-xs' : '',
              grupo.projetos.length === 2 ? 'grid-cols-2'          : '',
              grupo.projetos.length === 3 ? 'grid-cols-3'          : '',
            ].join(' ')}
          >
            {grupo.projetos.map(p => (
              <CardProjeto
                key={p.id}
                projeto={p}
                ativo={selecionado?.id === p.id}
                onSelect={onSelect}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
