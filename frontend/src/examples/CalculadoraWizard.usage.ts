/**
 * EXEMPLO DE USO: CalculadoraWizard
 *
 * Integre em qualquer página do seu app de Orçamento de Obras.
 * O wizard gerencia seu próprio estado interno — basta fornecer
 * os callbacks onClose e onItensGerados.
 */

import { useState } from "react";
import { AnimatePresence } from "framer-motion";
import CalculadoraWizard from "./CalculadoraWizard";

// ─── Dependências necessárias ───────────────────────────────
// npm install framer-motion
// (o restante — React, fetch — já está no seu projeto)

// ─── Exemplo em uma página de Orçamento ────────────────────
export default function OrcamentoPage() {
  const [wizardAberto, setWizardAberto] = useState(false);
  const orcamentoId = 42; // vem da sua rota / contexto

  const handleItensGerados = (itens, resultado) => {
    console.log(`✅ ${itens.length} itens gerados para o orçamento #${orcamentoId}`);
    console.log("Área total:", resultado.areaTotalM2, "m²");

    // Aqui você pode:
    // 1. Chamar POST /api/calculadoras/inserir-no-orcamento
    // 2. Fazer um invalidate no React Query / SWR
    // 3. Atualizar estado local / store (Zustand, Redux, etc.)

    fetch("/api/calculadoras/inserir-no-orcamento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orcamentoId, itens }),
    })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          alert(`${data.totalInseridos} itens adicionados ao orçamento!`);
          // refetch da tabela de itens...
        }
      });
  };

  return (
    <div>
      {/* Botão de acionamento — coloque onde preferir */}
      <button
        onClick={() => setWizardAberto(true)}
        style={{
          background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
          color: "white", border: "none", borderRadius: 10,
          padding: "12px 20px", cursor: "pointer",
          fontSize: 14, fontWeight: 600,
          boxShadow: "0 4px 15px rgba(124,58,237,0.3)",
        }}
      >
        ⚡ Estimativa Paramétrica
      </button>

      {/* Portal do Wizard com AnimatePresence para animação de saída */}
      <AnimatePresence>
        {wizardAberto && (
          <CalculadoraWizard
            orcamentoId={orcamentoId}
            onClose={() => setWizardAberto(false)}
            onItensGerados={handleItensGerados}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * FLUXO COMPLETO DO WIZARD
 * ─────────────────────────────────────────────────────────────
 *
 *  Passo 1 — TIPO DE OBRA
 *  ┌──────────┬──────────┐
 *  │ 🏠 Casa  │ 🏢 Prédio │
 *  ├──────────┼──────────┤
 *  │ 🏭 Galpão│ 🔨 Reforma│
 *  └──────────┴──────────┘
 *  Clique ativa → borda roxa + checkmark animado
 *
 *  Passo 2 — DIMENSÕES (dinâmico por tipo)
 *  CASA:     Pavimentos, Dorm., Ban., Cômodos Opcionais (toggles)
 *  EDIFÍCIO: Pav., Aptos/Pav., Área por Apto, Subsolo, Estrutura
 *  GALPÃO:   Comprimento, Largura, Pé-direito + preview de área m² em RT
 *  REFORMA:  Área construída + checkboxes dos serviços
 *
 *  Passo 3 — CONFIGURAÇÕES EXTRAS
 *  Padrão de acabamento: [Simples] [Médio] [Alto]
 *  Tipo de terreno:      [Plano]   [Aclive] [Declive]
 *  Especificações extras para GALPÃO (coberta, pilar, piso, etc.)
 *
 *  Passo 4 — RESUMO & CONFIRMAÇÃO
 *  ┌─────────────────────────────────────┐
 *  │  Casa Residencial      ÁREA TOTAL   │
 *  │  Padrão Simples · Plano  ████ m²    │
 *  └─────────────────────────────────────┘
 *  [Gerar Estimativa Paramétrica →]
 *    ↓ chama POST /api/calculadoras/estimar
 *    ↓ resultado renderiza grupos de itens
 *  [Inserir N Itens no Orçamento →]
 *    ↓ chama onItensGerados()
 *    ↓ onClose()
 *
 * ─────────────────────────────────────────────────────────────
 * INTERFACE DO COMPONENTE
 *
 * interface CalculadoraWizardProps {
 *   orcamentoId?: number;     // ID do orçamento destino
 *   onClose: () => void;      // fecha o modal
 *   onItensGerados?: (        // callback com os itens calculados
 *     itens: EstimativaItem[],
 *     resultado: EstimativaResult
 *   ) => void;
 * }
 *
 * ─────────────────────────────────────────────────────────────
 * VARIÁVEIS CSS ESPERADAS (Dark Cockpit)
 * Não são necessárias — o componente usa inline styles com os
 * tons de roxo definidos diretamente para garantir consistência.
 * Paleta utilizada:
 *   Fundo:       #0f0a1a / #0d0d18
 *   Roxo primário: #7c3aed
 *   Roxo suave:    #8b5cf6 / #a78bfa / #c4b5fd
 *   Texto:         #f3f4f6 / #d1d5db / #9ca3af / #6b7280
 *   Borda:         rgba(139,92,246,0.2)
 */
