// src/components/calculadora/EtapaCliente.tsx
// Etapa 1 do wizard da Calculadora CUB — vínculo com cliente cadastrado
import React, { useState, useEffect, useRef } from 'react';
import { clientesApi } from '../../lib/api';
import type { Cliente } from '../../lib/api';

// ─── Helpers ──────────────────────────────────────────────────

function useDebounce(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

// ─── Componente principal ─────────────────────────────────────

interface Props {
  clienteSelecionado: Cliente | null;
  onSelect: (cliente: Cliente | null) => void; // null = pular
  onClear?: () => void;
}

export default function EtapaCliente({ clienteSelecionado, onSelect, onClear }: Props) {
  const [busca,      setBusca]      = useState('');
  const [resultados, setResultados] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [buscou,     setBuscou]     = useState(false);

  const termoDeb = useDebounce(busca.trim(), 400);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (termoDeb.length === 0) {
      setResultados([]);
      setBuscou(false);
      return;
    }

    setCarregando(true);
    clientesApi
      .listar({ busca: termoDeb, page: 1 })
      .then(res => {
        setResultados(res.data.slice(0, 8));
        setBuscou(true);
      })
      .catch(() => setResultados([]))
      .finally(() => setCarregando(false));
  }, [termoDeb]);

  function handleSelecionarCliente(c: Cliente) {
    onSelect(c);
  }

  function handleLimpar() {
    setBusca('');
    setResultados([]);
    setBuscou(false);
    inputRef.current?.focus();
  }

  function handleTrocar() {
    handleLimpar();
    onClear?.();
  }

  return (
    <div className="space-y-5">

      {/* Descrição */}
      <p className="text-sm text-gray-500 dark:text-slate-400">
        Vincule a estimativa a um cliente cadastrado ou continue sem vínculo.
      </p>

      {/* Cliente já selecionado */}
      {clienteSelecionado && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-green-200 dark:border-green-800/60 bg-green-50 dark:bg-green-950/35 px-4 py-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-green-800 dark:text-green-300">{clienteSelecionado.nome}</p>
            {clienteSelecionado.endereco && (
              <p className="text-xs text-green-600 dark:text-green-400">{clienteSelecionado.endereco}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleTrocar}
            className="flex-shrink-0 rounded-lg border border-green-300 dark:border-green-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/40 transition-colors"
          >
            Trocar
          </button>
        </div>
      )}

      {/* Campo de busca (oculto quando cliente já selecionado) */}
      {!clienteSelecionado && (
        <>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
              {carregando ? (
                <svg className="h-4 w-4 animate-spin text-gray-400" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
              ) : (
                <svg className="h-4 w-4 text-gray-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              )}
            </div>
            <input
              ref={inputRef}
              type="text"
              placeholder="Buscar cliente pelo nome..."
              value={busca}
              onChange={e => setBusca(e.target.value)}
              className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 py-2.5 pl-9 pr-10 text-sm text-gray-800 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            {busca && (
              <button
                type="button"
                onClick={handleLimpar}
                className="absolute inset-y-0 right-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-slate-200"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          {/* Resultados */}
          {resultados.length > 0 && (
            <ul className="divide-y divide-gray-100 dark:divide-slate-800 overflow-hidden rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm">
              {resultados.map(c => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => handleSelecionarCliente(c)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-brand-50 dark:hover:bg-slate-800 transition-colors group"
                  >
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gray-100 dark:bg-slate-800 text-sm font-bold text-gray-500 dark:text-slate-300 group-hover:bg-brand-100 dark:group-hover:bg-brand-900/50 group-hover:text-brand-600 dark:group-hover:text-brand-300">
                      {c.nome.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-800 dark:text-slate-100 group-hover:text-brand-700 dark:group-hover:text-brand-300">
                        {c.nome}
                      </p>
                      {c.endereco && (
                        <p className="truncate text-xs text-gray-400 dark:text-slate-500">{c.endereco}</p>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {buscou && resultados.length === 0 && (
            <p className="text-sm text-gray-400 dark:text-slate-500 italic text-center py-2">
              Nenhum cliente encontrado para "{termoDeb}".
            </p>
          )}
        </>
      )}

      {/* Ações */}
      <div className="flex flex-col gap-3 pt-1 sm:flex-row">
        {clienteSelecionado && (
          <button
            type="button"
            onClick={() => onSelect(clienteSelecionado)}
            className="flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 active:scale-95 transition-all focus:outline-none focus:ring-2 focus:ring-brand-400"
          >
            Continuar com este cliente
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-medium text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
        >
          Continuar sem vincular cliente
        </button>
      </div>

    </div>
  );
}
