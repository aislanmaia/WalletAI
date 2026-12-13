import { Clock } from "lucide-react";

import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { useOrganizationToday } from "../../../time/useOrganizationToday.js";
import { useUserToday } from "../../../time/useUserToday.js";
import { RADIUS, SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { orgDayHintText, shouldShowOrgDayHint } from "./newTransactionDay.js";

// SPEC-telas §2.6 linha 1 (`data-spec="2.6.aviso"`): logo abaixo do campo Data (abaixo de `InstallmentDueNote`), no passo 2
// do celular e no painel do computador. Só explica (F-L6): nada é agendado.
const ICON_SIZE = 16; // tokens-ok: ícone relógio 16 (SPEC §2.6 linha 1; ícones não têm token)
const PAD_V = SPACE[10];
const PAD_H = SPACE[12];

/** `date` = dia escolhido no campo Data; `settled`/`method` = o "Já paguei/Já recebi" e a forma de pagamento. */
export function OrgDayHint({ date, settled, method }) {
  const { today: orgToday, timezone: orgTimezone } = useOrganizationToday();
  const userToday = useUserToday();
  const now = useMinuteClock();
  if (!shouldShowOrgDayHint({ settled, method, date, orgToday, userToday })) return null;
  const text = orgDayHintText({ userToday, orgToday, orgTimezone, date, now });
  if (!text) return null;
  return (
    <div
      data-spec="2.6.aviso"
      data-testid="org-day-hint"
      style={{ ...TYPE.support, display: "flex", alignItems: "flex-start", gap: SPACE[8], marginTop: SPACE[10], padding: `${PAD_V}px ${PAD_H}px`, borderRadius: RADIUS.chip, background: T.amberLight, border: `1px solid ${T.amberBorder}`, color: T.amberInk }}
    >
      <Clock size={ICON_SIZE} color={T.amberInk} aria-hidden="true" style={{ flexShrink: 0, marginTop: SPACE[2] }} />
      <span>{text}</span>
    </div>
  );
}
