import React, { useId } from "react";

import { currencyInfo } from "../../../money/currencyRegistry.js";
import { parseMoneyInputFor } from "../../../money/moneyInput.js";
import { CONTROL_H, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { Field, MoneyField } from "../../debts/create/fields.jsx";
import { fmtDate, fmtMoney } from "../model/portfolioFormat.js";
import { flowAmountLabel, flowAnswerLabel, flowQuestion } from "../model/flowAnswerCopy.js";

const ALL_ANSWERS = Object.freeze(["added", "withdrew", "untouched"]);
const AMOUNT_MAX_W = 220; // tokens-ok: largura máxima do campo “Quanto” (B8 CF14)
const NO_NAME = "Seu cliente";

const focusVisible = (el) => {
  try { return el.matches(":focus-visible"); } catch { return true; }
};

/**
 * CF15: a frase azul “Preenchido: …” a partir do `prefill` do servidor (E11). Sem artigo antes do nome da instituição
 * (O5). Um item: transferência (entrou/saiu) ou declaração; dois ou mais: “n movimentos desde {data}, total {valor}” (o
 * total é `prefill.amount`). Sem `prefill`, `null`.
 */
export function prefillText({ prefill, audience = "self", clientName = null, institutionShortName = null, since = null, today = null }) {
  if (!prefill) return null;
  const items = prefill.items ?? [];
  const who = audience === "consultant" ? (typeof clientName === "string" && clientName.trim() ? clientName : NO_NAME) : "você";
  const inst = institutionShortName || "esta instituição";
  const item = items[0];
  if (items.length === 1 && item?.kind === "transfer") {
    const when = fmtDate(item.on, today);
    return item.direction === "withdrew"
      ? `Preenchido: ${fmtMoney(item.amount)} saíram de ${inst} para suas contas em ${when}.`
      : `Preenchido: ${who} transferiu ${fmtMoney(item.amount)} para ${inst} em ${when}.`;
  }
  if (items.length === 1 && item?.kind === "declaration") {
    return `Preenchido: ${who} contou que ${item.direction === "withdrew" ? "tirou" : "colocou"} ${fmtMoney(item.amount)} em ${fmtDate(item.on, today)}.`;
  }
  const n = items.length || 1;
  return `Preenchido: ${n} ${n === 1 ? "movimento" : "movimentos"} desde ${fmtDate(since, today)}, total ${fmtMoney(prefill.amount)}.`;
}

function AnswerButton({ label, picked, mobile, disabled, onPick }) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      disabled={disabled}
      onClick={onPick}
      onPointerDown={(e) => { e.currentTarget.style.opacity = "0.82"; }}
      onPointerUp={(e) => { e.currentTarget.style.opacity = "1"; }}
      onPointerLeave={(e) => { e.currentTarget.style.opacity = "1"; }}
      onFocus={(e) => { if (focusVisible(e.currentTarget)) { e.currentTarget.style.outline = `2px solid ${T.blue}`; e.currentTarget.style.outlineOffset = "2px"; } }}
      onBlur={(e) => { e.currentTarget.style.outline = ""; e.currentTarget.style.outlineOffset = ""; }}
      style={{
        ...(mobile ? TYPE.button : TYPE.buttonSm),
        height: mobile ? TOUCH_TARGET : CONTROL_H.sm,
        padding: `0 ${mobile ? SPACE[14] : SPACE[12]}px`,
        borderRadius: RADIUS.pill,
        cursor: disabled ? "not-allowed" : "pointer",
        border: `1px solid ${picked ? T.ink : T.border}`,
        background: picked ? T.ink : T.surface,
        color: picked ? T.surface : T.inkMid,
      }}
    >
      {picked && !mobile ? <span aria-hidden="true">✓ </span> : null}{label}
    </button>
  );
}

/**
 * A pergunta “colocou ou tirou dinheiro?” (B8, dono desta seção; R-G9, R-G10, R-CF4..R-CF6). Controlado: `answer`
 * (`added`·`withdrew`·`untouched`·`null`) e `amount` (texto do campo) vêm do pai, `onChange({answer, amount})`. Nada vem
 * marcado sem resposta: “Não mexi” nunca é presumido. Coloquei/Tirei abrem o campo “Quanto colocou/Quanto tirou”;
 * “Não mexi” o esconde mas o texto digitado fica guardado no pai (voltar a “Coloquei” devolve o valor). `until` troca
 * “desde” por “entre {since} e {until}” (mês passado). `options` restringe as respostas (E16 não tem “Não mexi”).
 * `prefill` (E11) mostra a frase azul enquanto a resposta ainda é a que o servidor sugeriu. As 3 respostas são botões
 * com `aria-pressed` num grupo nomeado pela pergunta.
 */
export function FlowAnswerField({
  audience = "self", clientName = null, since = null, until = null, answer = null, amount = "", currency = "BRL", prefill = null,
  institutionShortName = null, onChange, isMobile = false, compact = false, disabled = false, invalidAmount = false, amountError = null,
  idPrefix = null, today = null, options = ALL_ANSWERS,
}) {
  const autoId = useId();
  const id = idPrefix ?? autoId;
  const asked = flowQuestion({ audience, clientName, since, today, isMobile: compact || isMobile });
  const question = until
    ? flowQuestion({ audience, clientName, since, today, isMobile: false }).replace(`desde ${fmtDate(since, today)}`, `entre ${fmtDate(since, today)} e ${fmtDate(until, today)}`)
    : asked;
  // A frase vale enquanto a resposta E o valor são os que o servidor sugeriu (mudou o valor, o “Preenchido” mentiria).
  const prefilledAmount = prefill?.amount?.amount ?? prefill?.amount;
  const sameAmount = !prefilledAmount || Number(prefilledAmount) === parseMoneyInputFor(amount, currency);
  const hint = answer && answer === prefill?.flow_answer && sameAmount ? prefillText({ prefill, audience, clientName, institutionShortName, since, today }) : null;
  const amountLabel = flowAmountLabel(answer);
  const questionId = `${id}-question`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      <div id={questionId} style={{ ...TYPE.link, color: isMobile ? T.ink : T.inkMid }}>{question}</div>
      <div role="group" aria-label={question} aria-labelledby={undefined} style={{ display: "flex", flexWrap: "wrap", gap: SPACE[6] }}>
        {options.map((key) => (
          <AnswerButton
            key={key}
            label={flowAnswerLabel(key, audience)}
            picked={answer === key}
            mobile={isMobile}
            disabled={disabled}
            onPick={() => onChange?.({ answer: key, amount })}
          />
        ))}
      </div>
      {amountLabel ? (
        <div style={{ maxWidth: AMOUNT_MAX_W, marginTop: SPACE[4] }}>
          <Field label={amountLabel} htmlFor={`${id}-amount`} error={amountError}>
            <MoneyField
              id={`${id}-amount`} value={amount} currency={currency} isMobile={isMobile} disabled={disabled} invalid={invalidAmount}
              placeholder={`${currencyInfo(currency).symbol} —`}
              onChange={(text) => onChange?.({ answer, amount: text })}
            />
          </Field>
        </div>
      ) : null}
      {hint ? (
        <div style={{ ...TYPE.support, color: T.blueDeep, display: "flex", alignItems: "center", gap: SPACE[8] }}>
          <span aria-hidden="true" style={{ flex: "none", width: SPACE[6], height: SPACE[6], borderRadius: RADIUS.pill, background: T.blue }} />
          {hint}
        </div>
      ) : null}
    </div>
  );
}
