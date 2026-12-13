import { useActiveOrganization, useSessionUser } from "./ActiveOrganizationProvider.jsx";
import { useMinuteClock } from "./useMinuteClock.js";
import { isValidTimeZone } from "./zoneId.js";
import { todayInZone } from "./zonedFormat.js";

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

/** F-H3 (pura): o dia em `userTimezone ?? organizationTimezone`; sem nenhum dos dois, `America/Sao_Paulo`. */
export function userTodayYmd({ now, userTimezone = null, organizationTimezone = null }) {
  const zone = [userTimezone, organizationTimezone].find(isValidTimeZone) ?? DEFAULT_TIMEZONE;
  return todayInZone(now, zone);
}

/** F-H3: o hoje do usuário. Só para data sugerida, marca "hoje" do calendário e nome de arquivo (nunca para dinheiro). */
export function useUserToday() {
  const { user } = useSessionUser();
  const { organization } = useActiveOrganization();
  const now = useMinuteClock();
  return userTodayYmd({ now, userTimezone: user?.timezone ?? null, organizationTimezone: organization?.timezone ?? null });
}
