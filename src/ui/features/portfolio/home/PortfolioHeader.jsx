import React from "react";

import { Btn, PageTitle } from "../../../components/primitives.jsx";
import { CONTROL_H, SPACE, T, TOUCH_TARGET } from "../../../tokens";

/** O ⋯ do topo do celular (alvo 44×44, os 3 pontos do `MobileTopBar`). */
export const MoreButton = React.forwardRef(function MoreButtonView({ onClick, expanded = false }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label="Mais ações de Investimentos"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      onClick={onClick}
      style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, flex: "none", border: 0, background: "transparent", color: T.ink, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", touchAction: "manipulation" }}
    >
      {/* tokens-ok: os 3 pontos do topo nativo (22, igual ao MobileTopBar) */}
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
    </button>
  );
});

/**
 * Cabeçalho de Meus Investimentos (B1 I2–I4, I-M1; B2 V1). Computador: título dual-font e, à direita, “Conferir valores do
 * mês” e “+ Informar um investimento”. Celular: título grande e o ⋯. `actions={false}` (Vazio) tira os botões do computador
 * (a prancha não os mostra); o ⋯ do celular continua, com a folha do Vazio (Q-B2-5).
 */
export function PortfolioHeader({ isMobile = false, actions = true, onCheck, onCreate, onMore, moreRef = null, moreOpen = false }) {
  if (isMobile) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12] }}>
        <span data-spec="I-M1"><PageTitle sans="Meus" serif="Investimentos" /></span>
        <MoreButton ref={moreRef} onClick={onMore} expanded={moreOpen} />
      </div>
    );
  }
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap", minHeight: CONTROL_H.lg }}>
      <span data-spec="I2" style={{ position: "relative", top: 6 /* tokens-ok: a prancha põe o título 6 abaixo do centro dos botões */ }}><PageTitle sans="Meus" serif="Investimentos" /></span>
      {actions ? (
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
          <Btn variant="secondary" size="lg" data-spec="I3" onClick={onCheck}>Conferir valores do mês</Btn>
          <Btn variant="dark" size="lg" data-spec="I4" onClick={onCreate}>+ Informar um investimento</Btn>
        </div>
      ) : null}
    </div>
  );
}
