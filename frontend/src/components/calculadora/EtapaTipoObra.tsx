// src/components/calculadora/EtapaTipoObra.tsx
// Etapa 1 do wizard da Calculadora CUB — seleção do tipo de obra
import React from 'react';

interface TipoObraOpcao {
  tipo:   string;
  label:  string;
  emoji:  string;
  siglas: string[];
  descricao: string;
}

const OPCOES: TipoObraOpcao[] = [
  {
    tipo:     'CASA',
    label:    'Casa Residencial',
    emoji:    '🏠',
    siglas:   ['R1-B', 'R1-N', 'R1-A'],
    descricao: 'Unifamiliar, 1 pavimento — padrão Baixo, Normal ou Alto',
  },
  {
    tipo:     'EDIFICIO',
    label:    'Prédio Residencial',
    emoji:    '🏢',
    siglas:   ['PP-4-B', 'PP-4-N', 'R8-B', 'R8-N', 'R8-A', 'R16-N', 'R16-A'],
    descricao: 'Popular (4 pav.) ou multifamiliar (8 e 16 pav.)',
  },
  {
    tipo:     'COMERCIAL',
    label:    'Comercial',
    emoji:    '🏪',
    siglas:   ['CAL-8-N', 'CAL-8-A', 'CSL-8-N', 'CSL-8-A', 'CSL-16-N', 'CSL-16-A'],
    descricao: 'Andares livres ou salas/lojas — 8 e 16 pavimentos',
  },
  {
    tipo:     'GALPAO',
    label:    'Galpão Industrial',
    emoji:    '🏭',
    siglas:   ['GI'],
    descricao: 'Galpão com área administrativa, vestiário e depósito',
  },
  {
    tipo:     'POPULAR',
    label:    'Popular / Social',
    emoji:    '🏘',
    siglas:   ['RP1Q', 'PIS'],
    descricao: 'Residência popular 1 quarto ou Projeto de Interesse Social',
  },
];

interface Props {
  selecionado?: string;
  onSelect: (tipo: string, siglasFiltradas: string[]) => void;
}

export default function EtapaTipoObra({ selecionado, onSelect }: Props) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500 dark:text-slate-400 mb-4">
        Selecione o tipo de obra para filtrar os projetos-padrão ABNT disponíveis.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {OPCOES.map(opcao => {
          const ativo = selecionado === opcao.tipo;
          return (
            <button
              key={opcao.tipo}
              type="button"
              onClick={() => onSelect(opcao.tipo, opcao.siglas)}
              className={[
                'flex flex-col items-start gap-1 rounded-xl border-2 p-4 text-left',
                'transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand-400',
                ativo
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 shadow-md'
                  : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-brand-300 dark:hover:border-brand-500/60 hover:bg-brand-50/40 dark:hover:bg-slate-800 hover:shadow-sm',
              ].join(' ')}
            >
              <span className="text-3xl leading-none">{opcao.emoji}</span>

              <span className={`font-semibold text-sm mt-1 ${ativo ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-slate-100'}`}>
                {opcao.label}
              </span>

              <span className="text-xs text-gray-500 dark:text-slate-400 leading-snug">
                {opcao.descricao}
              </span>

              <div className="mt-2 flex flex-wrap gap-1">
                {opcao.siglas.map(sigla => (
                  <span
                    key={sigla}
                    className={[
                      'rounded px-1.5 py-0.5 text-[10px] font-mono font-medium',
                      ativo
                        ? 'bg-brand-100 dark:bg-brand-900/60 text-brand-700 dark:text-brand-200'
                        : 'bg-gray-100 dark:bg-slate-700/70 text-gray-500 dark:text-slate-300',
                    ].join(' ')}
                  >
                    {sigla}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
