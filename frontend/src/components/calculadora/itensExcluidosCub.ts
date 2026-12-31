// components/calculadora/itensExcluidosCub.ts
// Relação oficial dos 8 grupos de itens NÃO incluídos no CUB — ABNT NBR 12.721:2006 (Item 8.3.5)

export const NORMA_CUB_REFERENCIA = 'ABNT NBR 12.721:2006 — Item 8.3.5';

export interface ItemExcluidoCub {
  numero: number;
  titulo: string;
  descricao: string;
  resumoPdf: string;
}

export const ITENS_EXCLUIDOS_CUB: readonly ItemExcluidoCub[] = [
  {
    numero: 1,
    titulo: 'Fundações especiais e submuramentos',
    descricao:
      'Estacas, tubulões, tirantes, cortinas de contenção, rebaixamento de lençol freático e demais obras geotécnicas especiais.',
    resumoPdf: 'estacas, tubulões, tirantes, contenções e rebaixamento de lençol.',
  },
  {
    numero: 2,
    titulo: 'Elevadores e equipamentos especiais',
    descricao:
      'Elevadores, escadas rolantes, bombas de recalque, geradores, aquecedores, compactadores e equipamentos de garagem.',
    resumoPdf: 'elevadores, bombas de recalque, geradores, aquecedores e compactadores.',
  },
  {
    numero: 3,
    titulo: 'Instalações especiais',
    descricao:
      'Ar-condicionado central ou split, prevenção e combate a incêndio, telefonia, interfone, CFTV, automação, gás canalizado, SPDA e aquecimento solar.',
    resumoPdf: 'ar-condicionado, incêndio, CFTV/telefonia, automação, gás, SPDA e solar.',
  },
  {
    numero: 4,
    titulo: 'Obras complementares e urbanização',
    descricao:
      'Pavimentação e calçadas externas, paisagismo, jardinagem, piscinas, quadras, áreas de lazer, recreação e guaritas.',
    resumoPdf: 'calçadas externas, paisagismo, piscinas, quadras, lazer e guaritas.',
  },
  {
    numero: 5,
    titulo: 'Muros, divisas e terraplanagem',
    descricao:
      'Muros de divisa ou de arrimo, fechamentos perimetrais, movimentação de terra, escavações especiais e demolições.',
    resumoPdf: 'muros de divisa/arrimo, fechamentos, terraplanagem e demolições.',
  },
  {
    numero: 6,
    titulo: 'Projetos, estudos e licenças',
    descricao:
      'Projetos arquitetônico, estrutural e complementares, sondagem, topografia, alvarás, aprovações, ART/RRT e ligações definitivas.',
    resumoPdf: 'projetos, sondagem, topografia, alvarás, ART/RRT e ligações definitivas.',
  },
  {
    numero: 7,
    titulo: 'Terreno, impostos e despesas legais',
    descricao:
      'Aquisição do terreno, ITBI, escritura e registro, ISS, taxas cartoriais, incorporação e despesas de comercialização.',
    resumoPdf: 'terreno, ITBI, escritura/registro, ISS, taxas, incorporação e vendas.',
  },
  {
    numero: 8,
    titulo: 'Remuneração da construtora (BDI)',
    descricao:
      'Administração central, seguros, garantias, riscos, despesas financeiras e lucro (nesta estimativa, o BDI configurado é acrescido separadamente).',
    resumoPdf: 'admin. central, seguros, riscos e lucro (BDI acrescido à parte nesta estimativa).',
  },
] as const;

export const NOTA_TECNICA_CUB_RODAPE =
  'Utilize esta estimativa apenas como referência paramétrica inicial. Os 8 grupos acima devem ser orçados separadamente com projetos e cotações específicas.';
