import { z } from "zod";
import { FC, FC_MODAL, NEW_VALUE, PANEL, isRealYmd } from "./searchContract.js";

/**
 * Converte string vazia / só espaços em `undefined` para não poluir o estado tipado.
 * Limita tamanho para mitigar URLs absurdamente longas.
 */
function optionalTrimmedString(max = 4096) {
  return z.preprocess((val) => {
    if (val == null || val === "") return undefined;
    const s = String(val).trim();
    if (s === "") return undefined;
    return s.length > max ? s.slice(0, max) : s;
  }, z.string().max(max).optional());
}

/** UUID opaco na URL: formato inválido vira `undefined` sem falhar o schema inteiro. */
function optionalUuidParam() {
  return z.preprocess((val) => {
    if (val == null || val === "") return undefined;
    const s = String(val).trim();
    if (!s) return undefined;
    return z.string().uuid().safeParse(s).success ? s : undefined;
  }, z.string().uuid().optional());
}

/** Id de transação na URL: UUID (API) ou inteiro positivo (id numérico). */
function optionalTxIdParam() {
  return z.preprocess((val) => {
    if (val == null || val === "") return undefined;
    const s = String(val).trim();
    if (!s) return undefined;
    if (z.string().uuid().safeParse(s).success) return s;
    return /^\d+$/.test(s) ? s : undefined;
  }, z.string().optional());
}

/** Decimal com ponto, maior que zero (`?amount=1500.50`); qualquer outra coisa vira `undefined`. */
function optionalPositiveDecimalParam() {
  return z.preprocess((val) => {
    if (typeof val !== "string" && typeof val !== "number") return undefined;
    const s = String(val).trim();
    // Número, não texto: o serializador de URL do roteador poria aspas num texto que parece número (?amount=%22…%22).
    return /^\d+(\.\d+)?$/.test(s) && Number(s) > 0 ? Number(s) : undefined;
  }, z.number().optional());
}

const fcModalSchema = z.preprocess((val) => {
  const s = val == null || val === "" ? "" : String(val).trim();
  if (s === FC_MODAL.NEW_TRANSACTION || s === FC_MODAL.NEW_REFUND || s === FC_MODAL.EDIT_TRANSACTION || s === FC_MODAL.NEW_RECURRING) return s;
  return undefined;
}, z.enum([FC_MODAL.NEW_TRANSACTION, FC_MODAL.NEW_REFUND, FC_MODAL.EDIT_TRANSACTION, FC_MODAL.NEW_RECURRING]).optional());

const fcSimItemSchema = z.preprocess((val) => {
  const s = val == null || val === "" ? "" : String(val).trim();
  const allowed = [
    "recurring_expense",
    "installment_expense",
    "recurring_income",
    "oneoff_income",
    "category_adjustment",
  ];
  return allowed.includes(s) ? s : undefined;
}, z.enum([
  "recurring_expense",
  "installment_expense",
  "recurring_income",
  "oneoff_income",
  "category_adjustment",
]).optional());

/** `fc_add` / `fc_sim_open`: na URL é `"1"`; alguns loaders entregam número `1`. */
const fcUrlFlagOneSchema = z.preprocess((val) => {
  if (val == null || val === "" || val === false) return undefined;
  if (val === 1 || val === true) return "1";
  const s = String(val).trim();
  return s === "1" ? "1" : undefined;
}, z.literal("1").optional());

/** `YYYY-MM-DD` ou `undefined`. */
const fcYmdSchema = z.preprocess((val) => {
  const s = val == null ? "" : String(val).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
}, z.string().optional());

/** `YYYY-MM-DD` que existe no calendário, ou `undefined` (deep link de Lançamentos). */
const fcRealYmdSchema = z.preprocess((val) => {
  const s = val == null ? "" : String(val).trim();
  return isRealYmd(s) ? s : undefined;
}, z.string().optional());

/** Semana do Extrato do cartão: `YYYY-MM-DD..YYYY-MM-DD`, as duas datas reais e em ordem; senão `undefined`. */
const fcWeekRangeSchema = z.preprocess((val) => {
  const s = val == null ? "" : String(val).trim();
  const [from, to, ...rest] = s.split("..");
  return rest.length === 0 && isRealYmd(from) && isRealYmd(to) && from <= to ? s : undefined;
}, z.string().optional());

/** Enum estrito: qualquer outro valor (inclusive caixa diferente) vira `undefined`. */
function fcStrictEnum(values) {
  return z.preprocess((val) => {
    const s = val == null ? "" : String(val).trim();
    return values.includes(s) ? s : undefined;
  }, z.enum(values).optional());
}

/** `YYYY-MM` ou `undefined`. */
const fcYmSchema = z.preprocess((val) => {
  const s = val == null ? "" : String(val).trim();
  return /^\d{4}-\d{2}$/.test(s) ? s : undefined;
}, z.string().optional());

/** `week` | `month` ou `undefined`. */
const fcCalViewSchema = z.preprocess((val) => {
  const s = val == null ? "" : String(val).trim();
  return s === "week" || s === "month" ? s : undefined;
}, z.enum(["week", "month"]).optional());

/** `new`: `card` (diálogo de novo cartão em /cards) ou `budget` (novo orçamento em /planning/budgets); qualquer outro valor é descartado. */
const newItemSchema = z.preprocess((val) => {
  const s = typeof val === "string" ? val.trim() : "";
  return s === NEW_VALUE.CARD || s === NEW_VALUE.BUDGET ? s : undefined;
}, z.enum([NEW_VALUE.CARD, NEW_VALUE.BUDGET]).optional());

/** Identificador público opaco do cartão selecionado no Hub. */
const hubCardSchema = optionalUuidParam();

/**
 * Allowlist de query na raiz (`/` e rotas filhas herdam o mesmo search validado).
 * - Auth por e-mail: sem prefixo `fc_` (ver `authEntryUrl.js`).
 * - Estado partilhável da app: prefixo `fc_` (modais, filtros, simulação, calendário).
 */
export const finclaRootSearchSchema = z.object({
  invite_token: optionalTrimmedString(),
  invitation_token: optionalTrimmedString(),
  reset_token: optionalTrimmedString(),
  /** Auth por e-mail (`accept_invite`, `reset_password`) e atalho de Dívidas (`/debts/{id}?action=record-balance`). */
  action: fcStrictEnum(["accept_invite", "reset_password", "record-balance"]),
  token: optionalTrimmedString(),
  /** Id do pedido de consentimento do conector (`/oauth/consent?req=`). */
  req: optionalTrimmedString(500),
  /** Id da dívida (`/debts/new/complete?debt=`, "Completar termos"). */
  debt: optionalUuidParam(),
  /** Carteira (F37): instituição pré-selecionada, valor sugerido, origem (`account`) e investimento em edição. */
  account: optionalUuidParam(),
  amount: optionalPositiveDecimalParam(),
  from: z.preprocess((val) => (typeof val === "string" && ["account", "investments"].includes(val.trim()) ? val.trim() : undefined), z.enum(["account", "investments"]).optional()),
  edit: optionalUuidParam(),
  /** Carteira (B15): sugestão do consultor que o push abre (`/investments?suggestion=`). */
  suggestion: optionalUuidParam(),

  [FC.MODAL]: fcModalSchema,
  [FC.TX]: optionalTxIdParam(),
  [FC.CARD]: optionalUuidParam(),
  [FC.CATEGORY]: optionalTrimmedString(1024),
  [FC.ADD]: fcUrlFlagOneSchema,
  [FC.SIM_OPEN]: fcUrlFlagOneSchema,
  [FC.SIM_ITEM]: fcSimItemSchema,

  [FC.CAL_MONTH]: fcYmSchema,
  [FC.CAL_DAY]: fcYmdSchema,
  [FC.CAL_VIEW]: fcCalViewSchema,
  [FC.CAL_HIDE]: optionalTrimmedString(32),
  [FC.CAL_PAY]: optionalTrimmedString(256),
  [FC.DATE]: fcYmdSchema,
  [FC.TX_FROM]: fcRealYmdSchema,
  [FC.TX_TO]: fcRealYmdSchema,
  [FC.TX_TYPE]: fcStrictEnum(["expense", "income"]),
  [FC.TX_STATUS]: fcStrictEnum(["paid", "to_pay"]),
  [FC.TX_ACCOUNT]: optionalTrimmedString(1024),
  [FC.HUB_CARD]: hubCardSchema,
  [FC.NEW_CARD]: newItemSchema,
  [FC.LEDGER_INVOICE]: fcYmSchema,
  [FC.LEDGER_CATEGORY]: optionalUuidParam(),
  [FC.LEDGER_SEARCH]: optionalTrimmedString(120),
  [FC.LEDGER_WEEK]: fcWeekRangeSchema,
  [FC.LEDGER_ROW]: optionalTxIdParam(),
  [FC.LEDGER_KIND]: z.preprocess((value) => ["one_off", "installment", "recurring", "refund"].includes(value) ? value : undefined, z.enum(["one_off", "installment", "recurring", "refund"]).optional()),
  [FC.PANEL]: fcStrictEnum(Object.values(PANEL)),
  [FC.PANEL_CARD]: optionalUuidParam(),
  [FC.SHOW]: fcStrictEnum(["installments", "subscriptions"]),
  [FC.INVOICE_MODALITY]: z.preprocess((value) => value === "installment" || value === "refund" ? value : undefined, z.enum(["installment", "refund"]).optional()),
});

/** Para testes e uso fora do router (parse puro). */
export function parseFinclaRootSearch(raw) {
  return finclaRootSearchSchema.parse(raw ?? {});
}
