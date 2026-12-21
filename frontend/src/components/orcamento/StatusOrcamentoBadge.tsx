// src/components/orcamento/StatusOrcamentoBadge.tsx
// Badge clicável de status do orçamento com dropdown flutuante (position: fixed).

import { useState, useRef, useEffect } from 'react';
import type { StatusOrcamento } from '../../lib/api';

export interface StatusConfigItem {
  value: StatusOrcamento;
  label: string;
  bg: string;
  color: string;
  border: string;
  dot: string;
}

export const STATUS_LIST: StatusConfigItem[] = [
  { value: 'RASCUNHO', label: 'Rascunho', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1', dot: '#64748b' },
  { value: 'ENVIADO',  label: 'Enviado',  bg: '#e8f7fa', color: '#025a6e', border: '#a3dce8', dot: '#0588A6' },
  { value: 'APROVADO', label: 'Aprovado', bg: '#dcfce7', color: '#15803d', border: '#86efac', dot: '#16a34a' },
  { value: 'EM_OBRA',  label: 'Em Obra',  bg: '#fef3c7', color: '#b45309', border: '#fcd34d', dot: '#d97706' },
  { value: 'RECUSADO', label: 'Recusado', bg: '#fee2e2', color: '#b91c1c', border: '#fca5a5', dot: '#dc2626' },
];

export const STATUS_MAP: Record<string, StatusConfigItem> = Object.fromEntries(
  STATUS_LIST.map(item => [item.value, item]),
);

const FALLBACK_LEGADO: StatusConfigItem = {
  value: 'RASCUNHO',
  label: 'Arquivado',
  bg: '#f1f5f9',
  color: '#64748b',
  border: '#cbd5e1',
  dot: '#94a3b8',
};

export function getStatusConfig(status: string | undefined | null): StatusConfigItem {
  if (!status) return STATUS_MAP.RASCUNHO;
  return STATUS_MAP[status] ?? { ...FALLBACK_LEGADO, label: status === 'ARQUIVADO' ? 'Arquivado' : status };
}

interface StatusOrcamentoBadgeProps {
  status: StatusOrcamento | string | undefined | null;
  onChange?: (novoStatus: StatusOrcamento) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

export default function StatusOrcamentoBadge({
  status,
  onChange,
  disabled = false,
  size = 'md',
}: StatusOrcamentoBadgeProps) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const cfg = getStatusConfig(status);
  const editavel = Boolean(onChange) && !disabled;

  useEffect(() => {
    if (!aberto) return;
    function handleClickFora(e: MouseEvent) {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        setAberto(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false);
    }
    document.addEventListener('mousedown', handleClickFora);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickFora);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [aberto]);

  function abrirMenu(e: React.MouseEvent) {
    e.stopPropagation();
    if (!editavel) return;
    if (aberto) {
      setAberto(false);
      return;
    }
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuH = 210;
    const menuW = 160;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < menuH ? Math.max(8, rect.top - menuH - 4) : rect.bottom + 4;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - menuW - 8);
    setPos({ top, left });
    setAberto(true);
  }

  return (
    <div style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        ref={btnRef}
        type="button"
        onClick={abrirMenu}
        disabled={disabled}
        title={editavel ? 'Clique para alterar o status' : cfg.label}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: size === 'sm' ? 5 : 6,
          padding: size === 'sm' ? '3px 9px' : '4px 10px',
          borderRadius: 999,
          fontSize: size === 'sm' ? 11 : 11.5,
          fontWeight: 600,
          lineHeight: 1.2,
          background: cfg.bg,
          color: cfg.color,
          border: `1px solid ${cfg.border}`,
          cursor: editavel ? 'pointer' : 'default',
          whiteSpace: 'nowrap',
          fontFamily: "'DM Sans', sans-serif",
          opacity: disabled ? 0.65 : 1,
          transition: 'filter 0.12s',
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
        <span>{cfg.label}</span>
        {editavel && (
          <span style={{ fontSize: 8, opacity: 0.75, marginLeft: 1 }}>▾</span>
        )}
      </button>

      {aberto && (
        <div
          ref={menuRef}
          onClick={e => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: pos.top,
            left: pos.left,
            zIndex: 1200,
            minWidth: 156,
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
            padding: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {STATUS_LIST.map(item => {
            const ativo = item.value === status;
            return (
              <button
                key={item.value}
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setAberto(false);
                  if (item.value !== status && onChange) {
                    onChange(item.value);
                  }
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '7px 10px',
                  border: 'none',
                  borderRadius: 7,
                  background: ativo ? item.bg : 'transparent',
                  color: ativo ? item.color : '#334155',
                  fontSize: 12.5,
                  fontWeight: ativo ? 700 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: "'DM Sans', sans-serif",
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: item.dot, flexShrink: 0 }} />
                <span style={{ flex: 1 }}>{item.label}</span>
                {ativo && <span style={{ fontSize: 11 }}>✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
