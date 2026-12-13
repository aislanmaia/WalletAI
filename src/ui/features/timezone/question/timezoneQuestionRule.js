import { areEquivalentZones } from "../../../time/timezoneEquivalence.js";
import { isValidTimeZone } from "../../../time/zoneId.js";

// F-Q1 (pura): a pergunta única só abre quando TODAS as condições valem. `reason` diz a primeira que falhou.
// Rotas em que um convite atrapalha: as mesmas do convite de passkey (`PasskeyOffer.jsx`, BLOCKED_ROUTES).
const BLOCKED_ROUTES = /^\/(checkout|oauth|onboarding|login)(\/|$)/;

export const questionAllowedHere = (pathname) => !BLOCKED_ROUTES.test(pathname || "");

/**
 * - `organization`: a organização ativa COMPLETA do provedor (F-H0); `null` = ainda não carregou (espera, F-H2).
 * - `isClientView`: organização de cliente do consultor: nunca (F-Q4).
 * - `role`: papel na organização ativa; só `owner`.
 * - `otherDialogOpen`: o convite de passkey ou qualquer `aria-modal="true"` está aberto: a pergunta espera a vez.
 * Devolve `{ show, reason }`.
 */
export function evaluateTimezoneQuestion({
  sessionReady, onboardingRequired, isClientView, role, organizationId, organization, deviceZone, pathname, dismissed, otherDialogOpen, now,
}) {
  const no = (reason) => ({ show: false, reason });
  if (!sessionReady) return no("session");
  if (onboardingRequired) return no("onboarding");
  if (!questionAllowedHere(pathname)) return no("route");
  if (isClientView) return no("client");
  if (role !== "owner") return no("not-owner");
  if (!organization || !organizationId || organization.id !== organizationId) return no("waiting-organization");
  if (organization.timezone_confirmed !== false) return no("confirmed");
  if (!isValidTimeZone(organization.timezone)) return no("organization-zone");
  if (!isValidTimeZone(deviceZone)) return no("no-device-zone");
  if (areEquivalentZones(deviceZone, organization.timezone, now)) return no("equivalent");
  if (dismissed) return no("dismissed");
  if (otherDialogOpen) return no("other-dialog");
  return { show: true, reason: "show" };
}
