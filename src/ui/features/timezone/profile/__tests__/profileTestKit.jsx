// Utilidades dos testes de tela de "Fusos no Perfil" (T-2): organização ativa pelo provedor real, API mockada pelo teste.
import { ActiveOrganizationProvider } from "../../../../time/ActiveOrganizationProvider.jsx";

/** Sáb 12/12 22:00 em São Paulo = T22. */
export const NOW = new Date("2026-12-13T01:00:00Z");

export const org = (over = {}) => ({
  id: "org-1", name: "Finanças", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", base_currency: "BRL", org_type: "personal", ...over,
});

export const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

export const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });

export function withProvider(children, { organizationId = "org-1", user = null, onUserChange = null } = {}) {
  return <ActiveOrganizationProvider organizationId={organizationId} user={user} onUserChange={onUserChange}>{children}</ActiveOrganizationProvider>;
}
