/**
 * Regras globais da Carteira (SPEC-telas A3: R-G1, R-G2, R-G3, R-G8, R-G12), em funções puras.
 *
 * - Dinheiro chega como `{amount, currency}` (string decimal) e sai na moeda do PRÓPRIO valor, nunca em real suposto
 *   (R-G2). Convenção de espaço: a de Dívidas (`formatMoneyPlainSpace`, espaço comum entre símbolo e número).
 * - Ausência é “—” e nunca zero (R-G1); `"0.00"` é zero de verdade e aparece “R$ 0,00”.
 * - Nenhuma conta de dinheiro aqui (Q-C18): só escolha de texto e formatação do que o servidor entregou.
 * - “Hoje” é o `today` da resposta (dia da organização); nunca `new Date()` (R-G12).
 */
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { formatMoneyPlainSpace } from "../../../money/formatMoney.js";
import { requestKey } from "../../cards/model/hooks/requestKey.js";

export const ABSENT = "—";
export const MINUS = "−";
/** R-G1: o texto de um rendimento que não pode ser dito, dentro de uma frase. */
export const NO_DATA_TEXT = "sem dados para calcular";

// ---------------------------------------------------------------- decimais em texto (sem ponto flutuante)

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/** O texto decimal de um valor do fio (`{amount}` ou string), ou `null` quando não há número. */
export function amountOf(value) {
  if (value == null) return null;
  const raw = typeof value === "object" ? value.amount : value;
  if (raw == null) return null;
  const text = typeof raw === "number" ? (Number.isFinite(raw) ? String(raw) : "") : String(raw).trim();
  return DECIMAL_RE.test(text) ? text : null;
}

/** A moeda do próprio valor; senão a informada; nunca real suposto. */
function currencyOfValue(value, currency) {
  const own = value && typeof value === "object" ? value.currency : null;
  return own || currency || null;
}

/** Casas decimais da moeda do valor (registro); sem moeda conhecida (percentual, texto solto), 2. */
function placesOf(value) {
  const code = value && typeof value === "object" ? value.currency : null;
  return code ? currencyInfo(code).decimalPlaces : 2;
}

/**
 * O valor JÁ arredondado nas casas da moeda, em texto: o sinal só existe se sobrar algum centavo (zero arredondado é
 * zero, “-0.004” → “0.00”). Tudo que decide sinal, seta ou “−” parte daqui, nunca do texto cru.
 */
function roundedAmount(value) {
  const amount = amountOf(value);
  return amount == null ? null : roundDecimalHalfUp(amount, placesOf(value));
}

const isZeroText = (amount) => /^-?0+(\.0+)?$/.test(amount);

/** Sinal do valor arredondado nas casas da moeda: -1, 0, 1. `null` quando não há número. */
export function signOf(value) {
  const rounded = roundedAmount(value);
  if (rounded == null) return null;
  if (isZeroText(rounded)) return 0;
  return rounded.startsWith("-") ? -1 : 1;
}

// ---------------------------------------------------------------- dinheiro (R-G1, R-G2)

/** R-G1/R-G2: “R$ 1.873,47”, “US$ 1.741,20” na moeda do valor; ausência “—”; `"0.00"` → “R$ 0,00”. */
export function fmtMoney(value, currency = null) {
  const code = currencyOfValue(value, currency);
  const rounded = roundedAmount(value);
  if (rounded == null || !code) return ABSENT;
  const negative = rounded.startsWith("-");
  const text = formatMoneyPlainSpace(negative ? rounded.slice(1) : rounded, code);
  if (text == null) return ABSENT;
  return negative ? `${MINUS}${text}` : text;
}

/** R-G8: sinal na frente do símbolo, “+R$ 838,78” e “−R$ 28,40” (U+2212); zero sem sinal; ausência “—”. */
export function fmtSignedMoney(value, currency = null) {
  const code = currencyOfValue(value, currency);
  const rounded = roundedAmount(value);
  if (rounded == null || !code) return ABSENT;
  const negative = rounded.startsWith("-");
  const text = formatMoneyPlainSpace(negative ? rounded.slice(1) : rounded, code);
  if (text == null) return ABSENT;
  return isZeroText(rounded) ? text : `${negative ? MINUS : "+"}${text}`;
}

/** R-G1: dinheiro de `params`/frases; `null` quando falta (a frase sai sem o trecho, nunca com “R$ 0,00”). */
export function fmtParamMoney(value, currency = null) {
  const text = fmtMoney(value, currency);
  return text === ABSENT ? null : text;
}

// ---------------------------------------------------------------- percentual (pontos percentuais)

/** Arredonda um decimal em texto a `places` casas, metade para cima (afastando do zero), sem ponto flutuante. */
function roundDecimalHalfUp(amount, places) {
  const negative = amount.startsWith("-");
  const [intPart, frac = ""] = (negative ? amount.slice(1) : amount).split(".");
  const padded = frac.padEnd(places + 1, "0");
  let scaled = BigInt(intPart + padded.slice(0, places));
  if (padded[places] >= "5") scaled += 1n;
  const digits = scaled.toString().padStart(places + 1, "0");
  const whole = places ? digits.slice(0, -places) : digits;
  const fraction = places ? `.${digits.slice(-places)}` : "";
  return `${negative && scaled !== 0n ? "-" : ""}${whole}${fraction}`;
}

/**
 * `Percent` do servidor (string em pontos percentuais, `"1.30"` = 1,30%) → “1,30%”. Ausência “—”.
 * `signed` põe “+”/“−” (U+2212); o zero real é “0,00%” sem sinal. Arredonda half-up em 2 casas só na exibição (R-G4).
 */
export function fmtPercent(percent, { signed = false } = {}) {
  const amount = amountOf(percent);
  if (amount == null) return ABSENT;
  const rounded = roundDecimalHalfUp(amount, 2);
  const negative = rounded.startsWith("-");
  const body = (negative ? rounded.slice(1) : rounded).replace(".", ",");
  const sign = signOf(rounded);
  const prefix = !signed || sign === 0 ? (negative ? MINUS : "") : negative ? MINUS : "+";
  return `${prefix}${body}%`;
}

// ---------------------------------------------------------------- cor e seta do rendimento (R-G8)

/**
 * R-G8: positivo “▲ +” `greenDeep`; negativo “▼ −” `redDeep`; zero “=” `inkGhost`; ausente `inkGhost` sem seta.
 * `tone` é o nome do token de `T` (a tela escolhe a cor); `arrow` o prefixo escrito antes do valor.
 */
export function gainTone(gain, percent = null) {
  const sign = signOf(gain) ?? signOf(percent);
  if (sign == null) return { kind: "missing", tone: "inkGhost", arrow: "" };
  if (sign > 0) return { kind: "up", tone: "greenDeep", arrow: "▲ +" };
  if (sign < 0) return { kind: "down", tone: "redDeep", arrow: `▼ ${MINUS}` };
  return { kind: "flat", tone: "inkGhost", arrow: "=" };
}

// ---------------------------------------------------------------- totais por moeda (R-G2)

/**
 * R-G2: o total consolidado só existe quando o servidor entregou `total` (há cotação). Nunca soma moedas aqui:
 * sem `total`, a tela mostra “—” e uma linha por moeda (`lines`, na ordem do servidor).
 */
export function totalsView(totals) {
  if (!totals) return { consolidated: null, lines: [], quotes: [], unavailable: null };
  const consolidated = totals.total ?? null;
  return {
    consolidated,
    lines: totals.by_currency ?? [],
    // As cotações que sustentam o consolidado (R-G2: o total diz de qual cotação veio); sem consolidado, nenhuma.
    quotes: consolidated ? (totals.consolidation?.rates ?? []) : [],
    unavailable: totals.consolidation?.unavailable ?? null,
  };
}

const RATE_FORMAT = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 6 });

/** R-G2: “US$ 1 = R$ 5,4210 em 15/12”: a cotação que sustenta o consolidado; `null` sem cotação. */
export function fmtQuote(rate, today = null) {
  if (!rate || amountOf(rate.rate) == null) return null;
  const base = currencyInfo(rate.base).symbol;
  const quote = currencyInfo(rate.quote).symbol;
  const number = RATE_FORMAT.format(Number(amountOf(rate.rate)));
  const on = rate.quoted_on ? ` em ${fmtDate(rate.quoted_on, today)}` : "";
  return `${base} 1 = ${quote} ${number}${on}`;
}

/** R-G2/R-G3: uma linha por moeda, “R$ 103.100,95 + US$ 1.741,20”; ausência “—”. */
export function fmtCurrencyLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return ABSENT;
  return lines.map((money) => fmtMoney(money)).join(" + ");
}

// ---------------------------------------------------------------- estimado (R-G3)

/** R-G3: “estimado” quando o servidor diz `value_status = "estimated"`; senão `null` (sem selo). */
export function estimatedLabel(entity) {
  return entity?.value_status === "estimated" ? "estimado" : null;
}

// ---------------------------------------------------------------- datas (R-G12)

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const parseIso = (iso) => {
  const m = typeof iso === "string" ? ISO_RE.exec(iso) : null;
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};
const dayNumber = ({ y, m, d }) => Math.floor(Date.UTC(y, m - 1, d) / 86400000);

/** R-G12: “30/11” no ano de `today`, “30/11/2025” fora dele. Sem `today`, só “dd/mm”. Data ausente “—”. */
export function fmtDate(iso, today = null) {
  const date = parseIso(iso);
  if (!date) return ABSENT;
  const dd = String(date.d).padStart(2, "0");
  const mm = String(date.m).padStart(2, "0");
  const now = parseIso(today);
  return now && now.y !== date.y ? `${dd}/${mm}/${date.y}` : `${dd}/${mm}`;
}

/** Dias entre `iso` e `today` (o dia da organização); `null` sem uma das datas. Positivo = no passado. */
export function daysSince(iso, today) {
  const date = parseIso(iso);
  const now = parseIso(today);
  return date && now ? dayNumber(now) - dayNumber(date) : null;
}

/** R-G12: “hoje”, “ontem”, “há N dias”; data futura ou ausente `null`. */
export function fmtDaysAgo(iso, today) {
  const n = daysSince(iso, today);
  if (n == null || n < 0) return null;
  if (n === 0) return "hoje";
  if (n === 1) return "ontem";
  return `há ${n} dias`;
}

/** R-G12: “hoje”/“ontem” quando for o caso, senão a data (“15/12”, “30/11/2025”). */
export function fmtRelativeDate(iso, today) {
  const n = daysSince(iso, today);
  if (n === 0) return "hoje";
  if (n === 1) return "ontem";
  return fmtDate(iso, today);
}

/** R-G12: “30/11 · há 15 dias”; sem data ABSENT. */
export function fmtDateWithAge(iso, today) {
  const date = fmtDate(iso, today);
  const age = fmtDaysAgo(iso, today);
  return age ? `${date} · ${age}` : date;
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** “2026-11” (ou uma data ISO) → “novembro”; ausente `null`. */
export function monthName(ym) {
  const m = typeof ym === "string" ? /^(\d{4})-(\d{2})/.exec(ym) : null;
  const index = m ? Number(m[2]) - 1 : -1;
  return MONTHS[index] ?? null;
}

// ---------------------------------------------------------------- chaves de pedido

/** Chave de pedido da Carteira; a organização é a 2ª parte (é por ela que a memória esquece). Sem organização, `null`. */
export const portfolioRequestKey = (kind, organizationId, ...rest) =>
  organizationId ? requestKey(`portfolio:${kind}`, organizationId, ...rest) : null;
