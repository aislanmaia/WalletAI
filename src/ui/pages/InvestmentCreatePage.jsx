import React from "react";

import { SPACE, T } from "../tokens.js";
import { TYPE } from "../typography.js";

/**
 * ESQUELETO de `/investments/new/{quick|complete}` (B5). O conteúdo é do pacote T3.
 * `overlayOnly`: no computador é a janela por cima da lista (que fica montada pela `InvestmentsPage`).
 */
export function InvestmentCreatePage({ isMobile = false, organizationId, mode, overlayOnly = false }) {
  void organizationId;
  void overlayOnly;
  return (
    <div data-page="investment-create" data-mode={mode} style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      <h1 style={{ ...(isMobile ? TYPE.largeTitle : TYPE.emptyTitle), margin: 0, color: T.ink }}>Cadastro de investimento</h1>
    </div>
  );
}
