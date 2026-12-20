import { currencyUsesDotDecimal, moneyDecimalsOf, moneyInputStatus, parseMoneyInputFor, readDotDecimalMoney } from "./moneyInput.js";

/**
 * Máscara de campo de dinheiro estilo app de banco (Owner, F53).
 *
 * Os dígitos entram pelos centavos: 1-0-0-0-0 vira "100,00" (BRL) ou "100.00" (USD);
 * em moeda sem centavos (JPY/KRW) cada dígito é uma unidade inteira ("10,000").
 * Casas decimais, separador decimal e agrupamento vêm da MOEDA do campo — a mesma
 * tabela que os leitores usam (`currencyUsesDotDecimal`, `moneyDecimalsOf`) —,
 * então o texto mascarado sai igual pelos parsers de sempre (`parseMoneyInputFor`).
 *
 * Ausência nunca vira zero: campo vazio fica vazio e apagar o último dígito volta
 * ao vazio, nunca a "0,00".
 */

/** Dígitos de valor guardados no campo (cabem folgados em `Number`, sem perder centavo). */
export const MAX_MONEY_DIGITS = 15;

function groupInt(int, sep) {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/**
 * Texto mascarado de um valor em unidades MENORES (centavos; JPY: inteiros) dado
 * como string de dígitos. "12345" em BRL → "123,45"; em JPY → "12,345".
 */
export function formatMoneyMinor(minorDigits, currency, negative = false) {
  const decimals = moneyDecimalsOf(currency);
  const dot = currencyUsesDotDecimal(currency);
  const padded = String(minorDigits).replace(/^0+/, "").padStart(decimals + 1, "0");
  const int = padded.slice(0, padded.length - decimals);
  const frac = padded.slice(padded.length - decimals);
  const body = groupInt(int, dot ? "," : ".") + (decimals > 0 ? (dot ? "." : ",") + frac : "");
  return negative ? `-${body}` : body;
}

/**
 * Texto novo do campo depois de uma digitação. `raw` é o que o `<input>` tem agora;
 * `previous` é o texto anterior (para saber que foi um apagar). Só os dígitos
 * contam; "-" (quando `allowNegative`) alterna o sinal. Sem dígito algum → vazio.
 */
export function maskMoneyInput(raw, currency, { allowNegative = false, previous = null } = {}) {
  const text = String(raw ?? "");
  const negative = allowNegative && (text.match(/-/g) || []).length % 2 === 1;
  const all = text.replace(/\D/g, "");
  if (all === "") return negative ? "-" : "";
  const minor = all.replace(/^0+/, "").slice(0, MAX_MONEY_DIGITS);
  const deleting = previous != null && text.length < String(previous).length;
  if (deleting && minor === "") return negative ? "-" : "";
  return formatMoneyMinor(minor, currency, negative);
}

/**
 * Texto vindo de fora (colar, valor pré-preenchido, troca de moeda) → texto
 * mascarado na moeda do campo, pelo leitor do "inequívoco primeiro":
 * "1.234,56", "1234.56" e "R$ 1.234,56" dão a mesma quantia. `null` quando o texto
 * não dá para ler, tem mais casas do que a moeda guarda (arredondar mudaria o
 * número) ou é negativo num campo que não aceita sinal. Vazio → "".
 */
export function maskMoneyText(text, currency, { allowNegative = false } = {}) {
  const cleaned = String(text ?? "").replace(/[^\d.,\-\s]/g, "");
  if (cleaned.trim() === "" && String(text ?? "").trim() !== "") return null;
  const decimals = moneyDecimalsOf(currency);
  // Lê com até 2 casas mesmo em moeda sem centavos: "1.500,00" em ¥ é 1500; o que tem centavo de verdade cai na checagem abaixo.
  const { status, value } = readDotDecimalMoney(cleaned, { decimals: Math.max(decimals, 2) });
  if (status === "empty") return "";
  if (status !== "ok") return null;
  if (value < 0 && !allowNegative) return null;
  const scaled = Math.abs(value) * 10 ** decimals;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return null;
  const minor = String(Math.round(scaled));
  if (minor.length > MAX_MONEY_DIGITS || /e/i.test(minor)) return null;
  return formatMoneyMinor(minor, currency, value < 0);
}

/**
 * Props para qualquer `<input>` de dinheiro: `onChange` mascara a digitação e
 * `onPaste` lê o texto colado. `onValueChange` recebe sempre TEXTO já mascarado.
 */
export function moneyMaskProps({ value, currency, allowNegative = false, onValueChange, onPasteRefused }) {
  return {
    // Teclado numérico também nos campos com sinal: o "-" vem do botão `MoneySignToggle`.
    inputMode: "numeric",
    autoComplete: "off",
    onChange: (event) => {
      onPasteRefused?.(false);
      onValueChange(maskMoneyInput(event.target.value, currency, { allowNegative, previous: value }));
    },
    onPaste: (event) => {
      const pasted = event.clipboardData?.getData?.("text");
      if (pasted == null) return;
      event.preventDefault();
      const masked = maskMoneyText(pasted, currency, { allowNegative });
      if (masked == null) {
        onPasteRefused?.(true);
        return;
      }
      onPasteRefused?.(false);
      onValueChange(masked);
    },
  };
}

/** Texto com o sinal trocado ("" → "-", "-" → "", "1,00" ↔ "-1,00"), para o botão de sinal. */
export function toggleMoneySign(value) {
  const text = String(value ?? "");
  return text.startsWith("-") ? text.slice(1) : `-${text}`;
}

/**
 * Reescreve o texto de um campo de dinheiro quando a MOEDA do campo muda (#290):
 * o NÚMERO é o mesmo, escrito de novo como a moeda nova escreve ("1.500,00" →
 * "1,500.00"). `null` quando não dá para levar o número (ilegível, ou mais casas do
 * que a moeda nova guarda) — quem chama mantém o texto e pede para a pessoa conferir.
 */
export function rewriteMoneyInputForCurrency(text, fromCurrency, toCurrency) {
  const status = moneyInputStatus(text, fromCurrency);
  if (status === "empty") return text;
  if (status !== "ok") return null;
  const value = parseMoneyInputFor(text, fromCurrency);
  if (value == null || !Number.isFinite(value)) return null;
  const scaled = Math.abs(value) * 10 ** moneyDecimalsOf(toCurrency);
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return null;
  return formatMoneyMinor(String(Math.round(scaled)), toCurrency, value < 0);
}

/**
 * Número → texto de campo, já mascarado na moeda (prefill de formulário de edição,
 * valor sugerido por cotação). Arredonda nas casas da moeda; vazio para o que não é
 * número (ausência nunca vira zero).
 */
export function formatMoneyValue(value, currency) {
  if (value == null || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  const scaled = Math.abs(n) * 10 ** moneyDecimalsOf(currency);
  const minor = String(Math.round(scaled));
  if (minor.length > MAX_MONEY_DIGITS || /e/i.test(minor)) return "";
  return formatMoneyMinor(minor, currency, n < 0 && Math.round(scaled) !== 0);
}
