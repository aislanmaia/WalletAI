import { useActiveOrganization } from "./ActiveOrganizationProvider.jsx";

const CIVIL_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * F-H1/F-H2: o hoje da organização = `OrganizationResponse.today`, a única fonte. Sem `today` (ainda não
 * chegou, erro, contrato antigo) o resultado é `today: null` e `status` "loading" ou "error": NUNCA um dia
 * calculado com o relógio do aparelho. A releitura na meia-noite e ao voltar o foco é do provedor.
 * `status`: "idle" (sem organização) | "loading" | "ready" | "error".
 */
export function useOrganizationToday() {
  const { organization, status } = useActiveOrganization();
  const today = typeof organization?.today === "string" && CIVIL_DAY.test(organization.today) ? organization.today : null;
  if (today) return { today, timezone: organization.timezone ?? null, status: "ready" };
  if (status === "ready") return { today: null, timezone: organization?.timezone ?? null, status: "error" }; // contrato antigo
  return { today: null, timezone: null, status };
}
