import { fail, installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";

export { fail, ok };

export const money = (amount, currency = "BRL") => ({ amount, currency });
export const TODAY = "2026-12-15";

export const SUGGESTIONS = [
  { source: "transfer_destination", account_id: null, name: "Nubank", kind_hint: null, hint: "seen_in_transfers" },
  { source: "account", account_id: "acc-xp", name: "XP Investimentos", kind_hint: "bank_or_broker", hint: "already_in_accounts" },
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
export function installCreateHttp({ suggestions = SUGGESTIONS, over = [] } = {}) {
  return installHttp([
    ...over,
    { method: "GET", match: /^\/investments\/institution-suggestions$/, reply: () => ok(suggestions) },
    { method: "GET", match: /^\/organizations\/[^/]+$/, reply: () => ok({ base_currency: "BRL" }) },
  ]);
}
