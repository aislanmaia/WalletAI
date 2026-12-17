import React from "react";

import { SPACE, T } from "../tokens.js";
import { TYPE } from "../typography.js";

/** ESQUELETO de `/investments/$positionId` (B6). O conteúdo é do pacote T4. O nome do investimento vira o título quando houver dados. */
export function InvestmentDetailPage({ isMobile = false, organizationId, positionId }) {
  void organizationId;
  return (
    <div data-page="investment-detail" data-position-id={positionId ?? undefined} style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      <h1 style={{ ...(isMobile ? TYPE.largeTitle : TYPE.emptyTitle), margin: 0, color: T.ink }}>Investimento</h1>
    </div>
  );
}
