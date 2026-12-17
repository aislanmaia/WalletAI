import React, { useEffect, useRef, useState } from "react";

import { addInstitutionFlow, answerFlow, previewFlowAnswer } from "../../../../api/portfolio";
import { newIdempotencyKey } from "../../../../api/idempotency";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { RADIUS, SIZE, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { useClientView } from "../../clientView/clientViewContext.js";
import { Field } from "../../debts/create/fields.jsx";
import { fmtDate, fmtMoney, monthName } from "../model/portfolioFormat.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { DialogFrame, toDecimal } from "./CheckValueDialog.jsx";
import { FlowAnswerField } from "./FlowAnswerField.jsx";
import { GainText } from "./GainText.jsx";
import { investmentErrorView, showPortfolioNotice } from "./portfolioNotice.jsx";

const GENERIC = "Não foi possível salvar. Tente de novo.";
const NO_NAME = "Seu cliente";
const FIELDS = ["flow_answer", "flow_amount", "as_of", "account"];
/** Os campos do corpo do E16 (`direction`, `amount`, `occurred_on`) são, na janela, a pergunta, o quanto e a data. */
const E16_FIELD = Object.freeze({ direction: "flow_answer", amount: "flow_amount", occurred_on: "as_of" });

/** O aviso do modo “declaração” (R-I22, T22/L10): “Registrado: você colocou R$ 500,00 em XP em 15/12.” + efeito no valor. */
export function declarationNoticeText({ direction, amount, institutionShortName, on, today, audience = "self", clientName = null }) {
  const who = audience === "consultant" ? (typeof clientName === "string" && clientName.trim() ? clientName : NO_NAME) : "você";
  const money = fmtMoney(amount);
  const when = fmtDate(on, today);
  const sentence = direction === "withdrew" ? `${who} tirou ${money} de ${institutionShortName} em ${when}.` : `${who} colocou ${money} em ${institutionShortName} em ${when}.`;
  return `Registrado: ${sentence} O valor fica estimado até você conferir.`;
}

const labelStyle = { ...TYPE.link, color: T.ink };

/**
 * Responder um mês passado e dizer que colocou ou tirou dinheiro (B8 CF30–CF34, B1 R-I22; Q-C5).
 *
 * - `mode="past"` (padrão): “Responder outubro”. `check` = `{check_id, month, period_start, period_end}` (E11
 *   `pending_answers[]` ou E1 `missing_answers[]`). Prévia pelo servidor (E15p: “Rendeu em outubro: +R$ 159,30 · 0,83%”;
 *   o FE não calcula) e grava por E15. As 3 respostas valem; “Salvar resposta”. Aviso “Resposta de outubro salva.” + Desfazer.
 * - `mode="declaration"`: “Colocou ou tirou dinheiro?” sem conferir (E16). `institutions` = as da carteira (com uma só,
 *   já vem escolhida); só “Coloquei” e “Tirei”; “Quanto” e “Quando” (padrão hoje). Não é conferência: o valor fica estimado.
 *
 * 422/409 do servidor aparecem no campo certo (A8). Desfazer = o `undo` da resposta; relê a Carteira depois de gravar.
 */
export function PastFlowAnswerDialog({
  organizationId, mode = "past", check = null, institutionName = null, institutionShortName = null, currency = "BRL", institutions = [], accountId = null,
  today = null, audience = null, clientName = null, isMobile = false, onClose, onSaved = null, router = null, arrivePath = null,
}) {
  const clientView = useClientView();
  const voice = audience ?? (clientView.isClientView ? "consultant" : "self");
  const declaration = mode === "declaration";
  const initialAccount = accountId ?? (institutions.length === 1 ? institutions[0].account_id : "");
  const [account, setAccount] = useState(initialAccount);
  const [answer, setAnswer] = useState(null);
  const [amount, setAmount] = useState("");
  const [on, setOn] = useState(today);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const keyRef = useRef(null);

  // Conta pré-escolhida que não está na lista: vale o nome e a moeda que vieram nas props (nunca “em undefined”).
  const chosen = declaration ? institutions.find((i) => i.account_id === account) ?? (account ? { account_id: account, name: institutionName ?? institutionShortName, short_name: institutionShortName, currency } : null) : null;
  const cur = declaration ? chosen?.currency ?? currency : currency;
  const accountOptions = declaration && accountId && !institutions.some((i) => i.account_id === accountId) ? [...institutions, chosen ?? { account_id: accountId, name: institutionName ?? institutionShortName ?? "Instituição", short_name: institutionShortName, currency }] : institutions;
  const needsAmount = answer === "added" || answer === "withdrew";
  const amountDecimal = needsAmount ? toDecimal(amount, cur) : null;

  // Prévia do servidor (E15p): só quando a resposta está completa. Nada é calculado aqui.
  useEffect(() => {
    if (declaration || !check?.check_id || !answer || (needsAmount && amountDecimal == null)) { setPreview(null); return undefined; }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewFlowAnswer(organizationId, check.check_id, { flow_answer: answer, flow_amount: needsAmount ? amountDecimal : null }, { signal: controller.signal })
        .then(setPreview)
        .catch(() => {});
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [declaration, organizationId, check?.check_id, answer, needsAmount, amountDecimal]);

  const change = ({ answer: nextAnswer, amount: nextAmount }) => {
    keyRef.current = null;
    setErrors({});
    setAnswer(nextAnswer);
    setAmount(nextAmount);
  };

  const submit = async () => {
    if (saving) return;
    const next = {};
    if (declaration && !account) next.account = "Informe onde está o dinheiro.";
    if (!answer) next.flow_answer = "Escolha uma resposta.";
    else if (needsAmount && (amountDecimal == null || Number(amountDecimal) <= 0)) next.flow_amount = answer === "withdrew" ? "Informe quanto tirou." : "Informe quanto colocou.";
    if (declaration && on && today && on > today) next.as_of = "A data não pode ser depois de hoje.";
    if (Object.keys(next).length) { setErrors(next); return; }
    keyRef.current = keyRef.current ?? newIdempotencyKey();
    setSaving(true);
    setErrors({});
    try {
      let res;
      let text;
      let ids;
      if (declaration) {
        res = await addInstitutionFlow(organizationId, account, { direction: answer, amount: amountDecimal, occurred_on: on }, { idempotencyKey: keyRef.current });
        text = declarationNoticeText({ direction: answer, amount: { amount: amountDecimal, currency: cur }, institutionShortName: chosen?.short_name ?? chosen?.name, on, today, audience: voice, clientName });
        ids = { id: `flow:${res.flow_id}`, accountId: account };
      } else {
        res = await answerFlow(organizationId, check.check_id, { flow_answer: answer, flow_amount: needsAmount ? amountDecimal : null });
        text = `Resposta de ${monthName(check.month) ?? "mês"} salva.`;
        ids = { id: `answer:${res.answer_id}`, accountId: res.institution?.account_id ?? null };
      }
      keyRef.current = null;
      notifyPortfolioChanged(organizationId, { accountId: ids.accountId });
      showPortfolioNotice({ id: ids.id, text, undo: res.undo, organizationId, accountId: ids.accountId, isMobile, router, arrivePath });
      onSaved?.(res);
      onClose?.();
    } catch (error) {
      const view = investmentErrorView(error, { answer, today });
      const mapped = declaration ? E16_FIELD[view.field] ?? view.field : view.field;
      const field = FIELDS.includes(mapped) ? mapped : "general";
      // F32: na declaração a data tem de ser DEPOIS da última conferência (a do E13 pode ser a mesma data).
      const text = declaration && view.code === "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST" ? `A data precisa ser depois da última conferência (${fmtDate(view.params?.last_checked_on, today)}).` : view.text;
      setErrors({ [field]: text ?? GENERIC });
    } finally {
      setSaving(false);
    }
  };

  const month = !declaration ? monthName(check?.month) : null;
  const title = declaration ? "Colocou ou tirou dinheiro?" : `Responder ${month ?? "mês"}`;
  const subtitle = declaration ? null : `${institutionName ?? institutionShortName ?? ""} · de ${fmtDate(check?.period_start, today)} a ${fmtDate(check?.period_end, today)}`;
  const footer = (
    <>
      <Btn variant="outGray" size={isMobile ? "xl" : "md"} disabled={saving} onClick={onClose}>Cancelar</Btn>
      <Btn variant="dark" size={isMobile ? "xl" : "md"} disabled={saving} onClick={submit}>{saving ? "Salvando…" : declaration ? "Salvar" : "Salvar resposta"}</Btn>
    </>
  );

  return (
    <DialogFrame title={title} subtitle={subtitle} ariaLabel={title} width={SIZE.dialog} isMobile={isMobile} mobile="sheet" busy={saving} onClose={onClose} footer={footer}>
      {declaration ? (
        <Field label="Onde?" htmlFor="flow-account" error={errors.account}>
          <select id="flow-account" value={account} disabled={saving || accountOptions.length === 1} onChange={(e) => { setAccount(e.target.value); setErrors({}); }}
            style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), height: isMobile ? 48 : 44 /* tokens-ok: CONTROL_H.xl / lg */, padding: `0 ${SPACE[12]}px`, borderRadius: RADIUS.control, border: `1px solid ${T.border}`, background: T.surface, color: T.ink }}>
            <option value="">{accountOptions.length === 1 ? "" : "Escolha"}</option>
            {accountOptions.map((i) => <option key={i.account_id} value={i.account_id}>{i.name}</option>)}
          </select>
        </Field>
      ) : null}
      <FlowAnswerField
        audience={voice} clientName={clientName} since={declaration ? null : check?.period_start} until={declaration ? null : check?.period_end}
        answer={answer} amount={amount} currency={cur} institutionShortName={institutionShortName} today={today} isMobile={isMobile} disabled={saving}
        options={declaration ? ["added", "withdrew"] : ["added", "withdrew", "untouched"]}
        invalidAmount={Boolean(errors.flow_amount)} amountError={errors.flow_amount} idPrefix="past-flow" onChange={change}
      />
      {errors.flow_answer ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.flow_answer}</span> : null}
      {declaration ? (
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
          <label htmlFor="flow-date" style={labelStyle}>Quando?</label>
          <LocaleDatePicker id="flow-date" ariaLabel="Quando?" value={on} onChange={(value) => { setOn(value); setErrors({}); }} max={today} disabled={saving} variant={isMobile ? "mobile" : "desktop"} popoverMode="expand" />
          {errors.as_of ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.as_of}</span> : null}
        </div>
      ) : (
        <div data-rendeu style={{ ...TYPE.support, background: T.bg, color: T.inkMid, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px` }}>
          {`Rendeu em ${month ?? "mês"}: `}
          <GainText amount={preview?.gain ?? null} pct={preview?.percent ?? null} size="inline" missing="dash" arrow reason={preview?.reason ?? null} />
        </div>
      )}
      {errors.general ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.general}</div> : null}
    </DialogFrame>
  );
}

