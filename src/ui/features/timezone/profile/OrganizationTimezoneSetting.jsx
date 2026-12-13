import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { useActiveOrganization } from "../../../time/ActiveOrganizationProvider.jsx";
import { isValidTimeZone } from "../../../time/zoneId.js";
import { formatCivilDay, shortZoneName } from "../../../time/zonedFormat.js";

// SPEC-telas §2.3 (linha) e §5 "Linha org (Perfil)". data-spec: 2.3.1 linha, 2.3.2 botão.
// A linha 2.3.3 (fundo âmbar da prancha) não é construída (C4).

/** F-C1: só a dona troca o fuso da organização (consultor e membro veem a linha sem o botão). */
export const TIMEZONE_CHANGE_ROLE = "owner";

const HELP = 'Define o "hoje" e o saldo de todos da organização. Só a dona troca.';
const LABEL_STYLE = { ...TYPE.tableHead, letterSpacing: "0.07em", color: T.inkLight, marginBottom: SPACE[2] }; // tokens-ok: rótulo 11/700 .07em = o de "Moeda base"

export function OrganizationTimezoneSetting({ membershipRole = null, isMobile = false }) {
  const { organization, status, reload } = useActiveOrganization();
  const zone = organization?.timezone;
  const known = isValidTimeZone(zone);
  const today = known ? formatCivilDay(organization.today) : null;
  const canChange = known && membershipRole === TIMEZONE_CHANGE_ROLE;
  const failed = !organization && status === "error";

  return (
    <div data-spec="2.3.1" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `13px ${SPACE[24]}px`, borderBottom: `1px solid ${T.border}` }}> {/* tokens-ok: pad 13 24 = a linha "Moeda base" */}
      <div style={{ minWidth: 0 }}>
        <div style={LABEL_STYLE}>Fuso horário</div>
        {failed ? (
          <div style={{ ...TYPE.rowText, color: T.ink }}>
            <span>Não foi possível carregar o fuso.</span>{" "}
            <button type="button" onClick={() => { void reload(); }}
              style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer", ...(isMobile ? { minHeight: TOUCH_TARGET } : null) }}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <div data-testid="org-timezone" style={{ ...TYPE.rowText, color: T.ink }}>
            {known ? (
              <>
                <span>{shortZoneName(zone)}</span>
                {today ? <span style={{ color: T.inkLight }}>{` · hoje é ${today}`}</span> : null}
              </>
            ) : "—"}
          </div>
        )}
        <div style={{ ...TYPE.caption, fontSize: 11.5, color: T.inkMid, marginTop: SPACE[2] }}>{HELP}</div> {/* tokens-ok: ajuda 11.5 = a de "Moeda base" */}
      </div>
      {canChange ? (
        <button type="button" data-spec="2.3.2" aria-label="Trocar fuso horário da organização"
          style={{ ...TYPE.chipLabel, background: "none", color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: RADIUS.controlSm, padding: `${SPACE[8]}px ${SPACE[14]}px`, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0, ...(isMobile ? { minHeight: TOUCH_TARGET } : null) }}>
          Trocar fuso
        </button>
      ) : null}
    </div>
  );
}
