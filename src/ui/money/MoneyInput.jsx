import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { maskMoneyText, moneyMaskProps } from "./moneyMask.js";

/**
 * `<input>` de dinheiro com a máscara de app de banco (F53) — ver `moneyMask.js`.
 *
 * `value` é o TEXTO mascarado e `onValueChange(texto)` devolve sempre texto já
 * mascarado, que os leitores de sempre (`parseMoneyInputFor`) entendem. O visual é
 * o do chamador (`style`, `placeholder`…): este componente só cuida do texto.
 *
 * - `onNormalize(texto)` (padrão: `onValueChange`) recebe só a re-máscara de texto que veio de
 *   fora — para quem trata digitação ("a pessoa mexeu") diferente de ajuste automático.
 * - Texto que chega de fora (valor pré-preenchido, cotação, troca de moeda) é re-mascarado
 *   na moeda do campo; texto que não dá para ler, ou que perderia casas, fica como está.
 * - O cursor fica sempre no fim.
 */
export const MoneyInput = forwardRef(function MoneyInputField(
  { value, onValueChange, onNormalize, currency, allowNegative = false, onPaste, onChange, inputMode, ...rest },
  forwardedRef,
) {
  const ref = useRef(null);
  const setRef = useCallback((node) => {
    ref.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  }, [forwardedRef]);
  const mask = moneyMaskProps({ value, currency, allowNegative, onValueChange });

  // Texto que chega de fora (pré-preenchido, cotação, troca de moeda) volta mascarado na
  // moeda do campo. O que a pessoa digita já sai mascarado, então aqui não há nada a fazer.
  const emitRef = useRef(onNormalize ?? onValueChange);
  emitRef.current = onNormalize ?? onValueChange;
  useEffect(() => {
    if (!value) return;
    const remasked = maskMoneyText(value, currency, { allowNegative });
    if (remasked != null && remasked !== value) emitRef.current?.(remasked);
  }, [value, currency, allowNegative]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof document === "undefined" || document.activeElement !== el) return;
    const end = el.value.length;
    if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
  }, [value]);

  return (
    <input
      type="text"
      {...rest}
      ref={setRef}
      value={value ?? ""}
      inputMode={inputMode ?? mask.inputMode}
      autoComplete={rest.autoComplete ?? mask.autoComplete}
      onChange={(event) => { mask.onChange(event); onChange?.(event); }}
      onPaste={(event) => { mask.onPaste(event); onPaste?.(event); }}
    />
  );
});
