import { formatDayMonth, formatHour, shortZoneName } from "../../../time/zonedFormat.js";
import { isValidTimeZone } from "../../../time/zoneId.js";

// SPEC-telas §3.5 (F-L3, F-L4) e §2.6: regras puras do aviso de dia no lançamento. Dias civis "YYYY-MM-DD"
// comparam como texto. `orgToday` = hoje da organização (F-H1, `null` até chegar); `userToday` = F-H3.

/** F-L4: aviso sse ligado, forma ≠ crédito e hoje org < data ≤ hoje usuário. Sem `orgToday`: sem aviso. */
export function shouldShowOrgDayHint({ settled, method, date, orgToday, userToday }) {
  if (!settled || method === "credito") return false;
  if (!date || !orgToday || !userToday) return false;
  return orgToday < date && date <= userToday;
}

/** F-L3: subtexto do "Já paguei/Já recebi" ligado. */
export function settledSubtext({ date, orgToday }) {
  const day = formatDayMonth(date);
  if (!orgToday) return `Entra no saldo no dia ${day}.`;
  if (date > orgToday) return `Entra no saldo em ${day} (dia da organização).`;
  return "Entra no saldo da conta agora.";
}

/** §2.6: texto do aviso; `null` se a zona da organização não é válida (nada a dizer com verdade). */
export function orgDayHintText({ userToday, orgToday, orgTimezone, date, now }) {
  if (!isValidTimeZone(orgTimezone)) return null;
  const hour = formatHour(now, orgTimezone);
  if (!hour) return null;
  return `Para você já é ${formatDayMonth(userToday)}. Na organização ainda é ${formatDayMonth(orgToday)} (${shortZoneName(orgTimezone)}, ${hour}): o valor entra no saldo quando chegar ${formatDayMonth(date)} lá.`;
}
