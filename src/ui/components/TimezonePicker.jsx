import { Check, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { SUPPORT_TEXT, deviceTimezone, groupTimezones } from "../time/timezoneCatalog.js";
import { useMinuteClock } from "../time/useMinuteClock.js";
import { formatHour } from "../time/zonedFormat.js";
import { useIsNarrow } from "../useIsNarrow.js";
import { RADIUS, SIZE, SPACE, T, TOUCH_TARGET, CONTROL_H } from "../tokens.js";
import { TYPE } from "../typography.js";
import { BottomSheet } from "./BottomSheet.jsx";
import { useFocusTrap } from "./useFocusTrap.js";

// SPEC-telas §2.2 (seletor de fuso), §6 (teclado, nomes acessíveis), F-Z2..F-Z8.
// `data-spec="2.2.<linha>"`: 1 contêiner, 2 título, 3 fechar, 4 texto de apoio, 5 busca, 6 rótulo de grupo,
// 7 opção, 8 opção escolhida, 9 sem resultado.

const TITLE = "Escolher o fuso";
const SEARCH_PLACEHOLDER = "Buscar cidade ou país";
const DESKTOP_HEIGHT = 680; // tokens-ok: altura da janela do seletor (SPEC §2.2, valor sem token)
const FOCUS_RING = `2px solid ${T.blue}`;

const TITLE_STYLE = { ...TYPE.sheetTitle, fontWeight: TYPE.drawerTitle.fontWeight, margin: 0, color: T.ink }; // 17/700 (SPEC §2.2)

/** Cabeçalho do seletor: título à esquerda, ✕ 44×44 à direita, linha embaixo (SPEC §2.2). */
function PickerHeader({ onClose, padding, style }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding, borderBottom: `1px solid ${T.border}`, marginBottom: SPACE[14], ...style }}>
      <h2 data-spec="2.2.2" style={TITLE_STYLE}>{TITLE}</h2>
      <button type="button" data-spec="2.2.3" aria-label="Fechar" onClick={() => onClose?.()}
        style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: RADIUS.control }}>
        <X size={20} strokeWidth={1.8} color={T.inkMid} aria-hidden="true" />
      </button>
    </div>
  );
}

function SupportText({ context, inset }) {
  const parts = SUPPORT_TEXT[context] ?? SUPPORT_TEXT.organization;
  return (
    <p data-spec="2.2.4" style={{ ...TYPE.rowTextSheet, color: T.inkMid, margin: 0, padding: `0 ${inset}px` }}>
      {parts.map((part, index) => (part.bold
        ? <b key={index} style={{ color: T.ink, fontWeight: TYPE.drawerTitle.fontWeight }}>{part.text}</b>
        : <span key={index}>{part.text}</span>))}
    </p>
  );
}

function optionName(zone, hour) {
  return [zone.label, zone.country || null, `agora ${hour}`].filter(Boolean).join(", ");
}

function Option({ zone, selected, hour, tabbable, optionRef, onPick, onArrow }) {
  const second = [zone.country || null, zone.id].filter(Boolean).join(" · ");
  const onKeyDown = (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); onArrow(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); onArrow(-1); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPick(zone.id); }
  };
  return (
    <div role="option" aria-selected={selected} aria-label={optionName(zone, hour)} data-spec={selected ? "2.2.8" : "2.2.7"} data-zone-id={zone.id}
      ref={optionRef} tabIndex={tabbable ? 0 : -1} onClick={() => onPick(zone.id)} onKeyDown={onKeyDown}
      onFocus={(event) => { event.currentTarget.style.outline = FOCUS_RING; event.currentTarget.style.outlineOffset = "2px"; }}
      onBlur={(event) => { event.currentTarget.style.outline = ""; event.currentTarget.style.outlineOffset = ""; }}
      onMouseEnter={(event) => { if (!selected) event.currentTarget.style.background = T.surfaceHov; }}
      onMouseLeave={(event) => { event.currentTarget.style.background = T.surface; }}
      style={{ display: "flex", alignItems: "center", gap: SPACE[12], minHeight: TOUCH_TARGET, boxSizing: "border-box", cursor: "pointer", background: T.surface, borderRadius: RADIUS.chip,
        border: `${selected ? 2 : 1}px solid ${selected ? T.ink : T.border}`, // tokens-ok: borda 2 da opção escolhida, 1 das demais (SPEC §2.2)
        padding: selected ? `${SPACE[10]}px ${SPACE[16]}px` : `${SPACE[8]}px ${SPACE[16]}px` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...(selected ? TYPE.cardTitleMobile : TYPE.input), color: T.ink }}>{zone.label}</div>
        <div style={{ ...TYPE.rowMeta, color: T.inkLight }}>{second}</div>
      </div>
      <span style={{ ...(selected ? TYPE.button : TYPE.rowText), color: selected ? T.ink : T.inkMid }}>{hour}</span>
      {selected ? <Check size={18} color={T.ink} aria-hidden="true" /> : null}
    </div>
  );
}

/** O corpo do seletor (apoio, busca e lista). Fora do componente pai: um componente aninhado perderia o foco a cada tecla. */
// `inset`: margem lateral do corpo (20 no computador; 0 no celular, onde a folha já recua 20).
function PickerContent({ value, context, onSelect, deviceZone, searchRef, startRef, inset }) {
  const [query, setQuery] = useState("");
  const now = useMinuteClock();
  const listId = useId();
  const optionRefs = useRef(new Map());
  const groups = useMemo(
    () => groupTimezones({ deviceZone, selectedZone: value, query, now }),
    // `now` muda a cada minuto, mas a lista só depende do dia (equivalência): o dia UTC basta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deviceZone, value, query, Math.floor(now.getTime() / 86_400_000)],
  );
  const ids = groups.flatMap((group) => group.zones.map((zone) => zone.id));
  // Tab entra na opção escolhida (§6); sem ela na lista (busca), na primeira.
  const tabbableId = ids.includes(value) ? value : ids[0];

  const moveFocus = (fromId, step) => {
    const next = ids[ids.indexOf(fromId) + step];
    if (next) optionRefs.current.get(next)?.focus();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12], minHeight: 0, flex: 1 }}>
      <div ref={startRef} tabIndex={-1} style={{ outline: "none" }}><SupportText context={context} inset={inset} /></div>
      <label style={{ display: "flex", alignItems: "center", gap: SPACE[8], margin: `0 ${inset}px`, height: CONTROL_H.xl, boxSizing: "border-box", padding: `0 ${SPACE[14]}px`, border: `1px solid ${T.border}`, borderRadius: RADIUS.chip, background: T.surface }}>
        <Search size={18} color={T.inkGhost} aria-hidden="true" />
        <input ref={searchRef} data-spec="2.2.5" type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={SEARCH_PLACEHOLDER} aria-label={SEARCH_PLACEHOLDER}
          autoComplete="off" autoCorrect="off" spellCheck={false}
          style={{ ...TYPE.inputMobile, flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", color: T.ink, padding: 0 }} />
      </label>
      <div className="fincla-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: `0 ${inset}px ${SPACE[16]}px` }}>
        {groups.length === 0 ? (
          <div data-spec="2.2.9" role="status" style={{ padding: `${SPACE[24]}px ${SPACE[20]}px`, textAlign: "center" }}>
            <div style={{ ...TYPE.rowText, color: T.ink }}>{`Nenhum fuso encontrado para "${query.trim()}".`}</div>
            <div style={{ ...TYPE.note, color: T.inkLight }}>Tente o nome de uma cidade grande perto de você.</div>
          </div>
        ) : (
          <div role="listbox" aria-label={TITLE} style={{ display: "flex", flexDirection: "column", gap: SPACE[16] }}>
            {groups.map((group) => (
              <div key={group.key} role="group" aria-label={group.label} style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
                <div data-spec="2.2.6" style={{ ...TYPE.note, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: T.inkLight }}>{group.label}</div> {/* tokens-ok: rótulo de grupo 11/700 .08em (= rótulo de FieldRow, SPEC §2.2) */}
                {group.zones.map((zone) => (
                  <Option key={zone.id} zone={zone} selected={zone.id === value} hour={formatHour(now, zone.id) ?? "--:--"}
                    tabbable={zone.id === tabbableId} optionRef={(node) => { if (node) optionRefs.current.set(zone.id, node); else optionRefs.current.delete(zone.id); }}
                    onPick={onSelect} onArrow={(step) => moveFocus(zone.id, step)} />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DesktopDialog({ onClose, children }) {
  const ref = useRef(null);
  useFocusTrap(ref, true);
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div data-spec="2.2.1" onClick={() => onClose?.()} style={{ position: "fixed", inset: 0, zIndex: 400, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", padding: SPACE[16] }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={TITLE} tabIndex={-1} onClick={(event) => event.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.drawer, borderRadius: RADIUS.modal, width: SIZE.dialogWide, maxWidth: "100%", height: DESKTOP_HEIGHT, maxHeight: "calc(100dvh - 32px)", // tokens-ok: 32 = 2 × SPACE[16], a margem da janela
          boxSizing: "border-box", display: "flex", flexDirection: "column", overflow: "hidden", outline: "none" }}>
        <PickerHeader onClose={onClose} padding={`${SPACE[12]}px ${SPACE[12]}px ${SPACE[12]}px ${SPACE[20]}px`} />
        {children}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Seletor de fuso (SPEC-telas §2.2): folha no celular (`BottomSheet`), janela no computador (molde do `PaidEffectDialog`).
 *
 * - `open`: mostrado ou não (fechado = nada montado).
 * - `value`: o id IANA escolhido agora (marcado com ✓).
 * - `context`: `"onboarding"` | `"organization"` | `"user"`, escolhe o texto de apoio (F-S9).
 * - `onSelect(id)`: devolve só um id IANA (F-Z8). O seletor NÃO se fecha sozinho: quem o abriu põe `open={false}`.
 * - `onClose()`: ✕/Fechar, Esc, véu ou arrasto; não muda nada.
 * - opcionais: `isMobile` (senão a largura da janela, < 768), `deviceZone` (senão o do aparelho, F-Z3).
 *
 * Teclado (§6): foco inicial na busca (computador) ou no apoio (celular, sem abrir o teclado); ↑/↓ entre opções;
 * Enter/Espaço escolhe; Esc fecha sem mudar.
 */
export function TimezonePicker({ open, value = null, context = "organization", onSelect, onClose, isMobile, deviceZone }) {
  const narrow = useIsNarrow(767);
  if (!open) return null;
  return <OpenPicker value={value} context={context} onSelect={onSelect} onClose={onClose} isMobile={isMobile ?? narrow} deviceZone={deviceZone} />;
}

function OpenPicker({ value, context, onSelect, onClose, isMobile, deviceZone }) {
  const device = useMemo(() => (deviceZone === undefined ? deviceTimezone() : deviceZone), [deviceZone]);
  const searchRef = useRef(null);
  const startRef = useRef(null);
  const openerRef = useRef(typeof document === "undefined" ? null : document.activeElement);

  // Foco inicial: a busca no computador; no celular o apoio (o teclado só abre quando a pessoa toca na busca).
  useEffect(() => {
    const timer = setTimeout(() => { (isMobile ? startRef.current : searchRef.current)?.focus({ preventScroll: true }); }, 0);
    return () => clearTimeout(timer);
  }, [isMobile]);
  // Fechou: o foco volta ao gatilho.
  useEffect(() => () => {
    const opener = openerRef.current;
    if (opener && document.contains(opener) && typeof opener.focus === "function") opener.focus();
  }, []);

  const content = <PickerContent value={value} context={context} onSelect={onSelect} deviceZone={device} searchRef={searchRef} startRef={startRef} inset={isMobile ? 0 : SPACE[20]} />;

  if (isMobile) {
    return (
      <BottomSheet native hideHeader uncapped trapFocus title={TITLE} ariaLabel={TITLE} sheetHeight="calc(100dvh - 64px)" onClose={onClose} testIdPrefix="timezone-picker">
        {/* A folha recua 20 dos lados; o cabeçalho sangra até as bordas (pad 8 8 8 20) para a linha cruzar a largura toda. */}
        <PickerHeader onClose={onClose} padding={`${SPACE[8]}px ${SPACE[8]}px ${SPACE[8]}px ${SPACE[20]}px`} style={{ margin: `0 -${SPACE[20]}px ${SPACE[14]}px`, flex: "none" }} />
        <div data-spec="2.2.1" style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: SPACE[12] }}>{content}</div>
      </BottomSheet>
    );
  }
  return <DesktopDialog onClose={onClose}>{content}</DesktopDialog>;
}
