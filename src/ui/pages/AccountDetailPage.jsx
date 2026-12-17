import React from "react";

import { SPACE, T } from "../tokens.js";
import { TYPE } from "../typography.js";

/**
 * ESQUELETO de `/accounts/$accountId` (B4): uma rota só para a conta corrente e a instituição. O conteúdo é do pacote T2.
 * O nome da conta vira o título quando houver dados.
 */
export function AccountDetailPage({ isMobile = false, organizationId, accountId }) {
  void organizationId;
  return (
    <div data-page="account-detail" data-account-id={accountId ?? undefined} style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      <h1 style={{ ...(isMobile ? TYPE.largeTitle : TYPE.emptyTitle), margin: 0, color: T.ink }}>Conta</h1>
    </div>
  );
}
