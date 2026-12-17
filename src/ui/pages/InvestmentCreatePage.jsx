import React from "react";
import { useRouter } from "@tanstack/react-router";

import { CompleteCreateFlow } from "../features/portfolio/create/CompleteCreateFlow.jsx";
import { EditCreateFlow } from "../features/portfolio/create/EditCreateFlow.jsx";
import { QuickCreateFlow } from "../features/portfolio/create/QuickCreateFlow.jsx";

/** Leva um caminho com `?chave=valor` ao roteador (`navigate("/investments/new/complete?account=…")`). */
export function navigateTo(router, path) {
  const [to, query = ""] = String(path).split("?");
  const search = Object.fromEntries(new URLSearchParams(query));
  router?.navigate({ to, ...(Object.keys(search).length ? { search } : null) });
}

/** `?account={id}` = a instituição da tela de origem do cadastro completo (R-CC2). */
const useOriginAccount = (router, override) => override ?? (router?.state?.location?.search?.account ? String(router.state.location.search.account) : null);

/**
 * Cadastros de investimento (`/investments/new/quick` e `/investments/new/complete`, B5). Computador: a janela por cima da
 * lista (que a `InvestmentsPage` mantém montada); celular: a página. `navigate(path)` vem de quem monta (testes) ou do roteador.
 */
export function InvestmentCreatePage({ isMobile = false, organizationId, mode, navigate: navigateProp = null, accountId = null, from = null, editId = null, overlayOnly = false, today = null }) {
  void overlayOnly;
  const router = useRouter({ warn: false });
  const navigate = React.useCallback((path) => {
    if (navigateProp) navigateProp(path);
    else navigateTo(router, path);
  }, [navigateProp, router]);
  const origin = useOriginAccount(router, accountId);
  const editing = editId ?? (router?.state?.location?.search?.edit ? String(router.state.location.search.edit) : null);
  const cameFrom = from ?? (router?.state?.location?.search?.from ? String(router.state.location.search.from) : null);
  if (mode === "quick") return <QuickCreateFlow today={today} organizationId={organizationId} isMobile={isMobile} navigate={navigate} router={router} />;
  if (mode === "complete" && editing) return <EditCreateFlow today={today} organizationId={organizationId} isMobile={isMobile} navigate={navigate} router={router} positionId={editing} />;
  if (mode === "complete") return <CompleteCreateFlow today={today} organizationId={organizationId} isMobile={isMobile} navigate={navigate} router={router} accountId={origin} from={cameFrom} />;
  return <div data-page="investment-create" data-mode={mode} />;
}
