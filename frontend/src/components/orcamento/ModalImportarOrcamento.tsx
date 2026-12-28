// src/components/orcamento/ModalImportarOrcamento.tsx
// Modal para importar orçamento editável no formato .orcalivre com pré-visualização local.

import { useState, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  clientesApi,
  orcamentosApi,
  type ImportarArquivoOrcamentoResultado,
} from '../../lib/api';
import {
  MAX_ARQUIVO_ORCALIVRE_BYTES,
  parsearPreviewOrcaLivre,
  type PreviewOrcaLivre,
} from '../../lib/orcamentoArquivo';

interface ModalImportarOrcamentoProps {
  open: boolean;
  onClose: () => void;
  onImportado: (resultado: ImportarArquivoOrcamentoResultado) => void;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
}

function fmtTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

function apenasDigitos(v: string | null | undefined): string {
  return String(v || '').replace(/\D+/g, '');
}

export default function ModalImportarOrcamento({
  open,
  onClose,
  onImportado,
}: ModalImportarOrcamentoProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewOrcaLivre | null>(null);
  const [nomeOrcamento, setNomeOrcamento] = useState('');
  const [modoCliente, setModoCliente] = useState<'criar' | 'vincular' | 'nenhum'>('criar');
  const [clienteId, setClienteId] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [importando, setImportando] = useState(false);

  const { data: clientesData } = useQuery({
    queryKey: ['clientes', 'importar-orcalivre'],
    queryFn: () => clientesApi.listar({ limit: 200 }),
    enabled: open,
    staleTime: 60_000,
  });
  const clientes = useMemo(() => clientesData?.data ?? [], [clientesData]);

  // Detecta cliente já existente com mesmo CPF/CNPJ ou mesmo nome
  const clienteSugerido = useMemo(() => {
    if (!preview?.cliente || clientes.length === 0) return null;
    const docAlvo = apenasDigitos(preview.cliente.cnpjCpf);
    if (docAlvo.length >= 11) {
      const porDoc = clientes.find((c) => apenasDigitos(c.cnpjCpf) === docAlvo);
      if (porDoc) return porDoc;
    }
    const nomeAlvo = preview.cliente.nome.trim().toLowerCase();
    return clientes.find((c) => c.nome.trim().toLowerCase() === nomeAlvo) ?? null;
  }, [preview, clientes]);

  function resetar() {
    setArquivo(null);
    setPreview(null);
    setNomeOrcamento('');
    setModoCliente('criar');
    setClienteId('');
    setErro(null);
    setImportando(false);
    setArrastando(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  function handleFechar() {
    if (importando) return;
    resetar();
    onClose();
  }

  async function processarArquivo(file: File | undefined) {
    if (!file) return;
    setErro(null);

    if (file.size > MAX_ARQUIVO_ORCALIVRE_BYTES) {
      setArquivo(null);
      setPreview(null);
      setErro('O arquivo selecionado ultrapassa o limite máximo de 10 MB.');
      return;
    }

    try {
      const texto = await file.text();
      const resultado = parsearPreviewOrcaLivre(texto);
      if (!resultado.ok) {
        setArquivo(null);
        setPreview(null);
        setErro(resultado.error);
        return;
      }

      setArquivo(file);
      setPreview(resultado.preview);
      setNomeOrcamento(resultado.preview.nomeObra);
      setModoCliente(resultado.preview.cliente ? 'criar' : 'nenhum');
      setClienteId('');
    } catch {
      setArquivo(null);
      setPreview(null);
      setErro('Não foi possível ler o arquivo selecionado.');
    }
  }

  async function handleImportar() {
    if (!arquivo || !preview) return;
    if (!nomeOrcamento.trim()) {
      setErro('Informe o nome do orçamento antes de importar.');
      return;
    }
    if (modoCliente === 'vincular' && !clienteId) {
      setErro('Selecione um cliente existente para vincular ao orçamento.');
      return;
    }

    setImportando(true);
    setErro(null);
    try {
      const res = await orcamentosApi.importarArquivo({
        arquivo,
        modoCliente,
        clienteId: modoCliente === 'vincular' ? clienteId : null,
        nomeOrcamento: nomeOrcamento.trim(),
      });
      resetar();
      onImportado(res);
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : 'Erro ao importar arquivo .orcalivre.');
      setImportando(false);
    }
  }

  if (!open) return null;

  const podeImportar =
    Boolean(arquivo && preview) &&
    nomeOrcamento.trim().length > 0 &&
    (modoCliente !== 'vincular' || Boolean(clienteId)) &&
    !importando;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={handleFechar}
        style={{
          position: 'absolute',
          inset: 0,
          background: 'var(--overlay-bg)',
          backdropFilter: 'blur(3px)',
        }}
      />
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 14,
          width: '100%',
          maxWidth: 620,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-modal)',
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        {/* Cabeçalho gradiente azul-petróleo */}
        <div
          style={{
            background: 'linear-gradient(135deg, #025a6e 0%, #0588A6 100%)',
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            color: '#ffffff',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              background: 'rgba(255,255,255,0.16)',
              border: '1px solid rgba(255,255,255,0.22)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            ↑
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Importar Orçamento (.orcalivre)</div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.82)' }}>
              Carrega estrutura, preços, Base Própria e cronograma de forma editável
            </div>
          </div>
          <button
            type="button"
            onClick={handleFechar}
            disabled={importando}
            style={{
              background: 'none',
              border: 'none',
              color: 'rgba(255,255,255,0.85)',
              fontSize: 19,
              cursor: importando ? 'not-allowed' : 'pointer',
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {/* Corpo */}
        <div
          style={{
            padding: '20px 22px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".orcalivre,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              void processarArquivo(f);
            }}
          />

          {/* Área de upload / arquivo selecionado */}
          {!preview || !arquivo ? (
            <div
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastando(false);
                const f = e.dataTransfer.files?.[0];
                void processarArquivo(f);
              }}
              style={{
                border: `2px dashed ${arrastando ? '#0588A6' : 'var(--border-strong)'}`,
                background: arrastando ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
                borderRadius: 12,
                padding: '34px 20px',
                textAlign: 'center',
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: 'var(--bg-brand-soft)',
                  color: 'var(--text-brand-strong)',
                  border: '1px solid var(--info-border)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 22,
                  marginBottom: 10,
                }}
              >
                ↑
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                Arraste um arquivo <code style={{ color: 'var(--text-brand)' }}>.orcalivre</code> aqui ou clique para selecionar
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Arquivo JSON editável gerado pelo OrçaLivre · Limite de 10 MB
              </div>
            </div>
          ) : (
            <>
              {/* Faixa do arquivo carregado */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  background: 'var(--info-bg)',
                  border: '1px solid var(--info-border)',
                  borderRadius: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--info-text)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {arquivo.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {fmtTamanho(arquivo.size)}
                    {preview.numeroOrcamentoOriginal ? ` · Origem Nº ${preview.numeroOrcamentoOriginal}` : ''}
                    {preview.exportadoEm
                      ? ` · Exportado em ${new Date(preview.exportadoEm).toLocaleDateString('pt-BR')}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={importando}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 7,
                    border: '1px solid var(--info-border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--info-text)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: importando ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Trocar arquivo
                </button>
              </div>

              {/* Nome editável do orçamento */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: 6,
                  }}
                >
                  Nome do Orçamento <span style={{ color: 'var(--red-text)' }}>*</span>
                </label>
                <input
                  type="text"
                  value={nomeOrcamento}
                  onChange={(e) => setNomeOrcamento(e.target.value)}
                  placeholder="Nome da obra"
                  style={{
                    width: '100%',
                    border: '1px solid var(--input-border)',
                    borderRadius: 8,
                    padding: '9px 12px',
                    fontSize: 13.5,
                    color: 'var(--input-text)',
                    background: 'var(--input-bg)',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Pré-visualização imediata */}
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 10,
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-brand)',
                  }}
                >
                  Pré-visualização do Conteúdo
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Cliente Original
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                      {preview.cliente ? preview.cliente.nome : 'Sem cliente vinculado'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      UF / Regime
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                      {preview.estado ?? '—'} · {preview.desonerado ? 'Com desoneração' : 'Sem desoneração'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Estrutura
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                      {preview.qtdCapitulos} {preview.qtdCapitulos === 1 ? 'capítulo' : 'capítulos'} ·{' '}
                      {preview.qtdItens} {preview.qtdItens === 1 ? 'item' : 'itens'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Total com BDI
                    </div>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: 'var(--text-brand)',
                        fontFamily: "'DM Mono', monospace",
                        marginTop: 2,
                      }}
                    >
                      {fmtBRL(preview.totalComBdi)}{' '}
                      <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}>
                        (BDI {preview.bdiPercentual.toFixed(2).replace('.', ',')}%)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Badges adicionais */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4, borderTop: '1px solid var(--border-color)' }}>
                  {preview.qtdGoinfra > 0 && (
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: 'var(--amber-bg)',
                        color: 'var(--amber-text)',
                        border: '1px solid var(--amber-border)',
                      }}
                    >
                      GOINFRA: {preview.qtdGoinfra}{' '}
                      {preview.qtdGoinfra === 1 ? 'item' : 'itens'}
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      padding: '3px 9px',
                      borderRadius: 999,
                      background: preview.qtdBasePropria > 0 ? 'var(--bg-brand-soft)' : 'var(--bg-elevated)',
                      color: preview.qtdBasePropria > 0 ? 'var(--text-brand-strong)' : 'var(--text-muted)',
                      border: `1px solid ${preview.qtdBasePropria > 0 ? 'var(--info-border)' : 'var(--border-color)'}`,
                    }}
                  >
                    Base Própria: {preview.qtdBasePropria}{' '}
                    {preview.qtdBasePropria === 1 ? 'composição' : 'composições'}
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      padding: '3px 9px',
                      borderRadius: 999,
                      background: preview.qtdCronograma > 0 ? 'var(--green-bg)' : 'var(--bg-elevated)',
                      color: preview.qtdCronograma > 0 ? 'var(--green-text)' : 'var(--text-muted)',
                      border: `1px solid ${preview.qtdCronograma > 0 ? 'var(--green-border)' : 'var(--border-color)'}`,
                    }}
                  >
                    {preview.qtdCronograma > 0
                      ? `Cronograma: ${preview.qtdCronograma} ${preview.qtdCronograma === 1 ? 'tarefa' : 'tarefas'}`
                      : 'Sem cronograma'}
                  </span>
                </div>

                {preview.qtdBasePropria > 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    As composições da Base Própria serão recriadas com novos códigos sequenciais{' '}
                    <code style={{ fontWeight: 600 }}>BP-XXXX</code>, sem sobrescrever as já existentes.
                  </div>
                )}
              </div>

              {/* Opções de vínculo de cliente */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Cliente no Destino
                </div>

                {preview.cliente ? (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '9px 12px',
                      borderRadius: 9,
                      border: `1.5px solid ${modoCliente === 'criar' ? '#0588A6' : 'var(--border-color)'}`,
                      background: modoCliente === 'criar' ? 'var(--info-bg)' : 'var(--bg-surface)',
                      cursor: 'pointer',
                      fontSize: 13,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <input
                      type="radio"
                      name="modoCliente"
                      checked={modoCliente === 'criar'}
                      onChange={() => setModoCliente('criar')}
                      style={{ accentColor: '#0588A6' }}
                    />
                    <span>
                      Criar cliente automaticamente (<strong>{preview.cliente.nome}</strong>)
                    </span>
                  </label>
                ) : (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '9px 12px',
                      borderRadius: 9,
                      border: `1.5px solid ${modoCliente === 'nenhum' ? '#0588A6' : 'var(--border-color)'}`,
                      background: modoCliente === 'nenhum' ? 'var(--info-bg)' : 'var(--bg-surface)',
                      cursor: 'pointer',
                      fontSize: 13,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <input
                      type="radio"
                      name="modoCliente"
                      checked={modoCliente === 'nenhum'}
                      onChange={() => setModoCliente('nenhum')}
                      style={{ accentColor: '#0588A6' }}
                    />
                    <span>Importar sem cliente vinculado</span>
                  </label>
                )}

                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: '9px 12px',
                    borderRadius: 9,
                    border: `1.5px solid ${modoCliente === 'vincular' ? '#0588A6' : 'var(--border-color)'}`,
                    background: modoCliente === 'vincular' ? 'var(--info-bg)' : 'var(--bg-surface)',
                    cursor: 'pointer',
                    fontSize: 13,
                    color: 'var(--text-primary)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="radio"
                      name="modoCliente"
                      checked={modoCliente === 'vincular'}
                      onChange={() => setModoCliente('vincular')}
                      style={{ accentColor: '#0588A6' }}
                    />
                    <span>Vincular a um cliente já cadastrado</span>
                  </div>
                  {modoCliente === 'vincular' && (
                    <select
                      value={clienteId}
                      onChange={(e) => setClienteId(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: '100%',
                        border: '1px solid var(--input-border)',
                        borderRadius: 8,
                        padding: '8px 10px',
                        fontSize: 13,
                        background: 'var(--input-bg)',
                        color: 'var(--input-text)',
                      }}
                    >
                      <option value="">— Selecione um cliente —</option>
                      {clientes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                          {c.cnpjCpf ? ` (${c.cnpjCpf})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </label>

                {clienteSugerido && modoCliente === 'criar' && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 12px',
                      background: 'var(--amber-bg)',
                      border: '1px solid var(--amber-border)',
                      borderRadius: 8,
                      fontSize: 12,
                      color: 'var(--amber-text)',
                    }}
                  >
                    <span>
                      Cliente semelhante já cadastrado: <strong>{clienteSugerido.nome}</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setModoCliente('vincular');
                        setClienteId(clienteSugerido.id);
                      }}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--amber-border)',
                        color: 'var(--amber-text)',
                        borderRadius: 6,
                        padding: '3px 8px',
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Vincular a {clienteSugerido.nome}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {erro && (
            <div
              style={{
                background: 'var(--red-bg)',
                border: '1px solid var(--red-border)',
                borderRadius: 8,
                padding: '10px 14px',
                color: 'var(--red-text)',
                fontSize: 13,
              }}
            >
              ⚠ {erro}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div
          style={{
            padding: '12px 22px',
            borderTop: '1px solid var(--border-color)',
            background: 'var(--bg-subtle)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleFechar}
            disabled={importando}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleImportar}
            disabled={!podeImportar}
            style={{ background: '#0588A6' }}
          >
            {importando ? 'Importando…' : 'Importar Orçamento'}
          </button>
        </div>
      </div>
    </div>
  );
}
