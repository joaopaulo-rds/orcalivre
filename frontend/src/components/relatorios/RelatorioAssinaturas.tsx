// src/components/relatorios/RelatorioAssinaturas.tsx
// Bloco profissional de 2 assinaturas (Opção A) — clean / white-label.
import type { EmpresaPerfil } from '../../lib/api';
import {
  formatarDocumentoCliente,
  formatarDocumentoPerfil,
  formatarRegistroProfissional,
  obterEmailComercial,
} from '../../hooks/useEmpresaPerfil';
import { fmtDataLonga } from './relatorioUtils';

export interface RelatorioAssinaturasProps {
  empresa?: Partial<EmpresaPerfil> | null;
  cliente?: { nome?: string | null; cnpjCpf?: string | null } | null;
  dataEmissaoIso: string;
}

export default function RelatorioAssinaturas({
  empresa,
  cliente,
  dataEmissaoIso,
}: RelatorioAssinaturasProps) {
  const cidadeUf = empresa?.cidadeUf?.trim();
  const dataExtenso = fmtDataLonga(dataEmissaoIso);
  const localData = cidadeUf ? `${cidadeUf}, ${dataExtenso}` : dataExtenso;

  const nomeEmpresa = empresa?.nome?.trim() || null;
  const respTecnico = empresa?.responsavelTecnico?.trim() || null;
  const nomePrincipalResp = respTecnico || nomeEmpresa || 'Responsável Técnico';
  const registro = formatarRegistroProfissional(empresa);
  const docEmissor = formatarDocumentoPerfil(empresa);
  const telefone = empresa?.telefone?.trim() || null;
  const emailComercial = obterEmailComercial(empresa);

  const linhaRazaoDoc =
    respTecnico && nomeEmpresa && respTecnico.toLowerCase() !== nomeEmpresa.toLowerCase()
      ? [nomeEmpresa, docEmissor].filter(Boolean).join(' · ')
      : docEmissor || '';

  const linhaContato = [telefone, emailComercial].filter(Boolean).join(' · ');

  const nomeCliente = cliente?.nome?.trim() || 'Cliente / Contratante';
  const docCliente = formatarDocumentoCliente(cliente?.cnpjCpf);

  return (
    <div className="rpt-assinaturas-wrap">
      <div className="rpt-assinaturas-local-data">{localData}</div>
      <div className="rpt-assinaturas-grid">
        <div className="rpt-assinatura-col">
          <div className="rpt-assinatura-linha" />
          <div className="rpt-assinatura-cargo">Responsável Técnico / Contratada</div>
          <div className="rpt-assinatura-nome">{nomePrincipalResp}</div>
          {registro && <div className="rpt-assinatura-detalhe">{registro}</div>}
          {linhaRazaoDoc && <div className="rpt-assinatura-detalhe">{linhaRazaoDoc}</div>}
          {linhaContato && <div className="rpt-assinatura-contato">{linhaContato}</div>}
        </div>

        <div className="rpt-assinatura-col">
          <div className="rpt-assinatura-linha" />
          <div className="rpt-assinatura-cargo">De acordo — Cliente / Contratante</div>
          <div className="rpt-assinatura-nome">{nomeCliente}</div>
          {docCliente && <div className="rpt-assinatura-detalhe">{docCliente}</div>}
        </div>
      </div>
    </div>
  );
}
