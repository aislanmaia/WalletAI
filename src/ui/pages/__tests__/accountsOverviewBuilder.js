import contract from "../../../api/__fixtures__/investments/accounts_overview.json";

const money = (amount, currency = "BRL") => ({ amount: String(amount), currency });

/**
 * Monta uma resposta de E21 enxuta a partir do contrato real (mesmas chaves e formas) para os testes de tela de Minhas Contas.
 * `cash`: [{id, name, balance, currency?, type?, outside?, stable?, change?}]; `institutions`: partes de `investment_accounts` por cima da 1ª do contrato.
 */
export function buildOverview({ cash = [], institutions = [], rates = [], unavailable = null, base = "BRL", total, changes = {}, invested } = {}) {
  const template = contract.investment_accounts[0];
  const byCurrency = [...new Set(cash.map((c) => c.currency ?? "BRL"))].map((currency) => ({
    currency,
    amount: money(cash.filter((c) => (c.currency ?? "BRL") === currency && !c.outside).reduce((s, c) => s + Number(c.balance), 0).toFixed(2), currency).amount,
  }));
  return {
    today: "2026-12-15",
    timezone: "America/Fortaleza",
    available: {
      account_count: cash.filter((c) => !c.outside).length,
      change: null,
      total: {
        by_currency: byCurrency,
        consolidation: { target_currency: base, rates, unavailable },
        total: total === undefined ? money(byCurrency.reduce((s, c) => s + Number(c.amount), 0).toFixed(2), base) : total,
      },
    },
    cash_accounts: cash.map((c) => ({
      account_id: c.id,
      name: c.name,
      type: c.type ?? "checking",
      balance: money(c.balance, c.currency ?? "BRL"),
      outside_available: Boolean(c.outside),
      last_movement_on: c.lastMovementOn ?? "2026-12-14",
      stable: Boolean(c.stable),
      change: c.change ?? null,
    })),
    changes: { cash: { month: "2026-12", items: [] }, investments: { month: "2026-11", items: [] }, new_money_not_yield: [], no_data: [], stable: [], changed_count: 0, ...changes },
    invested: invested ?? { ...contract.invested, account_count: institutions.length, by_currency: [], last_month: null, total: null, without_institution: null },
    investment_accounts: institutions.map((i) => ({ ...template, alerts: [], pending_new_money: null, idle_cash: null, flags: [], position_names: [], position_count: 0, ...i })),
  };
}

/** O que `useAccountsOverview` devolve quando já leu (para telas que trocam o módulo do hook por um dublê). */
export const readyOverview = (data) => ({ status: "ready", data, error: null, isRefreshing: false, refreshError: null, retry: () => {}, reload: () => {} });
