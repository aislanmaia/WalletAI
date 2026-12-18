import React from "react";
import { useRouter } from "@tanstack/react-router";

import { IdleDeclarationFlow } from "../features/portfolio/create/IdleDeclarationFlow.jsx";
import { navigateTo } from "./InvestmentCreatePage.jsx";

/** `/investments/idle/$accountId` (B5 “O que tem aqui?”): janela no computador, página no celular. `?from=account` volta ao detalhe da conta. */
export function IdleDeclarationPage({ isMobile = false, organizationId, accountId, navigate: navigateProp = null, from = null, amount = null }) {
  const router = useRouter({ warn: false });
  const navigate = React.useCallback((path) => {
    if (navigateProp) navigateProp(path);
    else navigateTo(router, path);
  }, [navigateProp, router]);
  const origin = from ?? (router?.state?.location?.search?.from ? String(router.state.location.search.from) : null);
  const prefill = amount ?? (router?.state?.location?.search?.amount != null ? String(router.state.location.search.amount) : null);
  if (!accountId) return <div data-page="idle-declaration" />;
  return (
    <div data-page="idle-declaration" data-account-id={accountId}>
      <IdleDeclarationFlow organizationId={organizationId} accountId={accountId} isMobile={isMobile} navigate={navigate} router={router} from={origin} amount={prefill} />
    </div>
  );
}
