import React from "react";

import { PageTitle } from "../components/primitives.jsx";
import { SPACE } from "../tokens.js";

/**
 * ESQUELETO de `/investments/check` (B8, lote). O conteúdo é do pacote T6.
 * No celular o título “Conferir valores” já está na barra de cima (`mobileTopConfig`); a página só desenha o do computador.
 */
export function PortfolioCheckPage({ isMobile = false, organizationId }) {
  void organizationId;
  return (
    <div data-page="portfolio-check" style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      {isMobile ? null : <PageTitle sans="Conferir" serif="valores" />}
    </div>
  );
}
