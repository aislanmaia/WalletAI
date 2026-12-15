/**
 * Textos de Dívidas que vêm de códigos: avisos do motor (SPEC-telas A4.1) e erros da API (C-Erros de B6 §6 + os
 * códigos novos do fim de C3). A tela lê `detail.error` + `detail.params`; nunca mostra `message` do BE.
 *
 * Dinheiro dos `params` chega como string na moeda da dívida (R-M10 do BE) e sai pelo formatador (R-G19); parâmetro
 * de dinheiro ausente tira o aviso (nunca “R$ NaN”).
 */
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { annualFromMonthly, fmtDayMonth, fmtMonthName, fmtParamMoney, fmtPercent, ordinal } from "./debtFormat.js";

// ---------------------------------------------------------------- avisos (A4.1)

export const A41_CODES = Object.freeze([
  "PAYMENT_MISMATCH",
  "LAST_INSTALLMENT_DIVERGES",
  "FIRST_PERIOD_NOT_ONE_MONTH",
  "IRREGULAR_FIRST_PERIOD_APPROXIMATED",
  "PREPAYMENT_PENALTY_UNKNOWN",
  "PREPAYMENT_APPLICATION_UNKNOWN",
  "OBSERVED_BALANCE_DIVERGES",
  "ESTIMATE_NOT_LENDER_QUOTE",
  "REMAINDER_FOLDED_INTO_NEXT_INSTALLMENT",
  "OVERPAYMENT_RECORDED",
  "ZERO_AMORTIZATION",
  "INSTALLMENT_RECALCULATED",
]);


const money = (value, ctx) => fmtParamMoney(value, ctx?.currency ?? null);

/** Centavos exatos de um texto decimal (sem ponto flutuante); `null` se não for número. */
function centsOf(value) {
  const raw = value && typeof value === "object" ? value.amount : value;
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(raw ?? "").trim());
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -cents : cents;
}

const rateFraction = (value) => (value && typeof value === "object" ? value.value : value);

const P12 = (days) => `O 1º vencimento tem ${days} dias; o banco pode cobrar alguns reais a mais de juros. Se tiver a parcela do contrato, digite ela.`;
const P12_NO_DAYS = "O 1º vencimento fica longe de um mês; o banco pode cobrar alguns reais a mais de juros. Se tiver a parcela do contrato, digite ela.";

/** Marca de “código conhecido que não vira texto” (decidido na SPEC: Q6 / P14). */
const HIDDEN = null;

/** Cada entrada: `(params, ctx) => string[] | null` (`null` = sem texto possível com esses params) ou `HIDDEN`. */
const WARNINGS = {
  PAYMENT_MISMATCH: (p, ctx) => {
    const informed = centsOf(p.informed);
    const calculated = centsOf(p.calculated);
    if (informed == null || calculated == null) return null;
    const diff = Math.abs(informed - calculated);
    const informedText = money(p.informed, ctx);
    const calculatedText = money(p.calculated, ctx);
    const diffText = money((diff / 100).toFixed(2), ctx);
    // Sem moeda (ou valor ilegível) não há frase possível: nada de “(null)” na tela.
    if (informedText == null || calculatedText == null || diffText == null) return null;
    const first = `A parcela do contrato (${informedText}) é ${diffText} ${informed >= calculated ? "maior" : "menor"} que a calculada (${calculatedText}).`;
    const implied = rateFraction(p.implied_rate);
    if (implied == null || !Number.isFinite(Number(implied))) return [first];
    return [
      first,
      `Pela parcela do contrato, a taxa seria ≈ ${fmtPercent(implied, 3)}% ao mês (${fmtPercent(annualFromMonthly(implied), 2)}% ao ano). Pode ser seguro ou tarifa embutida. O Fincla não escolhe sozinho.`,
    ];
  },
  LAST_INSTALLMENT_DIVERGES: (p, ctx) => {
    const last = money(p.last, ctx);
    return last ? [`A última parcela fica em ${last}, diferente das outras, por causa dos centavos arredondados.`] : null;
  },
  FIRST_PERIOD_NOT_ONE_MONTH: (p) => (p.days != null ? [P12(p.days)] : [P12_NO_DAYS]),
  IRREGULAR_FIRST_PERIOD_APPROXIMATED: (p) => (p.days != null ? [P12(p.days)] : [P12_NO_DAYS]),
  PREPAYMENT_PENALTY_UNKNOWN: () => ["Multa de antecipação: não informada."],
  PREPAYMENT_APPLICATION_UNKNOWN: (_p, ctx) => {
    const lines = ["Fica “termina antes · a confirmar”."];
    const month = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx?.nextDueDate ?? "")) ? fmtMonthName(ctx.nextDueDate) : null;
    const term = money(ctx?.installmentIfReduceTerm, ctx);
    const payment = money(ctx?.installmentIfReducePayment, ctx);
    if (month && term && payment) {
      lines.push(`Quando a parcela de ${month} chegar, o Fincla pergunta se ela veio de ${term} (termina antes) ou de ${payment} (parcela menor). Um toque corrige.`);
    }
    return lines;
  },
  OBSERVED_BALANCE_DIVERGES: HIDDEN, // Q6: vira a linha banco × Fincla de D8 (`position.divergence`), não caixa.
  ESTIMATE_NOT_LENDER_QUOTE: () => ["o valor oficial vem do banco"],
  REMAINDER_FOLDED_INTO_NEXT_INSTALLMENT: HIDDEN, // P14: não exibido no piloto; a parcela seguinte já vem com o valor.
  OVERPAYMENT_RECORDED: (p, ctx) => {
    const amount = money(p.amount, ctx);
    return amount ? [`A parcela foi paga com ${amount} a mais. O Fincla abate da próxima.`] : null;
  },
  ZERO_AMORTIZATION: () => ["Com essa taxa, a parcela não abate a dívida: só paga juros."],
  INSTALLMENT_RECALCULATED: (p, ctx) => {
    const amount = money(p.new, ctx);
    return amount && p.installment != null ? [`A parcela foi recalculada para ${amount} porque a ${ordinal(p.installment)} ficou em atraso.`] : null;
  },
};

/** O código está na tabela A4.1 (com texto ou “não exibido” decidido). */
export const isKnownWarning = (code) => Object.prototype.hasOwnProperty.call(WARNINGS, code);

/**
 * Linhas do aviso `{code, params}`; `null` quando não há o que mostrar (decidido como oculto, parâmetro faltando ou
 * código desconhecido — este último registrado no console de erro, nunca na tela).
 * `ctx`: `{ currency }` (a da dívida) e, para `PREPAYMENT_APPLICATION_UNKNOWN`, `{ nextDueDate, installmentIfReduceTerm, installmentIfReducePayment }`.
 */
export function warningLines(diagnostic, ctx = {}) {
  const code = diagnostic?.code;
  if (!isKnownWarning(code)) {
    console.error(`debtMessages: aviso sem texto no FE: ${code}`);
    return null;
  }
  const entry = WARNINGS[code];
  if (entry === HIDDEN) return null;
  return entry(diagnostic.params ?? {}, ctx);
}

/** O aviso numa linha só (as frases separadas por espaço); `null` quando não aparece. */
export function warningText(diagnostic, ctx = {}) {
  const lines = warningLines(diagnostic, ctx);
  return lines ? lines.join(" ") : null;
}

// ---------------------------------------------------------------- erros (C-Erros)

export const GENERIC_SAVE_ERROR = "Não foi possível salvar. Tente de novo.";
const UNAVAILABLE_D79 = "Indisponível enquanto a conta desta dívida não for refeita.";

export const C_ERROS_CODES = Object.freeze([
  // B6 §6
  "PREPAYMENT_EXCEEDS_BALANCE",
  "SCENARIO_DATE_IN_PAST",
  "RATE_OUT_OF_RANGE",
  "TERM_OUT_OF_RANGE",
  "IMPLIED_RATE_NOT_FOUND",
  "DEBT_HAS_LINKED_PAYMENTS",
  "DEBT_DIRECTION_NOT_AVAILABLE",
  "DEBT_MOVEMENT_DATE_IN_FUTURE",
  "DEBT_CALCULATION_UNAVAILABLE",
  "DEBT_SIMULATION_TIMEOUT",
  "DEBT_ACCOUNT_INVALID",
  "ACCESS_DENIED",
  "DEBT_BUSY",
  "IDEMPOTENCY_KEY_IN_FLIGHT",
  // fim de C3
  "DEBT_TERMS_INSUFFICIENT",
  "DEBT_TERMS_UNSUPPORTED",
  "DEBT_SETTLED",
  "DEBT_ALREADY_SETTLED",
  "DEBT_NOT_ACTIVE",
  "DEBT_OFFER_CHANGED",
  "DEBT_SETTLE_OPEN_INSTALLMENTS_MISMATCH",
  "DEBT_INSTALLMENT_ALREADY_PAID",
  "DEBT_EXCESS_APPLICATION_REQUIRED",
  "DEBT_ACCOUNT_REQUIRED",
  "DEBT_SCENARIO_INVALID",
]);

const BUSY = { text: "Esta dívida mudou enquanto você editava. Confira e tente de novo.", reload: true };
const SETTLED = "Esta dívida já foi quitada.";
const percentUpTo2 = (fraction) => {
  const n = Number(rateFraction(fraction));
  return Number.isFinite(n) ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n * 100) : null;
};

/** Textos escolhidos pelo `engine_code` (dentro de `DEBT_TERMS_INVALID` / `DEBT_SCENARIO_INVALID`) ou pelo próprio código. */
const ENGINE_ERRORS = {
  SCENARIO_DATE_IN_PAST: () => ({ text: "Escolha hoje ou uma data futura." }),
  RATE_OUT_OF_RANGE: (p) => {
    const max = percentUpTo2(p.max);
    return max ? { text: `Confira a taxa: de 0% a ${max}% ao mês.` } : null;
  },
  TERM_OUT_OF_RANGE: (p) => (p.max != null ? { text: `Quantas parcelas: de 1 a ${p.max}.` } : null),
  IMPLIED_RATE_NOT_FOUND: () => ({ text: "Com esses números o Fincla não achou uma taxa. Confira o saldo e a parcela." }),
};

/** `DEBT_TERMS_INVALID` sem `engine_code`: o texto vem do campo recusado (`params.field`). */
const RATE_CEILING_PERCENT = 20;
const termsInvalidByField = (p) => {
  if (p.field === "number_of_payments") return ENGINE_ERRORS.TERM_OUT_OF_RANGE(p);
  if (p.field === "rate") {
    if (p.max != null) return ENGINE_ERRORS.RATE_OUT_OF_RANGE(p);
    const min = percentUpTo2(p.min);
    return p.min != null && min ? { text: `Confira a taxa: de ${min}% a ${RATE_CEILING_PERCENT}% ao mês.` } : null;
  }
  return null;
};

const exceedsBalance = (p, ctx) => {
  const max = money(p.max, ctx);
  // Cheque especial (E19): o servidor manda `max` sem `on`/parcela; a mensagem é a dele.
  if (max && ctx?.context === "overdraftPayment") {
    // Dois recusos com o mesmo código: `params.reason` é "exceeds_balance" (teto do saldo) ou "overpays_another" (deixaria outro
    // pagamento a mais). Sem `reason`, ou com outro valor, vale o texto do teto do saldo.
    if (p.reason === "overpays_another") {
      return Number(p.max?.amount) > 0
        ? { text: `Esse valor faria um pagamento já registrado passar do que era devido. O máximo nesta data é ${max}.` }
        : { text: "Nesta data não cabe mais nenhum pagamento: um pagamento posterior já quitou o saldo." };
    }
    if (Number(p.max?.amount) <= 0) return { text: "Nesta data não há saldo devido para pagar." };
    return { text: `O valor passa do saldo devido na data do pagamento. O máximo é ${max}.` };
  }
  const on = fmtDayMonth(p.on);
  if (!max) return null;
  const where = p.after_installment_number != null ? `em ${on}, depois da ${ordinal(p.after_installment_number)} parcela` : `em ${on}`;
  const lead = ctx?.context === "markPaidExcess" ? "O que passou da parcela é maior" : "O extra é maior";
  return { text: `${lead} do que falta do valor emprestado ${where} (${max}). Para pagar tudo, use “Quitar”.`, action: { kind: "settle", label: "Quitar" } };
};

const ERRORS = {
  PREPAYMENT_EXCEEDS_BALANCE: exceedsBalance,
  ...ENGINE_ERRORS,
  DEBT_TERMS_INVALID: termsInvalidByField,
  DEBT_FIELD_INVALID: (p) =>
    p.field === "settled_on" && p.reason === "payment_after"
      ? { text: "Há um pagamento registrado depois dessa data. Escolha uma data igual ou posterior a ele." }
      : p.field === "balance_as_of" && p.reason === "too_old"
        ? { text: "Use um saldo dos últimos 2 anos" }
        : p.field === "disbursement_to_vendor" && p.reason === "disbursement_exists"
          ? { text: "Essa dívida já tem o dinheiro do empréstimo registrado." }
          : null,
  // Inline, nunca a página de “não encontrada” (que é só da dívida): a tela continua onde está.
  DEBT_INSTALLMENT_NOT_FOUND: () => ({ text: "Essa parcela não existe mais." }),
  DEBT_PAYMENT_NOT_FOUND: () => ({ text: "Esse pagamento já foi desfeito ou não existe mais." }),
  SERIES_NOT_FOUND: () => ({ text: "Essa recorrência não existe mais." }),
  DEBT_HAS_LINKED_PAYMENTS: () => ({ text: "Esta dívida tem pagamentos registrados. Para tirá-la da lista, arquive." }),
  DEBT_DIRECTION_NOT_AVAILABLE: () => ({ text: GENERIC_SAVE_ERROR }), // não alcançável pela tela (P2)
  DEBT_MOVEMENT_DATE_IN_FUTURE: (p) => ({
    text: "Para ver o efeito de um pagamento futuro, use Simular.",
    action: { kind: "simulate", label: "Simular ›", path: p.simulate_path ?? null },
  }),
  DEBT_CALCULATION_UNAVAILABLE: (_p, ctx) => {
    if (ctx?.calculationStatus === "unavailable") return { text: UNAVAILABLE_D79, reload: true };
    if (ctx?.context === "markPaidExcess") {
      const open = money(ctx.openAmount, ctx);
      return {
        text: `Agora o Fincla não consegue calcular o extra desta dívida. Marque só a parcela${open ? ` (${open})` : ""} e registre o extra depois.`,
        action: { kind: "markInstallmentOnly", label: "Marcar só a parcela" },
      };
    }
    return { text: "Não deu para registrar: o Fincla não conseguiria refazer a conta dessa dívida com esse pagamento. Nada foi gravado." };
  },
  DEBT_SIMULATION_TIMEOUT: (p) => ({
    text: "A conta demorou demais. Tente de novo em instantes.",
    action: { kind: "retry", label: "Tentar de novo" },
    retryAfterSeconds: Number.isFinite(Number(p.retry_after_seconds)) ? Number(p.retry_after_seconds) : null,
  }),
  DEBT_ACCOUNT_INVALID: (p, ctx) => {
    if (p.reason === "inactive") return { text: "Essa conta está desativada." };
    if (p.reason === "not_found") return { text: "Essa conta não existe mais." };
    if (p.reason === "currency_mismatch" && ctx?.currency) return { text: `Escolha uma conta em ${currencyInfo(ctx.currency).name}.` };
    return null;
  },
  ACCESS_DENIED: () => ({ text: GENERIC_SAVE_ERROR, forbidden: true }),
  DEBT_BUSY: () => BUSY,
  IDEMPOTENCY_KEY_IN_FLIGHT: () => BUSY,
  DEBT_TERMS_INSUFFICIENT: () => ({ text: "Faltam dados para o Fincla calcular. Confira a taxa, o sistema e a parcela." }),
  DEBT_TERMS_UNSUPPORTED: () => ({ text: "O Fincla ainda não calcula esse tipo de contrato. Cadastre pelo cadastro rápido." }),
  DEBT_SETTLED: () => ({ text: SETTLED }),
  DEBT_ALREADY_SETTLED: () => ({ text: SETTLED }),
  DEBT_NOT_ACTIVE: () => ({ text: "Esta dívida não está ativa." }),
  DEBT_OFFER_CHANGED: () => ({ text: "A taxa estimada mudou. Confira de novo.", reload: true }),
  DEBT_SETTLE_OPEN_INSTALLMENTS_MISMATCH: () => ({ text: "As parcelas em aberto mudaram. Confira de novo.", reload: true }),
  DEBT_INSTALLMENT_ALREADY_PAID: () => ({ text: "Esta parcela já está paga." }),
  DEBT_EXCESS_APPLICATION_REQUIRED: (p, ctx) => {
    const excess = money(p.excess, ctx);
    return excess ? { text: `Escolha o que você fez no banco com os ${excess} a mais.` } : null;
  },
  DEBT_ACCOUNT_REQUIRED: () => ({ text: "Escolha de qual conta saiu." }),
  DEBT_SCENARIO_INVALID: (p) =>
    p.reason === "past" ? ENGINE_ERRORS.SCENARIO_DATE_IN_PAST() : { text: "Use o extra ou a data de quitação, um de cada vez." },
};

function detailOf(error) {
  if (!error || typeof error !== "object") return null;
  const d = error.response?.data?.detail ?? error.detail ?? error.body?.detail ?? (typeof error.error === "string" ? error : null);
  return d && typeof d === "object" && typeof d.error === "string" ? d : null;
}

/**
 * O que a janela mostra para um erro da API: `{ text, action?, reload?, forbidden?, notFound?, retryAfterSeconds? }`.
 * Aceita o erro do axios, o corpo `{detail}` ou o próprio `detail`. `ctx`: `{ currency, calculationStatus, context, openAmount }`
 * (`context: "markPaidExcess"` = Marcar paga acima da parcela, A70).
 */
export function errorMessage(error, ctx = {}) {
  const status = error?.response?.status ?? error?.status ?? null;
  const detail = detailOf(error);
  const code = detail?.error ?? null;
  const params = detail?.params ?? {};
  if (status === 403 || code === "ACCESS_DENIED") return { text: GENERIC_SAVE_ERROR, forbidden: true };
  if (code === "DEBT_NOT_FOUND" || (status === 404 && !code)) return { text: GENERIC_SAVE_ERROR, notFound: true };
  const byEngine = params.engine_code && ENGINE_ERRORS[params.engine_code] ? ENGINE_ERRORS[params.engine_code](params, ctx) : null;
  if (byEngine) return byEngine;
  const byCode = code && ERRORS[code] ? ERRORS[code](params, ctx) : null;
  return byCode ?? { text: GENERIC_SAVE_ERROR };
}
