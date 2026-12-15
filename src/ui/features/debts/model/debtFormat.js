/**
 * Regras globais das telas de Dívidas (SPEC-telas A3, R-G1 a R-G19), em funções puras.
 *
 * - Dinheiro chega como `{amount, currency}` (string decimal) e sai pelo formatador único do app, na moeda da própria
 *   dívida (R-G3, R-G19). Convenção de espaço: a de Cartões (`fmtAbs`, espaço comum entre símbolo e número).
 * - Ausência é “—” e nunca zero (R-G1); zero de verdade aparece.
 * - Datas são civis e locais (`YYYY-MM-DD`); “hoje” nunca vem de `toISOString` (R-G7).
 * - Números do motor (juros, “se quitar hoje”, parte paga) somem em “conta indisponível” (R-G18).
 */
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { formatMoneyPlainSpace } from "../../../money/formatMoney.js";
import { requestKey } from "../../cards/model/hooks/requestKey.js";

export const ABSENT = "—";
const MINUS = "−";

// ---------------------------------------------------------------- dinheiro (R-G1, R-G3, R-G6, R-G19)

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/** O texto decimal de um valor do fio (`{amount}` ou string/número), ou `null` quando não há número. */
function amountOf(value) {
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

/** R-G1/R-G3: “R$ 1.873,47”; ausência (ou moeda desconhecida) “—”; “0.00” → “R$ 0,00”. */
export function fmtMoney(value, currency = null) {
  const amount = amountOf(value);
  const code = currencyOfValue(value, currency);
  if (amount == null || !code) return ABSENT;
  return formatMoneyPlainSpace(amount, code) ?? ABSENT;
}

/** R-G3 (Transações): sinal na frente do símbolo, “−R$ 1.992,00” (U+2212) e “+R$ 20.000,00”. */
export function fmtSignedMoney(value, currency = null) {
  const amount = amountOf(value);
  const code = currencyOfValue(value, currency);
  if (amount == null || !code) return ABSENT;
  const negative = amount.startsWith("-");
  const abs = negative ? amount.slice(1) : amount;
  return `${negative ? MINUS : "+"}${formatMoneyPlainSpace(abs, code)}`;
}

/** R-G19: dinheiro de `params` de aviso/erro com a moeda da dívida; `null` quando falta (o texto sai sem o trecho). */
export function fmtParamMoney(value, currency = null) {
  const text = fmtMoney(value, currency);
  return text === ABSENT ? null : text;
}

/** Arredonda metade para cima no real, sobre o texto decimal (sem erro de ponto flutuante). */
function roundHalfUpToUnit(amount) {
  const negative = amount.startsWith("-");
  const [intPart, frac = ""] = (negative ? amount.slice(1) : amount).split(".");
  let units = BigInt(intPart);
  if ((frac[0] ?? "0") >= "5") units += 1n;
  return negative && units !== 0n ? -units : units;
}

const wholeNumber = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/**
 * R-G6: estimativa de quitação sem centavos e com “≈” (“≈ R$ 50.139”). `exact` = valor do banco anotado no dia
 * (sem “≈”, com centavos).
 */
export function fmtEstimate(value, { exact = false, currency = null } = {}) {
  if (exact) return fmtMoney(value, currency);
  const amount = amountOf(value);
  const code = currencyOfValue(value, currency);
  if (amount == null || !code) return ABSENT;
  const units = roundHalfUpToUnit(amount);
  return `≈ ${currencyInfo(code).symbol} ${wholeNumber.format(units)}`;
}

const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Eixo Y de gráfico (D11): “R$ 60 mil”, “R$ 1,2 mi”, “R$ 0”; ausência “—”. Só para eixo, nunca para valor lido. */
export function fmtAxisMoney(value, currency = null) {
  const amount = amountOf(value);
  const code = currencyOfValue(value, currency);
  if (amount == null || !code) return ABSENT;
  const n = Number(amount);
  const abs = Math.abs(n);
  const sign = n < 0 ? MINUS : "";
  const symbol = currencyInfo(code).symbol;
  if (abs >= 1e6) return `${sign}${symbol} ${oneDecimal.format(abs / 1e6)} mi`;
  if (abs >= 1e3) return `${sign}${symbol} ${oneDecimal.format(abs / 1e3)} mil`;
  return `${sign}${symbol} ${wholeNumber.format(abs)}`;
}

// ---------------------------------------------------------------- taxas (R-G4, R-G5)

const rateValue = (rate) => {
  if (rate == null) return null;
  const raw = typeof rate === "object" ? rate.value : rate;
  const n = Number(raw);
  return raw == null || raw === "" || !Number.isFinite(n) ? null : n;
};

/** (1+m)^12 − 1: efetiva anual de uma efetiva mensal. */
export const annualFromMonthly = (monthly) => {
  const m = rateValue(monthly);
  return m == null ? null : (1 + m) ** 12 - 1;
};

/** (1+a)^(1/12) − 1: efetiva mensal de uma efetiva anual (taxa anual informada). */
export const monthlyFromAnnual = (annual) => {
  const a = rateValue(annual);
  return a == null ? null : (1 + a) ** (1 / 12) - 1;
};

/** Fração → porcentagem pt-BR com `decimals` casas, sem o “%”: 0,0179 → “1,79”. */
export function fmtPercent(fraction, decimals = 2) {
  const n = rateValue(fraction);
  if (n == null) return ABSENT;
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n * 100);
}

const RATE_SUFFIX = {
  short: { month: "a.m.", year: "a.a." },
  long: { month: "ao mês", year: "ao ano" },
};

/** R-G4: “1,79% a.m.” (lista) / “1,79% ao mês” (frases); anual “23,73% a.a.” / “23,73% ao ano”; 2 casas. */
export function fmtRate(rate, { style = "short" } = {}) {
  const n = rateValue(rate);
  if (n == null) return ABSENT;
  const period = typeof rate === "object" && rate.period === "year" ? "year" : "month";
  return `${fmtPercent(n, 2)}% ${RATE_SUFFIX[style === "long" ? "long" : "short"][period]}`;
}

/** R-G5: taxa estimada (implícita) “≈ 1,79%”; `decimals: 3` nas duas frases de comparação (“≈ 1,795%”). */
export function fmtEstimatedRate(rate, { decimals = 2 } = {}) {
  const n = rateValue(rate);
  if (n == null) return ABSENT;
  return `≈ ${fmtPercent(n, decimals)}%`;
}

// ---------------------------------------------------------------- datas (R-G7)

const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** “Hoje” na data LOCAL de quem vê (nunca `toISOString`). */
export const localToday = (now = new Date()) => ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** Data civil local de um valor: `YYYY-MM-DD` vale como está; instante (`…Z`) vira a data local. */
export function localDateOf(value) {
  if (value == null || value === "") return null;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const t = new Date(text);
  return Number.isNaN(t.getTime()) ? null : localToday(t);
}

const parts = (value) => {
  const d = localDateOf(value);
  const m = d ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(d) : null;
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};

/** “10/12/2026”. */
export function fmtDate(value) {
  const p = parts(value);
  return p ? `${pad(p.d)}/${pad(p.m)}/${p.y}` : ABSENT;
}
/** “10/12”. */
export function fmtDayMonth(value) {
  const p = parts(value);
  return p ? `${pad(p.d)}/${pad(p.m)}` : ABSENT;
}
/** “nov/2029”. */
export function fmtMonthYear(value) {
  const p = parts(value);
  return p ? `${MONTHS_SHORT[p.m - 1]}/${p.y}` : ABSENT;
}
/** Nome do mês por extenso: “janeiro” (A9, A14). */
export function fmtMonthName(value) {
  const p = parts(value);
  return p ? MONTHS_LONG[p.m - 1] : ABSENT;
}
/** Eixo de gráfico: “nov/25”. */
export function fmtAxisMonth(value) {
  const p = parts(value);
  return p ? `${MONTHS_SHORT[p.m - 1]}/${String(p.y).slice(-2)}` : ABSENT;
}

// ---------------------------------------------------------------- ordinais (R-G8)

/** “13ª”. */
export const ordinal = (n) => `${n}ª`;
/** “1ª a 8ª”; uma só → “1ª”. */
export const ordinalRange = (from, to) => (from === to ? ordinal(from) : `${ordinal(from)} a ${ordinal(to)}`);
/** “13ª de 48”. */
export const ordinalOf = (n, total) => `${ordinal(n)} de ${total}`;

// ---------------------------------------------------------------- tipo, sistema e autoria (R-G10, R-G11, R-G12)

const PRODUCT_TYPE_LABEL = {
  personal_loan: "Empréstimo",
  payroll_loan: "Consignado",
  vehicle_loan: "Veículo",
  mortgage: "Imóvel",
  overdraft: "Cheque especial",
  other: "Outra dívida",
};

/** R-G10: nome do tipo no detalhe; tipo que o piloto não cadastra → “Outra dívida”. */
export const productTypeLabel = (productType) => PRODUCT_TYPE_LABEL[productType] ?? PRODUCT_TYPE_LABEL.other;

/** R-G11: “Tabela Price” (meta) / “Price” (celular); “SAC”; declarado “parcelas informadas”. Sem texto na SPEC → `null`. */
export function amortizationLabel(amortization, { isMobile = false } = {}) {
  if (amortization === "price") return isMobile ? "Price" : "Tabela Price";
  if (amortization === "sac") return "SAC";
  if (amortization === "declared") return "parcelas informadas";
  return null;
}

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * R-G12, detalhe: consultora “Cadastrada por {nome completo} (consultora) · {dd/mm/aaaa}”; dono pelo rápido
 * “Cadastrada por {primeiro nome} · cadastro rápido · {data}”; dono pelo completo “Cadastrada por {primeiro nome} · {data}”.
 * O nome vem do BE (guardado no evento): autor removido da organização continua com o nome.
 */
export function authorshipLine({ created_by: author, entry_mode: entryMode, created_at: createdAt }) {
  const date = fmtDate(createdAt);
  if (author?.role === "consultant") return `Cadastrada por ${String(author.name).trim()} (consultora) · ${date}`;
  const who = firstName(author?.name);
  return entryMode === "quick" ? `Cadastrada por ${who} · cadastro rápido · ${date}` : `Cadastrada por ${who} · ${date}`;
}

/** R-G12, meta da lista: só o consultor aparece (“cadastrada por {primeiro nome} (consultora)”); os demais, `null`. */
export function authorshipListMeta({ created_by: author }) {
  return author?.role === "consultant" ? `cadastrada por ${firstName(author.name)} (consultora)` : null;
}

// ---------------------------------------------------------------- estados de bloco e avisos (R-G2, R-G14, R-G15)

/**
 * R-G2: o que um bloco mostra a partir do recurso (`useKeyedResource`). Erro nunca vira vazio; erro com dado em
 * memória também é erro (sem dado velho de outra resposta).
 */
export function blockState({ status, refreshError = null } = {}) {
  if (status === "error" || refreshError) return "error";
  if (status === "ready") return "ready";
  return "loading";
}

/** R-G14: avisos persistentes de uma dívida, só pelos fatos (nunca pelo período na tela). */
export function persistentAlerts(item) {
  const out = [];
  if (item?.overdue) out.push("overdue");
  if ((item?.to_confirm_count ?? 0) > 0) out.push("to_confirm");
  if ((item?.pending_application_count ?? 0) > 0) out.push("pending_application");
  return out;
}

/** R-G15: chave de pedido de Dívidas; a organização é a 2ª parte (é por ela que a memória esquece). Sem org → `null`. */
export const debtRequestKey = (kind, organizationId, ...rest) => (organizationId ? requestKey(`debts:${kind}`, organizationId, ...rest) : null);

// ---------------------------------------------------------------- conta indisponível (R-G18)

export const UNAVAILABLE_REASON = "Indisponível enquanto a conta desta dívida não for refeita.";

/** R-G18: o motor recusou refazer a conta desta dívida (`calculation.status = "unavailable"`). */
export const isCalculationUnavailable = (debt) => debt?.calculation?.status === "unavailable";

const ENGINE_FIELDS = new Set(["future_interest", "principal_paid_share", "payoff_today"]);

/** Número que depende do motor: `null` em “conta indisponível” (a tela mostra “—”/oculta), senão o do BE. */
export function engineValue(debt, key) {
  if (!ENGINE_FIELDS.has(key)) throw new Error(`engineValue: campo desconhecido ${key}`);
  if (isCalculationUnavailable(debt)) return null;
  if (key === "payoff_today") return debt?.position?.payoff_today ?? null;
  return debt?.[key] ?? null;
}

/**
 * “Total a pagar”: `remaining_total` do BE; em “conta indisponível” ou com oferta de taxa pendente (R-C6) o BE manda
 * `remaining_total_display` e a tela mostra “36 × R$ 1.873,47”. Nunca soma no FE.
 */
export function remainingTotalText(debt) {
  if (!isCalculationUnavailable(debt) && debt?.remaining_total != null) return fmtMoney(debt.remaining_total, debt.currency);
  const display = debt?.remaining_total_display;
  if (display && Number.isInteger(display.count)) {
    const installment = fmtMoney(display.installment, debt?.currency);
    if (installment !== ABSENT) return `${display.count} × ${installment}`;
  }
  return ABSENT;
}

/** “12 pagas · 36 restantes” (D8, D77). */
export function installmentsSummary(installments) {
  if (!installments) return ABSENT;
  const { paid, remaining } = installments;
  return `${paid} ${paid === 1 ? "paga" : "pagas"} · ${remaining} ${remaining === 1 ? "restante" : "restantes"}`;
}

/**
 * R-G18: ações que precisam do motor (E19/E29 pagamento extra, E22/E27/E25 quitar, E26 simular) ficam desabilitadas
 * com o motivo D79; todas as outras continuam (B3.8 D80).
 */
export function actionAvailability(debt) {
  const engine = !isCalculationUnavailable(debt);
  return {
    prepayment: engine,
    settle: engine,
    simulate: engine,
    payoffEstimate: engine,
    markPaid: true,
    undoPrepayment: true,
    observedBalance: true,
    payoffQuote: true,
    edit: true,
    dismissConfirmation: true,
    confirmApplication: true,
    archive: true,
    delete: true,
    undoSettlement: true,
    reason: engine ? null : UNAVAILABLE_REASON,
  };
}
