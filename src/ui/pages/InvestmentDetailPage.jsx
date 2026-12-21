import React, { useEffect, useRef } from "react";
import { useRouter } from "@tanstack/react-router";

import { InvestmentDetailScreen } from "../features/portfolio/detail/InvestmentDetailScreen.jsx";

/**
 * `/investments/$positionId` (B6). A organização e o id vêm do mapa `pages` do `App`; a chave descarta o estado da tela
 * ao trocar de organização ou de investimento. A5: trocar de organização leva para `/investments` AQUI, na página
 * (a tela remonta com a chave, então um efeito dentro dela nunca veria a troca); enquanto isso nada é lido da outra organização.
 */
export function InvestmentDetailPage({ isMobile = false, organizationId, positionId, onNavigate = null, hideNotifyLink = false }) {
  const router = useRouter({ warn: false });
  const first = useRef(organizationId);
  const changed = first.current !== organizationId;
  useEffect(() => {
    if (first.current === organizationId) return;
    first.current = organizationId;
    if (onNavigate) onNavigate("/investments");
    else router?.navigate?.({ to: "/investments" });
  }, [organizationId, onNavigate, router]);
  if (changed) return null;
  return (
    <div data-page="investment-detail" data-position-id={positionId} style={{ display: "contents" }}>
      <InvestmentDetailScreen key={`${organizationId}:${positionId}`} organizationId={organizationId} positionId={positionId} isMobile={isMobile} onNavigate={onNavigate} hideNotifyLink={hideNotifyLink} />
    </div>
  );
}
