// src/components/relatorios/RelatorioObservacoes.tsx
// Bloco clean / white-label de Observações, Condições e Validade da Proposta.

import type { OrcamentoDetalhe } from '../../lib/api';
import { gerarObservacoesPadrao } from '../../lib/bdi';

interface RelatorioObservacoesProps {
  orc: Pick<
    OrcamentoDetalhe,
    'estado' | 'desonerado' | 'bdiPercentual' | 'observacoes' | 'validadeDias' | 'condicoesPagamento' | 'prazoExecucao'
  >;
  sinapiStr: string;
}

export default function RelatorioObservacoes({ orc, sinapiStr }: RelatorioObservacoesProps) {
  const textoObservacoes = orc.observacoes?.trim()
    ? orc.observacoes
    : gerarObservacoesPadrao({
        estado: orc.estado,
        desonerado: orc.desonerado,
        bdiPercentual: orc.bdiPercentual,
        sinapiStr,
      });

  const linhas = textoObservacoes
    .split(/\r?\n/)
    .map(l => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean);

  const validade = orc.validadeDias && Number(orc.validadeDias) > 0 ? Number(orc.validadeDias) : 30;
  const condicoes = orc.condicoesPagamento?.trim();
  const prazo = orc.prazoExecucao?.trim();

  return (
    <div className="rpt-footer-box obs">
      <div className="rpt-footer-title">Observações</div>
      <ul className="rpt-obs-lista">
        {linhas.map((linha, idx) => (
          <li key={`obs-${idx}`}>{linha}</li>
        ))}
      </ul>

      {(condicoes || prazo) && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontSize: 11,
            color: '#334155',
            lineHeight: 1.4,
          }}
        >
          {prazo && (
            <div>
              <strong style={{ color: '#0f172a' }}>Prazo estimado de execução:</strong> {prazo}
            </div>
          )}
          {condicoes && (
            <div>
              <strong style={{ color: '#0f172a' }}>Condições de pagamento:</strong> {condicoes}
            </div>
          )}
        </div>
      )}

      <div className="rpt-validade">
        Validade desta proposta: {validade} {validade === 1 ? 'dia' : 'dias'} a partir da data de emissão.
      </div>
    </div>
  );
}
