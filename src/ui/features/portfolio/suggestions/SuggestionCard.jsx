import React, { forwardRef } from "react";

import { Btn } from "../../../components/primitives.jsx";
import { PILL_PAD, RADIUS, SPACE, T, CARD_PAD } from "../../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../../typography.js";
import { cardView, consultantRowText } from "./suggestionModel.js";

const STATUS_TONE = Object.freeze({
  open: { bg: T.blueLight, fg: T.blueDeep },
  done: { bg: T.greenLight, fg: T.greenDeep },
  dismissed: { bg: T.grayLight, fg: T.inkMid },
});

/**
 * O cartão da sugestão (B15 SC3–SC10, B14 SG9, B13 AI13). Uma peça para as três telas:
 * - `client`: o cartão da carteira da cliente, com “Fiz este investimento” / “Não vou fazer” (sem os botões na visão do cliente);
 * - `preview`: o mesmo cartão sem botões, com a linha legal do servidor (`legalLine` = `legal_line_preview` de E19g);
 * - `consultantRow`: a linha da lista do consultor, com a situação e “Retirar sugestão” (só em `open`).
 * A linha legal nunca é montada aqui (R-S8): vem pronta do servidor. Sugestão não entra em total: nada aqui soma (R-S2).
 */
export const SuggestionCard = forwardRef(function SuggestionCardView(
  { card, institutions = [], today = null, variant = "client", isMobile = false, legalLine = undefined, clientName = null, busy = false, onFulfill = null, onDismiss = null, onWithdraw = null, label = null, tabIndex = undefined },
  ref,
) {
  const view = cardView(card, { institutions, today });
  if (variant === "consultantRow") return <ConsultantRow ref={ref} card={card} view={view} clientName={clientName} today={today} isMobile={isMobile} busy={busy} onWithdraw={onWithdraw} />;

  const preview = variant === "preview";
  const legal = legalLine === undefined ? view.legalLine : (typeof legalLine === "string" && legalLine.trim() ? legalLine : null);
  const actions = !preview && (onFulfill || onDismiss);
  const heading = label ?? view.label;
  return (
    <section
      ref={ref}
      aria-label={heading}
      tabIndex={tabIndex}
      data-suggestion-card={card?.suggestion_id ?? "preview"}
      style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: preview ? SPACE[6] : SPACE[10], minWidth: 0, outline: "none" }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8] }}>
        <span style={{ ...TYPE.stateTag, background: T.purpleLight, color: T.purpleDark, padding: PILL_PAD, borderRadius: RADIUS.pill }}>{view.label}</span>
        {view.sentOn ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{view.sentOn}</span> : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2] }}>
        <span style={{ ...TYPE.sheetTitle, color: T.ink }}>{view.title}</span>
        {view.meta ? <span style={{ ...TYPE.support, color: T.inkMid }}>{view.meta}</span> : null}
      </div>
      {view.message ? <p style={{ ...TYPE.rowText, color: T.inkMid, background: T.bg, borderRadius: RADIUS.control, padding: `${SPACE[10]}px ${SPACE[12]}px`, margin: 0 }}>{view.message}</p> : null}
      {actions ? (
        <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? SPACE[6] : SPACE[8] }}>
          {onFulfill ? <Btn variant="dark" size={isMobile ? "xl" : "md"} full={isMobile} disabled={busy} onClick={onFulfill}>Fiz este investimento</Btn> : null}
          {onDismiss ? <Btn variant="ghost" size={isMobile ? "xl" : "md"} full={isMobile} disabled={busy} style={{ color: T.inkMid }} onClick={onDismiss}>Não vou fazer</Btn> : null}
        </div>
      ) : null}
      {legal ? <span style={{ ...TYPE.note, color: T.inkGhost }}>{legal}</span> : null}
    </section>
  );
});

const GRID = "minmax(0, 1.5fr) 130px minmax(0, 1.6fr) 120px"; // tokens-ok: colunas da linha do consultor (AI13)

const ConsultantRow = forwardRef(function ConsultantRowView({ card, view, clientName, today, isMobile, busy, onWithdraw }, ref) {
  const { detail, statusLabel } = consultantRowText(card, { clientName, today });
  const tone = STATUS_TONE[card?.status] ?? STATUS_TONE.dismissed;
  const name = card?.name ?? "";
  const tag = <span style={{ ...TYPE.stateTag, background: tone.bg, color: tone.fg, padding: PILL_PAD, borderRadius: RADIUS.pill, alignSelf: "flex-start" }}>{statusLabel}</span>;
  const withdraw = card?.status === "open" && onWithdraw
    ? <Btn variant="ghost" disabled={busy} style={{ ...TYPE.buttonSm }} onClick={onWithdraw}>Retirar sugestão</Btn>
    : null;
  return (
    <div
      ref={ref}
      data-suggestion-row={card?.suggestion_id}
      style={isMobile
        ? { display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[10]}px 0`, borderTop: `1px solid ${T.border}` }
        : { display: "grid", gridTemplateColumns: GRID, alignItems: "center", gap: SPACE[16], minHeight: 56, padding: `${SPACE[8]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.border}` }}
    >
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span style={{ ...TYPE.rowName, color: T.ink }}>{name}</span>
        {view.where ? <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{view.where}</span> : null}
      </div>
      <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{view.amount}</span>
      <span style={{ ...TYPE.support, color: T.inkMid }}>{detail}</span>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[6] }}>{tag}{withdraw}</div>
    </div>
  );
});
