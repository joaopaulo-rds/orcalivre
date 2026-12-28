// src/components/relatorios/RelatorioCabecalhoClean.tsx
// Cabeçalho 100% clean / white-label para relatórios e prévia em Minha Conta.
import type { EmpresaPerfil } from '../../lib/api';
import { montarLinhaSecundariaEmissor } from '../../hooks/useEmpresaPerfil';
import { fmtData, fmtDataLonga } from './relatorioUtils';

export interface RelatorioCabecalhoCleanProps {
  empresa?: Partial<EmpresaPerfil> | null;
  tituloObra: string;
  tipoRelatorio: string;
  dataEmissaoIso: string;
  clienteNome?: string | null;
  areaM2?: number | null;
  sinapiStr: string;
  referenciaLabel?: string;
  numeroOrcamento?: string | null;
}

export default function RelatorioCabecalhoClean({
  empresa,
  tituloObra,
  tipoRelatorio,
  dataEmissaoIso,
  clienteNome,
  areaM2,
  sinapiStr,
  referenciaLabel,
  numeroOrcamento,
}: RelatorioCabecalhoCleanProps) {
  const labelRef = referenciaLabel
    || (sinapiStr.includes('GOINFRA') && sinapiStr.includes('·')
      ? 'Bases de Referência'
      : sinapiStr.includes('GOINFRA')
        ? 'Base de Referência'
        : 'Versão SINAPI');
  const nomeEmissor = empresa?.nome?.trim() || null;
  const linhaSecundaria = montarLinhaSecundariaEmissor(empresa);
  const enderecoPartes = [empresa?.endereco?.trim(), empresa?.cidadeUf?.trim()].filter(
    (p): p is string => Boolean(p),
  );
  const linhaEndereco = enderecoPartes.join(' · ');
  const temLogo = Boolean(empresa?.logoBase64);
  const temBlocoEmissor = Boolean(temLogo || nomeEmissor || linhaSecundaria || linhaEndereco);

  return (
    <div className="rpt-header-clean">
      {temBlocoEmissor && (
        <>
          <div className="rpt-emissor-row">
            {temLogo && (
              <img
                src={empresa!.logoBase64!}
                alt={nomeEmissor || 'Logo'}
                className="rpt-clean-logo"
              />
            )}
            <div className="rpt-emissor-info">
              {nomeEmissor && <div className="rpt-emissor-nome">{nomeEmissor}</div>}
              {linhaSecundaria && <div className="rpt-emissor-meta">{linhaSecundaria}</div>}
              {linhaEndereco && <div className="rpt-emissor-endereco">{linhaEndereco}</div>}
            </div>
          </div>
          <div className="rpt-header-divider" />
        </>
      )}

      <div className="rpt-title">{tituloObra}</div>
      <div className="rpt-subtitle">
        {tipoRelatorio} · Emitido em {fmtDataLonga(dataEmissaoIso)}
      </div>

      <div className="rpt-meta-grid">
        <div className="rpt-meta-card">
          <div className="rpt-meta-label">Cliente</div>
          <div className="rpt-meta-value">{clienteNome?.trim() || '—'}</div>
        </div>
        <div className="rpt-meta-card">
          <div className="rpt-meta-label">Área da Obra</div>
          <div className="rpt-meta-value">
            {areaM2 && areaM2 > 0 ? `${areaM2.toLocaleString('pt-BR')} m²` : '—'}
          </div>
        </div>
        <div className="rpt-meta-card">
          <div className="rpt-meta-label">Data de Emissão</div>
          <div className="rpt-meta-value">{fmtData(dataEmissaoIso)}</div>
        </div>
        <div className="rpt-meta-card">
          <div className="rpt-meta-label">{labelRef}</div>
          <div className="rpt-meta-value">{sinapiStr || '—'}</div>
        </div>
        <div className="rpt-meta-card">
          <div className="rpt-meta-label">Nº do Orçamento</div>
          <div className="rpt-meta-value rpt-meta-mono">
            {numeroOrcamento?.trim() || '—'}
          </div>
        </div>
      </div>
    </div>
  );
}
