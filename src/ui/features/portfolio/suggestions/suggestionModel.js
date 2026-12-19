import { CLASS_LABELS, normalizeText } from "../create/createModel.js";
import { amountOf, fmtDate, fmtMoney, signOf } from "../model/portfolioFormat.js";
import { toDecimal } from "../shared/CheckValueDialog.jsx";

/**
 * Regras puras de B14/B15 (sugestão do consultor). A tela NUNCA monta a linha legal (R-S8): mostra `legal_line` /
 * `legal_line_preview` como o servidor mandou. Sugestão nunca entra em total, barra ou lista (R-S2): nada aqui soma.
 */

export const NAME_MAX = 80; // Q-B14-7
export const MESSAGE_MAX = 280; // Q-B14-7
export const NO_BADGE_NAME = "quem acompanha suas finanças"; // Q-C9 / P4: consultor sem nome
export const GONE_NOTICE = "Esta sugestão não está mais disponível."; // B15 §5 (derivado)
export const CHANGED_NOTICE = "Esta sugestão já mudou. A lista foi atualizada."; // B14 §6, A8
export const OTHER_WHERE = "other";

/** As quatro classes que o formulário oferece (R-SG6), na ordem da grade 2×2. */
export const SUGGESTION_CLASSES = Object.freeze([
  { key: "fixed_income", label: CLASS_LABELS.fixed_income },
  { key: "equity", label: CLASS_LABELS.equity },
  { key: "fund", label: CLASS_LABELS.fund },
  { key: "crypto", label: CLASS_LABELS.crypto },
]);

const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
const classWord = (assetClass) => (CLASS_LABELS[assetClass] ?? "").toLowerCase();
const badgeOf = (card) => text(card?.badge_name);

/** O nome da instituição da sugestão: a da carteira (por `account_id`) ou o nome livre. */
export function institutionLabel(card, institutions = []) {
  const known = card?.account_id ? (institutions ?? []).find((i) => i.account_id === card.account_id) : null;
  return text(known?.name) ?? text(card?.institution_name);
}

/** O cartão de B15 (SC2–SC10) pronto para desenhar. Valor ausente = “—” (nunca R$ 0,00). */
export function cardView(card, { institutions = [], today = null } = {}) {
  const badge = badgeOf(card);
  const where = institutionLabel(card, institutions);
  const amount = card?.amount && amountOf(card.amount) != null ? fmtMoney(card.amount) : "—";
  const message = text(card?.message);
  return {
    badge: badge ?? NO_BADGE_NAME,
    label: `Sugestão de ${badge ?? NO_BADGE_NAME}`,
    title: `${card?.name ?? ""} · ${amount}`,
    amount,
    where: where ? `na ${where}` : null,
    meta: [classWord(card?.asset_class), where ? `na ${where}` : null].filter(Boolean).join(" · "),
    sentOn: card?.sent_on ? `enviada em ${fmtDate(card.sent_on, today)}` : null,
    message: message ? `“${message}”` : null,
    legalLine: text(card?.legal_line),
    status: card?.status ?? null,
  };
}

/** Q-B15-5: um cartão “Sugestão de {nome}”, dois ou mais “Sugestões de {nome}”. */
export function sectionLabel(cards) {
  const list = cards ?? [];
  const name = badgeOf(list[0]) ?? NO_BADGE_NAME;
  return `${list.length > 1 ? "Sugestões" : "Sugestão"} de ${name}`;
}

/** Q-B13-6: abertas primeiro, depois a mais nova (data de envio, empate pelo id para ficar estável). */
export function orderForConsultant(cards) {
  const rank = (c) => (c.status === "open" ? 0 : 1);
  return [...(cards ?? [])].sort((a, b) => rank(a) - rank(b) || String(b.sent_on ?? "").localeCompare(String(a.sent_on ?? "")) || String(a.suggestion_id).localeCompare(String(b.suggestion_id)));
}

export const STATUS_LABEL = Object.freeze({ open: "aberta", done: "feita", dismissed: "dispensada" });

/** R-AI8 / AI13–AI15: o texto da linha da lista do consultor. Sem nome do cliente: “Seu cliente” (P3). */
export function consultantRowText(card, { clientName = null, today = null } = {}) {
  const name = text(clientName);
  const sent = `enviada em ${fmtDate(card?.sent_on, today)}`;
  let detail;
  if (card?.status === "done") {
    const done = card.fulfilled;
    detail = `${name ? `a ${name}` : "Seu cliente"} informou ${fmtMoney(done?.amount)} em ${fmtDate(done?.on, today)}`;
  } else if (card?.status === "dismissed") {
    detail = `${sent} · dispensada em ${fmtDate(card.status_changed_on, today)}`;
  } else {
    detail = `${sent} · ${name ?? "Seu cliente"} ainda não respondeu`;
  }
  return { detail, statusLabel: STATUS_LABEL[card?.status] ?? null };
}

/** R-SG1: “{Nome} tem {parado} sem detalhe em {instituição}.” só com parado > 0; sem nome: “Seu cliente”. */
export function idleHelp({ clientName = null, institution = null } = {}) {
  const idle = institution?.idle_cash;
  if (!institution || !idle || !((signOf(idle) ?? 0) > 0)) return null;
  return `${text(clientName) ?? "Seu cliente"} tem ${fmtMoney(idle)} sem detalhe em ${institution.short_name ?? institution.name}.`;
}

const institutionOf = (form, institutions) => (form?.where && form.where !== OTHER_WHERE ? (institutions ?? []).find((i) => i.account_id === form.where) ?? null : null);

/** A moeda do campo de valor: a da instituição escolhida; “outra” → a base da organização (BRL só para o formato). */
export function formCurrency(form, institutions, baseCurrency = "BRL") {
  return institutionOf(form, institutions)?.currency ?? baseCurrency;
}

/** B14 §6: os erros por campo (textos derivados e aprovados na tabela). Vazio = pode enviar. */
export function validateSuggestionForm(form, { institutions = [], baseCurrency = "BRL" } = {}) {
  const errors = {};
  if (!SUGGESTION_CLASSES.some((c) => c.key === form?.assetClass)) errors.assetClass = "Escolha o tipo.";
  const name = text(form?.name);
  if (!name) errors.name = "Informe o nome do investimento.";
  else if (name.length > NAME_MAX) errors.name = "O nome vai até 80 caracteres.";
  const known = institutionOf(form, institutions);
  const free = form?.where === OTHER_WHERE ? text(form?.otherName) : null;
  if (!known && !free) {
    if (form?.where === OTHER_WHERE) errors.otherName = "Informe o nome da instituição.";
    else errors.where = "Escolha onde.";
  }
  const amount = toDecimal(form?.amount ?? "", formCurrency(form, institutions, baseCurrency));
  if (amount == null || !(Number(amount) > 0)) errors.amount = "Informe um valor maior que zero.";
  if ((form?.message ?? "").trim().length > MESSAGE_MAX) errors.message = "A mensagem vai até 280 caracteres.";
  return errors;
}

/**
 * E19b. Instituição da cliente → `account_id` + a moeda dela; “outra” → `institution_name` e SEM moeda: o servidor usa a
 * moeda base da organização (Q-B14-3). Mensagem em branco não vai. `null` se o formulário não passa em `validate`.
 */
export function buildSuggestionBody(form, { institutions = [], baseCurrency = "BRL" } = {}) {
  const known = institutionOf(form, institutions);
  const currency = formCurrency(form, institutions, baseCurrency);
  const amount = toDecimal(form?.amount ?? "", currency);
  if (amount == null) return null;
  const body = { asset_class: form.assetClass, name: text(form.name), ...(known ? { account_id: known.account_id } : { institution_name: text(form.otherName) }), amount };
  if (known) body.currency = known.currency;
  const message = text(form.message);
  if (message) body.message = message;
  return body;
}

/**
 * E19d, corpo mínimo (R-S4, R32): o valor INFORMADO e a data; o que a pessoa trocou vai junto (`changes`); o resto o
 * servidor completa pela sugestão. Valor ilegível ou zero → `null`.
 */
export function fulfillBody({ value, asOf, currency, changes = {}, sourceBucket = null, excessAnswer = null }) {
  const decimal = toDecimal(value ?? "", currency);
  if (decimal == null || !(Number(decimal) > 0) || !asOf) return null;
  const body = { value: decimal, as_of: asOf, ...changes };
  if (sourceBucket) body.source_bucket = sourceBucket;
  if (excessAnswer) body.excess_answer = excessAnswer;
  return body;
}

/** SC27: a frase do efeito (sai do parado, entra na barra, o total não muda). Sem os dois números do servidor, sem frase. */
export function effectView({ institution, bucketAfter, assetClass }) {
  const before = institution?.idle_cash;
  if (!institution || !before || amountOf(before) == null || !bucketAfter || amountOf(bucketAfter) == null) return null;
  return {
    lead: `Sai do dinheiro parado da ${institution.short_name ?? institution.name}: `,
    strong: `${fmtMoney(before)} → ${fmtMoney(bucketAfter)}`,
    tail: ` e entra na barra, em ${CLASS_LABELS[assetClass] ?? ""}. O total da ${institution.short_name ?? institution.name} continua ${fmtMoney(institution.value)}.`,
  };
}

/** Os textos dos avisos com Desfazer (B14 §5, B15 §6, T32). */
export function noticeText(kind, { card = null, clientName = null } = {}) {
  const badge = badgeOf(card) ?? NO_BADGE_NAME;
  switch (kind) {
    case "sent": return text(clientName) ? `Sugestão enviada para a ${text(clientName)}.` : "Sugestão enviada.";
    case "withdrawn": return "Sugestão retirada.";
    case "dismissed": return `Sugestão dispensada. ${badge[0].toUpperCase()}${badge.slice(1)} vê como dispensada.`;
    case "fulfilled": return `${card?.name ?? "Investimento"} informado. A sugestão de ${badge} ficou como feita.`;
    default: return null;
  }
}

const statusOf = (error) => error?.response?.status ?? null;
const codeOf = (error) => error?.response?.data?.detail?.error ?? null;

/** B15 §5: 404/409 ao responder = a sugestão saiu (retirada ou já respondida); outro erro = “Não foi possível salvar”. */
export function respondFailure(error) {
  const status = statusOf(error);
  return status === 404 || (status === 409 && codeOf(error) === "SUGGESTION_NOT_OPEN") ? { gone: true, text: GONE_NOTICE } : { gone: false, text: null };
}

/** B14 §6: retirar uma que já mudou (409 SUGGESTION_NOT_OPEN) relê a lista. */
export function withdrawFailure(error) {
  return statusOf(error) === 409 && codeOf(error) === "SUGGESTION_NOT_OPEN" ? { reload: true, text: CHANGED_NOTICE } : { reload: false, text: null };
}

/** R-SC7: o `?suggestion=` da URL (texto ou objeto do roteador). */
export function suggestionIdFromSearch(search) {
  if (!search) return null;
  const raw = typeof search === "string" ? new URLSearchParams(search).get("suggestion") : search.suggestion;
  return text(raw);
}


/** Valor da opção “Criar a conta {nome}” no campo “Onde” de “Fiz este investimento” (Q-B14-2 a). */
export const CREATE_ACCOUNT = "__create_account__";

/** A instituição já declarada com este nome (sem acento nem caixa): quem escolhe aquela nunca cria uma duplicada. */
export function matchInstitution(name, institutions = []) {
  const wanted = normalizeText(name);
  if (!wanted) return null;
  return (institutions ?? []).find((i) => normalizeText(i.name) === wanted) ?? null;
}

export const INVESTMENT_ACCOUNT_TYPES = Object.freeze(["investment", "crypto"]);

/** A conta de investimento/cripto ATIVA da cliente com este nome (sem acento nem caixa), mesmo sem declaração; conta corrente não conta. */
export function matchInvestmentAccount(name, accounts = []) {
  const wanted = normalizeText(name);
  if (!wanted) return null;
  return (accounts ?? []).find((a) => a && a.is_active !== false && INVESTMENT_ACCOUNT_TYPES.includes(a.type) && normalizeText(a.name) === wanted) ?? null;
}

/**
 * Q-B14-2 (a): sugestão de nome livre (“outra”) cuja instituição a cliente ainda não tem → a opção “Criar a conta {nome}”,
 * com o nome livre da sugestão. Sugestão de instituição que ela já tem, ou nome que já é instituição declarada: sem opção.
 */
export function createAccountOption(card, institutions = [], accounts = []) {
  const name = text(card?.institution_name);
  if (card?.account_id || !name || matchInstitution(name, institutions) || matchInvestmentAccount(name, accounts)) return null;
  return { name, label: `Criar a conta ${name}` };
}

/** Corpo de `POST /accounts` para a instituição nova: conta de investimento (cripto na classe cripto), sem saldo inventado. */
export function createAccountBody({ name, assetClass, currency }) {
  const body = { name, type: assetClass === "crypto" ? "crypto" : "investment" };
  if (currency) body.currency = currency;
  return body;
}
