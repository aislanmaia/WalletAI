import { useCallback, useEffect, useState } from "react";

import { getOrganization } from "../../../../api/organizations";

/**
 * A moeda base da organização, para quem precisa dela de verdade (gravar). Diferente de `useOrganizationBaseCurrency`
 * (que cai em `null` quando falha), aqui a falha é um estado com `retry`: ausência nunca vira “BRL”.
 * `enabled=false` não busca. `{ status: "idle" | "loading" | "ready" | "error", currency, retry }`.
 */
export function useBaseCurrency(organizationId, { enabled = true } = {}) {
  const [state, setState] = useState({ orgId: null, status: "loading", currency: null });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { setState({ orgId: null, status: "loading", currency: null }); setAttempt((n) => n + 1); }, []);
  const needed = enabled && Boolean(organizationId);
  useEffect(() => {
    if (!needed) return undefined;
    let cancelled = false;
    getOrganization(organizationId)
      .then((org) => String(org?.base_currency ?? "").trim().toUpperCase() || null)
      .catch(() => null)
      .then((currency) => {
        if (!cancelled) setState({ orgId: organizationId, status: currency ? "ready" : "error", currency });
      });
    return () => { cancelled = true; };
  }, [needed, organizationId, attempt]);
  if (!needed) return { status: "idle", currency: null, retry };
  if (state.orgId !== organizationId) return { status: "loading", currency: null, retry };
  return { status: state.status, currency: state.currency, retry };
}
