import { useState } from "react";

import { TimezonePicker } from "../../../components/TimezonePicker.jsx";
import { UndoToast } from "../../transactions/UndoToast.jsx";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { useActiveOrganization } from "../../../time/ActiveOrganizationProvider.jsx";
import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { useOrganizationTimezoneActions } from "../../../time/useOrganizationTimezoneActions.js";
import { isValidTimeZone } from "../../../time/zoneId.js";
import { formatCivilDay, shortZoneName } from "../../../time/zonedFormat.js";
import { CHANGE_ERROR_COPY, ChangeOrganizationTimezoneDialog } from "./ChangeOrganizationTimezoneDialog.jsx";
import { isNoopTimezoneChange } from "./organizationTimezoneEffects.js";

// SPEC-telas §2.3 (linha) e §5 "Linha org (Perfil)". data-spec: 2.3.1 linha, 2.3.2 botão.
// A linha 2.3.3 (fundo âmbar da prancha) não é construída (C4).

/** F-C1: só a dona troca o fuso da organização (consultor e membro veem a linha sem o botão). */
export const TIMEZONE_CHANGE_ROLE = "owner";

/** §5 não traz texto para o desfazer que falha: este usa o mesmo aviso (`UndoToast`), com "Desfazer" de novo. */
const UNDO_ERROR = "Não foi possível desfazer. Tente de novo.";
const HELP = 'Define o "hoje" e o saldo de todos da organização. Só a dona troca.';
const LABEL_STYLE = { ...TYPE.tableHead, letterSpacing: "0.07em", color: T.inkLight, marginBottom: SPACE[2] }; // tokens-ok: rótulo 11/700 .07em = o de "Moeda base"

export function OrganizationTimezoneSetting({ membershipRole = null, isMobile = false }) {
  const { organization, status, reload } = useActiveOrganization();
  const actions = useOrganizationTimezoneActions();
  const now = useMinuteClock();
  // Fluxo de troca: seletor -> janela -> pedido -> aviso com Desfazer. Tudo amarrado à organização de quando começou:
  // se a ativa muda no meio, nada disto aparece para a nova (F-H0).
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState(null); // {organizationId, zone}
  const [toast, setToast] = useState(null); // {organizationId, id, label}
  const [undoing, setUndoing] = useState(false);
  const zone = organization?.timezone;
  const known = isValidTimeZone(zone);
  const today = known ? formatCivilDay(organization.today) : null;
  const canChange = known && membershipRole === TIMEZONE_CHANGE_ROLE;
  const failed = !organization && status === "error";
  const organizationId = organization?.id ?? null;
  const pendingZone = pending && pending.organizationId === organizationId ? pending.zone : null;
  const shownToast = toast && toast.organizationId === organizationId ? (undoing ? { ...toast, label: "Desfazendo…" } : toast) : null;

  const onPick = (picked) => {
    setPicking(false);
    // F-C3: o mesmo fuso, ou um equivalente, fecha sem janela e sem pedido.
    if (!picked || isNoopTimezoneChange(zone, picked, now)) return;
    setPending({ organizationId, zone: picked });
  };
  const onConfirm = async () => {
    const result = await actions.change(pendingZone);
    if (result.ok) {
      setPending(null);
      setToast({ organizationId, id: Date.now(), label: `Fuso da organização: ${shortZoneName(result.organization.timezone)}.` });
    } else if (result.kind === "stale") {
      setPending(null);
    }
    return result;
  };
  const onUndo = async () => {
    if (undoing) return;
    setUndoing(true);
    const result = await actions.undoLastChange();
    setUndoing(false);
    if (result.ok || result.kind === "stale") {
      setToast(null);
    } else {
      // Sem falha calada: o aviso diz que não deu e mantém "Desfazer" para tentar de novo (a volta continua guardada).
      setToast({ organizationId, id: Date.now(), label: result.kind === "forbidden" ? CHANGE_ERROR_COPY.forbidden : UNDO_ERROR });
    }
  };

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
        <button type="button" data-spec="2.3.2" aria-label="Trocar fuso horário da organização" onClick={() => setPicking(true)}
          style={{ ...TYPE.chipLabel, background: "none", color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: RADIUS.controlSm, padding: `${SPACE[8]}px ${SPACE[14]}px`, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0, ...(isMobile ? { minHeight: TOUCH_TARGET } : null) }}>
          Trocar fuso
        </button>
      ) : null}
      {canChange ? <TimezonePicker open={picking} value={zone} context="organization" isMobile={isMobile} onSelect={onPick} onClose={() => setPicking(false)} /> : null}
      {canChange && pendingZone ? (
        <ChangeOrganizationTimezoneDialog currentZone={zone} newZone={pendingZone} isMobile={isMobile} onConfirm={onConfirm} onClose={() => setPending(null)} />
      ) : null}
      {/* Mesmo aviso do T-3 (`TimezoneQuestion`): "Desfazendo…" sai da variante `cards` (sem botão) e sem cronômetro até a resposta. */}
      <UndoToast toast={shownToast} isMobile={isMobile} variant={undoing ? "cards" : "default"} ttlMs={undoing ? null : undefined} onUndo={undoing ? undefined : onUndo} onDismiss={() => setToast(null)} />
    </div>
  );
}
