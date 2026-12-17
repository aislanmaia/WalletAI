/**
 * Dados das pranchas Final (`Onda2Detalhe`, bloco D) para os testes e para a captura de paridade.
 * Fonte dos números: `qa/carteira-boards/numbers/carteira_numbers.out.txt`, seção "Onda 2 · detalhe do investimento"
 * (goldens calculados fora do código sob teste). Hoje = 15/12/2026.
 */
export const money = (amount, currency = "BRL") => ({ amount, currency });

const summary = {
  account_id: "acc-xp", institution_name: "XP Investimentos", institution_short_name: "XP", origin: "detailed", currency: "BRL",
  value_status: "exact", value_source: "manual", days_ago: 15, is_bucket: false, bucket_detail: null, author_label: null,
  suggested_by_name: null, alerts: [], timezone: "America/Sao_Paulo", today: "2026-12-15", suggestion: null,
};

export const cdb = (patch = {}) => ({
  ...summary,
  position_id: "pos-cdb", name: "CDB XP 110% do CDI", asset_class: "fixed_income", product_type: "cdb",
  value: money("34180.42"), valued_on: "2026-11-30", maturity_on: "2027-01-09", days_to_maturity: 25, average_price: null, quantity: null,
  conditions: {
    product_type: "cdb", yield_kind: "cdi_percent", yield_value: "110", applied_amount: money("30000.00"), applied_on: "2025-01-09",
    maturity_on: "2027-01-09", liquidity: "at_maturity", ticker: null, market: null, quantity: null, average_price: null, cost: null, unit_price: null, dividends_received: null,
  },
  since_applied: { method: "simple_return", gain: money("4180.42"), percent: "13.93", includes_dividends: null, reason: null },
  last_month: {
    month: "2026-11", period_start: "2026-10-31", period_end: "2026-11-30", start_value: money("33983.32"), end_value: money("34180.42"),
    new_money: null, flow_answer: null, gain: money("197.10"), percent: "0.58", reason: null, assumptions: ["NO_NEW_MONEY_DECLARED"],
  },
  maturity: { on: "2027-01-09", days_left: 25, alert_on: "2026-12-10", alert_sent_on: "2026-12-10" },
  chart: [
    { on: "2026-08-31", value: money("33592.51"), estimated: false }, { on: "2026-09-30", value: money("33787.35"), estimated: false },
    { on: "2026-10-31", value: money("33983.32"), estimated: false }, { on: "2026-11-30", value: money("34180.42"), estimated: false },
  ],
  valuations: [
    { valuation_id: "v4", as_of: "2026-11-30", value: money("34180.42"), gain: money("197.10"), percent: "0.58", reason: null, author_label: null },
    { valuation_id: "v3", as_of: "2026-10-31", value: money("33983.32"), gain: money("195.97"), percent: "0.58", reason: null, author_label: null },
    { valuation_id: "v2", as_of: "2026-09-30", value: money("33787.35"), gain: money("194.84"), percent: "0.58", reason: null, author_label: null },
    { valuation_id: "v1", as_of: "2026-08-31", value: money("33592.51"), gain: null, percent: null, reason: { code: "FIRST_VALUATION", params: {} }, author_label: null },
  ],
  ...patch,
});

export const itub4 = (patch = {}) => ({
  ...summary,
  position_id: "pos-itub4", name: "ITUB4 · 100 ações", asset_class: "equity", product_type: "stock",
  value: money("3500.00"), valued_on: "2026-11-30", maturity_on: null, days_to_maturity: null, average_price: money("30.00"), quantity: "100",
  conditions: {
    product_type: "stock", yield_kind: null, yield_value: null, applied_amount: null, applied_on: null, maturity_on: null, liquidity: null,
    ticker: "ITUB4", market: "B3", quantity: "100", average_price: money("30.00"), cost: money("3000.00"), unit_price: money("35.00"), dividends_received: money("200.00"),
  },
  since_applied: { method: "cost_basis_return", gain: money("700.00"), percent: "23.33", includes_dividends: money("200.00"), reason: null },
  last_month: null, maturity: null, chart: [],
  valuations: [{ valuation_id: "u1", as_of: "2026-11-30", value: money("3500.00"), gain: null, percent: null, reason: { code: "FIRST_VALUATION", params: {} }, author_label: null }],
  ...patch,
});
