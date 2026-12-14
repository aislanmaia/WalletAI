import React, { useEffect, useState } from "react";

import { Btn, Card } from "../../../components/primitives.jsx";
import { moneyInputPlaceholder, reformatMoneyInputOnBlur } from "../../../money/moneyInput.js";
import { CARD_PAD, CONTROL_H, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { moneyWire } from "../actions/actionsCommon.jsx";
import { ABSENT, fmtDate, fmtMoney } from "../model/debtFormat.js";
import { notifyDebtChanged } from "../model/hooks/debtInvalidation.js";
import { errorMessage } from "../model/debtMessages.js";
import { INSUFFICIENT_DATA_TEXT } from "../create/createModel.js";
import { useRevolvingPayoff } from "../model/hooks/useRevolvingPayoff.js";
import {
  CLOSED_NOTE, DECLARED_NOTE, DECLARED_NOTE_READ_ONLY, LEGAL_CAP_TEXT, SCOPE_NOTE, anchorText, ifNoPaymentRows, isClosedOverdraft, isDeclaredOutsideBrazil, paidSinceRows, payoffOutcome, revolvingRateText,
} from "../model/revolvingModel.js";
import { BlockError } from "./DebtTabs.jsx";

const label = (isMobile) => ({ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight, margin: 0 });
const cardPad = (isMobile) => (isMobile ? CARD_PAD.mobile : CARD_PAD.desktop);

function Row({ label: text, value, strong = false, first = false }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: first ? "none" : `1px solid ${T.grayLight}`, ...TYPE.rowText, color: T.inkLight }}>
      <span style={{ minWidth: 0 }}>{text}</span>
      <span style={{ ...(strong ? MONEY_SIZES.row : TYPE.rowName), color: T.ink, textAlign: "right", whiteSpace: "nowrap", flex: "none" }}>{value}</span>
    </div>
  );
}

/**
 * Bloco de números do cheque especial (no lugar de “Total a pagar / Se quitar hoje”): o saldo de hoje, a taxa mensal e a
 * próxima cobrança. Declarado (sem taxa): o saldo que se sabe e o botão “Informe a taxa” (E10). Ausência é “—”.
 */
export function OverdraftAmountBlock({ debt, isMobile = false, onAction, readOnly = false, thirdPerson = false }) {
  const cur = debt.currency;
  const closed = isClosedOverdraft(debt);
  // Fechado (quitado/arquivado): o bloco `revolving` é ignorado, a regra é pelo status.
  const block = closed ? null : (debt.revolving ?? null);
  const calculated = Boolean(block);
  const today = calculated ? block.balance_today : (debt.remaining_total ?? debt.principal_outstanding ?? null);
  // Declarado = sem taxa (`amortization: "declared"`). Calculado com `revolving: null` (o servidor ainda não mandou o bloco) não é “sem taxa”.
  const declaredDebt = !closed && !calculated && debt.amortization === "declared";
  const outsideBR = isDeclaredOutsideBrazil(debt);
  return (
    <Card data-spec="OD-amount" style={{ padding: cardPad(isMobile), borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1.25fr) minmax(0, 1fr) minmax(0, 1fr)", gap: isMobile ? SPACE[12] : 0 }}>
        <div data-spec="OD-balance" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], ...(isMobile ? null : { paddingRight: SPACE[24] }) }}>
          <h3 style={label(isMobile)}>{calculated ? "Saldo hoje" : "Quanto você deve"}</h3>
          <span style={{ ...(isMobile ? MONEY_SIZES.display : MONEY_SIZES.invoice), color: T.ink }}>{fmtMoney(today, cur)}</span>
          {calculated ? (
            <>
              <span style={{ ...TYPE.support, color: T.inkLight }}>{`Juros ainda não cobrados: ${fmtMoney(block.accrued_interest, cur)}`}</span>
              {anchorText(block, cur) ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{anchorText(block, cur)}</span> : null}
            </>
          ) : closed ? (
            <span data-spec="OD-closed" style={{ ...TYPE.support, color: T.inkLight }}>{CLOSED_NOTE[debt.status === "archived" ? "archived" : "settled"]}</span>
          ) : !declaredDebt ? null : (
            <span data-spec="OD-declared" style={{ ...TYPE.support, color: T.inkLight }}>{outsideBR ? null : thirdPerson ? DECLARED_NOTE_READ_ONLY : DECLARED_NOTE}</span>
          )}
        </div>
        <div data-spec="OD-rate" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], ...(isMobile ? { borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10] } : { padding: `0 ${SPACE[24]}px`, borderLeft: `1px solid ${T.grayLight}` }) }}>
          <h3 style={label(isMobile)}>Juros</h3>
          <span style={{ ...(isMobile ? MONEY_SIZES.kpi : MONEY_SIZES.metric), color: T.ink }}>{calculated ? revolvingRateText({ ...block, rate_annual: null }) : closed && debt.rate ? revolvingRateText({ rate: debt.rate }) : ABSENT}</span>
          {calculated && block.rate_annual ? <span style={{ ...TYPE.support, color: T.inkLight }}>{revolvingRateText({ rate: block.rate_annual })}</span> : null}
          {declaredDebt && outsideBR ? (
            <span data-spec="OD-outside-br" style={{ ...TYPE.support, color: T.inkLight }}>{INSUFFICIENT_DATA_TEXT}</span>
          ) : null}
          {declaredDebt && !readOnly && !outsideBR ? (
            <div><Btn variant="dark" small onClick={() => onAction?.("setRate")}>Informe a taxa</Btn></div>
          ) : null}
        </div>
        <div data-spec="OD-next" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], ...(isMobile ? { borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10] } : { paddingLeft: SPACE[24], borderLeft: `1px solid ${T.grayLight}` }) }}>
          <h3 style={label(isMobile)}>Próxima cobrança</h3>
          <span style={{ ...(isMobile ? MONEY_SIZES.kpi : MONEY_SIZES.metric), color: T.ink }}>{calculated ? fmtDate(block.next_charge_date) : ABSENT}</span>
          {calculated && block.monthly_interest_now ? <span style={{ ...TYPE.support, color: T.inkLight }}>{`juros de ${fmtMoney(block.monthly_interest_now, cur)}, se não pagar nada antes`}</span> : null}
        </div>
      </div>
    </Card>
  );
}

/** “Pagando R$ X por mês” (E31): meses, data da quitação e juros totais, ou “não termina”, com o motivo. */
export function RevolvingPayoffField({ organizationId, debt, isMobile = false }) {
  const cur = debt.currency;
  const [text, setText] = useState("");
  const wire = moneyWire(text, cur);
  const valid = wire != null && Number(wire) > 0 ? wire : null;
  const res = useRevolvingPayoff({ organizationId, debtId: debt.id, monthlyPayment: valid });
  const shown = res.status === "ready" ? res.data : null;
  const outcome = payoffOutcome(shown, cur);
  // 409 DEBT_NOT_ACTIVE: a dívida foi quitada/arquivada; não adianta tentar de novo, recarrega o detalhe.
  const notActive = res.status === "error" && (res.error?.status === 409 || res.error?.code === "DEBT_NOT_ACTIVE");
  useEffect(() => { if (notActive) notifyDebtChanged(organizationId, debt.id); }, [notActive, organizationId, debt.id]);
  const tone = outcome?.kind === "never_ends" || outcome?.kind === "exceeds_horizon" ? { color: T.amberInk, background: T.amberLight } : { color: T.ink, background: T.bg };
  return (
    <div data-spec="OD-payoff" style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      <label style={{ ...TYPE.link, color: T.ink, display: "flex", flexDirection: "column", gap: SPACE[6] }}>
        Pagando por mês
        <input aria-label="Pagando por mês" inputMode="decimal" value={text} placeholder={moneyInputPlaceholder(cur)}
          onChange={(e) => setText(e.target.value)} onBlur={(e) => setText(reformatMoneyInputOnBlur(e.target.value, cur))}
          style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), boxSizing: "border-box", width: "100%", height: isMobile ? CONTROL_H.xl : CONTROL_H.lg, padding: `0 ${SPACE[12]}px`, borderRadius: RADIUS.control, border: `1px solid ${T.border}`, background: T.surface, color: T.ink }} />
      </label>
      {!valid ? <span style={{ ...TYPE.support, color: T.inkGhost }}>Digite quanto pretende pagar por mês para ver em quanto tempo a dívida acaba.</span> : null}
      {valid && res.status === "error" && notActive ? <span role="alert" style={{ ...TYPE.support, color: T.inkLight }}>{errorMessage(res.error.cause ?? res.error).text}</span> : null}
      {valid && res.status === "error" && !notActive ? <BlockError text="Não foi possível calcular agora." onRetry={res.retry} /> : null}
      {valid && (res.status === "loading" || res.status === "idle") ? <span role="status" style={{ ...TYPE.support, color: T.inkLight }}>Calculando…</span> : null}
      {valid && outcome ? (
        <div role="status" data-spec={`OD-payoff-${outcome.kind}`} style={{ ...tone, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[4] }}>
          <span style={{ ...TYPE.rowName }}>{outcome.headline}</span>
          {outcome.detail ? <span style={{ ...TYPE.support }}>{outcome.detail}</span> : null}
          {outcome.rows.length ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {outcome.rows.map((r, i) => <Row key={r.key} first={i === 0} label={r.label} value={r.value} strong={r.key !== "months" && r.key !== "payoff_date"} />)}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Aba Resumo do cheque especial: “sem pagar nada” em 3, 6 e 12 meses (legenda data · valor), o plano “pagando X por mês”,
 * o aviso do limite legal (só com `rate_above_legal_cap`) e a nota de escopo. Declarado: só o que se sabe, sem juros.
 */
export function OverdraftSummary({ organizationId, debt, isMobile = false, thirdPerson = false }) {
  const cur = debt.currency;
  if (isClosedOverdraft(debt)) {
    return (
      <Card data-spec="OD-summary-closed" style={{ padding: cardPad(isMobile), borderRadius: RADIUS.card }}>
        <span style={{ ...TYPE.support, color: T.inkLight }}>{CLOSED_NOTE[debt.status === "archived" ? "archived" : "settled"]}</span>
      </Card>
    );
  }
  const block = debt.revolving ?? null;
  if (!block && debt.amortization !== "declared") return null;
  if (!block && isDeclaredOutsideBrazil(debt)) return null;
  if (!block) {
    return (
      <Card data-spec="OD-summary-declared" style={{ padding: cardPad(isMobile), borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Sem a taxa, sem os juros</h3>
        <span style={{ ...TYPE.support, color: T.inkLight }}>{thirdPerson ? "O cálculo de juros, de quanto a dívida cresce sem pagar e do plano de pagamento precisa da taxa mensal." : "Com os juros ao mês, o Fincla mostra quanto a dívida cresce sem pagar e em quanto tempo ela acaba pagando um valor por mês."}</span>
      </Card>
    );
  }
  const rows = ifNoPaymentRows(block, cur);
  const paid = paidSinceRows(block, cur);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[14] }}>
      {block.rate_above_legal_cap ? (
        <div data-spec="OD-legal-cap" role="note" style={{ background: T.amberLight, color: T.amberInk, borderRadius: RADIUS.panel, padding: `${SPACE[10]}px ${SPACE[14]}px`, ...TYPE.support }}>{LEGAL_CAP_TEXT}</div>
      ) : null}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 1fr)", gap: isMobile ? SPACE[12] : SPACE[14], alignItems: "start" }}>
        <Card data-spec="OD-if-no-payment" style={{ padding: cardPad(isMobile), borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: SPACE[8] }}>
          <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Sem pagar nada</h3>
          <span style={{ ...TYPE.support, color: T.inkLight }}>Se você não pagar mais nada, a dívida chega a:</span>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {rows.length ? rows.map((r, i) => <Row key={r.key} first={i === 0} label={`${r.label} · ${r.date}`} value={r.value} strong />) : <Row first label="Sem projeção agora" value={ABSENT} />}
          </div>
          {paid.length ? (
            <div data-spec="OD-paid" style={{ display: "flex", flexDirection: "column", paddingTop: SPACE[6] }}>
              <span style={{ ...TYPE.support, color: T.inkLight }}>{`Já pago desde ${fmtDate(block.anchor?.date)}`}</span>
              {paid.map((r, i) => <Row key={r.key} first={i === 0} label={r.label} value={r.value} />)}
            </div>
          ) : null}
        </Card>
        <Card data-spec="OD-plan" style={{ padding: cardPad(isMobile), borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: SPACE[10] }}>
          <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Quanto pagar por mês</h3>
          <RevolvingPayoffField organizationId={organizationId} debt={debt} isMobile={isMobile} />
        </Card>
      </div>
      <span data-spec="OD-scope" style={{ ...TYPE.support, color: T.inkGhost }}>{SCOPE_NOTE}</span>
    </div>
  );
}
