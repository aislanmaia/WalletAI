import React from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { RADIUS, SPACE, T } from "../../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../../typography.js";
import { SectionError } from "../../cardHome/HubTile.jsx";
import { ABSENT, amortizationLabel, fmtDate, fmtEstimatedRate, fmtMoney, fmtRate, ordinal, ordinalRange } from "../model/debtFormat.js";
import { warningLines } from "../model/debtMessages.js";
import { INSUFFICIENT_DATA_TEXT, hasWarning, lastInstallmentDelta, previewRows, rateWire } from "./createModel.js";
import { GraceRateLines } from "./GraceRateLines.jsx";
import { InfoBox } from "./fields.jsx";

const CALCULATING = "Calculando…";
const COLS = "minmax(36px, 0.55fr) minmax(88px, 1.05fr) minmax(84px, 1fr) minmax(84px, 1fr) minmax(92px, 1.05fr)";
const PAID_COLS = "minmax(136px, 1.6fr) minmax(84px, 1fr) minmax(84px, 1fr) minmax(92px, 1.05fr)";
const RIGHT_HEADERS = new Set(["Juros", "Abate", "Parcela"]);
const cell = { ...TYPE.rowText, color: T.ink, whiteSpace: "nowrap" };
const moneyCell = { ...MONEY_SIZES.row, ...TYPE.rowText, color: T.ink, textAlign: "right", whiteSpace: "nowrap" };
const head = { ...TYPE.tableHead, color: T.inkLight, whiteSpace: "nowrap" };
const mobilePanelStyle = {
  background: T.surface,
  border: `1px solid ${T.border}`,
  borderRadius: RADIUS.panel,
  padding: `${SPACE[4]}px ${SPACE[16]}px`,
  display: "flex",
  flexDirection: "column",
};

function Dash({ right = false }) {
  return <span style={{ ...cell, color: T.inkGhost, ...(right ? { textAlign: "right" } : null) }}>{ABSENT}</span>;
}

/** Tabela “Nº, Vencimento, Juros, Abate, Parcela” (CC8, CC10): no celular vira lista empilhada em cartão; no computador, grade alinhada à direita nos números. */
function ScheduleTable({ rows, currency, diverges, isMobile = false }) {
  const lines = previewRows(rows, { diverges });
  if (isMobile) {
    return (
      <div role="list" aria-label="Parcelas" data-spec="CC8-table" style={mobilePanelStyle}>
        {lines.map((line, i) => {
          const itemStyle = {
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: SPACE[12],
            padding: `${SPACE[10]}px 0`,
            borderTop: i === 0 ? "none" : `1px solid ${T.grayLight}`,
          };
          if (line.type === "paid") {
            return (
              <div key={`p${i}`} role="listitem" style={itemStyle}>
                <span style={{ ...TYPE.rowText, color: T.ink, minWidth: 0 }}>
                  <strong style={{ ...TYPE.rowName, color: T.ink }}>{ordinalRange(line.from, line.to)}</strong>
                  {" · pagas antes do Fincla"}
                </span>
                <span style={{ ...MONEY_SIZES.row, color: T.inkGhost, whiteSpace: "nowrap", flex: "none" }}>{ABSENT}</span>
              </div>
            );
          }
          if (line.type === "gap") {
            return (
              <div key={`g${i}`} role="listitem" style={itemStyle}>
                <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`… ${ordinalRange(line.from, line.to)}`}</span>
                {line.each ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost, whiteSpace: "nowrap", flex: "none" }}>{`${fmtMoney(line.each, currency)} cada`}</span> : null}
              </div>
            );
          }
          const r = line.row;
          return (
            <div key={r.seq} role="listitem" style={itemStyle}>
              <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
                <span style={{ ...TYPE.rowText, color: T.ink }}>
                  <strong style={{ ...TYPE.rowName, color: T.ink }}>{ordinal(r.number)}</strong>
                  {` · ${fmtDate(r.due_date)}`}
                </span>
                <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
                  {`juros ${r.interest ? fmtMoney(r.interest, currency) : ABSENT} · abate ${r.principal ? fmtMoney(r.principal, currency) : ABSENT}`}
                </span>
              </div>
              <span style={{ ...MONEY_SIZES.row, color: T.ink, whiteSpace: "nowrap", flex: "none" }}>{fmtMoney(r.payment, currency)}</span>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.panel, padding: `${SPACE[8]}px ${SPACE[14]}px`, overflowX: "auto" }}>
      <div role="table" aria-label="Parcelas" data-spec="CC8-table" style={{ display: "flex", flexDirection: "column" }}>
        <div role="row" style={{ display: "grid", gridTemplateColumns: COLS, gap: SPACE[12], padding: `${SPACE[8]}px 0` }}>
          {["Nº", "Vencimento", "Juros", "Abate", "Parcela"].map((l) => (
            <div key={l} role="columnheader" style={RIGHT_HEADERS.has(l) ? { ...head, textAlign: "right" } : head}>{l}</div>
          ))}
        </div>
        {lines.map((line, i) => {
          if (line.type === "paid") {
            return (
              <div key={`p${i}`} role="row" style={{ display: "grid", gridTemplateColumns: PAID_COLS, gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: `1px solid ${T.grayLight}` }}>
                <div role="cell" style={cell}>{`${ordinalRange(line.from, line.to)} pagas antes do Fincla`}</div><Dash right /><Dash right /><Dash right />
              </div>
            );
          }
          if (line.type === "gap") {
            return (
              <div key={`g${i}`} role="row" style={{ ...TYPE.rowMeta, color: T.inkGhost, padding: `${SPACE[8]}px 0`, borderTop: `1px solid ${T.grayLight}` }}>
                {`… ${ordinalRange(line.from, line.to)}${line.each ? ` · ${fmtMoney(line.each, currency)} cada` : ""}`}
              </div>
            );
          }
          const r = line.row;
          return (
            <div key={r.seq} role="row" style={{ display: "grid", gridTemplateColumns: COLS, gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: `1px solid ${T.grayLight}` }}>
              <div role="cell" style={cell}>{ordinal(r.number)}</div>
              <div role="cell" style={cell}>{fmtDate(r.due_date)}</div>
              <div role="cell" style={moneyCell}>{r.interest ? fmtMoney(r.interest, currency) : ABSENT}</div>
              <div role="cell" style={moneyCell}>{r.principal ? fmtMoney(r.principal, currency) : ABSENT}</div>
              <div role="cell" style={{ ...MONEY_SIZES.row, color: T.ink, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(r.payment, currency)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const Total = ({ label, value, dataSpec, isMobile = false, divider = false }) => (
  <div
    data-spec={dataSpec}
    style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "baseline",
      gap: SPACE[12],
      ...(isMobile ? { padding: `${SPACE[10]}px 0`, borderTop: divider ? `1px solid ${T.grayLight}` : "none" } : null),
    }}
  >
    <span style={{ ...TYPE.rowText, color: T.inkLight }}>{label}</span>
    <span style={{ ...MONEY_SIZES.row, color: T.ink, whiteSpace: "nowrap", flex: "none" }}>{value}</span>
  </div>
);

/**
 * Prévia (CC8 bate / CC9 não bate / CC10 P11 / R-CC4 sem dados): lê E3 como vem. O aviso de “não bate” trava o cadastro
 * até a pessoa escolher “Usar a do contrato” ou “Corrigir a taxa” (a tela de quem chama bloqueia o botão). O texto sai de
 * `debtMessages` (A4.1); P11 só com `LAST_INSTALLMENT_DIVERGES`.
 */
export function CompletePreview({ preview, state, name, currency, isMobile = false, onUseContract, onFixRate }) {
  const loading = preview.status === "loading" || preview.status === "idle";
  if (loading) return <div role="status" aria-busy="true" aria-label={CALCULATING} style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}><SkelBlock height={SPACE[24] * 2} /><SkelBlock height={SPACE[24] * 4} /></div>;
  if (preview.status === "error") return <SectionError message="Não foi possível calcular agora." onRetry={preview.reload} />;
  const data = preview.data;
  if (data.calculation?.status === "insufficient_data" || !data.schedule) {
    return <InfoBox dataSpec="CC-R-CC4" role="status">{INSUFFICIENT_DATA_TEXT}</InfoBox>;
  }
  const check = data.payment_check;
  const mismatch = check && check.matches === false;
  const chosenContract = state.paymentSource === "contract";
  const diverges = Boolean(hasWarning(data.calculation, "LAST_INSTALLMENT_DIVERGES"));
  const divergeLines = diverges ? warningLines(hasWarning(data.calculation, "LAST_INSTALLMENT_DIVERGES"), { currency }) : null;
  const mismatchLines = mismatch ? warningLines({ code: "PAYMENT_MISMATCH", params: { informed: check.informed, calculated: check.calculated, implied_rate: check.implied_rate } }, { currency }) : null;
  const delta = diverges ? null : lastInstallmentDelta(data.schedule.rows);
  const totals = data.schedule.totals;
  const remaining = data.remaining;
  const lastNumber = [...data.schedule.rows].reverse().map((r) => (r.kind === "paid_before_group" ? r.to_number : r.number)).find((n) => n != null);
  const p11Tail = diverges && totals?.principal && lastNumber ? `${fmtMoney(totals.principal, currency)} em ${lastNumber} parcelas` : null;
  const rateText = rateWire(state)
    ? fmtRate(rateWire(state), { style: "long" })
    : data.inferred_rate
      ? Number(data.inferred_rate.value) === 0
        ? "0% ao mês"
        : `${fmtEstimatedRate(data.inferred_rate)} ao mês`
      : null;
  const subtitle = [name, amortizationLabel(state.amortization, { isMobile: true }), rateText, p11Tail].filter((p) => p && p !== ABSENT).join(" · ");
  const totalsRows = (
    <>
      <Total dataSpec="CC8-total" label="Total a pagar" value={remaining?.remaining_total ? fmtMoney(remaining.remaining_total, currency) : ABSENT} isMobile={isMobile} />
      <Total label="Falta do valor emprestado" value={remaining?.principal_outstanding ? fmtMoney(remaining.principal_outstanding, currency) : ABSENT} isMobile={isMobile} divider />
      <Total label="Juros que ainda vão correr" value={remaining?.future_interest ? fmtMoney(remaining.future_interest, currency) : ABSENT} isMobile={isMobile} divider />
    </>
  );
  return (
    <div data-spec="CC8" style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
      <span style={{ ...TYPE.support, color: T.inkGhost }}>{subtitle}</span>
      <GraceRateLines source={data} currency={currency} isMobile={isMobile} />
      {data.inferred_rate ? (
        <InfoBox dataSpec="CC8-inferred" tone="blue" role="status">
          <span>
            {Number(data.inferred_rate.value) === 0
              ? "Taxa estimada a partir da parcela informada: 0% ao mês (sem juros)."
              : `Taxa estimada a partir da parcela informada: ${fmtEstimatedRate(data.inferred_rate)} ao mês${data.inferred_rate_annual ? ` (${fmtRate(data.inferred_rate_annual, { style: "long" })})` : ""}.`}
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE[8], marginTop: SPACE[6] }}>
            <Btn variant="outGray" size="md" onClick={onFixRate}>Informar outra taxa</Btn>
          </div>
        </InfoBox>
      ) : null}
      {check?.matches ? <InfoBox dataSpec="CC8-seal" tone="green" role="status">{`A parcela do contrato bate com a calculada: ${fmtMoney(check.calculated, currency)}.`}</InfoBox> : null}
      {mismatch ? (
        <>
          <span style={{ ...TYPE.rowName, color: T.ink }}>{`Parcela do contrato digitada: ${fmtMoney(check.informed, currency)}`}</span>
          <InfoBox dataSpec="CC9" tone="amber" role="alert">
            {(mismatchLines ?? []).map((line) => <span key={line}>{line}</span>)}
            <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE[8], marginTop: SPACE[6] }}>
              <Btn variant={chosenContract ? "dark" : "outGray"} size="md" aria-pressed={chosenContract} onClick={onUseContract}>Usar a do contrato</Btn>
              <Btn variant="outGray" size="md" onClick={onFixRate}>Corrigir a taxa</Btn>
            </div>
          </InfoBox>
          {chosenContract ? null : <span style={{ ...TYPE.support, color: T.inkGhost }}>Enquanto não escolher, o botão de cadastrar espera.</span>}
        </>
      ) : null}
      {diverges && divergeLines ? <InfoBox dataSpec="CC10" tone="amber" role="status">{divergeLines.join(" ")}</InfoBox> : null}
      <ScheduleTable rows={data.schedule.rows} currency={currency} diverges={diverges} isMobile={isMobile} />
      {isMobile ? (
        <div style={mobilePanelStyle}>{totalsRows}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8], borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[12] }}>
          {totalsRows}
        </div>
      )}
      {!diverges && totals?.interest && data.installments_paid_before > 0 ? (
        <span data-spec="CC8-contract" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
          {`Contrato inteiro: ${fmtMoney(totals.interest, currency)} de juros.`}
          {delta ? ` A última parcela é ${fmtMoney({ amount: delta.amount, currency }, currency)} ${delta.smaller ? "menor" : "maior"}: o arredondamento vai para ela.` : ""}
        </span>
      ) : null}
    </div>
  );
}
