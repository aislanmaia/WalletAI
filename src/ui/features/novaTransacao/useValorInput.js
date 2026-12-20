import { useCallback, useEffect, useRef, useState } from "react";

import { moneyDecimalsOf } from "../../money/moneyInput.js";
import { formatMoneyMinor, maskMoneyText } from "../../money/moneyMask.js";

/** Teto do campo em unidades menores da moeda (sete dígitos: R$ 99.999,99 / ¥ 9.999.999). */
const MAX_CENTS = 9999999;

/** Texto do campo na moeda dele ("1.234,56" em R$, "1,234.56" em US$, "1,234" em ¥); vazio para zero. */
function formatFromMinor(minor, currency) {
  return minor === 0 ? "" : formatMoneyMinor(String(minor), currency);
}

/** `minor` re-escalado de `from` para `to` casas, ou null se não for exato / passar do teto. */
function carryMinor(minor, from, to) {
  if (minor === 0 || from === to) return minor;
  if (to > from) {
    const up = minor * 10 ** (to - from);
    return up > MAX_CENTS ? null : up;
  }
  const div = 10 ** (from - to);
  return minor % div === 0 ? minor / div : null;
}

function inputHasSelection(el) {
  return (
    el &&
    typeof el.selectionStart === "number" &&
    typeof el.selectionEnd === "number" &&
    el.selectionStart !== el.selectionEnd
  );
}

/**
 * Input "banking-style" do campo Valor do drawer Nova Transação.
 * Mantém duas formas do mesmo número (inteiro em unidades menores da moeda do
 * campo — centavos; em ¥ são inteiros — + o texto mascarado na convenção dessa
 * moeda) e três caminhos de entrada (`cents` abaixo é sempre em unidades menores):
 *
 *  1. `handleAmountKey` — onKeyDown direto no <input>; faz digit-shift e
 *     trata Backspace/Delete com seleção.
 *  2. Listener global no document — quando o usuário digita dígitos com
 *     foco fora de qualquer input, foca o Valor e processa a tecla.
 *  3. `handleAmountPaste` — colar "1.234,56", "1234.56" ou "R$ 1.234,56".
 *
 * `onCancelInstallmentCalc` é chamado sempre que o usuário digita dígitos — o
 * caller é responsável por no-op-ar quando o modo não estiver ativo
 * (setInstallmentCalcOpen(false) é idempotente).
 */
export function useAmountInput({
  open,
  descFocused,
  onCancelInstallmentCalc,
  currency = "BRL",
}) {
  const decimals = moneyDecimalsOf(currency);
  const [store, setStore] = useState({ cents: 0, currency });
  const [pasteRefused, setPasteRefused] = useState(false);
  // Trocar de conta troca a moeda: o NÚMERO fica (R$ 12,50 → US$ 12.50), só as casas mudam.
  // Se o número não cabe exato na outra moeda (R$ 12,50 → ¥ 13, ou estoura o teto), o texto
  // fica como estava e `amountConflict` avisa — nunca arredonda nem corta em silêncio.
  let current = { cents: store.cents, currency: store.currency, kept: null };
  if (store.currency !== currency) {
    const carried = carryMinor(store.cents, moneyDecimalsOf(store.currency), decimals);
    if (carried != null) {
      current = { cents: carried, currency, kept: null };
      setStore({ cents: carried, currency });
    } else {
      current = { ...current, kept: formatFromMinor(store.cents, store.currency) };
    }
  }
  const amountConflict = current.kept != null;
  const cents = amountConflict ? 0 : current.cents;
  const amount = amountConflict ? current.kept : formatFromMinor(cents, currency);
  const amountInputRef = useRef(null);

  const setAmountCents = useCallback((next) => {
    const clamped = Math.max(0, Math.min(Number(next) || 0, MAX_CENTS));
    setStore({ cents: clamped, currency });
    setPasteRefused(false);
  }, [currency]);

  const resetAmount = useCallback(() => {
    setAmountCents(0);
  }, [setAmountCents]);

  const setAmountFromDecimal = useCallback(
    (decimal) => {
      if (decimal == null || decimal === "") {
        setAmountCents(0);
        return;
      }
      const nextCents = Math.round(Number(decimal) * 10 ** decimals);
      if (Number.isFinite(nextCents)) setAmountCents(nextCents);
      else setAmountCents(0);
    },
    [setAmountCents, decimals],
  );

  const handleAmountPaste = useCallback(
    (e) => {
      const pasted = e.clipboardData?.getData?.("text");
      if (pasted == null) return;
      e.preventDefault();
      const masked = maskMoneyText(pasted, currency);
      const pastedMinor = masked == null ? null : Number(masked.replace(/\D/g, ""));
      // Ilegível ou acima do teto: recusa e deixa o campo como está (nunca corta o valor).
      if (pastedMinor == null || pastedMinor > MAX_CENTS) {
        setPasteRefused(true);
        return;
      }
      setAmountCents(pastedMinor);
      onCancelInstallmentCalc?.();
    },
    [currency, onCancelInstallmentCalc, setAmountCents],
  );

  const handleAmountKey = useCallback(
    (e) => {
      const el = e.currentTarget;
      const replacing = inputHasSelection(el);

      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        e.stopPropagation();
        const base = replacing ? 0 : cents;
        const next = Math.min(base * 10 + parseInt(e.key, 10), MAX_CENTS);
        setAmountCents(next);
        onCancelInstallmentCalc?.();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Delete" || replacing) {
          setAmountCents(0);
        } else {
          setAmountCents(Math.floor(cents / 10));
        }
      }
    },
    [cents, onCancelInstallmentCalc, setAmountCents],
  );

  // Captura global: qualquer dígito digitado fora de input/textarea/select foca o campo.
  useEffect(() => {
    if (!open) return undefined;
    const handler = (e) => {
      if (document.activeElement === amountInputRef.current) return;
      const tag = document.activeElement?.tagName;
      const isOtherInput =
        (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") &&
        document.activeElement !== amountInputRef.current;
      if (isOtherInput || descFocused) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= "0" && e.key <= "9") {
        amountInputRef.current?.focus();
        e.preventDefault();
        const next = Math.min(cents * 10 + parseInt(e.key, 10), MAX_CENTS);
        setAmountCents(next);
        onCancelInstallmentCalc?.();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        if (document.activeElement === amountInputRef.current) return;
        amountInputRef.current?.focus();
        e.preventDefault();
        if (e.key === "Delete") setAmountCents(0);
        else setAmountCents(Math.floor(cents / 10));
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, cents, descFocused, onCancelInstallmentCalc, setAmountCents]);

  const amountNum = amountConflict ? 0 : cents / 10 ** decimals;

  return {
    amount,
    cents,
    amountNum,
    amountConflict,
    pasteRefused,
    amountInputRef,
    handleAmountKey,
    handleAmountPaste,
    setAmountCents,
    setAmountFromDecimal,
    resetAmount,
  };
}
