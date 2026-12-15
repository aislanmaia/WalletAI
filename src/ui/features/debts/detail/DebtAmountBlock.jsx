import React, { useState } from "react";

import { Btn, Card, InfoTip } from "../../../components/primitives.jsx";
import { CARD_PAD, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { ABSENT, fmtEstimatedRate, remainingTotalText } from "../model/debtFormat.js";
import { InstallmentProgress } from "../shared/InstallmentProgress.jsx";
import { isOverdraft } from "../model/revolvingModel.js";
import { OverdraftAmountBlock } from "./OverdraftBlocks.jsx";
import { detailMode, detailRows, wasSettled, installmentsLine, payoffToday, progressLine, settledBlocks, totalNote } from "./debtDetailModel.js";

const label = (isMobile) => ({ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight, margin: 0 });
const linkStyle = { ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left" };

function Details({ debt, isMobile, mode, onAction, readOnly = false }) {
  const [open, setOpen] = useState(!isMobile);
  const rows = detailRows(debt);
  const blockStyle = isMobile
    ? { borderTop: `1px solid ${T.grayLight}` }
    : { paddingLeft: SPACE[24], borderLeft: `1px solid ${T.grayLight}` };
  const btnStyle = isMobile
    ? { ...TYPE.cardTitleMobile, fontSize: TYPE.rowName.fontSize, color: T.ink, background: "none", border: 0, padding: 0, width: "100%", minHeight: TOUCH_TARGET, display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }
    : { ...label(false), background: "none", border: 0, padding: 0, width: "100%", minHeight: SPACE[28], display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" };
  return (
    <div data-spec={isMobile ? "D-M4" : mode === "declared" ? "D62" : "D8"} style={{ display: "flex", flexDirection: "column", gap: SPACE[2], ...blockStyle }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={btnStyle}>
        <span>{"Detalhes "}</span>
        <span aria-hidden="true" style={{ color: T.inkGhost }}>{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {rows.map((r, i) => (
            <div key={r.key} style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `${isMobile ? SPACE[8] : SPACE[6]}px 0`, borderTop: i === 0 ? "none" : `1px solid ${T.grayLight}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: SPACE[8], ...TYPE.rowText, color: T.inkLight }}>
                <span>{r.label}</span><strong style={{ ...TYPE.drawerSubtitle, color: T.ink }}>{r.value}</strong>
              </div>
              {r.key === "interest" && mode === "declared" && debt.implied_rate_offer?.rate && !readOnly ? (
                <button data-spec="D67" type="button" style={linkStyle} onClick={() => onAction?.("acceptRate")}>{`— · usar a taxa estimada (${fmtEstimatedRate(debt.implied_rate_offer.rate)})`}</button>
              ) : null}
              {r.support ? <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{r.support}</span> : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PayoffColumn({ debt, mode, isMobile, onAction, readOnly = false }) {
  const p = payoffToday(debt);
  const anchor = readOnly ? null : <button type="button" style={linkStyle} onClick={() => onAction?.("payoffQuote")}>{p ? p.linkLabel : "Anotar o valor que o banco passou ›"}</button>;
  const colStyle = isMobile
    ? { borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10] }
    : { padding: `0 ${SPACE[24]}px`, borderLeft: `1px solid ${T.grayLight}` };
  return (
    <div data-spec={isMobile ? "D-M3" : "D7"} style={{ display: "flex", flexDirection: "column", gap: SPACE[6], ...colStyle }}>
      <h3 style={label(isMobile)}>Se quitar hoje</h3>
      {p ? (
        <>
          <span style={{ ...(isMobile ? MONEY_SIZES.kpi : MONEY_SIZES.metric), color: T.ink }}>{p.value}</span>
          <span style={{ ...TYPE.support, color: T.inkLight }}>{p.discount}</span>
          {p.exact ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{p.note}</span> : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{p.note}</span>}
          {anchor}
        </>
      ) : mode === "declared" ? (
        <>
          <span style={{ ...(isMobile ? MONEY_SIZES.kpi : MONEY_SIZES.metric), color: T.ink }}>{ABSENT}</span>
          <span data-spec="D61" style={{ ...TYPE.support, color: T.inkLight }}>{isMobile ? "Sem a taxa, o Fincla não estima. Peça ao banco o valor para quitar." : "Sem a taxa, o Fincla não estima o desconto."}</span>
          {isMobile || readOnly ? null : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Peça ao banco o valor para quitar e anote aqui.</span>}
          {readOnly ? null : isMobile ? <button type="button" style={linkStyle} onClick={() => onAction?.("payoffQuote")}>Anotar valor para quitar ›</button>
            : <Btn variant="outGray" small onClick={() => onAction?.("payoffQuote")}>Anotar valor para quitar</Btn>}
        </>
      ) : (
        <span style={{ ...(isMobile ? MONEY_SIZES.kpi : MONEY_SIZES.metric), color: T.ink }}>{ABSENT}</span>
      )}
    </div>
  );
}

/** Quitada (D70–D74): dois blocos + detalhes + frase. */
function SettledBlock({ debt, schedule = null, isMobile, thirdPerson = false }) {
  const s = settledBlocks(debt, schedule, { thirdPerson });
  if (!s) return null;
  return (
    <Card data-spec="D71" style={{ padding: isMobile ? CARD_PAD.mainMobile : CARD_PAD.main, borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1.25fr) minmax(0, 1fr)", gap: isMobile ? SPACE[16] : SPACE[24] }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
          <h3 style={label(isMobile)}>{s.onDate}</h3>
          <span style={{ ...(isMobile ? MONEY_SIZES.display : MONEY_SIZES.invoice), color: T.ink }}>{s.paid}</span>
          <span style={{ ...TYPE.support, color: T.inkLight }}>{s.paidNote}</span>
          {s.estimateNote ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{s.estimateNote}</span> : null}
        </div>
        {s.overdraft ? null : <div data-spec="D72" style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
          <h3 style={label(isMobile)}>{thirdPerson ? "Juros que deixou de pagar" : "Juros que você deixou de pagar"}</h3>
          <span style={{ ...(isMobile ? MONEY_SIZES.display : MONEY_SIZES.invoice), color: T.greenDeep }}>{s.forgone}</span>
          {s.forgoneNote ? <span style={{ ...TYPE.support, color: T.inkLight }}>{s.forgoneNote}</span> : null}
        </div>}
      </div>
      {s.rows.length ? <div data-spec="D73" style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }}>
        {s.rows.map((r) => (
          <div key={r.key}>
          <div style={{ display: "flex", justifyContent: "space-between", ...TYPE.rowText, color: T.inkLight }}>
            <span>{r.label}</span><strong style={{ ...TYPE.drawerSubtitle, color: T.ink }}>{r.value}</strong>
          </div>
          </div>
        ))}
      </div> : null}
      <span data-spec="D74" style={{ ...TYPE.support, color: T.inkLight }}>{s.sentence}</span>
    </Card>
  );
}

/**
 * Bloco de números do detalhe (B3.1 D6–D9 · B3.6 D60–D63 · B3.7 D70–D74 · B3.8 D77). `schedule` pode ser `null`
 * (a última parcela só entra quando o cronograma chega). Dinheiro ausente é “—”, nunca zero (R-G1).
 */
export function DebtAmountBlock({ debt, schedule = null, today, isMobile = false, onAction, readOnly = false, thirdPerson = false }) {
  const mode = detailMode(debt);
  // Dívida que foi quitada mostra o bloco de quitada também depois de arquivada (o marcador e as ações de arquivada seguem à parte).
  if (mode === "settled" || (mode === "archived" && wasSettled(debt) && debt.settlement)) return <SettledBlock debt={debt} schedule={schedule} isMobile={isMobile} thirdPerson={thirdPerson} />;
  // Cheque especial: saldo único, sem parcelas nem progresso.
  if (isOverdraft(debt)) return <OverdraftAmountBlock debt={debt} isMobile={isMobile} onAction={onAction} readOnly={readOnly} thirdPerson={thirdPerson} />;
  const progress = progressLine(debt, today, { isMobile });
  const line = installmentsLine(debt, schedule);
  const pendingTag = (debt.pending_confirmations?.prepayment_applications?.length ?? 0) > 0;
  const total = debt.installments?.total;
  const showProgress = Number.isInteger(total);
  const first = isMobile ? "D-M2" : mode === "declared" ? "D60" : "D6";
  return (
    <Card style={{ padding: isMobile ? CARD_PAD.mainMobile : CARD_PAD.main, borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
      <div data-spec={mode === "unavailable" ? "D77" : undefined} style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1.25fr) minmax(0, 1fr) minmax(0, 1fr)", gap: isMobile ? SPACE[10] : 0 }}>
        <div data-spec={first} style={{ display: "flex", flexDirection: "column", gap: SPACE[6], ...(isMobile ? null : { paddingRight: SPACE[24] }) }}>
          <h3 style={{ ...label(isMobile), display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
            Total a pagar
            <InfoTip text="Soma das parcelas que faltam, com os juros. Quitar antes costuma custar menos." />
            {pendingTag && !isMobile ? <span style={{ ...TYPE.stateTag, color: T.amberInk, background: T.amberLight, padding: `0 ${SPACE[6]}px` }}>a confirmar</span> : null}
          </h3>
          <span style={{ ...(isMobile ? MONEY_SIZES.display : MONEY_SIZES.invoice), color: T.ink }}>{remainingTotalText(debt)}</span>
          {line ? <span style={{ ...TYPE.support, color: T.inkLight }}>{line}</span> : null}
          {isMobile ? null : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{totalNote(debt, { thirdPerson })}</span>}
        </div>
        <PayoffColumn debt={debt} mode={mode} isMobile={isMobile} onAction={onAction} readOnly={readOnly} />
        <Details debt={debt} isMobile={isMobile} mode={mode} onAction={onAction} readOnly={readOnly} />
      </div>
      <div data-spec={isMobile ? "D-M5" : mode === "declared" ? "D63" : "D9"} style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
        {isMobile ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[8] }}>
            <span style={{ ...TYPE.supportStrong, color: T.ink }}>{progress.head}</span>
            {progress.next ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{progress.next}</span> : null}
          </div>
        ) : null}
        {mode !== "unavailable" || showProgress ? <InstallmentProgress paid={debt.installments?.paid} total={total} remaining={debt.installments?.remaining} isMobile={isMobile} showCaption={false} showNumbers={!isMobile} /> : null}
        {isMobile ? (
          progress.last ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{progress.last}</span> : null
        ) : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{progress.text}</span>}
      </div>
    </Card>
  );
}
