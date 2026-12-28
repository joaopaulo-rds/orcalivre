// src/types/cub.ts
// Tipos relacionados à Calculadora CUB (ABNT NBR 12721:2006)

// ─── Projetos-padrão ABNT ────────────────────────────────────

export interface ProjetoPadrao {
  id: string;
  codigo: string;           // ex: "R8-N", "CAL-8-A", "GI"
  nome: string;             // ex: "Residencial 8 pav. – Normal"
  tipo: string;             // categoria: "RESIDENCIAL" | "COMERCIAL" | "GALPAO" | "POPULAR" | "SOCIAL"
  padrao: string | null;    // "BAIXO" | "NORMAL" | "ALTO" | null (para galpão/social)
  descricao: string | null; // ex: "3 dorm. | Área real 5.998,73 m² | Garagem + Pilotis + 8 pav."
  dormitorios?: number | null;
  areaReal?: number | null;         // área construída real do projeto-padrão (m²)
  areaEquivalente?: number | null;  // área equivalente ABNT usada no cálculo (m²)
  pavimentos?: number | null;       // total de pavimentos incluindo garagem
}

// ─── Valor CUB mensal ────────────────────────────────────────

export interface CubValor {
  id: string;
  projetoPadraoId: string;
  estado: string;           // UF: "GO", "SP", "RJ"...
  mesReferencia: string;    // ISO date string: "2026-01-01T00:00:00.000Z"
  desonerado: boolean;      // true = com desoneração, false = sem desoneração
  materiais: number;        // R$/m²
  maoDeObra: number;        // R$/m²
  despesasAdministrativas: number; // R$/m²
  equipamentos: number;     // R$/m²
  cubTotal: number;         // R$/m² (soma das 4 composições)
}

// ─── Estados disponíveis no banco ────────────────────────────

export interface EstadoDisponivel {
  estado: string;
  mesReferencia: string;
  desonerado: boolean;
  totalProjetos: number;
}

export interface EstadosDisponiveisPaginadoResponse {
  itens: EstadoDisponivel[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  estadosDisponiveis: string[];
  anosDisponiveis: number[];
}

// ─── Entrada do cálculo paramétrico ─────────────────────────

export interface CalculadoraInput {
  sigla: string;           // código do projeto-padrão: "R8-N"
  estado: string;          // UF: "GO"
  area: number;            // área total do projeto do usuário (m²)
  areaEquivalente: number; // área CUB a usar no cálculo (pode diferir de area)
  bdi: number;             // BDI em percentual: 25 = 25%
  desonerado: boolean;
  mes: number;             // 1–12
  ano: number;             // ex: 2026
}

// ─── Resultado do cálculo paramétrico ───────────────────────

export interface CalculadoraResultado {
  materiais: number;       // custo total de materiais (R$)
  maoDeObra: number;       // custo total de mão de obra (R$)
  despesasAdm: number;     // custo total de despesas administrativas (R$)
  equipamentos: number;    // custo total de equipamentos (R$)
  subtotal: number;        // custo direto total sem BDI (R$)
  bdiValor: number;        // valor do BDI (R$)
  total: number;           // custo total com BDI (R$)
  cubUtilizado: number;    // CUB/m² de referência usado no cálculo
  areaEquivalente: number; // área usada no cálculo (m²)
}

// ─── Payload para importação via API ────────────────────────

export interface ImportarCubPayload {
  conteudo: string;          // texto bruto do Relatório 5
  estado?: string;           // override de UF (se não detectado no texto)
  mes?: number;              // override de mês
  ano?: number;              // override de ano
  desonerado?: boolean;      // override da modalidade
}

export interface ImportarCubResultado {
  estado: string;
  mesReferencia: string;
  desonerado: boolean;
  inseridos: number;
  atualizados: number;
  ignorados: number;
  detalhes: Array<{
    codigo: string;
    acao: 'inserido' | 'atualizado' | 'ignorado';
    cubTotal?: number;
    motivo?: string;
  }>;
  /** Caminho do arquivo salvo no servidor (retornado apenas pelo endpoint upload-pdf) */
  arquivoSalvo?: string;
}

// ─── Pacote aberto CUB v1 e cadastro manual ─────────────────

export interface CubManualItemInput {
  codigo: string;
  materiais: number;
  maoDeObra: number;
  despesasAdministrativas: number;
  equipamentos: number;
  cubTotal?: number;
}

export interface CubManualPayload {
  estado: string;
  mes: number;
  ano: number;
  desonerado: boolean;
  fonte?: string;
  valores: CubManualItemInput[];
}

export interface ImportarPacoteCubResumoTabela {
  estado: string;
  mes: number;
  ano: number;
  desonerado: boolean;
  fonte: string;
  inseridos: number;
  atualizados: number;
  ignorados: number;
}

export interface ImportarPacoteCubResultado {
  totalTabelas: number;
  inseridos: number;
  atualizados: number;
  ignorados: number;
  tabelas: ImportarPacoteCubResumoTabela[];
}

export interface CubValorComProjeto extends CubValor {
  fonte?: string;
  projetoPadrao?: {
    codigo: string;
    nome: string;
    categoria: string;
    padrao: string | null;
    areaProjeto: number | null;
  };
}

export interface PacoteCubV1 {
  format: 'orcalivre-cub' | 'obrasmais-cub';
  schemaVersion: 1;
  geradoEm: string;
  origem: string;
  tabelas: Array<{
    estado: string;
    mes: number;
    ano: number;
    desonerado: boolean;
    fonte: string;
    valores: CubManualItemInput[];
  }>;
}

export interface ReleaseCubItem {
  nome: string;
  tag: string;
  mes: number | null;
  ano: number | null;
  tamanhoBytes: number;
  downloadUrl: string;
  jaImportada: boolean;
  publicadaEm: string | null;
}

export interface ReleasesCubResponse {
  releases: ReleaseCubItem[];
}

export interface ManifestoPacoteCub {
  arquivo: string;
  url: string;
  tamanhoBytes: number;
  sha256: string | null;
  tipo: string;
  ano?: number;
}

export interface StatusBaseHistoricaCub {
  local: {
    totalCub: number;
    totalInsumos: number;
    totalUfsCub: number;
    totalUfsInsumos: number;
    primeiroMes: string | null;
    ultimoMes: string | null;
    ultimoMesCub: string | null;
    ultimoMesInsumos: string | null;
  };
  remoto: {
    disponivel: boolean;
    offline: boolean;
    ultimaAtualizacao: string | null;
    ultimoMesGlobal: string | null;
    pacotes: {
      cubHistorico: ManifestoPacoteCub | null;
      insumosHistorico: ManifestoPacoteCub | null;
      cubAnuais: ManifestoPacoteCub[];
      insumosAnuais: ManifestoPacoteCub[];
    } | null;
  };
  possuiHistorico: boolean;
  haAtualizacaoDisponivel: boolean;
  tipoSyncRecomendado: 'completo' | 'incremental';
}

export interface SincronizacaoCubProgresso {
  etapa: string;
  percentual: number;
  mensagem: string;
}

export interface SincronizacaoCubResultado {
  modo: 'completo' | 'incremental';
  cub: { tabelas: number; inseridos: number; atualizados: number; ignorados: number };
  insumos: { tabelas: number; inseridos: number; atualizados: number; ignorados: number };
  ultimoMesGlobal: string | null;
}
