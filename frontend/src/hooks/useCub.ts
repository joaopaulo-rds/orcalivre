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
