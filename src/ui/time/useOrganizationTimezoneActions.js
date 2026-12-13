import { useCallback, useRef } from "react";

import { confirmOrganizationTimezone, updateOrganizationTimezone } from "../../api/organizations";
import { useActiveOrganization } from "./ActiveOrganizationProvider.jsx";

/** Tipo do erro para a tela mapear ao texto da SPEC (§5): 403 forbidden, 409 conflict, 422 invalid, resto unavailable. */
export function classifyTimezoneError(error) {
  const status = error?.response?.status ?? error?.status ?? null;
  if (status === 403) return "forbidden";
  if (status === 409) return "conflict";
  if (status === 422) return "invalid";
  return "unavailable";
}

/**
 * As ações de fuso da organização (F-C4, F-Q2). Cada sucesso entrega a `OrganizationResponse` ao provedor (`replace`);
 * um 409 relê a organização. Resultado: `{ok:true, organization}` ou `{ok:false, kind, organization?}` (`kind` de
 * `classifyTimezoneError`, ou `stale` = a organização ativa mudou no meio: descarte, sem aviso; em `conflict`, `organization` é a relida). Nada lança.
 */
export function useOrganizationTimezoneActions() {
  const { organization, replace, reload } = useActiveOrganization();
  const latest = useRef(null);
  latest.current = { organization, replace, reload };
  // O fuso de antes da última troca desta organização: o que "Desfazer" restaura.
  const lastChange = useRef(null);

  const run = useCallback(async (call, { remember = false } = {}) => {
    const { organization: before } = latest.current;
    if (!before?.id) return { ok: false, kind: "unavailable" };
    const orgId = before.id;
    // A organização ativa mudou enquanto o pedido voava: a resposta (sucesso, 409 ou erro) é de outra organização e some sem rastro.
    const isStale = () => latest.current.organization?.id !== orgId;
    try {
      const updated = await call(orgId);
      if (isStale()) return { ok: false, kind: "stale" };
      latest.current.replace(updated);
      if (remember) lastChange.current = { organizationId: orgId, timezone: before.timezone };
      return { ok: true, organization: updated };
    } catch (error) {
      if (isStale()) return { ok: false, kind: "stale" };
      const kind = classifyTimezoneError(error);
      if (kind === "conflict") {
        const fresh = await latest.current.reload();
        return { ok: false, kind, organization: fresh };
      }
      return { ok: false, kind };
    }
  }, []);

  const change = useCallback((timezone) => run((orgId) => updateOrganizationTimezone(orgId, timezone), { remember: true }), [run]);
  const confirm = useCallback((timezone) => run((orgId) => confirmOrganizationTimezone(orgId, timezone)), [run]);
  const undoLastChange = useCallback(async () => {
    const last = lastChange.current;
    if (!last || last.organizationId !== latest.current.organization?.id) return { ok: false, kind: "nothing-to-undo" };
    const result = await run((orgId) => updateOrganizationTimezone(orgId, last.timezone));
    if (result.ok) lastChange.current = null;
    return result;
  }, [run]);

  return { change, confirm, undoLastChange };
}
