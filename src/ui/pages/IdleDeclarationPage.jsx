import React from "react";

import { SPACE, T } from "../tokens.js";
import { TYPE } from "../typography.js";

/** ESQUELETO de `/investments/idle/$accountId` (B5 “O que tem aqui?”). O conteúdo é do pacote T3. */
export function IdleDeclarationPage({ isMobile = false, organizationId, accountId }) {
  void organizationId;
  return (
    <div data-page="idle-declaration" data-account-id={accountId ?? undefined} style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      <h1 style={{ ...(isMobile ? TYPE.largeTitle : TYPE.emptyTitle), margin: 0, color: T.ink }}>O que tem aqui?</h1>
    </div>
  );
}
