import React from "react";

import { InvestmentDetailScreen } from "../features/portfolio/detail/InvestmentDetailScreen.jsx";

/** `/investments/$positionId` (B6). A organização e o id vêm do mapa `pages` do `App`; a chave descarta a tela ao trocar de organização ou de investimento. */
export function InvestmentDetailPage({ isMobile = false, organizationId, positionId }) {
  return <InvestmentDetailScreen key={`${organizationId}:${positionId}`} organizationId={organizationId} positionId={positionId} isMobile={isMobile} />;
}
