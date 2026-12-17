import React from "react";

import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { MenuItem } from "../../../components/MenuSection.jsx";
import { SwipeRow } from "../../../components/SwipeRow.jsx";
import { CONTROL_H, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { alertAriaName, alertBadge, alertName, alertPrimaryLabel, alertSentence } from "./alertModel.js";
import { SnoozeMenu } from "./SnoozeMenu.jsx";

const pill = { ...TYPE.stateTag, display: "inline-flex", alignItems: "center", gap: SPACE[4], padding: "3px 8px", lineHeight: "14px", borderRadius: RADIUS.pill, background: T.amberLight, color: T.amberInk, whiteSpace: "nowrap", alignSelf: "flex-start" }; // tokens-ok: PILL_PAD

const link = { ...TYPE.chipValue, background: "transparent", border: 0, padding: `0 ${SPACE[14]}px`, color: T.inkMid, cursor: "pointer", minHeight: CONTROL_H.md, borderRadius: RADIUS.control };

/**
 * Aviso da carteira (B10 §3, R-AV2/R-AV3): selo âmbar escrito, frase com o nome em negrito e a ação principal em contorno
 * âmbar. O card inteiro abre o alvo (“Abrir {nome}”). Computador: “Adiar” e “Dispensar” aparecem ao passar o mouse ou ao
 * focar dentro do card (ficam no DOM o tempo todo, então o teclado e o leitor de tela as alcançam). Celular: a linha
 * desliza com Adiar e Dispensar (R-AV12 → folha). `readOnly` tira todas as ações (só abrir). `variant="inline"` não
 * desliza (aviso dentro de outra tela). Quem grava é `useAlertActions`: aqui só se chama `onSnooze(alert, until)` com
 * uma data de `snooze_options`.
 */
export function PortfolioAlertCard({ alert, today, isMobile = false, variant = "list", onOpen, onPrimary, onSnooze, onDismiss, readOnly = false, busy = false, swipe = null }) {
  const [hover, setHover] = React.useState(false);
  const [focusWithin, setFocusWithin] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [actionsOpen, setActionsOpen] = React.useState(false);
  const snoozeRef = React.useRef(null);
  const badge = alertBadge(alert, today);
  const sentence = alertSentence(alert, today);
  const actionsVisible = isMobile || hover || focusWithin || menuOpen;

  const body = (
    <button
      type="button"
      aria-label={alertAriaName(alert)}
      onClick={() => onOpen?.(alert)}
      style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? undefined : "center", flexWrap: isMobile ? undefined : "wrap", gap: isMobile ? SPACE[6] : SPACE[8], textAlign: "left", background: "transparent", border: 0, padding: 0, cursor: "pointer", fontFamily: "inherit", color: T.ink, minHeight: isMobile ? TOUCH_TARGET : undefined }}
    >
      <span data-alert-badge style={pill}>
        <span aria-hidden="true" style={{ width: SPACE[6], height: SPACE[6], borderRadius: RADIUS.pill, background: T.amber, flex: "none" }} />
        {badge.label}
      </span>
      <span style={{ ...(isMobile ? TYPE.support : TYPE.rowText), color: T.inkMid }}>
        {sentence.map((part, i) => (part.strong ? <strong key={i} style={{ color: T.ink, ...(isMobile ? { fontWeight: TYPE.chipValue.fontWeight } : null) }}>{part.text}</strong> : <span key={i}>{part.text}</span>))}
      </span>
    </button>
  );

  const primary = readOnly ? null : (
    <button
      type="button"
      disabled={busy}
      onClick={() => onPrimary?.(alert)}
      style={{ ...TYPE.chipValue, minHeight: isMobile ? TOUCH_TARGET : CONTROL_H.md, padding: `0 ${SPACE[14]}px`, borderRadius: RADIUS.control, border: `1.5px solid ${T.amber}`, background: T.surface, color: T.amberInk, cursor: busy ? "default" : "pointer", whiteSpace: "nowrap", ...(isMobile ? null : { opacity: busy ? 0.6 : actionsVisible ? 1 : 0 }) }} // tokens-ok: contorno âmbar de 1,5 da prancha
    >
      {alertPrimaryLabel(alert)}
    </button>
  );

  const secondary = readOnly || isMobile ? null : (
    <div style={{ display: "flex", gap: SPACE[4], opacity: actionsVisible ? 1 : 0 }}>
      <button ref={snoozeRef} type="button" disabled={busy} onClick={() => setMenuOpen((open) => !open)} style={link}>Adiar</button>
      <button type="button" disabled={busy} onClick={() => onDismiss?.(alert)} style={link}>Dispensar</button>
    </div>
  );

  // Celular sem deslizar (inline): um “⋯” leva às mesmas ações, para todo aviso poder ser adiado ou dispensado.
  const moreButton = isMobile && variant === "inline" && !readOnly ? (
    <button type="button" aria-label="Mais ações" disabled={busy} onClick={() => setActionsOpen(true)} style={{ ...link, minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, fontSize: 18 }}>⋯</button> // tokens-ok: reticências de 18 do menu ⋯
  ) : null;

  const card = (
    <div
      data-alert-card
      data-variant={variant}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusWithin(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusWithin(false); }}
      style={{ display: "flex", flexDirection: isMobile && variant === "inline" ? "column" : "row", alignItems: isMobile && variant === "inline" ? "stretch" : "center", gap: isMobile ? SPACE[10] : SPACE[12], minHeight: isMobile ? undefined : 56, padding: isMobile ? SPACE[14] : `${SPACE[8]}px ${SPACE[8]}px ${SPACE[8]}px ${SPACE[14]}px`, background: T.surface, border: isMobile ? 0 : `1px solid ${T.border}`, borderRadius: isMobile ? 0 : RADIUS.chip, position: "relative" }}
    >
      {body}
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
        {isMobile && variant === "list" ? null : primary}
        {secondary}
        {moreButton}
        {variant === "inline" && isMobile ? null : <span data-chevron aria-hidden="true" style={{ fontSize: 18, lineHeight: 1, color: T.inkGhost, padding: `0 ${SPACE[6]}px` }}>›</span>}{/* tokens-ok: › de 18 (AV7) */}
      </div>
    </div>
  );

  const menu = menuOpen ? (
    <SnoozeMenu
      alert={alert}
      today={today}
      anchorRef={snoozeRef}
      isMobile={isMobile}
      onClose={() => setMenuOpen(false)}
      onPick={(until) => { setMenuOpen(false); onSnooze?.(alert, until); }}
    />
  ) : null;

  const actionsSheet = actionsOpen ? (
    <BottomSheet native title={alertName(alert)} closeLabel="Cancelar" onClose={() => setActionsOpen(false)}>
      <div role="menu" aria-label={alertName(alert)}>
        <MenuItem mobile label="Adiar" onSelect={() => { setActionsOpen(false); setMenuOpen(true); }} />
        <MenuItem mobile label="Dispensar" onSelect={() => { setActionsOpen(false); onDismiss?.(alert); }} />
      </div>
    </BottomSheet>
  ) : null;

  if (isMobile && variant === "list" && !readOnly) {
    return (
      <>
        <SwipeRow
          swipe={swipe}
          rowId={alert.alert_key}
          actions={[{ label: "Adiar", onRun: () => setMenuOpen(true) }, { label: "Dispensar", tone: "danger", onRun: () => onDismiss?.(alert) }]}
        >
          {card}
        </SwipeRow>
        {menu}
      </>
    );
  }
  return (
    <>
      {card}
      {actionsSheet}
      {menu}
    </>
  );
}
