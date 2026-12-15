import React, { useState } from "react";

import { Btn, Card } from "../../../components/primitives.jsx";
import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { BAR_H, CARD_PAD, OPACITY, PILL_PAD, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { ABSENT, fmtDate, fmtMoney, fmtDayMonth, fmtMonthYear, fmtPercent, fmtRate, isCalculationUnavailable, ordinal } from "../model/debtFormat.js";
import { installmentStatusLabel, installmentStatusTone, paidBeforeGroupText } from "../model/installmentStatus.js";
import { warningText } from "../model/debtMessages.js";
import { GraceRateLines } from "../create/GraceRateLines.jsx";
import { ConfirmPendingBanner } from "../shared/ConfirmPendingBanner.jsx";
import { DebtBalanceChart } from "../shared/DebtBalanceChart.jsx";
import {
  collapseRows, completenessItems, contractSentence, detailMode, groupRowText, impliedOfferText, lastInstallmentWarning,
  paidAndRemaining, pendingInstallments, rowCells, settlementNote, summaryRowText, termsFields, zeroesOn,
} from "./debtDetailModel.js";
import { historyItems, inviteBalance, reversedLabel } from "./debtHistoryModel.js";

const amber = { background: T.amberLight, color: T.amberInk, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[16]}px` };
const linkBtn = { ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left" };
const kpi = { ...TYPE.kpiLabel, color: T.inkLight, margin: 0 };

export function BlockError({ text, onRetry }) {
  return (
    <div role="status" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], ...TYPE.support, color: T.inkMid }}>
      <span>{text}</span>
      {onRetry ? <Btn variant="outGray" small onClick={onRetry}>Tentar de novo</Btn> : null}
    </div>
  );
}

const num = (m) => Number(m?.amount ?? 0);
const cardStyle = (isMobile, extra = null) => ({
  padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop,
  borderRadius: RADIUS.card,
  display: "flex",
  flexDirection: "column",
  ...extra,
});

function SplitLegendRow({ color, forecast = false, border = false, label, value }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], ...TYPE.support, color: T.ink }}>
      <span aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, background: color, flex: "none", opacity: forecast ? OPACITY.forecast : 1, ...(border ? { border: `1px solid ${T.border}`, boxSizing: "border-box" } : null) }} />
      <span style={{ color: T.inkLight }}>{label}</span>
      <span style={{ ...MONEY_SIZES.row, color: T.ink, marginLeft: "auto", whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------- Resumo

/** Faixa de “a confirmar” (D15/D16) e convite pós-extra (D14), no topo do Resumo. */
export function PendingStrips({ debt, events = null, onAction, onOpenParcelas, pending = false, isMobile, readOnly = false }) {
  // Só leitura: os avisos pedem ação do dono (confirmar, informar saldo) e não aparecem para o consultor.
  if (readOnly) return null;
  const apps = debt.pending_confirmations?.prepayment_applications ?? [];
  const re = pendingInstallments(debt);
  const invite = events?.status === "ready" && inviteBalance(events.items);
  return (
    <>
      {apps.map((a) => (
        <div key={a.movement_id} data-spec="D15">
          <div data-spec="A14"><ConfirmPendingBanner kind="prepayment" application={a} currentInstallment={debt.installment_amount} nextDueDate={debt.next_installment?.due_date} currency={debt.currency} pending={pending} onResolve={(choice, application) => onAction?.("confirmApplication", { choice, application })} /></div>
        </div>
      ))}
      {re.count ? (
        <div data-spec="D16"><ConfirmPendingBanner kind="reopened" count={re.count} total={re.total} currency={debt.currency} pending={pending} onResolve={onOpenParcelas} /></div>
      ) : null}
      {invite ? (
        <div data-spec="D14" style={{ background: T.blueLight, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[16]}px`, display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "flex-start" : "center", justifyContent: "space-between", gap: SPACE[10] }}>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2] }}>
            <span style={{ ...TYPE.rowName, color: T.ink }}>Confira no app do banco quanto ficou devendo e anote aqui.</span>
            <span style={{ ...TYPE.support, color: T.inkLight }}>O Fincla nunca corrige o saldo sozinho.</span>
          </div>
          <Btn variant="outGray" small onClick={() => onAction?.("observedBalance")}>Informar saldo do banco</Btn>
        </div>
      ) : null}
    </>
  );
}

export function SummaryTab({ debt, schedule, events = null, today, isMobile, onAction, onOpenParcelas, pending, onAcceptRate, readOnly = false, thirdPerson = false }) {
  const mode = detailMode(debt);
  const cur = debt.currency;
  const sched = schedule;
  const split = debt.position?.next_installment_split;
  const next = debt.next_installment;
  const pr = paidAndRemaining(debt, { thirdPerson });
  const unavailable = mode === "unavailable";
  const offerText = impliedOfferText(debt.implied_rate_offer);
  const hasPast = (sched?.balance_series ?? []).filter((p) => String(p.date).slice(0, 10) <= today).length >= 2;
  const iAmt = split ? num(split.interest) : 0;
  const pAmt = split ? num(split.principal) : 0;
  const iPct = iAmt + pAmt > 0 ? (iAmt / (iAmt + pAmt)) * 100 : 50;
  const prTotal = (pr.paid ?? 0) + (pr.remaining ?? 0);
  const prPct = prTotal > 0 ? ((pr.paid ?? 0) / prTotal) * 100 : 0;

  const nextInstallmentCard = (
    <Card data-spec={mode === "declared" ? "D65" : "D12"} style={cardStyle(isMobile, { gap: SPACE[10] })}>
      {isMobile ? (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[8] }}>
          <h3 style={{ ...TYPE.cardTitleMobile, margin: 0, color: T.ink }}>{next ? `Próxima · ${ordinal(next.number)} · ${fmtDayMonth(next.due_date)}` : "Próxima parcela"}</h3>
          <span style={{ ...TYPE.cardTitleMobile, color: T.ink, whiteSpace: "nowrap" }}>{next ? fmtMoney(next.amount, cur) : ABSENT}</span>
        </div>
      ) : (
        <>
          <h3 style={kpi}>{next ? `Próxima parcela · ${ordinal(next.number)} · ${fmtDayMonth(next.due_date)}` : "Próxima parcela"}</h3>
          <span style={{ ...MONEY_SIZES.metric, color: T.ink }}>{next ? fmtMoney(next.amount, cur) : ABSENT}</span>
        </>
      )}
      {split && !unavailable ? (
        <>
          <div role="img" aria-label="Juros e abatimento da próxima parcela" style={{ display: "flex", height: BAR_H.split, gap: SPACE[2], borderRadius: RADIUS.pill, overflow: "hidden" }}>
            {iAmt > 0 ? <span style={{ width: `${iPct.toFixed(2)}%`, background: T.amber }} /> : null}
            {pAmt > 0 ? <span style={{ flex: 1, background: T.blue }} /> : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
            <SplitLegendRow color={T.amber} label="Juros" value={fmtMoney(split.interest, cur)} />
            <SplitLegendRow color={T.blue} label="Abate a dívida" value={fmtMoney(split.principal, cur)} />
          </div>
        </>
      ) : (
        <>
          <div aria-hidden="true" style={{ height: BAR_H.split, background: T.grayLight, borderRadius: RADIUS.pill }} />
          {mode === "declared" ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
                <SplitLegendRow color={T.amber} forecast label="Juros" value={ABSENT} />
                <SplitLegendRow color={T.blue} forecast label="Abate a dívida" value={ABSENT} />
              </div>
              <span style={{ ...TYPE.support, color: T.inkLight }}>Sem a taxa, a barra fica cinza: o Fincla não chuta a divisão.</span>
            </>
          ) : (
            <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Juros {ABSENT} · Abate a dívida {ABSENT}</span>
          )}
        </>
      )}
      {mode === "declared" || isMobile ? null : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{settlementNote(debt, { thirdPerson })}</span>}
    </Card>
  );

  const paidRemainingCard = mode === "calculated" && pr.sentence ? (
    <Card data-spec="D13" style={cardStyle(isMobile, { gap: isMobile ? SPACE[8] : SPACE[10] })}>
      {isMobile ? (
        <>
          <h3 style={{ ...TYPE.cardTitleMobile, margin: 0, color: T.ink }}>Pagas e restantes</h3>
          <span style={{ ...TYPE.support, color: T.inkLight }}>{pr.sentenceMobile}</span>
        </>
      ) : (
        <>
          <h3 style={kpi}>Pagas e restantes</h3>
          <div role="img" aria-label="Parcelas pagas e restantes" style={{ display: "flex", height: BAR_H.split, gap: SPACE[2], borderRadius: RADIUS.pill, overflow: "hidden" }}>
            {pr.paid > 0 ? <span style={{ width: `${prPct.toFixed(2)}%`, background: T.green }} /> : null}
            {pr.remaining > 0 ? <span style={{ flex: 1, background: T.grayLight }} /> : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
            <SplitLegendRow color={T.green} label="Pagas" value={`${pr.paid} ${pr.paid === 1 ? "parcela" : "parcelas"}${pr.pct != null ? ` · ${pr.pct}%` : ""}`} />
            <SplitLegendRow color={T.grayLight} border label="Restantes" value={`${pr.remaining} ${pr.remaining === 1 ? "parcela" : "parcelas"}`} />
          </div>
          <span style={{ ...TYPE.support, color: T.inkLight }}>{pr.sentence}</span>
        </>
      )}
    </Card>
  ) : null;

  const chartCard = (
    <Card data-spec="D11" style={cardStyle(isMobile, { gap: SPACE[10] })}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[8] }}>
        <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>{isMobile ? "Quanto falta do emprestado" : "Quanto falta do valor emprestado"}</h3>
        {zeroesOn(sched) && !unavailable ? <span style={{ ...TYPE.support, color: T.inkLight }}>{isMobile ? `zera em ${fmtMonthYear(sched.balance_series.at(-1).date).replace(/\/20/, "/")}` : `zera em ${zeroesOn(sched)}`}</span> : null}
      </div>
      {schedule == null ? <SkelBlock height={isMobile ? SIZE.debtChart.hMobile : SIZE.debtChart.h} /> : unavailable || !(sched.balance_series?.length) ? (
        <span style={{ ...TYPE.support, color: T.inkLight }}>Sem a conta refeita, o Fincla não desenha a curva.</span>
      ) : (
        <DebtBalanceChart currency={cur} isMobile={isMobile}
          series={[{ label: "já passou", color: T.blue, points: sched.balance_series, forecastFrom: today }]}
          today={{ date: today, value: debt.principal_outstanding, label: `hoje · ${fmtMoney(debt.principal_outstanding, cur)}` }}
          legendPosition={isMobile ? "bottom" : "top"}
          legend={isMobile ? [] : hasPast ? [{ label: "já passou", color: T.blue }, { label: "previsto pelo contrato", color: T.blue, forecast: true }] : [{ label: "previsto pelo contrato", color: T.blue, forecast: true }]}
          footer={isMobile ? <span style={{ ...TYPE.support, color: T.inkLight }}>{"Hoje: "}<strong style={{ ...TYPE.supportStrong, color: T.ink }}>{fmtMoney(debt.principal_outstanding, cur)}</strong>{" · tom claro = previsto"}</span> : null}
          ariaLabel={`Quanto falta do valor emprestado: hoje ${fmtMoney(debt.principal_outstanding, cur)}, zera em ${zeroesOn(sched)}`} />
      )}
    </Card>
  );

  const offerBanner = offerText && !readOnly ? (
    <div data-spec="D68" style={{ background: T.blueLight, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[16]}px`, display: "flex", flexDirection: "column", gap: SPACE[6], alignItems: "flex-start" }}>
      <span style={{ ...TYPE.rowName, color: T.ink }}>{offerText}</span>
      <span style={{ ...TYPE.support, color: T.inkLight }}>Taxa estimada pelo Fincla, para calcular os juros de cada parcela e simular. Se o contrato disser outra, use “Completar termos”.</span>
      <Btn variant="blue" small onClick={onAcceptRate}>Usar essa taxa</Btn>
    </div>
  ) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
      <PendingStrips debt={debt} events={events} onAction={onAction} onOpenParcelas={onOpenParcelas} pending={pending} isMobile={isMobile} readOnly={readOnly} />
      {mode === "declared" ? (
        isMobile ? (
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
            {debt.terms_completeness ? <DeclaredCard debt={debt} isMobile={isMobile} onAction={onAction} readOnly={readOnly} /> : null}
            {offerBanner}
            {nextInstallmentCard}
          </div>
        ) : (
          <>
            {offerBanner}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", gap: SPACE[14], alignItems: "start" }}>
              {debt.terms_completeness ? <DeclaredCard debt={debt} isMobile={false} onAction={onAction} readOnly={readOnly} /> : <div />}
              <div style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }}>
                {nextInstallmentCard}
              </div>
            </div>
          </>
        )
      ) : (
        <>
          {offerBanner}
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1.6fr) minmax(0, 1fr)", gap: isMobile ? SPACE[12] : SPACE[14], alignItems: "start" }}>
            {chartCard}
            <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[14] }}>
              {nextInstallmentCard}
              {paidRemainingCard}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function DeclaredCard({ debt, isMobile, onAction, readOnly = false }) {
  const c = completenessItems(debt);
  if (!c) return null;
  return (
    <Card data-spec="D64" style={cardStyle(isMobile, { gap: SPACE[10] })}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[8] }}>
        <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>{isMobile ? "Falta pouco para ver os juros" : "Falta pouco para o Fincla ver os juros"}</h3>
        {isMobile ? null : <span style={{ ...TYPE.support, color: T.inkLight }}>{c.informed} de {c.total} informados</span>}
      </div>
      <span style={{ ...TYPE.support, color: T.inkLight }}>{isMobile ? "Com a taxa e o sistema, o Fincla separa juros de abatimento e libera o simulador." : "Hoje o Fincla sabe a parcela e quantas faltam. Com a taxa e o sistema, ele separa juros de abatimento, estima quanto custa quitar hoje e libera o simulador."}</span>
      {isMobile ? null : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
          {c.items.map((i, idx) => (
            <li key={i.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: idx === 0 ? "none" : `1px solid ${T.grayLight}`, ...TYPE.rowText, color: T.inkLight }}>
              <span>{i.label}{i.value ? ` ${i.value}` : ` ${ABSENT}`}</span>
              <span style={{ ...TYPE.stateTag, color: i.informed ? T.greenDeep : T.inkMid, background: i.informed ? T.greenLight : T.grayLight, padding: PILL_PAD, borderRadius: RADIUS.pill }}>{i.informed ? "informado" : "falta"}</span>
            </li>
          ))}
        </ul>
      )}
      {readOnly ? null : (
      <div style={{ display: "flex", gap: SPACE[8], flexWrap: "wrap" }}>
        <Btn variant="dark" size={isMobile ? "lg" : undefined} small={!isMobile} full={isMobile} onClick={() => onAction?.("completeTerms")}>Completar termos</Btn>
        {isMobile ? null : <Btn variant="outGray" small onClick={() => onAction?.("payoffQuote")}>Anotar valor para quitar</Btn>}
      </div>
      )}
      {isMobile || readOnly ? null : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Não tem o contrato à mão? Anote só o valor para quitar que o banco passar: com ele e as parcelas, o Fincla descobre a taxa.</span>}
    </Card>
  );
}

// ---------------------------------------------------------------- Parcelas

const COLS = ["Nº", "Vencimento", "Juros", "Abate a dívida", "Tarifas", "Parcela", "Situação", "Valor pago"];
const DECLARED_COLS = ["Nº", "Vencimento", "Juros", "Abate a dívida", "Parcela", "Situação"];

function StatusTag({ row, today, isNext }) {
  const text = installmentStatusLabel(row, { today, isNext });
  const tone = installmentStatusTone(row.status);
  return text ? (
    <span style={{ ...TYPE.stateTag, color: tone.color, background: tone.background, ...(row.status === "paid_before_fincla" ? { border: `1px solid ${T.border}` } : null), padding: PILL_PAD, borderRadius: RADIUS.pill, whiteSpace: "nowrap" }}>
      {text}
    </span>
  ) : null;
}

export function ParcelasTab({ debt, schedule, today, isMobile, onAction, onOpenTransaction, onRetry, error, mode, readOnly = false }) {
  const [expanded, setExpanded] = useState(false);
  if (error) return <BlockError text="Não foi possível carregar as parcelas." onRetry={onRetry} />;
  if (schedule == null) return <div style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>{Array.from({ length: 6 }, (_, i) => <SkelText key={i} sample="13ª 10/12/2026 R$ 1.873,47 prevista" />)}</div>;
  const declared = mode === "declared";
  const unavailable = mode === "unavailable";
  const cur = debt.currency;
  const warn = lastInstallmentWarning(schedule.warnings);
  const { items } = collapseRows(schedule, { expanded, settledOn: debt.settlement?.settled_on ?? debt.settled_on, mobile: isMobile, lastDiverges: Boolean(warn) });
  const warnText = warn ? warningText(warn, { currency: cur }) : null;
  const sum = summaryRowText(schedule.summary_row, cur);
  const re = pendingInstallments(debt);
  const cols = declared ? DECLARED_COLS : COLS;
  const rightCols = declared ? new Set([2, 3, 4]) : new Set([2, 3, 4, 5, 7]);
  const settledLine = (it) => `${it.count} quitadas juntas em ${fmtDate(it.settledOn)}`;
  const tdBase = { ...TYPE.rowText, color: T.ink, padding: `${SPACE[12]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.grayLight}`, verticalAlign: "middle" };
  const moneyTd = (right = true) => ({ ...tdBase, ...MONEY_SIZES.row, color: T.ink, ...(right ? { textAlign: "right", whiteSpace: "nowrap" } : null) });
  const cellsOf = (row) => {
    const c = rowCells(row, cur);
    return declared ? [c.number, c.due, ABSENT, ABSENT, c.payment] : [c.number, c.due, c.interest, c.principal, c.fees, c.payment];
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
      {re.count && !readOnly ? <div data-spec="D16"><ConfirmPendingBanner kind="reopened" count={re.count} total={re.total} currency={cur} onResolve={() => document.querySelector('[data-status="to_confirm"]')?.scrollIntoView?.()} /></div> : null}
      {warnText ? <div data-spec="D27" style={{ ...TYPE.rowText, ...amber }}>{warnText}</div> : null}
      {!isMobile ? (
        <div data-spec="D20" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[8], ...TYPE.rowMeta, color: T.inkGhost }}>
          <span>Situação:</span>
          {["projected", "due", "paid", "partially_paid", "overdue", "paid_before_fincla"].map((s) => <StatusTag key={s} row={{ status: s }} today={today} />)}
          {debt.settlement_mode === "confirm" ? null : <span>· “a pagar” só existe no modo “confirmo cada pagamento”; esta dívida baixa sozinha no vencimento.</span>}
        </div>
      ) : null}
      {unavailable ? <span data-spec="D78" style={{ ...TYPE.support, color: T.inkLight }}>Juros, abatimento e saldo ficam “—” até a conta ser refeita.</span> : null}
      {declared && isMobile ? <span style={{ ...TYPE.support, color: T.inkLight }}>Juros e abatimento ficam em “—” até a taxa entrar. {readOnly ? null : <button type="button" style={linkBtn} onClick={() => onAction?.("completeTerms")}>Completar termos ›</button>}</span> : null}
      {isMobile ? (
        <MobileRows debt={debt} items={items} cur={cur} today={today} sum={sum} declared={declared} onOpenTransaction={onOpenTransaction} onToggle={() => setExpanded((v) => !v)} expanded={expanded} onAction={onAction} readOnly={readOnly} />
      ) : (
        <Card style={{ padding: `${SPACE[14]}px ${SPACE[10]}px`, borderRadius: RADIUS.card, overflowX: "auto" }}>
          <table data-spec={declared ? "D66" : undefined} aria-label={`Parcelas de ${debt.name}`} style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr data-spec="D21">
                {cols.map((c, k) => (
                  <th key={c} scope="col" style={{ ...TYPE.tableHead, color: T.inkLight, textAlign: rightCols.has(k) ? "right" : "left", padding: `${SPACE[6]}px ${SPACE[12]}px ${SPACE[10]}px`, whiteSpace: "nowrap" }}>{c}</th>
                ))}
                <th aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => {
                if (it.kind === "group") {
                  const g = groupRowText(it.row);
                  const groupCells = [g.numbers, g.period, ...(declared ? [ABSENT, ABSENT] : [ABSENT, ABSENT, ABSENT]), fmtMoney(it.row.payment, cur)];
                  return (
                    <tr key={`g${i}`} data-spec="D22">
                      {groupCells.map((t, k) => <td key={k} style={k >= 2 ? { ...moneyTd(true), color: T.inkLight } : { ...tdBase, color: T.inkLight }}>{t}</td>)}
                      <td style={tdBase}><StatusTag row={{ status: "paid_before_fincla" }} today={today} /></td>
                      {declared ? null : <td style={{ ...moneyTd(true), color: T.inkLight }}>{ABSENT}</td>}
                      <td style={tdBase} />
                    </tr>
                  );
                }
                if (it.kind === "settled") return <tr key={`s${i}`}><td colSpan={cols.length + 1} style={{ ...TYPE.support, color: T.inkLight, padding: SPACE[12], borderTop: `1px solid ${T.grayLight}` }}>{settledLine(it)}</td></tr>;
                if (it.kind === "collapsed") return <tr key={`c${i}`} data-spec="D25"><td colSpan={cols.length + 1} style={{ padding: `${SPACE[12]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.grayLight}` }}><button type="button" style={linkBtn} onClick={() => setExpanded(true)}>{it.label}</button></td></tr>;
                const row = it.row;
                const paid = row.status === "paid" || row.status === "partially_paid";
                const tx = onOpenTransaction ? row.transactions?.[0] : undefined;
                const c = cellsOf(row);
                return (
                  <tr key={row.seq} data-status={row.status} data-spec={paid ? "D23" : it.isNext ? "D24" : undefined} onClick={paid && tx ? () => onOpenTransaction?.(tx.id) : undefined}
                    style={{ background: it.isNext ? T.bg : "transparent", cursor: paid && tx ? "pointer" : "default" }}>
                    {c.map((t, k) => <td key={k} style={k >= 2 ? { ...moneyTd(true), ...(it.isNext && k === (declared ? 4 : 5) ? TYPE.rowName : null) } : { ...tdBase, ...(it.isNext ? TYPE.rowName : null) }}>{unavailable && (k === 2 || k === 3) ? ABSENT : t}</td>)}
                    <td style={tdBase}><StatusTag row={row} today={today} isNext={it.isNext} /></td>
                    {declared ? null : <td style={moneyTd(true)}>{paid && row.paid_amount ? fmtMoney(row.paid_amount, cur) : ABSENT}</td>}
                    <td style={{ ...tdBase, color: T.inkGhost, whiteSpace: "nowrap" }}>{row.status === "partially_paid" ? <span style={{ display: "inline-flex", gap: SPACE[6] }}><RowActions row={row} isNext={it.isNext} onAction={onAction} readOnly={readOnly} />{tx ? "›" : null}</span> : paid && tx ? "›" : <RowActions row={row} isNext={it.isNext} onAction={onAction} readOnly={readOnly} />}</td>
                  </tr>
                );
              })}
              {sum ? (
                <tr data-spec="D26">
                  <td style={{ ...TYPE.rowName, color: T.ink, padding: `${SPACE[14]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.border}` }}>Faltam</td>
                  <td style={{ ...TYPE.rowMeta, color: T.inkGhost, padding: `${SPACE[14]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.border}` }}>{sum.numbers}</td>
                  <td style={{ ...TYPE.rowName, color: T.ink, padding: `${SPACE[14]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{declared ? ABSENT : sum.interest}</td>
                  <td style={{ ...TYPE.rowName, color: T.ink, padding: `${SPACE[14]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{declared ? ABSENT : sum.principal}</td>
                  {declared ? null : <td style={{ ...TYPE.rowName, color: T.ink, padding: `${SPACE[14]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{sum.fees}</td>}
                  <td style={{ ...TYPE.rowName, color: T.ink, padding: `${SPACE[14]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{sum.payment}</td>
                  <td style={{ borderTop: `1px solid ${T.border}` }} /><td style={{ borderTop: `1px solid ${T.border}` }} />{declared ? null : <td style={{ borderTop: `1px solid ${T.border}` }} />}
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      )}
      {expanded ? <button type="button" style={linkBtn} onClick={() => setExpanded(false)}>Mostrar menos</button> : null}
    </div>
  );
}

const MARKABLE = new Set(["due", "overdue", "partially_paid"]);

/** Ações da linha: “a confirmar” → “Já paguei ›” (B6.7) + “Não paguei” (E18, Q10); em aberto → “Marcar como paga”. */
function RowActions({ row, isNext, onAction, readOnly = false }) {
  if (readOnly) return null;
  if (row.status === "to_confirm") {
    return (
      <span style={{ display: "inline-flex", gap: SPACE[6] }}>
        <button type="button" style={linkBtn} onClick={(e) => { e.stopPropagation(); onAction?.("markPaid", { installment: row }); }}>Já paguei ›</button>
        <Btn variant="ghost" small onClick={(e) => { e.stopPropagation(); onAction?.("notPaid", { installment: row }); }}>Não paguei</Btn>
      </span>
    );
  }
  if (MARKABLE.has(row.status) || (isNext && row.status === "projected")) {
    return <button type="button" style={linkBtn} onClick={(e) => { e.stopPropagation(); onAction?.("markPaid", { installment: row }); }}>Marcar como paga</button>;
  }
  return null;
}

function MobileRows({ debt, items, cur, today, sum, declared, onOpenTransaction, onToggle, expanded, onAction, readOnly = false }) {
  const open = items.filter((i) => i.kind === "row" && !["paid", "partially_paid"].includes(i.row.status));
  const paid = items.filter((i) => i.kind === "row" && ["paid", "partially_paid"].includes(i.row.status)).reverse();
  const group = items.find((i) => i.kind === "group");
  const collapsed = items.find((i) => i.kind === "collapsed");
  const rowCard = (it, idx) => {
    const r = it.row;
    const c = rowCells(r, cur);
    const isPaid = ["paid", "partially_paid"].includes(r.status);
    const tx = onOpenTransaction ? r.transactions?.[0] : undefined;
    // A etiqueta da próxima é só “prevista”; a contagem (“em 5 dias”) vai para a linha de apoio (DetalheCelular 3).
    const nextLabel = it.isNext ? installmentStatusLabel(r, { today, isNext: true }) ?? "" : "";
    const inDays = /^prevista em /.test(nextLabel) ? nextLabel.replace(/^prevista /, "") : "";
    return (
      <div key={r.seq} data-spec={isPaid ? "D23" : "D24"} onClick={isPaid && tx ? () => onOpenTransaction?.(tx.id) : undefined}
        style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `${SPACE[12]}px ${SPACE[14]}px`, borderTop: idx === 0 ? "none" : `1px solid ${T.grayLight}`, background: it.isNext ? T.bg : "transparent" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: SPACE[8] }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6], flexWrap: "wrap", minWidth: 0 }}>
            <span style={{ ...TYPE.rowName, color: T.ink }}>{c.number} · {c.due}</span>
            <StatusTag row={r} today={today} isNext={false} />
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6], flexShrink: 0 }}>
            <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{c.payment}</span>
            {isPaid && tx ? <span style={{ color: T.inkGhost }}>›</span> : null}
          </span>
        </div>
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`${declared ? "juros — · abate —" : `juros ${c.interest} · abate ${c.principal}`}${inDays ? ` · ${inDays}` : ""}`}</span>
        {isPaid && r.status !== "partially_paid" ? null : <RowActions row={r} isNext={it.isNext} onAction={onAction} readOnly={readOnly} />}
      </div>
    );
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }}>
      <section aria-label="Próximas" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: `0 ${SPACE[2]}px` }}>
          <span style={{ ...TYPE.groupLabel, color: T.inkLight }}>Próximas</span>
          <span data-spec="D26" style={{ ...TYPE.rowName, color: T.ink }}>{[debt.installments?.remaining, sum?.payment].filter((x) => x != null && x !== "").join(" · ")}</span>
        </div>
        <div style={{ border: `1px solid ${T.border}`, borderRadius: RADIUS.panel, overflow: "hidden", background: T.surface }}>
          {open.map(rowCard)}
          {collapsed ? <button type="button" onClick={onToggle} style={{ ...linkBtn, width: "100%", minHeight: TOUCH_TARGET, padding: `0 ${SPACE[14]}px`, borderTop: `1px solid ${T.grayLight}`, textAlign: "center" }}>{collapsed.label}</button> : null}
        </div>
      </section>
      {paid.length || group ? (
        <section aria-label="Pagas" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: `0 ${SPACE[2]}px` }}>
            <span style={{ ...TYPE.groupLabel, color: T.inkLight }}>Pagas</span>
            <span style={{ ...TYPE.rowName, color: T.ink }}>{debt.installments?.paid ?? paid.length}</span>
          </div>
          <div style={{ border: `1px solid ${T.border}`, borderRadius: RADIUS.panel, overflow: "hidden", background: T.surface }}>
            {paid.map(rowCard)}
            {group ? <div data-spec="D22" style={{ ...TYPE.rowMeta, color: T.inkGhost, padding: `${SPACE[12]}px ${SPACE[14]}px`, borderTop: paid.length ? `1px solid ${T.grayLight}` : "none" }}>{groupRowText(group.row).numbers} · paga antes do Fincla</div> : null}
          </div>
        </section>
      ) : null}
      {expanded ? null : null}
    </div>
  );
}

// ---------------------------------------------------------------- Termos e histórico

export function TermsTab({ debt, schedule, events, today, onAction, onOpenTransaction, onRetryEvents, isMobile, readOnly = false, thirdPerson = false }) {
  const mode = detailMode(debt);
  const sentence = contractSentence(debt);
  const fields = termsFields(debt);
  const hist = events.status === "ready" ? historyItems(events.items, schedule, debt, { thirdPerson }) : [];
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 1fr)", gap: isMobile ? SPACE[12] : SPACE[14], alignItems: "start" }}>
      <Card style={cardStyle(isMobile, { gap: isMobile ? SPACE[10] : SPACE[12] })}>
        <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Termos</h3>
        <GraceRateLines source={debt} currency={debt.currency} isMobile={isMobile} />
        {sentence ? <span data-spec="D50" style={{ ...(isMobile ? TYPE.rowText : TYPE.lead), lineHeight: TYPE.rowText.lineHeight, color: isMobile ? T.ink : T.inkLight }}>{sentence}</span> : null}
        <div data-spec="D51" style={{ display: "flex", flexDirection: "column" }}>
          {fields.map((f, idx) => (
            <div key={f.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: idx === 0 ? "none" : `1px solid ${T.grayLight}` }}>
              <span style={{ ...TYPE.rowText, color: T.inkLight }}>{f.label}</span>
              <span style={{ display: "inline-flex", justifyContent: "flex-end", flexWrap: "wrap", gap: SPACE[8], alignItems: "center", ...TYPE.rowName, color: T.ink, textAlign: "right" }}>
                {f.value}
                {f.badge ? <span style={{ ...TYPE.stateTag, color: T.greenDeep, background: T.greenLight, padding: PILL_PAD, borderRadius: RADIUS.pill }}>{f.badge}</span> : null}
              </span>
            </div>
          ))}
        </div>
        {debt.terms?.version > 1 ? <span data-spec="D52" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Mudanças de condição criam uma nova versão dos termos; a antiga fica aqui, com a data.</span> : null}
        {debt.status === "archived" || readOnly ? null : <div data-spec="D55"><Btn variant="outGray" small onClick={() => onAction?.("edit")}>Editar dados</Btn></div>}
      </Card>
      <Card style={cardStyle(isMobile, { gap: isMobile ? SPACE[10] : SPACE[12] })}>
        <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Histórico</h3>
        {events.status === "error" ? <BlockError text="Não foi possível carregar o histórico." onRetry={onRetryEvents} /> : events.status !== "ready" ? <SkelText sample="Dívida cadastrada por Ricardo Mendes" /> : (
          <div data-spec="D53" style={{ display: "flex", flexDirection: "column" }}>
            {hist.map((h, idx) => {
              const rowBody = (
                <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2] }}>
                  <span style={{ ...TYPE.rowName, color: h.reversed ? T.inkLight : T.ink, textDecoration: h.reversed ? "line-through" : "none" }}>{h.title}</span>
                  {h.detail ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{h.detail}</span> : null}
                  {h.reversed ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{reversedLabel(h.reversedOn)}</span> : null}
                  {h.transactionId && onOpenTransaction ? <button type="button" style={linkBtn} onClick={() => onOpenTransaction?.(h.transactionId)}>ver transação ›</button> : null}
                  {!readOnly && h.undoSettlement && !h.reversed && debt.status === "settled" ? <button type="button" style={linkBtn} onClick={() => onAction?.("undoSettlement")}>Desfazer quitação</button> : null}
                  {!readOnly && h.movementId && !h.reversed && mode !== "settled" ? <button type="button" style={linkBtn} onClick={() => onAction?.("undoPrepayment", { movementId: h.movementId })}>Desfazer</button> : null}
                </div>
              );
              return isMobile ? (
                <div key={h.key} data-spec={h.reversed ? "D54" : h.undoneSettlement ? "A47" : undefined} style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `${SPACE[10]}px 0`, borderTop: idx === 0 ? "none" : `1px solid ${T.grayLight}` }}>
                  <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{fmtDate(h.date)}</span>
                  {rowBody}
                </div>
              ) : (
                <div key={h.key} data-spec={h.reversed ? "D54" : h.undoneSettlement ? "A47" : undefined} style={{ display: "grid", gridTemplateColumns: "88px minmax(0, 1fr)", gap: SPACE[12], alignItems: "start", padding: `${SPACE[12]}px 0`, borderTop: idx === 0 ? "none" : `1px solid ${T.grayLight}` }}>
                  <span style={{ ...TYPE.support, color: T.inkGhost }}>{fmtDate(h.date)}</span>
                  {rowBody}
                </div>
              );
            })}
            {events.hasMore ? <div style={{ paddingTop: SPACE[8] }}><Btn variant="outGray" small disabled={events.loadingMore} onClick={events.loadMore}>Ver mais</Btn></div> : null}
          </div>
        )}
      </Card>
    </div>
  );
}

export { fmtPercent, fmtRate, isCalculationUnavailable, paidBeforeGroupText };
