/**
 * Regras puras dos cadastros de dívida (SPEC-telas B4 R-CR1–R-CR9 e B5 R-CC1–R-CC8), sem React.
 *
 * Dinheiro que vai ao BE sai como texto decimal com as casas da moeda (R-M10); ausência é `null`/ausente, nunca zero
 * (R-G1). Datas são civis (`YYYY-MM-DD`); “hoje” vem de `localToday` (nunca `toISOString`).
 */
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { moneyInputStatus, parseMoneyInputFor } from "../../../money/moneyInput.js";
import { annualFromMonthly, fmtDate, monthlyFromAnnual } from "../model/debtFormat.js";
import { GENERIC_SAVE_ERROR } from "../model/debtMessages.js";

// ---------------------------------------------------------------- tipo (R-CR1, R-CR2)

/** R-CR1 + CR1: tipo → `product_type`, apoio do rápido e nome sugerido (R-CR2). */
export const QUICK_TYPES = Object.freeze([
  { key: "personal_loan", label: "Empréstimo", hint: "pessoal, na financeira ou no banco", suggestedName: "Empréstimo pessoal" },
  { key: "payroll_loan", label: "Consignado", hint: "desconta no salário", suggestedName: "Consignado" },
  { key: "vehicle_loan", label: "Financiamento de veículo", hint: null, suggestedName: "Financiamento do carro" },
  { key: "mortgage", label: "Financiamento de imóvel", hint: null, suggestedName: "Financiamento do imóvel" },
  { key: "overdraft", label: "Cheque especial", hint: "saldo negativo na conta, sem parcelas", suggestedName: "Cheque especial" },
  { key: "other", label: "Outra dívida", hint: "com parente, acordo", suggestedName: "" },
]);

/** CC1: os mesmos tipos, com a sugestão de sistema onde a SPEC a escreve. */
export const COMPLETE_TYPES = Object.freeze(
  QUICK_TYPES.filter((t) => t.key !== "overdraft").map((t) => ({
    ...t,
    hint: t.key === "vehicle_loan" ? "sugere Tabela Price, parcela mensal" : t.key === "mortgage" ? "sugere SAC, parcela mensal" : null,
  })),
);

/** Cheque especial: saldo único com juros todo mês, sem parcelas; o cadastro tem um passo só com três campos. */
export const isOverdraftType = (type) => type === "overdraft";

export const typeByKey = (key) => QUICK_TYPES.find((t) => t.key === key) ?? null;

/** R-CR2: nome sugerido pelo tipo; “Outra dívida” → vazio. */
export const suggestedName = (productType) => typeByKey(productType)?.suggestedName ?? "";

/** CC4: sugestão de sistema pelo tipo (veículo → Price, imóvel → SAC); os demais, sem sugestão (o BE decide pelos `presets`). */
export const suggestedAmortization = (productType) => (productType === "mortgage" ? "sac" : productType === "vehicle_loan" ? "price" : null);

// ---------------------------------------------------------------- dinheiro e datas

/** Leitura de um campo de dinheiro: `{ status: "empty" | "invalid" | "ok", value: number | null }`. */
export function readMoney(text, currency = "BRL") {
  const status = moneyInputStatus(text, currency);
  if (status !== "ok") return { status, value: null };
  const value = parseMoneyInputFor(text, currency);
  return Number.isFinite(value) ? { status: "ok", value } : { status: "invalid", value: null };
}

const decimalsOf = (currency) => {
  const places = currencyInfo(currency).decimalPlaces;
  return Number.isInteger(places) && places >= 0 ? places : 2;
};

/** Texto decimal do fio (“612.40”) a partir de um número lido do campo. */
export const moneyWire = (value, currency = "BRL") => Number(value).toFixed(decimalsOf(currency));

const pad = (n) => String(n).padStart(2, "0");
const ymdOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const partsOf = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ""));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();

/** `YYYY-MM-DD` real (dia que existe no calendário). */
export function isRealDate(ymd) {
  const p = partsOf(ymd);
  return Boolean(p) && p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= daysInMonth(p.y, p.m);
}

/** Dia do mês de uma data civil, ou `null`. */
export const dayOfMonth = (ymd) => partsOf(ymd)?.d ?? null;

/** Soma `months` meses mantendo o dia da data original; dia que não existe no mês (31) cai no último dia (R-CR3). */
export function addMonthsKeepingDay(ymd, months) {
  const p = partsOf(ymd);
  if (!p) return null;
  const index = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return ymdOf(y, m, Math.min(p.d, daysInMonth(y, m)));
}

/** R-CR5: a véspera de uma data (a recorrência adotada para nela). */
export function dayBefore(ymd) {
  const p = partsOf(ymd);
  if (!p) return null;
  const d = new Date(p.y, p.m - 1, p.d - 1);
  return ymdOf(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** `YYYY-MM-DD` de hoje + `days` na data local (nunca `toISOString`). */
export function addDays(ymd, days) {
  const p = partsOf(ymd);
  if (!p) return null;
  const d = new Date(p.y, p.m - 1, p.d + days);
  return ymdOf(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

// ---------------------------------------------------------------- total e última parcela (R-CR3)

/**
 * R-CR3: “{n} × {p} = {n·p}” e a última data. Conta em centavos inteiros (nada de ponto flutuante no total).
 * `null` enquanto os três não estão válidos.
 */
export function quickTotals({ installmentText, remainingText, nextDue, currency = "BRL" }) {
  const money = readMoney(installmentText, currency);
  const n = Number(String(remainingText ?? "").trim());
  if (money.status !== "ok" || money.value <= 0 || !Number.isInteger(n) || n < 1 || n > MAX_TERMS || !isRealDate(nextDue)) return null;
  const decimals = decimalsOf(currency);
  const unit = Math.round(money.value * 10 ** decimals);
  const totalUnits = unit * n;
  return {
    count: n,
    installment: moneyWire(money.value, currency),
    total: (totalUnits / 10 ** decimals).toFixed(decimals),
    lastDate: addMonthsKeepingDay(nextDue, n - 1),
  };
}

// ---------------------------------------------------------------- validação por passo (B4 §6 / B5 §6)

export const MAX_TERMS = 600;

export const VALIDATION = Object.freeze({
  type: "Escolha o tipo.",
  name: "Dê um nome para a dívida.",
  installment: "Digite o valor da parcela.",
  remaining: `Quantas faltam: de 1 a ${MAX_TERMS}.`,
  nextDue: "Escolha a data do próximo vencimento.",
  balance: "O saldo precisa ser maior que zero.",
  overdraftBalance: "Digite quanto está devendo.",
  overdraftDate: "Escolha uma data que não seja depois de hoje.",
  overdraftTooOld: "Use um saldo dos últimos 2 anos",
  overdraftRate: "Digite os juros ao mês (maior que zero) ou marque “Não sei”.",
  overdraftRateMax: "Os juros ao mês não passam de 20%. Confira com o banco ou marque “Não sei”.",
  account: "Escolha de onde sai a parcela.",
  adoption: "Escolha uma das recorrências ou “Não é nenhuma destas”.",
  totalBelowRemaining: "O total não pode ser menor do que as parcelas que faltam.",
  // B5
  principal: "Digite o valor financiado.",
  firstDueAfterContract: "A 1ª parcela vem depois da data do contrato.",
  disbursement: "Escolha se o dinheiro caiu na conta.",
});

const positiveMoney = (text, currency) => {
  const read = readMoney(text, currency);
  return read.status === "ok" && read.value > 0;
};

const wholeIn = (text, min, max) => {
  const s = String(text ?? "").trim();
  if (!/^\d+$/.test(s)) return false;
  const n = Number(s);
  return n >= min && n <= max;
};

/** Mensagens de erro de cada campo do passo (vazio = passo válido). */
export function validateQuickStep(stepKey, state) {
  const { currency = "BRL" } = state;
  switch (stepKey) {
    case "type":
      return state.type ? {} : { type: VALIDATION.type };
    case "name":
      return String(state.name ?? "").trim() ? {} : { name: VALIDATION.name };
    case "balance": {
      if (state.dontKnowBalance) return {};
      const read = readMoney(state.balanceText, currency);
      if (read.status === "empty") return {};
      return read.status === "ok" && read.value > 0 ? {} : { balance: VALIDATION.balance };
    }
    case "installments": {
      const out = {};
      if (!positiveMoney(state.installmentText, currency)) out.installment = VALIDATION.installment;
      if (!wholeIn(state.remainingText, 1, MAX_TERMS)) out.remaining = VALIDATION.remaining;
      else if (String(state.totalText ?? "").trim() && Number(state.totalText) < Number(state.remainingText)) out.total = VALIDATION.totalBelowRemaining;
      else if (String(state.totalText ?? "").trim() && !wholeIn(state.totalText, 1, MAX_TERMS)) out.total = VALIDATION.remaining;
      if (!isRealDate(state.nextDue)) out.nextDue = VALIDATION.nextDue;
      return out;
    }
    case "account":
      return state.accountId ? {} : { account: VALIDATION.account };
    case "adoption":
      return state.adoption === undefined ? { adoption: VALIDATION.adoption } : {};
    case "overdraft":
      return validateOverdraft(state);
    default:
      return {};
  }
}

/** O servidor só aceita saldo dos últimos 24 meses (`too_old`): a data mais antiga que o campo oferece. */
export const overdraftMinDate = (today) => addMonthsKeepingDay(today, -24);

/** Teto da taxa mensal que o BE aceita (20% ao mês) e o texto quando o valor digitado não serve. */
export const RATE_LIMIT_PCT = 20;
export const RATE_TEXT = "Digite os juros ao mês: maior que zero e até 20%.";

/** Passo do cheque especial: saldo > 0, data até hoje (`state.today`, quando vier) e taxa > 0 até 20% — ou “Não sei”. */
export function validateOverdraft(state) {
  const { currency = "BRL" } = state;
  const out = {};
  if (!positiveMoney(state.balanceText, currency)) out.balance = VALIDATION.overdraftBalance;
  if (!isRealDate(state.balanceDate) || (state.today && state.balanceDate > state.today)) out.balanceDate = VALIDATION.overdraftDate;
  else if (state.today && state.balanceDate < overdraftMinDate(state.today)) out.balanceDate = VALIDATION.overdraftTooOld;
  if (!state.dontKnowRate) {
    const pct = readPercent(state.rateText);
    if (pct == null || pct <= 0) out.rate = VALIDATION.overdraftRate;
    else if (pct > RATE_LIMIT_PCT) out.rate = VALIDATION.overdraftRateMax;
  }
  return out;
}

// ---------------------------------------------------------------- passos (R-CR6)

/**
 * R-CR6: os passos do cadastro rápido. O passo de recorrência só existe com candidata; a revisão é sempre a última.
 * O total muda ao vivo quando as candidatas chegam depois do passo 1.
 */
export function quickSteps({ hasCandidates, type = null }) {
  // Cheque especial não tem parcelas, conta de baixa nem recorrência a adotar: tipo, nome, os três campos e a revisão.
  if (isOverdraftType(type)) return ["type", "name", "overdraft", "review"];
  return ["type", "name", "balance", "installments", "account", ...(hasCandidates ? ["adoption"] : []), "review"];
}

export const QUICK_STEP_TITLES = Object.freeze({
  type: "Que tipo de dívida?",
  name: "Como você chama essa dívida?",
  balance: "Quanto falta pagar?",
  installments: "E as parcelas?",
  overdraft: "Quanto você deve no cheque especial?",
  account: "De onde sai a parcela?",
  adoption: "Essa parcela já está cadastrada como recorrência?",
  review: "Confere?",
});

/** Título curto do celular quando a SPEC o escreve diferente (CR6). */
export const QUICK_STEP_TITLES_MOBILE = Object.freeze({ ...QUICK_STEP_TITLES, adoption: "Já está cadastrada como recorrência?" });

// ---------------------------------------------------------------- recorrência candidata (R-CR4, R-CR5)

/**
 * Motivo por candidata (R-CR4): o BE manda os códigos em `reasons`; a tela só os traduz.
 * “mesmo valor e mesmo dia” · “valor e dia parecidos” · com a categoria, ela entra na frase (“todo dia 5 · Financiamentos e dívidas · …”).
 */
export function candidateReason(candidate) {
  const reasons = candidate?.reasons ?? [];
  if (reasons.includes("same_amount") && reasons.includes("same_day")) return "mesmo valor e mesmo dia";
  if (reasons.includes("similar_amount") || reasons.includes("similar_day")) return "valor e dia parecidos";
  if (reasons.includes("same_amount") || reasons.includes("same_day")) return "mesmo valor e mesmo dia";
  return null;
}

/** Linha de apoio da candidata: “todo dia 5 · Financiamentos e dívidas · mesmo valor e mesmo dia”. */
export function candidateMeta(candidate) {
  const parts = [`todo dia ${candidate.day_of_month}`];
  if (candidate.category?.name) parts.push(candidate.category.name);
  const reason = candidateReason(candidate);
  if (reason) parts.push(reason);
  return parts.join(" · ");
}

// ---------------------------------------------------------------- como a parcela é paga (K6, SPEC-consignado §2.1)

/** “Descontada no salário” vem sugerida no Consignado; antes de a pessoa escolher (`paymentKind: null`) vale a sugestão do tipo. */
export const paymentKindOf = (state) => state.paymentKind ?? (state.type === "payroll_loan" ? "payroll" : "account");

/** Conta (e baixa) do E4: folha manda `payment_kind: "payroll"` sem `settlement_mode` (sempre automática); conta mantém o corpo de sempre. */
export function paymentFields(state) {
  if (paymentKindOf(state) === "payroll") return { payment_account_id: state.accountId, payment_kind: "payroll" };
  return { payment_account_id: state.accountId, settlement_mode: state.settlementMode === "confirm" ? "confirm" : "auto" };
}

// ---------------------------------------------------------------- corpos para o BE (E3, E4)

const trimmed = (text) => String(text ?? "").trim();

/** Campos comuns da prévia/gravação do rápido (B4 §4). */
export function quickBody(state) {
  if (isOverdraftType(state.type)) return overdraftBody(state);
  const { currency = "BRL" } = state;
  const body = {
    entry_mode: "quick",
    name: trimmed(state.name),
    product_type: state.type,
    installment_amount: moneyWire(readMoney(state.installmentText, currency).value, currency),
    remaining_installments: Number(state.remainingText),
    next_due_date: state.nextDue,
    use_implied_rate: Boolean(state.useImpliedRate),
  };
  if (trimmed(state.totalText)) body.installments_total = Number(state.totalText);
  const balance = state.dontKnowBalance ? { status: "empty" } : readMoney(state.balanceText, currency);
  if (balance.status === "ok") {
    body.balance = moneyWire(balance.value, currency);
    body.balance_as_of = state.balanceDate;
  }
  return body;
}

/**
 * Cheque especial (E3/E4): só nome, tipo, saldo, data e, se souber, a taxa mensal efetiva. Nenhum campo de parcela vai
 * (o BE recusa com `not_in_product_type`). Sem taxa ("Não sei") o campo some e a dívida nasce declarada: taxa nunca é inventada.
 */
export function overdraftBody(state) {
  const { currency = "BRL" } = state;
  const body = {
    entry_mode: "quick",
    name: trimmed(state.name),
    product_type: "overdraft",
    balance: moneyWire(readMoney(state.balanceText, currency).value, currency),
    balance_as_of: state.balanceDate,
  };
  if (!state.dontKnowRate) {
    const rate = rateWire({ rateText: state.rateText, ratePeriod: "month", rateBasis: "effective" });
    if (rate) body.rate = rate;
  }
  return body;
}

/** E3 do rápido: o corpo da prévia (nada grava). */
export const quickPreviewBody = (state) => quickBody(state);

/** E4 do rápido: prévia + conta, modo de baixa, credor e a recorrência adotada. */
export function quickCreateBody(state) {
  if (isOverdraftType(state.type)) {
    const body = overdraftBody(state);
    if (trimmed(state.counterparty)) body.counterparty_name = trimmed(state.counterparty);
    if (state.currency) body.currency = state.currency;
    return body;
  }
  const body = {
    ...quickBody(state),
    ...paymentFields(state),
  };
  if (trimmed(state.counterparty)) body.counterparty_name = trimmed(state.counterparty);
  if (state.currency) body.currency = state.currency;
  if (state.adoption) body.adopt_series_id = state.adoption;
  return body;
}

// ---------------------------------------------------------------- oferta de taxa (R-CR7, R-CR8, R-CR9)

export const NO_RATE_FOUND = "Com esses números o Fincla não achou uma taxa. Confira o saldo e a parcela.";

/** Há saldo informado (a oferta só existe com saldo + parcela + n). */
export const hasBalance = (state) => !state.dontKnowBalance && readMoney(state.balanceText, state.currency ?? "BRL").status === "ok";

/** Linha “Recorrência “X” para em 04/01/2027” (CR7). */
export const adoptionStopText = (candidate, nextDue) => `“${candidate.description}” para em ${fmtDate(candidate.stops_on ?? dayBefore(nextDue))}`;

// ---------------------------------------------------------------- erros de gravação (B4 §5)

export const CREATE_FAILED = "Não foi possível cadastrar. Tente de novo.";

/** A mensagem do código (C-Erros) ou “Não foi possível cadastrar. Tente de novo.”. */
export const createErrorText = (message) => (!message || message === GENERIC_SAVE_ERROR ? CREATE_FAILED : message);

// ================================================================ B5 · cadastro completo (R-CC1–R-CC8)

export const COMPLETE_VALIDATION = Object.freeze({
  rate: "Digite a taxa de juros.",
  rateInvalid: "Digite uma taxa de juros válida ou deixe em branco.",
  system: "Escolha como as parcelas são calculadas.",
  numberOfPayments: `Número de parcelas: de 1 a ${MAX_TERMS}.`,
  paidBefore: (max) => `Quantas já pagou: de 0 a ${max}.`,
  originationDate: "Escolha a data do contrato.",
  firstDue: "Escolha a data da 1ª parcela.",
  contractPayment: "Digite o valor da parcela do contrato ou deixe em branco.",
  contractPaymentRequired: "Digite o valor da parcela para descobrir a taxa.",
  contractPaymentRequiredSacContract: "Digite o valor da 1ª parcela do contrato para descobrir a taxa.",
  contractPaymentRequiredSacBalance: "Digite o valor da próxima parcela para descobrir a taxa.",
  fees: "Digite o valor das tarifas ou deixe em branco.",
  cet: "Digite o CET ao ano ou deixe em branco.",
  disbursementAccount: "Escolha a conta onde o dinheiro caiu.",
  disbursementAmount: "Digite o valor que caiu.",
  disbursementDate: "A data não pode ser depois de hoje.",
});

/** Nome da dívida no completo (CC1 não pergunta): o sugerido pelo tipo; “Outra dívida” nasce com o nome do tipo. */
export const completeName = (state) => trimmed(state.name) || suggestedName(state.type) || "Outra dívida";

/** R-CC3 (K6, SPEC-consignado §3.5): o passo “O dinheiro caiu na conta?” vem em todo “Desde o começo” com 0 parcelas pagas, qualquer que seja a data da 1ª parcela. */
export function needsDisbursement(state, _today) {
  return state.mode === "contract" && String(state.paidBeforeText ?? "").trim() === "0" && isRealDate(state.firstDue);
}

/** R-CC2 (+ recorrência candidata, R-CR6): os passos do completo. `terms` = completar termos do detalhe (E10): passos 2–5 + prévia. */
export function completeSteps({ state, today, hasCandidates = false, terms = false }) {
  if (terms) return ["amount", "rate", "system", "installments", "preview"];
  return ["type", "amount", "rate", "system", "installments", "fees", ...(hasCandidates ? ["adoption"] : []), ...(needsDisbursement(state, today) ? ["disbursement"] : []), "preview"];
}

export const COMPLETE_STEP_TITLES = Object.freeze({
  type: "Que tipo de dívida?",
  amount: "Quanto você pegou?",
  rate: "Qual a taxa de juros?",
  system: "Como as parcelas são calculadas?",
  installments: "E as parcelas?",
  fees: "Mais alguma coisa?",
  adoption: QUICK_STEP_TITLES.adoption,
  disbursement: "O dinheiro caiu na sua conta?",
  preview: "Prévia das parcelas",
});

/** Texto de percentual do campo (“1,79” / “1.79”) → número; `null` se não for número. */
export function readPercent(text) {
  const s = String(text ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Fração em texto decimal (sem notação científica): 1,79 → “0.0179”. */
export function rateFractionText(percentText) {
  const n = readPercent(percentText);
  if (n == null) return null;
  return String(Number((n / 100).toFixed(10)));
}

/** R-CC8 / R-G4: o campo + o período viram o `Rate` do fio. */
export function rateWire({ rateText, ratePeriod = "month", rateBasis = "effective" }) {
  const value = rateFractionText(rateText);
  return value == null ? null : { value, period: ratePeriod, basis: rateBasis };
}

/** Linha “= 23,73% ao ano” (ou “= x% ao mês” quando a taxa foi digitada ao ano); efetiva apenas (nominal não converte aqui). */
export function rateConversion({ rateText, ratePeriod = "month", rateBasis = "effective" }) {
  const n = readPercent(rateText);
  if (n == null || rateBasis !== "effective") return null;
  const fmt = (f, d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(f * 100);
  if (ratePeriod === "month") return `= ${fmt(annualFromMonthly(n / 100), 2)}% ao ano`;
  return `= ${fmt(monthlyFromAnnual(n / 100), 2)}% ao mês`;
}

const optionalMoney = (text, currency) => {
  const read = readMoney(text, currency);
  return read.status === "ok" && read.value > 0 ? moneyWire(read.value, currency) : null;
};

export const isRateOmitted = (state) => String(state?.rateText ?? "").trim() === "";

/** Campos do E3/E4 do completo (B5 §4), por modo (R-CC1). Campo em branco não vai (R-G1). */
export function completeBody(state) {
  const { currency = "BRL" } = state;
  const body = {
    entry_mode: "complete",
    opening_mode: state.mode,
    name: completeName(state),
    product_type: state.type,
    amortization: state.amortization,
  };
  const wiredRate = rateWire(state);
  if (wiredRate) body.rate = wiredRate;
  if (state.mode === "balance") {
    body.balance = moneyWire(readMoney(state.balanceText, currency).value, currency);
    body.balance_as_of = state.balanceDate;
    body.remaining_installments = Number(state.remainingText);
    body.next_due_date = state.nextDue;
  } else {
    body.original_principal = moneyWire(readMoney(state.principalText, currency).value, currency);
    body.origination_date = state.originationDate;
    body.first_due_date = state.firstDue;
    body.number_of_payments = Number(state.numberText);
    body.installments_paid_before = Number(state.paidBeforeText);
  }
  const contract = optionalMoney(state.contractPaymentText, currency);
  if (contract) {
    body.contract_payment_amount = contract;
    if (state.paymentSource === "contract") body.payment_source = "contract";
  }
  const fees = optionalMoney(state.feesText, currency);
  if (fees) body.fees_per_installment = fees;
  const cet = rateFractionText(state.cetText);
  if (cet != null && Number(cet) > 0) body.cet_annual = { value: cet, period: "year", basis: "effective" };
  return body;
}

/** Prévia: só o que o E3 pede (sem conta nem credor). */
export const completePreviewBody = (state) => completeBody(state);

/** Gravação (E4): prévia + conta, baixa, recorrência adotada e o dinheiro que caiu (CC7). */
export function completeCreateBody(state, today) {
  const { currency = "BRL" } = state;
  const body = {
    ...completeBody(state),
    ...paymentFields(state),
  };
  if (state.currency) body.currency = state.currency;
  if (state.adoption) body.adopt_series_id = state.adoption;
  if (needsDisbursement(state, today) && state.disbursed === "linked" && state.disbTransactionId) {
    // Entrada já lançada: só o id vai (conta, data e valor vêm da transação; mandar junto o BE recusa).
    body.disbursement = { transaction_id: state.disbTransactionId };
  } else if (needsDisbursement(state, today) && state.disbursed === "yes") {
    body.disbursement = { account_id: state.disbAccountId, amount: moneyWire(readMoney(state.disbAmountText, currency).value, currency), occurred_on: state.disbDate };
  } else if (needsDisbursement(state, today) && state.disbursed === "no") {
    // “Foi direto para o vendedor”: o BE guarda a escolha; sem `disbursement`.
    body.disbursement_to_vendor = true;
  }
  return body;
}

/** E10 `contract_terms`: os campos de termos do completo (sem nome, tipo, conta nem desembolso). */
export function termsBody(state) {
  const { name, product_type: _product, entry_mode: _entry, ...terms } = completeBody(state);
  return { source: "contract_terms", ...terms, ...(state.paymentSource === "contract" && terms.contract_payment_amount ? { payment_source: "contract" } : null) };
}

/** Valida os campos de cada passo do completo (mensagens da SPEC §6, derivadas onde ela não escreve). */
export function validateCompleteStep(stepKey, state, today) {
  const { currency = "BRL" } = state;
  const out = {};
  switch (stepKey) {
    case "type":
      return state.type ? {} : { type: VALIDATION.type };
    case "amount":
      if (state.mode == null) return { mode: "Escolha como começar." };
      if (state.mode === "contract") {
        if (!positiveMoney(state.principalText, currency)) out.principal = VALIDATION.principal;
      } else {
        if (!positiveMoney(state.balanceText, currency)) out.balance = VALIDATION.balance;
        if (!isRealDate(state.balanceDate) || state.balanceDate > today) out.balanceDate = COMPLETE_VALIDATION.disbursementDate;
      }
      return out;
    case "rate":
      if (isRateOmitted(state)) return {};
      return readPercent(state.rateText) == null ? { rate: COMPLETE_VALIDATION.rateInvalid } : {};
    case "system":
      return state.amortization ? {} : { system: COMPLETE_VALIDATION.system };
    case "installments": {
      if (state.mode === "balance") {
        if (!wholeIn(state.remainingText, 1, MAX_TERMS)) out.remaining = VALIDATION.remaining;
        if (!isRealDate(state.nextDue)) out.nextDue = VALIDATION.nextDue;
      } else {
        if (!isRealDate(state.originationDate)) out.originationDate = COMPLETE_VALIDATION.originationDate;
        if (!isRealDate(state.firstDue)) out.firstDue = COMPLETE_VALIDATION.firstDue;
        else if (isRealDate(state.originationDate) && state.firstDue <= state.originationDate) out.firstDue = VALIDATION.firstDueAfterContract;
        if (!wholeIn(state.numberText, 1, MAX_TERMS)) out.number = COMPLETE_VALIDATION.numberOfPayments;
        else if (!wholeIn(state.paidBeforeText, 0, Number(state.numberText) - 1)) out.paidBefore = COMPLETE_VALIDATION.paidBefore(Number(state.numberText) - 1);
        else if (!wholeIn(state.paidBeforeText, 0, MAX_TERMS)) out.paidBefore = COMPLETE_VALIDATION.paidBefore(Number(state.numberText) - 1);
      }
      if (isRateOmitted(state)) {
        if (!positiveMoney(state.contractPaymentText, currency)) {
          out.contractPayment =
            state.amortization === "sac"
              ? state.mode === "balance"
                ? COMPLETE_VALIDATION.contractPaymentRequiredSacBalance
                : COMPLETE_VALIDATION.contractPaymentRequiredSacContract
              : COMPLETE_VALIDATION.contractPaymentRequired;
        }
      } else if (String(state.contractPaymentText ?? "").trim() && !positiveMoney(state.contractPaymentText, currency)) {
        out.contractPayment = COMPLETE_VALIDATION.contractPayment;
      }
      return out;
    }
    case "fees":
      if (String(state.feesText ?? "").trim() && !positiveMoney(state.feesText, currency)) out.fees = COMPLETE_VALIDATION.fees;
      if (String(state.cetText ?? "").trim() && !(readPercent(state.cetText) > 0)) out.cet = COMPLETE_VALIDATION.cet;
      if (!state.accountId) out.account = VALIDATION.account;
      return out;
    case "adoption":
      return state.adoption === undefined ? { adoption: VALIDATION.adoption } : {};
    case "disbursement":
      if (state.disbursed == null || (state.disbursed === "linked" && !state.disbTransactionId)) return { disbursed: VALIDATION.disbursement };
      if (state.disbursed === "yes") {
        if (!state.disbAccountId) out.disbAccount = COMPLETE_VALIDATION.disbursementAccount;
        if (!positiveMoney(state.disbAmountText, currency)) out.disbAmount = COMPLETE_VALIDATION.disbursementAmount;
        if (!isRealDate(state.disbDate) || state.disbDate > today) out.disbDate = COMPLETE_VALIDATION.disbursementDate;
      }
      return out;
    default:
      return {};
  }
}

/** Todos os campos obrigatórios das entradas válidos (a prévia só é pedida assim). */
export function completeInputsValid(state, today) {
  return ["type", "amount", "rate", "system", "installments"].every((k) => Object.keys(validateCompleteStep(k, state, today)).length === 0);
}

// ---------------------------------------------------------------- sistemas (E9) e prévia (CC4, CC8–CC10)

const STRATEGY_OF = { price: "equal_payment", sac: "equal_principal" };

/**
 * CC4: os sistemas vêm de `capabilities.rules[]` (nada fixo): Price = `equal_payment`, SAC = `equal_principal`. A sugestão é o
 * `preset` do tipo; `meets_floor:false` marca o sistema como “ainda não calculado” (a dívida grava como declarada).
 */
export function systemOptions(capabilities, productType) {
  const rules = capabilities?.rules ?? [];
  const suggestedStrategy = (capabilities?.presets ?? []).find((p) => p.product_type === productType)?.strategy ?? null;
  return ["price", "sac"]
    .map((key) => {
      const strategy = STRATEGY_OF[key];
      const mine = rules.filter((r) => r.strategy === strategy);
      if (!mine.length) return null;
      return { key, supported: mine.some((r) => r.meets_floor), suggested: suggestedStrategy === strategy };
    })
    .filter(Boolean);
}

const rowNumber = (row) => (row.kind === "paid_before_group" ? row.from_number : row.number);

/** Linhas do cronograma como a prévia as mostra (CC8): as pagas antes viram uma linha só. */
function collapsePaidBefore(rows) {
  const out = [];
  for (const row of rows ?? []) {
    const paidBefore = row.kind === "paid_before_group" || row.status === "paid_before_fincla";
    if (!paidBefore) { out.push({ type: "row", row }); continue; }
    const from = row.kind === "paid_before_group" ? row.from_number : row.number;
    const to = row.kind === "paid_before_group" ? row.to_number : row.number;
    const last = out[out.length - 1];
    if (last?.type === "paid") last.to = to;
    else out.push({ type: "paid", from, to });
  }
  return out;
}

/**
 * R-CC4: “1ª a {k}ª pagas antes do Fincla”, as 3 parcelas seguintes, “… {a}ª a {b}ª” e a última. Com `LAST_INSTALLMENT_DIVERGES`
 * (P11) as 3 últimas aparecem e o miolo diz “{valor} cada”.
 */
export function previewRows(rows, { diverges = false } = {}) {
  const items = collapsePaidBefore(rows);
  const paid = items.filter((i) => i.type === "paid");
  const rest = items.filter((i) => i.type === "row").map((i) => i.row);
  const tail = diverges ? 3 : 1;
  const head = 3;
  const out = [...paid.map((p) => ({ type: "paid", from: p.from, to: p.to }))];
  if (rest.length <= head + tail + 1) return [...out, ...rest.map((row) => ({ type: "row", row }))];
  const middle = rest.slice(head, rest.length - tail);
  const same = middle.every((r) => r.payment.amount === middle[0].payment.amount);
  out.push(...rest.slice(0, head).map((row) => ({ type: "row", row })));
  out.push({ type: "gap", from: rowNumber(middle[0]), to: rowNumber(middle[middle.length - 1]), each: diverges && same ? middle[0].payment : null });
  out.push(...rest.slice(rest.length - tail).map((row) => ({ type: "row", row })));
  return out;
}

const centsOfMoney = (m) => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(m?.amount ?? ""));
  if (!match) return null;
  const c = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -c : c;
};

/** “A última parcela é R$ 0,24 menor” (CC8): diferença da última para a anterior, em reais; `null` sem diferença. */
export function lastInstallmentDelta(rows) {
  const list = (rows ?? []).filter((r) => r.kind !== "paid_before_group" && r.status !== "paid_before_fincla");
  if (list.length < 2) return null;
  const last = centsOfMoney(list[list.length - 1].payment);
  const before = centsOfMoney(list[list.length - 2].payment);
  if (last == null || before == null || last === before) return null;
  const diff = Math.abs(last - before);
  return { smaller: last < before, amount: (diff / 100).toFixed(2) };
}

/** Qual aviso de P12 vale (R-CC6): o primeiro dos dois códigos que vier; nunca os dois. */
export function firstPeriodWarning(calculation) {
  return (calculation?.warnings ?? []).find((w) => w.code === "FIRST_PERIOD_NOT_ONE_MONTH" || w.code === "IRREGULAR_FIRST_PERIOD_APPROXIMATED") ?? null;
}

export const hasWarning = (calculation, code) => (calculation?.warnings ?? []).find((w) => w.code === code) ?? null;

export const COMPLETE_STEP_TITLES_MOBILE = Object.freeze({ ...COMPLETE_STEP_TITLES, adoption: QUICK_STEP_TITLES_MOBILE.adoption });

export const INSUFFICIENT_DATA_TEXT = "Por enquanto o Fincla guarda os números que você informou; o cálculo dos juros chega em breve.";
export const CAPABILITIES_ERROR = "Não foi possível carregar as opções de cálculo.";

// ---------------------------------------------------------------- erros de faixa da prévia (B5 §6, B4 §5)

/**
 * Qual campo a prévia recusou por faixa: `"rate"` (`RATE_OUT_OF_RANGE`, ou `DEBT_TERMS_INVALID` do campo `rate`) ou `"term"`
 * (`TERM_OUT_OF_RANGE`, ou o campo `number_of_payments` / `remaining_installments`); `null` para qualquer outro erro
 * (esses NÃO travam o cadastro). O texto vem de `debtMessages.errorMessage`, nunca daqui.
 */
export function rangeFieldOf(error) {
  const raw = error?.cause ?? error;
  const detail = raw?.response?.data?.detail ?? raw?.detail ?? raw;
  const code = detail?.error ?? null;
  const params = detail?.params ?? {};
  const engine = params.engine_code ?? null;
  if (code === "IMPLIED_RATE_NOT_FOUND" || engine === "IMPLIED_RATE_NOT_FOUND" || (code === "DEBT_TERMS_INVALID" && params.field === "contract_payment_amount")) return "contractPayment";
  if (code === "RATE_OUT_OF_RANGE" || engine === "RATE_OUT_OF_RANGE" || (code === "DEBT_TERMS_INVALID" && params.field === "rate")) return "rate";
  if (code === "TERM_OUT_OF_RANGE" || engine === "TERM_OUT_OF_RANGE" || (code === "DEBT_TERMS_INVALID" && ["number_of_payments", "remaining_installments"].includes(params.field))) return "term";
  return null;
}
