// src/hooks/useCub.ts
// Hook para acesso aos dados CUB e à calculadora paramétrica
import { useState, useEffect, useCallback } from 'react';
import { cubApi } from '../lib/api';
import type {
  ProjetoPadrao,
  EstadoDisponivel,
  CalculadoraInput,
  CalculadoraResultado,
} from '../types/cub';

// ─── Fatores de equivalência por projeto-padrão ABNT ─────────────────────────
// Fórmula: Área Equivalente = Área Construída × Fator
// Fonte: ABNT NBR 12721 — relação Área Equivalente / Área Real de cada projeto

export const FATORES_EQUIVALENCIA: Readonly<Record<string, number>> = {
  'R1-B':     0.8857,
  'R1-N':     0.9345,
  'R1-A':     0.9360,
  'RP1Q':     1.0000,
  'PIS':      0.9865,
  'PP-4-B':   0.6551,
  'PP-4-N':   0.7106,
  'R8-B':     0.6730,
  'R8-N':     0.6894,
  'R8-A':     0.7850,
  'R16-N':    0.7786,
  'R16-A':    0.7906,
  'CAL-8-N':  0.5851,
  'CAL-8-A':  0.5851,
  'CSL-8-N':  0.6599,
  'CSL-8-A':  0.6599,
  'CSL-16-N': 0.6274,
  'CSL-16-A': 0.6274,
  'GI':       1.0000,
};

/**
 * Calcula a área equivalente a partir da área construída e da sigla do projeto-padrão.
 * Se a sigla não for reconhecida, assume fator 1,0 (área equiv. = área construída).
 */
export function calcularAreaEquivalente(areaConstruida: number, sigla: string): number {
  const fator = FATORES_EQUIVALENCIA[sigla] ?? 1.0;
  return areaConstruida * fator;
}

interface UseCubReturn {
  projetosPadrao:     ProjetoPadrao[];
  estadosDisponiveis: EstadoDisponivel[];
  calcular:           (input: CalculadoraInput) => Promise<CalculadoraResultado>;
  loading:            boolean;
  error:              string | null;
}

export function useCub(): UseCubReturn {
  const [projetosPadrao,     setProjetosPadrao]     = useState<ProjetoPadrao[]>([]);
  const [estadosDisponiveis, setEstadosDisponiveis] = useState<EstadoDisponivel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  // Carrega listas de referência ao montar
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        const [projetos, estados] = await Promise.all([
          cubApi.getProjetosPadrao(),
          cubApi.getEstadosDisponiveis(),
        ]);
        setProjetosPadrao(projetos);
        setEstadosDisponiveis(estados);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar dados CUB');
      } finally {
        setLoading(false);
      }
    };

    init();
  }, []);

  // Executa o cálculo paramétrico via API
  const calcular = useCallback(
    async (input: CalculadoraInput): Promise<CalculadoraResultado> => {
      setLoading(true);
      setError(null);
      try {
        return await cubApi.calcularOrcamentoParametrico(input);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao calcular estimativa';
        setError(msg);
        throw new Error(msg);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  return { projetosPadrao, estadosDisponiveis, calcular, loading, error };
}
