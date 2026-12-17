import React from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { MOBILE_PAD_BOTTOM } from "../../../layouts/mainScroll.js";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { Field, MoneyField } from "../../debts/create/fields.jsx";
import { FlowAnswerField } from "../shared/FlowAnswerField.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import { asksFlow, lastCheckText, sealVisible } from "./checkModel.js";
import { BatchSummaryLine, PendingMonths, RowGain } from "./CheckBatchTable.jsx";

const SHELL_PAD_X = SPACE[14]; // a casca do celular recua 14 dos lados (`mainScrollStyle`): a faixa de salvar sangra até a borda

/** Carregando · 1ª visita no celular (§5): 2 cartões de esqueleto. */
export function CheckBatchMobileSkeleton() {
  return (
    <div data-state="loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
      {[0, 1].map((i) => <SkelBlock key={i} height={260} radius={RADIUS.panel} />)}
    </div>
  );
}

function Card({ ctx, row, index }) {
  const { form, today, audience, clientName, onOpenPending } = ctx;
  const line = form.lines[index];
  const previewLine = form.previewOf(row);
  const issues = form.issuesFor(row);
  const drop = ctx.dropTexts[row.account_id] ?? null;
  const currency = row.currency;
  const id = `check-value-${row.account_id}`;
  return (
    <section aria-label={row.name} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.panel, padding: SPACE[14], display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[8] }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
            <span style={{ ...TYPE.cardTitle, color: T.ink }}>{row.name}</span>
            {sealVisible(row) ? <ValueOriginTag kind="stale" /> : null}
          </div>
          <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{lastCheckText(row, today, { short: true })}</span>
          <PendingMonths row={row} onOpen={onOpenPending} disabled={form.saving} />
        </div>
        <div style={{ flex: "none" }}><RowGain line={previewLine} /></div>
      </div>
      <Field label="Valor de hoje" htmlFor={id} error={issues.value}>
        <MoneyField id={id} value={line.value} currency={currency} isMobile disabled={form.saving} invalid={Boolean(issues.value || drop)} placeholder={`${currencyInfo(currency).symbol} —`} onChange={(value) => form.setLine(row, { value })} />
      </Field>
      {drop ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{drop}</div> : null}
      {asksFlow(row) ? (
        <FlowAnswerField
          audience={audience} clientName={clientName} since={row.question_since} answer={line.answer} amount={line.amount} currency={currency} prefill={row.prefill}
          institutionShortName={row.short_name} today={today} isMobile compact disabled={form.saving} invalidAmount={Boolean(issues.flow_amount)} amountError={issues.flow_amount}
          idPrefix={`check-flow-${row.account_id}`} onChange={({ answer, amount }) => form.setLine(row, { answer, amount })}
        />
      ) : null}
      {issues.server ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{issues.server}</div> : null}
    </section>
  );
}

/**
 * O lote no celular (B8 CF-M3..CF-M13): um cartão por instituição e a faixa de salvar presa embaixo (fundo `T.bg` opaco),
 * que sangra até as bordas da casca e fica sobre o respiro de baixo dela.
 */
export function CheckBatchMobile({ ctx, onSave }) {
  const { form } = ctx;
  const { summary } = form;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
      {form.rows.map((row, i) => <Card key={row.account_id} ctx={ctx} row={row} index={i} />)}
      {form.saveError?.general ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{form.saveError.general}</div> : null}
      <div data-spec="CF-M13" style={{ position: "sticky", bottom: 0, zIndex: 1, margin: `0 -${SHELL_PAD_X}px -${MOBILE_PAD_BOTTOM}px`, padding: `${SPACE[10]}px ${SPACE[16]}px`, background: T.bg, borderTop: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <span aria-live="polite" style={{ ...TYPE.rowMeta, color: T.inkMid, textAlign: "center" }}>
          {summary.countText}
          {summary.complete ? <> · <BatchSummaryLine summary={summary} short /></> : null}
        </span>
        <Btn variant="dark" size="xl" full disabled={!form.canSave} onClick={onSave}>{form.saving ? "Salvando…" : form.saveLabel}</Btn>
      </div>
    </div>
  );
}
