import { useState } from "react";

import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { useActiveOrganization } from "../../../time/ActiveOrganizationProvider.jsx";
import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { useUserTimezone } from "../../../time/useUserTimezone.js";
import { isValidTimeZone } from "../../../time/zoneId.js";
import { formatCivilDay, shortZoneName, todayInZone } from "../../../time/zonedFormat.js";
import { UserTimezoneSheet } from "./UserTimezoneSheet.jsx";

// SPEC-telas §2.4 (linha) e §5 "Linha usuário (Perfil)". data-spec: 2.4.1 linha, 2.4.2 botão.

const LABEL_STYLE = { ...TYPE.tableHead, letterSpacing: "0.07em", color: T.inkLight, marginBottom: SPACE[2] }; // tokens-ok: rótulo 11/700 .07em = o de FieldRow
const HELP_LEAD = "Só muda a data sugerida nos lançamentos e a hora dos seus avisos.";

/**
 * Perfil › Conta › "Fuso horário". `currentUser` = o usuário da sessão (sem resposta: `—`, sem botão).
 * O fuso próprio vem da sessão (`useUserTimezone`); o da organização, do provedor (F-H0).
 */
export function UserTimezoneSetting({ currentUser = null, isMobile = false }) {
  const { timezone: ownZone } = useUserTimezone();
  const { organization } = useActiveOrganization();
  const now = useMinuteClock();
  const [open, setOpen] = useState(false);

  const organizationZone = isValidTimeZone(organization?.timezone) ? organization.timezone : null;
  const own = isValidTimeZone(ownZone) ? ownZone : null;
  const hasUser = Boolean(currentUser);

  let value = "—";
  if (hasUser) {
    if (own) value = `${shortZoneName(own)} · ${formatCivilDay(todayInZone(now, own))}`;
    else value = organizationZone ? `Igual ao da organização (${shortZoneName(organizationZone)})` : "Igual ao da organização";
  }
  const help = `${HELP_LEAD} O saldo segue o fuso da organização${organizationZone ? ` (${shortZoneName(organizationZone)})` : ""}.`;
  // O botão precisa do fuso da organização (a 1ª opção da folha o mostra).
  const canChange = hasUser && Boolean(organizationZone);

  return (
    <div data-spec="2.4.1" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `13px ${SPACE[24]}px`, borderBottom: `1px solid ${T.border}` }}> {/* tokens-ok: pad 13 24 = FieldRow */}
      <div style={{ minWidth: 0 }}>
        <div style={LABEL_STYLE}>Fuso horário</div>
        <div data-testid="user-timezone" style={{ ...TYPE.rowText, color: T.ink }}>{value}</div>
        <div style={{ ...TYPE.caption, fontSize: 11.5, color: T.inkMid, marginTop: SPACE[2] }}>{help}</div> {/* tokens-ok: ajuda 11.5 = a de "Moeda base" */}
      </div>
      {canChange ? (
        <button type="button" data-spec="2.4.2" aria-label="Trocar seu fuso horário" onClick={() => setOpen(true)}
          style={{ ...TYPE.chipLabel, background: "none", color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: RADIUS.controlSm, padding: `${SPACE[8]}px ${SPACE[14]}px`, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0, ...(isMobile ? { minHeight: TOUCH_TARGET } : null) }}>
          Trocar
        </button>
      ) : null}
      {open && canChange ? <UserTimezoneSheet organizationZone={organizationZone} savedZone={own} isMobile={isMobile} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
