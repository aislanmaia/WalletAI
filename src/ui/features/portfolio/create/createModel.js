/**
 * Regras do cadastro da Carteira (SPEC-telas B5 §3), em funções puras. Nenhuma conta de dinheiro além da única exceção
 * documentada (R-CR4: a sobra da divisão do cadastro rápido, números que a pessoa acabou de digitar); o que se grava,
 * a prévia, o “rendeu” e o “continua sem detalhe” vêm do servidor (Q-C18, R-OT2).
 *
 * Campo em branco nunca vira zero (R-G1): só a sobra da divisão (R-CR4) trata vazio como 0, e o corpo enviado omite o
 * que ficou em branco.
 */
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { currencyUsesDotDecimal, moneyInputStatus, parseMoneyInputFor } from "../../../money/moneyInput.js";
import { amountOf, fmtDate, fmtMoney, ABSENT } from "../model/portfolioFormat.js";

export const INVESTMENTS_PATH = "/investments";

// ---------------------------------------------------------------- texto e dinheiro digitado

/** Minúsculas e sem acento, para comparar nomes de instituição (R-CR2). */
export const normalizeText = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

const placesOf = (currency) => currencyInfo(currency || "BRL").decimalPlaces;

/**
 * O campo de dinheiro → `{ status: "empty" | "invalid" | "ok", decimal }`. `decimal` é o texto do fio (“12098.40”),
 * nunca um número de ponto flutuante gravado. Negativo é inválido; vazio é “empty”, nunca “0.00” (R-G1).
 */
export function readAmount(text, currency = "BRL") {
  const raw = String(text ?? "").trim();
  if (raw === "") return { status: "empty", decimal: null };
  if (moneyInputStatus(raw, currency) !== "ok") return { status: "invalid", decimal: null };
  if (!currencyUsesDotDecimal(currency)) return readCommaDecimalAmount(raw, currency);
  const n = parseMoneyInputFor(raw, currency);
  if (n == null || !Number.isFinite(n) || n < 0) return { status: "invalid", decimal: null };
  return { status: "ok", decimal: n.toFixed(placesOf(currency)) };
}

/**
 * Moeda de vírgula decimal (R$ “1.234,56”). O leitor compartilhado (`parseBRL`) nunca recusa e “1,234,56” virava 1,23 em
 * silêncio, então aqui a forma é conferida antes: tirado o símbolo, só dígitos, pontos e UMA vírgula; depois da vírgula,
 * no máximo as casas da moeda; antes dela, dígitos soltos ou milhares certos (“1.234”, “12.345.678”). Qualquer outra forma
 * (“1.23,45”, “12.34”, “1,234,56”) é recusada, nunca adivinhada.
 */
function readCommaDecimalAmount(raw, currency) {
  const symbol = currencyInfo(currency || "BRL").symbol;
  const unsymboled = (symbol && raw.startsWith(symbol) ? raw.slice(symbol.length) : raw).trim();
  const invalid = { status: "invalid", decimal: null };
  if (!/^[\d.,]+$/.test(unsymboled)) return invalid;
  const places = placesOf(currency);
  const parts = unsymboled.split(",");
  if (parts.length > 2) return invalid;
  const [intPart, frac = ""] = parts;
  if (frac.length > places || (parts.length === 2 && places === 0)) return invalid;
  if (intPart === "" ? frac === "" : !(/^\d+$/.test(intPart) || /^[1-9]\d{0,2}(\.\d{3})+$/.test(intPart))) return invalid;
  const whole = intPart.split(".").join("") || "0";
  return { status: "ok", decimal: places > 0 ? `${whole}.${frac.padEnd(places, "0")}` : whole };
}

/**
 * Número decimal (quantidade, taxa) do campo; vazio `empty`, ilegível ou ≤ 0 `invalid`. Convenção pt-BR (a do exemplo “0,0052”):
 * vírgula é decimal e ponto é milhar (“1.500,25” = 1500.25; “12.345.678” = 12345678). Com vírgula e ponto vale o último como
 * decimal (“1,234.56”). Um ponto só, que não forma milhar (“0.005”, “1.5”, “12.25”), é decimal: nunca vira “5”. Um ponto
 * seguido de exatamente 3 dígitos (“1.234”) é ambíguo: recusa (`invalid`), a pessoa escreve “1,234” ou “1234”.
 */
export function readNumber(text) {
  const raw = String(text ?? "").trim().replace(/\s/g, "");
  if (raw === "") return { status: "empty", decimal: null };
  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");
  const dots = (raw.match(/\./g) ?? []).length;
  const commas = (raw.match(/,/g) ?? []).length;
  const thousandsDots = /^[1-9]\d{0,2}(\.\d{3})+$/.test(raw);
  // Um ponto + exatamente 3 dígitos (“1.234”, “6.125”) pode ser milhar ou decimal: dinheiro não adivinha, a pessoa digita a vírgula.
  if (lastComma < 0 && dots === 1 && thousandsDots) return { status: "invalid", decimal: null };
  let normalized;
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalMark = lastComma > lastDot ? "," : ".";
    const thousandsMark = decimalMark === "," ? "." : ",";
    normalized = raw.split(thousandsMark).join("").replace(decimalMark, ".");
  } else if (commas > 1) {
    return { status: "invalid", decimal: null }; // “1,500,000”, “0,00,52”: ambíguo, não adivinha
  } else if (lastComma >= 0) {
    normalized = raw.replace(",", ".");
  } else if (thousandsDots) {
    normalized = raw.split(".").join("");
  } else if (dots > 1) {
    return { status: "invalid", decimal: null };
  } else {
    normalized = raw;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized) || Number(normalized) <= 0) return { status: "invalid", decimal: null };
  return { status: "ok", decimal: normalized };
}

/**
 * O texto que o campo de valor lê de volta: casas da moeda pelo registro (iene sem casas) e o separador da moeda (US$ “5,000.00”,
 * R$ “5.000,00”). Sem número, vazio: ausência nunca vira zero.
 */
export function prefilledAmount(amount, currency = "BRL") {
  const n = amount == null || amount === "" ? NaN : Number(amount);
  if (!Number.isFinite(n)) return "";
  const places = placesOf(currency);
  return n.toLocaleString(currencyUsesDotDecimal(currency) ? "en-US" : "pt-BR", { minimumFractionDigits: places, maximumFractionDigits: places });
}

/** `?amount=` da página “O que tem aqui?” (F36): decimal com ponto, maior que zero; qualquer outra coisa é ignorada (sem prefill e sem erro). */
export function readAmountParam(text) {
  const raw = text == null ? "" : String(text).trim(); // a URL traz número (D1); String(1234.56) = "1234.56"
  return /^\d+(\.\d+)?$/.test(raw) && Number(raw) > 0 ? raw : null;
}

const toUnits = (decimal, places) => {
  const [whole, frac = ""] = decimal.split(".");
  return BigInt(whole + frac.padEnd(places, "0").slice(0, places));
};
const fromUnits = (units, places) => {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(places + 1, "0");
  const text = places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits;
  return negative ? `-${text}` : text;
};

// ---------------------------------------------------------------- cadastro rápido (R-CR1..R-CR7)

export const OTHER_INSTITUTION_KEY = "other";
export const OTHER_INSTITUTION = { key: OTHER_INSTITUTION_KEY, label: "Outra instituição", hint: "é só digitar o nome" };

/** R-CR3: tipo de lugar → `kind` da conta (E5 `new_account.kind`). */
export const PLACE_KINDS = Object.freeze([
  { key: "bank_or_broker", label: "Banco ou corretora" },
  { key: "retirement", label: "Previdência" },
  { key: "crypto", label: "Cripto" },
  { key: "other", label: "Outro" },
]);

const SUGGESTION_HINT = Object.freeze({
  seen_in_transfers: "aparece nas suas transferências",
  already_in_accounts: "aparece nas suas contas",
  declared: "já está em Meus Investimentos", // rascunho de copy: entra na lista de revisão do Owner
});
/** Na voz do consultor (visão do cliente) o dono é o cliente: “aparece nas contas de Camila”. */
const SUGGESTION_HINT_CLIENT = (name) => Object.freeze({
  seen_in_transfers: `aparece nas transferências de ${name}`,
  already_in_accounts: `aparece nas contas de ${name}`,
});

export const suggestionKey = (s) => (s.account_id ? `account:${s.account_id}` : `transfer:${normalizeText(s.name)}`);

/**
 * R-CR2: as instituições que o Fincla já conhece (E4), filtradas por prefixo do texto digitado, sem diferenciar
 * maiúsculas nem acentos; cada uma vira uma opção. Quem chama acrescenta `OTHER_INSTITUTION` no fim (sempre).
 */
export function suggestionOptions(suggestions, text, clientFirstName = null) {
  const hints = clientFirstName ? SUGGESTION_HINT_CLIENT(clientFirstName) : SUGGESTION_HINT;
  const prefix = normalizeText(text);
  const seen = new Set();
  const options = [];
  for (const s of suggestions ?? []) {
    if (prefix && !normalizeText(s.name).startsWith(prefix)) continue;
    const key = suggestionKey(s);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ key, label: s.name, hint: hints[s.hint] ?? null, suggestion: s });
  }
  return options;
}

/** R-CR1: o passo 1 só continua com nome de instituição (só espaços = vazio). */
export function validateInstitution({ name }) {
  return normalizeText(name) === "" ? { name: "Informe onde está o dinheiro." } : {};
}

/**
 * R-CR2/R-CR3: de quem é o dinheiro. Instituição que já é conta de investimento reusa a conta (nome igual ao de uma
 * sugestão com `account_id`, ou a sugestão escolhida); senão cria a conta nova com o tipo de lugar (`kind`).
 */
export function resolveInstitution({ name, placeKind = "bank_or_broker", suggestions = [], selectedKey = null, currency = null }) {
  const typed = String(name ?? "").trim();
  const chosen = selectedKey ? (suggestions ?? []).find((s) => suggestionKey(s) === selectedKey) : null;
  const existing = chosen?.account_id ? chosen : (suggestions ?? []).find((s) => s.account_id && normalizeText(s.name) === normalizeText(typed));
  if (existing) return { account_id: existing.account_id, name: existing.name };
  const account = { name: typed, kind: placeKind };
  if (currency) account.currency = currency;
  return { new_account: account, name: typed };
}

/**
 * R-CR4 (a única conta do FE): sobra = valor − renda fixa − renda variável, campo vazio = 0 SÓ AQUI. `over` quando a
 * soma passa do valor; `rest` (texto decimal) só quando sobra > 0 (sobra 0 → sem linha; nunca “sem detalhe” negativo).
 */
export function splitRest({ valueText, fixedText, equityText, currency = "BRL" }) {
  const value = readAmount(valueText, currency);
  const fixed = readAmount(fixedText, currency);
  const equity = readAmount(equityText, currency);
  if (value.status !== "ok" || fixed.status === "invalid" || equity.status === "invalid") return { rest: null, over: false, known: false };
  const places = placesOf(currency);
  const units = toUnits(value.decimal, places) - (fixed.decimal ? toUnits(fixed.decimal, places) : 0n) - (equity.decimal ? toUnits(equity.decimal, places) : 0n);
  if (units < 0n) return { rest: null, over: true, known: true };
  return { rest: units > 0n ? fromUnits(units, places) : null, over: false, known: true };
}

export const SPLIT_OVER_TYPING_TEXT = "A divisão passou do valor de hoje. Ajuste um dos dois.";

/** A8 (CR16): o texto do 422 `SPLIT_EXCEEDS_VALUE{excess, value}`, com os números do servidor. */
export function splitExceedsText(params, currency = null) {
  const excess = fmtMoney(params?.excess, currency);
  const value = fmtMoney(params?.value, currency);
  if (excess === ABSENT || value === ABSENT) return SPLIT_OVER_TYPING_TEXT;
  return `A divisão passou ${excess} do valor de hoje (${value}). Ajuste um dos dois.`;
}

/** Erros do passo 2 do rápido (R-CR5, R-CR6, R-CR7, A8). `hasAccount` = conta que já existe (valor pode ficar em branco). */
export function validateQuickValue({ valueText, asOf, today, hasAccount, divide, fixedText, equityText, currency = "BRL" }) {
  const errors = {};
  const value = readAmount(valueText, currency);
  if (value.status === "empty" && !hasAccount) errors.value = "Informe o valor de hoje.";
  else if (value.status === "invalid") errors.value = "Confira este campo.";
  if (asOf && today && asOf > today) errors.as_of = "A data não pode ser depois de hoje.";
  if (divide && value.status === "empty" && hasAccount && (readAmount(fixedText, currency).status !== "empty" || readAmount(equityText, currency).status !== "empty")) {
    errors.value = "Informe o valor de hoje."; // a divisão digitada nunca é descartada em silêncio
  }
  if (divide && value.status === "ok") {
    const fixed = readAmount(fixedText, currency);
    const equity = readAmount(equityText, currency);
    if (fixed.status === "invalid" || equity.status === "invalid") errors.split = "Confira este campo.";
    else if (splitRest({ valueText, fixedText, equityText, currency }).over) errors.split = SPLIT_OVER_TYPING_TEXT;
  }
  return errors;
}

/**
 * E5 (corpo do cadastro rápido). Valor em branco com conta existente → `value: null` (“em branco, fica estimado”);
 * a divisão só vai com o que foi preenchido (campo em branco é omitido, nunca “0.00”) e só com Dividir marcado e valor.
 */
export function quickBody({ institution, valueText, asOf, divide, fixedText, equityText, currency = "BRL" }) {
  const value = readAmount(valueText, currency);
  const body = {};
  if (institution.account_id) body.account_id = institution.account_id;
  else body.new_account = institution.new_account;
  body.value = value.status === "ok" ? value.decimal : null;
  if (asOf) body.as_of = asOf;
  if (divide && value.status === "ok") {
    const fixed = readAmount(fixedText, currency);
    const equity = readAmount(equityText, currency);
    const split = {};
    if (fixed.status === "ok") split.fixed_income = fixed.decimal;
    if (equity.status === "ok") split.equity = equity.decimal;
    if (Object.keys(split).length) body.split = split;
  }
  return body;
}

// ---------------------------------------------------------------- tipos de investimento (CC5, L11)

const T = (key, label, group, hint = null) => ({ key, label, group, hint });
export const PRODUCT_TYPES = Object.freeze({
  cdb: T("cdb", "CDB", "fixed_income"),
  lci: T("lci", "LCI", "fixed_income"),
  lca: T("lca", "LCA", "fixed_income"),
  treasury: T("treasury", "Tesouro Direto", "fixed_income"),
  debenture: T("debenture", "Debênture", "fixed_income"),
  other_fixed_income: T("other_fixed_income", "Outro de renda fixa", "fixed_income"),
  stock: T("stock", "Ações", "equity"),
  reit: T("reit", "Fundo imobiliário (FII)", "equity", "comprado na bolsa, com código como HGLG11"),
  etf: T("etf", "ETF", "equity"),
  fund: T("fund", "Fundo de investimento", "fund", "aplicado pelo banco ou corretora"),
  pension_fund: T("pension_fund", "Previdência (PGBL/VGBL)", "fund"),
  crypto: T("crypto", "Cripto", "crypto", "bitcoin e outras"),
  other: T("other", "Outro", "other", "COE, ouro, o que não estiver aqui"),
});

export const CLASS_LABELS = Object.freeze({
  fixed_income: "Renda fixa",
  equity: "Renda variável",
  fund: "Fundos",
  crypto: "Cripto",
  other: "Outros",
});

/** Os tipos agrupados pela classe, na ordem de CC5. `withoutCrypto` = a lista do “O que tem aqui?” (OT14). */
export function typeGroups({ withoutCrypto = false } = {}) {
  return Object.keys(CLASS_LABELS)
    .filter((group) => !(withoutCrypto && group === "crypto"))
    .map((group) => ({ group, label: CLASS_LABELS[group], types: Object.values(PRODUCT_TYPES).filter((t) => t.group === group) }));
}

/** O molde de campos do tipo: renda fixa, ação/FII/ETF, fundo/previdência/outro ou cripto (R-CC1). */
export function formKindOf(productType) {
  const group = PRODUCT_TYPES[productType]?.group;
  if (group === "fixed_income") return "fixed";
  if (group === "equity") return "equity";
  if (group === "crypto") return "crypto";
  return "fund";
}

/** R-CC1: passos do cadastro completo (tipo, campos do tipo e, só na renda fixa, o valor de hoje). */
export function completeSteps(productType) {
  return formKindOf(productType) === "fixed" ? ["type", "terms", "value"] : ["type", "terms"];
}

export const YIELD_KINDS = Object.freeze([
  { key: "cdi_percent", label: "% do CDI", unit: "% do CDI" },
  { key: "ipca_plus", label: "IPCA +", unit: "IPCA + {n}%" },
  { key: "prefixed_annual", label: "% ao ano", unit: "{n}% ao ano" },
  { key: "selic_plus", label: "Selic +", unit: "Selic + {n}%" },
]);

export const LIQUIDITY_OPTIONS = Object.freeze([
  { key: "at_maturity", label: "Só no vencimento" },
  { key: "daily", label: "Em qualquer dia" },
]);

/** Estado inicial de um investimento em preenchimento (completo e itens do “O que tem aqui?”). */
export const emptyInvestment = (today = "") => ({
  productType: "cdb", name: "", nameTouched: false, appliedText: "", appliedOn: "", yieldKind: "cdi_percent", yieldText: "", maturityOn: "",
  liquidity: "at_maturity", valueText: "", asOf: today, ticker: "", quantityText: "", averageText: "", unitText: "", dividendsText: "",
});

// ---------------------------------------------------------------- validação e corpo do completo (R-CC*, A8)

const REQUIRED = Object.freeze({
  value: "Informe o valor de hoje.",
  applied_amount: "Informe quanto você aplicou.",
  applied_on: "Informe quando você aplicou.",
  ticker: "Informe o código.",
  quantity: "Informe a quantidade.",
  // Rascunho de copy: A8 não tem texto para estes dois campos da ação.
  average_price: "Informe o preço médio.",
  unit_price: "Informe o preço de hoje.",
  name: "Informe o nome.",
});
const INVALID = "Confira este campo.";

/** “Quanto aplicou” precisa ser positivo (o servidor recusa 0): zero lê como inválido. */
const positiveStatus = (text, currency) => {
  const read = readAmount(text, currency);
  return read.status === "ok" && !(Number(read.decimal) > 0) ? "invalid" : read.status;
};

const need = (errors, field, status) => {
  if (status === "empty") errors[field] = REQUIRED[field] ?? INVALID;
  else if (status === "invalid") errors[field] = INVALID;
};

/**
 * Erros de um passo do cadastro completo, com os textos de A8 (`INVESTMENT_FIELD_REQUIRED`) e a regra do vencimento.
 * `step` ∈ `terms` | `value` (o passo do tipo não tem campo). Cripto aceita valor OU preço de hoje (R-CC1).
 */
export function validateInvestmentStep(step, form, { today = null, currency = "BRL" } = {}) {
  const errors = {};
  const kind = formKindOf(form.productType);
  if (step === "terms") {
    if (kind === "fixed") {
      need(errors, "applied_amount", positiveStatus(form.appliedText, currency));
      if (!form.appliedOn) errors.applied_on = REQUIRED.applied_on;
      else if (today && form.appliedOn > today) errors.applied_on = "A data não pode ser depois de hoje.";
      if (form.maturityOn && form.appliedOn && form.maturityOn <= form.appliedOn) errors.maturity_on = "O vencimento vem depois da aplicação.";
      if (form.yieldText.trim() && readNumber(form.yieldText).status !== "ok") errors.yield_value = INVALID;
    } else if (kind === "equity") {
      if (!form.ticker.trim()) errors.ticker = REQUIRED.ticker;
      need(errors, "quantity", readNumber(form.quantityText).status);
      need(errors, "average_price", readAmount(form.averageText, currency).status);
      const unit = readAmount(form.unitText, currency).status;
      if (unit === "empty") errors.unit_price = REQUIRED.unit_price;
      else if (unit === "invalid") errors.unit_price = INVALID;
      if (readAmount(form.dividendsText, currency).status === "invalid") errors.dividends_received = INVALID;
    } else if (kind === "crypto") {
      if (!form.ticker.trim()) errors.name = "Informe a moeda.";
      need(errors, "quantity", readNumber(form.quantityText).status);
      const value = readAmount(form.valueText, currency).status;
      const unit = readAmount(form.unitText, currency).status;
      if (value === "invalid") errors.value = INVALID;
      if (unit === "invalid") errors.unit_price = INVALID;
      if (value === "empty" && unit === "empty") errors.value = REQUIRED.value;
      optionalApplied(errors, form, currency, today);
    } else {
      if (!form.name.trim()) errors.name = REQUIRED.name;
      optionalApplied(errors, form, currency, today);
    }
  }
  if (step === "value") {
    need(errors, "value", readAmount(form.valueText, currency).status);
    if (form.asOf && today && form.asOf > today) errors.as_of = "A data não pode ser depois de hoje.";
  }
  if (step === "terms" && kind === "fund") {
    const value = readAmount(form.valueText, currency).status;
    need(errors, "value", value);
    if (form.asOf && today && form.asOf > today) errors.as_of = "A data não pode ser depois de hoje.";
  }
  return errors;
}

/** “Quanto aplicou” e “Quando” são opcionais (P13): em branco = “não sei”; preenchido tem de ser legível. */
function optionalApplied(errors, form, currency, today) {
  const applied = positiveStatus(form.appliedText, currency);
  if (applied === "invalid") errors.applied_amount = INVALID;
  // O servidor (E6) quer o par: quanto e quando andam juntos ou nenhum dos dois.
  else if (applied === "empty" && form.appliedOn) errors.applied_amount = REQUIRED.applied_amount;
  else if (applied === "ok" && !form.appliedOn) errors.applied_on = "Informe quando você aplicou.";
  if (form.appliedOn && today && form.appliedOn > today) errors.applied_on = "A data não pode ser depois de hoje.";
}

/**
 * O corpo de E6/E7 (e dos itens de E6b): só o que foi preenchido (campo em branco nunca vai como “0.00”). A classe não
 * vai: o servidor deduz do `product_type` (L11). `name` = o digitado, senão o sugerido pelo servidor (E7), nunca montado aqui.
 */
export function positionBody(form, { accountId = null, currency = "BRL", suggestedName = null, valueOverride = null, includeAccount = true } = {}) {
  const kind = formKindOf(form.productType);
  const body = { product_type: form.productType };
  if (includeAccount) {
    if (accountId) body.account_id = accountId;
    else { body.account_id = null; body.currency = currency; }
  }
  const put = (key, status) => { if (status.status === "ok") body[key] = status.decimal; };
  const name = form.nameTouched ? form.name.trim() : (suggestedName ?? form.name).trim();
  if (kind === "fixed") {
    if (name) body.name = name;
    put("applied_amount", readAmount(form.appliedText, currency));
    if (form.appliedOn) body.applied_on = form.appliedOn;
    const rate = readNumber(form.yieldText);
    if (rate.status === "ok") { body.yield_kind = form.yieldKind; body.yield_value = rate.decimal; }
    if (form.maturityOn) body.maturity_on = form.maturityOn;
    body.liquidity = form.liquidity;
    put("value", valueOverride ? { status: "ok", decimal: valueOverride } : readAmount(form.valueText, currency));
    if (form.asOf) body.as_of = form.asOf;
  } else if (kind === "equity") {
    body.ticker = form.ticker.trim().toUpperCase();
    const quantity = readNumber(form.quantityText);
    if (quantity.status === "ok") body.quantity = quantity.decimal;
    put("average_price", readAmount(form.averageText, currency));
    put("unit_price", readAmount(form.unitText, currency));
    put("dividends_received", readAmount(form.dividendsText, currency));
    if (form.nameTouched && name) body.name = name;
  } else if (kind === "crypto") {
    body.ticker = form.ticker.trim();
    const quantity = readNumber(form.quantityText);
    if (quantity.status === "ok") body.quantity = quantity.decimal;
    put("value", valueOverride ? { status: "ok", decimal: valueOverride } : readAmount(form.valueText, currency));
    put("unit_price", readAmount(form.unitText, currency));
    put("applied_amount", readAmount(form.appliedText, currency));
    if (form.appliedOn) body.applied_on = form.appliedOn;
    if (form.asOf) body.as_of = form.asOf;
  } else {
    if (name) body.name = name;
    put("applied_amount", readAmount(form.appliedText, currency));
    if (form.appliedOn) body.applied_on = form.appliedOn;
    put("value", valueOverride ? { status: "ok", decimal: valueOverride } : readAmount(form.valueText, currency));
    if (form.asOf) body.as_of = form.asOf;
  }
  return body;
}

// ---------------------------------------------------------------- modo edição (Q-B6-2, E8)

/** O formulário do cadastro completo preenchido com o que o E3 devolveu (só atributos que o E8 aceita; o resto fica em branco). */
export function formFromPosition(position, { today = "" } = {}) {
  const c = position?.conditions ?? {};
  const currency = position?.currency ?? "BRL";
  const money = (m) => prefilledAmount(amountOf(m), currency);
  return {
    ...emptyInvestment(today),
    productType: position?.product_type ?? c.product_type ?? "other",
    name: position?.name ?? "",
    nameTouched: true,
    yieldKind: c.yield_kind ?? "cdi_percent",
    yieldText: String(c.yield_value ?? "").replace(".", ","), // o servidor manda com ponto; o campo é pt-BR (“6.125” leria 6125)
    maturityOn: c.maturity_on ?? "",
    liquidity: c.liquidity ?? "at_maturity",
    ticker: c.ticker ?? "",
    quantityText: String(c.quantity ?? "").replace(".", ","),
    averageText: money(c.average_price),
    dividendsText: money(c.dividends_received),
  };
}

/** Os atributos editáveis (E8) que este formulário diz, por tipo; opcional em branco = `null` (limpa). `value` nunca entra. */
function editableAttributes(form, currency) {
  const kind = formKindOf(form.productType);
  const out = { product_type: form.productType };
  if (kind === "fixed") {
    out.name = form.name.trim();
    const rate = readNumber(form.yieldText);
    out.yield_kind = rate.status === "ok" ? form.yieldKind : null;
    out.yield_value = rate.status === "ok" ? rate.decimal : null;
    out.maturity_on = form.maturityOn || null;
    out.liquidity = form.liquidity;
  } else if (kind === "equity") {
    out.ticker = form.ticker.trim().toUpperCase();
    const quantity = readNumber(form.quantityText);
    out.quantity = quantity.status === "ok" ? quantity.decimal : null;
    const average = readAmount(form.averageText, currency);
    out.average_price = average.status === "ok" ? average.decimal : null;
    const dividends = readAmount(form.dividendsText, currency);
    out.dividends_received = dividends.status === "ok" ? dividends.decimal : null;
  } else if (kind === "crypto") {
    out.ticker = form.ticker.trim();
    const quantity = readNumber(form.quantityText);
    out.quantity = quantity.status === "ok" ? quantity.decimal : null;
  } else {
    out.name = form.name.trim();
  }
  return out;
}

const sameAttribute = (a, b) => (a === b || (a != null && b != null && /^-?\d+(\.\d+)?$/.test(String(a)) && /^-?\d+(\.\d+)?$/.test(String(b)) && Number(a) === Number(b)));

/** E8: só o que mudou em relação ao que o E3 trouxe (`base`); corpo vazio = nada a salvar. */
export function positionPatchBody(form, base, { currency = "BRL" } = {}) {
  const now = editableAttributes(form, currency);
  const before = editableAttributes(base, currency);
  const body = {};
  for (const [key, value] of Object.entries(now)) if (!sameAttribute(value, before[key])) body[key] = value;
  // O rendimento é um par: mudou um, vão os dois.
  if ("yield_kind" in body || "yield_value" in body) { body.yield_kind = now.yield_kind; body.yield_value = now.yield_value; }
  return body;
}

/** A8 no modo edição: os mesmos textos dos campos do tipo; aplicado, data e valor não existem aqui. */
export function validateEditStep(form, { currency = "BRL" } = {}) {
  const errors = validateInvestmentStep("terms", { ...form, appliedOn: "" }, { currency });
  for (const key of ["applied_amount", "applied_on", "unit_price", "value", "as_of", "maturity_on"]) delete errors[key];
  if (formKindOf(form.productType) === "fixed" && !form.name.trim()) errors.name = REQUIRED.name;
  return errors;
}

/** Os campos que a prévia (E7) precisa para fazer sentido: sem eles, nenhuma chamada (o servidor recusaria). */
export function previewReady(form, { currency = "BRL" } = {}) {
  const kind = formKindOf(form.productType);
  const ok = (text) => readAmount(text, currency).status === "ok";
  if (kind === "fixed") return ok(form.valueText) && ok(form.appliedText) && Boolean(form.appliedOn);
  if (kind === "equity") return ok(form.unitText) && ok(form.averageText) && readNumber(form.quantityText).status === "ok" && Boolean(form.ticker.trim());
  if (kind === "crypto") return (ok(form.valueText) || ok(form.unitText)) && readNumber(form.quantityText).status === "ok" && Boolean(form.ticker.trim());
  return ok(form.valueText);
}

/** O nome que a tela mostra no campo “Nome”: o digitado; senão o sugerido pelo servidor (R-CC3). */
export const displayedName = (form, suggestedName) => (form.nameTouched ? form.name : (suggestedName ?? form.name));

// ---------------------------------------------------------------- recompensa do vencimento (R-CC7, Q-B5-5)

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const dayNumber = (iso) => { const m = ISO.exec(iso ?? ""); return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : null; };
const fromDayNumber = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

/** “2026-12-10” → “10/12/2026” (sempre com o ano: o texto da recompensa é a data inteira). */
export const fmtFullDate = (iso) => { const m = ISO.exec(iso ?? ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : ABSENT; };

/**
 * R-CC7: a data do aviso = vencimento − 30 dias (data, não dinheiro). Faltando menos de 30 dias o aviso “já passou”:
 * Q-B5-5 → “Você recebe o aviso agora: vence em {n} dias.”. Sem vencimento (ou já vencido) → `null` (sem recompensa).
 */
export function maturityReward(maturityOn, today) {
  const due = dayNumber(maturityOn);
  const now = dayNumber(today);
  if (due == null || now == null) return null;
  const left = due - now;
  if (left <= 0) return null;
  const alertOn = fromDayNumber(due - 30);
  if (alertOn >= today) return `Você recebe um aviso em ${fmtFullDate(alertOn)}, 30 dias antes de vencer.`;
  return `Você recebe o aviso agora: vence em ${left} ${left === 1 ? "dia" : "dias"}.`;
}

// ---------------------------------------------------------------- “O que tem aqui?” (R-OT*)

/** OT10 (R-OT4): de onde vem o parado = o que foi declarado + o que entrou depois, com a data. Parcela sem data sai (§5). */
export function bucketOrigin(detail, { today = null, pendingCount = 1 } = {}) {
  if (!detail) return null;
  const parts = [];
  const declared = amountOf(detail.declared);
  if (declared != null && Number(declared) > 0) parts.push(`${fmtMoney(detail.declared)} que você declarou`);
  const pending = amountOf(detail.pending);
  if (pending != null && Number(pending) > 0 && detail.pending_since) {
    const verb = pendingCount > 1 ? "desde" : "em";
    parts.push(`${fmtMoney(detail.pending)} que entrou ${verb} ${fmtDate(detail.pending_since, today)}`);
  }
  return parts.length ? `De onde vem: ${parts.join(" + ")}.` : null;
}

/** OT3 (L2): a pergunta; o balde `unspecified` (cadastro rápido) tem a variante “O que são os {valor} em {inst}?”. */
export function idleQuestion({ bucketClass, value, institutionShortName }) {
  if (bucketClass === "unspecified") return `O que são os ${fmtMoney(value)} em ${institutionShortName ?? "esta instituição"}?`;
  return `O que tem nos ${fmtMoney(value)} sem detalhe?`;
}

/** R-OT6: o item do “O que tem aqui?” vira uma linha da lista “Já informado”: classe em minúsculas + “informado agora”. */
export const itemMeta = (productType) => `${(CLASS_LABELS[PRODUCT_TYPES[productType]?.group] ?? "").toLowerCase()} · informado agora`;

/** R-OT3: o apoio abaixo do “Quanto” quando o item passa do valor sem detalhe (E6b-preview `excess`). */
export const excessHint = (excess, currency = null) => `${fmtMoney(excess, currency)} a mais que o valor sem detalhe. Ao salvar, perguntamos de onde veio.`;

// ---------------------------------------------------------------- avisos de sucesso (R-CC8, R-OT6, CR18, CC24)

/** CR18 / CC24 / R-OT6: o aviso depois de salvar. Nenhum artigo antes do nome (O5). */
export function savedNoticeParts({ name, value }) {
  return { name, tail: `entrou em Meus Investimentos: ${fmtMoney(value)}` };
}

/** T34: depois de “Coloquei mais dinheiro”: o total sobe o excesso como dinheiro colocado (estimado até conferir). */
export function newMoneyNotice({ name, shortName, institutionValue, excess }) {
  return `${name} informado. ${shortName} agora soma ${fmtMoney(institutionValue)}, com ${fmtMoney(excess)} que você colocou. Fica estimado até você conferir.`;
}

/** T35: depois de “Já estava em {inst}”: nada sobe, a pessoa confere o total. */
export const checkRequestedNotice = (name) => `${name} informado. Confira o valor de hoje para acertar o total.`;


/**
 * Em que campo da tela cai o erro de campo do servidor (`null` = a tela não tem esse campo: vale a linha geral, nunca um erro
 * escondido). A moeda de cripto é o “Moeda” (`name`); na edição só existem os atributos que o E8 aceita.
 */
export function fieldSlot(field, productType, { editing = false } = {}) {
  const kind = formKindOf(productType);
  const slots = editing
    ? { fixed: ["name", "yield_value", "maturity_on"], equity: ["ticker", "quantity", "average_price", "dividends_received"], crypto: ["quantity"], fund: ["name"] }
    : { fixed: ["name", "applied_amount", "applied_on", "yield_value", "maturity_on", "value", "as_of"], equity: ["ticker", "quantity", "average_price", "unit_price", "dividends_received"], crypto: ["quantity", "value", "unit_price", "applied_amount", "applied_on", "as_of"], fund: ["name", "applied_amount", "applied_on", "value", "as_of"] };
  if (kind === "crypto" && field === "ticker") return "name";
  return (slots[kind] ?? []).includes(field) ? field : null;
}

/**
 * Idem para a janela “O que tem aqui?”: só o que o editor dela desenha. Passo `kind` = tipo + Quanto + Nome (ação não tem
 * Quanto); passo `terms` = os campos do tipo sem nome e sem “valor de hoje” (nem “Em que data?”). `null` = linha geral.
 */
export function idleFieldSlot(field, productType) {
  const kind = formKindOf(productType);
  if (kind === "crypto" && field === "ticker") return { key: "name", step: "terms" };
  const onKind = kind === "equity" ? ["name"] : ["value", "name"];
  const onTerms = {
    fixed: ["applied_amount", "applied_on", "yield_value", "maturity_on"],
    equity: ["ticker", "quantity", "average_price", "unit_price", "dividends_received"],
    crypto: ["quantity", "unit_price", "applied_amount", "applied_on"],
    fund: ["applied_amount", "applied_on"],
  }[kind] ?? ["applied_amount", "applied_on"];
  if (onKind.includes(field)) return { key: field, step: "kind" };
  if (onTerms.includes(field)) return { key: field, step: "terms" };
  return null;
}

/** O texto do erro de campo no cadastro: `value` inválido não é “use Conferir valor” (isso é da edição de um investimento que já existe). */
export function createFieldText(view) {
  return view?.code === "INVESTMENT_FIELD_INVALID" && view.field === "value" ? "Confira este campo." : view?.text;
}
