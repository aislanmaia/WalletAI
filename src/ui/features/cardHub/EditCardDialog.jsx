import { useEffect, useRef, useState } from "react";

import { T } from "../../tokens";
import { G } from "../../typography";
import { currencyInfo } from "../../money/currencyRegistry.js";
import { currencyUsesDotDecimal, readDotDecimalMoney } from "../../money/moneyInput.js";
import { MoneyInput } from "../../money/MoneyInput.jsx";
import {
  buildUpdateCreditCardPayload,
  formatCreditCardsApiError,
  formatLimitInputFromNumber,
  scheduledCycleChange,
} from "../../data/creditCardsAdapter.js";
import { HubDialog } from "./HubDialog.jsx";
import { DeleteCardDialog } from "../cardHome/archive/DeleteCardDialog.jsx";
import { ClosingDaySuggestion } from "../creditCards/ClosingDaySuggestion.jsx";
import { APPLY_FROM, CycleChangeOptions, ScheduledCycleNotice, applyFromToSend, cycleDaysChanged } from "../creditCards/CycleChangeOptions.jsx";

const field = { ...G, width: "100%", boxSizing: "border-box", border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px 12px", fontSize: 13, color: T.ink, background: T.surface };
const label = { ...G, display: "block", marginBottom: 5, fontSize: 11, fontWeight: 700, color: T.inkMid };
const validDay = (value) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 31;
/* O limite é lido na moeda do cartão (#284): em US$, "1,500.00" e "1,500" são 1500
   e o ambíguo é recusado; em R$, a regra de sempre. */
const validLimit = (value, currency) => !value || (currencyUsesDotDecimal(currency)
  ? readDotDecimalMoney(value).status === "ok"
  : /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value));
const limitToSend = (value, currency) => (currencyUsesDotDecimal(currency) && value ? readDotDecimalMoney(value).value : value);

/** Edits the fields supported by PATCH /credit-cards/{id}; the settling account is immutable here. */
/** `deleteCard` ({ loadCounts, onDelete, onArchiveInstead }) liga o botão "Excluir cartão" (TI.106, D95); sem ele o botão não existe. */
/** `focusField="limit"` ("Alterar limite", AJ.01) abre com o foco no campo de limite total; sem ele o foco fica no painel. */
export function EditCardDialog({ card, organizationId, isMobile, onSave, onCancelScheduled, onClose, focusField = null, deleteCard = null }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [brand, setBrand] = useState(card.brand ?? "");
  const [name, setName] = useState(card.description ?? "");
  const [last4, setLast4] = useState(card.last4 ?? "");
  const [limit, setLimit] = useState(formatLimitInputFromNumber(card.credit_limit));
  const [dueDay, setDueDay] = useState(String(card.due_day ?? ""));
  const [closingDay, setClosingDay] = useState(card.closing_day == null ? "" : String(card.closing_day));
  const [color, setColor] = useState(card.color ?? "");
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const [applyFrom, setApplyFrom] = useState(APPLY_FROM.NEXT);
  const [confirmRewrite, setConfirmRewrite] = useState(false);
  const limitRef = useRef(null);
  // Roda DEPOIS do efeito do `HubDialog` (filho), que põe o foco no painel: o campo escolhido fica com o foco.
  useEffect(() => { if (focusField === "limit") limitRef.current?.focus(); }, [focusField]);
  const originalDays = { dueDay: card.due_day, closingDay: card.closing_day };
  const daysChanged = cycleDaysChanged(originalDays, dueDay, closingDay);

  const canSave = brand.trim().length >= 2 && brand.trim().length <= 50 && name.trim().length > 0
    && /^\d{4}$/.test(last4) && validDay(dueDay)
    && validDay(closingDay) && validLimit(limit.trim(), card.currency)
    && (!color || /^#[0-9a-fA-F]{6}$/.test(color))
    && !(daysChanged && applyFrom === APPLY_FROM.ALL && !confirmRewrite)
    && !cancelling;

  async function submit(event) {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave(buildUpdateCreditCardPayload({
        organizationId,
        brand: brand.trim(),
        displayName: name.trim(),
        last4Digits: last4,
        limitInput: limitToSend(limit.trim(), card.currency),
        dueDay,
        closingDay,
        color: color || undefined,
        applyFrom: applyFromToSend(originalDays, dueDay, closingDay, applyFrom, confirmRewrite),
      }));
      onClose();
    } catch (cause) {
      setError(formatCreditCardsApiError(cause));
    } finally {
      setSaving(false);
    }
  }

  async function cancelScheduled() {
    setCancelling(true);
    try {
      await onCancelScheduled();
    } finally {
      setCancelling(false);
    }
  }

  const formId = `edit-card-${card.id}`;
  const input = (title, value, setValue, extra = {}) => <label style={{ minWidth: 0 }}>
    <span style={label}>{title}</span>
    <input value={value} onChange={(event) => setValue(event.target.value)} style={field} {...extra} />
  </label>;

  return <>
  <HubDialog writes title="Editar cartão" isMobile={isMobile} onClose={confirmingDelete ? undefined : onClose} footer={
    <div style={{ padding: "14px 20px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "flex-end", gap: 8 }}>
      <button type="button" onClick={onClose} disabled={saving} style={{ ...field, width: "auto", cursor: "pointer" }}>Cancelar</button>
      <button type="submit" form={formId} disabled={!canSave || saving}
        style={{ ...G, border: 0, borderRadius: 9, background: T.green, color: "#fff", padding: "10px 16px", fontSize: 12, fontWeight: 700, opacity: !canSave || saving ? 0.5 : 1, cursor: !canSave || saving ? "not-allowed" : "pointer" }}>
        {saving ? "Salvando…" : "Salvar alterações"}
      </button>
    </div>
  }>
    <form id={formId} onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14, padding: "18px 20px" }}>
      {input("Banco ou bandeira", brand, setBrand, { maxLength: 50, required: true })}
      {input("Nome do cartão", name, setName, { maxLength: 255 })}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
        {input("4 últimos dígitos", last4, (value) => setLast4(value.replace(/\D/g, "").slice(0, 4)), { inputMode: "numeric", maxLength: 4, required: true })}
        <label><span style={label}>Limite total ({currencyInfo(card.currency).symbol})</span>
          <MoneyInput ref={limitRef} value={limit} currency={card.currency} onValueChange={setLimit} placeholder="Não cadastrado" style={field} />
        </label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
        {input("Dia do vencimento", dueDay, setDueDay, { inputMode: "numeric", maxLength: 2, required: true })}
        {input("Dia do fechamento", closingDay, setClosingDay, { inputMode: "numeric", maxLength: 2, placeholder: "ex: 3", required: true })}
        <div style={{ gridColumn: "1 / -1" }}><ClosingDaySuggestion dueDay={dueDay} closingDay={closingDay} onUse={setClosingDay} /></div>
      </div>
      <ScheduledCycleNotice scheduled={scheduledCycleChange(card)} onCancel={onCancelScheduled && cancelScheduled} disabled={saving} />
      {daysChanged && <CycleChangeOptions applyFrom={applyFrom} setApplyFrom={setApplyFrom} confirmRewrite={confirmRewrite} setConfirmRewrite={setConfirmRewrite} />}
      {input("Cor do cartão (opcional)", color, setColor, { placeholder: "#RRGGBB", maxLength: 7 })}
      {error && <div role="alert" style={{ ...G, color: T.red, fontSize: 12 }}>{error}</div>}
      <p style={{ ...G, margin: 0, fontSize: 11, lineHeight: 1.5, color: T.inkLight }}>
        Deixe o limite vazio para manter o valor atual. O dia de fechamento é obrigatório.
      </p>
      {deleteCard ? (
        <button type="button" disabled={saving} onClick={() => setConfirmingDelete(true)}
          style={{ ...G, alignSelf: "flex-start", border: 0, background: "none", padding: 0, cursor: "pointer", color: T.redDeep, fontSize: 12, fontWeight: 700 }}>Excluir cartão</button>
      ) : null}
    </form>
  </HubDialog>
  {deleteCard && confirmingDelete ? (
    <DeleteCardDialog card={card} isMobile={isMobile} loadCounts={deleteCard.loadCounts} onArchiveInstead={deleteCard.onArchiveInstead}
      onConfirm={async () => { const result = await deleteCard.onDelete(); if (result?.ok) onClose?.(); return result; }}
      onClose={() => setConfirmingDelete(false)} />
  ) : null}
  </>;
}
