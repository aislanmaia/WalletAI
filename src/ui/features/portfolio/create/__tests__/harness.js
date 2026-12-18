import { fail, installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";

export { fail, ok };

export const money = (amount, currency = "BRL") => ({ amount, currency });
export const TODAY = "2026-12-15";

export const SUGGESTIONS = [
  { source: "transfer_destination", account_id: null, name: "Nubank", kind_hint: null, hint: "seen_in_transfers" },
  // E4 de verdade (R-C6): só contas ainda não declaradas e destinos de transferência; a XP (declarada) NÃO vem aqui, vem do E1.
  { source: "account", account_id: "acc-wise", name: "Wise", kind_hint: "bank_or_broker", hint: "already_in_accounts" },
];

/** E1 `institutions[]` (só o que o picker lê): a XP já é declarada (`institution()` marca `declared: true`). */
export const DECLARED_INSTITUTIONS = [
  { account_id: "acc-xp", name: "XP Investimentos", short_name: "XP", account_type: "investment", kind: "bank_or_broker", currency: "BRL", declared: true },
];

export const institution = (over = {}) => ({
  account_id: "acc-xp", name: "XP Investimentos", short_name: "XP", account_type: "investment", kind: "bank_or_broker", currency: "BRL", declared: true,
  value: money("68000.00"), value_status: "estimated", today: TODAY, positions: [], pending_new_money: null, ...over,
});

export const bucketPosition = (over = {}) => ({
  position_id: "pos-bucket", account_id: "acc-xp", institution_name: "XP Investimentos", institution_short_name: "XP", name: "Dinheiro parado", asset_class: "idle_cash",
  product_type: null, is_bucket: true, currency: "BRL", value: money("5000.00"),
  bucket_detail: { acknowledged: false, declared: money("4000.00"), declared_on: "2026-11-30", pending: money("1000.00"), pending_since: "2026-12-05" }, ...over,
});

export const UNDO = { method: "DELETE", path: "/investments/institutions/acc-new/declaration", body: null };

/** Rotas-base do cadastro; `over` entra na frente. */
export function installCreateHttp({ suggestions = SUGGESTIONS, declared = DECLARED_INSTITUTIONS, over = [] } = {}) {
  return installHttp([
    ...over,
    { method: "GET", match: /^\/investments$/, reply: () => ok({ institutions: declared, institution_count: declared.length }) },
    { method: "GET", match: /^\/investments\/institution-suggestions$/, reply: () => ok(suggestions) },
    { method: "GET", match: /^\/organizations\/[^/]+$/, reply: () => ok({ base_currency: "BRL" }) },
  ]);
}

/** E3: um CDB com as condições (o que o modo edição pré-preenche). */
export const positionDetail = (over = {}) => ({
  position_id: "pos-cdb", account_id: "acc-xp", institution_name: "XP Investimentos", institution_short_name: "XP", name: "CDB XP 110% do CDI", asset_class: "fixed_income",
  product_type: "cdb", origin: "manual", currency: "BRL", value: money("34180.42"), value_status: "exact", value_source: "manual", valued_on: TODAY, days_ago: 0,
  maturity_on: "2027-01-09", days_to_maturity: 25, average_price: null, quantity: null, is_bucket: false, bucket_detail: null, author_label: null, suggested_by_name: null, alerts: [],
  today: TODAY, timezone: "America/Fortaleza",
  conditions: { product_type: "cdb", yield_kind: "cdi_percent", yield_value: "110.00", applied_amount: money("30000.00"), applied_on: "2025-01-09", maturity_on: "2027-01-09", liquidity: "at_maturity", ticker: null, market: null, quantity: null, average_price: null, cost: null, unit_price: null, dividends_received: null },
  since_applied: { method: "simple_return", gain: money("4180.42"), percent: "13.93", includes_dividends: null, reason: null }, last_month: null, maturity: null, chart: [], valuations: [], suggestion: null, ...over,
});

/** E3 de uma ação (ITUB4, 100 × R$ 30,00, dividendos R$ 200,00). */
export const equityDetail = (over = {}) => positionDetail({
  position_id: "pos-itub", name: "ITUB4", asset_class: "equity", product_type: "stock", maturity_on: null, days_to_maturity: null, quantity: "100", average_price: money("30.00"),
  conditions: { product_type: "stock", yield_kind: null, yield_value: null, applied_amount: null, applied_on: null, maturity_on: null, liquidity: null, ticker: "ITUB4", market: "B3", quantity: "100", average_price: money("30.00"), cost: money("3000.00"), unit_price: money("35.00"), dividends_received: money("200.00") },
  ...over,
});
