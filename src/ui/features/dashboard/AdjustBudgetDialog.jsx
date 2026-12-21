import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { T } from "../../tokens";
import { G } from "../../typography";
import { BottomSheet } from "../../components/BottomSheet.jsx";
import { ClientAccountStrip } from "../clientView/ClientAccountStrip.jsx";
import { deleteBudgetMonthLimit, notifyBudgetsChanged, setBudgetMonthLimit, updateBudget } from "../../../api/budgets";
import { MoneyInput } from "../../money/MoneyInput.jsx";
import { parseBudgetAmountInput } from "../../data/budgetsAdapter.js";
import { currencyInfo } from "../../money/currencyRegistry.js";
import { BudgetSuggestionPills } from "../budgets/BudgetSuggestionPills.jsx";
import { monthName, moneyRound } from "./overviewAlertsView.js";

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
const cents = (n) => Math.round(Number(n) * 100);

/**
 * Esc e Tab da janela (computador) são tratados NA JANELA (fase de captura), antes da gaveta que está
 * por baixo: assim Esc fecha só esta decisão e o Tab não escapa para a gaveta.
 */
function useDialogKeys(ref, onEscape) {
  const escRef = useRef(onEscape);
  escRef.current = onEscape;
  useEffect(() => {
    const trigger = document.activeElement;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        escRef.current();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const items = Array.from(ref.current.querySelectorAll(FOCUSABLE));
      if (items.length === 0) return;
      e.stopPropagation();
      const first = items[0];
      const last = items[items.length - 1];
      const inside = ref.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (trigger && document.contains(trigger) && typeof trigger.focus === "function") trigger.focus();
    };
  }, [ref]);
}

/** Texto do campo para um valor: inteiro sem centavos ("600"), com centavos só quando houver ("577,50"). */
export function amountText(value, currency) {
  const places = currency ? currencyInfo(currency).decimalPlaces : 2;
  const n = Number(value);
  const whole = Math.round(n * 100) % 100 === 0;
  const digits = whole ? 0 : places;
  return n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * Sugestões de limite (pílulas abaixo do campo). PONTO DE EXTENSÃO: novas sugestões entram aqui
 * (a segunda pílula da prancha, "R$ 700", depende de regra do Owner e fica de fora por ora).
 * Cada item: `{ key, label, amount }`. Sem o dado (ex.: sem média), a sugestão não existe.
 */
export function budgetSuggestions(budget) {
  const list = [];
  const average = budget.average ? Number(budget.average.amount) : NaN;
  if (Number.isFinite(average) && average > 0) {
    list.push({ key: "average", label: `Sua média: ${moneyRound(budget.average)}`, amount: average });
  }
  return list;
}

/**
 * O que gravar, na ordem. "Só este mês" = PUT do mês. "Daqui em diante" = limite normal novo:
 * valor DIFERENTE do normal → PATCH (o servidor apaga junto o ajuste do mês corrente e dos futuros);
 * valor IGUAL ao normal o servidor NÃO considera limite novo e preserva o ajuste, então, havendo ajuste
 * neste mês, só o DELETE do ajuste devolve o limite normal.
 */
export function planBudgetSave({ scope, value, baseAmount, hasMonthLimit }) {
  if (scope === "month") return ["put-month"];
  if (hasMonthLimit && cents(value) === cents(baseAmount)) return ["delete-month"];
  return ["patch"];
}

/**
 * "Ajustar orçamento" (#377): decisão com o limite de hoje, o gasto do mês, o novo limite (já com o
 * limite atual) e "vale para". No computador é janela no meio da tela; no celular, a folha nativa
 * (puxador, título, "Fechar"). Os avisos se atualizam sozinhos: as chamadas avisam a tela.
 */
export function AdjustBudgetDialog({ alert, budget, organizationId, asOfDate, isMobile, onClose }) {
  const b = alert.budget;
  const month = monthName(asOfDate);
  const today = String(asOfDate).slice(0, 10);
  const monthKey = today.slice(0, 7);
  const currency = b.limit?.currency ?? null;
  const hasMonthLimit = budget.monthLimit?.month === monthKey;
  const [text, setText] = useState(() => (b.limit && Number.isFinite(Number(b.limit.amount)) ? amountText(b.limit.amount, currency) : ""));
  const [scope, setScope] = useState("month");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const ref = useRef(null);
  const inputRef = useRef(null);
  const suggestions = budgetSuggestions(b);
  const value = parseBudgetAmountInput(text, currency);
  const canSave = value > 0 && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      for (const step of planBudgetSave({ scope, value, baseAmount: budget.baseAmount, hasMonthLimit })) {
        if (step === "put-month") await setBudgetMonthLimit(budget.id, organizationId, monthKey, value);
        else if (step === "delete-month") await deleteBudgetMonthLimit(budget.id, organizationId, monthKey);
        else await updateBudget(budget.id, organizationId, { amount: value }, today);
      }
      onClose();
    } catch {
      setError("Não foi possível salvar. Tente de novo.");
      setSaving(false);
      // O que foi gravado antes do erro conta: relê para o card refletir o estado real.
      notifyBudgetsChanged();
    }
  };

  const monthLabel = `Só ${month}`;
  const onwardLabel = isMobile ? "Daqui em diante" : `${month[0].toUpperCase()}${month.slice(1)} em diante`;
  const symbol = currency ? currencyInfo(currency).symbol : "";
  const hoje = isMobile ? `Hoje: ${moneyRound(b.limit)}` : `Hoje: ${moneyRound(b.limit)} por mês`;
  const title = `Ajustar orçamento de ${alert.category.name}`;
  // Na prancha o campo tem `height: 48` (52 no celular) em caixa de conteúdo + borda de 2px: 52/56 de fora a fora.
  const fieldH = isMobile ? 56 : 52;
  const fieldFont = isMobile ? 22 : 20;

  useEffect(() => { inputRef.current?.focus(); if (!isMobile) inputRef.current?.select(); }, []);

  const field = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label htmlFor="adjust-budget-amount" style={{ ...G, fontSize: 13, fontWeight: 600, color: T.ink }}>Novo limite mensal</label>
      <div style={{ display: "flex", alignItems: "center", gap: 8, height: fieldH, boxSizing: "border-box", padding: "0 14px", border: `2px solid ${T.ink}`, borderRadius: isMobile ? 12 : 10 }}>
        <span style={{ ...G, fontSize: fieldFont, fontWeight: 600, color: T.inkGhost }}>{symbol}</span>
        <MoneyInput
          id="adjust-budget-amount"
          ref={inputRef}
          currency={currency}
          value={text}
          onValueChange={setText}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }}
          style={{ ...G, flex: 1, minWidth: 0, width: "100%", border: "none", outline: "none", fontSize: fieldFont, fontWeight: 600, background: "transparent", color: T.ink }}
        />
      </div>
    </div>
  );
  const pills = <BudgetSuggestionPills suggestions={suggestions} isMobile={isMobile} onPick={(amount) => setText(amountText(amount, currency))} />;
  const errorLine = error ? <div role="alert" style={{ ...G, fontSize: 13, color: T.red }}>{error}</div> : null;

  if (isMobile) {
    const segment = (key, label) => (
      <button
        key={key}
        type="button"
        aria-pressed={scope === key}
        onClick={() => setScope(key)}
        style={{ ...G, height: 44, border: "none", cursor: "pointer", fontSize: 14, fontWeight: 600, background: scope === key ? T.ink : T.surface, color: scope === key ? "#fff" : T.ink }}
      >
        {label}
      </button>
    );
    return (
      <BottomSheet title={title} closeLabel="Fechar" testIdPrefix="adjust-sheet" writes="change" trapFocus native sheetHeight="62dvh" dismissible={!saving} onClose={onClose}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1, minHeight: 0 }}>
          <span style={{ ...G, marginTop: 0, fontSize: 13, color: T.inkLight, textAlign: "center" }}>{hoje} · gasto em {month}: {moneyRound(b.spent)}</span>
          {field}
          {pills}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", border: `1px solid ${T.border}`, borderRadius: 12, overflow: "hidden" }}>
            {segment("month", monthLabel)}
            {segment("onward", onwardLabel)}
          </div>
          {errorLine}
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            style={{ ...G, height: 48, border: "none", borderRadius: 12, background: T.ink, color: "#fff", fontSize: 15, fontWeight: 600, marginTop: "auto", cursor: canSave ? "pointer" : "default", opacity: canSave ? 1 : 0.5 }}
          >
            Salvar
          </button>
        </div>
      </BottomSheet>
    );
  }

  return <DesktopDialog title={title} saving={saving} onClose={onClose} dialogRef={ref}>
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <h2 style={{ ...G, margin: 0, fontSize: 20, fontWeight: 700, color: T.ink }}>{title}</h2>
      <span style={{ ...G, fontSize: 13, color: T.inkLight }}>{hoje} · gasto em {month}: {moneyRound(b.spent)}</span>
    </div>
    <ClientAccountStrip style={{ width: "auto", margin: "0 -28px" }} />
    {field}
    {pills}
    <fieldset style={{ margin: 0, padding: 0, border: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <legend style={{ ...G, fontSize: 13, fontWeight: 600, color: T.ink, padding: 0, marginBottom: 8 }}>Vale para</legend>
      {[["month", monthLabel], ["onward", onwardLabel]].map(([key, label]) => (
        <label key={key} style={{ ...G, display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: T.ink, cursor: "pointer" }}>
          <input type="radio" name="adjust-scope" checked={scope === key} onChange={() => setScope(key)} />
          {label}
        </label>
      ))}
    </fieldset>
    {errorLine}
    <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
      <button type="button" onClick={onClose} disabled={saving} style={{ ...G, height: 44, borderRadius: 10, padding: "0 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", border: `1px solid ${T.border}`, background: T.surface, color: T.ink }}>
        Cancelar
      </button>
      <button type="button" onClick={save} disabled={!canSave} style={{ ...G, height: 44, borderRadius: 10, padding: "0 16px", fontSize: 14, fontWeight: 600, cursor: canSave ? "pointer" : "default", border: "none", background: T.ink, color: "#fff", opacity: canSave ? 1 : 0.5 }}>
        Salvar
      </button>
    </div>
  </DesktopDialog>;
}

/** Janela do computador (prancha: 460, raio 18, padding 26/28, espaço 18, borda e sombra). */
function DesktopDialog({ title, saving, onClose, dialogRef, children }) {
  useDialogKeys(dialogRef, () => { if (!saving) onClose(); });
  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 80, display: "flex", justifyContent: "center", alignItems: "center" }}>
      <div aria-hidden onClick={() => { if (!saving) onClose(); }} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)" }} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ position: "relative", width: 460, maxWidth: "92vw", boxSizing: "border-box", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 18, boxShadow: "0 16px 48px rgba(0,0,0,0.12)", padding: "26px 28px", display: "flex", flexDirection: "column", gap: 18 }}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
