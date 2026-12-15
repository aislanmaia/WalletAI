import React, { useEffect, useMemo, useState } from "react";

import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { Btn, Card } from "../../../components/primitives.jsx";
import { SegmentedControl } from "../../../components/SegmentedControl.jsx";
import { MOBILE_PAD_BOTTOM } from "../../../layouts/mainScroll.js";
import { APP_UI_LOCALE } from "../../../appLocale.js";
import { CARD_PAD, OPACITY, PILL_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtDate, fmtMoney, fmtMonthYear, fmtRate, amortizationLabel, ordinal } from "../model/debtFormat.js";
import { errorMessage, warningText } from "../model/debtMessages.js";
import { useRefetchOnDebtChange } from "../model/hooks/debtInvalidation.js";
import { usePayoffScenario } from "../model/hooks/usePayoffScenario.js";
import { DebtBalanceChart } from "../shared/DebtBalanceChart.jsx";
import { Field, MoneyField } from "../actions/actionsCommon.jsx";
import { UNAVAILABLE_REASON } from "../model/debtFormat.js";
import { detailMode } from "./debtDetailModel.js";
import { alternativeLine, inputProblem, remainingLabel, resultKind, resultSentences, scenarioBody } from "./simulatorModel.js";

const EMPTY = { amount: "", date: null, monthly: "", monthlyFrom: null, monthlyUntil: null, settleOn: null };
const linkBtn = { ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left" };
const cardStyle = (isMobile, extra = null) => ({
  padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop,
  borderRadius: RADIUS.card,
  display: "flex",
  flexDirection: "column",
  ...extra,
});

function Locked({ isMobile, onAction, readOnly = false }) {
  return (
    <Card data-spec="D-locked" style={{ padding: isMobile ? CARD_PAD.mainMobile : CARD_PAD.desktop, borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      <h3 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Para simular, o Fincla precisa da taxa e do sistema de amortização</h3>
      <span style={{ ...TYPE.support, color: T.inkLight }}>{isMobile ? "Os dois estão no contrato ou no app do banco. Sem eles, qualquer número de economia seria chute." : "Os dois estão no contrato ou no app do banco. Sem eles, qualquer número de economia seria chute."}</span>
      {readOnly ? null : (
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: SPACE[8], flexWrap: "wrap" }}>
        <Btn variant="dark" size={isMobile ? "lg" : undefined} small={!isMobile} full={isMobile} onClick={() => onAction?.("completeTerms")}>Completar termos</Btn>
        <Btn variant="outGray" size={isMobile ? "lg" : undefined} small={!isMobile} full={isMobile} onClick={() => onAction?.("payoffQuote")}>Anotar valor para quitar</Btn>
      </div>
      )}
      {isMobile && !readOnly ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Com o valor para quitar e as parcelas, o Fincla descobre a taxa sozinho.</span> : null}
    </Card>
  );
}

function ScenarioCard({ spec, title, tag, summary, lines, installment, last, interest, warnings, selected, dim, isMobile }) {
  return (
    <div data-spec={spec} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: SPACE[2], padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.panel, background: selected ? T.surface : T.bg, border: selected ? `2px solid ${T.ink}` : `1px solid ${T.border}`, opacity: dim ? OPACITY.forecast : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: SPACE[8], marginBottom: SPACE[4] }}>
        <strong style={{ ...TYPE.rowName, color: T.ink }}>{title}</strong>
        {!isMobile && tag ? <span style={{ ...TYPE.stateTag, color: T.blueDeep, background: T.blueLight, padding: PILL_PAD, borderRadius: RADIUS.pill, whiteSpace: "nowrap" }}>{tag}</span> : null}
      </div>
      {lines.map(([k, v], idx) => (
        <div key={k} style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `${SPACE[8]}px 0`, borderTop: idx === 0 ? "none" : `1px solid ${T.border}` }}>
          <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{k}</span>
          <strong style={{ ...MONEY_SIZES.kpiMobile, color: T.ink, whiteSpace: "nowrap" }}>{v}</strong>
        </div>
      ))}
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `${SPACE[8]}px 0`, borderTop: `1px solid ${T.border}` }}>
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Parcela</span>
        <strong style={{ ...MONEY_SIZES.kpiMobile, color: T.ink, whiteSpace: "nowrap" }}>{installment}</strong>
        {last ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`a última ${last}`}</span> : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], padding: `${SPACE[8]}px 0`, borderTop: `1px solid ${T.border}` }}>
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{summary}</span>
        <strong style={{ ...MONEY_SIZES.kpiMobile, color: T.ink, whiteSpace: "nowrap" }}>{interest}</strong>
      </div>
      {warnings.map((w, i) => <span key={i} style={{ ...TYPE.rowMeta, color: T.amberInk, paddingTop: SPACE[4] }}>{w}</span>)}
    </div>
  );
}

/** Aba Simular (B3.4 D30–D48). Nada grava; “Aplicar” abre o Pagamento extra (B6.1) pré-preenchido, com data = hoje. */
export function DebtSimulateTab(props) {
  // O modo muda sem remontar (desarquivar, desfazer quitação): cada modo é um componente, então nenhum hook fica depois de um return.
  const { debt, isMobile = false, onAction, readOnly = false } = props;
  const mode = detailMode(debt);
  if (mode === "settled") return <span data-spec="D75" style={{ ...TYPE.support, color: T.inkLight }}>Dívida quitada: nada a simular.</span>;
  if (mode === "archived") return <span data-spec="D75" style={{ ...TYPE.support, color: T.inkLight }}>Dívida arquivada: nada a simular.</span>;
  if (mode === "declared") return <Locked isMobile={isMobile} onAction={onAction} readOnly={readOnly} />;
  return <SimulatorBody {...props} />;
}

function SimulatorBody({ debt, schedule, organizationId, today, isMobile = false, onAction, initial = null, readOnly = false, thirdPerson = false }) {
  const cur = debt.currency;
  const mode = detailMode(debt);
  const [inputs, setInputs] = useState({ ...EMPTY, date: today, monthlyFrom: today });
  const [objective, setObjective] = useState("reduce_term");
  const [more, setMore] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  useEffect(() => {
    if (initial?.settleOn) setInputs({ ...EMPTY, date: today, monthlyFrom: today, settleOn: initial.settleOn });
    else if (initial?.amount) setInputs((i) => ({ ...i, amount: initial.amount }));
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const problem = inputProblem(inputs, cur, today);
  const body = useMemo(() => (mode === "calculated" && !problem ? scenarioBody(inputs, cur) : null), [mode, problem, inputs, cur]);
  const run = usePayoffScenario({ organizationId, debtId: debt.id, body, enabled: mode === "calculated" });
  // Uma escrita (extra, quitação, saldo…) muda a dívida: o resultado em tela é de antes dela, então refaz o cálculo.
  useRefetchOnDebtChange({ organizationId, debtId: debt.id, reload: run.retry, enabled: mode === "calculated" });
  const set = (patch) => setInputs((i) => ({ ...i, ...patch }));
  const clear = () => { setInputs({ ...EMPTY, date: today, monthlyFrom: today }); setMore(false); };

  const unavailable = mode === "unavailable";

  const data = run.data ?? run.previous ?? null;
  const supported = data?.supported !== false;
  const comparison = data?.scenarios?.[objective] ?? data?.scenarios?.reduce_term ?? null;
  const other = data?.scenarios?.[objective === "reduce_term" ? "reduce_payment" : "reduce_term"] ?? null;
  const kind = resultKind(body);
  const sentences = comparison ? resultSentences({ kind, objective: kind === "settle" ? "reduce_term" : objective, comparison, other, body, debt, thirdPerson }) : null;
  const err = run.status === "error" ? { ...errorMessage(run.error?.cause, { currency: cur }), code: run.error?.code } : null;
  const timeout = err?.code === "DEBT_SIMULATION_TIMEOUT";
  const exceeds = err?.code === "PREPAYMENT_EXCEEDS_BALANCE";
  const networkOnly = err && !timeout && !exceeds && err.text === errorMessage({}).text;
  const calculating = run.status === "loading";
  const retryAfter = err?.retryAfterSeconds ?? null;
  useEffect(() => {
    if (!timeout || !retryAfter) { setCooldown(false); return undefined; }
    setCooldown(true);
    const t = setTimeout(() => setCooldown(false), retryAfter * 1000);
    return () => clearTimeout(t);
  }, [timeout, retryAfter, run.status]);
  const onlyOneOff = kind === "one_off" && body && !inputs.settleOn && !(inputs.monthly && String(inputs.monthly).trim());
  const oneOffOn = body?.extra_payments?.find((e) => e.type === "one_off")?.on ?? inputs.date;
  const altLine = kind === "one_off" || kind === "monthly" ? alternativeLine(other, objective, debt) : null;
  const dimmed = calculating && Boolean(data);
  const lbl = remainingLabel(kind, oneOffOn, schedule);
  const baseWarn = (comparison?.base_warnings ?? []).map((w) => warningText(w, { currency: cur })).filter(Boolean);
  const altWarn = (comparison?.alternative_warnings ?? []).map((w) => warningText(w, { currency: cur })).filter(Boolean);
  const neutral = (data?.calculation?.warnings ?? [])
    .map((w) => warningText(w, { currency: cur }))
    .filter((w) => Boolean(w) && !/multa de antecipação/i.test(w));
  const sameDayRow = (schedule?.rows ?? []).find((r) => r.due_date === inputs.date);
  const hasAnyResultCard = !err && body && comparison && sentences && kind !== "settle";

  const sideCard = (alt) => {
    const s = alt ? comparison.alternative : comparison.base;
    const newInstallment = alt ? comparison.delta.new_installment : debt.installment_amount;
    return (
      <ScenarioCard key={alt ? "alt" : "base"} spec={alt ? "D39" : "D38"} title={alt ? "Com o extra" : "Hoje"} selected={alt} dim={dimmed} isMobile={isMobile}
        tag={alt && body?.extra_payments?.[0] ? `${fmtMoney({ amount: body.extra_payments[0].amount, currency: cur })}${body.extra_payments[0].on ? ` em ${fmtDate(body.extra_payments[0].on).slice(0, 5)}` : ""}` : null}
        lines={[["Termina em", fmtMonthYear(s.payoff_date)], [isMobile ? lbl.replace("Parcelas depois da", "Depois da").replace("Parcelas que faltam", "Faltam") : lbl, String(s.remaining_payments)]]}
        installment={fmtMoney(newInstallment, cur)} last={s.last_installment ? fmtMoney(s.last_installment, cur) : null} summary={isMobile ? "Juros a correr" : "Juros que ainda vão correr"} interest={fmtMoney(s.future_interest, cur)}
        warnings={alt ? altWarn : baseWarn} />
    );
  };

  const premissas = (
    <div data-spec="D36" style={{ background: T.bg, borderRadius: RADIUS.panel, padding: SPACE[12], display: "flex", flexDirection: "column", gap: SPACE[4] }}>
      {isMobile ? null : <span style={{ ...TYPE.supportStrong, color: T.ink }}>Premissas</span>}
      <span style={{ ...TYPE.support, color: T.inkLight }}>{`${isMobile ? "Taxa" : "Considera a taxa"} fixa de ${fmtRate(debt.rate, { style: "long" })}, ${amortizationLabel(debt.amortization)}.`}</span>
      <span style={{ ...TYPE.support, color: T.inkLight }}>Não é proposta do banco. Multa de antecipação: não informada.</span>
      {isMobile ? null : <span style={{ ...TYPE.support, color: T.inkLight }}>O extra abate o valor emprestado; os juros futuros caem junto.</span>}
      {neutral.map((n, i) => <span key={i} style={{ ...TYPE.support, color: T.inkLight }}>{n}</span>)}
    </div>
  );

  const actionsBar = unavailable ? <span data-spec="D79" style={{ ...TYPE.rowMeta, color: T.inkLight }}>{UNAVAILABLE_REASON}</span> : (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      {onlyOneOff ? (
        <>
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: isMobile ? SPACE[4] : SPACE[8] }}>
            {readOnly ? null : <Btn variant="dark" size="lg" full={isMobile} disabled={!body || calculating || Boolean(err)} data-spec="D42" onClick={() => onAction?.("prepayment", { initial: { amount: inputs.amount, application: objective } })}>{calculating ? "Calculando…" : "Aplicar esta amortização"}</Btn>}
            <Btn variant="ghost" size={isMobile ? "sm" : undefined} data-spec="D43" onClick={clear}>Limpar</Btn>
          </div>
          {isMobile || readOnly ? null : <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Abre a confirmação do pagamento extra (conta e data). Nada é gravado antes dela.</span>}
        </>
      ) : <Btn variant="ghost" style={{ alignSelf: "flex-start" }} data-spec="D43" onClick={clear}>Limpar</Btn>}
    </div>
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 1.75fr)", gap: isMobile ? SPACE[12] : SPACE[14], alignItems: "start" }}>
      <Card data-spec="D30" style={cardStyle(isMobile, { gap: isMobile ? SPACE[10] : SPACE[14] })}>
        {isMobile ? null : <h3 style={{ ...TYPE.cardTitle, margin: 0, color: T.ink }}>E se eu pagar um extra?</h3>}
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4] }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 1fr)", gap: isMobile ? SPACE[8] : SPACE[10], alignItems: "start" }}>
            <div data-spec="D31" style={{ minWidth: 0 }}><MoneyField label="Valor extra" value={inputs.amount} onChange={(v) => set({ amount: v, settleOn: null })} currency={cur} isMobile={isMobile} disabled={unavailable} /></div>
            <div data-spec="D32" style={{ minWidth: 0 }}><Field label="Quando">
              <LocaleDatePicker value={inputs.date} onChange={(d) => set({ date: d })} min={today} locale={APP_UI_LOCALE} variant={isMobile ? "mobile" : "desktop"} ariaLabel="Quando" disabled={unavailable} />
            </Field></div>
          </div>
          {sameDayRow ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`junto com a ${ordinal(sameDayRow.number)} parcela`}</span> : null}
        </div>
        {isMobile && !more ? null : (
          <>
            <div data-spec="D33" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
              <MoneyField label="Extra todo mês · opcional" ariaLabel="Extra todo mês" value={inputs.monthly} onChange={(v) => set({ monthly: v, settleOn: null })} currency={cur} isMobile={isMobile} placeholder="R$ —" disabled={unavailable} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[8] }}>
                <Field label="a partir de"><LocaleDatePicker value={inputs.monthlyFrom} onChange={(d) => set({ monthlyFrom: d })} min={today} locale={APP_UI_LOCALE} variant={isMobile ? "mobile" : "desktop"} ariaLabel="a partir de" disabled={unavailable} /></Field>
                <Field label="até"><LocaleDatePicker value={inputs.monthlyUntil ?? ""} onChange={(d) => set({ monthlyUntil: d })} min={today} locale={APP_UI_LOCALE} variant={isMobile ? "mobile" : "desktop"} ariaLabel="até" disabled={unavailable} /></Field>
              </div>
            </div>
            <div data-spec="D35" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], paddingTop: SPACE[8], borderTop: `1px solid ${T.grayLight}` }}>
              <span style={{ ...TYPE.link, color: T.ink }}>Ou: quitar tudo em · opcional</span>
              <LocaleDatePicker value={inputs.settleOn ?? ""} onChange={(d) => setInputs({ ...EMPTY, date: today, monthlyFrom: today, settleOn: d })} min={today} locale={APP_UI_LOCALE} variant={isMobile ? "mobile" : "desktop"} ariaLabel="Escolher uma data" disabled={unavailable} />
              <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>mostra quanto juntar até lá, pelo contrato</span>
            </div>
          </>
        )}
        <div data-spec="D34" style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
          {isMobile ? null : <span style={{ ...TYPE.link, color: T.ink }}>O extra serve para</span>}
          <SegmentedControl ariaLabel="O extra serve para" size={isMobile ? "mobile" : "desktop"} wrap={!isMobile} value={objective} onChange={setObjective}
            options={[{ value: "reduce_term", label: isMobile ? "Menos parcelas" : "Diminuir o número de parcelas" }, { value: "reduce_payment", label: isMobile ? "Parcela menor" : "Diminuir o valor da parcela" }]} />
        </div>
        {isMobile && !more ? <button type="button" style={linkBtn} onClick={() => setMore(true)}>Extra todo mês ou quitar numa data ›</button> : null}
        {!isMobile ? premissas : null}
        {!hasAnyResultCard || unavailable ? actionsBar : null}
      </Card>
      <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[14], minWidth: 0 }}>
        {problem ? <span style={{ ...TYPE.note, color: T.redDeep }}>{problem}</span> : null}
        {!body && !problem ? <span style={{ ...TYPE.support, color: T.inkLight }}>Digite um valor extra para ver quanto economiza.</span> : null}
        {err ? (
          <div data-spec="D48" role="alert" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start", ...TYPE.note, color: T.redDeep }}>
            <span>{timeout ? err.text : exceeds ? err.text : networkOnly || !err.text ? "Não foi possível calcular agora." : err.text}</span>
            {exceeds ? (readOnly ? null : <Btn variant="outGray" small onClick={() => onAction?.("settle")}>Quitar</Btn>) : <Btn variant="outGray" small disabled={timeout && cooldown} onClick={run.retry}>Tentar de novo</Btn>}
          </div>
        ) : null}
        {!err && body && data && !supported ? <span style={{ ...TYPE.support, color: T.inkLight }}>{unavailable ? UNAVAILABLE_REASON : "O Fincla não consegue simular esta dívida agora."}</span> : null}
        {!err && body && comparison && sentences ? (
          <>
            {run.slow ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Contas longas levam alguns segundos.</span> : null}
            {kind === "settle" ? (
              <Card data-spec="D46" style={cardStyle(isMobile, { background: T.blueLight, borderColor: T.blueLight, opacity: dimmed ? OPACITY.forecast : 1, gap: SPACE[6] })}>
                <span style={{ ...TYPE.kpiLabel, color: T.inkLight }}>{sentences.head}</span>
                <span style={{ ...MONEY_SIZES.metric, color: T.ink }}>{sentences.value}</span>
                <span style={{ ...TYPE.support, color: T.inkLight }}>{sentences.sub}</span>
                {sentences.until ? <span style={{ ...TYPE.rowText, color: T.ink }}>{sentences.until}</span> : null}
                <span style={{ ...TYPE.rowText, color: T.ink }}>{sentences.forgone}</span>
              </Card>
            ) : isMobile ? (
              <>
                <div data-spec={kind === "monthly" ? "D44" : objective === "reduce_payment" ? "D45" : "D37"} style={{ background: T.greenLight, borderRadius: RADIUS.card, padding: CARD_PAD.mobile, display: "flex", flexDirection: "column", gap: SPACE[4], opacity: dimmed ? OPACITY.forecast : 1 }}>
                  <span style={{ ...MONEY_SIZES.kpi, lineHeight: TYPE.cardTitle.lineHeight, color: T.ink }}>{sentences.head}</span>
                  {sentences.sub ? <span style={{ ...TYPE.support, color: T.inkLight }}>{sentences.sub}</span> : null}
                </div>
                {Number(comparison.delta.interest_saved?.amount) === 0 ? null : (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: SPACE[8] }}>{sideCard(false)}{sideCard(true)}</div>
                    <Card data-spec="D40" style={cardStyle(true, { gap: SPACE[8] })}>
                      <h3 style={{ ...TYPE.cardTitleMobile, margin: 0, color: T.ink }}>Quanto falta do emprestado</h3>
                      <DebtBalanceChart currency={cur} isMobile variant="line"
                        series={[{ label: "Com o extra · juros a correr", color: T.blue, points: comparison.alternative.balance_series ?? [], value: fmtMoney(comparison.alternative.future_interest, cur) },
                          { label: "Hoje · juros a correr", color: T.categoryNeutral, points: comparison.base.balance_series ?? [], value: fmtMoney(comparison.base.future_interest, cur) }]}
                        ariaLabel={`Quanto falta do valor emprestado: hoje, ${fmtMoney(comparison.base.future_interest, cur)} de juros a correr; com o extra, ${fmtMoney(comparison.alternative.future_interest, cur)}`} />
                    </Card>
                  </>
                )}
                {altLine ? (
                  <Card style={cardStyle(true, { padding: `${SPACE[12]}px ${SPACE[14]}px` })}>
                    <button type="button" data-spec="D41" style={{ ...TYPE.rowText, color: T.ink, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8], width: "100%" }} onClick={() => setObjective(altLine.target)}>
                      <span><strong style={TYPE.drawerSubtitle}>{altLine.lead}</strong>{altLine.rest}</span>
                      <span aria-hidden="true" style={{ color: T.inkGhost }}>›</span>
                    </button>
                  </Card>
                ) : null}
                <Card style={cardStyle(true, { gap: SPACE[4] })}>
                  <h3 style={{ ...TYPE.cardTitleMobile, margin: 0, color: T.ink }}>Premissas</h3>
                  <span style={{ ...TYPE.support, color: T.inkLight }}>{`Taxa fixa de ${fmtRate(debt.rate, { style: "long" })}, ${amortizationLabel(debt.amortization)}. Não é proposta do banco. Multa de antecipação: não informada.`}</span>
                  {neutral.map((n, i) => <span key={i} style={{ ...TYPE.support, color: T.inkLight }}>{n}</span>)}
                </Card>
                {!unavailable ? (
                  <div style={{ position: "sticky", bottom: -MOBILE_PAD_BOTTOM, marginLeft: -SPACE[14], marginRight: -SPACE[14], marginBottom: -MOBILE_PAD_BOTTOM, background: T.bg, padding: `${SPACE[8]}px ${SPACE[14]}px`, borderTop: `1px solid ${T.border}`, zIndex: 2 }}>
                    {actionsBar}
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div data-spec={kind === "monthly" ? "D44" : objective === "reduce_payment" ? "D45" : "D37"} style={{ background: T.greenLight, borderRadius: RADIUS.card, padding: `${SPACE[16]}px ${SPACE[20]}px`, display: "flex", flexDirection: "column", gap: SPACE[4], opacity: dimmed ? OPACITY.forecast : 1 }}>
                  <span style={{ ...MONEY_SIZES.figure, lineHeight: TYPE.cardTitle.lineHeight, color: T.ink }}>{sentences.head}</span>
                  {sentences.sub ? <span style={{ ...TYPE.support, color: T.inkLight }}>{sentences.sub}</span> : null}
                </div>
                <Card style={cardStyle(false, { gap: SPACE[14] })}>
                  {Number(comparison.delta.interest_saved?.amount) === 0 ? null : (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: SPACE[12] }}>{sideCard(false)}{sideCard(true)}</div>
                      <div data-spec="D40" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], borderTop: `1px solid ${T.border}`, paddingTop: SPACE[14] }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[12] }}>
                          <h3 style={{ ...TYPE.cardTitleMobile, margin: 0, color: T.ink }}>Quanto falta do valor emprestado</h3>
                          {lbl && lbl.startsWith("Parcelas depois da ") ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{lbl.replace("Parcelas depois da ", "depois de pagar a ")}</span> : null}
                        </div>
                        <DebtBalanceChart currency={cur} isMobile={false} variant="line"
                          series={[{ label: "Com o extra · juros a correr", color: T.blue, points: comparison.alternative.balance_series ?? [], value: fmtMoney(comparison.alternative.future_interest, cur) },
                            { label: "Hoje · juros a correr", color: T.categoryNeutral, points: comparison.base.balance_series ?? [], value: fmtMoney(comparison.base.future_interest, cur) }]}
                          ariaLabel={`Quanto falta do valor emprestado: hoje, ${fmtMoney(comparison.base.future_interest, cur)} de juros a correr; com o extra, ${fmtMoney(comparison.alternative.future_interest, cur)}`} />
                      </div>
                    </>
                  )}
                  {altLine ? (
                    <button type="button" data-spec="D41" style={{ ...TYPE.rowText, color: T.ink, background: T.bg, border: 0, borderRadius: RADIUS.control, padding: `${SPACE[12]}px ${SPACE[14]}px`, textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12] }} onClick={() => setObjective(altLine.target)}>
                      <span><strong style={TYPE.drawerSubtitle}>{altLine.lead}</strong>{altLine.rest}</span>
                      <span aria-hidden="true" style={{ color: T.inkGhost }}>›</span>
                    </button>
                  ) : null}
                  {!unavailable ? actionsBar : null}
                </Card>
              </>
            )}
          </>
        ) : null}
        {calculating && !data ? <span data-spec="D47" style={{ ...TYPE.support, color: T.inkLight }}>Calculando…</span> : null}
        {isMobile && !hasAnyResultCard ? premissas : null}
      </div>
    </div>
  );
}

