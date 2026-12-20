import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, X } from "lucide-react";

import { T } from "../../tokens";
import { G, NUM } from "../../typography";
import { M_MONO } from "../moodV4";
import { CARD_BRAND_OPTIONS } from "../../data/creditCardsAdapter.js";
import { currencyInfo } from "../../money/currencyRegistry.js";
import { MoneyInput } from "../../money/MoneyInput.jsx";
import { ClientAccountStrip } from "../clientView/ClientAccountStrip.jsx";
import { ClosingDaySuggestion } from "./ClosingDaySuggestion.jsx";
import { isValidMonthDay } from "./closingDay.js";
import { APPLY_FROM, CycleChangeOptions, ScheduledCycleNotice, cycleDaysChanged } from "./CycleChangeOptions.jsx";

/**
 * Campo de texto do sheet.
 *
 * Definido no escopo do MÓDULO de propósito: enquanto morava dentro de
 * `CardFormSheet`, cada tecla criava um tipo de componente novo, o React
 * desmontava o `<input>` e remontava outro — o campo perdia o foco a cada
 * caractere e só o primeiro era aceito. Ver `CardFormSheet.rtl.test.jsx`.
 */
function FI({ val, set, ph, type = "text", inputMode, maxLength, label, required = false }) {
  return (
    <div
      style={{ display: "flex", alignItems: "center", padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: 9, background: T.surface, transition: "border-color 0.15s" }}
      onFocusCapture={(e) => (e.currentTarget.style.borderColor = T.blue)}
      onBlurCapture={(e) => (e.currentTarget.style.borderColor = T.border)}
    >
      <input
        value={val}
        onChange={(e) => set(e.target.value)}
        placeholder={ph}
        aria-label={label}
        aria-required={required || undefined}
        type={type}
        inputMode={inputMode}
        maxLength={maxLength}
        style={{ ...G, flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 13, color: T.ink }}
      />
    </div>
  );
}

/**
 * Sheet "Adicionar / Editar cartão" usado por `cardHub/CreateCardDialog`.
 *
 * Permanece "stateless": todo o estado de rascunho (`draft*`), os handlers
 * de salvar/atualizar/cancelar, e flags de loading/erro/sucesso são
 * controlados pelo pai. Apresentação reage só via props.
 *
 * `cycleChange` (só na edição) leva o que o pai guarda sobre a mudança de vencimento/fechamento:
 * `original` (dias de hoje), `scheduled` (mudança já agendada) e o estado da
 * escolha `applyFrom` / `confirmRewrite`.
 */
export function CardFormSheet({
  open,
  isMobile,
  isEdit,
  draftIssuer,
  setDraftIssuer,
  draftName,
  setDraftName,
  draftLast4,
  setDraftLast4,
  draftBrand,
  setDraftBrand,
  draftLimit,
  setDraftLimit,
  draftDueDay,
  setDraftDueDay,
  draftClosingDay,
  setDraftClosingDay,
  draftSuccess,
  saving,
  error,
  onSave,
  onUpdate,
  onCancel,
  cycleChange = null,
  /** Moeda do limite (#315): a do cartão na edição; na criação, a base da organização
   *  (o cartão nasce na conta padrão). `null` = não se sabe — o campo fica sem símbolo
   *  em vez de afirmar "R$". */
  currency = null,
}) {
  const panelRef = useRef(null);
  const latest = useRef({ onCancel, saving });
  useEffect(() => { latest.current = { onCancel, saving }; });
  // Mesmo contrato dos outros diálogos do app (HubDialog): Esc fecha e o foco entra no painel.
  // Esc não fecha enquanto salva (a resposta chegaria a um formulário já descartado) nem quando outro elemento já o tratou.
  // O foco só entra ao abrir: `onCancel` muda a cada render do pai e refocar o painel tiraria o foco do campo a cada tecla.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || latest.current.saving) return;
      latest.current.onCancel?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => { if (open) panelRef.current?.focus(); }, [open]);
  if (!open) return null;
  // `last4` precisa estar completo: o backend exige exatamente 4 dígitos e
  // salvar com 1..3 só devolveria erro de validação.
  const daysChanged = isEdit && cycleDaysChanged(cycleChange?.original, draftDueDay, draftClosingDay);
  // Reescrever o passado só com a confirmação explícita.
  const rewriteUnconfirmed = daysChanged && cycleChange?.applyFrom === APPLY_FROM.ALL && !cycleChange?.confirmRewrite;
  const canSave =
    draftIssuer && draftName && String(draftLast4).length === 4 && draftLimit && isValidMonthDay(draftDueDay) && isValidMonthDay(draftClosingDay) && !rewriteUnconfirmed;

  const inner = (
    <>
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexShrink: 0, gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...G, fontSize: 14, fontWeight: 800, color: T.ink }}>
            {isEdit ? "Editar cartão" : "Adicionar cartão"}
          </div>
          {isEdit && (
            <div style={{ ...G, fontSize: 12, fontWeight: 500, color: T.inkMid, marginTop: 5, lineHeight: 1.45 }}>
              Atualize nome, limite e datas. Alterar os 4 dígitos afeta como o cartão é identificado nas transações.
            </div>
          )}
        </div>
        <button type="button" onClick={onCancel} aria-label="Fechar"
          style={{ background: T.grayLight, border: "none", cursor: "pointer", padding: 7, borderRadius: 8, display: "flex", flexShrink: 0 }}>
          <X size={14} color={T.inkMid} />
        </button>
      </div>
      <ClientAccountStrip isMobile={isMobile} />
      <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "20px", display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Preview card stub */}
        <div style={{ height: 96, borderRadius: 14, background: "linear-gradient(135deg,#374151,#6B7280)", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "14px 18px", position: "relative", overflow: "hidden", marginBottom: 4 }}>
          <div style={{ position: "absolute", top: -20, right: -20, width: 100, height: 100, borderRadius: "50%", background: "rgba(255,255,255,0.06)" }} />
          <div style={{ ...G, fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.14em" }}>
            {draftIssuer || "BANCO"}
          </div>
          <div style={{ ...M_MONO, ...NUM, fontSize: 13, color: "rgba(255,255,255,0.6)", letterSpacing: "0.18em" }}>
            ···· ···· ···· {draftLast4 || "····"}
          </div>
          <div style={{ ...G, fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.9)" }}>
            {draftName || "Nome do cartão"}
          </div>
        </div>
        <div>
          <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>Banco / Emissor *</div>
          <FI val={draftIssuer} set={setDraftIssuer} ph="ex: Nubank, Itaú, Bradesco…" label="Banco / Emissor" required />
        </div>
        <div>
          <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>Nome do cartão *</div>
          <FI val={draftName} set={setDraftName} ph="ex: Nubank Roxinho, Personnalité…" label="Nome do cartão" required />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>4 últimos dígitos *</div>
            {/* Só dígitos e no máximo 4: o backend exige exatamente 4 e
                devolveria 422 para qualquer outra coisa. */}
            <FI
              val={draftLast4}
              set={(v) => setDraftLast4(String(v).replace(/\D/g, "").slice(0, 4))}
              ph="1234"
              inputMode="numeric"
              maxLength={4}
              label="4 últimos dígitos"
              required
            />
          </div>
          <div>
            <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>Bandeira</div>
            <div style={{ display: "flex", flexDirection: "column", position: "relative" }}>
              <select value={draftBrand} onChange={(e) => setDraftBrand(e.target.value)}
                style={{ ...G, padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: 9, background: T.surface, fontSize: 13, color: T.ink, cursor: "pointer", appearance: "none" }}>
                {CARD_BRAND_OPTIONS.map((b) => <option key={b}>{b}</option>)}
              </select>
              <ChevronDown size={13} color={T.inkLight}
                style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
            </div>
          </div>
        </div>
        <div>
          <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>Limite total *</div>
          <div style={{ display: "flex", alignItems: "center", padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: 9, background: T.surface }}
            onFocusCapture={(e) => (e.currentTarget.style.borderColor = T.blue)}
            onBlurCapture={(e) => (e.currentTarget.style.borderColor = T.border)}>
            {currency ? (
              <span style={{ ...G, fontSize: 13, fontWeight: 700, color: T.inkLight, marginRight: 4 }}>{currencyInfo(currency).symbol}</span>
            ) : null}
            <MoneyInput value={draftLimit} currency={currency} onValueChange={setDraftLimit} placeholder="0,00" aria-label="Limite total" aria-required="true"
              style={{ ...G, ...NUM, flex: 1, border: "none", outline: "none", background: "transparent", fontSize: 13, color: T.ink }} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
          <div>
            <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>Dia do vencimento *</div>
            <FI val={draftDueDay} set={setDraftDueDay} ph="ex: 10" type="number" label="Dia do vencimento" required />
          </div>
          <div>
            <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 7 }}>Dia do fechamento *</div>
            <FI val={draftClosingDay} set={setDraftClosingDay} ph="ex: 3" type="number" label="Dia do fechamento" required />
          </div>
        </div>
        {String(draftClosingDay).trim() !== "" && !isValidMonthDay(draftClosingDay) && (
          <div role="alert" style={{ ...G, fontSize: 11, color: T.red, marginTop: -4 }}>Informe um dia do fechamento de 1 a 31.</div>
        )}
        <ClosingDaySuggestion dueDay={draftDueDay} closingDay={draftClosingDay} onUse={setDraftClosingDay} />
        {isEdit && <ScheduledCycleNotice scheduled={cycleChange?.scheduled} onCancel={cycleChange?.onCancelScheduled} disabled={saving} />}
        {daysChanged && (
          <CycleChangeOptions
            applyFrom={cycleChange.applyFrom}
            setApplyFrom={cycleChange.setApplyFrom}
            confirmRewrite={cycleChange.confirmRewrite}
            setConfirmRewrite={cycleChange.setConfirmRewrite}
          />
        )}
        <div style={{ background: T.blueLight, border: `1px solid ${T.blue}22`, borderRadius: 10, padding: "10px 14px" }}>
          <div style={{ ...G, fontSize: 11, color: T.blue, lineHeight: 1.65 }}>
            💡 <strong>Dica financeira:</strong> O dia do fechamento define o início do período de compras. Compras feitas logo após o fechamento têm mais prazo para pagamento.
          </div>
        </div>
      </div>
      <div style={{ padding: "14px 20px", borderTop: `1px solid ${T.border}`, flexShrink: 0 }}>
        {error && (
          <div style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, border: `1px solid ${T.red}22`, borderRadius: 10, padding: "10px 12px", marginBottom: 12, lineHeight: 1.5 }}>
            {error}
          </div>
        )}
        <button type="button" onClick={isEdit ? onUpdate : onSave} disabled={!canSave || saving}
          style={{ ...G, width: "100%", padding: "13px", borderRadius: 10, border: "none", background: draftSuccess ? T.green : (!canSave || saving) ? T.inkFaint : T.ink, color: "#fff", fontSize: 13, fontWeight: 700, cursor: canSave ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, transition: "background 0.2s" }}>
          {draftSuccess
            ? <><Check size={14} /> {isEdit ? "Alterações salvas!" : "Cartão adicionado!"}</>
            : (isEdit ? "Salvar alterações" : "Adicionar cartão")}
        </button>
      </div>
    </>
  );

  if (isMobile) {
    return createPortal(
      <div style={{ position: "fixed", inset: 0, zIndex: 400, overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
        <div onClick={onCancel} style={{ position: "absolute", inset: 0, background: "rgba(15,23,35,0.5)" }} />
        <div ref={panelRef} role="dialog" aria-modal="true" aria-label={isEdit ? "Editar cartão" : "Adicionar cartão"} tabIndex={-1} style={{ outline: "none", position: "relative", background: T.surface, borderRadius: "24px 24px 0 0", maxHeight: "95dvh", display: "flex", flexDirection: "column", animation: "sheetUp 0.5s cubic-bezier(0.32,0.72,0,1) both" }}>
          <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 4px" }}>
            <div style={{ width: 36, height: 4, borderRadius: 99, background: T.inkFaint }} />
          </div>
          {inner}
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 400, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div onClick={onCancel} style={{ position: "absolute", inset: 0, background: "rgba(15,23,35,0.38)" }} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={isEdit ? "Editar cartão" : "Adicionar cartão"} tabIndex={-1} style={{ outline: "none", position: "relative", width: 460, maxHeight: "88dvh", background: T.surface, borderRadius: 18, boxShadow: T.dark, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {inner}
      </div>
    </div>,
    document.body,
  );
}
