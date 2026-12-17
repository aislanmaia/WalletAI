import React, { useState } from "react";

import { Btn, InfoTip } from "../../../components/primitives.jsx";
import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { CONTROL_H, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { reformatMoneyInputOnBlur } from "../../../money/moneyInput.js";
import { Field } from "../../debts/create/fields.jsx";
import { ABSENT, fmtPercent, fmtSignedMoney, gainTone } from "../model/portfolioFormat.js";
import { valueDropText } from "../shared/CheckValueDialog.jsx";
import { reasonText } from "../shared/GainText.jsx";
import { FlowAnswerField } from "../shared/FlowAnswerField.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import { asksFlow, lastCheckText, pendingMonths, sealVisible, valueDropWarning } from "./checkModel.js";

const GRID = `minmax(0, 1.15fr) 220px minmax(0, 1.9fr) 170px`; // tokens-ok: colunas 220/170 da tabela do lote (B8 CF5)
const HEAD_HELP = "O valor total que o app mostra, antes do imposto (às vezes aparece como “valor bruto”).";

const DISABLED_OPACITY = 0.48; // tokens-ok: o mesmo esmaecido do MoneyField e do Btn desabilitado
const SIGN = /^[+−-]/;

/** O nome acessível do “rendeu” (§6): “rendeu mais R$ 384,20, 0,57 por cento” ou “sem dados para calcular”. */
function gainLabel(kind, amountText, percentText) {
  const money = amountText.replace(SIGN, "");
  const pct = percentText && percentText !== ABSENT ? `, ${percentText.replace("%", " por cento")}` : "";
  return `rendeu ${kind === "down" ? "menos" : "mais"} ${money}${pct}`;
}

/**
 * CF16/CF17 (e CF-M6): o “rendeu” da linha, lido do E12. Com ganho: “▲ +R$ 384,20” e “· 0,57%” (13/600 e 12/400); sem
 * ganho: “—” (nunca “R$ 0,00”), com a ⓘ do motivo quando o servidor deu um. `line` = a linha da prévia (ou `null`).
 */
export function RowGain({ line }) {
  const gain = line?.gain ?? null;
  const percent = line?.percent ?? null;
  const tone = gainTone(gain, percent);
  if (gain == null || tone.kind === "missing") {
    return (
      <span data-gain="missing" style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
        <span role="img" aria-label="sem dados para calcular" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{ABSENT}</span>
        {line?.reason ? <InfoTip text={reasonText(line.reason)} /> : null}
      </span>
    );
  }
  const amountText = fmtSignedMoney(gain);
  const percentText = percent != null ? fmtPercent(percent) : null;
  if (tone.kind === "flat") return <span data-gain="flat" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>= sem mudança</span>;
  const color = T[tone.tone];
  return (
    <span data-gain={tone.kind} role="img" aria-label={gainLabel(tone.kind, amountText, percentText)} style={{ display: "inline-flex", alignItems: "baseline", gap: SPACE[4], whiteSpace: "nowrap" }}>
      <span aria-hidden="true" style={{ ...TYPE.link, color }}>{tone.kind === "up" ? "▲" : "▼"} {amountText}</span>
      {percentText ? <span aria-hidden="true" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>· {percentText}</span> : null}
    </span>
  );
}

/** “+R$ 553,05 · 0,55%” em verde/vermelho, ou “sem dados para calcular” (moeda com parte desconhecida). */
function GainPart({ part, withPercent = true }) {
  const tone = gainTone(part.gain, part.percent);
  if (part.gain == null || tone.kind === "missing") return <span style={{ color: T.inkGhost }}>sem dados para calcular</span>;
  const percent = withPercent && part.percent != null ? ` · ${fmtPercent(part.percent)}` : "";
  return <strong style={{ ...TYPE.chipLabel, color: tone.kind === "flat" ? T.inkMid : T[tone.tone] }}>{`${fmtSignedMoney(part.gain)}${percent}`}</strong>;
}

/** CF20: “rendeu nas 3: +R$ 553,05 · 0,55% · Mercado Bitcoin e Avenue continuam com o último valor”. */
export function BatchSummaryLine({ summary, short = false }) {
  const { complete, gains, skippedText } = summary;
  if (complete == null || complete === 0 || gains.length === 0) {
    return skippedText && !short ? <span>{skippedText}</span> : null;
  }
  const lead = complete === 1 ? "rendeu na 1" : `rendeu nas ${complete}`;
  return (
    <span>
      {lead}{short ? " " : ": "}
      {gains.map((part, i) => <React.Fragment key={part.currency}>{i ? " e " : null}<GainPart part={part} withPercent={!short} /></React.Fragment>)}
      {skippedText && !short ? ` · ${skippedText}` : null}
    </span>
  );
}

/**
 * CF11 / CF-M7: o campo “Valor de hoje”. O `MoneyField` de Dívidas tem 44 de altura (48 no celular) e não mostra o símbolo; a
 * SPEC manda 40 (`CONTROL_H.md`; celular 48) e a prancha escreve “R$ 68.384,20” dentro do campo. O símbolo é um adorno fora do
 * texto (`aria-hidden`): o que se digita e se lê continua o número. Vazio mostra o marcador “—”, nunca “0,00”.
 */
export function ValueInput({ id, value, currency, disabled, invalid, onChange, isMobile = false, label = "Valor de hoje" }) {
  const [focused, setFocused] = useState(false);
  const symbol = currencyInfo(currency).symbol;
  return (
    <div data-value-input style={{ display: "flex", alignItems: "center", gap: SPACE[6], height: isMobile ? CONTROL_H.xl : CONTROL_H.md, boxSizing: "border-box", padding: `0 ${SPACE[12]}px`, borderRadius: RADIUS.control, background: T.surface, opacity: disabled ? DISABLED_OPACITY : 1, border: `1px solid ${focused ? T.ink : invalid ? T.redBorder : T.border}`, boxShadow: focused ? `0 0 0 1px ${T.ink}` /* tokens-ok: anel de foco de 1px que engrossa a borda, como o campo de Dívidas */ : "none" }}>
      <span aria-hidden="true" style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), color: value ? T.ink : T.inkGhost }}>{symbol}</span>
      <input
        id={id} aria-label={label} aria-invalid={invalid || undefined} inputMode="decimal" disabled={disabled} value={value} placeholder="—"
        onChange={(e) => onChange(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); const next = reformatMoneyInputOnBlur(value, currency); if (next !== value) onChange(next); }}
        style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: T.ink, padding: 0 }}
      />
    </div>
  );
}

const linkButton = { ...TYPE.link, color: T.blue, background: "transparent", border: 0, padding: 0, cursor: "pointer" };

/** CF10: “Outubro ficou sem resposta · Responder sobre outubro” (um por mês, o mais antigo primeiro). */
export function PendingMonths({ row, onOpen, disabled = false }) {
  return pendingMonths(row).map((m) => (
    <span key={m.check.check_id} style={{ ...TYPE.rowMeta, color: T.inkMid }}>
      {m.label} · <button type="button" disabled={disabled} onClick={() => onOpen(row, m.check)} style={linkButton}>{m.link}</button>
    </span>
  ));
}

/** O texto de “Está correto?” da linha (CF24), a partir do aviso do servidor; `null` sem aviso. */
export function dropTextFor({ row, line, previewLine, currencyValue, audience, clientName, today }) {
  const warning = valueDropWarning(previewLine);
  if (!warning || !row.last_check) return null;
  return valueDropText({ value: { amount: currencyValue, currency: row.currency }, previous: warning.params?.previous ?? row.last_check.value, ratio: warning.params?.ratio, since: row.last_check.checked_on, audience, clientName, today });
}

function Row({ ctx, row, index }) {
  const { form, today, audience, clientName, onOpenPending } = ctx;
  const line = form.lines[index];
  const previewLine = form.previewOf(row);
  const issues = form.issuesFor(row);
  const drop = ctx.dropTexts[row.account_id] ?? null;
  const asks = asksFlow(row);
  const currency = row.currency;
  return (
    <div role="row" aria-label={row.name} style={{ display: "grid", gridTemplateColumns: GRID, columnGap: SPACE[20], alignItems: "start", padding: `${SPACE[16]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.grayLight}` }}>
      <div role="cell" style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
          <span style={{ ...TYPE.cardTitle, color: T.ink }}>{row.name}</span>
          {sealVisible(row) ? <ValueOriginTag kind="stale" /> : null}
        </div>
        <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{lastCheckText(row, today)}</span>
        <PendingMonths row={row} onOpen={onOpenPending} disabled={form.saving} />
      </div>
      <div role="cell">
        <Field error={issues.value}>
          <ValueInput id={`check-value-${row.account_id}`} label={`Valor de hoje, ${row.name}`} value={line.value} currency={currency} disabled={form.saving} invalid={Boolean(issues.value || drop)} onChange={(value) => form.setLine(row, { value })} />
        </Field>
      </div>
      <div role="cell" style={{ minWidth: 0 }}>
        {asks ? (
          <FlowAnswerField
            audience={audience} clientName={clientName} since={row.question_since} answer={line.answer} amount={line.amount} currency={currency} prefill={row.prefill}
            institutionShortName={row.short_name} today={today} isMobile={false} disabled={form.saving} invalidAmount={Boolean(issues.flow_amount)} amountError={issues.flow_amount}
            idPrefix={`check-flow-${row.account_id}`} onChange={({ answer, amount }) => form.setLine(row, { answer, amount })}
          />
        ) : null}
      </div>
      <div role="cell" style={{ justifySelf: "end", textAlign: "right" }}><RowGain line={previewLine} /></div>
      {drop ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep, gridColumn: "1 / 4" }}>{drop}</div> : null}
      {issues.server ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep, gridColumn: "1 / 4" }}>{issues.server}</div> : null}
    </div>
  );
}

/** Cabeçalho CF5. */
function Head() {
  const cell = { ...TYPE.tableHead, color: T.inkLight };
  return (
    <div role="row" style={{ display: "grid", gridTemplateColumns: GRID, columnGap: SPACE[20], alignItems: "end", padding: `${SPACE[10]}px ${SPACE[20]}px` }}>
      <span role="columnheader" style={cell}>Instituição</span>
      <span role="columnheader" style={{ ...cell, display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>Valor de hoje <InfoTip text={HEAD_HELP} /></span>
      <span role="columnheader" style={cell}>Colocou ou tirou dinheiro?</span>
      <span role="columnheader" style={{ ...cell, textAlign: "right" }}>Rendeu desde a última conferência</span>
    </div>
  );
}

/** Carregando · 1ª visita (§5): 5 linhas de esqueleto no painel. */
export function CheckBatchSkeleton() {
  return (
    <div data-state="loading" role="presentation">
      <Head />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: GRID, columnGap: SPACE[20], alignItems: "start", padding: `${SPACE[16]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.grayLight}` }}>
          <SkelText sample="XP Investimentos" style={{ ...TYPE.cardTitle, width: 120 /* tokens-ok: largura do esqueleto do nome (B8 §5) */ }} />
          <SkelBlock width={220} height={CONTROL_H.md} radius={RADIUS.control} />
          <div style={{ display: "flex", gap: SPACE[6] }}>{[0, 1, 2].map((p) => <SkelBlock key={p} width={80} height={CONTROL_H.sm} radius={RADIUS.pill} />)}</div>
          <div style={{ justifySelf: "end" }}><SkelText sample="+R$ 384,20" style={{ ...TYPE.rowMeta, width: 60 /* tokens-ok: largura do esqueleto do rendeu (B8 §5) */ }} /></div>
        </div>
      ))}
    </div>
  );
}

/**
 * O painel da tabela do lote no computador (B8 CF4–CF22): cabeçalho, uma linha por instituição na ordem do servidor e a
 * barra de salvar dentro do painel. `ctx` junta o formulário (`useCheckForm`), o dia, a voz e `dropTexts`.
 */
export function CheckBatchTable({ ctx, onSave, onCancel }) {
  const { form } = ctx;
  const { summary } = form;
  return (
    <div role="table" aria-label="Conferir valores" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, overflow: "hidden" }}>
      <Head />
      {form.rows.map((row, i) => <Row key={row.account_id} ctx={ctx} row={row} index={i} />)}
      {form.saveError?.general ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep, padding: `${SPACE[10]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.border}` }}>{form.saveError.general}</div> : null}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[16], padding: `${SPACE[14]}px ${SPACE[20]}px`, borderTop: `1px solid ${T.border}`, background: T.surface }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
          <span aria-live="polite" style={{ ...TYPE.cardTitle, color: T.ink }}>{summary.countText}</span>
          <span style={{ ...TYPE.rowMeta, color: T.inkMid }}><BatchSummaryLine summary={summary} /></span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flex: "none" }}>
          <Btn variant="outGray" size="md" disabled={form.saving} onClick={onCancel}>Cancelar</Btn>
          <Btn variant="dark" size="md" disabled={!form.canSave} onClick={onSave}>{form.saving ? "Salvando…" : form.saveLabel}</Btn>
        </div>
      </div>
    </div>
  );
}
