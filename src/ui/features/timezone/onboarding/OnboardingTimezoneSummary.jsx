import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { TimezonePicker } from "../../../components/TimezonePicker.jsx";
import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { formatHour, shortZoneName } from "../../../time/zonedFormat.js";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";

// SPEC-telas §2.1 (resumo do cadastro): cartão no computador (D), linha no celular (390). Seletor = §2.2 com `context="onboarding"`.
// `data-spec="2.1.<linha>"`: 1 cartão, 2 rótulo, 3 valor, 4 botão, 5 linha do fuso (390), 6 "Tudo bem" (o contêiner de quem o põe sozinho).

const LABEL = "FUSO HORÁRIO";
const ROW_LABEL = "Fuso horário";
const EXPLANATION = ' · agora {HH:mm} · define o "hoje" e o saldo do seu Fincla';
const CHANGE = "Trocar";

const CARD_HEIGHT = 58; // tokens-ok: altura do cartão (SPEC §2.1 linha 1; valor sem token)
const CARD_PAD_START = 18; // tokens-ok: pad-esq 18 do cartão (SPEC §2.1 linha 1; SPACE não tem 18)
const LABEL_VALUE_GAP = 3; // tokens-ok: gap 3 entre rótulo e valor (SPEC §2.1 linha 3)
const BUTTON_HEIGHT = 38; // tokens-ok: altura do botão `Trocar` (SPEC §2.1 linha 4; entre CONTROL_H.sm e md)

// Rótulo e valor = os dos cards vizinhos do resumo (StepBlocks DoneStep): `--ob-fs-small` / `--ob-fs-opt`, na escala do onboarding.
const LABEL_STYLE = { fontSize: "var(--ob-fs-small, 13px)", fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: T.inkLight }; // tokens-ok: rótulo dos cards vizinhos (escala --ob-* do onboarding)
const VALUE_STYLE = { fontSize: "var(--ob-fs-opt, 16px)", lineHeight: 1.3, fontWeight: 400, color: T.inkLight, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }; // tokens-ok: valor dos cards vizinhos (escala --ob-* do onboarding)

function useZoneClock(zone) {
  const now = useMinuteClock();
  return { short: shortZoneName(zone), hour: formatHour(now, zone) ?? "--:--" };
}

function Card({ zone, onOpen, triggerRef }) {
  const { short, hour } = useZoneClock(zone);
  const rest = EXPLANATION.replace("{HH:mm}", hour);
  return (
    <div data-spec="2.1.1" style={{ display: "flex", alignItems: "center", gap: SPACE[16], height: CARD_HEIGHT, boxSizing: "border-box", padding: `0 ${SPACE[14]}px 0 ${CARD_PAD_START}px`, background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.chip, minWidth: 0 }}>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: LABEL_VALUE_GAP }}>
        <span data-spec="2.1.2" style={LABEL_STYLE}>{LABEL}</span>
        <span data-spec="2.1.3" style={VALUE_STYLE}>
          <span style={{ ...TYPE.button, fontSize: "inherit", color: T.ink }}>{short}</span>{rest}
        </span>
      </div>
      <button ref={triggerRef} type="button" data-spec="2.1.4" onClick={onOpen}
        style={{ ...TYPE.button, flexShrink: 0, height: BUTTON_HEIGHT, padding: `0 ${SPACE[14]}px`, borderRadius: RADIUS.control, border: `1px solid ${T.border}`, background: T.surface, color: T.ink, cursor: "pointer" }}>
        {CHANGE}
      </button>
    </div>
  );
}

function Row({ zone, onOpen, first, triggerRef }) {
  const { short, hour } = useZoneClock(zone);
  return (
    <div role="listitem" data-spec="2.1.5" style={{ borderTop: first ? undefined : `1px solid ${T.border}` }}>
      <button ref={triggerRef} type="button" aria-label={`${ROW_LABEL}: ${short}, trocar`} onClick={onOpen}
        style={{ ...TYPE.rowText, width: "100%", minHeight: TOUCH_TARGET, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `0 ${SPACE[12]}px 0 ${SPACE[14]}px`, border: "none", background: T.surface, cursor: "pointer", textAlign: "left" }}>
        <span style={{ ...TYPE.button, color: T.inkLight }}>{ROW_LABEL}</span>
        <span style={{ display: "flex", alignItems: "center", gap: SPACE[4], color: T.ink, minWidth: 0 }}>
          <span>{`${short} · ${hour}`}</span>
          <ChevronRight size={16} color={T.inkGhost} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}

/**
 * O fuso do resumo do cadastro: cartão (computador) ou linha (celular) com a hora viva e o seletor (§2.1, §6).
 * - `zone`: o id IANA escolhido; `onChange(id)`: devolve só o id IANA do seletor.
 * - `first`: a linha é a primeira da lista (sozinha em "Pular tudo"): sem borda no topo.
 * - `deviceZone`: opcional; senão o seletor lê o do aparelho.
 */
export function OnboardingTimezoneSummary({ zone, onChange, isMobile, first = false, deviceZone }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const wasOpen = useRef(false);
  // §6: ao escolher ou fechar, o foco volta ao gatilho (a linha ou o `Trocar`).
  useEffect(() => {
    if (wasOpen.current && !open) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const pick = (id) => { setOpen(false); onChange?.(id); };
  return (
    <>
      {isMobile ? <Row zone={zone} first={first} triggerRef={triggerRef} onOpen={() => setOpen(true)} /> : <Card zone={zone} triggerRef={triggerRef} onOpen={() => setOpen(true)} />}
      <TimezonePicker open={open} value={zone} context="onboarding" isMobile={isMobile} deviceZone={deviceZone} onSelect={pick} onClose={() => setOpen(false)} />
    </>
  );
}
