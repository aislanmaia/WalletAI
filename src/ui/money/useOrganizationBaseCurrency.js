import { useEffect, useState } from "react";

import { getOrganization } from "../../api/organizations";
import { useActiveOrganization } from "../time/ActiveOrganizationProvider.jsx";

const normalize = (org) => String(org?.base_currency ?? "").trim().toUpperCase() || null;

/**
 * A moeda base da organização (`GET /organizations/{id}` → `base_currency`), para
 * orientar a cotação ("1 <estrangeira> = <base>"). Só busca com `enabled`, e uma vez
 * por organização. `{ status: "loading" | "ready", currency }`; falha = `ready` com
 * `currency: null` — a direção cai no "1 <origem> = <destino>", nunca num chute.
 *
 * Sendo a organização ATIVA, a resposta é a que o `ActiveOrganizationProvider` já leu (e relê
 * na troca de moeda base, no foco e à meia-noite): pedir a mesma organização de novo era um
 * GET a mais em cada tela. Só busca sozinha uma organização que não é a ativa (o consultor
 * lendo a de um cliente), sem provedor, ou quando a leitura do provedor falhou.
 */
export function useOrganizationBaseCurrency(organizationId, { enabled = true } = {}) {
  const active = useActiveOrganization();
  const covered = enabled && !!organizationId && active.organizationId === organizationId && active.status !== "error";
  const [state, setState] = useState({ orgId: null, currency: null });
  const needed = enabled && !!organizationId && !covered && state.orgId !== organizationId;
  useEffect(() => {
    if (!needed) return undefined;
    let cancelled = false;
    getOrganization(organizationId)
      .then(normalize)
      .catch(() => null)
      .then((currency) => {
        if (!cancelled) setState({ orgId: organizationId, currency });
      });
    return () => {
      cancelled = true;
    };
  }, [needed, organizationId]);
  if (!organizationId) return { status: "ready", currency: null };
  if (covered) {
    return active.organization?.id === organizationId
      ? { status: "ready", currency: normalize(active.organization) }
      : { status: "loading", currency: null };
  }
  return state.orgId === organizationId ? { status: "ready", currency: state.currency } : { status: "loading", currency: null };
}
