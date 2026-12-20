import React from "react";

import { PortfolioHomeScreen } from "../features/portfolio/home/PortfolioHomeScreen.jsx";
import { InvestmentCreatePage } from "./InvestmentCreatePage.jsx";

const StablePortfolioHomeScreen = React.memo(PortfolioHomeScreen);

/**
 * `/investments` e `/investments/new/{quick|complete}` (B1/B2). Mesma composição de `DebtsPage`: no computador a lista fica
 * sempre montada e o cadastro abre por cima (memoizada, sem piscar nem refazer a leitura ao mudar de URL); no celular a tela
 * inteira troca entre a lista e o cadastro. `createMode` vem do caminho (`investmentRouteParams`).
 */
export function InvestmentsPage({ isMobile = false, organizationId, createMode = null }) {
  if (isMobile && createMode) {
    return <InvestmentCreatePage isMobile organizationId={organizationId} mode={createMode} />;
  }
  return (
    <>
      <StablePortfolioHomeScreen isMobile={isMobile} organizationId={organizationId} />
      {!isMobile && createMode ? <InvestmentCreatePage isMobile={false} organizationId={organizationId} mode={createMode} overlayOnly /> : null}
    </>
  );
}
