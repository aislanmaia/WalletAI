import React from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SPACE, T, CONTROL_H, RADIUS } from "../../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../../typography.js";
import { SectionError } from "../../cardHome/HubTile.jsx";
import { ABSENT, fmtDate, fmtEstimatedRate, fmtMoney, fmtPercent, ordinal, productTypeLabel, remainingTotalText } from "../model/debtFormat.js";
import { NO_RATE_FOUND, adoptionStopText, hasBalance, moneyWire, paymentKindOf, quickTotals, readMoney } from "./createModel.js";
import { GraceRateLines } from "./GraceRateLines.jsx";
import { InfoBox } from "./fields.jsx";

const CALCULATING = "Calculando…";
const mobilePanelStyle = {
  background: T.surface,
  border: `1px solid ${T.border}`,
  borderRadius: RADIUS.panel,
  padding: `${SPACE[4]}px ${SPACE[16]}px`,
  display: "flex",
  flexDirection: "column",
};

function Row({ label, value, onPress, dataSpec, strong = false, divider = false, isMobile = false }) {
  const body = (
    <>
      <span style={{ ...TYPE.rowText, color: T.inkLight, minWidth: 0 }}>{label}</span>
      <span style={{ ...(strong ? MONEY_SIZES.row : TYPE.rowName), color: T.ink, textAlign: "right", minWidth: 0, whiteSpace: "nowrap", flex: "none" }}>{value}</span>
    </>
  );
  const style = {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: SPACE[12],
    width: "100%",
    padding: isMobile ? `${SPACE[10]}px 0` : `${SPACE[8]}px 0`,
    border: 0,
    ...(isMobile ? { borderTop: divider ? `1px solid ${T.grayLight}` : "none" } : null),
    background: "transparent",
    textAlign: "left",
  };
  return onPress ? <button type="button" data-spec={dataSpec} onClick={onPress} style={{ ...style, cursor: "pointer" }}>{body}</button> : <div data-spec={dataSpec} style={style}>{body}</div>;
}

/**
 * CR7 (sem saldo) e CR8/CR9 (com saldo, “Usar essa taxa”): a revisão. Cada linha leva ao passo dela. Os números vêm do
 * E3 como ele devolve (R-G1: ausência é “—”); a oferta de taxa é a de `implied_rate_offer` e “Usar essa taxa” só liga
 * `use_implied_rate` (P6: vem desligada).
 */
export function QuickReview({ state, preview, accountName, candidate, isMobile, onGoTo, onUseRate, onDropRate, currency }) {
  const withBalance = hasBalance(state);
  const data = preview.status === "ready" ? preview.data : null;
  const loading = preview.status === "loading" || preview.status === "idle";
  const offer = data?.implied_rate_offer ?? null;
  const accepted = Boolean(state.useImpliedRate) && offer;
  const local = quickTotals({ ...state, currency });
  const installmentLine = local ? `${local.count} × ${fmtMoney(local.installment, currency)} · próxima ${fmtDate(state.nextDue)}` : ABSENT;
  const typeLabel = productTypeLabel(state.type);
  const name = state.name.trim();
  const who = state.counterparty.trim();
  const settle = state.settlementMode === "confirm" ? "confirmo cada pagamento" : "baixa sozinha";
  const accountLine = paymentKindOf(state) === "payroll" ? `Descontada no salário · ${accountName ?? ABSENT}` : `${accountName ?? ABSENT} · ${settle}`;
  const calc = (value) => (loading ? CALCULATING : value);

  const remaining = data?.remaining ?? null;
  const totalNow = accepted ? fmtMoney(offer.if_accepted.remaining_total, currency) : remaining ? remainingTotalText({ ...remaining, currency, calculation: data.calculation }) : ABSENT;
  const typed = withBalance ? readMoney(state.balanceText, currency) : null;
  const lent = remaining?.principal_outstanding
    ? fmtMoney(remaining.principal_outstanding, currency)
    : typed?.status === "ok" ? fmtMoney(moneyWire(typed.value, currency), currency) : ABSENT;
  const interest = accepted ? fmtMoney(offer.if_accepted.future_interest, currency) : ABSENT;
  const interestLabel = isMobile ? "Juros a correr" : "Juros que ainda vão correr";
  const lentLabel = isMobile ? "Falta do emprestado" : "Falta do valor emprestado";

  const topSpec = [];
  if (isMobile) {
    topSpec.push({ key: "debt", dataSpec: "CR7", label: "Dívida", value: name, onPress: () => onGoTo("name") });
    if (who) topSpec.push({ key: "who", label: "Com quem", value: who, onPress: () => onGoTo("name") });
  } else {
    topSpec.push({ key: "debt", dataSpec: "CR7", label: "Dívida", value: who ? `${name} · ${who}` : name, onPress: () => onGoTo("name") });
  }
  if (withBalance) topSpec.push({ key: "bal", dataSpec: "CR8", label: `Saldo em ${fmtDate(state.balanceDate)}`, value: lent, onPress: () => onGoTo("balance"), strong: true });
  else if (!isMobile) topSpec.push({ key: "type", label: "Tipo", value: typeLabel, onPress: () => onGoTo("type") });
  if (isMobile) {
    topSpec.push({ key: "inst", label: "Parcelas", value: local ? `${local.count} × ${fmtMoney(local.installment, currency)}` : ABSENT, onPress: () => onGoTo("installments") });
    topSpec.push({ key: "next", label: "Próxima", value: fmtDate(state.nextDue), onPress: () => onGoTo("installments") });
  } else {
    topSpec.push({ key: "inst", label: "Parcelas", value: installmentLine, onPress: () => onGoTo("installments") });
  }

  const offerBox = withBalance && data && !accepted ? (
    offer ? (
      <div data-spec="CR8-offer" style={{ background: T.blueLight, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[6], alignItems: "flex-start" }}>
        <span style={{ ...TYPE.drawerSubtitle, color: T.blueDeep }}>{`Pelos números, a taxa é ${fmtEstimatedRate(offer.rate)} ao mês${offer.rate_annual ? ` (${fmtPercent(offer.rate_annual, 2)}% ao ano)` : ""}`}</span>
        <span style={{ ...TYPE.support, color: T.blueDeep }}>Taxa estimada pelo Fincla. Com ela, os juros aparecem; sem ela, ficam “—”.</span>
        <Btn variant="outGray" size="lg" style={{ color: T.blueDeep }} onClick={onUseRate}>Usar essa taxa</Btn>
      </div>
    ) : <InfoBox dataSpec="CR7-norate">{NO_RATE_FOUND}</InfoBox>
  ) : null;

  const acceptedBand = accepted ? (
    <div data-spec="CR9" style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      <div style={{ background: T.blueLight, borderRadius: RADIUS.panel, padding: `${SPACE[8]}px ${SPACE[14]}px`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8] }}>
        <span style={{ ...TYPE.rowText, color: T.blueDeep }}>{`Usando a taxa estimada de ${fmtPercent(offer.rate, 2)}% ao mês`}</span>
        <button type="button" onClick={onDropRate} style={{ ...TYPE.link, color: T.blue, border: 0, background: "transparent", cursor: "pointer", minHeight: CONTROL_H.md }}>Não usar ›</button>
      </div>
    </div>
  ) : null;

  const divergentLast = accepted && offer.if_accepted.last_installment && offer.if_accepted.installment && offer.if_accepted.last_installment.amount !== offer.if_accepted.installment.amount && remaining?.count > 1;
  const bottomSpec = [
    { key: "total", label: "Total a pagar", value: calc(totalNow), strong: true },
    ...(withBalance ? [{ key: "lent", label: lentLabel, value: calc(lent), strong: true }] : []),
    { key: "int", label: withBalance ? interestLabel : isMobile ? "Juros" : "Juros e quanto falta do emprestado", value: withBalance || !isMobile ? calc(interest) : ABSENT, strong: true },
    ...(divergentLast && isMobile ? [{ key: "last", label: `Última (${ordinal(remaining.count)})`, value: fmtMoney(offer.if_accepted.last_installment, currency) }] : []),
    { key: "acct", label: "Sai de", value: accountLine, onPress: () => onGoTo("account") },
    ...(candidate ? [{ key: "adopt", label: isMobile ? "Recorrência para em" : "Recorrência", value: isMobile ? fmtDate(candidate.stops_on) : adoptionStopText(candidate, state.nextDue), onPress: () => onGoTo("adoption") }] : []),
  ];

  const renderRow = (r, idx) => <Row key={r.key} dataSpec={r.dataSpec} label={r.label} value={r.value} onPress={r.onPress} strong={r.strong} isMobile={isMobile} divider={idx > 0} />;
  const topRows = topSpec.map(renderRow);
  const bottomRows = bottomSpec.map(renderRow);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[4] }}>
      {isMobile ? <div style={mobilePanelStyle}>{topRows}</div> : topRows}
      {acceptedBand}
      {offerBox}
      {data ? <GraceRateLines source={data} currency={currency} isMobile={isMobile} /> : null}
      {isMobile ? <div style={mobilePanelStyle}>{bottomRows}</div> : (
        <>
          <Row label="Total a pagar" value={calc(totalNow)} strong />
          {withBalance ? <Row label={lentLabel} value={calc(lent)} strong /> : null}
          <Row label={withBalance ? interestLabel : "Juros e quanto falta do emprestado"} value={calc(interest)} strong />
          {divergentLast ? (
            <span style={{ ...TYPE.support, color: T.inkGhost }}>{`${remaining.count - 1} × ${fmtMoney(offer.if_accepted.installment, currency)} e a ${ordinal(remaining.count)} de ${fmtMoney(offer.if_accepted.last_installment, currency)}: os centavos que sobram do arredondamento caem na última, como no contrato.`}</span>
          ) : null}
          <Row label="Sai de" value={accountLine} onPress={() => onGoTo("account")} />
          {candidate ? <Row label="Recorrência" value={adoptionStopText(candidate, state.nextDue)} onPress={() => onGoTo("adoption")} /> : null}
        </>
      )}
      {preview.status === "error" ? <SectionError message="Não foi possível calcular agora." onRetry={preview.retry} compact /> : null}
      {!withBalance ? <span style={{ ...TYPE.support, color: T.inkGhost }}>{isMobile ? "Sem saldo, a taxa fica para depois, no detalhe da dívida." : "Sem saldo, não dá para saber a taxa. Dá para completar depois, no detalhe da dívida."}</span> : null}
    </div>
  );
}
