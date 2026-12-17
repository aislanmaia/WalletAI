import React from "react";

import { PageTitle } from "../components/primitives.jsx";
import { SPACE, T } from "../tokens.js";
import { TYPE } from "../typography.js";
import { InvestmentCreatePage } from "./InvestmentCreatePage.jsx";

/**
 * ESQUELETO de `/investments` e `/investments/new/{quick|complete}` (B1/B2). O conteúdo é do pacote T1.
 * Mesma composição de `DebtsPage`: no computador a lista fica sempre montada e o cadastro abre por cima; no celular a
 * tela inteira troca entre a lista e o cadastro. `createMode` vem do caminho (`investmentRouteParams`).
 */
export function InvestmentsPage({ isMobile = false, organizationId, createMode = null }) {
  if (isMobile && createMode) {
    return <InvestmentCreatePage isMobile organizationId={organizationId} mode={createMode} />;
  }
  return (
    <>
      <div data-page="investments" style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
        {isMobile ? (
          <h1 style={{ ...TYPE.largeTitle, margin: 0, color: T.ink }}>Meus Investimentos</h1>
        ) : (
          <PageTitle sans="Meus" serif="Investimentos" />
        )}
      </div>
      {!isMobile && createMode ? <InvestmentCreatePage isMobile={false} organizationId={organizationId} mode={createMode} overlayOnly /> : null}
    </>
  );
}
