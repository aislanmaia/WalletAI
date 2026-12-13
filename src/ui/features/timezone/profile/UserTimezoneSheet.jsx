import { Check } from "lucide-react";
import { useState } from "react";

import { TimezonePicker } from "../../../components/TimezonePicker.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { deviceTimezone } from "../../../time/timezoneCatalog.js";
import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { useUserTimezone } from "../../../time/useUserTimezone.js";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { TimezoneDialogShell } from "./ChangeOrganizationTimezoneDialog.jsx";
import { buildUserTimezoneOptions } from "./userTimezoneOptions.js";

// SPEC-telas §2.4 "Folha/janela" e §5 "Folha Seu fuso". data-spec: 2.4.3 folha/janela, 2.4.4 opção da organização,
// 2.4.5 opção do aparelho, 2.4.6 opção salva, 2.4.7 "Escolher outro fuso", 2.4.8 "Salvar".

const TITLE = "Seu fuso horário";
const SUPPORT = "Usado na data sugerida quando você lança algo e na hora dos seus avisos.";
const ERROR_COPY = "Não foi possível salvar seu fuso. Tente de novo.";
const OPTION_SPEC = { organization: "2.4.4", device: "2.4.5", saved: "2.4.6" };

function ZoneOption({ option, disabled, onChoose }) {
  const { selected } = option;
  return (
    <button type="button" role="radio" aria-checked={selected} data-spec={OPTION_SPEC[option.key]} disabled={disabled} onClick={() => onChoose(option)}
      style={{ display: "flex", alignItems: "center", gap: SPACE[12], width: "100%", minHeight: TOUCH_TARGET, boxSizing: "border-box", textAlign: "left", cursor: disabled ? "not-allowed" : "pointer", background: T.surface, borderRadius: RADIUS.chip,
        border: `${selected ? 2 : 1}px solid ${selected ? T.ink : T.border}`, // tokens-ok: borda 2 da opção escolhida, 1 das demais (SPEC §2.2)
        padding: selected ? `${SPACE[10]}px ${SPACE[16]}px` : `${SPACE[8]}px ${SPACE[16]}px` }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...(selected ? TYPE.cardTitleMobile : TYPE.input), display: "block", color: T.ink }}>{option.title}</span>
        <span style={{ ...TYPE.rowMeta, display: "block", color: T.inkLight }}>{option.meta}</span>
      </span>
      {option.hour ? <span style={{ ...(selected ? TYPE.button : TYPE.rowText), color: selected ? T.ink : T.inkMid }}>{option.hour}</span> : null}
      {selected ? <Check size={18} color={T.ink} aria-hidden="true" /> : null}
    </button>
  );
}

/**
 * A folha (celular) / janela (computador) "Seu fuso horário": as opções, "Escolher outro fuso" e "Salvar".
 * `savedZone` = o fuso próprio de hoje (`null` = usa o da organização). Salva com `useUserTimezone().save`
 * (`PATCH /users/me`); a resposta vai para a sessão e a linha se atualiza sozinha.
 */
export function UserTimezoneSheet({ organizationZone, savedZone = null, isMobile = false, onClose }) {
  const { save, saving } = useUserTimezone();
  const now = useMinuteClock();
  const [deviceZone] = useState(() => deviceTimezone());
  const [chosen, setChosen] = useState(() => savedZone || null);
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);

  const options = buildUserTimezoneOptions({ organizationZone, deviceZone, chosen, now });
  const unchanged = chosen === (savedZone || null);

  const submit = async () => {
    setFailed(false);
    const result = await save(chosen);
    if (result.ok) onClose?.();
    else setFailed(true);
  };

  return (
    <TimezoneDialogShell title={TITLE} isMobile={isMobile} busy={saving} onClose={onClose} dataSpec="2.4.3" gap={SPACE[10]} phonePadding={`${SPACE[16]}px 0 ${SPACE[28]}px`} covered={picking}>
      <p style={{ ...TYPE.rowTextSheet, color: T.inkMid, margin: 0 }}>{SUPPORT}</p>
      <div role="radiogroup" aria-label={TITLE} style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
        {options.map((option) => <ZoneOption key={option.key} option={option} disabled={saving} onChoose={(picked) => setChosen(picked.value)} />)}
      </div>
      <button type="button" data-spec="2.4.7" disabled={saving} onClick={() => setPicking(true)}
        style={{ ...TYPE.buttonMobile, height: 48, width: "100%", boxSizing: "border-box", background: T.surface, color: T.ink, border: `1px solid ${T.border}`, borderRadius: RADIUS.chip, cursor: saving ? "not-allowed" : "pointer" }}> {/* tokens-ok: h 48 = CONTROL_H.xl (SPEC §2.4) */}
        Escolher outro fuso
      </button>
      {failed ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep, background: T.redLight, borderRadius: RADIUS.chip, padding: `${SPACE[10]}px ${SPACE[12]}px` }}>{ERROR_COPY}</div> : null}
      <Btn data-spec="2.4.8" variant="dark" size="cta" full disabled={saving || unchanged} onClick={submit}
        style={unchanged && !saving ? { background: T.inkFaint, borderColor: T.inkFaint, opacity: 1 } : undefined}>
        {saving ? "Salvando…" : "Salvar"}
      </Btn>
      <TimezonePicker open={picking} value={chosen ?? organizationZone} context="user" isMobile={isMobile} deviceZone={deviceZone}
        onSelect={(id) => {
          setPicking(false);
          // Quem acompanha a organização e toca no fuso dela continua acompanhando (nada de fixar o mesmo fuso como próprio).
          if (id) setChosen(id === organizationZone && !savedZone ? null : id);
        }} onClose={() => setPicking(false)} />
    </TimezoneDialogShell>
  );
}
