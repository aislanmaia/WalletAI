import { classifyTimezoneError } from "../../../time/useOrganizationTimezoneActions.js";
import { isValidTimeZone } from "../../../time/zoneId.js";

// Regras puras do fuso no cadastro (SPEC-telas F-K1, F-K2). Sem React, sem rede própria: as chamadas chegam por parâmetro.

export const ONBOARDING_FALLBACK_ZONE = "America/Sao_Paulo";
export const ONBOARDING_TIMEZONE_NOTICE = "Não foi possível salvar o fuso horário. Confira em Perfil › Organização.";

/** F-K1: o fuso inicial é o do aparelho; sem ele (ou inválido, ou um deslocamento), `America/Sao_Paulo`. */
export function initialOnboardingZone(deviceZone) {
  return isValidTimeZone(deviceZone) ? deviceZone : ONBOARDING_FALLBACK_ZONE;
}

/** F-K2: igual ao da organização -> `confirm`; diferente (ou organização sem fuso conhecido) -> `change` (PATCH). */
export function pickTimezoneAction({ chosen, organizationTimezone }) {
  return chosen && chosen === organizationTimezone ? "confirm" : "change";
}

/**
 * F-K2, depois de `onboarding_completed`: confirma ou troca o fuso da organização do cadastro.
 * `confirm(orgId, tz)`, `change(orgId, tz)` e `reload(orgId)` são os clientes de API. 409 no `confirm`
 * (organização reaproveitada já confirmada com outro fuso): relê a organização e troca para o escolhido.
 * Nunca lança: falha vira `{ ok:false, notice }` (o cadastro termina mesmo assim).
 */
export async function saveOnboardingTimezone({ organization, chosen, confirm, change, reload }) {
  const failed = { ok: false, notice: ONBOARDING_TIMEZONE_NOTICE };
  const orgId = organization?.id;
  if (!orgId || !chosen) return failed;
  try {
    if (pickTimezoneAction({ chosen, organizationTimezone: organization.timezone }) === "confirm") {
      try {
        return { ok: true, action: "confirm", organization: await confirm(orgId, chosen) };
      } catch (error) {
        if (classifyTimezoneError(error) !== "conflict") throw error;
        const reread = await Promise.resolve(reload?.(orgId)).catch(() => null);
        // A organização relida já está no fuso escolhido: nada a trocar.
        if (reread?.timezone === chosen) return { ok: true, action: "confirm", organization: reread };
      }
    }
    return { ok: true, action: "change", organization: await change(orgId, chosen) };
  } catch {
    return failed;
  }
}
