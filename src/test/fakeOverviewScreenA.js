import { mergeDeep, money, overviewForPeriod, overviewResponse } from "./fakeOverviewApi.js";

/**
 * Ajudas dos testes de tela da Visão Geral (grupo A). Só ADICIONAM ao `fakeOverviewApi.js`; nada daqui muda o que ele faz.
 */

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * O trecho `balance` de um saldo montado a partir de poucos números, como o servidor o devolve: o total das contas, o
 * reservado nas metas e o disponível (`total - reservado`, regra do SERVIDOR). Sem `reserved`, os campos da reserva vêm
 * `null` (a tela fica como sempre foi). Use em `overviewApi({ overview: { balance: balanceOf({...}) } })`.
 */
export function balanceOf({ total = 5000, reserved = null, goals = [{ name: "Viagem", amount: reserved }], accounts = null, currency = "BRL", opening, over = {} } = {}) {
  const rows = accounts ?? [{ account_id: "main", name: "Conta", institution: "Banco", balance: total }];
  const hasReserve = reserved != null && reserved > 0;
  return {
    negative: total < 0,
    by_currency: [money(total, currency)],
    converted_total: money(total, currency),
    account_count: rows.length,
    accounts: rows.map((a) => ({ account_id: a.account_id ?? a.id, name: a.name, institution: a.institution ?? null, balance: money(a.balance, currency) })),
    after_unpaid_invoices: null,
    total_available: hasReserve ? money(total, currency) : null,
    reserved: hasReserve ? money(reserved, currency) : null,
    available: hasReserve ? money(round2(total - reserved), currency) : null,
    reserve_state: hasReserve ? (total - reserved >= 0 ? "within_available" : "using_goal_money") : null,
    reserved_goals: hasReserve ? goals.map((g, i) => ({ goal_id: g.goal_id ?? `goal-${i + 1}`, name: g.name, amount: money(g.amount, currency) })) : null,
    ...(opening === undefined ? {} : { opening: opening === null ? null : money(opening, currency) }),
    ...over,
  };
}

/** Um item da lista `invoices_due.items` pronto para um cartão (parte do exemplo do contrato; `over` ajusta o que importa). */
export function dueItem(over = {}) {
  const base = overviewResponse().invoices_due.items[0];
  return { ...base, ...over };
}

// ── Uma cena inteira da Visão Geral a partir de poucos números ─────────────────────────────────────

/** O relógio do aparelho de uma cena em abril (mês de 30 dias, dia 15: com renda de 4.800 o previsto até hoje é 2.400). */
export const APRIL_NOW = new Date(2026, 3, 15, 10, 0, 0);

const lastDay = (ymd) => `${ymd.slice(0, 7)}-${String(new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;

/** `accounts`: `[nome, saldo, moeda?, id?]` → o trecho `balance` como o servidor o devolve (um total por moeda; sem soma entre moedas). */
export function balanceOfAccounts(list, { opening = null, over = {} } = {}) {
  const sums = new Map();
  list.forEach(([, b, c = "BRL"]) => sums.set(c, (sums.get(c) ?? 0) + b));
  const byCurrency = [...sums.entries()].map(([c, v]) => money(v, c));
  return {
    negative: [...sums.values()].some((v) => v < 0),
    by_currency: byCurrency,
    converted_total: sums.size === 1 ? byCurrency[0] : null,
    account_count: list.length,
    accounts: list.map(([name, b, c = "BRL", id], i) => ({ account_id: id ?? `a${i}`, name, institution: "Banco Principal", balance: money(b, c) })),
    after_unpaid_invoices: null,
    opening: opening === null ? null : money(opening),
    total_available: null,
    reserved: null,
    available: null,
    reserve_state: null,
    reserved_goals: null,
    ...over,
  };
}

/**
 * Responde por período, como o servidor: totais, ritmo (nível pelos 10 pontos), curva, avisos, faturas e a avaliação do topo.
 * A AVALIAÇÃO (`situation`, `verdict`, `status`) é decisão do servidor: o teste a entrega pronta.
 * `invoices` = itens de `invoices_due` (`dueItem`); `alerts` = itens de `alerts.items`.
 */
export function scene({
  today = "2026-04-15",
  start,
  end,
  declaredIncome = 4800,
  income = 1000,
  expenses = 400,
  refunds = 0,
  accounts = [["Conta corrente", 4000], ["Poupança", 1000]],
  situation = null,
  verdict = "good",
  status = "good",
  alerts = [],
  invoices = [],
  opening = null,
  incomeToday = 0,
  highestBudgetUsage = null,
  over = {},
} = {}) {
  const s = start ?? `${today.slice(0, 7)}-01`;
  const e = end ?? lastDay(s);
  // Sem renda declarada, ou sem lançamentos no período, o servidor não devolve ritmo (`pace` nulo).
  const hasActivity = income > 0 || expenses > 0;
  const pace = declaredIncome != null && hasActivity;
  const base = overviewForPeriod({ today, start: s, end: e, declaredIncome, totalIncome: income, spent: expenses + refunds, refunds });
  const counts = { urgent: 0, attention: 0, on_track: 0 };
  alerts.forEach((a) => { counts[a.level] += 1; });
  const body = overviewResponse({
    period: base.period,
    assessment: { statement_month: s.slice(0, 7), income_today: money(incomeToday), situation, verdict, status },
    totals: base.totals,
    pace: pace ? base.pace : null,
    spending_curve: base.spending_curve,
    balance: balanceOfAccounts(accounts, { opening }),
    alerts: {
      as_of_date: today,
      // Os avisos são sempre os de HOJE (o mês do dia da organização), qualquer que seja o período escolhido.
      period_start: `${today.slice(0, 7)}-01`,
      period_end: lastDay(today),
      items: alerts,
      counts,
      all_clear: counts.urgent + counts.attention === 0,
      highest_budget_usage_percent: highestBudgetUsage,
      budgets_comfortable: highestBudgetUsage != null && highestBudgetUsage < 70,
      month_result: hasActivity ? { income: money(income), expenses: money(expenses), result: money(income - expenses) } : null,
      rhythm_row: pace && base.pace && base.period.contains_today ? { level: base.pace.level } : null,
      on_track_summary: null,
    },
    invoices_due: invoices.length
      ? { state: "has_due", card_count: invoices.length, failed_card_count: 0, items: invoices, failed_cards: [], total_due_by_currency: [money(invoices.reduce((t, i) => t + Number(i.amount.amount), 0))] }
      : { state: "none_due", card_count: 1, failed_card_count: 0, items: [], failed_cards: [], total_due_by_currency: [] },
    upcoming_recurring: { items: [], total_by_currency: [] },
  });
  // `over` se junta em profundidade (objeto com objeto); array e `null` substituem.
  return mergeDeep(body, over);
}
