import apiClient from "../../../../../api/client";
import { fail, installHttp, ok } from "../../model/hooks/__tests__/debtHttpDouble.js";
import fixtures from "../../../../../api/__fixtures__/debt_family.example.json";

export { fail, ok, installHttp, fixtures };

export const ACCOUNT = { id: "acc1", organization_id: "org-1", name: "Conta principal", institution: "exemplo", type: "checking", currency: "BRL", is_active: true, initial_balance: "0", initial_date: "2020-01-01", include_in_total: true, created_at: "2020-01-01T00:00:00Z" };
export const POUPANCA = { ...ACCOUNT, id: "acc2", name: "Poupança" };
const money = (amount) => ({ amount, currency: "BRL" });

/** Prévia do rápido sem saldo (declarada): 13 × R$ 612,40 = R$ 7.961,20 (SPEC B4, `wave2`). */
export const QUICK_PREVIEW_DECLARED = {
  calculation: { status: "declared", reasons: [], warnings: [], assumptions: [], error_code: null },
  mode: "declared", schedule: null,
  remaining: { count: 13, remaining_total: money("7961.20"), remaining_total_display: { count: 13, installment: money("612.40") }, future_interest: null, principal_outstanding: null },
  payment_check: null, implied_rate_offer: null, first_period_days: null, installments_paid_before: 0,
};

/** Prévia do carro com saldo: oferta de taxa 1,79% ao mês (23,73% ao ano); total só “36 × R$ 1.873,47” até aceitar. */
export const QUICK_PREVIEW_OFFER = {
  calculation: { status: "declared", reasons: [], warnings: [], assumptions: [], error_code: null },
  mode: "declared", schedule: null,
  remaining: { count: 36, remaining_total: null, remaining_total_display: { count: 36, installment: money("1873.47") }, future_interest: null, principal_outstanding: money("49403.17") },
  payment_check: null,
  implied_rate_offer: fixtures.list && {
    rate: { value: "0.0179", period: "month", basis: "effective" },
    rate_annual: { value: "0.2373", period: "year", basis: "effective" },
    source: "balance", based_on: { amount: money("49403.17"), on: "2026-12-05" },
    if_accepted: { remaining_total: money("67444.68"), future_interest: money("18041.51"), installment: money("1873.47"), last_installment: money("1873.23") },
  },
  first_period_days: null, installments_paid_before: 0,
};

export const CREATED = (id = "debt-new") => ({ id, name: "Empréstimo pessoal", undo: { method: "DELETE", path: `/v1/debts/${id}`, body: null } });

/** Rotas comuns; `over` troca/acrescenta rotas. */
export function installCreateHttp({ candidates = { items: [] }, disbursement = { items: [], account_anchors: {} }, preview = QUICK_PREVIEW_DECLARED, accounts = [ACCOUNT, POUPANCA], created = CREATED(), over = [] } = {}) {
  return recordRequests(installHttpRoutes({ candidates, disbursement, preview, accounts, created, over }));
}

/** O dublê do foundation não guarda cabeçalhos: este envelope guarda, para provar a Idempotency-Key de cada escrita. */
export function recordRequests(http) {
  const inner = apiClient.defaults.adapter;
  const requests = [];
  apiClient.defaults.adapter = (config) => {
    const path = String(config.url).replace(/^https?:\/\/[^/]+/, "").replace(/^\/v1/, "");
    const h = config.headers;
    requests.push({ method: (config.method || "get").toUpperCase(), path, key: h?.get?.("Idempotency-Key") ?? h?.["Idempotency-Key"] ?? null });
    return inner(config);
  };
  return Object.assign(http, { requests });
}

function installHttpRoutes({ candidates, disbursement, preview, accounts, created, over }) {
  return installHttp([
    ...over,
    { method: "GET", match: /^\/organizations\/org-1$/, reply: () => ok({ id: "org-1", base_currency: "BRL" }) },
    { method: "GET", match: /^\/accounts$/, reply: () => ok(accounts) },
    { method: "GET", match: /adoption-candidates$/, reply: () => ok(candidates) },
    { method: "GET", match: /disbursement-candidates$/, reply: () => ok(disbursement) },
    { method: "POST", match: /^\/debts\/preview$/, reply: () => ok(preview) },
    { method: "POST", match: /^\/debts$/, reply: () => ({ status: 201, data: created }) },
    { method: "DELETE", match: /^\/debts\/[^/]+$/, reply: () => ok({ deleted: true }) },
  ]);
}
