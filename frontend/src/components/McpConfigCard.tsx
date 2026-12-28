// src/components/McpConfigCard.tsx
// Card de configuração 1-clique da integração com IAs via Servidor MCP Local
import React, { useState, useEffect, useCallback } from 'react';
import { Bot, Check, Copy, PlugZap, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  getDesktopBridge,
  type McpConfigInfo,
  type McpTestConnectionResult,
} from '../lib/desktopBridge';

export default function McpConfigCard() {
  const desktopBridge = getDesktopBridge();
  const [info, setInfo] = useState<McpConfigInfo | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [carregando, setCarregando] = useState(Boolean(desktopBridge));
  const [salvandoModo, setSalvandoModo] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [configurandoClaude, setConfigurandoClaude] = useState(false);
  const [msgClaude, setMsgClaude] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [testando, setTestando] = useState(false);
  const [resultadoTeste, setResultadoTeste] = useState<McpTestConnectionResult | null>(null);

  const carregarConfig = useCallback(async (overrideReadOnly?: boolean) => {
    if (!desktopBridge) return;
    setCarregando(true);
    try {
      const dados = await desktopBridge.getMcpConfig(
        overrideReadOnly !== undefined ? { readOnly: overrideReadOnly } : undefined
      );
      setInfo(dados);
      setReadOnly(dados.readOnly);
    } catch {
      setInfo(null);
    } finally {
      setCarregando(false);
    }
  }, [desktopBridge]);

  useEffect(() => {
    carregarConfig();
  }, [carregarConfig]);

  async function handleAlternarModo(novoReadOnly: boolean) {
    if (!desktopBridge || salvandoModo || novoReadOnly === readOnly) return;
    setSalvandoModo(true);
    setMsgClaude(null);
    setResultadoTeste(null);
    try {
      await desktopBridge.saveDesktopSettings({ mcpReadOnly: novoReadOnly });
      setReadOnly(novoReadOnly);
      const dados = await desktopBridge.getMcpConfig({ readOnly: novoReadOnly });
      setInfo(dados);
    } catch (err: unknown) {
      setMsgClaude({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Erro ao salvar preferência MCP.',
      });
    } finally {
      setSalvandoModo(false);
    }
  }

  async function handleCopiarConfig() {
    if (!info?.configJson) return;
    try {
      await navigator.clipboard.writeText(info.configJson);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      setMsgClaude({ tipo: 'erro', texto: 'Não foi possível copiar automaticamente. Selecione o texto abaixo e use Ctrl+C.' });
    }
  }

  async function handleConfigurarClaude() {
    if (!desktopBridge || configurandoClaude) return;
    setConfigurandoClaude(true);
    setMsgClaude(null);
    try {
      const res = await desktopBridge.configurarClaudeDesktop({ readOnly });
      if (res.ok) {
        const avisoBackup = res.backupCriado
          ? ' Um backup (.bak) da configuração anterior foi salvo automaticamente.'
          : '';
        setMsgClaude({
          tipo: 'ok',
          texto: `OrçaLivre configurado no Claude Desktop! Reinicie o Claude Desktop para carregar as ferramentas.${avisoBackup}`,
        });
        await carregarConfig(readOnly);
      } else {
        setMsgClaude({
          tipo: 'erro',
          texto: res.error || 'Falha ao gravar configuração do Claude Desktop.',
        });
      }
    } catch (err: unknown) {
      setMsgClaude({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Erro ao configurar Claude Desktop.',
      });
    } finally {
      setConfigurandoClaude(false);
    }
  }

  async function handleTestarConexao() {
    if (!desktopBridge || testando) return;
    setTestando(true);
    setResultadoTeste(null);
    try {
      const res = await desktopBridge.testarConexaoMcp({ readOnly });
      setResultadoTeste(res);
    } catch (err: unknown) {
      setResultadoTeste({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao testar conexão MCP.',
      });
    } finally {
      setTestando(false);
    }
  }

  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 34,
            height: 34,
            borderRadius: 9,
            background: 'linear-gradient(135deg, #025a6e, #0588A6)',
            color: '#ffffff',
            flexShrink: 0,
          }}>
            <Bot size={18} strokeWidth={2} />
          </span>
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Integração com IAs (MCP)
            </h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              Conecte o OrçaLivre ao Claude Desktop, Antigravity, Cursor ou VS Code — 100% local e gratuito.
            </p>
          </div>
        </div>

        {desktopBridge && info?.claudeConfigurado && (
          <span style={{
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--green-text)',
            background: 'var(--green-bg)',
            border: '1px solid var(--green-border)',
            borderRadius: 999,
            padding: '4px 10px',
            whiteSpace: 'nowrap',
          }}>
            Claude Desktop configurado
          </span>
        )}
      </div>

      {!desktopBridge ? (
        <div style={{
          padding: '14px 16px',
          borderRadius: 10,
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-color)',
          fontSize: 13,
          color: 'var(--text-secondary)',
          lineHeight: 1.55,
        }}>
          No modo Servidor, o servidor MCP (`mcp-server/index.js`) pode ser conectado remotamente definindo as variáveis de ambiente{' '}
          <code style={codeInlineStyle}>ORCALIVRE_API_URL</code> e{' '}
          <code style={codeInlineStyle}>ORCALIVRE_API_TOKEN</code> no seu cliente de IA (Claude Desktop, Cursor, Antigravity ou VS Code).
          No aplicativo Desktop para Windows, a configuração é feita automaticamente em 1 clique.
        </div>
      ) : carregando ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
          Carregando configuração MCP…
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, margin: 0 }}>
            Crie orçamentos completos, pesquise composições SINAPI, GOINFRA e Base Própria, gere cronogramas e analise Curva ABC e Histórico CUB conversando com sua IA favorita. As alterações aparecem <strong>ao vivo na tela</strong> sem precisar apertar F5.
          </p>

          {/* Seletor de permissão */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              Permissões da IA
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
              <button
                type="button"
                disabled={salvandoModo}
                onClick={() => handleAlternarModo(false)}
                aria-pressed={!readOnly}
                style={opcaoModoStyle(!readOnly)}
              >
                <span style={{ fontSize: 13, fontWeight: 700, color: !readOnly ? 'var(--text-brand-strong)' : 'var(--text-primary)' }}>
                  Permitir que a IA crie e edite orçamentos
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  Leitura + criação de clientes, orçamentos, itens em lote, BDI TCU, Base Própria e cronograma.
                </span>
              </button>

              <button
                type="button"
                disabled={salvandoModo}
                onClick={() => handleAlternarModo(true)}
                aria-pressed={readOnly}
                style={opcaoModoStyle(readOnly)}
              >
                <span style={{ fontSize: 13, fontWeight: 700, color: readOnly ? 'var(--text-brand-strong)' : 'var(--text-primary)' }}>
                  Modo somente leitura (apenas consultas e análises)
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  Bloqueia todas as ferramentas de criação e edição. Ideal apenas para análises e dúvidas.
                </span>
              </button>
            </div>
          </div>

          {/* Nota de segurança */}
          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'var(--info-bg)',
            border: '1px solid var(--info-border)',
            color: 'var(--info-text)',
            fontSize: 12.5,
            lineHeight: 1.5,
          }}>
            <ShieldCheck size={16} strokeWidth={2} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              <strong>Proteção ativa:</strong> exclusões destrutivas (excluir orçamento, cliente, medição ou restaurar backup) nunca são expostas para a IA. Não é necessário ter Node.js instalado neste computador.
            </span>
          </div>

          {/* Botões principais de ação */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button
              type="button"
              onClick={handleConfigurarClaude}
              disabled={configurandoClaude || !info?.scriptExiste}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '10px 18px',
                background: configurandoClaude || !info?.scriptExiste ? '#36adc6' : '#0588A6',
                color: '#ffffff',
                border: 'none',
                borderRadius: 9,
                fontSize: 13,
                fontWeight: 700,
                cursor: configurandoClaude || !info?.scriptExiste ? 'not-allowed' : 'pointer',
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              <PlugZap size={15} strokeWidth={2} />
              {configurandoClaude ? 'Configurando…' : 'Configurar automaticamente no Claude Desktop'}
            </button>

            <button
              type="button"
              onClick={handleTestarConexao}
              disabled={testando || !info?.scriptExiste}
              style={btnSecundarioStyle}
            >
              <RefreshCw size={14} strokeWidth={2} className={testando ? 'animate-spin' : undefined} />
              {testando ? 'Testando…' : 'Testar conexão MCP'}
            </button>

            <button
              type="button"
              onClick={handleCopiarConfig}
              disabled={!info?.configJson}
              style={btnSecundarioStyle}
            >
              {copiado ? <Check size={14} strokeWidth={2.5} /> : <Copy size={14} strokeWidth={2} />}
              {copiado ? 'Copiado!' : 'Copiar configuração MCP'}
            </button>
          </div>

          {/* Feedback do Claude Desktop */}
          {msgClaude && (
            <div style={{
              padding: '10px 14px',
              borderRadius: 8,
              fontSize: 12.5,
              background: msgClaude.tipo === 'ok' ? 'var(--green-bg)' : 'var(--red-bg)',
              border: `1px solid ${msgClaude.tipo === 'ok' ? 'var(--green-border)' : 'var(--red-border)'}`,
              color: msgClaude.tipo === 'ok' ? 'var(--green-text)' : 'var(--red-text)',
            }}>
              {msgClaude.texto}
            </div>
          )}

          {/* Resultado do teste de handshake */}
          {resultadoTeste && (
            <div style={{
              padding: '12px 14px',
              borderRadius: 8,
              fontSize: 12.5,
              background: resultadoTeste.ok ? 'var(--green-bg)' : 'var(--red-bg)',
              border: `1px solid ${resultadoTeste.ok ? 'var(--green-border)' : 'var(--red-border)'}`,
              color: resultadoTeste.ok ? 'var(--green-text)' : 'var(--red-text)',
              lineHeight: 1.5,
            }}>
              {resultadoTeste.ok ? (
                <>
                  <strong>Conexão MCP verificada com sucesso!</strong>{' '}
                  {`${resultadoTeste.totalTools ?? 0} ferramentas disponíveis (${resultadoTeste.readOnly ? 'somente leitura' : 'leitura + escrita validada'}) · resposta em ${resultadoTeste.latenciaMs ?? 0} ms.`}
                </>
              ) : (
                <>
                  <strong>Falha no teste MCP:</strong> {resultadoTeste.error}
                </>
              )}
            </div>
          )}

          {/* JSON pronto para Antigravity / Cursor / VS Code */}
          {info?.configJson && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Configuração JSON (Claude Desktop, Antigravity, Cursor e VS Code)
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {`Banco: ${info.dbPath}`}
                </span>
              </div>
              <pre style={{
                margin: 0,
                padding: '12px 14px',
                borderRadius: 10,
                border: '1px solid var(--border-color)',
                background: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
                fontSize: 11.5,
                fontFamily: "'DM Mono', ui-monospace, monospace",
                lineHeight: 1.5,
                overflowX: 'auto',
                maxHeight: 240,
              }}>
                {info.configJson}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'var(--bg-surface)',
  borderRadius: 16,
  border: '1px solid var(--border-color)',
  padding: '24px',
  marginBottom: 20,
  boxShadow: 'var(--shadow-card)',
};

const btnSecundarioStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '9px 14px',
  background: 'var(--bg-elevated)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--border-strong)',
  borderRadius: 8,
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: "'DM Sans', sans-serif",
};

const codeInlineStyle: React.CSSProperties = {
  padding: '1px 5px',
  borderRadius: 5,
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border-color)',
  fontFamily: "'DM Mono', ui-monospace, monospace",
  fontSize: 12,
};

function opcaoModoStyle(ativo: boolean): React.CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    padding: '12px 14px',
    borderRadius: 10,
    border: `1.5px solid ${ativo ? '#0588A6' : 'var(--border-color)'}`,
    background: ativo ? 'var(--bg-brand-soft)' : 'var(--bg-subtle)',
    textAlign: 'left',
    cursor: 'pointer',
    fontFamily: "'DM Sans', sans-serif",
    transition: 'border-color .15s, background .15s',
  };
}
