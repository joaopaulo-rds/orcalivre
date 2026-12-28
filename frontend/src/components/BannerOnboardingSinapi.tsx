// components/BannerOnboardingSinapi.tsx — Aviso amigável de primeiro uso quando não há base SINAPI instalada
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { sinapiApi } from '../lib/api';
import { useAppConfig } from '../lib/appConfig';
import { decodificarJwt, obterToken } from '../lib/auth';

interface BannerOnboardingSinapiProps {
  className?: string;
  style?: React.CSSProperties;
}

export default function BannerOnboardingSinapi({ className, style }: BannerOnboardingSinapiProps) {
  const navigate = useNavigate();
  const { config } = useAppConfig();

  const { data: versaoAtiva, isLoading, isError } = useQuery({
    queryKey: ['sinapi', 'versao-ativa'],
    queryFn: () => sinapiApi.versaoAtiva(),
    staleTime: 60_000,
    retry: 1,
  });

  if (isLoading || isError || versaoAtiva !== null) {
    return null;
  }

  const podeImportar = !config.authEnabled || Boolean(decodificarJwt(obterToken())?.isAdmin);

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
        padding: '14px 18px',
        borderRadius: 12,
        background: 'var(--info-bg)',
        border: '1px solid var(--info-border)',
        color: 'var(--info-text)',
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 240, flex: 1 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            background: '#0588A6',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 16,
            flexShrink: 0,
          }}
          aria-hidden="true"
        >
          ↓
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--info-text)', marginBottom: 2 }}>
            Nenhuma tabela SINAPI instalada ainda
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            {podeImportar
              ? 'Baixe a tabela oficial mais recente direto das Releases do GitHub em 1 clique — sem precisar usar terminal ou extrair arquivos manualmente.'
              : 'Peça ao administrador do sistema para baixar a tabela SINAPI mais recente em Administração › Importar SINAPI.'}
          </div>
        </div>
      </div>

      {podeImportar && (
        <button
          type="button"
          onClick={() => navigate('/admin/sinapi-import')}
          style={{
            padding: '9px 16px',
            borderRadius: 8,
            border: 'none',
            background: '#0588A6',
            color: 'white',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            fontFamily: 'inherit',
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = '#025a6e'; }}
          onMouseLeave={e => { e.currentTarget.style.background = '#0588A6'; }}
        >
          Baixar SINAPI agora →
        </button>
      )}
    </div>
  );
}
